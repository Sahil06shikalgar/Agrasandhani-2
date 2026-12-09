export type ScrollIndicatorKind = 'highlight' | 'comment' | 'search' | 'bookmark';

export interface ScrollIndicatorInput {
  pageNumber: number;
  kind: ScrollIndicatorKind;
  label: string;
}

export interface ScrollIndicator {
  key: string;
  pageNumber: number;
  /** 0–100 position down the document based on page fraction. */
  topPercent: number;
  kind: ScrollIndicatorKind;
  label: string;
}

const KIND_ORDER: Record<ScrollIndicatorKind, number> = {
  highlight: 0,
  comment: 1,
  search: 2,
  bookmark: 3,
};

export function indicatorTopPercent(pageNumber: number, pageCount: number): number {
  if (!Number.isFinite(pageCount) || pageCount <= 0) return 0;
  const page = Math.min(Math.max(1, Math.round(pageNumber)), pageCount);
  return ((page - 0.5) / pageCount) * 100;
}

/** Dedupe by (kind, page), drop out-of-range pages, sort down the document. */
export function buildScrollIndicators(
  pageCount: number,
  inputs: ScrollIndicatorInput[]
): ScrollIndicator[] {
  if (!Number.isFinite(pageCount) || pageCount <= 0) return [];
  const seen = new Set<string>();
  const out: ScrollIndicator[] = [];
  for (const input of inputs) {
    const page = Math.round(input.pageNumber);
    if (!Number.isFinite(page) || page < 1 || page > pageCount) continue;
    const key = `${input.kind}:${page}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      key,
      pageNumber: page,
      topPercent: indicatorTopPercent(page, pageCount),
      kind: input.kind,
      label: input.label,
    });
  }
  out.sort(
    (a, b) =>
      a.topPercent - b.topPercent || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
  );
  return out;
}

interface IndicatorAnnotation {
  id: string;
  pageNumber: number;
  annotationType: string;
  selectedText?: string;
}

/** Map reader annotations to scrollbar indicators (ink strokes excluded). */
export function annotationIndicatorInputs(
  annotations: IndicatorAnnotation[]
): ScrollIndicatorInput[] {
  const inputs: ScrollIndicatorInput[] = [];
  for (const ann of annotations) {
    if (ann.annotationType === 'highlight' || ann.annotationType === 'underline') {
      const preview = (ann.selectedText ?? '').trim().slice(0, 60);
      inputs.push({
        pageNumber: ann.pageNumber,
        kind: 'highlight',
        label: preview
          ? `Highlight p.${ann.pageNumber}: ${preview}`
          : `Highlight p.${ann.pageNumber}`,
      });
    } else if (ann.annotationType === 'comment' || ann.annotationType === 'text-note') {
      inputs.push({
        pageNumber: ann.pageNumber,
        kind: 'comment',
        label: `Comment p.${ann.pageNumber}`,
      });
    }
  }
  return inputs;
}
