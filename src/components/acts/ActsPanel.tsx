import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Keyboard,
  Scale,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import {
  hideSoftKeyboard,
  showSoftKeyboardFor,
  subscribeKeyboardVisibility,
} from '../../lib/keyboardToggle';
import { useWorkspace } from '../../context/WorkspaceContext';
import type {
  ActCatalogue,
  ActCatalogueEntry,
  ActInsertDestination,
  ActInsertUnit,
  ActPack,
  ActSection,
} from '../../types/acts';
import {
  deleteActPack,
  downloadActPack,
  formatBytes,
  listDownloadedActIds,
  loadActCatalogue,
  loadActPack,
  searchActCatalogue,
  searchActSections,
} from '../../lib/acts';
import {
  ACT_SECTION_MIME,
  actUnitLabel,
  renderActHtml,
  renderActPlainText,
  chooseCardContent,
  chooseNoteContent,
  sectionSnippet,
} from '../../lib/actContent';
import { searchActsCommon, type SubsectionHit } from '../../lib/actSearch';

const MIN_DRAWER_WIDTH = 300;
const MAX_DRAWER_WIDTH = 560;

export const ActsPanel: React.FC = () => {
  const {
    activeNoteId,
    createNote,
    addIdeaCard,
    requestNoteInsert,
    setDesktopRightTab,
    setMobileTab,
  } = useWorkspace();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerWidth, setDrawerWidth] = useState(380);
  const [dragging, setDragging] = useState(false);
  const [catalogue, setCatalogue] = useState<ActCatalogue | null>(null);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  const [actQuery, setActQuery] = useState('');
  const [commonHits, setCommonHits] = useState<SubsectionHit[]>([]);
  const [actListFilter, setActListFilter] = useState<'all' | 'downloaded' | 'pending'>('all');
  const [copyMenu, setCopyMenu] = useState<{ pack: ActPack; section: ActSection } | null>(null);
  const [commonSearching, setCommonSearching] = useState(false);
  const packsCacheRef = React.useRef<Map<string, ActPack>>(new Map());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pack, setPack] = useState<ActPack | null>(null);
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [sectionQuery, setSectionQuery] = useState('');
  const [sectionNumberInput, setSectionNumberInput] = useState('');
  const [unitKind, setUnitKind] = useState<'whole' | 'sections'>('whole');
  const [selectedSections, setSelectedSections] = useState<Set<string>>(new Set());
  const [destination, setDestination] = useState<ActInsertDestination>('current-note');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const actSearchRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{
    startX: number;
    startWidth: number;
    wasOpen: boolean;
  } | null>(null);
  const didDragRef = useRef(false);

  const isOpen = drawerOpen;
  const closeTimerRef = useRef<number | null>(null);

  // After a successful insert, briefly show the confirmation message,
  // then close the left drawer so the user lands on the inserted
  // card/note.
  const closeDrawerSoon = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setDrawerOpen(false);
      setMessage(null);
    }, 700);
  };

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  useEffect(
    () => () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    },
    []
  );

  const refreshDownloaded = () => {
    listDownloadedActIds()
      .then(setDownloadedIds)
      .catch(() => setDownloadedIds([]));
  };

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    loadActCatalogue()
      .then((loaded) => {
        if (!cancelled) {
          setCatalogue(loaded);
          setCatalogueError(null);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setCatalogueError(err.message);
      });
    refreshDownloaded();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    const onResize = () =>
      setDrawerWidth((prev) =>
        Math.min(prev, Math.max(MIN_DRAWER_WIDTH, window.innerWidth * 0.92))
      );
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const entries = useMemo(
    () => (catalogue ? searchActCatalogue(catalogue.acts, actQuery) : []),
    [catalogue, actQuery]
  );

  // Common search: sections + words across all downloaded packs (debounced).
  useEffect(() => {
    const q = actQuery.trim();
    if (q.length < 2 || downloadedIds.length === 0) {
      setCommonHits([]);
      setCommonSearching(false);
      return;
    }
    let cancelled = false;
    setCommonSearching(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        const packs: ActPack[] = [];
        for (const id of downloadedIds) {
          const cached = packsCacheRef.current.get(id);
          if (cached) { packs.push(cached); continue; }
          const loaded = await loadActPack(id).catch(() => null);
          if (loaded) { packsCacheRef.current.set(id, loaded); packs.push(loaded); }
        }
        if (!cancelled) {
          setCommonHits(searchActsCommon(packs, q));
          setCommonSearching(false);
        }
      })();
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [actQuery, downloadedIds]);

  const filteredEntries = entries.filter((entry) => {
    if (actListFilter === 'downloaded') return downloadedIds.includes(entry.id);
    if (actListFilter === 'pending') return entry.available && !downloadedIds.includes(entry.id);
    return true;
  });

  const selectedEntry: ActCatalogueEntry | null =
    catalogue?.acts.find((act) => act.id === selectedId) ?? null;

  const filteredSections = useMemo(
    () => (pack ? searchActSections(pack, sectionQuery, 300) : []),
    [pack, sectionQuery]
  );

  const unit: ActInsertUnit =
    unitKind === 'whole'
      ? { kind: 'whole' }
      : { kind: 'sections', numbers: [...selectedSections] };

  const unitSize = useMemo(() => {
    if (!pack) return 0;
    if (unit.kind === 'whole') {
      return pack.sections.reduce((sum, section) => sum + section.text.length, 0);
    }
    const wanted = new Set(unit.numbers);
    return pack.sections
      .filter((section) => wanted.has(section.number))
      .reduce((sum, section) => sum + section.text.length, 0);
  }, [pack, unit]);

  useEffect(() => subscribeKeyboardVisibility(setKeyboardVisible), []);

  const toggleKeyboard = () => {
    if (!Capacitor.isNativePlatform()) return;
    if (keyboardVisible) {
      void hideSoftKeyboard();
    } else if (actSearchRef.current) {
      // iOS has no Keyboard.show(): focusing from this tap raises it.
      showSoftKeyboardFor(actSearchRef.current);
    }
  };

  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    didDragRef.current = false;
    dragRef.current = {
      startX: e.clientX,
      startWidth: drawerOpen ? drawerWidth : MIN_DRAWER_WIDTH,
      wasOpen: drawerOpen,
    };
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure on synthetic pointers.
    }
  };

  const onHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 6) didDragRef.current = true;
    if (dx > 6) setDrawerOpen(true);
    if (drag.wasOpen && dx < -140) {
      setDrawerOpen(false);
      return;
    }
    const maxWidth = Math.min(MAX_DRAWER_WIDTH, window.innerWidth * 0.92);
    setDrawerWidth(
      Math.max(MIN_DRAWER_WIDTH, Math.min(drag.startWidth + dx, maxWidth))
    );
  };

  const onHandlePointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
  };

  const onHandleClick = () => {
    if (didDragRef.current) {
      didDragRef.current = false;
      return;
    }
    setDrawerOpen((prev) => !prev);
  };

  const openAct = async (entry: ActCatalogueEntry, preselectSection?: string) => {
    setSelectedId(entry.id);
    setSectionQuery('');
    setSectionNumberInput(preselectSection ?? '');
    setSelectedSections(preselectSection ? new Set([preselectSection]) : new Set());
    setUnitKind(preselectSection ? 'sections' : 'whole');
    setMessage(null);
    setPack(null);
    if (downloadedIds.includes(entry.id)) {
      try {
        setPack(await loadActPack(entry.id));
      } catch {
        setMessage('Could not read the downloaded act.');
      }
    }
  };

  const goToSectionNumber = () => {
    const raw = sectionNumberInput.trim();
    if (!pack || !raw) return;
    const numeric = /^\d+$/.test(raw);
    const found =
      pack.sections.find((section) => section.number.trim() === raw) ??
      (numeric
        ? pack.sections.find(
          (section) =>
            /^\d+$/.test(section.number.trim()) &&
            parseInt(section.number, 10) === parseInt(raw, 10)
        )
        : undefined);
    if (!found) {
      setMessage(`Section ${raw} not found in this act.`);
      return;
    }
    setUnitKind('sections');
    setSelectedSections(new Set([found.number]));
    setSectionQuery('');
    setMessage(`Section ${found.number} selected — tap Insert to add it.`);
  };

  const handleDownload = async () => {
    if (!selectedEntry) return;
    setBusy(true);
    setMessage(null);
    try {
      const downloaded = await downloadActPack(selectedEntry);
      setPack(downloaded);
      refreshDownloaded();
      setMessage(`${selectedEntry.shortTitle} downloaded for offline use.`);
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedId) return;
    setBusy(true);
    try {
      await deleteActPack(selectedId);
      setPack(null);
      refreshDownloaded();
      setMessage('Download removed.');
    } catch {
      setMessage('Could not remove the download.');
    } finally {
      setBusy(false);
    }
  };

  const insertUnit = (unitToInsert: ActInsertUnit, destToUse: ActInsertDestination, targetPack: ActPack | null = pack) => {
    if (!targetPack) return;
    if (unitToInsert.kind === 'sections' && unitToInsert.numbers.length === 0) {
      setMessage('Select at least one section first.');
      return;
    }
    const label = actUnitLabel(targetPack, unitToInsert);
    if (destToUse === 'workspace-card') {
      const card = chooseCardContent(targetPack, unitToInsert);
      addIdeaCard(label, card.text);
      setMessage(
        card.mode === 'inline'
          ? 'Added to the workspace canvas.'
          : 'Large act added as a reference card (tap it on the canvas to read).'
      );
      setDesktopRightTab('workspace');
      setMobileTab('workspace');
      closeDrawerSoon();
      return;
    }
    const note = chooseNoteContent(targetPack, unitToInsert);
    let noteId = destToUse === 'current-note' ? activeNoteId : null;
    if (!noteId) {
      const created = createNote(label, 'General');
      noteId = created?.id ?? null;
    }
    if (!noteId) {
      setMessage('Could not open or create a note.');
      return;
    }
    requestNoteInsert({ html: note.html, noteId });
    setMessage(
      note.mode === 'inline'
        ? 'Inserted into the note.'
        : 'Large act inserted as a reference pill (tap it in the note to read).'
    );
    setDesktopRightTab('notes');
    setMobileTab('notes');
    closeDrawerSoon();
  };

  const startActDrag = (
    e: React.DragEvent,
    dragPack: ActPack,
    section: ActSection
  ) => {
    const unit: ActInsertUnit = { kind: 'sections', numbers: [section.number] };
    const payload = {
      packId: dragPack.id,
      sectionNumber: section.number,
      title: actUnitLabel(dragPack, unit),
      html: renderActHtml(dragPack, unit),
      text: renderActPlainText(dragPack, unit),
    };
    e.dataTransfer.setData(ACT_SECTION_MIME, JSON.stringify(payload));
    e.dataTransfer.setData('text/plain', payload.text);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const copyActText = async (dragPack: ActPack, section: ActSection) => {
    const text = renderActPlainText(dragPack, {
      kind: 'sections',
      numbers: [section.number],
    });
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Section copied to clipboard.');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      setMessage('Section copied to clipboard.');
    }
    setCopyMenu(null);
  };

  const handleInsert = () => insertUnit(unit, destination);

  const toggleSection = (number: string) => {
    setSelectedSections((prev) => {
      const next = new Set(prev);
      if (next.has(number)) next.delete(number);
      else next.add(number);
      return next;
    });
  };

  return (
    <div
      className={`acts-drawer-left ${isOpen ? 'open' : ''} ${dragging ? 'dragging' : ''}`}
      style={{ '--acts-width': `${drawerWidth}px` } as React.CSSProperties}
      aria-label="Indian bare acts drawer"
    >
      {isOpen && (
        <div className="acts-drawer-panel">
          <div className="acts-drawer-panel-head">
            <span className="acts-handle-title">
              <Scale size={16} />
              Indian Bare Acts
            </span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close Indian bare acts"
              title="Close"
            >
              <X size={16} />
            </button>
          </div>
          <div className="acts-drawer-inner">
            {!selectedEntry ? (
              <>
                <div className="acts-search">
                  <Search size={15} />
                  <input
                    ref={actSearchRef}
                    value={actQuery}
                    onChange={(e) => setActQuery(e.target.value)}
                    placeholder="Search acts, sections or words (e.g. 103, murder)"
                    aria-label="Search acts"
                    inputMode="search"
                    enterKeyHint="search"
                  />
                  {Capacitor.isNativePlatform() && (
                    <button
                      type="button"
                      className={`icon-btn acts-keyboard-btn ${keyboardVisible ? 'active' : ''}`}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => void toggleKeyboard()}
                      aria-label={keyboardVisible ? 'Hide keyboard' : 'Show keyboard'}
                      title={keyboardVisible ? 'Hide keyboard' : 'Show keyboard'}
                    >
                      <Keyboard size={16} />
                    </button>
                  )}
                </div>
                <div className="acts-drawer-body">
                  {catalogueError && (
                    <p className="muted-text text-xs">
                      Act catalogue unavailable: {catalogueError}
                    </p>
                  )}
                  {!catalogue && !catalogueError && (
                    <p className="muted-text text-xs">Loading catalogue…</p>
                  )}
                  <div className="acts-filter-chips" role="radiogroup" aria-label="Filter acts">
                    {(
                      [
                        ['all', 'All'],
                        ['downloaded', `Downloaded (${downloadedIds.length})`],
                        ['pending', 'To download'],
                      ] as Array<['all' | 'downloaded' | 'pending', string]>
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={actListFilter === value}
                        className={`acts-filter-chip ${actListFilter === value ? 'active' : ''}`}
                        onClick={() => setActListFilter(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {actQuery.trim().length >= 2 && (
                    <div className="acts-common-results" aria-label="Section and word matches">
                      <div className="muted-text text-xs">
                        Sections &amp; words:{' '}
                        {commonSearching
                          ? 'searching downloaded acts…'
                          : downloadedIds.length === 0
                            ? 'download an act to search inside it'
                            : ` ${commonHits.length} match(es)`}
                      </div>
                      {commonHits.map((hit) => (
                        <div
                          key={`${hit.packId}-${hit.section.number}-${hit.blockIndex}`}
                          className="acts-list-item acts-hit-row"
                          draggable
                          onDragStart={(e) => {
                            const hp = packsCacheRef.current.get(hit.packId);
                            if (hp) startActDrag(e, hp, hit.section);
                          }}
                        >
                          <button
                            type="button"
                            className="acts-list-main acts-hit-main"
                            onClick={() => {
                              const entry = catalogue?.acts.find((a) => a.id === hit.packId);
                              if (entry) void openAct(entry, hit.section.number);
                            }}
                          >
                            <strong>
                              <span className="badge badge-blue">{hit.packShortTitle}</span>{' '}
                              Section {hit.section.number}
                              {hit.section.heading ? ` · ${hit.section.heading}` : ''}
                            </strong>
                            <span className="muted-text text-xs acts-hit-snippet">{hit.blockText}</span>
                          </button>
                          <span className="acts-quick-actions">
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => insertUnit({ kind: 'sections', numbers: [hit.section.number] }, 'workspace-card', packsCacheRef.current.get(hit.packId) ?? null)}
                            >
                              + Workspace
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => insertUnit({ kind: 'sections', numbers: [hit.section.number] }, 'current-note', packsCacheRef.current.get(hit.packId) ?? null)}
                            >
                              + Note
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => {
                                const hp = packsCacheRef.current.get(hit.packId);
                                if (hp) setCopyMenu({ pack: hp, section: hit.section });
                              }}
                            >
                              Copy to…
                            </button>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {filteredEntries.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={`acts-list-item ${downloadedIds.includes(entry.id) ? 'is-downloaded' : ''}`}
                      onClick={() => void openAct(entry)}
                    >
                      <span className="acts-list-main">
                        <strong>
                          {entry.shortTitle} <span className="muted-text">{entry.year}</span>
                        </strong>
                        <span className="muted-text text-xs">{entry.title}</span>
                      </span>
                      <span className="acts-list-meta">
                        {downloadedIds.includes(entry.id) ? (
                          <span className="badge badge-green">Downloaded</span>
                        ) : entry.available ? (
                          <span className="muted-text text-xs">
                            {entry.sectionCount > 0
                              ? `${entry.sectionCount} sections · ${formatBytes(entry.sizeBytes)}`
                              : formatBytes(entry.sizeBytes)}
                          </span>
                        ) : (
                          <span className="badge badge-blue">Not published</span>
                        )}
                      </span>
                    </button>
                  ))}
                  {filteredEntries.length === 0 && catalogue && (
                    <p className="muted-text text-xs">
                      {actListFilter === 'downloaded'
                        ? 'No acts downloaded yet — use “To download” to pick one.'
                        : actListFilter === 'pending'
                          ? 'Everything available is already downloaded.'
                          : 'No acts match that search.'}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="acts-detail-header">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setSelectedId(null)}
                    aria-label="Back to act list"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <div className="acts-detail-title">
                    <strong>
                      {selectedEntry.shortTitle} {selectedEntry.year}
                    </strong>
                    <span className="muted-text text-xs">
                      {selectedEntry.title}
                      {pack ? ` · ${pack.sectionCount} sections` : ''}
                    </span>
                  </div>
                </div>

                {!pack ? (
                  <div className="acts-drawer-body acts-download-box">
                    <p className="text-sm">
                      {selectedEntry.available
                        ? 'Download this bare act to read and insert it offline.'
                        : 'This act has not been published to the act library yet.'}
                    </p>
                    {selectedEntry.available && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={() => void handleDownload()}
                      >
                        <Download size={15} />
                        <span>
                          {busy
                            ? 'Downloading…'
                            : `Download (${formatBytes(selectedEntry.sizeBytes)})`}
                        </span>
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="acts-search">
                      <Search size={15} />
                      <input
                        value={sectionQuery}
                        onChange={(e) => setSectionQuery(e.target.value)}
                        placeholder="Search sections (number or title)"
                        aria-label="Search sections"
                        inputMode="search"
                        enterKeyHint="search"
                      />
                      <span className="acts-section-jump">
                        <input
                          value={sectionNumberInput}
                          onChange={(e) => setSectionNumberInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              goToSectionNumber();
                            }
                          }}
                          placeholder="Section no."
                          aria-label="Section number"
                          inputMode="numeric"
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={goToSectionNumber}
                          aria-label="Find section"
                        >
                          Go
                        </button>
                      </span>
                    </div>

                    <div className="acts-drawer-body">
                      <div className="acts-unit-row" role="radiogroup" aria-label="Insert unit">
                        <label className="acts-radio">
                          <input
                            type="radio"
                            name="act-unit"
                            checked={unitKind === 'whole'}
                            onChange={() => setUnitKind('whole')}
                          />
                          <span>Whole act</span>
                        </label>
                        <label className="acts-radio">
                          <input
                            type="radio"
                            name="act-unit"
                            checked={unitKind === 'sections'}
                            onChange={() => setUnitKind('sections')}
                          />
                          <span>Selected sections</span>
                        </label>
                      </div>

                      {unitKind === 'sections' && (
                        <>
                          <div className="acts-section-toolbar">
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() =>
                                setSelectedSections(
                                  new Set(filteredSections.map((section) => section.number))
                                )
                              }
                            >
                              Select all results
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => setSelectedSections(new Set())}
                            >
                              Clear
                            </button>
                            <span className="muted-text text-xs">
                              {selectedSections.size} selected
                            </span>
                          </div>
                          <div className="acts-section-list">
                            {filteredSections.map((section) => (
                              <label
                                key={section.number}
                                className="acts-section-row"
                                draggable
                                onDragStart={(e) => {
                                  if (pack) startActDrag(e, pack, section);
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={selectedSections.has(section.number)}
                                  onChange={() => toggleSection(section.number)}
                                />
                                <span className="acts-section-main">
                                  <strong>
                                    {section.number}
                                    {section.heading ? ` · ${section.heading}` : ''}
                                  </strong>
                                  <span className="muted-text text-xs">
                                    {sectionSnippet(section, sectionQuery)}
                                  </span>
                                  <span className="acts-quick-actions">
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        insertUnit(
                                          {
                                            kind: 'sections',
                                            numbers: [section.number],
                                          },
                                          'workspace-card'
                                        );
                                      }}
                                    >
                                      + Workspace
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        insertUnit(
                                          {
                                            kind: 'sections',
                                            numbers: [section.number],
                                          },
                                          'current-note'
                                        );
                                      }}
                                    >
                                      + Note
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-xs"
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        if (pack) setCopyMenu({ pack, section });
                                      }}
                                    >
                                      Copy to…
                                    </button>
                                  </span>
                                </span>
                              </label>
                            ))}
                            {filteredSections.length === 0 && (
                              <p className="muted-text text-xs">No sections match.</p>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    <div className="acts-drawer-footer">
                      <div
                        className="acts-destinations"
                        role="radiogroup"
                        aria-label="Where to add the act"
                      >
                        {(
                          [
                            ['workspace-card', 'Workspace'],
                            ['current-note', 'Current note'],
                            ['new-note', 'New note'],
                          ] as Array<[ActInsertDestination, string]>
                        ).map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={destination === value}
                            className={`acts-destination-chip ${destination === value ? 'active' : ''
                              }`}
                            onClick={() => setDestination(value)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <div className="acts-footer-row">
                        <button
                          type="button"
                          className="btn btn-primary acts-insert-btn"
                          onClick={handleInsert}
                        >
                          Insert ({formatBytes(unitSize)})
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs acts-delete-btn"
                          disabled={busy}
                          onClick={() => void handleDelete()}
                        >
                          <Trash2 size={13} />
                          <span>Remove download</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}

            {message && (
              <div className="acts-message" role="status">
                {message}
              </div>
            )}
          </div>
        </div>
      )}
      <div
        className="acts-drawer-side-handle"
        role="button"
        tabIndex={0}
        aria-label="Drag to open Indian bare acts"
        aria-expanded={isOpen}
        onPointerDown={onHandlePointerDown}
        onPointerMove={onHandlePointerMove}
        onPointerUp={onHandlePointerUp}
        onPointerCancel={onHandlePointerUp}
        onClick={onHandleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setDrawerOpen((prev) => !prev);
          }
        }}
      >
        <Scale size={16} />
        {isOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
      </div>
      {copyMenu && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setCopyMenu(null)}>
          <div className="modal-card acts-copy-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                Section {copyMenu.section.number}
                {copyMenu.section.heading ? ` · ${copyMenu.section.heading}` : ''}
              </h2>
              <button type="button" className="icon-btn" onClick={() => setCopyMenu(null)} aria-label="Close copy options">
                <X size={16} />
              </button>
            </div>
            <p className="muted-text text-xs">
              {copyMenu.pack.title} — or drag this section onto the PDF, Notes, or Workspace.
            </p>
            <div className="acts-copy-list">
              <button type="button" className="btn btn-secondary" onClick={() => void copyActText(copyMenu.pack, copyMenu.section)}>
                Copy text
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { insertUnit({ kind: 'sections', numbers: [copyMenu.section.number] }, 'current-note', copyMenu.pack); setCopyMenu(null); }}
              >
                Insert into current note
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { insertUnit({ kind: 'sections', numbers: [copyMenu.section.number] }, 'new-note', copyMenu.pack); setCopyMenu(null); }}
              >
                New note
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { insertUnit({ kind: 'sections', numbers: [copyMenu.section.number] }, 'workspace-card', copyMenu.pack); setCopyMenu(null); }}
              >
                Workspace card
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const unit: ActInsertUnit = { kind: 'sections', numbers: [copyMenu.section.number] };
                  window.dispatchEvent(
                    new CustomEvent('agrasandhani:add-act-excerpt', {
                      detail: {
                        packId: copyMenu.pack.id,
                        sectionNumber: copyMenu.section.number,
                        title: actUnitLabel(copyMenu.pack, unit),
                        html: renderActHtml(copyMenu.pack, unit),
                        text: renderActPlainText(copyMenu.pack, unit),
                      },
                    })
                  );
                  setCopyMenu(null);
                  setMessage('Added to the current PDF page as an excerpt.');
                }}
              >
                Add to current PDF page
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
