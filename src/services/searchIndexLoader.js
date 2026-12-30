import { getSearchBucketLetter, getSearchTokens, normalizeUnifiedQuery } from '../utils/unifiedSearch.js';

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
    const [districts, cities] = await Promise.all([
      loadFile('districts.json'),
      loadFile('cities.json'),
    ]);
    return { districts, cities };
  }

  function loadPlacesBucket(letter) {
    const safe = /^[a-z]$/.test(letter) ? letter : 'other';
    return loadFile(`places-${safe}.json`);
  }

  async function loadForQuery(rawQuery) {
    const norm = normalizeUnifiedQuery(rawQuery);
    if (!norm) {
      return { districts: [], cities: [], places: [] };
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
