-- 011_suggestions_undo.sql
-- Reverses 011_suggestions.sql cleanly.

BEGIN;

DROP FUNCTION IF EXISTS public.insert_suggestion(
  uuid, text, text, text, text, double precision, double precision, text, text, timestamptz
);

DROP TABLE IF EXISTS public.suggestions;

COMMIT;
