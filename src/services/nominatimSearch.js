import { HIDDEN_DISTRICT_KEYS } from '../data/districtAliases.js';
import { isPointInGeoJson } from '../utils/geoHelpers.js';
import { normalizeUnifiedQuery } from '../utils/unifiedSearch.js';
import { OUTSIDE_INDIA_MESSAGE } from './districtService.js';
import { loadDistrictBoundary } from './districtDataLoader.js';

export const NOMINATIM_NO_RESULT_MESSAGE = 'No place found. Try a nearby town or district.';
export const NOMINATIM_NETWORK_ERROR_MESSAGE = 'Search could not connect. Try again.';
export const NOMINATIM_MIN_INTERVAL_MS = 1000;

/**
 * Finds the district key whose polygon contains (lat, lng).
 * Filters by index.json bounding boxes first, then tests loaded boundary polygons.
 * Never trusts Nominatim's returned district names.
 */
export async function findDistrictByOutline(
  lat,
  lng,
  dataIndex,
  loadBoundary = loadDistrictBoundary
) {
  const districts = dataIndex?.districts;
  if (!districts || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const candidates = [];
  for (const [key, entry] of Object.entries(districts)) {
    if (!entry || HIDDEN_DISTRICT_KEYS.has(key)) continue;
    const bbox = entry.bbox;
    if (!Array.isArray(bbox) || bbox.length !== 4) continue;
    const [south, west, north, east] = bbox;
    if (lat >= south && lat <= north && lng >= west && lng <= east) {
      candidates.push([key, entry]);
    }
  }

  for (const [key, entry] of candidates) {
    const outlineArr = await loadBoundary(entry.state, entry.district, entry);
    const geom = Array.isArray(outlineArr) ? outlineArr[0] : null;
    if (!geom) continue;
    if (isPointInGeoJson(lat, lng, geom)) {
      return {
        districtKey: key,
        district: entry.district,
        state: entry.state,
        stateSlug: entry.stateSlug,
        districtSlug: entry.districtSlug,
      };
    }
  }

  return null;
}

function getShortResultName(item, fallbackQuery) {
  const rawName = typeof item?.name === 'string' && item.name.trim() ? item.name.trim() : '';
  if (rawName) return rawName;
  const display = typeof item?.display_name === 'string' ? item.display_name.trim() : '';
  if (display) return display.split(',')[0].trim();
  return fallbackQuery;
}

/**
 * Creates a throttled (<= 1 req/s), cached Nominatim search client invoked ONLY on Enter
 * when no dropdown row is selected.
 */
export function createNominatimSearcher({
  fetchImpl = (...args) => fetch(...args),
  nowImpl = () => Date.now(),
  waitImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  loadBoundary = loadDistrictBoundary,
  minIntervalMs = NOMINATIM_MIN_INTERVAL_MS,
} = {}) {
  const cache = new Map();
  let lastRequestAt = 0;

  async function search(rawQuery, dataIndex) {
    const trimmed = String(rawQuery || '').trim();
    const cacheKey = normalizeUnifiedQuery(trimmed);
    if (!cacheKey) {
      return { status: 'empty', message: NOMINATIM_NO_RESULT_MESSAGE };
    }

    if (cache.has(cacheKey)) {
      return cache.get(cacheKey);
    }

    const elapsed = nowImpl() - lastRequestAt;
    if (lastRequestAt > 0 && elapsed < minIntervalMs) {
      await waitImpl(minIntervalMs - elapsed);
    }
    lastRequestAt = nowImpl();

    const params = new URLSearchParams({
      format: 'jsonv2',
      addressdetails: '1',
      limit: '5',
      q: trimmed,
    });
    const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;

    let rawResults;
    try {
      const res = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        return { status: 'error', message: NOMINATIM_NETWORK_ERROR_MESSAGE };
      }
      rawResults = await res.json();
    } catch {
      return { status: 'error', message: NOMINATIM_NETWORK_ERROR_MESSAGE };
    }

    if (!Array.isArray(rawResults) || rawResults.length === 0) {
      const outcome = { status: 'empty', message: NOMINATIM_NO_RESULT_MESSAGE };
      cache.set(cacheKey, outcome);
      return outcome;
    }

    const best = rawResults[0];
    const bestCountry = String(best?.address?.country_code || '').toLowerCase();
    if (bestCountry && bestCountry !== 'in') {
      const outcome = { status: 'outside_india', message: OUTSIDE_INDIA_MESSAGE };
      cache.set(cacheKey, outcome);
      return outcome;
    }

    const indiaResults = rawResults.filter(
      (item) => String(item?.address?.country_code || '').toLowerCase() === 'in'
    );
    if (indiaResults.length === 0) {
      const outcome = { status: 'outside_india', message: OUTSIDE_INDIA_MESSAGE };
      cache.set(cacheKey, outcome);
      return outcome;
    }

    // Map each India result to its district strictly by coordinate-in-polygon check.
    const matched = [];
    const seenDistricts = new Set();
    for (const item of indiaResults) {
      const lat = Number(item?.lat);
      const lng = Number(item?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const district = await findDistrictByOutline(lat, lng, dataIndex, loadBoundary);
      if (!district) continue;
      if (seenDistricts.has(district.districtKey)) continue;
      seenDistricts.add(district.districtKey);
      matched.push({
        id: `nominatim:${district.districtKey}:${lat.toFixed(5)},${lng.toFixed(5)}`,
        kind: 'temp_place',
        name: getShortResultName(item, trimmed),
        displayName: String(item?.display_name || ''),
        districtKey: district.districtKey,
        district: district.district,
        state: district.state,
        lat,
        lng,
        subtitle: `Place · ${district.district}, ${district.state}`,
      });
    }

    let outcome;
    if (matched.length === 0) {
      outcome = { status: 'empty', message: NOMINATIM_NO_RESULT_MESSAGE };
    } else if (matched.length === 1) {
      outcome = { status: 'resolved', result: matched[0] };
    } else {
      outcome = { status: 'multiple', candidates: matched };
    }

    cache.set(cacheKey, outcome);
    return outcome;
  }

  function clear() {
    cache.clear();
    lastRequestAt = 0;
  }

  return { search, clear };
}

const defaultSearcher = createNominatimSearcher();

export const searchNominatimOnce = defaultSearcher.search;
export const clearNominatimCache = defaultSearcher.clear;
