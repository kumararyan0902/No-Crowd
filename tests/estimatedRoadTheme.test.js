import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  applyEstimatedRoadTheme,
  ESTIMATED_TRAFFIC_LAYER_IDS,
} from '../src/utils/roadEstimate.js';
import {
  buildEstimatedTrafficPaintProps,
  DEFAULT_TRAFFIC_BACKGROUNDS,
} from '../src/utils/trafficLayer.js';

function createFakeMap(layerIds) {
  const layers = new Set(layerIds);
  const paintCalls = [];
  const layoutCalls = [];
  return {
    getLayer: (id) => (layers.has(id) ? { id } : undefined),
    setPaintProperty: (id, prop, val) => paintCalls.push({ id, prop, val }),
    setLayoutProperty: (id, prop, val) => layoutCalls.push({ id, prop, val }),
    paintCalls,
    layoutCalls,
  };
}

test('applyEstimatedRoadTheme sets correct line-color and line-opacity across minimal -> brutalist -> minimal', () => {
  const map = createFakeMap(ESTIMATED_TRAFFIC_LAYER_IDS);
  const levels = ['Calm', 'Moderate', 'Busy', 'Super Packed'];

  for (const theme of ['minimal', 'brutalist', 'minimal']) {
    map.paintCalls.length = 0;
    map.layoutCalls.length = 0;
    const bg = DEFAULT_TRAFFIC_BACKGROUNDS[theme];
    const expected = buildEstimatedTrafficPaintProps(theme, bg);

    applyEstimatedRoadTheme(map, theme, { mapBackgroundColor: bg, visible: true });

    for (let i = 0; i < ESTIMATED_TRAFFIC_LAYER_IDS.length; i++) {
      const layerId = ESTIMATED_TRAFFIC_LAYER_IDS[i];
      const colorCall = map.paintCalls.find(
        (c) => c.id === layerId && c.prop === 'line-color'
      );
      const opacityCall = map.paintCalls.find(
        (c) => c.id === layerId && c.prop === 'line-opacity'
      );
      const visCall = map.layoutCalls.find(
        (c) => c.id === layerId && c.prop === 'visibility'
      );

      assert.ok(colorCall, `missing line-color call for ${layerId} in ${theme}`);
      assert.equal(colorCall.val, expected.bandColors[levels[i]]);
      assert.ok(opacityCall, `missing line-opacity call for ${layerId} in ${theme}`);
      assert.equal(opacityCall.val, 1);
      assert.ok(visCall, `missing visibility call for ${layerId} in ${theme}`);
      assert.equal(visCall.val, 'visible');
    }
  }
});

test('applyEstimatedRoadTheme keeps roads hidden when visible is false', () => {
  const map = createFakeMap(ESTIMATED_TRAFFIC_LAYER_IDS);
  applyEstimatedRoadTheme(map, 'minimal', { visible: false });
  assert.equal(map.layoutCalls.length, ESTIMATED_TRAFFIC_LAYER_IDS.length);
  for (const call of map.layoutCalls) {
    assert.equal(call.prop, 'visibility');
    assert.equal(call.val, 'none');
  }
});

test('CrowdMap applyMapTheme skips estimated and live traffic layer ids and enforceLayerOrder keeps estimated layers below dots', () => {
  const src = fs.readFileSync('src/components/CrowdMap.jsx', 'utf8');
  assert.ok(src.includes('skipTrafficIds'), 'applyMapTheme must define skipTrafficIds');
  assert.ok(
    src.includes('...ESTIMATED_TRAFFIC_LAYER_IDS'),
    'ESTIMATED_TRAFFIC_LAYER_IDS must be in enforceLayerOrder and skipTrafficIds'
  );
  assert.ok(
    src.includes('applyEstimatedRoadTheme(map, theme'),
    'theme switch effect must call applyEstimatedRoadTheme(map, theme)'
  );
  const estIdx = src.indexOf('...ESTIMATED_TRAFFIC_LAYER_IDS,\n      "district-border-line"');
  const estIdxCrlf = src.indexOf('...ESTIMATED_TRAFFIC_LAYER_IDS,\r\n      "district-border-line"');
  const orderPos = Math.max(estIdx, estIdxCrlf);
  const dotsPos = src.indexOf('"status-dots"', orderPos);
  assert.ok(orderPos > -1 && dotsPos > orderPos, 'estimated layers must be ordered below status-dots');
});
