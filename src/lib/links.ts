import type {
  ExcerptCard,
  IdeaCard,
  LinkAnchor,
  LinkEndpoint,
  NormalizedRect,
  NoteItem,
  PdfAnnotation,
  Point2D,
  ProjectDocument,
  SpaceLink,
  WorkspaceData,
} from '../types/agrasandhani';

export type { LinkEndpoint } from '../types/agrasandhani';

export const LINK_RELATIONS = [
  'supports',
  'contradicts',
  'related to',
  'cites',
  'derived from',
] as const;

export const LINK_COLORS = [
  '#171717',
  '#2563eb',
  '#b91c1c',
  '#15803d',
  '#8a5a2b',
  '#737373',
] as const;

export const DEFAULT_LINK_COLOR = '#171717';
export const DEFAULT_LINK_RELATION = 'related to';
export const DEFAULT_LINK_WIDTH = 2.6;
export const LINK_WIDTH_OPTIONS = [
  { label: 'S', title: 'Small line', value: 1.5 },
  { label: 'M', title: 'Medium line', value: 2.6 },
  { label: 'L', title: 'Large line', value: 4.5 },
  { label: 'XL', title: 'Extra large line', value: 6.5 },
] as const;

export function endpointKey(endpoint: LinkEndpoint): string {
  return `${endpoint.kind}:${endpoint.id}`;
}

export function endpointsEqual(a: LinkEndpoint, b: LinkEndpoint): boolean {
  return endpointKey(a) === endpointKey(b);
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0.5));
}

function normalizeAnchor(anchor?: LinkAnchor): LinkAnchor {
  return {
    x: clamp01(anchor?.x ?? 0.5),
    y: clamp01(anchor?.y ?? 0.5),
  };
}

export interface CreateSpaceLinkOptions {
  id?: string;
  projectId?: string;
  relation?: string;
  color?: string;
  width?: number;
  bend?: LinkAnchor;
  now?: string;
}

let fallbackCounter = 0;

function fallbackId(): string {
  fallbackCounter += 1;
  return `link_${Date.now().toString(36)}_${fallbackCounter}`;
}

export function createSpaceLink(
  source: LinkEndpoint,
  target: LinkEndpoint,
  options: CreateSpaceLinkOptions = {}
): SpaceLink | null {
  if (!source?.id || !target?.id || endpointsEqual(source, target)) return null;
  const now = options.now ?? new Date().toISOString();
  return {
    id: options.id ?? fallbackId(),
    projectId: options.projectId ?? '',
    source: { ...source, anchor: normalizeAnchor(source.anchor) },
    target: { ...target, anchor: normalizeAnchor(target.anchor) },
    relation: (options.relation?.trim() || DEFAULT_LINK_RELATION) as string,
    color: options.color?.trim() || DEFAULT_LINK_COLOR,
    width:
      typeof options.width === 'number' && Number.isFinite(options.width)
        ? Math.min(12, Math.max(1, options.width))
        : DEFAULT_LINK_WIDTH,
    bend: {
      x: Number.isFinite(options.bend?.x) ? Number(options.bend?.x) : 0,
      y: Number.isFinite(options.bend?.y) ? Number(options.bend?.y) : 0,
    },
    sourceAnchor: normalizeAnchor(source.anchor),
    targetAnchor: normalizeAnchor(target.anchor),
    createdAt: now,
    updatedAt: now,
    status: 'active',
  };
}

function pairKey(
  a: LinkEndpoint,
  b: LinkEndpoint,
  relation?: string
): string {
  const keys = [endpointKey(a), endpointKey(b)].sort();
  return `${keys[0]}|${keys[1]}|${(relation ?? '').trim().toLowerCase()}`;
}

export function findSpaceLink(
  links: readonly SpaceLink[],
  a: LinkEndpoint,
  b: LinkEndpoint,
  relation?: string
): SpaceLink | undefined {
  const wanted = pairKey(a, b, relation);
  return links.find((link) => pairKey(link.source, link.target, link.relation) === wanted);
}

export function linksTouchingEndpoint(
  links: readonly SpaceLink[] | undefined,
  endpoint: LinkEndpoint
): SpaceLink[] {
  if (!links?.length) return [];
  const key = endpointKey(endpoint);
  return links.filter(
    (link) => endpointKey(link.source) === key || endpointKey(link.target) === key
  );
}

export function endpointLabel(endpoint: LinkEndpoint): string {
  const label = endpoint.label?.trim();
  if (label) return label;
  if (endpoint.snapshotText?.trim()) return endpoint.snapshotText.trim().slice(0, 60);
  if (endpoint.kind === 'pdf-page' && endpoint.pageNumber) {
    return `Page ${endpoint.pageNumber}`;
  }
  return endpoint.id;
}

export function endpointExists(
  workspace: WorkspaceData | null | undefined,
  endpoint: LinkEndpoint
): boolean {
  if (!workspace || !endpoint?.id) return false;
  switch (endpoint.kind) {
    case 'pdf-annotation': {
      const annId = endpoint.annotationId ?? endpoint.id;
      return (workspace.annotations ?? []).some(
        (ann) =>
          ann.id === annId &&
          (!endpoint.documentId || ann.documentId === endpoint.documentId)
      );
    }
    case 'pdf-page':
    case 'pdf-area': {
      const docId = endpoint.documentId;
      if (!docId) return false;
      const doc = (workspace.documents ?? []).find((d) => d.id === docId);
      if (!doc) return false;
      const page = endpoint.pageNumber ?? 1;
      return page >= 1 && (doc.pageCount <= 0 || page <= doc.pageCount);
    }
    case 'excerpt-card':
      return (workspace.excerpts ?? []).some((ex) => ex.id === endpoint.id);
    case 'idea-card':
      return (workspace.ideas ?? []).some((idea) => idea.id === endpoint.id);
    case 'note':
      return (workspace.notes ?? []).some((n) => n.id === endpoint.id);
    case 'note-block': {
      const noteId = endpoint.noteId ?? endpoint.id.split(':')[0];
      const note = (workspace.notes ?? []).find((n) => n.id === noteId);
      if (!note) return false;
      if (!endpoint.blockId) return true;
      // Legacy notes may not carry block ids yet; the note itself is alive,
      // so only report broken once ids exist and this one is gone.
      return (
        note.richTextContent.includes(`data-link-block-id="${endpoint.blockId}"`) ||
        !note.richTextContent.includes('data-link-block-id=')
      );
    }
    case 'court-case':
    case 'act-section':
      return true;
    default:
      return false;
  }
}

export function refreshSpaceLinkStatuses(
  links: readonly SpaceLink[] | undefined,
  workspace: WorkspaceData | null | undefined,
  now?: string
): SpaceLink[] {
  if (!links?.length) return [];
  return links.map((link) => {
    const active =
      endpointExists(workspace, link.source) && endpointExists(workspace, link.target);
    const status = active ? 'active' : 'broken';
    if (link.status === status) return link;
    return { ...link, status, updatedAt: now ?? link.updatedAt };
  });
}

export interface LinkIdMaps {
  documents?: Map<string, string>;
  annotations?: Map<string, string>;
  excerpts?: Map<string, string>;
  ideas?: Map<string, string>;
  notes?: Map<string, string>;
}

export function remapLinkEndpoint(
  endpoint: LinkEndpoint,
  maps: LinkIdMaps
): LinkEndpoint {
  const next: LinkEndpoint = { ...endpoint };
  const docId = endpoint.documentId
    ? maps.documents?.get(endpoint.documentId) ?? endpoint.documentId
    : endpoint.documentId;
  if (endpoint.documentId) next.documentId = docId;

  switch (endpoint.kind) {
    case 'pdf-annotation': {
      const annId =
        (endpoint.annotationId && maps.annotations?.get(endpoint.annotationId)) ||
        (maps.annotations?.get(endpoint.id) ?? endpoint.id);
      next.annotationId = annId;
      next.id = annId;
      break;
    }
    case 'pdf-page':
    case 'pdf-area': {
      const page = endpoint.pageNumber ?? 1;
      // Page endpoints keep a stable doc:page id; area endpoints keep theirs.
      if (endpoint.kind === 'pdf-page') {
        next.id = `${docId ?? ''}:p${page}`;
      }
      break;
    }
    case 'excerpt-card': {
      const id = maps.excerpts?.get(endpoint.id) ?? endpoint.id;
      next.id = id;
      next.cardId = id;
      break;
    }
    case 'idea-card': {
      const id = maps.ideas?.get(endpoint.id) ?? endpoint.id;
      next.id = id;
      next.cardId = id;
      break;
    }
    case 'note': {
      const id = maps.notes?.get(endpoint.id) ?? endpoint.id;
      next.id = id;
      next.noteId = id;
      break;
    }
    case 'note-block': {
      const noteId =
        (endpoint.noteId && maps.notes?.get(endpoint.noteId)) ||
        endpoint.noteId ||
        endpoint.id.split(':')[0];
      const blockId = endpoint.blockId ?? endpoint.id.split(':').slice(1).join(':');
      next.noteId = noteId;
      if (blockId) next.blockId = blockId;
      next.id = blockId ? `${noteId}:${blockId}` : noteId;
      break;
    }
    default:
      break;
  }
  return next;
}

export function remapSpaceLinks(
  links: readonly SpaceLink[] | undefined,
  maps: LinkIdMaps,
  projectId?: string
): SpaceLink[] {
  if (!links?.length) return [];
  return links.map((link) => ({
    ...link,
    projectId: projectId ?? link.projectId,
    source: remapLinkEndpoint(link.source, maps),
    target: remapLinkEndpoint(link.target, maps),
  }));
}

/**
 * Whip curve between two points. The midpoint is offset by the user's
 * bend, so the curve can be pulled around cards/UI and stays attached
 * when endpoints move.
 */
export function buildWhipPath(
  start: Point2D,
  end: Point2D,
  bend: LinkAnchor = { x: 0, y: 0 }
): { path: string; midpoint: Point2D; c1: Point2D; c2: Point2D } {
  const bendX = Number.isFinite(bend.x) ? bend.x : 0;
  const bendY = Number.isFinite(bend.y) ? bend.y : 0;
  const c1: Point2D = {
    x: start.x + (end.x - start.x) * 0.3 + bendX,
    y: start.y + (end.y - start.y) * 0.3 + bendY,
  };
  const c2: Point2D = {
    x: start.x + (end.x - start.x) * 0.7 + bendX,
    y: start.y + (end.y - start.y) * 0.7 + bendY,
  };
  // Actual curve point at t=0.5 (the draggable apex the user sees).
  const midpoint: Point2D = {
    x: 0.125 * start.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * end.x,
    y: 0.125 * start.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * end.y,
  };
  return {
    path: `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`,
    midpoint,
    c1,
    c2,
  };
}

/* Endpoint factories — one canonical shape per surface. */

export function pdfAnnotationEndpoint(ann: PdfAnnotation): LinkEndpoint {
  const rect = ann.position.rects[0];
  return {
    kind: 'pdf-annotation',
    id: ann.id,
    annotationId: ann.id,
    documentId: ann.documentId,
    pageNumber: ann.pageNumber,
    label:
      ann.selectedText.trim() ||
      (ann.comment.trim() ? ann.comment.trim() : `PDF note · p. ${ann.pageNumber}`),
    snapshotText: ann.selectedText || ann.comment || undefined,
    snapshotRects: ann.position.rects,
    anchor: rect
      ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
      : { x: 0.5, y: 0.5 },
  };
}

export function pdfPageEndpoint(
  doc: ProjectDocument,
  pageNumber: number,
  anchor?: LinkAnchor,
  label?: string
): LinkEndpoint {
  return {
    kind: 'pdf-page',
    id: `${doc.id}:p${pageNumber}`,
    documentId: doc.id,
    pageNumber,
    label: label?.trim() || `${doc.title} · p. ${pageNumber}`,
    anchor: normalizeAnchor(anchor),
  };
}

export function pdfAreaEndpoint(input: {
  documentId: string;
  pageNumber: number;
  text?: string;
  rects?: NormalizedRect[];
  label?: string;
}): LinkEndpoint {
  const rect = input.rects?.[0];
  const anchor = rect
    ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
    : { x: 0.5, y: 0.5 };
  const stamp = rect
    ? `${rect.x.toFixed(3)}-${rect.y.toFixed(3)}-${rect.width.toFixed(3)}`
    : 'area';
  return {
    kind: 'pdf-area',
    id: `${input.documentId}:p${input.pageNumber}:${stamp}`,
    documentId: input.documentId,
    pageNumber: input.pageNumber,
    label:
      input.label?.trim() ||
      input.text?.trim().slice(0, 60) ||
      `PDF area · p. ${input.pageNumber}`,
    snapshotText: input.text,
    snapshotRects: input.rects,
    anchor,
  };
}

export function excerptEndpoint(ex: ExcerptCard): LinkEndpoint {
  return {
    kind: 'excerpt-card',
    id: ex.id,
    cardId: ex.id,
    documentId: ex.documentId,
    pageNumber: ex.pageNumber,
    annotationId: ex.annotationId,
    label: `${ex.documentTitle} · p. ${ex.pageNumber}`,
    snapshotText: ex.text,
    snapshotRects: ex.sourcePosition.rects,
  };
}

export function ideaEndpoint(idea: IdeaCard): LinkEndpoint {
  return {
    kind: 'idea-card',
    id: idea.id,
    cardId: idea.id,
    label: idea.title || 'Idea card',
    snapshotText: idea.text,
  };
}

export function noteEndpoint(note: NoteItem): LinkEndpoint {
  return {
    kind: 'note',
    id: note.id,
    noteId: note.id,
    label: note.title || 'Note',
  };
}

export function noteBlockEndpoint(
  note: NoteItem,
  blockId: string,
  label?: string,
  text?: string
): LinkEndpoint {
  return {
    kind: 'note-block',
    id: `${note.id}:${blockId}`,
    noteId: note.id,
    blockId,
    label: label?.trim() || text?.trim().slice(0, 60) || note.title,
    snapshotText: text,
  };
}
