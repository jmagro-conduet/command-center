import { useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { TRACKS, newId } from '../../lib/roadmap/logic'
import type { Intake } from '../../lib/roadmap/intake'
import {
  IMPACT_LEVELS, IMPACT_LEVERS, OPS_SCOPES, TRACK_KEYS, WHO_OPTS, emptyIntake, ideaDoc, missingIntake,
} from '../../lib/roadmap/intake'
import type { Ctx } from './ui'
import { Modal } from './ui'
import { saveErr } from './helpers'

// The idea intake. Five quick answers make an idea ready to be briefed and scored; everything else is optional, so adding an idea
// takes a couple of minutes, not a form. Prod sets business impact and track while scoring.

type Setter = <K extends keyof Intake>(k: K, v: Intake[K]) => void

const TRACK_OPTS: [string, string][] = TRACK_KEYS.map(k => [k, `${TRACKS[k].t} ${TRACKS[k].n}`])

/** The intake as one controlled group. `bad` outlines required answers that are still missing. */
export function IntakeFields({ f, set, bad }: { f: Intake; set: Setter; bad: Set<string> }) {
  const hi = (k: keyof Intake): React.CSSProperties | undefined => (bad.has(k) ? { borderColor: '#e53e3e', boxShadow: '0 0 0 1px #e53e3e' } : undefined)
  const txt = (k: keyof Intake) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as never)
  const pick = (k: keyof Intake, opts: [string, string][], blank = 'Choose one') => (
    <select value={f[k]} onChange={txt(k)}>
      <option value="">{blank}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>)
  const player = f.jtbdWho === 'player'
  // The optional section opens by itself when an idea already has something in it, and is otherwise out of the way.
  const [openMore] = useState(() => !!(f.solution || f.impactLevel || f.impactLever || f.track || f.opsScope || f.opsWho))
  return (
    <>
      <div className="full rm-whofeels">
        <span id="rm-whofeels">Who feels this</span>
        <div className="rm-seg" role="group" aria-labelledby="rm-whofeels">
          {WHO_OPTS.map(([v, l]) => <button key={v} type="button" aria-pressed={f.jtbdWho === v} onClick={() => set('jtbdWho', v)}>{l === 'player' ? 'Player' : 'Operator'}</button>)}
        </div>
      </div>
      <label className="full">What is happening today? (a sentence or two)
        <textarea value={f.problem} onChange={txt('problem')} style={hi('problem')} aria-invalid={bad.has('problem')}
          placeholder={player ? 'e.g. Players whose deposit fails get no reason and wait hours for an answer' : 'e.g. Operators only see summary data and need someone to dig in when something looks off'} /></label>
      <label>Who's asking?<input value={f.askerName} onChange={txt('askerName')} style={hi('askerName')} placeholder="e.g. MODO (client), or Customer Success" /></label>
      <label>How big is it? (rough is fine)<input value={f.size} onChange={txt('size')} style={hi('size')} placeholder={player ? 'e.g. about 120 tickets a month, 10 agent hours a week' : 'e.g. 3 staff, about 15 manual reports a month'} /></label>
      <label className="full">What should be possible when this is done?
        <input value={f.outcome} onChange={txt('outcome')} style={hi('outcome')} placeholder="e.g. Players see why a deposit failed and can retry without contacting support" /></label>
      <label className="full">Evidence (call notes, tickets or data; "none yet" is a fine answer)
        <textarea value={f.evidence} onChange={txt('evidence')} style={hi('evidence')} aria-invalid={bad.has('evidence')} placeholder="e.g. Zendesk tag deposit-failed (120 tickets in Oct), call with MODO on 12 Nov" /></label>

      <details className="full rm-more" open={openMore}>
        <summary>Add more detail if you know it (optional)</summary>
        <div className="rm-moregrid">
          <label>Operators affected{pick('opsScope', OPS_SCOPES, 'Choose')}</label>
          <label>Which ones<input value={f.opsWho} onChange={txt('opsWho')} placeholder={f.opsScope === 'all' ? 'e.g. all 10 live operators' : f.opsScope === 'one' ? 'e.g. MODO' : 'e.g. MODO, Soaring Eagle, BetSaracen'} /></label>
          <label className="full">What we could build (Engineering shapes how during sizing)
            <textarea value={f.solution} onChange={txt('solution')} placeholder="e.g. Show the failure reason and a retry link inside the chat" /></label>
          <label>Business impact{pick('impactLevel', IMPACT_LEVELS, 'High, medium or low')}</label>
          <label>What it moves{pick('impactLever', IMPACT_LEVERS, 'Revenue, retention, cost or risk')}</label>
          <label className="full">Roadmap track{pick('track', TRACK_OPTS, 'Prod will set this if you leave it')}</label>
        </div>
      </details>
    </>
  )
}

/** Add an idea. Nothing is saved until the name and the five required answers are in. */
export function IdeaModal({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [f, setF] = useState<Intake>(emptyIntake)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const miss = useMemo(() => missingIntake(f), [f])
  const nameBad = name.trim().length < 3
  const total = missingIntake(null).length + 1, left = miss.length + (nameBad ? 1 : 0)
  const bad = new Set<string>(tried ? miss.map(m => m.key) : [])
  const set: Setter = (k, v) => setF(p => ({ ...p, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setTried(true)
    if (left > 0 || busy) return
    setBusy(true)
    try {
      await ctx.writer.set('items', newId('idea'), ideaDoc(f, name, user?.email || null, new Date().toISOString(), 1000 + ctx.v.items.size))
      ctx.toast('Idea added. Score it to rank it.'); onClose()
    } catch (er) { ctx.toast(saveErr(er, "Couldn't add the idea. Try again.")); setBusy(false) }
  }

  return (
    <Modal eyebrow="Future Focus" title="Add an idea" onClose={onClose}>
      <p className="rm-sub" style={{ marginTop: 8 }}>Five quick answers and your idea is ready for the team to brief and score. Rough is fine.</p>
      <form className="rm-form" onSubmit={submit} noValidate>
        <label className="full">Idea name<input value={name} onChange={e => setName(e.target.value)} style={tried && nameBad ? { borderColor: '#e53e3e', boxShadow: '0 0 0 1px #e53e3e' } : undefined} placeholder="Short and specific, e.g. Deposit failure retry" autoFocus /></label>
        <IntakeFields f={f} set={set} bad={bad} />
        {tried && left > 0 && <p className="full rm-err" role="alert">Still needed: {[...(nameBad ? ['Idea name'] : []), ...miss.map(m => m.label)].join(', ')}.</p>}
        <div className="full rm-actions" style={{ alignItems: 'center' }}>
          <span className="rm-muted" style={{ marginRight: 'auto', fontSize: 13 }}>{total - left} of {total} done</span>
          <button type="button" className="rm-btn rm-btn--ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="rm-btn" disabled={busy}>Add idea</button>
        </div>
      </form>
    </Modal>
  )
}
