import { describe, expect, it } from 'vitest';
import { normalizedRectsFromRange } from '../src/lib/pdfSelection';

describe('PDF Selection Normalized Rects', () => {
  it('normalizes multi-line client rects, filters tiny rects, and clamps out-of-page values', () => {
    const fakeRange = {
      getClientRects: () => [
        // Valid line 1
        { left: 100, top: 150, right: 400, bottom: 170, width: 300, height: 20 },
        // Degenerate zero-width artifact to ignore
        { left: 200, top: 170, right: 201, bottom: 190, width: 1, height: 20 },
        // Partially out-of-bounds line 2 to clamp inside [0..1]
        { left: 30, top: 680, right: 700, bottom: 820, width: 670, height: 140 },
      ],
    } as unknown as Range;

    const containerRect = { left: 50, top: 50, width: 500, height: 700 };
    const rects = normalizedRectsFromRange(fakeRange, containerRect);

    expect(rects).toHaveLength(2);
    expect(rects[0].x).toBeCloseTo(0.1, 4);
    expect(rects[0].y).toBeCloseTo(100 / 700, 4);
    expect(rects[0].width).toBeCloseTo(0.6, 4);
    expect(rects[0].height).toBeCloseTo(20 / 700, 4);

    // Clamped inside [0, 1]
    expect(rects[1].x).toBe(0);
    expect(rects[1].width).toBe(1);
    expect(rects[1].y).toBeCloseTo(630 / 700, 4);
    expect(rects[1].height).toBeCloseTo(70 / 700, 4);
  });

  it('returns [] when container dimensions are zero', () => {
    const fakeRange = {
      getClientRects: () => [
        { left: 10, top: 10, right: 50, bottom: 30, width: 40, height: 20 },
      ],
    } as unknown as Range;
    expect(normalizedRectsFromRange(fakeRange, { left: 0, top: 0, width: 0, height: 100 })).toEqual(
      []
    );
  });
});
