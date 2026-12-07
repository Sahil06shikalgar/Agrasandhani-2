import type { Point2D } from '../types/agrasandhani';

export type EdgeSide = 'top' | 'right' | 'bottom' | 'left';

export interface CardBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EdgeAnchor extends Point2D {
  side: EdgeSide;
}

export interface CurvedConnectionGeometry {
  start: EdgeAnchor;
  end: EdgeAnchor;
  c1: Point2D;
  c2: Point2D;
  path: string;
  midpoint: Point2D;
}

export function getEdgeAnchor(
  box: CardBox,
  targetCenter: Point2D,
  inset = 0
): EdgeAnchor {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const dx = targetCenter.x - cx;
  const dy = targetCenter.y - cy;

  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { x: box.x + box.w + inset, y: cy, side: 'right' };
  }

  const halfW = box.w / 2 + inset;
  const halfH = box.h / 2 + inset;
  const tx = Math.abs(dx) > 0.001 ? halfW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 0.001 ? halfH / Math.abs(dy) : Infinity;
  const t = Math.min(tx, ty);

  let side: EdgeSide;
  if (tx <= ty) {
    side = dx >= 0 ? 'right' : 'left';
  } else {
    side = dy >= 0 ? 'bottom' : 'top';
  }

  return {
    x: cx + dx * t,
    y: cy + dy * t,
    side,
  };
}

function outwardControlPoint(anchor: EdgeAnchor, offset: number): Point2D {
  switch (anchor.side) {
    case 'right':
      return { x: anchor.x + offset, y: anchor.y };
    case 'left':
      return { x: anchor.x - offset, y: anchor.y };
    case 'bottom':
      return { x: anchor.x, y: anchor.y + offset };
    case 'top':
      return { x: anchor.x, y: anchor.y - offset };
  }
}

export function evaluateCubicBezier(
  p0: Point2D,
  c1: Point2D,
  c2: Point2D,
  p3: Point2D,
  t = 0.5
): Point2D {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * p0.x + b * c1.x + c * c2.x + d * p3.x,
    y: a * p0.y + b * c1.y + c * c2.y + d * p3.y,
  };
}

export function buildCurvedConnection(
  sourceBox: CardBox,
  targetBox: CardBox
): CurvedConnectionGeometry {
  const sourceCenter: Point2D = {
    x: sourceBox.x + sourceBox.w / 2,
    y: sourceBox.y + sourceBox.h / 2,
  };
  const targetCenter: Point2D = {
    x: targetBox.x + targetBox.w / 2,
    y: targetBox.y + targetBox.h / 2,
  };

  const start = getEdgeAnchor(sourceBox, targetCenter, 2);
  const end = getEdgeAnchor(targetBox, sourceCenter, 5);
  const dist = Math.hypot(end.x - start.x, end.y - start.y);
  const handleLen = Math.min(160, Math.max(36, dist * 0.38));

  const c1 = outwardControlPoint(start, handleLen);
  const c2 = outwardControlPoint(end, handleLen);
  const midpoint = evaluateCubicBezier(start, c1, c2, end, 0.5);
  const path = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;

  return { start, end, c1, c2, path, midpoint };
}

export function buildCurvedPreview(
  from: EdgeAnchor,
  to: Point2D
): { path: string; c1: Point2D; c2: Point2D } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const handleLen = Math.min(160, Math.max(24, dist * 0.38));
  const c1 = outwardControlPoint(from, handleLen);
  const endSide: EdgeSide =
    Math.abs(dx) >= Math.abs(dy)
      ? dx >= 0
        ? 'left'
        : 'right'
      : dy >= 0
        ? 'top'
        : 'bottom';
  const c2 = outwardControlPoint({ x: to.x, y: to.y, side: endSide }, handleLen * 0.7);
  const path = `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  return { path, c1, c2 };
}
