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

test('About box keeps description and privacy text accurately, with no data/licence credits section', () => {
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

  // Item F: no data/licence credits, links, or transient credit line anywhere in MapCredit
  assert.doesNotMatch(creditSrc, /Data and maps/i);
  assert.doesNotMatch(creditSrc, /OpenStreetMap|OpenMapTiles|OpenFreeMap|ODbL|Overpass|Wikidata|Open-Meteo|Calendarific|Gemini|NewsData|SACHET|TomTom|OSRM/i);
  assert.doesNotMatch(creditSrc, /TransientMapCredit|TRANSIENT_MAP_CREDIT_TEXT/);
  assert.doesNotMatch(creditSrc, /href=/);
  assert.doesNotMatch(creditSrc, /blahhh/i);
});

test('Landing and district screens contain no visible map or traffic attribution', () => {
  const mapSrc = fs.readFileSync(path.join(rootDir, 'src/components/CrowdMap.jsx'), 'utf8');
  const panelSrc = fs.readFileSync(path.join(rootDir, 'src/components/PlacesPanel.jsx'), 'utf8');
  const legendSrc = fs.readFileSync(path.join(rootDir, 'src/components/CrowdLegend.jsx'), 'utf8');
  const trafficSrc = fs.readFileSync(path.join(rootDir, 'src/utils/trafficLayer.js'), 'utf8');

  assert.match(mapSrc, /attributionControl:\s*false/);
  assert.doesNotMatch(mapSrc, /MapCredit/);
  assert.doesNotMatch(panelSrc, /MapCredit/);
  assert.doesNotMatch(legendSrc, /TRAFFIC_ATTRIBUTION_TEXT|data-traffic-legend|TomTom/i);
  assert.doesNotMatch(trafficSrc, /TRAFFIC_ATTRIBUTION_TEXT|© TomTom/);
});

test('CSS bounds About popover width <= 360px (viewport - 32px) and scrollable <= 70dvh with no transient credit styles', () => {
  const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
  assert.match(css, /min\(360px,\s*calc\(100vw - 32px\)\)/);
  assert.match(css, /max-height:\s*70dvh;/);
  assert.match(css, /overflow-y:\s*auto;/);
  assert.doesNotMatch(css, /\.map-credit-transient/);
});
