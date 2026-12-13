// 把 src/ 合成一个单文件 index.html，并生成离线缓存（sw.js）、主屏幕图标清单和模拟器测试页，输出到 site/
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const r = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const out = process.env.OUT ? path.resolve(process.env.OUT) : path.join(__dirname, 'site');   // 放进仓库时：OUT=../jinri node build.js
fs.mkdirSync(path.join(out, 't'), { recursive: true });
const body = r('style.css') + r('youxu-core.js') + r('app.js');
const VER = crypto.createHash('sha256').update(body).digest('hex').slice(0, 8);

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="今日事">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="theme-color" content="#F2F4F2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0D1110" media="(prefers-color-scheme: dark)">
<meta name="format-detection" content="telephone=no">
<meta name="description" content="今日事：记下要做的事，每天的待办做完划掉，按天、周、月查看。记录只保存在你的手机上。">
<link rel="apple-touch-icon" href="icon-180.png">
<link rel="icon" type="image/png" href="icon-192.png">
<link rel="manifest" href="manifest.webmanifest">
<title>今日事</title>
<style>
${r('style.css')}
</style>
</head>
<body>
<div id="app">
<div id="hint"></div>
<header id="head"></header>
<main id="view"></main>
<nav id="tabs" aria-label="页面"><div class="bar">
<button data-a="tab" data-v="day" aria-current="page"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M8.8 14.6l2.2 2.2 4.4-4.6"/></svg><span>今天</span></button>
<button data-a="tab" data-v="week"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4M9.2 9.5v11M14.8 9.5v11"/></svg><span>周</span></button>
<button class="plus" data-a="plus" aria-label="记一件事"><i><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></i></button>
<button data-a="tab" data-v="month"><svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3.5"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/><path d="M7.5 13h1M11.5 13h1M15.5 13h1M7.5 16.8h1M11.5 16.8h1M15.5 16.8h1" stroke-width="2.2"/></svg><span>月</span></button>
<button data-a="tab" data-v="me"><svg viewBox="0 0 24 24"><circle cx="12" cy="8.6" r="3.9"/><path d="M4.6 20.2c1.2-3.6 4-5.4 7.4-5.4s6.2 1.8 7.4 5.4"/></svg><span>我的</span></button>
</div></nav>
</div>
<div id="scrim" hidden></div>
<div id="sheet" hidden role="dialog" aria-modal="true" aria-label="详情"></div>
<div id="toast" role="status" aria-live="polite"></div>
<script>window.__JINRI_VER = '${VER}';</script>
<script>
${r('youxu-core.js')}
</script>
<script>
${r('app.js')}
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(out, 'index.html'), html);

// 离线缓存：第一次打开后整个 App 存在手机上；联网时在后台换成新版本，没网照常用
const SHELL = ['', 'index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];
fs.writeFileSync(path.join(out, 'sw.js'), `// 今日事 · 离线缓存 ${VER}
const CACHE = 'jinri-${VER}', ICS = 'jinri-ics';
const SHELL = ${JSON.stringify(SHELL)};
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
`);

fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify({
  name: '今日事', short_name: '今日事', description: '记下要做的事，每天的待办做完划掉，按天、周、月查看。', lang: 'zh-CN',
  display: 'standalone', background_color: '#F2F4F2', theme_color: '#F2F4F2',
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
}, null, 1));

// 模拟器测试页：自动用不同方式把一个示例 .ics 交给 Safari，看会不会弹出“添加到日历”
fs.writeFileSync(path.join(out, 't', 'ics.html'), `<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ics test</title><body style="font:20px -apple-system;padding:30px"><p id="s">准备中…</p><script>
const m = new URLSearchParams(location.search).get('m') || 'data', s = document.getElementById('s');
const d = new Date(Date.now() + 864e5), p = (n) => String(n).padStart(2, '0'), day = d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//jinri//test//ZH','BEGIN:VEVENT','UID:t-' + Date.now() + '@jinri','DTSTAMP:20261213T000000Z','SUMMARY:测试 看牙医','DTSTART:' + day + 'T150000','DTEND:' + day + 'T160000','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:看牙医','TRIGGER:-PT10M','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\\r\\n') + '\\r\\n';
async function go() {
  s.textContent = '方式：' + m;
  if (m === 'data') { location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics); return; }
  if (m === 'blob') { location.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); return; }
  if (m === 'static') { location.href = 'sample.ics'; return; }
  if (m === 'sw') {
    const reg = await navigator.serviceWorker.register('../sw.js');
    if (!navigator.serviceWorker.controller) { await new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true })); }
    const c = await caches.open('jinri-ics'); const url = '../ics/test.ics';
    await c.put(new Request(url), new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8' } }));
    location.href = url;
  }
}
setTimeout(() => go().catch((e) => { s.textContent = '出错：' + e; }), 1200);
</script>`);
const d = new Date(Date.now() + 864e5), p2 = (n) => String(n).padStart(2, '0'), day = d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate());
fs.writeFileSync(path.join(out, 't', 'sample.ics'), ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//jinri//test//ZH', 'BEGIN:VEVENT', 'UID:static@jinri', 'DTSTAMP:20261213T000000Z', 'SUMMARY:测试 看牙医', 'DTSTART:' + day + 'T150000', 'DTEND:' + day + 'T160000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n');
console.log('built', (html.length / 1024).toFixed(1) + ' KB', 'ver', VER);
