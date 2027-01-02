import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('CategoryChips renders Roads on/off toggle with aria-pressed and gated hint', () => {
  const chips = fs.readFileSync('src/components/CategoryChips.jsx', 'utf8');
  assert.ok(chips.includes('data-roads-toggle="true"'), 'must render Roads toggle');
  assert.ok(chips.includes('aria-pressed={roadsOn}'), 'must set aria-pressed');
  assert.ok(!chips.includes('data-roads-dropdown="true"'), 'Roads dropdown must be removed');
  assert.ok(chips.includes('const showHint = roadsReady && !roadsOn && !hintDismissed;'), 'hint must require roadsReady && !roadsOn && !hintDismissed');
  assert.ok(chips.includes('Turn on roads to see traffic'), 'must include hint copy');
  assert.ok(chips.includes('roadHintDismissedForSession'), 'hint must dismiss for session');
});

test('CrowdMap loads roads while off, ignores stale district results, and hides badge when off', () => {
  const map = fs.readFileSync('src/components/CrowdMap.jsx', 'utf8');
  assert.ok(!map.includes('roadLevelFilter'), 'roadLevelFilter import must be removed');
  assert.ok(map.includes('const roadsChipOverride = isDesktopRoads ? "All" : activeChip;'), 'must load roads regardless of toggle on desktop');
  assert.ok(map.includes('onRoadsReadyChangeRef.current?.(false);'), 'must reset roadsReady before load');
  assert.ok(map.includes('onRoadsReadyChangeRef.current?.(true);'), 'must set roadsReady true after ensureEstimatedRoads');
  assert.ok(map.includes('if (estimatedLoadTokenRef.current !== token || res?.stale) return;'), 'must ignore stale district results');
  assert.ok(map.includes('{shouldShowEstimatedTraffic && (!isDesktopRoads || roadsOn) && ('), 'must hide Estimated traffic badge when roads are off');
});

test('roadLevelFilter.js is deleted', () => {
  assert.equal(fs.existsSync('src/utils/roadLevelFilter.js'), false);
});
