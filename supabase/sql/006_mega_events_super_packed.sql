-- 006_mega_events_super_packed.sql
-- Apply in Supabase SQL Editor (do NOT run automatically from the repo).
-- Phase 5: allows predicted_level = 'Super Packed' in public.crowd_reports and
-- public.insert_crowd_report (rules_version v1 and v2). Reported levels stay 0, 1, 2
-- (Super Packed counts as Busy / 2 in reports and accuracy checks).

BEGIN;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'crowd_reports'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%predicted_level%'
  LOOP
    EXECUTE format('ALTER TABLE public.crowd_reports DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.crowd_reports
  ADD CONSTRAINT crowd_reports_predicted_level_check
  CHECK (predicted_level IN ('Calm', 'Moderate', 'Busy', 'Super Packed'));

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
     OR p_predicted_level IS NULL OR p_predicted_level NOT IN ('Calm', 'Moderate', 'Busy', 'Super Packed')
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

-- After applying, verify constraint & grants:
-- SELECT pg_get_constraintdef(oid)
-- FROM pg_constraint
-- WHERE conrelid = 'public.crowd_reports'::regclass AND contype = 'c';
-- Expected predicted_level CHECK includes 'Super Packed'.
