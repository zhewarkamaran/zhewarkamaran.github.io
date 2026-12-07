/* Kezh service worker (trial copy of the staff section): keeps the app shell offline; data sync is handled by Firestore itself. */
const V = 'kezh-staff-test-10';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'rudaw.ttf', 'logo.jpg', 'firebase-config.js', 'staff.css?v=10', 'staff-core.js?v=10', 'staff.js?v=10', 'staff-att.js?v=10', 'staff-leave.js?v=10', 'staff-eval.js?v=10', 'staff-voice.js?v=10', 'staff-rep.js?v=10',
  'vendor/firebase-app-compat.js', 'vendor/firebase-auth-compat.js', 'vendor/firebase-firestore-compat.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k.startsWith('kezh-staff-test-')).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== self.location.origin) return;
  const fresh = req.mode === 'navigate' || /\/(index\.html|firebase-config\.js)?$/.test(u.pathname) || u.pathname.endsWith('firebase-config.js');
  if (fresh) {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); if (r.ok) caches.open(V).then(c => c.put(req, cp)); return r; })
      .catch(() => caches.open(V).then(c => c.match(req).then(r => r || c.match('index.html')))));
    return;
  }
  e.respondWith(caches.open(V).then(c => c.match(req)).then(r => r || fetch(req).then(res => { if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(req, cp)); } return res; })));
});
