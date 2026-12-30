// Works offline. A published copy is served as one saved set, so files from two versions can never mix; a new version is fetched in the background and used from the next visit.
// tools/bundle.mjs puts a fingerprint of the files in place of "dev". While developing, the newest file always wins.
const CACHE = 'thali-week-9a621dcc6b01', DEV = CACHE.endsWith('-dev');
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/rules.js', 'js/planner.js', 'js/store.js', 'js/weeks.js', 'data/dishes.json', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
const saved = q => caches.open(CACHE).then(c => c.match(q, { ignoreSearch: true }));
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('thali-week-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const net = () => fetch(e.request, { cache: 'no-cache' });
  e.respondWith(DEV ? net().catch(() => saved(e.request).then(r => r ?? Response.error())) : saved(e.request).then(r => r ?? net()));
});
