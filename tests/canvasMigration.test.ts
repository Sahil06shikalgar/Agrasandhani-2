import { describe, expect, it, beforeEach } from 'vitest';
import { loadWorkspaceData, saveWorkspaceData, WS_PREFIX } from '../src/lib/storage';
import { CANVAS_CENTER } from '../src/lib/canvasSize';
import type { WorkspaceData } from '../src/types/agrasandhani';

function seedWorkspace(): WorkspaceData {
  return {
    project: {
      id: 'proj_test',
      ownerId: 'u1',
      title: 'Test',
      description: '',
      icon: 'book',
      isArchived: false,
      collaborators: [],
      documentCount: 0,
      lastOpenedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    documents: [],
    annotations: [],
    excerpts: [
      {
        id: 'ex1',
        projectId: 'proj_test',
        documentId: 'doc1',
        documentTitle: 'Doc',
        pageNumber: 1,
        text: 'hello',
        color: 'yellow',
        comment: '',
        sourcePosition: { rects: [] },
        canvasX: 48,
        canvasY: 72,
        canvasWidth: 280,
        createdAt: new Date().toISOString(),
      },
    ],
    ideas: [
      {
        id: 'idea1',
        projectId: 'proj_test',
        title: 'Idea',
        text: 'thought',
        color: 'blue',
        canvasX: 390,
        canvasY: 72,
        canvasWidth: 260,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    connections: [],
    notes: [],
    comments: [],
  } as WorkspaceData;
}

describe('infinite canvas migration', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shifts existing cards to the centre exactly once', () => {
    saveWorkspaceData(seedWorkspace());
    const loaded = loadWorkspaceData('proj_test');
    expect(loaded?.excerpts[0].canvasX).toBe(48 + CANVAS_CENTER);
    expect(loaded?.excerpts[0].canvasY).toBe(72 + CANVAS_CENTER);
    expect(loaded?.ideas[0].canvasX).toBe(390 + CANVAS_CENTER);
    expect(loaded?.canvasInfiniteV1).toBe(true);

    const again = loadWorkspaceData('proj_test');
    expect(again?.excerpts[0].canvasX).toBe(48 + CANVAS_CENTER);
    expect(localStorage.getItem(`${WS_PREFIX}proj_test`)).toContain('canvasInfiniteV1');
  });
});
