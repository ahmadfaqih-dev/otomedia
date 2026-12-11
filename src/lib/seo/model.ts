export const seoPath = '/content-plan/seo'
export const keywordsPath = '/keywords'

export const seoStages = {
  keyword_research: 'Keyword Research',
  content_brief: 'Content Brief',
  writing: 'Writing',
  editing: 'Editing',
  seo_review: 'SEO Review',
  revision: 'Revision',
  approved: 'Approved',
  scheduled: 'Scheduled',
  published: 'Published',
  monitoring: 'Monitoring',
  content_update: 'Content Update',
} as const
export type SeoStage = keyof typeof seoStages

export const intents = {
  informational: 'Informational', navigational: 'Navigational', commercial: 'Commercial', transactional: 'Transactional',
} as const
export const devices = { all: 'All devices', desktop: 'Desktop', mobile: 'Mobile', tablet: 'Tablet' } as const
export const priorities = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' } as const
export const indexing = { indexed: 'Indexed', not_indexed: 'Not indexed', excluded: 'Excluded' } as const
export const rankSources = { manual: 'Manual rank', gsc: 'Google Search Console average position' } as const
export const keywordStatuses = { tracked: 'Tracked', paused: 'Paused' } as const

export const defaultClusters = [
  'Out-of-Home Advertising', 'Transport Advertising', 'Bus Branding', 'Branding Transjakarta',
  'Branding Transjabo', 'Branding DAMRI', 'Branding Angkot', 'Branding Mobil', 'Branding KRL',
  'Static OOH', 'Digital Out-of-Home Advertising', 'Billboard Advertising',
]
export const defaultChecklist = Object.entries({
  keyword: 'Primary keyword', intent: 'Search intent', headings: 'Heading structure', meta_title: 'Meta title',
  meta_description: 'Meta description', slug: 'URL slug', internal_links: 'Internal links',
  external_refs: 'External references', alt_text: 'Image alt text', featured_image: 'Featured image',
  canonical: 'Canonical', indexability: 'Indexability', schema: 'Schema markup', quality: 'Content quality',
  aeo: 'AEO readiness', geo: 'GEO readiness',
}).map(([id, label]) => ({ id, label }))

export type ChecklistItem = { id: string; label: string }
export type SeoSettings = { workspace_id: string; clusters: string[]; checklist: ChecklistItem[] | null }
export type Keyword = {
  id: string; workspace_id: string; term: string; locale: string; cluster: string | null; tracked: boolean
  search_volume: number | null; difficulty: number | null; search_intent: keyof typeof intents | null
  cpc: number | null; target_url: string | null; keyword_group: string | null; tags: string[]
  priority: keyof typeof priorities; location: string | null; device: keyof typeof devices
  specialist_id: string | null; gap_note: string | null; deleted_at: string | null
}
export type Rank = {
  id: string; workspace_id: string; keyword_id: string; observed_on: string; source: string
  position: number | null; average_position: number | null; impressions: number | null; clicks: number | null
  ranking_url: string | null; location: string | null; device: keyof typeof devices; deleted_at: string | null
}
export type SeoArticle = {
  id: string; content_id: string; workspace_id: string; stage: SeoStage; updated_at: string; slug: string
  outline: string | null; meta_title: string | null; meta_description: string | null; canonical_url: string | null
  search_intent: keyof typeof intents | null; cluster: string | null; pillar_url: string | null
  article_type: string | null; target_word_count: number | null; competitor_refs: string[]; internal_links: string[]
  external_refs: string[]; featured_image: string | null; indexing_status: keyof typeof indexing | null
  checklist_done: string[]; schema_applicable: boolean; deleted_at: string | null
}
export type SeoContent = {
  id: string; workspace_id: string; kind: 'social' | 'seo'; title: string; brief: string
  owner_id: string; writer_id: string | null; reviewer_id: string | null
  deleted_at: string | null
}
export type KeywordLink = {
  workspace_id: string; article_id: string; keyword_id: string; is_primary: boolean; deleted_at: string | null
}
export type WebsitePublication = {
  id: string; content_id: string; scheduled_at: string | null; published_at: string | null
  published_url: string | null; status: 'planned' | 'scheduled' | 'published' | 'cancelled'
}
export type ArticleView = SeoArticle & {
  content: SeoContent
  keywords: (KeywordLink & { term: string })[]
  scheduled: WebsitePublication | undefined
  published: WebsitePublication | undefined
}

export function checklistProgress(items: ChecklistItem[], done: string[], schemaApplicable: boolean) {
  const checked = new Set(done)
  const applicable = items.filter(item => item.id !== 'schema' || schemaApplicable)
  const completed = applicable.filter(item => checked.has(item.id)).length
  return { completed, total: applicable.length, percentage: applicable.length ? Math.round(100 * completed / applicable.length) : null }
}

export function canEditArticle(article: ArticleView, actor: string, canEdit: boolean, manager: boolean) {
  const { content, stage } = article
  if (manager) return true
  if (!canEdit) return false
  if (stage === 'seo_review') return actor === content.reviewer_id
  return [content.owner_id, content.writer_id].includes(actor) &&
    ['keyword_research','content_brief','writing','editing','revision','content_update'].includes(stage)
}

export function nextSeoStages(stage: SeoStage, manager: boolean, reviewer: boolean): SeoStage[] {
  switch (stage) {
    case 'keyword_research': return ['content_brief']
    case 'content_brief': return ['writing']
    case 'writing': return ['editing']
    case 'editing':
    case 'revision': return ['seo_review']
    case 'seo_review': return manager ? ['revision','approved'] : reviewer ? ['revision'] : []
    case 'approved': return manager ? ['scheduled'] : []
    case 'scheduled': return manager ? ['published'] : []
    case 'published': return manager ? ['monitoring'] : []
    case 'monitoring': return manager ? ['content_update'] : []
    case 'content_update': return ['writing']
  }
}

export function position(rank: Rank | undefined) {
  return rank?.source === 'gsc' ? rank.average_position : rank?.position ?? null
}

export function ctr(rank: Rank | undefined) {
  return rank?.source === 'gsc' && rank.impressions && rank.clicks !== null ? 100 * rank.clicks / rank.impressions : null
}

export function rankSummary(keyword: Keyword, history: Rank[], source: keyof typeof rankSources) {
  const scope = history.filter(row => row.source === source && row.location === keyword.location && row.device === keyword.device)
  const latest = scope[0]
  const previous = latest && scope.find(row => row.observed_on < latest.observed_on && row.ranking_url === latest.ranking_url)
  const currentPosition = position(latest)
  const previousPosition = position(previous)
  return {
    latest, current: currentPosition, previous: previousPosition,
    change: currentPosition !== null && previousPosition !== null ? previousPosition - currentPosition : null,
    competingUrls: latest ? new Set(scope.filter(row => row.observed_on === latest.observed_on)
      .map(row => row.ranking_url).filter(Boolean)).size : 0,
  }
}

export function groupedBy<T, K>(rows: T[], getKey: (row: T) => K) {
  const result = new Map<K, T[]>()
  for (const row of rows) {
    const key = getKey(row)
    const bucket = result.get(key)
    if (bucket) bucket.push(row)
    else result.set(key, [row])
  }
  return result
}
