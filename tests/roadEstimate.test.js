import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ESTIMATED_TRAFFIC_SOURCE_ID,
  getDayType,
  precomputeRoadPieces,
  ROAD_ESTIMATE_WEIGHTS,
  scoreRoadPieces,
  shouldShowEstimatedTrafficLayer,
  splitRoadIntoPieces,
} from '../src/utils/roadEstimate.js';
import {
  buildEstimatedTrafficPaintProps,
  shouldShowTrafficLayer,
} from '../src/utils/trafficLayer.js';

test('live and estimated layers are mutually exclusive including IST midnight', () => {
  // 2026-12-25T18:30:00Z === 2026-12-26 00:00 IST (midnight)
  const istMidnight = new Date('2026-12-25T18:30:00Z');
  const common = {
    viewMode: 'district',
    isStyleReady: true,
    activeChip: 'All',
    zoom: 12,
    now: istMidnight,
  };

  // Current IST date + hour -> live only
  assert.equal(
    shouldShowTrafficLayer({ ...common, selectedDate: '2026-12-26', selectedTime: '00:00' }),
    true
  );
  assert.equal(
    shouldShowEstimatedTrafficLayer({ ...common, selectedDate: '2026-12-26', selectedTime: '00:00' }),
    false
  );

  // Previous IST hour (2026-12-25 23:00 IST) -> estimated only
  assert.equal(
    shouldShowTrafficLayer({ ...common, selectedDate: '2026-12-25', selectedTime: '23:00' }),
    false
  );
  assert.equal(
    shouldShowEstimatedTrafficLayer({ ...common, selectedDate: '2026-12-25', selectedTime: '23:00' }),
    true
  );

  // Next IST hour (2026-12-26 01:00 IST) -> estimated only
  assert.equal(
    shouldShowTrafficLayer({ ...common, selectedDate: '2026-12-26', selectedTime: '01:00' }),
    false
  );
  assert.equal(
    shouldShowEstimatedTrafficLayer({ ...common, selectedDate: '2026-12-26', selectedTime: '01:00' }),
    true
  );

  // Ineligible category or below min zoom -> neither
  assert.equal(
    shouldShowEstimatedTrafficLayer({
      ...common,
      activeChip: 'Sights',
      selectedDate: '2026-12-26',
      selectedTime: '09:00',
    }),
    false
  );
  assert.equal(
    shouldShowEstimatedTrafficLayer({
      ...common,
      zoom: 8,
      selectedDate: '2026-12-26',
      selectedTime: '09:00',
    }),
    false
  );
});

test('splitRoadIntoPieces keeps exact shared endpoints with zero gaps', () => {
  const coords = [
    [85.8200, 20.2900],
    [85.8300, 20.2900], // ~1.04 km east
  ];
  const pieces = splitRoadIntoPieces(coords, 300);
  assert.ok(pieces.length >= 3);
  assert.deepEqual(pieces[0][0], coords[0]);
  assert.deepEqual(pieces[pieces.length - 1][pieces[pieces.length - 1].length - 1], coords[1]);
  for (let i = 0; i < pieces.length - 1; i++) {
    const endOfPrev = pieces[i][pieces[i].length - 1];
    const startOfNext = pieces[i + 1][0];
    assert.deepEqual(endOfPrev, startOfNext, 'Adjacent pieces must share exact endpoint');
  }
});

test('hour curve, day type, determinism, and missing weather/holiday data', () => {
  const geo = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'NH 16', roadClass: 'trunk', level: 'major' },
        geometry: { type: 'LineString', coordinates: [[85.82, 20.29], [85.825, 20.29]] },
      },
    ],
  };
  const pre = precomputeRoadPieces(geo, []);
  const s3am = scoreRoadPieces(pre, { selectedDate: '2026-12-23', selectedTime: '03:00' });
  const s9am = scoreRoadPieces(pre, { selectedDate: '2026-12-23', selectedTime: '09:00' });
  const s6pm = scoreRoadPieces(pre, { selectedDate: '2026-12-23', selectedTime: '18:00' });
  const s6pmSun = scoreRoadPieces(pre, { selectedDate: '2026-12-27', selectedTime: '18:00' });
  const s6pmRepeat = scoreRoadPieces(pre, { selectedDate: '2026-12-23', selectedTime: '18:00' });

  assert.equal(getDayType('2026-12-23'), 'weekday');
  assert.equal(getDayType('2026-12-26'), 'saturday');
  assert.equal(getDayType('2026-12-27'), 'sunday');

  assert.ok(s3am.features[0].properties.score < s9am.features[0].properties.score);
  assert.ok(s9am.features[0].properties.score <= s6pm.features[0].properties.score);
  assert.ok(s6pmSun.features[0].properties.score < s6pm.features[0].properties.score);
  assert.deepEqual(s6pm, s6pmRepeat);

  // Missing weather / holiday / event adds no boost
  const sMissing = scoreRoadPieces(pre, {
    selectedDate: '2026-12-23',
    selectedTime: '18:00',
    hasHoliday: false,
    hasMegaEvent: false,
    rainMm: null,
  });
  assert.equal(sMissing.features[0].properties.score, s6pm.features[0].properties.score);
});

test('no double boost when nearby place scores already include boosts', () => {
  const geo = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Main Rd', roadClass: 'primary', level: 'primary' },
        geometry: { type: 'LineString', coordinates: [[85.82, 20.29], [85.822, 20.29]] },
      },
    ],
  };
  const places = [{ lat: 20.29, lng: 85.821, timeScore: 60, level: 'Busy' }];
  const pre = precomputeRoadPieces(geo, places);

  const withoutExtra = scoreRoadPieces(pre, {
    selectedDate: '2026-12-23',
    selectedTime: '18:00',
    hasHoliday: true,
    rainMm: 10,
    placeScoresIncludeBoosts: true,
  });
  const baseline = scoreRoadPieces(pre, {
    selectedDate: '2026-12-23',
    selectedTime: '18:00',
    hasHoliday: false,
    rainMm: null,
    placeScoresIncludeBoosts: true,
  });
  assert.equal(withoutExtra.features[0].properties.score, baseline.features[0].properties.score);
});

test('Super Packed (red) appears ONLY near a Super Packed mega event', () => {
  const geo = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Event Rd', roadClass: 'primary', level: 'primary' },
        geometry: { type: 'LineString', coordinates: [[85.82, 20.29], [85.822, 20.29]] },
      },
    ],
  };
  const busyPre = precomputeRoadPieces(geo, [{ lat: 20.29, lng: 85.821, timeScore: 99, level: 'Busy' }]);
  const busyScored = scoreRoadPieces(busyPre, { selectedDate: '2026-12-23', selectedTime: '18:00' });
  assert.notEqual(busyScored.features[0].properties.level, 'Super Packed');
  assert.ok(busyScored.features[0].properties.score <= ROAD_ESTIMATE_WEIGHTS.nonMegaEventMaxScore);

  const megaPre = precomputeRoadPieces(geo, [
    { lat: 20.29, lng: 85.821, timeScore: 95, level: 'Super Packed', megaEvent: { isSuperPacked: true } },
  ]);
  const megaScored = scoreRoadPieces(megaPre, { selectedDate: '2026-12-23', selectedTime: '18:00' });
  assert.equal(megaScored.features[0].properties.level, 'Super Packed');
});

test('theme paint props and fast rescore performance (<150 ms for 2000 pieces)', () => {
  const brut = buildEstimatedTrafficPaintProps('brutalist', '#ECEDEF');
  const mini = buildEstimatedTrafficPaintProps('minimal', '#121317');
  assert.equal(brut.lineOpacity, 1);
  assert.equal(mini.lineOpacity, 1);
  assert.equal(brut.lineDasharray, undefined);
  assert.ok(brut.bandColors.Calm && brut.bandColors['Super Packed']);

  const features = Array.from({ length: 500 }, (_, i) => ({
    type: 'Feature',
    properties: { name: `Rd ${i}`, roadClass: 'secondary', level: 'secondary' },
    geometry: {
      type: 'LineString',
      coordinates: [
        [85.7 + (i % 25) * 0.01, 20.2 + Math.floor(i / 25) * 0.01],
        [85.71 + (i % 25) * 0.01, 20.2 + Math.floor(i / 25) * 0.01],
      ],
    },
  }));
  const pre = precomputeRoadPieces({ type: 'FeatureCollection', features }, []);
  const t0 = performance.now();
  scoreRoadPieces(pre, { selectedDate: '2026-12-23', selectedTime: '18:00' });
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 150, `Expected < 150 ms, got ${elapsedMs.toFixed(1)} ms`);
});

test('CrowdMap.jsx imports and invokes roadEstimate and mounts estimated-traffic layer', () => {
  const mapPath = path.resolve(process.cwd(), 'src', 'components', 'CrowdMap.jsx');
  const src = fs.readFileSync(mapPath, 'utf8');
  assert.match(src, /from\s+"\.\.\/utils\/roadEstimate\.js"/);
  assert.match(src, /precomputeRoadPieces\(roadsGeoJson,\s*scoredHotspots\)/);
  assert.doesNotMatch(src, /precomputeRoadPieces\(roadsGeoJson,\s*hotspots\)/);
  assert.match(src, /scoreRoadPieces\(/);
  assert.match(src, /ESTIMATED_TRAFFIC_SOURCE_ID/);
  assert.match(src, /Estimated traffic/);
  assert.equal(ESTIMATED_TRAFFIC_SOURCE_ID, 'estimated-traffic-source');
});
