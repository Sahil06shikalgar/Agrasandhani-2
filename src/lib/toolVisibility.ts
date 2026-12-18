import type { UserSettings } from '../types/agrasandhani';

/**
 * Tool/shortcut visibility catalogue.
 *
 * Tools that don't need a permanent shortcut live here instead: the user
 * turns them off in Settings → Tools & shortcuts and the rails simply stop
 * rendering them. Core navigation (view switching, open/close rails) is
 * deliberately NOT catalogued — it always stays.
 */
export interface ToolCatalogEntry {
  id: string;
  label: string;
  group: 'Workspace' | 'PDF' | 'Notes';
}

export const TOOL_CATALOG: ToolCatalogEntry[] = [
  { id: 'wsAddNote', label: 'Add note (quick card)', group: 'Workspace' },
  { id: 'wsArrange', label: 'Arrange cards in grid', group: 'Workspace' },
  { id: 'wsConnect', label: 'Connect cards', group: 'Workspace' },
  { id: 'wsMagic', label: 'Magic Pencil — make connections', group: 'Workspace' },
  { id: 'wsPen', label: 'Pen — draw freehand', group: 'Workspace' },
  { id: 'wsEraser', label: 'Eraser', group: 'Workspace' },
  { id: 'pdfHighlight', label: 'Text select & highlight', group: 'PDF' },
  { id: 'pdfMagic', label: 'Magic Pencil — link pages & notes', group: 'PDF' },
  { id: 'pdfPen', label: 'Freehand pen', group: 'PDF' },
  { id: 'pdfCapture', label: 'Capture area', group: 'PDF' },
  { id: 'pdfMove', label: 'Select & move annotations', group: 'PDF' },
  { id: 'pdfShapes', label: 'Shapes', group: 'PDF' },
  { id: 'pdfText', label: 'Add text on PDF', group: 'PDF' },
  { id: 'pdfEraser', label: 'Eraser', group: 'PDF' },
  { id: 'pdfStudioTools', label: 'PDF tools (pages, merge, export)', group: 'PDF' },
  { id: 'notesPen', label: 'Pen — draw ink', group: 'Notes' },
  { id: 'notesMagic', label: 'Magic Pencil — link note blocks', group: 'Notes' },
  { id: 'notesEraser', label: 'Eraser', group: 'Notes' },
  { id: 'notesKeyboard', label: 'Keyboard toggle', group: 'Notes' },
];

export function isToolVisible(
  settings: Pick<UserSettings, 'hiddenTools'> | null | undefined,
  toolId: string
): boolean {
  return !(settings?.hiddenTools ?? []).includes(toolId);
}

/** Rail tool ids in their default (factory) order, per rail. */
export const WS_RAIL_ORDER = [
  'wsAddNote',
  'wsArrange',
  'wsViewToggle',
  'wsConnect',
  'wsMagic',
  'wsPen',
  'wsEraser',
] as const;
export const PDF_RAIL_ORDER = [
  'pdfHighlight',
  'pdfMagic',
  'pdfPen',
  'pdfCapture',
  'pdfMove',
  'pdfShapes',
  'pdfText',
  'pdfEraser',
  'pdfStudioTools',
] as const;
export const NOTES_RAIL_ORDER = [
  'notesPen',
  'notesMagic',
  'notesEraser',
  'notesKeyboard',
] as const;

/**
 * Merges a saved custom order with the rail's default order: saved ids
 * first (in saved sequence), any missing ids appended in default order.
 */
export function orderedToolIds(
  defaultOrder: readonly string[],
  savedOrder?: string[] | null
): string[] {
  const defaults = [...defaultOrder];
  const saved = (savedOrder ?? []).filter((id) => defaults.includes(id));
  return [...saved, ...defaults.filter((id) => !saved.includes(id))];
}

/** Moves a tool one step (-1 up / +1 down) within its group's saved order. */
export function moveToolInOrder(
  savedOrder: string[] | undefined,
  defaultOrder: readonly string[],
  toolId: string,
  step: -1 | 1
): string[] {
  const order = orderedToolIds(defaultOrder, savedOrder);
  const from = order.indexOf(toolId);
  const to = Math.min(order.length - 1, Math.max(0, from + step));
  if (from === -1 || from === to) return order;
  order.splice(from, 1);
  order.splice(to, 0, toolId);
  return order;
}

export function withToolVisibility(
  hiddenTools: string[] | undefined,
  toolId: string,
  visible: boolean
): string[] {
  const current = hiddenTools ?? [];
  if (visible) return current.filter((id) => id !== toolId);
  return current.includes(toolId) ? current : [...current, toolId];
}
