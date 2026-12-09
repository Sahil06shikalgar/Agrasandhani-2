# Feature Specification: StudySpace Tablet App (iPadOS & Android Tablet)

**Feature Branch**: `001-studyspace-tablet-app`  
**Reference Sources**:
- `app-debug.apk` (`com.studyspace.app`, Version `1.0`, Build `1`)
- `https://studyspace-research-app.netlify.app/` (matching Vite bundle `index-BsRx3sNy.js` & `index-D6lNpMp5.css`)
- `https://webapp.diawi.com/install/ipcz6K` (Diawi StudySpace distribution)

## User Stories & Functional Requirements

### 1. Authentication & Settings (`AuthScreen` & `AuthContext`)
- Sign in with email/password, Create Account (min 6-char password), Reset local password.
- Local Gmail sign-in mode + Google OAuth config check (`isGoogleOAuthConfigured = false` unless env provided) + one-tap **Demo Researcher** (`demo@studyspace.app`) sign-in.
- User profile settings: theme (`light` | `dark`), default highlight color (`yellow` | `blue` | `green` | `pink`), `onboardingCompleted` flag.

### 2. Project Library & Onboarding (`LibraryScreen`)
- Auto-provisions **"Sample Project: Active Reading & Synthesis"** with 2 generated Sample PDFs (`Active Reading & External Memory (Sample)` and `Spaced Retrieval in Research Workflows (Sample)`), pre-linked highlight, excerpt card, idea card, connection, and 2 sample notes (`Overview`, `Methodology`).
- Create, rename, duplicate (including IndexedDB PDF clones), archive/unarchive, delete projects.
- Global search across projects, documents, tags, excerpts, ideas, and notes (up to 30 results with direct jump).
- Import `.studyspace.json` (`studyspace-project-package-v1`) and export projects as `.studyspace.json`.
- Import PDFs and images (`png`, `jpg`, `jpeg`, `webp` auto-converted to PDF); **Web Page** opens an in-app browser for reference (URL-to-PDF capture remains available from the PDF Reader's **Web Search → Import URL as PDF**).
- PDF Studio tools open from the PDF Reader's **Layers** button; the Library does not expose a PDF Tools strip or cloud-provider buttons.

### 3. PDF Studio (`PdfStudioModal`)
Client-side PDF manipulation powered by `pdf-lib` + `pdfjs-dist`:
- **Organize Pages**: Reorder, rotate (`90°`), remove pages, export or save into project.
- **Split / Extract**: Extract page ranges or individual pages into a new PDF.
- **Merge PDFs**: Combine multiple PDFs normalized to 612pt width.
- **Watermark**: Add angled translucent text watermark across pages.
- **Image to PDF / Text to PDF**: Convert images or formatted text into a PDF document and save to project or download.

### 4. PDF Reader & Annotation Engine (`PdfReader`)
- Powered by `pdfjs-dist@4.10.38` with dedicated worker (`pdf.worker.min.mjs`).
- Zoom controls, two-finger pinch zoom (`25%`–`200%`), page navigation, continuous/page scroll, thumbnail/outline or document switcher, search inside PDF, dark-mode reading invert/theme compatibility, scanned PDF detection (`isScanned`).
- Text markup & direct on-PDF note tools: Marker/Highlighter (`yellow`, `blue`, `green`, `pink`), Underline, Freehand Ink drawing (`#eab308`, `#2563eb`, `#16a34a`, `#dc2626`, `#111827`; widths `2, 3, 5, 8`), Area capture / crop (`text/studyspace-area`), Redaction boxes, Shapes (`rect`, `circle`, `arrow`, `line` / `triangle`), Undo/Redo annotation stack (up to 25 steps). No floating text-selection or annotation popups and no PDF navbar note drawers/prompts.
- Finger vs. Pencil input isolation: Marker drag-highlighting applies on Apple Pencil (`pen`) or mouse drag — never on finger swipe (`touch`), so single-finger swiping always scrolls smoothly. Long-press with finger selects `.textLayer` text only (never whole-screen selection) and enables left-rail **Highlight**, **Underline**, and **Send to Workspace** buttons.
- Export annotated/redacted PDF via `pdf-lib` (`E_`).
- Drag-and-drop selection/area onto Workspace canvas (`text/studyspace-selection`, `text/studyspace-area`).

### 5. Visual Workspace Canvas (`WorkspaceCanvas`)
- Pan and two-finger pinch zoom (`20%`–`200%`) 2D spatial board displaying independent **Excerpt Cards** (color-coded, editable comment, jump-to-PDF link), **Idea / Independent Note Cards** (editable title/body/color), audio notes, and freehand workspace ink.
- Curved **Connections** (`buildCurvedConnection`) between any two cards with editable relationship labels (`supports`, `contradicts`, `related to`, or custom).
- **Workspace Freehand Ink** layer + Undo + Point-to-segment Eraser (`eraseWorkspaceInkAt`).
- **Auto-Arrange Sequentially** (`arrangeWorkspaceSequentially`) 2-column masonry layout.
- Drag-and-drop creation from PDF Reader selection/area or plain text.
- Notespace (`NoteEditor`) is a tab beside the Workspace canvas in the right pane; both share one fixed navbar (`Workspace | Notes` + Search + Share + Theme). Tool selectors stay floating (right rail) and the selected floating tool's options (pen colors/pencil-only/undo, eraser, connect label) render in the navbar's options strip.

### 6. Collaboration, Share, Search & Export Modals (`ProjectModals` & `WorkspaceShell`)
- Tablet/Desktop split layout (`PDF Reader` | smooth pointer-captured `split-resizer` | shared `Workspace | Notes` navbar + Workspace Search + Share + Theme) + Mobile single-tab switcher (`Document`, `Workspace`, `Notes`).
- Collaborator invite/remove + notifications bell + Read-only share link toggle (`shareToken`) + Export history log + Study review/export modal + full `.agrasandhani.json` project share.

### 8. Native Physical iPad & Android Tablet Targets
- Capacitor `com.agrasandhani/ios/` project configured for physical iPad deployment (Universal/iPad multitasking, all 4 orientations, Document/File sharing flags, AppIcons, safe-area support).
- Capacitor `com.agrasandhani/android/` project configured for Android Tablets (`supports-screens` including `large`/`xlarge`, `resizeableActivity=true`, adaptive icons, `FileProvider`).
