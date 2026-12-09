# Phase 4: Accessibility & Local Security - Context

**Gathered:** 2026-12-08
**Status:** Ready for planning
**Source:** v1.0 audit + v1.1 roadmap approval

<domain>
## Phase Boundary

Two related hardening goals on the shipped UI:

1. Accessibility: keyboard operability, focus management, ARIA names/state, reduced motion, WCAG AA contrast across all five themes.
2. Local security: modern password storage (PBKDF2-SHA256 + salt) with transparent migration, and graceful handling of corrupt persisted auth data.

Out of scope: visual redesign, biometric unlock, encryption of workspace data at rest, OAuth/backend auth.
</domain>

<decisions>
## Implementation Decisions

### Password storage

- **D-01**: New passwords are hashed with PBKDF2-SHA256 via WebCrypto (`crypto.subtle.deriveBits`): 16-byte random salt, 210,000 iterations, 32-byte derived key. Stored string format: `pbkdf2$210000$<base64 salt>$<base64 hash>`.
- **D-02**: Legacy 32-bit `hashPassword` values remain accepted. On a successful legacy sign-in, the record is re-hashed with PBKDF2 and saved immediately (transparent migration). No forced password reset, no data loss.
- **D-03**: If `crypto.subtle` is unavailable (insecure/old WebView), sign-in with PBKDF2 records must fail with a clear message rather than downgrade; legacy records still work. New sign-ups on such a platform fall back to legacy hashing with a visible security warning.
- **D-04**: `verifyPassword(stored, password)` and `hashPasswordAsync(password)` live in `src/lib/authCrypto.ts`; `hashPassword` exports are deprecated but kept for migration tests.

### Auth data resilience

- **D-05**: `loadStoredUsers` validates that parsed data is an array of records with `id`, `email`, and `passwordHash`; invalid entries are dropped. `loadSessionUser` validates required fields and returns `null` (and clears the session key) when invalid. Neither throws during app bootstrap.
- **D-06**: Reset-password updates the record with a PBKDF2 hash. Duplicate-email checks stay case-insensitive.

### Focus & keyboard

- **D-07**: Shared `useFocusTrap(ref, active)` hook plus `onEscape` handling applied to every modal/dialog overlay: PDF Studio modal, Export & Share modal, Library create-project modal, import/alert dialogs, and Workspace search panel when modal on compact layouts. Initial focus goes to the first focusable control; closing restores focus to the trigger.
- **D-08**: All interactive elements are native `<button>`, `<a>`, `<input>`, `<select>`, `<textarea>` where possible; custom clickable `div`s get `role="button"`, `tabIndex=0`, and Enter/Space handlers.
- **D-09**: Global `:focus-visible` style: 2px solid accent (`--accent` token), 2px offset, visible on every surface/theme. Never remove outlines without a replacement.
- **D-10**: Keyboard shortcuts must not break typing in inputs (`Cmd/Ctrl+K` already guards this — preserve). Escape closes the topmost overlay only.

### ARIA & semantics

- **D-11**: Every icon-only button gets `aria-label`; toggles (Pencil-only, theme switcher, tools) expose `aria-pressed`; tab groups (`RightPaneNav`, mobile tab switcher) use `role="tablist"`/`role="tab"` with `aria-selected`; search fields get labels.
- **D-12**: Status changes (saving, restored, OCR) use `role="status"`/`aria-live="polite"`; errors use `role="alert"`.
- **D-13**: Decorative icons get `aria-hidden="true"`; Lucide icons next to text are decorative.

### Motion & contrast

- **D-14**: Add a global `@media (prefers-reduced-motion: reduce)` block disabling nonessential transitions/animations (keep opacity-only fades ≤100ms if needed for comprehension). No JS-driven animation changes beyond respecting the media query.
- **D-15**: Audit all five themes (`light`, `paper`, `sepia`, `slate`, `dark`) for body-text contrast ≥ 4.5:1 and large text ≥ 3:1. Adjust CSS variables in `src/styles/app.css` and document before/after ratios in the plan summary. Do not change hue identity; adjust lightness only.
- **D-16**: Automated a11y smoke tests run axe-core against AuthScreen, LibraryScreen, and WorkspaceShell (mocked contexts) and must report zero critical/serious violations. Add `axe-core` as a dev dependency only.

### Scope guard

- **D-17**: No visual redesign; changes must preserve existing layout snapshots/flows and the 24 existing tests.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project rules
- `AGENTS.md` — branding, verification commands
- `.specify/memory/constitution.md` — engineering constitution

### Implementation files
- `src/lib/storage.ts` — `hashPassword`, `loadStoredUsers`, `loadSessionUser`, storage keys
- `src/context/AuthContext.tsx` — `signIn`, `signUp`, `resetPassword`, `signInGmailLocal`, `signInDemo`, error state
- `src/components/auth/AuthScreen.tsx` — auth forms, labels, errors
- `src/components/studio/PdfStudioModal.tsx` — modal focus trap candidate
- `src/components/workspace/WorkspaceShell.tsx` — export modal, layout, nav
- `src/components/workspace/RightPaneNav.tsx` — tab semantics
- `src/components/workspace/WorkspaceCanvas.tsx` — card actions (buttons, menus), keyboard behavior
- `src/components/library/LibraryScreen.tsx` — project tile menus, create-project modal
- `src/components/reader/PdfReader.tsx` — tool buttons (aria-pressed), search dialog, OCR panel
- `src/styles/app.css` — theme tokens, modals, focus styles, animations
- `src/types/agrasandhani.ts` — `StoredUserRecord`
- `tests/ui.test.tsx`, `tests/setup.ts` — Testing Library conventions
- `package.json` — devDependencies to extend with `axe-core`

### Platform
- `docs/BUILD_IPAD_AND_ANDROID.md` — native verification flow
- Capacitor WebView secure context: research whether `crypto.subtle` is available under `capacitor://localhost`/`https://localhost`; D-03 covers the fallback.
</canonical_refs>

<specifics>
## Specific Ideas

- The app already has 224 `aria-*`/`role=` occurrences and 32 keyboard handlers, so this is an audit-and-fix pass, not a rewrite.
- Existing themes are defined as CSS variables in `app.css`; contrast fixes should adjust token values, not component styles.
- PBKDF2 at 210k iterations may add ~50–150 ms per login on iPad — acceptable; do not run it on every render, only submit.
- Test vectors: use deterministic salt in tests (inject salt generator) to assert exact hash format and legacy migration.
- `signIn`/`signUp`/`resetPassword` already return `Promise<boolean>`; making them truly async is non-breaking.
- Axe tests need the providers mocked; reuse patterns from `tests/ui.test.tsx` (localStorage seeding, demo user).

</specifics>

<deferred>
## Deferred Ideas

- Encryption of workspace data at rest — v2; requires key management UX.
- Biometric/WebAuthn unlock — v2.
- Full screen-reader narration pass on the canvas (spatial content) — v2; v1.1 ensures controls are usable and labeled.
- Native platform accessibility APIs (VoiceOver custom actions) — out of scope without native plugin work.
</deferred>

---

*Phase: 04-accessibility-security*
*Context gathered: 2026-12-08 via v1.0 audit + roadmap approval*
