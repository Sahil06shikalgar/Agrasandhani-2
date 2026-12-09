import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Columns2,
  Download,
  FilePlus,
  FileText,
  Layers,
  RotateCw,
  Scissors,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import { exportBinaryFile, exportTextFile } from '../../lib/nativeExport';
import {
  bakeAnnotationsAndRedactions,
  createPdfFromText,
  extractPdfPages,
  extractPdfSentences,
  mergePdfDocuments,
  moveItemInOrder,
  organizePdfPages,
  watermarkPdf,
} from '../../lib/pdfStudio';
import { loadPdfBytes } from '../../lib/storage';
import { SuccessPage } from '../common/StatusPages';
import type { PageOrderEdit, StudioTab } from '../../types/agrasandhani';

export interface PdfStudioModalProps {
  onClose: () => void;
  initialTab?: StudioTab;
  inlineMode?: boolean;
}

export const PdfStudioModal: React.FC<PdfStudioModalProps> = ({
  onClose,
  initialTab = 'pages',
  inlineMode = false,
}) => {
  const { activeWorkspace, activeDocumentId, importPdfToProject, setActiveDocumentId } =
    useWorkspace();
  const { user: authUser, settings: appSettings } = useAuth();

  const [tab, setTab] = useState<StudioTab>(initialTab);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const docs = activeWorkspace?.documents ?? [];
  const activeDoc = docs.find((d) => d.id === activeDocumentId) ?? docs[0] ?? null;

  const [pageEdits, setPageEdits] = useState<PageOrderEdit[]>([]);
  const [selectedPages, setSelectedPages] = useState<number[]>([]);
  const [watermarkText, setWatermarkText] = useState('CONFIDENTIAL');
  const [mergeDocIds, setMergeDocIds] = useState<string[]>(() =>
    docs.slice(0, 2).map((d) => d.id)
  );
  const [mergeSuccess, setMergeSuccess] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [compareLeftId, setCompareLeftId] = useState<string>(docs[0]?.id ?? '');
  const [compareRightId, setCompareRightId] = useState<string>(
    docs[1]?.id ?? docs[0]?.id ?? ''
  );
  const [compareResult, setCompareResult] = useState<{
    left: string[];
    right: string[];
  } | null>(null);
  const [summaryLines, setSummaryLines] = useState<string[]>([]);
  const [createTitle, setCreateTitle] = useState<string>(
    () => `${activeWorkspace?.project.title ?? 'Agrasandhani'} Document`
  );
  const [createBody, setCreateBody] = useState('');

  useEffect(() => {
    if (activeDoc) {
      setPageEdits(
        Array.from({ length: activeDoc.pageCount }, (_, idx) => ({
          pageIndex: idx,
          rotateDeltaDeg: 0,
        }))
      );
      setSelectedPages([]);
    }
  }, [activeDoc?.id, activeDoc?.pageCount]);

  if (!activeWorkspace) return null;

  const handleApplyPageEdits = async (saveToProject: boolean) => {
    if (!activeDoc || pageEdits.length === 0) return;
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const bytes = await loadPdfBytes(activeDoc.id);
      if (!bytes) throw new Error('PDF file not found.');
      const edited = await organizePdfPages(bytes, pageEdits);
      if (saveToProject) {
        const file = new File([edited.slice()], `${activeDoc.title}_edited.pdf`, {
          type: 'application/pdf',
        });
        await importPdfToProject(
          activeWorkspace.project.id,
          file,
          `${activeDoc.title} (Edited)`
        );
        setStatusMessage('Saved edited PDF into project.');
      } else {
        await exportBinaryFile(
          edited,
          `${activeDoc.title}_edited.pdf`,
          'application/pdf'
        );
        setStatusMessage('Downloaded edited PDF.');
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to edit PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleExtractSelected = async () => {
    if (!activeDoc || selectedPages.length === 0) return;
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const bytes = await loadPdfBytes(activeDoc.id);
      if (!bytes) throw new Error('PDF file not found.');
      const extracted = await extractPdfPages(bytes, selectedPages);
      const file = new File(
        [extracted.slice()],
        `${activeDoc.title}_extracted.pdf`,
        { type: 'application/pdf' }
      );
      await importPdfToProject(
        activeWorkspace.project.id,
        file,
        `${activeDoc.title} (Pages ${selectedPages.map((p) => p + 1).join(',')})`
      );
      setStatusMessage('Extracted selected pages into a new project PDF.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Extract failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleWatermark = async () => {
    if (!activeDoc || !watermarkText.trim()) return;
    setIsBusy(true);
    try {
      const bytes = await loadPdfBytes(activeDoc.id);
      if (!bytes) throw new Error('PDF file not found.');
      const watermarked = await watermarkPdf(bytes, watermarkText.trim());
      await exportBinaryFile(
        watermarked,
        `${activeDoc.title}_watermarked.pdf`,
        'application/pdf'
      );
      setStatusMessage('Downloaded watermarked PDF.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Watermark failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleMerge = async () => {
    if (mergeDocIds.length < 2) {
      setStatusMessage('Select at least 2 documents to merge.');
      return;
    }
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const buffers: Uint8Array[] = [];
      for (const docId of mergeDocIds) {
        const buf = await loadPdfBytes(docId);
        if (buf) buffers.push(buf);
      }
      const merged = await mergePdfDocuments(buffers);
      const file = new File([merged.slice()], 'Merged_Document.pdf', {
        type: 'application/pdf',
      });
      const imported = await importPdfToProject(
        activeWorkspace.project.id,
        file,
        `Merged (${mergeDocIds.length} docs)`
      );
      setMergeSuccess({
        id: imported.id,
        title: `Merged (${mergeDocIds.length} docs)`,
      });
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Merge failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCompare = async () => {
    if (!compareLeftId || !compareRightId) return;
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const [left, right] = await Promise.all([
        extractPdfSentences(compareLeftId),
        extractPdfSentences(compareRightId),
      ]);
      setCompareResult({ left, right });
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Compare failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportAnnotated = async () => {
    if (!activeDoc) return;
    setIsBusy(true);
    try {
      const bytes = await loadPdfBytes(activeDoc.id);
      if (!bytes) throw new Error('PDF file not found.');
      const docAnnotations = activeWorkspace.annotations.filter(
        (a) => a.documentId === activeDoc.id
      );
      const baked = await bakeAnnotationsAndRedactions(bytes, docAnnotations, []);
      await exportBinaryFile(
        baked,
        `${activeDoc.title}_annotated.pdf`,
        'application/pdf'
      );
      setStatusMessage('Exported PDF with baked-in highlights & underlines.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleSummarize = async () => {
    if (!activeDoc) return;
    setIsBusy(true);
    try {
      const sentences = (await extractPdfSentences(activeDoc.id))
        .filter((s) => s.length > 45)
        .slice(0, 6);
      setSummaryLines(
        sentences.length > 0
          ? sentences
          : ['No selectable text found (this may be a scanned/handwritten PDF).']
      );
    } finally {
      setIsBusy(false);
    }
  };

  const handleExportData = async (format: 'csv' | 'txt' | 'json') => {
    if (format === 'csv') {
      const csv = [
        ['Document', 'Page', 'Text', 'Comment'],
        ...activeWorkspace.excerpts.map((ex) => [
          `"${ex.documentTitle.replace(/"/g, '""')}"`,
          String(ex.pageNumber),
          `"${ex.text.replace(/"/g, '""')}"`,
          `"${ex.comment.replace(/"/g, '""')}"`,
        ]),
      ]
        .map((row) => row.join(','))
        .join('\n');
      await exportTextFile(
        csv,
        `${activeWorkspace.project.title}_excerpts.csv`,
        'text/csv'
      );
      setStatusMessage('Exported Excerpts table to CSV.');
    } else if (format === 'txt') {
      const txt =
        summaryLines.join('\n\n') ||
        activeWorkspace.excerpts.map((ex) => ex.text).join('\n\n');
      await exportTextFile(
        txt,
        `${activeWorkspace.project.title}.txt`,
        'text/plain'
      );
      setStatusMessage('Exported plain text.');
    } else {
      const json = JSON.stringify(activeWorkspace, null, 2);
      await exportTextFile(
        json,
        `${activeWorkspace.project.title}.json`,
        'application/json'
      );
      setStatusMessage('Exported structured JSON.');
    }
  };

  const handleCreatePdf = async (addToProject: boolean) => {
    if (!createTitle.trim() && !createBody.trim()) {
      setStatusMessage('Enter a title or text content to create a PDF.');
      return;
    }
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const title = createTitle.trim() || 'Untitled PDF';
      let bytes = await createPdfFromText(title, createBody);
      if (appSettings.embedProvenance && authUser) {
        const { buildProvenanceBlock, applyProvenanceToPdfBytes } =
          await import('../../lib/provenance');
        const block = buildProvenanceBlock({
          user: authUser,
          mode: appSettings.provenanceIdMode ?? 'hash',
          appName: appSettings.displayName,
        }, { title, kind: 'created-pdf' });
        bytes = await applyProvenanceToPdfBytes(bytes, block).catch(() => bytes);
      }
      const filename = `${title.replace(/[^a-z0-9]/gi, '_')}.pdf`;
      if (addToProject) {
        const file = new File([bytes.slice()], filename, {
          type: 'application/pdf',
        });
        await importPdfToProject(activeWorkspace.project.id, file, title);
        setStatusMessage(`Created "${title}" and added it to your project.`);
      } else {
        await exportBinaryFile(bytes, filename, 'application/pdf');
        setStatusMessage(`Downloaded ${filename}.`);
      }
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to create PDF.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleFillFromNotes = () => {
    if (activeWorkspace.notes.length === 0) {
      setStatusMessage('No notes found in this project yet.');
      return;
    }
    const text = activeWorkspace.notes
      .map((n) => {
        const plain = n.richTextContent
          .replace(/<\/(p|h1|h2|h3|li|div)>/gi, '\n')
          .replace(/<br\s*\/?>/gi, '\n')
          .replace(/<[^>]+>/g, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim();
        return `${n.title}\n${plain}`;
      })
      .join('\n\n---\n\n');
    setCreateBody(text);
    setStatusMessage('Filled PDF content from your project Notes.');
  };

  const handleFillFromExcerpts = () => {
    if (activeWorkspace.excerpts.length === 0) {
      setStatusMessage('No workspace excerpts found yet.');
      return;
    }
    const text = activeWorkspace.excerpts
      .map(
        (ex, idx) =>
          `${idx + 1}. [${ex.documentTitle}, p. ${ex.pageNumber}]\n"${ex.text}"${
            ex.comment ? `\nNote: ${ex.comment}` : ''
          }`
      )
      .join('\n\n');
    setCreateBody(text);
    setStatusMessage('Filled PDF content from your Workspace Excerpts.');
  };

  const inlineTitle =
    tab === 'create'
      ? 'Make / Create New PDF'
      : tab === 'pages'
        ? 'Edit, Organize & Rotate Pages'
        : tab === 'merge'
          ? 'Merge PDFs'
          : tab === 'compare'
            ? 'Compare Two PDFs'
            : tab === 'redact'
              ? 'Export Annotated PDF'
              : 'Summarize & Export CSV';

  const body = (
    <>
      {inlineMode ? (
        <div className="doc-manager-header" style={{ marginBottom: 10 }}>
          <strong>{inlineTitle}</strong>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>
      ) : (
        <>
          <div className="modal-header">
            <h2>PDF Tools & Studio</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={onClose}
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>

          <div className="pdf-studio-suggestions">
            <span className="pdf-suggest-label">
              Suggestions — what you can do:
            </span>
            <div className="pdf-suggest-chips">
              <button
                type="button"
                className={`pdf-suggest-chip ${tab === 'create' ? 'active' : ''}`}
                onClick={() => setTab('create')}
              >
                <FilePlus size={13} />
                <span>Make PDF</span>
              </button>
              <button
                type="button"
                className={`pdf-suggest-chip ${tab === 'pages' ? 'active' : ''}`}
                onClick={() => setTab('pages')}
              >
                <RotateCw size={13} />
                <span>Edit / Split / Watermark</span>
              </button>
              <button
                type="button"
                className={`pdf-suggest-chip ${tab === 'summary' ? 'active' : ''}`}
                onClick={() => setTab('summary')}
              >
                <FileText size={13} />
                <span>Summarize PDF</span>
              </button>
              <button
                type="button"
                className={`pdf-suggest-chip ${tab === 'merge' ? 'active' : ''}`}
                onClick={() => setTab('merge')}
              >
                <Layers size={13} />
                <span>Merge PDFs</span>
              </button>
              <button
                type="button"
                className={`pdf-suggest-chip ${tab === 'compare' ? 'active' : ''}`}
                onClick={() => setTab('compare')}
              >
                <Columns2 size={13} />
                <span>Compare</span>
              </button>
              <button
                type="button"
                className={`pdf-suggest-chip ${tab === 'redact' ? 'active' : ''}`}
                onClick={() => setTab('redact')}
              >
                <Download size={13} />
                <span>Export Annotated</span>
              </button>
            </div>
          </div>

          <div
            className="auth-tabs"
            style={{ gridTemplateColumns: 'repeat(6, 1fr)' }}
          >
            <button
              type="button"
              className={`auth-tab ${tab === 'create' ? 'active' : ''}`}
              onClick={() => setTab('create')}
            >
              Make PDF
            </button>
            <button
              type="button"
              className={`auth-tab ${tab === 'pages' ? 'active' : ''}`}
              onClick={() => setTab('pages')}
            >
              Edit Pages
            </button>
            <button
              type="button"
              className={`auth-tab ${tab === 'merge' ? 'active' : ''}`}
              onClick={() => setTab('merge')}
            >
              Merge
            </button>
            <button
              type="button"
              className={`auth-tab ${tab === 'compare' ? 'active' : ''}`}
              onClick={() => setTab('compare')}
            >
              Compare
            </button>
            <button
              type="button"
              className={`auth-tab ${tab === 'redact' ? 'active' : ''}`}
              onClick={() => setTab('redact')}
            >
              PDF Export
            </button>
            <button
              type="button"
              className={`auth-tab ${tab === 'summary' ? 'active' : ''}`}
              onClick={() => setTab('summary')}
            >
              Summary
            </button>
          </div>
        </>
      )}

      {statusMessage && (
        <div className="alert-banner alert-info" role="status">
          {statusMessage}
        </div>
      )}

      {tab === 'create' && (
        <div className="modal-form">
          <p className="muted-text text-xs">
            Create a brand-new PDF from scratch, or pull text directly from your
            Notes or Workspace Excerpts.
          </p>
          <label className="field-label">
            <span>PDF Title</span>
            <input
              type="text"
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
              placeholder="Document title…"
            />
          </label>
          <div className="inline-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={handleFillFromNotes}
            >
              Fill from Notes
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={handleFillFromExcerpts}
            >
              Fill from Excerpts
            </button>
          </div>
          <label className="field-label">
            <span>Content</span>
            <textarea
              rows={7}
              value={createBody}
              onChange={(e) => setCreateBody(e.target.value)}
              placeholder="Write or paste text here to generate your PDF…"
            />
          </label>
          <div className="inline-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isBusy}
              onClick={() => void handleCreatePdf(true)}
            >
              <FilePlus size={14} />
              <span>Create & Add to Project</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={() => void handleCreatePdf(false)}
            >
              <Download size={14} />
              <span>Download PDF</span>
            </button>
          </div>
        </div>
      )}

      {tab === 'pages' && activeDoc && (
        <div className="modal-form">
          <p className="muted-text text-xs">
            Editing <strong>{activeDoc.title}</strong> ({pageEdits.length}{' '}
            pages). Reorder, rotate, delete, or select pages to extract.
          </p>
          <div
            className="doc-manager-list"
            style={{ maxHeight: 220, overflowY: 'auto' }}
          >
            {pageEdits.map((edit, idx) => (
              <div
                key={`${edit.pageIndex}_${idx}`}
                className="doc-manager-row"
              >
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={selectedPages.includes(edit.pageIndex)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedPages((prev) => [...prev, edit.pageIndex]);
                      } else {
                        setSelectedPages((prev) =>
                          prev.filter((p) => p !== edit.pageIndex)
                        );
                      }
                    }}
                  />
                  <span>
                    Page {edit.pageIndex + 1}
                    {edit.rotateDeltaDeg ? ` (${edit.rotateDeltaDeg}°)` : ''}
                  </span>
                </label>
                <div className="inline-flex gap-1">
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === 0}
                    onClick={() =>
                      setPageEdits((prev) => {
                        const copy = [...prev];
                        [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                        return copy;
                      })
                    }
                    title="Move up"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={idx === pageEdits.length - 1}
                    onClick={() =>
                      setPageEdits((prev) => {
                        const copy = [...prev];
                        [copy[idx + 1], copy[idx]] = [copy[idx], copy[idx + 1]];
                        return copy;
                      })
                    }
                    title="Move down"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() =>
                      setPageEdits((prev) =>
                        prev.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                rotateDeltaDeg:
                                  ((item.rotateDeltaDeg ?? 0) + 90) % 360,
                              }
                            : item
                        )
                      )
                    }
                    title="Rotate 90°"
                  >
                    <RotateCw size={14} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn text-danger"
                    disabled={pageEdits.length <= 1}
                    onClick={() =>
                      setPageEdits((prev) => prev.filter((_, i) => i !== idx))
                    }
                    title="Remove page"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="inline-flex gap-2" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isBusy}
              onClick={() => void handleApplyPageEdits(true)}
            >
              <FilePlus size={14} />
              <span>Save as Project PDF</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={() => void handleApplyPageEdits(false)}
            >
              <Download size={14} />
              <span>Download Edited</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy || selectedPages.length === 0}
              onClick={() => void handleExtractSelected()}
            >
              <Scissors size={14} />
              <span>Extract Selected ({selectedPages.length})</span>
            </button>
          </div>

          <div className="inline-flex gap-2">
            <input
              type="text"
              value={watermarkText}
              onChange={(e) => setWatermarkText(e.target.value)}
              placeholder="Watermark text"
              style={{
                flex: 1,
                padding: '6px 10px',
                border: '1px solid var(--border-strong)',
                borderRadius: 6,
              }}
            />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={isBusy}
              onClick={() => void handleWatermark()}
            >
              Add Watermark PDF
            </button>
          </div>
        </div>
      )}

      {tab === 'merge' && (
        <div className="modal-form">
          {mergeSuccess ? (
            <SuccessPage
              compact
              title="PDF merged"
              message={`Combined ${mergeDocIds.length} documents into "${mergeSuccess.title}".`}
              primaryLabel="Open merged PDF"
              onPrimary={() => {
                setActiveDocumentId(mergeSuccess.id);
                onClose();
              }}
              secondaryLabel="Done"
              onSecondary={onClose}
            />
          ) : (
            <>
          <p className="muted-text text-sm">
            Choose documents to combine into a single PDF:
          </p>
          <div className="doc-manager-list">
            {docs.map((doc) => (
              <label key={doc.id} className="doc-manager-row">
                <span className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={mergeDocIds.includes(doc.id)}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setMergeDocIds((prev) => [...prev, doc.id]);
                      } else {
                        setMergeDocIds((prev) =>
                          prev.filter((id) => id !== doc.id)
                        );
                      }
                    }}
                  />
                  {doc.title} ({doc.pageCount}p)
                </span>
              </label>
            ))}
          </div>
          {mergeDocIds.length > 0 && (
            <div className="merge-order-section">
              <strong className="text-sm">Merge order</strong>
              <div className="doc-manager-list merge-order-list">
                {mergeDocIds.map((docId, index) => {
                  const doc = docs.find((d) => d.id === docId);
                  if (!doc) return null;
                  return (
                    <div key={docId} className="doc-manager-row merge-order-row">
                      <span className="inline-flex items-center gap-2 text-sm">
                        <span className="note-seq-num">{index + 1}.</span>
                        {doc.title} ({doc.pageCount}p)
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={isBusy || index === 0}
                          onClick={() =>
                            setMergeDocIds((prev) => moveItemInOrder(prev, index, -1))
                          }
                          aria-label={`Move ${doc.title} up`}
                          title="Move up"
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={isBusy || index === mergeDocIds.length - 1}
                          onClick={() =>
                            setMergeDocIds((prev) => moveItemInOrder(prev, index, 1))
                          }
                          aria-label={`Move ${doc.title} down`}
                          title="Move down"
                        >
                          <ArrowDown size={15} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn text-danger"
                          disabled={isBusy}
                          onClick={() =>
                            setMergeDocIds((prev) => prev.filter((id) => id !== docId))
                          }
                          aria-label={`Remove ${doc.title} from merge`}
                          title="Remove from merge"
                        >
                          <X size={14} />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="muted-text text-xs">
                Documents and images merge into the new PDF in this order.
              </p>
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary"
            disabled={isBusy || mergeDocIds.length < 2}
            onClick={() => void handleMerge()}
          >
            <Layers size={15} />
            <span>Merge {mergeDocIds.length} PDFs into Project</span>
          </button>
            </>
          )}
        </div>
      )}

      {tab === 'compare' && (
        <div className="modal-form">
          <div className="inline-flex gap-2">
            <select
              className="doc-select"
              value={compareLeftId}
              onChange={(e) => setCompareLeftId(e.target.value)}
              style={{ flex: 1 }}
            >
              {docs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
            <select
              className="doc-select"
              value={compareRightId}
              onChange={(e) => setCompareRightId(e.target.value)}
              style={{ flex: 1 }}
            >
              {docs.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isBusy}
              onClick={() => void handleCompare()}
            >
              <Columns2 size={14} />
              <span>Compare</span>
            </button>
          </div>
          {compareResult && (
            <div
              className="compare-side-by-side"
              style={{ maxHeight: 260, overflowY: 'auto' }}
            >
              <div className="compare-slot">
                <strong>Document A</strong>
                {compareResult.left.slice(0, 20).map((line, idx) => (
                  <p
                    key={idx}
                    className="text-xs"
                    style={{
                      background: compareResult.right.includes(line)
                        ? 'transparent'
                        : 'rgba(239,68,68,0.12)',
                      margin: '3px 0',
                    }}
                  >
                    {line}
                  </p>
                ))}
              </div>
              <div className="compare-slot">
                <strong>Document B</strong>
                {compareResult.right.slice(0, 20).map((line, idx) => (
                  <p
                    key={idx}
                    className="text-xs"
                    style={{
                      background: compareResult.left.includes(line)
                        ? 'transparent'
                        : 'rgba(34,197,94,0.14)',
                      margin: '3px 0',
                    }}
                  >
                    {line}
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'redact' && (
        <div className="modal-form">
          <p className="muted-text text-sm">
            Export <strong>{activeDoc?.title}</strong> as a new PDF with your
            highlights and underlines baked directly into the file.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={isBusy || !activeDoc}
            onClick={() => void handleExportAnnotated()}
          >
            <Shield size={15} />
            <span>Export Annotated PDF</span>
          </button>
          <p className="muted-text text-xs">
            Note: Cryptographic X.509 certificate signing, PDF/UA preflight
            validation, and Windows Shell Preview handlers require native
            desktop/server components unavailable in a browser SPA.
          </p>
        </div>
      )}

      {tab === 'summary' && (
        <div className="modal-form">
          <div className="inline-flex gap-2" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={isBusy || !activeDoc}
              onClick={() => void handleSummarize()}
            >
              <FileText size={14} />
              <span>Summarize Active PDF</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleExportData('csv')}
            >
              <Download size={14} />
              <span>Excerpts CSV</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleExportData('txt')}
            >
              <Download size={14} />
              <span>TXT</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleExportData('json')}
            >
              <Download size={14} />
              <span>JSON</span>
            </button>
          </div>
          {summaryLines.length > 0 && (
            <div className="doc-manager-list">
              {summaryLines.map((line, idx) => (
                <div key={idx} className="doc-manager-row text-sm">
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );

  if (inlineMode) {
    return (
      <div
        className="digest-drawer"
        style={{ margin: '0 12px 6px', maxHeight: '42vh', overflowY: 'auto' }}
        role="region"
        aria-label={inlineTitle}
      >
        {body}
      </div>
    );
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div
        className="modal-card"
        style={{ maxWidth: 680, maxHeight: '88vh', overflowY: 'auto' }}
      >
        {body}
      </div>
    </div>
  );
};
