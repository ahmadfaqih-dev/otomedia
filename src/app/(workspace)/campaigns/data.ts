import 'server-only'
import { redirect } from 'next/navigation'
import { campaignPath, canManageCampaigns, type CampaignInput } from '@/lib/campaigns'
import { socialPath } from '@/lib/social-plan'
import { requireWorkspaceSession } from '@/lib/supabase/session'

export async function campaignProjects() {
  const session = await requireWorkspaceSession()
  const { data: workspaces, error } = await session.client.from('workspaces')
    .select('id, name').order('name').order('id')
  if (error) throw new Error('Unable to load workspaces.')

  const roles = new Map(session.memberships.map(member => [member.workspace_id, member.role_code]))
  const projects = workspaces.filter(workspace => roles.has(workspace.id)).map(workspace => ({
    ...workspace,
    canManage: canManageCampaigns(roles.get(workspace.id)),
  }))
  return { client: session.client, projects }
}

type Projects = Awaited<ReturnType<typeof campaignProjects>>

export async function campaignWorkspace(requested: string) {
  const { client, projects } = await campaignProjects()
  const workspace = projects.find(item => item.id === requested)
  if (!workspace) redirect(campaignPath + '?notice=workspace')
  return { client, workspace, canManage: workspace.canManage }
}

type Context = Awaited<ReturnType<typeof campaignWorkspace>>

export async function readCampaigns(client: Projects['client'], project: Projects['projects'][number]) {
  const [campaigns, owners] = await Promise.all([
    client.from('campaigns').select('id, name, owner_id, starts_on, ends_on, status')
      .eq('workspace_id', project.id).is('deleted_at', null).order('name').order('id'),
    client.rpc('campaign_owners', { tenant: project.id }),
  ])
  if (campaigns.error || owners.error) throw new Error('Unable to load campaigns.')

  const ownerLabels = new Map(owners.data.map(owner => [owner.id, owner.label]))
  return {
    owners: owners.data,
    campaigns: campaigns.data.map(campaign => ({
      ...campaign, project, ownerLabel: ownerLabels.get(campaign.owner_id) ?? 'Unavailable',
    })),
  }
}

export function createCampaign({ client, workspace }: Context, input: CampaignInput) {
  return client.from('campaigns').insert({ ...input, workspace_id: workspace.id, slug: crypto.randomUUID() })
}

export function archiveCampaign({ client, workspace }: Context, id: string) {
  return client.rpc('archive_campaign', { tenant: workspace.id, campaign: id })
}

export function campaignSocialHref(workspace: string, campaign: string) {
  return socialPath + '?' + new URLSearchParams({ workspace, campaign })
}
