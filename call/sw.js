// Voton Call — オフライン起動・キャッシュ用 Service Worker (kohki-test.vercel.app/call)
const CACHE_NAME = 'voton-call-offline-v1';

// オフラインでも画面・QR生成・QRスキャン・デザインを完全に動作させるためのキャッシュ対象
const PRECACHE_URLS = [
  './',
  './index.html',
  './sw.js',
  'https://cdn.tailwindcss.com',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js'
];

// インストール時にコア資産をキャッシュ
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { mode: 'no-cors' })).catch(() => null)
        )
      );
    }).then(() => self.skipWaiting())
  );
});

// 古いキャッシュのクリーンアップ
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

// ネットワーク優先 + オフライン時はキャッシュから即座に復元（クエリパラメータ ?offer=... も無視して本体を返す）
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);

  // ナビゲーションリクエスト（/call や /call?offer=...）はオフライン時もキャッシュ済みHTMLを返す
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./', copy));
          return response;
        })
        .catch(() => caches.match('./', { ignoreSearch: true }) || caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // スクリプト・フォント・CSS等はキャッシュファーストで高速表示＆オフライン対応
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      if (cachedResponse) {
        // バックグラウンドで最新化
        fetch(event.request).then((networkRes) => {
          if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, networkRes));
          }
        }).catch(() => {});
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
