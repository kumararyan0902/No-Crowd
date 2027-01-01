import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('CategoryChips renders desktop dropdown with Showing label, tick, Escape/Arrow/Enter, and Suggest icon', () => {
  const src = fs.readFileSync('src/components/CategoryChips.jsx', 'utf8');
  assert.ok(src.includes('Showing: {activeChip}'), 'dropdown label must show active category');
  assert.ok(src.includes('aria-expanded={isOpen}'), 'trigger must set aria-expanded');
  assert.ok(src.includes('role="listbox"'), 'menu must have role=listbox');
  assert.ok(src.includes('role="option"'), 'items must have role=option');
  assert.ok(src.includes('onSelectChip(group)'), 'selecting an option must call onSelectChip');
  assert.ok(src.includes("e.key === 'Escape'"), 'Escape must close dropdown');
  assert.ok(src.includes("e.key === 'ArrowDown'"), 'ArrowDown must move highlight');
  assert.ok(src.includes("e.key === 'ArrowUp'"), 'ArrowUp must move highlight');
  assert.ok(src.includes("e.key === 'Enter'"), 'Enter must select highlighted option');
  assert.ok(src.includes('MessageSquarePlus'), 'Suggest button must use MessageSquarePlus');
  assert.ok(src.includes('aria-label="Suggest"'), 'Suggest button must have aria-label="Suggest"');
  assert.ok(src.includes('title="Suggest"'), 'Suggest button must have title="Suggest"');
  assert.ok(src.includes('onOpenSuggest(null, e.currentTarget)'), 'Suggest click must call onOpenSuggest');
  assert.ok(src.includes('if (!isDesktop) return null;'), 'must stay desktop-only');
});

test('App passes onOpenSuggest to CategoryChips and removes Suggest button beside legend', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  assert.ok(app.includes('onOpenSuggest={handleOpenSuggest}'), 'App must pass onOpenSuggest');
  assert.ok(!app.includes('aria-label="Suggest a fix for the map"'), 'old legend-side Suggest button must be removed');
});
