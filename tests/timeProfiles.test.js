import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scoreHotspots } from '../src/utils/crowdScoring.js';
import {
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
  computeHeatmapIntensityScale,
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

  // 189 Rule-C places from puri-places.json + 3 inline places = 192
  assert.equal(places.length, 192);

  const listed = places.filter((p) => p.isListed);
  assert.equal(listed.length, 13);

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
    { id: '6', place_name: 'Grand Road', chipGroup: 'Markets', isListed: true, isNamed: true, popularity: 2, timeScore: 55, level: 'Moderate' },
    { id: '7', place_name: 'Swargadwar Market', chipGroup: 'Markets', isListed: true, isNamed: true, popularity: 2, timeScore: 55, level: 'Moderate' },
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

  // Markets at Sat 7 PM -> 2 busiest rows, no calm places -> "Nothing calm at this hour"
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
  assert.equal(markets.calmRows.length, 0);
  assert.equal(markets.calmEmptyText, 'Nothing calm at this hour');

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

test('computeHeatmapIntensityScale clamps max listed timeScore / 85 into [0.1, 1] and defaults to 1', () => {
  assert.equal(computeHeatmapIntensityScale([]), 1);
  assert.equal(computeHeatmapIntensityScale([{ isListed: false, timeScore: 10 }]), 1);
  assert.equal(computeHeatmapIntensityScale([{ isListed: true, timeScore: 85 }]), 1);
  assert.equal(computeHeatmapIntensityScale([{ isListed: true, timeScore: 100 }]), 1);
  assert.equal(computeHeatmapIntensityScale([{ isListed: true, timeScore: 7 }]), 0.1);
  assert.ok(Math.abs(computeHeatmapIntensityScale([{ isListed: true, timeScore: 42.5 }]) - 0.5) < 1e-9);
});
