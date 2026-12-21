import { supabase } from './supabaseClient';
import { getBoundingBox, isPointInGeoJson } from '../utils/geoHelpers';

const CATEGORY_BASE_SCORES = {
  temple: 42,
  beach: 38,
  market: 40,
  transit: 36,
  highway: 32,
};

const CATEGORY_CAPS = {
  temple: 8,
  beach: 8,
  market: 7,
  transit: 6,
  highway: 6,
};

export function classifyOverpassElement(tags = {}) {
  if (tags.amenity === 'place_of_worship') return 'temple';
  if (tags.natural === 'beach') return 'beach';
  if (tags.tourism === 'attraction') {
    const name = `${tags.name || ''} ${tags['name:en'] || ''}`;
    return /\bbeach\b/i.test(name) ? 'beach' : 'sight';
  }
  if (tags.amenity === 'marketplace' || tags.shop === 'mall') return 'market';
  if (tags.railway === 'station' || tags.amenity === 'bus_station') return 'transit';
  if (
    tags.highway === 'toll_booth' ||
    tags.highway === 'motorway_junction' ||
    tags.bridge === 'yes'
  ) {
    return 'highway';
  }
  return null;
}

function getSafeSearchBbox(district) {
  const raw = getBoundingBox(district.boundary_geojson);
  const cLat = Number(district.center_lat);
  const cLng = Number(district.center_lng);

  if (!raw) {
    return [cLat - 0.35, cLng - 0.35, cLat + 0.35, cLng + 0.35];
  }

  let [south, west, north, east] = raw;
  // Clamp huge districts to max 1.1 degree span around center to keep Overpass fast
  const maxHalfSpan = 0.55;
  south = Math.max(south, cLat - maxHalfSpan);
  north = Math.min(north, cLat + maxHalfSpan);
  west = Math.max(west, cLng - maxHalfSpan);
  east = Math.min(east, cLng + maxHalfSpan);
  return [south, west, north, east];
}

function buildFallbackHotspots(district) {
  const cLat = Number(district.center_lat);
  const cLng = Number(district.center_lng);
  const name = district.district_name || 'District';

  return [
    {
      district_id: district.id,
      place_name: `${name} Central Junction`,
      category: 'transit',
      lat: cLat + 0.006,
      lng: cLng - 0.005,
      base_crowd_score: 38,
    },
    {
      district_id: district.id,
      place_name: `${name} Main Bazaar`,
      category: 'market',
      lat: cLat - 0.004,
      lng: cLng + 0.007,
      base_crowd_score: 42,
    },
    {
      district_id: district.id,
      place_name: `${name} Heritage Precinct`,
      category: 'temple',
      lat: cLat + 0.011,
      lng: cLng + 0.009,
      base_crowd_score: 40,
    },
    {
      district_id: district.id,
      place_name: `${name} Arterial Highway Toll`,
      category: 'highway',
      lat: cLat - 0.014,
      lng: cLng - 0.011,
      base_crowd_score: 32,
    },
    {
      district_id: district.id,
      place_name: `${name} Scenic Park & Promenade`,
      category: 'beach',
      lat: cLat + 0.016,
      lng: cLng - 0.013,
      base_crowd_score: 26,
    },
  ];
}

export function curateHotspots(elements, district) {
  const byCategory = {
    temple: [],
    beach: [],
    sight: [],
    market: [],
    transit: [],
    highway: [],
  };
  const seenCoords = [];

  for (const el of elements) {
    const tags = el.tags || {};
    const name = (tags.name || tags['name:en'] || '').trim();
    if (!name) continue;

    const lat = Number(el.lat ?? el.center?.lat);
    const lng = Number(el.lon ?? el.center?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    if (!isPointInGeoJson(lat, lng, district.boundary_geojson)) continue;

    const category = classifyOverpassElement(tags);
    if (!category) continue;

    // Deduplicate points closer than ~0.003 deg (~330m)
    const tooClose = seenCoords.some(
      (pt) => Math.abs(pt.lat - lat) < 0.003 && Math.abs(pt.lng - lng) < 0.003
    );
    if (tooClose) continue;

    seenCoords.push({ lat, lng });

    const base = CATEGORY_BASE_SCORES[category] || 32;
    const jitter = ((name.length * 7) % 9) - 4; // deterministic spread in [25..45]
    const base_crowd_score = Math.max(25, Math.min(45, base + jitter));

    byCategory[category].push({
      district_id: district.id,
      place_name: name,
      category,
      lat,
      lng,
      base_crowd_score,
    });
  }

  const curated = [];
  for (const cat of Object.keys(byCategory)) {
    const cap = CATEGORY_CAPS[cat] || 6;
    curated.push(...byCategory[cat].slice(0, cap));
  }

  return curated.slice(0, 35);
}

/**
 * Step 2: Cache-first hotspot retrieval (Supabase `hotspots` -> Overpass API).
 */
export async function getDistrictHotspots(district) {
  const isPersistedDistrict = district?.id && !String(district.id).startsWith('local-');

  if (supabase && isPersistedDistrict) {
    const { data: cached, error } = await supabase
      .from('hotspots')
      .select('*')
      .eq('district_id', district.id);

    if (!error && Array.isArray(cached) && cached.length > 0) {
      return cached;
    }
  }

  // Cache miss -> Overpass API single POST
  let curated = [];
  try {
    const [south, west, north, east] = getSafeSearchBbox(district);
    const bbox = `${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)}`;

    const overpassQuery = `
      [out:json][timeout:20];
      (
        nwr["amenity"="place_of_worship"]["name"](${bbox});
        nwr["natural"="beach"]["name"](${bbox});
        nwr["tourism"="attraction"]["name"](${bbox});
        nwr["amenity"="marketplace"]["name"](${bbox});
        nwr["shop"="mall"]["name"](${bbox});
        nwr["railway"="station"]["name"](${bbox});
        nwr["amenity"="bus_station"]["name"](${bbox});
        nwr["highway"="toll_booth"](${bbox});
        nwr["highway"="motorway_junction"]["name"](${bbox});
        way["bridge"="yes"]["highway"~"primary|trunk|motorway"]["name"](${bbox});
      );
      out center 120;
    `.trim();

    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: `data=${encodeURIComponent(overpassQuery)}`,
    });

    if (response.ok) {
      const payload = await response.json();
      curated = curateHotspots(payload?.elements || [], district);
    }
  } catch (err) {
    console.warn('Overpass fetch fallback triggered:', err);
  }

  if (curated.length === 0) {
    curated = buildFallbackHotspots(district);
  }

  if (supabase && isPersistedDistrict && curated.length > 0) {
    const { data: inserted, error: insertErr } = await supabase
      .from('hotspots')
      .insert(curated)
      .select('*');

    if (!insertErr && Array.isArray(inserted) && inserted.length > 0) {
      return inserted;
    }
  }

  return curated.map((spot, idx) => ({
    id: `temp-spot-${idx}`,
    ...spot,
  }));
}
