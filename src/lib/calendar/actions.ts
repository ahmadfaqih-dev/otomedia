'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { date, httpUrl, list, selectedIds, text, validId } from '@/lib/seo/validation'
import { localTimestamp } from '@/lib/social-plan'
import { calendarContext, calendarKind, calendarReturn } from './data'
import { calendarPath, meetingCategories, meetingHref, meetingsPath, meetingStatuses, recurrenceOptions, reminderOptions, validDay, type CalendarKind } from './model'

function version(value: string) {
  if (!value || !Number.isFinite(Date.parse(value))) throw new Error('Refresh the record before saving.')
  return value
}
function optionalId(form: FormData,name: string) {
  const value = text(form,name)
  return value ? validId(value) : null
}
function required(value: string,label: string) {
  if (!value) throw new Error('Enter ' + label + '.')
  return value
}
function minutes(form: FormData,min: number,max: number) {
  const value=text(form,'duration')
  const count=Number(value)
  if (!/^\d+$/.test(value) || count<min || count>max) throw new Error('Enter a duration from ' + min + ' to ' + max + ' minutes.')
  return count
}
function startsAndEnds(form: FormData,max: number) {
  const start=required(localTimestamp(text(form,'starts_at')),'a start date and time in WIB')
  return { starts_at:start,ends_at:new Date(Date.parse(start)+minutes(form,5,max)*60000).toISOString() }
}
function failure(error: { code:string; message:string }) {
  if (error.code==='42501') return 'You do not have permission for this scheduling change.'
  if (error.code==='40001') return 'The record changed. Refresh and try again.'
  if (error.code==='22023') return error.message
  if (error.code==='23505') return 'That schedule already exists.'
  if (error.code==='23514') return 'Check the dates and the source record’s scheduling rules.'
  return 'The scheduling change could not be saved.'
}
function invalidate() {
  for (const path of [calendarPath,meetingsPath,'/campaigns','/kanban','/content-plan/social-media','/content-plan/seo']) revalidatePath(path)
}

export async function saveMeeting(form: FormData): Promise<string> {
  let workspace: string
  let saved: string
  try {
    workspace=validId(text(form,'workspace'))
    const context=await calendarContext(workspace)
    if (!context?.manager) return 'Only project managers can manage meetings.'
    const item=optionalId(form,'id')
    const operation=text(form,'operation')
    let payload: Record<string,unknown>
    if (operation==='cancel' && item) payload={ version:version(text(form,'version')) }
    else if (operation==='save') {
      const status=text(form,'status') || 'scheduled'
      const category=text(form,'category') || 'general'
      const recurrence=item ? '' : text(form,'recurrence')
      const occurrences=recurrence ? Number(text(form,'occurrences')) : 1
      const reminder=text(form,'reminder_minutes')
      if (!Object.hasOwn(meetingCategories,category) || !Object.hasOwn(meetingStatuses,status) ||
        !Object.hasOwn(reminderOptions,reminder)) return 'Select a valid meeting category, status and reminder.'
      if (recurrence && (!Object.hasOwn(recurrenceOptions,recurrence) || !Number.isInteger(occurrences) ||
        occurrences<2 || occurrences>(recurrence==='monthly' ? 12 : 52))) return 'Choose a valid repeat range.'
      const online=text(form,'online_url',2048)
      payload={
        ...startsAndEnds(form,1440), title:required(text(form,'title'),'a meeting title'),category,status,
        organizer_id:validId(text(form,'organizer_id')),campaign_id:optionalId(form,'campaign_id'),
        location:text(form,'location',500) || null,online_url:online ? httpUrl(online) : null,
        participants:selectedIds(form,'participants',100),
        supporting_documents:list(text(form,'supporting_documents',103000),/\r?\n/,50,2048).map(httpUrl),
        agenda:text(form,'agenda',20000),notes:text(form,'notes',30000),
        discussion_summary:text(form,'discussion_summary',20000),key_decisions:text(form,'key_decisions',20000),
        reminder_minutes:Number(reminder),recurrence:recurrence || null,occurrences,
        ...(item ? { version:version(text(form,'version')) } : { request_id:validId(text(form,'request_id')) }),
      }
    } else return 'Invalid meeting operation.'
    const { data,error }=await context.client.rpc('meeting_write',{ tenant:workspace,item,operation,payload })
    if (error || !data) return error ? failure(error) : 'Meeting unavailable.'
    saved=data
  } catch (error) { return error instanceof Error ? error.message : 'Unable to save meeting.' }
  invalidate()
  redirect(meetingHref(workspace,{ meeting:saved,notice:'saved' }))
}

export async function saveCalendarEvent(form: FormData): Promise<string> {
  try {
    const workspace=validId(text(form,'workspace'))
    const context=await calendarContext(workspace)
    if (!context?.manager) return 'Only project managers can manage calendar events.'
    const operation=text(form,'operation')
    let item: string | null=null
    let payload: Record<string,unknown>
    if (operation==='create') payload={
      ...startsAndEnds(form,10080),title:required(text(form,'title'),'an event title'),
      request_id:validId(text(form,'request_id')),description:text(form,'description',10000),
      owner_id:optionalId(form,'owner_id'),campaign_id:optionalId(form,'campaign_id'),
    }
    else if (operation==='approval') {
      item=validId(text(form,'id'))
      payload={ day:required(date(form,'day') ?? '','a deadline') }
    } else if (operation==='cancel_event') {
      item=validId(text(form,'id'))
      payload={ version:version(text(form,'version')) }
    } else return 'Invalid calendar operation.'
    const { error }=await context.client.rpc('calendar_write',{ tenant:workspace,item,operation,payload })
    if (error) return failure(error)
  } catch (error) { return error instanceof Error ? error.message : 'Unable to save event.' }
  invalidate()
  redirect(calendarReturn(form)+'&notice=saved')
}

export async function rescheduleCalendar(workspace: string, kind: CalendarKind, id: string, target: string, expected: string) {
  try {
    if (!calendarKind(kind) || !validDay(target)) return { error:'Choose a valid event and date.' }
    const context=await calendarContext(validId(workspace))
    if (!context?.canEdit || (kind!=='task' && !context.manager)) return { error:'You do not have permission to move this event.' }
    const { error }=await context.client.rpc('calendar_write',{
      tenant:workspace,item:validId(id),operation:'move',payload:{ kind,day:target,version:version(expected) },
    })
    if (error) return { error:failure(error) }
    invalidate()
    return { saved:true }
  } catch { return { error:'The event could not be rescheduled.' } }
}

export async function submitMeetingWithoutJs(form: FormData): Promise<void> {
  await saveMeeting(form)
  redirect(meetingsPath+'?notice=invalid')
}

export async function submitCalendarWithoutJs(form: FormData): Promise<void> {
  await saveCalendarEvent(form)
  redirect(calendarReturn(form)+'&notice=invalid')
}
