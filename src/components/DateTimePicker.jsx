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

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const ROW_HEIGHT = 32;
const VISIBLE_SLOTS = [0, 1, 2, 3, 4];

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
      el.style.fontWeight = i === centerIdx ? '700' : '500';
      el.style.opacity = `${opacity.toFixed(3)}`;
      el.style.color = i === centerIdx ? 'var(--cream)' : 'var(--muted)';
    }
  }, []);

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

  const calendarSection = (
    <div
      style={{
        width: '100%',
        maxWidth: isMobileSheet ? '328px' : '264px',
        margin: isMobileSheet ? '0 auto' : undefined,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '12px',
          gap: '12px',
        }}
      >
        <span
          className="nc-font-display"
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: '15px',
            fontWeight: 400,
            lineHeight: 1.2,
            color: 'var(--cream)',
          }}
        >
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

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          textAlign: 'center',
          marginBottom: '8px',
        }}
      >
        {WEEKDAYS.map((dayLabel) => (
          <span
            key={dayLabel}
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '11px',
              fontWeight: 500,
              textTransform: 'uppercase',
              lineHeight: 1,
              color: 'var(--muted)',
            }}
          >
            {dayLabel}
          </span>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          rowGap: '4px',
          columnGap: isMobileSheet ? '1px' : '2px',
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
            width: isMobileSheet ? '100%' : `${dayBtnSize}px`,
            maxWidth: `${dayBtnSize}px`,
            height: `${dayBtnSize}px`,
            borderRadius: 0,
            margin: '0 auto',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'var(--font-body)',
            fontVariantNumeric: 'tabular-nums',
            fontSize: isMobileSheet ? '14px' : '13px',
            lineHeight: 1,
            cursor: cell.isDisabled ? 'not-allowed' : 'pointer',
            padding: 0,
            background: 'transparent',
            border: '2px solid transparent',
            color: cell.isDisabled
              ? 'var(--line)'
              : cell.isCurrentMonth
              ? 'var(--cream)'
              : 'var(--muted)',
            fontWeight: cell.isCurrentMonth ? 500 : 400,
          };

          if (isSelected) {
            dayStyle = {
              ...dayStyle,
              background: 'var(--cream)',
              border: '2px solid var(--cream)',
              color: 'var(--dark-text)',
              fontWeight: 600,
              boxShadow: 'none',
            };
          } else if (isToday) {
            dayStyle = {
              ...dayStyle,
              border: '2px solid var(--line)',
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
                    background: 'var(--dark-text)',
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
                    background: isSelected
                      ? 'var(--dark-text)'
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
        height: '96px',
        borderRadius: 0,
        position: 'relative',
        overflow: 'hidden',
        touchAction: 'none',
        cursor: 'ns-resize',
        background: 'var(--surface)',
        boxShadow: 'none',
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
            fontFamily: 'var(--font-mono)',
            color: 'var(--muted)',
            fontWeight: 500,
            lineHeight: 1,
            letterSpacing: '-0.02em',
            fontVariantNumeric: 'tabular-nums',
            pointerEvents: 'none',
            willChange: 'transform, opacity, font-size',
          }}
        />
      ))}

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

      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '20px',
          background: 'linear-gradient(180deg, var(--surface) 0%, transparent 100%)',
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
          background: 'linear-gradient(0deg, var(--surface) 0%, transparent 100%)',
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
        className={`nc-font-button flex-1 ${isActive ? 'dtp-period-btn--active' : 'dtp-period-btn--inactive'}`}
        style={{
          width: '100%',
          height: isMobileSheet ? '44px' : '32px',
          borderRadius: 0,
          cursor: 'pointer',
          transition: 'background-color 80ms ease, color 80ms ease',
          fontSize: '14px',
        }}
      >
        {period}
      </button>
    );
  });

  if (isMobileSheet) {
    return (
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
      className="nc-box dtp-popover"
      style={{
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
      }}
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
            background: 'var(--line)',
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
            <Clock size={13} strokeWidth={1.8} color="var(--cream)" aria-hidden="true" />
            <span
              className="nc-font-button"
              style={{
                fontSize: '12.5px',
                lineHeight: 1,
                color: 'var(--cream)',
              }}
            >
              Select time
            </span>
          </div>

          {drumElement}

          <div
            className="dtp-period-group"
            style={{
              marginTop: '12px',
              width: '88px',
            }}
          >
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
        className="nc-font-button nc-press dtp-apply-btn"
        style={{
          marginTop: '16px',
          width: '100%',
          height: '40px',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '14px',
        }}
      >
        Apply
      </button>
    </div>
  );
}
