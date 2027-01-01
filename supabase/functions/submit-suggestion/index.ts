import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  buildCorsHeaders,
  isValidPublishableApiKey,
  jsonResponse,
  parseAllowedOrigins,
  parseKeyDict,
  readJsonObject,
} from '../_shared/guard.ts';
import { resolveDistrictDataCandidates } from '../_shared/reportLogic.ts';
import {
  ALLOWED_SUGGESTION_FIELDS,
  computeEventExpiryIso,
  extractClientIp,
  hashIpAddress,
  isPointInsideBbox,
  MAX_SUGGESTION_BODY_BYTES,
  validateSuggestionPayload,
} from '../_shared/suggestionLogic.ts';

const FETCH_TIMEOUT_MS = 5000;

function normalizeSiteUrl(raw: string | undefined): string {
  const cleaned = (raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return cleaned;
  } catch {
    return '';
  }
}

function bboxFromGeoJsonGeometry(geometry: unknown): [number, number, number, number] | null {
  if (!geometry || typeof geometry !== 'object') return null;
  const g = geometry as { coordinates?: unknown };
  if (!g.coordinates) return null;
  let south = 90;
  let north = -90;
  let west = 180;
  let east = -180;

  const scan = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const [lng, lat] = coords;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      return;
    }
    for (const child of coords) scan(child);
  };
  scan(g.coordinates);
  if (south > north || west > east) return null;
  return [south, west, north, east];
}

async function fetchDistrictBbox(
  siteUrl: string,
  stateName: string,
  districtName: string
): Promise<[number, number, number, number] | null> {
  const candidates = resolveDistrictDataCandidates(stateName, districtName);
  if (candidates.length === 0) return null;

  // Prefer static index.json bbox (1 small cached fetch) before reading boundary file.
  try {
    const res = await fetch(`${siteUrl}/data/index.json`, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
      const idx = (await res.json()) as { districts?: Record<string, { bbox?: unknown }> };
      const districts = idx?.districts;
      if (districts && typeof districts === 'object') {
        for (const cand of candidates) {
          const entry = districts[cand.key];
          if (Array.isArray(entry?.bbox) && entry.bbox.length === 4) {
            return entry.bbox.map(Number) as [number, number, number, number];
          }
        }
      }
    }
  } catch {
    // Fall through to boundary file lookup.
  }

  for (const cand of candidates) {
    try {
      const res = await fetch(
        `${siteUrl}/data/boundaries/${cand.stateSlug}/${cand.districtSlug}.json`,
        { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
      );
      if (!res.ok || !(res.headers.get('content-type') || '').includes('application/json')) {
        continue;
      }
      const parsed = await res.json();
      const geom = Array.isArray(parsed) ? parsed[0] : parsed;
      const bbox = bboxFromGeoJsonGeometry(geom);
      if (bbox) return bbox;
    } catch {
      continue;
    }
  }

  return null;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  const corsHeaders = buildCorsHeaders(req, allowedOrigins);

  if (allowedOrigins.size === 0) {
    console.warn('submit-suggestion: ALLOWED_ORIGINS is not configured');
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim() || '';
  const publishableKeys = parseKeyDict(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS'));
  const secretKeys = parseKeyDict(Deno.env.get('SUPABASE_SECRET_KEYS'));
  const secretKey = typeof secretKeys['default'] === 'string' ? secretKeys['default'].trim() : '';
  const reportSalt = Deno.env.get('REPORT_SALT')?.trim() || '';
  const siteUrl = normalizeSiteUrl(Deno.env.get('SITE_URL'));

  if (
    !supabaseUrl ||
    !secretKey ||
    Object.keys(publishableKeys).length === 0 ||
    !reportSalt ||
    !siteUrl
  ) {
    console.error('submit-suggestion: missing server configuration');
    return jsonResponse({ error: 'Server configuration error' }, 500, corsHeaders);
  }

  // 1. Check publishable API key (origin checked by CORS headers / browser policy)
  if (!isValidPublishableApiKey(req, publishableKeys)) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  const origin = (req.headers.get('origin') || '').trim().replace(/\/+$/, '');
  if (allowedOrigins.size > 0 && (!origin || !allowedOrigins.has(origin))) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, corsHeaders);
  }

  // 2. Require a valid Supabase Auth user access token (Google sign-in).
  // Never trust a UI-only check; never store user email or name.
  const authHeader = (req.headers.get('authorization') || '').trim();
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
  const accessToken = bearerMatch?.[1]?.trim() || '';
  if (!accessToken) {
    return jsonResponse({ error: 'Sign in with Google to post' }, 401, corsHeaders);
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: authErr } = await admin.auth.getUser(accessToken);
  if (authErr || !userData?.user?.id) {
    return jsonResponse({ error: 'Sign in with Google to post' }, 401, corsHeaders);
  }

  // 3. Strictly whitelist fields, trim, validate types/lengths and spam patterns
  const bodyResult = await readJsonObject(
    req,
    ALLOWED_SUGGESTION_FIELDS,
    MAX_SUGGESTION_BODY_BYTES
  );
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status, corsHeaders);
  }

  const validation = validateSuggestionPayload(bodyResult.data);
  if (!validation.ok) {
    return jsonResponse({ error: validation.error }, 400, corsHeaders);
  }
  const payload = validation.value;

  // 4. District exists & coordinates are inside its bounding box

  const { data: district, error: districtErr } = await admin
    .from('districts')
    .select('id, state_name, district_name')
    .eq('id', payload.district_id)
    .maybeSingle();

  if (districtErr) {
    console.error('submit-suggestion: district lookup failed:', districtErr.code || 'unknown');
    return jsonResponse({ error: 'Failed to verify district' }, 500, corsHeaders);
  }
  if (!district) {
    return jsonResponse({ error: 'Invalid district_id' }, 400, corsHeaders);
  }

  const bbox = await fetchDistrictBbox(
    siteUrl,
    String(district.state_name || ''),
    String(district.district_name || '')
  );
  if (!bbox) {
    console.error('submit-suggestion: district bounding box unavailable');
    return jsonResponse({ error: 'Failed to verify district boundary' }, 500, corsHeaders);
  }
  if (!isPointInsideBbox(payload.lat, payload.lng, bbox)) {
    return jsonResponse(
      { error: 'Selected point is outside this district.' },
      400,
      corsHeaders
    );
  }

  // 4. Hash client IP with existing REPORT_SALT (never log or store raw IP)
  let ipHash: string;
  try {
    const clientIp = extractClientIp(req);
    ipHash = await hashIpAddress(clientIp, reportSalt);
  } catch {
    console.error('submit-suggestion: hashing failed');
    return jsonResponse({ error: 'Server error' }, 500, corsHeaders);
  }

  // 5-7. Atomic RPC: hourly/daily rate limits, 7-day pending dedup, IST event expiry
  const expiresAt =
    payload.type === 'sudden_event' && payload.duration
      ? computeEventExpiryIso(payload.duration, new Date())
      : null;

  const { data: rpcResult, error: rpcErr } = await admin.rpc('insert_suggestion', {
    p_district_id: district.id,
    p_type: payload.type,
    p_place_ref: payload.place_ref,
    p_title: payload.title,
    p_category: payload.category,
    p_lat: payload.lat,
    p_lng: payload.lng,
    p_details: payload.details,
    p_ip_hash: ipHash,
    p_expires_at: expiresAt,
  });

  if (rpcErr) {
    console.error('submit-suggestion: insert rpc failed:', rpcErr.code || 'unknown');
    return jsonResponse({ error: 'Could not save suggestion' }, 500, corsHeaders);
  }

  const status =
    rpcResult && typeof rpcResult === 'object' && 'status' in rpcResult
      ? String((rpcResult as Record<string, unknown>).status)
      : '';

  if (status === 'saved') {
    const id =
      rpcResult && typeof rpcResult === 'object' && 'id' in rpcResult
        ? (rpcResult as Record<string, unknown>).id
        : null;
    return jsonResponse({ ok: true, id }, 201, corsHeaders);
  }
  if (status === 'rate_limited_hourly' || status === 'rate_limited_daily') {
    return jsonResponse(
      { error: 'Too many suggestions sent recently. Please try again later.' },
      429,
      corsHeaders
    );
  }
  if (status === 'invalid') {
    return jsonResponse({ error: 'Invalid suggestion details.' }, 400, corsHeaders);
  }

  console.error('submit-suggestion: unexpected rpc status');
  return jsonResponse({ error: 'Could not save suggestion' }, 500, corsHeaders);
});
