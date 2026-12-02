// Idea intake -- what a submission must carry before it can be scored in the cut line exercise.
// Pure (no imports) so it can be tested with `node --test`. The fields mirror "Submitting new ideas" in the
// P&T Framework: Quarterly Planning Process. The point of the checks is that Prod never has to chase the author.

export const TRACK_KEYS = ['inbound', 'core', 'ops', 'growth', 'expansion'] as const
export const ASKER_TYPES: [string, string][] = [['client', 'Client'], ['prospect', 'Prospect'], ['internal', 'Internal team']]
export const WHO_OPTS: [string, string][] = [['player', 'player'], ['operator', 'operator']]
/** How many of our operators feel the problem. Optional: it sizes Reach (operators, 0 to 10) without making old ideas incomplete. */
export const OPS_SCOPES: [string, string][] = [['all', 'All operators'], ['some', 'Some operators'], ['one', 'One operator']]
export const IMPACT_LEVELS: [string, string][] = [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']]
export const IMPACT_LEVERS: [string, string][] = [['revenue', 'Revenue'], ['retention', 'Retention'], ['cost', 'Cost'], ['risk', 'Risk']]

export interface Intake {
  problem: string; painFreq: string; painScale: string; painCost: string
  opsScope: string; opsWho: string          // optional: which operators feel it
  askerType: string; askerName: string
  evidence: string
  jtbdWhen: string; jtbdWho: string; jtbdJob: string; jtbdOutcome: string
  solution: string
  impactLevel: string; impactLever: string
  track: string
}

export const emptyIntake = (): Intake => ({
  problem: '', painFreq: '', painScale: '', painCost: '', opsScope: '', opsWho: '', askerType: '', askerName: '', evidence: '',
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
  const NONE = 'Not provided'

  const pain: [string, string][] = []
  if (has(n.problem) && has(n.jtbdWho)) pain.push(['Felt by', clean(n.jtbdWho) === 'player' ? 'Players' : 'Operators'])
  if (operatorsAffected(n)) pain.push(['Operators', operatorsAffected(n)])
  if (has(n.painFreq)) pain.push(['How often', clean(n.painFreq)])
  if (has(n.painScale)) pain.push(['Touches', clean(n.painScale)])
  if (has(n.painCost)) pain.push(['Costs today', clean(n.painCost)])
  sections.push({ h: 'The problem', text: clean(n.problem) || NONE, rows: pain })
  sections.push({ h: 'Who is asking', text: has(n.askerName) ? `${i.labels.asker ? i.labels.asker + ': ' : ''}${clean(n.askerName)}` : NONE })
  sections.push({ h: 'Evidence', text: clean(n.evidence) || NONE })
  sections.push({ h: 'Customer story', text: jtbdSentence(n) || clean(i.story) || NONE })
  sections.push({ h: 'Proposed solution', text: clean(n.solution) || NONE })
  sections.push({
    h: 'Business impact', rows: [
      ['Level', i.labels.impact || NONE], ['Moves', i.labels.lever || NONE], ['Track', i.labels.track || NONE],
    ],
  })

  const reach = numOrNull(r.reach), conf = numOrNull(r.conf), effort = numOrNull(r.effort)
  const withNote = (v: string, note: unknown) => (has(note) ? `${v} (${clean(note)})` : v)
  const rows: [string, string][] = [
    ['Reach', withNote(reach === null ? 'Not set' : `${reach} of 10 operators`, r.reachNote)],
    ['Impact', withNote(i.labels.riceImpact || 'Not set', r.impactNote)],
    ['Confidence', withNote(conf === null ? 'Not set' : `${conf}%`, r.confNote)],
    ['Effort', withNote(effort === null ? 'Not set' : `${effort} engineer-sprints`, r.effortNote)],
    ['RICE score', i.score === null ? 'Not scored' : i.score.toFixed(1)],
  ]
  if (i.rank !== null) rows.push(['Rank', `${i.rank} of ${i.total}`])
  if (r.mustHave) rows.push(['Must have', [clean(r.mustReason), i.labels.mustAlign && `Aligned to ${i.labels.mustAlign}${has(r.mustAlignDetail) ? ': ' + clean(r.mustAlignDetail) : ''}`].filter(Boolean).join('. ')])
  sections.push({ h: 'Scoring and sizing', rows })
  if (has(i.note)) sections.push({ h: 'Notes', text: clean(i.note) })

  const open: string[] = []
  const miss = missingIntake(i.intake)
  if (miss.length) open.push(miss.length === missingIntake(null).length ? 'None of the submission details were provided.' : `Submission is missing: ${miss.map(m => m.label.toLowerCase()).join(', ')}.`)
  const unset = [reach === null && 'reach', !has(r.impact) && 'impact', conf === null && 'confidence', effort === null && 'effort (engineer-sprints)'].filter(Boolean)
  if (unset.length) open.push(`Still to set: ${unset.join(', ')}.`)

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
