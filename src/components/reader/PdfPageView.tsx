import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TextLayer, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import { StickyNote } from 'lucide-react';
import type {
  HighlightColor,
  InkStroke,
  NormalizedRect,
  PdfAnnotation,
  Point2D,
  ShapeGeometry,
  ShapeKind,
} from '../../types/agrasandhani';
import {
  drawShapeOnContext,
  getAnnotationColor,
  type CapturedArea,
  type CaptureShapeMode,
  type ReaderTool,
  type TextSelectionInfo,
} from './pdfDrawing';
import {
  attachTouchDrawingGuard,
  classifyPointerInput,
  createPencilTracker,
  drawSmoothInkStroke,
  getSmoothedPressure,
  type PencilTracker,
} from '../../lib/pencilInput';
import { normalizedRectsFromRange } from '../../lib/pdfSelection';

export interface PdfThumbnailProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  isActive: boolean;
  onClick: () => void;
}

export const PdfThumbnail: React.FC<PdfThumbnailProps> = ({
  pdfDoc,
  pageNumber,
  isActive,
  onClick,
}) => {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(pageNumber <= 8);

  useEffect(() => {
    const el = btnRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((entry) => entry.isIntersecting);
        setVisible(intersecting);
      },
      { rootMargin: '320px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!visible) {
      if (canvas && pdfDoc.numPages > 20) {
        canvas.width = 0;
        canvas.height = 0;
      }
      return;
    }
    let cancelled = false;
    let renderTask: RenderTask | null = null;

    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 0.22 });
        const target = canvasRef.current;
        if (!target) return;
        target.width = viewport.width;
        target.height = viewport.height;
        const ctx = target.getContext('2d');
        if (!ctx) return;
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch {
        // Ignore cancelled thumbnail render
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [visible, pdfDoc, pageNumber]);

  return (
    <button
      ref={btnRef}
      type="button"
      className={`thumb-item ${isActive ? 'active' : ''}`}
      onClick={onClick}
      aria-label={`Go to page ${pageNumber}`}
    >
      <canvas ref={canvasRef} className="thumb-canvas" />
      <span className="thumb-label">p. {pageNumber}</span>
    </button>
  );
};

export interface PdfPageViewProps {
  pdfDoc: PDFDocumentProxy;
  documentId: string;
  pageNumber: number;
  scale: number;
  referenceWidth: number;
  annotations: PdfAnnotation[];
  selectedAnnotationId: string | null;
  searchQuery: string;
  isSearchActivePage: boolean;
  pulsingAnnotationId: string | null;
  highlightedRects?: NormalizedRect[];
  highlightedText?: string | null;
  activeTool: ReaderTool;
  activeStrokeColor: string;
  activeStrokeWidth: number;
  activeColorId: HighlightColor;
  pageText: string;
  isScannedDoc?: boolean;
  totalPages?: number;
  pencilOnly?: boolean;
  markupMode?: 'popover' | 'highlight' | 'underline';
  pinchActiveRef?: React.MutableRefObject<boolean>;
  inputTracker?: PencilTracker;
  onDetectInput?: (kind: 'pencil' | 'hand') => void;
  onPageTextExtracted?: (pageNumber: number, text: string) => void;
  capturedArea: CapturedArea | null;
  captureShapeMode: CaptureShapeMode;
  onChangeCapturedArea: (area: CapturedArea | null) => void;
  onCreateCapturedArea: (area: CapturedArea) => void;
  onSendCapturedArea: (area: CapturedArea) => void;
  onFinishInkStroke: (pageNumber: number, stroke: InkStroke) => void;
  onFinishShape: (pageNumber: number, shape: ShapeGeometry) => void;
  onPlaceTextNote: (pageNumber: number, x: number, y: number) => void;
  onSelectAnnotation: (ann: PdfAnnotation, x: number, y: number) => void;
  onMoveAnnotation: (ann: PdfAnnotation, dx: number, dy: number) => void;
  onEraseAnnotation: (annotationId: string) => void;
  onSelectText: (selection: TextSelectionInfo) => void;
  onQuickMarkup?: (selection: TextSelectionInfo, type: 'highlight' | 'underline') => void;
  registerPageRef: (pageNumber: number, el: HTMLDivElement | null) => void;
}

type ResizeDirection = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface CaptureDragState {
  mode: 'move' | ResizeDirection;
  startX: number;
  startY: number;
  orig: CapturedArea;
}

interface MoveDragState {
  ann: PdfAnnotation;
  startX: number;
  startY: number;
  lastDx: number;
  lastDy: number;
}

interface PillDragState {
  startX: number;
  startY: number;
  x: number;
  y: number;
  moved: boolean;
  overTarget: 'workspace' | 'notes' | null;
}

function isShapeTool(tool: ReaderTool): tool is ShapeKind {
  return (
    tool === 'rect' ||
    tool === 'ellipse' ||
    tool === 'triangle' ||
    tool === 'arrow' ||
    tool === 'line'
  );
}

const RESIZE_DIRECTIONS: ResizeDirection[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
];

export const PdfPageView: React.FC<PdfPageViewProps> = ({
  pdfDoc,
  documentId,
  pageNumber,
  scale,
  referenceWidth,
  annotations,
  selectedAnnotationId,
  searchQuery,
  isSearchActivePage,
  pulsingAnnotationId,
  highlightedRects,
  highlightedText,
  activeTool,
  activeStrokeColor,
  activeStrokeWidth,
  activeColorId,
  pageText,
  isScannedDoc = false,
  totalPages = 1,
  pencilOnly = false,
  markupMode = 'popover',
  pinchActiveRef,
  inputTracker,
  onDetectInput,
  onPageTextExtracted,
  capturedArea,
  captureShapeMode,
  onChangeCapturedArea,
  onCreateCapturedArea,
  onSendCapturedArea,
  onFinishInkStroke,
  onFinishShape,
  onPlaceTextNote,
  onSelectAnnotation,
  onMoveAnnotation,
  onEraseAnnotation,
  onSelectText,
  onQuickMarkup,
  registerPageRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pdfCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [pageSize, setPageSize] = useState({ width: 612, height: 792 });
  const [isVisible, setIsVisible] = useState(pageNumber <= 3);
  const [hasSelectableText, setHasSelectableText] = useState(!isScannedDoc);

  const inkPointsRef = useRef<Point2D[] | null>(null);
  const isErasingRef = useRef(false);
  const shapeDraftRef = useRef<ShapeGeometry | null>(null);
  const areaDraftRef = useRef<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const freehandAreaRef = useRef<Point2D[] | null>(null);
  const captureDragRef = useRef<CaptureDragState | null>(null);
  const moveDragRef = useRef<MoveDragState | null>(null);
  const activeStrokePointerRef = useRef<{
    id: number;
    type: string;
    startedAt: number;
  } | null>(null);
  const fallbackTrackerRef = useRef<PencilTracker | null>(null);
  const tracker =
    inputTracker ?? (fallbackTrackerRef.current ??= createPencilTracker());
  const isOverlayInteractiveRef = useRef(false);
  const pencilOnlyRef = useRef(pencilOnly);
  pencilOnlyRef.current = pencilOnly;
  const lastSmoothMidRef = useRef<{ x: number; y: number } | null>(null);
  const [pillDrag, setPillDrag] = useState<PillDragState | null>(null);
  const pillDragRef = useRef<PillDragState | null>(null);
  const pillGhostRef = useRef<HTMLDivElement | null>(null);
  const penHighlightDragRef = useRef<{
    pointerId: number;
    anchorNode: Node;
    anchorOffset: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const intersecting = entries.some((entry) => entry.isIntersecting);
        if (intersecting) {
          setIsVisible(true);
        } else if (totalPages > 15) {
          setIsVisible(false);
        }
      },
      { rootMargin: totalPages > 15 ? '1100px 0px' : '500px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [totalPages]);

  useEffect(() => {
    if (!isVisible) {
      if (totalPages > 15) {
        const canvas = pdfCanvasRef.current;
        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }
        const inkCanvas = inkCanvasRef.current;
        if (inkCanvas) {
          inkCanvas.width = 0;
          inkCanvas.height = 0;
        }
        if (textLayerRef.current) {
          textLayerRef.current.innerHTML = '';
        }
      }
      return;
    }
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayerInstance: TextLayer | null = null;

    void (async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const effectiveScale =
          referenceWidth && baseViewport.width > 0
            ? scale * (referenceWidth / baseViewport.width)
            : scale;
        const viewport = page.getViewport({ scale: effectiveScale });
        setPageSize({ width: viewport.width, height: viewport.height });

        const canvas = pdfCanvasRef.current;
        const textLayerEl = textLayerRef.current;
        if (!canvas || !textLayerEl) return;

        // P2: Crisp 2x DPR when memory budget allows (<= 20 pages), 1.75x on large PDFs
        const maxDpr = totalPages <= 20 ? 2 : 1.75;
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
        if (cancelled) return;

        try {
          textLayerEl.innerHTML = '';
          textLayerEl.style.setProperty('--scale-factor', String(effectiveScale));
          const textContent = await page.getTextContent();
          if (cancelled) return;
          const extracted = textContent.items
            .map((item) => ('str' in item ? item.str : ''))
            .join(' ');
          setHasSelectableText(extracted.trim().length > 0);
          onPageTextExtracted?.(pageNumber, extracted);
          textLayerInstance = new TextLayer({
            textContentSource: textContent,
            container: textLayerEl,
            viewport,
          });
          await textLayerInstance.render();
          if (!cancelled && searchQuery.trim()) {
            const q = searchQuery.trim().toLowerCase();
            textLayerEl.querySelectorAll('span').forEach((span) => {
              if (span.textContent?.toLowerCase().includes(q)) {
                span.classList.add(
                  isSearchActivePage ? 'pdf-search-hit-active' : 'pdf-search-hit'
                );
              }
            });
          }
        } catch {
          // Ignore text layer errors on image-only/cancelled pages
        }
      } catch {
        // Ignore cancelled page render
      }
    })();

    return () => {
      cancelled = true;
      renderTask?.cancel();
      try {
        textLayerInstance?.cancel();
      } catch {
        // Ignore
      }
    };
  }, [
    isVisible,
    pdfDoc,
    pageNumber,
    scale,
    referenceWidth,
    searchQuery,
    isSearchActivePage,
    totalPages,
    onPageTextExtracted,
  ]);

  useEffect(() => {
    const textLayerEl = textLayerRef.current;
    if (!textLayerEl) return;
    const spans = textLayerEl.querySelectorAll('span');
    if (!highlightedText || (highlightedRects && highlightedRects.length > 0)) {
      spans.forEach((span) => span.classList.remove('pdf-jump-hit'));
      return;
    }
    const needle = highlightedText.toLowerCase().slice(0, 48).trim();
    if (needle) {
      spans.forEach((span) => {
        const spanText = span.textContent?.trim().toLowerCase() ?? '';
        if (
          spanText.length > 2 &&
          (needle.includes(spanText) || spanText.includes(needle.slice(0, 16)))
        ) {
          span.classList.add('pdf-jump-hit');
        } else {
          span.classList.remove('pdf-jump-hit');
        }
      });
    }
  }, [highlightedText, highlightedRects]);

  const renderOverlay = useCallback(
    (
      draftShape?: ShapeGeometry | null,
      moveOffset?: { id: string; dx: number; dy: number }
    ) => {
      const canvas = inkCanvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.round(pageSize.width * dpr));
      const targetH = Math.max(1, Math.round(pageSize.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      canvas.style.width = `${pageSize.width}px`;
      canvas.style.height = `${pageSize.height}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, pageSize.width, pageSize.height);

      for (const ann of annotations) {
        const dx = moveOffset?.id === ann.id ? moveOffset.dx : 0;
        const dy = moveOffset?.id === ann.id ? moveOffset.dy : 0;
        const color = getAnnotationColor(ann);
        const lineWidth = ann.strokeWidth ?? 2.5;

        if (ann.annotationType === 'shape' && ann.position.shape) {
          const shape = ann.position.shape;
          drawShapeOnContext(
            ctx,
            {
              ...shape,
              x1: shape.x1 + dx,
              y1: shape.y1 + dy,
              x2: shape.x2 + dx,
              y2: shape.y2 + dy,
            },
            pageSize.width,
            pageSize.height,
            color,
            lineWidth
          );
          if (selectedAnnotationId === ann.id) {
            ctx.save();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 1.5;
            const bx = Math.min(shape.x1 + dx, shape.x2 + dx) * pageSize.width - 4;
            const by = Math.min(shape.y1 + dy, shape.y2 + dy) * pageSize.height - 4;
            const bw = Math.abs(shape.x2 - shape.x1) * pageSize.width + 8;
            const bh = Math.abs(shape.y2 - shape.y1) * pageSize.height + 8;
            ctx.strokeRect(bx, by, bw, bh);
            ctx.restore();
          }
        } else if (ann.annotationType === 'ink') {
          for (const stroke of ann.position.inkStrokes ?? []) {
            if (stroke.points.length === 0) continue;
            drawSmoothInkStroke(
              ctx,
              stroke.points,
              stroke.color || color,
              stroke.width || lineWidth,
              pageSize.width,
              pageSize.height,
              dx,
              dy
            );
          }
        }
      }

      if (draftShape) {
        drawShapeOnContext(
          ctx,
          draftShape,
          pageSize.width,
          pageSize.height,
          activeStrokeColor,
          activeStrokeWidth
        );
      }
    },
    [
      annotations,
      pageSize,
      selectedAnnotationId,
      activeStrokeColor,
      activeStrokeWidth,
    ]
  );

  useEffect(() => {
    renderOverlay();
  }, [renderOverlay]);

  useEffect(() => {
    return attachTouchDrawingGuard(
      inkCanvasRef.current,
      () => isOverlayInteractiveRef.current && !pinchActiveRef?.current,
      () => pencilOnlyRef.current,
      tracker
    );
  }, [tracker, pinchActiveRef]);

  const hitTestAnnotation = (nx: number, ny: number): PdfAnnotation | null => {
    for (let i = annotations.length - 1; i >= 0; i--) {
      const ann = annotations[i];
      if (ann.annotationType === 'shape' && ann.position.shape) {
        const s = ann.position.shape;
        const minX = Math.min(s.x1, s.x2) - 0.02;
        const maxX = Math.max(s.x1, s.x2) + 0.02;
        const minY = Math.min(s.y1, s.y2) - 0.02;
        const maxY = Math.max(s.y1, s.y2) + 0.02;
        if (nx >= minX && nx <= maxX && ny >= minY && ny <= maxY) {
          return ann;
        }
      } else if (ann.annotationType === 'ink') {
        for (const stroke of ann.position.inkStrokes ?? []) {
          if (stroke.points.some((pt) => Math.hypot(pt.x - nx, pt.y - ny) < 0.03)) {
            return ann;
          }
        }
      } else if (ann.annotationType === 'text-note' && ann.position.rects[0]) {
        const r = ann.position.rects[0];
        if (
          nx >= r.x &&
          nx <= r.x + Math.max(r.width, 0.22) &&
          ny >= r.y &&
          ny <= r.y + Math.max(r.height, 0.05)
        ) {
          return ann;
        }
      } else if (
        (ann.annotationType === 'highlight' || ann.annotationType === 'underline') &&
        ann.position.rects.some(
          (r) => nx >= r.x && nx <= r.x + r.width && ny >= r.y && ny <= r.y + r.height
        )
      ) {
        return ann;
      }
    }
    return null;
  };

  const handleInkPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchActiveRef?.current) return;
    e.stopPropagation();
    const detected = tracker.markDown(e.nativeEvent);
    if (detected === 'pencil' || detected === 'hand') {
      onDetectInput?.(detected);
    }
    if (tracker.shouldIgnoreTouch(e.nativeEvent, pencilOnly)) return;

    const currentLock = activeStrokePointerRef.current;
    if (currentLock && currentLock.id !== e.pointerId) {
      // If a palm/touch briefly beat the Apple Pencil to the screen, preempt it smoothly for the Pencil
      const canPreemptTouch =
        e.pointerType === 'pen' &&
        currentLock.type === 'touch' &&
        Date.now() - currentLock.startedAt < 350;
      if (!canPreemptTouch) {
        return;
      }
      inkPointsRef.current = null;
      lastSmoothMidRef.current = null;
      shapeDraftRef.current = null;
      areaDraftRef.current = null;
      freehandAreaRef.current = null;
      isErasingRef.current = false;
      moveDragRef.current = null;
      renderOverlay();
    }

    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));

    if (activeTool === 'eraser') {
      activeStrokePointerRef.current = {
        id: e.pointerId,
        type: e.pointerType,
        startedAt: Date.now(),
      };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic pointers
      }
      isErasingRef.current = true;
      const hit = hitTestAnnotation(nx, ny);
      if (hit) onEraseAnnotation(hit.id);
      return;
    }

    if (activeTool === 'text-note') {
      onPlaceTextNote(pageNumber, nx, ny);
      return;
    }

    if (activeTool === 'move') {
      const hit = hitTestAnnotation(nx, ny);
      if (hit) {
        activeStrokePointerRef.current = {
          id: e.pointerId,
          type: e.pointerType,
          startedAt: Date.now(),
        };
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        moveDragRef.current = {
          ann: hit,
          startX: nx,
          startY: ny,
          lastDx: 0,
          lastDy: 0,
        };
        onSelectAnnotation(hit, e.clientX, e.clientY);
      }
      return;
    }

    if (activeTool === 'ink') {
      activeStrokePointerRef.current = {
        id: e.pointerId,
        type: e.pointerType,
        startedAt: Date.now(),
      };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      const p0 = getSmoothedPressure(e.pressure, undefined, e.pointerType);
      inkPointsRef.current = [
        {
          x: nx,
          y: ny,
          p: p0,
          tiltX: e.pointerType === 'pen' ? e.tiltX : undefined,
          tiltY: e.pointerType === 'pen' ? e.tiltY : undefined,
        },
      ];
      lastSmoothMidRef.current = { x: nx * pageSize.width, y: ny * pageSize.height };
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = activeStrokeColor;
        const r = Math.max(0.8, activeStrokeWidth * (p0 !== undefined ? 0.45 + p0 * 0.9 : 0.5)) * 0.5;
        ctx.beginPath();
        ctx.arc(nx * pageSize.width, ny * pageSize.height, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    if (
      activeTool === 'capture-area' ||
      (activeTool === 'text-select' && isScannedFallback)
    ) {
      activeStrokePointerRef.current = {
        id: e.pointerId,
        type: e.pointerType,
        startedAt: Date.now(),
      };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      if (activeTool === 'capture-area' && captureShapeMode === 'freehand') {
        freehandAreaRef.current = [{ x: nx, y: ny }];
      } else {
        areaDraftRef.current = { x1: nx, y1: ny, x2: nx, y2: ny };
      }
      return;
    }

    if (isShapeTool(activeTool)) {
      activeStrokePointerRef.current = {
        id: e.pointerId,
        type: e.pointerType,
        startedAt: Date.now(),
      };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      shapeDraftRef.current = {
        kind: activeTool,
        x1: nx,
        y1: ny,
        x2: nx,
        y2: ny,
      };
    }
  };

  const handleInkPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pinchActiveRef?.current) {
      if (activeStrokePointerRef.current || inkPointsRef.current || shapeDraftRef.current || moveDragRef.current) {
        activeStrokePointerRef.current = null;
        inkPointsRef.current = null;
        shapeDraftRef.current = null;
        moveDragRef.current = null;
        areaDraftRef.current = null;
        freehandAreaRef.current = null;
        lastSmoothMidRef.current = null;
        renderOverlay();
      }
      return;
    }
    if (activeStrokePointerRef.current) {
      if (
        e.pointerId !== activeStrokePointerRef.current.id ||
        e.pointerType !== activeStrokePointerRef.current.type
      ) {
        return;
      }
    } else if (tracker.shouldIgnoreTouch(e.nativeEvent, pencilOnly)) {
      return;
    }
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));

    if (activeTool === 'eraser' && isErasingRef.current) {
      const hit = hitTestAnnotation(nx, ny);
      if (hit) onEraseAnnotation(hit.id);
      return;
    }

    if (moveDragRef.current) {
      const dx = nx - moveDragRef.current.startX;
      const dy = ny - moveDragRef.current.startY;
      moveDragRef.current.lastDx = dx;
      moveDragRef.current.lastDy = dy;
      renderOverlay(null, { id: moveDragRef.current.ann.id, dx, dy });
      return;
    }

    if (activeTool === 'ink' && inkPointsRef.current) {
      const pts = inkPointsRef.current;
      const coalesced =
        typeof e.nativeEvent.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : [e.nativeEvent];
      const samples = coalesced.length > 0 ? coalesced : [e.nativeEvent];
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (ctx) {
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.strokeStyle = activeStrokeColor;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
      }

      for (const sample of samples) {
        const sx = Math.min(1, Math.max(0, (sample.clientX - rect.left) / rect.width));
        const sy = Math.min(1, Math.max(0, (sample.clientY - rect.top) / rect.height));
        const prev = pts[pts.length - 1];
        if (
          prev &&
          Math.hypot((sx - prev.x) * pageSize.width, (sy - prev.y) * pageSize.height) < 0.35
        ) {
          continue;
        }
        const pressure = getSmoothedPressure(
          sample.pressure,
          prev?.p,
          sample.pointerType
        );
        pts.push({
          x: sx,
          y: sy,
          p: pressure,
          tiltX: sample.pointerType === 'pen' ? sample.tiltX : undefined,
          tiltY: sample.pointerType === 'pen' ? sample.tiltY : undefined,
        });

        if (ctx && prev) {
          const prevPxX = prev.x * pageSize.width;
          const prevPxY = prev.y * pageSize.height;
          const curPxX = sx * pageSize.width;
          const curPxY = sy * pageSize.height;
          const midX = (prevPxX + curPxX) * 0.5;
          const midY = (prevPxY + curPxY) * 0.5;
          const startMid = lastSmoothMidRef.current ?? { x: prevPxX, y: prevPxY };

          const avgP =
            pressure !== undefined
              ? ((prev.p ?? pressure) + pressure) * 0.5
              : undefined;
          ctx.beginPath();
          ctx.lineWidth =
            avgP !== undefined
              ? Math.max(0.8, activeStrokeWidth * (0.45 + avgP * 0.95))
              : activeStrokeWidth;
          ctx.globalAlpha = avgP !== undefined ? Math.min(1, 0.78 + avgP * 0.22) : 1;
          ctx.moveTo(startMid.x, startMid.y);
          ctx.quadraticCurveTo(prevPxX, prevPxY, midX, midY);
          ctx.stroke();

          lastSmoothMidRef.current = { x: midX, y: midY };
        }
      }

      if (ctx) {
        ctx.restore();
      }
      return;
    }

    if (freehandAreaRef.current) {
      freehandAreaRef.current.push({ x: nx, y: ny });
      renderOverlay();
      const overlayCanvas = inkCanvasRef.current;
      const ctx = overlayCanvas?.getContext('2d');
      const pts = freehandAreaRef.current;
      if (overlayCanvas && ctx && pts.length >= 2) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.beginPath();
        ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.moveTo(pts[0].x * pageSize.width, pts[0].y * pageSize.height);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x * pageSize.width, pts[i].y * pageSize.height);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    if (areaDraftRef.current) {
      areaDraftRef.current = { ...areaDraftRef.current, x2: nx, y2: ny };
      renderOverlay();
      const overlayCanvas = inkCanvasRef.current;
      const ctx = overlayCanvas?.getContext('2d');
      if (overlayCanvas && ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const draft = areaDraftRef.current;
        const gx = Math.min(draft.x1, draft.x2) * pageSize.width;
        const gy = Math.min(draft.y1, draft.y2) * pageSize.height;
        const gw = Math.abs(draft.x2 - draft.x1) * pageSize.width;
        const gh = Math.abs(draft.y2 - draft.y1) * pageSize.height;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        const mode: CaptureShapeMode =
          activeTool === 'capture-area' ? captureShapeMode : 'rect';
        if (mode === 'ellipse') {
          ctx.beginPath();
          ctx.ellipse(
            gx + gw / 2,
            gy + gh / 2,
            Math.max(1, gw / 2),
            Math.max(1, gh / 2),
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.stroke();
        } else if (mode === 'triangle') {
          ctx.beginPath();
          ctx.moveTo(gx + gw / 2, gy);
          ctx.lineTo(gx + gw, gy + gh);
          ctx.lineTo(gx, gy + gh);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillRect(gx, gy, gw, gh);
          ctx.strokeRect(gx, gy, gw, gh);
        }
        ctx.restore();
      }
      return;
    }

    if (shapeDraftRef.current) {
      shapeDraftRef.current = { ...shapeDraftRef.current, x2: nx, y2: ny };
      renderOverlay(shapeDraftRef.current);
    }
  };

  const finalizeActiveStroke = () => {
    lastSmoothMidRef.current = null;
    if (isErasingRef.current) {
      isErasingRef.current = false;
      return;
    }

    if (moveDragRef.current) {
      const { ann, lastDx, lastDy } = moveDragRef.current;
      moveDragRef.current = null;
      if (Math.abs(lastDx) > 0.002 || Math.abs(lastDy) > 0.002) {
        onMoveAnnotation(ann, lastDx, lastDy);
      }
      return;
    }

    if (activeTool === 'ink' && inkPointsRef.current) {
      const pts = inkPointsRef.current;
      inkPointsRef.current = null;
      if (pts.length >= 1) {
        const committedPts =
          pts.length === 1
            ? [
                pts[0],
                {
                  ...pts[0],
                  x: Math.min(1, pts[0].x + 0.0005),
                  y: Math.min(1, pts[0].y + 0.0005),
                },
              ]
            : pts;
        onFinishInkStroke(pageNumber, {
          color: activeStrokeColor,
          width: activeStrokeWidth,
          points: committedPts,
        });
      }
      return;
    }

    if (freehandAreaRef.current) {
      const pts = freehandAreaRef.current;
      freehandAreaRef.current = null;
      renderOverlay();
      if (pts.length >= 3) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const pt of pts) {
          if (pt.x < minX) minX = pt.x;
          if (pt.y < minY) minY = pt.y;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.y > maxY) maxY = pt.y;
        }
        const w = maxX - minX;
        const h = maxY - minY;
        if (w > 0.02 && h > 0.02) {
          onCreateCapturedArea({
            pageNumber,
            x: minX,
            y: minY,
            width: w,
            height: h,
            shapeMode: 'freehand',
            points: pts,
          });
        }
      }
      return;
    }

    if (areaDraftRef.current) {
      const draft = areaDraftRef.current;
      areaDraftRef.current = null;
      const w = Math.abs(draft.x2 - draft.x1);
      const h = Math.abs(draft.y2 - draft.y1);
      renderOverlay();
      if (w > 0.02 && h > 0.02) {
        onCreateCapturedArea({
          pageNumber,
          x: Math.min(draft.x1, draft.x2),
          y: Math.min(draft.y1, draft.y2),
          width: w,
          height: h,
          shapeMode: activeTool === 'capture-area' ? captureShapeMode : 'rect',
        });
      }
      return;
    }

    if (shapeDraftRef.current) {
      const draft = shapeDraftRef.current;
      shapeDraftRef.current = null;
      if (Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 0.012) {
        onFinishShape(pageNumber, draft);
      } else {
        renderOverlay();
      }
    }
  };

  const handleInkPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    tracker.markUpOrCancel(e.nativeEvent);
    if (
      !activeStrokePointerRef.current ||
      e.pointerId !== activeStrokePointerRef.current.id ||
      e.pointerType !== activeStrokePointerRef.current.type
    ) {
      return;
    }
    activeStrokePointerRef.current = null;
    finalizeActiveStroke();
  };

  const handleInkPointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    tracker.markUpOrCancel(e.nativeEvent);
    // Ignore pointercancel from resting palms/secondary fingers so they never kill an active Pencil stroke!
    if (
      !activeStrokePointerRef.current ||
      e.pointerId !== activeStrokePointerRef.current.id ||
      e.pointerType !== activeStrokePointerRef.current.type
    ) {
      return;
    }
    activeStrokePointerRef.current = null;
    // Preserve partial ink if Pencil emitted >= 2 points before an OS interruption
    if (activeTool === 'ink' && inkPointsRef.current && inkPointsRef.current.length >= 2) {
      finalizeActiveStroke();
      return;
    }
    lastSmoothMidRef.current = null;
    isErasingRef.current = false;
    moveDragRef.current = null;
    inkPointsRef.current = null;
    freehandAreaRef.current = null;
    areaDraftRef.current = null;
    shapeDraftRef.current = null;
    renderOverlay();
  };

  const caretPositionAt = (
    clientX: number,
    clientY: number
  ): { node: Node; offset: number } | null => {
    const docAny = document as Document & {
      caretRangeFromPoint?: (x: number, y: number) => Range | null;
      caretPositionFromPoint?: (
        x: number,
        y: number
      ) => { offsetNode: Node; offset: number } | null;
    };
    if (typeof docAny.caretRangeFromPoint === 'function') {
      const range = docAny.caretRangeFromPoint(clientX, clientY);
      if (range) {
        return { node: range.startContainer, offset: range.startOffset };
      }
    }
    if (typeof docAny.caretPositionFromPoint === 'function') {
      const pos = docAny.caretPositionFromPoint(clientX, clientY);
      if (pos) {
        return { node: pos.offsetNode, offset: pos.offset };
      }
    }
    return null;
  };

  const buildSelectionInfoFromRange = useCallback(
    (range: Range): TextSelectionInfo | null => {
      const container = containerRef.current;
      const textLayerEl = textLayerRef.current;
      if (!container || !textLayerEl || range.collapsed) return null;
      if (!textLayerEl.contains(range.commonAncestorContainer)) return null;

      const text = range.toString().replace(/\s+/g, ' ').trim();
      if (!text) return null;

      const containerRect = container.getBoundingClientRect();
      const rects = normalizedRectsFromRange(range, containerRect);
      if (rects.length === 0) return null;

      let surroundingContext = text;
      if (pageText) {
        const idx = pageText.toLowerCase().indexOf(text.slice(0, 24).toLowerCase());
        if (idx !== -1) {
          surroundingContext = pageText.slice(
            Math.max(0, idx - 140),
            Math.min(pageText.length, idx + text.length + 140)
          );
        }
      }

      const firstClientRect = Array.from(range.getClientRects()).find(
        (r) => r.width > 2 && r.height > 2
      );
      const anchorX = firstClientRect
        ? firstClientRect.left + firstClientRect.width / 2
        : containerRect.left + (rects[0].x + rects[0].width / 2) * containerRect.width;
      const anchorY = firstClientRect
        ? firstClientRect.top
        : containerRect.top + rects[0].y * containerRect.height;

      return {
        pageNumber,
        text,
        surroundingContext,
        rects,
        anchorX,
        anchorY,
      };
    },
    [pageNumber, pageText]
  );

  const handleTextSelection = useCallback(() => {
    if (activeTool !== 'text-select' || pinchActiveRef?.current) return;
    if (penHighlightDragRef.current) return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
    const info = buildSelectionInfoFromRange(sel.getRangeAt(0));
    if (info) {
      onSelectText(info);
    }
  }, [activeTool, buildSelectionInfoFromRange, onSelectText, pinchActiveRef]);

  // Support iPadOS Apple Pencil text selection handles via selectionchange (popover mode)
  useEffect(() => {
    if (activeTool !== 'text-select') return;
    let timer: number | null = null;
    const onSelectionChange = () => {
      if (pinchActiveRef?.current || penHighlightDragRef.current) return;
      const sel = window.getSelection();
      const textLayerEl = textLayerRef.current;
      if (!sel || sel.isCollapsed || !textLayerEl || sel.rangeCount === 0) return;
      if (!textLayerEl.contains(sel.getRangeAt(0).commonAncestorContainer)) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        handleTextSelection();
      }, 220);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      if (timer) window.clearTimeout(timer);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [activeTool, handleTextSelection, pinchActiveRef]);

  const highlightAnnotations = annotations.filter(
    (ann) =>
      ann.annotationType === 'highlight' ||
      ann.annotationType === 'underline' ||
      ann.annotationType === 'comment'
  );
  const textNoteAnnotations = annotations.filter(
    (ann) => ann.annotationType === 'text-note'
  );

  const isScannedFallback =
    activeTool === 'text-select' && isScannedDoc && !hasSelectableText;
  const isOverlayInteractive = activeTool !== 'text-select' || isScannedFallback;
  isOverlayInteractiveRef.current = isOverlayInteractive;

  const setCustomDragPreview = (dataTransfer: DataTransfer, label: string) => {
    const ghost = document.createElement('div');
    ghost.textContent = label;
    ghost.style.position = 'fixed';
    ghost.style.top = '-9999px';
    ghost.style.left = '-9999px';
    ghost.style.maxWidth = '240px';
    ghost.style.padding = '8px 12px';
    ghost.style.borderRadius = '6px';
    ghost.style.borderLeft = '6px solid #2563eb';
    ghost.style.background = '#ffffff';
    ghost.style.color = '#0f172a';
    ghost.style.fontSize = '12px';
    ghost.style.fontWeight = '600';
    ghost.style.boxShadow = '0 8px 20px rgba(15, 23, 42, 0.22)';
    ghost.style.pointerEvents = 'none';
    document.body.appendChild(ghost);
    dataTransfer.setDragImage(ghost, 20, 16);
    window.requestAnimationFrame(() => ghost.remove());
  };

  return (
    <div
      ref={(el) => {
        containerRef.current = el;
        registerPageRef(pageNumber, el);
      }}
      className="pdf-page-container"
      style={{
        width: pageSize.width,
        height: pageSize.height,
        WebkitUserSelect: 'none',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
      }}
      data-page-number={pageNumber}
      onPointerUp={handleTextSelection}
      onMouseUp={handleTextSelection}
      onTouchEnd={handleTextSelection}
    >
      <canvas ref={pdfCanvasRef} className="pdf-canvas" />

      <div className="pdf-highlight-layer">
        {highlightAnnotations.map((ann) =>
          ann.position.rects.map((r, idx) => (
            <button
              key={`${ann.id}_${idx}`}
              type="button"
              className={`pdf-highlight-box ${
                ann.annotationType === 'underline'
                  ? `ul-${ann.color}`
                  : `hl-${ann.color}`
              } ${pulsingAnnotationId === ann.id ? 'hl-pulse' : ''}`}
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.width * 100}%`,
                height: `${r.height * 100}%`,
                pointerEvents: 'none',
              }}
              aria-hidden="true"
            />
          ))
        )}

        {(highlightedRects ?? [])
          .filter((r) => r.width > 0.002 && r.height > 0.006)
          .map((r, idx) => (
            <div
              key={`jump_hl_${idx}`}
              className="pdf-highlight-box hl-sky-blue hl-pulse"
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.width * 100}%`,
                height: `${r.height * 100}%`,
                pointerEvents: 'none',
              }}
            />
          ))}

        {textNoteAnnotations.map((ann) => {
          const r = ann.position.rects[0];
          if (!r) return null;
          return (
            <button
              key={ann.id}
              type="button"
              className={`pdf-text-note-badge ${
                selectedAnnotationId === ann.id ? 'selected' : ''
              }`}
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                borderColor: getAnnotationColor(ann),
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectAnnotation(ann, e.clientX, e.clientY);
              }}
            >
              <StickyNote size={12} />
              <span>{ann.comment || 'Note'}</span>
            </button>
          );
        })}
      </div>

      <div
        ref={textLayerRef}
        className={`textLayer ${activeTool === 'text-select' && !isScannedFallback ? 'selectable' : ''}`}
        style={{
          pointerEvents: isOverlayInteractive ? 'none' : 'auto',
          WebkitUserSelect:
            activeTool === 'text-select' && !isScannedFallback ? 'text' : 'none',
          userSelect:
            activeTool === 'text-select' && !isScannedFallback ? 'text' : 'none',
          touchAction:
            activeTool === 'text-select' && !isScannedFallback
              ? 'pan-x pan-y'
              : undefined,
        }}
        onPointerDown={(e) => {
          if (
            activeTool !== 'text-select' ||
            markupMode === 'popover' ||
            (e.pointerType !== 'pen' && e.pointerType !== 'mouse')
          ) {
            return;
          }
          const caret = caretPositionAt(e.clientX, e.clientY);
          const textLayerEl = textLayerRef.current;
          if (!caret || !textLayerEl || !textLayerEl.contains(caret.node)) return;
          e.preventDefault();
          penHighlightDragRef.current = {
            pointerId: e.pointerId,
            anchorNode: caret.node,
            anchorOffset: caret.offset,
          };
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.setStart(caret.node, caret.offset);
            range.setEnd(caret.node, caret.offset);
            sel.removeAllRanges();
            sel.addRange(range);
          }
        }}
        onPointerMove={(e) => {
          const drag = penHighlightDragRef.current;
          if (!drag || e.pointerId !== drag.pointerId) return;
          const caret = caretPositionAt(e.clientX, e.clientY);
          const textLayerEl = textLayerRef.current;
          if (!caret || !textLayerEl || !textLayerEl.contains(caret.node)) return;
          const sel = window.getSelection();
          if (!sel) return;
          const range = document.createRange();
          const cmp = drag.anchorNode.compareDocumentPosition(caret.node);
          const forward =
            drag.anchorNode === caret.node
              ? drag.anchorOffset <= caret.offset
              : (cmp & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
          if (forward) {
            range.setStart(drag.anchorNode, drag.anchorOffset);
            range.setEnd(caret.node, caret.offset);
          } else {
            range.setStart(caret.node, caret.offset);
            range.setEnd(drag.anchorNode, drag.anchorOffset);
          }
          sel.removeAllRanges();
          sel.addRange(range);
        }}
        onPointerUp={(e) => {
          const drag = penHighlightDragRef.current;
          if (!drag || e.pointerId !== drag.pointerId) return;
          penHighlightDragRef.current = null;
          e.stopPropagation();
          const sel = window.getSelection();
          if (!sel || sel.rangeCount === 0) return;
          const range = sel.getRangeAt(0);
          if (range.collapsed) {
            const expandable = sel as Selection & {
              modify?: (alter: string, direction: string, granularity: string) => void;
            };
            if (typeof expandable.modify === 'function') {
              try {
                expandable.modify('extend', 'backward', 'word');
                expandable.modify('extend', 'forward', 'word');
              } catch {
                // Ignore word expansion failures
              }
            }
          }
          const activeRange = sel.rangeCount > 0 ? sel.getRangeAt(0) : range;
          const info = buildSelectionInfoFromRange(activeRange);
          if (info) {
            if (onQuickMarkup && (markupMode === 'highlight' || markupMode === 'underline')) {
              onQuickMarkup(info, markupMode);
            } else {
              onSelectText(info);
            }
            sel.removeAllRanges();
          }
        }}
        onPointerCancel={(e) => {
          if (penHighlightDragRef.current?.pointerId === e.pointerId) {
            penHighlightDragRef.current = null;
          }
        }}
        onDragStart={(e) => {
          const sel = window.getSelection();
          const text = sel?.toString().replace(/\s+/g, ' ').trim();
          if (!text) return;
          let rects: NormalizedRect[] = [];
          const container = containerRef.current;
          if (sel && sel.rangeCount > 0 && container) {
            const containerRect = container.getBoundingClientRect();
            rects = Array.from(sel.getRangeAt(0).getClientRects())
              .filter((r) => r.width > 3 && r.height > 8)
              .map((r) => ({
                x: Math.max(0, (r.left - containerRect.left) / containerRect.width),
                y: Math.max(0, (r.top - containerRect.top) / containerRect.height),
                width: Math.min(1, r.width / containerRect.width),
                height: Math.min(1, r.height / containerRect.height),
              }));
          }
          e.dataTransfer.setData(
            'text/agrasandhani-selection',
            JSON.stringify({
              documentId,
              pageNumber,
              text,
              rects,
              color: activeColorId,
            })
          );
          e.dataTransfer.setData('text/plain', text);
          e.dataTransfer.effectAllowed = 'copy';
          setCustomDragPreview(
            e.dataTransfer,
            `p.${pageNumber}: "${text.slice(0, 48)}${text.length > 48 ? '…' : ''}"`
          );
        }}
      />

      <canvas
        ref={inkCanvasRef}
        className={`pdf-ink-canvas ${isOverlayInteractive ? 'ink-active' : ''}`}
        style={{
          touchAction: isOverlayInteractive
            ? pencilOnly
              ? 'pan-x pan-y'
              : 'none'
            : undefined,
        }}
        onPointerDown={handleInkPointerDown}
        onPointerMove={handleInkPointerMove}
        onPointerUp={handleInkPointerUp}
        onPointerCancel={handleInkPointerCancel}
      />

      {capturedArea && capturedArea.pageNumber === pageNumber && (
        <div
          className="capture-area-overlay"
          style={{
            left: `${capturedArea.x * 100}%`,
            top: `${capturedArea.y * 100}%`,
            width: `${capturedArea.width * 100}%`,
            height: `${capturedArea.height * 100}%`,
            borderRadius: capturedArea.shapeMode === 'ellipse' ? '50%' : undefined,
            border:
              capturedArea.shapeMode === 'triangle' ||
              capturedArea.shapeMode === 'freehand'
                ? '1px dashed rgba(37, 99, 235, 0.35)'
                : undefined,
            background:
              capturedArea.shapeMode === 'triangle' ||
              capturedArea.shapeMode === 'freehand'
                ? 'transparent'
                : undefined,
            pointerEvents:
              activeTool === 'capture-area' || isScannedFallback ? 'auto' : 'none',
          }}
          onPointerDown={(e) => {
            if (activeTool !== 'capture-area' && !isScannedFallback) return;
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            const rect = containerRef.current?.getBoundingClientRect();
            if (!rect) return;
            captureDragRef.current = {
              mode: 'move',
              startX: (e.clientX - rect.left) / rect.width,
              startY: (e.clientY - rect.top) / rect.height,
              orig: { ...capturedArea },
            };
          }}
          onPointerMove={(e) => {
            const drag = captureDragRef.current;
            const rect = containerRef.current?.getBoundingClientRect();
            if (!drag || !rect) return;
            e.stopPropagation();
            const nx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            const ny = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
            const dx = nx - drag.startX;
            const dy = ny - drag.startY;
            const orig = drag.orig;

            let { x, y, width, height } = orig;
            if (drag.mode === 'move') {
              x = Math.min(1 - width, Math.max(0, orig.x + dx));
              y = Math.min(1 - height, Math.max(0, orig.y + dy));
            } else {
              if (drag.mode.includes('w')) {
                const nextX = Math.min(orig.x + orig.width - 0.03, Math.max(0, orig.x + dx));
                width = orig.x + orig.width - nextX;
                x = nextX;
              }
              if (drag.mode.includes('e')) {
                width = Math.min(1 - orig.x, Math.max(0.03, orig.width + dx));
              }
              if (drag.mode.includes('n')) {
                const nextY = Math.min(orig.y + orig.height - 0.03, Math.max(0, orig.y + dy));
                height = orig.y + orig.height - nextY;
                y = nextY;
              }
              if (drag.mode.includes('s')) {
                height = Math.min(1 - orig.y, Math.max(0.03, orig.height + dy));
              }
            }

            onChangeCapturedArea({
              ...capturedArea,
              pageNumber,
              x,
              y,
              width,
              height,
            });
          }}
          onPointerUp={() => {
            captureDragRef.current = null;
          }}
        >
          {(capturedArea.shapeMode === 'triangle' ||
            (capturedArea.shapeMode === 'freehand' &&
              capturedArea.points &&
              capturedArea.points.length >= 3)) && (
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                pointerEvents: 'none',
              }}
            >
              {capturedArea.shapeMode === 'triangle' ? (
                <polygon
                  points="50,0 100,100 0,100"
                  fill="rgba(37, 99, 235, 0.1)"
                  stroke="#2563eb"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              ) : (
                <polygon
                  points={(capturedArea.points ?? [])
                    .map(
                      (pt) =>
                        `${((pt.x - capturedArea.x) / Math.max(0.001, capturedArea.width)) * 100},${((pt.y - capturedArea.y) / Math.max(0.001, capturedArea.height)) * 100}`
                    )
                    .join(' ')}
                  fill="rgba(37, 99, 235, 0.1)"
                  stroke="#2563eb"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
          )}

          {(activeTool === 'capture-area' || isScannedFallback) &&
            RESIZE_DIRECTIONS.map((dir) => (
              <span
                key={dir}
                className={`capture-handle handle-${dir}`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                  const rect = containerRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  captureDragRef.current = {
                    mode: dir,
                    startX: (e.clientX - rect.left) / rect.width,
                    startY: (e.clientY - rect.top) / rect.height,
                    orig: { ...capturedArea },
                  };
                }}
              />
            ))}

          <div
            className="capture-drag-pill"
            role="button"
            tabIndex={0}
            aria-label="Drag selection to Workspace or press Enter to send to Workspace"
            style={{
              pointerEvents: 'auto',
              touchAction: 'none',
              top: capturedArea.y < 0.08 ? 6 : -48,
            }}
            onPointerDown={(e) => {
              const kind = classifyPointerInput(e.nativeEvent);
              if (kind === 'palm') return;
              if (kind === 'pencil' || kind === 'hand') onDetectInput?.(kind);
              e.stopPropagation();
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // Ignore
              }
              const initial: PillDragState = {
                startX: e.clientX,
                startY: e.clientY,
                x: e.clientX,
                y: e.clientY,
                moved: false,
                overTarget: null,
              };
              pillDragRef.current = initial;
              setPillDrag(initial);
            }}
            onPointerMove={(e) => {
              const cur = pillDragRef.current;
              if (!cur) return;
              e.stopPropagation();
              const moved =
                cur.moved || Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY) > 5;
              cur.x = e.clientX;
              cur.y = e.clientY;
              if (pillGhostRef.current) {
                pillGhostRef.current.style.transform = `translate3d(${e.clientX + 14}px, ${e.clientY + 14}px, 0)`;
              }
              const el = document.elementFromPoint(e.clientX, e.clientY);
              const overWorkspace = Boolean(
                el?.closest('.ws-canvas-viewport, .ws-shell .empty-state')
              );
              const overNotes = Boolean(el?.closest('.notes-editor-shell'));
              const overTarget: 'workspace' | 'notes' | null = overWorkspace
                ? 'workspace'
                : overNotes
                  ? 'notes'
                  : null;

              if (moved !== cur.moved || overTarget !== cur.overTarget) {
                document
                  .querySelectorAll('.ws-drop-active')
                  .forEach((node) => node.classList.remove('ws-drop-active'));
                if (overWorkspace) {
                  el?.closest('.ws-canvas-viewport, .ws-shell .empty-state')?.classList.add(
                    'ws-drop-active'
                  );
                } else if (overNotes) {
                  el?.closest('.notes-editor-shell')?.classList.add('ws-drop-active');
                }
                cur.moved = moved;
                cur.overTarget = overTarget;
                setPillDrag({ ...cur });
              }
            }}
            onPointerUp={(e) => {
              const cur = pillDragRef.current;
              if (!cur) return;
              pillDragRef.current = null;
              e.stopPropagation();
              document
                .querySelectorAll('.ws-drop-active')
                .forEach((node) => node.classList.remove('ws-drop-active'));

              const { moved, overTarget } = cur;
              setPillDrag(null);

              if (!moved) {
                onSendCapturedArea(capturedArea);
                return;
              }

              if (overTarget === 'workspace') {
                const el = document.elementFromPoint(e.clientX, e.clientY);
                const viewportEl = el?.closest('.ws-canvas-viewport');
                let canvasX = 40;
                let canvasY = 40;
                if (viewportEl) {
                  const vpRect = viewportEl.getBoundingClientRect();
                  const stageEl = viewportEl.querySelector<HTMLElement>('.ws-canvas-stage');
                  const match = stageEl?.style.transform.match(/scale\(([^)]+)\)/);
                  const zoom = (match && Number(match[1])) || 1;
                  canvasX = Math.max(
                    12,
                    Math.round((e.clientX - vpRect.left + viewportEl.scrollLeft) / zoom - 140)
                  );
                  canvasY = Math.max(
                    12,
                    Math.round((e.clientY - vpRect.top + viewportEl.scrollTop) / zoom - 40)
                  );
                }
                window.dispatchEvent(
                  new CustomEvent('agrasandhani:drop-area', {
                    detail: { canvasX, canvasY, area: capturedArea },
                  })
                );
              } else if (overTarget === 'notes') {
                window.dispatchEvent(
                  new CustomEvent('agrasandhani:drop-area-to-note', {
                    detail: { area: capturedArea },
                  })
                );
              }
            }}
            onPointerCancel={() => {
              pillDragRef.current = null;
              document
                .querySelectorAll('.ws-drop-active')
                .forEach((node) => node.classList.remove('ws-drop-active'));
              setPillDrag(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onSendCapturedArea(capturedArea);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                onChangeCapturedArea(null);
              }
            }}
            title="Drag and drop smoothly onto Workspace (or click to send)"
          >
            ⋮⋮ Drag to Workspace
          </div>

          {pillDrag?.moved && (
            <div
              ref={pillGhostRef}
              className="capture-floating-ghost"
              style={{
                transform: `translate3d(${pillDrag.x + 14}px, ${pillDrag.y + 14}px, 0)`,
              }}
            >
              <strong>Captured Region · Page {pageNumber}</strong>
              <span className="capture-ghost-hint">
                {pillDrag.overTarget === 'workspace'
                  ? 'Release to drop in Workspace'
                  : 'Drag over Workspace'}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="pdf-page-footer">Page {pageNumber}</div>
    </div>
  );
};
