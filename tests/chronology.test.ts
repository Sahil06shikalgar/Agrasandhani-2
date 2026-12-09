import { describe, expect, it } from 'vitest';
import { buildChronology, extractDatesFromText } from '../src/lib/chronology';
import type { WorkspaceData } from '../src/types/agrasandhani';

describe('extractDatesFromText', () => {
  it('extracts ISO dates', () => {
    expect(extractDatesFromText('Filed on 2024-01-12 for hearing')).toEqual([
      { dateISO: '2024-01-12', precision: 'day', matchedText: '2024-01-12', index: 9 },
    ]);
  });

  it('extracts DD/MM/YYYY and swaps only when the second field cannot be a month', () => {
    expect(extractDatesFromText('13/01/2024')[0].dateISO).toBe('2024-01-13');
    expect(extractDatesFromText('01/13/2024')[0].dateISO).toBe('2024-01-13');
    expect(extractDatesFromText('05/06/2024')[0].dateISO).toBe('2024-06-05');
  });

  it('extracts written-out dates in both orders', () => {
    expect(extractDatesFromText('signed 12 Jan 2024')[0].dateISO).toBe('2024-01-12');
    expect(extractDatesFromText('signed January 12, 2024')[0].dateISO).toBe('2024-01-12');
  });

  it('extracts month-year and bare years without double counting full dates', () => {
    const monthYear = extractDatesFromText('in Jan 2024 it was pending');
    expect(monthYear).toHaveLength(1);
    expect(monthYear[0]).toMatchObject({ dateISO: '2024-01-01', precision: 'month' });

    const full = extractDatesFromText('on 12 Jan 2024 in 2025 review');
    expect(full.map((d) => d.dateISO)).toEqual(['2024-01-12', '2025-01-01']);
    expect(full[1].precision).toBe('year');
  });

  it('ignores invalid full dates (degrading to a bare year) and dateless text', () => {
    expect(extractDatesFromText('deadline 2024-13-40 soon')).toEqual([
      { dateISO: '2024-01-01', precision: 'year', matchedText: '2024', index: 9 },
    ]);
    expect(extractDatesFromText('no dates here at all')).toEqual([]);
  });
});

describe('buildChronology', () => {
  it('collects sorted events from excerpts, ideas, and notes with sources', () => {
    const workspace = {
      excerpts: [
        {
          id: 'ex1', documentId: 'doc1', documentTitle: 'Contract', pageNumber: 4,
          text: 'Termination notice served on 2024-03-01', comment: '',
        },
      ],
      ideas: [{ id: 'idea1', title: 'Timeline note', text: 'Agreement signed 1 Feb 2024' }],
      notes: [
        { id: 'note1', title: 'Brief', richTextContent: '<p>Hearing listed on 15 April 2024.</p>' },
      ],
    } as unknown as WorkspaceData;

    const events = buildChronology(workspace);
    expect(events.map((e) => e.dateISO)).toEqual(['2024-02-01', '2024-03-01', '2024-04-15']);
    expect(events.map((e) => e.source.kind)).toEqual(['idea', 'excerpt', 'note']);
    expect(events[1].source.documentTitle).toBe('Contract');
    expect(events[1].source.pageNumber).toBe(4);
    expect(events[2].snippet).toContain('15 April 2024');
  });
});
