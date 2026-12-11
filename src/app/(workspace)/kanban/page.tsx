import Link from 'next/link'
import { Empty, Panel } from '@/components/ui'
import { DataTable, ProjectFilter, SelectField, TextInput, ValueOptions, metric } from '@/components/seo/ui'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { param, uuid, type Params } from '@/lib/social-plan'
import { sourceRecord, taskBoard, taskContext, taskDetails, taskRecords } from '@/lib/tasks/data'
import { taskCategories, taskHref, taskPath, taskPriorities, taskStatuses, workload, type TaskFilters, type TaskSource } from '@/lib/tasks/model'
import { TeamBoard } from './board'
import { TaskEditor } from './editor'

export const metadata = { title:'Kanban Board' }

const taskViews = { team:'Team Board',mine:'My Tasks',list:'List' } as const
const emptyRecords = { campaigns:[],social:[],seo:[] }

export default async function KanbanPage({ searchParams }: { searchParams:Promise<Params> }) {
  if ((await getWorkspaceSession()).mode === 'demo') return <div className="page">
    <h1>Kanban Board</h1>
    <Panel title="Connect Supabase to manage tasks"><Link className="button" href="/">Back to Overview</Link></Panel>
  </div>
  const params=await searchParams
  const requested=param(params,'workspace')
  const context=await taskContext(requested)
  if (!context) return <div className="page"><h1>Kanban Board</h1>
    <Panel title="Project unavailable"><Link className="button" href={taskPath}>Open Kanban Board</Link></Panel></div>
  const tenant=context.project.id
  const requestedView=param(params,'view')
  const view=requestedView==='mine' || requestedView==='list' ? requestedView : 'team'
  const filters:TaskFilters={
    q:param(params,'q').trim().slice(0,150),status:param(params,'status').slice(0,30),
    assignee:param(params,'assignee').slice(0,40),priority:param(params,'priority').slice(0,2),
    category:param(params,'category').slice(0,30),label:param(params,'label').slice(0,40),
    overdue:param(params,'overdue')==='1' ? '1' : '',
  }
  const drawer=param(params,'task')
  const openingNew=drawer==='new' && context.manager
  const [board,detail,records] = await Promise.all([
    taskBoard(context),
    uuid.test(drawer) ? taskDetails(context,drawer) : null,
    openingNew || uuid.test(drawer) ? taskRecords(context) : emptyRecords,
  ])
  const selected=board.cards.find(card => card.id===drawer)
  const requestedKind=param(params,'source_kind')
  const sourceId=param(params,'source')
  const kind = ['social','seo','campaign'].find(value => value===requestedKind) as TaskSource | undefined
  const related = kind && uuid.test(sourceId) ? sourceRecord(records,kind,sourceId) : undefined
  const source = openingNew && related && kind ? { kind,id:sourceId,relationId:related.id,label:related.label } : undefined
  const names = Object.fromEntries(board.members.map(member => [member.id,member.label]))
  const now=Date.now()
  const loads=workload(board.cards,now)
  const people=[...new Set([...board.members.filter(member => member.active).map(member => member.id),...loads.keys()])]
    .sort((left,right) => (names[left] ?? left).localeCompare(names[right] ?? right))
  const href=(extra:Record<string,string> = {}) => taskHref(tenant,{ view,...filters,...extra })
  const formFilters={ view,...Object.fromEntries(Object.entries(filters).map(([name,value]) => ['filter_' + name,value])) }
  const notice=param(params,'notice')

  return <div className="page">
    <div className="page-heading">
      <div><h1>Kanban Board</h1><p>Plan, assign and track team tasks.</p></div>
      <ProjectFilter path={taskPath} project={context.project} projects={context.projects}/>
    </div>
    <div className="social-section">
      <nav className="social-controls" aria-label="Task views">
        {Object.entries(taskViews).map(([value,label]) => <Link key={value} className="button" href={href({ view:value })}
          aria-current={view===value ? 'page' : undefined}>{label}</Link>)}
        {context.manager && <Link id="new-task" className="button social-button-primary" href={href({ task:'new' })} scroll={false}>New task</Link>}
      </nav>
      {notice==='saved' && <p className="card state" role="status">Task changes saved.</p>}
      {notice==='invalid' && <p className="card state" role="alert">The task change could not be saved.</p>}
      {drawer && !selected && !openingNew && <p className="card state" role="alert">This task is unavailable.</p>}
      <Panel title={taskViews[view]}>
        <form className="auth-form" action={taskPath}>
          <input type="hidden" name="workspace" value={tenant}/><input type="hidden" name="view" value={view}/>
          <div className="social-fields">
            <TextInput label="Search tasks" name="q" value={filters.q} type="search" max={150}/>
            <SelectField label="Status" name="status" value={filters.status} options={taskStatuses} blank="All statuses"/>
            <SelectField label="Assignee" name="assignee" value={filters.assignee}
              options={{ unassigned:'Unassigned',...names }} blank="All assignees"/>
            <SelectField label="Priority" name="priority" value={filters.priority} options={taskPriorities} blank="All priorities"/>
            <SelectField label="Category" name="category" value={filters.category} options={taskCategories} blank="All categories"/>
            <label>Label<select name="label" defaultValue={filters.label}><option value="">All labels</option>
              <ValueOptions values={board.cards.flatMap(card => card.labels)}/></select></label>
            <SelectField label="Due" name="overdue" value={filters.overdue} options={{ 1:'Overdue' }} blank="All deadlines"/>
          </div>
          <div className="social-controls"><button className="button">Apply filters</button>
            <Link className="text-link" href={taskHref(tenant,{ view })}>Clear</Link></div>
        </form>
        <TeamBoard key={tenant} cards={board.cards} workspace={tenant} actor={context.user.id} manager={context.manager}
          now={now} view={view} filters={filters} names={names}/>
      </Panel>
      <Panel title="Team workload" description="Project totals for tasks you can access. Shared tasks count for each assignee.">
        {people.length ? <DataTable label="Team workload" headers={['Assignee','Open tasks','Overdue','Open estimated hours','Open without estimate','Actual hours']}>
          {people.map(person => {
            const load=loads.get(person)
            return <tr key={person}><th scope="row">{person==='unassigned' ? 'Unassigned' : names[person] ?? 'Former member'}</th>
              <td>{load?.open ?? 0}</td><td>{load?.overdue ?? 0}</td><td>{metric(load?.estimate ?? 0)}</td>
              <td>{load?.unestimated ?? 0}</td><td>{metric(load?.actual ?? 0)}</td></tr>
          })}
        </DataTable> : <Empty message="No workload records."/>}
      </Panel>
    </div>
    {(openingNew || (selected && detail)) && <TaskEditor card={selected} detail={detail ?? undefined}
      context={context} members={board.members} children={selected ? board.lists.get(selected.id) ?? [] : []}
      records={records} source={source} unavailableSource={openingNew && Boolean(requestedKind || sourceId) && !source}
      cards={board.cards} closeTo={href()} values={formFilters}/>}
  </div>
}
