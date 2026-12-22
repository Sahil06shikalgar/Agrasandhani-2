import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Bookmark,
  Check,
  Eraser,
  Italic,
  Keyboard as KeyboardIcon,
  Layers,
  Link,
  List,
  ListOrdered,
  Mic,
  Ellipsis,
  PenTool,
  Plus,
  Redo,
  Spline,
  Star,
  Trash2,
  Undo,
  Undo2,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { useWorkspace } from '../../context/WorkspaceContext';
import { recognizeAndSnapInkShape } from '../../lib/inkGestures';
import { useDevice } from '../../context/DeviceContext';
import { useAuth } from '../../context/AuthContext';
import { isToolVisible, NOTES_RAIL_ORDER, orderedToolIds } from '../../lib/toolVisibility';
import {
  dispatchSpaceFocus,
  dispatchZoomChanged,
  ZOOM_ACTION_EVENT,
  type ZoomAction,
  type ZoomSpace,
} from '../../lib/zoomBridge';
import { RailTool, RailBarGrip, computeReorderFromMidpoints, useFloatingBarDrag } from '../common/RailTool';
import { placePopover } from '../common/popoverPlacement';
import type { InkStyle, LinkEndpoint, NoteItem, Point2D } from '../../types/agrasandhani';
import {
  buildWhipPath,
  endpointsEqual,
  linksTouchingEndpoint,
  noteBlockEndpoint,
  noteEndpoint,
} from '../../lib/links';
import {
  attachTouchDrawingGuard,
  computeStrokeSegmentStyle,
  createPencilDoubleTapDetector,
  createPencilTracker,
  getSmoothedPressure,
  isLikelyPalmTouch,
  type PencilDoubleTapDetector,
  type PencilTracker,
} from '../../lib/pencilInput';
import { PaneToolOptionsPortal } from '../workspace/PaneToolOptionsPortal';
import { ActViewerModal } from '../acts/ActViewerModal';
import { decodeUnit } from '../../lib/actContent';
import { insertHtmlAtSelection } from '../../lib/insertHtml';
import { ACT_SECTION_MIME, parseActSectionDrag } from '../../lib/actContent';
import {
  hideSoftKeyboard,
  showSoftKeyboardFor,
  subscribeKeyboardVisibility,
} from '../../lib/keyboardToggle';
import type { ActInsertUnit } from '../../types/acts';

const PEN_COLORS = ['#171717', '#2563eb', '#8a5a2b', '#737373', '#ffffff'] as const;

export const PAPER_PRESETS = [
  { name: 'Pure White', hex: '#ffffff' },
  { name: 'Warm Ivory', hex: '#f8f5e9' },
  { name: 'Classic Cream', hex: '#f5ebd7' },
  { name: 'Parchment', hex: '#e8d9b8' },
  { name: 'Recycled Paper', hex: '#ded9ce' },
  { name: 'Soft Grey', hex: '#ececec' },
  { name: 'Powder Blue', hex: '#e5edf5' },
  { name: 'Soft Sage', hex: '#e5ebdf' },
  { name: 'Blush Pink', hex: '#f5e5e5' },
  { name: 'Lavender', hex: '#ece6f4' },
  { name: 'Legal Yellow', hex: '#fff5c5' },
  { name: 'Midnight Black', hex: '#202020' },
] as const;

export const DOCUMENT_FONTS = [
  { label: 'Source Serif 4', value: '"Source Serif 4", Georgia, serif' },
  { label: 'EB Garamond', value: '"EB Garamond", Georgia, serif' },
  { label: 'Lora', value: '"Lora", Georgia, serif' },
  { label: 'Libre Baskerville', value: '"Libre Baskerville", Georgia, serif' },
  { label: 'Times New Roman', value: '"Times New Roman", Times, serif' },
  { label: 'Inter', value: '"Inter", -apple-system, sans-serif' },
  { label: 'Manrope', value: '"Manrope", -apple-system, sans-serif' },
  { label: 'Courier Prime', value: '"Courier Prime", "Courier New", monospace' },
  { label: 'Caveat', value: '"Caveat", cursive' },
  { label: 'JetBrains Mono', value: '"JetBrains Mono", monospace' },
] as const;

function suggestedInkForPaper(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '#171717';
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance < 0.5 ? '#fafafa' : '#171717';
}

function hitTestStroke(
  points: Point2D[],
  x: number,
  y: number,
  radius = 20
): boolean {
  if (points.length === 0) return false;
  if (points.length === 1) {
    return Math.hypot(points[0].x - x, points[0].y - y) <= radius;
  }
  for (let i = 0; i < points.length - 1; i++) {
    const x1 = points[i].x;
    const y1 = points[i].y;
    const x2 = points[i + 1].x;
    const y2 = points[i + 1].y;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lenSq));
    if (Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= radius) {
      return true;
    }
  }
  return false;
}

export const NoteEditor: React.FC = () => {
  const {
    projects,
    openProject,
    activeWorkspace,
    activeNoteId,
    setActiveNoteId,
    createNote,
    updateNote,
    deleteNote,
    jumpToExcerpt,
    jumpToLocation,
    citationToInsert,
    clearCitationToInsert,
    noteInsertRequest,
    clearNoteInsertRequest,
    magicPencilActive,
    setMagicPencilActive,
    pendingLinkSource,
    linkColor,
    handleEndpointTap,
    beginLinkFrom,
    cancelPendingLink,
    addSpaceLink,
    openSpaceLink,
    openEndpoint,
  } = useWorkspace();

  const editorRef = useRef<HTMLDivElement | null>(null);
  const loadedNoteIdRef = useRef<string | null>(null);
  const blockIdCounterRef = useRef(0);
  const [blockStars, setBlockStars] = useState<
    Array<{ endpoint: LinkEndpoint; left: number; top: number; color: string; count: number }>
  >([]);
  const [magicDrag, setMagicDrag] = useState<{
    pointerId: number;
    endpoint: LinkEndpoint;
    startedPending: boolean;
    from: { x: number; y: number };
    to: { x: number; y: number };
    startClientX: number;
    startClientY: number;
    moved: boolean;
    reducedMotion: boolean;
  } | null>(null);
  const magicDragRef = useRef<typeof magicDrag>(null);

  const ensureBlockIds = (root: HTMLElement | null): boolean => {
    if (!root) return false;
    let changed = false;
    root.querySelectorAll(':scope > *').forEach((el) => {
      if (el instanceof HTMLElement && !el.getAttribute('data-link-block-id')) {
        blockIdCounterRef.current += 1;
        el.setAttribute('data-link-block-id', `blk_${blockIdCounterRef.current}`);
        changed = true;
      }
    });
    return changed;
  };

  const blockElementFromNode = (node: Node | null): HTMLElement | null => {
    const el =
      node instanceof HTMLElement
        ? node
        : node instanceof Element
          ? node
          : node?.parentElement;
    return (el?.closest('[data-link-block-id]') as HTMLElement | null) ?? null;
  };

  const endpointForBlockElement = (el: HTMLElement): LinkEndpoint | null => {
    if (!activeNote) return null;
    const blockId = el.getAttribute('data-link-block-id');
    if (!blockId) return null;
    const text = el.textContent?.trim() ?? '';
    return noteBlockEndpoint(activeNote, blockId, text.slice(0, 60), text);
  };

  const endpointFromRange = (range: Range): LinkEndpoint | null => {
    const el = editorRef.current;
    if (!el || !activeNote || !el.contains(range.commonAncestorContainer)) return null;
    const blockEl = blockElementFromNode(range.commonAncestorContainer);
    if (!blockEl) return null;
    const blockEndpoint = endpointForBlockElement(blockEl);
    if (!blockEndpoint) return null;
    if (range.collapsed) return blockEndpoint;
    const text = range.toString().replace(/\s+/g, ' ').trim();
    return {
      ...blockEndpoint,
      label: text.slice(0, 60) || blockEndpoint.label,
      snapshotText: text || blockEndpoint.snapshotText,
    };
  };

  const stagePointFromClient = (
    clientX: number,
    clientY: number
  ): { x: number; y: number } | null => {
    const rect = notesStageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    return {
      x: (clientX - rect.left) / notesZoomRef.current,
      y: (clientY - rect.top) / notesZoomRef.current,
    };
  };

  const blockEndpointAtClient = (clientX: number, clientY: number): LinkEndpoint | null => {
    const el = editorRef.current;
    if (!el) return null;
    const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
    const block = hit?.closest('[data-link-block-id]') as HTMLElement | null;
    if (!block || !el.contains(block)) return null;
    return endpointForBlockElement(block);
  };

  const inkSvgRectRef = useRef<DOMRect | null>(null);
  const liveInkCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const [showNewNoteForm, setShowNewNoteForm] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteFolder, setNewNoteFolder] = useState('General');
  const [showRefDrawer, setShowRefDrawer] = useState(false);
  const [showAllSequential, setShowAllSequential] = useState(false);
  const [autoLinkQuery, setAutoLinkQuery] = useState<string | null>(null);
  const [isInkMode, setIsInkMode] = useState(false);
  const [isEraserMode, setIsEraserMode] = useState(false);
  const { effectiveInput: deviceInput, profile: deviceProfile } = useDevice();
  const { settings: appSettings, updateSettings } = useAuth();
  const toolVisible = (id: string) => isToolVisible(appSettings, id);
  const [notesRailEditing, setNotesRailEditing] = useState(false);
  const notesRailRef = useRef<HTMLDivElement | null>(null);
  const notesBarDrag = useFloatingBarDrag('agrasandhani_railpos_notes_v1');
  const notesRailOrder = orderedToolIds(NOTES_RAIL_ORDER, appSettings.toolOrder).filter(
    (id) => toolVisible(id)
  );
  const [pencilOnly, setPencilOnly] = useState(appSettings.pencilOnlyDefault ?? false);
  const pencilOnlyTouchedRef = useRef(false);
  const handleTogglePencilOnly = () => {
    pencilOnlyTouchedRef.current = true;
    setPencilOnly((prev) => !prev);
  };
  useEffect(() => {
    if (deviceInput === 'pencil' && !pencilOnlyTouchedRef.current) {
      setPencilOnly(true);
    }
  }, [deviceInput]);
  const eraseRadius =
    deviceInput === 'pencil' ? 14 : deviceInput === 'touch' ? 26 : 20;
  const inkDprCap = deviceProfile.perfTier === 'low' ? 1.25 : 2;
  const [notesZoom, setNotesZoom] = useState(1);
  const notesZoomRef = useRef(1);
  notesZoomRef.current = notesZoom;
  useEffect(() => {
    dispatchZoomChanged('notes', Math.round(notesZoom * 100));
  }, [notesZoom]);
  useEffect(() => {
    const onZoomAction = (event: Event) => {
      const detail = (event as CustomEvent<{ space?: ZoomSpace; action?: ZoomAction }>).detail;
      if (detail?.space !== 'notes' || !detail.action) return;
      if (detail.action === 'reset') setNotesZoom(1);
      else if (detail.action === 'in') setNotesZoom((z) => clampNotesZoom(z * 1.2));
      else setNotesZoom((z) => clampNotesZoom(z / 1.2));
    };
    window.addEventListener(ZOOM_ACTION_EVENT, onZoomAction);
    return () => window.removeEventListener(ZOOM_ACTION_EVENT, onZoomAction);
  }, []);
  const notesScrollRef = useRef<HTMLDivElement | null>(null);
  const notesStageRef = useRef<HTMLDivElement | null>(null);
  const clampNotesZoom = (z: number) => Math.min(2.5, Math.max(0.5, z));

  // Smooth two-finger pinch zoom for Notes (touch events, like Workspace):
  // preview via direct DOM `zoom` on the stage with no React re-render per
  // frame, commit state once when fingers lift. Single-finger scrolling is
  // untouched. Ctrl+wheel zooms smoothly for mouse/trackpad users.
  useEffect(() => {
    const el = notesScrollRef.current;
    if (!el) return;
    interface NotesPinch {
      startDist: number;
      startZoom: number;
      preview: number;
      anchorX: number;
      anchorY: number;
    }
    let pinch: NotesPinch | null = null;
    let raf: number | null = null;

    const cancelInkForPinch = () => {
      activeInkPointsRef.current = null;
      activeInkPointerRef.current = null;
      lastLiveMidRef.current = null;
      isErasingRef.current = false;
      const canvas = liveInkCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        canvas
          .getContext('2d')
          ?.clearRect(0, 0, Math.max(rect.width, canvas.width), Math.max(rect.height, canvas.height));
      }
    };

    const applyPreview = (next: number, midX: number, midY: number) => {
      const stage = notesStageRef.current;
      if (!stage || !pinch) return;
      stage.style.zoom = String(next);
      const rect = stage.getBoundingClientRect();
      el.scrollLeft = Math.max(0, el.scrollLeft + (rect.left + pinch.anchorX * next - midX));
      el.scrollTop = Math.max(0, el.scrollTop + (rect.top + pinch.anchorY * next - midY));
      pinch.preview = next;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.targetTouches.length !== 2) return;
      e.preventDefault();
      cancelInkForPinch();
      const [t0, t1] = [e.targetTouches[0], e.targetTouches[1]];
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const stage = notesStageRef.current;
      const stageRect = stage?.getBoundingClientRect();
      const curZoom = notesZoomRef.current;
      pinch = {
        startDist: Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY)),
        startZoom: curZoom,
        preview: curZoom,
        anchorX: stageRect ? (midX - stageRect.left) / curZoom : 0,
        anchorY: stageRect ? (midY - stageRect.top) / curZoom : 0,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.targetTouches.length < 2) return;
      e.preventDefault();
      const [t0, t1] = [e.targetTouches[0], e.targetTouches[1]];
      const dist = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
      const midX = (t0.clientX + t1.clientX) / 2;
      const midY = (t0.clientY + t1.clientY) / 2;
      const next = clampNotesZoom((pinch.startZoom * dist) / pinch.startDist);
      if (raf !== null) return;
      raf = window.requestAnimationFrame(() => {
        raf = null;
        applyPreview(next, midX, midY);
      });
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!pinch || e.targetTouches.length >= 2) return;
      if (raf !== null) {
        window.cancelAnimationFrame(raf);
        raf = null;
      }
      const committed = pinch.preview;
      pinch = null;
      notesZoomRef.current = committed;
      setNotesZoom(committed);
    };

    const onGestureStart = (e: Event) => e.preventDefault();

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const next = clampNotesZoom(notesZoomRef.current * Math.exp(-e.deltaY * 0.0015));
      notesZoomRef.current = next;
      setNotesZoom(next);
    };

    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });
    el.addEventListener('gesturestart', onGestureStart);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      if (raf !== null) window.cancelAnimationFrame(raf);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('wheel', onWheel);
    };
  }, [activeNoteId]);
  const [detectedInput, setDetectedInput] = useState<'pencil' | 'hand' | null>(null);
  const notesTrackerRef = useRef<PencilTracker>(createPencilTracker());
  const pencilDoubleTapRef = useRef<PencilDoubleTapDetector>(
    createPencilDoubleTapDetector()
  );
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
  const cyclePencilTool = (): string => {
    if (!isInkMode) {
      setIsInkMode(true);
      setIsEraserMode(false);
      return 'Pen';
    }
    if (!isEraserMode) {
      setIsEraserMode(true);
      return 'Eraser';
    }
    setIsEraserMode(false);
    return 'Pen';
  };
  const [inkColor, setInkColor] = useState<string>('#171717');
  const [paperPickerOpen, setPaperPickerOpen] = useState(false);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState(false);
  const [blockStyle, setBlockStyle] = useState<'P' | 'H1' | 'H2' | 'H3'>('P');
  const [organizerMenuOpen, setOrganizerMenuOpen] = useState(false);
  const [formatMenuOpen, setFormatMenuOpen] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [softKeyboardVisible, setSoftKeyboardVisible] = useState(false);
  const [actViewer, setActViewer] = useState<{
    packId: string;
    unit: ActInsertUnit;
  } | null>(null);

  const lastEditorRangeRef = useRef<Range | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const inkSvgRef = useRef<SVGSVGElement | null>(null);
  const liveInkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeInkPointsRef = useRef<Point2D[] | null>(null);
  const activeInkPointerRef = useRef<{
    id: number;
    type: string;
    startedAt: number;
  } | null>(null);
  const isErasingRef = useRef(false);
  const lastLiveMidRef = useRef<{ x: number; y: number } | null>(null);
  const [inkStyle, setInkStyle] = useState<InkStyle>('pen');
  const [inkWidth, setInkWidth] = useState(2.5);
  const [penHover, setPenHover] = useState<{ x: number; y: number } | null>(null);
  const isInkModeRef = useRef(isInkMode);
  isInkModeRef.current = isInkMode;
  const pencilOnlyRef = useRef(pencilOnly);
  pencilOnlyRef.current = pencilOnly;
  const fingerDrawRef = useRef(appSettings.fingerDraw ?? false);
  fingerDrawRef.current = appSettings.fingerDraw ?? false;

  const notes = activeWorkspace?.notes ?? [];
  // Display most-recently-updated first in lists/pickers.
  const notesByRecency = [...notes].sort((a, b) =>
    String(b.updatedAt || b.createdAt).localeCompare(
      String(a.updatedAt || a.createdAt)
    )
  );
  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0] ?? null;

  useEffect(() => {
    setShowAllSequential(false);
    setConfirmDeleteNote(false);
  }, [activeNoteId]);

  useEffect(() => {
    if (!organizerMenuOpen && !formatMenuOpen && !paperPickerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        !target?.closest('.notes-overflow-wrap') &&
        !target?.closest('.paper-picker-wrap')
      ) {
        setOrganizerMenuOpen(false);
        setFormatMenuOpen(false);
        setPaperPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOrganizerMenuOpen(false);
        setFormatMenuOpen(false);
        setPaperPickerOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [organizerMenuOpen, formatMenuOpen, paperPickerOpen]);

  const paperColor = activeNote?.paperColor ?? '#f8f5e9';
  const documentFont =
    activeNote?.documentFont ??
    (DOCUMENT_FONTS.some((f) => f.value === appSettings.documentFont)
      ? (appSettings.documentFont as string)
      : DOCUMENT_FONTS[0].value);
  const paperRuling = activeNote?.paperRuling ?? 'blank';
  const textureIntensity = activeNote?.textureIntensity ?? 3.5;
  const paperBackgroundLayers = [
    `radial-gradient(circle, rgb(23 23 23 / ${textureIntensity / 100}) 0.6px, transparent 0.8px)`,
  ];
  const paperBackgroundSizes = ['6px 6px'];
  if (paperRuling === 'ruled') {
    paperBackgroundLayers.push(
      'repeating-linear-gradient(transparent, transparent 31px, rgb(181 181 181 / 0.35) 31px, rgb(181 181 181 / 0.35) 32px)'
    );
    paperBackgroundSizes.push('100% 32px');
  } else if (paperRuling === 'dotted') {
    paperBackgroundLayers.push(
      'radial-gradient(circle, rgb(115 115 115 / 0.45) 0.8px, transparent 1px)'
    );
    paperBackgroundSizes.push('24px 24px');
  } else if (paperRuling === 'grid') {
    paperBackgroundLayers.push(
      'linear-gradient(rgb(181 181 181 / 0.3) 1px, transparent 1px)',
      'linear-gradient(90deg, rgb(181 181 181 / 0.3) 1px, transparent 1px)'
    );
    paperBackgroundSizes.push('28px 28px', '28px 28px');
  }

  useEffect(() => {
    const syncBlockStyle = () => {
      try {
        const el = editorRef.current;
        const sel = window.getSelection();
        if (!el || !sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) {
          return;
        }
        const raw = (document.queryCommandValue?.('formatBlock') ?? '').toUpperCase();
        if (raw === 'H1' || raw === 'H2' || raw === 'H3') {
          setBlockStyle(raw);
        } else {
          setBlockStyle('P');
        }
      } catch {
        setBlockStyle('P');
      }
    };
    document.addEventListener('selectionchange', syncBlockStyle);
    return () => document.removeEventListener('selectionchange', syncBlockStyle);
  }, []);

  useEffect(() => {
    const el = editorRef.current;
    if (!el || !activeNote) return;
    if (loadedNoteIdRef.current !== activeNote.id) {
      el.innerHTML = activeNote.richTextContent || '<p><br></p>';
      loadedNoteIdRef.current = activeNote.id;
      if (ensureBlockIds(el)) {
        updateNote(activeNote.id, { richTextContent: el.innerHTML });
      }
    }
  }, [activeNote]);

  // Persistent endpoint stars for linked blocks (visible even when the
  // Magic Pencil tool is deselected, per the connection design).
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !activeNote) {
      setBlockStars([]);
      return;
    }
    ensureBlockIds(el);
    const links = activeWorkspace?.links ?? [];
    const next: Array<{
      endpoint: LinkEndpoint;
      left: number;
      top: number;
      color: string;
      count: number;
    }> = [];
    el.querySelectorAll(':scope > [data-link-block-id]').forEach((block) => {
      if (!(block instanceof HTMLElement)) return;
      const endpoint = endpointForBlockElement(block);
      if (!endpoint) return;
      const touching = linksTouchingEndpoint(links, endpoint);
      if (!magicPencilActive && !pendingLinkSource && !touching.length) return;
      next.push({
        endpoint,
        left: block.offsetLeft + block.offsetWidth + 4,
        top: block.offsetTop,
        color: touching[0]?.color ?? linkColor,
        count: touching.length,
      });
    });
    setBlockStars(next);
  }, [
    activeNote,
    activeWorkspace?.links,
    magicPencilActive,
    pendingLinkSource,
    linkColor,
    notesZoom,
  ]);

  useEffect(() => {
    const onOpenBlock = (event: Event) => {
      const detail = (event as CustomEvent<{ noteId?: string; blockId?: string }>).detail;
      const el = editorRef.current;
      if (!el || !detail?.blockId) return;
      if (detail.noteId && activeNote && detail.noteId !== activeNote.id) return;
      ensureBlockIds(el);
      const block = el.querySelector<HTMLElement>(
        `[data-link-block-id="${detail.blockId}"]`
      );
      if (!block) return;
      block.scrollIntoView({ behavior: 'smooth', block: 'center' });
      block.classList.add('note-block-focus');
      window.setTimeout(() => block.classList.remove('note-block-focus'), 1800);
    };
    window.addEventListener('agrasandhani:open-note-block', onOpenBlock);
    return () => window.removeEventListener('agrasandhani:open-note-block', onOpenBlock);
  }, [activeNote]);

  useEffect(() => {
    return attachTouchDrawingGuard(
      inkSvgRef.current,
      () => isInkModeRef.current,
      () => pencilOnlyRef.current && !fingerDrawRef.current,
      notesTrackerRef.current
    );
  }, [activeNote?.id]);

  useEffect(() => {
    const handleRefreshNote = (event: Event) => {
      const customEvent = event as CustomEvent<{ noteId?: string }>;
      const noteId = customEvent.detail?.noteId;
      if (noteId && noteId === loadedNoteIdRef.current) {
        loadedNoteIdRef.current = null;
      }
    };
    window.addEventListener('agrasandhani:refresh-note', handleRefreshNote);
    return () =>
      window.removeEventListener('agrasandhani:refresh-note', handleRefreshNote);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // P1: Scroll active Scribble / keyboard caret into view when native iPad keyboard opens
  useEffect(() => {
    const scrollCaretIntoView = () => {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || !editorRef.current) return;
      if (!editorRef.current.contains(sel.anchorNode)) return;
      const range = sel.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect && rect.height > 0) {
        const target =
          sel.anchorNode instanceof Element
            ? sel.anchorNode
            : sel.anchorNode?.parentElement;
        target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };

    if (!Capacitor.isNativePlatform()) return;
    const handles: Array<{ remove: () => Promise<void> }> = [];
    void Keyboard.addListener('keyboardDidShow', scrollCaretIntoView).then(
      (h) => handles.push(h)
    );
    void Keyboard.addListener('keyboardWillShow', scrollCaretIntoView).then(
      (h) => handles.push(h)
    );
    const unsubscribeVisibility = subscribeKeyboardVisibility(setSoftKeyboardVisible);
    return () => {
      unsubscribeVisibility();
      handles.forEach((h) => void h.remove().catch(() => undefined));
    };
  }, []);

  const toggleSoftKeyboard = () => {
    if (!Capacitor.isNativePlatform() || isInkMode) return;
    if (softKeyboardVisible) {
      void hideSoftKeyboard();
    } else if (editorRef.current) {
      // iOS: focusing from this tap raises the keyboard; Pencil writing in
      // the field uses Scribble without opening it.
      showSoftKeyboardFor(editorRef.current);
    }
  };

  const insertInlineNode = (node: HTMLElement) => {
    const el = editorRef.current;
    if (!el || !activeNote) return;
    el.focus();
    const space = document.createTextNode(' ');
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(space);
      range.insertNode(node);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      const p = document.createElement('p');
      p.appendChild(node);
      p.appendChild(space);
      el.appendChild(p);
    }
    updateNote(activeNote.id, { richTextContent: el.innerHTML });
  };

  useEffect(() => {
    if (!citationToInsert || !activeNote || !editorRef.current) return;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'excerpt-link-pill';
    pill.setAttribute('contenteditable', 'false');
    if (citationToInsert.excerptId) {
      pill.setAttribute('data-excerpt-id', citationToInsert.excerptId);
    }
    if (citationToInsert.documentId) {
      pill.setAttribute('data-doc-id', citationToInsert.documentId);
      pill.setAttribute(
        'data-page-number',
        String(citationToInsert.pageNumber ?? 1)
      );
    }
    pill.textContent = citationToInsert.label;

    if (citationToInsert.imageDataUrl) {
      const el = editorRef.current;
      const p = document.createElement('p');
      const img = document.createElement('img');
      img.src = citationToInsert.imageDataUrl;
      img.alt = citationToInsert.label;
      img.style.maxWidth = '100%';
      img.style.borderRadius = '6px';
      img.style.border = '1px solid var(--border)';
      img.style.display = 'block';
      img.style.margin = '6px 0 4px';
      p.appendChild(img);
      p.appendChild(pill);
      p.appendChild(document.createTextNode(' '));
      el.appendChild(p);
      updateNote(activeNote.id, { richTextContent: el.innerHTML });
    } else {
      insertInlineNode(pill);
    }
    clearCitationToInsert();
  }, [citationToInsert, activeNote, clearCitationToInsert]);

  // Remember the caret while it is inside the note editor so content can be
  // inserted later from the Acts panel, which takes focus when opened.
  useEffect(() => {
    const onSelectionChange = () => {
      const selection = window.getSelection();
      const el = editorRef.current;
      if (!selection || selection.rangeCount === 0 || !el) return;
      const range = selection.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        lastEditorRangeRef.current = range.cloneRange();
      }
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  useEffect(() => {
    if (!noteInsertRequest || !activeNote) return;
    if (noteInsertRequest.noteId && noteInsertRequest.noteId !== activeNote.id) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const selection = window.getSelection();
    const saved = lastEditorRangeRef.current;
    const range = saved && el.contains(saved.commonAncestorContainer) ? saved : null;
    if (selection) {
      selection.removeAllRanges();
      if (range) {
        selection.addRange(range);
      } else {
        const end = document.createRange();
        end.selectNodeContents(el);
        end.collapse(false);
        selection.addRange(end);
      }
    }
    insertHtmlAtSelection(el, noteInsertRequest.html);
    updateNote(activeNote.id, { richTextContent: el.innerHTML });
    lastEditorRangeRef.current = null;
    clearNoteInsertRequest();
  }, [noteInsertRequest, activeNote, updateNote, clearNoteInsertRequest]);

  const execFormatCommand = (command: string, value?: string) => {
    if (!activeNote) return;
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    if (editorRef.current) {
      updateNote(activeNote.id, { richTextContent: editorRef.current.innerHTML });
    }
  };

  const handleInsertWebLink = () => {
    if (!activeNote || !editorRef.current) return;
    const raw = window.prompt('Enter URL (https://...)');
    const trimmed = raw?.trim();
    if (!trimmed) return;
    const href = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const el = editorRef.current;
    el.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && el.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = sel.toString();
      range.deleteContents();
      range.insertNode(anchor);
      const space = document.createTextNode(' ');
      anchor.after(space);
      range.setStartAfter(space);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = trimmed;
      const space = document.createTextNode(' ');
      if (sel && sel.rangeCount > 0 && el.contains(sel.anchorNode)) {
        const range = sel.getRangeAt(0);
        range.insertNode(space);
        range.insertNode(anchor);
        range.setStartAfter(space);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } else {
        const p = document.createElement('p');
        p.appendChild(anchor);
        p.appendChild(space);
        el.appendChild(p);
      }
    }
    updateNote(activeNote.id, { richTextContent: el.innerHTML });
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;

    const spacePill = target.closest('.space-link-pill');
    if (spacePill) {
      e.preventDefault();
      const linkId = spacePill.getAttribute('data-space-link-id');
      const blockEl = blockElementFromNode(spacePill);
      const fromEndpoint =
        (blockEl ? endpointForBlockElement(blockEl) : null) ??
        (activeNote ? noteEndpoint(activeNote) : undefined);
      if (linkId) openSpaceLink(linkId, fromEndpoint);
      return;
    }

    if (magicPencilActive && activeNote) {
      const sel = window.getSelection();
      const savedRange = lastEditorRangeRef.current;
      const range =
        sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)
          ? sel.getRangeAt(0)
          : savedRange;
      const endpoint = range ? endpointFromRange(range) : null;
      if (endpoint) {
        e.preventDefault();
        handleEndpointTap(endpoint);
        return;
      }
      const blockEl = blockElementFromNode(target);
      const blockEndpoint = blockEl ? endpointForBlockElement(blockEl) : null;
      if (blockEndpoint) {
        e.preventDefault();
        handleEndpointTap(blockEndpoint);
        return;
      }
    }

    const anchor = target.closest('a');
    if (anchor) {
      e.preventDefault();
      const href = anchor.getAttribute('href');
      if (href) {
        window.open(href, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    const actPill = target.closest('.act-ref-pill');
    if (actPill) {
      e.preventDefault();
      const packId = actPill.getAttribute('data-act-pack');
      const unit = decodeUnit(actPill.getAttribute('data-act-unit') ?? '');
      if (packId && unit) setActViewer({ packId, unit });
      return;
    }

    const pill = target.closest('.excerpt-link-pill');
    if (!pill) return;
    e.preventDefault();

    const projectId = pill.getAttribute('data-project-id');
    if (projectId) {
      openProject(projectId);
      return;
    }

    const excerptId = pill.getAttribute('data-excerpt-id');
    if (excerptId) {
      jumpToExcerpt(excerptId);
      return;
    }

    const docId = pill.getAttribute('data-doc-id');
    const pageNumber = Number(pill.getAttribute('data-page-number') || '1');
    if (docId) {
      jumpToLocation(docId, pageNumber);
    }
  };

  const detectAutoLinkTrigger = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      setAutoLinkQuery(null);
      return;
    }
    const anchorNode = sel.anchorNode;
    if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) {
      setAutoLinkQuery(null);
      return;
    }
    const beforeCaret = (anchorNode.textContent ?? '').slice(0, sel.anchorOffset);
    const match = beforeCaret.match(/\/\/([^\n/]{0,40})$/);
    setAutoLinkQuery(match ? match[1].trim() : null);
  };

  const removeAutoLinkTriggerText = (pattern: RegExp) => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const anchorNode = sel.anchorNode;
    if (!anchorNode || anchorNode.nodeType !== Node.TEXT_NODE) return;
    const full = anchorNode.textContent ?? '';
    const before = full.slice(0, sel.anchorOffset);
    const after = full.slice(sel.anchorOffset);
    const cleaned = before.replace(pattern, '');
    anchorNode.textContent = cleaned + after;
    const range = document.createRange();
    range.setStart(anchorNode, cleaned.length);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  };

  const matchingExcerpts =
    autoLinkQuery === null
      ? []
      : (activeWorkspace?.excerpts ?? [])
          .filter((ex) =>
            autoLinkQuery
              ? `${ex.text} ${ex.documentTitle} ${ex.comment}`
                  .toLowerCase()
                  .includes(autoLinkQuery.toLowerCase())
              : true
          )
          .slice(0, 5);

  const eraseAtPoint = (x: number, y: number) => {
    if (!activeNote) return;
    const existing = activeNote.inkStrokes ?? [];
    const remaining = existing.filter(
      (stroke) => !hitTestStroke(stroke.points, x, y, eraseRadius)
    );
    if (remaining.length !== existing.length) {
      updateNote(activeNote.id, { inkStrokes: remaining });
    }
  };

  return (
    <div
      className="notes-editor-shell"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('text/agrasandhani-area')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes('text/agrasandhani-area')) {
          e.preventDefault();
          e.stopPropagation();
          let area: unknown = null;
          try {
            const raw = e.dataTransfer.getData('text/agrasandhani-area');
            if (raw && raw.startsWith('{')) {
              area = JSON.parse(raw);
            }
          } catch {
            // Ignore malformed drag payload
          }
          window.dispatchEvent(
            new CustomEvent('agrasandhani:drop-area-to-note', {
              detail: { area },
            })
          );
        }
      }}
    >
      <div className="notes-organizer-bar">
        <div className="notes-tabs-scroll">
          {notesByRecency.map((note, idx) => (
            <button
              key={note.id}
              type="button"
              className={`note-tab-btn ${!showAllSequential && activeNote?.id === note.id ? 'active' : ''}`}
              onClick={() => {
                setShowAllSequential(false);
                setActiveNoteId(note.id);
              }}
              title={`${idx + 1}. ${note.title} (${note.folder || 'General'})`}
            >
              <span className="note-seq-num">{idx + 1}.</span> {note.title}
            </button>
          ))}
        </div>
        <div className="notes-organizer-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => setShowNewNoteForm((prev) => !prev)}
            title="New note"
            aria-label="New note"
          >
            <Plus size={16} />
          </button>
          <div className="notes-overflow-wrap">
            <button
              type="button"
              className={`icon-btn ${organizerMenuOpen ? 'active' : ''}`}
              onClick={() => {
                setFormatMenuOpen(false);
                setOrganizerMenuOpen((prev) => !prev);
              }}
              aria-haspopup="menu"
              aria-expanded={organizerMenuOpen}
              aria-label="Note organizer actions"
              title="More note options"
            >
              <Ellipsis size={16} />
            </button>
            {organizerMenuOpen && (
              <div ref={placePopover} className="compact-menu-popover" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="compact-menu-item"
                  onClick={() => {
                    setShowAllSequential((prev) => !prev);
                    setOrganizerMenuOpen(false);
                  }}
                >
                  <List size={14} />
                  <span>
                    {showAllSequential ? 'Back to editor' : `All notes (${notes.length})`}
                  </span>
                </button>
                {activeNote && notes.length > 1 && (
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item text-danger"
                    onClick={() => {
                      if (confirmDeleteNote) {
                        setConfirmDeleteNote(false);
                        setOrganizerMenuOpen(false);
                        deleteNote(activeNote.id);
                      } else {
                        setConfirmDeleteNote(true);
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    <span>
                      {confirmDeleteNote
                        ? `Confirm delete "${activeNote.title}"`
                        : 'Delete note'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {showNewNoteForm && (
        <form
          className="idea-quick-form"
          onSubmit={(e) => {
            e.preventDefault();
            createNote(newNoteTitle, newNoteFolder);
            setNewNoteTitle('');
            setShowNewNoteForm(false);
          }}
        >
          <input
            type="text"
            value={newNoteTitle}
            onChange={(e) => setNewNoteTitle(e.target.value)}
            placeholder="Note title…"
            required
            autoFocus
          />
          <input
            type="text"
            value={newNoteFolder}
            onChange={(e) => setNewNoteFolder(e.target.value)}
            placeholder="Folder / Section (e.g., Literature, Methods)"
          />
          <div className="idea-quick-actions">
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setShowNewNoteForm(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-xs">
              Create Note
            </button>
          </div>
        </form>
      )}

      {showAllSequential ? (
        <div className="notes-sequential-list">
          {notes.length === 0 ? (
            <div className="empty-state">
              <p className="muted-text">Create a note to start writing.</p>
            </div>
          ) : (
            notesByRecency.map((note, idx) => (
              <article
                key={note.id}
                className="note-seq-card"
                onClick={() => {
                  setActiveNoteId(note.id);
                  setShowAllSequential(false);
                }}
              >
                <div className="note-seq-card-header">
                  <span className="note-seq-badge">#{idx + 1}</span>
                  <strong>{note.title}</strong>
                  <span className="badge badge-blue">
                    {note.folder || 'General'}
                  </span>
                </div>
                <div
                  className="note-seq-card-body"
                  dangerouslySetInnerHTML={{
                    __html:
                      note.richTextContent ||
                      '<p class="muted-text">Empty note — click to write…</p>',
                  }}
                />
              </article>
            ))
          )}
        </div>
      ) : activeNote ? (
        <>
          <div
            className="notes-toolbar"
            role="toolbar"
            aria-label="Formatting"
            onPointerDown={(e) => {
              if (!(e.target as HTMLElement).closest('input, select')) {
                e.preventDefault();
              }
            }}
          >
            <select
              className="relation-select notes-style-select"
              value={blockStyle}
              onChange={(e) => {
                const next = e.target.value as 'P' | 'H1' | 'H2' | 'H3';
                setBlockStyle(next);
                execFormatCommand('formatBlock', next);
              }}
              aria-label="Text style"
            >
              <option value="P">Paragraph</option>
              <option value="H1">Heading 1</option>
              <option value="H2">Heading 2</option>
              <option value="H3">Heading 3</option>
            </select>
            <select
              className="relation-select notes-style-select"
              value={documentFont}
              onChange={(e) => {
                if (activeNote) updateNote(activeNote.id, { documentFont: e.target.value });
              }}
              aria-label="Document font"
              title="Document font"
            >
              {DOCUMENT_FONTS.map((font) => (
                <option key={font.label} value={font.value} style={{ fontFamily: font.value }}>
                  {font.label}
                </option>
              ))}
            </select>
            <div className="paper-picker-wrap">
              <button
                type="button"
                className={`btn btn-ghost btn-xs ${paperPickerOpen ? 'active' : ''}`}
                onClick={() => setPaperPickerOpen((prev) => !prev)}
                aria-haspopup="dialog"
                aria-expanded={paperPickerOpen}
                aria-label="Choose your paper"
                title="Choose your paper"
              >
                <Layers size={14} />
                <span>Paper</span>
              </button>
              {paperPickerOpen && (
                <div
                  ref={placePopover}
                  className="paper-picker-popover"
                  role="dialog"
                  aria-label="Paper settings"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <div className="paper-preset-grid">
                    {PAPER_PRESETS.map((preset) => (
                      <button
                        key={preset.hex}
                        type="button"
                        className={`paper-preset-swatch ${paperColor === preset.hex ? 'active' : ''}`}
                        style={{ background: preset.hex }}
                        onClick={() =>
                          activeNote &&
                          updateNote(activeNote.id, { paperColor: preset.hex })
                        }
                        aria-label={`Paper ${preset.name}`}
                        title={preset.name}
                      />
                    ))}
                  </div>
                  <label className="paper-picker-row">
                    <span>Custom</span>
                    <input
                      type="color"
                      value={paperColor}
                      onChange={(e) =>
                        activeNote &&
                        updateNote(activeNote.id, { paperColor: e.target.value })
                      }
                      aria-label="Custom paper colour"
                    />
                  </label>
                  <label className="paper-picker-row">
                    <span>Ruling</span>
                    <select
                      className="relation-select"
                      value={paperRuling}
                      onChange={(e) =>
                        activeNote &&
                        updateNote(activeNote.id, {
                          paperRuling: e.target.value as NoteItem['paperRuling'],
                        })
                      }
                      aria-label="Paper ruling"
                    >
                      <option value="blank">Blank</option>
                      <option value="ruled">Ruled</option>
                      <option value="dotted">Dotted</option>
                      <option value="grid">Grid</option>
                    </select>
                  </label>
                  <label className="paper-picker-row">
                    <span>Texture</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={0.5}
                      value={textureIntensity}
                      onChange={(e) =>
                        activeNote &&
                        updateNote(activeNote.id, {
                          textureIntensity: parseFloat(e.target.value),
                        })
                      }
                      aria-label="Paper texture intensity"
                    />
                    <span>{textureIntensity}%</span>
                  </label>
                </div>
              )}
            </div>
            {notesZoom !== 1 && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setNotesZoom(1)}
                title="Reset notes zoom"
                aria-label="Reset notes zoom"
              >
                {Math.round(notesZoom * 100)}%
              </button>
            )}
            <span className="toolbar-divider" aria-hidden="true" />
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('bold')}
              title="Bold"
              aria-label="Bold"
            >
              <Bold size={15} />
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('italic')}
              title="Italic"
              aria-label="Italic"
            >
              <Italic size={15} />
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('insertUnorderedList')}
              title="Bullet list"
              aria-label="Bullet list"
            >
              <List size={15} />
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => execFormatCommand('insertOrderedList')}
              title="Numbered list"
              aria-label="Numbered list"
            >
              <ListOrdered size={15} />
            </button>
            <span className="toolbar-divider" aria-hidden="true" />
            <button
              type="button"
              className={`btn btn-ghost btn-xs ${showRefDrawer ? 'active' : ''}`}
              onClick={() => setShowRefDrawer((prev) => !prev)}
              title="Insert excerpt or document reference"
            >
              <Bookmark size={14} />
              <span>Insert Ref</span>
            </button>
            {magicPencilActive && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  const sel = window.getSelection();
                  const range =
                    sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)
                      ? sel.getRangeAt(0)
                      : lastEditorRangeRef.current;
                  const endpoint = range ? endpointFromRange(range) : null;
                  if (endpoint) beginLinkFrom(endpoint);
                }}
                title="Link the current selection with Magic Pencil"
                aria-label="Link selection"
              >
                <Spline size={14} />
                <span>Link selection</span>
              </button>
            )}
            <div className="notes-overflow-wrap">
              <button
                type="button"
                className={`tool-btn ${formatMenuOpen ? 'active' : ''}`}
                onClick={() => {
                  setOrganizerMenuOpen(false);
                  setFormatMenuOpen((prev) => !prev);
                }}
                aria-haspopup="menu"
                aria-expanded={formatMenuOpen}
                aria-label="More formatting options"
                title="More formatting options"
              >
                <Ellipsis size={15} />
              </button>
              {formatMenuOpen && (
                <div ref={placePopover} className="compact-menu-popover" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item"
                    onClick={() => {
                      setFormatMenuOpen(false);
                      handleInsertWebLink();
                    }}
                  >
                    <Link size={14} />
                    <span>Insert link</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item"
                    onClick={() => {
                      setFormatMenuOpen(false);
                      execFormatCommand('undo');
                    }}
                  >
                    <Undo size={14} />
                    <span>Undo</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="compact-menu-item"
                    onClick={() => {
                      setFormatMenuOpen(false);
                      execFormatCommand('redo');
                    }}
                  >
                    <Redo size={14} />
                    <span>Redo</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {audioError && (
            <div className="alert-banner alert-error" style={{ margin: '6px 12px 0' }}>
              <span>{audioError}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setAudioError(null)}
                aria-label="Dismiss audio message"
              >
                ×
              </button>
            </div>
          )}

          {activeNote &&
            (() => {
              const touching = (activeWorkspace?.links ?? []).filter(
                (link) =>
                  link.source.noteId === activeNote.id ||
                  link.target.noteId === activeNote.id ||
                  link.source.id === activeNote.id ||
                  link.target.id === activeNote.id
              );
              if (!touching.length) return null;
              return (
                <div className="note-backlinks" aria-label="Connections for this note">
                  <strong className="text-xs">Connections ({touching.length})</strong>
                  {touching.map((link) => {
                    const fromThisNote =
                      link.source.noteId === activeNote.id || link.source.id === activeNote.id;
                    const other = fromThisNote ? link.target : link.source;
                    return (
                      <span key={link.id} className="inline-flex items-center gap-1">
                        <Star
                          size={13}
                          style={{ color: link.color, fill: link.color }}
                          aria-hidden="true"
                        />
                        <button
                          type="button"
                          className="doc-link-btn text-xs"
                          onClick={() => openEndpoint(other)}
                          aria-label={`Open linked ${other.label || other.id}`}
                        >
                          {other.label || other.id}
                        </button>
                        <span className="muted-text text-xs">
                          · {link.relation}
                          {link.status === 'broken' ? ' · Broken' : ''}
                        </span>
                      </span>
                    );
                  })}
                </div>
              );
            })()}

          {showRefDrawer && activeWorkspace && (
            <div className="insert-ref-drawer">
              <div className="insert-ref-section">
                <strong>Excerpts</strong>
                {activeWorkspace.excerpts.length === 0 ? (
                  <span className="muted-text text-xs">No excerpts yet</span>
                ) : (
                  activeWorkspace.excerpts.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      className="ref-chip"
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        const pill = document.createElement('button');
                        pill.type = 'button';
                        pill.className = 'excerpt-link-pill';
                        pill.setAttribute('contenteditable', 'false');
                        pill.setAttribute('data-excerpt-id', ex.id);
                        pill.textContent = `${ex.documentTitle} · p. ${ex.pageNumber}`;
                        insertInlineNode(pill);
                        setShowRefDrawer(false);
                      }}
                    >
                      {ex.documentTitle} · p. {ex.pageNumber}
                    </button>
                  ))
                )}
              </div>
              <div className="insert-ref-section">
                <strong>Documents</strong>
                {activeWorkspace.documents.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className="ref-chip"
                    onClick={() => {
                      const pill = document.createElement('button');
                      pill.type = 'button';
                      pill.className = 'excerpt-link-pill';
                      pill.setAttribute('contenteditable', 'false');
                      pill.setAttribute('data-doc-id', doc.id);
                      pill.setAttribute('data-page-number', '1');
                      pill.textContent = doc.title;
                      insertInlineNode(pill);
                      setShowRefDrawer(false);
                    }}
                  >
                    {doc.title}
                  </button>
                ))}
              </div>
              {projects.length > 1 && (
                <div className="insert-ref-section">
                  <strong>Other Projects</strong>
                  {projects
                    .filter((proj) => proj.id !== activeWorkspace.project.id)
                    .map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        className="ref-chip"
                        onClick={() => {
                          const pill = document.createElement('button');
                          pill.type = 'button';
                          pill.className = 'excerpt-link-pill';
                          pill.setAttribute('contenteditable', 'false');
                          pill.setAttribute('data-project-id', proj.id);
                          pill.textContent = `Project: ${proj.title}`;
                          insertInlineNode(pill);
                          setShowRefDrawer(false);
                        }}
                      >
                        {proj.title}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {autoLinkQuery !== null && (
            <div
              className="insert-ref-popover"
              role="listbox"
              aria-label="Auto-Link suggestions"
            >
              <div className="insert-ref-section">
                <strong>// Auto-Link Source ({matchingExcerpts.length})</strong>
                {matchingExcerpts.length === 0 ? (
                  <span className="muted-text text-xs">
                    No matching excerpts found.
                  </span>
                ) : (
                  matchingExcerpts.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      className="ref-chip"
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        removeAutoLinkTriggerText(/\/\/[^\n/]{0,40}$/);
                        const pill = document.createElement('button');
                        pill.type = 'button';
                        pill.className = 'excerpt-link-pill';
                        pill.setAttribute('contenteditable', 'false');
                        pill.setAttribute('data-excerpt-id', ex.id);
                        pill.setAttribute('data-doc-id', ex.documentId);
                        pill.setAttribute(
                          'data-page-number',
                          String(ex.pageNumber)
                        );
                        pill.textContent = `${ex.documentTitle} · p. ${ex.pageNumber}`;
                        insertInlineNode(pill);
                        setAutoLinkQuery(null);
                      }}
                    >
                      {ex.documentTitle} · p. {ex.pageNumber} — “
                      {ex.text.slice(0, 38)}…”
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="notes-canvas-wrap">
            <div className="notes-scroll-area" ref={notesScrollRef}>
              <div
                ref={notesStageRef}
                className="notes-canvas-stage"
                style={{
                  backgroundColor: paperColor,
                  backgroundImage: paperBackgroundLayers.join(', '),
                  backgroundSize: paperBackgroundSizes.join(', '),
                  color: suggestedInkForPaper(paperColor),
                  zoom: notesZoom,
                } as React.CSSProperties}
              >
                <div
                  ref={editorRef}
                  className="notes-editable"
                  style={{ fontFamily: documentFont }}
                  contentEditable={!isInkMode && !magicPencilActive}
                  suppressContentEditableWarning
                  role="textbox"
                  aria-multiline="true"
                  aria-label="Rich text notes editor"
                  onInput={(e) => {
                    ensureBlockIds(e.currentTarget);
                    updateNote(activeNote.id, {
                      richTextContent: e.currentTarget.innerHTML,
                    });
                    detectAutoLinkTrigger();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setAutoLinkQuery(null);
                      setIsInkMode(false);
                    }
                  }}
                  onClick={handleEditorClick}
                  onPointerDownCapture={(e) => {
                    dispatchSpaceFocus('notes');
                    if (!magicPencilActive || e.pointerType !== 'pen') return;
                    const endpoint = blockEndpointAtClient(e.clientX, e.clientY);
                    const point = stagePointFromClient(e.clientX, e.clientY);
                    if (!endpoint || !point) return;
                    e.preventDefault();
                    e.stopPropagation();
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore synthetic capture failure
                    }
                    const reducedMotion =
                      typeof window !== 'undefined' &&
                      typeof window.matchMedia === 'function' &&
                      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    const drag = {
                      pointerId: e.pointerId,
                      endpoint,
                      startedPending: Boolean(pendingLinkSource),
                      from: point,
                      to: point,
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      moved: false,
                      reducedMotion,
                    };
                    magicDragRef.current = drag;
                    setMagicDrag(drag);
                    if (!pendingLinkSource) {
                      handleEndpointTap(endpoint);
                    }
                  }}
                  onPointerMoveCapture={(e) => {
                    const drag = magicDragRef.current;
                    if (!drag || e.pointerId !== drag.pointerId) return;
                    const point = stagePointFromClient(e.clientX, e.clientY);
                    if (!point) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const moved =
                      drag.moved ||
                      Math.hypot(
                        e.clientX - drag.startClientX,
                        e.clientY - drag.startClientY
                      ) > 12;
                    const to = drag.reducedMotion
                      ? point
                      : {
                          x: drag.to.x + (point.x - drag.to.x) * 0.55,
                          y: drag.to.y + (point.y - drag.to.y) * 0.55,
                        };
                    const next = { ...drag, to, moved };
                    magicDragRef.current = next;
                    setMagicDrag(next);
                  }}
                  onPointerUpCapture={(e) => {
                    const drag = magicDragRef.current;
                    if (!drag || e.pointerId !== drag.pointerId) return;
                    magicDragRef.current = null;
                    setMagicDrag(null);
                    e.preventDefault();
                    e.stopPropagation();
                    const target =
                      blockEndpointAtClient(e.clientX, e.clientY) ?? drag.endpoint;
                    if (drag.startedPending) {
                      handleEndpointTap(target);
                    } else if (drag.moved && !endpointsEqual(target, drag.endpoint)) {
                      addSpaceLink(drag.endpoint, target);
                      cancelPendingLink();
                    } else if (drag.moved) {
                      cancelPendingLink();
                    }
                    // Tap (not moved): source stays armed for navigation.
                  }}
                  onPointerCancelCapture={(e) => {
                    if (magicDragRef.current?.pointerId === e.pointerId) {
                      magicDragRef.current = null;
                      setMagicDrag(null);
                    }
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes(ACT_SECTION_MIME)) {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                    }
                  }}
                  onDrop={(e) => {
                    const payload = parseActSectionDrag(
                      e.dataTransfer.getData(ACT_SECTION_MIME)
                    );
                    if (!payload || !activeNote || !editorRef.current) return;
                    e.preventDefault();
                    const el = editorRef.current;
                    el.focus();
                    const docAny = document as Document & {
                      caretRangeFromPoint?: (x: number, y: number) => Range | null;
                    };
                    const caret = docAny.caretRangeFromPoint?.(e.clientX, e.clientY);
                    const selection = window.getSelection();
                    if (caret && selection && el.contains(caret.startContainer)) {
                      selection.removeAllRanges();
                      selection.addRange(caret);
                    }
                    insertHtmlAtSelection(el, payload.html);
                    lastEditorRangeRef.current = null;
                    updateNote(activeNote.id, { richTextContent: el.innerHTML });
                  }}
                />
                <svg
                  ref={inkSvgRef}
                  className={`notes-ink-svg ${
                    isInkMode ? (isEraserMode ? 'ink-active eraser-active' : 'ink-active') : ''
                  }`}
                  style={{
                    touchAction: isInkMode
                      ? pencilOnly
                        ? 'pan-x pan-y'
                        : 'none'
                      : undefined,
                  }}
                  onPointerDown={(e) => {
                    if (
                      e.pointerType === 'pen' &&
                      !isEraserMode &&
                      pencilDoubleTapRef.current.onDown({
                        pointerId: e.pointerId,
                        x: e.clientX,
                        y: e.clientY,
                        now: performance.now(),
                      })
                    ) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setPencilTapHint({
                        x: e.clientX - rect.left,
                        y: e.clientY - rect.top,
                        label: cyclePencilTool(),
                      });
                      e.stopPropagation();
                      e.preventDefault();
                      return;
                    }
                    if (!isInkMode) return;
                    setPenHover(null);
                    e.stopPropagation();
                    const detected = notesTrackerRef.current.markDown(e.nativeEvent);
                    if (detected === 'pencil' || detected === 'hand') {
                      setDetectedInput(detected);
                    }
                    if (!isEraserMode && notesTrackerRef.current.shouldIgnoreTouch(e.nativeEvent, pencilOnly && !(appSettings.fingerDraw ?? false))) return;
                    if (
                      isEraserMode &&
                      e.pointerType === 'touch' &&
                      isLikelyPalmTouch(e.nativeEvent)
                    ) {
                      return;
                    }

                    const currentLock = activeInkPointerRef.current;
                    if (currentLock && currentLock.id !== e.pointerId) {
                      const canPreempt =
                        e.pointerType === 'pen' &&
                        currentLock.type === 'touch' &&
                        Date.now() - currentLock.startedAt < 350;
                      if (!canPreempt) return;
                      activeInkPointsRef.current = null;
                      lastLiveMidRef.current = null;
                      isErasingRef.current = false;
                    }

                    e.preventDefault();
                    activeInkPointerRef.current = {
                      id: e.pointerId,
                      type: e.pointerType,
                      startedAt: Date.now(),
                    };
                    try {
                      e.currentTarget.setPointerCapture(e.pointerId);
                    } catch {
                      // Ignore
                    }
                    const rect = e.currentTarget.getBoundingClientRect();
                    inkSvgRectRef.current = rect;
                    const x = e.clientX - rect.left;
                    const y = e.clientY - rect.top;
                    if (isEraserMode) {
                      isErasingRef.current = true;
                      eraseAtPoint(x, y);
                      return;
                    }

                    const liveCanvas = liveInkCanvasRef.current;
                    const dpr = Math.min(window.devicePixelRatio || 1, inkDprCap);
                    if (liveCanvas && rect.width > 0 && rect.height > 0) {
                      const targetW = Math.max(1, Math.round(rect.width * dpr));
                      const targetH = Math.max(1, Math.round(rect.height * dpr));
                      if (liveCanvas.width !== targetW || liveCanvas.height !== targetH) {
                        liveCanvas.width = targetW;
                        liveCanvas.height = targetH;
                      }
                      const ctx = liveCanvas.getContext('2d');
                      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
                      ctx?.clearRect(0, 0, rect.width, rect.height);
                    }

                    const p0 = getSmoothedPressure(e.pressure, undefined, e.pointerType);
                    const pt0: Point2D = {
                      x,
                      y,
                      p: p0,
                      tiltX: e.pointerType === 'pen' ? e.tiltX : undefined,
                      tiltY: e.pointerType === 'pen' ? e.tiltY : undefined,
                    };
                    activeInkPointsRef.current = [pt0];
                    lastLiveMidRef.current = { x, y };
                    const ctx = liveCanvas?.getContext('2d') ?? null;
                    liveInkCtxRef.current = ctx;
                    if (ctx) {
                      const seg = computeStrokeSegmentStyle(inkStyle, inkWidth, pt0, pt0);
                      ctx.save();
                      ctx.fillStyle = inkColor;
                      ctx.globalAlpha = seg.alpha;
                      ctx.beginPath();
                      ctx.arc(x, y, seg.lineWidth * 0.5, 0, Math.PI * 2);
                      ctx.fill();
                      ctx.restore();
                    }
                  }}
                  onPointerMove={(e) => {
                    if (!isInkMode) return;
                    if (e.pointerType === 'pen' && e.buttons === 0 && !activeInkPointerRef.current) {
                      const r = e.currentTarget.getBoundingClientRect();
                      if (r.width > 0 && r.height > 0) {
                        setPenHover({ x: e.clientX - r.left, y: e.clientY - r.top });
                      }
                      return;
                    }
                    if (penHover) setPenHover(null);
                    if (
                      !activeInkPointerRef.current ||
                      e.pointerId !== activeInkPointerRef.current.id ||
                      e.pointerType !== activeInkPointerRef.current.type
                    ) {
                      return;
                    }
                    const rect = inkSvgRectRef.current ?? e.currentTarget.getBoundingClientRect();
                    const events =
                      typeof e.nativeEvent.getCoalescedEvents === 'function'
                        ? e.nativeEvent.getCoalescedEvents()
                        : [e.nativeEvent];
                    const samples = events.length > 0 ? events : [e.nativeEvent];

                    if (isEraserMode && isErasingRef.current) {
                      for (const ev of samples) {
                        eraseAtPoint(ev.clientX - rect.left, ev.clientY - rect.top);
                      }
                      return;
                    }
                    const pts = activeInkPointsRef.current;
                    if (!pts) return;
                    const ctx = liveInkCtxRef.current ?? liveInkCanvasRef.current?.getContext('2d') ?? null;
                    if (ctx) {
                      ctx.save();
                      ctx.strokeStyle = inkColor;
                      ctx.lineCap = 'round';
                      ctx.lineJoin = 'round';
                    }
                    for (const ev of samples) {
                      const sx = ev.clientX - rect.left;
                      const sy = ev.clientY - rect.top;
                      const prev = pts[pts.length - 1];
                      if (prev && Math.hypot(sx - prev.x, sy - prev.y) < 0.45) continue;
                      const pressure = getSmoothedPressure(
                        ev.pressure,
                        prev?.p,
                        ev.pointerType
                      );
                      const currPt: Point2D = {
                        x: sx,
                        y: sy,
                        p: pressure,
                        tiltX: ev.pointerType === 'pen' ? ev.tiltX : undefined,
                        tiltY: ev.pointerType === 'pen' ? ev.tiltY : undefined,
                      };
                      pts.push(currPt);
                      if (ctx && prev) {
                        const midX = (prev.x + sx) * 0.5;
                        const midY = (prev.y + sy) * 0.5;
                        const startMid = lastLiveMidRef.current ?? { x: prev.x, y: prev.y };
                        const seg = computeStrokeSegmentStyle(inkStyle, inkWidth, prev, currPt);
                        ctx.beginPath();
                        ctx.lineWidth = seg.lineWidth;
                        ctx.globalAlpha = seg.alpha;
                        ctx.moveTo(startMid.x, startMid.y);
                        ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
                        ctx.stroke();
                        lastLiveMidRef.current = { x: midX, y: midY };
                      }
                    }
                    if (ctx) ctx.restore();
                  }}
                  onPointerUp={(e) => {
                    notesTrackerRef.current.markUpOrCancel(e.nativeEvent);
                    if (e.pointerType === 'pen' && !isEraserMode) {
                      pencilDoubleTapRef.current.onUp({
                        pointerId: e.pointerId,
                        x: e.clientX,
                        y: e.clientY,
                        now: performance.now(),
                      });
                    }
                    if (
                      !activeInkPointerRef.current ||
                      e.pointerId !== activeInkPointerRef.current.id ||
                      e.pointerType !== activeInkPointerRef.current.type
                    ) {
                      return;
                    }
                    activeInkPointerRef.current = null;
                    isErasingRef.current = false;
                    lastLiveMidRef.current = null;
                    const liveCanvas = liveInkCanvasRef.current;
                    if (liveCanvas) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      liveCanvas
                        .getContext('2d')
                        ?.clearRect(0, 0, Math.max(rect.width, liveCanvas.width), Math.max(rect.height, liveCanvas.height));
                    }
                    const pts = activeInkPointsRef.current;
                    activeInkPointsRef.current = null;
                    if (!isInkMode || !pts || isEraserMode) return;
                    if (pts.length >= 1) {
                      const snappedShape = recognizeAndSnapInkShape(pts, 1, 1);
                      const committed = snappedShape
                        ? snappedShape.points
                        : pts.length === 1
                          ? [pts[0], { ...pts[0], x: pts[0].x + 0.5, y: pts[0].y + 0.5 }]
                          : pts;
                      const nextStrokes = [
                        ...(activeNote.inkStrokes ?? []),
                        {
                          color: inkColor,
                          width: inkWidth,
                          style: inkStyle,
                          points: committed,
                        },
                      ];
                      updateNote(activeNote.id, { inkStrokes: nextStrokes });
                    }
                  }}
                  onPointerCancel={(e) => {
                    notesTrackerRef.current.markUpOrCancel(e.nativeEvent);
                    if (e.pointerType === 'pen' && !isEraserMode) {
                      pencilDoubleTapRef.current.onUp({
                        pointerId: e.pointerId,
                        x: e.clientX,
                        y: e.clientY,
                        now: performance.now(),
                      });
                    }
                    // Ignore palm/secondary pointercancel so active Pencil strokes keep emitting!
                    if (
                      !activeInkPointerRef.current ||
                      e.pointerId !== activeInkPointerRef.current.id ||
                      e.pointerType !== activeInkPointerRef.current.type
                    ) {
                      return;
                    }
                    activeInkPointerRef.current = null;
                    isErasingRef.current = false;
                    lastLiveMidRef.current = null;
                    const liveCanvas = liveInkCanvasRef.current;
                    if (liveCanvas) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      liveCanvas
                        .getContext('2d')
                        ?.clearRect(0, 0, Math.max(rect.width, liveCanvas.width), Math.max(rect.height, liveCanvas.height));
                    }
                    const pts = activeInkPointsRef.current;
                    activeInkPointsRef.current = null;
                    if (isInkMode && pts && pts.length >= 2) {
                      const nextStrokes = [
                        ...(activeNote.inkStrokes ?? []),
                        {
                          color: inkColor,
                          width: inkWidth,
                          style: inkStyle,
                          points: pts,
                        },
                      ];
                      updateNote(activeNote.id, { inkStrokes: nextStrokes });
                    }
                  }}
                  onPointerLeave={() => setPenHover(null)}
                >
                  {(activeNote.inkStrokes ?? []).map((stroke, idx) => (
                    <polyline
                      key={`note_ink_${idx}`}
                      fill="none"
                      stroke={stroke.color}
                      strokeWidth={
                        stroke.style === 'highlighter'
                          ? Math.max(4, stroke.width * 3.2)
                          : stroke.width
                      }
                      strokeOpacity={stroke.style === 'highlighter' ? 0.34 : 1}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={stroke.points
                        .map((pt) => `${pt.x},${pt.y}`)
                        .join(' ')}
                    />
                  ))}
                </svg>
                <canvas
                  ref={liveInkCanvasRef}
                  className="notes-live-ink-canvas"
                  aria-hidden="true"
                />
                {penHover && isInkMode && (
                  <div
                    className="pencil-hover-ring"
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: penHover.x,
                      top: penHover.y,
                      width: isEraserMode
                        ? Math.max(18, eraseRadius * 1.5)
                        : inkStyle === 'highlighter'
                          ? Math.max(10, inkWidth * 3.2)
                          : Math.max(6, inkWidth + 3),
                      height: isEraserMode
                        ? Math.max(18, eraseRadius * 1.5)
                        : inkStyle === 'highlighter'
                          ? Math.max(10, inkWidth * 3.2)
                          : Math.max(6, inkWidth + 3),
                      transform: 'translate(-50%, -50%)',
                      borderRadius: '50%',
                      pointerEvents: 'none',
                      zIndex: 40,
                      border: isEraserMode
                        ? '1.5px dashed #ef4444'
                        : `1.5px solid ${inkColor}`,
                      background: isEraserMode
                        ? 'rgba(239, 68, 68, 0.10)'
                        : inkStyle === 'highlighter'
                          ? `${inkColor}44`
                          : `${inkColor}22`,
                    }}
                  />
                )}
                {pencilTapHint && (
                  <div
                    className="pencil-tap-hint"
                    style={{ left: pencilTapHint.x, top: pencilTapHint.y }}
                    aria-hidden="true"
                  >
                    {pencilTapHint.label}
                  </div>
                )}
                {blockStars.map((star) => (
                  <button
                    key={star.endpoint.id}
                    type="button"
                    className="space-link-star note-block-star"
                    style={{ left: star.left, top: star.top, color: star.color }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEndpointTap(star.endpoint);
                    }}
                    aria-label={`Space link endpoint ${star.endpoint.label ?? star.endpoint.id}`}
                    title={star.count ? `${star.count} connection${star.count === 1 ? '' : 's'}` : 'Magic Pencil link endpoint'}
                  >
                    <Star size={14} aria-hidden="true" />
                    {star.count > 1 && <span className="space-link-count">{star.count}</span>}
                    <span className="sr-only">{star.count} connections</span>
                  </button>
                ))}
                {magicDrag && (
                  <svg className="space-link-whip-svg notes-whip-svg" aria-hidden="true">
                    <path
                      d={(() => {
                        const dx = magicDrag.to.x - magicDrag.from.x;
                        const dy = magicDrag.to.y - magicDrag.from.y;
                        const len = Math.hypot(dx, dy) || 1;
                        const amount = -Math.min(160, len * 0.22);
                        return buildWhipPath(magicDrag.from, magicDrag.to, {
                          x: (-dy / len) * amount,
                          y: (dx / len) * amount,
                        }).path;
                      })()}
                      className="magic-whip-preview"
                      fill="none"
                      stroke={linkColor}
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeDasharray="7 5"
                    />
                  </svg>
                )}
              </div>

              {(activeNote.audioNotes ?? []).length > 0 && (
                <div className="note-audio-tray" aria-label="Audio notes">
                  <div className="note-audio-header">
                    <Mic size={13} />
                    <span>Audio Notes ({activeNote.audioNotes?.length ?? 0})</span>
                  </div>
                  {(activeNote.audioNotes ?? []).map((audio, idx) => (
                    <div key={audio.id} className="note-audio-row">
                      <span className="note-audio-label">
                        #{idx + 1} ({Math.floor(audio.durationSec / 60)}:
                        {String(audio.durationSec % 60).padStart(2, '0')})
                      </span>
                      <audio controls src={audio.dataUrl} preload="metadata" />
                      <button
                        type="button"
                        className="icon-btn text-danger"
                        onClick={() =>
                          updateNote(activeNote.id, {
                            audioNotes: (activeNote.audioNotes ?? []).filter(
                              (item) => item.id !== audio.id
                            ),
                          })
                        }
                        title="Delete audio note"
                        aria-label="Delete audio note"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isInkMode && !isEraserMode && (
              <PaneToolOptionsPortal>
                <div className="pane-tool-options">
                  <span className="pane-tool-options-label">Pen</span>
                  {(
                    [
                      { id: 'pen', label: 'Pen' },
                      { id: 'highlighter', label: 'Marker' },
                      { id: 'calligraphy', label: 'Nib' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`btn btn-xs ${inkStyle === s.id ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setInkStyle(s.id)}
                      aria-pressed={inkStyle === s.id}
                    >
                      {s.label}
                    </button>
                  ))}
                  {[2, 4, 7].map((w) => (
                    <button
                      key={w}
                      type="button"
                      className={`btn btn-xs ${Math.round(inkWidth) === w ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => setInkWidth(w)}
                      aria-label={`Stroke width ${w}px`}
                    >
                      {w}px
                    </button>
                  ))}
                  {PEN_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={`color-dot ${inkColor === color ? 'selected' : ''}`}
                      style={{ background: color, width: 16, height: 16 }}
                      onClick={() => {
                        setInkColor(color);
                        setIsEraserMode(false);
                      }}
                      aria-label={`Pen color ${color}`}
                    />
                  ))}
                  <button
                    type="button"
                    className={`icon-btn ${pencilOnly ? 'active' : ''}`}
                    onClick={handleTogglePencilOnly}
                    title={
                      pencilOnly
                        ? 'Pencil-only palm rejection ON (tap to allow finger draw)'
                        : 'Enable Pencil-only palm rejection'
                    }
                    aria-label="Toggle Apple Pencil palm rejection"
                  >
                    <span style={{ fontSize: 10, fontWeight: 700 }}>P</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={(activeNote.inkStrokes ?? []).length === 0}
                    onClick={() => {
                      const existing = activeNote.inkStrokes ?? [];
                      if (existing.length !== 0) {
                        updateNote(activeNote.id, {
                          inkStrokes: existing.slice(0, -1),
                        });
                      }
                    }}
                    title="Undo last pen stroke"
                    aria-label="Undo last pen stroke"
                  >
                    <Undo2 size={14} />
                  </button>
                </div>
              </PaneToolOptionsPortal>
            )}
            {isInkMode && isEraserMode && (
              <PaneToolOptionsPortal>
                <div className="pane-tool-options">
                  <span className="pane-tool-options-label">Eraser</span>
                  <button
                    type="button"
                    className={`icon-btn ${pencilOnly ? 'active' : ''}`}
                    onClick={handleTogglePencilOnly}
                    title={
                      pencilOnly
                        ? 'Pencil-only palm rejection ON (tap to allow finger draw)'
                        : 'Enable Pencil-only palm rejection'
                    }
                    aria-label="Toggle Apple Pencil palm rejection"
                  >
                    <span style={{ fontSize: 10, fontWeight: 700 }}>P</span>
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={(activeNote.inkStrokes ?? []).length === 0}
                    onClick={() => {
                      const existing = activeNote.inkStrokes ?? [];
                      if (existing.length !== 0) {
                        updateNote(activeNote.id, {
                          inkStrokes: existing.slice(0, -1),
                        });
                      }
                    }}
                    title="Undo last pen stroke"
                    aria-label="Undo last pen stroke"
                  >
                    <Undo2 size={14} />
                  </button>
                </div>
              </PaneToolOptionsPortal>
            )}

            <div
              ref={notesRailRef}
              className="floating-right-rail"
              style={notesBarDrag.barStyle}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Notes pen drawing controls"
            >
              <RailBarGrip
                label="Drag to move notes toolbar"
                onPointerDown={notesBarDrag.onHandlePointerDown}
                onPointerMove={notesBarDrag.onHandlePointerMove}
                onPointerUp={notesBarDrag.onHandlePointerUp}
              />
              {notesRailEditing && (
                <button
                  type="button"
                  className="icon-btn rail-edit-done"
                  onClick={() => setNotesRailEditing(false)}
                  aria-label="Done reordering tools"
                  title="Done — long-press a tool and drag to move it"
                >
                  <Check size={15} />
                </button>
              )}
              {notesRailOrder.map((id) => (
                <RailTool
                  key={id}
                  toolId={id}
                  editing={notesRailEditing}
                  onEnterEdit={() => setNotesRailEditing(true)}
                  onDragReorder={(clientY, midpoints) => {
                    const rail = notesRailRef.current;
                    if (!rail) return;
                    const next = computeReorderFromMidpoints(midpoints, id, clientY, notesRailOrder);
                    if (next) {
                      const others = (appSettings.toolOrder ?? []).filter(
                        (x) => !(NOTES_RAIL_ORDER as readonly string[]).includes(x)
                      );
                      updateSettings({ toolOrder: [...others, ...next] });
                    }
                  }}
                >
                  {id === 'notesPen' && (
                    <button
                      type="button"
                      className={`icon-btn ${
                        isInkMode && !isEraserMode && !magicPencilActive ? 'active' : ''
                      }`}
                      onClick={() => {
                        if (magicPencilActive) {
                          cancelPendingLink();
                          setMagicPencilActive(false);
                          setIsInkMode(true);
                          setIsEraserMode(false);
                          return;
                        }
                        if (!(isInkMode && isEraserMode)) {
                          setIsInkMode((prev) => !prev);
                        }
                        setIsEraserMode(false);
                      }}
                      title="Draw ink strokes (not text). In Text mode, write with Pencil to enter text."
                      aria-label="Toggle pen drawing mode"
                    >
                      <PenTool size={15} />
                    </button>
                  )}
                  {id === 'notesMagic' && (
                    <button
                      type="button"
                      className={`icon-btn ${magicPencilActive ? 'active' : ''}`}
                      onClick={() => {
                        if (magicPencilActive) {
                          cancelPendingLink();
                          setMagicPencilActive(false);
                        } else {
                          setIsInkMode(false);
                          setIsEraserMode(false);
                          setMagicPencilActive(true);
                        }
                      }}
                      title="Magic Pencil — make connections (its only job)"
                      aria-label="Magic Pencil connections"
                      aria-pressed={magicPencilActive}
                    >
                      <Spline size={15} />
                    </button>
                  )}
                  {id === 'notesEraser' && (
                    <button
                      type="button"
                      className={`icon-btn ${
                        isInkMode && isEraserMode && !magicPencilActive ? 'active' : ''
                      }`}
                      onClick={() => {
                        if (magicPencilActive) {
                          cancelPendingLink();
                          setMagicPencilActive(false);
                          setIsInkMode(true);
                          setIsEraserMode(true);
                          return;
                        }
                        if (isInkMode && isEraserMode) {
                          setIsEraserMode(false);
                          setIsInkMode(false);
                        } else {
                          setIsInkMode(true);
                          setIsEraserMode(true);
                        }
                      }}
                      title="Eraser (click or drag over strokes)"
                      aria-label="Notes ink eraser"
                    >
                      <Eraser size={15} />
                    </button>
                  )}
                  {id === 'notesKeyboard' && (
                    <button
                      type="button"
                      className={`icon-btn ${softKeyboardVisible ? 'active' : ''}`}
                      disabled={isInkMode}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={toggleSoftKeyboard}
                      title={
                        isInkMode
                          ? 'Switch to Text mode to type or handwrite'
                          : softKeyboardVisible
                            ? 'Hide keyboard (write with Pencil for handwriting)'
                            : 'Show keyboard (or write with Pencil for handwriting)'
                      }
                      aria-label="Toggle keyboard"
                    >
                      <KeyboardIcon size={15} />
                    </button>
                  )}
                </RailTool>
              ))}
              {detectedInput && (
                <span className="input-mode-badge" aria-live="polite">
                  {detectedInput === 'pencil' ? 'Pencil' : 'Hand'}
                </span>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="empty-state">
          <p className="muted-text">Create a note to start writing.</p>
        </div>
      )}
      {actViewer && (
        <ActViewerModal
          packId={actViewer.packId}
          unit={actViewer.unit}
          onClose={() => setActViewer(null)}
        />
      )}
    </div>
  );
};
