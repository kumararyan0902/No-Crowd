import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import {
  computeBestTime,
  findCalmerOption,
  formatHour12,
  formatWeekdayShort,
  getCrowdLevel,
  parseHour24,
} from '../utils/timeProfiles';
import {
  computeMobileCardPlacement,
  computePlaceCardLayout,
  DEFAULT_PLACE_CARD_HEIGHT,
  PLACE_CARD_WIDTH,
} from '../utils/placeCardLayout';
import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    leaderStroke: 'rgba(255, 255, 255, 0.38)',
    leaderDotFill: '#A1A1AA',
    desktopCardClass: 'fixed z-30 pointer-events-auto',
    desktopCardStyle: {
      background: 'rgba(25, 25, 29, 0.96)',
      backdropFilter: 'blur(14px)',
      WebkitBackdropFilter: 'blur(14px)',
      border: '1px solid rgba(255, 255, 255, 0.16)',
      borderRadius: '14px',
      padding: '16px',
      boxShadow: '0 18px 44px rgba(0, 0, 0, 0.58)',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    desktopTitleClass: 'text-[17px] font-semibold text-[#F4F4F5] m-0 line-clamp-2',
    desktopTitleStyle: { lineHeight: 1.28 },
    desktopStatusClass: 'text-[13.5px] text-[#A1A1AA] m-0',
    desktopStatusStyle: { marginTop: '3px', lineHeight: 1.35 },
    desktopBodyClass: 'text-[13.5px] text-[#A1A1AA]',
    desktopBodyStyle: { marginTop: '14px', lineHeight: 1.4 },
    desktopDirectionsClass:
      'inline-flex items-center justify-center no-underline bg-[#F4F4F5] hover:bg-white text-[#0E0E10] text-[13.5px] font-semibold transition-colors cursor-pointer',
    desktopDirectionsStyle: {
      borderRadius: '8px',
      padding: '8px 14px',
      lineHeight: 1.2,
    },
    mobileCardClass: 'fixed z-30 pointer-events-auto',
    mobileCardStyle: {
      background: 'rgba(25, 25, 29, 0.96)',
      backdropFilter: 'blur(14px)',
      WebkitBackdropFilter: 'blur(14px)',
      border: '1px solid rgba(255, 255, 255, 0.16)',
      borderRadius: '14px',
      boxShadow: '0 18px 44px rgba(0, 0, 0, 0.58)',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
    },
    mobileTitleClass: 'text-[17px] font-semibold text-[#F4F4F5] m-0 line-clamp-2',
    mobileTitleStyle: { lineHeight: 1.25 },
    mobileStatusClass: 'text-[14px] text-[#A1A1AA] m-0',
    mobileStatusStyle: { marginTop: '2px', lineHeight: 1.3 },
    mobileChevronColor: '#A1A1AA',
    mobileBodyClass: 'text-[14px] text-[#A1A1AA]',
    mobileBodyExtraStyle: {},
    mobileDirectionsClass:
      'inline-flex items-center justify-center no-underline bg-[#F4F4F5] hover:bg-white text-[#0E0E10] text-[14px] font-semibold min-h-[44px] min-w-[44px] px-[16px] transition-colors cursor-pointer',
    mobileDirectionsStyle: {
      borderRadius: '8px',
      lineHeight: 1.2,
    },
  },
  brutalist: {
    leaderStroke: 'var(--cream)',
    leaderDotFill: 'var(--cream)',
    desktopCardClass: 'nc-box fixed z-30 pointer-events-auto',
    desktopCardStyle: {
      padding: '20px',
      boxShadow: 'var(--shadow) var(--shadow) 0 var(--cream)',
      fontFamily: 'var(--font-body)',
    },
    desktopTitleClass: 'nc-font-display text-[20px] text-[var(--cream)] m-0',
    desktopTitleStyle: {
      fontFamily: 'var(--font-display)',
      fontWeight: 400,
      lineHeight: 1.3,
    },
    desktopStatusClass: 'text-[14px] text-[var(--muted)] m-0',
    desktopStatusStyle: { fontFamily: 'var(--font-body)', marginTop: '3px', lineHeight: 1.35 },
    desktopBodyClass: 'text-[14px] text-[var(--cream)]',
    desktopBodyStyle: { fontFamily: 'var(--font-body)', marginTop: '14px', lineHeight: 1.4 },
    desktopDirectionsClass:
      'nc-font-button nc-press nc-directions-btn inline-flex items-center justify-center no-underline cursor-pointer',
    desktopDirectionsStyle: {},
    mobileCardClass: 'nc-box fixed z-30 pointer-events-auto',
    mobileCardStyle: {
      boxShadow: 'var(--shadow) var(--shadow) 0 var(--cream)',
      fontFamily: 'var(--font-body)',
    },
    mobileTitleClass: 'nc-font-display text-[20px] text-[var(--cream)] m-0',
    mobileTitleStyle: {
      fontFamily: 'var(--font-display)',
      fontWeight: 400,
      lineHeight: 1.3,
    },
    mobileStatusClass: 'text-[14px] text-[var(--muted)] m-0',
    mobileStatusStyle: { fontFamily: 'var(--font-body)', marginTop: '2px', lineHeight: 1.3 },
    mobileChevronColor: 'var(--muted)',
    mobileBodyClass: 'text-[14px] text-[var(--cream)]',
    mobileBodyExtraStyle: {
      fontFamily: 'var(--font-body)',
      paddingBottom: '5px',
      paddingLeft: '5px',
      paddingRight: '5px',
      marginLeft: '-5px',
      marginRight: '-5px',
    },
    mobileDirectionsClass:
      'nc-font-button nc-press nc-directions-btn inline-flex items-center justify-center no-underline cursor-pointer',
    mobileDirectionsStyle: {},
  },
};

function getViewportSize() {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720 };
  }
  return { width: window.innerWidth, height: window.innerHeight };
}

function measureSidePanelRect() {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector('[aria-label="District places summary"]');
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return {
    left: r.left,
    top: r.top,
    right: r.right,
    bottom: r.bottom,
  };
}

function measureChipsBottom(viewportHeight) {
  if (typeof document === 'undefined') return viewportHeight < 500 ? 145 : 155;
  const el = document.querySelector('[role="tablist"][aria-label="Place categories"]');
  if (!el) return viewportHeight < 500 ? 145 : 155;
  return Math.round(el.getBoundingClientRect().bottom);
}

function readSafeAreaInsets() {
  if (typeof document === 'undefined') {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
  document.body.appendChild(probe);
  const cs = window.getComputedStyle(probe);
  const insets = {
    top: parseFloat(cs.paddingTop) || 0,
    right: parseFloat(cs.paddingRight) || 0,
    bottom: parseFloat(cs.paddingBottom) || 0,
    left: parseFloat(cs.paddingLeft) || 0,
  };
  document.body.removeChild(probe);
  return insets;
}

function measureMobileBottomObstacles(viewport, safeInsets) {
  if (typeof document === 'undefined') return [];
  const vh = viewport.height;
  const vw = viewport.width;
  const safeLeft = safeInsets?.left || 0;
  const safeRight = safeInsets?.right || 0;
  const safeBottom = safeInsets?.bottom || 0;
  const obstacles = [];

  const legend = document.querySelector('[aria-label="Crowd level legend"]');
  if (legend && vh >= 500) {
    const r = legend.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      obstacles.push({
        left: 12 + safeLeft,
        right: 12 + safeLeft + Math.round(r.width),
        top: vh - 12 - safeBottom - Math.round(r.height),
        bottom: vh - 12 - safeBottom,
      });
    }
  }

  const attrib = document.querySelector('.maplibregl-ctrl-attrib');
  if (attrib) {
    const r = attrib.getBoundingClientRect();
    const w = Math.max(44, Math.round(r.width || 44));
    const h = Math.max(44, Math.round(r.height || 44));
    obstacles.push({
      left: vw - 12 - safeRight - w,
      right: vw - 12 - safeRight,
      top: vh - 12 - safeBottom - h,
      bottom: vh - 12 - safeBottom,
    });
  }

  return obstacles;
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

export default function HotspotCard({
  hotspot,
  screenPoint,
  timeScoredHotspots,
  hasPopularityData,
  selectedDate,
  selectedTime,
  todayStr,
  onRequestPan,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  const cardRef = useRef(null);
  const mobileHeaderRef = useRef(null);
  const mobileBodyInnerRef = useRef(null);

  const [cardHeight, setCardHeight] = useState(DEFAULT_PLACE_CARD_HEIGHT);
  const [mobileHeights, setMobileHeights] = useState({ collapsed: 76, expanded: 186 });
  const [isMobileExpanded, setIsMobileExpanded] = useState(false);
  const [viewport, setViewport] = useState(getViewportSize);
  const [panelRect, setPanelRect] = useState(null);
  const [chipsBottom, setChipsBottom] = useState(() =>
    measureChipsBottom(getViewportSize().height)
  );
  const [safeInsets, setSafeInsets] = useState({ top: 0, right: 0, bottom: 0, left: 0 });
  const [mobileObstacles, setMobileObstacles] = useState([]);

  const hotspotKey = hotspot ? `${hotspot.id ?? ''}::${hotspot.place_name ?? ''}` : '';

  // Reset mobile accordion collapsed state whenever a new place card opens
  useEffect(() => {
    setIsMobileExpanded(false);
  }, [hotspotKey]);

  useLayoutEffect(() => {
    const updateMetrics = () => {
      const vp = getViewportSize();
      setViewport(vp);

      if (vp.width >= 1024) {
        setPanelRect(measureSidePanelRect());
        if (cardRef.current) {
          const measured = Math.round(cardRef.current.getBoundingClientRect().height);
          if (measured > 0) {
            setCardHeight((prev) => (prev === measured ? prev : measured));
          }
        }
      } else {
        const nextSafe = readSafeAreaInsets();
        setSafeInsets(nextSafe);
        setChipsBottom(measureChipsBottom(vp.height));
        setMobileObstacles(measureMobileBottomObstacles(vp, nextSafe));
        if (cardRef.current && mobileHeaderRef.current) {
          const cardStyle = window.getComputedStyle(cardRef.current);
          const padTop = parseFloat(cardStyle.paddingTop) || 0;
          const padBottom = parseFloat(cardStyle.paddingBottom) || 0;
          const borderTop = parseFloat(cardStyle.borderTopWidth) || 0;
          const borderBottom = parseFloat(cardStyle.borderBottomWidth) || 0;
          const headerH = mobileHeaderRef.current.getBoundingClientRect().height;
          const bodyH = mobileBodyInnerRef.current
            ? mobileBodyInnerRef.current.getBoundingClientRect().height
            : 0;
          const collapsedH = Math.ceil(headerH + padTop + padBottom + borderTop + borderBottom);
          const expandedH = Math.ceil(collapsedH + bodyH);
          setMobileHeights((prev) =>
            prev.collapsed === collapsedH && prev.expanded === expandedH
              ? prev
              : { collapsed: collapsedH, expanded: expandedH }
          );
        }
      }
    };

    updateMetrics();
    window.addEventListener('resize', updateMetrics);
    return () => window.removeEventListener('resize', updateMetrics);
  }, [hotspot, timeScoredHotspots, isMobileExpanded]);

  const cardCopy = useMemo(() => {
    if (!hotspot) return null;

    const hour24 = parseHour24(selectedTime);
    const weekday = formatWeekdayShort(selectedDate);
    const hourLabel = formatHour12(hour24);
    const score = Number(hotspot.timeScore ?? hotspot.crowd_score ?? 0);
    const level = hotspot.level || getCrowdLevel(score);
    const dayScore = Number(
      hotspot.dayScore ?? hotspot.crowd_score ?? hotspot.base_crowd_score ?? 40
    );

    const statusLine = `${weekday}, ${hourLabel} · ${level}`;
    const bestTimeLine = computeBestTime({
      dayScore,
      category: hotspot.category || hotspot.profileType,
      selectedDate,
      todayStr,
    });
    const calmerOptionLine = findCalmerOption(
      {
        ...hotspot,
        timeScore: score,
        level,
      },
      timeScoredHotspots,
      Boolean(hasPopularityData)
    );

    const lat = Number(hotspot.lat);
    const lng = Number(hotspot.lng);
    const directionsUrl =
      Number.isFinite(lat) && Number.isFinite(lng)
        ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
        : '#';

    return {
      statusLine,
      bestTimeLine,
      calmerOptionLine,
      directionsUrl,
    };
  }, [hotspot, selectedDate, selectedTime, todayStr, timeScoredHotspots, hasPopularityData]);

  if (!hotspot || !cardCopy || !screenPoint) return null;

  const isDesktop = viewport.width >= 1024;
  const reducedMotion = prefersReducedMotion();

  if (isDesktop) {
    const layout = computePlaceCardLayout({
      spotPoint: screenPoint,
      viewport,
      cardHeight,
      cardWidth: PLACE_CARD_WIDTH,
      panelRect,
    });

    return (
      <>
        <svg
          aria-hidden="true"
          className="fixed inset-0 w-screen h-screen pointer-events-none z-30"
          width={viewport.width}
          height={viewport.height}
          viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        >
          <polyline
            points={`${layout.dotX},${layout.dotY} ${layout.elbowX},${layout.attachY} ${layout.attachX},${layout.attachY}`}
            fill="none"
            stroke={s.leaderStroke}
            strokeWidth="1"
          />
          <circle cx={layout.dotX} cy={layout.dotY} r="4" fill={s.leaderDotFill} />
        </svg>

        <div
          ref={cardRef}
          role="region"
          data-place-card="true"
          aria-label={hotspot.place_name}
          style={{
            ...s.desktopCardStyle,
            left: `${layout.cardLeft}px`,
            top: `${layout.cardTop}px`,
            width: `${PLACE_CARD_WIDTH}px`,
          }}
          className={s.desktopCardClass}
        >
          <h3 className={s.desktopTitleClass} style={s.desktopTitleStyle}>
            {hotspot.place_name}
          </h3>

          <p className={s.desktopStatusClass} style={s.desktopStatusStyle}>
            {cardCopy.statusLine}
          </p>

          <div className={s.desktopBodyClass} style={s.desktopBodyStyle}>
            <p className="m-0">{cardCopy.bestTimeLine}</p>
            <p className="m-0" style={{ marginTop: '2px' }}>
              {cardCopy.calmerOptionLine}
            </p>
          </div>

          <div style={{ marginTop: '14px' }}>
            <a
              href={cardCopy.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={s.desktopDirectionsClass}
              style={s.desktopDirectionsStyle}
            >
              Directions
            </a>
          </div>
        </div>
      </>
    );
  }

  // Mobile & Tablet (< 1024px) Compact Card anchored next to its dot
  const isShortHeight = viewport.height < 500;
  const activeHeight = isMobileExpanded ? mobileHeights.expanded : mobileHeights.collapsed;
  const mobileLayout = computeMobileCardPlacement({
    spotPoint: screenPoint,
    viewport,
    cardHeight: activeHeight,
    chipsBottom,
    safeInsets,
    obstacleRects: mobileObstacles,
  });

  const handleToggleMobileExpand = () => {
    const nextExpanded = !isMobileExpanded;
    if (nextExpanded) {
      const nextLayout = computeMobileCardPlacement({
        spotPoint: screenPoint,
        viewport,
        cardHeight: mobileHeights.expanded,
        chipsBottom,
        safeInsets,
        obstacleRects: mobileObstacles,
      });
      if (!nextLayout.fitsWithoutPan && nextLayout.panScreenOffsetY !== 0) {
        onRequestPan?.({ dx: 0, dy: nextLayout.panScreenOffsetY, nonce: Date.now() });
      }
    }
    setIsMobileExpanded(nextExpanded);
  };

  return (
    <>
      <svg
        aria-hidden="true"
        data-mobile-leader="true"
        className="fixed inset-0 w-screen h-screen pointer-events-none z-30"
        width={viewport.width}
        height={viewport.height}
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
      >
        <line
          x1={mobileLayout.dotX}
          y1={mobileLayout.dotY}
          x2={mobileLayout.attachX}
          y2={mobileLayout.attachY}
          stroke={s.leaderStroke}
          strokeWidth="1"
        />
        <circle cx={mobileLayout.dotX} cy={mobileLayout.dotY} r="4" fill={s.leaderDotFill} />
      </svg>

      <div
        ref={cardRef}
        role="region"
        data-place-card="true"
        data-mobile-compact-card="true"
        data-card-expanded={isMobileExpanded ? 'true' : 'false'}
        aria-label={hotspot.place_name}
        style={{
          ...s.mobileCardStyle,
          padding: isShortHeight ? '10px 14px' : '12px 14px',
          left: `${mobileLayout.cardLeft}px`,
          top: `${mobileLayout.cardTop}px`,
          width: `${mobileLayout.cardWidth}px`,
        }}
        className={s.mobileCardClass}
      >
        <button
          ref={mobileHeaderRef}
          type="button"
          onClick={handleToggleMobileExpand}
          aria-expanded={isMobileExpanded}
          aria-label={
            isMobileExpanded ? 'Collapse place details' : 'Expand place details'
          }
          className="w-full min-h-[44px] flex items-center justify-between gap-[8px] bg-transparent border-none p-0 text-left cursor-pointer"
        >
          <div className="flex-1 min-w-0">
            <h3 className={s.mobileTitleClass} style={s.mobileTitleStyle}>
              {hotspot.place_name}
            </h3>
            <p className={s.mobileStatusClass} style={s.mobileStatusStyle}>
              {cardCopy.statusLine}
            </p>
          </div>

          <span
            aria-hidden="true"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0 -mr-[8px]"
          >
            <ChevronDown
              size={18}
              strokeWidth={2}
              color={s.mobileChevronColor}
              style={{
                transform: isMobileExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                transition: reducedMotion
                  ? 'none'
                  : 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)',
              }}
            />
          </span>
        </button>

        <div
          style={{
            display: 'grid',
            gridTemplateRows: isMobileExpanded ? '1fr' : '0fr',
            transition: reducedMotion
              ? 'none'
              : 'grid-template-rows 220ms cubic-bezier(0.2, 0.8, 0.2, 1)',
          }}
        >
          <div style={{ overflow: 'hidden', minHeight: 0 }}>
            <div
              ref={mobileBodyInnerRef}
              style={{
                ...s.mobileBodyExtraStyle,
                paddingTop: isShortHeight ? '8px' : '12px',
              }}
              className={s.mobileBodyClass}
            >
              <p className="m-0" style={{ lineHeight: 1.38 }}>
                {cardCopy.bestTimeLine}
              </p>
              <p className="m-0" style={{ marginTop: '2px', lineHeight: 1.38 }}>
                {cardCopy.calmerOptionLine}
              </p>

              <div style={{ marginTop: isShortHeight ? '10px' : '12px' }}>
                <a
                  href={cardCopy.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={s.mobileDirectionsClass}
                  style={s.mobileDirectionsStyle}
                >
                  Directions
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
