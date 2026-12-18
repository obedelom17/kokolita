const CACHE = 'kokolita-v18';
const SHELL = ['/', '/style.css', '/polish.css', '/i18n.js', '/app.js', '/extra.js', '/manifest.webmanifest', '/icon-192.png', '/img/logo.png', '/img/splash.jpg', '/img/favicon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // Réseau d'abord: la dernière version s'affiche toujours. Le cache ne sert que hors connexion.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) caches.open(CACHE).then((c) => c.put(e.request, r.clone())); return r; })
    .catch(() => caches.match(e.request)));
});
