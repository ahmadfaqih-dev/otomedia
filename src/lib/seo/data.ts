import 'server-only'

import { redirect } from 'next/navigation'
import { cache } from 'react'
import { canManageCampaigns } from '@/lib/campaigns'
import { getWorkspaceSession, requireWorkspaceSession } from '@/lib/supabase/session'
import { param, type Params } from '@/lib/social-plan'
import {
  defaultChecklist, defaultClusters, groupedBy, rankSummary, type ArticleView, type Keyword, type Rank,
} from './model'

export const seoProjects = cache(async () => {
  const session = await requireWorkspaceSession()
  const { data: projects, error } = await session.client.from('workspaces').select('id,name').order('name').order('id')
  if (error) throw new Error('Unable to load projects.')
  return { ...session, projects: projects.flatMap(project => {
    const membership = session.memberships.find(row => row.workspace_id === project.id)
    return membership ? [{ ...project, manager: canManageCampaigns(membership.role_code),
      canEdit: membership.role_code !== 'viewer' }] : []
  }) }
})

export async function seoContext(path: string, requested: string) {
  const session = await seoProjects()
  const { projects } = session
  const project = requested ? projects.find(row => row.id === requested)
    : projects.find(row => row.name === 'OTOMEDIA') ?? projects[0]
  if (!project) {
    if (requested) redirect(path + '?notice=project')
    throw new Error('No accessible SEO project.')
  }
  return { ...session, project, manager: project.manager, canEdit: project.canEdit }
}

type Context = Awaited<ReturnType<typeof seoContext>>

async function pages<T>(run: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { code: string } | null
}>) {
  const rows: T[] = []
  const size = 500
  for (let start = 0; ; start += size) {
    const { data, error } = await run(start, start + size - 1)
    if (error || !data) throw new Error('Unable to read SEO records.')
    rows.push(...data)
    if (data.length < size) return rows
  }
}

export async function readSeo({ client, project }: Pick<Context, 'client' | 'project'>, includeRankings: boolean) {
  const tenant = project.id
  const [keywords, articles, contents, links, publications, ranks, members, settings] = await Promise.all([
    pages((from, to) => client.from('keywords').select('*').eq('workspace_id', tenant).is('deleted_at', null)
      .order('term').order('id').range(from,to)),
    pages((from, to) => client.from('seo_articles').select('*').eq('workspace_id', tenant).is('deleted_at', null)
      .order('updated_at', { ascending: false }).order('id').range(from,to)),
    pages((from, to) => client.from('contents').select('id,workspace_id,kind,title,brief,owner_id,writer_id,reviewer_id,deleted_at')
      .eq('workspace_id', tenant).eq('kind','seo').is('deleted_at', null).order('id').range(from,to)),
    pages((from, to) => client.from('article_keywords').select('workspace_id,article_id,keyword_id,is_primary,deleted_at')
      .eq('workspace_id', tenant).is('deleted_at', null).order('id').range(from,to)),
    pages((from, to) => client.from('content_publications').select('id,content_id,scheduled_at,published_at,published_url,status,contents!inner(kind)')
      .eq('workspace_id', tenant).eq('contents.kind','seo').is('deleted_at', null)
      .in('status',['scheduled','published']).order('scheduled_at',{ ascending:false }).order('id').range(from,to)),
    includeRankings ? pages((from, to) => client.from('keyword_rankings').select('*').eq('workspace_id', tenant)
      .is('deleted_at', null).order('observed_on', { ascending: false }).order('id').range(from,to)) : Promise.resolve([]),
    client.rpc('campaign_owners', { tenant }),
    client.from('seo_settings').select('*').eq('workspace_id', tenant).maybeSingle(),
  ])
  if (members.error || settings.error) throw new Error('Unable to load SEO configuration.')
  const keywordById = new Map(keywords.map(keyword => [keyword.id, keyword]))
  const contentById = new Map(contents.map(content => [content.id, content]))
  const linksByArticle = groupedBy(links, link => link.article_id)
  const publicationsByContent = groupedBy(publications, entry => entry.content_id)
  const articleViews: ArticleView[] = articles.flatMap(article => {
    const content = contentById.get(article.content_id)
    if (!content) return []
    const rows = publicationsByContent.get(article.content_id) ?? []
    return [{
      ...article, content,
      keywords: (linksByArticle.get(article.id) ?? []).flatMap(link => {
        const keyword = keywordById.get(link.keyword_id)
        return keyword ? [{ ...link, term: keyword.term }] : []
      }),
      scheduled: rows.find(row => row.status === 'scheduled'),
      published: rows.filter(row => row.status === 'published')
        .sort((first, second) => (second.published_at ?? '').localeCompare(first.published_at ?? ''))[0],
    }]
  })
  const activeKeywordLinks = articleViews.flatMap(article => article.keywords.map(link => ({
    keywordId: link.keyword_id, article, primary: link.is_primary,
  })))
  return {
    keywords, articles: articleViews, linksByKeyword: groupedBy(activeKeywordLinks, row => row.keywordId),
    history: groupedBy(ranks.filter(rank => keywordById.has(rank.keyword_id)), rank => rank.keyword_id),
    members: members.data, clusters: settings.data?.clusters ?? defaultClusters,
    checklist: settings.data?.checklist ?? defaultChecklist,
  }
}

export type SeoData = Awaited<ReturnType<typeof readSeo>>

export async function seoPage(path: string, params: Params, rankings = false) {
  const session = await getWorkspaceSession()
  if (session.mode === 'demo') return null
  const context = await seoContext(path, param(params,'workspace'))
  return { context, ...(await readSeo(context, rankings)) }
}

export function seoHref(path: string, workspace: string, extra: Record<string, string> = {}) {
  return path + '?' + new URLSearchParams({ workspace, ...extra })
}

export function keywordFilters(params: Params) {
  return {
    q: param(params,'q').trim().slice(0,150),
    cluster: param(params,'cluster').slice(0,150),
    group: param(params,'group').slice(0,150),
    tag: param(params,'tag').slice(0,60),
    intent: param(params,'intent'),
    status: param(params,'status'),
    priority: param(params,'priority'),
    location: param(params,'location').slice(0,150),
    device: param(params,'device'),
    source: param(params,'source') === 'gsc' ? 'gsc' as const : 'manual' as const,
    signal: param(params,'signal'),
  }
}

export function keywordInsights(keyword: Keyword, links: SeoData['linksByKeyword'], history: Map<string, Rank[]>) {
  const related = links.get(keyword.id) ?? []
  const rows = history.get(keyword.id) ?? []
  const manual = rankSummary(keyword, rows, 'manual')
  const gsc = rankSummary(keyword, rows, 'gsc')
  return {
    related, rows, manual, gsc,
    potentialOverlap: related.length > 1 || Math.max(manual.competingUrls,gsc.competingUrls) > 1,
    gap: !related.length || Boolean(keyword.gap_note),
  }
}

export function filteredKeywords(data: SeoData, filters: ReturnType<typeof keywordFilters>) {
  const needle = filters.q.toLocaleLowerCase('id-ID')
  return data.keywords.filter(keyword => (
    (!needle || [keyword.term,keyword.cluster,keyword.keyword_group,...keyword.tags].some(value => value?.toLocaleLowerCase('id-ID').includes(needle))) &&
    (!filters.cluster || keyword.cluster === filters.cluster) &&
    (!filters.group || keyword.keyword_group === filters.group) &&
    (!filters.tag || keyword.tags.includes(filters.tag)) &&
    (!filters.intent || keyword.search_intent === filters.intent) &&
    (!filters.priority || keyword.priority === filters.priority) &&
    (!filters.location || keyword.location === filters.location) &&
    (!filters.device || keyword.device === filters.device) &&
    (!filters.status || (keyword.tracked ? 'tracked' : 'paused') === filters.status)
  )).map(keyword => ({ keyword, ...keywordInsights(keyword, data.linksByKeyword, data.history) }))
    .filter(item => filters.signal === 'gap' ? item.gap : filters.signal === 'overlap' ? item.potentialOverlap : true)
}
