import Link from 'next/link'
import { Empty, Panel } from '@/components/ui'
import { SeoForm } from '@/components/seo/form'
import {
  DataTable, DemoSeo, LinkValue, MemberSelect, NumberInput, Pagination, ProjectFilter, SelectField,
  SelectionList, SeoNotice, TextArea, TextInput, ValueOptions, metric, pageOf,
} from '@/components/seo/ui'
import { filteredKeywords, keywordFilters, keywordInsights, seoHref, seoPage, type SeoData } from '@/lib/seo/data'
import {
  ctr, devices, intents, keywordsPath, keywordStatuses, position, priorities, rankSources, seoPath, seoStages,
  type Keyword, type Rank,
} from '@/lib/seo/model'
import { param, uuid, type Params } from '@/lib/social-plan'

export const metadata = { title:'Keywords' }

function KeywordFields({ keyword, data }: { keyword?:Keyword; data:SeoData }) {
  return <>
    <div className="social-fields">
      <TextInput label="Keyword" name="term" value={keyword?.term} required/>
      <TextInput label="Locale" name="locale" value={keyword?.locale ?? 'id-ID'} max={7} required/>
      <TextInput label="Topic cluster" name="cluster" value={keyword?.cluster} list="keyword-clusters" max={150}/>
      <datalist id="keyword-clusters"><ValueOptions values={data.clusters}/></datalist>
      <TextInput label="Keyword group" name="keyword_group" value={keyword?.keyword_group} max={150}/>
      <NumberInput label="Search volume" name="search_volume" value={keyword?.search_volume} max={2147483647}/>
      <NumberInput label="Keyword difficulty (0–100)" name="difficulty" value={keyword?.difficulty} max={100} step="any"/>
      <SelectField label="Search intent" name="search_intent" value={keyword?.search_intent} options={intents} blank="Unspecified"/>
      <SelectField label="Priority" name="priority" value={keyword?.priority ?? 'normal'} options={priorities}/>
      <SelectField label="Device" name="device" value={keyword?.device ?? 'all'} options={devices}/>
      <SelectField label="Status" name="status" value={keyword?.tracked === false ? 'paused' : 'tracked'} options={keywordStatuses}/>
      <MemberSelect members={data.members} name="specialist_id" label="Assigned specialist" value={keyword?.specialist_id}/>
    </div>
    <TextArea label="Content gap notes" name="gap_note" value={keyword?.gap_note} max={5000}/>
  </>
}

function RankMetrics({ label, summary }: { label:string; summary:ReturnType<typeof keywordInsights>['manual'] }) {
  const row = summary.latest
  return <div className="card social-tile">
    <h3>{label}</h3>
    <dl className="social-fields social-metadata">
      <div><dt>Current position</dt><dd>{metric(summary.current)}</dd></div>
      <div><dt>Previous position</dt><dd>{metric(summary.previous)}</dd></div>
      <div><dt>Position change</dt><dd>{summary.change !== null && summary.change > 0 ? '+' : ''}{metric(summary.change)}</dd></div>
      <div><dt>Last checked</dt><dd>{row?.observed_on ?? '—'}</dd></div>
      <div><dt>Impressions</dt><dd>{metric(row?.impressions)}</dd></div>
      <div><dt>Clicks</dt><dd>{metric(row?.clicks)}</dd></div>
      <div><dt>CTR</dt><dd>{metric(ctr(row),'%')}</dd></div>
      <div><dt>Ranking URL</dt><dd><LinkValue value={row?.ranking_url}/></dd></div>
    </dl>
  </div>
}

function RankHistory({ rows }: { rows:Rank[] }) {
  if (!rows.length) return <Empty message="No ranking observations recorded."/>
  return <DataTable label="Ranking history" headers={['Checked (WIB)','Data source','Position','Impressions','Clicks','CTR','Ranking URL','Device']}>
    {rows.map(row => <tr key={row.id}>
      <th scope="row">{row.observed_on}</th>
      <td>{row.source === 'gsc' ? rankSources.gsc : row.source === 'manual' ? rankSources.manual : 'Legacy · ' + row.source}</td>
      <td>{metric(position(row))}</td><td>{metric(row.impressions)}</td><td>{metric(row.clicks)}</td>
      <td>{metric(ctr(row),'%')}</td><td><LinkValue value={row.ranking_url}/></td>
      <td>{devices[row.device]}</td>
    </tr>)}
  </DataTable>
}

function KeywordDetail({ data, keyword, tenant, manager, params }: {
  data:SeoData; keyword:Keyword; tenant:string; manager:boolean; params:Params
}) {
  const summary = keywordInsights(keyword,data.linksByKeyword,data.history)
  const selected = summary.related.map(row => row.article.id)
  const history = pageOf(summary.rows,params)
  return <>
    <Panel title={keyword.term} action={manager ? <SeoForm operation="archive_keyword" workspace={tenant} id={keyword.id}
      label="Archive keyword" confirm="Archive this keyword? Its observations and article history will be kept."/> : undefined}>
      {manager ? <SeoForm key={keyword.id} operation="keyword" workspace={tenant} id={keyword.id} label="Save keyword">
        <KeywordFields keyword={keyword} data={data}/>
      </SeoForm> : <fieldset className="auth-form seo-fieldset" disabled><legend>Keyword details</legend>
        <KeywordFields keyword={keyword} data={data}/>
      </fieldset>}
    </Panel>
    <Panel title="Keyword mapping" description="Track where this keyword is used as a primary or secondary keyword.">
      <div className="social-fields">
        <div><strong>Potential cannibalization</strong><p>{summary.potentialOverlap ? 'Review multiple mapped articles or ranking URLs.' : 'No overlap flagged.'}</p></div>
        <div><strong>Content gap</strong><p>{keyword.gap_note || (summary.gap ? 'No related article yet.' : 'Mapped to an article.')}</p></div>
      </div>
      {summary.related.length > 0 && <ul>
        {summary.related.map(row => <li key={row.article.id}>
          <Link className="text-link" href={seoHref(seoPath,tenant,{ edit:row.article.id })}>{row.article.content.title}</Link>
          {' · '}{row.primary ? 'Primary' : 'Secondary'}{' · '}{seoStages[row.article.stage]}
        </li>)}
      </ul>}
      {manager && <SeoForm operation="map" workspace={tenant} id={keyword.id} label="Save related articles">
        <SelectionList label="Related articles" name="articles" selected={selected}
          disabled={summary.related.filter(row => row.primary).map(row => row.article.id)}
          options={data.articles.map(article => ({ id:article.id,label:article.content.title }))}/>
      </SeoForm>}
    </Panel>
    <Panel title="Ranking summary" description="Comparisons use the same source, location, device and ranking URL. A positive change means an improved position.">
      <div className="social-fields">
        <RankMetrics label={rankSources.manual} summary={summary.manual}/>
        <RankMetrics label={rankSources.gsc} summary={summary.gsc}/>
      </div>
      {manager && <details className="social-details"><summary>Record an observation</summary>
        <SeoForm operation="rank" workspace={tenant} id={keyword.id} label="Save observation">
          <div className="social-fields">
            <SelectField label="Data source" name="source" value="manual" options={rankSources}/>
            <TextInput label="Checked date (WIB)" name="observed_on" type="date" required/>
            <TextInput label="Ranking URL" name="ranking_url" type="url" max={2048}/>
            <SelectField label="Device" name="device" value={keyword.device} options={devices}/>
            <NumberInput label="Manual rank (integer)" name="position" min={1} max={2147483647}/>
            <NumberInput label="Search Console average position" name="average_position" min={1} max={1000000} step="any"/>
            <NumberInput label="Search Console impressions" name="impressions" max={Number.MAX_SAFE_INTEGER}/>
            <NumberInput label="Search Console clicks" name="clicks" max={Number.MAX_SAFE_INTEGER}/>
          </div>
        </SeoForm>
      </details>}
    </Panel>
    <Panel title="Ranking history">
      <RankHistory rows={history.rows}/>
      <Pagination path={keywordsPath} tenant={tenant} filters={{ edit:keyword.id }} count={summary.rows.length}
        page={history.page} total={history.total}/>
    </Panel>
  </>
}

export default async function KeywordsPage({ searchParams }: { searchParams:Promise<Params> }) {
  const params = await searchParams
  const data = await seoPage(keywordsPath,params,true)
  if (!data) return <DemoSeo title="Keywords"/>
  const { context, keywords } = data
  const tenant = context.project.id
  const href = (extra:Record<string,string> = {}) => seoHref(keywordsPath,tenant,extra)
  const filters = keywordFilters(params)
  const filtered = filteredKeywords(data,filters)
  const page = pageOf(filtered,params)
  const edit = param(params,'edit')
  const item = uuid.test(edit) ? keywords.find(row => row.id === edit) : undefined
  const labels = new Map(data.members.map(member => [member.id,member.label]))

  return <div className="page">
    <div className="page-heading"><div><h1>Keywords</h1><p>Track keywords used in website articles and record their rankings.</p></div>
      <ProjectFilter path={keywordsPath} project={context.project} projects={context.projects}/>
    </div>
    <div className="social-section">
      <div className="social-controls">
        {edit ? <Link className="button" href={href()}>Back to keywords</Link> : <>
          {context.manager && <Link className="button social-button-primary" href={href({ edit:'new' })}>New keyword</Link>}
          <a className="button" href={seoHref(keywordsPath + '/export',tenant,filters)}>Export CSV</a>
        </>}
        <Link className="button" href={seoHref(seoPath,tenant)}>SEO Content Plan</Link>
      </div>
      <SeoNotice params={params}/>
      {item ? <KeywordDetail data={data} keyword={item} tenant={tenant} manager={context.manager} params={params}/>
        : edit ? <Panel title={edit === 'new' ? 'New keyword' : 'Keyword unavailable'}>
          {edit === 'new' && context.manager ? <SeoForm key={tenant} operation="keyword" workspace={tenant} label="Save keyword">
            <KeywordFields data={data}/>
          </SeoForm> : <Empty message="This keyword is unavailable."/>}
        </Panel> : <>
          <Panel title="Keyword database">
            <form className="auth-form" action={keywordsPath}>
              <input type="hidden" name="workspace" value={tenant}/>
              <div className="social-fields">
                <TextInput label="Search keyword or group" name="q" value={filters.q} max={150} type="search"/>
                <label>Topic cluster<select name="cluster" defaultValue={filters.cluster}><option value="">All clusters</option>
                  <ValueOptions values={[...data.clusters,...keywords.map(row => row.cluster ?? '')]}/></select></label>
                <label>Keyword group<select name="group" defaultValue={filters.group}><option value="">All groups</option>
                  <ValueOptions values={keywords.map(row => row.keyword_group ?? '')}/></select></label>
                <SelectField label="Search intent" name="intent" value={filters.intent} options={intents} blank="All intents"/>
                <SelectField label="Priority" name="priority" value={filters.priority} options={priorities} blank="All priorities"/>
                <SelectField label="Device" name="device" value={filters.device} options={devices} blank="Any device"/>
                <SelectField label="Status" name="status" value={filters.status} options={keywordStatuses} blank="All statuses"/>
                <SelectField label="Signals" name="signal" value={filters.signal} options={{ gap:'Content gap',overlap:'Potential cannibalization' }} blank="All keywords"/>
                <SelectField label="Ranking source" name="source" value={filters.source} options={rankSources}/>
              </div>
              <div className="social-controls"><button className="button">Apply filters</button>
                <Link className="text-link" href={href()}>Clear</Link></div>
            </form>
            {page.rows.length ? <DataTable label="Keyword database" headers={[
              'Keyword','Cluster / group','Volume','Difficulty','Intent','Related articles','Current','Previous','Change',
              'Impressions','Clicks','CTR','Ranking URL','Priority','Device',
              'Data source','Last checked','Specialist','Status','Signals',
            ]}>
              {page.rows.map(({ keyword,related,manual,gsc,gap,potentialOverlap }) => {
                const result = filters.source === 'gsc' ? gsc : manual
                return <tr key={keyword.id}>
                  <th scope="row"><Link className="text-link" href={href({ edit:keyword.id })}>{keyword.term}</Link>
                    <small>{keyword.locale}</small></th>
                  <td>{[keyword.cluster,keyword.keyword_group].filter(Boolean).join(' · ') || '—'}</td>
                  <td>{metric(keyword.search_volume)}</td><td>{metric(keyword.difficulty)}</td>
                  <td>{keyword.search_intent ? intents[keyword.search_intent] : '—'}</td><td>{related.length ? <ul className="seo-keyword-articles">{related.map(({ article, primary }) =>
                    <li key={article.id}><Link className="text-link" href={seoHref(seoPath,tenant,{ edit:article.id })}>
                      {article.content.title}</Link><small>{primary ? 'Primary' : 'Secondary'}</small></li>
                  )}</ul> : '—'}</td>
                  <td>{metric(result.current)}</td><td>{metric(result.previous)}</td>
                  <td>{result.change !== null && result.change > 0 ? '+' : ''}{metric(result.change)}</td>
                  <td>{metric(result.latest?.impressions)}</td><td>{metric(result.latest?.clicks)}</td><td>{metric(ctr(result.latest),'%')}</td>
                  <td><LinkValue value={result.latest?.ranking_url}/></td>
                  <td>{priorities[keyword.priority]}</td><td>{devices[keyword.device]}</td>
                  <td>{result.latest ? rankSources[filters.source] : '—'}</td><td>{result.latest?.observed_on ?? '—'}</td>
                  <td>{labels.get(keyword.specialist_id ?? '') ?? '—'}</td><td>{keyword.tracked ? 'Tracked' : 'Paused'}</td>
                  <td>{[gap && 'Content gap',potentialOverlap && 'Potential cannibalization'].filter(Boolean).join(' · ') || '—'}</td>
                </tr>
              })}
            </DataTable> : <Empty message="No keywords match these filters."/>}
            <Pagination path={keywordsPath} tenant={tenant} filters={filters} count={filtered.length} page={page.page} total={page.total}/>
          </Panel>
          {context.manager && <Panel title="Import keywords">
            <p>Import up to 500 new keywords per file. Leave unknown metrics blank. Existing keywords and invalid rows reject the whole file.</p>
            <a className="text-link" href={seoHref(keywordsPath + '/export',tenant,{ template:'1' })}>Download CSV template</a>
            <SeoForm operation="import" workspace={tenant} label="Import CSV">
              <label>CSV file<input type="file" name="file" accept=".csv,text/csv" required/></label>
            </SeoForm>
          </Panel>}
        </>}
    </div>
  </div>
}
