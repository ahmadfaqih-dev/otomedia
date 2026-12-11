import 'server-only'
import { redirect } from 'next/navigation'
import { campaignHref, campaignPath, canManageCampaigns, productionProgress } from '@/lib/campaigns'
import { socialPath } from '@/lib/social-plan'
import { requireWorkspaceSession } from '@/lib/supabase/session'

export async function campaignProjects() {
  const session = await requireWorkspaceSession()
  const { data: workspaces, error } = await session.client.from('workspaces').select('id, name').order('name').order('id')
  if (error) throw new Error('Unable to load workspaces.')
  const roles = new Map(session.memberships.map(member => [member.workspace_id, member.role_code]))
  return {
    client: session.client,
    projects: workspaces.filter(workspace => roles.has(workspace.id)).map(workspace => ({
      ...workspace, canManage: canManageCampaigns(roles.get(workspace.id)),
    })),
  }
}

type Projects = Awaited<ReturnType<typeof campaignProjects>>
type Client = Projects['client']
type Project = Projects['projects'][number]

export async function campaignWorkspace(requested: string) {
  const { client, projects } = await campaignProjects()
  const workspace = projects.find(item => item.id === requested)
  if (!workspace) redirect(campaignPath + '?notice=workspace')
  return { client, workspace, canManage: workspace.canManage }
}

export async function readCampaigns(client: Client, project: Project, archived: boolean) {
  const [result, owners] = await Promise.all([
    archived ? client.rpc('archived_campaigns', { tenant: project.id }) :
      client.from('campaigns').select('*').eq('workspace_id', project.id).is('deleted_at', null).order('name').order('id'),
    client.rpc('campaign_owners', { tenant: project.id }),
  ])
  if (result.error || owners.error) throw new Error('Unable to load campaigns.')
  const names = new Map(owners.data.map(owner => [owner.id, owner.label]))
  return result.data.map(campaign => ({
    ...campaign, status: campaign.deleted_at ? 'archived' as const : campaign.status,
    project, ownerLabel: names.get(campaign.owner_id) ?? 'Unavailable',
  }))
}

export async function campaignRecord(client: Client, workspace: string, id: string) {
  const [record, owners] = await Promise.all([
    client.from('campaigns').select('*').eq('workspace_id', workspace).eq('id', id).maybeSingle(),
    client.rpc('campaign_owners', { tenant: workspace }),
  ])
  if (record.error || owners.error) throw new Error('Unable to load campaign.')
  if (record.data) return { campaign: record.data, owners: owners.data }
  const archived = await client.rpc('archived_campaigns', { tenant: workspace, item: id }).maybeSingle()
  if (archived.error) throw new Error('Unable to load archived campaign.')
  return archived.data ? { campaign: { ...archived.data, status: 'archived' as const }, owners: owners.data } : null
}

export async function campaignRelations(client: Client, workspace: string, campaign: string, options?: 'content' | 'tasks') {
  const [attribution, tasks, meetings] = await Promise.all([
    client.rpc('campaign_attribution', { tenant:workspace, item:campaign }).maybeSingle(),
    client.from('tasks').select('id,title,status,due_at,campaign_id').eq('workspace_id', workspace)
      .is('deleted_at', null).eq('campaign_id', campaign).order('title'),
    client.from('meetings').select('id,title,starts_at,status').eq('workspace_id', workspace)
      .is('deleted_at', null).eq('campaign_id', campaign).order('starts_at'),
  ])
  if (attribution.error || tasks.error || meetings.error) throw new Error('Unable to load campaign relationships.')
  const ids = attribution.data?.content_ids ?? []
  const [content, seo, publications, candidates, taskCandidates] = await Promise.all([
    ids.length ? client.from('contents').select('id,title,kind,status,production_deadline,approval_deadline')
      .eq('workspace_id', workspace).in('id', ids).is('deleted_at', null).order('title') : null,
    ids.length ? client.from('seo_articles').select('id,content_id').eq('workspace_id', workspace)
      .in('content_id', ids).is('deleted_at', null) : null,
    ids.length ? client.from('content_publications').select('id,content_id,scheduled_at,published_at,status')
      .eq('workspace_id', workspace).in('content_id', ids).is('deleted_at', null).neq('status','cancelled') : null,
    options === 'content' ? client.from('contents').select('id,title,kind').eq('workspace_id', workspace)
      .is('deleted_at', null).order('title') : null,
    options === 'tasks' ? client.from('tasks').select('id,title').eq('workspace_id', workspace)
      .is('deleted_at', null).is('campaign_id', null).order('title') : null,
  ])
  if (content?.error || seo?.error || publications?.error || candidates?.error || taskCandidates?.error) {
    throw new Error('Unable to load linked campaign records.')
  }
  const published = new Set(publications?.data?.filter(row => row.status === 'published' && row.published_at)
    .map(row => row.content_id))
  return {
    content: content?.data ?? [], seo: seo?.data ?? [], publications: publications?.data ?? [],
    tasks: tasks.data, meetings: meetings.data, targets: attribution.data?.targets ?? [],
    contentOptions: candidates?.data?.filter(row => !ids.includes(row.id)) ?? [], taskOptions: taskCandidates?.data ?? [],
    progress: productionProgress(tasks.data.map(row => row.status)),
    published: ids.length ? published.size : null,
  }
}

export function campaignSocialHref(workspace: string, campaign: string) {
  return socialPath + '?' + new URLSearchParams({ workspace, campaign })
}

export async function campaignManagement(workspace: string, id: string) {
  const { client, workspace: project } = await campaignWorkspace(workspace)
  const record = await campaignRecord(client, workspace, id)
  if (!record) redirect(campaignHref(workspace, { notice: 'unavailable' }))
  return { ...record, client, project }
}
