-- 009_sachet_alerts_undo.sql
-- Reverts 009_sachet_alerts.sql cleanly.

BEGIN;

DROP TABLE IF EXISTS public.sachet_feed_state;
DROP TABLE IF EXISTS public.sachet_alerts;

COMMIT;
