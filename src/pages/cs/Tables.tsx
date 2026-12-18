import type { ReactNode } from 'react'
import { DASH, csatCell, fmtDay, fmtDec, fmtInt, fmtPct } from '../../lib/cs/logic'
import type { Poc, PortfolioRow, Scenario } from '../../lib/cs/logic'
import type { Read } from '../../lib/cs/useCs'

const STATUS_PILL: Record<string, string> = { 'On track': 'ok', Watch: 'neu', 'At risk': 'bad', Live: 'ok', 'In build': 'neu', Planned: 'neu', Retired: 'neu' }
export const Pill = ({ text }: { text: string | null }) => <span className={`cs-pill cs-pill--${text ? STATUS_PILL[text] || 'neu' : 'neu'}`}>{text || 'Not rated'}</span>

/** One place for a table's loading, error and empty messages, so every table says the same things. */
function Msg({ read, cols, empty, children }: { read: Read<unknown[]>; cols: number; empty: string; children: ReactNode }) {
  const msg = read.state === 'loading' ? 'Loading' : read.state === 'error' || read.state === 'denied' ? 'This part could not load.' : read.state === 'not_ready' ? 'Not set up yet.' : read.data.length === 0 ? empty : ''
  return msg ? <tbody><tr><td colSpan={cols} className="cs-msg">{msg}</td></tr></tbody> : <tbody>{children}</tbody>
}

// ---------------------------------------------------------------- portfolio
export function PortfolioTable({ read, picked, onPick }: { read: Read<PortfolioRow[]>; picked: number | null; onPick: (id: number | null) => void }) {
  const rows = [...read.data].sort((a, b) => (b.full_auto_tickets ?? 0) - (a.full_auto_tickets ?? 0))
  const miss = (v: number | null, t: number | null) => (v !== null && t !== null && v < t ? ' miss' : '')
  return (
    <div className="cs-tablewrap">
      <table className="cs-table">
        <thead><tr>
          <th>Customer</th><th>Status</th><th className="n">Full Auto tickets</th><th className="n">Automated</th><th className="n">Target</th>
          <th className="n">CSAT</th><th className="n">Human AHT</th><th className="n">SLA met</th><th className="n">SLA target</th><th className="n">Live scenarios</th>
        </tr></thead>
        <Msg read={read} cols={10} empty="No customers yet.">
          {rows.map(r => (
            <tr key={r.customer_id} className={`cs-click${picked === r.customer_id ? ' on' : ''}`} tabIndex={0} aria-label={`Show ${r.customer} only`}
              onClick={() => onPick(picked === r.customer_id ? null : r.customer_id!)}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(picked === r.customer_id ? null : r.customer_id!) } }}>
              <td>{r.customer}</td>
              <td><Pill text={r.status} /></td>
              <td className="n">{fmtInt(r.full_auto_tickets)}</td>
              <td className={'n' + miss(r.automation_value, r.automation_target_pct)}>{fmtPct(r.automation_value)}<small>{r.automation_value !== null ? ` ${r.automation_basis === 'all tickets' ? 'of all' : 'of Full Auto'}` : ''}</small></td>
              <td className="n">{fmtPct(r.automation_target_pct)}</td>
              <td className="n">{csatCell(r).text}<small>{csatCell(r).unit}</small></td>
              <td className="n">{r.human_aht_min === null ? DASH : fmtDec(r.human_aht_min, 1) + ' min'}</td>
              <td className={'n' + miss(r.sla_met_pct, r.sla_target_pct)}>{fmtPct(r.sla_met_pct)}</td>
              <td className="n">{fmtPct(r.sla_target_pct)}</td>
              <td className="n">{r.scenarios_live}</td>
            </tr>
          ))}
        </Msg>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- scenarios
const SCENARIO_STATUSES: Scenario['status'][] = ['Planned', 'In build', 'Live', 'Retired']
const ORDER: Record<string, number> = { Live: 0, 'In build': 1, Planned: 2, Retired: 3 }

export function ScenariosTable({ read, names, picked, canEdit, onStatus }: {
  read: Read<Scenario[]>; names: Map<number, string>; picked: number | null; canEdit: boolean
  onStatus: (s: Scenario, status: Scenario['status']) => void
}) {
  const rows = read.data.filter(s => picked === null || s.customer_id === picked)
    .sort((a, b) => (names.get(a.customer_id) || '').localeCompare(names.get(b.customer_id) || '') || ORDER[a.status] - ORDER[b.status] || String(a.playbook_slug).localeCompare(b.playbook_slug))
  const view: Read<Scenario[]> = { ...read, data: rows }
  return (
    <div className="cs-tablewrap">
      <table className="cs-table">
        <thead><tr><th>Customer</th><th>Scenario</th><th>Area</th><th>Status</th><th>Go-live</th><th className="n">Automation</th></tr></thead>
        <Msg read={view} cols={6} empty={picked === null ? 'No scenarios recorded yet.' : 'No scenarios recorded for this customer.'}>
          {rows.map(s => (
            <tr key={s.customer_id + s.playbook_slug}>
              <td>{names.get(s.customer_id) || DASH}</td>
              <td>{s.title || s.playbook_slug}</td>
              <td>{s.scope || DASH}</td>
              <td>{canEdit
                ? <select className="cs-select" value={s.status} aria-label={`Status of ${s.title || s.playbook_slug}`} onChange={e => onStatus(s, e.target.value as Scenario['status'])}>{SCENARIO_STATUSES.map(x => <option key={x}>{x}</option>)}</select>
                : <Pill text={s.status} />}</td>
              <td>{fmtDay(s.go_live_date, true)}</td>
              <td className="n">{s.automation_rate_pct === null ? DASH : fmtPct(Number(s.automation_rate_pct), 1)}</td>
            </tr>
          ))}
        </Msg>
      </table>
    </div>
  )
}

// ---------------------------------------------------------------- POC tracker
const HEALTH: Record<string, string> = { 'On track': 'ok', 'At risk': 'neu', 'Off track': 'bad' }
export function PocTable({ read }: { read: Read<Poc[]> }) {
  return (
    <div className="cs-tablewrap">
      <table className="cs-table">
        <thead><tr><th>Customer</th><th>Owner</th><th>Stage</th><th>Progress</th><th>Health</th><th>Success metric</th><th>Target</th><th>Current</th><th>Next step</th><th>Next step date</th><th>Target end</th></tr></thead>
        <Msg read={read} cols={11} empty="No POCs in flight yet. They arrive with the Pipedrive feed.">
          {read.data.map(p => (
            <tr key={p.pipedrive_deal_id}>
              <td>{p.customer}</td><td>{p.owner || DASH}</td><td>{p.stage || DASH}</td>
              <td>{p.progress_pct === null ? DASH : <span className="cs-prog"><span className="track"><i style={{ width: Math.max(0, Math.min(100, Number(p.progress_pct))) + '%' }} /></span><b>{fmtPct(Number(p.progress_pct), 0)}</b></span>}</td>
              <td>{p.health ? <span className={`cs-pill cs-pill--${HEALTH[p.health] || 'neu'}`}>{p.health}</span> : DASH}</td>
              <td>{p.success_metric || DASH}</td><td>{p.target || DASH}</td><td>{p.current || DASH}</td><td>{p.next_step || DASH}</td>
              <td>{fmtDay(p.next_step_date, true)}</td><td>{fmtDay(p.target_end, true)}</td>
            </tr>
          ))}
        </Msg>
      </table>
    </div>
  )
}
