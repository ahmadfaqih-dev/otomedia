import type { permissionRoles } from '@/lib/supabase/roles'

export const campaignPath = '/campaigns'
export const campaignStatuses = {
  draft: 'Draft',
  active: 'Active',
  completed: 'Completed',
  cancelled: 'Cancelled',
} as const

export type CampaignStatus = keyof typeof campaignStatuses
export type CampaignInput = {
  name: string
  owner_id: string
  starts_on: string
  ends_on: string | null
  status: CampaignStatus
}

export function canManageCampaigns(role?: keyof typeof permissionRoles) {
  return role === 'super_admin' || role === 'marketing_manager' || role === 'digital_marketing_lead'
}
