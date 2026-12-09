/**
 * Inserts an HTML string at the current selection (or at the end of `el`).
 *
 * `document.execCommand('insertHTML')` is deprecated and missing in some
 * webviews, and a throw inside a React effect unmounts the whole app. This
 * helper tries it once and always falls back to plain Range/DOM insertion.
 */
export function insertHtmlAtSelection(el: HTMLElement, html: string): void {
  const selection = window.getSelection();
  let range: Range | null = null;
  if (selection && selection.rangeCount > 0) {
    const current = selection.getRangeAt(0);
    if (el.contains(current.commonAncestorContainer)) {
      range = current;
    }
  }
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
  }

  if (typeof document.execCommand === 'function') {
    try {
      selection?.removeAllRanges();
      selection?.addRange(range);
      if (document.execCommand('insertHTML', false, html)) return;
    } catch {
      // Fall through to DOM insertion.
    }
  }

  range.deleteContents();
  const template = document.createElement('template');
  template.innerHTML = html;
  const fragment = template.content;
  const lastNode = fragment.lastChild;
  range.insertNode(fragment);
  if (lastNode) {
    const after = document.createRange();
    after.setStartAfter(lastNode);
    after.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(after);
  }
}
