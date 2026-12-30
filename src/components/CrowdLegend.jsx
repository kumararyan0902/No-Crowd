import { useTheme } from '../theme/ThemeContext.jsx';
import { buildStatusLegendGradient } from '../utils/statusColors.js';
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
  },
};

export default function CrowdLegend() {
  const { theme } = useTheme();
  const s = STYLES[theme];

  return (
    <div className="mobile-bottom-controls fixed z-20 flex flex-col items-start gap-1.5 pointer-events-none">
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
                background: buildStatusLegendGradient('brutalist'),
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
                background: buildStatusLegendGradient('minimal'),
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
