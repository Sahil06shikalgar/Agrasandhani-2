import React, { useEffect, useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';

/**
 * Wraps one rail tool button with:
 * - a visible 4-dot grip (top-left corner) signalling draggability
 * - long-press (450ms) to enter reorder mode for the whole rail
 * - pointer-drag reordering while in reorder mode
 * The parent rail owns `editing` state and the order itself.
 */

interface RailToolProps {
  toolId: string;
  editing: boolean;
  onEnterEdit: () => void;
  onDragReorder: (clientY: number, startMidpoints: { id: string; mid: number }[]) => void;
  children: React.ReactNode;
}

export const LONG_PRESS_MS = 450;

export const RailTool: React.FC<RailToolProps> = ({
  toolId,
  editing,
  onEnterEdit,
  onDragReorder,
  children,
}) => {
  const timerRef = useRef<number | null>(null);
  const draggingRef = useRef(false);
  const pressingRef = useRef<{ active: boolean; pointerId?: number }>({ active: false });
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const startMidpointsRef = useRef<{ id: string; mid: number }[]>([]);

  const captureMidpoints = () => {
    const rail = wrapRef.current?.closest<HTMLElement>(
      '.floating-right-rail, .floating-left-rail'
    );
    if (!rail) return;
    startMidpointsRef.current = [...rail.querySelectorAll<HTMLElement>('[data-tool-id]')].map(
      (el) => {
        const r = el.getBoundingClientRect();
        return { id: el.dataset.toolId ?? '', mid: r.top + r.height / 2 };
      }
    );
  };

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  return (
    <div
      ref={wrapRef}
      className={`rail-tool ${editing ? 'editing' : ''}`}
      data-tool-id={toolId}
      style={editing ? { touchAction: 'none' } : undefined}
      onPointerDown={(e) => {
        pressingRef.current = { active: true, pointerId: e.pointerId };
        if (editing) {
          draggingRef.current = true;
          captureMidpoints();
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore synthetic capture failure
          }
        } else {
          clearTimer();
          timerRef.current = window.setTimeout(() => {
            timerRef.current = null;
            onEnterEdit();
            // Still holding from the long-press: this same press becomes the drag.
            if (pressingRef.current.active) {
              captureMidpoints();
              if (pressingRef.current.pointerId !== undefined) {
                try {
                  wrapRef.current?.setPointerCapture(pressingRef.current.pointerId as number);
                } catch {
                  // Ignore synthetic capture failure
                }
              }
              draggingRef.current = true;
            }
          }, LONG_PRESS_MS);
        }
      }}
      onPointerMove={(e) => {
        if (editing && draggingRef.current)
          onDragReorder(e.clientY, startMidpointsRef.current);
      }}
      onPointerUp={() => {
        clearTimer();
        pressingRef.current = { active: false };
        draggingRef.current = false;
      }}
      onPointerCancel={() => {
        clearTimer();
        pressingRef.current = { active: false };
        draggingRef.current = false;
      }}
      onContextMenu={(e) => {
        if (editing) e.preventDefault();
      }}
    >
      {children}
    </div>
  );
};

/** Computes the new order when dragging `activeId` to clientY inside a rail. */
export function computeReorder(
  container: HTMLElement,
  activeId: string,
  clientY: number,
  currentOrder: string[]
): string[] | null {
  const items = [...container.querySelectorAll<HTMLElement>('[data-tool-id]')];
  if (items.length < 2) return null;
  const midpoints = items.map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.dataset.toolId ?? '', mid: r.top + r.height / 2 };
  });
  let toIndex = midpoints.findIndex((m) => clientY < m.mid);
  if (toIndex === -1) toIndex = midpoints.length - 1;
  const fromIndex = currentOrder.indexOf(activeId);
  if (fromIndex === -1) return null;
  const next = [...currentOrder];
  next.splice(fromIndex, 1);
  const insertAt = Math.min(next.length, Math.max(0, toIndex > fromIndex ? toIndex - 1 : toIndex));
  if (insertAt === fromIndex) return null;
  next.splice(insertAt, 0, activeId);
  return next;
}


export interface BarPosition {
  x: number;
  y: number;
}

/**
 * Draggable floating-bar positioning: the whole toolbar moves by its top
 * 4-dot grip handle and remembers where the user put it (per storageKey).
 */
export function useFloatingBarDrag(
  storageKey: string,
  opts?: { fixed?: boolean; barRef?: React.RefObject<HTMLElement | null> }
) {
  const [pos, setPos] = useState<BarPosition | null>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<BarPosition>;
      if (typeof parsed.x === 'number' && Number.isFinite(parsed.x) && typeof parsed.y === 'number' && Number.isFinite(parsed.y)) {
        return { x: parsed.x, y: parsed.y };
      }
      return null;
    } catch {
      return null;
    }
  });
  const barRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!pos) return;
    const clampToBounds = () => {
      const bar = opts?.barRef?.current ?? barRef.current;
      if (!bar) return;
      const br = bar.getBoundingClientRect();
      if (br.width === 0 || br.height === 0) return;
      const cr = opts?.fixed
        ? { width: window.innerWidth, height: window.innerHeight }
        : ((bar.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? null);
      if (!cr || cr.width === 0 || cr.height === 0) return;
      const maxX = Math.max(0, cr.width - br.width);
      const maxY = Math.max(0, cr.height - br.height);
      const nextX = Math.min(Math.max(0, pos.x), maxX);
      const nextY = Math.min(Math.max(0, pos.y), maxY);
      if (Math.abs(nextX - pos.x) > 1 || Math.abs(nextY - pos.y) > 1) {
        setPos({ x: nextX, y: nextY });
      }
    };
    clampToBounds();
    window.addEventListener('resize', clampToBounds);
    return () => window.removeEventListener('resize', clampToBounds);
  }, [pos, opts?.fixed, opts?.barRef]);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    width: number;
    height: number;
    contW: number;
    contH: number;
  } | null>(null);

  const onHandlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const bar = e.currentTarget.closest<HTMLElement>(
      '.floating-left-rail, .floating-right-rail'
    );
    if (!bar) return;
    barRef.current = bar;
    const br = bar.getBoundingClientRect();
    // Screen-fixed bars (position:fixed) have no offsetParent; drag in
    // viewport coordinates so the stored position stays put on screen
    // regardless of pane resizing.
    const cr = opts?.fixed
      ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
      : ((bar.offsetParent as HTMLElement | null)?.getBoundingClientRect() ?? null);
    if (!cr) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: br.left - cr.left,
      origY: br.top - cr.top,
      width: br.width,
      height: br.height,
      contW: cr.width,
      contH: cr.height,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic capture failure
    }
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const x = Math.min(
      Math.max(0, d.origX + (e.clientX - d.startX)),
      Math.max(0, d.contW - d.width)
    );
    const y = Math.min(
      Math.max(0, d.origY + (e.clientY - d.startY)),
      Math.max(0, d.contH - d.height)
    );
    setPos({ x, y });
    try {
      localStorage.setItem(storageKey, JSON.stringify({ x, y }));
    } catch {
      // ignore
    }
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null;
  };

  const barStyle: React.CSSProperties | undefined = pos
    ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto', transform: 'none' }
    : undefined;

  return { pos, barStyle, onHandlePointerDown, onHandlePointerMove, onHandlePointerUp };
}

/** The 4-dot grip at the TOP of a floating bar — drag the whole bar by it. */
export const RailBarGrip: React.FC<{
  onPointerDown: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLElement>) => void;
  label: string;
}> = ({ onPointerDown, onPointerMove, onPointerUp, label }) => (
  <div
    className="rail-bar-grip"
    role="button"
    tabIndex={0}
    aria-label={label}
    title="Drag to move this toolbar"
    onPointerDown={onPointerDown}
    onPointerMove={onPointerMove}
    onPointerUp={onPointerUp}
    onPointerCancel={onPointerUp}
    onKeyDown={(e) => {
      if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
    }}
  >
    <GripVertical size={16} aria-hidden="true" />
  </div>
);

/** Reorder using midpoints captured at drag start (stable during the drag). */
export function computeReorderFromMidpoints(
  midpoints: { id: string; mid: number }[],
  activeId: string,
  clientY: number,
  currentOrder: string[]
): string[] | null {
  if (midpoints.length < 2) return null;
  const midById = new Map(midpoints.map((m) => [m.id, m.mid]));
  const othersOriginal = midpoints.map((m) => m.id).filter((id) => id !== activeId);
  const desiredIndex = othersOriginal.filter(
    (id) => (midById.get(id) ?? Infinity) < clientY
  ).length;
  const withoutActive = currentOrder.filter((id) => id !== activeId);
  const insertAt = Math.min(withoutActive.length, Math.max(0, desiredIndex));
  const next = [...withoutActive];
  next.splice(insertAt, 0, activeId);
  const unchanged =
    next.length === currentOrder.length &&
    next.every((id, i) => id === currentOrder[i]);
  return unchanged ? null : next;
}
