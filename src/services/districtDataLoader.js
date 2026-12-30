import { getStateDistrictKey, slugifySegment } from '../utils/dateTimeHelpers.js';

const DEFAULT_PRELOAD_TIMEOUT_MS = 2000;
const DEFAULT_FALLBACK_DELAY_MS = 300;
const DEFAULT_PRELOAD_CONCURRENCY = 3;

function readBaseUrl() {
  // Access BASE_URL directly so Vite does not inline every VITE_* var into dist/.
  try {
    return import.meta.env.BASE_URL || '/';
  } catch {
    return '/';
  }
}

export function shouldAllowPreload(nav = typeof navigator !== 'undefined' ? navigator : null) {
  return nav?.connection?.saveData !== true;
}

function getDistrictSlugs(stateNameOrKey, districtName) {
  if (!districtName && typeof stateNameOrKey === 'string' && stateNameOrKey.includes('/')) {
    const parts = stateNameOrKey.split('/');
    if (parts.length === 2 && parts[0] && parts[1]) {
      const stateSlug = slugifySegment(parts[0]);
      const districtSlug = slugifySegment(parts[1]);
      if (stateSlug && districtSlug) {
        return { key: `${stateSlug}/${districtSlug}`, stateSlug, districtSlug };
      }
    }
    return null;
  }
  const stateSlug = slugifySegment(stateNameOrKey);
  const districtSlug = slugifySegment(districtName);
  const key = getStateDistrictKey(stateNameOrKey, districtName);
  if (!key || !stateSlug || !districtSlug) return null;
  return { key, stateSlug, districtSlug };
}

async function fetchJsonArray(url, fetchImpl) {
  const res = await fetchImpl(url);
  if (res.status === 404) {
    return { cacheable: true, value: null };
  }
  if (!res.ok) {
    return { cacheable: false, value: null };
  }
  const contentType = res.headers?.get?.('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { cacheable: false, value: null };
  }
  const parsed = await res.json();
  return { cacheable: true, value: Array.isArray(parsed) ? parsed : null };
}

function scheduleIdle(fn, win = typeof window !== 'undefined' ? window : null) {
  if (win && typeof win.requestIdleCallback === 'function') {
    const id = win.requestIdleCallback(fn, { timeout: DEFAULT_PRELOAD_TIMEOUT_MS });
    return () => {
      if (typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(id);
      }
    };
  }
  const timer = setTimeout(fn, DEFAULT_FALLBACK_DELAY_MS);
  return () => clearTimeout(timer);
}

/**
 * Creates a single district static-file loader with per-resource in-memory caching
 * and in-flight Promise deduplication across concurrent requests and preloads.
 * Strictly reads static files under /data/ — never calls Supabase or paid APIs.
 */
export function createDistrictDataLoader({
  fetchImpl = (...args) => fetch(...args),
  baseUrl = readBaseUrl(),
  maxPreloadConcurrency = DEFAULT_PRELOAD_CONCURRENCY,
} = {}) {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const caches = {
    boundary: new Map(),
    places: new Map(),
    popularity: new Map(),
  };
  const inflight = {
    boundary: new Map(),
    places: new Map(),
    popularity: new Map(),
  };
  let stats = {
    fetches: 0,
    cacheHits: 0,
    dedupedHits: 0,
  };

  function getUrl(kind, stateSlug, districtSlug) {
    if (kind === 'boundary') {
      return `${normalizedBase}data/boundaries/${stateSlug}/${districtSlug}.json`;
    }
    if (kind === 'places') {
      return `${normalizedBase}data/${stateSlug}/${districtSlug}-places.json`;
    }
    return `${normalizedBase}data/popularity/${stateSlug}/${districtSlug}.json`;
  }

  function loadResource(kind, stateNameOrKey, districtName, enabled = true) {
    const slugs = getDistrictSlugs(stateNameOrKey, districtName);
    if (!slugs || !enabled) {
      return Promise.resolve(null);
    }

    const cache = caches[kind];
    if (cache.has(slugs.key)) {
      stats.cacheHits += 1;
      return Promise.resolve(cache.get(slugs.key));
    }

    const pending = inflight[kind];
    if (pending.has(slugs.key)) {
      stats.dedupedHits += 1;
      return pending.get(slugs.key);
    }

    const url = getUrl(kind, slugs.stateSlug, slugs.districtSlug);
    stats.fetches += 1;

    const promise = fetchJsonArray(url, fetchImpl)
      .then(({ cacheable, value }) => {
        const normalized =
          kind === 'places'
            ? Array.isArray(value) && value.length > 0
              ? value
              : null
            : value;
        if (cacheable) {
          cache.set(slugs.key, normalized);
        }
        return normalized;
      })
      .catch(() => null)
      .finally(() => {
        pending.delete(slugs.key);
      });

    pending.set(slugs.key, promise);
    return promise;
  }

  function loadDistrictBoundary(stateNameOrKey, districtName, indexEntry = null) {
    const enabled = !indexEntry || indexEntry.hasBoundary !== false;
    return loadResource('boundary', stateNameOrKey, districtName, enabled);
  }

  function loadDistrictPlaces(stateNameOrKey, districtName, indexEntry = null) {
    const enabled = !indexEntry || indexEntry.hasPlaces !== false;
    return loadResource('places', stateNameOrKey, districtName, enabled);
  }

  function loadDistrictPopularity(stateNameOrKey, districtName, indexEntry = null) {
    const enabled = !indexEntry || indexEntry.hasPopularity !== false;
    return loadResource('popularity', stateNameOrKey, districtName, enabled);
  }

  async function loadDistrictStaticData(stateNameOrKey, districtName, indexEntry = null) {
    const [richPlaces, popularityEntries] = await Promise.all([
      loadDistrictPlaces(stateNameOrKey, districtName, indexEntry),
      loadDistrictPopularity(stateNameOrKey, districtName, indexEntry),
    ]);
    return { richPlaces, popularityEntries };
  }

  async function preloadNeighbours(districtKey, dataIndex, options = {}) {
    const nav = options.navigator ?? (typeof navigator !== 'undefined' ? navigator : null);
    if (!shouldAllowPreload(nav)) return { preloaded: [], skippedSaveData: true };

    const districts = dataIndex?.districts;
    const entry = districts?.[districtKey];
    const neighbours = Array.isArray(entry?.neighbours) ? entry.neighbours : [];
    if (neighbours.length === 0) return { preloaded: [], skippedSaveData: false };

    const queue = neighbours.filter((key) => {
      if (!key || typeof key !== 'string' || !districts[key]) return false;
      const nbEntry = districts[key];
      const needBoundary = nbEntry.hasBoundary !== false && !caches.boundary.has(key);
      const needPlaces = nbEntry.hasPlaces !== false && !caches.places.has(key);
      const needPop = nbEntry.hasPopularity !== false && !caches.popularity.has(key);
      return needBoundary || needPlaces || needPop;
    });

    if (queue.length === 0) return { preloaded: [], skippedSaveData: false };

    const preloaded = [];
    const concurrency = Math.max(1, Math.floor(maxPreloadConcurrency));
    let cursor = 0;

    const worker = async () => {
      while (cursor < queue.length) {
        if (options.isCancelled?.()) return;
        const nbKey = queue[cursor++];
        const nbEntry = districts[nbKey];
        await Promise.all([
          loadDistrictBoundary(nbKey, undefined, nbEntry),
          loadDistrictPlaces(nbKey, undefined, nbEntry),
          loadDistrictPopularity(nbKey, undefined, nbEntry),
        ]);
        preloaded.push(nbKey);
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, () => worker());
    await Promise.all(workers);
    return { preloaded, skippedSaveData: false };
  }

  function scheduleNeighbourPreload(districtKey, dataIndex, options = {}) {
    const nav = options.navigator ?? (typeof navigator !== 'undefined' ? navigator : null);
    if (!shouldAllowPreload(nav)) return () => {};

    let cancelled = false;
    const cancelIdle = scheduleIdle(
      () => {
        if (cancelled) return;
        preloadNeighbours(districtKey, dataIndex, {
          ...options,
          navigator: nav,
          isCancelled: () => cancelled || Boolean(options.isCancelled?.()),
        });
      },
      options.window
    );

    return () => {
      cancelled = true;
      cancelIdle();
    };
  }

  function clear() {
    caches.boundary.clear();
    caches.places.clear();
    caches.popularity.clear();
    inflight.boundary.clear();
    inflight.places.clear();
    inflight.popularity.clear();
    stats = { fetches: 0, cacheHits: 0, dedupedHits: 0 };
  }

  function getStats() {
    return {
      ...stats,
      cachedCounts: {
        boundary: caches.boundary.size,
        places: caches.places.size,
        popularity: caches.popularity.size,
      },
    };
  }

  return {
    loadDistrictBoundary,
    loadDistrictPlaces,
    loadDistrictPopularity,
    loadDistrictStaticData,
    preloadNeighbours,
    scheduleNeighbourPreload,
    clear,
    getStats,
  };
}

const defaultLoader = createDistrictDataLoader();

export const loadDistrictBoundary = defaultLoader.loadDistrictBoundary;
export const loadDistrictPlaces = defaultLoader.loadDistrictPlaces;
export const loadDistrictPopularity = defaultLoader.loadDistrictPopularity;
export const loadDistrictStaticData = defaultLoader.loadDistrictStaticData;
export const preloadDistrictNeighbours = defaultLoader.preloadNeighbours;
export const scheduleNeighbourPreload = defaultLoader.scheduleNeighbourPreload;
export const clearDistrictDataCache = defaultLoader.clear;
export const getDistrictDataCacheStats = defaultLoader.getStats;
