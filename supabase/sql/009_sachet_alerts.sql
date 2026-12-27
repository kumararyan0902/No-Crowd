-- 009_sachet_alerts.sql
-- Apply in Supabase SQL Editor (do NOT run automatically from the repo).
-- Phase 7: server-only cache for official NDMA SACHET CAP alerts and 15-minute feed refresh state.

BEGIN;

CREATE TABLE IF NOT EXISTS public.sachet_alerts (
  identifier text PRIMARY KEY CHECK (length(btrim(identifier)) > 0 AND length(identifier) <= 200),
  sender text,
  state_name text,
  status text NOT NULL CHECK (length(btrim(status)) > 0 AND length(status) <= 40),
  msg_type text NOT NULL CHECK (length(btrim(msg_type)) > 0 AND length(msg_type) <= 40),
  references_raw text,
  event text,
  severity text,
  area_desc text,
  matched_district_ids uuid[] NOT NULL DEFAULT '{}',
  is_superseded boolean NOT NULL DEFAULT false,
  headline text,
  instruction text,
  sent_at timestamptz,
  expires_at timestamptz,
  source_url text NOT NULL CHECK (source_url LIKE 'https://sachet.ndma.gov.in/%'),
  etag text,
  polygon_etag text,
  fetched_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sachet_alerts_expires_idx
  ON public.sachet_alerts (expires_at DESC)
  WHERE is_superseded = false;

CREATE INDEX IF NOT EXISTS sachet_alerts_matched_districts_gin_idx
  ON public.sachet_alerts USING gin (matched_district_ids);

CREATE TABLE IF NOT EXISTS public.sachet_feed_state (
  feed_key text PRIMARY KEY CHECK (length(btrim(feed_key)) > 0 AND length(feed_key) <= 40),
  last_fetched_at timestamptz NOT NULL DEFAULT now(),
  last_status integer,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sachet_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sachet_feed_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.sachet_alerts FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.sachet_feed_state FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON TABLE public.sachet_alerts TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.sachet_feed_state TO service_role;

COMMIT;

-- Verify RLS enabled and zero policies:
-- SELECT c.relname, c.relrowsecurity
-- FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
-- WHERE n.nspname = 'public' AND c.relname IN ('sachet_alerts', 'sachet_feed_state');
-- SELECT * FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('sachet_alerts', 'sachet_feed_state');
