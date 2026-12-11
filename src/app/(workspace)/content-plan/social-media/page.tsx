import { taskFromRecord } from '@/lib/tasks/model'
import Link from 'next/link'
import { Bell, Pencil } from 'lucide-react'
import { AuthForm } from '@/components/auth-form'
import { Empty, Panel } from '@/components/ui'
import { formNotice } from '@/lib/form-notice'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { allProjects, localTime, nextStages, param, shortPlatform, socialBoardStages, socialContentPermissions, socialFilters, socialPath, socialPublishDate, stages, uuid, type Content, type Params } from '@/lib/social-plan'
import { saveSocial } from './actions'
import { Calendar, type CalendarEvent } from './calendar'
import { readAllProjects, readCalendar, readOverduePublications, readSocial, readSocialReview, socialWorkspace } from './data'
import { DeleteContent } from './delete-content'
import { Editor, Hidden, Options } from './editor'
import { Kanban } from './kanban'

export const metadata = {title:'Social Media'}

const views={table:'Table',kanban:'Kanban',calendar:'Calendar'}
const notices: Record<string,string> = {
  saved:'Changes saved.', denied:'You do not have permission to make this change.',
  invalid:'The change could not be saved. Check the campaign, assignments, dates, or workflow requirements.',
  duplicate:'A content title or platform publication already exists.',
  conflict:'This record changed since you opened it. Review the current values before saving.',
  workspace:'That project is unavailable.',
}

export default async function SocialPage({searchParams}: {searchParams:Promise<Params>}) {
  if ((await getWorkspaceSession()).mode==='demo') return <div className="page">
    <h1>Social Media</h1><section className="card state placeholder">
      <h2>Connect Supabase to manage social content</h2><Link className="button" href="/">Back to Overview</Link>
    </section>
  </div>
  const params=await searchParams
  const requested=param(params,'workspace')||allProjects
  const showAll=requested===allProjects
  const context=await socialWorkspace(showAll?'':requested)
  const selection=showAll?allProjects:context.tenant
  const manager=!showAll&&context.manager
  const view=Object.hasOwn(views,param(params,'view')) ? param(params,'view') as keyof typeof views : 'table'
  const filters=socialFilters(params)
  const calendarFilters={...filters,stage:'scheduled'}
  const now=new Date().toISOString()
  const today=localTime(now).slice(0,10)
  const requestedMonth=param(params,'month')
  const month=/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : today.slice(0,7)
  const edit=showAll?'':param(params,'edit')
  const activeQuery=new URLSearchParams({workspace:selection,view,month,...Object.fromEntries(
    Object.entries(filters).filter(([key,value])=>key!=='size'&&value).map(([key,value])=>[key,String(value)])
  )})
  const link=(overrides:Record<string,string>)=>{
    const search=new URLSearchParams(activeQuery)
    for(const [key,value] of Object.entries(overrides)) if(value) search.set(key,value); else search.delete(key)
    return socialPath+'?'+search
  }
  const editorLink=(id:string)=>link({edit:id})
  const contentLink=(item:Content)=>showAll
    ? link({workspace:item.workspace_id,from:allProjects,edit:item.id})
    : editorLink(item.id)
  const savedNotice=formNotice(notices,param(params,'notice'))
  const notice=savedNotice && <p className="card state" role={param(params,'notice')==='saved'?'status':'alert'}>{savedNotice}</p>

  if (edit) {
    const isNew=edit==='new'
    const [data,review]=await Promise.all([
      uuid.test(edit) ? readSocial(context,{id:edit,size:1}) : isNew && context.canEdit ? readSocial(context,{size:1}) : null,
      uuid.test(edit) ? readSocialReview(context,edit) : null,
    ])
    const item=isNew ? undefined : data?.items[0]
    const from=param(params,'from')===allProjects ? allProjects : ''
    const editing=param(params,'mode')==='edit'
    const detailHref=link({edit,from})
    const editHref=link({edit,from,mode:'edit'})
    const backHref=link({workspace:from || selection})
    return <div className="page">
      <h1>Social Media</h1>
      <div className="social-controls">
        <Link className="text-link" href={backHref}>Back to content plan</Link>
        {item && context.manager && <Link className="button" href={taskFromRecord(context.tenant,'social',item.id)}>Create task</Link>}
        {item?.social_stage==='review' && <Link className="button" href={'/approvals?'+new URLSearchParams({ workspace:context.tenant,item:item.id })}>Approval Center</Link>}
      </div>
      {notice}
      {data && (isNew || item) ? <Editor item={item} data={data}
        tenant={context.tenant} returnTo={(editing ? editHref : detailHref).slice(socialPath.length)}
        today={today} editing={editing} detailHref={detailHref} editHref={editHref} backHref={backHref}
        manager={context.manager} canEdit={context.canEdit} actor={context.user.id}
        actorLabel={context.user.email ?? 'Current user'}
        approvals={review ?? []}/>
        : <Empty message="This content is unavailable."/>}
    </div>
  }

  const [data,overdue]=await Promise.all([showAll ? readAllProjects(context,view==='calendar'?{...calendarFilters,month}:filters)
    : view==='calendar' ? readCalendar(context,{...calendarFilters,month}) : readSocial(context,filters),
    readOverduePublications(context,showAll,now),
  ])

  const permissions=(item:Content)=>{
    const role=context.memberships.find(membership=>membership.workspace_id===item.workspace_id)?.role_code
    const manager=Boolean(role && !['viewer','team_member'].includes(role))
    return {manager,...socialContentPermissions(item,Boolean(role && role!=='viewer'),manager,context.user.id)}
  }
  const projectName=(item:Content)=>context.workspaces.find(project=>project.id===item.workspace_id)?.label
  const filterLabels=(options: { id:string; label:string; project?:string }[])=>options.map(option=>({
    id:option.id,label:option.project ? option.label+' · '+option.project : option.label,
  }))
  const summary=(item:Content)=>{
    const platforms=new Set(item.publications.filter(p=>p.status!=='cancelled').map(p=>data.platforms.find(x=>x.id===p.platform_id)?.label))
    return [...platforms].filter((label): label is string=>Boolean(label)).map(shortPlatform).join(', ') || 'No platforms'
  }
  const previousMonth=new Date(month+'-01T00:00:00Z')
  previousMonth.setUTCMonth(previousMonth.getUTCMonth()-1)
  const nextMonth=new Date(month+'-01T00:00:00Z')
  nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1)
  const dayCount=new Date(nextMonth.getTime()-86400000).getUTCDate()
  const calendarDays=Array.from({length:dayCount},(_,i)=>month+'-'+String(i+1).padStart(2,'0'))
  const events: CalendarEvent[]=view==='calendar' ? data.items.flatMap(item=>{
    if (item.social_stage!=='scheduled') return []
    const base={item:item.id,tenant:item.workspace_id,canReschedule:permissions(item).manager,
      href:contentLink(item),title:item.title,project:showAll ? projectName(item) : undefined}
    const entries: CalendarEvent[]=[]
    for(const publication of item.publications) {
      const date=localTime(publication.scheduled_at).slice(0,10)
      if(publication.status!=='scheduled' || !date.startsWith(month) || (filters.platform && publication.platform_id!==filters.platform)) continue
      entries.push({...base,date,platform:data.platforms.find(p=>p.id===publication.platform_id)?.label ?? 'Platform',publication})
    }
    return entries
  }) : []
  const hasNext=filters.page*filters.size<data.count
  const query='?'+activeQuery
  return <div className="page">
    <div className="page-heading"><div><h1>Social Media</h1><p>Plan, review and track social content.</p></div>
      <div className="social-controls">
        <Link className="button" href={socialPath+'/export'+query}>Export CSV</Link>
        {!showAll && context.canEdit && <Link className="button social-button-primary" href={editorLink('new')}>Create content</Link>}
      </div>
    </div>
    {overdue.unavailable ? <p role="status" className="card state">Overdue notifications are temporarily unavailable.</p>
      : overdue.count>0 && <Panel title="Overdue publications"
        action={<span className="status social-overdue"><Bell size={14} aria-hidden="true"/> {overdue.count} overdue</span>}>
        <ul className="work-list" aria-label="Overdue publications">
          {overdue.items.map(publication=><li key={publication.id}><div className="work-detail">
            <Link className="text-link" href={link({
              workspace:publication.workspace_id,from:showAll ? allProjects : '',edit:publication.content_id,
            })}>{publication.contents.title}</Link>
            <small>{data.platforms.find(platform=>platform.id===publication.platform_id)?.label ?? 'Platform'}
              {showAll && ' · '+(context.workspaces.find(project=>project.id===publication.workspace_id)?.label ?? 'Project')}
              {' · '}<time dateTime={publication.scheduled_at ?? undefined}>
                {localTime(publication.scheduled_at).replace('T',' ')} WIB
              </time></small>
          </div></li>)}
        </ul>
        {overdue.count>overdue.items.length && <small>Showing the {overdue.items.length} earliest overdue publications.</small>}
      </Panel>}
    <div className="social-section">
      <nav className="social-controls" aria-label="Content views">{Object.entries(views).map(([key,label])=>
        <Link className="button" href={link({view:key,page:''})} aria-current={view===key?'page':undefined} key={key}>{label}</Link>)}</nav>
      <form className="auth-form social-project" action={socialPath}>
        <Hidden values={{view,month}}/>
        <label>Project<select name="workspace" defaultValue={selection}>
          <option value={allProjects}>ALL</option><Options items={context.workspaces}/>
        </select></label>
        <button className="button">Switch project</button>
      </form>
      <form className="auth-form social-filter" action={socialPath}>
        <Hidden values={{view,month,workspace:selection}}/>
        <div className="social-fields">
          <label>Search<input name="q" type="search" maxLength={150} defaultValue={filters.q} placeholder="Search title or brief"/></label>
          {view!=='calendar' && <label>Status<select name="stage" defaultValue={filters.stage}><option value="">All statuses</option>
            {socialBoardStages.map(stage=><option key={stage} value={stage}>{stages[stage]}</option>)}</select></label>}
          <label>Platform<select name="platform" defaultValue={filters.platform}><Options items={filterLabels(data.platforms)} blank="All platforms"/></select></label>
          <label>Campaign<select name="campaign" defaultValue={filters.campaign}><Options items={filterLabels(data.campaigns)} blank="All campaigns"/></select></label>
          <label>Sort by<select name="sort" defaultValue={filters.sort}><option value="recent">Recently updated</option>
            <option value="title">Title</option></select></label>
        </div>
        <div className="social-controls"><button className="button">Apply filters</button>
          <Link className="text-link" href={link({q:'',stage:'',platform:'',campaign:'',sort:'',page:''})}>Clear filters</Link></div>
      </form>
      {notice}
      {view==='calendar' && <>
        <div className="social-controls">
          <Link className="button" href={link({month:previousMonth.toISOString().slice(0,7),page:''})}>Previous month</Link>
          <strong>{new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01'))} · WIB</strong>
          <Link className="button" href={link({month:nextMonth.toISOString().slice(0,7),page:''})}>Next month</Link>
        </div>
        <p>{events.some(event=>event.canReschedule)?'Drag a scheduled publication to today or a future date.':'Select an entry to view its publication details.'}</p>
        <Calendar month={month} days={calendarDays} events={events} today={today} returnTo={query}/>
      </>}
      {view==='calendar' ? !events.length && <Empty message="No scheduled publications this month."/> : !data.items.length && <Empty message="No social content matches these filters."/>}
      {view==='table' && data.items.length>0 && <>

        <div className="social-scroll card"><table className="social-table"><caption className="sr-only">Social media content plan</caption>
          <thead><tr>{manager && <th scope="col">Select</th>}<th scope="col">Content</th>{showAll && <th scope="col">Project</th>}<th scope="col">Platform</th>
            <th scope="col">Campaign</th><th scope="col">Priority</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
          <tbody>{data.items.map(item=>{
            const {editable,canArchive}=permissions(item)
            return <tr key={item.id}>
            {manager && <td><input type="checkbox" name="ids" form="social-bulk" value={item.id} aria-label={'Select '+item.title}/></td>}
            <th scope="row"><Link className="text-link" href={contentLink(item)}>{item.title}</Link></th>
            {showAll && <td>{projectName(item)}</td>}
            <td>{summary(item)}</td><td>{data.campaigns.find(c=>c.id===item.campaign_id)?.label ?? '—'}</td>
            <td>{item.priority}</td><td><span className="status">{stages[item.social_stage]}</span></td>
            <td><div className="social-controls">
              {editable && <Link className="button social-button-edit" href={contentLink(item)+'&mode=edit'} aria-label={'Edit '+item.title}>
                <Pencil size={16} aria-hidden="true"/> Edit
              </Link>}
              {canArchive && <DeleteContent id={item.id} title={item.title} tenant={item.workspace_id} returnTo={query}/>}
            </div></td>
          </tr>})}</tbody>
        </table></div>
        {manager && <form id="social-bulk" className="social-controls" action={saveSocial}>
          <Hidden values={{tenant:context.tenant,return:query}}/>
          <button className="button social-button-edit" name="operation" value="bulk_duplicate">Duplicate selected</button>
          <button className="button social-button-danger" name="operation" value="bulk_archive">Archive selected</button>
        </form>}
      </>}
      {view==='kanban' && <Kanban today={today} returnTo={query} tableHref={link({view:'table',page:''})} cards={data.items.map(item=>{
        const {manager,contributor}=permissions(item)
        const publishDate=socialPublishDate(item)
        return {
          id:item.id, tenant:item.workspace_id, stage:item.social_stage, title:item.title, href:contentLink(item),
          project:showAll ? projectName(item) : undefined, platforms:summary(item),
          description:(item.social_details.format || 'Format unspecified')+' · '+item.priority+' priority',
          deadline:publishDate,
          overdue:Boolean(publishDate && publishDate<today && !['published','evaluated'].includes(item.social_stage)),
          schedule:manager && item.social_stage==='review' ? {
            platforms:data.platforms.filter(option=>!('workspaceId' in option) || option.workspaceId===item.workspace_id),
            preferredPlatform:item.publications.find(publication=>publication.status==='planned')?.platform_id,
          } : undefined,
          destinations:contributor ? nextStages(item,manager,context.user.id) : [],
        }
      })}/>}

      {view!=='calendar' && <nav className="social-controls" aria-label="Content pages">
        <span>{data.count} items · Page {filters.page}</span>
        {filters.page>1 && <Link className="button" href={link({page:String(filters.page-1)})}>Previous</Link>}
        {hasNext && <Link className="button" href={link({page:String(filters.page+1)})}>Next</Link>}
      </nav>}
    </div>
    {manager && <details className="card panel social-section">
      <summary>Manage platforms</summary>
      <div className="social-fields">
        <AuthForm action={saveSocial} label="Add custom platform">
          <Hidden values={{tenant:context.tenant,return:query,operation:'platform'}}/>
          <label>Platform name<input name="title" required maxLength={100}/></label>
        </AuthForm>
      </div>
    </details>}
  </div>
}
