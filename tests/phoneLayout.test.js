import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('phone top bar renders district name without state, date/time, detect, and opens search on name tap', () => {
  const src = read('src/components/CommandPill.jsx');

  // District name strips state on phone
  assert.match(src, /activeDistrictLabel\.split\(','\)\[0\]\.trim\(\)/);
  // One-line wrapping container so date/time only wraps when name does not fit
  assert.match(src, /flex flex-wrap items-center/);
  // Name tap opens search editing
  assert.match(src, /data-district-name-trigger="true"/);
  assert.match(src, /onClick=\{openPortraitSearchEdit\}/);
  // Date/time trigger shows short date · time format
  assert.match(src, /formatTopBarDateShort\(selectedDate\)/);
  assert.match(src, /formatTopBarTime\(selectedTime\)/);
  // Back and detect buttons keep 44px minimum tap target
  assert.match(src, /minWidth:\s*'44px',\s*minHeight:\s*'44px'/);
});

test('phone second row reuses CategoryChips with dropdown, roads toggle, suggest icon, and ThemeSlider', () => {
  const src = read('src/components/CategoryChips.jsx');

  // No longer returns null on phone width (< 1024px)
  assert.doesNotMatch(src, /if \(!isDesktop\) return null;/);
  // Renders second row marker and compact category label on phone
  assert.match(src, /data-second-row="true"/);
  assert.match(src, /isDesktop \? `Showing: \$\{activeChip\}` : activeChip/);
  // Reuses roads toggle and hint
  assert.match(src, /data-roads-toggle="true"/);
  assert.match(src, /data-roads-hint="true"/);
  // Reuses suggest icon and places ThemeSlider on the right for phone
  assert.match(src, /data-district-suggest-btn="true"/);
  assert.match(src, /<ThemeSlider placement="district-inline" \/>/);
  // 44px tap target height on phone
  assert.match(src, /const controlHeight = isDesktop \? 'var\(--chip-h\)' : '44px';/);
});

test('phone bottom uses discrete colour blocks in CrowdLegend and bounds PlacesPanel below second row', () => {
  const legendSrc = read('src/components/CrowdLegend.jsx');
  const placesSrc = read('src/components/PlacesPanel.jsx');

  // No gradient in CrowdLegend
  assert.doesNotMatch(legendSrc, /buildStatusLegendGradient/);
  assert.match(legendSrc, /data-legend-blocks="true"/);
  assert.match(legendSrc, /STATUS_COLORS\[theme\]/);
  // ThemeSlider removed from CrowdLegend (now in second row)
  assert.doesNotMatch(legendSrc, /<ThemeSlider/);

  // PlacesPanel list stays below --chips-bottom and above bottom safe area
  assert.match(placesSrc, /var\(--chips-bottom, 8\.5rem\)/);
  assert.match(placesSrc, /env\(safe-area-inset-bottom, 0px\)/);
});

test('PlaceSearch remains desktop-only so no separate search bar renders on phone', () => {
  const src = read('src/components/PlaceSearch.jsx');
  assert.match(src, /window\.innerWidth >= 1024/);
});
