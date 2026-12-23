// ============================================================================
// Service Worker: Work Order Hisab (100% Offline-First)
// એપ ઇન્સ્ટોલ કર્યા પછી ઇન્ટરનેટ વગર સંપૂર્ણ ચાલે તે માટે
// ============================================================================
const CACHE_VERSION = 'work-order-hisab-offline-v2-v1.0.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// 1. INSTALL: Pre-cache all core app files immediately & activate without waiting
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(async (cache) => {
      for (const assetUrl of CORE_ASSETS) {
        try {
          const response = await fetch(new Request(assetUrl, { cache: 'reload' }));
          if (response && response.ok) {
            await cache.put(assetUrl, response);
          }
        } catch (err) {
          // Fallback add if reload fetch fails
          try {
            await cache.add(assetUrl);
          } catch (e) {}
        }
      }
    }).then(() => self.skipWaiting())
  );
});

// 2. ACTIVATE: Clean old caches & take immediate control of all clients/APK WebView
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_VERSION)
          .map((oldName) => caches.delete(oldName))
      );
    }).then(() => self.clients.claim())
  );
});

// 3. FETCH: Cache-First strategy so ZERO internet is needed after installation
self.addEventListener('fetch', (event) => {
  const request = event.request;

  // Only handle GET requests
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Navigation requests (opening the app / APK): Serve cached index.html immediately
  if (request.mode === 'navigate' || (request.headers.get('accept') || '').includes('text/html')) {
    event.respondWith(
      caches.match('./index.html', { ignoreSearch: true }).then((cachedHtml) => {
        // Background refresh only when online; never blocks offline launch
        const networkFetch = fetch(request)
          .then((netResp) => {
            if (netResp && netResp.ok && url.origin === self.location.origin) {
              const copy = netResp.clone();
              caches.open(CACHE_VERSION).then((cache) => {
                cache.put('./index.html', copy);
                cache.put('./', netResp.clone());
              });
            }
            return netResp;
          })
          .catch(() => null);

        return cachedHtml || caches.match('./', { ignoreSearch: true }) || networkFetch;
      })
    );
    return;
  }

  // Same-origin static assets (manifest.json, icon-192.png, icon-512.png, etc.)
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then((cachedResp) => {
        if (cachedResp) {
          return cachedResp;
        }
        return fetch(request)
          .then((netResp) => {
            if (netResp && netResp.ok) {
              const copy = netResp.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
            }
            return netResp;
          })
          .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
    return;
  }

  // Any optional external request: try cache first, then network, fail gracefully offline
  event.respondWith(
    caches.match(request).then((cached) => {
      return cached || fetch(request).catch(() => new Response('', { status: 503, statusText: 'Offline' }));
    })
  );
});

// 4. MESSAGE: Support instant update trigger
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
