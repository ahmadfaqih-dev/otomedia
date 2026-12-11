import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import { createClient } from '@supabase/supabase-js'

const api = 'http://127.0.0.1:54321'
const origin = 'http://127.0.0.1:3198'
const publishable = process.env.OTOMEDIA_TEST_PUBLISHABLE_KEY
const secret = process.env.OTOMEDIA_TEST_SERVICE_KEY
assert(publishable && secret, 'Use the local Supabase test keys.')
const admin = createClient(api,secret,{ auth:{ persistSession:false,autoRefreshToken:false } })
const workspace = randomUUID()
const secondWorkspace = randomUUID()
const email = 'seo-smoke-' + workspace + '@example.test'
const password = randomUUID() + '!Aa1'
const { data, error } = await admin.auth.admin.createUser({ email,password,email_confirm:true })
assert.ifError(error)
const user = data.user.id
const sql = input => execFileSync('docker',['exec','-i','supabase_db_otomedia','psql','-Xq','-U','postgres','-v','ON_ERROR_STOP=1'],{ input })
const cookies = new Map()
let server

async function request(path, init = {}) {
  const headers = new Headers(init.headers)
  if (cookies.size) headers.set('Cookie',[...cookies].map(([name,value]) => name + '=' + value).join('; '))
  const response = await fetch(origin + path,{ ...init,headers,redirect:'manual' })
  for (const cookie of response.headers.getSetCookie()) {
    const pair = cookie.split(';')[0]
    const index = pair.indexOf('=')
    const key = pair.slice(0,index)
    const value = pair.slice(index+1)
    if (value) cookies.set(key,value)
    else cookies.delete(key)
  }
  return response
}

function route(path, fields = {}) {
  return path + '?' + new URLSearchParams({ workspace,...fields })
}

async function submit(path, marker, fields) {
  const response = await request(path)
  assert.equal(response.status,200)
  const html = await response.text()
  const form = [...html.matchAll(/<form[^>]*>(.*?)<\/form>/gs)].find(match => match[1].includes(marker))
  const action = form?.[1].match(/name="(\$ACTION_ID_[^"]+)"/)?.[1]
  assert(action, 'Action form missing for ' + marker)
  const body = new FormData()
  body.set(action,'')
  for (const [key,value] of Object.entries(fields)) body.set(key,value)
  const result = await request(path,{ method:'POST',headers:{ Origin:origin },body })
  assert.equal(result.status,303)
  return result.headers.get('location')
}

try {
  sql(`begin;
    insert into public.workspaces(id,slug,name) values
      ('${workspace}','seo-smoke-${workspace}','SEO Smoke Test'),
      ('${secondWorkspace}','seo-smoke-${secondWorkspace}','SEO Smoke Second Project');
    insert into public.workspace_members(workspace_id,user_id,role_code) values
      ('${workspace}','${user}','marketing_manager'),('${secondWorkspace}','${user}','marketing_manager');
    commit;`)
  server = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3198'],{
    stdio:'inherit', env:{ ...process.env,OTOMEDIA_TEST_SERVICE_KEY:'',NEXT_PUBLIC_SUPABASE_URL:api,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publishable,OTOMEDIA_REQUIRE_AUTH:'true',OTOMEDIA_AUTH_ORIGIN:origin },
  })
  let ready = false
  for (let attempt = 0; attempt < 40 && !ready; attempt++) {
    ready = await request('/login').then(response => response.ok).catch(() => false)
    if (!ready) await setTimeout(250)
  }
  assert(ready)
  await submit('/login','name="email"',{ email,password })

  const keywordPath = await submit(route('/keywords',{ edit:'new' }),'value="keyword"',{
    operation:'keyword',workspace,term:'Synthetic SEO keyword',locale:'id-ID',
    cluster:'Bus Branding',device:'desktop',location:'Jakarta',target_url:'https://example.invalid/bus',
  })
  assert.match(keywordPath,/notice=saved/)
  const keyword = new URL(keywordPath,origin).searchParams.get('edit')
  const articlePath = await submit(route('/content-plan/seo',{ edit:'new' }),'value="article"',{
    operation:'article',workspace,title:'Synthetic SEO article',slug:'synthetic-seo-article',
    stage:'keyword_research',primary_id:keyword,checklist_done:'keyword',published_at:'2999-01-01T10:00',
  })
  assert.match(articlePath,/notice=saved/)
  const article = new URL(articlePath,origin).searchParams.get('edit')
  assert.match(article, /^[a-f0-9-]{36}$/)
  sql(`update public.contents set production_deadline='2026-12-30'
    where workspace_id='${workspace}' and id=(select content_id from public.seo_articles where id='${article}');`)
  const saved = await request(route('/content-plan/seo',{ edit:article }))
  assert.equal(saved.status,200)
  const articleHtml = await saved.text()
  assert.match(articleHtml,/Synthetic SEO article/)
  assert.match(articleHtml,/Synthetic SEO keyword/)
  assert.match(articleHtml,/SEO checklist · /)
  assert.match(articleHtml,/>Edit<\/a>/)
  assert.doesNotMatch(articleHtml,/name="title"|Save article/)
  assert.doesNotMatch(articleHtml,/name="production_deadline"/)
  const editRoute = route('/content-plan/seo',{ edit:article,mode:'edit',from:'all' })
  const editHtml = await (await request(editRoute)).text()
  assert.match(editHtml,/Save article/)
  assert.match(editHtml,/>Cancel<\/a>/)
  const version = editHtml.match(/name="version" value="([^"]+)"/)?.[1]
  assert(version)
  const updated = await submit(editRoute,'value="article"',{
    operation:'article',workspace,id:article,version,from:'all',title:'Synthetic SEO article',slug:'synthetic-seo-article',
    stage:'keyword_research',primary_id:keyword,checklist_done:'keyword',
  })
  assert.match(updated,/notice=saved/)
  assert.match(updated,/from=all/)
  assert.doesNotMatch(updated,/mode=edit/)
  assert.doesNotMatch(await (await request(updated)).text(),/name="title"|Save article/)
  sql(`do $$ begin
    if not exists (select 1 from public.contents c join public.seo_articles a on a.content_id=c.id
      where a.id='${article}' and c.production_deadline='2026-12-30') then
      raise exception 'Saving the article cleared its existing Calendar deadline';
    end if;
  end $$;`)

  const newArticlePath = '/content-plan/seo?' + new URLSearchParams({ workspace:secondWorkspace,edit:'new',from:'all' })
  const newArticle = await (await request(newArticlePath)).text()
  assert.match(newArticle, /<option value="content_brief">Content brief<\/option>/)
  assert.match(newArticle, /<option value="keyword_research" selected="">Idea<\/option>/)
  assert.match(newArticle, /<option value="published">Publish<\/option>/)
  assert.match(newArticle, /References \(One URL per line\)/)
  for (const field of ['pillar_url','article_type','target_word_count','reviewer_id','featured_image','canonical_url','internal_links','external_refs','production_deadline']) {
    assert(!newArticle.includes('name="' + field + '"'), 'Unexpected New article field ' + field)
  }
  const published = await submit(newArticlePath,'value="article"',{
    operation:'article',workspace:secondWorkspace,from:'all',title:'Already published SEO smoke article',
    slug:'published-seo-smoke-article',stage:'published',published_at:'2026-01-01T10:00',
    published_url:'https://example.invalid/already-published',
  })
  assert.match(published,/from=all/)
  assert.match(published,/notice=saved/)

  const all = await (await request('/content-plan/seo')).text()
  assert.match(all, /<option value="all" selected="">ALL<\/option>/)
  assert.match(all, /Synthetic SEO article/)
  assert.match(all, /Already published SEO smoke article/)
  assert.doesNotMatch(all, /Deadline \(WIB\)/)
  const scoped = await (await request(route('/content-plan/seo'))).text()
  assert.match(scoped, /Synthetic SEO article/)
  assert.doesNotMatch(scoped, /Already published SEO smoke article/)
  const chooser = await (await request('/content-plan/seo?workspace=all&edit=new')).text()
  assert.match(chooser, /Choose a project/)
  assert.match(chooser, /SEO Smoke Second Project/)

  const keywordList = await (await request(route('/keywords'))).text()
  assert.match(keywordList,/Related articles/)
  assert.match(keywordList,/Synthetic SEO article/)
  const keywordDetail = await (await request(route('/keywords',{ edit:keyword }))).text()
  for (const field of ['target_url','location','tags','cpc']) {
    assert(!keywordDetail.includes('name="' + field + '"'), 'Unexpected keyword field ' + field)
  }
  assert.match(keyword, /^[a-f0-9-]{36}$/)
  sql(`update public.keywords set location='Jakarta', tags=array['legacy'], cpc=1000,
    target_url='https://example.invalid/bus' where id='${keyword}';`)
  const keywordDetailPath = route('/keywords',{ edit:keyword })
  const editedKeyword = await submit(keywordDetailPath,'value="keyword"',{
    operation:'keyword',workspace,id:keyword,term:'Synthetic SEO keyword',locale:'id-ID',device:'desktop',
  })
  assert.match(editedKeyword,/notice=saved/)
  const observed = await submit(keywordDetailPath,'value="rank"',{
    operation:'rank',workspace,id:keyword,source:'manual',observed_on:'2026-01-01',
    position:'8',device:'desktop',
  })
  assert.match(observed,/notice=saved/)
  sql(`do $$ begin
    if not exists (select 1 from public.keywords k join public.keyword_rankings r on r.keyword_id=k.id
      where k.id='${keyword}' and k.location='Jakarta' and k.tags=array['legacy']
        and k.cpc=1000 and k.target_url='https://example.invalid/bus' and r.location=k.location) then
      raise exception 'Hidden keyword values were overwritten or the observation lost its location scope';
    end if;
  end $$;`)

  const importPath = await submit(route('/keywords'),'value="import"',{
    operation:'import',workspace,file:new File([
      'term,source,observed_on,average_position,impressions,clicks\nSynthetic GSC keyword,gsc,2026-01-01,6.7,100,5\n',
    ],'keywords.csv',{ type:'text/csv' }),
  })
  assert.match(importPath,/notice=saved/)
  const exportResponse = await request(route('/keywords/export',{ q:'Synthetic GSC',source:'gsc' }))
  assert.equal(exportResponse.status,200)
  assert.match(exportResponse.headers.get('content-type'),/text\/csv/)
  const exported = await exportResponse.text()
  assert.match(exported,/"Synthetic GSC keyword"/)
  assert.match(exported,/"6\.7"/)
  assert.doesNotMatch(exported,/Synthetic SEO keyword/)
  console.log('SEO HTTP smoke passed: ALL and scoped projects, New article fields, Publish, article reload, CSV import and filtered GSC export.')
} finally {
  server?.kill()
  const testProjects = `('${workspace}','${secondWorkspace}')`
  sql(`begin;
    delete from public.article_keywords where workspace_id in ${testProjects};
    delete from public.keyword_rankings where workspace_id in ${testProjects};
    delete from public.content_publications where workspace_id in ${testProjects};
    delete from public.seo_articles where workspace_id in ${testProjects};
    delete from public.contents where workspace_id in ${testProjects};
    delete from public.keywords where workspace_id in ${testProjects};
    delete from public.platforms where workspace_id in ${testProjects};
    delete from public.content_pillars where workspace_id in ${testProjects};
    delete from public.activity_logs where workspace_id in ${testProjects};
    delete from public.workspace_members where workspace_id in ${testProjects};
    delete from public.workspaces where id in ${testProjects};
    delete from public.profiles where user_id='${user}';
    delete from auth.users where id='${user}' and email='${email}';
    commit;`)
}
