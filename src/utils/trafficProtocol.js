import { clipTrafficTileBytes, doesTileIntersectBoundary } from './trafficClip.js';
import { TRAFFIC_MAX_ZOOM, TRAFFIC_MIN_ZOOM, TRAFFIC_SOURCE_LAYER } from './trafficLayer.js';

export const TRAFFIC_PROTOCOL_SCHEME = 'nocrowd-traffic';
const MAX_CACHE_ENTRIES = 150;
const MAX_CACHE_TTL_MS = 60 * 60 * 1000;

let activeContext = null;
let protocolRegistered = false;
let defaultHandler = null;

function toOwnedArrayBuffer(bytes) {
  if (!bytes || bytes.byteLength === 0) return new ArrayBuffer(0);
  if (bytes instanceof ArrayBuffer) return bytes.slice(0);
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
}

export function parseCacheControlMaxAgeMs(headerValue) {
  if (!headerValue) return 0;
  const cleaned = String(headerValue).trim();
  if (!cleaned) return 0;
  if (/(?:^|,)\s*(?:no-store|no-cache)\s*(?:,|$)/i.test(cleaned)) return 0;
  const match = /(?:^|,)\s*max-age\s*=\s*(\d+)/i.exec(cleaned);
  if (!match) return 0;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.min(seconds * 1000, MAX_CACHE_TTL_MS);
}

export function buildClippedTrafficTileUrlTemplate(districtCacheKey, rev) {
  const safeKey = encodeURIComponent(String(districtCacheKey || 'unknown'));
  const safeRev = encodeURIComponent(String(rev ?? 0));
  return `${TRAFFIC_PROTOCOL_SCHEME}://district/${safeKey}/${safeRev}/{z}/{x}/{y}`;
}

export function parseClippedTrafficTileUrl(url) {
  const prefix = `${TRAFFIC_PROTOCOL_SCHEME}://district/`;
  if (!url || !String(url).startsWith(prefix)) return null;
  const rest = String(url).slice(prefix.length);
  const parts = rest.split('/');
  if (parts.length !== 5) return null;
  const districtKey = decodeURIComponent(parts[0]);
  const rev = decodeURIComponent(parts[1]);
  const z = Number(parts[2]);
  const x = Number(parts[3]);
  const y = Number(parts[4]);
  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < TRAFFIC_MIN_ZOOM ||
    z > TRAFFIC_MAX_ZOOM
  ) {
    return null;
  }
  const maxIdx = 2 ** z - 1;
  if (x < 0 || x > maxIdx || y < 0 || y > maxIdx) return null;
  return { districtKey, rev, z, x, y };
}

export function buildRawTrafficTileUrl(tileUrlTemplate, z, x, y) {
  return String(tileUrlTemplate || '')
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
}

export function setActiveTrafficClipContext(nextContext) {
  if (!nextContext || !nextContext.boundary || !nextContext.tileUrlTemplate) {
    activeContext = null;
    return;
  }
  activeContext = {
    districtKey: String(nextContext.districtKey || ''),
    rev: String(nextContext.rev ?? 0),
    boundary: nextContext.boundary,
    tileUrlTemplate: nextContext.tileUrlTemplate,
    publishableKey: nextContext.publishableKey || '',
    sourceLayer: nextContext.sourceLayer || TRAFFIC_SOURCE_LAYER,
  };
}

export function getActiveTrafficClipContext() {
  return activeContext;
}

export function createTrafficProtocolHandler({
  fetchImpl = (...args) => fetch(...args),
  getContext = () => activeContext,
  now = () => Date.now(),
  maxEntries = MAX_CACHE_ENTRIES,
} = {}) {
  const rawTileCache = new Map(); // tileKey -> { bytes: Uint8Array, expiresAt: number }
  const inFlight = new Map(); // tileKey -> Promise<Uint8Array>

  const pruneCache = (currentTime) => {
    for (const [key, entry] of rawTileCache) {
      if (entry.expiresAt <= currentTime) {
        rawTileCache.delete(key);
      }
    }
    while (rawTileCache.size > maxEntries) {
      const oldestKey = rawTileCache.keys().next().value;
      if (oldestKey === undefined) break;
      rawTileCache.delete(oldestKey);
    }
  };

  const fetchRawTile = (tileKey, rawUrl, publishableKey) => {
    const currentTime = now();
    const cached = rawTileCache.get(tileKey);
    if (cached && cached.expiresAt > currentTime) {
      return Promise.resolve(cached.bytes);
    }
    if (cached) {
      rawTileCache.delete(tileKey);
    }

    const existing = inFlight.get(tileKey);
    if (existing) return existing;

    const promise = (async () => {
      const headers = publishableKey ? { apikey: publishableKey } : undefined;
      const res = await fetchImpl(rawUrl, headers ? { headers } : undefined);
      if (res.status === 204) {
        const ttlMs = parseCacheControlMaxAgeMs(res.headers?.get?.('Cache-Control'));
        const empty = new Uint8Array(0);
        if (ttlMs > 0) {
          pruneCache(now());
          rawTileCache.set(tileKey, { bytes: empty, expiresAt: now() + ttlMs });
        }
        return empty;
      }
      if (!res.ok) {
        return new Uint8Array(0);
      }
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const ttlMs = parseCacheControlMaxAgeMs(res.headers?.get?.('Cache-Control'));
      if (ttlMs > 0) {
        pruneCache(now());
        rawTileCache.set(tileKey, { bytes: bytes.slice(), expiresAt: now() + ttlMs });
      }
      return bytes;
    })()
      .catch(() => new Uint8Array(0))
      .finally(() => {
        inFlight.delete(tileKey);
      });

    inFlight.set(tileKey, promise);
    return promise;
  };

  const handler = async (requestParameters, abortController) => {
    try {
      const parsed = parseClippedTrafficTileUrl(requestParameters?.url);
      if (!parsed) return { data: new ArrayBuffer(0) };

      const ctx = getContext();
      if (!ctx || !ctx.boundary || !ctx.tileUrlTemplate) {
        return { data: new ArrayBuffer(0) };
      }

      // Reject stale requests from a previous district or revision immediately.
      if (parsed.districtKey !== ctx.districtKey || parsed.rev !== ctx.rev) {
        return { data: new ArrayBuffer(0) };
      }

      // Only request tiles whose square genuinely touches the active district polygon.
      if (!doesTileIntersectBoundary(parsed.z, parsed.x, parsed.y, ctx.boundary)) {
        return { data: new ArrayBuffer(0) };
      }

      const tileKey = `${parsed.z}/${parsed.x}/${parsed.y}`;
      const rawUrl = buildRawTrafficTileUrl(ctx.tileUrlTemplate, parsed.z, parsed.x, parsed.y);
      const rawBytes = await fetchRawTile(tileKey, rawUrl, ctx.publishableKey);

      if (abortController?.signal?.aborted) {
        return { data: new ArrayBuffer(0) };
      }

      // Re-check active context after await so an old district never overwrites or bleeds.
      const latestCtx = getContext();
      if (
        !latestCtx ||
        latestCtx.districtKey !== parsed.districtKey ||
        latestCtx.rev !== parsed.rev
      ) {
        return { data: new ArrayBuffer(0) };
      }

      if (!rawBytes || rawBytes.byteLength === 0) {
        return { data: new ArrayBuffer(0) };
      }

      const clipped = clipTrafficTileBytes(
        rawBytes,
        parsed.z,
        parsed.x,
        parsed.y,
        latestCtx.boundary,
        latestCtx.sourceLayer
      );
      return { data: toOwnedArrayBuffer(clipped) };
    } catch {
      // Fail closed: never return unclipped traffic on error.
      return { data: new ArrayBuffer(0) };
    }
  };

  handler.getCacheSize = () => rawTileCache.size;
  handler.clearCache = () => {
    rawTileCache.clear();
    inFlight.clear();
  };
  return handler;
}

export function ensureTrafficProtocolRegistered(maplibregl) {
  if (typeof window === 'undefined' || !maplibregl?.addProtocol) return;
  if (protocolRegistered) return;
  defaultHandler = createTrafficProtocolHandler();
  maplibregl.addProtocol(TRAFFIC_PROTOCOL_SCHEME, defaultHandler);
  protocolRegistered = true;
}

export function clearTrafficProtocolCache() {
  defaultHandler?.clearCache();
}
