import React, { useState } from 'react';
import { ExternalLink, Gavel, Search, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  fetchCaseByCnr,
  partyText,
  searchCases,
  type CourtCase,
} from '../../lib/courtApi';
import { ErrorPage, LoadingPage } from '../common/StatusPages';

export interface CourtCaseLookupProps {
  onClose: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function caseTitle(c: CourtCase): string {
  return c.display_case_no || c.cnr;
}

function caseSummaryText(c: CourtCase): string {
  return [
    caseTitle(c),
    c.court_name,
    partyText(c.parties),
    c.status ? `Status: ${c.status}` : '',
    c.stage ? `Stage: ${c.stage}` : '',
    c.next_hearing_date ? `Next hearing: ${c.next_hearing_date}` : '',
    c.judge ? `Judge: ${c.judge}` : '',
    c.courtroom ? `Courtroom: ${c.courtroom}` : '',
    c.source_url ?? '',
  ]
    .filter(Boolean)
    .join('\n');
}

function caseSummaryHtml(c: CourtCase): string {
  const rows = [
    c.court_name ? `<p>${escapeHtml(c.court_name)}</p>` : '',
    partyText(c.parties)
      ? `<p><strong>Parties:</strong> ${escapeHtml(partyText(c.parties))}</p>`
      : '',
    c.status ? `<p><strong>Status:</strong> ${escapeHtml(c.status)}</p>` : '',
    c.stage ? `<p><strong>Stage:</strong> ${escapeHtml(c.stage)}</p>` : '',
    c.next_hearing_date
      ? `<p><strong>Next hearing:</strong> ${escapeHtml(c.next_hearing_date)}</p>`
      : '',
    c.judge ? `<p><strong>Judge:</strong> ${escapeHtml(c.judge)}</p>` : '',
    c.source_url
      ? `<p><a href="${escapeHtml(c.source_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.source_url)}</a></p>`
      : '',
  ].join('');
  return `<h3>${escapeHtml(caseTitle(c))}</h3>${rows}`;
}

export const CourtCaseLookup: React.FC<CourtCaseLookupProps> = ({ onClose }) => {
  const {
    activeNoteId,
    createNote,
    addIdeaCard,
    requestNoteInsert,
    setDesktopRightTab,
    setMobileTab,
  } = useWorkspace();

  const [cnr, setCnr] = useState('');
  const [partyQuery, setPartyQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [caseResult, setCaseResult] = useState<CourtCase | null>(null);
  const [results, setResults] = useState<CourtCase[]>([]);

  const runLookup = async () => {
    if (!cnr.trim()) return;
    setBusy(true);
    setError(null);
    setResults([]);
    try {
      setCaseResult(await fetchCaseByCnr(cnr));
    } catch (err) {
      setCaseResult(null);
      setError(err instanceof Error ? err.message : 'Could not look up this CNR.');
    } finally {
      setBusy(false);
    }
  };

  const runSearch = async () => {
    if (!partyQuery.trim()) return;
    setBusy(true);
    setError(null);
    setCaseResult(null);
    try {
      setResults(await searchCases(partyQuery));
    } catch (err) {
      setResults([]);
      setError(err instanceof Error ? err.message : 'Could not search cases.');
    } finally {
      setBusy(false);
    }
  };

  const addToWorkspace = () => {
    if (!caseResult) return;
    addIdeaCard(caseTitle(caseResult), caseSummaryText(caseResult));
    setDesktopRightTab('workspace');
    setMobileTab('workspace');
    onClose();
  };

  const insertIntoNote = () => {
    if (!caseResult) return;
    const label = caseTitle(caseResult);
    let noteId = activeNoteId;
    if (!noteId) {
      noteId = createNote(`${label} · Case`, 'Court')?.id ?? null;
    }
    if (!noteId) return;
    requestNoteInsert({ html: caseSummaryHtml(caseResult), noteId });
    setDesktopRightTab('notes');
    setMobileTab('notes');
    onClose();
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Court case lookup">
      <div className="modal-card court-lookup-card">
        <div className="modal-header">
          <h2 className="inline-flex items-center gap-2" style={{ margin: 0 }}>
            <Gavel size={18} />
            <span>Court case lookup</span>
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close court case lookup"
          >
            <X size={18} />
          </button>
        </div>

        <div className="court-lookup-forms">
          <form
            className="court-lookup-form"
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup();
            }}
          >
            <input
              value={cnr}
              onChange={(e) => setCnr(e.target.value)}
              placeholder="CNR number (e.g. DLST010000012024)"
              aria-label="CNR number"
              inputMode="text"
              autoFocus
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={busy || !cnr.trim()}
            >
              Look up
            </button>
          </form>

          <form
            className="court-lookup-form"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
          >
            <input
              value={partyQuery}
              onChange={(e) => setPartyQuery(e.target.value)}
              placeholder="Search by party name, case number…"
              aria-label="Search cases"
            />
            <button
              type="submit"
              className="btn btn-secondary btn-sm"
              disabled={busy || !partyQuery.trim()}
            >
              <Search size={14} />
              Search
            </button>
          </form>
        </div>

        {busy && <LoadingPage compact message="Contacting the court records service…" />}

        {!busy && error && (
          <ErrorPage
            compact
            title="Couldn't complete the court lookup"
            message={error}
            onRetry={() => {
              if (cnr.trim()) void runLookup();
              else void runSearch();
            }}
          />
        )}

        {!busy && !error && results.length > 0 && (
          <div className="doc-manager-list court-results-list">
            {results.map((c) => (
              <button
                key={c.cnr}
                type="button"
                className="doc-manager-row court-result-row"
                onClick={() => {
                  setCaseResult(c);
                  setResults([]);
                }}
              >
                <span className="inline-flex items-center gap-2 text-sm">
                  <strong>{caseTitle(c)}</strong>
                  <span className="muted-text">{c.court_name}</span>
                </span>
                <span className="text-xs muted-text">{partyText(c.parties)}</span>
              </button>
            ))}
          </div>
        )}

        {!busy && !error && caseResult && (
          <div className="court-case-details">
            <h3 style={{ margin: 0 }}>{caseTitle(caseResult)}</h3>
            {caseResult.court_name && (
              <p className="muted-text text-sm" style={{ margin: 0 }}>
                {caseResult.court_name}
              </p>
            )}
            <p className="court-case-parties" style={{ margin: 0 }}>
              {partyText(caseResult.parties)}
            </p>
            <dl className="court-case-facts">
              {caseResult.status && (
                <div>
                  <dt>Status</dt>
                  <dd>{caseResult.status}</dd>
                </div>
              )}
              {caseResult.stage && (
                <div>
                  <dt>Stage</dt>
                  <dd>{caseResult.stage}</dd>
                </div>
              )}
              {caseResult.next_hearing_date && (
                <div>
                  <dt>Next hearing</dt>
                  <dd>{caseResult.next_hearing_date}</dd>
                </div>
              )}
              {caseResult.judge && (
                <div>
                  <dt>Judge</dt>
                  <dd>{caseResult.judge}</dd>
                </div>
              )}
              {caseResult.courtroom && (
                <div>
                  <dt>Courtroom</dt>
                  <dd>{caseResult.courtroom}</dd>
                </div>
              )}
            </dl>
            {caseResult.source_url && (
              <a
                className="inline-flex items-center gap-1 text-xs"
                href={caseResult.source_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={13} />
                <span>Official case page</span>
              </a>
            )}
            <div className="court-case-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={addToWorkspace}
              >
                Add to Workspace
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={insertIntoNote}
              >
                Insert into Note
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
