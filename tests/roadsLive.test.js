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
    if (id === 'traffic-flow-casing') {
      assert.equal(layout.get(id), 'none', 'casing border layer must stay hidden');
      assert.equal(opacity.get(id), 0, 'casing border layer must stay opacity 0');
    } else {
      assert.equal(layout.get(id), 'visible', `${id} must stay visible for tile preloading`);
      assert.equal(opacity.get(id), 0, `${id} must be opacity 0 when off`);
    }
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
    if (id === 'traffic-flow-casing') {
      assert.equal(layout.get(id), 'none');
      assert.equal(opacity.get(id), 0);
    } else {
      assert.equal(layout.get(id), 'visible');
      assert.equal(opacity.get(id), 1, `${id} must fade to opacity 1 when on`);
    }
    assert.deepEqual(transition.get(id), { duration: 500, delay: 0 });
  }
});

test('Live badge replaces Estimated traffic label everywhere, glows only at now, and hides when roads are off', () => {
  const mapSrc = read('src/components/CrowdMap.jsx');
  const legendSrc = read('src/components/CrowdLegend.jsx');
  const appSrc = read('src/App.jsx');

  // No "Estimated traffic" label text in CrowdMap or CrowdLegend
  assert.doesNotMatch(mapSrc, />[\s\n]*Estimated traffic[\s\n]*</);
  assert.doesNotMatch(legendSrc, />[\s\n]*Estimated traffic[\s\n]*</);
  assert.doesNotMatch(mapSrc, /data-roads-badge="estimated"/);

  // Only shown when roadsOn is true
  assert.match(mapSrc, /\{roadsOn && \(shouldShowTraffic \|\| shouldShowEstimatedTraffic\) && \(/);
  assert.match(legendSrc, /\{!isMobile && roadsOn && \(/);
  assert.match(appSrc, /<CrowdLegend\s*\n\s*roadsOn=\{roadsOn\}\s*\n\s*isLiveTime=\{isCurrentKolkataDateAndHour\(selectedDate, selectedTime\)\}/);

  // Green glowing dot only when isLive, grey non-glowing dot otherwise; clickable Back to now
  assert.match(legendSrc, /title="Back to now"/);
  assert.match(legendSrc, /data-dot-state=\{isLive \? 'green-glow' : 'grey'\}/);
  assert.match(legendSrc, /const dotGlow = isLive[\s\S]*?: 'none';/);
  assert.match(legendSrc, /borderRadius:\s*isBrutalist \? 0 : '9999px'/);
  assert.match(legendSrc, /isBrutalist \? 'nc-lift' : ''/);
  assert.match(legendSrc, /<span>Live<\/span>/);

  // Desktop bottom row places badge 12px after legend, vertically centered
  assert.match(legendSrc, /gap:\s*'12px'/);
  assert.match(legendSrc, /minHeight:\s*'2\.5rem'/);

  // Phone badge keeps bottom-16 right-3 position and stays hidden on desktop
  assert.match(mapSrc, /fixed bottom-16 right-3 z-20 lg:hidden/);

  // Live source readiness listener still wired
  assert.match(mapSrc, /map\.on\("sourcedata", handleTrafficSourceData\)/);
  assert.match(mapSrc, /map\.off\("sourcedata", handleTrafficSourceData\)/);
});

test('phone landing page keeps stacked position with 8px gap without forcing equal button/toggle widths', () => {
  const css = read('src/index.css');
  const accountSrc = read('src/components/AccountButton.jsx');

  assert.match(css, /\.theme-slider--home\s*\{[\s\S]*?top:\s*calc\(max\(16px, env\(safe-area-inset-top, 0px\)\) \+ 44px \+ 8px\);/);
  assert.match(css, /\.theme-slider--home\s*\{[\s\S]*?right:\s*max\(16px, env\(safe-area-inset-right, 0px\)\);/);
  assert.doesNotMatch(css, /width:\s*5\.5rem;/);
  assert.doesNotMatch(accountSrc, /width:\s*isPhone \? '5\.5rem'/);
});
