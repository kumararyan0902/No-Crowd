import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  isValidPublishableApiKey,
  parseAllowedOrigins,
  parseKeyDict,
} from '../_shared/guard.ts';
import {
  computeCooldownMs,
  getCooldownState,
  setCooldown,
} from '../_shared/quota.ts';
import {
  extractClientIp,
  hashIpAddress,
} from '../_shared/suggestionLogic.ts';
import {
  buildTomTomVectorFlowUrl,
  doesTileOverlapIndia,
  extractTileCoordsFromUrl,
  resolveForwardedCacheControl,
  TRAFFIC_COOLDOWN_KEY,
  TRAFFIC_DAILY_LIMIT,
  TRAFFIC_IP_LIMIT_PER_MIN,
  TRAFFIC_MONTHLY_LIMIT,
  TRAFFIC_PROVIDER,
} from '../_shared/trafficLogic.ts';

const UPSTREAM_TIMEOUT_MS = 6000;
const TRANSIENT_COOLDOWN_MS = 60 * 1000;
const SEVERE_COOLDOWN_MS = 15 * 60 * 1000;
const MVT_CONTENT_TYPE = 'application/vnd.mapbox-vector-tile';

function buildTileCorsHeaders(req: Request, allowedOrigins: Set<string>): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Expose-Headers': 'Cache-Control',
    Vary: 'Origin',
  };
  const origin = (req.headers.get('origin') || '').trim().replace(/\/+$/, '');
  if (origin && allowedOrigins.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function emptyTileResponse(
  corsHeaders: Record<string, string>,
  cacheControl = 'no-store'
): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function jsonError(
  error: string,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  const corsHeaders = buildTileCorsHeaders(req, allowedOrigins);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'GET') {
    return jsonError('Method not allowed', 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() || '';
  const publishableKeys = parseKeyDict(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
  const secretKeys = parseKeyDict(Deno.env.get('SUPABASE_SECRET_KEYS'));
  const secretKey = typeof secretKeys['default'] === 'string' ? secretKeys['default'].trim() : '';
  const reportSalt = Deno.env.get('REPORT_SALT')?.trim() || '';
  const tomtomApiKey = Deno.env.get('TOMTOM_API_KEY')?.trim() || '';

  if (!supabaseUrl || !secretKey || Object.keys(publishableKeys).length === 0 || !reportSalt) {
    console.error('traffic-tiles: missing server configuration');
    return emptyTileResponse(corsHeaders);
  }

  if (!isValidPublishableApiKey(req, publishableKeys)) {
    return jsonError('Unauthorized', 401, corsHeaders);
  }

  const origin = (req.headers.get('origin') || '').trim().replace(/\/+$/, '');
  if (allowedOrigins.size > 0 && (!origin || !allowedOrigins.has(origin))) {
    return jsonError('Origin not allowed', 403, corsHeaders);
  }

  const coords = extractTileCoordsFromUrl(req.url);
  if (!coords) {
    return jsonError('Invalid tile coordinates', 400, corsHeaders);
  }

  if (!doesTileOverlapIndia(coords.z, coords.x, coords.y)) {
    return emptyTileResponse(corsHeaders);
  }

  if (!tomtomApiKey) {
    console.error('traffic-tiles: TOMTOM_API_KEY secret missing');
    return emptyTileResponse(corsHeaders);
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Cooldown check (skip upstream if TomTom returned 401/403/429 recently)
  const cooldown = await getCooldownState(admin, TRAFFIC_COOLDOWN_KEY);
  if (cooldown.active) {
    return emptyTileResponse(corsHeaders);
  }

  // 2. Per-hashed-IP per-minute rate limit (120/min; never logs raw IP)
  let ipHash: string;
  try {
    const clientIp = extractClientIp(req);
    ipHash = await hashIpAddress(clientIp, reportSalt);
  } catch {
    console.error('traffic-tiles: ip hashing failed');
    return emptyTileResponse(corsHeaders);
  }

  const { data: ipAllowed, error: ipErr } = await admin.rpc('consume_traffic_ip_rate_limit', {
    p_ip_hash: ipHash,
    p_max_per_minute: TRAFFIC_IP_LIMIT_PER_MIN,
  });
  if (ipErr) {
    console.error('traffic-tiles: rate limit rpc failed:', ipErr.code || 'unknown');
    return emptyTileResponse(corsHeaders);
  }
  if (ipAllowed !== true) {
    return jsonError('Too many tile requests', 429, corsHeaders);
  }

  // 3. Atomic daily (6,000) and UTC calendar-month (190,000) quota check
  const { data: quotaResult, error: quotaErr } = await admin.rpc(
    'consume_api_quota_with_monthly',
    {
      p_provider: TRAFFIC_PROVIDER,
      p_daily_limit: TRAFFIC_DAILY_LIMIT,
      p_monthly_limit: TRAFFIC_MONTHLY_LIMIT,
      p_cost: 1,
    }
  );
  if (quotaErr || !quotaResult || typeof quotaResult !== 'object') {
    console.error('traffic-tiles: quota rpc failed:', quotaErr?.code || 'invalid');
    return emptyTileResponse(corsHeaders);
  }

  const q = quotaResult as Record<string, unknown>;
  if (q.allowed !== true) {
    console.info(
      'traffic-tiles: quota blocked',
      JSON.stringify({
        reason: String(q.reason || 'blocked'),
        daily_used: Number(q.daily_used || 0),
        monthly_used: Number(q.monthly_used || 0),
      })
    );
    return emptyTileResponse(corsHeaders);
  }

  const dailyUsed = Number(q.daily_used || 0);
  const monthlyUsed = Number(q.monthly_used || 0);

  // 4. Fetch vector flow tile from TomTom Orbis v2 (never store tile server-side)
  const upstreamUrl = buildTomTomVectorFlowUrl(coords.z, coords.x, coords.y);
  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        'TomTom-Api-Key': tomtomApiKey,
        Accept: MVT_CONTENT_TYPE,
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch {
    console.warn('traffic-tiles: upstream fetch error');
    return emptyTileResponse(corsHeaders);
  }

  console.info(
    'traffic-tiles: upstream',
    JSON.stringify({
      z: coords.z,
      x: coords.x,
      y: coords.y,
      status: upstreamRes.status,
      daily_used: dailyUsed,
      monthly_used: monthlyUsed,
    })
  );

  const cacheControl = resolveForwardedCacheControl(upstreamRes.headers.get('cache-control'));

  if (upstreamRes.status === 401 || upstreamRes.status === 403 || upstreamRes.status === 429) {
    const cooldownMs = computeCooldownMs(
      upstreamRes.status,
      upstreamRes.headers.get('retry-after'),
      TRANSIENT_COOLDOWN_MS,
      SEVERE_COOLDOWN_MS
    );
    await setCooldown(admin, TRAFFIC_COOLDOWN_KEY, cooldownMs, upstreamRes.status, 'tomtom');
    return emptyTileResponse(corsHeaders);
  }

  if (upstreamRes.status === 204) {
    return emptyTileResponse(corsHeaders, cacheControl);
  }

  if (!upstreamRes.ok) {
    return emptyTileResponse(corsHeaders);
  }

  let tileBytes: ArrayBuffer;
  try {
    tileBytes = await upstreamRes.arrayBuffer();
  } catch {
    return emptyTileResponse(corsHeaders);
  }

  if (tileBytes.byteLength === 0) {
    return emptyTileResponse(corsHeaders, cacheControl);
  }

  return new Response(tileBytes, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': upstreamRes.headers.get('content-type') || MVT_CONTENT_TYPE,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
