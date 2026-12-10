#!/usr/bin/env node
/*
  بوابة المزامنة لمِحْوَر — اختبار انحدار على الحالة اللي كسرت 158→159.

  الفكرة: بنفتح بناء التطبيق في كروم حقيقي، وبنحط على الجهاز بيانات جهاز نضيفة
  (localStorage) وبنركّب سحابة موكيه (fetch متعوّض) فيها الحالة اللي ضيّعت شغل علاء:
  السحابة فيها علامة حذف قديمة لمهمة عدّلها بعديها + السحابة اتغيّرت من آخر سحب.

  مفيش أي اتصال بـ GitHub ومفيش أي لمس لبيانات علاء: البروفايل بيتعمل جديد كل مرة
  والمفتاح اللي بيتحط مفتاح وهمي.

  بيشتغل من غير أي مكتبة خارجية: node >= 22 (fetch + WebSocket) + كروم محلي.

  الاستخدام: node tests/verify-sync.mjs [--app DIR]
*/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const argv = process.argv.slice(2);
const argOf = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const APP = path.resolve(argOf('--app', path.join(HERE, '..')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------------------
   الفيكستشر: حالة 158→159 بالحرف.
   السحابة فيها مهمة واحدة + علامة حذف قديمة (٢٠٢٦-١٢-٠٩ ٢٢:٠٠) لمهمة تانية
   (tsk_a71c) عدّلها علاء بعد العلامة (٢٠٢٦-١٢-١٠ ٠٥:٠٠)، والسحابة اتغيّرت من
   آخر سحب على الجهاز (sha-new ≠ pulledSha)، والجهاز فيه تعارض مخزّن من قبل.
   في ١٥٨ ده كان بيمسح tsk_a71c ويسيب البانر. في ١٥٩+ المهمة بتفضل.
   --------------------------------------------------------------------------- */
const CLOUD_FIXTURE = {
  "tasks": [
    { "id": "tsk_k2m9", "title": "مذاكرة رياضة", "area": "المدرسة", "done": false, "createdAt": "2026-12-08T18:10:00.000Z", "updatedAt": "2026-12-09T22:00:00.000Z" }
  ],
  "deleted": { "tsk_a71c": "2026-12-09T20:00:00.000Z" },
  "areas": ["الشغل", "المدرسة", "البيت", "الموتوسيكل", "شخصي", "أخرى"],
  "wallets": ["كاش", "انستاباي", "فودافون كاش"],
  "notes": [
    { "id": "not_5f2b", "text": "ملاحظة من اللابتوب", "createdAt": "2026-12-09T10:00:00.000Z", "updatedAt": "2026-12-09T10:00:00.000Z" }
  ],
  "settings": { "onboarded": true, "stamps": { "settings": "2026-12-09T22:00:00.000Z" }, "commitments": [] },
  "meta": { "appVer": "mihwar-158" }
};
const LOCAL_FIXTURE = {
  "tasks": [
    { "id": "tsk_a71c", "title": "مراجعة الفيزيا", "area": "المدرسة", "done": false, "createdAt": "2026-12-08T18:00:00.000Z", "updatedAt": "2026-12-10T05:00:00.000Z" },
    { "id": "tsk_k2m9", "title": "مذاكرة رياضة — اتظبطت", "area": "المدرسة", "done": false, "createdAt": "2026-12-08T18:10:00.000Z", "updatedAt": "2026-12-10T04:00:00.000Z" }
  ],
  "areas": ["الشغل", "المدرسة", "البيت", "الموتوسيكل", "شخصي", "أخرى"],
  "wallets": ["كاش", "انستاباي", "فودافون كاش"],
  "settings": { "onboarded": true, "stamps": {}, "commitments": [] },
  "sync": { "enabled": true, "pulledSha": "sha-old" }
};
const PENDING_FIXTURE = {
  "sha": "sha-old",
  "at": 1765341000000,
  "conflicts": [
    { "at": "2026-12-10T05:00:00.000Z", "key": "tasks", "id": "tsk_k2m9", "pick": "local" }
  ],
  "cloud": 5,
  "local": 6
};
const cloud = CLOUD_FIXTURE, local = LOCAL_FIXTURE, pending = PENDING_FIXTURE;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.css': 'text/css; charset=utf-8' };

function serve(dir) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      const f = path.join(dir, u === '/' ? 'index.html' : u);
      if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.p = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => { this.p.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async ev(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails));
    return r.result.value;
  }
}

function seedSource(base64Cloud, sha) {
  return `
(() => {
  try {
    localStorage.clear();
    localStorage.setItem('mihwar.gh', 'ghp_fixture_token_not_real');
    localStorage.setItem('mihwar.v1', JSON.stringify(${JSON.stringify(local)}));
    localStorage.setItem('mihwar.pending', JSON.stringify(${JSON.stringify(pending)}));
  } catch (e) {}
  window.__cloudB64 = ${JSON.stringify(base64Cloud)};
  window.__cloudSha = ${JSON.stringify(sha)};
  window.__net = { gets: 0, puts: 0, putBody: '', other: 0 };
  const realFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (url, opts) {
    const u = String((url && url.url) || url);
    const method = String((opts && opts.method) || 'GET').toUpperCase();
    if (u.indexOf('api.github.com') >= 0) {
      if (method === 'GET') {
        window.__net.gets++;
        return Promise.resolve(new Response(JSON.stringify({ content: window.__cloudB64, sha: window.__cloudSha, encoding: 'base64' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (method === 'PUT') {
        window.__net.puts++;
        window.__net.putBody = String((opts && opts.body) || '');
        return Promise.resolve(new Response(JSON.stringify({ content: { sha: 'sha-after-push' }, commit: { sha: 'commit-after-push' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
    }
    if (realFetch && (u.indexOf(location.origin) === 0 || u.charAt(0) === '/' || u.charAt(0) === '.')) return realFetch(url, opts);
    window.__net.other++;
    return Promise.reject(new Error('offline-fixture'));
  };
})();`;
}

async function launch(profile, port) {
  const chrome = process.env.CHROME || 'google-chrome';
  const args = ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-dev-shm-usage',
    '--hide-scrollbars', '--disable-background-networking', '--disable-extensions'].concat(process.env.CI ? ['--no-sandbox', '--disable-setuid-sandbox'] : []).concat(['about:blank']);
  const proc = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  proc.stderr.on('data', (d) => { err += d.toString(); });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return { proc, wsUrl: page.webSocketDebuggerUrl };
    } catch (e) {}
    await sleep(250);
  }
  proc.kill('SIGKILL');
  throw new Error('chrome did not start (' + chrome + '): ' + err.slice(-400));
}

async function main() {
  if (!fs.existsSync(path.join(APP, 'index.html'))) throw new Error('no index.html in ' + APP);
  const srv = await serve(APP);
  const port = srv.address().port;
  const dbgPort = 9300 + Math.floor(Math.random() * 400);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mihwar-verify-'));
  const { proc, wsUrl } = await launch(profile, dbgPort);
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const c = new CDP(ws);
  await c.send('Page.enable'); await c.send('Runtime.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: seedSource(Buffer.from(JSON.stringify(cloud)).toString('base64'), 'sha-new') });
  await c.send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/index.html' });
  await sleep(7000);

  const snap = `(() => {
    let st = {}; try { st = JSON.parse(localStorage.getItem('mihwar.v1') || '{}'); } catch (e) {}
    const bar = document.querySelector('.syncbar');
    return {
      tasks: (st.tasks || []).map((t) => t.id),
      titles: (st.tasks || []).map((t) => t.title),
      pendingRaw: localStorage.getItem('mihwar.pending'),
      holdpush: localStorage.getItem('mihwar.holdpush'),
      nets: window.__net,
      syncState: (typeof SYNC !== 'undefined' ? SYNC.state : null),
      syncMsg: (typeof SYNC !== 'undefined' ? SYNC.msg : null),
      banner: bar ? bar.innerText : '',
      buildVer: (typeof BUILD_VER !== 'undefined' ? BUILD_VER : null)
    };
  })()`;

  const boot = await c.ev(snap);
  const manualOk = await c.ev("(async () => { try { return await syncNow('manual'); } catch (e) { return 'ERR:' + e.message; } })()");
  await sleep(1500);
  const after = await c.ev(snap);

  let pushedTasks = null;
  try {
    const body = JSON.parse(after.nets.putBody || '{}');
    if (body.content) {
      const obj = JSON.parse(Buffer.from(String(body.content).replace(/\n/g, ''), 'base64').toString('utf8'));
      pushedTasks = (obj.tasks || []).map((t) => t.id);
    }
  } catch (e) {}

  const checks = [
    { name: 'المهام بتفضل موجودة أو بترجع بعد التعارض', ok: boot.tasks.includes('tsk_a71c') && after.tasks.includes('tsk_a71c') },
    { name: 'قائمة المعلّق بتفضى', ok: boot.pendingRaw === null && after.pendingRaw === null },
    { name: 'مفيش رفع تلقائي بمجرد ترقية النسخة', ok: boot.nets.puts === 0 },
    { name: 'المزامنة اليدوية لسه شغالة وبتـرفع المهام', ok: manualOk === true && after.nets.puts === 1 && after.syncState === 'ok' && Array.isArray(pushedTasks) && pushedTasks.includes('tsk_a71c') }
  ];

  const out = { app: APP, buildVer: boot.buildVer, pass: checks.every((x) => x.ok), checks, boot, after, manualOk, pushedTasks };
  console.log(JSON.stringify(out, null, 2));
  console.log('\n—— بوابة المزامنة — ' + (out.buildVer || '?') + ' ——');
  for (const c of checks) console.log((c.ok ? '✅ ' : '❌ ') + c.name);
  console.log(out.pass ? 'النتيجة: عدّى' : 'النتيجة: فشل — الإصدار ماينزلش');

  const code = out.pass ? 0 : 1;
  try { ws.close(); } catch (e) {}
  try { proc.kill('SIGKILL'); } catch (e) {}
  try { srv.close(); } catch (e) {}
  await sleep(400);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
  process.exit(code);
}

main().catch((e) => { console.error('verify-sync failed to run:', (e && e.stack) || e); process.exit(2); });
#!/usr/bin/env node
/*
  بوابة المزامنة لمِحْوَر — اختبار انحدار على الحالة اللي كسرت 158→159.

  الفكرة: بنفتح بناء التطبيق في كروم حقيقي، وبنحط على الجهاز بيانات جهاز نضيفة
  (localStorage) وبنركّب سحابة موكيه (fetch متعوّض) فيها الحالة اللي ضيّعت شغل علاء:
  السحابة فيها علامة حذف قديمة لمهمة عدّلها بعديها + السحابة اتغيّرت من آخر سحب.

  مفيش أي اتصال بـ GitHub ومفيش أي لمس لبيانات علاء: البروفايل بيتعمل جديد كل مرة
  والمفتاح اللي بيتحط مفتاح وهمي.

  بيشتغل من غير أي مكتبة خارجية: node >= 22 (fetch + WebSocket) + كروم محلي.

  الاستخدام: node tests/verify-sync.mjs [--app DIR]
*/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const argv = process.argv.slice(2);
const argOf = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const APP = path.resolve(argOf('--app', path.join(HERE, '..')));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------------------
   الفيكستشر: حالة 158→159 بالحرف.
   السحابة فيها مهمة واحدة + علامة حذف قديمة (٢٠٢٦-١٢-٠٩ ٢٢:٠٠) لمهمة تانية
   (tsk_a71c) عدّلها علاء بعد العلامة (٢٠٢٦-١٢-١٠ ٠٥:٠٠)، والسحابة اتغيّرت من
   آخر سحب على الجهاز (sha-new ≠ pulledSha)، والجهاز فيه تعارض مخزّن من قبل.
   في ١٥٨ ده كان بيمسح tsk_a71c ويسيب البانر. في ١٥٩+ المهمة بتفضل.
   --------------------------------------------------------------------------- */
const CLOUD_FIXTURE = {
  "tasks": [
    { "id": "tsk_k2m9", "title": "مذاكرة رياضة", "area": "المدرسة", "done": false, "createdAt": "2026-12-08T18:10:00.000Z", "updatedAt": "2026-12-09T22:00:00.000Z" }
  ],
  "deleted": { "tsk_a71c": "2026-12-09T20:00:00.000Z" },
  "areas": ["الشغل", "المدرسة", "البيت", "الموتوسيكل", "شخصي", "أخرى"],
  "wallets": ["كاش", "انستاباي", "فودافون كاش"],
  "notes": [
    { "id": "not_5f2b", "text": "ملاحظة من اللابتوب", "createdAt": "2026-12-09T10:00:00.000Z", "updatedAt": "2026-12-09T10:00:00.000Z" }
  ],
  "settings": { "onboarded": true, "stamps": { "settings": "2026-12-09T22:00:00.000Z" }, "commitments": [] },
  "meta": { "appVer": "mihwar-158" }
};
const LOCAL_FIXTURE = {
  "tasks": [
    { "id": "tsk_a71c", "title": "مراجعة الفيزيا", "area": "المدرسة", "done": false, "createdAt": "2026-12-08T18:00:00.000Z", "updatedAt": "2026-12-10T05:00:00.000Z" },
    { "id": "tsk_k2m9", "title": "مذاكرة رياضة — اتظبطت", "area": "المدرسة", "done": false, "createdAt": "2026-12-08T18:10:00.000Z", "updatedAt": "2026-12-10T04:00:00.000Z" }
  ],
  "areas": ["الشغل", "المدرسة", "البيت", "الموتوسيكل", "شخصي", "أخرى"],
  "wallets": ["كاش", "انستاباي", "فودافون كاش"],
  "settings": { "onboarded": true, "stamps": {}, "commitments": [] },
  "sync": { "enabled": true, "pulledSha": "sha-old" }
};
const PENDING_FIXTURE = {
  "sha": "sha-old",
  "at": 1765341000000,
  "conflicts": [
    { "at": "2026-12-10T05:00:00.000Z", "key": "tasks", "id": "tsk_k2m9", "pick": "local" }
  ],
  "cloud": 5,
  "local": 6
};
const cloud = CLOUD_FIXTURE, local = LOCAL_FIXTURE, pending = PENDING_FIXTURE;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.css': 'text/css; charset=utf-8' };

function serve(dir) {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = decodeURIComponent((req.url || '/').split('?')[0]);
      const f = path.join(dir, u === '/' ? 'index.html' : u);
      if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(f).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

class CDP {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.p = new Map();
    ws.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => { this.p.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async ev(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails));
    return r.result.value;
  }
}

function seedSource(base64Cloud, sha) {
  return `
(() => {
  try {
    localStorage.clear();
    localStorage.setItem('mihwar.gh', 'ghp_fixture_token_not_real');
    localStorage.setItem('mihwar.v1', JSON.stringify(${JSON.stringify(local)}));
    localStorage.setItem('mihwar.pending', JSON.stringify(${JSON.stringify(pending)}));
  } catch (e) {}
  window.__cloudB64 = ${JSON.stringify(base64Cloud)};
  window.__cloudSha = ${JSON.stringify(sha)};
  window.__net = { gets: 0, puts: 0, putBody: '', other: 0 };
  const realFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (url, opts) {
    const u = String((url && url.url) || url);
    const method = String((opts && opts.method) || 'GET').toUpperCase();
    if (u.indexOf('api.github.com') >= 0) {
      if (method === 'GET') {
        window.__net.gets++;
        return Promise.resolve(new Response(JSON.stringify({ content: window.__cloudB64, sha: window.__cloudSha, encoding: 'base64' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (method === 'PUT') {
        window.__net.puts++;
        window.__net.putBody = String((opts && opts.body) || '');
        return Promise.resolve(new Response(JSON.stringify({ content: { sha: 'sha-after-push' }, commit: { sha: 'commit-after-push' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
    }
    if (realFetch && (u.indexOf(location.origin) === 0 || u.charAt(0) === '/' || u.charAt(0) === '.')) return realFetch(url, opts);
    window.__net.other++;
    return Promise.reject(new Error('offline-fixture'));
  };
})();`;
}

async function launch(profile, port) {
  const chrome = process.env.CHROME || 'google-chrome';
  const args = ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile,
    '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--disable-dev-shm-usage',
    '--hide-scrollbars', '--disable-background-networking', '--disable-extensions'].concat(process.env.CI ? ['--no-sandbox', '--disable-setuid-sandbox'] : []).concat(['about:blank']);
  const proc = spawn(chrome, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let err = '';
  proc.stderr.on('data', (d) => { err += d.toString(); });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return { proc, wsUrl: page.webSocketDebuggerUrl };
    } catch (e) {}
    await sleep(250);
  }
  proc.kill('SIGKILL');
  throw new Error('chrome did not start (' + chrome + '): ' + err.slice(-400));
}

async function main() {
  if (!fs.existsSync(path.join(APP, 'index.html'))) throw new Error('no index.html in ' + APP);
  const srv = await serve(APP);
  const port = srv.address().port;
  const dbgPort = 9300 + Math.floor(Math.random() * 400);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mihwar-verify-'));
  const { proc, wsUrl } = await launch(profile, dbgPort);
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const c = new CDP(ws);
  await c.send('Page.enable'); await c.send('Runtime.enable');
  await c.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: seedSource(Buffer.from(JSON.stringify(cloud)).toString('base64'), 'sha-new') });
  await c.send('Page.navigate', { url: 'http://127.0.0.1:' + port + '/index.html' });
  await sleep(7000);

  const snap = `(() => {
    let st = {}; try { st = JSON.parse(localStorage.getItem('mihwar.v1') || '{}'); } catch (e) {}
    const bar = document.querySelector('.syncbar');
    return {
      tasks: (st.tasks || []).map((t) => t.id),
      titles: (st.tasks || []).map((t) => t.title),
      pendingRaw: localStorage.getItem('mihwar.pending'),
      holdpush: localStorage.getItem('mihwar.holdpush'),
      nets: window.__net,
      syncState: (typeof SYNC !== 'undefined' ? SYNC.state : null),
      syncMsg: (typeof SYNC !== 'undefined' ? SYNC.msg : null),
      banner: bar ? bar.innerText : '',
      buildVer: (typeof BUILD_VER !== 'undefined' ? BUILD_VER : null)
    };
  })()`;

  const boot = await c.ev(snap);
  const manualOk = await c.ev("(async () => { try { return await syncNow('manual'); } catch (e) { return 'ERR:' + e.message; } })()");
  await sleep(1500);
  const after = await c.ev(snap);

  let pushedTasks = null;
  try {
    const body = JSON.parse(after.nets.putBody || '{}');
    if (body.content) {
      const obj = JSON.parse(Buffer.from(String(body.content).replace(/\n/g, ''), 'base64').toString('utf8'));
      pushedTasks = (obj.tasks || []).map((t) => t.id);
    }
  } catch (e) {}

  const checks = [
    { name: 'المهام بتفضل موجودة أو بترجع بعد التعارض', ok: boot.tasks.includes('tsk_a71c') && after.tasks.includes('tsk_a71c') },
    { name: 'قائمة المعلّق بتفضى', ok: boot.pendingRaw === null && after.pendingRaw === null },
    { name: 'مفيش رفع تلقائي بمجرد ترقية النسخة', ok: boot.nets.puts === 0 },
    { name: 'المزامنة اليدوية لسه شغالة وبتـرفع المهام', ok: manualOk === true && after.nets.puts === 1 && after.syncState === 'ok' && Array.isArray(pushedTasks) && pushedTasks.includes('tsk_a71c') }
  ];

  const out = { app: APP, buildVer: boot.buildVer, pass: checks.every((x) => x.ok), checks, boot, after, manualOk, pushedTasks };
  console.log(JSON.stringify(out, null, 2));
  console.log('\n—— بوابة المزامنة — ' + (out.buildVer || '?') + ' ——');
  for (const c of checks) console.log((c.ok ? '✅ ' : '❌ ') + c.name);
  console.log(out.pass ? 'النتيجة: عدّى' : 'النتيجة: فشل — الإصدار ماينزلش');

  const code = out.pass ? 0 : 1;
  try { ws.close(); } catch (e) {}
  try { proc.kill('SIGKILL'); } catch (e) {}
  try { srv.close(); } catch (e) {}
  await sleep(400);
  try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {}
  process.exit(code);
}

main().catch((e) => { console.error('verify-sync failed to run:', (e && e.stack) || e); process.exit(2); });
