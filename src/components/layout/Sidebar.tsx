import { useEffect, useState } from 'react'
import {
  Ticket, Megaphone, Trophy, Inbox, LayoutDashboard,
  LineChart, ClipboardCheck, Bug, GraduationCap, Settings, LogOut, ChevronLeft, FileSearch, Milestone, Target, House, Building2, Handshake, Funnel, Library,
} from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { prefetchStrategy } from '../../lib/strategy/useStrategy'
import { useOperator } from '../../context/OperatorContext'
import { canOpen, navGroups, navPages, pageDef } from '../../lib/access/core'
import { computeHealthIssues, fetchDismissals, filterActive } from '../../lib/dataHealth'
import type { HealthSeverity } from '../../lib/dataHealth'

// Data Health check (SuperAdmin only) — flags the Admin settings nav item
// when an active (non-dismissed) issue exists; color reflects the highest
// severity among them. Re-checked periodically so it clears itself once the
// underlying issue is fixed (or dismissed in Settings → Data Health).
const HEALTH_CHECK_INTERVAL_MS = 10 * 60 * 1000 // 10 minutes

async function checkHealthSeverity(): Promise<HealthSeverity | null> {
  const [issues, dismissals] = await Promise.all([computeHealthIssues(), fetchDismissals()])
  const active = filterActive(issues, dismissals)
  if (active.some(i => i.severity === 'red')) return 'red'
  if (active.length > 0) return 'orange'
  return null
}

export type Page =
  | 'home'
  | 'operators'
  | 'customer-success'
  | 'sales-funnel'
  | 'log-ticket'
  | 'bulletin'
  | 'leaderboard'
  | 'events'
  | 'submissions'
  | 'report'
  | 'executive-summary'
  | 'analytics'
  | 'report-card'
  | 'bug-tracker'
  | 'users'
  | 'learn'
  | 'settings'
  | 'eval-reports'
  | 'roadmap'
  | 'strategy'
  | 'collateral'

interface NavItem {
  id: Page
  label: string
  icon: React.ReactNode
}

// Nav icons — lucide-react (modern, consistent open-source set). Wrapper names kept
// stable so the NAV arrays below don't change. 18px / 1.8 stroke matches the prior look.
const ICON = { size: 18, strokeWidth: 1.5 } as const
const TicketIcon      = () => <Ticket {...ICON} />
const BulletinIcon    = () => <Megaphone {...ICON} />
const SubmissionsIcon = () => <Inbox {...ICON} />
const AnalyticsIcon   = () => <LineChart {...ICON} />
const LeaderboardIcon = () => <Trophy {...ICON} />
const LearnIcon       = () => <GraduationCap {...ICON} />
const SettingsIcon    = () => <Settings {...ICON} />
const ExecSummaryIcon = () => <LayoutDashboard {...ICON} />
const ReportCardIcon  = () => <ClipboardCheck {...ICON} />
const BugTrackerIcon  = () => <Bug {...ICON} />
const EvalReportsIcon = () => <FileSearch {...ICON} />
const RoadmapIcon     = () => <Milestone {...ICON} />
const StrategyIcon    = () => <Target {...ICON} />
const CollateralIcon  = () => <Library {...ICON} />
const HomeIcon        = () => <House {...ICON} />
const OperatorsIcon   = () => <Building2 {...ICON} />
const CustomerSuccessIcon = () => <Handshake {...ICON} />
const SalesFunnelIcon     = () => <Funnel {...ICON} />
const SignOutIcon     = () => <LogOut size={16} strokeWidth={1.5} />

function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return <ChevronLeft size={16} strokeWidth={1.5} style={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform 0.25s ease' }} />
}

// Feature-flagged pages (not shown in nav but Page type kept for routing)
// 'report' — hidden until reporting feature is ready
// 'users'  — moved to bottom section (under Settings)
// 'events' — sunset 2026-06-30, unused; Page type + route kept in case it's revived

// The sidebar's main list is no longer hard-coded per role: it is every page the signed-in
// user can open (their access profile + overrides, lib/access/core.ts), in registry order.
const NAV_ICONS: Record<string, React.ReactNode> = {
  'log-ticket':        <TicketIcon />,
  'bulletin':          <BulletinIcon />,
  'leaderboard':       <LeaderboardIcon />,
  'submissions':       <SubmissionsIcon />,
  'executive-summary': <ExecSummaryIcon />,
  'analytics':         <AnalyticsIcon />,
  'report-card':       <ReportCardIcon />,
  'eval-reports':      <EvalReportsIcon />,
  'bug-tracker':       <BugTrackerIcon />,
  'roadmap':           <RoadmapIcon />,
  'strategy':          <StrategyIcon />,
  'collateral':        <CollateralIcon />,
  'operators':         <OperatorsIcon />,
  'customer-success':  <CustomerSuccessIcon />,
  'sales-funnel':      <SalesFunnelIcon />,
  'learn':             <LearnIcon />,
}

interface Props {
  activePage: Page
  onNavigate: (page: Page) => void
}

export default function Sidebar({ activePage, onNavigate }: Props) {
  const [collapsed, setCollapsed]           = useState(false)
  const [operatorDropOpen, setOperatorDropOpen] = useState(false)
  const { user, signOut }                   = useAuth()
  const { operators, selectedOperator, setSelectedOperator } = useOperator()
  const initial    = user?.name ? user.name[0].toUpperCase() : '?'
  const isOperator = user?.role === 'operator'
  // Admin settings (Users, Evals, Config tabs) are per-person now, not tied to the SuperAdmin role.
  const hasAdminSettings = canOpen(user?.access, 'users') || canOpen(user?.access, 'admin-settings')
  const [healthSeverity, setHealthSeverity] = useState<HealthSeverity | null>(null)

  useEffect(() => {
    if (!canOpen(user?.access, 'admin-settings')) return
    let cancelled = false
    const run = () => checkHealthSeverity().then(sev => { if (!cancelled) setHealthSeverity(sev) })
    run()
    const interval = setInterval(run, HEALTH_CHECK_INTERVAL_MS)
    return () => { cancelled = true; clearInterval(interval) }
  }, [user?.access])
  // Anyone (admin, or a QA/agent granted extra operators) who has more than one
  // operator to choose from gets the switcher — not just admins.
  const canSwitchOperator = !isOperator && operators.length > 1
  // Home first (everyone except customer logins), then the pages this person can open,
  // grouped into sections. A section with nothing to open is left out.
  const toItem = (p: { key: string; label: string }): NavItem => ({ id: p.key as Page, label: p.label, icon: NAV_ICONS[p.key] })
  const sections: { label: string; items: NavItem[] }[] = isOperator
    ? [{ label: '', items: navPages(user?.access || {}).map(toItem) }]
    : [{ label: '', items: [{ id: 'home', label: 'Home', icon: <HomeIcon /> }] },
       ...navGroups(user?.access || {}).map(g => ({ label: g.label, items: g.pages.map(toItem) }))]

  const renderNavItem = (item: NavItem) => {
    const active = activePage === item.id
      return (
        <button
          key={item.id}
          onClick={() => onNavigate(item.id)}
          title={collapsed ? item.label : undefined}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: collapsed ? '9px 0' : '9px 10px',
            borderRadius: 10,
            justifyContent: collapsed ? 'center' : 'flex-start',
            background: active ? '#cceef0' : 'transparent',
            color: active ? '#000' : '#323232',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            fontWeight: active ? 500 : 400,
            transition: 'all 0.15s',
            whiteSpace: 'nowrap',
          }}
          onMouseEnter={e => {
            if (item.id === 'strategy') prefetchStrategy(user?.email)
            if (!active) e.currentTarget.style.background = 'rgba(0,0,0,0.05)'
          }}
          onFocus={() => { if (item.id === 'strategy') prefetchStrategy(user?.email) }}
          onMouseLeave={e => {
            if (!active) e.currentTarget.style.background = 'transparent'
          }}
        >
          <span style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 28,
            height: 28,
            borderRadius: 8,
            background: active ? '#fff' : 'transparent',
            flexShrink: 0,
            transition: 'background 0.15s',
          }}>
            {item.icon}
          </span>
          {!collapsed && item.label}
          {!collapsed && pageDef(item.id)?.soon && (
            <span style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 500, padding: '1px 8px', borderRadius: 100, background: 'rgba(0,0,0,0.06)', color: '#323232' }}>Soon</span>
          )}
        </button>
      )
  }

  return (
    <div className="app-sidebar" style={{
      width: collapsed ? 72 : 240,
      minWidth: collapsed ? 72 : 240,
      height: '100%',
      background: '#fff',
      borderRadius: 20,
      boxShadow: 'var(--shadow-light)',
      display: 'flex',
      flexDirection: 'column',
      padding: '20px 12px',
      transition: 'width 0.25s ease, min-width 0.25s ease',
      overflow: 'hidden',
      flexShrink: 0,
    }}>

      {/* Logo + collapse */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'space-between',
        marginBottom: 24,
        paddingLeft: collapsed ? 0 : 4,
        paddingRight: collapsed ? 0 : 2,
      }}>
        {!collapsed && (
          <div>
            {/* Official brandmark (design system: never typeset the logo). 22px high, left-aligned. */}
            <img src="/brand/raphie-logo-black.png" alt="Raphie" style={{ height: 22, width: 'auto', display: 'block' }} />
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: '#323232', marginTop: 3 }}>
              Raphie Hub
            </div>
          </div>
        )}
        <button
          onClick={() => setCollapsed(c => !c)}
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#323232',
            transition: 'background 0.15s',
            flexShrink: 0,
          }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.06)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <CollapseIcon collapsed={collapsed} />
        </button>
      </div>

      {/* User badge */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '10px 8px',
        borderRadius: 12,
        background: 'rgba(0,0,0,0.03)',
        marginBottom: 20,
        overflow: 'hidden',
      }}>
        <div style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          background: '#00a8b0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          fontFamily: 'var(--font-display)',
          fontSize: 13,
          fontWeight: 600,
          color: '#fff',
        }}>
          {initial}
        </div>
        {!collapsed && (
          <div style={{ overflow: 'hidden' }}>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, color: '#000', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user?.name ?? '—'}
            </div>
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: '#323232', textTransform: 'capitalize' }}>
              {user?.role ?? ''}
            </div>
          </div>
        )}
      </div>

      {/* Nav items — scrolls independently so the header/footer stay pinned
          when the list is taller than the viewport (short laptop windows,
          browser zoom, or roles with extra items like SuperAdmin's Eval Reports). */}
      <nav style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', gap: 2 }}>
        {sections.map((sec, si) => (
          <div key={si} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            {sec.label && !collapsed && (
              <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 500, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#323232', padding: '12px 10px 4px' }}>{sec.label}</div>
            )}
            {sec.label && collapsed && <div style={{ height: 1, background: 'rgba(0,0,0,0.07)', margin: '8px 8px' }} />}
            {sec.items.map(renderNavItem)}
          </div>
        ))}
      </nav>

      {/* Bottom: operator switcher + settings + sign out */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, borderTop: '1px solid rgba(0,0,0,0.07)', paddingTop: 12 }}>

        {/* Operator indicator — anyone with 2+ available operators (admin, or a
            QA/agent granted extra access) gets a switcher; the operator-role
            (external client logins) always gets a locked read-only badge instead. */}
        {!collapsed && selectedOperator && (canSwitchOperator || isOperator) && (
          <div style={{ position: 'relative', marginBottom: 6 }}>
            {/* Switcher button — admin, or anyone granted 2+ operators */}
            {canSwitchOperator && <button
              onClick={() => setOperatorDropOpen(o => !o)}
              style={{
                width: '100%',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '8px 10px', borderRadius: 10,
                border: '1.5px solid rgba(0,0,0,0.09)',
                background: operatorDropOpen ? 'rgba(0,168,176,0.08)' : 'rgba(0,0,0,0.02)',
                cursor: 'pointer', transition: 'all 0.15s',
              }}
              onMouseEnter={e => { if (!operatorDropOpen) e.currentTarget.style.background = 'rgba(0,0,0,0.04)' }}
              onMouseLeave={e => { if (!operatorDropOpen) e.currentTarget.style.background = 'rgba(0,0,0,0.02)' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <div style={{
                  width: 20, height: 20, borderRadius: 6,
                  background: '#00a8b0',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                  fontFamily: 'var(--font-display)', fontSize: 9, fontWeight: 700, color: '#fff',
                }}>
                  {selectedOperator?.name?.[0]?.toUpperCase() ?? 'O'}
                </div>
                <span style={{
                  fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500,
                  color: '#000', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                  {selectedOperator?.name ?? 'Select operator'}
                </span>
              </div>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, color: '#323232', transform: operatorDropOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}>
                <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>}

            {/* Operator-role: locked badge, no dropdown */}
            {isOperator && (
              <div style={{
                width: '100%',
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '8px 10px', borderRadius: 10,
                border: '1.5px solid rgba(0,168,176,0.2)',
                background: 'rgba(0,168,176,0.05)',
              }}>
                <div style={{
                  width: 20, height: 20, borderRadius: 6,
                  background: '#00a8b0',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  flexShrink: 0,
                  fontFamily: 'var(--font-display)', fontSize: 9, fontWeight: 700, color: '#fff',
                }}>
                  {selectedOperator.name[0].toUpperCase()}
                </div>
                <span style={{
                  fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500,
                  color: '#000', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1,
                }}>
                  {selectedOperator.name}
                </span>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0, color: '#00a8b0' }}>
                  <rect x="3" y="11" width="18" height="11" rx="2" stroke="currentColor" strokeWidth="2"/>
                  <path d="M7 11V7a5 5 0 0110 0v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
                </svg>
              </div>
            )}

            {operatorDropOpen && canSwitchOperator && (
              <div style={{
                position: 'absolute', bottom: 'calc(100% + 4px)', left: 0, right: 0,
                background: '#fff', borderRadius: 10,
                border: '1.5px solid rgba(0,0,0,0.09)',
                boxShadow: '0 -4px 16px rgba(0,0,0,0.1)',
                zIndex: 100, overflow: 'hidden',
              }}>
                {operators.map(op => (
                  <button
                    key={op.id}
                    onClick={() => { setSelectedOperator(op); setOperatorDropOpen(false) }}
                    style={{
                      width: '100%', display: 'flex', alignItems: 'center', gap: 8,
                      padding: '9px 12px',
                      background: selectedOperator?.id === op.id ? 'rgba(0,168,176,0.1)' : 'transparent',
                      borderBottom: '1px solid rgba(0,0,0,0.05)',
                      cursor: 'pointer', transition: 'background 0.15s',
                    }}
                    onMouseEnter={e => { if (selectedOperator?.id !== op.id) e.currentTarget.style.background = 'rgba(0,0,0,0.03)' }}
                    onMouseLeave={e => { if (selectedOperator?.id !== op.id) e.currentTarget.style.background = 'transparent' }}
                  >
                    <div style={{
                      width: 20, height: 20, borderRadius: 6, background: selectedOperator?.id === op.id ? '#00a8b0' : 'rgba(0,0,0,0.1)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                      fontFamily: 'var(--font-display)', fontSize: 9, fontWeight: 700,
                      color: selectedOperator?.id === op.id ? '#fff' : '#323232',
                    }}>
                      {op.name[0].toUpperCase()}
                    </div>
                    <span style={{
                      fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: selectedOperator?.id === op.id ? 500 : 400,
                      color: selectedOperator?.id === op.id ? '#00a8b0' : '#000',
                    }}>
                      {op.name}
                    </span>
                    {selectedOperator?.id === op.id && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" style={{ marginLeft: 'auto', color: '#00a8b0' }}>
                        <path d="M5 12l5 5L20 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {!isOperator && <button
          onClick={() => onNavigate('settings')}
          title={collapsed ? (hasAdminSettings ? 'Admin settings' : 'Settings') : undefined}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: collapsed ? '9px 0' : '9px 10px',
            borderRadius: 10,
            justifyContent: collapsed ? 'center' : 'flex-start',
            background: (activePage === 'settings' || activePage === 'users') ? '#cceef0' : 'transparent',
            color: (activePage === 'settings' || activePage === 'users') ? '#000' : '#323232',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            fontWeight: (activePage === 'settings' || activePage === 'users') ? 500 : 400,
            transition: 'all 0.15s',
          }}
          onMouseEnter={e => {
            if (activePage !== 'settings' && activePage !== 'users') e.currentTarget.style.background = 'rgba(0,0,0,0.05)'
          }}
          onMouseLeave={e => {
            if (activePage !== 'settings' && activePage !== 'users') e.currentTarget.style.background = 'transparent'
          }}
        >
          <span style={{
            position: 'relative',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 28, height: 28, borderRadius: 8,
            background: (activePage === 'settings' || activePage === 'users') ? '#fff' : 'transparent',
            flexShrink: 0,
          }}>
            <SettingsIcon />
            {canOpen(user?.access, 'admin-settings') && healthSeverity && (
              <span
                title={healthSeverity === 'red' ? 'Data Health issue needs attention — see Settings' : 'Data Health issue detected — see Settings'}
                style={{
                  position: 'absolute', top: 2, right: 2,
                  width: 8, height: 8, borderRadius: '50%',
                  background: healthSeverity === 'red' ? '#e53e3e' : '#f39c12',
                  border: '1.5px solid #fff',
                }}
              />
            )}
          </span>
          {!collapsed && (hasAdminSettings ? 'Admin settings' : 'Settings')}
        </button>}

        <button
          onClick={() => signOut()}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: collapsed ? '9px 0' : '9px 10px',
            borderRadius: 10,
            justifyContent: collapsed ? 'center' : 'flex-start',
            color: '#323232',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            transition: 'all 0.15s',
            cursor: 'pointer',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,0,0,0.05)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        >
          <span style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            width: 28, height: 28, borderRadius: 8, flexShrink: 0,
          }}>
            <SignOutIcon />
          </span>
          {!collapsed && 'Sign out'}
        </button>
      </div>
    </div>
  )
}
