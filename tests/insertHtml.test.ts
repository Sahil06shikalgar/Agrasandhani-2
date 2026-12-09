import { describe, expect, it } from 'vitest';
import { insertHtmlAtSelection } from '../src/lib/insertHtml';

describe('insertHtmlAtSelection', () => {
  it('inserts at the caret when the selection is inside the element', () => {
    const el = document.createElement('div');
    el.innerHTML = '<p>Hello world</p>';
    document.body.appendChild(el);
    const text = el.querySelector('p')!.firstChild as Text;

    const range = document.createRange();
    range.setStart(text, 5);
    range.collapse(true);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);

    insertHtmlAtSelection(el, '<strong> brave</strong>');

    expect(el.textContent).toBe('Hello brave world');
  });

  it('appends at the end when there is no selection', () => {
    const el = document.createElement('div');
    el.innerHTML = '<p>First</p>';
    document.body.appendChild(el);
    window.getSelection()?.removeAllRanges();

    insertHtmlAtSelection(el, '<p>Second</p>');

    expect(el.textContent).toBe('FirstSecond');
  });

  it('never throws when execCommand is unavailable or fails', () => {
    const el = document.createElement('div');
    el.innerHTML = '<p>Base</p>';
    document.body.appendChild(el);
    const original = document.execCommand;
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: () => {
        throw new Error('not supported');
      },
    });
    try {
      expect(() => insertHtmlAtSelection(el, '<p>More</p>')).not.toThrow();
      expect(el.textContent).toBe('BaseMore');
    } finally {
      Object.defineProperty(document, 'execCommand', {
        configurable: true,
        value: original,
      });
    }
  });
});
