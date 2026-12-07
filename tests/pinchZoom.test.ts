import { describe, expect, it } from 'vitest';
import {
  clampZoom,
  pinchScale,
  touchDistance,
  touchMidpoint,
} from '../src/lib/pinchZoom';

describe('Pinch Zoom Math Helpers', () => {
  it('calculates touch distance and midpoint cleanly', () => {
    expect(touchDistance({ x: 0, y: 0 }, { x: 30, y: 40 })).toBe(50);
    expect(touchMidpoint({ x: 100, y: 200 }, { x: 200, y: 300 })).toEqual({
      x: 150,
      y: 250,
    });
  });

  it('clamps zoom bounds and computes proportional pinch scale', () => {
    expect(clampZoom(0.1, 0.25, 2)).toBe(0.25);
    expect(clampZoom(3.5, 0.25, 2)).toBe(2);
    expect(clampZoom(1.25, 0.25, 2)).toBe(1.25);

    expect(pinchScale(1.0, 100, 150, 0.25, 2)).toBe(1.5);
    expect(pinchScale(1.0, 100, 300, 0.25, 2)).toBe(2);
    expect(pinchScale(0.5, 100, 20, 0.25, 2)).toBe(0.25);
    expect(pinchScale(1.2, 0, 150, 0.25, 2)).toBe(1.2);
  });
});
