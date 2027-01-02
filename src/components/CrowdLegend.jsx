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

export function LiveRoadsBadge({
  isLive = false,
  onReturnToNow,
  theme = 'minimal',
  isPhone = false,
  className = '',
  style,
}) {
  const isBrutalist = theme === 'brutalist';
  const dotColor = isLive
    ? isBrutalist
      ? '#16A34A'
      : '#34D399'
    : isBrutalist
      ? '#7A7F87'
      : '#9CA3AF';
  const dotGlow = isLive
    ? isBrutalist
      ? '0 0 6px rgba(22, 163, 74, 0.7)'
      : '0 0 6px #34D399'
    : 'none';

  const badgeStyle = isBrutalist
    ? {
        fontFamily: 'var(--font-mono)',
        fontWeight: 500,
        textTransform: 'uppercase',
        letterSpacing: '0.0625rem',
        fontSize: isPhone ? '0.6875rem' : 'var(--legend-text)',
        lineHeight: 1.2,
        color: 'var(--cream)',
        borderRadius: 0,
        padding: '0 0.625rem',
        height: isPhone ? '1.5rem' : 'var(--legend-h)',
      }
    : {
        background: 'rgba(18, 19, 23, 0.85)',
        border: '1px solid rgba(255, 255, 255, 0.15)',
        borderRadius: '0.375rem',
        color: 'rgba(255, 255, 255, 0.80)',
        fontSize: '0.6875rem',
        fontWeight: 500,
        letterSpacing: '0.025em',
        lineHeight: 1.2,
        padding: '0 0.5rem',
        height: isPhone ? '1.375rem' : 'var(--legend-h)',
      };

  return (
    <button
      type="button"
      data-roads-badge={isLive ? 'live' : 'live-estimated'}
      data-dot-state={isLive ? 'green-glow' : 'grey'}
      title="Back to now"
      aria-label={isLive ? 'Live traffic now' : 'Back to now'}
      data-surface={isBrutalist ? '' : undefined}
      onClick={() => {
        if (isLive) return;
        onReturnToNow?.();
      }}
      className={`pointer-events-auto select-none inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 box-border cursor-pointer ${
        isBrutalist ? 'nc-lift' : ''
      } ${className}`.trim()}
      style={{
        '--i': 3,
        ...badgeStyle,
        ...style,
      }}
    >
      <span
        aria-hidden="true"
        data-live-dot="true"
        style={{
          display: 'inline-block',
          width: '0.375rem',
          height: '0.375rem',
          borderRadius: isBrutalist ? 0 : '9999px',
          backgroundColor: dotColor,
          boxShadow: dotGlow,
          flexShrink: 0,
        }}
      />
      <span>Live</span>
    </button>
  );
}

export default function CrowdLegend({ roadsOn = false, isLiveTime = false, onReturnToNow }) {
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
      className="mobile-bottom-controls fixed z-20 flex flex-row items-center pointer-events-none"
      style={
        isMobile
          ? {
              left: 'max(var(--edge), env(safe-area-inset-left, 0px))',
              right: 'calc(max(var(--edge), env(safe-area-inset-right, 0px)) + 2.75rem + 0.5rem)',
              bottom: 'max(var(--edge), env(safe-area-inset-bottom, 0px))',
              paddingBottom: 0,
            }
          : {
              gap: '12px',
              minHeight: '2.5rem',
            }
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
          gap: isMobile ? '12px' : '0.5rem',
          ...(isMobile
            ? {
                width: 'fit-content',
                maxWidth: '100%',
                height: '2.75rem',
                minHeight: '2.75rem',
                padding: '0 12px',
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
            width: isBrutalist ? '3.5rem' : '3.25rem',
            height: isBrutalist ? '0.625rem' : '0.5rem',
            borderRadius: isBrutalist ? 0 : '0.25rem',
            background: buildStatusLegendGradient(theme),
            flexShrink: 0,
          }}
        />
        <span className="whitespace-nowrap shrink-0">Packed</span>
      </div>

      {!isMobile && roadsOn && (
        <LiveRoadsBadge isLive={isLiveTime} onReturnToNow={onReturnToNow} theme={theme} />
      )}
    </div>
  );
}
