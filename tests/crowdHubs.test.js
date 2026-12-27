import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getChipGroup, isCrowdHub, prepareDistrictPlaces } from '../src/utils/timeProfiles.js';
import { getPlaceKey } from '../src/utils/crowdReport.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const BASELINE_COMMIT = 'b505339';

const EXPECTED_NEW_HUBS = {
  khordha: [
    'KIIT Square',
    'Raj Bhavan Square',
    'Convent Square',
    'Housing Board Square',
    '120 Battalion Square',
    'Ravi Talkies Square',
    'Nandankanan Square',
    'Bank Chowk Square',
  ],
  cuttack: ['Pancha Mukhi Chhaka', 'Club Chhaka'],
  puri: [],
};

function readJson(relPath) {
  return JSON.parse(fs.readFileSync(path.join(repoRoot, relPath), 'utf8'));
}

function readGitJson(commit, relPath) {
  try {
    const out = execFileSync('git', ['show', `${commit}:${relPath}`], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return JSON.parse(out);
  } catch {
    return null;
  }
}

function stripAllowedAddedFields(place) {
  const copy = { ...place };
  delete copy.opening_hours;
  return copy;
}

test('all existing places and popularity entries in Khordha, Cuttack, and Puri are preserved unchanged (allowing only opening_hours)', () => {
  for (const slug of ['khordha', 'cuttack', 'puri']) {
    const placesRel = `public/data/odisha/${slug}-places.json`;
    const popRel = `public/data/popularity/odisha/${slug}.json`;

    const beforePlaces = readGitJson(BASELINE_COMMIT, placesRel);
    const beforePop = readGitJson(BASELINE_COMMIT, popRel);
    assert.ok(Array.isArray(beforePlaces), `Missing git baseline for ${placesRel}`);
    assert.ok(Array.isArray(beforePop), `Missing git baseline for ${popRel}`);

    const afterPlaces = readJson(placesRel);
    const afterPop = readJson(popRel);

    // Every single pre-existing place entry must remain intact with exact coordinates, name, name_en, and type.
    // Only the optional `opening_hours` string field may be added (Phase 4).
    const afterPlaceSignatures = new Set(
      afterPlaces.map((p) => JSON.stringify(stripAllowedAddedFields(p)))
    );
    for (const oldPlace of beforePlaces) {
      assert.ok(
        afterPlaceSignatures.has(JSON.stringify(oldPlace)),
        `Existing place altered or removed in ${slug}: ${JSON.stringify(oldPlace)}`
      );
    }

    // Validate only `opening_hours` was added (no unexpected extra keys on any place).
    for (const p of afterPlaces) {
      const keys = Object.keys(p).sort();
      const allowed = keys.filter(
        (k) => !['lat', 'lng', 'name', 'name_en', 'type', 'opening_hours'].includes(k)
      );
      assert.deepEqual(allowed, [], `Unexpected field(s) in ${slug}: ${allowed.join(',')}`);
      if ('opening_hours' in p) {
        assert.equal(typeof p.opening_hours, 'string');
        assert.ok(p.opening_hours.trim().length > 0);
      }
    }

    // Every single pre-existing popularity entry must remain intact verbatim.
    const afterPopSignatures = new Set(afterPop.map((p) => JSON.stringify(p)));
    for (const oldPop of beforePop) {
      assert.ok(
        afterPopSignatures.has(JSON.stringify(oldPop)),
        `Existing popularity entry altered or removed in ${slug}: ${JSON.stringify(oldPop)}`
      );
    }

    // Exact expected additions (at most 15 per district; 0 for Puri).
    const addedCount = afterPlaces.length - beforePlaces.length;
    assert.equal(addedCount, EXPECTED_NEW_HUBS[slug].length, `Unexpected add count in ${slug}`);
    assert.ok(addedCount <= 15);
    assert.equal(afterPop.length - beforePop.length, EXPECTED_NEW_HUBS[slug].length);

    if (slug === 'puri') {
      assert.deepEqual(afterPlaces.map(stripAllowedAddedFields), beforePlaces);
      assert.deepEqual(afterPop, beforePop);
    }
  }
});

test('added hubs are registered in overrides.json, categorized under Travel, recognized as crowd hubs, and produce zero ambiguous matches', () => {
  const overrides = readJson('scripts/overrides.json');

  for (const slug of ['khordha', 'cuttack', 'puri']) {
    const places = readJson(`public/data/odisha/${slug}-places.json`);
    const pop = readJson(`public/data/popularity/odisha/${slug}.json`);
    const prepared = prepareDistrictPlaces(places, pop);

    assert.equal(
      prepared.ambiguousMatches.length,
      0,
      `Ambiguous matches in ${slug}: ${JSON.stringify(prepared.ambiguousMatches)}`
    );

    const overrideAdds = overrides[`odisha/${slug}`]?.add || [];
    const seenNewKeys = new Set();

    for (const name of EXPECTED_NEW_HUBS[slug]) {
      const ovEntry = overrideAdds.find((a) => a.name === name);
      assert.ok(ovEntry, `Missing override entry for ${name} in odisha/${slug}`);
      assert.ok(/^(node|way|relation)\/\d+$/.test(ovEntry.osm || ''), `Missing OSM ID for ${name}`);
      assert.equal(ovEntry.type, 'highway');
      assert.ok(Number.isFinite(ovEntry.lat) && Number.isFinite(ovEntry.lng));

      const rawPlace = places.find((p) => p.name === name && p.type === 'highway');
      assert.ok(rawPlace, `Missing place entry for ${name}`);
      assert.equal(rawPlace.lat, ovEntry.lat);
      assert.equal(rawPlace.lng, ovEntry.lng);

      const popEntry = pop.find((p) => p.name === name && p.type === 'highway');
      assert.ok(popEntry, `Missing popularity entry for ${name}`);
      assert.equal(popEntry.lat, ovEntry.lat);
      assert.equal(popEntry.lng, ovEntry.lng);
      assert.ok([2, 3].includes(popEntry.popularity));

      const prepSpot = prepared.places.find((p) => p.place_name === name);
      assert.ok(prepSpot, `Prepared spot missing for ${name}`);
      assert.equal(getChipGroup(prepSpot.category), 'Travel');
      assert.equal(isCrowdHub(prepSpot), true);

      const key = getPlaceKey(prepSpot);
      assert.ok(key && !seenNewKeys.has(key), `Duplicate or missing place_key for ${name}`);
      seenNewKeys.add(key);
    }
  }
});
