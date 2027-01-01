import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreHotspots } from '../src/utils/crowdScoring.js';
import {
  ALL_FILTER,
  CHIP_GROUPS,
  FILTER_GROUPS,
  TIME_MULTIPLIERS,
  mapSourceTypeToCategory,
  getProfileType,
  getChipGroup,
  prepareDistrictPlaces,
  applyTimeProfile,
  computeTimeScore,
  getCrowdLevel,
  computeBestTime,
  findCalmerOption,
  buildPanelSections,
  isCrowdHub,
  MAX_GLOW_PLACES_PER_CATEGORY,
  selectHeatmapGlowPlaces,
} from '../src/utils/timeProfiles.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

test('Rule C category mapping, chip groups, and beach-in-name handling', () => {
  assert.equal(mapSourceTypeToCategory('place_of_worship'), 'temple');
  assert.equal(mapSourceTypeToCategory('beach'), 'beach');
  assert.equal(mapSourceTypeToCategory('attraction', 'Konark Sun Temple'), 'sight');
  assert.equal(mapSourceTypeToCategory('attraction', 'Model Beach'), 'beach');
  assert.equal(mapSourceTypeToCategory('museum', 'Archeological Museum, Konark'), 'sight');
  assert.equal(mapSourceTypeToCategory('park', 'Mahatma Gandhi Park'), 'sight');
  assert.equal(mapSourceTypeToCategory('mall'), 'market');
  assert.equal(mapSourceTypeToCategory('clothes'), 'market');
  assert.equal(mapSourceTypeToCategory('electronics'), 'market');
  assert.equal(mapSourceTypeToCategory('bakery'), 'market');
  assert.equal(mapSourceTypeToCategory('confectionery'), 'market');
  assert.equal(mapSourceTypeToCategory('station'), 'transit');
  assert.equal(mapSourceTypeToCategory('halt'), 'transit');
  assert.equal(mapSourceTypeToCategory('bus_station'), 'transit');
  assert.equal(mapSourceTypeToCategory('bus_stop', 'Chandrabhaga beach'), 'transit');
  assert.equal(mapSourceTypeToCategory('highway'), 'highway');

  // Hidden types
  assert.equal(mapSourceTypeToCategory('hotel'), null);
  assert.equal(mapSourceTypeToCategory('clinic', 'UPHC, Swargadwar'), null);
  assert.equal(mapSourceTypeToCategory('hospital'), null);
  assert.equal(mapSourceTypeToCategory('restaurant'), null);

  assert.equal(getProfileType('highway'), 'transport');
  assert.equal(getProfileType('transit'), 'transport');
  assert.equal(getChipGroup('temple'), 'Sights');
  assert.equal(getChipGroup('beach'), 'Sights');
  assert.equal(getChipGroup('sight'), 'Sights');
  assert.equal(getChipGroup('market'), 'Markets');
  assert.equal(getChipGroup('highway'), 'Travel');
  assert.equal(getChipGroup('transit'), 'Travel');
});

test('TIME_MULTIPLIERS and computeTimeScore clamp [0, 100] and map Busy/Moderate/Calm levels', () => {
  assert.equal(TIME_MULTIPLIERS.temple['00-04'], 0.10);
  assert.equal(TIME_MULTIPLIERS.beach['16-19'], 1.00);
  assert.equal(TIME_MULTIPLIERS.market['11-15'], 0.65);
  assert.equal(TIME_MULTIPLIERS.transport['08-10'], 1.00);
  assert.equal(TIME_MULTIPLIERS.sight['11-15'], 1.00);

  assert.equal(computeTimeScore(85, 'temple', 19), 85);
  assert.equal(computeTimeScore(85, 'temple', 1), 9);
  assert.equal(computeTimeScore(85, 'sight', 19), 72);
  assert.equal(computeTimeScore(40, 'transit', 19), 38);
  assert.equal(computeTimeScore(40, 'transit', 1), 10);
  assert.equal(computeTimeScore(120, 'temple', 19), 100);

  assert.equal(getCrowdLevel(60), 'Busy');
  assert.equal(getCrowdLevel(59), 'Moderate');
  assert.equal(getCrowdLevel(35), 'Moderate');
  assert.equal(getCrowdLevel(34), 'Calm');
});

test('prepareDistrictPlaces handles no-popularity-file fallback (base 40) and unnamed fallbacks', () => {
  const raw = [
    { lat: 20.1, lng: 85.8, type: 'place_of_worship', name: null, name_en: null },
    { lat: 20.11, lng: 85.81, type: 'bus_stop', name: null, name_en: null },
    { lat: 20.12, lng: 85.82, type: 'hotel', name: 'Ignored Hotel', name_en: null },
  ];

  const { places, hasPopularityData } = prepareDistrictPlaces(raw, null);
  assert.equal(hasPopularityData, false);
  assert.equal(places.length, 2);
  assert.equal(places[0].place_name, 'Unnamed temple');
  assert.equal(places[0].isNamed, false);
  assert.equal(places[0].base_crowd_score, 40);
  assert.equal(places[1].place_name, 'Bus stop');
  assert.equal(places[1].base_crowd_score, 40);
});

test('Real puri-places.json + popularity/puri.json merge cleanly with zero ambiguous matches', () => {
  const puriPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'odisha', 'puri-places.json'), 'utf8')
  );
  const puriPopularity = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'odisha', 'puri.json'), 'utf8')
  );

  const { places, hasPopularityData, ambiguousMatches } = prepareDistrictPlaces(
    puriPlaces,
    puriPopularity
  );

  assert.equal(hasPopularityData, true);
  assert.deepEqual(ambiguousMatches, []);

  // 189 Rule-C places from puri-places.json + 3 inline places + 1 bulk addition = 193
  assert.equal(places.length, 193);

  const listed = places.filter((p) => p.isListed);
  assert.equal(listed.length, 14);

  const byName = new Map(listed.map((p) => [p.place_name, p]));
  assert.equal(byName.get('Jagannath Temple').base_crowd_score, 70);
  assert.equal(byName.get('Puri Beach').base_crowd_score, 70);
  assert.equal(byName.get('Konark Sun Temple').category, 'sight');
  assert.equal(byName.get('Konark Sun Temple').base_crowd_score, 70);
  assert.equal(byName.get('Loknath Temple').base_crowd_score, 40);
  assert.equal(byName.get('Puri Railway Station').category, 'transit');
  assert.equal(byName.get('Puri Bus Stand').category, 'transit');
  assert.equal(byName.get('Swargadwar Market').category, 'market');
  assert.equal(byName.get('Grand Road').category, 'market');
  assert.equal(byName.get('Model Beach').category, 'beach');
  assert.equal(byName.get('Model Beach').base_crowd_score, 18);

  // Check Saturday 7 PM vs 1 AM scoring
  const { scoredHotspots } = scoreHotspots({
    hotspots: places,
    holidays: [],
    liveAlerts: null,
    selectedDate: '2026-12-12', // Saturday
    districtName: 'Puri',
    todayStr: '2026-12-01',
  });

  const sat7pm = applyTimeProfile(scoredHotspots, '19:00');
  const sat7pmByName = new Map(sat7pm.filter((p) => p.isListed).map((p) => [p.place_name, p]));
  assert.equal(sat7pmByName.get('Jagannath Temple').timeScore, 85);
  assert.equal(sat7pmByName.get('Jagannath Temple').level, 'Busy');
  assert.equal(sat7pmByName.get('Puri Beach').timeScore, 85);
  assert.equal(sat7pmByName.get('Konark Sun Temple').timeScore, 72);
  assert.equal(sat7pmByName.get('Puri Railway Station').timeScore, 38);
  assert.equal(sat7pmByName.get('Puri Bus Stand').timeScore, 38);
  assert.equal(sat7pmByName.get('Chandrabhaga Beach').timeScore, 33);
  assert.equal(sat7pmByName.get('Chandrabhaga Beach').level, 'Calm');

  // Calmer option for Puri Beach on Sat 7 PM -> Model Beach (tied at 33 with Chandrabhaga Beach, nearer to Puri Beach)
  assert.equal(
    findCalmerOption(sat7pmByName.get('Puri Beach'), sat7pm, true),
    'Calmer option: Model Beach'
  );
  assert.equal(
    findCalmerOption(sat7pmByName.get('Chandrabhaga Beach'), sat7pm, true),
    'Already a calm choice'
  );

  // 1 AM Saturday -> all listed places Calm
  const sat1am = applyTimeProfile(scoredHotspots, '01:00');
  for (const spot of sat1am.filter((p) => p.isListed)) {
    assert.equal(spot.level, 'Calm');
  }
});

test('computeBestTime handles today, future dates, late hours, and all formatting branches', () => {
  // Saturday beach (dayScore 85): 06-07 (43), 08-10 (38), 11-15 (30 -> min 30), 16-19 (85), 20-21 (64)
  // Good hours within +10 of 30 => <= 40 => hours 8..15 (8 hours) vs 6..7 (43 > 40)
  // Let's also test dayScore=50 beach: 06-07 (25), 08-10 (23), 11-15 (18), 16-19 (50), 20-21 (38)
  // min=18, good <= 28 => hours 6..15 -> starts at 6 -> "before 4 PM"
  assert.equal(
    computeBestTime({
      dayScore: 50,
      category: 'beach',
      selectedDate: '2026-12-12',
      todayStr: '2026-12-12',
      realCurrentHour: 5,
    }),
    'Best time today: before 4 PM'
  );

  // Today at 10 AM: candidates 10..21; dayScore=50 beach -> 10..15 good (23, 18) -> starts at realCurrentHour 10
  assert.equal(
    computeBestTime({
      dayScore: 50,
      category: 'beach',
      selectedDate: '2026-12-12',
      todayStr: '2026-12-12',
      realCurrentHour: 10,
    }),
    'Best time today: now until 4 PM'
  );

  // Today past 9 PM -> visit tomorrow
  assert.equal(
    computeBestTime({
      dayScore: 50,
      category: 'beach',
      selectedDate: '2026-12-12',
      todayStr: '2026-12-12',
      realCurrentHour: 22,
    }),
    'Best time today: visit tomorrow'
  );

  // Future Monday with very low dayScore (10): all candidate hours within 10 points -> any time
  assert.equal(
    computeBestTime({
      dayScore: 10,
      category: 'temple',
      selectedDate: '2026-12-14',
      todayStr: '2026-12-12',
      realCurrentHour: 10,
    }),
    'Best time on Mon: any time'
  );

  // Sight (dayScore 60): 06-07 (18), 08-10 (45), 11-15 (60), 16-19 (51), 20-21 (21)
  // min=18, good <= 28 -> 6..7 and 20..21 (tie length 2, earliest wins -> before 8 AM)
  assert.equal(
    computeBestTime({
      dayScore: 60,
      category: 'sight',
      selectedDate: '2026-12-14',
      todayStr: '2026-12-12',
      realCurrentHour: 10,
    }),
    'Best time on Mon: before 8 AM'
  );

  // Midday lull temple (dayScore 70) on Mon: 06-07 (56), 08-10 (70), 11-15 (49), 16-19 (70), 20-21 (49)
  // min=49, good <= 59 -> 6..7 (2), 11..15 (5), 20..21 (2) -> longest is 11..15 -> 11 AM – 4 PM
  assert.equal(
    computeBestTime({
      dayScore: 70,
      category: 'temple',
      selectedDate: '2026-12-14',
      todayStr: '2026-12-12',
      realCurrentHour: 10,
    }),
    'Best time on Mon: 11 AM – 4 PM'
  );

  // Market (dayScore 85) with today at 18: 18..19 (85), 20..21 (68) -> min=68, good <=78 -> 20..21 -> after 8 PM
  assert.equal(
    computeBestTime({
      dayScore: 85,
      category: 'market',
      selectedDate: '2026-12-12',
      todayStr: '2026-12-12',
      realCurrentHour: 18,
    }),
    'Best time today: after 8 PM'
  );
});

test('findCalmerOption enforces same type, 15-pt drop, non-Busy, 40km limit, and no-popularity fallback', () => {
  const target = {
    id: 'a',
    place_name: 'Main Temple',
    category: 'temple',
    profileType: 'temple',
    lat: 19.8,
    lng: 85.82,
    timeScore: 70,
    level: 'Busy',
    isListed: true,
    isNamed: true,
  };

  const candidates = [
    target,
    // Different type (beach) - ignored
    {
      id: 'b1',
      place_name: 'Calm Beach',
      category: 'beach',
      profileType: 'beach',
      lat: 19.805,
      lng: 85.825,
      timeScore: 20,
      level: 'Calm',
      isListed: true,
      isNamed: true,
    },
    // Unnamed - ignored
    {
      id: 't0',
      place_name: 'Unnamed temple',
      category: 'temple',
      profileType: 'temple',
      lat: 19.805,
      lng: 85.825,
      timeScore: 20,
      level: 'Calm',
      isListed: true,
      isNamed: false,
    },
    // Unlisted - ignored
    {
      id: 't1',
      place_name: 'Unlisted Temple',
      category: 'temple',
      profileType: 'temple',
      lat: 19.805,
      lng: 85.825,
      timeScore: 20,
      level: 'Calm',
      isListed: false,
      isNamed: true,
    },
    // > 40km away - ignored
    {
      id: 't2',
      place_name: 'Distant Temple',
      category: 'temple',
      profileType: 'temple',
      lat: 20.5,
      lng: 85.82,
      timeScore: 15,
      level: 'Calm',
      isListed: true,
      isNamed: true,
    },
    // Valid tie on lowest score (35): pick nearest
    {
      id: 't3',
      place_name: 'Farther Calm Temple',
      category: 'temple',
      profileType: 'temple',
      lat: 19.95,
      lng: 85.82,
      timeScore: 35,
      level: 'Moderate',
      isListed: true,
      isNamed: true,
    },
    {
      id: 't4',
      place_name: 'Closer Calm Temple',
      category: 'temple',
      profileType: 'temple',
      lat: 19.82,
      lng: 85.82,
      timeScore: 35,
      level: 'Moderate',
      isListed: true,
      isNamed: true,
    },
  ];

  assert.equal(
    findCalmerOption(target, candidates, false),
    'Calmer option: not available yet'
  );
  assert.equal(
    findCalmerOption(target, candidates, true),
    'Calmer option: Closer Calm Temple'
  );
  assert.equal(
    findCalmerOption(target, [target], true),
    'Calmer option: none nearby'
  );
});

test('buildPanelSections handles now/at headings, late-night message, no-popularity, ties, and calm ordering', () => {
  const sample = [
    { id: '1', place_name: 'Puri Beach', chipGroup: 'Sights', isListed: true, isNamed: true, popularity: 3, timeScore: 85, level: 'Busy' },
    { id: '2', place_name: 'Jagannath Temple', chipGroup: 'Sights', isListed: true, isNamed: true, popularity: 3, timeScore: 85, level: 'Busy' },
    { id: '3', place_name: 'Konark Sun Temple', chipGroup: 'Sights', isListed: true, isNamed: true, popularity: 3, timeScore: 72, level: 'Busy' },
    { id: '4', place_name: 'Model Beach', chipGroup: 'Sights', isListed: true, isNamed: true, popularity: 1, timeScore: 33, level: 'Calm' },
    { id: '5', place_name: 'Chandrabhaga Beach', chipGroup: 'Sights', isListed: true, isNamed: true, popularity: 1, timeScore: 33, level: 'Calm' },
    { id: '6', place_name: 'Grand Road', chipGroup: 'Markets', category: 'market', isListed: true, isNamed: true, popularity: 2, timeScore: 55, level: 'Moderate' },
    { id: '7', place_name: 'Swargadwar Market', chipGroup: 'Markets', category: 'market', isListed: true, isNamed: true, popularity: 2, timeScore: 55, level: 'Moderate' },
  ];

  // No popularity file -> only no_popularity mode
  const noPop = buildPanelSections({
    timeScoredHotspots: sample,
    activeChip: 'Sights',
    hasPopularityData: false,
    selectedDate: '2026-12-13',
    selectedTime: '23:00',
    todayStr: '2026-12-13',
    currentHour: 23,
  });
  assert.equal(noPop.mode, 'no_popularity');

  // Same date and hour with only Calm spots -> "Nothing busy right now" + late-night calm replacement
  const calmOnly = sample.filter((s) => s.level === 'Calm');
  const lateNowCalmOnly = buildPanelSections({
    timeScoredHotspots: calmOnly,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-13',
    selectedTime: '23:00',
    todayStr: '2026-12-13',
    currentHour: 23,
  });
  assert.equal(lateNowCalmOnly.busiestHeading, 'Busiest now');
  assert.equal(lateNowCalmOnly.busiestRows.length, 0);
  assert.equal(lateNowCalmOnly.busiestEmptyText, 'Nothing busy right now');
  assert.equal(lateNowCalmOnly.calmHeading, 'Calm now');
  assert.equal(lateNowCalmOnly.calmRows.length, 0);
  assert.equal(lateNowCalmOnly.calmEmptyText, 'Most places are closed or quiet now');

  // Another hour with only Calm spots -> "Nothing busy at 1 AM"
  const otherHourCalmOnly = buildPanelSections({
    timeScoredHotspots: calmOnly,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-13',
    selectedTime: '01:00',
    todayStr: '2026-12-13',
    currentHour: 23,
  });
  assert.equal(otherHourCalmOnly.busiestRows.length, 0);
  assert.equal(otherHourCalmOnly.busiestEmptyText, 'Nothing busy at 1 AM');

  // Same date and hour with Busy spots -> "Busiest now" + "Calm now"
  const lateNow = buildPanelSections({
    timeScoredHotspots: sample,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-13',
    selectedTime: '23:00',
    todayStr: '2026-12-13',
    currentHour: 23,
  });
  assert.equal(lateNow.busiestHeading, 'Busiest now');
  assert.equal(lateNow.busiestRows.length, 3);
  assert.equal(lateNow.calmHeading, 'Calm now');
  assert.equal(lateNow.calmRows.length, 0);
  assert.equal(lateNow.calmEmptyText, 'Most places are closed or quiet now');

  // Future Saturday 7 PM -> "at 7 PM", tie break A-Z (Jagannath Temple before Puri Beach), Calm sorted A-Z
  const sat7pm = buildPanelSections({
    timeScoredHotspots: sample,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-19',
    selectedTime: '19:00',
    todayStr: '2026-12-13',
    currentHour: 23,
  });
  assert.equal(sat7pm.busiestHeading, 'Busiest at 7 PM');
  assert.equal(sat7pm.calmHeading, 'Calm at 7 PM');
  assert.deepEqual(sat7pm.busiestRows.map((r) => r.place_name), [
    'Jagannath Temple',
    'Puri Beach',
    'Konark Sun Temple',
  ]);
  assert.deepEqual(sat7pm.calmRows.map((r) => r.place_name), [
    'Chandrabhaga Beach',
    'Model Beach',
  ]);

  // Markets at Sat 7 PM -> 2 busiest rows, no calm places -> "Go later" (market drops at 8 PM)
  const markets = buildPanelSections({
    timeScoredHotspots: sample,
    activeChip: 'Markets',
    hasPopularityData: true,
    selectedDate: '2026-12-19',
    selectedTime: '19:00',
    todayStr: '2026-12-13',
    currentHour: 23,
  });
  assert.equal(markets.busiestRows.length, 2);
  assert.equal(markets.calmHeading, 'Go later');
  assert.equal(markets.isGoLaterFallback, true);
  assert.equal(markets.hideCalmSection, false);
  assert.deepEqual(markets.calmRows.map((r) => r.place_name), [
    'Grand Road',
    'Swargadwar Market',
  ]);
  assert.ok(markets.calmRows.every((r) => r.nextCalmerTime === 'After 8 PM'));

  // Markets at Sat 9 PM -> no later calmer window left -> hide section completely
  const marketsLate = buildPanelSections({
    timeScoredHotspots: sample,
    activeChip: 'Markets',
    hasPopularityData: true,
    selectedDate: '2026-12-19',
    selectedTime: '21:00',
    todayStr: '2026-12-13',
    currentHour: 21,
  });
  assert.equal(marketsLate.hideCalmSection, true);
  assert.equal(marketsLate.calmRows.length, 0);

  // Empty group -> empty_group mode
  const empty = buildPanelSections({
    timeScoredHotspots: sample,
    activeChip: 'Travel',
    hasPopularityData: true,
    selectedDate: '2026-12-19',
    selectedTime: '19:00',
    todayStr: '2026-12-13',
    currentHour: 23,
  });
  assert.equal(empty.mode, 'empty_group');
});

test('prepareDistrictPlaces treats empty popularity array as no popularity data', () => {
  const raw = [{ lat: 20.1, lng: 85.8, type: 'place_of_worship', name: 'Test Temple' }];
  const { places, hasPopularityData } = prepareDistrictPlaces(raw, []);

  assert.equal(hasPopularityData, false);
  assert.equal(places[0].base_crowd_score, 40);
  assert.equal(places[0].popularity, null);
});

test('selectHeatmapGlowPlaces caps at 40, keeps hubs and selected place everywhere', () => {
  assert.equal(MAX_GLOW_PLACES_PER_CATEGORY, 40);
  assert.deepEqual(selectHeatmapGlowPlaces([]), []);
  assert.deepEqual(selectHeatmapGlowPlaces([{ lat: NaN, lng: 77, isListed: true }]), []);

  // 60 listed places + 100 unlisted places -> returns top 40 listed by popularity then score then name
  const synthetic = [];
  for (let i = 0; i < 100; i++) {
    synthetic.push({
      id: `unlisted-${i}`,
      place_name: `Unlisted ${i}`,
      sourceType: 'place_of_worship',
      lat: 12.9 + i * 0.001,
      lng: 77.5,
      isListed: false,
      isNamed: true,
      popularity: 1,
      timeScore: 90,
    });
  }
  for (let i = 0; i < 60; i++) {
    synthetic.push({
      id: `listed-${i}`,
      place_name: `Listed ${String(i).padStart(2, '0')}`,
      sourceType: 'attraction',
      lat: 12.9 + i * 0.001,
      lng: 77.6,
      isListed: true,
      isNamed: true,
      popularity: i < 10 ? 3 : i < 35 ? 2 : 1,
      timeScore: i < 10 ? 80 : i < 35 ? 50 : 20,
    });
  }
  const glow = selectHeatmapGlowPlaces(synthetic);
  assert.equal(glow.length, 40);
  assert.equal(glow.every((p) => p.isListed), true);
  assert.equal(glow.filter((p) => p.popularity === 3).length, 10);
  assert.equal(glow.filter((p) => p.popularity === 2).length, 25);
  assert.equal(glow.filter((p) => p.popularity === 1).length, 5);
  // Original array is untouched
  assert.equal(synthetic.length, 160);

  // Selected place outside top 40 is always added to glow set
  const withSelected = selectHeatmapGlowPlaces(synthetic, 40, { selectedId: 'unlisted-99' });
  assert.equal(withSelected.length, 41);
  assert.ok(withSelected.some((p) => p.id === 'unlisted-99'));

  // Crowd hubs (isHub or highway) are always included
  assert.equal(isCrowdHub({ sourceType: 'highway', isListed: false }), true);
  assert.equal(isCrowdHub({ isHub: true, isListed: false }), true);
  assert.equal(isCrowdHub({ isListed: true, popularity: 3 }), true);
  assert.equal(isCrowdHub({ isListed: false, popularity: 1, sourceType: 'place_of_worship' }), false);

  const hubExtra = [
    ...synthetic,
    {
      id: 'hub-hw',
      place_name: 'NH Hub',
      sourceType: 'highway',
      lat: 12.99,
      lng: 77.7,
      isListed: false,
      isNamed: true,
      popularity: 1,
      timeScore: 10,
    },
  ];
  const withHub = selectHeatmapGlowPlaces(hubExtra, 40);
  assert.equal(withHub.length, 40);
  assert.ok(withHub.some((p) => p.id === 'hub-hw'));

  // No popularity data (no listed places) -> still caps at 40, preferring named over unnamed
  const noPopSpots = [];
  for (let i = 0; i < 30; i++) {
    noPopSpots.push({
      id: `unnamed-${i}`,
      place_name: `Unnamed ${i}`,
      sourceType: 'place_of_worship',
      lat: 12.9 + i * 0.001,
      lng: 77.5,
      isListed: false,
      isNamed: false,
      popularity: null,
      timeScore: 50,
    });
  }
  for (let i = 0; i < 25; i++) {
    noPopSpots.push({
      id: `named-${i}`,
      place_name: `Named ${i}`,
      sourceType: 'place_of_worship',
      lat: 12.9 + i * 0.001,
      lng: 77.6,
      isListed: false,
      isNamed: true,
      popularity: null,
      timeScore: 30,
    });
  }
  const noPopGlow = selectHeatmapGlowPlaces(noPopSpots);
  assert.equal(noPopGlow.length, 40);
  assert.equal(noPopGlow.filter((p) => p.isNamed).length, 25);
  assert.equal(noPopGlow.filter((p) => !p.isNamed).length, 15);

  // Real Bengaluru Urban Sights (>400): 40 glows, all listed now that 48 listed sights exist
  const buPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'karnataka', 'bengaluru-urban-places.json'), 'utf8')
  );
  const buPop = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'karnataka', 'bengaluru-urban.json'), 'utf8')
  );
  const buPrep = prepareDistrictPlaces(buPlaces, buPop);
  const buSights = buPrep.places.filter((p) => p.chipGroup === 'Sights');
  assert.equal(buSights.length, 1548);
  const buGlow = selectHeatmapGlowPlaces(buSights);
  assert.equal(buGlow.length, 40);
  assert.equal(buGlow.filter((p) => p.isListed).length, 40);

  // Real Mumbai Suburban Sights: 40 glows including all 24 listed
  const msPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'maharashtra', 'mumbai-suburban-places.json'), 'utf8')
  );
  const msPop = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'maharashtra', 'mumbai-suburban.json'), 'utf8')
  );
  const msPrep = prepareDistrictPlaces(msPlaces, msPop);
  const msSights = msPrep.places.filter((p) => p.chipGroup === 'Sights');
  const msGlow = selectHeatmapGlowPlaces(msSights);
  assert.equal(msGlow.length, 40);
  assert.equal(msGlow.filter((p) => p.isListed).length, 24);

  // Real Khordha, Cuttack, Puri keep listed places in the glow set up to the 40 cap
  for (const [slug, chip, expectedListed] of [
    ['khordha', 'Sights', 28],
    ['khordha', 'Markets', 22],
    ['khordha', 'Travel', 83],
    ['cuttack', 'Sights', 22],
    ['cuttack', 'Markets', 8],
    ['cuttack', 'Travel', 26],
    ['puri', 'Sights', 9],
    ['puri', 'Markets', 3],
    ['puri', 'Travel', 2],
  ]) {
    const places = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'odisha', `${slug}-places.json`), 'utf8')
    );
    const pop = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'odisha', `${slug}.json`), 'utf8')
    );
    const prep = prepareDistrictPlaces(places, pop);
    const chipSpots = prep.places.filter((p) => p.chipGroup === chip);
    const chipGlow = selectHeatmapGlowPlaces(chipSpots);
    const listedInChip = chipSpots.filter((p) => p.isListed);
    assert.equal(listedInChip.length, expectedListed, `${slug} ${chip} listed count`);
    assert.ok(chipGlow.length <= MAX_GLOW_PLACES_PER_CATEGORY);
    assert.equal(
      chipGlow.filter((p) => p.isListed).length,
      Math.min(listedInChip.length, MAX_GLOW_PLACES_PER_CATEGORY),
      `${slug} ${chip} fills glow set with listed places up to cap`
    );
  }
});

test('buildPanelSections keeps Calm now when calm exists, replaces with Go later when none calm, and hides if no later window', () => {
  const buPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'karnataka', 'bengaluru-urban-places.json'), 'utf8')
  );
  const buPop = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'karnataka', 'bengaluru-urban.json'), 'utf8')
  );
  const buPrep = prepareDistrictPlaces(buPlaces, buPop);

  // Normal weekday: Wed 23 Dec 2026, 4 PM -> genuinely Calm sights exist
  const weekdayDay = scoreHotspots({
    hotspots: buPrep.places,
    holidays: [],
    liveAlerts: null,
    selectedDate: '2026-12-23',
    districtName: 'Bengaluru Urban',
    todayStr: '2026-12-25',
  }).scoredHotspots;
  const weekdayTime = applyTimeProfile(weekdayDay, '16:00');
  const weekdayPanel = buildPanelSections({
    timeScoredHotspots: weekdayTime,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-23',
    selectedTime: '16:00',
    todayStr: '2026-12-25',
    currentHour: 16,
  });
  assert.equal(weekdayPanel.calmHeading, 'Calm at 4 PM');
  assert.equal(weekdayPanel.isGoLaterFallback, false);
  assert.equal(weekdayPanel.hideCalmSection, false);
  assert.equal(weekdayPanel.calmRows.length, 2);
  assert.ok(weekdayPanel.calmRows.every((r) => r.level === 'Calm' && r.timeScore < 35));

  // Weekend Fri 25 Dec 2026, 4 PM -> 0 truly calm -> "Go later" with up to 3 well-known places + next calmer time.
  // Use a small fixed fixture because real Bengaluru Urban now includes calm newly added sights.
  const fixedBusySights = Array.from({ length: 4 }, (_, i) => ({
    id: `busy-sight-${i}`,
    place_name: `Busy Sight ${i}`,
    sourceType: 'attraction',
    category: 'sight',
    profileType: 'sight',
    chipGroup: 'Sights',
    isListed: true,
    isNamed: true,
    popularity: 3,
    dayScore: 80,
    crowd_score: 80,
    base_crowd_score: 70,
  }));
  const friTime = applyTimeProfile(fixedBusySights, '16:00');
  const friPanel = buildPanelSections({
    timeScoredHotspots: friTime,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-25',
    selectedTime: '16:00',
    todayStr: '2026-12-25',
    currentHour: 16,
  });
  assert.equal(friPanel.calmHeading, 'Go later');
  assert.equal(friPanel.isGoLaterFallback, true);
  assert.equal(friPanel.hideCalmSection, false);
  assert.equal(friPanel.calmRows.length, 3);
  assert.ok(friPanel.calmRows.every((r) => r.popularity === 3));
  assert.ok(friPanel.calmRows.every((r) => r.nextCalmerTime === 'After 8 PM'));

  // Weekend Markets at 9 PM (all Moderate/Busy, no later calmer window before 10 PM) -> hide section.
  // Use a small fixed fixture because real Bengaluru Urban now includes calm newly added markets.
  const fixedBusyMarkets = Array.from({ length: 3 }, (_, i) => ({
    id: `busy-market-${i}`,
    place_name: `Busy Market ${i}`,
    sourceType: 'market',
    category: 'market',
    profileType: 'market',
    chipGroup: 'Markets',
    isListed: true,
    isNamed: true,
    popularity: 3,
    dayScore: 80,
    crowd_score: 80,
    base_crowd_score: 70,
  }));
  const friMarkets9pmTime = applyTimeProfile(fixedBusyMarkets, '21:00');
  const friMarkets9pmPanel = buildPanelSections({
    timeScoredHotspots: friMarkets9pmTime,
    activeChip: 'Markets',
    hasPopularityData: true,
    selectedDate: '2026-12-25',
    selectedTime: '21:00',
    todayStr: '2026-12-25',
    currentHour: 21,
  });
  assert.equal(friMarkets9pmPanel.hideCalmSection, true);
  assert.equal(friMarkets9pmPanel.calmRows.length, 0);

  // Real Puri on Fri 25 Dec 4 PM still has true Calm places (scores unchanged)
  const puriPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'odisha', 'puri-places.json'), 'utf8')
  );
  const puriPop = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'odisha', 'puri.json'), 'utf8')
  );
  const puriPrep = prepareDistrictPlaces(puriPlaces, puriPop);
  const puriDay = scoreHotspots({
    hotspots: puriPrep.places,
    holidays: [],
    liveAlerts: null,
    selectedDate: '2026-12-25',
    districtName: 'Puri',
    todayStr: '2026-12-25',
  }).scoredHotspots;
  const puriTime = applyTimeProfile(puriDay, '16:00');
  const puriPanel = buildPanelSections({
    timeScoredHotspots: puriTime,
    activeChip: 'Sights',
    hasPopularityData: true,
    selectedDate: '2026-12-25',
    selectedTime: '16:00',
    todayStr: '2026-12-25',
    currentHour: 16,
  });
  assert.equal(puriPanel.calmHeading, 'Calm now');
  assert.equal(puriPanel.isGoLaterFallback, false);
  assert.equal(puriPanel.hideCalmSection, false);
  assert.ok(puriPanel.calmRows.length > 0);
  assert.ok(puriPanel.calmRows.every((r) => r.level === 'Calm'));
});

test('CHIP_GROUPS stays unchanged and All filter ranks across all categories with ~40 glows', () => {
  assert.deepEqual(CHIP_GROUPS, ['Sights', 'Markets', 'Travel']);
  assert.equal(ALL_FILTER, 'All');
  assert.deepEqual(FILTER_GROUPS, ['All', 'Sights', 'Markets', 'Travel']);

  const crossCategory = [
    { id: 's1', place_name: 'Alpha Sight', chipGroup: 'Sights', category: 'sight', isListed: true, isNamed: true, popularity: 3, timeScore: 72, level: 'Busy' },
    { id: 'm1', place_name: 'Beta Market', chipGroup: 'Markets', category: 'market', isListed: true, isNamed: true, popularity: 3, timeScore: 90, level: 'Busy' },
    { id: 't1', place_name: 'Gamma Station', chipGroup: 'Travel', category: 'transit', isListed: true, isNamed: true, popularity: 2, timeScore: 61, level: 'Busy' },
    { id: 's2', place_name: 'Delta Park', chipGroup: 'Sights', category: 'sight', isListed: true, isNamed: true, popularity: 1, timeScore: 20, level: 'Calm' },
    { id: 'm2', place_name: 'Echo Mall', chipGroup: 'Markets', category: 'market', isListed: true, isNamed: true, popularity: 3, timeScore: 25, level: 'Calm' },
    { id: 't2', place_name: 'Foxtrot Stop', chipGroup: 'Travel', category: 'transit', isListed: true, isNamed: true, popularity: 2, timeScore: 18, level: 'Calm' },
  ];

  const allPanel = buildPanelSections({
    timeScoredHotspots: crossCategory,
    activeChip: ALL_FILTER,
    hasPopularityData: true,
    selectedDate: '2026-12-23',
    selectedTime: '17:00',
    todayStr: '2026-12-25',
    currentHour: 17,
  });

  assert.equal(allPanel.mode, 'ready');
  assert.deepEqual(
    allPanel.busiestRows.map((r) => r.id),
    ['m1', 's1', 't1']
  );
  // Calm sorted by popularity desc (m2: 3, t2: 2), across categories
  assert.deepEqual(
    allPanel.calmRows.map((r) => r.id),
    ['m2', 't2']
  );

  // Real Khordha across all categories caps glow at 40 and fills all 40 slots with crowd hubs
  const khPlaces = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'odisha', 'khordha-places.json'), 'utf8')
  );
  const khPop = JSON.parse(
    fs.readFileSync(path.join(ROOT_DIR, 'public', 'data', 'popularity', 'odisha', 'khordha.json'), 'utf8')
  );
  const khPrep = prepareDistrictPlaces(khPlaces, khPop);
  const khGlowAll = selectHeatmapGlowPlaces(khPrep.places, MAX_GLOW_PLACES_PER_CATEGORY);
  assert.equal(khGlowAll.length, 40);
  assert.ok(khGlowAll.every(isCrowdHub));
});

test('selectHeatmapGlowPlaces caps many highway hubs at limit (allowing only Super Packed or selectedId overflow)', () => {
  const manyHubs = Array.from({ length: 120 }, (_, i) => ({
    id: `hw-${i}`,
    place_name: `Junction ${String(i).padStart(3, '0')}`,
    sourceType: 'highway',
    lat: 20.2 + i * 0.001,
    lng: 85.8,
    isListed: true,
    isNamed: true,
    popularity: i < 20 ? 3 : 2,
    timeScore: 50 + (i % 40),
  }));

  const capped = selectHeatmapGlowPlaces(manyHubs, MAX_GLOW_PLACES_PER_CATEGORY);
  assert.equal(capped.length, MAX_GLOW_PLACES_PER_CATEGORY);
  assert.ok(capped.every(isCrowdHub));

  const withSelected = selectHeatmapGlowPlaces(
    [...manyHubs, { id: 'hw-outside', place_name: 'ZZZ Far Junction', sourceType: 'highway', lat: 20.4, lng: 85.9, isListed: false, isNamed: true, popularity: 1, timeScore: 10 }],
    MAX_GLOW_PLACES_PER_CATEGORY,
    { selectedId: 'hw-outside' }
  );
  assert.equal(withSelected.length, MAX_GLOW_PLACES_PER_CATEGORY + 1);
  assert.ok(withSelected.some((p) => p.id === 'hw-outside'));
});
