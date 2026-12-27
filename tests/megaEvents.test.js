import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MEGA_EVENTS,
  resolveMegaEventEffect,
  validateMegaEvents,
} from '../src/utils/megaEvents.js';
import { scoreHotspots } from '../src/utils/crowdScoring.js';
import {
  applyTimeProfile,
  buildPanelSections,
  computeBestTime,
  findCalmerOption,
  selectHeatmapGlowPlaces,
} from '../src/utils/timeProfiles.js';
import {
  REPORT_RULES_VERSION,
  computeCurrentKolkataPrediction,
  mapPredictedLevelToReportLevel,
} from '../src/utils/crowdReport.js';
import { searchPlaces } from '../src/utils/placeSearch.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const puriPlaces = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/data/odisha/puri-places.json'), 'utf8')
);
const puriPop = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/data/popularity/odisha/puri.json'), 'utf8')
);

test('src/data/mega-events.json passes schema validation and matches existing Puri coordinates exactly', () => {
  const result = validateMegaEvents(MEGA_EVENTS);
  assert.equal(result.valid, true, result.errors.join('; '));
  assert.equal(MEGA_EVENTS.length, 1);

  const ev = MEGA_EVENTS[0];
  assert.equal(ev.id, 'puri-new-year-2027');
  assert.equal(ev.start_date, '2026-12-31');
  assert.equal(ev.end_date, '2027-01-03');
  assert.equal(ev.return_days, 1);
  assert.equal(
    ev.source_url,
    'https://odishatv.in/odisha/puri-srimandir-gears-up-for-new-year-rush-special-darshan-arrangements-from-dec-31-to-jan-3-12946907'
  );

  // Every coordinate must match existing place/popularity data verbatim.
  const temple = puriPlaces.find((p) => p.name === 'Jagannath Temple');
  const beach = puriPop.find((p) => p.name === 'Puri Beach');
  const station = puriPlaces.find((p) => p.name === 'Puri' && p.type === 'station');
  const busStand = puriPlaces.find((p) => p.name === 'Puri Bus Station' && p.type === 'bus_station');
  const swargadwar = puriPop.find((p) => p.name === 'Swargadwar Market');

  assert.deepEqual(ev.venues, [
    { name: 'Jagannath Temple', lat: temple.lat, lng: temple.lng, radius_km: 0.5 },
  ]);
  assert.deepEqual(ev.route_hubs, [
    { name: 'Puri Beach', lat: beach.lat, lng: beach.lng, radius_km: 1 },
    { name: 'Puri Railway Station', lat: station.lat, lng: station.lng, radius_km: 0.5 },
    { name: 'Puri Bus Stand', lat: busStand.lat, lng: busStand.lng, radius_km: 0.5 },
    { name: 'Swargadwar Market', lat: swargadwar.lat, lng: swargadwar.lng, radius_km: 0.5 },
  ]);

  // Validator rejects bad inputs
  assert.equal(validateMegaEvents('not-an-array').valid, false);
  assert.equal(
    validateMegaEvents([
      { ...ev, start_date: '2027-01-05', end_date: '2027-01-03' },
    ]).valid,
    false
  );
  assert.equal(
    validateMegaEvents([{ ...ev, return_days: -1 }]).valid,
    false
  );
  assert.equal(
    validateMegaEvents([{ ...ev, source_url: 'http://example.com' }]).valid,
    false
  );
  assert.equal(
    validateMegaEvents([ev, { ...ev }]).valid,
    false
  );
});

test('mega event rules: venue Super Packed, route hubs x1.4 event / x1.3 return, replaces holiday, venue beats hub', () => {
  const temple = {
    id: 'jagannath',
    place_name: 'Jagannath Temple',
    category: 'temple',
    profileType: 'temple',
    chipGroup: 'Sights',
    isListed: true,
    isNamed: true,
    popularity: 3,
    base_crowd_score: 70,
    lat: 19.804765,
    lng: 85.8180771,
  };
  const beach = {
    id: 'puri-beach',
    place_name: 'Puri Beach',
    category: 'beach',
    profileType: 'beach',
    chipGroup: 'Sights',
    isListed: true,
    isNamed: true,
    popularity: 3,
    base_crowd_score: 50,
    lat: 19.800287489705532,
    lng: 85.84375434054706,
  };
  const station = {
    id: 'puri-station',
    place_name: 'Puri Railway Station',
    category: 'transit',
    profileType: 'transport',
    chipGroup: 'Travel',
    isListed: true,
    isNamed: true,
    popularity: 2,
    base_crowd_score: 40,
    lat: 19.8079337,
    lng: 85.8377905,
  };
  const busStand = {
    id: 'puri-bus',
    place_name: 'Puri Bus Stand',
    category: 'transit',
    profileType: 'transport',
    chipGroup: 'Travel',
    isListed: true,
    isNamed: true,
    popularity: 2,
    base_crowd_score: 40,
    lat: 19.8147662,
    lng: 85.8391133,
  };
  const swargadwar = {
    id: 'swargadwar-market',
    place_name: 'Swargadwar Market',
    category: 'market',
    profileType: 'market',
    chipGroup: 'Markets',
    isListed: true,
    isNamed: true,
    popularity: 2,
    base_crowd_score: 40,
    lat: 19.79478022846069,
    lng: 85.8147254819937,
  };
  const distantTemple = {
    id: 'konark',
    place_name: 'Konark Sun Temple',
    category: 'temple',
    profileType: 'temple',
    chipGroup: 'Sights',
    isListed: true,
    isNamed: true,
    popularity: 3,
    base_crowd_score: 40,
    lat: 19.8876,
    lng: 86.0945,
  };

  const holiday = [
    {
      holiday_date: '2027-01-01',
      holiday_name: 'New Year Holiday',
      affected_districts: ['Puri'],
      affected_categories: [],
      crowd_boost: 35,
    },
  ];

  // Event day (Friday 2027-01-01):
  // - Jagannath Temple (venue): dayScore 98, timeScore 100, Super Packed even at 03:00!
  // - Puri Beach (hub_event): (50 + 15 weekend, NO holiday boost!) * 1.4 = 91
  // - Puri Station (hub_event): 40 * 1.4 = 56 (transit has no weekend boost, NO holiday boost!)
  // - Konark (outside all radii): 40 + 15 weekend + 35 holiday = 90
  const eventDay = scoreHotspots({
    hotspots: [temple, beach, station, busStand, swargadwar, distantTemple],
    holidays: holiday,
    selectedDate: '2027-01-01',
    districtName: 'Puri',
    todayStr: '2027-01-01',
    megaEvents: MEGA_EVENTS,
  }).scoredHotspots;
  const timedEvent3am = applyTimeProfile(eventDay, '03:00', { selectedDate: '2027-01-01' });
  const byId = new Map(timedEvent3am.map((s) => [s.id, s]));

  assert.equal(byId.get('jagannath').dayScore, 98);
  assert.equal(byId.get('jagannath').timeScore, 100);
  assert.equal(byId.get('jagannath').level, 'Super Packed');
  assert.equal(byId.get('jagannath').event_id, 'puri-new-year-2027');

  assert.equal(byId.get('puri-beach').dayScore, 91);
  assert.equal(byId.get('puri-beach').event_id, 'puri-new-year-2027');
  assert.equal(byId.get('puri-station').dayScore, 56);
  assert.equal(byId.get('puri-bus').dayScore, 56);
  // Swargadwar Market (hub_event): (40 + 15 weekend, NO holiday boost!) * 1.4 = 77
  assert.equal(byId.get('swargadwar-market').dayScore, 77);
  assert.equal(byId.get('swargadwar-market').event_id, 'puri-new-year-2027');
  assert.notEqual(byId.get('swargadwar-market').level, 'Super Packed');
  assert.equal(byId.get('konark').dayScore, 90);
  assert.equal(byId.get('konark').event_id, null);

  // Return day (Monday 2027-01-04 = end_date + 1):
  // - Jagannath Temple: normal (70, no event)
  // - Puri Station / Bus Stand / Swargadwar Market: 40 * 1.3 = 52
  const returnDay = scoreHotspots({
    hotspots: [temple, beach, station, busStand, swargadwar],
    holidays: [],
    selectedDate: '2027-01-04',
    districtName: 'Puri',
    todayStr: '2027-01-04',
    megaEvents: MEGA_EVENTS,
  }).scoredHotspots;
  const retById = new Map(returnDay.map((s) => [s.id, s]));
  assert.equal(retById.get('jagannath').crowd_score, 70);
  assert.equal(retById.get('jagannath').event_id, null);
  assert.equal(retById.get('puri-station').crowd_score, 52);
  assert.equal(retById.get('puri-station').event_id, 'puri-new-year-2027');
  assert.equal(retById.get('swargadwar-market').crowd_score, 52);
  assert.equal(retById.get('swargadwar-market').event_id, 'puri-new-year-2027');
  assert.equal(retById.get('puri-beach').crowd_score, Math.round(50 * 1.3));

  // Day before (2026-12-30) and day after return_days (2027-01-05): no effect
  assert.equal(resolveMegaEventEffect(temple, '2026-12-30', MEGA_EVENTS), null);
  assert.equal(resolveMegaEventEffect(beach, '2027-01-05', MEGA_EVENTS), null);

  // Overlapping events: venue beats hub regardless of order
  const overlapEvents = [
    {
      ...MEGA_EVENTS[0],
      id: 'hub-event',
      venues: [],
      route_hubs: [{ name: 'Temple Hub', lat: temple.lat, lng: temple.lng, radius_km: 1 }],
    },
    MEGA_EVENTS[0],
  ];
  const winner = resolveMegaEventEffect(temple, '2027-01-01', overlapEvents);
  assert.equal(winner?.id, 'puri-new-year-2027');
  assert.equal(winner?.kind, 'venue');
});

test('Super Packed UI surfaces, reports (v2, event_id, counts as Busy), and 006 SQL invariants', () => {
  const temple = {
    id: 'jagannath',
    place_name: 'Jagannath Temple',
    category: 'temple',
    profileType: 'temple',
    chipGroup: 'Sights',
    isListed: true,
    isNamed: true,
    popularity: 3,
    base_crowd_score: 70,
    lat: 19.804765,
    lng: 85.8180771,
  };
  const calmAlt = {
    id: 'calm-temple',
    place_name: 'Quiet Shrine',
    category: 'temple',
    profileType: 'temple',
    chipGroup: 'Sights',
    isListed: true,
    isNamed: true,
    popularity: 1,
    base_crowd_score: 20,
    lat: 19.82,
    lng: 85.85,
  };

  // 2027-01-01 10:00 IST == 2027-01-01T04:30:00Z
  const pred = computeCurrentKolkataPrediction({
    spot: temple,
    holidays: [
      {
        holiday_date: '2027-01-01',
        holiday_name: 'New Year Holiday',
        affected_districts: ['Puri'],
        affected_categories: [],
        crowd_boost: 35,
      },
    ],
    districtName: 'Puri',
    megaEvents: MEGA_EVENTS,
    now: new Date('2027-01-01T04:30:00Z'),
  });
  assert.equal(REPORT_RULES_VERSION, 'v3');
  assert.equal(pred.rules_version, 'v3');
  assert.equal(pred.predicted_score, 100);
  assert.equal(pred.predicted_level, 'Super Packed');
  assert.equal(pred.event_id, 'puri-new-year-2027');
  assert.equal(pred.holiday_name, null);
  assert.equal(mapPredictedLevelToReportLevel('Super Packed'), 2);
  assert.equal(mapPredictedLevelToReportLevel('Busy'), 2);
  assert.equal(mapPredictedLevelToReportLevel('Moderate'), 1);
  assert.equal(mapPredictedLevelToReportLevel('Calm'), 0);

  // Panel, search, glows, best time, alternative
  const dayScored = scoreHotspots({
    hotspots: [temple, calmAlt],
    selectedDate: '2027-01-01',
    districtName: 'Puri',
    todayStr: '2027-01-01',
    megaEvents: MEGA_EVENTS,
  }).scoredHotspots;
  const timed = applyTimeProfile(dayScored, '10:00', { selectedDate: '2027-01-01' });
  const panel = buildPanelSections({
    timeScoredHotspots: timed,
    activeChip: 'All',
    hasPopularityData: true,
    selectedDate: '2027-01-01',
    selectedTime: '10:00',
    todayStr: '2027-01-01',
    currentHour: 10,
  });
  assert.equal(panel.busiestRows[0]?.id, 'jagannath');
  assert.equal(panel.busiestRows[0]?.level, 'Super Packed');
  assert.equal(searchPlaces('Jagannath', timed)[0]?.level, 'Super Packed');
  assert.ok(selectHeatmapGlowPlaces(timed, 1).some((s) => s.id === 'jagannath'));
  assert.equal(
    computeBestTime({
      dayScore: 98,
      category: 'temple',
      selectedDate: '2027-01-01',
      todayStr: '2027-01-01',
      realCurrentHour: 10,
      isMegaEventVenue: true,
    }),
    'Best time today: peak crowds all day'
  );
  assert.equal(
    findCalmerOption(timed.find((s) => s.id === 'jagannath'), timed, true),
    'Calmer option: Quiet Shrine'
  );

  // 006 SQL apply + undo checks
  const applySql = fs.readFileSync(
    path.join(repoRoot, 'supabase/sql/006_mega_events_super_packed.sql'),
    'utf8'
  );
  const undoSql = fs.readFileSync(
    path.join(repoRoot, 'supabase/sql/006_mega_events_super_packed_undo.sql'),
    'utf8'
  );
  assert.match(applySql, /'Super Packed'/);
  assert.match(applySql, /pg_advisory_xact_lock/);
  assert.match(applySql, /REVOKE ALL ON FUNCTION public\.insert_crowd_report/);
  assert.match(applySql, /GRANT EXECUTE ON FUNCTION public\.insert_crowd_report/);
  assert.match(undoSql, /CHECK \(predicted_level IN \('Calm', 'Moderate', 'Busy'\)\)/);
  assert.doesNotMatch(applySql + undoSql, /sb_secret_|sb_publishable_|eyJ[A-Za-z0-9_-]{10,}/);
});
