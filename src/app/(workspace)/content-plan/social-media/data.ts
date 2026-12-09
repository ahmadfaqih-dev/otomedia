import 'server-only'
import { redirect } from 'next/navigation'
import { requireWorkspaceSession } from '@/lib/supabase/session'
import { socialPath, type SocialResult } from '@/lib/social-plan'

export async function socialWorkspace(requested: string) {
  const session = await requireWorkspaceSession()
  const { data: workspaces, error } = await session.client.from('workspaces').select('id, name').order('name')
  if (error) throw new Error('Unable to read project details.')
  const preferred = workspaces.find(item => item.name === 'OTOMEDIA')?.id
  const membership = requested
    ? session.memberships.find(item => item.workspace_id === requested)
    : session.memberships.find(item => item.workspace_id === preferred) ?? session.memberships[0]
  if (!membership) redirect(socialPath + '?notice=workspace')
  return {
    ...session, tenant: membership.workspace_id, workspaces: workspaces.map(item => ({ id:item.id,label:item.name })),
    canEdit: membership.role_code !== 'viewer', manager: !['viewer','team_member'].includes(membership.role_code),
  }
}

export async function readSocial(context: Awaited<ReturnType<typeof socialWorkspace>>, filters: Record<string,string|number>) {
  const { data, error } = await context.client.rpc('social_plan', { tenant: context.tenant, filters })
  if (error || !data) throw new Error('Unable to load the social content plan.')
  return data as SocialResult
}

export async function readCalendar(context: Awaited<ReturnType<typeof socialWorkspace>>, filters: Record<string,string|number>) {
  const size=100
  const first=await readSocial(context,{...filters,page:1,size})
  const items=[...first.items]
  for(let page=2; (page-1)*size<first.count; page++) {
    const batch=await readSocial(context,{...filters,page,size})
    items.push(...batch.items)
    if(batch.items.length<size) break
  }
  return {...first,items}
}

export async function readAllProjects(
  context: Awaited<ReturnType<typeof socialWorkspace>>,
  filters: { page: number; size: number; sort: string; month?: string; [key: string]: string | number | undefined },
  unpaged = false,
) {
  const query = Object.fromEntries(Object.entries(filters).filter((entry): entry is [string,string|number] => entry[1] !== undefined))
  const results = await Promise.all(context.workspaces.map(async project => ({
    project,
    data: await readCalendar({...context,tenant:project.id},query),
  })))
  const items=results.flatMap(({data})=>data.items).sort((first,second)=>{
    if(filters.sort==='title'){
      const comparison=first.title.toLowerCase().localeCompare(second.title.toLowerCase())
      if(comparison) return comparison
    }
    if(filters.sort==='deadline'){
      const comparison=(first.production_deadline ?? '9999-12-31').localeCompare(second.production_deadline ?? '9999-12-31')
      if(comparison) return comparison
    }
    return Date.parse(second.updated_at)-Date.parse(first.updated_at)||first.id.localeCompare(second.id)
  })
  const offset=(filters.page-1)*filters.size
  return {
    count:items.length,
    items:unpaged || filters.month ? items : items.slice(offset,offset+filters.size),
    platforms:results.flatMap(({project,data})=>data.platforms.map(option=>({...option,project:project.label,workspaceId:project.id}))),
    campaigns:results.flatMap(({project,data})=>data.campaigns.map(option=>({...option,project:project.label}))),
    pillars:results.flatMap(({data})=>data.pillars),
    members:results.flatMap(({data})=>data.members),
  }
}

export async function readSocialReview(context: Awaited<ReturnType<typeof socialWorkspace>>, contentId: string) {
  const { data, error }=await context.client.from('content_approvals').select('reviewer_id,decision,feedback,created_at')
    .eq('workspace_id',context.tenant).eq('content_id',contentId).is('deleted_at',null)
    .order('created_at',{ascending:false}).limit(50)
  if (error) throw new Error('Unable to load review information.')
  return data
}

export async function readOverduePublications(
  context: Awaited<ReturnType<typeof socialWorkspace>>,
  all: boolean,
  now: string,
) {
  const workspaces=all ? context.memberships.map(membership=>membership.workspace_id) : [context.tenant]
  const { data, count, error }=await context.client.from('content_publications')
    .select('id,workspace_id,content_id,platform_id,scheduled_at,contents!inner(title)',{count:'exact'})
    .in('workspace_id',workspaces)
    .eq('contents.kind','social')
    .is('contents.deleted_at',null)
    .is('deleted_at',null)
    .eq('status','scheduled')
    .lt('scheduled_at',now)
    .order('scheduled_at')
    .order('id')
    .limit(20)
  return { items:data ?? [], count:count ?? 0, unavailable:Boolean(error) }
}
