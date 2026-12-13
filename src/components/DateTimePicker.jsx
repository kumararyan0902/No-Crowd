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
const DRAG_STEP_PX = 22;

export default function DateTimePicker({
  selectedDate,
  selectedTime,
  holidays,
  districtName,
  triggerRef,
  onApply,
  onClose,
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
  const [draftHour, setDraftHour] = useState(initialParts.hour12);
  const [draftPeriod, setDraftPeriod] = useState(initialParts.period);

  const popoverRef = useRef(null);
  const hourDrumRef = useRef(null);
  const wheelAccumRef = useRef(0);

  const stepHour = useCallback((delta) => {
    setDraftHour((prev) => ((prev - 1 + delta + 120) % 12) + 1);
  }, []);

  const commitAndClose = useCallback(() => {
    const nextTime24 = formatTime12To24(draftHour, draftPeriod);
    onApply(draftDate, nextTime24);
    onClose();
  }, [draftDate, draftHour, draftPeriod, onApply, onClose]);

  // Outside click and capture-phase Escape dismissal
  useEffect(() => {
    const handlePointerDownOutside = (e) => {
      if (
        popoverRef.current?.contains(e.target) ||
        triggerRef?.current?.contains(e.target)
      ) {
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
  }, [onClose, triggerRef]);

  // Non-passive wheel listener on hour drum so map never zooms underneath
  useEffect(() => {
    const drumEl = hourDrumRef.current;
    if (!drumEl) return;

    const handleWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const dy = e.deltaY;
      if (!dy) return;

      if (Math.abs(dy) >= 50) {
        wheelAccumRef.current = 0;
        stepHour(dy > 0 ? 1 : -1);
        return;
      }

      wheelAccumRef.current += dy;
      if (Math.abs(wheelAccumRef.current) >= 30) {
        stepHour(wheelAccumRef.current > 0 ? 1 : -1);
        wheelAccumRef.current = 0;
      }
    };

    drumEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      drumEl.removeEventListener('wheel', handleWheel);
    };
  }, [stepHour]);

  const handleDrumPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    let anchorY = e.clientY;
    let dragging = false;

    const handleMove = (moveEvent) => {
      const dy = moveEvent.clientY - anchorY;
      if (!dragging && Math.abs(dy) < 6) return;
      dragging = true;

      const steps = Math.trunc(dy / DRAG_STEP_PX);
      if (steps !== 0) {
        // Dragging upward (dy < 0) advances downward item (+1)
        stepHour(-steps);
        anchorY += steps * DRAG_STEP_PX;
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const handleDrumKeyDown = (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      stepHour(-1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepHour(1);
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

  const isPrevMonthDisabled = viewYear < MIN_VIEW_YEAR || (viewYear === MIN_VIEW_YEAR && viewMonth <= 0);
  const isNextMonthDisabled = viewYear > MAX_VIEW_YEAR || (viewYear === MAX_VIEW_YEAR && viewMonth >= 11);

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

  const prevHour = draftHour === 1 ? 12 : draftHour - 1;
  const nextHour = draftHour === 12 ? 1 : draftHour + 1;

  return (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label="Date and time picker"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      onKeyDown={handlePopoverKeyDown}
      className="dtp-popover"
      style={{
        position: 'absolute',
        top: 'calc(100% + 10px)',
        right: 0,
        zIndex: 50,
        width: 'min(296px, calc(100vw - 24px))',
        maxHeight: 'calc(100dvh - 90px)',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        padding: '16px 16px 14px 16px',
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
      }}
    >
      {/* Calendar Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '14px',
        }}
      >
        <button
          type="button"
          onClick={handlePrevMonth}
          disabled={isPrevMonthDisabled}
          aria-label="Previous month"
          className="dtp-nav-btn"
          style={{
            width: '30px',
            height: '30px',
            borderRadius: '9999px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: isPrevMonthDisabled ? 'not-allowed' : 'pointer',
          }}
        >
          <ChevronLeft size={15} strokeWidth={1.8} aria-hidden="true" />
        </button>

        <span
          style={{
            fontSize: '15px',
            fontWeight: 600,
            lineHeight: 1.2,
            letterSpacing: '-0.01em',
            color: '#F4F4F5',
          }}
        >
          {FULL_MONTHS[viewMonth]} {viewYear}
        </span>

        <button
          type="button"
          onClick={handleNextMonth}
          disabled={isNextMonthDisabled}
          aria-label="Next month"
          className="dtp-nav-btn"
          style={{
            width: '30px',
            height: '30px',
            borderRadius: '9999px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: isNextMonthDisabled ? 'not-allowed' : 'pointer',
          }}
        >
          <ChevronRight size={15} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>

      {/* Weekday Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          textAlign: 'center',
          marginBottom: '8px',
        }}
      >
        {WEEKDAYS.map((dayLabel) => (
          <span
            key={dayLabel}
            style={{
              fontSize: '11.5px',
              fontWeight: 500,
              lineHeight: 1,
              letterSpacing: '0.01em',
              color: '#8A8A93',
            }}
          >
            {dayLabel}
          </span>
        ))}
      </div>

      {/* 7-Column Calendar Day Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, 1fr)',
          rowGap: '4px',
          columnGap: '2px',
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
            width: '34px',
            height: '34px',
            borderRadius: '9999px',
            margin: '0 auto',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontVariantNumeric: 'tabular-nums',
            fontSize: '13px',
            lineHeight: 1,
            cursor: cell.isDisabled ? 'not-allowed' : 'pointer',
            padding: 0,
            background: 'transparent',
            border: '1px solid transparent',
            color: cell.isCurrentMonth ? '#E4E4E7' : '#52525B',
            fontWeight: cell.isCurrentMonth ? 500 : 400,
          };

          if (isSelected) {
            dayStyle = {
              ...dayStyle,
              background: '#F4F4F5',
              border: '1px solid #FFFFFF',
              color: '#0E0E10',
              fontWeight: 700,
              boxShadow:
                '0 2px 10px rgba(0, 0, 0, 0.45), 0 0 0 2px rgba(255, 255, 255, 0.10)',
            };
          } else if (isToday) {
            dayStyle = {
              ...dayStyle,
              border: '1px solid rgba(255, 255, 255, 0.28)',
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
              onClick={() => {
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
                    background: '#18181B',
                    position: 'absolute',
                    bottom: '3.5px',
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
                    background: holidayBoost >= 40 ? '#E4E4E7' : '#71717A',
                    position: 'absolute',
                    bottom: '2.5px',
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

      {/* Neutral Hairline Divider */}
      <div
        aria-hidden="true"
        style={{
          height: '1px',
          width: '100%',
          margin: '12px 0 11px 0',
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255, 255, 255, 0.11) 14%, rgba(255, 255, 255, 0.11) 86%, transparent 100%)',
        }}
      />

      {/* Time Selector Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          marginBottom: '10px',
        }}
      >
        <Clock size={13} strokeWidth={1.8} color="#8A8A93" aria-hidden="true" />
        <span
          style={{
            fontSize: '12.5px',
            fontWeight: 500,
            lineHeight: 1,
            color: '#A1A1AA',
          }}
        >
          Select Time
        </span>
      </div>

      {/* Hour Drum + AM/PM Control Row */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '16px',
        }}
      >
        {/* Matte-Black Cylindrical Hour Drum */}
        <div
          ref={hourDrumRef}
          tabIndex={0}
          role="spinbutton"
          aria-label="Hour"
          aria-valuemin={1}
          aria-valuemax={12}
          aria-valuenow={draftHour}
          onPointerDown={handleDrumPointerDown}
          onKeyDown={handleDrumKeyDown}
          className="dtp-drum"
          style={{
            width: '82px',
            height: '96px',
            borderRadius: '14px',
            position: 'relative',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            outline: 'none',
            touchAction: 'none',
            cursor: 'ns-resize',
            background:
              'linear-gradient(180deg, rgba(10, 10, 12, 0.92) 0%, rgba(30, 30, 34, 0.85) 50%, rgba(10, 10, 12, 0.92) 100%)',
            boxShadow:
              'inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(255, 255, 255, 0.05), inset 0 18px 20px -8px rgba(0, 0, 0, 0.78), inset 0 -18px 20px -8px rgba(0, 0, 0, 0.78)',
          }}
        >
          <button
            type="button"
            tabIndex={-1}
            aria-label="Previous hour"
            onClick={() => stepHour(-1)}
            style={{
              position: 'absolute',
              top: '-6px',
              cursor: 'pointer',
              fontSize: '24px',
              fontWeight: 500,
              lineHeight: 1,
              letterSpacing: '-0.02em',
              color: 'rgba(161, 161, 170, 0.45)',
              fontVariantNumeric: 'tabular-nums',
              background: 'transparent',
              border: 'none',
              padding: 0,
              zIndex: 1,
            }}
          >
            {String(prevHour).padStart(2, '0')}
          </button>

          <span
            style={{
              fontSize: '32px',
              fontWeight: 600,
              lineHeight: 1,
              letterSpacing: '-0.02em',
              color: '#FFFFFF',
              fontVariantNumeric: 'tabular-nums',
              pointerEvents: 'none',
            }}
          >
            {String(draftHour).padStart(2, '0')}
          </span>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Next hour"
            onClick={() => stepHour(1)}
            style={{
              position: 'absolute',
              bottom: '-6px',
              cursor: 'pointer',
              fontSize: '24px',
              fontWeight: 500,
              lineHeight: 1,
              letterSpacing: '-0.02em',
              color: 'rgba(161, 161, 170, 0.45)',
              fontVariantNumeric: 'tabular-nums',
              background: 'transparent',
              border: 'none',
              padding: 0,
              zIndex: 1,
            }}
          >
            {String(nextHour).padStart(2, '0')}
          </button>

          {/* Top & Bottom Vignette Fades */}
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: '22px',
              background:
                'linear-gradient(180deg, rgba(12, 12, 14, 0.72) 0%, transparent 100%)',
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
              height: '22px',
              background:
                'linear-gradient(0deg, rgba(12, 12, 14, 0.72) 0%, transparent 100%)',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          />
        </div>

        {/* AM / PM Toggle Stack */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '10px',
            width: '42px',
            height: '96px',
          }}
        >
          {['AM', 'PM'].map((period) => {
            const isActive = draftPeriod === period;
            return (
              <button
                key={period}
                type="button"
                aria-pressed={isActive}
                onClick={() => setDraftPeriod(period)}
                className={
                  isActive ? 'dtp-period-btn--active' : 'dtp-period-btn--inactive'
                }
                style={{
                  width: '42px',
                  height: '30px',
                  borderRadius: '9px',
                  cursor: 'pointer',
                  transition: 'all 140ms ease',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  letterSpacing: '0.03em',
                }}
              >
                {period}
              </button>
            );
          })}
        </div>
      </div>

      {/* Full-Width Matte Apply Pill */}
      <button
        type="button"
        onClick={commitAndClose}
        className="dtp-apply-btn"
        style={{
          marginTop: '14px',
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
        }}
      >
        Apply
      </button>
    </div>
  );
}
