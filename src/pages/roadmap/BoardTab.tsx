import { useState } from 'react'
import type { Proj } from '../../lib/roadmap/logic'
import { TEAMS, TEAM_ORDER, TRACKS, WORST, carried, fmt, prevQid, qLabelOf, statusColumns, statusName, swatch } from '../../lib/roadmap/logic'
import type { Ctx } from './ui'
import { StatusChip } from './ui'

const CAP = 5

function NextMilestone({ p }: { p: Proj }) {
  const ms = p.milestones || []; if (!ms.length) return null
  const n = ms.find((m: any) => (+m.progress || 0) < 100), done = ms.filter((m: any) => (+m.progress || 0) >= 100).length
  return <span className="rm-kc-ms">{n ? <>Next milestone: <b>{n.name}</b>{n.target ? ' · ' + fmt(n.target) : ''}</> : 'All milestones done'} · {done} of {ms.length}</span>
}

// The Board shows the same projects as the Roadmap, in columns that are Linear's own project statuses.
export default function BoardTab({ ctx }: { ctx: Ctx }) {
  const { P, q } = ctx
  const [shutOpen, setShutOpen] = useState<Record<string, boolean>>({})
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const expand = (k: string) => setExpanded(s => new Set(s).add(k))
  const cols = statusColumns(P)
  const isClosedCol = (n: string) => P.some(p => statusName(p) === n && (p.state === 'completed' || p.state === 'canceled'))
  const isShut = (n: string) => isClosedCol(n) && !shutOpen[n]
  const inCol = (n: string, p: Proj) => statusName(p) === n
  const lanes = TEAM_ORDER.filter(t => t !== 'none' || P.some(p => p.team === t))
  const widths = cols.map(n => isShut(n) ? 88 : 272)
  const prev = qLabelOf(prevQid(q.today))

  const card = (p: Proj) => {
    const tot = (+p.done || 0) + (+p.open || 0), pct = tot ? Math.round((+p.done || 0) / tot * 100) : 0
    const closedOut = p.status === 'done' || p.status === 'canceled'
    const dates = p.status === 'canceled' ? 'Cancelled ' + fmt(p.canceledAt) : p.status === 'done' ? 'Closed ' + fmt(p.completedAt)
      : p.target ? 'Target ' + fmt(p.target) : p.start ? 'Started ' + fmt(p.start) + ' · no target' : 'Not dated'
    const faded = ['close', 'stale'].includes(p.status) && p.state === 'started'
    const t = TRACKS[p.track]
    // Linear says Planned but issues are already moving: worth fixing in Linear, so say so on the card.
    const started = p.state === 'planned' && (+p.inProgress || 0) + (+p.blocked || 0) + (+p.done || 0) > 0
    return (
      <button key={p.id} type="button" className={`rm-kc ${closedOut ? 'done' : ''} ${faded ? 'faded' : ''}`} onClick={() => ctx.open({ kind: 'project', id: p.id })}>
        <span className="rm-kc-c"><i className={p.trackFrom !== 'linear' ? 'sug' : ''} style={{ background: swatch(p.track) }} />{t ? t.t + ' ' + t.n : 'No track'}</span>
        <span className="rm-kc-t">{p.name}</span>
        {!closedOut ? <>
          <span className="rm-kc-r">
            <StatusChip s={p.status} />
            {started ? <span className="rm-chip plain">Work has started</span> : null}
            {+p.blocked ? <span className="rm-chip blk">{+p.blocked} blocked</span> : null}
            {carried(p, q) ? <span className="rm-chip plain">From {prev}</span> : null}
            <span>{dates}</span>
          </span>
          {tot && p.kind !== 'bucket' && ctx.counts ? <div className="rm-kbar" aria-label={`${pct}% of issues closed`}><i style={{ width: pct + '%' }} /><span>{+p.done || 0} of {tot} issues closed</span></div> : null}
          <NextMilestone p={p} />
        </> : <span className="rm-kc-r">{dates}</span>}
      </button>
    )
  }

  return (
    <div className="rm-sec">
      <div className="rm-sec-head">
        <div><h2>Board</h2><p>Every project in {ctx.initiative}, by delivery team and Linear status. The same projects as the Roadmap.</p></div>
      </div>
      <div className="rm-legend">
        {Object.values(TRACKS).map(t => <span key={t.t}><i style={{ background: t.c }} />{t.t} {t.n}</span>)}
        <span><i style={{ background: TRACKS.core.c, opacity: 0.5 }} />Lighter dot: track not labelled in Linear yet</span>
      </div>
      <div className="rm-scroll">
        <div className="rm-kb" style={{ gridTemplateColumns: '120px ' + widths.map(w => w === 88 ? '88px' : 'minmax(272px, 1fr)').join(' '), minWidth: 120 + widths.reduce((a, b) => a + b, 0) }}>
          <div className="rm-h">Team</div>
          {cols.map(n => {
            const count = P.filter(p => inCol(n, p)).length
            if (isClosedCol(n)) {
              const shut = isShut(n)
              return <div key={n} className="rm-h"><button type="button" className="rm-colt" aria-expanded={!shut} title={`${shut ? 'Show' : 'Hide'} ${n}`}
                onClick={() => setShutOpen(s => ({ ...s, [n]: !s[n] }))}><span>{n}</span><span>{count} {shut ? '›' : '‹'}</span></button></div>
            }
            return <div key={n} className="rm-h"><span>{n}</span><span>{count}</span></div>
          })}
          {lanes.map(team => {
            const mine = P.filter(p => p.team === team)
            return [
              <div key={team + 'l'} className="rm-lane"><b>{TEAMS[team]}</b><span>{mine.filter(p => p.state === 'started').length} in progress</span></div>,
              ...cols.map(n => {
                const list = mine.filter(p => inCol(n, p)).sort((a, b) =>
                  a.state === 'completed' ? String(b.completedAt).localeCompare(String(a.completedAt))
                    : a.state === 'canceled' ? String(b.canceledAt).localeCompare(String(a.canceledAt))
                      : WORST.indexOf(a.status) - WORST.indexOf(b.status) || String(a.target || '9').localeCompare(String(b.target || '9')))
                if (isShut(n)) {
                  return <div key={team + n} className="rm-kcol shut" data-col={n}>
                    {list.length
                      ? <button type="button" className="rm-kcount" title={`Show ${list.length}`} onClick={() => setShutOpen(s => ({ ...s, [n]: true }))}>{list.length}</button>
                      : <span className="rm-kempty">–</span>}
                  </div>
                }
                let main = list, tidy: Proj[] = []
                if (list.length && list[0].state === 'started') { tidy = list.filter(p => ['close', 'stale'].includes(p.status)); main = list.filter(p => !tidy.includes(p)) }
                const moreKey = `${team}-${n}`, tidyKey = `${team}-${n}-tidy`
                const showAll = expanded.has(moreKey), showTidy = expanded.has(tidyKey)
                return (
                  <div key={team + n} className="rm-kcol" data-col={n}>
                    {(showAll ? main : main.slice(0, CAP)).map(card)}
                    {!showAll && main.length > CAP && <button type="button" className="rm-kmore" onClick={() => expand(moreKey)}>+{main.length - CAP} more</button>}
                    {tidy.length > 0 && (showTidy
                      ? <><button type="button" className="rm-kgrp" disabled>{tidy.length} to wrap up in Linear</button>{tidy.map(card)}</>
                      : <button type="button" className="rm-kgrp" aria-expanded="false" onClick={() => expand(tidyKey)}>{tidy.length} to wrap up in Linear ›</button>)}
                    {!list.length && <span className="rm-kempty">–</span>}
                  </div>
                )
              }),
            ]
          })}
          {!lanes.length && <div className="rm-state" style={{ gridColumn: '1/-1' }}>No projects are in {ctx.initiative} in Linear yet.</div>}
        </div>
      </div>
    </div>
  )
}
