const CACHE_NAME = 'expense-tracking-v1';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/icons/icon.svg',
  './assets/icons/icon-maskable.svg',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './js/app.js',
  './js/config.js',
  './js/utils/uuid.js',
  './js/utils/format.js',
  './js/utils/crypto.js',
  './js/db/schema.js',
  './js/db/idb.js',
  './js/db/seed.js',
  './js/db/repos.js',
  './js/domain/calculations.js',
  './js/domain/charts.js',
  './js/sync/api.js',
  './js/sync/syncEngine.js',
  './js/ui/store.js',
  './js/ui/icons.js',
  './js/ui/toast.js',
  './js/ui/lockScreen.js',
  './js/ui/modals/transactionModal.js',
  './js/ui/views/dashboard.js',
  './js/ui/views/transactions.js',
  './js/ui/views/debts.js',
  './js/ui/views/reports.js',
  './js/ui/views/wallets.js',
  './js/ui/views/categories.js',
  './js/ui/views/budgets.js',
  './js/ui/views/settings.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(APP_SHELL.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Chỉ cache tài nguyên cùng origin; bỏ qua mọi request tới Google Apps Script
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) {
        // Stale-while-revalidate nhẹ để tự cập nhật bản mới khi có mạng
        fetch(req)
          .then((res) => {
            if (res && res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
          })
          .catch(() => {});
        return cached;
      }

      return fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => {
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', { status: 503 });
        });
    })
  );
});
