import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import { getTodayDateString } from '../utils/crowdScoring';
import { buildPanelSections } from '../utils/timeProfiles';
import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    levelPillStyles: {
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
    },
    rowBaseClass:
      'w-full flex items-center justify-between gap-2 px-[6px] -mx-[6px] rounded-[8px] hover:bg-white/[0.06] text-left cursor-pointer bg-transparent border-none transition-colors',
    rowNameBaseClass: 'font-medium text-[#F4F4F5] truncate min-w-0',
    rowNameMobileSizeClass: 'text-[14px]',
    rowNameDesktopSizeClass: 'text-[13px]',
    rowNameStyle: {},
    rowPillClass: '',
    rowPillMobileStyle: {
      borderRadius: '9999px',
      padding: '3px 10px',
      fontSize: '14px',
      fontWeight: 600,
      lineHeight: 1.25,
      flexShrink: 0,
    },
    rowPillDesktopStyle: {
      borderRadius: '9999px',
      padding: '2px 8px',
      fontSize: '11px',
      fontWeight: 600,
      lineHeight: 1.25,
      flexShrink: 0,
    },
    mutedBaseClass: 'text-[#A1A1AA] m-0 leading-snug',
    mutedMobileSizeClass: 'text-[14px]',
    mutedDesktopSizeClass: 'text-[13px]',
    emptyTextDesktopSizeClass: 'text-[12.5px]',
    mutedStyle: {},
    headingBaseClass: 'font-semibold text-[#F4F4F5] m-0 mb-[8px]',
    headingMobileSizeClass: 'text-[14px]',
    headingDesktopSizeClass: 'text-[13px]',
    headingStyle: {},
    listMobileClass: 'flex flex-col gap-[4px]',
    dividerStyle: {
      height: '1px',
      background: 'rgba(255, 255, 255, 0.10)',
      margin: '12px 0',
    },
    footnoteBaseClass: 'mt-[12px] mb-0 text-[#71717A]',
    footnoteMobileSizeClass: 'text-[14px]',
    footnoteDesktopSizeClass: 'text-[11.5px]',
    footnoteStyle: {},
    mobileSheetStyle: {
      background: '#19191D',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow: '0 -8px 32px rgba(0, 0, 0, 0.55)',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    mobileHeaderBtnStyle: {
      height: '56px',
      minHeight: '56px',
      padding: '0 16px',
    },
    mobileHeaderBtnClass:
      'w-full flex items-center justify-between gap-[10px] bg-transparent border-none text-left cursor-pointer shrink-0',
    mobileChevronColor: '#A1A1AA',
    mobileScrollBorderTop: '1px solid rgba(255, 255, 255, 0.10)',
    desktopAsideClass: 'fixed top-[16px] right-[16px] z-20 pointer-events-auto',
    desktopAsideStyle: {
      width: '264px',
      padding: '16px',
      borderRadius: '14px',
      background: '#19191D',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      boxShadow: '0 12px 32px rgba(0, 0, 0, 0.55)',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
  },
  brutalist: {
    levelPillStyles: {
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
    },
    rowBaseClass:
      'nc-panel-row w-[calc(100%+12px)] flex items-center justify-between gap-2 px-[6px] -mx-[6px] rounded-none text-left cursor-pointer bg-transparent border-none transition-colors',
    rowNameBaseClass: 'font-medium text-[15px] min-w-0 leading-snug',
    rowNameMobileSizeClass: '',
    rowNameDesktopSizeClass: '',
    rowNameStyle: { fontFamily: 'var(--font-body)' },
    rowPillClass: 'nc-font-button',
    rowPillMobileStyle: {
      borderRadius: 0,
      padding: '3px 8px',
      fontSize: '12px',
      letterSpacing: '0.5px',
      lineHeight: 1.25,
      flexShrink: 0,
    },
    rowPillDesktopStyle: {
      borderRadius: 0,
      padding: '3px 8px',
      fontSize: '12px',
      letterSpacing: '0.5px',
      lineHeight: 1.25,
      flexShrink: 0,
    },
    mutedBaseClass: 'text-[var(--muted)] m-0 leading-snug',
    mutedMobileSizeClass: 'text-[14px]',
    mutedDesktopSizeClass: 'text-[13px]',
    emptyTextDesktopSizeClass: 'text-[12.5px]',
    mutedStyle: { fontFamily: 'var(--font-body)' },
    headingBaseClass: 'nc-font-display text-[18px] text-[var(--cream)] m-0 mb-[8px]',
    headingMobileSizeClass: '',
    headingDesktopSizeClass: '',
    headingStyle: { fontWeight: 400, letterSpacing: '0.5px' },
    listMobileClass: 'flex flex-col',
    dividerStyle: {
      height: 0,
      borderTop: '2px solid var(--line)',
      margin: '12px 0',
    },
    footnoteBaseClass: 'mt-[12px] mb-0 text-[16px] text-[var(--muted)] leading-snug',
    footnoteMobileSizeClass: '',
    footnoteDesktopSizeClass: '',
    footnoteStyle: { fontFamily: 'var(--font-serif)', fontStyle: 'italic' },
    mobileSheetStyle: {
      background: 'var(--surface)',
      border: '2px solid var(--cream)',
      borderRadius: 0,
      boxShadow: 'none',
      fontFamily: 'var(--font-body)',
    },
    mobileHeaderBtnStyle: {
      height: '56px',
      minHeight: '56px',
      padding: '0 16px',
      background: 'var(--cream)',
      color: 'var(--dark-text)',
    },
    mobileHeaderBtnClass:
      'w-full flex items-center justify-between gap-[10px] border-none text-left cursor-pointer shrink-0',
    mobileChevronColor: 'var(--dark-text)',
    mobileScrollBorderTop: '2px solid var(--line)',
    desktopAsideClass: 'nc-lift fixed top-[16px] right-[16px] z-20 pointer-events-auto',
    desktopAsideStyle: {
      width: '264px',
      padding: '16px',
      '--lift-shadow': '6px',
      fontFamily: 'var(--font-body)',
    },
  },
};

function PanelRow({ spot, isMobileSheet, tabIndex, onSelectPlace }) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const pillStyle = s.levelPillStyles[spot.level] || s.levelPillStyles.Calm;
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={() => onSelectPlace?.(spot)}
      className={`${s.rowBaseClass} ${isMobileSheet ? 'min-h-[44px] py-[8px]' : 'py-[5px]'}`}
    >
      <span
        className={`${s.rowNameBaseClass} ${isMobileSheet ? s.rowNameMobileSizeClass : s.rowNameDesktopSizeClass}`}
        style={s.rowNameStyle}
      >
        {spot.place_name}
      </span>
      <span
        className={s.rowPillClass}
        style={{
          background: pillStyle.background,
          color: pillStyle.color,
          ...(isMobileSheet ? s.rowPillMobileStyle : s.rowPillDesktopStyle),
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
  const { theme } = useTheme();
  const s = STYLES[theme];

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
          className={`${s.mutedBaseClass} ${isMobileSheet ? s.mutedMobileSizeClass : s.mutedDesktopSizeClass}`}
          style={s.mutedStyle}
        >
          Popularity data not added yet
        </p>
      ) : sections.mode === 'empty_group' ? (
        <p
          className={`${s.mutedBaseClass} ${isMobileSheet ? s.mutedMobileSizeClass : s.mutedDesktopSizeClass}`}
          style={s.mutedStyle}
        >
          No places in this group yet
        </p>
      ) : (
        <>
          <div>
            <h2
              className={`${s.headingBaseClass} ${isMobileSheet ? s.headingMobileSizeClass : s.headingDesktopSizeClass}`}
              style={s.headingStyle}
            >
              {sections.busiestHeading}
            </h2>
            {sections.busiestRows.length > 0 ? (
              theme === 'brutalist' ? (
                <div className={isMobileSheet ? s.listMobileClass : 'flex flex-col gap-[4px]'}>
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
              )
            ) : (
              <p
                className={`${s.mutedBaseClass} ${isMobileSheet ? s.mutedMobileSizeClass : s.emptyTextDesktopSizeClass}`}
                style={s.mutedStyle}
              >
                {sections.busiestEmptyText}
              </p>
            )}
          </div>

          <div aria-hidden="true" style={s.dividerStyle} />

          <div>
            <h2
              className={`${s.headingBaseClass} ${isMobileSheet ? s.headingMobileSizeClass : s.headingDesktopSizeClass}`}
              style={s.headingStyle}
            >
              {sections.calmHeading}
            </h2>
            {sections.calmRows.length > 0 ? (
              theme === 'brutalist' ? (
                <div className={isMobileSheet ? s.listMobileClass : 'flex flex-col gap-[4px]'}>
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
              )
            ) : (
              <p
                className={`${s.mutedBaseClass} ${isMobileSheet ? s.mutedMobileSizeClass : s.emptyTextDesktopSizeClass}`}
                style={s.mutedStyle}
              >
                {sections.calmEmptyText}
              </p>
            )}
          </div>

          <p
            className={`${s.footnoteBaseClass} ${isMobileSheet ? s.footnoteMobileSizeClass : s.footnoteDesktopSizeClass}`}
            style={s.footnoteStyle}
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
        style={s.mobileSheetStyle}
      >
        <button
          type="button"
          tabIndex={sheetState === 'hidden' ? -1 : 0}
          onClick={() => onToggleSheetPref?.()}
          aria-expanded={sheetState === 'expanded'}
          aria-label={sheetPref === 'expanded' ? 'Collapse places sheet' : 'Expand places sheet'}
          style={s.mobileHeaderBtnStyle}
          className={s.mobileHeaderBtnClass}
        >
          {theme === 'brutalist' ? (
            sheetPref !== 'expanded' && topBusiest ? (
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
            )
          ) : (
            <span className="text-[14px] font-medium text-[#F4F4F5] truncate min-w-0">
              {mobileHeaderText}
            </span>
          )}
          <ChevronUp
            size={18}
            strokeWidth={2}
            color={s.mobileChevronColor}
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
            borderTop: s.mobileScrollBorderTop,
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
      className={s.desktopAsideClass}
      style={s.desktopAsideStyle}
    >
      {panelBody}
    </aside>
  );
}
