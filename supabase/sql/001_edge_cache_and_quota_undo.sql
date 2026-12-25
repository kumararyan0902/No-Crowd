-- Undo for 001_edge_cache_and_quota.sql (run in Supabase SQL Editor).
-- Drops ONLY the new function and 3 new tables; existing tables and RLS are untouched.

BEGIN;

DROP FUNCTION IF EXISTS public.consume_api_quota(text, integer, integer);
DROP TABLE IF EXISTS public.api_quota_usage;
DROP TABLE IF EXISTS public.api_cooldowns;
DROP TABLE IF EXISTS public.calendarific_raw_cache;

COMMIT;
