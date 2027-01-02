import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  clearNeighbourHoverState,
  computeSafeMaxBounds,
  findNeighbourAtLngLat,
  getBoundsMidpoint,
  getFitPadding,
  getNeighbourSlideDurationMs,
  getSearchFlightDurationMs,
  getVisibleCenterOffset,
  setNeighbourHoverState,
} from '../src/utils/mapCamera.js';
import { haversineKm } from '../src/utils/geoHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('Rule C: search flight durations follow straight-line distance and reduced motion', () => {
  assert.equal(getSearchFlightDurationMs(0), 1200);
  assert.equal(getSearchFlightDurationMs(50), 1200);
  assert.equal(getSearchFlightDurationMs(100), 2500);
  assert.equal(getSearchFlightDurationMs(300), 2900);
  assert.equal(getSearchFlightDurationMs(800), 4400);
  assert.equal(getSearchFlightDurationMs(1000), 4500);
  assert.equal(getSearchFlightDurationMs(2000, true), 0);
  assert.equal(getSearchFlightDurationMs(10, true), 0);

  // Paschim Bardhaman -> Kolhapur is > 800 km -> clamped to 4500 ms
  const index = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/data/index.json'), 'utf8'));
  const pb = index.districts['west-bengal/paschim-bardhaman'].centroid;
  const kp = index.districts['maharashtra/kolhapur'].centroid;
  const distKm = haversineKm(pb[0], pb[1], kp[0], kp[1]);
  assert.ok(distKm > 800, `expected > 800 km, got ${distKm}`);
  assert.equal(getSearchFlightDurationMs(distKm), 4500);

  assert.equal(getNeighbourSlideDurationMs(false), 800);
  assert.equal(getNeighbourSlideDurationMs(true), 0);
});

test('Rule B, H, I: visible-area offset, bounds midpoint, and pre-Phase-3 maxBounds buffer', () => {
  assert.deepEqual(getFitPadding(1440), { top: 90, right: 300, bottom: 70, left: 40 });
  assert.deepEqual(getFitPadding(390), { top: 170, right: 16, bottom: 120, left: 16 });

  // Desktop 1440x900: visible X is 40..1140 (center 590 = 720 - 130), Y is 90..830 (center 460 = 450 + 10).
  assert.deepEqual(getVisibleCenterOffset(1440), [-130, 10]);
  assert.deepEqual(getVisibleCenterOffset(390), [0, 25]);
  assert.deepEqual(getBoundsMidpoint([[72, 19], [74, 21]]), [73, 20]);

  const fakeBounds = {
    getWest: () => 72,
    getEast: () => 74,
    getSouth: () => 19,
    getNorth: () => 21,
  };
  assert.deepEqual(computeSafeMaxBounds(fakeBounds), [
    [71.5, 18.5],
    [74.5, 21.5],
  ]);
});

test('Rule A & G: neighbour feature-state clears before every change and tracks unique state/district IDs', () => {
  const states = new Map();
  const ops = [];
  const fakeMap = {
    getSource: (id) => (id === 'neighbour-source' ? {} : null),
    removeFeatureState: ({ source }) => {
      ops.push(['remove', source]);
      states.clear();
    },
    setFeatureState: ({ source, id }, val) => {
      ops.push(['set', source, id, val.hover]);
      states.set(id, { ...val });
    },
  };
  const hoveredRef = { current: null };

  assert.equal(setNeighbourHoverState(fakeMap, hoveredRef, 'west-bengal/north-24-parganas'), true);
  assert.equal(hoveredRef.current, 'west-bengal/north-24-parganas');
  assert.equal(states.size, 1);
  assert.equal(states.get('west-bengal/north-24-parganas')?.hover, true);

  const opCountBefore = ops.length;
  assert.equal(setNeighbourHoverState(fakeMap, hoveredRef, 'west-bengal/north-24-parganas'), false);
  assert.equal(ops.length, opCountBefore);

  assert.equal(setNeighbourHoverState(fakeMap, hoveredRef, 'west-bengal/howrah'), true);
  assert.equal(states.size, 1);
  assert.equal(states.has('west-bengal/north-24-parganas'), false);
  assert.equal(states.get('west-bengal/howrah')?.hover, true);

  const sequence = [
    'maharashtra/thane',
    'maharashtra/palghar',
    'maharashtra/nashik',
    'maharashtra/pune',
    'maharashtra/raigad',
    'maharashtra/mumbai-suburban',
    'maharashtra/mumbai-city',
    'odisha/puri',
    'odisha/khordha',
    'odisha/cuttack',
    'odisha/angul',
    'odisha/dhenkanal',
  ];
  for (const key of sequence) {
    clearNeighbourHoverState(fakeMap, hoveredRef);
    assert.equal(hoveredRef.current, null);
    assert.equal(states.size, 0);
    setNeighbourHoverState(fakeMap, hoveredRef, key);
    assert.equal(states.size, 1);
    assert.equal(states.get(key)?.hover, true);
  }
  clearNeighbourHoverState(fakeMap, hoveredRef);
  assert.equal(hoveredRef.current, null);
  assert.equal(states.size, 0);
});

test('Rule A: findNeighbourAtLngLat accurately isolates Kolkata neighbours and excludes active district', () => {
  const index = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/data/index.json'), 'utf8')).districts;
  const loadGeom = (key) =>
    JSON.parse(fs.readFileSync(path.join(repoRoot, `public/data/boundaries/${key}.json`), 'utf8'))[0];

  const kolkataGeom = loadGeom('west-bengal/kolkata');
  const neighbours = ['west-bengal/howrah', 'west-bengal/north-24-parganas', 'west-bengal/south-24-parganas'].map(
    (key) => ({
      districtKey: key,
      bbox: index[key].bbox,
      boundary_geojson: loadGeom(key),
    })
  );

  // Inside Kolkata -> null (never highlight any neighbour)
  assert.equal(findNeighbourAtLngLat(22.5726, 88.3639, kolkataGeom, neighbours), null);
  // North 24 Parganas (east/northeast of Kolkata) -> never Howrah!
  assert.equal(
    findNeighbourAtLngLat(22.56, 88.45, kolkataGeom, neighbours),
    'west-bengal/north-24-parganas'
  );
  // Howrah (west of Kolkata)
  assert.equal(
    findNeighbourAtLngLat(22.55, 88.20, kolkataGeom, neighbours),
    'west-bengal/howrah'
  );
  // South 24 Parganas (south/southeast of Kolkata)
  assert.equal(
    findNeighbourAtLngLat(22.48, 88.42, kolkataGeom, neighbours),
    'west-bengal/south-24-parganas'
  );
  // Far outside -> null
  assert.equal(findNeighbourAtLngLat(20.0, 85.0, kolkataGeom, neighbours), null);
});
