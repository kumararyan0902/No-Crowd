import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getSearchBucketLetter,
  normalizeUnifiedQuery,
  rankUnifiedResults,
} from '../src/utils/unifiedSearch.js';
import { createSearchIndexLoader } from '../src/services/searchIndexLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function loadRealSearchIndexes(letter) {
  const dir = path.join(repoRoot, 'public/data/search');
  const districts = JSON.parse(fs.readFileSync(path.join(dir, 'districts.json'), 'utf8'));
  const cities = JSON.parse(fs.readFileSync(path.join(dir, 'cities.json'), 'utf8'));
  const placesPath = path.join(dir, `places-${letter}.json`);
  const places = fs.existsSync(placesPath)
    ? JSON.parse(fs.readFileSync(placesPath, 'utf8'))
    : [];
  return { districts, cities, places };
}

const sampleIndexes = {
  districts: [
    {
      districtKey: 'odisha/puri',
      name: 'Puri',
      state: 'Odisha',
      stateSlug: 'odisha',
      districtSlug: 'puri',
      altNames: [],
      popularity: 80,
    },
    {
      districtKey: 'karnataka/bengaluru-urban',
      name: 'Bengaluru Urban',
      state: 'Karnataka',
      stateSlug: 'karnataka',
      districtSlug: 'bengaluru-urban',
      altNames: ['Bangalore', 'Bengaluru'],
      popularity: 80,
    },
    {
      districtKey: 'west-bengal/paschim-bardhaman',
      name: 'Paschim Bardhaman',
      state: 'West Bengal',
      stateSlug: 'west-bengal',
      districtSlug: 'paschim-bardhaman',
      altNames: ['West Bardhaman'],
      popularity: 50,
    },
  ],
  cities: [
    {
      name: 'Puri',
      altNames: [],
      districtKey: 'odisha/puri',
      district: 'Puri',
      state: 'Odisha',
      lat: 19.80761,
      lng: 85.82525,
      kind: 'city',
      popularity: 74,
    },
    {
      name: 'Durgapur',
      altNames: [],
      districtKey: 'west-bengal/paschim-bardhaman',
      district: 'Paschim Bardhaman',
      state: 'West Bengal',
      lat: 23.5204,
      lng: 87.3119,
      kind: 'city',
      popularity: 84,
    },
    {
      name: 'Asansol',
      altNames: [],
      districtKey: 'west-bengal/paschim-bardhaman',
      district: 'Paschim Bardhaman',
      state: 'West Bengal',
      lat: 23.6739,
      lng: 86.9524,
      kind: 'city',
      popularity: 84,
    },
  ],
  places: [
    {
      name: 'Jagannath Temple',
      altNames: ['Shree Jagannath Temple'],
      districtKey: 'odisha/puri',
      district: 'Puri',
      state: 'Odisha',
      lat: 19.804765,
      lng: 85.818077,
      popularity: 3,
      placeKey: '19.80477,85.81808',
    },
    {
      name: 'Dadasaheb Phalke Film City',
      altNames: ['Film City', 'Film City Mumbai'],
      districtKey: 'maharashtra/mumbai-suburban',
      district: 'Mumbai Suburban',
      state: 'Maharashtra',
      lat: 19.158202,
      lng: 72.890356,
      popularity: 3,
      placeKey: '19.15820,72.89036',
    },
  ],
};

test('unified search requires 2 characters, ignores case/accents/spaces, and caps regular queries at 8 rows', () => {
  assert.deepEqual(rankUnifiedResults('', sampleIndexes), []);
  assert.deepEqual(rankUnifiedResults('p', sampleIndexes), []);
  assert.equal(normalizeUnifiedQuery('  Púrí   '), 'puri');
  assert.equal(getSearchBucketLetter('  Café'), 'c');
  assert.equal(getSearchBucketLetter('123 Gate'), 'other');

  const manyPlaces = Array.from({ length: 15 }, (_, i) => ({
    name: `Puri Spot ${i}`,
    altNames: [],
    districtKey: 'odisha/puri',
    district: 'Puri',
    state: 'Odisha',
    lat: 19.8,
    lng: 85.8,
    popularity: i,
    placeKey: `19.80000,85.8000${i}`,
  }));
  const capped = rankUnifiedResults('puri', { ...sampleIndexes, places: manyPlaces });
  assert.equal(capped.length, 8);
  assert.equal(capped[0].kind, 'city');
  assert.equal(capped[1].kind, 'district');
  assert.equal(capped[0].name, 'Puri');
  assert.equal(capped[1].name, 'Puri');
});

test('unified search orders exact -> starts-with -> contains -> token-match with City before District', () => {
  assert.equal(rankUnifiedResults('Bangalore', sampleIndexes)[0]?.districtKey, 'karnataka/bengaluru-urban');
  assert.equal(rankUnifiedResults('Bengaluru', sampleIndexes)[0]?.districtKey, 'karnataka/bengaluru-urban');
  assert.equal(rankUnifiedResults('Durgapur', sampleIndexes)[0]?.districtKey, 'west-bengal/paschim-bardhaman');
  assert.equal(rankUnifiedResults('Asansol', sampleIndexes)[0]?.districtKey, 'west-bengal/paschim-bardhaman');
  assert.equal(rankUnifiedResults('jagannath temple', sampleIndexes)[0]?.districtKey, 'odisha/puri');
  assert.equal(rankUnifiedResults('Film City Mumbai', sampleIndexes)[0]?.districtKey, 'maharashtra/mumbai-suburban');
});

test('searchIndexLoader lazy-loads only districts, cities, and letter bucket (no metros.json)', async () => {
  const calls = [];
  const loader = createSearchIndexLoader({
    baseUrl: '/',
    fetchImpl: async (url) => {
      calls.push(url);
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => [],
      };
    },
  });

  await loader.loadForQuery('');
  assert.equal(calls.length, 0);

  await Promise.all([loader.loadForQuery('puri'), loader.loadForQuery('puri')]);
  assert.deepEqual(
    calls.sort(),
    [
      '/data/search/cities.json',
      '/data/search/districts.json',
      '/data/search/places-p.json',
    ]
  );

  await loader.loadForQuery('puri');
  assert.equal(calls.length, 3);

  await loader.loadForQuery('khordha');
  assert.equal(calls.length, 4);
  assert.ok(calls.includes('/data/search/places-k.json'));
});

test('Rule D & E: metro panel removed; Mumbai shows two District rows; Delhi shows City then all 13 districts; City before District', () => {
  assert.equal(fs.existsSync(path.join(repoRoot, 'src/components/MetroPanel.jsx')), false);
  assert.equal(fs.existsSync(path.join(repoRoot, 'public/data/search/metros.json')), false);

  // Mumbai: Mumbai City & Mumbai Suburban as two consecutive District rows, no Mumbai City-type row.
  const mumbaiRows = rankUnifiedResults('Mumbai', loadRealSearchIndexes('m'));
  assert.equal(mumbaiRows[0]?.kind, 'district');
  assert.equal(mumbaiRows[0]?.name, 'Mumbai City');
  assert.equal(mumbaiRows[1]?.kind, 'district');
  assert.equal(mumbaiRows[1]?.name, 'Mumbai Suburban');
  assert.equal(
    mumbaiRows.some((r) => r.kind === 'city' && r.name.toLowerCase() === 'mumbai'),
    false
  );
  assert.equal(mumbaiRows.some((r) => /districts/i.test(r.subtitle || '')), false);

  // Delhi: Delhi City row first, then all 13 Delhi districts (14 rows total, scrollable).
  const delhiRows = rankUnifiedResults('Delhi', loadRealSearchIndexes('d'));
  assert.equal(delhiRows[0]?.kind, 'city');
  assert.equal(delhiRows[0]?.name, 'Delhi');
  assert.equal(delhiRows[0]?.districtKey, 'delhi/old-delhi');
  const delhiDistrictRows = delhiRows.slice(1);
  assert.equal(delhiDistrictRows.length, 13);
  assert.ok(delhiDistrictRows.every((r) => r.kind === 'district' && r.state === 'Delhi'));

  // City first, District second where both exist (Kolkata, Bengaluru, Puri).
  for (const [term, letter, expectedKey] of [
    ['Kolkata', 'k', 'west-bengal/kolkata'],
    ['Bengaluru', 'b', 'karnataka/bengaluru-urban'],
    ['Puri', 'p', 'odisha/puri'],
  ]) {
    const rows = rankUnifiedResults(term, loadRealSearchIndexes(letter));
    assert.equal(rows[0]?.kind, 'city', `${term}: expected City first`);
    assert.equal(rows[0]?.districtKey, expectedKey);
    assert.equal(rows[1]?.kind, 'district', `${term}: expected District second`);
    assert.equal(rows[1]?.districtKey, expectedKey);
  }

  // Durgapur and Asansol open Paschim Bardhaman at the city.
  for (const cityName of ['Durgapur', 'Asansol']) {
    const rows = rankUnifiedResults(cityName, loadRealSearchIndexes(cityName[0].toLowerCase()));
    assert.equal(rows[0]?.kind, 'city');
    assert.equal(rows[0]?.districtKey, 'west-bengal/paschim-bardhaman');
  }

  // Film City Mumbai alias still matches while typing.
  const filmResults = rankUnifiedResults('Film City Mumbai', loadRealSearchIndexes('f'));
  assert.equal(filmResults[0]?.name, 'Dadasaheb Phalke Film City');
  assert.equal(filmResults[0]?.districtKey, 'maharashtra/mumbai-suburban');
});
