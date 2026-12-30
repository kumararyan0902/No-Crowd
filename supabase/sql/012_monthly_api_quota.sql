-- Apply in Supabase SQL Editor (no db push).
-- Adds atomic daily + UTC calendar-month quota enforcement reusing public.api_quota_usage
-- (does NOT alter existing tables or break consume_api_quota used by holidays/live-alerts),
-- plus atomic per-hashed-IP per-minute rate limiting for traffic-tiles.

BEGIN;

-- 1. Per-hashed-IP per-minute rate limit buckets for traffic-tiles (server-only)
CREATE TABLE IF NOT EXISTS public.traffic_tile_rate_limits (
  ip_hash text NOT NULL CHECK (char_length(ip_hash) = 64),
  window_minute timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  PRIMARY KEY (ip_hash, window_minute)
);

-- Lock down table: RLS enabled, zero anon/authenticated policies, service_role only
ALTER TABLE public.traffic_tile_rate_limits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.traffic_tile_rate_limits FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.traffic_tile_rate_limits TO service_role;

-- 2. Atomic daily + calendar-month (UTC) quota consumer reusing public.api_quota_usage
CREATE OR REPLACE FUNCTION public.consume_api_quota_with_monthly(
  p_provider text,
  p_daily_limit integer,
  p_monthly_limit integer,
  p_cost integer DEFAULT 1
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_provider text := btrim(COALESCE(p_provider, ''));
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_month_start date := date_trunc('month', (now() AT TIME ZONE 'utc'))::date;
  v_next_month_start date := (date_trunc('month', (now() AT TIME ZONE 'utc')) + interval '1 month')::date;
  v_daily_used integer := 0;
  v_monthly_used integer := 0;
BEGIN
  IF length(v_provider) = 0 THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_provider', 'daily_used', 0, 'monthly_used', 0);
  END IF;

  IF p_daily_limit IS NULL OR p_daily_limit <= 0
     OR p_monthly_limit IS NULL OR p_monthly_limit <= 0
     OR p_cost IS NULL OR p_cost <= 0 THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'invalid_limit', 'daily_used', 0, 'monthly_used', 0);
  END IF;

  -- Serialize concurrent quota checks for the same provider so daily & monthly caps hold strictly
  PERFORM pg_advisory_xact_lock(hashtextextended('api_quota:' || v_provider, 0));

  SELECT COALESCE(used_count, 0)
    INTO v_daily_used
    FROM public.api_quota_usage
   WHERE provider = v_provider
     AND usage_date = v_today;
  v_daily_used := COALESCE(v_daily_used, 0);

  SELECT COALESCE(SUM(used_count), 0)::integer
    INTO v_monthly_used
    FROM public.api_quota_usage
   WHERE provider = v_provider
     AND usage_date >= v_month_start
     AND usage_date < v_next_month_start;
  v_monthly_used := COALESCE(v_monthly_used, 0);

  IF v_daily_used + p_cost > p_daily_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'daily_limit_reached',
      'daily_used', v_daily_used,
      'monthly_used', v_monthly_used,
      'usage_date', v_today,
      'usage_month', v_month_start
    );
  END IF;

  IF v_monthly_used + p_cost > p_monthly_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_limit_reached',
      'daily_used', v_daily_used,
      'monthly_used', v_monthly_used,
      'usage_date', v_today,
      'usage_month', v_month_start
    );
  END IF;

  INSERT INTO public.api_quota_usage (provider, usage_date, used_count, updated_at)
  VALUES (v_provider, v_today, p_cost, now())
  ON CONFLICT (provider, usage_date) DO UPDATE
    SET used_count = public.api_quota_usage.used_count + EXCLUDED.used_count,
        updated_at = now();

  RETURN jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'daily_used', v_daily_used + p_cost,
    'monthly_used', v_monthly_used + p_cost,
    'usage_date', v_today,
    'usage_month', v_month_start
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_quota_with_monthly(text, integer, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_api_quota_with_monthly(text, integer, integer, integer)
  TO service_role;

-- 3. Atomic per-hashed-IP per-minute rate limit check (server-only)
CREATE OR REPLACE FUNCTION public.consume_traffic_ip_rate_limit(
  p_ip_hash text,
  p_max_per_minute integer DEFAULT 120
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_window timestamptz := date_trunc('minute', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc';
  v_count integer;
BEGIN
  IF p_ip_hash IS NULL OR char_length(p_ip_hash) <> 64 OR p_max_per_minute IS NULL OR p_max_per_minute <= 0 THEN
    RETURN false;
  END IF;

  INSERT INTO public.traffic_tile_rate_limits (ip_hash, window_minute, request_count)
  VALUES (p_ip_hash, v_window, 1)
  ON CONFLICT (ip_hash, window_minute) DO UPDATE
    SET request_count = public.traffic_tile_rate_limits.request_count + 1
    WHERE public.traffic_tile_rate_limits.request_count + 1 <= p_max_per_minute
  RETURNING request_count INTO v_count;

  -- Opportunistic cleanup of old 1-minute buckets (~2% of calls) so the table stays small
  IF random() < 0.02 THEN
    DELETE FROM public.traffic_tile_rate_limits
     WHERE window_minute < now() - interval '10 minutes';
  END IF;

  RETURN v_count IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_traffic_ip_rate_limit(text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_traffic_ip_rate_limit(text, integer)
  TO service_role;

COMMIT;

-- After applying, run these checks in SQL Editor:
-- 1. Expect false, false, false, true for both functions:
-- SELECT
--   has_function_privilege('public',        'public.consume_api_quota_with_monthly(text, integer, integer, integer)', 'EXECUTE') AS m_public,
--   has_function_privilege('anon',          'public.consume_api_quota_with_monthly(text, integer, integer, integer)', 'EXECUTE') AS m_anon,
--   has_function_privilege('authenticated', 'public.consume_api_quota_with_monthly(text, integer, integer, integer)', 'EXECUTE') AS m_auth,
--   has_function_privilege('service_role',  'public.consume_api_quota_with_monthly(text, integer, integer, integer)', 'EXECUTE') AS m_service,
--   has_function_privilege('public',        'public.consume_traffic_ip_rate_limit(text, integer)', 'EXECUTE') AS r_public,
--   has_function_privilege('anon',          'public.consume_traffic_ip_rate_limit(text, integer)', 'EXECUTE') AS r_anon,
--   has_function_privilege('authenticated', 'public.consume_traffic_ip_rate_limit(text, integer)', 'EXECUTE') AS r_auth,
--   has_function_privilege('service_role',  'public.consume_traffic_ip_rate_limit(text, integer)', 'EXECUTE') AS r_service;
--
-- 2. Inspect TomTom daily and UTC monthly usage counts:
-- SELECT
--   COALESCE(SUM(CASE WHEN usage_date = (now() AT TIME ZONE 'utc')::date THEN used_count ELSE 0 END), 0) AS daily_used,
--   COALESCE(SUM(used_count), 0) AS monthly_used
-- FROM public.api_quota_usage
-- WHERE provider = 'tomtom_traffic'
--   AND usage_date >= date_trunc('month', now() AT TIME ZONE 'utc')::date
--   AND usage_date < (date_trunc('month', now() AT TIME ZONE 'utc') + interval '1 month')::date;
