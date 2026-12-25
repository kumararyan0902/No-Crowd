import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FILTER_GROUPS } from '../utils/timeProfiles';
import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    containerClass:
      'nc-layout-chips fixed overflow-visible z-20 flex items-center flex-nowrap pointer-events-auto',
    containerStyle: {
      top: 'calc(var(--edge) + var(--row-h) + var(--chip-row-gap))',
      left: 'var(--edge)',
      maxWidth: 'calc(100vw - 2 * var(--edge))',
      gap: 'var(--chip-gap)',
      fontFamily: 'var(--min-font-ui)',
    },
    chipClass:
      'inline-flex items-center justify-center shrink-0 font-medium leading-none cursor-pointer',
    chipBaseStyle: {
      height: 'var(--chip-h)',
      padding: '0 1.25rem',
      fontSize: 'var(--chip-text)',
      borderRadius: 'calc(var(--chip-h) / 2)',
    },
    chipSelectedStyle: {
      background: '#F4F4F5',
      color: 'var(--min-page)',
      border: '1px solid #FFFFFF',
      boxShadow: 'var(--min-shadow-chip-active)',
    },
    chipUnselectedStyle: {
      background: 'var(--min-surface)',
      color: 'var(--min-text)',
      border: '1px solid var(--min-border)',
      boxShadow: 'var(--min-shadow-soft)',
    },
  },
  brutalist: {
    containerClass:
      'nc-layout-chips fixed overflow-visible z-20 flex items-center flex-wrap pointer-events-auto',
    containerStyle: {
      top: 'calc(var(--edge) + var(--row-h) + var(--chip-row-gap))',
      left: 'var(--edge)',
      maxWidth: 'calc(100vw - 2 * var(--edge))',
      gap: 'var(--chip-gap)',
      paddingLeft: 0,
      paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
      fontFamily: 'var(--font-body)',
    },
    mobileContainerStyle: null,
    chipClass: 'nc-cat-chip inline-flex items-center justify-center shrink-0 cursor-pointer',
    chipBaseStyle: {},
    chipSelectedStyle: {},
    chipUnselectedStyle: {},
  },
};

export default function CategoryChips({ activeChip, onSelectChip }) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  const chipsRef = useRef(null);
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1024
  );

  useEffect(() => {
    const onResize = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useLayoutEffect(() => {
    if (!isDesktop || typeof document === 'undefined') {
      if (typeof document !== 'undefined') {
        document.documentElement.style.removeProperty('--chips-bottom');
      }
      return undefined;
    }

    let rafId = 0;
    let lastBottom = '';
    const syncChipsBottom = () => {
      const el = chipsRef.current;
      if (!el) return;
      const next = `${Math.round(el.getBoundingClientRect().bottom)}px`;
      if (next !== lastBottom) {
        lastBottom = next;
        document.documentElement.style.setProperty('--chips-bottom', next);
      }
    };

    const scheduleSync = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncChipsBottom);
    };

    syncChipsBottom();
    window.addEventListener('resize', syncChipsBottom);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && chipsRef.current
        ? new ResizeObserver(() => syncChipsBottom())
        : null;
    if (resizeObserver && chipsRef.current) {
      resizeObserver.observe(chipsRef.current);
    }

    const styleObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => scheduleSync())
        : null;
    styleObserver?.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style'],
    });

    document.fonts?.ready?.then(() => {
      syncChipsBottom();
    });

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncChipsBottom);
      resizeObserver?.disconnect();
      styleObserver?.disconnect();
      document.documentElement.style.removeProperty('--chips-bottom');
    };
  }, [isDesktop]);

  if (!isDesktop) return null;

  return (
    <div
      ref={chipsRef}
      role="tablist"
      aria-label="Place categories"
      className={s.containerClass}
      style={s.containerStyle}
    >
      {FILTER_GROUPS.map((group) => {
        const isSelected = activeChip === group;
        return (
          <button
            key={group}
            type="button"
            role="tab"
            data-surface=""
            aria-selected={isSelected}
            onClick={() => onSelectChip(group)}
            className={s.chipClass}
            style={{
              '--i': 1,
              ...s.chipBaseStyle,
              ...(isSelected ? s.chipSelectedStyle : s.chipUnselectedStyle),
            }}
          >
            {group}
          </button>
        );
      })}
    </div>
  );
}
