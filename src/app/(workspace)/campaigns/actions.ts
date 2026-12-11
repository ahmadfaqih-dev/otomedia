'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { campaignHref, campaignPath } from '@/lib/campaigns'
import { campaignInput } from '@/lib/campaign-validation'
import { allProjects, socialPath, uuid } from '@/lib/social-plan'
import { text, validId } from '@/lib/seo/validation'
import { campaignWorkspace } from './data'

async function mutationContext(form: FormData) {
  const workspace = form.get('workspace')
  if (typeof workspace !== 'string' || !uuid.test(workspace)) redirect(campaignPath + '?notice=workspace')
  const context = await campaignWorkspace(workspace)
  if (!context.canManage) redirect(campaignHref(workspace, { notice: 'denied' }))
  return context
}

function refresh() {
  for (const path of [campaignPath, socialPath, '/kanban', '/content-plan/seo', '/calendar', '/meetings']) {
    revalidatePath(path)
  }
}

export async function saveCampaign(_previous: string | null, form: FormData): Promise<string | null> {
  const context = await mutationContext(form)
  let id: string | null
  let payload: Record<string,unknown>
  try {
    const item = text(form, 'id')
    id = item ? validId(item) : null
    payload = { ...campaignInput(form), version: text(form, 'version') || null }
  } catch (error) {
    return error instanceof Error ? error.message : 'Check the campaign fields.'
  }
  const { data, error } = await context.client.rpc('campaign_write', {
    tenant: context.workspace.id, item: id, operation: id ? 'edit' : 'create', payload,
  })
  if (error || !data) {
    if (error?.code === '40001') return 'This campaign changed. Reload the page before saving again.'
    if (error?.code === '23514' || error?.code === '23503') return 'Check the dates, campaign fields and active team members.'
    return 'Unable to save the campaign.'
  }
  refresh()
  redirect(campaignHref(context.workspace.id, { campaign: data, notice: id ? 'saved' : 'created' }))
}

export async function manageCampaign(form: FormData) {
  const { client, workspace } = await mutationContext(form)
  const id = form.get('id')
  const operation = form.get('operation')
  if (typeof id !== 'string' || !uuid.test(id)) redirect(campaignHref(workspace.id, { notice: 'unavailable' }))
  const detail = { campaign: id }
  if (operation === 'archive') {
    const result = await client.rpc('archive_campaign', { tenant: workspace.id, campaign: id })
    if (result.data) refresh()
    redirect(campaignHref(form.get('returnTo') === allProjects ? allProjects : workspace.id,
      { notice: result.data ? 'archived' : 'unavailable' }))
  }

  const tab = operation === 'link_task' || operation === 'unlink_task' ? 'tasks' : 'content'
  const record = form.get('record')
  if (operation !== 'duplicate' && (
    typeof operation !== 'string' || !['link_content','unlink_content','link_task','unlink_task'].includes(operation) ||
    typeof record !== 'string' || !uuid.test(record)
  )) redirect(campaignHref(workspace.id, { ...detail, tab, notice: 'unavailable' }))

  const result = await client.rpc('campaign_write', {
    tenant: workspace.id, item: id, operation, payload: { record },
  })
  if (result.data) refresh()
  if (operation === 'duplicate') redirect(campaignHref(workspace.id, {
    campaign: result.data ?? id, notice: result.data ? 'duplicated' : 'unavailable',
  }))
  redirect(campaignHref(workspace.id, { ...detail, tab,
    notice: result.data ? 'linked' : result.error?.code === '23505' ? 'alreadyLinked' : 'unavailable',
  }))
}
