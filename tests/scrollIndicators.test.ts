import { describe, expect, it } from 'vitest';
import {
  annotationIndicatorInputs,
  buildScrollIndicators,
  indicatorTopPercent,
} from '../src/lib/scrollIndicators';

describe('scrollIndicators', () => {
  it('maps pages to evenly spaced percents and clamps out-of-range pages', () => {
    expect(indicatorTopPercent(1, 10)).toBe(5);
    expect(indicatorTopPercent(10, 10)).toBe(95);
    expect(indicatorTopPercent(99, 10)).toBe(95);
    expect(indicatorTopPercent(0, 10)).toBe(5);
    expect(indicatorTopPercent(3, 0)).toBe(0);
  });

  it('dedupes by kind+page, drops invalid pages, and sorts down the document', () => {
    const out = buildScrollIndicators(100, [
      { pageNumber: 50, kind: 'highlight', label: 'b' },
      { pageNumber: 10, kind: 'search', label: 'a' },
      { pageNumber: 50, kind: 'highlight', label: 'dup' },
      { pageNumber: 101, kind: 'bookmark', label: 'invalid' },
      { pageNumber: 50, kind: 'comment', label: 'c' },
      { pageNumber: 10, kind: 'highlight', label: 'a2' },
    ]);
    expect(out.map((o) => `${o.kind}:${o.pageNumber}`)).toEqual([
      'highlight:10',
      'search:10',
      'highlight:50',
      'comment:50',
    ]);
  });

  it('returns no indicators for an empty document', () => {
    expect(buildScrollIndicators(0, [{ pageNumber: 1, kind: 'search', label: 'x' }])).toEqual([]);
  });

  it('maps annotations to highlight/comment inputs and skips ink', () => {
    const inputs = annotationIndicatorInputs([
      { id: '1', pageNumber: 3, annotationType: 'highlight', selectedText: 'key clause' },
      { id: '2', pageNumber: 4, annotationType: 'comment', selectedText: '' },
      { id: '3', pageNumber: 5, annotationType: 'ink', selectedText: '' },
      { id: '4', pageNumber: 6, annotationType: 'underline', selectedText: 'term' },
    ]);
    expect(inputs.map((i) => i.kind)).toEqual(['highlight', 'comment', 'highlight']);
    expect(inputs[0].label).toContain('key clause');
  });
});
