import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { encodePolyline, decodePolyline } from '../src/utils/polyline.js';
import { createDistrictRoadsLoader } from '../src/services/districtRoadsLoader.js';

test('polyline encode/decode round trip preserves 5-decimal precision', () => {
  const coords = [
    [85.82451, 20.29606],
    [85.83123, 20.30125],
    [85.84, 20.31555],
  ];
  const encoded = encodePolyline(coords, 5);
  const decoded = decodePolyline(encoded, 5);
  assert.equal(decoded.length, coords.length);
  for (let i = 0; i < coords.length; i++) {
    assert.ok(Math.abs(decoded[i][0] - coords[i][0]) <= 1e-5);
    assert.ok(Math.abs(decoded[i][1] - coords[i][1]) <= 1e-5);
  }
});

test('districtRoadsLoader caches in memory and deduplicates concurrent requests', async () => {
  const encoded = encodePolyline([[85.8, 20.2], [85.9, 20.3]], 5);
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 10));
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({ level: 'major', roads: [{ n: 'NH 16', c: 'trunk', p: encoded }] }),
    };
  };

  const loader = createDistrictRoadsLoader({ fetchImpl, baseUrl: '/' });
  const [r1, r2] = await Promise.all([
    loader.loadDistrictRoads('Odisha', 'Khordha', { levels: ['major'] }),
    loader.loadDistrictRoads('Odisha', 'Khordha', { levels: ['major'] }),
  ]);
  assert.equal(calls, 1);
  assert.equal(r1.geojson.features.length, 1);
  assert.equal(r2.geojson.features[0].properties.name, 'NH 16');

  // Cached hit does not re-fetch
  const r3 = await loader.loadDistrictRoads('Odisha', 'Khordha', { levels: ['major'] });
  assert.equal(calls, 1);
  assert.equal(r3.geojson.features.length, 1);
});

test('districtRoadsLoader handles stale district switches without leaking old roads', async () => {
  const encodedA = encodePolyline([[85.8, 20.2], [85.9, 20.3]], 5);
  const encodedB = encodePolyline([[88.3, 22.5], [88.4, 22.6]], 5);
  const fetchImpl = async (url) => {
    const isA = url.includes('khordha');
    await new Promise((r) => setTimeout(r, isA ? 30 : 5));
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => ({
        level: 'major',
        roads: [{ n: isA ? 'Old Road' : 'New Road', c: 'trunk', p: isA ? encodedA : encodedB }],
      }),
    };
  };

  const loader = createDistrictRoadsLoader({ fetchImpl, baseUrl: '/' });
  const pA = loader.loadDistrictRoads('Odisha', 'Khordha', { levels: ['major'] });
  const pB = loader.loadDistrictRoads('West Bengal', 'Kolkata', { levels: ['major'] });
  const [resA, resB] = await Promise.all([pA, pB]);

  assert.equal(resA.stale, true);
  assert.equal(resA.geojson.features.length, 0);
  assert.equal(resB.stale, false);
  assert.equal(resB.geojson.features[0].properties.name, 'New Road');
});

test('districtRoadsLoader skips background load when saveData is enabled', async () => {
  let calls = 0;
  const loader = createDistrictRoadsLoader({
    fetchImpl: async () => {
      calls += 1;
      return { ok: false, status: 404 };
    },
  });
  const res = await loader.loadDistrictRoads('Odisha', 'Khordha', {
    isBackground: true,
    nav: { connection: { saveData: true } },
  });
  assert.equal(res.skipped, true);
  assert.equal(res.geojson.features.length, 0);
  assert.equal(calls, 0);
});

test('districtRoadsLoader returns empty FeatureCollection on 404 without throwing', async () => {
  const loader = createDistrictRoadsLoader({
    fetchImpl: async () => ({ ok: false, status: 404 }),
  });
  const res = await loader.loadDistrictRoads('Odisha', 'MissingDist', { levels: ['major'] });
  assert.equal(res.stale, false);
  assert.deepEqual(res.geojson, { type: 'FeatureCollection', features: [] });
});

test('App.jsx imports and invokes loadDistrictRoads in the background on district load', () => {
  const appPath = path.resolve(process.cwd(), 'src', 'App.jsx');
  const src = fs.readFileSync(appPath, 'utf8');
  assert.match(src, /import\s*\{\s*loadDistrictRoads\s*\}\s*from\s*'\.\/services\/districtRoadsLoader'/);
  assert.match(src, /loadDistrictRoads\(locKey,\s*undefined,\s*\{\s*isBackground:\s*true\s*\}\)/);
  assert.match(src, /loadTokenRef\.current\s*!==\s*loadToken/);
});
