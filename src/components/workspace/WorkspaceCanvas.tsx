import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Eraser,
  LayoutGrid,
  Lightbulb,
  Link2,
  List,
  MessageSquare,
  Mic,
  PenTool,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import type {
  AudioNote,
  ExcerptCard,
  HighlightColor,
  IdeaCard,
  NormalizedRect,
  Point2D,
} from '../../types/agrasandhani';
import {
  attachTouchDrawingGuard,
  classifyPointerInput,
  createPencilTracker,
  getSmoothedPressure,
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

function getRelationStyle(label: string): RelationStyle {
  if (label === 'supports') {
    return {
      key: 'green',
      stroke: '#16a34a',
      fill: '#f0fdf4',
      border: '#bbf7d0',
      text: '#15803d',
    };
  }
  if (label === 'contradicts') {
    return {
      key: 'red',
      stroke: '#dc2626',
      fill: '#fef2f2',
      border: '#fecaca',
      text: '#b91c1c',
    };
  }
  return {
    key: 'blue',
    stroke: '#2563eb',
    fill: '#eff6ff',
    border: '#bfdbfe',
    text: '#1d4ed8',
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
    addWorkspaceInkStroke,
    undoWorkspaceInk,
    eraseWorkspaceInkAt,
  } = useWorkspace();

  const [viewMode, setViewMode] = useState<'canvas' | 'list'>('canvas');
  const [zoom, setZoom] = useState(1);
  const [pan] = useState({ x: 0, y: 0 });
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [isConnectArming, setIsConnectArming] = useState(false);
  const [dragLink, setDragLink] = useState<DragLinkState | null>(null);
  const [relationLabel, setRelationLabel] = useState<string>('supports');
  const [relationMenuOpen, setRelationMenuOpen] = useState(false);
  const [showQuickIdeaForm, setShowQuickIdeaForm] = useState(false);
  const [ideaTitle, setIdeaTitle] = useState('');
  const [ideaText, setIdeaText] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [recordingTarget, setRecordingTarget] = useState<{
    kind: 'excerpt' | 'idea';
    id: string;
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);

  const [showExcerpts] = useState(true);
  const [showIdeas] = useState(true);
  const [relationFilter] = useState<string>('all');
  const [inkMode, setInkMode] = useState(false);
  const [eraserMode, setEraserMode] = useState(false);
  const [pencilOnly, setPencilOnly] = useState(false);
  const [detectedInput, setDetectedInput] = useState<'pencil' | 'hand' | null>(null);
  const wsTrackerRef = useRef<PencilTracker>(createPencilTracker());
  const [inkColor, setInkColor] = useState('#2563eb');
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
  const [isDropActive, setIsDropActive] = useState(false);
  const [cardOrder, setCardOrder] = useState<string[]>([]);
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const isPinchingRef = useRef(false);
  const pinchStateRef = useRef<{
    startZoom: number;
    startDist: number;
    stageAnchorX: number;
    stageAnchorY: number;
  } | null>(null);
  const pinchRafRef = useRef<number | null>(null);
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
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewMode, hasCards]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewMode !== 'canvas' || !hasCards) return;
    return attachTouchDrawingGuard(
      viewport,
      () => inkModeRef.current && !isPinchingRef.current,
      () => pencilOnlyRef.current,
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
        }
      }
      dragStateRef.current = null;
      dragPointerIdRef.current = null;
      setDragLink(null);
      if (activeInkPointerRef.current || activeInkPointsRef.current) {
        activeInkPointerRef.current = null;
        activeInkPointsRef.current = null;
        lastLiveMidRef.current = null;
        clearLiveCanvas();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.targetTouches.length === 2) {
        e.preventDefault();
        cancelActiveGesturesForPinch();
        isPinchingRef.current = true;
        const t0 = e.targetTouches[0];
        const t1 = e.targetTouches[1];
        const p0 = { x: t0.clientX, y: t0.clientY };
        const p1 = { x: t1.clientX, y: t1.clientY };
        const mid = touchMidpoint(p0, p1);
        const rect = viewport.getBoundingClientRect();
        const curZoom = zoomPanRef.current.zoom;
        pinchStateRef.current = {
          startZoom: curZoom,
          startDist: Math.max(10, touchDistance(p0, p1)),
          stageAnchorX: (mid.x - rect.left + viewport.scrollLeft) / curZoom,
          stageAnchorY: (mid.y - rect.top + viewport.scrollTop) / curZoom,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!isPinchingRef.current || !pinchStateRef.current || e.targetTouches.length < 2) {
        return;
      }
      e.preventDefault();
      const t0 = e.targetTouches[0];
      const t1 = e.targetTouches[1];
      const p0 = { x: t0.clientX, y: t0.clientY };
      const p1 = { x: t1.clientX, y: t1.clientY };
      const dist = touchDistance(p0, p1);
      const mid = touchMidpoint(p0, p1);
      const pinch = pinchStateRef.current;
      const nextZoom = pinchScale(pinch.startZoom, pinch.startDist, dist, 0.2, 2);

      if (pinchRafRef.current !== null) return;
      pinchRafRef.current = window.requestAnimationFrame(() => {
        pinchRafRef.current = null;
        zoomPanRef.current = { zoom: nextZoom, pan: { x: 0, y: 0 } };
        setZoom(nextZoom);
        const rect = viewport.getBoundingClientRect();
        viewport.scrollLeft = Math.max(0, pinch.stageAnchorX * nextZoom - (mid.x - rect.left));
        viewport.scrollTop = Math.max(0, pinch.stageAnchorY * nextZoom - (mid.y - rect.top));
      });
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (e.targetTouches.length === 0) {
        isPinchingRef.current = false;
        pinchStateRef.current = null;
      }
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: false });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    viewport.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
    return () => {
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
          viewport.scrollTo({
            left: Math.max(0, targetLeft),
            top: Math.max(0, targetTop),
            behavior: 'smooth',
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

  useEffect(() => {
    if (!relationMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('.relation-dropdown')) {
        setRelationMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRelationMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [relationMenuOpen]);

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
  const visibleExcerpts = (showExcerpts ? excerpts : []) as ExcerptCardView[];
  const visibleIdeas = (showIdeas ? ideas : []) as IdeaCardView[];
  const visibleConnections =
    relationFilter === 'all'
      ? connections
      : connections.filter((c) => c.relationshipLabel === relationFilter);
  const totalCards = excerpts.length + ideas.length;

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

  const clearLiveCanvas = () => {
    const canvas = liveInkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPinchingRef.current) return;
    e.stopPropagation();
    const detected = wsTrackerRef.current.markDown(e.nativeEvent);
    if (detected === 'pencil' || detected === 'hand') {
      setDetectedInput(detected);
    }
    if (inkMode) {
      if (wsTrackerRef.current.shouldIgnoreTouch(e.nativeEvent, pencilOnly)) {
        if (pencilOnly && !(e.target as HTMLElement).closest('.ws-card')) {
          dragPointerIdRef.current = e.pointerId;
          dragStateRef.current = {
            type: 'pan',
            startX: e.clientX,
            startY: e.clientY,
            origX: e.currentTarget.scrollLeft,
            origY: e.currentTarget.scrollTop,
          };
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
        eraseWorkspaceInkAt(x, y, 18 / zoom);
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
      activeInkPointsRef.current = [{ x, y, p: p0 }];
      lastLiveMidRef.current = { x, y };
      const ctx = liveInkCanvasRef.current?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.fillStyle = inkColor;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1, (2.5 * (p0 !== undefined ? 0.55 + p0 * 0.8 : 0.6)) * 0.5), 0, Math.PI * 2);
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
    }
    bringCardToFront(id);
    if (
      !forceDrag &&
      (e.target as HTMLElement).closest(
        '.excerpt-card-actions, .excerpt-comment-edit, .ws-card-resize-handle, .ws-card-delete-btn, .ws-card-corner-actions, .ws-card-audio-list, audio, input, textarea, a, button'
      )
    ) {
      return;
    }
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
    e.stopPropagation();
    e.preventDefault();
    const box = getCardBox(id);
    if (!box) return;
    const fromX =
      side === 'left' ? box.x : side === 'right' ? box.x + box.w : box.x + box.w / 2;
    const fromY =
      side === 'top' ? box.y : side === 'bottom' ? box.y + box.h : box.y + box.h / 2;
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
      setConnectSourceId(id);
      return;
    }
    if (connectSourceId === id) {
      setConnectSourceId(null);
      return;
    }
    addConnection(connectSourceId, id, relationLabel);
    setConnectSourceId(null);
  };

  const handleViewportPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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
        eraseWorkspaceInkAt(x, y, 18 / zoom);
      }
      dragStateRef.current = null;
      return;
    }

    if (inkMode && activeInkPointsRef.current) {
      if (
        !activeInkPointerRef.current ||
        e.pointerId !== activeInkPointerRef.current.id ||
        e.pointerType !== activeInkPointerRef.current.type
      ) {
        return;
      }
      const pts = activeInkPointsRef.current;
      const rect = e.currentTarget.getBoundingClientRect();
      const events =
        typeof e.nativeEvent.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const samples = events.length > 0 ? events : [e.nativeEvent];
      const ctx = liveInkCanvasRef.current?.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.strokeStyle = inkColor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }
      for (const ev of samples) {
        const sx = (ev.clientX - rect.left + e.currentTarget.scrollLeft) / zoom;
        const sy = (ev.clientY - rect.top + e.currentTarget.scrollTop) / zoom;
        const prev = pts[pts.length - 1];
        if (prev && Math.hypot(sx - prev.x, sy - prev.y) < 0.45) continue;
        const pressure = getSmoothedPressure(ev.pressure, prev?.p, ev.pointerType);
        pts.push({ x: sx, y: sy, p: pressure });
        if (ctx && prev) {
          const midX = (prev.x + sx) * 0.5;
          const midY = (prev.y + sy) * 0.5;
          const startMid = lastLiveMidRef.current ?? { x: prev.x, y: prev.y };
          const avgP =
            pressure !== undefined
              ? ((prev.p ?? pressure) + pressure) * 0.5
              : undefined;
          ctx.beginPath();
          ctx.lineWidth = avgP !== undefined ? Math.max(1, 2.5 * (0.5 + avgP * 0.9)) : 2.5;
          ctx.globalAlpha = avgP !== undefined ? Math.min(1, 0.78 + avgP * 0.22) : 1;
          ctx.moveTo(startMid.x, startMid.y);
          ctx.quadraticCurveTo(prev.x, prev.y, midX, midY);
          ctx.stroke();
          lastLiveMidRef.current = { x: midX, y: midY };
        }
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

  const commitWorkspaceInk = () => {
    const pts = activeInkPointsRef.current;
    activeInkPointsRef.current = null;
    lastLiveMidRef.current = null;
    clearLiveCanvas();
    if (pts && pts.length >= 1) {
      const committed =
        pts.length === 1
          ? [pts[0], { ...pts[0], x: pts[0].x + 0.5, y: pts[0].y + 0.5 }]
          : pts;
      addWorkspaceInkStroke({
        color: inkColor,
        width: 2.5,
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
    } else if (drag.type === 'resize-excerpt' && preview.width && preview.height) {
      updateExcerpt(drag.id, {
        canvasWidth: preview.width,
        canvasHeight: preview.height,
      });
    } else if (drag.type === 'resize-idea' && preview.width && preview.height) {
      updateIdeaCard(drag.id, {
        canvasWidth: preview.width,
        canvasHeight: preview.height,
      });
    }
  };

  const handleViewportPointerUp = (e?: React.PointerEvent<HTMLDivElement>) => {
    clearLongPressTimer();
    if (e) wsTrackerRef.current.markUpOrCancel(e.nativeEvent);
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

    if (inkMode && activeInkPointerRef.current) {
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
    if (activeInkPointerRef.current) {
      if (
        e.pointerId !== activeInkPointerRef.current.id ||
        e.pointerType !== activeInkPointerRef.current.type
      ) {
        return;
      }
      activeInkPointerRef.current = null;
      if (activeInkPointsRef.current && activeInkPointsRef.current.length >= 2) {
        commitWorkspaceInk();
      } else {
        activeInkPointsRef.current = null;
        lastLiveMidRef.current = null;
        clearLiveCanvas();
      }
      finalizeActiveDrag();
      return;
    }
    if (dragPointerIdRef.current !== null && e.pointerId !== dragPointerIdRef.current) {
      return;
    }
    finalizeActiveDrag();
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
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      window.alert('Audio recording is not supported in this browser.');
      return;
    }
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
          const nextAudioNotes: AudioNote[] = [
            ...existingNotes,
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
    } catch {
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
    if (viewportRef.current) {
      viewportRef.current.scrollLeft = 0;
      viewportRef.current.scrollTop = 0;
    }
  };

  const handleDropData = (
    e: React.DragEvent<HTMLDivElement>,
    canvasX: number,
    canvasY: number
  ) => {
    setIsDropActive(false);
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
      e.dataTransfer.types.includes('text/agrasandhani-selection') ||
      e.dataTransfer.types.includes('text/agrasandhani-area') ||
      e.dataTransfer.types.includes('text/plain')
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDropActive) setIsDropActive(true);
    }
  };

  const activeRelationStyle = getRelationStyle(relationLabel);

  return (
    <section className="ws-shell" aria-label="Research Workspace">
      <div className="ws-toolbar">
        <div className="ws-toolbar-group">
          <button
            type="button"
            className="btn btn-primary btn-xs"
            onClick={() => setShowQuickIdeaForm((prev) => !prev)}
          >
            <Plus size={14} />
            <span>Add Note</span>
          </button>
        </div>

        <div className="ws-toolbar-group">
          {viewMode === 'canvas' && totalCards > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={handleArrange}
              title="Arrange all cards sequentially without overlap"
            >
              <LayoutGrid size={13} />
              <span>Arrange</span>
            </button>
          )}
          {detectedInput && (
            <span className="input-mode-badge" aria-live="polite">
              {detectedInput === 'pencil' ? 'Apple Pencil' : 'Hand Touch'}
            </span>
          )}
          <div className="view-toggle" role="group" aria-label="Workspace view">
            <button
              type="button"
              className={`icon-btn ${viewMode === 'canvas' ? 'active' : ''}`}
              onClick={() => setViewMode('canvas')}
              title="Canvas view"
              aria-label="Canvas view"
            >
              <LayoutGrid size={15} />
            </button>
            <button
              type="button"
              className={`icon-btn ${viewMode === 'list' ? 'active' : ''}`}
              onClick={() => setViewMode('list')}
              title="Accessible list view"
              aria-label="List view"
            >
              <List size={15} />
            </button>
          </div>
        </div>
      </div>

      {(connectSourceId || isConnectArming) && (
        <div className="ws-connect-banner" role="status">
          <Link2 size={14} />
          <div className="relation-dropdown">
            <button
              type="button"
              className={`relation-trigger rel-${activeRelationStyle.key}`}
              onClick={() => setRelationMenuOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={relationMenuOpen}
              aria-label="Connection relationship label"
            >
              <span
                className="relation-dot"
                style={{ background: activeRelationStyle.stroke }}
              />
              <span>{relationLabel}</span>
              <span style={{ fontSize: 10 }}>▾</span>
            </button>

            {relationMenuOpen && (
              <div className="relation-menu" role="listbox">
                {DEFAULT_RELATIONS.map((rel) => {
                  const style = getRelationStyle(rel);
                  return (
                    <button
                      key={rel}
                      type="button"
                      role="option"
                      aria-selected={relationLabel === rel}
                      className={`relation-option rel-opt-${style.key} ${
                        relationLabel === rel ? 'active' : ''
                      }`}
                      onClick={() => {
                        setRelationLabel(rel);
                        setRelationMenuOpen(false);
                      }}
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
                  className="relation-option rel-opt-blue"
                  onClick={() => {
                    const custom = window.prompt('Enter custom label:');
                    if (custom && custom.trim()) {
                      setRelationLabel(custom.trim());
                    }
                    setRelationMenuOpen(false);
                  }}
                >
                  <Plus size={13} />
                  <span>Add label…</span>
                </button>
              </div>
            )}
          </div>
          <span>
            {connectSourceId ? (
              <>
                Click a second card to connect with{' '}
                <strong>“{relationLabel}”</strong> (or Esc to cancel)
              </>
            ) : (
              <>
                Click the first card (or drag from any card&apos;s edge dot) to connect
                with <strong>“{relationLabel}”</strong>
              </>
            )}
          </span>
        </div>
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

      {totalCards === 0 ? (
        <div
          className={`empty-state ${isDropActive ? 'ws-drop-active' : ''}`}
          style={{ flex: 1 }}
          onDragOver={handleDragOverSupported}
          onDragLeave={() => setIsDropActive(false)}
          onDrop={(e) => handleDropData(e, 40, 40)}
        >
          <Bookmark size={32} className="empty-icon" />
          <h2>Your Research Workspace is empty</h2>
          <p className="muted-text">
            Select text in the PDF and choose <strong>Send to Workspace</strong>, drag a
            captured area here, or click <strong>Add Note</strong>.
          </p>
        </div>
      ) : viewMode === 'list' ? (
        <div className="ws-list-view">
          {visibleExcerpts.map((ex) => (
            <article key={ex.id} className={`excerpt-card color-stripe-${ex.color}`}>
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
            <article key={idea.id} className={`excerpt-card color-stripe-${idea.color}`}>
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
                  idea.text
                )}
              </p>
              <div className="excerpt-card-actions">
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
        <div className="ws-canvas-wrap">
          <div
            ref={viewportRef}
            className={`ws-canvas-viewport ${isDropActive ? 'ws-drop-active' : ''}`}
            style={{
              touchAction: inkMode
                ? pencilOnly
                  ? 'pan-x pan-y'
                  : 'none'
                : undefined,
            }}
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={handleViewportPointerUp}
            onPointerCancel={handleViewportPointerCancel}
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
            <div style={{ width: 2400 * zoom, height: 1800 * zoom, position: 'relative' }}>
              <div
                className="ws-canvas-stage"
                style={{ transform: `scale(${zoom})` }}
              >
                <svg className="ws-connections-svg" width="2400" height="1800">
                  <defs>
                    <marker
                      id="ss-arrow-green"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#16a34a" />
                    </marker>
                    <marker
                      id="ss-arrow-red"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#dc2626" />
                    </marker>
                    <marker
                      id="ss-arrow-blue"
                      markerWidth="8"
                      markerHeight="8"
                      refX="6"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,0 L8,4 L0,8 Z" fill="#2563eb" />
                    </marker>
                  </defs>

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
                      strokeWidth={stroke.width}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={stroke.points.map((pt) => `${pt.x},${pt.y}`).join(' ')}
                    />
                  ))}
                </svg>

                <canvas
                  ref={liveInkCanvasRef}
                  className="ws-live-ink-canvas"
                  width={2400}
                  height={1800}
                  aria-hidden="true"
                />

                {visibleExcerpts.map((ex) => (
                  <div
                    key={ex.id}
                    ref={setCardRef(ex.id)}
                    data-card-id={ex.id}
                    className={`ws-card ws-excerpt-card excerpt-card color-stripe-${ex.color} ${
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
                    className={`ws-card excerpt-card color-stripe-${idea.color} ${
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
                          idea.text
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
                              updateIdeaCard(idea.id, {
                                comment: commentDraft,
                              } as Partial<IdeaCard>);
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

          <div
            className="floating-right-rail"
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Workspace zoom and ink controls"
          >
            {totalCards >= 2 && (
              <button
                type="button"
                className={`icon-btn ${connectSourceId || isConnectArming ? 'active' : ''}`}
                onClick={() => {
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
            )}

            <button
              type="button"
              className={`icon-btn ${inkMode && !eraserMode ? 'active' : ''}`}
              onClick={() => {
                if (!(inkMode && eraserMode)) {
                  setInkMode((prev) => !prev);
                }
                setEraserMode(false);
              }}
              title="Draw freehand notes on workspace"
            >
              <PenTool size={15} />
            </button>

            <button
              type="button"
              className={`icon-btn ${inkMode && eraserMode ? 'active' : ''}`}
              onClick={() => {
                if (inkMode && eraserMode) {
                  setEraserMode(false);
                  setInkMode(false);
                } else {
                  setInkMode(true);
                  setEraserMode(true);
                }
              }}
              title="Eraser (click or drag over strokes)"
              aria-label="Workspace ink eraser"
            >
              <Eraser size={15} />
            </button>

            <button
              type="button"
              className={`icon-btn ${pencilOnly ? 'active' : ''}`}
              onClick={() => setPencilOnly((prev) => !prev)}
              title={
                pencilOnly
                  ? 'Pencil-only palm rejection ON'
                  : 'Enable Pencil-only palm rejection'
              }
              aria-label="Toggle Apple Pencil palm rejection"
            >
              <span style={{ fontSize: 10, fontWeight: 700 }}>P</span>
            </button>

            {inkMode && (
              <>
                {['#2563eb', '#dc2626', '#16a34a', '#111827'].map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`color-dot ${
                      inkColor === color && !eraserMode ? 'selected' : ''
                    }`}
                    style={{ background: color, width: 16, height: 16 }}
                    onClick={() => {
                      setInkColor(color);
                      setEraserMode(false);
                    }}
                    aria-label={`Ink color ${color}`}
                  />
                ))}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={undoWorkspaceInk}
                  title="Undo last workspace stroke"
                >
                  <Undo2 size={14} />
                </button>
              </>
            )}

            <span className="toolbar-divider" style={{ width: '70%', height: 1 }} />

            <button
              type="button"
              className="icon-btn"
              onClick={() => applyZoom(1.2)}
              title="Zoom in workspace"
            >
              <ZoomIn size={15} />
            </button>
            <span className="text-xs muted-text" style={{ fontSize: 10 }}>
              {zoom * 100 >= 10
                ? `${Math.round(zoom * 100)}%`
                : zoom * 100 >= 1
                  ? `${(zoom * 100).toFixed(1)}%`
                  : `${(zoom * 100).toFixed(2)}%`}
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => applyZoom(1 / 1.2)}
              title="Zoom out workspace"
            >
              <ZoomOut size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setZoom(1);
                if (viewportRef.current) {
                  viewportRef.current.scrollLeft = 0;
                  viewportRef.current.scrollTop = 0;
                }
              }}
              title="Reset view"
            >
              <RotateCcw size={14} />
            </button>
          </div>
        </div>
      )}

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
                  setCommentDraft(ex?.comment ?? '');
                } else {
                  const idea = activeWorkspace.ideas.find(
                    (item) => item.id === longPressCard.id
                  );
                  setEditingCommentId(longPressCard.id);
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
