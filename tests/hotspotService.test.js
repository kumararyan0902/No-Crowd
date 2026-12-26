import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseStubUrl =
  'data:text/javascript,export%20let%20supabase%20=%20null;export%20function%20__setSupabase(v){supabase=v;}';
const hotspotServicePath = path.resolve(__dirname, '../src/services/hotspotService.js');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient') {
      return { url: supabaseStubUrl, shortCircuit: true };
    }
    if (specifier.startsWith('../utils/') && !specifier.endsWith('.js')) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === pathToFileURL(hotspotServicePath).href) {
      return {
        format: 'module',
        source: fs.readFileSync(hotspotServicePath, 'utf8'),
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const { __setSupabase } = await import(supabaseStubUrl);
const { classifyOverpassElement, curateHotspots, getDistrictHotspots } = await import(
  pathToFileURL(hotspotServicePath).href
);

test('classifyOverpassElement maps tourism=attraction to sight unless beach is tagged or named', () => {
  assert.equal(
    classifyOverpassElement({ tourism: 'attraction', name: 'Heritage Fort' }),
    'sight'
  );
  assert.equal(
    classifyOverpassElement({ tourism: 'attraction', name: 'Model Beach' }),
    'beach'
  );
  assert.equal(
    classifyOverpassElement({ tourism: 'attraction', name: 'ସ୍ଥାନୀୟ ନାମ', 'name:en': 'Golden Beach' }),
    'beach'
  );
  assert.equal(
    classifyOverpassElement({ natural: 'beach', name: 'Cove' }),
    'beach'
  );
  assert.equal(
    classifyOverpassElement({ amenity: 'place_of_worship', name: 'Beach Temple' }),
    'temple'
  );
});

test('curateHotspots places tourism=attraction elements into sight without crashing', () => {
  const district = {
    id: 'd1',
    boundary_geojson: null,
  };
  const elements = [
    { lat: 20.1, lon: 85.8, tags: { tourism: 'attraction', name: 'Hill Viewpoint' } },
    { lat: 20.2, lon: 85.9, tags: { tourism: 'attraction', name: 'Sunset Beach' } },
  ];

  const curated = curateHotspots(elements, district);
  const byName = new Map(curated.map((s) => [s.place_name, s]));

  assert.equal(byName.get('Hill Viewpoint')?.category, 'sight');
  assert.equal(byName.get('Sunset Beach')?.category, 'beach');
});

test('getDistrictHotspots returns cached rows on hit and temp-spot fallback without inserting on miss', async () => {
  const cachedRow = {
    id: 'h-1',
    district_id: '11111111-2222-3333-4444-555555555555',
    place_name: 'Cached Temple',
    category: 'temple',
    lat: 19.8,
    lng: 85.8,
    base_crowd_score: 40,
  };
  let rowsToReturn = [cachedRow];
  let insertCalled = false;

  __setSupabase({
    from(table) {
      assert.equal(table, 'hotspots');
      return {
        select() {
          return {
            async eq() {
              return { data: rowsToReturn, error: null };
            },
          };
        },
        insert() {
          insertCalled = true;
          throw new Error('Browser must not insert into hotspots');
        },
      };
    },
  });

  const hit = await getDistrictHotspots({
    id: cachedRow.district_id,
    district_name: 'Puri',
    center_lat: 19.8,
    center_lng: 85.8,
  });
  assert.deepEqual(hit, [cachedRow]);
  assert.equal(insertCalled, false);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ elements: [] }),
  });
  try {
    rowsToReturn = [];
    const miss = await getDistrictHotspots({
      id: cachedRow.district_id,
      district_name: 'Puri',
      center_lat: 19.8,
      center_lng: 85.8,
    });
    assert.equal(insertCalled, false);
    assert.equal(miss.length, 5);
    assert.ok(miss.every((spot) => String(spot.id).startsWith('temp-spot-')));
  } finally {
    globalThis.fetch = originalFetch;
    __setSupabase(null);
  }
});

test('hotspotService contains no browser write calls to hotspots', () => {
  const source = fs.readFileSync(hotspotServicePath, 'utf8');
  assert.doesNotMatch(source, /\.(insert|update|delete|upsert)\s*\(/);
});
