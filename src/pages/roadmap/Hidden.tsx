import { useMemo, useState } from 'react'
import { hiddenProj, safeUrl } from '../../lib/roadmap/logic'
import type { Ctx } from './ui'
import { ExtLink } from './ui'
import { saveErr } from './helpers'

// Linear projects kept off the Roadmap and Board for the quarter being viewed, and why. Showing one overrides the rule and
// clears a hand-hide, and the daily sync leaves that choice alone (it never writes the overrides collection).

const STATE: Record<string, string> = { started: 'In progress', planned: 'Planned', backlog: 'Backlog', completed: 'Completed', canceled: 'Canceled' }

export default function HiddenProjects({ ctx }: { ctx: Ctx }) {
  const list = useMemo(() => hiddenProj(ctx.v, ctx.q), [ctx.v, ctx.q])
  const [busy, setBusy] = useState('')
  if (!ctx.isLive || list.length === 0) return null

  async function show(id: string, name: string) {
    setBusy(id)
    try { await ctx.writer.update('overrides', id, { hidden: false, shown: true, shownAt: new Date().toISOString() }); ctx.toast(`${name} is back on the roadmap`) }
    catch (e) { ctx.toast(saveErr(e, "Couldn't restore it. Try again.")) }
    setBusy('')
  }

  return (
    <details className="rm-about rm-hiddenp" id="rm-hidden">
      <summary>Hidden projects ({list.length})</summary>
      <p className="rm-sub" style={{ marginTop: 10 }}>
        Linear projects kept off the Roadmap and Board. A project shows for {ctx.q.qName} when it is Planned, In progress, In testing or Completed, has a start and a target date,
        and is tied to the {ctx.q.qName} initiative in Linear. Fix it in Linear and the next sync brings it in, or restore it here. Nothing here is deleted in Linear.
      </p>
      <ul className="rm-hidden-list">
        {list.map(p => (
          <li key={p.id}>
            <span>{p.name}<small>
              {STATE[p.state] || p.state} · {p.reason === 'hand' ? 'Hidden by hand' : p.misses.join(' · ')}
              {safeUrl(p.url) ? <> · <ExtLink href={p.url}>Linear ↗</ExtLink></> : null}
            </small></span>
            {ctx.canEdit && <button type="button" className="rm-mbtn" disabled={busy === p.id} onClick={() => show(p.id, p.name)}>{busy === p.id ? 'Restoring…' : 'Show on roadmap'}</button>}
          </li>
        ))}
      </ul>
    </details>
  )
}
