-- 011_suggestions.sql
-- Apply in Supabase SQL Editor (do NOT run automatically from the repo).
-- Creates server-only suggestions table and atomic IP-rate-limited insert/dedup RPC.
-- Does NOT modify existing tables, policies, or 001-010 migrations.

BEGIN;

CREATE TABLE IF NOT EXISTS public.suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id uuid NOT NULL REFERENCES public.districts(id),
  type text NOT NULL CHECK (type IN ('missing_place', 'wrong_info', 'sudden_event')),
  place_ref text CHECK (place_ref IS NULL OR (length(btrim(place_ref)) > 0 AND length(place_ref) <= 200)),
  title text NOT NULL CHECK (length(btrim(title)) >= 3 AND length(title) <= 200),
  category text CHECK (
    category IS NULL OR category IN (
      'Sights', 'Markets', 'Travel',
      'Name', 'Location', 'Category', 'Hours', 'Closed', 'Other'
    )
  ),
  lat double precision NOT NULL CHECK (lat >= -90 AND lat <= 90),
  lng double precision NOT NULL CHECK (lng >= -180 AND lng <= 180),
  details text CHECK (details IS NULL OR length(details) <= 500),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  duplicate_count integer NOT NULL DEFAULT 1 CHECK (duplicate_count >= 1),
  ip_hash text NOT NULL CHECK (length(ip_hash) = 64),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);

-- Indexes supporting per-IP rate limits (5/hr, 20/day) and 7-day duplicate checks.
CREATE INDEX IF NOT EXISTS suggestions_ip_created_idx
  ON public.suggestions (ip_hash, created_at DESC);

CREATE INDEX IF NOT EXISTS suggestions_dedup_idx
  ON public.suggestions (district_id, type, status, created_at DESC);

-- Server-only lock-down: RLS enabled, zero policies for anon or authenticated.
-- Only the submit-suggestion Edge Function (service_role) writes. Owner reviews in Table Editor.
ALTER TABLE public.suggestions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.suggestions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.suggestions TO service_role;

-- Atomic rate-limited insert with 7-day pending duplicate merging (service_role ONLY).
CREATE OR REPLACE FUNCTION public.insert_suggestion(
  p_district_id uuid,
  p_type text,
  p_place_ref text,
  p_title text,
  p_category text,
  p_lat double precision,
  p_lng double precision,
  p_details text,
  p_ip_hash text,
  p_expires_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now timestamptz := now();
  v_hourly_count integer;
  v_daily_count integer;
  v_clean_place_ref text := NULLIF(btrim(COALESCE(p_place_ref, '')), '');
  v_clean_title text := btrim(COALESCE(p_title, ''));
  v_norm_title text := regexp_replace(lower(v_clean_title), '\s+', ' ', 'g');
  v_clean_category text := NULLIF(btrim(COALESCE(p_category, '')), '');
  v_clean_details text := NULLIF(btrim(COALESCE(p_details, '')), '');
  v_existing_id uuid;
  v_inserted_id uuid;
BEGIN
  IF p_district_id IS NULL
     OR p_type IS NULL OR p_type NOT IN ('missing_place', 'wrong_info', 'sudden_event')
     OR length(v_clean_title) < 3 OR length(v_clean_title) > 200
     OR p_lat IS NULL OR p_lat < -90 OR p_lat > 90
     OR p_lng IS NULL OR p_lng < -180 OR p_lng > 180
     OR p_ip_hash IS NULL OR length(p_ip_hash) <> 64
     OR (v_clean_details IS NOT NULL AND length(v_clean_details) > 500) THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  -- Serialize concurrent submissions from the same hashed IP.
  PERFORM pg_advisory_xact_lock(hashtextextended('suggestion:' || p_ip_hash, 0));

  -- Rate limit 1: 5 suggestions per hashed IP per hour.
  SELECT count(*)
  INTO v_hourly_count
  FROM public.suggestions
  WHERE ip_hash = p_ip_hash
    AND created_at > v_now - interval '1 hour';

  IF v_hourly_count >= 5 THEN
    RETURN jsonb_build_object('status', 'rate_limited_hourly');
  END IF;

  -- Rate limit 2: 20 suggestions per hashed IP per 24 hours.
  SELECT count(*)
  INTO v_daily_count
  FROM public.suggestions
  WHERE ip_hash = p_ip_hash
    AND created_at > v_now - interval '24 hours';

  IF v_daily_count >= 20 THEN
    RETURN jsonb_build_object('status', 'rate_limited_daily');
  END IF;

  -- Duplicate check: same district, type, pending status, within 7 days,
  -- and matching normalized title or place_ref.
  SELECT id
  INTO v_existing_id
  FROM public.suggestions
  WHERE district_id = p_district_id
    AND type = p_type
    AND status = 'pending'
    AND created_at > v_now - interval '7 days'
    AND (
      (v_clean_place_ref IS NOT NULL AND lower(btrim(COALESCE(place_ref, ''))) = lower(v_clean_place_ref))
      OR regexp_replace(lower(btrim(title)), '\s+', ' ', 'g') = v_norm_title
    )
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.suggestions
    SET duplicate_count = duplicate_count + 1
    WHERE id = v_existing_id;
    RETURN jsonb_build_object('status', 'saved', 'id', v_existing_id, 'duplicate', true);
  END IF;

  INSERT INTO public.suggestions (
    district_id,
    type,
    place_ref,
    title,
    category,
    lat,
    lng,
    details,
    status,
    duplicate_count,
    ip_hash,
    expires_at
  )
  VALUES (
    p_district_id,
    p_type,
    v_clean_place_ref,
    v_clean_title,
    v_clean_category,
    p_lat,
    p_lng,
    v_clean_details,
    'pending',
    1,
    p_ip_hash,
    CASE WHEN p_type = 'sudden_event' THEN p_expires_at ELSE NULL END
  )
  RETURNING id INTO v_inserted_id;

  RETURN jsonb_build_object('status', 'saved', 'id', v_inserted_id, 'duplicate', false);
END;
$$;

REVOKE ALL ON FUNCTION public.insert_suggestion(
  uuid, text, text, text, text, double precision, double precision, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.insert_suggestion(
  uuid, text, text, text, text, double precision, double precision, text, text, timestamptz
) TO service_role;

COMMIT;

-- After applying, run these checks in SQL Editor:
-- 1) Expect rls_enabled = true and zero policies:
-- SELECT relrowsecurity AS rls_enabled
-- FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public' AND c.relname = 'suggestions';
-- SELECT * FROM pg_policies WHERE schemaname = 'public' AND tablename = 'suggestions';
--
-- 2) Expect false, false, false, true:
-- SELECT
--   has_function_privilege(
--     'public',
--     'public.insert_suggestion(uuid, text, text, text, text, double precision, double precision, text, text, timestamptz)',
--     'EXECUTE'
--   ) AS public_exec,
--   has_function_privilege(
--     'anon',
--     'public.insert_suggestion(uuid, text, text, text, text, double precision, double precision, text, text, timestamptz)',
--     'EXECUTE'
--   ) AS anon_exec,
--   has_function_privilege(
--     'authenticated',
--     'public.insert_suggestion(uuid, text, text, text, text, double precision, double precision, text, text, timestamptz)',
--     'EXECUTE'
--   ) AS auth_exec,
--   has_function_privilege(
--     'service_role',
--     'public.insert_suggestion(uuid, text, text, text, text, double precision, double precision, text, text, timestamptz)',
--     'EXECUTE'
--   ) AS service_role_exec;
