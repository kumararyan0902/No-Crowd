import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildProvisionalDistrict,
  findDistrictInIndex,
} from '../src/utils/districtSearch.js';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient') {
      return {
        url: 'data:text/javascript,export const supabase = null;',
        shortCircuit: true,
      };
    }
    if (specifier.startsWith('../utils/') && !specifier.endsWith('.js')) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  clearDistrictRecordCache,
  getCachedDistrictRecord,
  resolveDistrictRecordCached,
} = await import('../src/services/districtService.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const dataIndex = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/data/index.json'), 'utf8'));

function createMockSupabase(handler) {
  return {
    from(table) {
      assert.equal(table, 'districts');
      const filters = {};
      const query = {
        select() {
          return query;
        },
        ilike(col, val) {
          filters[col] = val;
          return query;
        },
        limit() {
          return handler(filters);
        },
      };
      return query;
    },
  };
}

test('findDistrictInIndex resolves unambiguous districts, aliases, and state-qualified duplicates without guessing', () => {
  assert.equal(findDistrictInIndex('Khordha', '', dataIndex)?.key, 'odisha/khordha');
  assert.equal(findDistrictInIndex('BBSR', '', dataIndex)?.key, 'odisha/khordha');
  assert.equal(findDistrictInIndex('Bangalore', '', dataIndex)?.key, 'karnataka/bengaluru-urban');
  assert.equal(findDistrictInIndex('Bilaspur', 'Chhattisgarh', dataIndex)?.key, 'chhattisgarh/bilaspur');
  assert.equal(findDistrictInIndex('Bilaspur, Himachal Pradesh', '', dataIndex)?.key, 'himachal-pradesh/bilaspur');
  // Ambiguous unqualified duplicate must return null so existing disambiguation runs
  assert.equal(findDistrictInIndex('Bilaspur', '', dataIndex), null);
  // Malformed hidden entries and foreign/unknown queries return null
  assert.equal(findDistrictInIndex('Alamkode Grama Panchayath', '', dataIndex), null);
  assert.equal(findDistrictInIndex('Munich', '', dataIndex), null);
});

test('buildProvisionalDistrict uses local-* id, centroid coords, and isProvisional flag', () => {
  const entry = findDistrictInIndex('Puri', 'Odisha', dataIndex);
  const prov = buildProvisionalDistrict(entry);
  assert.equal(prov.id, 'local-odisha--puri');
  assert.equal(prov.district_name, 'Puri');
  assert.equal(prov.state_name, 'Odisha');
  assert.equal(prov.isProvisional, true);
  assert.equal(prov.center_lat, entry.centroid[0]);
  assert.equal(prov.center_lng, entry.centroid[1]);
});

test('resolveDistrictRecordCached caches persisted DB rows, deduplicates concurrent calls, and ignores duplicate-state collisions', async () => {
  clearDistrictRecordCache();
  let calls = 0;
  let release;
  const gate = new Promise((r) => {
    release = r;
  });

  const client = createMockSupabase(async (filters) => {
    calls += 1;
    await gate;
    if (String(filters.state_name).includes('Chhattisgarh')) {
      return {
        data: [{ id: 'uuid-cg-bilaspur', district_name: 'Bilaspur', state_name: 'Chhattisgarh' }],
        error: null,
      };
    }
    return {
      data: [{ id: 'uuid-hp-bilaspur', district_name: 'Bilaspur', state_name: 'Himachal Pradesh' }],
      error: null,
    };
  });

  const p1 = resolveDistrictRecordCached('Bilaspur', 'Chhattisgarh', { client });
  const p2 = resolveDistrictRecordCached('Bilaspur', 'Chhattisgarh', { client });
  const p3 = resolveDistrictRecordCached('Bilaspur', 'Himachal Pradesh', { client });
  release();
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

  assert.equal(calls, 2, 'concurrent same-state calls share one Supabase fetch');
  assert.equal(r1.id, 'uuid-cg-bilaspur');
  assert.equal(r2.id, 'uuid-cg-bilaspur');
  assert.equal(r3.id, 'uuid-hp-bilaspur');
  assert.equal(getCachedDistrictRecord('Chhattisgarh', 'Bilaspur')?.id, 'uuid-cg-bilaspur');
  assert.equal(getCachedDistrictRecord('Himachal Pradesh', 'Bilaspur')?.id, 'uuid-hp-bilaspur');

  // Revisit hits memory cache with zero additional Supabase queries
  const r4 = await resolveDistrictRecordCached('Bilaspur', 'Chhattisgarh', { client });
  assert.equal(r4.id, 'uuid-cg-bilaspur');
  assert.equal(calls, 2);
});

test('resolveDistrictRecordCached does not cache failures or local-* fallback rows so retries work', async () => {
  clearDistrictRecordCache();
  let attempt = 0;
  const client = createMockSupabase(async () => {
    attempt += 1;
    if (attempt === 1) throw new Error('network error');
    if (attempt === 2) return { data: null, error: { code: '500' } };
    if (attempt === 3) return { data: [{ id: 'local-odisha--puri', district_name: 'Puri', state_name: 'Odisha' }], error: null };
    return { data: [{ id: 'uuid-puri', district_name: 'Puri', state_name: 'Odisha' }], error: null };
  });

  assert.equal(await resolveDistrictRecordCached('Puri', 'Odisha', { client }), null);
  assert.equal(await resolveDistrictRecordCached('Puri', 'Odisha', { client }), null);
  assert.equal(await resolveDistrictRecordCached('Puri', 'Odisha', { client }), null);
  const ok = await resolveDistrictRecordCached('Puri', 'Odisha', { client });
  assert.equal(attempt, 4);
  assert.equal(ok.id, 'uuid-puri');
  assert.equal(getCachedDistrictRecord('Odisha', 'Puri')?.id, 'uuid-puri');
});

test('App.jsx does not block static rendering on Supabase lookup, guards stale DB responses, and CrowdMap avoids camera reset on id merge', () => {
  const appSrc = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(repoRoot, 'src/components/CrowdMap.jsx'), 'utf8');

  // App renders static data before awaiting dbRecordPromise
  const viewModeIdx = appSrc.indexOf("setViewMode('district')");
  const hydrateAwaitIdx = appSrc.indexOf('await hydrateIdDependentData');
  assert.ok(viewModeIdx > 0 && hydrateAwaitIdx > viewModeIdx);
  assert.match(appSrc, /if \(loadTokenRef\.current !== loadToken \|\| !dbDistrict\) return null;/);
  assert.match(appSrc, /boundary_geojson:\s*prev\.boundary_geojson \|\| dbDistrict\.boundary_geojson/);
  assert.match(appSrc, /findDistrictInIndex\(searchText, stateOverride, idx\)/);

  // CrowdMap boundary/camera effect tracks geometry fields instead of full district object identity
  assert.match(
    mapSrc,
    /district\?\.district_name,\s*district\?\.state_name,\s*district\?\.boundary_geojson,\s*district\?\.center_lat,\s*district\?\.center_lng/
  );
  // Preserves static-first fallback test compatibility & no RLS/DB writes
  assert.doesNotMatch(appSrc, /\.(insert|update|delete|upsert)\s*\(/);
});
