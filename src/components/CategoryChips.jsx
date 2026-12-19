import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CHIP_GROUPS } from '../utils/timeProfiles';
import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    containerClass:
      'mobile-chips-row fixed left-0 right-0 px-[12px] overflow-x-auto no-scrollbar lg:overflow-visible lg:right-auto lg:left-[20px] lg:px-0 top-[calc(111px+env(safe-area-inset-top,0px))] lg:top-[78px] z-20 flex items-center gap-[8px] flex-nowrap pointer-events-auto',
    containerStyle: {
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))',
      paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
    },
    chipClass:
      'h-[44px] min-w-[44px] px-[18px] text-[14px] lg:h-[34px] lg:min-w-0 lg:px-[15px] lg:text-[13px] shrink-0 rounded-full font-medium leading-none cursor-pointer transition-all',
    chipSelectedStyle: {
      background: '#F4F4F5',
      color: '#0E0E10',
      border: '1px solid #FFFFFF',
      boxShadow: '0 2px 10px rgba(0, 0, 0, 0.40)',
    },
    chipUnselectedStyle: {
      background: '#19191D',
      color: '#E4E4E7',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow: '0 6px 16px rgba(0, 0, 0, 0.45)',
    },
  },
  brutalist: {
    containerClass:
      'fixed overflow-visible z-20 flex items-center gap-[12px] flex-wrap pointer-events-auto',
    containerStyle: {
      top: 'calc(var(--topbar-bottom, 68px) + 16px)',
      left: 'var(--topbar-left, 20px)',
      maxWidth: 'calc(100vw - 24px)',
      paddingLeft: 0,
      paddingRight: 'max(12px, env(safe-area-inset-right, 0px))',
      fontFamily: 'var(--font-body)',
    },
    chipClass: 'nc-cat-chip inline-flex items-center justify-center shrink-0 cursor-pointer',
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

  if (theme === 'brutalist' && !isDesktop) return null;

  return (
    <div
      ref={chipsRef}
      role="tablist"
      aria-label="Place categories"
      className={s.containerClass}
      style={s.containerStyle}
    >
      {CHIP_GROUPS.map((group) => {
        const isSelected = activeChip === group;
        return (
          <button
            key={group}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onSelectChip(group)}
            className={s.chipClass}
            style={isSelected ? s.chipSelectedStyle : s.chipUnselectedStyle}
          >
            {group}
          </button>
        );
      })}
    </div>
  );
}
