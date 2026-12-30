import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  LocateFixed,
  CornerDownLeft,
  ArrowLeft,
  Calendar,
  Clock,
  ChevronDown,
  Check,
  Search,
  X,
} from 'lucide-react';
import DateTimePicker from './DateTimePicker';
import UnifiedSearchDropdown from './UnifiedSearchDropdown';
import RecentSearchesList from './RecentSearchesList';
import { PlaceSearchDropdown } from './PlaceSearch';
import { UNIFIED_SEARCH_PLACEHOLDER, useUnifiedSearch } from '../hooks/useUnifiedSearch';
import {
  formatTopBarDate,
  formatTopBarDateShort,
  formatTopBarTime,
} from '../utils/dateTimeHelpers';
import { searchPlaces } from '../utils/placeSearch';
import { ALL_FILTER, FILTER_GROUPS } from '../utils/timeProfiles';
import { useTheme } from '../theme/ThemeContext.jsx';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

const STYLES = {
  minimal: {
    topbarLocationStyle: {},
    topbarDatetimeTextStyle: {
      fontFamily: 'var(--min-font-ui)',
      fontSize: 'var(--bar-meta-text)',
      fontWeight: 500,
      lineHeight: 1.2,
      letterSpacing: '-0.01em',
      color: 'var(--min-text)',
    },
    mobileDatetimeTextStyle: {
      fontFamily: 'var(--min-font-ui)',
      fontSize: 'var(--bar-meta-text)',
      fontWeight: 600,
      lineHeight: 1.2,
      color: 'var(--min-text)',
      whiteSpace: 'nowrap',
    },
    mobileCategoryTextStyle: {
      fontFamily: 'var(--min-font-ui)',
      fontSize: 'var(--bar-meta-text)',
      fontWeight: 600,
      lineHeight: 1.2,
      color: 'var(--min-text)',
      whiteSpace: 'nowrap',
    },
    homeOuterClass:
      'fixed inset-0 z-20 flex flex-col items-center justify-center pointer-events-none px-4',
    homeInnerStyle: { marginTop: '-1.5rem' },
    homeFormClass:
      'bg-[#111216] border border-[rgba(255,255,255,0.07)] rounded-[1.7875rem] p-[0.4125rem] flex items-center',
    homeFormStyle: {
      '--i': 1,
      width: 'min(92vw, 42.625rem)',
      height: '3.575rem',
      fontFamily: 'var(--min-font-ui)',
      boxShadow: 'var(--min-shadow-none)',
    },
    homeDetectClass:
      'min-home-detect h-[2.6125rem] px-[0.9625rem] rounded-[1.30625rem] flex items-center gap-[0.4125rem] text-[0.89375rem] leading-none shrink-0 cursor-pointer disabled:opacity-60',
    homeInputClass:
      'flex-1 min-w-0 bg-transparent border-none outline-none text-[0.928125rem] font-normal text-[var(--min-text)] placeholder:text-[var(--min-text-3)] pr-[0.55rem]',
    homeEnterClass:
      'min-home-enter h-[2.6125rem] px-[0.9625rem] rounded-[1.30625rem] flex items-center gap-[0.34375rem] text-[0.859375rem] leading-none shrink-0 cursor-pointer disabled:opacity-60',
    homeErrorClass:
      'mt-4 text-[0.78125rem] text-red-400 bg-[var(--min-surface)] border border-[var(--min-border)] px-[0.875rem] py-[0.375rem] rounded-[1rem]',
    mobileBarStyle: {
      '--i': 0,
      position: 'relative',
      zIndex: 45,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      height: 'calc(2 * var(--row-h) + var(--mobile-bar-gap))',
      borderRadius: '1rem',
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: 'var(--min-shadow-soft)',
      fontFamily: 'var(--min-font-ui)',
    },
    mobileBarClass: 'pointer-events-auto w-full',
    mobileBackBtnClass:
      'flex items-center justify-center text-[var(--min-text-2)] active:text-[var(--min-text)] shrink-0 cursor-pointer bg-transparent border-none p-0',
    mobileInputStyle: {
      fontFamily: 'var(--min-font-ui)',
      fontSize: 'var(--bar-text)',
      fontWeight: 500,
      lineHeight: 1.25,
      letterSpacing: '-0.01em',
      color: 'var(--min-text)',
      height: 'var(--row-h)',
      padding: '0 0.5rem',
      minWidth: 0,
      flex: 1,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    mobileInputClass:
      'flex-1 min-w-0 bg-transparent border-none placeholder:text-[var(--min-text-3)] focus:outline-none truncate',
    mobileGpsBtnClass:
      'flex items-center justify-center text-[var(--min-text-2)] active:text-[var(--min-text)] shrink-0 disabled:opacity-50 cursor-pointer bg-transparent border-none p-0',
    mobileDtBtnClass: 'cmd-dt-trigger flex-1 min-w-0',
    mobileDtBtnStyle: {
      '--i': 0,
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: '0.4375rem',
      height: 'var(--row-h)',
      minWidth: '2.75rem',
      background: 'transparent',
      border: 'none',
      padding: '0 0.75rem',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--min-font-ui)',
      boxShadow: 'var(--min-shadow-none)',
    },
    mobileErrorClass:
      'mt-2 self-center text-[0.875rem] text-red-400 px-[0.875rem] py-[0.375rem] rounded-[1rem] pointer-events-auto',
    mobileErrorStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: '0 1.5rem 3.75rem rgba(0, 0, 0, 0.5)',
      fontFamily: 'var(--min-font-ui)',
    },
    desktopBarStyle: {
      '--i': 0,
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      height: 'var(--row-h)',
      width: 'auto',
      maxWidth: 'calc(100vw - 2 * var(--edge) - var(--toggle-w) - var(--pill-gap))',
      borderRadius: 'calc(var(--row-h) / 2)',
      background: 'var(--min-control-bg)',
      border: '1px solid var(--min-control-border)',
      boxShadow: 'var(--min-control-shadow)',
      fontFamily: 'var(--min-font-ui)',
      overflow: 'visible',
    },
    desktopBackBtnClass:
      'flex items-center justify-center text-[var(--min-text-2)] hover:text-[var(--min-text)] shrink-0 cursor-pointer bg-transparent border-none p-0',
    desktopGpsBtnClass:
      'flex items-center justify-center text-[var(--min-text-2)] hover:text-[var(--min-text)] shrink-0 disabled:opacity-50 cursor-pointer bg-transparent border-none p-0',
    desktopInputStyle: {
      fontFamily: 'var(--min-font-ui)',
      fontSize: 'var(--bar-text)',
      fontWeight: 500,
      lineHeight: 1.2,
      letterSpacing: '-0.01em',
      color: 'var(--min-text)',
    },
    desktopInputClass:
      'bg-transparent border-none placeholder:text-[var(--min-text-3)] focus:outline-none truncate',
    desktopDateBtnStyle: {
      position: 'relative',
      flexShrink: 0,
      width: 'var(--bar-date-w)',
      height: 'var(--row-h)',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.4375rem',
      background: 'transparent',
      border: 'none',
      padding: '0 0.75rem',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--min-font-ui)',
    },
    desktopTimeBtnStyle: {
      position: 'relative',
      flexShrink: 0,
      width: 'var(--bar-time-w)',
      height: 'var(--row-h)',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.4375rem',
      background: 'transparent',
      border: 'none',
      padding: '0 0.75rem',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--min-font-ui)',
    },
    desktopErrorClass: 'mt-2 text-[0.75rem] text-red-400 px-[0.75rem] py-[0.25rem] rounded-[1rem] pointer-events-auto',
    desktopErrorStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: '0 1.5rem 3.75rem rgba(0, 0, 0, 0.5)',
      fontFamily: 'var(--min-font-ui)',
    },
  },
  brutalist: {
    topbarLocationStyle: {
      fontFamily: 'var(--font-button)',
      fontSize: 'var(--bar-text)',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '0.09375rem',
      lineHeight: 1.2,
      color: 'var(--cream)',
      height: 'var(--row-h)',
      padding: '0 1rem',
    },
    topbarDatetimeTextStyle: {
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--bar-meta-text)',
      fontWeight: 500,
      textTransform: 'uppercase',
      lineHeight: 1.2,
      color: 'var(--cream)',
    },
    mobileDatetimeTextStyle: {
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--bar-meta-text)',
      fontWeight: 500,
      textTransform: 'uppercase',
      lineHeight: 1.2,
      color: 'var(--cream)',
      whiteSpace: 'nowrap',
    },
    mobileCategoryTextStyle: {
      fontFamily: 'var(--font-button)',
      fontSize: '0.875rem',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '0.09375rem',
      lineHeight: 1,
    },
    homeOuterClass:
      'fixed inset-0 z-20 flex flex-col items-center justify-center pointer-events-none',
    homeInnerStyle: { width: 'calc(100% - 2.5rem)', maxWidth: '45rem' },
    homeFormClass: 'nc-home-search-form',
    homeFormStyle: {},
    homeDetectClass:
      'nc-box nc-font-button nc-press nc-home-detect flex items-center justify-center gap-[0.375rem] leading-none cursor-pointer disabled:opacity-60',
    homeInputClass: 'nc-box nc-home-input',
    homeEnterClass:
      'nc-font-button nc-press nc-home-enter flex items-center justify-center gap-[0.3125rem] leading-none cursor-pointer disabled:opacity-60',
    homeErrorClass: 'mt-4',
    mobileBarStyle: {
      position: 'relative',
      fontFamily: 'var(--font-body)',
    },
    mobileBarClass: 'pointer-events-auto w-full flex flex-col gap-[var(--mobile-bar-gap)]',
    mobileBackBtnClass:
      'nc-lift flex items-center justify-center w-[var(--row-h)] h-[var(--row-h)] text-[var(--cream)] shrink-0 cursor-pointer p-0',
    mobileInputStyle: {},
    mobileInputClass: 'nc-lift nc-topbar-input nc-font-button w-full min-w-0 truncate',
    mobileGpsBtnClass:
      'nc-lift flex items-center justify-center w-[var(--row-h)] h-[var(--row-h)] text-[var(--cream)] shrink-0 disabled:opacity-50 cursor-pointer p-0',
    mobileDtBtnClass: 'nc-lift cmd-dt-trigger flex-1 min-w-0',
    mobileDtBtnStyle: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      gap: '0.375rem',
      height: 'var(--row-h)',
      minWidth: 0,
      padding: '0 0.625rem',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--font-body)',
    },
    mobileErrorClass: 'fixed left-0 right-0 z-20 flex justify-center pointer-events-none',
    mobileErrorStyle: { top: 'calc(var(--topbar-bottom, 7.375rem) + 0.75rem)' },
    desktopBarStyle: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      height: 'var(--row-h)',
      width: 'auto',
      maxWidth: 'calc(100vw - 2 * var(--edge) - var(--toggle-w) - var(--pill-gap))',
      gap: 'var(--pill-gap)',
      fontFamily: 'var(--font-body)',
    },
    desktopBackBtnClass:
      'nc-lift flex items-center justify-center w-[var(--row-h)] h-[var(--row-h)] text-[var(--cream)] shrink-0 cursor-pointer p-0',
    desktopGpsBtnClass:
      'nc-lift flex items-center justify-center w-[var(--row-h)] h-[var(--row-h)] text-[var(--cream)] shrink-0 disabled:opacity-50 cursor-pointer p-0',
    desktopInputStyle: {},
    desktopInputClass: 'nc-lift nc-topbar-input nc-font-button min-w-0 truncate',
    desktopDateBtnStyle: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.4375rem',
      width: 'var(--bar-date-w)',
      height: 'var(--row-h)',
      padding: '0 0.75rem',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--font-body)',
    },
    desktopTimeBtnStyle: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '0.4375rem',
      width: 'var(--bar-time-w)',
      height: 'var(--row-h)',
      padding: '0 0.75rem',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--font-body)',
    },
    desktopErrorClass: 'fixed left-0 right-0 z-20 flex justify-start pointer-events-none',
    desktopErrorStyle: {
      top: 'calc(var(--chips-bottom, 8rem) + 0.75rem)',
      paddingLeft: 'var(--edge)',
      paddingRight: '17.5rem',
    },
  },
};

function ErrorBanner({ message, tone = 'error', className = '', style }) {
  if (!message) return null;
  const isWarning = tone === 'warning';
  const accentColor = isWarning ? '#FACC15' : 'var(--danger)';
  return (
    <div
      role={isWarning ? 'status' : 'alert'}
      className={`nc-lift flex items-center ${className}`}
      style={{
        borderColor: accentColor,
        '--lift-shadow-color': accentColor,
        padding: '0.625rem 0.875rem',
        gap: '0.625rem',
        maxWidth: 'calc(100% - 2rem)',
        fontFamily: 'var(--font-body)',
        fontSize: '0.875rem',
        color: 'var(--cream)',
        lineHeight: 1.35,
        ...style,
      }}
    >
      {!isWarning && (
        <span
          aria-hidden="true"
          className="inline-flex items-center justify-center shrink-0 select-none"
          style={{
            width: '1.25rem',
            height: '1.25rem',
            backgroundColor: accentColor,
            color: 'var(--dark-text)',
            fontFamily: 'var(--font-body)',
            fontWeight: 600,
            fontSize: '0.8125rem',
            lineHeight: 1,
          }}
        >
          !
        </span>
      )}
      <span className="min-w-0" style={{ overflowWrap: 'anywhere' }}>
        {message}
      </span>
    </div>
  );
}

export default function CommandPill({
  isDistrictView,
  query,
  onQueryChange,
  onSubmitSearch,
  onDetectGps,
  selectedDate,
  selectedTime,
  holidays,
  districtName,
  onDateTimeApply,
  onResetToLanding,
  isLoading,
  errorMessage,
  errorTone = 'error',
  activeChip = ALL_FILTER,
  onSelectChip,
  districtCatalog = [],
  activeDistrictLabel = '',
  timeScoredHotspots = [],
  onSelectPlace,
  onSelectSearchResult,
  searchFeedbackItems = [],
  searchFeedbackMessage = '',
  onClearSearchFeedback,
  recentSearches = [],
  onSelectRecent,
  onRemoveRecent,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isPickerMounted, setIsPickerMounted] = useState(false);
  const isPickerOpenRef = useRef(isPickerOpen);
  isPickerOpenRef.current = isPickerOpen;
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [isCategoryMounted, setIsCategoryMounted] = useState(false);
  const [isCategoryRevealed, setIsCategoryRevealed] = useState(false);
  const [isDistrictMenuOpen, setIsDistrictMenuOpen] = useState(false);
  const [isDistrictInputFocused, setIsDistrictInputFocused] = useState(false);
  const [isDistrictRecentDismissed, setIsDistrictRecentDismissed] = useState(false);
  const [districtActiveIndex, setDistrictActiveIndex] = useState(-1);
  const [districtHint, setDistrictHint] = useState('');
  const [isPlaceSearchOpen, setIsPlaceSearchOpen] = useState(false);
  const [placeSearchQuery, setPlaceSearchQuery] = useState('');
  const [placeActiveIndex, setPlaceActiveIndex] = useState(-1);
  const [viewportInfo, setViewportInfo] = useState(() =>
    typeof window === 'undefined'
      ? { width: 1280, height: 720 }
      : { width: window.innerWidth, height: window.innerHeight }
  );
  const dateTriggerRef = useRef(null);
  const timeTriggerRef = useRef(null);
  const dateTimeTriggerRef = useRef(null);
  const lastPickerTriggerRef = useRef(null);
  const categoryTriggerRef = useRef(null);
  const categoryMenuRef = useRef(null);
  const topBarRef = useRef(null);
  const backBtnRef = useRef(null);
  const locationInputRef = useRef(null);
  const districtContainerRef = useRef(null);
  const placeSearchContainerRef = useRef(null);
  const placeSearchInputRef = useRef(null);
  const placeSearchTriggerRef = useRef(null);

  const districtListboxId = 'district-suggestions-listbox';
  const mobilePlaceListboxId = 'mobile-place-search-listbox';
  const { results: unifiedResults, meetsMinChars } = useUnifiedSearch(query);
  const mobilePlaceResults = useMemo(
    () => searchPlaces(placeSearchQuery, timeScoredHotspots),
    [placeSearchQuery, timeScoredHotspots]
  );
  const hasFeedbackItems = Array.isArray(searchFeedbackItems) && searchFeedbackItems.length > 0;
  const districtSuggestions = hasFeedbackItems
    ? searchFeedbackItems
    : meetsMinChars
    ? unifiedResults
    : [];
  const effectiveHint = hasFeedbackItems
    ? searchFeedbackMessage || 'Multiple places found. Choose one:'
    : searchFeedbackMessage || districtHint;
  const showDistrictMenu =
    isDistrictMenuOpen && (districtSuggestions.length > 0 || Boolean(effectiveHint));
  const hasRecents = Array.isArray(recentSearches) && recentSearches.length > 0;
  const showLandingRecent = !isDistrictView && !showDistrictMenu && hasRecents;
  const showDistrictRecent =
    isDistrictView &&
    isDistrictInputFocused &&
    !isDistrictRecentDismissed &&
    !showDistrictMenu &&
    !String(query || '').trim() &&
    hasRecents;
  const showMobilePlaceMenu = isPlaceSearchOpen && Boolean(placeSearchQuery.trim());

  useEffect(() => {
    if (hasFeedbackItems) {
      setIsDistrictMenuOpen(true);
      setDistrictActiveIndex(-1);
    }
  }, [hasFeedbackItems]);

  useEffect(() => {
    const onResize = () => {
      setViewportInfo({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isMobileBar = viewportInfo.width < 1024;
  const isShortLandscape = viewportInfo.height < 500;

  useEffect(() => {
    if (!isDistrictView) {
      setIsPickerOpen(false);
      setIsPickerMounted(false);
      setIsCategoryOpen(false);
      setIsCategoryMounted(false);
      setIsCategoryRevealed(false);
      return;
    }
    if (isPickerOpen) {
      setIsPickerMounted(true);
    }
    if (!isMobileBar) {
      setIsCategoryOpen(false);
      setIsCategoryMounted(false);
      setIsCategoryRevealed(false);
    }
  }, [isDistrictView, isPickerOpen, isMobileBar]);

  useEffect(() => {
    if (!isDistrictView || !isMobileBar) return undefined;

    if (prefersReducedMotion()) {
      setIsCategoryMounted(isCategoryOpen);
      setIsCategoryRevealed(isCategoryOpen);
      return undefined;
    }

    if (isCategoryOpen) {
      setIsCategoryMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setIsCategoryRevealed(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setIsCategoryRevealed(false);
    const timer = setTimeout(() => {
      setIsCategoryMounted(false);
    }, 175);
    return () => clearTimeout(timer);
  }, [isCategoryOpen, isDistrictView, isMobileBar]);

  useEffect(() => {
    if (!isCategoryOpen) return undefined;

    const handlePointerDownOutside = (e) => {
      if (categoryMenuRef.current?.contains(e.target)) return;
      if (categoryTriggerRef.current?.contains(e.target)) return;
      setIsCategoryOpen(false);
    };

    const handleEscapeCapture = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      categoryTriggerRef.current?.focus();
      setIsCategoryOpen(false);
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleEscapeCapture, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleEscapeCapture, { capture: true });
    };
  }, [isCategoryOpen]);

  useLayoutEffect(() => {
    if (!isDistrictView || typeof document === 'undefined') {
      if (typeof document !== 'undefined') {
        document.documentElement.style.removeProperty('--topbar-bottom');
        document.documentElement.style.removeProperty('--topbar-left');
      }
      return undefined;
    }

    let cancelled = false;
    const syncTopBarMetrics = () => {
      const barEl = topBarRef.current;
      const backEl = backBtnRef.current;
      if (!barEl) return;
      const wrapEl = barEl.parentElement;
      const topY = wrapEl ? wrapEl.getBoundingClientRect().top : barEl.getBoundingClientRect().top;
      const barBottom = topY + barEl.offsetHeight;
      const leftX = wrapEl ? wrapEl.getBoundingClientRect().left : (backEl ? backEl.getBoundingClientRect().left : 0);
      document.documentElement.style.setProperty('--topbar-bottom', `${Math.round(barBottom)}px`);
      document.documentElement.style.setProperty('--topbar-left', `${Math.round(leftX)}px`);
    };

    syncTopBarMetrics();
    window.addEventListener('resize', syncTopBarMetrics);
    const observer =
      typeof ResizeObserver !== 'undefined' && topBarRef.current
        ? new ResizeObserver(() => syncTopBarMetrics())
        : null;
    if (observer && topBarRef.current) {
      observer.observe(topBarRef.current);
    }
    document.fonts?.ready?.then(() => {
      if (!cancelled) syncTopBarMetrics();
    });

    return () => {
      cancelled = true;
      window.removeEventListener('resize', syncTopBarMetrics);
      observer?.disconnect();
    };
  }, [isDistrictView, isMobileBar, isShortLandscape, theme]);

  useEffect(() => {
    setIsDistrictMenuOpen(false);
    setDistrictActiveIndex(-1);
    setDistrictHint('');
    setIsPlaceSearchOpen(false);
    setPlaceSearchQuery('');
    setPlaceActiveIndex(-1);
  }, [isDistrictView, activeDistrictLabel]);

  useEffect(() => {
    if (!isMobileBar && isPlaceSearchOpen) {
      setIsPlaceSearchOpen(false);
      setPlaceSearchQuery('');
      setPlaceActiveIndex(-1);
    }
  }, [isMobileBar, isPlaceSearchOpen]);

  useEffect(() => {
    if (!isPlaceSearchOpen) return undefined;
    const raf = requestAnimationFrame(() => {
      placeSearchInputRef.current?.focus();
    });
    const handlePointerDownOutside = (e) => {
      if (placeSearchContainerRef.current?.contains(e.target)) return;
      setIsPlaceSearchOpen(false);
      setPlaceActiveIndex(-1);
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isPlaceSearchOpen]);

  useEffect(() => {
    if (!showDistrictMenu) return undefined;
    const handlePointerDownOutside = (e) => {
      if (districtContainerRef.current?.contains(e.target)) return;
      setIsDistrictMenuOpen(false);
      setDistrictActiveIndex(-1);
      setDistrictHint('');
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [showDistrictMenu]);

  useEffect(() => {
    const el = locationInputRef.current;
    if (!el || document.activeElement === el) return;
    el.scrollLeft = 0;
  }, [query, isDistrictView, isMobileBar, theme, isLoading]);

  const closeDistrictMenu = () => {
    setIsDistrictMenuOpen(false);
    setDistrictActiveIndex(-1);
    setDistrictHint('');
  };

  const togglePicker = (triggerRef) => {
    closeDistrictMenu();
    setIsCategoryOpen(false);
    setIsPickerOpen((prev) => {
      const next = !prev;
      if (next && triggerRef?.current) {
        lastPickerTriggerRef.current = triggerRef.current;
      }
      return next;
    });
  };

  const closePicker = useCallback(({ restoreFocus = false } = {}) => {
    if (restoreFocus) {
      const trigger =
        lastPickerTriggerRef.current || dateTriggerRef.current || dateTimeTriggerRef.current;
      if (trigger && typeof trigger.focus === 'function') {
        trigger.focus();
      }
    }
    setIsPickerOpen(false);
  }, []);

  const closeMobilePlaceSearch = ({ restoreFocus = false, clearQuery = false } = {}) => {
    setIsPlaceSearchOpen(false);
    setPlaceActiveIndex(-1);
    if (clearQuery) setPlaceSearchQuery('');
    if (restoreFocus) {
      requestAnimationFrame(() => placeSearchTriggerRef.current?.focus());
    }
  };

  const openMobilePlaceSearch = () => {
    closeDistrictMenu();
    setIsPickerOpen(false);
    setIsCategoryOpen(false);
    setPlaceActiveIndex(-1);
    setIsPlaceSearchOpen(true);
  };

  const handleMobilePlaceSelect = (spot) => {
    if (!spot) return;
    closeMobilePlaceSearch({ clearQuery: true });
    placeSearchInputRef.current?.blur();
    onSelectPlace?.(spot);
  };

  const handleMobilePlaceKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (!placeSearchQuery.trim() || mobilePlaceResults.length === 0) return;
      e.preventDefault();
      setPlaceActiveIndex((prev) => (prev + 1) % mobilePlaceResults.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      if (!placeSearchQuery.trim() || mobilePlaceResults.length === 0) return;
      e.preventDefault();
      setPlaceActiveIndex((prev) =>
        prev <= 0 ? mobilePlaceResults.length - 1 : prev - 1
      );
      return;
    }
    if (e.key === 'Enter') {
      if (placeActiveIndex >= 0 && mobilePlaceResults[placeActiveIndex]) {
        e.preventDefault();
        handleMobilePlaceSelect(mobilePlaceResults[placeActiveIndex].spot);
      } else if (mobilePlaceResults.length === 1) {
        e.preventDefault();
        handleMobilePlaceSelect(mobilePlaceResults[0].spot);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMobilePlaceSearch({ restoreFocus: true });
    }
  };

  const handleDistrictInputChange = (nextValue) => {
    onQueryChange(nextValue);
    onClearSearchFeedback?.();
    setDistrictHint('');
    setDistrictActiveIndex(-1);
    setIsDistrictRecentDismissed(false);
    setIsDistrictMenuOpen(nextValue.trim().length >= 2);
  };

  const handleDistrictInputFocus = () => {
    setIsDistrictInputFocused(true);
    setIsDistrictRecentDismissed(false);
    if (isPlaceSearchOpen) {
      closeMobilePlaceSearch();
    }
    const trimmed = String(query || '').trim();
    if (!trimmed) return;
    if (isDistrictView && activeDistrictLabel && trimmed === activeDistrictLabel.trim()) {
      return;
    }
    if (trimmed.length >= 2 || hasFeedbackItems || Boolean(searchFeedbackMessage)) {
      setIsDistrictMenuOpen(true);
    }
  };

  const handleDistrictInputBlur = (e) => {
    if (e?.currentTarget) {
      e.currentTarget.scrollLeft = 0;
    }
    setIsDistrictInputFocused(false);
    setIsDistrictRecentDismissed(false);
  };

  const handleRecentSelect = (entry) => {
    if (!entry) return;
    closeDistrictMenu();
    onClearSearchFeedback?.();
    setIsPickerOpen(false);
    setIsCategoryOpen(false);
    setIsDistrictInputFocused(false);
    locationInputRef.current?.blur();
    onSelectRecent?.(entry);
  };

  const handleDistrictSuggestionSelect = (entry) => {
    if (!entry) return;
    closeDistrictMenu();
    onClearSearchFeedback?.();
    setIsPickerOpen(false);
    setIsCategoryOpen(false);
    if (entry.name && entry.kind === 'district') {
      onQueryChange(`${entry.name}, ${entry.state}`);
    } else if (entry.name) {
      onQueryChange(entry.name);
    }
    locationInputRef.current?.blur();
    if (onSelectSearchResult) {
      onSelectSearchResult(entry);
    } else {
      onSubmitSearch(entry.district || entry.name, entry.state);
    }
  };

  const handleDistrictKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (districtSuggestions.length === 0) return;
      e.preventDefault();
      if (!isDistrictMenuOpen) {
        setIsDistrictMenuOpen(true);
        setDistrictActiveIndex(0);
      } else {
        setDistrictActiveIndex((prev) => (prev + 1) % districtSuggestions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      if (districtSuggestions.length === 0) return;
      e.preventDefault();
      if (!isDistrictMenuOpen) {
        setIsDistrictMenuOpen(true);
        setDistrictActiveIndex(districtSuggestions.length - 1);
      } else {
        setDistrictActiveIndex((prev) =>
          prev <= 0 ? districtSuggestions.length - 1 : prev - 1
        );
      }
      return;
    }
    if (e.key === 'Escape') {
      if (showDistrictRecent) {
        e.preventDefault();
        e.stopPropagation();
        setIsDistrictRecentDismissed(true);
        return;
      }
      if (!showDistrictMenu) return;
      e.preventDefault();
      e.stopPropagation();
      closeDistrictMenu();
      onClearSearchFeedback?.();
      return;
    }
    if (e.key === 'Enter') {
      if (showDistrictMenu && districtActiveIndex >= 0 && districtSuggestions[districtActiveIndex]) {
        e.preventDefault();
        handleDistrictSuggestionSelect(districtSuggestions[districtActiveIndex]);
      }
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || isLoading) return;
    if (showDistrictMenu && districtActiveIndex >= 0 && districtSuggestions[districtActiveIndex]) {
      handleDistrictSuggestionSelect(districtSuggestions[districtActiveIndex]);
      return;
    }
    closeDistrictMenu();
    setIsPickerOpen(false);
    setIsCategoryOpen(false);
    locationInputRef.current?.blur();
    onSubmitSearch(trimmed);
  };

  const districtInputAriaProps = {
    role: 'combobox',
    'aria-autocomplete': 'list',
    'aria-expanded': showDistrictMenu,
    'aria-controls': showDistrictMenu ? districtListboxId : undefined,
    'aria-activedescendant':
      showDistrictMenu && districtActiveIndex >= 0
        ? `${districtListboxId}-option-${districtActiveIndex}`
        : undefined,
  };

  if (!isDistrictView) {
    return theme === 'brutalist' ? (
      <div className={s.homeOuterClass}>
        <div
          className="flex flex-col items-center pointer-events-auto"
          style={s.homeInnerStyle}
        >
          <div ref={districtContainerRef} className="relative w-full">
            <form onSubmit={handleFormSubmit} className={s.homeFormClass}>
              <button
                type="button"
                data-surface=""
                style={{ '--i': 1 }}
                onClick={() => {
                  closeDistrictMenu();
                  onDetectGps();
                }}
                disabled={isLoading}
                title="Detect my current district via GPS"
                aria-label="Detect"
                className={s.homeDetectClass}
              >
                <LocateFixed size={14} style={{ width: '0.875rem', height: '0.875rem' }} aria-hidden="true" />
                <span>Detect</span>
              </button>

              <input
                ref={locationInputRef}
                type="text"
                data-surface=""
                style={{ '--i': 1 }}
                value={query}
                onChange={(e) => handleDistrictInputChange(e.target.value)}
                onFocus={handleDistrictInputFocus}
                onKeyDown={handleDistrictKeyDown}
                placeholder={UNIFIED_SEARCH_PLACEHOLDER}
                aria-label="Search district, city or place"
                autoComplete="off"
                {...districtInputAriaProps}
                disabled={isLoading}
                className={s.homeInputClass}
              />

              <button
                type="submit"
                data-surface=""
                style={{ '--i': 1 }}
                disabled={isLoading}
                className={s.homeEnterClass}
              >
                <CornerDownLeft size={13} style={{ width: '0.8125rem', height: '0.8125rem' }} aria-hidden="true" />
                <span>Enter</span>
              </button>
            </form>

            <UnifiedSearchDropdown
              id={districtListboxId}
              items={districtSuggestions}
              isOpen={showDistrictMenu}
              activeIndex={districtActiveIndex}
              onActiveIndexChange={setDistrictActiveIndex}
              onSelect={handleDistrictSuggestionSelect}
              helperMessage={effectiveHint}
              className="absolute left-0 right-0 z-50"
              style={{
                top: 'calc(100% + 0.5rem)',
                maxHeight: 'min(27.5rem, calc(50dvh - 0.5rem))',
              }}
            />

            {showLandingRecent && (
              <RecentSearchesList
                items={recentSearches}
                direction="down"
                onSelect={handleRecentSelect}
                onRemove={onRemoveRecent}
                className="absolute left-0 right-0 z-40"
                style={{
                  top: 'calc(100% + 0.75rem)',
                  maxHeight: 'min(19rem, max(6.5rem, calc(50dvh - 10.5rem)))',
                }}
              />
            )}
          </div>

          <ErrorBanner message={errorMessage} tone={errorTone} className={s.homeErrorClass} />
        </div>
      </div>
    ) : (
      <div className={s.homeOuterClass}>
        <div
          className="flex flex-col items-center pointer-events-auto"
          style={s.homeInnerStyle}
        >
          <div ref={districtContainerRef} className="relative">
            <form
              onSubmit={handleFormSubmit}
              data-surface=""
              style={s.homeFormStyle}
              className={s.homeFormClass}
            >
              <button
                type="button"
                onClick={() => {
                  closeDistrictMenu();
                  onDetectGps();
                }}
                disabled={isLoading}
                title="Detect my current district via GPS"
                aria-label="Detect"
                className={s.homeDetectClass}
              >
                <LocateFixed size={15} style={{ width: '0.9625rem', height: '0.9625rem' }} aria-hidden="true" />
                <span>Detect</span>
              </button>

              <div
                className="w-[1px] h-[1.5125rem] bg-[rgba(255,255,255,0.07)] mx-[0.825rem] shrink-0"
                aria-hidden="true"
              />

              <input
                ref={locationInputRef}
                type="text"
                value={query}
                onChange={(e) => handleDistrictInputChange(e.target.value)}
                onFocus={handleDistrictInputFocus}
                onKeyDown={handleDistrictKeyDown}
                placeholder={UNIFIED_SEARCH_PLACEHOLDER}
                aria-label="Search district, city or place"
                autoComplete="off"
                {...districtInputAriaProps}
                disabled={isLoading}
                className={s.homeInputClass}
              />

              <button
                type="submit"
                disabled={isLoading}
                className={s.homeEnterClass}
              >
                <CornerDownLeft size={14} style={{ width: '0.89375rem', height: '0.89375rem' }} aria-hidden="true" />
                <span>Enter</span>
              </button>
            </form>

            <UnifiedSearchDropdown
              id={districtListboxId}
              items={districtSuggestions}
              isOpen={showDistrictMenu}
              activeIndex={districtActiveIndex}
              onActiveIndexChange={setDistrictActiveIndex}
              onSelect={handleDistrictSuggestionSelect}
              helperMessage={effectiveHint}
              className="absolute left-0 right-0 z-50"
              style={{
                top: 'calc(100% + 0.5rem)',
                maxHeight: 'min(27.5rem, calc(50dvh - 0.5rem))',
              }}
            />

            {showLandingRecent && (
              <RecentSearchesList
                items={recentSearches}
                direction="down"
                onSelect={handleRecentSelect}
                onRemove={onRemoveRecent}
                className="absolute left-0 right-0 z-40"
                style={{
                  top: 'calc(100% + 0.75rem)',
                  maxHeight: 'min(19rem, max(6.5rem, calc(50dvh - 10.5rem)))',
                }}
              />
            )}
          </div>

          {errorMessage && (
            <p
              role={errorTone === 'warning' ? 'status' : 'alert'}
              className={
                errorTone === 'warning'
                  ? s.homeErrorClass.replace('text-red-400', 'text-yellow-300')
                  : s.homeErrorClass
              }
            >
              {errorMessage}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (isMobileBar) {
    return theme === 'brutalist' ? (
      <>
        <div
          className="nc-mobile-topbar-wrap nc-layout-topbar fixed z-40 flex flex-col items-stretch pointer-events-none"
          style={{
            top: `calc(${isShortLandscape ? 0.375 : 0.75}rem + env(safe-area-inset-top, 0px))`,
            left: 'max(var(--edge), env(safe-area-inset-left, 0px))',
            right: 'max(var(--edge), env(safe-area-inset-right, 0px))',
          }}
        >
          <div
            ref={topBarRef}
            data-mobile-top-bar="true"
            data-district-top-bar="true"
            style={s.mobileBarStyle}
            className={s.mobileBarClass}
          >
            {/* Row 1: Back | Location | GPS */}
            <div ref={districtContainerRef} className="relative flex items-center gap-[0.5rem] w-full">
              <button
                ref={backBtnRef}
                data-topbar-back="true"
                data-clickable="true"
                data-surface=""
                style={{ '--i': 0 }}
                type="button"
                onClick={onResetToLanding}
                title="Back to landing view"
                aria-label="Back to landing view"
                className={s.mobileBackBtnClass}
              >
                <ArrowLeft size={18} style={{ width: '1.125rem', height: '1.125rem' }} aria-hidden="true" />
              </button>

              <form onSubmit={handleFormSubmit} className="flex-1 min-w-0">
                <input
                  ref={locationInputRef}
                  type="text"
                  value={query}
                  title={query}
                  onChange={(e) => handleDistrictInputChange(e.target.value)}
                  onFocus={handleDistrictInputFocus}
                  onKeyDown={handleDistrictKeyDown}
                  onBlur={handleDistrictInputBlur}
                  placeholder={UNIFIED_SEARCH_PLACEHOLDER}
                  aria-label="Active district search"
                  autoComplete="off"
                  {...districtInputAriaProps}
                  disabled={isLoading}
                  data-clickable="true"
                  data-surface=""
                  style={{
                    ...s.topbarLocationStyle,
                    padding: '0 0.5625rem',
                    letterSpacing: '0.03em',
                    '--i': 0,
                  }}
                  className={s.mobileInputClass}
                />
              </form>

              <button
                type="button"
                onClick={() => {
                  closeDistrictMenu();
                  onDetectGps();
                }}
                disabled={isLoading}
                data-clickable="true"
                data-surface=""
                style={{ '--i': 0 }}
                title="Detect my current district via GPS"
                aria-label="Detect my current district via GPS"
                className={s.mobileGpsBtnClass}
              >
                <LocateFixed size={17} style={{ width: '1.0625rem', height: '1.0625rem' }} aria-hidden="true" />
              </button>

              <UnifiedSearchDropdown
                id={districtListboxId}
                items={districtSuggestions}
                isOpen={showDistrictMenu}
                activeIndex={districtActiveIndex}
                onActiveIndexChange={setDistrictActiveIndex}
                onSelect={handleDistrictSuggestionSelect}
                helperMessage={effectiveHint}
                className="absolute left-0 right-0 z-[60]"
                style={{
                  top: 'calc(100% + 0.375rem)',
                  maxHeight: 'min(27.5rem, calc(100dvh - 6.5rem))',
                }}
              />

              {showDistrictRecent && (
                <RecentSearchesList
                  items={recentSearches}
                  direction="down"
                  onSelect={handleRecentSelect}
                  onRemove={onRemoveRecent}
                  className="absolute left-0 right-0 z-[60]"
                  style={{
                    top: 'calc(100% + 0.375rem)',
                    maxHeight: 'min(22rem, calc(100dvh - 6.5rem))',
                  }}
                />
              )}
            </div>

            {/* Row 2: Date & Time | Category Dropdown | Place Search */}
            <div
              ref={placeSearchContainerRef}
              className="relative flex items-center gap-[0.5rem] w-full"
            >
              {isPlaceSearchOpen ? (
                <div
                  data-mobile-place-search="true"
                  data-surface=""
                  className="nc-lift flex items-center flex-1 min-w-0"
                  style={{
                    '--i': 0,
                    height: 'var(--row-h)',
                    padding: '0 0.25rem 0 0.75rem',
                    gap: '0.5rem',
                    color: 'var(--cream)',
                  }}
                >
                  <Search
                    size={16}
                    strokeWidth={1.75}
                    color="var(--cream)"
                    style={{ width: '1rem', height: '1rem' }}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <input
                    ref={placeSearchInputRef}
                    type="text"
                    value={placeSearchQuery}
                    onChange={(e) => {
                      setPlaceSearchQuery(e.target.value);
                      setPlaceActiveIndex(-1);
                    }}
                    onKeyDown={handleMobilePlaceKeyDown}
                    placeholder="Search places..."
                    aria-label="Search places in current district"
                    autoComplete="off"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={showMobilePlaceMenu}
                    aria-controls={showMobilePlaceMenu ? mobilePlaceListboxId : undefined}
                    aria-activedescendant={
                      showMobilePlaceMenu && placeActiveIndex >= 0
                        ? `${mobilePlaceListboxId}-option-${placeActiveIndex}`
                        : undefined
                    }
                    className="flex-1 min-w-0 bg-transparent border-none outline-none placeholder:text-[var(--muted)]"
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: '0.9375rem',
                      color: 'var(--cream)',
                    }}
                  />
                  <button
                    type="button"
                    aria-label="Close place search"
                    onClick={() => closeMobilePlaceSearch({ restoreFocus: true, clearQuery: true })}
                    className="flex items-center justify-center shrink-0 bg-transparent border-none cursor-pointer p-0 text-[var(--cream)]"
                    style={{ width: '2.75rem', height: '2.75rem' }}
                  >
                    <X size={17} strokeWidth={2} style={{ width: '1.0625rem', height: '1.0625rem' }} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  <button
                    ref={dateTimeTriggerRef}
                    type="button"
                    data-clickable="true"
                    data-surface=""
                    data-open={isPickerOpen ? 'true' : 'false'}
                    aria-expanded={isPickerOpen}
                    aria-haspopup="dialog"
                    aria-label="Select prediction date and time"
                    onClick={() => togglePicker(dateTimeTriggerRef)}
                    className={s.mobileDtBtnClass}
                    style={{ ...s.mobileDtBtnStyle, padding: '0 0.5rem', '--i': 0 }}
                  >
                    <Calendar
                      size={15}
                      strokeWidth={1.75}
                      color="var(--cream)"
                      style={{ width: '0.9375rem', height: '0.9375rem' }}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                    <span
                      className="inline-flex items-center min-w-0 overflow-hidden tabular-nums"
                      style={{ gap: '0.25rem', whiteSpace: 'nowrap' }}
                    >
                      <span style={s.mobileDatetimeTextStyle}>
                        {formatTopBarDateShort(selectedDate)}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          ...s.mobileDatetimeTextStyle,
                          color: 'var(--muted)',
                        }}
                      >
                        ·
                      </span>
                      <span style={s.mobileDatetimeTextStyle}>
                        {formatTopBarTime(selectedTime)}
                      </span>
                    </span>
                    <ChevronDown
                      size={14}
                      strokeWidth={2}
                      color="var(--cream)"
                      className="shrink-0"
                      aria-hidden="true"
                      style={{
                        width: '0.875rem',
                        height: '0.875rem',
                        marginLeft: 'auto',
                        transform: isPickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 150ms ease',
                      }}
                    />
                  </button>

                  {theme === 'brutalist' && (
                    <div className="relative shrink-0">
                      <button
                        ref={categoryTriggerRef}
                        type="button"
                        data-clickable="true"
                        data-surface=""
                        data-open={isCategoryOpen ? 'true' : 'false'}
                        aria-haspopup="listbox"
                        aria-expanded={isCategoryOpen}
                        aria-controls={isCategoryMounted ? 'mobile-category-listbox' : undefined}
                        aria-label={`Category: ${activeChip}`}
                        onClick={() => {
                          closeDistrictMenu();
                          setIsPickerOpen(false);
                          setIsCategoryOpen((prev) => !prev);
                        }}
                        className="nc-lift shrink-0"
                        style={{
                          '--i': 0,
                          position: 'relative',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.25rem',
                          width: '6.625rem',
                          height: '3rem',
                          padding: '0 0.5625rem',
                          cursor: 'pointer',
                          color: 'var(--cream)',
                          ...s.mobileCategoryTextStyle,
                        }}
                      >
                        <span className="truncate">{activeChip}</span>
                        <ChevronDown
                          size={14}
                          strokeWidth={2}
                          color="var(--cream)"
                          className="shrink-0"
                          aria-hidden="true"
                          style={{
                            width: '0.875rem',
                            height: '0.875rem',
                            transform: isCategoryOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                            transition: 'transform 150ms ease',
                          }}
                        />
                      </button>

                      {isCategoryMounted && (
                        <div
                          ref={categoryMenuRef}
                          id="mobile-category-listbox"
                          role="listbox"
                          aria-label="Place categories"
                          aria-hidden={!isCategoryOpen}
                          inert={!isCategoryOpen}
                          className="nc-lift nc-cat-menu"
                          style={{
                            position: 'absolute',
                            top: '100%',
                            right: 0,
                            width: '9.25rem',
                            zIndex: 50,
                            '--lift-shadow': '0.25rem',
                            pointerEvents: isCategoryOpen ? 'auto' : 'none',
                            clipPath: isCategoryRevealed
                              ? 'inset(0 -0.5rem -0.5rem 0)'
                              : 'inset(0 0 100% 0)',
                            transition: prefersReducedMotion()
                              ? 'none'
                              : 'clip-path 160ms ease-out',
                          }}
                        >
                          {FILTER_GROUPS.map((group, idx) => {
                            const isSelected = activeChip === group;
                            return (
                              <button
                                key={group}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onClick={() => {
                                  onSelectChip?.(group);
                                  categoryTriggerRef.current?.focus();
                                  setIsCategoryOpen(false);
                                }}
                                className="nc-cat-menu-item w-full cursor-pointer"
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'flex-start',
                                  height: '2.625rem',
                                  padding: '0 0.75rem',
                                  border: 'none',
                                  borderTop: idx > 0 ? '1px solid var(--line)' : 'none',
                                  borderRadius: 0,
                                  textAlign: 'left',
                                  ...s.mobileCategoryTextStyle,
                                }}
                              >
                                {group}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    ref={placeSearchTriggerRef}
                    type="button"
                    data-clickable="true"
                    data-surface=""
                    data-mobile-place-search-trigger="true"
                    aria-expanded="false"
                    aria-label="Search places in district"
                    title="Search places in district"
                    onClick={openMobilePlaceSearch}
                    className="nc-lift flex items-center justify-center shrink-0 cursor-pointer p-0 text-[var(--cream)]"
                    style={{
                      '--i': 0,
                      width: 'var(--row-h)',
                      height: 'var(--row-h)',
                    }}
                  >
                    <Search size={17} strokeWidth={2} style={{ width: '1.0625rem', height: '1.0625rem' }} aria-hidden="true" />
                  </button>
                </>
              )}

              <PlaceSearchDropdown
                id={mobilePlaceListboxId}
                items={mobilePlaceResults}
                isOpen={showMobilePlaceMenu}
                activeIndex={placeActiveIndex}
                onActiveIndexChange={setPlaceActiveIndex}
                onSelect={handleMobilePlaceSelect}
                direction="down"
                className="absolute left-0 right-0 z-[60]"
                style={{
                  top: 'calc(100% + 0.375rem)',
                  maxHeight: 'min(18rem, calc(100dvh - var(--topbar-bottom, 7.5rem) - 1.5rem))',
                }}
              />
            </div>
          </div>

          {isPickerMounted && (
            <DateTimePicker
              isOpen={isPickerOpen}
              selectedDate={selectedDate}
              selectedTime={selectedTime}
              holidays={holidays}
              districtName={districtName}
              triggerRefs={[dateTimeTriggerRef]}
              onApply={(nextDate, nextTime) => onDateTimeApply?.(nextDate, nextTime)}
              onClose={closePicker}
              onExited={() => setIsPickerMounted(false)}
            />
          )}
        </div>

        {errorMessage && (
          <div className={s.mobileErrorClass} style={s.mobileErrorStyle}>
            <ErrorBanner message={errorMessage} tone={errorTone} className="pointer-events-auto" />
          </div>
        )}
      </>
    ) : (
      <div
        className="nc-mobile-topbar-wrap nc-layout-topbar fixed z-40 flex flex-col items-stretch pointer-events-none"
        style={{
          top: `calc(${isShortLandscape ? 0.375 : 0.75}rem + env(safe-area-inset-top, 0px))`,
          left: 'max(var(--edge), env(safe-area-inset-left, 0px))',
          right: 'max(var(--edge), env(safe-area-inset-right, 0px))',
        }}
      >
        <div
          ref={topBarRef}
          data-mobile-top-bar="true"
          data-district-top-bar="true"
          data-surface=""
          style={s.mobileBarStyle}
          className={s.mobileBarClass}
        >
          {/* Row 1: Back | District | GPS */}
          <div ref={districtContainerRef} className="relative">
            <form
              onSubmit={handleFormSubmit}
              className="flex items-center"
              style={{
                height: 'var(--row-h)',
                margin: '-1px -1px 0 -1px',
                width: 'calc(100% + 2px)',
                gap: '0.25rem',
              }}
            >
              <button
                ref={backBtnRef}
                data-topbar-back="true"
                type="button"
                onClick={onResetToLanding}
                title="Back to landing view"
                aria-label="Back to landing view"
                style={{ width: 'var(--row-h)', height: 'var(--row-h)' }}
                className={s.mobileBackBtnClass}
              >
                <ArrowLeft size={18} style={{ width: '1.125rem', height: '1.125rem' }} aria-hidden="true" />
              </button>

              <input
                ref={locationInputRef}
                type="text"
                value={query}
                title={query}
                onChange={(e) => handleDistrictInputChange(e.target.value)}
                onFocus={handleDistrictInputFocus}
                onKeyDown={handleDistrictKeyDown}
                onBlur={handleDistrictInputBlur}
                placeholder={UNIFIED_SEARCH_PLACEHOLDER}
                aria-label="Active district search"
                autoComplete="off"
                {...districtInputAriaProps}
                disabled={isLoading}
                style={s.mobileInputStyle}
                className={s.mobileInputClass}
              />

              <button
                type="button"
                onClick={() => {
                  closeDistrictMenu();
                  onDetectGps();
                }}
                disabled={isLoading}
                title="Detect my current district via GPS"
                aria-label="Detect my current district via GPS"
                style={{ width: 'var(--row-h)', height: 'var(--row-h)' }}
                className={s.mobileGpsBtnClass}
              >
                <LocateFixed size={17} style={{ width: '1.0625rem', height: '1.0625rem' }} aria-hidden="true" />
              </button>
            </form>

            <UnifiedSearchDropdown
              id={districtListboxId}
              items={districtSuggestions}
              isOpen={showDistrictMenu}
              activeIndex={districtActiveIndex}
              onActiveIndexChange={setDistrictActiveIndex}
              onSelect={handleDistrictSuggestionSelect}
              helperMessage={effectiveHint}
              className="absolute left-0 right-0 z-[60]"
              style={{
                top: 'calc(100% + 0.375rem)',
                maxHeight: 'min(17rem, calc(100dvh - 6.5rem))',
              }}
            />

            {showDistrictRecent && (
              <RecentSearchesList
                items={recentSearches}
                direction="down"
                onSelect={handleRecentSelect}
                onRemove={onRemoveRecent}
                className="absolute left-0 right-0 z-[60]"
                style={{
                  top: 'calc(100% + 0.375rem)',
                  maxHeight: 'min(17rem, calc(100dvh - 6.5rem))',
                }}
              />
            )}
          </div>

          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 'calc(var(--row-h) + var(--mobile-bar-gap) / 2 - 1px)',
              left: 0,
              right: 0,
              height: '1px',
              backgroundColor: 'rgba(255, 255, 255, 0.10)',
              pointerEvents: 'none',
            }}
          />

          {/* Row 2: Merged Date & Time | Category Dropdown | Place Search */}
          <div
            ref={placeSearchContainerRef}
            className="relative flex items-center"
            style={{
              height: 'var(--row-h)',
              margin: '0 -1px -1px -1px',
              width: 'calc(100% + 2px)',
            }}
          >
            {isPlaceSearchOpen ? (
              <div
                data-mobile-place-search="true"
                className="flex items-center flex-1 min-w-0 h-full"
                style={{
                  padding: '0 0.25rem 0 0.875rem',
                  gap: '0.5rem',
                }}
              >
                <Search
                  size={16}
                  strokeWidth={1.75}
                  color="#A3A7B0"
                  style={{ width: '1rem', height: '1rem' }}
                  className="shrink-0"
                  aria-hidden="true"
                />
                <input
                  ref={placeSearchInputRef}
                  type="text"
                  value={placeSearchQuery}
                  onChange={(e) => {
                    setPlaceSearchQuery(e.target.value);
                    setPlaceActiveIndex(-1);
                  }}
                  onKeyDown={handleMobilePlaceKeyDown}
                  placeholder="Search places..."
                  aria-label="Search places in current district"
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={showMobilePlaceMenu}
                  aria-controls={showMobilePlaceMenu ? mobilePlaceListboxId : undefined}
                  aria-activedescendant={
                    showMobilePlaceMenu && placeActiveIndex >= 0
                      ? `${mobilePlaceListboxId}-option-${placeActiveIndex}`
                      : undefined
                  }
                  className="flex-1 min-w-0 bg-transparent border-none outline-none placeholder:text-[var(--min-text-3)]"
                  style={{
                    fontFamily: 'var(--min-font-ui)',
                    fontSize: '0.9375rem',
                    color: 'var(--min-text)',
                  }}
                />
                <button
                  type="button"
                  aria-label="Close place search"
                  onClick={() => closeMobilePlaceSearch({ restoreFocus: true, clearQuery: true })}
                  className="flex items-center justify-center shrink-0 bg-transparent border-none cursor-pointer p-0 text-[var(--min-text-2)] active:text-[var(--min-text)]"
                  style={{ width: '2.75rem', height: '2.75rem' }}
                >
                  <X size={17} strokeWidth={2} style={{ width: '1.0625rem', height: '1.0625rem' }} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <>
                <button
                  ref={dateTimeTriggerRef}
                  type="button"
                  data-surface=""
                  data-open={isPickerOpen ? 'true' : 'false'}
                  aria-expanded={isPickerOpen}
                  aria-haspopup="dialog"
                  aria-label="Select prediction date and time"
                  onClick={() => togglePicker(dateTimeTriggerRef)}
                  className={s.mobileDtBtnClass}
                  style={{ ...s.mobileDtBtnStyle, padding: '0 0.625rem' }}
                >
                  <Calendar
                    size={15}
                    strokeWidth={1.75}
                    style={{ width: '0.9375rem', height: '0.9375rem' }}
                    color={isPickerOpen ? '#FFFFFF' : '#A3A7B0'}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <span
                    className="inline-flex items-center min-w-0 overflow-hidden tabular-nums"
                    style={{ gap: '0.25rem', whiteSpace: 'nowrap' }}
                  >
                    <span style={s.mobileDatetimeTextStyle}>
                      {formatTopBarDateShort(selectedDate)}
                    </span>
                    <span
                      aria-hidden="true"
                      style={{
                        ...s.mobileDatetimeTextStyle,
                        color: 'var(--min-text-2)',
                      }}
                    >
                      ·
                    </span>
                    <span style={s.mobileDatetimeTextStyle}>
                      {formatTopBarTime(selectedTime)}
                    </span>
                  </span>
                  <ChevronDown
                    size={14}
                    strokeWidth={2}
                    color="#A3A7B0"
                    className="shrink-0"
                    aria-hidden="true"
                    style={{
                      width: '0.875rem',
                      height: '0.875rem',
                      marginLeft: 'auto',
                      transform: isPickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      transition: 'transform 150ms ease',
                    }}
                  />
                </button>

                <div
                  style={{
                    width: '1px',
                    height: '1.25rem',
                    backgroundColor: 'var(--min-border)',
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                />

                <div className="relative shrink-0" style={{ width: '6.5rem' }}>
                  <button
                    ref={categoryTriggerRef}
                    type="button"
                    data-surface=""
                    data-open={isCategoryOpen ? 'true' : 'false'}
                    aria-haspopup="listbox"
                    aria-expanded={isCategoryOpen}
                    aria-controls={isCategoryMounted ? 'mobile-category-listbox' : undefined}
                    aria-label={`Category: ${activeChip}`}
                    onClick={() => {
                      closeDistrictMenu();
                      setIsPickerOpen(false);
                      setIsCategoryOpen((prev) => !prev);
                    }}
                    className="w-full shrink-0"
                    style={{
                      '--i': 1,
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.25rem',
                      width: '100%',
                      height: 'var(--row-h)',
                      padding: '0 0.625rem',
                      background: 'transparent',
                      border: 'none',
                      boxShadow: 'var(--min-shadow-none)',
                      cursor: 'pointer',
                      ...s.mobileCategoryTextStyle,
                    }}
                  >
                    <span className="truncate">{activeChip}</span>
                    <ChevronDown
                      size={14}
                      strokeWidth={2}
                      color="#A3A7B0"
                      className="shrink-0"
                      aria-hidden="true"
                      style={{
                        width: '0.875rem',
                        height: '0.875rem',
                        transform: isCategoryOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 150ms ease',
                      }}
                    />
                  </button>

                  {isCategoryMounted && (
                    <div
                      ref={categoryMenuRef}
                      id="mobile-category-listbox"
                      role="listbox"
                      aria-label="Place categories"
                      aria-hidden={!isCategoryOpen}
                      inert={!isCategoryOpen}
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 0.375rem)',
                        right: 0,
                        minWidth: '10rem',
                        width: '100%',
                        zIndex: 50,
                        padding: '0.25rem',
                        borderRadius: '0.75rem',
                        background: '#121317',
                        border: '1px solid rgba(255, 255, 255, 0.09)',
                        boxShadow: '0 1rem 2.5rem rgba(0, 0, 0, 0.5)',
                        pointerEvents: isCategoryOpen ? 'auto' : 'none',
                        clipPath: isCategoryRevealed
                          ? 'inset(0 -2.5rem -2.5rem -2.5rem round 0.75rem)'
                          : 'inset(0 0 100% 0 round 0.75rem)',
                        transition: prefersReducedMotion()
                          ? 'none'
                          : 'clip-path 160ms ease-out',
                      }}
                    >
                      {FILTER_GROUPS.map((group) => {
                        const isSelected = activeChip === group;
                        return (
                          <button
                            key={group}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              onSelectChip?.(group);
                              categoryTriggerRef.current?.focus();
                              setIsCategoryOpen(false);
                            }}
                            className="w-full cursor-pointer"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              height: '2.5rem',
                              padding: '0 0.75rem',
                              border: 'none',
                              borderRadius: '0.5rem',
                              background: isSelected
                                ? 'rgba(255, 255, 255, 0.06)'
                                : 'transparent',
                              color: '#E8E9EC',
                              fontFamily: 'var(--min-font-ui)',
                              fontSize: '0.9375rem',
                              fontWeight: 500,
                              lineHeight: 1,
                              textAlign: 'left',
                            }}
                          >
                            <span>{group}</span>
                            {isSelected && (
                              <Check
                                size={16}
                                strokeWidth={2}
                                color="#E8E9EC"
                                style={{ width: '1rem', height: '1rem', flexShrink: 0 }}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    width: '1px',
                    height: '1.25rem',
                    backgroundColor: 'var(--min-border)',
                    flexShrink: 0,
                  }}
                  aria-hidden="true"
                />

                <button
                  ref={placeSearchTriggerRef}
                  type="button"
                  data-mobile-place-search-trigger="true"
                  aria-expanded="false"
                  aria-label="Search places in district"
                  title="Search places in district"
                  onClick={openMobilePlaceSearch}
                  className="flex items-center justify-center shrink-0 bg-transparent border-none cursor-pointer p-0 text-[var(--min-text-2)] active:text-[var(--min-text)]"
                  style={{
                    width: 'var(--row-h)',
                    height: 'var(--row-h)',
                  }}
                >
                  <Search size={17} strokeWidth={1.85} style={{ width: '1.0625rem', height: '1.0625rem' }} aria-hidden="true" />
                </button>
              </>
            )}

            <PlaceSearchDropdown
              id={mobilePlaceListboxId}
              items={mobilePlaceResults}
              isOpen={showMobilePlaceMenu}
              activeIndex={placeActiveIndex}
              onActiveIndexChange={setPlaceActiveIndex}
              onSelect={handleMobilePlaceSelect}
              direction="down"
              className="absolute left-0 right-0 z-[60]"
              style={{
                top: 'calc(100% + 0.375rem)',
                maxHeight: 'min(18rem, calc(100dvh - var(--topbar-bottom, 7.5rem) - 1.5rem))',
              }}
            />
          </div>
        </div>

        {isPickerMounted && (
          <DateTimePicker
            isOpen={isPickerOpen}
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            holidays={holidays}
            districtName={districtName}
            triggerRefs={[dateTimeTriggerRef]}
            onApply={(nextDate, nextTime) => onDateTimeApply?.(nextDate, nextTime)}
            onClose={closePicker}
            onExited={() => setIsPickerMounted(false)}
          />
        )}

        {errorMessage && (
          <p
            role={errorTone === 'warning' ? 'status' : 'alert'}
            style={s.mobileErrorStyle}
            className={
              errorTone === 'warning'
                ? s.mobileErrorClass.replace('text-red-400', 'text-yellow-300')
                : s.mobileErrorClass
            }
          >
            {errorMessage}
          </p>
        )}
      </div>
    );
  }

  return theme === 'brutalist' ? (
    <>
      <div
        className="nc-layout-topbar fixed z-40 flex flex-col items-start pointer-events-none"
        style={{
          top: 'var(--edge)',
          left: 'var(--edge)',
          maxWidth: 'calc(100vw - 2 * var(--edge))',
        }}
      >
        <div
          ref={topBarRef}
          data-district-top-bar="true"
          style={s.desktopBarStyle}
          className="pointer-events-auto max-w-full"
        >
          <button
            ref={backBtnRef}
            data-topbar-back="true"
            data-clickable="true"
            data-surface=""
            style={{ '--i': 0 }}
            type="button"
            onClick={onResetToLanding}
            title="Back to landing view"
            aria-label="Back to landing view"
            className={s.desktopBackBtnClass}
          >
            <ArrowLeft size={16} style={{ width: '1rem', height: '1rem' }} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onDetectGps}
            disabled={isLoading}
            data-clickable="true"
            data-surface=""
            style={{ '--i': 0 }}
            title="Detect my current district via GPS"
            aria-label="Detect my current district via GPS"
            className={s.desktopGpsBtnClass}
          >
            <LocateFixed size={15} style={{ width: '0.9375rem', height: '0.9375rem' }} aria-hidden="true" />
          </button>

          <div ref={districtContainerRef} className="relative min-w-0 shrink">
            <form onSubmit={handleFormSubmit} className="min-w-0">
              <div
                className="relative inline-grid items-center align-middle"
                style={{
                  minWidth: 'var(--bar-loc-w)',
                  maxWidth:
                    'calc(100vw - 2 * var(--edge) - var(--toggle-w) - var(--pill-gap) - 2 * var(--row-h) - var(--bar-date-w) - var(--bar-time-w) - 4 * var(--pill-gap))',
                  width: 'fit-content',
                }}
              >
                <span
                  aria-hidden="true"
                  className="invisible whitespace-pre pointer-events-none select-none"
                  style={{
                    ...s.topbarLocationStyle,
                    gridArea: '1 / 1',
                    display: 'flex',
                    alignItems: 'center',
                    paddingRight: '1.25rem',
                  }}
                >
                  {query || UNIFIED_SEARCH_PLACEHOLDER}
                </span>
                <input
                  ref={locationInputRef}
                  type="text"
                  value={query}
                  title={query}
                  onChange={(e) => handleDistrictInputChange(e.target.value)}
                  onFocus={handleDistrictInputFocus}
                  onKeyDown={handleDistrictKeyDown}
                  onBlur={handleDistrictInputBlur}
                  placeholder={UNIFIED_SEARCH_PLACEHOLDER}
                  aria-label="Active district search"
                  autoComplete="off"
                  {...districtInputAriaProps}
                  disabled={isLoading}
                  data-clickable="true"
                  data-surface=""
                  style={{
                    ...s.topbarLocationStyle,
                    gridArea: '1 / 1',
                    width: '100%',
                    '--i': 0,
                  }}
                  className={s.desktopInputClass}
                />
              </div>
            </form>

            <UnifiedSearchDropdown
              id={districtListboxId}
              items={districtSuggestions}
              isOpen={showDistrictMenu}
              activeIndex={districtActiveIndex}
              onActiveIndexChange={setDistrictActiveIndex}
              onSelect={handleDistrictSuggestionSelect}
              helperMessage={effectiveHint}
              className="absolute left-0 z-[60]"
              style={{
                top: 'calc(100% + 0.5rem)',
                width: 'max(100%, 19rem)',
                maxWidth: 'min(24rem, calc(100vw - 2 * var(--edge)))',
                maxHeight: 'min(20rem, calc(100dvh - 6.5rem))',
              }}
            />

            {showDistrictRecent && (
              <RecentSearchesList
                items={recentSearches}
                direction="down"
                onSelect={handleRecentSelect}
                onRemove={onRemoveRecent}
                className="absolute left-0 z-[60]"
                style={{
                  top: 'calc(100% + 0.5rem)',
                  width: 'max(100%, 19rem)',
                  maxWidth: 'min(24rem, calc(100vw - 2 * var(--edge)))',
                  maxHeight: 'min(20rem, calc(100dvh - 6.5rem))',
                }}
              />
            )}
          </div>

          <button
            ref={dateTriggerRef}
            type="button"
            data-clickable="true"
            data-surface=""
            data-open={isPickerOpen ? 'true' : 'false'}
            aria-expanded={isPickerOpen}
            aria-haspopup="dialog"
            aria-label="Select prediction date"
            onClick={() => togglePicker(dateTriggerRef)}
            className="nc-lift cmd-dt-trigger shrink-0"
            style={{ ...s.desktopDateBtnStyle, '--i': 0 }}
          >
            <Calendar
              size={15}
              strokeWidth={1.75}
              color="var(--cream)"
              style={{ width: '0.9375rem', height: '0.9375rem' }}
              aria-hidden="true"
            />
            <span className="tabular-nums" style={s.topbarDatetimeTextStyle}>
              {formatTopBarDate(selectedDate)}
            </span>
          </button>

          <button
            ref={timeTriggerRef}
            type="button"
            data-clickable="true"
            data-surface=""
            data-open={isPickerOpen ? 'true' : 'false'}
            aria-expanded={isPickerOpen}
            aria-haspopup="dialog"
            aria-label="Select prediction hour"
            onClick={() => togglePicker(timeTriggerRef)}
            className="nc-lift cmd-dt-trigger shrink-0"
            style={{ ...s.desktopTimeBtnStyle, '--i': 0 }}
          >
            <Clock
              size={15}
              strokeWidth={1.75}
              color="var(--cream)"
              style={{ width: '0.9375rem', height: '0.9375rem' }}
              aria-hidden="true"
            />
            <span className="tabular-nums" style={s.topbarDatetimeTextStyle}>
              {formatTopBarTime(selectedTime)}
            </span>
            <ChevronDown
              size={14}
              strokeWidth={2}
              color="var(--cream)"
              aria-hidden="true"
              style={{
                width: '0.875rem',
                height: '0.875rem',
                transform: isPickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            />
          </button>

          {isPickerMounted && (
            <DateTimePicker
              isOpen={isPickerOpen}
              selectedDate={selectedDate}
              selectedTime={selectedTime}
              holidays={holidays}
              districtName={districtName}
              triggerRefs={[dateTriggerRef, timeTriggerRef]}
              onApply={(nextDate, nextTime) => onDateTimeApply?.(nextDate, nextTime)}
              onClose={closePicker}
              onExited={() => {
                if (!isPickerOpenRef.current) setIsPickerMounted(false);
              }}
            />
          )}
        </div>
      </div>

      {errorMessage && (
        <div className={s.desktopErrorClass} style={s.desktopErrorStyle}>
          <ErrorBanner message={errorMessage} className="pointer-events-auto" />
        </div>
      )}
    </>
  ) : (
    <div
      className="nc-layout-topbar fixed z-40 flex flex-col items-start pointer-events-none"
      style={{
        top: 'var(--edge)',
        left: 'var(--edge)',
        maxWidth: 'calc(100vw - 2 * var(--edge))',
      }}
    >
      <div
        ref={topBarRef}
        data-district-top-bar="true"
        data-surface=""
        style={s.desktopBarStyle}
        className="pointer-events-auto max-w-full"
      >
        <button
          ref={backBtnRef}
          data-topbar-back="true"
          type="button"
          onClick={onResetToLanding}
          title="Back to landing view"
          aria-label="Back to landing view"
          style={{
            width: 'var(--row-h)',
            height: 'var(--row-h)',
            flexShrink: 0,
          }}
          className={s.desktopBackBtnClass}
        >
          <ArrowLeft size={16} style={{ width: '1rem', height: '1rem' }} aria-hidden="true" />
        </button>

        <div
          style={{
            width: '1px',
            height: '1.125rem',
            backgroundColor: 'var(--min-control-divider)',
            flexShrink: 0,
            pointerEvents: 'none',
          }}
          aria-hidden="true"
        />

        <div ref={districtContainerRef} className="relative flex items-center min-w-0 shrink">
          <form
            onSubmit={handleFormSubmit}
            className="flex items-center min-w-0 shrink"
            style={{
              height: 'var(--row-h)',
              paddingRight: '0.5rem',
            }}
          >
            <button
              type="button"
              onClick={() => {
                closeDistrictMenu();
                onDetectGps();
              }}
              disabled={isLoading}
              title="Detect my current district via GPS"
              aria-label="Detect my current district via GPS"
              style={{ width: 'var(--row-h)', height: 'var(--row-h)' }}
              className={s.desktopGpsBtnClass}
            >
              <LocateFixed size={15} style={{ width: '0.9375rem', height: '0.9375rem' }} aria-hidden="true" />
            </button>

            <div
              className="relative inline-grid items-center min-w-0"
              style={{
                minWidth: 'var(--bar-loc-w)',
                maxWidth:
                  'calc(100vw - 2 * var(--edge) - var(--toggle-w) - var(--pill-gap) - 2 * var(--row-h) - var(--bar-date-w) - var(--bar-time-w) - 1.5rem)',
              }}
            >
              <span
                aria-hidden="true"
                className="invisible whitespace-pre pointer-events-none select-none"
                style={{
                  ...s.desktopInputStyle,
                  gridArea: '1 / 1',
                  height: 'var(--row-h)',
                  display: 'flex',
                  alignItems: 'center',
                  paddingLeft: '0.25rem',
                  paddingRight: '0.75rem',
                }}
              >
                {query || UNIFIED_SEARCH_PLACEHOLDER}
              </span>
              <input
                ref={locationInputRef}
                type="text"
                value={query}
                title={query}
                onChange={(e) => handleDistrictInputChange(e.target.value)}
                onFocus={handleDistrictInputFocus}
                onKeyDown={handleDistrictKeyDown}
                onBlur={handleDistrictInputBlur}
                placeholder={UNIFIED_SEARCH_PLACEHOLDER}
                aria-label="Active district search"
                autoComplete="off"
                {...districtInputAriaProps}
                disabled={isLoading}
                style={{
                  ...s.desktopInputStyle,
                  gridArea: '1 / 1',
                  width: '100%',
                  minWidth: 0,
                  height: 'var(--row-h)',
                  paddingLeft: '0.25rem',
                  paddingRight: '0.5rem',
                }}
                className={s.desktopInputClass}
              />
            </div>
          </form>

          <UnifiedSearchDropdown
            id={districtListboxId}
            items={districtSuggestions}
            isOpen={showDistrictMenu}
            activeIndex={districtActiveIndex}
            onActiveIndexChange={setDistrictActiveIndex}
            onSelect={handleDistrictSuggestionSelect}
            helperMessage={effectiveHint}
            className="absolute left-0 z-[60]"
            style={{
              top: 'calc(100% + 0.5rem)',
              width: 'max(100%, 19rem)',
              maxWidth: 'min(24rem, calc(100vw - 2 * var(--edge)))',
              maxHeight: 'min(20rem, calc(100dvh - 6.5rem))',
            }}
          />

          {showDistrictRecent && (
            <RecentSearchesList
              items={recentSearches}
              direction="down"
              onSelect={handleRecentSelect}
              onRemove={onRemoveRecent}
              className="absolute left-0 z-[60]"
              style={{
                top: 'calc(100% + 0.5rem)',
                width: 'max(100%, 19rem)',
                maxWidth: 'min(24rem, calc(100vw - 2 * var(--edge)))',
                maxHeight: 'min(20rem, calc(100dvh - 6.5rem))',
              }}
            />
          )}
        </div>

        <div
          style={{
            width: '1px',
            height: '1.125rem',
            backgroundColor: 'var(--min-control-divider)',
            flexShrink: 0,
            pointerEvents: 'none',
          }}
          aria-hidden="true"
        />

        <button
          ref={dateTriggerRef}
          type="button"
          data-open={isPickerOpen ? 'true' : 'false'}
          aria-expanded={isPickerOpen}
          aria-haspopup="dialog"
          aria-label="Select prediction date"
          onClick={() => togglePicker(dateTriggerRef)}
          className="cmd-dt-trigger shrink-0"
          style={s.desktopDateBtnStyle}
        >
          <Calendar
            size={15}
            strokeWidth={1.75}
            style={{ width: '0.9375rem', height: '0.9375rem' }}
            color={isPickerOpen ? '#FFFFFF' : '#A3A7B0'}
            aria-hidden="true"
          />
          <span className="tabular-nums" style={s.topbarDatetimeTextStyle}>
            {formatTopBarDate(selectedDate)}
          </span>
          <span
            aria-hidden="true"
            className="cmd-dt-rim"
            style={{
              position: 'absolute',
              bottom: '1px',
              left: '0.75rem',
              right: '0.75rem',
              height: '1px',
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.55) 50%, transparent 100%)',
              pointerEvents: 'none',
              transition: 'opacity 150ms ease',
            }}
          />
        </button>

        <div
          style={{
            width: '1px',
            height: '1.125rem',
            backgroundColor: 'var(--min-control-divider)',
            flexShrink: 0,
            pointerEvents: 'none',
          }}
          aria-hidden="true"
        />

        <button
          ref={timeTriggerRef}
          type="button"
          data-open={isPickerOpen ? 'true' : 'false'}
          aria-expanded={isPickerOpen}
          aria-haspopup="dialog"
          aria-label="Select prediction hour"
          onClick={() => togglePicker(timeTriggerRef)}
          className="cmd-dt-trigger shrink-0"
          style={s.desktopTimeBtnStyle}
        >
          <Clock
            size={15}
            strokeWidth={1.75}
            style={{ width: '0.9375rem', height: '0.9375rem' }}
            color={isPickerOpen ? '#FFFFFF' : '#A3A7B0'}
            aria-hidden="true"
          />
          <span className="tabular-nums" style={s.topbarDatetimeTextStyle}>
            {formatTopBarTime(selectedTime)}
          </span>
          <ChevronDown
            size={14}
            strokeWidth={2}
            color="#A3A7B0"
            aria-hidden="true"
            style={{
              width: '0.875rem',
              height: '0.875rem',
              transform: isPickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
          <span
            aria-hidden="true"
            className="cmd-dt-rim"
            style={{
              position: 'absolute',
              bottom: '1px',
              left: '0.75rem',
              right: '0.75rem',
              height: '1px',
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.55) 50%, transparent 100%)',
              pointerEvents: 'none',
              transition: 'opacity 150ms ease',
            }}
          />
        </button>

        {isPickerMounted && (
          <DateTimePicker
            isOpen={isPickerOpen}
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            holidays={holidays}
            districtName={districtName}
            triggerRefs={[dateTriggerRef, timeTriggerRef]}
            onApply={(nextDate, nextTime) => onDateTimeApply?.(nextDate, nextTime)}
            onClose={closePicker}
            onExited={() => {
              if (!isPickerOpenRef.current) setIsPickerMounted(false);
            }}
          />
        )}
      </div>

      {errorMessage && (
        <p
          role={errorTone === 'warning' ? 'status' : 'alert'}
          style={s.desktopErrorStyle}
          className={
            errorTone === 'warning'
              ? s.desktopErrorClass.replace('text-red-400', 'text-yellow-300')
              : s.desktopErrorClass
          }
        >
          {errorMessage}
        </p>
      )}
    </div>
  );
}
