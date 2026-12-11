import assert from 'node:assert/strict'
import test from 'node:test'
import { calendarWindow, eventKey, eventsOn, mayDrop, shiftDay, validDay, wibDay, wibInput } from '../../src/lib/calendar/model.ts'

test('WIB midnight, leap dates and Monday-first week navigation', () => {
  assert.equal(wibDay('2026-12-09T17:00:00Z'),'2026-12-10')
  assert.equal(wibInput('2026-12-09T17:00:00Z'),'2026-12-10T00:00')
  assert.equal(validDay('2024-02-29'),true)
  assert.equal(validDay('2026-02-29'),false)
  assert.equal(shiftDay('2024-02-28',1),'2024-02-29')
  const week=calendarWindow('2026-12-27','week')
  assert.equal(week.first,'2026-12-21')
  assert.equal(week.until,'2026-12-28')
  assert.equal(week.days.length,7)
  assert.equal(calendarWindow('2026-12-31','day').next,'2027-01-01')
  const month=calendarWindow('2026-12-10','month')
  assert.equal(month.first,'2026-11-30')
  assert.equal(month.until,'2027-01-04')
  assert.equal(month.next,'2027-01-01')
})

test('Timed events overlap correctly and midnight end is exclusive', () => {
  const meeting={ starts_at:'2026-12-09T16:30:00Z',ends_at:'2026-12-09T17:00:00Z' }
  const spanning={ starts_at:'2026-12-09T16:40:00Z',ends_at:'2026-12-09T17:40:00Z' }
  const dayMarker={ starts_at:'2026-12-09T17:00:00Z',ends_at:null }
  assert.deepEqual(eventsOn([meeting,spanning,dayMarker],'2026-12-09'),[meeting,spanning])
  assert.deepEqual(eventsOn([meeting,spanning,dayMarker],'2026-12-10'),[spanning,dayMarker])
})

test('Source identity and rescheduling rule are independent of day tiles', () => {
  assert.notEqual(eventKey({ kind:'campaign_start',id:'same-record' }),eventKey({ kind:'campaign_end',id:'same-record' }))
  const event={ kind:'social',starts_at:'2026-12-09T16:30:00Z',movable:true }
  assert.equal(mayDrop(event,'2026-12-08','2026-12-09'),false)
  assert.equal(mayDrop(event,'2026-12-09','2026-12-09'),false)
  assert.equal(mayDrop(event,'2026-12-10','2026-12-09'),true)
  assert.equal(mayDrop({ ...event,movable:false },'2026-12-10','2026-12-09'),false)
})
