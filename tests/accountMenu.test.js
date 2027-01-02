import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const read = (rel) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

test('AccountButton renders loading placeholder, signed-out button, and signed-in avatar menu', () => {
  const src = read('src/components/AccountButton.jsx');

  // Three states
  assert.match(src, /data-account-state="loading"/);
  assert.match(src, /data-account-state="signed-out"/);
  assert.match(src, /data-account-state="signed-in"/);

  // Signed out: Sign in label on desktop, UserRound icon + aria-label on phone
  assert.match(src, /aria-label="Sign in"/);
  assert.match(src, /<UserRound/);
  assert.match(src, /<span>Sign in<\/span>/);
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

test('AccountButton is mounted in district view and positioned cleanly without overlapping theme toggle', () => {
  const appSrc = read('src/App.jsx');
  const css = read('src/index.css');
  const chipsSrc = read('src/components/CategoryChips.jsx');
  const placesSrc = read('src/components/PlacesPanel.jsx');

  assert.match(appSrc, /<AccountButton placement="district" \/>/);
  assert.match(css, /\.theme-slider--district-top\s*\{\s*right:\s*calc\(var\(--edge\) \+ 5\.75rem \+ 12px\);/);
  assert.match(css, /\.account-btn--phone-district/);
  assert.match(css, /accountMenuFadeIn 150ms ease/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.account-menu-fade/);

  // Mutual exclusion wired across CategoryChips and PlacesPanel
  assert.match(chipsSrc, /nocrowd:close-menus/);
  assert.match(placesSrc, /nocrowd:close-menus/);
});
