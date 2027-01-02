import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { buildPlacesList } from '../utils/placesList.js';
import { getStatusChipStyle } from '../utils/statusColors';
import { useTheme } from '../theme/ThemeContext.jsx';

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
    footnoteStyle: { fontSize: 'var(--card-footnote)' },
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

  // Closed by default and closed again whenever the district changes
  useEffect(() => {
    setIsOpen(false);
  }, [districtKey]);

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

  const places = useMemo(
    () => buildPlacesList(timeScoredHotspots, activeChip),
    [timeScoredHotspots, activeChip]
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

  const handleRowSelect = (spot) => {
    onSelectPlace?.(spot);
    if (isMobileSheet) {
      setIsOpen(false);
    }
  };

  if (isMobileSheet && isSheetHidden) {
    return null;
  }

  // Desktop: chevron down when closed / up when open; list opens below
  // Phone: chevron up when closed / down when open; list opens above
  const showChevronUp = isMobileSheet ? !isOpen : isOpen;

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
                top: 'calc(var(--edge) + var(--row-h) + 0.5rem)',
              }),
        }}
      >
        {showChevronUp ? (
          <ChevronUp size={20} strokeWidth={2} aria-hidden="true" />
        ) : (
          <ChevronDown size={20} strokeWidth={2} aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div
          id={listId}
          role="region"
          aria-label="Places list"
          data-surface="side-card"
          className="pointer-events-auto flex flex-col overflow-hidden"
          style={{
            ...panelStyle,
            position: 'fixed',
            zIndex: 25,
            maxHeight: isMobileSheet
              ? 'min(60vh, calc(100dvh - var(--chips-bottom, 8.5rem) - max(var(--edge), env(safe-area-inset-bottom, 0px)) - 4.5rem))'
              : '60vh',
            ...(isMobileSheet
              ? {
                  right: 'max(var(--edge), env(safe-area-inset-right, 0px))',
                  bottom: 'calc(max(var(--edge), env(safe-area-inset-bottom, 0px)) + 3.25rem)',
                  width: 'min(20rem, calc(100vw - 2 * var(--edge)))',
                }
              : {
                  right: 'var(--edge)',
                  top: 'calc(var(--edge) + var(--row-h) + 3.5rem)',
                  width: '18.5rem',
                }),
          }}
        >
          <div
            className="overflow-y-auto px-[0.875rem] py-[0.75rem] flex flex-col"
            style={{
              overscrollBehavior: 'contain',
              gap: isMobileSheet ? 0 : 'var(--card-row-gap)',
            }}
          >
            {places.length === 0 ? (
              <p className={s.mutedBaseClass} style={s.mutedStyle}>
                No places here yet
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
