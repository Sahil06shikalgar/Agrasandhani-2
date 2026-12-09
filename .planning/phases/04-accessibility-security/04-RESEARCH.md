# Phase 4 Research — Accessibility & Local Security

**Researched:** 2026-12-08
**Status:** Ready for planning
**Sources:** codebase inspection, WCAG 2.1 contrast math, WebCrypto/Capacitor behavior, `04-CONTEXT.md`

## Part A — Local Security

### Password format (D-01)

```
pbkdf2$210000$<base64(salt)>$<base64(hash)>
```
- Salt: 16 random bytes (`crypto.getRandomValues`). Hash: 32 bytes from PBKDF2-SHA256, 210,000 iterations.
- `importKey('raw', utf8(password), 'PBKDF2', false, ['deriveBits'])` + `deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210000 }, key, 256)`.
- Store base64 (standard, padded) via a small `bytesToBase64`/`base64ToBytes` helper; do not use `btoa` on Unicode passwords (encode first).
- Legacy hash: current `hashPassword` is a 32-bit rolling hash → `hash.toString(16)` (may be negative). Detection: `!stored.startsWith('pbkdf2$')`.

### API (`src/lib/authCrypto.ts`)

```ts
export const PBKDF2_ITERATIONS = 210_000;
export class CryptoUnavailableError extends Error {}
export interface HashOptions { salt?: Uint8Array; iterations?: number }
export function isCryptoAvailable(): boolean;
export function isLegacyHash(stored: string): boolean;
export async function hashPasswordAsync(raw: string, opts?: HashOptions): Promise<string>;
export async function verifyPassword(stored: string, raw: string): Promise<boolean>;
```
- `hashPasswordAsync` throws `CryptoUnavailableError` when `globalThis.crypto?.subtle` is missing or `deriveBits` is unavailable (insecure context / old WebView). Deterministic salt injection exists **only** for tests.
- `verifyPassword`:
  - PBKDF2 record → parse 4 segments, validate iteration count is a positive integer, decode salt/hash, derive, compare **constant-time** (XOR loop). Malformed → `false` (never throw).
  - Legacy record → `stored === hashPassword(raw)`.
- Keep `hashPassword` exported from `storage.ts` but mark deprecated in a comment (tests/migration reference it). Do not remove.

### Capacitor crypto availability

- iOS WKWebView with the default `capacitor://localhost` custom scheme is **not guaranteed** to be a secure context; `crypto.subtle` may be `undefined`. Android uses `https://localhost` and is secure.
- Do **not** change `iosScheme` to `https`: it changes the origin, orphaning existing `localStorage` (`agrasandhani_*`) and IndexedDB data.
- D-03 behavior:
  - PBKDF2 record + no subtle → sign-in fails with: “This device's WebView does not support secure password verification. Open the app in Safari/Chrome on this device or reset the account on a device with WebCrypto.”
  - Legacy record + no subtle → legacy sign-in still works (no migration possible).
  - Sign-up with no subtle → store legacy hash and set `authInfo`/warning: “Security warning: this device cannot use PBKDF2; the password is stored with the legacy hash. Sign in on a WebCrypto-capable device to upgrade.”
- No pure-JS PBKDF2 fallback in v1.1 (slow, large); D-03 explicitly permits the failure path.

### AuthContext changes

| Function | Change |
|----------|--------|
| `signIn` | `await verifyPassword(found.passwordHash, password)`; on success, if `isLegacyHash`, best-effort `hashPasswordAsync` + `saveStoredUsers` (migration failure must not block sign-in) |
| `signUp` | `await hashPasswordAsync(password)`; on `CryptoUnavailableError`, fall back to `hashPassword` + set warning message |
| `resetPassword` | `await hashPasswordAsync(newPassword)`; same fallback rule |
| `signInGmailLocal` | uses `hashPassword(normalized)` only for a synthetic ID; leave unchanged |
| `updateProfileAndSettings` | merges `settings`; ensure a corrupt `settings` object is replaced with defaults |

- `signIn`/`signUp`/`resetPassword` already return `Promise<boolean>`, so async hashing is non-breaking.
- PBKDF2 at 210k iterations ≈ 50–150 ms on iPad; run only on submit.

### Corrupt auth data (D-05)

`src/lib/storage.ts`:
```ts
export function loadStoredUsers(): StoredUserRecord[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(USERS_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((u): u is StoredUserRecord =>
      !!u && typeof u.id === 'string' && typeof u.email === 'string' &&
      typeof u.passwordHash === 'string' && typeof u.name === 'string'
    );
  } catch { return []; }
}
export function loadSessionUser(): User | null {
  try {
    const parsed = JSON.parse(...);
    if (!parsed || typeof parsed.id !== 'string' || typeof parsed.email !== 'string' || typeof parsed.name !== 'string') {
      localStorage.removeItem(SESSION_KEY); return null;
    }
    return { ...parsed, settings: { ...DEFAULT_USER_SETTINGS, ...(parsed.settings ?? {}) } };
  } catch { localStorage.removeItem(SESSION_KEY); return null; }
}
```
- Never throw during bootstrap. Invalid entries are dropped; duplicate emails remain tolerated (sign-up checks case-insensitively).

## Part B — Accessibility

### Focus trap (`src/hooks/useFocusTrap.ts`)

```ts
export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement>,
  active: boolean,
  onEscape?: () => void
): void;
```
- On `active=true`: store `document.activeElement`; focus first focusable in container (fallback: container with `tabIndex=-1`).
- Keydown listener on the container:
  - `Escape`: `event.stopPropagation()`, call `onEscape`.
  - `Tab`: collect visible, non-disabled focusables (`a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])`, filter `offsetParent !== null`), wrap first/last.
- Cleanup restores focus to the stored trigger if still connected.
- This is the single shared implementation (D-07). No per-modal copies.

### Modal inventory (all `role="dialog"` overlays)

| File | Line | Modal |
|------|------|-------|
| `src/components/studio/PdfStudioModal.tsx` | ~941 | PDF Studio |
| `src/components/workspace/WorkspaceShell.tsx` | ~588 | Export & Share |
| `src/components/workspace/WorkspaceShell.tsx` | ~692 | Project share/collaborators |
| `src/components/library/LibraryScreen.tsx` | ~847 | Create/rename project |
| `src/components/library/LibraryScreen.tsx` | ~907 | Import/alert dialog |
| `src/components/workspace/WorkspaceCanvas.tsx` | ~2281 | Mobile card dialog |
| `src/components/reader/PdfReader.tsx` | ~2857 | Reader capture/confirm modal |

Apply: ref on the modal card (not backdrop), `useFocusTrap(ref, open, close)`, `aria-labelledby` pointing at the modal heading, `aria-modal="true"` already present. Escape closes only the topmost overlay (hook stops propagation).

### Keyboard / semantics

- `RightPaneNav.tsx` currently uses `aria-pressed` on tab-like buttons. Convert the group to `role="tablist"` with `role="tab"` + `aria-selected` + `aria-controls`; keep click handlers.
- Mobile tab bar (`WorkspaceShell`) has 4 tabs; add `role="tablist"`/`role="tab"`/`aria-selected` (or keep buttons with `aria-current="page"` if tab panels are not ARIA-connected — choose tabs because panels are swapped).
- Reader tool buttons already have many `aria-label`s; add `aria-pressed` to Pencil-only, markup mode, ink mode, thumbnails toggle, and panel toggles.
- Custom clickable `div`s: `WorkspaceCanvas` card drag headers are interactive but not buttons; add `role="button"`, `tabIndex={0}`, Enter/Space activation for jump/select. Do not convert drag surfaces into `<button>` (breaks pointer drag); use ARIA + key handlers.
- Icon-only buttons: every `className="icon-btn"` must have `aria-label` (audit via grep for `<button` without text and without aria-label).
- Status regions: save state, restore result, OCR progress → `role="status"`/`aria-live="polite"`; errors → `role="alert"`.

### CSS focus (D-09)

`app.css` already has:
```css
button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,[tabindex]:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
```
Extend to `a:focus-visible, [role="button"]:focus-visible, [role="tab"]:focus-visible`, and add a dark-surface override only if the accent ring is insufficient (use `outline-color: var(--accent)`; tokens already flip per theme). Do not remove any outline.

### Reduced motion (D-14)

Append:
```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
    scroll-behavior: auto !important;
  }
  .hl-pulse, .pdf-jump-hit { animation: none !important; }
}
```
Keep opacity fades unnecessary; instant is acceptable. No JS animation changes needed (canvas pointer interactions are direct manipulation, not decorative).

### Contrast audit (D-15)

Current tokens (body text):

| Theme | `--text` / `--bg` | Est. ratio | `--text-muted` / `--bg` | Est. ratio |
|-------|-------------------|-----------|--------------------------|-----------|
| light | #0a0a0a / #ffffff | ~19.4:1 ✓ | #525252 / #ffffff | ~7.6:1 ✓ |
| paper | #1c1917 / #f7f3ea | ~14.8:1 ✓ | #57534e / #f7f3ea | ~6.9:1 ✓ |
| sepia | #2c2116 / #efe5d3 | ~11.9:1 ✓ | #66523d / #efe5d3 | ~5.3:1 ✓ |
| slate | #f3f4f6 / #181a1f | ~15.2:1 ✓ | #9ca3af / #181a1f | ~5.9:1 ✓ |
| dark | #fafafa / #09090b | ~19.9:1 ✓ | #a1a1aa / #09090b | ~7.6:1 ✓ |

At-risk token: **`--accent` used as text on dark surfaces** — slate `#3b82f6` on `#20232a` ≈ 3.9:1 (fails 4.5:1); dark `#3b82f6` on `#121215` ≈ 4.4:1 (borderline). Fix by lightening only:
- slate `--accent: #60a5fa`, `--accent-hover: #93c5fd`
- dark `--accent: #60a5fa`, `--accent-hover: #93c5fd`
- keep accent-soft/background hues unchanged.
Also check `--text-secondary` per theme and accent text on `--accent-soft`; adjust lightness only if < 4.5:1.

Automate with `tests/contrast.test.ts`: parse `app.css` theme blocks, resolve hex tokens, compute WCAG ratio, assert `--text`/`--text-secondary`/`--text-muted` vs `--bg` and `--surface` ≥ 4.5, and `--accent` vs `--surface` ≥ 4.5 (skip rgba tokens; only assert hex values).

### Axe-core (D-16)

- `axe-core@4.14.1` as devDependency only (no runtime import).
- `tests/a11y.test.tsx`:
  ```ts
  import axe from 'axe-core';
  const results = await axe.run(container, {
    rules: { 'color-contrast': { enabled: false } }, // jsdom has no layout/paint
  });
  const serious = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious');
  expect(serious).toEqual([]);
  ```
- Screens: AuthScreen; LibraryScreen with demo user + seeded sample; WorkspaceShell after opening the sample project (reuse `tests/ui.test.tsx` demo flow). Reader/canvas axe runs only on the visible shell; canvas internals are pixel content and out of scope for v1.1.
- jsdom limitations: no layout → `color-contrast` disabled (covered by `contrast.test.ts`); `region` rule may flag canvas; keep default rules and fix real issues rather than disabling broadly. If a rule is structurally inapplicable (e.g., `aria-hidden-focus` on canvas), document the exception in the test with a comment.

## Test Strategy

- `tests/authCrypto.test.ts` — deterministic salt hash format; verify correct/wrong; legacy verify; malformed stored strings; unavailable-subtle behavior (temporarily define `crypto.subtle` as undefined via `vi.stubGlobal`); iteration count parsing.
- `tests/authStorage.test.ts` — corrupt users JSON → `[]`; non-array → `[]`; invalid entries dropped; corrupt session clears key; valid session preserved. AuthContext legacy migration test via rendering `<AuthScreen>`/provider and seeding a legacy user, signing in, asserting `passwordHash` starts with `pbkdf2$`.
- `tests/focusTrap.test.tsx` — open modal, first element focused; Tab wraps; Escape calls close; trigger focus restored.
- `tests/a11y.test.tsx` — axe zero critical/serious on auth/library/workspace; tab semantics `aria-selected`; icon-only buttons have accessible names (query `button` with no text → `aria-label` or `title`).
- `tests/contrast.test.ts` — token ratios across five themes.
- Existing 24 tests stay green.

## Pitfalls

1. **`crypto.subtle` in Node/jsdom** exists (Node 20 webcrypto) — tests for the unavailable path must stub, not assume.
2. **Base64 of binary** — use a chunked `String.fromCharCode` loop or `btoa` per small salt/hash (32 bytes is fine).
3. **Constant-time compare** — do not use `===` on derived hashes; XOR accumulate.
4. **Legacy hash negative hex** — `hash.toString(16)` can start with `-`; never parse as unsigned.
5. **Migration write failure** — sign-in must still succeed if `saveStoredUsers` throws; catch and continue.
6. **Focus trap on unmount** — restore focus only if the trigger is still in the document.
7. **Multiple modals** — Escape handler uses `stopPropagation`; only the topmost active hook runs.
8. **Axe + React 18** — run axe after `await screen.findBy...` and wrap in `act` if state updates occur; otherwise you get “not wrapped in act” noise.
9. **`prefers-reduced-motion` !important** — scope to animation/transition only; do not kill `scroll-behavior` globally on modals that rely on it (there are none).
10. **No visual redesign** — contrast changes are token-only; do not restyle components.

## Threat Notes

- Password hashes are offline-crackable if localStorage is exfiltrated; PBKDF2 210k raises cost. No server-side rate limiting possible in a local app; accept.
- Legacy hashes are weak; transparent migration on next successful sign-in is the mitigation.
- Unavailable WebCrypto must fail closed for PBKDF2 records (no silent downgrade) and warn explicitly on sign-up fallback.
- Focus traps and Escape are safety mechanisms for keyboard users; ensure no keyboard trap without an exit.
- axe-core is a dev dependency; pin the version to avoid supply-chain drift.
