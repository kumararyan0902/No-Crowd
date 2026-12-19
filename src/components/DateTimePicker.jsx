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
      marginBottom: '12px',
    },
    calendarMonthStyle: {
      fontWeight: 600,
      lineHeight: 1.2,
      letterSpacing: '-0.01em',
      color: '#F4F4F5',
    },
    calendarMonthClass: '',
    calendarMonthMobileSize: '16px',
    gridCols: 'repeat(7, 1fr)',
    weekdayBaseStyle: {
      fontWeight: 500,
      lineHeight: 1,
      letterSpacing: '0.01em',
      color: '#8A8A93',
    },
    weekdayMobileSize: '14px',
    weekdayDesktopSize: '11.5px',
    dayColumnGapMobile: '2px',
    dayBorderRadius: '9999px',
    dayFontFamily: null,
    dayBorder: '1px solid transparent',
    dayDisabledColor: null,
    dayCurrentColor: '#E4E4E7',
    dayOutsideColor: '#52525B',
    daySelectedStyle: {
      background: '#F4F4F5',
      border: '1px solid #FFFFFF',
      color: '#0E0E10',
      fontWeight: 700,
      boxShadow:
        '0 2px 10px rgba(0, 0, 0, 0.45), 0 0 0 2px rgba(255, 255, 255, 0.10)',
    },
    dayTodayBorder: '1px solid rgba(255, 255, 255, 0.28)',
    selectedDotBg: '#18181B',
    holidaySelectedDotBg: null,
    drumStyle: {
      height: '96px',
      borderRadius: '14px',
      position: 'relative',
      overflow: 'hidden',
      outline: 'none',
      touchAction: 'none',
      cursor: 'ns-resize',
      background:
        'linear-gradient(180deg, rgba(10, 10, 12, 0.92) 0%, rgba(30, 30, 34, 0.85) 50%, rgba(10, 10, 12, 0.92) 100%)',
      boxShadow:
        'inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(255, 255, 255, 0.05), inset 0 18px 20px -8px rgba(0, 0, 0, 0.78), inset 0 -18px 20px -8px rgba(0, 0, 0, 0.78)',
    },
    drumSlotStyle: {
      color: '#FFFFFF',
      fontWeight: 600,
    },
    drumTopFadeBg: 'linear-gradient(180deg, rgba(12, 12, 14, 0.65) 0%, transparent 100%)',
    drumBottomFadeBg: 'linear-gradient(0deg, rgba(12, 12, 14, 0.65) 0%, transparent 100%)',
    periodBtnBaseClass: '',
    periodBtnStyle: {
      borderRadius: '9px',
      transition: 'all 140ms ease',
      fontWeight: 600,
      letterSpacing: '0.03em',
    },
    periodBtnDesktopHeight: '30px',
    periodBtnMobileFontSize: '14px',
    periodBtnDesktopFontSize: '11.5px',
    desktopPopoverClass: 'dtp-popover',
    desktopPopoverStyle: {
      position: 'absolute',
      top: 'calc(100% + 10px)',
      right: 0,
      zIndex: 50,
      width: 'min(460px, calc(100vw - 24px))',
      maxHeight: 'calc(100dvh - 90px)',
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      padding: '20px',
      borderRadius: '22px',
      userSelect: 'none',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      background:
        'linear-gradient(180deg, rgba(24, 24, 27, 0.94) 0%, rgba(16, 16, 18, 0.97) 100%)',
      backdropFilter: 'blur(20px)',
      WebkitBackdropFilter: 'blur(20px)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow:
        'inset 0 1px 0 0 rgba(255, 255, 255, 0.16), inset 0 -1px 0 0 rgba(255, 255, 255, 0.04), 0 24px 56px rgba(0, 0, 0, 0.78)',
    },
    desktopDividerBg:
      'linear-gradient(180deg, transparent 0%, rgba(255, 255, 255, 0.12) 15%, rgba(255, 255, 255, 0.12) 85%, transparent 100%)',
    desktopClockColor: '#8A8A93',
    desktopSelectTimeClass: '',
    desktopSelectTimeStyle: {
      fontSize: '12.5px',
      fontWeight: 500,
      lineHeight: 1,
      color: '#A1A1AA',
    },
    desktopPeriodGroupClass: '',
    desktopPeriodGroupStyle: {
      display: 'flex',
      flexDirection: 'column',
      gap: '8px',
      marginTop: '12px',
      width: '88px',
    },
    desktopApplyClass: 'dtp-apply-btn',
    desktopApplyStyle: {
      marginTop: '16px',
      width: '100%',
      height: '40px',
      borderRadius: '9999px',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      transition: 'all 140ms ease',
      fontSize: '14px',
      fontWeight: 500,
      letterSpacing: '0.01em',
      color: '#FFFFFF',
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
      marginBottom: '12px',
      gap: '12px',
    },
    calendarMonthStyle: {
      fontFamily: 'var(--font-display)',
      fontSize: '15px',
      fontWeight: 400,
      lineHeight: 1.2,
      color: 'var(--cream)',
    },
    calendarMonthClass: 'nc-font-display',
    calendarMonthMobileSize: '15px',
    gridCols: 'repeat(7, minmax(0, 1fr))',
    weekdayBaseStyle: {
      fontFamily: 'var(--font-mono)',
      fontSize: '11px',
      fontWeight: 500,
      textTransform: 'uppercase',
      lineHeight: 1,
      color: 'var(--muted)',
    },
    weekdayMobileSize: '11px',
    weekdayDesktopSize: '11px',
    dayColumnGapMobile: '1px',
    dayBorderRadius: 0,
    dayFontFamily: 'var(--font-body)',
    dayBorder: '2px solid transparent',
    dayDisabledColor: 'var(--line)',
    dayCurrentColor: 'var(--cream)',
    dayOutsideColor: 'var(--muted)',
    daySelectedStyle: {
      background: 'var(--cream)',
      border: '2px solid var(--cream)',
      color: 'var(--dark-text)',
      fontWeight: 600,
      boxShadow: 'none',
    },
    dayTodayBorder: '2px solid var(--line)',
    selectedDotBg: 'var(--dark-text)',
    holidaySelectedDotBg: 'var(--dark-text)',
    drumStyle: {
      height: '96px',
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
      fontSize: '14px',
    },
    periodBtnDesktopHeight: '32px',
    periodBtnMobileFontSize: '14px',
    periodBtnDesktopFontSize: '14px',
    desktopPopoverClass: 'nc-box dtp-popover',
    desktopPopoverStyle: {
      position: 'absolute',
      top: 'calc(100% + 10px)',
      right: 0,
      zIndex: 50,
      width: 'min(460px, calc(100vw - 24px))',
      maxHeight: 'calc(100dvh - 90px)',
      overflowY: 'auto',
      overscrollBehavior: 'contain',
      padding: '20px',
      userSelect: 'none',
      fontFamily: 'var(--font-body)',
      boxShadow: '4px 4px 0 var(--cream)',
    },
    desktopDividerBg: 'var(--line)',
    desktopClockColor: 'var(--cream)',
    desktopSelectTimeClass: 'nc-font-button',
    desktopSelectTimeStyle: {
      fontSize: '12.5px',
      lineHeight: 1,
      color: 'var(--cream)',
    },
    desktopPeriodGroupClass: 'dtp-period-group',
    desktopPeriodGroupStyle: {
      marginTop: '12px',
      width: '88px',
    },
    desktopApplyClass: 'nc-font-button nc-press dtp-apply-btn',
    desktopApplyStyle: {
      marginTop: '16px',
      width: '100%',
      height: '40px',
      cursor: 'pointer',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: '14px',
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
    () => (!isMobileSheet || prefersReducedMotion() ? isOpen : false)
  );
  const [isDrumPointerFocused, setIsDrumPointerFocused] = useState(false);

  const onExitedRef = useRef(onExited);
  onExitedRef.current = onExited;

  useEffect(() => {
    const onResize = () => {
      setIsMobileSheet(window.innerWidth < 1024);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!isMobileSheet || prefersReducedMotion()) {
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
    }, 235);
    return () => clearTimeout(timer);
  }, [isOpen, isMobileSheet]);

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
      el.style.transform = `translate3d(0, ${offsetRows * ROW_HEIGHT}px, 0)`;
      el.style.fontSize = `${fontSize.toFixed(2)}px`;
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
    onClose();
  }, [draftDate, draftPeriod, onApply, onClose]);

  // Outside click and capture-phase Escape dismissal
  useEffect(() => {
    const handlePointerDownOutside = (e) => {
      if (popoverRef.current?.contains(e.target)) return;
      const refs = triggerRefsRef.current;
      if (Array.isArray(refs) && refs.some((ref) => ref?.current?.contains(e.target))) {
        return;
      }
      onClose();
    };

    const handleEscapeCapture = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleEscapeCapture, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleEscapeCapture, { capture: true });
    };
  }, [onClose]);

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

  const calendarSection = (
    <div
      style={{
        width: s.calendarWrapWidth ?? (isMobileSheet ? '100%' : '264px'),
        maxWidth: isMobileSheet ? '328px' : '264px',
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
              <ChevronLeft size={16} strokeWidth={2.5} aria-hidden="true" />
            </button>

            <span
              aria-hidden="true"
              style={{
                width: '2px',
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
              <ChevronRight size={16} strokeWidth={2.5} aria-hidden="true" />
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
              width: `${navBtnSize}px`,
              height: `${navBtnSize}px`,
              borderRadius: '9999px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isPrevMonthDisabled ? 'not-allowed' : 'pointer',
            }}
          >
            <ChevronLeft size={isMobileSheet ? 18 : 15} strokeWidth={1.8} aria-hidden="true" />
          </button>

          <span
            style={{
              fontSize: isMobileSheet ? s.calendarMonthMobileSize : '15px',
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
              width: `${navBtnSize}px`,
              height: `${navBtnSize}px`,
              borderRadius: '9999px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isNextMonthDisabled ? 'not-allowed' : 'pointer',
            }}
          >
            <ChevronRight size={isMobileSheet ? 18 : 15} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: s.gridCols,
          textAlign: 'center',
          marginBottom: '8px',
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
          rowGap: '4px',
          columnGap: isMobileSheet ? s.dayColumnGapMobile : '2px',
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
            width: theme === 'brutalist' && isMobileSheet ? '100%' : `${dayBtnSize}px`,
            ...(theme === 'brutalist' ? { maxWidth: `${dayBtnSize}px` } : {}),
            height: `${dayBtnSize}px`,
            borderRadius: s.dayBorderRadius,
            margin: '0 auto',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            ...(s.dayFontFamily ? { fontFamily: s.dayFontFamily } : {}),
            fontVariantNumeric: 'tabular-nums',
            fontSize: isMobileSheet ? '14px' : '13px',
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
                    width: '3px',
                    height: '3px',
                    background: s.selectedDotBg,
                    position: 'absolute',
                    bottom: isMobileSheet ? '5px' : '3.5px',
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
                    width: '3px',
                    height: '3px',
                    background:
                      s.holidaySelectedDotBg && isSelected
                        ? s.holidaySelectedDotBg
                        : holidayBoost >= 40
                        ? '#E4E4E7'
                        : '#71717A',
                    position: 'absolute',
                    bottom: isMobileSheet ? '4px' : '2.5px',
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
        width: isMobileSheet ? '104px' : '88px',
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
            height: `${ROW_HEIGHT}px`,
            marginTop: `-${ROW_HEIGHT / 2}px`,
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
              top: 'calc(50% - 18px)',
              left: 0,
              right: 0,
              height: '2px',
              background: 'var(--cream)',
              pointerEvents: 'none',
              zIndex: 3,
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 'calc(50% + 16px)',
              left: 0,
              right: 0,
              height: '2px',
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
          height: '20px',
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
          height: '20px',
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
          height: isMobileSheet ? '44px' : s.periodBtnDesktopHeight,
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
    if (theme === 'minimal' && !isOpen) return null;

    return theme === 'brutalist' ? (
      <>
        <div
          aria-hidden="true"
          data-picker-backdrop="true"
          onPointerDown={(e) => {
            if (!isOpen) return;
            e.stopPropagation();
            onClose();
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
          data-picker-state={isRevealed ? 'open' : 'closed'}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onKeyDown={handlePopoverKeyDown}
          className="nc-lift dtp-popover"
          style={{
            position: 'fixed',
            left: '12px',
            right: '12px',
            top: 'calc(var(--topbar-bottom, 118px) + 10px)',
            zIndex: 50,
            maxHeight: 'calc(100dvh - var(--topbar-bottom, 118px) - 22px)',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            padding: '16px 12px',
            userSelect: 'none',
            fontFamily: 'var(--font-body)',
            '--lift-shadow': '4px',
            pointerEvents: isOpen ? 'auto' : 'none',
            clipPath: isRevealed ? 'inset(0 -8px -8px 0)' : 'inset(0 0 100% 0)',
            transition: prefersReducedMotion() ? 'none' : 'clip-path 220ms ease-out',
          }}
        >
          {calendarSection}

          <div
            aria-hidden="true"
            style={{
              height: '1px',
              width: '100%',
              margin: '14px 0',
              background: 'var(--line)',
            }}
          />

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-[6px] mb-[10px]">
              <Clock size={14} strokeWidth={1.8} color="var(--cream)" aria-hidden="true" />
              <span
                className="nc-font-button"
                style={{
                  fontSize: '14px',
                  lineHeight: 1,
                  color: 'var(--cream)',
                }}
              >
                Select time
              </span>
            </div>

            <div className="flex items-center justify-center gap-[12px]">
              {drumElement}
              <div className="dtp-period-group w-[76px]">{periodButtons}</div>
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
              marginTop: '16px',
              width: '100%',
              height: '46px',
              minHeight: '44px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '15px',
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
            e.stopPropagation();
            onClose();
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-40 bg-black/45 pointer-events-auto"
        />
        <div
          ref={popoverRef}
          role="dialog"
          aria-label="Date and time picker"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onKeyDown={handlePopoverKeyDown}
          className="dtp-popover pointer-events-auto"
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 50,
            width: '100%',
            maxWidth: '520px',
            margin: '0 auto',
            maxHeight: 'calc(100dvh - 90px)',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            padding:
              '18px max(16px, env(safe-area-inset-right, 0px)) calc(18px + env(safe-area-inset-bottom, 0px)) max(16px, env(safe-area-inset-left, 0px))',
            borderRadius: '22px 22px 0 0',
            userSelect: 'none',
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            background:
              'linear-gradient(180deg, rgba(24, 24, 27, 0.96) 0%, rgba(16, 16, 18, 0.99) 100%)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            borderTop: '1px solid rgba(255, 255, 255, 0.16)',
            borderLeft: '1px solid rgba(255, 255, 255, 0.12)',
            borderRight: '1px solid rgba(255, 255, 255, 0.12)',
            boxShadow: '0 -12px 42px rgba(0, 0, 0, 0.78)',
          }}
        >
          {calendarSection}

          <div
            aria-hidden="true"
            style={{
              height: '1px',
              width: '100%',
              margin: '14px 0',
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.12) 12%, rgba(255, 255, 255, 0.12) 88%, transparent 100%)',
            }}
          />

          <div className="flex flex-col items-center">
            <div className="flex items-center gap-[6px] mb-[10px]">
              <Clock size={14} strokeWidth={1.8} color="#8A8A93" aria-hidden="true" />
              <span
                style={{
                  fontSize: '14px',
                  fontWeight: 500,
                  lineHeight: 1,
                  color: '#A1A1AA',
                }}
              >
                Select time
              </span>
            </div>

            <div className="flex items-center justify-center gap-[12px]">
              {drumElement}
              <div className="flex flex-col gap-[8px] w-[72px]">{periodButtons}</div>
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
              marginTop: '16px',
              width: '100%',
              height: '46px',
              minHeight: '44px',
              borderRadius: '9999px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'all 140ms ease',
              fontSize: '15px',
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

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Date and time picker"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={handlePopoverKeyDown}
      className={s.desktopPopoverClass}
      style={s.desktopPopoverStyle}
    >
      {/* Two-Column Body: 264px Calendar | 1px Divider | Time Column */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '264px 1px 1fr',
          columnGap: '20px',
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
              gap: '6px',
              marginBottom: '12px',
            }}
          >
            <Clock size={13} strokeWidth={1.8} color={s.desktopClockColor} aria-hidden="true" />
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
