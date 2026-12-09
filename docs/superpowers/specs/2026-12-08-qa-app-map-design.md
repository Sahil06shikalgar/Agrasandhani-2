# QA App Map with Recursive Agents — Design

- **Date:** 2026-12-08
- **Status:** Draft for approval
- **Scope:** Development/QA tooling only. No shipped product behavior changes.
- **Related:** `AGENTS.md`, `.specify/memory/constitution.md`, `stages/05-verification/`

## 1. Intent and Why

The reconstruction is large (Auth → Library → Workspace → Canvas/Reader/Studio/Notes) and shipped to iPadOS and Android tablets. Unit tests cover geometry, storage, and parsers, but nothing exercises the real UI across tablet platforms, and nothing reports *where a person gets stuck*.

This tool builds an evidence-backed **app map** — screens and states as nodes, transitions as edges, per platform — then runs **recursive reviewer agents** over it to detect:

1. **Errors** — console exceptions, failed requests, blank/stuck states, broken actions, layout breakage.
2. **User struggles** — dead ends, missing feedback, ambiguous controls, unreachable actions, trap states, platform mismatches.

The map is the organizing artifact: every finding is attached to a node and platform, with screenshots/DOM/console evidence and a reproduction path.

## 2. What Exists Today

- **App:** Vite + React 18 + Capacitor 6. `com.agrasandhani` v1.0 (build 3) already installed on a paired **iPad Pro 11" (3rd gen), iPadOS 27.0.1**.
- **Screens:** `AuthScreen` → `LibraryScreen` → `WorkspaceShell` → `WorkspaceCanvas` / `PdfReader` / `PdfStudioModal` / `NoteEditor` / `ProjectSearchPanel` / `RightPaneNav`.
- **Entry for automation:** demo sign-in exists (`signInDemo`, `demo@agrasandhani.app`) at `src/components/auth/AuthScreen.tsx`.
- **Persistence:** `agrasandhani_users_v2`, `agrasandhani_session_v2`, `agrasandhani_projects_v2`, `agrasandhani_ws_v2_*`, `agrasandhani_layout_v2_*`, IndexedDB `agrasandhani_db`.
- **Debug inspectability:** Capacitor's iOS bridge sets WKWebView `isInspectable = true` automatically in `DEBUG` builds (`CAPInstanceDescriptor.swift`), so the installed debug build should expose a webview context to Appium. This is a spike gate, not an assumption.
- **Testing today:** Vitest + jsdom only. **No Playwright, Appium, or device automation is installed.**
- **Native target:** `com.agrasandhani/ios/App/App.xcworkspace`, signing team configured (`N9P979X5JX`), bundle `com.agrasandhani`.

## 3. Goals

1. Build the app map from the running UI, not from source guesses.
2. Cover platform variants: iPad portrait/landscape and Split View widths, Android tablet portrait/landscape, and physical iPad.
3. Detect hard errors deterministically (no LLM needed).
4. Detect user struggles through recursive reviewer agents with bounded budgets and evidence.
5. Produce artifacts a person can act on: `qa-map.json`, interactive `map.html`, `QA_REPORT.md`.
6. Be rerunnable after changes (`npm run qa:map`, `npm run qa:report`).
7. Keep the app's shipped behavior and parity untouched.

## 4. Non-Goals

- In-app telemetry, analytics, or user-facing QA features.
- Production monitoring or live-user struggle detection.
- Automatic code fixes; agents never edit `src/`.
- Native Android-device automation in v1 (emulated tablet profiles only; Android hardware can be added later through the same driver interface).
- Physical Apple Pencil gesture automation (synthetic `pointerType: "pen"` events only; real Pencil stays manual).
- Pixel-perfect visual regression/diffing.
- Touching `app-debug.apk`.
- Changing parity behavior or shipping `webContentsDebuggingEnabled` to production.

## 5. Anti-Goals (failure modes)

- **Finding spam:** a finding without evidence or a repro is not written.
- **Map drift:** states must dedupe by a stable signature; a rerun should produce a comparable graph.
- **False confidence:** a platform that failed to attach is reported as `unavailable`, never silently skipped.
- **Unbounded runs:** every recursion level has a depth and state budget; the run always terminates.
- **Agent edits:** reviewers are read-only against the app and source.

## 6. Constraints

- macOS with Xcode 27.2; iPadOS 27.0.1; device available over local network (paired).
- Appium is not installed; WDA must build and sign for this device. This is the main technical risk.
- Runs are local. Web emulation can run unattended; physical iPad runs need the device unlocked and reachable.
- The app is a SPA with no router; "screen" is application state, so signatures must combine DOM landmarks, overlay stack, and visible panels.
- Persisted data survives launches; each run resets auth/workspace storage to make runs comparable.
- Demo authentication only; no real credentials.
- The paired iPad may contain real app data. Device runs need either a dedicated QA device or a preserve/restore backup of `localStorage` + `agrasandhani_db` (open question, §19).

## 7. Approaches Considered

**A. Crawler + recursive agent reviewers (chosen).**
Deterministic crawler builds the map and collects evidence; deterministic checks flag hard errors; recursive reviewer agents judge struggle per node/subtree. Reliable map, bounded agent cost, rerunnable.

**B. Agent-first explorer.**
LLM agents decide every action live and spawn children on new states. Maximum discovery, but slow, nondeterministic, expensive, and flaky on device. Rejected for v1; the probe interface keeps this possible later.

**C. Scripted map + heuristics only.**
No LLM. Fast and CI-friendly, but "struggle" collapses to measurable friction and misses confusing-but-functional states. Rejected as the only layer; its checks are retained inside A.

## 8. Architecture

```
qa/config/platforms.mjs
        │
        ▼
qa/cli.mjs ──▶ drivers/ (playwright | appium)
        │              │
        │              ▼
        │        explorer/crawler.mjs ──▶ state signature + dedupe
        │              │
        │              ▼
        │        evidence/ (screenshots, DOM, console, inventory)
        │              │
        │              ├──▶ checks/ (deterministic errors + platform rules)
        │              │
        │              ▼
        │        qa-out/map.json + evidence index
        │              │
        │              ▼
        │        recursive reviewer agents (OpenCode)
        │              │  └─ optional probes via qa:probe / driver daemon
        │              ▼
        └──────▶ merge + report ──▶ qa-out/findings/*.json
                                   qa-out/map.html
                                   qa-out/QA_REPORT.md
```

### 8.1 Map model

- `Node`: `{ id, screen, signature, path (actions to reach), overlays[], variants[] }`
- `Edge`: `{ from, to, action, expectation, outcome: "changed" | "no-op" | "error" | "manual-required", evidenceRef }`
- `VariantResult`: `{ variant, evidenceRefs[], checks[], findings[] }`, where variant is `web-ipad-portrait | web-ipad-landscape | web-split-25 | web-split-50 | web-split-75 | web-android-portrait | web-android-landscape | ipad-device-portrait | ipad-device-landscape`.
- A node id is stable per platform: `sha1(platform + screen + landmarkHash + overlayStack)`. Variants are results on the node, not separate nodes, so the state graph stays one graph per platform. The DOM landmark hash uses visible semantic landmarks only (headings, dialogs, toolbars, canvases), not volatile text like timestamps.

### 8.2 Recursive exploration (deterministic)

Depth-first over a frontier:

1. Reset app to a pristine baseline: clear `agrasandhani_*` keys, delete `agrasandhani_db`, reload, sign in via demo, and reseed. Seeding is deterministic (`proj_sample_<userId>` and stable sample document ids), so the baseline is reproducible.
2. From each node, collect interactive inventory (buttons, links, inputs, canvas affordances, menu triggers) with accessible names and boxes.
3. Rank actions: primary navigation first, explicit affordances next, experimental last.
4. Execute one action, wait for settle (no DOM mutations for N ms or network idle timeout), capture evidence, compute child signature.
5. If new signature and budgets allow, enqueue child; otherwise record outcome on the edge (`no-op` / `changed` / `error`).
6. **Restore by pristine baseline + path replay**, not per-node mutation snapshots: reset to baseline, then replay the node's action path. A replay that cannot reproduce the signature marks the node `unstable` with its evidence.
7. Deduplicate and cap: `maxStates` per platform (default 60 web, 35 device), `maxDepth` 6, per-node action cap.

**Budget model:** budgets are per platform run, not per variant. Explore the state graph fully in one canonical variant per platform (iPad landscape, Android portrait). Every other variant replays the same node paths for layout/touch/safe-area evidence without new exploration. Variant replays are capped by the node count and never create new state nodes.

**Interaction vocabulary (v1):** tap/click, text input, scroll, single-pointer drag, and orientation. Pinch/zoom and pen ink strokes are `manual-required`; synthetic `pointerType: "pen"` events are used only for hit-testing/reachability, not drawing.

A signature that cannot be restored is marked `unstable` with its evidence, never silently dropped.

### 8.3 Drivers

**Web (Playwright, Chromium):**
- Profiles: iPad Pro 11 portrait (`834×1194`), landscape (`1194×834`), Split View widths (`25%`, `50%`, `75%` of landscape), Android tablet (`1280×800`, `800×1280`), DPR 2, `hasTouch: true`.
- Console, page errors, and network failures are captured natively.
- Pen interactions dispatched as trusted-ish `PointerEvent`s with `pointerType: "pen"` for target checks.

**Physical iPad (Appium XCUITest):**
- Build/install helper: `npm run build` → `npx cap sync ios` → `npx cap run ios --target <udid>` (debug build, inspectable).
- Session capabilities: `bundleId=com.agrasandhani`, `udid=00008103-0019488C2623001E`, team `N9P979X5JX`, WDA bundle id `com.agrasandhani.wda`, `webviewConnectTimeout`.
- Attach to WKWebView context; all DOM queries, clicks, screenshots, and synthetic pointer events run inside the webview.
- Real device rotation via `setOrientation`.
- Screenshots: Appium full-screen (includes safe areas/status bar).
- Console capture: inject a `window.__qa` shim on attach and after navigation (`console.*`, `window.onerror`, `unhandledrejection`), since webview console streaming is unreliable.
- **Known limits:** Split View cannot be driven by Appium; real Pencil cannot be injected; native keyboard interactions are limited. These are reported as `manual-required`, not skipped silently.

If WDA cannot build/attach on iOS 27, the device driver degrades to XCUITest-driven launch/screenshot-only mode and the report marks DOM-level device checks unavailable. The web/profile map remains complete.

### 8.4 Evidence bundle per node

- Full-screen screenshot (PNG)
- DOM snapshot (sanitized, no secrets) and visible-text extraction
- Console/page errors and failed requests since entering the node
- Interactive inventory: role, accessible name, selector path, bounding box, visible/occluded, effective pointer support, target size
- Layout facts: scroll overflow, clipped elements, elements outside viewport/safe area, elements under insets
- Action outcomes and the edge taken

Artifacts live under `qa-out/evidence/<variant>/<nodeId>/`.

### 8.5 Deterministic checks

| Check | Web | iPad | Android |
|---|---|---|---|
| Console/page errors, unhandled rejections | yes | shim | yes |
| Failed network requests (non-allowlisted) | yes | shim/network | yes |
| Blank/error-boundary/stuck loading | yes | yes | yes |
| Horizontal overflow and clipped text | yes | yes | yes |
| Touch targets `<44pt` (iPad) / `<48dp` (Android) | yes | yes | yes |
| Safe-area violation (`env(safe-area-inset-*)`) | yes | yes | yes |
| Hover-only affordance without pointer/touch path | yes | yes | yes |
| Dead action (no state/DOM change or feedback) | yes | yes | yes |
| Overlapping/occluded interactive elements | yes | yes | yes |
| Back/gesture leaves app to a blank state (Android) | emulated | n/a | emulated |

## 9. Recursive Reviewer Agents

**Runtime:** OpenCode V2. A project command (`.opencode/commands/qa-map.md`) orchestrates; reviewer agents are defined in `.opencode/agents/qa-reviewer.md` (`mode: subagent`) and dispatched with the `subagent` tool.

The reviewer agent's permissions are deliberately narrow:

- read/glob/grep: allow
- edit: allow only `qa-out/findings/**` (it writes findings, never source)
- shell: allow only `npm run qa:probe*` / `node qa/cli.mjs probe*`
- subagent: allow only `qa-reviewer` (this is what makes the tree recursive)
- webfetch/websearch: deny

The orchestrating command runs in the current session (`subagent: false`) so it can launch the reviewer tree; a child orchestration session would lose that ability. The command loads the map, dispatches the root reviewer(s), waits for their summaries, then runs `qa:report`.

**Recursion model:**

```
root reviewer (platform run)
  ├─ screen cluster reviewer (e.g. Workspace/Canvas)
  │    ├─ node reviewer (node + its direct edges)
  │    │    └─ node reviewer (descendant cluster)      max depth 3
  │    └─ node reviewer
  └─ screen cluster reviewer
```

- A reviewer receives: the map slice, its evidence paths, the platform rubric, and the finding schema.
- It reviews each node's evidence, then may request up to **3 targeted probes** per reviewer via `npm run qa:probe -- --node <id> --action <selector>`. Probes are serialized through a driver daemon and capped globally (default 20 per run).
- It writes findings to `qa-out/findings/<nodeId>-<fingerprint>.json`, then returns a compact summary (node ids, finding ids, open questions).
- Parent reviewers aggregate children; they never invent findings they cannot attach to a node.
- **Budgets:** max 12 reviewer agents per platform run, max depth 3, max 6 nodes per reviewer. Runs terminate even if every reviewer hits its cap.

**Struggle rubric (per platform):**

| Category | Question |
|---|---|
| Dead end | Can the person get back without guessing? |
| No feedback | Did the action produce a visible result or progress cue? |
| Ambiguous | Is the control's effect predictable from its label/appearance? |
| Unreachable | Is a visible action impossible to perform with touch/pen? |
| Trap | Can the person leave a modal/editor without losing work unknowingly? |
| Platform mismatch | Does it behave wrong for iPad (safe areas, Split View, pen) or Android (back, resize, insets)? |
| Error recovery | After an error, is there a retry/exit path? |
| Crowded/clipped | Is content unreadable or overlapping at this variant? |

**Finding schema** (`qa/schemas/finding.schema.json`):

```json
{
  "id": "qa_...",
  "nodeId": "...",
  "platform": "web-ipad",
  "category": "error | struggle",
  "subcategory": "dead-end | no-feedback | ... | console-error",
  "severity": "critical | high | medium | low",
  "title": "Short human title",
  "description": "What happens and why it matters",
  "repro": ["step", "step"],
  "evidence": ["evidence path or probe id"],
  "confidence": 0.0,
  "fingerprint": "sha1(node + category + selector/action)",
  "agent": "reviewer id",
  "createdAt": "ISO-8601"
}
```

**Severity rubric:** critical = blocked flow/data loss; high = major feature broken or misleading; medium = friction with a workaround; low = polish.

**Dedupe:** fingerprint across agents; highest confidence wins, evidence lists merge.

## 10. Outputs

```
qa-out/
  map.json                # nodes, edges, checks, variants
  map.html                # self-contained interactive map (no network)
  QA_REPORT.md            # summary, findings by severity/platform, unavailable platforms
  evidence/<variant>/<node>/
  findings/*.json
```

`qa-out/` is gitignored. Reports are artifacts; copying a report into `docs/` is a deliberate human step, not automatic.

## 11. Commands

```
npm run qa:map -- --platform=web|ipad|all [--max-states=N]
npm run qa:probe -- --node <id> --action <selector|index>
npm run qa:report           # merge findings + render map.html + QA_REPORT.md
npm run qa:device:install   # build + cap sync + install on paired iPad
npm run qa:daemon -- start|stop   # driver session for probes
/qa-map [platform]                # OpenCode command: map → recursive reviewers → report
```

New devDependencies: `playwright`, `webdriverio`, `appium`, `appium-xcuitest-driver` (pinned). No runtime dependencies added to the app.

## 12. Files

```
qa/
  cli.mjs
  config/platforms.mjs
  drivers/playwright.mjs
  drivers/appium.mjs
  drivers/daemon.mjs
  explorer/crawler.mjs
  explorer/signature.mjs
  checks/*.mjs
  evidence/capture.mjs
  report/render.mjs
  schemas/finding.schema.json
  agents/reviewer.md          # reviewer prompt + rubric + budgets
.opencode/commands/qa-map.md  # orchestrates map → recursive reviewers → report
.opencode/agents/qa-reviewer.md  # subagent definition (narrow permissions, recursion)
```

No changes under `src/` are planned. If inspectability is disabled on the installed build, the only allowed change is a debug-only Capacitor config flag, reported explicitly.

## 13. Data Flow (run)

1. `qa:map` resets storage, signs in via demo, and crawls the chosen platform(s).
2. Each node records evidence and deterministic checks; map.json is written.
3. `/qa-map` (or `qa:daemon` + a manual reviewer dispatch) starts the daemon and dispatches recursive reviewers from the map root.
4. Reviewers read evidence, optionally probe, write findings.
5. `qa:report` merges/dedupes, renders `map.html` and `QA_REPORT.md`.
6. The orchestrator stops the daemon and reports platform availability and finding counts.

## 14. Risks and Mitigations

| Risk | Mitigation |
|---|---|
| WDA build/signing fails on iPadOS 27 | Spike gate before full build; degrade to launch/screenshot mode; report unavailability clearly |
| Webview context not exposed by installed build | Reinstall a DEBUG build; verify `isInspectable`; fallback as above |
| Crawler cannot restore deep states | Mark `unstable` with evidence; prefer breadth over depth for unstable branches |
| Agent cost/time | Hard budgets (12 agents, 20 probes); evidence-first, probes optional |
| Flaky device session | Serialized daemon, retry once, fresh session on failure |
| Finding noise | Evidence-required schema, dedupe, confidence threshold for reporting |
| Storage leakage between runs | Reset known keys + IndexedDB before each run; verify signed-out state |

## 15. Spike Gates (before the full build)

1. **Device attach:** Appium creates an XCUITest session against the installed `com.agrasandhani`, switches to the webview context, executes `document.title`, taps demo sign-in, and returns a screenshot.
2. **Web map:** Playwright crawls from Auth to the demo workspace and discovers at least the Library, Workspace, Canvas, Reader, Studio, and Notes nodes with stable signatures.
3. **Agent contract:** three reviewer agents consume evidence for three nodes and produce schema-valid findings with evidence; report renders.

Failure of gate 1 does not block gates 2–3; the design's device layer degrades and the report says so.

## 16. Acceptance Criteria

- `npm run qa:map -- --platform=web` produces a map with ≥6 screen nodes and platform variants.
- `npm run qa:map -- --platform=ipad` produces a device map or an explicit `unavailable` record with the failure reason; device findings carry screenshots.
- `npm run qa:report` renders `map.html` and `QA_REPORT.md`; every reported finding has evidence and a repro.
- A second run after no code changes produces the same node ids (allowlisted volatile nodes may differ) and no duplicate findings for the same fingerprint.
- The recursive reviewer run terminates within its budgets and writes valid findings.
- `npx tsc --noEmit`, `npm run build`, `npx vitest run`, and `npx cap sync` still pass.

## 17. Calls Made by the Builder (check these)

- Playwright for web, Appium/XCUITest for the physical iPad; no Android hardware driver in v1.
- Agent runtime is OpenCode (command + reviewer prompt + subagent dispatch), not an in-harness LLM API.
- Deterministic evidence is the source of truth; agents may probe but findings require evidence.
- Map output is a self-contained HTML + JSON; artifacts under `qa-out/` are not committed.
- App source is untouched; debug inspectability is a config-only fallback.

## 18. Open Items Left to the Builder

- Exact Playwright tablet profile constants after verifying current device descriptors.
- Appium versions compatible with Xcode 27/iPadOS 27 and the exact WDA signing settings.
- State-signature landmark list per screen, refined during the crawl.
- Whether the installed build 3 is a DEBUG build (spike gate 1 answers this).
- Whether `npx cap run ios --target` installs non-interactively with the configured team.
