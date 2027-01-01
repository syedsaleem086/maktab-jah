/* Madrasa Markazul Quran Was Sunnah - Offline-First Service Worker */
const CACHE_NAME = 'mqws-maktab-v1.0.0';

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/css/app.css',
  '/js/i18n.js',
  '/js/api_offline.js',
  '/js/portal_public.js',
  '/js/portal_admin.js',
  '/js/portal_ustad.js',
  '/js/portal_parent.js',
  '/js/app.js',
  '/fonts/AlQuranNeov5x1.woff2',
  '/fonts/JameelNooriNastaleeq.woff2',
  '/assets/logo.jpg',
  '/assets/logo.png',
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function offlineJsonResponse() {
  return new Response(
    JSON.stringify({
      ok: false,
      offline: true,
      error: 'Offline: network unreachable'
    }),
    {
      status: 503,
      statusText: 'Service Unavailable',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate'
      }
    }
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  /* 1. API routes: Network-First, never crash offline */
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request).catch(() => offlineJsonResponse())
    );
    return;
  }

  if (request.method !== 'GET') {
    return;
  }

  /* 2. Immutable fonts & media assets: Cache-First */
  if (url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        try {
          const networkResp = await fetch(request);
          if (networkResp && networkResp.ok) {
            cache.put(request, networkResp.clone());
          }
          return networkResp;
        } catch (_err) {
          return new Response('', { status: 504, statusText: 'Offline Asset Unavailable' });
        }
      })
    );
    return;
  }

  /* 3. App shell (HTML, CSS, JS, manifest): Stale-While-Revalidate */
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request);
      const networkPromise = fetch(request)
        .then((networkResp) => {
          if (networkResp && networkResp.ok) {
            cache.put(request, networkResp.clone());
          }
          return networkResp;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(networkPromise);
        return cached;
      }

      const fresh = await networkPromise;
      if (fresh) {
        return fresh;
      }

      if (request.mode === 'navigate') {
        const fallback = await cache.match('/index.html');
        if (fallback) {
          return fallback;
        }
      }

      return new Response('Offline: resource not cached yet.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })
  );
});
