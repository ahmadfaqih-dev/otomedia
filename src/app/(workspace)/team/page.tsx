import Link from 'next/link'
import { Mail, UserRound } from 'lucide-react'
import { Empty,Panel } from '@/components/ui'
import { DataTable,ProjectFilter,SelectField,TextInput } from '@/components/seo/ui'
import { CollaborationForm } from '@/components/collaboration/form'
import { collaborationContext,directory,isWorkspaceAdmin } from '@/lib/collaboration/data'
import { collaborationHref,membershipStatuses,onTimeSummary } from '@/lib/collaboration/model'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { permissionRoles,specializations } from '@/lib/supabase/roles'
import { param,uuid,type Params } from '@/lib/social-plan'
import { taskHref } from '@/lib/tasks/model'

export const metadata={ title:'Team Management' }
const path='/team'
const jobs=Object.fromEntries(specializations.map(value => [value,value]))

export default async function TeamPage({ searchParams }: { searchParams:Promise<Params> }) {
  if ((await getWorkspaceSession()).mode==='demo') return <div className="page"><h1>Team Management</h1>
    <Panel title="Connect Supabase to view your team"><Link className="button" href="/">Back to Overview</Link></Panel></div>
  const params=await searchParams
  const context=await collaborationContext(param(params,'workspace'))
  if (!context) return <div className="page"><h1>Team Management</h1>
    <Panel title="Project unavailable"><Link className="button" href={path}>Open Team Management</Link></Panel></div>
  const tenant=context.project.id
  const rows=await directory(context)
  const admin=isWorkspaceAdmin(context)
  const selection=param(params,'member')
  const chosen=uuid.test(selection) ? rows.find(member => member.user_id===selection) : undefined
  const q=param(params,'q').trim().slice(0,150)
  const status=param(params,'status')
  const filtered=rows.filter(row => (!status || row.status===status) && (!q ||
    [row.display_name,row.email,permissionRoles[row.role_code],row.specialization].some(value => value?.toLowerCase().includes(q.toLowerCase()))))
  const href=(fields:Record<string,string>={}) => collaborationHref(path,tenant,fields)
  const notice=param(params,'notice')
  const assignments=chosen ? await context.client.from('task_assignees').select('task_id').eq('workspace_id',tenant)
    .eq('user_id',chosen.user_id).is('deleted_at',null).limit(50) : null
  const ids=assignments?.data?.map(row => row.task_id) ?? []
  const tasks=ids.length ? await context.client.from('tasks').select('id,title').eq('workspace_id',tenant).in('id',ids)  : null
  if (assignments?.error || tasks?.error) throw new Error('Unable to load assigned tasks.')

  return <div className="page">
    <div className="page-heading"><div><h1>Team Management</h1><p>View project membership and task workload.</p></div>
      <ProjectFilter path={path} project={context.project} projects={context.projects}/></div>
    <div className="social-section">
      <div className="social-controls"><Link className="button" href="/settings"><UserRound size={16}/> My profile</Link>
        {context.manager && <Link className="button" href={collaborationHref('/team/catalog',tenant)}>Project configuration</Link>}
        {admin && <Link className="button social-button-primary" href={href({ invite:'1' })}><Mail size={16}/> Invite member</Link>}
      </div>
      {notice==='saved' && <p className="card state" role="status">Membership saved.</p>}
      {notice==='invited' && <p className="card state" role="status">Invitation recorded. Existing accounts can accept on their next sign-in.</p>}
      {notice==='invalid' && <p className="card state" role="alert">The change could not be saved.</p>}
      {admin && param(params,'invite')==='1' && <Panel title="Invite team member" action={<Link className="text-link" href={href()}>Close</Link>}>
        <CollaborationForm section="team" label="Invite member" values={{ operation:'invite',workspace:tenant }}>
          <div className="social-fields">
            <TextInput label="Email address" name="email" type="email" max={254} required/>
            <SelectField label="Permission role" name="role" options={permissionRoles} value="viewer"/>
            <SelectField label="Job specialization" name="specialization" options={jobs} blank="None"/>
          </div>
        </CollaborationForm>
      </Panel>}
      {chosen && <Panel title={chosen.display_name} description={chosen.email ?? permissionRoles[chosen.role_code]}
        action={<Link className="text-link" href={href()}>Close</Link>}>
        <p>{permissionRoles[chosen.role_code]} · {chosen.specialization ?? 'No specialization'} · {membershipStatuses[chosen.status]}</p>
        {admin && <CollaborationForm key={chosen.user_id} section="team" label="Save membership"
          values={{ operation:'membership',workspace:tenant,member:chosen.user_id }}>
          <div className="social-fields">
            <SelectField label="Permission role" name="role" options={permissionRoles} value={chosen.role_code}/>
            <SelectField label="Job specialization" name="specialization" options={jobs} value={chosen.specialization} blank="None"/>
            <SelectField label="Membership status" name="status" options={membershipStatuses} value={chosen.status}/>
          </div>
        </CollaborationForm>}
        <h3>Assigned tasks</h3>
        {tasks?.data?.length ? <ul>{tasks.data.map(task => <li key={task.id}><Link className="text-link"
          href={taskHref(tenant,{ task:task.id })}>{task.title}</Link></li>)}</ul> : <Empty message="No assigned tasks visible to you."/>}
        {chosen.assigned>0 && <Link className="button" href={taskHref(tenant,{ view:'list',assignee:chosen.user_id })}>Open task list</Link>}
      </Panel>}
      <Panel title="Team member directory" description="On-time completion includes completed tasks with a due date.">
        <form className="auth-form social-project" action={path}>
          <input type="hidden" name="workspace" value={tenant}/>
          <TextInput label="Search directory" name="q" value={q} max={150} type="search"/>
          {admin && <SelectField label="Account status" name="status" options={membershipStatuses} value={status} blank="All statuses"/>}
          <button className="button">Apply filters</button><Link className="text-link" href={href()}>Clear</Link>
        </form>
        {filtered.length ? <DataTable label="Team members" headers={['Member','Specialization','Permission role','Status','Assigned','Active','Completed','Overdue','On time']}>
          {filtered.map(row => {
            const rate=onTimeSummary(row.on_time,row.completed_with_deadline)
            return <tr key={row.user_id}><th scope="row"><Link className="text-link" href={href({ member:row.user_id,q,status })}>{row.display_name}</Link></th>
              <td>{row.specialization ?? '—'}</td><td>{permissionRoles[row.role_code]}</td><td>{membershipStatuses[row.status]}</td>
              <td>{row.assigned}</td><td>{row.active}</td><td>{row.completed}</td><td>{row.overdue}</td>
              <td>{rate ? rate.label+' · '+rate.rate+'%' : '—'}</td></tr>
          })}
        </DataTable> : <Empty message="No team members match these filters."/>}
      </Panel>
    </div>
  </div>
}
