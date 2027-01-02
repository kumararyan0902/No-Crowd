import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRoadsVisibility,
  TRAFFIC_LAYER_IDS,
} from '../src/utils/trafficLayer.js';
import { ESTIMATED_TRAFFIC_LAYER_IDS } from '../src/utils/roadEstimate.js';

function createFakeMap(initialIds = []) {
  const layers = new Map(initialIds.map((id) => [id, { visibility: 'visible', opacity: 1 }]));
  return {
    addLayer: (id) => layers.set(id, { visibility: 'visible', opacity: 1 }),
    getLayer: (id) => (layers.has(id) ? layers.get(id) : undefined),
    setLayoutProperty: (id, prop, val) => {
      if (prop === 'visibility' && layers.has(id)) {
        layers.get(id).visibility = val;
      }
    },
    setPaintProperty: (id, prop, val) => {
      if (prop === 'line-opacity' && layers.has(id)) {
        layers.get(id).opacity = val;
      }
    },
    getVis: (id) => layers.get(id)?.visibility,
    getOpacity: (id) => layers.get(id)?.opacity,
  };
}

test('applyRoadsVisibility controls live, estimated, off, late layers, and time switch', () => {
  const map = createFakeMap([...TRAFFIC_LAYER_IDS, ...ESTIMATED_TRAFFIC_LAYER_IDS]);

  // Live off (keeps active live layers visible at opacity 0 for tile preload)
  applyRoadsVisibility(map, false, {
    showLive: true,
    showEstimated: false,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });
  for (const id of TRAFFIC_LAYER_IDS) {
    if (id === 'traffic-flow-casing') {
      assert.equal(map.getVis(id), 'none');
      assert.equal(map.getOpacity(id), 0);
    } else {
      assert.equal(map.getVis(id), 'visible');
      assert.equal(map.getOpacity(id), 0);
    }
  }
  for (const id of ESTIMATED_TRAFFIC_LAYER_IDS) {
    assert.equal(map.getVis(id), 'none');
    assert.equal(map.getOpacity(id), 0);
  }

  // Live on ("now")
  applyRoadsVisibility(map, true, {
    showLive: true,
    showEstimated: false,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });
  for (const id of TRAFFIC_LAYER_IDS) {
    if (id === 'traffic-flow-casing') {
      assert.equal(map.getVis(id), 'none');
      assert.equal(map.getOpacity(id), 0);
    } else {
      assert.equal(map.getVis(id), 'visible');
      assert.equal(map.getOpacity(id), 1);
    }
  }
  for (const id of ESTIMATED_TRAFFIC_LAYER_IDS) {
    assert.equal(map.getVis(id), 'none');
    assert.equal(map.getOpacity(id), 0);
  }

  // Switch to future hour (estimated only)
  applyRoadsVisibility(map, true, {
    showLive: false,
    showEstimated: true,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });
  for (const id of TRAFFIC_LAYER_IDS) {
    assert.equal(map.getVis(id), 'none');
    assert.equal(map.getOpacity(id), 0);
  }
  for (const id of ESTIMATED_TRAFFIC_LAYER_IDS) {
    assert.equal(map.getVis(id), 'visible');
    assert.equal(map.getOpacity(id), 1);
  }

  // Late layer added after toggle off
  const map2 = createFakeMap([]);
  map2.addLayer(TRAFFIC_LAYER_IDS[0]);
  applyRoadsVisibility(map2, false, {
    showLive: true,
    showEstimated: false,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });
  assert.equal(map2.getOpacity(TRAFFIC_LAYER_IDS[0]), 0);
});
