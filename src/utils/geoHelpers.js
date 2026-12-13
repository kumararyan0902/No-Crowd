/**
 * Computes [south, west, north, east] bounding box from a GeoJSON Geometry or Feature.
 */
export function getBoundingBox(geojson) {
  const geometry = geojson?.type === 'Feature' ? geojson.geometry : geojson;
  if (!geometry || !geometry.coordinates) return null;

  let south = 90;
  let north = -90;
  let west = 180;
  let east = -180;

  function scanCoords(coords) {
    if (!Array.isArray(coords)) return;
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const [lng, lat] = coords;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      return;
    }
    for (const child of coords) {
      scanCoords(child);
    }
  }

  scanCoords(geometry.coordinates);
  if (south > north || west > east) return null;
  return [south, west, north, east];
}

function pointInRing(lng, lat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygonCoords(lng, lat, rings) {
  if (!Array.isArray(rings) || rings.length === 0) return false;
  if (!pointInRing(lng, lat, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lng, lat, rings[i])) return false;
  }
  return true;
}

/**
 * Checks whether (lat, lng) lies inside a GeoJSON Polygon or MultiPolygon.
 */
export function isPointInGeoJson(lat, lng, geojson) {
  const geometry = geojson?.type === 'Feature' ? geojson.geometry : geojson;
  if (!geometry) return true;

  if (geometry.type === 'Polygon') {
    return pointInPolygonCoords(lng, lat, geometry.coordinates);
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((poly) => pointInPolygonCoords(lng, lat, poly));
  }
  return true;
}

/**
 * Creates a smooth circular GeoJSON Polygon around (lat, lng) as fallback if Nominatim omits boundary geometry.
 */
export function createFallbackPolygon(lat, lng, radiusKm = 14, steps = 36) {
  const coords = [];
  const latDeg = radiusKm / 111.32;
  const lngDeg = radiusKm / (111.32 * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));

  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    coords.push([
      Number((lng + Math.cos(theta) * lngDeg).toFixed(5)),
      Number((lat + Math.sin(theta) * latDeg).toFixed(5)),
    ]);
  }

  return {
    type: 'Polygon',
    coordinates: [coords],
  };
}

/**
 * Builds an inverted world-covering GeoJSON Polygon with inner holes for the active district.
 * Everything outside the district boundary is dimmed into shadow.
 */
export function buildInvertedMaskGeoJson(geojson) {
  const geometry = geojson?.type === 'Feature' ? geojson.geometry : geojson;
  if (!geometry) return null;

  const worldOuterRing = [
    [-180, -85],
    [180, -85],
    [180, 85],
    [-180, 85],
    [-180, -85],
  ];

  const holes = [];
  if (geometry.type === 'Polygon' && Array.isArray(geometry.coordinates?.[0])) {
    holes.push(geometry.coordinates[0]);
  } else if (geometry.type === 'MultiPolygon' && Array.isArray(geometry.coordinates)) {
    for (const poly of geometry.coordinates) {
      if (Array.isArray(poly?.[0])) {
        holes.push(poly[0]);
      }
    }
  }

  if (holes.length === 0) return null;

  return {
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [worldOuterRing, ...holes],
    },
  };
}

/**
 * Alias for inverted world-covering Polygon mask supporting Polygon and MultiPolygon boundaries.
 */
export function buildInvertedMask(boundaryGeoJson) {
  const geometry =
    boundaryGeoJson?.type === 'Feature' ? boundaryGeoJson.geometry : boundaryGeoJson;
  if (!geometry || (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon')) {
    return null;
  }
  return buildInvertedMaskGeoJson(boundaryGeoJson);
}

/**
 * Computes great-circle Haversine distance in kilometers between two lat/lng points.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
