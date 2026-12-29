// Run: node --test src/lib/
import test from 'node:test'
import assert from 'node:assert/strict'
import * as Q from '../../../supabase/functions/_shared/quarters.ts'
import * as R from './logic.ts'
import * as S from '../../../supabase/functions/roadmap-linear-sync/logic.ts'

const at = d => new Date(d + 'T12:00:00')
const day = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('-')

test('2026 Q4 runs to 10 January 2027 and 2027 Q1 starts the next day', () => {
  for (const d of ['2026-10-01', '2026-12-31', '2027-01-01', '2027-01-10']) assert.equal(Q.quarterOf(d).id, '2026-Q4', d)
  assert.equal(Q.quarterOf('2027-01-11').id, '2027-Q1')
  assert.deepEqual(Q.spanOf(2026, 4), { year: 2026, q: 4, id: '2026-Q4', start: '2026-10-01', end: '2027-01-10', extended: true })
  assert.deepEqual(Q.spanOf(2027, 1), { year: 2027, q: 1, id: '2027-Q1', start: '2027-01-11', end: '2027-03-31', extended: false })
})

test('other quarters are the calendar', () => {
  assert.deepEqual([Q.quarterOf('2026-09-30').id, Q.spanOf(2026, 3).end], ['2026-Q3', '2026-09-30'])
  assert.deepEqual([Q.quarterOf('2027-04-01').id, Q.spanOf(2027, 2).start, Q.spanOf(2028, 1).start], ['2027-Q2', '2027-04-01', '2028-01-01'])
})

test('the page treats early January as Q4 2026', () => {
  const q = R.makeQuarter(at('2027-01-05'))
  assert.deepEqual([q.qName, q.qLabel, day(q.qStart), day(q.qEnd), q.runsTo], ['2026 Q4', 'Q4 2026', '2026-10-1', '2027-1-11', '2027-01-10'])
  assert.equal(R.quarterName(at('2027-01-10')), '2026 Q4')
  assert.equal(R.quarterName(at('2027-01-11')), '2027 Q1')
  assert.equal(R.qidOf(at('2027-01-03')), '2026-Q4')
  assert.equal(R.prevQid(at('2027-01-03')), '2026-Q3')
  assert.equal(R.prevQid(at('2027-01-11')), '2026-Q4')
  assert.equal(R.makeQuarter(at('2026-09-01')).runsTo, undefined)
})

test('named quarter initiatives get their own window', () => {
  const q4 = R.quarterForInitiative('2026 Q4', at('2027-01-05'), [])
  assert.deepEqual([q4.qName, day(q4.qStart), day(q4.qEnd)], ['2026 Q4', '2026-10-1', '2027-1-11'])
  const q1 = R.quarterForInitiative('2027 Q1', at('2027-01-05'), [])
  assert.deepEqual([q1.qName, day(q1.qStart), day(q1.qEnd)], ['2027 Q1', '2027-1-11', '2027-4-1'])
})

test('a 10 January target is not overdue while the quarter is still running', () => {
  const p = { state: 'started', start: '2026-12-15', target: '2027-01-10', done: 3, open: 1, inProgress: 1 }
  const [status] = R.projectStatus(p, R.makeQuarter(at('2027-01-10')))
  assert.notEqual(status, 'off')
  assert.equal(R.projectStatus(p, R.makeQuarter(at('2027-01-12')))[0], 'off')
})

test('the default view stays on the last planned quarter until the new one has dated projects', () => {
  const proj = (id, init, extra = {}) => [id, { id, name: id, initiatives: [init], state: 'started', start: '2026-12-01', target: '2027-01-10', ...extra }]
  const only4 = new Map([proj('a', '2026 Q4')])
  assert.equal(R.defaultViewName(only4, at('2027-01-10')), '2026 Q4')
  assert.equal(R.defaultViewName(only4, at('2027-01-11')), '2026 Q4')
  const undated = new Map([proj('a', '2026 Q4'), proj('b', '2027 Q1', { start: '', target: '' })])
  assert.equal(R.defaultViewName(undated, at('2027-01-12')), '2026 Q4')
  const planned = new Map([proj('a', '2026 Q4'), proj('b', '2027 Q1', { start: '2027-01-11', target: '2027-03-01' })])
  assert.equal(R.defaultViewName(planned, at('2027-01-12')), '2027 Q1')
  assert.equal(R.defaultViewName(new Map(), at('2027-01-12')), '2027 Q1')
})

test('the Linear sync keeps counting Q4 until 10 January, in Eastern time', () => {
  assert.deepEqual(S.quarterInfo(new Date('2027-01-05T15:00:00Z')), { qStart: '2026-10-01', prevQStart: '2026-07-01', windowName: '2026 Q4' })
  assert.deepEqual(S.quarterInfo(new Date('2027-01-11T03:00:00Z')), { qStart: '2026-10-01', prevQStart: '2026-07-01', windowName: '2026 Q4' })   // still 10 Jan in New York
  assert.deepEqual(S.quarterInfo(new Date('2027-01-11T15:00:00Z')), { qStart: '2027-01-11', prevQStart: '2026-10-01', windowName: '2027 Q1' })
})
