import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, FileText, Gauge, Pencil, Star } from 'lucide-react'
import type { Candidate } from '../../lib/roadmap/logic'
import { ALIGN, CONF, HOR, IMPACT, candidates, doneIdeas, fmt } from '../../lib/roadmap/logic'
import type { Intake } from '../../lib/roadmap/intake'
import { REACH, authorName, briefBlocker, capacityOf, reachLabel, snapReach } from '../../lib/roadmap/intake'
import { capacitySummary, moveAcross, runningEffort, splitCut, stepLine } from '../../lib/roadmap/cutline'
import type { Ctx } from './ui'
import { deleteIdea, markIdeaDone, saveErr } from './helpers'
import { ConfirmModal } from './ui'
import { IdeaModal } from './IdeaForm'
import { BriefModal } from './Brief'

// The day it was marked done where the person is, not in UTC, so an evening tick does not read as tomorrow.
const localDay = (iso: string) => { const d = new Date(iso); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

type Sort = 'rank' | 'new' | 'old'
type Filter = 'all' | 'active' | 'must' | 'unscored' | 'done'

export default function FutureFocusTab({ ctx }: { ctx: Ctx }) {
  const { v } = ctx
  const [sort, setSort] = useState<Sort>('rank')
  const [filter, setFilter] = useState<Filter>('active')
  const [ideaOpen, setIdeaOpen] = useState(false)
  const [briefId, setBriefId] = useState<string | null>(null)
  const [delKey, setDelKey] = useState<string | null>(null)
  const [delBusy, setDelBusy] = useState(false)

  const all = candidates(v)
  const C = filter === 'active' ? all.filter(c => !c.parked) : filter === 'must' ? all.filter(c => c.must) : filter === 'unscored' ? all.filter(c => c.score == null && !c.must) : all.slice()
  if (sort === 'new') C.sort((a, b) => String(b.added).localeCompare(String(a.added)))
  if (sort === 'old') C.sort((a, b) => String(a.added || '9').localeCompare(String(b.added || '9')))
  const slots = Math.max(0, (v.planning && +v.planning.cutline) || 0)
  const scored = all.filter(c => c.score != null).length, musts = all.filter(c => c.must).length
  const doneList = doneIdeas(v)
  const doneMode = filter === 'done'
  const showCut = sort === 'rank' && !doneMode
  // Edit mode (the header toggle) is for typing into cells and deleting. Moving across the line, marking done and reopening show for anyone who can edit.
  const ed = ctx.canEdit && ctx.editing

  // The cut line. It is worked out on every idea, not on what the filter shows, so the totals never depend on the view.
  const committed: string[] | null = Array.isArray(v.planning?.committed) ? (v.planning!.committed as string[]) : null
  const ranked = all.map(c => ({ key: c.key, must: c.must, score: c.score, effort: typeof c.r.effort === 'number' ? (c.r.effort as number) : null }))
  const split = splitCut(ranked, committed, slots)
  const aboveKeys = new Set(split.above.map(r => r.key))
  const cap = capacityOf(v.planning && v.planning.engineers, v.planning && v.planning.sprints)
  const sum = capacitySummary(split.above, cap)
  // The idea that takes the committed list past capacity, so the room can argue about that one.
  const running = runningEffort(split.above)
  const tipIdx = sum.capacity === null ? -1 : running.findIndex(n => n > sum.capacity!)
  const tipKey = tipIdx >= 0 ? split.above[tipIdx].key : null
  const tipTitle = tipKey ? all.find(c => c.key === tipKey)?.title : undefined
  // In rank order the committed ideas come first, then the line, then the rest. Other sorts have no line.
  const ordered = showCut ? [...C.filter(c => aboveKeys.has(c.key)), ...C.filter(c => !aboveKeys.has(c.key))] : C
  const cutIndex = showCut ? C.filter(c => aboveKeys.has(c.key)).length : -1

  async function saveRice(key: string, k: string, raw: string) {
    const cur: Record<string, any> = Object.assign({}, v.rice.get(key) || {}); delete cur.id
    const val = raw === '' ? null : Number(raw)
    if (val != null && (isNaN(val) || val < 0)) { ctx.toast('Use a number of 0 or more.'); return }
    cur[k] = val; cur.updatedAt = new Date().toISOString()
    try { await ctx.writer.set('rice', key, cur) } catch (e) { ctx.toast(saveErr(e, "Couldn't save the score. Try again.")) }
  }
  // Moving an idea across the line saves the committed list for everyone. Reset goes back to the ranking at the same size.
  async function writeLine(patch: Record<string, unknown>) {
    try { await (v.planning ? ctx.writer.update('meta', 'planning', patch) : ctx.writer.set('meta', 'planning', patch)) }
    catch (e) { ctx.toast(saveErr(e, "Couldn't move the line. Try again.")) }
  }
  // When the new list is exactly what the ranking gives, go back to the plain count so the line is not marked as set by hand.
  const commit = (next: string[]) => {
    const s = splitCut(ranked, next, 0)
    return writeLine(s.movedAbove.size + s.movedBelow.size === 0 ? { committed: null, cutline: s.above.length } : { committed: next })
  }
  const moveTo = (key: string, to: 'above' | 'below') => commit(moveAcross(ranked, committed, slots, key, to))
  const step = (d: 'fewer' | 'more') => { const next = stepLine(ranked, committed, slots, d); if (next) commit(next) }
  const resetLine = () => writeLine({ committed: null, cutline: split.above.length })
  async function markDone(c: Candidate) {
    if (c.ref.type !== 'item') return
    try { await markIdeaDone(ctx, c.ref.id); ctx.toast('Marked as done. It is under Done.') }
    catch (e) { ctx.toast(saveErr(e, "Couldn't mark it as done. Try again.")) }
  }
  async function reopen(id: string, from: string) {
    try { await ctx.writer.update('items', id, { horizon: from, doneAt: null, doneFrom: null, updatedAt: new Date().toISOString() }); ctx.toast('Back in Future Focus') }
    catch (e) { ctx.toast(saveErr(e, "Couldn't reopen it. Try again.")) }
  }
  const delItem = delKey ? all.find(c => c.key === delKey) : undefined
  async function confirmDelete() {
    if (!delItem || delItem.ref.type !== 'item') return
    setDelBusy(true)
    try { await deleteIdea(ctx, delItem.ref.id, delItem.key); ctx.toast('Idea deleted'); setDelKey(null) }
    catch (e) { ctx.toast(saveErr(e, "Couldn't delete the idea. Try again.")); setDelKey(null) }
    setDelBusy(false)
  }
  async function saveCapacity(k: 'engineers' | 'sprints', raw: string) {
    const val = raw === '' ? null : Number(raw)
    if (val != null && (isNaN(val) || val <= 0)) { ctx.toast('Use a number above 0.'); return }
    try { await (v.planning ? ctx.writer.update('meta', 'planning', { [k]: val }) : ctx.writer.set('meta', 'planning', { [k]: val })) }
    catch (e) { ctx.toast(saveErr(e, "Couldn't save the capacity. Try again.")) }
  }

  const num = (c: Candidate, k: string, step: string) => ed
    ? <input type="number" min="0" step={step} inputMode="decimal" key={`${c.key}-${k}-${c.r[k] ?? ''}`} defaultValue={c.r[k] ?? ''} aria-label={`${k} for ${c.title}`}
        title={k === 'effort' ? '0 means no dev effort' : undefined}
        onBlur={e => { if (e.target.value.trim() !== String(c.r[k] ?? '')) saveRice(c.key, k, e.target.value.trim()) }}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
    : <>{k === 'effort' && c.r[k] === 0 ? 'No dev' : (c.r[k] ?? '–')}</>
  // Reach is a pick of four. Whatever was typed before the picks existed shows as the bucket it falls in.
  const reachCell = (c: Candidate) => ed
    ? <select value={snapReach(c.r.reach) != null ? String(snapReach(c.r.reach)) : ''} aria-label={`reach for ${c.title}`} onChange={e => saveRice(c.key, 'reach', e.target.value)}>
        <option value="">–</option>{REACH.map(([val, short]) => <option key={val} value={val}>{val} · {short}</option>)}</select>
    : <>{reachLabel(c.r.reach) ?? '–'}</>
  const sel = (c: Candidate, k: string, opts: [string, string][]) => ed
    ? <select value={c.r[k] != null ? String(c.r[k]) : ''} aria-label={`${k} for ${c.title}`} onChange={e => saveRice(c.key, k, e.target.value)}>
        <option value="">–</option>{opts.map(([val, l]) => <option key={val} value={val}>{l}</option>)}
      </select>
    : <>{c.r[k] != null ? (k === 'conf' ? c.r[k] + '%' : c.r[k]) : '–'}</>

  const cutRow = (
    <tr key="cut" className="cut"><td colSpan={8}><div className="rm-cutline">
      <span>{split.above.length === 0 ? 'Nothing is above the line yet.' : 'Above the line: ' + split.above.length + (split.above.length === 1 ? ' idea' : ' ideas') + ', committed for the quarter.'}{split.manual ? ' The line is set by hand.' : ''}</span>
      {sum.over > 0 && <b className="rm-over">Over capacity by {sum.over} engineer-sprints{tipTitle ? '. ' + tipTitle + ' takes it over.' : ''}</b>}
      {ctx.canEdit && <span className="cb">
        <button type="button" className="rm-mbtn" onClick={() => step('fewer')}>Fewer</button>
        <button type="button" className="rm-mbtn" onClick={() => step('more')}>More</button>
        {split.manual && <button type="button" className="rm-mbtn" onClick={resetLine} title="Go back to the ranking at the same size">Reset to ranking</button>}
      </span>}
    </div></td></tr>
  )
  const rows: React.ReactNode[] = []
  ordered.forEach((c, i) => {
    if (showCut && i === cutIndex) rows.push(cutRow)
    const isAbove = aboveKeys.has(c.key)
    rows.push(
      <tr key={c.key} className={`${showCut && !isAbove ? 'below' : ''} ${c.must ? 'must' : ''} ${c.key === tipKey ? 'tip' : ''}`}>
        <td className="rm-rank">{i + 1}</td>
        <td>
          <button type="button" className="rm-ttl" onClick={() => ctx.open({ kind: 'cand', id: c.key })}>{c.title}</button>
          {c.must && <span className="rm-star" role="img" aria-label="Must have" title="Must have"><Star size={14} strokeWidth={1.5} fill="currentColor" /></span>}
          <div className="rm-sub-line">{c.src}{c.by ? ' · by ' + authorName(c.by) : ''}{c.added ? ' · added ' + fmt(c.added.slice(0, 10)) : ''}{showCut && split.movedAbove.has(c.key) ? ' · moved above by hand' : ''}{showCut && split.movedBelow.has(c.key) ? ' · moved below by hand' : ''}</div>
          {c.must && c.r.mustReason && <div className="rm-mustr">{ALIGN[c.r.mustAlign] || ''}{c.r.mustAlignDetail ? ': ' + c.r.mustAlignDetail : ''} · {c.r.mustReason}</div>}
        </td>
        <td className="num">{reachCell(c)}</td>
        <td className="num">{sel(c, 'impact', IMPACT)}</td>
        <td className="num">{sel(c, 'conf', CONF)}</td>
        <td className="num">{num(c, 'effort', '0.5')}</td>
        <td className="num">{c.score != null ? <span className="rm-score">{c.score.toFixed(1)}</span> : c.must ? <span className="rm-muted">–</span> : <span className="rm-chip plain">Not scored</span>}</td>
        <td className="num"><span className="rm-rowbtns">
          {ctx.canEdit && showCut && c.ref.type === 'item' && !c.must && <button type="button" className="rm-mbtn rm-ibtn" onClick={() => moveTo(c.key, isAbove ? 'below' : 'above')} aria-label={'Move ' + c.title + (isAbove ? ' below' : ' above') + ' the line'} title={isAbove ? 'Move below the line' : 'Move above the line'}>{isAbove ? <ArrowDown size={14} strokeWidth={1.5} /> : <ArrowUp size={14} strokeWidth={1.5} />}</button>}
          {c.ref.type === 'item' && (() => {
            // A brief is only offered once the submission is complete, so the team never reads a half-filled page.
            const why = briefBlocker(v.items.get(c.ref.id)?.intake as Partial<Intake> | null | undefined)
            return why
              ? <span title={why}><button type="button" className="rm-mbtn rm-ibtn" disabled aria-label={`Brief for ${c.title} is not available. ${why}`}><FileText size={14} strokeWidth={1.5} /></button></span>
              : <button type="button" className="rm-mbtn rm-ibtn" onClick={() => setBriefId(c.key)} aria-label={`One-page brief for ${c.title}`} title="One-page brief"><FileText size={14} strokeWidth={1.5} /></button>
          })()}
          {ctx.canEdit && (() => {
            const scored = c.score != null || c.must
            return <button type="button" className="rm-mbtn rm-ibtn" onClick={() => ctx.open({ kind: 'cand', id: c.key })} aria-label={(scored ? 'Edit ' : 'Score ') + c.title} title={scored ? 'Edit' : 'Score'}>{scored ? <Pencil size={14} strokeWidth={1.5} /> : <Gauge size={14} strokeWidth={1.5} />}</button>
          })()}
          {ctx.canEdit && c.ref.type === 'item' && <button type="button" className="rm-mbtn rm-ibtn" onClick={() => markDone(c)} aria-label={'Mark ' + c.title + ' as done'} title="Mark as done"><Check size={14} strokeWidth={1.5} /></button>}
          {ed && c.ref.type === 'item' && <button type="button" className="rm-mbtn del" onClick={() => setDelKey(c.key)} aria-label={`Delete ${c.title}`}>Delete</button>}
        </span></td>
      </tr>)
  })
  if (showCut && cutIndex >= ordered.length) rows.push(cutRow)
  // Done: what was marked done, newest first. The score it had stays on the idea, so it can be reopened as it was.
  const doneRows = doneList.map(d => (
    <tr key={d.id} className="done">
      <td className="rm-rank"><Check size={14} strokeWidth={1.5} aria-hidden="true" /></td>
      <td>
        <span className="rm-ttl">{d.title}</span>
        <div className="rm-sub-line">Done {fmt(localDay(d.doneAt))} · was {HOR[d.from] || d.from}{d.by ? ' · by ' + authorName(d.by) : ''}</div>
      </td>
      <td colSpan={5} />
      <td className="num"><span className="rm-rowbtns">{ctx.canEdit && <button type="button" className="rm-mbtn" onClick={() => reopen(d.id, d.from)} aria-label={'Reopen ' + d.title}>Reopen</button>}</span></td>
    </tr>))

  const seg = <T extends string>(val: T, set: (v: T) => void, opts: [T, string][], label: string) => (
    <div className="rm-seg" role="group" aria-label={label}>{opts.map(([k, l]) => <button key={k} type="button" aria-pressed={val === k} onClick={() => set(k)}>{l}</button>)}</div>)

  return (
    <div className="rm-sec">
      <div className="rm-sec-head">
        <div><h2>Future Focus</h2><p>Ideas and backlog we could pick up next, ranked by RICE score. Work already in Linear lives on the other tabs, not here. Only what sits above the line is committed for the next slot of capacity. Score items before quarterly planning so a change in plans (a slot opening up, a new customer ask) is a quick re-rank, not a new estimating session.</p></div>
        {ctx.canEdit && !ideaOpen && <button type="button" className="rm-btn rm-btn--sm" onClick={() => setIdeaOpen(true)}>Add an idea</button>}
      </div>
      {ctx.canEdit && ideaOpen && <IdeaModal ctx={ctx} onClose={() => setIdeaOpen(false)} />}
      {briefId && <BriefModal ctx={ctx} id={briefId} onClose={() => setBriefId(null)} />}
      {delItem && (
        <ConfirmModal title="Delete this idea?" confirmLabel="Delete idea" busy={delBusy} onConfirm={confirmDelete} onClose={() => setDelKey(null)}>
          <p style={{ margin: 0 }}><b>{delItem.title}</b> will be removed from Future Focus along with its submission details and any RICE score. <b>This can't be undone.</b></p>
        </ConfirmModal>
      )}
      <div className="rm-capacity">
        <div><b>Capacity</b> <span className="rm-muted">Estimates are in engineer-sprints: one engineer for one sprint is 1. Engineers times sprints in the quarter is what the team can take on.</span></div>
        <div className="rm-capin">
          <label>Engineers{ed
            ? <input type="number" min="0" step="0.5" inputMode="decimal" key={'eng' + (v.planning?.engineers ?? '')} defaultValue={v.planning?.engineers ?? ''} placeholder="e.g. 4" onBlur={e => { if (e.target.value.trim() !== String(v.planning?.engineers ?? '')) saveCapacity('engineers', e.target.value.trim()) }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
            : <strong>{v.planning?.engineers ?? '–'}</strong>}</label>
          <label>Sprints in the quarter{ed
            ? <input type="number" min="0" step="1" inputMode="decimal" key={'spr' + (v.planning?.sprints ?? '')} defaultValue={v.planning?.sprints ?? ''} placeholder="e.g. 6" onBlur={e => { if (e.target.value.trim() !== String(v.planning?.sprints ?? '')) saveCapacity('sprints', e.target.value.trim()) }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
            : <strong>{v.planning?.sprints ?? '–'}</strong>}</label>
          <div className="rm-capout"><span>Available</span><strong>{cap === null ? '–' : cap}</strong><span>engineer-sprints</span></div>
        </div>
      </div>      <div className={'rm-capmeter' + (sum.over > 0 ? ' over' : '')} role="group" aria-label="Effort committed above the line">
        <div className="rm-capmeter-top">
          <span><strong>{sum.used}</strong> {sum.capacity === null ? 'engineer-sprints committed above the line' : 'of ' + sum.capacity + ' engineer-sprints committed'}</span>
          {sum.over > 0 ? <b className="rm-over">Over capacity by {sum.over}</b> : sum.left !== null && <span className="rm-muted">{sum.left} left</span>}
        </div>
        {sum.capacity !== null && <div className="rm-capbar" role="img" aria-label={sum.pct + ' percent of capacity committed'}><i style={{ width: sum.pct + '%' }} /></div>}
        {sum.capacity === null && <p className="rm-muted rm-capnote">Enter engineers and sprints to see whether the line fits.</p>}
        {sum.unsized > 0 && <p className="rm-capnote rm-unsized">{sum.unsized} {sum.unsized === 1 ? 'idea above the line has' : 'ideas above the line have'} no estimate yet, so the total is low.</p>}
      </div>
      <div className="rm-pbar">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {seg<Sort>(sort, setSort, [['rank', 'Rank'], ['new', 'Newest'], ['old', 'Oldest']], 'Sort by')}
          {seg<Filter>(filter, setFilter, [['all', 'All'], ['active', 'Exclude parked'], ['must', 'Must haves'], ['unscored', 'Not scored'], ['done', doneList.length ? 'Done (' + doneList.length + ')' : 'Done']], 'Show')}
        </div>
        <span className="rm-muted" style={{ fontSize: 13 }}>{scored} of {all.length} scored{musts ? ` · ${musts} must have${musts === 1 ? '' : 's'}` : ''}</span>
      </div>
      <div className="rm-tbl-scroll">
        <table className="rm-rice">
          <thead><tr><th>#</th><th>Item</th><th className="num">Reach</th><th className="num">Impact</th><th className="num">Confidence</th><th className="num">Effort</th><th className="num">Score</th><th /></tr></thead>
          <tbody>{doneMode
            ? (doneRows.length ? doneRows : <tr><td colSpan={8} className="rm-muted" style={{ padding: 20 }}>Nothing has been marked done yet. Use the tick on an idea to mark it done.</td></tr>)
            : (rows.length ? rows : <tr><td colSpan={8} className="rm-muted" style={{ padding: 20 }}>Nothing matches this filter.</td></tr>)}</tbody>
        </table>
      </div>
      <details className="rm-about rm-ricehelp">
      <summary>How RICE scoring works</summary>
      <div className="rm-rice-key" style={{ marginTop: 14 }}>
        <div className="rm-rk"><b>Reach</b>How many operators it touches: one (1), a few (2 to 4, scored 3), most (5 to 9, scored 7) or all (10).</div>
        <div className="rm-rk"><b>Impact</b>Per operator: 3 massive, 2 high, 1 medium, 0.5 low, 0.25 minimal.</div>
        <div className="rm-rk"><b>Confidence</b>100% evidence, 80% some evidence, 50% a hunch.</div>
        <div className="rm-rk"><b>Effort</b>Engineer-sprints: one engineer for one sprint is 1. Across product, engineering and Pixie. Enter 0 when it needs no engineering: it scores as if it were 0.5 and adds nothing to capacity.</div>
        <div className="rm-rk"><b>Score</b>Reach × Impact × Confidence ÷ Effort. A guide for the ELT, not a decision.</div>
        <div className="rm-rk"><b>Must have</b>Goes above every RICE score and above the line. Needs a reason and what it aligns to: a key result, a customer commitment, compliance or a contract.</div>
      </div>
      </details>
    </div>
  )
}
