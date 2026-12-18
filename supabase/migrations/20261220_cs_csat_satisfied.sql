-- =============================================================================
-- Customer Success page: CSAT as "% satisfied" for Zendesk customers
--
-- Run after 20261219_cs_categories.sql. Additive and safe to re-run. It adds four nullable count columns
-- to cs_helpdesk_weekly, adds columns at the end of two views, and re-creates one view (cs_v_portfolio)
-- inside a single transaction. No row of data is changed or removed.
--
-- Why: Zendesk's satisfaction survey is good / bad, not 1 to 5, so BetSaracen (and later Soaring Eagle)
-- cannot fill the existing csat_ai / csat_human columns without inventing a conversion. Those columns
-- stay for 1 to 5 sources. This stores the rated counts instead, and the views work out the share of
-- rated tickets that were good.
--
-- AI  = tickets Full Auto fully automated (fct_full_auto_ticket_outcomes.is_fully_automated).
-- Human = every other ticket (human only, or escalated by Full Auto).
-- Only tickets the customer rated count. The rated count (sat_n) is exposed so the page can show it,
-- because a week can rest on very few ratings.
--
-- Same rules as the rest of the CS layer: counts are stored, every rate is worked out here, and a rate
-- whose inputs are missing is null, never 0.
-- =============================================================================

begin;

-- 1. counts ---------------------------------------------------------------------
alter table public.cs_helpdesk_weekly
  add column if not exists csat_ai_good    integer check (csat_ai_good    >= 0),
  add column if not exists csat_ai_bad     integer check (csat_ai_bad     >= 0),
  add column if not exists csat_human_good integer check (csat_human_good >= 0),
  add column if not exists csat_human_bad  integer check (csat_human_bad  >= 0);

-- 2. cs_v_weekly: the same view with the counts and the satisfied shares added at the end ------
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
  t.automation_target_pct, t.sla_target_pct, t.csat_target,
  -- new: Zendesk good / bad ratings
  z.csat_ai_good, z.csat_ai_bad, z.csat_human_good, z.csat_human_bad,
  round(100.0 * z.csat_ai_good    / nullif(coalesce(z.csat_ai_good, 0)    + coalesce(z.csat_ai_bad, 0), 0), 1)    as sat_ai_pct,
  round(100.0 * z.csat_human_good / nullif(coalesce(z.csat_human_good, 0) + coalesce(z.csat_human_bad, 0), 0), 1) as sat_human_pct,
  round(100.0 * (coalesce(z.csat_ai_good, 0) + coalesce(z.csat_human_good, 0))
        / nullif(coalesce(z.csat_ai_good, 0) + coalesce(z.csat_ai_bad, 0) + coalesce(z.csat_human_good, 0) + coalesce(z.csat_human_bad, 0), 0), 1) as sat_pct,
  nullif(coalesce(z.csat_ai_good, 0) + coalesce(z.csat_ai_bad, 0) + coalesce(z.csat_human_good, 0) + coalesce(z.csat_human_bad, 0), 0) as sat_n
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

-- 3. cs_v_weekly_all: counts summed across customers, shares worked out again from the sums ------
-- A customer with no good / bad counts simply adds nothing, so the all-customer figure covers the
-- customers that report ratings this way. sat_n says how many ratings are behind it.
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
      / nullif(sum(coalesce(w.tickets, w.full_auto_tickets)) filter (where w.sla_target_pct is not null), 0) as sla_target_pct,
    sum(w.csat_ai_good)::int    as ai_good,    sum(w.csat_ai_bad)::int    as ai_bad,
    sum(w.csat_human_good)::int as human_good, sum(w.csat_human_bad)::int as human_bad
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
  round(s.automation_target_pct, 1) as automation_target_pct, round(s.sla_target_pct, 1) as sla_target_pct,
  -- new: Zendesk good / bad ratings
  s.ai_good as csat_ai_good, s.ai_bad as csat_ai_bad, s.human_good as csat_human_good, s.human_bad as csat_human_bad,
  round(100.0 * s.ai_good    / nullif(coalesce(s.ai_good, 0)    + coalesce(s.ai_bad, 0), 0), 1)    as sat_ai_pct,
  round(100.0 * s.human_good / nullif(coalesce(s.human_good, 0) + coalesce(s.human_bad, 0), 0), 1) as sat_human_pct,
  round(100.0 * (coalesce(s.ai_good, 0) + coalesce(s.human_good, 0))
        / nullif(coalesce(s.ai_good, 0) + coalesce(s.ai_bad, 0) + coalesce(s.human_good, 0) + coalesce(s.human_bad, 0), 0), 1) as sat_pct,
  nullif(coalesce(s.ai_good, 0) + coalesce(s.ai_bad, 0) + coalesce(s.human_good, 0) + coalesce(s.human_bad, 0), 0) as sat_n
from s;

-- 4. cs_v_portfolio: re-created so it carries the new columns --------------------------------
-- It is built from "select l.*", so adding columns to cs_v_weekly shifts its column list and a plain
-- "create or replace" is refused. Dropping a view removes no data. Same definition as before.
drop view if exists public.cs_v_portfolio;
create view public.cs_v_portfolio with (security_invoker = true) as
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

commit;
