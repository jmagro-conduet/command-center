// Customer Success page -- pure logic. No React, no network, so it runs under `node --test`.
//
// Rule from the spec: every rate is worked out in the SQL views (supabase/migrations/20261218_customer_success.sql).
// Nothing here calculates a rate. This file picks rows, formats numbers, works out week-on-week changes and
// decides which state each section is in. A missing value is null and always shows as a dash, never as 0.

export interface WeekRow {
  week_start: string
  customer?: string
  customer_id?: number
  tickets: number | null
  full_auto_tickets: number
  ai_resolved: number
  handed_over: number
  human_only: number | null
  full_auto_resolution_pct: number | null
  full_auto_handover_pct: number | null
  automation_pct: number | null
  handover_share_pct: number | null
  outcome_pct: number | null
  csat_ai: number | null
  csat_human: number | null
  csat_blend: number | null
  ai_aht_min: number | null
  human_aht_min: number | null
  sla_met_pct: number | null
  human_agents: number | null
  tickets_per_agent: number | null
  automation_target_pct: number | null
  sla_target_pct: number | null
  csat_target?: number | null
  /** Zendesk good / bad ratings: the share of rated tickets that were good, and how many were rated. */
  sat_ai_pct: number | null
  sat_human_pct: number | null
  sat_pct: number | null
  sat_n: number | null
}

export interface PortfolioRow extends WeekRow {
  automation_value: number | null
  automation_basis: string
  scenarios_live: number
  status: 'On track' | 'Watch' | 'At risk' | null
}

export interface ModoRow {
  week_start: string
  contacts: number | null; chat_contacts: number | null; email_contacts: number | null; redemption_contacts: number | null
  csat: number | null; csat_target: number | null
  aht_min: number | null; aht_target_min: number | null
  quality_pct: number | null; quality_target_pct: number | null
  attendance_pct: number | null; productive_hours: number | null; agents: number | null
}

export interface Scenario {
  customer_id: number; customer?: string; playbook_slug: string; title: string | null; scope: string | null
  status: 'Planned' | 'In build' | 'Live' | 'Retired'; go_live_date: string | null; automation_rate_pct: number | null
}

/** One customer, week and Full Auto category, from cs_v_category_weekly (or the all-customer sum of it). */
export interface CategoryRow {
  week_start: string
  customer_id?: number
  customer?: string
  category: string
  tickets: number
  fully_automated: number
  escalated: number
  resolution_pct: number | null
  handover_pct: number | null
  share_pct: number | null
}

export interface Poc {
  pipedrive_deal_id: number; customer: string; owner: string | null; stage: string | null; progress_pct: number | null
  health: string | null; success_metric: string | null; target: string | null; current: string | null
  next_step: string | null; next_step_date: string | null; target_end: string | null
}

export interface SyncState { source: string; last_success_at: string | null }

// ---------------------------------------------------------------- numbers and dates
export const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) ? x : null
}
export const DASH = '\u2014'
const group = (n: number) => n.toLocaleString('en-US')
export const fmtInt = (v: number | null) => (v === null ? DASH : group(Math.round(v)))
export const fmtDec = (v: number | null, dp: number) => (v === null ? DASH : v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }))
export const fmtPct = (v: number | null, dp = 1) => (v === null ? DASH : fmtDec(v, dp) + '%')

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** 'YYYY-MM-DD' as written, never shifted by a time zone. Returns 'D Mon' or 'D Mon YYYY'. */
export function fmtDay(iso: string | null | undefined, withYear = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return DASH
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}${withYear ? ' ' + m[1] : ''}`
}
/** A timestamp as a day in the viewer's own time zone. */
export function fmtStamp(iso: string | null | undefined): string {
  if (!iso) return DASH
  const d = new Date(iso)
  if (isNaN(d.getTime())) return DASH
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

// ---------------------------------------------------------------- week-on-week change
/** latest minus previous, rounded; null when either is missing. */
export function change(cur: number | null, prev: number | null, dp: number): number | null {
  if (cur === null || prev === null) return null
  return Number((cur - prev).toFixed(dp))
}
/** percentage change, for counts. */
export function changePct(cur: number | null, prev: number | null): number | null {
  if (cur === null || prev === null || prev === 0) return null
  return Number(((cur / prev - 1) * 100).toFixed(1))
}
export type Dir = 'good' | 'bad' | 'flat' | 'none'
/** good = +1 when higher is better, -1 when lower is better, 0 when neither (volumes). */
export function dirOf(d: number | null, good: 1 | -1 | 0): Dir {
  if (d === null) return 'none'
  if (d === 0 || good === 0) return 'flat'
  return Math.sign(d) * good > 0 ? 'good' : 'bad'
}

// ---------------------------------------------------------------- KPI cards
export interface Kpi {
  key: string
  label: string
  tip: string
  value: string
  /** what is behind the number, e.g. "Full Auto tickets" */
  basis?: string
  chg?: { text: string; dir: Dir; up: boolean | null }
  meta?: string
  /** shown when there is no value: what the number is waiting for */
  needs?: string
}

const chg = (d: number | null, unit: string, good: 1 | -1 | 0, dp = 1): Kpi['chg'] =>
  d === null ? undefined : { text: `${d > 0 ? '+' : d < 0 ? '\u2212' : ''}${fmtDec(Math.abs(d), dp)}${unit === '%' ? '%' : unit ? ' ' + unit : ''} vs previous week`, dir: dirOf(d, good), up: d === 0 ? null : d > 0 }

export function kpiCards(last: WeekRow | null, prev: WeekRow | null): Kpi[] {
  if (!last) return []
  const resolved = last.automation_pct ?? last.full_auto_resolution_pct
  const resolvedPrev = prev ? (last.automation_pct !== null ? prev.automation_pct : prev.full_auto_resolution_pct) : null
  const handed = last.handover_share_pct ?? last.full_auto_handover_pct
  const handedPrev = prev ? (last.handover_share_pct !== null ? prev.handover_share_pct : prev.full_auto_handover_pct) : null
  const basis = last.automation_pct !== null ? 'of all tickets' : 'of Full Auto tickets'
  return [
    { key: 'tickets', label: 'All tickets', tip: DEFS.tickets, value: fmtInt(last.tickets), needs: 'Needs Kustomer and Zendesk',
      chg: chg(changePct(last.tickets, prev?.tickets ?? null), '%', 0) },
    { key: 'fa', label: 'Full Auto tickets', tip: DEFS.fullAuto, value: fmtInt(last.full_auto_tickets),
      chg: chg(changePct(last.full_auto_tickets, prev?.full_auto_tickets ?? null), '%', 0) },
    { key: 'resolved', label: 'Automated', tip: DEFS.resolved, value: fmtPct(resolved), basis,
      chg: chg(change(resolved, resolvedPrev, 1), 'pts', 1), meta: last.automation_target_pct !== null ? `Target ${fmtPct(last.automation_target_pct)}` : undefined },
    { key: 'handed', label: 'Escalated', tip: DEFS.handed, value: fmtPct(handed), basis,
      chg: chg(change(handed, handedPrev, 1), 'pts', -1) },
    csatCard(last, prev),
    { key: 'aht', label: 'Human handle time', tip: DEFS.ahtHuman, value: last.human_aht_min === null ? DASH : fmtDec(last.human_aht_min, 1) + ' min', needs: 'Needs Kustomer and Zendesk',
      chg: chg(change(last.human_aht_min, prev?.human_aht_min ?? null, 1), 'min', -1),
      meta: last.ai_aht_min !== null ? `AI ${fmtDec(last.ai_aht_min, 1)} min` : undefined },
    { key: 'sla', label: 'SLA met', tip: DEFS.sla, value: fmtPct(last.sla_met_pct), needs: 'Needs Kustomer and Zendesk',
      chg: chg(change(last.sla_met_pct, prev?.sla_met_pct ?? null, 1), 'pts', 1), meta: last.sla_target_pct !== null ? `Target ${fmtPct(last.sla_target_pct)}` : undefined },
    { key: 'agents', label: 'Human agents', tip: DEFS.agents, value: fmtInt(last.human_agents), needs: 'Needs the MODO feed',
      chg: chg(change(last.human_agents, prev?.human_agents ?? null, 0), '', 0, 0),
      meta: last.tickets_per_agent !== null ? `${fmtInt(last.tickets_per_agent)} tickets each` : undefined },
  ]
}

/**
 * The CSAT card. Zendesk customers report good / bad, so when a week has ratings the card shows the share of
 * rated tickets that were good, with the number rated beside it (a week can rest on very few). Sources that
 * report 1 to 5 keep the score out of 5. Nothing converts one into the other.
 */
function csatCard(last: WeekRow, prev: WeekRow | null): Kpi {
  if (num(last.sat_pct) !== null) {
    return { key: 'csat', label: 'CSAT (satisfied)', tip: DEFS.csatSat, value: fmtPct(last.sat_pct, 0), basis: `of ${fmtInt(last.sat_n)} rated`,
      chg: chg(change(last.sat_pct, prev?.sat_pct ?? null, 0), 'pts', 1, 0),
      meta: num(last.sat_ai_pct) !== null || num(last.sat_human_pct) !== null ? `AI ${fmtPct(num(last.sat_ai_pct), 0)} · Human ${fmtPct(num(last.sat_human_pct), 0)}` : undefined }
  }
  return { key: 'csat', label: 'CSAT (out of 5)', tip: DEFS.csat, value: fmtDec(last.csat_blend, 2), needs: 'Needs Kustomer and Zendesk',
    chg: chg(change(last.csat_blend, prev?.csat_blend ?? null, 2), 'pts', 1, 2),
    meta: last.csat_ai !== null || last.csat_human !== null ? `AI ${fmtDec(last.csat_ai, 2)} · Human ${fmtDec(last.csat_human, 2)}` : undefined }
}

/** CSAT for the portfolio table: the satisfied share when there is one, else the score out of 5, else a dash. */
export function csatCell(r: Pick<WeekRow, 'sat_pct' | 'csat_blend'>): { text: string; unit: string } {
  if (num(r.sat_pct) !== null) return { text: fmtPct(num(r.sat_pct), 0), unit: ' satisfied' }
  return { text: fmtDec(r.csat_blend, 2), unit: '' }
}

export function modoCards(last: ModoRow | null, prev: ModoRow | null): Kpi[] {
  if (!last) return []
  const p = prev
  return [
    { key: 'contacts', label: 'Contacts handled', tip: DEFS.modoContacts, value: fmtInt(last.contacts), chg: chg(changePct(last.contacts, p?.contacts ?? null), '%', 0) },
    { key: 'csat', label: 'Satisfaction (out of 5)', tip: DEFS.modoCsat, value: fmtDec(last.csat, 2), chg: chg(change(last.csat, p?.csat ?? null, 2), 'pts', 1, 2),
      meta: last.csat_target !== null ? `Target ${fmtDec(last.csat_target, 2)}` : undefined },
    { key: 'aht', label: 'AHT, overall', tip: DEFS.modoAht, value: last.aht_min === null ? DASH : fmtDec(last.aht_min, 2) + ' min', chg: chg(change(last.aht_min, p?.aht_min ?? null, 2), 'min', -1, 2),
      meta: last.aht_target_min !== null ? `Target ${fmtDec(last.aht_target_min, 2)} min` : undefined },
    { key: 'quality', label: 'Quality', tip: DEFS.modoQuality, value: fmtPct(last.quality_pct, 2), chg: chg(change(last.quality_pct, p?.quality_pct ?? null, 2), 'pts', 1, 2),
      meta: last.quality_target_pct !== null ? `Target ${fmtPct(last.quality_target_pct, 2)}` : undefined },
    { key: 'attendance', label: 'Attendance', tip: DEFS.modoAttendance, value: fmtPct(last.attendance_pct, 2), chg: chg(change(last.attendance_pct, p?.attendance_pct ?? null, 2), 'pts', 1, 2) },
    { key: 'agents', label: 'Agents', tip: DEFS.modoAgents, value: fmtInt(last.agents), chg: chg(change(last.agents, p?.agents ?? null, 0), '', 0, 0),
      meta: last.productive_hours !== null ? `${fmtInt(last.productive_hours)} productive hours` : undefined },
  ]
}

/** Contacts the MODO app does not split by channel, so the stacked bars add up to the total. */
export function modoChartRows(rows: ModoRow[]) {
  return rows.map(r => ({
    ...r,
    other: r.contacts === null ? null : Math.max(0, r.contacts - (r.chat_contacts ?? 0) - (r.email_contacts ?? 0) - (r.redemption_contacts ?? 0)),
  }))
}

// ---------------------------------------------------------------- headline
/** A piece of the headline sentence; `b` marks the figures the page shows in bold. */
export interface Seg { t: string; b?: boolean }

export function headlineParts(scope: string, last: WeekRow | null, prev: WeekRow | null): Seg[] {
  if (!last) return []
  const week = fmtDay(last.week_start)
  const rate = last.automation_pct ?? last.full_auto_resolution_pct
  if (rate === null) return [{ t: 'In the week of ' }, { t: week, b: true }, { t: ', gameLM worked ' }, { t: `${fmtInt(last.full_auto_tickets)} tickets`, b: true }, { t: ` for ${scope}.` }]
  const base = last.automation_pct !== null ? `${fmtInt(last.tickets)} tickets` : `${fmtInt(last.full_auto_tickets)} Full Auto tickets`
  const prevRate = prev ? (last.automation_pct !== null ? prev.automation_pct : prev.full_auto_resolution_pct) : null
  const d = change(rate, prevRate, 1)
  const move = d === null ? '' : d === 0 ? ', level with the week before' : `, ${d > 0 ? 'up' : 'down'} ${fmtDec(Math.abs(d), 1)} points`
  return [{ t: 'In the week of ' }, { t: week, b: true }, { t: ', gameLM resolved ' }, { t: fmtPct(rate), b: true }, { t: ' of ' }, { t: base, b: true }, { t: ` for ${scope}${move}.` }]
}

export const headline = (scope: string, last: WeekRow | null, prev: WeekRow | null): string => headlineParts(scope, last, prev).map(s => s.t).join('')

/** One sentence on which sources are feeding the page and which are still to come. */
export function originLine(states: SyncState[]): string {
  const has = (s: string) => states.some(x => x.source === s && !!x.last_success_at)
  const live = [has('snowflake') && 'Full Auto outcomes', has('modo') && 'the Modo human team', has('helpdesk') && 'helpdesk totals, CSAT, handle time and SLA', has('pipedrive') && 'POCs'].filter((x): x is string => !!x)
  const waiting = [!has('helpdesk') && 'CSAT, handle time, SLA and all-ticket totals', !has('modo') && 'the Modo human team', !has('pipedrive') && 'POCs'].filter((x): x is string => !!x)
  const join = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0])
  if (!live.length) return 'No source has connected yet.'
  return `Connected: ${join(live)}.${waiting.length ? ` Not connected yet: ${join(waiting)}.` : ''}`
}

// ---------------------------------------------------------------- freshness
export const STALE_HOURS = 30
export type SectionState = 'live' | 'stale' | 'none'
export interface Freshness { state: SectionState; asOf: string | null }
/** A section is live when its source last succeeded within 30 hours, stale when older, none when it has never run. */
export function freshness(source: string, states: SyncState[], now = Date.now()): Freshness {
  const s = states.find(x => x.source === source)
  const at = s?.last_success_at ? new Date(s.last_success_at).getTime() : NaN
  if (isNaN(at)) return { state: 'none', asOf: null }
  return { state: now - at > STALE_HOURS * 3600_000 ? 'stale' : 'live', asOf: s!.last_success_at }
}
/** The oldest "data as of" across the sources that have run. */
export function oldestAsOf(sources: string[], states: SyncState[]): string | null {
  const ats = sources.map(s => states.find(x => x.source === s)?.last_success_at).filter((x): x is string => !!x)
  return ats.length ? ats.reduce((a, b) => (new Date(a) < new Date(b) ? a : b)) : null
}

// ---------------------------------------------------------------- chart helpers
/** True when at least one of the keys has a value in any row, so an all-empty chart can say why. */
export const hasData = (rows: object[], keys: string[]) => rows.some(r => keys.some(k => num((r as Record<string, unknown>)[k]) !== null))
/** True when every row has a value for every key, so a chart on that basis would not stop part-way. */
export const hasAll = (rows: object[], keys: string[]) => rows.length > 0 && rows.every(r => keys.every(k => num((r as Record<string, unknown>)[k]) !== null))

// ---------------------------------------------------------------- topics (Full Auto categories)
/** Stored for a Full Auto ticket that has no dominant toolchain category. */
export const NO_CATEGORY = '_none'

// The categories arrive as internal names. These are the words CS uses. Anything not listed here is spelled out
// from its name ("some_new_topic" becomes "Some new topic"), so a new category never shows as raw code.
const TOPIC_LABELS: Record<string, string> = {
  faq: 'FAQ', account_locked: 'Account locked', bet_settlement_issue: 'Bet settlement', withdrawal_problem: 'Withdrawal problem',
  deposit_problem: 'Deposit problem', unclear: 'Unclear', other: 'Other', [NO_CATEGORY]: 'No category recorded',
}
// MODO is a sweepstakes product: its players purchase and redeem, so CS says purchase and redemption.
const TOPIC_LABELS_MODO: Record<string, string> = { withdrawal_problem: 'Redemption problem', deposit_problem: 'Purchase problem' }
// With every customer together the same category covers both wordings.
const TOPIC_LABELS_ALL: Record<string, string> = { withdrawal_problem: 'Withdrawal or redemption problem', deposit_problem: 'Deposit or purchase problem' }

/** customer: a customer's name for a one-customer view, null or undefined for all customers together. */
export function categoryLabel(category: string, customer?: string | null): string {
  const own = customer === undefined || customer === null ? TOPIC_LABELS_ALL : customer === 'MODO' ? TOPIC_LABELS_MODO : null
  const hit = (own && own[category]) || TOPIC_LABELS[category]
  if (hit) return hit
  const spaced = category.replace(/_+/g, ' ').trim()
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : category
}

/** The most recent week present in the rows, or null. */
export function latestCategoryWeek(rows: CategoryRow[]): string | null {
  return rows.length ? rows.reduce((a, r) => (r.week_start > a ? r.week_start : a), rows[0].week_start) : null
}

/** The rows of one week, busiest topic first, with "no category recorded" always last. */
export function categoryTable(rows: CategoryRow[], week: string | null): CategoryRow[] {
  if (!week) return []
  return rows.filter(r => r.week_start === week)
    .sort((a, b) => (a.category === NO_CATEGORY ? 1 : 0) - (b.category === NO_CATEGORY ? 1 : 0) || b.tickets - a.tickets || a.category.localeCompare(b.category))
}

/**
 * A category's resolution rate week by week, for its sparkline. A week with fewer than minTickets tickets is a
 * gap (null), because one ticket in three would draw a swing that means nothing. Weeks come from every category,
 * so each sparkline lines up on the same axis.
 */
export function categoryTrend(rows: CategoryRow[], category: string, minTickets = 5): { weeks: string[]; points: (number | null)[] } {
  const weeks = [...new Set(rows.map(r => r.week_start))].sort()
  const mine = new Map(rows.filter(r => r.category === category).map(r => [r.week_start, r]))
  return { weeks, points: weeks.map(w => { const r = mine.get(w); return r && r.tickets >= minTickets ? r.resolution_pct : null }) }
}

// ---------------------------------------------------------------- definitions
const DEFS = {
  tickets: 'Every ticket created in the week in any channel gameLM could see. From Kustomer (MODO) and Zendesk (BetSaracen, Soaring Eagle).',
  fullAuto: 'Non-test tickets Full Auto worked that reached a final outcome. From Snowflake.',
  resolved: 'Tickets gameLM fully automated, with no human and no escalation. Until helpdesk totals arrive this is the share of Full Auto tickets; afterwards it is the share of all tickets.',
  handed: 'Tickets Full Auto escalated to a human, on the same basis as Automated.',
  csat: 'Average survey rating out of 5. The headline blends the AI and human scores, weighted by responses.',
  csatSat: 'Share of rated tickets the customer marked good, from Zendesk. Only rated tickets count, and the number rated is shown. AI is tickets Full Auto fully automated; Human is every other ticket.',
  ahtHuman: 'Average agent minutes on escalated and human-only tickets. The AI figure is minutes from the first Full Auto turn to resolution.',
  sla: "Share of tickets whose first reply met the customer's contracted SLA.",
  agents: 'Agents working tickets in the week.',
  modoContacts: 'Contacts the Manila team handled in the week.',
  modoCsat: 'Average survey score out of 5.',
  modoAht: 'Average handle time in minutes, against target.',
  modoQuality: 'QA score, against target.',
  modoAttendance: 'Attendance rate in the week.',
  modoAgents: 'Agent headcount in the week.',
}

export const DEFINITIONS: [string, string][] = [
  ['Weeks', 'Monday to Sunday, Eastern time, to match Snowflake. "Last full week" is the most recent completed week and changes compare it with the week before.'],
  ['Full Auto tickets', DEFS.fullAuto],
  ['Automated', 'Full Auto tickets that were fully automated and never escalated. Shown as a share of Full Auto tickets until helpdesk totals are connected, then as a share of all tickets. The portfolio says which basis it used.'],
  ['Escalated', 'Full Auto tickets with any escalation to a human, on the same basis as Automated.'],
  ['Human only', 'All tickets minus Full Auto tickets: tickets that never reached gameLM. Needs helpdesk totals.'],
  ['Full Auto resolution rate', 'Automated tickets divided by Full Auto tickets. The trend chart also shows the escalated share, which is escalated tickets divided by Full Auto tickets. The two add up to 100%.'],
  ['Automation rate', 'Automated tickets divided by all tickets. Needs helpdesk totals. The portfolio uses it once they are connected.'],
  ['CSAT', DEFS.csat],
  ['CSAT (satisfied)', DEFS.csatSat + ' Zendesk reports good or bad, not a score out of 5, so the two are never converted into each other: a customer shows one or the other. The all-customer figure covers the customers that report this way.'],
  ['AHT', DEFS.ahtHuman],
  ['SLA met', DEFS.sla],
  ['Human agents', 'Agents working tickets in the week, from the MODO app for MODO and from Snowflake agent tables for copilot customers.'],
  ['Portfolio status', 'On track when a customer meets both its automation and SLA targets, Watch when it misses one, At risk when it misses both. A measure with no target or no data is not judged.'],
  ['Topics', 'The topic Full Auto recognised for each ticket (withdrawal, account locked and so on), with how many tickets in it Raphie automated and how many it escalated. Resolution rate is automated tickets divided by the topic\'s tickets. A ticket with no topic is shown as "No category recorded". The small chart shows the rate week by week and skips weeks with fewer than five tickets.'],
  ['Modo human team', 'The Manila team, all departments, from the MODO Performance app: contacts, satisfaction, handle time, quality, attendance, agents and productive hours.'],
]

export const SOURCES = {
  snowflake: 'Snowflake', helpdesk: 'Kustomer and Zendesk', modo: 'MODO', playbooks: 'Mustang', pipedrive: 'Pipedrive',
} as const
