import 'server-only'

import { campaignHref } from '@/lib/campaigns'
import { taskContext, type TaskContext } from '@/lib/tasks/data'
import { param, uuid, type Params } from '@/lib/social-plan'
import { calendarFilters, calendarKinds, calendarPath, calendarViews, calendarWindow, validDay, wibDay, wibMidnight,
  type CalendarEvent, type CalendarKind, type CalendarView,
} from './model'

export const calendarContext = taskContext

export async function planningOptions({ client,project }: TaskContext) {
  const tenant=project.id
  const [members,campaigns,reminders] = await Promise.all([
    client.rpc('campaign_owners',{ tenant }),
    client.from('campaigns').select('id,name').eq('workspace_id',tenant).is('deleted_at',null).order('name'),
    client.rpc('meeting_reminders',{ tenant }),
  ])
  if (members.error || campaigns.error || reminders.error) throw new Error('Unable to load project scheduling options.')
  return { members:members.data,campaigns:campaigns.data,reminders:reminders.data }
}

export function calendarQuery(params: Params, today: string) {
  const requestedView=param(params,'view')
  const view:CalendarView = Object.hasOwn(calendarViews,requestedView) ? requestedView as CalendarView : 'month'
  const requestedDay=param(params,'date')
  const day=validDay(requestedDay) ? requestedDay : today
  const requestedCategory=param(params,'category')
  const category=Object.hasOwn(calendarFilters,requestedCategory) ? requestedCategory : ''
  const campaign=param(params,'campaign')
  const member=param(params,'member')
  return { view, day, category, campaign:uuid.test(campaign) ? campaign : '', member:uuid.test(member) ? member : '' }
}

export function calendarKind(value: string): value is CalendarKind { return Object.hasOwn(calendarKinds,value) }

export async function calendarEvents({ client,project }: TaskContext, query: ReturnType<typeof calendarQuery>) {
  const window = calendarWindow(query.day,query.view)
  const args = {
    tenant:project.id, window_start:wibMidnight(window.first),window_end:wibMidnight(window.until),
    category:query.category || null,campaign:query.campaign || null,member:query.member || null,
  }
  const events:CalendarEvent[]=[]
  for (let start=0; ; start+=500) {
    const { data,error }=await client.rpc('marketing_calendar',args).range(start,start+499)
    if (error) throw new Error('Unable to load marketing events.')
    events.push(...data)
    if (data.length<500) return events
  }
}

export async function approvalChoices({ client,project }: TaskContext) {
  const { data,error } = await client.from('contents').select('id,title,kind').eq('workspace_id',project.id)
    .is('deleted_at',null).is('approval_deadline',null).order('title').limit(1000)
  if (error) throw new Error('Unable to load content.')
  return data
}

export function relatedSource(event: CalendarEvent, workspace: string) {
  const withParam=(path:string,key:string) => path+'?'+new URLSearchParams({ workspace,[key]:event.reference_id })
  const withContent=event.kind==='production' || event.kind==='approval'
  if (event.kind==='social' || (withContent && event.subtitle==='social')) return withParam('/content-plan/social-media','edit')
  if (event.kind==='website' || (withContent && event.subtitle==='seo')) return withParam('/content-plan/seo','edit')
  if (event.kind==='meeting') return withParam('/meetings','meeting')
  if (event.kind==='task') return withParam('/kanban','task')
  if (event.kind==='campaign_start' || event.kind==='campaign_end') return campaignHref(workspace,{ campaign:event.id,tab:'timeline' })
  return null
}

export function calendarToday() { return wibDay(Date.now()) }

export function calendarReturn(fields: FormData) {
  const get = (key:string) => {
    const value=fields.get(key)
    return typeof value==='string' ? value : ''
  }
  const query=calendarQuery({ view:get('view'),date:get('date'),category:get('filter_category'),
    campaign:get('filter_campaign'),member:get('filter_member') },calendarToday())
  const search=new URLSearchParams({ workspace:get('workspace'),view:query.view,date:query.day,
    category:query.category,campaign:query.campaign,member:query.member })
  return calendarPath+'?'+search
}
