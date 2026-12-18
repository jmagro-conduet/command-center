import { useEffect, useMemo, useState } from 'react'
import { Target as TargetIcon } from 'lucide-react'
import Ico from './Ico'
import { DASH, fmtDay, fmtDec, fmtPct } from '../../lib/cs/logic'
import { loadTargets, saveTarget } from '../../lib/cs/useCs'
import type { Customer, Target } from '../../lib/cs/useCs'

// Contracted targets, entered by CS from each customer's MSA or SOW. Only people with edit on the page see this.
// A new row with a later effective date is how a target changes; the views use the row in force for each week,
// so history stays right. Nothing here is a rate: it stores the numbers the views compare against.

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const numOrNull = (s: string) => (s.trim() === '' ? null : Number(s))

export default function Targets({ customers, email, onSaved }: { customers: Customer[]; email: string | null; onSaved: () => void }) {
  const [targets, setTargets] = useState<Target[] | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<number | ''>('')
  const [f, setF] = useState({ effective_from: today(), automation: '', sla: '', reply: '', csat: '' })
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  const load = () => loadTargets().then(setTargets, () => setErr('The targets could not load.'))
  useEffect(() => { load() }, [])

  const inForce = useMemo(() => {
    const m = new Map<number, Target>()
    for (const t of targets || []) if (t.effective_from <= today() && !m.has(t.customer_id)) m.set(t.customer_id, t)   // rows arrive newest first
    return m
  }, [targets])

  function choose(id: number | '') {
    setPick(id); setMsg('')
    const t = id === '' ? null : inForce.get(id)
    setF({ effective_from: today(), automation: t?.automation_target_pct != null ? String(t.automation_target_pct) : '', sla: t?.sla_target_pct != null ? String(t.sla_target_pct) : '', reply: t?.sla_first_reply_min != null ? String(t.sla_first_reply_min) : '', csat: t?.csat_target != null ? String(t.csat_target) : '' })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setMsg('')
    if (pick === '') return setMsg('Choose a customer first.')
    const a = numOrNull(f.automation), s = numOrNull(f.sla), r = numOrNull(f.reply), c = numOrNull(f.csat)
    if ([a, s].some(v => v !== null && (isNaN(v) || v < 0 || v > 100))) return setMsg('Automation and SLA targets are percentages from 0 to 100.')
    if (r !== null && (isNaN(r) || r <= 0 || !Number.isInteger(r))) return setMsg('First reply time is a whole number of minutes.')
    if (c !== null && (isNaN(c) || c < 1 || c > 5)) return setMsg('The CSAT target is a score from 1 to 5.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.effective_from)) return setMsg('Choose the date the target starts.')
    setBusy(true)
    try {
      await saveTarget({ customer_id: pick, effective_from: f.effective_from, automation_target_pct: a, sla_target_pct: s, sla_first_reply_min: r, csat_target: c }, email)
      setMsg('Saved.'); await load(); onSaved()
    } catch { setMsg("Couldn't save. Check you can edit this page and try again.") } finally { setBusy(false) }
  }

  return (
    <details className="hub-card cs-panel">
      <summary><Ico icon={TargetIcon} /><h2>Customer targets</h2><span className="cs-sub">Automation, SLA and CSAT targets from each customer's contract</span></summary>
      {err ? <p className="cs-msg">{err}</p> : (
        <div className="cs-targets">
          <div className="cs-tablewrap"><table className="cs-table">
            <thead><tr><th>Customer</th><th className="n">Automation</th><th className="n">SLA met</th><th className="n">First reply</th><th className="n">CSAT</th><th>Since</th></tr></thead>
            <tbody>{customers.map(c => { const t = inForce.get(c.customer_id); return (
              <tr key={c.customer_id}><td>{c.name}</td><td className="n">{fmtPct(t?.automation_target_pct ?? null)}</td><td className="n">{fmtPct(t?.sla_target_pct ?? null)}</td>
                <td className="n">{t?.sla_first_reply_min != null ? t.sla_first_reply_min + ' min' : DASH}</td><td className="n">{fmtDec(t?.csat_target ?? null, 2)}</td><td>{t ? fmtDay(t.effective_from, true) : 'No target set'}</td></tr>) })}</tbody>
          </table></div>
          <form className="cs-form" onSubmit={save} noValidate>
            <label>Customer<select value={pick} onChange={e => choose(e.target.value === '' ? '' : Number(e.target.value))}><option value="">Choose one</option>{customers.map(c => <option key={c.customer_id} value={c.customer_id}>{c.name}</option>)}</select></label>
            <label>Starts<input type="date" value={f.effective_from} onChange={e => setF({ ...f, effective_from: e.target.value })} /></label>
            <label>Automation target (%)<input inputMode="decimal" value={f.automation} onChange={e => setF({ ...f, automation: e.target.value })} placeholder="e.g. 40" /></label>
            <label>SLA target (%)<input inputMode="decimal" value={f.sla} onChange={e => setF({ ...f, sla: e.target.value })} placeholder="e.g. 95" /></label>
            <label>First reply (minutes)<input inputMode="numeric" value={f.reply} onChange={e => setF({ ...f, reply: e.target.value })} placeholder="e.g. 60" /></label>
            <label>CSAT target (1 to 5)<input inputMode="decimal" value={f.csat} onChange={e => setF({ ...f, csat: e.target.value })} placeholder="e.g. 4.2" /></label>
            <div className="cs-form-actions"><button type="submit" className="hub-btn hub-btn--primary" disabled={busy}>Save target</button>{msg && <span role="status">{msg}</span>}</div>
          </form>
        </div>
      )}
    </details>
  )
}
