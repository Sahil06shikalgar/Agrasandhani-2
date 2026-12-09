/**
 * Common zoom bridge: one navbar zoom control drives whichever space
 * (PDF / workspace canvas / notes) the user last interacted with.
 * Spaces announce focus + their current zoom % via window events;
 * the Shell owns the active-space state shown in the navbar.
 */
export type ZoomSpace = 'pdf' | 'workspace' | 'notes';
export type ZoomAction = 'in' | 'out' | 'reset';

export const SPACE_FOCUS_EVENT = 'agrasandhani:space-focus';
export const ZOOM_ACTION_EVENT = 'agrasandhani:zoom-action';
export const ZOOM_CHANGED_EVENT = 'agrasandhani:zoom-changed';

export function dispatchSpaceFocus(space: ZoomSpace): void {
  window.dispatchEvent(new CustomEvent(SPACE_FOCUS_EVENT, { detail: { space } }));
}

export function dispatchZoomAction(space: ZoomSpace, action: ZoomAction): void {
  window.dispatchEvent(
    new CustomEvent(ZOOM_ACTION_EVENT, { detail: { space, action } })
  );
}

export function dispatchZoomChanged(space: ZoomSpace, percent: number): void {
  window.dispatchEvent(
    new CustomEvent(ZOOM_CHANGED_EVENT, { detail: { space, percent } })
  );
}
