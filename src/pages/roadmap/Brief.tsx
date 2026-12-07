import { createPortal } from 'react-dom'
import { useMemo } from 'react'
import { ALIGN, HOR, IMPACT, TRACKS, candidates, fmt } from '../../lib/roadmap/logic'
import type { Brief, Intake } from '../../lib/roadmap/intake'
import { ASKER_TYPES, authorName, IMPACT_LEVELS, IMPACT_LEVERS, briefBlocker, buildBrief, briefText } from '../../lib/roadmap/intake'
import type { Ctx } from './ui'
import { Modal } from './ui'

// A one-page read of an idea for the team to use while finalizing scoring and estimates: what the author submitted,
// where the RICE inputs stand, and what is still open. Read-only, so anyone who can see the roadmap can open it.

const lab = (opts: [string, string][], k?: unknown) => (opts.find(o => o[0] === String(k ?? '')) || ['', ''])[1]

/** The headed sections of a brief (the problem, who is asking, ...). The idea drawer reuses them so it reads the same way. */
export function BriefSections({ b, skip = [], children }: { b: Brief | null; skip?: string[]; children?: React.ReactNode }) {
  return (
    <div className="rm-brief rm-brief--drawer">
      {b && b.sections.filter(s => !skip.includes(s.h)).map(s => (
        <section key={s.h}>
          <h3>{s.h}</h3>
          {s.text && <p>{s.text}</p>}
          {s.rows && s.rows.length > 0 && <dl>{s.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        </section>
      ))}
      {children}
    </div>
  )
}

/** Builds an idea's brief from the loaded data: what the author submitted, the current RICE inputs and where it ranks. */
export function briefOf(ctx: Ctx, id: string): Brief | null {
  const all = candidates(ctx.v)
  const idx = all.findIndex(x => x.key === id)
  const c = all[idx]
  const it = c && c.ref.type === 'item' ? ctx.v.items.get(c.ref.id) : null
  if (!c || !it) return null
  const r = (c.r || {}) as Record<string, unknown>
  const iv = (it.intake || null) as Record<string, string> | null
  return buildBrief({
    title: it.title, list: (HOR[it.horizon] || '').replace(' (Miro)', ''), submittedBy: authorName(it.submittedBy),
    added: c.added ? fmt(c.added.slice(0, 10)) : '', intake: iv, story: it.story || '', note: it.note || '',
    labels: {
      asker: lab(ASKER_TYPES, iv?.askerType), impact: lab(IMPACT_LEVELS, iv?.impactLevel), lever: lab(IMPACT_LEVERS, iv?.impactLever),
      track: iv?.track && TRACKS[iv.track] ? `${TRACKS[iv.track].t} ${TRACKS[iv.track].n}` : '',
      riceImpact: lab(IMPACT, r.impact), mustAlign: ALIGN[String(r.mustAlign ?? '')] || '',
    },
    rice: r, score: c.score, rank: idx + 1, total: all.length,
  })
}

function BriefPage({ b, showTitle }: { b: Brief; showTitle?: boolean }) {
  return (
    <article className="rm-brief">
      {showTitle && <><h1>{b.title}</h1><p className="rm-brief-meta">{b.meta}</p></>}
      {b.sections.map(s => (
        <section key={s.h}>
          <h3>{s.h}</h3>
          {s.text && <p>{s.text}</p>}
          {s.rows && s.rows.length > 0 && <dl>{s.rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        </section>
      ))}
      <section className={`rm-brief-open ${b.open.length ? 'bad' : 'ok'}`}>
        <h3>{b.open.length ? 'Still open' : 'Ready for the cut line'}</h3>
        {b.open.length ? <ul>{b.open.map(o => <li key={o}>{o}</li>)}</ul> : <p>Everything is submitted and all four RICE inputs are set.</p>}
      </section>
    </article>
  )
}

export function BriefModal({ ctx, id, onClose }: { ctx: Ctx; id: string; onClose: () => void }) {
  const it = ctx.v.items.get(id)
  const b = useMemo(() => briefOf(ctx, id), [ctx.v, id])   // eslint-disable-line react-hooks/exhaustive-deps
  // Same gate as the button: no brief until the submission is complete.
  if (!it || !b || briefBlocker(it.intake as Partial<Intake> | null | undefined)) return null

  const copy = async () => {
    try { await navigator.clipboard.writeText(briefText(b)); ctx.toast('Brief copied') } catch { ctx.toast("Couldn't copy. Use Print or save as PDF.") }
  }

  return (
    <>
      <Modal eyebrow="Idea brief" title={b.title} onClose={onClose}>
        <p className="rm-brief-meta">{b.meta}</p>
        <BriefPage b={b} />
        <div className="rm-actions rm-brief-actions">
          <button type="button" className="rm-btn rm-btn--ghost" onClick={onClose}>Close</button>
          <button type="button" className="rm-btn rm-btn--ghost" onClick={copy}>Copy as text</button>
          <button type="button" className="rm-btn" onClick={() => window.print()}>Print or save as PDF</button>
        </div>
      </Modal>
      {/* Print-only copy: the stylesheet hides the rest of the page while printing. */}
      {createPortal(<div className="rm-brief-print"><BriefPage b={b} showTitle /></div>, document.body)}
    </>
  )
}