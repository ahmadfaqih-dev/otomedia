'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { campaignPath, campaignStatuses, type CampaignStatus } from '@/lib/campaigns'
import { allProjects, socialPath, uuid } from '@/lib/social-plan'
import { archiveCampaign, campaignWorkspace, createCampaign } from './data'

function field(form: FormData, key: string) {
  const value = form.get(key)
  return typeof value === 'string' ? value.trim() : ''
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

async function mutationContext(form: FormData) {
  const workspace = field(form, 'workspace')
  if (!uuid.test(workspace)) redirect(campaignPath + '?notice=workspace')
  const context = await campaignWorkspace(workspace)
  if (!context.canManage) finish(workspace, 'denied')
  return context
}

function finish(workspace: string, notice: string): never {
  if (notice === 'created' || notice === 'deleted') {
    revalidatePath(campaignPath)
    revalidatePath(socialPath)
  }
  redirect(campaignPath + '?' + new URLSearchParams({ workspace, notice }))
}

export async function addCampaign(_previous: string | null, form: FormData): Promise<string | null> {
  const context = await mutationContext(form)
  const name = field(form, 'name')
  const owner = field(form, 'owner')
  const starts = field(form, 'starts')
  const ends = field(form, 'ends')
  const status = field(form, 'status')
  if (!name || name.length > 200 || !uuid.test(owner) || !Object.hasOwn(campaignStatuses, status)) {
    return 'Enter a name, active owner and valid status.'
  }
  if (!validDate(starts) || (ends && (!validDate(ends) || ends < starts))) {
    return 'Enter a valid start date and an end date on or after it.'
  }
  const { error } = await createCampaign(context, {
    name, owner_id: owner, starts_on: starts, ends_on: ends || null, status: status as CampaignStatus,
  })
  if (error) {
    return error.code === '23514' ? 'Select an active owner in this workspace.' : 'Unable to create the campaign.'
  }
  finish(context.workspace.id, 'created')
}

export async function removeCampaign(form: FormData) {
  const context = await mutationContext(form)
  const id = field(form, 'id')
  const selection = field(form, 'returnTo') === allProjects ? allProjects : context.workspace.id
  if (!uuid.test(id)) finish(selection, 'unavailable')
  const { data, error } = await archiveCampaign(context, id)
  finish(selection, !error && data ? 'deleted' : 'unavailable')
}
