-- 007_mega_events_cleanup_test_rows.sql
-- Deletes ONLY the 3 synthetic test rows created during Phase 5 deployed submit-report verification:
--   - d1412209-975a-4826-bb52-60f872daa5c7 (valid v1 report, Jagannath Temple)
--   - 2e3f9a8f-03ec-4f42-af54-2ff7de6482f2 (valid v2 report, Swargadwar Market, event_id=puri-new-year-2027)
--   - f7e766b9-c861-4570-b7bf-cc9be7961e68 (valid v2 Super Packed report, Jagannath Temple, event_id=puri-new-year-2027)
-- Run in Supabase SQL Editor. Does not affect any other rows.

BEGIN;

DELETE FROM public.crowd_reports
WHERE id IN (
  'd1412209-975a-4826-bb52-60f872daa5c7',
  '2e3f9a8f-03ec-4f42-af54-2ff7de6482f2',
  'f7e766b9-c861-4570-b7bf-cc9be7961e68'
);

COMMIT;

-- Expected: DELETE 3 (or 0 if re-run).
