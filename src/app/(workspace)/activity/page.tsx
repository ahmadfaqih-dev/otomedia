import Link from 'next/link'
import { Empty,Panel } from '@/components/ui'
import { DataTable,ProjectFilter,SelectField,TextInput } from '@/components/seo/ui'
import { collaborationContext,directory } from '@/lib/collaboration/data'
import { collaborationHref } from '@/lib/collaboration/model'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { validDay,wibMidnight,wibTimestamp } from '@/lib/calendar/model'
import { param,type Params } from '@/lib/social-plan'

export const metadata={ title:'Activity Log' }
const path='/activity'
const pageSize=30
const actions={
  insert:'Created',update:'Updated',archive:'Archived',status_changed:'Status changed',approval_decision:'Approval decision',
  task_assigned:'Task assignment',membership_changed:'Membership change',invitation_accepted:'Invitation accepted',
}
const entities={
  contents:'Content',seo_articles:'SEO article',content_approvals:'Approval',tasks:'Task',task_assignees:'Task assignment',
  campaigns:'Campaign',meetings:'Meeting',workspace_members:'Membership',content_pillars:'Content pillar',
  platforms:'Platform',marketing_targets:'Marketing target',
}
const readable=(value:string)=>value.replaceAll('_',' ').replace(':',' · ')
const labels:Record<string,string>={ ...actions,...entities }

export default async function ActivityPage({ searchParams }: { searchParams:Promise<Params> }) {
  const session=await getWorkspaceSession()
  const params=await searchParams
  const context=session.mode==='supabase' ? await collaborationContext(param(params,'workspace')) : null
  if (!context?.manager) return <div className="page"><h1>Activity Log</h1>
    <Panel title="Project managers can view activity"><Link className="button" href="/">Back to Overview</Link></Panel></div>
  const tenant=context.project.id
  const action=param(params,'action')
  const entity=param(params,'entity')
  const from=param(params,'from')
  const page=Math.max(1,Math.min(10000,Number.parseInt(param(params,'page'),10) || 1))
  let query=context.client.from('activity_logs').select('*',{ count:'exact' }).eq('workspace_id',tenant)
  if (Object.hasOwn(actions,action)) query=query.eq('action',action)
  if (Object.hasOwn(entities,entity)) query=query.eq('entity_type',entity)
  if (validDay(from)) query=query.gte('occurred_at',wibMidnight(from))
  const [logs,people]=await Promise.all([
    query.order('occurred_at',{ ascending:false }).order('id').range((page-1)*pageSize,page*pageSize-1),directory(context),
  ])
  if (logs.error) throw new Error('Unable to load project activity.')
  const names=new Map(people.map(person=>[person.user_id,person.display_name]))
  const href=(fields:Record<string,string>={})=>collaborationHref(path,tenant,fields)

  return <div className="page">
    <div className="page-heading"><div><h1>Activity Log</h1><p>Accountability and change history for this project.</p></div>
      <ProjectFilter path={path} project={context.project} projects={context.projects}/></div>
    <div className="social-section"><Panel title="Project activity">
      <form className="auth-form social-project" action={path}>
        <input type="hidden" name="workspace" value={tenant}/>
        <SelectField label="Action" name="action" value={action} options={actions} blank="All actions"/>
        <SelectField label="Record type" name="entity" value={entity} options={entities} blank="All record types"/>
        <TextInput label="From date (WIB)" name="from" value={from} type="date"/>
        <button className="button">Apply filters</button><Link className="text-link" href={href()}>Clear</Link>
      </form>
      {logs.data.length ? <DataTable label="Activity log" headers={['Time (WIB)','Actor','Action','Record','Details']}>
        {logs.data.map(row => <tr key={row.id}>
          <td><time dateTime={row.occurred_at}>{wibTimestamp(row.occurred_at)}</time></td>
          <td>{row.actor_id ? names.get(row.actor_id) ?? 'Former member' : 'System'}</td>
          <td>{labels[row.action] ?? readable(row.action)}</td><td>{labels[row.entity_type] ?? readable(row.entity_type)}
            {row.details.label && <small>{row.details.label}</small>}</td>
          <td>{[
            row.details.from && row.details.to && readable(row.details.from)+' → '+readable(row.details.to),
            row.details.decision && readable(row.details.decision),
            row.details.role && readable(row.details.role),row.details.status && readable(row.details.status),
            row.details.user_id && (names.get(row.details.user_id) ?? 'Former member'),
          ].filter(Boolean).join(' · ') || '—'}</td>
        </tr>)}
      </DataTable> : <Empty message="No matching activity."/>}
      <nav className="social-controls seo-pagination" aria-label="Activity pages">
        {page>1 && <Link className="button" href={href({ action,entity,from,page:String(page-1) })}>Previous</Link>}
        <span>Page {page} · {logs.count ?? 0} records</span>
        {page*pageSize<(logs.count ?? 0) && <Link className="button" href={href({ action,entity,from,page:String(page+1) })}>Next</Link>}
      </nav>
    </Panel></div>
  </div>
}
