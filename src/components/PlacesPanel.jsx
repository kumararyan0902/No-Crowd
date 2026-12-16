import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import { getTodayDateString } from '../utils/crowdScoring';
import { buildPanelSections } from '../utils/timeProfiles';

const LEVEL_PILL_STYLES = {
  Busy: {
    background: '#E879F9',
    color: '#0E0E10',
  },
  Moderate: {
    background: '#2DD4BF',
    color: '#0E0E10',
  },
  Calm: {
    background: '#86EFAC',
    color: '#0E0E10',
  },
};

function PanelRow({ spot, isMobileSheet, tabIndex, onSelectPlace }) {
  const pillStyle = LEVEL_PILL_STYLES[spot.level] || LEVEL_PILL_STYLES.Calm;
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={() => onSelectPlace?.(spot)}
      className={`w-full flex items-center justify-between gap-2 px-[6px] -mx-[6px] rounded-[8px] hover:bg-white/[0.06] text-left cursor-pointer bg-transparent border-none transition-colors ${
        isMobileSheet ? 'min-h-[44px] py-[8px]' : 'py-[5px]'
      }`}
    >
      <span
        className={`font-medium text-[#F4F4F5] truncate min-w-0 ${
          isMobileSheet ? 'text-[14px]' : 'text-[13px]'
        }`}
      >
        {spot.place_name}
      </span>
      <span
        style={{
          background: pillStyle.background,
          color: pillStyle.color,
          borderRadius: '9999px',
          padding: isMobileSheet ? '3px 10px' : '2px 8px',
          fontSize: isMobileSheet ? '14px' : '11px',
          fontWeight: 600,
          lineHeight: 1.25,
          flexShrink: 0,
        }}
      >
        {spot.level}
      </span>
    </button>
  );
}

export default function PlacesPanel({
  timeScoredHotspots,
  activeChip,
  hasPopularityData,
  selectedDate,
  selectedTime,
  onSelectPlace,
  sheetPref = 'expanded',
  isSheetHidden = false,
  onToggleSheetPref,
}) {
  const [isMobileSheet, setIsMobileSheet] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const sheetRef = useRef(null);

  useEffect(() => {
    const onResize = () => {
      setIsMobileSheet(window.innerWidth < 1024);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const sheetState = isMobileSheet ? (isSheetHidden ? 'hidden' : sheetPref) : 'expanded';

  // Keep --mobile-sheet-height synced with rendered sheet box so legend and attribution move in lockstep
  useLayoutEffect(() => {
    if (!isMobileSheet || typeof document === 'undefined') return undefined;
    const el = sheetRef.current;
    if (!el) return undefined;

    const syncSheetHeight = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--mobile-sheet-height', `${h}px`);
      }
    };

    syncSheetHeight();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncSheetHeight())
        : null;
    observer?.observe(el);
    window.addEventListener('resize', syncSheetHeight);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncSheetHeight);
    };
  }, [isMobileSheet, timeScoredHotspots, activeChip, hasPopularityData, sheetState]);

  const sections = useMemo(
    () =>
      buildPanelSections({
        timeScoredHotspots,
        activeChip,
        hasPopularityData,
        selectedDate,
        selectedTime,
        todayStr: getTodayDateString(),
      }),
    [timeScoredHotspots, activeChip, hasPopularityData, selectedDate, selectedTime]
  );

  const collapsedSummaryText = useMemo(() => {
    if (sections.mode === 'no_popularity') {
      return 'Popularity data not added yet';
    }
    if (sections.mode === 'empty_group') {
      return 'No places in this group yet';
    }
    if (sections.busiestRows.length > 0) {
      const top = sections.busiestRows[0];
      return `${sections.busiestHeading}: ${top.place_name} · ${top.level}`;
    }
    return `${sections.busiestHeading}: ${sections.busiestEmptyText}`;
  }, [sections]);

  const mobileHeaderText = sheetPref === 'expanded' ? 'Popular places' : collapsedSummaryText;
  const rowTabIndex = !isMobileSheet || sheetState === 'expanded' ? 0 : -1;

  const panelBody = (
    <>
      {sections.mode === 'no_popularity' ? (
        <p
          className={`text-[#A1A1AA] m-0 leading-snug ${
            isMobileSheet ? 'text-[14px]' : 'text-[13px]'
          }`}
        >
          Popularity data not added yet
        </p>
      ) : sections.mode === 'empty_group' ? (
        <p
          className={`text-[#A1A1AA] m-0 leading-snug ${
            isMobileSheet ? 'text-[14px]' : 'text-[13px]'
          }`}
        >
          No places in this group yet
        </p>
      ) : (
        <>
          <div>
            <h2
              className={`font-semibold text-[#F4F4F5] m-0 mb-[8px] ${
                isMobileSheet ? 'text-[14px]' : 'text-[13px]'
              }`}
            >
              {sections.busiestHeading}
            </h2>
            {sections.busiestRows.length > 0 ? (
              <div className="flex flex-col gap-[4px]">
                {sections.busiestRows.map((spot) => (
                  <PanelRow
                    key={spot.id}
                    spot={spot}
                    isMobileSheet={isMobileSheet}
                    tabIndex={rowTabIndex}
                    onSelectPlace={onSelectPlace}
                  />
                ))}
              </div>
            ) : (
              <p
                className={`text-[#A1A1AA] m-0 leading-snug ${
                  isMobileSheet ? 'text-[14px]' : 'text-[12.5px]'
                }`}
              >
                {sections.busiestEmptyText}
              </p>
            )}
          </div>

          <div
            aria-hidden="true"
            style={{
              height: '1px',
              background: 'rgba(255, 255, 255, 0.10)',
              margin: '12px 0',
            }}
          />

          <div>
            <h2
              className={`font-semibold text-[#F4F4F5] m-0 mb-[8px] ${
                isMobileSheet ? 'text-[14px]' : 'text-[13px]'
              }`}
            >
              {sections.calmHeading}
            </h2>
            {sections.calmRows.length > 0 ? (
              <div className="flex flex-col gap-[4px]">
                {sections.calmRows.map((spot) => (
                  <PanelRow
                    key={spot.id}
                    spot={spot}
                    isMobileSheet={isMobileSheet}
                    tabIndex={rowTabIndex}
                    onSelectPlace={onSelectPlace}
                  />
                ))}
              </div>
            ) : (
              <p
                className={`text-[#A1A1AA] m-0 leading-snug ${
                  isMobileSheet ? 'text-[14px]' : 'text-[12.5px]'
                }`}
              >
                {sections.calmEmptyText}
              </p>
            )}
          </div>

          <p
            className={`mt-[12px] mb-0 text-[#71717A] ${
              isMobileSheet ? 'text-[14px]' : 'text-[11.5px]'
            }`}
          >
            Expected, not a live count
          </p>
        </>
      )}
    </>
  );

  if (isMobileSheet) {
    return (
      <aside
        ref={sheetRef}
        aria-label="District places summary"
        aria-hidden={sheetState === 'hidden'}
        data-mobile-bottom-dock="sheet"
        data-sheet-state={sheetState}
        data-sheet-pref={sheetPref}
        className="mobile-sheet-panel fixed z-20 pointer-events-auto flex flex-col overflow-hidden"
        style={{
          background: '#19191D',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          boxShadow: '0 -8px 32px rgba(0, 0, 0, 0.55)',
          fontFamily: "'Plus Jakarta Sans', sans-serif",
        }}
      >
        <button
          type="button"
          tabIndex={sheetState === 'hidden' ? -1 : 0}
          onClick={() => onToggleSheetPref?.()}
          aria-expanded={sheetState === 'expanded'}
          aria-label={sheetPref === 'expanded' ? 'Collapse places sheet' : 'Expand places sheet'}
          style={{
            height: '56px',
            minHeight: '56px',
            padding: '0 16px',
          }}
          className="w-full flex items-center justify-between gap-[10px] bg-transparent border-none text-left cursor-pointer shrink-0"
        >
          <span className="text-[14px] font-medium text-[#F4F4F5] truncate min-w-0">
            {mobileHeaderText}
          </span>
          <ChevronUp
            size={18}
            strokeWidth={2}
            color="#A1A1AA"
            aria-hidden="true"
            style={{
              flexShrink: 0,
              transform: sheetPref === 'expanded' ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1)',
            }}
          />
        </button>

        <div
          aria-hidden={sheetState !== 'expanded'}
          className="mobile-sheet-scroll overflow-y-auto px-[16px] pb-[16px]"
          style={{
            overscrollBehavior: 'contain',
            borderTop: '1px solid rgba(255, 255, 255, 0.10)',
            paddingTop: '12px',
          }}
        >
          {panelBody}
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="District places summary"
      className="fixed top-[16px] right-[16px] z-20 pointer-events-auto"
      style={{
        width: '264px',
        padding: '16px',
        borderRadius: '14px',
        background: '#19191D',
        border: '1px solid rgba(255, 255, 255, 0.14)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
        fontFamily: "'Plus Jakarta Sans', sans-serif",
      }}
    >
      {panelBody}
    </aside>
  );
}
