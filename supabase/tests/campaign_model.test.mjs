import assert from 'node:assert/strict'
import test from 'node:test'
import { budgetMetrics, campaignLanding, campaignPerformance, productionProgress, suggestedKpis } from '../../src/lib/campaigns.ts'
import { campaignInput } from '../../src/lib/campaign-validation.ts'

test('production progress counts only Done and handles no linked tasks', () => {
  assert.deepEqual(productionProgress(['done','approved','review']), { done:1,total:3,percent:100/3 })
  assert.deepEqual(productionProgress([]), { done:0,total:0,percent:null })
})

test('budget preserves zero and negative remaining balances', () => {
  assert.deepEqual(budgetMetrics(100,150), { remaining:-50,utilization:150 })
  assert.deepEqual(budgetMetrics(0,0), { remaining:0,utilization:null })
  assert.deepEqual(budgetMetrics(100,null), { remaining:null,utilization:null })
})

test('performance separates missing data, observed zero, and target direction', () => {
  const kpis = suggestedKpis.map(row => row.name === 'Website traffic' ? { ...row, actual:100 } :
    row.name === 'Leads' ? { ...row, actual:10,target:20 } : row.name === 'Cost per lead' ? { ...row,target:100 } : row)
  const rows = campaignPerformance({kpis,kpis_configured:true,planned_budget:2000,actual_spending:1000},0)
  const byName = name => rows.find(row => row.name === name)
  assert.equal(byName('Published content').actual,0)
  assert.equal(byName('Reach').actual,null)
  assert.equal(byName('Leads').met,false)
  assert.equal(byName('Leads').percentOfTarget,50)
  assert.equal(byName('Conversion rate').actual,10)
  assert.equal(byName('Cost per lead').actual,100)
  assert.equal(byName('Cost per lead').met,true)
  assert.equal(byName('Budget utilization').actual,50)
  assert.deepEqual(campaignPerformance({kpis:[],kpis_configured:true,planned_budget:null,actual_spending:null},null),[])
})

test('campaign form validates dates, spending, URLs, and UTM query escaping', () => {
  const form = new FormData()
  for (const [field,value] of Object.entries({
    name:'Brand launch',owner_id:'7d000000-0000-0000-0000-000000000001',starts_on:'2030-01-10',
    status:'active',landing_page:'https://example.invalid/?ref=a',utm_source:'Social Media',actual_spending:'0',
  })) form.set(field,value)
  const campaign = campaignInput(form)
  assert.equal(campaign.actual_spending,0)
  assert.equal(campaign.planned_budget,null)
  assert.equal(campaignLanding(campaign),'https://example.invalid/?ref=a&utm_source=Social+Media')
  form.set('ends_on','2030-01-09')
  assert.throws(() => campaignInput(form),/valid campaign dates/)
  form.delete('ends_on')
  form.set('landing_page','javascript:alert(1)')
  assert.throws(() => campaignInput(form),/HTTP or HTTPS/)
})
