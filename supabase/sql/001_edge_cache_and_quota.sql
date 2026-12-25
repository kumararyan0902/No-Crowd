-- Apply in Supabase SQL Editor (no db push).
-- Touches ONLY new objects; existing tables (districts, hotspots, holidays, live_alerts)
-- and their RLS policies are intentionally unchanged in this migration.

BEGIN;

-- 1. Raw Calendarific annual cache (1 row per country/year; server-only)
CREATE TABLE IF NOT EXISTS public.calendarific_raw_cache (
  country text NOT NULL,
  year integer NOT NULL CHECK (year BETWEEN 2026 AND 2028),
  payload jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (country, year)
);

-- 2. Simple failure cooldowns (no single-flight leases in v1; server-only)
CREATE TABLE IF NOT EXISTS public.api_cooldowns (
  cache_key text PRIMARY KEY,
  retry_after timestamptz NOT NULL,
  last_status integer,
  last_source text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. UTC daily upstream quota counters (server-only)
CREATE TABLE IF NOT EXISTS public.api_quota_usage (
  provider text NOT NULL,
  usage_date date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, usage_date)
);

-- Lock down all 3 new tables (RLS enabled, zero anon/authenticated policies)
ALTER TABLE public.calendarific_raw_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_cooldowns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_quota_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.calendarific_raw_cache FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.api_cooldowns FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.api_quota_usage FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.calendarific_raw_cache TO service_role;
GRANT ALL ON TABLE public.api_cooldowns TO service_role;
GRANT ALL ON TABLE public.api_quota_usage TO service_role;

-- 4. Atomic daily quota consumer (service_role ONLY)
CREATE OR REPLACE FUNCTION public.consume_api_quota(
  p_provider text,
  p_daily_limit integer,
  p_cost integer DEFAULT 1
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_new_count integer;
BEGIN
  IF p_provider IS NULL OR length(btrim(p_provider)) = 0 THEN
    RETURN false;
  END IF;
  IF p_daily_limit IS NULL OR p_daily_limit <= 0 OR p_cost IS NULL OR p_cost <= 0 THEN
    RETURN false;
  END IF;
  IF p_cost > p_daily_limit THEN
    RETURN false;
  END IF;

  INSERT INTO public.api_quota_usage (provider, usage_date, used_count, updated_at)
  VALUES (btrim(p_provider), v_today, p_cost, now())
  ON CONFLICT (provider, usage_date) DO UPDATE
    SET used_count = public.api_quota_usage.used_count + EXCLUDED.used_count,
        updated_at = now()
    WHERE public.api_quota_usage.used_count + EXCLUDED.used_count <= p_daily_limit
  RETURNING used_count INTO v_new_count;

  RETURN FOUND;
END;
$$;

-- Postgres grants EXECUTE to PUBLIC by default on new functions; revoke explicitly.
REVOKE ALL ON FUNCTION public.consume_api_quota(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_quota(text, integer, integer) TO service_role;

COMMIT;

-- After applying, run this check in SQL Editor (expect false, false, false, true):
-- SELECT
--   has_function_privilege('public',        'public.consume_api_quota(text, integer, integer)', 'EXECUTE') AS public_exec,
--   has_function_privilege('anon',          'public.consume_api_quota(text, integer, integer)', 'EXECUTE') AS anon_exec,
--   has_function_privilege('authenticated', 'public.consume_api_quota(text, integer, integer)', 'EXECUTE') AS auth_exec,
--   has_function_privilege('service_role',  'public.consume_api_quota(text, integer, integer)', 'EXECUTE') AS service_role_exec;
