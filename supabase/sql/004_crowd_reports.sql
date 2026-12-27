-- 004_crowd_reports.sql
-- Apply in Supabase SQL Editor (do NOT run automatically from the repo).
-- Creates server-only crowd_reports table and atomic rate-limited insert RPC.
-- Does NOT modify existing tables, policies, or 001-003 migrations.

BEGIN;

CREATE TABLE IF NOT EXISTS public.crowd_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  district_id uuid NOT NULL REFERENCES public.districts(id),
  place_key text NOT NULL CHECK (length(btrim(place_key)) > 0 AND length(place_key) <= 200),
  reported_level smallint NOT NULL CHECK (reported_level IN (0, 1, 2)),
  predicted_score numeric NOT NULL CHECK (predicted_score >= 0 AND predicted_score <= 100),
  predicted_level text NOT NULL CHECK (predicted_level IN ('Calm', 'Moderate', 'Busy')),
  rules_version text NOT NULL DEFAULT 'v1' CHECK (length(btrim(rules_version)) > 0 AND length(rules_version) <= 32),
  rain_mm numeric,
  temp_c numeric,
  holiday_name text CHECK (holiday_name IS NULL OR length(holiday_name) <= 200),
  event_id text CHECK (event_id IS NULL OR length(event_id) <= 100),
  device_hash text NOT NULL CHECK (length(device_hash) = 64)
);

-- Indexes supporting per-device rate limits and Phase 8 accuracy reporting.
CREATE INDEX IF NOT EXISTS crowd_reports_device_place_created_idx
  ON public.crowd_reports (device_hash, place_key, created_at DESC);

CREATE INDEX IF NOT EXISTS crowd_reports_device_created_idx
  ON public.crowd_reports (device_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS crowd_reports_rules_district_idx
  ON public.crowd_reports (rules_version, district_id);

-- Server-only lock-down: RLS enabled, zero anon/authenticated policies, exact grants.
ALTER TABLE public.crowd_reports ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.crowd_reports FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.crowd_reports TO service_role;

-- Atomic rate-limited insert (service_role ONLY).
-- Acquires a per-device transaction advisory lock so concurrent requests from the same
-- device serialize cleanly under READ COMMITTED and cannot pass the limit checks twice.
CREATE OR REPLACE FUNCTION public.insert_crowd_report(
  p_district_id uuid,
  p_place_key text,
  p_reported_level smallint,
  p_predicted_score numeric,
  p_predicted_level text,
  p_rules_version text,
  p_rain_mm numeric,
  p_temp_c numeric,
  p_holiday_name text,
  p_event_id text,
  p_device_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_recent_count integer;
  v_inserted_id uuid;
BEGIN
  IF p_district_id IS NULL
     OR p_place_key IS NULL OR length(btrim(p_place_key)) = 0
     OR p_reported_level IS NULL OR p_reported_level NOT IN (0, 1, 2)
     OR p_predicted_score IS NULL OR p_predicted_score < 0 OR p_predicted_score > 100
     OR p_predicted_level IS NULL OR p_predicted_level NOT IN ('Calm', 'Moderate', 'Busy')
     OR p_rules_version IS NULL OR length(btrim(p_rules_version)) = 0
     OR p_device_hash IS NULL OR length(p_device_hash) <> 64 THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  -- Serialize concurrent reports for the same hashed device.
  PERFORM pg_advisory_xact_lock(hashtextextended('crowd_report:' || p_device_hash, 0));

  -- Limit 1: 1 report per device per place per 60 minutes.
  IF EXISTS (
    SELECT 1
    FROM public.crowd_reports
    WHERE device_hash = p_device_hash
      AND place_key = btrim(p_place_key)
      AND created_at > v_now - interval '60 minutes'
  ) THEN
    RETURN jsonb_build_object('status', 'rate_limited_place');
  END IF;

  -- Limit 2: 20 reports per device per 24 hours.
  SELECT count(*)
  INTO v_recent_count
  FROM public.crowd_reports
  WHERE device_hash = p_device_hash
    AND created_at > v_now - interval '24 hours';

  IF v_recent_count >= 20 THEN
    RETURN jsonb_build_object('status', 'rate_limited_daily');
  END IF;

  INSERT INTO public.crowd_reports (
    district_id,
    place_key,
    reported_level,
    predicted_score,
    predicted_level,
    rules_version,
    rain_mm,
    temp_c,
    holiday_name,
    event_id,
    device_hash
  )
  VALUES (
    p_district_id,
    btrim(p_place_key),
    p_reported_level,
    p_predicted_score,
    p_predicted_level,
    btrim(p_rules_version),
    p_rain_mm,
    p_temp_c,
    NULLIF(btrim(COALESCE(p_holiday_name, '')), ''),
    NULLIF(btrim(COALESCE(p_event_id, '')), ''),
    p_device_hash
  )
  RETURNING id INTO v_inserted_id;

  RETURN jsonb_build_object('status', 'saved', 'id', v_inserted_id);
END;
$$;

REVOKE ALL ON FUNCTION public.insert_crowd_report(
  uuid, text, smallint, numeric, text, text, numeric, numeric, text, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.insert_crowd_report(
  uuid, text, smallint, numeric, text, text, numeric, numeric, text, text, text
) TO service_role;

COMMIT;

-- After applying, run these checks in SQL Editor:
-- 1) Expect false, false, false, true:
-- SELECT
--   has_function_privilege(
--     'public',
--     'public.insert_crowd_report(uuid, text, smallint, numeric, text, text, numeric, numeric, text, text, text)',
--     'EXECUTE'
--   ) AS public_exec,
--   has_function_privilege(
--     'anon',
--     'public.insert_crowd_report(uuid, text, smallint, numeric, text, text, numeric, numeric, text, text, text)',
--     'EXECUTE'
--   ) AS anon_exec,
--   has_function_privilege(
--     'authenticated',
--     'public.insert_crowd_report(uuid, text, smallint, numeric, text, text, numeric, numeric, text, text, text)',
--     'EXECUTE'
--   ) AS auth_exec,
--   has_function_privilege(
--     'service_role',
--     'public.insert_crowd_report(uuid, text, smallint, numeric, text, text, numeric, numeric, text, text, text)',
--     'EXECUTE'
--   ) AS service_role_exec;
--
-- 2) Expect rls_enabled = true and zero policies:
-- SELECT relrowsecurity AS rls_enabled
-- FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public' AND c.relname = 'crowd_reports';
-- SELECT * FROM pg_policies WHERE schemaname = 'public' AND tablename = 'crowd_reports';
