// Raphie's quarters. Normally the calendar quarter, except where the business has decided one runs longer.
//
// Used by the Roadmap page and by roadmap-linear-sync, so both agree on which quarter a day belongs to. The quarter-close
// job in the database has the same list: see migrations/20261229_roadmap_q4_ends_jan10.sql and change both together.
// Keep this file to erasable TypeScript so Node can run it in tests.

/**
 * Quarters that end later than the calendar says: quarter id -> its real last day. The next quarter starts the day after.
 * 2026-Q4 runs to 10 January 2027: the holidays made the last sprint four weeks long (28 Dec to 10 Jan).
 */
export const QUARTER_END_OVERRIDES: Record<string, string> = { '2026-Q4': '2027-01-10' }

export interface QuarterSpan {
  year: number
  q: number             // 1 to 4
  id: string            // "2026-Q4"
  start: string         // first day, YYYY-MM-DD
  end: string           // last day, YYYY-MM-DD, inclusive
  extended: boolean     // true when it ends later than the calendar quarter
}

const pad = (n: number) => String(n).padStart(2, '0')
/** YYYY-MM-DD for a calendar day; month and day may overflow (month 13, day 0) like Date.UTC. */
const ymd = (y: number, month: number, day: number) => new Date(Date.UTC(y, month - 1, day)).toISOString().slice(0, 10)
const addDays = (date: string, n: number) => { const [y, m, d] = date.split('-').map(Number); return ymd(y, m, d + n) }

const idOf = (year: number, q: number) => `${year}-Q${q}`
const previous = (year: number, q: number): [number, number] => (q === 1 ? [year - 1, 4] : [year, q - 1])
const calendarEnd = (year: number, q: number) => ymd(year, q * 3 + 1, 0)

/** The first and last day of a named quarter. */
export function spanOf(year: number, q: number): QuarterSpan {
  const id = idOf(year, q)
  const before = QUARTER_END_OVERRIDES[idOf(...previous(year, q))]
  const start = before ? addDays(before, 1) : `${year}-${pad(q * 3 - 2)}-01`
  const end = QUARTER_END_OVERRIDES[id] || calendarEnd(year, q)
  return { year, q, id, start, end, extended: end > calendarEnd(year, q) }
}

/** The quarter a YYYY-MM-DD day belongs to. */
export function quarterOf(date: string): QuarterSpan {
  const year = Number(date.slice(0, 4)), q = Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1
  const here = spanOf(year, q)
  return date < here.start ? spanOf(...previous(year, q)) : here
}
