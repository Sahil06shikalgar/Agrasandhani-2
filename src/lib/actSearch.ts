import type { ActPack, ActSection } from '../types/acts';
import { splitSubsectionParagraphs } from './actContent';

export interface SubsectionHit {
  packId: string;
  packShortTitle: string;
  section: ActSection;
  /** Index of the matching block inside the section (0 = lead block). */
  blockIndex: number;
  blockText: string;
  score: number;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Common search across downloaded act packs: one query matches section
 * numbers, headings AND words inside subsections. Returns subsection-level
 * hits (the exact matching block), ranked: number-exact > heading > body.
 */
export function searchActsCommon(
  packs: ActPack[],
  query: string,
  limit = 60
): SubsectionHit[] {
  const q = normalize(query);
  if (!q) return [];
  const terms = q.split(' ').filter(Boolean);
  const hits: SubsectionHit[] = [];

  for (const pack of packs) {
    for (const section of pack.sections) {
      const number = normalize(section.number);
      const heading = normalize(section.heading);
      const blocks = splitSubsectionParagraphs(section.text);
      blocks.forEach((blockText, blockIndex) => {
        const haystack = normalize(blockText);
        let score = 0;
        let matchedAll = true;
        for (const term of terms) {
          if (number === term) score += 100;
          else if (number.startsWith(term)) score += 60;
          else if (heading.includes(term)) score += 30;
          else if (haystack.includes(term)) score += 5;
          else {
            matchedAll = false;
            break;
          }
        }
        if (matchedAll) {
          hits.push({
            packId: pack.id,
            packShortTitle: pack.shortTitle,
            section,
            blockIndex,
            blockText,
            score: score + (blockIndex === 0 ? 2 : 0),
          });
        }
      });
    }
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}
