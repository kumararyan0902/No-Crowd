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
import {
  createDotRevealController,
  growDotsForFilter,
  prefersReducedMotion,
  triggerDotsAnimation,
} from '../src/utils/motion.js';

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

  assert.match(mapSrc, /createDotRevealController\(\{ failsafeMs: 6000 \}\)/);
  assert.match(mapSrc, /markDataReady\(activeDotLoadIdRef\.current, handleRevealDots\)/);
  assert.match(mapSrc, /markFlightDone\(activeDotLoadIdRef\.current, handleRevealDots\)/);
  assert.match(mapSrc, /growDotsForFilter\(map/);
  assert.match(mapSrc, /from "\.\.\/utils\/motion\.js"/);
  assert.match(mapSrc, /prefersReducedMotion\(\)/);
  assert.match(mapSrc, /map\.on\("styleimagemissing", handleStyleImageMissing\)/);
  assert.match(mapSrc, /map\.off\("styleimagemissing", handleStyleImageMissing\)/);
  assert.match(mapSrc, /if \(id === "circle-11"\)/);

  const motionSrc = read('src/utils/motion.js');
  assert.match(motionSrc, /const duration = isMinimal \? 700 : 500;/);
  assert.match(motionSrc, /circle-radius-transition', \{ duration: 300, delay: 0 \}/);
});

test('createDotRevealController reveals once per load, ignores late old loads, and triggers fail-safe', async () => {
  const events = [];
  const ctrl = createDotRevealController({ failsafeMs: 40 });

  // Load 1 starts
  const id1 = ctrl.beginLoad(() => events.push('hide-1'));
  assert.equal(ctrl.markDataReady(id1, (e) => events.push(`reveal-${e.loadId}`)), false);
  // Load 2 starts before load 1 flight finishes
  const id2 = ctrl.beginLoad(() => events.push('hide-2'));
  // Late load 1 events MUST be ignored
  assert.equal(ctrl.markFlightDone(id1, (e) => events.push(`reveal-late-${e.loadId}`)), false);
  assert.equal(ctrl.markDataReady(id1, (e) => events.push(`reveal-late-${e.loadId}`)), false);
  // Load 2 data + flight done reveals ONCE
  assert.equal(ctrl.markDataReady(id2, (e) => events.push(`reveal-${e.loadId}`)), false);
  assert.equal(ctrl.markFlightDone(id2, (e) => events.push(`reveal-${e.loadId}`)), true);
  // Repeated flight done ignored
  assert.equal(ctrl.markFlightDone(id2, (e) => events.push(`reveal-dup-${e.loadId}`)), false);
  assert.deepEqual(events, ['hide-1', 'hide-2', 'reveal-2']);

  // Fail-safe reveals if flight never completes after data is ready
  const events2 = [];
  const id3 = ctrl.beginLoad(() => events2.push('hide-3'));
  ctrl.markDataReady(id3, (e) => events2.push(`failsafe-${e.loadId}-${e.instant}`));
  await new Promise((r) => setTimeout(r, 70));
  assert.deepEqual(events2, ['hide-3', 'failsafe-3-true']);
  ctrl.dispose();
});

test('triggerDotsAnimation and growDotsForFilter run safely with reduced motion on/off and never hide on filter', async () => {
  assert.equal(prefersReducedMotion(), false);

  const calls = [];
  const mockMap = {
    getLayer: (id) => id === 'status-dots' || id === 'glow-dots' || id === 'brutalist-ring-calm',
    setPaintProperty: (id, prop, val) => calls.push({ id, prop, val }),
  };
  const style = {
    statusDotRadius: ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 7],
    glowDotRadius: ['interpolate', ['linear'], ['zoom'], 9, 8, 14, 14],
    dotOpacity: 1,
    largeDotOpacity: 0.9,
  };

  // Reduced motion ON: sets 0ms transitions and full opacity/radius immediately
  triggerDotsAnimation(mockMap, { mode: 'load', activeTheme: 'brutalist', activeStyle: style, reduced: true });
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-opacity' && c.val === 1));
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-radius-transition' && c.val.duration === 0));

  // Reduced motion OFF (Brutalist load): starts at 30% radius then schedules 500ms transition
  calls.length = 0;
  triggerDotsAnimation(mockMap, { mode: 'load', activeTheme: 'brutalist', activeStyle: style, reduced: false });
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-radius' && c.val[4] === 1.2));
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-radius-transition' && c.val.duration === 500));

  // Reduced motion OFF (Minimal load): starts at opacity 0 then schedules 700ms fade
  calls.length = 0;
  triggerDotsAnimation(mockMap, { mode: 'load', activeTheme: 'minimal', activeStyle: style, reduced: false });
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-opacity' && c.val === 0));
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-opacity-transition' && c.val.duration === 700));

  // Filter grow NEVER sets circle-opacity to 0
  calls.length = 0;
  growDotsForFilter(mockMap, { activeStyle: style, reduced: false });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(!calls.some((c) => c.prop === 'circle-opacity' && c.val === 0));
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-radius-transition' && c.val.duration === 300));
});

test('glow layers stay hidden before reveal, animate 150ms after dots, and show together on reduced motion', async () => {
  const calls = [];
  const layers = new Set([
    'status-dots',
    'glow-dots',
    'brutalist-ring-calm',
    'heatmap-calm',
    'heatmap-moderate',
    'heatmap-busy',
    'heatmap-super-packed',
  ]);
  const mockMap = {
    getLayer: (id) => layers.has(id),
    setPaintProperty: (id, prop, val) => calls.push({ id, prop, val }),
  };
  const style = {
    statusDotRadius: ['interpolate', ['linear'], ['zoom'], 9, 4, 14, 7],
    glowDotRadius: ['interpolate', ['linear'], ['zoom'], 9, 8, 14, 14],
    dotOpacity: 1,
    largeDotOpacity: 0.9,
    calmGlowOpacity: 0.5,
    moderateGlowOpacity: 0.6,
    busyGlowOpacity: 0.7,
    superPackedGlowOpacity: 0.8,
  };

  // Normal Minimal reveal: glow starts 150ms after dots, both over 700ms
  triggerDotsAnimation(mockMap, { mode: 'load', activeTheme: 'minimal', activeStyle: style, reduced: false });
  assert.ok(calls.some((c) => c.id === 'heatmap-calm' && c.prop === 'heatmap-opacity' && c.val === 0));
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(calls.some((c) => c.id === 'status-dots' && c.prop === 'circle-opacity-transition' && c.val.delay === 0 && c.val.duration === 700));
  assert.ok(calls.some((c) => c.id === 'heatmap-calm' && c.prop === 'heatmap-opacity-transition' && c.val.delay === 150 && c.val.duration === 700));
  assert.ok(calls.some((c) => c.id === 'heatmap-calm' && c.prop === 'heatmap-opacity' && c.val === 0.5));

  // Reduced motion shows dots and glow together immediately
  calls.length = 0;
  triggerDotsAnimation(mockMap, { mode: 'load', activeTheme: 'minimal', activeStyle: style, reduced: true });
  assert.ok(calls.some((c) => c.id === 'heatmap-calm' && c.prop === 'heatmap-opacity-transition' && c.val.duration === 0 && c.val.delay === 0));
  assert.ok(calls.some((c) => c.id === 'heatmap-calm' && c.prop === 'heatmap-opacity' && c.val === 0.5));
});

test('title is exactly No Crowd and Minimal landing logo matches Brutalist size without uppercase', () => {
  const html = read('index.html');
  const footer = read('src/components/LandingFooter.jsx');

  assert.match(html, /<title>No Crowd<\/title>/);
  assert.doesNotMatch(html, /District Crowd Radar/);
  assert.match(footer, /label:\s*'No Crowd'/);
  assert.match(footer, /label:\s*'NO CROWD\.'/);
  assert.match(footer, /letterSpacing:\s*'-0\.02em'/);
  assert.match(footer, /fontWeight:\s*700/);
  assert.doesNotMatch(footer, /textTransform:\s*'uppercase'/);
});
