import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VIRIDIS_LUT,
  getViridisLut,
  getViridisStyleForScore,
  normalizeGeoJsonPolygons,
  computeMercatorBounds,
  computeViridisField,
  generateDistrictViridisHeatmap,
} from '../src/utils/viridisHeatmap.js';

test('VIRIDIS_LUT contains 256 RGBA stops starting at calm green and ending at deep violet', () => {
  assert.ok(VIRIDIS_LUT instanceof Uint8ClampedArray);
  assert.equal(VIRIDIS_LUT.length, 256 * 4);

  // t = 0.00 -> [134, 239, 172, 108]
  assert.deepEqual(Array.from(VIRIDIS_LUT.slice(0, 4)), [134, 239, 172, 108]);

  // t = 1.00 -> [232, 121, 249, 232]
  assert.deepEqual(Array.from(VIRIDIS_LUT.slice(255 * 4, 255 * 4 + 4)), [232, 121, 249, 232]);

  // Alpha increases monotonically across the ramp
  assert.ok(VIRIDIS_LUT[3] < VIRIDIS_LUT[128 * 4 + 3]);
  assert.ok(VIRIDIS_LUT[128 * 4 + 3] < VIRIDIS_LUT[255 * 4 + 3]);
});

test('getViridisStyleForScore maps score tiers to LUT swatches and legible text colors', () => {
  const calm = getViridisStyleForScore(15);
  assert.equal(calm.dotHex, '#86EFAC');
  assert.equal(calm.hex, '#86EFAC');
  assert.equal(calm.textHex, '#76D452');
  assert.equal(calm.label, 'Almost No Crowd');
  assert.equal(calm.badgeBg, 'rgba(134, 239, 172, 0.18)');
  assert.equal(calm.badgeBorder, 'rgba(134, 239, 172, 0.45)');

  const light = getViridisStyleForScore(35);
  assert.equal(light.textHex, '#2DD4BF');
  assert.equal(light.label, 'Light Crowd');

  const moderate = getViridisStyleForScore(60);
  assert.equal(moderate.textHex, '#38BDF8');
  assert.equal(moderate.label, 'Moderate Crowd');

  const heavy = getViridisStyleForScore(78);
  assert.equal(heavy.textHex, '#818CF8');
  assert.equal(heavy.label, 'Heavy Crowd');

  const extreme = getViridisStyleForScore(95);
  assert.equal(extreme.dotHex, '#E879F9');
  assert.equal(extreme.hex, '#E879F9');
  assert.equal(extreme.textHex, '#A855F7');
  assert.equal(extreme.label, 'Extreme Crowd');
  assert.equal(extreme.badgeBg, 'rgba(232, 121, 249, 0.18)');
  assert.equal(extreme.badgeBorder, 'rgba(232, 121, 249, 0.45)');
});

test('normalizeGeoJsonPolygons unwraps Polygon, MultiPolygon, Feature, and FeatureCollection', () => {
  const ring = [
    [85.7, 19.7],
    [86.0, 19.7],
    [86.0, 20.0],
    [85.7, 20.0],
    [85.7, 19.7],
  ];

  assert.equal(normalizeGeoJsonPolygons({ type: 'Polygon', coordinates: [ring] }).length, 1);
  assert.equal(
    normalizeGeoJsonPolygons({
      type: 'MultiPolygon',
      coordinates: [[ring], [ring]],
    }).length,
    2
  );
  assert.equal(
    normalizeGeoJsonPolygons({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] } },
        { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[ring]] } },
      ],
    }).length,
    2
  );
  assert.equal(normalizeGeoJsonPolygons(null).length, 0);
});

test('computeViridisField transitions from calm green baseline to deep violet surge peak', () => {
  const square = {
    type: 'Polygon',
    coordinates: [
      [
        [85.7, 19.7],
        [86.0, 19.7],
        [86.0, 20.0],
        [85.7, 20.0],
        [85.7, 19.7],
      ],
    ],
  };

  const polys = normalizeGeoJsonPolygons(square);
  const bounds = computeMercatorBounds(polys);
  assert.ok(bounds);
  assert.ok(bounds.aspect > 0.8 && bounds.aspect < 1.2);

  // Baseline with zero hotspots -> uniform calm mint (#86EFAC)
  const calmField = computeViridisField(bounds, []);
  assert.equal(calmField.fieldW <= 320 && calmField.fieldH <= 320, true);
  assert.deepEqual(Array.from(calmField.data.slice(0, 4)), [134, 239, 172, 108]);

  // Center surge hotspot (crowd_score 95) -> magenta at center pixel, calm mint at far corner
  const surgeField = computeViridisField(bounds, [
    { latitude: 19.85, longitude: 85.85, crowd_score: 95 },
  ]);
  const centerPx = Math.floor(surgeField.fieldW / 2);
  const centerPy = Math.floor(surgeField.fieldH / 2);
  const centerIdx = (centerPy * surgeField.fieldW + centerPx) * 4;
  assert.deepEqual(Array.from(surgeField.data.slice(centerIdx, centerIdx + 4)), [
    232, 121, 249, 232,
  ]);

  // Top-left corner (~22km away from center) remains calm mint
  assert.deepEqual(Array.from(surgeField.data.slice(0, 4)), [134, 239, 172, 108]);
});

test('generateDistrictViridisHeatmap performs two-canvas clip with evenodd rule and returns quad coordinates', () => {
  const squareWithHole = {
    type: 'Feature',
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [85.0, 20.0],
          [86.0, 20.0],
          [86.0, 21.0],
          [85.0, 21.0],
          [85.0, 20.0],
        ],
        [
          [85.4, 20.4],
          [85.6, 20.4],
          [85.6, 20.6],
          [85.4, 20.6],
          [85.4, 20.4],
        ],
      ],
    },
  };

  const clipCalls = [];
  const canvases = [];
  const origDoc = globalThis.document;
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas');
      const canvas = {
        width: 0,
        height: 0,
        getContext() {
          return {
            createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
            putImageData: () => {},
            clearRect: () => {},
            beginPath: () => {},
            moveTo: () => {},
            lineTo: () => {},
            closePath: () => {},
            clip: (rule) => clipCalls.push(rule),
            drawImage: () => {},
          };
        },
        toDataURL: (mime) => `data:${mime};base64,MOCK`,
      };
      canvases.push(canvas);
      return canvas;
    },
  };

  try {
    const result = generateDistrictViridisHeatmap(squareWithHole, [
      { lat: 20.5, lng: 85.5, crowd_score: 92 },
    ]);

    assert.ok(result);
    assert.equal(result.url, 'data:image/png;base64,MOCK');
    assert.equal(result.coordinates.length, 4);
    assert.deepEqual(clipCalls, ['evenodd']);
    assert.equal(canvases.length, 2);
    assert.ok(Math.max(canvases[0].width, canvases[0].height) === 320);
    assert.ok(Math.max(canvases[1].width, canvases[1].height) === 1024);

    // Padded coordinates: 1% outside [85..86] x [20..21]
    assert.ok(result.coordinates[0][0] < 85.0 && result.coordinates[0][1] > 21.0);
    assert.ok(result.coordinates[2][0] > 86.0 && result.coordinates[2][1] < 20.0);
  } finally {
    globalThis.document = origDoc;
  }
});

test('minimal LUT contains 256 RGBA stops starting at calm green and ending at deep violet', () => {
  const lut = getViridisLut('minimal');
  assert.ok(lut instanceof Uint8ClampedArray);
  assert.equal(lut.length, 256 * 4);

  // t = 0.00 -> [118, 212, 82, 108]
  assert.deepEqual(Array.from(lut.slice(0, 4)), [118, 212, 82, 108]);

  // t = 1.00 -> [114, 18, 166, 232]
  assert.deepEqual(Array.from(lut.slice(255 * 4, 255 * 4 + 4)), [114, 18, 166, 232]);

  // Alpha increases monotonically across the ramp
  assert.ok(lut[3] < lut[128 * 4 + 3]);
  assert.ok(lut[128 * 4 + 3] < lut[255 * 4 + 3]);
});

test('minimal getViridisStyleForScore maps score tiers to LUT swatches and legible text colors', () => {
  const calm = getViridisStyleForScore(15, 'minimal');
  assert.equal(calm.dotHex, '#76D452');
  assert.equal(calm.hex, '#76D452');
  assert.equal(calm.textHex, '#76D452');
  assert.equal(calm.label, 'Almost No Crowd');
  assert.equal(calm.badgeBg, 'rgba(118, 212, 82, 0.18)');
  assert.equal(calm.badgeBorder, 'rgba(118, 212, 82, 0.45)');

  const light = getViridisStyleForScore(35, 'minimal');
  assert.equal(light.textHex, '#2DD4BF');
  assert.equal(light.label, 'Light Crowd');

  const moderate = getViridisStyleForScore(60, 'minimal');
  assert.equal(moderate.textHex, '#38BDF8');
  assert.equal(moderate.label, 'Moderate Crowd');

  const heavy = getViridisStyleForScore(78, 'minimal');
  assert.equal(heavy.textHex, '#818CF8');
  assert.equal(heavy.label, 'Heavy Crowd');

  const extreme = getViridisStyleForScore(95, 'minimal');
  assert.equal(extreme.dotHex, '#7212A6');
  assert.equal(extreme.hex, '#7212A6');
  assert.equal(extreme.textHex, '#A855F7');
  assert.equal(extreme.label, 'Extreme Crowd');
  assert.equal(extreme.badgeBg, 'rgba(114, 18, 166, 0.18)');
  assert.equal(extreme.badgeBorder, 'rgba(114, 18, 166, 0.45)');
});

test('minimal computeViridisField transitions from calm green baseline to deep violet surge peak', () => {
  const square = {
    type: 'Polygon',
    coordinates: [
      [
        [85.7, 19.7],
        [86.0, 19.7],
        [86.0, 20.0],
        [85.7, 20.0],
        [85.7, 19.7],
      ],
    ],
  };

  const polys = normalizeGeoJsonPolygons(square);
  const bounds = computeMercatorBounds(polys);
  assert.ok(bounds);
  assert.ok(bounds.aspect > 0.8 && bounds.aspect < 1.2);

  // Baseline with zero hotspots -> uniform calm green (#76D452)
  const calmField = computeViridisField(bounds, [], 'minimal');
  assert.equal(calmField.fieldW <= 320 && calmField.fieldH <= 320, true);
  assert.deepEqual(Array.from(calmField.data.slice(0, 4)), [118, 212, 82, 108]);

  // Center surge hotspot (crowd_score 95) -> deep violet at center pixel, calm green at far corner
  const surgeField = computeViridisField(bounds, [
    { latitude: 19.85, longitude: 85.85, crowd_score: 95 },
  ], 'minimal');
  const centerPx = Math.floor(surgeField.fieldW / 2);
  const centerPy = Math.floor(surgeField.fieldH / 2);
  const centerIdx = (centerPy * surgeField.fieldW + centerPx) * 4;
  assert.deepEqual(Array.from(surgeField.data.slice(centerIdx, centerIdx + 4)), [
    114, 18, 166, 232,
  ]);

  // Top-left corner (~22km away from center) remains calm green
  assert.deepEqual(Array.from(surgeField.data.slice(0, 4)), [118, 212, 82, 108]);
});
