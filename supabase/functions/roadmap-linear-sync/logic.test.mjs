// Run: node --test supabase/functions/roadmap-linear-sync/logic.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from './logic.ts'

const issue = (over = {}) => ({ projectId: 'u1', statusName: 'In Progress', statusType: 'started', assignee: null, completedAt: null, labels: [], cycleNumber: 47, ...over })
const proj = id => ({ u1: { id: 'P-1', name: 'Modo: KB connector' }, u2: { id: 'P-2', name: 'Global Toolchain on Modo' } })[id] || null
const pix = { name: 'Jono', email: 'jono@pixielabs.io' }, tucker = { name: 'Tucker', email: 'tucker@raphie.com' }, gould = { name: 'Alexander Gould', email: 'alex@x.com' }

test('only the active cycle counts: other cycles and unscheduled issues are left out', () => {
  const rows = L.cycleWork([issue(), issue({ cycleNumber: 46 }), issue({ cycleNumber: null }), issue({ cycleNumber: 48 })], 47, proj)
  assert.equal(rows.length, 1); assert.equal(rows[0].open, 1)
})

test('issues are bucketed per project: done, open, in progress, blocked; cancelled and duplicates are ignored', () => {
  const rows = L.cycleWork([
    issue({ statusName: 'Done', statusType: 'completed' }), issue({ statusName: 'Deployed', statusType: 'completed' }),
    issue({ statusName: 'In Progress' }), issue({ statusName: 'In Code Review' }), issue({ statusName: 'Backlog', statusType: 'backlog' }),
    issue({ statusName: 'Blocked External', statusType: 'started' }),
    issue({ statusName: 'Canceled', statusType: 'canceled' }), issue({ statusName: 'Duplicate', statusType: 'canceled' }),
  ], 47, proj)
  assert.deepEqual([rows[0].done, rows[0].open, rows[0].inProgress, rows[0].blocked], [2, 4, 2, 1])
})

test('the delivery team comes from who the cycle issues are assigned to; no assignee means none', () => {
  const rows = L.cycleWork([
    issue({ assignee: pix }), issue({ assignee: pix }), issue({ assignee: tucker }),
    issue({ projectId: 'u2', assignee: gould }), issue({ projectId: 'u3' }),
  ], 47, proj)
  const by = Object.fromEntries(rows.map(r => [r.name, r.team]))
  assert.equal(by['Modo: KB connector'], 'pixie'); assert.equal(by['Global Toolchain on Modo'], 'everyday'); assert.equal(by['Not in a project'], 'none')
})

test('issues with no project, or a project we cannot place, group under Not in a project', () => {
  const rows = L.cycleWork([issue({ projectId: null }), issue({ projectId: 'unknown' })], 47, proj)
  assert.deepEqual(rows.map(r => [r.id, r.name, r.open]), [['none', 'Not in a project', 2]])
})

test('no active cycle means no work; rows are sorted by name; the cycle doc carries them', () => {
  assert.deepEqual(L.cycleWork([issue()], null, proj), [])
  assert.deepEqual(L.cycleWork([issue()], undefined, proj), [])
  const rows = L.cycleWork([issue({ projectId: 'u2' }), issue()], 47, proj)
  assert.deepEqual(rows.map(r => r.name), ['Global Toolchain on Modo', 'Modo: KB connector'])
  const c = L.cycleDoc({ number: 47, startsAt: '2026-11-30T00:00:00.000Z', endsAt: '2026-12-14T00:00:00.000Z', issueCountHistory: [23, 29], completedIssueCountHistory: [7, 12] }, rows)
  assert.deepEqual([c.number, c.start, c.end, c.issues, c.done, c.work.length], [47, '2026-11-30', '2026-12-13', 29, 12, 2])
  assert.equal(L.cycleDoc(null), null)
  assert.deepEqual(L.cycleDoc({ number: 1, startsAt: '2026-11-30T00:00:00.000Z', endsAt: '2026-12-14T00:00:00.000Z', issueCountHistory: [], completedIssueCountHistory: [] }).work, [])
})
