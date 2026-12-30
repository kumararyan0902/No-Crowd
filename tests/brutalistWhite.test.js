import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

test('Phase 11.2 Brutalist tokens are pure white with no cream or old dark colours remaining', () => {
  const css = read('src/index.css');
  const brutStart = css.indexOf(':root[data-theme="brutalist"]');
  assert.ok(brutStart > 0);
  const brutSection = css.slice(brutStart);

  // Exact Phase 11.2 tokens
  assert.match(brutSection, /color-scheme:\s*light;/);
  assert.match(brutSection, /--page:\s*#FFFFFF;/);
  assert.match(brutSection, /--surface:\s*#FFFFFF;/);
  assert.match(brutSection, /--surface-hover:\s*#F2F2F2;/);
  assert.match(brutSection, /--cream:\s*#0A0A0A;/);
  assert.match(brutSection, /--muted:\s*#555555;/);
  assert.match(brutSection, /--line:\s*#B5B5B5;/);
  assert.match(brutSection, /--dark-text:\s*#FFFFFF;/);

  // Theme slider Brutalist uses #0A0A0A / #FFFFFF (no cream)
  assert.doesNotMatch(css, /f0e6d2|fff8e8|e8dec8|f2e8d5|d8ccb6|c9bda5|c4b89f|a8a296|5c584f/i);
  assert.doesNotMatch(brutSection, /#111113|#121214|#141417|#1a1a1e|#26262b|#0b0b0e|#f87171|#f4f4f5/i);
  // Minimal untouched dark background
  assert.match(css, /:root\[data-theme="minimal"\]\s*\{[\s\S]*?--min-page:\s*#0B0C0F;/);
});

test('Phase 11.3 Brutalist map style matches pure white palette and keeps Minimal untouched', () => {
  const map = read('src/components/CrowdMap.jsx');
  const minBlock = map.slice(map.indexOf('minimal: {'), map.indexOf('brutalist: {'));
  const brutBlock = map.slice(map.indexOf('brutalist: {'), map.indexOf('function bboxArrayToBounds'));

  assert.match(minBlock, /mapBackgroundColor:\s*"#121317"/);
  assert.match(brutBlock, /mapBackgroundColor:\s*"#FFFFFF"/);
  assert.match(brutBlock, /oceanWaterColor:\s*"#A6A6A6"/);
  assert.match(brutBlock, /inlandWaterColor:\s*"#A6A6A6"/);
  assert.match(brutBlock, /roadMajorColor:\s*"#2F2F2F"/);
  assert.match(brutBlock, /roadMinorColor:\s*"#8A8A8A"/);
  assert.match(brutBlock, /borderLineColor:\s*"#0A0A0A"/);
  assert.match(brutBlock, /neighbourLineColor:\s*"#B5B5B5"/);
  assert.match(brutBlock, /labelTextColor:\s*"#0A0A0A"/);
  assert.match(brutBlock, /labelTextHaloColor:\s*"#FFFFFF"/);
  assert.match(brutBlock, /neighbourLabelColor:\s*"#555555"/);
  assert.match(brutBlock, /neighbourLabelHaloColor:\s*"#FFFFFF"/);
  assert.match(brutBlock, /oceanAboveMask:\s*false/);
  assert.doesNotMatch(brutBlock, /f0e6d2|141417|121214/i);
});

test('Phase 11.4 syncs browser theme-color meta tag and removes cream/dark hardcodes across components', () => {
  const html = read('index.html');
  const themeCtx = read('src/theme/ThemeContext.jsx');
  assert.match(html, /<meta name="theme-color" content="#FFFFFF"/);
  assert.match(html, /theme === 'brutalist' \? '#FFFFFF' : '#0B0C0F'/);
  assert.match(themeCtx, /brutalist:\s*'#FFFFFF'/);
  assert.match(themeCtx, /minimal:\s*'#0B0C0F'/);

  for (const rel of [
    'src/components/UnifiedSearchDropdown.jsx',
    'src/components/DistrictSuggestions.jsx',
    'src/components/PlaceSearch.jsx',
    'src/components/SachetAlertBanner.jsx',
    'src/components/SuggestModal.jsx',
    'src/components/HotspotCard.jsx',
    'src/components/CommandPill.jsx',
    'src/components/PlacesPanel.jsx',
    'src/components/DateTimePicker.jsx',
    'src/components/MapCredit.jsx',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /f0e6d2|fff8e8|e8dec8|f2e8d5|d8ccb6|c9bda5|c4b89f|a8a296|3a3832|202025|1e1a12|121214|141417|5c584f/i, `Old cream/dark hex found in ${rel}`);
  }
});
