export interface CaretPosition {
  node: Node;
  offset: number;
}

/** A caret is usable only when it sits inside the PDF text layer. */
export function isCaretInside(
  container: Node,
  caret: CaretPosition | null
): caret is CaretPosition {
  return Boolean(caret && container.contains(caret.node));
}

/**
 * Falls back to the last valid caret when the pointer drifts outside the text
 * layer (margins, gaps between lines), so a pen drag keeps extending instead
 * of freezing.
 */
export function resolveCaret(
  container: Node,
  caret: CaretPosition | null,
  lastValid: CaretPosition | null
): CaretPosition | null {
  if (isCaretInside(container, caret)) return caret;
  return lastValid;
}

/**
 * Best-effort pointer capture for a pen-selection drag.
 *
 * Capturing on the text layer keeps pointermove events flowing to its
 * handler even when the pointer drifts off the layer (margins, gaps, other
 * pages' overlays), so the selection keeps extending instead of freezing
 * when the pointer leaves the hit element. Capture can throw for synthetic
 * pointers or pointers that are already gone, so failures are swallowed and
 * the drag continues uncaptured, matching the inline capture elsewhere in
 * PdfPageView.
 */
export function tryCapturePointer(
  target: Element | null | undefined,
  pointerId: number
): void {
  try {
    target?.setPointerCapture(pointerId);
  } catch {
    // Ignore capture failure on synthetic/already-released pointers
  }
}

/** Releases a capture taken by {@link tryCapturePointer}, if still held. */
export function tryReleasePointerCapture(
  target: Element | null | undefined,
  pointerId: number
): void {
  try {
    if (target?.hasPointerCapture?.(pointerId)) {
      target.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore release failure on synthetic/already-released pointers
  }
}

/** Builds a selection range from an anchor to the current caret, either direction. */
export function buildSelectionRange(anchor: CaretPosition, caret: CaretPosition): Range {
  const range = document.createRange();
  const cmp = anchor.node.compareDocumentPosition(caret.node);
  const forward =
    anchor.node === caret.node
      ? anchor.offset <= caret.offset
      : (cmp & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  if (forward) {
    range.setStart(anchor.node, anchor.offset);
    range.setEnd(caret.node, caret.offset);
  } else {
    range.setStart(caret.node, caret.offset);
    range.setEnd(anchor.node, anchor.offset);
  }
  return range;
}
