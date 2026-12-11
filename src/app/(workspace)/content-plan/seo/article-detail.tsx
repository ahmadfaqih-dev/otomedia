import type { ReactNode } from 'react'
import { Empty, Panel } from '@/components/ui'
import { LinkValue } from '@/components/seo/ui'
import type { SeoData } from '@/lib/seo/data'
import { checklistProgress, indexing, intents, type ArticleView } from '@/lib/seo/model'
import { localTime } from '@/lib/social-plan'

function ArticleTime({ value }: { value?: string | null }) {
  return value ? <time dateTime={value}>{localTime(value).replace('T', ' ')} WIB</time> : <>—</>
}

export function ArticleDetail({ article, project, members, checklist }: {
  article: ArticleView; project: string; members: SeoData['members']; checklist: SeoData['checklist']
}) {
  const { content, scheduled, published } = article
  const memberName = (id: string | null) => id ? members.find(member => member.id === id)?.label ?? 'Unavailable' : 'Unassigned'
  const metadata: [string, ReactNode][] = [
    ['Project', project],
    ['URL slug', article.slug],
    ['Primary keyword', article.keywords.find(keyword => keyword.is_primary)?.term],
    ['Secondary keywords', article.keywords.filter(keyword => !keyword.is_primary).map(keyword => keyword.term).join(', ')],
    ['Topic cluster', article.cluster],
    ['Search intent', article.search_intent ? intents[article.search_intent] : 'Unspecified'],
    ['Assigned writer', memberName(content.writer_id)],
    ['SEO reviewer', memberName(content.reviewer_id)],
    ['Last updated', <ArticleTime value={article.updated_at}/>],
  ]
  const copy = [
    ['Content brief', content.brief], ['Article outline', article.outline],
    ['Meta title', article.meta_title], ['Meta description', article.meta_description],
    ['Article type', article.article_type], ['Target word count', article.target_word_count],
  ].filter(([, value]) => value)
  const singleLinks = [
    ['Pillar page', article.pillar_url], ['Canonical URL', article.canonical_url], ['Featured image', article.featured_image],
  ].filter(([, url]) => url)
  const linkGroups = ([
    ['References', article.competitor_refs], ['Internal link recommendations', article.internal_links],
    ['External references', article.external_refs],
  ] satisfies [string, string[]][]).filter(([, urls]) => urls.length)
  const progress = checklistProgress(checklist, article.checklist_done, article.schema_applicable)

  return <div className="seo-detail">
    <dl className="social-fields social-metadata">
      {metadata.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}
    </dl>
    {(copy.length > 0 || singleLinks.length > 0 || linkGroups.length > 0) && <dl className="social-copy">
      {copy.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      {singleLinks.map(([label, url]) => <div key={label}><dt>{label}</dt><dd><LinkValue value={url}/></dd></div>)}
      {linkGroups.map(([label, urls]) => <div key={label}><dt>{label}</dt><dd><ul className="seo-detail-links">
        {urls.map(url => <li key={url}><LinkValue value={url}/></li>)}
      </ul></dd></div>)}
    </dl>}
    <Panel title="Website publication">
      <dl className="social-fields">
        <div><dt>Indexing status</dt><dd>{article.indexing_status ? indexing[article.indexing_status] : 'Unverified'}</dd></div>
        {scheduled && <div><dt>Scheduled publish date</dt><dd><ArticleTime value={scheduled.scheduled_at}/></dd></div>}
        {published && <>
          <div><dt>Actual publish date</dt><dd><ArticleTime value={published.published_at}/></dd></div>
          <div><dt>Published URL</dt><dd><LinkValue value={published.published_url}/></dd></div>
        </>}
      </dl>
      {!scheduled && !published && <Empty message="No website publication recorded."/>}
    </Panel>
    <details className="social-details">
      <summary>SEO checklist · {progress.completed} of {progress.total} complete</summary>
      <ul className="seo-detail-links">
        {checklist.filter(item => item.id !== 'schema' || article.schema_applicable).map(item =>
          <li key={item.id}>{item.label} · {article.checklist_done.includes(item.id) ? 'Complete' : 'Pending'}</li>)}
      </ul>
    </details>
  </div>
}
