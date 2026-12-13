import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  computeBestTime,
  findCalmerOption,
  formatHour12,
  formatWeekdayShort,
  getCrowdLevel,
  parseHour24,
} from '../utils/timeProfiles';
import {
  computePlaceCardLayout,
  DEFAULT_PLACE_CARD_HEIGHT,
  PLACE_CARD_WIDTH,
} from '../utils/placeCardLayout';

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

export default function HotspotCard({
  hotspot,
  screenPoint,
  timeScoredHotspots,
  hasPopularityData,
  selectedDate,
  selectedTime,
  todayStr,
}) {
  const cardRef = useRef(null);
  const [cardHeight, setCardHeight] = useState(DEFAULT_PLACE_CARD_HEIGHT);
  const [viewport, setViewport] = useState(getViewportSize);
  const [panelRect, setPanelRect] = useState(null);

  useLayoutEffect(() => {
    const updateMetrics = () => {
      setViewport(getViewportSize());
      setPanelRect(measureSidePanelRect());
      if (cardRef.current) {
        const measured = Math.round(cardRef.current.getBoundingClientRect().height);
        if (measured > 0) {
          setCardHeight((prev) => (prev === measured ? prev : measured));
        }
      }
    };

    updateMetrics();
    window.addEventListener('resize', updateMetrics);
    return () => window.removeEventListener('resize', updateMetrics);
  }, [hotspot, timeScoredHotspots]);

  const cardCopy = useMemo(() => {
    if (!hotspot) return null;

    const hour24 = parseHour24(selectedTime);
    const weekday = formatWeekdayShort(selectedDate);
    const hourLabel = formatHour12(hour24);
    const score = Number(hotspot.timeScore ?? hotspot.crowd_score ?? 0);
    const level = hotspot.level || getCrowdLevel(score);
    const dayScore = Number(hotspot.dayScore ?? hotspot.crowd_score ?? hotspot.base_crowd_score ?? 40);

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

  if (!hotspot || !cardCopy) return null;

  const isDesktop = viewport.width >= 640 && Boolean(screenPoint);
  const layout = isDesktop
    ? computePlaceCardLayout({
        spotPoint: screenPoint,
        viewport,
        cardHeight,
        cardWidth: PLACE_CARD_WIDTH,
        panelRect,
      })
    : null;

  return (
    <>
      {isDesktop && layout && (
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
            stroke="rgba(255, 255, 255, 0.38)"
            strokeWidth="1"
          />
          <circle cx={layout.dotX} cy={layout.dotY} r="4" fill="#A1A1AA" />
        </svg>
      )}

      <div
        ref={cardRef}
        role="region"
        aria-label={hotspot.place_name}
        style={{
          background: 'rgba(25, 25, 29, 0.96)',
          backdropFilter: 'blur(14px)',
          WebkitBackdropFilter: 'blur(14px)',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          borderRadius: '14px',
          padding: '16px',
          boxShadow: '0 18px 44px rgba(0, 0, 0, 0.58)',
          fontFamily: "'Plus Jakarta Sans', sans-serif",
          ...(isDesktop && layout
            ? {
                left: `${layout.cardLeft}px`,
                top: `${layout.cardTop}px`,
                width: `${PLACE_CARD_WIDTH}px`,
              }
            : {}),
        }}
        className="fixed z-30 bottom-[68px] left-[12px] right-[12px] sm:right-auto sm:bottom-auto pointer-events-auto"
      >
        <h3
          className="text-[17px] font-semibold text-[#F4F4F5] m-0 line-clamp-2"
          style={{ lineHeight: 1.28 }}
        >
          {hotspot.place_name}
        </h3>

        <p
          className="text-[13.5px] text-[#A1A1AA] m-0"
          style={{ marginTop: '3px', lineHeight: 1.35 }}
        >
          {cardCopy.statusLine}
        </p>

        <div
          className="text-[13.5px] text-[#A1A1AA]"
          style={{ marginTop: '14px', lineHeight: 1.4 }}
        >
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
            className="inline-flex items-center justify-center no-underline bg-[#F4F4F5] hover:bg-white text-[#0E0E10] text-[13.5px] font-semibold transition-colors cursor-pointer"
            style={{
              borderRadius: '8px',
              padding: '8px 14px',
              lineHeight: 1.2,
            }}
          >
            Directions
          </a>
        </div>
      </div>
    </>
  );
}
