// Run: node --test src/lib/roadmap/logic.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from './logic.ts'

const Q4 = R.makeQuarter(new Date('2026-12-01T12:00:00'))
const Q3 = R.makeQuarter(new Date('2026-08-15T12:00:00'))
const proj = (over = {}) => ({ id: 'P-1', name: 'Thing', state: 'started', kind: 'project', start: '2026-11-01', target: '2026-12-30', initiatives: ['2026 Q4'], url: 'https://linear.app/x', ...over })

test('quarter names match the Linear window initiatives', () => {
  assert.equal(Q4.qName, '2026 Q4'); assert.equal(Q3.qName, '2026 Q3')
})

test('a project qualifies when it is Planned / In progress / In testing / Completed, has both dates, and is in the quarter initiative', () => {
  assert.deepEqual(R.ruleMisses(proj(), Q4), [])
  assert.deepEqual(R.ruleMisses(proj({ state: 'planned' }), Q4), [])
  assert.deepEqual(R.ruleMisses(proj({ state: 'completed' }), Q4), [])
  assert.equal(R.hiddenReason(proj({ state: 'planned' }), null, Q4), '')
})

test('each missing condition is reported on its own', () => {
  assert.deepEqual(R.ruleMisses(proj({ state: 'backlog' }), Q4), ['Status is Backlog, not Planned, In progress, In testing or Completed'])
  assert.deepEqual(R.ruleMisses(proj({ state: 'canceled' }), Q4), ['Status is Canceled, not Planned, In progress, In testing or Completed'])
  assert.deepEqual(R.ruleMisses(proj({ state: 'planned', start: '' }), Q4), ['No start date'])
  assert.deepEqual(R.ruleMisses(proj({ start: '' }), Q4), ['No start date'])
  assert.deepEqual(R.ruleMisses(proj({ target: '' }), Q4), ['No target date'])
  assert.deepEqual(R.ruleMisses(proj({ start: '', target: '' }), Q4), ['No start or target date'])
  assert.deepEqual(R.ruleMisses(proj({ initiatives: ['2026 Q3'] }), Q4), ['Not in the 2026 Q4 initiative'])
  assert.deepEqual(R.ruleMisses(proj({ initiatives: [] }), Q4), ['Not in the 2026 Q4 initiative'])
  assert.deepEqual(R.ruleMisses(proj({ initiatives: ['2026 Backlog'] }), Q4), ['Not in the 2026 Q4 initiative'])
  assert.equal(R.ruleMisses(proj({ state: 'backlog', start: '', initiatives: [] }), Q4).length, 3)
})

test('the initiative is matched loosely on spacing and case, and follows the quarter being viewed', () => {
  assert.deepEqual(R.ruleMisses(proj({ initiatives: ['2026Q4'] }), Q4), [])
  assert.deepEqual(R.ruleMisses(proj({ initiatives: ['2026 q4'] }), Q4), [])
  assert.deepEqual(R.ruleMisses(proj({ initiatives: ['2026 Q3', '2026 Q4'] }), Q3), [])        // a project in both quarters shows in both
  assert.equal(R.hiddenReason(proj({ initiatives: ['2026 Q4'] }), null, Q3), 'rule')
})

test('next quarter: the window after the live quarter, across a year boundary, with its own initiative name', () => {
  const next = R.makeQuarter(Q4.qEnd)
  assert.equal(next.qName, '2027 Q1'); assert.equal(next.qLabel, 'Q1 2027')
  assert.deepEqual([next.qStart.getFullYear(), next.qStart.getMonth(), next.qEnd.getMonth()], [2027, 0, 3])
  assert.equal(R.makeQuarter(Q3.qEnd).qName, '2026 Q4')
})

test('the Next quarter option appears only once a project is tied to that initiative', () => {
  const v = R.emptyView()
  v.linear.set('P-1', proj({ initiatives: ['2026 Q4'] }))
  assert.equal(R.quarterHasProjects(v, '2027 Q1'), false)
  v.linear.set('P-2', proj({ id: 'P-2', state: 'backlog', start: '', target: '', initiatives: ['2027 Q1'] }))     // tied counts, even undated
  assert.equal(R.quarterHasProjects(v, '2027 Q1'), true)
  assert.equal(R.quarterHasProjects(v, '2027Q1'), true)
  assert.equal(R.tiedToQuarter(proj({ initiatives: ['2026 Q4', '2027 Q1'] }), '2027 Q1'), true)   // a carry-over is tied to both
})

test('a planned, dated project tied to next quarter shows in that view and not in the live one', () => {
  const next = R.makeQuarter(Q4.qEnd)
  const p = proj({ state: 'planned', start: '2027-01-12', target: '2027-02-20', initiatives: ['2027 Q1'] })
  assert.deepEqual(R.ruleMisses(p, next), [])
  assert.deepEqual(R.ruleMisses(p, Q4), ['Not in the 2026 Q4 initiative'])
})

test('quarterCheck reconciles the page against Linear: tied, shown, hidden; cancelled not counted', () => {
  const v = R.emptyView()
  v.linear.set('P-1', proj({ id: 'P-1' }))                                                   // shown
  v.linear.set('P-2', proj({ id: 'P-2', state: 'planned', start: '' }))                      // tied, hidden (no start)
  v.linear.set('P-3', proj({ id: 'P-3', state: 'canceled' }))                                // cancelled: not counted
  v.linear.set('P-4', proj({ id: 'P-4', initiatives: ['2026 Q3'] }))                         // another quarter: not counted
  v.linear.set('P-5', proj({ id: 'P-5' })); v.overrides.set('P-5', { id: 'P-5', hidden: true })   // tied, hidden by hand
  const c = R.quarterCheck(v, R.allProj(v, Q4), '2026 Q4')
  assert.deepEqual(c, { inLinear: 3, shown: 1, hidden: 2 })
  assert.deepEqual(R.quarterCheck(v, R.allProj(v, Q4), '2027 Q1'), { inLinear: 0, shown: 0, hidden: 0 })
})

test('Status this sprint: a project needs the quarter initiative AND an issue in the cycle; the rest are listed as left out', () => {
  const v = R.emptyView()
  v.linear.set('P-1', proj({ id: 'P-1', name: 'In Q4', initiatives: ['2026 Q4'] }))
  v.linear.set('P-2', proj({ id: 'P-2', name: 'Not in Q4', initiatives: ['2026 Q3'] }))
  v.linear.set('P-3', proj({ id: 'P-3', name: 'Backlog but in Q4', state: 'backlog', start: '', target: '', initiatives: ['2026 Q4'] }))
  const work = [{ id: 'P-1', name: 'In Q4' }, { id: 'P-2', name: 'Not in Q4' }, { id: 'P-3', name: 'Backlog but in Q4' }, { id: 'P-9', name: 'Not stored' }, { id: 'none', name: 'Not in a project' }]
  const s = R.sprintProjects(v, Q4, work)
  assert.deepEqual(s.shown.map(w => w.name), ['In Q4', 'Backlog but in Q4'])      // status and dates do not matter here, only initiative + cycle
  assert.deepEqual(s.left.map(w => w.name), ['Not in Q4', 'Not stored'])
  assert.deepEqual(R.sprintProjects(v, Q4, []), { shown: [], left: [] })
})

test('a project kept off the page can still be opened as a project, and the rule says why', () => {
  const v = R.emptyView()
  v.linear.set('P-3', proj({ id: 'P-3', state: 'backlog', initiatives: [] }))
  assert.equal(R.allProj(v, Q4).length, 0)
  const p = R.anyProj(v, Q4, 'P-3')
  assert.equal(p.id, 'P-3'); assert.ok(typeof p.status === 'string')
  assert.equal(R.anyProj(v, Q4, 'nope'), null)
  assert.equal(R.ruleMisses(p, Q4).length, 2)
})

test('running logs are exempt: they are ongoing and have no dates', () => {
  assert.deepEqual(R.ruleMisses(proj({ kind: 'bucket', state: 'planned', start: '', target: '', initiatives: [] }), Q4), [])
})

test('hiding by hand always wins; showing by hand beats the rule', () => {
  assert.equal(R.hiddenReason(proj(), { id: 'P-1', hidden: true }, Q4), 'hand')
  assert.equal(R.hiddenReason(proj(), { id: 'P-1', hidden: true, shown: true }, Q4), 'hand')
  assert.equal(R.hiddenReason(proj({ state: 'backlog' }), { id: 'P-1', shown: true }, Q4), '')
  assert.equal(R.hiddenReason(proj({ state: 'backlog' }), { id: 'P-1', hidden: false, shown: true }, Q4), '')
  assert.equal(R.hiddenReason(proj({ state: 'backlog' }), { id: 'P-1', team: 'pixie' }, Q4), 'rule')
})

test('hiddenProj lists what is kept off the page with the reason, sorted by name, and allProj leaves them out', () => {
  const v = R.emptyView()
  v.linear.set('P-1', proj({ id: 'P-1', name: 'Zeta' }))
  v.linear.set('P-2', proj({ id: 'P-2', name: 'Alpha', state: 'backlog', start: '' }))
  v.linear.set('P-3', proj({ id: 'P-3', name: 'Mid' }))
  v.overrides.set('P-3', { id: 'P-3', hidden: true })
  const h = R.hiddenProj(v, Q4)
  assert.deepEqual(h.map(x => [x.name, x.reason]), [['Alpha', 'rule'], ['Mid', 'hand']])
  assert.deepEqual(h[0].misses, ['Status is Backlog, not Planned, In progress, In testing or Completed', 'No start date'])
  assert.deepEqual(h[1].misses, [])
  assert.deepEqual(R.allProj(v, Q4).map(p => p.name), ['Zeta'])
  assert.deepEqual(R.allProj(v, Q3).map(p => p.name), [])                                       // none are in 2026 Q3
})
