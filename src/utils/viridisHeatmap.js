/**
 * Reversed Viridis Surface Gradient Heat Map generator and score style mapper.
 * Color ramp transitions smoothly from calm matte green (#76D452) at t = 0.0
 * through emerald, teal, ocean blue, and indigo to deep violet (#7212A6) at t = 1.0.
 */

const PALETTES = {
  minimal: [
    { t: 0.0, rgba: [118, 212, 82, 108] }, // #76D452, alpha 0.42
    { t: 0.18, rgba: [53, 183, 121, 125] }, // #35B779, alpha 0.49
    { t: 0.36, rgba: [33, 145, 140, 148] }, // #21918C, alpha 0.58
    { t: 0.54, rgba: [49, 104, 142, 172] }, // #31688E, alpha 0.67
    { t: 0.72, rgba: [68, 57, 131, 198] }, // #443983, alpha 0.78
    { t: 0.88, rgba: [92, 26, 142, 218] }, // #5C1A8E, alpha 0.85
    { t: 1.0, rgba: [114, 18, 166, 232] }, // #7212A6, alpha 0.91
  ],
  brutalist: [
    { t: 0.0, rgba: [134, 239, 172, 108] }, // #86EFAC, alpha 0.42
    { t: 0.18, rgba: [145, 218, 201, 125] }, // #91DAC9, alpha 0.49
    { t: 0.36, rgba: [156, 197, 230, 148] }, // #9CC5E6, alpha 0.58
    { t: 0.54, rgba: [170, 175, 252, 172] }, // #AAAFFC, alpha 0.67
    { t: 0.72, rgba: [194, 154, 251, 198] }, // #C29AFB, alpha 0.78
    { t: 0.88, rgba: [216, 135, 250, 218] }, // #D887FA, alpha 0.85
    { t: 1.0, rgba: [232, 121, 249, 232] }, // #E879F9, alpha 0.91
  ],
};

const MAX_FIELD_DIM = 320;
const MAX_CLIP_DIM = 1024;
const W_BASE = 0.15;
const V_BASE = 0.04;

function buildViridisLut(stops = PALETTES.brutalist) {
  const lut = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = stops[0];
    let s1 = stops[stops.length - 1];

    for (let k = 0; k < stops.length - 1; k++) {
      if (t >= stops[k].t && t <= stops[k + 1].t) {
        s0 = stops[k];
        s1 = stops[k + 1];
        break;
      }
    }

    const span = s1.t - s0.t;
    const f = span > 0 ? (t - s0.t) / span : 0;
    const offset = i * 4;
    lut[offset] = Math.round(s0.rgba[0] + (s1.rgba[0] - s0.rgba[0]) * f);
    lut[offset + 1] = Math.round(s0.rgba[1] + (s1.rgba[1] - s0.rgba[1]) * f);
    lut[offset + 2] = Math.round(s0.rgba[2] + (s1.rgba[2] - s0.rgba[2]) * f);
    lut[offset + 3] = Math.round(s0.rgba[3] + (s1.rgba[3] - s0.rgba[3]) * f);
  }
  return lut;
}

const VIRIDIS_LUTS = {
  minimal: buildViridisLut(PALETTES.minimal),
  brutalist: buildViridisLut(PALETTES.brutalist),
};

export const VIRIDIS_LUT = VIRIDIS_LUTS.brutalist;

export function getViridisLut(theme = 'brutalist') {
  return VIRIDIS_LUTS[theme] || VIRIDIS_LUTS.brutalist;
}

function rgbToHex(r, g, b) {
  return (
    '#' +
    [r, g, b]
      .map((c) => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Maps a hotspot crowd_score (0-100) to exact Reversed Viridis LUT swatch colors,
 * high-contrast dark-card text colors, pill tint styles, and crowd tier label.
 */
export function getViridisStyleForScore(score, theme = 'brutalist') {
  const lut = getViridisLut(theme);
  const numericScore = Number.isFinite(Number(score)) ? Number(score) : 0;
  const t = Math.min(1, Math.max(0, (numericScore - 15) / 80));
  const offset = Math.round(t * 255) * 4;

  const r = lut[offset];
  const g = lut[offset + 1];
  const b = lut[offset + 2];
  const lutHex = rgbToHex(r, g, b);

  let textHex = '#76D452';
  let label = 'Almost No Crowd';

  if (numericScore >= 85) {
    textHex = '#A855F7';
    label = 'Extreme Crowd';
  } else if (numericScore >= 70) {
    textHex = '#818CF8';
    label = 'Heavy Crowd';
  } else if (numericScore >= 50) {
    textHex = '#38BDF8';
    label = 'Moderate Crowd';
  } else if (numericScore >= 30) {
    textHex = '#2DD4BF';
    label = 'Light Crowd';
  }

  return {
    hex: lutHex,
    dotHex: lutHex,
    textHex,
    badgeBg: `rgba(${r}, ${g}, ${b}, 0.18)`,
    badgeBorder: `rgba(${r}, ${g}, ${b}, 0.45)`,
    label,
  };
}

const latToMercY = (lat) => {
  const clamped = Math.max(-85.051129, Math.min(85.051129, lat));
  const rad = (clamped * Math.PI) / 180;
  return Math.log(Math.tan(Math.PI / 4 + rad / 2));
};

const mercYToLat = (y) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * (180 / Math.PI);

/**
 * Normalizes FeatureCollection, Feature, GeometryCollection, Polygon, or MultiPolygon
 * into a flat array of polygons: [outerRing, ...holeRings][].
 */
export function normalizeGeoJsonPolygons(geojson) {
  const polygons = [];

  function collect(node) {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'FeatureCollection' && Array.isArray(node.features)) {
      for (const feature of node.features) {
        collect(feature);
      }
      return;
    }
    if (node.type === 'Feature') {
      collect(node.geometry);
      return;
    }
    if (node.type === 'GeometryCollection' && Array.isArray(node.geometries)) {
      for (const geom of node.geometries) {
        collect(geom);
      }
      return;
    }
    if (node.type === 'Polygon' && Array.isArray(node.coordinates)) {
      if (Array.isArray(node.coordinates[0]) && node.coordinates[0].length >= 3) {
        polygons.push(node.coordinates);
      }
      return;
    }
    if (node.type === 'MultiPolygon' && Array.isArray(node.coordinates)) {
      for (const poly of node.coordinates) {
        if (Array.isArray(poly) && Array.isArray(poly[0]) && poly[0].length >= 3) {
          polygons.push(poly);
        }
      }
    }
  }

  collect(geojson);
  return polygons;
}

/**
 * Computes padded geographic & Web Mercator bounds for normalized district polygons.
 */
export function computeMercatorBounds(polygons) {
  if (!Array.isArray(polygons) || polygons.length === 0) return null;

  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const poly of polygons) {
    const outerRing = poly[0];
    if (!Array.isArray(outerRing)) continue;
    for (const pt of outerRing) {
      const lng = Number(pt?.[0]);
      const lat = Number(pt?.[1]);
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  }

  if (!Number.isFinite(minLng) || maxLng <= minLng || maxLat <= minLat) {
    return null;
  }

  const padLng = (maxLng - minLng) * 0.01;
  const padLat = (maxLat - minLat) * 0.01;
  minLng -= padLng;
  maxLng += padLng;
  minLat = Math.max(-85.051129, minLat - padLat);
  maxLat = Math.min(85.051129, maxLat + padLat);

  const minMercY = latToMercY(minLat);
  const maxMercY = latToMercY(maxLat);
  const mercW = ((maxLng - minLng) * Math.PI) / 180;
  const mercH = maxMercY - minMercY;
  if (mercW <= 0 || mercH <= 0) return null;

  return {
    minLng,
    maxLng,
    minLat,
    maxLat,
    minMercY,
    maxMercY,
    mercW,
    mercH,
    aspect: mercW / mercH,
  };
}

/**
 * Computes the continuous RGBA scalar field buffer on the fast field grid (max 320px).
 */
export function computeViridisField(bounds, scoredHotspots, theme = 'brutalist') {
  const lut = getViridisLut(theme);
  const { minLng, maxLng, minLat, maxLat, maxMercY, mercH, aspect } = bounds;

  const fieldW = aspect >= 1 ? MAX_FIELD_DIM : Math.max(64, Math.round(MAX_FIELD_DIM * aspect));
  const fieldH = aspect >= 1 ? Math.max(64, Math.round(MAX_FIELD_DIM / aspect)) : MAX_FIELD_DIM;

  const centerLat = (minLat + maxLat) / 2;
  const cosLat = Math.cos((centerLat * Math.PI) / 180);
  const bboxWKm = (maxLng - minLng) * 111.32 * cosLat;
  const bboxHKm = (maxLat - minLat) * 111.32;
  const bboxDiagKm = Math.hypot(bboxWKm, bboxHKm);
  const sigmaBaseKm = Math.min(5.0, Math.max(1.2, bboxDiagKm * 0.055));

  const preparedHotspots = [];
  for (const spot of scoredHotspots || []) {
    const lat = Number(spot?.lat ?? spot?.latitude);
    const lng = Number(spot?.lng ?? spot?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const score = Number(spot?.crowd_score ?? 0);
    const s = Math.min(1, Math.max(0, (score - 15) / 80));
    const sigma = sigmaBaseKm * (0.75 + 0.55 * s);
    const invTwoSigmaSq = 1 / (2 * sigma * sigma);
    const authority = 0.2 + 2.8 * s * s;
    preparedHotspots.push({ lat, lng, s, invTwoSigmaSq, authority });
  }

  const rowLats = new Float64Array(fieldH);
  const colLngs = new Float64Array(fieldW);
  const lngSpan = maxLng - minLng;

  for (let py = 0; py < fieldH; py++) {
    rowLats[py] = mercYToLat(maxMercY - ((py + 0.5) / fieldH) * mercH);
  }
  for (let px = 0; px < fieldW; px++) {
    colLngs[px] = minLng + ((px + 0.5) / fieldW) * lngSpan;
  }

  const data = new Uint8ClampedArray(fieldW * fieldH * 4);
  const baseWeighted = W_BASE * V_BASE;
  const nSpots = preparedHotspots.length;
  const kmPerDegLng = 111.32 * cosLat;

  for (let py = 0; py < fieldH; py++) {
    const rowLat = rowLats[py];
    const rowOffset = py * fieldW * 4;

    for (let px = 0; px < fieldW; px++) {
      const colLng = colLngs[px];
      let weightedSum = baseWeighted;
      let weightTotal = W_BASE;

      for (let i = 0; i < nSpots; i++) {
        const h = preparedHotspots[i];
        const dxKm = (colLng - h.lng) * kmPerDegLng;
        const dyKm = (rowLat - h.lat) * 111.32;
        const distSq = dxKm * dxKm + dyKm * dyKm;
        const scaledDistSq = distSq * h.invTwoSigmaSq;
        if (scaledDistSq > 9) continue;

        const k = Math.exp(-scaledDistSq);
        const w = k * h.authority;
        weightedSum += w * h.s;
        weightTotal += w;
      }

      const v = weightedSum / weightTotal;
      const t = Math.min(1, Math.max(0, (v - 0.04) / 0.88));
      const lutIdx = Math.round(t * 255) * 4;
      const pIdx = rowOffset + px * 4;
      data[pIdx] = lut[lutIdx];
      data[pIdx + 1] = lut[lutIdx + 1];
      data[pIdx + 2] = lut[lutIdx + 2];
      data[pIdx + 3] = lut[lutIdx + 3];
    }
  }

  return { fieldW, fieldH, data };
}

/**
 * Generates a district-clipped Reversed Viridis raster PNG data URL and geographic
 * quad coordinates for a MapLibre 'image' source.
 */
export function generateDistrictViridisHeatmap(boundaryGeoJson, scoredHotspots, theme = 'brutalist') {
  if (typeof document === 'undefined') return null;

  const polygons = normalizeGeoJsonPolygons(boundaryGeoJson);
  if (polygons.length === 0) return null;

  const bounds = computeMercatorBounds(polygons);
  if (!bounds) return null;

  const { minLng, maxLng, minLat, maxLat, maxMercY, mercH, aspect } = bounds;
  const lngSpan = maxLng - minLng;
  const { fieldW, fieldH, data } = computeViridisField(bounds, scoredHotspots, theme);

  // Pass 1: Low-res fast scalar field canvas
  const fieldCanvas = document.createElement('canvas');
  fieldCanvas.width = fieldW;
  fieldCanvas.height = fieldH;
  const fieldCtx = fieldCanvas.getContext('2d');
  if (!fieldCtx) return null;

  const imageData = fieldCtx.createImageData(fieldW, fieldH);
  imageData.data.set(data);
  fieldCtx.putImageData(imageData, 0, 0);

  // Pass 2: High-resolution Web Mercator polygon clip canvas
  const clipW = aspect >= 1 ? MAX_CLIP_DIM : Math.max(64, Math.round(MAX_CLIP_DIM * aspect));
  const clipH = aspect >= 1 ? Math.max(64, Math.round(MAX_CLIP_DIM / aspect)) : MAX_CLIP_DIM;

  const clipCanvas = document.createElement('canvas');
  clipCanvas.width = clipW;
  clipCanvas.height = clipH;
  const ctx = clipCanvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, clipW, clipH);
  ctx.beginPath();

  for (const poly of polygons) {
    for (const ring of poly) {
      if (!Array.isArray(ring) || ring.length < 3) continue;
      for (let i = 0; i < ring.length; i++) {
        const [lng, lat] = ring[i];
        const x = ((lng - minLng) / lngSpan) * clipW;
        const y = ((maxMercY - latToMercY(lat)) / mercH) * clipH;
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.closePath();
    }
  }

  ctx.clip('evenodd');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(fieldCanvas, 0, 0, clipW, clipH);

  return {
    url: clipCanvas.toDataURL('image/png'),
    coordinates: [
      [minLng, maxLat], // top-left
      [maxLng, maxLat], // top-right
      [maxLng, minLat], // bottom-right
      [minLng, minLat], // bottom-left
    ],
  };
}
