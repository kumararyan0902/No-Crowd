/**
 * Encoded polyline (5-decimal default) <-> GeoJSON [lng, lat] coordinate helpers.
 */

function encodeSigned(value) {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = '';
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  out += String.fromCharCode(v + 63);
  return out;
}

export function encodePolyline(coords = [], precision = 5) {
  const scale = 10 ** precision;
  let out = '';
  let prevLat = 0;
  let prevLng = 0;
  for (const [lng, lat] of coords) {
    const latI = Math.round(lat * scale);
    const lngI = Math.round(lng * scale);
    out += encodeSigned(latI - prevLat);
    out += encodeSigned(lngI - prevLng);
    prevLat = latI;
    prevLng = lngI;
  }
  return out;
}

export function decodePolyline(encoded, precision = 5) {
  if (!encoded || typeof encoded !== 'string') return [];
  const scale = 10 ** precision;
  const coords = [];
  let idx = 0;
  let lat = 0;
  let lng = 0;

  while (idx < encoded.length) {
    for (let isLng = 0; isLng < 2; isLng++) {
      let shift = 0;
      let result = 0;
      let b;
      do {
        if (idx >= encoded.length) return coords;
        b = encoded.charCodeAt(idx++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (isLng) {
        lng += delta;
      } else {
        lat += delta;
      }
    }
    coords.push([lng / scale, lat / scale]);
  }
  return coords;
}
