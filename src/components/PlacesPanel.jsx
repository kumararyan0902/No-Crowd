import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import { getTodayDateString } from '../utils/crowdScoring';
import { buildPanelSections } from '../utils/timeProfiles';

const LEVEL_PILL_STYLES = {
  Busy: {
    background: 'var(--busy)',
    color: 'var(--dark-text)',
  },
  Moderate: {
    background: 'var(--moderate)',
    color: 'var(--dark-text)',
  },
  Calm: {
    background: 'var(--calm)',
    color: 'var(--dark-text)',
  },
};

function PanelRow({ spot, isMobileSheet, tabIndex, onSelectPlace }) {
  const pillStyle = LEVEL_PILL_STYLES[spot.level] || LEVEL_PILL_STYLES.Calm;
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={() => onSelectPlace?.(spot)}
      className={`nc-panel-row w-[calc(100%+12px)] flex items-center justify-between gap-2 px-[6px] -mx-[6px] rounded-none text-left cursor-pointer bg-transparent border-none transition-colors ${
        isMobileSheet ? 'min-h-[44px] py-[8px]' : 'py-[5px]'
      }`}
    >
      <span
        className="font-medium text-[15px] min-w-0 leading-snug"
        style={{ fontFamily: 'var(--font-body)' }}
      >
        {spot.place_name}
      </span>
      <span
        className="nc-font-button"
        style={{
          background: pillStyle.background,
          color: pillStyle.color,
          borderRadius: 0,
          padding: '3px 8px',
          fontSize: '12px',
          letterSpacing: '0.5px',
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

  const topBusiest =
    sections.mode !== 'no_popularity' &&
    sections.mode !== 'empty_group' &&
    sections.busiestRows.length > 0
      ? sections.busiestRows[0]
      : null;

  const mobileHeaderText = sheetPref === 'expanded' ? 'Popular places' : collapsedSummaryText;
  const rowTabIndex = !isMobileSheet || sheetState === 'expanded' ? 0 : -1;

  const panelBody = (
    <>
      {sections.mode === 'no_popularity' ? (
        <p
          className={`text-[var(--muted)] m-0 leading-snug ${
            isMobileSheet ? 'text-[14px]' : 'text-[13px]'
          }`}
          style={{ fontFamily: 'var(--font-body)' }}
        >
          Popularity data not added yet
        </p>
      ) : sections.mode === 'empty_group' ? (
        <p
          className={`text-[var(--muted)] m-0 leading-snug ${
            isMobileSheet ? 'text-[14px]' : 'text-[13px]'
          }`}
          style={{ fontFamily: 'var(--font-body)' }}
        >
          No places in this group yet
        </p>
      ) : (
        <>
          <div>
            <h2
              className="nc-font-display text-[18px] text-[var(--cream)] m-0 mb-[8px]"
              style={{ fontWeight: 400, letterSpacing: '0.5px' }}
            >
              {sections.busiestHeading}
            </h2>
            {sections.busiestRows.length > 0 ? (
              <div className={isMobileSheet ? 'flex flex-col' : 'flex flex-col gap-[4px]'}>
                {sections.busiestRows.map((spot, idx) => (
                  <div key={spot.id}>
                    {isMobileSheet && idx > 0 && (
                      <div
                        aria-hidden="true"
                        style={{ height: 0, borderTop: '1px solid var(--line)' }}
                      />
                    )}
                    <PanelRow
                      spot={spot}
                      isMobileSheet={isMobileSheet}
                      tabIndex={rowTabIndex}
                      onSelectPlace={onSelectPlace}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p
                className={`text-[var(--muted)] m-0 leading-snug ${
                  isMobileSheet ? 'text-[14px]' : 'text-[12.5px]'
                }`}
                style={{ fontFamily: 'var(--font-body)' }}
              >
                {sections.busiestEmptyText}
              </p>
            )}
          </div>

          <div
            aria-hidden="true"
            style={{
              height: 0,
              borderTop: '2px solid var(--line)',
              margin: '12px 0',
            }}
          />

          <div>
            <h2
              className="nc-font-display text-[18px] text-[var(--cream)] m-0 mb-[8px]"
              style={{ fontWeight: 400, letterSpacing: '0.5px' }}
            >
              {sections.calmHeading}
            </h2>
            {sections.calmRows.length > 0 ? (
              <div className={isMobileSheet ? 'flex flex-col' : 'flex flex-col gap-[4px]'}>
                {sections.calmRows.map((spot, idx) => (
                  <div key={spot.id}>
                    {isMobileSheet && idx > 0 && (
                      <div
                        aria-hidden="true"
                        style={{ height: 0, borderTop: '1px solid var(--line)' }}
                      />
                    )}
                    <PanelRow
                      spot={spot}
                      isMobileSheet={isMobileSheet}
                      tabIndex={rowTabIndex}
                      onSelectPlace={onSelectPlace}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <p
                className={`text-[var(--muted)] m-0 leading-snug ${
                  isMobileSheet ? 'text-[14px]' : 'text-[12.5px]'
                }`}
                style={{ fontFamily: 'var(--font-body)' }}
              >
                {sections.calmEmptyText}
              </p>
            )}
          </div>

          <p
            className="mt-[12px] mb-0 text-[16px] text-[var(--muted)] leading-snug"
            style={{ fontFamily: 'var(--font-serif)', fontStyle: 'italic' }}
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
          background: 'var(--surface)',
          border: '2px solid var(--cream)',
          borderRadius: 0,
          boxShadow: 'none',
          fontFamily: 'var(--font-body)',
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
            background: 'var(--cream)',
            color: 'var(--dark-text)',
          }}
          className="w-full flex items-center justify-between gap-[10px] border-none text-left cursor-pointer shrink-0"
        >
          {sheetPref !== 'expanded' && topBusiest ? (
            <span
              className="nc-font-button text-[14px] flex items-center min-w-0"
              style={{ color: 'var(--dark-text)' }}
            >
              <span className="truncate min-w-0">
                {sections.busiestHeading}: {topBusiest.place_name}
              </span>
              <span className="shrink-0 whitespace-nowrap">
                {`\u00A0· ${topBusiest.level}`}
              </span>
            </span>
          ) : (
            <span
              className="nc-font-button text-[14px] truncate min-w-0"
              style={{ color: 'var(--dark-text)' }}
            >
              {mobileHeaderText}
            </span>
          )}
          <ChevronUp
            size={18}
            strokeWidth={2}
            color="var(--dark-text)"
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
            borderTop: '2px solid var(--line)',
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
      className="nc-lift fixed top-[16px] right-[16px] z-20 pointer-events-auto"
      style={{
        width: '264px',
        padding: '16px',
        '--lift-shadow': '6px',
        fontFamily: 'var(--font-body)',
      }}
    >
      {panelBody}
    </aside>
  );
}
