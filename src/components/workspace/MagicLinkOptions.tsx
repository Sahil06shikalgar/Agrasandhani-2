import React from 'react';
import { Check, Spline, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  endpointLabel,
  LINK_COLORS,
  LINK_RELATIONS,
  LINK_WIDTH_OPTIONS,
} from '../../lib/links';
import { PaneToolOptionsPortal } from './PaneToolOptionsPortal';

/**
 * Navbar options for the Magic Pencil connection tool. Rendered into the
 * unified navbar's tool-options slot (single fixed row — nothing is added
 * below the navbar) with top portal priority, so connection colour and
 * relation choices replace the current tool options while it is active.
 */
export const MagicLinkOptions: React.FC = () => {
  const {
    magicPencilActive,
    setMagicPencilActive,
    pendingLinkSource,
    linkColor,
    setLinkColor,
    linkWidth,
    setLinkWidth,
    linkRelation,
    setLinkRelation,
    selectedSpaceLinkId,
    updateSpaceLink,
    cancelPendingLink,
  } = useWorkspace();

  if (!magicPencilActive) return null;

  const applyColor = (hex: string) => {
    setLinkColor(hex);
    if (!pendingLinkSource && selectedSpaceLinkId) {
      updateSpaceLink(selectedSpaceLinkId, { color: hex });
    }
  };

  const applyWidth = (width: number) => {
    setLinkWidth(width);
    if (!pendingLinkSource && selectedSpaceLinkId) {
      updateSpaceLink(selectedSpaceLinkId, { width });
    }
  };

  const applyRelation = (relation: string) => {
    setLinkRelation(relation);
    if (!pendingLinkSource && selectedSpaceLinkId) {
      updateSpaceLink(selectedSpaceLinkId, { relation });
    }
  };

  return (
    <PaneToolOptionsPortal priority={10}>
      <div className="pane-tool-options magic-link-options" role="status">
        <span className="pane-tool-options-label inline-flex items-center gap-1">
          <Spline size={14} />
          <span>Magic Pencil</span>
        </span>
        <span className="pane-tool-options-hint">
          {pendingLinkSource
            ? `Linking from ${endpointLabel(pendingLinkSource)} — tap a target`
            : 'Tap or drag from a ★ item to connect'}
        </span>
        {LINK_RELATIONS.map((relation) => (
          <button
            key={relation}
            type="button"
            className={`pane-relation-chip ${linkRelation === relation ? 'active' : ''}`}
            onClick={() => applyRelation(relation)}
            aria-pressed={linkRelation === relation}
            aria-label={`Connection label ${relation}`}
          >
            <span>{relation}</span>
          </button>
        ))}
        <span className="inline-flex items-center gap-1" role="group" aria-label="Connection colour">
          {LINK_COLORS.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`color-dot magic-color-dot ${linkColor === hex ? 'selected' : ''}`}
              style={{ background: hex, width: 16, height: 16 }}
              onClick={() => applyColor(hex)}
              aria-label={`Connection color ${hex}`}
              aria-pressed={linkColor === hex}
            />
          ))}
          <input
            type="color"
            className="magic-color-input"
            value={linkColor}
            onChange={(e) => applyColor(e.target.value)}
            aria-label="Custom connection color"
            title="Custom connection colour"
          />
        </span>
        <span className="inline-flex items-center gap-1" role="group" aria-label="Connection line size">
          {LINK_WIDTH_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              className={`pane-relation-chip ${Math.abs(linkWidth - opt.value) < 0.2 ? 'active' : ''}`}
              onClick={() => applyWidth(opt.value)}
              aria-pressed={Math.abs(linkWidth - opt.value) < 0.2}
              aria-label={opt.title}
              title={opt.title}
              style={{ minWidth: 26, padding: '2px 6px' }}
            >
              <span>{opt.label}</span>
            </button>
          ))}
        </span>
        {pendingLinkSource && (
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={cancelPendingLink}
            aria-label="Cancel pending link"
          >
            <X size={13} />
            <span>Cancel</span>
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-xs"
          onClick={() => {
            cancelPendingLink();
            setMagicPencilActive(false);
          }}
          aria-label="Done with Magic Pencil"
        >
          <Check size={13} />
          <span>Done</span>
        </button>
      </div>
    </PaneToolOptionsPortal>
  );
};
