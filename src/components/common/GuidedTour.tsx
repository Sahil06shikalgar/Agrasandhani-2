import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export interface GuidedTourStep {
  /** CSS selector of the element to spotlight. Omit for a centered card. */
  selector?: string;
  title: string;
  body: string;
}

interface GuidedTourProps {
  open: boolean;
  steps: GuidedTourStep[];
  onClose: () => void;
}

interface TargetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const isVisible = (el: Element): boolean => {
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  const cs = window.getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden';
};

const resolveStep = (step: GuidedTourStep): Element | null => {
  if (!step.selector) return null;
  try {
    const el = document.querySelector(step.selector);
    return el && isVisible(el) ? el : null;
  } catch {
    return null;
  }
};

/**
 * Step-by-step guided tour with a spotlight cutout over each target.
 * Steps whose target is absent/hidden on the current screen are skipped
 * automatically; steps without a selector render as centered cards.
 */
export const GuidedTour: React.FC<GuidedTourProps> = ({ open, steps, onClose }) => {
  const [activeSteps, setActiveSteps] = useState<GuidedTourStep[]>([]);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<TargetRect | null>(null);
  const [tipPos, setTipPos] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const measureRafRef = useRef<number | null>(null);

  const step = activeSteps[index] as GuidedTourStep | undefined;

  const measure = useCallback(() => {
    const current = activeSteps[index] as GuidedTourStep | undefined;
    if (!current?.selector) {
      setRect(null);
      return;
    }
    const el = resolveStep(current);
    if (!el) {
      setRect(null);
      return;
    }
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const read = () => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) {
        setRect(null);
        return;
      }
      setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
    };
    if (measureRafRef.current) window.cancelAnimationFrame(measureRafRef.current);
    measureRafRef.current = window.requestAnimationFrame(read);
  }, [activeSteps, index]);

  useEffect(() => {
    if (!open) return;
    const resolvable = steps.filter((s) => !s.selector || resolveStep(s));
    setActiveSteps(resolvable.length > 0 ? resolvable : steps);
    setIndex(0);
    setRect(null);
    setTipPos(null);
  }, [open, steps]);

  useEffect(() => {
    if (!open || activeSteps.length === 0) return;
    measure();
    rootRef.current?.focus({ preventScroll: true });
  }, [open, activeSteps, measure]);

  useEffect(() => {
    if (!open) return;
    const onResizeOrScroll = () => measure();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
      if (measureRafRef.current) window.cancelAnimationFrame(measureRafRef.current);
    };
  }, [open, measure]);

  useLayoutEffect(() => {
    const tip = tipRef.current;
    if (!tip || !open) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 14;
    const tipW = tip.offsetWidth;
    const tipH = tip.offsetHeight;
    if (tipW === 0 || tipH === 0) return;
    const clamp = (v: number, min: number, max: number) =>
      Math.max(min, Math.min(max, v));
    const centeredX = vw / 2 - tipW / 2;
    const left = rect
      ? clamp(rect.x + rect.w / 2 - tipW / 2, margin, Math.max(margin, vw - margin - tipW))
      : clamp(centeredX, margin, Math.max(margin, vw - margin - tipW));
    let top: number;
    if (!rect) {
      top = vh / 2 - tipH / 2;
    } else if (rect.y + rect.h + gap + tipH <= vh - margin) {
      top = rect.y + rect.h + gap;
    } else if (rect.y - gap - tipH >= margin) {
      top = rect.y - gap - tipH;
    } else {
      top = clamp(
        rect.y + rect.h + gap,
        margin,
        Math.max(margin, vh - margin - tipH)
      );
    }
    setTipPos((prev) =>
      prev && Math.abs(prev.top - top) < 1 && Math.abs(prev.left - left) < 1
        ? prev
        : { top, left }
    );
  }, [open, rect, index, activeSteps]);

  if (!open || !step) return null;

  const isFirst = index === 0;
  const isLast = index === activeSteps.length - 1;
  const next = () => {
    if (isLast) onClose();
    else setIndex((i) => Math.min(i + 1, activeSteps.length - 1));
  };
  const back = () => setIndex((i) => Math.max(i - 1, 0));

  const onKeyDown = (e: React.KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    const inField =
      !!target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable);
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (inField) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      back();
    }
  };

  const pad = 8;
  return (
    <div
      className="guided-tour-root"
      role="dialog"
      aria-modal="true"
      aria-label="Guided tour of the home screen"
      tabIndex={-1}
      ref={rootRef}
      onKeyDown={onKeyDown}
    >
      <div className="guided-tour-backdrop" />
      {rect && (
        <div
          className="guided-tour-highlight"
          style={{
            left: rect.x - pad,
            top: rect.y - pad,
            width: rect.w + pad * 2,
            height: rect.h + pad * 2,
          }}
        />
      )}
      <div
        className="guided-tour-tip"
        ref={tipRef}
        style={
          tipPos
            ? { top: tipPos.top, left: tipPos.left }
            : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
        }
      >
        <div className="guided-tour-tip-head">
          <h3 className="guided-tour-title">{step.title}</h3>
          <button
            type="button"
            className="icon-btn guided-tour-close"
            onClick={onClose}
            aria-label="Close guided tour"
            title="Close tour"
          >
            <X size={16} />
          </button>
        </div>
        <div aria-live="polite">
          <p className="guided-tour-body">{step.body}</p>
        </div>
        <div className="guided-tour-progress" aria-hidden="true">
          <div
            className="guided-tour-progress-bar"
            style={{ width: `${((index + 1) / activeSteps.length) * 100}%` }}
          />
        </div>
        <div className="guided-tour-meta">
          <span>
            Step {index + 1} of {activeSteps.length}
          </span>
          <span>← → keys navigate</span>
        </div>
        <div className="guided-tour-actions">
          <button
            type="button"
            className="btn btn-ghost btn-xs"
            onClick={onClose}
          >
            Skip tour
          </button>
          <span className="guided-tour-spacer" />
          <button
            type="button"
            className="btn btn-secondary btn-xs"
            onClick={back}
            disabled={isFirst}
          >
            Back
          </button>
          <button type="button" className="btn btn-primary btn-xs" onClick={next}>
            {isLast ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default GuidedTour;
