import React from 'react';
import { ArrowRight, Spline, Star, Trash2, Wrench, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { endpointLabel, LINK_RELATIONS } from '../../lib/links';
import type { SpaceLink } from '../../types/agrasandhani';

export interface LinkManagerProps {
  onClose: () => void;
}

export const LinkManager: React.FC<LinkManagerProps> = ({ onClose }) => {
  const {
    activeWorkspace,
    openEndpoint,
    updateSpaceLink,
    deleteSpaceLink,
    beginRelink,
    setSelectedSpaceLinkId,
    selectedSpaceLinkId,
  } = useWorkspace();

  const links = activeWorkspace?.links ?? [];

  const endpointButton = (link: SpaceLink, side: 'source' | 'target') => {
    const endpoint = side === 'source' ? link.source : link.target;
    return (
      <button
        type="button"
        className="btn btn-ghost btn-xs"
        onClick={() => {
          setSelectedSpaceLinkId(link.id);
          openEndpoint(endpoint);
          onClose();
        }}
        aria-label={`Open ${side}: ${endpointLabel(endpoint)}`}
      >
        {endpointLabel(endpoint)}
      </button>
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Connection manager">
      <div className="modal-card link-manager-card">
        <div className="modal-header">
          <h2 className="inline-flex items-center gap-2" style={{ margin: 0 }}>
            <Spline size={18} />
            <span>Connections ({links.length})</span>
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close connection manager"
          >
            <X size={18} />
          </button>
        </div>

        {links.length === 0 ? (
          <p className="muted-text text-sm" style={{ margin: 0 }}>
            No connections yet. Activate Magic Pencil in PDF, Workspace, or
            Notes and tap a ★ item to start one.
          </p>
        ) : (
          <div className="link-manager-list">
            {links.map((link) => (
              <div
                key={link.id}
                className={`link-manager-row ${selectedSpaceLinkId === link.id ? 'selected' : ''}`}
                onPointerDown={() => setSelectedSpaceLinkId(link.id)}
              >
                <span className="inline-flex items-center gap-2">
                  <Star
                    size={16}
                    className="link-manager-star"
                    style={{ color: link.color, fill: link.color }}
                    aria-hidden="true"
                  />
                  {endpointButton(link, 'source')}
                  <ArrowRight size={13} aria-hidden="true" />
                  {endpointButton(link, 'target')}
                </span>
                <span className="inline-flex items-center gap-2">
                  <select
                    className="relation-select"
                    value={link.relation}
                    onChange={(e) => updateSpaceLink(link.id, { relation: e.target.value })}
                    aria-label={`Relation for connection from ${endpointLabel(link.source)}`}
                  >
                    {LINK_RELATIONS.map((relation) => (
                      <option key={relation} value={relation}>
                        {relation}
                      </option>
                    ))}
                  </select>
                  <input
                    type="color"
                    className="magic-color-input"
                    value={link.color}
                    onChange={(e) => updateSpaceLink(link.id, { color: e.target.value })}
                    aria-label={`Recolor connection from ${endpointLabel(link.source)}`}
                    title="Connection colour"
                  />
                  {link.status === 'broken' ? (
                    <>
                      <span className="badge badge-broken">Broken</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-xs"
                        onClick={() => {
                          beginRelink(link);
                          onClose();
                        }}
                        aria-label={`Repair connection from ${endpointLabel(link.source)}`}
                      >
                        <Wrench size={13} />
                        <span>Repair</span>
                      </button>
                    </>
                  ) : (
                    <span className="badge badge-blue">Alive</span>
                  )}
                  <button
                    type="button"
                    className="icon-btn text-danger"
                    onClick={() => deleteSpaceLink(link.id)}
                    aria-label={`Delete connection from ${endpointLabel(link.source)}`}
                    title="Delete connection"
                  >
                    <Trash2 size={14} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
