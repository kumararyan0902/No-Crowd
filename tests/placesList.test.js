import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildPlacesList } from '../src/utils/placesList.js';

test('buildPlacesList returns all places for category with no limit of 3', () => {
  const spots = [
    { id: 1, place_name: 'E Park', category: 'Sights', level: 'Calm' },
    { id: 2, place_name: 'A Fort', category: 'Sights', level: 'Busy' },
    { id: 3, place_name: 'C Lake', category: 'Sights', level: 'Moderate' },
    { id: 4, place_name: 'D Temple', category: 'Sights', level: 'Super Packed' },
    { id: 5, place_name: 'B Museum', category: 'Sights', level: 'Busy' },
    { id: 6, place_name: 'Market 1', category: 'Markets', level: 'Busy' },
  ];
  const sights = buildPlacesList(spots, 'Sights');
  assert.equal(sights.length, 5);
  assert.deepEqual(
    sights.map((s) => s.place_name),
    ['D Temple', 'A Fort', 'B Museum', 'C Lake', 'E Park']
  );

  const all = buildPlacesList(spots, 'All');
  assert.equal(all.length, 6);
});

test('PlacesPanel starts closed, uses Show places aria-label, resets on districtKey, and selects rows', () => {
  const src = fs.readFileSync('src/components/PlacesPanel.jsx', 'utf8');
  assert.ok(src.includes('useState(false)'), 'PlacesPanel must start closed');
  assert.ok(src.includes('aria-label="Show places"'), 'button must have aria-label="Show places"');
  assert.ok(src.includes('aria-expanded={isOpen}'), 'button must set aria-expanded');
  assert.ok(src.includes('[districtKey]'), 'must close when districtKey changes');
  assert.ok(src.includes("e.key === 'Escape'"), 'Escape must close the list');
  assert.ok(src.includes('Expected, not a live count'), 'must keep footnote');
  assert.ok(src.includes('No places here yet'), 'must show empty text');
  assert.ok(src.includes('onSelectPlace?.(spot)'), 'row click must call onSelectPlace');
});
