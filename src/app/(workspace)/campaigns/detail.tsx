import Link from 'next/link'
import type { ReactNode } from 'react'
import { Empty, Panel } from '@/components/ui'
import { calendarHref, meetingHref, meetingStatuses, wibDay, wibLabel, wibTimestamp } from '@/lib/calendar/model'
import {
  budgetMetrics, campaignHref, campaignLanding, campaignPerformance, campaignStatuses, campaignTabs, campaignValue, metricSources, utmKeys,
} from '@/lib/campaigns'
import { targetMetrics } from '@/lib/collaboration/model'
import { seoPath } from '@/lib/seo/model'
import { allProjects, param, socialPath, type Params } from '@/lib/social-plan'
import { taskFromRecord, taskHref, taskStatuses } from '@/lib/tasks/model'
import { campaignManagement, campaignRelations, campaignSocialHref } from './data'
import { CampaignForm, CampaignOperation } from './forms'

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="campaign-facts">{rows.map(([label,value]) =>
    <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
}

function Progress({ done, total, percent }: Awaited<ReturnType<typeof campaignRelations>>['progress']) {
  return percent === null ? <p className="state">N/A · No visible linked tasks</p> :
    <div className="campaign-progress"><progress value={done} max={total} aria-label="Production progress"/>
      <span>{done} of {total} visible tasks done · {campaignValue(percent,'percent')}</span></div>
}

export async function CampaignDetail({ project, id, params, notice }: {
  project: { id:string }; id:string; params:Params; notice:ReactNode
}) {
  const { client, campaign, owners, project: workspace } = await campaignManagement(project.id, id)
  const archived = Boolean(campaign.deleted_at)
  const manage = workspace.canManage && !archived
  const editing = manage && param(params,'mode') === 'edit'
  const requested = param(params,'tab')
  const tab = Object.hasOwn(campaignTabs, requested) ? requested as keyof typeof campaignTabs : 'overview'
  const from = param(params,'from') === allProjects ? allProjects : workspace.id
  const href = (extra: Record<string,string> = {}) => campaignHref(workspace.id, { campaign:id, from, ...extra })
  const names = new Map(owners.map(owner => [owner.id,owner.label]))
  const budget = budgetMetrics(campaign.planned_budget,campaign.actual_spending)
  const landing = campaignLanding(campaign)
  const relationTabs = ['overview','content','tasks','timeline','analytics','meetings']
  const related = !editing && relationTabs.includes(tab) ? await campaignRelations(client,workspace.id,id,
    manage && (tab === 'content' || tab === 'tasks') ? tab : undefined) : null
  const performance = campaignPerformance(campaign,related?.published ?? null)
  const outcomes = performance.filter(row => row.met !== null)
  const timeline = tab === 'timeline' && related ? [
    { label:'Campaign starts', date:campaign.starts_on, kind:'Campaign' },
    ...(campaign.ends_on ? [{ label:'Campaign ends', date:campaign.ends_on, kind:'Campaign' }] : []),
    ...related.tasks.flatMap(row => row.due_at ? [{ label:row.title, date:wibDay(row.due_at), kind:'Task deadline' }] : []),
    ...related.meetings.map(row => ({ label:row.title, date:wibDay(row.starts_at), kind:meetingStatuses[row.status]+' meeting' })),
    ...related.content.flatMap(row => [
      ...(row.production_deadline ? [{ label:row.title, date:row.production_deadline, kind:'Production deadline' }] : []),
      ...(row.approval_deadline ? [{ label:row.title, date:row.approval_deadline, kind:'Approval deadline' }] : []),
    ]),
    ...related.publications.flatMap(row => {
      const date = row.published_at || row.scheduled_at
      return date ? [{ label:related.content.find(item => item.id === row.content_id)?.title ?? 'Linked publication',
        date:wibDay(date), kind:row.published_at ? 'Published' : 'Scheduled publication' }] : []
    }),
  ].sort((first,second) => first.date.localeCompare(second.date)) : []

  return <div className="page">
    <div className="page-heading">
      <div><h1>{editing ? 'Edit campaign' : campaign.name}</h1><p>{workspace.name} · {campaignStatuses[campaign.status]}</p></div>
      <div className="social-controls">
        <Link className="button" href={editing ? href({tab}) : campaignHref(from, archived ? {status:'archived'} : {})}>
          {editing ? 'Cancel edit' : 'Back to campaigns'}
        </Link>
        {manage && !editing && <>
          <Link className="button social-button-primary" href={href({tab,mode:'edit'})}>Edit campaign</Link>
          <CampaignOperation workspace={workspace.id} id={id} operation="duplicate" label="Duplicate"/>
          <CampaignOperation workspace={workspace.id} id={id} operation="archive" label="Archive" returnTo={from}
            confirm={'Archive “'+campaign.name+'”? It will move to the Archived campaign filter.'}/>
        </>}
      </div>
    </div>
    <div className="social-section">
      {notice}
      {editing ? <Panel title="Campaign settings"><CampaignForm workspace={workspace.id} owners={owners} campaign={campaign}/></Panel> : <>
        <nav className="social-controls" aria-label="Campaign detail">{Object.entries(campaignTabs).map(([key,label]) =>
          <Link key={key} className={'button'+(key === tab ? ' social-button-primary' : '')} aria-current={key === tab ? 'page' : undefined}
            href={href({tab:key})}>{label}</Link>)}</nav>
        {tab === 'overview' && related && <>
          <Panel title="Campaign overview"><Facts rows={[
            ['Description',campaign.description],['Objective',campaign.objective],['Type',campaign.campaign_type],
            ['Owner',names.get(campaign.owner_id) ?? 'Unavailable'],
            ['Team members',campaign.team_ids.map(member => names.get(member) ?? 'Inactive member').join(', ')],
            ['Start date',wibLabel(campaign.starts_on)],['End date',campaign.ends_on && wibLabel(campaign.ends_on)],
            ['Marketing channels',campaign.channels.join(', ')],
          ]}/></Panel>
          <div className="campaign-grid">
            <Panel title="Production progress"><Progress {...related.progress}/></Panel>
            <Panel title="Marketing KPI achievement"><p className="state">{outcomes.length ?
              outcomes.filter(row => row.met).length + ' of ' + outcomes.length + ' measurable KPI targets met' : 'N/A · No measurable KPI targets'}</p></Panel>
          </div>
        </>}
        {tab === 'strategy' && <Panel title="Strategy & Brief"><Facts rows={[
          ['Objective',campaign.objective],['Target audience',campaign.audience],['Key message',campaign.key_message],['Brief',campaign.brief],
          ['Landing page',landing && campaign.landing_page && <a className="text-link" href={campaign.landing_page} target="_blank" rel="noreferrer">{campaign.landing_page}</a>],
          ...utmKeys.map((key): [string,ReactNode] => ['utm_'+key,campaign.utm[key]]),
          ['Tracked landing page',landing && <a className="text-link" href={landing} target="_blank" rel="noreferrer">{landing}</a>],
        ]}/></Panel>}
        {tab === 'content' && related && <Panel title="Linked content"
          action={!archived && <Link className="button" href={campaignSocialHref(workspace.id,id)}>Open Social Media Plan</Link>}>
          {manage && related.contentOptions.length > 0 && <CampaignOperation workspace={workspace.id} id={id} operation="link_content" label="Link content"
            options={related.contentOptions.map(row => ({ id:row.id, title:row.title+' · '+(row.kind === 'seo' ? 'SEO' : 'Social') }))}/>}
          {related.content.length ? <ul className="campaign-records">{related.content.map(row => {
            const article = related.seo.find(item => item.content_id === row.id)
            const url = row.kind === 'seo' ? seoPath + '?' + new URLSearchParams({ workspace:workspace.id, ...(article ? {edit:article.id} : {}) }) :
              socialPath + '?' + new URLSearchParams({ workspace:workspace.id, edit:row.id })
            return <li key={row.id}><div><Link className="text-link" href={url}>{row.title}</Link>
              <span>{row.kind === 'seo' ? 'SEO article' : 'Social media'} · {row.status.replaceAll('_',' ')}</span></div>
              {manage && <CampaignOperation workspace={workspace.id} id={id} operation="unlink_content" record={row.id} label="Unlink"/>}
            </li>
          })}</ul> : <Empty message="No linked content."/>}
        </Panel>}
        {tab === 'tasks' && related && <Panel title="Linked tasks" action={manage &&
          <Link className="button" href={taskFromRecord(workspace.id,'campaign',id)}>Create task</Link>}>
          <Progress {...related.progress}/>
          {manage && related.taskOptions.length > 0 && <CampaignOperation workspace={workspace.id} id={id}
            operation="link_task" label="Link task" options={related.taskOptions}/>}
          {related.tasks.length ? <ul className="campaign-records">{related.tasks.map(row => <li key={row.id}>
            <div><Link className="text-link" href={taskHref(workspace.id,{task:row.id})}>{row.title}</Link>
              <span>{taskStatuses[row.status]}{row.due_at ? ' · '+wibTimestamp(row.due_at) : ''}</span></div>
            {manage && <CampaignOperation workspace={workspace.id} id={id} operation="unlink_task" record={row.id} label="Unlink"/>}
          </li>)}</ul> : <Empty message="No linked tasks."/>}
        </Panel>}
        {tab === 'timeline' && <Panel title="Campaign timeline" action={!archived &&
          <Link className="button" href={calendarHref(workspace.id,{campaign:id,date:campaign.starts_on})}>Open calendar</Link>}>
          <ol className="campaign-timeline">{timeline.map((row,index) => <li key={index}>
            <time dateTime={row.date}>{wibLabel(row.date)}</time><strong>{row.label}</strong><span>{row.kind}</span>
          </li>)}</ol>
        </Panel>}
        {tab === 'budget' && <Panel title="Campaign budget (IDR)"><Facts rows={[
          ['Planned budget',campaignValue(campaign.planned_budget,'idr')],
          ['Actual spending to date',campaignValue(campaign.actual_spending,'idr')],
          ['Remaining budget',campaignValue(budget.remaining,'idr')],['Budget utilization',campaignValue(budget.utilization,'percent')],
        ]}/></Panel>}
        {tab === 'assets' && <Panel title="Campaign assets">{campaign.asset_links.length ?
          <ul className="campaign-records">{campaign.asset_links.map((asset,index) => <li key={index}>
            <a className="text-link" href={asset.url} target="_blank" rel="noreferrer">{asset.name}</a></li>)}</ul> :
          <Empty message="No asset links."/>}</Panel>}
        {tab === 'analytics' && related && <>
          <Panel title="Marketing KPI report" action={<a className="button" href={'/campaigns/report?'+new URLSearchParams({
            workspace:workspace.id, campaign:id,
          })}>Download CSV</a>}>
            <div className="social-scroll" role="region" aria-label="Marketing KPI report" tabIndex={0}>
              <table className="social-table">
                <thead><tr><th scope="col">Metric</th><th scope="col">Goal</th><th scope="col">Target</th><th scope="col">Actual</th>
                  <th scope="col">% of target</th><th scope="col">Achievement</th><th scope="col">Source</th></tr></thead>
                <tbody>{performance.map(row => <tr key={row.name}><th scope="row">{row.name}</th>
                  <td>{row.direction === 'at_least' ? 'At least' : 'At most'}</td><td>{campaignValue(row.target,row.unit)}</td>
                  <td>{campaignValue(row.actual,row.unit)}</td><td>{campaignValue(row.percentOfTarget,'percent')}</td>
                  <td>{row.met === null ? 'N/A' : row.met ? 'Met' : 'Not met'}</td>
                  <td>{metricSources[row.source]}{row.evidence ? ' · '+row.evidence : ''}</td></tr>)}</tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Monthly marketing targets" action={manage && <Link className="button"
            href={'/team/catalog?'+new URLSearchParams({ workspace:workspace.id })+'#monthly-targets'}>Manage targets</Link>}>
            {related.targets.length ? <ul className="campaign-records">{related.targets.map(row => <li key={row.id}>
              <div><strong>{targetMetrics[row.metric_code]}</strong><span>{row.month_start.slice(0,7)}</span></div>
              <span>{campaignValue(row.target_value)}</span></li>)}</ul> : <Empty message="No monthly marketing targets."/>}
          </Panel>
        </>}
        {tab === 'meetings' && related && <Panel title="Linked meetings"
          action={<Link className="button" href={meetingHref(workspace.id,{campaign:id})}>Open Meetings</Link>}>
          {related.meetings.length ? <ul className="campaign-records">{related.meetings.map(row => <li key={row.id}>
            <div><Link className="text-link" href={meetingHref(workspace.id,{meeting:row.id})}>{row.title}</Link>
              <span>{wibTimestamp(row.starts_at)} · {meetingStatuses[row.status]}</span></div></li>)}</ul> :
            <Empty message="No linked meetings."/>}
        </Panel>}
      </>}
    </div>
  </div>
}
