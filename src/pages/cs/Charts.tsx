import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { TooltipContentProps } from 'recharts'
import { Bot, Clock, Inbox, ShieldCheck, Smile, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { DASH, SOURCES, fmtDay, fmtDec, fmtInt, fmtPct, hasAll, hasData, modoChartRows, num } from '../../lib/cs/logic'
import type { ModoRow, WeekRow } from '../../lib/cs/logic'
import Ico from './Ico'

// Series colours are fixed across the page and follow the Hub's roles: purple (--ai) is what gameLM did, blue
// (--info) is what it handed to a human, teal (--primary) is the human side. Targets are a dashed grey line.
const C = { ai: 'var(--ai)', hand: 'var(--info)', human: 'var(--primary)', ink: 'var(--text-secondary)', soft: 'var(--border-strong)', target: 'rgba(0, 0, 0, 0.4)', grid: 'var(--border-subtle)' }
const TICK = { fontSize: 11, fill: 'rgba(0, 0, 0, 0.55)' }

interface Legend { label: string; color: string; dashed?: boolean }
type Fmt = (v: number | null) => string

/** `extra` lists plain figures from the week's own row that are not drawn as a series, such as how many were rated. */
function Tip(fmt: Record<string, { label: string; f: Fmt }>, extra: Record<string, { label: string; f: Fmt }> = {}) {
  return function TipContent({ active, payload, label }: TooltipContentProps) {
    if (!active || !payload || !payload.length) return null
    const row = (payload[0].payload || {}) as Record<string, unknown>
    return (
      <div className="cs-tip">
        <b>Week of {fmtDay(String(label))}</b>
        {payload.filter(p => fmt[String(p.dataKey)]).map(p => (
          <div key={String(p.dataKey)}><i style={{ background: p.color || p.stroke as string || p.fill as string }} />{fmt[String(p.dataKey)].label}<span>{fmt[String(p.dataKey)].f(num(p.value))}</span></div>
        ))}
        {Object.entries(extra).map(([k, e]) => (
          <div key={k}>{e.label}<span>{e.f(num(row[k]))}</span></div>
        ))}
      </div>
    )
  }
}

type Source = keyof typeof SOURCES
type TagFor = (source: Source) => ReactNode

// With an `icon` the chart is a card of its own (trend charts sit straight on the page, each with its own source tag);
// without one it is the lighter bordered chart that sits inside a panel (the Modo section).
function Card({ title, sub, legend, empty, children, icon, ai, source, tagFor }: { title: string; sub?: string; legend: Legend[]; empty?: string; children: ReactNode; icon?: LucideIcon; ai?: boolean; source?: Source; tagFor?: TagFor }) {
  return (
    <figure className={icon ? 'hub-card cs-chart cs-chart--solo' : 'cs-chart'}>
      <figcaption>
        {icon && <Ico icon={icon} ai={ai} />}
        <span className="cs-cap"><b>{title}</b>{sub && <span>{sub}</span>}</span>
        {source && tagFor && tagFor(source)}
      </figcaption>
      <div className="cs-legend">{legend.map(l => <span key={l.label}><i className={l.dashed ? 'dash' : ''} style={{ background: l.dashed ? undefined : l.color, borderColor: l.color }} />{l.label}</span>)}</div>
      <div className="cs-plot">{empty ? <p className="cs-chart-empty">{empty}</p> : children}</div>
    </figure>
  )
}

const grid = <CartesianGrid stroke={C.grid} vertical={false} />
const xAxis = <XAxis dataKey="week_start" tickFormatter={(v: string) => fmtDay(v)} tick={TICK} tickLine={false} axisLine={{ stroke: 'var(--border-default)' }} interval="preserveStartEnd" minTickGap={16} />
const yAxis = (f: (v: number) => string, domain?: [number | 'auto', number | 'auto'], id?: string, right = false) => (
  <YAxis yAxisId={id} orientation={right ? 'right' : 'left'} tickFormatter={f} tick={TICK} tickLine={false} axisLine={false} width={44} domain={domain} />
)
const NEED_HELPDESK = 'Not connected yet. This arrives with the Kustomer and Zendesk feeds.'

// ---------------------------------------------------------------- gameLM trends
export function TrendCharts({ rows, tagFor }: { rows: WeekRow[]; tagFor: TagFor }) {
  // The all-tickets split is used only when every week in the window has a total. A partial run (one customer has
  // totals, another does not) would cut the bars off part-way, so the chart stays on the Full Auto basis.
  const hasTickets = hasAll(rows, ['tickets'])
  // Zendesk customers report good / bad, so their CSAT is a satisfied share rather than a score out of 5.
  const hasSat = hasData(rows, ['sat_ai_pct', 'sat_human_pct'])
  const pctF = (v: number) => v + '%'
  const lineProps = { dot: { r: 2.5, strokeWidth: 0 }, strokeWidth: 2, isAnimationActive: false, connectNulls: false } as const
  return (
    <div className="cs-grid cs-grid--trend">
      <Card icon={Inbox} ai source="snowflake" tagFor={tagFor} title={hasTickets ? 'Tickets by who handled them' : 'Full Auto tickets by outcome'} sub="Per week" legend={[{ label: 'Automated', color: C.ai }, { label: 'Escalated', color: C.hand }, ...(hasTickets ? [{ label: 'Human only', color: C.human }] : [])]}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(v => fmtInt(v))}
            <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.04)' }} content={Tip({ ai_resolved: { label: 'Automated', f: fmtInt }, handed_over: { label: 'Escalated', f: fmtInt }, human_only: { label: 'Human only', f: fmtInt } })} />
            <Bar dataKey="ai_resolved" stackId="t" fill={C.ai} isAnimationActive={false} />
            <Bar dataKey="handed_over" stackId="t" fill={C.hand} isAnimationActive={false} />
            {hasTickets && <Bar dataKey="human_only" stackId="t" fill={C.human} isAnimationActive={false} radius={[3, 3, 0, 0]} />}
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <Card icon={Bot} ai source="snowflake" tagFor={tagFor} title="Full Auto resolution rate" sub="Share of Full Auto tickets"
        legend={[{ label: 'Automated', color: C.ai }, { label: 'Escalated', color: C.hand }, ...(hasData(rows, ['automation_target_pct']) ? [{ label: 'Automation target', color: C.target, dashed: true }] : [])]}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(pctF, [0, 100])}
            <Tooltip content={Tip({ full_auto_resolution_pct: { label: 'Automated', f: v => fmtPct(v) }, full_auto_handover_pct: { label: 'Escalated', f: v => fmtPct(v) }, automation_target_pct: { label: 'Automation target', f: v => fmtPct(v) } })} />
            <Line dataKey="full_auto_resolution_pct" stroke={C.ai} {...lineProps} />
            <Line dataKey="full_auto_handover_pct" stroke={C.hand} {...lineProps} />
            {hasData(rows, ['automation_target_pct']) && <Line dataKey="automation_target_pct" stroke={C.target} strokeDasharray="5 4" dot={false} strokeWidth={1.5} isAnimationActive={false} />}
          </LineChart>
        </ResponsiveContainer>
      </Card>

      {hasSat ? (
        <Card icon={Smile} source="helpdesk" tagFor={tagFor} title="CSAT, AI against human" sub="Share of rated tickets marked good" legend={[{ label: 'AI', color: C.ai }, { label: 'Human', color: C.human }]}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              {grid}{xAxis}{yAxis(pctF, [0, 100])}
              <Tooltip content={Tip({ sat_ai_pct: { label: 'AI', f: v => fmtPct(v) }, sat_human_pct: { label: 'Human', f: v => fmtPct(v) } }, { sat_n: { label: 'Rated tickets', f: fmtInt } })} />
              <Line dataKey="sat_ai_pct" stroke={C.ai} {...lineProps} /><Line dataKey="sat_human_pct" stroke={C.human} {...lineProps} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      ) : (
        <Card icon={Smile} source="helpdesk" tagFor={tagFor} title="CSAT, AI against human" sub="Out of 5" legend={[{ label: 'AI', color: C.ai }, { label: 'Human', color: C.human }]} empty={hasData(rows, ['csat_ai', 'csat_human']) ? undefined : NEED_HELPDESK}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
              {grid}{xAxis}{yAxis(v => fmtDec(v, 1), [3.5, 5])}
              <Tooltip content={Tip({ csat_ai: { label: 'AI', f: v => fmtDec(v, 2) }, csat_human: { label: 'Human', f: v => fmtDec(v, 2) }, csat_blend: { label: 'Blended', f: v => fmtDec(v, 2) } })} />
              <Line dataKey="csat_ai" stroke={C.ai} {...lineProps} /><Line dataKey="csat_human" stroke={C.human} {...lineProps} />
            </LineChart>
          </ResponsiveContainer>
        </Card>
      )}

      <Card icon={Clock} source="helpdesk" tagFor={tagFor} title="Handle time, AI against human" sub="Minutes" legend={[{ label: 'AI', color: C.ai }, { label: 'Human', color: C.human }]} empty={hasData(rows, ['ai_aht_min', 'human_aht_min']) ? undefined : 'Not connected yet. Human handle time arrives with the helpdesk feeds and AI handle time with a new Paddock model.'}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(v => fmtDec(v, 0), [0, 'auto'])}
            <Tooltip content={Tip({ ai_aht_min: { label: 'AI (min)', f: v => fmtDec(v, 1) }, human_aht_min: { label: 'Human (min)', f: v => fmtDec(v, 1) } })} />
            <Line dataKey="ai_aht_min" stroke={C.ai} {...lineProps} /><Line dataKey="human_aht_min" stroke={C.human} {...lineProps} />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      <Card icon={ShieldCheck} source="helpdesk" tagFor={tagFor} title="SLA met" sub="Share of tickets" legend={[{ label: 'SLA met', color: C.human }, ...(hasData(rows, ['sla_target_pct']) ? [{ label: 'Target', color: C.target, dashed: true }] : [])]} empty={hasData(rows, ['sla_met_pct']) ? undefined : NEED_HELPDESK}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(pctF, [0, 100])}
            <Tooltip content={Tip({ sla_met_pct: { label: 'SLA met', f: v => fmtPct(v) }, sla_target_pct: { label: 'Target', f: v => fmtPct(v) } })} />
            <Line dataKey="sla_met_pct" stroke={C.human} {...lineProps} />
            <Line dataKey="sla_target_pct" stroke={C.target} strokeDasharray="5 4" dot={false} strokeWidth={1.5} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </Card>

      <Card icon={Users} source="modo" tagFor={tagFor} title="Human agents and tickets each" sub="Per week" legend={[{ label: 'Human agents', color: C.human }, { label: 'Tickets per agent', color: C.hand }]} empty={hasData(rows, ['human_agents']) ? undefined : 'Not connected yet. Agent counts arrive with the MODO feed and the Snowflake agent tables.'}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(v => fmtInt(v), [0, 'auto'], 'l')}{yAxis(v => fmtInt(v), [0, 'auto'], 'r', true)}
            <Tooltip content={Tip({ human_agents: { label: 'Human agents', f: fmtInt }, tickets_per_agent: { label: 'Tickets per agent', f: fmtInt } })} />
            <Line yAxisId="l" dataKey="human_agents" stroke={C.human} {...lineProps} /><Line yAxisId="r" dataKey="tickets_per_agent" stroke={C.hand} {...lineProps} />
          </LineChart>
        </ResponsiveContainer>
      </Card>
    </div>
  )
}

// ---------------------------------------------------------------- Modo human team
export function ModoCharts({ rows }: { rows: ModoRow[] }) {
  const data = modoChartRows(rows)
  const lineProps = { dot: { r: 2.5, strokeWidth: 0 }, strokeWidth: 2, isAnimationActive: false } as const
  return (
    <div className="cs-grid cs-grid--charts">
      <Card title="Contacts by channel" sub="Per week" legend={[{ label: 'Chat', color: C.human }, { label: 'Email', color: C.hand }, { label: 'Redemption', color: C.ink }, { label: 'Not split by channel', color: C.soft }]}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(v => fmtInt(v))}
            <Tooltip cursor={{ fill: 'rgba(0, 0, 0, 0.04)' }} content={Tip({ chat_contacts: { label: 'Chat', f: fmtInt }, email_contacts: { label: 'Email', f: fmtInt }, redemption_contacts: { label: 'Redemption', f: fmtInt }, other: { label: 'Not split', f: fmtInt } })} />
            <Bar dataKey="chat_contacts" stackId="m" fill={C.human} isAnimationActive={false} />
            <Bar dataKey="email_contacts" stackId="m" fill={C.hand} isAnimationActive={false} />
            <Bar dataKey="redemption_contacts" stackId="m" fill={C.ink} isAnimationActive={false} />
            <Bar dataKey="other" stackId="m" fill={C.soft} isAnimationActive={false} radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>
      <Card title="Satisfaction against target" sub="Out of 5" legend={[{ label: 'Satisfaction', color: C.human }, { label: 'Target', color: C.target, dashed: true }]}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(v => fmtDec(v, 1), [2, 5])}
            <Tooltip content={Tip({ csat: { label: 'Satisfaction', f: v => fmtDec(v, 2) }, csat_target: { label: 'Target', f: v => fmtDec(v, 2) } })} />
            <Line dataKey="csat" stroke={C.human} {...lineProps} />
            <Line dataKey="csat_target" stroke={C.target} strokeDasharray="5 4" dot={false} strokeWidth={1.5} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </Card>
      <Card title="Handle time and quality" sub="Minutes, and QA score" legend={[{ label: 'AHT (min)', color: C.hand }, { label: 'Quality', color: C.human }]}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
            {grid}{xAxis}{yAxis(v => fmtDec(v, 0), [0, 'auto'], 'l')}{yAxis(v => v + '%', [70, 100], 'r', true)}
            <Tooltip content={Tip({ aht_min: { label: 'AHT (min)', f: v => fmtDec(v, 2) }, quality_pct: { label: 'Quality', f: v => (v === null ? DASH : fmtDec(v, 2) + '%') } })} />
            <Line yAxisId="l" dataKey="aht_min" stroke={C.hand} {...lineProps} /><Line yAxisId="r" dataKey="quality_pct" stroke={C.human} {...lineProps} />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>
    </div>
  )
}
