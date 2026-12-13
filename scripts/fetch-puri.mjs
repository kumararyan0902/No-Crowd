import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getBoundingBox, isPointInGeoJson } from '../src/utils/geoHelpers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'public', 'data', 'puri-places.json');

const USER_AGENT = 'NoCrowd-PuriTest/1.0 (local dev verification)';

const AMENITY_VALUES = new Set([
  'place_of_worship',
  'marketplace',
  'restaurant',
  'cafe',
  'fast_food',
  'school',
  'college',
  'university',
  'hospital',
  'clinic',
  'bank',
  'atm',
  'pharmacy',
  'bus_station',
  'cinema',
  'fuel',
  'post_office',
  'police',
  'townhall',
]);

const TOURISM_VALUES = new Set(['attraction', 'hotel', 'guest_house', 'museum']);
const RAILWAY_VALUES = new Set(['station', 'halt']);

function classifyPlaceType(tags = {}) {
  if (AMENITY_VALUES.has(tags.amenity)) return tags.amenity;
  if (TOURISM_VALUES.has(tags.tourism)) return tags.tourism;
  if (RAILWAY_VALUES.has(tags.railway)) return tags.railway;
  if (tags.highway === 'bus_stop') return 'bus_stop';
  if (tags.natural === 'beach') return 'beach';
  if (tags.leisure === 'park') return 'park';
  if (typeof tags.shop === 'string' && tags.shop.trim()) return tags.shop.trim();
  return null;
}

async function fetchPuriDistrictBoundary() {
  const params = new URLSearchParams({
    q: 'Puri district, Odisha',
    countrycodes: 'in',
    format: 'json',
    addressdetails: '1',
    polygon_geojson: '1',
    limit: '10',
  });

  const url = `https://nominatim.openstreetmap.org/search?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`Nominatim request failed with HTTP ${res.status} ${res.statusText}`);
  }

  const results = await res.json();
  if (!Array.isArray(results) || results.length === 0) {
    throw new Error('Nominatim returned no results for Puri district, Odisha.');
  }

  const picked = results.find(
    (item) =>
      item?.class === 'boundary' &&
      item?.type === 'administrative' &&
      item?.addresstype === 'state_district' &&
      (item?.geojson?.type === 'Polygon' || item?.geojson?.type === 'MultiPolygon')
  );

  if (!picked) {
    throw new Error(
      `Nominatim did not return an administrative state_district polygon. Candidates: ${JSON.stringify(
        results.map((r) => ({
          osm_type: r.osm_type,
          osm_id: r.osm_id,
          display_name: r.display_name,
          class: r.class,
          type: r.type,
          addresstype: r.addresstype,
          geojson_type: r.geojson?.type,
        }))
      )}`
    );
  }

  return picked;
}

async function fetchOverpassPlaces(bbox) {
  const [south, west, north, east] = bbox;
  const bboxStr = `${south},${west},${north},${east}`;
  const amenityPattern = Array.from(AMENITY_VALUES).join('|');
  const tourismPattern = Array.from(TOURISM_VALUES).join('|');
  const railwayPattern = Array.from(RAILWAY_VALUES).join('|');

  const query = `
[out:json][timeout:90];
(
  nwr["amenity"~"^(${amenityPattern})$"](${bboxStr});
  nwr["shop"](${bboxStr});
  nwr["tourism"~"^(${tourismPattern})$"](${bboxStr});
  nwr["railway"~"^(${railwayPattern})$"](${bboxStr});
  nwr["highway"="bus_stop"](${bboxStr});
  nwr["natural"="beach"](${bboxStr});
  nwr["leisure"="park"](${bboxStr});
);
out center;
`.trim();

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: {
      'User-Agent': USER_AGENT,
      'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      Accept: 'application/json',
    },
    body: `data=${encodeURIComponent(query)}`,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Overpass request failed with HTTP ${res.status}: ${text.slice(0, 300)}`);
  }

  const payload = await res.json();
  if (payload?.remark && /timed out|error/i.test(payload.remark)) {
    throw new Error(`Overpass returned an error remark: ${payload.remark}`);
  }

  const elements = payload?.elements;
  if (!Array.isArray(elements) || elements.length === 0) {
    throw new Error('Overpass returned zero elements.');
  }

  return elements;
}

async function main() {
  const picked = await fetchPuriDistrictBoundary();

  console.log('Picked Nominatim result:');
  console.log(
    JSON.stringify(
      {
        place_id: picked.place_id,
        osm_type: picked.osm_type,
        osm_id: picked.osm_id,
        display_name: picked.display_name,
        class: picked.class,
        type: picked.type,
        addresstype: picked.addresstype,
        boundingbox: picked.boundingbox,
        geojson_type: picked.geojson?.type,
      },
      null,
      2
    )
  );

  const bbox = getBoundingBox(picked.geojson);
  if (!bbox) {
    throw new Error('Could not compute bounding box from Nominatim boundary GeoJSON.');
  }

  const elements = await fetchOverpassPlaces(bbox);
  console.log(`\nRaw Overpass elements in bbox: ${elements.length}`);

  const seenOsmIds = new Set();
  const places = [];

  for (const el of elements) {
    const osmKey = `${el.type}:${el.id}`;
    if (seenOsmIds.has(osmKey)) continue;
    seenOsmIds.add(osmKey);

    const rawLat = el.lat ?? el.center?.lat;
    const rawLng = el.lon ?? el.center?.lon;
    if (rawLat == null || rawLng == null) continue;

    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    if (!isPointInGeoJson(lat, lng, picked.geojson)) continue;

    const tags = el.tags || {};
    const type = classifyPlaceType(tags);
    if (!type) continue;

    const name = typeof tags.name === 'string' && tags.name.trim() ? tags.name.trim() : null;
    const name_en =
      typeof tags['name:en'] === 'string' && tags['name:en'].trim()
        ? tags['name:en'].trim()
        : null;

    places.push({ lat, lng, type, name, name_en });
  }

  if (places.length === 0) {
    throw new Error('No places remained inside the Puri district boundary.');
  }

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(places, null, 2) + '\n', 'utf8');

  console.log(`\nSaved ${places.length} places to ${OUTPUT_PATH}`);
  console.log(`Total places inside boundary: ${places.length}`);

  const countsByType = new Map();
  for (const p of places) {
    countsByType.set(p.type, (countsByType.get(p.type) || 0) + 1);
  }
  const sortedCounts = Array.from(countsByType.entries()).sort((a, b) => b[1] - a[1]);
  console.log('\nCount per type:');
  for (const [type, count] of sortedCounts) {
    console.log(`  ${type}: ${count}`);
  }

  const specialMatches = places.filter((p) => {
    const haystack = `${p.name || ''} ${p.name_en || ''}`;
    return /jagannath|konark/i.test(haystack);
  });

  console.log(`\nPlaces containing "Jagannath" or "Konark" (${specialMatches.length}):`);
  for (const p of specialMatches) {
    console.log(
      `  [${p.type}] name=${JSON.stringify(p.name)} name_en=${JSON.stringify(p.name_en)} (${p.lat}, ${p.lng})`
    );
  }
}

main().catch((err) => {
  console.error('fetch-puri failed:', err.message || err);
  process.exit(1);
});
