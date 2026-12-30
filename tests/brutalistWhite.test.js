import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(rootDir, rel), 'utf8');

test('Phase 11.2 Brutalist tokens keep cards/buttons #FFFFFF and use #ECEDEF glare-free background', () => {
  const css = read('src/index.css');
  const brutStart = css.indexOf(':root[data-theme="brutalist"]');
  assert.ok(brutStart > 0);
  const brutSection = css.slice(brutStart);

  assert.match(brutSection, /color-scheme:\s*light;/);
  assert.match(brutSection, /--bg-void:\s*#ECEDEF;/);
  assert.match(brutSection, /--bg-map:\s*#ECEDEF;/);
  assert.match(brutSection, /--page:\s*#ECEDEF;/);
  assert.match(brutSection, /--surface:\s*#FFFFFF;/);
  assert.match(brutSection, /--surface-hover:\s*#F2F2F2;/);
  assert.match(brutSection, /--cream:\s*#0A0A0A;/);
  assert.match(brutSection, /--muted:\s*#555555;/);
  assert.match(brutSection, /--line:\s*#B5B5B5;/);
  assert.match(brutSection, /--dark-text:\s*#FFFFFF;/);

  // Zero cream or old dark hexes left in Brutalist
  assert.doesNotMatch(css, /f0e6d2|fff8e8|e8dec8|f2e8d5|d8ccb6|c9bda5|c4b89f|a8a296|5c584f/i);
  assert.doesNotMatch(brutSection, /#111113|#121214|#141417|#1a1a1e|#26262b|#0b0b0e|#f87171|#f4f4f5/i);
  // Minimal untouched dark background
  assert.match(css, /:root\[data-theme="minimal"\]\s*\{[\s\S]*?--min-page:\s*#0B0C0F;/);
});

test('Phase 11.3 Brutalist map uses #ECEDEF land, #C5CBD3 water, #CBCED3/#7A7F87 roads, crisp rings, solid outlined sorted dots', () => {
  const map = read('src/components/CrowdMap.jsx');
  const minBlock = map.slice(map.indexOf('minimal: {'), map.indexOf('brutalist: {'));
  const brutBlock = map.slice(map.indexOf('brutalist: {'), map.indexOf('function bboxArrayToBounds'));

  // Minimal untouched
  assert.match(minBlock, /mapBackgroundColor:\s*"#121317"/);
  assert.match(minBlock, /useCrispRings:\s*false/);

  // Brutalist glare-free map colours
  assert.match(brutBlock, /mapBackgroundColor:\s*"#ECEDEF"/);
  assert.match(brutBlock, /maskFillColor:\s*"#ECEDEF"/);
  assert.match(brutBlock, /oceanWaterColor:\s*"#C5CBD3"/);
  assert.match(brutBlock, /inlandWaterColor:\s*"#C5CBD3"/);
  assert.match(brutBlock, /roadMajorColor:\s*"#7A7F87"/);
  assert.match(brutBlock, /roadMinorColor:\s*"#CBCED3"/);
  assert.match(brutBlock, /borderLineColor:\s*"#0A0A0A"/);
  assert.match(brutBlock, /labelTextColor:\s*"#0A0A0A"/);
  assert.match(brutBlock, /labelTextHaloColor:\s*"#ECEDEF"/);
  assert.match(brutBlock, /neighbourLabelColor:\s*"#555555"/);
  assert.match(brutBlock, /neighbourLabelHaloColor:\s*"#ECEDEF"/);
  assert.match(brutBlock, /oceanAboveMask:\s*false/);
  assert.match(brutBlock, /useCrispRings:\s*true/);
  assert.match(brutBlock, /smallDotStrokeWidth:\s*1/);
  assert.match(brutBlock, /largeDotStrokeWidth:\s*2/);
  assert.match(brutBlock, /dotStrokeColorOverride:\s*"#0A0A0A"/);
  assert.match(brutBlock, /dotOpacity:\s*1/);
  assert.match(brutBlock, /selectionGlowScale:\s*0/);
  assert.doesNotMatch(brutBlock, /f0e6d2|141417|121214/i);

  // Brutalist dots +0.5px larger on small dots & sorted busier-on-top
  assert.match(map, /BRUTALIST_STATUS_DOT_RADIUS[\s\S]*?9,\s*2\.0,[\s\S]*?15,\s*4\.5/);
  assert.match(map, /"circle-sort-key":\s*\["get",\s*"statusRank"\]/);
  assert.match(map, /\.sort\(\(a,\s*b\)\s*=>\s*a\.properties\.statusRank\s*-\s*b\.properties\.statusRank\)/);

  // Crisp flat-fill rings replace soft glows in Brutalist only (stronger statuses more visible)
  for (const id of [
    'brutalist-ring-calm',
    'brutalist-ring-moderate',
    'brutalist-ring-busy',
    'brutalist-ring-super-packed',
  ]) {
    assert.ok(map.includes(`"${id}"`), `Missing ring layer ${id}`);
  }
});

test('Phase 11.4 syncs browser theme-color to #ECEDEF for Brutalist and clears cream/dark hardcodes across components', () => {
  const html = read('index.html');
  const themeCtx = read('src/theme/ThemeContext.jsx');
  const app = read('src/App.jsx');
  assert.match(html, /<meta name="theme-color" content="#ECEDEF"/);
  assert.match(html, /theme === 'brutalist' \? '#ECEDEF' : '#0B0C0F'/);
  assert.match(themeCtx, /brutalist:\s*'#ECEDEF'/);
  assert.match(themeCtx, /minimal:\s*'#0B0C0F'/);
  assert.match(app, /districtBg:\s*'bg-\[var\(--bg-map\)\]'/);
  assert.doesNotMatch(app, /districtBg:\s*'bg-\[#141417\]'/);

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
