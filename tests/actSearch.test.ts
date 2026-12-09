import { describe, expect, it } from 'vitest';
import { searchActsCommon } from '../src/lib/actSearch';
import type { ActPack } from '../src/types/acts';

function pack(overrides: Partial<ActPack> = {}): ActPack {
  return {
    id: 'bns',
    title: 'The Bharatiya Nyaya Sanhita, 2023',
    shortTitle: 'BNS',
    year: 2023,
    aliases: [],
    sourceUrl: null,
    asOn: '2026-12-08',
    packVersion: 1,
    sectionCount: 2,
    sections: [
      {
        number: '103',
        heading: 'Punishment for murder',
        chapter: null,
        text: '(1) Whoever commits murder shall be punished with death or imprisonment for life.\n(2) The fine may extend to the amount stated herein.',
      },
      {
        number: '302',
        heading: 'Religious feelings',
        chapter: null,
        text: 'Whoever, with deliberate intention of wounding religious feelings, utters words.',
      },
    ],
    ...overrides,
  };
}

describe('common act search (sections + words)', () => {
  it('finds a section by exact number', () => {
    const hits = searchActsCommon([pack()], '103');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].section.number).toBe('103');
  });

  it('finds subsections by words and returns the matching block', () => {
    const hits = searchActsCommon([pack()], 'fine extend');
    expect(hits).toHaveLength(1);
    expect(hits[0].blockText).toContain('(2)');
    expect(hits[0].blockText).toContain('fine may extend');
  });

  it('finds by heading words across packs', () => {
    const other = pack({ id: 'ipc', shortTitle: 'IPC' });
    const hits = searchActsCommon([pack(), other], 'religious feelings');
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0].section.number).toBe('302');
  });

  it('requires all terms to match (no spurious hits)', () => {
    expect(searchActsCommon([pack()], 'murder quantum')).toEqual([]);
  });

  it('returns nothing for short/empty queries', () => {
    expect(searchActsCommon([pack()], '')).toEqual([]);
    expect(searchActsCommon([], 'murder')).toEqual([]);
  });
});
