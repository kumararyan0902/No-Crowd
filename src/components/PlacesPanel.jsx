import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import {
  buildPlacesList,
  countPlacesByTab,
  normalizePlaceQuery,
} from '../utils/placesList.js';
import { CHIP_GROUPS } from '../utils/timeProfiles.js';
import { getStatusChipStyle } from '../utils/statusColors';
import { useTheme } from '../theme/ThemeContext.jsx';

const PANEL_TABS = CHIP_GROUPS; // ['Sights', 'Markets', 'Travel']

const STYLES = {
  minimal: {
    levelPillStyles: {
      'Super Packed': getStatusChipStyle('Super Packed', 'minimal'),
      Busy: getStatusChipStyle('Busy', 'minimal'),
      Moderate: getStatusChipStyle('Moderate', 'minimal'),
      Calm: getStatusChipStyle('Calm', 'minimal'),
    },
    rowBaseClass:
      'w-[calc(100%+0.75rem)] flex items-center justify-between gap-[0.5rem] px-[0.375rem] -mx-[0.375rem] rounded-[0.5rem] hover:bg-white/[0.06] text-left cursor-pointer bg-transparent border-none transition-colors duration-150',
    rowDesktopPyClass: 'py-[0.3125rem]',
    rowNameBaseClass: 'font-normal text-[#E8E9EC] truncate min-w-0 leading-snug',
    rowNameStyle: { fontSize: 'var(--min-card-row, var(--card-row))' },
    rowPillClass: '',
    rowPillStyle: {
      borderRadius: '0.375rem',
      padding: '0.1875rem 0.5rem',
      fontSize: 'var(--tag-text)',
      fontWeight: 600,
      lineHeight: 1.25,
      border: 'none',
      boxShadow: 'var(--min-shadow-none)',
      flexShrink: 0,
    },
    mutedBaseClass: 'text-[var(--min-text-2)] m-0 leading-snug',
    mutedStyle: { fontSize: 'var(--card-muted)' },
    footnoteBaseClass: 'mb-0 text-[var(--min-text-3)] leading-snug',
    footnoteStyle: {
      fontFamily: 'var(--font-serif)',
      fontStyle: 'italic',
      fontSize: 'var(--card-footnote)',
    },
    mobileRowDividerColor: 'transparent',
  },
  brutalist: {
    levelPillStyles: {
      'Super Packed': getStatusChipStyle('Super Packed', 'brutalist'),
      Busy: getStatusChipStyle('Busy', 'brutalist'),
      Moderate: getStatusChipStyle('Moderate', 'brutalist'),
      Calm: getStatusChipStyle('Calm', 'brutalist'),
    },
    rowBaseClass:
      'nc-panel-row w-[calc(100%+0.75rem)] flex items-center justify-between gap-[0.5rem] px-[0.375rem] -mx-[0.375rem] rounded-none text-left cursor-pointer bg-transparent border-none transition-colors',
    rowDesktopPyClass: 'py-[0.3125rem]',
    rowNameBaseClass: 'font-medium min-w-0 leading-snug',
    rowNameStyle: { fontFamily: 'var(--font-body)', fontSize: 'var(--card-row)' },
    rowPillClass: 'nc-font-button',
    rowPillStyle: {
      borderRadius: 0,
      padding: '0.1875rem 0.5rem',
      fontSize: 'var(--tag-text)',
      letterSpacing: '0.03125rem',
      lineHeight: 1.25,
      boxShadow: '0 0 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
      flexShrink: 0,
    },
    mutedBaseClass: 'text-[var(--muted)] m-0 leading-snug',
    mutedStyle: { fontFamily: 'var(--font-body)', fontSize: 'var(--card-muted)' },
    footnoteBaseClass: 'mb-0 text-[var(--muted)] leading-snug',
    footnoteStyle: {
      fontFamily: 'var(--font-serif)',
      fontStyle: 'italic',
      fontSize: 'var(--card-footnote)',
    },
    mobileRowDividerColor: 'var(--line)',
  },
};

function PanelRow({ spot, isMobileSheet, onSelectPlace }) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const pillStyle = s.levelPillStyles[spot.level] || s.levelPillStyles.Calm;
  return (
    <button
      type="button"
      onClick={() => onSelectPlace?.(spot)}
      className={`${s.rowBaseClass} ${isMobileSheet ? 'min-h-[2.75rem] py-[0.5rem]' : s.rowDesktopPyClass}`}
    >
      <span className={s.rowNameBaseClass} style={s.rowNameStyle}>
        {spot.place_name}
      </span>
      <span
        data-surface=""
        className={s.rowPillClass}
        style={{
          '--i': 3,
          background: pillStyle.background,
          color: pillStyle.color,
          ...s.rowPillStyle,
          ...(pillStyle.border ? { border: pillStyle.border } : {}),
        }}
      >
        {spot.level}
      </span>
    </button>
  );
}

function getInitialTab(activeChip) {
  return activeChip === 'Markets' || activeChip === 'Travel' ? activeChip : 'Sights';
}

export default function PlacesPanel({
  districtKey = '',
  timeScoredHotspots,
  activeChip,
  onSelectPlace,
  isSheetHidden = false,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  const [isOpen, setIsOpen] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [animState, setAnimState] = useState('closed');
  const [selectedTab, setSelectedTab] = useState(() => getInitialTab(activeChip));
  const [searchQuery, setSearchQuery] = useState('');
  const [isMobileSheet, setIsMobileSheet] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const buttonRef = useRef(null);
  const listId = useId();

  useEffect(() => {
    const onResize = () => setIsMobileSheet(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  // Closed by default and closed again whenever the district changes; clears search
  useEffect(() => {
    setIsOpen(false);
    setSearchQuery('');
  }, [districtKey]);

  // Reset search when closed; choose initial tab when opening
  useEffect(() => {
    if (isOpen) {
      setSelectedTab(getInitialTab(activeChip));
    } else {
      setSearchQuery('');
    }
  }, [isOpen, activeChip]);

  // Desktop slide animation lifecycle (transform & opacity only, 250ms)
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    if (isOpen) {
      setIsMounted(true);
      if (reduced || isMobileSheet) {
        setAnimState('open');
        return undefined;
      }
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setAnimState('open'));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    if (!isMounted) return undefined;
    if (reduced || isMobileSheet) {
      setAnimState('closed');
      setIsMounted(false);
      return undefined;
    }
    setAnimState('closing');
    const timer = setTimeout(() => {
      setAnimState('closed');
      setIsMounted(false);
    }, 250);
    return () => clearTimeout(timer);
  }, [isOpen, isMounted, isMobileSheet]);

  useEffect(() => {
    const onCloseMenus = (e) => {
      if (e?.detail?.source !== 'places-panel') {
        setIsOpen(false);
      }
    };
    window.addEventListener('nocrowd:close-menus', onCloseMenus);
    return () => window.removeEventListener('nocrowd:close-menus', onCloseMenus);
  }, []);

  // Escape closes the list
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty('--mobile-sheet-height', '0px');
    }
  }, [isMobileSheet, isOpen, isSheetHidden]);

  const hasSearch = Boolean(normalizePlaceQuery(searchQuery));
  const tabCounts = useMemo(
    () => countPlacesByTab(timeScoredHotspots, PANEL_TABS, searchQuery),
    [timeScoredHotspots, searchQuery]
  );
  const places = useMemo(
    () => buildPlacesList(timeScoredHotspots, selectedTab, searchQuery),
    [timeScoredHotspots, selectedTab, searchQuery]
  );

  const isBrutalist = theme === 'brutalist';

  const buttonStyle = isBrutalist
    ? {
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: 'var(--cream)',
        boxShadow: '0.1875rem 0.1875rem 0 0 var(--cream)',
      }
    : {
        background: 'var(--min-control-bg)',
        border: '1px solid var(--min-control-border)',
        borderRadius: '0.5rem',
        color: 'var(--min-text)',
        boxShadow: 'var(--min-control-shadow)',
      };

  const panelStyle = isBrutalist
    ? {
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: 'var(--dark-text)',
        boxShadow: '0.25rem 0.25rem 0 0 var(--cream)',
      }
    : {
        background: 'var(--min-panel-bg, #121317)',
        border: '1px solid var(--min-control-border, rgba(255,255,255,0.12))',
        borderRadius: '0.75rem',
        color: 'var(--min-text, #F4F4F5)',
        boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
      };

  const searchBoxStyle = isBrutalist
    ? {
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: 'var(--cream)',
        fontFamily: 'var(--font-body)',
      }
    : {
        background: 'rgba(255, 255, 255, 0.05)',
        border: '1px solid var(--min-control-border, rgba(255,255,255,0.14))',
        borderRadius: '0.5rem',
        color: 'var(--min-text, #F4F4F5)',
        fontFamily: 'var(--min-font-ui)',
      };

  const tabIdleStyle = isBrutalist
    ? {
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: '#0A0A0A',
        fontFamily: 'var(--font-button)',
        fontWeight: 600,
        letterSpacing: 'normal',
        textShadow: 'none',
        WebkitTextStroke: '0',
      }
    : {
        background: 'rgba(255, 255, 255, 0.04)',
        border: '1px solid var(--min-border, rgba(255,255,255,0.1))',
        borderRadius: '0.5rem',
        color: 'var(--min-text-2)',
        fontFamily: 'var(--min-font-ui)',
      };

  const tabActiveStyle = isBrutalist
    ? {
        background: 'var(--cream)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: '#FFFFFF',
        fontFamily: 'var(--font-button)',
        fontWeight: 600,
        letterSpacing: 'normal',
        textShadow: 'none',
        WebkitTextStroke: '0',
      }
    : {
        background: '#F4F4F5',
        border: '1px solid #F4F4F5',
        borderRadius: '0.5rem',
        color: '#0B0C0F',
        fontFamily: 'var(--min-font-ui)',
      };

  const handleRowSelect = (spot) => {
    onSelectPlace?.(spot);
    if (isMobileSheet) {
      setIsOpen(false);
    }
  };

  if (isMobileSheet && isSheetHidden) {
    return null;
  }

  const renderToggleIcon = () => {
    if (isMobileSheet) {
      return !isOpen ? (
        <ChevronUp size={20} strokeWidth={2} aria-hidden="true" />
      ) : (
        <ChevronDown size={20} strokeWidth={2} aria-hidden="true" />
      );
    }
    // Desktop: closed points left, open points right
    return isOpen ? (
      <ChevronRight size={20} strokeWidth={2} aria-hidden="true" />
    ) : (
      <ChevronLeft size={20} strokeWidth={2} aria-hidden="true" />
    );
  };

  const desktopArrowTop =
    'calc(var(--edge) + (var(--row-h) - var(--toggle-h)) / 2 + var(--toggle-h) + 0.5rem)';

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-places-toggle="true"
        data-surface=""
        aria-label="Show places"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        onClick={() => {
          setIsOpen((prev) => {
            const next = !prev;
            if (next && typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('nocrowd:close-menus', { detail: { source: 'places-panel' } })
              );
            }
            return next;
          });
        }}
        className="fixed z-25 pointer-events-auto flex items-center justify-center cursor-pointer"
        style={{
          ...buttonStyle,
          boxSizing: 'border-box',
          width: '2.75rem',
          height: '2.75rem',
          minWidth: '2.75rem',
          minHeight: '2.75rem',
          padding: 0,
          ...(isMobileSheet
            ? {
                right: 'max(var(--edge), env(safe-area-inset-right, 0px))',
                bottom: 'max(var(--edge), env(safe-area-inset-bottom, 0px))',
              }
            : {
                right: 'var(--edge)',
                top: desktopArrowTop,
              }),
        }}
      >
        {renderToggleIcon()}
      </button>

      {isMounted && (
        <div
          id={listId}
          role="region"
          aria-label="Places list"
          data-surface="side-card"
          data-state={animState}
          className={`pointer-events-auto flex flex-col overflow-hidden ${
            isMobileSheet ? '' : 'places-panel-desktop'
          }`.trim()}
          style={{
            ...panelStyle,
            position: 'fixed',
            zIndex: 25,
            maxHeight: isMobileSheet
              ? 'min(60vh, calc(100dvh - var(--chips-bottom, 8.5rem) - max(var(--edge), env(safe-area-inset-bottom, 0px)) - 4.5rem))'
              : 'min(60vh, calc(100dvh - var(--edge) - (var(--row-h) - var(--toggle-h)) / 2 - var(--toggle-h) - var(--legend-bottom) - 4rem))',
            ...(isMobileSheet
              ? {
                  right: 'max(var(--edge), env(safe-area-inset-right, 0px))',
                  bottom: 'calc(max(var(--edge), env(safe-area-inset-bottom, 0px)) + 3.25rem)',
                  width: 'min(20rem, calc(100vw - 2 * var(--edge)))',
                }
              : {
                  right: 'calc(var(--edge) + 2.75rem + 0.5rem)',
                  top: desktopArrowTop,
                  width: '18.5rem',
                }),
          }}
        >
          {/* Top search input (never auto-focused on phone) */}
          <div className="px-[0.875rem] pt-[0.75rem] flex flex-col gap-2 shrink-0">
            <div
              className="flex items-center gap-2 px-2.5 h-[2.5rem]"
              style={searchBoxStyle}
            >
              <Search size={15} strokeWidth={2} className="shrink-0 opacity-65" aria-hidden="true" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search places"
                aria-label="Search places"
                autoComplete="off"
                data-places-search="true"
                className="flex-1 min-w-0 bg-transparent border-none outline-none text-[0.8125rem]"
                style={{ color: 'inherit' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  data-places-search-clear="true"
                  onClick={() => setSearchQuery('')}
                  className="inline-flex items-center justify-center p-1 bg-transparent border-none cursor-pointer opacity-75 hover:opacity-100"
                  style={{ color: 'inherit' }}
                >
                  <X size={14} strokeWidth={2.5} aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Three equal category buttons (local state only — does not change map dots) */}
            <div
              role="tablist"
              aria-label="Places list category"
              className="grid grid-cols-3 gap-1.5"
            >
              {PANEL_TABS.map((tab) => {
                const isSelected = selectedTab === tab;
                const count = tabCounts[tab] ?? 0;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-places-tab={tab}
                    onClick={() => setSelectedTab(tab)}
                    className="min-h-[2.25rem] px-1.5 text-[0.75rem] font-semibold cursor-pointer inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    style={isSelected ? tabActiveStyle : tabIdleStyle}
                  >
                    <span>{tab}</span>
                    {hasSearch && (
                      <span
                        data-places-tab-count={tab}
                        className="text-[0.6875rem] opacity-75 tabular-nums"
                      >
                        ({count})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="overflow-y-auto px-[0.875rem] py-[0.75rem] flex flex-col flex-1 min-h-0"
            style={{
              overscrollBehavior: 'contain',
              gap: isMobileSheet ? 0 : 'var(--card-row-gap)',
            }}
          >
            {places.length === 0 ? (
              <p className={s.mutedBaseClass} style={s.mutedStyle}>
                {hasSearch ? 'No places found' : 'No places here yet'}
              </p>
            ) : (
              places.map((spot, idx) => (
                <div key={spot.id}>
                  {isMobileSheet && idx > 0 && (
                    <div
                      aria-hidden="true"
                      style={{ height: 0, borderTop: `1px solid ${s.mobileRowDividerColor}` }}
                    />
                  )}
                  <PanelRow
                    spot={spot}
                    isMobileSheet={isMobileSheet}
                    onSelectPlace={handleRowSelect}
                  />
                </div>
              ))
            )}

            <p
              className={s.footnoteBaseClass}
              style={{ ...s.footnoteStyle, marginTop: '0.5rem' }}
            >
              Expected, not a live count
            </p>
          </div>
        </div>
      )}
    </>
  );
}
