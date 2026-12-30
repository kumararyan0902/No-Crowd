import { isPointInGeoJson } from './geoHelpers.js';

/**
 * Checks whether a [lat, lng] point lies inside viewport bounds { south, west, north, east }.
 */
export function isLatLngInBounds(lat, lng, bounds) {
  if (!bounds || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return (
    lat >= bounds.south &&
    lat <= bounds.north &&
    lng >= bounds.west &&
    lng <= bounds.east
  );
}

/**
 * Checks whether two [south, west, north, east] / {south, west, north, east} boxes intersect.
 */
export function boxesIntersect(bboxArr, viewBounds) {
  if (!Array.isArray(bboxArr) || bboxArr.length !== 4 || !viewBounds) return false;
  const [s, w, n, e] = bboxArr;
  return s <= viewBounds.north && n >= viewBounds.south && w <= viewBounds.east && e >= viewBounds.west;
}

/**
 * Returns [lng, lat] for a direct neighbour label:
 *  - prefers the precomputed labelPoint when visible inside the viewport;
 *  - otherwise picks a point inside BOTH the neighbour polygon and the visible viewport;
 *  - returns null if no part of the neighbour polygon is visible (label omitted).
 */
export function computeVisibleNeighbourLabelPoint(neighbourEntry, boundaryGeom, viewBounds) {
  if (!neighbourEntry || !viewBounds) return null;

  const lp = neighbourEntry.labelPoint;
  if (Array.isArray(lp) && lp.length === 2) {
    const [lat, lng] = lp.map(Number);
    if (isLatLngInBounds(lat, lng, viewBounds)) {
      return [lng, lat];
    }
  }

  const bbox = neighbourEntry.bbox;
  if (!boundaryGeom || !boxesIntersect(bbox, viewBounds)) {
    return null;
  }

  const south = Math.max(bbox[0], viewBounds.south);
  const west = Math.max(bbox[1], viewBounds.west);
  const north = Math.min(bbox[2], viewBounds.north);
  const east = Math.min(bbox[3], viewBounds.east);
  if (south >= north || west >= east) return null;

  const centerLat = (south + north) / 2;
  const centerLng = (west + east) / 2;
  if (isPointInGeoJson(centerLat, centerLng, boundaryGeom)) {
    return [centerLng, centerLat];
  }

  // Deterministic 7x7 interior scan sorted by closeness to the visible intersection center.
  const grid = 7;
  const candidates = [];
  for (let r = 1; r <= grid; r++) {
    const lat = south + ((north - south) * r) / (grid + 1);
    for (let c = 1; c <= grid; c++) {
      const lng = west + ((east - west) * c) / (grid + 1);
      const distSq = (lat - centerLat) ** 2 + (lng - centerLng) ** 2;
      candidates.push({ lat, lng, distSq });
    }
  }
  candidates.sort((a, b) => a.distSq - b.distSq);

  for (const pt of candidates) {
    if (isPointInGeoJson(pt.lat, pt.lng, boundaryGeom)) {
      return [pt.lng, pt.lat];
    }
  }

  return null;
}

/**
 * Pure click-vs-drag guard for neighbour polygon taps/clicks.
 * Rejects drags (> 6 px) and multi-touch pinch gestures.
 */
export function isValidPolygonClick({ downX, downY, upX, upY, hadMultiTouch = false, maxMovePx = 6 }) {
  if (hadMultiTouch) return false;
  if (
    !Number.isFinite(downX) ||
    !Number.isFinite(downY) ||
    !Number.isFinite(upX) ||
    !Number.isFinite(upY)
  ) {
    return true;
  }
  const dx = upX - downX;
  const dy = upY - downY;
  return dx * dx + dy * dy <= maxMovePx * maxMovePx;
}
