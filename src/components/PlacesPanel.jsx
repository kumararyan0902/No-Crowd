import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import { getTodayDateString } from '../utils/crowdScoring';
import { buildPanelSections } from '../utils/timeProfiles';
import { getStatusChipStyle } from '../utils/statusColors';
import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    levelPillStyles: {
      'Super Packed': getStatusChipStyle('Super Packed', 'minimal'),
      Busy: getStatusChipStyle('Busy', 'minimal'),
      Moderate: getStatusChipStyle('Moderate', 'minimal'),
      Calm: getStatusChipStyle('Calm', 'minimal'),
      Time: {
        background: 'rgba(255, 255, 255, 0.06)',
        color: 'var(--min-text-2)',
      },
    },
    rowBaseClass:
      'w-[calc(100%+0.75rem)] flex items-center justify-between gap-[0.5rem] px-[0.375rem] -mx-[0.375rem] rounded-[0.5rem] hover:bg-white/[0.06] text-left cursor-pointer bg-transparent border-none transition-colors',
    rowBaseDesktopClass:
      'w-[calc(100%+0.75rem)] flex items-center justify-between gap-[0.5rem] px-[0.375rem] -mx-[0.375rem] rounded-[0.5rem] hover:bg-white/[0.06] text-left cursor-pointer bg-transparent border-none transition-colors duration-150',
    rowDesktopPyClass: 'py-[0.3125rem]',
    rowNameBaseClass: 'font-normal text-[#E8E9EC] truncate min-w-0 leading-snug',
    rowNameMobileSizeClass: '',
    rowNameDesktopSizeClass: '',
    rowNameStyle: { fontSize: 'var(--min-card-row, var(--card-row))' },
    rowNameDesktopStyle: null,
    rowPillClass: '',
    rowPillMobileStyle: {
      borderRadius: '0.375rem',
      padding: '0.1875rem 0.5rem',
      fontSize: 'var(--tag-text)',
      fontWeight: 600,
      lineHeight: 1.25,
      border: 'none',
      boxShadow: 'var(--min-shadow-none)',
      flexShrink: 0,
    },
    rowPillDesktopStyle: {
      borderRadius: '0.375rem',
      padding: '0.1875rem 0.5rem',
      fontSize: 'var(--tag-text)',
      fontWeight: 600,
      lineHeight: 1.25,
      border: 'none',
      boxShadow: 'var(--min-shadow-none)',
      flexShrink: 0,
    },
    mutedBaseClass: 'text-[var(--min-text-2)] m-0 leading-snug',
    mutedMobileSizeClass: '',
    mutedDesktopSizeClass: '',
    emptyTextDesktopSizeClass: '',
    mutedStyle: { fontSize: 'var(--card-muted)' },
    emptyStyle: { fontSize: 'var(--card-empty)' },
    headingBaseClass: 'text-[var(--min-text)] m-0',
    headingMobileSizeClass: 'font-semibold mb-[0.5rem]',
    headingDesktopSizeClass: '',
    headingStyle: { fontSize: 'var(--card-heading)' },
    headingDesktopStyle: {
      fontFamily: 'var(--min-font-wordmark)',
      fontStyle: 'normal',
      fontWeight: 700,
      fontSize: '1.0625rem',
      lineHeight: 1.25,
      letterSpacing: '-0.02em',
      textAlign: 'left',
      marginBottom: '0.5rem',
    },
    listMobileClass: 'flex flex-col',
    dividerStyle: {
      height: 0,
      borderTop: '0.125rem solid rgba(255, 255, 255, 0.07)',
      margin: 'var(--card-divider-gap) 0',
    },
    dividerDesktopStyle: null,
    footnoteBaseClass: 'mb-0 text-[var(--min-text-3)]',
    footnoteMobileSizeClass: 'leading-snug',
    footnoteDesktopSizeClass: '',
    footnoteStyle: { marginTop: 'var(--card-divider-gap)', fontSize: 'var(--card-footnote)' },
    footnoteDesktopStyle: {
      fontFamily: 'var(--min-font-serif)',
      fontStyle: 'italic',
      fontWeight: 400,
      fontSize: '0.9375rem',
      lineHeight: 1.15,
      letterSpacing: '0.015em',
      textAlign: 'left',
      marginTop: 'var(--card-divider-gap)',
    },
    mobileSheetStyle: {
      '--i': 2,
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: 'var(--min-shadow-soft)',
      fontFamily: 'var(--min-font-ui)',
    },
    mobileHeaderBtnStyle: {
      height: 'var(--sheet-header-h)',
      minHeight: 'var(--sheet-header-h)',
      padding: '0 var(--sheet-pad-x)',
    },
    mobileHeaderBtnClass:
      'w-full flex items-center justify-between gap-[0.625rem] bg-transparent border-none text-left cursor-pointer shrink-0',
    mobileChevronColor: '#A3A7B0',
    mobileScrollBorderTop: '0.125rem solid rgba(255, 255, 255, 0.07)',
    mobileRowDividerColor: 'transparent',
    desktopAsideClass: 'nc-layout-panel fixed z-20 pointer-events-auto',
    desktopAsideStyle: {
      '--i': 2,
      top: 'calc(var(--edge) + var(--row-h) + var(--card-top-gap))',
      right: 'var(--edge)',
      width: 'var(--card-w)',
      padding: 'var(--card-pad)',
      borderRadius: '1rem',
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: 'var(--min-shadow-soft)',
      fontFamily: 'var(--min-font-ui)',
    },
  },
  brutalist: {
    levelPillStyles: {
      'Super Packed': getStatusChipStyle('Super Packed', 'brutalist'),
      Busy: getStatusChipStyle('Busy', 'brutalist'),
      Moderate: getStatusChipStyle('Moderate', 'brutalist'),
      Calm: getStatusChipStyle('Calm', 'brutalist'),
      Time: {
        background: 'transparent',
        color: 'var(--cream)',
        border: '1px solid var(--line)',
      },
    },
    rowBaseClass:
      'nc-panel-row w-[calc(100%+0.75rem)] flex items-center justify-between gap-[0.5rem] px-[0.375rem] -mx-[0.375rem] rounded-none text-left cursor-pointer bg-transparent border-none transition-colors',
    rowBaseDesktopClass: null,
    rowDesktopPyClass: 'py-[0.3125rem]',
    rowNameBaseClass: 'font-medium min-w-0 leading-snug',
    rowNameMobileSizeClass: '',
    rowNameDesktopSizeClass: '',
    rowNameStyle: { fontFamily: 'var(--font-body)', fontSize: 'var(--card-row)' },
    rowNameDesktopStyle: null,
    rowPillClass: 'nc-font-button',
    rowPillMobileStyle: {
      borderRadius: 0,
      padding: '0.1875rem 0.5rem',
      fontSize: 'var(--tag-text)',
      letterSpacing: '0.03125rem',
      lineHeight: 1.25,
      boxShadow: '0 0 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
      flexShrink: 0,
    },
    rowPillDesktopStyle: {
      borderRadius: 0,
      padding: '0.1875rem 0.5rem',
      fontSize: 'var(--tag-text)',
      letterSpacing: '0.03125rem',
      lineHeight: 1.25,
      boxShadow: '0 0 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
      flexShrink: 0,
    },
    mutedBaseClass: 'text-[var(--muted)] m-0 leading-snug',
    mutedMobileSizeClass: '',
    mutedDesktopSizeClass: '',
    emptyTextDesktopSizeClass: '',
    mutedStyle: { fontFamily: 'var(--font-body)', fontSize: 'var(--card-muted)' },
    emptyStyle: { fontFamily: 'var(--font-body)', fontSize: 'var(--card-empty)' },
    headingBaseClass: 'nc-font-display text-[var(--cream)] m-0 mb-[0.5rem]',
    headingMobileSizeClass: '',
    headingDesktopSizeClass: '',
    headingStyle: { fontWeight: 400, letterSpacing: '0.03125rem', fontSize: 'var(--card-heading)' },
    headingDesktopStyle: null,
    listMobileClass: 'flex flex-col',
    dividerStyle: {
      height: 0,
      borderTop: '0.125rem solid var(--line)',
      margin: 'var(--card-divider-gap) 0',
    },
    dividerDesktopStyle: null,
    footnoteBaseClass: 'mb-0 text-[var(--muted)] leading-snug',
    footnoteMobileSizeClass: '',
    footnoteDesktopSizeClass: '',
    footnoteStyle: {
      marginTop: 'var(--card-divider-gap)',
      fontFamily: 'var(--font-serif)',
      fontStyle: 'italic',
      fontSize: 'var(--card-footnote)',
    },
    footnoteDesktopStyle: null,
    mobileSheetStyle: {
      '--i': 2,
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      boxShadow: '0 0 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
      fontFamily: 'var(--font-body)',
    },
    mobileHeaderBtnStyle: {
      height: 'var(--sheet-header-h)',
      minHeight: 'var(--sheet-header-h)',
      padding: '0 var(--sheet-pad-x)',
      background: 'var(--cream)',
      color: 'var(--dark-text)',
    },
    mobileHeaderBtnClass:
      'w-full flex items-center justify-between gap-[0.625rem] border-none text-left cursor-pointer shrink-0',
    mobileChevronColor: 'var(--dark-text)',
    mobileScrollBorderTop: '0.125rem solid var(--line)',
    mobileRowDividerColor: 'var(--line)',
    desktopAsideClass: 'nc-layout-panel nc-lift fixed z-20 pointer-events-auto',
    desktopAsideStyle: {
      '--i': 2,
      top: 'calc(var(--edge) + var(--row-h) + var(--card-top-gap))',
      right: 'var(--edge)',
      width: 'var(--card-w)',
      padding: 'var(--card-pad)',
      '--lift-shadow': '0.375rem',
      fontFamily: 'var(--font-body)',
    },
  },
};

function PanelRow({ spot, isMobileSheet, tabIndex, onSelectPlace, badgeLabel }) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const pillStyle = badgeLabel
    ? s.levelPillStyles.Time
    : s.levelPillStyles[spot.level] || s.levelPillStyles.Calm;
  const rowClass = !isMobileSheet && s.rowBaseDesktopClass ? s.rowBaseDesktopClass : s.rowBaseClass;
  const rowNameStyle = !isMobileSheet && s.rowNameDesktopStyle ? s.rowNameDesktopStyle : s.rowNameStyle;
  return (
    <button
      type="button"
      tabIndex={tabIndex}
      onClick={() => onSelectPlace?.(spot)}
      className={`${rowClass} ${isMobileSheet ? 'min-h-[2.75rem] py-[0.5rem]' : s.rowDesktopPyClass}`}
    >
      <span
        className={`${s.rowNameBaseClass} ${isMobileSheet ? s.rowNameMobileSizeClass : s.rowNameDesktopSizeClass}`}
        style={rowNameStyle}
      >
        {spot.place_name}
      </span>
      <span
        data-surface=""
        className={s.rowPillClass}
        style={{
          '--i': 3,
          background: pillStyle.background,
          color: pillStyle.color,
          ...(isMobileSheet ? s.rowPillMobileStyle : s.rowPillDesktopStyle),
          ...(pillStyle.border ? { border: pillStyle.border } : {}),
        }}
      >
        {badgeLabel || spot.level}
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
  openingHoursLib = null,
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
  const [isLandscapePhone, setIsLandscapePhone] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.innerWidth >= 500 &&
      window.innerWidth < 1024 &&
      window.innerHeight < 500
  );
  const [isPhone, setIsPhone] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const sheetRef = useRef(null);
  const sheetToggleRef = useRef(null);
  const landscapeToggleRef = useRef(null);
  const sheetScrollRef = useRef(null);
  const mobileScrollId = useId();

  useEffect(() => {
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setIsMobileSheet(w < 1024);
      setIsLandscapePhone(w >= 500 && w < 1024 && h < 500);
      setIsPhone(w < 768);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const sheetState = isMobileSheet ? (isSheetHidden ? 'hidden' : sheetPref) : 'expanded';

  useLayoutEffect(() => {
    if (!isMobileSheet || sheetState !== 'collapsed') return;
    if (
      typeof document !== 'undefined' &&
      sheetScrollRef.current?.contains(document.activeElement)
    ) {
      if (isLandscapePhone) {
        landscapeToggleRef.current?.focus();
      } else {
        sheetToggleRef.current?.focus();
      }
    }
  }, [isMobileSheet, isLandscapePhone, sheetState]);

  // Keep --mobile-sheet-height and --mobile-dock-clearance synced with rendered sheet box
  // directly from PlacesPanel so desktop->phone resizes never fall back to a stale/missing dock query.
  useLayoutEffect(() => {
    if (!isMobileSheet || typeof document === 'undefined') return undefined;
    const el = sheetRef.current;
    if (!el) return undefined;

    const syncSheetMetrics = () => {
      if (window.innerWidth >= 1024) return;
      const isCompactMobile = window.innerWidth <= 767;
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 0) {
        document.documentElement.style.setProperty('--mobile-sheet-height', `${h}px`);
      }

      if (sheetState === 'hidden' || (isLandscapePhone && sheetState === 'collapsed')) {
        document.documentElement.style.setProperty(
          '--mobile-dock-clearance',
          isCompactMobile ? '12px' : 'calc(12px + env(safe-area-inset-bottom, 0px))'
        );
        return;
      }
      if (sheetState === 'collapsed') {
        document.documentElement.style.setProperty(
          '--mobile-dock-clearance',
          isCompactMobile ? '64px' : 'calc(64px + env(safe-area-inset-bottom, 0px))'
        );
        return;
      }
      const dockHeight = h > 0 ? h : 280;
      document.documentElement.style.setProperty(
        '--mobile-dock-clearance',
        `${dockHeight + 8}px`
      );
    };

    syncSheetMetrics();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => syncSheetMetrics())
        : null;
    observer?.observe(el);
    window.addEventListener('resize', syncSheetMetrics);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncSheetMetrics);
    };
  }, [isMobileSheet, isLandscapePhone, isPhone, theme, timeScoredHotspots, activeChip, hasPopularityData, sheetState]);

  const sections = useMemo(
    () =>
      buildPanelSections({
        timeScoredHotspots,
        activeChip,
        hasPopularityData,
        selectedDate,
        selectedTime,
        todayStr: getTodayDateString(),
        openingHoursLib,
      }),
    [timeScoredHotspots, activeChip, hasPopularityData, selectedDate, selectedTime, openingHoursLib]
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
              style={!isMobileSheet && s.headingDesktopStyle ? s.headingDesktopStyle : s.headingStyle}
            >
              {sections.busiestHeading}
            </h2>
            {sections.busiestRows.length > 0 ? (
              <div
                className={isMobileSheet ? s.listMobileClass : 'flex flex-col'}
                style={isMobileSheet ? undefined : { gap: 'var(--card-row-gap)' }}
              >
                {sections.busiestRows.map((spot, idx) => (
                  <div key={spot.id}>
                    {isMobileSheet && idx > 0 && (
                      <div
                        aria-hidden="true"
                        style={{ height: 0, borderTop: `1px solid ${s.mobileRowDividerColor}` }}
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
                className={s.mutedBaseClass}
                style={isMobileSheet ? s.mutedStyle : s.emptyStyle}
              >
                {sections.busiestEmptyText}
              </p>
            )}
          </div>

          {!sections.hideCalmSection && (
            <>
              <div
                aria-hidden="true"
                style={!isMobileSheet && s.dividerDesktopStyle ? s.dividerDesktopStyle : s.dividerStyle}
              />

              <div>
                <h2
                  className={`${s.headingBaseClass} ${isMobileSheet ? s.headingMobileSizeClass : s.headingDesktopSizeClass}`}
                  style={!isMobileSheet && s.headingDesktopStyle ? s.headingDesktopStyle : s.headingStyle}
                >
                  {sections.calmHeading}
                </h2>
                {sections.calmRows.length > 0 ? (
                  <div
                    className={isMobileSheet ? s.listMobileClass : 'flex flex-col'}
                    style={isMobileSheet ? undefined : { gap: 'var(--card-row-gap)' }}
                  >
                    {sections.calmRows.map((spot, idx) => (
                      <div key={spot.id}>
                        {isMobileSheet && idx > 0 && (
                          <div
                            aria-hidden="true"
                            style={{ height: 0, borderTop: `1px solid ${s.mobileRowDividerColor}` }}
                          />
                        )}
                        <PanelRow
                          spot={spot}
                          isMobileSheet={isMobileSheet}
                          tabIndex={rowTabIndex}
                          onSelectPlace={onSelectPlace}
                          badgeLabel={sections.isGoLaterFallback ? spot.nextCalmerTime : null}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p
                    className={s.mutedBaseClass}
                    style={isMobileSheet ? s.mutedStyle : s.emptyStyle}
                  >
                    {sections.calmEmptyText}
                  </p>
                )}
              </div>
            </>
          )}

          <p
            className={`${s.footnoteBaseClass} ${isMobileSheet ? s.footnoteMobileSizeClass : s.footnoteDesktopSizeClass}`}
            style={!isMobileSheet && s.footnoteDesktopStyle ? s.footnoteDesktopStyle : s.footnoteStyle}
          >
            Expected, not a live count
          </p>
        </>
      )}
    </>
  );

  if (isMobileSheet) {
    const isLandscapeClosed = isLandscapePhone && sheetState === 'collapsed';
    const isAsideHidden = sheetState === 'hidden' || isLandscapeClosed;
    return (
      <>
        {isLandscapeClosed && (
          <button
            ref={landscapeToggleRef}
            type="button"
            data-landscape-places-toggle="true"
            data-surface=""
            onClick={() => onToggleSheetPref?.()}
            aria-expanded={false}
            aria-label="Open popular places"
            title="Popular places"
            className="fixed z-20 pointer-events-auto flex items-center justify-center cursor-pointer"
            style={{
              right: 'max(var(--edge), env(safe-area-inset-right, 0px))',
              bottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
              width: '44px',
              height: '44px',
              minWidth: '44px',
              minHeight: '44px',
              padding: 0,
              ...(theme === 'brutalist'
                ? {
                    background: 'var(--surface)',
                    border: '0.125rem solid var(--cream)',
                    borderRadius: 0,
                    color: 'var(--cream)',
                    boxShadow: '0.1875rem 0.1875rem 0 0 var(--cream)',
                  }
                : {
                    background: 'var(--min-control-bg)',
                    border: '1px solid var(--min-control-border)',
                    borderRadius: '9999px',
                    color: 'var(--min-text)',
                    boxShadow: 'var(--min-control-shadow)',
                  }),
            }}
          >
            <ChevronUp size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        )}

        <aside
          ref={sheetRef}
          data-surface="side-card"
          aria-label="District places summary"
          aria-hidden={isAsideHidden}
          inert={isAsideHidden}
          data-mobile-bottom-dock="sheet"
          data-sheet-state={sheetState}
          data-sheet-pref={sheetPref}
          className="nc-layout-panel mobile-sheet-panel fixed z-20 pointer-events-auto flex flex-col overflow-hidden"
          style={s.mobileSheetStyle}
        >
          <button
            ref={sheetToggleRef}
            type="button"
            tabIndex={isAsideHidden ? -1 : 0}
            onClick={() => {
              onToggleSheetPref?.();
              if (isLandscapePhone && sheetState === 'expanded') {
                requestAnimationFrame(() => landscapeToggleRef.current?.focus());
              }
            }}
            aria-expanded={sheetState === 'expanded'}
            aria-controls={mobileScrollId}
            aria-label={sheetPref === 'expanded' ? 'Collapse places sheet' : 'Expand places sheet'}
            style={s.mobileHeaderBtnStyle}
            className={s.mobileHeaderBtnClass}
          >
          {theme === 'brutalist' ? (
            sheetPref !== 'expanded' && topBusiest ? (
              <span
                className="nc-font-button text-[0.875rem] flex items-center min-w-0"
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
                className="nc-font-button text-[0.875rem] truncate min-w-0"
                style={{ color: 'var(--dark-text)' }}
              >
                {mobileHeaderText}
              </span>
            )
          ) : (
            <span className="text-[0.875rem] font-medium text-[#F4F4F5] truncate min-w-0">
              {mobileHeaderText}
            </span>
          )}
          <ChevronUp
            size={18}
            strokeWidth={2}
            color={s.mobileChevronColor}
            aria-hidden="true"
            style={{
              width: '1.125rem',
              height: '1.125rem',
              flexShrink: 0,
              transform: sheetPref === 'expanded' ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: 'transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1)',
            }}
          />
        </button>

        <div
          ref={sheetScrollRef}
          id={mobileScrollId}
          aria-hidden={sheetState === 'collapsed'}
          inert={sheetState === 'collapsed'}
          className="mobile-sheet-scroll overflow-y-auto px-[1rem] pb-[1rem]"
          style={{
            overscrollBehavior: 'contain',
            borderTop: s.mobileScrollBorderTop,
            paddingTop: '0.75rem',
          }}
        >
          {panelBody}
        </div>
      </aside>
      </>
    );
  }

  return (
    <aside
      data-surface="side-card"
      aria-label="District places summary"
      className={s.desktopAsideClass}
      style={s.desktopAsideStyle}
    >
      {panelBody}
    </aside>
  );
}
