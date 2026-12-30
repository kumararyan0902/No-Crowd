import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { fromGeojsonVt } from '@maplibre/vt-pbf';
import {
  clipPolylineToMultiPolygon,
  clipTrafficTileBytes,
  doesTileIntersectBoundary,
  lngLatToTileXY,
  normalizeBoundaryPolygons,
  tileToLngLatBounds,
} from '../src/utils/trafficClip.js';
import {
  buildClippedTrafficTileUrlTemplate,
  createTrafficProtocolHandler,
  parseCacheControlMaxAgeMs,
  parseClippedTrafficTileUrl,
} from '../src/utils/trafficProtocol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function makeSquarePolygon(west, south, east, north) {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [west, south],
        [east, south],
        [east, north],
        [west, north],
        [west, south],
      ],
    ],
  };
}

function encodeTrafficTile(features, extent = 4096) {
  return fromGeojsonVt(
    {
      'Traffic flow': { features },
    },
    { version: 2, extent }
  );
}

function decodeTrafficFeatures(bytes) {
  if (!bytes || bytes.byteLength === 0) return [];
  const vt = new VectorTile(new PbfReader(new Uint8Array(bytes)));
  const layer = vt.layers['Traffic flow'];
  if (!layer) return [];
  const out = [];
  for (let i = 0; i < layer.length; i++) {
    const f = layer.feature(i);
    out.push({
      id: f.id,
      type: f.type,
      properties: { ...f.properties },
      geometry: f.loadGeometry().map((ring) => ring.map((pt) => [pt.x, pt.y])),
    });
  }
  return out;
}

test('crossing road is cut cleanly at the active district border without dropping it', () => {
  const z = 11;
  const x = 1512;
  const y = 909;
  const [west, south, east, north] = tileToLngLatBounds(z, x, y);
  const midLng = (west + east) / 2;
  const midLat = (south + north) / 2;

  // District covers only the western half of tile (z, x, y)
  const districtWest = normalizeBoundaryPolygons(
    makeSquarePolygon(west + (east - west) * 0.2, south + (north - south) * 0.2, midLng, north - (north - south) * 0.2)
  );

  // Horizontal road crossing fully from outside west -> inside -> outside east
  const [, yMid] = lngLatToTileXY(midLng, midLat, z, x, y, 4096);
  const [xLeft] = lngLatToTileXY(west + (east - west) * 0.2, midLat, z, x, y, 4096);
  const [xRight] = lngLatToTileXY(midLng, midLat, z, x, y, 4096);

  const raw = encodeTrafficTile([
    {
      type: 2,
      id: 42,
      tags: { relative_speed: 0.4, road_closure: false },
      geometry: [[[100, Math.round(yMid)], [3996, Math.round(yMid)]]],
    },
  ]);

  const clipped = clipTrafficTileBytes(raw, z, x, y, districtWest);
  const features = decodeTrafficFeatures(clipped);
  assert.equal(features.length, 1);
  assert.equal(features[0].id, 42);
  assert.equal(features[0].properties.relative_speed, 0.4);
  assert.equal(features[0].properties.road_closure, false);
  assert.equal(features[0].geometry.length, 1);
  const seg = features[0].geometry[0];
  assert.equal(seg.length, 2);
  assert.ok(Math.abs(seg[0][0] - Math.round(xLeft)) <= 1, `expected start near ${xLeft}, got ${seg[0][0]}`);
  assert.ok(Math.abs(seg[1][0] - Math.round(xRight)) <= 1, `expected end near ${xRight}, got ${seg[1][0]}`);
});

test('lines fully outside the district are dropped completely', () => {
  const z = 11;
  const x = 1512;
  const y = 909;
  const [west, south, east, north] = tileToLngLatBounds(z, x, y);
  const district = normalizeBoundaryPolygons(
    makeSquarePolygon(west, south, west + (east - west) * 0.25, north)
  );

  // Road sits entirely in the eastern half of the tile
  const raw = encodeTrafficTile([
    {
      type: 2,
      id: 7,
      tags: { relative_speed: 0.9 },
      geometry: [[[2500, 1000], [3800, 1500]]],
    },
  ]);

  const clipped = clipTrafficTileBytes(raw, z, x, y, district);
  assert.equal(clipped.byteLength, 0);
  assert.deepEqual(decodeTrafficFeatures(clipped), []);
});

test('multi-part MultiPolygon and inner holes split lines accurately across parts', () => {
  // Pure tile-space test for MultiPolygon with two disjoint squares + a hole in the first square
  const projected = {
    bbox: [0, 0, 3000, 1000],
    polygons: [
      {
        bbox: [100, 100, 1100, 900],
        rings: [
          // Outer ring
          [[100, 100], [1100, 100], [1100, 900], [100, 900], [100, 100]],
          // Hole ring inside the first island
          [[400, 300], [800, 300], [800, 700], [400, 700], [400, 300]],
        ],
      },
      {
        bbox: [1900, 100, 2900, 900],
        rings: [
          [[1900, 100], [2900, 100], [2900, 900], [1900, 900], [1900, 100]],
        ],
      },
    ],
  };

  const parts = clipPolylineToMultiPolygon([[0, 500], [3000, 500]], projected);
  assert.deepEqual(parts, [
    [[100, 500], [400, 500]],
    [[800, 500], [1100, 500]],
    [[1900, 500], [2900, 500]],
  ]);

  // Also test real MultiPolygon file from public/data/boundaries
  const nicobarRaw = JSON.parse(
    fs.readFileSync(
      path.join(rootDir, 'public/data/boundaries/andaman-and-nicobar-islands/nicobar.json'),
      'utf8'
    )
  );
  const fc = {
    type: 'FeatureCollection',
    features: (Array.isArray(nicobarRaw) ? nicobarRaw : [nicobarRaw]).map((g) => ({
      type: 'Feature',
      properties: {},
      geometry: g,
    })),
  };
  const norm = normalizeBoundaryPolygons(fc);
  assert.ok(norm && norm.polygons.length >= 2, 'Nicobar should normalize to multiple polygons');
});

test('doesTileIntersectBoundary skips tiles outside diagonal district outline', () => {
  // Diagonal triangle in NE quadrant of tile bbox
  const z = 10;
  const x = 756;
  const y = 454;
  const [west, south, east, north] = tileToLngLatBounds(z, x, y);
  const triangle = normalizeBoundaryPolygons({
    type: 'Polygon',
    coordinates: [
      [
        [west + (east - west) * 0.2, north + (north - south) * 0.5],
        [east + (east - west) * 0.8, north + (north - south) * 0.5],
        [east + (east - west) * 0.8, south + (north - south) * 0.4],
        [west + (east - west) * 0.2, north + (north - south) * 0.5],
      ],
    ],
  });

  // Directly touching north neighbour tile
  assert.equal(doesTileIntersectBoundary(z, x, y - 1, triangle), true);
  // Tile far south-west outside triangle
  assert.equal(doesTileIntersectBoundary(z, x - 2, y + 2, triangle), false);
});

test('custom protocol caches raw tiles across district switches, rejects stale requests, and fails closed', async () => {
  const z = 11;
  const x = 1512;
  const y = 909;
  const [west, south, east, north] = tileToLngLatBounds(z, x, y);
  const midLng = (west + east) / 2;

  const districtA = normalizeBoundaryPolygons(makeSquarePolygon(west, south, midLng, north));
  const districtB = normalizeBoundaryPolygons(makeSquarePolygon(midLng, south, east, north));

  // Road crossing the border between A (west half) and B (east half)
  const rawBytes = encodeTrafficTile([
    {
      type: 2,
      id: 99,
      tags: { relative_speed: 0.2 },
      geometry: [[[200, 2048], [3896, 2048]]],
    },
  ]);

  let currentTime = 1_000_000;
  let fetchCount = 0;
  let ctx = {
    districtKey: 'odisha::A',
    rev: '1',
    boundary: districtA,
    tileUrlTemplate: 'https://example.supabase.co/functions/v1/traffic-tiles/{z}/{x}/{y}',
    publishableKey: 'pk-test',
    sourceLayer: 'Traffic flow',
  };

  const handler = createTrafficProtocolHandler({
    getContext: () => ctx,
    now: () => currentTime,
    fetchImpl: async (url, init) => {
      fetchCount += 1;
      assert.equal(init?.headers?.apikey, 'pk-test');
      assert.equal(url, `https://example.supabase.co/functions/v1/traffic-tiles/${z}/${x}/${y}`);
      return {
        status: 200,
        ok: true,
        headers: new Headers({ 'Cache-Control': 'public, max-age=60' }),
        arrayBuffer: async () => rawBytes.buffer.slice(rawBytes.byteOffset, rawBytes.byteOffset + rawBytes.byteLength),
      };
    },
  });

  // 1. Fetch for District A -> clipped to western half (x <= ~2048)
  const urlA = buildClippedTrafficTileUrlTemplate('odisha::A', 1)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  const parsedA = parseClippedTrafficTileUrl(urlA);
  assert.deepEqual(parsedA, { districtKey: 'odisha::A', rev: '1', z, x, y });

  const resA = await handler({ url: urlA });
  assert.equal(fetchCount, 1);
  const featsA = decodeTrafficFeatures(resA.data);
  assert.equal(featsA.length, 1);
  assert.ok(featsA[0].geometry[0][1][0] <= 2049, 'District A segment must stop at midline');

  // 2. Switch to District B within cache max-age -> ZERO extra fetch, re-clipped to eastern half!
  ctx = { ...ctx, districtKey: 'odisha::B', rev: '2', boundary: districtB };

  // Stale request from District A must return empty immediately
  const staleRes = await handler({ url: urlA });
  assert.equal(staleRes.data.byteLength, 0);
  assert.equal(fetchCount, 1);

  // Tile outside District B must never trigger a fetch
  const outsideUrlB = buildClippedTrafficTileUrlTemplate('odisha::B', 2)
    .replace('{z}', String(z))
    .replace('{x}', String(x - 3))
    .replace('{y}', String(y));
  const outsideRes = await handler({ url: outsideUrlB });
  assert.equal(outsideRes.data.byteLength, 0);
  assert.equal(fetchCount, 1);

  const urlB = buildClippedTrafficTileUrlTemplate('odisha::B', 2)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  const resB = await handler({ url: urlB });
  assert.equal(fetchCount, 1, 'Expected cached raw tile reuse across district switch');
  const featsB = decodeTrafficFeatures(resB.data);
  assert.equal(featsB.length, 1);
  assert.ok(featsB[0].geometry[0][0][0] >= 2047, 'District B segment must start at midline');

  // 3. After max-age=60s expires -> fresh fetch occurs
  currentTime += 61_000;
  ctx = { ...ctx, rev: '3' };
  const urlBRefresh = buildClippedTrafficTileUrlTemplate('odisha::B', 3)
    .replace('{z}', String(z))
    .replace('{x}', String(x))
    .replace('{y}', String(y));
  await handler({ url: urlBRefresh });
  assert.equal(fetchCount, 2);

  // 4. Corrupt tile bytes -> fail closed (empty buffer, never unclipped bytes)
  const corrupt = new Uint8Array([0xff, 0xfe, 0xaa, 0xbb, 0x11]);
  assert.equal(clipTrafficTileBytes(corrupt, z, x, y, districtA).byteLength, 0);
  assert.equal(clipTrafficTileBytes(rawBytes, z, x, y, null).byteLength, 0);

  // 5. Cache-Control parser respects no-store and max-age
  assert.equal(parseCacheControlMaxAgeMs('public, max-age=60'), 60_000);
  assert.equal(parseCacheControlMaxAgeMs('no-store'), 0);
  assert.equal(parseCacheControlMaxAgeMs('public, max-age=60, no-store'), 0);
  assert.equal(parseCacheControlMaxAgeMs(null), 0);
});

test('two separate lines meeting at a right-angle corner keep exact matching endpoints after clipping', () => {
  const z = 14;
  const x = 12097;
  const y = 7245;
  const [west, south, east, north] = tileToLngLatBounds(z, x, y);
  // District covers most of the tile so the corner sits inside while the far east end is clipped
  const district = normalizeBoundaryPolygons(
    makeSquarePolygon(west, south, east - (east - west) * 0.1, north)
  );
  const raw = encodeTrafficTile([
    {
      type: 2,
      id: 1,
      tags: { relative_speed: 1, road_category: 'primary' },
      geometry: [
        [[3900, 2000], [1000, 2000]],
        [[1000, 500], [1000, 2000]],
      ],
    },
  ]);

  const clipped = clipTrafficTileBytes(raw, z, x, y, district);
  const feats = decodeTrafficFeatures(clipped);
  assert.equal(feats.length, 1);
  assert.equal(feats[0].geometry.length, 2);
  const endA = feats[0].geometry[0][feats[0].geometry[0].length - 1];
  const endB = feats[0].geometry[1][feats[0].geometry[1].length - 1];
  assert.deepEqual(endA, [1000, 2000]);
  assert.deepEqual(endB, [1000, 2000]);
});
