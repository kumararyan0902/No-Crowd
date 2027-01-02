import { useEffect, useId, useRef, useState } from 'react';
import { LogOut, UserRound } from 'lucide-react';
import { useTheme } from '../theme/ThemeContext.jsx';
import { supabase } from '../services/supabaseClient.js';
import { signInWithGoogle, signOutUser } from '../services/authService.js';

function getUserDisplayName(user) {
  const meta = user?.user_metadata || {};
  return String(meta.full_name || meta.name || user?.email || 'Account').trim();
}

function getUserInitial(user) {
  const name = getUserDisplayName(user);
  return name ? name[0].toUpperCase() : 'U';
}

export default function AccountButton({ placement = 'district' }) {
  const { theme } = useTheme();
  const isMinimal = theme === 'minimal';
  const menuId = useId();

  const containerRef = useRef(null);
  const triggerRef = useRef(null);

  const [authState, setAuthState] = useState({ status: supabase?.auth ? 'loading' : 'ready', user: null });
  const [imgFailed, setImgFailed] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1024
  );

  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= 1024);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!supabase?.auth) {
      setAuthState({ status: 'ready', user: null });
      return undefined;
    }
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) {
          setAuthState({ status: 'ready', user: data?.session?.user ?? null });
        }
      })
      .catch(() => {
        if (mounted) setAuthState({ status: 'ready', user: null });
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) {
        setAuthState({ status: 'ready', user: session?.user ?? null });
        setImgFailed(false);
      }
    });

    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  // Mutual exclusion & close on outside click / Escape
  useEffect(() => {
    const onCloseMenus = (e) => {
      if (e?.detail?.source !== 'account-menu') {
        setIsMenuOpen(false);
      }
    };
    window.addEventListener('nocrowd:close-menus', onCloseMenus);
    return () => window.removeEventListener('nocrowd:close-menus', onCloseMenus);
  }, []);

  useEffect(() => {
    if (!isMenuOpen) return undefined;
    const onPointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsMenuOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isMenuOpen]);

  const user = authState.user;
  const isPhone = !isDesktop;
  const isHome = placement === 'home';

  const baseBoxStyle = isMinimal
    ? {
        background: 'var(--min-control-bg)',
        border: '1px solid var(--min-control-border)',
        borderRadius: isPhone ? '0.625rem' : 'calc(var(--toggle-h, 2.5rem) / 2)',
        color: 'var(--min-text)',
        fontFamily: 'var(--min-font-ui)',
        boxShadow: 'var(--min-control-shadow)',
      }
    : {
        background: 'var(--surface)',
        border: '0.125rem solid var(--cream)',
        borderRadius: 0,
        color: 'var(--cream)',
        fontFamily: 'var(--font-button)',
        boxShadow: '0.1875rem 0.1875rem 0 0 var(--cream)',
      };

  const positionClass = isPhone
    ? isHome
      ? 'account-btn account-btn--phone-home'
      : 'account-btn account-btn--phone-district'
    : isHome
      ? 'account-btn account-btn--desktop-home'
      : 'account-btn account-btn--desktop-district';

  const sizeStyle = isPhone
    ? {
        width: '44px',
        height: '44px',
        minWidth: '44px',
        minHeight: '44px',
      }
    : {
        height: 'var(--toggle-h, 2.5rem)',
        minHeight: 'var(--toggle-h, 2.5rem)',
      };

  // State 1: Loading placeholder (same size, no flicker)
  if (authState.status === 'loading') {
    return (
      <div
        className={`${positionClass} pointer-events-none`}
        data-account-state="loading"
        aria-hidden="true"
        style={{
          ...sizeStyle,
          width: isPhone ? '44px' : '5.25rem',
        }}
      />
    );
  }

  // State 2: Signed out
  if (!user) {
    return (
      <div ref={containerRef} className={positionClass} data-account-state="signed-out">
        <button
          ref={triggerRef}
          type="button"
          data-account-signin="true"
          data-surface=""
          aria-label="Sign in"
          disabled={busy || !supabase?.auth}
          onClick={async () => {
            setBusy(true);
            const res = await signInWithGoogle();
            if (!res.ok) setBusy(false);
          }}
          className={`inline-flex items-center justify-center cursor-pointer disabled:opacity-50 ${
            isPhone ? 'p-0' : 'px-3.5 text-[0.8125rem] font-medium whitespace-nowrap'
          }`}
          style={{
            ...baseBoxStyle,
            ...sizeStyle,
            boxSizing: 'border-box',
          }}
        >
          {isPhone ? (
            <UserRound size={18} strokeWidth={2} aria-hidden="true" />
          ) : (
            <span>Sign in</span>
          )}
        </button>
      </div>
    );
  }

  // State 3: Signed in (avatar + menu)
  const avatarUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';
  const displayName = getUserDisplayName(user);
  const email = String(user?.email || '').trim();
  const initial = getUserInitial(user);
  const showPhoto = Boolean(avatarUrl) && !imgFailed;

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

  const avatarSize = isPhone ? '44px' : 'var(--toggle-h, 2.5rem)';

  return (
    <div ref={containerRef} className={positionClass} data-account-state="signed-in">
      <button
        ref={triggerRef}
        type="button"
        data-account-avatar-btn="true"
        data-surface=""
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        aria-controls={isMenuOpen ? menuId : undefined}
        onClick={() => {
          setIsMenuOpen((prev) => {
            const next = !prev;
            if (next && typeof window !== 'undefined') {
              window.dispatchEvent(
                new CustomEvent('nocrowd:close-menus', { detail: { source: 'account-menu' } })
              );
            }
            return next;
          });
        }}
        className="inline-flex items-center justify-center overflow-hidden p-0 cursor-pointer"
        style={{
          ...baseBoxStyle,
          boxSizing: 'border-box',
          width: avatarSize,
          height: avatarSize,
          minWidth: avatarSize,
          minHeight: avatarSize,
          borderRadius: isMinimal ? '9999px' : 0,
        }}
      >
        {showPhoto ? (
          <img
            src={avatarUrl}
            alt={displayName}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="text-[0.875rem] font-bold leading-none select-none"
          >
            {initial}
          </span>
        )}
      </button>

      {isMenuOpen && (
        <div
          id={menuId}
          role="menu"
          aria-label="Account menu"
          data-account-menu="true"
          className="account-menu-fade absolute right-0 mt-2 w-[14rem] py-2 z-50"
          style={menuStyle}
        >
          <div className="px-3.5 pb-2 border-b" style={{ borderColor: isMinimal ? 'rgba(255,255,255,0.1)' : 'var(--line)' }}>
            <p className="m-0 text-[0.875rem] font-semibold truncate">{displayName}</p>
            {email && (
              <p className="m-0 mt-0.5 text-[0.75rem] opacity-70 truncate">{email}</p>
            )}
          </div>
          <button
            type="button"
            role="menuitem"
            data-account-logout="true"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await signOutUser();
              setBusy(false);
              setIsMenuOpen(false);
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 min-h-[44px] text-left text-[0.84375rem] font-medium bg-transparent border-none cursor-pointer hover:opacity-80 disabled:opacity-50"
            style={{ color: 'inherit' }}
          >
            <LogOut size={16} strokeWidth={2} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      )}
    </div>
  );
}
