export type ThemeMode = 'light' | 'paper' | 'sepia' | 'slate' | 'dark';
export type HighlightColor = 'yellow' | 'blue' | 'green' | 'pink';

export type AnnotationType =
  | 'highlight'
  | 'underline'
  | 'comment'
  | 'ink'
  | 'shape'
  | 'text-note';

export type ShapeKind = 'rect' | 'ellipse' | 'line' | 'arrow' | 'triangle';

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
  p?: number;
  tiltX?: number;
  tiltY?: number;
}

export type InkStyle = 'pen' | 'highlighter' | 'calligraphy';

export interface InkStroke {
  points: Point2D[];
  color?: string;
  width?: number;
  style?: InkStyle;
}

export interface ShapeGeometry {
  kind: ShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type UiTextSize = 's' | 'm' | 'l' | 'xl';
export type ProvenanceIdMode = 'name' | 'hash' | 'anon';
export type UiHandedness = 'right' | 'left';

export interface UserSettings {
  theme: ThemeMode;
  defaultHighlightColor: HighlightColor;
  onboardingCompleted: boolean;
  /** In-app display name (native home-screen name changes only on rebuild). */
  displayName?: string;
  uiTextSize?: UiTextSize;
  documentFont?: string;
  defaultRightTab?: 'workspace' | 'notes';
  defaultSplitPercent?: number;
  defaultCanvasZoom?: number;
  /** Embed invisible provenance code into exports (default on). */
  embedProvenance?: boolean;
  provenanceIdMode?: ProvenanceIdMode;
  handedness?: UiHandedness;
  reduceMotion?: boolean;
  pencilOnlyDefault?: boolean;
  /** FingerDraw: touch input draws like a stylus (overrides pencil-only). */
  fingerDraw?: boolean;
  courtApiBaseUrl?: string;
  courtApiKey?: string;
  /** Tool ids hidden from rails (see lib/toolVisibility TOOL_CATALOG). */
  hiddenTools?: string[];
  /** Custom rail tool order (tool ids, first = topmost). */
  toolOrder?: string[];
}

export interface User {
  id: string;
  name: string;
  email: string;
  settings: UserSettings;
  createdAt: string;
  isDemo?: boolean;
}

export interface StoredUserRecord extends User {
  passwordHash: string;
}

export type CollaboratorRole = 'viewer' | 'editor';

export interface Collaborator {
  email: string;
  role: CollaboratorRole;
  addedAt: string;
}

export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  parentId: string | null;
  createdAt: string;
}

export interface Project {
  id: string;
  ownerId: string;
  folderId?: string | null;
  title: string;
  description: string;
  icon: string;
  isSample?: boolean;
  isArchived: boolean;
  collaborators: Collaborator[];
  documentCount: number;
  isReadOnlyShareEnabled?: boolean;
  shareToken?: string;
  lastOpenedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDocument {
  id: string;
  projectId: string;
  title: string;
  tags: string[];
  fileLocation: string;
  fileType: 'pdf' | 'web-snapshot';
  pageCount: number;
  fileSizeBytes: number;
  importStatus: 'ready' | 'error';
  isScanned: boolean;
  isSample?: boolean;
  addedAt: string;
}

export interface AnnotationPosition {
  rects: NormalizedRect[];
  inkStrokes?: InkStroke[];
  shape?: ShapeGeometry;
}

export interface PdfAnnotation {
  id: string;
  documentId: string;
  pageNumber: number;
  selectedText: string;
  surroundingContext?: string;
  annotationType: AnnotationType;
  color: HighlightColor;
  strokeColor?: string;
  strokeWidth?: number;
  comment: string;
  position: AnnotationPosition;
  authorId: string;
  authorName: string;
  createdAt: string;
  updatedAt: string;
}

export interface AudioNote {
  id: string;
  dataUrl: string;
  durationSec: number;
  createdAt: string;
}

export interface ThoughtTrain {
  id: string;
  color: HighlightColor;
  createdAt: string;
}

export interface ExcerptCard {
  chainId?: string | null;
  id: string;
  projectId: string;
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  text: string;
  imageDataUrl?: string;
  surroundingContext?: string;
  color: HighlightColor;
  comment: string;
  tags?: string[];
  annotationId?: string;
  sourcePosition: {
    rects: NormalizedRect[];
  };
  canvasX: number;
  canvasY: number;
  canvasWidth: number;
  canvasHeight?: number;
  audioNotes?: AudioNote[];
  createdAt: string;
}

export interface IdeaCard {
  chainId?: string | null;
  id: string;
  projectId: string;
  title: string;
  text: string;
  color: HighlightColor;
  tags?: string[];
  canvasX: number;
  canvasY: number;
  canvasWidth: number;
  canvasHeight?: number;
  audioNotes?: AudioNote[];
  createdAt: string;
  updatedAt: string;
}

export interface CardConnection {
  id: string;
  projectId: string;
  sourceItemId: string;
  targetItemId: string;
  relationshipLabel: string;
  createdAt: string;
}

export type LinkEndpointKind =
  | 'pdf-annotation'
  | 'pdf-page'
  | 'pdf-area'
  | 'excerpt-card'
  | 'idea-card'
  | 'note'
  | 'note-block'
  | 'court-case'
  | 'act-section';

export interface LinkAnchor {
  x: number;
  y: number;
}

/**
 * One end of a universal connection. `id` is unique within its kind;
 * the optional fields carry everything needed to jump back to it and to
 * render a readable snapshot even if the target later moves.
 */
export interface LinkEndpoint {
  kind: LinkEndpointKind;
  id: string;
  label?: string;
  documentId?: string;
  pageNumber?: number;
  annotationId?: string;
  noteId?: string;
  blockId?: string;
  cardId?: string;
  snapshotText?: string;
  snapshotRects?: NormalizedRect[];
  url?: string;
  anchor?: LinkAnchor;
}

export type SpaceLinkStatus = 'active' | 'broken';

/**
 * A connection that can join anything to anything across PDFspace,
 * Workspace, and Notespace. Survives reloads via the workspace journal
 * and project export/import (endpoint ids are remapped on import).
 */
export interface SpaceLink {
  id: string;
  projectId: string;
  source: LinkEndpoint;
  target: LinkEndpoint;
  relation: string;
  /** User-chosen connection colour (user content, not interface chrome). */
  color: string;
  /** Optional stroke thickness in px (defaults to ~2.6). */
  width?: number;
  /** User-adjusted whip midpoint offset, in the host space's coordinates. */
  bend: LinkAnchor;
  sourceAnchor: LinkAnchor;
  targetAnchor: LinkAnchor;
  createdAt: string;
  updatedAt: string;
  status: SpaceLinkStatus;
}

export interface WorkspaceInkStroke {
  color: string;
  width: number;
  style?: InkStyle;
  points: Point2D[];
}

export interface NoteItem {
  id: string;
  projectId: string;
  folder: string;
  title: string;
  richTextContent: string;
  inkStrokes?: WorkspaceInkStroke[];
  audioNotes?: AudioNote[];
  paperColor?: string;
  documentFont?: string;
  paperRuling?: 'blank' | 'ruled' | 'dotted' | 'grid';
  textureIntensity?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectComment {
  id: string;
  text: string;
  authorName: string;
  createdAt: string;
}

export interface WorkspaceNotification {
  id: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface ExportHistoryItem {
  id: string;
  format: string;
  exportedBy: string;
  createdAt: string;
}

export interface WorkspaceData {
  project: Project;
  documents: ProjectDocument[];
  annotations: PdfAnnotation[];
  excerpts: ExcerptCard[];
  ideas: IdeaCard[];
  connections: CardConnection[];
  /** Universal cross-space links (PDF ↔ Workspace ↔ Notes). */
  links?: SpaceLink[];
  notes: NoteItem[];
  comments: ProjectComment[];
  workspaceInk?: WorkspaceInkStroke[];
  thoughtTrains?: ThoughtTrain[];
  /** True once card positions were migrated into the infinite-canvas centre. */
  canvasInfiniteV1?: boolean;
  notifications?: WorkspaceNotification[];
  exportHistory?: ExportHistoryItem[];
}

export type SyncState = 'synced' | 'offline-demo' | 'saving' | 'error';
export type MobileTab = 'document' | 'workspace' | 'notes';
export type DesktopRightTab = 'workspace' | 'notes';
export type StudioTab = 'create' | 'pages' | 'merge' | 'compare' | 'redact' | 'summary';

export interface JumpTarget {
  documentId: string;
  pageNumber: number;
  annotationId?: string;
  excerptId?: string;
  timestamp: number;
}

export interface CitationToInsert {
  label: string;
  excerptId?: string;
  documentId?: string;
  pageNumber?: number;
  imageDataUrl?: string;
}

export interface GlobalSearchResult {
  projectId: string;
  projectTitle: string;
  kind: 'project' | 'document' | 'excerpt' | 'idea' | 'note';
  title: string;
  snippet: string;
  documentId?: string;
  pageNumber?: number;
  noteId?: string;
}

export interface PageOrderEdit {
  pageIndex: number;
  rotateDeltaDeg: number;
}

export interface RedactionBox {
  pageNumber: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
