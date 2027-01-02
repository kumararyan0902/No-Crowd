import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { applyRoadsVisibility, TRAFFIC_LAYER_IDS } from '../src/utils/trafficLayer.js';
import { ESTIMATED_TRAFFIC_LAYER_IDS } from '../src/utils/roadEstimate.js';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('applyRoadsVisibility keeps active live layers visible at opacity 0 when off and fades to 1 when on with 500ms transition', () => {
  const layout = new Map();
  const opacity = new Map();
  const transition = new Map();
  const allLayers = new Set([...TRAFFIC_LAYER_IDS, ...ESTIMATED_TRAFFIC_LAYER_IDS]);

  const mockMap = {
    getLayer: (id) => allLayers.has(id),
    setLayoutProperty: (id, prop, val) => {
      if (prop === 'visibility') layout.set(id, val);
    },
    setPaintProperty: (id, prop, val) => {
      if (prop === 'line-opacity') opacity.set(id, val);
      if (prop === 'line-opacity-transition') transition.set(id, val);
    },
  };

  // Off while live is active: layers stay visible so tiles preload, opacity is 0
  applyRoadsVisibility(mockMap, false, {
    showLive: true,
    showEstimated: false,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });

  for (const id of TRAFFIC_LAYER_IDS) {
    assert.equal(layout.get(id), 'visible', `${id} must stay visible for tile preloading`);
    assert.equal(opacity.get(id), 0, `${id} must be opacity 0 when off`);
    assert.deepEqual(transition.get(id), { duration: 500, delay: 0 });
  }
  for (const id of ESTIMATED_TRAFFIC_LAYER_IDS) {
    assert.equal(layout.get(id), 'none', `inactive ${id} must stay none`);
    assert.equal(opacity.get(id), 0);
  }

  // Toggle on: opacity fades to 1 without changing visibility (zero extra tile requests)
  applyRoadsVisibility(mockMap, true, {
    showLive: true,
    showEstimated: false,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });

  for (const id of TRAFFIC_LAYER_IDS) {
    assert.equal(layout.get(id), 'visible');
    assert.equal(opacity.get(id), 1, `${id} must fade to opacity 1 when on`);
    assert.deepEqual(transition.get(id), { duration: 500, delay: 0 });
  }
});

test('CrowdMap renders Live badge with dot only when live & roadsOn, and Estimated badge only when estimated & roadsOn', () => {
  const src = read('src/components/CrowdMap.jsx');
  assert.match(src, /\{shouldShowTraffic && roadsOn && \(/);
  assert.match(src, /data-roads-badge="live"/);
  assert.match(src, /<span>Live<\/span>/);
  assert.match(src, /\{shouldShowEstimatedTraffic && roadsOn && \(/);
  assert.match(src, /data-roads-badge="estimated"/);
  assert.match(src, /Estimated traffic/);
  assert.match(src, /map\.on\("sourcedata", handleTrafficSourceData\)/);
  assert.match(src, /map\.off\("sourcedata", handleTrafficSourceData\)/);
});

test('phone landing page stacks AccountButton above ThemeSlider with 8px gap and equal 5.5rem x 44px size', () => {
  const css = read('src/index.css');
  const accountSrc = read('src/components/AccountButton.jsx');

  assert.match(css, /\.theme-slider--home\s*\{[\s\S]*?top:\s*calc\(max\(16px, env\(safe-area-inset-top, 0px\)\) \+ 44px \+ 8px\);/);
  assert.match(css, /width:\s*5\.5rem;\s*\n\s*height:\s*44px;/);
  assert.match(accountSrc, /width:\s*isPhone \? '5\.5rem' : undefined/);
  assert.match(accountSrc, /height:\s*isPhone \? '44px'/);
});
