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
  { id: 'od-sub', district_name: 'Subarnapur', state_name: 'Odisha', center_lat: 20.84, center_lng: 83.92 },
  { id: 'br-son', district_name: 'Sonepur', state_name: 'Bihar', center_lat: 25.69, center_lng: 85.18 },
  { id: 'od-deb', district_name: 'Debagarh', state_name: 'Odisha', center_lat: 21.53, center_lng: 84.73 },
  { id: 'jh-deo', district_name: 'Deogarh', state_name: 'Jharkhand', center_lat: 24.48, center_lng: 86.7 },
  { id: 'as-kam', district_name: 'Kamrup', state_name: 'Assam', center_lat: 26.2, center_lng: 91.5 },
  { id: 'as-kam-m', district_name: 'Kamrup Metropolitan', state_name: 'Assam', center_lat: 26.14, center_lng: 91.74 },
];

let lastQueries = [];
let insertCalls = 0;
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
        globalThis.__districtTestInsertCalls += 1;
        throw new Error('Browser must not insert into districts');
      },
    };
    return chain;
  },
};
`;

globalThis.__districtTestRows = rows;
globalThis.__districtTestQueries = lastQueries;
globalThis.__districtTestInsertCalls = insertCalls;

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

const {
  OUTSIDE_INDIA_MESSAGE,
  OutsideIndiaError,
  resolveDistrict,
  resolveDistrictByCoords,
} = await import(pathToFileURL(districtServicePath).href);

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

test('resolveDistrict uses state-namespaced local fallback ID without inserting when Supabase misses', async () => {
  const originalFetch = globalThis.fetch;
  const fetchUrls = [];
  globalThis.fetch = async (url) => {
    fetchUrls.push(String(url));
    return {
      ok: true,
      json: async () => [
        {
          lat: '31.34',
          lon: '76.75',
          class: 'boundary',
          type: 'administrative',
          addresstype: 'state_district',
          importance: 0.5,
          address: {
            state_district: 'Bilaspur district',
            state: 'Himachal Pradesh',
            country_code: 'in',
          },
        },
      ],
    };
  };
  try {
    globalThis.__districtTestRows = [];
    globalThis.__districtTestInsertCalls = 0;
    const res = await resolveDistrict('Bilaspur, Himachal Pradesh');
    assert.equal(fetchUrls.length, 1);
    assert.match(fetchUrls[0], /countrycodes=in/);
    assert.equal(globalThis.__districtTestInsertCalls, 0);
    assert.equal(res.id, 'local-himachal-pradesh--bilaspur');
    assert.equal(res.district_name, 'Bilaspur');
    assert.equal(res.state_name, 'Himachal Pradesh');
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.__districtTestRows = rows;
  }
});

test('resolveDistrict throws OutsideIndiaError when Nominatim returns a non-India place directly', async () => {
  const originalFetch = globalThis.fetch;
  const fetchUrls = [];
  globalThis.fetch = async (url) => {
    fetchUrls.push(String(url));
    return {
      ok: true,
      json: async () => [
        {
          lat: '51.5074',
          lon: '-0.1278',
          class: 'boundary',
          type: 'administrative',
          addresstype: 'city',
          importance: 0.9,
          address: { city: 'London', country_code: 'gb' },
        },
      ],
    };
  };
  try {
    globalThis.__districtTestRows = [];
    globalThis.__districtTestInsertCalls = 0;
    await assert.rejects(
      () => resolveDistrict('London'),
      (err) => err instanceof OutsideIndiaError && err.message === OUTSIDE_INDIA_MESSAGE
    );
    assert.equal(fetchUrls.length, 1);
    assert.match(fetchUrls[0], /countrycodes=in/);
    assert.equal(globalThis.__districtTestInsertCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.__districtTestRows = rows;
  }
});

test('resolveDistrict distinguishes confirmed outside-India search from typos and network errors', async () => {
  const originalFetch = globalThis.fetch;
  const fetchUrls = [];

  // 1) countrycodes=in returns [], confirmation query confirms Paris (France) -> OutsideIndiaError
  globalThis.fetch = async (url) => {
    const u = String(url);
    fetchUrls.push(u);
    if (u.includes('countrycodes=in')) {
      return { ok: true, json: async () => [] };
    }
    return {
      ok: true,
      json: async () => [
        {
          class: 'boundary',
          type: 'administrative',
          addresstype: 'city',
          address: { city: 'Paris', country_code: 'fr' },
        },
      ],
    };
  };
  try {
    globalThis.__districtTestRows = [];
    await assert.rejects(
      () => resolveDistrict('Paris'),
      (err) => err instanceof OutsideIndiaError && err.message === '⚠️ India only, buddy 😅 (for now… 😉)'
    );
    assert.equal(fetchUrls.length, 2);
    assert.match(fetchUrls[0], /countrycodes=in/);
    assert.doesNotMatch(fetchUrls[1], /countrycodes=/);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.__districtTestRows = rows;
  }

  // 2) Typo / gibberish returns [] on both checks -> keeps existing not-found error
  globalThis.fetch = async () => ({ ok: true, json: async () => [] });
  try {
    globalThis.__districtTestRows = [];
    await assert.rejects(
      () => resolveDistrict('zxqvbnm123'),
      (err) =>
        !(err instanceof OutsideIndiaError) &&
        err.message === 'Could not find district "zxqvbnm123". Try another district name.'
    );
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.__districtTestRows = rows;
  }

  // 3) Network / HTTP failure on primary search -> keeps its own error
  globalThis.fetch = async () => ({ ok: false, status: 500, json: async () => [] });
  try {
    globalThis.__districtTestRows = [];
    await assert.rejects(
      () => resolveDistrict('London'),
      (err) => !(err instanceof OutsideIndiaError) && err.message === 'Nominatim search failed (500)'
    );
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.__districtTestRows = rows;
  }

  // 4) Failure on confirmation query -> falls back to existing not-found error (not OutsideIndiaError)
  globalThis.fetch = async (url) => {
    if (String(url).includes('countrycodes=in')) {
      return { ok: true, json: async () => [] };
    }
    return { ok: false, status: 503, json: async () => [] };
  };
  try {
    globalThis.__districtTestRows = [];
    await assert.rejects(
      () => resolveDistrict('London'),
      (err) =>
        !(err instanceof OutsideIndiaError) &&
        err.message === 'Could not find district "London". Try another district name.'
    );
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.__districtTestRows = rows;
  }
});

test('resolveDistrictByCoords throws OutsideIndiaError for foreign GPS and generic error when country_code missing', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      address: { city: 'Tokyo', country_code: 'jp' },
    }),
  });
  try {
    await assert.rejects(
      () => resolveDistrictByCoords(35.6762, 139.6503),
      (err) => err instanceof OutsideIndiaError && err.message === OUTSIDE_INDIA_MESSAGE
    );
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ error: 'Unable to geocode' }),
  });
  try {
    await assert.rejects(
      () => resolveDistrictByCoords(0, -140),
      (err) =>
        !(err instanceof OutsideIndiaError) &&
        err.message === 'Could not detect a district in India from GPS coordinates.'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('App and CommandPill show yellow warning tone for OutsideIndiaError and clear it on next search', () => {
  const appSrc = fs.readFileSync(path.resolve(__dirname, '../src/App.jsx'), 'utf8');
  const pillSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/CommandPill.jsx'), 'utf8');

  assert.match(appSrc, /err instanceof OutsideIndiaError \? 'warning' : 'error'/);
  assert.match(appSrc, /setErrorMessage\(''\);\s*setErrorTone\('error'\);/);
  assert.match(pillSrc, /const accentColor = isWarning \? '#FACC15' : 'var\(--danger\)';/);
  assert.match(pillSrc, /text-yellow-300/);
});

test('resolveDistrictByCoords resolves India GPS coordinates via cache', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      address: { state_district: 'New Delhi', state: 'NCT of Delhi', country_code: 'in' },
    }),
  });
  try {
    const res = await resolveDistrictByCoords(28.6139, 77.209);
    assert.equal(res.id, 'dl-1');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('districtService contains no browser write calls to districts', () => {
  const source = fs.readFileSync(districtServicePath, 'utf8');
  assert.doesNotMatch(source, /\.(insert|update|delete|upsert)\s*\(/);
});

test('resolveDistrict never overrides an explicit state with Sonepur/Deogarh remaps and matches exact district', async () => {
  const sonepurBihar1 = await resolveDistrict('Sonepur', 'Bihar');
  assert.equal(sonepurBihar1.id, 'br-son');

  const sonepurBihar2 = await resolveDistrict('Sonepur, Bihar');
  assert.equal(sonepurBihar2.id, 'br-son');

  const deogarhJh1 = await resolveDistrict('Deogarh', 'Jharkhand');
  assert.equal(deogarhJh1.id, 'jh-deo');

  const deogarhJh2 = await resolveDistrict('Deogarh, Jharkhand');
  assert.equal(deogarhJh2.id, 'jh-deo');

  const sonepurDefault = await resolveDistrict('Sonepur');
  assert.equal(sonepurDefault.id, 'od-sub');

  const deogarhDefault = await resolveDistrict('Deogarh');
  assert.equal(deogarhDefault.id, 'od-deb');

  const kamrupExact = await resolveDistrict('Kamrup', 'Assam');
  assert.equal(kamrupExact.id, 'as-kam');
});
