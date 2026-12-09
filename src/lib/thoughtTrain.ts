export interface CardRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SnapCandidate {
  targetId: string;
  /** Which edge of the target the dragged card snapped to. */
  side: 'left' | 'right' | 'top' | 'bottom';
  /** Snapped top-left position for the dragged card. */
  x: number;
  y: number;
  distance: number;
}

export const MAGNET_GAP = 6;
export const MAGNET_THRESHOLD = 30;

function overlap1D(aStart: number, aLen: number, bStart: number, bLen: number): number {
  return Math.max(0, Math.min(aStart + aLen, bStart + bLen) - Math.max(aStart, bStart));
}

/**
 * Finds the best magnetic snap for a dragged card against other cards.
 * Horizontal trains snap right/left edges; vertical trains snap top/bottom.
 * Cross-axis position aligns to the target when within threshold*1.5.
 */
export function findSnapCandidate(
  dragged: CardRect,
  others: CardRect[],
  threshold = MAGNET_THRESHOLD,
  gap = MAGNET_GAP
): SnapCandidate | null {
  let best: SnapCandidate | null = null;
  const consider = (cand: SnapCandidate) => {
    if (!best || cand.distance < best.distance) best = cand;
  };

  for (const t of others) {
    if (t.id === dragged.id) continue;
    const overlapY = overlap1D(dragged.y, dragged.h, t.y, t.h);
    const overlapX = overlap1D(dragged.x, dragged.w, t.x, t.w);
    const alignY = Math.abs(dragged.y - t.y) <= threshold * 1.5 ? t.y : dragged.y;
    const alignX = Math.abs(dragged.x - t.x) <= threshold * 1.5 ? t.x : dragged.x;

    // Dragged card ends up left of target (snapped to target's left edge).
    if (overlapY > Math.min(dragged.h, t.h) * 0.35) {
      const xRight = t.x - gap - dragged.w;
      const d = Math.abs(xRight - dragged.x);
      if (d <= threshold) consider({ targetId: t.id, side: 'left', x: xRight, y: alignY, distance: d });
      const xLeft = t.x + t.w + gap;
      const d2 = Math.abs(xLeft - dragged.x);
      if (d2 <= threshold) consider({ targetId: t.id, side: 'right', x: xLeft, y: alignY, distance: d2 });
    }
    if (overlapX > Math.min(dragged.w, t.w) * 0.35) {
      const yBottom = t.y - gap - dragged.h;
      const d = Math.abs(yBottom - dragged.y);
      if (d <= threshold) consider({ targetId: t.id, side: 'top', x: alignX, y: yBottom, distance: d });
      const yTop = t.y + t.h + gap;
      const d2 = Math.abs(yTop - dragged.y);
      if (d2 <= threshold) consider({ targetId: t.id, side: 'bottom', x: alignX, y: yTop, distance: d2 });
    }
  }
  return best;
}

export interface TrainLink {
  aId: string;
  bId: string;
  orientation: 'horizontal' | 'vertical';
  /** Connector rectangle (the visible magnet bar between cards). */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Adjacent same-train pairs whose edges sit flush (within tolerance) —
 * these render as the coloured magnet bar between thoughts.
 */
export const MERGE_MAX_GAP = 160;

export function findTrainLinks(
  rects: CardRect[],
  chainIdOf: (id: string) => string | null | undefined,
  tolerance = MERGE_MAX_GAP,
  gap = MAGNET_GAP
): TrainLink[] {
  const links: TrainLink[] = [];
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i];
      const b = rects[j];
      const ca = chainIdOf(a.id);
      if (!ca || ca !== chainIdOf(b.id)) continue;

      const overlapY = overlap1D(a.y, a.h, b.y, b.h);
      if (overlapY > Math.min(a.h, b.h) * 0.3) {
        const gapAB = b.x - (a.x + a.w + gap);
        const gapBA = a.x - (b.x + b.w + gap);
        const abOk = gapAB >= -tolerance && gapAB <= tolerance;
        const baOk = gapBA >= -tolerance && gapBA <= tolerance;
        if (abOk || baOk) {
          const aIsLeft = abOk && (!baOk || Math.abs(gapAB) <= Math.abs(gapBA));
          const left = aIsLeft ? a : b;
          const right = aIsLeft ? b : a;
          const cy = (Math.max(left.y, right.y) + Math.min(left.y + left.h, right.y + right.h)) / 2;
          links.push({
            aId: left.id,
            bId: right.id,
            orientation: 'horizontal',
            x: left.x + left.w,
            y: cy - 5,
            w: Math.max(4, right.x - (left.x + left.w)),
            h: 10,
          });
          continue;
        }
      }
      const overlapX = overlap1D(a.x, a.w, b.x, b.w);
      if (overlapX > Math.min(a.w, b.w) * 0.3) {
        const gapAB = b.y - (a.y + a.h + gap);
        const gapBA = a.y - (b.y + b.h + gap);
        const abOk = gapAB >= -tolerance && gapAB <= tolerance;
        const baOk = gapBA >= -tolerance && gapBA <= tolerance;
        if (abOk || baOk) {
          const aIsTop = abOk && (!baOk || Math.abs(gapAB) <= Math.abs(gapBA));
          const topCard = aIsTop ? a : b;
          const bottomCard = aIsTop ? b : a;
          const cx = (Math.max(topCard.x, bottomCard.x) + Math.min(topCard.x + topCard.w, bottomCard.x + bottomCard.w)) / 2;
          links.push({
            aId: topCard.id,
            bId: bottomCard.id,
            orientation: 'vertical',
            x: cx - 5,
            y: topCard.y + topCard.h,
            w: 10,
            h: Math.max(4, bottomCard.y - (topCard.y + topCard.h)),
          });
        }
      }
    }
  }
  return links;
}

/** True when a card sits flush against any same-train neighbour. */
export function hasTrainNeighbour(
  rect: CardRect,
  chainId: string,
  rects: CardRect[],
  chainIdOf: (id: string) => string | null | undefined
): boolean {
  return findTrainLinks([rect, ...rects.filter((r) => r.id !== rect.id)], chainIdOf).some(
    (l) => l.aId === rect.id || l.bId === rect.id
  ) && chainIdOf(rect.id) === chainId;
}

/** Orders train members along the train axis (x for horizontal trains). */
export function sortTrainMembers<T extends CardRect>(members: T[]): T[] {
  if (members.length < 2) return [...members];
  const minX = Math.min(...members.map((m) => m.x));
  const maxX = Math.max(...members.map((m) => m.x + m.w));
  const minY = Math.min(...members.map((m) => m.y));
  const maxY = Math.max(...members.map((m) => m.y + m.h));
  const horizontal = maxX - minX >= maxY - minY;
  return [...members].sort((a, b) => (horizontal ? a.x - b.x : a.y - b.y));
}

export interface NearestEdgeCard {
  targetId: string;
  side: 'left' | 'right' | 'top' | 'bottom';
  /** Edge-to-edge gap in stage units (negative = overlap in that axis). */
  gap: number;
}

/**
 * Nearest other card by edge gap (cross-axis overlap required), used for
 * merge-at-a-distance: dropping a card within MERGE_MAX_GAP of another
 * connects them into a train without the edges touching.
 */
export function findNearestEdgeCard(
  dragged: CardRect,
  others: CardRect[],
  maxGap = MERGE_MAX_GAP,
  gap = MAGNET_GAP
): NearestEdgeCard | null {
  let best: NearestEdgeCard | null = null;
  const consider = (cand: NearestEdgeCard) => {
    if (!best || cand.gap < best.gap) best = cand;
  };
  for (const t of others) {
    if (t.id === dragged.id) continue;
    const overlapY = overlap1D(dragged.y, dragged.h, t.y, t.h);
    if (overlapY > Math.min(dragged.h, t.h) * 0.35) {
      const gRight = t.x - (dragged.x + dragged.w + gap);
      if (gRight >= -20 && gRight <= maxGap) consider({ targetId: t.id, side: 'left', gap: gRight });
      const gLeft = dragged.x - (t.x + t.w + gap);
      if (gLeft >= -20 && gLeft <= maxGap) consider({ targetId: t.id, side: 'right', gap: gLeft });
    }
    const overlapX = overlap1D(dragged.x, dragged.w, t.x, t.w);
    if (overlapX > Math.min(dragged.w, t.w) * 0.35) {
      const gBottom = t.y - (dragged.y + dragged.h + gap);
      if (gBottom >= -20 && gBottom <= maxGap) consider({ targetId: t.id, side: 'top', gap: gBottom });
      const gTop = dragged.y - (t.y + t.h + gap);
      if (gTop >= -20 && gTop <= maxGap) consider({ targetId: t.id, side: 'bottom', gap: gTop });
    }
  }
  return best;
}
