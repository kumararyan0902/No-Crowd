export const THEMES = ['minimal', 'brutalist'];
export const DEFAULT_THEME = 'brutalist'; // default theme (final)
export const THEME_STORAGE_KEY = 'nocrowd-theme';

export function normalizeTheme(value) {
  return THEMES.includes(value) ? value : DEFAULT_THEME;
}

export function readStoredTheme() {
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeStoredTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // storage unavailable: the choice lasts until the page is closed
  }
}

export function readDocumentTheme() {
  const value = document.documentElement.getAttribute('data-theme');
  return THEMES.includes(value) ? value : readStoredTheme();
}
