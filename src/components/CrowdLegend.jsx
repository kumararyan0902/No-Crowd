import { useEffect, useState } from 'react';
import { useTheme } from '../theme/ThemeContext.jsx';
import { buildStatusLegendGradient } from '../utils/statusColors.js';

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
  const isBrutalist = theme === 'brutalist';

  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <div
      className="mobile-bottom-controls fixed z-20 flex flex-col items-start gap-1.5 pointer-events-none"
      style={
        isMobile
          ? {
              left: 'max(var(--edge), env(safe-area-inset-left, 0px))',
              right: 'calc(max(var(--edge), env(safe-area-inset-right, 0px)) + 2.75rem + 0.5rem)',
              bottom: 'max(var(--edge), env(safe-area-inset-bottom, 0px))',
              paddingBottom: 0,
            }
          : undefined
      }
    >
      <div
        aria-label="Crowd level legend: Calm, Moderate, Busy, Super Packed"
        title="Calm · Moderate · Busy · Super Packed"
        data-surface=""
        data-legend-bar="true"
        className={s.containerClass}
        style={{
          ...s.containerStyle,
          gap: isMobile ? '0.4375rem' : '0.5rem',
          ...(isMobile
            ? {
                width: '100%',
                maxWidth: '100%',
                height: '2.75rem',
                minHeight: '2.75rem',
                padding: isBrutalist ? '0 0.625rem' : '0 0.75rem',
                fontSize: '0.6875rem',
                borderRadius: isBrutalist ? 0 : '0.5rem',
              }
            : {}),
        }}
      >
        <span className="whitespace-nowrap shrink-0">Calm</span>
        <span
          aria-hidden="true"
          style={{
            display: 'inline-block',
            width: isMobile ? 'auto' : isBrutalist ? '3.5rem' : '3.25rem',
            flex: isMobile ? '1 1 2rem' : '0 0 auto',
            minWidth: isMobile ? '1.75rem' : undefined,
            maxWidth: isMobile ? '4.5rem' : undefined,
            height: isBrutalist ? '0.625rem' : '0.5rem',
            borderRadius: isBrutalist ? 0 : '0.25rem',
            background: buildStatusLegendGradient(theme),
            flexShrink: isMobile ? 1 : 0,
          }}
        />
        <span className="whitespace-nowrap shrink-0">Super Packed</span>
      </div>
    </div>
  );
}
