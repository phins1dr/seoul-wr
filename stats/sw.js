/* 오프라인용: 앱 파일은 네트워크 먼저(고친 게 바로 반영), 안 되면 저장본. 글꼴은 저장본 먼저. */
const CACHE = 'wr10-v40';
const ASSETS = ['./', './index.html', './app.html', './video.html', './style.css?v=29', './app.js?v=33', './rec.css?v=2027cebb', './rec.js?v=612652f3', './manifest.webmanifest', './icon.svg', './img/icon-192.png', './img/input.webp', './img/report.webp', './img/phone.webp'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wr10-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {   // 새 파일이 있는지 늘 물어봄 (안 그러면 10분 동안 옛것)
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
    return;
  }
  if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res;
    }).catch(() => hit)));
  }
});
