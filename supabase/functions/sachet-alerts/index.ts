import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  buildCorsHeaders,
  isValidPublishableApiKey,
  jsonResponse,
  parseAllowedOrigins,
  parseKeyDict,
  readJsonObject,
} from '../_shared/guard.ts';
import { normalizeIndianState } from '../_shared/holidaysLogic.ts';
import {
  capRingsMatchDistrictCenter,
  computeSupersededIds,
  FEED_REFRESH_INTERVAL_MS,
  isAlertDisplayable,
  isOfficialSachetUrl,
  matchDistrictsByName,
  MAX_CAP_FETCHES_PER_REQUEST,
  MAX_POLYGON_BYTES,
  MAX_POLYGON_FETCHES_PER_REQUEST,
  parseCapXml,
  parsePolygonXml,
  parseSachetFeed,
  SACHET_RSS_URL,
  selectFeedEntriesToFetch,
  shouldDeferAlertForPolygon,
  type DistrictRowLike,
} from '../_shared/sachetLogic.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FEED_KEY = 'india';
const UPSTREAM_TIMEOUT_MS = 6000;
const MAX_CAP_XML_BYTES = 250_000;
const EXPOSE_HEADERS = ['X-Cache'] as const;

const SEVERITY_RANK: Record<string, number> = {
  extreme: 4,
  severe: 3,
  moderate: 2,
  minor: 1,
};

async function fetchBoundedText(
  url: string,
  maxBytes: number,
  etag?: string | null
): Promise<{ status: number; text: string | null; etag: string | null }> {
  if (!isOfficialSachetUrl(url)) {
    return { status: 0, text: null, etag: null };
  }
  const headers: Record<string, string> = {
    'User-Agent': 'NoCrowd-Alerts/1.0',
  };
  if (etag) {
    headers['If-None-Match'] = etag;
  }
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (res.status === 304) {
    return { status: 304, text: null, etag: res.headers.get('etag') || etag || null };
  }
  if (!res.ok) {
    return { status: res.status, text: null, etag: null };
  }
  const contentLength = Number(res.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { status: 413, text: null, etag: null };
  }
  const text = await res.text();
  if (text.length > maxBytes) {
    return { status: 413, text: null, etag: null };
  }
  return { status: res.status, text, etag: res.headers.get('etag') };
}

function getIdentifierFromFetchUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const id = parsed.searchParams.get('identifier');
    return id && /^\d+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

async function refreshSachetFeedIfStale(
  admin: ReturnType<typeof createClient>
): Promise<'HIT' | 'MISS' | 'FALLBACK'> {
  const { data: stateRow } = await admin
    .from('sachet_feed_state')
    .select('last_fetched_at')
    .eq('feed_key', FEED_KEY)
    .maybeSingle();

  const lastFetchedMs = stateRow?.last_fetched_at ? Date.parse(String(stateRow.last_fetched_at)) : 0;
  if (Number.isFinite(lastFetchedMs) && Date.now() - lastFetchedMs < FEED_REFRESH_INTERVAL_MS) {
    return 'HIT';
  }

  // Record refresh attempt timestamp first to prevent thundering herds across isolates.
  const nowIso = new Date().toISOString();
  await admin.from('sachet_feed_state').upsert(
    {
      feed_key: FEED_KEY,
      last_fetched_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'feed_key' }
  );

  let feedRes: { status: number; text: string | null; etag: string | null };
  try {
    feedRes = await fetchBoundedText(SACHET_RSS_URL, 500_000, null);
  } catch {
    console.warn('sachet-alerts: feed fetch failed');
    return 'FALLBACK';
  }
  if (feedRes.status !== 200 || !feedRes.text) {
    console.warn(`sachet-alerts: feed returned ${feedRes.status}`);
    return 'FALLBACK';
  }

  await admin.from('sachet_feed_state').upsert(
    {
      feed_key: FEED_KEY,
      last_fetched_at: nowIso,
      last_status: feedRes.status,
      updated_at: nowIso,
    },
    { onConflict: 'feed_key' }
  );

  const allFeedEntries = parseSachetFeed(feedRes.text);
  if (allFeedEntries.length === 0) return 'MISS';

  const { data: districtRows } = await admin
    .from('districts')
    .select('id, state_name, district_name, center_lat, center_lng');
  const allDistricts: DistrictRowLike[] = Array.isArray(districtRows)
    ? (districtRows as DistrictRowLike[])
    : [];

  const { data: existingRows } = await admin
    .from('sachet_alerts')
    .select('identifier, source_url, etag, polygon_etag, matched_district_ids, status, msg_type, references_raw, expires_at, sent_at, is_superseded');

  const existingBySourceUrl = new Map<string, Record<string, unknown>>();
  for (const row of existingRows || []) {
    if (row?.source_url) existingBySourceUrl.set(String(row.source_url), row as Record<string, unknown>);
  }

  // Always process newest unstored entries first so backlogs drain completely across refreshes.
  const existingSourceUrls = new Set(existingBySourceUrl.keys());
  const feedEntries = selectFeedEntriesToFetch(
    allFeedEntries,
    existingSourceUrls,
    MAX_CAP_FETCHES_PER_REQUEST
  );
  if (feedEntries.length === 0) return 'MISS';

  let polygonFetches = 0;

  for (const entry of feedEntries) {
    if (!isOfficialSachetUrl(entry.url)) continue;
    const prev = existingBySourceUrl.get(entry.url);
    const prevEtag = typeof prev?.etag === 'string' ? prev.etag : null;

    let capRes: { status: number; text: string | null; etag: string | null };
    try {
      capRes = await fetchBoundedText(entry.url, MAX_CAP_XML_BYTES, prevEtag);
    } catch {
      continue;
    }

    if (capRes.status === 304) continue;
    if (capRes.status !== 200 || !capRes.text) continue;

    const parsed = parseCapXml(capRes.text, entry.url);
    if (!parsed) continue;

    // Only keep Actual + Public alerts (reject Test/Exercise/Draft/System/Restricted).
    if (
      String(parsed.status).toLowerCase() !== 'actual' ||
      String(parsed.scope).toLowerCase() !== 'public'
    ) {
      continue;
    }

    let matchedDistrictIds = matchDistrictsByName(parsed, allDistricts);
    let polygonEtag: string | null = typeof prev?.polygon_etag === 'string' ? prev.polygon_etag : null;

    // Fall back to polygon centroid matching when names were absent (e.g. LGD-code-only CAPs).
    // If waiting on a polygon due to the per-request cap or a transient fetch failure, skip
    // storing this alert so it stays unseen and is retried on the next refresh.
    const needsExternalPolygon =
      matchedDistrictIds.length === 0 &&
      Boolean(parsed.stateName) &&
      parsed.inlinePolygons.length === 0 &&
      Boolean(parsed.polygonUrl && isOfficialSachetUrl(parsed.polygonUrl));

    if (
      shouldDeferAlertForPolygon(
        matchedDistrictIds.length,
        parsed.stateName,
        needsExternalPolygon,
        polygonFetches,
        MAX_POLYGON_FETCHES_PER_REQUEST
      )
    ) {
      continue;
    }

    if (matchedDistrictIds.length === 0 && parsed.stateName) {
      let rings = parsed.inlinePolygons;
      if (rings.length === 0 && parsed.polygonUrl && isOfficialSachetUrl(parsed.polygonUrl)) {
        const capNumId = getIdentifierFromFetchUrl(entry.url);
        const polyNumId = getIdentifierFromFetchUrl(parsed.polygonUrl);
        if (!capNumId || !polyNumId || capNumId === polyNumId) {
          polygonFetches++;
          let polyRes: { status: number; text: string | null; etag: string | null };
          try {
            polyRes = await fetchBoundedText(
              parsed.polygonUrl,
              MAX_POLYGON_BYTES,
              polygonEtag
            );
          } catch {
            continue;
          }
          if (polyRes.status === 304) {
            continue;
          }
          if (polyRes.status >= 500 || polyRes.status === 429 || polyRes.status === 0) {
            continue;
          }
          if (polyRes.status === 200 && polyRes.text) {
            rings = parsePolygonXml(polyRes.text, 400);
            polygonEtag = polyRes.etag;
          }
        }
      }

      if (rings.length > 0) {
        const stateNorm = parsed.stateName.toLowerCase();
        const stateDists = allDistricts.filter((d) => {
          const canon = normalizeIndianState(d.state_name) || d.state_name;
          return String(canon || '').toLowerCase() === stateNorm;
        });
        matchedDistrictIds = stateDists
          .filter((d) => capRingsMatchDistrictCenter(rings, d.center_lat, d.center_lng))
          .map((d) => d.id);
      }
    }

    await admin.from('sachet_alerts').upsert(
      {
        identifier: parsed.identifier,
        sender: parsed.sender || null,
        state_name: parsed.stateName,
        status: parsed.status,
        msg_type: parsed.msgType || 'Alert',
        references_raw: parsed.referencesRaw,
        event: parsed.event || null,
        severity: parsed.severity || null,
        area_desc: parsed.areaDesc || null,
        matched_district_ids: matchedDistrictIds,
        is_superseded: false,
        headline: parsed.headline || null,
        instruction: parsed.instruction || null,
        sent_at: parsed.sentAt && Number.isFinite(Date.parse(parsed.sentAt)) ? parsed.sentAt : null,
        expires_at:
          parsed.expiresAt && Number.isFinite(Date.parse(parsed.expiresAt))
            ? parsed.expiresAt
            : null,
        source_url: parsed.sourceUrl,
        etag: capRes.etag,
        polygon_etag: polygonEtag,
        fetched_at: new Date().toISOString(),
      },
      { onConflict: 'identifier' }
    );
  }

  // Apply Update and Cancel lifecycle across all stored alerts.
  const { data: refreshedRows } = await admin
    .from('sachet_alerts')
    .select('identifier, status, msg_type, references_raw, expires_at, sent_at, is_superseded');

  if (Array.isArray(refreshedRows) && refreshedRows.length > 0) {
    const suppressed = computeSupersededIds(refreshedRows);
    for (const row of refreshedRows) {
      const shouldSuppress = suppressed.has(row.identifier);
      if (shouldSuppress && !row.is_superseded) {
        await admin
          .from('sachet_alerts')
          .update({ is_superseded: true })
          .eq('identifier', row.identifier);
      }
    }
  }

  return 'MISS';
}

Deno.serve(async (req: Request): Promise<Response> => {
  const allowedOrigins = parseAllowedOrigins(Deno.env.get('ALLOWED_ORIGINS'));
  const corsHeaders = buildCorsHeaders(req, allowedOrigins, EXPOSE_HEADERS);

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

  if (!supabaseUrl || !secretKey || Object.keys(publishableKeys).length === 0) {
    console.error('sachet-alerts: missing server credentials');
    return jsonResponse({ alerts: [] }, 200, corsHeaders, { 'X-Cache': 'FALLBACK' });
  }
  if (!isValidPublishableApiKey(req, publishableKeys)) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  const bodyResult = await readJsonObject(req, ['district_id']);
  if (!bodyResult.ok) {
    return jsonResponse({ error: bodyResult.error }, bodyResult.status, corsHeaders);
  }

  const districtId =
    typeof bodyResult.data.district_id === 'string' ? bodyResult.data.district_id.trim() : '';
  if (!UUID_REGEX.test(districtId)) {
    return jsonResponse({ error: 'Invalid district_id' }, 400, corsHeaders);
  }

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const cacheStatus = await refreshSachetFeedIfStale(admin).catch(() => 'FALLBACK' as const);

  const nowIso = new Date().toISOString();
  const { data: rows, error } = await admin
    .from('sachet_alerts')
    .select(
      'identifier, sender, status, msg_type, references_raw, event, severity, area_desc, headline, instruction, sent_at, expires_at, source_url, is_superseded'
    )
    .contains('matched_district_ids', [districtId])
    .eq('is_superseded', false)
    .gt('expires_at', nowIso)
    .order('sent_at', { ascending: false })
    .limit(10);

  if (error || !Array.isArray(rows)) {
    return jsonResponse({ alerts: [] }, 200, corsHeaders, { 'X-Cache': cacheStatus });
  }

  const nowMs = Date.now();
  const alerts = rows
    .filter((row) => isAlertDisplayable(row, nowMs) && isOfficialSachetUrl(row.source_url))
    .sort((a, b) => {
      const sa = SEVERITY_RANK[String(a.severity || '').toLowerCase()] || 0;
      const sb = SEVERITY_RANK[String(b.severity || '').toLowerCase()] || 0;
      if (sb !== sa) return sb - sa;
      return Date.parse(String(b.sent_at || '')) - Date.parse(String(a.sent_at || ''));
    })
    .map((row) => ({
      identifier: row.identifier,
      event: row.event || '',
      severity: row.severity || '',
      headline: row.headline || '',
      instruction: row.instruction || '',
      area_desc: row.area_desc || '',
      sent_at: row.sent_at,
      expires_at: row.expires_at,
      source_url: row.source_url,
      sender: row.sender || 'NDMA SACHET',
    }));

  return jsonResponse({ alerts }, 200, corsHeaders, { 'X-Cache': cacheStatus });
});
