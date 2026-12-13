// 今日事 · 离线缓存 c757b857
const CACHE = 'jinri-c757b857', ICS = 'jinri-ics';
const SHELL = ["","index.html","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png","icon-maskable.png"];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((p) => new Request(p || './', { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.indexOf('jinri-') === 0 && k !== CACHE && k !== ICS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), scope = new URL(self.registration.scope);
  if (u.origin !== scope.origin || u.pathname.indexOf(scope.pathname) !== 0 || e.request.method !== 'GET') return;
  const rel = u.pathname.slice(scope.pathname.length);
  if (rel.indexOf('ics/') === 0) {   // 在手机上生成的日历文件，从本机缓存里交给系统
    e.respondWith(caches.open(ICS).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || new Response('', { status: 404 })));
    return;
  }
  if (rel === '' || rel === 'index.html') {
    e.respondWith(caches.open(CACHE).then((c) => c.match('index.html').then((hit) => {
      const net = fetch(new Request('index.html', { cache: 'no-cache' })).then((r) => { if (r && r.ok) c.put('index.html', r.clone()); return r; }).catch(() => null);
      return hit || net.then((r) => r || new Response('<meta charset=utf-8><p style="font:17px -apple-system;padding:40px">第一次打开需要联网，之后不联网也能用。</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
    })));
    return;
  }
  if (SHELL.indexOf(rel) >= 0) e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
