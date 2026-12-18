function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function easePower3Out(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

const activeAnimations = new WeakMap<
  HTMLElement,
  { cancel: () => void }
>();

/**
 * Smoothly scrolls a container element using a GSAP-style power3.out
 * requestAnimationFrame tween (with autoKill so user wheel/touch input
 * immediately interrupts the animation).
 */
export function smoothScrollContainerTo(
  container: HTMLElement | null | undefined,
  target: { left?: number; top?: number; duration?: number; ease?: string }
): void {
  if (!container) return;

  activeAnimations.get(container)?.cancel();

  const maxX = Math.max(0, container.scrollWidth - container.clientWidth);
  const maxY = Math.max(0, container.scrollHeight - container.clientHeight);
  const startX = container.scrollLeft;
  const startY = container.scrollTop;
  const endX =
    target.left !== undefined ? Math.min(maxX, Math.max(0, target.left)) : startX;
  const endY =
    target.top !== undefined ? Math.min(maxY, Math.max(0, target.top)) : startY;

  if (
    prefersReducedMotion() ||
    (Math.abs(endX - startX) < 1 && Math.abs(endY - startY) < 1)
  ) {
    container.scrollLeft = endX;
    container.scrollTop = endY;
    return;
  }

  const durationMs = Math.max(120, (target.duration ?? 0.55) * 1000);
  const startTime = performance.now();
  let rafId = 0;
  let cancelled = false;

  const cleanupListeners = () => {
    container.removeEventListener('wheel', onUserInterrupt);
    container.removeEventListener('touchstart', onUserInterrupt);
    container.removeEventListener('pointerdown', onUserInterrupt);
  };

  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
    cleanupListeners();
    activeAnimations.delete(container);
  };

  const onUserInterrupt = () => cancel();

  container.addEventListener('wheel', onUserInterrupt, { passive: true });
  container.addEventListener('touchstart', onUserInterrupt, { passive: true });
  container.addEventListener('pointerdown', onUserInterrupt, { passive: true });
  activeAnimations.set(container, { cancel });

  const step = (now: number) => {
    if (cancelled) return;
    const elapsed = now - startTime;
    const t = Math.min(1, elapsed / durationMs);
    const eased = easePower3Out(t);
    container.scrollLeft = startX + (endX - startX) * eased;
    container.scrollTop = startY + (endY - startY) * eased;
    if (t < 1) {
      rafId = requestAnimationFrame(step);
    } else {
      cancel();
    }
  };

  rafId = requestAnimationFrame(step);
}

/**
 * Smoothly scrolls `container` so `targetEl` is aligned at `start`, `center`,
 * or `nearest`.
 */
export function smoothScrollElementIntoView(
  container: HTMLElement | null | undefined,
  targetEl: HTMLElement | null | undefined,
  options?: { block?: 'start' | 'center' | 'nearest'; duration?: number }
): void {
  if (!targetEl) return;
  if (!container) {
    targetEl.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: options?.block ?? 'start',
    });
    return;
  }

  const cRect = container.getBoundingClientRect();
  const tRect = targetEl.getBoundingClientRect();
  const block = options?.block ?? 'start';

  let targetTop = container.scrollTop + (tRect.top - cRect.top);
  if (block === 'center') {
    targetTop -= Math.max(0, (cRect.height - tRect.height) * 0.5);
  } else if (block === 'nearest') {
    if (tRect.top >= cRect.top && tRect.bottom <= cRect.bottom) {
      return;
    }
    if (tRect.bottom > cRect.bottom) {
      targetTop = container.scrollTop + (tRect.bottom - cRect.bottom) + 16;
    } else {
      targetTop -= 16;
    }
  } else {
    targetTop = Math.max(0, targetTop - 12);
  }

  smoothScrollContainerTo(container, {
    top: targetTop,
    duration: options?.duration ?? 0.5,
  });
}
