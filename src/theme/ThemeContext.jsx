import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState } from 'react';
import { THEMES, readDocumentTheme, writeStoredTheme } from './themeStorage.js';

const ThemeContext = createContext(null);

const THEME_COLORS = {
  brutalist: '#FFFFFF',
  minimal: '#0B0C0F',
};

function syncThemeColorMeta(theme) {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', THEME_COLORS[theme] || THEME_COLORS.brutalist);
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readDocumentTheme);

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    syncThemeColorMeta(theme);
  }, [theme]);

  const setTheme = useCallback((next) => {
    if (!THEMES.includes(next)) return;
    document.documentElement.setAttribute('data-theme', next);
    syncThemeColorMeta(next);
    writeStoredTheme(next);
    setThemeState(next);
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === null) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return context;
}
