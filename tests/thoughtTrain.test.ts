import { describe, expect, it } from 'vitest';
import {
  findNearestEdgeCard,
  findSnapCandidate,
  findTrainLinks,
  hasTrainNeighbour,
  sortTrainMembers,
  type CardRect,
} from '../src/lib/thoughtTrain';

const rect = (id: string, x: number, y: number, w = 200, h = 120): CardRect => ({ id, x, y, w, h });

describe('magnetic snap', () => {
  it('snaps to the right edge of a card (horizontal train)', () => {
    const target = rect('a', 100, 100);
    const dragged = rect('b', 100 + 200 + 6 + 18, 104); // 18px past flush
    const snap = findSnapCandidate(dragged, [target]);
    expect(snap?.targetId).toBe('a');
    expect(snap?.side).toBe('right');
    expect(snap?.x).toBe(306);
    expect(snap?.y).toBe(100);
  });

  it('snaps below a card (vertical train)', () => {
    const target = rect('a', 100, 100);
    const dragged = rect('b', 104, 100 + 120 + 6 + 10);
    const snap = findSnapCandidate(dragged, [target]);
    expect(snap?.side).toBe('bottom');
    expect(snap?.y).toBe(226);
    expect(snap?.x).toBe(100);
  });

  it('does not snap when far away', () => {
    const target = rect('a', 100, 100);
    const dragged = rect('b', 500, 400);
    expect(findSnapCandidate(dragged, [target])).toBeNull();
  });

  it('does not snap without overlap on the cross axis', () => {
    const target = rect('a', 100, 100);
    const dragged = rect('b', 324, 500); // flush x but far below
    expect(findSnapCandidate(dragged, [target])).toBeNull();
  });
});

describe('train links', () => {
  const chainOf = (id: string) => (id === 'c' ? null : 't1');

  it('links flush horizontal neighbours in the same train', () => {
    const links = findTrainLinks([rect('a', 0, 0), rect('b', 206, 4), rect('c', 412, 0)], chainOf);
    expect(links).toHaveLength(1);
    expect(links[0].orientation).toBe('horizontal');
    expect(links[0].aId).toBe('a');
    expect(links[0].bId).toBe('b');
  });

  it('links flush vertical neighbours', () => {
    const links = findTrainLinks([rect('a', 0, 0), rect('b', 3, 126)], chainOf);
    expect(links).toHaveLength(1);
    expect(links[0].orientation).toBe('vertical');
  });

  it('ignores cards from other trains and unchained cards', () => {
    const links = findTrainLinks([rect('a', 0, 0), rect('b', 206, 0)], () => null);
    expect(links).toEqual([]);
  });

  it('hasTrainNeighbour reflects adjacency', () => {
    const a = rect('a', 0, 0);
    const b = rect('b', 206, 0);
    expect(hasTrainNeighbour(a, 't1', [a, b], chainOf)).toBe(true);
    const far = rect('b', 600, 0);
    expect(hasTrainNeighbour(a, 't1', [a, far], chainOf)).toBe(false);
  });
});

describe('merge at a distance (edges not touching)', () => {
  it('links same-train cards separated by a gap up to 160 but not beyond', () => {
    const near = findTrainLinks([rect('a', 0, 0), rect('b', 306, 0)], () => 't1');
    expect(near).toHaveLength(1);
    expect(near[0].w).toBe(106); // connector spans the empty gap
    const far = findTrainLinks([rect('a', 0, 0), rect('b', 500, 0)], () => 't1');
    expect(far).toEqual([]);
  });

  it('finds the nearest edge card within merge range', () => {
    const dragged = rect('b', 330, 4);
    const near = findNearestEdgeCard(dragged, [rect('a', 0, 0), rect('c', 900, 0)]);
    expect(near?.targetId).toBe('a');
    expect(near?.gap).toBe(124);
  });

  it('findNearestEdgeCard returns null when everything is far', () => {
    expect(findNearestEdgeCard(rect('b', 900, 0), [rect('a', 0, 0)])).toBeNull();
  });
});

describe('train ordering', () => {
  it('orders horizontal trains by x', () => {
    const sorted = sortTrainMembers([rect('c', 400, 0), rect('a', 0, 0), rect('b', 200, 0)]);
    expect(sorted.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('orders vertical trains by y', () => {
    const sorted = sortTrainMembers([rect('c', 0, 400), rect('a', 0, 0), rect('b', 0, 200)]);
    expect(sorted.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});
