import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { pageAccessFor } from '../lib/pageAccess'
import { authClient } from '../lib/supabase'
import { useRoadmap } from '../lib/roadmap/useRoadmap'
import type { Doc, SnapMeta } from '../lib/roadmap/logic'
import { allProj, buildRows, candidates, defaultViewName, fmt, fmtDT, initiativeOptions, makeQuarter, prevQid, qLabelOf, qidOf, quarterForInitiative, quarterName, snapshotQuarter, tiedToInitiative, viewFromSnapshot } from '../lib/roadmap/logic'
import type { Ctx, DrawerState, TabKey } from './roadmap/ui'
import { Modal } from './roadmap/ui'
import { saveErr } from './roadmap/helpers'
import OverviewTab from './roadmap/OverviewTab'
import BoardTab from './roadmap/BoardTab'
import FutureFocusTab from './roadmap/FutureFocusTab'
import NewsTab from './roadmap/NewsTab'
import DrawerHost from './roadmap/Drawers'
import About from './roadmap/About'
import './roadmap/roadmap.css'

const EDIT_KEY = 'rp-edit'
const tabKey = (email?: string) => `roadmap_tab_${email || ''}`
const readLS = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const writeLS = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* private mode */ } }

const viewKey = (email?: string) => `roadmap_initiative_${email || ''}`
const same = (a: string, b: string) => a.replace(/\s+/g, '').toLowerCase() === b.replace(/\s+/g, '').toLowerCase()

export default function Roadmap() {
  const { user } = useAuth()
  const access = pageAccessFor(user, 'roadmap')
  const { load, loadError, view: live, snapshots, writer, getSnapshot, refetch } = useRoadmap(access.allowed, user?.email)

  const [tab, setTab] = useState<TabKey>(() => {
    const t = readLS(tabKey(user?.email)) as TabKey | null
    return t && ['overview', 'board', 'next', 'news'].includes(t) ? t : 'overview'
  })
  const [editing, setEditing] = useState(() => readLS(EDIT_KEY) === '1')
  // What is being viewed: a Linear initiative by name, or a saved past quarter as "snap:<id>".
  const [sel, setSel] = useState<string>(() => readLS(viewKey(user?.email)) || '')
  const [snapDoc, setSnapDoc] = useState<Doc | null>(null)
  const [drawer, setDrawer] = useState<DrawerState>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  useEffect(() => { writeLS(tabKey(user?.email), tab) }, [tab, user?.email])
  useEffect(() => { writeLS(EDIT_KEY, editing ? '1' : '0') }, [editing])
  useEffect(() => { writeLS(viewKey(user?.email), sel) }, [sel, user?.email])

  const today = useMemo(() => new Date(), [])
  const currentName = quarterName(today)
  // The views are the Linear initiatives someone added. Until one is added there is just the quarter we are in (or the
  // one before it, while the new quarter has nothing planned in Linear).
  const fallbackName = useMemo(() => defaultViewName(live.linear, today), [live.linear, today])
  const views = useMemo(() => (live.views && live.views.length ? live.views : [fallbackName]), [live.views, fallbackName])
  const snapId = sel.startsWith('snap:') ? sel.slice(5) : ''
  const initiative = views.find(n => same(n, sel)) || views[0]

  // Past quarters: load the full snapshot only when someone opens it.
  useEffect(() => {
    if (!snapId) return
    let off = false
    getSnapshot(snapId).then(d => { if (off) return; if (d) setSnapDoc(d); else setSel('') })
    return () => { off = true }
  }, [snapId, getSnapshot, snapshots])

  useEffect(() => {
    if (!menuOpen) return
    const h = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [menuOpen])

  const toast = useCallback((msg: string) => {
    setToastMsg(msg); window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 2400)
  }, [])

  const isLive = !snapId || !snapDoc
  const v = useMemo(() => (isLive ? live : viewFromSnapshot(snapDoc as Doc, live.news)), [isLive, live, snapDoc])
  // The window drawn: the initiative's own quarter, or the span of its projects for a non-quarter initiative.
  const q = useMemo(() => isLive
    ? quarterForInitiative(initiative, today, [...live.linear.values()].filter(p => tiedToInitiative(p, initiative)))
    : snapshotQuarter(snapDoc as Doc), [isLive, initiative, today, live.linear, snapDoc])
  const activeInit = isLive ? initiative : q.qName
  const P = useMemo(() => allProj(v, q, activeInit), [v, q, activeInit])
  const rows = useMemo(() => buildRows(P), [P])
  // Issue counts and the sprint come from the live sync, so they only mean something for the quarter being worked on (or a snapshot of one).
  const isCurrent = isLive && same(activeInit, currentName)
  const counts = isCurrent || !isLive

  async function saveViews(next: string[]): Promise<boolean> {
    try { await writer.set('meta', 'views', { initiatives: next, updatedAt: new Date().toISOString() }); return true }
    catch (e) { toast(saveErr(e, "Couldn't save the initiatives. Try again.")); return false }
  }
  async function addView(name: string) {
    if (await saveViews([...views.filter(n => !same(n, name)), name])) { setSel(name); setAddOpen(false); setDrawer(null) }
  }
  async function removeView(name: string) {
    const next = views.filter(n => !same(n, name))
    if (!next.length) return
    if (await saveViews(next) && same(initiative, name)) setSel(next[0])
  }

  // Sync now: asks the database to run the same Linear sync the daily cron runs, then waits for it to land.
  // The call is asynchronous, so poll the sync record until it has a newer attempt than the one we started from.
  async function syncNow() {
    if (syncing) return
    setSyncing(true)
    try {
      const before = String((v.sync && v.sync.attemptedAt) || '')
      const { data, error } = await authClient.rpc('roadmap_sync_now')
      if (error) {
        if (error.code === 'PGRST202' || /could not find the function/i.test(error.message || '')) toast("Sync now isn't set up yet. The daily sync still runs at 5:41 am ET.")
        else if (error.code === '42501') toast("You don't have edit access to this roadmap.")
        else toast("Couldn't start the sync. Try again.")
        return
      }
      const res = data as { ok?: boolean; retryInSeconds?: number } | null
      if (res && res.ok === false) { toast(`A sync was just started. Try again in ${res.retryInSeconds || 90} seconds.`); return }
      toast('Syncing from Linear…')
      for (let i = 0; i < 24; i++) {
        await new Promise(r => setTimeout(r, 5000))
        const { data: row } = await authClient.from('roadmap_docs').select('data').eq('collection', 'sync').eq('doc_id', 'linear').maybeSingle()
        const d = (row?.data || null) as { attemptedAt?: string; ok?: boolean; error?: string } | null
        if (d && String(d.attemptedAt || '') !== before) {
          await refetch()
          toast(d.ok === false ? `The sync failed: ${String(d.error || 'unknown error').slice(0, 120)}` : 'Synced from Linear.')
          return
        }
      }
      toast('Still syncing. The page updates on its own within a minute.')
    } finally { setSyncing(false) }
  }

  const goTab = useCallback((t: TabKey) => {
    setTab(t); (document.querySelector('.app-main') as HTMLElement | null)?.scrollTo({ top: 0 })
  }, [])

  const ctx: Ctx = {
    v, q, P, rows, initiative: activeInit, isLive, isCurrent, counts, editing, writer, toast, goTab,
    canEdit: isLive && access.canEdit, realCanEdit: access.canEdit,
    open: d => setDrawer(d), closeDrawer: () => setDrawer(null),
  }

  // ---------- states before there is anything to draw ----------
  if (!access.allowed) {
    return <div className="rm"><div className="rm-card"><h2>Product Roadmap</h2><p className="rm-sub" style={{ marginTop: 8 }}>You don't have access to this page. Ask a SuperAdmin to add you in Admin settings, Users.</p></div></div>
  }
  if (load === 'loading') return <div className="rm"><div className="rm-state">Loading the roadmap…</div></div>
  if (load === 'not_ready') {
    return <div className="rm"><div className="rm-card"><h2>Roadmap database isn't set up yet</h2>
      <p className="rm-sub" style={{ marginTop: 8 }}>The roadmap tables don't exist in Supabase yet. Run <b>supabase/migrations/20261104_roadmap.sql</b> in the SQL Editor, then reload this page.</p>{loadError && <p className="rm-sub" style={{ marginTop: 10, fontFamily: 'var(--font-mono)', fontSize: 12, wordBreak: 'break-word' }}>{loadError}</p>}</div></div>
  }
  if (load === 'denied') {
    return <div className="rm"><div className="rm-card"><h2>No access to the roadmap data</h2>
      <p className="rm-sub" style={{ marginTop: 8 }}>The database rejected this account. Page access is set per user in Admin settings, Users, and checked again in the database.</p>{loadError && <p className="rm-sub" style={{ marginTop: 10, fontFamily: 'var(--font-mono)', fontSize: 12, wordBreak: 'break-word' }}>{loadError}</p>}</div></div>
  }
  if (load === 'error') {
    return <div className="rm"><div className="rm-card"><h2>Couldn't load the roadmap</h2>
      <p className="rm-sub" style={{ marginTop: 8 }}>Something went wrong reading the roadmap data.</p>{loadError && <p className="rm-sub" style={{ marginTop: 10, fontFamily: 'var(--font-mono)', fontSize: 12, wordBreak: 'break-word' }}>{loadError}</p>}
      <div style={{ marginTop: 12 }}><button type="button" className="rm-btn" onClick={() => refetch()}>Try again</button></div></div></div>
  }

  // ---------- freshness pill + banners ----------
  const sync = v.sync
  let pill: { cls: string; text: string }
  let alert: React.ReactNode = null
  if (!isLive) {
    pill = { cls: '', text: 'Snapshot · ' + (snapDoc ? fmt(String(snapDoc.asOf || snapDoc.takenAt).slice(0, 10)) : '') }
  } else {
    const pq = prevQid(new Date())
    const hasPrev = snapshots.some(x => x.quarter === pq && x.kind === 'final')
    const now = new Date()
    if (access.canEdit && !hasPrev && now.getTime() - makeQuarter(now).qStart.getTime() < 14 * 864e5 && v.linear.size) {
      alert = <div className="rm-alert stale"><b>{qLabelOf(pq)} has no final snapshot.</b> The quarter-close task should have saved one. Take one now from the menu so there's a record of where it landed.</div>
    }
    if (!sync) {
      pill = { cls: 'fail', text: 'No Linear data' }
      alert = <div className="rm-alert fail"><b>No Linear data yet.</b> The roadmap fills in after the first daily sync runs.</div>
    } else {
      const age = (new Date().getTime() - new Date(sync.lastGoodAt || sync.syncedAt).getTime()) / 36e5
      if (sync.ok === false) {
        pill = { cls: 'fail', text: 'Linear sync failed' }
        alert = <div className="rm-alert fail"><b>The last Linear sync failed{sync.attemptedAt ? ` (${fmtDT(sync.attemptedAt)})` : ''}.</b> {sync.error || 'Linear could not be read.'} Everything below is from the last good sync on {fmtDT(sync.lastGoodAt)} and may be out of date.</div>
      } else if (age > 36) {
        pill = { cls: 'stale', text: 'Linear · ' + Math.round(age) + 'h old' }
        alert = <div className="rm-alert stale"><b>Linear data is {Math.round(age)} hours old.</b> The daily sync should have run since {fmtDT(sync.lastGoodAt || sync.syncedAt)}. Check the scheduled sync before relying on these statuses.</div>
      } else pill = { cls: '', text: 'Linear · synced ' + fmtDT(sync.syncedAt) }
    }
  }

  // ---------- initiative menu + snapshots ----------
  const liveQid = qidOf(new Date())
  const sortedSnaps = [...snapshots].sort((a, b) => String(b.quarter).localeCompare(String(a.quarter)) || String(b.takenAt).localeCompare(String(a.takenAt)))
  const hasFinalPrev = snapshots.some(x => x.quarter === prevQid(new Date()) && x.kind === 'final')
  const snapLabel = (s: SnapMeta) => s.label || qLabelOf(s.quarter)
  const addable = initiativeOptions(live).filter(n => !views.some(w => same(w, n)))

  async function takeSnapshot(kind: 'checkpoint' | 'final-prev') {
    setMenuOpen(false)
    const now = new Date(), qid = kind === 'final-prev' ? prevQid(now) : qidOf(now)
    const id = kind === 'checkpoint' ? qid + '-cp-' + now.toISOString().slice(0, 16).replace(/[-:T]/g, '') : qid
    const vals = (m: Map<string, Doc>) => [...m.values()]
    const doc = {
      quarter: qid, label: qLabelOf(qid), kind: kind === 'checkpoint' ? 'checkpoint' : 'final', takenAt: now.toISOString(), note: '',
      data: { linear: vals(live.linear), initiatives: vals(live.initiatives), overrides: vals(live.overrides), rice: vals(live.rice), items: vals(live.items), meta: live.meta, planning: live.planning, sprint: live.sprint, sync: live.sync || null },
    }
    if (JSON.stringify(doc).length > 900000) { toast('This snapshot is too large to save.'); return }
    try { await writer.set('snapshots', id, doc); toast(kind === 'checkpoint' ? 'Checkpoint saved' : 'Final snapshot saved') } catch (e) { toast(saveErr(e, "Couldn't save the snapshot. Try again.")) }
  }

  const tabs: { id: TabKey; label: string; n?: number }[] = [
    { id: 'overview', label: 'Roadmap' },
    { id: 'board', label: 'Board', n: P.length },
    { id: 'next', label: 'Future Focus', n: candidates(v).length },
    { id: 'news', label: 'Industry news', n: v.news.size },
  ]

  const meta = v.meta
  return (
    <div className="rm">
      {/* Header */}
      <div className="rm-head">
        <div>
          <h1>Product Roadmap</h1>
          <p className="rm-sub">ELT view of what we're building, from Linear. Visible only to people you've given access.</p>
          <div className="rm-qpick" ref={menuRef}>
            <button type="button" className="rm-qbtn" aria-haspopup="true" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
              {isLive ? activeInit : q.qLabel + ' · snapshot'} <ChevronDown size={14} strokeWidth={1.5} />
            </button>
            {menuOpen && (
              <div className="rm-qmenu">
                {views.map(name => (
                  <div key={name} className="rm-qrow">
                    <button type="button" className="rm-qopt" aria-current={isLive && same(initiative, name)} onClick={() => { setSnapDoc(null); setSel(name); setMenuOpen(false); setDrawer(null) }}>
                      <span>{name}</span>{same(name, currentName) && <small>Current quarter</small>}
                    </button>
                    {access.canEdit && views.length > 1 && <button type="button" className="rm-qx" aria-label={`Remove ${name} from this list`} title="Remove from this list" onClick={() => removeView(name)}>×</button>}
                  </div>
                ))}
                {access.canEdit && <button type="button" className="rm-qact" onClick={() => { setAddOpen(true); setMenuOpen(false) }}>Add new initiative…</button>}
                {sortedSnaps.length > 0 && <div className="rm-qsep" />}
                {sortedSnaps.map(s => (
                  <button key={s.id} type="button" className="rm-qopt" aria-current={snapId === s.id} onClick={() => { setSnapDoc(null); setSel('snap:' + s.id); setMenuOpen(false); setDrawer(null) }}>
                    <span>{snapLabel(s)}</span>
                    <small>{s.kind === 'final' ? (s.reconstructed ? 'Final · rebuilt' : 'Final · ' + fmt(String(s.takenAt).slice(0, 10))) : 'Checkpoint · ' + fmt(String(s.takenAt).slice(0, 10))}</small>
                  </button>
                ))}
                {access.canEdit && isCurrent && <>
                  <div className="rm-qsep" />
                  <button type="button" className="rm-qact" onClick={() => takeSnapshot('checkpoint')}>Save a checkpoint of {qLabelOf(liveQid)} now</button>
                  {!hasFinalPrev && <button type="button" className="rm-qact" onClick={() => takeSnapshot('final-prev')}>Save the final {qLabelOf(prevQid(new Date()))} snapshot from current data</button>}
                </>}
              </div>
            )}
          </div>
          {isLive && (q.runsTo || (!live.views?.length && fallbackName !== currentName)) && (
            <p className="rm-qnote">
              {!live.views?.length && fallbackName !== currentName
                ? `Showing ${activeInit}: nothing in ${currentName} has dates in Linear yet.`
                : `${q.qLabel} runs to ${fmt(q.runsTo)}. The last sprint is four weeks because of the holidays.`}
            </p>
          )}
        </div>
        <div className="rm-tools">
          <button type="button" className={`rm-fresh ${pill.cls}`} title="Where this data comes from" onClick={() => { setAboutOpen(true); setTimeout(() => document.getElementById('rm-about')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0) }}>
            <i />{pill.text}
          </button>
          {access.canEdit && isLive && <button type="button" className="rm-btn rm-btn--ghost rm-btn--sm" onClick={syncNow} disabled={syncing} title="Pull the latest from Linear now instead of waiting for the daily sync">{syncing ? 'Syncing…' : 'Sync now'}</button>}
          {access.canEdit && <button type="button" className="rm-btn rm-btn--ghost rm-btn--sm rm-btn--toggle" aria-pressed={editing} onClick={() => setEditing(e => !e)}>Edit</button>}
        </div>
      </div>

      {/* North Star */}
      {meta && (meta.northStar || meta.vision) && (
        <div className="rm-card rm-ns">
          <div><div className="rm-lbl">North Star</div><p>{meta.northStar}</p></div>
          <div><div className="rm-lbl">Product vision</div><p className="v">{meta.vision}</p></div>
        </div>
      )}

      {/* Tabs */}
      <div className="rm-tabs" role="tablist" aria-label="Roadmap sections">
        {tabs.map(t => (
          <button key={t.id} type="button" role="tab" className="rm-tab" aria-selected={tab === t.id} onClick={() => goTab(t.id)}>
            {t.label}{t.n != null && <b>{t.n}</b>}
          </button>
        ))}
      </div>

      {!isLive && snapDoc && (
        <div className="rm-snapbar">
          <span>You're looking at <b>{snapLabel(snapDoc as unknown as SnapMeta)}</b> as it stood on {snapDoc.reconstructed ? fmt(String(snapDoc.asOf).slice(0, 10)) : fmtDT(snapDoc.takenAt)}{snapDoc.reconstructed ? ', rebuilt from Linear history on ' + fmt(String(snapDoc.takenAt).slice(0, 10)) : snapDoc.kind === 'final' ? ', the final snapshot' : ', a checkpoint'}. Read-only.</span>
          <button type="button" className="rm-btn rm-btn--ghost rm-btn--sm" onClick={() => setSel(views[0])}>Back to {views[0]}</button>
        </div>
      )}
      {snapId && !snapDoc && <div className="rm-state">Loading {qLabelOf(snapshots.find(s => s.id === snapId)?.quarter)}…</div>}
      {alert}

      {(!snapId || snapDoc) && <>
        {tab === 'overview' && <OverviewTab ctx={ctx} snap={isLive ? null : snapDoc} />}
        {tab === 'board' && <BoardTab ctx={ctx} />}
        {tab === 'next' && <FutureFocusTab ctx={ctx} />}
        {tab === 'news' && <NewsTab ctx={ctx} />}
      </>}

      <About open={aboutOpen} onToggle={setAboutOpen} />
      <div className="rm-foot">
        <span>Sources: Linear (initiatives, projects, milestones, cycles) · this dashboard (RICE, key result status) · Miro Q4 board (ideas, parked items, customer stages)</span>
        <span>{sync && sync.syncedAt ? 'Linear synced ' + fmtDT(sync.syncedAt) : ''}</span>
      </div>

      {addOpen && (
        <Modal eyebrow="Initiatives" title="Add a Linear initiative" onClose={() => setAddOpen(false)}>
          <p className="rm-sub" style={{ marginTop: 8 }}>Pick an initiative from Linear. It becomes an option in the menu, and only the projects in it appear on the Roadmap and Board.</p>
          {addable.length
            ? <div className="rm-picklist">{addable.map(n => <button key={n} type="button" className="rm-pick" onClick={() => addView(n)}>{n}</button>)}</div>
            : <p className="rm-muted" style={{ marginTop: 14, fontSize: 13 }}>Every initiative found in Linear is already in the menu. New ones appear here after the next sync.</p>}
        </Modal>
      )}

      <DrawerHost ctx={ctx} drawer={drawer} />
      {toastMsg && <div className="rm-toast" role="status">{toastMsg}</div>}
    </div>
  )
}