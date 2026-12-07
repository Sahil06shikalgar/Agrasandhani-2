import React from 'react';
import { LayoutGrid, Search, Share2 } from 'lucide-react';
import { ThemeSwitcher } from '../common/ThemeSwitcher';

export interface RightPaneNavProps {
  cardsCount: number;
  searchOpen: boolean;
  onSelectWorkspace: () => void;
  onToggleSearch: () => void;
  onShareProject: () => void;
}

export const RightPaneNav: React.FC<RightPaneNavProps> = ({
  cardsCount,
  searchOpen,
  onSelectWorkspace,
  onToggleSearch,
  onShareProject,
}) => {
  return (
    <div className="right-pane-tabs" role="navigation" aria-label="Workspace navigation">
      <div className="right-pane-tab-group">
        <button
          type="button"
          aria-pressed={!searchOpen}
          aria-label={`Workspace Cards (${cardsCount})`}
          className={`right-pane-tab ${!searchOpen ? 'active' : ''}`}
          onClick={onSelectWorkspace}
        >
          <LayoutGrid size={15} />
          <span>Workspace ({cardsCount})</span>
        </button>
      </div>

      <div className="right-pane-actions">
        <button
          type="button"
          className={`icon-btn ${searchOpen ? 'active' : ''}`}
          onClick={onToggleSearch}
          title="Find in workspace (Cmd/Ctrl+K)"
          aria-label="Find in project"
          aria-expanded={searchOpen}
        >
          <Search size={15} />
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onShareProject}
          title="Share full project (.agrasandhani.json)"
          aria-label="Share project"
        >
          <Share2 size={15} />
        </button>
        <ThemeSwitcher compact />
      </div>
    </div>
  );
};
