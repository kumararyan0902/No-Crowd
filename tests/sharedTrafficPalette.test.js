import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildEstimatedTrafficPaintProps,
  buildTrafficPaintProps,
  buildTrafficPalette,
  DEFAULT_TRAFFIC_BACKGROUNDS,
} from '../src/utils/trafficLayer.js';
import { precomputeRoadPieces, scoreRoadPieces } from '../src/utils/roadEstimate.js';

test('live and estimated traffic share the exact same palette for both themes', () => {
  for (const theme of ['minimal', 'brutalist']) {
    const bg = DEFAULT_TRAFFIC_BACKGROUNDS[theme];
    const palette = buildTrafficPalette(theme, bg);
    const live = buildTrafficPaintProps(theme, bg);
    const est = buildEstimatedTrafficPaintProps(theme, bg);

    assert.equal(live.lineOpacity, 1);
    assert.equal(est.lineOpacity, 1);
    assert.equal(live.showCasing, false);

    assert.equal(live.bandColors.calm, palette.calm);
    assert.equal(est.bandColors.Calm, palette.calm);
    assert.equal(live.bandColors.slow, palette.slow);
    assert.equal(est.bandColors.Moderate, palette.slow);
    assert.equal(live.bandColors.heavy, palette.heavy);
    assert.equal(est.bandColors.Busy, palette.heavy);
    assert.equal(live.bandColors.jammed, palette.jammed);
    assert.equal(est.bandColors['Super Packed'], palette.jammed);
  }
});

test('every road piece gets a valid traffic level (defaults to Calm when quiet) and keeps existing levels', () => {
  const roads = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Quiet Lane', roadClass: 'tertiary', level: 'tertiary' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [85.80, 20.20],
            [85.802, 20.20],
          ],
        },
      },
      {
        type: 'Feature',
        properties: { name: 'Event Rd', roadClass: 'major', level: 'major' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [85.85, 20.25],
            [85.852, 20.25],
          ],
        },
      },
    ],
  };
  const places = [
    { lat: 20.25, lng: 85.851, level: 'Super Packed', crowd_score: 95 },
  ];
  const pre = precomputeRoadPieces(roads, places);
  const scored = scoreRoadPieces(pre, { selectedDate: '2026-12-23', selectedTime: '02:00' });

  for (const feat of scored.features) {
    assert.ok(
      ['Calm', 'Moderate', 'Busy', 'Super Packed'].includes(feat.properties.level),
      `unexpected level: ${feat.properties.level}`
    );
  }
  const quiet = scored.features.find((f) => f.properties.name === 'Quiet Lane');
  const eventRd = scored.features.find((f) => f.properties.name === 'Event Rd');
  assert.equal(quiet.properties.level, 'Calm');
  assert.equal(eventRd.properties.level, 'Super Packed');
});
