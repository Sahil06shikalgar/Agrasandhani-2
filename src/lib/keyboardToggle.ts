import { Capacitor } from '@capacitor/core';
import { Keyboard as CapacitorKeyboard } from '@capacitor/keyboard';

/**
 * Soft-keyboard toggling that works across platforms.
 *
 * iOS: `Keyboard.show()` is unimplemented — the keyboard only appears when a
 * field is focused from a user gesture. `hide()` (endEditing) does work.
 * Android: `show()`/`hide()` both work.
 *
 * Visibility state must come from the real keyboardDidShow/Hide events,
 * never from an optimistic local boolean.
 */
export async function hideSoftKeyboard(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await CapacitorKeyboard.hide();
  } catch {
    // Plugin unavailable — nothing to hide.
  }
}

/**
 * Shows the keyboard for `target`. The focus must happen synchronously in
 * the tap/click handler (no awaits before it) or iOS ignores the request.
 */
export function showSoftKeyboardFor(target: HTMLElement): void {
  target.focus({ preventScroll: true });
  if (Capacitor.getPlatform() === 'android') {
    CapacitorKeyboard.show().catch(() => {
      // Focus alone usually raises it; ignore plugin failures.
    });
  }
}

/** Subscribes to real keyboard visibility changes. Returns an unsubscribe fn. */
export function subscribeKeyboardVisibility(
  onVisibleChange: (visible: boolean) => void
): () => void {
  if (!Capacitor.isNativePlatform()) return () => {};
  let showHandle: { remove: () => void } | undefined;
  let hideHandle: { remove: () => void } | undefined;
  CapacitorKeyboard.addListener('keyboardDidShow', () => onVisibleChange(true))
    .then((handle) => {
      showHandle = handle;
    })
    .catch(() => {});
  CapacitorKeyboard.addListener('keyboardDidHide', () => onVisibleChange(false))
    .then((handle) => {
      hideHandle = handle;
    })
    .catch(() => {});
  return () => {
    showHandle?.remove();
    hideHandle?.remove();
  };
}
