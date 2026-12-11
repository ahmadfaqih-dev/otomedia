import assert from 'node:assert/strict'
import test from 'node:test'
import { mentionText,noticeLink,onTimeSummary } from '../../src/lib/collaboration/model.ts'

const workspace_id='7c100000-0000-0000-0000-000000000001'
const target_id='7c300000-0000-0000-0000-000000000001'

test('Typed notification links resolve to the source and preserve workspace scope', () => {
  const targets={
    '/kanban':'task','/meetings':'meeting','/approvals':'item',
    '/content-plan/social-media':'edit','/content-plan/seo':'edit',
  }
  for (const [target_path,parameter] of Object.entries(targets)) {
    const url=new URL(noticeLink({ workspace_id,target_id,target_path }),'https://example.invalid')
    assert.equal(url.pathname,target_path)
    assert.equal(url.searchParams.get('workspace'),workspace_id)
    assert.equal(url.searchParams.get(parameter),target_id)
  }
  assert.equal(noticeLink({ workspace_id,target_id,target_path:'/campaigns' }),
    '/campaigns?workspace='+workspace_id+'&campaign='+target_id)
  assert.equal(noticeLink({ workspace_id,target_id,target_path:'https://example.invalid' }),null)
  assert.equal(noticeLink({ workspace_id,target_id:'bad?x=1',target_path:'/kanban' }),null)
  assert.equal(noticeLink({ workspace_id,target_id,target_path:'/team' }),null)
})

test('On-time rate excludes completed tasks without a due date', () => {
  assert.deepEqual(onTimeSummary(2,3),{ label:'2/3',rate:67 })
  assert.deepEqual(onTimeSummary(0,3),{ label:'0/3',rate:0 })
  assert.equal(onTimeSummary(0,0),null)
})

test('Mentions render names and do not expose internal IDs', () => {
  const other='7c000000-0000-0000-0000-000000000003'
  assert.equal(mentionText('Please review @{'+target_id+'} @{'+other+'}',{ [target_id]:'Review teammate' }),
    'Please review @Review teammate @Former member')
})
