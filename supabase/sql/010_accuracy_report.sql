-- 010_accuracy_report.sql
-- Read-only accuracy report for the owner (run in Supabase SQL Editor).
-- No public screen and no database writes.
--
-- Approved mapping (Phase 8):
--   Calm         -> 0 (Calm)
--   Moderate     -> 1 (Moderate)
--   Busy         -> 2 (Busy)
--   Super Packed -> 2 (Busy)
--
-- Exact match:    predicted_rank = reported_level
-- Two-level miss: ABS(predicted_rank - reported_level) = 2
--                 (Calm against Busy/Super Packed in either direction)

-- 1) Accuracy grouped by rules_version and district
WITH mapped AS (
  SELECT
    r.rules_version,
    r.district_id,
    d.state_name,
    d.district_name,
    r.reported_level,
    r.predicted_level,
    CASE r.predicted_level
      WHEN 'Calm' THEN 0
      WHEN 'Moderate' THEN 1
      WHEN 'Busy' THEN 2
      WHEN 'Super Packed' THEN 2
      ELSE NULL
    END AS predicted_rank
  FROM public.crowd_reports r
  LEFT JOIN public.districts d ON d.id = r.district_id
),
valid AS (
  SELECT *
  FROM mapped
  WHERE predicted_rank IS NOT NULL
    AND reported_level IN (0, 1, 2)
)
SELECT
  rules_version,
  state_name,
  district_name,
  district_id,
  COUNT(*) AS report_count,
  COUNT(*) FILTER (WHERE predicted_rank = reported_level) AS exact_matches,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE predicted_rank = reported_level)
    / NULLIF(COUNT(*), 0),
    2
  ) AS exact_match_pct,
  COUNT(*) FILTER (WHERE ABS(predicted_rank - reported_level) = 2) AS two_level_misses,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE ABS(predicted_rank - reported_level) = 2)
    / NULLIF(COUNT(*), 0),
    2
  ) AS two_level_miss_pct,
  COUNT(*) FILTER (WHERE ABS(predicted_rank - reported_level) = 1) AS one_level_misses,
  COUNT(*) FILTER (WHERE predicted_level = 'Super Packed') AS super_packed_count
FROM valid
GROUP BY rules_version, state_name, district_name, district_id
ORDER BY rules_version ASC, state_name ASC, district_name ASC;

-- 2) Overall summary grouped by rules_version
WITH mapped AS (
  SELECT
    r.rules_version,
    r.reported_level,
    r.predicted_level,
    CASE r.predicted_level
      WHEN 'Calm' THEN 0
      WHEN 'Moderate' THEN 1
      WHEN 'Busy' THEN 2
      WHEN 'Super Packed' THEN 2
      ELSE NULL
    END AS predicted_rank
  FROM public.crowd_reports r
),
valid AS (
  SELECT *
  FROM mapped
  WHERE predicted_rank IS NOT NULL
    AND reported_level IN (0, 1, 2)
)
SELECT
  rules_version,
  COUNT(*) AS report_count,
  COUNT(*) FILTER (WHERE predicted_rank = reported_level) AS exact_matches,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE predicted_rank = reported_level)
    / NULLIF(COUNT(*), 0),
    2
  ) AS exact_match_pct,
  COUNT(*) FILTER (WHERE ABS(predicted_rank - reported_level) = 2) AS two_level_misses,
  ROUND(
    100.0 * COUNT(*) FILTER (WHERE ABS(predicted_rank - reported_level) = 2)
    / NULLIF(COUNT(*), 0),
    2
  ) AS two_level_miss_pct,
  COUNT(*) FILTER (WHERE ABS(predicted_rank - reported_level) = 1) AS one_level_misses,
  COUNT(*) FILTER (WHERE predicted_level = 'Super Packed') AS super_packed_count
FROM valid
GROUP BY rules_version
ORDER BY rules_version ASC;

-- 3) Data hygiene check (expect 0 rows)
SELECT
  id,
  rules_version,
  predicted_level,
  reported_level
FROM public.crowd_reports
WHERE predicted_level NOT IN ('Calm', 'Moderate', 'Busy', 'Super Packed')
   OR reported_level NOT IN (0, 1, 2);
