import {
  DB_VERSION,
  LAYOUT_PREFIX,
  PDF_STORE,
  PROJECTS_KEY,
  SESSION_KEY,
  USERS_KEY,
  WS_PREFIX,
  openPdfDatabase,
} from './storage';
import { THEME_STORAGE_KEY } from './themes';

const LEGACY_DB_NAME = 'studyspace_db';
const LEGACY_USERS_KEY = 'studyspace_users_v2';
const LEGACY_SESSION_KEY = 'studyspace_session_v2';
const LEGACY_PROJECTS_KEY = 'studyspace_projects_v2';
const LEGACY_WS_PREFIX = 'studyspace_ws_v2_';
const LEGACY_LAYOUT_PREFIX = 'studyspace_layout_v2_';
const LEGACY_THEME_KEY = 'studyspace_theme_v2';

const LEGACY_DEMO_EMAIL = 'demo@studyspace.app';
const DEMO_EMAIL = 'demo@agrasandhani.app';
const LEGACY_SAMPLE_NOTE = 'Welcome to <strong>StudySpace</strong>';
const SAMPLE_NOTE = 'Welcome to <strong>Agrasandhani</strong>';

const EXACT_KEY_MAP: ReadonlyArray<readonly [string, string]> = [
  [LEGACY_USERS_KEY, USERS_KEY],
  [LEGACY_SESSION_KEY, SESSION_KEY],
  [LEGACY_PROJECTS_KEY, PROJECTS_KEY],
  [LEGACY_THEME_KEY, THEME_STORAGE_KEY],
];

const PREFIX_MAP: ReadonlyArray<readonly [string, string]> = [
  [LEGACY_WS_PREFIX, WS_PREFIX],
  [LEGACY_LAYOUT_PREFIX, LAYOUT_PREFIX],
];

function rewriteLegacyValue(raw: string): string {
  return raw
    .split(LEGACY_DEMO_EMAIL)
    .join(DEMO_EMAIL)
    .split(LEGACY_SAMPLE_NOTE)
    .join(SAMPLE_NOTE);
}

function migrateLocalStorage(): void {
  if (typeof localStorage === 'undefined') return;

  try {
    for (const [legacyKey, currentKey] of EXACT_KEY_MAP) {
      const raw = localStorage.getItem(legacyKey);
      if (raw === null) continue;
      if (localStorage.getItem(currentKey) === null) {
        localStorage.setItem(currentKey, rewriteLegacyValue(raw));
      }
      localStorage.removeItem(legacyKey);
    }

    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key) keys.push(key);
    }

    for (const key of keys) {
      for (const [legacyPrefix, currentPrefix] of PREFIX_MAP) {
        if (!key.startsWith(legacyPrefix)) continue;
        const currentKey = `${currentPrefix}${key.slice(legacyPrefix.length)}`;
        const raw = localStorage.getItem(key);
        if (raw !== null && localStorage.getItem(currentKey) === null) {
          localStorage.setItem(currentKey, rewriteLegacyValue(raw));
        }
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Private browsing or quota failures must not block app startup.
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('IndexedDB request failed'));
  });
}

function openLegacyDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LEGACY_DB_NAME, DB_VERSION);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open legacy database'));
  });
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

async function migratePdfDatabase(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;

  if (typeof indexedDB.databases === 'function') {
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === LEGACY_DB_NAME)) return;
  }

  const legacy = await openLegacyDatabase();
  let migrated = false;

  try {
    if (legacy.objectStoreNames.contains(PDF_STORE)) {
      const keys = await requestResult(
        legacy
          .transaction(PDF_STORE, 'readonly')
          .objectStore(PDF_STORE)
          .getAllKeys()
      );

      if (keys.length > 0) {
        const current = await openPdfDatabase();
        try {
          const existingKeys = new Set(
            await requestResult(
              current
                .transaction(PDF_STORE, 'readonly')
                .objectStore(PDF_STORE)
                .getAllKeys()
            )
          );

          for (const key of keys) {
            if (existingKeys.has(key)) continue;
            const value = await requestResult(
              legacy
                .transaction(PDF_STORE, 'readonly')
                .objectStore(PDF_STORE)
                .get(key)
            );
            if (value === undefined) continue;
            await new Promise<void>((resolve, reject) => {
              const transaction = current.transaction(PDF_STORE, 'readwrite');
              transaction.objectStore(PDF_STORE).put(value, key);
              transaction.oncomplete = () => resolve();
              transaction.onerror = () =>
                reject(transaction.error ?? new Error('Failed to copy PDF'));
            });
          }
        } finally {
          current.close();
        }
      }
    }

    migrated = true;
  } finally {
    legacy.close();
  }

  if (migrated) await deleteDatabase(LEGACY_DB_NAME);
}

/**
 * One-time rename of persisted app data from the StudySpace identifiers to the
 * Agrasandhani identifiers. Runs before React mounts so the first read already
 * sees the new keys. Legacy data is only deleted after it has been copied.
 */
export async function migrateLegacyBranding(): Promise<void> {
  migrateLocalStorage();
  try {
    await migratePdfDatabase();
  } catch {
    // Keep the legacy database in place so a later launch can retry.
  }
}
