import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { getTodayDateString } from '../utils/crowdScoring';
import {
  FULL_MONTHS,
  MAX_VIEW_YEAR,
  MIN_VIEW_YEAR,
  buildCalendarCells,
  buildHolidaySeverityMap,
  clampViewYearMonth,
  formatTime12To24,
  parseTime24To12,
} from '../utils/dateTimeHelpers';
import { useTheme } from '../theme/ThemeContext.jsx';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const ROW_HEIGHT = 32;
const VISIBLE_SLOTS = [0, 1, 2, 3, 4];

const STYLES = {
  minimal: {
    drumSlotActiveWeight: '600',
    drumSlotInactiveWeight: '600',
    drumSlotActiveColor: '#FFFFFF',
    drumSlotInactiveColor: '#FFFFFF',
    calendarWrapWidth: null,
    calendarHeaderStyle: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: '0.75rem',
    },
    calendarMonthStyle: {
      fontWeight: 600,
      lineHeight: 1.2,
      letterSpacing: '-0.01em',
      color: 'var(--min-text)',
    },
    calendarMonthClass: '',
    calendarMonthMobileSize: '1rem',
    gridCols: 'repeat(7, 1fr)',
    weekdayBaseStyle: {
      fontWeight: 500,
      lineHeight: 1,
      letterSpacing: '0.01em',
      color: 'var(--min-text-3)',
    },
    weekdayMobileSize: '0.875rem',
    weekdayDesktopSize: '0.71875rem',
    dayColumnGapMobile: '0.125rem',
    dayBorderRadius: '1.375rem',
    dayFontFamily: null,
    dayBorder: '1px solid transparent',
    dayDisabledColor: null,
    dayCurrentColor: 'var(--min-text)',
    dayOutsideColor: 'var(--min-text-3)',
    daySelectedStyle: {
      background: '#F4F4F5',
      border: '1px solid #FFFFFF',
      color: 'var(--min-page)',
      fontWeight: 700,
      boxShadow:
        '0 0.125rem 0.625rem rgba(0, 0, 0, 0.45), 0 0 0 0.125rem rgba(255, 255, 255, 0.10)',
    },
    dayTodayBorder: '1px solid var(--min-border-strong)',
    selectedDotBg: 'var(--min-page)',
    holidaySelectedDotBg: null,
    drumStyle: {
      height: '6rem',
      borderRadius: '0.875rem',
      position: 'relative',
      overflow: 'hidden',
      outline: 'none',
      touchAction: 'none',
      cursor: 'ns-resize',
      background: 'var(--min-surface-2)',
      boxShadow:
        'inset 0 1px 0 rgba(255, 255, 255, 0.06), inset 0 1.125rem 1.25rem -0.5rem rgba(0, 0, 0, 0.65), inset 0 -1.125rem 1.25rem -0.5rem rgba(0, 0, 0, 0.65)',
    },
    drumSlotStyle: {
      color: '#FFFFFF',
      fontWeight: 600,
    },
    drumTopFadeBg: 'linear-gradient(180deg, rgba(11, 12, 15, 0.72) 0%, transparent 100%)',
    drumBottomFadeBg: 'linear-gradient(0deg, rgba(11, 12, 15, 0.72) 0%, transparent 100%)',
    periodBtnBaseClass: '',
    periodBtnStyle: {
      borderRadius: '0.5625rem',
      transition: 'background-color 140ms ease, border-color 140ms ease, color 140ms ease, box-shadow 140ms ease',
      fontWeight: 600,
      letterSpacing: '0.03em',
    },
    periodBtnDesktopHeight: '1.875rem',
    periodBtnMobileFontSize: '0.875rem',
    periodBtnDesktopFontSize: '0.71875rem',
    desktopPopoverClass: 'dtp-popover dtp-popover--desktop',
    desktopPopoverStyle: {
      '--i': 2,
      position: 'absolute',
      top: 'calc(100% + 0.625rem)',
      right: 0,
      zIndex: 50,
      width: 'min(28.75rem, calc(100vw - 1.5rem))',
      maxHeight: 'calc(100dvh - 5.625rem)',
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      padding: '1.25rem',
      borderRadius: '1rem',
      userSelect: 'none',
      fontFamily: 'var(--min-font-ui)',
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: 'var(--min-shadow-soft)',
    },
    desktopDividerBg: 'var(--min-border)',
    desktopClockColor: 'var(--min-text-3)',
    desktopSelectTimeClass: '',
    desktopSelectTimeStyle: {
      fontSize: '0.78125rem',
      fontWeight: 500,
      lineHeight: 1,
      color: 'var(--min-text-2)',
    },
    desktopPeriodGroupClass: '',
    desktopPeriodGroupStyle: {
      display: 'flex',
      flexDirection: 'column',
      gap: '0.5rem',
      marginTop: '0.75rem',
      width: '5.5rem',
    },
    desktopApplyClass: 'dtp-apply-btn',
    desktopApplyStyle: {
      marginTop: '1rem',
      width: '100%',
      height: '2.5rem',
      borderRadius: '1.25rem',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      transition: 'background-color 140ms ease, border-color 140ms ease, color 140ms ease, box-shadow 140ms ease',
      fontSize: '0.875rem',
      fontWeight: 500,
      letterSpacing: '0.01em',
      color: 'var(--min-text)',
    },
  },
  brutalist: {
    drumSlotActiveWeight: '700',
    drumSlotInactiveWeight: '500',
    drumSlotActiveColor: 'var(--cream)',
    drumSlotInactiveColor: 'var(--muted)',
    calendarWrapWidth: '100%',
    calendarHeaderStyle: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: '0.75rem',
      gap: '0.75rem',
    },
    calendarMonthStyle: {
      fontFamily: 'var(--font-display)',
      fontSize: '0.9375rem',
      fontWeight: 400,
      lineHeight: 1.2,
      color: 'var(--cream)',
    },
    calendarMonthClass: 'nc-font-display',
    calendarMonthMobileSize: '0.9375rem',
    gridCols: 'repeat(7, minmax(0, 1fr))',
    weekdayBaseStyle: {
      fontFamily: 'var(--font-mono)',
      fontSize: '0.6875rem',
      fontWeight: 500,
      textTransform: 'uppercase',
      lineHeight: 1,
      color: 'var(--muted)',
    },
    weekdayMobileSize: '0.6875rem',
    weekdayDesktopSize: '0.6875rem',
    dayColumnGapMobile: '1px',
    dayBorderRadius: 0,
    dayFontFamily: 'var(--font-body)',
    dayBorder: '0.125rem solid transparent',
    dayDisabledColor: 'var(--line)',
    dayCurrentColor: 'var(--cream)',
    dayOutsideColor: 'var(--muted)',
    daySelectedStyle: {
      background: 'var(--cream)',
      border: '0.125rem solid var(--cream)',
      color: 'var(--dark-text)',
      fontWeight: 600,
      boxShadow: 'none',
    },
    dayTodayBorder: '0.125rem solid var(--line)',
    selectedDotBg: 'var(--dark-text)',
    holidaySelectedDotBg: 'var(--dark-text)',
    drumStyle: {
      height: '6rem',
      borderRadius: 0,
      position: 'relative',
      overflow: 'hidden',
      touchAction: 'none',
      cursor: 'ns-resize',
      background: 'var(--surface)',
      boxShadow: 'none',
    },
    drumSlotStyle: {
      fontFamily: 'var(--font-mono)',
      color: 'var(--muted)',
      fontWeight: 500,
    },
    drumTopFadeBg: 'linear-gradient(180deg, var(--surface) 0%, transparent 100%)',
    drumBottomFadeBg: 'linear-gradient(0deg, var(--surface) 0%, transparent 100%)',
    periodBtnBaseClass: 'nc-font-button flex-1',
    periodBtnStyle: {
      borderRadius: 0,
      transition: 'background-color 80ms ease, color 80ms ease',
      fontSize: '0.875rem',
    },
    periodBtnDesktopHeight: '2rem',
    periodBtnMobileFontSize: '0.875rem',
    periodBtnDesktopFontSize: '0.875rem',
    desktopPopoverClass: 'nc-box dtp-popover dtp-popover--desktop',
    desktopPopoverStyle: {
      '--i': 2,
      position: 'absolute',
      top: 'calc(100% + 0.625rem)',
      right: 0,
      zIndex: 50,
      width: 'min(28.75rem, calc(100vw - 1.5rem))',
      maxHeight: 'calc(100dvh - 5.625rem)',
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      padding: '1.25rem',
      userSelect: 'none',
      fontFamily: 'var(--font-body)',
      boxShadow: '0.25rem 0.25rem 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
    },
    desktopDividerBg: 'var(--line)',
    desktopClockColor: 'var(--cream)',
    desktopSelectTimeClass: 'nc-font-button',
    desktopSelectTimeStyle: {
      fontSize: '0.78125rem',
      lineHeight: 1,
      color: 'var(--cream)',
    },
    desktopPeriodGroupClass: 'dtp-period-group',
    desktopPeriodGroupStyle: {
      marginTop: '0.75rem',
      width: '5.5rem',
    },
    desktopApplyClass: 'nc-font-button nc-press dtp-apply-btn',
    desktopApplyStyle: {
      marginTop: '1rem',
      width: '100%',
      height: '2.5rem',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: '0.875rem',
    },
  },
};

function indexToHour12(idx) {
  return ((idx % 12) + 12) % 12 + 1;
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

export default function DateTimePicker({
  isOpen = true,
  selectedDate,
  selectedTime,
  holidays,
  districtName,
  triggerRefs = [],
  onApply,
  onClose,
  onExited,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  const todayStr = useMemo(() => getTodayDateString(), []);

  const initialParts = useMemo(() => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(selectedDate || ''));
    const rawYear = match ? Number(match[1]) : 2026;
    const rawMonth = match ? Number(match[2]) - 1 : 11;
    const clampedView = clampViewYearMonth(rawYear, rawMonth);
    const { hour12, period } = parseTime24To12(selectedTime);
    return {
      date: match ? selectedDate : todayStr,
      viewYear: clampedView.year,
      viewMonth: clampedView.month,
      hour12,
      period,
    };
  }, [selectedDate, selectedTime, todayStr]);

  const [draftDate, setDraftDate] = useState(initialParts.date);
  const [viewYear, setViewYear] = useState(initialParts.viewYear);
  const [viewMonth, setViewMonth] = useState(initialParts.viewMonth);
  const [settledHour, setSettledHour] = useState(initialParts.hour12);
  const [draftPeriod, setDraftPeriod] = useState(initialParts.period);
  const [isMobileSheet, setIsMobileSheet] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const [isRevealed, setIsRevealed] = useState(
    () => (prefersReducedMotion() ? isOpen : false)
  );
  const [isDrumPointerFocused, setIsDrumPointerFocused] = useState(false);

  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const onResize = () => {
      setIsMobileSheet(window.innerWidth < 1024);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setIsRevealed(isOpen);
      if (!isOpen) onExitedRef.current?.();
      return undefined;
    }

    if (isOpen) {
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
    const timer = setTimeout(() => {
      onExitedRef.current?.();
    }, isMobileSheet ? 235 : 165);
    return () => clearTimeout(timer);
  }, [isOpen, isMobileSheet]);

  useEffect(() => {
    if (theme !== 'minimal' || !isMobileSheet) {
      wasOpenRef.current = isOpen;
      return;
    }
    if (isOpen && !wasOpenRef.current) {
      popoverRef.current?.focus?.({ preventScroll: true });
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, isMobileSheet, theme]);

  const popoverRef = useRef(null);
  const hourDrumRef = useRef(null);
  const slotRefs = useRef([]);
  const triggerRefsRef = useRef(triggerRefs);
  triggerRefsRef.current = triggerRefs;

  const initialIndex = initialParts.hour12 - 1;
  const posRef = useRef(initialIndex);
  const targetRef = useRef(initialIndex);
  const rafIdRef = useRef(null);
  const lastFrameTimeRef = useRef(0);
  const wheelSnapTimerRef = useRef(null);
  const isDraggingRef = useRef(false);

  const renderDrum = useCallback((pos) => {
    const centerIdx = Math.round(pos);
    for (let slot = 0; slot < 5; slot++) {
      const i = centerIdx - 2 + slot;
      const el = slotRefs.current[slot];
      if (!el) continue;

      const offsetRows = i - pos;
      const dist = Math.abs(offsetRows);
      const val = indexToHour12(i);
      const label = String(val).padStart(2, '0');

      const t = Math.min(1, dist);
      const fontSize = 28 - 8 * t;
      const opacity =
        dist <= 1
          ? 1 - 0.55 * dist
          : Math.max(0, 0.45 * (1 - (dist - 1)));

      el.textContent = label;
      el.style.transform = `translate3d(0, ${(offsetRows * 2).toFixed(4)}rem, 0)`;
      el.style.fontSize = `${(fontSize / 16).toFixed(4)}rem`;
      el.style.fontWeight = i === centerIdx ? s.drumSlotActiveWeight : s.drumSlotInactiveWeight;
      el.style.opacity = `${opacity.toFixed(3)}`;
      el.style.color = i === centerIdx ? s.drumSlotActiveColor : s.drumSlotInactiveColor;
    }
  }, [s]);

  const commitSettled = useCallback((targetIdx) => {
    const nextHour = indexToHour12(Math.round(targetIdx));
    setSettledHour(nextHour);
  }, []);

  const ensureAnimating = useCallback(() => {
    if (prefersReducedMotion()) {
      if (rafIdRef.current) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      posRef.current = targetRef.current;
      renderDrum(posRef.current);
      commitSettled(targetRef.current);
      return;
    }

    if (rafIdRef.current) return;

    lastFrameTimeRef.current = performance.now();
    const tick = (now) => {
      const dt = Math.min(64, Math.max(1, now - lastFrameTimeRef.current));
      lastFrameTimeRef.current = now;
      const diff = targetRef.current - posRef.current;

      if (Math.abs(diff) < 0.001) {
        posRef.current = targetRef.current;
        renderDrum(posRef.current);
        rafIdRef.current = null;
        commitSettled(targetRef.current);
        return;
      }

      posRef.current += diff * (1 - 0.82 ** (dt / 16.67));
      renderDrum(posRef.current);
      rafIdRef.current = window.requestAnimationFrame(tick);
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [commitSettled, renderDrum]);

  // Initial drum render + cleanup on unmount
  useEffect(() => {
    renderDrum(posRef.current);
    return () => {
      if (rafIdRef.current) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (wheelSnapTimerRef.current) {
        clearTimeout(wheelSnapTimerRef.current);
        wheelSnapTimerRef.current = null;
      }
    };
  }, [renderDrum]);

  const commitAndClose = useCallback(() => {
    const finalHour12 = indexToHour12(Math.round(targetRef.current));
    const nextTime24 = formatTime12To24(finalHour12, draftPeriod);
    onApply(draftDate, nextTime24);
    onClose({ restoreFocus: true });
  }, [draftDate, draftPeriod, onApply, onClose]);

  // Outside click and capture-phase Escape dismissal
  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDownOutside = (e) => {
      if (popoverRef.current?.contains(e.target)) return;
      const refs = triggerRefsRef.current;
      if (Array.isArray(refs) && refs.some((ref) => ref?.current?.contains(e.target))) {
        return;
      }
      onClose({ restoreFocus: false });
    };

    const handleEscapeCapture = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose({ restoreFocus: true });
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleEscapeCapture, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleEscapeCapture, { capture: true });
    };
  }, [isOpen, onClose]);

  // Non-passive wheel listener on hour drum so map never zooms underneath
  useEffect(() => {
    const drumEl = hourDrumRef.current;
    if (!drumEl) return;

    const handleWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (isDraggingRef.current) return;

      let dy = e.deltaY;
      if (e.deltaMode === 1) {
        dy *= 32;
      }
      const clamped = Math.max(-32, Math.min(32, dy));
      if (clamped === 0) return;

      targetRef.current += clamped / 32;

      if (wheelSnapTimerRef.current) {
        clearTimeout(wheelSnapTimerRef.current);
      }
      wheelSnapTimerRef.current = setTimeout(() => {
        wheelSnapTimerRef.current = null;
        targetRef.current = Math.round(targetRef.current);
        ensureAnimating();
      }, 120);

      ensureAnimating();
    };

    const handleTouchLock = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };

    drumEl.addEventListener('wheel', handleWheel, { passive: false });
    drumEl.addEventListener('touchstart', handleTouchLock, { passive: false });
    drumEl.addEventListener('touchmove', handleTouchLock, { passive: false });
    return () => {
      drumEl.removeEventListener('wheel', handleWheel);
      drumEl.removeEventListener('touchstart', handleTouchLock);
      drumEl.removeEventListener('touchmove', handleTouchLock);
    };
  }, [ensureAnimating]);

  const handleDrumPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const drumEl = hourDrumRef.current;
    if (!drumEl) return;

    e.preventDefault();
    setIsDrumPointerFocused(true);
    drumEl.focus({ preventScroll: true });

    if (rafIdRef.current) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (wheelSnapTimerRef.current) {
      clearTimeout(wheelSnapTimerRef.current);
      wheelSnapTimerRef.current = null;
    }

    try {
      drumEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    const startY = e.clientY;
    const startPos = posRef.current;
    let hasDragged = false;
    const samples = [{ t: performance.now(), y: e.clientY }];

    const handleMove = (moveEvent) => {
      const dy = moveEvent.clientY - startY;
      const now = performance.now();
      samples.push({ t: now, y: moveEvent.clientY });
      while (samples.length > 2 && now - samples[0].t > 80) {
        samples.shift();
      }

      if (!hasDragged && Math.abs(dy) >= 4) {
        hasDragged = true;
        isDraggingRef.current = true;
      }

      if (hasDragged) {
        const nextPos = startPos - dy / ROW_HEIGHT;
        posRef.current = nextPos;
        targetRef.current = nextPos;
        renderDrum(nextPos);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleCancel);
      isDraggingRef.current = false;
      try {
        if (drumEl.hasPointerCapture?.(e.pointerId)) {
          drumEl.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    };

    const handleUp = (upEvent) => {
      cleanup();

      if (!hasDragged) {
        const rect = drumEl.getBoundingClientRect();
        const offsetFromCenter = upEvent.clientY - (rect.top + rect.height / 2);
        const baseIdx = Math.round(targetRef.current);
        if (offsetFromCenter < -(ROW_HEIGHT / 2)) {
          targetRef.current = baseIdx - 1;
        } else if (offsetFromCenter > ROW_HEIGHT / 2) {
          targetRef.current = baseIdx + 1;
        } else {
          targetRef.current = baseIdx;
        }
        ensureAnimating();
        return;
      }

      const now = performance.now();
      const recent = samples.filter((s) => now - s.t <= 80);
      let momentumRows = 0;
      if (recent.length >= 2) {
        const oldest = recent[0];
        const newest = recent[recent.length - 1];
        const dt = newest.t - oldest.t;
        if (dt >= 8) {
          const rowsPerMs = -(newest.y - oldest.y) / ROW_HEIGHT / dt;
          momentumRows = Math.max(-4, Math.min(4, rowsPerMs * 160));
        }
      }

      targetRef.current = Math.round(posRef.current + momentumRows);
      ensureAnimating();
    };

    const handleCancel = () => {
      cleanup();
      targetRef.current = Math.round(posRef.current);
      ensureAnimating();
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleCancel);
  };

  const handleDrumKeyDown = (e) => {
    setIsDrumPointerFocused(false);
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      targetRef.current = Math.round(targetRef.current) - 1;
      ensureAnimating();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      targetRef.current = Math.round(targetRef.current) + 1;
      ensureAnimating();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      commitAndClose();
    }
  };

  const handlePopoverKeyDown = (e) => {
    if (e.key === 'Enter' && e.target?.tagName !== 'BUTTON') {
      e.preventDefault();
      commitAndClose();
    }
  };

  const isPrevMonthDisabled =
    viewYear < MIN_VIEW_YEAR || (viewYear === MIN_VIEW_YEAR && viewMonth <= 0);
  const isNextMonthDisabled =
    viewYear > MAX_VIEW_YEAR || (viewYear === MAX_VIEW_YEAR && viewMonth >= 11);

  const handlePrevMonth = () => {
    if (isPrevMonthDisabled) return;
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (isNextMonthDisabled) return;
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(
    () => buildCalendarCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const holidayMap = useMemo(
    () => buildHolidaySeverityMap(holidays, districtName),
    [holidays, districtName]
  );

  const dayBtnSize = isMobileSheet ? 44 : 34;
  const navBtnSize = isMobileSheet ? 44 : 30;
  const dayBtnSizeUnit = isMobileSheet ? '2.75rem' : '2.125rem';

  const calendarSection = (
    <div
      style={{
        width: s.calendarWrapWidth ?? (isMobileSheet ? '100%' : '16.5rem'),
        maxWidth: isMobileSheet ? '20.5rem' : '16.5rem',
        margin: isMobileSheet ? '0 auto' : undefined,
      }}
    >
      {theme === 'brutalist' ? (
        <div style={s.calendarHeaderStyle}>
          <span className={s.calendarMonthClass} style={s.calendarMonthStyle}>
            {FULL_MONTHS[viewMonth]} {viewYear}
          </span>

          <div className="dtp-nav-group shrink-0">
            <button
              type="button"
              onClick={(e) => {
                if (e.detail > 0) e.currentTarget.blur();
                handlePrevMonth();
              }}
              disabled={isPrevMonthDisabled}
              aria-label="Previous month"
              className="dtp-nav-btn"
              style={{
                cursor: isPrevMonthDisabled ? 'not-allowed' : 'pointer',
              }}
            >
              <ChevronLeft size={16} strokeWidth={2.5} style={{ width: '1rem', height: '1rem' }} aria-hidden="true" />
            </button>

            <span
              aria-hidden="true"
              style={{
                width: '0.125rem',
                background: 'var(--cream)',
                alignSelf: 'stretch',
                flexShrink: 0,
              }}
            />

            <button
              type="button"
              onClick={(e) => {
                if (e.detail > 0) e.currentTarget.blur();
                handleNextMonth();
              }}
              disabled={isNextMonthDisabled}
              aria-label="Next month"
              className="dtp-nav-btn"
              style={{
                cursor: isNextMonthDisabled ? 'not-allowed' : 'pointer',
              }}
            >
              <ChevronRight size={16} strokeWidth={2.5} style={{ width: '1rem', height: '1rem' }} aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : (
        <div style={s.calendarHeaderStyle}>
          <button
            type="button"
            onClick={(e) => {
              if (e.detail > 0) e.currentTarget.blur();
              handlePrevMonth();
            }}
            disabled={isPrevMonthDisabled}
            aria-label="Previous month"
            className="dtp-nav-btn"
            style={{
              width: isMobileSheet ? '2.75rem' : '1.875rem',
              height: isMobileSheet ? '2.75rem' : '1.875rem',
              borderRadius: isMobileSheet ? '1.375rem' : '0.9375rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isPrevMonthDisabled ? 'not-allowed' : 'pointer',
            }}
          >
            <ChevronLeft
              size={isMobileSheet ? 18 : 15}
              style={{ width: isMobileSheet ? '1.125rem' : '0.9375rem', height: isMobileSheet ? '1.125rem' : '0.9375rem' }}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </button>

          <span
            style={{
              fontSize: isMobileSheet ? s.calendarMonthMobileSize : '0.9375rem',
              ...s.calendarMonthStyle,
            }}
          >
            {FULL_MONTHS[viewMonth]} {viewYear}
          </span>

          <button
            type="button"
            onClick={(e) => {
              if (e.detail > 0) e.currentTarget.blur();
              handleNextMonth();
            }}
            disabled={isNextMonthDisabled}
            aria-label="Next month"
            className="dtp-nav-btn"
            style={{
              width: isMobileSheet ? '2.75rem' : '1.875rem',
              height: isMobileSheet ? '2.75rem' : '1.875rem',
              borderRadius: isMobileSheet ? '1.375rem' : '0.9375rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isNextMonthDisabled ? 'not-allowed' : 'pointer',
            }}
          >
            <ChevronRight
              size={isMobileSheet ? 18 : 15}
              style={{ width: isMobileSheet ? '1.125rem' : '0.9375rem', height: isMobileSheet ? '1.125rem' : '0.9375rem' }}
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </button>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: s.gridCols,
          textAlign: 'center',
          marginBottom: '0.5rem',
        }}
      >
        {WEEKDAYS.map((dayLabel) => (
          <span
            key={dayLabel}
            style={{
              ...s.weekdayBaseStyle,
              fontSize: isMobileSheet ? s.weekdayMobileSize : s.weekdayDesktopSize,
            }}
          >
            {dayLabel}
          </span>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: s.gridCols,
          rowGap: '0.25rem',
          columnGap: isMobileSheet ? s.dayColumnGapMobile : '0.125rem',
        }}
      >
        {calendarCells.map((cell) => {
          const isSelected = cell.dateStr === draftDate;
          const isToday = cell.dateStr === todayStr;
          const holidayBoost =
            !isSelected && cell.isCurrentMonth && !cell.isDisabled
              ? holidayMap.get(cell.dateStr)
              : undefined;

          let dayStyle = {
            width: theme === 'brutalist' && isMobileSheet ? '100%' : dayBtnSizeUnit,
            ...(theme === 'brutalist' ? { maxWidth: dayBtnSizeUnit } : {}),
            height: dayBtnSizeUnit,
            borderRadius: s.dayBorderRadius,
            margin: '0 auto',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            ...(s.dayFontFamily ? { fontFamily: s.dayFontFamily } : {}),
            fontVariantNumeric: 'tabular-nums',
            fontSize: isMobileSheet ? '0.875rem' : '0.8125rem',
            lineHeight: 1,
            cursor: cell.isDisabled ? 'not-allowed' : 'pointer',
            padding: 0,
            background: 'transparent',
            border: s.dayBorder,
            color:
              s.dayDisabledColor && cell.isDisabled
                ? s.dayDisabledColor
                : cell.isCurrentMonth
                ? s.dayCurrentColor
                : s.dayOutsideColor,
            fontWeight: cell.isCurrentMonth ? 500 : 400,
          };

          if (isSelected) {
            dayStyle = {
              ...dayStyle,
              ...s.daySelectedStyle,
            };
          } else if (isToday) {
            dayStyle = {
              ...dayStyle,
              border: s.dayTodayBorder,
            };
          }

          const stateClass = isSelected
            ? ''
            : cell.isCurrentMonth
            ? 'dtp-day-btn--current'
            : 'dtp-day-btn--outside';

          return (
            <button
              key={cell.dateStr}
              type="button"
              disabled={cell.isDisabled}
              aria-label={cell.dateStr}
              aria-pressed={isSelected}
              onClick={(e) => {
                if (e.detail > 0) e.currentTarget.blur();
                if (cell.isDisabled) return;
                setDraftDate(cell.dateStr);
                if (!cell.isCurrentMonth) {
                  const clamped = clampViewYearMonth(cell.year, cell.month);
                  setViewYear(clamped.year);
                  setViewMonth(clamped.month);
                }
              }}
              className={`dtp-day-btn ${stateClass}`}
              style={dayStyle}
            >
              <span>{cell.day}</span>

              {isSelected && (
                <span
                  aria-hidden="true"
                  style={{
                    width: '0.1875rem',
                    height: '0.1875rem',
                    background: s.selectedDotBg,
                    position: 'absolute',
                    bottom: isMobileSheet ? '0.3125rem' : '0.21875rem',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    borderRadius: '9999px',
                    pointerEvents: 'none',
                  }}
                />
              )}

              {holidayBoost !== undefined && (
                <span
                  aria-hidden="true"
                  style={{
                    width: '0.1875rem',
                    height: '0.1875rem',
                    background:
                      s.holidaySelectedDotBg && isSelected
                        ? s.holidaySelectedDotBg
                        : holidayBoost >= 40
                        ? '#E4E4E7'
                        : '#71717A',
                    position: 'absolute',
                    bottom: isMobileSheet ? '0.25rem' : '0.15625rem',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    borderRadius: '9999px',
                    pointerEvents: 'none',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  const drumElement = (
    <div
      ref={hourDrumRef}
      tabIndex={0}
      role="spinbutton"
      aria-label="Hour"
      aria-valuemin={1}
      aria-valuemax={12}
      aria-valuenow={settledHour}
      data-pointer-focus={isDrumPointerFocused ? 'true' : undefined}
      onPointerDown={handleDrumPointerDown}
      onKeyDown={handleDrumKeyDown}
      onBlur={() => setIsDrumPointerFocused(false)}
      className="dtp-drum"
      style={{
        width: isMobileSheet ? '6.5rem' : '5.5rem',
        ...s.drumStyle,
      }}
    >
      {VISIBLE_SLOTS.map((slotIdx) => (
        <div
          key={slotIdx}
          ref={(el) => {
            slotRefs.current[slotIdx] = el;
          }}
          style={{
            position: 'absolute',
            top: '50%',
            left: 0,
            right: 0,
            height: '2rem',
            marginTop: '-1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            ...s.drumSlotStyle,
            lineHeight: 1,
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums',
            pointerEvents: 'none',
            willChange: 'transform, opacity, font-size',
          }}
        />
      ))}

      {theme === 'brutalist' && (
        <>
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 'calc(50% - 1.125rem)',
              left: 0,
              right: 0,
              height: '0.125rem',
              background: 'var(--cream)',
              pointerEvents: 'none',
              zIndex: 3,
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 'calc(50% + 1rem)',
              left: 0,
              right: 0,
              height: '0.125rem',
              background: 'var(--cream)',
              pointerEvents: 'none',
              zIndex: 3,
            }}
          />
        </>
      )}

      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '1.25rem',
          background: s.drumTopFadeBg,
          pointerEvents: 'none',
          zIndex: 2,
        }}
      />
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: '1.25rem',
          background: s.drumBottomFadeBg,
          pointerEvents: 'none',
          zIndex: 2,
        }}
      />
    </div>
  );

  const periodButtons = ['AM', 'PM'].map((period) => {
    const isActive = draftPeriod === period;
    return (
      <button
        key={period}
        type="button"
        aria-pressed={isActive}
        onClick={(e) => {
          if (e.detail > 0) e.currentTarget.blur();
          setDraftPeriod(period);
        }}
        className={`${s.periodBtnBaseClass ? `${s.periodBtnBaseClass} ` : ''}${isActive ? 'dtp-period-btn--active' : 'dtp-period-btn--inactive'}`}
        style={{
          width: '100%',
          height: isMobileSheet ? '2.75rem' : s.periodBtnDesktopHeight,
          cursor: 'pointer',
          ...s.periodBtnStyle,
          fontSize: isMobileSheet ? s.periodBtnMobileFontSize : s.periodBtnDesktopFontSize,
        }}
      >
        {period}
      </button>
    );
  });

  if (isMobileSheet) {
    return theme === 'brutalist' ? (
      <>
        <div
          aria-hidden="true"
          data-picker-backdrop="true"
          onPointerDown={(e) => {
            if (!isOpen) return;
            e.stopPropagation();
            onClose({ restoreFocus: false });
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-40 bg-black/45"
          style={{
            opacity: isRevealed ? 1 : 0,
            pointerEvents: isOpen ? 'auto' : 'none',
            transition: prefersReducedMotion() ? 'none' : 'opacity 220ms ease-out',
          }}
        />
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Date and time picker"
          aria-hidden={!isOpen}
          inert={!isOpen}
          data-picker-state={isRevealed ? 'open' : 'closed'}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onKeyDown={handlePopoverKeyDown}
          className="nc-lift dtp-popover"
          style={{
            position: 'fixed',
            left: '0.75rem',
            right: '0.75rem',
            top: 'calc(var(--topbar-bottom, 7.375rem) + 0.625rem)',
            zIndex: 50,
            maxHeight: 'calc(100dvh - var(--topbar-bottom, 7.375rem) - 1.375rem)',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            padding: '1rem 0.75rem',
            userSelect: 'none',
            fontFamily: 'var(--font-body)',
            '--lift-shadow': '0.25rem',
            pointerEvents: isOpen ? 'auto' : 'none',
            clipPath: isRevealed ? 'inset(0 -0.5rem -0.5rem 0)' : 'inset(0 0 100% 0)',
            transition: prefersReducedMotion() ? 'none' : 'clip-path 220ms ease-out',
          }}
        >
          {calendarSection}

          <div
            aria-hidden="true"
            style={{
              height: '1px',
              width: '100%',
              margin: '0.875rem 0',
              background: 'var(--line)',
            }}
          />

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-[0.375rem] mb-[0.625rem]">
              <Clock size={14} strokeWidth={1.8} color="var(--cream)" style={{ width: '0.875rem', height: '0.875rem' }} aria-hidden="true" />
              <span
                className="nc-font-button"
                style={{
                  fontSize: '0.875rem',
                  lineHeight: 1,
                  color: 'var(--cream)',
                }}
              >
                Select time
              </span>
            </div>

            <div className="flex items-center justify-center gap-[0.75rem]">
              {drumElement}
              <div className="dtp-period-group w-[4.75rem]">{periodButtons}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              if (e.detail > 0) e.currentTarget.blur();
              commitAndClose();
            }}
            className="nc-font-button nc-press dtp-apply-btn"
            style={{
              marginTop: '1rem',
              width: '100%',
              height: '2.875rem',
              minHeight: '2.75rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.9375rem',
            }}
          >
            Apply
          </button>
        </div>
      </>
    ) : (
      <>
        <div
          aria-hidden="true"
          data-picker-backdrop="true"
          onPointerDown={(e) => {
            if (!isOpen) return;
            e.stopPropagation();
            onClose({ restoreFocus: false });
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-40 bg-black/45"
          style={{
            opacity: isRevealed ? 1 : 0,
            pointerEvents: isOpen ? 'auto' : 'none',
            transition: prefersReducedMotion() ? 'none' : 'opacity 220ms ease-out',
          }}
        />
        <div
          ref={popoverRef}
          tabIndex={-1}
          role="dialog"
          aria-label="Date and time picker"
          aria-hidden={!isOpen}
          inert={!isOpen}
          data-picker-state={isRevealed ? 'open' : 'closed'}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onKeyDown={handlePopoverKeyDown}
          className="dtp-popover"
          style={{
            position: 'fixed',
            left: '0.75rem',
            right: '0.75rem',
            top: 'calc(var(--topbar-bottom, 7.375rem) + 0.625rem)',
            zIndex: 50,
            maxHeight: 'calc(100dvh - var(--topbar-bottom, 7.375rem) - 0.625rem - env(safe-area-inset-bottom, 0px) - 0.75rem)',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            padding: '1rem 0.75rem',
            borderRadius: '1rem',
            outline: 'none',
            userSelect: 'none',
            fontFamily: 'var(--min-font-ui)',
            background: '#121317',
            border: '1px solid rgba(255, 255, 255, 0.09)',
            boxShadow: '0 1.5rem 3.75rem rgba(0, 0, 0, 0.5)',
            transformOrigin: 'top',
            pointerEvents: isOpen ? 'auto' : 'none',
            clipPath: isRevealed
              ? 'inset(0 -3.75rem -3.75rem -3.75rem round 1rem)'
              : 'inset(0 0 100% 0 round 1rem)',
            transition: prefersReducedMotion() ? 'none' : 'clip-path 220ms ease-out',
          }}
        >
          {calendarSection}

          <div
            aria-hidden="true"
            style={{
              height: '1px',
              width: '100%',
              margin: '0.875rem 0',
              background: 'var(--min-border)',
            }}
          />

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-[0.375rem] mb-[0.625rem]">
              <Clock size={14} strokeWidth={1.8} style={{ width: '0.875rem', height: '0.875rem' }} color="var(--min-text-3)" aria-hidden="true" />
              <span
                style={{
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  lineHeight: 1,
                  color: 'var(--min-text-2)',
                }}
              >
                Select time
              </span>
            </div>

            <div className="flex items-center justify-center gap-[0.75rem]">
              {drumElement}
              <div className="flex flex-col gap-[0.5rem] w-[4.5rem]">{periodButtons}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              if (e.detail > 0) e.currentTarget.blur();
              commitAndClose();
            }}
            className="dtp-apply-btn"
            style={{
              marginTop: '1rem',
              width: '100%',
              height: '2.875rem',
              minHeight: '2.75rem',
              borderRadius: '1.4375rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background-color 140ms ease, border-color 140ms ease, color 140ms ease, box-shadow 140ms ease',
              fontSize: '0.9375rem',
              fontWeight: 600,
              letterSpacing: '0.01em',
              color: '#FFFFFF',
            }}
          >
            Apply
          </button>
        </div>
      </>
    );
  }

  const reducedMotion = prefersReducedMotion();
  const desktopTransition = reducedMotion
    ? 'none'
    : isRevealed
    ? 'opacity 200ms cubic-bezier(0.16, 1, 0.3, 1), transform 220ms cubic-bezier(0.16, 1, 0.3, 1)'
    : 'opacity 150ms ease-in, transform 155ms ease-in';
  const desktopTransform = isRevealed
    ? 'translateY(0) scale(1)'
    : isOpen
    ? 'translateY(-0.5rem) scale(0.985)'
    : 'translateY(-0.375rem) scale(0.988)';

  return (
    <div
      ref={popoverRef}
      role="dialog"
      data-surface=""
      aria-label="Date and time picker"
      aria-hidden={!isOpen}
      inert={!isOpen}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={handlePopoverKeyDown}
      className={s.desktopPopoverClass}
      style={{
        ...s.desktopPopoverStyle,
        transformOrigin: 'top right',
        opacity: isRevealed ? 1 : 0,
        transform: desktopTransform,
        pointerEvents: isRevealed ? 'auto' : 'none',
        transition: desktopTransition,
      }}
    >
      {/* Two-Column Body: 264px Calendar | 1px Divider | Time Column */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '16.5rem 1px 1fr',
          columnGap: '1.25rem',
          alignItems: 'stretch',
        }}
      >
        {calendarSection}

        {/* 1px Vertical Divider */}
        <div
          aria-hidden="true"
          style={{
            width: '1px',
            background: s.desktopDividerBg,
          }}
        />

        {/* Right Column: "Select time", Hour Drum, Stacked AM / PM */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.375rem',
              marginBottom: '0.75rem',
            }}
          >
            <Clock
              size={13}
              strokeWidth={1.8}
              color={s.desktopClockColor}
              style={{ width: '0.8125rem', height: '0.8125rem' }}
              aria-hidden="true"
            />
            <span className={s.desktopSelectTimeClass} style={s.desktopSelectTimeStyle}>
              Select time
            </span>
          </div>

          {drumElement}

          <div className={s.desktopPeriodGroupClass} style={s.desktopPeriodGroupStyle}>
            {periodButtons}
          </div>
        </div>
      </div>

      {/* Full-Width Apply Button Spanning Both Columns */}
      <button
        type="button"
        onClick={(e) => {
          if (e.detail > 0) e.currentTarget.blur();
          commitAndClose();
        }}
        className={s.desktopApplyClass}
        style={s.desktopApplyStyle}
      >
        Apply
      </button>
    </div>
  );
}
