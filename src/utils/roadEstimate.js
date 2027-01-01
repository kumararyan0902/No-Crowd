/**
 * Deterministic, pure estimator for past/future road traffic colours using
 * stored OSM road shapes and district place crowd scores.
 *
 * Hard rules:
 * - Zero randomness; same inputs always produce identical output.
 * - Never derived from or dependent on TomTom data.
 * - Red ("Super Packed") is reserved exclusively for pieces near a Super Packed mega event.
 * - Missing weather/holiday/event data contributes 0 boost (never invented).
 */

import { haversineKm } from './geoHelpers.js';
import {
  buildEstimatedTrafficPaintProps,
  DEFAULT_TRAFFIC_BACKGROUNDS,
  isTrafficEligibleCategory,
  isCurrentKolkataDateAndHour,
  parseSelectedHour24,
  TRAFFIC_MIN_ZOOM,
} from './trafficLayer.js';

export const ESTIMATED_TRAFFIC_SOURCE_ID = 'estimated-traffic-source';
export const ESTIMATED_TRAFFIC_LAYER_IDS = [
  'estimated-traffic-calm',
  'estimated-traffic-moderate',
  'estimated-traffic-busy',
  'estimated-traffic-super-packed',
];

const ESTIMATED_BAND_LEVELS = [
  { id: ESTIMATED_TRAFFIC_LAYER_IDS[0], level: 'Calm' },
  { id: ESTIMATED_TRAFFIC_LAYER_IDS[1], level: 'Moderate' },
  { id: ESTIMATED_TRAFFIC_LAYER_IDS[2], level: 'Busy' },
  { id: ESTIMATED_TRAFFIC_LAYER_IDS[3], level: 'Super Packed' },
];

/**
 * Applies theme paint properties and visibility to any existing estimated road layers.
 * Reads background color from the given theme (not a ref).
 */
export function applyEstimatedRoadTheme(
  map,
  theme,
  { mapBackgroundColor, visible = true } = {}
) {
  if (!map) return;
  const bg =
    mapBackgroundColor ||
    (theme === 'minimal'
      ? DEFAULT_TRAFFIC_BACKGROUNDS.minimal
      : DEFAULT_TRAFFIC_BACKGROUNDS.brutalist);
  const paint = buildEstimatedTrafficPaintProps(theme, bg);
  const visibility = visible ? 'visible' : 'none';

  for (const band of ESTIMATED_BAND_LEVELS) {
    if (!map.getLayer(band.id)) continue;
    map.setPaintProperty(band.id, 'line-color', paint.bandColors[band.level]);
    map.setPaintProperty(band.id, 'line-opacity', paint.lineOpacity);
    map.setPaintProperty(band.id, 'line-width', paint.lineWidth);
    if (typeof map.setLayoutProperty === 'function') {
      map.setLayoutProperty(band.id, 'visibility', visibility);
    }
  }
}

export const ESTIMATED_LEVEL_MIN_ZOOM = {
  major: TRAFFIC_MIN_ZOOM,
  primary: TRAFFIC_MIN_ZOOM,
  secondary: 11,
  tertiary: 12,
};

/**
 * Single commented constants object holding every weight for easy tuning.
 */
export const ROAD_ESTIMATE_WEIGHTS = {
  // Target length in meters when splitting roads into uniform pieces.
  pieceLengthMeters: 300,
  // Radius in meters within which nearby places influence a road piece.
  placeInfluenceRadiusMeters: 400,
  // Spatial grid cell size in degrees (~440 m at Indian latitudes).
  gridCellDeg: 0.004,

  // Base congestion score by OSM road level (0-100 scale).
  baseByLevel: {
    major: 34,
    primary: 30,
    secondary: 22,
    tertiary: 16,
  },

  // Hour-of-day multiplier applied to baseByLevel (0..23 IST).
  // Quiet overnight, morning peak (8-10), midday dip, evening peak (17-20).
  hourCurve: [
    0.22, // 00
    0.18, // 01
    0.16, // 02
    0.16, // 03
    0.22, // 04
    0.35, // 05
    0.58, // 06
    0.85, // 07
    1.18, // 08 (morning peak)
    1.30, // 09 (morning peak)
    1.12, // 10
    0.92, // 11
    0.88, // 12
    0.90, // 13
    0.88, // 14
    0.95, // 15
    1.12, // 16
    1.35, // 17 (evening peak)
    1.42, // 18 (evening peak)
    1.32, // 19 (evening peak)
    1.05, // 20
    0.78, // 21
    0.52, // 22
    0.32, // 23
  ],

  // Day-of-week multiplier applied to base * hour.
  dayTypeMultiplier: {
    weekday: 1.0,
    saturday: 0.92,
    sunday: 0.80,
  },

  // Additive boosts (only applied when nearby place scores do NOT already include them).
  holidayBoost: 10,
  megaEventBoost: 18,

  // Rain boost by hourly rainfall (mm), only when real weather data exists.
  rainLightMm: 0.5,
  rainModerateMm: 2.5,
  rainHeavyMm: 7.5,
  rainBoostLight: 5,
  rainBoostModerate: 11,
  rainBoostHeavy: 17,

  // How strongly the distance-weighted nearby place crowd score pulls the road piece.
  placeBlendWeight: 0.55,

  // Score thresholds for non-Super-Packed pieces.
  moderateThreshold: 35,
  busyThreshold: 60,
  // Cap for pieces NOT near a Super Packed mega event (so red never appears without one).
  nonMegaEventMaxScore: 84,
};

/**
 * Show estimated traffic only for district view, eligible category, >= min zoom,
 * and when the selected IST date+hour is NOT the current real IST date+hour.
 */
export function shouldShowEstimatedTrafficLayer({
  viewMode,
  isStyleReady,
  activeChip,
  zoom,
  selectedDate,
  selectedTime,
  now = new Date(),
}) {
  if (viewMode !== 'district' || !isStyleReady) return false;
  if (!isTrafficEligibleCategory(activeChip)) return false;
  if (!Number.isFinite(zoom) || zoom < TRAFFIC_MIN_ZOOM) return false;
  if (!selectedDate || !selectedTime) return false;
  return !isCurrentKolkataDateAndHour(selectedDate, selectedTime, now);
}

export function getDayType(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) return 'weekday';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const dow = d.getUTCDay();
  if (dow === 0) return 'sunday';
  if (dow === 6) return 'saturday';
  return 'weekday';
}

export function getRainBoost(rainMm) {
  const r = Number(rainMm);
  if (!Number.isFinite(r) || r <= 0) return 0;
  if (r >= ROAD_ESTIMATE_WEIGHTS.rainHeavyMm) return ROAD_ESTIMATE_WEIGHTS.rainBoostHeavy;
  if (r >= ROAD_ESTIMATE_WEIGHTS.rainModerateMm) return ROAD_ESTIMATE_WEIGHTS.rainBoostModerate;
  if (r >= ROAD_ESTIMATE_WEIGHTS.rainLightMm) return ROAD_ESTIMATE_WEIGHTS.rainBoostLight;
  return 0;
}

/**
 * Splits a LineString coordinate array ([[lng, lat], ...]) into pieces of roughly
 * targetMeters, preserving exact start/end and shared split endpoints so zero gaps appear.
 */
export function splitRoadIntoPieces(coords = [], targetMeters = ROAD_ESTIMATE_WEIGHTS.pieceLengthMeters) {
  if (!Array.isArray(coords) || coords.length < 2) return [];
  const pieces = [];
  let current = [coords[0]];
  let accumM = 0;

  for (let i = 0; i < coords.length - 1; i++) {
    let p0 = coords[i];
    const p1 = coords[i + 1];
    let segLenM = haversineKm(p0[1], p0[0], p1[1], p1[0]) * 1000;
    if (!Number.isFinite(segLenM) || segLenM <= 0) continue;

    while (accumM + segLenM >= targetMeters) {
      const needM = targetMeters - accumM;
      const t = Math.max(0, Math.min(1, needM / segLenM));
      const splitPt = [
        p0[0] + (p1[0] - p0[0]) * t,
        p0[1] + (p1[1] - p0[1]) * t,
      ];
      current.push(splitPt);
      if (current.length >= 2) {
        pieces.push(current);
      }
      // Re-anchor next piece to the EXACT same split point.
      current = [splitPt];
      accumM = 0;
      p0 = splitPt;
      segLenM -= needM;
      if (segLenM < 1e-6) break;
    }

    const last = current[current.length - 1];
    if (last[0] !== p1[0] || last[1] !== p1[1]) {
      current.push(p1);
      accumM += segLenM;
    }
  }

  if (current.length >= 2) {
    pieces.push(current);
  }
  return pieces;
}

function cellKey(cx, cy) {
  return `${cx}:${cy}`;
}

/**
 * Precomputes ~300 m road pieces and a spatial grid of places once per district.
 */
export function precomputeRoadPieces(roadsGeoJson, places = []) {
  const features = Array.isArray(roadsGeoJson?.features) ? roadsGeoJson.features : [];
  const cellDeg = ROAD_ESTIMATE_WEIGHTS.gridCellDeg;
  const radiusM = ROAD_ESTIMATE_WEIGHTS.placeInfluenceRadiusMeters;
  const radiusKm = radiusM / 1000;

  const grid = new Map();
  const validPlaces = [];
  for (let i = 0; i < places.length; i++) {
    const p = places[i];
    const lat = Number(p?.lat);
    const lng = Number(p?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const idx = validPlaces.length;
    validPlaces.push(p);
    const cx = Math.floor(lng / cellDeg);
    const cy = Math.floor(lat / cellDeg);
    const key = cellKey(cx, cy);
    let bucket = grid.get(key);
    if (!bucket) {
      bucket = [];
      grid.set(key, bucket);
    }
    bucket.push(idx);
  }

  const pieces = [];
  for (const feat of features) {
    if (!feat || feat.geometry?.type !== 'LineString') continue;
    const coords = feat.geometry.coordinates;
    const level = feat.properties?.level || 'tertiary';
    const name = feat.properties?.name || '';
    const roadClass = feat.properties?.roadClass || '';
    const split = splitRoadIntoPieces(coords, ROAD_ESTIMATE_WEIGHTS.pieceLengthMeters);

    for (const seg of split) {
      const midIdx = Math.floor(seg.length / 2);
      const mid = seg[midIdx];
      const cx = Math.floor(mid[0] / cellDeg);
      const cy = Math.floor(mid[1] / cellDeg);

      const neighbors = [];
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get(cellKey(cx + dx, cy + dy));
          if (!bucket) continue;
          for (const pIdx of bucket) {
            const p = validPlaces[pIdx];
            const distM = haversineKm(mid[1], mid[0], Number(p.lat), Number(p.lng)) * 1000;
            if (distM <= radiusM) {
              const weight = Math.max(0.05, 1 - distM / radiusM);
              neighbors.push({ pIdx, weight });
            }
          }
        }
      }

      pieces.push({
        coords: seg,
        level,
        name,
        roadClass,
        minZoom: ESTIMATED_LEVEL_MIN_ZOOM[level] ?? TRAFFIC_MIN_ZOOM,
        neighbors,
      });
    }
  }

  return { pieces, places: validPlaces, radiusKm };
}

/**
 * Scores precomputed road pieces into a GeoJSON FeatureCollection for the given date & time.
 * Set `placeScoresIncludeBoosts: true` (default) when nearby place scores already contain
 * holiday, rain, and mega-event boosts so none are counted twice.
 */
export function scoreRoadPieces(
  precomputed,
  {
    selectedDate,
    selectedTime,
    hasHoliday = false,
    hasMegaEvent = false,
    rainMm = null,
    placeScoresIncludeBoosts = true,
  } = {}
) {
  const pieces = precomputed?.pieces;
  const places = precomputed?.places || [];
  if (!Array.isArray(pieces) || pieces.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }

  const hour24 = parseSelectedHour24(selectedTime) ?? 12;
  const hourMult = ROAD_ESTIMATE_WEIGHTS.hourCurve[hour24] ?? 1.0;
  const dayMult = ROAD_ESTIMATE_WEIGHTS.dayTypeMultiplier[getDayType(selectedDate)] ?? 1.0;
  const rainBoost = getRainBoost(rainMm);
  const holidayBoost = hasHoliday ? ROAD_ESTIMATE_WEIGHTS.holidayBoost : 0;
  const eventBoost = hasMegaEvent ? ROAD_ESTIMATE_WEIGHTS.megaEventBoost : 0;

  const features = new Array(pieces.length);
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const base = ROAD_ESTIMATE_WEIGHTS.baseByLevel[piece.level] ?? ROAD_ESTIMATE_WEIGHTS.baseByLevel.tertiary;
    let raw = base * hourMult * dayMult;

    let nearSuperPacked = false;
    let hasNearbyPlace = false;
    if (piece.neighbors.length > 0) {
      let wSum = 0;
      let sSum = 0;
      for (let j = 0; j < piece.neighbors.length; j++) {
        const { pIdx, weight } = piece.neighbors[j];
        const p = places[pIdx];
        const pScore = Number(p?.timeScore ?? p?.crowd_score ?? p?.base_crowd_score);
        if (Number.isFinite(pScore)) {
          wSum += weight;
          sSum += pScore * weight;
          hasNearbyPlace = true;
        }
        if (p?.level === 'Super Packed' || p?.megaEvent?.isSuperPacked) {
          nearSuperPacked = true;
        }
      }
      if (wSum > 0) {
        const avgPlaceScore = sSum / wSum;
        const bw = ROAD_ESTIMATE_WEIGHTS.placeBlendWeight;
        raw = raw * (1 - bw) + avgPlaceScore * bw;
      }
    }

    // Never double-count holiday, rain, or event boosts already present in nearby place scores.
    if (!placeScoresIncludeBoosts || !hasNearbyPlace) {
      raw += holidayBoost + eventBoost + rainBoost;
    }

    let score = Math.max(0, Math.min(100, Math.round(raw)));
    let level;
    if (nearSuperPacked) {
      level = 'Super Packed';
      score = Math.max(score, 85);
    } else {
      score = Math.min(score, ROAD_ESTIMATE_WEIGHTS.nonMegaEventMaxScore);
      if (score >= ROAD_ESTIMATE_WEIGHTS.busyThreshold) {
        level = 'Busy';
      } else if (score >= ROAD_ESTIMATE_WEIGHTS.moderateThreshold) {
        level = 'Moderate';
      } else {
        level = 'Calm';
      }
    }

    features[i] = {
      type: 'Feature',
      properties: {
        name: piece.name,
        roadClass: piece.roadClass,
        roadLevel: piece.level,
        minZoom: piece.minZoom,
        score,
        level,
      },
      geometry: {
        type: 'LineString',
        coordinates: piece.coords,
      },
    };
  }

  return { type: 'FeatureCollection', features };
}

function roundCoordKey(coord) {
  return `${Number(coord[0]).toFixed(6)},${Number(coord[1]).toFixed(6)}`;
}

/**
 * Pure function that joins touching estimated road LineString segments.
 * - Groups by the same roadClass AND the same traffic level.
 * - Joins only when endpoints match after rounding to 6 decimals.
 * - Joins only when exactly 2 segment endpoints in that group meet at a vertex.
 * - Reverses a segment if needed to keep coordinate order continuous.
 * - Never invents points or bridges a distance gap.
 * - Preserves all properties used by filters and styles.
 */
export function joinEstimatedRoadSegments(geojson) {
  const features = Array.isArray(geojson?.features) ? geojson.features : [];
  if (features.length === 0) {
    return { type: 'FeatureCollection', features: [] };
  }

  const groups = new Map();
  const passthrough = [];

  for (const feat of features) {
    if (
      !feat ||
      feat.geometry?.type !== 'LineString' ||
      !Array.isArray(feat.geometry.coordinates) ||
      feat.geometry.coordinates.length < 2
    ) {
      passthrough.push(feat);
      continue;
    }
    const roadClass = feat.properties?.roadClass ?? '';
    const level = feat.properties?.level ?? '';
    const gKey = `${roadClass}\0${level}`;
    let list = groups.get(gKey);
    if (!list) {
      list = [];
      groups.set(gKey, list);
    }
    list.push(feat);
  }

  const result = [...passthrough];

  for (const groupFeatures of groups.values()) {
    // Map vertexKey -> array of { segIdx, isStart }
    const adjacency = new Map();
    const used = new Array(groupFeatures.length).fill(false);

    for (let i = 0; i < groupFeatures.length; i++) {
      const coords = groupFeatures[i].geometry.coordinates;
      const startKey = roundCoordKey(coords[0]);
      const endKey = roundCoordKey(coords[coords.length - 1]);

      if (!adjacency.has(startKey)) adjacency.set(startKey, []);
      adjacency.get(startKey).push({ segIdx: i, isStart: true });

      if (endKey !== startKey) {
        if (!adjacency.has(endKey)) adjacency.set(endKey, []);
        adjacency.get(endKey).push({ segIdx: i, isStart: false });
      }
    }

    const canJoinAt = (key) => {
      const list = adjacency.get(key);
      return list && list.length === 2;
    };

    const nextUnusedAt = (key, currentIdx) => {
      const list = adjacency.get(key);
      if (!list || list.length !== 2) return null;
      const other = list[0].segIdx === currentIdx ? list[1] : list[0];
      if (used[other.segIdx]) return null;
      return other;
    };

    for (let i = 0; i < groupFeatures.length; i++) {
      if (used[i]) continue;
      used[i] = true;

      const baseProps = { ...groupFeatures[i].properties };
      let chain = groupFeatures[i].geometry.coordinates.slice();

      // Extend forward from the end of chain
      let tailIdx = i;
      while (true) {
        const endKey = roundCoordKey(chain[chain.length - 1]);
        if (!canJoinAt(endKey)) break;
        const next = nextUnusedAt(endKey, tailIdx);
        if (!next) break;
        used[next.segIdx] = true;
        const nextCoords = groupFeatures[next.segIdx].geometry.coordinates;
        const oriented = next.isStart ? nextCoords : nextCoords.slice().reverse();
        chain.push(...oriented.slice(1));
        tailIdx = next.segIdx;
      }

      // Extend backward from the start of chain
      let headIdx = i;
      while (true) {
        const startKey = roundCoordKey(chain[0]);
        if (!canJoinAt(startKey)) break;
        const prev = nextUnusedAt(startKey, headIdx);
        if (!prev) break;
        used[prev.segIdx] = true;
        const prevCoords = groupFeatures[prev.segIdx].geometry.coordinates;
        // If prev meets chain's start at prev's end, keep order; otherwise reverse prev.
        const oriented = prev.isStart ? prevCoords.slice().reverse() : prevCoords;
        chain = [...oriented.slice(0, -1), ...chain];
        headIdx = prev.segIdx;
      }

      result.push({
        type: 'Feature',
        properties: baseProps,
        geometry: {
          type: 'LineString',
          coordinates: chain,
        },
      });
    }
  }

  return { type: 'FeatureCollection', features: result };
}
