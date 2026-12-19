import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreHotspots } from '../src/utils/crowdScoring.js';
import {
  getBoundingBox,
  isPointInGeoJson,
  buildInvertedMaskGeoJson,
} from '../src/utils/geoHelpers.js';

test('scoreHotspots applies weekend, festival, weather, news multipliers and clamps [10, 98]', () => {
  const hotspots = [
    { id: '1', place_name: 'Jagannath Temple', category: 'temple', base_crowd_score: 42 },
    { id: '2', place_name: 'NH-316 Toll', category: 'highway', base_crowd_score: 40 },
    { id: '3', place_name: 'Quiet Cove', category: 'beach', base_crowd_score: 25 },
  ];

  const holidays = [
    {
      holiday_date: '2026-07-16',
      holiday_name: 'Ratha Yatra',
      affected_districts: ['Puri'],
      affected_categories: ['temple', 'highway'],
      crowd_boost: 50,
    },
  ];

  const liveAlerts = {
    weather_severity: 'severe',
    weather_summary: 'Heavy Rain / Storm Advisory',
    news_headlines: [{ title: 'Heavy traffic diversion near Puri highway' }],
  };

  // 2026-07-16 is a Thursday (not weekend), same day as todayStr -> weather + news apply
  const result = scoreHotspots({
    hotspots,
    holidays,
    liveAlerts,
    selectedDate: '2026-07-16',
    districtName: 'Puri',
    todayStr: '2026-07-16',
  });

  const temple = result.scoredHotspots.find((h) => h.id === '1');
  const highway = result.scoredHotspots.find((h) => h.id === '2');
  const beach = result.scoredHotspots.find((h) => h.id === '3');

  assert.equal(temple.crowd_score, 92); // 42 + 50
  assert.equal(temple.tier.label, 'Heavy Crowd');
  assert.match(temple.reason, /Ratha Yatra/);

  // 40 + 50 (festival) + 35 (severe weather) + 20 (news) = 145 -> clamped to 98
  assert.equal(highway.crowd_score, 98);
  assert.equal(beach.crowd_score, 25);
  assert.equal(result.alertStatus.level, 'severe');
});

test('scoreHotspots applies weekend +15 multiplier on Fri-Sun without weather for distant future dates', () => {
  const hotspots = [
    { id: '1', place_name: 'City Market', category: 'market', base_crowd_score: 35 },
  ];

  const liveAlerts = {
    weather_severity: 'severe',
    weather_summary: 'Storm',
    news_headlines: [{ title: 'Traffic jam today' }],
  };

  // 2026-12-12 is a Saturday, 7 days after todayStr -> weather/news ignored
  const result = scoreHotspots({
    hotspots,
    holidays: [],
    liveAlerts,
    selectedDate: '2026-12-12',
    districtName: 'Khordha',
    todayStr: '2026-12-05',
  });

  assert.equal(result.scoredHotspots[0].crowd_score, 50); // 35 + 15 weekend
  assert.equal(result.scoredHotspots[0].reason, 'Weekend Evening Rush');
  assert.equal(result.alertStatus.level, 'moderate');
});

test('scoreHotspots applies weekend +15 multiplier to sight category', () => {
  const hotspots = [
    { id: 's1', place_name: 'Konark Sun Temple', category: 'sight', base_crowd_score: 70 },
  ];

  // 2026-12-12 is Saturday
  const result = scoreHotspots({
    hotspots,
    holidays: [],
    liveAlerts: null,
    selectedDate: '2026-12-12',
    districtName: 'Puri',
    todayStr: '2026-12-05',
  });

  assert.equal(result.scoredHotspots[0].crowd_score, 85);
});

test('scoreHotspots ignores holidays when districtName is empty', () => {
  const hotspots = [
    { id: '1', place_name: 'Main Temple', category: 'temple', base_crowd_score: 40 },
  ];
  const holidays = [
    {
      holiday_date: '2026-07-16',
      holiday_name: 'Ratha Yatra',
      affected_districts: ['Puri'],
      affected_categories: ['temple'],
      crowd_boost: 50,
    },
  ];

  const result = scoreHotspots({
    hotspots,
    holidays,
    liveAlerts: null,
    selectedDate: '2026-07-16',
    districtName: '',
    todayStr: '2026-07-01',
  });

  assert.equal(result.activeHolidays.length, 0);
  assert.equal(result.scoredHotspots[0].crowd_score, 40);
});

test('geoHelpers computes bbox, point-in-polygon, and inverted mask holes', () => {
  const square = {
    type: 'Polygon',
    coordinates: [
      [
        [85.0, 20.0],
        [86.0, 20.0],
        [86.0, 21.0],
        [85.0, 21.0],
        [85.0, 20.0],
      ],
    ],
  };

  assert.deepEqual(getBoundingBox(square), [20.0, 85.0, 21.0, 86.0]);
  assert.equal(isPointInGeoJson(20.5, 85.5, square), true);
  assert.equal(isPointInGeoJson(22.0, 85.5, square), false);

  const mask = buildInvertedMaskGeoJson(square);
  assert.equal(mask.geometry.type, 'Polygon');
  assert.equal(mask.geometry.coordinates.length, 2); // outer world ring + 1 hole
});
