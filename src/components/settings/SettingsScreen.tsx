import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  Download,
  Eraser,
  HardDrive,
  Keyboard,
  Package,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { READING_MODES, getReadingModeMeta } from '../../lib/themes';
import { DOCUMENT_FONTS } from '../notes/NoteEditor';
import {
  deleteActPack,
  formatBytes,
  listDownloadedActIds,
  loadActCatalogue,
} from '../../lib/acts';
import type { ActCatalogue } from '../../types/acts';
import {
  buildProvenanceBlock,
  provenancePreview,
  verifyPackageJson,
  type ProvenanceVerification,
} from '../../lib/provenance';
import { LAYOUT_PREFIX } from '../../lib/storage';
import {
  TOOL_CATALOG,
  WS_RAIL_ORDER,
  PDF_RAIL_ORDER,
  NOTES_RAIL_ORDER,
  isToolVisible,
  moveToolInOrder,
  orderedToolIds,
  withToolVisibility,
} from '../../lib/toolVisibility';
import type {
  HighlightColor,
  ProvenanceIdMode,
  UiHandedness,
  UiTextSize,
} from '../../types/agrasandhani';

const UI_SCALES: Array<{ id: UiTextSize; label: string }> = [
  { id: 's', label: 'Small' },
  { id: 'm', label: 'Medium' },
  { id: 'l', label: 'Large' },
  { id: 'xl', label: 'Extra large' },
];

const ZOOM_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const SettingsScreen: React.FC = () => {
  const {
    user,
    settings,
    updateSettings,
    updateProfileAndSettings,
    activeTheme,
    setReadingTheme,
    setSettingsOpen,
  } = useAuth();
  const { projects, exportProjectPackage, importProjectPackage, importedProvenance } =
    useWorkspace();

  const [profileName, setProfileName] = useState(user?.name ?? '');
  const [displayName, setDisplayName] = useState(settings.displayName ?? 'Agrasandhani');
  const [courtBaseUrl, setCourtBaseUrl] = useState(settings.courtApiBaseUrl ?? '');
  const [courtApiKey, setCourtApiKey] = useState(settings.courtApiKey ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<ProvenanceVerification | null>(null);
  const [storageInfo, setStorageInfo] = useState<string>('…');
  const [persistent, setPersistent] = useState<boolean | null>(null);
  const [actsCatalogue, setActsCatalogue] = useState<ActCatalogue | null>(null);
  const [downloadedActs, setDownloadedActs] = useState<string[]>([]);
  const [eraseArmed, setEraseArmed] = useState(false);
  const [courtTest, setCourtTest] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (navigator.storage?.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          if (cancelled) return;
          const used = est.usage ?? 0;
          const quota = est.quota ?? 0;
          setStorageInfo(
            quota > 0
              ? `${formatBytes(used)} used of ${formatBytes(quota)} available`
              : `${formatBytes(used)} used`
          );
        })
        .catch(() => setStorageInfo('unavailable'));
    }
    if (navigator.storage?.persisted) {
      navigator.storage
        .persisted()
        .then((v) => !cancelled && setPersistent(v))
        .catch(() => setPersistent(null));
    }
    loadActCatalogue()
      .then((cat) => !cancelled && setActsCatalogue(cat))
      .catch(() => setActsCatalogue(null));
    listDownloadedActIds()
      .then((ids) => !cancelled && setDownloadedActs(ids))
      .catch(() => setDownloadedActs([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const provenanceSample = useMemo(() => {
    if (!user) return null;
    return buildProvenanceBlock({
      user,
      mode: settings.provenanceIdMode ?? 'hash',
      appName: settings.displayName,
      createdAt: '2026-12-09T00:00:00.000Z',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, settings.provenanceIdMode, settings.displayName]);

  const downloadedActEntries = useMemo(
    () =>
      (actsCatalogue?.acts ?? []).filter((a) => downloadedActs.includes(a.id)),
    [actsCatalogue, downloadedActs]
  );

  const handleExportBackup = async () => {
    setMessage('Preparing backup…');
    try {
      const packages: unknown[] = [];
      for (const project of projects) {
        const raw = await exportProjectPackage(project.id);
        if (raw) packages.push(JSON.parse(raw));
      }
      downloadJson(
        `agrasandhani-backup-${new Date().toISOString().slice(0, 10)}.json`,
        {
          format: 'agrasandhani-backup-v1',
          exportedAt: new Date().toISOString(),
          projects: packages,
        }
      );
      setMessage(`Backup exported (${packages.length} project(s)). Keep it somewhere safe.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Backup export failed.');
    }
  };

  const handleImportBackup = async (file: File) => {
    setMessage('Importing backup…');
    try {
      const parsed = JSON.parse(await file.text()) as { projects?: unknown[] };
      const list = parsed.projects ?? [];
      for (const pkg of list) {
        await importProjectPackage(JSON.stringify(pkg));
      }
      setMessage(`Backup imported (${list.length} project(s)).`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Backup import failed.');
    }
  };

  const handleVerifyFile = async (file: File) => {
    const text = await file.text();
    setVerifyResult(verifyPackageJson(text));
  };

  const handleEraseAll = async () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('agrasandhani_'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // storage unavailable — reload below still resets session state
    }
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('agrasandhani_db');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    }).catch(() => undefined);
    window.location.reload();
  };

  const handleCourtTest = async () => {
    setCourtTest('Testing…');
    const base = (courtBaseUrl.trim() || settings.courtApiBaseUrl || 'http://localhost:8787').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/health`, {
        headers: courtApiKey ? { 'x-api-key': courtApiKey } : {},
      });
      setCourtTest(res.ok ? `Connected (${res.status}) at ${base}` : `Responded ${res.status} at ${base}`);
    } catch (err) {
      setCourtTest(`Could not reach ${base}: ${err instanceof Error ? err.message : 'network error'}`);
    }
  };

  const handleDeleteAct = async (id: string) => {
    await deleteActPack(id).catch(() => undefined);
    setDownloadedActs((prev) => prev.filter((x) => x !== id));
  };

  const handleResetLayout = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(LAYOUT_PREFIX))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
    setMessage('Workspace layout reset. Defaults apply the next time you open a project.');
  };

  return (
    <div className="settings-screen" role="dialog" aria-label="Settings">
      <header className="settings-header">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setSettingsOpen(false)}
          aria-label="Back"
        >
          <ChevronLeft size={18} />
          <span>Back</span>
        </button>
        <h2>Settings</h2>
        <span className="settings-header-spacer" />
      </header>

      <div className="settings-body">
        {message && (
          <div className="alert-banner alert-info" role="status">
            {message}
          </div>
        )}

        <section className="settings-card" aria-label="Account">
          <h3>Account</h3>
          <label className="field-label">
            <span>Your name (on your work)</span>
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
            />
          </label>
          <div className="settings-row-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                if (profileName.trim()) updateProfileAndSettings({ name: profileName.trim() });
                setMessage('Account name saved.');
              }}
            >
              Save name
            </button>
            {user && <span className="muted-text text-xs">{user.email}</span>}
          </div>
        </section>

        <section className="settings-card" aria-label="Appearance">
          <h3>Appearance</h3>
          <div className="settings-theme-grid" role="radiogroup" aria-label="Reading mode theme">
            {READING_MODES.map((mode) => {
              const selected = mode.id === activeTheme;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`settings-theme-card ${selected ? 'selected' : ''}`}
                  onClick={() => setReadingTheme(mode.id)}
                >
                  <span
                    className="theme-swatch-preview"
                    style={{
                      background: mode.swatchBg,
                      color: mode.swatchInk,
                      borderColor: mode.swatchBorder,
                    }}
                  >
                    Aa
                  </span>
                  <span className="theme-option-title">{mode.label}</span>
                  <span className="muted-text text-xs">{mode.description}</span>
                  {selected && <Check size={14} className="theme-option-check" />}
                </button>
              );
            })}
          </div>
          <p className="muted-text text-xs">
            Current: {getReadingModeMeta(activeTheme).label}
          </p>

          <label className="field-label">
            <span>Text size</span>
            <div className="settings-segmented" role="radiogroup" aria-label="UI text size">
              {UI_SCALES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={(settings.uiTextSize ?? 'm') === s.id}
                  className={`settings-segment ${(settings.uiTextSize ?? 'm') === s.id ? 'active' : ''}`}
                  onClick={() => updateSettings({ uiTextSize: s.id })}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </label>

          <label className="field-label">
            <span>Document font (new notes)</span>
            <select
              value={settings.documentFont ?? DOCUMENT_FONTS[0].value}
              onChange={(e) => updateSettings({ documentFont: e.target.value })}
            >
              {DOCUMENT_FONTS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field-label">
            <span>Default highlight colour</span>
            <select
              value={settings.defaultHighlightColor}
              onChange={(e) =>
                updateSettings({ defaultHighlightColor: e.target.value as HighlightColor })
              }
            >
              <option value="yellow">Yellow</option>
              <option value="blue">Blue</option>
              <option value="green">Green</option>
              <option value="pink">Pink</option>
            </select>
          </label>

          <label className="settings-toggle-row">
            <input
              type="checkbox"
              checked={settings.reduceMotion ?? false}
              onChange={(e) => updateSettings({ reduceMotion: e.target.checked })}
            />
            <span>Reduce motion (fewer animations)</span>
          </label>
        </section>

        <section className="settings-card" aria-label="App identity">
          <h3>App name</h3>
          <label className="field-label">
            <span>Display name inside the app</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Agrasandhani"
            />
          </label>
          <div className="settings-row-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                updateSettings({ displayName: displayName.trim() || 'Agrasandhani' });
                setMessage('App display name saved.');
              }}
            >
              Save app name
            </button>
          </div>
          <p className="muted-text text-xs">
            Renames the app inside Agrasandhani (headers, exports). The iPad/Android
            home-screen name changes only in the next store build.
          </p>
        </section>

        <section className="settings-card" aria-label="Workspace layout">
          <h3>Workspace layout</h3>
          <label className="field-label">
            <span>Open projects on this tab</span>
            <select
              value={settings.defaultRightTab ?? 'workspace'}
              onChange={(e) =>
                updateSettings({
                  defaultRightTab: e.target.value as 'workspace' | 'notes',
                })
              }
            >
              <option value="workspace">Workspace canvas</option>
              <option value="notes">Notes</option>
            </select>
          </label>
          <label className="field-label">
            <span>Default split — document pane {settings.defaultSplitPercent ?? 52}%</span>
            <input
              type="range"
              min={30}
              max={72}
              step={2}
              value={settings.defaultSplitPercent ?? 52}
              onChange={(e) =>
                updateSettings({ defaultSplitPercent: Number(e.target.value) })
              }
              aria-label="Default split percent"
            />
          </label>
          <label className="field-label">
            <span>Default canvas zoom</span>
            <select
              value={String(settings.defaultCanvasZoom ?? 1)}
              onChange={(e) => updateSettings({ defaultCanvasZoom: Number(e.target.value) })}
            >
              {ZOOM_OPTIONS.map((z) => (
                <option key={z} value={z}>
                  {Math.round(z * 100)}%
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            <span>Handedness (floating tools side)</span>
            <div className="settings-segmented" role="radiogroup" aria-label="Handedness">
              {(['right', 'left'] as UiHandedness[]).map((h) => (
                <button
                  key={h}
                  type="button"
                  role="radio"
                  aria-checked={(settings.handedness ?? 'right') === h}
                  className={`settings-segment ${(settings.handedness ?? 'right') === h ? 'active' : ''}`}
                  onClick={() => updateSettings({ handedness: h })}
                >
                  {h === 'right' ? 'Right-handed' : 'Left-handed'}
                </button>
              ))}
            </div>
          </label>
          <label className="settings-toggle-row">
            <input
              type="checkbox"
              checked={settings.pencilOnlyDefault ?? false}
              onChange={(e) => updateSettings({ pencilOnlyDefault: e.target.checked })}
            />
            <span>
              <Keyboard size={14} /> Pencil-only drawing by default (fingers pan instead)
            </span>
          </label>
          <label className="settings-toggle-row">
            <input
              type="checkbox"
              checked={settings.fingerDraw ?? false}
              onChange={(e) => updateSettings({ fingerDraw: e.target.checked })}
            />
            <span>
              <Keyboard size={14} /> Finger draw by default (finger acts as a stylus, LiquidText-style)
            </span>
          </label>
          <div className="settings-row-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleResetLayout}>
              Reset workspace layout
            </button>
          </div>
        </section>


        <section className="settings-card" aria-label="Tools and shortcuts">
          <h3>Tools &amp; shortcuts</h3>
          <p className="muted-text text-xs">
            Tools you don&apos;t need as one-tap shortcuts can be tucked away here —
            they disappear from the workspace/PDF/notes rails. Everything you
            actually use daily stays one tap away.
          </p>
          {(['Workspace', 'PDF', 'Notes'] as const).map((group) => (
            <div key={group}>
              <h4 className="settings-tools-group">{group}</h4>
              {TOOL_CATALOG.filter((tool) => tool.group === group).map((tool) => {
                const groupOrder =
                  group === 'Workspace'
                    ? WS_RAIL_ORDER
                    : group === 'PDF'
                      ? PDF_RAIL_ORDER
                      : NOTES_RAIL_ORDER;
                const fullOrder = orderedToolIds(groupOrder, settings.toolOrder);
                const pos = fullOrder.indexOf(tool.id);
                const move = (step: -1 | 1) => {
                  const moved = moveToolInOrder(settings.toolOrder, groupOrder, tool.id, step);
                  const others = (settings.toolOrder ?? []).filter(
                    (x) => !(groupOrder as readonly string[]).includes(x)
                  );
                  updateSettings({ toolOrder: [...others, ...moved] });
                };
                return (
                  <div key={tool.id} className="settings-tool-row">
                    <label className="settings-toggle-row settings-tool-label">
                      <input
                        type="checkbox"
                        checked={isToolVisible(settings, tool.id)}
                        onChange={(e) =>
                          updateSettings({
                            hiddenTools: withToolVisibility(
                              settings.hiddenTools,
                              tool.id,
                              e.target.checked
                            ),
                          })
                        }
                      />
                      <span>{tool.label}</span>
                    </label>
                    <button
                      type="button"
                      className="icon-btn settings-tool-move"
                      aria-label={`Move ${tool.label} up`}
                      title="Move up"
                      disabled={pos <= 0}
                      onClick={() => move(-1)}
                    >
                      <ChevronUp size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn settings-tool-move"
                      aria-label={`Move ${tool.label} down`}
                      title="Move down"
                      disabled={pos < 0 || pos >= fullOrder.length - 1}
                      onClick={() => move(1)}
                    >
                      <ChevronDown size={15} />
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </section>

        <section className="settings-card" aria-label="Work embedding">
          <h3>
            <ShieldCheck size={16} /> Work embedding (invisible)
          </h3>
          <label className="settings-toggle-row">
            <input
              type="checkbox"
              checked={settings.embedProvenance ?? true}
              onChange={(e) => updateSettings({ embedProvenance: e.target.checked })}
            />
            <span>Embed my provenance code in exports</span>
          </label>
          <p className="muted-text text-xs">
            A tamper-evident code is written into export metadata — project packages,
            PDF properties, and invisible comments in Word/Markdown/HTML reports. It
            never appears in the document itself, and anyone can verify it when the
            file comes back.
          </p>
          <label className="field-label">
            <span>Identify me as</span>
            <div className="settings-segmented" role="radiogroup" aria-label="Provenance identity mode">
              {(
                [
                  ['name', 'My name'],
                  ['hash', 'Hash only'],
                  ['anon', 'Anonymous'],
                ] as Array<[ProvenanceIdMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={(settings.provenanceIdMode ?? 'hash') === mode}
                  className={`settings-segment ${(settings.provenanceIdMode ?? 'hash') === mode ? 'active' : ''}`}
                  onClick={() => updateSettings({ provenanceIdMode: mode })}
                >
                  {label}
                </button>
              ))}
            </div>
          </label>
          {provenanceSample && (
            <p className="muted-text text-xs">
              Preview: <code>{provenancePreview(provenanceSample)}</code>
            </p>
          )}
          <label className="field-label">
            <span>Verify a project package</span>
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Verify a project package file"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleVerifyFile(f);
              }}
            />
          </label>
          {verifyResult && (
            <div className={`alert-banner ${verifyResult.valid ? 'alert-info' : 'alert-error'}`} role="status">
              <span>
                {verifyResult.reason}
                {verifyResult.block
                  ? ` Code ${verifyResult.block.code} · ${verifyResult.block.createdAt.slice(0, 10)}${verifyResult.block.creatorName ? ` · ${verifyResult.block.creatorName}` : ''}`
                  : ''}
              </span>
            </div>
          )}
          {importedProvenance && (
            <p className="muted-text text-xs">
              Last imported package:{' '}
              {importedProvenance.valid
                ? `verified (${importedProvenance.block?.code})`
                : `not verified — ${importedProvenance.reason}`}
            </p>
          )}
        </section>

        <section className="settings-card" aria-label="Court API">
          <h3>Case API connection</h3>
          <label className="field-label">
            <span>API base URL</span>
            <input
              type="url"
              value={courtBaseUrl}
              onChange={(e) => setCourtBaseUrl(e.target.value)}
              placeholder="http://localhost:8787"
              inputMode="url"
            />
          </label>
          <label className="field-label">
            <span>API key</span>
            <input
              type="password"
              value={courtApiKey}
              onChange={(e) => setCourtApiKey(e.target.value)}
              placeholder="agr_…"
              autoComplete="off"
            />
          </label>
          <div className="settings-row-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                updateSettings({
                  courtApiBaseUrl: courtBaseUrl.trim(),
                  courtApiKey: courtApiKey.trim(),
                })
              }
            >
              Save connection
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleCourtTest()}>
              Test connection
            </button>
          </div>
          {courtTest && <p className="muted-text text-xs">{courtTest}</p>}
        </section>

        <section className="settings-card" aria-label="Downloaded acts">
          <h3>
            <Package size={16} /> Downloaded bare acts
          </h3>
          {downloadedActEntries.length === 0 ? (
            <p className="muted-text text-xs">
              No acts downloaded yet. Open the Acts drawer in any project to download.
            </p>
          ) : (
            <div className="settings-acts-list">
              {downloadedActEntries.map((act) => (
                <div key={act.id} className="settings-act-row">
                  <span>
                    <strong>{act.shortTitle}</strong>{' '}
                    <span className="muted-text text-xs">
                      {act.sectionCount} sections · {formatBytes(act.sizeBytes)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="icon-btn text-danger"
                    aria-label={`Remove ${act.shortTitle} download`}
                    onClick={() => void handleDeleteAct(act.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="settings-card" aria-label="Storage and backup">
          <h3>
            <HardDrive size={16} /> Storage &amp; backup
          </h3>
          <p className="text-sm">
            Local storage: <strong>{storageInfo}</strong>
          </p>
          <p className="muted-text text-xs">
            Persistent storage on this device:{' '}
            {persistent === null ? 'unknown' : persistent ? 'granted' : 'not granted'}
          </p>
          <div className="settings-row-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={async () => {
                const granted = await navigator.storage?.persist().catch(() => false);
                setPersistent(Boolean(granted));
                setMessage(granted ? 'Persistent storage granted.' : 'Persistent storage was not granted by the system.');
              }}
            >
              Protect my data from cleanup
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleExportBackup()}>
              <Download size={14} /> Export backup (all projects)
            </button>
            <label className="btn btn-secondary btn-sm settings-file-btn">
              <Upload size={14} /> Import backup
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                aria-label="Import backup file"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportBackup(f);
                }}
              />
            </label>
          </div>
          <div className="settings-danger-zone">
            <strong className="text-danger text-sm">Danger zone</strong>
            <p className="muted-text text-xs">
              Erase everything on this device (projects, notes, PDFs, downloads).
              Export a backup first — this cannot be undone.
            </p>
            {!eraseArmed ? (
              <button type="button" className="btn btn-ghost btn-sm text-danger" onClick={() => setEraseArmed(true)}>
                <Eraser size={14} /> Erase all local data…
              </button>
            ) : (
              <div className="settings-row-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleEraseAll()}>
                  Yes, erase everything
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEraseArmed(false)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="settings-card" aria-label="About">
          <h3>About</h3>
          <p className="text-sm">
            {settings.displayName || 'Agrasandhani'} · Version 1.0.0
          </p>
          <p className="muted-text text-xs">
            Signed in as {user?.name ?? 'guest'}
            {user?.email ? ` (${user.email})` : ''} · Sources:{' '}
            {actsCatalogue ? `${actsCatalogue.acts.filter((a) => a.available).length}/${actsCatalogue.acts.length} bare acts available` : 'acts catalogue unavailable'}
          </p>
          <p className="muted-text text-xs">{navigator.userAgent}</p>
        </section>
      </div>
    </div>
  );
};
