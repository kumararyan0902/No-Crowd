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

const sampleIndexes = {
  metros: [
    {
      name: 'Mumbai',
      altNames: ['Bombay'],
      districts: ['maharashtra/mumbai-city', 'maharashtra/mumbai-suburban'],
      state: 'Maharashtra',
      popularity: 100,
    },
  ],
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
      altNames: ['Film City'],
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

test('unified search requires 2 characters, ignores case/accents/spaces, and caps at 8 rows', () => {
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
  assert.equal(capped[0].kind, 'district');
  assert.equal(capped[0].name, 'Puri');
});

test('unified search orders exact -> starts-with -> contains -> token-match and handles aliases and metros', () => {
  assert.equal(rankUnifiedResults('Bangalore', sampleIndexes)[0]?.districtKey, 'karnataka/bengaluru-urban');
  assert.equal(rankUnifiedResults('Bengaluru', sampleIndexes)[0]?.districtKey, 'karnataka/bengaluru-urban');
  assert.equal(rankUnifiedResults('Durgapur', sampleIndexes)[0]?.districtKey, 'west-bengal/paschim-bardhaman');
  assert.equal(rankUnifiedResults('Asansol', sampleIndexes)[0]?.districtKey, 'west-bengal/paschim-bardhaman');
  assert.equal(rankUnifiedResults('Mumbai', sampleIndexes)[0]?.kind, 'metro');
  assert.equal(rankUnifiedResults('Mumbai', sampleIndexes)[0]?.subtitle, 'City · 2 districts · Maharashtra');
  const kolkataMetro = rankUnifiedResults('Kolkata', {
    metros: [{ name: 'Kolkata', altNames: [], districts: ['west-bengal/kolkata'], state: 'West Bengal', popularity: 99 }],
  });
  assert.equal(kolkataMetro[0]?.subtitle, 'City · 1 district · West Bengal');
  assert.equal(rankUnifiedResults('jagannath temple', sampleIndexes)[0]?.districtKey, 'odisha/puri');
  assert.equal(rankUnifiedResults('Film City Mumbai', sampleIndexes)[0]?.districtKey, 'maharashtra/mumbai-suburban');
});

test('searchIndexLoader lazy-loads only on query, caches files, and deduplicates concurrent fetches', async () => {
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

  // Empty query triggers zero fetches
  await loader.loadForQuery('');
  assert.equal(calls.length, 0);

  // Concurrent loads for "puri" fetch districts/cities/metros/places-p once each
  await Promise.all([loader.loadForQuery('puri'), loader.loadForQuery('puri')]);
  assert.deepEqual(
    calls.sort(),
    [
      '/data/search/cities.json',
      '/data/search/districts.json',
      '/data/search/metros.json',
      '/data/search/places-p.json',
    ]
  );

  // Repeat query reuses cache with zero new requests
  await loader.loadForQuery('puri');
  assert.equal(calls.length, 4);

  // Different starting letter loads only its new places bucket
  await loader.loadForQuery('khordha');
  assert.equal(calls.length, 5);
  assert.ok(calls.includes('/data/search/places-k.json'));
});

test('Kolkata metro includes 4 verified West Bengal districts and Film City Mumbai matches while typing', () => {
  const indexJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/data/index.json'), 'utf8'));
  const metros = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/data/search/metros.json'), 'utf8'));
  const kolkata = metros.find((m) => m.name === 'Kolkata');
  assert.ok(kolkata);
  const expectedKolkata = [
    'west-bengal/howrah',
    'west-bengal/kolkata',
    'west-bengal/north-24-parganas',
    'west-bengal/south-24-parganas',
  ];
  assert.deepEqual(kolkata.districts, expectedKolkata);
  for (const key of expectedKolkata) {
    assert.ok(indexJson.districts[key], `missing ${key} in index.json`);
  }

  const placesF = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/data/search/places-f.json'), 'utf8'));
  const filmResults = rankUnifiedResults('Film City Mumbai', {
    districts: [],
    cities: [],
    metros: [],
    places: placesF,
  });
  assert.equal(filmResults[0]?.name, 'Dadasaheb Phalke Film City');
  assert.equal(filmResults[0]?.districtKey, 'maharashtra/mumbai-suburban');

  const filmShort = rankUnifiedResults('Film City', {
    districts: [],
    cities: [],
    metros: [],
    places: placesF,
  });
  assert.equal(filmShort[0]?.name, 'Dadasaheb Phalke Film City');
});
