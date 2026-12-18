-- =============================================================================
-- Customer Success page: Full Auto tickets by topic
--
-- Run after 20261218_customer_success.sql. Additive and safe to re-run. It creates one new table and two
-- new views, and touches nothing that already exists.
--
-- Each Full Auto ticket carries one dominant toolchain category (the topic Full Auto recognised, for example
-- withdrawal_problem or account_locked). This table keeps the weekly counts per customer and category, read
-- from Snowflake (fct_full_auto_ticket_outcomes), so the page can show what Raphie handles by topic instead
-- of by playbook. A ticket with no category is stored as '_none'.
--
-- Same rules as the rest of the CS layer: weeks run Monday to Sunday in Eastern time, only complete weeks
-- are shown (latest 13), and every rate is worked out here from counts. The browser only formats.
-- =============================================================================

create table if not exists public.cs_fa_category_weekly (
  customer_id     bigint not null references public.cs_customers(customer_id) on delete cascade,
  week_start      date   not null,
  category        text   not null,                  -- dominant toolchain category; '_none' when none was recorded
  tickets         integer not null check (tickets >= 0),
  fully_automated integer not null check (fully_automated >= 0),
  escalated       integer not null check (escalated >= 0),
  primary key (customer_id, week_start, category)
);

-- Row-level security, the same as the other cs_* tables: read for anyone who can open the page, write for
-- the service role only.
alter table public.cs_fa_category_weekly enable row level security;
grant select on public.cs_fa_category_weekly to authenticated;
grant select, insert, update, delete on public.cs_fa_category_weekly to service_role;
drop policy if exists "cs read" on public.cs_fa_category_weekly;
create policy "cs read" on public.cs_fa_category_weekly for select to authenticated
  using (public.has_page_access('customer-success', false));

-- One row per customer, week and category, latest 13 complete weeks. resolution_pct is fully automated
-- tickets over the category's tickets (the same Full Auto resolution rate the page shows elsewhere),
-- handover_pct is the rest, share_pct is the category's share of that customer's Full Auto tickets that week.
create or replace view public.cs_v_category_weekly with (security_invoker = true) as
with wk as (select date_trunc('week', now() at time zone 'America/New_York')::date as this_monday),
base as (
  select c.customer_id, c.name as customer, g.week_start, g.category, g.tickets, g.fully_automated, g.escalated,
         sum(g.tickets) over (partition by g.customer_id, g.week_start) as week_tickets
  from public.cs_fa_category_weekly g
  join public.cs_customers c on c.customer_id = g.customer_id
  cross join wk
  where g.week_start < wk.this_monday and g.week_start >= wk.this_monday - 91
)
select customer_id, customer, week_start, category, tickets, fully_automated, escalated,
  round(100.0 * fully_automated / nullif(tickets, 0), 1)      as resolution_pct,
  round(100.0 * escalated       / nullif(tickets, 0), 1)      as handover_pct,
  round(100.0 * tickets         / nullif(week_tickets, 0), 1) as share_pct
from base;

-- The same, added up across customers: counts are summed and the rates worked out again from the sums.
create or replace view public.cs_v_category_weekly_all with (security_invoker = true) as
with s as (
  select week_start, category,
    sum(tickets)::int as tickets, sum(fully_automated)::int as fully_automated, sum(escalated)::int as escalated
  from public.cs_v_category_weekly
  group by week_start, category
)
select week_start, category, tickets, fully_automated, escalated,
  round(100.0 * fully_automated / nullif(tickets, 0), 1)                          as resolution_pct,
  round(100.0 * escalated       / nullif(tickets, 0), 1)                          as handover_pct,
  round(100.0 * tickets / nullif(sum(tickets) over (partition by week_start), 0), 1) as share_pct
from s;

grant select on public.cs_v_category_weekly, public.cs_v_category_weekly_all to authenticated;
grant select on public.cs_v_category_weekly, public.cs_v_category_weekly_all to service_role;
