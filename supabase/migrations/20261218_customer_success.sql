-- =============================================================================
-- Customer Success page: the reporting layer
--
-- Run after 20261217_collateral.sql. Additive and safe to re-run. Nothing here reads or changes
-- any existing table; it only creates cs_* tables and views and adjusts one access row.
--
--  1. customer-success stops being "coming soon". It gets an edit level (CS admins edit targets and
--     scenario status on the page), so SuperAdmin's row moves from view to edit. Everyone else stays off
--     until you grant it in Users and access.
--  2. cs_* tables. The cs-sync job (service role) writes them. The page reads the views at the bottom
--     with the signed-in person's own client, so row-level security decides who sees what.
--  3. Views. Every rate is worked out here, from counts, in one place. The browser only formats.
--     They are security_invoker, so they respect the policies on the tables underneath.
--
-- Weeks run Monday to Sunday in Eastern time, matching Snowflake and Metabase. The views only ever
-- show complete weeks and the latest 13 of them.
--
-- Not created yet (later phases): raw MODO snapshots and raw helpdesk tables. They arrive with the
-- MODO feed and the Kustomer / Zendesk steps.
-- =============================================================================

-- 1. access --------------------------------------------------------------------
update public.access_profile_pages set level = 'edit'
 where profile_key = 'superadmin' and page_key = 'customer-success';
insert into public.access_profile_pages (profile_key, page_key, level) values ('superadmin', 'customer-success', 'edit')
on conflict (profile_key, page_key) do nothing;

-- 2. tables --------------------------------------------------------------------
create table if not exists public.cs_customers (
  customer_id        bigint primary key,            -- Pit Boss customer id
  name               text not null,
  ticketing_platform text,                          -- zendesk | kustomer | salesforce
  is_active          boolean not null default true,
  go_live_date       date,
  updated_at         timestamptz not null default now()
);

-- Contracted targets, edited by CS admins on the page. The row in force for a week is the latest
-- effective_from on or before that week.
create table if not exists public.cs_customer_targets (
  customer_id           bigint not null references public.cs_customers(customer_id) on delete cascade,
  effective_from        date   not null,
  automation_target_pct numeric(5,2) check (automation_target_pct between 0 and 100),
  sla_target_pct        numeric(5,2) check (sla_target_pct between 0 and 100),
  sla_first_reply_min   integer      check (sla_first_reply_min > 0),
  csat_target           numeric(3,2) check (csat_target between 1 and 5),
  updated_by            text,
  updated_at            timestamptz not null default now(),
  primary key (customer_id, effective_from)
);

create table if not exists public.cs_sync_state (
  source          text primary key,                 -- snowflake | helpdesk | modo | playbooks | pipedrive
  cursor          text,
  last_success_at timestamptz
);

create table if not exists public.cs_sync_runs (
  id           bigserial primary key,
  run_id       uuid not null,
  step         text not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text not null check (status in ('running', 'success', 'failed', 'skipped')),
  rows_written integer,
  error        text
);
create index if not exists cs_sync_runs_step_idx on public.cs_sync_runs (step, started_at desc);

-- Full Auto counts from Snowflake (fct_full_auto_ticket_outcomes), one row per customer per week.
create table if not exists public.cs_fa_weekly (
  customer_id       bigint not null references public.cs_customers(customer_id) on delete cascade,
  week_start        date   not null,
  full_auto_tickets integer not null check (full_auto_tickets >= 0),
  ai_resolved       integer not null check (ai_resolved >= 0),
  handed_over       integer not null check (handed_over >= 0),
  ai_aht_min        numeric(8,2) check (ai_aht_min > 0),
  primary key (customer_id, week_start)
);

-- From Kustomer and Zendesk (phase 2): all tickets, CSAT, handle time and SLA.
create table if not exists public.cs_helpdesk_weekly (
  customer_id   bigint not null references public.cs_customers(customer_id) on delete cascade,
  week_start    date   not null,
  tickets_total integer check (tickets_total >= 0),
  csat_ai       numeric(4,2) check (csat_ai between 1 and 5),
  csat_ai_n     integer check (csat_ai_n >= 0),
  csat_human    numeric(4,2) check (csat_human between 1 and 5),
  csat_human_n  integer check (csat_human_n >= 0),
  human_aht_min numeric(8,2) check (human_aht_min > 0),
  sla_met_pct   numeric(5,2) check (sla_met_pct between 0 and 100),
  primary key (customer_id, week_start)
);

create table if not exists public.cs_agents_weekly (
  customer_id  bigint not null references public.cs_customers(customer_id) on delete cascade,
  week_start   date   not null,
  human_agents integer not null check (human_agents >= 0),
  source       text   not null,                     -- modo_app | snowflake
  primary key (customer_id, week_start)
);

-- The Modo human team, from the MODO Performance app (Manila team, all departments).
create table if not exists public.cs_modo_weekly (
  week_start          date primary key,
  contacts            integer check (contacts >= 0),
  chat_contacts       integer check (chat_contacts >= 0),
  email_contacts      integer check (email_contacts >= 0),
  redemption_contacts integer check (redemption_contacts >= 0),
  csat                numeric(4,2) check (csat between 1 and 5),
  csat_target         numeric(4,2),
  aht_min             numeric(6,2) check (aht_min > 0),
  aht_target_min      numeric(6,2),
  quality_pct         numeric(5,2) check (quality_pct between 0 and 100),
  quality_target_pct  numeric(5,2),
  attendance_pct      numeric(5,2) check (attendance_pct between 0 and 100),
  productive_hours    numeric(10,1),
  agents              integer check (agents >= 0),
  updated_at          timestamptz not null default now()
);

-- One row per Mustang playbook per customer. The playbooks step adds new files as 'In build';
-- CS sets them Live on the page.
create table if not exists public.cs_scenarios (
  customer_id         bigint not null references public.cs_customers(customer_id) on delete cascade,
  playbook_slug       text   not null,
  title               text,
  scope               text,                         -- account-status | purchase | redemption ...
  status              text not null default 'In build' check (status in ('Planned', 'In build', 'Live', 'Retired')),
  go_live_date        date,
  automation_rate_pct numeric(5,2) check (automation_rate_pct between 0 and 100),
  primary key (customer_id, playbook_slug)
);

-- POC deals from Pipedrive (phase 3).
create table if not exists public.cs_pocs (
  pipedrive_deal_id bigint primary key,
  customer          text not null,
  owner             text,
  stage             text,
  progress_pct      numeric(5,2) check (progress_pct between 0 and 100),
  health            text,                           -- On track | At risk | Off track
  success_metric    text,
  target            text,
  current           text,
  next_step         text,
  next_step_date    date,
  target_end        date,
  updated_at        timestamptz not null default now()
);

-- 3. row-level security --------------------------------------------------------
-- Read: anyone who can open the Customer Success page. Write: the service role (it bypasses RLS), plus
-- people with edit on the page for targets and for a scenario's status and go-live date only.
do $$
declare t text;
begin
  foreach t in array array['cs_customers', 'cs_customer_targets', 'cs_sync_state', 'cs_sync_runs', 'cs_fa_weekly',
                           'cs_helpdesk_weekly', 'cs_agents_weekly', 'cs_modo_weekly', 'cs_scenarios', 'cs_pocs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
    execute format('drop policy if exists "cs read" on public.%I', t);
    execute format('create policy "cs read" on public.%I for select to authenticated using (public.has_page_access(%L, false))', t, 'customer-success');
  end loop;
end $$;
grant usage, select on sequence public.cs_sync_runs_id_seq to service_role;

grant insert, update, delete on public.cs_customer_targets to authenticated;
drop policy if exists "cs targets insert" on public.cs_customer_targets;
create policy "cs targets insert" on public.cs_customer_targets for insert to authenticated
  with check (public.has_page_access('customer-success', true));
drop policy if exists "cs targets update" on public.cs_customer_targets;
create policy "cs targets update" on public.cs_customer_targets for update to authenticated
  using (public.has_page_access('customer-success', true)) with check (public.has_page_access('customer-success', true));
drop policy if exists "cs targets delete" on public.cs_customer_targets;
create policy "cs targets delete" on public.cs_customer_targets for delete to authenticated
  using (public.has_page_access('customer-success', true));

grant update (status, go_live_date) on public.cs_scenarios to authenticated;
drop policy if exists "cs scenarios update" on public.cs_scenarios;
create policy "cs scenarios update" on public.cs_scenarios for update to authenticated
  using (public.has_page_access('customer-success', true)) with check (public.has_page_access('customer-success', true));

-- 4. views ---------------------------------------------------------------------
-- One row per customer per complete week, latest 13 weeks. Counts come from the tables; every rate is
-- worked out here. A rate whose input is missing is null, never 0.
create or replace view public.cs_v_weekly with (security_invoker = true) as
with wk as (select date_trunc('week', now() at time zone 'America/New_York')::date as this_monday)
select
  c.customer_id,
  c.name as customer,
  f.week_start,
  z.tickets_total                                                                     as tickets,
  f.full_auto_tickets, f.ai_resolved, f.handed_over,
  case when z.tickets_total is null then null else greatest(z.tickets_total - f.full_auto_tickets, 0) end as human_only,
  round(100.0 * f.ai_resolved  / nullif(f.full_auto_tickets, 0), 1)                  as full_auto_resolution_pct,
  round(100.0 * f.handed_over  / nullif(f.full_auto_tickets, 0), 1)                  as full_auto_handover_pct,
  round(100.0 * f.ai_resolved  / nullif(z.tickets_total, 0), 1)                      as automation_pct,
  round(100.0 * f.handed_over  / nullif(z.tickets_total, 0), 1)                      as handover_share_pct,
  round(100.0 * f.full_auto_tickets / nullif(z.tickets_total, 0), 1)                 as outcome_pct,
  z.csat_ai, z.csat_ai_n, z.csat_human, z.csat_human_n,
  round((coalesce(z.csat_ai, 0) * coalesce(z.csat_ai_n, 0) + coalesce(z.csat_human, 0) * coalesce(z.csat_human_n, 0))
        / nullif(coalesce(z.csat_ai_n, 0) + coalesce(z.csat_human_n, 0), 0), 2)        as csat_blend,
  f.ai_aht_min, z.human_aht_min, z.sla_met_pct,
  a.human_agents,
  case when a.human_agents > 0 and z.tickets_total is not null
       then round((greatest(z.tickets_total - f.full_auto_tickets, 0) + f.handed_over)::numeric / a.human_agents) end as tickets_per_agent,
  t.automation_target_pct, t.sla_target_pct, t.csat_target
from public.cs_fa_weekly f
cross join wk
join public.cs_customers c on c.customer_id = f.customer_id
left join public.cs_helpdesk_weekly z on z.customer_id = f.customer_id and z.week_start = f.week_start
left join public.cs_agents_weekly  a on a.customer_id = f.customer_id and a.week_start = f.week_start
left join lateral (
  select ct.automation_target_pct, ct.sla_target_pct, ct.csat_target
  from public.cs_customer_targets ct
  where ct.customer_id = f.customer_id and ct.effective_from <= f.week_start
  order by ct.effective_from desc limit 1
) t on true
where f.week_start < wk.this_monday and f.week_start >= wk.this_monday - 91;

-- The same, added up across customers. Counts are summed and every rate is worked out again from the
-- sums; CSAT and handle times are weighted, never averaged. A total that needs every customer's figure
-- (tickets, agents) is null for a week when any customer's figure is missing, so it is never understated.
create or replace view public.cs_v_weekly_all with (security_invoker = true) as
with s as (
  select
    w.week_start,
    sum(w.full_auto_tickets)::int as full_auto_tickets,
    sum(w.ai_resolved)::int       as ai_resolved,
    sum(w.handed_over)::int       as handed_over,
    case when bool_and(w.tickets is not null) then sum(w.tickets)::int end      as tickets,
    case when bool_and(w.tickets is not null) then sum(w.human_only)::int end   as human_only,
    case when bool_and(w.human_agents is not null) then sum(w.human_agents)::int end as human_agents,
    sum(w.csat_ai * w.csat_ai_n)       / nullif(sum(w.csat_ai_n)    filter (where w.csat_ai    is not null), 0) as csat_ai,
    sum(w.csat_human * w.csat_human_n) / nullif(sum(w.csat_human_n) filter (where w.csat_human is not null), 0) as csat_human,
    sum(w.csat_ai * w.csat_ai_n) as ai_pts,       coalesce(sum(w.csat_ai_n)    filter (where w.csat_ai    is not null), 0) as ai_n,
    sum(w.csat_human * w.csat_human_n) as hu_pts, coalesce(sum(w.csat_human_n) filter (where w.csat_human is not null), 0) as hu_n,
    sum(w.ai_aht_min * w.ai_resolved) / nullif(sum(w.ai_resolved) filter (where w.ai_aht_min is not null), 0) as ai_aht_min,
    sum(w.human_aht_min * (w.handed_over + coalesce(w.human_only, 0)))
      / nullif(sum(w.handed_over + coalesce(w.human_only, 0)) filter (where w.human_aht_min is not null), 0) as human_aht_min,
    sum(w.sla_met_pct * w.tickets) / nullif(sum(w.tickets) filter (where w.sla_met_pct is not null), 0) as sla_met_pct,
    sum(w.automation_target_pct * coalesce(w.tickets, w.full_auto_tickets))
      / nullif(sum(coalesce(w.tickets, w.full_auto_tickets)) filter (where w.automation_target_pct is not null), 0) as automation_target_pct,
    sum(w.sla_target_pct * coalesce(w.tickets, w.full_auto_tickets))
      / nullif(sum(coalesce(w.tickets, w.full_auto_tickets)) filter (where w.sla_target_pct is not null), 0) as sla_target_pct
  from public.cs_v_weekly w
  group by w.week_start
)
select
  s.week_start,
  s.tickets, s.full_auto_tickets, s.ai_resolved, s.handed_over, s.human_only,
  round(100.0 * s.ai_resolved / nullif(s.full_auto_tickets, 0), 1)       as full_auto_resolution_pct,
  round(100.0 * s.handed_over / nullif(s.full_auto_tickets, 0), 1)       as full_auto_handover_pct,
  round(100.0 * s.ai_resolved / nullif(s.tickets, 0), 1)                 as automation_pct,
  round(100.0 * s.handed_over / nullif(s.tickets, 0), 1)                 as handover_share_pct,
  round(100.0 * s.full_auto_tickets / nullif(s.tickets, 0), 1)           as outcome_pct,
  round(s.csat_ai, 2) as csat_ai, round(s.csat_human, 2) as csat_human,
  round((coalesce(s.ai_pts, 0) + coalesce(s.hu_pts, 0)) / nullif(s.ai_n + s.hu_n, 0), 2) as csat_blend,
  round(s.ai_aht_min, 1) as ai_aht_min, round(s.human_aht_min, 1) as human_aht_min, round(s.sla_met_pct, 1) as sla_met_pct,
  s.human_agents,
  case when s.human_agents > 0 and s.tickets is not null then round((s.human_only + s.handed_over)::numeric / s.human_agents) end as tickets_per_agent,
  round(s.automation_target_pct, 1) as automation_target_pct, round(s.sla_target_pct, 1) as sla_target_pct
from s;

-- One row per customer for its latest complete week, with live scenarios and a status. The automation
-- figure is compared with the target on the all-tickets basis once helpdesk totals exist, and on the
-- Full Auto basis until then (automation_basis says which). A metric with no target or no value is
-- not judged; with nothing to judge, status is null.
create or replace view public.cs_v_portfolio with (security_invoker = true) as
with latest as (
  select distinct on (w.customer_id) w.* from public.cs_v_weekly w order by w.customer_id, w.week_start desc
), live as (
  select customer_id, count(*)::int as n from public.cs_scenarios where status = 'Live' group by customer_id
), j as (
  select l.*,
    coalesce(l.automation_pct, l.full_auto_resolution_pct) as automation_value,
    case when l.automation_pct is not null then 'all tickets' else 'Full Auto tickets' end as automation_basis,
    (l.automation_target_pct is not null and coalesce(l.automation_pct, l.full_auto_resolution_pct) is not null) as a_judged,
    (l.sla_target_pct is not null and l.sla_met_pct is not null) as s_judged
  from latest l
)
select
  j.*,
  coalesce(live.n, 0) as scenarios_live,
  case
    when not (j.a_judged or j.s_judged) then null
    when (case when j.a_judged and j.automation_value < j.automation_target_pct then 1 else 0 end)
       + (case when j.s_judged and j.sla_met_pct < j.sla_target_pct then 1 else 0 end) = 0 then 'On track'
    when (case when j.a_judged and j.automation_value < j.automation_target_pct then 1 else 0 end)
       + (case when j.s_judged and j.sla_met_pct < j.sla_target_pct then 1 else 0 end) = 1 then 'Watch'
    else 'At risk'
  end as status
from j left join live on live.customer_id = j.customer_id;

grant select on public.cs_v_weekly, public.cs_v_weekly_all, public.cs_v_portfolio to authenticated;
grant select on public.cs_v_weekly, public.cs_v_weekly_all, public.cs_v_portfolio to service_role;
