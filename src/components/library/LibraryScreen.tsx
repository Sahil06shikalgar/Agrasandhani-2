import React, { useRef, useState } from 'react';
import {
  Archive,
  ArrowDownAZ,
  ArrowUpAZ,
  BookOpen,
  Calendar,
  Check,
  CircleHelp,
  Cloud,
  Copy,
  Download,
  FileText,
  FolderOpen,
  FolderPlus,
  Globe,
  LayoutGrid,
  List,
  LogOut,
  PenLine,
  Plus,
  Search,
  Settings,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { HighlightColor, Project, ThemeMode } from '../../types/agrasandhani';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { openInAppBrowser } from '../../lib/inAppBrowser';
import { formatRelativeTime } from '../../lib/storage';
import { exportTextFile } from '../../lib/nativeExport';
import { READING_MODES } from '../../lib/themes';
import { ThemeSwitcher } from '../common/ThemeSwitcher';

type SortField = 'lastOpened' | 'name' | 'documents';
type ViewMode = 'grid' | 'list';

interface BannerState {
  type: 'error' | 'info';
  message: string;
}

export const LibraryScreen: React.FC = () => {
  const { user, signOut, updateProfileAndSettings } = useAuth();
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
  } = useWorkspace();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<SortField>('lastOpened');
  const [sortAsc, setSortAsc] = useState(false);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [profileName, setProfileName] = useState(user?.name ?? '');
  const [projectTitle, setProjectTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [isSavingProject, setIsSavingProject] = useState(false);
  const [importTargetProjectId, setImportTargetProjectId] = useState<
    string | null
  >(null);
  const [banner, setBanner] = useState<BannerState | null>(null);

  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const packageInputRef = useRef<HTMLInputElement | null>(null);

  const showOnboarding = !user?.settings?.onboardingCompleted;

  const filteredProjects = projects
    .filter((proj) => {
      if (!!proj.isArchived !== showArchived) return false;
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
      setBanner({
        type: 'info',
        message: `Imported shared project "${imported.title}" with all documents, notes, and workspace cards intact.`,
      });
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

  return (
    <div className="library-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark brand-mark-sm" aria-hidden="true">
            <BookOpen size={18} />
          </div>
          <span className="topbar-brand">Agrasandhani</span>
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
            className="icon-btn"
            onClick={() => {
              setEditingProject(null);
              setProjectTitle('');
              setProjectDescription('');
              setShowProjectModal(true);
            }}
            title="New project"
            aria-label="New project"
          >
            <FolderPlus size={18} />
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

          <ThemeSwitcher />

          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setProfileName(user?.name ?? '');
              setShowSettingsModal(true);
            }}
            title="Account settings"
            aria-label="Account settings"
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
            style={{
              width: '70%',
              height: 1,
              background: 'var(--border)',
              margin: '2px 0',
            }}
            aria-hidden="true"
          />

          <button
            type="button"
            className="rail-action-btn"
            onClick={() => {
              setEditingProject(null);
              setProjectTitle('');
              setProjectDescription('');
              setShowProjectModal(true);
            }}
          >
            <div className="rail-icon-box">
              <Plus size={20} />
            </div>
            <span>New Project</span>
          </button>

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
                  setBanner({
                    type: 'info',
                    message: `Imported shared project "${imported.title}".`,
                  });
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
            <div className="library-breadcrumb">
              <button
                type="button"
                className={`crumb-btn ${showArchived ? '' : 'active'}`}
                onClick={() => setShowArchived(false)}
              >
                <FolderOpen size={15} />
                <span>Home</span>
              </button>
              <span className="muted-text">/</span>
              <span className="crumb-current">
                {showArchived ? 'Archived Projects' : 'All Projects'}
              </span>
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
                      {hit.projectTitle} — {hit.snippet}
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
          ) : filteredProjects.length === 0 ? (
            <div className="empty-state">
              <FolderPlus size={38} className="empty-icon" />
              <h2>
                {showArchived
                  ? 'No archived projects'
                  : searchQuery
                    ? 'No matching projects'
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
              {filteredProjects.map((proj) => (
                <article key={proj.id} className="project-tile">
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
                    <div className="tile-mini-doc">
                      <div className="mini-line w-80" />
                      <div className="mini-line w-60" />
                      <div className="mini-hl" />
                      <div className="mini-line w-90" />
                      <div className="mini-line w-40" />
                    </div>
                    <div className="tile-mini-ws">
                      <div className="mini-card mini-card-blue" />
                      <div className="mini-card mini-card-yellow" />
                    </div>
                    {proj.isSample && (
                      <span className="tile-sample-badge">Example</span>
                    )}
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
                          if (
                            window.confirm(
                              `Delete "${proj.title}" and all its documents and notes?`
                            )
                          ) {
                            void deleteProject(proj.id);
                          }
                        }}
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="project-list-rows">
              {filteredProjects.map((proj) => (
                <div key={proj.id} className="project-list-row">
                  <button
                    type="button"
                    className="project-list-main"
                    onClick={() => openProject(proj.id)}
                  >
                    <FileText size={17} className="text-accent" />
                    <span className="font-semibold">{proj.title}</span>
                    {proj.isSample && (
                      <span className="badge badge-blue">Example</span>
                    )}
                    <span className="muted-text text-xs">
                      {proj.documentCount} docs ·{' '}
                      {formatRelativeTime(proj.lastOpenedAt)}
                    </span>
                  </button>
                  <div className="inline-flex items-center gap-1">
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
                        if (window.confirm(`Delete "${proj.title}"?`)) {
                          void deleteProject(proj.id);
                        }
                      }}
                      title="Delete"
                    >
                      <Trash2 size={14} />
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

      {showSettingsModal && user && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Account Settings</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-form">
              <label className="field-label">
                <span>Display name</span>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                />
              </label>
              <label className="field-label">
                <span>Reading mode theme</span>
                <select
                  value={user.settings.theme}
                  onChange={(e) =>
                    updateProfileAndSettings({
                      settings: { theme: e.target.value as ThemeMode },
                    })
                  }
                >
                  {READING_MODES.map((mode) => (
                    <option key={mode.id} value={mode.id}>
                      {mode.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                <span>Default highlight color</span>
                <select
                  value={user.settings.defaultHighlightColor}
                  onChange={(e) =>
                    updateProfileAndSettings({
                      settings: {
                        defaultHighlightColor: e.target.value as HighlightColor,
                      },
                    })
                  }
                >
                  <option value="yellow">Yellow</option>
                  <option value="blue">Blue</option>
                  <option value="green">Green</option>
                  <option value="pink">Pink</option>
                </select>
              </label>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    updateProfileAndSettings({
                      name: profileName.trim() || user.name,
                    });
                    setShowSettingsModal(false);
                  }}
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LibraryScreen;
