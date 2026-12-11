import { campaignStatuses, metricSources, metricUnits, utmKeys, type CampaignAsset, type CampaignInput, type CampaignKpi } from './campaigns.ts'
import { choice, date, httpUrl, list, selectedIds, text, validId } from './seo/validation.ts'

function numeric(value: string, label: string, integer = false) {
  if (!value) return null
  if (!(integer ? /^\d{1,15}$/ : /^\d{1,15}(\.\d{1,4})?$/).test(value) || Number(value) > 999999999999999) {
    throw new Error('Enter a valid ' + label + '.')
  }
  return Number(value)
}

function rows(form: FormData, key: string) {
  const values = form.getAll(key)
  if (values.length > 50 || values.some(value => typeof value !== 'string')) throw new Error('Invalid ' + key + ' rows.')
  return values.map((_, index) => ({ get: (field: string) => form.getAll(field)[index] ?? null }))
}

export function campaignInput(form: FormData): CampaignInput {
  const name = text(form, 'name')
  const starts_on = date(form, 'starts_on')
  const ends_on = date(form, 'ends_on')
  const status = choice(form, 'status', campaignStatuses)
  if (!name || !starts_on || !status || status === 'archived' || (ends_on && ends_on < starts_on)) {
    throw new Error('Enter a name, a valid status, and valid campaign dates.')
  }
  const landing = text(form, 'landing_page', 2048)
  const kpis = rows(form, 'kpi_name').flatMap((row): CampaignKpi[] => {
    const name = text(row, 'kpi_name', 100)
    const unit = choice(row, 'kpi_unit', metricUnits)
    const source = choice(row, 'kpi_source', metricSources)
    const direction = text(row, 'kpi_direction')
    const target = numeric(text(row, 'kpi_target'), 'KPI target')
    const actual = numeric(text(row, 'kpi_actual'), 'KPI actual')
    const evidence = text(row, 'kpi_evidence')
    if (!name && target === null && actual === null && !evidence) return []
    if (!name || !unit || !source || (direction !== 'at_least' && direction !== 'at_most') ||
      (source === 'published' && unit !== 'count') || (source === 'cpl' && unit !== 'idr') ||
      ((source === 'budget' || source === 'conversion') && unit !== 'percent') ||
      (source !== 'manual' && actual !== null)) throw new Error('Check the name, unit and source of each KPI.')
    return [{ name, unit, source, direction, target, actual, evidence }]
  })
  if (new Set(kpis.map(row => row.name.toLowerCase())).size !== kpis.length) throw new Error('KPI names must be unique.')

  const asset_links = rows(form, 'asset_name').flatMap((row): CampaignAsset[] => {
    const name = text(row, 'asset_name', 150)
    const url = text(row, 'asset_url', 2048)
    if (!name && !url) return []
    if (!name) throw new Error('Enter a name for each asset link.')
    return [{ name, url: httpUrl(url) }]
  })
  return {
    name, starts_on, ends_on, status, owner_id: validId(text(form, 'owner_id')),
    description: text(form, 'description', 10000), objective: text(form, 'objective', 5000),
    campaign_type: text(form, 'campaign_type', 100), audience: text(form, 'audience', 5000),
    key_message: text(form, 'key_message', 5000), brief: text(form, 'brief', 20000),
    landing_page: landing ? httpUrl(landing) : null, channels: list(text(form, 'channels', 2500), /[,\n]/, 30, 80),
    team_ids: selectedIds(form, 'team_ids', 100), utm: Object.fromEntries(utmKeys.map(key => [key, text(form, 'utm_' + key)])),
    planned_budget: numeric(text(form, 'planned_budget'), 'planned budget in whole rupiah', true),
    actual_spending: numeric(text(form, 'actual_spending'), 'actual spending in whole rupiah', true),
    asset_links, kpis,
  }
}
