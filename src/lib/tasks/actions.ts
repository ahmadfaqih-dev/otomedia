'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { date, list, selectedIds, text, validId } from '@/lib/seo/validation'
import { taskContext } from './data'
import { isTaskStatus, taskCategories, taskFileLimit, taskFileTypes, taskHref, taskPath, type Task, type TaskStatus } from './model'

type TaskOperation = 'save'|'comment'|'child_add'|'child_toggle'|'child_archive'|'meeting'|'meeting_item'

function optionalId(form: FormData, name: string) {
  const value = text(form,name)
  return value ? validId(value) : null
}

function version(value: string) {
  if (!/^\d{1,10}$/.test(value) || Number(value)<1 || Number(value)>2147483647) throw new Error('Reload this task before saving.')
  return Number(value)
}

function hours(form: FormData, name: string) {
  const value = text(form,name)
  if (!value) return null
  if (!/^\d+(\.\d{1,2})?$/.test(value) || Number(value)>10000) throw new Error('Enter hours from 0 to 10000 with up to two decimal places.')
  return Number(value)
}

function taskInput(form: FormData, item: string | null, manager: boolean) {
  const title = text(form,'title')
  if (!title) throw new Error('Enter a task title.')
  const starts_on = date(form,'starts_on')
  const due_on = date(form,'due_on')
  if (starts_on && due_on && starts_on > due_on) throw new Error('Due date must be on or after the start date.')
  const common = {
    title, starts_on, due_on, description:text(form,'description',20000), estimated_hours:hours(form,'estimated_hours'),
    actual_hours:hours(form,'actual_hours'), labels:list(text(form,'labels',1025), /[;,\n]/,25,40),
    version:item ? version(text(form,'version')) : null,
  }
  if (!manager) return common
  const category = text(form,'category')
  const priority = Number(text(form,'priority'))
  const source_kind = text(form,'source_kind') || null
  if (!Object.hasOwn(taskCategories,category) || ![1,2,3,4].includes(priority) ||
    (source_kind && !['social','seo','campaign'].includes(source_kind))) throw new Error('Choose a valid category, priority and source.')
  return {
    ...common, category,priority, source_kind, source:optionalId(form,'source'),creation_key:item ? null : validId(text(form,'creation_key')),
    reporter_id:optionalId(form,'reporter_id'),reviewer_id:optionalId(form,'reviewer_id'),
    campaign_id:optionalId(form,'campaign_id'),content_id:optionalId(form,'content_id'),seo_content_id:optionalId(form,'seo_content_id'),
    assignees:selectedIds(form,'assignees',100),dependencies:selectedIds(form,'dependencies',100),
  }
}

function dbMessage(error: { code:string; message:string }) {
  if (error.code === '40001') return 'The task changed. Refresh and try again.'
  if (error.code === '42501') return 'You do not have permission for this task change.'
  if (error.code === '22023') return error.message
  return 'The task change could not be saved. Check the inputs and try again.'
}

export async function moveTask(workspace: string, item: string, target: TaskStatus, expectedVersion: number):
  Promise<{ task:Task } | { error:string }> {
  try {
    if (!isTaskStatus(target) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || expectedVersion > 2147483647) {
      return { error:'Select a valid task and status.' }
    }
    const context = await taskContext(validId(workspace))
    if (!context?.canEdit) return { error:'You do not have permission to move this task.' }
    const { data,error } = await context.client.rpc('task_write',{
      tenant:context.project.id,item:validId(item),operation:'move',input:{ status:target,version:expectedVersion },
    })
    if (error || !data) return { error:error ? dbMessage(error) : 'The task is unavailable.' }
    revalidatePath(taskPath)
    revalidatePath('/meetings')
    return { task:data }
  } catch {
    return { error:'Unable to save the task move.' }
  }
}

export async function saveTask(form: FormData): Promise<string> {
  const operations: readonly TaskOperation[] = ['save','comment','child_add','child_toggle','child_archive','meeting','meeting_item']
  let workspace: string
  let item: string | null
  let operation: TaskOperation
  let result: Task | null
  try {
    workspace = validId(text(form,'workspace'))
    item = optionalId(form,'id')
    const requested = operations.find(value => value === form.get('operation'))
    if (!requested) return 'Invalid task operation.'
    operation = requested
    const context = await taskContext(workspace)
    if (!context?.canEdit || ((!item || operation === 'meeting' || operation === 'meeting_item') && !context.manager)) {
      return 'You do not have permission for this task change.'
    }
    let input: Record<string,unknown>
    switch (operation) {
      case 'save': input = taskInput(form,item,context.manager); break
      case 'comment': {
        const body = text(form,'body',10000)
        if (!body) return 'Enter a comment.'
        const mentions = selectedIds(form,'mentions',20)
        const tagged = [body,...mentions.map(id => '@{'+id+'}')].join(' ')
        if (tagged.length>10000) return 'Comment and mentions exceed 10,000 characters.'
        input = { body:tagged }
        break
      }
      case 'child_add': {
        const title = text(form,'title')
        const kind = text(form,'kind')
        if (!title || (kind !== 'subtask' && kind !== 'checklist')) return 'Enter a title for the item.'
        input = { title,kind }
        break
      }
      case 'child_toggle':
      case 'child_archive':
        input = { child_id:validId(text(form,'child_id')),completed:form.get('completed') === 'true' }
        break
      case 'meeting':
        input = { source:validId(text(form,'source')) }
        break
      case 'meeting_item': {
        const title = text(form,'title')
        const due_on = date(form,'due_on')
        if (!title || !due_on) return 'Enter a title and due date.'
        input = { source:validId(text(form,'source')),title,due_on,assignee_id:validId(text(form,'assignee_id')) }
        break
      }
    }
    const { data,error } = await context.client.rpc('task_write',{ tenant:workspace,item,operation,input })
    if (error) return dbMessage(error)
    result = data
  } catch (error) {
    return error instanceof Error ? error.message : 'The task change could not be saved.'
  }
  revalidatePath(taskPath)
  revalidatePath('/meetings')
  if (operation === 'meeting_item') redirect('/meetings?' + new URLSearchParams({ workspace,meeting:text(form,'source') }))
  const currentView = text(form,'view')
  const task = result?.id ?? item
  const params: Record<string,string> = { notice:'saved' }
  if (task) params.task = task
  if (currentView === 'mine' || currentView === 'list') params.view = currentView
  for (const field of ['q','status','assignee','priority','category','label','overdue']) {
    const value = text(form,'filter_' + field,200)
    if (value) params[field] = value
  }
  redirect(taskHref(workspace,params))
}

export async function saveTaskWithoutJs(form: FormData): Promise<void> {
  await saveTask(form)
  const workspace=form.get('workspace')
  const item=form.get('id')
  redirect(typeof workspace === 'string' ? taskHref(workspace,{
    notice:'invalid',...(typeof item === 'string' ? { task:item } : {}),
  }) : taskPath)
}

export async function changeTaskAttachment(workspace: string, task: string, operation: 'reserve'|'confirm'|'cancel',
  payload: { name:string; mime:string; size:number } | { id:string }) {
  try {
    if (!['reserve','confirm','cancel'].includes(operation)) return { error:'Invalid attachment request.' }
    const context = await taskContext(validId(workspace))
    if (!context?.canEdit) return { error:'You do not have permission to attach files.' }
    let input: Record<string,unknown>
    if (operation === 'reserve' && 'name' in payload) {
      if (!payload.name.trim() || payload.name.length>200 || !Number.isInteger(payload.size) ||
        payload.size<1 || payload.size>taskFileLimit || !taskFileTypes.some(type => type === payload.mime)) {
        return { error:'Choose a supported image, PDF or MP4 up to 20 MB.' }
      }
      input = payload
    } else if (operation !== 'reserve' && 'id' in payload) input = { id:validId(payload.id) }
    else return { error:'Invalid attachment request.' }
    const { data,error } = await context.client.rpc('task_attachment',{
      tenant:workspace,item:validId(task),operation,payload:input,
    })
    if (error || !data) return { error:error ? dbMessage(error) : 'Attachment unavailable.' }
    if (operation === 'confirm') revalidatePath(taskPath)
    return { attachment:data }
  } catch {
    return { error:'The attachment could not be saved.' }
  }
}
