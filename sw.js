/* مِحْوَر — service worker (offline shell) */
const VERSION = 'mihwar-156';
const APP = './1-mihwar43.html';
const ASSETS = ['./', './index.html', APP, './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-180.png', './icon-32.png', './logo.svg', './UthmanicHafs.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      .then((c) => Promise.all(ASSETS.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {}))))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== 'mihwar-fonts' && k !== 'mihwar-quran-v2' && k !== 'mihwar-qcf').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((r) => {
        const cp = r.clone();
        caches.open(VERSION).then((c) => c.put(APP, cp)).catch(() => {});
        return r;
      }).catch(() => caches.match(APP).then((m) => m || caches.match('./index.html')))
    );
    return;
  }

  if (url.origin === location.origin) {
    /* تحديثات المشاريع: من الشبكة الأول عشان الإصدار الجديد يظهر من غير BUILD_VER جديد */
    if (/\/proj-updates-[^\/]*\.json$/.test(url.pathname)) {
      e.respondWith(fetch(req).then((r) => {
        if (r && r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)).catch(() => {}); }
        return r;
      }).catch(() => caches.match(req)));
      return;
    }
    /* ملف الـsw واللانشر لازم يجيبوا من الشبكة دايماً */
    if (/\/sw\.js$/.test(url.pathname) || /\/index\.html$/.test(url.pathname)) {
      e.respondWith(fetch(req).catch(() => caches.match(req)));
      return;
    }
    e.respondWith(
      caches.match(req).then((m) => m || fetch(req).then((r) => {
        if (r && r.ok) { const cp = r.clone(); caches.open(VERSION).then((c) => c.put(req, cp)).catch(() => {}); }
        return r;
      }).catch(() => m))
    );
    return;
  }

  if ((url.hostname === 'verses.quran.foundation' || url.hostname === 'static.qurancdn.com') && /\/fonts\/quran\/hafs\/v1\/woff2\/p\d+\.woff2$/.test(url.pathname)) {
    /* خطوط صفحات المصحف: الكاش محدود بـ٤٠ صفحة، الأقدم استخدامًا يتشال */
    e.respondWith(
      caches.open('mihwar-qcf').then((c) => c.match(req).then((m) => {
        if (m) {
          c.delete(req).then(() => c.put(req, m.clone())).catch(() => {});
          return m;
        }
        return fetch(req).then((r) => {
          if (r && r.ok) {
            const cp = r.clone();
            c.put(req, cp).then(() => c.keys()).then((ks) => {
              const extra = ks.length - 40;
              return Promise.all(ks.slice(0, Math.max(0, extra)).map((k) => c.delete(k)));
            }).catch(() => {});
          }
          return r;
        });
      }))
    );
    return;
  }

  if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) {
    e.respondWith(
      caches.match(req).then((m) => {
        const net = fetch(req).then((r) => {
          if (r && r.ok) { const cp = r.clone(); caches.open('mihwar-fonts').then((c) => c.put(req, cp)).catch(() => {}); }
          return r;
        }).catch(() => m);
        return m || net;
      })
    );
  }
});

