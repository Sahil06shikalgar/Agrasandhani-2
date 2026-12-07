import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, Lightbulb, Search, X } from 'lucide-react';
import type { WorkspaceData } from '../../types/agrasandhani';
import { searchProject, type ProjectSearchHit } from '../../lib/projectSearch';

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

  const hits = useMemo(
    () => searchProject(workspace, query).filter((h) => h.kind !== 'note'),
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

  const orderedHits = [...excerptHits, ...ideaHits];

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
          return (
            <button
              key={`${hit.kind}_${hit.id}`}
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
          placeholder="Find in workspace excerpts and ideas…"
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

      <div className="project-search-body">
        {!query.trim() ? (
          <p className="muted-text text-sm" style={{ padding: '18px 14px' }}>
            Type keywords to search across all excerpt cards and note cards in your
            workspace.
          </p>
        ) : orderedHits.length === 0 ? (
          <p className="muted-text text-sm" style={{ padding: '18px 14px' }}>
            No workspace cards match “{query.trim()}”.
          </p>
        ) : (
          <>
            {renderGroup('Excerpts', excerptHits, <Bookmark size={13} />)}
            {renderGroup('Ideas', ideaHits, <Lightbulb size={13} />)}
          </>
        )}
      </div>
    </section>
  );
};
