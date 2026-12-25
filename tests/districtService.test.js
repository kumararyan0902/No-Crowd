import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const districtServicePath = path.resolve(__dirname, '../src/services/districtService.js');

const rows = [
  { id: 'br-1', district_name: 'Aurangabad', state_name: 'Bihar', center_lat: 24.75, center_lng: 84.37 },
  { id: 'mh-1', district_name: 'Aurangabad', state_name: 'Maharashtra', center_lat: 19.88, center_lng: 75.34 },
  { id: 'dl-1', district_name: 'New Delhi', state_name: 'Delhi', center_lat: 28.61, center_lng: 77.21 },
];

let lastQueries = [];
const supabaseStubSource = `
export const supabase = {
  from(table) {
    const filters = [];
    const chain = {
      select() { return chain; },
      ilike(col, pat) { filters.push({ op: 'ilike', col, pat }); return chain; },
      limit(n) {
        globalThis.__districtTestQueries.push({ table, filters, limit: n });
        const matched = globalThis.__districtTestRows.filter((r) =>
          filters.every((f) => {
            const needle = String(f.pat).replace(/%/g, '').toLowerCase();
            return String(r[f.col] || '').toLowerCase().includes(needle);
          })
        );
        return Promise.resolve({ data: matched.slice(0, n), error: null });
      },
      insert() {
        return {
          select() {
            return {
              single() { return Promise.resolve({ data: null, error: { message: 'dup' } }); },
            };
          },
        };
      },
    };
    return chain;
  },
};
`;

globalThis.__districtTestRows = rows;
globalThis.__districtTestQueries = lastQueries;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient') {
      return {
        url: `data:text/javascript,${encodeURIComponent(supabaseStubSource)}`,
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('../utils/') && !specifier.endsWith('.js')) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === pathToFileURL(districtServicePath).href) {
      return {
        format: 'module',
        source: fs.readFileSync(districtServicePath, 'utf8'),
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const { resolveDistrict } = await import(pathToFileURL(districtServicePath).href);

test('resolveDistrict filters Supabase cache by both district and state', async () => {
  lastQueries.length = 0;
  const mh = await resolveDistrict('Aurangabad, Maharashtra');
  assert.equal(mh.id, 'mh-1');
  assert.equal(lastQueries[0].filters.some((f) => f.col === 'state_name'), true);

  lastQueries.length = 0;
  const dl = await resolveDistrict('New Delhi, NCT of Delhi');
  assert.equal(dl.id, 'dl-1');
  assert.deepEqual(
    lastQueries[0].filters.find((f) => f.col === 'state_name'),
    { op: 'ilike', col: 'state_name', pat: '%Delhi%' }
  );
});

test('resolveDistrict uses state-namespaced local fallback ID when Supabase misses', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => [
      {
        lat: '31.34',
        lon: '76.75',
        class: 'boundary',
        type: 'administrative',
        addresstype: 'state_district',
        importance: 0.5,
        address: { state_district: 'Bilaspur district', state: 'Himachal Pradesh' },
      },
    ],
  });
  try {
    // Make Supabase miss so Nominatim + race retry run and return null, falling back to local id
    globalThis.__districtTestRows = [];
    const res = await resolveDistrict('Bilaspur, Himachal Pradesh');
    assert.equal(res.id, 'local-himachal-pradesh--bilaspur');
    assert.equal(res.district_name, 'Bilaspur');
    assert.equal(res.state_name, 'Himachal Pradesh');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.__districtTestRows = rows;
  }
});
