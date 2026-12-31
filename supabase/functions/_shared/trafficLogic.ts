export const TRAFFIC_PROVIDER = 'tomtom_traffic';
export const TRAFFIC_COOLDOWN_KEY = 'traffic:tomtom';
export const TRAFFIC_MIN_ZOOM = 9;
export const TRAFFIC_MAX_ZOOM = 14;
export const TRAFFIC_DAILY_LIMIT = 6000;
export const TRAFFIC_MONTHLY_LIMIT = 190000;
export const TRAFFIC_IP_LIMIT_PER_MIN = 120;

// Covers all 784 district bboxes in public/data/index.json (6.76..35.67, 68.18..97.40) with coastal buffer.
export const INDIA_BBOX = {
  south: 6.5,
  west: 68.0,
  north: 36.0,
  east: 97.6,
};

export const TOMTOM_VECTOR_FLOW_ATTRIBUTES =
  'tags(road_category,relative_speed,road_closure),roadCategories(motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link)';

const STRICT_INT_REGEX = /^\d+$/;

export interface TileCoords {
  z: number;
  x: number;
  y: number;
}

export interface TileBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

export function parseTileCoords(
  rawZ: string | undefined,
  rawX: string | undefined,
  rawY: string | undefined
): TileCoords | null {
  if (rawZ === undefined || rawX === undefined || rawY === undefined) return null;
  const zStr = String(rawZ).trim();
  const xStr = String(rawX).trim();
  const yStr = String(rawY).trim().replace(/\.(?:pbf|mvt)$/i, '');

  if (!STRICT_INT_REGEX.test(zStr) || !STRICT_INT_REGEX.test(xStr) || !STRICT_INT_REGEX.test(yStr)) {
    return null;
  }

  const z = Number(zStr);
  const x = Number(xStr);
  const y = Number(yStr);

  if (!Number.isSafeInteger(z) || !Number.isSafeInteger(x) || !Number.isSafeInteger(y)) {
    return null;
  }

  if (z < TRAFFIC_MIN_ZOOM || z > TRAFFIC_MAX_ZOOM) {
    return null;
  }

  const maxIndex = 2 ** z - 1;
  if (x < 0 || x > maxIndex || y < 0 || y > maxIndex) {
    return null;
  }

  return { z, x, y };
}

export function extractTileCoordsFromUrl(urlString: string): TileCoords | null {
  let url: URL;
  try {
    url = new URL(urlString);
  } catch {
    return null;
  }

  const segments = url.pathname.split('/').filter(Boolean);
  const fnIdx = segments.lastIndexOf('traffic-tiles');
  if (fnIdx >= 0 && segments.length - (fnIdx + 1) === 3) {
    return parseTileCoords(segments[fnIdx + 1], segments[fnIdx + 2], segments[fnIdx + 3]);
  }

  return null;
}

function tileYToLat(y: number, n: number): number {
  const rad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  return (rad * 180) / Math.PI;
}

export function tileBoundsWgs84(z: number, x: number, y: number): TileBounds {
  const n = 2 ** z;
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north = tileYToLat(y, n);
  const south = tileYToLat(y + 1, n);
  return { south, west, north, east };
}

export function doesTileOverlapIndia(z: number, x: number, y: number): boolean {
  const b = tileBoundsWgs84(z, x, y);
  return !(
    b.east < INDIA_BBOX.west ||
    b.west > INDIA_BBOX.east ||
    b.north < INDIA_BBOX.south ||
    b.south > INDIA_BBOX.north
  );
}

export function buildTomTomVectorFlowUrl(z: number, x: number, y: number): string {
  return `https://api.tomtom.com/maps/orbis/traffic/flow/vector/tile/${z}/${x}/${y}?apiVersion=2&attributes=${TOMTOM_VECTOR_FLOW_ATTRIBUTES}`;
}

/**
 * Forwards TomTom's Cache-Control header safely without extending its lifetime.
 * Falls back to 'no-store' when absent or malformed.
 */
export function resolveForwardedCacheControl(upstreamHeader: string | null): string {
  if (!upstreamHeader) return 'no-store';
  const cleaned = upstreamHeader.trim();
  if (!cleaned || /[\r\n]/.test(cleaned)) return 'no-store';
  if (/(?:^|,)\s*no-store\s*(?:,|$)/i.test(cleaned)) return 'no-store';
  if (/(?:^|,)\s*max-age\s*=\s*\d+/i.test(cleaned)) {
    return cleaned;
  }
  return 'no-store';
}
