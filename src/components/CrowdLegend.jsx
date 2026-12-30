import { useTheme } from '../theme/ThemeContext.jsx';
import { TRAFFIC_ATTRIBUTION_TEXT } from '../utils/trafficLayer.js';
import ThemeSlider from './ThemeSlider';

const STYLES = {
  minimal: {
    containerClass:
      'nc-layout-legend mobile-legend-pill min-crowd-legend pointer-events-none select-none inline-flex items-center justify-between',
    containerStyle: {
      '--i': 3,
      borderRadius: '0.75rem',
      padding: '0 16px',
      fontFamily: 'var(--min-font-ui)',
      fontWeight: 500,
      color: 'var(--min-text-2)',
    },
    trafficBadgeStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.5rem',
      color: 'var(--min-text-2)',
      fontFamily: 'var(--min-font-ui)',
      fontSize: '0.6875rem',
      fontWeight: 500,
      padding: '0.1875rem 0.5rem',
      lineHeight: 1.2,
    },
  },
  brutalist: {
    containerClass:
      'nc-layout-legend mobile-legend-pill nc-lift pointer-events-none select-none inline-flex items-center justify-between',
    containerStyle: {
      '--i': 3,
      padding: '0 0.75rem',
      gap: '0.5rem',
      fontFamily: 'var(--font-mono)',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '0.0625rem',
      color: 'var(--cream)',
    },
    trafficBadgeStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      color: 'var(--cream)',
      fontFamily: 'var(--font-mono)',
      fontSize: '0.625rem',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '0.05em',
      padding: '0.1875rem 0.5rem',
      lineHeight: 1.2,
    },
  },
};

export default function CrowdLegend({ showTrafficLegend = false }) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  return (
    <div className="mobile-bottom-controls fixed z-20 flex flex-col items-start gap-1.5 pointer-events-none">
      {showTrafficLegend && (
        <div
          data-traffic-legend="true"
          className="pointer-events-none select-none whitespace-nowrap"
          style={s.trafficBadgeStyle}
        >
          {TRAFFIC_ATTRIBUTION_TEXT}
        </div>
      )}
      <div className="w-full flex items-center justify-between gap-3 pointer-events-none">
        {theme === 'brutalist' ? (
          <div
            aria-label="Crowd level legend: Calm, Moderate, Busy, Super Packed"
            title="Calm · Moderate · Busy · Super Packed"
            data-surface=""
            className={s.containerClass}
            style={s.containerStyle}
          >
            <span className="whitespace-nowrap shrink-0">Calm</span>
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: '3.5rem',
                height: '0.625rem',
                background:
                  'linear-gradient(90deg, var(--calm) 0 25%, var(--moderate) 25% 50%, var(--busy) 50% 75%, var(--super-packed) 75% 100%)',
                flexShrink: 0,
              }}
            />
            <span className="whitespace-nowrap shrink-0">Super Packed</span>
          </div>
        ) : (
          <div
            aria-label="Crowd level legend: Calm, Moderate, Busy, Super Packed"
            title="Calm · Moderate · Busy · Super Packed"
            data-surface=""
            className={s.containerClass}
            style={{ ...s.containerStyle, gap: '0.5rem' }}
          >
            <span className="whitespace-nowrap shrink-0">Calm</span>
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: '3.25rem',
                height: '0.5rem',
                borderRadius: '0.25rem',
                background:
                  'linear-gradient(90deg, #5EDDA8 0%, #EAB93A 38%, #FF6B86 70%, #C084FC 100%)',
                flexShrink: 0,
              }}
            />
            <span className="whitespace-nowrap shrink-0">Super Packed</span>
          </div>
        )}

        <ThemeSlider placement="district-inline" />
      </div>
    </div>
  );
}
