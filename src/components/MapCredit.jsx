import { useEffect, useId, useState } from 'react';

export const MAP_CREDIT_TEXT =
  'Map data © OpenStreetMap contributors (ODbL) · Tiles: OpenFreeMap © OpenMapTiles · Weather: Open-Meteo. The crowds are not their fault.';

const PHONE_QUERY = '(max-width: 767.98px)';

function readIsPhone() {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(PHONE_QUERY).matches;
  }
  return window.innerWidth < 768;
}

export default function MapCredit({ variant = 'floating' }) {
  const [isPhone, setIsPhone] = useState(readIsPhone);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const boxId = useId();

  useEffect(() => {
    if (variant === 'sheet' || typeof window === 'undefined') return undefined;
    const mq = typeof window.matchMedia === 'function' ? window.matchMedia(PHONE_QUERY) : null;
    const sync = () => {
      const next = mq ? mq.matches : window.innerWidth < 768;
      setIsPhone(next);
      if (next) {
        setIsHovered(false);
        setIsFocused(false);
      }
    };
    sync();
    if (mq?.addEventListener) {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [variant]);

  if (variant === 'sheet') {
    return <p className="map-credit-sheet">{MAP_CREDIT_TEXT}</p>;
  }

  if (isPhone) return null;

  const isOpen = isHovered || isFocused;

  return (
    <div
      className="map-credit"
      data-open={isOpen ? 'true' : 'false'}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') setIsHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') setIsHovered(false);
      }}
    >
      <div className="map-credit-popover">
        <div id={boxId} role="tooltip" aria-hidden={!isOpen} className="map-credit-box">
          {MAP_CREDIT_TEXT}
        </div>
      </div>
      <div
        className="map-credit-trigger"
        tabIndex={0}
        aria-label="Map credits"
        aria-describedby={boxId}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
      >
        <span className="map-credit-glyph" aria-hidden="true">
          i
        </span>
      </div>
    </div>
  );
}
