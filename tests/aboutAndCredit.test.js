import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('About placeholder modal is removed and landing uses MapCredit about button', () => {
  assert.equal(fs.existsSync(path.join(rootDir, 'src/components/AboutModal.jsx')), false);
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  const footerSrc = fs.readFileSync(path.join(rootDir, 'src/components/LandingFooter.jsx'), 'utf8');
  assert.doesNotMatch(appSrc, /AboutModal/);
  assert.doesNotMatch(appSrc, /blahhh/i);
  assert.doesNotMatch(footerSrc, /About|preventNav/);
  assert.match(appSrc, /viewMode === 'landing' && <MapCredit variant="about" \/>/);
});

test('About copy matches code accurately: Detect -> Nominatim, report coords -> submit-report (not stored by our server), device ID hash vs IP hash, Overpass listed, no OSRM or empty links', () => {
  const creditSrc = fs.readFileSync(path.join(rootDir, 'src/components/MapCredit.jsx'), 'utf8');
  assert.match(creditSrc, /aria-label="About No Crowd"/);
  assert.doesNotMatch(creditSrc, /Device location is used only in this browser/i);
  assert.match(creditSrc, /Detect sends your coordinates to Nominatim to find your district/i);
  assert.match(
    creditSrc,
    /Crowd reports send your coordinates to our submit-report function to check you are within 500 m; our server does not log or store those coordinates/i
  );
  assert.match(creditSrc, /random device ID kept in this browser and stored only as a salted hash/i);
  assert.match(
    creditSrc,
    /Suggestions \(no name or account\) store the suggestion details and map point you submit for review; suggestions and live road traffic rate limits use a salted hash of your network address on our server, never the raw address/i
  );
  assert.match(creditSrc, /recent searches and theme preference stay only in this browser with no cookies/i);
  assert.doesNotMatch(creditSrc, /Nominatim (?:does not|never) store/i);

  // Confirm submit-report SQL really has no user coordinate columns
  const reportSql = fs.readFileSync(path.join(rootDir, 'supabase/sql/004_crowd_reports.sql'), 'utf8');
  assert.doesNotMatch(reportSql, /\b(?:user_lat|user_lng|lat|lng)\b/i);

  // Every active source present
  for (const name of [
    'OpenStreetMap',
    'Open Database License (ODbL)',
    'OpenFreeMap',
    'OpenMapTiles',
    'Overpass API',
    'Wikidata',
    'Nominatim',
    'Open-Meteo',
    'Calendarific',
    'Google Gemini',
    'NewsData.io',
    'NDMA SACHET',
    'TomTom',
  ]) {
    assert.ok(creditSrc.includes(name), `Missing source credit: ${name}`);
  }

  // OSRM is unused; no placeholder or empty links allowed
  assert.doesNotMatch(creditSrc, /OSRM/i);
  assert.doesNotMatch(creditSrc, /blahhh/i);
  assert.doesNotMatch(creditSrc, /href=(?:""|''|"#")/);
  assert.ok(creditSrc.includes('https://www.openstreetmap.org/copyright'));
  assert.ok(creditSrc.includes('https://sachet.ndma.gov.in'));
});

test('Map screen removes i button and shows transient 5-second credit line that unmounts', () => {
  const mapSrc = fs.readFileSync(path.join(rootDir, 'src/components/CrowdMap.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(rootDir, 'src/components/PlacesPanel.jsx'), 'utf8');
  const creditSrc = fs.readFileSync(path.join(rootDir, 'src/components/MapCredit.jsx'), 'utf8');
  const legendSrc = fs.readFileSync(path.join(rootDir, 'src/components/CrowdLegend.jsx'), 'utf8');

  assert.match(mapSrc, /<MapCredit variant="transient" \/>/);
  assert.doesNotMatch(panelSrc, /MapCredit/);
  assert.match(creditSrc, /TRANSIENT_CREDIT_VISIBLE_MS = 5000/);
  assert.match(creditSrc, /if \(phase === 'gone'\) return null;/);
  assert.match(creditSrc, /© OpenStreetMap contributors · © OpenMapTiles · OpenFreeMap/);
  assert.match(legendSrc, /TRAFFIC_ATTRIBUTION_TEXT/);
});

test('CSS bounds About popover width <= 360px (viewport - 32px) and scrollable <= 70dvh', () => {
  const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
  assert.match(css, /min\(360px,\s*calc\(100vw - 32px\)\)/);
  assert.match(css, /max-height:\s*70dvh;/);
  assert.match(css, /overflow-y:\s*auto;/);
  assert.match(css, /\.map-credit-transient/);
});
