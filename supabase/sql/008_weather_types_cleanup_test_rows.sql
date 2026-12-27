-- 008_weather_types_cleanup_test_rows.sql
-- Deletes ONLY the 4 synthetic test rows created during Phase 6 deployed submit-report verification:
--   - 20ac66df-f985-4046-a9c2-09ec51bb4619 (valid v1 report, Jagannath Temple)
--   - 98ae2569-9882-4677-8269-6f59b66c7d89 (valid v2 report, Swargadwar Market, event_id=puri-new-year-2027)
--   - 267fc844-1ae1-4e2c-91c4-d7d6ee480a27 (valid v3 report with rain_mm=4.2, temp_c=23.8, Swargadwar Market)
--   - f03b29af-113f-42ed-94ea-7b1195d26ecc (valid v3 Super Packed report, Jagannath Temple, event_id=puri-new-year-2027)
-- Run in Supabase SQL Editor. Does not affect any other rows.

BEGIN;

DELETE FROM public.crowd_reports
WHERE id IN (
  '20ac66df-f985-4046-a9c2-09ec51bb4619',
  '98ae2569-9882-4677-8269-6f59b66c7d89',
  '267fc844-1ae1-4e2c-91c4-d7d6ee480a27',
  'f03b29af-113f-42ed-94ea-7b1195d26ecc'
);

COMMIT;

-- Expected: DELETE 4 (or 0 if re-run).
