import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getDocument,
  GlobalWorkerOptions,
  Util,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowUpDown,
  ArrowUpRight,
  Bookmark,
  BookmarkPlus,
  Camera,
  ChevronDown,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CirclePlus,
  Columns2,
  Crop,
  EllipsisVertical,
  Eraser,
  FilePlus2,
  FileText,
  FolderOpen,
  Globe,
  Hand,
  Highlighter,
  ScanText,
  House,
  Layers,
  LayoutGrid,
  Maximize,
  Maximize2,
  Menu,
  Minimize,
  Minus,
  MousePointer2,
  PenLine,
  PenTool,
  Redo2,
  RefreshCw,
  Search,
  Spline,
  Square,
  Trash2,
  Triangle,
  Type,
  Underline,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useDevice } from '../../context/DeviceContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { exportBinaryFile } from '../../lib/nativeExport';
import { loadPdfBytes } from '../../lib/storage';
import { smoothScrollElementIntoView } from '../../lib/gsapScroll';
import {
  annotationIndicatorInputs,
  buildScrollIndicators,
} from '../../lib/scrollIndicators';
import { findConflicts } from '../../lib/conflictDetect';
import type {
  HighlightColor,
  InkStroke,
  InkStyle,
  NormalizedRect,
  PdfAnnotation,
  ProjectDocument,
  ShapeGeometry,
} from '../../types/agrasandhani';
import {
  drawAnnotationsOnCanvas,
  HIGHLIGHT_COLOR_OPTIONS,
  INK_STROKE_COLORS,
  INK_STROKE_WIDTHS,
  type CapturedArea,
  type CaptureShapeMode,
  type ExtendedProjectDocument,
  type ReaderTool,
  type TextSelectionInfo,
} from './pdfDrawing';
import { PdfPageView, PdfThumbnail } from './PdfPageView';
import { PaneToolOptionsPortal } from '../workspace/PaneToolOptionsPortal';
import { placePopover } from '../common/popoverPlacement';
import { ErrorPage, LoadingPage } from '../common/StatusPages';
import {
  classifyPointerInput,
  createPencilTracker,
  type PencilTracker,
} from '../../lib/pencilInput';
import {
  pinchScale,
  touchDistance,
  touchMidpoint,
} from '../../lib/pinchZoom';
import { isToolVisible, PDF_RAIL_ORDER, orderedToolIds } from '../../lib/toolVisibility';
import {
  dispatchSpaceFocus,
  dispatchZoomChanged,
  ZOOM_ACTION_EVENT,
  type ZoomAction,
  type ZoomSpace,
} from '../../lib/zoomBridge';
import { RailTool, RailBarGrip, computeReorderFromMidpoints, useFloatingBarDrag } from '../common/RailTool';
import { recognizeImage, saveOcrPage } from '../../lib/ocr';
import { ACT_SECTION_MIME, parseActSectionDrag, type ActSectionDragPayload } from '../../lib/actContent';
import { pdfAreaEndpoint } from '../../lib/links';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface SearchMatch {
  documentId: string;
  documentTitle: string;
  pageNumber: number;
  snippet: string;
  source: 'pdf' | 'note';
  annotationId?: string;
}

const ZOOM_OPTIONS = [50, 75, 100, 125, 150, 200] as const;

export interface PdfReaderProps {
  /** Optional DOM container (e.g. unified top bar in split view) to portal the PDF toolbar into. */
  toolbarPortalTarget?: HTMLElement | null;
}

export const PdfReader: React.FC<PdfReaderProps> = ({ toolbarPortalTarget = null }) => {
  const { user, settings: appSettings, updateSettings } = useAuth();
  const toolVisible = (id: string) => isToolVisible(appSettings, id);
  const {
    activeWorkspace,
    activeDocumentId,
    setActiveDocumentId,
    closeProject,
    importPdfToProject,
    importWebTextAsPdf,
    renameDocument,
    updateDocumentMeta,
    replaceDocumentPdf,
    removeDocument,
    addAnnotation,
    updateAnnotation,
    deleteAnnotation,
    canUndoAnnotation,
    canRedoAnnotation,
    undoAnnotation,
    redoAnnotation,
    saveExcerpt,
    addIdeaCard,
    setDesktopRightTab,
    setMobileTab,
    jumpTarget,
    jumpToLocation,
    openStudioTab,
    magicPencilActive,
    setMagicPencilActive,
    pendingLinkSource,
    linkColor,
    beginLinkFrom,
    cancelPendingLink,
    handleEndpointTap,
    updateSpaceLink,
  } = useWorkspace();

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [scale, setScale] = useState(1.1);
  const [referenceWidth, setReferenceWidth] = useState(612);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Page-preview thumbnails start closed; open them from the view menu.
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'documents' | 'outline'>('documents');
  const [docFilter, setDocFilter] = useState('');
  const [docSortAZ, setDocSortAZ] = useState(false);
  const [docMenuId, setDocMenuId] = useState<string | null>(null);
  const [confirmRemoveDocId, setConfirmRemoveDocId] = useState<string | null>(null);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editingDocTitle, setEditingDocTitle] = useState('');

  const [compareOpen, setCompareOpen] = useState(false);
  const [shapesBarOpen, setShapesBarOpen] = useState(false);
  const [leftRailOpen, setLeftRailOpen] = useState(true);
  const [compareContextChars, setCompareContextChars] = useState(120);
  const [pinnedCompareIds, setPinnedCompareIds] = useState<string[]>([]);
  const [multiComment, setMultiComment] = useState('');
  const [multiCommentMsg, setMultiCommentMsg] = useState<string | null>(null);

  const [webModalOpen, setWebModalOpen] = useState(false);
  const [webQuery, setWebQuery] = useState('');
  const [webStatus, setWebStatus] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<{
    pageNumber: number;
    text: string;
  } | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [pdfRailEditing, setPdfRailEditing] = useState(false);
  const pdfRailRef = useRef<HTMLDivElement | null>(null);
  const pdfBarDrag = useFloatingBarDrag('agrasandhani_railpos_pdf_v1', { fixed: true });
  const [ocrProgress, setOcrProgress] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState<ReaderTool>('text-select');
  const [activeColor, setActiveColor] = useState<HighlightColor>(
    user?.settings?.defaultHighlightColor ?? 'yellow'
  );
  const [autoMode, setAutoMode] = useState<'popover' | 'highlight' | 'underline'>(
    'highlight'
  );
  const [strokeColor, setStrokeColor] = useState('#2563eb');
  const [strokeWidth, setStrokeWidth] = useState(3);
  const [strokeStyle, setStrokeStyle] = useState<InkStyle>('pen');
  const [pendingTextNote, setPendingTextNote] = useState<{
    pageNumber: number;
    x: number;
    y: number;
  } | null>(null);
  const [pendingTextDraft, setPendingTextDraft] = useState('');

  useEffect(() => {
    if (activeTool !== 'text-note') {
      setPendingTextNote(null);
      setPendingTextDraft('');
    }
  }, [activeTool]);
  const { effectiveInput: deviceInput } = useDevice();
  const [pencilOnly, setPencilOnly] = useState(appSettings.pencilOnlyDefault ?? false);
  const pencilOnlyTouchedRef = useRef(false);
  useEffect(() => {
    if (deviceInput === 'pencil' && !pencilOnlyTouchedRef.current) {
      setPencilOnly(true);
    }
  }, [deviceInput]);
  const [pencilTapHint, setPencilTapHint] = useState<{
    x: number;
    y: number;
    label: string;
  } | null>(null);
  useEffect(() => {
    if (!pencilTapHint) return;
    const t = window.setTimeout(() => setPencilTapHint(null), 900);
    return () => window.clearTimeout(t);
  }, [pencilTapHint]);
  const [fingerDraw, setFingerDraw] = useState(appSettings.fingerDraw ?? false);
  const [detectedInput, setDetectedInput] = useState<'pencil' | 'hand' | null>(null);
  const readerTrackerRef = useRef<PencilTracker>(createPencilTracker());
  const [capturedArea, setCapturedArea] = useState<CapturedArea | null>(null);
  const [captureShapeMode, setCaptureShapeMode] = useState<CaptureShapeMode>('rect');

  const [searchOpen, setSearchOpen] = useState(false);
  const [isCompactToolbar, setIsCompactToolbar] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreWrapRef = useRef<HTMLDivElement | null>(null);
  // The "More" menu is portaled to <body> (the navbar tool-options slot
  // clips absolutely-positioned popovers), so it is fixed-positioned
  // relative to its trigger and clamped to the viewport on mount.
  const positionMoreMenu = useCallback((el: HTMLDivElement | null) => {
    if (!el || !moreWrapRef.current) return;
    const trigger = moreWrapRef.current.getBoundingClientRect();
    const menu = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const top = trigger.bottom + 6;
    const left = Math.max(
      margin,
      Math.min(trigger.right - menu.width, vw - margin - menu.width)
    );
    el.style.top = `${top}px`;
    el.style.left = `${left}px`;
    el.style.right = 'auto';
    el.style.maxHeight = `${Math.max(140, vh - top - margin)}px`;
  }, []);
  const [searchScope, setSearchScope] = useState<'doc' | 'all'>('doc');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);

  const [textSelection, setTextSelection] = useState<TextSelectionInfo | null>(null);
  const [pulsingAnnotationId, setPulsingAnnotationId] = useState<string | null>(null);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [jumpHighlight, setJumpHighlight] = useState<{
    pageNumber: number;
    rects: NormalizedRect[];
    text: string;
  } | null>(null);
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);

  const pageTextsRef = useRef<Map<number, string>>(new Map());
  const readerShellRef = useRef<HTMLElement | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const pagesColumnRef = useRef<HTMLDivElement | null>(null);
  const autoFitRef = useRef(true);
  const pageRefsMap = useRef<Map<number, HTMLDivElement>>(new Map());
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const loadedDocRef = useRef<PDFDocumentProxy | null>(null);
  const [isPinching, setIsPinching] = useState(false);
  const pinchActiveRef = useRef(false);
  const pdfPinchStateRef = useRef<{
    startScale: number;
    startDistance: number;
    pageNumber: number;
    anchorU: number;
    anchorV: number;
    midX: number;
    midY: number;
  } | null>(null);
  const pendingScrollAnchorRef = useRef<{
    pageNumber: number;
    anchorU: number;
    anchorV: number;
    midX: number;
    midY: number;
  } | null>(null);
  const pinchRafRef = useRef<number | null>(null);
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const documents = (activeWorkspace?.documents ?? []) as ExtendedProjectDocument[];
  const activeDoc: ExtendedProjectDocument | null =
    documents.find((d) => d.id === activeDocumentId) ?? documents[0] ?? null;

  const registerPageRef = useCallback(
    (pageNumber: number, el: HTMLDivElement | null) => {
      if (el) pageRefsMap.current.set(pageNumber, el);
      else pageRefsMap.current.delete(pageNumber);
    },
    []
  );

  // Load PDF bytes from IndexedDB & extract page text for search/context
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PDFDocumentProxy | null = null;

    void (async () => {
      if (!activeDoc) {
        setPdfDoc(null);
        setPageCount(0);
        setPdfError(null);
        return;
      }

      setIsLoadingPdf(true);
      setPdfError(null);
      setTextSelection(null);
      pageTextsRef.current.clear();

      try {
        const bytes = await loadPdfBytes(activeDoc.id);
        if (cancelled) return;
        if (!bytes) {
          setPdfError(
            'PDF binary is not stored on this device. Use Replace PDF in Documents to attach the file.'
          );
          setPdfDoc(null);
          return;
        }

        loadedDoc = await getDocument({ data: bytes }).promise;
        if (cancelled) {
          await loadedDoc.destroy();
          return;
        }
        loadedDocRef.current = loadedDoc;

        try {
          const firstPage = await loadedDoc.getPage(1);
          const vp = firstPage.getViewport({ scale: 1 });
          if (!cancelled && vp.width > 0) {
            setReferenceWidth(vp.width);
          }
          const firstText = await firstPage.getTextContent();
          if (!cancelled) {
            pageTextsRef.current.set(
              1,
              firstText.items.map((item) => ('str' in item ? item.str : '')).join(' ')
            );
          }
        } catch {
          // Keep default reference width
        }

        setPdfDoc(loadedDoc);
        setPageCount(loadedDoc.numPages);
        setCurrentPage(1);
        setCapturedArea(null);
        setJumpHighlight(null);
        setIsLoadingPdf(false);
      } catch (err) {
        if (!cancelled) {
          setPdfError(
            err instanceof Error ? err.message : 'Failed to open PDF document.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingPdf(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      loadedDocRef.current = null;
      loadedDoc?.destroy();
    };
  }, [activeDoc?.id]);

  // P2: Lazy prioritized background text extraction (visible/adjacent pages first, idle chunks for search)
  useEffect(() => {
    const doc = pdfDoc;
    if (!doc || !activeDoc) return;
    let cancelled = false;
    const total = doc.numPages;

    const extractOne = async (p: number) => {
      if (cancelled || p < 1 || p > total || pageTextsRef.current.has(p)) return;
      try {
        const page = await doc.getPage(p);
        if (cancelled) return;
        const textContent = await page.getTextContent();
        const text = textContent.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        pageTextsRef.current.set(p, text);
      } catch {
        pageTextsRef.current.set(p, '');
      }
    };

    // Prioritize current page and +/- 2 neighbors immediately
    const priorityPages = [
      currentPage,
      currentPage + 1,
      currentPage - 1,
      currentPage + 2,
      currentPage - 2,
    ];
    void (async () => {
      for (const p of priorityPages) {
        await extractOne(p);
      }
    })();

    // Background chunked extraction for remaining pages when search is open (or up to 24 pages initially)
    const maxBgPages = searchOpen ? total : Math.min(total, 24);
    let cursor = 1;
    let idleHandle: number | null = null;

    const scheduleIdle = (cb: () => void) => {
      const ric = (
        window as Window & {
          requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
        }
      ).requestIdleCallback;
      if (typeof ric === 'function') {
        return ric(cb, { timeout: 600 });
      }
      return window.setTimeout(cb, 60);
    };

    const runChunk = async () => {
      if (cancelled) return;
      let processed = 0;
      while (cursor <= maxBgPages && processed < 2 && !cancelled) {
        if (!pageTextsRef.current.has(cursor)) {
          await extractOne(cursor);
          processed += 1;
        }
        cursor += 1;
      }
      if (!cancelled && cursor <= maxBgPages) {
        idleHandle = scheduleIdle(() => {
          void runChunk();
        });
      }
    };

    idleHandle = scheduleIdle(() => {
      void runChunk();
    });

    return () => {
      cancelled = true;
      if (idleHandle !== null) {
        const cic = (
          window as Window & { cancelIdleCallback?: (id: number) => void }
        ).cancelIdleCallback;
        if (typeof cic === 'function') cic(idleHandle);
        else window.clearTimeout(idleHandle);
      }
    };
  }, [pdfDoc, activeDoc, currentPage, searchOpen]);

  // Handle jump-to-location from Workspace/Notes/Search
  useEffect(() => {
    if (!jumpTarget || !pdfDoc || jumpTarget.documentId !== activeDoc?.id) return;

    const scrollTimer = window.setTimeout(() => {
      const targetEl = pageRefsMap.current.get(jumpTarget.pageNumber);
      if (targetEl) {
        const hitEl = targetEl.querySelector<HTMLElement>('.pdf-jump-hit, .hl-pulse');
        if (hitEl) {
          smoothScrollElementIntoView(scrollerRef.current, hitEl, { block: 'center' });
        } else {
          smoothScrollElementIntoView(scrollerRef.current, targetEl, { block: 'start' });
        }
        setCurrentPage(jumpTarget.pageNumber);
      }
    }, 140);

    const excerpt = jumpTarget.excerptId
      ? activeWorkspace?.excerpts.find((ex) => ex.id === jumpTarget.excerptId)
      : undefined;
    setJumpHighlight(
      excerpt
        ? {
            pageNumber: excerpt.pageNumber,
            rects: excerpt.sourcePosition?.rects ?? [],
            text: excerpt.text,
          }
        : null
    );
    if (jumpTarget.annotationId) {
      setPulsingAnnotationId(jumpTarget.annotationId);
    }

    const pulseTimer = window.setTimeout(() => {
      setPulsingAnnotationId(null);
    }, 4000);
    const hlTimer = window.setTimeout(() => {
      setJumpHighlight(null);
    }, 60_000);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(pulseTimer);
      window.clearTimeout(hlTimer);
    };
  }, [jumpTarget, pdfDoc, activeDoc?.id, activeWorkspace?.excerpts]);

  const goToPage = useCallback(
    (targetPage: number) => {
      const clamped = Math.max(1, Math.min(pageCount || 1, targetPage));
      setCurrentPage(clamped);
      smoothScrollElementIntoView(
        scrollerRef.current,
        pageRefsMap.current.get(clamped),
        { block: 'start' }
      );
    },
    [pageCount]
  );

  const fitToWidth = useCallback(async () => {
    if (!pdfDoc || !scrollerRef.current) return;
    autoFitRef.current = true;
    const availWidth = Math.max(160, scrollerRef.current.clientWidth - 36);
    setScale(Number(Math.min(2, Math.max(0.25, availWidth / referenceWidth)).toFixed(2)));
  }, [pdfDoc, referenceWidth]);

  // P1: Hardware keyboard shortcuts (Cmd/Ctrl+F, Undo/Redo, Page nav, Zoom, Fit width, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingText = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"]')
      );
      const hasMod = e.ctrlKey || e.metaKey;

      if (hasMod && e.key.toLowerCase() === 'f' && activeDoc) {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (e.key === 'Escape') {
        setTextSelection(null);
        setSearchOpen(false);
        setJumpHighlight(null);
        return;
      }
      if (isEditingText) return;

      if (hasMod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoAnnotation();
        else undoAnnotation();
        return;
      }
      if (hasMod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoAnnotation();
        return;
      }
      if (hasMod && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        autoFitRef.current = false;
        setScale((prev) => Math.min(2, Number((prev + 0.15).toFixed(2))));
        return;
      }
      if (hasMod && e.key === '-') {
        e.preventDefault();
        autoFitRef.current = false;
        setScale((prev) => Math.max(0.25, Number((prev - 0.15).toFixed(2))));
        return;
      }
      if (hasMod && e.key === '0') {
        e.preventDefault();
        void fitToWidth();
        return;
      }
      if (
        !hasMod &&
        activeDoc &&
        (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp')
      ) {
        e.preventDefault();
        goToPage(currentPage - 1);
      } else if (
        !hasMod &&
        activeDoc &&
        (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown')
      ) {
        e.preventDefault();
        goToPage(currentPage + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc, currentPage, undoAnnotation, redoAnnotation, fitToWidth, goToPage]);

  // In-document & cross-document search
  useEffect(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !activeDoc) {
      setSearchMatches([]);
      setActiveMatchIndex(0);
      return;
    }

    let cancelled = false;

    void (async () => {
      const results: SearchMatch[] = [];

      const collectAnnotationMatches = (docId: string, docTitle: string) => {
        for (const ann of activeWorkspace?.annotations ?? []) {
          if (ann.documentId !== docId) continue;
          const hay = `${ann.comment} ${ann.selectedText}`.toLowerCase();
          if (ann.comment && hay.includes(q)) {
            results.push({
              documentId: docId,
              documentTitle: docTitle,
              pageNumber: ann.pageNumber,
              snippet: `[Note] ${ann.comment}`,
              source: 'note',
              annotationId: ann.id,
            });
          }
        }
      };

      if (searchScope === 'doc') {
        collectAnnotationMatches(activeDoc.id, activeDoc.title);
        for (let p = 1; p <= pageCount; p++) {
          const text = pageTextsRef.current.get(p) ?? '';
          const lower = text.toLowerCase();
          let idx = lower.indexOf(q);
          while (idx !== -1) {
            results.push({
              documentId: activeDoc.id,
              documentTitle: activeDoc.title,
              pageNumber: p,
              snippet: text.slice(
                Math.max(0, idx - 24),
                Math.min(text.length, idx + q.length + 24)
              ),
              source: 'pdf',
            });
            idx = lower.indexOf(q, idx + q.length);
          }
        }
      } else {
        for (const doc of documents) {
          collectAnnotationMatches(doc.id, doc.title);
          const bytes = await loadPdfBytes(doc.id);
          if (!bytes || cancelled) continue;
          try {
            const tempDoc = await getDocument({ data: bytes }).promise;
            for (let p = 1; p <= tempDoc.numPages; p++) {
              const page = await tempDoc.getPage(p);
              const content = await page.getTextContent();
              const text = content.items
                .map((item) => ('str' in item ? item.str : ''))
                .join(' ');
              const lower = text.toLowerCase();
              let idx = lower.indexOf(q);
              while (idx !== -1) {
                results.push({
                  documentId: doc.id,
                  documentTitle: doc.title,
                  pageNumber: p,
                  snippet: text.slice(
                    Math.max(0, idx - 24),
                    Math.min(text.length, idx + q.length + 24)
                  ),
                  source: 'pdf',
                });
                idx = lower.indexOf(q, idx + q.length);
              }
            }
            await tempDoc.destroy();
          } catch {
            // Skip unreadable doc
          }
        }
      }

      if (!cancelled) {
        setSearchMatches(results);
        setActiveMatchIndex(0);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchQuery, searchScope, pageCount, activeDoc, documents, activeWorkspace?.annotations]);

  const navigateToSearchMatch = (match: SearchMatch) => {
    if (match.documentId !== activeDoc?.id) {
      jumpToLocation(match.documentId, match.pageNumber, match.annotationId);
    } else {
      goToPage(match.pageNumber);
      if (match.annotationId) {
        setPulsingAnnotationId(match.annotationId);
        window.setTimeout(() => setPulsingAnnotationId(null), 1900);
      }
    }
  };

  // Observe shell (or unified top bar) width for compact toolbar mode
  useEffect(() => {
    const el =
      toolbarPortalTarget && !isFullscreen
        ? toolbarPortalTarget
        : readerShellRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => setIsCompactToolbar(el.clientWidth < 900);
    check();
    const obs = new ResizeObserver(check);
    obs.observe(el);
    return () => obs.disconnect();
  }, [toolbarPortalTarget, isFullscreen]);

  // Dismiss "More" menu on outside pointerdown or Escape
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.pdf-more-wrap, .app-fixed-popover')) {
        setMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    const onResize = () => setMoreMenuOpen(false);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [moreMenuOpen]);

  // Dismiss doc menu popover on outside pointerdown
  useEffect(() => {
    if (!docMenuId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.lt-drawer-doc-popover, .lt-drawer-more-btn')) {
        setDocMenuId(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [docMenuId]);

  useEffect(() => {
    autoFitRef.current = true;
  }, [activeDoc?.id]);

  // Initial fit-to-pane once when PDF opens (never resize/reflow on subsequent touch interactions)
  useEffect(() => {
    if (!pdfDoc || !scrollerRef.current) return;
    if (autoFitRef.current) {
      autoFitRef.current = false;
      void fitToWidth();
    }
  }, [pdfDoc, fitToWidth]);

  // Bare-act sections sent here via "Add to current PDF page" (Acts copy-to menu).
  useEffect(() => {
    const onAddActExcerpt = (event: Event) => {
      const payload = parseActSectionDrag(
        JSON.stringify((event as CustomEvent).detail ?? {})
      );
      if (!payload || !activeDoc) return;
      saveExcerpt({
        documentId: activeDoc.id,
        pageNumber: currentPage,
        text: payload.text,
        surroundingContext: payload.title,
        color: 'blue',
        comment: '',
        rects: [],
      });
    };
    window.addEventListener('agrasandhani:add-act-excerpt', onAddActExcerpt);
    return () => window.removeEventListener('agrasandhani:add-act-excerpt', onAddActExcerpt);
  }, [activeDoc, currentPage, saveExcerpt]);

  useEffect(() => {
    dispatchZoomChanged('pdf', Math.round(scale * 100));
  }, [scale]);

  useEffect(() => {
    const onZoomAction = (event: Event) => {
      const detail = (event as CustomEvent<{ space?: ZoomSpace; action?: ZoomAction }>).detail;
      if (detail?.space !== 'pdf' || !detail.action) return;
      const scroller = scrollerRef.current;
      if (detail.action === 'reset') {
        fitToWidth();
        return;
      }
      if (!scroller) return;
      const factor = detail.action === 'in' ? 1.2 : 1 / 1.2;
      const anchorX = scroller.clientWidth / 2;
      const anchorY = scroller.clientHeight / 2;
      const ratioX = scroller.scrollWidth > 0 ? (scroller.scrollLeft + anchorX) / scroller.scrollWidth : 0.5;
      const ratioY = scroller.scrollHeight > 0 ? (scroller.scrollTop + anchorY) / scroller.scrollHeight : 0.5;
      const next = Math.min(2, Math.max(0.25, Number((scaleRef.current * factor).toFixed(3))));
      autoFitRef.current = false;
      setScale(next);
      window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => {
          scroller.scrollLeft = Math.max(0, ratioX * scroller.scrollWidth - anchorX);
          scroller.scrollTop = Math.max(0, ratioY * scroller.scrollHeight - anchorY);
        })
      );
    };
    window.addEventListener(ZOOM_ACTION_EVENT, onZoomAction);
    return () => window.removeEventListener(ZOOM_ACTION_EVENT, onZoomAction);
  }, [fitToWidth]);

  // Prevent browser pinch-wheel zoom inside PDF pane & support per-pane two-finger pinch zoom
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    // --- Smooth zoom preview -------------------------------------------
    // During a pinch/trackpad gesture we scale the pages column with a CSS
    // transform (origin pinned to the anchor content point, so the anchor
    // stays under the cursor/fingers with zero scroll churn) and only pay
    // the expensive pdf.js re-render ONCE, when the gesture commits.
    type ZoomPreview = {
      committedScale: number;
      pendingScale: number;
      originX: number;
      originY: number;
      ratioX: number;
      ratioY: number;
      anchorX: number;
      anchorY: number;
    };
    let preview: ZoomPreview | null = null;
    let commitTimer: number | null = null;

    const applyPreviewTransform = () => {
      const col = pagesColumnRef.current;
      if (!col || !preview) return;
      const k = preview.pendingScale / preview.committedScale;
      col.style.transformOrigin = `${preview.originX}px ${preview.originY}px`;
      col.style.transform = k === 1 ? '' : `scale(${k})`;
    };

    const clearPreviewTransform = () => {
      const col = pagesColumnRef.current;
      if (col) {
        col.style.transform = '';
        col.style.transformOrigin = '';
      }
    };

    const commitPreview = () => {
      if (!preview) return;
      const { pendingScale, ratioX, ratioY, anchorX, anchorY } = preview;
      const committed = preview.committedScale;
      preview = null;
      if (commitTimer !== null) {
        window.clearTimeout(commitTimer);
        commitTimer = null;
      }
      clearPreviewTransform();
      if (pendingScale === committed) return;
      autoFitRef.current = false;
      setScale(Math.min(2, Math.max(0.25, Number(pendingScale.toFixed(3)))));
      // Touch pinch restores scroll via pendingScrollAnchorRef after the
      // re-render; wheel/gesture bursts restore via the anchor ratio here.
      if (!pendingScrollAnchorRef.current) {
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(() => {
            scroller.scrollLeft = Math.max(0, ratioX * scroller.scrollWidth - anchorX);
            scroller.scrollTop = Math.max(0, ratioY * scroller.scrollHeight - anchorY);
          })
        );
      }
    };

    const scheduleCommit = (idleMs: number) => {
      if (commitTimer !== null) window.clearTimeout(commitTimer);
      commitTimer = window.setTimeout(() => {
        commitTimer = null;
        commitPreview();
      }, idleMs);
    };

    const beginPreviewAtClientPoint = (clientX: number, clientY: number) => {
      const rect = scroller.getBoundingClientRect();
      const anchorX = clientX - rect.left;
      const anchorY = clientY - rect.top;
      const originX = scroller.scrollLeft + anchorX;
      const originY = scroller.scrollTop + anchorY;
      preview = {
        committedScale: scaleRef.current,
        pendingScale: scaleRef.current,
        originX,
        originY,
        ratioX: scroller.scrollWidth > 0 ? originX / scroller.scrollWidth : 0.5,
        ratioY: scroller.scrollHeight > 0 ? originY / scroller.scrollHeight : 0.5,
        anchorX,
        anchorY,
      };
      return preview;
    };

    const zoomByFactorAtPoint = (factor: number, clientX: number, clientY: number) => {
      if (!preview) beginPreviewAtClientPoint(clientX, clientY);
      if (!preview) return;
      preview.pendingScale = Math.min(
        2,
        Math.max(0.25, preview.pendingScale * factor)
      );
      applyPreviewTransform();
    };

    // Trackpad pinch arrives as ctrl+wheel (Chrome/Edge/iPadOS) — zoom to cursor.
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        zoomByFactorAtPoint(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
        scheduleCommit(160);
      }
    };

    // Safari/WebKit trackpad pinch arrives as gesture events instead.
    let lastGestureScale: number | null = null;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      lastGestureScale = 1;
      pinchActiveRef.current = true;
      setIsPinching(true);
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const gesture = e as unknown as {
        scale?: number;
        clientX?: number;
        clientY?: number;
      };
      const s = typeof gesture.scale === 'number' && gesture.scale > 0 ? gesture.scale : 1;
      if (lastGestureScale === null) lastGestureScale = 1;
      const factor = s / lastGestureScale;
      lastGestureScale = s;
      const rect = scroller.getBoundingClientRect();
      zoomByFactorAtPoint(
        factor,
        gesture.clientX ?? rect.left + rect.width / 2,
        gesture.clientY ?? rect.top + rect.height / 2
      );
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
      lastGestureScale = null;
      pinchActiveRef.current = false;
      setIsPinching(false);
      commitPreview();
    };

    const findAnchorForMidpoint = (midX: number, midY: number) => {
      const hitEl = document.elementFromPoint(midX, midY)?.closest<HTMLElement>('[data-page-number]');
      let targetPageEl: HTMLElement | null = hitEl ?? null;
      const targetPageNum = Number(hitEl?.dataset.pageNumber ?? currentPage) || 1;
      if (!targetPageEl) {
        targetPageEl = pageRefsMap.current.get(targetPageNum) ?? null;
      }
      if (!targetPageEl) {
        return { pageNumber: targetPageNum, anchorU: 0.5, anchorV: 0.25 };
      }
      const rect = targetPageEl.getBoundingClientRect();
      const u = rect.width > 0 ? Math.min(1, Math.max(0, (midX - rect.left) / rect.width)) : 0.5;
      const v = rect.height > 0 ? Math.min(1, Math.max(0, (midY - rect.top) / rect.height)) : 0.25;
      return { pageNumber: targetPageNum, anchorU: u, anchorV: v };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.targetTouches.length === 2) {
        e.preventDefault();
        pinchActiveRef.current = true;
        setIsPinching(true);
        window.getSelection()?.removeAllRanges();
        setTextSelection(null);
        autoFitRef.current = false;

        const t0 = e.targetTouches[0];
        const t1 = e.targetTouches[1];
        const p0 = { x: t0.clientX, y: t0.clientY };
        const p1 = { x: t1.clientX, y: t1.clientY };
        const mid = touchMidpoint(p0, p1);
        const anchor = findAnchorForMidpoint(mid.x, mid.y);
        pdfPinchStateRef.current = {
          startScale: scaleRef.current,
          startDistance: Math.max(10, touchDistance(p0, p1)),
          pageNumber: anchor.pageNumber,
          anchorU: anchor.anchorU,
          anchorV: anchor.anchorV,
          midX: mid.x,
          midY: mid.y,
        };
        {
          const pageEl = pageRefsMap.current.get(anchor.pageNumber);
          const col = pagesColumnRef.current;
          const srect = scroller.getBoundingClientRect();
          let originX = scroller.scrollLeft + (mid.x - srect.left);
          let originY = scroller.scrollTop + (mid.y - srect.top);
          if (pageEl && col) {
            const pr = pageEl.getBoundingClientRect();
            const cr = col.getBoundingClientRect();
            originX = pr.left - cr.left + anchor.anchorU * pr.width;
            originY = pr.top - cr.top + anchor.anchorV * pr.height;
          }
          preview = {
            committedScale: scaleRef.current,
            pendingScale: scaleRef.current,
            originX,
            originY,
            ratioX: 0.5,
            ratioY: 0.5,
            anchorX: mid.x - srect.left,
            anchorY: mid.y - srect.top,
          };
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pinchActiveRef.current || !pdfPinchStateRef.current || e.targetTouches.length < 2) {
        return;
      }
      e.preventDefault();
      const t0 = e.targetTouches[0];
      const t1 = e.targetTouches[1];
      const p0 = { x: t0.clientX, y: t0.clientY };
      const p1 = { x: t1.clientX, y: t1.clientY };
      const dist = touchDistance(p0, p1);
      const mid = touchMidpoint(p0, p1);
      const st = pdfPinchStateRef.current;
      st.midX = mid.x;
      st.midY = mid.y;

      const nextScale = pinchScale(st.startScale, st.startDistance, dist, 0.25, 2);
      pendingScrollAnchorRef.current = {
        pageNumber: st.pageNumber,
        anchorU: st.anchorU,
        anchorV: st.anchorV,
        midX: mid.x,
        midY: mid.y,
      };
      // Smooth preview: transform only — no pdf.js re-render until release.
      if (preview) {
        preview.pendingScale = nextScale;
        applyPreviewTransform();
      } else {
        autoFitRef.current = false;
        setScale(nextScale);
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (e.targetTouches.length === 0) {
        pinchActiveRef.current = false;
        pdfPinchStateRef.current = null;
        setIsPinching(false);
        commitPreview();
      }
    };

    scroller.addEventListener('wheel', onWheel, { passive: false });
    scroller.addEventListener('gesturestart', onGestureStart, { passive: false });
    scroller.addEventListener('gesturechange', onGestureChange, { passive: false });
    scroller.addEventListener('gestureend', onGestureEnd, { passive: false });
    scroller.addEventListener('touchstart', onTouchStart, { passive: false });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    scroller.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
    return () => {
      if (pinchRafRef.current !== null) {
        window.cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
      if (commitTimer !== null) {
        window.clearTimeout(commitTimer);
        commitTimer = null;
      }
      clearPreviewTransform();
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('gesturestart', onGestureStart);
      scroller.removeEventListener('gesturechange', onGestureChange);
      scroller.removeEventListener('gestureend', onGestureEnd);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEndOrCancel);
      scroller.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [pdfDoc, currentPage]);

  // Restore scroll midpoint after pinch-zoom scale updates
  useEffect(() => {
    const pending = pendingScrollAnchorRef.current;
    const scroller = scrollerRef.current;
    if (!pending || !scroller) return;
    pendingScrollAnchorRef.current = null;
    const raf = window.requestAnimationFrame(() => {
      const pageEl = pageRefsMap.current.get(pending.pageNumber);
      if (!pageEl || !scrollerRef.current) return;
      const pageRect = pageEl.getBoundingClientRect();
      const targetViewportX = pageRect.left + pending.anchorU * pageRect.width;
      const targetViewportY = pageRect.top + pending.anchorV * pageRect.height;
      scrollerRef.current.scrollLeft += targetViewportX - pending.midX;
      scrollerRef.current.scrollTop += targetViewportY - pending.midY;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [scale]);

  const toggleFullscreen = async () => {
    const el = readerShellRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen?.().catch(() => undefined);
      setIsFullscreen(false);
    } else {
      await el.requestFullscreen?.().catch(() => undefined);
      setIsFullscreen(true);
    }
  };

  const cropAreaToDataUrl = async (area: CapturedArea): Promise<string | null> => {
    if (!pdfDoc || !activeDoc) return null;
    const page = await pdfDoc.getPage(area.pageNumber);
    const renderScale = 2.5;
    const viewport = page.getViewport({ scale: renderScale });

    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = Math.floor(viewport.width);
    pageCanvas.height = Math.floor(viewport.height);
    const pageCtx = pageCanvas.getContext('2d');
    if (!pageCtx) throw new Error('Could not create canvas.');

    await page.render({ canvasContext: pageCtx, viewport }).promise;

    const pageAnns = (activeWorkspace?.annotations ?? []).filter(
      (a) => a.documentId === activeDoc.id && a.pageNumber === area.pageNumber
    );
    drawAnnotationsOnCanvas(
      pageCtx,
      pageAnns,
      pageCanvas.width,
      pageCanvas.height,
      renderScale
    );

    const pad = 6;
    const sx = Math.max(0, Math.floor(area.x * pageCanvas.width) - pad);
    const sy = Math.max(0, Math.floor(area.y * pageCanvas.height) - pad);
    const sw = Math.min(
      pageCanvas.width - sx,
      Math.max(4, Math.ceil(area.width * pageCanvas.width) + pad * 2)
    );
    const sh = Math.min(
      pageCanvas.height - sy,
      Math.max(4, Math.ceil(area.height * pageCanvas.height) + pad * 2)
    );

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cropCtx = cropCanvas.getContext('2d');
    if (!cropCtx) throw new Error('Could not crop area.');

    const hasClip =
      area.shapeMode === 'ellipse' ||
      area.shapeMode === 'triangle' ||
      (area.shapeMode === 'freehand' && (area.points?.length ?? 0) >= 3);

    if (area.shapeMode === 'ellipse') {
      cropCtx.save();
      cropCtx.beginPath();
      cropCtx.ellipse(sw / 2, sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2);
      cropCtx.clip();
    } else if (area.shapeMode === 'triangle') {
      cropCtx.save();
      cropCtx.beginPath();
      cropCtx.moveTo(sw / 2, 0);
      cropCtx.lineTo(sw, sh);
      cropCtx.lineTo(0, sh);
      cropCtx.closePath();
      cropCtx.clip();
    } else if (
      area.shapeMode === 'freehand' &&
      area.points &&
      area.points.length >= 3
    ) {
      cropCtx.save();
      cropCtx.beginPath();
      area.points.forEach((pt, idx) => {
        const px = ((pt.x - area.x) / Math.max(0.001, area.width)) * sw;
        const py = ((pt.y - area.y) / Math.max(0.001, area.height)) * sh;
        if (idx === 0) cropCtx.moveTo(px, py);
        else cropCtx.lineTo(px, py);
      });
      cropCtx.closePath();
      cropCtx.clip();
    }

    cropCtx.drawImage(pageCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
    if (hasClip) cropCtx.restore();

    return cropCanvas.toDataURL('image/png');
  };

  const extractAreaText = async (area: CapturedArea): Promise<string> => {
    if (!pdfDoc) return '';
    try {
      const page = await pdfDoc.getPage(area.pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const tol = 0.022;
      const minX = area.x - tol;
      const maxX = area.x + area.width + tol;
      const minY = area.y - tol;
      const maxY = area.y + area.height + tol;
      const words: string[] = [];

      for (const item of textContent.items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const tx = Util.transform(viewport.transform, item.transform);
        const nx = tx[4] / viewport.width;
        const ny = tx[5] / viewport.height;
        if (nx >= minX && nx <= maxX && ny >= minY && ny <= maxY) {
          words.push(item.str);
        }
      }
      return words.join(' ').replace(/\s+/g, ' ').trim();
    } catch {
      return '';
    }
  };

  const handleSendAreaToWorkspace = async (
    areaOverride?: CapturedArea,
    dropPos?: { canvasX?: number; canvasY?: number },
    keepSelection = false
  ) => {
    const area = areaOverride ?? capturedArea;
    if (!pdfDoc || !activeDoc || !area) return;

    if (!keepSelection) {
      setCapturedArea(null);
    }
    setTextSelection(null);
    window.getSelection()?.removeAllRanges();
    setIsBusy(true);

    try {
      const [extractedText, imageDataUrl] = await Promise.all([
        extractAreaText(area),
        cropAreaToDataUrl(area),
      ]);
      const rect: NormalizedRect = {
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
      };
      saveExcerpt({
        documentId: activeDoc.id,
        pageNumber: area.pageNumber,
        text: extractedText || `Captured region (p. ${area.pageNumber})`,
        imageDataUrl: imageDataUrl ?? undefined,
        color: activeColor,
        rects: [rect],
        canvasX: dropPos?.canvasX,
        canvasY: dropPos?.canvasY,
      });
      setDesktopRightTab('workspace');
      setMobileTab('workspace');
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Failed to send area to workspace.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  useEffect(() => {
    const onDropArea = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{
          area?: CapturedArea;
          canvasX?: number;
          canvasY?: number;
        }>
      ).detail;
      const area = detail?.area ?? capturedArea;
      if (area && detail) {
        void handleSendAreaToWorkspace(area, {
          canvasX: detail.canvasX,
          canvasY: detail.canvasY,
        });
      }
    };
    window.addEventListener('agrasandhani:drop-area', onDropArea);
    return () => {
      window.removeEventListener('agrasandhani:drop-area', onDropArea);
    };
  });

  useEffect(() => {
    const onClearJumpHighlight = () => {
      setJumpHighlight(null);
      setPulsingAnnotationId(null);
    };
    window.addEventListener('agrasandhani:clear-jump-highlight', onClearJumpHighlight);
    return () => {
      window.removeEventListener(
        'agrasandhani:clear-jump-highlight',
        onClearJumpHighlight
      );
    };
  }, []);

  // Unselect captured area when clicking outside it (e.g. on another page area or Workspace)
  useEffect(() => {
    if (!capturedArea) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.capture-area-overlay, .capture-drag-pill, .markup-toolbar')) {
        return;
      }
      setCapturedArea(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCapturedArea(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [capturedArea]);

  useEffect(() => {
    if (activeTool !== 'capture-area') {
      setCapturedArea(null);
    }
    if (activeTool !== 'move') {
      setSelectedAnnotationId(null);
    }
  }, [activeTool]);

  // Reset active PDF tool back to default when clicking empty background or switching to Workspace
  useEffect(() => {
    if (activeTool === 'text-select' && !shapesBarOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          '.pdf-page-container, .floating-left-rail, .markup-toolbar, .pdf-toolbar, .pdf-thumbnails-sidebar, .lt-menu-drawer, .floating-popover, .digest-drawer, .pdf-search-panel, .unified-workspace-topbar'
        )
      ) {
        return;
      }
      setActiveTool('text-select');
      setShapesBarOpen(false);
      setCapturedArea(null);
      setTextSelection(null);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [activeTool, shapesBarOpen]);

  const handleExportPagePng = async (area?: CapturedArea) => {
    if (!pdfDoc || !activeDoc) return;
    const targetPage = area?.pageNumber ?? currentPage;
    setIsBusy(true);
    try {
      const page = await pdfDoc.getPage(targetPage);
      const exportScale = 2;
      const viewport = page.getViewport({ scale: exportScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not create export canvas.');

      await page.render({ canvasContext: ctx, viewport }).promise;
      const pageAnns = (activeWorkspace?.annotations ?? []).filter(
        (a) => a.documentId === activeDoc.id && a.pageNumber === targetPage
      );
      drawAnnotationsOnCanvas(
        ctx,
        pageAnns,
        canvas.width,
        canvas.height,
        exportScale
      );

      let outCanvas = canvas;
      if (area) {
        const sx = Math.floor(area.x * canvas.width);
        const sy = Math.floor(area.y * canvas.height);
        const sw = Math.max(2, Math.floor(area.width * canvas.width));
        const sh = Math.max(2, Math.floor(area.height * canvas.height));
        const cropped = document.createElement('canvas');
        cropped.width = sw;
        cropped.height = sh;
        const croppedCtx = cropped.getContext('2d');
        if (!croppedCtx) throw new Error('Could not crop export image.');
        croppedCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
        outCanvas = cropped;
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob(resolve, 'image/png')
      );
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const filename = `${activeDoc.title.replace(/[^a-z0-9]/gi, '_')}_page_${targetPage}${area ? '_area' : ''}.png`;
        await exportBinaryFile(bytes, filename, 'image/png');
      }
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Failed to export image.'
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleMoveAnnotation = (ann: PdfAnnotation, dx: number, dy: number) => {
    if (ann.annotationType === 'shape' && ann.position.shape) {
      const s = ann.position.shape;
      updateAnnotation(ann.id, {
        position: {
          ...ann.position,
          shape: {
            ...s,
            x1: s.x1 + dx,
            y1: s.y1 + dy,
            x2: s.x2 + dx,
            y2: s.y2 + dy,
          },
        },
      });
    } else if (ann.annotationType === 'ink') {
      updateAnnotation(ann.id, {
        position: {
          ...ann.position,
          inkStrokes: (ann.position.inkStrokes ?? []).map((stroke) => ({
            ...stroke,
            points: stroke.points.map((pt) => ({
              x: pt.x + dx,
              y: pt.y + dy,
            })),
          })),
        },
      });
    } else if (
      ann.annotationType === 'highlight' ||
      ann.annotationType === 'underline' ||
      ann.annotationType === 'comment'
    ) {
      updateAnnotation(ann.id, {
        position: {
          ...ann.position,
          rects: ann.position.rects.map((r) => ({
            ...r,
            x: Math.min(Math.max(0, 1 - r.width), Math.max(0, r.x + dx)),
            y: Math.min(Math.max(0, 1 - r.height), Math.max(0, r.y + dy)),
          })),
        },
      });
    } else if (ann.annotationType === 'text-note') {
      updateAnnotation(ann.id, {
        position: {
          ...ann.position,
          rects: ann.position.rects.map((r) => ({
            ...r,
            x: Math.min(0.92, Math.max(0, r.x + dx)),
            y: Math.min(0.95, Math.max(0, r.y + dy)),
          })),
        },
      });
    }
  };

  // Detect Apple Pencil vs Hand Touch cleanly inside the PDF pane without pinch/double-tap zooming
  const handleScrollerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const kind = readerTrackerRef.current.markDown(e.nativeEvent);
    if (kind === 'pencil' || kind === 'hand') {
      setDetectedInput(kind);
    }
    if (kind === 'palm') return;
    setJumpHighlight(null);
    setPulsingAnnotationId(null);
    setTextSelection(null);
    window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
  };

  const handleScrollerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const kind = classifyPointerInput(e.nativeEvent);
    if (kind === 'palm') {
      e.stopPropagation();
    }
  };

  const handleScrollerPointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    readerTrackerRef.current.markUpOrCancel(e.nativeEvent);
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeWorkspace) return;
    try {
      const lowerName = file.name.toLowerCase();
      if (
        lowerName.endsWith('.txt') ||
        lowerName.endsWith('.md') ||
        lowerName.endsWith('.html') ||
        lowerName.endsWith('.htm')
      ) {
        const raw = await file.text();
        const text =
          lowerName.endsWith('.html') || lowerName.endsWith('.htm')
            ? new DOMParser().parseFromString(raw, 'text/html').body?.textContent ??
              raw
            : raw;
        await importWebTextAsPdf(
          activeWorkspace.project.id,
          file.name.replace(/\.[^.]+$/, ''),
          '',
          text.trim() || file.name
        );
      } else {
        await importPdfToProject(activeWorkspace.project.id, file);
      }
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Failed to import file.'
      );
    }
  };

  const handleReplaceFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !replacingDocId) return;
    try {
      await replaceDocumentPdf(replacingDocId, file);
      setPdfError(null);
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : 'Failed to replace file.'
      );
    } finally {
      setReplacingDocId(null);
    }
  };

  const runOcrCurrentPage = async () => {
    if (!pdfDoc || !activeDoc || ocrBusy) return;
    setOcrBusy(true);
    setOcrProgress('Preparing page image…');
    try {
      const page = await pdfDoc.getPage(currentPage);
      const viewport = page.getViewport({ scale: 2.5 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      await page.render({ canvasContext: ctx, viewport }).promise;
      const dataUrl = canvas.toDataURL('image/png');
      const result = await recognizeImage(dataUrl, (pct) =>
        setOcrProgress(`OCR recognizing… ${pct}%`)
      );
      if (!result.text) {
        setOcrProgress('OCR found no text on this page.');
        return;
      }
      saveOcrPage(activeDoc.id, currentPage, {
        imgW: viewport.width,
        imgH: viewport.height,
        words: result.words,
      });
      window.dispatchEvent(
        new CustomEvent('agrasandhani:ocr-saved', {
          detail: { documentId: activeDoc.id, pageNumber: currentPage },
        })
      );
      setOcrResult({ pageNumber: currentPage, text: result.text });
      setOcrProgress(null);
    } catch (err) {
      setOcrProgress(
        `OCR failed: ${err instanceof Error ? err.message : 'unknown error'}`
      );
    } finally {
      setOcrBusy(false);
    }
  };

  const handleApplySelectionMarkup = (type: 'highlight' | 'underline') => {
    if (!activeDoc || !textSelection) return;
    const created = addAnnotation({
      documentId: activeDoc.id,
      pageNumber: textSelection.pageNumber,
      selectedText: textSelection.text,
      surroundingContext: textSelection.surroundingContext,
      annotationType: type,
      color: activeColor,
      rects: textSelection.rects,
      comment: '',
    });
    if (created?.id) {
      setPulsingAnnotationId(created.id);
      window.setTimeout(() => setPulsingAnnotationId(null), 1400);
    }
    window.getSelection()?.removeAllRanges();
    setTextSelection(null);
  };

  const handleSendSelectionToWorkspace = () => {
    if (!textSelection || !activeDoc) return;
    const ann = addAnnotation({
      documentId: activeDoc.id,
      pageNumber: textSelection.pageNumber,
      selectedText: textSelection.text,
      surroundingContext: textSelection.surroundingContext,
      annotationType: 'highlight',
      color: activeColor,
      rects: textSelection.rects,
      comment: '',
    });
    saveExcerpt({
      documentId: activeDoc.id,
      pageNumber: textSelection.pageNumber,
      text: textSelection.text,
      surroundingContext: textSelection.surroundingContext,
      color: activeColor,
      annotationId: ann?.id,
      rects: textSelection.rects,
      comment: '',
    });
    setDesktopRightTab('workspace');
    setMobileTab('workspace');
    window.getSelection()?.removeAllRanges();
    setTextSelection(null);
  };

  const docAnnotations = (activeWorkspace?.annotations ?? []).filter(
    (ann) => ann.documentId === activeDoc?.id
  );
  const allAnnotations = activeWorkspace?.annotations ?? [];
  const scrollIndicators = buildScrollIndicators(pageCount, [
    ...annotationIndicatorInputs(docAnnotations),
    ...Array.from(
      new Set(
        searchMatches
          .filter((m) => m.documentId === activeDoc?.id)
          .map((m) => m.pageNumber)
      )
    ).map((p) => ({
      pageNumber: p,
      kind: 'search' as const,
      label: `Search result p.${p}`,
    })),
    ...((activeDoc?.bookmarkedPages ?? []) as number[]).map((p) => ({
      pageNumber: p,
      kind: 'bookmark' as const,
      label: `Bookmark p.${p}`,
    })),
  ]);
  const pinnedAnnotations = allAnnotations.filter((ann) =>
    pinnedCompareIds.includes(ann.id)
  );
  const conflictFlags = findConflicts(
    pinnedAnnotations.map((ann) => ({
      id: ann.id,
      text: ann.selectedText || ann.surroundingContext || '',
      label: `${documents.find((d) => d.id === ann.documentId)?.title ?? 'Doc'} · p.${ann.pageNumber}`,
    }))
  );
  const handleAddPinnedComment = () => {
    const pinned = pinnedAnnotations.filter((ann) => ann.selectedText);
    if (pinned.length < 2) return;
    const comment = multiComment.trim();
    const title = `Multi-passage comment · p.${pinned[0].pageNumber}`;
    const body = [
      comment ? `Comment: ${comment}` : 'Comment on multiple passages:',
      '',
      ...pinned.map(
        (ann, idx) =>
          `${idx + 1}. [${documents.find((d) => d.id === ann.documentId)?.title ?? 'Doc'} · p.${ann.pageNumber}] ${ann.selectedText}`
      ),
    ].join('\n');
    addIdeaCard(title, body, 'yellow');
    setMultiComment('');
    setMultiCommentMsg(
      `Added a comment linking ${pinned.length} passages to the workspace.`
    );
  };
  const activeSearchPage =
    searchMatches[activeMatchIndex]?.documentId === activeDoc?.id
      ? searchMatches[activeMatchIndex]?.pageNumber
      : null;

  const zoomPercent = Math.round(scale * 100);

  return (
    <section
      ref={readerShellRef}
      className={`pdf-reader-shell ${isFullscreen ? 'is-fullscreen' : ''}`}
      aria-label="Document & Markup Reader"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        if (!activeWorkspace || !e.dataTransfer.files?.length) return;
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files);
        void (async () => {
          for (const file of files) {
            try {
              const lowerName = file.name.toLowerCase();
              if (
                lowerName.endsWith('.txt') ||
                lowerName.endsWith('.md') ||
                lowerName.endsWith('.html') ||
                lowerName.endsWith('.htm')
              ) {
                const raw = await file.text();
                await importWebTextAsPdf(
                  activeWorkspace.project.id,
                  file.name.replace(/\.[^.]+$/, ''),
                  '',
                  raw.trim() || file.name
                );
              } else {
                await importPdfToProject(activeWorkspace.project.id, file);
              }
            } catch (err) {
              setPdfError(
                err instanceof Error ? err.message : 'Failed to import dropped file.'
              );
            }
          }
        })();
      }}
    >
      <PaneToolOptionsPortal selector="[data-pdf-toolbar-slot]">
        <div className="pdf-toolbar">
        <div className="pdf-toolbar-group pdf-toolbar-doc-group">
          <button
            type="button"
            className="icon-btn"
            onClick={closeProject}
            title="Back to Home (Project Library)"
            aria-label="Back to Home"
          >
            <House size={15} />
          </button>

          <button
            type="button"
            className={`icon-btn ${drawerOpen ? 'active' : ''}`}
            onClick={() => setDrawerOpen((prev) => !prev)}
            title="Documents & Outline"
            aria-label="Toggle Documents & Outline Drawer"
          >
            <Menu size={15} />
          </button>

          {documents.length > 0 && (
            <select
              className="doc-select"
              value={activeDoc?.id ?? ''}
              onChange={(e) => setActiveDocumentId(e.target.value)}
              aria-label="Select document"
            >
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={() => importInputRef.current?.click()}
            title="Import new PDF or Image"
            aria-label="Import new PDF or Image"
          >
            <FilePlus2 size={15} />
          </button>

          {!isCompactToolbar && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setWebStatus(null);
                setWebModalOpen(true);
              }}
              title="Search the Web"
            >
              <Globe size={15} />
            </button>
          )}

          <input
            ref={importInputRef}
            type="file"
            accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp,.txt,.md,.html,.htm"
            className="sr-only"
            onChange={handleImportFileChange}
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept="application/pdf,.pdf,image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            className="sr-only"
            onChange={handleReplaceFileChange}
          />
        </div>

        {activeDoc && (
          <div className="pdf-toolbar-group">
            <button
              type="button"
              className="icon-btn"
              onClick={() => goToPage(currentPage - 1)}
              disabled={currentPage <= 1}
              aria-label="Previous page"
            >
              <ChevronLeft size={15} />
            </button>

            <span className="page-indicator">
              <input
                type="number"
                min={1}
                max={pageCount || 1}
                value={currentPage}
                onChange={(e) => goToPage(Number(e.target.value) || 1)}
                aria-label="Current page"
              />
              <span>/ {pageCount || 1}</span>
            </span>

            <button
              type="button"
              className="icon-btn"
              onClick={() => goToPage(currentPage + 1)}
              disabled={currentPage >= pageCount}
              aria-label="Next page"
            >
              <ChevronRight size={15} />
            </button>

            {!isCompactToolbar && (
              <>
                <span className="toolbar-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={undoAnnotation}
                  disabled={!canUndoAnnotation}
                  title="Undo"
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={redoAnnotation}
                  disabled={!canRedoAnnotation}
                  title="Redo"
                >
                  <Redo2 size={15} />
                </button>
              </>
            )}

            <span className="toolbar-divider" aria-hidden="true" />

            {!isCompactToolbar && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  autoFitRef.current = false;
                  setScale((prev) =>
                    Math.max(0.25, Number((prev - 0.15).toFixed(2)))
                  );
                }}
                title="Zoom out"
              >
                <ZoomOut size={15} />
              </button>
            )}

            <select
              className="relation-select"
              style={{ padding: '2px 4px', fontSize: 11.5 }}
              value={String(zoomPercent)}
              onChange={(e) => {
                autoFitRef.current = false;
                setScale(Number((Number(e.target.value) / 100).toFixed(2)));
              }}
              aria-label="PDF zoom percentage"
              title="PDF zoom level (up to 200%)"
            >
              {!ZOOM_OPTIONS.includes(zoomPercent as (typeof ZOOM_OPTIONS)[number]) && (
                <option value={String(zoomPercent)}>{zoomPercent}%</option>
              )}
              {ZOOM_OPTIONS.map((pct) => (
                <option key={pct} value={String(pct)}>
                  {pct}%
                </option>
              ))}
            </select>

            {!isCompactToolbar && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => {
                  autoFitRef.current = false;
                  setScale((prev) =>
                    Math.min(2, Number((prev + 0.15).toFixed(2)))
                  );
                }}
                title="Zoom in (up to 200%)"
              >
                <ZoomIn size={15} />
              </button>
            )}

            <button
              type="button"
              className={`icon-btn ${searchOpen ? 'active' : ''}`}
              onClick={() => setSearchOpen((prev) => !prev)}
              title="Search (Ctrl/Cmd+F)"
            >
              <Search size={15} />
            </button>

            {isCompactToolbar ? (
              <div className="pdf-more-wrap" ref={moreWrapRef}>
                <button
                  type="button"
                  className={`icon-btn ${moreMenuOpen ? 'active' : ''}`}
                  onClick={() => setMoreMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={moreMenuOpen}
                  aria-label="More PDF controls"
                  title="More PDF controls"
                >
                  <EllipsisVertical size={15} />
                </button>
                {moreMenuOpen && createPortal(
                  <div ref={positionMoreMenu} className="compact-menu-popover app-fixed-popover" role="menu">
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        importInputRef.current?.click();
                      }}
                    >
                      <FilePlus2 size={14} />
                      <span>Import PDF / Image</span>
                    </button>
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setWebStatus(null);
                        setWebModalOpen(true);
                      }}
                    >
                      <Globe size={14} />
                      <span>Search the Web</span>
                    </button>
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      disabled={!canUndoAnnotation}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        undoAnnotation();
                      }}
                    >
                      <Undo2 size={14} />
                      <span>Undo markup</span>
                    </button>
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      disabled={!canRedoAnnotation}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        redoAnnotation();
                      }}
                    >
                      <Redo2 size={14} />
                      <span>Redo markup</span>
                    </button>
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void fitToWidth();
                      }}
                    >
                      <Maximize2 size={14} />
                      <span>Fit to width</span>
                    </button>
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      disabled={isBusy}
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void handleExportPagePng();
                      }}
                    >
                      <Camera size={14} />
                      <span>Export Page PNG</span>
                    </button>
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setCompareOpen((prev) => !prev);
                      }}
                    >
                      <Columns2 size={14} />
                      <span>Compare Highlights &amp; Passages</span>
                    </button>
                    <button
                      type="button"
                      className="compact-menu-item"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        void toggleFullscreen();
                      }}
                    >
                      {isFullscreen ? <Minimize size={14} /> : <Maximize size={14} />}
                      <span>{isFullscreen ? 'Exit full-screen' : 'Full-screen'}</span>
                    </button>
                  </div>,
                  document.body
                )}
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void fitToWidth()}
                  title="Fit to width (Cmd+0)"
                >
                  <Maximize2 size={15} />
                </button>
                <button
                  type="button"
                  className={`icon-btn ${compareOpen ? 'active' : ''}`}
                  onClick={() => setCompareOpen((prev) => !prev)}
                  title="Compare Highlights & Passages"
                >
                  <Columns2 size={15} />
                </button>
                <span className="toolbar-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleExportPagePng()}
                  disabled={isBusy}
                  title="Export Page PNG"
                >
                  <Camera size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void toggleFullscreen()}
                  title="Full-screen"
                >
                  {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
                </button>
              </>
            )}
          </div>
        )}
        </div>
      </PaneToolOptionsPortal>

      {activeDoc && activeTool === 'text-select' && !shapesBarOpen && (
        <div
          className="markup-toolbar"
          role="toolbar"
          aria-label="Highlight and underline options"
        >
          <div className="markup-tools-group">
            <span
              className="text-xs font-semibold muted-text"
              style={{ marginRight: 4 }}
            >
              Highlight:
            </span>
            {HIGHLIGHT_COLOR_OPTIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`color-dot dot-${c.id} ${
                  activeColor === c.id ? 'selected' : ''
                }`}
                style={{ width: 18, height: 18 }}
                onClick={() => setActiveColor(c.id)}
                title={`Highlight color: ${c.label}`}
                aria-label={`Highlight color ${c.label}`}
              />
            ))}
            <span className="toolbar-divider" aria-hidden="true" />
            <button
              type="button"
              className={`icon-btn ${
                autoMode === 'highlight' ? 'active' : ''
              }`}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                if (textSelection) {
                  handleApplySelectionMarkup('highlight');
                  return;
                }
                setActiveTool('text-select');
                setAutoMode((prev) =>
                  prev === 'highlight' ? 'popover' : 'highlight'
                );
              }}
              title={
                textSelection
                  ? 'Highlight selected text'
                  : autoMode === 'highlight'
                    ? 'Marker ON — drag on text to highlight (Pencil, mouse, or finger; page will not scroll)'
                    : 'Activate Marker (drag on text to highlight, or long-press then tap Highlight)'
              }
              aria-label="Highlight text"
            >
              <Highlighter size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${
                autoMode === 'underline' ? 'active' : ''
              }`}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                if (textSelection) {
                  handleApplySelectionMarkup('underline');
                  return;
                }
                setActiveTool('text-select');
                setAutoMode((prev) =>
                  prev === 'underline' ? 'popover' : 'underline'
                );
              }}
              title={
                textSelection
                  ? 'Underline selected text'
                  : autoMode === 'underline'
                    ? 'Pencil Underline ON (or long-press text then tap Underline)'
                    : 'Activate Underline'
              }
              aria-label="Underline text"
            >
              <Underline size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={ocrBusy}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => void runOcrCurrentPage()}
              title="OCR this page — turn scanned/handwritten text into selectable text"
              aria-label="OCR this page"
            >
              <ScanText size={15} />
            </button>
            {ocrProgress && (
              <span className="text-xs muted-text" role="status">{ocrProgress}</span>
            )}
            {textSelection && (
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onPointerDown={(e) => e.preventDefault()}
                onClick={handleSendSelectionToWorkspace}
                title="Send selected text to Workspace"
              >
                <BookmarkPlus size={13} />
                <span>Send to Workspace</span>
              </button>
            )}
            {textSelection && activeDoc && (
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() =>
                  beginLinkFrom(
                    pdfAreaEndpoint({
                      documentId: activeDoc.id,
                      pageNumber: textSelection.pageNumber,
                      text: textSelection.text,
                      rects: textSelection.rects,
                    })
                  )
                }
                title="Link selected text with Magic Pencil"
                aria-label="Link selected text"
              >
                <Spline size={13} />
                <span>Link</span>
              </button>
            )}
          </div>
        </div>
      )}

      {activeDoc && activeTool === 'text-note' && (
        <div
          className="markup-toolbar"
          role="toolbar"
          aria-label="Add text on PDF"
          style={{ display: 'flex', alignItems: 'center', gap: 8 }}
        >
          {pendingTextNote ? (
            <form
              style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}
              onSubmit={(e) => {
                e.preventDefault();
                const text = pendingTextDraft.trim();
                if (!text) return;
                addAnnotation({
                  documentId: activeDoc.id,
                  pageNumber: pendingTextNote.pageNumber,
                  selectedText: text,
                  annotationType: 'text-note',
                  color: activeColor,
                  strokeColor,
                  rects: [
                    {
                      x: Math.min(0.85, Math.max(0, pendingTextNote.x)),
                      y: Math.min(0.94, Math.max(0, pendingTextNote.y)),
                      width: 0.18,
                      height: 0.04,
                    },
                  ],
                  comment: text,
                });
                setPendingTextNote(null);
                setPendingTextDraft('');
              }}
            >
              <input
                type="text"
                value={pendingTextDraft}
                onChange={(e) => setPendingTextDraft(e.target.value)}
                placeholder={`Type text for page ${pendingTextNote.pageNumber}…`}
                autoFocus
                style={{
                  flex: 1,
                  minWidth: 140,
                  padding: '4px 10px',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 6,
                  fontSize: 13,
                }}
              />
              <button type="submit" className="btn btn-primary btn-xs">
                Add Text
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => {
                  setPendingTextNote(null);
                  setPendingTextDraft('');
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <span className="text-xs muted-text">
              Tap anywhere on the PDF page to add text.
            </span>
          )}
        </div>
      )}

      {activeDoc && activeTool === 'capture-area' && (
        <div
          className="markup-toolbar"
          role="toolbar"
          aria-label="Capture area shape"
        >
          <div className="markup-tools-group">
            <span
              className="text-xs font-semibold muted-text"
              style={{ marginRight: 4 }}
            >
              Capture Shape:
            </span>
            <button
              type="button"
              className={`icon-btn ${captureShapeMode === 'rect' ? 'active' : ''}`}
              onClick={() => setCaptureShapeMode('rect')}
              title="Capture Rectangle"
            >
              <Square size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${captureShapeMode === 'ellipse' ? 'active' : ''}`}
              onClick={() => setCaptureShapeMode('ellipse')}
              title="Capture Circle / Ellipse"
            >
              <Circle size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${captureShapeMode === 'triangle' ? 'active' : ''}`}
              onClick={() => setCaptureShapeMode('triangle')}
              title="Capture Triangle"
            >
              <Triangle size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${captureShapeMode === 'freehand' ? 'active' : ''}`}
              onClick={() => setCaptureShapeMode('freehand')}
              title="Capture Freehand Lasso"
            >
              <PenTool size={15} />
            </button>
          </div>
        </div>
      )}

      {activeDoc &&
        (shapesBarOpen ||
          activeTool === 'ink' ||
          activeTool === 'rect' ||
          activeTool === 'ellipse' ||
          activeTool === 'triangle' ||
          activeTool === 'arrow' ||
          activeTool === 'line') && (
          <div
            className="markup-toolbar"
            role="toolbar"
            aria-label="Shape and stroke options"
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'nowrap',
              gap: 10,
              overflowX: 'auto',
              scrollbarWidth: 'none',
            }}
          >
            {(shapesBarOpen ||
              activeTool === 'rect' ||
              activeTool === 'ellipse' ||
              activeTool === 'triangle' ||
              activeTool === 'arrow' ||
              activeTool === 'line') && (
              <>
                <div
                  className="markup-tools-group"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    flexWrap: 'nowrap',
                    flexShrink: 0,
                    gap: 4,
                  }}
                >
                  <button
                    type="button"
                    className={`icon-btn ${activeTool === 'rect' ? 'active' : ''}`}
                    onClick={() => setActiveTool('rect')}
                    title="Rectangle"
                  >
                    <Square size={15} />
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${activeTool === 'ellipse' ? 'active' : ''}`}
                    onClick={() => setActiveTool('ellipse')}
                    title="Circle / Ellipse"
                  >
                    <Circle size={15} />
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${activeTool === 'triangle' ? 'active' : ''}`}
                    onClick={() => setActiveTool('triangle')}
                    title="Triangle"
                  >
                    <Triangle size={15} />
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${activeTool === 'arrow' ? 'active' : ''}`}
                    onClick={() => setActiveTool('arrow')}
                    title="Arrow"
                  >
                    <ArrowUpRight size={15} />
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${activeTool === 'line' ? 'active' : ''}`}
                    onClick={() => setActiveTool('line')}
                    title="Line"
                  >
                    <Minus size={15} />
                  </button>
                </div>
                <span
                  className="toolbar-divider"
                  style={{ width: 1, height: 18, flexShrink: 0 }}
                />
              </>
            )}

            <div
              className="markup-tools-group"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                flexWrap: 'nowrap',
                flexShrink: 0,
                gap: 6,
              }}
            >
              {INK_STROKE_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`color-dot ${strokeColor === hex ? 'selected' : ''}`}
                  style={{ background: hex, width: 18, height: 18 }}
                  onClick={() => setStrokeColor(hex)}
                  aria-label={`Stroke color ${hex}`}
                />
              ))}
              <div
                className="inline-flex"
                role="group"
                aria-label="Pen nib style"
                style={{ gap: 2 }}
              >
                {(
                  [
                    { id: 'pen', label: 'Pen', title: 'Pressure-sensitive Pen' },
                    { id: 'highlighter', label: 'Marker', title: 'Translucent Highlighter Marker' },
                    { id: 'calligraphy', label: 'Nib', title: 'Tilt & Pressure Calligraphy Nib' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`btn btn-xs ${strokeStyle === s.id ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      setStrokeStyle(s.id);
                      if (activeTool === 'eraser') setActiveTool('ink');
                    }}
                    title={s.title}
                    aria-pressed={strokeStyle === s.id}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <select
                className="relation-select"
                value={strokeWidth}
                onChange={(e) => setStrokeWidth(Number(e.target.value))}
                aria-label="Stroke width"
              >
                {INK_STROKE_WIDTHS.map((w) => (
                  <option key={w} value={w}>
                    {w}px
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={`btn btn-xs ${pencilOnly ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  pencilOnlyTouchedRef.current = true;
                  setPencilOnly((prev) => !prev);
                }}
                title="Ignore hand touch while drawing with Apple Pencil (lets 1 finger scroll)"
                aria-pressed={pencilOnly}
              >
                <PenTool size={12} />
                <span>{pencilOnly ? 'Pencil Only: ON' : 'Pencil + Hand'}</span>
              </button>
              <button
                type="button"
                className={`btn btn-xs ${fingerDraw ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  const next = !fingerDraw;
                  setFingerDraw(next);
                  updateSettings({ fingerDraw: next });
                }}
                title="Finger Draw: finger touch draws/highlights like a stylus (overrides Pencil Only)"
                aria-pressed={fingerDraw}
              >
                <Hand size={12} />
                <span>{fingerDraw ? 'Finger Draw: ON' : 'Finger Draw'}</span>
              </button>
              {detectedInput && (
                <span className="input-mode-badge" aria-live="polite">
                  {detectedInput === 'pencil' ? 'Apple Pencil' : 'Hand Touch'}
                </span>
              )}
            </div>
          </div>
        )}

      {activeDoc && capturedArea && (
        <div
          className="captured-area-bar"
          role="region"
          aria-label="Captured area actions"
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'nowrap',
            gap: 8,
            whiteSpace: 'nowrap',
          }}
        >
          <div
            className="inline-flex items-center gap-2"
            style={{ flexShrink: 0, flexWrap: 'nowrap' }}
          >
            <span className="text-xs font-semibold" style={{ whiteSpace: 'nowrap' }}>
              p.{capturedArea.pageNumber}
            </span>
            <span
              className="capture-drag-pill"
              style={{ position: 'static', transform: 'none', flexShrink: 0 }}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/agrasandhani-area', '1');
                e.dataTransfer.setData('text/plain', 'Captured area');
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onDragEnd={(e) => {
                if (e.dataTransfer.dropEffect !== 'none') {
                  setCapturedArea(null);
                }
              }}
              title="Drag and drop onto Workspace or Notes"
              aria-label="Drag to Workspace"
            >
              ⋮⋮ Drag
            </span>
          </div>

          <div
            className="inline-flex items-center gap-2"
            style={{ flexWrap: 'nowrap', flexShrink: 0 }}
          >
            <button
              type="button"
              className="btn btn-primary btn-xs"
              disabled={isBusy}
              onClick={() => void handleSendAreaToWorkspace()}
              title="Send captured area to Workspace"
              aria-label="Send to Workspace"
            >
              <BookmarkPlus size={13} />
              <span>{isBusy ? 'Adding…' : 'Send'}</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() =>
                beginLinkFrom(
                  pdfAreaEndpoint({
                    documentId: activeDoc.id,
                    pageNumber: capturedArea.pageNumber,
                    text: `Captured area · page ${capturedArea.pageNumber}`,
                    rects: [
                      {
                        x: capturedArea.x,
                        y: capturedArea.y,
                        width: capturedArea.width,
                        height: capturedArea.height,
                      },
                    ],
                  })
                )
              }
              title="Link this area with Magic Pencil"
              aria-label="Link captured area"
            >
              <Spline size={13} />
              <span>Link</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              disabled={isBusy}
              onClick={() => void handleExportPagePng(capturedArea)}
              title="Export captured area as PNG"
              aria-label="Export Area PNG"
            >
              <Camera size={13} />
              <span>PNG</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => {
                setCapturedArea(null);
              }}
            >
              <X size={13} />
              <span>Clear</span>
            </button>
          </div>
        </div>
      )}

      {compareOpen && (
        <div className="digest-drawer">
          <div className="doc-manager-header">
            <strong>
              Consolidated Highlights &amp; Passage Compare (
              {allAnnotations.length})
            </strong>
            <div className="inline-flex items-center gap-2">
              <label className="text-xs muted-text inline-flex items-center gap-1">
                Context:
                <input
                  type="range"
                  min={40}
                  max={280}
                  step={40}
                  value={compareContextChars}
                  onChange={(e) => setCompareContextChars(Number(e.target.value))}
                />
              </label>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setCompareOpen(false)}
                aria-label="Close compare view"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {pinnedCompareIds.length > 0 && (
            <div className="compare-side-by-side">
              {allAnnotations
                .filter((ann) => pinnedCompareIds.includes(ann.id))
                .map((ann) => {
                  const doc = documents.find((d) => d.id === ann.documentId);
                  return (
                    <div key={ann.id} className="compare-slot">
                      <div className="excerpt-source-row">
                        <span className="excerpt-source-title">
                          {doc?.title ?? 'Doc'} · p. {ann.pageNumber}
                        </span>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() =>
                            setPinnedCompareIds((prev) =>
                              prev.filter((id) => id !== ann.id)
                            )
                          }
                          aria-label="Unpin passage"
                        >
                          <X size={12} />
                        </button>
                      </div>
                      <p className="text-sm">
                        {(ann.surroundingContext || ann.selectedText).slice(
                          0,
                          compareContextChars + ann.selectedText.length
                        )}
                      </p>
                    </div>
                  );
                })}
            </div>
          )}

          {pinnedCompareIds.length > 1 && (
            <div className="multi-comment-row">
              <input
                type="text"
                value={multiComment}
                onChange={(e) => setMultiComment(e.target.value)}
                placeholder="Comment on pinned passages…"
                aria-label="Comment on pinned passages"
              />
              <button
                type="button"
                className="btn btn-secondary btn-xs"
                onClick={handleAddPinnedComment}
              >
                Add comment ({pinnedCompareIds.length})
              </button>
              {multiCommentMsg && (
                <span className="text-xs muted-text" role="status">
                  {multiCommentMsg}
                </span>
              )}
            </div>
          )}

          {conflictFlags.length > 0 && (
            <div className="conflict-list">
              <strong>Possible conflicts ({conflictFlags.length})</strong>
              {conflictFlags.map((flag, idx) => {
                const annA = allAnnotations.find((a) => a.id === flag.passageA.id);
                const annB = allAnnotations.find((a) => a.id === flag.passageB.id);
                return (
                  <div key={idx} className="conflict-flag">
                    <div className="conflict-reason">{flag.reasons.join(' · ')}</div>
                    <div className="compare-side-by-side">
                      {[annA, annB].map((ann, slot) => {
                        const passage = slot === 0 ? flag.passageA : flag.passageB;
                        return (
                          <div key={slot} className="compare-slot">
                            <div className="excerpt-source-row">
                              <span className="excerpt-source-title">{passage.label}</span>
                              {ann && (
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-xs"
                                  onClick={() =>
                                    jumpToLocation(ann.documentId, ann.pageNumber, ann.id)
                                  }
                                >
                                  Jump
                                </button>
                              )}
                            </div>
                            <p className="text-sm">
                              {passage.text.slice(0, compareContextChars + 160)}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="digest-list">
            {allAnnotations
              .filter((ann) => ann.annotationType !== 'ink' && ann.selectedText)
              .map((ann) => {
                const doc = documents.find((d) => d.id === ann.documentId);
                const isPinned = pinnedCompareIds.includes(ann.id);
                return (
                  <div key={ann.id} className="digest-row">
                    <button
                      type="button"
                      className="digest-jump"
                      onClick={() =>
                        jumpToLocation(ann.documentId, ann.pageNumber, ann.id)
                      }
                    >
                      <span className="badge badge-blue">
                        {doc?.title ?? 'Doc'} · p. {ann.pageNumber}
                      </span>
                      <span className="text-sm">
                        {(ann.surroundingContext || ann.selectedText).slice(
                          0,
                          compareContextChars
                        )}
                        …
                      </span>
                    </button>
                    <button
                      type="button"
                      className={`btn btn-xs ${
                        isPinned ? 'btn-primary' : 'btn-secondary'
                      }`}
                      onClick={() =>
                        setPinnedCompareIds((prev) =>
                          isPinned
                            ? prev.filter((id) => id !== ann.id)
                            : [...prev.slice(-2), ann.id]
                        )
                      }
                    >
                      {isPinned ? 'Pinned' : 'Compare'}
                    </button>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {ocrResult && activeDoc && (
        <div
          className="digest-drawer"
          role="region"
          aria-label="OCR extracted text"
        >
          <div className="doc-manager-header">
            <strong>OCR Text — Page {ocrResult.pageNumber}</strong>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={() => {
                  saveExcerpt({
                    documentId: activeDoc.id,
                    pageNumber: ocrResult.pageNumber,
                    text: ocrResult.text,
                    color: activeColor,
                  });
                  setDesktopRightTab('workspace');
                  setMobileTab('workspace');
                }}
              >
                <BookmarkPlus size={13} />
                <span>Send to Workspace</span>
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setOcrResult(null)}
                aria-label="Close OCR text"
              >
                <X size={14} />
              </button>
            </div>
          </div>
          <p
            className="text-sm"
            style={{
              whiteSpace: 'pre-wrap',
              maxHeight: 140,
              overflowY: 'auto',
              margin: 0,
            }}
          >
            {ocrResult.text}
          </p>
        </div>
      )}

      {searchOpen && activeDoc && (
        <div className="pdf-search-panel">
          <div className="pdf-search-bar">
            <Search size={15} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search PDF text and page notes…"
              autoFocus
              aria-label="Search text"
            />
            <select
              className="relation-select"
              value={searchScope}
              onChange={(e) => setSearchScope(e.target.value as 'doc' | 'all')}
              aria-label="Search scope"
            >
              <option value="doc">This Doc</option>
              <option value="all">All Docs</option>
            </select>
            <span className="search-count">
              {searchQuery.trim()
                ? searchMatches.length > 0
                  ? `${activeMatchIndex + 1} of ${searchMatches.length}`
                  : '0 matches'
                : ''}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                if (searchMatches.length === 0) return;
                const prevIdx =
                  (activeMatchIndex - 1 + searchMatches.length) %
                  searchMatches.length;
                setActiveMatchIndex(prevIdx);
                navigateToSearchMatch(searchMatches[prevIdx]);
              }}
              disabled={searchMatches.length === 0}
              aria-label="Previous match"
            >
              <ChevronUp size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                if (searchMatches.length === 0) return;
                const nextIdx = (activeMatchIndex + 1) % searchMatches.length;
                setActiveMatchIndex(nextIdx);
                navigateToSearchMatch(searchMatches[nextIdx]);
              }}
              disabled={searchMatches.length === 0}
              aria-label="Next match"
            >
              <ChevronDown size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
              }}
              aria-label="Close search"
            >
              <X size={15} />
            </button>
          </div>
          {searchMatches.length > 0 && (
            <div className="search-results-strip">
              {searchMatches.slice(0, 10).map((match, idx) => (
                <button
                  key={`${match.documentId}_${match.pageNumber}_${idx}`}
                  type="button"
                  className={`search-result-chip ${
                    idx === activeMatchIndex ? 'active' : ''
                  }`}
                  onClick={() => {
                    setActiveMatchIndex(idx);
                    navigateToSearchMatch(match);
                  }}
                >
                  <strong>
                    {searchScope === 'all' ? `${match.documentTitle} · ` : ''}
                    p. {match.pageNumber}:
                  </strong>{' '}
                  {match.snippet}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="pdf-body-row" style={{ position: 'relative' }}>
        {!drawerOpen && (
          <button
            type="button"
            className="lt-drawer-open-tab"
            onClick={() => setDrawerOpen(true)}
            title="Open Menu Drawer"
            aria-label="Open Menu Drawer"
          >
            <ChevronRight size={14} />
          </button>
        )}

        {drawerOpen && (
          <aside className="lt-menu-drawer" aria-label="Document & view menu">
            <div
              className="lt-drawer-top-pill"
              title={activeDoc?.title ?? 'Documents'}
            >
              {activeDoc?.title ?? 'Documents'}
            </div>

            <div className="lt-drawer-modes">
              <button
                type="button"
                className={`lt-drawer-mode-btn ${compareOpen ? 'active' : ''}`}
                onClick={() => setCompareOpen((prev) => !prev)}
              >
                <Columns2 size={16} />
                <span>HighlightView</span>
              </button>
              <button
                type="button"
                className={`lt-drawer-mode-btn ${
                  activeTool === 'text-select' ? 'active' : ''
                }`}
                onClick={() => {
                  setActiveTool('text-select');
                  setShapesBarOpen(false);
                }}
              >
                <Highlighter size={16} />
                <span>Annotate</span>
              </button>
              <button
                type="button"
                className={`lt-drawer-mode-btn ${
                  showThumbnails ? 'active' : ''
                }`}
                onClick={() => setShowThumbnails((prev) => !prev)}
              >
                <LayoutGrid size={16} />
                <span>Page Editor</span>
              </button>
            </div>

            <div className="lt-drawer-divider" />

            <div className="lt-drawer-segmented" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'documents'}
                className={`lt-seg-btn ${
                  drawerTab === 'documents' ? 'active' : ''
                }`}
                onClick={() => setDrawerTab('documents')}
              >
                Documents
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'outline'}
                className={`lt-seg-btn ${
                  drawerTab === 'outline' ? 'active' : ''
                }`}
                onClick={() => setDrawerTab('outline')}
              >
                Outline
              </button>
            </div>

            {drawerTab === 'documents' ? (
              <>
                <button
                  type="button"
                  className="lt-drawer-add-btn"
                  onClick={() => importInputRef.current?.click()}
                >
                  <FilePlus2 size={17} />
                  <span>Add Document</span>
                </button>

                <div className="lt-drawer-filter-row">
                  <input
                    type="text"
                    className="lt-drawer-filter-input"
                    value={docFilter}
                    onChange={(e) => setDocFilter(e.target.value)}
                    placeholder="Filter Documents"
                    aria-label="Filter Documents"
                  />
                  <button
                    type="button"
                    className={`lt-drawer-sort-btn ${docSortAZ ? 'active' : ''}`}
                    onClick={() => setDocSortAZ((prev) => !prev)}
                    title={docSortAZ ? 'Sorted A–Z' : 'Sort A–Z'}
                    aria-label="Sort documents"
                  >
                    <ArrowUpDown size={15} />
                  </button>
                </div>

                <div className="lt-drawer-doc-list">
                  {documents
                    .filter((doc) =>
                      docFilter.trim()
                        ? doc.title
                            .toLowerCase()
                            .includes(docFilter.trim().toLowerCase())
                        : true
                    )
                    .sort((a, b) =>
                      docSortAZ ? a.title.localeCompare(b.title) : 0
                    )
                    .map((doc) => {
                      const isActive = doc.id === activeDoc?.id;
                      return (
                        <div
                          key={doc.id}
                          className={`lt-drawer-doc-row ${
                            isActive ? 'active' : ''
                          }`}
                        >
                          {editingDocId === doc.id ? (
                            <div className="lt-drawer-edit-inline">
                              <input
                                type="text"
                                value={editingDocTitle}
                                onChange={(e) =>
                                  setEditingDocTitle(e.target.value)
                                }
                                placeholder="Document title"
                                autoFocus
                              />
                              <button
                                type="button"
                                className="btn btn-primary btn-xs"
                                onClick={() => {
                                  renameDocument(
                                    doc.id,
                                    editingDocTitle,
                                    doc.tags
                                  );
                                  setEditingDocId(null);
                                }}
                              >
                                Save
                              </button>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="lt-drawer-doc-select"
                                onClick={() => {
                                  setActiveDocumentId(doc.id);
                                  setDocMenuId(null);
                                }}
                                title={doc.title}
                              >
                                <FileText size={17} />
                                <span>
                                  {doc.title}
                                  {doc.folder ? ` (${doc.folder})` : ''}
                                </span>
                              </button>

                              <button
                                type="button"
                                className="lt-drawer-more-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDocMenuId((prev) =>
                                    prev === doc.id ? null : doc.id
                                  );
                                }}
                                aria-label={`Options for ${doc.title}`}
                              >
                                <EllipsisVertical size={15} />
                              </button>

                              {docMenuId === doc.id && (
                                <div ref={placePopover} className="lt-drawer-doc-popover">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingDocId(doc.id);
                                      setEditingDocTitle(doc.title);
                                      setDocMenuId(null);
                                    }}
                                  >
                                    <PenLine size={13} /> Rename
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const folderName = window.prompt(
                                        'Enter folder name for this document:',
                                        doc.folder ?? ''
                                      );
                                      if (folderName !== null) {
                                        updateDocumentMeta(doc.id, {
                                          folder: folderName.trim() || undefined,
                                        } as Partial<ProjectDocument>);
                                      }
                                      setDocMenuId(null);
                                    }}
                                  >
                                    <FolderOpen size={13} /> Set Folder
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReplacingDocId(doc.id);
                                      replaceInputRef.current?.click();
                                      setDocMenuId(null);
                                    }}
                                  >
                                    <RefreshCw size={13} /> Replace PDF
                                  </button>
                                  <button
                                    type="button"
                                    className="danger"
                                    onClick={() => {
                                      if (confirmRemoveDocId === doc.id) {
                                        setConfirmRemoveDocId(null);
                                        setDocMenuId(null);
                                        void removeDocument(doc.id);
                                      } else {
                                        setConfirmRemoveDocId(doc.id);
                                      }
                                    }}
                                  >
                                    <Trash2 size={13} />{' '}
                                    {confirmRemoveDocId === doc.id
                                      ? 'Confirm remove'
                                      : 'Remove'}
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                </div>
              </>
            ) : (
              <div className="lt-drawer-doc-list">
                {(activeDoc?.textBookmarks ?? []).length > 0 && (
                  <>
                    <div
                      style={{
                        padding: '6px 14px',
                        fontSize: 11,
                        fontWeight: 700,
                        opacity: 0.8,
                      }}
                    >
                      TEXT BOOKMARKS
                    </div>
                    {(activeDoc?.textBookmarks ?? []).map((tb) => (
                      <div key={tb.id} className="lt-drawer-doc-row">
                        <button
                          type="button"
                          className="lt-drawer-doc-select"
                          onClick={() => goToPage(tb.pageNumber)}
                          title={tb.text}
                        >
                          <Bookmark size={14} />
                          <span>
                            p.{tb.pageNumber}: {tb.label}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="lt-drawer-more-btn"
                          title="Remove text bookmark"
                          onClick={() => {
                            if (!activeDoc) return;
                            updateDocumentMeta(activeDoc.id, {
                              textBookmarks: (
                                activeDoc.textBookmarks ?? []
                              ).filter((b) => b.id !== tb.id),
                            } as Partial<ProjectDocument>);
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </>
                )}

                {Array.from({ length: pageCount }, (_, idx) => idx + 1).map(
                  (pageNum) => {
                    const docId = activeDoc?.id ?? '';
                    const bookmarkedPages = activeDoc?.bookmarkedPages ?? [];
                    const isBookmarked = bookmarkedPages.includes(pageNum);
                    return (
                      <div
                        key={pageNum}
                        className={`lt-drawer-doc-row ${
                          currentPage === pageNum ? 'active' : ''
                        }`}
                      >
                        <button
                          type="button"
                          className="lt-drawer-doc-select"
                          onClick={() => goToPage(pageNum)}
                        >
                          <FileText size={15} />
                          <span>Page {pageNum}</span>
                        </button>
                        <button
                          type="button"
                          className="lt-drawer-more-btn"
                          title={
                            isBookmarked ? 'Remove bookmark' : 'Bookmark page'
                          }
                          onClick={() => {
                            if (!docId) return;
                            updateDocumentMeta(docId, {
                              bookmarkedPages: isBookmarked
                                ? bookmarkedPages.filter((p) => p !== pageNum)
                                : [...bookmarkedPages, pageNum],
                            } as Partial<ProjectDocument>);
                          }}
                        >
                          <Bookmark
                            size={14}
                            fill={isBookmarked ? '#fde047' : 'none'}
                            color={isBookmarked ? '#fde047' : 'currentColor'}
                          />
                        </button>
                      </div>
                    );
                  }
                )}
              </div>
            )}

            <button
              type="button"
              className="lt-drawer-collapse-tab"
              onClick={() => setDrawerOpen(false)}
              title="Collapse menu drawer"
              aria-label="Collapse menu drawer"
            >
              <ChevronLeft size={14} />
            </button>
          </aside>
        )}

        {activeDoc && (
          <div
            ref={pdfRailRef}
            className={`floating-left-rail ${leftRailOpen ? 'is-open' : 'is-collapsed'}`}
            style={pdfBarDrag.barStyle}
            aria-label="Markup & PDF Tools"
          >
            <RailBarGrip
              label="Drag to move PDF toolbar"
              onPointerDown={pdfBarDrag.onHandlePointerDown}
              onPointerMove={pdfBarDrag.onHandlePointerMove}
              onPointerUp={pdfBarDrag.onHandlePointerUp}
            />
            <button
              type="button"
              className="icon-btn rail-toggle-btn"
              onClick={() => setLeftRailOpen((prev) => !prev)}
              title={leftRailOpen ? 'Close markup toolbar' : 'Open markup toolbar'}
              aria-label={leftRailOpen ? 'Close markup toolbar' : 'Open markup toolbar'}
              aria-expanded={leftRailOpen}
            >
              {leftRailOpen ? <ChevronLeft size={14} /> : <ChevronRight size={15} />}
            </button>

            {leftRailOpen && (
              <>
                <span
                  className="toolbar-divider"
                  style={{ width: '70%', height: 1 }}
                />
            {(() => {
              const tools: Record<string, React.ReactNode> = {
                pdfHighlight: (
            <button
              type="button"
              className={`icon-btn ${
                activeTool === 'text-select' && !magicPencilActive ? 'active' : ''
              }`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                }
                setActiveTool('text-select');
                setShapesBarOpen(false);
                setJumpHighlight(null);
                setPulsingAnnotationId(null);
                window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
              }}
              title="Text Select & Highlight"
            >
              <Highlighter size={16} />
            </button>
                ),
                pdfMagic: (
            <button
              type="button"
              className={`icon-btn ${magicPencilActive ? 'active' : ''}`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                } else {
                  setActiveTool('text-select');
                  setShapesBarOpen(false);
                  setMagicPencilActive(true);
                }
              }}
              title="Magic Pencil — make connections (its only job)"
              aria-label="Magic Pencil connections"
              aria-pressed={magicPencilActive}
            >
              <Spline size={16} />
            </button>
                ),
                pdfPen: (
            <button
              type="button"
              className={`icon-btn ${
                activeTool === 'ink' && !magicPencilActive ? 'active' : ''
              }`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                }
                setActiveTool('ink');
                setShapesBarOpen(false);
                setJumpHighlight(null);
                setPulsingAnnotationId(null);
                window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
              }}
              title="Freehand Pen"
            >
              <PenTool size={16} />
            </button>
                ),
                pdfCapture: (
            <button
              type="button"
              className={`icon-btn ${
                activeTool === 'capture-area' && !magicPencilActive ? 'active' : ''
              }`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                }
                setActiveTool('capture-area');
                setShapesBarOpen(false);
                setJumpHighlight(null);
                setPulsingAnnotationId(null);
                window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
              }}
              title="Capture Area (All Shapes & Freehand)"
            >
              <Crop size={16} />
            </button>
                ),
                pdfMove: (
            <button
              type="button"
              className={`icon-btn ${
                activeTool === 'move' && !magicPencilActive ? 'active' : ''
              }`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                }
                setActiveTool('move');
                setShapesBarOpen(false);
                setJumpHighlight(null);
                setPulsingAnnotationId(null);
                window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
              }}
              title="Select & Move Annotations"
            >
              <MousePointer2 size={16} />
            </button>
                ),
                pdfShapes: (
            <button
              type="button"
              className={`icon-btn ${
                !magicPencilActive &&
                (activeTool === 'rect' ||
                  activeTool === 'ellipse' ||
                  activeTool === 'triangle' ||
                  activeTool === 'arrow' ||
                  activeTool === 'line')
                  ? 'active'
                  : ''
              }`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                }
                setJumpHighlight(null);
                setPulsingAnnotationId(null);
                window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
                const isShape =
                  activeTool === 'rect' ||
                  activeTool === 'ellipse' ||
                  activeTool === 'triangle' ||
                  activeTool === 'arrow' ||
                  activeTool === 'line';
                if (!isShape) {
                  setActiveTool('rect');
                  setShapesBarOpen(true);
                } else {
                  setShapesBarOpen((prev) => !prev);
                }
              }}
              title="Shapes & Stroke Options"
            >
              <Square size={16} />
            </button>
                ),
                pdfText: (
            <button
              type="button"
              className={`icon-btn ${
                activeTool === 'text-note' && !magicPencilActive ? 'active' : ''
              }`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                }
                setActiveTool('text-note');
                setShapesBarOpen(false);
                setJumpHighlight(null);
                setPulsingAnnotationId(null);
                window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
              }}
              title="Add Text on PDF"
              aria-label="Add Text on PDF"
            >
              <Type size={16} />
            </button>
                ),
                pdfEraser: (
            <button
              type="button"
              className={`icon-btn ${
                activeTool === 'eraser' && !magicPencilActive ? 'active' : ''
              }`}
              onClick={() => {
                if (magicPencilActive) {
                  cancelPendingLink();
                  setMagicPencilActive(false);
                }
                setActiveTool('eraser');
                setShapesBarOpen(false);
                setJumpHighlight(null);
                setPulsingAnnotationId(null);
                window.dispatchEvent(new CustomEvent('agrasandhani:clear-ws-selection'));
              }}
              title="Eraser"
            >
              <Eraser size={16} />
            </button>
                ),
                pdfStudioTools: (
                  <>
                    <span className="toolbar-divider" style={{ width: '70%', height: 1 }} />
            <button
              type="button"
              className="icon-btn"
              onClick={() => openStudioTab('pages')}
              title="PDF Tools (Pages, Merge, Compare, Export)"
            >
              <Layers size={16} />
            </button>
                  </>
                ),
              };
              const order = orderedToolIds(PDF_RAIL_ORDER, appSettings.toolOrder).filter(
                (id) => toolVisible(id)
              );
              return (
                <>
                  {pdfRailEditing && (
                    <button
                      type="button"
                      className="icon-btn rail-edit-done"
                      onClick={() => setPdfRailEditing(false)}
                      aria-label="Done reordering tools"
                      title="Done — long-press a tool and drag to move it"
                    >
                      <Check size={15} />
                    </button>
                  )}
                  {order.map((id) => (
                    <RailTool
                      key={id}
                      toolId={id}
                      editing={pdfRailEditing}
                      onEnterEdit={() => setPdfRailEditing(true)}
                      onDragReorder={(clientY, midpoints) => {
                        const rail = pdfRailRef.current;
                        if (!rail) return;
                        const next = computeReorderFromMidpoints(midpoints, id, clientY, order);
                        if (next) {
                          const others = (appSettings.toolOrder ?? []).filter(
                            (x) => !(PDF_RAIL_ORDER as readonly string[]).includes(x)
                          );
                          updateSettings({ toolOrder: [...others, ...next] });
                        }
                      }}
                    >
                      {tools[id]}
                    </RailTool>
                  ))}
                </>
              );
            })()}
              </>
            )}
          </div>
        )}

        {showThumbnails && pdfDoc && (
          <aside className="pdf-thumbnails-sidebar" aria-label="Page thumbnails">
            {Array.from({ length: pageCount }, (_, idx) => idx + 1)
              .filter(
                (pageNum) =>
                  pageCount <= 60 || Math.abs(pageNum - currentPage) <= 30
              )
              .map((pageNum) => (
                <PdfThumbnail
                  key={pageNum}
                  pdfDoc={pdfDoc}
                  pageNumber={pageNum}
                  isActive={currentPage === pageNum}
                  onClick={() => goToPage(pageNum)}
                />
              ))}
          </aside>
        )}

        <div
          ref={scrollerRef}
          className={`pdf-scroller ${isPinching ? 'is-pinching' : ''}`}
          onPointerDownCapture={() => dispatchSpaceFocus('pdf')}
          onPointerDown={handleScrollerPointerDown}
          onPointerMove={handleScrollerPointerMove}
          onPointerUp={handleScrollerPointerUpOrCancel}
          onPointerCancel={handleScrollerPointerUpOrCancel}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes(ACT_SECTION_MIME)) {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }
          }}
          onDrop={(e) => {
            const payload = parseActSectionDrag(e.dataTransfer.getData(ACT_SECTION_MIME));
            if (!payload || !activeDoc) return;
            e.preventDefault();
            saveExcerpt({
              documentId: activeDoc.id,
              pageNumber: currentPage,
              text: payload.text,
              surroundingContext: payload.title,
              color: 'blue',
              comment: '',
              rects: [],
            });
          }}
        >
          {activeDoc ? (
            isLoadingPdf ? (
              <LoadingPage compact message={`Loading ${activeDoc.title}…`} />
            ) : pdfError ? (
              <ErrorPage
                compact
                title="Couldn't open this PDF"
                message={pdfError}
                onRetry={() => importInputRef.current?.click()}
                retryLabel="Import PDF / Image"
              />
            ) : (
              pdfDoc && (
                <div className="pdf-pages-column" ref={pagesColumnRef}>
                  {Array.from({ length: pageCount }, (_, idx) => idx + 1).map(
                    (pageNum) => (
                      <PdfPageView
                        key={`${activeDoc.id}_${pageNum}`}
                        pdfDoc={pdfDoc}
                        documentId={activeDoc.id}
                        pageNumber={pageNum}
                        scale={scale}
                        referenceWidth={referenceWidth}
                        annotations={docAnnotations.filter(
                          (ann) => ann.pageNumber === pageNum
                        )}
                        selectedAnnotationId={selectedAnnotationId}
                        searchQuery={searchQuery}
                        isSearchActivePage={activeSearchPage === pageNum}
                        pulsingAnnotationId={pulsingAnnotationId}
                        highlightedRects={
                          jumpHighlight?.pageNumber === pageNum
                            ? jumpHighlight.rects
                            : undefined
                        }
                        highlightedText={
                          jumpHighlight?.pageNumber === pageNum
                            ? jumpHighlight.text
                            : null
                        }
                        activeTool={activeTool}
                        activeStrokeColor={strokeColor}
                        activeStrokeWidth={strokeWidth}
                        activeStrokeStyle={strokeStyle}
                        activeColorId={activeColor}
                        pageText={pageTextsRef.current.get(pageNum) ?? ''}
                        isScannedDoc={activeDoc.isScanned}
                        totalPages={pageCount}
                        pencilOnly={pencilOnly}
                        fingerDraw={fingerDraw}
                        markupMode={autoMode}
                        pinchActiveRef={pinchActiveRef}
                        inputTracker={readerTrackerRef.current}
                        onDetectInput={setDetectedInput}
                        onPageTextExtracted={(pg, text) => {
                          pageTextsRef.current.set(pg, text);
                        }}
                        capturedArea={capturedArea}
                        captureShapeMode={captureShapeMode}
                        onChangeCapturedArea={setCapturedArea}
                        onCreateCapturedArea={(area) => {
                          setActiveTool('capture-area');
                          setCaptureShapeMode('rect');
                          setCapturedArea(area);
                        }}
                        onSendCapturedArea={(area) =>
                          void handleSendAreaToWorkspace(area)
                        }
                        onFinishInkStroke={(pg, stroke: InkStroke) => {
                          addAnnotation({
                            documentId: activeDoc.id,
                            pageNumber: pg,
                            selectedText: '',
                            annotationType: 'ink',
                            color: activeColor,
                            strokeColor,
                            strokeWidth,
                            rects: [],
                            inkStrokes: [stroke],
                          });
                        }}
                        onFinishShape={(pg, shape: ShapeGeometry) => {
                          addAnnotation({
                            documentId: activeDoc.id,
                            pageNumber: pg,
                            selectedText: '',
                            annotationType: 'shape',
                            color: activeColor,
                            strokeColor,
                            strokeWidth,
                            rects: [],
                            shape,
                          });
                        }}
                        onPlaceTextNote={(pg, nx, ny) => {
                          setPendingTextNote({ pageNumber: pg, x: nx, y: ny });
                          setPendingTextDraft('');
                        }}
                        spaceLinks={activeWorkspace?.links ?? []}
                        magicPencilActive={magicPencilActive}
                        pendingLinkSource={pendingLinkSource}
                        linkColor={linkColor}
                        onEndpointTap={handleEndpointTap}
                        onCancelPendingLink={cancelPendingLink}
                        onUpdateSpaceLink={updateSpaceLink}
                        onSelectAnnotation={(ann) => setSelectedAnnotationId(ann.id)}
                        onClearAnnotationSelection={() => setSelectedAnnotationId(null)}
                        onMoveAnnotation={handleMoveAnnotation}
                        onEraseAnnotation={deleteAnnotation}
                        onSwitchToEraser={() => {
                          setActiveTool('eraser');
                          setShapesBarOpen(false);
                        }}
                        onTogglePenEraser={(cx, cy) => {
                          setShapesBarOpen(false);
                          const nextTool = activeTool === 'eraser' ? 'ink' : 'eraser';
                          setActiveTool(nextTool);
                          setPencilTapHint({
                            x: cx,
                            y: cy,
                            label: nextTool === 'eraser' ? 'Eraser' : 'Pen',
                          });
                        }}
                        onSelectText={(sel) => {
                          setTextSelection(sel);
                        }}
                        onQuickMarkup={(sel, type) => {
                          const created = addAnnotation({
                            documentId: activeDoc.id,
                            pageNumber: sel.pageNumber,
                            selectedText: sel.text,
                            surroundingContext: sel.surroundingContext,
                            annotationType: type,
                            color: activeColor,
                            rects: sel.rects,
                            comment: '',
                          });
                          if (created?.id) {
                            setPulsingAnnotationId(created.id);
                            window.setTimeout(() => setPulsingAnnotationId(null), 1400);
                          }
                          window.getSelection()?.removeAllRanges();
                          setTextSelection(null);
                        }}
                        registerPageRef={registerPageRef}
                      />
                    )
                  )}
                </div>
              )
            )
          ) : (
            <div className="empty-state">
              <FileText size={36} className="empty-icon" />
              <h2>No documents in this project yet</h2>
              <p className="muted-text">
                Import a PDF or image screenshot (PNG/JPG/WebP) to read and
                annotate.
              </p>
              <div className="inline-flex gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => importInputRef.current?.click()}
                >
                  <FilePlus2 size={16} />
                  <span>Import PDF / Image</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setWebModalOpen(true)}
                >
                  <Globe size={16} />
                  <span>Web Search</span>
                </button>
              </div>
            </div>
          )}
        </div>
        {scrollIndicators.length > 0 && (
          <div className="pdf-scroll-indicators" aria-label="Document markers">
            {scrollIndicators.map((ind) => (
              <button
                key={ind.key}
                type="button"
                className={`pdf-scroll-indicator-dot kind-${ind.kind}`}
                style={{ top: `${ind.topPercent}%` }}
                title={ind.label}
                aria-label={ind.label}
                onClick={() => goToPage(ind.pageNumber)}
              />
            ))}
          </div>
        )}
      </div>

      {webModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-header">
              <h2>Web Search &amp; Add PDF</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setWebModalOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <form
              className="modal-form"
              onSubmit={(e) => {
                e.preventDefault();
                const q = webQuery.trim();
                if (!q) return;
                const targetUrl = /^https?:\/\//i.test(q)
                  ? q
                  : `https://www.google.com/search?q=${encodeURIComponent(q)}`;
                window.open(targetUrl, '_blank', 'noopener,noreferrer');
              }}
            >
              <label className="field-label">
                <span>Search query or PDF / webpage URL</span>
                <input
                  type="text"
                  value={webQuery}
                  onChange={(e) => {
                    setWebQuery(e.target.value);
                    if (webStatus) setWebStatus(null);
                  }}
                  placeholder="Type keywords or paste https://…/file.pdf"
                  autoFocus
                  required
                />
              </label>

              {webStatus && <p className="muted-text text-xs">{webStatus}</p>}

              <div className="inline-flex flex-wrap gap-2">
                <button type="submit" className="btn btn-primary btn-sm">
                  <Search size={14} />
                  <span>Search Google</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const q = webQuery.trim();
                    if (q) {
                      window.open(
                        `https://scholar.google.com/scholar?q=${encodeURIComponent(q)}`,
                        '_blank',
                        'noopener,noreferrer'
                      );
                    }
                  }}
                >
                  <Globe size={14} />
                  <span>Google Scholar</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const q = webQuery.trim();
                    if (q) {
                      window.open(
                        `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`,
                        '_blank',
                        'noopener,noreferrer'
                      );
                    }
                  }}
                >
                  <Globe size={14} />
                  <span>Wikipedia</span>
                </button>
              </div>

              <div className="inline-flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    if (!activeWorkspace) return;
                    const q = webQuery.trim();
                    if (!/^https?:\/\//i.test(q)) {
                      setWebStatus('Enter a full https:// URL to import as PDF.');
                      return;
                    }
                    setWebStatus('Fetching PDF / webpage…');
                    try {
                      const res = await fetch(q);
                      if (!res.ok) throw new Error(`HTTP ${res.status}`);
                      const contentType = (
                        res.headers.get('content-type') || ''
                      ).toLowerCase();
                      if (
                        contentType.includes('pdf') ||
                        /\.pdf(\?|$)/i.test(q)
                      ) {
                        const blob = await res.blob();
                        const filename =
                          q.split('/').pop()?.split('?')[0] ||
                          'web_document.pdf';
                        const file = new File([blob], filename, {
                          type: 'application/pdf',
                        });
                        await importPdfToProject(
                          activeWorkspace.project.id,
                          file
                        );
                      } else {
                        const html = await res.text();
                        const parsed = new DOMParser().parseFromString(
                          html,
                          'text/html'
                        );
                        const pageTitle =
                          parsed.title?.trim() ||
                          new URL(q).hostname.replace(/^www\./, '');
                        const pageBody = (parsed.body?.textContent ?? '')
                          .replace(/\s+/g, ' ')
                          .trim()
                          .slice(0, 8000);
                        await importWebTextAsPdf(
                          activeWorkspace.project.id,
                          pageTitle,
                          q,
                          pageBody || q
                        );
                      }
                      setWebQuery('');
                      setWebStatus(null);
                      setWebModalOpen(false);
                    } catch {
                      setWebStatus(
                        'Direct fetch was blocked by CORS. Download the PDF and click "Upload PDF File" below.'
                      );
                    }
                  }}
                >
                  <FilePlus2 size={14} />
                  <span>Add PDF from URL</span>
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setWebModalOpen(false);
                    importInputRef.current?.click();
                  }}
                >
                  <FilePlus2 size={14} />
                  <span>Upload PDF File</span>
                </button>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setWebModalOpen(false)}
                >
                  Close
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {pencilTapHint && (
        <div
          className="pencil-tap-hint"
          style={{
            position: 'fixed',
            left: pencilTapHint.x,
            top: pencilTapHint.y - 36,
            transform: 'translateX(-50%)',
            zIndex: 9999,
            padding: '4px 10px',
            borderRadius: 999,
            background: '#171717',
            color: '#ffffff',
            fontSize: 12,
            fontWeight: 600,
            pointerEvents: 'none',
            boxShadow: '0 4px 14px rgba(0,0,0,0.22)',
          }}
        >
          {pencilTapHint.label}
        </div>
      )}
    </section>
  );
};
