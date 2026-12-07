import type {
  Project,
  ProjectDocument,
  StoredUserRecord,
  User,
  UserSettings,
  WorkspaceData,
} from '../types/agrasandhani';
import { buildTextPdfBytes, SAMPLE_DOCS } from './sampleData';

export const DB_NAME = 'agrasandhani_db';
export const DB_VERSION = 1;
export const PDF_STORE = 'pdf_files';
export const USERS_KEY = 'agrasandhani_users_v2';
export const SESSION_KEY = 'agrasandhani_session_v2';
export const PROJECTS_KEY = 'agrasandhani_projects_v2';
export const WS_PREFIX = 'agrasandhani_ws_v2_';
export const LAYOUT_PREFIX = 'agrasandhani_layout_v2_';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'light',
  defaultHighlightColor: 'yellow',
  onboardingCompleted: false,
};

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
}

export function loadWorkspaceData(projectId: string): WorkspaceData | null {
  try {
    const raw = localStorage.getItem(`${WS_PREFIX}${projectId}`);
    return raw ? (JSON.parse(raw) as WorkspaceData) : null;
  } catch {
    return null;
  }
}

export function saveWorkspaceData(workspace: WorkspaceData): void {
  localStorage.setItem(
    `${WS_PREFIX}${workspace.project.id}`,
    JSON.stringify(workspace)
  );
  upsertProjectSummary(workspace.project);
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
