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

export interface InkStroke {
  points: Point2D[];
  color?: string;
  width?: number;
}

export interface ShapeGeometry {
  kind: ShapeKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface UserSettings {
  theme: ThemeMode;
  defaultHighlightColor: HighlightColor;
  onboardingCompleted: boolean;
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

export interface Project {
  id: string;
  ownerId: string;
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

export interface ExcerptCard {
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
  id: string;
  projectId: string;
  title: string;
  text: string;
  color: HighlightColor;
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

export interface WorkspaceInkStroke {
  color: string;
  width: number;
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
  notes: NoteItem[];
  comments: ProjectComment[];
  workspaceInk?: WorkspaceInkStroke[];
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
