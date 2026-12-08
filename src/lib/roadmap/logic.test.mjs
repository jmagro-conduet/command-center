// Run: node --test src/lib/roadmap/logic.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from './logic.ts'

const Q4 = R.makeQuarter(new Date('2026-12-01T12:00:00'))
const proj = (over = {}) => ({ id: 'P-1', name: 'Thing', state: 'started', statusName: 'In Progress', kind: 'project', start: '2026-11-01', target: '2026-12-30', initiatives: ['2026 Q4'], url: 'https://linear.app/x', ...over })
const viewOf = (...ps) => { const v = R.emptyView(); ps.forEach(p => v.linear.set(p.id, p)); return v }

test('the rule: in the initiative being viewed AND Planned, In Progress, In Testing or Completed AND a start and a target date', () => {
  const v = viewOf(
    proj({ id: 'a', name: 'In Progress' }), proj({ id: 'a2', name: 'In Testing', statusName: 'In Testing' }),
    proj({ id: 'p', name: 'Planned dated', state: 'planned', statusName: 'Planned' }), proj({ id: 'x', name: 'Completed', state: 'completed', statusName: 'Completed' }),
    proj({ id: 'n1', name: 'Planned no dates', state: 'planned', statusName: 'Planned', start: '', target: '' }),
    proj({ id: 'n2', name: 'No target', start: '2026-11-01', target: '' }), proj({ id: 'n3', name: 'No start', start: '', target: '2026-12-30' }),
    proj({ id: 'n4', name: 'Completed no target', state: 'completed', statusName: 'Completed', target: '' }),
    proj({ id: 'b', name: 'Backlog', state: 'backlog', statusName: 'Backlog' }), proj({ id: 'c', name: 'Cancelled', state: 'canceled', statusName: 'Canceled' }),
    proj({ id: 'd', name: 'Other quarter', initiatives: ['2026 Q3'] }), proj({ id: 'e', name: 'No initiative', initiatives: [] }))
  assert.deepEqual(R.allProj(v, Q4, '2026 Q4').map(p => p.name), ['In Progress', 'In Testing', 'Planned dated', 'Completed'])
  assert.deepEqual(R.allProj(v, Q4, '2026 Q3').map(p => p.name), ['Other quarter'])
  assert.deepEqual(R.allProj(v, Q4, '2027 Q1'), [])
  assert.deepEqual(R.SHOWN_STATES, ['planned', 'started', 'completed'])
  assert.equal(R.hasDates({ start: ' ', target: '2026-12-30' }), false); assert.equal(R.hasDates({ start: '2026-11-01', target: '2026-12-30' }), true)
})

test('initiative names match loosely on spacing and case', () => {
  assert.equal(R.tiedToInitiative(proj({ initiatives: ['2026Q4'] }), '2026 Q4'), true)
  assert.equal(R.tiedToInitiative(proj({ initiatives: ['2026 q4'] }), '2026 Q4'), true)
  assert.equal(R.tiedToInitiative(proj({ initiatives: ['2026 Q3', '2026 Q4'] }), '2026 Q4'), true)       // a carry-over is in both
  assert.equal(R.tiedToInitiative(proj({ initiatives: ['2026 Backlog'] }), '2026 Q4'), false)
  assert.equal(R.tiedToInitiative(proj({ initiatives: undefined }), '2026 Q4'), false)
})

test('initiative options: every name found in Linear data, newest quarter first, then the rest A to Z, no duplicates', () => {
  const v = viewOf(proj({ id: 'a', initiatives: ['2026 Q4', 'Voice'] }), proj({ id: 'b', initiatives: ['2026 Q3', '2027 Q1', '2026 Q4'] }))
  v.initiatives.set('i1', { id: 'i1', name: 'Platform' }); v.initiatives.set('i2', { id: 'i2', name: '2025 Q4' })
  assert.deepEqual(R.initiativeOptions(v), ['2027 Q1', '2026 Q4', '2026 Q3', '2025 Q4', 'Platform', 'Voice'])
  assert.deepEqual(R.initiativeOptions(R.emptyView()), [])
})

test('the window to draw: a quarter initiative is that quarter, anything else spans its own projects', () => {
  const today = new Date('2026-12-01T09:00:00')
  const q1 = R.quarterForInitiative('2027 Q1', today, [])
  assert.deepEqual([q1.qName, q1.qLabel, q1.qStart.getFullYear(), q1.qStart.getMonth(), q1.qEnd.getMonth()], ['2027 Q1', 'Q1 2027', 2027, 0, 3])
  assert.equal(q1.today.getFullYear(), 2026)                                    // today stays the real today
  assert.equal(R.quarterForInitiative('2026Q4', today, []).qName, '2026 Q4')
  const g = R.quarterForInitiative('Voice', today, [{ start: '2026-10-20', target: '2026-12-05' }, { start: '2027-01-10', target: '2027-02-14' }])
  assert.deepEqual([g.qName, g.qLabel, g.qStart.getMonth(), g.qEnd.getFullYear(), g.qEnd.getMonth()], ['Voice', 'Voice', 9, 2027, 2])
  const none = R.quarterForInitiative('Voice', today, [{ start: '', target: '' }])
  assert.deepEqual([none.qName, none.qStart.getMonth()], ['Voice', 9])                  // falls back to the quarter we are in
  assert.equal(R.quarterName(today), '2026 Q4')
})

test('Status this sprint: only the projects being shown, and issues with no project are dropped', () => {
  const work = [{ id: 'P-1', name: 'a' }, { id: 'P-2', name: 'b' }, { id: 'none', name: 'Not in a project' }, { id: 'P-9', name: 'c' }]
  assert.deepEqual(R.sprintProjects([{ id: 'P-1' }, { id: 'P-9' }], work).map(w => w.name), ['a', 'c'])
  assert.deepEqual(R.sprintProjects([], work), [])
})

const rowsOf = (...names) => R.buildRows(names.map((name, i) => ({ ...proj({ id: 'P-' + i, name, start: '2026-11-0' + (i % 9 + 1) }), status: 'on', team: 'raphie', trackFrom: 'linear', track: 'core', milestones: [], done: 1, open: 1 })))

test('rows: projects that share a name are nested under it; a project that names it joins too', () => {
  const rows = rowsOf('Modo: KB connector', 'Modo QA Feedback Post-Go Live', 'Modo and BetSaracen: shared ticket categories', 'Global Toolchain on Modo', 'Katie and Andrew onboarding', 'Outcome Tracking')
  const modo = rows.find(r => r.kind === 'group')
  assert.equal(modo.name, 'Modo'); assert.equal(modo.members.length, 4)
  assert.deepEqual(rows.filter(r => r.depth === 1).map(r => r.name).sort(), ['Global Toolchain on Modo', 'Modo QA Feedback Post-Go Live', 'Modo and BetSaracen: shared ticket categories', 'Modo: KB connector'])
  assert.deepEqual(rows.filter(r => r.depth === 0 && r.kind === 'project').map(r => r.name).sort(), ['Katie and Andrew onboarding', 'Outcome Tracking'])
  assert.equal(rows.length, 1 + 4 + 2)
})

test('rows: no catch-all. Singles stay single, shared verbs and the company name do not make a family, one Modo project is just a project', () => {
  const rows = rowsOf('Improve Playbook Retrieval', 'Improve Latency', 'Raphie reaching out', 'Raphie context sync', 'Modo: KB connector', 'Soaring Eagle - POC')
  assert.deepEqual(rows.map(r => r.kind), ['project', 'project', 'project', 'project', 'project', 'project'])
  assert.ok(!rows.some(r => /other/i.test(r.name)))
  assert.equal(rows.length, 6)
})

test('rows: a family carries the span, the worst status, the summed counts and every milestone of its members', () => {
  const mk = (id, name, start, target, status, done, open, ms) => ({ ...proj({ id, name, start, target }), status, team: 'raphie', trackFrom: 'linear', track: 'ops', milestones: ms, done, open })
  const rows = R.buildRows([mk('1', 'Modo A', '2026-11-05', '2026-12-01', 'on', 2, 1, [{ name: 'm1', target: '2026-11-20', progress: 50 }]), mk('2', 'Modo B', '2026-10-10', '2026-12-20', 'off', 3, 4, [])])
  const g = rows[0]
  assert.deepEqual([g.kind, g.start, g.target, g.status, g.done, g.open, g.track, g.milestones.length], ['group', '2026-10-10', '2026-12-20', 'off', 5, 5, 'ops', 1])
  assert.deepEqual(rows.slice(1).map(r => r.name), ['Modo B', 'Modo A'])                  // members ordered by start
})

test('Board columns are Linear statuses: its own names, in its order, custom ones placed by type', () => {
  const P = [proj({ id: '1', state: 'completed', statusName: 'Completed' }), proj({ id: '2', state: 'started', statusName: 'In Testing' }), proj({ id: '3', state: 'started', statusName: 'In Progress' }),
    proj({ id: '4', state: 'planned', statusName: 'Planned' }), proj({ id: '5', state: 'backlog', statusName: 'Backlog' }), proj({ id: '6', state: 'canceled', statusName: 'Canceled' })]
  assert.deepEqual(R.statusColumns(P), ['Backlog', 'Planned', 'In Progress', 'In Testing', 'Completed', 'Canceled'])
  assert.deepEqual(R.statusColumns([proj({ id: '3', state: 'started', statusName: 'In Progress' })]), ['In Progress'])
  assert.deepEqual(R.statusColumns([]), [])
  // a project the sync has not re-stamped yet has no status name: fall back to its type
  assert.equal(R.statusName({ state: 'started' }), 'In Progress'); assert.equal(R.statusName({ state: 'planned', statusName: '' }), 'Planned')
  assert.equal(R.statusName({ state: 'backlog', statusName: 'On Hold' }), 'On Hold')
})

test('effort 0 means no dev effort: it scores as if it were 0.5, and a negative effort still does not score', () => {
  const base = { reach: 10, impact: 3, conf: 100 }
  assert.equal(R.NO_DEV_EFFORT, 0.5)
  assert.equal(R.riceScore({ ...base, effort: 0 }), 60)          // 10 x 3 x 1 / 0.5
  assert.equal(R.riceScore({ ...base, effort: 0 }), R.riceScore({ ...base, effort: 0.5 }))
  assert.equal(R.riceScore({ ...base, effort: 2 }), 15)          // real effort divides as before
  assert.equal(R.riceScore({ ...base, effort: -1 }), null)
  assert.equal(R.riceScore({ ...base, effort: null }), null)     // not estimated is still not scored
})

test('ideas marked done are listed newest first, with where they came from; plain shipped Board items are not', () => {
  const v = R.emptyView()
  v.items.set('a', { id: 'a', title: 'Older', horizon: 'shipped', doneAt: '2026-12-01T10:00:00.000Z', doneFrom: 'next', submittedBy: 'a@b.co' })
  v.items.set('b', { id: 'b', title: 'Newer', horizon: 'shipped', doneAt: '2026-12-05T10:00:00.000Z' })
  v.items.set('c', { id: 'c', title: 'Board item', horizon: 'shipped' })
  v.items.set('d', { id: 'd', title: 'Reopened', horizon: 'idea', doneAt: null })
  assert.deepEqual(R.doneIdeas(v).map(d => [d.id, d.from, d.by]), [['b', 'idea', ''], ['a', 'next', 'a@b.co']])
  assert.equal(R.candidates(v).length, 1)                        // a done idea leaves Future Focus; the reopened one is back
})

test('RICE score counts reach as its bucket (1, 3, 7 or 10), so a number typed earlier scores as the pick it falls in', () => {
  const base = { impact: 2, conf: 100, effort: 2 }
  assert.equal(R.riceScore({ ...base, reach: 3 }), 3)           // 3 x 2 x 1 / 2
  assert.equal(R.riceScore({ ...base, reach: 4 }), 3)           // 4 snaps to a few (3)
  assert.equal(R.riceScore({ ...base, reach: 6 }), 7)           // 6 snaps to most (7)
  assert.equal(R.riceScore({ ...base, reach: 10 }), 10)
  assert.equal(R.riceScore({ ...base, reach: 0 }), null)        // nothing reached is not scored
  assert.equal(R.riceScore({ ...base, reach: null }), null)
})
