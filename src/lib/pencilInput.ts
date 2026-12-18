import type { InkStyle, Point2D } from '../types/agrasandhani';

export type DetectedInputKind = 'pencil' | 'hand' | 'palm' | 'mouse';

/**
 * Heuristic for broad palm/wrist contact on iPadOS WebKit PointerEvents.
 * Apple Pencil reports `pointerType === 'pen'`; fingertips are typically <= 14px,
 * whereas resting palms commonly report contact width or height >= 18px.
 */
export function isLikelyPalmTouch(
  e: Pick<PointerEvent, 'pointerType' | 'width' | 'height'>
): boolean {
  if (e.pointerType !== 'touch') return false;
  const w = Number.isFinite(e.width) ? e.width : 0;
  const h = Number.isFinite(e.height) ? e.height : 0;
  return w >= 18 || h >= 18;
}

export function classifyPointerInput(
  e: Pick<PointerEvent, 'pointerType' | 'width' | 'height'>
): DetectedInputKind {
  if (e.pointerType === 'pen') return 'pencil';
  if (e.pointerType === 'touch') {
    return isLikelyPalmTouch(e) ? 'palm' : 'hand';
  }
  return 'mouse';
}

export interface PencilTracker {
  markDown: (e: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'width' | 'height'>) => DetectedInputKind;
  markUpOrCancel: (e: Pick<PointerEvent, 'pointerId' | 'pointerType'>) => void;
  isPenActive: () => boolean;
  getLastPenTime: () => number;
  shouldIgnoreTouch: (
    e: Pick<PointerEvent, 'pointerType' | 'width' | 'height'>,
    pencilOnly: boolean,
    recentGraceMs?: number
  ) => boolean;
}

/**
 * Creates a pane-scoped input tracker so PDF Reader, Workspace Canvas, and Note Editor
 * remain 100% independent of touches or Apple Pencil activity in sibling panes.
 */
export function createPencilTracker(): PencilTracker {
  const activePenIds = new Set<number>();
  let lastPenTime = 0;

  return {
    markDown(e) {
      const kind = classifyPointerInput(e);
      if (kind === 'pencil') {
        activePenIds.add(e.pointerId);
        lastPenTime = Date.now();
      }
      return kind;
    },
    markUpOrCancel(e) {
      if (e.pointerType === 'pen') {
        activePenIds.delete(e.pointerId);
        lastPenTime = Date.now();
      }
    },
    isPenActive() {
      return activePenIds.size > 0;
    },
    getLastPenTime() {
      return lastPenTime;
    },
    shouldIgnoreTouch(e, pencilOnly, recentGraceMs = 220) {
      if (e.pointerType !== 'touch') return false;
      if (pencilOnly) return true;
      if (activePenIds.size > 0) return true;
      if (lastPenTime > 0 && Date.now() - lastPenTime < recentGraceMs) {
        return true;
      }
      return isLikelyPalmTouch(e);
    },
  };
}

// Default module tracker retained for standalone helper calls/unit tests
const defaultTracker = createPencilTracker();

export function markPointerDown(
  e: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'width' | 'height'>
): DetectedInputKind {
  return defaultTracker.markDown(e);
}

export function markPointerUpOrCancel(
  e: Pick<PointerEvent, 'pointerId' | 'pointerType'>
): void {
  defaultTracker.markUpOrCancel(e);
}

export function isPenActiveNow(): boolean {
  return defaultTracker.isPenActive();
}

export function getLastPenTime(): number {
  return defaultTracker.getLastPenTime();
}

export function shouldIgnoreTouchForPencil(
  e: Pick<PointerEvent, 'pointerType' | 'width' | 'height'>,
  pencilOnly: boolean,
  recentGraceMs = 220
): boolean {
  return defaultTracker.shouldIgnoreTouch(e, pencilOnly, recentGraceMs);
}

export interface PencilTapSample {
  pointerId: number;
  x: number;
  y: number;
  now: number;
}

export interface PencilDoubleTapDetector {
  /** Returns true when this pen-down completes a double tap (consume the stroke). */
  onDown: (sample: PencilTapSample) => boolean;
  onUp: (sample: PencilTapSample) => void;
  reset: () => void;
}

/**
 * Detects an Apple Pencil double-tap (the gesture native drawing apps use to
 * switch Pen <-> Eraser): two tap-like contacts — short duration, minimal
 * movement — close together in time and space. WebKit exposes no barrel
 * double-tap event, so apps emulate it from pen pointerdown/up pairs.
 * A stroke that draws does not prime the detector.
 */
export function createPencilDoubleTapDetector(options?: {
  windowMs?: number;
  maxTapDurationMs?: number;
  maxTapMovePx?: number;
  maxDoubleTapDistancePx?: number;
}): PencilDoubleTapDetector {
  const windowMs = options?.windowMs ?? 450;
  const maxTapDurationMs = options?.maxTapDurationMs ?? 300;
  const maxTapMovePx = options?.maxTapMovePx ?? 12;
  const maxDoubleTapDistancePx = options?.maxDoubleTapDistancePx ?? 40;

  let pendingDown: PencilTapSample | null = null;
  let lastTapDown: PencilTapSample | null = null;
  let consumedPointerId: number | null = null;

  const distance = (a: PencilTapSample, b: PencilTapSample) =>
    Math.hypot(a.x - b.x, a.y - b.y);

  return {
    onDown(sample) {
      if (
        lastTapDown &&
        sample.now - lastTapDown.now <= windowMs &&
        distance(sample, lastTapDown) <= maxDoubleTapDistancePx
      ) {
        lastTapDown = null;
        pendingDown = null;
        consumedPointerId = sample.pointerId;
        return true;
      }
      pendingDown = sample;
      return false;
    },
    onUp(sample) {
      if (consumedPointerId === sample.pointerId) {
        consumedPointerId = null;
        return;
      }
      if (!pendingDown || pendingDown.pointerId !== sample.pointerId) return;
      const down = pendingDown;
      pendingDown = null;
      const duration = sample.now - down.now;
      if (duration <= maxTapDurationMs && distance(sample, down) <= maxTapMovePx) {
        lastTapDown = down;
      } else {
        lastTapDown = null;
      }
    },
    reset() {
      pendingDown = null;
      lastTapDown = null;
      consumedPointerId = null;
    },
  };
}

/**
 * Prevent iPadOS WKWebView from delaying or cancelling Apple Pencil / touch drawing
 * on this specific pane using `targetTouches` (ignoring sibling workspace touches).
 */
export function attachTouchDrawingGuard(
  el: HTMLElement | SVGElement | null,
  shouldBeActive: () => boolean,
  isPencilOnly?: () => boolean,
  tracker: PencilTracker = defaultTracker
): () => void {
  if (!el) return () => {};
  const onTouch = (ev: Event) => {
    const touchEv = ev as TouchEvent;
    if (!shouldBeActive()) return;
    // Inspect ONLY `targetTouches` so touches inside the sibling workspace remain independent
    const localTouches = Array.from(touchEv.targetTouches ?? []);
    if (localTouches.length === 0) return;
    const hasStylus = localTouches.some(
      (t) => (t as Touch & { touchType?: string }).touchType === 'stylus'
    );
    const pencilOnly = isPencilOnly ? isPencilOnly() : false;
    if (hasStylus || tracker.isPenActive() || (!pencilOnly && localTouches.length <= 1)) {
      ev.preventDefault();
    }
  };
  el.addEventListener('touchstart', onTouch, { passive: false });
  el.addEventListener('touchmove', onTouch, { passive: false });
  return () => {
    el.removeEventListener('touchstart', onTouch);
    el.removeEventListener('touchmove', onTouch);
  };
}

export function getSmoothedPressure(
  rawPressure: number | undefined,
  prevPressure: number | undefined,
  pointerType: string
): number | undefined {
  if (pointerType !== 'pen') return undefined;
  const clamped = Math.min(
    1,
    Math.max(0.14, rawPressure && rawPressure > 0 ? rawPressure : 0.45)
  );
  if (prevPressure === undefined) return clamped;
  return prevPressure * 0.45 + clamped * 0.55;
}

/**
 * Computes per-segment width and opacity for Pen, Highlighter, and Calligraphy
 * (pressure + Apple Pencil tiltX/tiltY) nib styles.
 */
export function computeStrokeSegmentStyle(
  style: InkStyle,
  baseWidth: number,
  prevPt?: Pick<Point2D, 'p' | 'tiltX' | 'tiltY'>,
  currPt?: Pick<Point2D, 'p' | 'tiltX' | 'tiltY'>
): { lineWidth: number; alpha: number } {
  if (style === 'highlighter') {
    return {
      lineWidth: Math.max(4, baseWidth * 3.2),
      alpha: 0.34,
    };
  }
  const hasPressure = prevPt?.p !== undefined || currPt?.p !== undefined;
  const prevP = prevPt?.p ?? 0.45;
  const currP = currPt?.p ?? 0.45;
  const avgP = (prevP + currP) * 0.5;

  if (style === 'calligraphy') {
    const tx = currPt?.tiltX ?? prevPt?.tiltX ?? 0;
    const ty = currPt?.tiltY ?? prevPt?.tiltY ?? 0;
    const tiltDeg = Math.min(90, Math.hypot(tx, ty));
    const tiltFactor = tiltDeg / 90;
    const widthScale = (hasPressure ? 0.35 + avgP * 0.9 : 0.85) + tiltFactor * 0.75;
    return {
      lineWidth: Math.max(0.8, baseWidth * widthScale),
      alpha: hasPressure ? Math.min(1, 0.84 + avgP * 0.16) : 0.96,
    };
  }

  if (!hasPressure) {
    return { lineWidth: baseWidth, alpha: 1 };
  }
  return {
    lineWidth: Math.max(0.8, baseWidth * (0.45 + avgP * 0.95)),
    alpha: Math.min(1, 0.78 + avgP * 0.22),
  };
}

/**
 * Draws a smooth quadratic-Bezier pressure- and tilt-sensitive stroke into `ctx`.
 * Coordinates in `points` are scaled by (`scaleX`, `scaleY`).
 */
export function drawSmoothInkStroke(
  ctx: CanvasRenderingContext2D,
  points: Point2D[],
  color: string,
  baseWidth: number,
  scaleX = 1,
  scaleY = 1,
  offsetX = 0,
  offsetY = 0,
  style: InkStyle = 'pen'
): void {
  if (points.length === 0) return;

  const px = (pt: Point2D) => (pt.x + offsetX) * scaleX;
  const py = (pt: Point2D) => (pt.y + offsetY) * scaleY;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    const seg = computeStrokeSegmentStyle(style, baseWidth, points[0], points[0]);
    ctx.globalAlpha = seg.alpha;
    ctx.beginPath();
    ctx.arc(px(points[0]), py(points[0]), seg.lineWidth * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  const hasPressure = points.some((pt) => pt.p !== undefined);
  const useSinglePath =
    style === 'highlighter' || (style === 'pen' && !hasPressure);
  if (useSinglePath) {
    const seg = computeStrokeSegmentStyle(style, baseWidth, points[0], points[0]);
    ctx.beginPath();
    ctx.lineWidth = seg.lineWidth;
    ctx.globalAlpha = seg.alpha;
    ctx.moveTo(px(points[0]), py(points[0]));
    for (let i = 1; i < points.length - 1; i++) {
      const midX = (px(points[i]) + px(points[i + 1])) * 0.5;
      const midY = (py(points[i]) + py(points[i + 1])) * 0.5;
      ctx.quadraticCurveTo(px(points[i]), py(points[i]), midX, midY);
    }
    const last = points[points.length - 1];
    ctx.lineTo(px(last), py(last));
    ctx.stroke();
    ctx.restore();
    return;
  }

  let prevMidX = px(points[0]);
  let prevMidY = py(points[0]);
  for (let i = 1; i < points.length; i++) {
    const curr = points[i];
    const next = points[i + 1];
    const cx = px(curr);
    const cy = py(curr);
    const endX = next ? (cx + px(next)) * 0.5 : cx;
    const endY = next ? (cy + py(next)) * 0.5 : cy;
    const seg = computeStrokeSegmentStyle(style, baseWidth, points[i - 1], curr);

    ctx.beginPath();
    ctx.lineWidth = seg.lineWidth;
    ctx.globalAlpha = seg.alpha;
    ctx.moveTo(prevMidX, prevMidY);
    ctx.quadraticCurveTo(cx, cy, endX, endY);
    ctx.stroke();

    prevMidX = endX;
    prevMidY = endY;
  }
  ctx.restore();
}

/**
 * FingerDraw (LiquidText parity): when enabled, touch input is treated as
 * a stylus, overriding pencil-only mode. Palms are still rejected by the
 * size heuristic in `isLikelyPalmTouch` / `shouldIgnoreTouch` callers.
 */
export function effectivePencilOnly(pencilOnly: boolean, fingerDraw: boolean): boolean {
  return pencilOnly && !fingerDraw;
}

export function touchActsAsPen(pointerType: string, fingerDraw: boolean): boolean {
  return fingerDraw && pointerType === 'touch';
}
