const VERSION='mihwar-64';
const APP='./18-mihwar-b63.html';
const ASSETS=['./','./index.html',APP,'./manifest.webmanifest'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>Promise.all(ASSETS.map(u=>c.add(new Request(u,{cache:'reload'})).catch(()=>{})))).then(()=>self.skipWaiting()).catch(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION&&k!=='mihwar-fonts').map(k=>caches.delete(k)))).then(()=>self.clients.claim()).catch(()=>{}))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;let u;try{u=new URL(r.url)}catch(x){return}
if(r.mode==='navigate'){e.respondWith(fetch(r).then(res=>{const cp=res.clone();caches.open(VERSION).then(c=>c.put(APP,cp)).catch(()=>{});return res}).catch(()=>caches.match(APP).then(m=>m||caches.match('./index.html'))));return}
if(u.origin!==location.origin)return;
if(/\/sw\.js$/.test(u.pathname)||/\/index\.html$/.test(u.pathname)){e.respondWith(fetch(r).catch(()=>caches.match(r)));return}
e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{if(res&&res.ok){const cp=res.clone();caches.open(VERSION).then(c=>c.put(r,cp)).catch(()=>{})}return res}).catch(()=>m)))});



















































