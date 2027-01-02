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

test('phone bottom uses joined colour-block legend aligned with PlacesPanel button and bounded below second row', () => {
  const legendSrc = read('src/components/CrowdLegend.jsx');
  const placesSrc = read('src/components/PlacesPanel.jsx');
  const layoutCss = read('src/styles/layout.css');
  const indexCss = read('src/index.css');

  // Uses shared joined colour-block bar (Calm ... bar ... Packed), compact fit-content on phone
  assert.match(legendSrc, /buildStatusLegendGradient\(theme\)/);
  assert.match(legendSrc, /data-legend-bar="true"/);
  assert.match(legendSrc, />Calm</);
  assert.match(legendSrc, />Packed</);
  assert.match(legendSrc, /width:\s*'fit-content'/);
  assert.match(legendSrc, /padding:\s*'0 12px'/);
  assert.match(legendSrc, /gap:\s*isMobile \? '12px'/);
  assert.doesNotMatch(legendSrc, /label:\s*'Mod'/);
  assert.doesNotMatch(legendSrc, /label:\s*'Packed'/);
  // ThemeSlider removed from CrowdLegend (now in second row)
  assert.doesNotMatch(legendSrc, /<ThemeSlider/);

  // Same 2.75rem (44px) height and same bottom safe-area position as PlacesPanel toggle button
  assert.match(legendSrc, /height:\s*'2\.75rem'/);
  assert.match(legendSrc, /bottom:\s*'max\(var\(--edge\), env\(safe-area-inset-bottom, 0px\)\)'/);
  assert.match(placesSrc, /height:\s*'2\.75rem'/);
  assert.match(placesSrc, /bottom:\s*'max\(var\(--edge\), env\(safe-area-inset-bottom, 0px\)\)'/);
  // No !important or extra padding-bottom overriding phone legend bottom position
  assert.doesNotMatch(layoutCss, /\.mobile-bottom-controls\s*\{[^}]*!important/);
  assert.doesNotMatch(indexCss, /\.mobile-bottom-controls\s*\{[^}]*padding-bottom:/);

  // PlacesPanel list stays below --chips-bottom and above bottom safe area
  assert.match(placesSrc, /var\(--chips-bottom, 8\.5rem\)/);
  assert.match(placesSrc, /env\(safe-area-inset-bottom, 0px\)/);
});

test('roads toggle off stays off on both themes and phone width after switching theme', () => {
  const mapSrc = read('src/components/CrowdMap.jsx');

  // Phone width must respect roadsOn toggle (no !isDesktopRoads bypass forcing roads on)
  assert.doesNotMatch(mapSrc, /!isDesktopRoads \|\| roadsOnRef\.current/);
  assert.doesNotMatch(mapSrc, /!isDesktopRoads \|\| roadsOn\b/);

  // applyMapTheme ends with syncRoadsVisibility(map)
  assert.match(mapSrc, /syncRoadsVisibility\(map\);\s*\n\s*\};\s*\n\s*\n\s*const enforceLayerOrderRef/);

  // Theme switch effect calls applyEstimatedRoadTheme with Boolean(roadsOnRef.current) then syncRoadsVisibility(map)
  assert.match(
    mapSrc,
    /applyEstimatedRoadTheme\(map, theme, \{\s*\n\s*mapBackgroundColor: activeBg,\s*\n\s*visible: Boolean\(roadsOnRef\.current\),\s*\n\s*\}\);\s*\n\s*syncRoadsVisibility\(map\);/
  );
});

test('roads toggle off hides all live and estimated layers even when switching theme', async () => {
  const { applyRoadsVisibility, TRAFFIC_LAYER_IDS } = await import('../src/utils/trafficLayer.js');
  const { ESTIMATED_TRAFFIC_LAYER_IDS, applyEstimatedRoadTheme } = await import('../src/utils/roadEstimate.js');

  const visibility = new Map();
  const layers = new Set([...TRAFFIC_LAYER_IDS, ...ESTIMATED_TRAFFIC_LAYER_IDS]);
  const mockMap = {
    getLayer: (id) => layers.has(id),
    setLayoutProperty: (id, prop, val) => {
      if (prop === 'visibility') visibility.set(id, val);
    },
    setPaintProperty: () => {},
  };

  // Simulate switching theme to brutalist while toggle is off, then syncing visibility last
  applyEstimatedRoadTheme(mockMap, 'brutalist', { visible: false });
  applyRoadsVisibility(mockMap, false, {
    showLive: true,
    showEstimated: true,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });

  for (const id of [...TRAFFIC_LAYER_IDS, ...ESTIMATED_TRAFFIC_LAYER_IDS]) {
    assert.equal(visibility.get(id), 'none', `Layer ${id} must remain hidden when roads toggle is off`);
  }

  // Even if something tried to set estimated visible during theme switch, applyRoadsVisibility enforces off
  applyEstimatedRoadTheme(mockMap, 'minimal', { visible: true });
  applyRoadsVisibility(mockMap, false, {
    showLive: true,
    showEstimated: true,
    estimatedLayerIds: ESTIMATED_TRAFFIC_LAYER_IDS,
  });

  for (const id of [...TRAFFIC_LAYER_IDS, ...ESTIMATED_TRAFFIC_LAYER_IDS]) {
    assert.equal(visibility.get(id), 'none', `Layer ${id} must stay hidden after minimal theme switch`);
  }
});

test('PlaceSearch remains desktop-only so no separate search bar renders on phone', () => {
  const src = read('src/components/PlaceSearch.jsx');
  assert.match(src, /window\.innerWidth >= 1024/);
});
