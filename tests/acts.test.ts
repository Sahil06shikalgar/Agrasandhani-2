import { describe, expect, it } from 'vitest';
import type { ActCatalogueEntry, ActPack } from '../src/types/acts';
import { searchActCatalogue, searchActSections, formatBytes } from '../src/lib/acts';
import {
  ACT_CARD_INLINE_LIMIT,
  ACT_NOTE_INLINE_LIMIT,
  actUnitLabel,
  buildActRef,
  chooseCardContent,
  chooseNoteContent,
  decodeUnit,
  encodeUnit,
  parseActRef,
  renderActHtml,
  renderActPlainText,
  sectionSnippet,
  splitSubsectionParagraphs,
} from '../src/lib/actContent';

function makePack(overrides: Partial<ActPack> = {}): ActPack {
  return {
    id: 'bns',
    title: 'The Bharatiya Nyaya Sanhita, 2023',
    shortTitle: 'BNS',
    year: 2023,
    aliases: ['Nyaya Sanhita'],
    sourceUrl: null,
    asOn: '2026-12-08',
    packVersion: 1,
    sectionCount: 3,
    sections: [
      {
        number: '1',
        heading: 'Short title, commencement and application',
        chapter: 'CHAPTER I — PRELIMINARY',
        text: 'This Act may be called the Bharatiya Nyaya Sanhita, 2023.',
      },
      {
        number: '2',
        heading: 'Definitions',
        chapter: 'CHAPTER I — PRELIMINARY',
        text: 'In this Sanhita, unless the context otherwise requires, "act" denotes a series of acts.',
      },
      {
        number: '103',
        heading: 'Punishment for murder',
        chapter: null,
        text: 'Whoever commits murder shall be punished with death or imprisonment for life.',
      },
    ],
    ...overrides,
  };
}

function makeEntry(overrides: Partial<ActCatalogueEntry>): ActCatalogueEntry {
  return {
    id: 'bns',
    title: 'The Bharatiya Nyaya Sanhita, 2023',
    shortTitle: 'BNS',
    year: 2023,
    aliases: [],
    available: true,
    sectionCount: 358,
    sizeBytes: 520_000,
    packVersion: 1,
    asOn: '2026-12-08',
    ...overrides,
  };
}

const catalogueEntries = [
  makeEntry({}),
  makeEntry({ id: 'ipc', title: 'The Indian Penal Code, 1860', shortTitle: 'IPC', year: 1860 }),
  makeEntry({ id: 'contract', title: 'The Indian Contract Act, 1872', shortTitle: 'Contract Act', year: 1872 }),
];

describe('act catalogue search', () => {
  it('matches abbreviations and ranks exact names first', () => {
    expect(searchActCatalogue(catalogueEntries, 'IPC')[0].id).toBe('ipc');
    expect(searchActCatalogue(catalogueEntries, 'bns')[0].id).toBe('bns');
  });

  it('matches words in titles and returns everything for empty queries', () => {
    expect(searchActCatalogue(catalogueEntries, 'contract').map((a) => a.id)).toEqual([
      'contract',
    ]);
    expect(searchActCatalogue(catalogueEntries, '')).toHaveLength(3);
  });

  it('returns no entries when nothing matches', () => {
    expect(searchActCatalogue(catalogueEntries, 'zzz')).toEqual([]);
  });
});

describe('section search', () => {
  const pack = makePack();

  it('finds a section by number', () => {
    expect(searchActSections(pack, '103').map((s) => s.number)).toEqual(['103']);
  });

  it('finds sections by heading and text', () => {
    expect(searchActSections(pack, 'definitions').map((s) => s.number)).toEqual(['2']);
    expect(searchActSections(pack, 'murder').map((s) => s.number)).toEqual(['103']);
  });

  it('returns all sections for an empty query', () => {
    expect(searchActSections(pack, '')).toHaveLength(3);
  });
});

describe('act units and references', () => {
  it('round-trips whole and section units', () => {
    expect(decodeUnit(encodeUnit({ kind: 'whole' }))).toEqual({ kind: 'whole' });
    expect(decodeUnit(encodeUnit({ kind: 'sections', numbers: ['1', '103'] }))).toEqual({
      kind: 'sections',
      numbers: ['1', '103'],
    });
    expect(decodeUnit('nonsense')).toBeNull();
  });

  it('round-trips act reference markers', () => {
    const marker = buildActRef('bns', { kind: 'sections', numbers: ['2', '3'] });
    expect(marker).toBe('actref:bns:sections:2,3');
    expect(parseActRef(marker)).toEqual({
      packId: 'bns',
      unit: { kind: 'sections', numbers: ['2', '3'] },
    });
    expect(parseActRef('plain text')).toBeNull();
  });

  it('labels whole acts and sections', () => {
    const pack = makePack();
    expect(actUnitLabel(pack, { kind: 'whole' })).toContain('Full Act');
    expect(actUnitLabel(pack, { kind: 'sections', numbers: ['103'] })).toContain('Section 103');
  });
});

describe('content rendering and size guards', () => {
  it('renders only the selected sections', () => {
    const pack = makePack();
    const text = renderActPlainText(pack, { kind: 'sections', numbers: ['2'] });
    expect(text).toContain('Section 2');
    expect(text).not.toContain('Punishment for murder');
  });

  it('escapes HTML in act text', () => {
    const pack = makePack({
      sections: [
        {
          number: '1',
          heading: 'Escape',
          chapter: null,
          text: '<script>alert(1)</script> & more',
        },
      ],
    });
    const html = renderActHtml(pack, { kind: 'whole' });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&amp; more');
  });

  it('inlines small acts into notes but inserts a reference pill for large acts', () => {
    const small = makePack();
    expect(chooseNoteContent(small, { kind: 'whole' }).mode).toBe('inline');

    const large = makePack({
      sections: [
        {
          number: '1',
          heading: 'Huge',
          chapter: null,
          text: 'x'.repeat(ACT_NOTE_INLINE_LIMIT + 10),
        },
      ],
    });
    const result = chooseNoteContent(large, { kind: 'whole' });
    expect(result.mode).toBe('ref');
    expect(result.html).toContain('data-act-pack="bns"');
    expect(result.html).toContain('data-act-unit="whole"');
  });

  it('inlines small acts into cards but stores a marker for large acts', () => {
    const small = makePack();
    expect(chooseCardContent(small, { kind: 'whole' }).mode).toBe('inline');

    const large = makePack({
      sections: [
        {
          number: '1',
          heading: 'Huge',
          chapter: null,
          text: 'x'.repeat(ACT_CARD_INLINE_LIMIT + 10),
        },
      ],
    });
    const result = chooseCardContent(large, { kind: 'whole' });
    expect(result.mode).toBe('ref');
    expect(result.text).toBe('actref:bns:whole');
  });

  it('splits subsections, clauses and explanations into readable blocks', () => {
    const text = [
      '(1) Whoever commits murder shall be punished with death or imprisonment for life.',
      '(2) Whoever attempts murder shall be punished with imprisonment up to ten years.',
      'Explanation.—In this section, "murder" includes culpable homicide.',
      'Illustration. A shoots B intending to kill.',
    ].join('\n');
    const blocks = splitSubsectionParagraphs(text);
    expect(blocks).toHaveLength(4);
    expect(blocks[0]).toContain('(1) Whoever commits murder');
    expect(blocks[2]).toContain('Explanation.');
    expect(blocks[3]).toContain('Illustration.');
  });

  it('keeps clause lines with their subsection', () => {
    const text = '(1) A provision has effect—\n(a) in the first case;\n(b) in the second case.';
    const blocks = splitSubsectionParagraphs(text);
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    expect(blocks.join(' ')).toContain('(b) in the second case');
  });

  it('snippets the matching line for search results', () => {
    const section = {
      number: '103',
      heading: 'Punishment for murder',
      chapter: null,
      text: 'Whoever commits murder shall be punished.\nThe fine may extend to the amount stated herein.',
    };
    expect(sectionSnippet(section, 'fine extend')).toContain('fine may extend');
    expect(sectionSnippet(section, '')).toContain('Whoever commits murder');
  });

  it('formats sizes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
  });
});
