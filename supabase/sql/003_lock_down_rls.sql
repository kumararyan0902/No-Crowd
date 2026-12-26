-- 003_lock_down_rls.sql
-- Apply in Supabase SQL Editor ONLY AFTER:
--   1. Step 0 JSON snapshot saved (2026-12-26T07:25:10Z)
--   2. 002_seed_india_districts.sql applied (twice to confirm idempotency)
--   3. Live 782-row search, near-duplicate review, and live-alerts verified
--
-- Does NOT touch 001_edge_cache_and_quota.sql objects.
-- Verified from Step 0 snapshot (PostgreSQL 17.12):
--   - All 4 tables already have rls_enabled = true, rls_forced = false
--   - All 4 PKs are uuid (gen_random_uuid()); zero sequences, zero column ACLs
--   - Zero triggers, zero views, zero functions referencing these 4 tables
--   - All 4 tables currently have permissive FOR ALL TO public policies + full PG17 grants
--     (including DELETE, TRUNCATE, and MAINTAIN) for anon, authenticated, and service_role
--
-- Target state (Option 3 + least-privilege service_role grants):
--   districts   : public SELECT (anon, authenticated); service_role SELECT
--   hotspots    : public SELECT (anon, authenticated); service_role SELECT
--   holidays    : Edge Functions only (service_role SELECT, INSERT)
--   live_alerts : Edge Functions only (service_role SELECT, INSERT, UPDATE)

BEGIN;

-- 1. Keep RLS enabled on all 4 tables (service_role has BYPASSRLS; owner postgres untouched).
ALTER TABLE public.districts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotspots    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_alerts ENABLE ROW LEVEL SECURITY;

-- 2. Drop the 4 pre-existing wide-open policies found in the Step 0 snapshot.
DROP POLICY IF EXISTS "Public cache access districts"   ON public.districts;
DROP POLICY IF EXISTS "Public cache access hotspots"    ON public.hotspots;
DROP POLICY IF EXISTS "Public cache access holidays"    ON public.holidays;
DROP POLICY IF EXISTS "Public cache access live_alerts" ON public.live_alerts;

-- 3. Revoke all table privileges (incl. PG17 MAINTAIN and TRUNCATE) so grants below are exact.
REVOKE ALL ON TABLE public.districts   FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.hotspots    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.holidays    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.live_alerts FROM PUBLIC, anon, authenticated, service_role;

-- 4. Grant exact least-privilege table access.
--    Note: PostgreSQL UPSERT (live_alerts) requires SELECT, INSERT, and UPDATE.
GRANT SELECT                 ON TABLE public.districts   TO anon, authenticated, service_role;
GRANT SELECT                 ON TABLE public.hotspots    TO anon, authenticated, service_role;
GRANT SELECT, INSERT         ON TABLE public.holidays    TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.live_alerts TO service_role;

-- 5. Create read-only RLS policies on districts and hotspots.
--    holidays and live_alerts intentionally have zero anon/authenticated policies (default deny).
CREATE POLICY districts_public_read
  ON public.districts
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY hotspots_public_read
  ON public.hotspots
  FOR SELECT
  TO anon, authenticated
  USING (true);

COMMIT;
