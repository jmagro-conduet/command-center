// Idea intake -- what a submission must carry before it can be briefed and scored in the cut line exercise.
// Pure (no imports) so it can be tested with `node --test`. Five answers are required, all quick: the problem, who is asking,
// how big it is, what should be possible when it is done, and the evidence. Everything else (a proposed solution, business impact,
// track, which operators) is optional: the author adds it if they know it, and Prod sets the rest while scoring.

export const TRACK_KEYS = ['inbound', 'core', 'ops', 'growth', 'expansion'] as const
export const ASKER_TYPES: [string, string][] = [['client', 'Client'], ['prospect', 'Prospect'], ['internal', 'Internal team']]
export const WHO_OPTS: [string, string][] = [['player', 'player'], ['operator', 'operator']]
/** How many of our operators feel the problem. Optional: it sizes Reach (operators, 0 to 10) without making old ideas incomplete. */
export const OPS_SCOPES: [string, string][] = [['all', 'All operators'], ['some', 'Some operators'], ['one', 'One operator']]
export const IMPACT_LEVELS: [string, string][] = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]
export const IMPACT_LEVERS: [string, string][] = [['revenue', 'Revenue'], ['retention', 'Retention'], ['cost', 'Cost'], ['risk', 'Risk']]

export interface Intake {
  problem: string
  size: string; outcome: string            // required: how big it is, and what should be possible when it is done
  painFreq: string; painScale: string; painCost: string      // older ideas: how big it is, as three answers (read as one, see sizeOf)
  opsScope: string; opsWho: string          // optional: which operators feel it
  askerType: string; askerName: string
  evidence: string
  jtbdWhen: string; jtbdWho: string; jtbdJob: string; jtbdOutcome: string
  solution: string
  impactLevel: string; impactLever: string
  track: string
}

export const emptyIntake = (): Intake => ({
  problem: '', size: '', outcome: '', painFreq: '', painScale: '', painCost: '', opsScope: '', opsWho: '', askerType: '', askerName: '', evidence: '',
  jtbdWhen: '', jtbdWho: 'operator', jtbdJob: '', jtbdOutcome: '', solution: '', impactLevel: '', impactLever: '', track: '',
})

const clean = (s: unknown) => String(s ?? '').trim()

/** How big the problem is, as one line. Older ideas kept it as three answers (how often, how many, what it costs); those read as one. */
export function sizeOf(f: Partial<Intake> | null | undefined): string {
  const src = f || {}
  return clean(src.size) || [src.painFreq, src.painScale, src.painCost].map(clean).filter(Boolean).join(' · ')
}

/** What should be possible once this is done. Older ideas kept it as a three-part customer story; that reads as the same thing. */
export function outcomeOf(f: Partial<Intake> | null | undefined): string {
  const src = f || {}
  const own = clean(src.outcome)
  if (own) return own
  return clean(src.jtbdWhen) && clean(src.jtbdJob) && clean(src.jtbdOutcome) ? jtbdSentence(src) : ''
}

/** The five required answers in form order: [key, label shown in "Still needed", minimum trimmed length, how to read it]. */
const REQUIRED: { key: keyof Intake; label: string; min: number; read: (f: Partial<Intake>) => string }[] = [
  { key: 'problem', label: 'The problem', min: 15, read: f => clean(f.problem) },
  { key: 'askerName', label: "Who's asking", min: 2, read: f => clean(f.askerName) },
  { key: 'size', label: 'How big it is', min: 3, read: f => sizeOf(f) },
  { key: 'outcome', label: 'What should be possible', min: 8, read: f => outcomeOf(f) },
  { key: 'evidence', label: 'Evidence (or "none yet")', min: 4, read: f => clean(f.evidence) },
]

/** Required answers that are missing or too thin, in form order. Empty array = ready for the brief and the cut line. */
export function missingIntake(f: Partial<Intake> | null | undefined): { key: keyof Intake; label: string }[] {
  const src = f || {}
  return REQUIRED.filter(r => r.read(src).length < r.min).map(r => ({ key: r.key, label: r.label }))
}
/** "All operators", "Some operators: MODO, Soaring Eagle" or "" when the author did not say. */
export function operatorsAffected(f: Partial<Intake> | null | undefined): string {
  const src = f || {}
  const scope = OPS_LABEL[clean(src.opsScope)] || ''
  const who = clean(src.opsWho)
  return scope ? (who ? `${scope}: ${who}` : scope) : who
}
const OPS_LABEL: Record<string, string> = Object.fromEntries(OPS_SCOPES)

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

/** The item document written to roadmap_docs `items`. `story` carries the outcome line so existing views keep working. */
export function ideaDoc(f: Partial<Intake>, name: string, by: string | null, now: string, order: number): Record<string, unknown> {
  const intake = cleanIntake(f)
  return {
    title: clean(name), story: outcomeOf(intake), intake, theme: '', horizon: 'idea', priority: '', owner: '', assignedTo: '',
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

// ---------- RICE scoring suggestions ----------
// The scorer sets Reach, Impact, Confidence and Effort. What the author already said is offered as a one-click suggestion, never applied.

/** A readable author name from the email an idea was submitted with: john.magro@conduet.com is John Magro. Anything without an @ is kept as it is. */
export function authorName(by: unknown): string {
  const s = typeof by === 'string' ? by.trim() : ''
  if (!s) return ''
  if (!s.includes('@')) return s
  return s.split('@')[0].split(/[._-]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ') || s
}

/** Reach is out of the operators we have live. */
export const LIVE_OPERATORS = 10

/** Reach is a pick, not a number: [score, short label, full label]. One operator, a few (2 to 4), most (5 to 9), all. */
export const REACH: [string, string, string][] = [
  ['1', 'One', 'One operator'], ['3', 'A few', 'A few operators (2 to 4)'], ['7', 'Most', 'Most operators (5 to 9)'], ['10', 'All', 'All operators'],
]

/** Any stored reach snaps to its bucket's score (1, 3, 7 or 10), so ideas scored with a typed number still land on a pick. Nothing or 0 is not set. */
export function snapReach(n: unknown): number | null {
  if (n === null || n === undefined || n === '') return null
  const x = Number(n)
  if (isNaN(x) || x <= 0) return null
  return x <= 1 ? 1 : x <= 4 ? 3 : x <= 9 ? 7 : 10
}
export function reachLabel(n: unknown, long = false): string | null {
  const s = snapReach(n)
  const row = s === null ? undefined : REACH.find(([v]) => v === String(s))
  return row ? row[long ? 2 : 1] : null
}

/** Reach suggested by the idea's "Operators affected": one operator is "One", the operators named are counted into a bucket, all is "All". */
export function suggestReach(f: Partial<Intake> | null | undefined): { value: number; why: string } | null {
  const src = f || {}
  const scope = clean(src.opsScope)
  if (scope === 'one') return { value: 1, why: 'one operator' }
  if (scope === 'all') return { value: LIVE_OPERATORS, why: 'all operators' }
  const named = clean(src.opsWho).split(/,|;|\n|\band\b/i).map(s => s.trim()).filter(Boolean).length
  if (scope === 'some' && named > 0) return { value: snapReach(named) as number, why: `${named} operator${named === 1 ? '' : 's'} named` }
  return null
}

/** Impact suggested by the author's optional High / Medium / Low guess. */
export function suggestImpact(f: Partial<Intake> | null | undefined): { value: string; why: string } | null {
  const level = clean((f || {}).impactLevel)
  const map: Record<string, [string, string]> = { high: ['2', 'High'], medium: ['1', 'Medium'], low: ['0.5', 'Low'] }
  return map[level] ? { value: map[level][0], why: `author guessed ${map[level][1].toLowerCase()} impact` } : null
}

/** One optional scoring note. Scores saved under the old form kept four notes (one per input); those read as one. */
export function scoreNoteOf(r: Record<string, unknown> | null | undefined): string {
  const src = r || {}
  const own = clean(src.scoreNote)
  if (own) return own
  return [src.reachNote, src.impactNote, src.confNote, src.effortNote].map(clean).filter(Boolean).join(' · ')
}

// ---------- one-page brief ----------
// Turns what the author submitted, plus the current RICE inputs, into a one-pager the team reads while scoring
// and sizing. Pure: the component resolves display labels, this decides what to say and what is still open.

export interface BriefInput {
  title: string; list: string; submittedBy: string; added: string
  intake: Partial<Intake> | null; story: string; note: string
  labels: { asker: string; impact: string; lever: string; track: string; riceImpact: string; mustAlign: string }
  rice: Record<string, unknown>; score: number | null; rank: number | null; total: number
}
export interface BriefSection { h: string; text?: string; rows?: [string, string][] }
export interface Brief { title: string; meta: string; sections: BriefSection[]; open: string[] }

const has = (v: unknown) => clean(v) !== ''
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v))

/** Empty when a brief can be made, otherwise the reason it can't. A brief is only worth the team's time once the submission is in a decent place. */
export function briefBlocker(f: Partial<Intake> | null | undefined): string {
  const n = missingIntake(f).length
  if (n === 0) return ''
  if (n === missingIntake(null).length) return 'No submission details yet. Add them to unlock the brief.'
  return `${n} submission detail${n === 1 ? ' is' : 's are'} still missing. Complete them to unlock the brief.`
}

export function buildBrief(i: BriefInput): Brief {
  const n = i.intake || {}
  const r = i.rice || {}
  const sections: BriefSection[] = []
  const NONE = 'Not provided', LATER = 'To be set in scoring'

  const pain: [string, string][] = []
  if (has(n.problem) && has(n.jtbdWho)) pain.push(['Felt by', clean(n.jtbdWho) === 'player' ? 'Players' : 'Operators'])
  if (operatorsAffected(n)) pain.push(['Operators', operatorsAffected(n)])
  if (sizeOf(n)) pain.push(['How big', sizeOf(n)])
  sections.push({ h: 'The problem', text: clean(n.problem) || NONE, rows: pain })
  sections.push({ h: 'Who is asking', text: has(n.askerName) ? `${i.labels.asker ? i.labels.asker + ': ' : ''}${clean(n.askerName)}` : NONE })
  sections.push({ h: 'Evidence', text: clean(n.evidence) || NONE })
  sections.push({ h: 'What should be possible', text: outcomeOf(n) || clean(i.story) || NONE })
  sections.push({ h: 'Proposed solution', text: clean(n.solution) || 'To be shaped during sizing' })
  sections.push({
    h: 'Business impact', rows: [
      // Ideas are no longer asked for an impact level; older ones that have one keep showing it.
      ...(i.labels.impact ? [['Level', i.labels.impact] as [string, string]] : []),
      ['Moves', i.labels.lever || LATER], ['Track', i.labels.track || LATER],
    ],
  })

  const reach = snapReach(r.reach), conf = numOrNull(r.conf), effort = numOrNull(r.effort)
  const rows: [string, string][] = [
    ['Reach', reachLabel(reach, true) || 'Not set'],
    ['Impact', i.labels.riceImpact || 'Not set'],
    ['Confidence', conf === null ? 'Not set' : `${conf}%`],
    ['Effort', effort === null ? 'Not set' : effort === 0 ? 'No dev effort' : `${effort} engineer-sprints`],
    ['RICE score', i.score === null ? 'Not scored' : i.score.toFixed(1)],
  ]
  if (i.rank !== null) rows.push(['Rank', `${i.rank} of ${i.total}`])
  if (scoreNoteOf(r)) rows.push(['Scoring notes', scoreNoteOf(r)])
  if (r.mustHave) rows.push(['Must have', [clean(r.mustReason), i.labels.mustAlign && `Aligned to ${i.labels.mustAlign}${has(r.mustAlignDetail) ? ': ' + clean(r.mustAlignDetail) : ''}`].filter(Boolean).join('. ')])
  sections.push({ h: 'Scoring and sizing', rows })
  if (has(i.note)) sections.push({ h: 'Notes', text: clean(i.note) })

  const open: string[] = []
  const miss = missingIntake(i.intake)
  if (miss.length) open.push(miss.length === missingIntake(null).length ? 'None of the submission details were provided.' : `Submission is missing: ${miss.map(m => m.label.toLowerCase()).join(', ')}.`)
  const unset = [reach === null && 'reach', !has(r.impact) && 'impact', conf === null && 'confidence', effort === null && 'effort (engineer-sprints)'].filter(Boolean)
  if (unset.length) open.push(`Still to set: ${unset.join(', ')}.`)
  const later = [!has(n.impactLever) && 'what it moves', !has(n.track) && 'track'].filter(Boolean)
  if (later.length) open.push(`To set in scoring: ${later.join(', ')}.`)

  const meta = [i.list, i.submittedBy && `submitted by ${i.submittedBy}`, i.added && `added ${i.added}`].filter(Boolean).join(' · ')
  return { title: clean(i.title), meta, sections, open }
}

/** Plain text for pasting into Slack, Linear or email. */
export function briefText(b: Brief): string {
  const out: string[] = [b.title, b.meta, '']
  for (const s of b.sections) {
    out.push(s.h.toUpperCase())
    if (s.text) out.push(s.text)
    for (const [k, v] of s.rows || []) out.push(`${k}: ${v}`)
    out.push('')
  }
  out.push('STILL OPEN')
  out.push(...(b.open.length ? b.open.map(o => '- ' + o) : ['Nothing outstanding. Ready for the cut line.']))
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}
