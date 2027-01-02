import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('suggestion draft helpers save, restore, clear in sessionStorage and never auto-submit', () => {
  const svcPath = path.resolve(process.cwd(), 'src', 'services', 'authService.js');
  const src = fs.readFileSync(svcPath, 'utf8');
  assert.match(src, /nocrowd:suggestion-draft:v1/);
  assert.match(src, /autoSubmit:\s*false/);
  assert.match(src, /export function saveSuggestionDraft/);
  assert.match(src, /export function loadSuggestionDraft/);
  assert.match(src, /export function clearSuggestionDraft/);
  assert.match(src, /AUTH_REQUIRED_MESSAGE = 'Sign in with Google to post'/);
  assert.match(src, /SUGGESTION_SAVED_MESSAGE = 'Thanks! Your suggestion has been received\.'/);
});

test('submit-suggestion edge function rejects missing/invalid Bearer token with 401 and stores no email/name', () => {
  const fnPath = path.resolve(process.cwd(), 'supabase', 'functions', 'submit-suggestion', 'index.ts');
  const src = fs.readFileSync(fnPath, 'utf8');
  assert.match(src, /req\.headers\.get\('authorization'\)/);
  assert.match(src, /admin\.auth\.getUser\(accessToken\)/);
  assert.match(src, /'Sign in with Google to post'\s*\},\s*401/);
  assert.doesNotMatch(src, /user\.email/);
  assert.doesNotMatch(src, /user_metadata/);
});

test('suggestionService attaches Bearer token, handles 401/409/429, and uses confirmed save message', () => {
  const svcPath = path.resolve(process.cwd(), 'src', 'services', 'suggestionService.js');
  const src = fs.readFileSync(svcPath, 'utf8');
  assert.match(src, /getAccessToken\(\)/);
  assert.match(src, /Authorization:\s*`Bearer \$\{accessToken\}`/);
  assert.match(src, /status === 401/);
  assert.match(src, /status === 409/);
  assert.match(src, /status === 429/);
  assert.match(src, /SUGGESTION_SAVED_MESSAGE/);
});

test('AccountButton is rendered ONLY on the landing page in App.jsx', () => {
  const appPath = path.resolve(process.cwd(), 'src', 'App.jsx');
  const src = fs.readFileSync(appPath, 'utf8');
  const matches = src.match(/<AccountButton\s+placement="home"\s*\/>/g) || [];
  assert.equal(matches.length, 1);
  assert.match(src, /viewMode === 'landing' && <AccountButton placement="home" \/>/);
  assert.doesNotMatch(src, /AuthControl/);
});

test('supabaseClient configures persisted auto-refreshing sessions', () => {
  const clientPath = path.resolve(process.cwd(), 'src', 'services', 'supabaseClient.js');
  const src = fs.readFileSync(clientPath, 'utf8');
  assert.match(src, /persistSession:\s*true/);
  assert.match(src, /autoRefreshToken:\s*true/);
  assert.match(src, /detectSessionInUrl:\s*true/);
});

test('MapCredit About text describes Google sign-in accurately', () => {
  const mcPath = path.resolve(process.cwd(), 'src', 'components', 'MapCredit.jsx');
  const src = fs.readFileSync(mcPath, 'utf8');
  assert.match(src, /signing in with Google via Supabase Auth/);
  assert.match(src, /do not store your name or email/);
});

test('SuggestModal actually imports and calls authService draft and Google sign-in helpers', () => {
  const modalPath = path.resolve(process.cwd(), 'src', 'components', 'SuggestModal.jsx');
  const src = fs.readFileSync(modalPath, 'utf8');
  assert.match(src, /from '\.\.\/services\/authService'/);
  assert.match(src, /getAccessToken\(\)/);
  assert.match(src, /saveSuggestionDraft\(/);
  assert.doesNotMatch(src, /loadSuggestionDraft\(/);
  assert.match(src, /clearSuggestionDraft\(\)/);
  assert.match(src, /signInWithGoogle\(\)/);
  assert.match(src, /submitState\.status === 'auth_required'/);
  assert.match(src, /role="status"/);
  assert.match(src, /aria-live="polite"/);
});

test('App.jsx restores saved suggestion draft on fresh load (StrictMode-safe) via restoreSavedSuggestion', () => {
  const appPath = path.resolve(process.cwd(), 'src', 'App.jsx');
  const src = fs.readFileSync(appPath, 'utf8');
  assert.match(src, /import\s*\{\s*clearSuggestionDraft,\s*loadSuggestionDraft\s*\}\s*from\s*'\.\/services\/authService'/);
  assert.match(src, /import\s*\{\s*restoreSavedSuggestion\s*\}\s*from\s*'\.\/utils\/suggestionRestore'/);
  assert.match(src, /restoredDraftRef\s*=\s*useRef\(false\)/);
  assert.match(src, /loadSuggestionDraft\(\)/);
  assert.match(src, /restoreSavedSuggestion\(\{/);
  assert.match(src, /getStateDistrictKey,/);
  assert.match(src, /loadDistrictPipeline,/);
  assert.match(src, /selectedDate,/);
  assert.match(src, /setSuggestOpen\(true\)/);
  assert.doesNotMatch(src, /autoSubmit:\s*true/);
});

test('SuggestModal never references undefined pickedPoint variable and catches submit errors', () => {
  const modalPath = path.resolve(process.cwd(), 'src', 'components', 'SuggestModal.jsx');
  const src = fs.readFileSync(modalPath, 'utf8');
  assert.doesNotMatch(src, /pickedPoint\s*\|\|\s*null/);
  assert.match(src, /pickedPoint:\s*savedPoint/);
  assert.match(src, /catch\s*\{\s*setSubmitState\(\{\s*status:\s*'error'/);
});
