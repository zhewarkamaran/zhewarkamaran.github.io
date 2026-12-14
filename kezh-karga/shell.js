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
  const KEY = window.KEZH_DEMO ? 'kezh-staff-demo' : 'kezh-staff-local'; let data = {};
  try { data = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  const subs = new Set();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} subs.forEach(f => f()); };
  const snap = p => ({id: p.split('/').pop(), exists: !!data[p], data: () => data[p] ? clone(data[p]) : undefined, metadata: {fromCache: false, hasPendingWrites: false}});
  const merge = (a, b) => { const o = {...(a || {})}; for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) ? merge(o[k], b[k]) : b[k]; return o; };
  const ref = p => ({id: p.split('/').pop(), path: p, get: async () => snap(p),
    set: async (v, o) => { data[p] = o && o.merge ? merge(data[p], clone(v)) : clone(v); persist(); },
    update: async v => { const o = clone(data[p] || {}); for (const [k, x] of Object.entries(clone(v))) { const ks = k.split('.'); let t = o; while (ks.length > 1) { const kk = ks.shift(); t[kk] = t[kk] && typeof t[kk] === 'object' ? t[kk] : {}; t = t[kk]; } t[ks[0]] = x; } data[p] = o; persist(); },
    delete: async () => { delete data[p]; persist(); },
    onSnapshot: (o, n) => { const next = typeof o === 'function' ? o : n; const f = () => next(snap(p)); subs.add(f); setTimeout(f); return () => subs.delete(f); }});
  const cmp = {'==': (a, b) => a === b, '!=': (a, b) => a !== b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '<': (a, b) => a < b, 'in': (a, b) => b.includes(a), 'array-contains': (a, b) => (a || []).includes(b)};
  const query = (col, fl = []) => {
    const run = () => { const n = col.split('/').length + 1; const docs = Object.keys(data).filter(p => p.startsWith(col + '/') && p.split('/').length === n).map(snap).filter(d => fl.every(([f, op, v]) => cmp[op](d.data()[f], v))); return {docs, size: docs.length, empty: !docs.length, metadata: {fromCache: false}, docChanges: () => []}; };
    return {where: (f, op, v) => query(col, [...fl, [f, op, v]]), orderBy() { return this; }, limit() { return this; }, get: async () => run(),
      onSnapshot: (o, n) => { const next = typeof o === 'function' ? o : n; const f = () => next(run()); subs.add(f); setTimeout(f); return () => subs.delete(f); }};   // like Firestore: (options, next) or (next)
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

/* ---------- phone notifications: Firebase Cloud Messaging (free); a small Google Apps Script sends them ---------- */
const PUSH = {msg: null, ok: false};
const PKEY = () => 'kzs_push_' + ENV;
async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40); }
async function pushInit(app) {
  try { PUSH.ok = !!(window.KEZH_VAPID && firebase.messaging && 'Notification' in window && await firebase.messaging.isSupported()); } catch (e) { PUSH.ok = false; }
  if (PUSH.ok) try { PUSH.msg = app.messaging(); } catch (e) { PUSH.ok = false; }
}
function pushState() {
  if (!PUSH.ok) return isIOS && !standalone ? 'ios' : 'no';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted' && localStorage.getItem(PKEY())) return 'on';
  return 'off';
}
async function pushEnable(silent) {
  if (!PUSH.ok || !me.id || S.db !== 'live') return false;
  try {
    if (Notification.permission !== 'granted') {
      if (silent) return false;
      const p = await Notification.requestPermission();
      if (p !== 'granted') { toast(p === 'denied' ? 'ئاگادارکردنەوە لە ڕێکخستنی وێبگەڕەکەدا داخراوە' : 'ئاگادارکردنەوە چالاک نەکرا', true); return false; }
    }
    const reg = await navigator.serviceWorker.ready;
    const token = await PUSH.msg.getToken({vapidKey: window.KEZH_VAPID, serviceWorkerRegistration: reg});
    if (!token) return false;
    const id = await sha(token), prev = localStorage.getItem(PKEY());
    await store.doc(`hr/${ENV}/push/${id}`).set({uid: me.id, token, at: new Date().toISOString(), ua: navigator.userAgent.slice(0, 120)});
    if (prev && prev !== id) store.doc(`hr/${ENV}/push/${prev}`).delete().catch(() => {});
    localStorage.setItem(PKEY(), id);
    if (!silent) { toast('ئاگادارکردنەوە لەسەر ئەم ئامێرە چالاک کرا'); KZS.U && KZS.U.paint(true); }
    return true;
  } catch (e) { console.error(e); if (!silent) toast('ئاگادارکردنەوە چالاک نەکرا: ' + (e.code || e.message || ''), true); return false; }
}
/* the sender is told at once that something is waiting (it also looks every 10 minutes by itself) */
function ping() {
  const u = window.KEZH_PUSH_URL; if (!u || S.db !== 'live') return;
  try { if (!(navigator.sendBeacon && navigator.sendBeacon(u, ENV))) fetch(u, {method: 'POST', mode: 'no-cors', body: ENV}).catch(() => {}); } catch (e) {}
}
async function pushTest() {
  try { await store.collection(`hr/${ENV}/notify`).add({to: 'uid:' + me.id, emp: '', txt: 'ئەگەر ئەم نامەیە دەبینیت، ئاگادارکردنەوەکان لەسەر ئەم ئامێرە کار دەکەن.', t: 'تاقیکردنەوەی ئاگادارکردنەوە', at: new Date().toISOString(), by: me.id, sent: false}); ping(); toast('نێردرا؛ لە چەند چرکەیەکدا دەگات'); }
  catch (e) { dbErr(e, 'نەنێردرا'); }
}
const PUSH_TXT = {on: 'چالاکە لەسەر ئەم ئامێرە ✓', off: 'هێشتا چالاک نییە لەسەر ئەم ئامێرە.', denied: 'ئاگادارکردنەوە بۆ ئەم ماڵپەڕە لە ڕێکخستنی وێبگەڕەکەدا داخراوە؛ لەوێ بیکەرەوە.',
  ios: 'لە iPhone: سەرەتا لە Safari دوگمەی Share ← Add to Home Screen دابگرە، پاشان ئەپەکە لە شاشەی سەرەکییەوە بکەرەوە (iOS 16.4 یان نوێتر).', no: 'ئەم وێبگەڕە ئاگادارکردنەوە پشتگیری ناکات؛ Chrome یان Safari بەکاربهێنە.'};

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
async function signOut() {
  const id = localStorage.getItem(PKEY());
  if (id && store && S.db === 'live') { try { await store.doc(`hr/${ENV}/push/${id}`).delete(); } catch (e) {} }
  try { localStorage.removeItem(PKEY()); } catch (e) {}
  try { await auth.signOut(); } catch (e) {} location.reload();
}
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
    if (!S.pushChecked) { S.pushChecked = true; setTimeout(() => pushEnable(true), 2500); }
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
    toast, modal, openDrawer, closeDrawer, download, copyText, b64, dbErr, signOut, setSync, REP_CSS: '', dr: () => S.dr,
    ping, push: {state: pushState, enable: () => pushEnable(false), test: pushTest}};
}
const roleTxt = () => ROLE_LBL[S.owner ? 'owner' : S.role] || '';
function meBtn() { const m = $('#me'); m.hidden = false; m.textContent = `${S.name} · ${roleTxt()}`; m.title = 'هەژمارەکەم'; }
$('#me').addEventListener('click', () => {
  if (S.db !== 'live') return;
  const ps = pushState();
  modal('هەژمارەکەم', `<p style="margin:0 0 6px"><b>${esc(S.name)}</b> · ${esc(roleTxt())}</p><p class="hint">ئیمەیڵ: <span dir="ltr">${esc(S.email)}</span></p>
    <div class="infobox" style="margin:10px 0"><b style="font-weight:normal">ئاگادارکردنەوە لەسەر مۆبایل</b><p class="hint" style="margin:4px 0 8px">${esc(PUSH_TXT[ps])}</p>${ps === 'off' ? '<button type="button" class="btn sm pri" id="mPushOn">چالاککردن</button>' : ps === 'on' ? '<button type="button" class="btn sm" id="mPushTest">ناردنی تاقیکردنەوە</button>' : ''}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" id="mReset">ناردنی بەستەری گۆڕینی وشەی نهێنی</button><button type="button" class="btn sm warn" id="mOut">چوونەدەرەوە</button></div>`, 'داخستن', {noCancel: true});
});
document.addEventListener('click', e => {
  if (e.target.closest('#mOut')) return signOut();
  if (e.target.closest('#mPushOn')) { e.target.closest('#mPushOn').disabled = true; pushEnable(false).then(ok => { if (ok) { $('#modal [data-ok]')?.click(); } else e.target.disabled = false; }); return; }
  if (e.target.closest('#mPushTest')) return pushTest();
  if (e.target.closest('#mReset')) auth?.sendPasswordResetEmail(S.email).then(() => toast('بەستەرەکە نێردرا بۆ ئیمەیڵەکەت'), er => toast(authErr(er), true));
});

async function start() {
  const cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey || typeof firebase === 'undefined') {
    store = localDb(); live = false; S.db = 'local';
    if (window.KEZH_DEMO) return demoStart();
    me.id = 'local'; S.owner = true; S.name = 'تاقیکردنەوە';
    S.ownerReady = S.roleReady = true; gate(); setSync('دۆخی تاقیکردنەوە'); return;
  }
  if (ENV === 'test') $('#hTitle').insertAdjacentHTML('beforeend', ' <span class="envtag">تاقیکردنەوە</span>');
  // its own Firebase app name: sign-in and the offline copy stay apart from the orders app on the same site
  const app = firebase.initializeApp(cfg, 'kezh-staff');
  const fs = app.firestore();
  try { await fs.enablePersistence({synchronizeTabs: true}); } catch (e) {}
  store = fs; live = true; S.db = 'live';
  await pushInit(app);
  auth = app.auth();
  auth.onAuthStateChanged(u => { if (u) signedIn(u); else if (authUser) location.reload(); else showPanel('pLogin'); });
}

/* ---------- the public demo: made-up people, everything stays in this browser; one can be anyone ---------- */
const DEMO_WHO = 'kezh-demo-who', DEMO_KEYS = ['kezh-staff-demo', 'kezh-demo-who'];
async function demoStart() {
  setSync('نموونە');
  const has = (await store.doc(`hr/${ENV}/meta/settings`).get()).exists;
  let who = has ? localStorage.getItem(DEMO_WHO) || 'local' : 'local';
  const u = who === 'local' ? null : (await store.doc(`hr/${ENV}/users/${who}`).get()).data();
  if (who !== 'local' && !(u && u.on)) { localStorage.removeItem(DEMO_WHO); who = 'local'; }
  me.id = who; S.owner = who === 'local'; S.name = S.owner ? 'بەڕێوەبەری کارگە' : u.n; S.ownerReady = true;
  if (S.owner) { S.role = 'none'; S.roleReady = true; gate(); }
  else KZS.watch(store, who, ENV, r => { S.role = r; S.roleReady = true; decide(); });
  if (!has) {
    const o = document.createElement('div'); o.id = 'demoWait';
    o.innerHTML = '<div><b>نموونەکە ئامادە دەکرێت…</b><br><small>کارمەندان، ئامادەبوون، مۆڵەت و هەڵسەنگاندنی نموونەیی</small></div>';
    document.body.appendChild(o);
    for (let i = 0; i < 100 && !(KZS.Z && KZS.Z.started && KZS.Z.setOK === false); i++) await new Promise(r => setTimeout(r, 60));
    try { await KZS.U.demoSetup(12); } catch (e) { console.error(e); }
    location.reload(); return;
  }
  demoBar(who);
}
async function demoBar(who) {
  const set = (await store.doc(`hr/${ENV}/meta/settings`).get()).data() || {};
  const us = (await store.collection(`hr/${ENV}/users`).get()).docs.map(d => Object.assign({id: d.id}, d.data())).filter(x => x.on);
  const emps = Object.fromEntries((await store.collection(`hr/${ENV}/emp`).get()).docs.map(d => [d.id, d.data()]));
  const dn = id => ((set.depts || []).find(x => x.id === id) || {}).n || '';
  const cur = e => (e && e.hist ? e.hist[e.hist.length - 1] : {}) || {};
  const pn = id => ((set.pos || []).find(x => x.id === id) || {}).n || '';
  const rows = us.filter(x => x.emp && emps[x.emp]).map(x => ({id: x.id, n: x.n, sup: x.role === 'sup', l: `${x.n} · ${pn(cur(emps[x.emp]).p)} · ${dn(cur(emps[x.emp]).d)}`})).sort((a, b) => a.l.localeCompare(b.l));
  const opt = (v, l) => `<option value="${esc(v)}"${v === who ? ' selected' : ''}>${esc(l)}</option>`;
  const bar = document.createElement('div'); bar.id = 'demoBar';
  bar.innerHTML = `<div class="db1"><b>نموونە بۆ تاقیکردنەوە</b><label for="demoWho">چوونەژوورەوە وەک</label><select id="demoWho">
    <optgroup label="بەڕێوەبەرایەتی">${opt('local', 'بەڕێوەبەری کارگە (هەموو دەسەڵاتێک)')}${us.filter(x => x.role === 'exec').map(x => opt(x.id, 'بینەر · بەڕێوەبەری جێبەجێکار')).join('')}</optgroup>
    <optgroup label="سەرپەرشتیاران">${rows.filter(x => x.sup).map(x => opt(x.id, x.l)).join('')}</optgroup>
    <optgroup label="کارمەندان">${rows.filter(x => !x.sup).map(x => opt(x.id, x.l)).join('')}</optgroup></select>
    <button type="button" id="demoReset">دەستپێکردنەوە</button></div>
    <div class="db2">ناوەکان نموونەن و داتای ڕاستەقینە نییە. هەر شتێک بکەیت تەنها لەم وێبگەڕەدا دەمێنێتەوە و شوێنی GPS ناپشکنرێت.</div>`;
  document.body.insertBefore(bar, document.body.firstChild);
  $('#demoWho').addEventListener('change', e => { localStorage.setItem(DEMO_WHO, e.target.value); location.hash = ''; location.reload(); });   // each person starts on their home page
  $('#demoReset').addEventListener('click', async () => {
    const ok = await modal('دەستپێکردنەوەی نموونە', '<p>هەموو ئەوەی لەم نموونەیەدا کردووتە دەسڕێتەوە و داتای نموونەیی نوێ دروست دەکرێت.</p>', 'دەستپێکردنەوە');
    if (!ok) return;
    location.hash = '';
    try { Object.keys(localStorage).filter(k => DEMO_KEYS.includes(k) || k.startsWith('kezh-srep-test-')).forEach(k => localStorage.removeItem(k)); } catch (e) {}
    location.reload();
  });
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
