import { useEffect, useState } from 'react';
import { useTheme } from '../theme/ThemeContext.jsx';
import { supabase } from '../services/supabaseClient.js';
import { signInWithGoogle, signOutUser } from '../services/authService.js';

function getUserInitial(user) {
  const meta = user?.user_metadata || {};
  const label = String(meta.full_name || meta.name || user?.email || 'U').trim();
  return label ? label[0].toUpperCase() : 'U';
}

/**
 * Single Google sign-in / sign-out control shown ONLY at the top of the landing page.
 */
export default function AuthControl() {
  const { theme } = useTheme();
  const [user, setUser] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase?.auth) return undefined;
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (mounted) setUser(data?.session?.user ?? null);
      })
      .catch(() => {});

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      sub?.subscription?.unsubscribe?.();
    };
  }, []);

  if (!supabase) return null;

  const isMinimal = theme === 'minimal';
  const btnClass = isMinimal
    ? 'inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-white/90 hover:bg-white/10 transition cursor-pointer'
    : 'inline-flex items-center gap-2 rounded-full border-[1.5px] border-[#0A0A0A] bg-white px-3 py-1.5 text-xs font-semibold text-[#0A0A0A] hover:bg-[#ECEDEF] transition cursor-pointer';

  if (user) {
    const avatarUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';
    const initial = getUserInitial(user);
    return (
      <div className="flex items-center gap-2" data-auth-control="landing">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="Signed-in account avatar"
            className="h-7 w-7 rounded-full border border-black/20 object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span
            aria-hidden="true"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
              isMinimal ? 'bg-white/15 text-white' : 'bg-[#0A0A0A] text-white'
            }`}
          >
            {initial}
          </span>
        )}
        <button
          type="button"
          className={btnClass}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            await signOutUser();
            setBusy(false);
          }}
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div data-auth-control="landing">
      <button
        type="button"
        className={btnClass}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await signInWithGoogle();
          if (!res.ok) setBusy(false);
        }}
      >
        Sign in with Google
      </button>
    </div>
  );
}
