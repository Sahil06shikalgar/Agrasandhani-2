import type {
  Folder,
  HighlightColor,
  Project,
  ProjectDocument,
  StoredUserRecord,
  User,
  UserSettings,
  WorkspaceData,
} from '../types/agrasandhani';
import { buildTextPdfBytes, SAMPLE_DOCS } from './sampleData';
import { CANVAS_CENTER } from './canvasSize';
import { refreshSpaceLinkStatuses } from './links';

export const DB_NAME = 'agrasandhani_db';
export const DB_VERSION = 2;
export const PDF_STORE = 'pdf_files';
export const ACT_PACKS_STORE = 'act_packs';
export const USERS_KEY = 'agrasandhani_users_v2';
export const SESSION_KEY = 'agrasandhani_session_v2';
export const PROJECTS_KEY = 'agrasandhani_projects_v2';
export const FOLDERS_KEY = 'agrasandhani_folders_v2';
export const WS_PREFIX = 'agrasandhani_ws_v2_';
export const WS_JOURNAL_PREFIX = 'agrasandhani_ws_journal_v2_';
export const WS_SAVEDAT_PREFIX = 'agrasandhani_ws_savedat_v2_';
export const LAYOUT_PREFIX = 'agrasandhani_layout_v2_';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'light',
  defaultHighlightColor: 'yellow',
  onboardingCompleted: false,
  displayName: 'Agrasandhani',
  uiTextSize: 'm',
  documentFont: '"Source Serif 4", Georgia, serif',
  defaultRightTab: 'workspace',
  defaultSplitPercent: 42,
  defaultCanvasZoom: 1,
  embedProvenance: true,
  provenanceIdMode: 'hash',
  handedness: 'right',
  reduceMotion: false,
  pencilOnlyDefault: false,
  fingerDraw: false,
  courtApiBaseUrl: '',
  courtApiKey: '',
  hiddenTools: [],
};

/** Merge a (possibly legacy/partial) stored settings object over defaults. */
export function withDefaultSettings(
  settings?:
    | (Partial<Omit<UserSettings, 'defaultHighlightColor'>> & {
        defaultHighlightColor?: string;
      })
    | null
): UserSettings {
  const merged = { ...DEFAULT_USER_SETTINGS, ...(settings ?? {}) };
  // Legacy stored settings may hold retired values (e.g. old highlight
  // colour names); fall back to the default instead of trusting them.
  const validHighlights: HighlightColor[] = ['yellow', 'blue', 'green', 'pink'];
  const highlight = validHighlights.includes(
    merged.defaultHighlightColor as HighlightColor
  )
    ? (merged.defaultHighlightColor as HighlightColor)
    : DEFAULT_USER_SETTINGS.defaultHighlightColor;
  return { ...merged, defaultHighlightColor: highlight };
}

export function isCloudSyncConfigured(): boolean {
  return false;
}

let storagePersistRequested = false;

export async function requestPersistentStorage(): Promise<boolean> {
  if (storagePersistRequested) return true;
  storagePersistRequested = true;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      const already = await navigator.storage.persisted?.();
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}

export function openPdfDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PDF_STORE)) {
        db.createObjectStore(PDF_STORE);
      }
      if (!db.objectStoreNames.contains(ACT_PACKS_STORE)) {
        db.createObjectStore(ACT_PACKS_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
  });
}

export async function savePdfBytes(id: string, bytes: Uint8Array): Promise<void> {
  const db = await openPdfDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PDF_STORE, 'readwrite');
    tx.objectStore(PDF_STORE).put(bytes, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store PDF'));
  });
}

export async function loadPdfBytes(id: string): Promise<Uint8Array | null> {
  const db = await openPdfDatabase();
  return new Promise((resolve, reject) => {
    const req = db.transaction(PDF_STORE, 'readonly').objectStore(PDF_STORE).get(id);
    req.onsuccess = () => {
      const result = req.result;
      if (result instanceof Uint8Array) {
        resolve(result);
      } else if (ArrayBuffer.isView(result)) {
        resolve(new Uint8Array(result.buffer, result.byteOffset, result.byteLength));
      } else if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result));
      } else {
        resolve(null);
      }
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read PDF'));
  });
}

export async function deletePdfBytes(id: string): Promise<void> {
  const db = await openPdfDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PDF_STORE, 'readwrite');
    tx.objectStore(PDF_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete PDF'));
  });
}

export function loadStoredUsers(): StoredUserRecord[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    return raw ? (JSON.parse(raw) as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveStoredUsers(users: StoredUserRecord[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function loadSessionUser(): User | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function saveSessionUser(user: User | null): void {
  if (user) {
    localStorage.setItem(SESSION_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

export function loadAllFolders(): Folder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY);
    return raw ? (JSON.parse(raw) as Folder[]) : [];
  } catch {
    return [];
  }
}

export function saveAllFolders(folders: Folder[]): void {
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));
  } catch {
    // Ignore storage errors (quota/private mode)
  }
}

export function loadUserFolders(userId: string): Folder[] {
  return loadAllFolders()
    .filter((f) => f.ownerId === userId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function loadUserProjects(userId: string): Project[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    const all = raw ? (JSON.parse(raw) as Project[]) : [];
    return all
      .filter(
        (p) =>
          p.ownerId === userId ||
          p.collaborators?.some((c) => c.email === userId)
      )
      .sort(
        (a, b) =>
          new Date(b.lastOpenedAt).getTime() - new Date(a.lastOpenedAt).getTime()
      );
  } catch {
    return [];
  }
}

export function upsertProjectSummary(project: Project): void {
  const raw = localStorage.getItem(PROJECTS_KEY);
  const all = raw ? (JSON.parse(raw) as Project[]) : [];
  const idx = all.findIndex((p) => p.id === project.id);
  if (idx >= 0) all[idx] = project;
  else all.push(project);
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(all));
}

export function removeProjectRecord(projectId: string): void {
  const raw = localStorage.getItem(PROJECTS_KEY);
  const all = raw ? (JSON.parse(raw) as Project[]) : [];
  localStorage.setItem(
    PROJECTS_KEY,
    JSON.stringify(all.filter((p) => p.id !== projectId))
  );
  localStorage.removeItem(`${WS_PREFIX}${projectId}`);
  localStorage.removeItem(`${WS_JOURNAL_PREFIX}${projectId}`);
  localStorage.removeItem(`${WS_SAVEDAT_PREFIX}${projectId}`);
}

export interface WorkspaceJournalEntry {
  savedAt: number;
  workspace: WorkspaceData;
}

/**
 * Crash-safe autosave journal: every edit is mirrored synchronously to
 * localStorage (throttled by the caller) so a sudden app kill, crash,
 * battery death, or OS termination between debounced main saves loses
 * nothing. localStorage writes are synchronous and durable at OS level
 * on web, iOS WKWebView, and Android WebView alike.
 */
export function writeWorkspaceJournal(
  workspace: WorkspaceData,
  savedAt: number = Date.now()
): void {
  try {
    const entry: WorkspaceJournalEntry = { savedAt, workspace };
    localStorage.setItem(
      `${WS_JOURNAL_PREFIX}${workspace.project.id}`,
      JSON.stringify(entry)
    );
  } catch {
    // Quota exceeded or storage unavailable: the debounced main save
    // remains the fallback, so journal failure must never break saves.
  }
}

export function readWorkspaceJournal(
  projectId: string
): WorkspaceJournalEntry | null {
  try {
    const raw = localStorage.getItem(`${WS_JOURNAL_PREFIX}${projectId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkspaceJournalEntry;
    if (!parsed?.workspace?.project?.id || parsed.workspace.project.id !== projectId) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearWorkspaceJournal(projectId: string): void {
  try {
    localStorage.removeItem(`${WS_JOURNAL_PREFIX}${projectId}`);
  } catch {
    // Ignore storage errors
  }
}

export function loadWorkspaceData(projectId: string): WorkspaceData | null {
  try {
    const raw = localStorage.getItem(`${WS_PREFIX}${projectId}`);
    const main = raw ? (JSON.parse(raw) as WorkspaceData) : null;
    const journal = readWorkspaceJournal(projectId);
    let ws = main;
    if (journal) {
      const mainSavedAt = Number(
        localStorage.getItem(`${WS_SAVEDAT_PREFIX}${projectId}`) ?? 0
      );
      // A journal newer than the last flushed main save means the app
      // was closed/killed inside the debounce window: recover it.
      if (!main || journal.savedAt > mainSavedAt) {
        ws = journal.workspace;
      }
    }
    if (ws) {
      ws.links = refreshSpaceLinkStatuses(
        Array.isArray(ws.links) ? ws.links : [],
        ws
      );
    }
    if (ws && !ws.canvasInfiniteV1 && (!Array.isArray(ws.excerpts) || !Array.isArray(ws.ideas))) {
      ws.excerpts = Array.isArray(ws.excerpts) ? ws.excerpts : [];
      ws.ideas = Array.isArray(ws.ideas) ? ws.ideas : [];
      ws.canvasInfiniteV1 = true;
    }
    if (ws && !ws.canvasInfiniteV1) {
      // Infinite-canvas migration (one-time): shift existing cards to the
      // centre of the 12,000x12,000 stage so every direction has room.
      ws.excerpts = ws.excerpts.map((c) => ({
        ...c,
        canvasX: c.canvasX + CANVAS_CENTER,
        canvasY: c.canvasY + CANVAS_CENTER,
      }));
      ws.ideas = ws.ideas.map((c) => ({
        ...c,
        canvasX: c.canvasX + CANVAS_CENTER,
        canvasY: c.canvasY + CANVAS_CENTER,
      }));
      ws.canvasInfiniteV1 = true;
      try {
        saveWorkspaceData(ws);
      } catch {
        // Persisted on next autosave either way.
      }
    }
    return ws;
  } catch {
    return null;
  }
}

export function saveWorkspaceData(workspace: WorkspaceData): void {
  const savedAt = Date.now();
  localStorage.setItem(
    `${WS_PREFIX}${workspace.project.id}`,
    JSON.stringify(workspace)
  );
  try {
    localStorage.setItem(
      `${WS_SAVEDAT_PREFIX}${workspace.project.id}`,
      String(savedAt)
    );
  } catch {
    // Ignore storage errors
  }
  upsertProjectSummary(workspace.project);
  writeWorkspaceJournal(workspace, savedAt);
}

export async function ensureUserProjectsSeeded(
  userId: string,
  userName: string
): Promise<Project[]> {
  const existing = loadUserProjects(userId);
  if (existing.length > 0) return existing;

  const now = new Date().toISOString();
  const projectId = `proj_sample_${userId}`;
  const documents: ProjectDocument[] = [];

  for (const spec of SAMPLE_DOCS) {
    const docId = `${projectId}_${spec.idSuffix}`;
    const bytes = buildTextPdfBytes(spec.title, spec.pages);
    await savePdfBytes(docId, bytes);
    documents.push({
      id: docId,
      projectId,
      title: spec.title,
      tags: ['Sample', 'Research'],
      fileLocation: `indexeddb://${docId}`,
      fileType: 'pdf',
      pageCount: spec.pages.length,
      fileSizeBytes: bytes.byteLength,
      importStatus: 'ready',
      isScanned: false,
      isSample: true,
      addedAt: now,
    });
  }

  const annId = `${projectId}_ann_1`;
  const excerptId = `${projectId}_ex_1`;
  const ideaId = `${projectId}_idea_1`;

  const project: Project = {
    id: projectId,
    ownerId: userId,
    title: 'Sample Project: Active Reading & Synthesis',
    description:
      'Starter example with 2 sample PDFs, linked excerpt & idea cards, and organized notes.',
    icon: 'book',
    isSample: true,
    isArchived: false,
    collaborators: [],
    documentCount: documents.length,
    lastOpenedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  const workspace: WorkspaceData = {
    project,
    documents,
    annotations: [
      {
        id: annId,
        documentId: documents[0].id,
        pageNumber: 1,
        selectedText:
          'Linking each excerpt card directly to its source document and page coordinate turns passive highlighting into an active index.',
        annotationType: 'highlight',
        color: 'blue',
        comment: 'Core argument for excerpt-linked synthesis.',
        position: {
          rects: [{ x: 0.085, y: 0.27, width: 0.82, height: 0.048 }],
        },
        authorId: userId,
        authorName: userName,
        createdAt: now,
        updatedAt: now,
      },
    ],
    excerpts: [
      {
        id: excerptId,
        projectId,
        documentId: documents[0].id,
        documentTitle: documents[0].title,
        pageNumber: 1,
        text: 'Linking each excerpt card directly to its source document and page coordinate turns passive highlighting into an active index.',
        color: 'blue',
        comment: 'Core argument for excerpt-linked synthesis.',
        annotationId: annId,
        sourcePosition: {
          rects: [{ x: 0.085, y: 0.27, width: 0.82, height: 0.048 }],
        },
        canvasX: 48,
        canvasY: 48,
        canvasWidth: 280,
        createdAt: now,
      },
    ],
    ideas: [
      {
        id: ideaId,
        projectId,
        title: 'Synthesis Principle',
        text: 'Always verify quotes by tapping the excerpt card to inspect surrounding context in the PDF.',
        color: 'yellow',
        canvasX: 390,
        canvasY: 72,
        canvasWidth: 260,
        createdAt: now,
        updatedAt: now,
      },
    ],
    connections: [
      {
        id: `${projectId}_conn_1`,
        projectId,
        sourceItemId: excerptId,
        targetItemId: ideaId,
        relationshipLabel: 'supports',
        createdAt: now,
      },
    ],
    notes: [
      {
        id: `${projectId}_note_1`,
        projectId,
        folder: 'Overview',
        title: 'Literature Synthesis (Sample)',
        richTextContent: `
        <h1>Research Synthesis (Sample Note)</h1>
        <p>Welcome to <strong>Agrasandhani</strong>. This example project demonstrates how PDF reading, the visual Workspace, and structured Notes connect.</p>
        <h2>How Links Work</h2>
        <ul>
          <li>Highlight any passage in the PDF and click <strong>Send to Workspace</strong> or <strong>Cite in Note</strong>.</li>
          <li>Click this citation pill to jump straight to page 1: <button type="button" class="excerpt-link-pill" data-excerpt-id="${excerptId}" contenteditable="false">${documents[0].title} · p. 1</button></li>
        </ul>
        <blockquote>Example project: feel free to edit, duplicate, or delete this project at any time.</blockquote>
      `.trim(),
        createdAt: now,
        updatedAt: now,
      },
      {
        id: `${projectId}_note_2`,
        projectId,
        folder: 'Methodology',
        title: 'Reading Checklist',
        richTextContent: `
        <h2>Active Reading Checklist</h2>
        <ol>
          <li>Skim headings and figures first.</li>
          <li>Highlight key claims in blue and open questions in pink.</li>
          <li>Connect related excerpt cards in the Workspace canvas.</li>
        </ol>
      `.trim(),
        createdAt: now,
        updatedAt: now,
      },
    ],
    comments: [],
    links: [],
  };

  saveWorkspaceData(workspace);
  return [project];
}

export function formatRelativeTime(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function hashPassword(raw: string): string {
  let hash = 0;
  for (let i = 0; i < raw.length; i++) {
    hash = (hash << 5) - hash + raw.charCodeAt(i);
    hash |= 0;
  }
  return hash.toString(16);
}
