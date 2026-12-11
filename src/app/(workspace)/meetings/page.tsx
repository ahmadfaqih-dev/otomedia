import Link from 'next/link'
import { Empty, Panel } from '@/components/ui'
import { DataTable, LinkValue, MemberSelect, NumberInput, ProjectFilter, SelectField, SelectionList, TextArea, TextInput } from '@/components/seo/ui'
import { param, uuid, type Params } from '@/lib/social-plan'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { calendarContext, planningOptions } from '@/lib/calendar/data'
import {
  calendarHref, meetingCategories, meetingHref, meetingsPath, meetingStatuses, recurrenceOptions,
  reminderOptions, validDay, wibDay, wibInput, wibMidnight, wibTimestamp, type Meeting,
} from '@/lib/calendar/model'
import { MinutesField, PlanningForm, ReminderStrip } from '@/components/meetings/forms'
import { taskHref, taskStatuses } from '@/lib/tasks/model'
import type { TaskContext } from '@/lib/tasks/data'
import { TaskForm } from '../kanban/forms'

export const metadata = { title:'Meetings' }

type Options = Awaited<ReturnType<typeof planningOptions>>

async function ActionItems({ context, meeting, members }: { context:TaskContext; meeting:Meeting; members:Options['members'] }) {
  const { client,project,manager }=context
  const tenant=project.id
  const items=await client.from('meeting_action_items').select('*').eq('workspace_id',tenant)
    .eq('meeting_id',meeting.id).is('deleted_at',null).order('due_at').order('id')
  if (items.error) throw new Error('Unable to load action items.')
  const ids=items.data.flatMap(item => item.task_id ? [item.task_id] : [])
  const tasks=ids.length ? await client.from('tasks').select('id,status,due_at').eq('workspace_id',tenant).in('id',ids) : null
  if (tasks?.error) throw new Error('Unable to load linked tasks.')
  const linkedTasks=new Map(tasks?.data?.map(task => [task.id,task]))
  const names=new Map(members.map(member => [member.id,member.label]))
  const activeMembers=members.filter(member => member.active)
  const canAdd=manager && meeting.status!=='cancelled' && activeMembers.length>0
  return <Panel title="Action items">
    {items.data.length ? <ul className="task-checklist">{items.data.map(item => {
      const linked=item.task_id ? linkedTasks.get(item.task_id) : undefined
      const status=linked?.status
      const deadline=linked ? linked.due_at : item.due_at
      return <li key={item.id}><div>
        <strong>{item.title}</strong><p>{names.get(item.assignee_id) ?? 'Former member'} · {deadline ? 'Due '+wibDay(deadline) : 'No due date'}</p>
        <p>{status ? taskStatuses[status] : item.completed_at ? 'Done' : item.task_id ? 'Linked task unavailable' : 'Open'}</p>
      </div>{item.task_id && status ? <Link className="button" href={taskHref(tenant,{ task:item.task_id })}>Open task</Link>
        : !item.task_id && !item.completed_at && manager && meeting.status!=='cancelled' &&
          <TaskForm operation="meeting" workspace={tenant} label="Create linked task" values={{ source:item.id }} compact/>}</li>
    })}</ul> : <Empty message="No action items for this meeting."/>}
    {canAdd && <TaskForm key={meeting.id} operation="meeting_item" workspace={tenant} values={{ source:meeting.id }} label="Add action item">
      <div className="social-fields">
        <TextInput label="Action item title" name="title" required/>
        <TextInput label="Follow-up deadline (WIB)" name="due_on" type="date" required/>
        <label>Assignee<select name="assignee_id" required defaultValue="">
          <option value="">Select an assignee</option>
          {activeMembers.map(member => <option key={member.id} value={member.id}>{member.label}</option>)}
        </select></label>
      </div>
    </TaskForm>}
  </Panel>
}

function MeetingFields({ meeting, options, participants, actor, date, editable }: {
  meeting?:Meeting; options:Options; participants:string[]; actor:string; date:string; editable:boolean
}) {
  const campaigns=Object.fromEntries(options.campaigns.map(campaign => [campaign.id,campaign.name]))
  if (meeting?.campaign_id && !campaigns[meeting.campaign_id]) campaigns[meeting.campaign_id]='Archived campaign'
  const people=options.members.filter(member => member.active || participants.includes(member.id))
  const missing=participants.filter(id => !people.some(person => person.id===id))
  const duration=meeting ? Math.round((Date.parse(meeting.ends_at)-Date.parse(meeting.starts_at))/60000) : 60
  const statusOptions: Record<string,string>=meeting?.status==='cancelled' ? { cancelled:meetingStatuses.cancelled } :
    meeting ? { scheduled:meetingStatuses.scheduled,completed:meetingStatuses.completed } : { scheduled:meetingStatuses.scheduled }

  return <fieldset className="task-fieldset" disabled={!editable}>
    <legend>Meeting details</legend>
    <div className="social-fields">
      <TextInput label="Meeting title" name="title" value={meeting?.title} required/>
      <SelectField label="Meeting category" name="category" value={meeting?.category ?? 'general'} options={meetingCategories}/>
      <TextInput label="Starts (WIB)" name="starts_at" value={meeting ? wibInput(meeting.starts_at) : date+'T09:00'} type="datetime-local" required/>
      <NumberInput label="Duration (minutes)" name="duration" value={duration} min={5} max={1440}/>
      <MemberSelect label="Organizer" name="organizer_id" value={meeting?.organizer_id ?? actor} members={options.members}/>
      <SelectField label="Related campaign" name="campaign_id" value={meeting?.campaign_id} options={campaigns} blank="None"/>
      <TextInput label="Location" name="location" value={meeting?.location} max={500}/>
      <TextInput label="Online meeting URL" name="online_url" value={meeting?.online_url} type="url" max={2048}/>
      <SelectField label="Meeting status" name="status" value={meeting?.status ?? 'scheduled'} options={statusOptions}/>
      <SelectField label="In-app reminder" name="reminder_minutes" value={String(meeting?.reminder_minutes ?? 30)} options={reminderOptions}/>
      {!meeting && <>
        <SelectField label="Repeat" name="recurrence" options={recurrenceOptions} blank="Does not repeat"/>
        <NumberInput label="Occurrences (including the first)" name="occurrences" value={2} min={2} max={52}/>
      </>}
    </div>
    {meeting?.recurrence && <p>Recurring meeting · {recurrenceOptions[meeting.recurrence]} · Occurrence {(meeting.occurrence_index ?? 0)+1}</p>}
    <SelectionList label="Participants" name="participants" selected={participants} options={[
      ...people.map(person => ({ id:person.id,label:person.label })),
      ...missing.map(id => ({ id,label:'Former member' })),
    ]}/>
    <TextArea label="Agenda" name="agenda" value={meeting?.agenda} max={20000}/>
    <TextArea label="Supporting documents (one URL per line)" name="supporting_documents"
      value={meeting?.supporting_documents.join('\n')} max={103000} rows={3}/>
    {meeting?.supporting_documents.length ? <ul>{meeting.supporting_documents.map(url => <li key={url}><LinkValue value={url}/></li>)}</ul> : null}
    <MinutesField key={meeting?.updated_at ?? 'draft'} initial={meeting?.notes ?? ''} editable={editable}/>
    <TextArea label="Discussion summary" name="discussion_summary" value={meeting?.discussion_summary} max={20000}/>
    <TextArea label="Key decisions" name="key_decisions" value={meeting?.key_decisions} max={20000}/>
  </fieldset>
}

const historyLabels:Record<string,string> = {
  meeting_created:'Created meeting',meeting_updated:'Updated meeting',meeting_rescheduled:'Rescheduled meeting',
  meeting_completed:'Completed meeting',meeting_cancelled:'Cancelled meeting',
}
const pageSize=25

export default async function MeetingsPage({ searchParams }: { searchParams:Promise<Params> }) {
  if ((await getWorkspaceSession()).mode==='demo') return <div className="page"><h1>Meetings</h1>
    <Panel title="Connect Supabase to manage meetings"><Link className="button" href="/">Back to Overview</Link></Panel></div>
  const params=await searchParams
  const context=await calendarContext(param(params,'workspace'))
  if (!context) return <div className="page"><h1>Meetings</h1>
    <Panel title="Project unavailable"><Link className="button" href={meetingsPath}>Open Meetings</Link></Panel></div>
  const { client,project,manager,user }=context
  const tenant=project.id
  const id=param(params,'meeting')
  const creating=id==='new' && manager
  const viewing=uuid.test(id)
  const q=param(params,'q').trim().slice(0,150)
  const status=param(params,'status')
  const category=param(params,'category')
  const campaign=param(params,'campaign')
  const from=param(params,'from')
  const page=Math.max(1,Math.min(10000,Number.parseInt(param(params,'page'),10) || 1))

  let query=client.from('meetings').select('id,title,category,status,starts_at,ends_at,organizer_id,campaign_id',{ count:'exact' })
    .eq('workspace_id',tenant).is('deleted_at',null)
  if (q) query=query.ilike('title','%'+q.replace(/[\\%_]/g,'\\$&')+'%')
  if (Object.hasOwn(meetingStatuses,status)) query=query.eq('status',status as Meeting['status'])
  if (Object.hasOwn(meetingCategories,category)) query=query.eq('category',category as Meeting['category'])
  if (uuid.test(campaign)) query=query.eq('campaign_id',campaign)
  if (validDay(from)) query=query.gte('starts_at',wibMidnight(from))
  const [options,results,selected,participantRows,history]=await Promise.all([
    planningOptions(context),
    id ? null : query.order('starts_at',{ ascending:false }).order('id').range((page-1)*pageSize,page*pageSize-1),
    viewing ? client.from('meetings').select('*').eq('workspace_id',tenant).eq('id',id).is('deleted_at',null).maybeSingle() : null,
    viewing ? client.from('meeting_participants').select('user_id').eq('workspace_id',tenant).eq('meeting_id',id).is('deleted_at',null) : null,
    viewing ? client.rpc('meeting_history',{ tenant,item:id }) : null,
  ])
  if (results?.error || selected?.error || participantRows?.error || history?.error) throw new Error('Unable to load meeting records.')
  const meeting=selected?.data ?? undefined
  const fields={ q,status,category,campaign,from,page:String(page) }
  const targetDate=param(params,'date')
  const date=validDay(targetDate) ? targetDate : wibDay(Date.now())
  const names=new Map(options.members.map(member => [member.id,member.label]))
  const campaigns=Object.fromEntries(options.campaigns.map(c => [c.id,c.name]))
  const fieldsBody=(record?:Meeting, editable=true) => <MeetingFields meeting={record} options={options}
    participants={participantRows?.data?.map(row => row.user_id) ?? []} actor={user.id} date={date} editable={editable}/>

  return <div className="page">
    <div className="page-heading"><div><h1>Meetings</h1><p>Schedule meetings, document decisions and follow up on action items.</p></div>
      <ProjectFilter path={meetingsPath} project={project} projects={context.projects}/></div>
    <div className="social-section">
      <div className="social-controls">
        {id && <Link className="button" href={meetingHref(tenant,fields)}>Back to meetings</Link>}
        {!id && manager && <Link className="button social-button-primary" href={meetingHref(tenant,{ meeting:'new' })}>New meeting</Link>}
        <Link className="button" href={calendarHref(tenant,meeting ? { date:wibDay(meeting.starts_at) } : {})}>Marketing Calendar</Link>
      </div>
      {param(params,'notice')==='saved' && <p className="card state" role="status">Meeting saved.</p>}
      {param(params,'notice')==='invalid' && <p className="card state" role="alert">Meeting changes could not be saved.</p>}
      <ReminderStrip reminders={options.reminders} workspace={tenant}/>
      {creating || meeting ? <>
        <Panel title={meeting?.title ?? 'New meeting'} description={meeting ? wibTimestamp(meeting.starts_at) : undefined}
          action={meeting?.status==='scheduled' && manager ? <PlanningForm kind="meeting" label="Cancel meeting"
            confirm="Cancel this meeting occurrence?" values={{ workspace:tenant,id:meeting.id,version:meeting.updated_at,operation:'cancel' }}/> : undefined}>
          {meeting?.online_url && <p><a className="text-link" href={meeting.online_url} target="_blank" rel="noreferrer">Join online meeting</a></p>}
          {manager && meeting?.status!=='cancelled' ? <PlanningForm key={meeting?.updated_at ?? tenant} kind="meeting"
            label={creating ? 'Create meeting' : 'Save meeting'} values={{ workspace:tenant,operation:'save',
              ...(meeting ? { id:meeting.id,version:meeting.updated_at } : { request_id:crypto.randomUUID() }) }}>
            {fieldsBody(meeting)}
          </PlanningForm> : <div className="auth-form task-form">{fieldsBody(meeting,false)}</div>}
        </Panel>
        {meeting && <>
          <ActionItems context={context} meeting={meeting} members={options.members}/>
          <Panel title="Meeting history">
            {history?.data?.length ? <ul className="task-feed">{history.data.map(entry => <li key={entry.id}>
              <strong>{entry.actor}</strong> · {historyLabels[entry.action] ?? entry.action}
              <time dateTime={entry.occurred_at}>{wibTimestamp(entry.occurred_at)}</time>
            </li>)}</ul> : <Empty message="No activity recorded."/>}
          </Panel>
        </>}
      </> : id ? <Panel title="Meeting unavailable"><Empty message="This meeting is unavailable."/></Panel> : <Panel title="Meeting schedule">
        <form className="auth-form" action={meetingsPath}>
          <input type="hidden" name="workspace" value={tenant}/>
          <div className="social-fields">
            <TextInput label="Search meeting title" name="q" value={q} max={150} type="search"/>
            <SelectField label="Category" name="category" value={category} options={meetingCategories} blank="All categories"/>
            <SelectField label="Status" name="status" value={status} options={meetingStatuses} blank="All statuses"/>
            <SelectField label="Campaign" name="campaign" value={campaign} options={campaigns} blank="All campaigns"/>
            <TextInput label="From date (WIB)" name="from" value={from} type="date"/>
          </div>
          <div className="social-controls"><button className="button">Apply filters</button>
            <Link className="text-link" href={meetingHref(tenant)}>Clear</Link></div>
        </form>
        {results?.data?.length ? <DataTable label="Meetings" headers={['Meeting','Category','Starts (WIB)','Duration','Organizer','Status']}>
          {results.data.map(row => <tr key={row.id}>
            <th scope="row"><Link className="text-link" href={meetingHref(tenant,{ ...fields,meeting:row.id })}>{row.title}</Link></th>
            <td>{meetingCategories[row.category]}</td><td><time dateTime={row.starts_at}>{wibTimestamp(row.starts_at)}</time></td>
            <td>{Math.round((Date.parse(row.ends_at)-Date.parse(row.starts_at))/60000)} min</td>
            <td>{names.get(row.organizer_id) ?? 'Former member'}</td><td>{meetingStatuses[row.status]}</td>
          </tr>)}
        </DataTable> : <Empty message="No meetings match these filters."/>}
        <nav className="social-controls seo-pagination" aria-label="Meeting pages">
          {page>1 && <Link className="button" href={meetingHref(tenant,{ ...fields,page:String(page-1) })}>Previous</Link>}
          <span>Page {page} · {results?.count ?? 0} meetings</span>
          {page*pageSize<(results?.count ?? 0) && <Link className="button" href={meetingHref(tenant,{ ...fields,page:String(page+1) })}>Next</Link>}
        </nav>
      </Panel>}
    </div>
  </div>
}
