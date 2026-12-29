-- =============================================================================
-- Roadmap: 2026 Q4 ends on 10 January 2027 (four-week holiday sprint, 28 Dec to 10 Jan)
--
-- The quarter-close job ran on the 1st of the month and would have saved Q4 and cleared the sprint status on
-- 1 January, in the middle of the sprint. This teaches it the real last day. The same list of exceptions lives in
-- supabase/functions/_shared/quarters.ts (page and Linear sync): change both together.
--
-- Safe to re-run. Changes one function and one cron schedule; no data is touched.
-- =============================================================================

create or replace function public.roadmap_quarter_close(p_now timestamptz default now(), p_dry boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  d         date := ((p_now at time zone 'America/New_York')::date) - 1;
  qid       text;
  qlabel    text;
  existing  jsonb;
  taken     text;
  snap      jsonb;
  n_linear  int;
  n_back    int;
begin
  -- quarters that end later than the calendar says
  select o.id into qid from (values ('2026-Q4', date '2027-01-10')) as o(id, last_day) where o.last_day = d;

  if qid is null then
    if d <> (date_trunc('quarter', d::timestamp) + interval '3 months' - interval '1 day')::date then
      return 'skipped: ' || d || ' is not the last day of a quarter';
    end if;
    qid := to_char(d, 'YYYY') || '-Q' || extract(quarter from d)::int;
    if qid in ('2026-Q4') then
      return 'skipped: ' || qid || ' runs past the calendar quarter and has not ended yet';
    end if;
  end if;

  qlabel := 'Q' || right(qid, 1) || ' ' || left(qid, 4);

  select data into existing from public.roadmap_docs where collection = 'snapshots' and doc_id = qid;
  if existing is not null and existing ->> 'kind' = 'final' then
    return 'skipped: ' || qid || ' already has a final snapshot';
  end if;

  taken := to_char(p_now at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  snap := jsonb_build_object(
    'quarter', qid, 'label', qlabel, 'kind', 'final', 'takenAt', taken, 'note', '',
    'data', jsonb_build_object(
      'linear',      public.roadmap_collection_json('linear'),
      'initiatives', public.roadmap_collection_json('initiatives'),
      'chunks',      public.roadmap_collection_json('chunks'),
      'overrides',   public.roadmap_collection_json('overrides'),
      'rice',        public.roadmap_collection_json('rice'),
      'items',       public.roadmap_collection_json('items'),
      'meta',     (select data from public.roadmap_docs where collection = 'meta' and doc_id = 'overview'),
      'planning', (select data from public.roadmap_docs where collection = 'meta' and doc_id = 'planning'),
      'sprint',   (select data from public.roadmap_docs where collection = 'meta' and doc_id = 'sprint'),
      'sync',     (select data from public.roadmap_docs where collection = 'sync' and doc_id = 'linear')
    )
  );
  n_linear := coalesce(jsonb_array_length(snap -> 'data' -> 'linear'), 0);

  if length(snap::text) > 3000000 then
    raise exception 'roadmap snapshot is larger than 3 MB; not saved';
  end if;
  if p_dry then
    return 'dry run: would save ' || qid || ' (' || n_linear || ' projects, ' || length(snap::text) || ' bytes) and clear the sprint status';
  end if;

  insert into public.roadmap_docs (collection, doc_id, data, updated_at, updated_by)
  values ('snapshots', qid, snap, now(), 'cron:quarter-close')
  on conflict (collection, doc_id) do update set data = excluded.data, updated_at = now(), updated_by = excluded.updated_by;

  select coalesce(jsonb_array_length(data -> 'data' -> 'linear'), 0) into n_back
  from public.roadmap_docs where collection = 'snapshots' and doc_id = qid;
  if n_back is distinct from n_linear then
    raise exception 'snapshot read-back mismatch (% vs %); sprint status NOT cleared', n_back, n_linear;
  end if;

  insert into public.roadmap_docs (collection, doc_id, data, updated_at, updated_by)
  values ('meta', 'sprint', jsonb_build_object('summary', '', 'focus', '[]'::jsonb, 'updatedAt', taken), now(), 'cron:quarter-close')
  on conflict (collection, doc_id) do update set data = excluded.data, updated_at = now(), updated_by = excluded.updated_by;

  return 'saved ' || qid || ' (' || n_linear || ' projects); sprint status cleared';
end;
$$;

revoke all on function public.roadmap_quarter_close(timestamptz, boolean) from public, anon, authenticated;

-- 06:30 UTC on the 1st and the 11th of Jan/Apr/Jul/Oct. The function does nothing unless the day before was a quarter's last day.
select cron.schedule('roadmap-quarter-close', '30 6 1,11 1,4,7,10 *',
  $$select public.roadmap_quarter_close()$$);

-- What it would do on the two dates that matter (writes nothing):
select public.roadmap_quarter_close('2027-01-01 06:30+00', true) as on_1_january,
       public.roadmap_quarter_close('2027-01-11 06:30+00', true) as on_11_january;
