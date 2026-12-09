import type { WorkspaceData } from '../types/agrasandhani';
import { stripHtmlToText } from './projectSearch';

export interface ChronologySource {
  kind: 'excerpt' | 'idea' | 'note';
  id: string;
  title: string;
  documentId?: string;
  documentTitle?: string;
  pageNumber?: number;
}

export interface ChronologyEvent {
  /** YYYY-MM-DD (day defaults to 01 for month/year precision). */
  dateISO: string;
  precision: 'day' | 'month' | 'year';
  matchedText: string;
  snippet: string;
  source: ChronologySource;
}

export interface ExtractedDate {
  dateISO: string;
  precision: 'day' | 'month' | 'year';
  matchedText: string;
  index: number;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function validDayMonth(day: number, month: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

function toISO(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

interface RawMatch {
  start: number;
  end: number;
  dateISO: string;
  precision: 'day' | 'month' | 'year';
  matchedText: string;
}

/**
 * Rule-based date extraction (no AI): ISO dates, DD/MM/YYYY (Indian order,
 * swapped when only the second field can be a month), "12 Jan 2024",
 * "Jan 12, 2024", "Jan 2024", and bare years. More specific patterns claim
 * their spans first so a year inside a full date is not double-counted.
 */
export function extractDatesFromText(text: string): ExtractedDate[] {
  const matches: RawMatch[] = [];
  const claimed: Array<[number, number]> = [];
  const claim = (m: RawMatch): boolean => {
    if (claimed.some(([s, e]) => m.start < e && m.end > s)) return false;
    claimed.push([m.start, m.end]);
    matches.push(m);
    return true;
  };

  const run = (re: RegExp, toRaw: (g: RegExpExecArray) => RawMatch | null) => {
    let m: RegExpExecArray | null;
    const r = new RegExp(re.source, 'gi');
    while ((m = r.exec(text)) !== null) {
      const raw = toRaw(m);
      if (raw) claim(raw);
      if (m.index === r.lastIndex) r.lastIndex += 1;
    }
  };

  // ISO 2024-01-12
  run(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => {
    const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    return validDayMonth(d, mo)
      ? { start: m.index, end: m.index + m[0].length, dateISO: toISO(y, mo, d), precision: 'day' as const, matchedText: m[0] }
      : null;
  });
  // DD/MM/YYYY or DD-MM-YYYY (swap when first field cannot be a day-of-month month)
  run(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g, (m) => {
    let a = Number(m[1]), b = Number(m[2]);
    const y = Number(m[3]);
    if (b > 12 && a <= 12) [a, b] = [b, a];
    return validDayMonth(a, b)
      ? { start: m.index, end: m.index + m[0].length, dateISO: toISO(y, b, a), precision: 'day' as const, matchedText: m[0] }
      : null;
  });
  // 12 Jan 2024 / 12 January, 2024
  run(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?,?\s+(\d{4})\b/g, (m) => {
    const d = Number(m[1]);
    const mo = MONTHS[m[2].toLowerCase().slice(0, 3)];
    const y = Number(m[3]);
    return mo && validDayMonth(d, mo)
      ? { start: m.index, end: m.index + m[0].length, dateISO: toISO(y, mo, d), precision: 'day' as const, matchedText: m[0] }
      : null;
  });
  // Jan 12, 2024
  run(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/g, (m) => {
    const mo = MONTHS[m[1].toLowerCase().slice(0, 3)];
    const d = Number(m[2]);
    const y = Number(m[3]);
    return mo && validDayMonth(d, mo)
      ? { start: m.index, end: m.index + m[0].length, dateISO: toISO(y, mo, d), precision: 'day' as const, matchedText: m[0] }
      : null;
  });
  // Jan 2024 (month precision)
  run(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{4})\b/g, (m) => {
    const mo = MONTHS[m[1].toLowerCase().slice(0, 3)];
    const y = Number(m[2]);
    return mo
      ? { start: m.index, end: m.index + m[0].length, dateISO: toISO(y, mo, 1), precision: 'month' as const, matchedText: m[0] }
      : null;
  });
  // Bare year 1900–2099 (year precision)
  run(/\b((?:19|20)\d{2})\b/g, (m) => ({
    start: m.index, end: m.index + m[0].length, dateISO: `${m[1]}-01-01`, precision: 'year' as const, matchedText: m[0],
  }));

  return matches
    .sort((a, b) => a.start - b.start)
    .map((m) => ({ dateISO: m.dateISO, precision: m.precision, matchedText: m.matchedText, index: m.start }));
}

function snippetAround(text: string, index: number, length: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const start = Math.max(0, Math.min(index, clean.length) - 40);
  const end = Math.min(clean.length, start + length + 80);
  const slice = clean.slice(start, end).trim();
  return `${start > 0 ? '…' : ''}${slice}${end < clean.length ? '…' : ''}`;
}

function eventsFromText(text: string, source: ChronologySource): ChronologyEvent[] {
  if (!text.trim()) return [];
  return extractDatesFromText(text).map((d) => ({
    dateISO: d.dateISO,
    precision: d.precision,
    matchedText: d.matchedText,
    snippet: snippetAround(text, d.index, d.matchedText.length),
    source,
  }));
}

/** All dated events across excerpts, ideas, and notes, oldest first. */
export function buildChronology(workspace: WorkspaceData): ChronologyEvent[] {
  const events: ChronologyEvent[] = [];
  for (const ex of workspace.excerpts ?? []) {
    events.push(
      ...eventsFromText(`${ex.text} ${ex.comment ?? ''}`, {
        kind: 'excerpt',
        id: ex.id,
        title: `${ex.documentTitle || 'Document'} · p. ${ex.pageNumber}`,
        documentId: ex.documentId,
        documentTitle: ex.documentTitle,
        pageNumber: ex.pageNumber,
      })
    );
  }
  for (const idea of workspace.ideas ?? []) {
    events.push(
      ...eventsFromText(`${idea.title} ${idea.text}`, {
        kind: 'idea',
        id: idea.id,
        title: idea.title || 'Idea Card',
      })
    );
  }
  for (const note of workspace.notes ?? []) {
    events.push(
      ...eventsFromText(stripHtmlToText(note.richTextContent || ''), {
        kind: 'note',
        id: note.id,
        title: note.title || 'Untitled Note',
      })
    );
  }
  events.sort(
    (a, b) =>
      a.dateISO.localeCompare(b.dateISO) ||
      a.source.title.localeCompare(b.source.title)
  );
  return events;
}
