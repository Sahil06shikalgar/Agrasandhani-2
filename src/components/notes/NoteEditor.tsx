import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Bookmark,
  Eraser,
  Italic,
  Link,
  List,
  ListOrdered,
  Mic,
  MoreHorizontal,
  PenTool,
  Plus,
  Redo,
  Trash2,
  Undo,
  Undo2,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { Point2D } from '../../types/agrasandhani';
import {
  attachTouchDrawingGuard,
  createPencilTracker,
  getSmoothedPressure,
  type PencilTracker,
} from '../../lib/pencilInput';

const PEN_COLORS = ['#2563eb', '#dc2626', '#16a34a', '#111827'] as const;

function hitTestStroke(
  points: Point2D[],
  x: number,
  y: number,
  radius = 20
): boolean {
  if (points.length === 0) return false;
  if (points.length === 1) {
    return Math.hypot(points[0].x - x, points[0].y - y) <= radius;
  }
  for (let i = 0; i < points.length - 1; i++) {
    const x1 = points[i].x;
    const y1 = points[i].y;
    const x2 = points[i + 1].x;
    const y2 = points[i + 1].y;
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
}

export const NoteEditor: React.FC = () => {
  const {
    projects,
    openProject,
    activeWorkspace,
    activeNoteId,
    setActiveNoteId,
    createNote,
    updateNote,
    deleteNote,
    jumpToExcerpt,
    jumpToLocation,
    citationToInsert,
    clearCitationToInsert,
  } = useWorkspace();

  const editorRef = useRef<HTMLDivElement | null>(null);
  const loadedNoteIdRef = useRef<string | null>(null);

  const [showNewNoteForm, setShowNewNoteForm] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteFolder, setNewNoteFolder] = useState('General');
  const [showRefDrawer, setShowRefDrawer] = useState(false);
  const [showAllSequential, setShowAllSequential] = useState(false);
  const [autoLinkQuery, setAutoLinkQuery] = useState<string | null>(null);
  const [isInkMode, setIsInkMode] = useState(false);
  const [isEraserMode, setIsEraserMode] = useState(false);
  const [pencilOnly, setPencilOnly] = useState(false);
  const [detectedInput, setDetectedInput] = useState<'pencil' | 'hand' | null>(null);
  const notesTrackerRef = useRef<PencilTracker>(createPencilTracker());
  const [inkColor, setInkColor] = useState<string>('#2563eb');
  const [blockStyle, setBlockStyle] = useState<'P' | 'H1' | 'H2' | 'H3'>('P');
  const [organizerMenuOpen, setOrganizerMenuOpen] = useState(false);
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const inkSvgRef = useRef<SVGSVGElement | null>(null);
  const liveInkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeInkPointsRef = useRef<Point2D[] | null>(null);
  const activeInkPointerRef = useRef<{
    id: number;
    type: string;
    startedAt: number;
  } | null>(null);
  const isErasingRef = useRef(false);
  const lastLiveMidRef = useRef<{ x: number; y: number } | null>(null);
  const isInkModeRef = useRef(isInkMode);
  isInkModeRef.current = isInkMode;
  const pencilOnlyRef = useRef(pencilOnly);
  pencilOnlyRef.current = pencilOnly;

  const notes = activeWorkspace?.notes ?? [];
  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0] ?? null;

  useEffect(() => {
    setShowAllSequential(false);
  }, [activeNoteId]);

  useEffect(() => {
    if (!organizerMenuOpen && !formatMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.notes-overflow-wrap')) {
        setOrganizerMenuOpen(false);
        setFormatMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOrganizerMenuOpen(false);
        setFormatMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [organizerMenuOpen, formatMenuOpen]);

  useEffect(() => {
    const syncBlockStyle = () => {
      try {
        const el = editorRef.current;
        const sel = window.getSelection();
        if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
          return;
        }
        const raw = (document.queryCommandValue?.('formatBlock') ?? '').toUpperCase();
        if (raw === 'H1' || raw === 'H2' || raw === 'H3') {
          setBlockStyle(raw);
        } else {
          setBlockStyle('P');
        }
      } catch {
        setBlockStyle('P');
      }
    };
    document.addEventListener('selectionchange', syncBlockStyle);
    return () => document.removeEventListener('selectionchange', syncBlockStyle);
  }, []);

  useEffect(() => {
    const el = editorRef.current;
    if (!el || !activeNote) return;
    if (loadedNoteIdRef.current !== activeNote.id) {
      el.innerHTML = activeNote.richTextContent || '<p><br></p>';
      loadedNoteIdRef.current = activeNote.id;
    }
  }, [activeNote]);

  useEffect(() => {
    return attachTouchDrawingGuard(
      inkSvgRef.current,
      () => isInkModeRef.current,
      () => pencilOnlyRef.current,
      notesTrackerRef.current
    );
  }, [activeNote?.id]);

  useEffect(() => {
    const handleRefreshNote = (event: Event) => {
      const customEvent = event as CustomEvent<{ noteId?: string }>;
      const noteId = customEvent.detail?.noteId;
      if (noteId && noteId === loadedNoteIdRef.current) {
        loadedNoteIdRef.current = null;
      }
    };
    window.addEventListener('agrasandhani:refresh-note', handleRefreshNote);
    return () =>
      window.removeEventListener('agrasandhani:refresh-note', handleRefreshNote);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // P1: Scroll active Scribble / keyboard caret into view when native iPad keyboard opens
  useEffect(() => {
    const scrollCaretIntoView = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
      if (!editorRef.current.contains(sel.anchorNode)) return;
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect && rect.height > 0) {
        const target =
          sel.anchorNode instanceof Element
            ? sel.anchorNode
            : sel.anchorNode?.parentElement;
        target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };

    if (!Capacitor.isNativePlatform()) return;
    const handles: Array<{ remove: () => Promise<void> }> = [];
    void Keyboard.addListener('keyboardDidShow', scrollCaretIntoView).then(
      (h) => handles.push(h)
    );
    void Keyboard.addListener('keyboardWillShow', scrollCaretIntoView).then(
      (h) => handles.push(h)
    );
    return () => {
      handles.forEach((h) => void h.remove().catch(() => undefined));
    };
  }, []);

  const insertInlineNode = (node: HTMLElement) => {
    const el = editorRef.current;
    if (!el || !activeNote) return;
    el.focus();
    const space = document.createTextNode(' ');
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(space);
      range.insertNode(node);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      const p = document.createElement('p');
      p.appendChild(node);
      p.appendChild(space);
      el.appendChild(p);
    }
    updateNote(activeNote.id, { richTextContent: el.innerHTML });
  };

  useEffect(() => {
    if (!citationToInsert || !activeNote || !editorRef.current) return;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'excerpt-link-pill';
    pill.setAttribute('contenteditable', 'false');
    if (citationToInsert.excerptId) {
      pill.setAttribute('data-excerpt-id', citationToInsert.excerptId);
    }
    if (citationToInsert.documentId) {
      pill.setAttribute('data-doc-id', citationToInsert.documentId);
      pill.setAttribute(
        'data-page-number',
        String(citationToInsert.pageNumber ?? 1)
      );
    }
    pill.textContent = citationToInsert.label;

    if (citationToInsert.imageDataUrl) {
      const el = editorRef.current;
      const p = document.createElement('p');
      const img = document.createElement('img');
      img.src = citationToInsert.imageDataUrl;
      img.alt = citationToInsert.label;
      img.style.maxWidth = '100%';
      img.style.borderRadius = '6px';
      img.style.border = '1px solid var(--border)';
      img.style.display = 'block';
      img.style.margin = '6px 0 4px';
      p.appendChild(img);
      p.appendChild(pill);
      p.appendChild(document.createTextNode(' '));
      el.appendChild(p);
      updateNote(activeNote.id, { richTextContent: el.innerHTML });
    } else {
      insertInlineNode(pill);
    }
    clearCitationToInsert();
  }, [citationToInsert, activeNote, clearCitationToInsert]);

  const execFormatCommand = (command: string, value?: string) => {
    if (!activeNote) return;
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    if (editorRef.current) {
      updateNote(activeNote.id, { richTextContent: editorRef.current.innerHTML });
    }
  };

  const handleInsertWebLink = () => {
    if (!activeNote || !editorRef.current) return;
    const raw = window.prompt('Enter URL (https://...)');
    const trimmed = raw?.trim();
    if (!trimmed) return;
    const href = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const el = editorRef.current;
    el.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = sel.toString();
      range.deleteContents();
      range.insertNode(anchor);
      const space = document.createTextNode(' ');
      anchor.after(space);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = trimmed;
      const space = document.createTextNode(' ');
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        range.insertNode(space);
        range.insertNode(anchor);
        range.setStartAfter(space);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        const p = document.createElement('p');
        p.appendChild(anchor);
        p.appendChild(space);
        el.appendChild(p);
      }
    }
    updateNote(activeNote.id, { richTextContent: el.innerHTML });
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const anchor = target.closest('a');
    if (anchor) {
      e.preventDefault();
      const href = anchor.getAttribute('href');
      if (href) {
        window.open(href, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    const pill = target.closest('.excerpt-link-pill');
    if (!pill) return;
    e.preventDefault();

    const projectId = pill.getAttribute('data-project-id');
    if (projectId) {
      openProject(projectId);
      return;
    }

    const excerptId = pill.getAttribute('data-excerpt-id');
    if (excerptId) {
      jumpToExcerpt(excerptId);
      return;
    }

    const docId = pill.getAttribute('data-doc-id');
    const pageNumber = Number(pill.getAttribute('data-page-number') || '1');
    if (docId) {
      jumpToLocation(docId, pageNumber);
    }
  };

  const detectAutoLinkTrigger = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      setAutoLinkQuery(null);
      return;
    }
    const anchorNode = sel.anchorNode;
    if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) {
      setAutoLinkQuery(null);
      return;
    }
    const beforeCaret = (anchorNode.textContent ?? '').slice(0, sel.anchorOffset);
    const match = beforeCaret.match(/\/\/([^\n/]{0,40})$/);
    setAutoLinkQuery(match ? match[1].trim() : null);
  };

  const removeAutoLinkTriggerText = (pattern: RegExp) => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const anchorNode = sel.anchorNode;
    if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) return;
    const full = anchorNode.textContent ?? '';
    const before = full.slice(0, sel.anchorOffset);
    const after = full.slice(sel.anchorOffset);
    const cleaned = before.replace(pattern, '');
    anchorNode.textContent = cleaned + after;
    const range = document.createRange();
    range.setStart(anchorNode, cleaned.length);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const matchingExcerpts =
    autoLinkQuery === null
      ? []
      : (activeWorkspace?.excerpts ?? [])
          .filter((ex) =>
            autoLinkQuery
              ? `${ex.text} ${ex.documentTitle} ${ex.comment}`
                  .toLowerCase()
                  .includes(autoLinkQuery.toLowerCase())
              : true
          )
          .slice(0, 5);

  const eraseAtPoint = (x: number, y: number) => {
    if (!activeNote) return;
    const existing = activeNote.inkStrokes ?? [];
    const remaining = existing.filter(
      (stroke) => !hitTestStroke(stroke.points, x, y, 20)
    );
    if (remaining.length !== existing.length) {
      updateNote(activeNote.id, { inkStrokes: remaining });
    }
  };

  return (
    <div
      className="notes-editor-shell"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/agrasandhani-area')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes('text/agrasandhani-area')) {
          e.preventDefault();
          e.stopPropagation();
          let area: unknown = null;
          try {
            const raw = e.dataTransfer.getData('text/agrasandhani-area');
            if (raw && raw.startsWith('{')) {
              area = JSON.parse(raw);
            }
          } catch {
            // Ignore malformed drag payload
          }
          window.dispatchEvent(
            new CustomEvent('agrasandhani:drop-area-to-note', {
              detail: { area },
            })
          );
        }
      }}
    >
      <div className="notes-organizer-bar">
        <div className="notes-tabs-scroll">
          {notes.map((note, idx) => (
            <button
              key={note.id}
              type="button"
              className={`note-tab-btn ${!showAllSequential && activeNote?.id === note.id ? 'active' : ''}`}
              onClick={() => {
                setShowAllSequential(false);
                setActiveNoteId(note.id);
              }}
              title={`${idx + 1}. ${note.title} (${note.folder || 'General'})`}
            >
              <span className="note-seq-num">{idx + 1}.</span> {note.title}
            </button>
          ))}
        </div>
        <div className="notes-organizer-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowNewNoteForm((prev) => !prev)}
            title="New note"
            aria-label="New note"
          >
            <Plus size={16} />
          </button>
          <div className="notes-overflow-wrap">
            <button
              type="button"
              className={`icon-btn ${organizerMenuOpen ? 'active' : ''}`}
              onClick={() => {
                setFormatMenuOpen(false);
                setOrganizerMenuOpen((prev) => !prev);
              }}
              aria-haspopup="menu"
              aria-expanded={organizerMenuOpen}
              aria-label="Note organizer actions"
              title="More note options"
            >
              <MoreHorizontal size={16} />
            </button>
            {organizerMenuOpen && (
              <div className="compact-menu-popover" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="compact-menu-item"
                  onClick={() => {
                    setShowAllSequential((prev) => !prev);
                    setOrganizerMenuOpen(false);
                  }}
                >
                  <List size={14} />
                  <span>
                    {showAllSequential ? 'Back to editor' : `All notes (${notes.length})`}
                  </span>
                </button>
                {activeNote && notes.length > 1 && (
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item text-danger"
                    onClick={() => {
                      setOrganizerMenuOpen(false);
                      if (window.confirm(`Delete note "${activeNote.title}"?`)) {
                        deleteNote(activeNote.id);
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    <span>Delete note</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showNewNoteForm && (
        <form
          className="idea-quick-form"
          onSubmit={(e) => {
            e.preventDefault();
            createNote(newNoteTitle, newNoteFolder);
            setNewNoteTitle('');
            setShowNewNoteForm(false);
          }}
        >
          <input
            type="text"
            value={newNoteTitle}
            onChange={(e) => setNewNoteTitle(e.target.value)}
            placeholder="Note title…"
            required
            autoFocus
          />
          <input
            type="text"
            value={newNoteFolder}
            onChange={(e) => setNewNoteFolder(e.target.value)}
            placeholder="Folder / Section (e.g., Literature, Methods)"
          />
          <div className="idea-quick-actions">
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setShowNewNoteForm(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-xs">
              Create Note
            </button>
          </div>
        </form>
      )}

      {showAllSequential ? (
        <div className="notes-sequential-list">
          {notes.length === 0 ? (
            <div className="empty-state">
              <p className="muted-text">Create a note to start writing.</p>
            </div>
          ) : (
            notes.map((note, idx) => (
              <article
                key={note.id}
                className="note-seq-card"
                onClick={() => {
                  setActiveNoteId(note.id);
                  setShowAllSequential(false);
                }}
              >
                <div className="note-seq-card-header">
                  <span className="note-seq-badge">#{idx + 1}</span>
                  <strong>{note.title}</strong>
                  <span className="badge badge-blue">
                    {note.folder || 'General'}
                  </span>
                </div>
                <div
                  className="note-seq-card-body"
                  dangerouslySetInnerHTML={{
                    __html:
                      note.richTextContent ||
                      '<p class="muted-text">Empty note — click to write…</p>',
                  }}
                />
              </article>
            ))
          )}
        </div>
      ) : activeNote ? (
        <>
          <div
            className="notes-toolbar"
            role="toolbar"
            aria-label="Formatting"
            onPointerDown={(e) => {
              if (!(e.target as HTMLElement).closest('input, select')) {
                e.preventDefault();
              }
            }}
          >
            <select
              className="relation-select notes-style-select"
              value={blockStyle}
              onChange={(e) => {
                const next = e.target.value as 'P' | 'H1' | 'H2' | 'H3';
                setBlockStyle(next);
                execFormatCommand('formatBlock', next);
              }}
              aria-label="Text style"
            >
              <option value="P">Paragraph</option>
              <option value="H1">Heading 1</option>
              <option value="H2">Heading 2</option>
              <option value="H3">Heading 3</option>
            </select>
            <span className="toolbar-divider" aria-hidden="true" />
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('bold')}
              title="Bold"
              aria-label="Bold"
            >
              <Bold size={15} />
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('italic')}
              title="Italic"
              aria-label="Italic"
            >
              <Italic size={15} />
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('insertUnorderedList')}
              title="Bullet list"
              aria-label="Bullet list"
            >
              <List size={15} />
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('insertOrderedList')}
              title="Numbered list"
              aria-label="Numbered list"
            >
              <ListOrdered size={15} />
            </button>
            <span className="toolbar-divider" aria-hidden="true" />
            <button
              type="button"
              className={`btn btn-ghost btn-xs ${showRefDrawer ? 'active' : ''}`}
              onClick={() => setShowRefDrawer((prev) => !prev)}
              title="Insert excerpt or document reference"
            >
              <Bookmark size={14} />
              <span>Insert Ref</span>
            </button>
            <div className="notes-overflow-wrap">
              <button
                type="button"
                className={`tool-btn ${formatMenuOpen ? 'active' : ''}`}
                onClick={() => {
                  setOrganizerMenuOpen(false);
                  setFormatMenuOpen((prev) => !prev);
                }}
                aria-haspopup="menu"
                aria-expanded={formatMenuOpen}
                aria-label="More formatting options"
                title="More formatting options"
              >
                <MoreHorizontal size={15} />
              </button>
              {formatMenuOpen && (
                <div className="compact-menu-popover" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item"
                    onClick={() => {
                      setFormatMenuOpen(false);
                      handleInsertWebLink();
                    }}
                  >
                    <Link size={14} />
                    <span>Insert link</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item"
                    onClick={() => {
                      setFormatMenuOpen(false);
                      execFormatCommand('undo');
                    }}
                  >
                    <Undo size={14} />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item"
                    onClick={() => {
                      setFormatMenuOpen(false);
                      execFormatCommand('redo');
                    }}
                  >
                    <Redo size={14} />
                    <span>Redo</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {audioError && (
            <div className="alert-banner alert-error" style={{ margin: '6px 12px 0' }}>
              <span>{audioError}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAudioError(null)}
                aria-label="Dismiss audio message"
              >
                ×
              </button>
            </div>
          )}

          {showRefDrawer && activeWorkspace && (
            <div className="insert-ref-drawer">
              <div className="insert-ref-section">
                <strong>Excerpts</strong>
                {activeWorkspace.excerpts.length === 0 ? (
                  <span className="muted-text text-xs">No excerpts yet</span>
                ) : (
                  activeWorkspace.excerpts.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      className="ref-chip"
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const pill = document.createElement('button');
                        pill.type = 'button';
                        pill.className = 'excerpt-link-pill';
                        pill.setAttribute('contenteditable', 'false');
                        pill.setAttribute('data-excerpt-id', ex.id);
                        pill.textContent = `${ex.documentTitle} · p. ${ex.pageNumber}`;
                        insertInlineNode(pill);
                        setShowRefDrawer(false);
                      }}
                    >
                      {ex.documentTitle} · p. {ex.pageNumber}
                    </button>
                  ))
                )}
              </div>
              <div className="insert-ref-section">
                <strong>Documents</strong>
                {activeWorkspace.documents.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className="ref-chip"
                    onClick={() => {
                      const pill = document.createElement('button');
                      pill.type = 'button';
                      pill.className = 'excerpt-link-pill';
                      pill.setAttribute('contenteditable', 'false');
                      pill.setAttribute('data-doc-id', doc.id);
                      pill.setAttribute('data-page-number', '1');
                      pill.textContent = doc.title;
                      insertInlineNode(pill);
                      setShowRefDrawer(false);
                    }}
                  >
                    {doc.title}
                  </button>
                ))}
              </div>
              {projects.length > 1 && (
                <div className="insert-ref-section">
                  <strong>Other Projects</strong>
                  {projects
                    .filter((proj) => proj.id !== activeWorkspace.project.id)
                    .map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        className="ref-chip"
                        onClick={() => {
                          const pill = document.createElement('button');
                          pill.type = 'button';
                          pill.className = 'excerpt-link-pill';
                          pill.setAttribute('contenteditable', 'false');
                          pill.setAttribute('data-project-id', proj.id);
                          pill.textContent = `Project: ${proj.title}`;
                          insertInlineNode(pill);
                          setShowRefDrawer(false);
                        }}
                      >
                        {proj.title}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {autoLinkQuery !== null && (
            <div
              className="insert-ref-popover"
              role="listbox"
              aria-label="Auto-Link suggestions"
            >
              <div className="insert-ref-section">
                <strong>// Auto-Link Source ({matchingExcerpts.length})</strong>
                {matchingExcerpts.length === 0 ? (
                  <span className="muted-text text-xs">
                    No matching excerpts found.
                  </span>
                ) : (
                  matchingExcerpts.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      className="ref-chip"
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        removeAutoLinkTriggerText(/\/\/[^\n/]{0,40}$/);
                        const pill = document.createElement('button');
                        pill.type = 'button';
                        pill.className = 'excerpt-link-pill';
                        pill.setAttribute('contenteditable', 'false');
                        pill.setAttribute('data-excerpt-id', ex.id);
                        pill.setAttribute('data-doc-id', ex.documentId);
                        pill.setAttribute(
                          'data-page-number',
                          String(ex.pageNumber)
                        );
                        pill.textContent = `${ex.documentTitle} · p. ${ex.pageNumber}`;
                        insertInlineNode(pill);
                        setAutoLinkQuery(null);
                      }}
                    >
                      {ex.documentTitle} · p. {ex.pageNumber} — “
                      {ex.text.slice(0, 38)}…”
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="notes-canvas-wrap">
            <div className="notes-scroll-area">
              <div className="notes-canvas-stage">
                <div
                  ref={editorRef}
                  className="notes-editable"
                  contentEditable={!isInkMode}
                  suppressContentEditableWarning
                  role="textbox"
                  aria-multiline="true"
                  aria-label="Rich text notes editor"
                  onInput={(e) => {
                    updateNote(activeNote.id, {
                      richTextContent: e.currentTarget.innerHTML,
                    });
                    detectAutoLinkTrigger();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setAutoLinkQuery(null);
                      setIsInkMode(false);
                    }
                  }}
                  onClick={handleEditorClick}
                />
                <svg
                  ref={inkSvgRef}
                  className={`notes-ink-svg ${isInkMode ? 'ink-active' : ''}`}
                  style={{
                    touchAction: isInkMode
                      ? pencilOnly
                        ? 'pan-x pan-y'
                        : 'none'
                      : undefined,
                  }}
                  onPointerDown={(e) => {
                    if (!isInkMode) return;
                    e.stopPropagation();
                    const detected = notesTrackerRef.current.markDown(e.nativeEvent);
                    if (detected === 'pencil' || detected === 'hand') {
                      setDetectedInput(detected);
                    }
                    if (notesTrackerRef.current.shouldIgnoreTouch(e.nativeEvent, pencilOnly)) return;

                    const currentLock = activeInkPointerRef.current;
                    if (currentLock && currentLock.id !== e.pointerId) {
                      const canPreempt =
                        e.pointerType === 'pen' &&
                        currentLock.type === 'touch' &&
                        Date.now() - currentLock.startedAt < 350;
                      if (!canPreempt) return;
                      activeInkPointsRef.current = null;
                      lastLiveMidRef.current = null;
                      isErasingRef.current = false;
                    }

                    e.preventDefault();
                    activeInkPointerRef.current = {
                      id: e.pointerId,
                      type: e.pointerType,
                      startedAt: Date.now(),
                    };
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const x = e.clientX - rect.left;
                    const y = e.clientY - rect.top;
                    if (isEraserMode) {
                      isErasingRef.current = true;
                      eraseAtPoint(x, y);
                      return;
                    }

                    const liveCanvas = liveInkCanvasRef.current;
                    const dpr = Math.min(window.devicePixelRatio || 1, 2);
                    if (liveCanvas && rect.width > 0 && rect.height > 0) {
                      const targetW = Math.max(1, Math.round(rect.width * dpr));
                      const targetH = Math.max(1, Math.round(rect.height * dpr));
                      if (liveCanvas.width !== targetW || liveCanvas.height !== targetH) {
                        liveCanvas.width = targetW;
                        liveCanvas.height = targetH;
                      }
                      const ctx = liveCanvas.getContext('2d');
                      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
                      ctx?.clearRect(0, 0, rect.width, rect.height);
                    }

                    const p0 = getSmoothedPressure(e.pressure, undefined, e.pointerType);
                    activeInkPointsRef.current = [{ x, y, p: p0 }];
                    lastLiveMidRef.current = { x, y };
                    const ctx = liveCanvas?.getContext('2d');
                    if (ctx) {
                      ctx.save();
                      ctx.fillStyle = inkColor;
                      ctx.beginPath();
                      ctx.arc(x, y, Math.max(1, 2.5 * (p0 !== undefined ? 0.5 + p0 * 0.85 : 0.6) * 0.5), 0, Math.PI * 2);
                      ctx.fill();
                      ctx.restore();
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!isInkMode) return;
                    if (
                      !activeInkPointerRef.current ||
                      e.pointerId !== activeInkPointerRef.current.id ||
                      e.pointerType !== activeInkPointerRef.current.type
                    ) {
                      return;
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    const events =
                      typeof e.nativeEvent.getCoalescedEvents === 'function'
                        ? e.nativeEvent.getCoalescedEvents()
                        : [e.nativeEvent];
                    const samples = events.length > 0 ? events : [e.nativeEvent];

                    if (isEraserMode && isErasingRef.current) {
                      for (const ev of samples) {
                        eraseAtPoint(ev.clientX - rect.left, ev.clientY - rect.top);
                      }
                      return;
                    }
                    const pts = activeInkPointsRef.current;
                    if (!pts) return;
                    const ctx = liveInkCanvasRef.current?.getContext('2d');
                    if (ctx) {
                      ctx.save();
                      ctx.strokeStyle = inkColor;
                      ctx.lineCap = 'round';
                      ctx.lineJoin = 'round';
                    }
                    for (const ev of samples) {
                      const sx = ev.clientX - rect.left;
                      const sy = ev.clientY - rect.top;
                      const prev = pts[pts.length - 1];
                      if (prev && Math.hypot(sx - prev.x, sy - prev.y) < 0.45) continue;
                      const pressure = getSmoothedPressure(
                        ev.pressure,
                        prev?.p,
                        ev.pointerType
                      );
                      pts.push({ x: sx, y: sy, p: pressure });
                      if (ctx && prev) {
                        const midX = (prev.x + sx) * 0.5;
                        const midY = (prev.y + sy) * 0.5;
                        const startMid = lastLiveMidRef.current ?? { x: prev.x, y: prev.y };
                        const avgP =
                          pressure !== undefined
                            ? ((prev.p ?? pressure) + pressure) * 0.5
                            : undefined;
                        ctx.beginPath();
                        ctx.lineWidth =
                          avgP !== undefined
                            ? Math.max(1, 2.5 * (0.5 + avgP * 0.9))
                            : 2.5;
                        ctx.globalAlpha =
                          avgP !== undefined ? Math.min(1, 0.78 + avgP * 0.22) : 1;
                        ctx.moveTo(startMid.x, startMid.y);
                        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
                        ctx.stroke();
                        lastLiveMidRef.current = { x: midX, y: midY };
                      }
                    }
                    if (ctx) ctx.restore();
                  }}
                  onPointerUp={(e) => {
                    notesTrackerRef.current.markUpOrCancel(e.nativeEvent);
                    if (
                      !activeInkPointerRef.current ||
                      e.pointerId !== activeInkPointerRef.current.id ||
                      e.pointerType !== activeInkPointerRef.current.type
                    ) {
                      return;
                    }
                    activeInkPointerRef.current = null;
                    isErasingRef.current = false;
                    lastLiveMidRef.current = null;
                    const liveCanvas = liveInkCanvasRef.current;
                    if (liveCanvas) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      liveCanvas
                        .getContext('2d')
                        ?.clearRect(0, 0, Math.max(rect.width, liveCanvas.width), Math.max(rect.height, liveCanvas.height));
                    }
                    const pts = activeInkPointsRef.current;
                    activeInkPointsRef.current = null;
                    if (!isInkMode || !pts) return;
                    if (pts.length >= 1) {
                      const committed =
                        pts.length === 1
                          ? [pts[0], { ...pts[0], x: pts[0].x + 0.5, y: pts[0].y + 0.5 }]
                          : pts;
                      const nextStrokes = [
                        ...(activeNote.inkStrokes ?? []),
                        {
                          color: inkColor,
                          width: 2.5,
                          points: committed,
                        },
                      ];
                      updateNote(activeNote.id, { inkStrokes: nextStrokes });
                    }
                  }}
                  onPointerCancel={(e) => {
                    notesTrackerRef.current.markUpOrCancel(e.nativeEvent);
                    // Ignore palm/secondary pointercancel so active Pencil strokes keep emitting!
                    if (
                      !activeInkPointerRef.current ||
                      e.pointerId !== activeInkPointerRef.current.id ||
                      e.pointerType !== activeInkPointerRef.current.type
                    ) {
                      return;
                    }
                    activeInkPointerRef.current = null;
                    isErasingRef.current = false;
                    lastLiveMidRef.current = null;
                    const liveCanvas = liveInkCanvasRef.current;
                    if (liveCanvas) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      liveCanvas
                        .getContext('2d')
                        ?.clearRect(0, 0, Math.max(rect.width, liveCanvas.width), Math.max(rect.height, liveCanvas.height));
                    }
                    const pts = activeInkPointsRef.current;
                    activeInkPointsRef.current = null;
                    if (isInkMode && pts && pts.length >= 2) {
                      const nextStrokes = [
                        ...(activeNote.inkStrokes ?? []),
                        {
                          color: inkColor,
                          width: 2.5,
                          points: pts,
                        },
                      ];
                      updateNote(activeNote.id, { inkStrokes: nextStrokes });
                    }
                  }}
                >
                  {(activeNote.inkStrokes ?? []).map((stroke, idx) => (
                    <polyline
                      key={`note_ink_${idx}`}
                      fill="none"
                      stroke={stroke.color}
                      strokeWidth={stroke.width}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={stroke.points
                        .map((pt) => `${pt.x},${pt.y}`)
                        .join(' ')}
                    />
                  ))}
                </svg>
                <canvas
                  ref={liveInkCanvasRef}
                  className="notes-live-ink-canvas"
                  aria-hidden="true"
                />
              </div>

              {(activeNote.audioNotes ?? []).length > 0 && (
                <div className="note-audio-tray" aria-label="Audio notes">
                  <div className="note-audio-header">
                    <Mic size={13} />
                    <span>Audio Notes ({activeNote.audioNotes?.length ?? 0})</span>
                  </div>
                  {(activeNote.audioNotes ?? []).map((audio, idx) => (
                    <div key={audio.id} className="note-audio-row">
                      <span className="note-audio-label">
                        #{idx + 1} ({Math.floor(audio.durationSec / 60)}:
                        {String(audio.durationSec % 60).padStart(2, '0')})
                      </span>
                      <audio controls src={audio.dataUrl} preload="metadata" />
                      <button
                        type="button"
                        className="icon-btn text-danger"
                        onClick={() =>
                          updateNote(activeNote.id, {
                            audioNotes: (activeNote.audioNotes ?? []).filter(
                              (item) => item.id !== audio.id
                            ),
                          })
                        }
                        title="Delete audio note"
                        aria-label="Delete audio note"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              className="floating-right-rail"
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Notes pen drawing controls"
            >
              <button
                type="button"
                className={`icon-btn ${isInkMode && !isEraserMode ? 'active' : ''}`}
                onClick={() => {
                  if (!(isInkMode && isEraserMode)) {
                    setIsInkMode((prev) => !prev);
                  }
                  setIsEraserMode(false);
                }}
                title="Draw freehand notes"
                aria-label="Toggle pen drawing mode"
              >
                <PenTool size={15} />
              </button>
              <button
                type="button"
                className={`icon-btn ${isInkMode && isEraserMode ? 'active' : ''}`}
                onClick={() => {
                  if (isInkMode && isEraserMode) {
                    setIsEraserMode(false);
                    setIsInkMode(false);
                  } else {
                    setIsInkMode(true);
                    setIsEraserMode(true);
                  }
                }}
                title="Eraser (click or drag over strokes)"
                aria-label="Notes ink eraser"
              >
                <Eraser size={15} />
              </button>
              <button
                type="button"
                className={`icon-btn ${pencilOnly ? 'active' : ''}`}
                onClick={() => setPencilOnly((prev) => !prev)}
                title={
                  pencilOnly
                    ? 'Pencil-only palm rejection ON (tap to allow finger draw)'
                    : 'Enable Pencil-only palm rejection'
                }
                aria-label="Toggle Apple Pencil palm rejection"
              >
                <span style={{ fontSize: 10, fontWeight: 700 }}>P</span>
              </button>
              {detectedInput && (
                <span className="input-mode-badge" aria-live="polite">
                  {detectedInput === 'pencil' ? 'Pencil' : 'Hand'}
                </span>
              )}
              {isInkMode && (
                <>
                  {PEN_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`color-dot ${inkColor === color && !isEraserMode ? 'selected' : ''}`}
                      style={{ background: color, width: 16, height: 16 }}
                      onClick={() => {
                        setInkColor(color);
                        setIsEraserMode(false);
                      }}
                      aria-label={`Pen color ${color}`}
                    />
                  ))}
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={(activeNote.inkStrokes ?? []).length === 0}
                    onClick={() => {
                      const existing = activeNote.inkStrokes ?? [];
                      if (existing.length !== 0) {
                        updateNote(activeNote.id, {
                          inkStrokes: existing.slice(0, -1),
                        });
                      }
                    }}
                    title="Undo last pen stroke"
                    aria-label="Undo last pen stroke"
                  >
                    <Undo2 size={14} />
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="empty-state">
          <p className="muted-text">Create a note to start writing.</p>
        </div>
      )}
    </div>
  );
};
