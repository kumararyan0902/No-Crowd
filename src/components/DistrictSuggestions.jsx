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
    stateActiveColor: 'var(--min-text-2)',
    stateIdleColor: 'var(--min-text-3)',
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
    stateActiveColor: '#3A3832',
    stateIdleColor: 'var(--muted)',
    hintStyle: {
      color: 'var(--cream)',
      background: '#202025',
      borderBottom: '1px solid var(--line)',
      fontSize: '0.75rem',
      padding: '0.4375rem 0.75rem',
    },
    divider: '1px solid var(--line)',
  },
};

export default function DistrictSuggestions({
  id,
  items,
  isOpen,
  activeIndex,
  onActiveIndexChange,
  onSelect,
  helperMessage = '',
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
    const el = itemRefs.current[activeIndex];
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  if (!isMounted || !Array.isArray(items) || items.length === 0) {
    return null;
  }

  const reduced = prefersReducedMotion();

  return (
    <div
      id={id}
      role="listbox"
      aria-label="District suggestions"
      data-district-suggestions="true"
      inert={!isOpen}
      className={`nc-dropdown overflow-y-auto overscroll-contain ${className}`}
      style={{
        ...s.containerStyle,
        ...style,
        pointerEvents: isOpen ? 'auto' : 'none',
        opacity: isRevealed ? 1 : 0,
        transform: isRevealed ? 'translateY(0)' : 'translateY(-0.375rem)',
        transition: reduced
          ? 'none'
          : 'opacity 145ms cubic-bezier(0.22, 1, 0.36, 1), transform 145ms cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {helperMessage && (
        <div role="status" aria-live="polite" style={s.hintStyle}>
          {helperMessage}
        </div>
      )}
      {items.map((item, idx) => {
        const isActive = idx === activeIndex;
        return (
          <button
            key={item.key}
            ref={(node) => {
              itemRefs.current[idx] = node;
            }}
            id={`${id}-option-${idx}`}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseDown={(e) => {
              // Keep input focus cleanly until selection fires
              e.preventDefault();
            }}
            onPointerMove={(e) => {
              if (e.pointerType === 'mouse' && activeIndex !== idx) {
                onActiveIndexChange?.(idx);
              }
            }}
            onClick={() => onSelect?.(item)}
            className="w-full flex items-baseline justify-between gap-[0.625rem] text-left cursor-pointer"
            style={{
              ...s.itemBaseStyle,
              ...(isActive ? s.itemActiveStyle : s.itemIdleStyle),
              ...(s.divider && idx > 0 ? { borderTop: s.divider } : {}),
            }}
          >
            <span
              className="font-medium truncate min-w-0"
              style={{ fontSize: '0.875rem', lineHeight: 1.3 }}
            >
              {item.district}
            </span>
            <span
              className="shrink-0 whitespace-nowrap"
              style={{
                fontSize: '0.75rem',
                lineHeight: 1.3,
                color: isActive ? s.stateActiveColor : s.stateIdleColor,
              }}
            >
              {item.state}
            </span>
          </button>
        );
      })}
    </div>
  );
}
