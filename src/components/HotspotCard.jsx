import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, CornerUpRight, Sparkles } from 'lucide-react';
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
    leaderDotFill: '#A3A7B0',
    tagStyles: {
      'Super Packed': {
        background: 'var(--min-tag-super-packed-bg)',
        color: 'var(--min-tag-super-packed-text)',
      },
      Busy: {
        background: 'var(--min-tag-busy-bg)',
        color: 'var(--min-tag-busy-text)',
      },
      Moderate: {
        background: 'var(--min-tag-moderate-bg)',
        color: 'var(--min-tag-moderate-text)',
      },
      Calm: {
        background: 'var(--min-tag-calm-bg)',
        color: 'var(--min-tag-calm-text)',
      },
      Closed: {
        background: 'rgba(255, 255, 255, 0.08)',
        color: 'var(--min-text-2)',
      },
    },
    desktopCardClass: 'nc-layout-place-card fixed z-30 pointer-events-auto',
    desktopCardStyle: {
      '--i': 2,
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '1rem',
      padding: 'var(--place-card-pad)',
      boxShadow: 'var(--min-shadow-soft)',
      fontFamily: 'var(--min-font-ui)',
    },
    desktopTitleClass: 'text-[var(--min-text)] m-0',
    desktopTitleStyle: {
      fontFamily: 'var(--min-font-wordmark)',
      fontStyle: 'normal',
      fontWeight: 700,
      fontSize: 'var(--place-title)',
      lineHeight: 1.15,
      letterSpacing: '-0.02em',
      textAlign: 'center',
    },
    desktopTagStyle: {
      '--i': 3,
      display: 'flex',
      alignItems: 'center',
      width: 'fit-content',
      maxWidth: '100%',
      marginTop: '0.5rem',
      marginLeft: 'auto',
      marginRight: 'auto',
      borderRadius: '0.375rem',
      padding: '0.25rem 0.625rem',
      fontSize: 'var(--place-meta)',
      fontWeight: 600,
      letterSpacing: '0.05em',
      fontVariantNumeric: 'tabular-nums',
      lineHeight: 1.2,
      border: '0.125rem solid transparent',
      boxShadow: 'var(--min-shadow-none)',
    },
    detailStackStyle: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: '0.5rem',
      marginTop: '1rem',
    },
    desktopDetailStackStyle: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'stretch',
      gap: '0.4375rem',
      marginTop: '0.8125rem',
    },
    detailBoxStyle: {
      '--i': 3,
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.5rem',
      width: 'fit-content',
      maxWidth: '100%',
      background: 'rgba(255, 255, 255, 0.03)',
      border: '1px solid rgba(255, 255, 255, 0.12)',
      borderRadius: '0.5rem',
      padding: 'calc(0.5rem + var(--min-border-comp, 0px)) calc(0.75rem + var(--min-border-comp, 0px))',
      fontSize: 'var(--box-text)',
      fontWeight: 400,
      lineHeight: 1.35,
      color: '#E8E9EC',
      fontFamily: 'var(--min-font-ui)',
      boxShadow: 'var(--min-shadow-none)',
    },
    desktopDetailBoxStyle: {
      '--i': 3,
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.5rem',
      width: '100%',
      maxWidth: '100%',
      background: 'rgba(255, 255, 255, 0.03)',
      border: '1px solid rgba(255, 255, 255, 0.12)',
      borderRadius: '0.5rem',
      padding: 'calc(0.5rem + var(--min-border-comp, 0px)) calc(0.75rem + var(--min-border-comp, 0px))',
      fontSize: 'var(--box-text)',
      fontWeight: 400,
      lineHeight: 1.35,
      color: '#E8E9EC',
      fontFamily: 'var(--min-font-ui)',
      boxShadow: 'var(--min-shadow-none)',
    },
    detailIconColor: '#A3A7B0',
    detailIconStroke: 1.75,
    desktopDirectionsWrapStyle: { marginTop: '1rem' },
    desktopDirectionsClass:
      'inline-flex items-center justify-center gap-[0.5rem] no-underline bg-[#F4F4F5] hover:bg-white text-[#0B0C0F] font-semibold transition-colors cursor-pointer',
    desktopDirectionsStyle: {
      '--i': 3,
      width: '100%',
      borderRadius: '0.625rem',
      height: '2.75rem',
      padding: '0 1.25rem',
      fontSize: 'var(--button-text)',
      lineHeight: 1,
      boxShadow: 'var(--min-shadow-none)',
    },
    directionsIconSize: 16,
    iconRemSize: '1rem',
    mobileCardClass: 'nc-layout-place-card fixed z-30 pointer-events-auto',
    mobileCardStyle: {
      '--i': 2,
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '1rem',
      boxShadow: 'var(--min-shadow-soft)',
      fontFamily: 'var(--min-font-ui)',
    },
    mobilePadCompensation: 'var(--min-border-comp, 0px)',
    mobileTitleClass: 'font-semibold text-[var(--min-text)] m-0',
    mobileTitleStyle: { fontSize: 'var(--place-title)', letterSpacing: '-0.01em', lineHeight: 1.2 },
    mobileTagStyle: {
      '--i': 3,
      display: 'inline-flex',
      alignItems: 'center',
      width: 'fit-content',
      maxWidth: '100%',
      marginTop: '0.375rem',
      borderRadius: '0.375rem',
      padding: '0.25rem 0.625rem',
      fontSize: 'var(--place-meta)',
      fontWeight: 600,
      lineHeight: 1.2,
      border: '0.125rem solid transparent',
      boxShadow: 'var(--min-shadow-none)',
    },
    mobileChevronColor: '#A3A7B0',
    mobileBodyExtraStyle: {
      fontFamily: 'var(--min-font-ui)',
      paddingBottom: '0.3125rem',
      paddingLeft: '0.3125rem',
      paddingRight: '0.3125rem',
      marginLeft: '-0.3125rem',
      marginRight: '-0.3125rem',
    },
    mobileDirectionsClass:
      'inline-flex items-center justify-center gap-[0.5rem] no-underline bg-[#F4F4F5] hover:bg-white text-[#0B0C0F] font-semibold min-h-[2.75rem] h-[2.75rem] min-w-[2.75rem] px-[1.25rem] transition-colors cursor-pointer',
    mobileDirectionsStyle: {
      '--i': 3,
      borderRadius: '0.625rem',
      fontSize: 'var(--button-text)',
      lineHeight: 1,
      boxShadow: 'var(--min-shadow-none)',
    },
    reportDividerStyle: {
      height: 0,
      borderTop: '1px solid rgba(255, 255, 255, 0.08)',
      marginTop: '0.875rem',
      paddingTop: '0.75rem',
    },
    reportHeadingStyle: {
      fontFamily: 'var(--min-font-ui)',
      fontSize: '0.78125rem',
      fontWeight: 600,
      lineHeight: 1.3,
      color: 'var(--min-text)',
      margin: '0 0 0.5rem 0',
    },
    reportBtnBaseStyle: {
      borderRadius: '0.5rem',
      fontFamily: 'var(--min-font-ui)',
      fontSize: '0.75rem',
      fontWeight: 600,
      lineHeight: 1,
      border: '1px solid rgba(255, 255, 255, 0.14)',
      padding: '0 0.5rem',
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      transition: 'opacity 140ms ease, filter 140ms ease',
    },
    reportBtnLevelStyles: {
      Calm: {
        background: 'var(--min-tag-calm-bg)',
        color: 'var(--min-tag-calm-text)',
        borderColor: 'rgba(94, 221, 168, 0.3)',
      },
      Moderate: {
        background: 'var(--min-tag-moderate-bg)',
        color: 'var(--min-tag-moderate-text)',
        borderColor: 'rgba(234, 185, 58, 0.3)',
      },
      Busy: {
        background: 'var(--min-tag-busy-bg)',
        color: 'var(--min-tag-busy-text)',
        borderColor: 'rgba(255, 107, 134, 0.3)',
      },
    },
    reportNoteStyle: {
      fontFamily: 'var(--min-font-ui)',
      fontSize: '0.6875rem',
      fontWeight: 400,
      lineHeight: 1.35,
      color: 'var(--min-text-2)',
      margin: '0.5rem 0 0 0',
    },
    reportSavedColor: 'var(--min-tag-calm-text)',
    reportErrorColor: 'var(--min-tag-busy-text)',
  },
  brutalist: {
    leaderStroke: 'var(--cream)',
    leaderDotFill: 'var(--cream)',
    tagStyles: {
      'Super Packed': {
        background: 'rgba(255, 92, 92, 0.14)',
        border: '0.125rem solid var(--super-packed)',
        color: 'var(--super-packed)',
      },
      Busy: {
        background: 'rgba(232, 121, 249, 0.12)',
        border: '0.125rem solid var(--busy)',
        color: 'var(--busy)',
      },
      Moderate: {
        background: 'rgba(165, 180, 252, 0.12)',
        border: '0.125rem solid var(--moderate)',
        color: 'var(--moderate)',
      },
      Calm: {
        background: 'rgba(134, 239, 172, 0.12)',
        border: '0.125rem solid var(--calm)',
        color: 'var(--calm)',
      },
      Closed: {
        background: 'rgba(92, 88, 79, 0.2)',
        border: '0.125rem solid var(--line)',
        color: 'var(--muted)',
      },
    },
    desktopCardClass: 'nc-layout-place-card nc-box fixed z-30 pointer-events-auto',
    desktopCardStyle: {
      '--i': 2,
      padding: 'var(--place-card-pad)',
      boxShadow: 'var(--shadow) var(--shadow) 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
      fontFamily: 'var(--font-body)',
    },
    desktopTitleClass: 'font-bold text-[var(--cream)] m-0',
    desktopTitleStyle: {
      fontFamily: 'var(--font-body)',
      fontSize: 'var(--place-title)',
      fontWeight: 700,
      letterSpacing: 0,
      textTransform: 'none',
      lineHeight: 1.2,
    },
    desktopTagStyle: {
      '--i': 3,
      display: 'inline-flex',
      alignItems: 'center',
      width: 'fit-content',
      maxWidth: '100%',
      marginTop: '0.625rem',
      borderRadius: 0,
      padding: '0.25rem 0.625rem',
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--place-meta)',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
      lineHeight: 1.2,
      boxShadow: '0 0 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
    },
    detailStackStyle: {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: '0.5rem',
      marginTop: '1rem',
    },
    detailBoxStyle: {
      '--i': 3,
      display: 'inline-flex',
      alignItems: 'center',
      gap: '0.5rem',
      width: 'fit-content',
      maxWidth: '100%',
      background: 'transparent',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      padding: '0.5rem 0.75rem',
      fontFamily: 'var(--font-body)',
      fontSize: 'var(--box-text)',
      fontWeight: 500,
      textTransform: 'none',
      letterSpacing: 0,
      lineHeight: 1.35,
      color: 'var(--cream)',
      boxShadow: '0 0 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
    },
    detailIconColor: 'var(--cream)',
    detailIconStroke: 2,
    desktopDirectionsWrapStyle: { marginTop: '1.25rem' },
    desktopDirectionsClass:
      'nc-font-button nc-press nc-directions-btn inline-flex items-center justify-center gap-[0.5rem] no-underline cursor-pointer',
    desktopDirectionsStyle: { '--i': 3, fontWeight: 600 },
    directionsIconSize: 16,
    iconRemSize: '1rem',
    mobileCardClass: 'nc-layout-place-card nc-box fixed z-30 pointer-events-auto',
    mobileCardStyle: {
      '--i': 2,
      boxShadow: 'var(--shadow) var(--shadow) 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
      fontFamily: 'var(--font-body)',
    },
    mobilePadCompensation: '0px',
    mobileTitleClass: 'font-bold text-[var(--cream)] m-0',
    mobileTitleStyle: {
      fontFamily: 'var(--font-body)',
      fontSize: 'var(--place-title)',
      fontWeight: 700,
      letterSpacing: 0,
      textTransform: 'none',
      lineHeight: 1.2,
    },
    mobileTagStyle: {
      '--i': 3,
      display: 'inline-flex',
      alignItems: 'center',
      width: 'fit-content',
      maxWidth: '100%',
      marginTop: '0.375rem',
      borderRadius: 0,
      padding: '0.25rem 0.625rem',
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--place-meta)',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
      lineHeight: 1.2,
      boxShadow: '0 0 0 0 var(--cream), 0 0 0 0 rgba(0, 0, 0, 0)',
    },
    mobileChevronColor: 'var(--muted)',
    mobileBodyExtraStyle: {
      fontFamily: 'var(--font-body)',
      paddingBottom: '0.3125rem',
      paddingLeft: '0.3125rem',
      paddingRight: '0.3125rem',
      marginLeft: '-0.3125rem',
      marginRight: '-0.3125rem',
    },
    mobileDirectionsClass:
      'nc-font-button nc-press nc-directions-btn inline-flex items-center justify-center gap-[0.5rem] no-underline cursor-pointer',
    mobileDirectionsStyle: { '--i': 3, fontWeight: 600 },
    reportDividerStyle: {
      height: 0,
      borderTop: '0.125rem solid var(--line)',
      marginTop: '0.875rem',
      paddingTop: '0.75rem',
    },
    reportHeadingStyle: {
      fontFamily: 'var(--font-body)',
      fontSize: '0.78125rem',
      fontWeight: 700,
      lineHeight: 1.3,
      color: 'var(--cream)',
      margin: '0 0 0.5rem 0',
    },
    reportBtnBaseStyle: {
      borderRadius: 0,
      fontFamily: 'var(--font-mono)',
      fontSize: '0.6875rem',
      fontWeight: 700,
      textTransform: 'uppercase',
      letterSpacing: '0.04em',
      lineHeight: 1,
      background: 'transparent',
      border: '0.125rem solid var(--cream)',
      padding: '0 0.4375rem',
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      transition: 'opacity 100ms ease',
    },
    reportBtnLevelStyles: {
      Calm: {
        borderColor: 'var(--calm)',
        color: 'var(--calm)',
      },
      Moderate: {
        borderColor: 'var(--moderate)',
        color: 'var(--moderate)',
      },
      Busy: {
        borderColor: 'var(--busy)',
        color: 'var(--busy)',
      },
    },
    reportNoteStyle: {
      fontFamily: 'var(--font-body)',
      fontSize: '0.6875rem',
      fontWeight: 400,
      lineHeight: 1.35,
      color: 'var(--muted)',
      margin: '0.5rem 0 0 0',
    },
    reportSavedColor: 'var(--calm)',
    reportErrorColor: 'var(--cream)',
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

function measureChipsBottom(viewportHeight, viewportWidth = 1280) {
  if (typeof document === 'undefined') return viewportHeight < 500 ? 112 : 120;
  if (viewportWidth < 1024) {
    const mobileBar = document.querySelector('[data-mobile-top-bar="true"]');
    if (mobileBar) {
      const r = mobileBar.getBoundingClientRect();
      if (r.height > 0) return Math.round(r.bottom);
    }
    return viewportHeight < 500 ? 112 : 118;
  }
  const el = document.querySelector('[role="tablist"][aria-label="Place categories"]');
  if (el) {
    const r = el.getBoundingClientRect();
    if (r.height > 0) return Math.round(r.bottom);
  }
  const bar = document.querySelector('[data-district-top-bar="true"]');
  if (bar) {
    const r = bar.getBoundingClientRect();
    if (r.height > 0) return Math.round(r.bottom);
  }
  return 120;
}

function readRectIfVisible(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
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

function measureMobileObstacles(viewport) {
  if (typeof document === 'undefined') {
    return { top: [], bottom: [] };
  }
  const top = [];
  const bottom = [];

  const suggestRect = readRectIfVisible(document.querySelector('[data-district-suggest-btn="true"]'));
  if (suggestRect && suggestRect.bottom < viewport.height * 0.55) {
    top.push(suggestRect);
  }

  // Covers legend pill, Live road traffic © TomTom badge, and inline ThemeSlider together.
  const bottomControls = readRectIfVisible(document.querySelector('.mobile-bottom-controls'));
  if (bottomControls) {
    bottom.push(bottomControls);
  }

  const legendRect = readRectIfVisible(document.querySelector('[aria-label^="Crowd level legend"]'));
  if (legendRect) {
    bottom.push(legendRect);
  }

  const trafficRect = readRectIfVisible(document.querySelector('[data-traffic-legend="true"]'));
  if (trafficRect) {
    bottom.push(trafficRect);
  }

  const switchRect = readRectIfVisible(document.querySelector('[role="switch"]'));
  if (switchRect && switchRect.top > viewport.height * 0.5) {
    bottom.push(switchRect);
  }

  const sheetRect = readRectIfVisible(document.querySelector('[aria-label="District places summary"]'));
  if (sheetRect && sheetRect.top > viewport.height * 0.35) {
    bottom.push(sheetRect);
  }

  return { top, bottom };
}

function measureDesktopBottomBound(viewport) {
  if (typeof document === 'undefined') return viewport.height - 16;
  let bound = viewport.height - 16;
  for (const sel of [
    '[data-place-search-desktop="true"]',
    '.mobile-bottom-controls',
    '[data-district-suggest-btn="true"]',
  ]) {
    const r = readRectIfVisible(document.querySelector(sel));
    if (r && r.top > viewport.height * 0.6) {
      bound = Math.min(bound, Math.floor(r.top) - 12);
    }
  }
  return bound;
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
  openingHoursLib = null,
  onRequestPan,
  onOpenSuggest,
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
  const [chipsBottom, setChipsBottom] = useState(() => {
    const vp = getViewportSize();
    return measureChipsBottom(vp.height, vp.width);
  });
  const [safeInsets, setSafeInsets] = useState({ top: 0, right: 0, bottom: 0, left: 0 });
  const [mobileObstacles, setMobileObstacles] = useState([]);
  const [mobileTopObstacles, setMobileTopObstacles] = useState([]);
  const [desktopBottomBound, setDesktopBottomBound] = useState(() => getViewportSize().height - 16);

  const hotspotKey = hotspot ? `${hotspot.id ?? ''}::${hotspot.place_name ?? ''}` : '';
  const hasScreenPoint = Boolean(screenPoint);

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
        setDesktopBottomBound(measureDesktopBottomBound(vp));
        setChipsBottom(measureChipsBottom(vp.height, vp.width));
        setMobileObstacles([]);
        setMobileTopObstacles([]);
        if (cardRef.current) {
          const measured = Math.round(cardRef.current.scrollHeight || cardRef.current.getBoundingClientRect().height);
          if (measured > 0) {
            setCardHeight((prev) => (prev === measured ? prev : measured));
          }
        }
      } else {
        const nextSafe = readSafeAreaInsets();
        setSafeInsets(nextSafe);
        setChipsBottom(measureChipsBottom(vp.height, vp.width));
        const obs = measureMobileObstacles(vp);
        setMobileObstacles(obs.bottom);
        setMobileTopObstacles(obs.top);
        if (cardRef.current && mobileHeaderRef.current) {
          const cardStyle = window.getComputedStyle(cardRef.current);
          const padTop = parseFloat(cardStyle.paddingTop) || 0;
          const padBottom = parseFloat(cardStyle.paddingBottom) || 0;
          const borderTop = parseFloat(cardStyle.borderTopWidth) || 0;
          const borderBottom = parseFloat(cardStyle.borderBottomWidth) || 0;
          const headerH = mobileHeaderRef.current.getBoundingClientRect().height;
          const bodyH = mobileBodyInnerRef.current
            ? Math.max(
                mobileBodyInnerRef.current.scrollHeight,
                mobileBodyInnerRef.current.getBoundingClientRect().height
              )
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
    window.addEventListener('orientationchange', updateMetrics);

    let observer = null;
    if (typeof ResizeObserver !== 'undefined' && typeof document !== 'undefined') {
      observer = new ResizeObserver(updateMetrics);
      for (const sel of [
        '.mobile-bottom-controls',
        '[data-mobile-top-bar="true"]',
        '[data-district-top-bar="true"]',
        '[data-district-suggest-btn="true"]',
      ]) {
        const el = document.querySelector(sel);
        if (el) observer.observe(el);
      }
    }

    return () => {
      window.removeEventListener('resize', updateMetrics);
      window.removeEventListener('orientationchange', updateMetrics);
      observer?.disconnect();
    };
  }, [hotspot, hasScreenPoint, theme, timeScoredHotspots, isMobileExpanded, openingHoursLib, viewport.width]);

  const cardCopy = useMemo(() => {
    if (!hotspot) return null;

    const lat = Number(hotspot.lat);
    const lng = Number(hotspot.lng);
    const directionsUrl =
      Number.isFinite(lat) && Number.isFinite(lng)
        ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
        : '#';

    if (hotspot.isClosed) {
      return {
        isClosed: true,
        level: 'Closed',
        statusLine: 'Closed at this time',
        bestTimeBoxText: null,
        altBoxText: null,
        directionsUrl,
      };
    }

    const hour24 = parseHour24(selectedTime);
    const weekday = formatWeekdayShort(selectedDate);
    const hourLabel = formatHour12(hour24);
    const score = Number(hotspot.timeScore ?? hotspot.crowd_score ?? 0);
    const level = hotspot.level || getCrowdLevel(score);
    const dayScore = Number(
      hotspot.dayScore ?? hotspot.crowd_score ?? hotspot.base_crowd_score ?? 40
    );

    const statusLine = `${weekday}, ${hourLabel} · ${String(level).toUpperCase()}`;
    const rawBestTime = computeBestTime({
      dayScore,
      category: hotspot.category || hotspot.profileType,
      selectedDate,
      todayStr,
      openingHours: hotspot.opening_hours,
      openingHoursLib,
      isMegaEventVenue: Boolean(hotspot.megaEvent?.isSuperPacked),
    });
    const bestTimeWindow = rawBestTime.includes(': ')
      ? rawBestTime.split(': ').slice(1).join(': ')
      : rawBestTime;
    const bestTimeBoxText =
      level === 'Calm' && !(hotspot.opening_hours && openingHoursLib)
        ? 'Best time: any time'
        : `Best time: ${bestTimeWindow}`;

    const calmerOptionLine = findCalmerOption(
      {
        ...hotspot,
        timeScore: score,
        level,
      },
      timeScoredHotspots,
      Boolean(hasPopularityData)
    );
    let altBoxText = null;
    if (level === 'Calm') {
      altBoxText = 'Already a calm choice';
    } else if (calmerOptionLine.startsWith('Calmer option: ')) {
      const candidate = calmerOptionLine.slice('Calmer option: '.length).trim();
      if (candidate && candidate !== 'not available yet' && candidate !== 'none nearby') {
        altBoxText = `Alternative: ${candidate}`;
      }
    }

    return {
      isClosed: false,
      level,
      statusLine,
      bestTimeBoxText,
      altBoxText,
      directionsUrl,
    };
  }, [hotspot, selectedDate, selectedTime, todayStr, timeScoredHotspots, hasPopularityData, openingHoursLib]);

  if (!hotspot || !cardCopy || !screenPoint) return null;

  const isDesktop = viewport.width >= 1024;
  const reducedMotion = prefersReducedMotion();
  const activeTagStyle = s.tagStyles?.[cardCopy.level] || s.tagStyles?.Calm || {};

  const reportSection = (
    <div
      data-suggest-section="true"
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ ...s.reportDividerStyle, height: 'auto' }}
    >
      <button
        type="button"
        data-card-suggest-btn="true"
        onClick={(e) => onOpenSuggest?.(hotspot, e.currentTarget)}
        style={{
          ...s.reportBtnBaseStyle,
          width: '100%',
          minHeight: isDesktop ? '2.25rem' : '2.75rem',
          fontSize: '0.8125rem',
          cursor: 'pointer',
        }}
      >
        Suggest
      </button>
    </div>
  );

  if (isDesktop) {
    const effectiveCardWidth =
      viewport.width >= 768 ? PLACE_CARD_WIDTH * 0.9 : PLACE_CARD_WIDTH;
    const layout = computePlaceCardLayout({
      spotPoint: screenPoint,
      viewport,
      cardHeight,
      cardWidth: effectiveCardWidth,
      panelRect,
      topBound: Math.max(16, chipsBottom + 12),
      bottomBound: desktopBottomBound,
    });

    return (
      <>
        <svg
          key="desktop-leader"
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
          key="desktop-place-card"
          ref={cardRef}
          role="region"
          data-place-card="true"
          data-surface=""
          aria-label={hotspot.place_name}
          style={{
            ...s.desktopCardStyle,
            left: `${layout.cardLeft}px`,
            top: `${layout.cardTop}px`,
            width: 'var(--place-card-w)',
            maxHeight: `${layout.cardMaxHeight}px`,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
          }}
          className={s.desktopCardClass}
        >
          <h3 className={s.desktopTitleClass} style={s.desktopTitleStyle}>
            {hotspot.place_name}
          </h3>

          <span data-surface="" style={{ ...s.desktopTagStyle, ...activeTagStyle }}>
            {cardCopy.statusLine}
          </span>

          {!cardCopy.isClosed && (
            <div style={s.desktopDetailStackStyle || s.detailStackStyle}>
              <div data-surface="" data-detail-box="true" style={s.desktopDetailBoxStyle || s.detailBoxStyle}>
                <Check
                  size={16}
                  strokeWidth={s.detailIconStroke}
                  color={s.detailIconColor}
                  style={s.iconRemSize ? { width: s.iconRemSize, height: s.iconRemSize } : undefined}
                  className="shrink-0"
                  aria-hidden="true"
                />
                <span>{cardCopy.bestTimeBoxText}</span>
              </div>
              {cardCopy.altBoxText && (
                <div data-surface="" data-detail-box="true" style={s.desktopDetailBoxStyle || s.detailBoxStyle}>
                  <Sparkles
                    size={16}
                    strokeWidth={s.detailIconStroke}
                    color={s.detailIconColor}
                    style={s.iconRemSize ? { width: s.iconRemSize, height: s.iconRemSize } : undefined}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <span>{cardCopy.altBoxText}</span>
                </div>
              )}
            </div>
          )}

          <div style={s.desktopDirectionsWrapStyle}>
            <a
              href={cardCopy.directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-surface=""
              className={s.desktopDirectionsClass}
              style={s.desktopDirectionsStyle}
            >
              <CornerUpRight
                size={s.directionsIconSize}
                strokeWidth={2}
                style={s.iconRemSize ? { width: s.iconRemSize, height: s.iconRemSize } : undefined}
                className="shrink-0"
                aria-hidden="true"
              />
              <span>Directions</span>
            </a>
          </div>
          {reportSection}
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
    topObstacleRects: mobileTopObstacles,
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
        topObstacleRects: mobileTopObstacles,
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
        key="mobile-leader"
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
        key="mobile-place-card"
        ref={cardRef}
        role="region"
        data-place-card="true"
        data-mobile-compact-card="true"
        data-surface=""
        data-card-expanded={isMobileExpanded ? 'true' : 'false'}
        aria-label={hotspot.place_name}
        style={{
          ...s.mobileCardStyle,
          padding: isShortHeight
            ? `calc(0.625rem + ${s.mobilePadCompensation}) calc(0.875rem + ${s.mobilePadCompensation})`
            : `calc(0.75rem + ${s.mobilePadCompensation}) calc(0.875rem + ${s.mobilePadCompensation})`,
          left: `${mobileLayout.cardLeft}px`,
          top: `${mobileLayout.cardTop}px`,
          width: `${mobileLayout.cardWidth}px`,
          maxHeight: `${mobileLayout.cardMaxHeight}px`,
          overflowY: 'auto',
          overscrollBehavior: 'contain',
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
          className="w-full min-h-[2.75rem] flex items-center justify-between gap-[0.5rem] bg-transparent border-none p-0 text-left cursor-pointer"
        >
          <div className="flex-1 min-w-0">
            <h3
              className={s.mobileTitleClass}
              style={{
                ...s.mobileTitleStyle,
                ...(isMobileExpanded
                  ? {
                      whiteSpace: 'normal',
                      overflow: 'visible',
                      textOverflow: 'clip',
                    }
                  : {
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }),
              }}
            >
              {hotspot.place_name}
            </h3>
            <span data-surface="" style={{ ...s.mobileTagStyle, ...activeTagStyle }}>
              {cardCopy.statusLine}
            </span>
          </div>

          <span
            aria-hidden="true"
            className="min-w-[2.75rem] min-h-[2.75rem] flex items-center justify-center shrink-0 -mr-[0.5rem]"
          >
            <ChevronDown
              size={18}
              strokeWidth={2}
              color={s.mobileChevronColor}
              style={{
                width: '1.125rem',
                height: '1.125rem',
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
                paddingTop: isShortHeight ? '0.5rem' : '0.75rem',
              }}
            >
              {!cardCopy.isClosed && (
                <div style={{ ...s.detailStackStyle, marginTop: 0 }}>
                  <div data-surface="" data-detail-box="true" style={s.detailBoxStyle}>
                    <Check
                      size={16}
                      strokeWidth={s.detailIconStroke}
                      color={s.detailIconColor}
                      style={s.iconRemSize ? { width: s.iconRemSize, height: s.iconRemSize } : undefined}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                    <span>{cardCopy.bestTimeBoxText}</span>
                  </div>
                  {cardCopy.altBoxText && (
                    <div data-surface="" data-detail-box="true" style={s.detailBoxStyle}>
                      <Sparkles
                        size={16}
                        strokeWidth={s.detailIconStroke}
                        color={s.detailIconColor}
                        style={s.iconRemSize ? { width: s.iconRemSize, height: s.iconRemSize } : undefined}
                        className="shrink-0"
                        aria-hidden="true"
                      />
                      <span>{cardCopy.altBoxText}</span>
                    </div>
                  )}
                </div>
              )}

              <div style={{ marginTop: cardCopy.isClosed ? 0 : isShortHeight ? '0.625rem' : '0.875rem' }}>
                <a
                  href={cardCopy.directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-surface=""
                  className={s.mobileDirectionsClass}
                  style={s.mobileDirectionsStyle}
                >
                  <CornerUpRight
                    size={s.directionsIconSize}
                    strokeWidth={2}
                    style={s.iconRemSize ? { width: s.iconRemSize, height: s.iconRemSize } : undefined}
                    className="shrink-0"
                    aria-hidden="true"
                  />
                  <span>Directions</span>
                </a>
              </div>
              {reportSection}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
