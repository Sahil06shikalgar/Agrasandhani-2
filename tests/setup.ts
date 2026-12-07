import '@testing-library/jest-dom';

// Minimal in-memory IndexedDB shim for jsdom tests
const idbStores = new Map<string, Map<string, unknown>>();

function makeFakeIndexedDb() {
  return {
    open(name: string) {
      const dbKey = name;
      if (!idbStores.has(dbKey)) idbStores.set(dbKey, new Map());
      const req: {
        result: unknown;
        error: null;
        onupgradeneeded: null | (() => void);
        onsuccess: null | (() => void);
        onerror: null | (() => void);
      } = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      const storeNames = new Set<string>(['pdf_files']);
      const fakeDb = {
        objectStoreNames: {
          contains: (s: string) => storeNames.has(s),
        },
        createObjectStore: (s: string) => {
          storeNames.add(s);
          return {};
        },
        transaction: () => {
          const storeMap = idbStores.get(dbKey)!;
          const tx: {
            oncomplete: null | (() => void);
            onerror: null | (() => void);
            objectStore: () => {
              put: (val: unknown, key: string) => void;
              get: (key: string) => { result: unknown; onsuccess: null | (() => void); onerror: null | (() => void) };
              delete: (key: string) => void;
            };
          } = {
            oncomplete: null,
            onerror: null,
            objectStore: () => ({
              put(val: unknown, key: string) {
                storeMap.set(key, val);
                queueMicrotask(() => tx.oncomplete?.());
              },
              get(key: string) {
                const gReq: { result: unknown; onsuccess: null | (() => void); onerror: null | (() => void) } = {
                  result: storeMap.get(key),
                  onsuccess: null,
                  onerror: null,
                };
                queueMicrotask(() => gReq.onsuccess?.());
                return gReq;
              },
              delete(key: string) {
                storeMap.delete(key);
                queueMicrotask(() => tx.oncomplete?.());
              },
            }),
          };
          return tx;
        },
      };
      req.result = fakeDb;
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

if (typeof globalThis.indexedDB === 'undefined') {
  Object.defineProperty(globalThis, 'indexedDB', {
    value: makeFakeIndexedDb(),
    writable: true,
  });
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

if (typeof globalThis.IntersectionObserver === 'undefined') {
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
}

if (typeof URL.createObjectURL !== 'function') {
  URL.createObjectURL = () => 'blob:mock';
  URL.revokeObjectURL = () => {};
}
