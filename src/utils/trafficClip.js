import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { fromGeojsonVt } from '@maplibre/vt-pbf';

const EPS = 1e-9;
const DEFAULT_EXTENT = 4096;
const FAST_ACCEPT_BUFFER_PX = 512;

function tileYToLat(y, n) {
  const rad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  return (rad * 180) / Math.PI;
}

export function tileToLngLatBounds(z, x, y) {
  const n = 2 ** z;
  const west = (x / n) * 360 - 180;
  const east = ((x + 1) / n) * 360 - 180;
  const north = tileYToLat(y, n);
  const south = tileYToLat(y + 1, n);
  return [west, south, east, north];
}

export function lngLatToTileXY(lng, lat, z, x, y, extent = DEFAULT_EXTENT) {
  const n = 2 ** z;
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const worldX = ((lng + 180) / 360) * n;
  const worldY = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * n;
  return [(worldX - x) * extent, (worldY - y) * extent];
}

function computeRingBbox(ring) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const px = ring[i][0];
    const py = ring[i][1];
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  return [minX, minY, maxX, maxY];
}

function bboxesOverlap(a, b) {
  return !(a[2] < b[0] || a[0] > b[2] || a[3] < b[1] || a[1] > b[3]);
}

function normalizeRing(rawRing) {
  if (!Array.isArray(rawRing) || rawRing.length < 3) return null;
  const ring = [];
  for (let i = 0; i < rawRing.length; i++) {
    const pt = rawRing[i];
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lng = Number(pt[0]);
    const lat = Number(pt[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    ring.push([lng, lat]);
  }
  if (ring.length < 3) return null;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return ring.length >= 4 ? ring : null;
}

function collectPolygonsFromGeometry(geometry, out) {
  if (!geometry || typeof geometry !== 'object') return;
  if (geometry.type === 'Polygon' && Array.isArray(geometry.coordinates)) {
    const rings = geometry.coordinates.map(normalizeRing).filter(Boolean);
    if (rings.length > 0) out.push(rings);
  } else if (geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates)) {
    for (const polyCoords of geometry.coordinates) {
      if (!Array.isArray(polyCoords)) continue;
      const rings = polyCoords.map(normalizeRing).filter(Boolean);
      if (rings.length > 0) out.push(rings);
    }
  } else if (geometry.type === 'Feature') {
    collectPolygonsFromGeometry(geometry.geometry, out);
  } else if (geometry.type === 'FeatureCollection' && Array.isArray(geometry.features)) {
    for (const feat of geometry.features) {
      collectPolygonsFromGeometry(feat?.geometry, out);
    }
  }
}

/**
 * Normalizes Polygon / MultiPolygon / Feature / FeatureCollection into precomputed
 * polygon entries with bboxes. Returns null if no valid polygon ring exists.
 */
export function normalizeBoundaryPolygons(geojson) {
  const rawPolygons = [];
  collectPolygonsFromGeometry(geojson, rawPolygons);
  if (rawPolygons.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const polygons = rawPolygons.map((rings) => {
    const bbox = computeRingBbox(rings[0]);
    if (bbox[0] < minX) minX = bbox[0];
    if (bbox[1] < minY) minY = bbox[1];
    if (bbox[2] > maxX) maxX = bbox[2];
    if (bbox[3] > maxY) maxY = bbox[3];
    return { rings, bbox };
  });

  if (!Number.isFinite(minX) || minX >= maxX || minY >= maxY) return null;
  return { polygons, bbox: [minX, minY, maxX, maxY] };
}

function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function pointInPolygon(x, y, poly) {
  const { rings, bbox } = poly;
  if (x < bbox[0] || x > bbox[2] || y < bbox[1] || y > bbox[3]) return false;
  if (!pointInRing(x, y, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(x, y, rings[i])) return false;
  }
  return true;
}

export function pointInMultiPolygon(x, y, polygons) {
  for (let i = 0; i < polygons.length; i++) {
    if (pointInPolygon(x, y, polygons[i])) return true;
  }
  return false;
}

function segmentIntersectionT(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < EPS) return null;
  const qpx = cx - ax;
  const qpy = cy - ay;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t > EPS && t < 1 - EPS && u >= -EPS && u <= 1 + EPS) {
    return t;
  }
  return null;
}

function segmentIntersectsSegment(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax;
  const ry = by - ay;
  const sx = dx - cx;
  const sy = dy - cy;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) < EPS) return false;
  const qpx = cx - ax;
  const qpy = cy - ay;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  return t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS;
}

function doesRingEdgeCrossBbox(ring, bbox) {
  const [minX, minY, maxX, maxY] = bbox;
  const edges = [
    [minX, minY, maxX, minY],
    [maxX, minY, maxX, maxY],
    [maxX, maxY, minX, maxY],
    [minX, maxY, minX, minY],
  ];
  for (let i = 0; i < ring.length - 1; i++) {
    const ax = ring[i][0];
    const ay = ring[i][1];
    const bx = ring[i + 1][0];
    const by = ring[i + 1][1];
    for (let e = 0; e < 4; e++) {
      if (segmentIntersectsSegment(ax, ay, bx, by, edges[e][0], edges[e][1], edges[e][2], edges[e][3])) {
        return true;
      }
    }
  }
  return false;
}

function doesTileBboxIntersectPolygon(tileBbox, poly) {
  if (!bboxesOverlap(tileBbox, poly.bbox)) return false;
  const [west, south, east, north] = tileBbox;

  // 1. Any outer polygon vertex inside tile bbox
  const outer = poly.rings[0];
  for (let i = 0; i < outer.length - 1; i++) {
    const px = outer[i][0];
    const py = outer[i][1];
    if (px >= west && px <= east && py >= south && py <= north) return true;
  }

  // 2. Any tile corner inside the polygon (outer minus holes)
  const corners = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
  ];
  for (let c = 0; c < 4; c++) {
    if (pointInPolygon(corners[c][0], corners[c][1], poly)) return true;
  }

  // 3. Any outer edge crossing any tile bbox edge
  if (doesRingEdgeCrossBbox(outer, tileBbox)) return true;

  // Also check if tile bbox contains a corner touching an edge of a hole-free span
  return false;
}

/**
 * Exact check for whether tile (z, x, y) touches the active district MultiPolygon.
 * Avoids fetching corner tiles that overlap the rectangular bbox without touching the outline.
 */
export function doesTileIntersectBoundary(z, x, y, normalizedBoundary) {
  if (!normalizedBoundary || !Array.isArray(normalizedBoundary.polygons)) return false;
  const tileBbox = tileToLngLatBounds(z, x, y);
  if (!bboxesOverlap(tileBbox, normalizedBoundary.bbox)) return false;
  for (let i = 0; i < normalizedBoundary.polygons.length; i++) {
    if (doesTileBboxIntersectPolygon(tileBbox, normalizedBoundary.polygons[i])) {
      return true;
    }
  }
  return false;
}

export function projectBoundaryToTile(normalizedBoundary, z, x, y, extent = DEFAULT_EXTENT) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const polygons = normalizedBoundary.polygons.map((poly) => {
    const rings = poly.rings.map((ring) =>
      ring.map(([lng, lat]) => lngLatToTileXY(lng, lat, z, x, y, extent))
    );
    const bbox = computeRingBbox(rings[0]);
    if (bbox[0] < minX) minX = bbox[0];
    if (bbox[1] < minY) minY = bbox[1];
    if (bbox[2] > maxX) maxX = bbox[2];
    if (bbox[3] > maxY) maxY = bbox[3];
    return { rings, bbox };
  });

  return { polygons, bbox: [minX, minY, maxX, maxY] };
}

/**
 * True only if the entire tile including its vector-tile buffer sits strictly inside
 * one district polygon without crossing any outer ring or hole ring.
 */
export function isProjectedTileStrictlyInside(projectedBoundary, extent = DEFAULT_EXTENT, bufferPx = FAST_ACCEPT_BUFFER_PX) {
  const box = [-bufferPx, -bufferPx, extent + bufferPx, extent + bufferPx];
  const corners = [
    [box[0], box[1]],
    [box[2], box[1]],
    [box[2], box[3]],
    [box[0], box[3]],
  ];

  for (let p = 0; p < projectedBoundary.polygons.length; p++) {
    const poly = projectedBoundary.polygons[p];
    if (!bboxesOverlap(box, poly.bbox)) continue;
    let allCornersInside = true;
    for (let c = 0; c < 4; c++) {
      if (!pointInPolygon(corners[c][0], corners[c][1], poly)) {
        allCornersInside = false;
        break;
      }
    }
    if (!allCornersInside) continue;
    let anyEdgeCrosses = false;
    for (let r = 0; r < poly.rings.length; r++) {
      if (doesRingEdgeCrossBbox(poly.rings[r], box)) {
        anyEdgeCrosses = true;
        break;
      }
    }
    if (!anyEdgeCrosses) return true;
  }
  return false;
}

function roundLineDedupe(points) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const rx = Math.round(points[i][0]);
    const ry = Math.round(points[i][1]);
    if (out.length === 0 || out[out.length - 1][0] !== rx || out[out.length - 1][1] !== ry) {
      out.push([rx, ry]);
    }
  }
  return out.length >= 2 ? out : null;
}

/**
 * Clips a polyline [[x, y], ...] against projected MultiPolygon (with holes).
 * Returns an array of clipped polylines (integer coords for MVT encoding).
 */
export function clipPolylineToMultiPolygon(line, projectedBoundary, { round = true } = {}) {
  if (!Array.isArray(line) || line.length < 2) return [];
  const { polygons, bbox: totalBbox } = projectedBoundary;
  const chains = [];
  let activeChain = null;

  for (let i = 0; i < line.length - 1; i++) {
    const ax = line[i][0];
    const ay = line[i][1];
    const bx = line[i + 1][0];
    const by = line[i + 1][1];
    const segBbox = [
      Math.min(ax, bx),
      Math.min(ay, by),
      Math.max(ax, bx),
      Math.max(ay, by),
    ];

    if (!bboxesOverlap(segBbox, totalBbox)) {
      activeChain = null;
      continue;
    }

    const ts = [0, 1];
    for (let p = 0; p < polygons.length; p++) {
      const poly = polygons[p];
      if (!bboxesOverlap(segBbox, poly.bbox)) continue;
      for (let r = 0; r < poly.rings.length; r++) {
        const ring = poly.rings[r];
        for (let e = 0; e < ring.length - 1; e++) {
          const t = segmentIntersectionT(
            ax,
            ay,
            bx,
            by,
            ring[e][0],
            ring[e][1],
            ring[e + 1][0],
            ring[e + 1][1]
          );
          if (t !== null) ts.push(t);
        }
      }
    }

    ts.sort((u, v) => u - v);
    const uniqueTs = [ts[0]];
    for (let k = 1; k < ts.length; k++) {
      if (ts[k] - uniqueTs[uniqueTs.length - 1] > EPS) {
        uniqueTs.push(ts[k]);
      }
    }

    for (let k = 0; k < uniqueTs.length - 1; k++) {
      const t0 = uniqueTs[k];
      const t1 = uniqueTs[k + 1];
      if (t1 - t0 <= EPS) continue;
      const tMid = (t0 + t1) / 2;
      const mx = ax + (bx - ax) * tMid;
      const my = ay + (by - ay) * tMid;

      if (pointInMultiPolygon(mx, my, polygons)) {
        const p0 = [ax + (bx - ax) * t0, ay + (by - ay) * t0];
        const p1 = [ax + (bx - ax) * t1, ay + (by - ay) * t1];
        if (
          activeChain &&
          Math.abs(activeChain[activeChain.length - 1][0] - p0[0]) < 1e-6 &&
          Math.abs(activeChain[activeChain.length - 1][1] - p0[1]) < 1e-6
        ) {
          activeChain.push(p1);
        } else {
          activeChain = [p0, p1];
          chains.push(activeChain);
        }
      } else {
        activeChain = null;
      }
    }
  }

  if (!round) return chains;
  return chains.map(roundLineDedupe).filter(Boolean);
}

function cleanPrimitiveTags(properties) {
  const tags = {};
  if (!properties || typeof properties !== 'object') return tags;
  for (const [key, value] of Object.entries(properties)) {
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      tags[key] = value;
    }
  }
  return tags;
}

/**
 * Decodes an MVT traffic tile, clips every LineString/MultiLineString in `sourceLayer`
 * to the active district MultiPolygon, and re-encodes to PBF bytes.
 * Fails closed: returns an empty Uint8Array(0) on any invalid input or error.
 */
export function clipTrafficTileBytes(
  rawBytes,
  z,
  x,
  y,
  normalizedBoundary,
  sourceLayer = 'Traffic flow'
) {
  try {
    if (!rawBytes || rawBytes.byteLength === 0) return new Uint8Array(0);
    if (!normalizedBoundary || !Array.isArray(normalizedBoundary.polygons)) {
      return new Uint8Array(0);
    }

    const input = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
    const tile = new VectorTile(new PbfReader(input));
    const layer = tile.layers[sourceLayer];
    if (!layer || layer.length === 0) return new Uint8Array(0);

    const extent = layer.extent || DEFAULT_EXTENT;
    const projectedBoundary = projectBoundaryToTile(normalizedBoundary, z, x, y, extent);

    // Avoid decoding/re-encoding when the entire buffered tile lies strictly inside one polygon.
    if (isProjectedTileStrictlyInside(projectedBoundary, extent)) {
      return input.slice();
    }

    const clippedFeatures = [];
    for (let i = 0; i < layer.length; i++) {
      const feature = layer.feature(i);
      if (feature.type !== 2) continue; // Only clip LineString/MultiLineString traffic lines
      const geom = feature.loadGeometry();
      const clippedRings = [];
      for (let r = 0; r < geom.length; r++) {
        const line = geom[r].map((pt) => [pt.x, pt.y]);
        const pieces = clipPolylineToMultiPolygon(line, projectedBoundary, { round: true });
        for (let c = 0; c < pieces.length; c++) {
          clippedRings.push(pieces[c]);
        }
      }
      if (clippedRings.length === 0) continue;
      clippedFeatures.push({
        type: 2,
        ...(feature.id !== undefined ? { id: feature.id } : {}),
        tags: cleanPrimitiveTags(feature.properties),
        geometry: clippedRings,
      });
    }

    if (clippedFeatures.length === 0) return new Uint8Array(0);
    return fromGeojsonVt(
      {
        [sourceLayer]: {
          features: clippedFeatures,
        },
      },
      { version: 2, extent }
    );
  } catch {
    return new Uint8Array(0);
  }
}
