import type { ActInsertUnit, ActPack, ActSection } from '../types/acts';

export const ACT_NOTE_INLINE_LIMIT = 150_000;
export const ACT_CARD_INLINE_LIMIT = 60_000;
export const ACT_REF_PREFIX = 'actref:';
export const ACT_SECTION_MIME = 'text/agrasandhani-act-section';

export interface ActSectionDragPayload {
  packId: string;
  sectionNumber: string;
  title: string;
  html: string;
  text: string;
}

export function parseActSectionDrag(raw: string): ActSectionDragPayload | null {
  try {
    const parsed = JSON.parse(raw) as Partial<ActSectionDragPayload>;
    if (
      typeof parsed.packId === 'string' &&
      typeof parsed.sectionNumber === 'string' &&
      typeof parsed.title === 'string' &&
      typeof parsed.html === 'string' &&
      typeof parsed.text === 'string'
    ) {
      return parsed as ActSectionDragPayload;
    }
    return null;
  } catch {
    return null;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getSectionsForUnit(pack: ActPack, unit: ActInsertUnit): ActSection[] {
  if (unit.kind === 'whole') return pack.sections;
  const wanted = new Set(unit.numbers);
  return pack.sections.filter((section) => wanted.has(section.number));
}

export function actUnitLabel(pack: ActPack, unit: ActInsertUnit): string {
  if (unit.kind === 'whole') return `${pack.shortTitle} ${pack.year} · Full Act`;
  const numbers = unit.numbers;
  if (numbers.length === 1) return `${pack.shortTitle} · Section ${numbers[0]}`;
  const shown = numbers.slice(0, 3).join(', ');
  return `${pack.shortTitle} · Sections ${shown}${numbers.length > 3 ? '…' : ''}`;
}

export function renderActPlainText(pack: ActPack, unit: ActInsertUnit): string {
  const sections = getSectionsForUnit(pack, unit);
  const header = `${pack.title}\nBare Act text as on ${pack.asOn}\n`;
  const body = sections
    .map((section) => {
      const title = section.heading
        ? `Section ${section.number}. ${section.heading}`
        : `Section ${section.number}.`;
      return `${title}\n${section.text}`;
    })
    .join('\n\n');
  return `${header}\n${body}`.trim();
}

const SUBSECTION_START =
  /^\s*(\(\d+[a-z]?\)|\([a-z]{1,2}\)|\((?:i{1,3}|iv|v|vi{1,3}|ix|x{1,3})\)|Explanation\.—|Illustration\.)/i;

/**
 * Splits bare-act section text into readable blocks: one block per
 * subsection/clause/Explanation/Illustration instead of one wall of text.
 */
export function splitSubsectionParagraphs(text: string): string[] {
  const blocks: string[] = [];
  let current = '';
  const flush = () => {
    const cleaned = current.replace(/\s*\n\s*/g, ' ').trim();
    if (cleaned) blocks.push(cleaned);
    current = '';
  };
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    if (SUBSECTION_START.test(line) && current.trim()) flush();
    current += (current ? ' ' : '') + line;
  }
  flush();
  return blocks;
}

/** First line of a section that matches the query (for search previews). */
export function sectionSnippet(section: ActSection, query: string): string {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const lines = section.text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (terms.length > 0) {
    const hit = lines.find((line) =>
      terms.every((term) => line.toLowerCase().includes(term))
    );
    if (hit) return hit.length > 160 ? `${hit.slice(0, 157)}…` : hit;
  }
  const first = lines[0] ?? section.text.replace(/\s+/g, ' ').trim();
  return first.length > 160 ? `${first.slice(0, 157)}…` : first;
}

function paragraphs(text: string): string {
  return splitSubsectionParagraphs(text)
    .map((block) => `<p>${escapeHtml(block)}</p>`)
    .join('');
}

export function renderActHtml(pack: ActPack, unit: ActInsertUnit): string {
  const sections = getSectionsForUnit(pack, unit);
  const parts: string[] = [
    `<h2 class="act-insert-title">${escapeHtml(pack.title)}</h2>`,
    `<p class="act-insert-meta">Bare Act text · as on ${escapeHtml(pack.asOn)}</p>`,
  ];
  for (const section of sections) {
    if (section.chapter) {
      parts.push(`<p class="act-insert-chapter">${escapeHtml(section.chapter)}</p>`);
    }
    parts.push(
      `<h3 class="act-insert-heading">Section ${escapeHtml(section.number)}${
        section.heading ? ` · ${escapeHtml(section.heading)}` : ''
      }</h3>`
    );
    parts.push(paragraphs(section.text));
  }
  return parts.join('');
}

export function encodeUnit(unit: ActInsertUnit): string {
  return unit.kind === 'whole' ? 'whole' : `sections:${unit.numbers.join(',')}`;
}

export function decodeUnit(value: string): ActInsertUnit | null {
  if (value === 'whole') return { kind: 'whole' };
  if (value.startsWith('sections:')) {
    const numbers = value
      .slice('sections:'.length)
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean);
    return numbers.length > 0 ? { kind: 'sections', numbers } : null;
  }
  return null;
}

export function buildActRef(packId: string, unit: ActInsertUnit): string {
  return `${ACT_REF_PREFIX}${packId}:${encodeUnit(unit)}`;
}

export function parseActRef(
  text: string
): { packId: string; unit: ActInsertUnit } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith(ACT_REF_PREFIX)) return null;
  const rest = trimmed.slice(ACT_REF_PREFIX.length);
  const sep = rest.indexOf(':');
  if (sep <= 0) return null;
  const packId = rest.slice(0, sep);
  const unit = decodeUnit(rest.slice(sep + 1));
  return unit ? { packId, unit } : null;
}

export function isActRef(text: string): boolean {
  return parseActRef(text) !== null;
}

export function buildActRefPillHtml(pack: ActPack, unit: ActInsertUnit): string {
  return (
    `<button type="button" class="act-ref-pill" contenteditable="false"` +
    ` data-act-pack="${escapeHtml(pack.id)}"` +
    ` data-act-unit="${escapeHtml(encodeUnit(unit))}">` +
    `${escapeHtml(actUnitLabel(pack, unit))} · Tap to open</button>`
  );
}

export function chooseNoteContent(
  pack: ActPack,
  unit: ActInsertUnit
): { mode: 'inline' | 'ref'; html: string; size: number } {
  const html = renderActHtml(pack, unit);
  if (html.length <= ACT_NOTE_INLINE_LIMIT) return { mode: 'inline', html, size: html.length };
  return { mode: 'ref', html: buildActRefPillHtml(pack, unit), size: html.length };
}

export function chooseCardContent(
  pack: ActPack,
  unit: ActInsertUnit
): { mode: 'inline' | 'ref'; text: string; size: number } {
  const text = renderActPlainText(pack, unit);
  if (text.length <= ACT_CARD_INLINE_LIMIT) return { mode: 'inline', text, size: text.length };
  return { mode: 'ref', text: buildActRef(pack.id, unit), size: text.length };
}
