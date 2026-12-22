import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Eraser,
  ChevronLeft,
  Check,
  ChevronRight,
  Gavel,
  Grip,
  LayoutGrid,
  Lightbulb,
  Link2,
  List,
  MessageSquare,
  Mic,
  NotebookPen,
  PenTool,
  Plus,
  RotateCcw,
  Spline,
  Square,
  Star,
  Trash2,
  Undo2,
  ZoomIn,
  X,
  ZoomOut,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  classifyInkGesture,
  recognizeAndSnapInkShape,
} from '../../lib/inkGestures';
import {
  smoothScrollContainerTo,
  smoothScrollElementIntoView,
} from '../../lib/gsapScroll';
import { useDevice } from '../../context/DeviceContext';
import { useAuth } from '../../context/AuthContext';
import type {
  AudioNote,
  ExcerptCard,
  HighlightColor,
  IdeaCard,
  InkStyle,
  NormalizedRect,
  Point2D,
} from '../../types/agrasandhani';
import {
  attachTouchDrawingGuard,
  classifyPointerInput,
  computeStrokeSegmentStyle,
  createPencilDoubleTapDetector,
  createPencilTracker,
  getSmoothedPressure,
  isLikelyPalmTouch,
  type PencilDoubleTapDetector,
  type PencilTracker,
} from '../../lib/pencilInput';
import {
  buildCurvedConnection,
  buildCurvedPreview,
  type CardBox,
  type EdgeSide,
} from '../../lib/connectionGeometry';
import {
  pinchScale,
  touchDistance,
  touchMidpoint,
} from '../../lib/pinchZoom';
import {
  findTrainLinks,
  hasTrainNeighbour,
  sortTrainMembers,
  type CardRect,
} from '../../lib/thoughtTrain';
import { CANVAS_CENTER, CANVAS_SIZE } from '../../lib/canvasSize';
import { ACT_SECTION_MIME, parseActSectionDrag } from '../../lib/actContent';
import { isToolVisible, WS_RAIL_ORDER, orderedToolIds } from '../../lib/toolVisibility';
import { RailTool, RailBarGrip, computeReorderFromMidpoints, useFloatingBarDrag } from '../common/RailTool';
import {
  buildWhipPath,
  excerptEndpoint,
  ideaEndpoint,
  linksTouchingEndpoint,
} from '../../lib/links';
import type { LinkEndpoint } from '../../types/agrasandhani';
import { PaneToolOptionsPortal } from './PaneToolOptionsPortal';
import { dispatchSpaceFocus, dispatchZoomChanged, ZOOM_ACTION_EVENT, type ZoomAction, type ZoomSpace } from '../../lib/zoomBridge';
import { ActRefCardContent } from '../acts/ActRefCardContent';

const DEFAULT_RELATIONS = ['supports', 'contradicts', 'related to'] as const;

type ExcerptCardView = ExcerptCard & { groupName?: string };
type IdeaCardView = IdeaCard & { groupName?: string; comment?: string };

interface RelationStyle {
  key: 'green' | 'red' | 'blue';
  stroke: string;
  fill: string;
  border: string;
  text: string;
}

function starPoints(cx: number, cy: number, r: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = (-90 + i * 36) * (Math.PI / 180);
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

function getRelationStyle(label: string): RelationStyle {
  if (label === 'supports') {
    return {
      key: 'green',
      stroke: '#171717',
      fill: '#f5f5f5',
      border: '#d4d4d4',
      text: '#171717',
    };
  }
  if (label === 'contradicts') {
    return {
      key: 'red',
      stroke: '#525252',
      fill: '#e5e5e5',
      border: '#a3a3a3',
      text: '#333333',
    };
  }
  return {
    key: 'blue',
    stroke: '#737373',
    fill: '#fafafa',
    border: '#d4d4d4',
    text: '#525252',
  };
}

interface DragState {
  type: 'pan' | 'excerpt' | 'idea' | 'resize-excerpt' | 'resize-idea';
  id?: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  origWidth?: number;
  origHeight?: number;
}

interface DragLinkState {
  sourceId: string;
  fromSide: EdgeSide;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  targetId: string | null;
}

export interface WorkspaceCanvasProps {
  focusCardRequest?: { cardId: string; token: number } | null;
  onFocusCardHandled?: () => void;
}

interface DropSelectionPayload {
  documentId: string;
  pageNumber: number;
  text: string;
  surroundingContext?: string;
  rects?: NormalizedRect[];
  color?: HighlightColor;
  comment?: string;
}

/**
 * Interactive visual Workspace Canvas & accessible List view for excerpts, idea cards,
 * semantic card connections, audio notes, and freehand workspace ink.
 */
export const WorkspaceCanvas: React.FC<WorkspaceCanvasProps> = ({
  focusCardRequest,
  onFocusCardHandled,
}) => {
  const {
    activeWorkspace,
    activeDocumentId,
    saveExcerpt,
    jumpToExcerpt,
    updateExcerpt,
    deleteExcerpt,
    addIdeaCard,
    updateIdeaCard,
    deleteIdeaCard,
    arrangeWorkspaceSequentially,
    addConnection,
    deleteConnection,
    magicPencilActive,
    setMagicPencilActive,
    pendingLinkSource,
    linkColor,
    handleEndpointTap,
    beginLinkFrom,
    cancelPendingLink,
    addSpaceLink,
    updateSpaceLink,
    openEndpoint,
    sendEndpointToNote,
    setSelectedSpaceLinkId,
    addWorkspaceInkStroke,
    undoWorkspaceInk,
    eraseWorkspaceInkAt,
    detachFromThoughtTrain,
    setThoughtTrainColor,
  } = useWorkspace();

  const { settings: appSettings, updateSettings } = useAuth();
  const toolVisible = (id: string) => isToolVisible(appSettings, id);
  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('canvas');
  const [wsRailEditing, setWsRailEditing] = useState(false);
  const wsRailRef = useRef<HTMLDivElement | null>(null);
  const wsBarDrag = useFloatingBarDrag('agrasandhani_railpos_workspace_v1', {
    barRef: wsRailRef,
  });
  const [zoom, setZoom] = useState(() =>
    Math.min(2, Math.max(0.4, appSettings.defaultCanvasZoom ?? 1))
  );
  const [pan] = useState({ x: 0, y: 0 });
  useEffect(() => {
    dispatchZoomChanged('workspace', Math.round(zoom * 100));
  }, [zoom]);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [isConnectArming, setIsConnectArming] = useState(false);
  const [dragLink, setDragLink] = useState<DragLinkState | null>(null);
  const [magicDrag, setMagicDrag] = useState<{
    pointerId: number;
    sourceEndpoint: LinkEndpoint;
    sourceCardId: string | null;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    targetId: string | null;
    startClientX: number;
    startClientY: number;
    startedPending: boolean;
    reducedMotion: boolean;
  } | null>(null);
  const magicDragRef = useRef<typeof magicDrag>(null);
  const bendDragRef = useRef<{ linkId: string; pointerId: number } | null>(null);
  const [bendPreview, setBendPreview] = useState<Record<string, { x: number; y: number }>>({});
  const anchorDragRef = useRef<{
    linkId: string;
    end: 'source' | 'target';
    pointerId: number;
  } | null>(null);
  const [anchorPreview, setAnchorPreview] = useState<
    Record<string, { source?: { x: number; y: number }; target?: { x: number; y: number } }>
  >({});
  const [relationLabel, setRelationLabel] = useState<string>('supports');
  const [showQuickIdeaForm, setShowQuickIdeaForm] = useState(false);
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaText, setIdeaText] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingField, setEditingField] = useState<'comment' | 'text'>('comment');
  const [commentDraft, setCommentDraft] = useState('');
  const [recordingTarget, setRecordingTarget] = useState<{
    kind: 'excerpt' | 'idea';
    id: string;
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);
  // Set synchronously before awaiting getUserMedia so a double-tap cannot
  // start two recordings; latest-cards mirror so onstop never resurrects
  // notes deleted while recording.
  const audioStartingRef = useRef(false);

  const [showExcerpts] = useState(true);
  const [showIdeas] = useState(true);
  const [relationFilter] = useState<string>('all');
  const [inkMode, setInkMode] = useState(false);
  const [eraserMode, setEraserMode] = useState(false);
  const { effectiveInput: deviceInput } = useDevice();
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
    deviceInput === 'pencil' ? 14 : deviceInput === 'touch' ? 26 : 18;
  const [detectedInput, setDetectedInput] = useState<'pencil' | 'hand' | null>(null);
  const wsTrackerRef = useRef<PencilTracker>(createPencilTracker());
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
    setConnectSourceId(null);
    setIsConnectArming(false);
    setDragLink(null);
    if (!inkMode) {
      setInkMode(true);
      setEraserMode(false);
      return 'Pen';
    }
    if (!eraserMode) {
      setEraserMode(true);
      pencilDoubleTapRef.current.reset();
      return 'Eraser';
    }
    setEraserMode(false);
    return 'Pen';
  };
  const [inkColor, setInkColor] = useState('#171717');
  const [inkWidth, setInkWidth] = useState(2.5);
  const [inkStyle, setInkStyle] = useState<InkStyle>('pen');
  const [penHover, setPenHover] = useState<{ x: number; y: number } | null>(null);
  const activeInkPointsRef = useRef<Point2D[] | null>(null);
  const activeInkPointerRef = useRef<{
    id: number;
    type: string;
    startedAt: number;
  } | null>(null);
  const lastLiveMidRef = useRef<{ x: number; y: number } | null>(null);
  const liveInkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragPointerIdRef = useRef<number | null>(null);
  const dragPreviewRef = useRef<{ dx: number; dy: number; width?: number; height?: number }>({
    dx: 0,
    dy: 0,
  });
  const inkModeRef = useRef(inkMode);
  inkModeRef.current = inkMode;
  const pencilOnlyRef = useRef(pencilOnly);
  pencilOnlyRef.current = pencilOnly;
  const fingerDrawRef = useRef(appSettings.fingerDraw ?? false);
  fingerDrawRef.current = appSettings.fingerDraw ?? false;
  const [isDropActive, setIsDropActive] = useState(false);
  const [cardOrder, setCardOrder] = useState<string[]>([]);
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [chainFocusId, setChainFocusId] = useState<string | null>(null);
  const snapTargetRef = useRef<{ cardId: string; targetId: string } | null>(null);
  const magnetNearRef = useRef<string | null>(null);
  const [magnetLine, setMagnetLine] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const isPinchingRef = useRef(false);
  const pinchStateRef = useRef<{
    startZoom: number;
    startDist: number;
    stageAnchorX: number;
    stageAnchorY: number;
  } | null>(null);
  const pinchRafRef = useRef<number | null>(null);
  const pinchPreviewZoomRef = useRef<number>(1);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [longPressCard, setLongPressCard] = useState<{
    kind: 'excerpt' | 'idea';
    id: string;
    title: string;
  } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);

  const bringCardToFront = (id: string) => {
    setCardOrder((prev) =>
      prev[prev.length - 1] === id ? prev : [...prev.filter((item) => item !== id), id]
    );
  };

  const getCardZIndex = (id: string) => {
    const idx = cardOrder.indexOf(id);
    return idx === -1 ? 2 : 10 + idx;
  };

  const dragStateRef = useRef<DragState | null>(null);
  const didDragRef = useRef(false);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const cardElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const zoomPanRef = useRef({ zoom, pan });
  zoomPanRef.current = { zoom, pan };

  const applyZoom = (factor: number, clientX?: number, clientY?: number) => {
    const viewport = viewportRef.current;
    const { zoom: currentZoom } = zoomPanRef.current;
    const nextZoom = Math.min(2, Math.max(0.2, currentZoom * factor));
    if (!viewport) {
      zoomPanRef.current = { zoom: nextZoom, pan: { x: 0, y: 0 } };
      setZoom(nextZoom);
      return;
    }
    const rect = viewport.getBoundingClientRect();
    const anchorX = clientX !== undefined ? clientX - rect.left : rect.width / 2;
    const anchorY = clientY !== undefined ? clientY - rect.top : rect.height / 2;
    const stageX = (anchorX + viewport.scrollLeft) / currentZoom;
    const stageY = (anchorY + viewport.scrollTop) / currentZoom;

    zoomPanRef.current = { zoom: nextZoom, pan: { x: 0, y: 0 } };
    setZoom(nextZoom);
    window.requestAnimationFrame(() => {
      if (viewportRef.current) {
        viewportRef.current.scrollLeft = Math.max(0, stageX * nextZoom - anchorX);
        viewportRef.current.scrollTop = Math.max(0, stageY * nextZoom - anchorY);
      }
    });
  };

  const hasCards =
    !!activeWorkspace &&
    activeWorkspace.excerpts.length + activeWorkspace.ideas.length > 0;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewMode !== 'canvas' || !hasCards) return;
    const onZoomAction = (event: Event) => {
      const detail = (event as CustomEvent<{ space?: ZoomSpace; action?: ZoomAction }>).detail;
      if (detail?.space !== 'workspace' || !detail.action) return;
      if (detail.action === 'in') applyZoom(1.2);
      else if (detail.action === 'out') applyZoom(1 / 1.2);
      else {
        setZoom(1);
        const vp = viewportRef.current;
        if (vp) {
          vp.scrollLeft = Math.max(0, CANVAS_CENTER - vp.clientWidth / 2);
          vp.scrollTop = Math.max(0, CANVAS_CENTER - vp.clientHeight / 2);
        }
      }
    };
    window.addEventListener(ZOOM_ACTION_EVENT, onZoomAction);
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = Math.exp(-e.deltaY * 0.0015);
        applyZoom(factor, e.clientX, e.clientY);
      }
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      window.removeEventListener(ZOOM_ACTION_EVENT, onZoomAction);
      viewport.removeEventListener('wheel', onWheel);
    };
  }, [viewMode, hasCards]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewMode !== 'canvas' || !hasCards) return;
    return attachTouchDrawingGuard(
      viewport,
      () => inkModeRef.current && !isPinchingRef.current,
      () => pencilOnlyRef.current && !fingerDrawRef.current,
      wsTrackerRef.current
    );
  }, [viewMode, hasCards]);

  // Two-finger per-pane pinch zoom inside Workspace Canvas (never triggers whole-app zoom)
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewMode !== 'canvas' || !hasCards) return;

    const cancelActiveGesturesForPinch = () => {
      clearLongPressTimer();
      const activeDrag = dragStateRef.current;
      if (activeDrag?.id) {
        const el = cardElementsRef.current.get(activeDrag.id);
        if (el) {
          el.classList.remove('is-dragging');
          el.style.transform = '';
          el.style.width = '';
          el.style.height = '';
        }
      }
      dragStateRef.current = null;
      dragPointerIdRef.current = null;
      dragPreviewRef.current = { dx: 0, dy: 0 };
      setDragLink(null);
      if (activeInkPointerRef.current || activeInkPointsRef.current) {
        activeInkPointerRef.current = null;
        activeInkPointsRef.current = null;
        lastLiveMidRef.current = null;
        clearLiveCanvas();
      }
    };

    // Track touches by identifier from changedTouches (bubbling to the
    // viewport) so pinch works even when the two fingers land on different
    // elements — e.targetTouches only contains same-target touches.
    const trackedTouches = new Map<number, { x: number; y: number }>();
    const trackChanged = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        trackedTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
      }
    };
    const untrackChanged = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        trackedTouches.delete(e.changedTouches[i].identifier);
      }
    };
    const pinchPoints = () => {
      const pts = [...trackedTouches.values()];
      return pts.length >= 2 ? [pts[0], pts[1]] as const : null;
    };

    const onTouchStart = (e: TouchEvent) => {
      trackChanged(e);
      const pts = pinchPoints();
      if (pts && trackedTouches.size === 2 && !isPinchingRef.current) {
        e.preventDefault();
        cancelActiveGesturesForPinch();
        isPinchingRef.current = true;
        const p0 = pts[0];
        const p1 = pts[1];
        const mid = touchMidpoint(p0, p1);
        const rect = viewport.getBoundingClientRect();
        const curZoom = zoomPanRef.current.zoom;
        pinchStateRef.current = {
          startZoom: curZoom,
          startDist: Math.max(10, touchDistance(p0, p1)),
          stageAnchorX: (mid.x - rect.left + viewport.scrollLeft) / curZoom,
          stageAnchorY: (mid.y - rect.top + viewport.scrollTop) / curZoom,
        };
        pinchPreviewZoomRef.current = curZoom;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      trackChanged(e);
      const pts = pinchPoints();
      if (!isPinchingRef.current || !pinchStateRef.current || !pts) {
        return;
      }
      e.preventDefault();
      const p0 = pts[0];
      const p1 = pts[1];
      const dist = touchDistance(p0, p1);
      const mid = touchMidpoint(p0, p1);
      const pinch = pinchStateRef.current;
      const nextZoom = pinchScale(pinch.startZoom, pinch.startDist, dist, 0.2, 2);

      if (pinchRafRef.current !== null) return;
      pinchRafRef.current = window.requestAnimationFrame(() => {
        pinchRafRef.current = null;
        // Smooth per-device pinch: preview directly on the DOM (transform +
        // wrapper size) with no React re-render per frame; state commits
        // once when the fingers lift.
        const stage = stageRef.current;
        const wrap = stageWrapRef.current;
        if (!stage || !wrap) {
          zoomPanRef.current = { zoom: nextZoom, pan: { x: 0, y: 0 } };
          setZoom(nextZoom);
          return;
        }
        pinchPreviewZoomRef.current = nextZoom;
        stage.style.transform = `scale(${nextZoom})`;
        wrap.style.width = `${CANVAS_SIZE * nextZoom}px`;
        wrap.style.height = `${CANVAS_SIZE * nextZoom}px`;
        const rect = viewport.getBoundingClientRect();
        viewport.scrollLeft = Math.max(0, pinch.stageAnchorX * nextZoom - (mid.x - rect.left));
        viewport.scrollTop = Math.max(0, pinch.stageAnchorY * nextZoom - (mid.y - rect.top));
      });
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      untrackChanged(e);
      if (isPinchingRef.current && trackedTouches.size < 2) {
        isPinchingRef.current = false;
        pinchStateRef.current = null;
        if (pinchRafRef.current !== null) {
          window.cancelAnimationFrame(pinchRafRef.current);
          pinchRafRef.current = null;
        }
        const committed = pinchPreviewZoomRef.current;
        zoomPanRef.current = { zoom: committed, pan: { x: 0, y: 0 } };
        setZoom(committed);
      }
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: false });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    viewport.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
    return () => {
      isPinchingRef.current = false;
      pinchStateRef.current = null;
      if (pinchRafRef.current !== null) {
        window.cancelAnimationFrame(pinchRafRef.current);
        pinchRafRef.current = null;
      }
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEndOrCancel);
      viewport.removeEventListener('touchcancel', onTouchEndOrCancel);
    };
  }, [viewMode, hasCards]);

  // Center and pulse a card when jumped to from project search
  useEffect(() => {
    if (!focusCardRequest) return;
    setViewMode('canvas');
    const targetId = focusCardRequest.cardId;
    let timerId: number | null = null;
    const raf1 = window.requestAnimationFrame(() => {
      const raf2 = window.requestAnimationFrame(() => {
        const viewport = viewportRef.current;
        const box = getCardBox(targetId);
        if (viewport && box) {
          const z = zoomPanRef.current.zoom;
          const targetLeft = (box.x + box.w / 2) * z - viewport.clientWidth / 2;
          const targetTop = (box.y + box.h / 2) * z - viewport.clientHeight / 2;
          smoothScrollContainerTo(viewport, {
            left: Math.max(0, targetLeft),
            top: Math.max(0, targetTop),
          });
        }
        setFocusedCardId(targetId);
        timerId = window.setTimeout(() => setFocusedCardId(null), 1800);
        onFocusCardHandled?.();
      });
      return () => window.cancelAnimationFrame(raf2);
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [focusCardRequest]);

  // Cross-space jumps (PDF/Notes -> card) dispatch this event; the shell's
  // search-focus prop covers in-workspace searches.
  useEffect(() => {
    const onFocusCard = (event: Event) => {
      const cardId = (event as CustomEvent<{ cardId?: string }>).detail?.cardId;
      if (!cardId) return;
      setViewMode('canvas');
      const raf1 = window.requestAnimationFrame(() =>
        window.requestAnimationFrame(() => {
          const viewport = viewportRef.current;
          const box = getCardBox(cardId);
          if (viewport && box) {
            const z = zoomPanRef.current.zoom;
            smoothScrollContainerTo(viewport, {
              left: Math.max(0, (box.x + box.w / 2) * z - viewport.clientWidth / 2),
              top: Math.max(0, (box.y + box.h / 2) * z - viewport.clientHeight / 2),
            });
          }
          setFocusedCardId(cardId);
          window.setTimeout(() => setFocusedCardId(null), 1800);
        })
      );
      return () => window.cancelAnimationFrame(raf1);
    };
    window.addEventListener('agrasandhani:focus-card', onFocusCard);
    return () => window.removeEventListener('agrasandhani:focus-card', onFocusCard);
    // getCardBox is defined below for the current workspace snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!connectSourceId && !isConnectArming && !dragLink) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectSourceId(null);
        setIsConnectArming(false);
        setDragLink(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connectSourceId, isConnectArming, dragLink]);

  if (!activeWorkspace) return null;

  const { excerpts, ideas, connections } = activeWorkspace;
  // Mirror for async callbacks (audio onstop) so they read current cards.
  const latestCardsRef = useRef({ excerpts, ideas });
  latestCardsRef.current = { excerpts, ideas };
  const visibleExcerpts = (showExcerpts ? excerpts : []) as ExcerptCardView[];
  const visibleIdeas = (showIdeas ? ideas : []) as IdeaCardView[];
  const visibleConnections =
    relationFilter === 'all'
      ? connections
      : connections.filter((c) => c.relationshipLabel === relationFilter);
  const totalCards = excerpts.length + ideas.length;
  const isCanvasView = viewMode === 'canvas';
  const visibleSpaceLinks = activeWorkspace.links ?? [];

  const cardEndpointFor = (kind: 'excerpt' | 'idea', id: string): LinkEndpoint | null => {
    if (kind === 'excerpt') {
      const ex = excerpts.find((item) => item.id === id);
      return ex ? excerptEndpoint(ex) : null;
    }
    const idea = ideas.find((item) => item.id === id);
    return idea ? ideaEndpoint(idea) : null;
  };

  const handleMagicCardPick = (kind: 'excerpt' | 'idea', id: string) => {
    const endpoint = cardEndpointFor(kind, id);
    if (!endpoint) return;
    didDragRef.current = true;
    handleEndpointTap(endpoint);
  };

  const startMagicDrag = (
    e: React.PointerEvent,
    endpoint: LinkEndpoint,
    fromX: number,
    fromY: number,
    sourceCardId: string | null
  ) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      viewportRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failure
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const drag = {
      pointerId: e.pointerId,
      sourceEndpoint: pendingLinkSource ?? endpoint,
      sourceCardId,
      fromX,
      fromY,
      toX: fromX,
      toY: fromY,
      targetId: null as string | null,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startedPending: Boolean(pendingLinkSource),
      reducedMotion,
    };
    magicDragRef.current = drag;
    setMagicDrag(drag);
    didDragRef.current = false;
    if (!pendingLinkSource) {
      handleEndpointTap(endpoint);
    }
  };

  const thoughtTrains = activeWorkspace.thoughtTrains ?? [];
  const trainById = new Map(thoughtTrains.map((tr) => [tr.id, tr]));
  const chainIdOfCard = (id: string): string | null =>
    excerpts.find((c) => c.id === id)?.chainId ??
    ideas.find((c) => c.id === id)?.chainId ??
    null;
  const trainColorOf = (chainId: string | null | undefined, fallback: HighlightColor): HighlightColor =>
    (chainId ? trainById.get(chainId)?.color : undefined) ?? fallback;
  const TRAIN_HEX: Record<HighlightColor, string> = {
    yellow: '#eab308',
    blue: '#2563eb',
    green: '#16a34a',
    pink: '#db2777',
  };

  const didCenterScrollRef = useRef<string | null>(null);
  useEffect(() => {
    const pid = activeWorkspace.project.id;
    const vp = viewportRef.current;
    if (!vp || didCenterScrollRef.current === pid) return;
    didCenterScrollRef.current = pid;
    // Centre on the existing cards when there are any (they cluster around
    // the migrated origin); otherwise the stage centre.
    const cards = [...activeWorkspace.excerpts, ...activeWorkspace.ideas];
    let cx = CANVAS_CENTER;
    let cy = CANVAS_CENTER;
    if (cards.length > 0) {
      cx =
        cards.reduce((sum, c) => sum + c.canvasX + (c.canvasWidth ?? 280) / 2, 0) /
        cards.length;
      cy =
        cards.reduce((sum, c) => sum + c.canvasY + (c.canvasHeight ?? 150) / 2, 0) /
        cards.length;
    }
    vp.scrollLeft = Math.max(0, cx - vp.clientWidth / 2);
    vp.scrollTop = Math.max(0, cy - vp.clientHeight / 2);
    // activeWorkspace intentionally read once per project mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWorkspace.project.id]);

  const getCardBox = (id: string): CardBox | null => {
    const el = cardElementsRef.current.get(id);
    const ex = visibleExcerpts.find((item) => item.id === id);
    if (ex) {
      return {
        x: ex.canvasX,
        y: ex.canvasY,
        w: ex.canvasWidth,
        h: el ? el.offsetHeight : ex.canvasHeight ?? 150,
      };
    }
    const idea = visibleIdeas.find((item) => item.id === id);
    return idea
      ? {
          x: idea.canvasX,
          y: idea.canvasY,
          w: idea.canvasWidth,
          h: el ? el.offsetHeight : idea.canvasHeight ?? 125,
        }
      : null;
  };

  const allCardRects: CardRect[] = [...visibleExcerpts, ...visibleIdeas]
    .map((c) => {
      const b = getCardBox(c.id);
      return b ? { ...b, id: c.id } : null;
    })
    .filter((b): b is CardRect => b !== null);
  const trainLinks = findTrainLinks(allCardRects, chainIdOfCard);

  const focusedTrain = (() => {
    if (!chainFocusId) return null;
    const trainId = chainIdOfCard(chainFocusId);
    if (!trainId) return null;
    const train = trainById.get(trainId);
    if (!train) return null;
    const memberRects = sortTrainMembers(
      allCardRects.filter((r) => chainIdOfCard(r.id) === trainId)
    );
    if (memberRects.length < 2) return null;
    const members = memberRects.map((r) => ({
      id: r.id,
      kind: (visibleExcerpts.some((c) => c.id === r.id) ? 'excerpt' : 'idea') as 'excerpt' | 'idea',
      rect: r,
    }));
    return {
      train,
      members,
      index: members.findIndex((m) => m.id === chainFocusId),
      centerX: (Math.min(...memberRects.map((r) => r.x)) + Math.max(...memberRects.map((r) => r.x + r.w))) / 2,
      topY: Math.min(...memberRects.map((r) => r.y)),
    };
  })();

  const goToTrainMember = (memberId: string) => {
    setChainFocusId(memberId);
    setFocusedCardId(memberId);
    const el = cardElementsRef.current.get(memberId);
    smoothScrollElementIntoView(viewportRef.current, el, { block: 'nearest' });
    if (visibleExcerpts.some((c) => c.id === memberId)) {
      jumpToExcerpt(memberId);
    }
  };

  const setCardRef = (id: string) => (el: HTMLDivElement | null) => {
    if (el) {
      cardElementsRef.current.set(id, el);
    } else {
      cardElementsRef.current.delete(id);
    }
  };

  const cardNumbers = new Map<string, number>();
  [...excerpts, ...ideas]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .forEach((item, index) => {
      cardNumbers.set(item.id, index + 1);
    });

  const getCardLabel = (id: string) => {
    const num = cardNumbers.get(id);
    const prefix = num ? `#${num} ` : '';
    const ex = visibleExcerpts.find((item) => item.id === id);
    if (ex) {
      return `${prefix}${ex.documentTitle} (p. ${ex.pageNumber})`;
    }
    const idea = visibleIdeas.find((item) => item.id === id);
    return idea ? `${prefix}${idea.title}` : `${prefix}Card`;
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const liveStrokeBoundsRef = useRef<{
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null>(null);
  const lastLiveViewportPtRef = useRef<{ x: number; y: number; p?: number } | null>(null);
  const inkViewportRectRef = useRef<DOMRect | null>(null);
  const liveInkCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const liveInkDprRef = useRef<number>(1);

  const clearLiveCanvas = () => {
    const canvas = liveInkCanvasRef.current;
    if (!canvas) return;
    const ctx = liveInkCtxRef.current ?? canvas.getContext('2d');
    const b = liveStrokeBoundsRef.current;
    liveStrokeBoundsRef.current = null;
    if (b && ctx) {
      const dpr = liveInkDprRef.current || 1;
      const pad = 24;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(
        Math.max(0, b.minX - pad),
        Math.max(0, b.minY - pad),
        b.maxX - b.minX + pad * 2,
        b.maxY - b.minY + pad * 2
      );
      ctx.restore();
      return;
    }
    if (ctx) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dispatchSpaceFocus('workspace');
    if (isPinchingRef.current) return;
    if (!(e.target as HTMLElement).closest('.ws-card, .thought-chain-bar')) {
      setChainFocusId(null);
    }
    e.stopPropagation();
    const detected = wsTrackerRef.current.markDown(e.nativeEvent);
    if (detected === 'pencil' || detected === 'hand') {
      setDetectedInput(detected);
    } else if (detected === 'mouse') {
      setDetectedInput(null);
    }
    if (
      e.pointerType === 'pen' &&
      !eraserMode &&
      pencilDoubleTapRef.current.onDown({
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        now: performance.now(),
      })
    ) {
      const rect = e.currentTarget.getBoundingClientRect();
      setPencilTapHint({
        x: (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom,
        y: (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom,
        label: cyclePencilTool(),
      });
      e.preventDefault();
      return;
    }
    const shouldAutoShiftToDraw =
      !inkModeRef.current &&
      e.pointerType === 'pen' &&
      !magicPencilActive &&
      !connectSourceId &&
      !isConnectArming &&
      !(e.target as HTMLElement).closest('.ws-card, input, textarea, audio, button, .thought-chain-bar');

    if (shouldAutoShiftToDraw) {
      inkModeRef.current = true;
      setInkMode(true);
      setEraserMode(false);
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPencilTapHint({
          x: (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom,
          y: (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom,
          label: 'Pen',
        });
      }
    }

    if (inkModeRef.current) {
      if ((e.target as HTMLElement).closest('input, textarea, audio, button')) return;
      if (!eraserMode && wsTrackerRef.current.shouldIgnoreTouch(e.nativeEvent, pencilOnly && !(appSettings.fingerDraw ?? false))) {
        if (pencilOnly && !(appSettings.fingerDraw ?? false) && !(e.target as HTMLElement).closest('.ws-card')) {
          dragPointerIdRef.current = e.pointerId;
          dragStateRef.current = {
            type: 'pan',
            startX: e.clientX,
            startY: e.clientY,
            origX: e.currentTarget.scrollLeft,
            origY: e.currentTarget.scrollTop,
          };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic pointer capture failure
          }
        }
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
        clearLiveCanvas();
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom;
      const y = (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom;
      if (eraserMode) {
        if (e.pointerType === 'touch' && isLikelyPalmTouch(e.nativeEvent)) return;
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
        eraseWorkspaceInkAt(x, y, eraseRadius / zoom);
        return;
      }
      e.preventDefault();
      activeInkPointerRef.current = {
        id: e.pointerId,
        type: e.pointerType,
        startedAt: Date.now(),
      };
      dragStateRef.current = null;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      const p0 = getSmoothedPressure(e.pressure, undefined, e.pointerType);
      const vx0 = e.clientX - rect.left;
      const vy0 = e.clientY - rect.top;
      const pt0: Point2D = {
        x,
        y,
        p: p0,
        tiltX: e.pointerType === 'pen' ? e.tiltX : undefined,
        tiltY: e.pointerType === 'pen' ? e.tiltY : undefined,
      };
      activeInkPointsRef.current = [pt0];
      lastLiveViewportPtRef.current = { x: vx0, y: vy0, p: p0 };
      lastLiveMidRef.current = { x: vx0, y: vy0 };
      inkViewportRectRef.current = rect;
      liveStrokeBoundsRef.current = { minX: vx0, minY: vy0, maxX: vx0, maxY: vy0 };
      const liveCanvas = liveInkCanvasRef.current;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      liveInkDprRef.current = dpr;
      if (liveCanvas && rect.width > 0 && rect.height > 0) {
        const targetW = Math.max(1, Math.round(rect.width * dpr));
        const targetH = Math.max(1, Math.round(rect.height * dpr));
        if (liveCanvas.width !== targetW || liveCanvas.height !== targetH) {
          liveCanvas.width = targetW;
          liveCanvas.height = targetH;
        }
      }
      const ctx = liveCanvas?.getContext('2d') ?? null;
      liveInkCtxRef.current = ctx;
      if (ctx) {
        const seg = computeStrokeSegmentStyle(inkStyle, inkWidth, pt0, pt0);
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = inkColor;
        ctx.globalAlpha = seg.alpha;
        ctx.beginPath();
        ctx.arc(vx0, vy0, (seg.lineWidth * zoom) * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      return;
    }
    if ((e.target as HTMLElement).closest('.ws-card')) return;
    if (detected === 'palm') return;
    dragPointerIdRef.current = e.pointerId;
    dragStateRef.current = {
      type: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origX: e.currentTarget.scrollLeft,
      origY: e.currentTarget.scrollTop,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failure
    }
  };

  const handleCardPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    type: 'excerpt' | 'idea',
    id: string,
    origX: number,
    origY: number,
    title: string,
    forceDrag = false
  ) => {
    if (isPinchingRef.current) return;
    const detected = classifyPointerInput(e.nativeEvent);
    if (detected === 'palm') return;
    if (detected === 'pencil' || detected === 'hand') {
      setDetectedInput(detected);
    } else if (detected === 'mouse') {
      setDetectedInput(null);
    }
    setChainFocusId(id);
    // In ink modes the canvas owns the gesture (draw/erase may start on a
    // card body); only the header (forceDrag) still drags the card.
    if (inkMode && !forceDrag) return;
    if (
      !forceDrag &&
      (e.target as HTMLElement).closest(
        '.excerpt-card-actions, .excerpt-comment-edit, .ws-card-resize-handle, .ws-card-delete-btn, .ws-card-corner-actions, .ws-card-audio-list, audio, input, textarea, a, button'
      )
    ) {
      e.stopPropagation();
      return;
    }
    bringCardToFront(id);
    e.stopPropagation();
    if (forceDrag) {
      e.preventDefault();
    }
    didDragRef.current = false;
    clearLongPressTimer();
    dragPointerIdRef.current = e.pointerId;
    dragPreviewRef.current = { dx: 0, dy: 0 };
    try {
      viewportRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture error
    }
    if (e.pointerType !== 'mouse' && !forceDrag) {
      longPressTimerRef.current = window.setTimeout(() => {
        if (!didDragRef.current) {
          dragStateRef.current = null;
          dragPointerIdRef.current = null;
          setLongPressCard({ kind: type, id, title });
        }
      }, 500);
    }
    dragStateRef.current = {
      type,
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
    };
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLSpanElement>,
    type: 'resize-excerpt' | 'resize-idea',
    id: string,
    origWidth: number,
    origHeight?: number
  ) => {
    if (isPinchingRef.current || classifyPointerInput(e.nativeEvent) === 'palm') return;
    e.stopPropagation();
    e.preventDefault();
    didDragRef.current = true;
    const parent = e.currentTarget.parentElement;
    const resolvedHeight = origHeight ?? (parent ? parent.offsetHeight : 140);
    dragPointerIdRef.current = e.pointerId;
    dragPreviewRef.current = { dx: 0, dy: 0, width: origWidth, height: resolvedHeight };
    try {
      viewportRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    dragStateRef.current = {
      type,
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX: 0,
      origY: 0,
      origWidth,
      origHeight: resolvedHeight,
    };
  };

  const handlePortPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    id: string,
    side: 'top' | 'right' | 'bottom' | 'left'
  ) => {
    if (isPinchingRef.current) return;
    if (classifyPointerInput(e.nativeEvent) === 'palm') return;
    const box = getCardBox(id);
    if (!box) return;
    const fromX =
      side === 'left' ? box.x : side === 'right' ? box.x + box.w : box.x + box.w / 2;
    const fromY =
      side === 'top' ? box.y : side === 'bottom' ? box.y + box.h : box.y + box.h / 2;
    if (magicPencilActive) {
      const kind = excerpts.some((ex) => ex.id === id) ? 'excerpt' : 'idea';
      const endpoint = cardEndpointFor(kind, id);
      if (endpoint) {
        startMagicDrag(e, endpoint, fromX, fromY, id);
        return;
      }
    }
    e.stopPropagation();
    e.preventDefault();
    try {
      viewportRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failure
    }
    didDragRef.current = false;
    setDragLink({
      sourceId: id,
      fromSide: side,
      fromX,
      fromY,
      toX: fromX,
      toY: fromY,
      targetId: null,
    });
  };

  const handleConnectPick = (id: string) => {
    setIsConnectArming(false);
    if (!connectSourceId) {
      // Suppress the click that follows this tap so it cannot also jump.
      didDragRef.current = true;
      setConnectSourceId(id);
      return;
    }
    if (connectSourceId === id) {
      setConnectSourceId(null);
      return;
    }
    didDragRef.current = true;
    addConnection(connectSourceId, id, relationLabel);
    setConnectSourceId(null);
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (magicDragRef.current && e.pointerId === magicDragRef.current.pointerId) {
      const drag = magicDragRef.current;
      const rect = e.currentTarget.getBoundingClientRect();
      const stageX = (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom;
      const stageY = (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom;
      if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 6) {
        didDragRef.current = true;
      }
      const hitEl = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-card-id]') as HTMLElement | null;
      const hitId = hitEl?.dataset.cardId ?? null;
      const next = {
        ...drag,
        toX: drag.reducedMotion ? stageX : drag.toX + (stageX - drag.toX) * 0.55,
        toY: drag.reducedMotion ? stageY : drag.toY + (stageY - drag.toY) * 0.55,
        targetId: hitId && hitId !== drag.sourceCardId ? hitId : null,
      };
      magicDragRef.current = next;
      setMagicDrag(next);
      return;
    }

    if (dragLink) {
      const rect = e.currentTarget.getBoundingClientRect();
      const stageX = (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom;
      const stageY = (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom;
      if (Math.hypot(stageX - dragLink.fromX, stageY - dragLink.fromY) > 6) {
        didDragRef.current = true;
      }
      const hitEl = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest('[data-card-id]') as HTMLElement | null;
      const hitId = hitEl?.dataset.cardId ?? null;
      const targetId = hitId && hitId !== dragLink.sourceId ? hitId : null;
      setDragLink((prev) =>
        prev ? { ...prev, toX: stageX, toY: stageY, targetId } : null
      );
      return;
    }

    if (inkMode && e.pointerType === 'pen' && e.buttons === 0 && !activeInkPointerRef.current) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPenHover({
          x: (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom,
          y: (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom,
        });
      }
      return;
    }
    if (penHover) setPenHover(null);

    if (
      inkMode &&
      eraserMode &&
      activeInkPointerRef.current?.id === e.pointerId &&
      activeInkPointerRef.current?.type === e.pointerType
    ) {
      const rect = e.currentTarget.getBoundingClientRect();
      const events =
        typeof e.nativeEvent.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const samples = events.length > 0 ? events : [e.nativeEvent];
      for (const ev of samples) {
        const x = (ev.clientX - rect.left + e.currentTarget.scrollLeft) / zoom;
        const y = (ev.clientY - rect.top + e.currentTarget.scrollTop) / zoom;
        eraseWorkspaceInkAt(x, y, eraseRadius / zoom);
      }
      dragStateRef.current = null;
      return;
    }

    if (inkModeRef.current && activeInkPointsRef.current) {
      if (
        !activeInkPointerRef.current ||
        e.pointerId !== activeInkPointerRef.current.id ||
        e.pointerType !== activeInkPointerRef.current.type
      ) {
        return;
      }
      const pts = activeInkPointsRef.current;
      const rect = inkViewportRectRef.current ?? e.currentTarget.getBoundingClientRect();
      const events =
        typeof e.nativeEvent.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const samples = events.length > 0 ? events : [e.nativeEvent];
      const ctx = liveInkCtxRef.current ?? liveInkCanvasRef.current?.getContext('2d') ?? null;
      const dpr = liveInkDprRef.current || 1;
      if (ctx) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.strokeStyle = inkColor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
      const scrollL = e.currentTarget.scrollLeft;
      const scrollT = e.currentTarget.scrollTop;
      for (const ev of samples) {
        const vx = ev.clientX - rect.left;
        const vy = ev.clientY - rect.top;
        const sx = (vx + scrollL) / zoom;
        const sy = (vy + scrollT) / zoom;
        const prev = pts[pts.length - 1];
        if (prev && Math.hypot(sx - prev.x, sy - prev.y) < 0.45) continue;
        const pressure = getSmoothedPressure(ev.pressure, prev?.p, ev.pointerType);
        const currPt: Point2D = {
          x: sx,
          y: sy,
          p: pressure,
          tiltX: ev.pointerType === 'pen' ? ev.tiltX : undefined,
          tiltY: ev.pointerType === 'pen' ? ev.tiltY : undefined,
        };
        pts.push(currPt);
        const b = liveStrokeBoundsRef.current;
        if (b) {
          if (vx < b.minX) b.minX = vx;
          if (vy < b.minY) b.minY = vy;
          if (vx > b.maxX) b.maxX = vx;
          if (vy > b.maxY) b.maxY = vy;
        }
        const prevV = lastLiveViewportPtRef.current;
        if (ctx && prevV) {
          const midX = (prevV.x + vx) * 0.5;
          const midY = (prevV.y + vy) * 0.5;
          const startMid = lastLiveMidRef.current ?? { x: prevV.x, y: prevV.y };
          const seg = computeStrokeSegmentStyle(inkStyle, inkWidth, prev, currPt);
          ctx.beginPath();
          ctx.lineWidth = seg.lineWidth * zoom;
          ctx.globalAlpha = seg.alpha;
          ctx.moveTo(startMid.x, startMid.y);
          ctx.quadraticCurveTo(prevV.x, prevV.y, midX, midY);
          ctx.stroke();
          lastLiveMidRef.current = { x: midX, y: midY };
        }
        lastLiveViewportPtRef.current = { x: vx, y: vy, p: pressure };
      }
      if (ctx) ctx.restore();
      return;
    }

    const drag = dragStateRef.current;
    if (!drag) return;
    if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) {
      return;
    }
    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
      didDragRef.current = true;
      clearLongPressTimer();
    }
    const dx = (e.clientX - drag.startX) / (drag.type === 'pan' ? 1 : zoom);
    const dy = (e.clientY - drag.startY) / (drag.type === 'pan' ? 1 : zoom);

    if (drag.type === 'pan') {
      e.currentTarget.scrollLeft = drag.origX - dx;
      e.currentTarget.scrollTop = drag.origY - dy;
    } else if ((drag.type === 'excerpt' || drag.type === 'idea') && drag.id) {
      const clampedX = Math.max(8, Math.round(drag.origX + dx));
      const clampedY = Math.max(8, Math.round(drag.origY + dy));
      const previewDx = clampedX - drag.origX;
      const previewDy = clampedY - drag.origY;
      snapTargetRef.current = null;
      if (magnetNearRef.current) {
        cardElementsRef.current
          .get(magnetNearRef.current)
          ?.classList.remove('magnet-near');
        magnetNearRef.current = null;
      }
      setMagnetLine(null);
      dragPreviewRef.current = { dx: previewDx, dy: previewDy };
      const cardEl = cardElementsRef.current.get(drag.id);
      if (cardEl) {
        cardEl.classList.add('is-dragging');
        cardEl.style.transform = `translate3d(${previewDx}px, ${previewDy}px, 0)`;
      }
    } else if ((drag.type === 'resize-excerpt' || drag.type === 'resize-idea') && drag.id) {
      const nextW = Math.min(1000, Math.max(130, Math.round((drag.origWidth ?? 260) + dx)));
      const nextH = Math.min(900, Math.max(90, Math.round((drag.origHeight ?? 140) + dy)));
      dragPreviewRef.current = { dx: 0, dy: 0, width: nextW, height: nextH };
      const cardEl = cardElementsRef.current.get(drag.id);
      if (cardEl) {
        cardEl.classList.add('is-dragging');
        cardEl.style.width = `${nextW}px`;
        cardEl.style.height = `${nextH}px`;
      }
    }
  };

  const findCardAtStagePoint = (x: number, y: number, pad = 16): string | null => {
    const allIds = [
      ...visibleExcerpts.map((item) => item.id),
      ...visibleIdeas.map((item) => item.id),
    ];
    for (const id of allIds) {
      const box = getCardBox(id);
      if (box && x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h) {
        return id;
      }
    }
    const p = pad / Math.max(zoom, 0.25);
    for (const id of allIds) {
      const box = getCardBox(id);
      if (
        box &&
        x >= box.x - p &&
        x <= box.x + box.w + p &&
        y >= box.y - p &&
        y <= box.y + box.h + p
      ) {
        return id;
      }
    }
    return null;
  };

  const commitWorkspaceInk = () => {
    const pts = activeInkPointsRef.current;
    activeInkPointsRef.current = null;
    lastLiveMidRef.current = null;
    lastLiveViewportPtRef.current = null;
    inkViewportRectRef.current = null;
    clearLiveCanvas();
    if (pts && pts.length >= 1) {
      if (pts.length >= 2) {
        const gesture = classifyInkGesture(pts, zoom, zoom);
        if (gesture.kind === 'scribble') {
          const step = Math.max(1, Math.floor(pts.length / 24));
          const r = eraseRadius / zoom;
          for (let i = 0; i < pts.length; i += step) {
            eraseWorkspaceInkAt(pts[i].x, pts[i].y, r);
          }
          setEraserMode(true);
          return;
        }
        const startPt = pts[0];
        const endPt = pts[pts.length - 1];
        if (Math.hypot((endPt.x - startPt.x) * zoom, (endPt.y - startPt.y) * zoom) >= 24) {
          const sourceCardId = findCardAtStagePoint(startPt.x, startPt.y);
          const targetCardId = findCardAtStagePoint(endPt.x, endPt.y);
          if (sourceCardId && targetCardId && sourceCardId !== targetCardId) {
            addConnection(sourceCardId, targetCardId, relationLabel);
            return;
          }
        }
        if (gesture.kind === 'square') {
          const p0 = pts[0];
          const x1 = gesture.x;
          const y1 = gesture.y;
          const x2 = gesture.x + gesture.width;
          const y2 = gesture.y + gesture.height;
          addWorkspaceInkStroke({
            color: inkColor,
            width: inkWidth,
            style: inkStyle,
            points: [
              { ...p0, x: x1, y: y1 },
              { ...p0, x: x2, y: y1 },
              { ...p0, x: x2, y: y2 },
              { ...p0, x: x1, y: y2 },
              { ...p0, x: x1, y: y1 },
            ],
          });
          return;
        }
      }
      const snappedShape = recognizeAndSnapInkShape(pts, zoom, zoom);
      const committed = snappedShape
        ? snappedShape.points
        : pts.length === 1
          ? [pts[0], { ...pts[0], x: pts[0].x + 0.5, y: pts[0].y + 0.5 }]
          : pts;
      addWorkspaceInkStroke({
        color: inkColor,
        width: inkWidth,
        style: inkStyle,
        points: committed,
      });
    }
  };

  const finalizeActiveDrag = () => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    dragPointerIdRef.current = null;
    if (!drag || !drag.id) return;

    const cardEl = cardElementsRef.current.get(drag.id);
    if (cardEl) {
      cardEl.classList.remove('is-dragging');
      cardEl.style.transform = '';
    }

    const preview = dragPreviewRef.current;
    const snap = snapTargetRef.current;
    snapTargetRef.current = null;
    setMagnetLine(null);
    if (magnetNearRef.current) {
      cardElementsRef.current.get(magnetNearRef.current)?.classList.remove('magnet-near');
      magnetNearRef.current = null;
    }
    if (snap) {
      cardElementsRef.current.get(snap.targetId)?.classList.remove('magnet-target');
    }
    if (drag.type === 'excerpt' && (preview.dx !== 0 || preview.dy !== 0)) {
      updateExcerpt(drag.id, {
        canvasX: Math.max(8, Math.round(drag.origX + preview.dx)),
        canvasY: Math.max(8, Math.round(drag.origY + preview.dy)),
      });
    } else if (drag.type === 'idea' && (preview.dx !== 0 || preview.dy !== 0)) {
      updateIdeaCard(drag.id, {
        canvasX: Math.max(8, Math.round(drag.origX + preview.dx)),
        canvasY: Math.max(8, Math.round(drag.origY + preview.dy)),
      });
    } else if (
      drag.type === 'resize-excerpt' &&
      preview.width &&
      preview.height &&
      (preview.width !== drag.origWidth || preview.height !== drag.origHeight)
    ) {
      updateExcerpt(drag.id, {
        canvasWidth: preview.width,
        canvasHeight: preview.height,
      });
    } else if (
      drag.type === 'resize-idea' &&
      preview.width &&
      preview.height &&
      (preview.width !== drag.origWidth || preview.height !== drag.origHeight)
    ) {
      updateIdeaCard(drag.id, {
        canvasWidth: preview.width,
        canvasHeight: preview.height,
      });
    }

    if ((drag.type === 'excerpt' || drag.type === 'idea') && (preview.dx !== 0 || preview.dy !== 0)) {
      const chainId = chainIdOfCard(drag.id);
      if (chainId) {
        const base = getCardBox(drag.id);
        const rects: CardRect[] = [...visibleExcerpts, ...visibleIdeas]
          .map((c): CardRect | null => {
            const b = getCardBox(c.id);
            if (!b) return null;
            return c.id === drag.id
              ? { ...b, id: c.id, x: Math.max(8, drag.origX + preview.dx), y: Math.max(8, drag.origY + preview.dy) }
              : { ...b, id: c.id };
          })
          .filter((b): b is CardRect => Boolean(b));
        const mine = rects.find((r) => r.id === drag.id) ?? (base ? { ...base, id: drag.id } : undefined);
        if (mine && !hasTrainNeighbour(mine, chainId, rects, chainIdOfCard)) {
          detachFromThoughtTrain(drag.id);
        }
      }
    }
  };

  // A cancelled gesture (scroll takeover, palm, pinch) must revert, never
  // commit the partial drag/resize preview.
  const revertActiveDrag = () => {
    if (snapTargetRef.current) {
      cardElementsRef.current.get(snapTargetRef.current.targetId)?.classList.remove('magnet-target');
      snapTargetRef.current = null;
    }
    if (magnetNearRef.current) {
      cardElementsRef.current.get(magnetNearRef.current)?.classList.remove('magnet-near');
      magnetNearRef.current = null;
    }
    setMagnetLine(null);
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    dragPointerIdRef.current = null;
    if (drag?.id) {
      const cardEl = cardElementsRef.current.get(drag.id);
      if (cardEl) {
        cardEl.classList.remove('is-dragging');
        cardEl.style.transform = '';
        cardEl.style.width = '';
        cardEl.style.height = '';
      }
    }
    dragPreviewRef.current = { dx: 0, dy: 0 };
  };

  const handleViewportPointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    if (e) wsTrackerRef.current.markUpOrCancel(e.nativeEvent);
    if (e && e.pointerType === 'pen' && !eraserMode) {
      pencilDoubleTapRef.current.onUp({
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        now: performance.now(),
      });
    }
    if (magicDragRef.current && (!e || e.pointerId === magicDragRef.current.pointerId)) {
      const drag = magicDragRef.current;
      magicDragRef.current = null;
      setMagicDrag(null);
      const hitEl = e
        ? (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-card-id]') as HTMLElement | null)
        : null;
      const targetId = drag.targetId ?? hitEl?.dataset.cardId ?? null;
      const moved =
        e != null &&
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 12;
      if (targetId) {
        const kind = excerpts.some((ex) => ex.id === targetId) ? 'excerpt' : 'idea';
        const targetEndpoint = cardEndpointFor(kind, targetId);
        if (targetEndpoint) {
          if (drag.startedPending) {
            handleEndpointTap(targetEndpoint);
          } else {
            addSpaceLink(drag.sourceEndpoint, targetEndpoint);
            cancelPendingLink();
          }
        } else if (!drag.startedPending && moved) {
          cancelPendingLink();
        }
      } else if (!drag.startedPending && moved) {
        cancelPendingLink();
      }
      return;
    }

    if (dragLink) {
      if (dragLink.targetId && dragLink.targetId !== dragLink.sourceId) {
        addConnection(dragLink.sourceId, dragLink.targetId, relationLabel);
        setConnectSourceId(null);
        setIsConnectArming(false);
      } else if (!didDragRef.current) {
        handleConnectPick(dragLink.sourceId);
      }
      setDragLink(null);
      return;
    }

    if (inkModeRef.current && activeInkPointerRef.current) {
      if (
        e &&
        (e.pointerId !== activeInkPointerRef.current.id ||
          e.pointerType !== activeInkPointerRef.current.type)
      ) {
        return;
      }
      activeInkPointerRef.current = null;
      if (!eraserMode) {
        commitWorkspaceInk();
      }
      finalizeActiveDrag();
      return;
    }

    if (e && dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) {
      return;
    }
    finalizeActiveDrag();
  };

  const handleViewportPointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    wsTrackerRef.current.markUpOrCancel(e.nativeEvent);
    if (e.pointerType === 'pen' && !eraserMode) {
      pencilDoubleTapRef.current.onUp({
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        now: performance.now(),
      });
    }
    if (magicDragRef.current && e.pointerId === magicDragRef.current.pointerId) {
      magicDragRef.current = null;
      setMagicDrag(null);
      return;
    }
    if (dragLink) {
      setDragLink(null);
      return;
    }
    if (activeInkPointerRef.current) {
      if (
        e.pointerId !== activeInkPointerRef.current.id ||
        e.pointerType !== activeInkPointerRef.current.type
      ) {
        return;
      }
      activeInkPointerRef.current = null;
      if (!eraserMode && activeInkPointsRef.current && activeInkPointsRef.current.length >= 2) {
        commitWorkspaceInk();
      } else {
        activeInkPointsRef.current = null;
        lastLiveMidRef.current = null;
        clearLiveCanvas();
      }
      revertActiveDrag();
      return;
    }
    if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) {
      return;
    }
    revertActiveDrag();
  };

  const handleToggleAudioRecord = async (
    kind: 'excerpt' | 'idea',
    id: string,
    existingNotes: AudioNote[] = []
  ) => {
    if (recordingTarget) {
      mediaRecorderRef.current?.stop();
      return;
    }
    if (audioStartingRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      window.alert('Audio recording is not supported in this browser.');
      return;
    }
    audioStartingRef.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recordStartRef.current = Date.now();
      setRecordingTarget({ kind, id });

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        setRecordingTarget(null);
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size === 0) return;
        const durationSec = Math.max(
          1,
          Math.round((Date.now() - recordStartRef.current) / 1000)
        );
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) return;
          const latest = latestCardsRef.current;
          const currentCard =
            kind === 'excerpt'
              ? latest.excerpts.find((item) => item.id === id)
              : latest.ideas.find((item) => item.id === id);
          const currentNotes = currentCard?.audioNotes ?? existingNotes;
          const nextAudioNotes: AudioNote[] = [
            ...currentNotes,
            {
              id: `aud_${Date.now()}`,
              dataUrl,
              durationSec,
              createdAt: new Date().toISOString(),
            },
          ];
          if (kind === 'excerpt') {
            updateExcerpt(id, { audioNotes: nextAudioNotes });
          } else {
            updateIdeaCard(id, { audioNotes: nextAudioNotes });
          }
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      audioStartingRef.current = false;
    } catch {
      audioStartingRef.current = false;
      window.alert('Microphone permission denied or unavailable.');
      setRecordingTarget(null);
    }
  };

  const handleCreateIdea = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ideaTitle.trim() && !ideaText.trim()) return;
    addIdeaCard(ideaTitle, ideaText, 'yellow');
    setIdeaTitle('');
    setIdeaText('');
    setShowQuickIdeaForm(false);
  };

  const handleArrange = () => {
    arrangeWorkspaceSequentially();
    const vp = viewportRef.current;
    if (vp) {
      vp.scrollLeft = Math.max(0, CANVAS_CENTER - vp.clientWidth / 2);
      vp.scrollTop = Math.max(0, CANVAS_CENTER - vp.clientHeight / 2);
    }
  };

  const handleDropData = (
    e: React.DragEvent<HTMLDivElement>,
    canvasX: number,
    canvasY: number
  ) => {
    setIsDropActive(false);
    if (e.dataTransfer.types.includes(ACT_SECTION_MIME)) {
      e.preventDefault();
      const payload = parseActSectionDrag(e.dataTransfer.getData(ACT_SECTION_MIME));
      if (payload) {
        addIdeaCard(payload.title, payload.text, 'blue');
      }
      return;
    }
    if (e.dataTransfer.types.includes('text/agrasandhani-link')) {
      e.preventDefault();
      try {
        const endpoint = JSON.parse(
          e.dataTransfer.getData('text/agrasandhani-link')
        ) as LinkEndpoint;
        const created = addIdeaCard(
          endpoint.label || 'Linked item',
          endpoint.snapshotText || endpoint.label || endpoint.id,
          'yellow'
        );
        if (created) {
          addSpaceLink(endpoint, ideaEndpoint(created));
        }
      } catch {
        // Ignore malformed link payload
      }
      return;
    }
    if (e.dataTransfer.types.includes('text/agrasandhani-selection')) {
      e.preventDefault();
      try {
        const raw = e.dataTransfer.getData('text/agrasandhani-selection');
        const payload = JSON.parse(raw) as DropSelectionPayload;
        saveExcerpt({
          documentId: payload.documentId,
          pageNumber: payload.pageNumber,
          text: payload.text,
          surroundingContext: payload.surroundingContext,
          rects: payload.rects,
          color: payload.color ?? 'yellow',
          comment: payload.comment,
          canvasX,
          canvasY,
        });
      } catch {
        // Ignore malformed drag payload
      }
      return;
    }

    if (e.dataTransfer.types.includes('text/agrasandhani-area')) {
      e.preventDefault();
      let area: unknown = null;
      try {
        const rawArea = e.dataTransfer.getData('text/agrasandhani-area');
        if (rawArea && rawArea.startsWith('{')) {
          area = JSON.parse(rawArea);
        }
      } catch {
        // Ignore malformed area payload
      }
      window.dispatchEvent(
        new CustomEvent('agrasandhani:drop-area', {
          detail: { canvasX, canvasY, area },
        })
      );
      return;
    }

    const plainText = e.dataTransfer.getData('text/plain')?.trim();
    if (plainText) {
      e.preventDefault();
      const targetDocId = activeDocumentId ?? activeWorkspace.documents[0]?.id ?? '';
      if (targetDocId) {
        saveExcerpt({
          documentId: targetDocId,
          pageNumber: 1,
          text: plainText,
          color: 'blue',
          canvasX,
          canvasY,
        });
      } else {
        addIdeaCard('Note', plainText, 'yellow');
      }
    }
  };

  const handleDragOverSupported = (e: React.DragEvent<HTMLDivElement>) => {
    if (
      e.dataTransfer.types.includes('text/agrasandhani-link') ||
      e.dataTransfer.types.includes('text/agrasandhani-selection') ||
      e.dataTransfer.types.includes('text/agrasandhani-area') ||
      e.dataTransfer.types.includes('text/plain')
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDropActive) setIsDropActive(true);
    }
  };

  const wsRailVisibleOrder = orderedToolIds(WS_RAIL_ORDER, appSettings.toolOrder).filter(
    (id) =>
      (id !== 'wsArrange' || (isCanvasView && totalCards > 0)) &&
      (id !== 'wsConnect' || totalCards >= 2) &&
      toolVisible(id)
  );
  const applyWsRailOrder = (nextWsOrder: string[]) => {
    const others = (appSettings.toolOrder ?? []).filter(
      (id) => !(WS_RAIL_ORDER as readonly string[]).includes(id)
    );
    updateSettings({ toolOrder: [...others, ...nextWsOrder] });
  };
  const wsRailTools: Record<string, React.ReactNode> = {
    wsAddNote: (
      <button
        type="button"
        className={`icon-btn ${showQuickIdeaForm ? 'active' : ''}`}
        onClick={() => setShowQuickIdeaForm((prev) => !prev)}
        title="Add Note"
        aria-label="Add Note"
      >
        <Plus size={15} />
      </button>
    ),
    wsArrange: (
      <button
        type="button"
        className="icon-btn"
        onClick={handleArrange}
        title="Arrange cards in a tidy grid (does not change the view)"
        aria-label="Arrange cards"
      >
        <Grip size={15} />
      </button>
    ),
    wsViewToggle: (
      <button
        type="button"
        className="icon-btn"
        onClick={() => setViewMode(isCanvasView ? 'list' : 'canvas')}
        aria-pressed={!isCanvasView}
        title={isCanvasView ? 'Switch to list view' : 'Switch to grid (canvas) view'}
        aria-label={isCanvasView ? 'List view' : 'Canvas view'}
      >
        {isCanvasView ? <List size={15} /> : <LayoutGrid size={15} />}
      </button>
    ),
    wsConnect: (
      <button
        type="button"
        className={`icon-btn ${
          (connectSourceId || isConnectArming) && !magicPencilActive ? 'active' : ''
        }`}
        onClick={() => {
          if (magicPencilActive) {
            cancelPendingLink();
            setMagicPencilActive(false);
            setInkMode(false);
            setEraserMode(false);
            setIsConnectArming(true);
            return;
          }
          if (connectSourceId || isConnectArming) {
            setConnectSourceId(null);
            setIsConnectArming(false);
          } else {
            setInkMode(false);
            setEraserMode(false);
            setIsConnectArming(true);
          }
        }}
        title="Connect two cards with a line"
        aria-label="Connect two cards with a line"
      >
        <Link2 size={15} />
      </button>
    ),
    wsMagic: (
      <button
        type="button"
        className={`icon-btn ${magicPencilActive ? 'active' : ''}`}
        onClick={() => {
          if (magicPencilActive) {
            cancelPendingLink();
            setMagicPencilActive(false);
          } else {
            setInkMode(false);
            setEraserMode(false);
            setConnectSourceId(null);
            setIsConnectArming(false);
            setDragLink(null);
            setMagicPencilActive(true);
          }
        }}
        title="Magic Pencil — make connections (its only job)"
        aria-label="Magic Pencil connections"
        aria-pressed={magicPencilActive}
      >
        <Spline size={15} />
      </button>
    ),
    wsPen: (
      <button
        type="button"
        className={`icon-btn ${
          inkMode && !eraserMode && !magicPencilActive && !(connectSourceId || isConnectArming)
            ? 'active'
            : ''
        }`}
        onClick={() => {
          if (magicPencilActive) {
            cancelPendingLink();
            setMagicPencilActive(false);
            setConnectSourceId(null);
            setIsConnectArming(false);
            setInkMode(true);
            setEraserMode(false);
            return;
          }
          setConnectSourceId(null);
          setIsConnectArming(false);
          if (!(inkMode && eraserMode)) {
            setInkMode((prev) => !prev);
          }
          setEraserMode(false);
        }}
        title="Draw freehand notes on workspace"
      >
        <PenTool size={15} />
      </button>
    ),
    wsEraser: (
      <button
        type="button"
        className={`icon-btn ${
          inkMode && eraserMode && !magicPencilActive && !(connectSourceId || isConnectArming)
            ? 'active'
            : ''
        }`}
        onClick={() => {
          if (magicPencilActive) {
            cancelPendingLink();
            setMagicPencilActive(false);
            setConnectSourceId(null);
            setIsConnectArming(false);
            setInkMode(true);
            setEraserMode(true);
            pencilDoubleTapRef.current.reset();
            return;
          }
          setConnectSourceId(null);
          setIsConnectArming(false);
          if (inkMode && eraserMode) {
            setEraserMode(false);
            setInkMode(false);
          } else {
            setInkMode(true);
            setEraserMode(true);
            pencilDoubleTapRef.current.reset();
          }
        }}
        title="Eraser (click or drag over strokes)"
        aria-label="Workspace ink eraser"
      >
        <Eraser size={15} />
      </button>
    ),
  };

  const floatingRail = (
    <div
      ref={wsRailRef}
      className="floating-right-rail"
      style={wsBarDrag.barStyle}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="Workspace zoom and ink controls"
    >
      <RailBarGrip
        label="Drag to move workspace toolbar"
        onPointerDown={wsBarDrag.onHandlePointerDown}
        onPointerMove={wsBarDrag.onHandlePointerMove}
        onPointerUp={wsBarDrag.onHandlePointerUp}
      />
      {wsRailEditing && (
        <button
          type="button"
          className="icon-btn rail-edit-done"
          onClick={() => setWsRailEditing(false)}
          aria-label="Done reordering tools"
          title="Done — tap a tool and drag to move it, then Done"
        >
          <Check size={15} />
        </button>
      )}
      {wsRailVisibleOrder.map((id) => (
        <RailTool
          key={id}
          toolId={id}
          editing={wsRailEditing}
          onEnterEdit={() => setWsRailEditing(true)}
          onDragReorder={(clientY, midpoints) => {
            const rail = wsRailRef.current;
            if (!rail) return;
            const next = computeReorderFromMidpoints(midpoints, id, clientY, wsRailVisibleOrder);
            if (next) applyWsRailOrder(next);
          }}
        >
          {wsRailTools[id]}
        </RailTool>
      ))}
      {detectedInput && (
        <span
          className="input-mode-badge"
          style={{ fontSize: 9, padding: '2px 5px' }}
          aria-live="polite"
        >
          {detectedInput === 'pencil' ? 'Pencil' : 'Hand'}
        </span>
      )}
    </div>
  );

  return (
    <section className="ws-shell" style={{ position: 'relative' }} aria-label="Research Workspace">
      {(connectSourceId || isConnectArming) && (
        <PaneToolOptionsPortal>
          <div className="pane-tool-options" role="status">
            <span className="pane-tool-options-label">Connect</span>
            {DEFAULT_RELATIONS.map((rel) => {
              const style = getRelationStyle(rel);
              return (
                <button
                  key={rel}
                  type="button"
                  className={`pane-relation-chip ${relationLabel === rel ? 'active' : ''}`}
                  onClick={() => setRelationLabel(rel)}
                  aria-pressed={relationLabel === rel}
                  aria-label={`Connection label ${rel}`}
                >
                  <span
                    className="relation-dot"
                    style={{ background: style.stroke }}
                  />
                  <span>{rel}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="pane-relation-chip"
              onClick={() => {
                const custom = window.prompt('Enter custom label:');
                if (custom && custom.trim()) {
                  setRelationLabel(custom.trim());
                }
              }}
            >
              <Plus size={13} />
              <span>Add label…</span>
            </button>
            <span className="pane-tool-options-hint">
              {connectSourceId ? (
                <>
                  Click a second card to connect with{' '}
                  <strong>“{relationLabel}”</strong> (or Esc)
                </>
              ) : (
                <>
                  Click the first card to connect with{' '}
                  <strong>“{relationLabel}”</strong>
                </>
              )}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => {
                setConnectSourceId(null);
                setIsConnectArming(false);
              }}
              aria-label="Cancel connect"
            >
              Cancel
            </button>
          </div>
        </PaneToolOptionsPortal>
      )}

      {showQuickIdeaForm && (
        <form className="idea-quick-form" onSubmit={handleCreateIdea}>
          <input
            type="text"
            value={ideaTitle}
            onChange={(e) => setIdeaTitle(e.target.value)}
            placeholder="Idea title…"
            autoFocus
          />
          <textarea
            rows={2}
            value={ideaText}
            onChange={(e) => setIdeaText(e.target.value)}
            placeholder="Write your hypothesis, synthesis, or question…"
          />
          <div className="idea-quick-actions">
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              onClick={() => setShowQuickIdeaForm(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary btn-xs">
              Add Idea Card
            </button>
          </div>
        </form>
      )}

      {viewMode === 'list' && totalCards > 0 ? (
        <div className="ws-list-view">
          {visibleExcerpts.map((ex) => (
            <article key={ex.id} className={`excerpt-card color-stripe-${trainColorOf(ex.chainId, ex.color)}`}>
              <button
                type="button"
                className="excerpt-jump-area"
                onClick={() => jumpToExcerpt(ex.id)}
              >
                <div className="excerpt-source-row">
                  <span className="excerpt-source-title">
                    <span className="ws-card-num-badge">#{cardNumbers.get(ex.id)}</span>
                    {ex.documentTitle}
                  </span>
                  <span className="excerpt-page-badge">
                    p. {ex.pageNumber} <ArrowUpRight size={12} />
                  </span>
                </div>
                {ex.imageDataUrl ? (
                  <img
                    src={ex.imageDataUrl}
                    alt={`Captured area from ${ex.documentTitle} page ${ex.pageNumber}`}
                    style={{
                      width: '100%',
                      height: 'auto',
                      display: 'block',
                      borderRadius: 4,
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      marginBottom: 4,
                    }}
                  />
                ) : (
                  <blockquote className="excerpt-quote">“{ex.text}”</blockquote>
                )}
              </button>
              {ex.comment && (
                <p className="excerpt-comment-text">
                  <MessageSquare size={12} />
                  <span>{ex.comment}</span>
                </p>
              )}
              <div className="excerpt-card-actions">
                {(() => {
                  const ep = excerptEndpoint(ex);
                  const touching = linksTouchingEndpoint(visibleSpaceLinks, ep);
                  if (!magicPencilActive && !pendingLinkSource && !touching.length) return null;
                  return (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs space-link-list-btn"
                      style={{ color: touching[0]?.color ?? linkColor }}
                      onClick={() => handleMagicCardPick('excerpt', ex.id)}
                      aria-label={`Space link endpoint ${ep.label ?? ex.id}`}
                    >
                      <Star size={13} aria-hidden="true" />
                      <span>{touching.length ? `${touching.length} linked` : 'Link ★'}</span>
                    </button>
                  );
                })()}
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => handleConnectPick(ex.id)}
                >
                  <Link2 size={13} />
                  <span>{connectSourceId === ex.id ? 'Selected' : 'Connect'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs text-danger"
                  onClick={() => deleteExcerpt(ex.id)}
                  aria-label="Delete excerpt"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}

          {visibleIdeas.map((idea) => (
            <article key={idea.id} className={`excerpt-card color-stripe-${trainColorOf(idea.chainId, idea.color)}`}>
              <div className="excerpt-source-row">
                <span className="excerpt-source-title">
                  <span className="ws-card-num-badge">#{cardNumbers.get(idea.id)}</span>
                  <Lightbulb size={13} /> {idea.title}
                </span>
                <span className="badge badge-blue">Idea</span>
              </div>
              <p className="excerpt-quote">
                {/^https?:\/\/\S+$/i.test(idea.text.trim()) ? (
                  <a
                    href={idea.text.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ color: 'var(--accent)', wordBreak: 'break-all' }}
                  >
                    {idea.text.trim()}
                  </a>
                ) : (
                  <ActRefCardContent text={idea.text} />
                )}
              </p>
              <div className="excerpt-card-actions">
                {(() => {
                  const ep = ideaEndpoint(idea);
                  const touching = linksTouchingEndpoint(visibleSpaceLinks, ep);
                  if (!magicPencilActive && !pendingLinkSource && !touching.length) return null;
                  return (
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs space-link-list-btn"
                      style={{ color: touching[0]?.color ?? linkColor }}
                      onClick={() => handleMagicCardPick('idea', idea.id)}
                      aria-label={`Space link endpoint ${ep.label ?? idea.id}`}
                    >
                      <Star size={13} aria-hidden="true" />
                      <span>{touching.length ? `${touching.length} linked` : 'Link ★'}</span>
                    </button>
                  );
                })()}
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => handleConnectPick(idea.id)}
                >
                  <Link2 size={13} />
                  <span>{connectSourceId === idea.id ? 'Selected' : 'Connect'}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs text-danger"
                  onClick={() => deleteIdeaCard(idea.id)}
                  aria-label="Delete idea"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}

          {visibleSpaceLinks.length > 0 && (
            <div className="ws-connections-list">
              <h3>Space connections ({visibleSpaceLinks.length})</h3>
              {visibleSpaceLinks.map((link) => (
                <div key={link.id} className="ws-connection-row">
                  <span className="inline-flex items-center gap-1">
                    <Star size={13} style={{ color: link.color, fill: link.color }} aria-hidden="true" />
                    <button type="button" className="doc-link-btn" onClick={() => openEndpoint(link.source)}>
                      {link.source.label || link.source.id}
                    </button>{' '}
                    <em>{link.relation}</em>{' '}
                    <button type="button" className="doc-link-btn" onClick={() => openEndpoint(link.target)}>
                      {link.target.label || link.target.id}
                    </button>
                    {link.status === 'broken' && <span className="badge badge-broken">Broken</span>}
                  </span>
                </div>
              ))}
            </div>
          )}

          {visibleConnections.length > 0 && (
            <div className="ws-connections-list">
              <h3>Connections ({visibleConnections.length})</h3>
              {visibleConnections.map((conn) => (
                <div key={conn.id} className="ws-connection-row">
                  <span>
                    <strong>{getCardLabel(conn.sourceItemId)}</strong>{' '}
                    <em>{conn.relationshipLabel}</em>{' '}
                    <strong>{getCardLabel(conn.targetItemId)}</strong>
                  </span>
                  <button
                    type="button"
                    className="icon-btn text-danger"
                    onClick={() => deleteConnection(conn.id)}
                    aria-label="Remove connection"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="ws-canvas-wrap" style={{ position: 'relative' }}>
          <canvas
            ref={liveInkCanvasRef}
            className="ws-live-ink-canvas"
            aria-hidden="true"
          />
          {totalCards === 0 && (
            <div className="ws-blank-hint">
              <Bookmark size={26} className="empty-icon" />
              <strong>Blank canvas</strong>
              <p className="muted-text">
                Select text in the PDF and choose <strong>Send to Workspace</strong>, drag a
                captured area here, or add a note to get started.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={() => setShowQuickIdeaForm(true)}
              >
                Add Note
              </button>
            </div>
          )}
          <div
            ref={viewportRef}
            className={`ws-canvas-viewport ${isDropActive ? 'ws-drop-active' : ''} ${
              inkMode ? (eraserMode ? 'ws-eraser-mode' : 'ws-ink-mode') : ''
            }`}
            style={{
              touchAction: inkMode
                ? pencilOnly
                  ? 'pan-x pan-y'
                  : 'none'
                : undefined,
            }}
            onPointerDownCapture={() => dispatchSpaceFocus('workspace')}
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerCancel={handleViewportPointerCancel}
            onPointerLeave={() => setPenHover(null)}
            onDragOver={handleDragOverSupported}
            onDragLeave={() => setIsDropActive(false)}
            onDrop={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const canvasX = Math.max(
                12,
                Math.round(
                  (e.clientX - rect.left + e.currentTarget.scrollLeft) / zoom - 140
                )
              );
              const canvasY = Math.max(
                12,
                Math.round(
                  (e.clientY - rect.top + e.currentTarget.scrollTop) / zoom - 40
                )
              );
              handleDropData(e, canvasX, canvasY);
            }}
          >
            <div
              ref={stageWrapRef}
              style={{ width: CANVAS_SIZE * zoom, height: CANVAS_SIZE * zoom, position: 'relative' }}
            >
              <div
                ref={stageRef}
                className="ws-canvas-stage"
                style={{ transform: `scale(${zoom})` }}
              >
                {focusedTrain && (
                  <div
                    className="thought-chain-bar"
                    style={{
                      left: focusedTrain.centerX,
                      top: Math.max(8, focusedTrain.topY - 56),
                      zIndex: 5000,
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      className="icon-btn thought-chain-nav"
                      aria-label="Previous thought in train"
                      onClick={() => {
                        const prev = focusedTrain.members[(focusedTrain.index - 1 + focusedTrain.members.length) % focusedTrain.members.length];
                        if (prev) goToTrainMember(prev.id);
                      }}
                    >
                      <ChevronLeft size={15} />
                    </button>
                    {(Object.keys(TRAIN_HEX) as HighlightColor[]).map((c) => (
                      <button
                        key={c}
                        type="button"
                        className={`color-dot dot-${c} thought-chain-dot ${focusedTrain.train.color === c ? 'selected' : ''}`}
                        style={{ width: 20, height: 20 }}
                        aria-label={`Thought train color ${c}`}
                        aria-pressed={focusedTrain.train.color === c}
                        onClick={() => setThoughtTrainColor(focusedTrain.train.id, c)}
                      />
                    ))}
                    <button
                      type="button"
                      className="icon-btn thought-chain-nav"
                      aria-label="Next thought in train"
                      onClick={() => {
                        const next = focusedTrain.members[(focusedTrain.index + 1) % focusedTrain.members.length];
                        if (next) goToTrainMember(next.id);
                      }}
                    >
                      <ChevronRight size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn thought-chain-nav text-danger"
                      aria-label="Unlink thought from train"
                      title="Unlink this thought from the train"
                      onClick={() => {
                        if (chainFocusId) detachFromThoughtTrain(chainFocusId);
                        setChainFocusId(null);
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                <svg className="ws-connections-svg" width={CANVAS_SIZE} height={CANVAS_SIZE}>
                  <defs>
                    <marker
                      id="ss-arrow-green"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#171717" />
                    </marker>
                    <marker
                      id="ss-arrow-red"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#525252" />
                    </marker>
                    <marker
                      id="ss-arrow-blue"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#737373" />
                    </marker>
                  </defs>

                  {trainLinks.map((link) => {
                    const trainId = chainIdOfCard(link.aId);
                    const color = trainId ? TRAIN_HEX[trainById.get(trainId)?.color ?? 'blue'] : '#2563eb';
                    const horizontal = link.orientation === 'horizontal';
                    const c1x = horizontal ? link.x : link.x + link.w / 2;
                    const c1y = horizontal ? link.y + link.h / 2 : link.y;
                    const c2x = horizontal ? link.x + link.w : c1x;
                    const c2y = horizontal ? c1y : link.y + link.h;
                    return (
                      <g key={`train-${link.aId}-${link.bId}`}>
                        <rect
                          className={`train-link-bar ${link.orientation}`}
                          x={link.x}
                          y={link.y}
                          width={link.w}
                          height={link.h}
                          rx={horizontal ? link.h / 2 : link.w / 2}
                          fill={color}
                          opacity="0.92"
                        />
                        <circle cx={c1x} cy={c1y} r="6" fill={color} stroke="#fff" strokeWidth="2" />
                        <circle cx={c2x} cy={c2y} r="6" fill={color} stroke="#fff" strokeWidth="2" />
                      </g>
                    );
                  })}
                  {magnetLine && (
                    <line
                      className="magnet-preview-line"
                      x1={magnetLine.x1}
                      y1={magnetLine.y1}
                      x2={magnetLine.x2}
                      y2={magnetLine.y2}
                      stroke="#2563eb"
                      strokeWidth="4"
                      strokeDasharray="9 7"
                      strokeLinecap="round"
                      opacity="0.85"
                    />
                  )}
                  {visibleConnections.map((conn) => {
                    const sourceBox = getCardBox(conn.sourceItemId);
                    const targetBox = getCardBox(conn.targetItemId);
                    if (!sourceBox || !targetBox) return null;
                    const curve = buildCurvedConnection(sourceBox, targetBox);
                    const pillW = Math.max(84, conn.relationshipLabel.length * 7 + 26);
                    const style = getRelationStyle(conn.relationshipLabel);

                    return (
                      <g key={conn.id}>
                        <path
                          d={curve.path}
                          fill="none"
                          stroke={style.stroke}
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          markerEnd={`url(#ss-arrow-${style.key})`}
                        />
                        <circle
                          cx={curve.start.x}
                          cy={curve.start.y}
                          r="3.5"
                          fill={style.stroke}
                        />
                        <g
                          className="ws-conn-label-group"
                          onClick={() => deleteConnection(conn.id)}
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          <rect
                            x={curve.midpoint.x - pillW / 2}
                            y={curve.midpoint.y - 12}
                            width={pillW}
                            height="24"
                            rx="12"
                            fill={style.fill}
                            stroke={style.border}
                          />
                          <text
                            x={curve.midpoint.x}
                            y={curve.midpoint.y + 4}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight="600"
                            fill={style.text}
                          >
                            {conn.relationshipLabel} ×
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {visibleSpaceLinks
                    .filter(
                      (link) =>
                        (link.source.kind === 'excerpt-card' || link.source.kind === 'idea-card') &&
                        (link.target.kind === 'excerpt-card' || link.target.kind === 'idea-card')
                    )
                    .map((link) => {
                      const sourceBox = getCardBox(link.source.id);
                      const targetBox = getCardBox(link.target.id);
                      if (!sourceBox || !targetBox) return null;
                      const srcAnchor = anchorPreview[link.id]?.source ?? link.sourceAnchor;
                      const tgtAnchor = anchorPreview[link.id]?.target ?? link.targetAnchor;
                      const start = {
                        x: sourceBox.x + sourceBox.w * srcAnchor.x,
                        y: sourceBox.y + sourceBox.h * srcAnchor.y,
                      };
                      const end = {
                        x: targetBox.x + targetBox.w * tgtAnchor.x,
                        y: targetBox.y + targetBox.h * tgtAnchor.y,
                      };
                      const bend = bendPreview[link.id] ?? link.bend;
                      const curve = buildWhipPath(start, end, bend);
                      const renderDraggableStar = (
                        which: 'source' | 'target',
                        pt: { x: number; y: number },
                        box: CardBox
                      ) => (
                        <g
                          style={{ cursor: 'grab', pointerEvents: 'auto', touchAction: 'none' }}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            anchorDragRef.current = {
                              linkId: link.id,
                              end: which,
                              pointerId: e.pointerId,
                            };
                            try {
                              (e.currentTarget as SVGGElement).setPointerCapture(e.pointerId);
                            } catch {
                              // Ignore synthetic capture failure
                            }
                          }}
                          onPointerMove={(e) => {
                            const drag = anchorDragRef.current;
                            if (
                              !drag ||
                              drag.linkId !== link.id ||
                              drag.end !== which ||
                              e.pointerId !== drag.pointerId
                            ) {
                              return;
                            }
                            const rect = viewportRef.current?.getBoundingClientRect();
                            if (!rect || !viewportRef.current) return;
                            const stageX =
                              (e.clientX - rect.left + viewportRef.current.scrollLeft) / zoom;
                            const stageY =
                              (e.clientY - rect.top + viewportRef.current.scrollTop) / zoom;
                            const nx = Math.min(1, Math.max(0, (stageX - box.x) / Math.max(box.w, 1)));
                            const ny = Math.min(1, Math.max(0, (stageY - box.y) / Math.max(box.h, 1)));
                            setAnchorPreview((prev) => ({
                              ...prev,
                              [link.id]: {
                                ...prev[link.id],
                                [which]: { x: nx, y: ny },
                              },
                            }));
                          }}
                          onPointerUp={(e) => {
                            const drag = anchorDragRef.current;
                            if (
                              !drag ||
                              drag.linkId !== link.id ||
                              drag.end !== which ||
                              e.pointerId !== drag.pointerId
                            ) {
                              return;
                            }
                            anchorDragRef.current = null;
                            const nextAnchor = anchorPreview[link.id]?.[which];
                            if (nextAnchor) {
                              updateSpaceLink(
                                link.id,
                                which === 'source'
                                  ? { sourceAnchor: nextAnchor }
                                  : { targetAnchor: nextAnchor }
                              );
                            }
                            setAnchorPreview((prev) => {
                              const next = { ...prev };
                              delete next[link.id];
                              return next;
                            });
                          }}
                          onPointerCancel={(e) => {
                            const drag = anchorDragRef.current;
                            if (
                              !drag ||
                              drag.linkId !== link.id ||
                              drag.end !== which ||
                              e.pointerId !== drag.pointerId
                            ) {
                              return;
                            }
                            anchorDragRef.current = null;
                            setAnchorPreview((prev) => {
                              const next = { ...prev };
                              delete next[link.id];
                              return next;
                            });
                          }}
                        >
                          <circle cx={pt.x} cy={pt.y} r="16" fill="transparent" />
                          <polygon
                            points={starPoints(pt.x, pt.y, 10)}
                            fill={link.color}
                            stroke="var(--surface)"
                            strokeWidth="1.5"
                          />
                        </g>
                      );
                      return (
                        <g key={link.id}>
                          <path
                            d={curve.path}
                            fill="none"
                            stroke={link.color}
                            strokeWidth={link.width ?? 2.6}
                            strokeLinecap="round"
                            opacity={link.status === 'broken' ? 0.45 : 0.95}
                            strokeDasharray={link.status === 'broken' ? '6 5' : undefined}
                          />
                          {renderDraggableStar('source', start, sourceBox)}
                          {renderDraggableStar('target', end, targetBox)}
                          {magicPencilActive && (
                            <circle
                              cx={curve.midpoint.x}
                              cy={curve.midpoint.y}
                              r="9"
                              className="space-link-bend-handle"
                              fill={link.color}
                              stroke="var(--surface)"
                              strokeWidth="2"
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                bendDragRef.current = { linkId: link.id, pointerId: e.pointerId };
                                try {
                                  (e.currentTarget as SVGCircleElement).setPointerCapture(e.pointerId);
                                } catch {
                                  // Ignore synthetic capture failure
                                }
                              }}
                              onPointerMove={(e) => {
                                const drag = bendDragRef.current;
                                if (!drag || drag.linkId !== link.id || e.pointerId !== drag.pointerId) return;
                                const rect = viewportRef.current?.getBoundingClientRect();
                                if (!rect || !viewportRef.current) return;
                                const apex = {
                                  x: (e.clientX - rect.left + viewportRef.current.scrollLeft) / zoom,
                                  y: (e.clientY - rect.top + viewportRef.current.scrollTop) / zoom,
                                };
                                const avg = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
                                setBendPreview((prev) => ({
                                  ...prev,
                                  [link.id]: {
                                    x: (apex.x - avg.x) / 0.75,
                                    y: (apex.y - avg.y) / 0.75,
                                  },
                                }));
                              }}
                              onPointerUp={(e) => {
                                const drag = bendDragRef.current;
                                if (!drag || drag.linkId !== link.id) return;
                                bendDragRef.current = null;
                                const nextBend = bendPreview[link.id];
                                if (nextBend) updateSpaceLink(link.id, { bend: nextBend });
                                setBendPreview((prev) => {
                                  const next = { ...prev };
                                  delete next[link.id];
                                  return next;
                                });
                              }}
                            />
                          )}
                          <g
                            className="ws-conn-label-group"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => setSelectedSpaceLinkId(link.id)}
                          >
                            <text
                              x={curve.midpoint.x}
                              y={curve.midpoint.y - 14}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="600"
                              fill={link.color}
                            >
                              {link.relation}
                            </text>
                          </g>
                        </g>
                      );
                    })}

                  {magicDrag &&
                    (() => {
                      const dx = magicDrag.toX - magicDrag.fromX;
                      const dy = magicDrag.toY - magicDrag.fromY;
                      const len = Math.hypot(dx, dy) || 1;
                      const amount = -Math.min(180, len * 0.22);
                      const preview = buildWhipPath(
                        { x: magicDrag.fromX, y: magicDrag.fromY },
                        { x: magicDrag.toX, y: magicDrag.toY },
                        { x: (-dy / len) * amount, y: (dx / len) * amount }
                      );
                      return (
                        <g>
                          <path
                            d={preview.path}
                            fill="none"
                            stroke={linkColor}
                            strokeWidth="2.8"
                            strokeDasharray="7 5"
                            strokeLinecap="round"
                          />
                          <polygon
                            points={starPoints(magicDrag.fromX, magicDrag.fromY, 11)}
                            fill={linkColor}
                            stroke="var(--surface)"
                            strokeWidth="1.5"
                          />
                        </g>
                      );
                    })()}

                  {dragLink &&
                    (() => {
                      const style = getRelationStyle(relationLabel);
                      const preview = buildCurvedPreview(
                        {
                          x: dragLink.fromX,
                          y: dragLink.fromY,
                          side: dragLink.fromSide,
                        },
                        { x: dragLink.toX, y: dragLink.toY }
                      );
                      return (
                        <g>
                          <path
                            d={preview.path}
                            fill="none"
                            stroke={style.stroke}
                            strokeWidth="2.4"
                            strokeDasharray="6 4"
                            strokeLinecap="round"
                            markerEnd={`url(#ss-arrow-${style.key})`}
                          />
                          <circle
                            cx={dragLink.fromX}
                            cy={dragLink.fromY}
                            r="4"
                            fill={style.stroke}
                          />
                        </g>
                      );
                    })()}

                  {(activeWorkspace.workspaceInk ?? []).map((stroke, idx) => (
                    <polyline
                      key={`ws_ink_${idx}`}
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
                      points={stroke.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    />
                  ))}
                </svg>

                {penHover && inkMode && (
                  <div
                    className="pencil-hover-ring"
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: penHover.x,
                      top: penHover.y,
                      width: eraserMode
                        ? Math.max(18, eraseRadius * 1.5)
                        : inkStyle === 'highlighter'
                          ? Math.max(10, inkWidth * 3.2)
                          : Math.max(6, inkWidth + 3),
                      height: eraserMode
                        ? Math.max(18, eraseRadius * 1.5)
                        : inkStyle === 'highlighter'
                          ? Math.max(10, inkWidth * 3.2)
                          : Math.max(6, inkWidth + 3),
                      transform: 'translate(-50%, -50%)',
                      borderRadius: '50%',
                      pointerEvents: 'none',
                      zIndex: 4999,
                      border: eraserMode
                        ? '1.5px dashed #ef4444'
                        : `1.5px solid ${inkColor}`,
                      background: eraserMode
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

                {visibleExcerpts.map((ex) => (
                  <div
                    key={ex.id}
                    ref={setCardRef(ex.id)}
                    data-card-id={ex.id}
                    className={`ws-card ws-excerpt-card excerpt-card color-stripe-${trainColorOf(ex.chainId, ex.color)} ${
                      connectSourceId === ex.id ? 'ws-card-selected' : ''
                    } ${dragLink?.targetId === ex.id ? 'ws-card-connect-target' : ''} ${
                      connectSourceId || isConnectArming ? 'ws-card-connectable' : ''
                    } ${focusedCardId === ex.id ? 'ws-card-focus' : ''}`}
                    style={{
                      left: ex.canvasX,
                      top: ex.canvasY,
                      width: ex.canvasWidth,
                      height: ex.canvasHeight,
                      zIndex: getCardZIndex(ex.id),
                    }}
                    onPointerDown={(e) => {
                      if (magicPencilActive) {
                        if (
                          (e.target as HTMLElement).closest(
                            '.space-link-star, .ws-connect-port, .excerpt-card-actions'
                          )
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        handleMagicCardPick('excerpt', ex.id);
                        return;
                      }
                      if (connectSourceId || isConnectArming) {
                        if (
                          (e.target as HTMLElement).closest(
                            '.ws-connect-port, .excerpt-card-actions'
                          )
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        handleConnectPick(ex.id);
                        return;
                      }
                      handleCardPointerDown(
                        e,
                        'excerpt',
                        ex.id,
                        ex.canvasX,
                        ex.canvasY,
                        `${ex.documentTitle} · p. ${ex.pageNumber}`
                      );
                    }}
                  >
                    {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        className={`ws-connect-port ws-connect-port-${side}`}
                        title="Drag to connect to another card (or click)"
                        aria-label={`Connect from ${side}`}
                        onPointerDown={(e) => handlePortPointerDown(e, ex.id, side)}
                      />
                    ))}

                    {(() => {
                      const ep = excerptEndpoint(ex);
                      const touching = linksTouchingEndpoint(visibleSpaceLinks, ep);
                      if (!magicPencilActive && !pendingLinkSource && !touching.length) return null;
                      const box = getCardBox(ex.id);
                      return (
                        <button
                          type="button"
                          className="space-link-star ws-link-star"
                          style={{ color: touching[0]?.color ?? linkColor }}
                          aria-label={`Space link endpoint ${ep.label ?? ex.id}`}
                          title={touching.length ? `${touching.length} connection${touching.length === 1 ? '' : 's'}` : 'Magic Pencil link endpoint'}
                          onPointerDown={(e) => {
                            if (e.pointerType === 'pen' && magicPencilActive && box) {
                              startMagicDrag(e, ep, box.x + box.w, box.y, ex.id);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMagicCardPick('excerpt', ex.id);
                          }}
                        >
                          <Star size={14} aria-hidden="true" />
                          {touching.length > 1 && <span className="space-link-count">{touching.length}</span>}
                          <span className="sr-only">{touching.length} connections</span>
                        </button>
                      );
                    })()}

                    <div
                      className="ws-card-drag-header"
                      onPointerDown={(e) => {
                        if (
                          (e.target as HTMLElement).closest(
                            '.ws-card-corner-actions, button'
                          )
                        ) {
                          return;
                        }
                        if (magicPencilActive) {
                          e.stopPropagation();
                          handleMagicCardPick('excerpt', ex.id);
                          return;
                        }
                        if (connectSourceId || isConnectArming) {
                          e.stopPropagation();
                          handleConnectPick(ex.id);
                          return;
                        }
                        handleCardPointerDown(
                          e,
                          'excerpt',
                          ex.id,
                          ex.canvasX,
                          ex.canvasY,
                          `${ex.documentTitle} · p. ${ex.pageNumber}`,
                          true
                        );
                      }}
                      title="Drag header to move card smoothly"
                    >
                      <div className="ws-card-drag-title">
                        <span className="ws-drag-grip" aria-hidden="true">⋮⋮</span>
                        <span className="ws-card-num-badge">
                          #{cardNumbers.get(ex.id)}
                        </span>
                        {ex.groupName ? (
                          <span className="badge badge-blue">#{ex.groupName}</span>
                        ) : (
                          <span className="ws-card-header-label">
                            {ex.documentTitle} · p. {ex.pageNumber}
                          </span>
                        )}
                      </div>
                      <div className="ws-card-corner-actions">
                        <button
                          type="button"
                          className="ws-card-mini-btn"
                          title="Add or edit comment"
                          aria-label="Comment on excerpt"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingCommentId(editingCommentId === ex.id ? null : ex.id);
                            setCommentDraft(ex.comment);
                          }}
                        >
                          <MessageSquare size={12} />
                        </button>
                        <button
                          type="button"
                          className={`ws-card-mini-btn ${
                            recordingTarget?.id === ex.id ? 'recording' : ''
                          }`}
                          title={
                            recordingTarget?.id === ex.id
                              ? 'Stop audio note'
                              : 'Record audio note'
                          }
                          aria-label="Record audio note"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleAudioRecord('excerpt', ex.id, ex.audioNotes);
                          }}
                        >
                          {recordingTarget?.id === ex.id ? (
                            <Square size={11} />
                          ) : (
                            <Mic size={12} />
                          )}
                        </button>
                        <button
                          type="button"
                          className="ws-card-mini-btn danger"
                          title="Delete card"
                          aria-label="Delete excerpt"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteExcerpt(ex.id);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    <div
                      className="excerpt-jump-area"
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        if (!connectSourceId && !isConnectArming && !didDragRef.current) {
                          jumpToExcerpt(ex.id);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (connectSourceId || isConnectArming) {
                            handleConnectPick(ex.id);
                          } else {
                            jumpToExcerpt(ex.id);
                          }
                        }
                      }}
                    >
                      {ex.imageDataUrl ? (
                        <img
                          src={ex.imageDataUrl}
                          alt={`Captured area from ${ex.documentTitle} page ${ex.pageNumber}`}
                          draggable={false}
                          style={{
                            maxWidth: '100%',
                            width: '100%',
                            height: 'auto',
                            objectFit: 'contain',
                            display: 'block',
                            borderRadius: 4,
                            border: '1px solid var(--border)',
                            background: 'var(--surface)',
                            marginBottom: 6,
                          }}
                        />
                      ) : (
                        <blockquote className="excerpt-quote">“{ex.text}”</blockquote>
                      )}
                      <div className="ws-card-citation">
                        — {ex.documentTitle}, p. {ex.pageNumber}
                      </div>
                    </div>

                    {editingCommentId === ex.id ? (
                      <div className="excerpt-comment-edit">
                        <textarea
                          rows={2}
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value)}
                          autoFocus
                        />
                        <div className="excerpt-comment-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-xs"
                            onClick={() => {
                              updateExcerpt(ex.id, { comment: commentDraft });
                              setEditingCommentId(null);
                            }}
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      ex.comment && (
                        <p className="excerpt-comment-text">
                          <MessageSquare size={12} />
                          <span>{ex.comment}</span>
                        </p>
                      )
                    )}

                    {(ex.audioNotes ?? []).length > 0 && (
                      <div className="ws-card-audio-list">
                        {(ex.audioNotes ?? []).map((note) => (
                          <div key={note.id} className="ws-card-audio-row">
                            <audio controls src={note.dataUrl} preload="metadata" />
                            <button
                              type="button"
                              className="ws-card-mini-btn danger"
                              onClick={() =>
                                updateExcerpt(ex.id, {
                                  audioNotes: (ex.audioNotes ?? []).filter(
                                    (item) => item.id !== note.id
                                  ),
                                })
                              }
                              title="Delete audio note"
                              aria-label="Delete audio note"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <span
                      className="ws-card-resize-handle"
                      title="Drag to resize card"
                      onPointerDown={(e) =>
                        handleResizePointerDown(
                          e,
                          'resize-excerpt',
                          ex.id,
                          ex.canvasWidth,
                          ex.canvasHeight
                        )
                      }
                    />
                  </div>
                ))}

                {visibleIdeas.map((idea) => (
                  <div
                    key={idea.id}
                    ref={setCardRef(idea.id)}
                    data-card-id={idea.id}
                    className={`ws-card excerpt-card color-stripe-${trainColorOf(idea.chainId, idea.color)} ${
                      connectSourceId === idea.id ? 'ws-card-selected' : ''
                    } ${dragLink?.targetId === idea.id ? 'ws-card-connect-target' : ''} ${
                      connectSourceId || isConnectArming ? 'ws-card-connectable' : ''
                    } ${focusedCardId === idea.id ? 'ws-card-focus' : ''}`}
                    style={{
                      left: idea.canvasX,
                      top: idea.canvasY,
                      width: idea.canvasWidth,
                      height: idea.canvasHeight,
                      zIndex: getCardZIndex(idea.id),
                    }}
                    onPointerDown={(e) => {
                      if (magicPencilActive) {
                        if (
                          (e.target as HTMLElement).closest(
                            '.space-link-star, .ws-connect-port, .excerpt-card-actions'
                          )
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        handleMagicCardPick('idea', idea.id);
                        return;
                      }
                      if (connectSourceId || isConnectArming) {
                        if (
                          (e.target as HTMLElement).closest(
                            '.ws-connect-port, .excerpt-card-actions'
                          )
                        ) {
                          return;
                        }
                        e.stopPropagation();
                        handleConnectPick(idea.id);
                        return;
                      }
                      handleCardPointerDown(
                        e,
                        'idea',
                        idea.id,
                        idea.canvasX,
                        idea.canvasY,
                        idea.title
                      );
                    }}
                  >
                    {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        className={`ws-connect-port ws-connect-port-${side}`}
                        title="Drag to connect to another card (or click)"
                        aria-label={`Connect from ${side}`}
                        onPointerDown={(e) => handlePortPointerDown(e, idea.id, side)}
                      />
                    ))}

                    {(() => {
                      const ep = ideaEndpoint(idea);
                      const touching = linksTouchingEndpoint(visibleSpaceLinks, ep);
                      if (!magicPencilActive && !pendingLinkSource && !touching.length) return null;
                      const box = getCardBox(idea.id);
                      return (
                        <button
                          type="button"
                          className="space-link-star ws-link-star"
                          style={{ color: touching[0]?.color ?? linkColor }}
                          aria-label={`Space link endpoint ${ep.label ?? idea.id}`}
                          title={touching.length ? `${touching.length} connection${touching.length === 1 ? '' : 's'}` : 'Magic Pencil link endpoint'}
                          onPointerDown={(e) => {
                            if (e.pointerType === 'pen' && magicPencilActive && box) {
                              startMagicDrag(e, ep, box.x + box.w, box.y, idea.id);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMagicCardPick('idea', idea.id);
                          }}
                        >
                          <Star size={14} aria-hidden="true" />
                          {touching.length > 1 && <span className="space-link-count">{touching.length}</span>}
                          <span className="sr-only">{touching.length} connections</span>
                        </button>
                      );
                    })()}

                    <div
                      className="ws-card-drag-header"
                      onPointerDown={(e) => {
                        if (
                          (e.target as HTMLElement).closest(
                            '.ws-card-corner-actions, button'
                          )
                        ) {
                          return;
                        }
                        if (magicPencilActive) {
                          e.stopPropagation();
                          handleMagicCardPick('idea', idea.id);
                          return;
                        }
                        if (connectSourceId || isConnectArming) {
                          e.stopPropagation();
                          handleConnectPick(idea.id);
                          return;
                        }
                        handleCardPointerDown(
                          e,
                          'idea',
                          idea.id,
                          idea.canvasX,
                          idea.canvasY,
                          idea.title,
                          true
                        );
                      }}
                      title="Drag header to move card smoothly"
                    >
                      <div className="ws-card-drag-title">
                        <span className="ws-drag-grip" aria-hidden="true">⋮⋮</span>
                        <span className="ws-card-num-badge">
                          #{cardNumbers.get(idea.id)}
                        </span>
                        <Lightbulb size={13} />
                        <span className="ws-card-header-label">{idea.title}</span>
                        <span className="badge badge-blue">
                          {idea.groupName ? `#${idea.groupName}` : 'Idea'}
                        </span>
                      </div>
                      <div className="ws-card-corner-actions">
                        <button
                          type="button"
                          className="ws-card-mini-btn"
                          title="Add or edit comment"
                          aria-label="Comment on note"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingCommentId(
                              editingCommentId === idea.id ? null : idea.id
                            );
                            setEditingField('comment');
                            setCommentDraft(idea.comment ?? '');
                          }}
                        >
                          <MessageSquare size={12} />
                        </button>
                        <button
                          type="button"
                          className={`ws-card-mini-btn ${
                            recordingTarget?.id === idea.id ? 'recording' : ''
                          }`}
                          title={
                            recordingTarget?.id === idea.id
                              ? 'Stop audio note'
                              : 'Record audio note'
                          }
                          aria-label="Record audio note"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleAudioRecord(
                              'idea',
                              idea.id,
                              idea.audioNotes
                            );
                          }}
                        >
                          {recordingTarget?.id === idea.id ? (
                            <Square size={11} />
                          ) : (
                            <Mic size={12} />
                          )}
                        </button>
                        <button
                          type="button"
                          className="ws-card-mini-btn danger"
                          title="Delete card"
                          aria-label="Delete idea"
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteIdeaCard(idea.id);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>

                    <div className="ws-card-scroll-body">
                      <p className="excerpt-quote">
                        {/^https?:\/\/\S+$/i.test(idea.text.trim()) ? (
                          <a
                            href={idea.text.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: 'var(--accent)', wordBreak: 'break-all' }}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                          >
                            {idea.text.trim()}
                          </a>
                        ) : (
                          <ActRefCardContent text={idea.text} />
                        )}
                      </p>
                    </div>

                    {editingCommentId === idea.id ? (
                      <div className="excerpt-comment-edit">
                        <textarea
                          rows={2}
                          value={commentDraft}
                          onChange={(e) => setCommentDraft(e.target.value)}
                          autoFocus
                        />
                        <div className="excerpt-comment-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-xs"
                            onClick={() => {
                              updateIdeaCard(
                                idea.id,
                                editingField === 'text'
                                  ? { text: commentDraft }
                                  : ({
                                      comment: commentDraft,
                                    } as Partial<IdeaCard>)
                              );
                              setEditingCommentId(null);
                            }}
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      idea.comment && (
                        <p className="excerpt-comment-text">
                          <MessageSquare size={12} />
                          <span>{idea.comment}</span>
                        </p>
                      )
                    )}

                    {(idea.audioNotes ?? []).length > 0 && (
                      <div className="ws-card-audio-list">
                        {(idea.audioNotes ?? []).map((note) => (
                          <div key={note.id} className="ws-card-audio-row">
                            <audio controls src={note.dataUrl} preload="metadata" />
                            <button
                              type="button"
                              className="ws-card-mini-btn danger"
                              onClick={() =>
                                updateIdeaCard(idea.id, {
                                  audioNotes: (idea.audioNotes ?? []).filter(
                                    (item) => item.id !== note.id
                                  ),
                                })
                              }
                              title="Delete audio note"
                              aria-label="Delete audio note"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <span
                      className="ws-card-resize-handle"
                      title="Drag to resize card"
                      onPointerDown={(e) =>
                        handleResizePointerDown(
                          e,
                          'resize-idea',
                          idea.id,
                          idea.canvasWidth,
                          idea.canvasHeight
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {inkMode && !eraserMode && (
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
                {['#171717', '#2563eb', '#8a5a2b', '#737373', '#ffffff'].map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`color-dot ${inkColor === color ? 'selected' : ''}`}
                    style={{ background: color, width: 16, height: 16 }}
                    onClick={() => setInkColor(color)}
                    aria-label={`Ink color ${color}`}
                  />
                ))}
                <button
                  type="button"
                  className={`icon-btn ${pencilOnly ? 'active' : ''}`}
                  onClick={handleTogglePencilOnly}
                  title={
                    pencilOnly
                      ? 'Pencil-only palm rejection ON'
                      : 'Enable Pencil-only palm rejection'
                  }
                  aria-label="Toggle Apple Pencil palm rejection"
                >
                  <span style={{ fontSize: 10, fontWeight: 700 }}>P</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={undoWorkspaceInk}
                  title="Undo last workspace stroke"
                  aria-label="Undo last workspace stroke"
                >
                  <Undo2 size={14} />
                </button>
              </div>
            </PaneToolOptionsPortal>
          )}
          {inkMode && eraserMode && (
            <PaneToolOptionsPortal>
              <div className="pane-tool-options">
                <span className="pane-tool-options-label">Eraser</span>
                <button
                  type="button"
                  className={`icon-btn ${pencilOnly ? 'active' : ''}`}
                  onClick={handleTogglePencilOnly}
                  title={
                    pencilOnly
                      ? 'Pencil-only palm rejection ON'
                      : 'Enable Pencil-only palm rejection'
                  }
                  aria-label="Toggle Apple Pencil palm rejection"
                >
                  <span style={{ fontSize: 10, fontWeight: 700 }}>P</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={undoWorkspaceInk}
                  title="Undo last workspace stroke"
                  aria-label="Undo last workspace stroke"
                >
                  <Undo2 size={14} />
                </button>
              </div>
            </PaneToolOptionsPortal>
          )}

        </div>
      )}

      {floatingRail}

      {longPressCard && (
        <div
          className="ws-action-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setLongPressCard(null)}
        >
          <div className="ws-action-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ws-action-sheet-title">{longPressCard.title}</div>
            {longPressCard.kind === 'excerpt' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    jumpToExcerpt(longPressCard.id);
                    setLongPressCard(null);
                  }}
                >
                  <ArrowUpRight size={15} />
                  <span>Jump to PDF page</span>
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                if (longPressCard.kind === 'excerpt') {
                  const ex = activeWorkspace.excerpts.find(
                    (item) => item.id === longPressCard.id
                  );
                  setEditingCommentId(longPressCard.id);
                  setEditingField('comment');
                  setCommentDraft(ex?.comment ?? '');
                } else {
                  const idea = activeWorkspace.ideas.find(
                    (item) => item.id === longPressCard.id
                  );
                  setEditingCommentId(longPressCard.id);
                  setEditingField('text');
                  setCommentDraft(idea?.text ?? '');
                }
                setLongPressCard(null);
              }}
            >
              <MessageSquare size={15} />
              <span>
                {longPressCard.kind === 'excerpt' ? 'Edit Comment' : 'Edit Idea Text'}
              </span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const endpoint = cardEndpointFor(longPressCard.kind, longPressCard.id);
                if (endpoint) beginLinkFrom(endpoint);
                setLongPressCard(null);
              }}
            >
              <Spline size={15} />
              <span>Link with Magic Pencil</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                const endpoint = cardEndpointFor(longPressCard.kind, longPressCard.id);
                if (endpoint) sendEndpointToNote(endpoint);
                setLongPressCard(null);
              }}
            >
              <NotebookPen size={15} />
              <span>Cite in Note</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setConnectSourceId(longPressCard.id);
                setLongPressCard(null);
              }}
            >
              <Link2 size={15} />
              <span>Connect to Another Card</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary text-danger"
              onClick={() => {
                if (longPressCard.kind === 'excerpt') {
                  deleteExcerpt(longPressCard.id);
                } else {
                  deleteIdeaCard(longPressCard.id);
                }
                setLongPressCard(null);
              }}
            >
              <Trash2 size={15} />
              <span>Delete Card</span>
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setLongPressCard(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
