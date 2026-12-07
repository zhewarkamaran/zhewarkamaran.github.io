/* خۆماڵی کەژ - کارگە — the app around the staff screens: sign-in, the request for access, dialogs, install and updates.
   A separate app from «ئۆردەرەکانی کەژ»: its own Firebase app name (so its own sign-in and offline copy), its own service worker and icon.
   It writes nothing outside hr/{env}/ and only reads access/roles to know who the factory manager is. */
{
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const DIG = s => String(s ?? '').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776);
const norm = s => DIG(s).replace(/ه‌/g, 'ە').replace(/ة/g, 'ە').replace(/ك/g, 'ک').replace(/[يى]/g, 'ی').replace(/ھ/g, 'ه')
  .replace(/[‌‍ـً-ٟ]/g, '').replace(/ه(?=$|[\s\d.,،)\-])/g, 'ە').replace(/\s+/g, ' ').trim();
const rid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const clone = o => JSON.parse(JSON.stringify(o));
const ENV = window.KEZH_ENV === 'test' ? 'test' : 'live';
const ROLE_LBL = {owner: 'بەڕێوەبەری کارگە', emp: 'کارمەند', sup: 'سەرپەرشتیار', exec: 'بەڕێوەبەری جێبەجێکار'};
const S = {db: '', owner: false, ownerReady: false, role: 'none', roleReady: false, email: '', name: '', dr: null, asked: false};
const me = {id: null};
let store = null, auth = null, authUser = null, live = false, pendingName = '';

/* ---------- a local store, for trying the app with no Firebase settings ---------- */
function localDb() {
  const KEY = 'kezh-staff-local'; let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  const subs = new Set();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} subs.forEach(f => f()); };
  const snap = p => ({id: p.split('/').pop(), exists: !!data[p], data: () => data[p] ? clone(data[p]) : undefined, metadata: {fromCache: false, hasPendingWrites: false}});
  const merge = (a, b) => { const o = {...(a || {})}; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
  const ref = p => ({id: p.split('/').pop(), path: p, get: async () => snap(p),
    set: async (v, o) => { data[p] = o && o.merge ? merge(data[p], clone(v)) : clone(v); persist(); },
    update: async v => { const o = clone(data[p] || {}); for (const [k, x] of Object.entries(clone(v))) { const ks = k.split('.'); let t = o; while (ks.length > 1) { const kk = ks.shift(); t[kk] = t[kk] && typeof t[kk] === 'object' ? t[kk] : {}; t = t[kk]; } t[ks[0]] = x; } data[p] = o; persist(); },
    delete: async () => { delete data[p]; persist(); },
    onSnapshot: next => { const f = () => next(snap(p)); subs.add(f); setTimeout(f); return () => subs.delete(f); }});
  const cmp = {'==': (a, b) => a === b, '!=': (a, b) => a !== b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b, 'in': (a, b) => b.includes(a), 'array-contains': (a, b) => (a || []).includes(b)};
  const query = (col, fl = []) => {
    const run = () => { const n = col.split('/').length + 1; const docs = Object.keys(data).filter(p => p.startsWith(col + '/') && p.split('/').length === n).map(snap).filter(d => fl.every(([f, op, v]) => cmp[op](d.data()[f], v))); return {docs, size: docs.length, empty: !docs.length, metadata: {fromCache: false}, docChanges: () => []}; };
    return {where: (f, op, v) => query(col, [...fl, [f, op, v]]), orderBy() { return this; }, limit() { return this; }, get: async () => run(),
      onSnapshot: next => { const f = () => next(run()); subs.add(f); setTimeout(f); return () => subs.delete(f); }};
  };
  const batch = () => { const ops = []; return {set: (r, v, o) => ops.push(() => r.set(v, o)), update: (r, v) => ops.push(() => r.update(v)), delete: r => ops.push(() => r.delete()), commit: async () => { for (const f of ops) await f(); }}; };
  const runTransaction = async fn => fn({get: r => r.get(), set: (r, v, o) => r.set(v, o), update: (r, v) => r.update(v), delete: r => r.delete()});
  return {doc: ref, batch, runTransaction, collection: col => ({...query(col), path: col, doc: id => ref(col + '/' + (id || rid())), add: async v => { const r = ref(col + '/' + rid()); await r.set(v); return r; }})};
}
function dbErr(e, what) {
  const code = e?.code || '';
  toast((what || 'پاشەکەوت نەکرا') + (code === 'permission-denied' ? ': ئەم کارە لە دەسەڵاتی تۆدا نییە' : code === 'resource-exhausted' ? ': سنووری ڕۆژانەی بنکەی داتا پڕ بووە' : code === 'unavailable' ? ': ئینتەرنێت نییە، دووبارە هەوڵ بدەرەوە' : ': دووبارە هەوڵ بدەرەوە'), true);
}

/* ---------- dialogs ---------- */
let toastT;
function toast(msg, err) { const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, err ? 5000 : 2600); }
function modal(title, body, ok, opt = {}) {
  return new Promise(res => {
    const m = $('#modal');
    m.innerHTML = `<div class="m-back"></div><div class="m-box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><div class="m-body">${body}</div><div class="m-foot"><button class="btn ${opt.cls || 'pri'}" data-ok>${esc(ok)}</button>${opt.noCancel ? '' : '<button class="btn" data-no>پاشگەزبوونەوە</button>'}</div></div>`;
    m.hidden = false;
    const close = v => { m.hidden = true; m.innerHTML = ''; m.onclick = null; res(v); };
    m.onclick = e => {
      if (e.target.closest('[data-no]') || e.target.classList.contains('m-back')) close(null);
      else if (e.target.closest('[data-ok]')) { const v = opt.collect ? opt.collect(m) : true; if (v !== false) close(v); }
    };
    setTimeout(() => (m.querySelector('input,textarea,select') || m.querySelector('[data-ok]'))?.focus(), 30);
  });
}
function openDrawer(title, body, foot, mode, id) {
  S.dr = {mode, id};
  $('#drTitle').textContent = title; $('#drBody').innerHTML = body; $('#drFoot').innerHTML = foot || '';
  $('#drawer').hidden = false; $('#drBody').scrollTop = 0;
}
async function closeDrawer() { $('#drawer').hidden = true; S.dr = null; $('#drBody').innerHTML = ''; }
$('#drawer').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeDrawer(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').hidden && S.dr) closeDrawer(); });
async function b64(url) {
  const r = await fetch(url); if (!r.ok) throw new Error('fetch');
  const b = new Uint8Array(await r.arrayBuffer()); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
async function download(filename, data) {
  try {
    const type = /\.html$/.test(filename) ? 'text/html;charset=utf-8' : /\.csv$/.test(filename) ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8';
    const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type}));
    const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); toast('فایلەکە دابەزێنرا');
  } catch (e) { toast('داگرتن سەرنەکەوت', true); }
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('کۆپی کرا، ئێستا لە واتسئاپ دایبنێ'); }
  catch (e) { await modal('دەقەکە کۆپی بکە', `<textarea readonly style="min-height:260px">${esc(t)}</textarea>`, 'باشە', {noCancel: true}); }
}

/* ---------- sign-in ---------- */
function setSync(t, cls) { const s = $('#sync'); s.textContent = t; s.className = 'sync' + (cls ? ' ' + cls : ''); }
const AUTH_ERR = {'auth/invalid-credential': 'ئیمەیڵ یان وشەی نهێنی هەڵەیە', 'auth/invalid-login-credentials': 'ئیمەیڵ یان وشەی نهێنی هەڵەیە', 'auth/wrong-password': 'ئیمەیڵ یان وشەی نهێنی هەڵەیە', 'auth/user-not-found': 'ئەم ئیمەیڵە هەژماری نییە',
  'auth/email-already-in-use': 'ئەم ئیمەیڵە پێشتر هەژماری بۆ دروستکراوە؛ «چوونەژوورەوە» بەکاربهێنە', 'auth/weak-password': 'وشەی نهێنی دەبێت لانیکەم 6 پیت یان ژمارە بێت', 'auth/invalid-email': 'ئیمەیڵەکە دروست نییە', 'auth/missing-password': 'وشەی نهێنی بنووسە',
  'auth/network-request-failed': 'پەیوەندی ئینتەرنێت نییە', 'auth/too-many-requests': 'هەوڵدان زۆر بوو، کەمێک چاوەڕێ بکە و دووبارە هەوڵ بدەرەوە', 'auth/user-disabled': 'ئەم هەژمارە ڕاگیراوە'};
const authErr = e => AUTH_ERR[e?.code] || 'هەڵەیەک ڕوویدا، دووبارە هەوڵ بدەرەوە';
function authMsg(t, err) { const m = $('#authMsg'); m.textContent = t || ''; m.className = 'auth-msg' + (err ? ' err' : ''); }
/* only the panel in use stays in the page, so the sign-in page holds a single plain sign-in form (password managers and secure sign-in recognise it) */
const PANELS = Object.fromEntries($$('#auth .ap').map(p => [p.id, p]));
function showPanel(id) {
  $('#boot').hidden = true; $('#auth').hidden = false;
  for (const [k, p] of Object.entries(PANELS)) {
    if (k === id) { p.hidden = false; if (!p.isConnected) $('#auth .auth-card').insertBefore(p, $('#authMsg')); }
    else if (p.isConnected) p.remove();
  }
  authMsg('');
}
function hideAuth() { $('#auth').hidden = true; $('#boot').hidden = true; }
async function busy(form, fn) { const b = $('.go', form); if (b) b.disabled = true; authMsg(''); try { await fn(); } catch (e) { authMsg(authErr(e), true); } if (b) b.disabled = false; }
$('#auth').addEventListener('click', e => {
  const ap = e.target.closest('[data-ap]');
  if (ap) { showPanel(ap.dataset.ap); const em = $('#lEmail').value; if (em) { $('#sEmail').value = $('#sEmail').value || em; $('#rEmail').value = $('#rEmail').value || em; } return; }
  if (e.target.closest('[data-out]')) signOut();
});
$('#pLogin').addEventListener('submit', e => { e.preventDefault(); busy(e.target, () => auth.signInWithEmailAndPassword($('#lEmail').value.trim(), $('#lPass').value)); });
$('#pSignup').addEventListener('submit', e => { e.preventDefault(); busy(e.target, async () => {
  const name = norm($('#sName').value); if (!name) { authMsg('ناوی تەواوت بنووسە', true); return; }
  pendingName = name;
  const cred = await auth.createUserWithEmailAndPassword($('#sEmail').value.trim(), $('#sPass').value);
  try { await cred.user.updateProfile({displayName: name}); } catch (er) {}
}); });
$('#pReset').addEventListener('submit', e => { e.preventDefault(); busy(e.target, async () => { await auth.sendPasswordResetEmail($('#rEmail').value.trim()); authMsg('بەستەرێک بۆ گۆڕینی وشەی نهێنی نێردرا بۆ ئیمەیڵەکەت.'); }); });
async function signOut() { try { await auth.signOut(); } catch (e) {} location.reload(); }
function signedIn(u) {
  authUser = u; me.id = u.uid; S.email = (u.email || '').toLowerCase();
  S.name = norm(pendingName || u.displayName || '') || S.email.split('@')[0];
  $('#boot').hidden = false; $('#auth').hidden = true;
  // who the factory manager is: read only, from the project's owner record
  store.doc('access/roles').onSnapshot(s => { const d = s.exists ? s.data() : null; S.owner = !!d && d.owner === me.id; S.ownerReady = true; decide(); },
    () => { S.owner = false; S.ownerReady = true; decide(); });
  KZS.watch(store, u.uid, ENV, r => { S.role = r; S.roleReady = true; decide(); });
}
function decide() { if (S.ownerReady && S.roleReady) gate(); }
function gate() {
  if (S.owner || S.role !== 'none') {
    hideAuth(); $('#staffMain').hidden = false;
    KZS.start(ctx()); KZS.show(); meBtn();
    return;
  }
  KZS.stop(); $('#staffMain').hidden = true; $('#me').hidden = true;
  showPanel('pWait'); $('#waitName').textContent = S.name || S.email;
  askAccess();
}
/* the first sign-in leaves a request of one's own; the factory manager approves it in «کارمەندان ← هەژمارەکان» */
async function askAccess() {
  if (S.asked || !live || (KZS.Z && KZS.Z.u)) return;
  S.asked = true;
  try { await store.doc(`hr/${ENV}/users/${me.id}`).set({on: false, req: true, n: S.name.slice(0, 80), em: S.email.slice(0, 120), at: new Date().toISOString()}); }
  catch (e) { S.asked = false; }
}
function ctx() {
  return {store, auth, live, uid: me.id, email: S.email, name: S.name, owner: S.owner, env: ENV, ordersOn: false, isLocal: S.db === 'local',
    toast, modal, openDrawer, closeDrawer, download, copyText, b64, dbErr, signOut, setSync, REP_CSS: '', dr: () => S.dr};
}
const roleTxt = () => ROLE_LBL[S.owner ? 'owner' : S.role] || '';
function meBtn() { const m = $('#me'); m.hidden = false; m.textContent = `${S.name} · ${roleTxt()}`; m.title = 'هەژمارەکەم'; }
$('#me').addEventListener('click', () => {
  if (S.db !== 'live') return;
  modal('هەژمارەکەم', `<p style="margin:0 0 6px"><b>${esc(S.name)}</b> · ${esc(roleTxt())}</p><p class="hint">ئیمەیڵ: <span dir="ltr">${esc(S.email)}</span></p><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" id="mReset">ناردنی بەستەری گۆڕینی وشەی نهێنی</button><button type="button" class="btn sm warn" id="mOut">چوونەدەرەوە</button></div>`, 'داخستن', {noCancel: true});
});
document.addEventListener('click', e => {
  if (e.target.closest('#mOut')) return signOut();
  if (e.target.closest('#mReset')) auth?.sendPasswordResetEmail(S.email).then(() => toast('بەستەرەکە نێردرا بۆ ئیمەیڵەکەت'), er => toast(authErr(er), true));
});

async function start() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey || typeof firebase === 'undefined') {
    store = localDb(); live = false; S.db = 'local'; me.id = 'local'; S.owner = true; S.name = 'تاقیکردنەوە';
    S.ownerReady = S.roleReady = true; gate(); setSync('دۆخی تاقیکردنەوە'); return;
  }
  if (ENV === 'test') $('#hTitle').insertAdjacentHTML('beforeend', ' <span class="envtag">تاقیکردنەوە</span>');
  // its own Firebase app name: sign-in and the offline copy stay apart from the orders app on the same site
  const app = firebase.initializeApp(cfg, 'kezh-staff');
  const fs = app.firestore();
  try { await fs.enablePersistence({synchronizeTabs: true}); } catch (e) {}
  store = fs; live = true; S.db = 'live';
  auth = app.auth();
  auth.onAuthStateChanged(u => { if (u) signedIn(u); else if (authUser) location.reload(); else showPanel('pLogin'); });
}

/* ---------- install and updates ---------- */
let installEvt = null;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#bInstall').hidden = false; });
window.addEventListener('appinstalled', () => { $('#bInstall').hidden = true; toast('ئەپەکە دامەزرا'); });
if (isIOS && !standalone) $('#bInstall').hidden = false;
$('#bInstall').addEventListener('click', async () => {
  if (installEvt) { installEvt.prompt(); try { await installEvt.userChoice; } catch (e) {} installEvt = null; $('#bInstall').hidden = true; return; }
  modal('دامەزراندن لەسەر iPhone', '<ol style="line-height:2;padding-inline-start:20px;margin:0"><li>ئەم پەڕەیە لە <b>Safari</b> بکەرەوە.</li><li>دوگمەی <b>Share</b> دابگرە (چوارگۆشەیەک بە تیرێکی سەرەوە).</li><li><b>Add to Home Screen</b> هەڵبژێرە، پاشان <b>Add</b>.</li></ol><p class="hint">ئایکۆنی «کەژ - کارگە» لەسەر شاشەکەت دەردەکەوێت و وەک ئەپێکی جیا دەکرێتەوە.</p>', 'تێگەیشتم', {noCancel: true});
});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').then(reg => {
    const show = () => { $('#upd').hidden = false; };
    if (reg.waiting && navigator.serviceWorker.controller) show();
    reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) show(); }); });
    setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
  }).catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
$('#updBtn').addEventListener('click', async () => { const reg = await navigator.serviceWorker?.getRegistration(); if (reg?.waiting) reg.waiting.postMessage('skip'); else location.reload(); });
start();
}
