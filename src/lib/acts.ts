import type {
  ActCatalogue,
  ActCatalogueEntry,
  ActPack,
  ActSection,
} from '../types/acts';
import { ACT_PACKS_STORE, openPdfDatabase } from './storage';

const ACTS_BASE: string = (
  (import.meta.env.VITE_ACTS_BASE_URL as string | undefined) ??
  `${import.meta.env.BASE_URL ?? '/'}acts`
).replace(/\/$/, '');

let catalogueCache: ActCatalogue | null = null;

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void
): Promise<T | undefined> {
  return openPdfDatabase().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const tx = db.transaction(ACT_PACKS_STORE, mode);
        const store = tx.objectStore(ACT_PACKS_STORE);
        const request = run(store);
        let result: T | undefined;
        if (request) {
          request.onsuccess = () => {
            result = request.result as T;
          };
          request.onerror = () => reject(request.error ?? new Error('Act store error'));
        }
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error ?? new Error('Act store transaction failed'));
        tx.onabort = () => reject(tx.error ?? new Error('Act store transaction aborted'));
      })
  );
}

export async function loadActCatalogue(force = false): Promise<ActCatalogue> {
  if (catalogueCache && !force) return catalogueCache;
  const response = await fetch(`${ACTS_BASE}/catalogue.json`);
  if (!response.ok) throw new Error(`Could not load act catalogue (${response.status})`);
  const catalogue = (await response.json()) as ActCatalogue;
  catalogueCache = catalogue;
  return catalogue;
}

export function clearActCatalogueCache(): void {
  catalogueCache = null;
}

export async function loadActPack(id: string): Promise<ActPack | null> {
  const pack = await withStore<ActPack>('readonly', (store) => store.get(id));
  return pack ?? null;
}

export async function listDownloadedActIds(): Promise<string[]> {
  const keys = await withStore<IDBValidKey[]>('readonly', (store) => store.getAllKeys());
  return (keys ?? []).map(String);
}

export async function saveActPack(pack: ActPack): Promise<void> {
  await withStore('readwrite', (store) => {
    store.put(pack, pack.id);
  });
}

export async function deleteActPack(id: string): Promise<void> {
  await withStore('readwrite', (store) => {
    store.delete(id);
  });
}

export async function downloadActPack(entry: ActCatalogueEntry): Promise<ActPack> {
  const response = await fetch(`${ACTS_BASE}/packs/${entry.id}.json`);
  if (!response.ok) {
    throw new Error(`Could not download ${entry.shortTitle} (${response.status})`);
  }
  const pack = (await response.json()) as ActPack;
  if (!pack || pack.id !== entry.id || !Array.isArray(pack.sections)) {
    throw new Error('Downloaded act pack is malformed');
  }
  await saveActPack(pack);
  return pack;
}

export function searchActCatalogue(
  acts: ActCatalogueEntry[],
  query: string
): ActCatalogueEntry[] {
  const q = normalize(query);
  if (!q) return acts;
  const terms = q.split(' ');
  return acts
    .map((act) => {
      const names = [act.shortTitle, act.title, ...act.aliases].map(normalize);
      const haystack = `${names.join(' ')} ${act.year}`;
      let score = 0;
      for (const term of terms) {
        if (!haystack.includes(term)) return { act, score: -1 };
        if (names.some((name) => name === term)) score += 100;
        else if (names.some((name) => name.startsWith(term))) score += 50;
        else score += 10;
      }
      if (String(act.year) === q) score += 25;
      return { act, score };
    })
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score || a.act.title.localeCompare(b.act.title))
    .map((item) => item.act);
}

export function searchActSections(pack: ActPack, query: string, limit = 200): ActSection[] {
  const q = normalize(query);
  if (!q) return pack.sections.slice(0, limit);
  const terms = q.split(' ');
  const scored: Array<{ section: ActSection; score: number }> = [];
  for (const section of pack.sections) {
    const number = normalize(section.number);
    const heading = normalize(section.heading);
    const text = normalize(section.text);
    let score = 0;
    let matchedAll = true;
    for (const term of terms) {
      if (number === term) score += 100;
      else if (number.startsWith(term)) score += 60;
      else if (heading.includes(term)) score += 30;
      else if (text.includes(term)) score += 5;
      else {
        matchedAll = false;
        break;
      }
    }
    if (matchedAll) scored.push({ section, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.section);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export { ACTS_BASE };
