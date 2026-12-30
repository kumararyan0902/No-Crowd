import { useEffect, useRef } from 'react';
import { MapPin, X } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    backdrop: 'bg-black/55',
    panelClass: 'rounded-[1rem] p-[1.25rem]',
    panelStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      boxShadow: 'var(--min-shadow-soft)',
      color: 'var(--min-text)',
      fontFamily: 'var(--min-font-ui)',
    },
    titleStyle: {
      fontFamily: 'var(--min-font-wordmark)',
      fontWeight: 700,
      fontSize: '1.25rem',
      letterSpacing: '-0.02em',
      color: 'var(--min-text)',
    },
    subStyle: { color: 'var(--min-text-2)', fontSize: '0.8125rem' },
    sectionStyle: {
      color: 'var(--min-text-2)',
      fontSize: '0.75rem',
      fontWeight: 600,
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
    },
    districtBtnStyle: {
      background: 'var(--min-surface-2)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.5rem',
      color: 'var(--min-text)',
      fontSize: '0.84375rem',
      fontWeight: 500,
    },
    placeBtnStyle: {
      background: 'rgba(255, 255, 255, 0.03)',
      border: '1px solid rgba(255, 255, 255, 0.09)',
      borderRadius: '0.5rem',
      color: 'var(--min-text)',
    },
    placeMetaStyle: { color: 'var(--min-text-2)', fontSize: '0.75rem' },
    closeBtnClass:
      'flex items-center justify-center w-[2.75rem] h-[2.75rem] rounded-full bg-transparent border-none text-[var(--min-text-2)] hover:text-[var(--min-text)] hover:bg-white/[0.08] cursor-pointer shrink-0',
  },
  brutalist: {
    backdrop: 'bg-black/65',
    panelClass: 'rounded-none p-[1.25rem]',
    panelStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      boxShadow: '0.375rem 0.375rem 0 0 var(--cream)',
      color: 'var(--cream)',
      fontFamily: 'var(--font-body)',
    },
    titleStyle: {
      fontFamily: 'var(--font-display)',
      fontWeight: 400,
      fontSize: '1.375rem',
      letterSpacing: '0.04em',
      color: 'var(--cream)',
    },
    subStyle: { color: 'var(--muted)', fontSize: '0.8125rem' },
    sectionStyle: {
      color: 'var(--muted)',
      fontFamily: 'var(--font-mono)',
      fontSize: '0.75rem',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '0.08em',
    },
    districtBtnStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      color: 'var(--cream)',
      fontFamily: 'var(--font-button)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
      fontSize: '0.8125rem',
      fontWeight: 500,
    },
    placeBtnStyle: {
      background: 'var(--surface)',
      border: '1px solid var(--line)',
      borderRadius: 0,
      color: 'var(--cream)',
    },
    placeMetaStyle: { color: 'var(--muted)', fontSize: '0.75rem' },
    closeBtnClass:
      'flex items-center justify-center w-[2.75rem] h-[2.75rem] rounded-none bg-transparent border border-[var(--line)] text-[var(--cream)] hover:bg-[var(--cream)] hover:text-[var(--dark-text)] cursor-pointer shrink-0',
  },
};

export default function MetroPanel({
  metro,
  districtEntries = [],
  topPlaces = [],
  isLoadingPlaces = false,
  onSelectDistrict,
  onSelectPlace,
  onClose,
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const closeBtnRef = useRef(null);
  const previousFocusRef = useRef(null);

  useEffect(() => {
    if (!metro) return undefined;
    previousFocusRef.current = document.activeElement;
    closeBtnRef.current?.focus();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [metro, onClose]);

  if (!metro) return null;

  return (
    <div
      className={`fixed inset-0 z-[70] flex items-center justify-center p-4 ${s.backdrop}`}
      onClick={onClose}
      data-metro-panel-backdrop="true"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="metro-panel-title"
        data-metro-panel="true"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[30rem] max-h-[85dvh] overflow-y-auto overscroll-contain ${s.panelClass}`}
        style={s.panelStyle}
      >
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0">
            <h2 id="metro-panel-title" className="m-0 leading-tight" style={s.titleStyle}>
              {metro.name}
            </h2>
            <p className="m-0 mt-1" style={s.subStyle}>
              Choose a district or jump to a popular place.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={`Close ${metro.name} panel`}
            className={s.closeBtnClass}
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <section aria-label={`Districts in ${metro.name}`} className="mb-4">
          <h3 className="m-0 mb-2" style={s.sectionStyle}>
            Districts ({districtEntries.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {districtEntries.map((entry) => (
              <button
                key={entry.districtKey}
                type="button"
                onClick={() => onSelectDistrict?.(entry)}
                className="min-h-[2.75rem] px-3 py-2 cursor-pointer text-left transition-opacity hover:opacity-85"
                style={s.districtBtnStyle}
              >
                {entry.district}
              </button>
            ))}
          </div>
        </section>

        <section aria-label={`Top places in ${metro.name}`}>
          <h3 className="m-0 mb-2" style={s.sectionStyle}>
            Top places in {metro.name}
          </h3>
          {isLoadingPlaces ? (
            <p className="m-0 py-2" style={s.subStyle}>
              Loading top places...
            </p>
          ) : topPlaces.length === 0 ? (
            <p className="m-0 py-2" style={s.subStyle}>
              No popular places listed yet.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {topPlaces.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  onClick={() => onSelectPlace?.(place)}
                  className="w-full min-h-[2.75rem] px-3 py-2 flex items-center gap-2.5 text-left cursor-pointer transition-opacity hover:opacity-85"
                  style={s.placeBtnStyle}
                >
                  <MapPin size={15} strokeWidth={1.75} className="shrink-0 opacity-75" aria-hidden="true" />
                  <span className="min-w-0 flex-1 flex flex-col">
                    <span className="font-medium truncate" style={{ fontSize: '0.875rem', lineHeight: 1.25 }}>
                      {place.name}
                    </span>
                    <span className="truncate" style={s.placeMetaStyle}>
                      {place.district}, {place.state}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
