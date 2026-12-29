// Product Roadmap -- pure derivations (status rules, grouping, RICE candidates).
//
// Ported 1:1 from the original roadmap artifact so the ELT sees the same
// numbers. Everything here is a pure function of the loaded documents plus a
// Quarter, so the page can swap live data for a past-quarter snapshot without
// any of this code knowing which one it has.

import { snapReach } from './intake.ts'
import { quarterOf, spanOf } from '../../../supabase/functions/_shared/quarters.ts'

export interface Doc { id: string; [k: string]: any }
export type DocMap = Map<string, Doc>

export interface ViewData {
  linear: DocMap
  overrides: DocMap
  rice: DocMap
  items: DocMap
  news: DocMap
  initiatives: DocMap
  meta: Doc | null
  planning: Doc | null
  sprint: Doc | null
  // the Linear initiatives someone added as views (null = none added yet)
  views: string[] | null
  // undefined = not loaded yet, null = loaded but no sync doc exists
  sync: Doc | null | undefined
}

export const emptyView = (): ViewData => ({
  linear: new Map(), overrides: new Map(), rice: new Map(), items: new Map(), news: new Map(),
  initiatives: new Map(), meta: null, planning: null, sprint: null, views: null, sync: undefined,
})

export type StatusKey = 'off' | 'risk' | 'on' | 'nodate' | 'stale' | 'close' | 'planned' | 'done' | 'ongoing' | 'canceled'

// Track colours are Linear's T1-T5 label colours. They encode data, not brand,
// and John confirmed they stay exactly as they are.
export const TRACKS: Record<string, { n: string; t: string; c: string; ink: string }> = {
  inbound:   { n: 'Inbound CS',       t: 'T1', c: '#26B5CE', ink: '#141414' },
  core:      { n: 'Core',             t: 'T2', c: '#F2994A', ink: '#141414' },
  ops:       { n: 'Gaming Ops',       t: 'T3', c: '#4CB782', ink: '#141414' },
  growth:    { n: 'GameLM Growth',    t: 'T4', c: '#5E6AD2', ink: '#FFFFFF' },
  expansion: { n: 'GameLM Expansion', t: 'T5', c: '#F2C94C', ink: '#141414' },
}
export const NO_TRACK = '#CDCCC6'
export const TEAMS: Record<string, string> = { raphie: 'Raphie team', pixie: 'PixieLabs', everyday: 'Everyday AI', none: 'Not assigned' }
export const TEAM_ORDER = ['raphie', 'pixie', 'everyday', 'none']
export const STATUS: Record<string, string> = {
  off: 'Off track', risk: 'At risk', on: 'On track', nodate: 'No target date', stale: 'Stale in Linear',
  close: 'Ready to close', planned: 'Not started', done: 'Done', ongoing: 'Ongoing', canceled: 'Cancelled',
}
export const KRSTATUS: Record<string, string> = { done: 'Done', in_progress: 'In progress', at_risk: 'At risk', off_track: 'Off track' }
export const WORST: StatusKey[] = ['off', 'risk', 'on', 'nodate', 'close', 'stale', 'planned', 'done', 'ongoing', 'canceled']
export const CATS: Record<string, string> = { opportunity: 'Opportunity', threat: 'Threat', competitive: 'Competitive threat', note: 'Note' }
export const ACTIONS: Record<string, string> = { required: 'Action required', none: 'No action required' }
export const HOR: Record<string, string> = { idea: 'Idea', next: 'Next (Miro)', later: 'Later (Miro)', parked: 'Parked', now: 'Now', shipped: 'Shipped' }
export const IMPACT: [string, string][] = [['3', '3 · Massive'], ['2', '2 · High'], ['1', '1 · Medium'], ['0.5', '0.5 · Low'], ['0.25', '0.25 · Minimal']]
export const CONF: [string, string][] = [['100', '100%'], ['80', '80%'], ['50', '50%']]
export const ALIGN: Record<string, string> = {
  kr: 'Key result', customer: 'Customer commitment', compliance: 'Compliance or security', contract: 'Contract or MSA', other: 'Other',
}
export const DAY = 864e5

// ---------- dates ----------
export const D = (s?: string | null): Date | null => (s ? new Date(s.length === 10 ? s + 'T00:00:00' : s) : null)
const ms = (d: Date | null) => (d ? d.getTime() : NaN)
export const fmt = (s?: string | null): string => {
  if (!s) return ''
  const d = D(s.length > 10 ? s.slice(0, 10) : s)
  return d && !isNaN(d.getTime()) ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''
}
export const fmtDT = (s?: string | null): string => {
  if (!s) return ''
  const d = new Date(s)
  return isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}
export const norm = (s: unknown) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '')
export const safeUrl = (u?: string | null) => (/^https?:\/\//i.test(u || '') ? (u as string) : '')
export const newId = (prefix: string) => prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)

// ---------- quarters ----------
// Which days a quarter covers comes from _shared/quarters.ts: normally the calendar, but a quarter can run longer.
export interface Quarter { today: Date; qStart: Date; qEnd: Date; qIdx: number; qLabel: string; qName: string; runsTo?: string }
const localIso = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
/** qEnd is the day after the quarter's last day. `runsTo` is set only for a quarter that runs past the calendar. */
export function makeQuarter(d: Date): Quarter {
  const today = new Date(d); today.setHours(0, 0, 0, 0)
  const s = quarterOf(localIso(today))
  const end = D(s.end) as Date
  return {
    today, qIdx: s.q - 1,
    qStart: D(s.start) as Date,
    qEnd: new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1),
    qLabel: 'Q' + s.q + ' ' + s.year,
    qName: s.year + ' Q' + s.q,
    ...(s.extended ? { runsTo: s.end } : {}),
  }
}
export const qidOf = (d: Date) => quarterOf(localIso(d)).id
export const qLabelOf = (qid?: string) => { const m = /^(\d{4})-Q(\d)$/.exec(qid || ''); return m ? 'Q' + m[2] + ' ' + m[1] : qid || '' }
export const prevQid = (d: Date) => {
  const start = makeQuarter(d).qStart
  return qidOf(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, 12))
}
export const xPct = (q: Quarter, d: Date) => Math.max(0, Math.min(100, (d.getTime() - q.qStart.getTime()) / (q.qEnd.getTime() - q.qStart.getTime()) * 100))
export const doneThisQ = (p: Doc, q: Quarter) => p.status === 'done' && !!p.completedAt && ms(D(String(p.completedAt).slice(0, 10))) >= q.qStart.getTime()
export const worst = (list: StatusKey[]) => list.slice().sort((a, b) => WORST.indexOf(a) - WORST.indexOf(b))[0]
export const swatch = (track?: string) => (track && TRACKS[track] ? TRACKS[track].c : NO_TRACK)

// ---------- projects ----------
export interface Proj extends Doc { status: StatusKey; why: string; team: string }

export function projectStatus(p: Doc, q: Quarter): [StatusKey, string] {
  const { today, qStart } = q
  const done = +p.done || 0, open = +p.open || 0, wip = +p.inProgress || 0
  if (p.state === 'completed') return ['done', 'Closed in Linear ' + fmt(p.completedAt) + '.']
  if (p.state === 'canceled') return ['canceled', 'Cancelled in Linear' + (p.canceledAt ? ' ' + fmt(p.canceledAt) : '') + '.']
  if (p.kind === 'bucket') return ['ongoing', open + ' open issues. A running log, not a deliverable.']
  const active = p.state === 'started' || wip > 0 || done > 0
  if (!active) {
    const t0 = D(p.target), dl = t0 ? Math.round((t0.getTime() - today.getTime()) / DAY) : null
    if (t0 && dl! < 0) return ['stale', `Target was ${fmt(p.target)} and nothing has moved this quarter. Close it or set a new date.`]
    if (t0 && dl! <= 21) return ['risk', `Due ${fmt(p.target)}, ${dl} days away, and not started in Linear.`]
    return ['planned', p.state === 'planned' ? 'Planned in Linear, not started.' : 'In the Linear backlog, not started.']
  }
  const tgt = D(p.target), st = D(p.start)
  if (open === 0 && done > 0) return ['close', `All ${done} issues are done but the project is still open in Linear.`]
  if (tgt && tgt.getTime() < today.getTime()) {
    return (wip > 0 || done > 0)
      ? ['off', `Target was ${fmt(p.target)}. ${open} issues still open.`]
      : ['stale', `Target was ${fmt(p.target)} and nothing has moved this quarter. Close it or set a new date.`]
  }
  if (!tgt) return ['nodate', `In progress with no target date. ${done} of ${done + open} issues closed.`]
  const prog = done + open ? done / (done + open) : 0
  const start = st || qStart, span = Math.max(DAY, tgt.getTime() - start.getTime())
  const el = Math.max(0, Math.min(1, (today.getTime() - start.getTime()) / span))
  const left = Math.round((tgt.getTime() - today.getTime()) / DAY), p100 = Math.round(prog * 100), e100 = Math.round(el * 100)
  if (done + open === 0) return ['risk', `Due ${fmt(p.target)} with no issues logged in Linear.`]
  if (left <= 14 && prog < 0.6) return ['risk', `${left} days to target and ${p100}% of issues closed.`]
  if (prog < el - 0.3) return ['risk', `${p100}% of issues closed with ${e100}% of the time gone.`]
  if (+p.blocked > 0) return ['risk', `${p.blocked} issue${+p.blocked === 1 ? ' is' : 's are'} blocked on someone outside the team. ${p100}% closed, target ${fmt(p.target)}.`]
  return ['on', `${p100}% of issues closed with ${e100}% of the time gone. Target ${fmt(p.target)}.`]
}

const QRX = /^(\d{4})\s*Q([1-4])$/i
const normQ = (s: unknown) => String(s || '').replace(/\s+/g, '').toLowerCase()

export const stageOf = (p: Doc): 'canceled' | 'done' | 'now' | 'next' | 'planned' =>
  p.state === 'canceled' ? 'canceled'
    : p.state === 'completed' ? 'done'
      : (p.state === 'started' || p.kind === 'bucket' || (+p.inProgress || 0) + (+p.blocked || 0) + (+p.done || 0) > 0) ? 'now'
        : p.state === 'planned' ? 'next' : 'planned'

// ---------- which projects show ----------
/** True when the project is tied to the Linear initiative with that name, matched loosely on spacing and case. */
export const tiedToInitiative = (p: Doc, name: string): boolean => (p.initiatives || []).some((n: string) => normQ(n) === normQ(name))

function toProj(v: ViewData, q: Quarter, p: Doc): Proj {
  const o = v.overrides.get(p.id) || ({} as Doc)
  const r: any = Object.assign({}, p, { team: o.team || p.team || 'none', teamFrom: o.team ? 'set' : p.teamFrom })
  const [s, why] = projectStatus(r, q); r.status = s; r.why = why
  return r as Proj
}

/**
 * Linear project statuses that belong on the Roadmap and Board: Planned, In Progress, In Testing (both "started") and Completed.
 * Backlog and Canceled never show, so stale or abandoned projects can't confuse anyone.
 */
export const SHOWN_STATES = ['planned', 'started', 'completed']

/** A project is only ready for the Roadmap once Linear has both a start date and a target date for it. */
export const hasDates = (p: Doc): boolean => !!String(p.start || '').trim() && !!String(p.target || '').trim()

/**
 * The projects shown for the initiative being viewed: in that initiative, in one of the statuses above, with a start and a target date.
 * Nothing else decides what shows. A project missing any of these is simply not listed; fix it in Linear and the next sync brings it in.
 */
export function allProj(v: ViewData, q: Quarter, initiative: string): Proj[] {
  return [...v.linear.values()].filter(p => tiedToInitiative(p, initiative) && SHOWN_STATES.includes(String(p.state)) && hasDates(p)).map(p => toProj(v, q, p))
}

/** "Status this sprint": the work scheduled in the active cycle, limited to the projects being shown. Issues with no project are dropped. */
export function sprintProjects<T extends { id: string }>(shown: { id: string }[], work: T[]): T[] {
  const on = new Set(shown.map(p => p.id))
  return work.filter(w => w.id !== 'none' && on.has(w.id))
}

// ---------- initiatives are the views ----------
/** The Linear initiatives that can be added as a view, newest quarter first, then the rest A to Z. */
export function initiativeOptions(v: ViewData): string[] {
  const names = new Set<string>()
  for (const p of v.linear.values()) for (const n of (p.initiatives || []) as string[]) if (n) names.add(n.trim())
  for (const i of v.initiatives.values()) if (i.name) names.add(String(i.name).trim())
  const qv = (n: string) => { const m = QRX.exec(n); return m ? +m[1] * 10 + +m[2] : 0 }
  return [...names].sort((a, b) => (qv(b) - qv(a)) || a.localeCompare(b))
}

/** The name of the calendar quarter `today` falls in, as Linear names its quarter initiative, e.g. "2026 Q4". */
export const quarterName = (today: Date): string => makeQuarter(today).qName

/**
 * The time window to draw for an initiative. A quarter initiative ("2026 Q4") is that quarter. Any other initiative spans its
 * projects' own dates, in whole months, or the current quarter when none has dates. `today` is always the real today.
 */
export function quarterForInitiative(name: string, today: Date, projects: Doc[]): Quarter {
  const day0 = new Date(today); day0.setHours(0, 0, 0, 0)
  const m = QRX.exec(String(name).trim())
  if (m) return { ...makeQuarter(new Date(+m[1], (+m[2] - 1) * 3 + 1, 15)), today: day0 }
  const ds = projects.flatMap(p => [D(p.start), D(p.target)]).filter((d): d is Date => !!d && !isNaN(d.getTime()))
  if (!ds.length) return { ...makeQuarter(day0), qLabel: name, qName: name }
  const lo = new Date(Math.min(...ds.map(d => d.getTime()))), hi = new Date(Math.max(...ds.map(d => d.getTime())))
  return { today: day0, qStart: new Date(lo.getFullYear(), lo.getMonth(), 1), qEnd: new Date(hi.getFullYear(), hi.getMonth() + 1, 1), qIdx: Math.floor(lo.getMonth() / 3), qLabel: name, qName: name }
}

/**
 * With no saved views the page shows the current quarter. Until Linear has a dated project for it, the page keeps showing
 * the quarter before, so it is never blank just because the next quarter has not been planned yet.
 */
export function defaultViewName(linear: DocMap, today: Date): string {
  const listed = (name: string) => [...linear.values()].some(p => tiedToInitiative(p, name) && SHOWN_STATES.includes(String(p.state)) && hasDates(p))
  const current = quarterName(today)
  if (listed(current)) return current
  const start = makeQuarter(today).qStart
  const before = quarterName(new Date(start.getFullYear(), start.getMonth(), start.getDate() - 1, 12))
  return listed(before) ? before : current
}

// ---------- rows: projects, with obvious families nested ----------
/**
 * Projects that share a name are nested under it: "Modo: KB connector", "Modo QA Feedback" and "Global Toolchain on Modo" all sit
 * under "Modo". The family name is the first word that two or more projects start with, and any other project that names that word
 * joins it. A project that is on its own stays on its own row; there is no catch-all bucket.
 */
const NOT_A_FAMILY = new Set(['the', 'and', 'for', 'with', 'from', 'into', 'new', 'all', 'our', 'per', 'improve', 'build', 'add', 'fix', 'keep', 'run', 'create', 'retire', 'make', 'use', 'get', 'win', 'show', 'move', 'update', 'enable', 'remove', 'enhance', 'support', 'raphie'])
const wordsOf = (name: string): string[] => String(name || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !/^\d+$/.test(w) && !/^q\d$/.test(w))

export interface Row {
  id: string; kind: 'group' | 'project'; depth: 0 | 1; name: string; members: Proj[]; status: StatusKey
  start: string; target: string; done: number; open: number; track: string; trackFrom: string
  milestones: { project: string; name: string; target?: string; progress?: number }[]
  live: Proj[]; real: Proj[]
}

const byStart = (a: Proj | Row, b: Proj | Row) =>
  String(a.start || '9999').localeCompare(String(b.start || '9999')) || String(a.name || '').localeCompare(String(b.name || ''))

function rowOf(id: string, kind: Row['kind'], depth: 0 | 1, name: string, members: Proj[]): Row {
  const live = members.filter(p => p.status !== 'done' && p.status !== 'canceled')
  const starts = members.map(p => p.start).filter(Boolean).sort(), targets = members.map(p => p.target).filter(Boolean).sort()
  const tc: Record<string, number> = {}
  members.forEach(p => { if (p.track) tc[p.track] = (tc[p.track] || 0) + 1 })
  const track = Object.keys(tc).sort((a, b) => tc[b] - tc[a])[0] || ''
  return {
    id, kind, depth, name, members, status: worst(members.map(p => p.status)),
    start: starts[0] || '', target: targets[targets.length - 1] || '', done: members.reduce((t, p) => t + (+p.done || 0), 0), open: members.reduce((t, p) => t + (+p.open || 0), 0),
    track, trackFrom: members.every(p => p.trackFrom === 'linear') ? 'linear' : 'suggested',
    milestones: members.flatMap(p => (p.milestones || []).map((m: any) => ({ project: p.name, name: m.name, target: m.target, progress: m.progress }))),
    live, real: live.filter(p => p.kind !== 'bucket'),
  }
}

export function buildRows(P: Proj[]): Row[] {
  const first = (p: Proj) => { const w = wordsOf(p.name)[0]; return w && !NOT_A_FAMILY.has(w) ? w : '' }
  const count = new Map<string, number>()
  P.forEach(p => { const w = first(p); if (w) count.set(w, (count.get(w) || 0) + 1) })
  const families = new Map<string, Proj[]>()
  for (const [w, n] of count) if (n >= 2) families.set(w, [])
  const alone: Proj[] = []
  for (const p of P) {
    const w = first(p)
    if (w && families.has(w)) families.get(w)!.push(p)
    else {
      const named = [...families.keys()].find(k => wordsOf(p.name).includes(k))      // e.g. "Global Toolchain on Modo"
      if (named) families.get(named)!.push(p); else alone.push(p)
    }
  }
  const rows: Row[] = []
  for (const [w, members] of families) {
    const label = String(members.find(p => wordsOf(p.name)[0] === w)?.name || w).split(/[^A-Za-z0-9]+/).find(x => x.toLowerCase() === w) || w
    rows.push(rowOf('g:' + w, 'group', 0, label, members.sort(byStart)))
  }
  alone.forEach(p => rows.push(rowOf(p.id, 'project', 0, p.name, [p])))
  const out: Row[] = []
  rows.sort(byStart).forEach(r => {
    out.push(r)
    if (r.kind === 'group') r.members.slice().sort(byStart).forEach(p => out.push(rowOf(p.id, 'project', 1, p.name, [p])))
  })
  return out
}

// ---------- Board columns are Linear's own project statuses ----------
const STATUS_BY_TYPE: Record<string, string> = { backlog: 'Backlog', planned: 'Planned', started: 'In Progress', completed: 'Completed', canceled: 'Canceled' }
export const statusName = (p: Doc): string => String(p.statusName || '').trim() || STATUS_BY_TYPE[String(p.state)] || 'Backlog'
/** Linear's order, with any custom status (for example "In Testing") placed by its type. */
export function statusColumns(P: Doc[]): string[] {
  const rank = (p: Doc) => ({ backlog: 0, planned: 1, started: 2, completed: 4, canceled: 5 } as Record<string, number>)[String(p.state)] ?? 3
  const seen = new Map<string, number>()
  P.forEach(p => { const n = statusName(p); const r = rank(p) + (n === 'In Testing' ? 0.5 : 0); if (!seen.has(n) || r < seen.get(n)!) seen.set(n, r) })
  return [...seen.entries()].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0])).map(([n]) => n)
}
export function carried(p: Doc, q: Quarter): boolean {
  if (p.kind === 'bucket' || !['now', 'next'].includes(stageOf(p))) return false
  const pl = qLabelOf(prevQid(q.today)).split(' '), pn = pl[1] + ' ' + pl[0]
  return (!!p.start && ms(D(p.start)) < q.qStart.getTime()) || (p.initiatives || []).includes(pn)
}

// ---------- Future Focus (RICE) ----------
/** An idea with effort 0 needs no engineering (it is built outside the team). It scores as if it cost this much, so it ranks as a cheap win; the capacity meter still counts 0. */
export const NO_DEV_EFFORT = 0.5
export function riceScore(r: Doc | Record<string, any>): number | null {
  // Reach is a pick (1, 3, 7 or 10). A number typed before the picks existed counts as the bucket it falls in.
  const reach = snapReach(r.reach)
  const ok = reach !== null && [r.impact, r.conf, r.effort].every(x => typeof x === 'number' && !isNaN(x)) && r.effort >= 0
  return ok ? reach * r.impact * (r.conf / 100) / (r.effort === 0 ? NO_DEV_EFFORT : r.effort) : null
}

/** Ideas marked done from Future Focus, newest first. Older Board items that are simply shipped carry no `doneAt` and are not listed. */
export interface DoneIdea { id: string; title: string; by: string; doneAt: string; from: string }
export function doneIdeas(v: ViewData): DoneIdea[] {
  return [...v.items.values()]
    .filter(it => it.horizon === 'shipped' && typeof it.doneAt === 'string' && it.doneAt)
    .map(it => ({ id: it.id, title: it.title, by: typeof it.submittedBy === 'string' ? it.submittedBy : '', doneAt: it.doneAt as string, from: typeof it.doneFrom === 'string' && it.doneFrom ? it.doneFrom : 'idea' }))
    .sort((a, b) => b.doneAt.localeCompare(a.doneAt))
}
const addedOf = (it: Doc) => it.createdAt || (it.source === 'board' || it.source === 'legacy' ? '2026-09-14' : it.updatedAt || '')

export interface Candidate {
  key: string; title: string; src: string; parked: boolean; lead: string; added: string
  by: string             // who submitted the idea (their email), so the team knows who to ask
  ref: { type: 'linear' | 'item'; id: string }; r: Doc | Record<string, any>; score: number | null; must: boolean
}
export function candidates(v: ViewData): Candidate[] {
  // Future Focus is for ideas and backlog submitted in the Hub. Linear projects are not listed: they have no
  // submission to brief or score. An idea whose title matches a Linear project has moved into Linear and leaves the board.
  const names = new Set([...v.linear.values()].map(p => norm(p.name)))
  const mi = [...v.items.values()].filter(it => ['idea', 'next', 'later', 'parked'].includes(it.horizon) && it.theme !== 'customers' && !names.has(norm(it.title)))
  const fromItems: Candidate[] = mi.map(it => ({
    key: it.id, title: it.title,
    src: (it.horizon === 'parked' ? 'Parked' : HOR[it.horizon]) + (it.source === 'deck' ? ' · ELT proposal' : it.source === 'meeting' ? ' · added in a meeting' : it.source === 'news' ? ' · from industry news' : ' · Miro'),
    parked: it.horizon === 'parked', lead: it.owner && it.owner !== 'Owner TBC' ? it.owner : '', added: addedOf(it), by: typeof it.submittedBy === 'string' ? it.submittedBy : '',
    ref: { type: 'item' as const, id: it.id }, r: {}, score: null, must: false,
  }))
  const C = fromItems
  C.forEach(c => { const r = v.rice.get(c.key) || {}; c.r = r; c.score = riceScore(r); c.must = !!(r as Doc).mustHave })
  return C.sort((a, b) => (Number(b.must) - Number(a.must)) || (b.score ?? -1) - (a.score ?? -1) || (Number(a.parked) - Number(b.parked)) || a.title.localeCompare(b.title))
}

// ---------- quarter-close helpers ----------
export interface SnapMeta {
  id: string; quarter: string; label: string; kind: 'final' | 'checkpoint'; takenAt: string
  asOf?: string; reconstructed?: boolean; note?: string
}
export function viewFromSnapshot(sn: Doc, news: DocMap): ViewData {
  const toMap = (arr: any[]) => { const m: DocMap = new Map(); (arr || []).forEach(x => { if (x && x.id != null) m.set(x.id, x) }); return m }
  const d = sn.data || {}
  return {
    linear: toMap(d.linear), overrides: toMap(d.overrides), rice: toMap(d.rice), items: toMap(d.items),
    initiatives: toMap(d.initiatives), news, meta: d.meta || null, planning: d.planning || null, sprint: d.sprint || null, views: null, sync: d.sync || null,
  }
}
export function snapshotQuarter(sn: Doc): Quarter {
  const m = /^(\d{4})-Q(\d)$/.exec(sn.quarter)
  const qe = m ? (D(spanOf(+m[1], +m[2]).end) as Date) : new Date(sn.takenAt)
  return makeQuarter(new Date(Math.min(new Date(sn.asOf || sn.takenAt).getTime(), qe.getTime())))
}
