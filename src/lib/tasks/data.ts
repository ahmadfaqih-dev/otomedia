import 'server-only'

import { requireWorkspaceSession } from '@/lib/supabase/session'
import { canManageCampaigns } from '@/lib/campaigns'
import { groupedBy } from '@/lib/seo/model'
import { taskProgress, type TaskCard, type TaskSource } from './model'

export async function taskContext(requested: string) {
  const session = await requireWorkspaceSession()
  const { data: projects, error } = await session.client.from('workspaces').select('id,name').order('name').order('id')
  if (error) throw new Error('Unable to load projects.')
  const project = requested ? projects.find(row => row.id === requested)
    : projects.find(row => row.name === 'OTOMEDIA') ?? projects[0]
  const membership = session.memberships.find(row => row.workspace_id === project?.id)
  if (!project || !membership) return null
  return { ...session, project, projects, manager: canManageCampaigns(membership.role_code), canEdit: membership.role_code !== 'viewer' }
}
export type TaskContext = NonNullable<Awaited<ReturnType<typeof taskContext>>>

async function readRows<T>(read: (from: number, to: number) => PromiseLike<{ data:T[] | null; error:unknown }>) {
  const rows: T[] = []
  const size = 500
  for (let from = 0; ; from += size) {
    const { data,error } = await read(from,from+size-1)
    if (error || !data) throw new Error('Unable to load task data.')
    rows.push(...data)
    if (data.length < size) return rows
  }
}

export async function taskBoard(context: TaskContext) {
  const { client,project,canEdit } = context
  const tenant = project.id
  const [tasks,assignees,children,members] = await Promise.all([
    readRows((from,to) => client.from('tasks').select('*').eq('workspace_id',tenant).is('deleted_at',null)
      .order('sort_key').order('id').range(from,to)),
    readRows((from,to) => client.from('task_assignees').select('*').eq('workspace_id',tenant).is('deleted_at',null).order('id').range(from,to)),
    readRows((from,to) => client.from('subtasks').select('*').eq('workspace_id',tenant).is('deleted_at',null).order('id').range(from,to)),
    client.rpc('campaign_owners',{ tenant }),
  ])
  if (members.error) throw new Error('Unable to load task assignees.')
  const assignments = groupedBy(assignees,entry => entry.task_id)
  const lists = groupedBy(children,entry => entry.task_id)
  const cards: TaskCard[] = tasks.map(task => ({
    ...task, assignees:(assignments.get(task.id) ?? []).map(entry => entry.user_id),
    checklist:taskProgress((lists.get(task.id) ?? []).filter(child => child.kind === 'checklist')),
    canMove:canEdit,
  }))
  return { cards,members:members.data,lists }
}

export async function taskDetails(context: TaskContext, item: string) {
  const { client,project } = context
  const tenant = project.id
  const [dependencies,comments,attachments,activity,meeting] = await Promise.all([
    client.from('task_dependencies').select('*').eq('workspace_id',tenant).eq('task_id',item),
    client.from('comments').select('id,workspace_id,task_id,author_id,body,created_at,deleted_at')
      .eq('workspace_id',tenant).eq('task_id',item).is('deleted_at',null).order('created_at',{ ascending:false }).limit(100),
    client.from('attachments').select('*').eq('workspace_id',tenant).eq('task_id',item)
      .is('deleted_at',null).eq('upload_pending',false).order('created_at',{ ascending:false }).limit(100),
    client.rpc('task_activity',{ tenant,item }),
    client.from('meeting_action_items').select('id,meeting_id,title').eq('workspace_id',tenant).eq('task_id',item).maybeSingle(),
  ])
  if (dependencies.error || comments.error || attachments.error || activity.error || meeting.error) {
    throw new Error('Unable to load task details.')
  }
  return { dependencies:dependencies.data,comments:comments.data,attachments:attachments.data,activity:activity.data,meeting:meeting.data }
}

export async function taskRecords(context: TaskContext) {
  const { client, project } = context
  const tenant = project.id
  const [campaigns,contents,articles] = await Promise.all([
    readRows((from,to) => client.from('campaigns').select('id,name').eq('workspace_id',tenant).is('deleted_at',null).order('name').order('id').range(from,to)),
    readRows((from,to) => client.from('contents').select('id,title,kind').eq('workspace_id',tenant).is('deleted_at',null).order('title').order('id').range(from,to)),
    readRows((from,to) => client.from('seo_articles').select('id,content_id').eq('workspace_id',tenant).is('deleted_at',null).order('id').range(from,to)),
  ])
  const articleByContent = new Map(articles.map(article => [article.content_id,article.id]))
  return {
    campaigns:campaigns.map(campaign => ({ id:campaign.id,label:campaign.name })),
    social:contents.filter(content => content.kind === 'social').map(content => ({ id:content.id,label:content.title })),
    seo:contents.flatMap(content => {
      const id = articleByContent.get(content.id)
      return id ? [{ id:content.id,label:content.title,articleId:id }] : []
    }),
  }
}

export type TaskRecords = Awaited<ReturnType<typeof taskRecords>>
export function sourceRecord(records: TaskRecords, kind: TaskSource, id: string) {
  if (kind === 'campaign') return records.campaigns.find(record => record.id === id)
  if (kind === 'social') return records.social.find(record => record.id === id)
  return records.seo.find(record => record.articleId === id)
}
