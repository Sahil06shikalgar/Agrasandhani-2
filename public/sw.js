const CACHE_NAME = 'agrasandhani-shell-v6';
const OFFLINE_URL = '/index.html';
const PRECACHE_ASSETS = ['/manifest.webmanifest', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

function isHtml(response) {
  return (response.headers.get('content-type') || '').includes('text/html');
}

function isAssetRequest(request) {
  if (new URL(request.url).pathname.startsWith('/assets/')) return true;
  return ['script', 'style', 'worker', 'font', 'image'].includes(
    request.destination
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          const cache = await caches.open(CACHE_NAME);
          void cache.put(OFFLINE_URL, response.clone()).catch(() => undefined);
          return response;
        } catch {
          return (await caches.match(OFFLINE_URL)) || Response.error();
        }
      })()
    );
    return;
  }

  if (isAssetRequest(request)) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached && !isHtml(cached)) return cached;

        const response = await fetch(request);
        // A missing hashed asset is rewritten to index.html by the SPA
        // fallback. Never hand HTML to a module/worker loader.
        if (isHtml(response)) {
          return new Response('', { status: 404, statusText: 'Asset not found' });
        }
        return response;
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      try {
        return await fetch(request);
      } catch {
        return (await caches.match(request)) || Response.error();
      }
    })()
  );
});
