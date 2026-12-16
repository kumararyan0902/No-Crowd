import { Fragment, useEffect, useRef, useState } from 'react';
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
  const [viewportInfo, setViewportInfo] = useState(() =>
    typeof window === 'undefined'
      ? { width: 1280, height: 720 }
      : { width: window.innerWidth, height: window.innerHeight }
  );
  const dateTriggerRef = useRef(null);
  const timeTriggerRef = useRef(null);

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
    }
  }, [isDistrictView]);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!query.trim() || isLoading) return;
    setIsPickerOpen(false);
    onSubmitSearch(query.trim());
  };

  if (!isDistrictView) {
    return (
      <div className="fixed inset-0 z-20 flex flex-col items-center justify-center pointer-events-none px-4">
        <div
          className="flex flex-col items-center pointer-events-auto"
          style={{ marginTop: '-24px' }}
        >
          <form
            onSubmit={handleFormSubmit}
            style={{ width: 'min(92vw, 620px)', height: '52px' }}
            className="bg-[#18181B] border border-[#27272A] rounded-full p-[6px] flex items-center"
          >
            <button
              type="button"
              onClick={onDetectGps}
              disabled={isLoading}
              title="Detect my current district via GPS"
              aria-label="Detect"
              className="h-[38px] px-[14px] rounded-full bg-[#202024] border border-[#2E2E32] text-[#D4D4D8] hover:border-[#3F3F46] hover:text-white flex items-center gap-[6px] text-[13px] font-medium leading-none shrink-0 cursor-pointer disabled:opacity-60"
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
              className="flex-1 min-w-0 bg-transparent border-none outline-none text-[13.5px] font-normal text-[#F4F4F5] placeholder:text-[#71717A] pr-2"
            />

            <button
              type="submit"
              disabled={isLoading}
              className="h-[38px] px-[14px] rounded-full bg-[#202024] border border-[#2E2E32] text-[#D4D4D8] hover:border-[#3F3F46] hover:text-white flex items-center gap-[5px] text-[12.5px] font-medium leading-none shrink-0 cursor-pointer disabled:opacity-60"
            >
              <CornerDownLeft size={13} aria-hidden="true" />
              <span>Enter</span>
            </button>
          </form>

          <div className="mt-[18px] flex items-center justify-center gap-[8px] flex-wrap">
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
                  className="bg-[#161619] border border-[#252529] rounded-full py-[3px] px-[12px] text-[11.5px] font-normal text-[#8E8E93] hover:border-[#3F3F46] hover:text-[#E4E4E7] cursor-pointer disabled:opacity-60"
                >
                  {city}
                </button>
              </Fragment>
            ))}
          </div>

          {errorMessage && (
            <p className="mt-4 text-[12.5px] text-red-400 bg-[#18181B] border border-[#27272A] px-3.5 py-1.5 rounded-full">
              {errorMessage}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (isMobileBar) {
    return (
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
          style={{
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
          }}
          className="pointer-events-auto w-full"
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
              className="flex items-center justify-center min-w-[44px] h-[44px] text-[#A1A1AA] active:text-[#F4F4F5] shrink-0 cursor-pointer bg-transparent border-none p-0"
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
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Search district..."
              aria-label="Active district search"
              disabled={isLoading}
              style={{
                fontFamily: "'Plus Jakarta Sans', sans-serif",
                fontSize: '14px',
                fontWeight: 500,
                lineHeight: 1.25,
                letterSpacing: '-0.01em',
                color: '#F4F4F5',
                height: '44px',
                padding: '0 10px',
              }}
              className="flex-1 min-w-0 bg-transparent border-none placeholder:text-[#71717A] focus:outline-none truncate"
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
              className="flex items-center justify-center min-w-[44px] h-[44px] text-[#A1A1AA] active:text-[#F4F4F5] shrink-0 disabled:opacity-50 cursor-pointer bg-transparent border-none p-0"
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
              className="cmd-dt-trigger flex-1 min-w-0"
              style={{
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
              }}
            >
              <Calendar
                size={16}
                strokeWidth={1.75}
                color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
                aria-hidden="true"
              />
              <span
                className="tabular-nums truncate"
                style={{
                  fontFamily: "'Plus Jakarta Sans', sans-serif",
                  fontSize: '14px',
                  fontWeight: 500,
                  lineHeight: 1.2,
                  color: '#F4F4F5',
                }}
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
              className="cmd-dt-trigger flex-1 min-w-0"
              style={{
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
              }}
            >
              <Clock
                size={16}
                strokeWidth={1.75}
                color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
                aria-hidden="true"
              />
              <span
                className="tabular-nums"
                style={{
                  fontFamily: "'Plus Jakarta Sans', sans-serif",
                  fontSize: '14px',
                  fontWeight: 500,
                  lineHeight: 1.2,
                  color: '#F4F4F5',
                }}
              >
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

        {isPickerOpen && (
          <DateTimePicker
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            holidays={holidays}
            districtName={districtName}
            triggerRefs={[dateTriggerRef, timeTriggerRef]}
            onApply={(nextDate, nextTime) => onDateTimeApply?.(nextDate, nextTime)}
            onClose={() => setIsPickerOpen(false)}
          />
        )}

        {errorMessage && (
          <p
            style={{
              background: 'rgba(20, 20, 22, 0.92)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
            }}
            className="mt-2 self-center text-[14px] text-red-400 px-3.5 py-1.5 rounded-full pointer-events-auto"
          >
            {errorMessage}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="fixed top-[20px] left-[20px] max-w-[calc(100vw-40px)] z-40 flex flex-col items-start pointer-events-none">
      <div
        style={{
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
        }}
        className="pointer-events-auto max-w-full"
      >
        <form
          onSubmit={handleFormSubmit}
          className="flex items-center gap-[10px] flex-1 min-w-0"
        >
          <button
            type="button"
            onClick={onResetToLanding}
            title="Back to landing view"
            aria-label="Back to landing view"
            className="flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] shrink-0 cursor-pointer bg-transparent border-none p-0"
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
            className="flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] shrink-0 disabled:opacity-50 cursor-pointer bg-transparent border-none p-0"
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
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: '13.5px',
              fontWeight: 500,
              lineHeight: 1.2,
              letterSpacing: '-0.01em',
              color: '#F4F4F5',
            }}
            className="flex-1 min-w-[72px] lg:flex-none lg:w-[164px] bg-transparent border-none placeholder:text-[#71717A] focus:outline-none truncate pr-2"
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
          style={{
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
          }}
        >
          <Calendar
            size={15}
            strokeWidth={1.75}
            color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
            aria-hidden="true"
          />
          <span
            className="tabular-nums"
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: '13.5px',
              fontWeight: 500,
              lineHeight: 1.2,
              letterSpacing: '-0.01em',
              color: '#F4F4F5',
            }}
          >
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
          style={{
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
          }}
        >
          <Clock
            size={15}
            strokeWidth={1.75}
            color={isPickerOpen ? '#FFFFFF' : '#A1A1AA'}
            aria-hidden="true"
          />
          <span
            className="tabular-nums"
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: '13.5px',
              fontWeight: 500,
              lineHeight: 1.2,
              letterSpacing: '-0.01em',
              color: '#F4F4F5',
            }}
          >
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

        {isPickerOpen && (
          <DateTimePicker
            selectedDate={selectedDate}
            selectedTime={selectedTime}
            holidays={holidays}
            districtName={districtName}
            triggerRefs={[dateTriggerRef, timeTriggerRef]}
            onApply={(nextDate, nextTime) => onDateTimeApply?.(nextDate, nextTime)}
            onClose={() => setIsPickerOpen(false)}
          />
        )}
      </div>

      {errorMessage && (
        <p
          style={{
            background: 'rgba(20, 20, 22, 0.92)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
          }}
          className="mt-2 text-[12px] text-red-400 px-3 py-1 rounded-full pointer-events-auto"
        >
          {errorMessage}
        </p>
      )}
    </div>
  );
}
