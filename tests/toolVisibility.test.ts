import { describe, expect, it } from 'vitest';
import {
  TOOL_CATALOG,
  isToolVisible,
  moveToolInOrder,
  orderedToolIds,
  withToolVisibility,
} from '../src/lib/toolVisibility';

describe('tool visibility catalogue', () => {
  it('shows every tool by default', () => {
    for (const tool of TOOL_CATALOG) {
      expect(isToolVisible(null, tool.id)).toBe(true);
      expect(isToolVisible({ hiddenTools: [] }, tool.id)).toBe(true);
    }
  });

  it('hides only listed tools', () => {
    const settings = { hiddenTools: ['wsArrange', 'pdfEraser'] };
    expect(isToolVisible(settings, 'wsArrange')).toBe(false);
    expect(isToolVisible(settings, 'pdfEraser')).toBe(false);
    expect(isToolVisible(settings, 'wsPen')).toBe(true);
  });

  it('toggles without duplicates', () => {
    let hidden = withToolVisibility([], 'wsPen', false);
    hidden = withToolVisibility(hidden, 'wsPen', false);
    expect(hidden).toEqual(['wsPen']);
    hidden = withToolVisibility(hidden, 'wsPen', true);
    expect(hidden).toEqual([]);
    expect(withToolVisibility(undefined, 'pdfPen', false)).toEqual(['pdfPen']);
  });

  it('orders tools by saved order with defaults appended', () => {
    expect(orderedToolIds(['a', 'b', 'c'], ['c', 'a'])).toEqual(['c', 'a', 'b']);
    expect(orderedToolIds(['a', 'b'], null)).toEqual(['a', 'b']);
    expect(orderedToolIds(['a', 'b'], ['x', 'b'])).toEqual(['b', 'a']);
  });

  it('moves a tool up/down within its rail order', () => {
    expect(moveToolInOrder(undefined, ['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveToolInOrder(['a', 'c', 'b'], ['a', 'b', 'c'], 'a', 1)).toEqual(['c', 'a', 'b']);
    expect(moveToolInOrder(undefined, ['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
  });

  it('catalogue covers workspace, pdf and notes groups', () => {
    const groups = new Set(TOOL_CATALOG.map((t) => t.group));
    expect(groups).toEqual(new Set(['Workspace', 'PDF', 'Notes']));
  });
});
