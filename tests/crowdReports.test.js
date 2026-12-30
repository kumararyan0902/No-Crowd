import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const sharedDir = path.join(repoRoot, 'supabase/functions/_shared');

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts') && url.startsWith(pathToFileURL(sharedDir).href)) {
      const source = fs.readFileSync(fileURLToPath(url), 'utf8');
      return {
        format: 'module',
        source: stripTypeScriptTypes(source, { mode: 'strip' }),
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const reportLogic = await import(pathToFileURL(path.join(sharedDir, 'reportLogic.ts')).href);
const { DISTRICT_ALIASES } = await import('../src/data/districtAliases.js');
const { slugifySegment: appSlugifySegment } = await import('../src/utils/dateTimeHelpers.js');
const {
  DEVICE_ID_STORAGE_KEY,
  REPORT_MESSAGES,
  buildReportPayload,
  canReportAtSpot,
  computeCurrentKolkataPrediction,
  getCurrentKolkataDateTime,
  getOrCreateDeviceId,
  getPlaceKey,
} = await import('../src/utils/crowdReport.js');

const khordhaPlaces = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/data/odisha/khordha-places.json'), 'utf8')
);
const khordhaPop = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/data/popularity/odisha/khordha.json'), 'utf8')
);
const puriPlaces = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/data/odisha/puri-places.json'), 'utf8')
);
const puriPop = JSON.parse(
  fs.readFileSync(path.join(repoRoot, 'public/data/popularity/odisha/puri.json'), 'utf8')
);

const SAMPLE_DISTRICT_UUID = '11111111-2222-4333-8444-555555555555';
const SAMPLE_DEVICE_UUID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

test('reportLogic aliases and slugifySegment match the app exactly', () => {
  assert.deepEqual(reportLogic.REPORT_DISTRICT_ALIASES, DISTRICT_ALIASES);

  const samples = [
    'Odisha',
    'Khordha',
    'Jammu & Kashmir',
    'NCT of Delhi',
    'Union Territory of Puducherry',
    'Dadra & Nagar Haveli and Daman & Diu',
    'Dr. B. R. Ambedkar Konaseema',
    'Puri District',
    'District Cuttack',
    'Café & Bar',
  ];
  for (const s of samples) {
    assert.equal(reportLogic.slugifySegment(s), appSlugifySegment(s), `slug mismatch for "${s}"`);
  }
});

test('resolveDistrictDataCandidates handles canonical names, state aliases, and district aliases without cross-state leakage', () => {
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Odisha', 'Khordha').map((c) => c.key),
    ['odisha/khordha']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Orissa', 'Khordha').map((c) => c.key),
    ['odisha/khordha', 'orissa/khordha']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Odisha', 'Sonepur').map((c) => c.key),
    ['odisha/sonepur', 'odisha/subarnapur']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Odisha', 'Deogarh').map((c) => c.key),
    ['odisha/deogarh', 'odisha/debagarh']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Odisha', 'BBSR').map((c) => c.key),
    ['odisha/bbsr', 'odisha/khordha']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Odisha', 'Bhubaneswar').map((c) => c.key),
    ['odisha/bhubaneswar', 'odisha/khordha']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Karnataka', 'Bangalore').map((c) => c.key),
    ['karnataka/bangalore', 'karnataka/bengaluru-urban']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Goa', 'Panjim').map((c) => c.key),
    ['goa/panjim', 'goa/north-goa']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Assam', 'Guwahati').map((c) => c.key),
    ['assam/guwahati', 'assam/kamrup-metropolitan']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Maharashtra', 'Bombay').map((c) => c.key),
    ['maharashtra/bombay', 'maharashtra/mumbai-city', 'maharashtra/mumbai-suburban']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('NCT of Delhi', 'New Delhi').map((c) => c.key),
    ['delhi/new-delhi']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Jammu & Kashmir', 'Srinagar').map((c) => c.key),
    ['jammu-and-kashmir/srinagar']
  );

  // Cross-state guard: Deogarh / Sonepur in another state must NOT remap to Odisha.
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Jharkhand', 'Deogarh').map((c) => c.key),
    ['jharkhand/deogarh']
  );
  assert.deepEqual(
    reportLogic.resolveDistrictDataCandidates('Bihar', 'Sonepur').map((c) => c.key),
    ['bihar/sonepur']
  );

  // Missing inputs return empty array; no path traversal characters ever appear.
  assert.deepEqual(reportLogic.resolveDistrictDataCandidates('', 'Khordha'), []);
  assert.deepEqual(reportLogic.resolveDistrictDataCandidates('Odisha', ''), []);
  const traversal = reportLogic.resolveDistrictDataCandidates('../etc', '../../passwd');
  for (const c of traversal) {
    assert.match(c.stateSlug, /^[a-z0-9-]+$/);
    assert.match(c.districtSlug, /^[a-z0-9-]+$/);
  }
});

test('findPlaceInDistrictData validates places file AND popularity entries with their own coords', () => {
  // Real place from khordha-places.json
  const airport = khordhaPlaces.find((p) => p.name === 'Biju Patnaik International Airport');
  const airportKey = getPlaceKey(airport);
  const airportMatch = reportLogic.findPlaceInDistrictData(airportKey, khordhaPlaces, khordhaPop);
  assert.ok(airportMatch);
  assert.equal(airportMatch.source, 'places');
  assert.equal(airportMatch.lat, airport.lat);
  assert.equal(airportMatch.lng, airport.lng);

  // Popularity-only inline-coord entry from puri.json (not present in puri-places.json)
  const puriBeach = puriPop.find((p) => p.name === 'Puri Beach');
  const puriBeachKey = getPlaceKey(puriBeach);
  const puriBeachMatch = reportLogic.findPlaceInDistrictData(puriBeachKey, puriPlaces, puriPop);
  assert.ok(puriBeachMatch);
  assert.equal(puriBeachMatch.source, 'popularity');
  assert.equal(puriBeachMatch.lat, puriBeach.lat);
  assert.equal(puriBeachMatch.lng, puriBeach.lng);

  const swargadwar = puriPop.find((p) => p.name === 'Swargadwar Market');
  assert.equal(
    reportLogic.findPlaceInDistrictData(getPlaceKey(swargadwar), puriPlaces, puriPop)?.source,
    'popularity'
  );

  // Null/empty coords must never coerce to 0,0
  assert.equal(
    reportLogic.findPlaceInDistrictData('0.00000,0.00000', [], [{ name: 'Bad', lat: null, lng: '' }]),
    null
  );
  // Synthetic runtime IDs never match
  assert.equal(reportLogic.findPlaceInDistrictData('place-0', khordhaPlaces, khordhaPop), null);
  assert.equal(reportLogic.findPlaceInDistrictData('0.00000,0.00000', puriPlaces, puriPop), null);
});

test('haversineMeters enforces the 500 m distance threshold accurately', () => {
  const lat = 20.2523;
  const lng = 85.81348;
  assert.equal(reportLogic.haversineMeters(lat, lng, lat, lng), 0);

  // ~450 m north (1 deg lat ~ 111,195 m)
  const nearLat = lat + 0.00405;
  assert.ok(reportLogic.haversineMeters(lat, lng, nearLat, lng) < 500);

  // ~560 m north
  const farLat = lat + 0.00505;
  assert.ok(reportLogic.haversineMeters(lat, lng, farLat, lng) > 500);
});

test('validateReportPayload validates strict report contract and rejects invalid payloads', () => {
  const base = {
    district_id: SAMPLE_DISTRICT_UUID,
    place_key: '20.25230,85.81348',
    reported_level: 1,
    predicted_score: 48,
    predicted_level: 'Moderate',
    rules_version: 'v1',
    rain_mm: null,
    temp_c: null,
    holiday_name: null,
    event_id: null,
    device_id: SAMPLE_DEVICE_UUID,
    user_lat: 20.2523,
    user_lng: 85.81348,
  };

  const ok = reportLogic.validateReportPayload(base);
  assert.equal(ok.ok, true);
  assert.equal(ok.value.reported_level, 1);
  assert.equal(ok.value.predicted_score, 48);
  assert.equal(ok.value.rain_mm, null);
  assert.equal(ok.value.temp_c, null);

  assert.equal(reportLogic.validateReportPayload({ ...base, reported_level: 0 }).ok, true);
  assert.equal(reportLogic.validateReportPayload({ ...base, reported_level: 2 }).ok, true);
  assert.equal(reportLogic.validateReportPayload({ ...base, reported_level: 3 }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, reported_level: -1 }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, reported_level: '1' }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, predicted_score: 101 }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, predicted_score: -1 }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, predicted_level: 'Empty' }).ok, false);
  assert.equal(
    reportLogic.validateReportPayload({ ...base, predicted_score: 80, predicted_level: 'Calm' }).ok,
    false
  );
  assert.equal(reportLogic.validateReportPayload({ ...base, rules_version: 'v99' }).ok, false);
  assert.deepEqual(reportLogic.ALLOWED_RULES_VERSIONS, ['v1', 'v2', 'v3']);
  assert.equal(reportLogic.CURRENT_RULES_VERSION, 'v3');
  // v3 allows Super Packed only with predicted_score=100 and event_id
  assert.equal(
    reportLogic.validateReportPayload({
      ...base,
      rules_version: 'v3',
      predicted_score: 100,
      predicted_level: 'Super Packed',
      reported_level: 2,
      event_id: 'puri-new-year-2027',
    }).ok,
    true
  );
  assert.equal(
    reportLogic.validateReportPayload({
      ...base,
      rules_version: 'v3',
      predicted_score: 100,
      predicted_level: 'Super Packed',
      reported_level: 2,
      event_id: null,
    }).ok,
    false
  );
  // v1 rejects Super Packed; v2 allows Super Packed only with predicted_score=100 and event_id
  assert.equal(
    reportLogic.validateReportPayload({
      ...base,
      rules_version: 'v1',
      predicted_score: 100,
      predicted_level: 'Super Packed',
      event_id: 'puri-new-year-2027',
    }).ok,
    false
  );
  const superPackedOk = reportLogic.validateReportPayload({
    ...base,
    rules_version: 'v2',
    predicted_score: 100,
    predicted_level: 'Super Packed',
    reported_level: 2,
    event_id: 'puri-new-year-2027',
  });
  assert.equal(superPackedOk.ok, true);
  assert.equal(superPackedOk.value.predicted_level, 'Super Packed');
  assert.equal(superPackedOk.value.event_id, 'puri-new-year-2027');
  assert.equal(
    reportLogic.validateReportPayload({
      ...base,
      rules_version: 'v2',
      predicted_score: 90,
      predicted_level: 'Super Packed',
      event_id: 'puri-new-year-2027',
    }).ok,
    false
  );
  assert.equal(
    reportLogic.validateReportPayload({
      ...base,
      rules_version: 'v2',
      predicted_score: 100,
      predicted_level: 'Super Packed',
      event_id: null,
    }).ok,
    false
  );
  assert.equal(
    reportLogic.validateReportPayload({
      ...base,
      rules_version: 'v2',
      predicted_score: 75,
      predicted_level: 'Busy',
      event_id: 'puri-new-year-2027',
    }).ok,
    true
  );
  assert.equal(reportLogic.validateReportPayload({ ...base, place_key: 'place-0' }).ok, false);
  assert.equal(
    reportLogic.validateReportPayload({ ...base, place_key: 'popularity-place-2' }).ok,
    false
  );
  assert.equal(reportLogic.validateReportPayload({ ...base, place_key: 'temp-spot-1' }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, district_id: 'local-odisha--puri' }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, device_id: 'not-a-uuid' }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, user_lat: 91 }).ok, false);
  assert.equal(reportLogic.validateReportPayload({ ...base, user_lng: -181 }).ok, false);
});

test('hashDeviceId produces deterministic salted 64-char hex SHA-256 hashes', async () => {
  const h1 = await reportLogic.hashDeviceId(SAMPLE_DEVICE_UUID, 'salt-a');
  const h2 = await reportLogic.hashDeviceId(SAMPLE_DEVICE_UUID.toUpperCase(), 'salt-a');
  const h3 = await reportLogic.hashDeviceId(SAMPLE_DEVICE_UUID, 'salt-b');

  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('getCurrentKolkataDateTime handles midnight rollover in Asia/Kolkata (00:00, never 24:00)', () => {
  // 2026-12-27T18:30:00Z == 2026-12-28 00:00 IST
  const midnightIst = getCurrentKolkataDateTime(new Date('2026-12-27T18:30:00Z'));
  assert.equal(midnightIst.dateStr, '2026-12-28');
  assert.equal(midnightIst.year, 2026);
  assert.equal(midnightIst.hour24, 0);
  assert.equal(midnightIst.timeStr, '00:00');

  // 2026-12-31T19:15:00Z == 2027-01-01 00:45 IST
  const newYearIst = getCurrentKolkataDateTime(new Date('2026-12-31T19:15:00Z'));
  assert.equal(newYearIst.dateStr, '2027-01-01');
  assert.equal(newYearIst.year, 2027);
  assert.equal(newYearIst.hour24, 0);
  assert.equal(newYearIst.timeStr, '00:00');

  // 2026-12-27T11:20:00Z == 2026-12-27 16:50 IST (Sunday evening)
  const afternoonIst = getCurrentKolkataDateTime(new Date('2026-12-27T11:20:00Z'));
  assert.equal(afternoonIst.dateStr, '2026-12-27');
  assert.equal(afternoonIst.hour24, 16);
  assert.equal(afternoonIst.timeStr, '16:00');
});

test('computeCurrentKolkataPrediction computes current IST score independent of picker and resolves matching holiday_name', () => {
  // 2026-12-27T11:20:00Z == Sunday 2026-12-27 16:00 IST
  const now = new Date('2026-12-27T11:20:00Z');
  const marketSpot = {
    id: 'place-0',
    lat: 20.29532,
    lng: 85.82484,
    place_name: 'Test Market',
    category: 'market',
    profileType: 'market',
    base_crowd_score: 40,
    // Simulate a stale picker-mutated crowd_score that must be ignored
    crowd_score: 5,
    timeScore: 5,
    level: 'Calm',
  };

  const predWithHoliday = computeCurrentKolkataPrediction({
    spot: marketSpot,
    holidays: [
      {
        holiday_date: '2026-12-27',
        holiday_name: 'Temple Only Fest',
        affected_districts: ['Khordha'],
        affected_categories: ['temple'],
        crowd_boost: 30,
      },
      {
        holiday_date: '2026-12-27',
        holiday_name: 'Winter Market Fair',
        affected_districts: ['ALL'],
        affected_categories: ['market'],
        crowd_boost: 25,
      },
    ],
    liveAlerts: {
      weather_severity: 'normal',
      news_headlines: [{ title: 'Major traffic jam reported near square' }],
    },
    districtName: 'Khordha',
    now,
  });

  // Base 40 + Sun weekend 15 + holiday 25 + news 20 = 100 -> day clamp 98 * market 16-19 mult 1.0 = 98 (Busy)
  assert.equal(predWithHoliday.predicted_score, 98);
  assert.equal(predWithHoliday.predicted_level, 'Busy');
  assert.equal(predWithHoliday.holiday_name, 'Winter Market Fair');
  assert.equal(predWithHoliday.event_id, null);
  assert.equal(predWithHoliday.rain_mm, null);
  assert.equal(predWithHoliday.temp_c, null);
  assert.equal(predWithHoliday.rules_version, 'v3');

  // Holiday only targeting temple must not set holiday_name on a market spot
  const predNoMatch = computeCurrentKolkataPrediction({
    spot: marketSpot,
    holidays: [
      {
        holiday_date: '2026-12-27',
        holiday_name: 'Temple Only Fest',
        affected_districts: ['Khordha'],
        affected_categories: ['temple'],
        crowd_boost: 30,
      },
    ],
    liveAlerts: null,
    districtName: 'Khordha',
    now,
  });
  // Base 40 + Sun weekend 15 = 55 * 1.0 = 55 (Moderate)
  assert.equal(predNoMatch.predicted_score, 55);
  assert.equal(predNoMatch.predicted_level, 'Moderate');
  assert.equal(predNoMatch.holiday_name, null);
});

test('canReportAtSpot, getPlaceKey, getOrCreateDeviceId, and buildReportPayload follow Phase 2 rules', () => {
  const realDistrict = { id: SAMPLE_DISTRICT_UUID };
  const localDistrict = { id: 'local-odisha--khordha' };
  const realSpot = { id: 'place-4', lat: 20.2522954, lng: 85.8134847 };
  const tempSpot = { id: 'temp-spot-0', lat: 20.2522954, lng: 85.8134847 };
  const syntheticNoTempId = { id: 'h-uuid-1', lat: 20.2522954, lng: 85.8134847, isSynthetic: true };
  const overpassNoTempId = { id: 'h-uuid-2', lat: 20.2522954, lng: 85.8134847, isFallback: true };
  const cachedDbHotspot = { id: '22222222-3333-4444-8555-666666666666', lat: 20.2522954, lng: 85.8134847 };

  assert.equal(canReportAtSpot(realDistrict, realSpot, true, true), true);
  assert.equal(canReportAtSpot(realDistrict, realSpot, false, true), false);
  assert.equal(canReportAtSpot(localDistrict, realSpot, true, true), false);
  assert.equal(canReportAtSpot({ id: null }, realSpot, true, true), false);
  assert.equal(canReportAtSpot(realDistrict, tempSpot, true, true), false);
  assert.equal(canReportAtSpot(realDistrict, syntheticNoTempId, true, true), false);
  assert.equal(canReportAtSpot(realDistrict, overpassNoTempId, true, true), false);
  // Cached DB hotspot rows / Overpass / synthetic fallback all run with hasRichPlaces = false
  assert.equal(canReportAtSpot(realDistrict, cachedDbHotspot, true, false), false);
  assert.equal(canReportAtSpot(realDistrict, { id: 'place-0', lat: null, lng: 85 }, true, true), false);

  // Confirm hotspotService marks every synthetic and Overpass fallback spot explicitly
  const hotspotSrc = fs.readFileSync(
    path.join(repoRoot, 'src/services/hotspotService.js'),
    'utf8'
  );
  assert.equal((hotspotSrc.match(/isSynthetic:\s*true/g) || []).length, 5);
  assert.match(hotspotSrc, /isFallback:\s*true/);

  assert.equal(getPlaceKey(realSpot), '20.25230,85.81348');
  assert.equal(getPlaceKey({ id: 'osm:node/123', lat: 20, lng: 85 }), 'osm:node/123');
  assert.equal(getPlaceKey({ osm: 'way/456', lat: 20, lng: 85 }), 'way/456');

  const store = new Map();
  const mockStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  };
  const d1 = getOrCreateDeviceId(mockStorage);
  const d2 = getOrCreateDeviceId(mockStorage);
  assert.equal(d1, d2);
  assert.match(d1, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  assert.equal(store.get(DEVICE_ID_STORAGE_KEY), d1);

  const throwingStorage = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.match(
    getOrCreateDeviceId(throwingStorage),
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
  );

  const payload = buildReportPayload({
    districtId: SAMPLE_DISTRICT_UUID,
    spot: realSpot,
    reportedLevel: 2,
    prediction: {
      predicted_score: 64,
      predicted_level: 'Busy',
      rules_version: 'v1',
      holiday_name: null,
      event_id: null,
    },
    deviceId: d1,
    userLat: 20.2523,
    userLng: 85.8135,
  });
  assert.equal('district_slug' in payload, false);
  assert.equal(payload.rain_mm, null);
  assert.equal(payload.temp_c, null);
  assert.equal(payload.rules_version, 'v1');
  assert.equal(payload.reported_level, 2);
});

test('004_crowd_reports SQL and submit-report Edge Function uphold security and atomic limit invariants', () => {
  const applySql = fs.readFileSync(
    path.join(repoRoot, 'supabase/sql/004_crowd_reports.sql'),
    'utf8'
  );
  const undoSql = fs.readFileSync(
    path.join(repoRoot, 'supabase/sql/004_crowd_reports_undo.sql'),
    'utf8'
  );
  const fnSrc = fs.readFileSync(
    path.join(repoRoot, 'supabase/functions/submit-report/index.ts'),
    'utf8'
  );
  const configSrc = fs.readFileSync(path.join(repoRoot, 'supabase/config.toml'), 'utf8');

  // Table and RLS
  assert.match(applySql, /CREATE TABLE IF NOT EXISTS public\.crowd_reports/);
  assert.match(applySql, /ALTER TABLE public\.crowd_reports ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(applySql, /CREATE POLICY /i);
  assert.match(
    applySql,
    /REVOKE ALL ON TABLE public\.crowd_reports FROM PUBLIC, anon, authenticated, service_role;/
  );
  assert.match(applySql, /GRANT SELECT, INSERT ON TABLE public\.crowd_reports TO service_role;/);
  assert.match(applySql, /reported_level smallint NOT NULL CHECK \(reported_level IN \(0, 1, 2\)\)/);
  assert.match(
    applySql,
    /predicted_level text NOT NULL CHECK \(predicted_level IN \('Calm', 'Moderate', 'Busy'\)\)/
  );
  assert.match(applySql, /pg_advisory_xact_lock\(/);
  assert.match(applySql, /interval '60 minutes'/);
  assert.match(applySql, /interval '24 hours'/);
  assert.match(applySql, /v_recent_count >= 20/);
  assert.match(applySql, /REVOKE ALL ON FUNCTION public\.insert_crowd_report[\s\S]*FROM PUBLIC, anon, authenticated;/);
  assert.match(applySql, /GRANT EXECUTE ON FUNCTION public\.insert_crowd_report[\s\S]*TO service_role;/);

  // Undo
  assert.match(undoSql, /DROP FUNCTION IF EXISTS public\.insert_crowd_report\(/);
  assert.match(undoSql, /DROP TABLE IF EXISTS public\.crowd_reports;/);

  // No embedded secrets
  assert.doesNotMatch(applySql + undoSql + fnSrc, /sb_secret_|sb_publishable_|eyJ[A-Za-z0-9_-]{10,}/);

  // Edge Function invariants
  assert.match(fnSrc, /isValidPublishableApiKey/);
  assert.match(fnSrc, /parseAllowedOrigins/);
  assert.match(fnSrc, /REPORT_SALT/);
  assert.match(fnSrc, /SITE_URL/);
  assert.match(fnSrc, /insert_crowd_report/);
  assert.match(fnSrc, /201/);
  assert.match(fnSrc, /403/);
  assert.match(fnSrc, /429/);
  assert.doesNotMatch(fnSrc, /console\.\w+\([^)]*(user_lat|user_lng|device_id|device_hash|deviceHash)/);
  assert.match(configSrc, /\[functions\.submit-report\]\s*verify_jwt\s*=\s*false/);
});

test('SuggestModal and HotspotCard uphold Phase 2 crowd-report copy, guards, and location-on-click', () => {
  const cardSrc = fs.readFileSync(
    path.join(repoRoot, 'src/components/HotspotCard.jsx'),
    'utf8'
  );
  const modalSrc = fs.readFileSync(
    path.join(repoRoot, 'src/components/SuggestModal.jsx'),
    'utf8'
  );
  const serviceSrc = fs.readFileSync(
    path.join(repoRoot, 'src/services/crowdReportService.js'),
    'utf8'
  );
  const appSrc = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');

  // Phase 4 moved inline report controls off HotspotCard into SuggestModal behind Suggest.
  assert.doesNotMatch(cardSrc, /How crowded is it right now\?/);
  assert.match(cardSrc, /Suggest/);
  assert.match(modalSrc, /How busy is it now\?/);
  assert.match(modalSrc, /Anonymous\. Location is only used to check you are nearby\./);
  assert.equal(REPORT_MESSAGES.saved, 'Thanks! Report saved.');
  assert.equal(REPORT_MESSAGES.location_denied, 'Allow location to report.');
  assert.equal(REPORT_MESSAGES.too_far, 'You need to be near this place to report.');
  assert.equal(REPORT_MESSAGES.rate_limited, 'You have already reported. Try again later.');
  assert.equal(REPORT_MESSAGES.error, 'Could not save. Please try again.');

  // Guarded by canSubmitCrowdReport and disabled while submitting
  assert.match(modalSrc, /canReportAtSpot\(/);
  assert.match(modalSrc, /disabled=\{isSubmittingReport\}/);

  // Location requested only inside handleSubmitCrowdReport (never inside useEffect)
  const effectBlocks = modalSrc.split('useEffect(').slice(1);
  for (const block of effectBlocks) {
    assert.doesNotMatch(block.split('}, [')[0], /requestUserLocation/);
  }
  assert.match(modalSrc, /const handleSubmitCrowdReport = async[\s\S]*requestUserLocation\(\)/);

  // No browser direct inserts into crowd_reports
  assert.doesNotMatch(cardSrc + modalSrc + serviceSrc + appSrc, /\.from\(['"]crowd_reports['"]\)/);

  // App tracks IST-year holidays independently of picker year and passes hasRichPlaces
  assert.match(appSrc, /currentIstHolidays/);
  assert.match(appSrc, /onResolveCurrentIstHolidays=\{resolveCurrentIstHolidays\}/);
  assert.match(appSrc, /hasRichPlaces=\{hasRichPlaces\}/);
  assert.match(modalSrc, /canReportAtSpot\([\s\S]*Boolean\(supabase\),\s*hasRichPlaces/);
});
