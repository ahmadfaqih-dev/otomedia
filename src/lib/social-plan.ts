export const stages = {
  idea: 'Idea', planned: 'Planned',
  production: 'Production', review: 'Review', revision: 'Revision', approved: 'Approved',
  scheduled: 'Scheduled', published: 'Published', evaluated: 'Evaluated',
} as const

export type Stage = keyof typeof stages
export const socialBoardStages: readonly Stage[] = ['idea','planned','production','review','scheduled','published']
export const priorities = ['low','normal','high','urgent'] as const
export const detailFields = {
  format: 'Content format', hook: 'Hook', caption: 'Caption', cta: 'CTA', hashtags: 'Hashtags',
  reference: 'Reference URL', assets: 'Asset links (one URL per line)', notes: 'Notes',
} as const

export const assignments = { designer: 'Designer', editor: 'Editor' } as const
export const contentFormats = ['Carousel', 'Feed', 'Reels', 'Video'] as const
export const legacyDetailKeys = ['funnel', 'objective', 'audience', 'copywriting'] as const
export type Publication = {
  id: string; platform_id: string; caption: string; scheduled_at: string | null; published_at: string | null
  published_url: string | null; status: 'planned' | 'scheduled' | 'published' | 'cancelled'; updated_at: string
}
export type Content = {
  workspace_id: string
  id: string; title: string; brief: string; social_stage: Stage; priority: typeof priorities[number]
  pillar_id: string | null; campaign_id: string | null; production_deadline: string | null; updated_at: string
  owner_id: string; writer_id: string | null; designer_id: string | null; editor_id: string | null; reviewer_id: string | null
  social_details: Partial<Record<keyof typeof detailFields | typeof legacyDetailKeys[number],string>>
  publications: Publication[]; comments: { body: string; created_at: string; author: string }[]
  history: { action: string; occurred_at: string; author: string }[]
}
export type Option = { id: string; label: string }
export type SocialResult = { items: Content[]; count: number; platforms: Option[]; pillars: Option[]; campaigns: Option[]; members: Option[] }
export type Params = Record<string,string | string[] | undefined>

export const socialPath = '/content-plan/social-media'
export const allProjects = 'all'
const platformLabels: Record<string,string> = {instagram:'IG',facebook:'FB',linkedin:'LI',tiktok:'TT',youtube:'YT'}
export function shortPlatform(label: string) {
  const key=label.toLowerCase()
  return Object.hasOwn(platformLabels,key) ? platformLabels[key] : label
}
export const pageSize = 20
export const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
export function param(params: Params, key: string) {
  return typeof params[key] === 'string' ? params[key] : ''
}
export function socialFilters(params: Params) {
  return {
    q: param(params,'q').trim().slice(0,150),
    stage: socialBoardStages.some(stage=>stage===param(params,'stage')) ? param(params,'stage') : '',
    sort: ['title','deadline'].includes(param(params,'sort')) ? param(params,'sort') : 'recent',
    campaign: uuid.test(param(params,'campaign')) ? param(params,'campaign') : '',
    platform: uuid.test(param(params,'platform')) ? param(params,'platform') : '',
    page: Math.min(100000,Math.max(1,Number.parseInt(param(params,'page'),10) || 1)),
    size: pageSize,
  }
}
export function localTime(value: string | null) {
  return value ? new Date(Date.parse(value) + 7 * 3600000).toISOString().slice(0,16) : ''
}
export function localTimestamp(value: string) {
  if (!value) return ''
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value + '+07:00')) || localTime(value + '+07:00') !== value) throw new Error('Enter a valid WIB date and time.')
  return value + ':00+07:00'
}
export function nextStages(item: Content, manager: boolean, actor: string): Stage[] {
  const next: Partial<Record<Stage,Stage>> = {
    idea:'planned',planned:'production',production:'review',revision:'review',
  }
  const following = next[item.social_stage]
  if (following) return [following]
  if (!manager) return []
  if (item.social_stage==='review') {
    return !item.reviewer_id || item.reviewer_id===actor ? ['revision'] : []
  }
  if (item.social_stage==='scheduled') return ['published']
  return []
}

export function socialContentPermissions(item: Content, canEdit: boolean, manager: boolean, actor: string) {
  const contributor = canEdit && (manager || [item.owner_id,item.writer_id,item.designer_id,item.editor_id].includes(actor))
  return {
    contributor,
    editable: contributor && (manager || ['idea','planned','production','revision'].includes(item.social_stage)),
    canArchive: contributor && (manager || (actor===item.owner_id && ['idea','planned'].includes(item.social_stage))),
  }
}

export function socialPublishDate(item: Pick<Content,'publications'>) {
  const scheduled = item.publications
    .filter(publication => publication.status === 'scheduled' || publication.status === 'published')
    .map(publication => localTime(publication.scheduled_at).slice(0,10))
    .filter(Boolean)
    .sort()[0]
  return scheduled ?? null
}
