import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  RAIN_MULTIPLIERS,
  TYPE_TO_WEATHER_GROUP,
  getHourlyWeather,
  getRainMultiplier,
  getWeatherGroup,
} from '../src/utils/weatherTypes.js';
import { scoreHotspots } from '../src/utils/crowdScoring.js';
import { mapSourceTypeToCategory } from '../src/utils/timeProfiles.js';
import {
  buildReportPayload,
  computeCurrentKolkataPrediction,
} from '../src/utils/crowdReport.js';
import { MEGA_EVENTS } from '../src/utils/megaEvents.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

test('all visible place types in real Odisha & sample data map to weather groups (or unmapped)', () => {
  const sampleTypes = [
    'place_of_worship',
    'station',
    'halt',
    'bus_station',
    'bus_stop',
    'highway',
    'airport',
    'market',
    'attraction',
    'beach',
    'park',
    'museum',
    'mall',
    'clothes',
    'electronics',
    'bakery',
    'confectionery',
  ];
  for (const t of sampleTypes) {
    assert.ok(mapSourceTypeToCategory(t) !== null, `${t} is visible`);
    assert.ok(
      Object.prototype.hasOwnProperty.call(TYPE_TO_WEATHER_GROUP, t),
      `${t} must be explicitly mapped in TYPE_TO_WEATHER_GROUP`
    );
  }

  // Type defaults
  assert.equal(getWeatherGroup({ sourceType: 'beach', place_name: 'Puri Beach' }), 'Outdoor');
  assert.equal(getWeatherGroup({ sourceType: 'park', place_name: 'Mahatma Gandhi Park' }), 'Outdoor');
  assert.equal(getWeatherGroup({ sourceType: 'attraction', place_name: 'Dhauli' }), 'Outdoor');
  assert.equal(getWeatherGroup({ sourceType: 'place_of_worship', place_name: 'Trinath Temple' }), 'Worship');
  assert.equal(getWeatherGroup({ sourceType: 'museum', place_name: 'Odisha State Museum' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'mall', place_name: 'Reliance Smart Bazaar' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'clothes', place_name: 'V2' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'market', place_name: 'Swargadwar Market' }), 'Open market');
  assert.equal(getWeatherGroup({ sourceType: 'airport', place_name: 'BPIA' }), 'Transport');
  assert.equal(getWeatherGroup({ sourceType: 'station', place_name: 'Puri' }), 'Transport');
  assert.equal(getWeatherGroup({ sourceType: 'halt', place_name: 'Some Halt' }), 'Transport');
  assert.equal(getWeatherGroup({ sourceType: 'bus_station', place_name: 'Puri Bus Station' }), 'Transport');
  assert.equal(getWeatherGroup({ sourceType: 'bus_stop', place_name: 'Stop A' }), 'Transport');
  assert.equal(getWeatherGroup({ sourceType: 'highway', place_name: 'KIIT Square' }), 'Transport');

  // Clear name-based exceptions
  assert.equal(getWeatherGroup({ sourceType: 'attraction', place_name: 'Jawaharlal Nehru Planetarium' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'attraction', place_name: 'Abyss Marine Fish Aquarium' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'attraction', place_name: 'Science Center' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'market', place_name: 'CMR Shopping Mall' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'market', place_name: 'South Central Shopping Center' }), 'Indoor');
  assert.equal(getWeatherGroup({ sourceType: 'museum', place_name: 'Open-Air Museum' }), 'Outdoor');

  // Ambiguous / unclear stay unmapped (1.0) or keep safe default
  assert.equal(getWeatherGroup({ sourceType: 'attraction', place_name: 'Hall of the 80 pillars' }), 'Outdoor');
  assert.equal(getWeatherGroup({ sourceType: 'attraction', place_name: 'Amphi Theater' }), 'Outdoor');
  assert.equal(getWeatherGroup({ sourceType: 'sight', place_name: 'Some Unclear Sight' }), null);
  assert.equal(getWeatherGroup({ sourceType: 'hotel', place_name: 'Some Hotel' }), null);
});

test('getRainMultiplier applies exact Phase 6 bands and 1.0 for zero/missing/unmapped', () => {
  assert.deepEqual(Object.keys(RAIN_MULTIPLIERS), [
    'Outdoor',
    'Open market',
    'Worship',
    'Indoor',
    'Transport',
  ]);

  // Zero, null, undefined, negative, NaN, unmapped -> 1.0
  for (const val of [0, -1, null, undefined, '', NaN]) {
    assert.equal(getRainMultiplier('Outdoor', val), 1.0);
    assert.equal(getRainMultiplier('Indoor', val), 1.0);
  }
  assert.equal(getRainMultiplier(null, 12), 1.0);
  assert.equal(getRainMultiplier('Unknown', 12), 1.0);

  // Boundary bands: < 2.5 | 2.5..7.6 inclusive | > 7.6
  assert.equal(getRainMultiplier('Outdoor', 0.5), 0.9);
  assert.equal(getRainMultiplier('Outdoor', 2.49), 0.9);
  assert.equal(getRainMultiplier('Outdoor', 2.5), 0.7);
  assert.equal(getRainMultiplier('Outdoor', 7.6), 0.7);
  assert.equal(getRainMultiplier('Outdoor', 7.61), 0.5);

  assert.equal(getRainMultiplier('Open market', 1.0), 0.95);
  assert.equal(getRainMultiplier('Open market', 5.0), 0.85);
  assert.equal(getRainMultiplier('Open market', 10.0), 0.7);

  assert.equal(getRainMultiplier('Worship', 1.0), 1.0);
  assert.equal(getRainMultiplier('Worship', 5.0), 0.95);
  assert.equal(getRainMultiplier('Worship', 10.0), 0.85);

  assert.equal(getRainMultiplier('Indoor', 1.0), 1.0);
  assert.equal(getRainMultiplier('Indoor', 5.0), 1.05);
  assert.equal(getRainMultiplier('Indoor', 10.0), 1.1);

  assert.equal(getRainMultiplier('Transport', 1.0), 1.0);
  assert.equal(getRainMultiplier('Transport', 5.0), 1.05);
  assert.equal(getRainMultiplier('Transport', 10.0), 1.1);
});

test('getHourlyWeather matches Asia/Kolkata YYYY-MM-DDTHH:00 and falls back to nulls out of range', () => {
  const liveAlerts = {
    hourly_weather: {
      timezone: 'Asia/Kolkata',
      time: ['2026-12-27T18:00', '2026-12-27T19:00', '2026-12-28T00:00'],
      precipitation: [0.0, 6.2, 10.5],
      temperature_2m: [25.1, 24.4, 21.0],
    },
  };
  assert.deepEqual(getHourlyWeather(liveAlerts, '2026-12-27', 19), {
    rain_mm: 6.2,
    temp_c: 24.4,
  });
  assert.deepEqual(getHourlyWeather(liveAlerts, '2026-12-28', 0), {
    rain_mm: 10.5,
    temp_c: 21.0,
  });
  // Out of forecast range / missing / failed fetch
  assert.deepEqual(getHourlyWeather(liveAlerts, '2027-01-15', 12), {
    rain_mm: null,
    temp_c: null,
  });
  assert.deepEqual(getHourlyWeather(null, '2026-12-27', 19), {
    rain_mm: null,
    temp_c: null,
  });
  assert.deepEqual(getHourlyWeather({ hourly_weather: null }, '2026-12-27', 19), {
    rain_mm: null,
    temp_c: null,
  });
});

test('scoreHotspots replaces old weather boost, orders base->holiday->rain->megaEvent->clamp, and skips rain for mega events', () => {
  const spots = [
    {
      id: 'beach',
      place_name: 'Model Beach',
      category: 'beach',
      sourceType: 'beach',
      base_crowd_score: 40,
      lat: 19.797,
      lng: 85.86,
    },
    {
      id: 'museum',
      place_name: 'Odisha State Museum',
      category: 'sight',
      sourceType: 'museum',
      base_crowd_score: 40,
      lat: 20.256,
      lng: 85.841,
    },
    {
      id: 'temple',
      place_name: 'Jagannath Temple',
      category: 'temple',
      sourceType: 'place_of_worship',
      base_crowd_score: 70,
      lat: 19.804765,
      lng: 85.8180771,
    },
  ];

  // Heavy rain 10 mm/h on Thursday 2026-12-31 18:00 IST with holiday (+20 on beach & museum)
  const alerts = {
    weather_severity: 'severe',
    weather_summary: 'Heavy Rain / Storm Advisory',
    hourly_weather: {
      timezone: 'Asia/Kolkata',
      time: ['2026-12-31T18:00'],
      precipitation: [10.0],
      temperature_2m: [22.5],
    },
  };
  const holidays = [
    {
      holiday_date: '2026-12-31',
      holiday_name: 'Test Holiday',
      affected_districts: ['Puri'],
      affected_categories: ['beach', 'sight'],
      crowd_boost: 20,
    },
  ];

  const scored = scoreHotspots({
    hotspots: spots,
    holidays,
    liveAlerts: alerts,
    selectedDate: '2026-12-31',
    selectedHour: 18,
    districtName: 'Puri',
    todayStr: '2026-12-31',
    megaEvents: MEGA_EVENTS,
  }).scoredHotspots;

  const byId = new Map(scored.map((s) => [s.id, s]));
  // Beach: (40 base + 20 holiday) * 0.5 heavy rain Outdoor = 30
  assert.equal(byId.get('beach').crowd_score, 30);
  assert.equal(byId.get('beach').rainMultiplier, 0.5);
  // Museum: (40 base + 20 holiday) * 1.1 heavy rain Indoor = 66
  assert.equal(byId.get('museum').crowd_score, 66);
  assert.equal(byId.get('museum').rainMultiplier, 1.1);
  // Jagannath Temple (mega-event venue): rain skipped, stays 98!
  assert.equal(byId.get('temple').crowd_score, 98);
  assert.equal(byId.get('temple').rainMultiplier, 1.0);

  // Old weather_severity alone (without hourly_weather) must NOT add +20/+35
  const noHourly = scoreHotspots({
    hotspots: [{ id: 'hw', place_name: 'Highway Sq', category: 'highway', sourceType: 'highway', base_crowd_score: 40 }],
    liveAlerts: { weather_severity: 'severe', news_headlines: [] },
    selectedDate: '2026-12-29', // Tuesday
    selectedHour: 12,
    districtName: 'Khordha',
    todayStr: '2026-12-29',
  }).scoredHotspots[0];
  assert.equal(noHourly.crowd_score, 40);
  assert.equal(noHourly.rainMultiplier, 1.0);
});

test('reports send current-hour IST rain_mm and temp_c when available (v3) and live-alerts keeps existing fields', () => {
  // 2026-12-29T12:30:00Z == Tuesday 2026-12-29 18:00 IST
  const now = new Date('2026-12-29T12:30:00Z');
  const liveAlerts = {
    hourly_weather: {
      timezone: 'Asia/Kolkata',
      time: ['2026-12-29T18:00'],
      precipitation: [4.2],
      temperature_2m: [23.8],
    },
  };
  const spot = {
    id: 'place-1',
    lat: 20.25,
    lng: 85.82,
    place_name: 'Open Market',
    category: 'market',
    sourceType: 'market',
    base_crowd_score: 40,
  };

  const pred = computeCurrentKolkataPrediction({
    spot,
    liveAlerts,
    districtName: 'Khordha',
    megaEvents: [],
    now,
  });
  // Market 40 * 0.85 (4.2 mm/h) = 34 * market 16-19 mult 1.0 = 34 (Calm)
  assert.equal(pred.rules_version, 'v3');
  assert.equal(pred.predicted_score, 34);
  assert.equal(pred.predicted_level, 'Calm');
  assert.equal(pred.rain_mm, 4.2);
  assert.equal(pred.temp_c, 23.8);

  const payload = buildReportPayload({
    districtId: '11111111-2222-4333-8444-555555555555',
    spot,
    reportedLevel: 0,
    prediction: pred,
    deviceId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    userLat: 20.25,
    userLng: 85.82,
  });
  assert.equal(payload.rain_mm, 4.2);
  assert.equal(payload.temp_c, 23.8);
  assert.equal(payload.rules_version, 'v3');

  // Verify live-alerts retains existing DB columns and adds hourly_weather in Asia/Kolkata
  const fnSrc = fs.readFileSync(
    path.join(repoRoot, 'supabase/functions/live-alerts/index.ts'),
    'utf8'
  );
  assert.match(fnSrc, /weather_severity/);
  assert.match(fnSrc, /weather_summary/);
  assert.match(fnSrc, /news_headlines/);
  assert.match(fnSrc, /hourly_weather/);
  assert.match(fnSrc, /timezone=Asia%2FKolkata/);
});
