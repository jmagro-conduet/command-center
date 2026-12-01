// Run: node --test src/lib/roadmap/intake.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as I from './intake.ts'

const full = () => ({
  problem: 'Operators escalate every failed deposit by hand.', painFreq: 'Daily', painScale: '40 tickets a week', painCost: '10 agent hours a week',
  askerType: 'client', askerName: 'MODO', evidence: 'Zendesk tag deposit-failed, 3 calls',
  jtbdWhen: 'a deposit fails', jtbdWho: 'player', jtbdJob: 'see why it failed', jtbdOutcome: 'retry without contacting support',
  solution: 'Show the failure reason and a retry link in chat.', impactLevel: 'high', impactLever: 'retention', track: 'inbound',
})

test('a complete submission has nothing missing', () => {
  assert.deepEqual(I.missingIntake(full()), [])
})

test('an empty form lists every field still to fill, in form order (player/operator defaults to operator)', () => {
  const m = I.missingIntake(I.emptyIntake())
  assert.equal(m.length, 14)
  assert.equal(m[0].key, 'problem'); assert.equal(m[m.length - 1].key, 'track')
  assert.equal(m.some(x => x.key === 'jtbdWho'), false)
  assert.equal(I.missingIntake(null).length, 15)       // nothing at all, not even the default
})

test('thin or whitespace-only answers do not count; unknown picker values do not count', () => {
  assert.deepEqual(I.missingIntake({ ...full(), problem: '   ' }).map(x => x.key), ['problem'])
  assert.deepEqual(I.missingIntake({ ...full(), problem: 'too short' }).map(x => x.key), ['problem'])
  assert.deepEqual(I.missingIntake({ ...full(), evidence: 'n/a' }).map(x => x.key), ['evidence'])
  assert.deepEqual(I.missingIntake({ ...full(), track: 'T9' }).map(x => x.key), ['track'])
  assert.deepEqual(I.missingIntake({ ...full(), impactLevel: 'huge', askerType: 'friend' }).map(x => x.key), ['askerType', 'impactLevel'])
})

test('the customer story sentence follows the framework wording', () => {
  assert.equal(I.jtbdSentence(full()), 'When a deposit fails, a player wants to see why it failed, so they can retry without contacting support.')
  assert.equal(I.jtbdSentence({ ...full(), jtbdWho: 'operator', jtbdWhen: 'a deposit fails. ' }), 'When a deposit fails, an operator wants to see why it failed, so they can retry without contacting support.')
  assert.equal(I.jtbdSentence(I.emptyIntake()), '')
})

test('the stored idea document is trimmed, carries the story and the submitter', () => {
  const d = I.ideaDoc({ ...full(), problem: '  Operators escalate every failed deposit by hand.  ' }, '  Deposit retry  ', 'a@b.co', '2026-12-01T10:00:00.000Z', 1040)
  assert.equal(d.title, 'Deposit retry'); assert.equal(d.horizon, 'idea'); assert.equal(d.submittedBy, 'a@b.co'); assert.equal(d.order, 1040)
  assert.equal(d.intake.problem, 'Operators escalate every failed deposit by hand.')
  assert.ok(String(d.story).startsWith('When a deposit fails'))
  assert.deepEqual(Object.keys(d.intake).sort(), Object.keys(I.emptyIntake()).sort())
  assert.equal(I.ideaDoc(full(), 'x', null, 'n', 1).submittedBy, '')
})

test('capacity is engineers x sprints, only when both are positive numbers', () => {
  assert.equal(I.capacityOf(4, 6), 24); assert.equal(I.capacityOf('2.5', '6'), 15)
  assert.equal(I.capacityOf(0, 6), null); assert.equal(I.capacityOf('', 6), null); assert.equal(I.capacityOf(3, undefined), null); assert.equal(I.capacityOf('x', 6), null)
})

test('effort above the line sums sized rows and counts unsized ones', () => {
  const rows = [{ effort: 4 }, { effort: null }, { effort: 2.5 }, { effort: 10 }]
  assert.deepEqual(I.effortAbove(rows, 3), { used: 6.5, unsized: 1 })
  assert.deepEqual(I.effortAbove(rows, 0), { used: 0, unsized: 0 })
  assert.deepEqual(I.effortAbove(rows, 99), { used: 16.5, unsized: 1 })
})
