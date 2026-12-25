import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DISTRICT_ALIASES, HIDDEN_DISTRICT_KEYS } from '../src/data/districtAliases.js';
import {
  buildDistrictCatalog,
  getMultiStateExactMatches,
  resolveSingleTargetAlias,
  searchDistricts,
} from '../src/utils/districtSearch.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INDEX_PATH = path.resolve(__dirname, '../public/data/index.json');
const dataIndex = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
const catalog = buildDistrictCatalog(dataIndex);

test('every district alias points to a real, non-hidden entry in public/data/index.json', () => {
  const aliasEntries = Object.entries(DISTRICT_ALIASES);
  assert.ok(aliasEntries.length >= 8);

  for (const [alias, targetKeys] of aliasEntries) {
    assert.ok(Array.isArray(targetKeys) && targetKeys.length > 0, `alias "${alias}" has targets`);
    for (const key of targetKeys) {
      assert.equal(HIDDEN_DISTRICT_KEYS.has(key), false, `alias "${alias}" must not point to hidden "${key}"`);
      const entry = dataIndex.districts[key];
      assert.ok(entry, `alias "${alias}" points to missing key "${key}"`);
      assert.ok(entry.district && entry.state, `entry "${key}" has district and state`);
      assert.ok(
        catalog.some((c) => c.key === key),
        `alias "${alias}" target "${key}" must be present in catalog`
      );
    }
  }
});

test('hidden malformed entries are excluded from district catalog and search results', () => {
  assert.equal(
    catalog.some((c) => /alamkode grama panchayath/i.test(c.district)),
    false
  );
  assert.equal(
    catalog.some((c) => /security men path way/i.test(c.district)),
    false
  );
  assert.deepEqual(searchDistricts('Alamkode', catalog), []);
  assert.deepEqual(searchDistricts('Security Men Path Way', catalog), []);
});

test('aliases return expected canonical districts and single-target resolution', () => {
  assert.equal(searchDistricts('Bhubaneswar', catalog)[0].key, 'odisha/khordha');
  assert.equal(searchDistricts('BBSR', catalog)[0].key, 'odisha/khordha');
  assert.equal(searchDistricts('Bangalore', catalog)[0].key, 'karnataka/bengaluru-urban');
  assert.equal(searchDistricts('Panjim', catalog)[0].key, 'goa/north-goa');
  assert.equal(searchDistricts('Guwahati', catalog)[0].key, 'assam/kamrup-metropolitan');
  assert.equal(searchDistricts('Sonepur', catalog)[0].key, 'odisha/subarnapur');
  assert.equal(searchDistricts('Deogarh', catalog)[0].key, 'odisha/debagarh');

  const bombayKeys = searchDistricts('Bombay', catalog).map((c) => c.key);
  assert.deepEqual(bombayKeys, ['maharashtra/mumbai-city', 'maharashtra/mumbai-suburban']);

  assert.equal(resolveSingleTargetAlias('BBSR', dataIndex)?.key, 'odisha/khordha');
  assert.equal(resolveSingleTargetAlias('Bombay', dataIndex), null);
  assert.equal(resolveSingleTargetAlias('Sonepur, Bihar', dataIndex), null);
  assert.equal(resolveSingleTargetAlias('Deogarh, Jharkhand', dataIndex), null);
  assert.equal(resolveSingleTargetAlias('UnknownCity', dataIndex), null);
});

test('district ranking prioritizes exact, then prefix, then contains, with Odisha first on ties', () => {
  const puriMatches = searchDistricts('Puri', catalog);
  assert.equal(puriMatches[0].key, 'odisha/puri');
  assert.equal(puriMatches[0].district, 'Puri');
  assert.equal(puriMatches[0].state, 'Odisha');

  // Verify prefix matches come before contains matches, and Odisha leads prefix ties
  const kaMatches = searchDistricts('ka', catalog, { limit: 20 });
  assert.equal(kaMatches[0].stateSlug, 'odisha');
  assert.ok(kaMatches[0].normDistrict.startsWith('ka'));
  const firstContainsIdx = kaMatches.findIndex((m) => !m.normDistrict.startsWith('ka'));
  if (firstContainsIdx !== -1) {
    assert.ok(kaMatches.slice(firstContainsIdx).every((m) => !m.normDistrict.startsWith('ka')));
  }

  // Exact tie test with Odisha vs another state
  const tieCatalog = buildDistrictCatalog({
    districts: {
      'bihar/demo': { state: 'Bihar', district: 'Demo', stateSlug: 'bihar', districtSlug: 'demo' },
      'odisha/demo': { state: 'Odisha', district: 'Demo', stateSlug: 'odisha', districtSlug: 'demo' },
      'assam/ademo': { state: 'Assam', district: 'Ademo', stateSlug: 'assam', districtSlug: 'ademo' },
      'odisha/demo-north': { state: 'Odisha', district: 'Demo North', stateSlug: 'odisha', districtSlug: 'demo-north' },
    },
  });
  assert.deepEqual(
    searchDistricts('demo', tieCatalog).map((e) => e.key),
    ['odisha/demo', 'bihar/demo', 'odisha/demo-north', 'assam/ademo']
  );
});

test('same-name districts across states are all shown and flagged as ambiguous until state is specified', () => {
  for (const dup of ['Bilaspur', 'Balrampur', 'Hamirpur', 'Pratapgarh']) {
    const conflicts = getMultiStateExactMatches(dup, catalog);
    assert.ok(conflicts.length >= 2, `${dup} should match multiple states`);
    const states = new Set(conflicts.map((c) => c.state));
    assert.ok(states.size >= 2, `${dup} should span 2+ states`);
    assert.deepEqual(getMultiStateExactMatches(`${dup}, ${conflicts[0].state}`, catalog), []);
  }

  const bilaspurResults = searchDistricts('Bilaspur', catalog);
  assert.deepEqual(
    bilaspurResults.map((r) => `${r.district}, ${r.state}`),
    ['Bilaspur, Chhattisgarh', 'Bilaspur, Himachal Pradesh']
  );
  assert.deepEqual(
    searchDistricts('Bilaspur, Himachal', catalog).map((r) => r.key),
    ['himachal-pradesh/bilaspur']
  );

  // Places not in index.json return empty suggestions without throwing
  assert.deepEqual(searchDistricts('Atlantis', catalog), []);
  assert.deepEqual(getMultiStateExactMatches('Atlantis', catalog), []);
});
