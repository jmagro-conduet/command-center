import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Bot, Building2, CalendarCheck, CheckCircle2, ClipboardCheck, Clock, FileSearch, Flag, Inbox, Info, Layers, ArrowRightLeft, ShieldCheck, Smile, Tags as TopicsIcon, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { pageAccessFor } from '../lib/pageAccess'
import PageHeader from '../components/PageHeader'
import {
  DEFINITIONS, SOURCES, fmtDay, fmtStamp, freshness, headlineParts, kpiCards, latestCategoryWeek, modoCards, oldestAsOf, originLine,
} from '../lib/cs/logic'
import Ico from './cs/Ico'
import type { Kpi, Scenario } from '../lib/cs/logic'
import { setScenario, useCs, useRefresh } from '../lib/cs/useCs'
import type { Read } from '../lib/cs/useCs'
import { ModoCharts, TrendCharts } from './cs/Charts'
import { PocTable, PortfolioTable, ScenariosTable } from './cs/Tables'
import Targets from './cs/Targets'
import TopicsTable from './cs/Topics'
import './home.css'
import './cs/cs.css'

// Customer Success: the executive overview. It reads only the cs_* views that the cs-sync job fills, and works
// out nothing itself (every rate is in SQL, see supabase/migrations/20261218_customer_success.sql). A value
// that is missing shows a dash, and a section whose source has not connected says so instead of showing a made-up number.

const ICONS: Record<string, LucideIcon> = {
  tickets: Inbox, fa: Bot, resolved: CheckCircle2, handed: ArrowRightLeft, csat: Smile, aht: Clock, sla: ShieldCheck, agents: Users,
  contacts: Inbox, quality: ClipboardCheck, attendance: CalendarCheck,
}
const AI_ICON = new Set(['fa', 'resolved'])   // what gameLM did is purple; everything else is neutral

function KpiCard({ k }: { k: Kpi }) {
  const Icon = ICONS[k.key] || Info
  const missing = k.value === '\u2014'
  return (
    <div className="cs-kpi">
      <div className="cs-kpi-top">
        <Ico icon={Icon} ai={AI_ICON.has(k.key)} />
        <div className="cs-kpi-val">{k.value}{k.basis && !missing && <small>{k.basis}</small>}</div>
      </div>
      <span className="cs-kpi-label" title={k.tip} tabIndex={0}>{k.label}</span>
      {missing && k.needs ? <div className="cs-kpi-need">{k.needs}</div>
        : k.chg ? <div className={`cs-kpi-chg ${k.chg.dir}`}>{k.chg.up === true ? <ArrowUp size={12} strokeWidth={1.5} aria-hidden="true" /> : k.chg.up === false ? <ArrowDown size={12} strokeWidth={1.5} aria-hidden="true" /> : null}{k.chg.text}</div> : null}
      {k.meta && !missing && <div className="cs-kpi-meta">{k.meta}</div>}
    </div>
  )
}

/** The source tag and the "data as of" stamp on each section. */
function Tags({ source, states }: { source: keyof typeof SOURCES; states: Read<{ source: string; last_success_at: string | null }[]> }) {
  const f = freshness(source, states.data)
  if (states.state !== 'ready' || f.state === 'none') return <span className="cs-tag none">Not connected yet · {SOURCES[source]}</span>
  return f.state === 'stale'
    ? <span className="cs-tag stale" title="This source has not refreshed in over 30 hours">Data from {fmtStamp(f.asOf)} · {SOURCES[source]}</span>
    : <span className="cs-tag live">Live · {SOURCES[source]} · as of {fmtStamp(f.asOf)}</span>
}

function Panel({ title, sub, tag, icon, ai, children }: { title: string; sub?: string; tag?: React.ReactNode; icon: LucideIcon; ai?: boolean; children: React.ReactNode }) {
  return (
    <section className="hub-card cs-panel">
      <div className="cs-panel-head">
        <Ico icon={icon} ai={ai} />
        <div className="cs-panel-title"><h2>{title}</h2>{sub && <p className="cs-sub">{sub}</p>}</div>
        {tag}
      </div>
      {children}
    </section>
  )
}

const Notice = ({ children }: { children: React.ReactNode }) => <p className="cs-notice">{children}</p>
const loadingOr = (r: Read<unknown[]>, empty: string): string | null =>
  r.state === 'loading' ? 'Loading' : r.state === 'error' || r.state === 'denied' ? 'This part could not load.' : r.state === 'not_ready' ? 'Not set up yet.' : r.data.length === 0 ? empty : null

export default function CustomerSuccess() {
  const { user } = useAuth()
  const access = pageAccessFor(user, 'customer-success')
  const [cust, setCust] = useState<number | null>(null)
  const [tick, refresh] = useRefresh()
  const cs = useCs(cust, tick)
  const [editMsg, setEditMsg] = useState('')

  const names = useMemo(() => new Map(cs.customers.data.map(c => [c.customer_id, c.name])), [cs.customers.data])
  const weeks = cs.weekly.data
  const last = weeks.length ? weeks[weeks.length - 1] : null
  const prev = weeks.length > 1 ? weeks[weeks.length - 2] : null
  const scope = cust === null ? 'all customers' : names.get(cust) || 'this customer'
  const trend = weeks.slice(-12)
  const modoLast = cs.modo.data.length ? cs.modo.data[cs.modo.data.length - 1] : null
  const modoPrev = cs.modo.data.length > 1 ? cs.modo.data[cs.modo.data.length - 2] : null
  const asOf = oldestAsOf(['snowflake', 'helpdesk', 'modo', 'playbooks', 'pipedrive'], cs.sync.data)

  const notReady = [cs.weekly, cs.portfolio].some(r => r.state === 'not_ready')
  const denied = [cs.weekly, cs.portfolio].every(r => r.state === 'denied')

  async function changeStatus(s: Scenario, status: Scenario['status']) {
    setEditMsg('')
    try { await setScenario(s.customer_id, s.playbook_slug, { status }); refresh() } catch { setEditMsg("Couldn't change that status. Check you can edit this page and try again.") }
  }

  if (!access.allowed) return null
  if (notReady) {
    return (
      <div className="hub-page">
        <PageHeader crumb="Customer Success" title="Executive overview" />
        <Notice>The Customer Success data is not set up yet. An admin needs to run the 20261218_customer_success.sql migration in Supabase.</Notice>
      </div>
    )
  }
  if (denied) {
    return <div className="hub-page"><PageHeader crumb="Customer Success" title="Executive overview" /><Notice>You don't have access to the Customer Success data. Ask an admin to grant it in Users and access.</Notice></div>
  }

  const weeklyMsg = loadingOr(cs.weekly, cust === null ? 'No weeks of data yet.' : 'No weeks of data for this customer.')
  const modoMsg = loadingOr(cs.modo, 'Waiting for the MODO feed. The six figures and three charts appear here once the first week arrives.')
  const topicWeek = latestCategoryWeek(cs.categories.data)
  const myScenarios = cs.scenarios.data.filter(s => cust === null || s.customer_id === cust)
  const coverage = cs.scenarios.state !== 'ready' ? 'Every playbook Raphie runs.'
    : `${myScenarios.length} ${myScenarios.length === 1 ? 'playbook' : 'playbooks'}, ${myScenarios.filter(s => s.status === 'Live').length} live. Open to see each one and set its status.`
  const cards = kpiCards(last, prev)
  const lede = headlineParts(scope, last, prev)

  return (
    <div className="hub-page cs-page">
      <header className="cs-head">
        <div className="cs-head-text">
          <div className="cs-eyebrow">Customer Success</div>
          <h1>Executive overview</h1>
          {lede.length > 0 && <p className="cs-lede">{lede.map((s, i) => (s.b ? <b key={i}>{s.t}</b> : <span key={i}>{s.t}</span>))}</p>}
          <p className="cs-origin">{originLine(cs.sync.data)}{asOf ? ` Oldest source last refreshed ${fmtStamp(asOf)}.` : ''}</p>
        </div>
        <label className="cs-filter">Customer
          <select value={cust ?? ''} onChange={e => setCust(e.target.value === '' ? null : Number(e.target.value))} aria-label="Customer">
            <option value="">All customers</option>{cs.customers.data.map(c => <option key={c.customer_id} value={c.customer_id}>{c.name}</option>)}
          </select>
        </label>
      </header>

      <Panel icon={Users} title="Modo: human support team" sub={modoLast ? `Manila team, week of ${fmtDay(modoLast.week_start)}, compared with the week before.` : 'Manila team, all departments.'} tag={<Tags source="modo" states={cs.sync} />}>
        {modoMsg
          ? <Notice>{modoMsg}</Notice>
          : <><div className="cs-grid cs-grid--kpi">{modoCards(modoLast, modoPrev).map(k => <KpiCard key={k.key} k={k} />)}</div><ModoCharts rows={cs.modo.data} /></>}
      </Panel>

      <Panel icon={CalendarCheck} title="Last full week" sub={last ? `Week of ${fmtDay(last.week_start)}, ${scope}, compared with the week before.` : scope} tag={<Tags source="snowflake" states={cs.sync} />}>
        {weeklyMsg ? <Notice>{weeklyMsg}</Notice> : <div className="cs-grid cs-grid--kpi">{cards.map(k => <KpiCard key={k.key} k={k} />)}</div>}
        {!weeklyMsg && <p className="cs-foot">Resolved and handed over are shares of Full Auto tickets until the helpdesk totals are connected. Cards marked "Needs" are waiting for their source.</p>}
      </Panel>

      {weeklyMsg
        ? <section className="hub-card cs-panel"><Notice>{weeklyMsg}</Notice></section>
        : <TrendCharts rows={trend} tagFor={s => <Tags source={s} states={cs.sync} />} />}

      <Panel icon={Building2} title="Customer portfolio" sub="Latest complete week. Select a row to filter the page to that customer." tag={<Tags source="snowflake" states={cs.sync} />}>
        <PortfolioTable read={cs.portfolio} picked={cust} onPick={setCust} />
      </Panel>

      <Panel icon={TopicsIcon} ai title="What Raphie handles, by topic" sub={`${topicWeek ? `Week of ${fmtDay(topicWeek)}. ` : ''}The topic Full Auto recognised for each ticket, and how many Raphie resolved, for ${scope}.`} tag={<Tags source="snowflake" states={cs.sync} />}>
        <TopicsTable read={cs.categories} customer={cust === null ? null : names.get(cust) || ''} />
        {topicWeek && <p className="cs-foot">Resolved and handed over are Full Auto tickets. Tickets with no topic recorded are listed last. The small chart skips weeks with fewer than five tickets.</p>}
      </Panel>

      <details className="hub-card cs-panel cs-coverage">
        <summary>
          <Ico icon={Layers} ai />
          <span className="cs-panel-title"><h2>Build coverage: the playbooks behind it</h2><span className="cs-sub">{coverage}</span></span>
          <Tags source="playbooks" states={cs.sync} />
        </summary>
        <ScenariosTable read={cs.scenarios} names={names} picked={cust} canEdit={access.canEdit} onStatus={changeStatus} />
        {editMsg && <p className="cs-msg" role="alert">{editMsg}</p>}
      </details>

      <Panel icon={Flag} title="POC tracker" sub="Deals in a proof-of-concept stage." tag={<Tags source="pipedrive" states={cs.sync} />}>
        <PocTable read={cs.pocs} />
      </Panel>

      {access.canEdit && <Targets customers={cs.customers.data} email={user?.email ?? null} onSaved={refresh} />}

      <details className="hub-card cs-panel cs-defs">
        <summary><Ico icon={FileSearch} /><h2>How each metric is worked out</h2></summary>
        <dl>{DEFINITIONS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
      </details>
    </div>
  )
}
