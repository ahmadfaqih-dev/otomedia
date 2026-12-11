import Link from 'next/link'
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react'
import { Empty, Panel } from '@/components/ui'
import { MemberSelect, NumberInput, ProjectFilter, SelectField, TextArea, TextInput } from '@/components/seo/ui'
import { PlanningForm, ReminderStrip } from '@/components/meetings/forms'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { param, type Params } from '@/lib/social-plan'
import { approvalChoices, calendarContext, calendarEvents, calendarQuery, calendarToday, planningOptions, relatedSource } from '@/lib/calendar/data'
import { calendarFilters, calendarHref, calendarPath, calendarViews, calendarWindow, eventKey, meetingHref, shiftDay, wibLabel, wibMonth } from '@/lib/calendar/model'
import { CalendarGrid } from './grid'

export const metadata = { title:'Marketing Calendar' }

export default async function CalendarPage({ searchParams }: { searchParams:Promise<Params> }) {
  if ((await getWorkspaceSession()).mode==='demo') return <div className="page"><h1>Marketing Calendar</h1>
    <Panel title="Connect Supabase to view the marketing schedule"><Link className="button" href="/">Back to Overview</Link></Panel></div>
  const params=await searchParams
  const context=await calendarContext(param(params,'workspace'))
  if (!context) return <div className="page"><h1>Marketing Calendar</h1>
    <Panel title="Project unavailable"><Link className="button" href={calendarPath}>Open Calendar</Link></Panel></div>
  const tenant=context.project.id
  const today=calendarToday()
  const query=calendarQuery(params,today)
  const window=calendarWindow(query.day,query.view)
  const quick=context.manager ? param(params,'quick') : ''
  const [events,options,contents]=await Promise.all([
    calendarEvents(context,query),planningOptions(context),
    quick==='approval' ? approvalChoices(context) : Promise.resolve([]),
  ])
  const names=Object.fromEntries(options.members.map(member => [member.id,member.label]))
  const campaigns=Object.fromEntries(options.campaigns.map(campaign => [campaign.id,campaign.name]))
  const filter={ view:query.view,date:query.day,category:query.category,campaign:query.campaign,member:query.member }
  const formContext={ workspace:tenant,view:query.view,date:query.day,filter_category:query.category,
    filter_campaign:query.campaign,filter_member:query.member }
  const href=(extra:Record<string,string>={}) => calendarHref(tenant,{ ...filter,...extra })
  const title=query.view==='month' ? wibMonth(query.day) : query.view==='week'
    ? wibLabel(window.first)+' – '+wibLabel(shiftDay(window.until,-1)) : wibLabel(query.day)
  const sources=Object.fromEntries(events.flatMap(event => {
    const url=relatedSource(event,tenant)
    return url ? [[eventKey(event),url]] : []
  }))

  return <div className="page">
    <div className="page-heading"><div><h1>Marketing Calendar</h1><p>See publishing, campaign and team schedules in Asia/Jakarta (WIB).</p></div>
      <ProjectFilter path={calendarPath} project={context.project} projects={context.projects}/></div>
    <div className="social-section">
      {param(params,'notice')==='saved' && <p className="card state" role="status">Calendar changes saved.</p>}
      {param(params,'notice')==='invalid' && <p className="card state" role="alert">Calendar changes could not be saved.</p>}
      <ReminderStrip reminders={options.reminders} workspace={tenant}/>
      {context.manager && <nav className="social-controls" aria-label="Quick calendar creation">
        <Link className="button social-button-primary" href={href({ quick:'event' })}><CalendarPlus size={16}/> New marketing event</Link>
        <Link className="button" href={meetingHref(tenant,{ meeting:'new',date:query.day })}>New meeting</Link>
        <Link className="button" href={href({ quick:'approval' })}>Set approval deadline</Link>
      </nav>}
      {quick==='event' && <Panel title="New marketing event" action={<Link className="text-link" href={href()}>Close</Link>}>
        <PlanningForm kind="calendar" label="Create event"
          values={{ ...formContext,operation:'create',request_id:crypto.randomUUID() }}>
          <div className="social-fields">
            <TextInput label="Event title" name="title" required/>
            <TextInput label="Starts (WIB)" name="starts_at" value={query.day+'T09:00'} type="datetime-local" required/>
            <NumberInput label="Duration (minutes)" name="duration" value={60} min={5} max={10080}/>
            <SelectField label="Campaign" name="campaign_id" value={query.campaign} options={campaigns} blank="None"/>
            <MemberSelect label="Owner" name="owner_id" members={options.members} value={context.user.id}/>
          </div>
          <TextArea label="Description" name="description" max={10000} rows={3}/>
        </PlanningForm>
      </Panel>}
      {quick==='approval' && <Panel title="Set approval deadline" action={<Link className="text-link" href={href()}>Close</Link>}>
        {contents.length ? <PlanningForm kind="calendar" label="Save approval deadline" values={{ ...formContext,operation:'approval' }}>
          <div className="social-fields">
            <label>Content<select name="id" required defaultValue=""><option value="">Select content</option>
              {contents.map(content => <option key={content.id} value={content.id}>{content.title} · {content.kind==='seo' ? 'SEO' : 'Social'}</option>)}
            </select></label>
            <TextInput label="Approval due (WIB)" name="day" value={query.day} type="date" required/>
          </div>
        </PlanningForm> : <Empty message="There is no content without an approval deadline in this project."/>}
      </Panel>}
      <Panel title={title} action={<div className="social-controls">
        <Link className="button icon-button" href={href({ date:window.previous })} aria-label="Previous period"><ChevronLeft size={17}/></Link>
        <Link className="button" href={href({ date:today })}>Today</Link>
        <Link className="button icon-button" href={href({ date:window.next })} aria-label="Next period"><ChevronRight size={17}/></Link>
      </div>}>
        <nav className="social-controls" aria-label="Calendar views">
          {Object.entries(calendarViews).map(([value,label]) => <Link className="button" href={href({ view:value })}
            key={value} aria-current={query.view===value ? 'page' : undefined}>{label}</Link>)}
        </nav>
        <form className="auth-form" action={calendarPath}>
          <input type="hidden" name="workspace" value={tenant}/><input type="hidden" name="view" value={query.view}/>
          <div className="social-fields">
            <TextInput label="Go to date (WIB)" name="date" value={query.day} type="date" required/>
            <SelectField label="Category" name="category" value={query.category} options={calendarFilters} blank="All categories"/>
            <SelectField label="Campaign" name="campaign" value={query.campaign} options={campaigns} blank="All campaigns"/>
            <SelectField label="Team member" name="member" value={query.member} options={names} blank="All team members"/>
          </div>
          <div className="social-controls"><button className="button">Apply filters</button>
            <Link className="text-link" href={calendarHref(tenant,{ view:query.view,date:query.day })}>Clear</Link></div>
        </form>
        <CalendarGrid key={tenant+':'+query.view+':'+query.day} events={events} days={window.days} date={query.day} today={today}
          view={query.view} workspace={tenant} names={names} campaignNames={campaigns} sources={sources} formContext={formContext}/>
      </Panel>
    </div>
  </div>
}
