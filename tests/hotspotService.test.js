import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const supabaseStubUrl = 'data:text/javascript,export%20const%20supabase%20=%20null;';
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

const { classifyOverpassElement, curateHotspots } = await import(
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
