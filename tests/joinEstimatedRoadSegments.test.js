import test from 'node:test';
import assert from 'node:assert/strict';
import { joinEstimatedRoadSegments } from '../src/utils/roadEstimate.js';

function makeSeg(coords, { roadClass = 'primary', level = 'Moderate', minZoom = 9, score = 40 } = {}) {
  return {
    type: 'Feature',
    properties: { name: 'Road', roadClass, roadLevel: roadClass, minZoom, score, level },
    geometry: { type: 'LineString', coordinates: coords },
  };
}

test('two touching segments join', () => {
  const input = {
    type: 'FeatureCollection',
    features: [
      makeSeg([[85.8000001, 20.2000001], [85.8010002, 20.2010002]]),
      makeSeg([[85.8010002, 20.2010002], [85.8020003, 20.2020003]]),
    ],
  };
  const out = joinEstimatedRoadSegments(input);
  assert.equal(out.features.length, 1);
  assert.equal(out.features[0].geometry.coordinates.length, 3);
  assert.deepEqual(out.features[0].geometry.coordinates[0], [85.8000001, 20.2000001]);
  assert.deepEqual(out.features[0].geometry.coordinates[2], [85.8020003, 20.2020003]);
  assert.equal(out.features[0].properties.level, 'Moderate');
  assert.equal(out.features[0].properties.roadClass, 'primary');
  assert.equal(out.features[0].properties.minZoom, 9);
});

test('a reversed segment joins', () => {
  const input = {
    type: 'FeatureCollection',
    features: [
      makeSeg([[85.800000, 20.200000], [85.801000, 20.201000]]),
      makeSeg([[85.802000, 20.202000], [85.801000, 20.201000]]),
    ],
  };
  const out = joinEstimatedRoadSegments(input);
  assert.equal(out.features.length, 1);
  assert.deepEqual(out.features[0].geometry.coordinates, [
    [85.800000, 20.200000],
    [85.801000, 20.201000],
    [85.802000, 20.202000],
  ]);
});

test('different traffic levels do not join', () => {
  const input = {
    type: 'FeatureCollection',
    features: [
      makeSeg([[85.800000, 20.200000], [85.801000, 20.201000]], { level: 'Calm' }),
      makeSeg([[85.801000, 20.201000], [85.802000, 20.202000]], { level: 'Busy' }),
    ],
  };
  const out = joinEstimatedRoadSegments(input);
  assert.equal(out.features.length, 2);
});

test('a gap does not join', () => {
  const input = {
    type: 'FeatureCollection',
    features: [
      makeSeg([[85.800000, 20.200000], [85.801000, 20.201000]]),
      makeSeg([[85.801002, 20.201000], [85.802000, 20.202000]]),
    ],
  };
  const out = joinEstimatedRoadSegments(input);
  assert.equal(out.features.length, 2);
});

test('a 3-way junction does not join', () => {
  const junction = [85.801000, 20.201000];
  const input = {
    type: 'FeatureCollection',
    features: [
      makeSeg([[85.800000, 20.200000], junction]),
      makeSeg([junction, [85.802000, 20.201000]]),
      makeSeg([junction, [85.801000, 20.202000]]),
    ],
  };
  const out = joinEstimatedRoadSegments(input);
  assert.equal(out.features.length, 3);
});
