import { localTimestamp, uuid } from '../social-plan.ts'
import { devices, indexing, intents, priorities, seoStages } from './model.ts'

type Fields = Pick<FormData, 'get'>
type Options = Readonly<Record<string, string>>

export function text(fields: Fields, name: string, max = 200) {
  const value = fields.get(name)
  if (value !== null && typeof value !== 'string') throw new Error('Invalid ' + name + '.')
  const clean = (value ?? '').trim()
  if (clean.length > max) throw new Error(name + ' exceeds ' + max + ' characters.')
  return clean
}

function required(value: string, name: string) {
  if (!value) throw new Error('Enter ' + name + '.')
  return value
}

export function choice<T extends Options>(fields: Fields, name: string, options: T, fallback = '') {
  const value = text(fields, name) || fallback
  if (value && !Object.hasOwn(options, value)) throw new Error('Invalid ' + name + '.')
  return (value || null) as (keyof T & string) | null
}

function number(fields: Fields, name: string, min: number, max: number, integer = false) {
  const value = text(fields, name)
  if (!value) return null
  if (!(integer ? /^\d+$/ : /^\d+(\.\d+)?$/).test(value)) throw new Error('Enter a valid ' + name + '.')
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) throw new Error(name + ' must be between ' + min + ' and ' + max + '.')
  return parsed
}

export function validId(value: string) {
  if (!uuid.test(value)) throw new Error('Select a valid record.')
  return value
}

function optionalId(fields: Fields, name: string) {
  const value = text(fields, name)
  return value ? validId(value) : null
}

export function date(fields: Fields, name: string) {
  const value = text(fields, name)
  if (!value) return null
  const parsed = new Date(value + 'T00:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000') ||
    !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new Error('Invalid ' + name + '.')
  return value
}

export function httpUrl(value: string) {
  try {
    const url = new URL(value)
    if (value.length <= 2048 && /^https?:\/\//.test(value) && !/\s/.test(value) &&
      url.hostname && !url.username && !url.password) return value
  } catch { /* Show the same error for invalid and unsupported URLs. */ }
  throw new Error('Enter a valid HTTP or HTTPS URL.')
}

function optionalUrl(fields: Fields, name: string) {
  const value = text(fields, name, 2048)
  return value ? httpUrl(value) : null
}

export function list(value: string, separator: RegExp, max: number, length: number) {
  const items = [...new Set(value.split(separator).map(item => item.trim()).filter(Boolean))]
  if (items.length > max || items.some(item => item.length > length)) throw new Error('A list exceeds its size limit.')
  return items
}

function urls(fields: Fields, name: string) {
  return list(text(fields, name, 103000), /\r?\n/, 50, 2048).map(httpUrl)
}

export function selectedIds(form: FormData, name: string, max: number) {
  const values = [...new Set(form.getAll(name))]
  if (values.length > max) throw new Error('Too many selections.')
  return values.map(value => validId(typeof value === 'string' ? value : ''))
}

export function keywordInput(fields: Fields) {
  const locale = text(fields, 'locale') || 'id-ID'
  const status = text(fields, 'status') || 'tracked'
  if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(locale)) throw new Error('Use a locale such as id-ID.')
  if (status !== 'tracked' && status !== 'paused') throw new Error('Invalid keyword status.')
  return {
    term: required(text(fields, 'term'), 'a keyword'), locale, tracked: status === 'tracked',
    cluster: text(fields, 'cluster', 150) || null,
    search_volume: number(fields, 'search_volume', 0, 2147483647, true),
    difficulty: number(fields, 'difficulty', 0, 100), search_intent: choice(fields, 'search_intent', intents),
    cpc: number(fields, 'cpc', 0, 100000000000), target_url: optionalUrl(fields, 'target_url'),
    keyword_group: text(fields, 'keyword_group', 150) || null,
    tags: list(text(fields, 'tags', 2000), /[;\n]/, 30, 60),
    priority: choice(fields, 'priority', priorities, 'normal'), location: text(fields, 'location', 150) || null,
    device: choice(fields, 'device', devices, 'all'), specialist_id: optionalId(fields, 'specialist_id'),
    gap_note: text(fields, 'gap_note', 5000) || null,
  }
}

export function rankInput(fields: Fields) {
  const source = text(fields, 'source')
  if (source !== 'manual' && source !== 'gsc') throw new Error('Select a ranking source.')
  const observed_on = required(date(fields, 'observed_on') ?? '', 'a checked date')
  const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
  if (observed_on > today) throw new Error('Checked date cannot be in the future.')
  const position = number(fields, 'position', 1, 2147483647, true)
  const average_position = number(fields, 'average_position', 1, 1000000)
  const impressions = number(fields, 'impressions', 0, Number.MAX_SAFE_INTEGER, true)
  const clicks = number(fields, 'clicks', 0, Number.MAX_SAFE_INTEGER, true)
  if (source === 'manual' && (position === null || [average_position, impressions, clicks].some(value => value !== null))) {
    throw new Error('Manual observations require an integer rank and use no Search Console metrics.')
  }
  if (source === 'gsc' && (position !== null || [average_position, impressions, clicks].every(value => value === null))) {
    throw new Error('Search Console observations require average position or traffic metrics.')
  }
  if (clicks !== null && (impressions === null || clicks > impressions)) throw new Error('Clicks require impressions and cannot exceed them.')
  return {
    source, observed_on, position, average_position, impressions, clicks,
    ranking_url: optionalUrl(fields, 'ranking_url'), location: text(fields, 'location', 150) || null,
    device: choice(fields, 'device', devices, 'all'),
  }
}

export function articleInput(form: FormData) {
  const slug = text(form, 'slug')
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error('Use a lowercase URL slug with hyphens.')
  const primary_id = optionalId(form, 'primary_id')
  const secondary_ids = selectedIds(form, 'secondary_ids', 200).filter(id => id !== primary_id)
  const version = text(form, 'version')
  if (version && !Number.isFinite(Date.parse(version))) throw new Error('Invalid article version.')
  const stage = choice(form, 'stage', seoStages, 'keyword_research')
  const published_at = stage === 'published' ? localTimestamp(text(form, 'published_at')) || null : null
  if (published_at && Date.parse(published_at) > Date.now()) {
    throw new Error('Publish requires the time the article went live. Enter the current time or an earlier time in WIB.')
  }
  return {
    title: required(text(form, 'title'), 'an article title'), slug, version: version || null,
    stage, primary_id, secondary_ids,
    writer_id: optionalId(form, 'writer_id'), reviewer_id: optionalId(form, 'reviewer_id'),
    search_intent: choice(form, 'search_intent', intents), cluster: text(form, 'cluster', 150) || null,
    article_type: text(form, 'article_type', 150) || null, pillar_url: optionalUrl(form, 'pillar_url'),
    target_word_count: number(form, 'target_word_count', 1, 100000, true),
    brief: text(form, 'brief', 30000), outline: text(form, 'outline', 30000) || null,
    competitor_refs: urls(form, 'competitor_refs'), internal_links: urls(form, 'internal_links'),
    external_refs: urls(form, 'external_refs'), meta_title: text(form, 'meta_title') || null,
    meta_description: text(form, 'meta_description', 500) || null, canonical_url: optionalUrl(form, 'canonical_url'),
    featured_image: optionalUrl(form, 'featured_image'),
    scheduled_at: localTimestamp(text(form, 'scheduled_at')) || null, published_at,
    published_url: stage === 'published' ? optionalUrl(form, 'published_url') : null,
    indexing_status: choice(form, 'indexing_status', indexing),
    schema_applicable: form.has('schema_applicable'),
    checklist_done: list(form.getAll('checklist_done').map(value => {
      if (typeof value !== 'string' || !/^[a-z0-9_-]{1,100}$/.test(value)) throw new Error('Invalid checklist item.')
      return value
    }).join('\n'), /\n/, 100, 100),
  }
}

export function settingsInput(form: FormData) {
  const clusters = list(text(form, 'clusters', 15100), /\r?\n/, 100, 150)
  const checklist = list(text(form, 'checklist', 25100), /\r?\n/, 100, 251).map(line => {
    const separator = line.indexOf('|')
    const id = line.slice(0, separator).trim()
    const label = line.slice(separator + 1).trim()
    if (separator < 1 || !/^[a-z0-9_-]{1,100}$/.test(id) || !label || label.length > 150) {
      throw new Error('Use one checklist item per line in the format key | Label.')
    }
    return { id, label }
  })
  if (new Set(checklist.map(item => item.id)).size !== checklist.length) throw new Error('Checklist keys must be unique.')
  return { clusters, checklist }
}
