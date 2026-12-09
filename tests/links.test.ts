import { describe, expect, it } from 'vitest';
import type { WorkspaceData } from '../src/types/agrasandhani';
import {
  buildWhipPath,
  createSpaceLink,
  endpointExists,
  endpointKey,
  findSpaceLink,
  linksTouchingEndpoint,
  refreshSpaceLinkStatuses,
  remapSpaceLinks,
  type LinkEndpoint,
} from '../src/lib/links';

const pdfAnn: LinkEndpoint = {
  kind: 'pdf-annotation',
  id: 'ann_1',
  documentId: 'doc_1',
  pageNumber: 2,
  annotationId: 'ann_1',
  label: 'Sample highlight',
  snapshotText: 'linked words',
};

const pdfPage: LinkEndpoint = {
  kind: 'pdf-page',
  id: 'doc_1:p5',
  documentId: 'doc_1',
  pageNumber: 5,
  label: 'Sample PDF · p. 5',
  anchor: { x: 0.4, y: 0.6 },
};

function makeWorkspace(overrides: Partial<WorkspaceData> = {}): WorkspaceData {
  return {
    project: { id: 'proj_1', title: 'Test' } as WorkspaceData['project'],
    documents: [
      {
        id: 'doc_1',
        projectId: 'proj_1',
        title: 'Sample PDF',
        tags: [],
        fileLocation: 'indexeddb://doc_1',
        fileType: 'pdf',
        pageCount: 5,
        fileSizeBytes: 10,
        importStatus: 'ready',
        isScanned: false,
        addedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    annotations: [
      {
        id: 'ann_1',
        documentId: 'doc_1',
        pageNumber: 2,
        selectedText: 'linked words',
        annotationType: 'highlight',
        color: 'yellow',
        comment: '',
        position: { rects: [{ x: 0.1, y: 0.2, width: 0.3, height: 0.05 }] },
        authorId: 'u1',
        authorName: 'Tester',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    excerpts: [],
    ideas: [],
    connections: [],
    notes: [
      {
        id: 'note_1',
        projectId: 'proj_1',
        folder: 'General',
        title: 'Notes',
        richTextContent: '<p data-link-block-id="blk_1">Hello paragraph</p>',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    comments: [],
    links: [],
    ...overrides,
  } as WorkspaceData;
}

describe('space link graph', () => {
  it('creates a coloured link between a PDF annotation and another PDF page', () => {
    const link = createSpaceLink(pdfAnn, pdfPage, {
      id: 'link_1',
      projectId: 'proj_1',
      relation: 'cites',
      color: '#2563eb',
      now: '2026-12-09T00:00:00.000Z',
    });

    expect(link).toMatchObject({
      id: 'link_1',
      projectId: 'proj_1',
      relation: 'cites',
      color: '#2563eb',
      status: 'active',
      bend: { x: 0, y: 0 },
    });
    expect(link?.sourceAnchor).toEqual({ x: 0.5, y: 0.5 });
    expect(link?.targetAnchor).toEqual({ x: 0.4, y: 0.6 });
  });

  it('rejects self-links and finds reverse duplicates', () => {
    expect(createSpaceLink(pdfAnn, { ...pdfAnn })).toBeNull();

    const link = createSpaceLink(pdfAnn, pdfPage, { relation: 'supports' });
    expect(link).not.toBeNull();
    expect(findSpaceLink([link!], pdfPage, pdfAnn, 'supports')?.id).toBe(link!.id);
    expect(findSpaceLink([link!], pdfAnn, pdfPage, 'contradicts')).toBeUndefined();
  });

  it('indexes links touching either endpoint', () => {
    const link = createSpaceLink(pdfAnn, pdfPage)!;
    expect(linksTouchingEndpoint([link], pdfAnn)).toHaveLength(1);
    expect(linksTouchingEndpoint([link], pdfPage)).toHaveLength(1);
    expect(
      linksTouchingEndpoint([link], { kind: 'pdf-page', id: 'doc_1:p1', documentId: 'doc_1', pageNumber: 1 })
    ).toHaveLength(0);
    expect(endpointKey(pdfAnn)).toBe('pdf-annotation:ann_1');
  });

  it('marks links broken only when an endpoint really disappears', () => {
    const noteBlock: LinkEndpoint = {
      kind: 'note-block',
      id: 'note_1:blk_1',
      noteId: 'note_1',
      blockId: 'blk_1',
      label: 'Hello paragraph',
    };
    const link = createSpaceLink(pdfAnn, noteBlock)!;
    const ws = makeWorkspace();

    expect(endpointExists(ws, pdfAnn)).toBe(true);
    expect(endpointExists(ws, noteBlock)).toBe(true);
    expect(refreshSpaceLinkStatuses([link], ws)[0].status).toBe('active');

    const withoutNote = makeWorkspace({ notes: [] });
    expect(endpointExists(withoutNote, noteBlock)).toBe(false);
    expect(refreshSpaceLinkStatuses([link], withoutNote)[0].status).toBe('broken');
  });

  it('remaps every endpoint id for package import / duplication', () => {
    const link = createSpaceLink(pdfAnn, pdfPage, { relation: 'related to' })!;
    const remapped = remapSpaceLinks([link], {
      documents: new Map([['doc_1', 'doc_new']]),
      annotations: new Map([['ann_1', 'ann_new']]),
    }, 'proj_new')[0];

    expect(remapped.projectId).toBe('proj_new');
    expect(remapped.source).toMatchObject({
      id: 'ann_new',
      documentId: 'doc_new',
      annotationId: 'ann_new',
    });
    expect(remapped.target).toMatchObject({
      id: 'doc_new:p5',
      documentId: 'doc_new',
      pageNumber: 5,
    });
  });

  it('builds a whip curve whose midpoint follows the bend offset', () => {
    const straight = buildWhipPath({ x: 0, y: 100 }, { x: 200, y: 100 });
    const bent = buildWhipPath({ x: 0, y: 100 }, { x: 200, y: 100 }, { x: 0, y: -60 });
    expect(straight.path).toContain('C');
    expect(bent.midpoint.y).toBeLessThan(straight.midpoint.y);
    expect(bent.midpoint).toEqual({ x: 100, y: 55 });
  });
});
