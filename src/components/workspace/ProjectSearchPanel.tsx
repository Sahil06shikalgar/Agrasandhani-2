import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Lightbulb, NotebookPen, Search, X } from 'lucide-react';
import type { WorkspaceData } from '../../types/agrasandhani';
import {
  searchProject,
  stripHtmlToText,
  type ProjectSearchHit,
} from '../../lib/projectSearch';
import { useWorkspace } from '../../context/WorkspaceContext';
import { escapeHtml } from '../../lib/actContent';

export interface ProjectSearchPanelProps {
  workspace: WorkspaceData;
  query: string;
  onQueryChange: (q: string) => void;
  onSelectHit: (hit: ProjectSearchHit) => void;
  onClose: () => void;
}

function renderHighlighted(text: string, terms: string[]): React.ReactNode {
  if (!text || terms.length === 0) return text;
  const escaped = terms
    .filter(Boolean)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return text;
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = text.split(regex);
  return parts.map((part, idx) =>
    terms.some((t) => part.toLowerCase() === t.toLowerCase()) ? (
      <mark key={idx} className="project-search-mark">
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const ProjectSearchPanel: React.FC<ProjectSearchPanelProps> = ({
  workspace,
  query,
  onQueryChange,
  onSelectHit,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkTag, setBulkTag] = useState('');
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const { createNote, requestNoteInsert, tagCards } = useWorkspace();

  const hits = useMemo(
    () => searchProject(workspace, query),
    [workspace, query]
  );
  const terms = useMemo(
    () =>
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    [query]
  );

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const excerptHits = hits.filter((h) => h.kind === 'excerpt');
  const ideaHits = hits.filter((h) => h.kind === 'idea');
  const noteHits = hits.filter((h) => h.kind === 'note');

  const orderedHits = [...excerptHits, ...ideaHits, ...noteHits];

  const hitKey = (hit: ProjectSearchHit) => `${hit.kind}:${hit.id}`;
  const selectedHits = orderedHits.filter((h) => selected.has(hitKey(h)));
  const toggleSelected = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const handleBulkExtract = () => {
    if (selectedHits.length === 0) return;
    const html = selectedHits
      .map((hit) => {
        let body = hit.snippet;
        if (hit.kind === 'excerpt') {
          const ex = workspace.excerpts.find((e) => e.id === hit.id);
          if (ex) body = `${ex.text}${ex.comment ? `\n— ${ex.comment}` : ''}`;
        } else if (hit.kind === 'idea') {
          const idea = workspace.ideas.find((i) => i.id === hit.id);
          if (idea) body = idea.text;
        } else {
          const note = workspace.notes.find((n) => n.id === hit.id);
          if (note) body = stripHtmlToText(note.richTextContent || '');
        }
        return `<h3>${escapeHtml(hit.title)}</h3><p>${escapeHtml(body)}</p>`;
      })
      .join('');
    const note = createNote(
      `Search extract — ${query.trim()}`,
      'Search extracts'
    );
    if (!note) {
      setBulkMsg('Could not create an extract note.');
      return;
    }
    requestNoteInsert({ html, noteId: note.id });
    setBulkMsg(`Extracted ${selectedHits.length} result(s) to “${note.title}”.`);
    setSelected(new Set());
  };

  const handleBulkTag = () => {
    const tag = bulkTag.trim();
    if (!tag || selectedHits.length === 0) return;
    const excerptIds = selectedHits
      .filter((h) => h.kind === 'excerpt')
      .map((h) => h.id);
    const ideaIds = selectedHits.filter((h) => h.kind === 'idea').map((h) => h.id);
    const noteCount = selectedHits.length - excerptIds.length - ideaIds.length;
    tagCards(excerptIds, ideaIds, tag);
    setBulkMsg(
      `Tagged ${excerptIds.length + ideaIds.length} card(s) with “${tag}”.` +
        (noteCount > 0 ? ` ${noteCount} note(s) cannot be tagged.` : '')
    );
    setSelected(new Set());
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown' && orderedHits.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % orderedHits.length);
      return;
    }
    if (e.key === 'ArrowUp' && orderedHits.length > 0) {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + orderedHits.length) % orderedHits.length);
      return;
    }
    if (e.key === 'Enter' && orderedHits[activeIndex]) {
      e.preventDefault();
      onSelectHit(orderedHits[activeIndex]);
    }
  };

  let runningIdx = -1;
  const renderGroup = (
    label: string,
    items: ProjectSearchHit[],
    icon: React.ReactNode
  ) => {
    if (items.length === 0) return null;
    return (
      <div className="project-search-group" key={label}>
        <div className="project-search-group-header">
          {icon}
          <span>
            {label} ({items.length})
          </span>
        </div>
        {items.map((hit) => {
          runningIdx += 1;
          const idx = runningIdx;
          const key = hitKey(hit);
          return (
            <div key={key} className="project-search-hit-wrap">
              <input
                type="checkbox"
                className="project-search-check"
                checked={selected.has(key)}
                onChange={() => toggleSelected(key)}
                aria-label={`Select ${hit.title} for bulk actions`}
              />
              <button
                type="button"
                className={`project-search-hit ${idx === activeIndex ? 'active' : ''}`}
                onClick={() => onSelectHit(hit)}
              >
              <div className="project-search-hit-top">
                <span className="project-search-hit-title">
                  {renderHighlighted(hit.title, terms)}
                </span>
                <span className="project-search-hit-sub">{hit.subtitle}</span>
              </div>
              {hit.snippet && (
                <div className="project-search-hit-snippet">
                  {renderHighlighted(hit.snippet, terms)}
                </div>
              )}
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section
      className="project-search-panel"
      aria-label="Find in project"
      onKeyDown={handleKeyDown}
    >
      <div className="project-search-header">
        <Search size={15} className="muted-text" />
        <input
          ref={inputRef}
          type="search"
          className="project-search-input"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search workspace cards and notes…"
          aria-label="Find in project"
        />
        {query.trim() && (
          <span className="text-xs muted-text" style={{ whiteSpace: 'nowrap' }}>
            {orderedHits.length} {orderedHits.length === 1 ? 'result' : 'results'}
          </span>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={onClose}
          aria-label="Close project search"
          title="Close (Esc)"
        >
          <X size={15} />
        </button>
      </div>

      {orderedHits.length > 0 && (
        <div className="bulk-actions-bar">
          <span className="text-xs muted-text">{selected.size} selected</span>
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={selected.size === 0}
            onClick={handleBulkExtract}
          >
            Extract to note
          </button>
          <input
            type="text"
            className="bulk-tag-input"
            value={bulkTag}
            onChange={(e) => setBulkTag(e.target.value)}
            placeholder="Tag"
            aria-label="Tag for selected results"
          />
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={selected.size === 0 || !bulkTag.trim()}
            onClick={handleBulkTag}
          >
            Tag selected
          </button>
          {selected.size > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setSelected(new Set())}
            >
              Clear
            </button>
          )}
        </div>
      )}
      {bulkMsg && (
        <p className="bulk-msg text-xs" role="status">
          {bulkMsg}
        </p>
      )}

      <div className="project-search-body">
        {!query.trim() ? (
          <p className="muted-text text-sm" style={{ padding: '18px 14px' }}>
            Type keywords to search across Workspace cards and Notes in this
            project.
          </p>
        ) : orderedHits.length === 0 ? (
          <p className="muted-text text-sm" style={{ padding: '18px 14px' }}>
            No results match “{query.trim()}” in Workspace or Notes.
          </p>
        ) : (
          <>
            {renderGroup('Excerpts', excerptHits, <Bookmark size={13} />)}
            {renderGroup('Ideas', ideaHits, <Lightbulb size={13} />)}
            {renderGroup('Notes', noteHits, <NotebookPen size={13} />)}
          </>
        )}
      </div>
    </section>
  );
};
