import Link from 'next/link'
import { AuthForm } from '@/components/auth-form'
import { Empty, Panel } from '@/components/ui'
import { formNotice } from '@/lib/form-notice'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { allProjects, localTime, param, shortPlatform, socialFilters, socialPath, stages, uuid, type Content, type Params } from '@/lib/social-plan'
import { saveSocial } from './actions'
import { Calendar, type CalendarEvent } from './calendar'
import { readAllProjects, readCalendar, readSocial, readSocialReview, socialWorkspace } from './data'
import { Editor, Hidden, Options } from './editor'

export const metadata = {title:'Social Media'}

const views={table:'Table',calendar:'Calendar',kanban:'Kanban'}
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
  const filters=socialFilters(params)
  const view=Object.hasOwn(views,param(params,'view')) ? param(params,'view') as keyof typeof views : 'table'
  const requestedMonth=param(params,'month')
  const month=/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth) ? requestedMonth : localTime(new Date().toISOString()).slice(0,7)
  const edit=showAll?'':param(params,'edit')
  const [data,selected,review]=await Promise.all([
    showAll ? readAllProjects(context,{...filters,month:view==='calendar'?month:undefined})
      : view==='calendar' ? readCalendar(context,{...filters,month}) : readSocial(context,filters),
    uuid.test(edit) ? readSocial(context,{id:edit,size:1}) : null,
    edit==='new' || uuid.test(edit) ? readSocialReview(context,uuid.test(edit)?edit:'') : null,
  ])
  const activeQuery=new URLSearchParams({workspace:selection,view,month,...Object.fromEntries(
    Object.entries(filters).filter(([key,value])=>key!=='size'&&value).map(([key,value])=>[key,String(value)])
  )})
  const link=(overrides:Record<string,string>)=>{
    const search=new URLSearchParams(activeQuery)
    for(const [key,value] of Object.entries(overrides)) if(value) search.set(key,value); else search.delete(key)
    return socialPath+'?'+search
  }
  const editorLink=(id:string)=>link({edit:id})+'#content-editor'
  const contentLink=(item:Content)=>showAll
    ? link({workspace:item.workspace_id,q:'',stage:'',platform:'',campaign:'',page:'',edit:item.id})+'#content-editor'
    : editorLink(item.id)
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
    const base={item:item.id,href:contentLink(item),title:item.title,project:showAll ? projectName(item) : undefined}
    const entries: CalendarEvent[]=[]
    if(!filters.platform && item.production_deadline?.startsWith(month)) {
      entries.push({...base,kind:'deadline',date:item.production_deadline})
    }
    for(const publication of item.publications) {
      const date=localTime(publication.scheduled_at ?? publication.published_at).slice(0,10)
      if(publication.status==='cancelled' || !date.startsWith(month) || (filters.platform && publication.platform_id!==filters.platform)) continue
      entries.push({...base,kind:'publication',date,
        platform:data.platforms.find(p=>p.id===publication.platform_id)?.label ?? 'Platform',publication})
    }
    return entries
  }) : []
  const hasNext=filters.page*filters.size<data.count
  const savedNotice=formNotice(notices,param(params,'notice'))
  const query='?'+activeQuery
  const card=(item:Content)=><article className="card social-tile" key={item.id}>
    <span className="status">{stages[item.social_stage]}</span>
    <h3><Link className="text-link" href={contentLink(item)}>{item.title}</Link></h3>
    {showAll && <small>{projectName(item)}</small>}
    <p>{summary(item)}</p>
    <small>{item.social_details.format || 'Format unspecified'} · {item.priority} priority</small>
  </article>
  return <div className="page">
    <div className="page-heading"><div><h1>Social Media</h1><p>Plan, review and track social content.</p></div>
      <div className="social-controls">
        <Link className="button" href={socialPath+'/export'+query}>Export CSV</Link>
        {!showAll && context.canEdit && <Link className="button" href={editorLink('new')}>Create content</Link>}
      </div>
    </div>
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
          <label>Status<select name="stage" defaultValue={filters.stage}><option value="">All statuses</option>
            {Object.entries(stages).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
          <label>Platform<select name="platform" defaultValue={filters.platform}><Options items={filterLabels(data.platforms)} blank="All platforms"/></select></label>
          <label>Campaign<select name="campaign" defaultValue={filters.campaign}><Options items={filterLabels(data.campaigns)} blank="All campaigns"/></select></label>
          <label>Sort by<select name="sort" defaultValue={filters.sort}><option value="recent">Recently updated</option>
            <option value="title">Title</option><option value="deadline">Production deadline</option></select></label>
        </div>
        <div className="social-controls"><button className="button">Apply filters</button>
          <Link className="text-link" href={link({q:'',stage:'',platform:'',campaign:'',sort:'',page:''})}>Clear filters</Link></div>
      </form>
      {savedNotice && <p className="card state" role={param(params,'notice')==='saved'?'status':'alert'}>{savedNotice}</p>}
      {view==='calendar' && <>
        <div className="social-controls">
          <Link className="button" href={link({month:previousMonth.toISOString().slice(0,7),page:''})}>Previous month</Link>
          <strong>{new Intl.DateTimeFormat('en',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01'))} · WIB</strong>
          <Link className="button" href={link({month:nextMonth.toISOString().slice(0,7),page:''})}>Next month</Link>
        </div>
        <p>{manager?'Drag a scheduled publication to move it. You can also edit its date in the publication form.':'Select an entry to view its publication details.'}</p>
        <Calendar month={month} days={calendarDays} events={events} manager={manager} tenant={context.tenant} returnTo={query}/>
      </>}
      {!data.items.length && <Empty message="No social content matches these filters."/>}
      {view==='table' && data.items.length>0 && <form action={saveSocial}>
        <Hidden values={{tenant:context.tenant,return:query}}/>
        <div className="social-scroll card"><table className="social-table"><caption className="sr-only">Social media content plan</caption>
          <thead><tr>{manager && <th scope="col">Select</th>}<th scope="col">Content</th>{showAll && <th scope="col">Project</th>}<th scope="col">Platform</th>
            <th scope="col">Campaign</th><th scope="col">Deadline</th><th scope="col">Priority</th><th scope="col">Status</th></tr></thead>
          <tbody>{data.items.map(item=><tr key={item.id}>
            {manager && <td><input type="checkbox" name="ids" value={item.id} aria-label={'Select '+item.title}/></td>}
            <th scope="row"><Link className="text-link" href={contentLink(item)}>{item.title}</Link></th>
            {showAll && <td>{projectName(item)}</td>}
            <td>{summary(item)}</td><td>{data.campaigns.find(c=>c.id===item.campaign_id)?.label ?? '—'}</td>
            <td>{item.production_deadline ?? '—'}</td><td>{item.priority}</td><td><span className="status">{stages[item.social_stage]}</span></td>
          </tr>)}</tbody>
        </table></div>
        {manager && <div className="social-controls">
          <button className="button" name="operation" value="bulk_duplicate">Duplicate selected</button>
          <button className="button" name="operation" value="bulk_archive">Archive selected</button>
        </div>}
      </form>}
      {view==='kanban' && <div className="social-scroll"><div className="social-board">{Object.entries(stages).map(([key,label])=>
        <section className="card panel social-column" key={key}><h2>{label}</h2>
          {data.items.some(item=>item.social_stage===key) ? data.items.filter(item=>item.social_stage===key).map(card) : <small>No items on this page</small>}
        </section>)}</div></div>}
      {view!=='calendar' && <nav className="social-controls" aria-label="Content pages">
        <span>{data.count} items · Page {filters.page}</span>
        {filters.page>1 && <Link className="button" href={link({page:String(filters.page-1)})}>Previous</Link>}
        {hasNext && <Link className="button" href={link({page:String(filters.page+1)})}>Next</Link>}
      </nav>}
    </div>
    {(edit==='new' && context.canEdit || selected?.items[0]) && <Editor item={selected?.items[0]} data={data}
      tenant={context.tenant} returnTo={query+(edit?'&edit='+encodeURIComponent(edit):'')}
      manager={context.manager} canEdit={context.canEdit} actor={context.user.id}
      actorLabel={context.user.email ?? 'Current user'}
      approvals={review?.approvals ?? []} reviewerIds={review?.reviewerIds ?? []}/>}
    {edit && edit!=='new' && !selected?.items[0] && <Empty message="This content is unavailable."/>}
    {manager && <details className="card panel social-section">
      <summary>Manage platforms and content pillars</summary>
      <div className="social-fields">
        <AuthForm action={saveSocial} label="Add custom platform">
          <Hidden values={{tenant:context.tenant,return:query,operation:'platform'}}/>
          <label>Platform name<input name="title" required maxLength={100}/></label>
        </AuthForm>
        <AuthForm action={saveSocial} label="Save pillar">
          <Hidden values={{tenant:context.tenant,return:query,operation:'pillar'}}/>
          <label>Existing pillar<select name="id"><Options items={data.pillars} blank="New pillar"/></select></label>
          <label>Pillar name<input name="title" required maxLength={100}/></label>
        </AuthForm>
      </div>
    </details>}
  </div>
}
