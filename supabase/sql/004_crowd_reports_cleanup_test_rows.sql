-- 004_crowd_reports_cleanup_test_rows.sql
-- Deletes ONLY the 2 synthetic test rows created during Phase 2 live acceptance testing.
-- Run in Supabase SQL Editor. Does not affect any other rows.

BEGIN;

DELETE FROM public.crowd_reports
WHERE id IN (
  '16a68633-0c6b-45f6-bc3f-a541594cba33',
  'be1b0358-69f7-4c75-ab79-c36441e5b664'
);

COMMIT;

-- Expected: DELETE 2 (or 0 if re-run).
