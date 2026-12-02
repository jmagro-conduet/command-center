import { useMemo, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { TRACKS, newId } from '../../lib/roadmap/logic'
import type { Intake } from '../../lib/roadmap/intake'
import {
  ASKER_TYPES, IMPACT_LEVELS, IMPACT_LEVERS, OPS_SCOPES, TRACK_KEYS, WHO_OPTS, emptyIntake, ideaDoc, jtbdSentence, missingIntake,
} from '../../lib/roadmap/intake'
import type { Ctx } from './ui'
import { Modal } from './ui'
import { saveErr } from './helpers'

// The idea intake from "Submitting new ideas" in the P&T Framework: Quarterly Planning Process. Every field is required
// so a submission arrives ready for sizing and the cut line, and nobody has to be chased for the missing half.

type Setter = <K extends keyof Intake>(k: K, v: Intake[K]) => void

const TRACK_OPTS: [string, string][] = TRACK_KEYS.map(k => [k, `${TRACKS[k].t} ${TRACKS[k].n}`])

/** The seven framework fields as one controlled group. `bad` highlights fields still missing after a submit attempt. */
export function IntakeFields({ f, set, bad }: { f: Intake; set: Setter; bad: Set<string> }) {
  const hi = (k: keyof Intake): React.CSSProperties | undefined => (bad.has(k) ? { borderColor: '#e53e3e', boxShadow: '0 0 0 1px #e53e3e' } : undefined)
  const txt = (k: keyof Intake) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => set(k, e.target.value as never)
  const pick = (k: keyof Intake, opts: [string, string][], blank = 'Choose one') => (
    <select value={f[k]} onChange={txt(k)} style={hi(k)} aria-invalid={bad.has(k)}>
      <option value="">{blank}</option>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>)
  const story = jtbdSentence(f)
  const player = f.jtbdWho === 'player'
  return (
    <>
      <div className="full rm-eyebrow" style={{ marginBottom: 0 }}>1 · Problem or opportunity</div>
      <div className="full rm-whofeels">
        <span id="rm-whofeels">Who feels this</span>
        <div className="rm-seg" role="group" aria-labelledby="rm-whofeels">
          {WHO_OPTS.map(([v, l]) => <button key={v} type="button" aria-pressed={f.jtbdWho === v} onClick={() => set('jtbdWho', v)}>{l === 'player' ? 'Player' : 'Operator'}</button>)}
        </div>
        <small>{player ? 'A player-level problem still needs sizing by operator below, because Reach counts operators.' : 'An operator-level problem: say how many operators have it below.'}</small>
      </div>
      <label className="full">What is happening today (a sentence or two)
        <textarea value={f.problem} onChange={txt('problem')} style={hi('problem')} aria-invalid={bad.has('problem')}
          placeholder={player ? 'e.g. Players whose deposit fails get no reason and wait hours for an answer' : 'e.g. Operators only see summary data and need someone to dig in when something looks off'} /></label>
      <label>Operators affected{pick('opsScope', OPS_SCOPES, 'Choose (optional)')}</label>
      <label>Which ones<input value={f.opsWho} onChange={txt('opsWho')} placeholder={f.opsScope === 'all' ? 'Optional, e.g. all 10 live operators' : f.opsScope === 'one' ? 'e.g. MODO' : 'e.g. MODO, Soaring Eagle, BetSaracen'} /></label>
      <label>How often it happens<input value={f.painFreq} onChange={txt('painFreq')} style={hi('painFreq')} placeholder={player ? 'e.g. daily, about 40 times a week' : 'e.g. every month end, or on every launch'} /></label>
      <label>{player ? 'How many players or tickets it touches' : 'How much it touches for each operator'}<input value={f.painScale} onChange={txt('painScale')} style={hi('painScale')} placeholder={player ? 'e.g. about 120 tickets a month, 40 players' : 'e.g. 3 staff, about 15 manual reports a month'} /></label>
      <label className="full">Time or money it costs today (rough numbers are fine)<input value={f.painCost} onChange={txt('painCost')} style={hi('painCost')} placeholder={player ? 'e.g. about 10 agent hours a week, or $4k a month in refunds' : 'e.g. about 10 staff hours a week, or a renewal at risk'} /></label>

      <div className="full rm-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>2 · Who's asking</div>
      <label>Type{pick('askerType', ASKER_TYPES)}</label>
      <label>Which client, prospect or team<input value={f.askerName} onChange={txt('askerName')} style={hi('askerName')} placeholder="e.g. MODO, or Customer Success" /></label>

      <div className="full rm-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>3 · Evidence</div>
      <label className="full">Call notes, tickets, Reins flags or data that back it up (links welcome)
        <textarea value={f.evidence} onChange={txt('evidence')} style={hi('evidence')} aria-invalid={bad.has('evidence')} placeholder="e.g. Zendesk tag deposit-failed (120 tickets in Oct), call with MODO on 12 Nov" /></label>

      <div className="full rm-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>4 · Customer story</div>
      <label className="full">When (the situation)<input value={f.jtbdWhen} onChange={txt('jtbdWhen')} style={hi('jtbdWhen')} placeholder="e.g. a deposit fails" /></label>
      <label>Wants to (the job)<input value={f.jtbdJob} onChange={txt('jtbdJob')} style={hi('jtbdJob')} placeholder="e.g. see why it failed" /></label>
      <label>So they can (the outcome)<input value={f.jtbdOutcome} onChange={txt('jtbdOutcome')} style={hi('jtbdOutcome')} placeholder="e.g. retry without contacting support" /></label>
      {story && <p className="full" style={{ margin: 0, fontSize: 13, color: '#323232' }}>{story}</p>}

      <div className="full rm-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>5 · Proposed solution</div>
      <label className="full">What we could build, in product terms (Engineering shapes how during sizing)
        <textarea value={f.solution} onChange={txt('solution')} style={hi('solution')} aria-invalid={bad.has('solution')} placeholder="e.g. Show the failure reason and a retry link inside the chat" /></label>

      <div className="full rm-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>6 · Business impact (a directional guess)</div>
      <label>Level{pick('impactLevel', IMPACT_LEVELS)}</label>
      <label>What it moves{pick('impactLever', IMPACT_LEVERS)}</label>

      <div className="full rm-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>7 · Track</div>
      <label className="full">Which roadmap track it sits on{pick('track', TRACK_OPTS)}</label>
    </>
  )
}

/** Add an idea. Nothing is saved until every field is filled in. */
export function IdeaModal({ ctx, onClose }: { ctx: Ctx; onClose: () => void }) {
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [f, setF] = useState<Intake>(emptyIntake)
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const miss = useMemo(() => missingIntake(f), [f])
  const nameBad = name.trim().length < 3
  const total = 16, left = miss.length + (nameBad ? 1 : 0)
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
      <p className="rm-sub" style={{ marginTop: 8 }}>Every field is needed so the idea can be sized and scored in the cut line exercise without anyone chasing you for details. Rough numbers are fine.</p>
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
