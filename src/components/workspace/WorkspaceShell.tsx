import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Download,
  FileText,
  House,
  LayoutGrid,
  NotebookPen,
  PanelRightClose,
  PanelRightOpen,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  dispatchZoomAction,
  SPACE_FOCUS_EVENT,
  ZOOM_CHANGED_EVENT,
  type ZoomSpace,
} from '../../lib/zoomBridge';
import { useWorkspace } from '../../context/WorkspaceContext';
import { exportTextFile } from '../../lib/nativeExport';
import type { ProjectSearchHit } from '../../lib/projectSearch';
import { LAYOUT_PREFIX } from '../../lib/storage';
import type { CollaboratorRole } from '../../types/agrasandhani';
import { PdfReader } from '../reader/PdfReader';
import { WorkspaceCanvas } from './WorkspaceCanvas';
import { RightPaneNav } from './RightPaneNav';
import { ProjectSearchPanel } from './ProjectSearchPanel';
import { ChronologyPanel } from './ChronologyPanel';
import { PdfStudioModal } from '../studio/PdfStudioModal';
import { NoteEditor } from '../notes/NoteEditor';
import { ActsPanel } from '../acts/ActsPanel';
import { CasesPanel } from '../cases/CasesPanel';
import { MagicLinkOptions } from './MagicLinkOptions';
import { LinkManager } from './LinkManager';

/**
 * Main Workspace shell orchestrating the split PDF Reader + Workspace/Notes panes on tablets/desktop,
 * single-pane bottom-bar navigation on compact screens, PDF Studio modal, and Export/Share modals.
 */
export const WorkspaceShell: React.FC = () => {
  const { user, settings, setSettingsOpen } = useAuth();
  const {
    activeWorkspace,
    closeProject,
    jumpTarget,
    isCloudConfigured,
    mobileTab,
    setMobileTab,
    desktopRightTab,
    setDesktopRightTab,
    setActiveNoteId,
    studioOpenRequest,
    setStudioOpenRequest,
    studioInitialTab,
    exportProjectPackage,
    inviteCollaborator,
    removeCollaborator,
    toggleReadOnlyShare,
    recordExport,
  } = useWorkspace();

  const shellRef = useRef<HTMLDivElement | null>(null);
  const [layoutMode, setLayoutMode] = useState<'phone' | 'compact-tablet' | 'split'>(() => {
    if (typeof window === 'undefined') return 'split';
    if (window.innerWidth < 560) return 'phone';
    if (window.innerWidth < 900) return 'compact-tablet';
    return 'split';
  });
  const [compactRightOpen, setCompactRightOpen] = useState(false);
  const [headerMoreOpen, setHeaderMoreOpen] = useState(false);
  const [splitLeftPercent, setSplitLeftPercent] = useState(() =>
    Math.min(72, Math.max(24, settings.defaultSplitPercent ?? 42))
  );
  const [pdfPaneCollapsed, setPdfPaneCollapsed] = useState(false);
  const [activeSpace, setActiveSpace] = useState<ZoomSpace>('workspace');
  const [zoomPercents, setZoomPercents] = useState<Record<ZoomSpace, number>>({
    pdf: 100,
    workspace: 100,
    notes: 100,
  });

  useEffect(() => {
    const onFocus = (event: Event) => {
      const space = (event as CustomEvent<{ space?: ZoomSpace }>).detail?.space;
      if (space) setActiveSpace(space);
    };
    const onChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ space?: ZoomSpace; percent?: number }>).detail;
      if (detail?.space && typeof detail.percent === 'number') {
        setZoomPercents((prev) => ({ ...prev, [detail.space as ZoomSpace]: detail.percent as number }));
      }
    };
    window.addEventListener(SPACE_FOCUS_EVENT, onFocus);
    window.addEventListener(ZOOM_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener(SPACE_FOCUS_EVENT, onFocus);
      window.removeEventListener(ZOOM_CHANGED_EVENT, onChanged);
    };
  }, []);
  const [isResizingSplit, setIsResizingSplit] = useState(false);
  const splitWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const splitLeftPaneRef = useRef<HTMLDivElement | null>(null);
  const splitRightPaneRef = useRef<HTMLDivElement | null>(null);
  const resizerPointerIdRef = useRef<number | null>(null);
  const resizerStartPctRef = useRef<number>(50);
  const splitPreviewPctRef = useRef(52);
  const splitRafRef = useRef<number | null>(null);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showStudioModal, setShowStudioModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<CollaboratorRole>('viewer');
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showChronology, setShowChronology] = useState(false);
  const [linkManagerOpen, setLinkManagerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [focusCardRequest, setFocusCardRequest] = useState<{
    cardId: string;
    token: number;
  } | null>(null);

  const projectId = activeWorkspace?.project.id;

  useEffect(() => {
    if (jumpTarget) setPdfPaneCollapsed(false);
  }, [jumpTarget]);

  useEffect(() => {
    const expand = () => setPdfPaneCollapsed(false);
    window.addEventListener('agrasandhani:add-act-excerpt', expand);
    return () => window.removeEventListener('agrasandhani:add-act-excerpt', expand);
  }, []);

  const defaultSplitPercent = Math.min(
    72,
    Math.max(24, settings.defaultSplitPercent ?? 42)
  );

  // P3: Restore & persist split ratio and right-pane tab per project
  useEffect(() => {
    if (!projectId) return;
    try {
      const raw = localStorage.getItem(`${LAYOUT_PREFIX}${projectId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          splitLeftPercent?: number;
          desktopRightTab?: 'workspace' | 'notes';
          pdfPaneCollapsed?: boolean;
        };
        setPdfPaneCollapsed(parsed.pdfPaneCollapsed === true);
        if (
          typeof parsed.splitLeftPercent === 'number' &&
          parsed.splitLeftPercent >= 24 &&
          parsed.splitLeftPercent <= 72
        ) {
          setSplitLeftPercent(parsed.splitLeftPercent);
        } else {
          setSplitLeftPercent(defaultSplitPercent);
        }
        if (
          parsed.desktopRightTab === 'workspace' ||
          parsed.desktopRightTab === 'notes'
        ) {
          setDesktopRightTab(parsed.desktopRightTab);
        }
      } else {
        setSplitLeftPercent(defaultSplitPercent);
        if (settings.defaultRightTab === 'workspace' || settings.defaultRightTab === 'notes') {
          setDesktopRightTab(settings.defaultRightTab);
        }
      }
    } catch {
      setSplitLeftPercent(defaultSplitPercent);
    }
  }, [projectId, setDesktopRightTab, defaultSplitPercent, settings.defaultRightTab]);

  useEffect(() => {
    if (!projectId) return;
    try {
      localStorage.setItem(
        `${LAYOUT_PREFIX}${projectId}`,
        JSON.stringify({ splitLeftPercent, desktopRightTab, pdfPaneCollapsed })
      );
    } catch {
      // Ignore storage errors
    }
  }, [projectId, splitLeftPercent, desktopRightTab, pdfPaneCollapsed]);

  useEffect(() => {
    if (studioOpenRequest) {
      setShowStudioModal(true);
      setStudioOpenRequest(false);
    }
  }, [studioOpenRequest, setStudioOpenRequest]);

  // P0 #5: Breakpoint on the shell's container width (ResizeObserver) instead of window.innerWidth
  useEffect(() => {
    const el = shellRef.current;
    const updateFromWidth = (width: number) => {
      const effectiveWidth = width > 0 ? width : window.innerWidth;
      if (effectiveWidth < 560) setLayoutMode('phone');
      else if (effectiveWidth < 900) setLayoutMode('compact-tablet');
      else setLayoutMode('split');
    };
    if (el && typeof ResizeObserver !== 'undefined') {
      updateFromWidth(el.clientWidth || window.innerWidth);
      const observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width ?? window.innerWidth;
        updateFromWidth(width);
      });
      observer.observe(el);
      return () => observer.disconnect();
    }
    const onResize = () => updateFromWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"]')
      );
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (isEditable) return;
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        if (layoutMode === 'phone') setMobileTab('workspace');
        if (layoutMode === 'compact-tablet') setCompactRightOpen(true);
      } else if (e.key === 'Escape' && searchOpen && !isEditable) {
        e.preventDefault();
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, layoutMode, setMobileTab]);

  useEffect(() => {
    if (!headerMoreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('.header-more-wrap')) {
        setHeaderMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeaderMoreOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [headerMoreOpen]);

  useEffect(() => {
    splitPreviewPctRef.current = splitLeftPercent;
  }, [splitLeftPercent]);

  const applySplitPreview = (pct: number) => {
    const clamped = Math.min(72, Math.max(24, pct));
    splitPreviewPctRef.current = clamped;
    if (splitLeftPaneRef.current && splitRightPaneRef.current) {
      splitLeftPaneRef.current.style.width = `${clamped}%`;
      splitRightPaneRef.current.style.width = `${100 - clamped}%`;
    }
  };

  useEffect(() => {
    return () => {
      if (splitRafRef.current !== null) {
        window.cancelAnimationFrame(splitRafRef.current);
      }
    };
  }, []);

  if (!activeWorkspace) return null;
  void user?.settings?.theme;

  const buildHtmlReport = () => {
    const excerptsHtml = activeWorkspace.excerpts
      .map(
        (ex) => `<div style="border-left:3px solid #2563eb;padding:6px 12px;margin:8px 0;">
            <div style="font-size:12px;color:#64748b;"><strong>${ex.documentTitle}</strong> · Page ${ex.pageNumber}</div>
            <blockquote style="margin:4px 0;">“${ex.text}”</blockquote>
            ${ex.comment ? `<div style="font-size:12px;">Note: ${ex.comment}</div>` : ''}
          </div>`
      )
      .join('');

    const notesHtml = activeWorkspace.notes
      .map(
        (note) =>
          `<section style="margin-top:18px;"><h2>${note.title}</h2>${note.richTextContent}</section>`
      )
      .join('');

    return `<!doctype html><html><head><meta charset="utf-8"><title>${activeWorkspace.project.title}</title>
      <style>body{font-family:Segoe UI,Arial,sans-serif;max-width:780px;margin:32px auto;color:#111827;line-height:1.55;}
      h1,h2{color:#0f172a;} .excerpt-link-pill{background:#eff6ff;color:#2563eb;border:1px solid #bfdbfe;border-radius:12px;padding:1px 8px;font-size:12px;}</style>
      </head><body><h1>${activeWorkspace.project.title}</h1>
      <p>${activeWorkspace.project.description}</p>
      <h2>Notes</h2>${notesHtml}
      <h2>Collected Excerpts (${activeWorkspace.excerpts.length})</h2>${excerptsHtml}
      </body></html>`;
  };

  const safeProjectFilename = activeWorkspace.project.title.replace(
    /[^a-z0-9]/gi,
    '_'
  );

  const handleExport = async (kind: 'pdf-print' | 'doc' | 'md' | 'package') => {
    setExportMessage('Preparing export…');
    try {
      const provenance =
        settings.embedProvenance && user
          ? (await import('../../lib/provenance')).buildProvenanceBlock({
              user,
              mode: settings.provenanceIdMode ?? 'hash',
              appName: settings.displayName,
            })
          : null;
      const { provenanceHtmlComment, provenanceMetaTag } = provenance
        ? await import('../../lib/provenance')
        : { provenanceHtmlComment: () => '', provenanceMetaTag: () => '' };
      if (kind === 'pdf-print') {
        const win = window.open('', '_blank');
        if (!win) {
          throw new Error('Pop-up blocked. Allow pop-ups to print/save PDF.');
        }
        const html = buildHtmlReport();
        win.document.write(
          provenance
            ? html.replace('</head>', `${provenanceMetaTag(provenance)}</head>`)
            : html
        );
        win.document.close();
        win.focus();
        win.print();
        setExportMessage('Print / Save as PDF dialog opened.');
        return;
      }

      if (kind === 'doc') {
        await exportTextFile(
          provenance ? `${provenanceHtmlComment(provenance)}\n${buildHtmlReport()}` : buildHtmlReport(),
          `${safeProjectFilename}.doc`,
          'application/msword'
        );
        setExportMessage('Exported Word-compatible .doc file.');
        return;
      }

      if (kind === 'md') {
        const lines = [
          `# ${activeWorkspace.project.title}`,
          '',
          activeWorkspace.project.description,
          '',
          '## Notes',
          ...activeWorkspace.notes.map(
            (note) =>
              `### ${note.title} (${note.folder})\n\n${note.richTextContent
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()}\n`
          ),
          '## Excerpts',
          ...activeWorkspace.excerpts.map(
            (ex) =>
              `- **${ex.documentTitle} (p. ${ex.pageNumber})**: "${ex.text}"${
                ex.comment ? ` — *${ex.comment}*` : ''
              }`
          ),
        ];
        await exportTextFile(
          provenance ? `${provenanceHtmlComment(provenance)}\n${lines.join('\n')}` : lines.join('\n'),
          `${safeProjectFilename}.md`,
          'text/markdown'
        );
        setExportMessage('Exported Markdown (.md) summary.');
        return;
      }

      const pkg = await exportProjectPackage(activeWorkspace.project.id);
      if (!pkg) {
        throw new Error('Could not package project.');
      }
      await exportTextFile(
        pkg,
        `${safeProjectFilename}.agrasandhani.json`,
        'application/json'
      );
      setExportMessage('Exported shareable Agrasandhani project package.');
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const isPhone = layoutMode === 'phone';
  const isCompactTablet = layoutMode === 'compact-tablet';
  const cardsCount =
    activeWorkspace.excerpts.length + activeWorkspace.ideas.length;

  const handleSelectSearchHit = (hit: ProjectSearchHit) => {
    if (hit.kind === 'note') {
      setActiveNoteId(hit.id);
      setDesktopRightTab('notes');
      setMobileTab('notes');
    } else {
      setDesktopRightTab('workspace');
      setMobileTab('workspace');
      setFocusCardRequest({ cardId: hit.id, token: Date.now() });
    }
    if (isCompactTablet) setCompactRightOpen(true);
    setSearchOpen(false);
  };

  const renderRightPaneContent = () => {
    if (searchOpen) {
      return (
        <ProjectSearchPanel
          workspace={activeWorkspace}
          query={searchQuery}
          onQueryChange={setSearchQuery}
          onSelectHit={handleSelectSearchHit}
          onClose={() => setSearchOpen(false)}
        />
      );
    }
    const showNotes =
      (isPhone ? mobileTab === 'notes' : desktopRightTab === 'notes');
    if (showNotes) {
      return <NoteEditor />;
    }
    return (
      <WorkspaceCanvas
        focusCardRequest={focusCardRequest}
        onFocusCardHandled={() => setFocusCardRequest(null)}
      />
    );
  };

  const renderRightNav = () => (
    <RightPaneNav
      cardsCount={cardsCount}
      notesCount={activeWorkspace.notes.length}
      activeTab={
        isPhone
          ? mobileTab === 'notes'
            ? 'notes'
            : 'workspace'
          : desktopRightTab
      }
      searchOpen={searchOpen}
      onSelectWorkspace={() => {
        setActiveSpace('workspace');
        setSearchOpen(false);
        setDesktopRightTab('workspace');
        setMobileTab('workspace');
      }}
      onSelectNotes={() => {
        setActiveSpace('notes');
        setSearchOpen(false);
        setDesktopRightTab('notes');
        setMobileTab('notes');
      }}
      onToggleSearch={() => setSearchOpen((prev) => !prev)}
      onOpenChronology={() => setShowChronology(true)}
      onShareProject={() => void handleExport('package')}
      pdfPaneCollapsed={layoutMode === 'split' ? pdfPaneCollapsed : undefined}
      onTogglePdfPane={() => setPdfPaneCollapsed((prev) => !prev)}
      zoomSpace={activeSpace}
      zoomPercent={zoomPercents[activeSpace]}
      onZoomIn={() => dispatchZoomAction(activeSpace, 'in')}
      onZoomOut={() => dispatchZoomAction(activeSpace, 'out')}
      onZoomReset={() => dispatchZoomAction(activeSpace, 'reset')}
      linksCount={activeWorkspace.links?.length ?? 0}
      onOpenLinks={() => setLinkManagerOpen(true)}
    />
  );

  return (
    <div className="workspace-shell" ref={shellRef} data-layout={layoutMode}>
      <MagicLinkOptions />
      <header className="workspace-unified-navbar">
        <div className="unified-navbar-pdf" data-pdf-toolbar-slot />
        {renderRightNav()}
        <div
          data-pane-tool-options
          className="right-pane-tool-options unified-options-strip"
        />
      </header>
      <div className="workspace-body">
        {isPhone ? (
          <div className="mobile-pane-container">
            {mobileTab === 'document' ? (
              <PdfReader />
            ) : (
              <>{renderRightPaneContent()}</>
            )}
          </div>
        ) : isCompactTablet ? (
          <div className="split-workspace">
            <div
              className="split-pane split-left"
              style={{ width: compactRightOpen ? '54%' : '100%' }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '4px 10px',
                  borderBottom: '1px solid var(--border)',
                  background: 'var(--surface)',
                }}
              >
                <span className="text-xs muted-text" style={{ fontWeight: 600 }}>
                  {activeWorkspace.project.title}
                </span>
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    className={`compact-tablet-pane-toggle ${compactRightOpen ? 'active' : ''}`}
                    onClick={() => setCompactRightOpen((prev) => !prev)}
                    aria-expanded={compactRightOpen}
                  >
                  {compactRightOpen ? (
                    <>
                      <PanelRightClose size={14} />
                      <span>Hide Workspace</span>
                    </>
                  ) : (
                    <>
                      <PanelRightOpen size={14} />
                      <span>
                        Workspace ({cardsCount})
                      </span>
                    </>
                  )}
                  </button>
                </div>
              </div>
              <PdfReader />
            </div>
            {compactRightOpen && (
              <div className="compact-tablet-drawer-pane" style={{ width: '46%' }}>
                {renderRightPaneContent()}
              </div>
            )}
          </div>
        ) : (
          <div
            ref={splitWorkspaceRef}
            className={`split-workspace ${isResizingSplit ? 'is-resizing' : ''}`}
          >
            <div
              ref={splitLeftPaneRef}
              className="split-pane split-left"
              style={{
                width: pdfPaneCollapsed ? '0%' : `${splitLeftPercent}%`,
                display: pdfPaneCollapsed ? 'none' : undefined,
              }}
            >
              <PdfReader />
            </div>
            {!pdfPaneCollapsed && (
            <div
              className="split-resizer"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize panes"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                // No palm rejection on the separator: a finger's contact
                // ellipse is wide enough to trip it, which made the
                // separator impossible to drag by finger. The wide hit
                // corridor (CSS) makes accidental palm starts unlikely.
                e.preventDefault();
                e.stopPropagation();
                resizerPointerIdRef.current = e.pointerId;
                resizerStartPctRef.current = splitLeftPercent;
                splitPreviewPctRef.current = splitLeftPercent;
                try {
                  e.currentTarget.setPointerCapture(e.pointerId);
                } catch {
                  // Ignore synthetic pointer capture failure
                }
                setIsResizingSplit(true);
              }}
              onPointerMove={(e) => {
                if (resizerPointerIdRef.current !== e.pointerId) return;
                const container = splitWorkspaceRef.current;
                if (!container) return;
                const rect = container.getBoundingClientRect();
                if (rect.width <= 0) return;
                const pct = ((e.clientX - rect.left) / rect.width) * 100;
                if (splitRafRef.current !== null) return;
                splitRafRef.current = window.requestAnimationFrame(() => {
                  splitRafRef.current = null;
                  applySplitPreview(pct);
                });
              }}
              onPointerUp={(e) => {
                if (resizerPointerIdRef.current !== e.pointerId) return;
                resizerPointerIdRef.current = null;
                if (splitRafRef.current !== null) {
                  window.cancelAnimationFrame(splitRafRef.current);
                  splitRafRef.current = null;
                }
                const container = splitWorkspaceRef.current;
                if (container) {
                  const rect = container.getBoundingClientRect();
                  if (rect.width > 0) {
                    applySplitPreview(((e.clientX - rect.left) / rect.width) * 100);
                  }
                }
                setSplitLeftPercent(Number(splitPreviewPctRef.current.toFixed(1)));
                setIsResizingSplit(false);
              }}
              onPointerCancel={(e) => {
                if (resizerPointerIdRef.current !== e.pointerId) return;
                resizerPointerIdRef.current = null;
                if (splitRafRef.current !== null) {
                  window.cancelAnimationFrame(splitRafRef.current);
                  splitRafRef.current = null;
                }
                // Cancelled resize reverts to the drag-start split.
                setSplitLeftPercent(Number(resizerStartPctRef.current.toFixed(1)));
                setIsResizingSplit(false);
              }}
            >
              <span className="split-resizer-grip" aria-hidden="true">
                ⋮
              </span>
            </div>
            )}
            <div
              ref={splitRightPaneRef}
              className="split-pane split-right"
              style={{ width: pdfPaneCollapsed ? '100%' : `${100 - splitLeftPercent}%` }}
            >
              {renderRightPaneContent()}
            </div>
          </div>
        )}
      </div>

      <ActsPanel />
      {linkManagerOpen && <LinkManager onClose={() => setLinkManagerOpen(false)} />}
      <CasesPanel
        hideLauncher={activeSpace === 'pdf' || (isPhone && mobileTab === 'document')}
      />
      {showChronology && (
        <ChronologyPanel onClose={() => setShowChronology(false)} />
      )}

      {isPhone && (
        <nav className="mobile-tab-bar" aria-label="Document and Workspace tabs">
          <button
            type="button"
            className="mobile-tab-btn"
            onClick={closeProject}
            aria-label="Back to Home"
          >
            <House size={18} />
            <span>Home</span>
          </button>
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'document' ? 'active' : ''}`}
            onClick={() => setMobileTab('document')}
          >
            <FileText size={18} />
            <span>Document</span>
          </button>
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'workspace' ? 'active' : ''}`}
            onClick={() => setMobileTab('workspace')}
          >
            <LayoutGrid size={18} />
            <span>Workspace</span>
          </button>
          <button
            type="button"
            className={`mobile-tab-btn ${mobileTab === 'notes' ? 'active' : ''}`}
            onClick={() => setMobileTab('notes')}
          >
            <NotebookPen size={18} />
            <span>Notes</span>
          </button>
        </nav>
      )}

      {showExportModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Export &amp; Share Project</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowExportModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-form">
              <p className="muted-text text-sm">
                Private by default. Live multi-user collaboration requires a configured
                cloud backend; you can export a portable project package or formatted
                research report below.
              </p>
              <div className="export-grid">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleExport('pdf-print')}
                >
                  <Download size={15} />
                  <span>Print / Save as PDF</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleExport('doc')}
                >
                  <Download size={15} />
                  <span>Export Word (.doc)</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleExport('md')}
                >
                  <Download size={15} />
                  <span>Export Markdown (.md)</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    const payload = JSON.stringify(
                      {
                        project: activeWorkspace.project.title,
                        annotations: activeWorkspace.annotations,
                        excerpts: activeWorkspace.excerpts,
                      },
                      null,
                      2
                    );
                    void exportTextFile(
                      payload,
                      `${safeProjectFilename}.annotations.json`,
                      'application/json'
                    ).then(() => {
                      recordExport('Annotations (.json)');
                      setExportMessage('Exported annotations-only file.');
                    });
                  }}
                >
                  <Download size={15} />
                  <span>Annotations Only (.json)</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void handleExport('package');
                    recordExport('Project Package (.json)');
                  }}
                >
                  <Share2 size={15} />
                  <span>Shareable Package (.json)</span>
                </button>
              </div>
              {exportMessage && (
                <div className="alert-banner alert-info" role="status">
                  {exportMessage}
                </div>
              )}
              {(activeWorkspace.exportHistory ?? []).length > 0 && (
                <div className="export-history-box">
                  <strong className="text-xs">Recent Exports</strong>
                  {(activeWorkspace.exportHistory ?? []).slice(0, 4).map((item) => (
                    <div key={item.id} className="muted-text text-xs">
                      {item.format} · {item.exportedBy} ·{' '}
                      {new Date(item.createdAt).toLocaleTimeString()}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showShareModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Collaboration &amp; Access</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShowShareModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-form">
              <p className="muted-text text-xs">
                Projects are private by default.{' '}
                {isCloudConfigured
                  ? 'Invited collaborators can access this project according to their role.'
                  : 'Local-only mode: changes and collaborator settings are saved only in this browser. Cloud sync is not configured.'}
              </p>
              <form
                className="inline-flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (inviteEmail.trim()) {
                    inviteCollaborator(inviteEmail, inviteRole);
                    setInviteEmail('');
                  }
                }}
              >
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="colleague@university.edu"
                  style={{ flex: 1 }}
                  required
                />
                <select
                  className="relation-select"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as CollaboratorRole)}
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
                <button type="submit" className="btn btn-primary btn-sm">
                  Invite
                </button>
              </form>

              {(activeWorkspace.project.collaborators ?? []).length > 0 && (
                <div className="doc-manager-list">
                  {activeWorkspace.project.collaborators.map((collab) => (
                    <div key={collab.email} className="doc-manager-row">
                      <span className="text-sm">
                        {collab.email}{' '}
                        <span className="badge badge-blue">{collab.role}</span>
                      </span>
                      <button
                        type="button"
                        className="icon-btn text-danger"
                        onClick={() => removeCollaborator(collab.email)}
                        aria-label={`Remove ${collab.email}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="doc-manager-row">
                <span className="text-sm">Read-only share link</span>
                <button
                  type="button"
                  className={`btn btn-xs ${
                    activeWorkspace.project.isReadOnlyShareEnabled
                      ? 'btn-primary'
                      : 'btn-secondary'
                  }`}
                  onClick={toggleReadOnlyShare}
                >
                  {activeWorkspace.project.isReadOnlyShareEnabled
                    ? 'Enabled'
                    : 'Disabled'}
                </button>
              </div>

              {activeWorkspace.project.isReadOnlyShareEnabled && (
                <code className="text-xs muted-text">
                  {window.location.origin}/?share={activeWorkspace.project.shareToken}
                </code>
              )}

              {(activeWorkspace.notifications ?? []).length > 0 && (
                <div className="export-history-box">
                  <strong className="text-xs inline-flex items-center gap-1">
                    <Bell size={12} /> Activity
                  </strong>
                  {(activeWorkspace.notifications ?? []).slice(0, 4).map((notif) => (
                    <div key={notif.id} className="muted-text text-xs">
                      {notif.message}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {showStudioModal && (
        <PdfStudioModal
          initialTab={studioInitialTab}
          onClose={() => setShowStudioModal(false)}
        />
      )}
    </div>
  );
};
