// רשת קודם, עותק שמור כשאין רשת. כך עדכון שעלה ל-GitHub מופיע מיד.
const CACHE = 'berries-v7';
const SHELL = ['./', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'vendor/sql-wasm.js', 'vendor/sql-wasm-browser.wasm',
  'fonts/fredoka-hebrew-wght-normal.woff2', 'fonts/fredoka-latin-wght-normal.woff2', 'fonts/assistant-hebrew-wght-normal.woff2', 'fonts/assistant-latin-wght-normal.woff2',
  ...['config', 'dates', 'calc', 'schema', 'merge', 'db', 'store', 'fitnotes', 'sheets', 'gemini', 'ui', 'charts', 'rest', 'main',
    'views/shared', 'views/home', 'views/food', 'views/train', 'views/progress', 'views/profile', 'views/connections', 'views/import', 'views/settings'].map((f) => `js/${f}.js`)];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok) e.waitUntil(cache.put(e.request, res.clone()));
      return res;
    } catch (err) {
      const hit = await cache.match(e.request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
