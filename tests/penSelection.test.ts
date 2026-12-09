import { describe, expect, it, vi } from 'vitest';
import {
  buildSelectionRange,
  isCaretInside,
  resolveCaret,
  tryCapturePointer,
  tryReleasePointerCapture,
  type CaretPosition,
} from '../src/lib/penSelection';

function setupTextLayer(): { layer: HTMLDivElement; first: Text; second: Text } {
  const layer = document.createElement('div');
  const a = document.createElement('span');
  a.textContent = 'Alpha beta';
  const b = document.createElement('span');
  b.textContent = 'gamma delta';
  layer.append(a, b);
  document.body.appendChild(layer);
  return { layer, first: a.firstChild as Text, second: b.firstChild as Text };
}

describe('pen selection helpers', () => {
  it('builds a forward range between two text carets', () => {
    const { first, second } = setupTextLayer();
    const range = buildSelectionRange(
      { node: first, offset: 2 },
      { node: second, offset: 3 }
    );
    expect(range.toString()).toBe('pha beta' + 'gam');
  });

  it('builds the same range when dragging backwards', () => {
    const { first, second } = setupTextLayer();
    const range = buildSelectionRange(
      { node: second, offset: 3 },
      { node: first, offset: 2 }
    );
    expect(range.toString()).toBe('pha beta' + 'gam');
  });

  it('recognizes carets inside the text layer', () => {
    const { layer, first } = setupTextLayer();
    expect(isCaretInside(layer, { node: first, offset: 0 })).toBe(true);
    expect(isCaretInside(layer, null)).toBe(false);
    expect(isCaretInside(layer, { node: document.body, offset: 0 })).toBe(false);
  });

  it('keeps the last valid caret when the pointer leaves the text layer', () => {
    const { layer, first } = setupTextLayer();
    const last: CaretPosition = { node: first, offset: 4 };
    expect(resolveCaret(layer, { node: document.body, offset: 0 }, last)).toBe(last);
    const valid: CaretPosition = { node: first, offset: 1 };
    expect(resolveCaret(layer, valid, last)).toBe(valid);
    expect(resolveCaret(layer, null, null)).toBeNull();
  });

  it('captures the pointer on the drag target so out-of-bounds moves keep arriving', () => {
    const el = document.createElement('div');
    const setPointerCapture = vi.fn();
    Object.assign(el, { setPointerCapture });
    tryCapturePointer(el, 7);
    expect(setPointerCapture).toHaveBeenCalledWith(7);
  });

  it('swallows pointer-capture failures from synthetic or released pointers', () => {
    const el = document.createElement('div');
    Object.assign(el, {
      setPointerCapture: vi.fn(() => {
        throw new Error('Invalid pointerId');
      }),
    });
    expect(() => tryCapturePointer(el, 7)).not.toThrow();
    expect(() => tryCapturePointer(null, 7)).not.toThrow();
    expect(() => tryCapturePointer(undefined, 7)).not.toThrow();
  });

  it('releases the pointer only while capture is held', () => {
    const el = document.createElement('div');
    const releasePointerCapture = vi.fn();
    const hasPointerCapture = vi.fn(() => true);
    Object.assign(el, { releasePointerCapture, hasPointerCapture });
    tryReleasePointerCapture(el, 7);
    expect(hasPointerCapture).toHaveBeenCalledWith(7);
    expect(releasePointerCapture).toHaveBeenCalledWith(7);

    hasPointerCapture.mockReturnValue(false);
    releasePointerCapture.mockClear();
    tryReleasePointerCapture(el, 7);
    expect(releasePointerCapture).not.toHaveBeenCalled();
  });

  it('swallows pointer-release failures and missing targets', () => {
    const el = document.createElement('div');
    Object.assign(el, {
      hasPointerCapture: vi.fn(() => {
        throw new Error('no such pointer');
      }),
      releasePointerCapture: vi.fn(() => {
        throw new Error('already released');
      }),
    });
    expect(() => tryReleasePointerCapture(el, 7)).not.toThrow();
    expect(() => tryReleasePointerCapture(null, 7)).not.toThrow();
    expect(() => tryReleasePointerCapture(undefined, 7)).not.toThrow();
  });
});
