import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const sharedDir = path.join(repoRoot, 'supabase/functions/_shared');
const fixtureDir = path.join(repoRoot, 'tests/fixtures/sachet');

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

const sachet = await import(pathToFileURL(path.join(sharedDir, 'sachetLogic.ts')).href);
const indexJson = JSON.parse(fs.readFileSync(path.join(repoRoot, 'public/data/index.json'), 'utf8'));

const allDistricts = Object.entries(indexJson.districts).map(([key, d]) => ({
  id: key,
  state_name: d.state,
  district_name: d.district,
}));

test('isOfficialSachetUrl allows only https://sachet.ndma.gov.in/cap_public_website/ URLs', () => {
  assert.equal(
    sachet.isOfficialSachetUrl('https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=123'),
    true
  );
  assert.equal(
    sachet.isOfficialSachetUrl('https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml'),
    true
  );
  assert.equal(
    sachet.isOfficialSachetUrl('http://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=123'),
    false
  );
  assert.equal(
    sachet.isOfficialSachetUrl('https://evil.example/cap_public_website/FetchXMLFile?identifier=123'),
    false
  );
  assert.equal(
    sachet.isOfficialSachetUrl('https://sachet.ndma.gov.in/other/path'),
    false
  );
  assert.equal(
    sachet.isOfficialSachetUrl('https://user:pass@sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1'),
    false
  );
});

test('parseSachetFeed parses real saved SACHET HTML feed and standard RSS XML, filtering non-official URLs', () => {
  const realHtml = fs.readFileSync(path.join(fixtureDir, 'rss_india.xml'), 'utf8');
  const entries = sachet.parseSachetFeed(realHtml);
  assert.equal(entries.length, 100);
  for (const e of entries) {
    assert.equal(sachet.isOfficialSachetUrl(e.url), true);
  }

  const fakeRss = `
    <rss><channel>
      <item><title>Good</title><link>https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=999</link><pubDate>Sun, 27 Dec 2026 17:00:00 GMT</pubDate></item>
      <item><title>Evil</title><link>https://evil.example/cap_public_website/FetchXMLFile?identifier=1</link></item>
    </channel></rss>
  `;
  const rssEntries = sachet.parseSachetFeed(fakeRss);
  assert.equal(rssEntries.length, 1);
  assert.equal(rssEntries[0].title, 'Good');
});

test('real saved CAP XML fixtures match expected districts accurately without cross-state leakage', () => {
  const cases = [
    { file: 'cap_0.xml', state: 'Rajasthan', expected: 7 },
    { file: 'cap_1.xml', state: 'Punjab', expected: 1 },
    { file: 'cap_2.xml', state: 'Uttar Pradesh', expected: 8 },
    { file: 'cap_3.xml', state: 'Haryana', expected: 3 },
    { file: 'cap_4.xml', state: 'Punjab', expected: 10 },
    { file: 'cap_8.xml', state: 'Uttarakhand', expected: 13 },
    { file: 'cap_13.xml', state: 'Uttarakhand', expected: 7 },
    { file: 'cap_50.xml', state: 'Haryana', expected: 8 },
    { file: 'cap_99.xml', state: 'Himachal Pradesh', expected: 6 },
  ];

  for (const c of cases) {
    const xml = fs.readFileSync(path.join(fixtureDir, c.file), 'utf8');
    const parsed = sachet.parseCapXml(
      xml,
      'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=123456'
    );
    assert.ok(parsed, `Failed to parse ${c.file}`);
    assert.equal(parsed.stateName, c.state, `State mismatch for ${c.file}`);
    assert.equal(sachet.isOfficialSachetUrl(parsed.polygonUrl), true);

    const matched = sachet.matchDistrictsByName(parsed, allDistricts);
    assert.equal(
      matched.length,
      c.expected,
      `${c.file}: expected ${c.expected} districts, got ${matched.length} (${matched.join(', ')})`
    );
    // Cross-state guard: every matched district must belong strictly to the sender state.
    for (const id of matched) {
      assert.ok(
        id.startsWith(c.state.toLowerCase().replace(/\s+/g, '-') + '/'),
        `${c.file}: cross-state leak ${id}`
      );
    }
  }

  // cap_5.xml has NO district names in headline/areaDesc ("12 districts of Jammu and Kashmir")
  // It MUST NOT falsely match "Jammu" district from the state name!
  const cap5 = sachet.parseCapXml(
    fs.readFileSync(path.join(fixtureDir, 'cap_5.xml'), 'utf8'),
    'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1798388113151011'
  );
  assert.equal(cap5.stateName, 'Jammu and Kashmir');
  assert.equal(sachet.matchDistrictsByName(cap5, allDistricts).length, 0);
  assert.equal(cap5.geocodes.length, 12);

  // Ambiguous phrasing alone must NOT trigger statewide matching
  assert.equal(sachet.detectExplicitStatewide({ ...cap5, areaDesc: 'Isolated places in Uttarakhand', headline: 'Thunderstorm possible' }), false);
  assert.equal(sachet.detectExplicitStatewide({ ...cap5, areaDesc: 'All districts of Odisha', headline: 'Cyclone warning' }), true);
});

test('capRingsMatchDistrictCenter matches strictly inside CAP polygon and excludes outside points', () => {
  const capXml = `<alert><polygon>20.0,85.0 20.0,86.0 21.0,86.0 21.0,85.0 20.0,85.0</polygon></alert>`;
  const rings = sachet.parsePolygonXml(capXml);
  assert.equal(rings.length, 1);
  assert.equal(sachet.capRingsMatchDistrictCenter(rings, 20.5, 85.5), true);
  assert.equal(sachet.capRingsMatchDistrictCenter(rings, 21.5, 85.5), false);
  // Reject DOCTYPE / ENTITY payloads (XXE protection)
  assert.equal(
    sachet.parseCapXml(
      '<!DOCTYPE foo [<!ENTITY xxe "bar">]><cap:alert><cap:identifier>1</cap:identifier></cap:alert>',
      'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1'
    ),
    null
  );
});

test('apply lifecycle: Actual only, hides Test/Exercise/expired, applies Update and Cancel', () => {
  const nowMs = Date.parse('2026-12-27T18:00:00Z');
  const rows = [
    {
      identifier: 'A1',
      status: 'Actual',
      msg_type: 'Alert',
      references_raw: null,
      expires_at: '2026-12-27T20:00:00Z',
      sent_at: '2026-12-27T17:00:00Z',
    },
    {
      identifier: 'A2',
      status: 'Actual',
      msg_type: 'Update',
      references_raw: 'Odisha-SDMA,A1,2026-12-27T17:00:00Z',
      expires_at: '2026-12-27T21:00:00Z',
      sent_at: '2026-12-27T17:30:00Z',
    },
    {
      identifier: 'B1',
      status: 'Actual',
      msg_type: 'Alert',
      references_raw: null,
      expires_at: '2026-12-27T21:00:00Z',
      sent_at: '2026-12-27T17:00:00Z',
    },
    {
      identifier: 'B2',
      status: 'Actual',
      msg_type: 'Cancel',
      references_raw: 'Odisha-SDMA,B1,2026-12-27T17:00:00Z',
      expires_at: '2026-12-27T22:00:00Z',
      sent_at: '2026-12-27T17:45:00Z',
    },
    {
      identifier: 'TEST1',
      status: 'Test',
      msg_type: 'Alert',
      references_raw: null,
      expires_at: '2026-12-27T22:00:00Z',
      sent_at: '2026-12-27T17:00:00Z',
    },
    {
      identifier: 'EX1',
      status: 'Exercise',
      msg_type: 'Alert',
      references_raw: null,
      expires_at: '2026-12-27T22:00:00Z',
      sent_at: '2026-12-27T17:00:00Z',
    },
    {
      identifier: 'OLD1',
      status: 'Actual',
      msg_type: 'Alert',
      references_raw: null,
      expires_at: '2026-12-27T17:59:59Z',
      sent_at: '2026-12-27T15:00:00Z',
    },
  ];

  const suppressed = sachet.computeSupersededIds(rows);
  assert.ok(suppressed.has('A1'));
  assert.ok(suppressed.has('B1'));
  assert.ok(suppressed.has('B2'));

  const visible = rows
    .map((r) => ({ ...r, is_superseded: suppressed.has(r.identifier) }))
    .filter((r) => sachet.isAlertDisplayable(r, nowMs))
    .map((r) => r.identifier);
  assert.deepEqual(visible, ['A2']);
});

test('009_sachet_alerts SQL, Edge Function, banner plain-text safety, and score isolation', () => {
  const applySql = fs.readFileSync(path.join(repoRoot, 'supabase/sql/009_sachet_alerts.sql'), 'utf8');
  const undoSql = fs.readFileSync(path.join(repoRoot, 'supabase/sql/009_sachet_alerts_undo.sql'), 'utf8');
  const fnSrc = fs.readFileSync(path.join(repoRoot, 'supabase/functions/sachet-alerts/index.ts'), 'utf8');
  const bannerSrc = fs.readFileSync(path.join(repoRoot, 'src/components/SachetAlertBanner.jsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(repoRoot, 'src/App.jsx'), 'utf8');
  const configSrc = fs.readFileSync(path.join(repoRoot, 'supabase/config.toml'), 'utf8');

  assert.match(applySql, /ALTER TABLE public\.sachet_alerts ENABLE ROW LEVEL SECURITY;/);
  assert.match(applySql, /ALTER TABLE public\.sachet_feed_state ENABLE ROW LEVEL SECURITY;/);
  assert.doesNotMatch(applySql, /CREATE POLICY /i);
  assert.match(applySql, /source_url LIKE 'https:\/\/sachet\.ndma\.gov\.in\/%'/);
  assert.match(undoSql, /DROP TABLE IF EXISTS public\.sachet_alerts;/);
  assert.match(configSrc, /\[functions\.sachet-alerts\]\s*verify_jwt\s*=\s*false/);

  // Edge Function enforces fetch caps, backlog drain, polygon retry deferral, ETag, and official domain
  assert.equal(sachet.MAX_CAP_FETCHES_PER_REQUEST, 25);
  assert.match(fnSrc, /selectFeedEntriesToFetch/);
  assert.match(fnSrc, /shouldDeferAlertForPolygon/);
  assert.match(fnSrc, /MAX_CAP_FETCHES_PER_REQUEST/);
  assert.match(fnSrc, /MAX_POLYGON_FETCHES_PER_REQUEST/);
  assert.match(fnSrc, /If-None-Match/);
  assert.match(fnSrc, /isOfficialSachetUrl/);
  assert.match(fnSrc, /isValidPublishableApiKey/);

  // Backlog drain prioritizes newest unstored entries before revalidating seen ones
  const baseUrl = 'https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=';
  const entries = [
    { url: `${baseUrl}101`, title: 'Newest stored', pubDate: null },
    { url: `${baseUrl}102`, title: 'Unstored A', pubDate: null },
    { url: `${baseUrl}103`, title: 'Stored B', pubDate: null },
    { url: `${baseUrl}104`, title: 'Unstored C', pubDate: null },
  ];
  const storedSet = new Set([`${baseUrl}101`, `${baseUrl}103`]);
  assert.deepEqual(
    sachet.selectFeedEntriesToFetch(entries, storedSet, 3).map((e) => e.title),
    ['Unstored A', 'Unstored C', 'Newest stored']
  );

  // Pending-polygon retry deferral skips storing as unmatched when polygon cap is exhausted
  assert.equal(sachet.shouldDeferAlertForPolygon(0, 'Jammu and Kashmir', true, 4, 4), true);
  assert.equal(sachet.shouldDeferAlertForPolygon(0, 'Jammu and Kashmir', true, 3, 4), false);
  assert.equal(sachet.shouldDeferAlertForPolygon(2, 'Rajasthan', true, 4, 4), false);
  assert.equal(sachet.shouldDeferAlertForPolygon(0, null, true, 4, 4), false);
  assert.equal(sachet.shouldDeferAlertForPolygon(0, 'Jammu and Kashmir', false, 4, 4), false);

  // Banner renders plain text only (no dangerouslySetInnerHTML) and shows attribution link
  assert.doesNotMatch(bannerSrc, /dangerouslySetInnerHTML/);
  assert.match(bannerSrc, /Source: NDMA SACHET/);
  assert.match(bannerSrc, /sachet\.ndma\.gov\.in/);

  // SACHET alerts must NEVER be passed into scoreHotspots or applyTimeProfile
  const scoreCall = appSrc.match(/scoreHotspots\(\{[\s\S]*?\}\)/)?.[0] || '';
  const timeCall = appSrc.match(/applyTimeProfile\([\s\S]*?\);/)?.[0] || '';
  assert.ok(scoreCall.length > 0 && timeCall.length > 0);
  assert.doesNotMatch(scoreCall, /sachet/i);
  assert.doesNotMatch(timeCall, /sachet/i);
});
