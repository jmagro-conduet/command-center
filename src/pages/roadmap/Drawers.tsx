import { useEffect, useState } from 'react'
import type { Doc } from '../../lib/roadmap/logic'
import {
  ALIGN, CONF, HOR, IMPACT, TEAMS, TEAM_ORDER, TRACKS, WORST, candidates, fmt, riceScore, safeUrl, statusName,
} from '../../lib/roadmap/logic'
import type { Ctx, DrawerState } from './ui'
import { ConfirmModal, ExtLink, Modal, StatusChip } from './ui'
import { saveErr, newsWrite, deleteIdea } from './helpers'
import { ActChip, CatChip } from './NewsTab'
import { IntakeFields } from './IdeaForm'
import type { Intake } from '../../lib/roadmap/intake'
import { ASKER_TYPES, IMPACT_LEVELS, IMPACT_LEVERS, cleanIntake, emptyIntake, missingIntake, operatorsAffected, outcomeOf, scoreNoteOf, sizeOf, suggestImpact, suggestReach } from '../../lib/roadmap/intake'

const nowIso = () => new Date().toISOString()
const krAll = (ctx: Ctx): Doc[] => ((ctx.v.meta && ctx.v.meta.objectives) || []).flatMap((o: Doc) => (o.krs || []).map((k: Doc) => Object.assign({ obj: o.name }, k)))

// ---------- projects that share a name ----------
function GroupDrawer({ ctx, id }: { ctx: Ctx; id: string }) {
  const g = ctx.rows.find(x => x.id === id && x.kind === 'group')
  if (!g) return null
  const teams = TEAM_ORDER.filter(t => t !== 'none' && g.members.some(p => p.team === t))
  const tot = g.done + g.open, pct = tot ? Math.round(g.done / tot * 100) : 0
  return (
    <Modal eyebrow={`${g.members.length} projects in ${ctx.initiative}` + (TRACKS[g.track] ? ' · mostly ' + TRACKS[g.track].t + ' ' + TRACKS[g.track].n : '')} title={g.name} onClose={ctx.closeDrawer}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}><StatusChip s={g.status} /></div>
      {tot > 0 && ctx.counts && <div className="rm-why"><small>Issues across these projects</small>
        <div className="rm-prog" aria-label={`${pct}% of issues closed`}><i style={{ width: pct + '%' }} /></div>
        <div style={{ fontSize: 12, color: '#323232', marginTop: 4 }}>{g.done} closed · {g.open} open</div>
      </div>}
      <dl className="rm-facts">
        <dt>Who</dt><dd>{teams.map(t => TEAMS[t]).join(' + ') || 'No team yet'}</dd>
        <dt>Dates</dt><dd>{g.start ? 'From ' + fmt(g.start) : 'No start date'} · {g.target ? 'target ' + fmt(g.target) : 'no target date'}</dd>
      </dl>
      <ul className="rm-kids">
        {g.members.slice().sort((a, b) => WORST.indexOf(a.status) - WORST.indexOf(b.status)).map(p =>
          <li key={p.id}><button type="button" onClick={() => ctx.open({ kind: 'project', id: p.id })}>{p.name}</button><StatusChip s={p.status} /></li>)}
      </ul>
      <div className="rm-actions" style={{ marginTop: 14 }}>
        <button type="button" className="rm-btn rm-btn--ghost" onClick={() => { ctx.closeDrawer(); ctx.goTab('board') }}>See them on the Board</button>
      </div>
    </Modal>
  )
}

// ---------- Linear project ----------
function ProjectDrawer({ ctx, id }: { ctx: Ctx; id: string }) {
  const r = ctx.P.find(x => x.id === id)
  const [team, setTeam] = useState(r?.team || 'none')
  if (!r) return null
  const t = TRACKS[r.track]
  const total = (+r.done || 0) + (+r.open || 0), pct = total ? Math.round((+r.done || 0) / total * 100) : 0

  async function save(e: React.FormEvent) {
    e.preventDefault()
    try {
      if (team !== r!.team) await ctx.writer.update('overrides', r!.id, { team, updatedAt: nowIso() })
      ctx.closeDrawer(); ctx.toast('Saved')
    } catch (err) { ctx.toast(saveErr(err)) }
  }

  return (
    <Modal eyebrow={r.id + (t ? ' · ' + t.t + ' ' + t.n : '')} title={r.name} onClose={ctx.closeDrawer}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
        <StatusChip s={r.status} />
        <span className="rm-chip plain">{statusName(r)} in Linear</span>
        {r.trackFrom !== 'linear' && r.kind !== 'bucket' && <span className="rm-chip sug">Track suggested: add the {t ? t.t + ' ' + t.n : 'track'} label in Linear</span>}
      </div>
      <div className="rm-why"><small>Why this status</small>{r.why}
        {total > 0 && ctx.counts && <>
          <div className="rm-prog" aria-label={`${pct}% of issues closed`}><i style={{ width: pct + '%' }} /></div>
          <div style={{ fontSize: 12, color: '#323232', marginTop: 4 }}>{+r.done || 0} closed · {+r.inProgress || 0} in progress{+r.blocked ? ` · ${+r.blocked} blocked` : ''} · {(+r.open || 0) - (+r.inProgress || 0) - (+r.blocked || 0)} to do</div>
        </>}
      </div>
      <dl className="rm-facts">
        <dt>Team</dt><dd>{TEAMS[r.team] || 'Not assigned'} <span style={{ color: '#323232' }}>· {r.teamFrom === 'set' ? 'set in this dashboard' : r.teamFrom === 'assignees' ? 'from issue assignees' : r.teamFrom === 'lead' ? 'from project lead' : 'no one assigned'}</span></dd>
        {r.lead && <><dt>Lead in Linear</dt><dd>{r.lead}</dd></>}
        <dt>Dates</dt><dd>{r.start ? 'Start ' + fmt(r.start) : 'No start date'} · {r.target ? 'target ' + fmt(r.target) : 'no target date'}{r.completedAt ? ' · closed ' + fmt(r.completedAt) : ''}{r.canceledAt ? ' · cancelled ' + fmt(r.canceledAt) : ''}</dd>
        {r.initiatives && r.initiatives.length > 0 && <><dt>Initiatives</dt><dd>{r.initiatives.join(', ')}</dd></>}
        {safeUrl(r.url) && <><dt>Linear</dt><dd><ExtLink href={r.url}>Open the project in Linear ↗</ExtLink></dd></>}
      </dl>
      {(r.milestones || []).length > 0 && <ul className="rm-kids">{r.milestones.map((m: Doc, i: number) =>
        <li key={i}><span>{(+m.progress || 0) >= 100 ? '✓' : '◇'} {m.name}</span><span style={{ color: '#323232' }}>{m.target ? fmt(m.target) + ' · ' : ''}{+m.progress || 0}%</span></li>)}</ul>}
      {!r.target && !['done', 'canceled'].includes(r.status) && <p style={{ fontSize: 12, color: '#323232', margin: '12px 0 0' }}>Projects should have an end date. If this is ongoing work, it's better as a label or a saved view in Linear.</p>}
      {ctx.canEdit && (
        <form className="rm-form" onSubmit={save} noValidate>
          <label>Delivery team<select value={team} onChange={e => setTeam(e.target.value)}>{Object.entries(TEAMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <p className="full" style={{ margin: 0, fontSize: 12, color: '#323232' }}>Dates, status and track come from Linear. Change them there and the next sync picks them up.</p>
          <div className="full rm-actions"><button type="button" className="rm-btn rm-btn--ghost" onClick={ctx.closeDrawer}>Cancel</button><button type="submit" className="rm-btn">Save</button></div>
        </form>
      )}
    </Modal>
  )
}
// ---------- Future Focus candidate ----------
function CandidateDrawer({ ctx, id }: { ctx: Ctx; id: string }) {
  const c = candidates(ctx.v).find(x => x.key === id)
  const r: Doc = (c?.r as Doc) || ({} as Doc)
  const it = c && c.ref.type === 'item' ? ctx.v.items.get(c.ref.id) : null
  const s = (k: string) => (r[k] != null ? String(r[k]) : '')
  const [f, setF] = useState({
    reach: s('reach'), impact: s('impact'), conf: s('conf'), effort: s('effort'),
    note: scoreNoteOf(r),
    must: !!r.mustHave, mustReason: r.mustReason || '', mustAlign: r.mustAlign || '', mustAlignDetail: r.mustAlignDetail || '',
  })
  const [item, setItem] = useState({ title: it?.title || '', story: it?.story || '', owner: it?.owner || '', hor: it?.horizon || 'idea', note: it?.note || '' })
  const [intake, setIntake] = useState<Intake>(() => ({ ...emptyIntake(), ...((it?.intake as Partial<Intake>) || {}) }))
  const [err, setErr] = useState('')
  // Two views of the same modal: the idea with its scoring form, and a full edit view for its details.
  const [mode, setMode] = useState<'view' | 'edit'>('view')
  const [confirmDel, setConfirmDel] = useState(false)
  const [delBusy, setDelBusy] = useState(false)
  useEffect(() => { document.querySelector('.rm-modal')?.scrollTo(0, 0) }, [mode])
  if (!c) return null
  const iv = (it?.intake || null) as Partial<Intake> | null
  const totalReq = missingIntake(null).length
  const outcomeLine = outcomeOf(iv) || (it && it.story) || ''
  const lab = (opts: [string, string][], k?: string) => (opts.find(o => o[0] === k) || [k, k])[1] || ''
  const lacking = it && it.horizon === 'idea' ? missingIntake(iv) : []
  const numv = (x: string) => (x.trim() === '' ? null : Number(x))
  const pv = riceScore({ reach: numv(f.reach), impact: numv(f.impact), conf: numv(f.conf), effort: numv(f.effort) })
  const krs = krAll(ctx)
  // What the author said, offered as one-click suggestions. Nothing is filled in for you.
  const sgReach = suggestReach(iv), sgImpact = suggestImpact(iv)
  const CONF_WORDS: Record<string, string> = { '100': '100% · evidence', '80': '80% · some evidence', '50': '50% · a hunch' }
  const pickOne = (k: 'impact' | 'conf', v: string) => setF(p => ({ ...p, [k]: p[k] === v ? '' : v }))
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF(p => ({ ...p, [k]: e.target.value }))

  async function saveScore(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    const data: Record<string, any> = { reach: numv(f.reach), impact: numv(f.impact), conf: numv(f.conf), effort: numv(f.effort), scoreNote: f.note.trim() }
    if (['reach', 'effort'].some(k => data[k] != null && (isNaN(data[k]) || data[k] < 0))) { setErr('Reach and effort need to be numbers of 0 or more.'); return }
    if (data.reach != null && data.reach > 10) { setErr('Reach is the number of operators, from 0 to 10.'); return }
    if (f.must) {
      if (f.mustReason.trim().length < 15) { setErr('Give a reason for the must have, at least a full sentence.'); return }
      if (!f.mustAlign) { setErr('Choose what the must have aligns to.'); return }
      Object.assign(data, { mustHave: true, mustReason: f.mustReason.trim(), mustAlign: f.mustAlign, mustAlignDetail: f.mustAlignDetail.trim(), mustAt: r.mustHave ? (r.mustAt || nowIso()) : nowIso() })
    } else Object.assign(data, { mustHave: false, mustReason: '', mustAlign: '', mustAlignDetail: '', mustAt: '' })
    data.scoredAt = nowIso(); data.updatedAt = data.scoredAt
    try { await ctx.writer.set('rice', c!.key, data); ctx.closeDrawer(); ctx.toast(f.must ? 'Saved as a must have' : 'Score saved') } catch (er) { ctx.toast(saveErr(er, "Couldn't save the score. Try again.")) }
  }
  async function confirmDeleteIdea() {
    if (!it) return
    setDelBusy(true)
    try {
      await deleteIdea(ctx, it.id, c!.key)
      ctx.closeDrawer(); ctx.toast('Idea deleted')
    } catch (er) { ctx.toast(saveErr(er, "Couldn't delete the idea. Try again.")); setDelBusy(false); setConfirmDel(false) }
  }
  async function saveItem(e: React.FormEvent) {
    e.preventDefault()
    if (!item.title.trim() || !it) return
    const ci = cleanIntake(intake)
    // The story is the outcome line when it is filled in; otherwise keep the existing story.
    const story = outcomeOf(ci) || item.story.trim()
    try { await ctx.writer.update('items', it.id, { title: item.title.trim(), story, intake: ci, owner: item.owner.trim(), horizon: item.hor, note: item.note.trim(), updatedAt: nowIso() }); setMode('view'); ctx.toast('Details saved') } catch { ctx.toast("Couldn't save. Try again.") }
  }

  if (mode === 'edit' && it) {
    // Fields still missing are outlined in red as you work, and drop off as you fill them in.
    const miss = item.hor === 'idea' ? missingIntake(intake) : []
    const bad = new Set<string>(miss.map(m => m.key))
    return (
      <Modal eyebrow="Edit details" title={c.title} onClose={ctx.closeDrawer}>
        <button type="button" className="rm-back" onClick={() => setMode('view')}>← Back to the idea</button>
        {miss.length > 0 && <div className="rm-alert" role="alert"><div><strong>Still needed before the cut line</strong>{miss.map(m => m.label).join(', ')}.</div></div>}
        <form className="rm-form" onSubmit={saveItem} noValidate>
          <label className="full">Name<input value={item.title} onChange={e => setItem({ ...item, title: e.target.value })} /></label>
          {!it.intake && <label className="full">Customer story<textarea value={item.story} onChange={e => setItem({ ...item, story: e.target.value })} placeholder="Who uses it, what Raphie does, and what changes for them" /></label>}
          <IntakeFields f={intake} set={(k, v2) => setIntake(p => ({ ...p, [k]: v2 }))} bad={bad} />
          <label>Lead<input value={item.owner} onChange={e => setItem({ ...item, owner: e.target.value })} /></label>
          <label>List<select value={item.hor} onChange={e => setItem({ ...item, hor: e.target.value })}>{['idea', 'next', 'later', 'parked'].map(k => <option key={k} value={k}>{HOR[k].replace(' (Miro)', '')}</option>)}</select></label>
          <label className="full">Notes<textarea style={{ minHeight: 60 }} value={item.note} onChange={e => setItem({ ...item, note: e.target.value })} /></label>
          <div className="full rm-actions" style={{ alignItems: 'center' }}>
            {item.hor === 'idea' && <span className="rm-muted" style={{ marginRight: 'auto', fontSize: 13 }}>{totalReq - miss.length} of {totalReq} details done</span>}
            <button type="button" className="rm-btn rm-btn--ghost" onClick={() => setMode('view')}>Back</button>
            <button type="submit" className="rm-btn">Save details</button>
          </div>
        </form>
      </Modal>
    )
  }

  return (
    <Modal eyebrow={c.src + (c.added ? ' · added ' + fmt(c.added.slice(0, 10)) : '')} title={c.title} onClose={ctx.closeDrawer}>
      {c.must && <div style={{ marginTop: 10 }}><span className="rm-chip dark">Must have</span></div>}
      {lacking.length > 0 && <div className="rm-alert" role="alert">
        <div><strong>Not ready for the cut line</strong>{lacking.length === totalReq ? `None of the ${totalReq} required details are filled in yet.` : `Missing ${lacking.length} of ${totalReq} details: ${lacking.map(m => m.label).join(', ')}.`}</div>
        {ctx.canEdit && <button type="button" className="rm-btn rm-btn--danger" onClick={() => setMode('edit')}>Complete the details</button>}
      </div>}
      {it && outcomeLine && <div className="rm-why"><small>What should be possible</small>{outcomeLine}</div>}
      {it && !outcomeLine && lacking.length === 0 && <div className="rm-why"><small>What should be possible</small><span className="rm-miss">Not filled in yet. Add it in Edit details before scoring.</span></div>}
      {it && ctx.canEdit && lacking.length === 0 && <div className="rm-dactions"><button type="button" className="rm-btn rm-btn--ghost" onClick={() => setMode('edit')}>Edit details</button></div>}
      <dl className="rm-facts">
        <dt>Lead</dt><dd>{c.lead || 'Not set'}</dd>
        {iv && iv.problem && <><dt>Problem</dt><dd>{iv.problem}{iv.jtbdWho ? <span style={{ color: '#323232' }}> · felt by {iv.jtbdWho === 'player' ? 'players' : 'operators'}</span> : null}</dd></>}
        {operatorsAffected(iv) && <><dt>Operators affected</dt><dd>{operatorsAffected(iv)}</dd></>}
        {sizeOf(iv) && <><dt>How big</dt><dd>{sizeOf(iv)}</dd></>}
        {iv && iv.askerName && <><dt>Asked by</dt><dd>{[lab(ASKER_TYPES, iv.askerType), iv.askerName].filter(Boolean).join(': ')}</dd></>}
        {iv && iv.evidence && <><dt>Evidence</dt><dd>{iv.evidence}</dd></>}
        {iv && iv.solution && <><dt>Proposed solution</dt><dd>{iv.solution}</dd></>}
        {iv && iv.impactLevel && <><dt>Business impact</dt><dd>{lab(IMPACT_LEVELS, iv.impactLevel)}{iv.impactLever ? ' · moves ' + lab(IMPACT_LEVERS, iv.impactLever).toLowerCase() : ''}</dd></>}
        {iv && iv.track && TRACKS[iv.track] && <><dt>Track</dt><dd>{TRACKS[iv.track].t} {TRACKS[iv.track].n}</dd></>}
        {it && it.submittedBy && <><dt>Submitted by</dt><dd>{it.submittedBy}</dd></>}
        {it && it.note && <><dt>Notes</dt><dd>{it.note}</dd></>}
        {it && it.reason && <><dt>Why parked</dt><dd>{it.reason}</dd></>}
        {it && safeUrl(it.docUrl) && <><dt>Document</dt><dd><ExtLink href={it.docUrl}>Open the full doc ↗</ExtLink></dd></>}
        <dt>RICE</dt><dd>{c.score != null ? `Score ${c.score.toFixed(1)} (R ${r.reach} · I ${r.impact} · C ${r.conf}% · E ${r.effort})` : 'Not scored'}{r.scoredAt && <span style={{ color: '#323232' }}> · updated {fmt(String(r.scoredAt).slice(0, 10))}</span>}</dd>
        {c.must && <><dt>Must have because</dt><dd>{r.mustReason || ''}</dd><dt>Aligned to</dt><dd>{ALIGN[r.mustAlign] || ''}{r.mustAlignDetail ? ': ' + r.mustAlignDetail : ''}{r.mustAt && <span style={{ color: '#323232' }}> · set {fmt(String(r.mustAt).slice(0, 10))}</span>}</dd></>}
      </dl>
      {ctx.canEdit && <>
        <form className="rm-form" onSubmit={saveScore} noValidate>
          <div className="full rm-eyebrow" style={{ marginBottom: 0 }}>RICE score</div>
          <label>Reach · operators next quarter (0 to 10)<input type="number" min="0" step="1" inputMode="decimal" value={f.reach} onChange={set('reach')} placeholder="e.g. 3" />
            {sgReach && String(sgReach.value) !== f.reach
              ? <button type="button" className="rm-hintbtn" onClick={() => setF(p => ({ ...p, reach: String(sgReach.value) }))}>Use {sgReach.value}: {sgReach.why}</button>
              : !sgReach && operatorsAffected(iv) ? <small className="rm-hint">Author said: {operatorsAffected(iv)}</small> : null}</label>
          <label>Effort · engineer-sprints (1 engineer for 1 sprint = 1)<input type="number" min="0" step="0.5" inputMode="decimal" value={f.effort} onChange={set('effort')} placeholder="e.g. 4" /></label>
          <div className="full rm-pickrow"><span id="rm-pick-impact">Impact per operator</span>
            <div className="rm-seg wide" role="group" aria-labelledby="rm-pick-impact">
              {IMPACT.map(([v, l]) => <button key={v} type="button" aria-pressed={f.impact === v} onClick={() => pickOne('impact', v)}>{l}</button>)}
            </div>
            {sgImpact && f.impact !== sgImpact.value && <button type="button" className="rm-hintbtn" onClick={() => setF(p => ({ ...p, impact: sgImpact.value }))}>Use {sgImpact.value}: {sgImpact.why}</button>}
          </div>
          <div className="full rm-pickrow"><span id="rm-pick-conf">Confidence</span>
            <div className="rm-seg wide" role="group" aria-labelledby="rm-pick-conf">
              {CONF.map(([v]) => <button key={v} type="button" aria-pressed={f.conf === v} onClick={() => pickOne('conf', v)}>{CONF_WORDS[v] || v + '%'}</button>)}
            </div>
          </div>
          <label className="full">Notes (optional)<textarea style={{ minHeight: 60 }} value={f.note} onChange={set('note')} placeholder="e.g. 2 Pixie devs for 2 sprints. Cuts escalations on deposits." /></label>
          <p className="full" style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>{pv != null ? `Score ${pv.toFixed(1)}` : 'Fill in all four to get a score.'}</p>
          <div className="full rm-eyebrow" style={{ marginTop: 6, marginBottom: 0 }}>Must have</div>
          <label className="full rm-mustbox"><input type="checkbox" checked={f.must} onChange={e => setF(p => ({ ...p, must: e.target.checked }))} /><span>Mark as a must have. It goes above every RICE score and above the capacity line.</span></label>
          {f.must && <div className="full" style={{ display: 'grid', gap: 10 }}>
            <label>Why it's a must have (required)<textarea value={f.mustReason} onChange={set('mustReason')} placeholder="What happens if we don't do it, and who asked for it" /></label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <label>Aligned to (required)<select value={f.mustAlign} onChange={set('mustAlign')}><option value="">Choose one</option>{Object.entries(ALIGN).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label>Which one<input list="rm-krlist" value={f.mustAlignDetail} onChange={set('mustAlignDetail')} placeholder="e.g. RG-1, MODO contract clause 4" />
                <datalist id="rm-krlist">{krs.map(k => <option key={k.id} value={k.id + ' · ' + k.text} />)}</datalist></label>
            </div>
          </div>}
          {err && <p className="full rm-err">{err}</p>}
          <div className="full rm-actions"><button type="button" className="rm-btn rm-btn--ghost" onClick={ctx.closeDrawer}>Cancel</button><button type="submit" className="rm-btn">Save score</button></div>
        </form>
        {it && <div className="rm-delrow">
          <span>Added by mistake, or a duplicate? Deleting removes the idea and its score.</span>
          <button type="button" className="rm-btn rm-btn--danger" onClick={() => setConfirmDel(true)}>Delete idea</button>
        </div>}
        {confirmDel && it && (
          <ConfirmModal title="Delete this idea?" confirmLabel="Delete idea" busy={delBusy} onConfirm={confirmDeleteIdea} onClose={() => setConfirmDel(false)}>
            <p style={{ margin: 0 }}><b>{it.title}</b>{it.submittedBy ? <>, submitted by {it.submittedBy},</> : null} will be removed from Future Focus along with its submission details and any RICE score. <b>This can't be undone.</b></p>
          </ConfirmModal>
        )}
      </>}
    </Modal>
  )
}

// ---------- industry news ----------
function NewsDrawer({ ctx, id }: { ctx: Ctx; id: string }) {
  const n = ctx.v.news.get(id)
  const [f, setF] = useState({ title: n?.title || '', source: n?.source || '', date: n?.date || '', url: n?.url || '', aowner: n?.actionOwner || '', anote: n?.actionNote || '', summary: n?.summary || '', rel: n?.relevance || '', disc: n?.discussion || '' })
  if (!n) return null
  const url = safeUrl(n.url)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(p => ({ ...p, [k]: e.target.value }))
  async function save(e: React.FormEvent) {
    e.preventDefault(); if (!f.title.trim()) return
    ctx.closeDrawer()
    await newsWrite(ctx, n!.id, { title: f.title.trim(), source: f.source.trim(), date: f.date, url: f.url.trim(), actionOwner: f.aowner.trim(), actionNote: f.anote.trim(), summary: f.summary.trim(), relevance: f.rel.trim(), discussion: f.disc.trim() }, 'Saved')
  }
  return (
    <Modal eyebrow={'Industry news' + (n.date ? ' · ' + fmt(n.date) : '')} title={n.title} onClose={ctx.closeDrawer}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}><CatChip n={n} /><ActChip n={n} /></div>
      {n.summary && <div className="rm-why"><small>What happened</small>{n.summary}</div>}
      <dl className="rm-facts">
        <dt>Source</dt><dd>{n.source || ''}{url && <> · <ExtLink href={url}>Open link ↗</ExtLink></>}</dd>
        {n.relevance && <><dt>Why it might matter</dt><dd>{n.relevance}</dd></>}
        <dt>Team notes</dt><dd>{n.discussion || <span style={{ color: '#323232' }}>Not discussed yet</span>}</dd>
      </dl>
      {ctx.canEdit && (
        <form className="rm-form" onSubmit={save} noValidate>
          <label className="full">Headline<input value={f.title} onChange={set('title')} /></label>
          <label>Source<input value={f.source} onChange={set('source')} /></label>
          <label>Date<input type="date" value={f.date} onChange={set('date')} /></label>
          <label className="full">Link<input type="url" value={f.url} onChange={set('url')} /></label>
          <label>Action owner<input value={f.aowner} onChange={set('aowner')} /></label>
          <label>What needs doing<input value={f.anote} onChange={set('anote')} /></label>
          <label className="full">What happened<textarea style={{ minHeight: 60 }} value={f.summary} onChange={set('summary')} /></label>
          <label className="full">Why it might matter<textarea style={{ minHeight: 60 }} value={f.rel} onChange={set('rel')} /></label>
          <label className="full">Team notes<textarea style={{ minHeight: 60 }} value={f.disc} onChange={set('disc')} /></label>
          <div className="full rm-actions"><button type="submit" className="rm-btn">Save</button></div>
        </form>
      )}
    </Modal>
  )
}

export default function DrawerHost({ ctx, drawer }: { ctx: Ctx; drawer: DrawerState }) {
  if (!drawer) return null
  // key on kind+id so form state resets when one drawer swaps to another
  const k = drawer.kind + ('id' in drawer ? drawer.id : '')
  switch (drawer.kind) {
    case 'group': return <GroupDrawer key={k} ctx={ctx} id={drawer.id} />
    case 'project': return <ProjectDrawer key={k} ctx={ctx} id={drawer.id} />
    case 'cand': return <CandidateDrawer key={k} ctx={ctx} id={drawer.id} />
    case 'news': return <NewsDrawer key={k} ctx={ctx} id={drawer.id} />
  }
}

