import React, { useEffect, useRef, useState } from 'react';
import { Gavel, Search, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { escapeHtml } from '../../lib/actContent';
import {
  CourtApiError,
  fetchCaseByCnr,
  normalizeCnr,
  partyText,
  searchCases,
} from '../../lib/courtApi';
import type { CourtCase } from '../../lib/courtApi';

function caseTitle(c: CourtCase): string {
  const title = [c.case_type, c.display_case_no]
    .filter(Boolean)
    .join(' ')
    .trim();
  return title || c.cnr;
}

function fmtDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function fmtDateTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function freshnessLine(c: CourtCase): string {
  const parts = ['Source: District eCourts'];
  const fetched = fmtDateTime(c.fetched_at);
  if (fetched) parts.push(`fetched ${fetched}`);
  const changed = fmtDateTime(c.last_changed_at);
  if (changed) parts.push(`changed ${changed}`);
  return parts.join(' · ');
}

function courtLine(c: CourtCase): string {
  return [c.court_name, c.courtroom].filter(Boolean).join(' · ');
}

function hearingLine(c: CourtCase): string {
  const date = fmtDate(c.next_hearing_date);
  const purpose = c.hearing_purpose ?? '';
  return [date, purpose].filter(Boolean).join(' — ');
}

function safeSourceUrl(c: CourtCase): string | null {
  const url = c.source_url?.trim();
  return url && /^https?:\/\//i.test(url) ? url : null;
}

function shortParty(c: CourtCase): string {
  const parties = partyText(c.parties).split(';')[0]?.trim() ?? '';
  if (!parties) return 'Case details';
  return parties.length > 48 ? `${parties.slice(0, 47)}…` : parties;
}

interface SummaryRow {
  label: string;
  value: string;
}

function summaryRows(c: CourtCase): SummaryRow[] {
  const rows: SummaryRow[] = [{ label: 'CNR', value: c.cnr }];
  const title = caseTitle(c);
  if (title !== c.cnr) rows.push({ label: 'Case', value: title });

  const pieces: Array<[string, string]> = [
    ['Parties', partyText(c.parties)],
    ['Court', courtLine(c)],
    ['Judge', c.judge ?? ''],
    ['Next hearing', hearingLine(c)],
    ['Filing date', fmtDate(c.filing_date)],
    ['Registration date', fmtDate(c.registration_date)],
    ['Status', c.status ?? ''],
    ['Stage', c.stage ?? ''],
    ['Advocates', partyText(c.advocates)],
  ];
  for (const [label, value] of pieces) {
    if (value.trim()) rows.push({ label, value: value.trim() });
  }
  return rows;
}

function buildSummaryText(c: CourtCase): string {
  const lines = summaryRows(c).map((row) => `${row.label}: ${row.value}`);
  lines.push(freshnessLine(c));
  const sourceUrl = safeSourceUrl(c);
  if (sourceUrl) lines.push(sourceUrl);
  return lines.join('\n');
}

function buildSummaryHtml(c: CourtCase): string {
  const title = caseTitle(c);
  const parts = [
    `<h3>${escapeHtml(title)}</h3>`,
    ...summaryRows(c).map(
      (row) =>
        `<p><strong>${escapeHtml(row.label)}:</strong> ${escapeHtml(row.value)}</p>`
    ),
    `<p>${escapeHtml(freshnessLine(c))}</p>`,
  ];
  const sourceUrl = safeSourceUrl(c);
  if (sourceUrl) {
    parts.push(
      `<p><a href="${escapeHtml(sourceUrl)}" target="_blank" rel="noreferrer">View source case record</a></p>`
    );
  }
  return parts.join('');
}

const CaseField: React.FC<{ label: string; value: string }> = ({ label, value }) => {
  if (!value.trim()) return null;
  return (
    <div className="cases-field">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
};

/**
 * Court case lookup (Agrasandhani Court API): a bottom-right "Cases" launcher
 * opening a compact panel. Look up by 16-character CNR, or search by party
 * name, then add the case to the Workspace canvas or a new "Cases" note.
 */
export interface CasesPanelProps {
  /** Hide the floating "Cases" launcher (e.g. when a rail button opens the panel). */
  hideLauncher?: boolean;
  /** Increment to open the panel from outside (home-rail button). */
  openSignal?: number;
  /** View-only mode for surfaces with no active project (Home/Library). */
  homeMode?: boolean;
}

export const CasesPanel: React.FC<CasesPanelProps> = ({
  hideLauncher = false,
  openSignal = 0,
  homeMode = false,
}) => {
  const {
    activeWorkspace,
    addIdeaCard,
    createNote,
    requestNoteInsert,
    setDesktopRightTab,
    setMobileTab,
  } = useWorkspace();
  const canSaveToProject = !homeMode && Boolean(activeWorkspace);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CourtCase | null>(null);
  const [results, setResults] = useState<CourtCase[]>([]);
  const [noMatches, setNoMatches] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (openSignal > 0) setOpen(true);
  }, [openSignal]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    },
    []
  );

  const closePanel = () => {
    abortRef.current?.abort();
    setLoading(false);
    setOpen(false);
    setMessage(null);
  };

  // Mirror the Acts drawer: confirm briefly, then close so the user lands
  // on the inserted card/note.
  const closeSoon = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setOpen(false);
      setMessage(null);
    }, 700);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) {
      setError('Enter a 16-character CNR, or a party name to search.');
      return;
    }
    const normalized = normalizeCnr(raw);
    const looksLikeCnr = /^[A-Z0-9]{16}$/.test(normalized);
    if (!looksLikeCnr && raw.length < 3) {
      setError('Enter a 16-character CNR, or at least 3 characters to search by name.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    setResult(null);
    setResults([]);
    setNoMatches(false);
    setMessage(null);

    try {
      if (looksLikeCnr) {
        setResult(await fetchCaseByCnr(normalized, controller.signal));
      } else {
        const found = await searchCases(raw, controller.signal);
        if (found.length === 1) {
          setResult(found[0]);
        } else {
          setResults(found);
          setNoMatches(found.length === 0);
        }
      }
    } catch (err) {
      if (controller.signal.aborted || (err as Error)?.name === 'AbortError') return;
      if (err instanceof CourtApiError && err.status === 404) {
        setError(`No case found for CNR ${normalized}. Check the CNR and try again.`);
      } else if (err instanceof CourtApiError) {
        setError(err.message);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not reach the Court API. Check the connection and try again.'
        );
      }
    } finally {
      if (abortRef.current === controller) setLoading(false);
    }
  };

  const pickResult = (c: CourtCase) => {
    setResult(c);
    setResults([]);
    setNoMatches(false);
    setError(null);
  };

  const handleAddToWorkspace = () => {
    if (!result || !canSaveToProject) return;
    addIdeaCard(caseTitle(result), buildSummaryText(result), 'blue');
    setMessage('Added to the workspace canvas.');
    setDesktopRightTab('workspace');
    setMobileTab('workspace');
    closeSoon();
  };

  const handleAddToNote = () => {
    if (!result || !canSaveToProject) return;
    const created = createNote(`${result.cnr} — ${shortParty(result)}`, 'Cases');
    const noteId = created?.id ?? null;
    if (!noteId) {
      setMessage('Could not create a note.');
      return;
    }
    requestNoteInsert({ html: buildSummaryHtml(result), noteId });
    setMessage('Added to a new note in the Cases folder.');
    setDesktopRightTab('notes');
    setMobileTab('notes');
    closeSoon();
  };

  const sourceUrl = result ? safeSourceUrl(result) : null;

  return (
    <>
      {!open && !hideLauncher && (
        <button
          type="button"
          className="cases-fab"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          aria-label="Open court case lookup"
        >
          <Gavel size={18} />
          <span>Cases</span>
        </button>
      )}
      {open && (
        <section
          className={`cases-panel ${homeMode ? 'cases-panel-drawer' : ''}`}
          role="dialog"
          aria-label="Court case lookup"
        >
          <div className="cases-panel-head">
            <span className="cases-panel-title">
              <Gavel size={16} />
              Court Cases
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={closePanel}
              aria-label="Close court case lookup"
              title="Close"
            >
              <X size={16} />
            </button>
          </div>
          <div className="cases-panel-body">
            <form className="cases-search-row" onSubmit={(e) => void handleSearch(e)}>
              <Search size={15} />
              <input
                ref={inputRef}
                className="cases-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="CNR (16 characters) or party name"
                aria-label="CNR or party name"
                inputMode="search"
                enterKeyHint="search"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
              <button
                type="submit"
                className="btn btn-primary cases-search-btn"
                disabled={loading}
              >
                {loading ? 'Searching…' : 'Search'}
              </button>
            </form>
            <p className="muted-text text-xs cases-hint">
              Enter the 16-character CNR from eCourts, or search by party name.
            </p>

            {error && (
              <p className="cases-error" role="alert">
                {error}
              </p>
            )}
            {loading && <p className="muted-text text-sm">Looking up case…</p>}
            {!loading && noMatches && (
              <p className="muted-text text-sm">No cases match “{query.trim()}”.</p>
            )}

            {!loading && results.length > 0 && (
              <div className="cases-results-list">
                <p className="muted-text text-xs">
                  {results.length} matches — tap one to view it.
                </p>
                {results.map((c, index) => (
                  <button
                    key={c.cnr || index}
                    type="button"
                    className="cases-result-row"
                    onClick={() => pickResult(c)}
                  >
                    <strong>{caseTitle(c)}</strong>
                    <span className="muted-text text-xs">
                      {partyText(c.parties) || c.cnr}
                    </span>
                    <span className="muted-text text-xs">
                      {c.cnr}
                      {c.next_hearing_date
                        ? ` · Next hearing ${fmtDate(c.next_hearing_date)}`
                        : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {result && !loading && (
              <article className="cases-result-card">
                <div className="cases-result-head">
                  <strong>{caseTitle(result)}</strong>
                  {(result.status || result.stage) && (
                    <span className="badge badge-blue">
                      {result.status ?? result.stage}
                    </span>
                  )}
                </div>
                <p className="cases-cnr">{result.cnr}</p>
                <dl className="cases-fields">
                  <CaseField label="Parties" value={partyText(result.parties)} />
                  <CaseField label="Court" value={courtLine(result)} />
                  <CaseField label="Judge" value={result.judge ?? ''} />
                  <CaseField label="Next hearing" value={hearingLine(result)} />
                  <CaseField label="Filing date" value={fmtDate(result.filing_date)} />
                  <CaseField
                    label="Registration"
                    value={fmtDate(result.registration_date)}
                  />
                  {result.stage && result.stage !== result.status && (
                    <CaseField label="Stage" value={result.stage} />
                  )}
                  <CaseField
                    label="Advocates"
                    value={partyText(result.advocates)}
                  />
                </dl>
                <p className="cases-freshness">
                  <span>{freshnessLine(result)}</span>
                  {result.stale && <span className="badge badge-stale">Stale</span>}
                </p>
                {sourceUrl && (
                  <a
                    className="cases-source-link"
                    href={sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View source record
                  </a>
                )}
                {canSaveToProject ? (
                  <div className="cases-actions">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleAddToWorkspace}
                    >
                      Add to Workspace
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleAddToNote}
                    >
                      Add to Note
                    </button>
                  </div>
                ) : (
                  <p className="muted-text text-xs cases-home-hint">
                    Open a project to save this case to its workspace or a note.
                  </p>
                )}
              </article>
            )}

            {message && (
              <div className="cases-message" role="status">
                {message}
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
};
