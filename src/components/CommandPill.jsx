import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

const POPULAR_DISTRICTS = ['Puri', 'Khordha', 'Panjim', 'Margao'];

const TOPBAR_LOCATION_STYLE = {
  fontFamily: 'var(--font-button)',
  fontSize: '16px',
  fontWeight: 500,
  textTransform: 'uppercase',
  letterSpacing: '1.5px',
  lineHeight: 1.2,
  color: 'var(--cream)',
  height: '48px',
  padding: '0 16px',
};

const TOPBAR_DATETIME_TEXT_STYLE = {
  fontFamily: 'var(--font-mono)',
  fontSize: '13px',
  fontWeight: 500,
  textTransform: 'uppercase',
  lineHeight: 1.2,
  color: 'var(--cream)',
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
}) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isPickerMounted, setIsPickerMounted] = useState(false);
  const [viewportInfo, setViewportInfo] = useState(() =>
    typeof window === 'undefined'
      ? { width: 1280, height: 720 }
      : { width: window.innerWidth, height: window.innerHeight }
  );
  const dateTriggerRef = useRef(null);
  const timeTriggerRef = useRef(null);
  const topBarRef = useRef(null);
  const backBtnRef = useRef(null);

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
      return;
    }
    if (isPickerOpen) {
      setIsPickerMounted(true);
    } else if (!isMobileBar) {
      setIsPickerMounted(false);
    }
  }, [isDistrictView, isPickerOpen, isMobileBar]);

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

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!query.trim() || isLoading) return;
    setIsPickerOpen(false);
    onSubmitSearch(query.trim());
  };

  if (!isDistrictView) {
    return (
      <div className="fixed inset-0 z-20 flex flex-col items-center justify-center pointer-events-none">
        <div
          className="flex flex-col items-center pointer-events-auto"
          style={{ width: 'calc(100% - 40px)', maxWidth: '720px' }}
        >
          <form onSubmit={handleFormSubmit} className="nc-home-search-form">
            <button
              type="button"
              onClick={onDetectGps}
              disabled={isLoading}
              title="Detect my current district via GPS"
              aria-label="Detect"
              className="nc-box nc-font-button nc-press nc-home-detect flex items-center justify-center gap-[6px] leading-none cursor-pointer disabled:opacity-60"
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
              className="nc-box nc-home-input"
            />

            <button
              type="submit"
              disabled={isLoading}
              className="nc-font-button nc-press nc-home-enter flex items-center justify-center gap-[5px] leading-none cursor-pointer disabled:opacity-60"
            >
              <CornerDownLeft size={13} aria-hidden="true" />
              <span>Enter</span>
            </button>
          </form>

          <div className="mt-[28px] flex items-center justify-center gap-[12px] flex-wrap">
            {POPULAR_DISTRICTS.map((city) => (
              <button
                key={city}
                type="button"
                disabled={isLoading}
                onClick={() => onQuickSelect(city)}
                className="nc-popular-chip inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
              >
                {city}
              </button>
            ))}
          </div>

          <ErrorBanner message={errorMessage} className="mt-4" />
        </div>
      </div>
    );
  }

  if (isMobileBar) {
    return (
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
            style={{
              position: 'relative',
              fontFamily: 'var(--font-body)',
            }}
            className="pointer-events-auto w-full flex flex-col gap-[10px]"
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
                className="nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 cursor-pointer p-0"
              >
                <ArrowLeft size={18} aria-hidden="true" />
              </button>

              <form onSubmit={handleFormSubmit} className="flex-1 min-w-0">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => onQueryChange(e.target.value)}
                  placeholder="Search district..."
                  aria-label="Active district search"
                  disabled={isLoading}
                  data-clickable="true"
                  style={TOPBAR_LOCATION_STYLE}
                  className="nc-lift nc-topbar-input nc-font-button w-full min-w-0 truncate"
                />
              </form>

              <button
                type="button"
                onClick={onDetectGps}
                disabled={isLoading}
                data-clickable="true"
                title="Detect my current district via GPS"
                aria-label="Detect my current district via GPS"
                className="nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 disabled:opacity-50 cursor-pointer p-0"
              >
                <LocateFixed size={17} aria-hidden="true" />
              </button>
            </div>

            {/* Row 2: Date | Time */}
            <div className="flex items-center gap-[10px] w-full">
              <button
                ref={dateTriggerRef}
                type="button"
                data-clickable="true"
                data-open={isPickerOpen ? 'true' : 'false'}
                aria-expanded={isPickerOpen}
                aria-haspopup="dialog"
                aria-label="Select prediction date"
                onClick={() => setIsPickerOpen((prev) => !prev)}
                className="nc-lift cmd-dt-trigger flex-1 min-w-0"
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                  height: '48px',
                  minWidth: '48px',
                  padding: '0 16px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  fontFamily: 'var(--font-body)',
                }}
              >
                <Calendar
                  size={16}
                  strokeWidth={1.75}
                  color="var(--cream)"
                  aria-hidden="true"
                />
                <span
                  className="tabular-nums truncate"
                  style={TOPBAR_DATETIME_TEXT_STYLE}
                >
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
                className="nc-lift cmd-dt-trigger flex-1 min-w-0"
                style={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                  height: '48px',
                  minWidth: '48px',
                  padding: '0 16px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  fontFamily: 'var(--font-body)',
                }}
              >
                <Clock
                  size={16}
                  strokeWidth={1.75}
                  color="var(--cream)"
                  aria-hidden="true"
                />
                <span
                  className="tabular-nums"
                  style={TOPBAR_DATETIME_TEXT_STYLE}
                >
                  {formatTopBarTime(selectedTime)}
                </span>
                <ChevronDown
                  size={15}
                  strokeWidth={2}
                  color="var(--cream)"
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
        </div>

        {errorMessage && (
          <div
            className="fixed left-0 right-0 z-20 flex justify-center pointer-events-none"
            style={{ top: 'calc(var(--chips-bottom, 128px) + 12px)' }}
          >
            <ErrorBanner message={errorMessage} className="pointer-events-auto" />
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div className="fixed top-[20px] left-[20px] max-w-[calc(100vw-40px)] z-40 flex flex-col items-start pointer-events-none">
        <div
          ref={topBarRef}
          data-district-top-bar="true"
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            gap: '14px',
            fontFamily: 'var(--font-body)',
          }}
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
            className="nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 cursor-pointer p-0"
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
            className="nc-lift flex items-center justify-center w-[48px] h-[48px] text-[var(--cream)] shrink-0 disabled:opacity-50 cursor-pointer p-0"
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
              style={TOPBAR_LOCATION_STYLE}
              className="nc-lift nc-topbar-input nc-font-button w-[196px] min-w-[72px] truncate"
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
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              height: '48px',
              padding: '0 16px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              fontFamily: 'var(--font-body)',
            }}
          >
            <Calendar
              size={15}
              strokeWidth={1.75}
              color="var(--cream)"
              aria-hidden="true"
            />
            <span
              className="tabular-nums"
              style={TOPBAR_DATETIME_TEXT_STYLE}
            >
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
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              height: '48px',
              padding: '0 16px',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              fontFamily: 'var(--font-body)',
            }}
          >
            <Clock
              size={15}
              strokeWidth={1.75}
              color="var(--cream)"
              aria-hidden="true"
            />
            <span
              className="tabular-nums"
              style={TOPBAR_DATETIME_TEXT_STYLE}
            >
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
        <div
          className="fixed left-0 right-0 z-20 flex justify-start pointer-events-none"
          style={{
            top: 'calc(var(--chips-bottom, 128px) + 12px)',
            paddingLeft: 'var(--topbar-left, 20px)',
            paddingRight: '280px',
          }}
        >
          <ErrorBanner message={errorMessage} className="pointer-events-auto" />
        </div>
      )}
    </>
  );
}
