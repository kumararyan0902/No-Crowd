import { useEffect, useState } from 'react';
import { useTheme } from '../theme/ThemeContext.jsx';
import { STATUS_COLORS } from '../utils/statusColors.js';

const LEGEND_LEVELS = [
  { key: 'Calm', label: 'Calm' },
  { key: 'Moderate', label: 'Mod' },
  { key: 'Busy', label: 'Busy' },
  { key: 'Super Packed', label: 'Packed' },
];

const STYLES = {
  minimal: {
    containerClass:
      'nc-layout-legend mobile-legend-pill min-crowd-legend pointer-events-none select-none inline-flex items-center',
    containerStyle: {
      '--i': 3,
      borderRadius: '0.75rem',
      padding: '0 0.625rem',
      fontFamily: 'var(--min-font-ui)',
      fontWeight: 500,
      color: 'var(--min-text-2)',
    },
  },
  brutalist: {
    containerClass:
      'nc-layout-legend mobile-legend-pill nc-lift pointer-events-none select-none inline-flex items-center',
    containerStyle: {
      '--i': 3,
      padding: '0 0.625rem',
      fontFamily: 'var(--font-mono)',
      fontWeight: 500,
      textTransform: 'uppercase',
      letterSpacing: '0.04rem',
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
              right: 'calc(max(var(--edge), env(safe-area-inset-right, 0px)) + 3.25rem)',
              bottom: 'max(var(--edge), env(safe-area-inset-bottom, 0px))',
            }
          : undefined
      }
    >
      <div
        aria-label="Crowd level legend: Calm, Moderate, Busy, Super Packed"
        title="Calm · Moderate · Busy · Super Packed"
        data-surface=""
        data-legend-blocks="true"
        className={s.containerClass}
        style={{
          ...s.containerStyle,
          gap: isMobile ? '0.4375rem' : '0.625rem',
          minHeight: isMobile ? '44px' : undefined,
          fontSize: isMobile ? '0.6875rem' : undefined,
          maxWidth: isMobile ? '100%' : undefined,
        }}
      >
        {LEGEND_LEVELS.map(({ key, label }) => {
          const swatchColor = STATUS_COLORS[theme]?.[key]?.hex || STATUS_COLORS.minimal[key].hex;
          return (
            <span
              key={key}
              className="inline-flex items-center whitespace-nowrap shrink-0"
              style={{ gap: isMobile ? '0.25rem' : '0.3125rem' }}
            >
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-block',
                  width: isMobile ? '0.5rem' : '0.625rem',
                  height: isMobile ? '0.5rem' : '0.625rem',
                  borderRadius: isBrutalist ? 0 : '0.125rem',
                  background: swatchColor,
                  border: isBrutalist ? '1px solid #0A0A0A' : 'none',
                  flexShrink: 0,
                }}
              />
              <span>{isMobile ? label : key}</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
