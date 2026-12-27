-- 005_hubs_cleanup_test_rows.sql
-- Deletes ONLY the single synthetic test row created during Phase 3 live hub verification (KIIT Square).
-- Run in Supabase SQL Editor. Does not affect any other rows.

BEGIN;

DELETE FROM public.crowd_reports
WHERE id = '55f65141-60f6-4ab8-8745-55f0690e73cc';

COMMIT;

-- Expected: DELETE 1 (or 0 if re-run).
