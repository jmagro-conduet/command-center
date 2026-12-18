import { DASH, categoryLabel, categoryTable, categoryTrend, fmtDay, fmtInt, fmtPct, latestCategoryWeek } from '../../lib/cs/logic'
import type { CategoryRow } from '../../lib/cs/logic'
import type { Read } from '../../lib/cs/useCs'

// What Raphie handles, by topic: one row per Full Auto category for the latest complete week, with a small chart of
// its resolution rate across the weeks. The rates come from the SQL views; this only lays them out.

const W = 96, H = 26, PAD = 3

/** Resolution rate by week. Weeks with too few tickets are gaps, drawn as a break in the line. */
function Spark({ weeks, points, label }: { weeks: string[]; points: (number | null)[]; label: string }) {
  const drawn = points.filter((p): p is number => p !== null)
  if (drawn.length < 3) return <span className="cs-spark-none" title="Fewer than three weeks with five or more tickets">{DASH}</span>
  const x = (i: number) => PAD + (i * (W - 2 * PAD)) / Math.max(1, points.length - 1)
  // The line is scaled to its own range (at least 30 points tall) so movement is visible; the title gives the real figures.
  const lo = Math.min(...drawn), hi = Math.max(...drawn), span = Math.max(30, hi - lo), base = Math.max(0, Math.min((lo + hi) / 2 - span / 2, 100 - span))
  const y = (v: number) => H - PAD - ((v - base) / span) * (H - 2 * PAD)
  const runs: string[] = []
  let cur: string[] = []
  points.forEach((p, i) => {
    if (p === null) { if (cur.length) runs.push(cur.join(' ')); cur = []; return }
    cur.push(`${x(i).toFixed(1)},${y(p).toFixed(1)}`)
  })
  if (cur.length) runs.push(cur.join(' '))
  const lastIdx = points.map(p => p !== null).lastIndexOf(true)
  const first = points.findIndex(p => p !== null)
  const summary = `${label}: resolution rate by week, ${fmtPct(points[first])} in the week of ${fmtDay(weeks[first])}, ${fmtPct(points[lastIdx])} in the week of ${fmtDay(weeks[lastIdx])}`
  return (
    <svg className="cs-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
      <title>{summary}</title>
      {runs.map((pts, i) => (pts.includes(' ')
        ? <polyline key={i} points={pts} fill="none" stroke="var(--ai)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
        : <circle key={i} cx={pts.split(',')[0]} cy={pts.split(',')[1]} r="1.5" fill="var(--ai)" />))}
      <circle cx={x(lastIdx)} cy={y(points[lastIdx] as number)} r="2.5" fill="var(--ai)" />
    </svg>
  )
}

export default function TopicsTable({ read, customer }: { read: Read<CategoryRow[]>; customer: string | null }) {
  const week = latestCategoryWeek(read.data)
  const rows = categoryTable(read.data, week)
  const msg = read.state === 'loading' ? 'Loading'
    : read.state === 'error' || read.state === 'denied' ? 'This part could not load.'
    : read.state === 'not_ready' ? 'Not set up yet. An admin needs to run the 20261219_cs_categories.sql migration in Supabase.'
    : rows.length === 0 ? 'No topic data yet.' : ''
  return (
    <div className="cs-tablewrap">
      <table className="cs-table cs-topics">
        <thead><tr>
          <th>Topic</th><th className="n">Tickets</th><th>Share of tickets</th><th className="n">Resolved</th><th className="n">Handed over</th>
          <th className="n">Resolution rate</th><th>By week</th>
        </tr></thead>
        <tbody>
          {msg
            ? <tr><td colSpan={7} className="cs-msg">{msg}</td></tr>
            : rows.map(r => {
              const label = categoryLabel(r.category, customer)
              const t = categoryTrend(read.data, r.category)
              return (
                <tr key={r.category}>
                  <td>{label}</td>
                  <td className="n">{fmtInt(r.tickets)}</td>
                  <td>{r.share_pct === null ? DASH : <span className="cs-prog cs-prog--vol"><span className="track"><i style={{ width: Math.max(0, Math.min(100, r.share_pct)) + '%' }} /></span><b>{fmtPct(r.share_pct, 0)}</b></span>}</td>
                  <td className="n">{fmtInt(r.fully_automated)}</td>
                  <td className="n">{fmtInt(r.escalated)}</td>
                  <td className="n">{fmtPct(r.resolution_pct)}</td>
                  <td><Spark weeks={t.weeks} points={t.points} label={label} /></td>
                </tr>
              )
            })}
        </tbody>
      </table>
    </div>
  )
}
