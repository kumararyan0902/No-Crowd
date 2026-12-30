-- Undo script for 012_monthly_api_quota.sql.
-- Removes ONLY the objects added by 012_monthly_api_quota.sql; leaves public.api_quota_usage
-- and public.consume_api_quota intact.

BEGIN;

DROP FUNCTION IF EXISTS public.consume_traffic_ip_rate_limit(text, integer);
DROP FUNCTION IF EXISTS public.consume_api_quota_with_monthly(text, integer, integer, integer);
DROP TABLE IF EXISTS public.traffic_tile_rate_limits;

COMMIT;
