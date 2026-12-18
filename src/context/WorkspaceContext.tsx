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
  LinkAnchor,
  LinkEndpoint,
  MobileTab,
  NormalizedRect,
  NoteItem,
  PdfAnnotation,
  Folder,
  Project,
  ProjectDocument,
  ShapeGeometry,
  SpaceLink,
  StudioTab,
  SyncState,
  WorkspaceData,
  ThoughtTrain,
  WorkspaceInkStroke,
} from '../types/agrasandhani';
import type { NoteInsertRequest } from '../types/acts';
import {
  deletePdfBytes,
  ensureUserProjectsSeeded,
  isCloudSyncConfigured,
  LAYOUT_PREFIX,
  loadPdfBytes,
  loadAllFolders,
  loadUserFolders,
  loadUserProjects,
  saveAllFolders,
  loadWorkspaceData,
  makeId,
  removeProjectRecord,
  savePdfBytes,
  saveWorkspaceData,
  writeWorkspaceJournal,
} from '../lib/storage';
import { CANVAS_CENTER } from '../lib/canvasSize';
import {
  createSpaceLink,
  endpointExists,
  endpointLabel,
  endpointsEqual,
  findSpaceLink,
  noteEndpoint,
  pdfAnnotationEndpoint,
  pdfAreaEndpoint,
  refreshSpaceLinkStatuses,
  remapSpaceLinks,
  DEFAULT_LINK_COLOR,
  DEFAULT_LINK_RELATION,
  DEFAULT_LINK_WIDTH,
  type CreateSpaceLinkOptions,
} from '../lib/links';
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
  folders: Folder[];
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
  importedProvenance: import('../lib/provenance').ProvenanceVerification | null;
  clearCitationToInsert: () => void;
  requestInsertCitationInNote: (citation: CitationToInsert) => void;
  noteInsertRequest: NoteInsertRequest | null;
  requestNoteInsert: (request: { html: string; noteId?: string }) => void;
  clearNoteInsertRequest: () => void;
  magicPencilActive: boolean;
  setMagicPencilActive: React.Dispatch<React.SetStateAction<boolean>>;
  pendingLinkSource: LinkEndpoint | null;
  linkColor: string;
  setLinkColor: React.Dispatch<React.SetStateAction<string>>;
  linkWidth: number;
  setLinkWidth: React.Dispatch<React.SetStateAction<number>>;
  linkRelation: string;
  setLinkRelation: React.Dispatch<React.SetStateAction<string>>;
  selectedSpaceLinkId: string | null;
  setSelectedSpaceLinkId: React.Dispatch<React.SetStateAction<string | null>>;
  beginLinkFrom: (endpoint: LinkEndpoint) => void;
  cancelPendingLink: () => void;
  completeLinkTo: (endpoint: LinkEndpoint) => SpaceLink | null;
  handleEndpointTap: (endpoint: LinkEndpoint) => SpaceLink | null;
  addSpaceLink: (
    source: LinkEndpoint,
    target: LinkEndpoint,
    options?: CreateSpaceLinkOptions
  ) => SpaceLink | null;
  updateSpaceLink: (linkId: string, patch: Partial<SpaceLink>) => void;
  deleteSpaceLink: (linkId: string) => void;
  beginRelink: (link: SpaceLink) => void;
  openEndpoint: (endpoint: LinkEndpoint) => void;
  openSpaceLink: (linkId: string, fromEndpoint?: LinkEndpoint) => void;
  createNoteFromEndpoint: (endpoint: LinkEndpoint) => NoteItem | null;
  sendEndpointToNote: (endpoint: LinkEndpoint, noteId?: string) => SpaceLink | null;
  sendEndpointToWorkspace: (endpoint: LinkEndpoint) => SpaceLink | null;
  canUndoAnnotation: boolean;
  canRedoAnnotation: boolean;
  undoAnnotation: () => void;
  redoAnnotation: () => void;
  refreshProjects: () => Promise<void>;
  createProject: (title: string, description: string) => Promise<Project>;
  renameProject: (projectId: string, title: string, description: string) => void;
  createFolder: (name: string, parentId?: string | null) => Folder | null;
  renameFolder: (folderId: string, name: string) => void;
  deleteFolder: (folderId: string) => void;
  moveFolder: (folderId: string, newParentId: string | null) => boolean;
  moveProject: (projectId: string, folderId: string | null) => void;
  joinThoughtTrain: (cardIdA: string, cardIdB: string) => void;
  detachFromThoughtTrain: (cardId: string) => void;
  setThoughtTrainColor: (trainId: string, color: HighlightColor) => void;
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
  tagCards: (excerptIds: string[], ideaIds: string[], tag: string) => void;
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
  const { user, settings } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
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
  const [importedProvenance, setImportedProvenance] = useState<
    import('../lib/provenance').ProvenanceVerification | null
  >(null);
  const [citationToInsert, setCitationToInsert] = useState<CitationToInsert | null>(
    null
  );
  const [noteInsertRequest, setNoteInsertRequest] = useState<NoteInsertRequest | null>(
    null
  );
  const [magicPencilActive, setMagicPencilActive] = useState(false);
  const [pendingLinkSource, setPendingLinkSource] = useState<LinkEndpoint | null>(null);
  const [linkColor, setLinkColor] = useState(DEFAULT_LINK_COLOR);
  const [linkWidth, setLinkWidth] = useState<number>(DEFAULT_LINK_WIDTH);
  const [linkRelation, setLinkRelation] = useState<string>(DEFAULT_LINK_RELATION);
  const [selectedSpaceLinkId, setSelectedSpaceLinkId] = useState<string | null>(null);
  const [repairLinkId, setRepairLinkId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<PdfAnnotation[][]>([]);
  const [redoStack, setRedoStack] = useState<PdfAnnotation[][]>([]);
  const saveTimerRef = useRef<number | null>(null);
  const journalTimerRef = useRef<number | null>(null);
  const lastJournalAtRef = useRef(0);
  const latestWorkspaceRef = useRef<WorkspaceData | null>(null);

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
      setFolders([]);
      setActiveWorkspace(null);
      return;
    }
    setFolders(loadUserFolders(user.id));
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
      latestWorkspaceRef.current = ws;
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
      latestWorkspaceRef.current = ws;
      setSyncState('saving');
      // Crash-safe journal (deferred slightly so rapid ink strokes never
      // stall pointerup with synchronous JSON.stringify of the whole workspace).
      if (journalTimerRef.current) {
        window.clearTimeout(journalTimerRef.current);
      }
      journalTimerRef.current = window.setTimeout(() => {
        journalTimerRef.current = null;
        const now = Date.now();
        lastJournalAtRef.current = now;
        writeWorkspaceJournal(ws, now);
      }, 120);
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        commitWorkspaceImmediate(ws);
      }, 420);
    },
    [commitWorkspaceImmediate]
  );

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (journalTimerRef.current) {
      window.clearTimeout(journalTimerRef.current);
      journalTimerRef.current = null;
    }
    const ws = latestWorkspaceRef.current;
    if (ws) {
      commitWorkspaceImmediate(ws);
    }
  }, [commitWorkspaceImmediate]);

  // Flush pending edits the moment the app is backgrounded, hidden, or
  // closed — covers iOS/Android app switcher kills, browser tab close,
  // and desktop window close. pagehide is the reliable unload signal
  // on iOS Safari/WKWebView; visibilitychange covers backgrounding.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushPendingSave();
    };
    const onPageHide = () => flushPendingSave();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      flushPendingSave();
    };
  }, [flushPendingSave]);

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
        links: [],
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

  const persistFolders = useCallback(
    (nextMine: Folder[]) => {
      setFolders(nextMine);
      if (!user) return;
      saveAllFolders([
        ...loadAllFolders().filter((f) => f.ownerId !== user.id),
        ...nextMine,
      ]);
    },
    [user]
  );

  const createFolder = useCallback(
    (name: string, parentId: string | null = null): Folder | null => {
      if (!user) return null;
      const folder: Folder = {
        id: makeId('folder'),
        ownerId: user.id,
        name: name.trim() || 'New Folder',
        parentId,
        createdAt: new Date().toISOString(),
      };
      persistFolders([...folders.filter((f) => f.id !== folder.id), folder]);
      return folder;
    },
    [user, folders, persistFolders]
  );

  const renameFolder = useCallback(
    (folderId: string, name: string) => {
      if (!user) return;
      const next = folders.map((f) =>
        f.id === folderId ? { ...f, name: name.trim() || f.name } : f
      );
      persistFolders(next);
    },
    [user, folders, persistFolders]
  );

  const moveProject = useCallback(
    (projectId: string, folderId: string | null) => {
      const ws = loadWorkspaceData(projectId);
      if (!ws) return;
      if ((ws.project.folderId ?? null) === folderId) return;
      const now = new Date().toISOString();
      const updated: WorkspaceData = {
        ...ws,
        project: { ...ws.project, folderId, updatedAt: now },
      };
      commitWorkspaceImmediate(updated);
      if (activeWorkspace?.project.id === projectId) {
        setActiveWorkspace(updated);
      }
    },
    [activeWorkspace, commitWorkspaceImmediate]
  );

  const deleteFolder = useCallback(
    (folderId: string) => {
      if (!user) return;
      const folder = folders.find((f) => f.id === folderId);
      if (!folder) return;
      const parentId = folder.parentId ?? null;
      // Children and projects move up to the parent — never deleted.
      const next = folders
        .filter((f) => f.id !== folderId)
        .map((f) => (f.parentId === folderId ? { ...f, parentId } : f));
      persistFolders(next);
      for (const proj of projects) {
        if ((proj.folderId ?? null) === folderId) {
          moveProject(proj.id, parentId);
        }
      }
    },
    [user, folders, projects, persistFolders, moveProject]
  );

  const moveFolder = useCallback(
    (folderId: string, newParentId: string | null): boolean => {
      if (!user) return false;
      // Cycle protection: walk ancestors of the new parent.
      let cursor: string | null = newParentId;
      const byId = new Map(folders.map((f) => [f.id, f]));
      while (cursor) {
        if (cursor === folderId) return false;
        cursor = byId.get(cursor)?.parentId ?? null;
      }
      const next = folders.map((f) =>
        f.id === folderId ? { ...f, parentId: newParentId } : f
      );
      persistFolders(next);
      return true;
    },
    [user, folders, persistFolders]
  );


  const commitThoughtTrainUpdate = useCallback(
    (updated: WorkspaceData) => {
      latestWorkspaceRef.current = updated;
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [scheduleWorkspaceSave]
  );

  const joinThoughtTrain = useCallback(
    (cardIdA: string, cardIdB: string) => {
      if (!activeWorkspace || cardIdA === cardIdB) return;
      const ws = latestWorkspaceRef.current ?? activeWorkspace;
      const chainOf = (id: string) =>
        ws.excerpts.find((c) => c.id === id)?.chainId ??
        ws.ideas.find((c) => c.id === id)?.chainId ??
        null;
      const ca = chainOf(cardIdA);
      const cb = chainOf(cardIdB);
      let trains: ThoughtTrain[] = [...(ws.thoughtTrains ?? [])];
      let targetId: string;
      if (ca && cb && ca !== cb) {
        // Merge B's train into A's.
        targetId = ca;
        trains = trains.filter((tr) => tr.id !== cb);
      } else if (ca || cb) {
        targetId = (ca ?? cb) as string;
        if (!trains.some((tr) => tr.id === targetId)) {
          trains.push({ id: targetId, color: 'blue', createdAt: new Date().toISOString() });
        }
      } else {
        const colors: HighlightColor[] = ['blue', 'green', 'pink', 'yellow'];
        targetId = makeId('train');
        trains.push({
          id: targetId,
          color: colors[trains.length % colors.length],
          createdAt: new Date().toISOString(),
        });
      }
      const assign = (cardId: string) => cardId;
      const updated: WorkspaceData = {
        ...ws,
        thoughtTrains: trains,
        excerpts: ws.excerpts.map((c) =>
          c.id === cardIdA || c.id === cardIdB || (cb && ca && c.chainId === cb)
            ? { ...c, chainId: targetId }
            : c
        ),
        ideas: ws.ideas.map((c) =>
          c.id === cardIdA || c.id === cardIdB || (cb && ca && c.chainId === cb)
            ? { ...c, chainId: targetId }
            : c
        ),
      };
      void assign;
      commitThoughtTrainUpdate(updated);
    },
    [activeWorkspace, commitThoughtTrainUpdate]
  );

  const detachFromThoughtTrain = useCallback(
    (cardId: string) => {
      if (!activeWorkspace) return;
      const ws = latestWorkspaceRef.current ?? activeWorkspace;
      const chainId =
        ws.excerpts.find((c) => c.id === cardId)?.chainId ??
        ws.ideas.find((c) => c.id === cardId)?.chainId ??
        null;
      if (!chainId) return;
      let excerpts = ws.excerpts.map((c) => (c.id === cardId ? { ...c, chainId: null } : c));
      let ideas = ws.ideas.map((c) => (c.id === cardId ? { ...c, chainId: null } : c));
      let trains = [...(ws.thoughtTrains ?? [])];
      const remaining =
        excerpts.filter((c) => c.chainId === chainId).length +
        ideas.filter((c) => c.chainId === chainId).length;
      if (remaining < 2) {
        excerpts = excerpts.map((c) => (c.chainId === chainId ? { ...c, chainId: null } : c));
        ideas = ideas.map((c) => (c.chainId === chainId ? { ...c, chainId: null } : c));
        trains = trains.filter((tr) => tr.id !== chainId);
      }
      commitThoughtTrainUpdate({ ...ws, excerpts, ideas, thoughtTrains: trains });
    },
    [activeWorkspace, commitThoughtTrainUpdate]
  );

  const setThoughtTrainColor = useCallback(
    (trainId: string, color: HighlightColor) => {
      if (!activeWorkspace) return;
      const base = latestWorkspaceRef.current ?? activeWorkspace;
      const trains = (base.thoughtTrains ?? []).map((tr) =>
        tr.id === trainId ? { ...tr, color } : tr
      );
      commitThoughtTrainUpdate({ ...base, thoughtTrains: trains });
    },
    [activeWorkspace, commitThoughtTrainUpdate]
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

      const annMap = new Map<string, string>();
      const excerptMap = new Map<string, string>();
      const ideaMap = new Map<string, string>();
      const noteMap = new Map<string, string>();
      const cloned: WorkspaceData = {
        project: newProj,
        documents: newDocs,
        annotations: ws.annotations.map((ann) => {
          const id = makeId('ann');
          annMap.set(ann.id, id);
          return {
            ...ann,
            id,
            documentId: docMap.get(ann.documentId) ?? ann.documentId,
          };
        }),
        excerpts: ws.excerpts.map((ex) => {
          const id = makeId('ex');
          excerptMap.set(ex.id, id);
          return {
            ...ex,
            id,
            projectId: newProjId,
            documentId: docMap.get(ex.documentId) ?? ex.documentId,
            annotationId: ex.annotationId
              ? annMap.get(ex.annotationId) ?? ex.annotationId
              : undefined,
          };
        }),
        ideas: ws.ideas.map((idea) => {
          const id = makeId('idea');
          ideaMap.set(idea.id, id);
          return {
            ...idea,
            id,
            projectId: newProjId,
          };
        }),
        connections: [],
        links: remapSpaceLinks(
          ws.links,
          {
            documents: docMap,
            annotations: annMap,
            excerpts: excerptMap,
            ideas: ideaMap,
            notes: noteMap,
          },
          newProjId
        ),
        notes: ws.notes.map((n) => {
          const id = makeId('note');
          noteMap.set(n.id, id);
          return {
            ...n,
            id,
            projectId: newProjId,
          };
        }),
        comments: [],
      };
      // Note ids were minted above; remap link note endpoints through them.
      cloned.links = remapSpaceLinks(cloned.links, { notes: noteMap }, newProjId);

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
      setPendingLinkSource(null);
      setRepairLinkId(null);
      setSelectedSpaceLinkId(null);
      setUndoStack([]);
      setRedoStack([]);
      setJumpTarget(null);
      setMobileTab('document');
    },
    [commitWorkspaceImmediate]
  );

  const closeProject = useCallback(() => {
    flushPendingSave();
    setPendingLinkSource(null);
    setRepairLinkId(null);
    setSelectedSpaceLinkId(null);
    setMagicPencilActive(false);
    setActiveWorkspace(null);
    setActiveDocumentId(null);
    setActiveNoteId(null);
    setJumpTarget(null);
  }, [flushPendingSave]);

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

    const payload: Record<string, unknown> = {
      format: 'agrasandhani-project-package-v2',
      exportedAt: new Date().toISOString(),
      workspace: ws,
      pdfFiles,
      layout,
    };
    if (settings.embedProvenance && user) {
      const { embedProvenanceInPackage } = await import('../lib/provenance');
      const embedded = embedProvenanceInPackage(payload, {
        user,
        mode: settings.provenanceIdMode ?? 'hash',
        appName: settings.displayName,
      });
      return JSON.stringify(embedded, null, 2);
    }
    return JSON.stringify(payload, null, 2);
  }, [settings.embedProvenance, settings.provenanceIdMode, settings.displayName, user]);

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
      try {
        const { verifyPackageJson } = await import('../lib/provenance');
        setImportedProvenance(verifyPackageJson(rawJson));
      } catch {
        setImportedProvenance(null);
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
      const noteMap = new Map<string, string>();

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
        const newId = makeId('note');
        noteMap.set(note.id, newId);
        return {
          ...note,
          id: newId,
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
        links: remapSpaceLinks(
          incoming.links,
          {
            documents: docMap,
            annotations: annMap,
            excerpts: excerptMap,
            ideas: ideaMap,
            notes: noteMap,
          },
          newProjId
        ),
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
        canvasX: input.canvasX ?? CANVAS_CENTER - 300 + (count % 3) * 310,
        canvasY: input.canvasY ?? CANVAS_CENTER - 220 + Math.floor(count / 3) * 210,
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
    const marginX = CANVAS_CENTER - 310;
    const margin = CANVAS_CENTER - 220;

    const allCards = [
      ...activeWorkspace.excerpts.map((ex) => ({
        kind: 'excerpt' as const,
        id: ex.id,
        createdAt: ex.createdAt,
        height: ex.canvasHeight ?? (ex.imageDataUrl ? 230 : 185),
      })),
      ...activeWorkspace.ideas.map((idea) => ({
        kind: 'idea' as const,
        id: idea.id,
        createdAt: idea.createdAt,
        height: idea.canvasHeight ?? 150,
      })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const excerptPos = new Map<string, { x: number; y: number }>();
    const ideaPos = new Map<string, { x: number; y: number }>();

    let rowY = margin;
    for (let i = 0; i < allCards.length; i += cols) {
      const row = allCards.slice(i, i + cols);
      let maxRowH = 0;
      row.forEach((card, colIdx) => {
        const x = marginX + colIdx * (colWidth + colGap);
        const pos = { x, y: rowY };
        if (card.kind === 'excerpt') excerptPos.set(card.id, pos);
        else ideaPos.set(card.id, pos);
        if (card.height > maxRowH) maxRowH = card.height;
      });
      rowY += maxRowH + rowGap;
    }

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
        canvasX: CANVAS_CENTER - 300 + (count % 2) * 290,
        canvasY: CANVAS_CENTER - 220 + Math.floor(count / 2) * 190,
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

  const tagCards = useCallback(
    (excerptIds: string[], ideaIds: string[], tag: string) => {
      if (!activeWorkspace) return;
      const clean = tag.trim();
      if (!clean) return;
      const exSet = new Set(excerptIds);
      const ideaSet = new Set(ideaIds);
      const withTag = (tags?: string[]): string[] =>
        Array.from(new Set([...(tags ?? []), clean]));
      const updated: WorkspaceData = {
        ...activeWorkspace,
        excerpts: activeWorkspace.excerpts.map((ex) =>
          exSet.has(ex.id) ? { ...ex, tags: withTag(ex.tags) } : ex
        ),
        ideas: activeWorkspace.ideas.map((idea) =>
          ideaSet.has(idea.id) ? { ...idea, tags: withTag(idea.tags) } : idea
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

  const requestNoteInsert = useCallback(
    (request: { html: string; noteId?: string }) => {
      setNoteInsertRequest({ ...request, id: makeId('insert') });
      setDesktopRightTab('notes');
      setMobileTab('notes');
    },
    []
  );

  const clearNoteInsertRequest = useCallback(() => {
    setNoteInsertRequest(null);
  }, []);

  const escapeLinkHtml = (value: string): string =>
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const getLatestWorkspace = useCallback((): WorkspaceData | null => {
    return latestWorkspaceRef.current ?? activeWorkspace;
  }, [activeWorkspace]);

  const commitLinkWorkspace = useCallback(
    (updated: WorkspaceData) => {
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [scheduleWorkspaceSave]
  );

  const addSpaceLink = useCallback(
    (
      source: LinkEndpoint,
      target: LinkEndpoint,
      options?: CreateSpaceLinkOptions
    ): SpaceLink | null => {
      const base = getLatestWorkspace();
      if (!base) return null;
      const relation = options?.relation ?? linkRelation;
      const existing = findSpaceLink(base.links ?? [], source, target, relation);
      if (existing) {
        setSelectedSpaceLinkId(existing.id);
        return existing;
      }
      const created = createSpaceLink(source, target, {
        ...options,
        id: options?.id ?? makeId('slink'),
        projectId: base.project.id,
        relation,
        color: options?.color ?? linkColor,
        width: options?.width ?? linkWidth,
      });
      if (!created) return null;
      const now = new Date().toISOString();
      const candidate: WorkspaceData = {
        ...base,
        links: [...(base.links ?? []), created],
        project: { ...base.project, updatedAt: now },
      };
      candidate.links = refreshSpaceLinkStatuses(candidate.links, candidate, now);
      commitLinkWorkspace(candidate);
      setSelectedSpaceLinkId(created.id);
      return created;
    },
    [commitLinkWorkspace, getLatestWorkspace, linkColor, linkRelation]
  );

  const beginLinkFrom = useCallback((endpoint: LinkEndpoint) => {
    setPendingLinkSource(endpoint);
    setRepairLinkId(null);
    setMagicPencilActive(true);
  }, []);

  const cancelPendingLink = useCallback(() => {
    setPendingLinkSource(null);
    setRepairLinkId(null);
  }, []);

  const completeLinkTo = useCallback(
    (endpoint: LinkEndpoint): SpaceLink | null => {
      const base = getLatestWorkspace();
      if (!base || !pendingLinkSource) return null;
      if (endpointsEqual(pendingLinkSource, endpoint)) return null;

      if (repairLinkId) {
        const idx = (base.links ?? []).findIndex((l) => l.id === repairLinkId);
        if (idx === -1) {
          setRepairLinkId(null);
          setPendingLinkSource(null);
          return null;
        }
        const current = base.links![idx];
        const replacesSource = endpointsEqual(pendingLinkSource, current.source);
        const updatedLink: SpaceLink = {
          ...current,
          source: replacesSource ? endpoint : current.source,
          target: replacesSource ? current.target : endpoint,
          updatedAt: new Date().toISOString(),
        };
        const candidate: WorkspaceData = {
          ...base,
          links: (base.links ?? []).map((l, i) => (i === idx ? updatedLink : l)),
        };
        candidate.links = refreshSpaceLinkStatuses(
          candidate.links,
          candidate,
          updatedLink.updatedAt
        );
        commitLinkWorkspace(candidate);
        setSelectedSpaceLinkId(updatedLink.id);
        setRepairLinkId(null);
        setPendingLinkSource(null);
        return updatedLink;
      }

      const created = addSpaceLink(pendingLinkSource, endpoint);
      setPendingLinkSource(null);
      return created;
    },
    [addSpaceLink, commitLinkWorkspace, getLatestWorkspace, pendingLinkSource, repairLinkId]
  );

  const handleEndpointTap = useCallback(
    (endpoint: LinkEndpoint): SpaceLink | null => {
      if (pendingLinkSource) {
        return completeLinkTo(endpoint);
      }
      beginLinkFrom(endpoint);
      return null;
    },
    [beginLinkFrom, completeLinkTo, pendingLinkSource]
  );

  const updateSpaceLink = useCallback(
    (linkId: string, patch: Partial<SpaceLink>) => {
      const base = getLatestWorkspace();
      if (!base) return;
      const now = new Date().toISOString();
      const candidate: WorkspaceData = {
        ...base,
        links: (base.links ?? []).map((l) =>
          l.id === linkId ? { ...l, ...patch, updatedAt: now } : l
        ),
        project: { ...base.project, updatedAt: now },
      };
      candidate.links = refreshSpaceLinkStatuses(candidate.links, candidate, now);
      commitLinkWorkspace(candidate);
    },
    [commitLinkWorkspace, getLatestWorkspace]
  );

  const deleteSpaceLink = useCallback(
    (linkId: string) => {
      const base = getLatestWorkspace();
      if (!base) return;
      const candidate: WorkspaceData = {
        ...base,
        links: (base.links ?? []).filter((l) => l.id !== linkId),
        project: { ...base.project, updatedAt: new Date().toISOString() },
      };
      commitLinkWorkspace(candidate);
      setSelectedSpaceLinkId((prev) => (prev === linkId ? null : prev));
    },
    [commitLinkWorkspace, getLatestWorkspace]
  );

  const beginRelink = useCallback(
    (link: SpaceLink) => {
      const base = getLatestWorkspace();
      const sourceOk = base ? endpointExists(base, link.source) : false;
      const targetOk = base ? endpointExists(base, link.target) : false;
      const validEndpoint =
        sourceOk && !targetOk
          ? link.source
          : targetOk && !sourceOk
            ? link.target
            : link.source;
      setPendingLinkSource(validEndpoint);
      setRepairLinkId(link.id);
      setSelectedSpaceLinkId(link.id);
      setLinkColor(link.color || DEFAULT_LINK_COLOR);
      setLinkRelation(link.relation || DEFAULT_LINK_RELATION);
      setMagicPencilActive(true);
    },
    [getLatestWorkspace]
  );

  const openEndpoint = useCallback(
    (endpoint: LinkEndpoint) => {
      const base = getLatestWorkspace();
      switch (endpoint.kind) {
        case 'pdf-annotation': {
          const annId = endpoint.annotationId ?? endpoint.id;
          const ann = base?.annotations.find((a) => a.id === annId);
          const docId = endpoint.documentId ?? ann?.documentId;
          const page = endpoint.pageNumber ?? ann?.pageNumber ?? 1;
          if (docId) jumpToLocation(docId, page, annId);
          return;
        }
        case 'pdf-page':
        case 'pdf-area': {
          if (endpoint.documentId) {
            jumpToLocation(endpoint.documentId, endpoint.pageNumber ?? 1);
          }
          return;
        }
        case 'excerpt-card':
        case 'idea-card': {
          setDesktopRightTab('workspace');
          setMobileTab('workspace');
          const dispatchFocus = () =>
            window.dispatchEvent(
              new CustomEvent('agrasandhani:focus-card', {
                detail: { cardId: endpoint.cardId ?? endpoint.id },
              })
            );
          dispatchFocus();
          window.setTimeout(dispatchFocus, 80);
          window.setTimeout(dispatchFocus, 220);
          return;
        }
        case 'note':
        case 'note-block': {
          const noteId =
            endpoint.noteId ?? endpoint.id.split(':')[0] ?? null;
          if (noteId) setActiveNoteId(noteId);
          setDesktopRightTab('notes');
          setMobileTab('notes');
          const dispatchBlock = () =>
            window.dispatchEvent(
              new CustomEvent('agrasandhani:open-note-block', {
                detail: { noteId, blockId: endpoint.blockId },
              })
            );
          dispatchBlock();
          window.setTimeout(dispatchBlock, 80);
          window.setTimeout(dispatchBlock, 220);
          return;
        }
        case 'court-case':
        case 'act-section': {
          if (endpoint.url) {
            window.open(endpoint.url, '_blank', 'noopener,noreferrer');
          }
          return;
        }
        default:
          return;
      }
    },
    [getLatestWorkspace, jumpToLocation]
  );

  const openSpaceLink = useCallback(
    (linkId: string, fromEndpoint?: LinkEndpoint) => {
      const base = getLatestWorkspace();
      const link = (base?.links ?? []).find((l) => l.id === linkId);
      if (!link) return;
      setSelectedSpaceLinkId(link.id);
      if (fromEndpoint && endpointsEqual(fromEndpoint, link.source)) {
        openEndpoint(link.target);
      } else if (fromEndpoint && endpointsEqual(fromEndpoint, link.target)) {
        openEndpoint(link.source);
      } else {
        openEndpoint(link.target);
      }
    },
    [getLatestWorkspace, openEndpoint]
  );

  const createNoteFromEndpointInternal = useCallback(
    (endpoint: LinkEndpoint): { note: NoteItem; link: SpaceLink | null } | null => {
      const base = getLatestWorkspace();
      if (!base) return null;
      if (endpoint.kind === 'note' || endpoint.kind === 'note-block') {
        const noteId = endpoint.noteId ?? endpoint.id.split(':')[0];
        const existing = base.notes.find((n) => n.id === noteId) ?? null;
        if (existing) {
          openEndpoint(endpoint);
          return { note: existing, link: null };
        }
        return null;
      }
      const now = new Date().toISOString();
      const noteId = makeId('note');
      const linkId = makeId('slink');
      const title = (endpointLabel(endpoint) || 'Linked note').slice(0, 80);
      const note: NoteItem = {
        id: noteId,
        projectId: base.project.id,
        folder: 'General',
        title,
        richTextContent:
          `<h1>${escapeLinkHtml(title)}</h1>` +
          (endpoint.snapshotText
            ? `<blockquote>${escapeLinkHtml(endpoint.snapshotText)}</blockquote>`
            : '') +
          `<p><button type="button" class="space-link-pill excerpt-link-pill" contenteditable="false" data-space-link-id="${linkId}" data-endpoint-kind="${escapeLinkHtml(endpoint.kind)}" data-endpoint-id="${escapeLinkHtml(endpoint.id)}">★ ${escapeLinkHtml(title)}</button> </p><p><br></p>`,
        createdAt: now,
        updatedAt: now,
      };
      const link = createSpaceLink(endpoint, noteEndpoint(note), {
        id: linkId,
        projectId: base.project.id,
        relation: linkRelation,
        color: linkColor,
        width: linkWidth,
        now,
      });
      const candidate: WorkspaceData = {
        ...base,
        notes: [...base.notes, note],
        links: link
          ? refreshSpaceLinkStatuses([...(base.links ?? []), link], base, now)
          : base.links ?? [],
        project: { ...base.project, updatedAt: now },
      };
      candidate.links = refreshSpaceLinkStatuses(candidate.links, candidate, now);
      commitLinkWorkspace(candidate);
      setActiveNoteId(noteId);
      setDesktopRightTab('notes');
      setMobileTab('notes');
      setSelectedSpaceLinkId(link?.id ?? null);
      return { note, link };
    },
    [
      commitLinkWorkspace,
      getLatestWorkspace,
      linkColor,
      linkRelation,
      openEndpoint,
    ]
  );

  const createNoteFromEndpoint = useCallback(
    (endpoint: LinkEndpoint): NoteItem | null => {
      return createNoteFromEndpointInternal(endpoint)?.note ?? null;
    },
    [createNoteFromEndpointInternal]
  );

  const sendEndpointToNote = useCallback(
    (endpoint: LinkEndpoint, noteId?: string): SpaceLink | null => {
      const base = getLatestWorkspace();
      if (!base) return null;
      if (endpoint.kind === 'note' || endpoint.kind === 'note-block') {
        openEndpoint(endpoint);
        return null;
      }
      const targetNote =
        base.notes.find((n) => n.id === noteId) ??
        base.notes.find((n) => n.id === activeNoteId) ??
        base.notes[0] ??
        null;
      if (!targetNote) {
        return createNoteFromEndpointInternal(endpoint)?.link ?? null;
      }
      const link = addSpaceLink(endpoint, noteEndpoint(targetNote));
      if (!link) return null;
      setActiveNoteId(targetNote.id);
      const pill =
        `<button type="button" class="space-link-pill excerpt-link-pill" contenteditable="false" data-space-link-id="${link.id}" data-endpoint-kind="${escapeLinkHtml(endpoint.kind)}" data-endpoint-id="${escapeLinkHtml(endpoint.id)}">★ ${escapeLinkHtml(endpointLabel(endpoint))}</button><span> </span>`;
      requestNoteInsert({ html: pill, noteId: targetNote.id });
      return link;
    },
    [
      activeNoteId,
      addSpaceLink,
      createNoteFromEndpointInternal,
      getLatestWorkspace,
      openEndpoint,
      requestNoteInsert,
    ]
  );

  const sendEndpointToWorkspace = useCallback(
    (endpoint: LinkEndpoint): SpaceLink | null => {
      const base = getLatestWorkspace();
      if (!base) return null;
      if (endpoint.kind === 'excerpt-card' || endpoint.kind === 'idea-card') {
        openEndpoint(endpoint);
        return null;
      }

      const now = new Date().toISOString();
      const count = base.excerpts.length + base.ideas.length;
      const canvasX = CANVAS_CENTER - 300 + (count % 2) * 290;
      const canvasY = CANVAS_CENTER - 220 + Math.floor(count / 2) * 190;

      let updated: WorkspaceData | null = null;
      let cardId: string | null = null;
      let cardEndpoint: LinkEndpoint | null = null;

      if (endpoint.kind === 'pdf-annotation') {
        const annId = endpoint.annotationId ?? endpoint.id;
        const ann = base.annotations.find((a) => a.id === annId);
        if (!ann) return null;
        const existing = base.excerpts.find((ex) => ex.annotationId === ann.id);
        if (existing) {
          const link = addSpaceLink(endpoint, {
            kind: 'excerpt-card',
            id: existing.id,
            cardId: existing.id,
            documentId: existing.documentId,
            pageNumber: existing.pageNumber,
            annotationId: existing.annotationId,
            label: `${existing.documentTitle} · p. ${existing.pageNumber}`,
            snapshotText: existing.text,
            snapshotRects: existing.sourcePosition.rects,
          });
          openEndpoint(link?.target ?? endpoint);
          return link;
        }
        const excerpt: ExcerptCard = {
          id: makeId('ex'),
          projectId: base.project.id,
          documentId: ann.documentId,
          documentTitle:
            base.documents.find((d) => d.id === ann.documentId)?.title ??
            endpointLabel(endpoint),
          pageNumber: ann.pageNumber,
          text: ann.selectedText || ann.comment || endpointLabel(endpoint),
          surroundingContext: ann.surroundingContext,
          color: ann.color,
          comment: ann.comment,
          annotationId: ann.id,
          sourcePosition: { rects: ann.position.rects },
          canvasX,
          canvasY,
          canvasWidth: 280,
          createdAt: now,
        };
        cardId = excerpt.id;
        cardEndpoint = pdfAnnotationEndpoint(ann).kind === 'pdf-annotation'
          ? {
              kind: 'excerpt-card',
              id: excerpt.id,
              cardId: excerpt.id,
              documentId: excerpt.documentId,
              pageNumber: excerpt.pageNumber,
              annotationId: excerpt.annotationId,
              label: `${excerpt.documentTitle} · p. ${excerpt.pageNumber}`,
              snapshotText: excerpt.text,
              snapshotRects: excerpt.sourcePosition.rects,
            }
          : null;
        updated = { ...base, excerpts: [...base.excerpts, excerpt] };
      } else if (endpoint.kind === 'pdf-page' || endpoint.kind === 'pdf-area') {
        const docId = endpoint.documentId ?? base.documents[0]?.id;
        if (!docId) return null;
        const doc = base.documents.find((d) => d.id === docId);
        const excerpt: ExcerptCard = {
          id: makeId('ex'),
          projectId: base.project.id,
          documentId: docId,
          documentTitle: doc?.title ?? endpointLabel(endpoint),
          pageNumber: endpoint.pageNumber ?? 1,
          text: endpoint.snapshotText || endpointLabel(endpoint),
          color: 'yellow',
          comment: '',
          sourcePosition: { rects: endpoint.snapshotRects ?? [] },
          canvasX,
          canvasY,
          canvasWidth: 280,
          createdAt: now,
        };
        cardId = excerpt.id;
        cardEndpoint = {
          kind: 'excerpt-card',
          id: excerpt.id,
          cardId: excerpt.id,
          documentId: excerpt.documentId,
          pageNumber: excerpt.pageNumber,
          label: `${excerpt.documentTitle} · p. ${excerpt.pageNumber}`,
          snapshotText: excerpt.text,
          snapshotRects: excerpt.sourcePosition.rects,
        };
        updated = { ...base, excerpts: [...base.excerpts, excerpt] };
      } else {
        const snapshot =
          endpoint.snapshotText ||
          endpoint.snapshotRects?.length
            ? endpoint.snapshotText || endpointLabel(endpoint)
            : endpoint.kind === 'note'
              ? escapeLinkHtml(
                  (base.notes.find((n) => n.id === endpoint.id)?.richTextContent ?? '')
                    .replace(/<[^>]+>/g, ' ')
                )
              : endpoint.url || endpointLabel(endpoint);
        const idea: IdeaCard = {
          id: makeId('idea'),
          projectId: base.project.id,
          title: endpointLabel(endpoint),
          text: snapshot,
          color: 'yellow',
          canvasX,
          canvasY,
          canvasWidth: 260,
          createdAt: now,
          updatedAt: now,
        };
        cardId = idea.id;
        cardEndpoint = {
          kind: 'idea-card',
          id: idea.id,
          cardId: idea.id,
          label: idea.title,
          snapshotText: idea.text,
        };
        updated = { ...base, ideas: [...base.ideas, idea] };
      }

      if (!updated || !cardId || !cardEndpoint) return null;
      const link = createSpaceLink(endpoint, cardEndpoint, {
        id: makeId('slink'),
        projectId: base.project.id,
        relation: linkRelation,
        color: linkColor,
        width: linkWidth,
        now,
      });
      if (!link) return null;
      const candidate: WorkspaceData = {
        ...updated,
        links: [...(updated.links ?? []), link],
        project: { ...updated.project, updatedAt: now },
      };
      candidate.links = refreshSpaceLinkStatuses(candidate.links, candidate, now);
      commitLinkWorkspace(candidate);
      setSelectedSpaceLinkId(link.id);
      setDesktopRightTab('workspace');
      setMobileTab('workspace');
      const dispatchFocus = () =>
        window.dispatchEvent(
          new CustomEvent('agrasandhani:focus-card', { detail: { cardId } })
        );
      dispatchFocus();
      window.setTimeout(dispatchFocus, 80);
      window.setTimeout(dispatchFocus, 220);
      return link;
    },
    [
      addSpaceLink,
      commitLinkWorkspace,
      getLatestWorkspace,
      linkColor,
      linkRelation,
      openEndpoint,
    ]
  );

  // Keep link health current as items are created/deleted anywhere.
  useEffect(() => {
    if (!activeWorkspace) return;
    const current = activeWorkspace.links ?? [];
    const refreshed = refreshSpaceLinkStatuses(
      current,
      activeWorkspace,
      new Date().toISOString()
    );
    const changed = refreshed.some((link, idx) => link.status !== current[idx]?.status);
    if (!changed) return;
    const updated: WorkspaceData = { ...activeWorkspace, links: refreshed };
    setActiveWorkspace(updated);
    scheduleWorkspaceSave(updated);
  }, [activeWorkspace, scheduleWorkspaceSave]);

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

  // Undo restores the exact stroke set from before the last add/erase,
  // so undoing after an erase brings the erased stroke back instead of
  // deleting the newest remaining one.
  const workspaceInkHistoryRef = useRef<WorkspaceInkStroke[][]>([]);
  const pushWorkspaceInkHistory = useCallback((strokes: WorkspaceInkStroke[]) => {
    workspaceInkHistoryRef.current.push(strokes);
    if (workspaceInkHistoryRef.current.length > 30) {
      workspaceInkHistoryRef.current.shift();
    }
  }, []);

  const addWorkspaceInkStroke = useCallback(
    (stroke: WorkspaceInkStroke) => {
      if (!activeWorkspace) return;
      pushWorkspaceInkHistory(activeWorkspace.workspaceInk ?? []);
      const updated: WorkspaceData = {
        ...activeWorkspace,
        workspaceInk: [...(activeWorkspace.workspaceInk ?? []), stroke],
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave, pushWorkspaceInkHistory]
  );

  const undoWorkspaceInk = useCallback(() => {
    if (!activeWorkspace) return;
    const previous = workspaceInkHistoryRef.current.pop();
    const current = activeWorkspace.workspaceInk ?? [];
    const restored =
      previous ??
      (current.length > 0 ? current.slice(0, -1) : null);
    if (!restored || restored === current) return;
    const updated: WorkspaceData = {
      ...activeWorkspace,
      workspaceInk: restored,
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
      pushWorkspaceInkHistory(existing);
      const updated: WorkspaceData = {
        ...activeWorkspace,
        workspaceInk: remaining,
      };
      setActiveWorkspace(updated);
      scheduleWorkspaceSave(updated);
    },
    [activeWorkspace, scheduleWorkspaceSave, pushWorkspaceInkHistory]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        projects,
        folders,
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
        importedProvenance,
        clearCitationToInsert,
        requestInsertCitationInNote,
        noteInsertRequest,
        requestNoteInsert,
        clearNoteInsertRequest,
        magicPencilActive,
        setMagicPencilActive,
        pendingLinkSource,
        linkColor,
        setLinkColor,
        linkWidth,
        setLinkWidth,
        linkRelation,
        setLinkRelation,
        selectedSpaceLinkId,
        setSelectedSpaceLinkId,
        beginLinkFrom,
        cancelPendingLink,
        completeLinkTo,
        handleEndpointTap,
        addSpaceLink,
        updateSpaceLink,
        deleteSpaceLink,
        beginRelink,
        openEndpoint,
        openSpaceLink,
        createNoteFromEndpoint,
        sendEndpointToNote,
        sendEndpointToWorkspace,
        canUndoAnnotation: undoStack.length > 0,
        canRedoAnnotation: redoStack.length > 0,
        undoAnnotation,
        redoAnnotation,
        refreshProjects,
        createProject,
        renameProject,
        createFolder,
        renameFolder,
        deleteFolder,
        moveFolder,
        moveProject,
        joinThoughtTrain,
        detachFromThoughtTrain,
        setThoughtTrainColor,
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
        tagCards,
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
