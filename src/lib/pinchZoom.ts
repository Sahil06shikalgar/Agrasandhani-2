export interface TouchPoint2D {
  x: number;
  y: number;
}

export function touchDistance(a: TouchPoint2D, b: TouchPoint2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function touchMidpoint(a: TouchPoint2D, b: TouchPoint2D): TouchPoint2D {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

export function clampZoom(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function pinchScale(
  startScale: number,
  startDistance: number,
  currentDistance: number,
  min = 0.25,
  max = 2
): number {
  if (!Number.isFinite(startDistance) || startDistance <= 0) {
    return clampZoom(startScale, min, max);
  }
  const ratio = Math.max(0.05, currentDistance) / startDistance;
  return clampZoom(Number((startScale * ratio).toFixed(3)), min, max);
}
