import { useTheme } from '../theme/ThemeContext.jsx';

const STYLES = {
  minimal: {
    containerClass:
      'mobile-legend-pill fixed lg:bottom-[16px] lg:left-[16px] z-20 inline-flex items-center gap-[8px] pointer-events-none select-none text-[14px] lg:text-[12px]',
    containerStyle: {
      background: 'rgba(25, 25, 29, 0.92)',
      border: '1px solid rgba(255, 255, 255, 0.14)',
      borderRadius: '10px',
      padding: '6px 12px',
      backdropFilter: 'blur(12px)',
      WebkitBackdropFilter: 'blur(12px)',
      boxShadow: '0 6px 18px rgba(0, 0, 0, 0.45)',
      fontFamily: "'Plus Jakarta Sans', sans-serif",
      fontWeight: 500,
      color: '#D4D4D8',
    },
  },
  brutalist: {
    containerClass:
      'mobile-legend-pill nc-lift fixed lg:bottom-[16px] lg:left-[16px] z-20 inline-flex items-center gap-[10px] pointer-events-none select-none',
    containerStyle: {
      padding: '6px 12px',
      fontFamily: 'var(--font-mono)',
      fontWeight: 500,
      fontSize: '12px',
      textTransform: 'uppercase',
      letterSpacing: '1px',
      lineHeight: 1.2,
      color: 'var(--cream)',
    },
  },
};

export default function CrowdLegend() {
  const { theme } = useTheme();
  const s = STYLES[theme];

  return theme === 'brutalist' ? (
    <div
      aria-label="Crowd level legend"
      className={s.containerClass}
      style={s.containerStyle}
    >
      <span>Calm</span>
      <span
        aria-hidden="true"
        style={{
          display: 'inline-block',
          width: '64px',
          height: '10px',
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
      className={s.containerClass}
      style={s.containerStyle}
    >
      <span
        aria-hidden="true"
        style={{
          width: '8px',
          height: '8px',
          borderRadius: '9999px',
          backgroundColor: '#86EFAC',
        }}
      />
      <span>Calm</span>
      <span aria-hidden="true" style={{ color: '#71717A' }}>
        →
      </span>
      <span
        aria-hidden="true"
        style={{
          width: '8px',
          height: '8px',
          borderRadius: '9999px',
          backgroundColor: '#E879F9',
        }}
      />
      <span>Busy</span>
    </div>
  );
}
