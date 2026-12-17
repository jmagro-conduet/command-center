-- =============================================================================
-- Collateral page (links out to the Deck Library, a Claude artifact)
--
-- Additive and safe to re-run. The page holds no data, so there is no table and no row-level
-- security: this only decides who can open it. It is OFF by default, like Sales Funnel: only
-- SuperAdmin has it. Grant it to other profiles, or to individual people, in Users and access.
-- Until this runs, nobody sees the tab, because the database profiles override the app defaults.
-- =============================================================================
insert into public.access_profile_pages (profile_key, page_key, level) values ('superadmin', 'collateral', 'view')
on conflict (profile_key, page_key) do nothing;
