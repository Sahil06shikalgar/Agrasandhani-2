import React from 'react';
import {
  Check,
  CloudOff,
  LayoutGrid,
  LoaderCircle,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  History,
  Search,
  ZoomIn,
  ZoomOut,
  Settings,
  Share2,
  Spline,
} from 'lucide-react';
import { ThemeSwitcher } from '../common/ThemeSwitcher';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import type { ZoomSpace } from '../../lib/zoomBridge';
import type { DesktopRightTab } from '../../types/agrasandhani';

export interface RightPaneNavProps {
  cardsCount: number;
  notesCount: number;
  activeTab: DesktopRightTab;
  searchOpen: boolean;
  onSelectWorkspace: () => void;
  onSelectNotes: () => void;
  onToggleSearch: () => void;
  onOpenChronology?: () => void;
  onShareProject: () => void;
  pdfPaneCollapsed?: boolean;
  onTogglePdfPane?: () => void;
  zoomSpace?: ZoomSpace;
  zoomPercent?: number;
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onZoomReset?: () => void;
  linksCount?: number;
  onOpenLinks?: () => void;
}

export const RightPaneNav: React.FC<RightPaneNavProps> = ({
  cardsCount,
  notesCount,
  activeTab,
  searchOpen,
  onSelectWorkspace,
  onSelectNotes,
  onToggleSearch,
  onOpenChronology,
  onShareProject,
  pdfPaneCollapsed,
  onTogglePdfPane,
  zoomSpace,
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  linksCount = 0,
  onOpenLinks,
}) => {
  const { lastSavedAt, syncState } = useWorkspace();
  const { setSettingsOpen } = useAuth();
  const savedLabel =
    syncState === 'saving'
      ? 'Saving…'
      : syncState === 'error'
        ? 'Save failed'
        : lastSavedAt
          ? `Saved ${new Date(lastSavedAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}`
          : 'Autosaved locally';

  return (
    <div className="unified-navbar-right" role="navigation" aria-label="Workspace navigation">
      <div className="right-pane-tab-group">
        <button
          type="button"
          aria-pressed={activeTab === 'workspace' && !searchOpen}
          aria-label={`Workspace Cards (${cardsCount})`}
          className={`right-pane-tab ${activeTab === 'workspace' && !searchOpen ? 'active' : ''}`}
          onClick={onSelectWorkspace}
        >
          <LayoutGrid size={15} />
          <span>Workspace ({cardsCount})</span>
        </button>
        <button
          type="button"
          aria-pressed={activeTab === 'notes' && !searchOpen}
          aria-label={`Notes (${notesCount})`}
          className={`right-pane-tab ${activeTab === 'notes' && !searchOpen ? 'active' : ''}`}
          onClick={onSelectNotes}
        >
          <NotebookPen size={15} />
          <span>Notes ({notesCount})</span>
        </button>
      </div>

      <div className="right-pane-actions">
        {onOpenLinks && (
          <button
            type="button"
            className="icon-btn link-manager-btn"
            onClick={onOpenLinks}
            title={`Connections (${linksCount})`}
            aria-label={`Open connections (${linksCount})`}
          >
            <Spline size={15} />
            {linksCount > 0 && <span className="link-count-badge">{linksCount}</span>}
          </button>
        )}
        <button
          type="button"
          className={`icon-btn ${searchOpen ? 'active' : ''}`}
          onClick={onToggleSearch}
          title="Find in Workspace & Notes (Cmd/Ctrl+K)"
          aria-label="Find in project"
          aria-expanded={searchOpen}
        >
          <Search size={15} />
        </button>
        {onOpenChronology && (
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenChronology}
            title="Chronology — dated events across cards and notes"
            aria-label="Open chronology timeline"
          >
            <History size={15} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={onShareProject}
          title="Share full project (.agrasandhani.json)"
          aria-label="Share project"
        >
          <Share2 size={15} />
        </button>
        <span
          className="saved-indicator"
          role="status"
          aria-live="polite"
          title={
            lastSavedAt
              ? `Last saved ${new Date(lastSavedAt).toLocaleString()}`
              : 'Autosave is on — edits are protected against sudden close'
          }
        >
          {syncState === 'saving' ? (
            <LoaderCircle size={15} className="spin" aria-hidden="true" />
          ) : syncState === 'error' ? (
            <CloudOff size={15} aria-hidden="true" />
          ) : (
            <Check size={15} aria-hidden="true" />
          )}
          <span className="sr-only">{savedLabel}</span>
        </span>
        {zoomSpace && onZoomIn && onZoomOut && (
          <span className="navbar-zoom-group" role="group" aria-label={`Zoom ${zoomSpace}`}>
            <span className="navbar-zoom-label">
              {zoomSpace === 'pdf' ? 'PDF' : zoomSpace === 'notes' ? 'Notes' : 'Canvas'}
              {typeof zoomPercent === 'number' ? ` ${zoomPercent}%` : ''}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={onZoomOut}
              title={`Zoom out (${zoomSpace})`}
              aria-label={`Zoom out ${zoomSpace}`}
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onZoomReset}
              title={`Reset zoom (${zoomSpace})`}
              aria-label={`Reset zoom ${zoomSpace}`}
            >
              <RotateCcw size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={onZoomIn}
              title={`Zoom in (${zoomSpace})`}
              aria-label={`Zoom in ${zoomSpace}`}
            >
              <ZoomIn size={15} />
            </button>
          </span>
        )}
        {pdfPaneCollapsed !== undefined && onTogglePdfPane && (
          <button
            type="button"
            className={`icon-btn ${pdfPaneCollapsed ? 'active' : ''}`}
            onClick={onTogglePdfPane}
            aria-pressed={pdfPaneCollapsed}
            aria-expanded={!pdfPaneCollapsed}
            title={pdfPaneCollapsed ? 'Show PDF viewer' : 'Hide PDF viewer'}
            aria-label={pdfPaneCollapsed ? 'Show PDF viewer' : 'Hide PDF viewer'}
          >
            {pdfPaneCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={() => setSettingsOpen(true)}
          title="Settings"
          aria-label="Open settings"
        >
          <Settings size={15} />
        </button>
        <ThemeSwitcher compact />
      </div>
    </div>
  );
};
