// يخزن الموقع والمصحف عشان يشتغل بدون نت.
// الملفات الصغيرة (الصفحة والكود): من الشبكة أولاً عشان أي تحديث يوصل فوراً، والمخزن احتياط بدون نت.
// الملفات الكبيرة (نموذج المستمع والمصحف): من المخزن أولاً، وفي مخزن ثابت ما ينمسح مع كل تحديث.
const V = 'dinyah-v49';
const BIG = 'dinyah-big-1';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'manifest.json', 'data/tafsir/index.json', 'icons/icon-192.png', 'icons/splash-mushaf.jpg'];
const isBig = (u) => /\.(onnx|wasm|otf)$|data\/(quran|tajweed)\.json$/.test(new URL(u).pathname);
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V && k !== BIG).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const same = new URL(req.url).origin === location.origin, keep = same || req.url.includes('fonts.g');
  if (!keep) return;
  if (isBig(req.url)) {
    e.respondWith(caches.open(BIG).then((c) => c.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }))));
    return;
  }
  e.respondWith(fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(req, cp)); } return r; })
    .catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))));
});
