import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { UNIFIED_SEARCH_PLACEHOLDER, useUnifiedSearch } from '../hooks/useUnifiedSearch';
import UnifiedSearchDropdown from './UnifiedSearchDropdown';
import RecentSearchesList from './RecentSearchesList';
import { getStatusChipStyle } from '../utils/statusColors';
import { useTheme } from '../theme/ThemeContext.jsx';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

const STYLES = {
  minimal: {
    barClass: 'min-place-search-bar',
    barStyle: {
      height: '2.5rem',
      borderRadius: '1.25rem',
      fontFamily: 'var(--min-font-ui)',
    },
    inputStyle: {
      color: 'var(--min-text)',
      fontFamily: 'var(--min-font-ui)',
      fontSize: '0.84375rem',
    },
    iconColor: '#A3A7B0',
    clearBtnClass:
      'flex items-center justify-center w-[2rem] h-[2rem] rounded-full text-[var(--min-text-2)] hover:text-[var(--min-text)] hover:bg-white/[0.09] transition-colors bg-transparent border-none cursor-pointer shrink-0',
    dropdownStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.875rem',
      boxShadow: '0 1rem 2.5rem rgba(0, 0, 0, 0.55)',
      padding: '0.25rem',
      fontFamily: 'var(--min-font-ui)',
    },
    dropdownDesktopOverride: {
      background: 'var(--min-control-bg)',
      border: '1px solid var(--min-control-border)',
    },
    itemBaseStyle: {
      borderRadius: '0.5rem',
      padding: '0.5rem 0.625rem',
      border: 'none',
      transition: 'background-color 120ms ease, color 120ms ease',
    },
    itemActiveStyle: {
      background: 'rgba(255, 255, 255, 0.10)',
      color: 'var(--min-text)',
    },
    itemIdleStyle: {
      background: 'transparent',
      color: 'var(--min-text)',
    },
    metaActiveColor: 'var(--min-text-2)',
    metaIdleColor: 'var(--min-text-3)',
    emptyStyle: {
      color: 'var(--min-text-2)',
      fontSize: '0.8125rem',
      padding: '0.625rem 0.75rem',
    },
    divider: null,
    levelPillStyles: {
      'Super Packed': getStatusChipStyle('Super Packed', 'minimal'),
      Busy: getStatusChipStyle('Busy', 'minimal'),
      Moderate: getStatusChipStyle('Moderate', 'minimal'),
      Calm: getStatusChipStyle('Calm', 'minimal'),
      Closed: getStatusChipStyle('Closed', 'minimal'),
    },
    pillStyle: {
      borderRadius: '0.375rem',
      padding: '0.15rem 0.45rem',
      fontSize: '0.6875rem',
      fontWeight: 600,
      lineHeight: 1.25,
    },
    pillClass: '',
  },
  brutalist: {
    barClass: '',
    barStyle: {
      height: '2.5rem',
      borderRadius: 0,
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      fontFamily: 'var(--font-body)',
    },
    inputStyle: {
      color: 'var(--cream)',
      fontFamily: 'var(--font-body)',
      fontSize: '0.875rem',
    },
    iconColor: 'var(--cream)',
    clearBtnClass:
      'flex items-center justify-center w-[2rem] h-[2rem] text-[var(--cream)] hover:bg-[var(--surface-hover)] bg-transparent border-none cursor-pointer shrink-0',
    dropdownStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      boxShadow: '0.25rem 0.25rem 0 0 var(--cream)',
      padding: 0,
      fontFamily: 'var(--font-body)',
    },
    dropdownDesktopOverride: null,
    itemBaseStyle: {
      borderRadius: 0,
      padding: '0.5625rem 0.625rem',
      border: 'none',
    },
    itemActiveStyle: {
      background: 'var(--cream)',
      color: 'var(--dark-text)',
    },
    itemIdleStyle: {
      background: 'var(--surface)',
      color: 'var(--cream)',
    },
    metaActiveColor: '#D4D4D4',
    metaIdleColor: 'var(--muted)',
    emptyStyle: {
      color: 'var(--muted)',
      fontSize: '0.8125rem',
      padding: '0.625rem 0.75rem',
    },
    divider: '1px solid var(--line)',
    levelPillStyles: {
      'Super Packed': getStatusChipStyle('Super Packed', 'brutalist'),
      Busy: getStatusChipStyle('Busy', 'brutalist'),
      Moderate: getStatusChipStyle('Moderate', 'brutalist'),
      Calm: getStatusChipStyle('Calm', 'brutalist'),
      Closed: getStatusChipStyle('Closed', 'brutalist'),
    },
    pillStyle: {
      borderRadius: 0,
      padding: '0.15rem 0.45rem',
      fontSize: '0.6875rem',
      letterSpacing: '0.03125rem',
      lineHeight: 1.25,
    },
    pillClass: 'nc-font-button',
  },
};

export function PlaceSearchDropdown({
  id,
  items,
  isOpen,
  activeIndex,
  onActiveIndexChange,
  onSelect,
  direction = 'up',
  className = '',
  style = {},
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const [isMounted, setIsMounted] = useState(isOpen);
  const [isRevealed, setIsRevealed] = useState(isOpen);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setIsMounted(isOpen);
      setIsRevealed(isOpen);
      return undefined;
    }

    if (isOpen) {
      setIsMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setIsRevealed(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setIsRevealed(false);
    const timer = setTimeout(() => setIsMounted(false), 160);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    itemRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  if (!isMounted) return null;

  const reduced = prefersReducedMotion();
  const closedShift = direction === 'up' ? 'translateY(0.375rem)' : 'translateY(-0.375rem)';

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Place search results"
      data-place-search-results="true"
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={`nc-dropdown overflow-y-auto overscroll-contain ${className}`}
      style={{
        ...s.dropdownStyle,
        ...(direction === 'up' && s.dropdownDesktopOverride ? s.dropdownDesktopOverride : {}),
        ...style,
        pointerEvents: isOpen ? 'auto' : 'none',
        opacity: isRevealed ? 1 : 0,
        transform: isRevealed ? 'translateY(0)' : closedShift,
        transition: reduced
          ? 'none'
          : 'opacity 145ms cubic-bezier(0.22, 1, 0.36, 1), transform 145ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {items.length === 0 ? (
        <div role="status" aria-live="polite" style={s.emptyStyle}>
          No matching places in this district
        </div>
      ) : (
        items.map((item, idx) => {
          const isActive = idx === activeIndex;
          const pillColor = s.levelPillStyles[item.level] || s.levelPillStyles.Calm;
          return (
            <button
              key={item.key}
              ref={(node) => {
                itemRefs.current[idx] = node;
              }}
              id={`${id}-option-${idx}`}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseDown={(e) => {
                e.preventDefault();
              }}
              onPointerMove={(e) => {
                if (e.pointerType === 'mouse' && activeIndex !== idx) {
                  onActiveIndexChange?.(idx);
                }
              }}
              onClick={() => onSelect?.(item.spot)}
              className="w-full flex items-center justify-between gap-[0.625rem] text-left cursor-pointer"
              style={{
                ...s.itemBaseStyle,
                ...(isActive ? s.itemActiveStyle : s.itemIdleStyle),
                ...(s.divider && idx > 0 ? { borderTop: s.divider } : {}),
              }}
            >
              <span className="min-w-0 flex-1 flex flex-col gap-[0.125rem]">
                <span
                  className="font-medium truncate"
                  style={{ fontSize: '0.84375rem', lineHeight: 1.25 }}
                >
                  {item.spot.place_name}
                </span>
                <span
                  className="truncate"
                  style={{
                    fontSize: '0.71875rem',
                    lineHeight: 1.2,
                    color: isActive ? s.metaActiveColor : s.metaIdleColor,
                  }}
                >
                  {item.matchedAltName
                    ? `${item.categoryLabel} · ${item.matchedAltName}`
                    : item.categoryLabel}
                </span>
              </span>
              <span
                className={`${s.pillClass} shrink-0 whitespace-nowrap`}
                style={{
                  ...s.pillStyle,
                  background: pillColor.background,
                  color: pillColor.color,
                }}
              >
                {item.level}
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}

/**
 * Desktop bottom-center place search bar (opens upward without overlapping legend, panel, or attribution).
 */
export default function PlaceSearch({
  onSelectResult,
  onSubmitFallback,
  districtKey = '',
  recentSearches = [],
  onSelectRecent,
  onRemoveRecent,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  const [isDesktop, setIsDesktop] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1024
  );
  const [searchText, setSearchText] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [recentDismissed, setRecentDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [fallbackItems, setFallbackItems] = useState([]);
  const [helperMessage, setHelperMessage] = useState('');
  const [isSearchingFallback, setIsSearchingFallback] = useState(false);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const { results, meetsMinChars } = useUnifiedSearch(searchText);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    setSearchText('');
    setIsOpen(false);
    setIsFocused(false);
    setRecentDismissed(false);
    setActiveIndex(-1);
    setFallbackItems([]);
    setHelperMessage('');
  }, [districtKey]);

  const displayedItems = fallbackItems.length > 0 ? fallbackItems : meetsMinChars ? results : [];
  const showDropdown =
    isOpen && (displayedItems.length > 0 || Boolean(helperMessage));
  const showRecent =
    isFocused &&
    !recentDismissed &&
    !showDropdown &&
    searchText.trim().length === 0 &&
    Array.isArray(recentSearches) &&
    recentSearches.length > 0;
  const isActivated = isFocused || showDropdown || showRecent;
  const listboxId = 'desktop-place-search-listbox';

  useEffect(() => {
    if (!showDropdown) return undefined;
    const handlePointerDownOutside = (e) => {
      if (containerRef.current?.contains(e.target)) return;
      setIsOpen(false);
      setActiveIndex(-1);
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [showDropdown]);

  if (!isDesktop) return null;

  const handleSelect = (item) => {
    if (!item) return;
    setIsOpen(false);
    setActiveIndex(-1);
    setSearchText('');
    setFallbackItems([]);
    setHelperMessage('');
    setIsFocused(false);
    inputRef.current?.blur();
    onSelectResult?.(item);
  };

  const runFallbackSubmit = async () => {
    const trimmed = searchText.trim();
    if (!trimmed || !onSubmitFallback || isSearchingFallback) return;
    setIsSearchingFallback(true);
    setFallbackItems([]);
    setHelperMessage('Searching...');
    setIsOpen(true);
    try {
      const outcome = await onSubmitFallback(trimmed);
      if (!outcome || outcome.status === 'resolved' || outcome.status === 'outside_india') {
        setIsOpen(false);
        setHelperMessage('');
        setSearchText('');
        setIsFocused(false);
        inputRef.current?.blur();
      } else if (outcome.status === 'multiple' && Array.isArray(outcome.candidates)) {
        setFallbackItems(outcome.candidates);
        setHelperMessage('Multiple places found. Choose one:');
        setActiveIndex(-1);
        setIsOpen(true);
      } else if (outcome.message) {
        setFallbackItems([]);
        setHelperMessage(outcome.message);
        setIsOpen(true);
      } else {
        setIsOpen(false);
        setHelperMessage('');
      }
    } finally {
      setIsSearchingFallback(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (displayedItems.length === 0) return;
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else {
        setActiveIndex((prev) => (prev + 1) % displayedItems.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (displayedItems.length === 0) return;
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(displayedItems.length - 1);
      } else {
        setActiveIndex((prev) => (prev <= 0 ? displayedItems.length - 1 : prev - 1));
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (showDropdown && activeIndex >= 0 && displayedItems[activeIndex]) {
        handleSelect(displayedItems[activeIndex]);
      } else {
        runFallbackSubmit();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (showDropdown) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        setActiveIndex(-1);
        setHelperMessage('');
        setFallbackItems([]);
        if (searchText.trim().length === 0) {
          setRecentDismissed(true);
        }
      } else if (showRecent) {
        e.preventDefault();
        e.stopPropagation();
        setRecentDismissed(true);
      }
      return;
    }
  };

  return (
    <div
      ref={containerRef}
      data-place-search-desktop="true"
      className="nc-place-search-wrap fixed left-1/2 pointer-events-auto"
      style={{
        bottom: 'var(--legend-bottom)',
        transformOrigin: 'center bottom',
        transform: isActivated
          ? 'translateX(-50%) translateY(-0.55rem) scale(1.065)'
          : 'translateX(-50%) translateY(0) scale(1)',
        transition: isActivated
          ? 'transform 280ms cubic-bezier(0.34, 1.56, 0.64, 1)'
          : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
        width:
          'min(22rem, calc(100vw - var(--card-w) - var(--edge) - var(--legend-w) - var(--legend-left) - 2.5rem))',
        zIndex: isActivated ? 45 : 22,
      }}
    >
      <UnifiedSearchDropdown
        id={listboxId}
        items={displayedItems}
        isOpen={showDropdown}
        activeIndex={activeIndex}
        onActiveIndexChange={setActiveIndex}
        onSelect={handleSelect}
        helperMessage={helperMessage}
        direction="up"
        className="absolute left-0 right-0"
        style={{
          bottom: 'calc(100% + 0.5rem)',
          maxHeight: 'min(27.5rem, calc(100dvh - var(--chips-bottom, 8.5rem) - 5.5rem))',
        }}
      />

      {showRecent && (
        <RecentSearchesList
          items={recentSearches}
          direction="up"
          onSelect={(entry) => {
            setIsFocused(false);
            setIsOpen(false);
            inputRef.current?.blur();
            onSelectRecent?.(entry);
          }}
          onRemove={onRemoveRecent}
          className="absolute left-0 right-0 z-50"
          style={{
            bottom: 'calc(100% + 0.5rem)',
            maxHeight: 'min(22rem, calc(100dvh - var(--chips-bottom, 8.5rem) - 5.5rem))',
          }}
        />
      )}

      <div
        data-surface=""
        data-active={isActivated ? 'true' : 'false'}
        data-place-search-bar="true"
        onClick={() => inputRef.current?.focus()}
        style={s.barStyle}
        className={`flex items-center gap-[0.5rem] px-[0.75rem] ${s.barClass}`.trim()}
      >
        <Search
          size={15}
          strokeWidth={1.75}
          color={s.iconColor}
          style={{ width: '0.9375rem', height: '0.9375rem' }}
          className="shrink-0"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="text"
          value={searchText}
          onChange={(e) => {
            const nextVal = e.target.value;
            setSearchText(nextVal);
            setActiveIndex(-1);
            setFallbackItems([]);
            setHelperMessage('');
            setRecentDismissed(false);
            setIsOpen(nextVal.trim().length >= 2);
          }}
          onFocus={() => {
            setIsFocused(true);
            setRecentDismissed(false);
            if (searchText.trim().length >= 2 || fallbackItems.length > 0 || helperMessage) {
              setIsOpen(true);
            }
          }}
          onBlur={() => {
            setIsFocused(false);
            setRecentDismissed(false);
            setIsOpen(false);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={UNIFIED_SEARCH_PLACEHOLDER}
          aria-label="Search district, city or place"
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            showDropdown && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
          }
          style={s.inputStyle}
          className="flex-1 min-w-0 bg-transparent border-none outline-none placeholder:opacity-60"
        />
        {searchText && (
          <button
            type="button"
            aria-label="Clear search"
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              setSearchText('');
              setActiveIndex(-1);
              setFallbackItems([]);
              setHelperMessage('');
              setRecentDismissed(false);
              setIsOpen(false);
              inputRef.current?.focus();
            }}
            className={s.clearBtnClass}
          >
            <X size={14} strokeWidth={2} style={{ width: '0.875rem', height: '0.875rem' }} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
