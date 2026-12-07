import type { ExcerptCard, IdeaCard, WorkspaceData } from '../types/agrasandhani';

type ExcerptView = ExcerptCard & { groupName?: string };
type IdeaView = IdeaCard & { groupName?: string; comment?: string };

export type ProjectSearchHit =
  | {
      kind: 'note';
      id: string;
      title: string;
      subtitle: string;
      snippet: string;
      score: number;
    }
  | {
      kind: 'excerpt';
      id: string;
      title: string;
      subtitle: string;
      snippet: string;
      score: number;
    }
  | {
      kind: 'idea';
      id: string;
      title: string;
      subtitle: string;
      snippet: string;
      score: number;
    };

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildMatchSnippet(text: string, terms: string[], radius = 60): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  let firstIdx = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx !== -1 && (firstIdx === -1 || idx < firstIdx)) {
      firstIdx = idx;
    }
  }
  if (firstIdx === -1) {
    return clean.length > radius * 2 ? `${clean.slice(0, radius * 2)}…` : clean;
  }
  const start = Math.max(0, firstIdx - radius);
  const end = Math.min(clean.length, firstIdx + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

function scoreMatch(titleLower: string, haystackLower: string, terms: string[]): number | null {
  for (const term of terms) {
    if (!haystackLower.includes(term)) {
      return null;
    }
  }
  let score = 0;
  for (const term of terms) {
    if (titleLower.includes(term)) score += 10;
    else score += 3;
  }
  return score;
}

const MAX_PER_GROUP = 20;

export function searchProject(
  workspace: WorkspaceData,
  query: string
): ProjectSearchHit[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];
  const terms = trimmed.split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];

  const noteHits: ProjectSearchHit[] = [];
  for (const note of workspace.notes ?? []) {
    const title = note.title || 'Untitled Note';
    const body = stripHtmlToText(note.richTextContent || '');
    const haystack = `${title} ${note.folder || ''} ${body}`.toLowerCase();
    const score = scoreMatch(title.toLowerCase(), haystack, terms);
    if (score !== null) {
      const snippetSource = body || note.folder || title;
      noteHits.push({
        kind: 'note',
        id: note.id,
        title,
        subtitle: note.folder || 'General',
        snippet: buildMatchSnippet(snippetSource, terms),
        score,
      });
    }
  }
  noteHits.sort((a, b) => b.score - a.score);

  const excerptHits: ProjectSearchHit[] = [];
  for (const ex of (workspace.excerpts ?? []) as ExcerptView[]) {
    const title = `${ex.documentTitle || 'Document'} · p. ${ex.pageNumber}`;
    const bodyParts = [ex.text, ex.comment, ex.groupName].filter(Boolean).join(' — ');
    const haystack = `${title} ${bodyParts}`.toLowerCase();
    const score = scoreMatch(title.toLowerCase(), haystack, terms);
    if (score !== null) {
      excerptHits.push({
        kind: 'excerpt',
        id: ex.id,
        title,
        subtitle: ex.groupName ? `#${ex.groupName}` : 'Excerpt',
        snippet: buildMatchSnippet(bodyParts || title, terms),
        score,
      });
    }
  }
  excerptHits.sort((a, b) => b.score - a.score);

  const ideaHits: ProjectSearchHit[] = [];
  for (const idea of (workspace.ideas ?? []) as IdeaView[]) {
    const title = idea.title || 'Idea Card';
    const body = [idea.text, idea.comment, idea.groupName].filter(Boolean).join(' — ');
    const haystack = `${title} ${body}`.toLowerCase();
    const score = scoreMatch(title.toLowerCase(), haystack, terms);
    if (score !== null) {
      ideaHits.push({
        kind: 'idea',
        id: idea.id,
        title,
        subtitle: idea.groupName ? `#${idea.groupName}` : 'Idea',
        snippet: buildMatchSnippet(body || title, terms),
        score,
      });
    }
  }
  ideaHits.sort((a, b) => b.score - a.score);

  return [
    ...noteHits.slice(0, MAX_PER_GROUP),
    ...excerptHits.slice(0, MAX_PER_GROUP),
    ...ideaHits.slice(0, MAX_PER_GROUP),
  ];
}
