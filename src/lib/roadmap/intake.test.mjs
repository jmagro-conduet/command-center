// Run: node --test src/lib/roadmap/intake.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as I from './intake.ts'

// The simple shape: the five required answers, plus the one-click player/operator toggle (always set).
const full = () => ({
  problem: 'Operators escalate every failed deposit by hand.', askerName: 'MODO (client)', size: 'about 40 tickets a week, 10 agent hours',
  outcome: 'Players see why a deposit failed and can retry without contacting support', evidence: 'Zendesk tag deposit-failed, 3 calls', jtbdWho: 'player',
})
// An idea submitted under the old form: three pain answers, a three-part story, the optional fields all filled.
const legacy = () => ({
  problem: 'Operators escalate every failed deposit by hand.', painFreq: 'Daily', painScale: '40 tickets a week', painCost: '10 agent hours a week',
  askerType: 'client', askerName: 'MODO', evidence: 'Zendesk tag deposit-failed, 3 calls',
  jtbdWhen: 'a deposit fails', jtbdWho: 'player', jtbdJob: 'see why it failed', jtbdOutcome: 'retry without contacting support',
  solution: 'Show the failure reason and a retry link in chat.', impactLevel: 'high', impactLever: 'retention', track: 'inbound',
})

test('five quick answers are all it takes: nothing else is required', () => {
  assert.deepEqual(I.missingIntake(full()), [])
  assert.equal(I.missingIntake(I.emptyIntake()).length, 5)
  assert.deepEqual(I.missingIntake(I.emptyIntake()).map(x => x.key), ['problem', 'askerName', 'size', 'outcome', 'evidence'])
  assert.equal(I.missingIntake(null).length, 5)
  // solution, business impact, track, operators affected and the old story and pain fields are all optional now
  assert.deepEqual(I.missingIntake({ ...full(), solution: '', impactLevel: '', impactLever: '', track: '', opsScope: '', opsWho: '', askerType: '' }), [])
})

test('ideas submitted under the old form stay complete: three pain answers read as one, the three-part story as the outcome', () => {
  assert.deepEqual(I.missingIntake(legacy()), [])
  assert.equal(I.sizeOf(legacy()), 'Daily · 40 tickets a week · 10 agent hours a week')
  assert.equal(I.outcomeOf(legacy()), 'When a deposit fails, a player wants to see why it failed, so they can retry without contacting support.')
  assert.equal(I.sizeOf({ ...legacy(), size: 'new wording wins' }), 'new wording wins')
  assert.equal(I.outcomeOf({ ...legacy(), outcome: 'new wording wins' }), 'new wording wins')
  // a half-filled old story is not an outcome
  assert.deepEqual(I.missingIntake({ ...legacy(), jtbdJob: '' }).map(x => x.key), ['outcome'])
})

test('thin or whitespace-only answers do not count', () => {
  assert.deepEqual(I.missingIntake({ ...full(), problem: '   ' }).map(x => x.key), ['problem'])
  assert.deepEqual(I.missingIntake({ ...full(), problem: 'too short' }).map(x => x.key), ['problem'])
  assert.deepEqual(I.missingIntake({ ...full(), evidence: 'n/a' }).map(x => x.key), ['evidence'])
  assert.deepEqual(I.missingIntake({ ...full(), size: 'a' }).map(x => x.key), ['size'])
  assert.deepEqual(I.missingIntake({ ...full(), askerName: '' }).map(x => x.key), ['askerName'])
  assert.deepEqual(I.missingIntake({ ...full(), outcome: 'ok' }).map(x => x.key), ['outcome'])
})

test('"none yet" is a valid piece of evidence', () => {
  assert.deepEqual(I.missingIntake({ ...full(), evidence: 'None yet' }), [])
})

test('the customer story sentence still follows the framework wording (used for older ideas)', () => {
  assert.equal(I.jtbdSentence(legacy()), 'When a deposit fails, a player wants to see why it failed, so they can retry without contacting support.')
  assert.equal(I.jtbdSentence({ ...legacy(), jtbdWho: 'operator', jtbdWhen: 'a deposit fails. ' }), 'When a deposit fails, an operator wants to see why it failed, so they can retry without contacting support.')
  assert.equal(I.jtbdSentence(I.emptyIntake()), '')
})

test('the stored idea document is trimmed, carries the outcome as its story and the submitter', () => {
  const d = I.ideaDoc({ ...full(), problem: '  Operators escalate every failed deposit by hand.  ' }, '  Deposit retry  ', 'a@b.co', '2026-12-01T10:00:00.000Z', 1040)
  assert.equal(d.title, 'Deposit retry'); assert.equal(d.horizon, 'idea'); assert.equal(d.submittedBy, 'a@b.co'); assert.equal(d.order, 1040)
  assert.equal(d.intake.problem, 'Operators escalate every failed deposit by hand.')
  assert.equal(d.story, 'Players see why a deposit failed and can retry without contacting support')
  assert.deepEqual(Object.keys(d.intake).sort(), Object.keys(I.emptyIntake()).sort())
  assert.equal(I.ideaDoc(full(), 'x', null, 'n', 1).submittedBy, '')
  assert.equal(I.ideaDoc(legacy(), 'x', null, 'n', 1).story.startsWith('When a deposit fails'), true)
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
  title: 'Deposit retry', list: 'Idea', submittedBy: 'a@b.co', added: '1 Dec 2026', intake: { ...full(), impactLevel: 'high', impactLever: 'retention', track: 'inbound', solution: 'A retry link in chat.' }, story: '', note: '',
  labels: { asker: '', impact: 'High', lever: 'Retention', track: 'T1 Inbound CS', riceImpact: '2 · High', mustAlign: '' },
  rice: { reach: 3, impact: 2, conf: 80, effort: 4, reachNote: 'MODO, SE', mustHave: false }, score: 1.2, rank: 3, total: 39, ...over,
})

test('brief: a complete, scored idea has nothing open and carries the submitted fields', () => {
  const b = I.buildBrief(briefIn())
  assert.deepEqual(b.open, [])
  assert.equal(b.sections[0].text, 'Operators escalate every failed deposit by hand.')
  assert.deepEqual(b.sections[0].rows, [['Felt by', 'Players'], ['How big', 'about 40 tickets a week, 10 agent hours']])
  assert.equal(b.sections.find(s => s.h === 'What should be possible').text, 'Players see why a deposit failed and can retry without contacting support')
  const sc = Object.fromEntries(b.sections.find(s => s.h === 'Scoring and sizing').rows)
  assert.equal(sc.Reach, 'A few operators (2 to 4)'); assert.equal(sc['Scoring notes'], 'MODO, SE'); assert.equal(sc.Confidence, '80%'); assert.equal(sc.Effort, '4 engineer-sprints'); assert.equal(sc['RICE score'], '1.2'); assert.equal(sc.Rank, '3 of 39')
  assert.equal(b.meta, 'Idea · submitted by a@b.co · added 1 Dec 2026')
})

test('operators affected is optional, reads as scope plus names, and shows in the brief', () => {
  assert.equal(I.operatorsAffected(full()), '')
  assert.equal(I.operatorsAffected({ opsScope: 'all' }), 'All operators')
  assert.equal(I.operatorsAffected({ opsScope: 'some', opsWho: ' MODO, Soaring Eagle ' }), 'Some operators: MODO, Soaring Eagle')
  assert.equal(I.operatorsAffected({ opsScope: 'one', opsWho: 'MODO' }), 'One operator: MODO')
  assert.equal(I.operatorsAffected({ opsWho: 'MODO' }), 'MODO')
  assert.equal(I.operatorsAffected(null), '')
  const d = I.ideaDoc({ ...full(), opsScope: 'some', opsWho: 'MODO, SE' }, 'x', null, 'n', 1)
  assert.equal(d.intake.opsScope, 'some'); assert.equal(d.intake.opsWho, 'MODO, SE')
  const b = I.buildBrief(briefIn({ intake: { ...full(), opsScope: 'all' } }))
  assert.deepEqual(b.sections[0].rows.slice(0, 2), [['Felt by', 'Players'], ['Operators', 'All operators']])
})

test('a brief is allowed once the five answers are in; the optional detail never blocks it', () => {
  assert.equal(I.briefBlocker(full()), '')
  assert.equal(I.briefBlocker(legacy()), '')
  assert.equal(I.briefBlocker({ ...full(), solution: '', track: '', impactLevel: '' }), '')
  assert.match(I.briefBlocker({ ...full(), evidence: '' }), /^1 submission detail is still missing/)
  assert.match(I.briefBlocker({ ...full(), evidence: '', problem: '' }), /^2 submission details are still missing/)
  assert.match(I.briefBlocker(null), /^No submission details yet/)
  assert.match(I.briefBlocker(I.emptyIntake()), /^No submission details yet/)                          // nothing answered at all
  assert.match(I.briefBlocker({ ...I.emptyIntake(), problem: 'A real problem statement here.' }), /^4 submission details are still missing/)
})

test('brief: lists what is still open - RICE inputs not set, and what it moves and the track for scoring', () => {
  const b = I.buildBrief(briefIn({ intake: { ...full(), impactLever: '', track: '', impactLevel: '' }, rice: { reach: 3 }, score: null, rank: null, labels: { ...briefIn().labels, impact: '', lever: '', track: '' } }))
  assert.equal(b.open.length, 2)
  assert.match(b.open[0], /^Still to set: impact, confidence, effort/); assert.match(b.open[1], /^To set in scoring: what it moves, track\.$/)
  assert.equal(b.sections.find(s => s.h === 'Proposed solution').text, 'To be shaped during sizing')
  // no impact level row unless an older idea has one
  assert.deepEqual(b.sections.find(s => s.h === 'Business impact').rows, [['Moves', 'To be set in scoring'], ['Track', 'To be set in scoring']])
  const old = I.buildBrief(briefIn({ labels: { ...briefIn().labels, impact: 'High' } }))
  assert.deepEqual(old.sections.find(s => s.h === 'Business impact').rows[0], ['Level', 'High'])
  assert.ok(!b.sections.find(s => s.h === 'Scoring and sizing').rows.some(r => r[0] === 'Rank'))
})
test('brief: a legacy item with no intake says so, and a must have shows its reason', () => {
  const b = I.buildBrief(briefIn({ intake: null, story: 'Old story', rice: { mustHave: true, mustReason: 'In the MODO SOW and due in Q1.', mustAlign: 'contract' }, labels: { ...briefIn().labels, mustAlign: 'Contract or MSA' } }))
  assert.equal(b.open[0], 'None of the submission details were provided.')
  assert.equal(b.sections.find(s => s.h === 'What should be possible').text, 'Old story')
  assert.match(Object.fromEntries(b.sections.find(s => s.h === 'Scoring and sizing').rows)['Must have'], /MODO SOW.*Aligned to Contract or MSA/)
})

test('brief text is plain, sectioned, and says when nothing is outstanding', () => {
  const t = I.briefText(I.buildBrief(briefIn()))
  assert.ok(t.startsWith('Deposit retry\n')); assert.match(t, /THE PROBLEM\nOperators escalate/); assert.match(t, /How big: about 40 tickets a week/)
  assert.match(t, /STILL OPEN\nNothing outstanding\. Ready for the cut line\.\n$/)
  assert.match(I.briefText(I.buildBrief(briefIn({ rice: {}, score: null }))), /STILL OPEN\n- Still to set: reach, impact/)
})

test('RICE suggestions come from what the author said, and are only suggestions', () => {
  assert.deepEqual(I.suggestReach({ opsScope: 'one', opsWho: 'MODO' }), { value: 1, why: 'one operator' })
  assert.deepEqual(I.suggestReach({ opsScope: 'all' }), { value: 10, why: 'all operators' })
  assert.deepEqual(I.suggestReach({ opsScope: 'some', opsWho: 'MODO, Soaring Eagle and BetSaracen' }), { value: 3, why: '3 operators named' })
  assert.deepEqual(I.suggestReach({ opsScope: 'some', opsWho: 'MODO' }), { value: 1, why: '1 operator named' })
  assert.deepEqual(I.suggestReach({ opsScope: 'some', opsWho: 'A, B, C, D, E, F' }), { value: 7, why: '6 operators named' })   // 5 to 9 is most
  assert.deepEqual(I.suggestReach({ opsScope: 'some', opsWho: 'A, B' }), { value: 3, why: '2 operators named' })              // 2 to 4 is a few
  assert.equal(I.suggestReach({ opsScope: 'some', opsWho: '' }), null)       // no names to count
  assert.equal(I.suggestReach({}), null); assert.equal(I.suggestReach(null), null)
  assert.equal(I.suggestReach({ opsScope: 'some', opsWho: Array.from({ length: 14 }, (_, i) => 'Op' + i).join(', ') }).value, 10)   // never above the live operators
  assert.deepEqual(I.suggestImpact({ impactLevel: 'high' }), { value: '2', why: 'author guessed high impact' })
  assert.equal(I.suggestImpact({ impactLevel: 'medium' }).value, '1'); assert.equal(I.suggestImpact({ impactLevel: 'low' }).value, '0.5')
  assert.equal(I.suggestImpact({}), null); assert.equal(I.suggestImpact({ impactLevel: 'huge' }), null)
})

test('one optional scoring note: the new note wins, and the four old notes read as one', () => {
  assert.equal(I.scoreNoteOf({ scoreNote: ' 2 Pixie devs for 2 sprints ' }), '2 Pixie devs for 2 sprints')
  assert.equal(I.scoreNoteOf({ reachNote: 'MODO, SE', impactNote: '', confNote: '3 asks', effortNote: '2 devs' }), 'MODO, SE · 3 asks · 2 devs')
  assert.equal(I.scoreNoteOf({ scoreNote: 'new', reachNote: 'old' }), 'new')
  assert.equal(I.scoreNoteOf({}), ''); assert.equal(I.scoreNoteOf(null), '')
})

test('brief: scoring is four plain rows plus one notes row, only when there is a note', () => {
  const noNote = I.buildBrief(briefIn({ rice: { reach: 2, impact: 1, conf: 50, effort: 2 } }))
  const rows = noNote.sections.find(s => s.h === 'Scoring and sizing').rows
  assert.deepEqual(rows.map(r => r[0]), ['Reach', 'Impact', 'Confidence', 'Effort', 'RICE score', 'Rank'])
  const withNote = I.buildBrief(briefIn({ rice: { reach: 2, impact: 1, conf: 50, effort: 2, scoreNote: '2 Pixie devs' } }))
  assert.deepEqual(withNote.sections.find(s => s.h === 'Scoring and sizing').rows.at(-1), ['Scoring notes', '2 Pixie devs'])
})

test('reach is a pick of four: any stored number snaps to its bucket, and the brief says it in words', () => {
  assert.deepEqual([0, 0.5, 1, 2, 4, 5, 9, 10, 14].map(n => I.snapReach(n)), [null, 1, 1, 3, 3, 7, 7, 10, 10])
  assert.equal(I.snapReach(null), null); assert.equal(I.snapReach(''), null); assert.equal(I.snapReach('abc'), null); assert.equal(I.snapReach('3'), 3)
  assert.deepEqual(I.REACH.map(r => r[0]), ['1', '3', '7', '10'])
  assert.equal(I.reachLabel(4), 'A few'); assert.equal(I.reachLabel(6, true), 'Most operators (5 to 9)'); assert.equal(I.reachLabel(null), null)
  const reachRow = o => I.buildBrief(briefIn(o)).sections.find(s => s.h === 'Scoring and sizing').rows.find(r => r[0] === 'Reach')[1]
  assert.equal(reachRow({ rice: { reach: 2, impact: 1, conf: 50, effort: 2 } }), 'A few operators (2 to 4)')
  assert.equal(reachRow({ rice: {} }), 'Not set')
})

test('the brief says "No dev effort" for effort 0, and still reports an unset effort as unset', () => {
  const effortRow = o => I.buildBrief(briefIn(o)).sections.find(s => s.h === 'Scoring and sizing').rows.find(r => r[0] === 'Effort')[1]
  assert.equal(effortRow({ rice: { reach: 2, impact: 1, conf: 50, effort: 0 } }), 'No dev effort')
  assert.equal(effortRow({ rice: { reach: 2, impact: 1, conf: 50, effort: 4 } }), '4 engineer-sprints')
  assert.equal(effortRow({ rice: {} }), 'Not set')
})

test('the author reads as a name: the email a person submitted with, tidied, and anything else kept as it is', () => {
  assert.equal(I.authorName('john.magro@conduet.com'), 'John Magro')
  assert.equal(I.authorName('nige_roberts-x@raphie.com'), 'Nige Roberts X')
  assert.equal(I.authorName('SAM@raphie.com'), 'Sam')
  assert.equal(I.authorName('Customer Success'), 'Customer Success')   // not an email: kept
  assert.equal(I.authorName(''), ''); assert.equal(I.authorName(null), ''); assert.equal(I.authorName('@x.com'), '@x.com')
})
