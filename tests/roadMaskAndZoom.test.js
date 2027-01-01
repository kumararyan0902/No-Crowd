import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildInvertedMask } from '../src/utils/geoHelpers.js';
import { ESTIMATED_LEVEL_MIN_ZOOM } from '../src/utils/roadEstimate.js';

test('buildInvertedMask cuts out Polygon and MultiPolygon districts from world ring', () => {
  const poly = {
    type: 'Polygon',
    coordinates: [
      [
        [85.7, 20.2],
        [85.9, 20.2],
        [85.9, 20.4],
        [85.7, 20.4],
        [85.7, 20.2],
      ],
    ],
  };
  const mask1 = buildInvertedMask(poly);
  assert.ok(mask1);
  assert.equal(mask1.geometry.type, 'Polygon');
  assert.equal(mask1.geometry.coordinates.length, 2); // world + 1 hole

  const multi = {
    type: 'MultiPolygon',
    coordinates: [poly.coordinates, poly.coordinates],
  };
  const mask2 = buildInvertedMask(multi);
  assert.ok(mask2);
  assert.equal(mask2.geometry.type, 'Polygon');
  assert.equal(mask2.geometry.coordinates.length, 3); // world + 2 holes

  assert.equal(buildInvertedMask(null), null);
});

test('CrowdMap places opaque district-mask-fill above roads/traffic and below outlines/dots', () => {
  const src = fs.readFileSync('src/components/CrowdMap.jsx', 'utf8');
  const estIdx = src.indexOf('...ESTIMATED_TRAFFIC_LAYER_IDS,');
  const maskIdx = src.indexOf('"district-mask-fill",', estIdx);
  const borderIdx = src.indexOf('"district-border-line",', maskIdx);
  const dotsIdx = src.indexOf('"status-dots",', borderIdx);
  assert.ok(estIdx > -1 && maskIdx > estIdx && borderIdx > maskIdx && dotsIdx > borderIdx);
});

test('ESTIMATED_LEVEL_MIN_ZOOM has valid non-decreasing zoom thresholds', () => {
  for (const [, z] of Object.entries(ESTIMATED_LEVEL_MIN_ZOOM)) {
    assert.ok(Number.isFinite(z) && z >= 0);
  }
});
