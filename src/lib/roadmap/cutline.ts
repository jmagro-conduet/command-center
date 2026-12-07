// The cut line exercise. Pure (no imports) so it can be tested with `node --test`.
//
// Ideas are ranked (must haves first, then by RICE score). The line splits that list into what is committed for the quarter
// (above) and what waits (below). Until anyone moves an idea by hand the line is a count of slots down the ranking. Once someone
// does, the committed ideas are an explicit list, so any idea can be moved across the line whatever its score: that is how the
// final arguments get settled. Must haves always sit above the line.

export interface Ranked { key: string; must: boolean; score: number | null; effort: number | null }

export interface CutSplit {
  above: Ranked[]; below: Ranked[]
  manual: boolean                        // someone has moved ideas by hand
  movedAbove: Set<string>                // above the line, but the ranking alone would have left them below it
  movedBelow: Set<string>                // below the line, but the ranking alone would have put them above it
}

const round = (n: number) => Math.round(n * 100) / 100

/** `ranked` must be in rank order, best first. `committed` is the keys moved above by hand, or null/undefined when nobody has moved anything. */
export function splitCut(ranked: Ranked[], committed: string[] | null | undefined, slots: number): CutSplit {
  const manual = Array.isArray(committed)
  const keys = new Set(manual ? committed : [])
  // Slots count must haves (they take the first ones); a must have is above the line even when there are no slots at all.
  const musts = ranked.filter(r => r.must).length
  const fill = new Set(ranked.filter(r => !r.must && r.score != null).slice(0, Math.max(0, (Math.floor(slots) || 0) - musts)).map(r => r.key))
  const above = manual
    ? ranked.filter(r => r.must || keys.has(r.key))
    : ranked.filter(r => r.must || fill.has(r.key))
  const aboveKeys = new Set(above.map(r => r.key))
  const below = ranked.filter(r => !aboveKeys.has(r.key))
  // Where the line would sit if the ranking alone decided: after the same number of ideas.
  const byRank = new Set(ranked.slice(0, above.length).map(r => r.key))
  return {
    above, below, manual,
    movedAbove: new Set(above.filter(r => !byRank.has(r.key)).map(r => r.key)),
    movedBelow: new Set(below.filter(r => byRank.has(r.key)).map(r => r.key)),
  }
}

export interface CapacitySummary { used: number; unsized: number; capacity: number | null; left: number | null; over: number; pct: number }

/** Effort committed above the line against what the team can take on. `capacity` is engineers x sprints, or null until it is set. */
export function capacitySummary(above: Pick<Ranked, 'effort'>[], capacity: number | null): CapacitySummary {
  let used = 0, unsized = 0
  for (const r of above) { if (typeof r.effort === 'number' && !isNaN(r.effort)) used += r.effort; else unsized++ }
  used = round(used)
  const over = capacity !== null && used > capacity ? round(used - capacity) : 0
  return { used, unsized, capacity, left: capacity === null ? null : over ? 0 : round(capacity - used), over, pct: capacity ? Math.min(100, Math.round(used / capacity * 100)) : 0 }
}

/** Running effort down the committed list, one number per idea, so you can see where the line runs out of room. */
export function runningEffort(above: Pick<Ranked, 'effort'>[]): number[] {
  let t = 0
  return above.map(r => { if (typeof r.effort === 'number' && !isNaN(r.effort)) t += r.effort; return round(t) })
}

/** The committed list after one idea is moved across the line. Must haves are not in it: they are above the line whatever the list says. */
export function moveAcross(ranked: Ranked[], committed: string[] | null | undefined, slots: number, key: string, to: 'above' | 'below'): string[] {
  const cur = splitCut(ranked, committed, slots).above.filter(r => !r.must).map(r => r.key)
  if (to === 'above') return cur.includes(key) ? cur : [...cur, key]
  return cur.filter(k => k !== key)
}

/** One step of Fewer / More. Fewer drops the lowest-ranked committed idea below the line, More brings the best-ranked waiting one above. */
export function stepLine(ranked: Ranked[], committed: string[] | null | undefined, slots: number, direction: 'fewer' | 'more'): string[] | null {
  const { above, below } = splitCut(ranked, committed, slots)
  if (direction === 'fewer') {
    const last = [...above].reverse().find(r => !r.must)
    return last ? moveAcross(ranked, committed, slots, last.key, 'below') : null
  }
  return below[0] ? moveAcross(ranked, committed, slots, below[0].key, 'above') : null
}
