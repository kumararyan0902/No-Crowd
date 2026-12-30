import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDistrictDataLoader,
  shouldAllowPreload,
} from '../src/services/districtDataLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k) => (String(k).toLowerCase() === 'content-type' ? 'application/json' : null) },
    json: async () => body,
  };
}

test('districtDataLoader caches boundary, places, and popularity in memory across revisits', async () => {
  const calls = [];
  const loader = createDistrictDataLoader({
    baseUrl: '/',
    fetchImpl: async (url) => {
      calls.push(url);
      if (url.includes('/boundaries/')) return jsonResponse([{ type: 'Polygon', coordinates: [] }]);
      if (url.endsWith('-places.json')) return jsonResponse([{ name: 'Temple', lat: 19.8, lng: 85.8 }]);
      return jsonResponse([{ name: 'Temple', type: 'place_of_worship', popularity: 3 }]);
    },
  });

  const b1 = await loader.loadDistrictBoundary('Odisha', 'Puri');
  const s1 = await loader.loadDistrictStaticData('Odisha', 'Puri');
  assert.equal(calls.length, 3);
  assert.equal(b1[0].type, 'Polygon');
  assert.equal(s1.richPlaces.length, 1);
  assert.equal(s1.popularityEntries.length, 1);

  const b2 = await loader.loadDistrictBoundary('Odisha', 'Puri');
  const s2 = await loader.loadDistrictStaticData('Odisha', 'Puri');
  assert.equal(calls.length, 3, 'revisit must not refetch any static file');
  assert.deepEqual(b2, b1);
  assert.deepEqual(s2, s1);

  const stats = loader.getStats();
  assert.equal(stats.fetches, 3);
  assert.equal(stats.cacheHits, 3);
});

test('concurrent requests for the same district share one fetch per resource', async () => {
  const calls = [];
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });

  const loader = createDistrictDataLoader({
    baseUrl: '/',
    fetchImpl: async (url) => {
      calls.push(url);
      await gate;
      return jsonResponse([{ ok: true, url }]);
    },
  });

  const p1 = loader.loadDistrictBoundary('Odisha', 'Khordha');
  const p2 = loader.loadDistrictBoundary('Odisha', 'Khordha');
  const p3 = loader.loadDistrictBoundary('odisha/khordha');
  const s1 = loader.loadDistrictStaticData('Odisha', 'Khordha');
  const s2 = loader.loadDistrictStaticData('Odisha', 'Khordha');

  release();
  const [b1, b2, b3, sd1, sd2] = await Promise.all([p1, p2, p3, s1, s2]);

  assert.equal(calls.length, 3, 'only one fetch each for boundary, places, popularity');
  assert.deepEqual(b1, b2);
  assert.deepEqual(b2, b3);
  assert.deepEqual(sd1, sd2);
  assert.equal(loader.getStats().dedupedHits, 4);
});

test('duplicate district names across states stay strictly separated in cache', async () => {
  const calls = [];
  const loader = createDistrictDataLoader({
    baseUrl: '/',
    fetchImpl: async (url) => {
      calls.push(url);
      return jsonResponse([{ url }]);
    },
  });

  const cg = await loader.loadDistrictBoundary('Chhattisgarh', 'Bilaspur');
  const hp = await loader.loadDistrictBoundary('Himachal Pradesh', 'Bilaspur');
  assert.equal(calls.length, 2);
  assert.equal(cg[0].url, '/data/boundaries/chhattisgarh/bilaspur.json');
  assert.equal(hp[0].url, '/data/boundaries/himachal-pradesh/bilaspur.json');
  assert.notEqual(cg[0].url, hp[0].url);
});

test('transient HTTP 500 and network errors are not cached so retries succeed; 404 caches null', async () => {
  let boundaryAttempts = 0;
  let missingAttempts = 0;
  const loader = createDistrictDataLoader({
    baseUrl: '/',
    fetchImpl: async (url) => {
      if (url.includes('/khordha.json')) {
        boundaryAttempts += 1;
        if (boundaryAttempts === 1) throw new Error('network down');
        if (boundaryAttempts === 2) return jsonResponse({ error: 'fail' }, 500);
        return jsonResponse([{ type: 'Polygon', coordinates: [] }]);
      }
      missingAttempts += 1;
      return jsonResponse({ error: 'not found' }, 404);
    },
  });

  assert.equal(await loader.loadDistrictBoundary('Odisha', 'Khordha'), null);
  assert.equal(await loader.loadDistrictBoundary('Odisha', 'Khordha'), null);
  const ok = await loader.loadDistrictBoundary('Odisha', 'Khordha');
  assert.equal(boundaryAttempts, 3);
  assert.equal(ok[0].type, 'Polygon');

  assert.equal(await loader.loadDistrictBoundary('Odisha', 'Missing'), null);
  assert.equal(await loader.loadDistrictBoundary('Odisha', 'Missing'), null);
  assert.equal(missingAttempts, 1);
});

test('indexEntry false flags skip fetches and preloadNeighbours respects saveData and static-only URLs', async () => {
  const calls = [];
  const loader = createDistrictDataLoader({
    baseUrl: '/',
    fetchImpl: async (url) => {
      calls.push(url);
      return jsonResponse([{ ok: true }]);
    },
  });

  const dataIndex = {
    districts: {
      'odisha/puri': {
        stateSlug: 'odisha',
        districtSlug: 'puri',
        hasBoundary: true,
        hasPlaces: true,
        hasPopularity: true,
        neighbours: ['odisha/khordha', 'odisha/cuttack'],
      },
      'odisha/khordha': {
        stateSlug: 'odisha',
        districtSlug: 'khordha',
        hasBoundary: true,
        hasPlaces: true,
        hasPopularity: true,
      },
      'odisha/cuttack': {
        stateSlug: 'odisha',
        districtSlug: 'cuttack',
        hasBoundary: true,
        hasPlaces: false,
        hasPopularity: false,
      },
    },
  };

  assert.equal(shouldAllowPreload({ connection: { saveData: true } }), false);
  assert.equal(shouldAllowPreload({ connection: { saveData: false } }), true);
  assert.equal(shouldAllowPreload({}), true);

  const skipped = await loader.preloadNeighbours('odisha/puri', dataIndex, {
    navigator: { connection: { saveData: true } },
  });
  assert.equal(skipped.skippedSaveData, true);
  assert.equal(calls.length, 0);

  const res = await loader.preloadNeighbours('odisha/puri', dataIndex, {
    navigator: { connection: { saveData: false } },
  });
  assert.equal(res.skippedSaveData, false);
  assert.deepEqual(res.preloaded.sort(), ['odisha/cuttack', 'odisha/khordha']);
  assert.equal(calls.length, 4);
  for (const url of calls) {
    assert.match(url, /^\/data\//, `preload must only request static /data/ files, got ${url}`);
  }
});

test('public/_headers sets cache headers for /data/* and districtDataLoader has no paid API imports', () => {
  const headers = fs.readFileSync(path.join(repoRoot, 'public/_headers'), 'utf8');
  assert.match(headers, /\/data\/\*/);
  assert.match(headers, /! Cache-Control/);
  assert.match(
    headers,
    /Cache-Control:\s*public,\s*max-age=3600,\s*stale-while-revalidate=86400/
  );

  const loaderSrc = fs.readFileSync(
    path.join(repoRoot, 'src/services/districtDataLoader.js'),
    'utf8'
  );
  assert.doesNotMatch(
    loaderSrc,
    /supabaseClient|districtService|holidayService|liveAlertsService|sachetAlertsService|hotspotService|nominatim|overpass/
  );
});
