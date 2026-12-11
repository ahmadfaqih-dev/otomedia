import type { permissionRoles } from '@/lib/supabase/roles'

export const campaignPath = '/campaigns'
export const campaignStatuses = {
  draft: 'Draft', planning: 'Planning', approved: 'Approved', in_progress: 'In Progress',
  active: 'Live', completed: 'Completed', evaluated: 'Evaluated', archived: 'Archived',
  on_hold: 'On Hold', cancelled: 'Cancelled',
} as const
export const campaignViews = { grid: 'Grid', table: 'Table', timeline: 'Timeline' } as const
export const campaignTabs = {
  overview: 'Overview', strategy: 'Strategy & Brief', content: 'Content Plan', tasks: 'Tasks',
  timeline: 'Timeline', budget: 'Budget', assets: 'Assets', analytics: 'Analytics', meetings: 'Meetings',
} as const
export const metricUnits = { count: 'Count', percent: 'Percent', idr: 'IDR' } as const
export const metricSources = {
  manual: 'Manual entry', published: 'Linked published content', budget: 'Budget utilization',
  conversion: 'Leads ÷ website traffic', cpl: 'Spending ÷ leads',
} as const
export const utmKeys = ['source', 'medium', 'campaign', 'term', 'content'] as const
export const briefTemplates = {
  awareness: 'Business context\n\nAudience insight\n\nCreative proposition\n\nChannel plan\n\nMeasurement plan',
  lead_generation: 'Offer and qualification criteria\n\nAudience and problem\n\nLanding page and follow-up\n\nDistribution plan\n\nMeasurement plan',
  launch: 'Launch scope\n\nAudience and messaging\n\nLaunch milestones\n\nResponsibilities\n\nMeasurement plan',
}
export type CampaignStatus = keyof typeof campaignStatuses
export type CampaignKpi = {
  name: string; unit: keyof typeof metricUnits; source: keyof typeof metricSources
  direction: 'at_least' | 'at_most'; target: number | null; actual?: number | null; evidence?: string
}
export type CampaignAsset = { name: string; url: string }
export type CampaignInput = {
  name: string; owner_id: string; starts_on: string; ends_on: string | null; status: CampaignStatus
  description: string; objective: string; campaign_type: string; audience: string; key_message: string; brief: string
  landing_page: string | null; planned_budget: number | null; actual_spending: number | null
  team_ids: string[]; channels: string[]; utm: Partial<Record<(typeof utmKeys)[number],string>>
  asset_links: CampaignAsset[]; kpis: CampaignKpi[]
}
export type Campaign = CampaignInput & {
  id: string; workspace_id: string; slug: string; deleted_at: string | null; updated_at: string
  kpis_configured: boolean
}

export const suggestedKpis: CampaignKpi[] = [
  { name: 'Published content', unit: 'count', source: 'published', direction: 'at_least', target: null },
  ...['Reach', 'Impressions', 'Engagement', 'Clicks', 'Website traffic', 'Leads'].map((name): CampaignKpi =>
    ({ name, unit: 'count', source: 'manual', direction: 'at_least', target: null })),
  { name: 'Conversion rate', unit: 'percent', source: 'conversion', direction: 'at_least', target: null },
  { name: 'Cost per lead', unit: 'idr', source: 'cpl', direction: 'at_most', target: null },
  { name: 'Budget utilization', unit: 'percent', source: 'budget', direction: 'at_most', target: null },
]

export function canManageCampaigns(role?: keyof typeof permissionRoles) {
  return role === 'super_admin' || role === 'marketing_manager' || role === 'digital_marketing_lead'
}

export function campaignHref(workspace: string, extra: Record<string,string> = {}) {
  return campaignPath + '?' + new URLSearchParams({ workspace, ...extra })
}

export function productionProgress(statuses: string[]) {
  const done = statuses.filter(status => status === 'done').length
  return { done, total: statuses.length, percent: statuses.length ? 100 * done / statuses.length : null }
}

function ratio(numerator: number | null, denominator: number | null) {
  return numerator !== null && denominator !== null && denominator > 0 ? numerator / denominator : null
}

export function budgetMetrics(planned: number | null, spent: number | null) {
  const ratioUsed = ratio(spent, planned)
  return {
    remaining: planned === null || spent === null ? null : planned - spent,
    utilization: ratioUsed === null ? null : 100 * ratioUsed,
  }
}

export function campaignPerformance(campaign: Pick<Campaign,'kpis'|'kpis_configured'|'planned_budget'|'actual_spending'>, published: number | null) {
  const rows = campaign.kpis_configured ? campaign.kpis : suggestedKpis
  const manual = (label: string) => rows.find(row =>
    row.source === 'manual' && row.unit === 'count' && row.name.toLowerCase() === label)?.actual ?? null
  const leads = manual('leads')
  const traffic = manual('website traffic')
  const conversion = ratio(leads, traffic)
  const actuals = {
    published, budget: budgetMetrics(campaign.planned_budget, campaign.actual_spending).utilization,
    conversion: conversion === null ? null : 100 * conversion, cpl: ratio(campaign.actual_spending, leads),
  }
  return rows.map(row => {
    const actual = row.source === 'manual' ? row.actual ?? null : actuals[row.source]
    const met = actual === null || row.target === null ? null :
      row.direction === 'at_least' ? actual >= row.target : actual <= row.target
    const targetRatio = ratio(actual, row.target)
    return { ...row, actual, met, percentOfTarget: targetRatio === null ? null : 100 * targetRatio }
  })
}

const idr = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })

export function campaignValue(value: number | null, unit: CampaignKpi['unit'] = 'count') {
  if (value === null) return 'N/A'
  if (unit === 'idr') return idr.format(value)
  return decimal.format(value) + (unit === 'percent' ? '%' : '')
}

export function campaignLanding(campaign: Pick<CampaignInput,'landing_page'|'utm'>) {
  const url = campaign.landing_page ? URL.parse(campaign.landing_page) : null
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
  for (const key of utmKeys) {
    const value = campaign.utm[key]
    if (value) url.searchParams.set('utm_' + key, value)
  }
  return url.toString()
}
