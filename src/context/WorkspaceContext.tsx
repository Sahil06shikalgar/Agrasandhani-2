import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import type {
  AnnotationType,
  CardConnection,
  CitationToInsert,
  CollaboratorRole,
  DesktopRightTab,
  ExcerptCard,
  GlobalSearchResult,
  HighlightColor,
  IdeaCard,
  InkStroke,
  JumpTarget,
  MobileTab,
  NormalizedRect,
  NoteItem,
  PdfAnnotation,
  Project,
  ProjectDocument,
  ShapeGeometry,
  StudioTab,
  SyncState,
  WorkspaceData,
  WorkspaceInkStroke,
} from '../types/agrasandhani';
import {
  deletePdfBytes,
  ensureUserProjectsSeeded,
  isCloudSyncConfigured,
  LAYOUT_PREFIX,
  loadPdfBytes,
  loadUserProjects,
  loadWorkspaceData,
  makeId,
  removeProjectRecord,
  savePdfBytes,
  saveWorkspaceData,
} from '../lib/storage';
import { buildTextPdfBytes } from '../lib/sampleData';
import { imageFileToPdfBytes, inspectPdfDocument } from '../lib/pdfStudio';
import { useAuth } from './AuthContext';

export interface AddAnnotationInput {
  documentId: string;
  pageNumber: number;
  selectedText: string;
  surroundingContext?: string;
  annotationType: AnnotationType;
  color: HighlightColor;
  strokeColor?: string;
  strokeWidth?: number;
  comment?: string;
  rects: NormalizedRect[];
  inkStrokes?: InkStroke[];
  shape?: ShapeGeometry;
}

export interface SaveExcerptInput {
  documentId: string;
  pageNumber: number;
  text: string;
  imageDataUrl?: string;
  surroundingContext?: string;
  color: HighlightColor;
  comment?: string;
  annotationId?: string;
  rects?: NormalizedRect[];
  canvasX?: number;
  canvasY?: number;
}

interface WorkspaceContextValue {
  projects: Project[];
  isLoadingProjects: boolean;
  projectsError: string | null;
  activeWorkspace: WorkspaceData | null;
  activeDocumentId: string | null;
  setActiveDocumentId: React.Dispatch<React.SetStateAction<string | null>>;
  activeNoteId: string | null;
  setActiveNoteId: React.Dispatch<React.SetStateAction<string | null>>;
  syncState: SyncState;
  isOnline: boolean;
  lastSavedAt: string | null;
  isCloudConfigured: boolean;
  jumpTarget: JumpTarget | null;
  mobileTab: MobileTab;
  setMobileTab: React.Dispatch<React.SetStateAction<MobileTab>>;
  desktopRightTab: DesktopRightTab;
  setDesktopRightTab: React.Dispatch<React.SetStateAction<DesktopRightTab>>;
  studioOpenRequest: boolean;
  setStudioOpenRequest: React.Dispatch<React.SetStateAction<boolean>>;
  studioInitialTab: StudioTab;
  openStudioTab: (tab: StudioTab) => void;
  citationToInsert: CitationToInsert | null;
  clearCitationToInsert: () => void;
  requestInsertCitationInNote: (citation: CitationToInsert) => void;
  canUndoAnnotation: boolean;
  canRedoAnnotation: boolean;
  undoAnnotation: () => void;
  redoAnnotation: () => void;
  refreshProjects: () => Promise<void>;
  createProject: (title: string, description: string) => Promise<Project>;
  renameProject: (projectId: string, title: string, description: string) => void;
  duplicateProject: (projectId: string) => Promise<Project | null>;
  toggleArchiveProject: (projectId: string) => void;
  deleteProject: (projectId: string) => Promise<void>;
  openProject: (projectId: string) => void;
  closeProject: () => void;
  searchAllProjects: (query: string) => GlobalSearchResult[];
  exportProjectPackage: (projectId: string) => Promise<string | null>;
  importProjectPackage: (rawJson: string) => Promise<Project>;
  importPdfToProject: (
    projectId: string,
    file: File,
    customTitle?: string,
    tags?: string[]
  ) => Promise<ProjectDocument>;
  importWebTextAsPdf: (
    projectId: string,
    title: string,
    url: string,
    content: string
  ) => Promise<ProjectDocument>;
  renameDocument: (documentId: string, title: string, tags: string[]) => void;
  updateDocumentMeta: (documentId: string, patch: Partial<ProjectDocument>) => void;
  replaceDocumentPdf: (documentId: string, file: File) => Promise<void>;
  removeDocument: (documentId: string) => Promise<void>;
  addAnnotation: (input: AddAnnotationInput) => PdfAnnotation | null;
  updateAnnotation: (annotationId: string, patch: Partial<PdfAnnotation>) => void;
  deleteAnnotation: (annotationId: string) => void;
  saveExcerpt: (input: SaveExcerptInput) => ExcerptCard | null;
  updateExcerpt: (excerptId: string, patch: Partial<ExcerptCard>) => void;
  deleteExcerpt: (excerptId: string) => void;
  addIdeaCard: (title: string, text: string, color?: HighlightColor) => IdeaCard | null;
  updateIdeaCard: (ideaId: string, patch: Partial<IdeaCard>) => void;
  deleteIdeaCard: (ideaId: string) => void;
  arrangeWorkspaceSequentially: () => void;
  addConnection: (
    sourceItemId: string,
    targetItemId: string,
    relationshipLabel: string
  ) => CardConnection | null;
  deleteConnection: (connectionId: string) => void;
  addWorkspaceInkStroke: (stroke: WorkspaceInkStroke) => void;
  undoWorkspaceInk: () => void;
  eraseWorkspaceInkAt: (x: number, y: number, radius?: number) => void;
  inviteCollaborator: (email: string, role: CollaboratorRole) => void;
  removeCollaborator: (email: string) => void;
  toggleReadOnlyShare: () => void;
  markNotificationsRead: () => void;
  recordExport: (format: string) => void;
  createNote: (title: string, folder: string) => NoteItem | null;
  updateNote: (noteId: string, patch: Partial<NoteItem>) => void;
  deleteNote: (noteId: string) => void;
  jumpToLocation: (
    documentId: string,
    pageNumber: number,
    annotationId?: string,
    excerptId?: string
  ) => void;
  jumpToExcerpt: (excerptId: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceData | null>(null);
  const [activeDocumentId, setActiveDocumentId] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const isCloudConfigured = isCloudSyncConfigured();
  const [syncState, setSyncState] = useState<SyncState>(
    isCloudConfigured ? 'synced' : 'offline-demo'
  );
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [jumpTarget, setJumpTarget] = useState<JumpTarget | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>('document');
  const [desktopRightTab, setDesktopRightTab] = useState<DesktopRightTab>('workspace');
  const [studioOpenRequest, setStudioOpenRequest] = useState(false);
  const [studioInitialTab, setStudioInitialTab] = useState<StudioTab>('pages');
  const openStudioTab = useCallback((tab: StudioTab) => {
    setStudioInitialTab(tab);
    setStudioOpenRequest(true);
  }, []);
  const [citationToInsert, setCitationToInsert] = useState<CitationToInsert | null>(
    null
  );
  const [undoStack, setUndoStack] = useState<PdfAnnotation[][]>([]);
  const [redoStack, setRedoStack] = useState<PdfAnnotation[][]>([]);
  const saveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshProjects = useCallback(async () => {
    if (!user) {
      setProjects([]);
      setActiveWorkspace(null);
      return;
    }
    setIsLoadingProjects(true);
    setProjectsError(null);
    try {
      const seeded = await ensureUserProjectsSeeded(user.id, user.name);
      setProjects(seeded);
    } catch (err) {
      setProjectsError(
        err instanceof Error ? err.message : 'Failed to load projects.'
      );
    } finally {
      setIsLoadingProjects(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  const commitWorkspaceImmediate = useCallback(
    (ws: WorkspaceData) => {
      try {
        saveWorkspaceData(ws);
        setLastSavedAt(new Date().toISOString());
        setSyncState(isOnline && isCloudConfigured ? 'synced' : 'offline-demo');
        if (user) {
          setProjects(loadUserProjects(user.id));
        }
      } catch {
        setSyncState('error');
      }
    },
    [isCloudConfigured, isOnline, user]
  );

  const scheduleWorkspaceSave = useCallback(
    (ws: WorkspaceData) => {
      setSyncState('saving');
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        commitWorkspaceImmediate(ws);
      }, 420);
    },
    [commitWorkspaceImmediate]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const createProject = useCallback(
    async (title: string, description: string) => {
      if (!user) throw new Error('Must be signed in to create a project.');
      const now = new Date().toISOString();
      const project: Project = {
        id: makeId('proj'),
        ownerId: user.id,
        title: title.trim() || 'Untitled Research Project',
        description: description.trim(),
        icon: 'folder',
        isArchived: false,
        collaborators: [],
        documentCount: 0,
        lastOpenedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      const defaultNote: NoteItem = {
        id: makeId('note'),
        projectId: project.id,
        folder: 'General',
        title: 'Research Notes',
        richTextContent: `<h1>${project.title}</h1><p>Import a PDF to highlight passages, save excerpt cards to the Workspace, and cite them here.</p>`,
        createdAt: now,
        updatedAt: now,
      };
      commitWorkspaceImmediate({
        project,
        documents: [],
        annotations: [],
        excerpts: [],
        ideas: [],
        connections: [],
        notes: [defaultNote],
        comments: [],
      });
      return project;
    },
    [user, commitWorkspaceImmediate]
  );

  const renameProject = useCallback(
    (projectId: string, title: string, description: string) => {
      const ws = loadWorkspaceData(projectId);
      if (!ws) return;
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...ws,
        project: {
          ...ws.project,
          title: title.trim() || ws.project.title,
          description: description.trim(),
          updatedAt: now,
        },
      };
      commitWorkspaceImmediate(updated);
      if (activeWorkspace?.project.id === projectId) {
        setActiveWorkspace(updated);
      }
    },
    [activeWorkspace, commitWorkspaceImmediate]
  );

  const duplicateProject = useCallback(
    async (projectId: string) => {
      if (!user) return null;
      const ws = loadWorkspaceData(projectId);
      if (!ws) return null;
      const now = new Date().toISOString();
      const newProjId = makeId('proj');
      const docMap = new Map<string, string>();
      const newDocs: ProjectDocument[] = [];

      for (const doc of ws.documents) {
        const newDocId = makeId('doc');
        docMap.set(doc.id, newDocId);
        const bytes = await loadPdfBytes(doc.id);
        if (bytes) {
          await savePdfBytes(newDocId, bytes);
        }
        newDocs.push({
          ...doc,
          id: newDocId,
          projectId: newProjId,
          fileLocation: `indexeddb://${newDocId}`,
          addedAt: now,
        });
      }

      const newProj: Project = {
        ...ws.project,
        id: newProjId,
        ownerId: user.id,
        title: `${ws.project.title} (Copy)`,
        isSample: false,
        isArchived: false,
        lastOpenedAt: now,
        createdAt: now,
        updatedAt: now,
      };

      const cloned: WorkspaceData = {
        project: newProj,
        documents: newDocs,
        annotations: ws.annotations.map((ann) => ({
          ...ann,
          id: makeId('ann'),
          documentId: docMap.get(ann.documentId) ?? ann.documentId,
        })),
        excerpts: ws.excerpts.map((ex) => ({
          ...ex,
          id: makeId('ex'),
          projectId: newProjId,
          documentId: docMap.get(ex.documentId) ?? ex.documentId,
        })),
        ideas: ws.ideas.map((idea) => ({
          ...idea,
          id: makeId('idea'),
          projectId: newProjId,
        })),
        connections: [],
        notes: ws.notes.map((n) => ({
          ...n,
          id: makeId('note'),
          projectId: newProjId,
        })),
        comments: [],
      };

      commitWorkspaceImmediate(cloned);
      return newProj;
    },
    [user, commitWorkspaceImmediate]
  );

  const toggleArchiveProject = useCallback(
    (projectId: string) => {
      const ws = loadWorkspaceData(projectId);
      if (!ws) return;
      const updated: WorkspaceData = {
        ...ws,
        project: {
          ...ws.project,
          isArchived: !ws.project.isArchived,
          updatedAt: new Date().toISOString(),
        },
      };
      commitWorkspaceImmediate(updated);
    },
    [commitWorkspaceImmediate]
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      const ws = loadWorkspaceData(projectId);
      if (ws) {
        for (const doc of ws.documents) {
          await deletePdfBytes(doc.id).catch(() => undefined);
        }
      }
      removeProjectRecord(projectId);
      if (activeWorkspace?.project.id === projectId) {
        setActiveWorkspace(null);
        setActiveDocumentId(null);
        setActiveNoteId(null);
      }
      if (user) {
        setProjects(loadUserProjects(user.id));
      }
    },
    [activeWorkspace, user]
  );

  const openProject = useCallback(
    (projectId: string) => {
      const ws = loadWorkspaceData(projectId);
      if (!ws) return;
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...ws,
        project: { ...ws.project, lastOpenedAt: now },
      };
      commitWorkspaceImmediate(updated);
      setActiveWorkspace(updated);
      setActiveDocumentId(updated.documents[0]?.id ?? null);
      setActiveNoteId(updated.notes[0]?.id ?? null);
      setUndoStack([]);
      setRedoStack([]);
      setJumpTarget(null);
      setMobileTab('document');
    },
    [commitWorkspaceImmediate]
  );

  const closeProject = useCallback(() => {
    setActiveWorkspace(null);
    setActiveDocumentId(null);
    setActiveNoteId(null);
    setJumpTarget(null);
  }, []);

  const searchAllProjects = useCallback(
    (query: string): GlobalSearchResult[] => {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      const results: GlobalSearchResult[] = [];
      for (const proj of projects) {
        if (
          proj.title.toLowerCase().includes(q) ||
          proj.description.toLowerCase().includes(q)
        ) {
          results.push({
            projectId: proj.id,
            projectTitle: proj.title,
            kind: 'project',
            title: proj.title,
            snippet: proj.description || 'Research project',
          });
        }
        const ws = loadWorkspaceData(proj.id);
        if (!ws) continue;
        for (const doc of ws.documents) {
          if (
            doc.title.toLowerCase().includes(q) ||
            doc.tags.some((t) => t.toLowerCase().includes(q))
          ) {
            results.push({
              projectId: proj.id,
              projectTitle: proj.title,
              kind: 'document',
              title: doc.title,
              snippet: `${doc.pageCount} pages`,
              documentId: doc.id,
              pageNumber: 1,
            });
          }
        }
        for (const ex of ws.excerpts) {
          if (
            ex.text.toLowerCase().includes(q) ||
            ex.comment.toLowerCase().includes(q)
          ) {
            results.push({
              projectId: proj.id,
              projectTitle: proj.title,
              kind: 'excerpt',
              title: `${ex.documentTitle} · p. ${ex.pageNumber}`,
              snippet: ex.text.slice(0, 120),
              documentId: ex.documentId,
              pageNumber: ex.pageNumber,
            });
          }
        }
        for (const idea of ws.ideas) {
          if (
            idea.title.toLowerCase().includes(q) ||
            idea.text.toLowerCase().includes(q)
          ) {
            results.push({
              projectId: proj.id,
              projectTitle: proj.title,
              kind: 'idea',
              title: idea.title,
              snippet: idea.text.slice(0, 120),
            });
          }
        }
        for (const note of ws.notes) {
          const plain = note.richTextContent.replace(/<[^>]+>/g, ' ');
          if (
            note.title.toLowerCase().includes(q) ||
            plain.toLowerCase().includes(q)
          ) {
            results.push({
              projectId: proj.id,
              projectTitle: proj.title,
              kind: 'note',
              title: note.title,
              snippet: plain.trim().slice(0, 120),
              noteId: note.id,
            });
          }
        }
      }
      return results.slice(0, 30);
    },
    [projects]
  );

  const exportProjectPackage = useCallback(async (projectId: string) => {
    const ws = loadWorkspaceData(projectId);
    if (!ws) return null;

    const toBase64 = (bytes: Uint8Array): string => {
      let binary = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
      }
      return btoa(binary);
    };

    const pdfFiles: Record<string, string> = {};
    for (const doc of ws.documents) {
      const bytes = await loadPdfBytes(doc.id).catch(() => null);
      if (bytes && bytes.byteLength > 0) {
        pdfFiles[doc.id] = toBase64(bytes);
      }
    }

    let layout: { splitLeftPercent?: number; desktopRightTab?: string } | undefined;
    try {
      const rawLayout = localStorage.getItem(`${LAYOUT_PREFIX}${projectId}`);
      if (rawLayout) {
        layout = JSON.parse(rawLayout) as {
          splitLeftPercent?: number;
          desktopRightTab?: string;
        };
      }
    } catch {
      layout = undefined;
    }

    return JSON.stringify(
      {
        format: 'agrasandhani-project-package-v2',
        exportedAt: new Date().toISOString(),
        workspace: ws,
        pdfFiles,
        layout,
      },
      null,
      2
    );
  }, []);

  const importProjectPackage = useCallback(
    async (rawJson: string) => {
      if (!user) throw new Error('Must be signed in to import a project.');
      const parsed = JSON.parse(rawJson) as {
        workspace?: WorkspaceData;
        pdfFiles?: Record<string, string>;
        layout?: { splitLeftPercent?: number; desktopRightTab?: string };
      };
      const incoming = parsed?.workspace;
      if (!incoming?.project?.title) {
        throw new Error('Invalid Agrasandhani project package file.');
      }

      const fromBase64 = (b64: string): Uint8Array => {
        const binary = atob(b64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        return bytes;
      };

      const now = new Date().toISOString();
      const newProjId = makeId('proj');
      const docMap = new Map<string, string>();
      const annMap = new Map<string, string>();
      const excerptMap = new Map<string, string>();
      const ideaMap = new Map<string, string>();

      const newDocs: ProjectDocument[] = [];
      for (const doc of incoming.documents ?? []) {
        const newDocId = makeId('doc');
        docMap.set(doc.id, newDocId);
        const encoded = parsed.pdfFiles?.[doc.id];
        if (encoded) {
          const bytes = fromBase64(encoded);
          await savePdfBytes(newDocId, bytes);
          newDocs.push({
            ...doc,
            id: newDocId,
            projectId: newProjId,
            fileLocation: `indexeddb://${newDocId}`,
            fileSizeBytes: bytes.byteLength,
            importStatus: 'ready',
          });
        } else {
          newDocs.push({
            ...doc,
            id: newDocId,
            projectId: newProjId,
            importStatus: 'error',
          });
        }
      }

      const newAnnotations = (incoming.annotations ?? []).map((ann) => {
        const newAnnId = makeId('ann');
        annMap.set(ann.id, newAnnId);
        return {
          ...ann,
          id: newAnnId,
          documentId: docMap.get(ann.documentId) ?? ann.documentId,
        };
      });

      const newExcerpts = (incoming.excerpts ?? []).map((ex) => {
        const newExId = makeId('ex');
        excerptMap.set(ex.id, newExId);
        return {
          ...ex,
          id: newExId,
          projectId: newProjId,
          documentId: docMap.get(ex.documentId) ?? ex.documentId,
          annotationId: ex.annotationId
            ? annMap.get(ex.annotationId) ?? ex.annotationId
            : undefined,
        };
      });

      const newIdeas = (incoming.ideas ?? []).map((idea) => {
        const newIdeaId = makeId('idea');
        ideaMap.set(idea.id, newIdeaId);
        return {
          ...idea,
          id: newIdeaId,
          projectId: newProjId,
        };
      });

      const remapCardId = (oldId: string) =>
        excerptMap.get(oldId) ?? ideaMap.get(oldId) ?? oldId;

      const newConnections = (incoming.connections ?? []).map((conn) => ({
        ...conn,
        id: makeId('conn'),
        projectId: newProjId,
        sourceItemId: remapCardId(conn.sourceItemId),
        targetItemId: remapCardId(conn.targetItemId),
      }));

      const newNotes = (incoming.notes ?? []).map((note) => {
        let html = note.richTextContent;
        excerptMap.forEach((nextId, prevId) => {
          html = html.split(`data-excerpt-id="${prevId}"`).join(`data-excerpt-id="${nextId}"`);
        });
        docMap.forEach((nextId, prevId) => {
          html = html.split(`data-doc-id="${prevId}"`).join(`data-doc-id="${nextId}"`);
        });
        return {
          ...note,
          id: makeId('note'),
          projectId: newProjId,
          richTextContent: html,
        };
      });

      const imported: WorkspaceData = {
        ...incoming,
        project: {
          ...incoming.project,
          id: newProjId,
          ownerId: user.id,
          title: incoming.project.title,
          isSample: false,
          documentCount: newDocs.length,
          lastOpenedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        documents: newDocs,
        annotations: newAnnotations,
        excerpts: newExcerpts,
        ideas: newIdeas,
        connections: newConnections,
        notes: newNotes,
      };

      if (parsed.layout) {
        try {
          localStorage.setItem(
            `${LAYOUT_PREFIX}${newProjId}`,
            JSON.stringify(parsed.layout)
          );
        } catch {
          // Ignore storage errors
        }
      }

      commitWorkspaceImmediate(imported);
      return imported.project;
    },
    [user, commitWorkspaceImmediate]
  );

  const importPdfToProject = useCallback(
    async (
      projectId: string,
      file: File,
      customTitle?: string,
      tags?: string[]
    ) => {
      const isImage =
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp)$/i.test(file.name);
      let bytes: Uint8Array;
      let pageCount = 1;
      let isScanned = false;

      if (isImage) {
        bytes = await imageFileToPdfBytes(file);
        isScanned = true;
      } else {
        const buf = await file.arrayBuffer();
        bytes = new Uint8Array(buf);
        const info = await inspectPdfDocument(bytes, file.name);
        pageCount = info.pageCount;
        isScanned = info.isScanned;
      }

      const docId = makeId('doc');
      await savePdfBytes(docId, bytes);
      const now = new Date().toISOString();
      const docTitle =
        customTitle?.trim() ||
        file.name.replace(/\.(pdf|png|jpe?g|webp)$/i, '') ||
        'Document';

      const doc: ProjectDocument = {
        id: docId,
        projectId,
        title: docTitle,
        tags: tags ?? [],
        fileLocation: `indexeddb://${docId}`,
        fileType: 'pdf',
        pageCount,
        fileSizeBytes: bytes.byteLength,
        importStatus: 'ready',
        isScanned,
        addedAt: now,
      };

      const ws = loadWorkspaceData(projectId);
      if (ws) {
        const docs = [...ws.documents, doc];
        const updated: WorkspaceData = {
          ...ws,
          documents: docs,
          project: {
            ...ws.project,
            documentCount: docs.length,
            updatedAt: now,
            lastOpenedAt: now,
          },
        };
        commitWorkspaceImmediate(updated);
        if (activeWorkspace?.project.id === projectId) {
          setActiveWorkspace(updated);
          setActiveDocumentId(docId);
        }
      }
      return doc;
    },
    [activeWorkspace, commitWorkspaceImmediate]
  );

  const importWebTextAsPdf = useCallback(
    async (projectId: string, title: string, url: string, content: string) => {
      const cleanTitle = title.trim() || 'Web Source Snapshot';
      const paragraphs = content
        .split(/\n{2,}/)
        .map((p) => p.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (url.trim()) {
        paragraphs.unshift(`Source URL: ${url.trim()}`);
      }
      if (paragraphs.length === 0) {
        paragraphs.push('No readable text content was extracted.');
      }

      const bytes = buildTextPdfBytes(cleanTitle, [
        { heading: cleanTitle, paragraphs },
      ]);
      const docId = makeId('doc');
      await savePdfBytes(docId, bytes);
      const now = new Date().toISOString();
      const doc: ProjectDocument = {
        id: docId,
        projectId,
        title: cleanTitle,
        tags: ['Web Source'],
        fileLocation: url.trim() || `indexeddb://${docId}`,
        fileType: 'web-snapshot',
        pageCount: 1,
        fileSizeBytes: bytes.byteLength,
        importStatus: 'ready',
        isScanned: false,
        addedAt: now,
      };

      const ws = loadWorkspaceData(projectId);
      if (ws) {
        const docs = [...ws.documents, doc];
        const updated: WorkspaceData = {
          ...ws,
          documents: docs,
          project: {
            ...ws.project,
            documentCount: docs.length,
            updatedAt: now,
            lastOpenedAt: now,
          },
        };
        commitWorkspaceImmediate(updated);
        if (activeWorkspace?.project.id === projectId) {
          setActiveWorkspace(updated);
          setActiveDocumentId(docId);
        }
      }
      return doc;
    },
    [activeWorkspace, commitWorkspaceImmediate]
  );

  const renameDocument = useCallback(
    (documentId: string, title: string, tags: string[]) => {
      if (!activeWorkspace) return;
      const now = new Date().toISOString();
      const cleanTitle = title.trim();
      if (!cleanTitle) return;
      const updated: WorkspaceData = {
        ...activeWorkspace,
        documents: activeWorkspace.documents.map((d) =>
          d.id === documentId ? { ...d, title: cleanTitle, tags } : d
        ),
        excerpts: activeWorkspace.excerpts.map((ex) =>
          ex.documentId === documentId ? { ...ex, documentTitle: cleanTitle } : ex
        ),
        project: { ...activeWorkspace.project, updatedAt: now },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const updateDocumentMeta = useCallback(
    (documentId: string, patch: Partial<ProjectDocument>) => {
      if (!activeWorkspace) return;
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...activeWorkspace,
        documents: activeWorkspace.documents.map((d) =>
          d.id === documentId ? { ...d, ...patch } : d
        ),
        project: { ...activeWorkspace.project, updatedAt: now },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const replaceDocumentPdf = useCallback(
    async (documentId: string, file: File) => {
      if (!activeWorkspace) return;
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      const { pageCount, isScanned } = await inspectPdfDocument(bytes, file.name);
      await savePdfBytes(documentId, bytes);
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...activeWorkspace,
        documents: activeWorkspace.documents.map((d) =>
          d.id === documentId
            ? {
                ...d,
                pageCount,
                fileSizeBytes: bytes.byteLength,
                importStatus: 'ready',
                isScanned,
              }
            : d
        ),
        project: { ...activeWorkspace.project, updatedAt: now },
      };
      setActiveWorkspace(updated);
      commitWorkspaceImmediate(updated);
    },
    [activeWorkspace, commitWorkspaceImmediate]
  );

  const removeDocument = useCallback(
    async (documentId: string) => {
      if (!activeWorkspace) return;
      await deletePdfBytes(documentId).catch(() => undefined);
      const now = new Date().toISOString();
      const remainingDocs = activeWorkspace.documents.filter(
        (d) => d.id !== documentId
      );
      const updated: WorkspaceData = {
        ...activeWorkspace,
        documents: remainingDocs,
        annotations: activeWorkspace.annotations.filter(
          (a) => a.documentId !== documentId
        ),
        project: {
          ...activeWorkspace.project,
          documentCount: remainingDocs.length,
          updatedAt: now,
        },
      };
      setActiveWorkspace(updated);
      if (activeDocumentId === documentId) {
        setActiveDocumentId(remainingDocs[0]?.id ?? null);
      }
      commitWorkspaceImmediate(updated);
    },
    [activeWorkspace, activeDocumentId, commitWorkspaceImmediate]
  );

  const commitAnnotationList = useCallback(
    (nextAnnotations: PdfAnnotation[]) => {
      if (!activeWorkspace) return;
      setUndoStack((prev) => [...prev.slice(-24), activeWorkspace.annotations]);
      setRedoStack([]);
      const updated: WorkspaceData = {
        ...activeWorkspace,
        annotations: nextAnnotations,
        project: {
          ...activeWorkspace.project,
          updatedAt: new Date().toISOString(),
        },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const undoAnnotation = useCallback(() => {
    if (!activeWorkspace || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, activeWorkspace.annotations]);
    const updated: WorkspaceData = { ...activeWorkspace, annotations: prev };
    setActiveWorkspace(updated);
    scheduleWorkspaceSave(updated);
  }, [activeWorkspace, undoStack, scheduleWorkspaceSave]);

  const redoAnnotation = useCallback(() => {
    if (!activeWorkspace || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, activeWorkspace.annotations]);
    const updated: WorkspaceData = { ...activeWorkspace, annotations: next };
    setActiveWorkspace(updated);
    scheduleWorkspaceSave(updated);
  }, [activeWorkspace, redoStack, scheduleWorkspaceSave]);

  const addAnnotation = useCallback(
    (input: AddAnnotationInput) => {
      if (!activeWorkspace || !user) return null;
      const now = new Date().toISOString();
      const ann: PdfAnnotation = {
        id: makeId('ann'),
        documentId: input.documentId,
        pageNumber: input.pageNumber,
        selectedText: input.selectedText.trim(),
        surroundingContext: input.surroundingContext,
        annotationType: input.annotationType,
        color: input.color,
        strokeColor: input.strokeColor,
        strokeWidth: input.strokeWidth,
        comment: input.comment?.trim() ?? '',
        position: {
          rects: input.rects,
          inkStrokes: input.inkStrokes,
          shape: input.shape,
        },
        authorId: user.id,
        authorName: user.name,
        createdAt: now,
        updatedAt: now,
      };
      commitAnnotationList([...activeWorkspace.annotations, ann]);
      return ann;
    },
    [activeWorkspace, user, commitAnnotationList]
  );

  const updateAnnotation = useCallback(
    (annotationId: string, patch: Partial<PdfAnnotation>) => {
      if (!activeWorkspace) return;
      const now = new Date().toISOString();
      commitAnnotationList(
        activeWorkspace.annotations.map((a) =>
          a.id === annotationId ? { ...a, ...patch, updatedAt: now } : a
        )
      );
    },
    [activeWorkspace, commitAnnotationList]
  );

  const deleteAnnotation = useCallback(
    (annotationId: string) => {
      if (!activeWorkspace) return;
      commitAnnotationList(
        activeWorkspace.annotations.filter((a) => a.id !== annotationId)
      );
    },
    [activeWorkspace, commitAnnotationList]
  );

  const saveExcerpt = useCallback(
    (input: SaveExcerptInput) => {
      if (!activeWorkspace) return null;
      const doc = activeWorkspace.documents.find((d) => d.id === input.documentId);
      const count = activeWorkspace.excerpts.length;
      const excerpt: ExcerptCard = {
        id: makeId('ex'),
        projectId: activeWorkspace.project.id,
        documentId: input.documentId,
        documentTitle: doc?.title ?? 'Document',
        pageNumber: input.pageNumber,
        text: input.text.trim(),
        imageDataUrl: input.imageDataUrl,
        surroundingContext: input.surroundingContext,
        color: input.color,
        comment: input.comment?.trim() ?? '',
        annotationId: input.annotationId,
        sourcePosition: { rects: input.rects ?? [] },
        canvasX: input.canvasX ?? 40 + (count % 3) * 310,
        canvasY: input.canvasY ?? 40 + Math.floor(count / 3) * 210,
        canvasWidth: 280,
        createdAt: new Date().toISOString(),
      };
      const updated: WorkspaceData = {
        ...activeWorkspace,
        excerpts: [excerpt, ...activeWorkspace.excerpts],
        project: {
          ...activeWorkspace.project,
          updatedAt: new Date().toISOString(),
        },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
      return excerpt;
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const updateExcerpt = useCallback(
    (excerptId: string, patch: Partial<ExcerptCard>) => {
      if (!activeWorkspace) return;
      const updated: WorkspaceData = {
        ...activeWorkspace,
        excerpts: activeWorkspace.excerpts.map((ex) =>
          ex.id === excerptId ? { ...ex, ...patch } : ex
        ),
        project: {
          ...activeWorkspace.project,
          updatedAt: new Date().toISOString(),
        },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const arrangeWorkspaceSequentially = useCallback(() => {
    if (!activeWorkspace) return;
    const cols = 2;
    const colWidth = 280;
    const colGap = 28;
    const rowGap = 24;
    const margin = 24;
    const colHeights = Array<number>(cols).fill(24);

    const place = (height: number) => {
      let bestCol = 0;
      for (let c = 1; c < cols; c++) {
        if (colHeights[c] < colHeights[bestCol]) bestCol = c;
      }
      const x = margin + bestCol * (colWidth + colGap);
      const y = colHeights[bestCol];
      colHeights[bestCol] = y + height + rowGap;
      return { x, y };
    };

    const sortedExcerpts = [...activeWorkspace.excerpts].sort((a, b) => {
      const cmp = a.documentTitle.localeCompare(b.documentTitle);
      if (cmp !== 0) return cmp;
      if (a.pageNumber !== b.pageNumber) return a.pageNumber - b.pageNumber;
      return a.createdAt.localeCompare(b.createdAt);
    });

    const excerptPos = new Map<string, { x: number; y: number }>();
    sortedExcerpts.forEach((ex) => {
      const h = ex.canvasHeight ?? (ex.imageDataUrl ? 230 : 185);
      excerptPos.set(ex.id, place(h));
    });

    const sortedIdeas = [...activeWorkspace.ideas].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt)
    );
    const ideaPos = new Map<string, { x: number; y: number }>();
    sortedIdeas.forEach((idea) => {
      const h = idea.canvasHeight ?? 150;
      ideaPos.set(idea.id, place(h));
    });

    const updated: WorkspaceData = {
      ...activeWorkspace,
      excerpts: activeWorkspace.excerpts.map((ex) => {
        const pos = excerptPos.get(ex.id);
        return pos
          ? { ...ex, canvasX: pos.x, canvasY: pos.y, canvasWidth: colWidth }
          : ex;
      }),
      ideas: activeWorkspace.ideas.map((idea) => {
        const pos = ideaPos.get(idea.id);
        return pos
          ? { ...idea, canvasX: pos.x, canvasY: pos.y, canvasWidth: colWidth }
          : idea;
      }),
      project: {
        ...activeWorkspace.project,
        updatedAt: new Date().toISOString(),
      },
    };
    setActiveWorkspace(updated);
    scheduleWorkspaceSave(updated);
  }, [activeWorkspace, scheduleWorkspaceSave]);

  const deleteExcerpt = useCallback(
    (excerptId: string) => {
      if (!activeWorkspace) return;
      const updated: WorkspaceData = {
        ...activeWorkspace,
        excerpts: activeWorkspace.excerpts.filter((ex) => ex.id !== excerptId),
        connections: activeWorkspace.connections.filter(
          (c) => c.sourceItemId !== excerptId && c.targetItemId !== excerptId
        ),
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const addIdeaCard = useCallback(
    (title: string, text: string, color: HighlightColor = 'yellow') => {
      if (!activeWorkspace) return null;
      const now = new Date().toISOString();
      const count = activeWorkspace.ideas.length;
      const idea: IdeaCard = {
        id: makeId('idea'),
        projectId: activeWorkspace.project.id,
        title: title.trim() || 'Idea',
        text: text.trim(),
        color,
        canvasX: 360 + (count % 2) * 290,
        canvasY: 60 + Math.floor(count / 2) * 190,
        canvasWidth: 260,
        createdAt: now,
        updatedAt: now,
      };
      const updated: WorkspaceData = {
        ...activeWorkspace,
        ideas: [...activeWorkspace.ideas, idea],
        project: { ...activeWorkspace.project, updatedAt: now },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
      return idea;
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const updateIdeaCard = useCallback(
    (ideaId: string, patch: Partial<IdeaCard>) => {
      if (!activeWorkspace) return;
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...activeWorkspace,
        ideas: activeWorkspace.ideas.map((idea) =>
          idea.id === ideaId ? { ...idea, ...patch, updatedAt: now } : idea
        ),
        project: { ...activeWorkspace.project, updatedAt: now },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const deleteIdeaCard = useCallback(
    (ideaId: string) => {
      if (!activeWorkspace) return;
      const updated: WorkspaceData = {
        ...activeWorkspace,
        ideas: activeWorkspace.ideas.filter((i) => i.id !== ideaId),
        connections: activeWorkspace.connections.filter(
          (c) => c.sourceItemId !== ideaId && c.targetItemId !== ideaId
        ),
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const addConnection = useCallback(
    (
      sourceItemId: string,
      targetItemId: string,
      relationshipLabel: string
    ) => {
      if (!activeWorkspace || sourceItemId === targetItemId) return null;
      const conn: CardConnection = {
        id: makeId('conn'),
        projectId: activeWorkspace.project.id,
        sourceItemId,
        targetItemId,
        relationshipLabel: relationshipLabel.trim() || 'related to',
        createdAt: new Date().toISOString(),
      };
      const updated: WorkspaceData = {
        ...activeWorkspace,
        connections: [...activeWorkspace.connections, conn],
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
      return conn;
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const deleteConnection = useCallback(
    (connectionId: string) => {
      if (!activeWorkspace) return;
      const updated: WorkspaceData = {
        ...activeWorkspace,
        connections: activeWorkspace.connections.filter(
          (c) => c.id !== connectionId
        ),
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const createNote = useCallback(
    (title: string, folder: string) => {
      if (!activeWorkspace) return null;
      const now = new Date().toISOString();
      const cleanTitle = title.trim() || 'Untitled Note';
      const note: NoteItem = {
        id: makeId('note'),
        projectId: activeWorkspace.project.id,
        folder: folder.trim() || 'General',
        title: cleanTitle,
        richTextContent: `<h1>${cleanTitle}</h1><p><br></p>`,
        createdAt: now,
        updatedAt: now,
      };
      const updated: WorkspaceData = {
        ...activeWorkspace,
        notes: [...activeWorkspace.notes, note],
        project: { ...activeWorkspace.project, updatedAt: now },
      };
      setActiveWorkspace(updated);
      setActiveNoteId(note.id);
      scheduleWorkspaceSave(updated);
      return note;
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const updateNote = useCallback(
    (noteId: string, patch: Partial<NoteItem>) => {
      if (!activeWorkspace) return;
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...activeWorkspace,
        notes: activeWorkspace.notes.map((n) =>
          n.id === noteId ? { ...n, ...patch, updatedAt: now } : n
        ),
        project: { ...activeWorkspace.project, updatedAt: now },
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const deleteNote = useCallback(
    (noteId: string) => {
      if (!activeWorkspace) return;
      const remaining = activeWorkspace.notes.filter((n) => n.id !== noteId);
      const updated: WorkspaceData = { ...activeWorkspace, notes: remaining };
      setActiveWorkspace(updated);
      if (activeNoteId === noteId) {
        setActiveNoteId(remaining[0]?.id ?? null);
      }
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, activeNoteId, scheduleWorkspaceSave]
  );

  const jumpToLocation = useCallback(
    (
      documentId: string,
      pageNumber: number,
      annotationId?: string,
      excerptId?: string
    ) => {
      setActiveDocumentId(documentId);
      setMobileTab('document');
      setJumpTarget({
        documentId,
        pageNumber,
        annotationId,
        excerptId,
        timestamp: Date.now(),
      });
    },
    []
  );

  const jumpToExcerpt = useCallback(
    (excerptId: string) => {
      if (!activeWorkspace) return;
      const ex = activeWorkspace.excerpts.find((e) => e.id === excerptId);
      if (ex) {
        jumpToLocation(ex.documentId, ex.pageNumber, ex.annotationId, ex.id);
      }
    },
    [activeWorkspace, jumpToLocation]
  );

  const requestInsertCitationInNote = useCallback(
    (citation: CitationToInsert) => {
      setCitationToInsert(citation);
      setDesktopRightTab('notes');
      setMobileTab('notes');
    },
    []
  );

  const clearCitationToInsert = useCallback(() => {
    setCitationToInsert(null);
  }, []);

  const inviteCollaborator = useCallback(
    (email: string, role: CollaboratorRole) => {
      if (!activeWorkspace) return;
      const normalized = email.trim().toLowerCase();
      if (!normalized) return;
      const now = new Date().toISOString();
      const collaborators = [
        ...(activeWorkspace.project.collaborators ?? []).filter(
          (c) => c.email !== normalized
        ),
        { email: normalized, role, addedAt: now },
      ];
      const notifications = [
        {
          id: makeId('notif'),
          message: `Invited ${normalized} as ${role}.`,
          createdAt: now,
          read: false,
        },
        ...(activeWorkspace.notifications ?? []),
      ];
      const updated: WorkspaceData = {
        ...activeWorkspace,
        project: {
          ...activeWorkspace.project,
          collaborators,
          updatedAt: now,
        },
        notifications,
      };
      setActiveWorkspace(updated);
      commitWorkspaceImmediate(updated);
    },
    [activeWorkspace, commitWorkspaceImmediate]
  );

  const removeCollaborator = useCallback(
    (email: string) => {
      if (!activeWorkspace) return;
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...activeWorkspace,
        project: {
          ...activeWorkspace.project,
          collaborators: (activeWorkspace.project.collaborators ?? []).filter(
            (c) => c.email !== email
          ),
          updatedAt: now,
        },
      };
      setActiveWorkspace(updated);
      commitWorkspaceImmediate(updated);
    },
    [activeWorkspace, commitWorkspaceImmediate]
  );

  const toggleReadOnlyShare = useCallback(() => {
    if (!activeWorkspace) return;
    const now = new Date().toISOString();
    const enabled = !activeWorkspace.project.isReadOnlyShareEnabled;
    const updated: WorkspaceData = {
      ...activeWorkspace,
      project: {
        ...activeWorkspace.project,
        isReadOnlyShareEnabled: enabled,
        shareToken: activeWorkspace.project.shareToken ?? makeId('share'),
        updatedAt: now,
      },
    };
    setActiveWorkspace(updated);
    commitWorkspaceImmediate(updated);
  }, [activeWorkspace, commitWorkspaceImmediate]);

  const markNotificationsRead = useCallback(() => {
    if (!activeWorkspace) return;
    const updated: WorkspaceData = {
      ...activeWorkspace,
      notifications: (activeWorkspace.notifications ?? []).map((n) => ({
        ...n,
        read: true,
      })),
    };
    setActiveWorkspace(updated);
    scheduleWorkspaceSave(updated);
  }, [activeWorkspace, scheduleWorkspaceSave]);

  const recordExport = useCallback(
    (format: string) => {
      if (!activeWorkspace || !user) return;
      const item = {
        id: makeId('exp'),
        format,
        exportedBy: user.name,
        createdAt: new Date().toISOString(),
      };
      const updated: WorkspaceData = {
        ...activeWorkspace,
        exportHistory: [item, ...(activeWorkspace.exportHistory ?? [])].slice(
          0,
          20
        ),
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, user, scheduleWorkspaceSave]
  );

  const addWorkspaceInkStroke = useCallback(
    (stroke: WorkspaceInkStroke) => {
      if (!activeWorkspace) return;
      const updated: WorkspaceData = {
        ...activeWorkspace,
        workspaceInk: [...(activeWorkspace.workspaceInk ?? []), stroke],
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  const undoWorkspaceInk = useCallback(() => {
    if (!activeWorkspace || !(activeWorkspace.workspaceInk ?? []).length) return;
    const updated: WorkspaceData = {
      ...activeWorkspace,
      workspaceInk: (activeWorkspace.workspaceInk ?? []).slice(0, -1),
    };
    setActiveWorkspace(updated);
    scheduleWorkspaceSave(updated);
  }, [activeWorkspace, scheduleWorkspaceSave]);

  const eraseWorkspaceInkAt = useCallback(
    (x: number, y: number, radius = 20) => {
      if (!activeWorkspace || !(activeWorkspace.workspaceInk ?? []).length) return;
      const hitsStroke = (pts: { x: number; y: number }[]) => {
        if (pts.length === 0) return false;
        if (pts.length === 1) return Math.hypot(pts[0].x - x, pts[0].y - y) <= radius;
        for (let i = 0; i < pts.length - 1; i++) {
          const x1 = pts[i].x;
          const y1 = pts[i].y;
          const x2 = pts[i + 1].x;
          const y2 = pts[i + 1].y;
          const dx = x2 - x1;
          const dy = y2 - y1;
          const lenSq = dx * dx + dy * dy;
          const t =
            lenSq === 0
              ? 0
              : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lenSq));
          if (Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= radius) {
            return true;
          }
        }
        return false;
      };
      const existing = activeWorkspace.workspaceInk ?? [];
      const remaining = existing.filter((s) => !hitsStroke(s.points));
      if (remaining.length === existing.length) return;
      const updated: WorkspaceData = {
        ...activeWorkspace,
        workspaceInk: remaining,
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        projects,
        isLoadingProjects,
        projectsError,
        activeWorkspace,
        activeDocumentId,
        setActiveDocumentId,
        activeNoteId,
        setActiveNoteId,
        syncState,
        isOnline,
        lastSavedAt,
        isCloudConfigured,
        jumpTarget,
        mobileTab,
        setMobileTab,
        desktopRightTab,
        setDesktopRightTab,
        studioOpenRequest,
        setStudioOpenRequest,
        studioInitialTab,
        openStudioTab,
        citationToInsert,
        clearCitationToInsert,
        requestInsertCitationInNote,
        canUndoAnnotation: undoStack.length > 0,
        canRedoAnnotation: redoStack.length > 0,
        undoAnnotation,
        redoAnnotation,
        refreshProjects,
        createProject,
        renameProject,
        duplicateProject,
        toggleArchiveProject,
        deleteProject,
        openProject,
        closeProject,
        searchAllProjects,
        exportProjectPackage,
        importProjectPackage,
        importPdfToProject,
        importWebTextAsPdf,
        renameDocument,
        updateDocumentMeta,
        replaceDocumentPdf,
        removeDocument,
        addAnnotation,
        updateAnnotation,
        deleteAnnotation,
        saveExcerpt,
        updateExcerpt,
        deleteExcerpt,
        addIdeaCard,
        updateIdeaCard,
        deleteIdeaCard,
        arrangeWorkspaceSequentially,
        addConnection,
        deleteConnection,
        addWorkspaceInkStroke,
        undoWorkspaceInk,
        eraseWorkspaceInkAt,
        inviteCollaborator,
        removeCollaborator,
        toggleReadOnlyShare,
        markNotificationsRead,
        recordExport,
        createNote,
        updateNote,
        deleteNote,
        jumpToLocation,
        jumpToExcerpt,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider');
  }
  return ctx;
}
