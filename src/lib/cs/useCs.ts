import { useCallback, useEffect, useRef, useState } from 'react'
import { authClient } from '../supabase'
import { num } from './logic'
import type { CategoryRow, ModoRow, Poc, PortfolioRow, Scenario, SyncState, WeekRow } from './logic'

// Data layer for the Customer Success page. It reads only the cs_* views and tables that the cs-sync job
// fills (supabase/migrations/20261218_customer_success.sql and 20261219_cs_categories.sql), through authClient, the signed-in person's own
// client, so the row-level security there decides who can see what. Don't swap this for the service-role
// client, and don't call a source system from here. Each read has its own state, so one failing section
// never takes the page down with it.

export type ReadState = 'loading' | 'ready' | 'error' | 'not_ready' | 'denied'
export interface Read<T> { state: ReadState; data: T }

interface DbError { code?: string; message?: string }
const isMissing = (e: DbError | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST200' || /does not exist|schema cache/i.test(e.message || ''))
const isDenied = (e: DbError | null) => !!e && (e.code === '42501' || /row-level security|permission denied/i.test(e.message || ''))

function useRead<T>(empty: T, load: () => Promise<T>, deps: unknown[], tick: number): Read<T> {
  const [r, setR] = useState<Read<T>>({ state: 'loading', data: empty })
  const emptyRef = useRef(empty)
  useEffect(() => {
    let live = true
    setR(p => (p.state === 'ready' ? p : { state: 'loading', data: emptyRef.current }))
    load().then(
      data => { if (live) setR({ state: 'ready', data }) },
      (e: DbError) => { if (live) setR({ state: isMissing(e) ? 'not_ready' : isDenied(e) ? 'denied' : 'error', data: emptyRef.current }) },
    )
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  return r
}

async function rows<T>(q: PromiseLike<{ data: unknown; error: DbError | null }>): Promise<T[]> {
  const { data, error } = await q
  if (error) throw error
  return (data || []) as T[]
}

/** numeric columns arrive as numbers; this only makes sure empty strings and NaN become null. */
const cleanWeek = (r: Record<string, unknown>): WeekRow => {
  const o: Record<string, unknown> = { ...r }
  for (const k of Object.keys(o)) if (k !== 'week_start' && k !== 'customer') o[k] = num(o[k])
  return o as unknown as WeekRow
}

export interface Customer { customer_id: number; name: string; is_active: boolean }
export interface Target {
  customer_id: number; effective_from: string; automation_target_pct: number | null; sla_target_pct: number | null
  sla_first_reply_min: number | null; csat_target: number | null
}

/** customerId null = all customers. */
export function useCs(customerId: number | null, tick = 0) {
  const customers = useRead<Customer[]>([], () => rows<Customer>(authClient.from('cs_customers').select('customer_id, name, is_active').order('name')), [], tick)
  const portfolio = useRead<PortfolioRow[]>([], async () => (await rows<Record<string, unknown>>(authClient.from('cs_v_portfolio').select('*'))).map(r => ({ ...cleanWeek(r), scenarios_live: Number(r.scenarios_live) || 0, automation_basis: String(r.automation_basis || ''), automation_value: num(r.automation_value), status: (r.status as PortfolioRow['status']) ?? null }) as PortfolioRow), [], tick)
  const weekly = useRead<WeekRow[]>([], async () => {
    const q = customerId === null
      ? authClient.from('cs_v_weekly_all').select('*').order('week_start', { ascending: true })
      : authClient.from('cs_v_weekly').select('*').eq('customer_id', customerId).order('week_start', { ascending: true })
    return (await rows<Record<string, unknown>>(q)).map(cleanWeek)
  }, [customerId], tick)
  const categories = useRead<CategoryRow[]>([], async () => {
    const q = customerId === null
      ? authClient.from('cs_v_category_weekly_all').select('*').order('week_start', { ascending: true })
      : authClient.from('cs_v_category_weekly').select('*').eq('customer_id', customerId).order('week_start', { ascending: true })
    return (await rows<Record<string, unknown>>(q)).map(r => ({
      week_start: String(r.week_start), category: String(r.category),
      tickets: Number(r.tickets) || 0, fully_automated: Number(r.fully_automated) || 0, escalated: Number(r.escalated) || 0,
      resolution_pct: num(r.resolution_pct), handover_pct: num(r.handover_pct), share_pct: num(r.share_pct),
    }))
  }, [customerId], tick)
  const modo = useRead<ModoRow[]>([], async () => {
    const r = await rows<ModoRow>(authClient.from('cs_modo_weekly').select('*').order('week_start', { ascending: false }).limit(13))
    return r.reverse().map(x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === 'week_start' ? v : num(v)])) as unknown as ModoRow)
  }, [], tick)
  const scenarios = useRead<Scenario[]>([], () => rows<Scenario>(authClient.from('cs_scenarios').select('*').order('customer_id').order('playbook_slug')), [], tick)
  const pocs = useRead<Poc[]>([], () => rows<Poc>(authClient.from('cs_pocs').select('*').order('target_end', { ascending: true, nullsFirst: false })), [], tick)
  const sync = useRead<SyncState[]>([], () => rows<SyncState>(authClient.from('cs_sync_state').select('source, last_success_at')), [], tick)
  return { customers, portfolio, weekly, categories, modo, scenarios, pocs, sync }
}

/** The target in force for each customer is the latest effective_from; the editor shows and writes these rows. */
export async function loadTargets(): Promise<Target[]> {
  return (await rows<Target>(authClient.from('cs_customer_targets').select('*').order('effective_from', { ascending: false }))).map(t => ({
    ...t, automation_target_pct: num(t.automation_target_pct), sla_target_pct: num(t.sla_target_pct), sla_first_reply_min: num(t.sla_first_reply_min), csat_target: num(t.csat_target),
  }))
}
export async function saveTarget(t: Target, email: string | null): Promise<void> {
  const { error } = await authClient.from('cs_customer_targets').upsert({ ...t, updated_by: email, updated_at: new Date().toISOString() }, { onConflict: 'customer_id,effective_from' })
  if (error) throw error
}
export async function setScenario(customerId: number, slug: string, patch: { status?: Scenario['status']; go_live_date?: string | null }): Promise<void> {
  const { error } = await authClient.from('cs_scenarios').update(patch).eq('customer_id', customerId).eq('playbook_slug', slug)
  if (error) throw error
}

/** Re-run every read, used after an edit. */
export function useRefresh(): [number, () => void] {
  const [n, setN] = useState(0)
  return [n, useCallback(() => setN(x => x + 1), [])]
}
