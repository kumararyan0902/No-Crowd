import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, MessageSquarePlus, X } from 'lucide-react';
import { FILTER_GROUPS } from '../utils/timeProfiles';
import { useTheme } from '../theme/ThemeContext.jsx';
import ThemeSlider from './ThemeSlider';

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
    const onCloseMenus = (e) => {
      if (e?.detail?.source !== 'category-dropdown') {
        setIsOpen(false);
      }
    };
    window.addEventListener('nocrowd:close-menus', onCloseMenus);
    return () => window.removeEventListener('nocrowd:close-menus', onCloseMenus);
  }, []);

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
    if (typeof document === 'undefined') {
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
    const observer =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => syncChipsBottom())
        : null;
    if (observer && containerRef.current) {
      observer.observe(containerRef.current);
    }
    return () => {
      window.removeEventListener('resize', syncChipsBottom);
      observer?.disconnect();
      document.documentElement.style.removeProperty('--chips-bottom');
    };
  }, [isDesktop]);

  const controlHeight = isDesktop ? 'var(--chip-h)' : '44px';

  const controlStyle = isMinimal
    ? {
        height: controlHeight,
        minHeight: controlHeight,
        background: 'var(--min-control-bg)',
        border: '1px solid var(--min-control-border)',
        borderRadius: 'calc(var(--chip-h) / 2)',
        color: 'var(--min-text)',
        fontFamily: 'var(--min-font-ui)',
        fontSize: isDesktop ? 'var(--chip-text)' : '0.8125rem',
        boxShadow: 'var(--min-control-shadow)',
      }
    : {
        height: controlHeight,
        minHeight: controlHeight,
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: 'var(--cream)',
        fontFamily: 'var(--font-button)',
        fontSize: isDesktop ? 'var(--chip-text)' : '0.8125rem',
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
      data-second-row="true"
      className={
        isDesktop
          ? 'nc-layout-chips fixed overflow-visible z-20 flex items-center flex-nowrap pointer-events-auto'
          : 'nc-layout-chips fixed overflow-visible z-25 flex items-center justify-between flex-nowrap pointer-events-none'
      }
      style={
        isDesktop
          ? {
              top: 'calc(var(--edge) + var(--row-h) + var(--chip-row-gap))',
              left: 'var(--edge)',
              gap: '0.5rem',
            }
          : {
              top: 'calc(var(--topbar-bottom, 4.5rem) + 0.5rem)',
              left: 'max(var(--edge), env(safe-area-inset-left, 0px))',
              right: 'max(var(--edge), env(safe-area-inset-right, 0px))',
              gap: '0.375rem',
            }
      }
    >
      <div
        className="flex items-center flex-nowrap pointer-events-auto min-w-0"
        style={{ gap: isDesktop ? '0.5rem' : '0.375rem' }}
      >
        {/* Showing dropdown */}
        <div className="relative shrink-0">
          <button
            ref={triggerRef}
            type="button"
            data-surface=""
            data-category-dropdown="true"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
            aria-controls={isOpen ? menuId : undefined}
            onClick={() => {
              setIsOpen((prev) => {
                const next = !prev;
                if (next && typeof window !== 'undefined') {
                  window.dispatchEvent(
                    new CustomEvent('nocrowd:close-menus', { detail: { source: 'category-dropdown' } })
                  );
                }
                return next;
              });
            }}
            className={
              isDesktop
                ? 'inline-flex items-center justify-between gap-2 px-4 font-medium leading-none cursor-pointer transition-colors'
                : 'inline-flex items-center justify-between gap-1 px-2.5 font-medium leading-none cursor-pointer transition-colors whitespace-nowrap'
            }
            style={controlStyle}
          >
            <span>{isDesktop ? `Showing: ${activeChip}` : activeChip}</span>
            {isOpen ? (
              <ChevronUp size={isDesktop ? 16 : 14} strokeWidth={2} aria-hidden="true" />
            ) : (
              <ChevronDown size={isDesktop ? 16 : 14} strokeWidth={2} aria-hidden="true" />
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
                      minHeight: isDesktop ? undefined : '44px',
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
        <div className="relative shrink-0">
          <button
            type="button"
            data-surface=""
            data-roads-toggle="true"
            aria-pressed={roadsOn}
            onClick={() => onToggleRoads?.()}
            className={
              isDesktop
                ? 'inline-flex items-center gap-2.5 px-3.5 font-medium leading-none cursor-pointer transition-colors'
                : 'inline-flex items-center gap-1.5 px-2.5 font-medium leading-none cursor-pointer transition-colors whitespace-nowrap'
            }
            style={controlStyle}
          >
            <span>Roads</span>
            <span
              aria-hidden="true"
              className="relative inline-flex items-center shrink-0"
              style={{
                width: isDesktop ? '2rem' : '1.75rem',
                height: isDesktop ? '1.125rem' : '1rem',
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
                  width: isDesktop ? '0.75rem' : '0.6875rem',
                  height: isDesktop ? '0.75rem' : '0.6875rem',
                  borderRadius: isMinimal ? '9999px' : 0,
                  background: '#FFFFFF',
                  border: isMinimal ? 'none' : '1px solid #0A0A0A',
                  transform: roadsOn
                    ? isDesktop
                      ? 'translateX(0.95rem)'
                      : 'translateX(0.85rem)'
                    : 'translateX(0.15rem)',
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
                style={{ color: calmGreen, minWidth: '24px', minHeight: '24px' }}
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
            className="inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            style={{
              ...controlStyle,
              width: controlHeight,
              minWidth: controlHeight,
              padding: 0,
            }}
          >
            <MessageSquarePlus size={isDesktop ? 18 : 17} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Right side on phone: existing sun/moon toggle */}
      {!isDesktop && (
        <div className="shrink-0 pointer-events-auto">
          <ThemeSlider placement="district-inline" />
        </div>
      )}
    </div>
  );
}
