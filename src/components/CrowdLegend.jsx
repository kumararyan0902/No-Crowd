import { useTheme } from '../theme/ThemeContext.jsx';
import ThemeSlider from './ThemeSlider';

const STYLES = {
  minimal: {
    containerClass:
      'nc-layout-legend mobile-legend-pill pointer-events-none select-none inline-flex items-center justify-between',
    containerStyle: {
      '--i': 3,
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.75rem',
      padding: '0 16px',
      boxShadow: 'var(--min-shadow-soft)',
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
    <div className="mobile-bottom-controls fixed z-20 flex items-center justify-between pointer-events-none">
      {theme === 'brutalist' ? (
        <div
          aria-label="Crowd level legend"
          data-surface=""
          className={s.containerClass}
          style={s.containerStyle}
        >
          <span>Calm</span>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: '4rem',
              height: '0.625rem',
              background:
                'linear-gradient(90deg, var(--calm) 0 33.33%, var(--moderate) 33.33% 66.66%, var(--busy) 66.66% 100%)',
              flexShrink: 0,
            }}
          />
          <span>Busy</span>
        </div>
      ) : (
        <div
          aria-label="Crowd level legend"
          data-surface=""
          className={s.containerClass}
          style={s.containerStyle}
        >
          <span className="inline-flex items-center gap-[0.375rem]">
            <span
              aria-hidden="true"
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '5px',
                backgroundColor: '#86EFAC',
                flexShrink: 0,
              }}
            />
            <span>Calm</span>
          </span>
          <span className="inline-flex items-center gap-[0.375rem]">
            <span>Busy</span>
            <span
              aria-hidden="true"
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '5px',
                backgroundColor: '#E879F9',
                flexShrink: 0,
              }}
            />
          </span>
        </div>
      )}

      <ThemeSlider placement="district-inline" />
    </div>
  );
}
