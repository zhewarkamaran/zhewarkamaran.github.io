/* خۆماڵی کەژ - کارگە — service worker: keeps the app shell offline; Firestore keeps the data.
   Another app («ئۆردەرەکانی کەژ») lives on the same site, so this one only ever opens, reads and clears caches named with its own prefix. */
const PREFIX = 'kezh-staff-test-';
const V = PREFIX + '14';
const SHELL = ["./", "index.html", "manifest.webmanifest", "rudaw.ttf", "logo.jpg", "firebase-config.js", "staff.css?v=14", "staff-core.js?v=14", "staff.js?v=14", "staff-att.js?v=14", "staff-leave.js?v=14", "staff-eval.js?v=14", "staff-voice.js?v=14", "staff-rep.js?v=14", "shell.js?v=14", "vendor/firebase-app-compat.js", "vendor/firebase-auth-compat.js", "vendor/firebase-firestore-compat.js", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k.startsWith(PREFIX)).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== self.location.origin) return;
  const fresh = req.mode === 'navigate' || /\/(index\.html)?$/.test(u.pathname) || u.pathname.endsWith('firebase-config.js');
  if (fresh) {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); if (r.ok) caches.open(V).then(c => c.put(req, cp)); return r; })
      .catch(() => caches.open(V).then(c => c.match(req).then(r => r || c.match('index.html')))));
    return;
  }
  e.respondWith(caches.open(V).then(c => c.match(req)).then(r => r || fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(req, cp)); } return res; })));
});
