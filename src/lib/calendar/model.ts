export const calendarPath = '/calendar'
export const meetingsPath = '/meetings'

export const meetingCategories = {
  general:'General', planning:'Planning', review:'Review', client:'Client', production:'Production',
} as const
export const meetingStatuses = { scheduled:'Scheduled',completed:'Completed',cancelled:'Cancelled' } as const
export const recurrenceOptions = { weekly:'Weekly',biweekly:'Every two weeks',monthly:'Monthly' } as const
export const reminderOptions = { 0:'Off',10:'10 minutes',15:'15 minutes',30:'30 minutes',60:'1 hour',1440:'1 day' } as const
export const noteTemplates = {
  planning:'Objectives\n\nPriorities\n\nRisks and constraints\n\nNext steps',
  review:'Performance highlights\n\nDiscussion\n\nDecisions\n\nFollow-up',
  client:'Attendees and context\n\nClient feedback\n\nAgreements\n\nFollow-up',
} as const

export type Meeting = {
  id:string; workspace_id:string; title:string; starts_at:string; ends_at:string; updated_at:string; deleted_at:string | null
  category:keyof typeof meetingCategories; status:keyof typeof meetingStatuses; organizer_id:string; campaign_id:string | null
  location:string | null; online_url:string | null; supporting_documents:string[]
  agenda:string | null; notes:string | null; discussion_summary:string | null; key_decisions:string | null
  reminder_minutes:number; series_id:string | null; occurrence_index:number | null; recurrence:keyof typeof recurrenceOptions | null
}
export type MeetingParticipant = { id:string; workspace_id:string; meeting_id:string; user_id:string; deleted_at:string | null }
export type MeetingHistory = { id:string; actor:string; action:string; occurred_at:string }
export type MeetingReminder = Pick<Meeting,'id'|'title'|'starts_at'|'location'|'online_url'>

export const calendarKinds = {
  social:'Social publication',website:'Website publication',campaign_start:'Campaign start',campaign_end:'Campaign end',
  meeting:'Meeting',task:'Task deadline',production:'Production deadline',approval:'Approval deadline',marketing:'Marketing event',
} as const
export const calendarFilters = {
  social:'Social publications',website:'Website publications',campaign:'Campaign dates',meeting:'Meetings',
  task:'Task deadlines',production:'Production deadlines',approval:'Approval deadlines',marketing:'Marketing events',
} as const
export const calendarViews = { day:'Day',week:'Week',month:'Month' } as const
export type CalendarKind = keyof typeof calendarKinds
export type CalendarView = keyof typeof calendarViews
export type CalendarEvent = {
  kind:CalendarKind; id:string; reference_id:string; title:string; subtitle:string | null
  starts_at:string; ends_at:string | null; all_day:boolean; status:string; version:string; movable:boolean
  campaign_ids:string[]; member_ids:string[]
}
export type MarketingEvent = {
  id:string; workspace_id:string; title:string; description:string; starts_at:string; ends_at:string
  owner_id:string | null; campaign_id:string | null; updated_at:string; cancelled_at:string | null
}

export const timeZone = 'Asia/Jakarta'
const dayMs = 86400000
const localDay = new Intl.DateTimeFormat('en-CA',{ timeZone,year:'numeric',month:'2-digit',day:'2-digit' })
const localClock = new Intl.DateTimeFormat('en-GB',{ timeZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23' })
const label = new Intl.DateTimeFormat('en-GB',{ timeZone, weekday:'short',day:'numeric',month:'short' })
const monthLabel = new Intl.DateTimeFormat('en-GB',{ timeZone,month:'long',year:'numeric' })

export function wibDay(value: string | number | Date) { return localDay.format(new Date(value)) }
export function wibClock(value: string) { return localClock.format(new Date(value)) }
export function wibLabel(day: string) { return label.format(new Date(day+'T00:00:00+07:00')) }
export function wibMonth(day: string) { return monthLabel.format(new Date(day+'T00:00:00+07:00')) }
export function wibMidnight(day: string) { return day+'T00:00:00+07:00' }
export function wibTimestamp(value: string) { return wibDay(value) + ' ' + wibClock(value) + ' WIB' }
export function wibInput(value?: string | null) { return value ? wibDay(value)+'T'+wibClock(value) : '' }
export function validDay(day: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day+'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===day
}
export function shiftDay(day: string, offset: number) {
  return new Date(Date.parse(day+'T00:00:00Z')+offset*dayMs).toISOString().slice(0,10)
}
function monday(day: string) {
  return shiftDay(day,-((new Date(day+'T00:00:00Z').getUTCDay()+6)%7))
}
function shiftMonth(day: string, offset: number) {
  const date = new Date(day.slice(0,7)+'-01T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth()+offset)
  return date.toISOString().slice(0,10)
}
export function calendarWindow(day: string, view: CalendarView) {
  if (view==='day') return { first:day, until:shiftDay(day,1), previous:shiftDay(day,-1), next:shiftDay(day,1),days:[day] }
  const first = view==='week' ? monday(day) : monday(day.slice(0,7)+'-01')
  const nextMonth = shiftMonth(day,1)
  const until = view==='week' ? shiftDay(first,7) : shiftDay(monday(shiftDay(nextMonth,-1)),7)
  const count = (Date.parse(until)-Date.parse(first))/dayMs
  return {
    first,until,days:Array.from({ length:count },(_,index) => shiftDay(first,index)),
    previous:view==='week' ? shiftDay(day,-7) : shiftMonth(day,-1), next:view==='week' ? shiftDay(day,7) : nextMonth,
  }
}
export function eventKey(event: Pick<CalendarEvent,'kind'|'id'>) { return event.kind + ':' + event.id }
export function eventsOn(events: CalendarEvent[], day: string) {
  const start=Date.parse(wibMidnight(day))
  const end=Date.parse(wibMidnight(shiftDay(day,1)))
  return events.filter(event => {
    const starts=Date.parse(event.starts_at)
    return starts<end && (event.ends_at ? Date.parse(event.ends_at)>start : starts>=start)
  })
}
export function calendarHref(workspace: string, params: Record<string,string> = {}) {
  return calendarPath+'?'+new URLSearchParams({ workspace,...params })
}
export function meetingHref(workspace: string, params: Record<string,string> = {}) {
  return meetingsPath+'?'+new URLSearchParams({ workspace,...params })
}
export function mayDrop(event: CalendarEvent, day: string, today: string) {
  return event.movable && wibDay(event.starts_at)!==day && (event.kind!=='social' || day>=today)
}
