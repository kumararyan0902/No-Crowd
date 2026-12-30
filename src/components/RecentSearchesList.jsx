import { Clock, X } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.jsx';
import {
  buildRecentSubtitle,
  getRecentDedupKey,
} from '../utils/recentSearches.js';

const STYLES = {
  minimal: {
    containerStyle: {
      background: 'var(--min-surface)',
      border: '1px solid var(--min-border)',
      borderRadius: '0.875rem',
      boxShadow: '0 1rem 2.5rem rgba(0, 0, 0, 0.55)',
      padding: '0.25rem',
      fontFamily: 'var(--min-font-ui)',
    },
    desktopUpOverride: {
      background: 'var(--min-control-bg)',
      border: '1px solid var(--min-control-border)',
    },
    headingStyle: {
      color: 'var(--min-text-3)',
      fontSize: '0.6875rem',
      fontWeight: 600,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      padding: '0.375rem 0.625rem 0.25rem',
    },
    rowClass:
      'flex items-center rounded-[0.5rem] hover:bg-white/[0.07] transition-colors',
    mainBtnStyle: {
      color: 'var(--min-text)',
      padding: '0.4375rem 0.25rem 0.4375rem 0.625rem',
    },
    subtitleColor: 'var(--min-text-3)',
    iconColor: 'var(--min-text-3)',
    removeBtnClass:
      'flex items-center justify-center shrink-0 min-w-[44px] min-h-[44px] rounded-[0.5rem] bg-transparent border-none cursor-pointer text-[var(--min-text-2)] hover:text-[var(--min-text)] hover:bg-white/[0.10] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/70',
    divider: null,
  },
  brutalist: {
    containerStyle: {
      background: 'var(--surface)',
      border: '0.125rem solid var(--cream)',
      borderRadius: 0,
      boxShadow: '0.25rem 0.25rem 0 0 var(--cream)',
      padding: 0,
      fontFamily: 'var(--font-body)',
    },
    desktopUpOverride: null,
    headingStyle: {
      color: 'var(--muted)',
      fontFamily: 'var(--font-mono)',
      fontSize: '0.6875rem',
      fontWeight: 500,
      letterSpacing: '0.08em',
      textTransform: 'uppercase',
      padding: '0.4375rem 0.75rem 0.375rem',
      borderBottom: '1px solid var(--line)',
    },
    rowClass: 'flex items-center hover:bg-[var(--surface-hover)]',
    mainBtnStyle: {
      color: 'var(--cream)',
      padding: '0.4375rem 0.25rem 0.4375rem 0.75rem',
    },
    subtitleColor: 'var(--muted)',
    iconColor: 'var(--muted)',
    removeBtnClass:
      'flex items-center justify-center shrink-0 min-w-[44px] min-h-[44px] bg-transparent border-none cursor-pointer text-[var(--cream)] hover:bg-[var(--cream)] hover:text-[var(--dark-text)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--cream)]',
    divider: '1px solid var(--line)',
  },
};

export default function RecentSearchesList({
  items = [],
  onSelect,
  onRemove,
  direction = 'down',
  className = '',
  style = {},
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];

  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <section
      aria-label="Recent searches"
      data-recent-searches="true"
      className={`overflow-y-auto overscroll-contain ${className}`}
      style={{
        ...s.containerStyle,
        ...(direction === 'up' && s.desktopUpOverride ? s.desktopUpOverride : {}),
        ...style,
      }}
    >
      <div style={s.headingStyle}>Recent</div>
      <div role="list">
        {items.map((item, idx) => {
          const key = getRecentDedupKey(item);
          const subtitle = buildRecentSubtitle(item);
          return (
            <div
              key={key}
              role="listitem"
              data-recent-row={item.type}
              data-recent-key={item.districtKey}
              className={s.rowClass}
              style={s.divider && idx > 0 ? { borderTop: s.divider } : undefined}
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onSelect?.(item)}
                className="flex-1 min-w-0 min-h-[2.75rem] flex items-center gap-2.5 text-left bg-transparent border-none cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px]"
                style={s.mainBtnStyle}
              >
                <Clock
                  size={14}
                  aria-hidden="true"
                  className="shrink-0"
                  style={{ color: s.iconColor }}
                />
                <span className="min-w-0 flex-1 flex flex-col gap-[0.0625rem]">
                  <span
                    className="font-medium truncate"
                    style={{ fontSize: '0.84375rem', lineHeight: 1.25 }}
                  >
                    {item.label}
                  </span>
                  <span
                    className="truncate"
                    style={{
                      fontSize: '0.71875rem',
                      lineHeight: 1.2,
                      color: s.subtitleColor,
                    }}
                  >
                    {subtitle}
                  </span>
                </span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${item.label}`}
                data-recent-remove="true"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove?.(item);
                }}
                className={s.removeBtnClass}
              >
                <X size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
