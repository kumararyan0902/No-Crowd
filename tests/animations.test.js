import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyRoadsVisibility,
  buildEstimatedTrafficPaintProps,
  buildTrafficPaintProps,
  TRAFFIC_CASING_LAYER_ID,
  TRAFFIC_LAYER_IDS,
} from '../src/utils/trafficLayer.js';
import { ESTIMATED_TRAFFIC_LAYER_IDS } from '../src/utils/roadEstimate.js';
import {
  getSearchFlightDurationMs,
  getSearchFlightOptions,
} from '../src/utils/mapCamera.js';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('Brutalist live and estimated palettes, widths, and opacities are identical and casing stays hidden', () => {
  const live = buildTrafficPaintProps('brutalist', '#ECEDEF');
  const est = buildEstimatedTrafficPaintProps('brutalist', '#ECEDEF');

  assert.equal(live.bandColors.calm, est.bandColors.Calm);
  assert.equal(live.bandColors.slow, est.bandColors.Moderate);
  assert.equal(live.bandColors.heavy, est.bandColors.Busy);
  assert.equal(live.bandColors.jammed, est.bandColors['Super Packed']);
  assert.deepEqual(live.lineWidth, est.lineWidth);
  assert.equal(live.lineOpacity, est.lineOpacity);
  assert.equal(live.showCasing, false);

  const layout = new Map();
  const opacity = new Map();
  const mockMap = {
    getLayer: (id) => [...TRAFFIC_LAYER_IDS, ...ESTIMATED_TRAFFIC_LAYER_IDS].includes(id),
    setLayoutProperty: (id, prop, val) => {
      if (prop === 'visibility') layout.set(id, val);
    },
    setPaintProperty: (id, prop, val) => {
      if (prop === 'line-opacity') opacity.set(id, val);
    },
  };

  applyRoadsVisibility(mockMap, true, {
    showLive: true,
    showEstimated: false,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });

  // Black border casing layer must stay hidden even when live roads are ON
  assert.equal(layout.get(TRAFFIC_CASING_LAYER_ID), 'none');
  assert.equal(opacity.get(TRAFFIC_CASING_LAYER_ID), 0);
});

test('getSearchFlightDurationMs and getSearchFlightOptions follow 50 km rule and reduced motion', () => {
  assert.equal(getSearchFlightDurationMs(0, false), 1200);
  assert.equal(getSearchFlightDurationMs(50, false), 1200);
  assert.equal(getSearchFlightDurationMs(100, false), 2500);
  assert.equal(getSearchFlightDurationMs(300, false), 2900);
  assert.equal(getSearchFlightDurationMs(2000, false), 4500);
  assert.equal(getSearchFlightDurationMs(500, true), 0);

  assert.deepEqual(getSearchFlightOptions(30, false), { duration: 1200, essential: true });
  assert.deepEqual(getSearchFlightOptions(300, false), {
    duration: 2900,
    curve: 1.42,
    essential: false,
  });
  assert.deepEqual(getSearchFlightOptions(300, true), { duration: 0, essential: true });
});

test('App shows Estimating crowd while loading and CrowdMap triggers dot animations after flight ends', () => {
  const appSrc = read('src/App.jsx');
  const mapSrc = read('src/components/CrowdMap.jsx');

  assert.match(appSrc, /\{isLoading && \(/);
  assert.match(appSrc, /data-estimating-crowd="true"/);
  assert.match(appSrc, /Estimating crowd/);

  assert.match(mapSrc, /triggerDotsAnimation\(map, "load"\)/);
  assert.match(mapSrc, /triggerDotsAnimation\(map, "filter"\)/);
  assert.match(mapSrc, /circle-opacity-transition", \{ duration: 600, delay: 0 \}/);
  assert.match(mapSrc, /circle-radius-transition", \{ duration: 500, delay: 0 \}/);
  assert.match(mapSrc, /circle-radius-transition", \{ duration: 300, delay: 0 \}/);
  assert.match(mapSrc, /if \(reduced\)/);
});
