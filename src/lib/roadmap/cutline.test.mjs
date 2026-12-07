// Run: node --test src/lib/roadmap/cutline.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as X from './cutline.ts'

// Ranked best first: two must haves, then by score, then unscored.
const R = (key, score, effort, must = false) => ({ key, must, score, effort })
const ranked = () => [R('m1', null, 4, true), R('a', 9, 3), R('b', 7, 5), R('c', 5, 2), R('d', 3, 6), R('u1', null, null), R('u2', null, 2)]
const keys = list => list.map(r => r.key)

test('until anyone moves anything, the line is a count of slots down the ranking; must haves count and are always above', () => {
  const s = X.splitCut(ranked(), undefined, 3)
  assert.deepEqual(keys(s.above), ['m1', 'a', 'b']); assert.deepEqual(keys(s.below), ['c', 'd', 'u1', 'u2'])
  assert.equal(s.manual, false); assert.equal(s.movedAbove.size + s.movedBelow.size, 0)
  assert.deepEqual(keys(X.splitCut(ranked(), null, 0).above), ['m1'])                  // must have is above even with zero slots
  assert.deepEqual(keys(X.splitCut(ranked(), undefined, 99).above), ['m1', 'a', 'b', 'c', 'd'])   // unscored ideas never fill a slot by themselves
})

test('once an idea has been moved, the committed list is explicit: any idea can be above, whatever its score', () => {
  const s = X.splitCut(ranked(), ['a', 'u1'], 99)
  assert.deepEqual(keys(s.above), ['m1', 'a', 'u1']); assert.equal(s.manual, true)
  assert.deepEqual(keys(s.below), ['b', 'c', 'd', 'u2'])
  assert.deepEqual([...s.movedAbove], ['u1'])                    // 3 above by hand: ranking alone would have been m1, a, b
  assert.deepEqual([...s.movedBelow], ['b'])
  assert.deepEqual(keys(X.splitCut(ranked(), [], 3).above), ['m1'])   // an empty list is still manual: everything but must haves waits
})

test('moving an idea across the line writes the new committed list, starting from where the line is now', () => {
  assert.deepEqual(X.moveAcross(ranked(), undefined, 3, 'd', 'above'), ['a', 'b', 'd'])          // first move materialises the auto line, then adds d
  assert.deepEqual(X.moveAcross(ranked(), undefined, 3, 'a', 'below'), ['b'])
  assert.deepEqual(X.moveAcross(ranked(), ['a', 'b'], 0, 'a', 'above'), ['a', 'b'])              // already above: no duplicate
  assert.deepEqual(X.moveAcross(ranked(), ['a', 'b'], 0, 'c', 'below'), ['a', 'b'])              // already below: unchanged
  assert.deepEqual(X.moveAcross(ranked(), ['a'], 0, 'u2', 'above'), ['a', 'u2'])                 // an unscored idea can be committed on purpose
})

test('Fewer drops the lowest-ranked committed idea, More brings the best-ranked waiting one; must haves never drop', () => {
  assert.deepEqual(X.stepLine(ranked(), undefined, 3, 'fewer'), ['a'])                // m1 stays, b drops
  assert.deepEqual(X.stepLine(ranked(), undefined, 3, 'more'), ['a', 'b', 'c'])
  assert.equal(X.stepLine(ranked(), ['a'], 1, 'fewer').length, 0)
  assert.equal(X.stepLine([R('m1', null, 4, true)], undefined, 1, 'fewer'), null)    // only a must have above: nothing to drop
  assert.equal(X.stepLine([R('a', 5, 1)], ['a'], 1, 'more'), null)                  // nothing waiting
})

test('effort above the line against capacity: left, over, unsized and the bar', () => {
  const above = [R('m1', null, 4, true), R('a', 9, 3), R('u1', null, null)]
  assert.deepEqual(X.capacitySummary(above, 10), { used: 7, unsized: 1, capacity: 10, left: 3, over: 0, pct: 70 })
  assert.deepEqual(X.capacitySummary(above, 6), { used: 7, unsized: 1, capacity: 6, left: 0, over: 1, pct: 100 })
  assert.deepEqual(X.capacitySummary(above, null), { used: 7, unsized: 1, capacity: null, left: null, over: 0, pct: 0 })
  assert.deepEqual(X.capacitySummary([R('x', 1, 2.5), R('y', 1, 0.25)], 3), { used: 2.75, unsized: 0, capacity: 3, left: 0.25, over: 0, pct: 92 })
  assert.deepEqual(X.capacitySummary([], 8), { used: 0, unsized: 0, capacity: 8, left: 8, over: 0, pct: 0 })
})

test('running effort shows where the line runs out of room', () => {
  assert.deepEqual(X.runningEffort([R('m1', null, 4, true), R('a', 9, 3), R('u1', null, null), R('b', 7, 5)]), [4, 7, 7, 12])
  assert.deepEqual(X.runningEffort([]), [])
})

test('moving something over the line changes the overage straight away', () => {
  const cap = 10
  const before = X.splitCut(ranked(), undefined, 2)                                   // m1 (4) + a (3) = 7
  assert.equal(X.capacitySummary(before.above, cap).over, 0)
  const next = X.moveAcross(ranked(), undefined, 2, 'd', 'above')                     // + d (6) = 13
  const after = X.splitCut(ranked(), next, 0)
  assert.deepEqual(X.capacitySummary(after.above, cap), { used: 13, unsized: 0, capacity: 10, left: 0, over: 3, pct: 100 })
})
