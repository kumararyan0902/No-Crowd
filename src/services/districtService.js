import { supabase } from './supabaseClient';
import { createFallbackPolygon } from '../utils/geoHelpers';
import { getStateDistrictKey, slugifySegment } from '../utils/dateTimeHelpers';

const districtRecordCache = new Map();
const districtRecordInflight = Object.create(null);

function isPersistedDistrictRow(row) {
  return Boolean(row && row.id && !String(row.id).startsWith('local-'));
}

export function clearDistrictRecordCache() {
  districtRecordCache.clear();
  for (const k of Object.keys(districtRecordInflight)) {
    Reflect.deleteProperty(districtRecordInflight, k);
  }
}

export function getCachedDistrictRecord(stateName, districtName) {
  const key = getStateDistrictKey(stateName, districtName);
  return key && districtRecordCache.has(key) ? districtRecordCache.get(key) : null;
}

function cacheDistrictRecord(row) {
  if (!isPersistedDistrictRow(row)) return;
  const key = getStateDistrictKey(row.state_name, row.district_name);
  if (key) {
    districtRecordCache.set(key, row);
  }
}

function matchCachedDistrictRow(rows, primary, effectiveStateHint) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  if (effectiveStateHint) {
    const targetStateSlug = slugifySegment(effectiveStateHint);
    const targetDistrictSlug = slugifySegment(primary);
    const exactStateAndDistrict = rows.find(
      (r) =>
        slugifySegment(r.state_name) === targetStateSlug &&
        (slugifySegment(r.district_name) === targetDistrictSlug ||
          (r.district_name || '').toLowerCase() === primary.toLowerCase())
    );
    if (exactStateAndDistrict) return exactStateAndDistrict;
    const stateMatch = rows.find((r) =>
      (r.state_name || '').toLowerCase().includes(effectiveStateHint.toLowerCase())
    );
    if (stateMatch) return stateMatch;
  }
  const exactMatch = rows.find(
    (r) => (r.district_name || '').toLowerCase() === primary.toLowerCase()
  );
  return exactMatch || rows[0];
}

/**
 * Fetches and caches the authoritative Supabase `districts` row in memory with
 * in-flight Promise deduplication. Failures and missing rows are never cached
 * so future attempts can retry without breaking the static map.
 */
export async function resolveDistrictRecordCached(districtName, stateName, options = {}) {
  const cleanDistrict = cleanDistrictName(districtName);
  const cleanState = String(stateName || '').trim();
  const key = getStateDistrictKey(cleanState, cleanDistrict);
  if (!key) return null;

  if (districtRecordCache.has(key)) {
    return districtRecordCache.get(key);
  }
  if (Object.prototype.hasOwnProperty.call(districtRecordInflight, key)) {
    return districtRecordInflight[key];
  }

  const client = options.client !== undefined ? options.client : supabase;
  if (!client) return null;

  const cleanedHint = cleanState.replace(/^(?:nct of|union territory of|state of)\s+/i, '');
  const promise = Promise.resolve()
    .then(async () => {
      const { data, error } = await client
        .from('districts')
        .select('*')
        .ilike('district_name', `%${cleanDistrict}%`)
        .ilike('state_name', `%${cleanedHint}%`)
        .limit(10);

      if (error) return null;
      const matched = matchCachedDistrictRow(data, cleanDistrict, cleanState);
      if (isPersistedDistrictRow(matched)) {
        districtRecordCache.set(key, matched);
        cacheDistrictRecord(matched);
        return matched;
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      Reflect.deleteProperty(districtRecordInflight, key);
    });

  districtRecordInflight[key] = promise;
  return promise;
}

function cleanDistrictName(raw) {
  if (!raw) return '';
  return raw
    .replace(/\s+district$/i, '')
    .replace(/^district\s+/i, '')
    .trim();
}

function parseSearchInput(query) {
  const parts = String(query || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return {
    primary: cleanDistrictName(parts[0] || ''),
    stateHint: parts[1] || '',
    fullQuery: String(query || '').trim(),
  };
}

export const OUTSIDE_INDIA_MESSAGE = '⚠️ India only, buddy 😅 (for now… 😉)';

export class OutsideIndiaError extends Error {
  constructor() {
    super(OUTSIDE_INDIA_MESSAGE);
    this.name = 'OutsideIndiaError';
    this.code = 'OUTSIDE_INDIA';
  }
}

const PLACE_ADDRESSTYPES = new Set([
  'country',
  'state',
  'region',
  'province',
  'state_district',
  'county',
  'district',
  'municipality',
  'city',
  'town',
  'borough',
  'suburb',
  'village',
]);

function isConfirmedForeignPlace(item) {
  const cc = String(item?.address?.country_code || '').toLowerCase();
  if (!cc || cc === 'in') return false;
  const addrType = String(item?.addresstype || item?.type || '').toLowerCase();
  return (
    item?.class === 'boundary' ||
    item?.class === 'place' ||
    PLACE_ADDRESSTYPES.has(addrType)
  );
}

async function isConfirmedOutsideIndia(searchQuery) {
  try {
    const params = new URLSearchParams({
      format: 'json',
      addressdetails: '1',
      limit: '3',
      q: searchQuery,
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return false;
    const results = await res.json();
    return Array.isArray(results) && results.some(isConfirmedForeignPlace);
  } catch {
    return false;
  }
}

async function fetchNominatimCandidates(searchQuery) {
  const params = new URLSearchParams({
    format: 'json',
    polygon_geojson: '1',
    addressdetails: '1',
    limit: '6',
    countrycodes: 'in',
    q: searchQuery,
  });

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Nominatim search failed (${res.status})`);
  }
  const results = await res.json();
  if (!Array.isArray(results)) return [];
  const indiaResults = results.filter(
    (item) => String(item?.address?.country_code || '').toLowerCase() === 'in'
  );
  if (indiaResults.length > 0) return indiaResults;
  if (results.some(isConfirmedForeignPlace)) {
    throw new OutsideIndiaError();
  }
  return [];
}

function pickBestCandidate(candidates) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const scored = candidates.map((item) => {
    let rank = 0;
    const gType = item?.geojson?.type;
    if (gType === 'Polygon' || gType === 'MultiPolygon') rank += 50;
    if (item.class === 'boundary' && item.type === 'administrative') rank += 30;
    if (item.addresstype === 'state_district' || item.addresstype === 'county') rank += 25;
    if (item.addresstype === 'city' || item.addresstype === 'town') rank += 15;
    rank += (Number(item.importance) || 0) * 10;
    return { item, rank };
  });

  scored.sort((a, b) => b.rank - a.rank);
  return scored[0].item;
}

function extractCanonicalLocation(candidate, fallbackName, fallbackState) {
  const addr = candidate?.address || {};
  const rawDistrict =
    addr.state_district ||
    addr.county ||
    addr.city ||
    addr.town ||
    candidate?.name ||
    fallbackName;

  const district_name = cleanDistrictName(rawDistrict) || cleanDistrictName(fallbackName);
  const state_name = (addr.state || fallbackState || 'India').trim();
  const center_lat = Number(candidate.lat);
  const center_lng = Number(candidate.lon);

  const rawGeo = candidate?.geojson;
  const hasPoly = rawGeo && (rawGeo.type === 'Polygon' || rawGeo.type === 'MultiPolygon');
  const boundary_geojson = hasPoly
    ? rawGeo
    : createFallbackPolygon(center_lat, center_lng);

  return {
    district_name,
    state_name,
    center_lat,
    center_lng,
    boundary_geojson,
  };
}

/**
 * Step 1: Cache-first district resolution (Supabase `districts` -> Nominatim).
 */
export async function resolveDistrict(rawQuery, stateOverride = '') {
  const parsedInitial = parseSearchInput(rawQuery);
  const aliases = { sonepur: 'Subarnapur, Odisha', deogarh: 'Debagarh, Odisha' };
  const hasExplicitState = Boolean(String(stateOverride || '').trim() || parsedInitial.stateHint);
  if (!hasExplicitState) {
    const mapped = aliases[parsedInitial.primary.toLowerCase()];
    if (mapped) {
      rawQuery = mapped;
    }
  }
  const { primary, stateHint, fullQuery } = parseSearchInput(rawQuery);
  if (!primary) {
    throw new Error('Please enter a district or city name.');
  }

  const effectiveStateHint = stateOverride || stateHint;

  // 0. Check in-memory session cache when both district and state are explicit
  if (effectiveStateHint) {
    const cached = getCachedDistrictRecord(effectiveStateHint, primary);
    if (cached) return cached;
  }

  // 1. Check Supabase cache first
  if (supabase) {
    let cacheQuery = supabase
      .from('districts')
      .select('*')
      .ilike('district_name', `%${primary}%`);
    if (effectiveStateHint) {
      const cleanedHint = effectiveStateHint
        .trim()
        .replace(/^(?:nct of|union territory of|state of)\s+/i, '');
      cacheQuery = cacheQuery.ilike('state_name', `%${cleanedHint}%`);
    }
    const { data: cachedRows, error: cacheErr } = await cacheQuery.limit(
      effectiveStateHint ? 10 : 20
    );

    if (!cacheErr && Array.isArray(cachedRows) && cachedRows.length > 0) {
      const matched = matchCachedDistrictRow(cachedRows, primary, effectiveStateHint);
      if (matched) {
        cacheDistrictRecord(matched);
        return matched;
      }
    }
  }

  // 2. Cache miss -> India-only Nominatim Geocoding (no worldwide fallback)
  const queryString = stateOverride ? `${primary}, ${stateOverride}` : fullQuery;
  const candidates = await fetchNominatimCandidates(queryString);

  const best = pickBestCandidate(candidates);
  if (!best) {
    if (await isConfirmedOutsideIndia(queryString)) {
      throw new OutsideIndiaError();
    }
    throw new Error(`Could not find district "${fullQuery}". Try another district name.`);
  }

  const canonical = extractCanonicalLocation(best, primary, effectiveStateHint);

  // 3. Read-only canonical check in Supabase (RLS blocks browser inserts).
  if (supabase) {
    const { data: existing } = await supabase
      .from('districts')
      .select('*')
      .ilike('district_name', canonical.district_name)
      .ilike('state_name', canonical.state_name)
      .limit(1);

    if (existing && existing.length > 0) {
      cacheDistrictRecord(existing[0]);
      return existing[0];
    }
  }

  const stateSlug = slugifySegment(canonical.state_name) || 'india';
  const districtSlug = slugifySegment(canonical.district_name) || 'district';
  return {
    id: `local-${stateSlug}--${districtSlug}`,
    ...canonical,
  };
}

/**
 * Reverse-geocodes GPS coordinates into a district and resolves via cache-first pipeline.
 */
export async function resolveDistrictByCoords(lat, lng) {
  const params = new URLSearchParams({
    format: 'json',
    lat: String(lat),
    lon: String(lng),
    zoom: '10',
    addressdetails: '1',
  });

  const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`GPS reverse geocoding failed (${res.status})`);
  }

  const data = await res.json();
  const addr = data?.address || {};
  const countryCode = String(addr.country_code || '').toLowerCase();
  if (countryCode && countryCode !== 'in') {
    throw new OutsideIndiaError();
  }
  if (countryCode !== 'in') {
    throw new Error('Could not detect a district in India from GPS coordinates.');
  }
  const districtName =
    cleanDistrictName(addr.state_district || addr.county || addr.city || addr.town || addr.village) ||
    'Khordha';
  const stateName = addr.state || '';

  return resolveDistrict(districtName, stateName);
}
