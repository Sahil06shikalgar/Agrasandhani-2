import { describe, expect, it } from 'vitest';
import { effectivePencilOnly, touchActsAsPen } from '../src/lib/pencilInput';

describe('FingerDraw helpers', () => {
  it('finger draw overrides pencil-only; otherwise pencil-only stands', () => {
    expect(effectivePencilOnly(true, true)).toBe(false);
    expect(effectivePencilOnly(true, false)).toBe(true);
    expect(effectivePencilOnly(false, true)).toBe(false);
    expect(effectivePencilOnly(false, false)).toBe(false);
  });

  it('only touch counts as pen under finger draw', () => {
    expect(touchActsAsPen('touch', true)).toBe(true);
    expect(touchActsAsPen('touch', false)).toBe(false);
    expect(touchActsAsPen('pen', true)).toBe(false);
    expect(touchActsAsPen('mouse', true)).toBe(false);
  });
});
