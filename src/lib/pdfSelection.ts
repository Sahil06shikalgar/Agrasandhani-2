import type { NormalizedRect } from '../types/agrasandhani';

/**
 * Extracts normalized [0..1] per-line rectangles from a DOM Range relative to a page container.
 * Filters tiny/zero-width artifacts and clamps coordinates cleanly inside [0, 1].
 */
export function normalizedRectsFromRange(
  range: Range,
  containerRect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
): NormalizedRect[] {
  if (containerRect.width <= 0 || containerRect.height <= 0) {
    return [];
  }
  const clientRects = Array.from(range.getClientRects()).filter(
    (r) => r.width > 2 && r.height > 2
  );
  if (clientRects.length === 0) return [];

  const results: NormalizedRect[] = [];
  for (const r of clientRects) {
    const rawX = (r.left - containerRect.left) / containerRect.width;
    const rawY = (r.top - containerRect.top) / containerRect.height;
    const rawRight = (r.right - containerRect.left) / containerRect.width;
    const rawBottom = (r.bottom - containerRect.top) / containerRect.height;

    const x = Math.min(1, Math.max(0, rawX));
    const y = Math.min(1, Math.max(0, rawY));
    const right = Math.min(1, Math.max(x, rawRight));
    const bottom = Math.min(1, Math.max(y, rawBottom));
    const width = right - x;
    const height = bottom - y;

    if (width > 0.001 && height > 0.001) {
      results.push({ x, y, width, height });
    }
  }
  if (results.length <= 1) return results;

  // Merge adjacent/overlapping clientRects on the same visual line for crisp alignment
  results.sort((a, b) => (Math.abs(a.y - b.y) > 0.006 ? a.y - b.y : a.x - b.x));
  const merged: NormalizedRect[] = [results[0]];
  for (let i = 1; i < results.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = results[i];
    const sameLine =
      Math.abs(cur.y - prev.y) < Math.max(prev.height, cur.height) * 0.45 &&
      Math.abs(cur.height - prev.height) < Math.max(prev.height, cur.height) * 0.6;
    const closeHorizontally = cur.x <= prev.x + prev.width + 0.015;
    if (sameLine && closeHorizontally) {
      const nextX = Math.min(prev.x, cur.x);
      const nextY = Math.min(prev.y, cur.y);
      const nextRight = Math.max(prev.x + prev.width, cur.x + cur.width);
      const nextBottom = Math.max(prev.y + prev.height, cur.y + cur.height);
      merged[merged.length - 1] = {
        x: nextX,
        y: nextY,
        width: nextRight - nextX,
        height: nextBottom - nextY,
      };
    } else {
      merged.push(cur);
    }
  }
  return merged;
}
