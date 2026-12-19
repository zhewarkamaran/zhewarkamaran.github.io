/* خۆماڵی کەژ - کارگە — service worker: keeps the app shell offline; Firestore keeps the data.
   Another app («ئۆردەرەکانی کەژ») lives on the same site, so this one only ever opens, reads and clears caches named with its own prefix. */
const PREFIX = 'kezh-karga-';
const V = PREFIX + '18';
const SHELL = ["./", "index.html", "manifest.webmanifest", "rudaw.ttf", "logo.jpg", "firebase-config.js", "staff.css?v=18", "staff-core.js?v=18", "staff.js?v=18", "staff-att.js?v=18", "staff-leave.js?v=18", "staff-eval.js?v=18", "staff-sales.js?v=18", "staff-voice.js?v=18", "staff-rep.js?v=18", "staff-org.js?v=18", "staff-inv.js?v=18", "shell.js?v=18", "vendor/firebase-app-compat.js", "vendor/firebase-auth-compat.js", "vendor/firebase-firestore-compat.js", "vendor/firebase-messaging-compat.js", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k.startsWith(PREFIX)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  // the Android app file is downloaded straight from the site, never kept in this app's offline copy
  if (req.method !== 'GET' || u.origin !== self.location.origin || u.pathname.endsWith('.apk')) return;
  const fresh = req.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname) || u.pathname.endsWith('firebase-config.js');
  if (fresh) {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); if (r.ok) caches.open(V).then(c => c.put(req, cp)); return r; })
      .catch(() => caches.open(V).then(c => c.match(req).then(r => r || c.match('index.html')))));
    return;
  }
  e.respondWith(caches.open(V).then(c => c.match(req)).then(r => r || fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(req, cp)); } return res; })));
});
/* phone notifications: the sender (Google Apps Script) sends data messages through Firebase Cloud Messaging; they are shown here */
self.addEventListener('push', e => {
  let p = {}; try { p = e.data ? e.data.json() : {}; } catch (x) { p = {}; }
  const n = p.notification || {}, d = p.data || {};
  const title = d.title || n.title || 'خۆماڵی کەژ - کارگە';
  e.waitUntil(self.registration.showNotification(title, {body: d.body || n.body || '', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', dir: 'rtl', lang: 'ckb',
    tag: d.tag || undefined, renotify: !!d.tag, data: {link: d.link || ''}}));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.link) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({type: 'window', includeUncontrolled: true}).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) { return c.focus().then(w => (w && w.navigate && w.url !== url) ? w.navigate(url).catch(() => w) : w); }
    return self.clients.openWindow(url);
  }));
});
