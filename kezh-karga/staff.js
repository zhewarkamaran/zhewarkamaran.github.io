/* Kezh staff section (کارمەندان) — core: state, data, navigation, people, accounts, settings.
   It runs inside the app shell (index.html): the shell signs the person in, then calls KZS.watch() and KZS.start().
   Every path is under hr/{env}: 'test' for the trial copy, 'live' for real use. */
(function () {
'use strict';
const C = window.KZC;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const rid = (n = 10) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };
const clone = o => JSON.parse(JSON.stringify(o ?? null));
const fmtD = s => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '';
const fmtDs = s => s ? `${+s.slice(8, 10)}/${+s.slice(5, 7)}` : '';
const today = () => C.bDate();
const DIG = s => String(s ?? '').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[۰-۹]/g, d => d.charCodeAt(0) - 1776);
const num = v => { const n = parseFloat(DIG(v).replace(/[,،٫]/, '.')); return isFinite(n) ? n : 0; };
const norm = s => DIG(s).replace(/ك/g, 'ک').replace(/[يى]/g, 'ی').replace(/ة/g, 'ە').replace(/\s+/g, ' ').trim();
const conv = v => { if (v && typeof v.toMillis === 'function') return v.toMillis(); if (Array.isArray(v)) return v.map(conv); if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = conv(v[k]); return o; } return v; };
const ROLE_N = {owner: 'بەڕێوەبەری کارگە', emp: 'کارمەند', sup: 'سەرپەرشتیار', exec: 'بەڕێوەبەری جێبەجێکار'};
const DAY_S = ['یەک', 'دوو', 'سێ', 'چوار', 'پێنج', 'هەینی', 'شەممە'];

/* ---------- state ---------- */
const Z = {
  K: null, env: 'live', started: false, sig: '', role: 'none', uid: '', u: null, owner: false, shown: false,
  set: C.fixSettings(), setOK: null, tpls: {}, emps: new Map(), users: new Map(), dir: {}, prof: {},
  attM: {}, evalM: {}, srepM: {}, mkpi: new Map(), req: new Map(), ledger: new Map(), mres: new Map(),
  sugg: new Map(), cmp: new Map(), cmpstat: new Map(), warn: new Map(), ann: new Map(), alerts: new Map(), eom: new Map(), survey: new Map(),
  keys: null, vault: null, monthSubs: {}, denied: {},
  view: 'home', tab: {}, mon: {}, dayv: {}, hold: false, viewAs: null
};
const MOD = {views: {}, acts: {}, badges: {}, homes: [], alerts: [], onStart: [], drawer: {}, demoGen: [], demoCols: ['att']};

/* effective role: the owner can look through someone else's eyes in the trial copy */
const R = () => Z.viewAs ? Z.viewAs.role : Z.role;
const ME = () => Z.viewAs ? (Z.viewAs.emp || '') : ((Z.u && Z.u.emp) || '');
const isOwn = () => R() === 'owner';
const isBoss = () => R() === 'owner' || R() === 'exec';
const isSup = () => R() === 'sup';
const deputyNow = u => !!(u && u.df && u.dt && Date.now() >= u.df && Date.now() < u.dt);
function team() {
  if (Z.viewAs) return Z.viewAs.team || [];
  const u = Z.u || {}; const t = [...(u.team || [])];
  if ((u.dteam || []).length && deputyNow(u)) t.push(...u.dteam);
  return [...new Set(t)].filter(x => x && x !== ME());
}
/* بینەر (exec) can have people under him only to evaluate them: their attendance and requests stay with the factory manager */
const leads = id => isOwn() || (R() !== 'exec' && team().includes(id));
const rates = id => leads(id) || (R() === 'exec' && team().includes(id));

/* ---------- people helpers ---------- */
const E = id => Z.emps.get(id) || null;
const nameOf = id => { if (!id) return '—'; if (id === 'exec') return 'بینەر'; const e = E(id); if (e) return e.n; const d = Z.dir[id]; return d ? d.n : '—'; };
const A = (id, date = today()) => C.asg(E(id), date);
const deptN = id => (Z.set.depts.find(d => d.id === id) || {}).n || '—';
const posN = id => (Z.set.pos.find(p => p.id === id) || {}).n || (Z.tpls[id] && Z.tpls[id].n) || '—';
const LTR = t => `\u2066${String(t).replace(/–/g, '\u2060–\u2060')}\u2069`;
const shN = id => { const s = C.shiftOf(Z.set, id); return s ? `${s.n} ${LTR(s.s + '–' + s.e)}` : '—'; };
const byName = (a, b) => (a.n || '').localeCompare(b.n || '', 'ckb');
const people = (date = today()) => [...Z.emps.values()].filter(e => C.asg(e, date)).sort(byName);
const supOf = id => { const a = A(id); return a ? a.sup : ''; };
const userOfEmp = id => [...Z.users.entries()].find(([, u]) => u.emp === id);
function visibleIds() { const me = ME(); if (isBoss()) return people().map(e => e.id); return [me, ...team()].filter(Boolean); }

/* ---------- data access ---------- */
const P = p => `hr/${Z.env}/${p}`;
const dref = p => Z.K.store.doc(P(p));
const cref = p => Z.K.store.collection(P(p));
const live = () => !!(Z.K && Z.K.live);
const TS = () => live() ? firebase.firestore.FieldValue.serverTimestamp() : Date.now();
const TSAT = ms => live() ? firebase.firestore.Timestamp.fromMillis(ms) : ms;
const isoNow = () => new Date().toISOString();
async function put(p, v, merge) { try { await (merge ? dref(p).set(v, {merge: true}) : dref(p).set(v)); } catch (e) { Z.K.dbErr(e); throw e; } }
async function upd(p, v) { try { await dref(p).update(v); } catch (e) { Z.K.dbErr(e); throw e; } }
/* a phone notification: queued here, sent by the free sender (Google Apps Script) as soon as it is pinged.
   to: 'own' (factory manager) · 'sup' (the person's supervisor) · 'emp' (the person) · 'exec' (بینەر) · 'all' · 'uid:<id>' */
function notify(to, emp, txt, o = {}) {
  if (!Z.K || Z.viewAs) return;
  if (to === 'sup' && emp && (A(emp) || {}).sup === 'exec') to = 'own';
  const d = {to, emp: emp || '', txt: String(txt || '').slice(0, 300), at: TS(), by: Z.uid, sent: false};
  if (o.t) d.t = o.t; if (o.link) d.link = o.link;
  cref('notify').add(d).then(() => { if (Z.K.ping) Z.K.ping(); }).catch(() => {});
}
async function del(p) { try { await dref(p).delete(); } catch (e) { Z.K.dbErr(e, 'نەسڕایەوە'); throw e; } }
function batch() {
  const b = Z.K.store.batch(); let n = 0;
  return {set(p, v, m) { n++; m ? b.set(dref(p), v, {merge: true}) : b.set(dref(p), v); return this; }, update(p, v) { n++; b.update(dref(p), v); return this; }, del(p) { n++; b.delete(dref(p)); return this; },
    get size() { return n; }, commit: () => b.commit().catch(e => { Z.K.dbErr(e); throw e; })};
}
const unsubs = [];
function sub(q, fn, key) {
  // metadata changes too, so a change shows as saved as soon as the server confirms it (not only at the next data change)
  const u = q.onSnapshot({includeMetadataChanges: true}, s => { try { fn(s); } catch (e) { console.error('staff', key, e); } delete Z.denied[key]; paint(); },
    e => { console.warn('staff listen', key, e && e.code); Z.denied[key] = e && e.code || 'error'; paint(); });
  unsubs.push(u); return u;
}
const ddata = d => { try { return d.data({serverTimestamps: 'estimate'}); } catch (e) { return d.data(); } };
const docsMap = s => new Map(s.docs.filter(d => d.exists !== false).map(d => [d.id, Object.assign(conv(ddata(d)), {id: d.id, _pend: !!(d.metadata && d.metadata.hasPendingWrites)})]));
/* the green status pill in the header: when the orders are off, the staff section keeps it up to date */
function syncPill(s) { if (!Z.K || Z.K.ordersOn) return; const fc = s.metadata && s.metadata.fromCache; if (!fc) { Z.gotServer = true; Z.K.setSync(Z.K.live ? 'لایڤ' : 'دۆخی تاقیکردنەوە', Z.K.live ? 'on' : ''); } else if (!Z.gotServer) Z.K.setSync('بێ ئینتەرنێت، داتای هەڵگیراو', 'bad'); }
function stopAll() {
  unsubs.splice(0).forEach(u => { try { u(); } catch (e) {} });
  Object.values(Z.monthSubs).forEach(u => { try { u(); } catch (e) {} }); Z.monthSubs = {};
}
function resetData() {
  Object.assign(Z, {set: C.fixSettings(), setOK: null, tpls: {}, emps: new Map(), users: new Map(), dir: {}, prof: {}, attM: {}, evalM: {}, srepM: {}, mkpi: new Map(), req: new Map(), ledger: new Map(), mres: new Map(),
    sugg: new Map(), cmp: new Map(), cmpstat: new Map(), warn: new Map(), ann: new Map(), alerts: new Map(), eom: new Map(), survey: new Map(), keys: null, vault: null, denied: {}});
}
function subscribeAll() {
  const r = Z.role, me = (Z.u && Z.u.emp) || '';
  sub(dref('meta/settings'), s => { Z.set = C.fixSettings(s.exists ? conv(s.data()) : null); Z.setOK = !!s.exists; syncPill(s); }, 'settings');
  sub(dref('meta/dir'), s => { Z.dir = s.exists ? (conv(s.data()).e || {}) : {}; }, 'dir');
  sub(cref('tpl'), s => { Z.tpls = C.withSalesRep(Object.fromEntries(s.docs.map(d => [d.id, conv(d.data())]))); }, 'tpl');
  if (isBoss() || (R() === 'sup' && team().length)) sub(isBoss() ? cref('mkpi') : cref('mkpi').where('emp', 'in', team().slice(0, 30)), s => { Z.mkpi = docsMap(s); }, 'mkpi');   // the branch salesperson's monthly forms
  sub(cref('ann'), s => { Z.ann = docsMap(s); }, 'ann');
  if (r === 'owner' || r === 'exec') {
    sub(cref('emp'), s => { Z.emps = docsMap(s); }, 'emp');
    sub(cref('users'), s => { Z.users = docsMap(s); }, 'users');
    for (const k of ['req', 'ledger', 'mres', 'warn', 'sugg', 'alerts', 'eom', 'survey']) sub(cref(k), s => { Z[k] = docsMap(s); }, k);
    if (r === 'owner') {
      sub(cref('cmp').where('to', '==', 'own'), s => { Z.cmp = docsMap(s); }, 'cmp');
      sub(cref('cmpstat').where('to', '==', 'own'), s => { Z.cmpstat = docsMap(s); }, 'cmpstat');
    } else {
      sub(cref('cmp').where('to', '==', 'binar'), s => { Z.cmp = docsMap(s); }, 'cmp');
      const cs = {}; const put2 = (k, s) => { cs[k] = docsMap(s); Z.cmpstat = new Map([...(cs.b || []), ...(cs.o || [])]); };
      sub(cref('cmpstat').where('to', '==', 'binar'), s => put2('b', s), 'cmpstat');
      sub(cref('cmpstat').where('to', '==', 'own'), s => put2('o', s), 'cmpstat2');
      sub(dref('meta/keys'), s => { Z.keys = s.exists ? conv(s.data()) : null; }, 'keys');
      sub(dref('vault/' + Z.uid), s => { Z.vault = s.exists ? conv(s.data()) : null; }, 'vault');
    }
  } else {
    const ids = [me, ...team()].filter(Boolean);
    for (const id of ids) sub(dref('emp/' + id), s => { if (s.exists) Z.emps.set(id, Object.assign(conv(s.data()), {id})); else Z.emps.delete(id); }, 'emp' + id);
    if (ids.length) {
      sub(cref('req').where('emp', 'in', ids), s => { Z.req = docsMap(s); }, 'req');
      sub(cref('ledger').where('emp', 'in', ids), s => { Z.ledger = docsMap(s); }, 'ledger');
      sub(cref('mres').where('emp', 'in', ids).where('st', '==', 'pub'), s => { Z.mres = docsMap(s); }, 'mres');
    }
    if (me) sub(cref('warn').where('emp', '==', me), s => { Z.warn = docsMap(s); }, 'warn');
    sub(cref('sugg').where('uid', '==', Z.uid), s => { Z.sugg = docsMap(s); }, 'sugg');
    sub(cref('survey'), s => { Z.survey = docsMap(s); }, 'survey');
    sub(cref('eom'), s => { Z.eom = docsMap(s); }, 'eom');
    sub(cref('cmp').where('uid', '==', Z.uid), s => { Z.cmp = docsMap(s); }, 'cmp');
    sub(dref('meta/keys'), s => { Z.keys = s.exists ? conv(s.data()) : null; }, 'keys');
  }
  const m = today().slice(0, 7);
  needMonth(m); needMonth(C.addMonths(m + '-01', -1).slice(0, 7));
}
/* attendance and evaluations are loaded a month at a time */
function needMonth(m) {
  if (!Z.started || Z.monthSubs['a' + m]) return;
  const f = m + '-01', t = m + '-31';
  const boss = Z.role === 'owner' || Z.role === 'exec';
  const ids = [(Z.u && Z.u.emp) || '', ...team()].filter(Boolean).slice(0, 30);
  if (!boss && !ids.length) { Z.attM[m] = new Map(); Z.evalM[m] = new Map(); Z.srepM[m] = new Map(); return; }
  const q = c => boss ? cref(c).where('date', '>=', f).where('date', '<=', t) : cref(c).where('emp', 'in', ids).where('date', '>=', f).where('date', '<=', t);
  const on = (k, store) => q(k).onSnapshot({includeMetadataChanges: true}, s => { store[m] = docsMap(s); delete Z.denied[k + m]; paint(); }, e => { console.warn('staff month', k, m, e && e.code); store[m] = store[m] || new Map(); Z.denied[k + m] = e && e.code; paint(); });
  Z.monthSubs['a' + m] = on('att', Z.attM);
  Z.monthSubs['e' + m] = on('eval', Z.evalM);
  Z.monthSubs['r' + m] = on('srep', Z.srepM);   // the salesperson's daily reports
}
const attOf = (id, date) => { const M = Z.attM[date.slice(0, 7)]; return M ? M.get(`${id}_${date}`) || null : null; };
const evalOf = (id, date) => { const M = Z.evalM[date.slice(0, 7)]; return M ? M.get(`${id}_${date}`) || null : null; };
const srepOf = (id, date) => { const M = Z.srepM[date.slice(0, 7)]; return M ? M.get(`${id}_${date}`) || null : null; };
const monthReady = m => !!Z.attM[m];
const leavesOf = id => [...Z.req.values()].filter(r => r.emp === id && r.type === 'leave');
const ledgerOf = id => [...Z.ledger.values()].filter(x => x.emp === id);
function infoOf(id, date) { const e = E(id); if (!e) return null; return C.dayInfo({e, date, att: attOf(id, date), leaves: leavesOf(id), set: Z.set, today: today(), nowTs: Date.now()}); }
function balOf(id, asOf = today()) { const e = E(id); if (!e) return null; return C.balance(e, Z.set, ledgerOf(id), asOf); }

/* ---------- life cycle (called by the shell) ---------- */
function watch(store, uid, env, cb) {
  if (Z.watchU) { try { Z.watchU(); } catch (e) {} }
  Z.env = env;
  Z.watchU = store.doc(`hr/${env}/users/${uid}`).onSnapshot(s => {
    Z.u = s.exists ? conv(s.data()) : null;
    cb(Z.u && Z.u.on ? (Z.u.role || 'emp') : 'none');
  }, () => { Z.u = null; cb('none'); });
}
function start(ctx) {
  const role = ctx.owner ? 'owner' : (Z.u && Z.u.on ? (Z.u.role || 'emp') : 'none');
  const u = Z.u || {}, sig = [role, ctx.uid, u.emp || '', (u.team || []).join(','), (u.dteam || []).join(','), u.df || '', u.dt || ''].join('|');
  Z.K = ctx;
  if (Z.started && Z.sig === sig) { paint(); return; }
  stopAll(); resetData();
  Object.assign(Z, {env: ctx.env, uid: ctx.uid, role, owner: !!ctx.owner, started: true, sig, viewAs: null});
  subscribeAll();
  if (!$('#sBody')) mount();
  const h = location.hash.slice(1);
  if (h.startsWith('s-')) Z.view = h.slice(2).split('/')[0];
  MOD.onStart.forEach(f => { try { f(); } catch (e) { console.error(e); } });
  paint();
  if (Z.reminderT) clearInterval(Z.reminderT);
  Z.reminderT = setInterval(paint, 60000);
}
function stop() { stopAll(); Z.started = false; Z.sig = ''; if (Z.reminderT) clearInterval(Z.reminderT); }
function show() { Z.shown = true; if (!$('#sBody')) mount(); setHash(); paint(true); }
function hide() { Z.shown = false; $('#sMore').hidden = true; }
function mount() {
  $('#staffMain').innerHTML = `<div class="sgrid"><nav class="snav" id="sNav" aria-label="بەشەکانی کارمەندان"></nav><div class="sbody" id="sBody"></div></div><nav class="sbar" id="sBar" aria-label="بەشەکانی کارمەندان"></nav>`;
}

/* ---------- navigation ---------- */
const NAV = [
  {id: 'home', l: 'سەرەکی', lb: 'ئێستا کێ لێرەیە', i: '⌂'},
  {id: 'att', l: 'ئامادەبوون', ls: 'تیمەکەم', i: '◷'},
  {id: 'leave', l: 'مۆڵەت', i: '✈'},
  {id: 'eval', l: 'هەڵسەنگاندن', i: '★'},
  {id: 'emps', l: 'کارمەندان', i: '☷', only: 'boss'},
  {id: 'voice', l: 'سکاڵا و پێشنیار', lm: 'سکاڵا', i: '✉'},
  {id: 'ann', l: 'ڕاگەیاندن', i: '✦'},
  {id: 'org', l: 'هەیکەلی کارگە', lm: 'هەیکەل', i: '⧉'},
  {id: 'inv', l: 'جەردی کەلوپەل', lm: 'جەرد', i: '▦', only: 'inv'},
  {id: 'rep', l: 'ڕاپۆرتەکان', i: '▤', only: 'bossup'},
  {id: 'me', l: 'پرۆفایلی من', lm: 'پرۆفایل', i: '☺', only: 'staff'},
  {id: 'set', l: 'ڕێکخستنەکان', lm: 'ڕێکخستن', i: '⚙', only: 'owner'}
];
const BAR = {emp: ['home', 'leave', 'eval', 'voice'], sup: ['home', 'att', 'eval', 'leave'], owner: ['home', 'att', 'leave', 'eval'], exec: ['home', 'att', 'eval', 'voice']};
function navOK(n) {
  const r = R();
  if (n.only === 'boss') return r === 'owner' || r === 'exec';
  if (n.only === 'bossup') return r !== 'emp';
  if (n.only === 'staff') return r === 'emp' || r === 'sup';
  if (n.only === 'owner') return r === 'owner';
  if (n.only === 'inv') return r === 'owner' || r === 'exec' || !!(MOD.invMine && MOD.invMine());   // the asset count: managers, and whoever counts a room now
  return true;
}
const label = n => (isBoss() && n.lb) || (isSup() && n.ls) || n.l;
const badge = id => { const f = MOD.badges[id]; if (!f) return 0; try { return f() || 0; } catch (e) { return 0; } };
function navHTML() {
  const items = NAV.filter(navOK);
  const b = n => { const c = badge(n.id); return c ? `<b>${c}</b>` : ''; };
  const who = Z.viewAs ? `${esc(nameOf(Z.viewAs.emp) !== '—' ? nameOf(Z.viewAs.emp) : ROLE_N[Z.viewAs.role])} · ${ROLE_N[Z.viewAs.role]}` : `${esc(ROLE_N[Z.role] || '')}${Z.env === 'test' ? ' · تاقیکردنەوە' : ''}`;
  let va = '';
  if (Z.role === 'owner' && Z.env === 'test' && !window.KEZH_DEMO) {
    const opts = [['owner', '', 'خۆم (بەڕێوەبەری کارگە)'], ['exec', '', 'بینەر (بەڕێوەبەری جێبەجێکار)'], ...people().map(e => [A(e.id).p === 'super' || e.role === 'sup' ? 'sup' : 'emp', e.id, `${e.n} · ${A(e.id).p === 'super' || e.role === 'sup' ? 'سەرپەرشتیار' : 'کارمەند'}`])];
    const cur = Z.viewAs ? `${Z.viewAs.role}:${Z.viewAs.emp || ''}` : 'owner:';
    va = `<div class="viewas"><span>بینین وەک (تەنها بۆ تاقیکردنەوە)</span><select id="sViewAs">${opts.map(([r, id, l]) => `<option value="${r}:${id}"${cur === `${r}:${id}` ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  }
  $('#sNav').innerHTML = `<div class="who">${who}</div>${items.map(n => `<button type="button" data-nav="${n.id}" class="${Z.view === n.id ? 'on' : ''}"><i>${n.i}</i><span>${esc(label(n))}</span>${b(n)}</button>`).join('')}${va ? `<div class="sep"></div>${va}` : ''}`;
  const bar = (BAR[R()] || BAR.emp).map(id => NAV.find(n => n.id === id)).filter(navOK);
  const rest = items.filter(n => !bar.includes(n));
  const moreBadge = rest.reduce((t, n) => t + badge(n.id), 0);
  $('#sBar').innerHTML = bar.map(n => `<button type="button" data-nav="${n.id}" class="${Z.view === n.id ? 'on' : ''}"><i>${n.i}</i><span>${esc(n.lm || (isSup() && n.ls) || n.l)}</span>${b(n)}</button>`).join('')
    + `<button type="button" data-more class="${rest.some(n => n.id === Z.view) ? 'on' : ''}"><i>⋯</i><span>زیاتر</span>${moreBadge ? `<b>${moreBadge}</b>` : ''}</button>`;
  Z.moreItems = rest;
}
function openMore() {
  const m = $('#sMore');
  m.innerHTML = `<div class="m-back" data-close-more></div><div class="msheet">${(Z.moreItems || []).map(n => { const c = badge(n.id); return `<button type="button" data-nav="${n.id}"><i>${n.i}</i>${esc(label(n))}${c ? `<b>${c}</b>` : ''}</button>`; }).join('')}${Z.role === 'owner' && Z.env === 'test' ? '<button type="button" data-nav="set" data-viewas-hint><i>👁</i>بینین وەک</button>' : ''}</div>`;
  m.hidden = false;
}
function setView(v, tab) {
  const n = NAV.find(x => x.id === v);
  if (!n || !navOK(n)) v = 'home';
  Z.view = v; if (tab) Z.tab[v] = tab;
  Z.hold = false; $('#sMore').hidden = true;
  setHash(); window.scrollTo(0, 0); paint(true);
}
function setHash() { if (!Z.shown) return; const h = '#s-' + Z.view; if (location.hash !== h) try { history.replaceState(null, '', h); } catch (e) {} }

/* ---------- painting ---------- */
let rq = 0;
function paint(force) { if (!Z.shown || !$('#sBody')) return; if (force) Z.force = true; cancelAnimationFrame(rq); rq = requestAnimationFrame(paintNow); }
function paintNow() {
  if (!Z.shown || !$('#sBody')) return;
  navHTML();
  const ae = document.activeElement, body = $('#sBody');
  const typing = ae && body.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName) && ae.type !== 'checkbox' && ae.type !== 'radio';
  if (!Z.force && (Z.hold || typing)) { Z.pending = true; return; }
  Z.force = false; Z.pending = false;
  const sc = window.scrollY;
  let html = '';
  try { html = (MOD.views[Z.view] || viewMissing)(); } catch (e) { console.error(e); html = `<div class="warnbox">هەڵەیەک لە پیشاندانی ئەم بەشەدا ڕوویدا: ${esc(e.message)}</div>`; }
  body.innerHTML = setupBanner() + deniedNote() + html;
  labelStacks(body);
  window.scrollTo(0, sc);
  MOD.after && MOD.after.forEach(f => { try { f(); } catch (e) { console.error(e); } });
}
document.addEventListener('focusout', () => { if (Z.pending) setTimeout(() => { const ae = document.activeElement; if (!ae || !$('#sBody')?.contains(ae) || !/^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) paint(); }, 120); });
function labelStacks(root) { $$('table.stack', root).forEach(t => { const h = [...(t.tHead?.rows[0]?.cells || [])].map(c => c.textContent); $$('tbody tr', t).forEach(tr => [...tr.cells].forEach((td, i) => { if (!td.dataset.l) td.dataset.l = h[i] || ''; })); }); }
const viewMissing = () => '<div class="empty">ئەم بەشە ئامادە دەکرێت.</div>';
function setupBanner() {
  if (Z.setOK !== false) return '';
  if (isOwn()) return `<div class="banner"><h3>دەستپێکردنی بەشی کارمەندان</h3><p class="hint" style="margin:0 0 10px">هێشتا هیچ ڕێکخستنێک نییە. بە یەک کرتە بەشەکان، پۆستەکان، دەوامەکان، پێوەرەکانی هەڵسەنگاندن و لیستی کارمەندانی ئێستای کارگە دادەنرێن؛ دواتر هەمووی لە ڕێکخستنەکان دەگۆڕدرێت.</p><button class="btn pri" data-a="seed">ڕێکخستن و کارمەندانی ئێستا دابنێ</button></div>`;
  return '<div class="infobox">بەڕێوەبەری کارگە هێشتا بەشی کارمەندانی ڕێک نەخستووە.</div>';
}
function deniedNote() {
  const k = Object.keys(Z.denied).filter(x => Z.denied[x] === 'permission-denied');
  if (!k.length || Z.setOK === false) return '';
  return `<div class="warnbox">هەندێک داتا نەهێنرا چونکە دەسەڵاتی پێویست نییە (${esc(k.slice(0, 4).join('، '))}). ئەگەر تازە دەسەڵاتت گۆڕدرا، پەڕەکە نوێ بکەرەوە.</div>`;
}

/* ---------- small ui pieces shared by the modules ---------- */
const pill = (t, c) => `<span class="pill" style="--c:var(--${c || 'new'})">${esc(t)}</span>`;
const kv = rows => `<dl class="kv">${rows.filter(Boolean).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const empty = t => `<div class="empty">${t}</div>`;
const tabs = (v, list) => { const cur = Z.tab[v] || list[0][0]; return `<div class="subtabs">${list.map(([k, l, n]) => `<button class="cf${cur === k ? ' on' : ''}" data-tab="${v}:${k}">${esc(l)}${n ? ` <b class="tag w">${n}</b>` : ''}</button>`).join('')}</div>`; };
const curTab = (v, def) => Z.tab[v] || def;
const opt = (v, l, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(l)}</option>`;
const empSelect = (cls, sel, list, none) => `<select class="${cls}">${none ? opt('', none, !sel) : ''}${list.map(e => opt(e.id, e.n, e.id === sel)).join('')}</select>`;
const monOf = key => Z.mon[key] || today().slice(0, 7);
const dayOf = key => Z.dayv[key] || today();
const monthNav = (key, m) => `<div class="datenav"><button class="ib" data-a="mon:${key}:-1" aria-label="مانگی پێشوو">›</button><span class="daylbl mlbl">${esc(C.monthName(m))}</span><button class="ib" data-a="mon:${key}:1" aria-label="مانگی دواتر">‹</button></div>`;
const dayNav = (key, d) => `<div class="datenav"><span class="daylbl" style="font-size:18px">${d === today() ? 'ئەمڕۆ، ' : ''}${C.DAYS[C.dow(d)]}</span><button class="ib" data-a="day:${key}:-1" aria-label="ڕۆژی پێشوو">›</button><input type="date" data-day="${key}" value="${d}" aria-label="بەروار"><button class="ib" data-a="day:${key}:1" aria-label="ڕۆژی دواتر">‹</button>${d !== today() ? `<button class="btn" data-a="day:${key}:0">ئەمڕۆ</button>` : ''}</div>`;
function openForm(key, title, body, foot) { Z.K.openDrawer(title, body, foot, 'form', 'staff:' + key); labelStacks($('#drBody')); }
function openView(key, title, body, foot) { Z.K.openDrawer(title, body, foot || '<button class="btn" data-close>داخستن</button>', 'staffv', 'staff:' + key); labelStacks($('#drBody')); }
const drawerKey = () => { const d = Z.K && Z.K.dr ? Z.K.dr() : null; return d && String(d.id || '').startsWith('staff:') ? d.id.slice(6) : ''; };
const closeDr = () => Z.K.closeDrawer(true);
const toast = (t, e) => Z.K.toast(t, e);
const ask = (title, body, ok, opt2) => Z.K.modal(title, body, ok, opt2);
function guardOwner() { if (Z.role === 'owner') return true; toast('ئەم کارە تەنها بۆ بەڕێوەبەری کارگەیە', true); return false; }
function logLine(a, d) { return {t: isoNow(), by: Z.uid, a, d: String(d || '').slice(0, 400)}; }

/* ---------- people: list, form, history, archive ---------- */
function empRowsHTML(list, arch) {
  if (!list.length) return empty(arch ? 'هیچ کارمەندێک لە ئەرشیفدا نییە.' : 'هێشتا هیچ کارمەندێک نییە.');
  const t = today();
  return `<div class="scroll"><table class="tbl etbl stack"><thead><tr><th>ناو</th><th>بەش</th><th>پۆست</th><th>سەرپەرشتیار</th><th>دەوام</th><th>گرێبەست</th><th>هەژمار</th></tr></thead><tbody>${list.map(e => {
    const a = arch ? C.asg(e, lastDay(e)) || {} : A(e.id) || {};
    const u = userOfEmp(e.id), days = e.cend ? C.dayDiff(t, e.cend) : null;
    const flags = [];
    if (!e.hire && !e.svc) flags.push('<span class="tag w">بەرواری دامەزراندن نییە</span>');
    if (!e.cend) flags.push('<span class="tag">کۆتایی گرێبەست نییە</span>');
    if (a.oc) flags.push('<span class="tag">بەپێی پێویست</span>');
    return `<tr data-emp="${esc(e.id)}" class="${arch ? 'off' : ''}" style="cursor:pointer"><td class="nm">${esc(e.n)}${e.nl ? `<small dir="ltr">${esc(e.nl)}</small>` : ''}${flags.length ? `<div class="chk2" style="margin-top:3px">${flags.join('')}</div>` : ''}</td><td>${esc(deptN(a.d))}</td><td>${esc(posN(a.p))}</td><td>${a.sup ? esc(nameOf(a.sup)) : '<small style="color:var(--mut)">بەڕێوەبەری کارگە</small>'}</td><td>${esc(shN(a.sh))}${a.dh && +a.dh !== 8 ? `<br><small>${a.dh} کاتژمێر</small>` : ''}</td><td>${e.cend ? `${fmtD(e.cend)}${days != null && days <= 30 && days >= 0 ? `<br><span class="tag r">${days} ڕۆژی ماوە</span>` : days != null && days < 0 ? '<br><span class="tag r">تەواو بووە</span>' : ''}` : '–'}</td><td>${u ? `${pill(ROLE_N[u[1].role] || '', u[1].on ? 'done' : 'new')}${u[1].dev ? '' : '<br><small style="color:var(--mut)">مۆبایل تۆمار نەکراوە</small>'}` : '<small style="color:var(--mut)">بێ هەژمار</small>'}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
const lastDay = e => { const h = (e.hist || []).filter(x => x.off).map(x => x.f).sort().pop(); return h ? C.addDays(h, -1) : today(); };
function viewEmps() {
  const t = curTab('emps', 'list');
  const act = people(), arch = [...Z.emps.values()].filter(e => !C.asg(e, today())).sort(byName);
  const pend = isOwn() ? pendingAccounts().length : 0;
  let h = `<div class="shead"><h2>کارمەندان <small>(${act.length})</small></h2><div class="tools">${isOwn() ? '<button class="btn pri" data-a="empNew">+ کارمەندی نوێ</button>' : ''}</div></div>`;
  h += tabs('emps', [['list', 'کارمەندانی ئێستا'], ['arch', `ئەرشیف (${arch.length})`], ...(isOwn() ? [['acc', 'هەژمارەکان', pend || '']] : []), ['skills', 'خشتەی شارەزایی']]);
  if (t === 'list') h += `<p class="hint">کرتە لەسەر ناوێک بکە بۆ زانیاری تەواو، گۆڕینی پۆست، کۆتایی خزمەت و مێژوو.</p>` + empRowsHTML(act, false);
  else if (t === 'arch') h += '<p class="hint">کۆتایی خزمەت سڕینەوە نییە: هەموو تۆمارەکانی ئامادەبوون، مۆڵەت، هەڵسەنگاندن و ئاگادارکردنەوە دەمێنن، و بە یەک کرتە دەگەڕێتەوە.</p>' + empRowsHTML(arch, true);
  else if (t === 'acc') h += accountsHTML();
  else if (t === 'skills') h += skillsHTML();
  return h;
}
function skillsHTML() {
  const ps = people(), ds = Z.set.depts;
  if (!ps.length) return empty('هێشتا هیچ کارمەندێک نییە.');
  return `<p class="hint">کێ دەتوانێت لە کام بەشدا کار بکات. لە کاتی داواکردنی مۆڵەت، ئەمانە وەک جێگرەوە پێشنیار دەکرێن.${isOwn() ? ' کرتە بکە بۆ گۆڕین.' : ''}</p><div class="mgwrap" style="max-height:none"><table class="mg"><thead><tr><th>کارمەند</th>${ds.map(d => `<th>${esc(d.n)}</th>`).join('')}</tr></thead><tbody>${ps.map(e => { const a = A(e.id); const sk = new Set([a.d, ...(e.skills || [])]); return `<tr><td>${esc(e.n)}</td>${ds.map(d => `<td class="c${isOwn() && d.id !== a.d ? '' : ''}" ${isOwn() && d.id !== a.d ? `data-a="skill:${esc(e.id)}:${esc(d.id)}"` : ''} title="${esc(d.n)}">${d.id === a.d ? '<b class="P">●</b>' : sk.has(d.id) ? '<span class="P">✓</span>' : ''}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div><div class="legend2"><span>● بەشی خۆی</span><span>✓ دەتوانێت کار بکات</span></div>`;
}
async function toggleSkill(id, d) {
  if (!guardOwner()) return;
  const e = E(id); if (!e) return;
  const s = new Set(e.skills || []); s.has(d) ? s.delete(d) : s.add(d);
  await upd('emp/' + id, {skills: [...s]});
}
/* a supervisor: the switch on the person, or the supervisor position */
const supE = id => { const x = E(id); return !!x && (x.role === 'sup' || (A(id) || {}).p === 'super'); };
const supervisors = () => people().filter(e => supE(e.id));
function empFormHTML(e, isNew) {
  const a = isNew ? {d: Z.set.depts[0]?.id, p: Z.set.pos[0]?.id, sup: '', sh: Z.set.shifts[0]?.id, ld: Z.set.leave.defDays, dh: Z.set.leave.defHours, oc: false} : (A(e.id) || C.asg(e, lastDay(e)) || {});
  const sups = supervisors().filter(s => s.id !== e.id);
  return `<form id="sEmpF" autocomplete="off">
    <div class="grid3"><div class="fld"><label for="eN">ناو (کوردی)</label><input id="eN" value="${esc(e.n || '')}" required></div>
    <div class="fld"><label for="eNl">ناو بە پیتی لاتینی</label><input id="eNl" dir="ltr" value="${esc(e.nl || '')}"></div>
    <div class="fld"><label for="ePh">ژمارەی مۆبایل</label><input id="ePh" dir="ltr" inputmode="tel" value="${esc(e.ph || '')}"></div>
    <div class="fld"><label for="eEm">ئیمەیڵ (بۆ ناردنی بەستەری چوونەژوورەوە)</label><input id="eEm" dir="ltr" type="email" value="${esc(e.em || '')}"></div></div>
    <h4>پۆست و دەوام</h4>
    <div class="grid3"><div class="fld"><label for="eD">بەش</label><select id="eD">${Z.set.depts.map(d => opt(d.id, d.n, d.id === a.d)).join('')}</select></div>
    <div class="fld"><label for="eP">پۆست</label><select id="eP">${Z.set.pos.map(p => opt(p.id, p.n, p.id === a.p)).join('')}</select></div>
    <div class="fld"><label for="eSup">سەرپەرشتیار</label><select id="eSup">${opt('', 'هیچ (بەڕێوەبەری کارگە)', !a.sup)}${opt('exec', 'بینەر (بەڕێوەبەری جێبەجێکار)', a.sup === 'exec')}${sups.map(s => opt(s.id, s.n, s.id === a.sup)).join('')}</select></div>
    <div class="fld"><label for="ePl">شوێنی کار (بۆ هاتن و ڕۆیشتن)</label><select id="ePl">${opt('', 'کارگە', !a.pl)}${(Z.set.places || []).map(x => opt(x.id, x.n, a.pl === x.id)).join('')}</select></div>
    <div class="fld"><label for="eSh">دەوام</label><select id="eSh">${Z.set.shifts.map(s => opt(s.id, `${s.n} ${LTR(s.s + '–' + s.e)}`, s.id === a.sh)).join('')}</select></div>
    <div class="fld"><label for="eLd">ڕۆژی مۆڵەت لە ساڵێکدا</label><input id="eLd" inputmode="decimal" value="${esc(a.ld ?? 20)}"><span class="hint" style="margin:0">دەوامی تەواو 20، نیو دەوام 10</span></div>
    <div class="fld"><label for="eDh">درێژی ڕۆژی کار (کاتژمێر)</label><input id="eDh" inputmode="decimal" value="${esc(a.dh ?? 8)}"></div></div>
    <label class="chk" style="margin-bottom:10px"><input type="checkbox" id="eOc"${a.oc ? ' checked' : ''}> بەپێی پێویست دێت (ڕۆژانی نەهاتن بە غیاب دانانرێن)</label>
    <label class="chk" style="margin-bottom:10px"><input type="checkbox" id="eRole"${e.role === 'sup' ? ' checked' : ''}> سەرپەرشتیارە (داواکاری و هەڵسەنگاندنی تیمەکەی دەبینێت)</label>
    <p class="hint" id="eRoleH" style="margin:-6px 0 10px" hidden>پۆستی «${esc(posN('super'))}» هەڵبژێردراوە، بۆیە ئەم کەسە سەرپەرشتیارە.</p>
    ${isNew ? '' : `<div class="fld" id="eFromW" hidden><label for="eFrom">ئەم گۆڕانکارییەی پۆست/دەوام لە بەرواری</label><input type="date" id="eFrom" value="${today()}"><span class="hint" style="margin:0">لەم بەروارەوە بە پێوەرەکانی پۆستی نوێ هەڵدەسەنگێندرێت و لە مێژوودا تۆمار دەکرێت.</span></div>`}
    <h4>خزمەت و گرێبەست</h4>
    <div class="grid3"><div class="fld"><label for="eHire">بەرواری دامەزراندن</label><input type="date" id="eHire" value="${esc(e.hire || '')}"></div>
    <div class="fld"><label for="eSvc">یان ساڵانی خزمەت</label><input id="eSvc" inputmode="decimal" value="${esc(e.svc || '')}" placeholder="بۆ کارمەندە کۆنەکان"></div>
    <div class="fld"><label for="eCend">کۆتایی گرێبەست</label><input type="date" id="eCend" value="${esc(e.cend || '')}"></div>
    ${isNew ? `<div class="fld"><label for="eStart">دەستپێکی کار لەم سیستەمەدا</label><input type="date" id="eStart" value="${esc(Z.set.leave.start || today())}"></div>` : ''}</div>
    <p class="hint">مۆڵەت 3 مانگ دوای بەرواری دامەزراندن دەست بە کۆبوونەوە دەکات. کارمەندی کۆن کە تەنها ساڵانی خزمەتی هەیە، ڕاستەوخۆ دەست پێدەکات.</p>
    <div class="fld"><label>شارەزایی لە بەشەکانی تر (بۆ جێگرتنەوە)</label><div class="chk2">${Z.set.depts.map(d => `<label><input type="checkbox" class="eSk" value="${esc(d.id)}"${(e.skills || []).includes(d.id) ? ' checked' : ''}> ${esc(d.n)}</label>`).join('')}</div></div>
  </form>`;
}
/* one place of work in the settings */
const plRow = x => `<div class="box plrow" data-pl="${esc(x.id)}"><div class="grid3"><div class="fld"><label>ناو</label><input class="plN" value="${esc(x.n || '')}" placeholder="بۆ نموونە بازاڕی هەڵەبجە"></div><div class="fld"><label>شوێن (بەستەری Google Maps یان پانی و درێژی)</label><input class="plLoc" dir="ltr" value="${x.lat != null ? esc(x.lat + ', ' + x.lng) : ''}"></div><div class="fld"><label>نیوەتیرە (مەتر)</label><input class="plR" inputmode="numeric" value="${esc(x.r ?? 100)}"></div></div><div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-a="plHere:${esc(x.id)}">شوێنی ئێستام</button>${x.lat != null ? `<a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${encodeURIComponent(x.lat + ',' + x.lng)}">بینین لەسەر نەخشە</a>` : ''}<button type="button" class="btn sm" data-a="rmRow">لابردن</button></div><p class="hint plMsg" style="margin:6px 0 0">${x.lat == null && x.n ? '⚠ شوێنەکەی هێشتا دیاری نەکراوە' : ''}</p></div>`;

/* what changed between two assignments, in words */
function asgDiff(p, x) {
  const ch = [], sn = id => id ? nameOf(id) : 'بەڕێوەبەری کارگە';
  if (p.p !== x.p) ch.push(`${posN(p.p)} ← ${posN(x.p)}`);
  if (p.d !== x.d) ch.push(`بەش: ${deptN(p.d)} ← ${deptN(x.d)}`);
  if ((p.sup || '') !== (x.sup || '')) ch.push(`سەرپەرشتیار: ${sn(p.sup)} ← ${sn(x.sup)}`);
  if ((p.pl || '') !== (x.pl || '')) ch.push(`شوێنی کار: ${C.placeOf(Z.set, p.pl).n} ← ${C.placeOf(Z.set, x.pl).n}`);
  if (p.sh !== x.sh) ch.push(`دەوام: ${C.shiftOf(Z.set, p.sh).n} ← ${C.shiftOf(Z.set, x.sh).n}`);
  if (+p.ld !== +x.ld || +p.dh !== +x.dh) ch.push(`مۆڵەت ${p.ld}/${p.dh}ک ← ${x.ld}/${x.dh}ک`);
  if (!!p.oc !== !!x.oc) ch.push(x.oc ? 'بەپێی پێویست' : 'دەوامی ڕێک');
  return ch;
}
function empHistHTML(e) {
  const h = (e.hist || []).slice().sort((x, y) => x.f < y.f ? -1 : 1);
  return `<ul class="hist">${h.map((x, i) => {
    if (x.off) return `<li><b>کۆتایی خزمەت</b> · دوایین ڕۆژ ${fmtD(C.addDays(x.f, -1))}${x.why ? `<br><small>${esc(x.why)}</small>` : ''}</li>`;
    const p = h[i - 1] && !h[i - 1].off ? h[i - 1] : null, ch = p ? asgDiff(p, x) : [`دەستپێکردن: ${posN(x.p)} · ${deptN(x.d)}`];
    return `<li>${esc(ch.join(' · ') || 'گەڕانەوە بۆ کار')}<br><small>لە ${fmtD(x.f)}${x.by ? '' : ''}</small></li>`;
  }).reverse().join('')}</ul>`;
}
function openEmp(id) {
  const e = E(id); if (!e) return;
  const cur = C.asg(e, today()), u = userOfEmp(id);
  const bal = balOf(id);
  const info = kv([['بەش', esc(deptN((cur || {}).d))], ['پۆست', esc(posN((cur || {}).p))], ['سەرپەرشتیار', esc(cur && cur.sup ? nameOf(cur.sup) : 'بەڕێوەبەری کارگە')], ['دەوام', esc(shN((cur || {}).sh))],
    ['دامەزراندن', e.hire ? fmtD(e.hire) : e.svc ? `${esc(e.svc)} ساڵ خزمەت` : '–'], ['کۆتایی گرێبەست', e.cend ? fmtD(e.cend) : '–'], ['هەژمار', u ? `${ROLE_N[u[1].role] || ''}${u[1].on ? '' : ' (داخراو)'}` : 'نییە'],
    bal ? ['باڵانسی مۆڵەت', `<span class="${bal.total < 0 ? 'short-txt' : ''}">${esc(C.durTxt(bal.total, (cur || {}).dh || 8, {hrs: true}))}</span>`] : null]);
  const extra = (MOD.empParts || []).map(f => { try { return f(id); } catch (er) { return ''; } }).join('');
  if (!isOwn()) { openView('emp:' + id, e.n, info + '<h4>مێژووی پۆست</h4>' + empHistHTML(e) + extra); return; }
  const foot = `<button class="btn pri" data-a="empSave:${esc(id)}">پاشەکەوتکردن</button>${cur ? `<button class="btn warn" data-a="empEnd:${esc(id)}">کۆتایی خزمەت</button>` : `<button class="btn" data-a="empBack:${esc(id)}">دامەزراندنەوە</button>`}${!u && e.em ? `<button class="btn" data-a="invite:${esc(id)}">ناردنی بەستەری چوونەژوورەوە</button>` : ''}<button class="btn" data-a="empFile:${esc(id)}">فایلی تەواو</button><button class="btn" data-close>داخستن</button>`;
  openForm('emp:' + id, e.n, info + empFormHTML(e, false) + '<h4>مێژووی پۆست</h4>' + empHistHTML(e) + extra, foot);
  wireEmpForm();
  const f = $('#sEmpF'); const watchA = () => { const a2 = C.asg(e, today()) || {}; const ch = ['eD', 'eP', 'eSup', 'ePl', 'eSh', 'eLd', 'eDh'].some(k => String($('#' + k).value) !== String({eD: a2.d, eP: a2.p, eSup: a2.sup || '', ePl: a2.pl || '', eSh: a2.sh, eLd: a2.ld, eDh: a2.dh}[k])) || $('#eOc').checked !== !!a2.oc; $('#eFromW').hidden = !ch; };
  f.addEventListener('input', watchA); f.addEventListener('change', watchA);
}
function wireEmpForm() {
  const p = $('#eP'), cb = $('#eRole'), h = $('#eRoleH'); if (!p || !cb) return;
  const was = cb.checked;
  const fix = () => { const s = p.value === 'super'; cb.checked = s || (cb.disabled ? was : cb.checked); cb.disabled = s; if (h) h.hidden = !s; };
  p.addEventListener('change', fix); fix();
}
function readEmpForm() {
  const v = id => $('#' + id).value.trim();
  return {n: norm(v('eN')), nl: v('eNl'), ph: v('ePh'), em: v('eEm').toLowerCase(), hire: v('eHire'), svc: v('eSvc') ? num(v('eSvc')) : '', cend: v('eCend'),
    skills: $$('.eSk').filter(x => x.checked).map(x => x.value), role: $('#eRole').checked ? 'sup' : 'emp',
    a: {d: v('eD'), p: v('eP'), sup: v('eSup'), pl: v('ePl'), sh: v('eSh'), ld: num(v('eLd')) || 0, dh: num(v('eDh')) || 8, oc: $('#eOc').checked}};
}
async function saveEmp(id) {
  if (!guardOwner()) return;
  const f = readEmpForm();
  if (!f.n) { toast('ناوی کارمەند بنووسە', true); return; }
  const isNew = !id, e = isNew ? {hist: []} : clone(E(id));
  if (!e) return;
  const nid = id || 'e' + rid(8);
  if (f.a.sup === nid) f.a.sup = '';
  /* the supervisor position makes the person a supervisor; the account (what the rules check) follows the same switch */
  const role = f.role === 'sup' || f.a.p === 'super' ? 'sup' : 'emp', wasSup = !isNew && E(id).role === 'sup';
  const out = Object.assign(e, {n: f.n, nl: f.nl, ph: f.ph, em: f.em, hire: f.hire, svc: f.svc, cend: f.cend, skills: f.skills, role});
  e.hist = e.hist || [];
  if (isNew) { const st = $('#eStart').value || today(); e.hist = [Object.assign({f: st}, f.a)]; e.on = true; e.log = [logLine('زیادکرا', posN(f.a.p))]; e.at = isoNow(); }
  else {
    const cur = C.asg(e, today());
    const changed = cur && ['d', 'p', 'sup', 'pl', 'sh', 'ld', 'dh', 'oc'].some(k => String(cur[k] ?? '') !== String(f.a[k] ?? ''));
    if (changed) {
      const from = $('#eFrom').value || today();
      const sorted = e.hist.slice().sort((x, y) => x.f < y.f ? -1 : 1), last = sorted[sorted.length - 1];
      if (last && last.f === from && !last.off) Object.assign(last, f.a);
      else if (last && from < last.f) { toast('بەرواری گۆڕانکاری دەبێت دوای دوایین گۆڕانکاری بێت (' + fmtD(last.f) + ')', true); return; }
      else e.hist.push(Object.assign({f: from}, f.a));
      e.log = [...(e.log || []), logLine(cur.p !== f.a.p ? 'پۆست گۆڕدرا' : 'گۆڕانکاری لە کار', `${asgDiff(cur, f.a).join(' · ')} لە ${fmtD(from)}`)].slice(-80);
    }
    if (wasSup !== (role === 'sup')) e.log = [...(e.log || []), logLine(role === 'sup' ? 'کرا بە سەرپەرشتیار' : 'لە سەرپەرشتیاری لابرا', '')].slice(-80);
  }
  const ua = isNew ? null : userOfEmp(nid), acc = ua && ua[1].role !== 'exec' && ua[1].role !== role ? ua : null;
  try {
    const b = batch().set('emp/' + nid, out);
    if (acc) b.update('users/' + acc[0], {role});
    await b.commit();
    Z.emps.set(nid, Object.assign(clone(out), {id: nid}));
    if (acc) Z.users.set(acc[0], Object.assign({}, acc[1], {role}));
    await syncAll();
  } catch (er) { return; }
  const left = wasSup && role === 'emp' ? people().filter(x => (A(x.id) || {}).sup === nid).length : 0;
  if (left) toast(`پاشەکەوت کرا. ئاگاداربە: ${f.n} هێشتا سەرپەرشتیاری ${left} کەسە؛ سەرپەرشتیاری نوێیان بۆ دیاری بکە.`, true);
  else toast(isNew ? `${f.n} زیادکرا` : role === 'sup' && !wasSup ? `${f.n} کرا بە سەرپەرشتیار` : 'پاشەکەوت کرا');
  closeDr(); paint(true);
}
/* the directory of names everyone can read, the team lists the rules check, and the deputies */
async function syncAll() {
  if (Z.role !== 'owner') return;
  const b = batch(), t = today(), now = Date.now();
  const dir = {};
  for (const e of Z.emps.values()) { const a = C.asg(e, t) || C.asg(e, lastDay(e)) || {}; dir[e.id] = {n: e.n, nl: e.nl || '', d: a.d || '', p: a.p || '', sup: a.sup || '', on: !!C.asg(e, t), oc: !!a.oc}; }
  if (JSON.stringify(dir) !== JSON.stringify(Z.dir)) b.set('meta/dir', {e: dir});
  for (const [uid, u] of Z.users) {
    if (!u.emp) {
      const tm = u.role === 'exec' ? people().filter(x => (A(x.id) || {}).sup === 'exec').map(x => x.id).sort() : [], ch = {};
      if (JSON.stringify(u.team || []) !== JSON.stringify(tm)) ch.team = tm;
      if ((u.dteam || []).length) ch.dteam = [];
      if (Object.keys(ch).length) b.update('users/' + uid, ch);
      continue;
    }
    const e = E(u.emp), on = !!(e && C.asg(e, t)) && u.on !== false;
    const want = u.role === 'exec' || !e ? u.role : e.role === 'sup' ? 'sup' : 'emp';
    const tm = want === 'sup' ? people().filter(x => (A(x.id) || {}).sup === u.emp).map(x => x.id).sort() : [];
    let dteam = [], df = null, dt = null;
    for (const s of people()) { if (s.dep === u.emp && s.away && s.away.f && s.away.t && C.dayStart(C.addDays(s.away.t, 1)) > now) { dteam.push(...people().filter(x => (A(x.id) || {}).sup === s.id && x.id !== u.emp).map(x => x.id)); df = C.dayStart(s.away.f); dt = C.dayStart(C.addDays(s.away.t, 1)); } }
    dteam = [...new Set(dteam)].sort();
    const ch = {};
    if (u.role !== want) ch.role = want;
    if (JSON.stringify(u.team || []) !== JSON.stringify(tm)) ch.team = tm;
    if (JSON.stringify(u.dteam || []) !== JSON.stringify(dteam)) ch.dteam = dteam;
    if ((u.df || null) !== df) ch.df = df == null ? null : TSAT(df);
    if ((u.dt || null) !== dt) ch.dt = dt == null ? null : TSAT(dt);
    if (u.on !== false && !on && e) ch.on = false;
    if (Object.keys(ch).length) b.update('users/' + uid, ch);
  }
  if (b.size) await b.commit();
}
function openNewEmp() {
  if (!guardOwner()) return;
  openForm('empnew', 'کارمەندی نوێ', empFormHTML({}, true), '<button class="btn pri" data-a="empSave:">زیادکردن</button><button class="btn" data-close>پاشگەزبوونەوە</button>');
  wireEmpForm();
}
async function endService(id) {
  if (!guardOwner()) return;
  const e = E(id); if (!e) return;
  const r = await ask(`کۆتایی خزمەتی ${e.n}`, `<p class="hint">هەژمارەکەی ڕاستەوخۆ دادەخرێت و هەموو تۆمارەکانی دەمێنن. ڕاپۆرتی کۆتایی خزمەت لە «فایلی تەواو» دەردەچێت.</p><div class="fld"><label for="mLast">دوایین ڕۆژی کار</label><input type="date" id="mLast" value="${today()}"></div><div class="fld"><label for="mWhy">هۆکار</label><input id="mWhy" placeholder="بۆ نموونە: کۆتایی گرێبەست، دەستلەکارکێشانەوە"></div>`, 'کۆتایی خزمەت', {cls: 'warn', collect: m => ({last: $('#mLast', m).value || today(), why: $('#mWhy', m).value.trim()})});
  if (!r) return;
  const x = clone(e), f = C.addDays(r.last, 1);
  x.hist = [...(x.hist || []).filter(h => h.f < f), {f, off: true, why: r.why}];
  const bal = balOf(id, r.last);
  x.arch = {at: isoNow(), by: Z.uid, last: r.last, why: r.why, bal: bal ? bal.total : 0};
  x.log = [...(x.log || []), logLine('کۆتایی خزمەت', `${fmtD(r.last)} · ${r.why}`)].slice(-80);
  const b = batch().set('emp/' + id, x);
  const u = userOfEmp(id); if (u) b.update('users/' + u[0], {on: false});
  try { await b.commit(); Z.emps.set(id, Object.assign(x, {id})); await syncAll(); } catch (er) { return; }
  toast(`${e.n} چووە ئەرشیفەوە`); closeDr(); paint(true);
}
async function reHire(id) {
  if (!guardOwner()) return;
  const e = E(id); if (!e) return;
  const r = await ask(`دامەزراندنەوەی ${e.n}`, `<div class="fld"><label for="mD">لە بەرواری</label><input type="date" id="mD" value="${today()}"></div><p class="hint">تۆمارە کۆنەکانی دەمێنن؛ پۆست و دەوامەکەی پێشووی بۆ دادەنرێتەوە و دواتر دەتوانیت بیگۆڕیت.</p>`, 'دامەزراندنەوە', {collect: m => $('#mD', m).value || today()});
  if (!r) return;
  const x = clone(e), prev = C.asg(e, lastDay(e)) || {};
  const neu = Object.assign({}, prev, {f: r}); delete neu.off; delete neu.why;
  x.hist = [...(x.hist || []).filter(h => h.f < r), neu];
  x.log = [...(x.log || []), logLine('دامەزراندنەوە', fmtD(r))].slice(-80); delete x.arch;
  const b = batch().set('emp/' + id, x);
  const u = userOfEmp(id); if (u) b.update('users/' + u[0], {on: true});
  try { await b.commit(); Z.emps.set(id, Object.assign(x, {id})); await syncAll(); } catch (er) { return; }
  toast(`${e.n} گەڕایەوە`); closeDr(); paint(true);
}

/* ---------- accounts: approval, linking to a person, phone binding ---------- */
/* someone who signs up in this app asks for access with a record of their own (on: false, req: true); the owner approves it here */
const isPending = u => !!(u && u.req && !u.by);
function acct(uid) {
  const raw = Z.users.get(uid) || null, p = raw ? {name: raw.n || '', email: raw.em || ''} : null;
  return isPending(raw) ? {u: null, p} : {u: raw, p};
}
function pendingAccounts() {
  return [...Z.users.entries()].filter(([uid, u]) => uid !== Z.uid && isPending(u)).map(([uid, u]) => ({uid, name: u.n || '', email: u.em || ''})).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ckb'));
}
function accountsHTML() {
  const pend = pendingAccounts(), users = [...Z.users.entries()].filter(([, u]) => !isPending(u)).sort((a, b) => (a[1].n || '').localeCompare(b[1].n || '', 'ckb'));
  const devReq = users.filter(([, u]) => u.devReq);
  let h = `<p class="hint">هەر کارمەندێک لەسەر مۆبایلی خۆی بە ئیمەیڵ و وشەی نهێنی هەژمار دروست دەکات. لێرە پەسەندی دەکەیت و بە ناوەکەی لە لیستی کارمەندان دەیبەستیتەوە. پێش پەسەندکردن هیچ داتایەک نابینێت. بینەر هەژمار دروست دەکات و تۆ دەسەڵاتی «بەڕێوەبەری جێبەجێکار»ی پێ دەدەیت.</p>`;
  h += `<div class="box"><h3>چاوەڕێی پەسەندکردن <small style="color:var(--mut);font-size:14px">(${pend.length})</small></h3>${pend.length ? `<div class="list2">${pend.map(p => `<div class="rq"><div class="r1"><b>${esc(p.name || '—')}</b><span class="tag" dir="ltr">${esc(p.email || '')}</span></div><div class="acts"><button class="btn sm pri" data-a="accOk:${esc(p.uid)}">پەسەندکردن</button><button class="btn sm" data-a="accNo:${esc(p.uid)}">ڕەتکردنەوە</button></div></div>`).join('')}</div>` : '<p class="hint">هیچ هەژمارێکی نوێ چاوەڕێ ناکات.</p>'}</div>`;
  if (devReq.length) h += `<div class="box"><h3>داواکاری گۆڕینی مۆبایل</h3><div class="list2">${devReq.map(([uid, u]) => `<div class="rq"><div class="r1"><b>${esc(u.n || nameOf(u.emp))}</b><span class="tag w">مۆبایلی نوێ</span></div><p class="hint" style="margin:0">ئەگەر خۆی مۆبایلەکەی گۆڕیوە پەسەندی بکە؛ ئەگەر نا، ڕەتی بکەرەوە.</p><div class="acts"><button class="btn sm pri" data-a="devOk:${esc(uid)}">پەسەندکردنی مۆبایلی نوێ</button><button class="btn sm" data-a="devNo:${esc(uid)}">ڕەتکردنەوە</button></div></div>`).join('')}</div></div>`;
  h += `<div class="box"><h3>هەژمارە پەسەندکراوەکان <small style="color:var(--mut);font-size:14px">(${users.length})</small></h3>${users.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>ناو</th><th>دەسەڵات</th><th>کارمەند</th><th>مۆبایل</th><th></th></tr></thead><tbody>${users.map(([uid, u]) => `<tr><td>${esc(u.n || '—')}<br><small dir="ltr" style="color:var(--mut)">${esc(u.em || '')}</small></td><td>${pill(ROLE_N[u.role] || u.role, u.on ? 'done' : 'new')}${u.on ? '' : ' <span class="tag r">داخراو</span>'}${(u.team || []).length ? `<br><small>تیم: ${u.team.length} کەس</small>` : ''}</td><td>${u.emp ? esc(nameOf(u.emp)) : '–'}</td><td>${u.dev ? '<span class="tag g">تۆمارکراو</span>' : '<span class="tag">هێشتا نا</span>'}${u.devReq ? ' <span class="tag w">داوای گۆڕین</span>' : ''}</td><td><button class="btn sm" data-a="accEdit:${esc(uid)}">گۆڕین</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">هێشتا هیچ هەژمارێک پەسەند نەکراوە.</p>'}</div>`;
  return h;
}
function accFormHTML(uid, u, p) {
  const free = people().filter(e => !userOfEmp(e.id) || (u && u.emp === e.id));
  const guess = !u && p ? free.find(e => norm(e.n) && norm(p.name || '').includes(norm(e.n))) : null;
  const sel = u ? u.emp || '' : guess ? guess.id : '';
  const r0 = u ? u.role : sel && supE(sel) ? 'sup' : 'emp';
  return `<div class="infobox">${esc((u && u.n) || (p && p.name) || '')} · <span dir="ltr">${esc((u && u.em) || (p && p.email) || '')}</span></div>
    <div class="fld"><label for="aRole">دەسەڵات لە بەشی کارمەندان</label><select id="aRole">${opt('emp', 'کارمەند', r0 === 'emp')}${opt('sup', 'سەرپەرشتیار', r0 === 'sup')}${opt('exec', 'بەڕێوەبەری جێبەجێکار (بینەر) — هەموو شتێک دەبینێت، هیچ ناگۆڕێت', r0 === 'exec')}</select></div>
    <div class="fld" id="aEmpW"><label for="aEmp">ئەم هەژمارە هی کام کارمەندە؟</label><select id="aEmp">${opt('', '— کارمەندێکی نوێ زیاد بکە —', !sel)}${free.map(e => opt(e.id, `${e.n} · ${posN((A(e.id) || {}).p)}`, e.id === sel)).join('')}</select><span class="hint" style="margin:0">ئەگەر ناوەکەی لە لیستدا نییە، «کارمەندێکی نوێ» هەڵبژێرە؛ دواتر زانیارییەکانی لە لیستی کارمەندان تەواو دەکەیت.</span></div>
    ${u ? `<label class="chk" style="margin:10px 0"><input type="checkbox" id="aOn"${u.on ? ' checked' : ''}> هەژمارەکە چالاکە</label>${u.dev ? '<button type="button" class="btn sm" data-a="devReset:' + esc(uid) + '">سڕینەوەی مۆبایلی تۆمارکراو</button><p class="hint">دوای سڕینەوە، یەکەم «هاتن» لە هەر مۆبایلێک ئەو مۆبایلە تۆمار دەکات.</p>' : ''}` : ''}`;
}
function openAcc(uid, edit) {
  if (!guardOwner()) return;
  const {u, p} = acct(uid);
  openForm('acc:' + uid, edit ? 'گۆڕینی هەژمار' : 'پەسەندکردنی هەژمار', accFormHTML(uid, u, p), `<button class="btn pri" data-a="accSave:${esc(uid)}">${edit ? 'پاشەکەوتکردن' : 'پەسەندکردن'}</button><button class="btn" data-close>پاشگەزبوونەوە</button>`);
  const sync = () => { $('#aEmpW').hidden = $('#aRole').value === 'exec'; }; sync();
  $('#aRole').addEventListener('change', sync);
  $('#aEmp').addEventListener('change', () => { const r = $('#aRole'), id = $('#aEmp').value; if (r.value !== 'exec' && id) r.value = supE(id) ? 'sup' : 'emp'; });
}
async function saveAcc(uid) {
  if (!guardOwner()) return;
  const a = acct(uid), u = a.u, p = a.p || {};
  const role = $('#aRole').value; let emp = role === 'exec' ? '' : $('#aEmp').value;
  const b = batch();
  if (role !== 'exec' && !emp) {
    emp = 'e' + rid(8);
    const e = {n: norm(p.name || (u && u.n) || 'کارمەندی نوێ'), nl: '', em: (p.email || '').toLowerCase(), hist: [{f: today(), d: Z.set.depts[0].id, p: role === 'sup' ? 'super' : Z.set.pos[0].id, sup: '', sh: Z.set.shifts[0].id, ld: Z.set.leave.defDays, dh: Z.set.leave.defHours, oc: false}], on: true, role, uid, at: isoNow(), log: [logLine('زیادکرا لە کاتی پەسەندکردنی هەژمار', '')]};
    b.set('emp/' + emp, e); Z.emps.set(emp, Object.assign(clone(e), {id: emp}));
  } else if (emp) {
    b.update('emp/' + emp, {uid, role: role === 'sup' ? 'sup' : 'emp'});
    const old = u && u.emp && u.emp !== emp ? u.emp : '';
    if (old && E(old)) b.update('emp/' + old, {uid: ''});
  }
  const doc = {emp, role, req: false, on: u ? $('#aOn').checked : true, n: (u && u.n) || p.name || '', em: (u && u.em) || (p.email || '').toLowerCase(), at: u ? u.at || isoNow() : isoNow(), by: Z.uid};
  if (!u) Object.assign(doc, {team: [], dteam: [], dev: ''});
  b.set('users/' + uid, doc, true);
  try { await b.commit(); Z.users.set(uid, Object.assign({}, u || {}, doc)); if (emp && E(emp)) { const e = E(emp); e.uid = uid; e.role = role === 'sup' ? 'sup' : 'emp'; } await syncAll(); } catch (er) { return; }
  toast(u ? 'پاشەکەوت کرا' : 'هەژمارەکە پەسەند کرا'); closeDr(); paint(true);
}
async function accNo(uid) {
  if (!guardOwner()) return;
  const {p} = acct(uid);
  const ok = await ask('ڕەتکردنەوەی داواکاری؟', `<p>داواکاری <b>${esc((p && p.name) || '')}</b> لادەبرێت. ئەگەر دووبارە بچێتە ژوورەوە، داواکارییەکی نوێ دەنێرێت.</p>`, 'ڕەتکردنەوە', {cls: 'warn'});
  if (!ok) return;
  try { await del('users/' + uid); Z.users.delete(uid); toast('ڕەتکرایەوە'); paint(true); } catch (e) {}
}
async function devDecision(uid, ok) {
  if (!guardOwner()) return;
  const u = Z.users.get(uid); if (!u) return;
  await upd('users/' + uid, ok ? {dev: u.devReq, devReq: ''} : {devReq: ''});
  toast(ok ? 'مۆبایلی نوێ پەسەند کرا' : 'داواکارییەکە ڕەتکرایەوە');
}
async function devReset(uid) {
  if (!guardOwner()) return;
  const ok = await ask('سڕینەوەی مۆبایلی تۆمارکراو؟', '<p>یەکەم «هاتن» دوای ئەمە، ئەو مۆبایلە تۆمار دەکات.</p>', 'سڕینەوە', {cls: 'warn'});
  if (!ok) return;
  await upd('users/' + uid, {dev: '', devReq: ''}); toast('سڕایەوە'); closeDr();
}
/* add someone straight from the computer: the account is created with a random password nobody sees, then a reset link goes to their email */
async function invite(id) {
  if (!guardOwner()) return;
  const e = E(id); if (!e || !e.em) { toast('سەرەتا ئیمەیڵی کارمەندەکە بنووسە و پاشەکەوتی بکە', true); return; }
  if (!live()) { toast('لە دۆخی تاقیکردنەوەی ناوخۆییدا ناکرێت', true); return; }
  const ok = await ask('ناردنی بەستەری چوونەژوورەوە', `<p>هەژمارێک بۆ <b>${esc(e.n)}</b> بە ئیمەیڵی <span dir="ltr">${esc(e.em)}</span> دروست دەکرێت و بەستەرێکی دانانی وشەی نهێنی بۆ ئیمەیڵەکەی دەنێردرێت. وشەی نهێنی تەنها خۆی دایدەنێت.</p>`, 'ناردن');
  if (!ok) return;
  let app2 = null;
  try {
    app2 = firebase.initializeApp(Z.K.store.app.options, 'invite-' + Date.now());
    const a2 = app2.auth(); a2.setPersistence(firebase.auth.Auth.Persistence.NONE).catch(() => {});
    const pw = rid(24) + 'A9!';
    const cred = await a2.createUserWithEmailAndPassword(e.em, pw);
    const nu = cred.user.uid;
    await a2.sendPasswordResetEmail(e.em);
    await a2.signOut();
    const b = batch().set('users/' + nu, {emp: id, role: e.role === 'sup' ? 'sup' : 'emp', on: true, n: e.n, em: e.em, team: [], dteam: [], dev: '', at: isoNow(), by: Z.uid}).update('emp/' + id, {uid: nu});
    await b.commit();
    Z.users.set(nu, {emp: id, role: e.role === 'sup' ? 'sup' : 'emp', on: true, n: e.n, em: e.em}); e.uid = nu;
    await syncAll();
    toast('بەستەرەکە نێردرا بۆ ' + e.em); closeDr();
  } catch (er) {
    const c = er && er.code;
    toast(c === 'auth/email-already-in-use' ? 'ئەم ئیمەیڵە پێشتر هەژماری هەیە: لە «چاوەڕێی پەسەندکردن» پەسەندی بکە' : c === 'auth/invalid-email' ? 'ئیمەیڵەکە دروست نییە' : 'نەنێردرا: ' + (c || er.message), true);
  } finally { if (app2) app2.delete().catch(() => {}); }
}

/* ---------- settings ---------- */
function viewSet() {
  if (!isOwn()) return empty('ڕێکخستنەکان تەنها بۆ بەڕێوەبەری کارگەیە.');
  const s = Z.set, t = curTab('set', 'org');
  let h = `<div class="shead"><h2>ڕێکخستنەکانی کارمەندان</h2></div>` + tabs('set', [['org', 'بەش، پۆست و دەوام'], ['time', 'پشوو و ئامادەبوون'], ['leave', 'مۆڵەت'], ['tpl', 'پێوەرەکانی هەڵسەنگاندن'], ['other', 'گشتی'], ['data', 'باکئەپ']]);
  if (t === 'org') h += `
  <div class="box"><h3>بەشەکان</h3><p class="hint">ناوی بەشەکانی کارگە. بەشێک کە کارمەندی تێدایە مەسڕەوە، ناوەکەی بگۆڕە.</p><div id="stDepts">${s.depts.map(d => `<div class="rowx" data-id="${esc(d.id)}"><input class="sdN" value="${esc(d.n)}" aria-label="ناوی بەش"><button type="button" class="xb" data-a="rmRow" aria-label="لابردن">×</button></div>`).join('')}</div><button type="button" class="btn sm" data-a="addDept">+ بەشی نوێ</button> <button type="button" class="btn sm pri" data-a="saveDepts">پاشەکەوتکردنی بەشەکان</button></div>
  <div class="box"><h3>پۆستەکان</h3><p class="hint">هەر پۆستێک قاڵبی پێوەری هەڵسەنگاندنی خۆی هەیە (لە بەشی «پێوەرەکانی هەڵسەنگاندن» دەگۆڕدرێت). پۆستی نوێ دەتوانێت لە قاڵبێکی ئێستاوە کۆپی بکرێت.</p><div id="stPos">${s.pos.map(p => `<div class="rowx" data-id="${esc(p.id)}"><input class="spN" value="${esc(p.n)}" aria-label="ناوی پۆست"><button type="button" class="xb" data-a="rmRow" aria-label="لابردن">×</button></div>`).join('')}</div><button type="button" class="btn sm" data-a="addPos">+ پۆستی نوێ</button> <button type="button" class="btn sm pri" data-a="savePos">پاشەکەوتکردنی پۆستەکان</button></div>
  <div class="box"><h3>دەوامەکان</h3><p class="hint">کاتی دەستپێک و کۆتایی، دەستپێکی پشوو و درێژی پشوو (خولەک). دواکەوتن، ڕۆیشتنی زوو و کاتی زیادە/کەم بەپێی دەوامی هەر کەسێک دەژمێردرێت.</p>
    <div class="rowx c3" style="font-size:13px;color:var(--mut)"><span class="wide">ناو</span><span>دەستپێک</span><span>کۆتایی</span><span>پشوو</span><span>خولەک</span><span></span></div>
    <div id="stSh">${s.shifts.map(x => `<div class="rowx c3" data-id="${esc(x.id)}"><input class="wide shN" value="${esc(x.n)}" aria-label="ناوی دەوام"><input type="time" class="shS" value="${esc(x.s)}" aria-label="دەستپێک"><input type="time" class="shE" value="${esc(x.e)}" aria-label="کۆتایی"><input type="time" class="shB" value="${esc(x.bs || '')}" aria-label="دەستپێکی پشوو"><input class="shM" inputmode="numeric" value="${esc(x.bm || 0)}" aria-label="خولەکی پشوو"><button type="button" class="xb" data-a="rmRow" aria-label="لابردن">×</button></div>`).join('')}</div>
    <button type="button" class="btn sm" data-a="addShift">+ دەوامی نوێ</button> <button type="button" class="btn sm pri" data-a="saveShifts">پاشەکەوتکردنی دەوامەکان</button></div>`;
  else if (t === 'time') h += `
  <div class="box"><h3>پشووی هەفتانە</h3><div class="chk2" id="stWo">${[6, 0, 1, 2, 3, 4, 5].map(d => `<label><input type="checkbox" value="${d}"${s.weekOff.includes(d) ? ' checked' : ''}> ${C.DAYS[d]}</label>`).join('')}</div></div>
  <div class="box"><h3>پشووە فەرمییەکان</h3><p class="hint">کار لە پشووی فەرمیدا وەک کاتی زیادە دەژمێردرێت (ئۆڤەرتایم یان ڕۆژی قەرەبوو، بە بڕیاری تۆ).</p><div id="stHol">${s.hol.slice().sort((a, b) => a.d < b.d ? -1 : 1).map(x => `<div class="rowx c2"><input type="date" class="hD" value="${esc(x.d)}" aria-label="بەروار"><input class="hN" value="${esc(x.n)}" aria-label="ناو"><button type="button" class="xb" data-a="rmRow" aria-label="لابردن">×</button></div>`).join('')}</div><button type="button" class="btn sm" data-a="addHol">+ پشووی فەرمی</button></div>
  <div class="box"><h3>شوێنی کارگە بۆ تۆمارکردنی هاتن و ڕۆیشتن</h3><p class="hint">شوێن تەنها لە ساتی داگرتنی دوگمەکەدا دەپشکنرێت، بەبێ شوێنکەوتنی بەردەوام. لە دەرەوەی بازنەکە، تۆمارەکە بە نیشانەی ⚠ «دەرەوەی شوێن» دەچێت بۆ سەرپەرشتیار.</p>
    <div class="grid3"><div class="fld"><label for="gLat">Latitude</label><input id="gLat" dir="ltr" value="${esc(s.geo.lat ?? '')}"></div><div class="fld"><label for="gLng">Longitude</label><input id="gLng" dir="ltr" value="${esc(s.geo.lng ?? '')}"></div><div class="fld"><label for="gR">نیوەتیرە (مەتر)</label><input id="gR" inputmode="numeric" value="${esc(s.geo.r ?? 150)}"></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-a="geoHere">شوێنی کارگە لێرەوە دیاری بکە</button>${s.geo.lat != null ? `<a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps?q=${encodeURIComponent(s.geo.lat + ',' + s.geo.lng)}">بینین لەسەر نەخشە</a>` : ''}</div><p class="hint" id="geoMsg"></p></div>
  <div class="box"><h3>شوێنەکانی تری کار (لق)</h3><p class="hint">بۆ کارمەندێک کە لە دەرەوەی کارگە کار دەکات (بۆ نموونە دوکانێک). لە فایلی کارمەندەکەدا «شوێنی کار» هەڵبژێرە. شوێن: بەستەری Google Maps یان «35.17, 45.98» دابنێ، یان کاتێک لەوێیت «شوێنی ئێستام» دابگرە.</p>
    <div id="stPl">${(s.places || []).map(x => plRow(x)).join('')}</div><button type="button" class="btn sm" data-a="addPlace">+ شوێنی کار</button></div>
  <div class="box"><h3>دواکەوتن و لەبیرچوونی ڕۆیشتن</h3><div class="grid3"><div class="fld"><label for="pA">تا چەند خولەک دواکەوتن = 4</label><input id="pA" inputmode="numeric" value="${s.punct[0]}"></div><div class="fld"><label for="pB">تا چەند خولەک = 3</label><input id="pB" inputmode="numeric" value="${s.punct[1]}"></div><div class="fld"><label for="pC">تا چەند خولەک = 2 (زیاتر = 1)</label><input id="pC" inputmode="numeric" value="${s.punct[2]}"></div>
    <div class="fld"><label for="fA">«ڕۆیشتن تۆمار نەکراوە» چەند خولەک دوای کۆتایی دەوام دەردەکەوێت</label><input id="fA" inputmode="numeric" value="${s.forgotAfter}"></div></div><p class="hint">لە کاتی خۆی = 5 · نەهاتن بێ مۆڵەت = 0 · ڕۆیشتنی زوو بێ مۆڵەت = 1.</p></div>
  <button class="btn pri" data-a="saveTime">پاشەکەوتکردن</button>`;
  else if (t === 'leave') { const L = s.leave; h += `
  <div class="box"><h3>ڕێسای باڵانسی مۆڵەت</h3><div class="grid3">
    <div class="fld"><label for="lDays">ڕۆژی مۆڵەتی ساڵانە (دەوامی تەواو)</label><input id="lDays" inputmode="decimal" value="${esc(L.defDays)}"></div>
    <div class="fld"><label for="lHours">درێژی ڕۆژی کار (کاتژمێر)</label><input id="lHours" inputmode="decimal" value="${esc(L.defHours)}"></div>
    <div class="fld"><label for="lProb">چەند مانگ دوای دامەزراندن مۆڵەت دەست پێدەکات</label><input id="lProb" inputmode="numeric" value="${esc(L.probM)}"></div>
    <div class="fld"><label for="lStart">ئەپەکە لەم بەروارەوە مۆڵەت دەژمێرێت</label><input type="date" id="lStart" value="${esc(L.start || '')}"></div>
    <div class="fld"><label for="lRes">کۆتایی ماوەکان (سفرکردنەوە)، مانگ-ڕۆژ</label><input id="lRes" dir="ltr" value="${esc((L.resets || []).join(', '))}"></div>
    <div class="fld"><label for="lMode">مۆڵەت کەی زیاد دەکرێت</label><select id="lMode"><option value="period"${(L.mode || 'period') === 'period' ? ' selected' : ''}>هەمووی لە یەکەم ڕۆژی ماوەکەدا</option><option value="month"${L.mode === 'month' ? ' selected' : ''}>بەشی هەر مانگێک لە یەکەمی مانگدا</option></select></div></div>
    <p class="hint">«هەمووی لە یەکەم ڕۆژی ماوەکەدا»: لە 1ی کانوونی دووەم و 1ی تەممووز هەموو مۆڵەتی ئەو شەش مانگە دادەنرێت (ڕۆژی ساڵانە ÷ 2؛ بۆ 20 ڕۆژ = 10 ڕۆژ)، و کارمەندێک کە دواتر دەست پێدەکات بەشی مانگە ماوەکانی وەردەگرێت. «بەشی هەر مانگێک»: ڕۆژی ساڵانە × کاتژمێری ڕۆژ ÷ 12 لە یەکەمی هەر مانگێکدا. لە کۆتایی هەر ماوەیەک باڵانس دەبێتەوە سفر. ئەگەر ئەپەکە لە ناوەڕاستی ماوەیەکدا دەستی پێکرد، باڵانسی ئەو ماوەیە بە «گۆڕینی دەستی» دادەنرێت.</p></div>
  <div class="box"><h3>ماوەی داواکردنی پێشوەختە (تەنها ئاگادارکردنەوە، ڕێگری نییە)</h3><div class="grid3">
    <div class="fld"><label for="nH">مۆڵەتی کاتژمێری: چەند ڕۆژ پێشتر</label><input id="nH" inputmode="numeric" value="${esc(L.noticeHour)}"></div>
    <div class="fld"><label for="nS">مۆڵەتی کورت: چەند ڕۆژ پێشتر</label><input id="nS" inputmode="numeric" value="${esc(L.noticeShort)}"></div>
    <div class="fld"><label for="nSm">مۆڵەتی کورت تا چەند ڕۆژە</label><input id="nSm" inputmode="numeric" value="${esc(L.shortMax)}"></div>
    <div class="fld"><label for="nL">مۆڵەتی درێژ: چەند ڕۆژ پێشتر</label><input id="nL" inputmode="numeric" value="${esc(L.noticeLong)}"></div></div></div>
  <div class="box"><h3>جۆرەکانی مۆڵەت</h3><div class="scroll"><table class="tbl"><thead><tr><th>ناو</th><th>لە باڵانس دەبڕێت</th><th>یەکە</th><th>بەڵگە (ڕاپۆرتی پزیشکی)</th><th>ڕۆژەکان بە بڕیاری بەڕێوەبەر</th></tr></thead><tbody id="stLt">${s.ltypes.map(x => `<tr data-id="${esc(x.id)}"><td><input class="ltN" value="${esc(x.n)}" aria-label="ناو"></td><td><input type="checkbox" class="ltD"${x.ded ? ' checked' : ''} aria-label="لە باڵانس دەبڕێت"></td><td>${x.unit === 'hour' ? 'کاتژمێر' : 'ڕۆژ'}</td><td><input type="checkbox" class="ltF"${x.doc ? ' checked' : ''} aria-label="بەڵگە"></td><td><input type="checkbox" class="ltO"${x.owner ? ' checked' : ''} aria-label="بە بڕیاری بەڕێوەبەر"></td></tr>`).join('')}</tbody></table></div>
    <div class="grid3" style="margin-top:10px"><div class="fld"><label for="ltSick">مۆڵەتی نەخۆشی بە مووچە: زۆرترین ڕۆژ لە ساڵدا</label><input id="ltSick" inputmode="numeric" value="${esc((s.ltypes.find(x => x.id === 'sick') || {}).maxYear || 30)}"></div><div class="fld"><label for="ltMat">مۆڵەتی دایکایەتی (ڕۆژ)</label><input id="ltMat" inputmode="numeric" value="${esc((s.ltypes.find(x => x.id === 'maternity') || {}).fixed || 72)}"></div></div>
    <div class="fld"><label for="lRs">هۆکارە ئامادەکراوەکان (هەر یەکە لە دێڕێک)</label><textarea id="lRs">${esc(s.reasons.join('\n'))}</textarea></div></div>
  <button class="btn pri" data-a="saveLeave">پاشەکەوتکردن</button>`; }
  else if (t === 'tpl') h += (MOD.views.tplEditor ? MOD.views.tplEditor() : empty('ئامادە دەکرێت.'));
  else if (t === 'other') h += `
  <div class="box"><h3>هەڵسەنگاندن</h3><label class="chk"><input type="checkbox" id="oDaily"${s.showDaily ? ' checked' : ''}> کارمەند نمرەی ڕۆژانەی خۆی دەبینێت (ئەگەر لاببرێت، تەنها ئەنجامی مانگانە دەبینێت)</label></div>
  <div class="box"><h3>سکاڵا</h3><label class="chk"><input type="checkbox" id="oBin"${s.binarCounts ? ' checked' : ''}> بینەر ژمارە و دۆخی ئەو سکاڵایانە دەبینێت کە بۆ بەڕێوەبەری کارگە نێردراون (بەبێ ناوەڕۆک)</label></div>
  <div class="box"><h3>جێگری سەرپەرشتیاران</h3><p class="hint">کاتێک سەرپەرشتیار لە مۆڵەتدایە، داواکاری و هەڵسەنگاندنی تیمەکەی دەچێت بۆ جێگرەکەی؛ ئەگەر جێگر دیاری نەکرابێت، بۆ تۆ دێت.</p>${supervisors().length ? supervisors().map(sv => `<div class="rowx c2" data-sup="${esc(sv.id)}"><span>${esc(sv.n)}</span>${empSelect('dpS', sv.dep || '', people().filter(x => x.id !== sv.id), '— هیچ —')}<span></span></div>`).join('') : '<p class="hint">هێشتا هیچ سەرپەرشتیارێک نییە.</p>'}</div>
  <button class="btn pri" data-a="saveOther">پاشەکەوتکردن</button>`;
  else if (t === 'data') h += `
  <div class="box"><h3>باکئەپ</h3><p class="hint">هەموو داتاکانی بەشی کارمەندان (کارمەندان، هەژمارەکان، ئامادەبوون، مۆڵەت، هەڵسەنگاندن، سکاڵا و ڕێکخستنەکان) وەک یەک فایل. سکاڵاکانی بینەر بە شێوەی کۆدکراو (encrypted) دەمێنن. باکئەپی ئۆردەرەکان لە ڕێکخستنەکانی ئۆردەر دەردەچێت.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="backup">باکئەپی تەواو (JSON)</button></div>
    <details style="margin-top:12px"><summary>هێنانەوە لە باکئەپ</summary><p class="hint">تۆمارێک کە پێشتر هەبێت نوێ دەکرێتەوە. هەژماری بەڕێوەبەری کارگەی فایلەکە بە هەژماری ئێستای تۆ دەبەسترێتەوە.</p><input type="file" id="sImpF" accept=".json,application/json"><button class="btn" data-a="restore" style="margin-top:8px">هێنانەوە</button></details></div>
  ${Z.env === 'test' ? demoBox() : ''}`;
  return h;
}
/* trial copy only: sample records for trying the screens (marked demo, removable in one click) */
function demoBox() {
  return `<div class="box"><h3>داتای نموونەیی (تەنها لە وەشانی تاقیکردنەوە)</h3><p class="hint">بۆ تاقیکردنەوەی شاشەکان و ڕاپۆرتەکان: ئامادەبوون، مۆڵەت و هەڵسەنگاندنی نموونەیی بۆ ڕۆژانی ڕابردوو دروست دەکات. هەموویان نیشانەی «نموونە»یان پێوەیە و بە یەک کرتە دەسڕێنەوە؛ داتای ڕاستەقینە دەستی لێ نادرێت.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><label class="chk">ڕۆژی ڕابردوو <input id="dmDays" inputmode="numeric" value="12" style="width:70px;min-height:38px"></label><button class="btn" data-a="demoMake">دروستکردنی داتای نموونەیی</button><button class="btn warn" data-a="demoDel">سڕینەوەی هەموو داتای نموونەیی</button></div><p class="hint" id="dmMsg"></p></div>`;
}
async function demoMake() {
  if (!guardOwner() || Z.env !== 'test') return;
  const n = Math.min(40, Math.max(1, Math.round(num($('#dmDays').value) || 12)));
  const ok = await ask('داتای نموونەیی', `<p>بۆ ${n} ڕۆژی ڕابردوو تۆماری نموونەیی دروست دەکرێت (ئەوانەی پێشتر هەن نوێ دەکرێنەوە).</p>`, 'دروستکردن'); if (!ok) return;
  const total = await demoRun(n, $('#dmMsg'));
  toast(`${total} تۆماری نموونەیی دروست کرا`); needMonth(today().slice(0, 7)); paint(true);
}
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 60)); };
async function demoRun(n, msg) {
  let total = 0;
  for (let k = n; k >= 0; k -= 28) needMonth(C.addDays(today(), -k).slice(0, 7));
  needMonth(today().slice(0, 7));
  // a generator returns [path, value, phase]: phase 1 entries are merged after phase 0 is saved (an approval after its request, as the rules require)
  for (const g of MOD.demoGen) {
    try {
      const docs = await g(n);
      for (const ph of [0, 1]) {
        const part = docs.filter(x => (x[2] || 0) === ph);
        for (let i = 0; i < part.length; i += 400) { const b = batch(); part.slice(i, i + 400).forEach(([p, v]) => b.set(p, Object.assign(v, {demo: true}), ph === 1)); await b.commit(); }
        total += part.length; if (msg) msg.textContent = `${total} تۆمار…`;
      }
      await new Promise(r => setTimeout(r, 250));   // the next generator reads what this one wrote
    } catch (e) { console.error(e); }
  }
  return total;
}

/* ---------- the public demo: made-up people, everything stays in the visitor's own browser ---------- */
if (window.KEZH_DEMO) C.SREP.from = C.addDays(today(), -20);   // the demo's sample days all have the daily report
const DEMO_NAMES = {e_eman: 'ڕۆژان', e_gulan: 'تارا', e_hawre: 'ئاراس', e_hiran: 'هێڤی', e_kale: 'چنار', e_kawsar: 'ژیلا', e_mariya: 'دیلان', e_mohammed: 'کاروان',
  e_rahand: 'هێرش', e_sana: 'شادی', e_shanga: 'بەفرین', e_shima: 'نازدار', e_sumaya: 'پەری', e_vian: 'سۆز', e_yahya: 'لاوین', e_bazar: 'سۆران'};
async function demoSetup(n = 12) {
  if (!window.KEZH_DEMO || !isOwn()) return 0;
  const start = today().slice(0, 8) + '01', now = isoNow();
  const set = C.fixSettings({leave: {start}, places: [{id: 'bh', n: 'بازاڕی هەڵەبجە', lat: null, lng: null, r: 100}]});
  const T = C.seedTemplates(start), b = batch();
  b.set('meta/settings', set);
  for (const [id, t] of Object.entries(T)) b.set('tpl/' + id, t);
  // the factory as it is now: هیران supervises محەمەد, ڕەهەند and the branch salesperson are under بینەر, هاوڕێ has no leave
  const over = {hiran: {p: 'super', role: 'sup'}, mohammed: {sup: 'hiran'}, rahand: {sup: 'exec'}, hawre: {ld: 0}};
  const list = [...SEED_PEOPLE, ['bazar', 'سۆران', '', 'sales', 'bseller', {sup: 'exec', pl: 'bh'}]];
  for (const [k, n0, , d, p0, x0] of list) {
    const x = Object.assign({}, x0, over[k] || {}), id = 'e_' + k, n1 = DEMO_NAMES[id] || n0;
    const hist = [{f: start, d, p: x.p || p0, sup: x.sup === 'exec' ? 'exec' : x.sup ? 'e_' + x.sup : '', pl: x.pl || '', sh: x.sh || 'day', ld: x.ld ?? 20, dh: x.dh || 8, oc: !!x.oc}];
    b.set('emp/' + id, {n: n1, nl: '', ph: '', em: '', hire: '', svc: '', cend: '', skills: x.sk || [], role: x.role || 'emp', dep: x.dep ? 'e_' + x.dep : '', hist, on: true, uid: 'u_' + k, at: now, log: [logLine('دانرا (نموونە)', '')]});
    b.set('users/u_' + k, {on: true, req: false, role: x.role || 'emp', emp: id, n: n1, em: '', team: [], dteam: [], dev: '', at: now, by: Z.uid});
  }
  b.set('users/u_binar', {on: true, req: false, role: 'exec', emp: '', n: 'بینەر', em: '', team: [], dteam: [], at: now, by: Z.uid});
  b.set('users/u_wait', {on: false, req: true, n: 'ڕێبوار عەلی', em: 'rebwar@example.com', at: now});   // an account waiting for approval
  await b.commit();
  await until(() => Z.emps.size >= list.length && Z.users.size >= list.length + 1 && Z.tpls && Z.tpls.seller);
  await syncAll();
  const total = await demoRun(n);
  // two people have not come in yet today, to try «هاتن»
  for (const id of ['e_shima', 'e_kale']) { try { await del(`att/${id}_${today()}`); } catch (e) {} }
  return total;
}
async function demoDel() {
  if (!guardOwner() || Z.env !== 'test') return;
  const ok = await ask('سڕینەوەی داتای نموونەیی؟', '<p>تەنها ئەو تۆمارانە دەسڕێنەوە کە نیشانەی «نموونە»یان پێوەیە.</p>', 'سڕینەوە', {cls: 'warn'}); if (!ok) return;
  let n = 0;
  for (const c of [...new Set(MOD.demoCols)]) { try { const s = await cref(c).where('demo', '==', true).get(); for (let i = 0; i < s.docs.length; i += 400) { const b = Z.K.store.batch(); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); } n += s.docs.length; } catch (e) { console.error(e); } }
  toast(`${n} تۆماری نموونەیی سڕایەوە`); paint(true);
}
const rowsOf = sel => $$(sel + ' > .rowx, ' + sel + ' > tr');
async function saveSettings(patch, msg) {
  if (!guardOwner()) return;
  const s = Object.assign(clone(Z.set), patch);
  try { await put('meta/settings', s); Z.set = C.fixSettings(s); toast(msg || 'پاشەکەوت کرا'); paint(true); } catch (e) {}
}
const ACT = {
  seed: () => seedAll(),
  empNew: () => openNewEmp(),
  empSave: (id) => saveEmp(id || ''),
  empEnd: id => endService(id),
  empBack: id => reHire(id),
  invite: id => invite(id),
  empFile: id => MOD.acts.empFile ? MOD.acts.empFile(id) : toast('ئامادە دەکرێت'),
  accOk: uid => openAcc(uid, false),
  accEdit: uid => openAcc(uid, true),
  accSave: uid => saveAcc(uid),
  accNo: uid => accNo(uid),
  devOk: uid => devDecision(uid, true),
  devNo: uid => devDecision(uid, false),
  devReset: uid => devReset(uid),
  skill: (id, d) => toggleSkill(id, d),
  rmRow: el => { el.closest('.plrow, .rowx, tr').remove(); Z.hold = true; },
  addDept: () => { $('#stDepts').insertAdjacentHTML('beforeend', `<div class="rowx" data-id="d${rid(5)}"><input class="sdN" aria-label="ناوی بەش"><button type="button" class="xb" data-a="rmRow">×</button></div>`); Z.hold = true; },
  saveDepts: () => { const depts = rowsOf('#stDepts').map(r => ({id: r.dataset.id, n: norm($('.sdN', r).value)})).filter(d => d.n); if (!depts.length) return toast('بەلایەنی کەمەوە یەک بەش پێویستە', true); Z.hold = false; saveSettings({depts}); },
  addPos: async () => {
    const src = await ask('پۆستی نوێ', `<div class="fld"><label for="mPn">ناوی پۆست</label><input id="mPn"></div><div class="fld"><label for="mPc">پێوەرەکان لەم پۆستەوە کۆپی بکە</label><select id="mPc">${opt('', '— بەتاڵ (تەنها پێوەرە هاوبەشەکان) —')}${Z.set.pos.map(p => opt(p.id, p.n)).join('')}</select></div>`, 'زیادکردن', {collect: m => ({n: norm($('#mPn', m).value), c: $('#mPc', m).value})});
    if (!src || !src.n) return;
    const id = 'p' + rid(6), from = C.addDays(today(), 1), base = src.c && Z.tpls[src.c] ? C.verAt(Z.tpls[src.c], from) : null;
    const tpl = {n: src.n, v: [{f: from, c: base ? clone(base.c) : []}], log: [logLine('دروستکرا', base ? 'کۆپی لە ' + posN(src.c) : 'بەتاڵ')]};
    try { await batch().set('tpl/' + id, tpl).set('meta/settings', Object.assign(clone(Z.set), {pos: [...Z.set.pos, {id, n: src.n}]})).commit(); toast('پۆستەکە زیادکرا؛ پێوەرەکانی لە «پێوەرەکانی هەڵسەنگاندن» تەواو بکە'); } catch (e) {}
  },
  savePos: () => { const pos = rowsOf('#stPos').map(r => ({id: r.dataset.id, n: norm($('.spN', r).value)})).filter(p => p.n); Z.hold = false; saveSettings({pos}); },
  addShift: () => { $('#stSh').insertAdjacentHTML('beforeend', `<div class="rowx c3" data-id="s${rid(5)}"><input class="wide shN" placeholder="ناوی دەوام"><input type="time" class="shS" value="08:00"><input type="time" class="shE" value="17:00"><input type="time" class="shB" value="12:00"><input class="shM" value="60"><button type="button" class="xb" data-a="rmRow">×</button></div>`); Z.hold = true; },
  saveShifts: () => { const shifts = rowsOf('#stSh').map(r => ({id: r.dataset.id, n: norm($('.shN', r).value), s: $('.shS', r).value, e: $('.shE', r).value, bs: $('.shB', r).value, bm: Math.max(0, Math.round(num($('.shM', r).value)))})).filter(x => x.n && x.s && x.e); if (!shifts.length) return toast('بەلایەنی کەمەوە یەک دەوام پێویستە', true); Z.hold = false; saveSettings({shifts}); },
  addHol: () => { $('#stHol').insertAdjacentHTML('beforeend', `<div class="rowx c2"><input type="date" class="hD"><input class="hN" placeholder="ناوی پشوو"><button type="button" class="xb" data-a="rmRow">×</button></div>`); Z.hold = true; },
  geoHere: () => {
    const m = $('#geoMsg'); m.textContent = 'شوێن دەپشکنرێت…';
    if (!navigator.geolocation) { m.textContent = 'ئەم ئامێرە شوێن نادۆزێتەوە.'; return; }
    navigator.geolocation.getCurrentPosition(p => { $('#gLat').value = p.coords.latitude.toFixed(6); $('#gLng').value = p.coords.longitude.toFixed(6); m.textContent = `دۆزرایەوە (وردی ±${Math.round(p.coords.accuracy)} مەتر). بۆ تۆمارکردن «پاشەکەوتکردن» دابگرە.`; Z.hold = true; },
      e => { m.textContent = e.code === 1 ? 'ڕێگە بە دۆزینەوەی شوێن نەدراوە؛ لە ڕێکخستنەکانی وێبگەڕ ڕێگەی بدە.' : 'شوێن نەدۆزرایەوە، دووبارە هەوڵ بدەرەوە.'; }, {enableHighAccuracy: true, timeout: 20000, maximumAge: 0});
  },
  addPlace: () => { $('#stPl').insertAdjacentHTML('beforeend', plRow({id: 'pl' + rid(5), n: '', lat: null, lng: null, r: 100})); Z.hold = true; },
  plHere: (id) => {
    const r = $(`#stPl [data-pl="${id}"]`), m = $('.plMsg', r); m.textContent = 'شوێن دەپشکنرێت…';
    if (!navigator.geolocation) { m.textContent = 'ئەم ئامێرە شوێن نادۆزێتەوە.'; return; }
    navigator.geolocation.getCurrentPosition(p => { $('.plLoc', r).value = p.coords.latitude.toFixed(6) + ', ' + p.coords.longitude.toFixed(6); m.textContent = `دۆزرایەوە (وردی ±${Math.round(p.coords.accuracy)} مەتر). «پاشەکەوتکردن» دابگرە.`; Z.hold = true; },
      e => { m.textContent = e.code === 1 ? 'ڕێگە بە دۆزینەوەی شوێن نەدراوە.' : 'شوێن نەدۆزرایەوە، دووبارە هەوڵ بدەرەوە.'; }, {enableHighAccuracy: true, timeout: 20000, maximumAge: 0});
  },
  saveTime: () => {
    const weekOff = $$('#stWo input').filter(x => x.checked).map(x => +x.value);
    const hol = $$('#stHol .rowx').map(r => ({d: $('.hD', r).value, n: norm($('.hN', r).value)})).filter(x => x.d);
    const lat = $('#gLat').value.trim(), lng = $('#gLng').value.trim();
    const geo = {lat: lat === '' ? null : num(lat), lng: lng === '' ? null : num(lng), r: Math.max(20, Math.round(num($('#gR').value) || 150))};
    const places = [];
    for (const r of $$('#stPl [data-pl]')) {
      const n = norm($('.plN', r).value), t = $('.plLoc', r).value.trim(), ll = t ? C.parseLatLng(t) : null;
      if (!n && !t) continue;
      if (!n) return toast('ناوی شوێنی کار بنووسە', true);
      if (t && !ll) return toast(`شوێنی «${n}» نەناسرایەوە: بەستەری تەواوی Google Maps یان «35.17, 45.98» دابنێ`, true);
      places.push({id: r.dataset.pl, n, lat: ll ? ll.lat : null, lng: ll ? ll.lng : null, r: Math.max(20, Math.round(num($('.plR', r).value) || 100))});
    }
    const punct = [num($('#pA').value), num($('#pB').value), num($('#pC').value)].map(x => Math.max(0, Math.round(x)));
    if (!(punct[0] <= punct[1] && punct[1] <= punct[2])) return toast('سنوورەکانی دواکەوتن دەبێت بە ڕیز گەورە ببن', true);
    Z.hold = false; saveSettings({weekOff, hol, geo, places, punct, forgotAfter: Math.max(0, Math.round(num($('#fA').value)))});
  },
  saveLeave: () => {
    const L = Object.assign({}, Z.set.leave, {mode: $('#lMode').value === 'month' ? 'month' : 'period', defDays: num($('#lDays').value) || 20, defHours: num($('#lHours').value) || 8, probM: Math.max(0, Math.round(num($('#lProb').value))), start: $('#lStart').value,
      resets: $('#lRes').value.split(/[,،\s]+/).map(x => DIG(x).trim()).filter(x => /^\d\d-\d\d$/.test(x)), noticeHour: num($('#nH').value), noticeShort: num($('#nS').value), shortMax: num($('#nSm').value) || 2, noticeLong: num($('#nL').value)});
    if (!L.resets.length) return toast('بەلایەنی کەمەوە یەک بەرواری سفرکردنەوە بنووسە، وەک 06-30', true);
    const lt = clone(Z.set.ltypes).map(x => { const r = $(`#stLt tr[data-id="${x.id}"]`); if (r) { x.n = norm($('.ltN', r).value) || x.n; x.ded = $('.ltD', r).checked; x.doc = $('.ltF', r).checked; x.owner = $('.ltO', r).checked; } if (x.id === 'sick') x.maxYear = num($('#ltSick').value) || 30; if (x.id === 'maternity') x.fixed = num($('#ltMat').value) || 72; return x; });
    Z.hold = false; saveSettings({leave: L, ltypes: lt, reasons: $('#lRs').value.split('\n').map(x => x.trim()).filter(Boolean)});
  },
  saveOther: async () => {
    if (!guardOwner()) return;
    const deps = $$('[data-sup]').map(r => [r.dataset.sup, $('.dpS', r).value]);
    const b = batch();
    for (const [sid, dep] of deps) if ((E(sid).dep || '') !== dep) { b.update('emp/' + sid, {dep}); E(sid).dep = dep; }
    if (b.size) { try { await b.commit(); await syncAll(); } catch (e) { return; } }
    Z.hold = false; saveSettings({showDaily: $('#oDaily').checked, binarCounts: $('#oBin').checked});
  },
  demoMake: () => demoMake(),
  demoDel: () => demoDel(),
  backup: () => backup(),
  restore: () => restore(),
  mon: (key, d) => { Z.mon[key] = C.addMonths(monOf(key) + '-01', +d).slice(0, 7); needMonth(Z.mon[key]); paint(true); },
  day: (key, d) => { Z.dayv[key] = +d === 0 ? today() : C.addDays(dayOf(key), +d); needMonth(Z.dayv[key].slice(0, 7)); paint(true); }
};

/* ---------- first set-up: settings, criteria and the people of the factory today ---------- */
const SEED_PEOPLE = [
  ['yahya', 'یەحیا', '', 'gum', 'master', {sk: ['oil']}],
  ['hawre', 'هاوڕێ', '', 'soap', 'master', {oc: true}],
  ['gulan', 'گوڵان', 'Gulan Kamal', 'wrap', 'super', {role: 'sup', sh: 'half', ld: 10, dh: 4, dep: 'vian'}],
  ['vian', 'ڤیان', 'Vian Mahdi', 'wrap', 'deputy', {sup: 'gulan'}],
  ['shima', 'شیما', 'Shayma Hamid', 'wrap', 'wrapper', {sup: 'gulan'}],
  ['kale', 'کاڵێ', 'Kale Pshtiwan', 'wrap', 'wrapper', {sup: 'gulan'}],
  ['sumaya', 'سومەیە', 'Sumaiya Dawd', 'wrap', 'wrapper', {sup: 'gulan'}],
  ['kawsar', 'کەوسەر', '', 'wrap', 'wrapper', {sup: 'gulan'}],
  ['shanga', 'شەنگە', '', 'wrap', 'wrapper', {sup: 'gulan'}],
  ['sana', 'سەنا', 'Sana Taha', 'pack', 'super', {role: 'sup'}],
  ['mariya', 'ماریا', 'Mariya Pshtiwan', 'pack', 'packer', {sup: 'sana'}],
  ['eman', 'ئیمان', 'Eman Loqman', 'pack', 'packer', {sup: 'sana'}],
  ['hiran', 'هیران', 'Hiran Maqsud', 'data', 'dataentry', {}],
  ['mohammed', 'محەمەد', 'Mohammed Subhan', 'ops', 'store', {sk: ['data']}],
  ['rahand', 'ڕەهەند', 'Rahand', 'sales', 'seller', {sh: 'eve'}]
];
async function seedAll() {
  if (!guardOwner()) return;
  if (Z.setOK) { toast('ڕێکخستنەکان پێشتر دانراون'); return; }
  const start = today().slice(0, 8) + '01';
  const ok = await ask('دانانی ڕێکخستنە بنەڕەتییەکان', `<p>ئەمانە دادەنرێن، هەمووی دواتر دەگۆڕدرێت:</p><ul style="line-height:1.9;padding-inline-start:20px;margin:0"><li>${Z.set.depts.length} بەش، ${Z.set.pos.length} پۆست و قاڵبی پێوەرەکانیان (وەک بەڵگەنامەی پێوەرەکان؛ «فرۆشیار» وەک ڕەشنووس)</li><li>دەوامی ئاسایی ${LTR('08:00–17:00')}، ئێوارە ${LTR('14:00–23:00')}، نیو دەوام ${LTR('08:00–12:00')}</li><li>${SEED_PEOPLE.length} کارمەند بە بەش، پۆست و سەرپەرشتیارەکانیان</li><li>مۆڵەت لە ${fmtD(start)}ەوە دەژمێردرێت</li></ul><p class="hint">بەرواری دامەزراندن و کۆتایی گرێبەست بەتاڵ دەمێنن تا خۆت بیاننووسیت.</p>`, 'دانان');
  if (!ok) return;
  const set = C.fixSettings({leave: {start}});
  const T = C.seedTemplates(start), b = batch();
  b.set('meta/settings', set);
  for (const [id, t] of Object.entries(T)) b.set('tpl/' + id, t);
  const dir = {};
  for (const [k, n, nl, d, p, x] of SEED_PEOPLE) {
    const id = 'e_' + k, hist = [{f: start, d, p, sup: x.sup ? 'e_' + x.sup : '', sh: x.sh || 'day', ld: x.ld || 20, dh: x.dh || 8, oc: !!x.oc}];
    b.set('emp/' + id, {n, nl, ph: '', em: '', hire: '', svc: '', cend: '', skills: x.sk || [], role: x.role || 'emp', dep: x.dep ? 'e_' + x.dep : '', hist, on: true, uid: '', at: isoNow(), log: [logLine('دانرا لە لیستی ئێستای کارگە', '')]});
    dir[id] = {n, nl, d, p, sup: hist[0].sup, on: true, oc: !!x.oc};
  }
  b.set('meta/dir', {e: dir});
  try { await b.commit(); toast('بەشی کارمەندان ئامادەیە'); setView('emps'); } catch (e) {}
}

/* ---------- backup ---------- */
const COLS = ['emp', 'users', 'att', 'req', 'ledger', 'eval', 'srep', 'mkpi', 'mres', 'sugg', 'cmp', 'cmpstat', 'warn', 'ann', 'alerts', 'eom', 'survey', 'tpl', 'files'];
async function backup() {
  if (!guardOwner()) return;
  try {
    toast('باکئەپ ئامادە دەکرێت…');
    const out = {app: 'خۆماڵی کەژ - کارگە · کارمەندان', env: Z.env, exported: isoNow(), ownerId: Z.uid, meta: {}, data: {}};
    for (const m of ['settings', 'dir', 'counters', 'keys']) { const s = await dref('meta/' + m).get(); if (s.exists) out.meta[m] = conv(s.data()); }
    for (const c of COLS) { try { const s = c === 'cmp' ? await cref(c).where('to', '==', 'own').get() : c === 'cmpstat' ? await cref(c).where('to', '==', 'own').get() : await cref(c).get(); out.data[c] = s.docs.map(d => Object.assign(conv(d.data()), {_id: d.id})); } catch (e) { out.data[c] = []; } }
    await Z.K.download(`Kezh Staff Backup ${Z.env} ${today()}.json`, JSON.stringify(out, null, 1));
  } catch (e) { toast('باکئەپ دروست نەکرا', true); }
}
async function restore() {
  if (!guardOwner()) return;
  const f = $('#sImpF').files[0]; if (!f) return toast('فایلی باکئەپ هەڵبژێرە', true);
  let d; try { d = JSON.parse(await f.text()); } catch (e) { return toast('فایلەکە باکئەپی دروست نییە', true); }
  if (!d.data) return toast('فایلەکە باکئەپی بەشی کارمەندان نییە', true);
  const n = Object.values(d.data).reduce((t, a) => t + (a || []).length, 0);
  const ok = await ask('هێنانەوەی داتا', `<p>${n} تۆمار دەهێنرێنەوە بۆ «${Z.env === 'test' ? 'تاقیکردنەوە' : 'ڕاستەقینە'}».</p>`, 'هێنانەوە'); if (!ok) return;
  const map = v => (d.ownerId && v === d.ownerId) ? Z.uid : v;
  const fix = o => { if (Array.isArray(o)) return o.map(fix); if (o && typeof o === 'object') { const r = {}; for (const k in o) r[k] = (k === 'by' || k === 'uid') ? map(o[k]) : fix(o[k]); return r; } return o; };
  let done = 0;
  try {
    for (const [m, v] of Object.entries(d.meta || {})) if (m !== 'keys' && m !== 'counters') await put('meta/' + m, v);
    for (const [c, arr] of Object.entries(d.data)) {
      if (c === 'users') continue;
      for (let i = 0; i < (arr || []).length; i += 400) {
        const b = batch();
        for (const x of arr.slice(i, i + 400)) { const o = fix(Object.assign({}, x)); const id = String(o._id).replace(/[^A-Za-z0-9_-]/g, ''); delete o._id; b.set(c + '/' + id, o); }
        await b.commit(); done += Math.min(400, arr.length - i);
      }
    }
  } catch (e) { toast(`${done} تۆمار هێنرایەوە، پاشان هەڵە ڕوویدا`, true); return; }
  toast(`${done} تۆمار هێنرایەوە (هەژمارەکان دەبێت دووبارە پەسەند بکرێنەوە)`);
}

/* ---------- events ---------- */
document.addEventListener('click', e => {
  if (!Z.started) return;
  const inStaff = e.target.closest('#staffMain, #sMore, #drawer, #modal');
  if (!inStaff) return;
  if (e.target.closest('#drawer') && !drawerKey() && !e.target.closest('[data-a]')) return;
  if (e.target.closest('[data-close-more]')) { $('#sMore').hidden = true; return; }
  const nv = e.target.closest('[data-nav]'); if (nv && e.target.closest('#staffMain, #sMore')) return setView(nv.dataset.nav);
  if (e.target.closest('[data-more]')) return openMore();
  const tb = e.target.closest('[data-tab]'); if (tb) { const [v, k] = tb.dataset.tab.split(':'); Z.tab[v] = k; Z.hold = false; return paint(true); }
  const er = e.target.closest('tr[data-emp]'); if (er && e.target.closest('#staffMain')) return openEmp(er.dataset.emp);
  const a = e.target.closest('[data-a]');
  if (a && (e.target.closest('#staffMain') || drawerKey() || e.target.closest('#sMore'))) {
    const [name, ...args] = a.dataset.a.split(':');
    const f = MOD.acts[name] || ACT[name];   // called as f(...args from data-a, element, event)
    if (f) { e.preventDefault(); try { const r = f(...args, a, e); if (r && r.catch) r.catch(err => console.error(err)); } catch (err) { console.error(err); toast('هەڵەیەک ڕوویدا', true); } }
  }
});
document.addEventListener('change', e => {
  if (!Z.started) return;
  if (e.target.id === 'sViewAs') {
    const [r, id] = e.target.value.split(':');
    if (r === 'owner') Z.viewAs = null;
    else Z.viewAs = {role: r, emp: id || '', team: r === 'sup' ? people().filter(x => (A(x.id) || {}).sup === id).map(x => x.id) : r === 'exec' ? people().filter(x => (A(x.id) || {}).sup === 'exec').map(x => x.id) : []};
    Z.view = 'home'; return paint(true);
  }
  const dy = e.target.closest('[data-day]'); if (dy && e.target.value) { Z.dayv[dy.dataset.day] = e.target.value; needMonth(e.target.value.slice(0, 7)); return paint(true); }
  if (e.target.closest('#staffMain') && e.target.closest('.box') && Z.view === 'set') Z.hold = true;
  const f = MOD.acts.onChange; if (f) f(e);
});
document.addEventListener('input', e => {
  if (!Z.started) return;
  if (e.target.closest('#staffMain') && Z.view === 'set' && e.target.closest('.box')) Z.hold = true;
  const f = MOD.acts.onInput; if (f) f(e);
});

/* ---------- home pieces common to every role ---------- */
MOD.views.home = () => {
  const parts = MOD.homes.slice().sort((a, b) => (a.o || 50) - (b.o || 50)).map(x => { try { return (x.f || x)(); } catch (e) { console.error(e); return ''; } }).filter(Boolean);
  return parts.join('') || empty('بەخێربێیت.');
};
MOD.homes.push({o: 80, f: () => isOwn() || R() === 'exec' ? alertsHTML() : ''});
MOD.homes.push({o: 5, f: () => { if (isBoss()) return ''; const me = ME(), e = E(me); if (!me || !e) return `<div class="banner"><h3>بەخێربێیت</h3><p class="hint" style="margin:0">هەژمارەکەت پەسەند کراوە بەڵام هێشتا بە ناوێک لە لیستی کارمەندان نەبەستراوەتەوە. بەڕێوەبەری کارگە ئاگادار بکەرەوە.</p></div>`; return ''; }});
/* my profile: my job data, my phone, sign out */
MOD.views.me = () => {
  const me = ME(), e = E(me), u = Z.viewAs ? null : Z.u;
  if (!e) return empty('هەژمارەکەت هێشتا بە کارمەندێک نەبەستراوەتەوە.');
  const a = A(me) || {};
  const dev = localDevice();
  let h = `<div class="shead"><h2>${esc(e.n)}</h2></div>` + kv([['بەش', esc(deptN(a.d))], ['پۆست', esc(posN(a.p))], ['سەرپەرشتیار', esc(a.sup ? nameOf(a.sup) : 'بەڕێوەبەری کارگە')], ['دەوام', esc(shN(a.sh))], ['دامەزراندن', e.hire ? fmtD(e.hire) : e.svc ? esc(e.svc) + ' ساڵ' : '–'], ['کۆتایی گرێبەست', e.cend ? fmtD(e.cend) : '–']]);
  if (u) h += `<div class="box"><h3>مۆبایلی تۆمارکراو</h3>${!u.dev ? '<p class="hint">هێشتا هیچ مۆبایلێک تۆمار نەکراوە. یەکەم «هاتن» ئەم مۆبایلە وەک مۆبایلی تۆ تۆمار دەکات.</p>' : u.dev === dev ? '<p>✓ ئەم مۆبایلە مۆبایلی تۆمارکراوی تۆیە.</p>' : `<p class="short-txt">ئەم مۆبایلە مۆبایلی تۆمارکراوی تۆ نییە، بۆیە لێرەوە ناتوانیت هاتن و ڕۆیشتن تۆمار بکەیت.</p>${u.devReq === dev ? '<p class="hint">داوای گۆڕینت نارد؛ چاوەڕێی پەسەندکردنی بەڕێوەبەری کارگە بە.</p>' : '<button class="btn" data-a="devAsk">داواکردنی گۆڕینی مۆبایل بۆ ئەم مۆبایلە</button>'}`}</div>`;
  h += (MOD.meParts || []).map(f => { try { return f(); } catch (er) { return ''; } }).join('');
  return h;
};
function localDevice() { const k = 'kz_dev_' + Z.env; try { let d = localStorage.getItem(k); if (!d) { d = rid(16); localStorage.setItem(k, d); } return d; } catch (e) { return 'nostorage'; } }
ACT.devAsk = async () => { if (!Z.u) return; try { await upd('users/' + Z.uid, {devReq: localDevice()}); notify('own', ME(), `${nameOf(ME()) || Z.u.n || ''} داوای گۆڕینی مۆبایل دەکات`, {t: 'مۆبایلی نوێ', link: '#s-emps/acc'}); await cref('alerts').add({k: 'devreq', uid: Z.uid, emp: ME(), at: TS(), d: 'داوای گۆڕینی مۆبایل', seen: false}); toast('داواکارییەکە نێردرا'); } catch (e) {} };
MOD.views.emps = viewEmps;
MOD.views.set = viewSet;
/* phone notifications: asked for on each phone until switched on (or turned down on that phone) */
const pushAskKey = () => 'kzs_pushask_' + Z.env;
MOD.alerts.push(() => {
  if (!Z.K || !Z.K.push || Z.viewAs || Z.K.push.state() !== 'off') return [];
  try { if (localStorage.getItem(pushAskKey())) return []; } catch (e) {}
  return [{c: 'done', t: 'ئاگادارکردنەوە لەسەر ئەم مۆبایلە چالاک بکە', s: 'بۆ ئەوەی داواکاری، پەسەندکردن، ڕاگەیاندن و بیرخستنەوەکان بگەنە مۆبایلەکەت، تەنانەت کە ئەپەکە داخراوە', a: 'pushOn', b: 'چالاککردن', a2: 'pushNo', b2: 'نا، سوپاس'}];
});
ACT.pushOn = () => Z.K && Z.K.push && Z.K.push.enable().then(() => paint(true));
ACT.pushNo = () => { try { localStorage.setItem(pushAskKey(), '1'); } catch (e) {} paint(true); };
MOD.badges.emps = () => isOwn() ? pendingAccounts().length + [...Z.users.values()].filter(u => u.devReq).length : 0;
/* owner's attention list: accounts, phones, contracts, probation, missing data */
MOD.alerts.push(() => {
  if (!isOwn()) return [];
  const out = [], t = today();
  const pend = pendingAccounts();
  if (pend.length) out.push({c: 'prep', t: `${pend.length} هەژماری نوێ چاوەڕێی پەسەندکردنن`, s: pend.slice(0, 4).map(p => p.name).join('، '), a: 'go:emps:acc', b: 'بینین'});
  const dv = [...Z.users.values()].filter(u => u.devReq);
  if (dv.length) out.push({c: 'partial', t: `${dv.length} داواکاری گۆڕینی مۆبایل`, s: dv.map(u => u.n).join('، '), a: 'go:emps:acc', b: 'بینین'});
  const al = [...Z.alerts.values()].filter(x => !x.seen).sort((a, b) => (b.at || 0) - (a.at || 0));
  for (const x of al.slice(0, 5)) out.push({c: 'cancel', t: x.k === 'dev' ? `هەوڵی تۆمارکردنی ئامادەبوون لە مۆبایلێکی تر: ${nameOf(x.emp)}` : (x.d || 'ئاگادارکردنەوە'), s: x.at ? new Date(x.at).toLocaleString('en-GB', {timeZone: 'Asia/Baghdad'}) : '', a: 'alertSeen:' + x.id, b: 'بینیم'});
  for (const e of people()) {
    if (e.cend) { const d = C.dayDiff(t, e.cend); if (d >= 0 && d <= 30) out.push({c: 'cancel', t: `گرێبەستی ${e.n} ${d} ڕۆژی تر تەواو دەبێت`, s: fmtD(e.cend), a: 'emp:' + e.id, b: 'کردنەوە'}); else if (d < 0 && d > -60) out.push({c: 'cancel', t: `گرێبەستی ${e.n} تەواو بووە`, s: fmtD(e.cend), a: 'emp:' + e.id, b: 'کردنەوە'}); }
    if (e.hire) { const pe = C.addMonths(e.hire, Z.set.leave.probM || 3), d = C.dayDiff(t, pe); if (d >= 0 && d <= 14) out.push({c: 'prep', t: `3 مانگی یەکەمی ${e.n} ${d ? d + ' ڕۆژی تر' : 'ئەمڕۆ'} تەواو دەبێت`, s: fmtD(pe), a: 'emp:' + e.id, b: 'کردنەوە'}); }
  }
  const noHire = people().filter(e => !e.hire && !e.svc).length, noC = people().filter(e => !e.cend).length;
  if (noHire || noC) out.push({c: 'new', t: 'زانیاری ناتەواو لە لیستی کارمەندان', s: [noHire ? `${noHire} کەس بەرواری دامەزراندن یان ساڵانی خزمەتی نییە` : '', noC ? `${noC} کەس کۆتایی گرێبەستی نییە` : ''].filter(Boolean).join(' · '), a: 'go:emps:list', b: 'تەواوکردن'});
  return out;
});
ACT.go = (v, t) => setView(v, typeof t === 'string' ? t : undefined);
ACT.emp = id => openEmp(id);
ACT.alertSeen = id => upd('alerts/' + id, {seen: true, seenAt: isoNow()});
function alertsHTML() {
  const L = MOD.alerts.flatMap(f => { try { return f() || []; } catch (e) { console.error(e); return []; } });
  if (!L.length) return '';
  return `<h2>پێویستی بە سەرنجە <small>(${L.length})</small></h2><ul class="alerts">${L.map(x => `<li style="--c:var(--${x.c || 'prep'})"><div>${esc(x.t)}${x.s ? `<small>${esc(x.s)}</small>` : ''}</div>${x.a ? `<button class="btn sm" data-a="${esc(x.a)}">${esc(x.b || 'بینین')}</button>` : ''}${x.a2 ? `<button class="btn sm" data-a="${esc(x.a2)}">${esc(x.b2)}</button>` : ''}</li>`).join('')}</ul>`;
}

function reg(m) {
  for (const [k, v] of Object.entries(m)) {
    if (Array.isArray(v)) (MOD[k] = MOD[k] || []).push(...v);
    else if (v && typeof v === 'object') MOD[k] = Object.assign(MOD[k] || {}, v);
    else MOD[k] = v;
  }
}
window.KZS = {watch, start, stop, show, hide, reg, MOD, Z, C,
  U: {$, $$, esc, rid, clone, fmtD, fmtDs, today, num, norm, conv, R, ME, isOwn, isBoss, isSup, team, leads, rates, E, nameOf, A, deptN, posN, shN, people, byName, supOf, userOfEmp, visibleIds,
    LTR, labelStacks, P, dref, cref, TS, TSAT, isoNow, put, upd, del, batch, needMonth, attOf, evalOf, srepOf, monthReady, demoSetup, leavesOf, ledgerOf, infoOf, balOf, live,
    paint, setView, pill, kv, empty, tabs, curTab, opt, empSelect, monthNav, dayNav, monOf, dayOf, localDevice, openForm, openView, drawerKey, closeDr, toast, ask, guardOwner, logLine, alertsHTML, syncAll, ROLE_N, DAY_S, ACT, openEmp, supervisors, lastDay, notify}};
})();
