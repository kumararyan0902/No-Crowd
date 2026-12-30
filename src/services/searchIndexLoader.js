import { getSearchBucketLetter, getSearchTokens, normalizeUnifiedQuery } from '../utils/unifiedSearch.js';
import { loadDistrictStaticData } from './districtDataLoader.js';

function readBaseUrl() {
  try {
    return import.meta.env.BASE_URL || '/';
  } catch {
    return '/';
  }
}

/**
 * Lazy static search index loader. Fetches nothing until the user starts typing.
 * Caches loaded JSON arrays in memory and deduplicates concurrent fetches.
 */
export function createSearchIndexLoader({
  fetchImpl = (...args) => fetch(...args),
  baseUrl = readBaseUrl(),
} = {}) {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const cache = new Map();
  const inflight = new Map();

  function loadFile(relativePath) {
    if (cache.has(relativePath)) {
      return Promise.resolve(cache.get(relativePath));
    }
    if (inflight.has(relativePath)) {
      return inflight.get(relativePath);
    }
    const url = `${normalizedBase}data/search/${relativePath}`;
    const promise = Promise.resolve()
      .then(async () => {
        const res = await fetchImpl(url);
        if (res.status === 404) {
          cache.set(relativePath, []);
          return [];
        }
        if (!res.ok) return [];
        const ct = res.headers?.get?.('content-type') || '';
        if (!ct.includes('application/json')) return [];
        const parsed = await res.json();
        const value = Array.isArray(parsed) ? parsed : [];
        cache.set(relativePath, value);
        return value;
      })
      .catch(() => [])
      .finally(() => {
        inflight.delete(relativePath);
      });

    inflight.set(relativePath, promise);
    return promise;
  }

  async function loadCoreIndexes() {
    const [districts, cities, metros] = await Promise.all([
      loadFile('districts.json'),
      loadFile('cities.json'),
      loadFile('metros.json'),
    ]);
    return { districts, cities, metros };
  }

  function loadPlacesBucket(letter) {
    const safe = /^[a-z]$/.test(letter) ? letter : 'other';
    return loadFile(`places-${safe}.json`);
  }

  async function loadForQuery(rawQuery) {
    const norm = normalizeUnifiedQuery(rawQuery);
    if (!norm) {
      return { districts: [], cities: [], metros: [], places: [] };
    }
    const firstLetter = getSearchBucketLetter(norm);
    const tokens = getSearchTokens(norm);
    const letters = new Set([firstLetter]);
    // For multi-word queries, also check the first letter of the second token when useful
    // (still pure static CDN bucket loading; never calls Nominatim).
    if (tokens.length >= 2) {
      for (const tok of tokens.slice(0, 2)) {
        letters.add(getSearchBucketLetter(tok));
      }
    }

    const [core, ...placeLists] = await Promise.all([
      loadCoreIndexes(),
      ...[...letters].map((letter) => loadPlacesBucket(letter)),
    ]);

    const seen = new Set();
    const places = [];
    for (const list of placeLists) {
      for (const item of list) {
        const dedup = `${item.districtKey}|${item.placeKey || item.name}`;
        if (seen.has(dedup)) continue;
        seen.add(dedup);
        places.push(item);
      }
    }

    return {
      districts: core.districts,
      cities: core.cities,
      metros: core.metros,
      places,
    };
  }

  function clear() {
    cache.clear();
    inflight.clear();
  }

  return {
    loadCoreIndexes,
    loadPlacesBucket,
    loadForQuery,
    clear,
  };
}

const defaultLoader = createSearchIndexLoader();

export const loadCoreSearchIndexes = defaultLoader.loadCoreIndexes;
export const loadPlacesBucket = defaultLoader.loadPlacesBucket;
export const loadSearchIndexesForQuery = defaultLoader.loadForQuery;
export const clearSearchIndexCache = defaultLoader.clear;

/**
 * Computes the 8 most popular places across all districts of a metro using
 * existing static district files (never calls paid APIs).
 */
export async function loadTopPlacesForMetro(districtKeys = [], dataIndex = null, limit = 8) {
  const districts = dataIndex?.districts || {};
  const entries = [];
  const validKeys = districtKeys.filter((k) => districts[k]);

  await Promise.all(
    validKeys.map(async (key) => {
      const dEntry = districts[key];
      const { richPlaces, popularityEntries } = await loadDistrictStaticData(
        dEntry.state,
        dEntry.district,
        dEntry
      );
      if (!Array.isArray(popularityEntries) || popularityEntries.length === 0) return;
      const placeLookup = new Map();
      if (Array.isArray(richPlaces)) {
        for (const p of richPlaces) {
          if (!p) continue;
          const pType = String(p.type || p.category || '').trim();
          for (const field of [p.name, p.name_en, p.place_name]) {
            if (typeof field === 'string' && field.trim()) {
              const mapKey = `${pType}::${field.trim()}`;
              if (!placeLookup.has(mapKey)) placeLookup.set(mapKey, p);
            }
          }
        }
      }

      for (const pop of popularityEntries) {
        if (!pop || !pop.name) continue;
        let lat = Number(pop.lat);
        let lng = Number(pop.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || pop.lat == null || pop.lng == null) {
          const match = placeLookup.get(`${String(pop.type || '').trim()}::${String(pop.name).trim()}`);
          if (!match) continue;
          lat = Number(match.lat);
          lng = Number(match.lng);
        }
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

        const name = String(pop.label || pop.name).trim();
        entries.push({
          id: `metro-place:${key}:${lat.toFixed(5)},${lng.toFixed(5)}`,
          kind: 'place',
          name,
          districtKey: key,
          district: dEntry.district,
          state: dEntry.state,
          lat,
          lng,
          placeKey: `${lat.toFixed(5)},${lng.toFixed(5)}`,
          popularity: Number(pop.popularity) || 1,
          subtitle: `Place · ${dEntry.district}, ${dEntry.state}`,
        });
      }
    })
  );

  entries.sort((a, b) => {
    if (b.popularity !== a.popularity) return b.popularity - a.popularity;
    return a.name.localeCompare(b.name);
  });

  const seen = new Set();
  const top = [];
  for (const item of entries) {
    const key = `${item.districtKey}|${item.placeKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    top.push(item);
    if (top.length >= limit) break;
  }
  return top;
}
