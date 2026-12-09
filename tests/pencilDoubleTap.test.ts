import { describe, expect, it } from 'vitest';
import { createPencilDoubleTapDetector } from '../src/lib/pencilInput';

const tap = (
  d: ReturnType<typeof createPencilDoubleTapDetector>,
  id: number,
  x: number,
  y: number,
  downAt: number,
  upAt: number
) => {
  const down = d.onDown({ pointerId: id, x, y, now: downAt });
  d.onUp({ pointerId: id, x, y, now: upAt });
  return down;
};

describe('createPencilDoubleTapDetector', () => {
  it('detects a double tap: second down shortly after a tap-like first tap nearby', () => {
    const d = createPencilDoubleTapDetector();
    expect(tap(d, 1, 100, 100, 1000, 1080)).toBe(false);
    expect(d.onDown({ pointerId: 1, x: 112, y: 104, now: 1220 })).toBe(true);
  });

  it('ignores a long drag stroke as the first contact', () => {
    const d = createPencilDoubleTapDetector();
    expect(d.onDown({ pointerId: 1, x: 100, y: 100, now: 1000 })).toBe(false);
    d.onUp({ pointerId: 1, x: 260, y: 180, now: 1500 });
    expect(d.onDown({ pointerId: 1, x: 104, y: 102, now: 1560 })).toBe(false);
  });

  it('ignores a second tap that is too far away', () => {
    const d = createPencilDoubleTapDetector();
    expect(tap(d, 1, 100, 100, 1000, 1070)).toBe(false);
    expect(d.onDown({ pointerId: 1, x: 300, y: 300, now: 1200 })).toBe(false);
  });

  it('ignores a second tap that arrives too late', () => {
    const d = createPencilDoubleTapDetector();
    expect(tap(d, 1, 100, 100, 1000, 1070)).toBe(false);
    expect(d.onDown({ pointerId: 1, x: 104, y: 102, now: 1800 })).toBe(false);
  });

  it('consumes the double tap so its release does not prime another one', () => {
    const d = createPencilDoubleTapDetector();
    expect(tap(d, 1, 100, 100, 1000, 1070)).toBe(false);
    expect(d.onDown({ pointerId: 1, x: 104, y: 102, now: 1200 })).toBe(true);
    d.onUp({ pointerId: 1, x: 104, y: 102, now: 1270 });
    expect(d.onDown({ pointerId: 1, x: 104, y: 102, now: 1350 })).toBe(false);
    d.onUp({ pointerId: 1, x: 104, y: 102, now: 1420 });
    expect(d.onDown({ pointerId: 1, x: 104, y: 102, now: 1600 })).toBe(true);
  });
});
