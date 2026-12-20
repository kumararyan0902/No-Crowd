import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  LocateFixed,
  CornerDownLeft,
  ArrowLeft,
  Calendar,
  Clock,
  ChevronDown,
} from 'lucide-react';
import DateTimePicker from './DateTimePicker';
import {
  formatTopBarDate,
  formatTopBarTime,
} from '../utils/dateTimeHelpers';
import { CHIP_GROUPS } from '../utils/timeProfiles';
import { useTheme } from '../theme/ThemeContext.jsx';

const POPULAR_DISTRICTS = ['Puri', 'Khordha', 'Panjim', 'Margao'];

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
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      fontSize: '13.5px',
      fontWeight: 500,
      lineHeight: 1.2,
      letterSpacing: '-0.01em',
      color: '#F4F4F5',
    },
    mobileDatetimeTextStyle: {
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      fontSize: '14px',
      fontWeight: 500,
      lineHeight: 1.2,
      color: '#F4F4F5',
    },
    mobileCategoryTextStyle: {},
    homeOuterClass:
      'fixed inset-0 z-20 flex flex-col items-center justify-center pointer-events-none px-4',
    homeInnerStyle: { marginTop: '-24px' },
    homeFormClass:
      'bg-[#18181B] border border-[#27272A] rounded-full p-[6px] flex items-center',
    homeFormStyle: { width: 'min(92vw, 620px)', height: '52px' },
    homeDetectClass:
      'h-[38px] px-[14px] rounded-full bg-[#202024] border border-[#2E2E32] text-[#D4D4D8] hover:border-[#3F3F46] hover:text-white flex items-center gap-[6px] text-[13px] font-medium leading-none shrink-0 cursor-pointer disabled:opacity-60',
    homeInputClass:
      'flex-1 min-w-0 bg-transparent border-none outline-none text-[13.5px] font-normal text-[#F4F4F5] placeholder:text-[#71717A] pr-2',
    homeEnterClass:
      'h-[38px] px-[14px] rounded-full bg-[#202024] border border-[#2E2E32] text-[#D4D4D8] hover:border-[#3F3F46] hover:text-white flex items-center gap-[5px] text-[12.5px] font-medium leading-none shrink-0 cursor-pointer disabled:opacity-60',
    homeChipsRowClass: 'mt-[18px] flex items-center justify-center gap-[8px] flex-wrap',
    homeChipClass:
      'bg-[#161619] border border-[#252529] rounded-full py-[3px] px-[12px] text-[11.5px] font-normal text-[#8E8E93] hover:border-[#3F3F46] hover:text-[#E4E4E7] cursor-pointer disabled:opacity-60',
    homeErrorClass:
      'mt-4 text-[12.5px] text-red-400 bg-[#18181B] border border-[#27272A] px-3.5 py-1.5 rounded-full',
    mobileBarStyle: {
      position: 'relative',
      borderRadius: '22px',
      background:
        'linear-gradient(180deg, rgba(28, 28, 31, 0.94) 0%, rgba(18, 18, 20, 0.96) 100%)',
      backdropFilter: 'blur(16px)',
      WebkitBackdropFilter: 'blur(16px)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow:
        'inset 0 1px 0 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 0 rgba(255, 255, 255, 0.03), 0 10px 28px rgba(0, 0, 0, 0.65)',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    mobileBarClass: 'pointer-events-auto w-full',
    mobileBackBtnClass:
      'flex items-center justify-center min-w-[44px] h-[44px] text-[#A1A1AA] active:text-[#F4F4F5] shrink-0 cursor-pointer bg-transparent border-none p-0',
    mobileInputStyle: {
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      fontSize: '14px',
      fontWeight: 500,
      lineHeight: 1.25,
      letterSpacing: '-0.01em',
      color: '#F4F4F5',
      height: '44px',
      padding: '0 10px',
    },
    mobileInputClass:
      'flex-1 min-w-0 bg-transparent border-none placeholder:text-[#71717A] focus:outline-none truncate',
    mobileGpsBtnClass:
      'flex items-center justify-center min-w-[44px] h-[44px] text-[#A1A1AA] active:text-[#F4F4F5] shrink-0 disabled:opacity-50 cursor-pointer bg-transparent border-none p-0',
    mobileDtBtnClass: 'cmd-dt-trigger flex-1 min-w-0',
    mobileDtBtnStyle: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: '7px',
      height: '44px',
      minWidth: '44px',
      background: 'transparent',
      border: 'none',
      padding: '0 12px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    mobileErrorClass:
      'mt-2 self-center text-[14px] text-red-400 px-3.5 py-1.5 rounded-full pointer-events-auto',
    mobileErrorStyle: {
      background: 'rgba(20, 20, 22, 0.92)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
    },
    desktopBarStyle: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      height: '44px',
      padding: '0 4px 0 14px',
      borderRadius: '9999px',
      background:
        'linear-gradient(180deg, rgba(28, 28, 31, 0.92) 0%, rgba(18, 18, 20, 0.95) 100%)',
      backdropFilter: 'blur(16px)',
      WebkitBackdropFilter: 'blur(16px)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow:
        'inset 0 1px 0 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 0 rgba(255, 255, 255, 0.03), 0 10px 28px rgba(0, 0, 0, 0.65)',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    desktopBackBtnClass:
      'flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] shrink-0 cursor-pointer bg-transparent border-none p-0',
    desktopGpsBtnClass:
      'flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] shrink-0 disabled:opacity-50 cursor-pointer bg-transparent border-none p-0',
    desktopInputStyle: {
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      fontSize: '13.5px',
      fontWeight: 500,
      lineHeight: 1.2,
      letterSpacing: '-0.01em',
      color: '#F4F4F5',
    },
    desktopInputClass:
      'flex-1 min-w-[72px] lg:flex-none lg:w-[164px] bg-transparent border-none placeholder:text-[#71717A] focus:outline-none truncate pr-2',
    desktopDateBtnStyle: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      height: '100%',
      background: 'transparent',
      border: 'none',
      padding: '0 12px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    desktopTimeBtnStyle: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      height: '100%',
      background: 'transparent',
      border: 'none',
      padding: '0 12px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    desktopErrorClass: 'mt-2 text-[12px] text-red-400 px-3 py-1 rounded-full pointer-events-auto',
    desktopErrorStyle: {
      background: 'rgba(20, 20, 22, 0.92)',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
    },
  },
  brutalist: {
    topbarLocationStyle: {
      fontFamily: 'var(--font-button)',
      fontSize: '16px',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '1.5px',
      lineHeight: 1.2,
      color: 'var(--cream)',
      height: '48px',
      padding: '0 16px',
    },
    topbarDatetimeTextStyle: {
      fontFamily: 'var(--font-mono)',
      fontSize: '13px',
      fontWeight: 500,
      textTransform: 'uppercase',
      lineHeight: 1.2,
      color: 'var(--cream)',
    },
    mobileDatetimeTextStyle: {
      fontFamily: 'var(--font-mono)',
      fontSize: '12px',
      fontWeight: 500,
      textTransform: 'uppercase',
      lineHeight: 1.2,
      color: 'var(--cream)',
      whiteSpace: 'nowrap',
    },
    mobileCategoryTextStyle: {
      fontFamily: 'var(--font-button)',
      fontSize: '14px',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '1.5px',
      lineHeight: 1,
    },
    homeOuterClass:
      'fixed inset-0 z-20 flex flex-col items-center justify-center pointer-events-none',
    homeInnerStyle: { width: 'calc(100% - 40px)', maxWidth: '720px' },
    homeFormClass: 'nc-home-search-form',
    homeFormStyle: {},
    homeDetectClass:
      'nc-box nc-font-button nc-press nc-home-detect flex items-center justify-center gap-[6px] leading-none cursor-pointer disabled:opacity-60',
    homeInputClass: 'nc-box nc-home-input',
    homeEnterClass:
      'nc-font-button nc-press nc-home-enter flex items-center justify-center gap-[5px] leading-none cursor-pointer disabled:opacity-60',
    homeChipsRowClass: 'mt-[28px] flex items-center justify-center gap-[12px] flex-wrap',
    homeChipClass:
      'nc-popular-chip inline-flex items-center justify-center cursor-pointer disabled:opacity-60',
    homeErrorClass: 'mt-4',
    mobileBarStyle: {
      position: 'relative',
      fontFamily: 'var(--font-body)',
    },
    mobileBarClass: 'pointer-events-auto w-full flex flex-col gap-[10px]',
    mobileBackBtnClass:
      'nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 cursor-pointer p-0',
    mobileInputStyle: {},
    mobileInputClass: 'nc-lift nc-topbar-input nc-font-button w-full min-w-0 truncate',
    mobileGpsBtnClass:
      'nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 disabled:opacity-50 cursor-pointer p-0',
    mobileDtBtnClass: 'nc-lift cmd-dt-trigger flex-1 min-w-0',
    mobileDtBtnStyle: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      gap: '6px',
      height: '48px',
      minWidth: 0,
      padding: '0 10px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--font-body)',
    },
    mobileErrorClass: 'fixed left-0 right-0 z-20 flex justify-center pointer-events-none',
    mobileErrorStyle: { top: 'calc(var(--topbar-bottom, 118px) + 12px)' },
    desktopBarStyle: {
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      gap: '14px',
      fontFamily: 'var(--font-body)',
    },
    desktopBackBtnClass:
      'nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 cursor-pointer p-0',
    desktopGpsBtnClass:
      'nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 disabled:opacity-50 cursor-pointer p-0',
    desktopInputStyle: {},
    desktopInputClass: 'nc-lift nc-topbar-input nc-font-button w-[196px] min-w-[72px] truncate',
    desktopDateBtnStyle: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      height: '48px',
      padding: '0 16px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--font-body)',
    },
    desktopTimeBtnStyle: {
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      gap: '7px',
      height: '48px',
      padding: '0 16px',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      fontFamily: 'var(--font-body)',
    },
    desktopErrorClass: 'fixed left-0 right-0 z-20 flex justify-start pointer-events-none',
    desktopErrorStyle: {
      top: 'calc(var(--chips-bottom, 128px) + 12px)',
      paddingLeft: 'var(--topbar-left, 20px)',
      paddingRight: '280px',
    },
  },
};

function ErrorBanner({ message, className = '', style }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className={`nc-lift flex items-center ${className}`}
      style={{
        borderColor: 'var(--danger)',
        '--lift-shadow-color': 'var(--danger)',
        padding: '10px 14px',
        gap: '10px',
        maxWidth: 'calc(100% - 32px)',
        fontFamily: 'var(--font-body)',
        fontSize: '14px',
        color: 'var(--cream)',
        lineHeight: 1.35,
        ...style,
      }}
    >
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center shrink-0 select-none"
        style={{
          width: '20px',
          height: '20px',
          backgroundColor: 'var(--danger)',
          color: 'var(--dark-text)',
          fontFamily: 'var(--font-body)',
          fontWeight: 600,
          fontSize: '13px',
          lineHeight: 1,
        }}
      >
        !
      </span>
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
  onQuickSelect,
  onDetectGps,
  selectedDate,
  selectedTime,
  holidays,
  districtName,
  onDateTimeApply,
  onResetToLanding,
  isLoading,
  errorMessage,
  activeChip = CHIP_GROUPS[0],
  onSelectChip,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isPickerMounted, setIsPickerMounted] = useState(false);
  const [isCategoryOpen, setIsCategoryOpen] = useState(false);
  const [isCategoryMounted, setIsCategoryMounted] = useState(false);
  const [isCategoryRevealed, setIsCategoryRevealed] = useState(false);
  const [viewportInfo, setViewportInfo] = useState(() =>
    typeof window === 'undefined'
      ? { width: 1280, height: 720 }
      : { width: window.innerWidth, height: window.innerHeight }
  );
  const dateTriggerRef = useRef(null);
  const timeTriggerRef = useRef(null);
  const dateTimeTriggerRef = useRef(null);
  const categoryTriggerRef = useRef(null);
  const categoryMenuRef = useRef(null);
  const topBarRef = useRef(null);
  const backBtnRef = useRef(null);
  const locationInputRef = useRef(null);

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
    } else if (!isMobileBar) {
      setIsPickerMounted(false);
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
      setIsCategoryOpen(false);
      categoryTriggerRef.current?.focus();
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
      const barRect = barEl.getBoundingClientRect();
      const backRect = backEl ? backEl.getBoundingClientRect() : barRect;
      document.documentElement.style.setProperty('--topbar-bottom', `${Math.round(barRect.bottom)}px`);
      document.documentElement.style.setProperty('--topbar-left', `${Math.round(backRect.left)}px`);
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
  }, [isDistrictView, isMobileBar, isShortLandscape]);

  useEffect(() => {
    const el = locationInputRef.current;
    if (!el || document.activeElement === el) return;
    el.scrollLeft = 0;
  }, [query, isDistrictView, isMobileBar, theme, isLoading]);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!query.trim() || isLoading) return;
    setIsPickerOpen(false);
    setIsCategoryOpen(false);
    onSubmitSearch(query.trim());
  };

  if (!isDistrictView) {
    return theme === 'brutalist' ? (
      <div className={s.homeOuterClass}>
        <div
          className="flex flex-col items-center pointer-events-auto"
          style={s.homeInnerStyle}
        >
          <form onSubmit={handleFormSubmit} className={s.homeFormClass}>
            <button
              type="button"
              onClick={onDetectGps}
              disabled={isLoading}
              title="Detect my current district via GPS"
              aria-label="Detect"
              className={s.homeDetectClass}
            >
              <LocateFixed size={14} aria-hidden="true" />
              <span>Detect</span>
            </button>

            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search district, city or region (e.g., Puri, Khordha, Panjim)..."
              aria-label="Search district, city or region"
              disabled={isLoading}
              className={s.homeInputClass}
            />

            <button
              type="submit"
              disabled={isLoading}
              className={s.homeEnterClass}
            >
              <CornerDownLeft size={13} aria-hidden="true" />
              <span>Enter</span>
            </button>
          </form>

          <div className={s.homeChipsRowClass}>
            {POPULAR_DISTRICTS.map((city) => (
              <button
                key={city}
                type="button"
                disabled={isLoading}
                onClick={() => onQuickSelect(city)}
                className={s.homeChipClass}
              >
                {city}
              </button>
            ))}
          </div>

          <ErrorBanner message={errorMessage} className={s.homeErrorClass} />
        </div>
      </div>
    ) : (
      <div className={s.homeOuterClass}>
        <div
          className="flex flex-col items-center pointer-events-auto"
          style={s.homeInnerStyle}
        >
          <form
            onSubmit={handleFormSubmit}
            style={s.homeFormStyle}
            className={s.homeFormClass}
          >
            <button
              type="button"
              onClick={onDetectGps}
              disabled={isLoading}
              title="Detect my current district via GPS"
              aria-label="Detect"
              className={s.homeDetectClass}
            >
              <LocateFixed size={14} aria-hidden="true" />
              <span>Detect</span>
            </button>

            <div
              className="w-[1px] h-[22px] bg-[#27272A] mx-[12px] shrink-0"
              aria-hidden="true"
            />

            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search district, city or region (e.g., Puri, Khordha, Panjim)..."
              aria-label="Search district, city or region"
              disabled={isLoading}
              className={s.homeInputClass}
            />

            <button
              type="submit"
              disabled={isLoading}
              className={s.homeEnterClass}
            >
              <CornerDownLeft size={13} aria-hidden="true" />
              <span>Enter</span>
            </button>
          </form>

          <div className={s.homeChipsRowClass}>
            <span className="text-[12px] font-normal text-[#6E6E77] mr-[4px]">
              Popular
            </span>
            {POPULAR_DISTRICTS.map((city, idx) => (
              <Fragment key={city}>
                {idx > 0 && (
                  <span
                    aria-hidden="true"
                    className="text-[10px] text-[#3F3F46] select-none"
                  >
                    •
                  </span>
                )}
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => onQuickSelect(city)}
                  className={s.homeChipClass}
                >
                  {city}
                </button>
              </Fragment>
            ))}
          </div>

          {errorMessage && <p className={s.homeErrorClass}>{errorMessage}</p>}
        </div>
      </div>
    );
  }

  if (isMobileBar) {
    return theme === 'brutalist' ? (
      <>
        <div
          className="fixed z-40 flex flex-col items-stretch pointer-events-none"
          style={{
            top: `calc(${isShortLandscape ? 6 : 12}px + env(safe-area-inset-top, 0px))`,
            left: 'max(12px, env(safe-area-inset-left, 0px))',
            right: 'max(12px, env(safe-area-inset-right, 0px))',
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
            <div className="flex items-center gap-[10px] w-full">
              <button
                ref={backBtnRef}
                data-topbar-back="true"
                data-clickable="true"
                type="button"
                onClick={onResetToLanding}
                title="Back to landing view"
                aria-label="Back to landing view"
                className={s.mobileBackBtnClass}
              >
                <ArrowLeft size={18} aria-hidden="true" />
              </button>

              <form onSubmit={handleFormSubmit} className="flex-1 min-w-0">
                <input
                  ref={locationInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => onQueryChange(e.target.value)}
                  onBlur={(e) => {
                    e.currentTarget.scrollLeft = 0;
                  }}
                  placeholder="Search district..."
                  aria-label="Active district search"
                  disabled={isLoading}
                  data-clickable="true"
                  style={s.topbarLocationStyle}
                  className={s.mobileInputClass}
                />
              </form>

              <button
                type="button"
                onClick={onDetectGps}
                disabled={isLoading}
                data-clickable="true"
                title="Detect my current district via GPS"
                aria-label="Detect my current district via GPS"
                className={s.mobileGpsBtnClass}
              >
                <LocateFixed size={17} aria-hidden="true" />
              </button>
            </div>

            {/* Row 2: Date & Time | Category Dropdown */}
            <div className="flex items-center gap-[10px] w-full">
              <button
                ref={dateTimeTriggerRef}
                type="button"
                data-clickable="true"
                data-open={isPickerOpen ? 'true' : 'false'}
                aria-expanded={isPickerOpen}
                aria-haspopup="dialog"
                aria-label="Select prediction date and time"
                onClick={() => {
                  setIsCategoryOpen(false);
                  setIsPickerOpen((prev) => !prev);
                }}
                className={s.mobileDtBtnClass}
                style={s.mobileDtBtnStyle}
              >
                <Calendar
                  size={16}
                  strokeWidth={1.75}
                  color="var(--cream)"
                  className="shrink-0"
                  aria-hidden="true"
                />
                <span
                  className="inline-flex items-center min-w-0 overflow-hidden tabular-nums"
                  style={{ gap: '4px', whiteSpace: 'nowrap' }}
                >
                  <span style={s.mobileDatetimeTextStyle}>
                    {formatTopBarDate(selectedDate)}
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
                  size={15}
                  strokeWidth={2}
                  color="var(--cream)"
                  className="shrink-0"
                  aria-hidden="true"
                  style={{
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
                    data-open={isCategoryOpen ? 'true' : 'false'}
                    aria-haspopup="listbox"
                    aria-expanded={isCategoryOpen}
                    aria-controls={isCategoryMounted ? 'mobile-category-listbox' : undefined}
                    aria-label={`Category: ${activeChip}`}
                    onClick={() => {
                      setIsPickerOpen(false);
                      setIsCategoryOpen((prev) => !prev);
                    }}
                    className="nc-lift shrink-0"
                    style={{
                      position: 'relative',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '4px',
                      width: '116px',
                      height: '48px',
                      padding: '0 10px',
                      cursor: 'pointer',
                      color: 'var(--cream)',
                      ...s.mobileCategoryTextStyle,
                    }}
                  >
                    <span className="truncate">{activeChip}</span>
                    <ChevronDown
                      size={15}
                      strokeWidth={2}
                      color="var(--cream)"
                      className="shrink-0"
                      aria-hidden="true"
                      style={{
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
                      className="nc-lift nc-cat-menu"
                      style={{
                        position: 'absolute',
                        top: '100%',
                        right: 0,
                        width: '148px',
                        zIndex: 50,
                        '--lift-shadow': '4px',
                        pointerEvents: isCategoryOpen ? 'auto' : 'none',
                        clipPath: isCategoryRevealed
                          ? 'inset(0 -8px -8px 0)'
                          : 'inset(0 0 100% 0)',
                        transition: prefersReducedMotion()
                          ? 'none'
                          : 'clip-path 160ms ease-out',
                      }}
                    >
                      {CHIP_GROUPS.map((group, idx) => {
                        const isSelected = activeChip === group;
                        return (
                          <button
                            key={group}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              onSelectChip?.(group);
                              setIsCategoryOpen(false);
                            }}
                            className="nc-cat-menu-item w-full cursor-pointer"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'flex-start',
                              height: '42px',
                              padding: '0 12px',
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
              onClose={() => setIsPickerOpen(false)}
              onExited={() => setIsPickerMounted(false)}
            />
          )}
        </div>

        {errorMessage && (
          <div className={s.mobileErrorClass} style={s.mobileErrorStyle}>
            <ErrorBanner message={errorMessage} className="pointer-events-auto" />
          </div>
        )}
      </>
    ) : (
      <div
        className="fixed z-40 flex flex-col items-stretch pointer-events-none"
        style={{
          top: `calc(${isShortLandscape ? 6 : 12}px + env(safe-area-inset-top, 0px))`,
          left: 'max(12px, env(safe-area-inset-left, 0px))',
          right: 'max(12px, env(safe-area-inset-right, 0px))',
        }}
      >
        <div
          data-mobile-top-bar="true"
          style={s.mobileBarStyle}
          className={s.mobileBarClass}
        >
          {/* Row 1: Back | District | GPS */}
          <form
            onSubmit={handleFormSubmit}
            className="flex items-center h-[44px] px-[4px]"
          >
            <button
              type="button"
              onClick={onResetToLanding}
              title="Back to landing view"
              aria-label="Back to landing view"
              className={s.mobileBackBtnClass}
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </button>

            <div
              style={{
                width: '1px',
                height: '20px',
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                flexShrink: 0,
              }}
              aria-hidden="true"
            />

            <input
              ref={locationInputRef}
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              onBlur={(e) => {
                e.currentTarget.scrollLeft = 0;
              }}
              placeholder="Search district..."
              aria-label="Active district search"
              disabled={isLoading}
              style={s.mobileInputStyle}
              className={s.mobileInputClass}
            />

            <div
              style={{
                width: '1px',
                height: '20px',
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                flexShrink: 0,
              }}
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={onDetectGps}
              disabled={isLoading}
              title="Detect my current district via GPS"
              aria-label="Detect my current district via GPS"
              className={s.mobileGpsBtnClass}
            >
              <LocateFixed size={17} aria-hidden="true" />
            </button>
          </form>

          <div
            aria-hidden="true"
            style={{
              height: '1px',
              width: '100%',
              backgroundColor: 'rgba(255, 255, 255, 0.10)',
            }}
          />

          {/* Row 2: Date | Time */}
          <div className="flex items-center h-[44px]">
            <button
              ref={dateTriggerRef}
              type="button"
              data-open={isPickerOpen ? 'true' : 'false'}
              aria-expanded={isPickerOpen}
              aria-haspopup="dialog"
              aria-label="Select prediction date"
              onClick={() => setIsPickerOpen((prev) => !prev)}
              className={s.mobileDtBtnClass}
              style={s.mobileDtBtnStyle}
            >
              <Calendar
                size={16}
                strokeWidth={1.75}
                color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
                aria-hidden="true"
              />
              <span
                className="tabular-nums truncate"
                style={s.mobileDatetimeTextStyle}
              >
                {formatTopBarDate(selectedDate)}
              </span>
            </button>

            <div
              style={{
                width: '1px',
                height: '20px',
                backgroundColor: 'rgba(255, 255, 255, 0.12)',
                flexShrink: 0,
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
              onClick={() => setIsPickerOpen((prev) => !prev)}
              className={s.mobileDtBtnClass}
              style={s.mobileDtBtnStyle}
            >
              <Clock
                size={16}
                strokeWidth={1.75}
                color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
                aria-hidden="true"
              />
              <span className="tabular-nums" style={s.mobileDatetimeTextStyle}>
                {formatTopBarTime(selectedTime)}
              </span>
              <ChevronDown
                size={15}
                strokeWidth={2}
                color="#A1A1AA"
                aria-hidden="true"
                style={{
                  transform: isPickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: 'transform 150ms ease',
                }}
              />
            </button>
          </div>
        </div>

        {isPickerMounted && (
          <DateTimePicker
            isOpen={isPickerOpen}
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            holidays={holidays}
            districtName={districtName}
            triggerRefs={[dateTriggerRef, timeTriggerRef]}
            onApply={(nextDate, nextTime) => onDateTimeApply?.(nextDate, nextTime)}
            onClose={() => setIsPickerOpen(false)}
            onExited={() => setIsPickerMounted(false)}
          />
        )}

        {errorMessage && (
          <p style={s.mobileErrorStyle} className={s.mobileErrorClass}>
            {errorMessage}
          </p>
        )}
      </div>
    );
  }

  return theme === 'brutalist' ? (
    <>
      <div className="fixed top-[20px] left-[20px] max-w-[calc(100vw-40px)] z-40 flex flex-col items-start pointer-events-none">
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
            type="button"
            onClick={onResetToLanding}
            title="Back to landing view"
            aria-label="Back to landing view"
            className={s.desktopBackBtnClass}
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onDetectGps}
            disabled={isLoading}
            data-clickable="true"
            title="Detect my current district via GPS"
            aria-label="Detect my current district via GPS"
            className={s.desktopGpsBtnClass}
          >
            <LocateFixed size={15} aria-hidden="true" />
          </button>

          <form onSubmit={handleFormSubmit} className="min-w-0">
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search district..."
              aria-label="Active district search"
              disabled={isLoading}
              data-clickable="true"
              style={s.topbarLocationStyle}
              className={s.desktopInputClass}
            />
          </form>

          <button
            ref={dateTriggerRef}
            type="button"
            data-clickable="true"
            data-open={isPickerOpen ? 'true' : 'false'}
            aria-expanded={isPickerOpen}
            aria-haspopup="dialog"
            aria-label="Select prediction date"
            onClick={() => setIsPickerOpen((prev) => !prev)}
            className="nc-lift cmd-dt-trigger shrink-0"
            style={s.desktopDateBtnStyle}
          >
            <Calendar
              size={15}
              strokeWidth={1.75}
              color="var(--cream)"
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
            data-open={isPickerOpen ? 'true' : 'false'}
            aria-expanded={isPickerOpen}
            aria-haspopup="dialog"
            aria-label="Select prediction hour"
            onClick={() => setIsPickerOpen((prev) => !prev)}
            className="nc-lift cmd-dt-trigger shrink-0"
            style={s.desktopTimeBtnStyle}
          >
            <Clock
              size={15}
              strokeWidth={1.75}
              color="var(--cream)"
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
                transform: isPickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: 'transform 150ms ease',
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
              onClose={() => setIsPickerOpen(false)}
              onExited={() => setIsPickerMounted(false)}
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
    <div className="fixed top-[20px] left-[20px] max-w-[calc(100vw-40px)] z-40 flex flex-col items-start pointer-events-none">
      <div style={s.desktopBarStyle} className="pointer-events-auto max-w-full">
        <form
          onSubmit={handleFormSubmit}
          className="flex items-center gap-[10px] flex-1 min-w-0"
        >
          <button
            type="button"
            onClick={onResetToLanding}
            title="Back to landing view"
            aria-label="Back to landing view"
            className={s.desktopBackBtnClass}
          >
            <ArrowLeft size={16} aria-hidden="true" />
          </button>

          <div
            style={{
              width: '1px',
              height: '18px',
              backgroundColor: 'rgba(255, 255, 255, 0.12)',
              flexShrink: 0,
            }}
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={onDetectGps}
            disabled={isLoading}
            title="Detect my current district via GPS"
            aria-label="Detect my current district via GPS"
            className={s.desktopGpsBtnClass}
          >
            <LocateFixed size={15} aria-hidden="true" />
          </button>

          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search district..."
            aria-label="Active district search"
            disabled={isLoading}
            style={s.desktopInputStyle}
            className={s.desktopInputClass}
          />
        </form>

        <div
          style={{
            width: '1px',
            height: '18px',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            flexShrink: 0,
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
          onClick={() => setIsPickerOpen((prev) => !prev)}
          className="cmd-dt-trigger shrink-0"
          style={s.desktopDateBtnStyle}
        >
          <Calendar
            size={15}
            strokeWidth={1.75}
            color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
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
              left: '12px',
              right: '12px',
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
            height: '18px',
            backgroundColor: 'rgba(255, 255, 255, 0.12)',
            flexShrink: 0,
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
          onClick={() => setIsPickerOpen((prev) => !prev)}
          className="cmd-dt-trigger shrink-0"
          style={s.desktopTimeBtnStyle}
        >
          <Clock
            size={15}
            strokeWidth={1.75}
            color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
            aria-hidden="true"
          />
          <span className="tabular-nums" style={s.topbarDatetimeTextStyle}>
            {formatTopBarTime(selectedTime)}
          </span>
          <ChevronDown
            size={14}
            strokeWidth={2}
            color="#A1A1AA"
            aria-hidden="true"
            style={{
              transform: isPickerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 150ms ease',
            }}
          />
          <span
            aria-hidden="true"
            className="cmd-dt-rim"
            style={{
              position: 'absolute',
              bottom: '1px',
              left: '12px',
              right: '12px',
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
            onClose={() => setIsPickerOpen(false)}
            onExited={() => setIsPickerMounted(false)}
          />
        )}
      </div>

      {errorMessage && (
        <p style={s.desktopErrorStyle} className={s.desktopErrorClass}>
          {errorMessage}
        </p>
      )}
    </div>
  );
}
