// Run: node --test src/lib/cs/logic.test.mjs   (Node 22.6+ strips the types itself)
import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from './logic.ts'

const row = (o = {}) => ({
  week_start: '2026-12-07', tickets: null, full_auto_tickets: 2918, ai_resolved: 888, handed_over: 2030, human_only: null,
  full_auto_resolution_pct: 30.4, full_auto_handover_pct: 69.6, automation_pct: null, handover_share_pct: null, outcome_pct: null,
  csat_ai: null, csat_human: null, csat_blend: null, sat_ai_pct: null, sat_human_pct: null, sat_pct: null, sat_n: null, ai_aht_min: null, human_aht_min: null, sla_met_pct: null, human_agents: null,
  tickets_per_agent: null, automation_target_pct: null, sla_target_pct: null, ...o,
})

test('a missing value is a dash, never 0', () => {
  assert.equal(L.fmtInt(null), L.DASH); assert.equal(L.fmtPct(null), L.DASH); assert.equal(L.fmtDec(null, 2), L.DASH)
  assert.equal(L.fmtInt(0), '0'); assert.equal(L.fmtPct(0), '0.0%')
  assert.equal(L.fmtInt(2918), '2,918'); assert.equal(L.fmtPct(30.4), '30.4%'); assert.equal(L.fmtDec(4.2, 2), '4.20')
  assert.equal(L.num(''), null); assert.equal(L.num(null), null); assert.equal(L.num('3.5'), 3.5); assert.equal(L.num(NaN), null)
})

test('a week start prints as written, never shifted by a time zone', () => {
  assert.equal(L.fmtDay('2026-12-07'), '7 Dec'); assert.equal(L.fmtDay('2026-01-01'), '1 Jan'); assert.equal(L.fmtDay('2026-12-07', true), '7 Dec 2026')
  assert.equal(L.fmtDay(null), L.DASH); assert.equal(L.fmtDay('nonsense'), L.DASH)
})

test('week-on-week change: missing when either side is, good or bad by metric', () => {
  assert.equal(L.change(30.4, 28.4, 1), 2); assert.equal(L.change(null, 28.4, 1), null); assert.equal(L.change(30, null, 1), null)
  assert.equal(L.changePct(110, 100), 10); assert.equal(L.changePct(5, 0), null); assert.equal(L.changePct(null, 5), null)
  assert.equal(L.dirOf(2, 1), 'good'); assert.equal(L.dirOf(-2, 1), 'bad')
  assert.equal(L.dirOf(-1.5, -1), 'good')                 // handle time down is good
  assert.equal(L.dirOf(3, 0), 'flat'); assert.equal(L.dirOf(0, 1), 'flat'); assert.equal(L.dirOf(null, 1), 'none')
})

test('KPI cards before helpdesk data: Full Auto basis, unconnected cards are dashes with what they need', () => {
  const cards = L.kpiCards(row(), row({ week_start: '2026-11-30', full_auto_tickets: 3554, ai_resolved: 1011, full_auto_resolution_pct: 28.4, full_auto_handover_pct: 71.6 }))
  const by = Object.fromEntries(cards.map(c => [c.key, c]))
  assert.equal(by.fa.value, '2,918')
  assert.equal(by.resolved.value, '30.4%'); assert.equal(by.resolved.basis, 'of Full Auto tickets')
  assert.equal(by.resolved.chg.text, '+2.0 pts vs previous week'); assert.equal(by.resolved.chg.dir, 'good')
  assert.equal(by.handed.value, '69.6%'); assert.equal(by.handed.chg.dir, 'good')   // handed over fell 2.0 pts: lower is better
  assert.equal(by.tickets.value, L.DASH); assert.equal(by.tickets.needs, 'Needs Kustomer and Zendesk')
  assert.equal(by.csat.value, L.DASH); assert.equal(by.aht.value, L.DASH); assert.equal(by.sla.value, L.DASH); assert.equal(by.agents.value, L.DASH)
  assert.equal(by.csat.chg, undefined)                    // nothing to compare, so no change line
  assert.equal(by.fa.chg.text, '\u221217.9% vs previous week'); assert.equal(by.fa.chg.dir, 'flat')   // volumes are neither good nor bad
})

test('KPI cards switch to the all-tickets basis once helpdesk totals exist', () => {
  const cards = L.kpiCards(row({ tickets: 9000, automation_pct: 9.9, handover_share_pct: 22.6, automation_target_pct: 25, csat_blend: 4.31, csat_ai: 4.5, csat_human: 4.2, human_aht_min: 11.25, ai_aht_min: 2.4, sla_met_pct: 94.2, sla_target_pct: 95, human_agents: 40, tickets_per_agent: 175 }), null)
  const by = Object.fromEntries(cards.map(c => [c.key, c]))
  assert.equal(by.tickets.value, '9,000'); assert.equal(by.resolved.value, '9.9%'); assert.equal(by.resolved.basis, 'of all tickets')
  assert.equal(by.resolved.meta, 'Target 25.0%'); assert.equal(by.handed.value, '22.6%')
  assert.equal(by.csat.value, '4.31'); assert.equal(by.csat.meta, 'AI 4.50 · Human 4.20')
  assert.equal(by.aht.value, '11.3 min'); assert.equal(by.aht.meta, 'AI 2.4 min')
  assert.equal(by.sla.value, '94.2%'); assert.equal(by.sla.meta, 'Target 95.0%')
  assert.equal(by.agents.value, '40'); assert.equal(by.agents.meta, '175 tickets each')
  assert.equal(by.resolved.chg, undefined)                // no previous week
  assert.deepEqual(L.kpiCards(null, null), [])
})

test('Modo cards and the not-split-by-channel remainder', () => {
  const m = (o = {}) => ({ week_start: '2026-12-07', contacts: 1000, chat_contacts: 600, email_contacts: 200, redemption_contacts: 100, csat: 4.3, csat_target: 4.2, aht_min: 8.5, aht_target_min: 9, quality_pct: 91.234, quality_target_pct: 90, attendance_pct: 95, productive_hours: 5400, agents: 60, ...o })
  const cards = L.modoCards(m(), m({ week_start: '2026-11-30', contacts: 900, csat: 4.4, aht_min: 8.0, agents: 58 }))
  const by = Object.fromEntries(cards.map(c => [c.key, c]))
  assert.equal(by.contacts.value, '1,000'); assert.equal(by.contacts.chg.text, '+11.1% vs previous week')
  assert.equal(by.csat.chg.text, '\u22120.10 pts vs previous week'); assert.equal(by.csat.chg.dir, 'bad'); assert.equal(by.csat.meta, 'Target 4.20')
  assert.equal(by.aht.chg.dir, 'bad')                     // handle time went up
  assert.equal(by.quality.value, '91.23%'); assert.equal(by.agents.chg.text, '+2 vs previous week'); assert.equal(by.agents.meta, '5,400 productive hours')
  const rows = L.modoChartRows([m(), m({ contacts: null }), m({ contacts: 500 })])
  assert.equal(rows[0].other, 100); assert.equal(rows[1].other, null); assert.equal(rows[2].other, 0)   // never negative
})

test('headline sentence names the basis and the movement', () => {
  const last = row(), prev = row({ week_start: '2026-11-30', full_auto_resolution_pct: 28.4 })
  assert.equal(L.headline('MODO', last, prev), 'In the week of 7 Dec, gameLM resolved 30.4% of 2,918 Full Auto tickets for MODO, up 2.0 points.')
  assert.equal(L.headline('all customers', row({ full_auto_resolution_pct: 28.4 }), prev), 'In the week of 7 Dec, gameLM resolved 28.4% of 2,918 Full Auto tickets for all customers, level with the week before.')
  assert.match(L.headline('MODO', row({ tickets: 9000, automation_pct: 9.9 }), null), /resolved 9\.9% of 9,000 tickets for MODO\.$/)
  assert.match(L.headline('MODO', row({ full_auto_resolution_pct: null }), null), /gameLM worked 2,918 tickets for MODO\.$/)
  assert.equal(L.headline('MODO', null, null), '')
})

test('a section is live within 30 hours of its source succeeding, stale after, none if it never ran', () => {
  const now = Date.parse('2026-12-18T12:00:00Z')
  const st = [{ source: 'snowflake', last_success_at: '2026-12-17T23:00:00Z' }, { source: 'modo', last_success_at: '2026-12-16T12:00:00Z' }, { source: 'helpdesk', last_success_at: null }]
  assert.deepEqual(L.freshness('snowflake', st, now), { state: 'live', asOf: '2026-12-17T23:00:00Z' })
  assert.equal(L.freshness('modo', st, now).state, 'stale')
  assert.equal(L.freshness('helpdesk', st, now).state, 'none'); assert.equal(L.freshness('pipedrive', st, now).state, 'none')
  assert.equal(L.freshness('snowflake', st, Date.parse('2026-12-19T05:00:00Z')).state, 'live')    // 30h exactly is still live
  assert.equal(L.freshness('snowflake', st, Date.parse('2026-12-19T05:00:01Z')).state, 'stale')
  assert.equal(L.oldestAsOf(['snowflake', 'modo', 'helpdesk'], st), '2026-12-16T12:00:00Z'); assert.equal(L.oldestAsOf(['helpdesk'], st), null)
})

test('hasData tells an empty chart from one with a single value', () => {
  assert.equal(L.hasData([{ a: null, b: null }], ['a', 'b']), false); assert.equal(L.hasData([{ a: null }, { a: 0 }], ['a']), true)
  assert.equal(L.hasData([], ['a']), false)
})

test('hasAll is true only when no week is missing a value, so a partial run falls back to the Full Auto basis', () => {
  assert.equal(L.hasAll([{ a: 1 }, { a: 0 }], ['a']), true)
  assert.equal(L.hasAll([{ a: 1 }, { a: null }], ['a']), false)   // totals for early weeks only
  assert.equal(L.hasAll([], ['a']), false)
})

test('every definition is written once and none is empty', () => {
  const names = L.DEFINITIONS.map(d => d[0]); assert.equal(new Set(names).size, names.length)
  for (const [, d] of L.DEFINITIONS) assert.ok(d.length > 20)
})

test('headline parts bold the week and the figures, and join back to the plain sentence', () => {
  const last = row(), prev = row({ full_auto_resolution_pct: 28.4 })
  const parts = L.headlineParts('MODO', last, prev)
  assert.deepEqual(parts.filter(p => p.b).map(p => p.t), ['7 Dec', '30.4%', '2,918 Full Auto tickets'])
  assert.equal(parts.map(p => p.t).join(''), L.headline('MODO', last, prev))
  assert.deepEqual(L.headlineParts('MODO', null, null), [])
})

test('the origin line names what is connected and what is still to come', () => {
  const at = '2026-12-17T20:00:00Z'
  assert.equal(L.originLine([]), 'No source has connected yet.')
  assert.equal(L.originLine([{ source: 'snowflake', cursor: null, last_success_at: at }, { source: 'playbooks', cursor: null, last_success_at: at }]),
    'Connected: Full Auto outcomes. Not connected yet: CSAT, handle time, SLA and all-ticket totals, the Modo human team and POCs.')
  assert.match(L.originLine(['snowflake', 'helpdesk', 'modo', 'playbooks', 'pipedrive'].map(source => ({ source, cursor: null, last_success_at: at }))), /^Connected: .*\.$/)
  assert.doesNotMatch(L.originLine([{ source: 'snowflake', cursor: null, last_success_at: null }]), /Full Auto outcomes/)
})

const cat = (week, category, tickets, fully_automated, escalated) => ({
  week_start: week, category, tickets, fully_automated, escalated,
  resolution_pct: tickets ? Math.round((1000 * fully_automated) / tickets) / 10 : null, handover_pct: null, share_pct: null,
})

test('topic labels use the words CS uses, per customer, and never show raw code', () => {
  assert.equal(L.categoryLabel('account_locked', 'BetSaracen'), 'Account locked')
  assert.equal(L.categoryLabel('faq', null), 'FAQ')
  assert.equal(L.categoryLabel(L.NO_CATEGORY, 'MODO'), 'No category recorded')
  assert.equal(L.categoryLabel('withdrawal_problem', 'BetSaracen'), 'Withdrawal problem')
  assert.equal(L.categoryLabel('withdrawal_problem', 'MODO'), 'Redemption problem')
  assert.equal(L.categoryLabel('deposit_problem', 'MODO'), 'Purchase problem')
  assert.equal(L.categoryLabel('withdrawal_problem', null), 'Withdrawal or redemption problem')
  assert.equal(L.categoryLabel('some_new_topic', 'MODO'), 'Some new topic')
  assert.equal(L.categoryLabel('close', 'MODO'), 'Close')
})

test('the topic table is the latest week, busiest first, with no-category last', () => {
  const rows = [
    cat('2026-11-30', 'faq', 9, 3, 6), cat('2026-12-07', 'account_locked', 40, 14, 26), cat('2026-12-07', L.NO_CATEGORY, 46, 0, 46),
    cat('2026-12-07', 'faq', 342, 89, 253), cat('2026-12-07', 'withdrawal_problem', 15, 10, 5),
  ]
  assert.equal(L.latestCategoryWeek(rows), '2026-12-07')
  assert.deepEqual(L.categoryTable(rows, '2026-12-07').map(r => r.category), ['faq', 'account_locked', 'withdrawal_problem', L.NO_CATEGORY])
  assert.equal(L.latestCategoryWeek([]), null)
  assert.deepEqual(L.categoryTable(rows, null), [])
})

test('topic trend lines up on every week and leaves a gap where a week has too few tickets', () => {
  const rows = [
    cat('2026-11-16', 'faq', 20, 5, 15), cat('2026-11-23', 'faq', 3, 3, 0), cat('2026-12-07', 'faq', 40, 20, 20),
    cat('2026-11-16', 'close', 8, 4, 4), cat('2026-11-23', 'other', 6, 0, 6), cat('2026-12-07', 'other', 6, 0, 6),
  ]
  const t = L.categoryTrend(rows, 'faq')
  assert.deepEqual(t.weeks, ['2026-11-16', '2026-11-23', '2026-12-07'])
  assert.deepEqual(t.points, [25, null, 50])
  assert.deepEqual(L.categoryTrend(rows, 'close').points, [50, null, null])
  assert.deepEqual(L.categoryTrend(rows, 'missing').points, [null, null, null])
})

test('CSAT card shows the satisfied share with the rated count when Zendesk ratings exist, never converting to 1 to 5', () => {
  const last = row({ sat_pct: 57.5, sat_n: 106, sat_ai_pct: 64.3, sat_human_pct: 56.5 })
  const prev = row({ sat_pct: 70.1, sat_n: 90 })
  const c = L.kpiCards(last, prev).find(k => k.key === 'csat')
  assert.equal(c.label, 'CSAT (satisfied)'); assert.equal(c.value, '58%'); assert.equal(c.basis, 'of 106 rated')
  assert.equal(c.meta, 'AI 64% · Human 57%')
  assert.equal(c.chg.text, '\u221213 pts vs previous week'); assert.equal(c.chg.dir, 'bad')
})

test('CSAT card keeps the score out of 5 for sources that report it, and a dash when neither exists', () => {
  const five = L.kpiCards(row({ csat_blend: 4.31, csat_ai: 4.5, csat_human: 4.2 }), null).find(k => k.key === 'csat')
  assert.equal(five.label, 'CSAT (out of 5)'); assert.equal(five.value, '4.31')
  const none = L.kpiCards(row(), null).find(k => k.key === 'csat')
  assert.equal(none.value, L.DASH); assert.equal(none.needs, 'Needs Kustomer and Zendesk')
})

test('portfolio CSAT cell prefers the satisfied share, then the score out of 5, then a dash', () => {
  assert.deepEqual(L.csatCell({ sat_pct: 83.5, csat_blend: null }), { text: '84%', unit: ' satisfied' })
  assert.deepEqual(L.csatCell({ sat_pct: null, csat_blend: 4.3 }), { text: '4.30', unit: '' })
  assert.deepEqual(L.csatCell({ sat_pct: null, csat_blend: null }), { text: L.DASH, unit: '' })
})

test('rows from before the satisfied columns exist (fields missing, not null) still show the 1 to 5 card and a dash', () => {
  const old = row(); for (const k of ['sat_ai_pct', 'sat_human_pct', 'sat_pct', 'sat_n']) delete old[k]
  const c = L.kpiCards(old, null).find(k => k.key === 'csat')
  assert.equal(c.label, 'CSAT (out of 5)'); assert.equal(c.value, L.DASH)
  assert.deepEqual(L.csatCell(old), { text: L.DASH, unit: '' })
})
