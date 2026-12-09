import React, { useMemo } from 'react';
import { History, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { buildChronology, type ChronologyEvent } from '../../lib/chronology';

export interface ChronologyPanelProps {
  onClose: () => void;
}

function formatEventDate(event: ChronologyEvent): string {
  const [y, m, d] = event.dateISO.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  if (Number.isNaN(date.getTime())) return event.matchedText;
  const formatted = date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  return event.precision === 'day'
    ? formatted
    : `${formatted} (${event.matchedText})`;
}

/**
 * Rule-based chronology (LiquidText AI-suite parity, no AI): every dated
 * mention across excerpts, idea cards, and notes, oldest first. Tapping an
 * event jumps back to its source.
 */
export const ChronologyPanel: React.FC<ChronologyPanelProps> = ({ onClose }) => {
  const {
    activeWorkspace,
    jumpToLocation,
    setActiveNoteId,
    setDesktopRightTab,
    setMobileTab,
  } = useWorkspace();
  const events = useMemo(
    () => (activeWorkspace ? buildChronology(activeWorkspace) : []),
    [activeWorkspace]
  );

  const handleJump = (event: ChronologyEvent) => {
    const { source } = event;
    if (source.kind === 'excerpt' && source.documentId && source.pageNumber) {
      jumpToLocation(source.documentId, source.pageNumber);
      setMobileTab('document');
    } else if (source.kind === 'note') {
      setActiveNoteId(source.id);
      setDesktopRightTab('notes');
      setMobileTab('notes');
    } else {
      setDesktopRightTab('workspace');
      setMobileTab('workspace');
    }
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Chronology timeline"
      onClick={onClose}
    >
      <div
        className="modal-card chronology-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2>
            <History size={18} /> Chronology ({events.length})
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close chronology"
          >
            <X size={18} />
          </button>
        </div>
        <p className="muted-text text-xs">
          Dated mentions across excerpts, cards, and notes — tap one to jump
          to its source.
        </p>
        {events.length === 0 ? (
          <p className="muted-text text-sm">
            No dates found yet. Dates in excerpts (e.g. 12 Jan 2024,
            2024-01-12, 12/01/2024) will appear here.
          </p>
        ) : (
          <div className="chronology-list">
            {events.map((event, idx) => (
              <button
                key={`${event.source.kind}:${event.source.id}:${event.dateISO}:${idx}`}
                type="button"
                className="chronology-event"
                onClick={() => handleJump(event)}
              >
                <span className="chronology-date">
                  {formatEventDate(event)} · {event.source.title}
                </span>
                <span className="chronology-snippet">{event.snippet}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
