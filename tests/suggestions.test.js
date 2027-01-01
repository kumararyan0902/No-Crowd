import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sharedDir = path.join(repoRoot, 'supabase/functions/_shared');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === './supabaseClient' || specifier === './supabaseClient.js') {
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

const {
  hasDisallowedText,
  hasRealDistrictUuid,
  isValidUuid,
  validateSuggestionDraft,
} = await import('../src/utils/suggestionValidation.js');
const { resolveRealDistrictId } = await import('../src/services/suggestionService.js');
const {
  ALLOWED_SUGGESTION_FIELDS,
  computeEventExpiryIso,
  extractClientIp,
  hashIpAddress,
  isPointInsideBbox,
  validateSuggestionPayload,
} = await import(pathToFileURL(path.join(sharedDir, 'suggestionLogic.ts')).href);

const VALID_UUID = '11111111-2222-4333-8444-555555555555';

test('Phase 4 SQL 011_suggestions.sql and undo file enforce RLS, zero anon/auth policies, IP rate limits, and 7-day dedup', () => {
  const sql = fs.readFileSync(path.join(repoRoot, 'supabase/sql/011_suggestions.sql'), 'utf8');
  const undo = fs.readFileSync(path.join(repoRoot, 'supabase/sql/011_suggestions_undo.sql'), 'utf8');
  const toml = fs.readFileSync(path.join(repoRoot, 'supabase/config.toml'), 'utf8');
  const fnSrc = fs.readFileSync(
    path.join(repoRoot, 'supabase/functions/submit-suggestion/index.ts'),
    'utf8'
  );

  // Table columns & constraints
  for (const col of [
    'district_id uuid NOT NULL REFERENCES public.districts(id)',
    "type IN ('missing_place', 'wrong_info', 'sudden_event')",
    'place_ref text',
    'title text NOT NULL',
    'category text',
    'lat double precision NOT NULL',
    'lng double precision NOT NULL',
    'details text',
    "status IN ('pending', 'approved', 'rejected')",
    'duplicate_count integer NOT NULL DEFAULT 1',
    'ip_hash text NOT NULL',
    'created_at timestamptz NOT NULL DEFAULT now()',
    'expires_at timestamptz',
  ]) {
    assert.ok(sql.includes(col), `Missing SQL definition: ${col}`);
  }

  // RLS locked down with zero anon/authenticated policies
  assert.match(sql, /ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(sql, /CREATE POLICY/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.suggestions FROM PUBLIC, anon, authenticated, service_role;/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.suggestions TO service_role;/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.insert_suggestion[\s\S]*FROM PUBLIC, anon, authenticated;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.insert_suggestion[\s\S]*TO service_role;/);

  // Rate limits (5/hr and 20/day) + 7-day duplicate merging + advisory lock
  assert.match(sql, /interval '1 hour'/);
  assert.match(sql, /v_hourly_count >= 5/);
  assert.match(sql, /interval '24 hours'/);
  assert.match(sql, /v_daily_count >= 20/);
  assert.match(sql, /interval '7 days'/);
  assert.match(sql, /duplicate_count = duplicate_count \+ 1/);
  assert.match(sql, /pg_advisory_xact_lock/);

  // Undo drops function and table
  assert.match(undo, /DROP FUNCTION IF EXISTS public\.insert_suggestion/);
  assert.match(undo, /DROP TABLE IF EXISTS public\.suggestions;/);

  // Edge Function config & origin/apikey/bbox/salt checks
  assert.match(toml, /\[functions\.submit-suggestion\]\s*verify_jwt = false/);
  assert.match(fnSrc, /ALLOWED_ORIGINS/);
  assert.match(fnSrc, /isValidPublishableApiKey/);
  assert.match(fnSrc, /REPORT_SALT/);
  assert.match(fnSrc, /isPointInsideBbox/);
  assert.match(fnSrc, /readJsonObject\(\s*req,\s*ALLOWED_SUGGESTION_FIELDS/);
  assert.doesNotMatch(fnSrc, /console\.(log|info|warn|error)\([^)]*clientIp/);
});

test('Phase 4 validation rules: all 3 suggestion types, lengths, categories, spam filters, and unknown fields', () => {
  // Missing place valid
  const mp = validateSuggestionPayload({
    district_id: VALID_UUID,
    type: 'missing_place',
    title: '  Old Market Gate  ',
    category: 'Markets',
    lat: 19.8,
    lng: 85.8,
    details: '  Popular evening market  ',
  });
  assert.equal(mp.ok, true);
  assert.equal(mp.value.title, 'Old Market Gate');
  assert.equal(mp.value.details, 'Popular evening market');

  // Missing place invalid length / category / optional note allowed empty
  assert.equal(
    validateSuggestionPayload({
      district_id: VALID_UUID,
      type: 'missing_place',
      title: 'Ab',
      category: 'Markets',
      lat: 19.8,
      lng: 85.8,
    }).ok,
    false
  );
  assert.equal(
    validateSuggestionPayload({
      district_id: VALID_UUID,
      type: 'missing_place',
      title: 'Valid Name',
      category: 'InvalidCat',
      lat: 19.8,
      lng: 85.8,
    }).ok,
    false
  );
  assert.equal(
    validateSuggestionPayload({
      district_id: VALID_UUID,
      type: 'missing_place',
      title: 'Valid Name',
      category: 'Sights',
      lat: 19.8,
      lng: 85.8,
      details: '',
    }).ok,
    true
  );

  // Wrong info valid & requires 10-500 details + valid category
  assert.equal(
    validateSuggestionPayload({
      district_id: VALID_UUID,
      type: 'wrong_info',
      place_ref: '19.80477,85.81808',
      title: 'Jagannath Temple',
      category: 'Hours',
      lat: 19.80477,
      lng: 85.81808,
      details: 'Closes at 11 PM during festival days.',
    }).ok,
    true
  );
  assert.equal(
    validateSuggestionPayload({
      district_id: VALID_UUID,
      type: 'wrong_info',
      place_ref: '19.80477,85.81808',
      title: 'Jagannath Temple',
      category: 'Hours',
      lat: 19.80477,
      lng: 85.81808,
      details: 'Too short',
    }).ok,
    false
  );

  // Sudden event defaults duration to 'today' and rejects category
  const ev = validateSuggestionPayload({
    district_id: VALID_UUID,
    type: 'sudden_event',
    title: 'Road Fair',
    lat: 19.81,
    lng: 85.82,
    details: 'Big weekend gathering blocking the east road.',
  });
  assert.equal(ev.ok, true);
  assert.equal(ev.value.duration, 'today');
  assert.equal(
    validateSuggestionPayload({
      district_id: VALID_UUID,
      type: 'sudden_event',
      title: 'Road Fair',
      category: 'Sights',
      lat: 19.81,
      lng: 85.82,
      details: 'Big weekend gathering blocking the east road.',
    }).ok,
    false
  );

  // Spam checks: links, HTML, repeated character > 10 times (10 OK, 11 rejected)
  assert.ok(hasDisallowedText('Visit https://spam.example now'));
  assert.ok(hasDisallowedText('Check www.foo.com'));
  assert.ok(hasDisallowedText('Go to spam.in today'));
  assert.ok(hasDisallowedText('<script>alert(1)</script>'));
  assert.equal(hasDisallowedText('aaaaaaaaaa'), null); // 10 repeated OK
  assert.ok(hasDisallowedText('aaaaaaaaaaa')); // 11 repeated rejected
  assert.equal(hasDisallowedText('Near St. Paul Square'), null); // normal abbreviation OK

  // Client validator rejects provisional id
  assert.equal(isValidUuid('provisional:odisha/puri'), false);
  assert.equal(hasRealDistrictUuid({ id: 'provisional:odisha/puri', isProvisional: true }), false);
  assert.equal(hasRealDistrictUuid({ id: VALID_UUID, isProvisional: true }), false);
  assert.equal(hasRealDistrictUuid({ id: VALID_UUID, isProvisional: false }), true);
  assert.equal(
    validateSuggestionDraft(
      { type: 'missing_place', title: 'New Park', category: 'Sights', lat: 19.8, lng: 85.8 },
      'provisional:odisha/puri'
    ).ok,
    false
  );

  // Field whitelist contains no personal fields
  assert.ok(!ALLOWED_SUGGESTION_FIELDS.includes('email'));
  assert.ok(!ALLOWED_SUGGESTION_FIELDS.includes('phone'));
  assert.ok(!ALLOWED_SUGGESTION_FIELDS.includes('user_id'));
});

test('Phase 4 bbox check, IST event expiry, IP extraction, and salted IP hashing', async () => {
  assert.equal(isPointInsideBbox(19.8, 85.8, [19.5, 85.2, 20.1, 86.2]), true);
  assert.equal(isPointInsideBbox(22.0, 85.8, [19.5, 85.2, 20.1, 86.2]), false);
  assert.equal(isPointInsideBbox(19.8, 85.8, null), false);

  // 2026-12-30T20:00:00Z is 2026-12-31 01:30 IST -> end of IST day is 2026-12-31 23:59:59.999+05:30 = 2026-12-31T18:29:59.999Z
  const now = new Date('2026-12-30T20:00:00.000Z');
  assert.equal(computeEventExpiryIso('today', now), '2026-12-31T18:29:59.999Z');
  assert.equal(computeEventExpiryIso('3_days', now), '2027-01-02T20:00:00.000Z');
  assert.equal(computeEventExpiryIso('1_week', now), '2027-01-06T20:00:00.000Z');

  const h1 = await hashIpAddress('203.0.113.5', 'salt-a');
  const h2 = await hashIpAddress('203.0.113.5', 'salt-b');
  assert.equal(h1.length, 64);
  assert.notEqual(h1, h2);
  assert.equal(
    extractClientIp(new Request('https://example.com', { headers: { 'x-forwarded-for': '198.51.100.7, 10.0.0.1' } })),
    '198.51.100.7'
  );
});

test('Phase 4 resolveRealDistrictId waits for real UUID and never returns provisional or local IDs', async () => {
  const realId = await resolveRealDistrictId(
    { id: 'local:odisha/puri', isProvisional: true, district_name: 'Puri', state_name: 'Odisha' },
    async () => ({ id: VALID_UUID })
  );
  assert.equal(realId, VALID_UUID);

  const failed = await resolveRealDistrictId(
    { id: 'local:odisha/puri', isProvisional: true, district_name: 'Puri', state_name: 'Odisha' },
    async () => {
      throw new Error('offline');
    }
  );
  assert.equal(failed, null);

  const nonUuid = await resolveRealDistrictId(
    { id: 'local:odisha/puri', isProvisional: true, district_name: 'Puri', state_name: 'Odisha' },
    async () => ({ id: 'not-a-uuid' })
  );
  assert.equal(nonUuid, null);
});

test('Phase 4 UI invariants: HotspotCard replaces inline question with Suggest; map picker blocks clicks', () => {
  const cardSrc = fs.readFileSync(path.join(repoRoot, 'src/components/HotspotCard.jsx'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(repoRoot, 'src/components/CrowdMap.jsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  const modalSrc = fs.readFileSync(path.join(repoRoot, 'src/components/SuggestModal.jsx'), 'utf8');
  const valSrc = fs.readFileSync(path.join(repoRoot, 'src/utils/suggestionValidation.js'), 'utf8');

  assert.doesNotMatch(cardSrc, /How crowded is it right now\?/);
  assert.match(cardSrc, /Suggest/);
  assert.match(modalSrc, /Help fix the map/);
  assert.match(modalSrc, /How busy is it now\?/);
  assert.match(valSrc, /Thanks\. We will check this before it appears\./);
  assert.match(modalSrc, /resolveRealDistrictId/);
  assert.match(mapSrc, /if \(isPickingPointRef\.current\)/);
  const chipsSrc = fs.readFileSync(path.join(repoRoot, 'src/components/CategoryChips.jsx'), 'utf8');
  assert.match(chipsSrc, /data-district-suggest-btn="true"/);
});
