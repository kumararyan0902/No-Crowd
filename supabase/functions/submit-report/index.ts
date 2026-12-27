import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  buildCorsHeaders,
  isValidPublishableApiKey,
  jsonResponse,
  parseAllowedOrigins,
  parseKeyDict,
  readJsonObject,
} from '../_shared/guard.ts';
import {
  ALLOWED_REPORT_FIELDS,
  findPlaceInDistrictData,
  hashDeviceId,
  haversineMeters,
  MAX_REPORT_BODY_BYTES,
  MAX_REPORT_DISTANCE_METERS,
  resolveDistrictDataCandidates,
  validateReportPayload,
  type MatchedPlaceCoords,
} from '../_shared/reportLogic.ts';

const FETCH_TIMEOUT_MS = 5000;

async function fetchJsonArray(url: string): Promise<unknown[] | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const parsed = await res.json();
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function resolveDeployedPlace(
  siteUrl: string,
  stateName: string,
  districtName: string,
  placeKey: string
): Promise<{ found: MatchedPlaceCoords | null; loadedAnyFile: boolean }> {
  const candidates = resolveDistrictDataCandidates(stateName, districtName);
  let loadedAnyFile = false;

  for (const cand of candidates) {
    const placesUrl = `${siteUrl}/data/${cand.stateSlug}/${cand.districtSlug}-places.json`;
    const popUrl = `${siteUrl}/data/popularity/${cand.stateSlug}/${cand.districtSlug}.json`;
    const [places, pop] = await Promise.all([fetchJsonArray(placesUrl), fetchJsonArray(popUrl)]);

    if (places === null && pop === null) continue;
    loadedAnyFile = true;

    const match = findPlaceInDistrictData(placeKey, places, pop);
    if (match) {
      return { found: match, loadedAnyFile: true };
    }
  }

  return { found: null, loadedAnyFile };
}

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

Deno.serve(async (req: Request): Promise<Response> => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  const corsHeaders = buildCorsHeaders(req, allowedOrigins);

  if (allowedOrigins.size === 0) {
    console.warn('submit-report: ALLOWED_ORIGINS is not configured');
  }

  // Handle CORS preflight first (browsers omit apikey and body on OPTIONS).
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
    console.error('submit-report: missing server configuration');
    return jsonResponse({ error: 'Server configuration error' }, 500, corsHeaders);
  }

  if (!isValidPublishableApiKey(req, publishableKeys)) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  const bodyResult = await readJsonObject(req, ALLOWED_REPORT_FIELDS, MAX_REPORT_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status, corsHeaders);
  }

  const validation = validateReportPayload(bodyResult.data);
  if (!validation.ok) {
    return jsonResponse({ error: validation.error }, 400, corsHeaders);
  }
  const payload = validation.value;

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Look up authoritative district names from DB (never trust a client slug).
  const { data: district, error: districtErr } = await admin
    .from('districts')
    .select('id, state_name, district_name')
    .eq('id', payload.district_id)
    .maybeSingle();

  if (districtErr) {
    console.error('submit-report: district lookup failed:', districtErr.code || 'unknown');
    return jsonResponse({ error: 'Failed to verify district' }, 500, corsHeaders);
  }
  if (!district) {
    return jsonResponse({ error: 'Invalid district_id' }, 400, corsHeaders);
  }

  const placeCheck = await resolveDeployedPlace(
    siteUrl,
    String(district.state_name || ''),
    String(district.district_name || ''),
    payload.place_key
  );

  if (!placeCheck.loadedAnyFile) {
    console.error('submit-report: district place files unavailable');
    return jsonResponse({ error: 'Failed to verify place data' }, 500, corsHeaders);
  }
  if (!placeCheck.found) {
    return jsonResponse({ error: 'Place not found in district' }, 400, corsHeaders);
  }

  // Verify proximity against coordinates from the deployed file. Never log or store user coords.
  const distanceMeters = haversineMeters(
    payload.user_lat,
    payload.user_lng,
    placeCheck.found.lat,
    placeCheck.found.lng
  );
  if (!Number.isFinite(distanceMeters) || distanceMeters > MAX_REPORT_DISTANCE_METERS) {
    return jsonResponse({ error: 'Too far from place' }, 403, corsHeaders);
  }

  let deviceHash: string;
  try {
    deviceHash = await hashDeviceId(payload.device_id, reportSalt);
  } catch {
    console.error('submit-report: hashing failed');
    return jsonResponse({ error: 'Server error' }, 500, corsHeaders);
  }

  const { data: rpcResult, error: rpcErr } = await admin.rpc('insert_crowd_report', {
    p_district_id: district.id,
    p_place_key: placeCheck.found.placeKey,
    p_reported_level: payload.reported_level,
    p_predicted_score: payload.predicted_score,
    p_predicted_level: payload.predicted_level,
    p_rules_version: payload.rules_version,
    p_rain_mm: payload.rain_mm,
    p_temp_c: payload.temp_c,
    p_holiday_name: payload.holiday_name,
    p_event_id: payload.event_id,
    p_device_hash: deviceHash,
  });

  if (rpcErr) {
    console.error('submit-report: insert rpc failed:', rpcErr.code || 'unknown');
    return jsonResponse({ error: 'Could not save report' }, 500, corsHeaders);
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
  if (status === 'rate_limited_place' || status === 'rate_limited_daily') {
    return jsonResponse({ error: 'Rate limit reached' }, 429, corsHeaders);
  }
  if (status === 'invalid') {
    return jsonResponse({ error: 'Invalid report payload' }, 400, corsHeaders);
  }

  console.error('submit-report: unexpected rpc status');
  return jsonResponse({ error: 'Could not save report' }, 500, corsHeaders);
});
