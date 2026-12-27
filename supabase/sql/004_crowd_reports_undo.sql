-- Undo for 004_crowd_reports.sql (run in Supabase SQL Editor).
-- Drops ONLY insert_crowd_report and crowd_reports (along with its indexes).

BEGIN;

DROP FUNCTION IF EXISTS public.insert_crowd_report(
  uuid, text, smallint, numeric, text, text, numeric, numeric, text, text, text
);

DROP TABLE IF EXISTS public.crowd_reports;

COMMIT;
