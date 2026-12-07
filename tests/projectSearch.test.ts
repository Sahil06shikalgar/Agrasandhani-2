import { describe, expect, it } from 'vitest';
import { searchProject, stripHtmlToText } from '../src/lib/projectSearch';
import type { WorkspaceData } from '../src/types/agrasandhani';

function makeWorkspace(overrides: Partial<WorkspaceData> = {}): WorkspaceData {
  return {
    project: {
      id: 'proj_1',
      ownerId: 'u_1',
      title: 'Test Research',
      description: 'desc',
      icon: 'book',
      isArchived: false,
      documentCount: 0,
      lastOpenedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      collaborators: [],
      isReadOnlyShareEnabled: false,
      shareToken: 'tok',
    },
    documents: [],
    annotations: [],
    excerpts: [
      {
        id: 'ex_1',
        projectId: 'proj_1',
        documentId: 'doc_1',
        documentTitle: 'Paper A',
        pageNumber: 3,
        text: 'Spaced retrieval improves long-term memory consolidation.',
        comment: 'Key empirical finding',
        color: 'yellow',
        sourcePosition: { rects: [] },
        canvasX: 40,
        canvasY: 40,
        canvasWidth: 260,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    ideas: [
      {
        id: 'idea_1',
        projectId: 'proj_1',
        title: 'Cognitive Offloading Hypothesis',
        text: 'External diagrams reduce working memory load during synthesis.',
        color: 'blue',
        canvasX: 350,
        canvasY: 40,
        canvasWidth: 240,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    connections: [],
    workspaceInk: [],
    comments: [],
    notes: [
      {
        id: 'note_1',
        projectId: 'proj_1',
        title: 'Synthesis Draft',
        folder: 'Methodology',
        richTextContent:
          '<p>Testing <strong>retrieval practice</strong> and <em>external memory</em> scaffolds.</p>',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    exportHistory: [],
    notifications: [],
    ...overrides,
  };
}

describe('Project Search (Notes + Workspace Cards)', () => {
  it('strips HTML tags cleanly before indexing and building snippets', () => {
    expect(stripHtmlToText('<h1>Title</h1><p>Hello&nbsp;<strong>world</strong></p>')).toBe(
      'Title Hello world'
    );

    const ws = makeWorkspace();
    const hits = searchProject(ws, 'retrieval scaffolds');
    expect(hits).toHaveLength(1);
    expect(hits[0].kind).toBe('note');
    expect(hits[0].snippet).toContain('retrieval practice');
    expect(hits[0].snippet).not.toContain('<strong>');
  });

  it('matches across notes, excerpts, and ideas case-insensitively and returns [] for empty queries', () => {
    const ws = makeWorkspace();
    expect(searchProject(ws, '   ')).toEqual([]);

    const memHits = searchProject(ws, 'MEMORY');
    expect(memHits.map((h) => h.kind).sort()).toEqual(['excerpt', 'idea', 'note']);

    // Multi-term requires all terms
    expect(searchProject(ws, 'consolidation nonexistent')).toEqual([]);
  });

  it('caps results per group at 20', () => {
    const manyNotes = Array.from({ length: 28 }, (_, idx) => ({
      id: `n_${idx}`,
      projectId: 'proj_1',
      title: `Experiment Note ${idx}`,
      folder: 'Lab',
      richTextContent: '<p>Shared search keyword alpha</p>',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    }));
    const ws = makeWorkspace({ notes: manyNotes, excerpts: [], ideas: [] });
    const hits = searchProject(ws, 'alpha');
    expect(hits).toHaveLength(20);
  });
});
