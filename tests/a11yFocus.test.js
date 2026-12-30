import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('PlacesPanel marks collapsed scroll region inert and moves focus out before hiding', () => {
  const src = read('src/components/PlacesPanel.jsx');
  assert.match(src, /aria-hidden=\{sheetState === 'collapsed'\}\s*\n\s*inert=\{sheetState === 'collapsed'\}/);
  assert.match(src, /sheetScrollRef\.current\?\.contains\(document\.activeElement\)/);
  assert.match(src, /sheetToggleRef\.current\?\.focus\(\)/);
  assert.match(src, /aria-controls=\{mobileScrollId\}/);
  const sheetStateDecl = src.indexOf('const sheetState =');
  const focusEffectIdx = src.indexOf('sheetScrollRef.current?.contains(document.activeElement)');
  assert.ok(
    sheetStateDecl > 0 && focusEffectIdx > sheetStateDecl,
    'PlacesPanel focus-move effect must be declared after sheetState to avoid TDZ'
  );
});

test('MapCredit puts trigger before popover in DOM order and prevents Escape from re-opening on focus', () => {
  const src = read('src/components/MapCredit.jsx');
  const triggerIdx = src.indexOf('data-about-trigger="true"');
  const popoverIdx = src.indexOf('className="map-credit-popover map-credit-popover--about"');
  assert.ok(triggerIdx > 0 && popoverIdx > 0, 'Expected trigger and popover in MapCredit.jsx');
  assert.ok(triggerIdx < popoverIdx, 'About trigger button must appear before popover for forward Tab order');
  assert.match(src, /suppressFocusOpenRef/);
  assert.match(src, /aria-hidden=\{!isOpen\}/);
  assert.match(src, /inert=\{!isOpen\}/);
  assert.match(src, /if \(suppressFocusOpenRef\.current\)/);
});

test('DateTimePicker marks all 3 dialogs inert/aria-hidden when closing and guards Escape/outside listeners', () => {
  const src = read('src/components/DateTimePicker.jsx');
  const dialogMatches = src.match(/role="dialog"/g) || [];
  const hiddenMatches = src.match(/aria-hidden=\{!isOpen\}/g) || [];
  const inertMatches = src.match(/inert=\{!isOpen\}/g) || [];
  assert.equal(dialogMatches.length, 3, 'Expected 3 DateTimePicker dialog mounts');
  assert.equal(hiddenMatches.length, 3, 'All 3 DateTimePicker dialogs must set aria-hidden={!isOpen}');
  assert.equal(inertMatches.length, 3, 'All 3 DateTimePicker dialogs must set inert={!isOpen}');
  assert.match(src, /if \(!isOpen\) return undefined;[\s\S]*?handleEscapeCapture/);
  assert.match(src, /\}, \[isOpen, onClose\]\);/);
  assert.match(src, /onClose\(\{ restoreFocus: true \}\)/);
  assert.match(src, /onClose\(\{ restoreFocus: false \}\)/);
  assert.doesNotMatch(src, /onClose\(\)/, 'All DateTimePicker onClose calls should specify restoreFocus explicitly');
});

test('CommandPill restores picker focus to the opening trigger and sets aria-hidden + inert on category menus', () => {
  const src = read('src/components/CommandPill.jsx');
  const closePickerMatches = src.match(/onClose=\{closePicker\}/g) || [];
  assert.equal(closePickerMatches.length, 3, 'All DateTimePicker mounts (shared mobile + 2 desktop) must use closePicker');
  assert.match(src, /lastPickerTriggerRef/);
  assert.match(src, /const togglePicker = \(triggerRef\)/);
  const catMenuHidden = src.match(/aria-label="Place categories"[\s\S]*?aria-hidden=\{!isCategoryOpen\}[\s\S]*?inert=\{!isCategoryOpen\}/g) || [];
  assert.equal(catMenuHidden.length, 2, 'Both mobile category menus must set aria-hidden and inert');
  // Focus returns before hiding on Escape inside category menu
  const escIdx = src.indexOf('categoryTriggerRef.current?.focus();\n      setIsCategoryOpen(false);');
  const escIdxCrlf = src.indexOf('categoryTriggerRef.current?.focus();\r\n      setIsCategoryOpen(false);');
  assert.ok(escIdx !== -1 || escIdxCrlf !== -1, 'Category Escape must return focus before closing');
  // District recent Escape keeps focus on combobox input via state
  assert.match(src, /isDistrictRecentDismissed/);
  const districtEscMatch = src.match(/if \(showDistrictRecent\) \{[\s\S]*?setIsDistrictRecentDismissed\(true\);/);
  assert.ok(districtEscMatch, 'District recent Escape must dismiss without blurring the input');
});

test('PlaceSearch and UnifiedSearchDropdown keep focus on Escape and pair aria-hidden with inert', () => {
  const unifiedSrc = read('src/components/UnifiedSearchDropdown.jsx');
  assert.match(unifiedSrc, /aria-hidden=\{!isOpen\}\s*\n\s*inert=\{!isOpen\}/);

  const placeSrc = read('src/components/PlaceSearch.jsx');
  assert.match(placeSrc, /aria-hidden=\{!isOpen\}\s*\n\s*inert=\{!isOpen\}/);
  assert.match(placeSrc, /recentDismissed/);
  const escBlock = placeSrc.match(/if \(e\.key === 'Escape'\) \{[\s\S]*?return;\s*\}/);
  assert.ok(escBlock, 'Expected Escape handler in PlaceSearch.jsx');
  assert.doesNotMatch(escBlock[0], /blur\(/, 'PlaceSearch Escape must keep focus on the combobox input');
});

test('No element in src/ uses aria-hidden={...} dynamically without a matching inert attribute nearby', () => {
  const dir = path.join(root, 'src', 'components');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsx'));
  for (const file of files) {
    const content = fs.readFileSync(path.join(dir, file), 'utf8');
    const lines = content.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/aria-hidden=\{/.test(line)) {
        const nearby = lines.slice(Math.max(0, idx - 3), Math.min(lines.length, idx + 4)).join('\n');
        assert.match(
          nearby,
          /inert=/,
          `${file}:${idx + 1} has dynamic aria-hidden without inert nearby`
        );
      }
    });
  }
});
