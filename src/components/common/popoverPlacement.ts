/**
 * Shared placement for anchored dropdowns/popovers.
 *
 * Usage: attach as a ref callback on the popover element —
 *   <div ref={placePopover} className="compact-menu-popover" ...>
 *
 * On mount (when the open-state renders it) the element is measured
 * against the viewport and flipped to the opposite alignment / upward
 * opening when it would overflow. The visual spec itself lives in
 * app.css under "Unified open-state dropdowns".
 */
export function placePopover(el: HTMLElement | null): void {
  if (!el || typeof window === 'undefined') return;
  el.classList.remove('popover-align-start', 'popover-align-end', 'popover-open-up');
  const margin = 12;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const rect = el.getBoundingClientRect();
  if (rect.right > vw - margin) {
    el.classList.add('popover-align-end');
  } else if (rect.left < margin) {
    el.classList.add('popover-align-start');
  }

  const measured = el.getBoundingClientRect();
  // Flip upward only when there is room above the trigger (~menu height).
  if (measured.bottom > vh - margin && measured.top > measured.height + margin) {
    el.classList.add('popover-open-up');
  }
}
