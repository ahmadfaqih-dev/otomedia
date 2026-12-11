import { taskFromRecord } from '@/lib/tasks/model'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Empty, Panel } from '@/components/ui'
import { SeoChecklist, SeoForm } from '@/components/seo/form'
import {
  DataTable, DemoSeo, MemberSelect, NumberInput, Pagination, ProjectFilter, SelectField, SelectionList,
  SeoNotice, TextArea, TextInput, ValueOptions, pageOf,
} from '@/components/seo/ui'
import { readSeo, seoHref, seoProjects, type SeoData } from '@/lib/seo/data'
import {
  canEditArticle, checklistProgress, indexing, intents, keywordsPath, nextSeoStages, seoPath, seoStages,
  type ArticleView,
} from '@/lib/seo/model'
import { allProjects, localTime, param, uuid, type Params } from '@/lib/social-plan'
import { getWorkspaceSession } from '@/lib/supabase/session'
import { ArticleDetail } from './article-detail'

export const metadata = { title:'SEO Content Plan' }

function ArticleFields({ article, data, manage, actor }: {
  article?:ArticleView; data:SeoData; manage:boolean; actor:string
}) {
  const stage = article?.stage ?? 'keyword_research'
  const options = [stage,...nextSeoStages(stage, manage, article?.content.reviewer_id === actor)]
  const content = article?.content
  const labels = article ? Object.fromEntries(options.map(step => [step, seoStages[step]])) : {
    content_brief:'Content brief', keyword_research:'Idea', published:'Publish',
  }
  const publication = article?.scheduled ?? (stage === 'approved' || stage === 'scheduled' ? undefined : article?.published)
  return <fieldset className={article ? 'seo-fieldset' : 'seo-fieldset seo-new-article'}>
    <legend>Article details</legend>
    {article && <input type="hidden" name="version" value={article.updated_at}/>}
    <div className="social-fields">
      <div className={article ? 'seo-existing-identifiers' : 'seo-article-identifiers'}>
        <TextInput label="Article title" name="title" value={content?.title} required/>
        <TextInput label="URL slug" name="slug" value={article?.slug} required/>
      </div>
      <SelectField label="Article status" name="stage" value={stage} options={labels}
        disabledOption={!article && !manage ? 'published' : undefined}/>
      <label>Primary keyword<select name="primary_id" defaultValue={article?.keywords.find(link => link.is_primary)?.keyword_id ?? ''}>
        <option value="">Select a keyword</option>
        {data.keywords.map(keyword => <option key={keyword.id} value={keyword.id}>{keyword.term} · {keyword.locale}</option>)}
      </select></label>
      <SelectField label="Search intent" name="search_intent" value={article?.search_intent} options={intents} blank="Unspecified"/>
      <TextInput label="Topic cluster" name="cluster" value={article?.cluster} max={150} list="article-clusters"/>
      <datalist id="article-clusters"><ValueOptions values={data.clusters}/></datalist>
      {article && <>
        <TextInput label="Pillar page URL" name="pillar_url" value={article.pillar_url} type="url" max={2048}/>
        <TextInput label="Article type" name="article_type" value={article.article_type} max={150}/>
        <NumberInput label="Target word count" name="target_word_count" value={article.target_word_count} min={1} max={100000}/>
      </>}
      {manage ? <>
        <MemberSelect members={data.members} label="Assigned writer" name="writer_id" value={content?.writer_id}/>
        {article && <MemberSelect members={data.members} label="SEO reviewer" name="reviewer_id" value={content?.reviewer_id}/>}
      </> : <>
        <p>Assigned writer · {data.members.find(member => member.id === content?.writer_id)?.label ?? 'Unassigned'}</p>
        {article && <p>SEO reviewer · {data.members.find(member => member.id === content?.reviewer_id)?.label ?? 'Unassigned'}</p>}
      </>}
      <SelectField label="Indexing status" name="indexing_status" value={article?.indexing_status} options={indexing} blank="Unverified"/>
      {article && <p>Last updated · <time dateTime={article.updated_at}>{localTime(article.updated_at).replace('T',' ')} WIB</time></p>}
    </div>
    <SelectionList label="Secondary keywords" name="secondary_ids"
      options={data.keywords.map(keyword => ({ id:keyword.id,label:keyword.term + ' · ' + keyword.locale }))}
      selected={article?.keywords.filter(link => !link.is_primary).map(link => link.keyword_id) ?? []}/>
    <TextArea label="Content brief" name="brief" value={content?.brief}/>
    <TextArea label="Article outline" name="outline" value={article?.outline}/>
    <div className="social-fields">
      <TextArea label="References (One URL per line)" name="competitor_refs" value={article?.competitor_refs.join('\n')} max={103000}/>
      {article && <>
        <TextArea label="Internal link recommendations (one URL per line)" name="internal_links" value={article.internal_links.join('\n')} max={103000}/>
        <TextArea label="External references (one URL per line)" name="external_refs" value={article.external_refs.join('\n')} max={103000}/>
      </>}
      <TextInput label="Meta title" name="meta_title" value={article?.meta_title}/>
      <TextArea label="Meta description" name="meta_description" value={article?.meta_description} max={500} rows={2}/>
      {article && <>
        <TextInput label="Canonical URL" name="canonical_url" value={article.canonical_url} type="url" max={2048}/>
        <TextInput label="Featured image link" name="featured_image" value={article.featured_image} type="url" max={2048}/>
      </>}
    </div>
    <fieldset className="seo-fieldset" disabled={!manage || Boolean(article && !['approved','scheduled','published'].includes(stage))}>
      <legend>Website publication</legend>
      {!article && manage && <p>For Publish, enter when the article went live in WIB and its published URL.</p>}
      <div className="social-fields">
        {article && <TextInput label="Scheduled publish date (WIB)" name="scheduled_at" type="datetime-local" value={localTime(publication?.scheduled_at ?? null)}/>}
        <TextInput label="Actual publish date (WIB)" name="published_at" type="datetime-local" value={localTime(publication?.published_at ?? null)}/>
        <TextInput label="Published URL" name="published_url" value={publication?.published_url} type="url" max={2048}/>
      </div>
    </fieldset>
    <SeoChecklist key={article?.updated_at ?? 'new'} items={data.checklist} checked={article?.checklist_done ?? []}
      schemaApplicable={article?.schema_applicable ?? false}/>
  </fieldset>
}

export default async function SeoPage({ searchParams }: { searchParams:Promise<Params> }) {
  const params = await searchParams
  const session = await getWorkspaceSession()
  if (session.mode === 'demo') return <DemoSeo title="SEO Content Plan"/>
  const { client, user, projects } = await seoProjects()
  const selection = param(params,'workspace') || allProjects
  const project = projects.find(row => row.id === selection)
  if (!project && selection !== allProjects) redirect(seoPath + '?notice=project')
  const href = (extra: Record<string,string> = {}) => seoHref(seoPath,selection,extra)
  const edit = param(params,'edit')
  const settings = param(params,'view') === 'settings'
  const creationProjects = projects.filter(row => row.canEdit)
  const chooseProject = !project && edit === 'new'
  const data = project && (edit || settings) ? await readSeo({ client,project },false) : undefined
  const article = uuid.test(edit) ? data?.articles.find(row => row.id === edit) : undefined
  const editable = project && (article ? canEditArticle(article,user.id,project.canEdit,project.manager)
    : edit === 'new' && project.canEdit)
  const fromAll = param(params,'from') === allProjects
  const back = seoHref(seoPath,fromAll ? allProjects : selection)
  const editing = editable && (edit === 'new' || param(params,'mode') === 'edit')
  const detailParams: Record<string,string> = { edit }
  if (fromAll) detailParams.from = allProjects

  const q = param(params,'q').trim().slice(0,150)
  const stage = param(params,'stage')
  const cluster = param(params,'cluster')
  const projectLists = edit || settings ? [] : await Promise.all((project ? [project] : projects).map(async item => {
    const seo = await readSeo({ client,project:item },false)
    const members = new Map(seo.members.map(member => [member.id,member.label]))
    return {
      clusters: seo.clusters,
      rows: seo.articles.map(article => ({
        article, project:item, writer:members.get(article.content.writer_id ?? ''),
        completion:checklistProgress(seo.checklist,article.checklist_done,article.schema_applicable),
      })),
    }
  }))
  const articles = projectLists.flatMap(list => list.rows)
  const needle = q.toLowerCase()
  const filtered = articles.filter(({ article }) => (
    (!needle || [article.content.title,...article.keywords.map(link => link.term)].some(value => value.toLowerCase().includes(needle))) &&
    (!stage || article.stage === stage) && (!cluster || article.cluster === cluster)
  )).sort((left,right) => right.article.updated_at.localeCompare(left.article.updated_at) || left.article.id.localeCompare(right.article.id))
  const page = pageOf(filtered,params)

  return <div className="page">
    <div className="page-heading"><div><h1>SEO Content Plan</h1><p>Plan articles, review SEO and record website publications.</p></div>
      <ProjectFilter path={seoPath} project={{ id:selection }} projects={projects} includeAll/>
    </div>
    <div className="social-section">
      <div className="social-controls">
        {(edit || settings) && <Link className="button" href={back}>Back to articles</Link>}
        {!edit && !settings && (project ? project.canEdit : creationProjects.length > 0) && <Link className="button social-button-primary" href={href({ edit:'new' })}>New article</Link>}
        <Link className="button" href={project ? seoHref(keywordsPath,project.id) : keywordsPath}>Keywords</Link>
        {article && project?.manager && <Link className="button" href={taskFromRecord(article.workspace_id,'seo',article.id)}>Create task</Link>}
        {article?.stage==='seo_review' && <Link className="button" href={'/approvals?'+new URLSearchParams({ workspace:article.workspace_id,item:article.content_id })}>Approval Center</Link>}
        {!settings && project?.manager && <Link className="button" href={href({ view:'settings' })}>SEO settings</Link>}
      </div>
      <SeoNotice params={params}/>
      {chooseProject ? <Panel title="Choose a project">
        {creationProjects.length ? <form className="auth-form social-project" action={seoPath}>
          <input type="hidden" name="edit" value="new"/>
          <input type="hidden" name="from" value={allProjects}/>
          <label>Project<select name="workspace" defaultValue={creationProjects.length === 1 ? creationProjects[0].id : ''} required>
            <option value="">Select a project</option>
            {creationProjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <button className="button social-button-primary">Continue</button>
        </form> : <Empty message="You do not have permission to create articles in these projects."/>}
      </Panel> : settings ? <Panel title="SEO settings" description="Configure topic clusters and the checklist for this project.">
        {project?.manager && data ? <SeoForm key={project.id} operation="settings" workspace={project.id} label="Save settings">
          <TextArea label="Topic clusters (one per line)" name="clusters" value={data.clusters.join('\n')} max={15100} rows={12}/>
          <TextArea label="Checklist (key | Label, one per line)" name="checklist"
            value={data.checklist.map(item => item.id + ' | ' + item.label).join('\n')} max={25100} rows={16}/>
          <p>Keep an item’s key to preserve its completion history. The schema key applies only when selected on the article.</p>
        </SeoForm> : <Empty message="Settings are available to project managers."/>}
      </Panel> : edit ? <Panel title={article?.content.title ?? (edit === 'new' ? 'New article' : 'Article unavailable')}
        description={article ? seoStages[article.stage] : undefined}
        action={editing ? <Link className="button" href={article ? href(detailParams) : back}>Cancel</Link>
          : article && editable ? <Link className="button" href={href({ ...detailParams, mode:'edit' })}>Edit</Link> : undefined}>
        {editing && project && data ? <>
          <SeoForm key={article?.updated_at ?? project.id} operation="article" workspace={project.id}
            id={article?.id} label="Save article" fromAllProjects={fromAll}>
            <ArticleFields article={article} data={data} manage={project.manager} actor={user.id}/>
          </SeoForm>
          {article && project.manager && <div className="seo-article-actions">
            <SeoForm operation="archive_article" workspace={project.id} id={article.id}
              label="Archive article" confirm="Archive this article?"/>
          </div>}
        </> : article && project && data ? <ArticleDetail article={article} project={project.name}
          members={data.members} checklist={data.checklist}/> : <Empty message="This article is unavailable."/>}
      </Panel> : <Panel title="Articles">
        <form className="auth-form social-project seo-article-filters" action={seoPath}>
          <input type="hidden" name="workspace" value={selection}/>
          <TextInput label="Search" name="q" value={q} max={150} type="search"/>
          <SelectField label="Article status" name="stage" value={stage} options={seoStages} blank="All statuses"/>
          <label>Topic cluster<select name="cluster" defaultValue={cluster}><option value="">All clusters</option>
            <ValueOptions values={[...projectLists.flatMap(list => list.clusters),...articles.map(row => row.article.cluster ?? '')]}/></select></label>
          <button className="button">Apply filters</button>
          <Link className="text-link" href={href()}>Clear</Link>
        </form>
        {page.rows.length ? <DataTable label="SEO articles" headers={['Article',...(!project ? ['Project'] : []),'Primary keyword','Cluster','Writer','Status','Checklist']}>
          {page.rows.map(({ article:row, project:item, writer, completion }) => <tr key={row.id}>
              <th scope="row"><Link className="text-link" href={seoHref(seoPath,item.id,project ? { edit:row.id } : { edit:row.id,from:allProjects })}>{row.content.title}</Link></th>
              {!project && <td>{item.name}</td>}
              <td>{row.keywords.find(link => link.is_primary)?.term ?? '—'}</td><td>{row.cluster ?? '—'}</td>
              <td>{writer ?? '—'}</td>
              <td>{seoStages[row.stage]}</td><td>{completion.completed}/{completion.total}</td>
            </tr>)}
        </DataTable> : <Empty message="No articles match these filters."/>}
        <Pagination path={seoPath} tenant={selection} filters={{ q,stage,cluster }} count={filtered.length} page={page.page} total={page.total}/>
      </Panel>}
    </div>
  </div>
}
