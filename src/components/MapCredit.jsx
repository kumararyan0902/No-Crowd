import { useEffect, useId, useRef, useState } from 'react';

export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';
export const SACHET_HOME_URL = 'https://sachet.ndma.gov.in';
export const TRANSIENT_MAP_CREDIT_TEXT =
  '© OpenStreetMap contributors · © OpenMapTiles · OpenFreeMap';
export const TRANSIENT_CREDIT_VISIBLE_MS = 5000;
export const TRANSIENT_CREDIT_FADE_MS = 400;

export const ABOUT_NO_CROWD_COPY = {
  title: 'About No Crowd',
  intro1:
    'No Crowd shows how crowded places in an Indian district are expected to be on the date and hour you pick.',
  intro2:
    'Crowd levels are estimates, not live counts. Check official advisories before travelling to large events.',
  yourDataHeading: 'Your data',
  yourDataBody:
    'Detect sends your coordinates to Nominatim to find your district. Crowd reports send your coordinates to our submit-report function to check you are within 500 m; our server does not log or store those coordinates. Crowd reports use a random device ID kept in this browser and stored only as a salted hash on our server to limit repeat reports. Suggestions (no name or account) store the suggestion details and map point you submit for review; suggestions and live road traffic rate limits use a salted hash of your network address on our server, never the raw address. Recent searches and theme preference stay only in this browser with no cookies.',
  sourcesHeading: 'Data and maps',
};

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

function TransientMapCredit() {
  const [phase, setPhase] = useState('visible'); // 'visible' | 'fading' | 'gone'

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const fadeTimer = setTimeout(() => {
      if (reduced) {
        setPhase('gone');
      } else {
        setPhase('fading');
      }
    }, TRANSIENT_CREDIT_VISIBLE_MS);

    let removeTimer = null;
    if (!reduced) {
      removeTimer = setTimeout(() => {
        setPhase('gone');
      }, TRANSIENT_CREDIT_VISIBLE_MS + TRANSIENT_CREDIT_FADE_MS + 50);
    }

    return () => {
      clearTimeout(fadeTimer);
      if (removeTimer) clearTimeout(removeTimer);
    };
  }, []);

  if (phase === 'gone') return null;

  return (
    <div
      data-map-transient-credit="true"
      data-phase={phase}
      className="map-credit-transient"
      style={{
        opacity: phase === 'fading' ? 0 : 1,
        transition: prefersReducedMotion()
          ? 'none'
          : `opacity ${TRANSIENT_CREDIT_FADE_MS}ms ease`,
        pointerEvents: phase === 'visible' ? 'auto' : 'none',
      }}
    >
      <span>© </span>
      <a
        href={OSM_COPYRIGHT_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="map-credit-link"
      >
        OpenStreetMap
      </a>
      <span> contributors · © OpenMapTiles · OpenFreeMap</span>
    </div>
  );
}

export default function MapCredit({ variant = 'about' }) {
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const suppressFocusOpenRef = useRef(false);
  const boxId = useId();
  const titleId = useId();

  const isOpen = isPinned || isHovered || isFocused;

  useEffect(() => {
    if (variant !== 'about' || !isOpen) return undefined;

    const handlePointerDownOutside = (e) => {
      if (rootRef.current?.contains(e.target)) return;
      setIsPinned(false);
      setIsHovered(false);
      setIsFocused(false);
    };

    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      const wasTriggerFocused =
        typeof document !== 'undefined' && document.activeElement === triggerRef.current;
      setIsPinned(false);
      setIsHovered(false);
      setIsFocused(false);
      if (!wasTriggerFocused) {
        suppressFocusOpenRef.current = true;
        triggerRef.current?.focus();
        requestAnimationFrame(() => {
          suppressFocusOpenRef.current = false;
        });
      }
    };

    document.addEventListener('pointerdown', handlePointerDownOutside);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownOutside);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
    };
  }, [variant, isOpen]);

  if (variant === 'transient') {
    return <TransientMapCredit />;
  }

  return (
    <div
      ref={rootRef}
      className="map-credit map-credit--about"
      data-about-control="true"
      data-open={isOpen ? 'true' : 'false'}
      onPointerEnter={(e) => {
        suppressFocusOpenRef.current = false;
        if (e.pointerType !== 'touch') setIsHovered(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') setIsHovered(false);
      }}
      onFocus={() => {
        if (suppressFocusOpenRef.current) {
          suppressFocusOpenRef.current = false;
          return;
        }
        setIsFocused(true);
      }}
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget)) {
          suppressFocusOpenRef.current = false;
          setIsFocused(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="map-credit-trigger"
        data-about-trigger="true"
        aria-label="About No Crowd"
        aria-expanded={isOpen}
        aria-controls={boxId}
        onClick={() => {
          suppressFocusOpenRef.current = false;
          setIsPinned((prev) => !prev);
        }}
      >
        <span className="map-credit-glyph" aria-hidden="true">
          i
        </span>
      </button>

      <div className="map-credit-popover map-credit-popover--about">
        <div
          id={boxId}
          role="region"
          aria-labelledby={titleId}
          aria-hidden={!isOpen}
          inert={!isOpen}
          data-about-box="true"
          className="map-credit-box map-credit-box--about"
        >
          <h2 id={titleId} className="map-credit-heading">
            {ABOUT_NO_CROWD_COPY.title}
          </h2>
          <p className="map-credit-para">{ABOUT_NO_CROWD_COPY.intro1}</p>
          <p className="map-credit-para">{ABOUT_NO_CROWD_COPY.intro2}</p>

          <h3 className="map-credit-subheading">{ABOUT_NO_CROWD_COPY.yourDataHeading}</h3>
          <p className="map-credit-para">{ABOUT_NO_CROWD_COPY.yourDataBody}</p>

          <h3 className="map-credit-subheading">{ABOUT_NO_CROWD_COPY.sourcesHeading}</h3>
          <p className="map-credit-para">
            Map data{' '}
            <a
              href={OSM_COPYRIGHT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="map-credit-link"
            >
              © OpenStreetMap contributors
            </a>{' '}
            under the{' '}
            <a
              href={OSM_COPYRIGHT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="map-credit-link"
            >
              Open Database License (ODbL)
            </a>
            .
          </p>
          <p className="map-credit-para">
            Base map tiles: OpenFreeMap · © OpenMapTiles. Place and boundary data: OpenStreetMap,
            Overpass API, and Wikidata. Search fallback and reverse geocoding: Nominatim. Weather:
            Open-Meteo. Holidays and festival tagging: Calendarific and Google Gemini. Local news
            alerts: NewsData.io. Official alerts:{' '}
            <a
              href={SACHET_HOME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="map-credit-link"
            >
              NDMA SACHET
            </a>
            . Live road traffic: TomTom.
          </p>
        </div>
      </div>
    </div>
  );
}
