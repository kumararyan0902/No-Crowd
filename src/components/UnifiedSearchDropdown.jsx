import { useEffect, useRef, useState } from 'react';
import { useTheme } from '../theme/ThemeContext.jsx';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
}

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
    itemBaseStyle: {
      borderRadius: '0.5rem',
      padding: '0.5625rem 0.75rem',
      border: 'none',
      transition: 'background-color 120ms ease, color 120ms ease',
    },
    itemActiveStyle: {
      background: 'rgba(255, 255, 255, 0.10)',
      color: 'var(--min-text)',
    },
    itemIdleStyle: {
      background: 'transparent',
      color: 'var(--min-text)',
    },
    metaActiveColor: 'var(--min-text-2)',
    metaIdleColor: 'var(--min-text-3)',
    hintStyle: {
      color: 'var(--min-text-2)',
      borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
      fontSize: '0.75rem',
      padding: '0.4375rem 0.75rem',
    },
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
    itemBaseStyle: {
      borderRadius: 0,
      padding: '0.625rem 0.75rem',
      border: 'none',
    },
    itemActiveStyle: {
      background: 'var(--cream)',
      color: 'var(--dark-text)',
    },
    itemIdleStyle: {
      background: 'var(--surface)',
      color: 'var(--cream)',
    },
    metaActiveColor: '#D4D4D4',
    metaIdleColor: 'var(--muted)',
    hintStyle: {
      color: 'var(--cream)',
      background: '#F2F2F2',
      borderBottom: '1px solid var(--line)',
      fontSize: '0.75rem',
      padding: '0.4375rem 0.75rem',
    },
    divider: '1px solid var(--line)',
  },
};

export default function UnifiedSearchDropdown({
  id,
  items = [],
  isOpen,
  activeIndex = -1,
  onActiveIndexChange,
  onSelect,
  helperMessage = '',
  direction = 'down',
  className = '',
  style = {},
}) {
  const { theme } = useTheme();
  const s = STYLES[theme];
  const [isMounted, setIsMounted] = useState(isOpen);
  const [isRevealed, setIsRevealed] = useState(isOpen);
  const itemRefs = useRef([]);

  useEffect(() => {
    if (prefersReducedMotion()) {
      setIsMounted(isOpen);
      setIsRevealed(isOpen);
      return undefined;
    }

    if (isOpen) {
      setIsMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setIsRevealed(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    setIsRevealed(false);
    const timer = setTimeout(() => setIsMounted(false), 160);
    return () => clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    itemRefs.current[activeIndex]?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  if (!isMounted || (items.length === 0 && !helperMessage)) {
    return null;
  }

  const reduced = prefersReducedMotion();
  const closedShift = direction === 'up' ? 'translateY(0.375rem)' : 'translateY(-0.375rem)';

  return (
    <div
      id={id}
      role="listbox"
      aria-label="Search suggestions"
      data-unified-search-dropdown="true"
      data-district-suggestions="true"
      aria-hidden={!isOpen}
      inert={!isOpen}
      className={`nc-dropdown overflow-y-auto overscroll-contain ${className}`}
      style={{
        ...s.containerStyle,
        ...style,
        pointerEvents: isOpen ? 'auto' : 'none',
        opacity: isRevealed ? 1 : 0,
        transform: isRevealed ? 'translateY(0)' : closedShift,
        transition: reduced
          ? 'none'
          : 'opacity 145ms cubic-bezier(0.22, 1, 0.36, 1), transform 145ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {helperMessage && (
        <div
          role="status"
          aria-live="polite"
          style={{
            ...s.hintStyle,
            borderBottom: items.length > 0 ? s.hintStyle.borderBottom : 'none',
          }}
        >
          {helperMessage}
        </div>
      )}
      {items.map((item, idx) => {
        const isActive = idx === activeIndex;
        return (
          <button
            key={item.id || item.key}
            ref={(node) => {
              itemRefs.current[idx] = node;
            }}
            id={`${id}-option-${idx}`}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' && activeIndex !== idx) {
                onActiveIndexChange?.(idx);
              }
            }}
            onClick={() => onSelect?.(item)}
            className="w-full flex flex-col items-start gap-[0.125rem] text-left cursor-pointer min-h-[2.75rem] justify-center"
            style={{
              ...s.itemBaseStyle,
              ...(isActive ? s.itemActiveStyle : s.itemIdleStyle),
              ...(s.divider && idx > 0 ? { borderTop: s.divider } : {}),
            }}
          >
            <span
              className="font-medium truncate w-full"
              style={{ fontSize: '0.875rem', lineHeight: 1.25 }}
            >
              {item.name}
            </span>
            <span
              className="truncate w-full"
              style={{
                fontSize: '0.75rem',
                lineHeight: 1.2,
                color: isActive ? s.metaActiveColor : s.metaIdleColor,
              }}
            >
              {item.subtitle}
            </span>
          </button>
        );
      })}
    </div>
  );
}
