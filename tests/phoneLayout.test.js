import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

test('Portrait phone top bar wraps full district name, replaces extra search icon with Suggest icon >=44x44, and hides floating Suggest on phones', () => {
  const cmd = read('src/components/CommandPill.jsx');
  const app = read('src/App.jsx');

  assert.match(cmd, /data-district-name-trigger="true"/);
  assert.match(cmd, /overflowWrap:\s*'break-word'/);
  assert.doesNotMatch(cmd, /mobilePlaceListboxId|Search places in district/);
  assert.match(cmd, /aria-label="Suggest"/);
  assert.match(cmd, /MessageSquarePlus/);
  assert.match(cmd, /minWidth:\s*'44px',\s*\n\s*minHeight:\s*'44px'/);
  // Desktop-only Suggest icon button in CategoryChips
  const chips = read('src/components/CategoryChips.jsx');
  assert.match(chips, /if \(!isDesktop\) return null;/);
  assert.match(chips, /data-district-suggest-btn="true"/);
  // Larger portrait date & time text
  assert.match(cmd, /mobileDatetimeTextStyle:[\s\S]*?fontSize:\s*'0\.9375rem'/);
  assert.match(cmd, /mobileDatetimeTextStyle:[\s\S]*?fontSize:\s*'0\.875rem'/);
});

test('Landscape phone uses slim bar + single dropdown with all 6 controls, keyboard-safe detection, and arrow-only Places toggle', () => {
  const cmd = read('src/components/CommandPill.jsx');
  const panel = read('src/components/PlacesPanel.jsx');
  const layoutCss = read('src/styles/layout.css');
  const indexCss = read('src/index.css');

  // Keyboard-safe landscape detection (portrait 360x320 keyboard open stays portrait)
  assert.match(cmd, /viewportInfo\.width >= 500 && viewportInfo\.width < 1024 && viewportInfo\.height < 500/);
  assert.match(layoutCss, /@media \(min-width: 500px\) and \(max-width: 1023\.98px\) and \(max-height: 499\.98px\)/);
  assert.match(indexCss, /@media \(min-width: 500px\) and \(max-width: 1023\.98px\) and \(max-height: 499\.98px\)/);

  // Slim bar + dropdown containing Search, Date & Time, Category, Detect, Suggest, ThemeSlider
  assert.match(cmd, /data-landscape-top-bar="true"/);
  assert.match(cmd, /id="landscape-controls-menu"/);
  assert.match(cmd, /<ThemeSlider placement="menu" \/>/);
  assert.match(cmd, /aria-controls="landscape-controls-menu"/);
  assert.match(cmd, /isSearchFocused && \(showDistrictMenu \|\| showDistrictRecent\)/);

  // Floating controls hidden in landscape CSS
  assert.match(indexCss, /\.theme-slider--district-top,\s*\n\s*\.theme-slider--inline,\s*\n\s*\.mobile-bottom-controls\s*\{\s*\n\s*display:\s*none\s*!important;/);
  assert.match(layoutCss, /\.mobile-bottom-controls,\s*\n\s*\.mobile-legend-pill\s*\{\s*\n\s*display:\s*none\s*!important;/);

  // Arrow-only Places toggle
  assert.match(panel, /data-places-toggle="true"/);
  assert.match(panel, /aria-label="Show places"/);
});

test('Popular places sheet starts collapsed on first load, search, neighbour switch, reset, and rotation', () => {
  const app = read('src/App.jsx');
  assert.match(app, /useState\('collapsed'\)/);
  assert.doesNotMatch(app, /setSheetPref\('expanded'\)/);
  assert.match(app, /setSheetPref\('collapsed'\)/);
  assert.match(app, /orientationchange/);
});

test('Phase 9 legend colours remain intact via shared statusColors definitions', () => {
  const legend = read('src/components/CrowdLegend.jsx');
  assert.match(legend, /buildStatusLegendGradient\('brutalist'\)/);
  assert.match(legend, /buildStatusLegendGradient\('minimal'\)/);
});

test('Phone date/time font family and weight match category label in both themes (portrait and landscape dropdown)', () => {
  const cmd = read('src/components/CommandPill.jsx');
  // Brutalist: both mobileDatetimeTextStyle and mobileCategoryTextStyle use var(--font-button) and weight 500
  const brutBlock = cmd.slice(cmd.indexOf('brutalist: {'));
  assert.match(
    brutBlock,
    /mobileDatetimeTextStyle:\s*\{[\s\S]*?fontFamily:\s*'var\(--font-button\)'[\s\S]*?fontWeight:\s*500/
  );
  assert.match(
    brutBlock,
    /mobileCategoryTextStyle:\s*\{[\s\S]*?fontFamily:\s*'var\(--font-button\)'[\s\S]*?fontWeight:\s*500/
  );
  // Minimal: both use var(--min-font-ui) and weight 600
  const minBlock = cmd.slice(cmd.indexOf('minimal: {'), cmd.indexOf('brutalist: {'));
  assert.match(
    minBlock,
    /mobileDatetimeTextStyle:\s*\{[\s\S]*?fontFamily:\s*'var\(--min-font-ui\)'[\s\S]*?fontWeight:\s*600/
  );
  assert.match(
    minBlock,
    /mobileCategoryTextStyle:\s*\{[\s\S]*?fontFamily:\s*'var\(--min-font-ui\)'[\s\S]*?fontWeight:\s*600/
  );
  // Landscape dropdown binds both date/time and category to those shared tokens
  assert.match(cmd, /fontFamily:\s*s\.mobileDatetimeTextStyle\.fontFamily/);
  assert.match(cmd, /fontWeight:\s*s\.mobileDatetimeTextStyle\.fontWeight/);
  assert.match(cmd, /fontWeight:\s*s\.mobileCategoryTextStyle\.fontWeight/);
  // Desktop topbar datetime stays on mono untouched
  assert.match(
    brutBlock,
    /topbarDatetimeTextStyle:\s*\{[\s\S]*?fontFamily:\s*'var\(--font-mono\)'/
  );
});
