// Service worker: cache giao diện để mở app nhanh và dùng được khi offline
const VERSION = 'stc-v2';
const SHELL = [
  './', './index.html', './css/app.css', './manifest.webmanifest', './vendor/chart.umd.min.js',
  './js/app.js', './js/util.js', './js/store.js', './js/calc.js', './js/ui.js', './js/defaults.js',
  './js/views/home.js', './js/views/tx.js', './js/views/accounts.js', './js/views/report.js', './js/views/more.js', './js/views/monthly.js',
  './icons/icon-192.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Mạng trước, lỗi mạng thì dùng cache (luôn lấy bản mới nhất khi có mạng)
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(VERSION).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./index.html')))
  );
});
