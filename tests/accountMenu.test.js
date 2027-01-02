import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('AccountButton shows Sign in text on both desktop and phone when signed out, and avatar only for a real user', () => {
  const src = read('src/components/AccountButton.jsx');

  // Three states
  assert.match(src, /data-account-state="loading"/);
  assert.match(src, /data-account-state="signed-out"/);
  assert.match(src, /data-account-state="signed-in"/);

  // Signed out: "Sign in" text, no UserRound icon, no avatar
  assert.match(src, /aria-label="Sign in"/);
  assert.match(src, /<span>Sign in<\/span>/);
  assert.doesNotMatch(src, /UserRound/);
  assert.match(src, /const hasRealUser = Boolean\(user && \(user\.id \|\| user\.email\)\);/);
  assert.match(src, /if \(!hasRealUser\)/);
  assert.match(src, /signInWithGoogle\(\)/);

  // Avatar with referrerPolicy and fallback initial on missing/error photo
  assert.match(src, /referrerPolicy="no-referrer"/);
  assert.match(src, /onError=\{\(\) => setImgFailed\(true\)\}/);
  assert.match(src, /const showPhoto = Boolean\(avatarUrl\) && !imgFailed;/);
  assert.match(src, /getUserInitial\(user\)/);

  // Menu shows name (ellipsis), email, and Log out with LogOut icon
  assert.match(src, /role="menu"/);
  assert.match(src, /truncate/);
  assert.match(src, /<LogOut/);
  assert.match(src, /<span>Log out<\/span>/);
  assert.match(src, /await signOutUser\(\);/);
  assert.match(src, /setIsMenuOpen\(false\);/);

  // Close on Escape, outside click, and mutual exclusion event
  assert.match(src, /e\.key === 'Escape'/);
  assert.match(src, /document\.addEventListener\('pointerdown'/);
  assert.match(src, /nocrowd:close-menus/);

  // Theme styles: rounded minimal vs square brutalist avatar
  assert.match(src, /borderRadius:\s*isMinimal \? '9999px' : 0/);
});

test('AccountButton is mounted ONLY on the landing page top right, never on the district screen', () => {
  const appSrc = read('src/App.jsx');
  const css = read('src/index.css');

  // Landing only, old AuthControl removed
  assert.match(appSrc, /viewMode === 'landing' && <AccountButton placement="home" \/>/);
  assert.doesNotMatch(appSrc, /<AccountButton placement="district"/);
  assert.doesNotMatch(appSrc, /AuthControl/);

  // District theme toggle restored (no district offset override)
  assert.doesNotMatch(css, /\.theme-slider--district-top\s*\{\s*right:/);
  // Landing top-right 16px inside safe area, theme toggle left of it with 12px gap
  assert.match(css, /\.account-btn--home\s*\{[\s\S]*?top:\s*max\(16px, env\(safe-area-inset-top, 0px\)\);[\s\S]*?right:\s*max\(16px, env\(safe-area-inset-right, 0px\)\);/);
  assert.match(css, /\.theme-slider--home\s*\{[\s\S]*?\+ 5\.25rem \+ 12px\)/);
  assert.match(css, /accountMenuFadeIn 150ms ease/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.account-menu-fade/);
});
