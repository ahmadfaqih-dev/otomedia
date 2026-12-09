import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Empty, Panel } from '@/components/ui'
import { campaignPath, campaignStatuses } from '@/lib/campaigns'
import { formNotice } from '@/lib/form-notice'
import { allProjects, param, type Params } from '@/lib/social-plan'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { campaignSocialHref, campaignProjects, readCampaigns } from './data'
import { CampaignForm, DeleteCampaign } from './forms'

export const metadata = { title: 'Campaigns' }

const notices = {
  created: 'Campaign added. It is now available in the Social Media Content Plan.',
  deleted: 'Campaign deleted. Linked posts are still available in the Social Media Content Plan.',
  denied: 'You do not have permission to make this change.',
  workspace: 'That workspace is unavailable.',
  unavailable: 'Unable to delete the campaign. It may already have been deleted.',
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const session = await getWorkspaceSession()
  if (session.mode === 'demo') return <div className="page">
    <h1>Campaigns</h1>
    <Panel title="Connect Supabase to manage campaigns">
      <Link className="button" href="/">Back to Overview</Link>
    </Panel>
  </div>

  const params = await searchParams
  const selection = param(params, 'workspace') || allProjects
  const showAll = selection === allProjects
  const { client, projects } = await campaignProjects()
  const project = projects.find(item => item.id === selection)
  if (!showAll && !project) redirect(campaignPath + '?notice=workspace')

  const results = await Promise.all((project ? [project] : projects).map(item => readCampaigns(client, item)))
  const campaigns = results.flatMap(result => result.campaigns)
  if (showAll) campaigns.sort((first, second) => first.name.localeCompare(second.name, 'en'))
  const owners = project ? results[0].owners : []
  const noticeCode = param(params, 'notice')
  const notice = formNotice(notices, noticeCode)

  return <div className="page">
    <div className="page-heading">
      <div><h1>Campaigns</h1><p>Manage campaigns and find their linked social content.</p></div>
      <form className="auth-form social-project" action={campaignPath}>
        <label>Project<select name="workspace" key={selection} defaultValue={selection}>
          <option value={allProjects}>ALL</option>
          {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <button className="button">Apply</button>
      </form>
    </div>
    <div className="social-section">
      {notice && <p className="card state" role={noticeCode === 'created' || noticeCode === 'deleted' ? 'status' : 'alert'}>{notice}</p>}
      {showAll && projects.some(item => item.canManage) && <p className="state">Select a project to add a campaign.</p>}
      {project?.canManage && <Panel title="New campaign">
        <CampaignForm key={project.id} workspace={project.id} owners={owners.filter(owner => owner.active)}/>
      </Panel>}
      <Panel title={project?.name ?? 'All projects'}>
        {campaigns.length ? <div className="social-scroll" role="region" aria-label="Campaign list" tabIndex={0}>
          <table className="social-table" aria-label="Campaigns">
            <thead><tr>
              <th scope="col">Campaign</th>{showAll && <th scope="col">Project</th>}<th scope="col">Owner</th><th scope="col">Start date</th>
              <th scope="col">End date</th><th scope="col">Status</th><th scope="col">Actions</th>
            </tr></thead>
            <tbody>{campaigns.map(campaign => <tr key={campaign.project.id + ':' + campaign.id}>
              <th scope="row">{campaign.name}</th>
              {showAll && <td>{campaign.project.name}</td>}
              <td>{campaign.ownerLabel}</td>
              <td><time dateTime={campaign.starts_on}>{dateFormat.format(new Date(campaign.starts_on))}</time></td>
              <td>{campaign.ends_on ? <time dateTime={campaign.ends_on}>{dateFormat.format(new Date(campaign.ends_on))}</time> : '—'}</td>
              <td>{campaignStatuses[campaign.status]}</td>
              <td><div className="social-controls">
                <Link className="button" href={campaignSocialHref(campaign.project.id, campaign.id)} aria-label={'View social content for ' + campaign.name}>Social content</Link>
                {campaign.project.canManage && <DeleteCampaign workspace={campaign.project.id} returnTo={selection} id={campaign.id} name={campaign.name}/>}
              </div></td>
            </tr>)}</tbody>
          </table>
        </div> : <Empty message={showAll ? 'No campaigns in your projects.' : 'No campaigns in this project.'}/>}
      </Panel>
    </div>
  </div>
}
