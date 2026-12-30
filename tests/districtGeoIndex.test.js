import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HIDDEN_DISTRICT_KEYS } from '../src/data/districtAliases.js';
import { isPointInGeoJson } from '../src/utils/geoHelpers.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const indexPath = path.join(repoRoot, 'public/data/index.json');
const indexJson = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const districts = indexJson.districts;

test('public/data/index.json preserves all 784 entries and extends them with valid geo metadata', () => {
  const keys = Object.keys(districts);
  assert.equal(indexJson.count, 784);
  assert.equal(keys.length, 784);

  for (const key of keys) {
    const entry = districts[key];
    assert.equal(entry.hasBoundary, true, `${key} missing hasBoundary`);
    assert.ok(Array.isArray(entry.bbox) && entry.bbox.length === 4, `${key} invalid bbox`);
    const [south, west, north, east] = entry.bbox;
    assert.ok(south >= 5 && north <= 38 && south < north, `${key} bad lat bbox ${entry.bbox}`);
    assert.ok(west >= 67 && east <= 98 && west < east, `${key} bad lng bbox ${entry.bbox}`);

    assert.ok(Array.isArray(entry.centroid) && entry.centroid.length === 2, `${key} bad centroid`);
    assert.ok(
      Array.isArray(entry.labelPoint) && entry.labelPoint.length === 2,
      `${key} bad labelPoint`
    );
    assert.ok(Array.isArray(entry.neighbours), `${key} neighbours must be array`);

    for (const nb of entry.neighbours) {
      assert.ok(nb.includes('/'), `${key} neighbour must be state/district key: ${nb}`);
      assert.notEqual(nb, key, `${key} cannot neighbour itself`);
      assert.ok(districts[nb], `${key} neighbour missing from index: ${nb}`);
      assert.ok(!HIDDEN_DISTRICT_KEYS.has(nb), `${key} must not list hidden entry ${nb}`);
      assert.ok(
        districts[nb].neighbours.includes(key),
        `neighbour relation must be symmetric: ${key} <-> ${nb}`
      );
    }
  }
});

test('six spot-check districts have real non-circle outlines, inside labelPoints, and expected neighbours', () => {
  const checks = [
    { key: 'odisha/puri', mustNeighbour: 'odisha/khordha' },
    { key: 'odisha/khordha', mustNeighbour: 'odisha/puri' },
    { key: 'karnataka/bengaluru-urban', mustNeighbour: 'karnataka/bengaluru-north' },
    { key: 'maharashtra/mumbai-suburban', mustNeighbour: 'maharashtra/mumbai-city' },
    { key: 'west-bengal/kolkata', mustNeighbour: 'west-bengal/south-24-parganas' },
    { key: 'west-bengal/paschim-bardhaman', mustNeighbour: 'west-bengal/purba-bardhaman' },
  ];

  for (const { key, mustNeighbour } of checks) {
    const entry = districts[key];
    assert.ok(entry, `missing ${key}`);
    const filePath = path.join(
      repoRoot,
      'public/data/boundaries',
      entry.stateSlug,
      `${entry.districtSlug}.json`
    );
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    assert.ok(Array.isArray(parsed) && parsed.length === 1, `${key} must be 1-element geometry array`);
    const geom = parsed[0];
    assert.ok(geom.type === 'Polygon' || geom.type === 'MultiPolygon', `${key} invalid geometry type`);

    const [lat, lng] = entry.labelPoint;
    assert.equal(
      isPointInGeoJson(lat, lng, geom),
      true,
      `${key} labelPoint [${lat}, ${lng}] must lie inside simplified polygon`
    );
    assert.ok(
      entry.neighbours.includes(mustNeighbour),
      `${key} expected neighbour ${mustNeighbour}, got ${entry.neighbours.join(', ')}`
    );
  }
});

test('duplicate district slugs across states keep distinct entries and neighbour lists', () => {
  for (const pair of [
    ['chhattisgarh/balrampur', 'uttar-pradesh/balrampur'],
    ['chhattisgarh/bilaspur', 'himachal-pradesh/bilaspur'],
    ['himachal-pradesh/hamirpur', 'uttar-pradesh/hamirpur'],
    ['rajasthan/pratapgarh', 'uttar-pradesh/pratapgarh'],
  ]) {
    const [a, b] = pair;
    assert.notDeepEqual(districts[a].bbox, districts[b].bbox);
    assert.notDeepEqual(districts[a].labelPoint, districts[b].labelPoint);
    assert.ok(!districts[a].neighbours.includes(b));
  }
});
