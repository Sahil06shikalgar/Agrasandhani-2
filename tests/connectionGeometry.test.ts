import { describe, expect, it } from 'vitest';
import {
  buildCurvedConnection,
  evaluateCubicBezier,
  getEdgeAnchor,
} from '../src/lib/connectionGeometry';

describe('Workspace Curved Connection Geometry', () => {
  it('places endpoints on card edges with outward perpendicular tangents', () => {
    const leftBox = { x: 100, y: 200, w: 260, h: 140 };
    const rightBox = { x: 600, y: 220, w: 260, h: 140 };

    const horizontal = buildCurvedConnection(leftBox, rightBox);
    expect(horizontal.start.side).toBe('right');
    expect(horizontal.end.side).toBe('left');
    // Perpendicular outward horizontal tangents have identical y
    expect(horizontal.c1.y).toBeCloseTo(horizontal.start.y, 4);
    expect(horizontal.c1.x).toBeGreaterThan(horizontal.start.x);
    expect(horizontal.c2.y).toBeCloseTo(horizontal.end.y, 4);
    expect(horizontal.c2.x).toBeLessThan(horizontal.end.x);

    const topBox = { x: 200, y: 80, w: 240, h: 120 };
    const bottomBox = { x: 220, y: 420, w: 240, h: 120 };
    const vertical = buildCurvedConnection(topBox, bottomBox);
    expect(vertical.start.side).toBe('bottom');
    expect(vertical.end.side).toBe('top');
    // Perpendicular outward vertical tangents have identical x
    expect(vertical.c1.x).toBeCloseTo(vertical.start.x, 4);
    expect(vertical.c1.y).toBeGreaterThan(vertical.start.y);
    expect(vertical.c2.x).toBeCloseTo(vertical.end.x, 4);
    expect(vertical.c2.y).toBeLessThan(vertical.end.y);
  });

  it('computes midpoint directly on the cubic Bézier and clamps short-distance handles', () => {
    const a = { x: 50, y: 50, w: 120, h: 80 };
    const b = { x: 190, y: 55, w: 120, h: 80 };

    const curve = buildCurvedConnection(a, b);
    const expectedMid = evaluateCubicBezier(curve.start, curve.c1, curve.c2, curve.end, 0.5);
    expect(curve.midpoint.x).toBeCloseTo(expectedMid.x, 4);
    expect(curve.midpoint.y).toBeCloseTo(expectedMid.y, 4);

    // Handle offset stays clamped within [36, 160]
    const handleOffset = Math.hypot(curve.c1.x - curve.start.x, curve.c1.y - curve.start.y);
    expect(handleOffset).toBeGreaterThanOrEqual(36);
    expect(handleOffset).toBeLessThanOrEqual(160);

    const edge = getEdgeAnchor(a, { x: 400, y: 90 }, 2);
    expect(edge.x).toBeCloseTo(a.x + a.w + 2, 4);
  });
});
