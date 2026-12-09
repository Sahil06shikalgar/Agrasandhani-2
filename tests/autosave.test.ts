import { beforeEach, describe, expect, it } from 'vitest';
import {
  WS_JOURNAL_PREFIX,
  WS_SAVEDAT_PREFIX,
  WS_PREFIX,
  clearWorkspaceJournal,
  loadWorkspaceData,
  readWorkspaceJournal,
  writeWorkspaceJournal,
} from '../src/lib/storage';
import type { WorkspaceData } from '../src/types/agrasandhani';

function makeWs(id: string, title: string): WorkspaceData {
  return {
    project: { id, title },
  } as unknown as WorkspaceData;
}

describe('workspace autosave journal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips a journal entry', () => {
    const ws = makeWs('proj_journal_test', 'Journal Title');
    writeWorkspaceJournal(ws, 5000);
    const journal = readWorkspaceJournal('proj_journal_test');
    expect(journal?.savedAt).toBe(5000);
    expect(journal?.workspace.project.title).toBe('Journal Title');
  });

  it('recovers the newer journal when the main save never flushed (sudden close)', () => {
    const oldWs = makeWs('proj_journal_test', 'Saved Before Crash Window');
    const newWs = makeWs('proj_journal_test', 'Edited Seconds Before Kill');
    localStorage.setItem(`${WS_PREFIX}proj_journal_test`, JSON.stringify(oldWs));
    localStorage.setItem(`${WS_SAVEDAT_PREFIX}proj_journal_test`, '1000');
    writeWorkspaceJournal(newWs, 2000);

    expect(loadWorkspaceData('proj_journal_test')?.project.title).toBe(
      'Edited Seconds Before Kill'
    );
  });

  it('prefers the main store when it is newer than the journal', () => {
    const mainWs = makeWs('proj_journal_test', 'Main Newer');
    const journalWs = makeWs('proj_journal_test', 'Journal Older');
    localStorage.setItem(`${WS_PREFIX}proj_journal_test`, JSON.stringify(mainWs));
    localStorage.setItem(`${WS_SAVEDAT_PREFIX}proj_journal_test`, '9000');
    writeWorkspaceJournal(journalWs, 2000);

    expect(loadWorkspaceData('proj_journal_test')?.project.title).toBe('Main Newer');
  });

  it('clearing the journal falls back to the main store', () => {
    const mainWs = makeWs('proj_journal_test', 'Main Only');
    localStorage.setItem(`${WS_PREFIX}proj_journal_test`, JSON.stringify(mainWs));
    localStorage.setItem(`${WS_SAVEDAT_PREFIX}proj_journal_test`, '1000');
    writeWorkspaceJournal(makeWs('proj_journal_test', 'Journal'), 2000);
    clearWorkspaceJournal('proj_journal_test');

    expect(readWorkspaceJournal('proj_journal_test')).toBeNull();
    expect(localStorage.getItem(`${WS_JOURNAL_PREFIX}proj_journal_test`)).toBeNull();
    expect(loadWorkspaceData('proj_journal_test')?.project.title).toBe('Main Only');
  });
});
