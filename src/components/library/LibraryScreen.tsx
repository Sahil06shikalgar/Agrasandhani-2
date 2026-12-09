import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowDownAZ,
  ArrowUp,
  ArrowUpAZ,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Cloud,
  Copy,
  Download,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Gavel,
  Globe,
  GraduationCap,
  LayoutGrid,
  List,
  LogOut,
  MoveRight,
  PenLine,
  Plus,
  Search,
  Settings,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Folder as FolderType, HighlightColor, Project, ThemeMode } from '../../types/agrasandhani';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { openInAppBrowser } from '../../lib/inAppBrowser';
import { formatRelativeTime } from '../../lib/storage';
import { exportTextFile } from '../../lib/nativeExport';
import { READING_MODES } from '../../lib/themes';
import { ThemeSwitcher } from '../common/ThemeSwitcher';
import { GuidedTour } from '../common/GuidedTour';
import { HOME_TOUR_STEPS } from './homeTourSteps';
import { CasesPanel } from '../cases/CasesPanel';
import { SuccessPage } from '../common/StatusPages';

type SortField = 'lastOpened' | 'name' | 'documents';
type ViewMode = 'grid' | 'list';

interface BannerState {
  type: 'error' | 'info';
  message: string;
}

export const LibraryScreen: React.FC = () => {
  const { user, signOut, updateProfileAndSettings, setSettingsOpen } = useAuth();
  const {
    projects,
    isLoadingProjects,
    projectsError,
    isCloudConfigured,
    refreshProjects,
    createProject,
    renameProject,
    duplicateProject,
    toggleArchiveProject,
    deleteProject,
    openProject,
    importPdfToProject,
    searchAllProjects,
    exportProjectPackage,
    importProjectPackage,
    folders,
    createFolder,
    renameFolder,
    deleteFolder,
    moveProject,
  } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [importSuccess, setImportSuccess] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<
    string | null
  >(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<SortField>('lastOpened');
  const [sortAsc, setSortAsc] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [importTargetProjectId, setImportTargetProjectId] = useState<
    string | null
  >(null);
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('agrasandhani_active_folder_v1') || null;
    } catch {
      return null;
    }
  });
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('agrasandhani_expanded_folders_v1');
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const [folderDraft, setFolderDraft] = useState<{ parentId: string | null; name: string } | null>(null);
  const [editingFolder, setEditingFolder] = useState<{ id: string; name: string } | null>(null);
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);
  const [movePickerProjectId, setMovePickerProjectId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [courtCasesOpenSignal, setCourtCasesOpenSignal] = useState(0);
  const [helpTourOpen, setHelpTourOpen] = useState(false);

  const folderById = new Map(folders.map((f) => [f.id, f]));
  const folderChildren = (parentId: string | null): FolderType[] =>
    folders
      .filter((f) => (f.parentId ?? null) === parentId)
      .sort((a, b) => a.name.localeCompare(b.name));
  const folderSubtreeIds = (rootId: string): Set<string> => {
    const ids = new Set<string>([rootId]);
    const queue = [rootId];
    while (queue.length) {
      const cur = queue.pop()!;
      for (const child of folderChildren(cur)) {
        if (!ids.has(child.id)) {
          ids.add(child.id);
          queue.push(child.id);
        }
      }
    }
    return ids;
  };
  const folderPath = (folderId: string): FolderType[] => {
    const path: FolderType[] = [];
    let cur: FolderType | undefined = folderById.get(folderId);
    const guard = new Set<string>();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      path.unshift(cur);
      cur = cur.parentId ? folderById.get(cur.parentId) : undefined;
    }
    return path;
  };
  const folderDepth = (folderId: string): number => folderPath(folderId).length;
  const folderProjectCount = (folderId: string): number => {
    const ids = folderSubtreeIds(folderId);
    return projects.filter(
      (p) => !p.isArchived && p.folderId && ids.has(p.folderId)
    ).length;
  };
  useEffect(() => {
    const el = breadcrumbRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [activeFolderId]);

  const toggleFolderExpanded = (folderId: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      try {
        localStorage.setItem('agrasandhani_expanded_folders_v1', JSON.stringify([...next]));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const selectFolder = (folderId: string | null) => {
    setActiveFolderId(folderId);
    try {
      if (folderId) localStorage.setItem('agrasandhani_active_folder_v1', folderId);
      else localStorage.removeItem('agrasandhani_active_folder_v1');
    } catch {
      // ignore
    }
  };

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const packageInputRef = useRef<HTMLInputElement | null>(null);
  const breadcrumbRef = useRef<HTMLDivElement | null>(null);

  const showOnboarding = !user?.settings?.onboardingCompleted;

  const activeFolderIdSet = activeFolderId ? folderSubtreeIds(activeFolderId) : null;

  const filteredProjects = projects
    .filter((proj) => {
      if (!!proj.isArchived !== showArchived) return false;
      if (activeFolderIdSet && !(proj.folderId && activeFolderIdSet.has(proj.folderId))) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        proj.title.toLowerCase().includes(q) ||
        proj.description.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'name') {
        cmp = a.title.localeCompare(b.title);
      } else if (sortBy === 'documents') {
        cmp = a.documentCount - b.documentCount;
      } else {
        cmp =
          new Date(a.lastOpenedAt).getTime() -
          new Date(b.lastOpenedAt).getTime();
      }
      return sortAsc ? cmp : -cmp;
    });

  const visibleFolders =
    showArchived || searchQuery.trim() ? [] : folderChildren(activeFolderId ?? null);
  const draftHere =
    !!folderDraft && (folderDraft.parentId ?? null) === (activeFolderId ?? null);
  const activeFolder = activeFolderId ? folderById.get(activeFolderId) : undefined;
  const parentFolder = activeFolder?.parentId ? folderById.get(activeFolder.parentId) : null;

  const globalHits =
    searchQuery.trim().length >= 2 ? searchAllProjects(searchQuery) : [];

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectTitle.trim()) return;
    setIsSavingProject(true);
    try {
      if (editingProject) {
        renameProject(editingProject.id, projectTitle, projectDescription);
        setEditingProject(null);
        setShowProjectModal(false);
      } else {
        const created = await createProject(projectTitle, projectDescription);
        if (activeFolderId) moveProject(created.id, activeFolderId);
        setShowProjectModal(false);
        openProject(created.id);
      }
      setProjectTitle('');
      setProjectDescription('');
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to save project.',
      });
    } finally {
      setIsSavingProject(false);
    }
  };

  const handlePdfFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      let targetId = importTargetProjectId;
      if (!targetId) {
        targetId = (
          await createProject(
            file.name.replace(/\.pdf$/i, ''),
            'Imported PDF research project'
          )
        ).id;
      }
      await importPdfToProject(targetId, file);
      openProject(targetId);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to import PDF.',
      });
    } finally {
      setImportTargetProjectId(null);
    }
  };

  const handlePackageFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const imported = await importProjectPackage(text);
      setImportSuccess({ id: imported.id, title: imported.title });
    } catch (err) {
      setBanner({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Failed to import package.',
      });
    }
  };

  const handleExportProject = async (project: Project) => {
    const pkg = await exportProjectPackage(project.id);
    if (!pkg) return;
    const filename = `${project.title.replace(/[^a-z0-9]/gi, '_')}.agrasandhani.json`;
    await exportTextFile(pkg, filename, 'application/json');
    setBanner({
      type: 'info',
      message: `Prepared shareable package "${filename}" with all PDFs, highlights, cards, and notes.`,
    });
  };

  if (importSuccess) {
    return (
      <SuccessPage
        title="Project imported"
        message={`"${importSuccess.title}" and all its documents, notes, and workspace cards are intact.`}
        primaryLabel="Open project"
        onPrimary={() => {
          const id = importSuccess.id;
          setImportSuccess(null);
          openProject(id);
        }}
        secondaryLabel="Back to library"
        onSecondary={() => setImportSuccess(null)}
      />
    );
  }


  const startNewFolderDraft = () => {
    const parentId = activeFolderId ?? null;
    if (parentId) {
      setExpandedFolderIds((prev) => {
        if (prev.has(parentId)) return prev;
        const next = new Set(prev).add(parentId);
        try {
          localStorage.setItem('agrasandhani_expanded_folders_v1', JSON.stringify([...next]));
        } catch {
          // ignore
        }
        return next;
      });
    }
    setFolderDraft({ parentId, name: '' });
  };

  const commitFolderDraft = () => {
    if (!folderDraft) return;
    const created = createFolder(folderDraft.name, folderDraft.parentId);
    setFolderDraft(null);
    if (created) {
      if (created.parentId) {
        setExpandedFolderIds((prev) => {
          if (prev.has(created.parentId!)) return prev;
          const next = new Set(prev).add(created.parentId!);
          try {
            localStorage.setItem('agrasandhani_expanded_folders_v1', JSON.stringify([...next]));
          } catch {
            // ignore
          }
          return next;
        });
      }
      selectFolder(created.id);
    }
  };

  const folderDropProps = (targetId: string | null) => {
    const dragKey = targetId ?? '__root__';
    return {
      onDragOver: (e: React.DragEvent) => {
        if (e.dataTransfer.types.includes('text/agrasandhani-project')) {
          e.preventDefault();
          setDragOverFolderId(dragKey);
        }
      },
      onDragLeave: () =>
        setDragOverFolderId((cur) => (cur === dragKey ? null : cur)),
      onDrop: (e: React.DragEvent) => {
        const pid = e.dataTransfer.getData('text/agrasandhani-project');
        setDragOverFolderId(null);
        if (pid) {
          e.preventDefault();
          moveProject(pid, targetId);
        }
      },
    };
  };

  const renderFolderActions = (folder: FolderType, iconSize: number) => (
    <>
      <button
        type="button"
        className="icon-btn"
        aria-label={`New subfolder in ${folder.name}`}
        title="New subfolder"
        onClick={() => {
          selectFolder(folder.id);
          setFolderDraft({ parentId: folder.id, name: '' });
        }}
      >
        <Plus size={iconSize} />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Rename folder ${folder.name}`}
        title="Rename folder"
        onClick={() => setEditingFolder({ id: folder.id, name: folder.name })}
      >
        <PenLine size={iconSize} />
      </button>
      <button
        type="button"
        className="icon-btn text-danger"
        aria-label={`Delete folder ${folder.name}`}
        title="Delete folder"
        onClick={() => setConfirmDeleteFolderId(folder.id)}
      >
        <Trash2 size={iconSize} />
      </button>
    </>
  );

  const renderFolderRenameInput = (folder: FolderType) => (
    <input
      type="text"
      className="folder-rename-input"
      value={editingFolder?.name ?? ''}
      aria-label={`Rename ${folder.name}`}
      onChange={(e) => setEditingFolder({ id: folder.id, name: e.target.value })}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && editingFolder) {
          renameFolder(folder.id, editingFolder.name);
          setEditingFolder(null);
        }
        if (e.key === 'Escape') setEditingFolder(null);
      }}
      onBlur={() => {
        if (editingFolder && editingFolder.id === folder.id) {
          renameFolder(folder.id, editingFolder.name);
          setEditingFolder(null);
        }
      }}
      autoFocus
    />
  );

  const renderFolderDraftInput = () => (
    <input
      type="text"
      className="folder-draft-input"
      value={folderDraft?.name ?? ''}
      onChange={(e) => setFolderDraft((d) => (d ? { ...d, name: e.target.value } : d))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commitFolderDraft();
        if (e.key === 'Escape') setFolderDraft(null);
      }}
      placeholder="Folder name"
      aria-label="New folder name"
      autoFocus
    />
  );

  const folderTileMeta = (folder: FolderType) => (
    <>
      <span>
        <FileText size={12} /> {folderProjectCount(folder.id)} projects
      </span>
      <span>
        <Folder size={12} /> {folderChildren(folder.id).length} folders
      </span>
    </>
  );

  const renderFolderTile = (folder: FolderType) => {
    const editing = editingFolder?.id === folder.id;
    return (
      <article
        key={folder.id}
        className={`project-tile folder-tile ${dragOverFolderId === folder.id ? 'drag-over' : ''}`}
        {...folderDropProps(folder.id)}
      >
        <div
          className="project-tile-preview folder-tile-preview"
          role="button"
          tabIndex={0}
          aria-label={`Open folder ${folder.name}`}
          title={folderPath(folder.id).map((s) => s.name).join(' / ')}
          onClick={() => selectFolder(folder.id)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              selectFolder(folder.id);
            }
          }}
        >
          <FolderOpen size={44} className="folder-tile-icon" />
        </div>
        <div className="project-tile-info">
          {editing ? (
            renderFolderRenameInput(folder)
          ) : (
            <button
              type="button"
              className="project-tile-title"
              onClick={() => selectFolder(folder.id)}
            >
              {folder.name}
            </button>
          )}
          <div className="project-tile-meta">{folderTileMeta(folder)}</div>
          <div className="project-tile-actions">{renderFolderActions(folder, 13)}</div>
        </div>
      </article>
    );
  };

  const renderFolderRow = (folder: FolderType) => {
    const editing = editingFolder?.id === folder.id;
    const meta = `${folderProjectCount(folder.id)} projects · ${folderChildren(folder.id).length} folders`;
    return (
      <div
        key={folder.id}
        className={`project-list-row folder-list-row ${dragOverFolderId === folder.id ? 'drag-over' : ''}`}
        {...folderDropProps(folder.id)}
      >
        {editing ? (
          <div className="project-list-main">
            <FolderOpen size={17} className="text-accent" />
            {renderFolderRenameInput(folder)}
          </div>
        ) : (
          <button
            type="button"
            className="project-list-main"
            onClick={() => selectFolder(folder.id)}
            title={folderPath(folder.id).map((s) => s.name).join(' / ')}
          >
            <Folder size={17} className="text-accent" />
            <span className="font-semibold">{folder.name}</span>
            <span className="muted-text text-xs">{meta}</span>
          </button>
        )}
        <div className="inline-flex items-center gap-1">
          {renderFolderActions(folder, 14)}
        </div>
      </div>
    );
  };

  const renderUpTile = () => {
    const targetId = activeFolder?.parentId ?? null;
    const label = parentFolder?.name ?? 'Home';
    return (
      <article
        className={`project-tile folder-tile folder-up-tile ${dragOverFolderId === (targetId ?? '__root__') ? 'drag-over' : ''}`}
        {...folderDropProps(targetId)}
      >
        <div
          className="project-tile-preview folder-tile-preview"
          role="button"
          tabIndex={0}
          aria-label={`Up to ${label}`}
          onClick={() => selectFolder(targetId)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              selectFolder(targetId);
            }
          }}
        >
          <ArrowUp size={44} className="folder-tile-icon" />
        </div>
        <div className="project-tile-info">
          <button
            type="button"
            className="project-tile-title"
            onClick={() => selectFolder(targetId)}
          >
            {label}
          </button>
          <div className="project-tile-meta">
            <span>Up one level</span>
          </div>
        </div>
      </article>
    );
  };

  const renderUpRow = () => {
    const targetId = activeFolder?.parentId ?? null;
    const label = parentFolder?.name ?? 'Home';
    return (
      <div
        className={`project-list-row folder-list-row folder-up-row ${dragOverFolderId === (targetId ?? '__root__') ? 'drag-over' : ''}`}
        {...folderDropProps(targetId)}
      >
        <button
          type="button"
          className="project-list-main"
          onClick={() => selectFolder(targetId)}
        >
          <ArrowUp size={17} className="text-accent" />
          <span className="font-semibold">{label}</span>
          <span className="muted-text text-xs">Up one level</span>
        </button>
      </div>
    );
  };

  const renderFolderDraftTile = () => (
    <article className="project-tile folder-tile folder-draft-tile">
      <div className="project-tile-preview folder-tile-preview">
        <FolderPlus size={44} className="folder-tile-icon text-accent" />
      </div>
      <div className="project-tile-info">
        {renderFolderDraftInput()}
        <div className="project-tile-meta">
          <span>New folder</span>
        </div>
      </div>
    </article>
  );

  const renderFolderDraftListRow = () => (
    <div className="project-list-row folder-list-row folder-draft-row folder-line">
      <div className="project-list-main">
        <FolderPlus size={17} className="text-accent" />
        {renderFolderDraftInput()}
      </div>
    </div>
  );

  const renderMovePickerNode = (folder: FolderType, depth: number): React.ReactNode => (
    <div key={folder.id}>
      <button
        type="button"
        className="folder-picker-row"
        style={{ paddingLeft: 10 + depth * 18 }}
        onClick={() => {
          if (movePickerProjectId) moveProject(movePickerProjectId, folder.id);
          setMovePickerProjectId(null);
        }}
      >
        <Folder size={15} />
        <span>{folder.name}</span>
        <span className="muted-text text-xs">depth {depth + 1}</span>
      </button>
      {folderChildren(folder.id).map((child) => renderMovePickerNode(child, depth + 1))}
    </div>
  );

  return (
    <div className="library-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark brand-mark-sm" aria-hidden="true">
            <span className="brand-mark-letter">a.</span>
          </div>
          <span className="topbar-brand brand-wordmark">Agrasandhani</span>
          <span
            className="sync-pill hide-xs"
            title={
              isCloudConfigured
                ? 'Changes are saved locally and synced to the cloud.'
                : 'Saved locally in this browser only. Cloud sync is not configured.'
            }
          >
            {isCloudConfigured ? <Cloud size={14} /> : <Check size={14} />}
            <span>
              {isCloudConfigured
                ? 'Cloud sync active'
                : 'Local-only · This device'}
            </span>
          </span>
        </div>

        <div className="topbar-right">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={startNewFolderDraft}
            title="New folder"
            aria-label="New folder"
          >
            <FolderPlus size={15} />
            <span className="hide-xs">New Folder</span>
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setEditingProject(null);
              setProjectTitle('');
              setProjectDescription('');
              setShowProjectModal(true);
            }}
            title="New project"
            aria-label="New project"
          >
            <Plus size={15} />
            <span className="hide-xs">New Project</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() =>
              setViewMode((prev) => (prev === 'grid' ? 'list' : 'grid'))
            }
            title={
              viewMode === 'grid'
                ? 'Switch to list view'
                : 'Switch to grid view'
            }
            aria-label="Toggle library view"
          >
            {viewMode === 'grid' ? (
              <List size={18} />
            ) : (
              <LayoutGrid size={18} />
            )}
          </button>

          <button
            type="button"
            className={`icon-btn ${searchOpen ? 'active' : ''}`}
            onClick={() => setSearchOpen((prev) => !prev)}
            title="Search projects, documents, excerpts, and notes"
            aria-label="Search library"
          >
            <Search size={18} />
          </button>

          <span className="toolbar-divider" aria-hidden="true" />

          <button
            type="button"
            className="icon-btn"
            onClick={() =>
              updateProfileAndSettings({
                settings: { onboardingCompleted: !showOnboarding },
              })
            }
            title="Quick Start guide"
            aria-label="Toggle Quick Start guide"
          >
            <CircleHelp size={18} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setHelpTourOpen(true)}
            title="Help: guided tour of the home screen"
            aria-label="Help: guided tour of the home screen"
          >
            <GraduationCap size={18} />
          </button>

          <ThemeSwitcher />

          <button
            type="button"
            className="icon-btn"
            onClick={() => setSettingsOpen(true)}
            title="Settings"
            aria-label="Open settings"
          >
            <Settings size={18} />
          </button>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={signOut}
            aria-label="Sign out"
          >
            <LogOut size={16} />
            <span className="hide-xs">{user?.name}</span>
          </button>
        </div>
      </header>

      <div className="library-layout">
        <aside className="library-rail" aria-label="Open document sources">
          <div className="library-rail-title">Open Document</div>

          <button
            type="button"
            className="rail-action-btn"
            onClick={() => {
              setImportTargetProjectId(null);
              pdfInputRef.current?.click();
            }}
          >
            <div className="rail-icon-box">
              <FolderOpen size={20} />
            </div>
            <span>Device</span>
          </button>

          <button
            type="button"
            className="rail-action-btn"
            onClick={() => {
              void openInAppBrowser();
            }}
          >
            <div className="rail-icon-box">
              <Globe size={20} />
            </div>
            <span>Web Page</span>
          </button>

          <span
            style={{ width: '70%', height: 1, background: 'var(--border)', margin: '2px 0' }}
            aria-hidden="true"
          />

          <button
            type="button"
            className="rail-action-btn"
            onClick={() => packageInputRef.current?.click()}
          >
            <div className="rail-icon-box">
              <Upload size={20} />
            </div>
            <span>Package</span>
          </button>

          <button
            type="button"
            className={`rail-action-btn ${showArchived ? 'active' : ''}`}
            onClick={() => setShowArchived((prev) => !prev)}
          >
            <div className="rail-icon-box">
              <Archive size={20} />
            </div>
            <span>{showArchived ? 'Active' : 'Archived'}</span>
          </button>

          <button
            type="button"
            className="rail-action-btn"
            onClick={() => setCourtCasesOpenSignal((prev) => prev + 1)}
          >
            <div className="rail-icon-box">
              <Gavel size={20} />
            </div>
            <span>Court Cases</span>
          </button>
        </aside>

        <main
          className="library-canvas"
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={(e) => {
            const file = e.dataTransfer.files?.[0];
            if (!file) return;
            e.preventDefault();
            const lower = file.name.toLowerCase();
            void (async () => {
              try {
                if (
                  lower.endsWith('.agrasandhani.json') ||
                  lower.endsWith('.studyspace.json') ||
                  lower.endsWith('.json')
                ) {
                  const text = await file.text();
                  const imported = await importProjectPackage(text);
                  setImportSuccess({ id: imported.id, title: imported.title });
                } else {
                  const target =
                    projects[0] ??
                    (await createProject(
                      file.name.replace(/\.[^.]+$/, '') || 'Imported Research',
                      'Created from dropped PDF'
                    ));
                  await importPdfToProject(target.id, file);
                  setBanner({
                    type: 'info',
                    message: `Imported "${file.name}" into "${target.title}".`,
                  });
                }
              } catch (err) {
                setBanner({
                  type: 'error',
                  message:
                    err instanceof Error ? err.message : 'Failed to import dropped file.',
                });
              }
            })();
          }}
        >
          <input
            ref={pdfInputRef}
            type="file"
            accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            className="sr-only"
            onChange={handlePdfFileChange}
          />
          <input
            ref={packageInputRef}
            type="file"
            accept=".json,.agrasandhani.json,.studyspace.json,application/json"
            className="sr-only"
            onChange={handlePackageFileChange}
          />

          <div className="library-subbar">
            <div className="library-breadcrumb" ref={breadcrumbRef}>
                            {!activeFolderId && !showArchived ? (
                <span className="crumb-current">
                  <FolderOpen size={15} />
                  <span>Home</span>
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    className="crumb-btn"
                    onClick={() => {
                      setShowArchived(false);
                      selectFolder(null);
                    }}
                  >
                    <FolderOpen size={15} />
                    <span>Home</span>
                  </button>
                  {activeFolderId && folderById.has(activeFolderId) ? (
                    <>
                      {folderPath(activeFolderId).map((seg, i, arr) => (
                        <React.Fragment key={seg.id}>
                          <span className="muted-text">/</span>
                          {i < arr.length - 1 ? (
                            <button
                              type="button"
                              className="crumb-btn"
                              onClick={() => selectFolder(seg.id)}
                            >
                              {seg.name}
                            </button>
                          ) : (
                            <span className="crumb-current">{seg.name}</span>
                          )}
                        </React.Fragment>
                      ))}
                    </>
                  ) : (
                    <>
                      <span className="muted-text">/</span>
                      <span className="crumb-current">
                        {showArchived ? 'Archived Projects' : 'Home'}
                      </span>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="library-sort-group">
              <span className="muted-text text-sm hide-xs">Sort by:</span>
              <select
                className="sort-select"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortField)}
                aria-label="Sort projects by"
              >
                <option value="lastOpened">Last Opened</option>
                <option value="name">Name</option>
                <option value="documents">Documents</option>
              </select>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSortAsc((prev) => !prev)}
                title={sortAsc ? 'Ascending' : 'Descending'}
                aria-label="Toggle sort direction"
              >
                {sortAsc ? <ArrowUpAZ size={16} /> : <ArrowDownAZ size={16} />}
              </button>
            </div>
          </div>

          {searchOpen && (
            <div className="library-search-bar">
              <div className="input-with-icon search-input-wrap">
                <Search size={16} />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search across projects, documents, excerpts, and notes…"
                  aria-label="Search library"
                  autoFocus
                />
              </div>
            </div>
          )}


          {showOnboarding && (
            <section className="onboarding-card" aria-label="Quick start guide">
              <div className="onboarding-header">
                <div className="inline-flex items-center gap-2">
                  <CircleHelp size={18} className="text-accent" />
                  <strong>Getting Started with Agrasandhani</strong>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() =>
                    updateProfileAndSettings({
                      settings: { onboardingCompleted: true },
                    })
                  }
                  aria-label="Dismiss guide"
                >
                  <X size={16} />
                </button>
              </div>
              <ol className="onboarding-steps">
                <li>
                  Open the Sample Project below or click{' '}
                  <strong>New Project</strong>.
                </li>
                <li>
                  Import any PDF using <strong>Local PDF</strong> on the left
                  rail.
                </li>
                <li>
                  Highlight text, add comments, or draw freehand ink notes.
                </li>
                <li>
                  Send passages to the <strong>Workspace</strong> as excerpt
                  cards and connect ideas.
                </li>
                <li>
                  Cite excerpts in <strong>Notes</strong>—tap any citation pill
                  to jump back to the PDF page.
                </li>
              </ol>
            </section>
          )}

          {banner && (
            <div
              className={`alert-banner ${banner.type === 'error' ? 'alert-error' : 'alert-info'}`}
              role="alert"
            >
              <span>{banner.message}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setBanner(null)}
                aria-label="Dismiss"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {globalHits.length > 0 && (
            <section
              className="global-search-results"
              aria-label="Search results"
            >
              <h3>Matching Content ({globalHits.length})</h3>
              <div className="global-hits-list">
                {globalHits.map((hit, idx) => (
                  <button
                    key={`${hit.projectId}_${idx}`}
                    type="button"
                    className="global-hit-item"
                    onClick={() => openProject(hit.projectId)}
                  >
                    <span className="badge badge-blue">{hit.kind}</span>
                    <strong>{hit.title}</strong>
                    <span className="muted-text text-xs">
                      {hit.projectTitle}
                      {(() => {
                        const fid = projects.find((p) => p.id === hit.projectId)?.folderId;
                        return fid && folderById.has(fid)
                          ? ` · ${folderPath(fid).map((s) => s.name).join(' / ')}`
                          : '';
                      })()}{' '}
                      — {hit.snippet}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {isLoadingProjects ? (
            <div className="project-tiles-grid" aria-busy="true">
              {[1, 2, 3].map((idx) => (
                <div key={idx} className="project-tile skeleton-card">
                  <div className="project-tile-preview" />
                  <div className="skeleton-line w-60" />
                </div>
              ))}
            </div>
          ) : projectsError ? (
            <div className="empty-state">
              <p className="error-text">{projectsError}</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void refreshProjects()}
              >
                Retry
              </button>
            </div>
          ) : filteredProjects.length === 0 && visibleFolders.length === 0 && !draftHere ? (
            <div className="empty-state">
              <FolderPlus size={38} className="empty-icon" />
              <h2>
                {showArchived
                  ? 'No archived projects'
                  : searchQuery
                    ? 'No matching projects'
                    : activeFolderId
                      ? 'This folder is empty'
                      : 'No research projects yet'}
              </h2>
              <p className="muted-text">
                {showArchived
                  ? 'Archived projects will appear here.'
                  : 'Use Local PDF or New Project on the left to start.'}
              </p>
              {!showArchived && !searchQuery && (
                <div className="inline-flex gap-2">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setImportTargetProjectId(null);
                      pdfInputRef.current?.click();
                    }}
                  >
                    <Upload size={16} />
                    <span>Import PDF</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setShowProjectModal(true)}
                  >
                    <Plus size={16} />
                    <span>Create Project</span>
                  </button>
                </div>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="project-tiles-grid">
              {activeFolderId && folderById.has(activeFolderId) && renderUpTile()}
              {visibleFolders.map((f) => renderFolderTile(f))}
              {draftHere && renderFolderDraftTile()}
              {filteredProjects.map((proj) => (
                <article
                  key={proj.id}
                  className="project-tile"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/agrasandhani-project', proj.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                >
                  <div
                    className="project-tile-preview"
                    onClick={() => openProject(proj.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openProject(proj.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Open ${proj.title}`}
                  >
                    <div className="tile-spaces" aria-hidden="true">
                      <div className="tile-space tile-pdf-space">
                        <div className="mini-line w-80" />
                        <div className="mini-line w-60" />
                        <div className="tile-mark-hl w-90" />
                        <div className="mini-line w-70" />
                        <div className="tile-mark-ink ink-blue w-40" />
                      </div>
                      <div className="tile-space tile-notes-space">
                        <div className="mini-line w-70" />
                        <div className="tile-mark-ink ink-red w-50" />
                        <div className="mini-line w-90" />
                        <div className="tile-mark-ink ink-green w-60" />
                        <div className="mini-line w-40" />
                      </div>
                    </div>
                  </div>

                  <div className="project-tile-info">
                    <button
                      type="button"
                      className="project-tile-title"
                      onClick={() => openProject(proj.id)}
                    >
                      {proj.title}
                    </button>
                    <div className="project-tile-meta">
                      <span>
                        <FileText size={12} /> {proj.documentCount}
                      </span>
                      <span>
                        <Calendar size={12} />{' '}
                        {formatRelativeTime(proj.lastOpenedAt)}
                      </span>
                    </div>
                    <div className="project-tile-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => {
                          setImportTargetProjectId(proj.id);
                          pdfInputRef.current?.click();
                        }}
                        title="Add PDF"
                        aria-label="Add PDF"
                      >
                        <Upload size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => {
                          setEditingProject(proj);
                          setProjectTitle(proj.title);
                          setProjectDescription(proj.description);
                          setShowProjectModal(true);
                        }}
                        title="Rename"
                        aria-label="Rename"
                      >
                        <PenLine size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void duplicateProject(proj.id)}
                        title="Duplicate"
                        aria-label="Duplicate"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void handleExportProject(proj)}
                        title="Share project (.agrasandhani.json)"
                        aria-label="Share project"
                      >
                        <Share2 size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setMovePickerProjectId(proj.id)}
                        title="Move to folder"
                        aria-label={`Move ${proj.title} to folder`}
                      >
                        <MoveRight size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => toggleArchiveProject(proj.id)}
                        title={proj.isArchived ? 'Unarchive' : 'Archive'}
                        aria-label="Archive"
                      >
                        <Archive size={13} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn text-danger"
                        onClick={() => {
                          if (confirmDeleteProjectId === proj.id) {
                            setConfirmDeleteProjectId(null);
                            void deleteProject(proj.id);
                          } else {
                            setConfirmDeleteProjectId(proj.id);
                          }
                        }}
                        title={
                          confirmDeleteProjectId === proj.id
                            ? 'Confirm delete project and all its documents and notes'
                            : 'Delete'
                        }
                        aria-label={
                          confirmDeleteProjectId === proj.id
                            ? 'Confirm delete project'
                            : 'Delete'
                        }
                      >
                        <Trash2 size={13} />
                        {confirmDeleteProjectId === proj.id && (
                          <span>Confirm</span>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="project-list-rows">
              {activeFolderId && folderById.has(activeFolderId) && renderUpRow()}
              {visibleFolders.map((f) => renderFolderRow(f))}
              {draftHere && renderFolderDraftListRow()}
              {filteredProjects.map((proj) => (
                <div
                  key={proj.id}
                  className="project-list-row"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('text/agrasandhani-project', proj.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                >
                  <button
                    type="button"
                    className="project-list-main"
                    onClick={() => openProject(proj.id)}
                  >
                    <FileText size={17} className="text-accent" />
                    <span className="font-semibold">{proj.title}</span>
                    <span className="muted-text text-xs">
                      {proj.documentCount} docs ·{' '}
                      {formatRelativeTime(proj.lastOpenedAt)}
                      {proj.folderId && folderById.has(proj.folderId)
                        ? ` · ${folderPath(proj.folderId).map((s) => s.name).join(' / ')}`
                        : ''}
                    </span>
                  </button>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setMovePickerProjectId(proj.id)}
                      title="Move to folder"
                      aria-label={`Move ${proj.title} to folder`}
                    >
                      <MoveRight size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void handleExportProject(proj)}
                      title="Share project (.agrasandhani.json)"
                      aria-label="Share project"
                    >
                      <Share2 size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void duplicateProject(proj.id)}
                      title="Duplicate"
                    >
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn text-danger"
                      onClick={() => {
                        if (confirmDeleteProjectId === proj.id) {
                          setConfirmDeleteProjectId(null);
                          void deleteProject(proj.id);
                        } else {
                          setConfirmDeleteProjectId(proj.id);
                        }
                      }}
                      title={
                        confirmDeleteProjectId === proj.id
                          ? 'Confirm delete project'
                          : 'Delete'
                      }
                      aria-label={
                        confirmDeleteProjectId === proj.id
                          ? 'Confirm delete project'
                          : 'Delete'
                      }
                    >
                      <Trash2 size={14} />
                      {confirmDeleteProjectId === proj.id && (
                        <span>Confirm</span>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {showProjectModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>{editingProject ? 'Rename Project' : 'Create Project'}</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowProjectModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleProjectSubmit} className="modal-form">
              <label className="field-label">
                <span>Project title</span>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  placeholder="e.g., Constitutional Law Casebook"
                  required
                  autoFocus
                />
              </label>
              <label className="field-label">
                <span>Description (optional)</span>
                <textarea
                  rows={3}
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  placeholder="Research question, course, or case summary…"
                />
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowProjectModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSavingProject || !projectTitle.trim()}
                >
                  {isSavingProject
                    ? 'Saving…'
                    : editingProject
                      ? 'Save Changes'
                      : 'Create Project'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {movePickerProjectId && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setMovePickerProjectId(null)}>
          <div className="modal-card folder-picker-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Move project to folder</h2>
              <button type="button" className="icon-btn" onClick={() => setMovePickerProjectId(null)} aria-label="Close move picker">
                <X size={18} />
              </button>
            </div>
            <div className="folder-picker-list">
              <button
                type="button"
                className="folder-picker-row"
                onClick={() => {
                  moveProject(movePickerProjectId, null);
                  setMovePickerProjectId(null);
                }}
              >
                <FolderOpen size={15} />
                <span>Home (root)</span>
                <span className="muted-text text-xs">depth 0</span>
              </button>
              {folderChildren(null).map((f) => renderMovePickerNode(f, 0))}
              {folders.length === 0 && (
                <p className="muted-text text-xs">No folders yet — create one with New Folder.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmDeleteFolderId && folderById.has(confirmDeleteFolderId) && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setConfirmDeleteFolderId(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Delete folder?</h2>
              <button type="button" className="icon-btn" onClick={() => setConfirmDeleteFolderId(null)} aria-label="Close delete folder confirmation">
                <X size={18} />
              </button>
            </div>
            <p className="muted-text text-sm">
              “{folderById.get(confirmDeleteFolderId)?.name}” will be removed. Its{' '}
              {folderProjectCount(confirmDeleteFolderId)} project(s) and subfolders move up to{' '}
              {folderById.get(confirmDeleteFolderId)?.parentId
                ? `“${folderById.get(folderById.get(confirmDeleteFolderId)!.parentId!)?.name}”`
                : 'Home'}
              . Nothing is deleted.
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmDeleteFolderId(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target = folderById.get(confirmDeleteFolderId);
                  const wasActive =
                    activeFolderId === confirmDeleteFolderId ||
                    (activeFolderId ? folderPath(activeFolderId).some((s) => s.id === confirmDeleteFolderId) : false);
                  deleteFolder(confirmDeleteFolderId);
                  if (wasActive) selectFolder(target?.parentId ?? null);
                  setConfirmDeleteFolderId(null);
                }}
              >
                Move contents up &amp; delete folder
              </button>
            </div>
          </div>
        </div>
      )}

      <CasesPanel
        hideLauncher
        homeMode
        openSignal={courtCasesOpenSignal}
      />

      <GuidedTour
        open={helpTourOpen}
        steps={HOME_TOUR_STEPS}
        onClose={() => setHelpTourOpen(false)}
      />
    </div>
  );
};

export default LibraryScreen;
