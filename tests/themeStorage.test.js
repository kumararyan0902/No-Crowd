import test from 'node:test';
import assert from 'node:assert/strict';
import {
  THEMES,
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  normalizeTheme,
  readStoredTheme,
  writeStoredTheme,
} from '../src/theme/themeStorage.js';

test('THEMES lists exactly minimal and brutalist', () => {
  assert.deepEqual(THEMES, ['minimal', 'brutalist']);
});

test('DEFAULT_THEME is one of THEMES', () => {
  assert.ok(THEMES.includes(DEFAULT_THEME));
});

test('THEME_STORAGE_KEY is nocrowd-theme', () => {
  assert.equal(THEME_STORAGE_KEY, 'nocrowd-theme');
});

test('normalizeTheme keeps valid values', () => {
  assert.equal(normalizeTheme('minimal'), 'minimal');
  assert.equal(normalizeTheme('brutalist'), 'brutalist');
});

test('normalizeTheme falls back to DEFAULT_THEME for anything else', () => {
  for (const bad of [null, undefined, '', 'Brutalist', 'MINIMAL', 'dark', 'brutal', 123, {}, []]) {
    assert.equal(normalizeTheme(bad), DEFAULT_THEME);
  }
});

test('readStoredTheme returns DEFAULT_THEME when there is no window', () => {
  // Node has no window, so the try/catch path runs
  assert.equal(readStoredTheme(), DEFAULT_THEME);
});

test('writeStoredTheme does not throw when there is no window', () => {
  assert.doesNotThrow(() => writeStoredTheme('minimal'));
});
