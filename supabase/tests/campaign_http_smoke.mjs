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
const email = 'campaign-smoke-' + workspace + '@example.test'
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

async function campaignForm(path, fields) {
  const response = await request(path)
  assert.equal(response.status,200)
  const form = [...(await response.text()).matchAll(/<form[^>]*>(.*?)<\/form>/gs)]
    .find(match => match[1].includes('name="version"'))
  assert(form, 'Missing campaign form')
  const body = new FormData()
  for (const input of form[1].matchAll(/<input\b[^>]*>/g)) {
    const name = input[0].match(/\bname="([^"]+)"/)?.[1]
    const value = input[0].match(/\bvalue="([^"]*)"/)?.[1] ?? ''
    if (name?.startsWith('$ACTION_') || name === 'version') {
      body.set(name,value.replace(/&(quot|amp|lt|gt|#x27);/g,(_,key) => ({
        quot:'"',amp:'&',lt:'<',gt:'>','#x27':"'",
      })[key]))
    }
  }
  for (const [key,value] of Object.entries(fields)) body.set(key,value)
  const saved = await request(path,{ method:'POST',headers:{ Origin:origin },body })
  assert.equal(saved.status,303, (await saved.text()).slice(0,150))
  return saved.headers.get('location')
}

try {
  sql(`begin;
    insert into public.workspaces(id,slug,name) values ('${workspace}','campaign-smoke-${workspace}','Campaign Smoke Test');
    insert into public.workspace_members(workspace_id,user_id,role_code) values ('${workspace}','${user}','marketing_manager');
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

  const allProjects = await request('/campaigns')
  assert.equal(allProjects.status,200)
  assert.match(await allProjects.text(),/workspace=all&amp;campaign=new[^>]*>New campaign/)
  const picker = await request('/campaigns?workspace=all&campaign=new')
  assert.equal(picker.status,200)
  const pickerHtml = await picker.text()
  assert.match(pickerHtml,/Choose a project/)
  assert.match(pickerHtml,new RegExp('value="'+workspace+'" selected="">Campaign Smoke Test'))

  const fields = {
    workspace, name:'Synthetic campaign', owner_id:user, starts_on:'2030-01-01', ends_on:'2030-01-31',
    status:'planning', planned_budget:'4000', actual_spending:'1000', kpi_name:'Budget utilization',
    kpi_source:'budget', kpi_unit:'percent', kpi_target:'50', kpi_direction:'at_most',
  }
  const created = await campaignForm(route('/campaigns',{ campaign:'new' }),fields)
  assert.match(created,/notice=created/)
  const campaign = new URL(created,origin).searchParams.get('campaign')
  assert(campaign)
  const edited = await campaignForm(route('/campaigns',{ campaign,mode:'edit' }),{
    ...fields, id:campaign, status:'active', description:'Saved campaign strategy',
  })
  assert.match(edited,/notice=saved/)

  for (const view of ['table','grid','timeline']) {
    const list = await request('/campaigns?view='+view)
    assert.equal(list.status,200)
    const html = await list.text()
    assert.match(html,/value="all" selected="">ALL/)
    assert.match(html,/Synthetic campaign/)
    assert.match(html,/Campaign Smoke Test/)
  }
  for (const tab of ['overview','strategy','content','tasks','timeline','budget','assets','analytics','meetings']) {
    const page = await request(route('/campaigns',{ campaign,tab }))
    assert.equal(page.status,200,tab)
    const html = await page.text()
    assert.match(html,/Synthetic campaign/)
    assert.doesNotMatch(html,/Something went wrong/)
    if (tab === 'overview') assert.match(html,/Saved campaign strategy/)
    if (tab === 'analytics') assert.match(html,/25%/)
  }
  const report = await request(route('/campaigns/report',{ campaign }))
  assert.equal(report.status,200)
  assert.match(await report.text(),/"Budget utilization","","percent","at_most","50","25","Met"/)

  const duplicate = await submit(route('/campaigns',{ campaign }),'value="duplicate"',{ workspace,id:campaign,operation:'duplicate' })
  assert.match(duplicate,/notice=duplicated/)
  assert.match(await (await request(duplicate)).text(),/Synthetic campaign \(copy\)/)
  const archived = await submit(route('/campaigns',{ campaign }),'value="archive"',{ workspace,id:campaign,operation:'archive' })
  assert.match(archived,/notice=archived/)
  const archivePage = await request(route('/campaigns',{ status:'archived' }))
  assert.match(await archivePage.text(),/Synthetic campaign/)
  console.log('Campaign HTTP smoke passed: authenticated create, edit, three views, nine tabs, CSV, duplicate, and archive.')
} finally {
  server?.kill()
  sql(`begin;
    delete from public.campaigns where workspace_id='${workspace}';
    delete from public.platforms where workspace_id='${workspace}';
    delete from public.content_pillars where workspace_id='${workspace}';
    delete from public.activity_logs where workspace_id='${workspace}';
    delete from public.workspace_members where workspace_id='${workspace}';
    delete from public.workspaces where id='${workspace}';
    delete from public.profiles where user_id='${user}';
    delete from auth.users where id='${user}' and email='${email}';
    commit;`)
}

