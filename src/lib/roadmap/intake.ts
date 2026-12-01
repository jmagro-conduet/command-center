// Idea intake -- what a submission must carry before it can be scored in the cut line exercise.
// Pure (no imports) so it can be tested with `node --test`. The fields mirror "Submitting new ideas" in the
// P&T Framework: Quarterly Planning Process. The point of the checks is that Prod never has to chase the author.

export const TRACK_KEYS = ['inbound', 'core', 'ops', 'growth', 'expansion'] as const
export const ASKER_TYPES: [string, string][] = [['client', 'Client'], ['prospect', 'Prospect'], ['internal', 'Internal team']]
export const WHO_OPTS: [string, string][] = [['player', 'player'], ['operator', 'operator']]
export const IMPACT_LEVELS: [string, string][] = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]
export const IMPACT_LEVERS: [string, string][] = [['revenue', 'Revenue'], ['retention', 'Retention'], ['cost', 'Cost'], ['risk', 'Risk']]

export interface Intake {
  problem: string; painFreq: string; painScale: string; painCost: string
  askerType: string; askerName: string
  evidence: string
  jtbdWhen: string; jtbdWho: string; jtbdJob: string; jtbdOutcome: string
  solution: string
  impactLevel: string; impactLever: string
  track: string
}

export const emptyIntake = (): Intake => ({
  problem: '', painFreq: '', painScale: '', painCost: '', askerType: '', askerName: '', evidence: '',
  jtbdWhen: '', jtbdWho: 'operator', jtbdJob: '', jtbdOutcome: '', solution: '', impactLevel: '', impactLever: '', track: '',
})

/** Required fields in form order: [key, label shown in "Still needed", minimum trimmed length for free text]. */
const REQUIRED: [keyof Intake, string, number][] = [
  ['problem', 'Problem or opportunity', 15],
  ['painFreq', 'How often it happens', 2],
  ['painScale', 'How many players, operators or tickets', 2],
  ['painCost', 'Time or money it costs today', 2],
  ['askerType', "Who's asking", 1],
  ['askerName', 'Which client, prospect or team', 2],
  ['evidence', 'Evidence', 8],
  ['jtbdWhen', 'Customer story: the situation', 5],
  ['jtbdWho', 'Customer story: player or operator', 1],
  ['jtbdJob', 'Customer story: the job', 5],
  ['jtbdOutcome', 'Customer story: the outcome', 5],
  ['solution', 'Proposed solution', 15],
  ['impactLevel', 'Business impact level', 1],
  ['impactLever', 'What it moves', 1],
  ['track', 'Track', 1],
]

const ENUMS: Partial<Record<keyof Intake, readonly string[]>> = {
  askerType: ASKER_TYPES.map(x => x[0]), jtbdWho: WHO_OPTS.map(x => x[0]),
  impactLevel: IMPACT_LEVELS.map(x => x[0]), impactLever: IMPACT_LEVERS.map(x => x[0]), track: TRACK_KEYS,
}

const clean = (s: unknown) => String(s ?? '').trim()

/** Fields that are missing or too thin, in form order. Empty array = ready for the cut line. */
export function missingIntake(f: Partial<Intake> | null | undefined): { key: keyof Intake; label: string }[] {
  const src = f || {}
  return REQUIRED.filter(([k, , min]) => {
    const v = clean(src[k])
    if (v.length < min) return true
    const allowed = ENUMS[k]
    return !!allowed && !allowed.includes(v)
  }).map(([key, label]) => ({ key, label }))
}

/** "When [situation], [player / operator] wants to [job], so they can [outcome]." */
export function jtbdSentence(f: Partial<Intake>): string {
  const w = clean(f.jtbdWhen), who = clean(f.jtbdWho) || 'operator', job = clean(f.jtbdJob), out = clean(f.jtbdOutcome)
  if (!w && !job && !out) return ''
  const strip = (s: string) => s.replace(/[.\s]+$/, '')
  return `When ${strip(w)}, ${who === 'player' ? 'a player' : 'an operator'} wants to ${strip(job)}, so they can ${strip(out)}.`
}

/** Trim every field and keep only known keys, so the stored document is predictable. */
export function cleanIntake(f: Partial<Intake>): Intake {
  const out = emptyIntake()
  for (const k of Object.keys(out) as (keyof Intake)[]) out[k] = clean(f[k]) || (k === 'jtbdWho' ? 'operator' : '')
  return out
}

/** The item document written to roadmap_docs `items`. `story` carries the JTBD sentence so existing views keep working. */
export function ideaDoc(f: Partial<Intake>, name: string, by: string | null, now: string, order: number): Record<string, unknown> {
  const intake = cleanIntake(f)
  return {
    title: clean(name), story: jtbdSentence(intake), intake, theme: '', horizon: 'idea', priority: '', owner: '', assignedTo: '',
    delivery: 'tbc', source: 'meeting', note: '', reason: '', order, submittedBy: by || '', createdAt: now, updatedAt: now,
  }
}

// ---------- capacity ----------
/** Engineer-sprints available: engineers x sprints in the quarter. Null until both are positive numbers. */
export function capacityOf(engineers: unknown, sprints: unknown): number | null {
  const e = Number(engineers), s = Number(sprints)
  return Number.isFinite(e) && Number.isFinite(s) && e > 0 && s > 0 ? Math.round(e * s * 100) / 100 : null
}

/** Effort of the first `n` ranked rows (those above the cut line). Rows with no effort count as unsized. */
export function effortAbove(rows: { effort: unknown }[], n: number): { used: number; unsized: number } {
  let used = 0, unsized = 0
  for (const r of rows.slice(0, Math.max(0, n))) {
    const e = typeof r.effort === 'number' && !isNaN(r.effort) ? r.effort : null
    if (e === null) unsized++; else used += e
  }
  return { used: Math.round(used * 100) / 100, unsized }
}
