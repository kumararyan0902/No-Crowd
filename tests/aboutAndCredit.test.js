import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

test('About placeholder modal and landing info button are removed', () => {
  assert.equal(fs.existsSync(path.join(rootDir, 'src/components/AboutModal.jsx')), false);
  assert.equal(fs.existsSync(path.join(rootDir, 'src/components/MapCredit.jsx')), false);
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  const footerSrc = fs.readFileSync(path.join(rootDir, 'src/components/LandingFooter.jsx'), 'utf8');
  assert.doesNotMatch(appSrc, /AboutModal/);
  assert.doesNotMatch(appSrc, /blahhh/i);
  assert.doesNotMatch(footerSrc, /About|preventNav/);
  assert.doesNotMatch(appSrc, /MapCredit/);
  assert.doesNotMatch(appSrc, /data-about-trigger|data-about-control|aria-label="About No Crowd"/);
});

test('Landing page has no info button or popup', () => {
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  const landingStart = appSrc.indexOf('{/* Screen 1 Footer */}');
  const districtStart = appSrc.indexOf('{/* Screen 2 District Overlays */}');
  assert.ok(landingStart > 0 && districtStart > landingStart);
  const landingBlock = appSrc.slice(landingStart, districtStart);
  assert.doesNotMatch(landingBlock, /MapCredit|About|info/i);
});

test('submit-report SQL keeps no user coordinate columns', () => {
  const reportSql = fs.readFileSync(path.join(rootDir, 'supabase/sql/004_crowd_reports.sql'), 'utf8');
  assert.doesNotMatch(reportSql, /\b(?:user_lat|user_lng|lat|lng)\b/i);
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

test('CSS removes unused map-credit and transient credit styles', () => {
  const css = fs.readFileSync(path.join(rootDir, 'src/index.css'), 'utf8');
  assert.doesNotMatch(css, /\.map-credit/);
  assert.doesNotMatch(css, /\.map-credit-transient/);
});
