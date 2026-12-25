import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreHotspots } from '../src/utils/crowdScoring.js';
import { applyTimeProfile, prepareDistrictPlaces } from '../src/utils/timeProfiles.js';
import {
  MAX_PLACE_SEARCH_RESULTS,
  formatPlaceCategoryLabel,
  getPlaceSearchNames,
  searchPlaces,
} from '../src/utils/placeSearch.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

test('searchPlaces finds named places across all categories including unlisted places, hubs, and alt names', () => {
  const sample = [
    {
      id: 'listed-temple',
      place_name: 'Jagannath Temple',
      rawNames: ['Sri Jagannath Mandir', 'Jagannath Temple'],
      category: 'temple',
      profileType: 'temple',
      chipGroup: 'Sights',
      lat: 19.8,
      lng: 85.81,
      isNamed: true,
      isListed: true,
      popularity: 3,
      timeScore: 85,
      level: 'Busy',
    },
    {
      id: 'unlisted-market',
      place_name: 'Local Corner Market',
      rawNames: ['Local Corner Market', 'Old Bazaar'],
      category: 'market',
      profileType: 'market',
      chipGroup: 'Markets',
      lat: 19.81,
      lng: 85.82,
      isNamed: true,
      isListed: false,
      popularity: 1,
      timeScore: 30,
      level: 'Calm',
    },
    {
      id: 'hub-hw',
      place_name: 'NH-16 Flyover Hub',
      rawNames: ['NH-16 Flyover Hub', 'National Highway 16'],
      sourceType: 'highway',
      category: 'highway',
      profileType: 'transport',
      chipGroup: 'Travel',
      isHub: true,
      lat: 20.29,
      lng: 85.82,
      isNamed: true,
      isListed: false,
      popularity: 2,
      timeScore: 52,
      level: 'Moderate',
    },
    {
      id: 'unnamed-spot',
      place_name: 'Unnamed temple',
      rawNames: [],
      category: 'temple',
      profileType: 'temple',
      chipGroup: 'Sights',
      lat: 19.82,
      lng: 85.83,
      isNamed: false,
      isListed: false,
      popularity: 1,
      timeScore: 20,
      level: 'Calm',
    },
  ];

  // Excludes unnamed places
  assert.deepEqual(searchPlaces('Unnamed', sample), []);

  // Searches alternate/raw names
  const altMatch = searchPlaces('Sri Jagannath', sample);
  assert.equal(altMatch.length, 1);
  assert.equal(altMatch[0].spot.id, 'listed-temple');
  assert.equal(altMatch[0].categoryLabel, 'Temple');
  assert.equal(altMatch[0].level, 'Busy');
  assert.equal(altMatch[0].matchedAltName, 'Sri Jagannath Mandir');

  // Searches unlisted places across categories
  const marketMatch = searchPlaces('Old Bazaar', sample);
  assert.equal(marketMatch.length, 1);
  assert.equal(marketMatch[0].spot.id, 'unlisted-market');
  assert.equal(marketMatch[0].categoryLabel, 'Market');
  assert.equal(marketMatch[0].level, 'Calm');

  // Searches crowd hubs
  const hubMatch = searchPlaces('National Highway', sample);
  assert.equal(hubMatch.length, 1);
  assert.equal(hubMatch[0].spot.id, 'hub-hw');
  assert.equal(hubMatch[0].categoryLabel, 'Highway');
  assert.equal(hubMatch[0].level, 'Moderate');

  // getPlaceSearchNames deduplicates case-insensitively
  assert.deepEqual(
    getPlaceSearchNames({ place_name: 'Puri Beach', rawNames: ['puri beach', 'Golden Beach'] }),
    ['Puri Beach', 'Golden Beach']
  );
  assert.equal(formatPlaceCategoryLabel({ category: 'beach' }), 'Beach');
  assert.equal(formatPlaceCategoryLabel({ category: 'transit' }), 'Transit');
});

test('searchPlaces caps results at 25 and works on real Khordha and Bengaluru Urban data', () => {
  assert.equal(MAX_PLACE_SEARCH_RESULTS, 25);

  const buPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'karnataka', 'bengaluru-urban-places.json'), 'utf8')
  );
  const buPop = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'karnataka', 'bengaluru-urban.json'), 'utf8')
  );
  const buPrep = prepareDistrictPlaces(buPlaces, buPop);
  const buScored = applyTimeProfile(
    scoreHotspots({
      hotspots: buPrep.places,
      holidays: [],
      liveAlerts: null,
      selectedDate: '2026-12-23',
      districtName: 'Bengaluru Urban',
      todayStr: '2026-12-25',
    }).scoredHotspots,
    '17:00'
  );

  const templeResults = searchPlaces('temple', buScored);
  assert.equal(templeResults.length, 25);
  assert.ok(templeResults.every((r) => r.spot.isNamed));
  assert.ok(templeResults.every((r) => ['Calm', 'Moderate', 'Busy'].includes(r.level)));
  assert.ok(templeResults.every((r) => Boolean(r.categoryLabel)));

  const khPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'odisha', 'khordha-places.json'), 'utf8')
  );
  const khPop = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'odisha', 'khordha.json'), 'utf8')
  );
  const khPrep = prepareDistrictPlaces(khPlaces, khPop);
  const khScored = applyTimeProfile(
    scoreHotspots({
      hotspots: khPrep.places,
      holidays: [],
      liveAlerts: null,
      selectedDate: '2026-12-23',
      districtName: 'Khordha',
      todayStr: '2026-12-25',
    }).scoredHotspots,
    '17:00'
  );

  const khStation = searchPlaces('Bhubaneswar', khScored);
  assert.ok(khStation.length >= 2);
  assert.equal(khStation[0].spot.place_name, 'Bhubaneswar');
  assert.equal(khStation[0].spot.chipGroup, 'Travel');
  assert.equal(khStation[0].categoryLabel, 'Transit');

  // Exact match ranks ahead of contains match
  const exactCheck = searchPlaces('Lingaraj Temple', khScored);
  assert.ok(exactCheck.length >= 1);
  assert.match(exactCheck[0].spot.place_name, /Lingaraj/i);
});
