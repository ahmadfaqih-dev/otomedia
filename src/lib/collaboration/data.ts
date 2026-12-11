import 'server-only'

import { taskContext, type TaskContext } from '@/lib/tasks/data'

export const collaborationContext=taskContext

export function isWorkspaceAdmin(context: TaskContext) {
  return context.memberships.some(member => member.workspace_id===context.project.id && member.role_code==='super_admin')
}

export async function directory(context: TaskContext) {
  const { data,error }=await context.client.rpc('team_directory',{ tenant:context.project.id })
  if (error) throw new Error('Unable to load the team directory.')
  return data
}

export async function approvalBoard({ client,project }: TaskContext, selected: string) {
  const tenant=project.id
  const [waiting,recent,articles,detail,history]=await Promise.all([
    client.from('contents').select('id,title,kind,status,social_stage,updated_at,reviewer_id,owner_id')
      .eq('workspace_id',tenant).is('deleted_at',null).in('status',['in_review','changes_requested'])
      .order('updated_at',{ ascending:false }).order('id').limit(250),
    client.from('content_approvals').select('*').eq('workspace_id',tenant).eq('decision','approved')
      .is('deleted_at',null).order('created_at',{ ascending:false }).order('id').limit(30),
    client.from('seo_articles').select('id,content_id,stage').eq('workspace_id',tenant).is('deleted_at',null).limit(1000),
    selected ? client.from('contents').select('id,title,kind,status,social_stage,updated_at,reviewer_id,owner_id,brief')
      .eq('workspace_id',tenant).eq('id',selected).is('deleted_at',null).maybeSingle() : null,
    selected ? client.from('content_approvals').select('*').eq('workspace_id',tenant).eq('content_id',selected)
      .is('deleted_at',null).order('created_at',{ ascending:false }).order('id').limit(100) : null,
  ])
  if (waiting.error || recent.error || articles.error || detail?.error || history?.error) throw new Error('Unable to load approvals.')
  const ids=[...new Set(recent.data.map(row => row.content_id))]
  const approved=ids.length ? await client.from('contents').select('id,title,kind,status,social_stage,updated_at,reviewer_id,owner_id')
    .eq('workspace_id',tenant).is('deleted_at',null).in('id',ids) : null
  if (approved?.error) throw new Error('Unable to load approved content.')
  const mapped = new Map(articles.data.map(row => [row.content_id,row]))
  const contentById = new Map(approved?.data?.map(row => [row.id,row]))
  return {
    waiting:waiting.data.filter(row => row.kind==='social' || mapped.has(row.id)),
    approved:recent.data.flatMap(row => {
      const content=contentById.get(row.content_id)
      return content ? [{ ...row,content }] : []
    }),
    articles:mapped,detail:detail?.data,history:history?.data ?? [],
  }
}
