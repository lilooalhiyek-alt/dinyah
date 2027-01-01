// يخزّن «الريّان» عشان يفتح بدون نت. من الشبكة أولاً، والمخزن احتياط.
const V = 'rayyan-v1';
const SHELL = ['./', 'index.html', 'data.js', 'manifest.json', 'icons/icon-192.png', 'icons/icon.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('rayyan-') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (!(u.origin === location.origin && u.pathname.includes('/rayyan/')) && !req.url.includes('fonts.g')) return;
  e.respondWith(fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(req, cp)); } return r; })
    .catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))));
});
