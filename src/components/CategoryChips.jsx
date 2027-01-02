import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, MessageSquarePlus, X } from 'lucide-react';
import { FILTER_GROUPS } from '../utils/timeProfiles';
import { useTheme } from '../theme/ThemeContext.jsx';

let roadHintDismissedForSession = false;

export default function CategoryChips({
  activeChip,
  onSelectChip,
  roadsOn = false,
  onToggleRoads,
  roadsReady = false,
  onOpenSuggest,
  showSuggest = true,
}) {
  const { theme } = useTheme();
  const isMinimal = theme === 'minimal';

  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  const [isDesktop, setIsDesktop] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1024
  );
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(() =>
    Math.max(0, FILTER_GROUPS.indexOf(activeChip))
  );
  const [hintDismissed, setHintDismissed] = useState(roadHintDismissedForSession);

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (roadsOn && !hintDismissed) {
      roadHintDismissedForSession = true;
      setHintDismissed(true);
    }
  }, [roadsOn, hintDismissed]);

  useEffect(() => {
    if (!isOpen) return;
    setHighlightedIdx(Math.max(0, FILTER_GROUPS.indexOf(activeChip)));
  }, [isOpen, activeChip]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIdx((prev) => (prev + 1) % FILTER_GROUPS.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIdx((prev) => (prev - 1 + FILTER_GROUPS.length) % FILTER_GROUPS.length);
      } else if (e.key === 'Enter') {
        const chosen = FILTER_GROUPS[highlightedIdx];
        if (chosen) {
          e.preventDefault();
          onSelectChip(chosen);
          setIsOpen(false);
          triggerRef.current?.focus();
        }
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, highlightedIdx, onSelectChip]);

  useLayoutEffect(() => {
    if (!isDesktop || typeof document === 'undefined') {
      if (typeof document !== 'undefined') {
        document.documentElement.style.removeProperty('--chips-bottom');
      }
      return undefined;
    }

    const syncChipsBottom = () => {
      const el = containerRef.current;
      if (!el) return;
      const next = `${Math.round(el.getBoundingClientRect().bottom)}px`;
      document.documentElement.style.setProperty('--chips-bottom', next);
    };

    syncChipsBottom();
    window.addEventListener('resize', syncChipsBottom);
    return () => {
      window.removeEventListener('resize', syncChipsBottom);
      document.documentElement.style.removeProperty('--chips-bottom');
    };
  }, [isDesktop]);

  if (!isDesktop) return null;

  const controlStyle = isMinimal
    ? {
        height: 'var(--chip-h)',
        background: 'var(--min-control-bg)',
        border: '1px solid var(--min-control-border)',
        borderRadius: 'calc(var(--chip-h) / 2)',
        color: 'var(--min-text)',
        fontFamily: 'var(--min-font-ui)',
        fontSize: 'var(--chip-text)',
        boxShadow: 'var(--min-control-shadow)',
      }
    : {
        height: 'var(--chip-h)',
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: 'var(--cream)',
        fontFamily: 'var(--font-button)',
        fontSize: 'var(--chip-text)',
        boxShadow: '0.1875rem 0.1875rem 0 0 var(--cream)',
      };

  const menuStyle = isMinimal
    ? {
        background: 'var(--min-panel-bg, #121317)',
        border: '1px solid var(--min-control-border, rgba(255,255,255,0.14))',
        borderRadius: '0.75rem',
        color: 'var(--min-text, #F4F4F5)',
        fontFamily: 'var(--min-font-ui)',
        boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
      }
    : {
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: 'var(--cream)',
        fontFamily: 'var(--font-body)',
        boxShadow: '0.25rem 0.25rem 0 0 var(--cream)',
      };

  const showHint = roadsReady && !roadsOn && !hintDismissed;
  const calmGreen = isMinimal ? '#34D399' : '#16A34A';

  return (
    <div
      ref={containerRef}
      className="nc-layout-chips fixed overflow-visible z-20 flex items-center flex-nowrap pointer-events-auto"
      style={{
        top: 'calc(var(--edge) + var(--row-h) + var(--chip-row-gap))',
        left: 'var(--edge)',
        gap: '0.5rem',
      }}
    >
      {/* Showing dropdown */}
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          data-surface=""
          data-category-dropdown="true"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={isOpen ? menuId : undefined}
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex items-center justify-between gap-2 px-4 font-medium leading-none cursor-pointer transition-colors"
          style={controlStyle}
        >
          <span>Showing: {activeChip}</span>
          {isOpen ? (
            <ChevronUp size={16} strokeWidth={2} aria-hidden="true" />
          ) : (
            <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
          )}
        </button>

        {isOpen && (
          <div
            id={menuId}
            role="listbox"
            aria-label="Place categories"
            className="absolute left-0 mt-2 min-w-[11rem] py-1 z-30"
            style={menuStyle}
          >
            {FILTER_GROUPS.map((group, idx) => {
              const isSelected = activeChip === group;
              const isHighlighted = highlightedIdx === idx;
              return (
                <button
                  key={group}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  onClick={() => {
                    onSelectChip(group);
                    setIsOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3.5 py-2 text-left text-[0.875rem] cursor-pointer bg-transparent border-none transition-colors"
                  style={{
                    color: 'inherit',
                    background: isHighlighted
                      ? isMinimal
                        ? 'rgba(255, 255, 255, 0.08)'
                        : 'rgba(10, 10, 10, 0.08)'
                      : 'transparent',
                  }}
                >
                  <span>{group}</span>
                  {isSelected && <Check size={15} strokeWidth={2.5} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Roads on/off toggle */}
      <div className="relative">
        <button
          type="button"
          data-surface=""
          data-roads-toggle="true"
          aria-pressed={roadsOn}
          onClick={() => onToggleRoads?.()}
          className="inline-flex items-center gap-2.5 px-3.5 font-medium leading-none cursor-pointer transition-colors"
          style={controlStyle}
        >
          <span>Roads</span>
          <span
            aria-hidden="true"
            className="relative inline-flex items-center shrink-0"
            style={{
              width: '2rem',
              height: '1.125rem',
              borderRadius: isMinimal ? '9999px' : 0,
              background: roadsOn
                ? calmGreen
                : isMinimal
                  ? 'rgba(255, 255, 255, 0.18)'
                  : '#D1D5DB',
              border: isMinimal ? 'none' : '1.5px solid #0A0A0A',
              transition: 'background-color 180ms ease',
            }}
          >
            <span
              style={{
                width: '0.75rem',
                height: '0.75rem',
                borderRadius: isMinimal ? '9999px' : 0,
                background: '#FFFFFF',
                border: isMinimal ? 'none' : '1px solid #0A0A0A',
                transform: roadsOn ? 'translateX(0.95rem)' : 'translateX(0.15rem)',
                transition: 'transform 180ms ease',
              }}
            />
          </span>
        </button>

        {showHint && (
          <div
            role="status"
            data-roads-hint="true"
            className="absolute left-0 mt-2 flex items-center gap-2 px-3 py-1.5 text-[0.75rem] font-medium whitespace-nowrap z-25"
            style={{
              background: isMinimal ? 'rgba(18, 19, 23, 0.94)' : '#FFFFFF',
              border: `1.5px solid ${calmGreen}`,
              borderRadius: isMinimal ? '0.5rem' : 0,
              color: calmGreen,
              boxShadow: isMinimal ? '0 8px 20px rgba(0,0,0,0.4)' : `2px 2px 0 0 ${calmGreen}`,
            }}
          >
            <span>Turn on roads to see traffic</span>
            <button
              type="button"
              aria-label="Dismiss roads hint"
              onClick={() => {
                roadHintDismissedForSession = true;
                setHintDismissed(true);
              }}
              className="inline-flex items-center justify-center bg-transparent border-none cursor-pointer p-0"
              style={{ color: calmGreen }}
            >
              <X size={13} strokeWidth={2.5} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Suggest icon button */}
      {showSuggest && onOpenSuggest && (
        <button
          type="button"
          data-district-suggest-btn="true"
          data-surface=""
          aria-label="Suggest"
          title="Suggest"
          onClick={(e) => onOpenSuggest(null, e.currentTarget)}
          className="inline-flex items-center justify-center cursor-pointer transition-colors"
          style={{
            ...controlStyle,
            width: 'var(--chip-h)',
            padding: 0,
          }}
        >
          <MessageSquarePlus size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
