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
  return results;
}
