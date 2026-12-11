import assert from 'node:assert/strict'
import test from 'node:test'
import { csvColumns, keywordImport, readCsv, writeCsv } from '../../src/lib/seo/csv.ts'
import { checklistProgress, ctr, defaultChecklist, rankSummary } from '../../src/lib/seo/model.ts'
import { articleInput } from '../../src/lib/seo/validation.ts'

test('Actual publication details only apply when saving as Published', () => {
  const fields = new FormData()
  fields.set('title', 'SEO article')
  fields.set('slug', 'seo-article')
  fields.set('published_at', '2999-01-01T10:00')
  fields.set('published_url', 'https://example.test/article')
  fields.set('scheduled_at', '2999-01-01T10:00')
  for (const stage of ['keyword_research', 'content_brief', 'scheduled']) {
    fields.set('stage', stage)
    const article = articleInput(fields)
    assert.equal(article.published_at, null)
    assert.equal(article.published_url, null)
    assert.equal(article.scheduled_at, '2999-01-01T10:00:00+07:00')
  }

  fields.set('stage', 'published')
  assert.throws(() => articleInput(fields), /current time or an earlier time in WIB/)
  fields.set('published_at', '2020-01-01T10:00')
  assert.equal(articleInput(fields).published_at, '2020-01-01T10:00:00+07:00')
  assert.equal(articleInput(fields).published_url, 'https://example.test/article')
})

test('CSV validates quoted fields, empty metrics, duplicates, and manual vs GSC inputs', () => {
  const rows = keywordImport('\uFEFFterm,locale,gap_note,search_volume\r\n"Branding, Jakarta",id-ID,"line one\r\nline ""two""",\r\n')
  assert.equal(rows[0].keyword.search_volume,null)
  assert.equal(rows[0].keyword.gap_note,'line one\nline "two"')
  assert.throws(() => keywordImport('term\nBus branding\nbus branding\n'), /row 3.*Duplicate/)
  assert.throws(() => keywordImport('term,difficulty\nOOH,101'), /row 2.*difficulty/)
  assert.throws(() => keywordImport('term,target_url\nOOH,javascript:alert(1)'), /row 2.*URL/)
  assert.throws(() => keywordImport('term,source,observed_on,position,average_position\nOOH,gsc,2026-01-01,5,4.5'), /row 2.*Search Console/)
  assert.throws(() => keywordImport('term,source,observed_on,impressions,clicks\nOOH,gsc,2026-01-01,1,2'), /row 2.*Clicks/)
  assert.throws(() => readCsv('term\n"unfinished'), /unclosed/)
  assert.match(writeCsv([['=1+1']]), /'=1\+1/)
  assert.deepEqual(readCsv(writeCsv([[...csvColumns]]))[0],csvColumns)
  assert.equal(keywordImport('term,source,observed_on,average_position,impressions,clicks\nOOH,gsc,2026-01-01,4.5,10,0')[0].ranking?.average_position,4.5)
})

test('Checklist recalculates with item configuration and conditional schema', () => {
  assert.deepEqual(checklistProgress(defaultChecklist,['keyword','schema','removed'],false),{ completed:1,total:15,percentage:7 })
  assert.deepEqual(checklistProgress(defaultChecklist,['keyword','schema','removed'],true),{ completed:2,total:16,percentage:13 })
  assert.deepEqual(checklistProgress([{ id:'custom',label:'Custom check' }],['custom','keyword'],false),{ completed:1,total:1,percentage:100 })
  assert.deepEqual(checklistProgress([],[],false),{ completed:0,total:0,percentage:null })
})

test('Rank change only compares same source, URL, and search scope', () => {
  const keyword = { location:'Jakarta',device:'desktop' }
  const base = { ranking_url:'https://example.test/a',location:'Jakarta',device:'desktop',clicks:null,impressions:null,average_position:null }
  const history = [
    { ...base,source:'manual',observed_on:'2026-01-03',position:4 },
    { ...base,source:'gsc',observed_on:'2026-01-03',position:null,average_position:5.5,clicks:5,impressions:100 },
    { ...base,source:'gsc',observed_on:'2026-01-03',ranking_url:'https://example.test/b',position:null,average_position:8 },
    { ...base,source:'manual',observed_on:'2026-01-02',position:1,device:'mobile' },
    { ...base,source:'gsc',observed_on:'2026-01-02',position:null,average_position:6.7 },
    { ...base,source:'manual',observed_on:'2026-01-01',position:10 },
  ]
  const manual = rankSummary(keyword,history,'manual')
  const gsc = rankSummary(keyword,history,'gsc')
  assert.equal(manual.change,6)
  assert.equal(gsc.current,5.5)
  assert.equal(gsc.previous,6.7)
  assert.equal(gsc.competingUrls,2)
  assert.equal(ctr(gsc.latest),5)
  assert.equal(ctr(manual.latest),null)
})
