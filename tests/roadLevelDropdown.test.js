import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildRoadFilter,
  buildRoadLevelFilter,
  getAllowedRoadClasses,
  isRoadVisibleAtLevel,
} from '../src/utils/roadLevelFilter.js';

test('road levels are cumulative and off hides all classes', () => {
  assert.deepEqual(getAllowedRoadClasses('off'), []);
  assert.equal(getAllowedRoadClasses('all'), null);

  assert.equal(isRoadVisibleAtLevel('motorway', 'off'), false);
  assert.equal(isRoadVisibleAtLevel('primary', 'primary'), true);
  assert.equal(isRoadVisibleAtLevel('motorway_link', 'primary'), true);
  assert.equal(isRoadVisibleAtLevel('trunk_link', 'primary'), true);
  assert.equal(isRoadVisibleAtLevel('secondary', 'primary'), false);

  assert.equal(isRoadVisibleAtLevel('secondary', 'secondary'), true);
  assert.equal(isRoadVisibleAtLevel('tertiary', 'secondary'), false);

  assert.equal(isRoadVisibleAtLevel('tertiary', 'tertiary'), true);
  assert.equal(isRoadVisibleAtLevel('residential', 'tertiary'), false);

  assert.equal(isRoadVisibleAtLevel('residential', 'all'), true);
  assert.equal(buildRoadLevelFilter('all'), null);
  assert.ok(Array.isArray(buildRoadLevelFilter('primary')));
});

test('desktop Roads dropdown sits between Showing and Suggest with one-time hint', () => {
  const chips = fs.readFileSync('src/components/CategoryChips.jsx', 'utf8');
  const showIdx = chips.indexOf('data-category-dropdown="true"');
  const roadsIdx = chips.indexOf('data-roads-dropdown="true"');
  const suggestIdx = chips.indexOf('data-district-suggest-btn="true"');
  assert.ok(showIdx > -1 && roadsIdx > showIdx && suggestIdx > roadsIdx);
  assert.ok(chips.includes('Roads: {activeRoadLabel}'));
  assert.ok(chips.includes('Turn on roads to see traffic'));
  assert.ok(chips.includes('roadHintDismissedForSession'));
});

test('CrowdMap decouples desktop roads from activeChip using roadLevel', () => {
  const map = fs.readFileSync('src/components/CrowdMap.jsx', 'utf8');
  assert.ok(map.includes('roadLevel = "off"'));
  assert.ok(map.includes('roadsChipOverride'));
  assert.ok(map.includes('buildRoadFilter(baseFilter, roadLevelRef.current)'));
});

test('buildRoadFilter combines base filter and real Khordha road classes with AND', () => {
  const base = ['all', ['==', ['get', 'level'], 'Calm'], ['>=', ['zoom'], ['get', 'minZoom']]];
  assert.deepEqual(buildRoadFilter(base, 'all'), base);
  const prim = buildRoadFilter(base, 'primary');
  assert.equal(prim[0], 'all');
  assert.deepEqual(prim[1], base);
  assert.ok(isRoadVisibleAtLevel('trunk', 'primary'));
  assert.ok(isRoadVisibleAtLevel('trunk_link', 'primary'));
  assert.ok(isRoadVisibleAtLevel('primary_link', 'primary'));
  assert.ok(!isRoadVisibleAtLevel('secondary_link', 'primary'));
  assert.ok(isRoadVisibleAtLevel('secondary_link', 'secondary'));
  assert.ok(!isRoadVisibleAtLevel('tertiary_link', 'secondary'));
  assert.ok(isRoadVisibleAtLevel('tertiary_link', 'tertiary'));
});
