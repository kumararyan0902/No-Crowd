import { getStateDistrictKey, slugifySegment } from '../utils/dateTimeHelpers.js';
import { decodePolyline } from '../utils/polyline.js';
import { shouldAllowPreload } from './districtDataLoader.js';

export const ROAD_LEVELS = ['major', 'primary', 'secondary', 'tertiary'];

function readBaseUrl() {
  try {
    return import.meta.env.BASE_URL || '/';
  } catch {
    return '/';
  }
}

export function emptyFeatureCollection() {
  return { type: 'FeatureCollection', features: [] };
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

function decodeLevelToFeatures(payload, level) {
  const roads = Array.isArray(payload?.roads) ? payload.roads : [];
  const features = [];
  for (const r of roads) {
    if (!r || typeof r.p !== 'string') continue;
    const coords = decodePolyline(r.p, 5);
    if (coords.length < 2) continue;
    features.push({
      type: 'Feature',
      properties: {
        name: r.n || '',
        roadClass: r.c || '',
        level,
      },
      geometry: {
        type: 'LineString',
        coordinates: coords,
      },
    });
  }
  return features;
}

/**
 * Creates a cached, deduplicated, stale-switch-safe loader for static OSM road files
 * under /data/roads/{state}/{district}-{level}.json.
 * Never touches TomTom or any external API.
 */
export function createDistrictRoadsLoader({
  fetchImpl = (...args) => fetch(...args),
  baseUrl = readBaseUrl(),
} = {}) {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const cache = new Map();
  const inflight = new Map();
  let activeGeneration = 0;
  let activeKey = null;
  let activeController = null;
  const stats = {
    fetches: 0,
    cacheHits: 0,
    dedupedHits: 0,
  };

  function getLevelUrl(stateSlug, districtSlug, level) {
    return `${normalizedBase}data/roads/${stateSlug}/${districtSlug}-${level}.json`;
  }

  async function fetchLevel(stateSlug, districtSlug, level, signal) {
    const url = getLevelUrl(stateSlug, districtSlug, level);
    stats.fetches += 1;
    try {
      const res = await fetchImpl(url, { signal });
      if (!res || res.status === 404 || !res.ok) return [];
      const contentType = res.headers?.get?.('content-type') || '';
      if (contentType && !contentType.includes('application/json')) return [];
      const payload = await res.json();
      return decodeLevelToFeatures(payload, level);
    } catch {
      return [];
    }
  }

  function loadDistrictRoads(stateNameOrKey, districtName, options = {}) {
    const {
      levels = ROAD_LEVELS,
      isBackground = false,
      nav = typeof navigator !== 'undefined' ? navigator : null,
    } = options;

    if (isBackground && !shouldAllowPreload(nav)) {
      return Promise.resolve({ stale: false, skipped: true, geojson: emptyFeatureCollection() });
    }

    const slugs = getDistrictSlugs(stateNameOrKey, districtName);
    if (!slugs) {
      return Promise.resolve({ stale: false, skipped: false, geojson: emptyFeatureCollection() });
    }

    if (activeKey !== slugs.key) {
      activeGeneration += 1;
      if (activeController) {
        try {
          activeController.abort();
        } catch {
          // ignore abort errors
        }
      }
      activeKey = slugs.key;
      activeController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    }
    const myGen = activeGeneration;
    const controller = activeController;

    if (cache.has(slugs.key)) {
      stats.cacheHits += 1;
      return Promise.resolve({
        stale: myGen !== activeGeneration,
        skipped: false,
        geojson: cache.get(slugs.key),
      });
    }

    if (inflight.has(slugs.key)) {
      stats.dedupedHits += 1;
      return inflight.get(slugs.key).then((geojson) => ({
        stale: myGen !== activeGeneration,
        skipped: false,
        geojson: myGen === activeGeneration ? geojson : emptyFeatureCollection(),
      }));
    }

    const promise = Promise.all(
      levels.map((lvl) => fetchLevel(slugs.stateSlug, slugs.districtSlug, lvl, controller?.signal))
    )
      .then((levelArrays) => {
        const geojson = {
          type: 'FeatureCollection',
          features: levelArrays.flat(),
        };
        if (!controller?.signal?.aborted) {
          cache.set(slugs.key, geojson);
        }
        return geojson;
      })
      .finally(() => {
        inflight.delete(slugs.key);
      });

    inflight.set(slugs.key, promise);

    return promise.then((geojson) => ({
      stale: myGen !== activeGeneration,
      skipped: false,
      geojson: myGen === activeGeneration ? geojson : emptyFeatureCollection(),
    }));
  }

  function clearCache() {
    cache.clear();
  }

  function getStats() {
    return { ...stats };
  }

  return {
    loadDistrictRoads,
    clearCache,
    getStats,
  };
}

const defaultRoadsLoader = createDistrictRoadsLoader();
export const loadDistrictRoads = defaultRoadsLoader.loadDistrictRoads;
