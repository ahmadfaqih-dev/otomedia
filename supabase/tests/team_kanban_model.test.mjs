import assert from 'node:assert/strict'
import test from 'node:test'
import { dueDay, isOverdue, taskProgress, visibleTasks, workload } from '../../src/lib/tasks/model.ts'

const due = '2026-12-09T16:59:59.999Z'
const time = Date.parse('2026-12-09T17:00:00Z')
const card = {
  title:'Create campaign briefing',description:'Check the creative assets',labels:['launch'],
  status:'todo',priority:2,category:'campaign',assignees:['one','two'],due_at:due,
  estimated_hours:3,actual_hours:1,
}
const emptyFilters = { q:'',status:'',assignee:'',priority:'',category:'',label:'',overdue:'' }

test('Overdue checks use the stored deadline instant and WIB display date', () => {
  assert.equal(dueDay(due),'2026-12-09')
  assert.equal(dueDay('2026-12-09T17:00:00.000Z'),'2026-12-10')
  assert.equal(isOverdue(card,time-1),false)
  assert.equal(isOverdue(card,time),true)
  assert.equal(isOverdue({ ...card,status:'done' },time),false)
  assert.equal(isOverdue({ ...card,due_at:null },time),false)
})

test('Search, My Tasks, and compound filters select the same records', () => {
  const second = { ...card,title:'Independent follow-up',description:'',labels:[],status:'done',assignees:['three'] }
  assert.deepEqual(visibleTasks([card,second],{ ...emptyFilters,q:'CREATIVE',label:'launch',overdue:'1' },time,'one',false),[card])
  assert.deepEqual(visibleTasks([card,second],emptyFilters,time,'three',true),[second])
  assert.deepEqual(visibleTasks([card,second],{ ...emptyFilters,status:'done',assignee:'one' },time,'one',false),[])
})

test('Checklist and workload count shared tasks separately for each assignee', () => {
  assert.deepEqual(taskProgress([{ completed_at:due },{ completed_at:null }]),{ total:2,completed:1 })
  const loads = workload([card,{ ...card,status:'done',estimated_hours:5,actual_hours:2 }],time)
  assert.deepEqual(loads.get('one'),{ open:1,overdue:1,estimate:3,unestimated:0,actual:3 })
  assert.deepEqual(loads.get('two'),loads.get('one'))
})
