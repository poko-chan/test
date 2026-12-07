// Voton Call — オフライン起動・手動プリキャッシュ対応 Service Worker (kohki-test.vercel.app/call/)
const CACHE_NAME = 'voton-call-offline-v2';

const CORE_ASSETS = [
  '/call',
  '/call/',
  '/call/index.html',
  './',
  './index.html',
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/lz-string/1.5.0/lz-string.min.js'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'CACHE_ALL_ASSETS') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.allSettled(
          CORE_ASSETS.map((url) =>
            cache.add(new Request(url, { mode: url.startsWith('http') ? 'no-cors' : 'same-origin' })).catch(() => null)
          )
        )
      )
    );
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const reqUrl = new URL(event.request.url);

  if (
    event.request.mode === 'navigate' ||
    reqUrl.pathname === '/call' ||
    reqUrl.pathname === '/call/' ||
    reqUrl.pathname.endsWith('/index.html')
  ) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request.url, copy.clone());
              cache.put('/call', copy.clone());
              cache.put('/call/', copy.clone());
              cache.put('/call/index.html', copy);
            });
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const cachedDoc =
            (await cache.match(event.request.url, { ignoreSearch: true })) ||
            (await cache.match('/call/', { ignoreSearch: true })) ||
            (await cache.match('/call', { ignoreSearch: true })) ||
            (await cache.match('/call/index.html', { ignoreSearch: true })) ||
            (await cache.match('./', { ignoreSearch: true })) ||
            (await cache.match('./index.html', { ignoreSearch: true }));
          if (cachedDoc) return cachedDoc;

          const keys = await cache.keys();
          for (const key of keys) {
            const res = await cache.match(key);
            if (res && (res.headers.get('content-type') || '').includes('text/html')) {
              return res;
            }
          }
          return new Response('Offline cache not found', { status: 503 });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }
      return fetch(event.request).then((networkRes) => {
        if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkRes;
      });
    })
  );
});
