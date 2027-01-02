import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildPlacesList,
  countPlacesByTab,
  normalizePlaceQuery,
} from '../src/utils/placesList.js';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

const SAMPLE_PLACES = [
  { id: 1, place_name: 'Lingaraj Temple', category: 'Sights', level: 'Busy' },
  { id: 2, place_name: 'Udayagiri Caves', category: 'Sights', level: 'Calm' },
  { id: 3, place_name: 'Unit 1 Market', category: 'Markets', level: 'Super Packed' },
  { id: 4, place_name: 'Esplanade Mall Market', category: 'Markets', level: 'Moderate' },
  { id: 5, place_name: 'Bhubaneswar Railway Station', category: 'Travel', level: 'Busy' },
];

test('buildPlacesList and countPlacesByTab filter by tab and search query ignoring case and extra spaces', () => {
  assert.equal(normalizePlaceQuery('  Temple   Square '), 'temple square');

  const sights = buildPlacesList(SAMPLE_PLACES, 'Sights');
  assert.equal(sights.length, 2);
  assert.equal(sights[0].place_name, 'Lingaraj Temple');

  const markets = buildPlacesList(SAMPLE_PLACES, 'Markets');
  assert.equal(markets.length, 2);
  assert.equal(markets[0].place_name, 'Unit 1 Market');

  const searched = buildPlacesList(SAMPLE_PLACES, 'Markets', '   UNIT   1 ');
  assert.equal(searched.length, 1);
  assert.equal(searched[0].id, 3);

  const counts = countPlacesByTab(SAMPLE_PLACES, ['Sights', 'Markets', 'Travel'], '  station ');
  assert.deepEqual(counts, { Sights: 0, Markets: 0, Travel: 1 });

  const marketCounts = countPlacesByTab(SAMPLE_PLACES, ['Sights', 'Markets', 'Travel'], 'MARKET');
  assert.deepEqual(marketCounts, { Sights: 0, Markets: 2, Travel: 0 });
});

test('PlacesPanel defaults to Sights (or activeChip if Markets/Travel), searches locally, and slides desktop panel right-to-left', () => {
  const src = read('src/components/PlacesPanel.jsx');
  const css = read('src/index.css');

  // Default tab helper
  assert.match(src, /activeChip === 'Markets' \|\| activeChip === 'Travel' \? activeChip : 'Sights'/);
  // Three equal tabs
  assert.match(src, /grid grid-cols-3 gap-1\.5/);
  assert.match(src, /data-places-tab=\{tab\}/);
  assert.match(src, /data-places-tab-count=\{tab\}/);

  // Search box & clear button; never auto-focuses on phone
  assert.match(src, /placeholder="Search places"/);
  assert.match(src, /data-places-search-clear="true"/);
  assert.doesNotMatch(src, /autoFocus/);
  assert.match(src, /No places found/);

  // Clears search on close and district change
  assert.match(src, /setIsOpen\(false\);\s*\n\s*setSearchQuery\(''\);/);

  // Desktop arrow left closed / right open, positioned below theme toggle
  assert.match(src, /<ChevronRight size=\{20\}/);
  assert.match(src, /<ChevronLeft size=\{20\}/);
  assert.match(src, /desktopArrowTop/);

  // 250ms transform & opacity slide respecting prefers-reduced-motion
  assert.match(css, /\.places-panel-desktop/);
  assert.match(css, /transition:\s*transform 250ms/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.places-panel-desktop/);
});

test('Live badge is a button returning to now with title "Back to now" and no-ops when already at now', () => {
  const legendSrc = read('src/components/CrowdLegend.jsx');
  const appSrc = read('src/App.jsx');

  assert.match(legendSrc, /<button[\s\S]*?title="Back to now"/);
  assert.match(legendSrc, /if \(isLive\) return;\s*\n\s*onReturnToNow\?\.\(\);/);
  assert.match(appSrc, /const handleReturnToNow = \(\) => \{/);
  assert.match(appSrc, /if \(isCurrentKolkataDateAndHour\(selectedDate, selectedTime\)\) return;/);
  assert.match(appSrc, /onReturnToNow=\{handleReturnToNow\}/);
});

test('real Khordha place data maps every place to exactly one tab and totals match', () => {
  const khordha = JSON.parse(read('public/data/odisha/khordha-places.json'));
  const counts = countPlacesByTab(khordha, ['Sights', 'Markets', 'Travel']);

  assert.ok(counts.Sights > 0, 'Sights must have places');
  assert.ok(counts.Markets > 0, 'Markets must have places');
  assert.ok(counts.Travel > 0, 'Travel must have places');
  assert.equal(counts.Sights + counts.Markets + counts.Travel, khordha.length);
  assert.equal(counts.Sights, 246);
  assert.equal(counts.Markets, 38);
  assert.equal(counts.Travel, 109);
});

test('Brutalist tab buttons and Minimal footer note match required typography and colors', () => {
  const src = read('src/components/PlacesPanel.jsx');

  // Minimal footer note uses same italic serif font and size as Brutalist
  const serifMatches = src.match(/fontFamily:\s*'var\(--font-serif\)',\s*\n\s*fontStyle:\s*'italic',\s*\n\s*fontSize:\s*'var\(--card-footnote\)'/g) || [];
  assert.equal(serifMatches.length, 2, 'Both minimal and brutalist footer notes must use italic serif font');

  // Brutalist tab buttons: dark text unselected, white text selected, weight 600, normal spacing, no text shadow
  assert.match(src, /color:\s*'#0A0A0A'/);
  assert.match(src, /color:\s*'#FFFFFF'/);
  assert.match(src, /fontWeight:\s*600/);
  assert.match(src, /letterSpacing:\s*'normal'/);
  assert.match(src, /textShadow:\s*'none'/);
});
