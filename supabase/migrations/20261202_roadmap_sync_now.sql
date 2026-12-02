-- =============================================================================
-- Roadmap: "Sync now"
--
-- Lets a roadmap editor run the Linear sync from the page instead of waiting for the daily cron.
-- The browser cannot hold the sync secret, so the page calls this function, which checks the caller has
-- edit access to the roadmap and then triggers the same edge function the cron uses (roadmap_call reads the
-- secret from Vault). The call is asynchronous: this returns at once and the page polls for the new sync.
--
-- A 90 second cooldown stops repeated clicks from starting overlapping syncs. The request time is kept in
-- roadmap_docs (sync / requested), which the sync itself never writes and the page ignores.
--
-- Safe to re-run. The page copes with this function not existing yet (it says the daily sync still runs).
-- =============================================================================

create or replace function public.roadmap_sync_now()
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, vault
as $$
declare
  v_last timestamptz;
  v_wait integer;
begin
  if not public.has_page_access('roadmap', true) then
    raise exception 'You need edit access to the roadmap to sync it' using errcode = '42501';
  end if;

  select nullif(data ->> 'requestedAt', '')::timestamptz into v_last
  from public.roadmap_docs where collection = 'sync' and doc_id = 'requested';

  if v_last is not null and now() - v_last < interval '90 seconds' then
    v_wait := ceil(extract(epoch from (interval '90 seconds' - (now() - v_last))))::integer;
    return jsonb_build_object('ok', false, 'reason', 'cooldown', 'retryInSeconds', v_wait);
  end if;

  insert into public.roadmap_docs (collection, doc_id, data, updated_at, updated_by)
  values ('sync', 'requested', jsonb_build_object('requestedAt', now(), 'by', auth.jwt() ->> 'email'), now(), 'rpc:sync-now')
  on conflict (collection, doc_id) do update
    set data = excluded.data, updated_at = excluded.updated_at, updated_by = excluded.updated_by;

  perform public.roadmap_call('roadmap-linear-sync', '{"force": true}'::jsonb);
  return jsonb_build_object('ok', true, 'requestedAt', now());
end;
$$;

revoke all on function public.roadmap_sync_now() from public, anon;
grant execute on function public.roadmap_sync_now() to authenticated;
