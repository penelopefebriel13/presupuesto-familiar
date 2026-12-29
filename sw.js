/* Presupuesto Familiar — service worker: caché para funcionar sin internet */
const CACHE = 'pf-v39';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/finance.js',
  './js/parsers.js',
  './js/app-core.js',
  './js/app-expense.js',
  './js/app-accounts.js',
  './js/app-loans.js',
  './js/app-import.js',
  './js/app-report.js',
  './js/app-more.js',
  './js/app-sync.js',
  './js/app-settings.js',
  './icons/icon-180.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (e) {
  // cache: 'reload' para no quedarse con la copia vieja que guarda el navegador (GitHub Pages cachea 10 min)
  e.waitUntil(caches.open(CACHE)
    .then(function (c) { return c.addAll(ASSETS.map(function (u) { return new Request(u, { cache: 'reload' }); })); })
    .then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  // la página (index.html) siempre se busca primero en la red: así la app instalada ve la versión nueva al abrir
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (res) {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put('./index.html', copy); });
        }
        return res;
      }).catch(function () {
        return caches.match('./index.html');
      })
    );
    return;
  }

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        return new Response('Sin conexión', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      });
    })
  );
});
