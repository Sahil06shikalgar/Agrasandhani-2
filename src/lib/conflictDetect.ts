import { extractDatesFromText } from './chronology';

export interface ConflictPassage {
  id: string;
  text: string;
  label: string;
}

export interface ConflictFlag {
  passageA: ConflictPassage;
  passageB: ConflictPassage;
  reasons: string[];
  /** Similarity (0–1) plus a bonus per reason; higher surfaces first. */
  score: number;
}

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'was', 'were', 'with', 'this', 'that', 'from',
  'have', 'has', 'had', 'been', 'into', 'over', 'under', 'between', 'also',
  'than', 'then', 'them', 'they', 'their', 'there', 'which', 'while',
]);

const NEGATION_RE = /\b(not|no|never|none|without|denied|contrary|fails?|failed|failure)\b/i;

function tokenSet(text: string): Set<string> {
  const tokens = text.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? [];
  return new Set(tokens.filter((t) => !STOPWORDS.has(t)));
}

function numberSet(text: string): Set<string> {
  const found = text.match(/\d+(?:,\d{3})*(?:\.\d+)?%?/g) ?? [];
  return new Set(found.map((n) => n.replace(/,/g, '')));
}

function dateSet(text: string): Set<string> {
  return new Set(extractDatesFromText(text).map((d) => d.dateISO));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  return shared / (a.size + b.size - shared);
}

function symmetricDifference(a: Set<string>, b: Set<string>): string[] {
  const out: string[] = [];
  for (const v of a) if (!b.has(v)) out.push(v);
  for (const v of b) if (!a.has(v)) out.push(v);
  return out.sort();
}

/**
 * Heuristic conflict flags (no AI): pairs of passages that talk about the
 * same thing (token overlap) yet disagree — one negates what the other
 * affirms, or their numbers/dates differ. Every flag keeps both source
 * passages attached for human judgement.
 */
export function findConflicts(
  passages: ConflictPassage[],
  options?: { minSimilarity?: number; maxFlags?: number }
): ConflictFlag[] {
  const minSimilarity = options?.minSimilarity ?? 0.25;
  const maxFlags = options?.maxFlags ?? 5;
  const prepared = passages
    .filter((p) => p.text.trim().length > 0)
    .map((p) => ({
      passage: p,
      tokens: tokenSet(p.text),
      numbers: numberSet(p.text),
      dates: dateSet(p.text),
      negated: NEGATION_RE.test(p.text),
    }));

  const flags: ConflictFlag[] = [];
  for (let i = 0; i < prepared.length; i += 1) {
    for (let j = i + 1; j < prepared.length; j += 1) {
      const a = prepared[i];
      const b = prepared[j];
      const similarity = jaccard(a.tokens, b.tokens);
      if (similarity < minSimilarity) continue;
      const reasons: string[] = [];
      if (a.negated !== b.negated) {
        reasons.push('One passage affirms what the other negates');
      }
      if (a.numbers.size > 0 && b.numbers.size > 0) {
        const diff = symmetricDifference(a.numbers, b.numbers);
        if (diff.length > 0) {
          reasons.push(`Conflicting numbers (${diff.slice(0, 4).join(', ')})`);
        }
      }
      if (a.dates.size > 0 && b.dates.size > 0) {
        const diff = symmetricDifference(a.dates, b.dates);
        if (diff.length > 0) {
          reasons.push(`Conflicting dates (${diff.slice(0, 3).join(', ')})`);
        }
      }
      if (reasons.length === 0) continue;
      flags.push({
        passageA: a.passage,
        passageB: b.passage,
        reasons,
        score: similarity + reasons.length * 0.15,
      });
    }
  }
  flags.sort((x, y) => y.score - x.score);
  return flags.slice(0, maxFlags);
}
