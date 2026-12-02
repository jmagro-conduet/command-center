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

const briefIn = (over = {}) => ({
  title: 'Deposit retry', list: 'Idea', submittedBy: 'a@b.co', added: '1 Dec 2026', intake: full(), story: '', note: '',
  labels: { asker: 'Client', impact: 'High', lever: 'Retention', track: 'T1 Inbound CS', riceImpact: '2 · High', mustAlign: '' },
  rice: { reach: 3, impact: 2, conf: 80, effort: 4, reachNote: 'MODO, SE', mustHave: false }, score: 1.2, rank: 3, total: 39, ...over,
})

test('brief: a complete, scored idea has nothing open and carries the submitted fields', () => {
  const b = I.buildBrief(briefIn())
  assert.deepEqual(b.open, [])
  assert.equal(b.sections[0].text, 'Operators escalate every failed deposit by hand.')
  assert.deepEqual(b.sections[0].rows.map(r => r[0]), ['Felt by', 'How often', 'Touches', 'Costs today'])
  assert.deepEqual(b.sections[0].rows[0], ['Felt by', 'Players'])
  assert.ok(b.sections.find(s => s.h === 'Customer story').text.startsWith('When a deposit fails'))
  const sc = Object.fromEntries(b.sections.find(s => s.h === 'Scoring and sizing').rows)
  assert.equal(sc.Reach, '3 of 10 operators (MODO, SE)'); assert.equal(sc.Confidence, '80%'); assert.equal(sc.Effort, '4 engineer-sprints'); assert.equal(sc['RICE score'], '1.2'); assert.equal(sc.Rank, '3 of 39')
  assert.equal(b.meta, 'Idea · submitted by a@b.co · added 1 Dec 2026')
})

test('operators affected is optional, reads as scope plus names, and shows in the brief', () => {
  assert.equal(I.operatorsAffected(full()), '')
  assert.equal(I.operatorsAffected({ opsScope: 'all' }), 'All operators')
  assert.equal(I.operatorsAffected({ opsScope: 'some', opsWho: ' MODO, Soaring Eagle ' }), 'Some operators: MODO, Soaring Eagle')
  assert.equal(I.operatorsAffected({ opsScope: 'one', opsWho: 'MODO' }), 'One operator: MODO')
  assert.equal(I.operatorsAffected({ opsWho: 'MODO' }), 'MODO')
  assert.equal(I.operatorsAffected(null), '')
  assert.deepEqual(I.missingIntake({ ...full(), opsScope: '', opsWho: '' }), [])      // never required
  const d = I.ideaDoc({ ...full(), opsScope: 'some', opsWho: 'MODO, SE' }, 'x', null, 'n', 1)
  assert.equal(d.intake.opsScope, 'some'); assert.equal(d.intake.opsWho, 'MODO, SE')
  const b = I.buildBrief(briefIn({ intake: { ...full(), opsScope: 'all' } }))
  assert.deepEqual(b.sections[0].rows.slice(0, 2), [['Felt by', 'Players'], ['Operators', 'All operators']])
})

test('a brief is only allowed once every required submission detail is in', () => {
  assert.equal(I.briefBlocker(full()), '')
  assert.equal(I.briefBlocker({ ...full(), opsScope: '', opsWho: '' }), '')              // optional fields never block
  assert.match(I.briefBlocker({ ...full(), evidence: '' }), /^1 submission detail is still missing/)
  assert.match(I.briefBlocker({ ...full(), evidence: '', track: '' }), /^2 submission details are still missing/)
  assert.match(I.briefBlocker(null), /^No submission details yet/)
  assert.match(I.briefBlocker(I.emptyIntake()), /^\d+ submission details are still missing/)
})

test('brief: lists what is still open - missing submission fields and unset RICE inputs', () => {
  const b = I.buildBrief(briefIn({ intake: { ...full(), evidence: '', track: '' }, rice: { reach: 3 }, score: null, rank: null }))
  assert.equal(b.open.length, 2)
  assert.match(b.open[0], /evidence, track/); assert.match(b.open[1], /impact, confidence, effort/)
  assert.equal(b.sections[2].text, 'Not provided')
  assert.ok(!b.sections.find(s => s.h === 'Scoring and sizing').rows.some(r => r[0] === 'Rank'))
})

test('brief: a legacy item with no intake says so, and a must have shows its reason', () => {
  const b = I.buildBrief(briefIn({ intake: null, story: 'Old story', rice: { mustHave: true, mustReason: 'In the MODO SOW and due in Q1.', mustAlign: 'contract' }, labels: { ...briefIn().labels, mustAlign: 'Contract or MSA' } }))
  assert.equal(b.open[0], 'None of the submission details were provided.')
  assert.equal(b.sections.find(s => s.h === 'Customer story').text, 'Old story')
  assert.match(Object.fromEntries(b.sections.find(s => s.h === 'Scoring and sizing').rows)['Must have'], /MODO SOW.*Aligned to Contract or MSA/)
})

test('brief text is plain, sectioned, and says when nothing is outstanding', () => {
  const t = I.briefText(I.buildBrief(briefIn()))
  assert.ok(t.startsWith('Deposit retry\n')); assert.match(t, /THE PROBLEM\nOperators escalate/); assert.match(t, /How often: Daily/)
  assert.match(t, /STILL OPEN\nNothing outstanding\. Ready for the cut line\.\n$/)
  assert.match(I.briefText(I.buildBrief(briefIn({ rice: {}, score: null }))), /STILL OPEN\n- Still to set: reach, impact/)
})
