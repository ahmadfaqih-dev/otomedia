export const taskPath = '/kanban'
export const taskStatuses = {
  backlog: 'Backlog', todo: 'To Do', in_progress: 'In Progress', review: 'In Review',
  revision: 'Revision', approved: 'Approved', done: 'Done',
} as const
export const taskCategories = {
  general: 'General', competitor: 'Competitor research', audit: 'Audit', social: 'Social Media',
  seo: 'SEO', campaign: 'Campaign', meeting: 'Meeting',
} as const
export const taskPriorities = { 1: 'Urgent', 2: 'High', 3: 'Normal', 4: 'Low' } as const
export const assetBucket = 'workspace-assets'
export const taskFileTypes = ['image/jpeg','image/png','image/webp','application/pdf','video/mp4'] as const
export const taskFileLimit = 20 * 1024 * 1024
export type TaskStatus = keyof typeof taskStatuses
export type TaskSource = 'campaign' | 'social' | 'seo'
export type Task = {
  id: string; workspace_id: string; created_by: string | null; title: string; description: string
  category: keyof typeof taskCategories; status: TaskStatus; priority: keyof typeof taskPriorities
  sort_key: number; version: number; campaign_id: string | null; content_id: string | null; seo_content_id: string | null
  reporter_id: string | null; reviewer_id: string | null; starts_on: string | null; due_at: string | null
  estimated_hours: number | null; actual_hours: number | null; labels: string[]
  completed_at: string | null; deleted_at: string | null
}
export type TaskAssignee = { id: string; workspace_id: string; task_id: string; user_id: string; deleted_at: string | null }
export type TaskChild = {
  id: string; workspace_id: string; task_id: string; title: string; kind: 'subtask' | 'checklist'
  completed_at: string | null; deleted_at: string | null
}
export type TaskDependency = { workspace_id: string; task_id: string; depends_on_id: string }
export type TaskComment = {
  id: string; workspace_id: string; task_id: string | null; author_id: string; body: string
  created_at: string; deleted_at: string | null
}
export type TaskAttachment = {
  id: string; workspace_id: string; task_id: string | null; file_name: string; object_path: string
  mime_type: string; byte_size: number; upload_pending: boolean; deleted_at: string | null
}
export type TaskEvent = { id: string; label: string; action: string; occurred_at: string; details: { from?: TaskStatus; to?: TaskStatus } }
export type MeetingItem = {
  id: string; workspace_id: string; meeting_id: string; task_id: string | null
  title: string; due_at: string; assignee_id: string; completed_at: string | null; deleted_at: string | null
}
export type TaskCard = Task & { assignees: string[]; checklist: { total: number; completed: number }; canMove: boolean }
export type TaskFilters = { q: string; status: string; assignee: string; priority: string; category: string; label: string; overdue: string }

export function taskHref(workspace: string, params: Record<string,string> = {}) {
  return taskPath + '?' + new URLSearchParams({ workspace, ...params })
}

export function taskFromRecord(workspace: string, kind: TaskSource, record: string) {
  return taskHref(workspace,{ task:'new', source_kind:kind, source:record })
}

export function isTaskStatus(value: string): value is TaskStatus {
  return Object.hasOwn(taskStatuses,value)
}

const wibDay = new Intl.DateTimeFormat('en-CA',{ timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit' })
export function dueDay(value: string | null) {
  return value ? wibDay.format(new Date(value)) : ''
}

export function isOverdue(task: Pick<Task,'status'|'due_at'>, now: number) {
  return task.status !== 'done' && task.due_at !== null && Date.parse(task.due_at) < now
}

export function taskProgress(children: Pick<TaskChild,'completed_at'>[]) {
  return { total:children.length, completed:children.filter(child => child.completed_at !== null).length }
}

export function visibleTasks(cards: TaskCard[], filters: TaskFilters, now: number, actor: string, mine: boolean) {
  const query = filters.q.toLocaleLowerCase('id-ID')
  return cards.filter(task => (
    (!mine || task.assignees.includes(actor)) &&
    (!query || [task.title,task.description,...task.labels].some(value => value.toLocaleLowerCase('id-ID').includes(query))) &&
    (!filters.assignee || (filters.assignee === 'unassigned' ? !task.assignees.length : task.assignees.includes(filters.assignee))) &&
    (!filters.status || task.status === filters.status) &&
    (!filters.priority || String(task.priority) === filters.priority) &&
    (!filters.category || task.category === filters.category) &&
    (!filters.label || task.labels.includes(filters.label)) &&
    (!filters.overdue || isOverdue(task,now))
  ))
}

export function workload(cards: TaskCard[], now: number) {
  const rows = new Map<string,{ open:number; overdue:number; estimate:number; unestimated:number; actual:number }>()
  for (const task of cards) {
    for (const assignee of task.assignees.length ? task.assignees : ['unassigned']) {
      const row = rows.get(assignee) ?? { open:0,overdue:0,estimate:0,unestimated:0,actual:0 }
      if (task.status !== 'done') {
        row.open++
        if (isOverdue(task,now)) row.overdue++
        if (task.estimated_hours !== null) row.estimate += task.estimated_hours
        else row.unestimated++
      }
      row.actual += task.actual_hours ?? 0
      rows.set(assignee,row)
    }
  }
  return rows
}
