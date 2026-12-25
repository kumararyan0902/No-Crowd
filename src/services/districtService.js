import { supabase } from './supabaseClient';
import { createFallbackPolygon } from '../utils/geoHelpers';
import { slugifySegment } from '../utils/dateTimeHelpers';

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

async function fetchNominatimCandidates(searchQuery, restrictIndia = true) {
  const params = new URLSearchParams({
    format: 'json',
    polygon_geojson: '1',
    addressdetails: '1',
    limit: '6',
    q: searchQuery,
  });
  if (restrictIndia) {
    params.set('countrycodes', 'in');
  }

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Nominatim search failed (${res.status})`);
  }
  return res.json();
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
      if (effectiveStateHint) {
        const targetStateSlug = slugifySegment(effectiveStateHint);
        const targetDistrictSlug = slugifySegment(primary);
        const exactStateAndDistrict = cachedRows.find(
          (r) =>
            slugifySegment(r.state_name) === targetStateSlug &&
            (slugifySegment(r.district_name) === targetDistrictSlug ||
              (r.district_name || '').toLowerCase() === primary.toLowerCase())
        );
        if (exactStateAndDistrict) return exactStateAndDistrict;
        const stateMatch = cachedRows.find((r) =>
          (r.state_name || '').toLowerCase().includes(effectiveStateHint.toLowerCase())
        );
        if (stateMatch) return stateMatch;
      }
      const exactMatch = cachedRows.find(
        (r) => (r.district_name || '').toLowerCase() === primary.toLowerCase()
      );
      return exactMatch || cachedRows[0];
    }
  }

  // 2. Cache miss -> Nominatim Geocoding
  const queryString = stateOverride ? `${primary}, ${stateOverride}` : fullQuery;
  let candidates = await fetchNominatimCandidates(queryString, true);
  if (!candidates || candidates.length === 0) {
    candidates = await fetchNominatimCandidates(queryString, false);
  }

  const best = pickBestCandidate(candidates);
  if (!best) {
    throw new Error(`Could not find district "${fullQuery}". Try another district name.`);
  }

  const canonical = extractCanonicalLocation(best, primary, effectiveStateHint);

  // 3. Re-check canonical name in Supabase before inserting
  if (supabase) {
    const { data: existing } = await supabase
      .from('districts')
      .select('*')
      .ilike('district_name', canonical.district_name)
      .ilike('state_name', canonical.state_name)
      .limit(1);

    if (existing && existing.length > 0) {
      return existing[0];
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('districts')
      .insert(canonical)
      .select('*')
      .single();

    if (!insertErr && inserted) {
      return inserted;
    }

    // Handle race or duplicate key by re-querying within the same state
    const { data: retry } = await supabase
      .from('districts')
      .select('*')
      .ilike('district_name', canonical.district_name)
      .ilike('state_name', canonical.state_name)
      .limit(1);

    if (retry && retry.length > 0) {
      return retry[0];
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
  const districtName =
    cleanDistrictName(addr.state_district || addr.county || addr.city || addr.town || addr.village) ||
    'Khordha';
  const stateName = addr.state || '';

  return resolveDistrict(districtName, stateName);
}
