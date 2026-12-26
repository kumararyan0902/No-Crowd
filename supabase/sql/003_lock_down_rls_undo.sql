-- 003_lock_down_rls_undo.sql
-- Exact rollback of 003_lock_down_rls.sql, populated verbatim from Step 0 snapshot
-- captured at 2026-12-26T07:25:10.522515+00:00 (PostgreSQL 17.12).
--
-- Snapshot state restored:
--   - rls_enabled = true, rls_forced = false on all 4 tables (unchanged)
--   - Grants restored for anon, authenticated, service_role:
--       SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
--     (postgres owner grants were never modified; PUBLIC had no grants)
--   - Exact 4 permissive FOR ALL TO public policies recreated verbatim
--   - Zero sequences, zero column ACLs, zero triggers to restore
--
-- WARNING: Running this file re-exposes holidays, live_alerts, districts, and hotspots
--          to public read/write/delete/truncate using the publishable key. Use only for
--          emergency rollback.

BEGIN;

-- 1. Remove policies created by 003_lock_down_rls.sql.
DROP POLICY IF EXISTS districts_public_read ON public.districts;
DROP POLICY IF EXISTS hotspots_public_read  ON public.hotspots;

-- 2. Reset grants to clean slate before restoring exact snapshot ACLs.
REVOKE ALL ON TABLE public.districts   FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.hotspots    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.holidays    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.live_alerts FROM PUBLIC, anon, authenticated, service_role;

-- 3. Keep RLS enabled (matches snapshot: rls_enabled = true on all 4 tables).
ALTER TABLE public.districts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotspots    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.live_alerts ENABLE ROW LEVEL SECURITY;

-- 4. Restore exact PG17 table grants from Step 0 raw_table_acl (is_grantable = false).
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLE public.districts TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLE public.hotspots TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLE public.holidays TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN
  ON TABLE public.live_alerts TO anon, authenticated, service_role;

-- 5. Recreate exact 4 pre-003 policies from Step 0 snapshot.
CREATE POLICY "Public cache access districts"
  ON public.districts
  AS PERMISSIVE
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Public cache access hotspots"
  ON public.hotspots
  AS PERMISSIVE
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Public cache access holidays"
  ON public.holidays
  AS PERMISSIVE
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Public cache access live_alerts"
  ON public.live_alerts
  AS PERMISSIVE
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

COMMIT;
