export interface InkGesturePoint {
  x: number;
  y: number;
}

export type InkGestureResult =
  | { kind: 'scribble'; minX: number; minY: number; maxX: number; maxY: number }
  | { kind: 'square'; x: number; y: number; width: number; height: number }
  | { kind: 'text-drag'; start: InkGesturePoint; end: InkGesturePoint }
  | { kind: 'writing' };

/**
 * Classifies a completed ink stroke into a smart-pen gesture:
 * - 'scribble': rapid back-and-forth rough movement -> switch to eraser & erase
 * - 'square': closed 4-sided box -> trigger area/screen capture
 * - 'text-drag': single straight-ish horizontal drag -> highlight underlying text if present
 * - 'writing': normal handwriting/drawing
 */
export function classifyInkGesture(
  points: readonly InkGesturePoint[],
  pageWidth: number,
  pageHeight: number
): InkGestureResult {
  if (points.length < 2 || pageWidth <= 0 || pageHeight <= 0) {
    return { kind: 'writing' };
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLength = 0;
  let pxPathLen = 0;

  let reversalsX = 0;
  let reversalsY = 0;
  let lastDirX = 0;
  let lastDirY = 0;
  let anchorX = points[0].x * pageWidth;
  let anchorY = points[0].y * pageHeight;
  const minStepPx = 4;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;

    if (i > 0) {
      const prev = points[i - 1];
      const dx = pt.x - prev.x;
      const dy = pt.y - prev.y;
      pathLength += Math.hypot(dx, dy);
      pxPathLen += Math.hypot(dx * pageWidth, dy * pageHeight);

      const curPxX = pt.x * pageWidth;
      const curPxY = pt.y * pageHeight;
      const stepDx = curPxX - anchorX;
      const stepDy = curPxY - anchorY;

      if (Math.abs(stepDx) >= minStepPx) {
        const dirX = stepDx > 0 ? 1 : -1;
        if (lastDirX !== 0 && dirX !== lastDirX) {
          reversalsX++;
        }
        lastDirX = dirX;
        anchorX = curPxX;
      }
      if (Math.abs(stepDy) >= minStepPx) {
        const dirY = stepDy > 0 ? 1 : -1;
        if (lastDirY !== 0 && dirY !== lastDirY) {
          reversalsY++;
        }
        lastDirY = dirY;
        anchorY = curPxY;
      }
    }
  }

  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  const pxW = w * pageWidth;
  const pxH = h * pageHeight;
  const pxDiag = Math.hypot(pxW, pxH);
  const densityRatio = pathLength / Math.max(diag, 1e-4);

  // 1. Rough / scribble movement -> Eraser
  // Require >= 3 reversals on the primary axis and >= 5 total reversals so a
  // single closed loop / hand-drawn circle (which has 2 X + 2 Y = 4 reversals
  // and density ~2.22-2.5) is never misclassified as a scribble.
  const isHorizontalScribble =
    reversalsX >= 3 && reversalsX + reversalsY >= 5 && densityRatio >= 2.6;
  const isVerticalScribble =
    reversalsY >= 3 && reversalsX + reversalsY >= 5 && densityRatio >= 2.8;

  if (
    points.length >= 7 &&
    pxPathLen >= 50 &&
    pxDiag >= 14 &&
    (isHorizontalScribble || isVerticalScribble)
  ) {
    const snapped = recognizeAndSnapInkShape(points, pageWidth, pageHeight);
    if (snapped?.kind !== 'circle') {
      return { kind: 'scribble', minX, minY, maxX, maxY };
    }
  }

  const start = points[0];
  const end = points[points.length - 1];

  // 2. Closed square / rectangle -> Screen capture
  if (pxW >= 26 && pxH >= 26 && w >= 0.025 && h >= 0.025) {
    const closeDistPx = Math.hypot(
      (end.x - start.x) * pageWidth,
      (end.y - start.y) * pageHeight
    );
    const perimeter = 2 * (w + h);
    const perimRatio = pathLength / Math.max(perimeter, 1e-4);

    if (
      closeDistPx <= Math.max(36, pxDiag * 0.48) &&
      perimRatio >= 0.65 &&
      perimRatio <= 1.55
    ) {
      const tolX = Math.max(w * 0.25, 14 / pageWidth);
      const tolY = Math.max(h * 0.25, 14 / pageHeight);
      const cornerTol = Math.max(Math.min(pxW, pxH) * 0.26, 16);

      let edgeHits = 0;
      let hitLeft = false;
      let hitRight = false;
      let hitTop = false;
      let hitBottom = false;
      let cornerHits = 0;
      let cTL = false;
      let cTR = false;
      let cBL = false;
      let cBR = false;

      for (const pt of points) {
        const nearL = Math.abs(pt.x - minX) <= tolX;
        const nearR = Math.abs(pt.x - maxX) <= tolX;
        const nearT = Math.abs(pt.y - minY) <= tolY;
        const nearB = Math.abs(pt.y - maxY) <= tolY;
        if (nearL || nearR || nearT || nearB) edgeHits++;
        if (nearL) hitLeft = true;
        if (nearR) hitRight = true;
        if (nearT) hitTop = true;
        if (nearB) hitBottom = true;

        const px = pt.x * pageWidth;
        const py = pt.y * pageHeight;
        const minPxX = minX * pageWidth;
        const maxPxX = maxX * pageWidth;
        const minPxY = minY * pageHeight;
        const maxPxY = maxY * pageHeight;

        if (!cTL && Math.hypot(px - minPxX, py - minPxY) <= cornerTol) {
          cTL = true;
          cornerHits++;
        }
        if (!cTR && Math.hypot(px - maxPxX, py - minPxY) <= cornerTol) {
          cTR = true;
          cornerHits++;
        }
        if (!cBL && Math.hypot(px - minPxX, py - maxPxY) <= cornerTol) {
          cBL = true;
          cornerHits++;
        }
        if (!cBR && Math.hypot(px - maxPxX, py - maxPxY) <= cornerTol) {
          cBR = true;
          cornerHits++;
        }
      }

      if (
        edgeHits / points.length >= 0.72 &&
        hitLeft &&
        hitRight &&
        hitTop &&
        hitBottom &&
        cornerHits >= 2
      ) {
        return { kind: 'square', x: minX, y: minY, width: w, height: h };
      }
    }
  }

  // 3. Straight-ish horizontal drag -> Text highlight candidate
  if (
    pxW >= 20 &&
    w >= 0.025 &&
    pxH <= Math.max(22, pxW * 0.28) &&
    pathLength <= w * 1.55 &&
    Math.abs(end.x - start.x) >= w * 0.72
  ) {
    return { kind: 'text-drag', start, end };
  }

  return { kind: 'writing' };
}

/**
 * If a sketched stroke is roughly straight (>= 32px, low perpendicular deviation),
 * returns a straightened [start, mid, end] point list (with 5° H/V snapping).
 * Returns null for curved sketches or handwriting.
 */
export function tryStraightenInkStroke<T extends InkGesturePoint>(
  points: readonly T[],
  scaleX: number,
  scaleY: number
): T[] | null {
  if (points.length < 3 || scaleX <= 0 || scaleY <= 0) return null;
  const start = points[0];
  const end = points[points.length - 1];
  const dxPx = (end.x - start.x) * scaleX;
  const dyPx = (end.y - start.y) * scaleY;
  const straightDistPx = Math.hypot(dxPx, dyPx);
  if (straightDistPx < 32) return null;

  let pathLenPx = 0;
  let maxPerpPx = 0;
  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (i > 0) {
      const prev = points[i - 1];
      pathLenPx += Math.hypot((pt.x - prev.x) * scaleX, (pt.y - prev.y) * scaleY);
    }
    const px = (pt.x - start.x) * scaleX;
    const py = (pt.y - start.y) * scaleY;
    const perp = Math.abs(px * dyPx - py * dxPx) / straightDistPx;
    if (perp > maxPerpPx) maxPerpPx = perp;
  }

  const maxAllowedPerp = Math.max(6, straightDistPx * 0.075);
  if (maxPerpPx > maxAllowedPerp) return null;
  if (pathLenPx / straightDistPx > 1.16) return null;

  let snappedEndX = end.x;
  let snappedEndY = end.y;
  const angle = Math.abs(Math.atan2(dyPx, dxPx));
  const snapRad = (5 * Math.PI) / 180;
  if (angle <= snapRad || Math.abs(angle - Math.PI) <= snapRad) {
    snappedEndY = start.y;
  } else if (Math.abs(angle - Math.PI / 2) <= snapRad) {
    snappedEndX = start.x;
  }

  const mid: T = {
    ...start,
    x: (start.x + snappedEndX) * 0.5,
    y: (start.y + snappedEndY) * 0.5,
  };
  const finalEnd: T = {
    ...end,
    x: snappedEndX,
    y: snappedEndY,
  };
  return [start, mid, finalEnd];
}

function rdpSimplify<T extends InkGesturePoint>(
  pts: readonly T[],
  epsilon: number,
  scaleX: number,
  scaleY: number
): T[] {
  if (pts.length <= 2) return pts.slice();
  const first = pts[0];
  const last = pts[pts.length - 1];
  const dx = (last.x - first.x) * scaleX;
  const dy = (last.y - first.y) * scaleY;
  const len = Math.hypot(dx, dy);

  let maxDist = 0;
  let maxIdx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const px = (pts[i].x - first.x) * scaleX;
    const py = (pts[i].y - first.y) * scaleY;
    const d =
      len > 1e-6
        ? Math.abs(px * dy - py * dx) / len
        : Math.hypot(px, py);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }

  if (maxDist > epsilon) {
    const left = rdpSimplify(pts.slice(0, maxIdx + 1), epsilon, scaleX, scaleY);
    const right = rdpSimplify(pts.slice(maxIdx), epsilon, scaleX, scaleY);
    return [...left.slice(0, -1), ...right];
  }
  return [first, last];
}

export type RecognizedShapeKind =
  | 'circle'
  | 'triangle'
  | 'rectangle'
  | 'arrow'
  | 'line';

/**
 * Recognizes a sketched stroke as an exact geometric shape (circle/ellipse,
 * triangle, rectangle, arrow, or straight line) and returns clean snapped points.
 * Returns null for normal handwriting or freeform curves.
 */
export function recognizeAndSnapInkShape<T extends InkGesturePoint>(
  points: readonly T[],
  scaleX: number,
  scaleY: number,
  options?: { allowRectangle?: boolean }
): { kind: RecognizedShapeKind; points: T[] } | null {
  if (points.length < 3 || scaleX <= 0 || scaleY <= 0) return null;

  const allowRect = options?.allowRectangle ?? true;
  const p0 = points[0];
  const start = points[0];
  const end = points[points.length - 1];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let pathLenPx = 0;

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
    if (i > 0) {
      const prev = points[i - 1];
      pathLenPx += Math.hypot((pt.x - prev.x) * scaleX, (pt.y - prev.y) * scaleY);
    }
  }

  const w = maxX - minX;
  const h = maxY - minY;
  const pxW = w * scaleX;
  const pxH = h * scaleY;
  const pxDiag = Math.hypot(pxW, pxH);
  const closeDistPx = Math.hypot(
    (end.x - start.x) * scaleX,
    (end.y - start.y) * scaleY
  );

  // Closed shapes (circle/ellipse, triangle, rectangle)
  if (
    pxW >= 26 &&
    pxH >= 26 &&
    closeDistPx <= Math.max(36, pxDiag * 0.45)
  ) {
    // 1. Circle / Ellipse fit
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const rx = w * 0.5;
    const ry = h * 0.5;
    const rxPx = rx * scaleX;
    const ryPx = ry * scaleY;
    const ellipsePerimPx =
      Math.PI * (3 * (rxPx + ryPx) - Math.sqrt((3 * rxPx + ryPx) * (rxPx + 3 * ryPx)));
    const perimRatio = pathLenPx / Math.max(ellipsePerimPx, 1);

    if (perimRatio >= 0.72 && perimRatio <= 1.38) {
      let errSum = 0;
      let goodPts = 0;
      for (const pt of points) {
        const r = Math.hypot((pt.x - cx) / rx, (pt.y - cy) / ry);
        const err = Math.abs(r - 1);
        errSum += err;
        if (err <= 0.24) goodPts++;
      }
      if (errSum / points.length <= 0.19 && goodPts / points.length >= 0.8) {
        // Snap nearly-circular shapes to a true circle
        const aspect = rxPx / Math.max(ryPx, 1);
        const finalRx = aspect >= 0.82 && aspect <= 1.22 ? ((rxPx + ryPx) * 0.5) / scaleX : rx;
        const finalRy = aspect >= 0.82 && aspect <= 1.22 ? ((rxPx + ryPx) * 0.5) / scaleY : ry;
        const steps = 48;
        const circlePts: T[] = [];
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          circlePts.push({
            ...p0,
            x: cx + Math.cos(theta) * finalRx,
            y: cy + Math.sin(theta) * finalRy,
          });
        }
        return { kind: 'circle', points: circlePts };
      }
    }

    // 2. Triangle / Rectangle via polygon simplification
    const simplified = rdpSimplify(points, Math.max(10, pxDiag * 0.085), scaleX, scaleY);
    // Drop closing duplicate if close to first
    const verts = simplified.slice();
    if (
      verts.length >= 2 &&
      Math.hypot(
        (verts[verts.length - 1].x - verts[0].x) * scaleX,
        (verts[verts.length - 1].y - verts[0].y) * scaleY
      ) <= Math.max(24, pxDiag * 0.25)
    ) {
      verts.pop();
    }

    if (verts.length === 3) {
      const [a, b, c] = verts;
      const areaPx =
        0.5 *
        Math.abs(
          (b.x - a.x) * scaleX * ((c.y - a.y) * scaleY) -
            (c.x - a.x) * scaleX * ((b.y - a.y) * scaleY)
        );
      if (areaPx >= pxW * pxH * 0.18) {
        return { kind: 'triangle', points: [a, b, c, { ...a }] };
      }
    }

    if (allowRect && verts.length === 4) {
      return {
        kind: 'rectangle',
        points: [
          { ...p0, x: minX, y: minY },
          { ...p0, x: maxX, y: minY },
          { ...p0, x: maxX, y: maxY },
          { ...p0, x: minX, y: maxY },
          { ...p0, x: minX, y: minY },
        ],
      };
    }
  }

  // 3. Arrow (straight shaft + short arrowhead hook at the end)
  if (points.length >= 6 && pxDiag >= 36) {
    let tipIdx = 0;
    let tipDistPx = 0;
    for (let i = 1; i < points.length; i++) {
      const d = Math.hypot(
        (points[i].x - start.x) * scaleX,
        (points[i].y - start.y) * scaleY
      );
      if (d > tipDistPx) {
        tipDistPx = d;
        tipIdx = i;
      }
    }
    const tailLen = points.length - 1 - tipIdx;
    if (tipIdx >= 2 && tailLen >= 2 && tipDistPx >= 36) {
      const shaftPts = points.slice(0, tipIdx + 1);
      const straightShaft = tryStraightenInkStroke(shaftPts, scaleX, scaleY);
      const tip = points[tipIdx];
      const hookDistPx = Math.hypot(
        (end.x - tip.x) * scaleX,
        (end.y - tip.y) * scaleY
      );
      if (
        straightShaft &&
        hookDistPx >= 8 &&
        hookDistPx <= tipDistPx * 0.42
      ) {
        const s = straightShaft[0];
        const t = straightShaft[straightShaft.length - 1];
        const dx = (t.x - s.x) * scaleX;
        const dy = (t.y - s.y) * scaleY;
        const angle = Math.atan2(dy, dx);
        const headLenPx = Math.min(22, Math.max(11, tipDistPx * 0.22));
        const wingAngle = Math.PI * 0.82;
        const w1: T = {
          ...t,
          x: t.x + (Math.cos(angle + wingAngle) * headLenPx) / scaleX,
          y: t.y + (Math.sin(angle + wingAngle) * headLenPx) / scaleY,
        };
        const w2: T = {
          ...t,
          x: t.x + (Math.cos(angle - wingAngle) * headLenPx) / scaleX,
          y: t.y + (Math.sin(angle - wingAngle) * headLenPx) / scaleY,
        };
        return { kind: 'arrow', points: [s, t, w1, t, w2] };
      }
    }
  }

  // 4. Straight line
  const line = tryStraightenInkStroke(points, scaleX, scaleY);
  if (line) {
    return { kind: 'line', points: line };
  }

  return null;
}
