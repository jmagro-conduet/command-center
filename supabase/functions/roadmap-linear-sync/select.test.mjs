// Run: node --test supabase/functions/roadmap-linear-sync/select.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from './logic.ts'

const q = L.quarterInfo(new Date('2026-12-01T15:00:00Z'))
const proj = (id, over = {}) => ({ id, slugId: id, name: id, url: '', statusName: 'Backlog', statusType: 'backlog', startDate: null, targetDate: null, createdAt: null, completedAt: null, canceledAt: null, lead: null, labels: [], initiatives: [], milestones: [], ...over })
const pick = (all, views) => L.selectProjects(all, new Map(), new Set(), new Set(), p => p.id, q, views).map(p => p.id)

test('a Planned, In Progress, In Testing or Completed project in an added initiative is stored whatever its dates; Backlog and Canceled are not', () => {
  const view = [{ id: 'i', name: '2027 Q1' }]
  const all = [
    proj('planned-in-view', { statusType: 'planned', statusName: 'Planned', initiatives: view }),
    proj('testing-in-view', { statusType: 'started', statusName: 'In Testing', initiatives: view }),
    proj('old-completed-in-view', { statusType: 'completed', statusName: 'Completed', completedAt: '2025-03-01T00:00:00Z', initiatives: view }),
    proj('backlog-in-view', { initiatives: view }),
    proj('canceled-in-view', { statusType: 'canceled', statusName: 'Canceled', initiatives: view }),
    proj('planned-elsewhere', { statusType: 'planned', statusName: 'Planned', initiatives: [{ id: 'j', name: '2027 Q2' }] }),
  ]
  const got = pick(all, new Set([L.norm('2027 Q1')]))
  assert.deepEqual(got.filter(id => id.endsWith('in-view')), ['planned-in-view', 'testing-in-view', 'old-completed-in-view'])
  assert.ok(!got.includes('backlog-in-view') && !got.includes('canceled-in-view'))
})

test('with no views added the old selection still applies; started and planned are always stored', () => {
  const all = [proj('b', { initiatives: [{ id: 'i', name: '2027 Q1' }] }), proj('s', { statusType: 'started', statusName: 'In Progress' }), proj('p', { statusType: 'planned', statusName: 'Planned' })]
  assert.deepEqual(pick(all, new Set()), ['s', 'p'])
  assert.deepEqual(pick(all), ['s', 'p'])
})

test('view names match loosely (spacing, case) and the Linear status name is stored on the project doc', () => {
  const all = [proj('x', { statusType: 'planned', statusName: 'Planned', initiatives: [{ id: 'i', name: '2027 Q1' }] })]
  assert.deepEqual(pick(all, new Set([L.norm('2027q1')])), ['x'])
  const d = L.buildProjectDoc(proj('y', { statusType: 'started', statusName: 'In Testing' }), 'P-1', undefined, undefined)
  assert.deepEqual([d.state, d.statusName], ['started', 'In Testing'])
})
