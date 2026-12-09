import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface PaneToolOptionsPortalProps {
  children: React.ReactNode;
  /** CSS selector for the slot rendered by WorkspaceShell's unified navbar. */
  selector?: string;
  /** Higher priority portals (e.g. Magic Pencil) claim the slot. */
  priority?: number;
}

/**
 * Renders controls into the unified navbar's middle slot
 * ([data-pane-tool-options]) — floating-tool options live IN the navbar,
 * replacing whatever tool options were shown before, never stacking a
 * second toolbar below it. When several panes have tools active, the most
 * recently rendered portal claims the slot and the others hide.
 */
export const PaneToolOptionsPortal: React.FC<PaneToolOptionsPortalProps> = ({
  children,
  selector = '[data-pane-tool-options]',
  priority = 0,
}) => {
  const [target, setTarget] = useState<Element | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTarget(document.querySelector(selector));
  }, [selector]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || !target) return;
    const hasContent = [...wrap.childNodes].some((n) => n.nodeType !== 8); // skip comment placeholders
    if (hasContent) {
      const host = target as HTMLElement;
      const claimed = Number(host.dataset.activePortalPriority ?? 0);
      if (priority < claimed) {
        wrap.style.display = 'none';
        return;
      }
      host.dataset.activePortalPriority = String(priority);
      wrap.style.display = '';
      target.querySelectorAll(':scope > [data-tool-portal]').forEach((el) => {
        if (el === wrap) return;
        const elPriority = Number(
          (el as HTMLElement).dataset.portalPriority ?? 0
        );
        if (elPriority <= priority) (el as HTMLElement).style.display = 'none';
      });
      return () => {
        if (Number(host.dataset.activePortalPriority ?? 0) === priority) {
          delete host.dataset.activePortalPriority;
        }
      };
    }
    return undefined;
  });

  if (!target) return null;
  return createPortal(
    <div
      ref={wrapRef}
      data-tool-portal="true"
      data-portal-priority={priority}
      style={{ display: 'contents' }}
    >
      {children}
    </div>,
    target
  );
};
