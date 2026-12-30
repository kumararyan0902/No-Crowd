import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const sharedDir = path.resolve(__dirname, '../supabase/functions/_shared');

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts') && url.startsWith(pathToFileURL(sharedDir).href)) {
      const source = fs.readFileSync(fileURLToPath(url), 'utf8');
      return {
        format: 'module',
        source: stripTypeScriptTypes(source, { mode: 'strip' }),
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const guard = await import(pathToFileURL(path.join(sharedDir, 'guard.ts')).href);
const quota = await import(pathToFileURL(path.join(sharedDir, 'quota.ts')).href);
const holidaysLogic = await import(pathToFileURL(path.join(sharedDir, 'holidaysLogic.ts')).href);

const indexJson = JSON.parse(
  fs.readFileSync(path.resolve(__dirname, '../public/data/index.json'), 'utf8')
);

test('CANONICAL_INDIA_STATES matches the exact 36 states/UTs in public/data/index.json', () => {
  const indexStates = [...new Set(Object.values(indexJson.districts).map((d) => d.state))].sort();
  const allowlist = [...holidaysLogic.CANONICAL_INDIA_STATES].sort();
  assert.equal(allowlist.length, 36);
  assert.deepEqual(allowlist, indexStates);
});

test('normalizeIndianState accepts aliases and rejects non-Indian states like Rhineland-Palatinate', () => {
  assert.equal(holidaysLogic.normalizeIndianState('Odisha'), 'Odisha');
  assert.equal(holidaysLogic.normalizeIndianState('  orissa  '), 'Odisha');
  assert.equal(holidaysLogic.normalizeIndianState('NCT of Delhi'), 'Delhi');
  assert.equal(holidaysLogic.normalizeIndianState('Delhi'), 'Delhi');
  assert.equal(
    holidaysLogic.normalizeIndianState('Union Territory of Puducherry'),
    'Puducherry'
  );
  assert.equal(
    holidaysLogic.normalizeIndianState('Jammu & Kashmir'),
    'Jammu and Kashmir'
  );
  assert.equal(holidaysLogic.normalizeIndianState('Rhineland-Palatinate'), null);
  assert.equal(holidaysLogic.normalizeIndianState('Narnia'), null);
  assert.equal(holidaysLogic.normalizeIndianState(''), null);
  assert.equal(holidaysLogic.normalizeIndianState(123), null);
  assert.equal(holidaysLogic.normalizeIndianState('a'.repeat(81)), null);
});

test('validateHolidayYear allows only integer 2026..2028', () => {
  assert.equal(holidaysLogic.validateHolidayYear(2026), 2026);
  assert.equal(holidaysLogic.validateHolidayYear(2027), 2027);
  assert.equal(holidaysLogic.validateHolidayYear(2028), 2028);
  assert.equal(holidaysLogic.validateHolidayYear(2025), null);
  assert.equal(holidaysLogic.validateHolidayYear(2029), null);
  assert.equal(holidaysLogic.validateHolidayYear(2026.5), null);
  assert.equal(holidaysLogic.validateHolidayYear('2026'), null);
  assert.equal(holidaysLogic.validateHolidayYear(null), null);
});

test('buildGeminiPrompt and sanitizeGeminiHolidayItems include sight, clamp boost, and filter junk', () => {
  const prompt = holidaysLogic.buildGeminiPrompt(
    [{ date: { iso: '2026-10-20' }, name: 'Autumn Festival', type: ['Festival'] }],
    'Odisha',
    2026
  );
  assert.match(prompt, /"sight"/);

  const sanitized = holidaysLogic.sanitizeGeminiHolidayItems(
    [
      {
        holiday_date: '2026-10-20',
        holiday_name: 'Autumn Festival',
        affected_districts: ['Puri', ''],
        affected_categories: ['sight', 'bogus', 'temple', 'TEMPLE'],
        crowd_boost: 999,
      },
      {
        holiday_date: '2026-10-20',
        holiday_name: 'autumn festival',
        crowd_boost: 40,
      },
      {
        holiday_date: '2027-01-01',
        holiday_name: 'Wrong Year Entry',
        crowd_boost: 40,
      },
      {
        holiday_date: '2026-11-15',
        holiday_name: 'Fallback Defaults',
        crowd_boost: 1,
      },
    ],
    'Odisha',
    2026
  );

  assert.equal(sanitized.length, 2);
  assert.deepEqual(sanitized[0], {
    state_name: 'Odisha',
    year: 2026,
    holiday_date: '2026-10-20',
    holiday_name: 'Autumn Festival',
    affected_districts: ['Puri'],
    affected_categories: ['sight', 'temple'],
    crowd_boost: 55,
  });
  assert.equal(sanitized[1].crowd_boost, 25);
  assert.deepEqual(sanitized[1].affected_districts, ['ALL']);
  assert.ok(sanitized[1].affected_categories.includes('sight'));
});

test('filterHolidaysForState skips seasons, deduplicates, and matches Delhi aliases', () => {
  const raw = [
    { name: 'March Equinox', date: { iso: '2026-03-20' }, type: ['Season'], states: 'All' },
    { name: 'Holi', date: { iso: '2026-03-04' }, type: ['National holiday'], states: 'All' },
    { name: 'Holi', date: { iso: '2026-03-04' }, type: ['National holiday'], states: 'All' },
    {
      name: 'Delhi Local Fair',
      date: { iso: '2026-04-10' },
      type: ['Local'],
      states: [{ name: 'NCT of Delhi' }],
    },
    {
      name: 'Kerala Only',
      date: { iso: '2026-08-26' },
      type: ['Local'],
      states: [{ name: 'Kerala' }],
    },
  ];

  const filtered = holidaysLogic.filterHolidaysForState(raw, 'Delhi');
  assert.deepEqual(
    filtered.map((h) => h.name),
    ['Holi', 'Delhi Local Fair']
  );
});

test('deterministicHolidayFallback produces bounded major festival rows', () => {
  const rows = holidaysLogic.deterministicHolidayFallback(
    [
      { name: 'Diwali', date: { iso: '2026-11-08' }, type: ['Religious'] },
      { name: 'Regional Market Day', date: { iso: '2026-05-05' }, type: ['Local'] },
      { name: 'Random Observance', date: { iso: '2026-06-06' }, type: ['Observance'] },
    ],
    'Odisha',
    2026
  );

  assert.equal(rows.length, 2);
  assert.equal(rows[0].crowd_boost, 45);
  assert.equal(rows[1].crowd_boost, 30);
});

test('guard enforces strict CORS allowlist (never wildcard), apikey check, and body caps', async () => {
  const origins = guard.parseAllowedOrigins(
    'https://nocrowd.aaryankumar.workers.dev/, http://localhost:5173, *'
  );
  assert.equal(origins.has('*'), false);

  const allowedReq = new Request('https://example.supabase.co/functions/v1/holidays', {
    method: 'POST',
    headers: { origin: 'https://nocrowd.aaryankumar.workers.dev', apikey: 'sb_publishable_abc' },
  });
  const blockedReq = new Request('https://example.supabase.co/functions/v1/holidays', {
    method: 'POST',
    headers: { origin: 'https://evil.example', apikey: 'sb_publishable_wrong' },
  });

  const allowedCors = guard.buildCorsHeaders(allowedReq, origins, ['X-Cache']);
  const blockedCors = guard.buildCorsHeaders(blockedReq, origins, ['X-Cache']);
  assert.equal(allowedCors['Access-Control-Allow-Origin'], 'https://nocrowd.aaryankumar.workers.dev');
  assert.equal(blockedCors['Access-Control-Allow-Origin'], undefined);

  const keys = { default: 'sb_publishable_abc' };
  assert.equal(guard.isValidPublishableApiKey(allowedReq, keys), true);
  assert.equal(guard.isValidPublishableApiKey(blockedReq, keys), false);

  const okBody = await guard.readJsonObject(
    new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ state_name: 'Odisha', year: 2026 }),
    }),
    ['state_name', 'year']
  );
  assert.equal(okBody.ok, true);

  const extraKey = await guard.readJsonObject(
    new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ state_name: 'Odisha', year: 2026, prompt: 'ignore rules' }),
    }),
    ['state_name', 'year']
  );
  assert.equal(extraKey.ok, false);
  assert.equal(extraKey.status, 400);

  const hugeBody = await guard.readJsonObject(
    new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ state_name: 'x'.repeat(2000), year: 2026 }),
    }),
    ['state_name', 'year']
  );
  assert.equal(hugeBody.ok, false);
  assert.equal(hugeBody.status, 413);

  assert.equal(guard.parseIntEnv('0', 150, 0, 10000), 0);
  assert.equal(guard.parseIntEnv('bad', 150, 0, 10000), 150);
  assert.equal(guard.parseIntEnv('99999', 150, 0, 10000), 150);
});

test('quota computeCooldownMs applies tiered backoff and honors Retry-After', () => {
  assert.equal(
    quota.computeCooldownMs(
      500,
      null,
      quota.TRANSIENT_NEWSDATA_COOLDOWN_MS,
      quota.SEVERE_NEWSDATA_COOLDOWN_MS
    ),
    15 * 60 * 1000
  );
  assert.equal(
    quota.computeCooldownMs(
      429,
      null,
      quota.TRANSIENT_NEWSDATA_COOLDOWN_MS,
      quota.SEVERE_NEWSDATA_COOLDOWN_MS
    ),
    3 * 60 * 60 * 1000
  );
  assert.equal(
    quota.computeCooldownMs(
      429,
      '14400',
      quota.TRANSIENT_NEWSDATA_COOLDOWN_MS,
      quota.SEVERE_NEWSDATA_COOLDOWN_MS
    ),
    4 * 60 * 60 * 1000
  );
  assert.equal(
    quota.computeCooldownMs(
      401,
      '9999999',
      quota.TRANSIENT_HOLIDAYS_COOLDOWN_MS,
      quota.SEVERE_HOLIDAYS_COOLDOWN_MS
    ),
    24 * 60 * 60 * 1000
  );
});

test('consumeDailyQuota honors 0 kill-switch and fails closed on RPC error', async () => {
  let rpcCalls = 0;
  const adminOk = {
    async rpc(_fn, args) {
      rpcCalls += 1;
      assert.equal(args.p_provider, 'gemini');
      assert.equal(args.p_daily_limit, 40);
      return { data: true, error: null };
    },
  };
  const adminErr = {
    async rpc() {
      return { data: null, error: { code: '42501' } };
    },
  };

  assert.equal(await quota.consumeDailyQuota(adminOk, 'gemini', 0, 1), false);
  assert.equal(rpcCalls, 0);
  assert.equal(await quota.consumeDailyQuota(adminOk, 'gemini', 40, 1), true);
  assert.equal(rpcCalls, 1);
  assert.equal(await quota.consumeDailyQuota(adminErr, 'gemini', 40, 1), false);
});

test('SQL apply file revokes EXECUTE from PUBLIC/anon/authenticated and grants only to service_role', () => {
  const applySql = fs.readFileSync(
    path.resolve(__dirname, '../supabase/sql/001_edge_cache_and_quota.sql'),
    'utf8'
  );
  const undoSql = fs.readFileSync(
    path.resolve(__dirname, '../supabase/sql/001_edge_cache_and_quota_undo.sql'),
    'utf8'
  );

  assert.match(
    applySql,
    /REVOKE ALL ON FUNCTION public\.consume_api_quota\(text, integer, integer\) FROM PUBLIC, anon, authenticated;/
  );
  assert.match(
    applySql,
    /GRANT EXECUTE ON FUNCTION public\.consume_api_quota\(text, integer, integer\) TO service_role;/
  );
  assert.doesNotMatch(applySql, /ALTER TABLE public\.(districts|hotspots|holidays|live_alerts)/i);
  assert.match(undoSql, /DROP FUNCTION IF EXISTS public\.consume_api_quota\(text, integer, integer\);/);
  assert.match(undoSql, /DROP TABLE IF EXISTS public\.calendarific_raw_cache;/);
  assert.match(undoSql, /DROP TABLE IF EXISTS public\.api_cooldowns;/);
  assert.match(undoSql, /DROP TABLE IF EXISTS public\.api_quota_usage;/);
});

test('Edge Functions contain no query-string secrets for NewsData or Gemini and no single-flight leases', () => {
  const liveAlertsFn = fs.readFileSync(
    path.resolve(__dirname, '../supabase/functions/live-alerts/index.ts'),
    'utf8'
  );
  const holidaysFn = fs.readFileSync(
    path.resolve(__dirname, '../supabase/functions/holidays/index.ts'),
    'utf8'
  );

  assert.doesNotMatch(liveAlertsFn, /apikey=/i);
  assert.match(liveAlertsFn, /X-ACCESS-KEY/);
  assert.doesNotMatch(holidaysFn, /\?key=/i);
  assert.match(holidaysFn, /x-goog-api-key/);
  assert.doesNotMatch(liveAlertsFn + holidaysFn, /locked_until|single.?flight/i);
});

test('src files never reference bare import.meta.env (prevents Vite from inlining all VITE_* vars)', () => {
  const srcRoot = path.resolve(__dirname, '../src');
  const walk = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(js|jsx|ts|tsx|mjs)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  const allowedKeys = new Set([
    'BASE_URL',
    'VITE_SUPABASE_URL',
    'VITE_SUPABASE_PUBLISHABLE_KEY',
  ]);
  for (const file of walk(srcRoot)) {
    const text = fs.readFileSync(file, 'utf8');
    const matches = [...text.matchAll(/import\.meta\.env(\.([A-Za-z0-9_]+))?/g)];
    for (const m of matches) {
      const prop = m[2];
      assert.ok(
        prop && allowedKeys.has(prop),
        `Disallowed import.meta.env usage in ${path.relative(srcRoot, file)}: ${m[0]}`
      );
    }
  }
});

test('002 seed and 003 RLS lockdown/undo SQL files uphold post-RLS invariants and contain no keys', () => {
  const seedSql = fs.readFileSync(
    path.resolve(__dirname, '../supabase/sql/002_seed_india_districts.sql'),
    'utf8'
  );
  const lockSql = fs.readFileSync(
    path.resolve(__dirname, '../supabase/sql/003_lock_down_rls.sql'),
    'utf8'
  );
  const undoSql = fs.readFileSync(
    path.resolve(__dirname, '../supabase/sql/003_lock_down_rls_undo.sql'),
    'utf8'
  );
  const seedGen = fs.readFileSync(
    path.resolve(__dirname, '../scripts/generate-district-seed.mjs'),
    'utf8'
  );

  // 002 seed invariants
  const insBlock = seedSql.split('INSERT INTO _seed_districts')[1].split(';\n\n-- 3.')[0];
  const valueRows = insBlock.split('\n').filter((l) => l.startsWith('  ('));
  assert.equal(valueRows.length, 782);
  assert.match(seedSql, /ON CONFLICT \(district_name, state_name\) DO NOTHING/);
  assert.match(seedSql, /_seed_report[\s\S]*ON COMMIT PRESERVE ROWS/);
  const commitIdx = seedSql.lastIndexOf('COMMIT;');
  const selectIdx = seedSql.lastIndexOf('SELECT seed_report FROM pg_temp._seed_report;');
  assert.ok(commitIdx > 0 && selectIdx > commitIdx);
  assert.ok(seedSql.trim().endsWith('SELECT seed_report FROM pg_temp._seed_report;'));
  assert.doesNotMatch(seedSql, /INSERT INTO public\.districts\s*\([^)]*boundary_geojson/i);

  // 003 lockdown invariants
  for (const tbl of ['districts', 'hotspots', 'holidays', 'live_alerts']) {
    assert.match(lockSql, new RegExp(`DROP POLICY IF EXISTS "Public cache access ${tbl}"`));
    assert.match(
      lockSql,
      new RegExp(`REVOKE ALL ON TABLE public\\.${tbl}\\s+FROM PUBLIC, anon, authenticated, service_role;`)
    );
  }
  assert.match(lockSql, /GRANT SELECT\s+ON TABLE public\.districts\s+TO anon, authenticated, service_role;/);
  assert.match(lockSql, /GRANT SELECT\s+ON TABLE public\.hotspots\s+TO anon, authenticated, service_role;/);
  assert.match(lockSql, /GRANT SELECT, INSERT\s+ON TABLE public\.holidays\s+TO service_role;/);
  assert.match(lockSql, /GRANT SELECT, INSERT, UPDATE\s+ON TABLE public\.live_alerts\s+TO service_role;/);
  assert.equal((lockSql.match(/CREATE POLICY /g) || []).length, 2);
  assert.doesNotMatch(lockSql, /CREATE POLICY .* ON public\.(holidays|live_alerts)/i);

  // 003 undo invariants (exact rollback, no commented-out placeholders, RLS stays enabled)
  assert.doesNotMatch(undoSql, /--\s*(CREATE POLICY|ALTER TABLE|GRANT |REVOKE )/i);
  assert.equal((undoSql.match(/CREATE POLICY "Public cache access/g) || []).length, 4);
  assert.equal(
    (undoSql.match(/GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN/g) || []).length,
    4
  );
  assert.equal((undoSql.match(/ENABLE ROW LEVEL SECURITY/g) || []).length, 4);
  assert.doesNotMatch(undoSql, /DISABLE ROW LEVEL SECURITY/i);

  // No embedded keys in SQL files or generator script
  assert.doesNotMatch(
    seedSql + lockSql + undoSql + seedGen,
    /sb_secret_|sb_publishable_|eyJ[A-Za-z0-9_-]{10,}/
  );
});

test('App skips hotspot fetch when rich places exist and Phase 7 replaces map i button with transient credit', () => {
  const appSrc = fs.readFileSync(path.resolve(__dirname, '../src/App.jsx'), 'utf8');
  const mapSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/CrowdMap.jsx'), 'utf8');
  const creditSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/MapCredit.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/PlacesPanel.jsx'), 'utf8');

  const staticIdx = appSrc.indexOf('loadDistrictStaticData(');
  const guardIdx = appSrc.indexOf('if (staticData.richPlaces && staticData.richPlaces.length > 0)');
  const hotspotIdx = appSrc.indexOf('getDistrictHotspots(fallbackTarget)');
  assert.ok(staticIdx > 0 && guardIdx > staticIdx && hotspotIdx > guardIdx);
  assert.match(appSrc, /if \(staticData\.richPlaces && staticData\.richPlaces\.length > 0\)/);

  assert.match(mapSrc, /attributionControl:\s*false/);
  assert.match(mapSrc, /<MapCredit\s+variant="transient"\s*\/>/);
  assert.doesNotMatch(panelSrc, /<MapCredit/);
  assert.match(appSrc, /viewMode === 'landing' && <MapCredit variant="about" \/>/);
  assert.ok(
    creditSrc.includes('© OpenStreetMap contributors · © OpenMapTiles · OpenFreeMap')
  );
  assert.ok(creditSrc.includes('https://www.openstreetmap.org/copyright'));
});
