import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildRecentSubtitle,
  loadRecentSearches,
  MAX_RECENT_SEARCHES,
  RECENT_SEARCHES_STORAGE_KEY,
  recentEntryToSearchItem,
  removeRecentSearch,
  saveRecentSearch,
} from '../src/utils/recentSearches.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    removeItem(k) {
      map.delete(k);
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

function makeThrowingStorage() {
  return {
    getItem() {
      throw new Error('SecurityError: storage blocked');
    },
    setItem() {
      throw new Error('SecurityError: storage blocked');
    },
    removeItem() {
      throw new Error('SecurityError: storage blocked');
    },
  };
}

test('stores at most 5 newest entries and moves repeated items to top without duplicates', () => {
  const store = makeMemoryStorage();
  const entries = [
    { type: 'district', label: 'Puri', districtKey: 'odisha/puri', district: 'Puri', state: 'Odisha' },
    { type: 'district', label: 'Khordha', districtKey: 'odisha/khordha', district: 'Khordha', state: 'Odisha' },
    { type: 'city', label: 'Durgapur', districtKey: 'west-bengal/paschim-bardhaman', district: 'Paschim Bardhaman', state: 'West Bengal', lat: 23.5204, lng: 87.3119 },
    { type: 'city', label: 'Asansol', districtKey: 'west-bengal/paschim-bardhaman', district: 'Paschim Bardhaman', state: 'West Bengal', lat: 23.6739, lng: 86.9524 },
    { type: 'district', label: 'Pune', districtKey: 'maharashtra/pune', district: 'Pune', state: 'Maharashtra' },
    { type: 'place', label: 'Jagannath Temple', districtKey: 'odisha/puri', district: 'Puri', state: 'Odisha', lat: 19.8049, lng: 85.8179, placeKey: '19.80490,85.81790' },
  ];

  let list = [];
  for (const e of entries) {
    list = saveRecentSearch(e, list, store);
  }
  assert.equal(list.length, MAX_RECENT_SEARCHES);
  assert.deepEqual(
    list.map((i) => i.label),
    ['Jagannath Temple', 'Pune', 'Asansol', 'Durgapur', 'Khordha']
  );

  // Repeat Durgapur -> moves to top with no duplicate
  list = saveRecentSearch(entries[2], list, store);
  assert.equal(list.length, MAX_RECENT_SEARCHES);
  assert.deepEqual(
    list.map((i) => i.label),
    ['Durgapur', 'Jagannath Temple', 'Pune', 'Asansol', 'Khordha']
  );

  // Reload persists exact list
  const reloaded = loadRecentSearches(store);
  assert.deepEqual(
    reloaded.map((i) => i.label),
    ['Durgapur', 'Jagannath Temple', 'Pune', 'Asansol', 'Khordha']
  );
});

test('keeps districts with identical names in different states separate', () => {
  const store = makeMemoryStorage();
  saveRecentSearch(
    { type: 'district', label: 'Bilaspur', districtKey: 'chhattisgarh/bilaspur', district: 'Bilaspur', state: 'Chhattisgarh' },
    [],
    store
  );
  const list = saveRecentSearch(
    { type: 'district', label: 'Bilaspur', districtKey: 'himachal-pradesh/bilaspur', district: 'Bilaspur', state: 'Himachal Pradesh' },
    [],
    store
  );
  assert.equal(list.length, 2);
  assert.equal(list[0].districtKey, 'himachal-pradesh/bilaspur');
  assert.equal(list[1].districtKey, 'chhattisgarh/bilaspur');
  assert.equal(buildRecentSubtitle(list[0]), 'District · Himachal Pradesh');
  assert.equal(buildRecentSubtitle(list[1]), 'District · Chhattisgarh');
});

test('saves City and District separately so City zooms to city and District fits outline', () => {
  const store = makeMemoryStorage();
  saveRecentSearch(
    { type: 'district', label: 'Puri', districtKey: 'odisha/puri', district: 'Puri', state: 'Odisha' },
    [],
    store
  );
  const list = saveRecentSearch(
    { type: 'city', label: 'Puri', districtKey: 'odisha/puri', district: 'Puri', state: 'Odisha', lat: 19.8135, lng: 85.8312 },
    [],
    store
  );
  assert.equal(list.length, 2);
  const cityItem = recentEntryToSearchItem(list[0]);
  const distItem = recentEntryToSearchItem(list[1]);
  assert.equal(cityItem.kind, 'city');
  assert.equal(cityItem.lat, 19.8135);
  assert.equal(distItem.kind, 'district');
  assert.equal(distItem.lat, null);
});

test('rejects metro entries, old single-slug entries, damaged JSON, and missing coords', () => {
  const mixed = [
    { type: 'metro', label: 'Mumbai', districtKey: 'maharashtra/mumbai-suburban' },
    { type: 'district', label: 'Old Puri', districtSlug: 'puri' }, // no state/district key
    { type: 'city', label: 'NoCoords', districtKey: 'odisha/puri', state: 'Odisha' },
    { type: 'place', label: 'BadLat', districtKey: 'odisha/puri', lat: 'oops', lng: 85.8 },
    null,
    'garbage',
    { type: 'district', label: 'Puri', districtKey: 'odisha/puri', district: 'Puri', state: 'Odisha' },
  ];
  const store = makeMemoryStorage({
    [RECENT_SEARCHES_STORAGE_KEY]: JSON.stringify(mixed),
  });
  const loaded = loadRecentSearches(store);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].label, 'Puri');
  assert.equal(recentEntryToSearchItem({ type: 'metro', label: 'Delhi', districtKey: 'delhi/central' }), null);

  const damaged = makeMemoryStorage({ [RECENT_SEARCHES_STORAGE_KEY]: '{not-valid-json' });
  assert.deepEqual(loadRecentSearches(damaged), []);
});

test('remove deletes only matching row and clears storage key when empty', () => {
  const store = makeMemoryStorage();
  saveRecentSearch(
    { type: 'district', label: 'Puri', districtKey: 'odisha/puri', district: 'Puri', state: 'Odisha' },
    [],
    store
  );
  const list = saveRecentSearch(
    { type: 'district', label: 'Khordha', districtKey: 'odisha/khordha', district: 'Khordha', state: 'Odisha' },
    [],
    store
  );
  const afterOne = removeRecentSearch(list[0], list, store);
  assert.deepEqual(afterOne.map((i) => i.label), ['Puri']);
  const afterAll = removeRecentSearch(afterOne[0], afterOne, store);
  assert.deepEqual(afterAll, []);
  assert.equal(store.getItem(RECENT_SEARCHES_STORAGE_KEY), null);
});

test('blocked localStorage never throws and keeps in-memory fallback working', () => {
  const blocked = makeThrowingStorage();
  assert.deepEqual(loadRecentSearches(blocked), []);
  const afterSave = saveRecentSearch(
    { type: 'district', label: 'Puri', districtKey: 'odisha/puri', district: 'Puri', state: 'Odisha' },
    [],
    blocked
  );
  assert.equal(afterSave.length, 1);
  const afterRemove = removeRecentSearch(afterSave[0], afterSave, blocked);
  assert.equal(afterRemove.length, 0);
});

test('RecentSearchesList meets accessible remove label, 44px target, and non-moving landing layout', () => {
  const listSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/RecentSearchesList.jsx'),
    'utf8'
  );
  assert.match(listSrc, /aria-label=\{`Remove \$\{item\.label\}`\}/);
  assert.match(listSrc, /min-w-\[44px\] min-h-\[44px\]/);
  assert.match(listSrc, /role="listitem"/);
  assert.match(listSrc, />Recent</);

  const cmdSrc = fs.readFileSync(
    path.join(rootDir, 'src/components/CommandPill.jsx'),
    'utf8'
  );
  assert.match(cmdSrc, /RecentSearchesList/);
  assert.match(cmdSrc, /top:\s*'calc\(100%\s*\+\s*0\.75rem\)'/);
});
