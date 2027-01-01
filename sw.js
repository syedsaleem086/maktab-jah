/* Madrasa Markazul Quran Was Sunnah - Offline-First Service Worker (v2.0.0) */
const CACHE_NAME = 'mqws-maktab-v2.0.0';
const MAX_CACHE_ENTRIES = 80;

/* Required core shell: install MUST succeed for all of these so a broken/offline
   install never replaces a working cached Service Worker. */
const CORE_SHELL_URLS = [
  '/',
  '/index.html',
  '/css/app.css',
  '/js/i18n.js',
  '/js/api_offline.js',
  '/js/portal_public.js',
  '/js/app.js'
];

/* Auxiliary shell & static assets (note: JameelNooriNastaleeq.woff2 is NOT precached;
   it caches lazily via Cache-First /fonts/ handler only when Urdu is toggled). */
const EXTRA_PRECACHE_URLS = [
  '/fonts/AlQuranNeov5x1.woff2',
  '/assets/logo-96.png',
  '/assets/icon-192.png',
  '/manifest.json',
  '/404.html',
  '/privacy.html'
];

const PROTECTED_PATHS = new Set(CORE_SHELL_URLS.concat(EXTRA_PRECACHE_URLS));

function hasHtmlMime(ct) {
  return ct.includes('text/html') || ct.includes('application/xhtml');
}

function isCacheableResponse(req, resp) {
  if (!resp || resp.status !== 200 || resp.redirected || resp.type !== 'basic') {
    return false;
  }
  let pathname = '';
  try {
    pathname = new URL(req.url).pathname.toLowerCase();
  } catch (_err) {
    return false;
  }
  if (pathname.startsWith('/api/')) {
    return false;
  }

  const ct = (resp.headers.get('content-type') || '').toLowerCase();

  if (pathname.endsWith('.js') || pathname.endsWith('.mjs')) {
    return !hasHtmlMime(ct) && (ct.includes('javascript') || ct.includes('ecmascript'));
  }
  if (pathname.endsWith('.css')) {
    return !hasHtmlMime(ct) && ct.includes('text/css');
  }
  if (pathname.endsWith('.json') || pathname.endsWith('.webmanifest')) {
    return !hasHtmlMime(ct) && (ct.includes('json') || ct.includes('manifest'));
  }
  if (pathname.endsWith('.woff2') || pathname.endsWith('.woff') || pathname.endsWith('.ttf')) {
    return !hasHtmlMime(ct) && (ct.includes('font') || ct.includes('octet-stream') || ct === '');
  }
  if (/\.(png|jpe?g|webp|gif|svg|ico)$/.test(pathname)) {
    return !hasHtmlMime(ct) && ct.startsWith('image/');
  }
  if (pathname === '/' || pathname.endsWith('.html')) {
    return hasHtmlMime(ct);
  }
  return !hasHtmlMime(ct);
}

async function fetchAndCacheStrict(cache, url) {
  const req = new Request(url, { cache: 'reload' });
  const resp = await fetch(req);
  if (!isCacheableResponse(req, resp)) {
    throw new Error('Core precache rejected: ' + url);
  }
  await cache.put(req, resp.clone());
}

async function fetchAndCacheOptional(cache, url) {
  try {
    const req = new Request(url, { cache: 'reload' });
    const resp = await fetch(req);
    if (isCacheableResponse(req, resp)) {
      await cache.put(req, resp.clone());
    }
  } catch (_err) {
    /* optional asset may be cached lazily later */
  }
}

async function trimCache(cache, maxEntries) {
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;

  let toDelete = keys.length - maxEntries;
  for (let i = 0; i < keys.length && toDelete > 0; i += 1) {
    const req = keys[i];
    let pathname = '';
    try {
      pathname = new URL(req.url).pathname;
    } catch (_err) {
      pathname = '';
    }
    if (PROTECTED_PATHS.has(pathname)) {
      continue;
    }
    await cache.delete(req);
    toDelete -= 1;
  }
}

function offlineJsonResponse(reason) {
  return new Response(
    JSON.stringify({
      ok: false,
      offline: true,
      error: reason || 'Offline: network unreachable'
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

async function handleApiFetch(request) {
  try {
    const resp = await fetch(request);
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    if (hasHtmlMime(ct)) {
      return offlineJsonResponse('Captive portal detected on API route');
    }
    return resp;
  } catch (_err) {
    return offlineJsonResponse('Offline: network unreachable');
  }
}

async function handleMediaCacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  try {
    const networkResp = await fetch(request);
    if (isCacheableResponse(request, networkResp)) {
      await cache.put(request, networkResp.clone());
      await trimCache(cache, MAX_CACHE_ENTRIES);
    }
    return networkResp;
  } catch (_err) {
    return new Response('', { status: 504, statusText: 'Offline Asset Unavailable' });
  }
}

async function handleShellSWR(request, event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then(async (networkResp) => {
      if (isCacheableResponse(request, networkResp)) {
        await cache.put(request, networkResp.clone());
        await trimCache(cache, MAX_CACHE_ENTRIES);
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
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(CORE_SHELL_URLS.map((url) => fetchAndCacheStrict(cache, url)));
      await Promise.allSettled(EXTRA_PRECACHE_URLS.map((url) => fetchAndCacheOptional(cache, url)));
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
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

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch (_err) {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(handleApiFetch(request));
    return;
  }

  if (request.method !== 'GET') {
    return;
  }

  if (url.pathname.startsWith('/fonts/') || url.pathname.startsWith('/assets/')) {
    event.respondWith(handleMediaCacheFirst(request));
    return;
  }

  event.respondWith(handleShellSWR(request, event));
});
