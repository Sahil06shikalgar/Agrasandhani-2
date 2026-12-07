# Reverse Engineering Audit: StudySpace (`app-debug.apk`, Netlify, Diawi)

## 1. Binary & Distribution Evidence
- **APK File**: `app-debug.apk` (4,696,299 bytes, AGP `8.2.1`)
- **App ID**: `com.studyspace.app` (`MainActivity` in `classes4.dex`, `FileProvider` authority `com.studyspace.app.fileprovider`)
- **App Name**: `StudySpace`
- **Diawi (`ipcz6K`)**: StudySpace, Version `1.0`, Build `1`, Android APK (`5qMHr93aQCYfvRlLIPEo.apk`)
- **Live Web App (`https://studyspace-research-app.netlify.app/`)**: Serves the identical Vite bundle (`index-BsRx3sNy.js`, `index-D6lNpMp5.css`, `/manifest.webmanifest`, `/icon.svg`).
- **Capacitor Config**: `webDir: "dist"`, `server.androidScheme: "https"`, `capacitor.plugins.json: []` (pure Capacitor shell, no custom native plugins in the reference APK).

## 2. Extracted Frontend Stack
- `react` & `react-dom`: `18.3.1`
- `pdfjs-dist`: `4.10.38` (`pdf.worker.min.mjs`)
- `pdf-lib`: Client-side PDF merge, split, rotate, watermark, image-to-PDF, text-to-PDF, and highlight/underline/redaction baking (`E_`)
- `lucide-react`: `0.454.0` (92 icons mapped)
- Styling: Custom CSS (`index-D6lNpMp5.css`, 58 KB) with CSS variables and `[data-theme=dark]`

## 3. Data & Persistence Schema
- **IndexedDB**: Database `studyspace_db` (v1), object store `pdf_files` storing `Uint8Array` PDF bytes keyed by `documentId`.
- **localStorage Keys**:
  - `studyspace_users_v2`: Registered local user accounts (`id`, `name`, `email`, `passwordHash`, `settings`, `createdAt`)
  - `studyspace_session_v2`: Active `User` session
  - `studyspace_projects_v2`: Array of `Project` summaries
  - `studyspace_ws_v2_<projectId>`: Full `WorkspaceData` (`project`, `documents`, `annotations`, `excerpts`, `ideas`, `connections`, `notes`, `comments`, `workspaceInk`, `notifications`, `exportHistory`)
- **Package Export Format**: `studyspace-project-package-v1` (`.studyspace.json`)

## 4. Extracted Application Modules
1. Sample PDF Generator (`Sj`, `pO`) & IndexedDB/LocalStorage helpers
2. `AuthProvider` (`useAuth`) & `AuthScreen`
3. `WorkspaceProvider` (`useWorkspace`) & PDF-lib helpers (`S_`, `k_`, `C_`, `A_`, `E_`, `T_`, `P_`, `IT`)
4. `LibraryScreen` (Projects, Global Search, Onboarding, Web Snapshot import, PDF Tools strip)
5. `PdfStudioModal` (Organize/Rotate, Split, Merge, Watermark, Image->PDF, Text->PDF)
6. `PdfReader` (PDF.js rendering, text selection, highlights, underlines, comments, area crop, ink, shapes, redaction, undo/redo, export annotated PDF)
7. `WorkspaceCanvas` (Spatial board for Excerpts, Ideas, Connections, Ink, Eraser, Sequential Auto-Arrange, Drag-and-Drop)
8. `NoteEditor` (Foldered rich-text editor, clickable `.excerpt-link-pill` citations, Markdown/PDF export)
9. `ProjectModals` & `WorkspaceShell` (Split/mobile layout, Share, Collaborators, Notifications, Study Mode)
