/* مِحْوَر — service worker (offline shell) */
const VERSION = 'mihwar-50';
const APP = './3-mihwar-b49.html';
const ASSETS = ['./', './index.html', APP, './manifest.webmanifest', './4-icon-192.png', './5-icon-512.png'];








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
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== 'mihwar-fonts').map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});








self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
