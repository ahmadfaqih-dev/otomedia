import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Empty, Panel } from '@/components/ui'
import { wibLabel } from '@/lib/calendar/model'
import { campaignHref, campaignPath, campaignStatuses, campaignViews } from '@/lib/campaigns'
import { formNotice } from '@/lib/form-notice'
import { allProjects, param, uuid, type Params } from '@/lib/social-plan'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { CampaignDetail } from './detail'
import { campaignProjects, readCampaigns } from './data'
import { CampaignForm } from './forms'

export const metadata = { title: 'Campaigns' }

const notices = {
  created: 'Campaign created.', saved: 'Campaign saved.', archived: 'Campaign archived.', duplicated: 'Draft copy created.',
  linked: 'Campaign links updated.', alreadyLinked: 'This record may already belong to another campaign.',
  denied: 'You do not have permission to make this change.',
  workspace: 'That project is unavailable.', unavailable: 'The campaign or requested change is unavailable.',
}

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await getWorkspaceSession()
  if (session.mode === 'demo') return <div className="page">
    <h1>Campaigns</h1>
    <Panel title="Connect Supabase to manage campaigns"><Link className="button" href="/">Back to Overview</Link></Panel>
  </div>

  const params = await searchParams
  const selection = param(params, 'workspace') || allProjects
  const { client, projects } = await campaignProjects()
  const project = projects.find(item => item.id === selection)
  if (selection !== allProjects && !project) redirect(campaignPath + '?notice=workspace')
  const creationProjects = projects.filter(item => item.canManage)

  const viewParam = param(params,'view')
  const view = Object.hasOwn(campaignViews, viewParam) ? viewParam as keyof typeof campaignViews : 'table'
  const statusParam = param(params, 'status')
  const status = Object.hasOwn(campaignStatuses, statusParam) ? statusParam : ''
  const q = param(params, 'q').trim().slice(0, 150)
  const owner = param(params,'owner')
  const id = param(params, 'campaign')
  const noticeCode = param(params, 'notice')
  const message = formNotice(notices, noticeCode)
  const notice = message && <p className="card state" role={['created','saved','archived','duplicated','linked'].includes(noticeCode) ? 'status' : 'alert'}>{message}</p>

  if (id && id !== 'new') {
    if (!project || !uuid.test(id)) redirect(campaignPath + '?notice=unavailable')
    return <CampaignDetail project={project} id={id} params={params} notice={notice}/>
  }

  if (id === 'new' && !project && creationProjects.length) {
    return <div className="page">
      <div className="page-heading">
        <h1>New campaign</h1>
        <Link className="button" href={campaignHref(allProjects)}>Back to campaigns</Link>
      </div>
      <Panel title="Choose a project">
        <form className="auth-form social-project" action={campaignPath}>
          <input type="hidden" name="campaign" value="new"/>
          <label>Project<select name="workspace" defaultValue={creationProjects.length === 1 ? creationProjects[0].id : ''} required>
            <option value="">Select a project</option>
            {creationProjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <button className="button social-button-primary">Continue</button>
        </form>
      </Panel>
    </div>
  }

  if (id === 'new') {
    if (!project?.canManage) redirect(campaignHref(selection, { notice:'denied' }))
    const owners = await client.rpc('campaign_owners', { tenant: project.id })
    if (owners.error) throw new Error('Unable to load campaign owners.')
    return <div className="page"><div className="page-heading">
      <div><h1>New campaign</h1><p>{project.name}</p></div>
      <Link className="button" href={campaignHref(selection)}>Back to campaigns</Link>
    </div><Panel title="Campaign setup">
      <CampaignForm workspace={project.id} owners={owners.data}/>
    </Panel></div>
  }

  const rows = (await Promise.all((project ? [project] : projects).map(item =>
    readCampaigns(client, item, status === 'archived')))).flat()
  const owners = Array.from(new Map(rows.map(row => [row.owner_id, row.ownerLabel])).entries())
    .sort((first, second) => first[1].localeCompare(second[1]))
  const displayed = rows.filter(row =>
    (!status || row.status === status) && (!owner || row.owner_id === owner) &&
    (!q || [row.name, row.description, row.campaign_type, ...row.channels].some(value => value.toLowerCase().includes(q.toLowerCase()))),
  ).sort((first, second) => view === 'timeline' ?
    first.starts_on.localeCompare(second.starts_on) || first.name.localeCompare(second.name) : first.name.localeCompare(second.name))
  const filters = { ...(q ? {q} : {}), ...(status ? {status} : {}), ...(owner ? {owner} : {}) }
  const detail = (row: typeof rows[number]) => campaignHref(row.workspace_id, {
    campaign: row.id, ...(selection === allProjects ? { from: allProjects } : {}),
  })

  return <div className="page">
    <div className="page-heading">
      <div><h1>Campaigns</h1><p>Plan campaigns and track delivery, budget and marketing results.</p></div>
      {creationProjects.length > 0 && <Link className="button social-button-primary"
        href={campaignHref(project?.canManage ? project.id : allProjects, {campaign:'new'})}>New campaign</Link>}
    </div>
    <div className="social-section">
      {notice}
      <Panel title="Campaign filters">
        <form className="auth-form campaign-filter" action={campaignPath}>
          <input type="hidden" name="view" value={view}/>
          <label>Project<select name="workspace" defaultValue={selection}>
            <option value={allProjects}>ALL</option>
            {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>Search<input type="search" name="q" defaultValue={q} maxLength={150} placeholder="Name, type or channel"/></label>
          <label>Status<select name="status" defaultValue={status}>
            <option value="">All unarchived</option>
            {Object.entries(campaignStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>Owner<select name="owner" defaultValue={owner}>
            <option value="">All owners</option>
            {owners.map(([id,label]) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          <button className="button">Apply</button>
          <Link className="button" href={campaignHref(selection,{view})}>Reset</Link>
        </form>
      </Panel>
      <nav className="social-controls" aria-label="Campaign views">{Object.entries(campaignViews).map(([key,label]) =>
        <Link key={key} className={'button'+(key === view ? ' social-button-primary' : '')} aria-current={key === view ? 'page' : undefined}
          href={campaignHref(selection,{...filters,view:key})}>{label}</Link>)}</nav>
      {!displayed.length ? <Panel title={project?.name ?? 'All projects'}><Empty message="No campaigns match these filters."/></Panel> :
        view === 'grid' ? <div className="campaign-grid">{displayed.map(row => <article key={row.id} className="card campaign-card" id={'campaign-'+row.id}>
          <h2><Link className="text-link" href={detail(row)}>{row.name}</Link></h2>
          <p>{row.project.name} · {campaignStatuses[row.status]}</p>
          {row.description && <p className="campaign-summary">{row.description}</p>}
          <p>{row.ownerLabel} · {wibLabel(row.starts_on)}{row.ends_on ? ' – '+wibLabel(row.ends_on) : ''}</p>
        </article>)}</div> :
        view === 'timeline' ? <Panel title="Campaign timeline"><ol className="campaign-timeline">{displayed.map(row =>
          <li key={row.id} id={'campaign-'+row.id}>
            <span>{wibLabel(row.starts_on)}{row.ends_on ? ' – '+wibLabel(row.ends_on) : ' · No end date'}</span>
            <Link className="text-link" href={detail(row)}>{row.name}</Link>
            <span>{row.project.name} · {campaignStatuses[row.status]}</span>
          </li>)}</ol></Panel> :
        <Panel title={project?.name ?? 'All projects'}><div className="social-scroll" role="region" aria-label="Campaign list" tabIndex={0}>
          <table className="social-table" aria-label="Campaigns">
            <thead><tr><th scope="col">Campaign</th><th scope="col">Project</th><th scope="col">Type</th><th scope="col">Owner</th>
              <th scope="col">Start</th><th scope="col">End</th><th scope="col">Status</th></tr></thead>
            <tbody>{displayed.map(row => <tr key={row.id} id={'campaign-'+row.id}>
              <th scope="row"><Link className="text-link" href={detail(row)}>{row.name}</Link></th>
              <td>{row.project.name}</td><td>{row.campaign_type || '—'}</td><td>{row.ownerLabel}</td><td>{wibLabel(row.starts_on)}</td>
              <td>{row.ends_on ? wibLabel(row.ends_on) : '—'}</td><td>{campaignStatuses[row.status]}</td>
            </tr>)}</tbody>
          </table>
        </div></Panel>}
    </div>
  </div>
}
