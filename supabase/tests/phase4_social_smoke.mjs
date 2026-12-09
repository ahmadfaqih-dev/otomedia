import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const api='http://127.0.0.1:54321'
const origin='http://127.0.0.1:3197'
const path='/content-plan/social-media'
const publishable=process.env.OTOMEDIA_TEST_PUBLISHABLE_KEY
const secret=process.env.OTOMEDIA_TEST_SERVICE_KEY
assert(publishable && secret,'Set test keys from the local Supabase CLI.')
const options={auth:{persistSession:false,autoRefreshToken:false}}
const admin=createClient(api,secret,options)
const password=randomUUID()+'!A0'
const tenant=randomUUID()
const other=randomUUID()
const nonce=randomUUID()
const title='Phase 4 integrated workflow '+nonce

async function account(role) {
  const email=role+'-'+randomUUID()+'@example.test'
  const {data,error}=await admin.auth.admin.createUser({email,password,email_confirm:true})
  assert.ifError(error)
  return {email,id:data.user.id,role}
}

const manager=await account('marketing_manager')
const writer=await account('team_member')
const viewer=await account('viewer')
execFileSync('docker',['exec','-i','supabase_db_otomedia','psql','-U','postgres','-v','ON_ERROR_STOP=1'],{input:
  "insert into public.workspaces(id,slug,name) values ('"+tenant+"','smoke-"+tenant+"','Social Test Workspace'),('"+other+"','smoke-"+other+"','Private Workspace');\n"+
  "insert into public.workspace_members(workspace_id,user_id,role_code) values "+
  [manager,writer,viewer].map(user=>"('"+tenant+"','"+user.id+"','"+user.role+"')").join(',')+';',
})
for (const user of [manager,writer,viewer]) {
  user.client=createClient(api,publishable,options)
  assert.ifError((await user.client.auth.signInWithPassword({email:user.email,password})).error)
}

async function write(user,operation,input,status) {
  const {data,error}=await user.client.rpc('social_mutation',{tenant,operation,input})
  if (status) { assert(error,'Expected denial for '+operation); if(status!==true) assert.equal(error.code,status); return null }
  assert.ifError(error)
  return data
}
async function read(user,filters={}) {
  const {data,error}=await user.client.rpc('social_plan',{tenant,filters})
  assert.ifError(error)
  return data
}

const {platforms,pillars}=await read(manager)
assert.equal(platforms.length,6)
assert.equal(pillars.length,10)
const custom=await write(manager,'platform',{title:'Custom '+nonce})
assert((await read(manager)).platforms.some(item=>item.id===custom))
await write(manager,'platform',{title:'Custom '+nonce},'23505')
const configurablePillar=await write(manager,'pillar',{title:'Custom pillar '+nonce})
await write(manager,'pillar',{id:configurablePillar,title:'Renamed pillar '+nonce})
assert((await read(manager)).pillars.some(item=>item.label==='Renamed pillar '+nonce))
assert((await manager.client.rpc('social_plan',{tenant:other,filters:{}})).error)
await write(viewer,'create',{title},'42501')
await write(manager,'create',{title:'Invalid '+nonce,details:{reference:'javascript:invalid'}},true)

const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3197'],{
  stdio:'inherit',env:{...process.env,OTOMEDIA_TEST_SERVICE_KEY:'',NEXT_PUBLIC_SUPABASE_URL:api,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:publishable,OTOMEDIA_REQUIRE_AUTH:'true',OTOMEDIA_AUTH_ORIGIN:origin}
})
const cookies=new Map()
async function request(route,init={}) {
  const headers=new Headers(init.headers)
  if(cookies.size) headers.set('Cookie',[...cookies].map(([key,value])=>key+'='+value).join('; '))
  const response=await fetch(origin+route,{...init,headers,redirect:'manual'})
  for(const cookie of response.headers.getSetCookie()){
    const pair=cookie.split(';')[0],separator=pair.indexOf('='),value=pair.slice(separator+1),key=pair.slice(0,separator)
    if(value)cookies.set(key,value);else cookies.delete(key)
  }
  return response
}
async function submit(route,fields,contains) {
  const response=await request(route)
  assert.equal(response.status,200)
  const html=await response.text()
  const form=[...html.matchAll(/<form[^>]*>(.*?)<\/form>/gs)].find(item=>item[1].includes(contains))
  const marker=form?.[1].match(/name="(\$ACTION_ID_[^"]+)"/)
  assert(marker,'Form unavailable: '+contains)
  const body=new FormData()
  body.set(marker[1],'')
  for(const [name,value] of Object.entries(fields)) {
    for(const entry of Array.isArray(value) ? value : [value]) body.append(name,entry)
  }
  return request(route,{method:'POST',headers:{Origin:origin},body})
}

async function moveInBrowser(route, from, to, dragFrom) {
  const modulePath=process.env.OTOMEDIA_TEST_PLAYWRIGHT
  const executablePath=process.env.OTOMEDIA_TEST_CHROMIUM
  if(!modulePath || !executablePath) return false
  const {chromium}=await import(pathToFileURL(modulePath).href)
  const browser=await chromium.launch({executablePath,headless:true})
  try {
    const context=await browser.newContext()
    await context.addCookies([...cookies].map(([name,value])=>({name,value,url:origin,httpOnly:true})))
    const page=await context.newPage()
    await page.goto(origin+route)
    const source=page.getByRole('region',{name:from,exact:true})
    const destination=page.getByRole('region',{name:to,exact:true})
    await dragFrom(source).dragTo(destination)
    await destination.getByRole('link',{name:title,exact:true}).waitFor()
    await page.reload()
    await destination.getByRole('link',{name:title,exact:true}).waitFor()
    console.log('Passed Chromium drag and reload persistence from '+from+' to '+to+'.')

    return true
  } finally {
    await browser.close()
  }
}

try {
  let ready=false
  for(let i=0;i<30&&!ready;i++){
    ready=Boolean(await request('/login').catch(()=>null))
    if(!ready)await new Promise(resolve=>setTimeout(resolve,250))
  }
  assert(ready)
  assert.equal((await submit('/login',{email:manager.email,password},'name="email"')).status,303)
  const workspace=path+'?workspace='+tenant
  const selectedPlatforms=['Facebook','Instagram'].map(label=>platforms.find(platform=>platform.label===label).id)
  const newContent=await (await request(workspace+'&edit=new')).text()
  for (const field of ['pillar','deadline','reviewer']) assert(!newContent.includes('name="'+field+'"'))

  const created=await submit(workspace+'&edit=new',{
    tenant,operation:'create',title,brief:'Brief before editing',designer:writer.id,
    priority:'high',return:'?workspace='+tenant,format:'Carousel',assets:'https://example.test/asset',
    platforms:selectedPlatforms,
  },'name="title"')
  assert.equal(created.status,303)
  const location=new URL(created.headers.get('location'),origin)
  assert.equal(location.searchParams.get('notice'),'saved')
  const id=location.searchParams.get('edit')
  assert(id)
  let item=(await read(manager,{id})).items[0]
  assert.equal(item.owner_id,manager.id)
  assert.equal(item.writer_id,null)
  assert.equal(item.designer_id,writer.id)
  assert.equal(item.social_details.format,'Carousel')
  assert.equal(item.priority,'high')
  assert.deepEqual(new Set(item.publications.map(publication=>publication.platform_id)),new Set(selectedPlatforms))
  assert(item.publications.every(publication=>publication.status==='planned'))
  const tableHtml=await (await request(workspace)).text()
  assert(tableHtml.includes('FB, IG')||tableHtml.includes('IG, FB'))
  assert(tableHtml.includes('Switch project'))
  await write(manager,'create',{title:title.toUpperCase()},'23505')
  await write(manager,'update',{id,title,brief:'Rejected stale save',version:'2020-01-01T00:00:00Z'},'40001')
  const nextMonth=new Date(Date.now()+7*3600000)
  nextMonth.setUTCDate(1)
  nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1)
  const month=nextMonth.toISOString().slice(0,7)
  await write(manager,'update',{id,title,version:item.updated_at,brief:item.brief,designer:writer.id,
    reviewer:manager.id,pillar:pillars[0].id,deadline:month+'-21',details:item.social_details})
  item=(await read(manager,{id})).items[0]
  const detail=workspace+'&edit='+id
  const detailHtml=await (await request(detail)).text()
  assert(!detailHtml.includes('Switch project'))
  assert(!detailHtml.includes('name="q"'))
  assert(!detailHtml.includes('name="title"'))
  assert(!detailHtml.includes('>Content pillar<'))
  assert(!detailHtml.includes('>Publish<'))
  assert(detailHtml.includes('mode=edit'))
  const edited=await submit(detail+'&mode=edit',{
    tenant,operation:'update',id,title,version:item.updated_at,brief:'Edited brief',designer:writer.id,
    priority:'normal',return:detail.slice(path.length)+'&mode=edit',format:'Video',
  },'name="title"')
  const savedDetail=new URL(edited.headers.get('location'),origin)
  assert.equal(savedDetail.searchParams.get('notice'),'saved')
  assert.equal(savedDetail.searchParams.get('edit'),id)
  assert.equal(savedDetail.searchParams.get('mode'),null)
  item=(await read(writer,{id})).items[0]
  assert.equal(item.brief,'Edited brief')
  assert.equal(item.social_details.format,'Video')
  assert.equal(item.pillar_id,pillars[0].id)
  assert.equal(item.reviewer_id,manager.id)
  assert.equal(item.production_deadline,month+'-21')

  const deadlineCalendar=await request(workspace+'&view=calendar&month='+month+'&q='+encodeURIComponent(nonce))
  const deadlinePage=await deadlineCalendar.text()
  assert(!deadlinePage.includes(title))
  assert.equal((await read(manager,{month})).count,1)
  await write(writer,'transition',{id,stage:'planned'})
  await write(writer,'transition',{id,stage:'briefing'},'23514')
  await write(writer,'transition',{id,stage:'production'})
  if (!(await moveInBrowser(workspace+'&view=kanban','Production','Review',
      source=>source.locator('article').filter({hasText:title}).getByTitle('Drag to change status')))) {
    await write(writer,'transition',{id,stage:'review'})
  }
  assert.equal((await read(manager,{id})).items[0].social_stage,'review')
  await write(writer,'transition',{id,stage:'approved'},'23514')
  await write(manager,'transition',{id,stage:'revision',feedback:'Clarify the message'})
  assert((await (await request(workspace+'&edit='+id)).text()).includes('Clarify the message'))
  await write(writer,'comment',{id,body:'Revised copy is ready'})
  await write(writer,'transition',{id,stage:'review'})
  await write(manager,'transition',{id,stage:'approved'},'23514')
  await write(writer,'transition',{id,stage:'scheduled'},'23514')
  await write(manager,'transition',{id,stage:'published'},'23514')

  await write(manager,'transition',{id,stage:'scheduled'},'23514')
  const first=month+'-10T09:00:00+07:00', second=month+'-11T10:00:00+07:00'
  await write(writer,'schedule',{id,platform:selectedPlatforms[0],schedule:first},'42501')
  await write(manager,'schedule',{id,platform:selectedPlatforms[0],schedule:'2000-01-01T09:00:00+07:00'},'23514')
  await write(manager,'schedule',{id,platform:randomUUID(),schedule:first},true)
  assert.equal((await read(manager,{id})).items[0].social_stage,'review')
  const reviewBoard=await (await request(workspace+'&view=kanban&q='+nonce)).text()
  assert(reviewBoard.includes('Move to Scheduled'))
  const scheduled=await submit(workspace+'&view=kanban&q='+nonce,{
    tenant,id,operation:'schedule',platform:selectedPlatforms[0],schedule:month+'-10T09:00',
    return:'?workspace='+tenant+'&view=kanban&q='+nonce+'&stage=review',
  },'value="schedule"')
  const scheduledLocation=new URL(scheduled.headers.get('location'),origin)
  assert.equal(scheduledLocation.searchParams.get('notice'),'saved')
  assert.equal(scheduledLocation.searchParams.get('month'),month)
  assert.equal(scheduledLocation.searchParams.get('stage'),null)
  item=(await read(manager,{id})).items[0]
  assert.equal(item.social_stage,'scheduled')
  assert.equal(item.publications.find(p=>p.platform_id===selectedPlatforms[0]).status,'scheduled')
  await write(manager,'schedule',{id,platform:selectedPlatforms[0],schedule:first},'23514')
  const secondPublication=item.publications.find(p=>p.platform_id===selectedPlatforms[1])
  await write(manager,'publication',{id,publication:secondPublication.id,version:secondPublication.updated_at,
    platform:secondPublication.platform_id,status:'scheduled',schedule:second,caption:'Second channel caption'})
  assert((await (await request(workspace+'&view=calendar&month='+month+'&q='+nonce)).text()).includes(title))

  item=(await read(manager,{id})).items[0]
  assert.equal(item.publications.length,2)
  const firstPublication=item.publications.find(p=>p.platform_id===selectedPlatforms[0])
  await write(manager,'reschedule',{id,publication:firstPublication.id,schedule:'2000-01-01T09:00:00+07:00'},'23514')
  if (!(await moveInBrowser(workspace+'&view=calendar&month='+month,month+'-10',month+'-12',
      source=>source.getByRole('link',{name:title,exact:true})))) {
    await write(manager,'reschedule',{id,publication:firstPublication.id,schedule:month+'-12T09:00:00+07:00'})
  }
  assert.equal((await read(manager,{id})).items[0].publications.find(p=>p.id===firstPublication.id).scheduled_at.slice(0,10),month+'-12')

  const overdueList=html=>html.match(/<ul[^>]*aria-label="Overdue publications"[^>]*>(.*?)<\/ul>/s)?.[1] ?? ''
  const notificationsPage=workspace+'&q='+encodeURIComponent(nonce)
  assert(!overdueList(await (await request(notificationsPage)).text()).includes(title))
  execFileSync('docker',['exec','-i','supabase_db_otomedia','psql','-U','postgres','-v','ON_ERROR_STOP=1'],{input:
    "update public.content_publications set scheduled_at=now()-interval '1 day' where id='"+firstPublication.id+"';",
  })
  const alertPage=await (await request(notificationsPage+'&stage=published')).text()
  assert(overdueList(alertPage).includes(title))
  assert(overdueList(alertPage).includes('WIB'))
  const statusChoices=alertPage.match(/<select[^>]*name="stage"[^>]*>(.*?)<\/select>/s)?.[1] ?? ''
  assert.deepEqual([...statusChoices.matchAll(/<option[^>]*value="([^"]*)"/g)].map(option=>option[1]),
    ['','idea','planned','production','review','scheduled','published'])

  for(const publication of (await read(manager,{id})).items[0].publications){
    await write(manager,'publication',{id,publication:publication.id,version:publication.updated_at,platform:publication.platform_id,
      caption:publication.caption,schedule:publication.scheduled_at,status:'published',actual:new Date(Date.now()-3600000).toISOString(),
      url:'https://example.test/posts/'+publication.id})
  }
  assert(!overdueList(await (await request(notificationsPage)).text()).includes(title))
  await write(manager,'transition',{id,stage:'published'})
  item=(await read(viewer,{id})).items[0]
  assert.equal(item.social_stage,'published')
  assert(item.comments.some(comment=>comment.body==='Revised copy is ready'))
  assert(item.history.some(event=>event.action==='stage:published'))

  assert(!(await (await request(workspace+'&view=calendar&month='+month+'&q='+nonce)).text()).includes(title))
  for(const view of ['table','kanban']){
    const page=await request(workspace+'&view='+view+'&month='+month+'&q='+encodeURIComponent(nonce))
    assert.equal(page.status,200,view)
    assert((await page.text()).includes(title),view+' did not show persisted content')
  }
  const kanban=await (await request(workspace+'&view=kanban')).text()
  assert(!kanban.includes('>Briefing<') && !kanban.includes('>Copywriting<') && !kanban.includes('>Gallery<'))
  const csv=await request(path+'/export?workspace='+tenant+'&q='+encodeURIComponent(nonce))
  assert.equal(csv.status,200)
  assert.match(csv.headers.get('content-type'),/^text\/csv/)
  assert((await csv.text()).includes('Second channel caption'))
  const copy=await write(manager,'duplicate',{id})
  const duplicated=(await read(manager,{id:copy})).items[0]
  assert(duplicated.publications.every(p=>p.status==='planned'&&!p.published_url))
  await write(manager,'bulk_duplicate',{ids:[id]})
  const copies=(await read(manager,{q:nonce})).items.filter(candidate=>candidate.id!==id)
  assert.equal(copies.length,2)
  await write(manager,'bulk_archive',{ids:copies.map(candidate=>candidate.id)})
  assert.equal((await read(manager,{id:copy})).count,0)
  const otherTitle='Second project '+nonce
  const beforeAccess=await (await request(path+'?workspace=all&q='+nonce)).text()
  assert(beforeAccess.includes(title)&&!beforeAccess.includes('Private Workspace'))
  execFileSync('docker',['exec','-i','supabase_db_otomedia','psql','-U','postgres','-v','ON_ERROR_STOP=1'],{input:
    "insert into public.workspace_members(workspace_id,user_id,role_code) values ('"+other+"','"+manager.id+"','marketing_manager');",
  })
  const otherItem=await manager.client.rpc('social_create',{tenant:other,input:{title:otherTitle}})
  assert.ifError(otherItem.error)
  const all=await request(path+'?workspace=all&q='+nonce)
  assert.equal(all.status,200)
  const allPage=await all.text()
  assert(allPage.includes(title)&&allPage.includes(otherTitle))
  assert(allPage.includes('Social Test Workspace')&&allPage.includes('Private Workspace'))
  assert(allPage.includes('workspace='+other)&&allPage.includes('edit='+otherItem.data))
  const defaultPage=await (await request(path+'?q='+nonce)).text()
  assert(defaultPage.includes(title)&&defaultPage.includes(otherTitle))
  assert.match(defaultPage,/<option[^>]*value="all"[^>]*selected[^>]*>ALL<\/option>/)
  const allCsv=await (await request(path+'/export?workspace=all&q='+nonce)).text()
  assert(allCsv.includes('"Project"')&&allCsv.includes(otherTitle)&&allCsv.includes(title))
  const selectedProject=await (await request(workspace+'&q='+nonce)).text()
  assert(selectedProject.includes(title)&&!selectedProject.includes(otherTitle))
  console.log('Passed content forms, refresh, shared views, permissions, review, scheduling, confirmed publication, CSV, duplication and archive.')
} finally {
  child.kill()
}
