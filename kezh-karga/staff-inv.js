/* Kezh staff — asset inventory (جەردی کەلوپەل).
   The factory manager keeps the list of rooms and the item catalogue, opens a count with a deadline and gives each room to one or two people.
   Those people see only their own room(s): they count on the phone (+ / −, good · needs repair · broken, notes), the draft is kept on the phone
   even without internet, and they send it for review. The manager approves or returns each room, sees the repair list, closes the count,
   compares it with the previous count and takes everything to Excel in one click. بینەر sees everything, read only. No prices anywhere.
   Data (under hr/{env}/):
     inv/rooms            {L: [{id, n, off?}]}
     inv/cat              {cats: [{id, n}], items: [{id, n, c, off?}]}
     invc/{cid}           {t, due, st: open|closed, at, by, who: [emp], rooms: {rid: {n, e: [emp], o}}, cat: {cats, items}, prev: cid}
     invc/{cid}/rooms/{rid} {r, n, emps, st: open|sub|ok|ret|closed, L: {key: {q, r, b, t, n?, c?}}, note, mnote, prev: {key: {q, n?, c?}}, dAt, subAt, subBy, okAt}
     invme/{emp}          {L: [{c, r}]}   (where a person is counting, so the app needs no query)
   A line key is the catalogue item id, or x_… for something counted that is not in the catalogue (it carries its own name n and category c). */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {esc, rid, clone, fmtD, today, R, ME, isOwn, isBoss, nameOf, people, E, dref, cref, TS, upd, batch, paint, pill, empty, tabs, curTab, openForm, openView, closeDr, toast, ask, $, $$} = U;

/* ---------- defaults (the factory manager changes them in «ژوورەکان و کەلوپەل») ---------- */
const DEF_ROOMS = ['کوڵاندنی بنێشت', 'ئامادەکردن و پێچانەوەی بنێشت', 'بەستەبەندی', 'بەرهەمهێنانی سابوون', 'کۆگا', 'فرۆشگا', 'ڕاڕەو', 'چێشتخانە', 'ژووری پشوو', 'تەوالێت', 'سەربان',
  'نووسینگەی بەڕێوەبەری کارگە', 'نووسینگەی ژمێریار', 'نووسینگەی سۆشیاڵ میدیا'].map((n, i) => ({id: 'r' + String(i + 1).padStart(2, '0'), n}));
const DEF_CATS = [['c1', 'مۆبیلیات'], ['c2', 'ئامێر و مەکینە'], ['c3', 'کارەبا و ئەلیکترۆنیات'], ['c4', 'کەلوپەلی چێشتخانە'], ['c5', 'ئامرازی کار'], ['c6', 'پاکوخاوێنی'], ['c7', 'سەلامەتی'], ['c8', 'هی تر']].map(([id, n]) => ({id, n}));
const DEF_ITEMS = {
  c1: ['کورسی', 'مێز', 'ڕەفە', 'دۆڵاب', 'قەنەفە', 'پەردە'],
  c2: ['سەلاجە', 'فریزەر', 'سپلیت', 'سۆپا / گەرمکەرەوە', 'پانکە', 'تەباخی غاز', 'تەرازوو', 'مەکینەی پێچانەوە', 'مەکینەی داخستنی کیس'],
  c3: ['کۆمپیوتەر', 'لاپتۆپ', 'پرینتەر', 'شاشە / تەلەفزیۆن', 'کامێرای چاودێری', 'ڕاوتەری ئینتەرنێت', 'ئامێری پەنجەمۆر', 'گڵۆپ و ڕووناکی'],
  c4: ['مەنجەڵ', 'سینی', 'قاپ و پەرداخ', 'کتری / چایدان'],
  c5: ['پەیژە', 'عەرەبانە', 'سندوقی ئامراز'],
  c6: ['سەتڵی خۆڵ', 'گسک', 'تەرکە (مۆپ)'],
  c7: ['ئاگرکوژێنەرەوە', 'سندوقی فریاکەوتنی سەرەتایی'],
  c8: []
};
const DEF_CAT = {cats: DEF_CATS, items: Object.entries(DEF_ITEMS).flatMap(([c, L]) => L.map((n, i) => ({id: `i${c.slice(1)}${String(i + 1).padStart(2, '0')}`, n, c})))};

const ST = {open: ['لە ژماردندایە', 'new'], sub: ['چاوەڕێی پشکنین', 'prep'], ok: ['پەسەندکرا', 'done'], ret: ['گەڕێندرایەوە', 'partial'], closed: ['داخرا', 'new']};
const stPill = (st, doc) => st === 'open' && doc && !Object.keys(doc.L || {}).length ? pill('دەستی پێنەکراوە', 'new') : pill((ST[st] || ST.open)[0], (ST[st] || ST.open)[1]);
const N = v => (+v || 0).toLocaleString('en-US');
const daysTo = d => d ? Math.round((Date.parse(d) - Date.parse(today())) / 864e5) : null;
const dueTag = d => { const n = daysTo(d); if (n == null) return ''; return n < 0 ? `<span class="tag r">${N(-n)} ڕۆژ تێپەڕیوە</span>` : n === 0 ? '<span class="tag w">ئەمڕۆ کۆتا ڕۆژە</span>' : `<span class="tag${n <= 2 ? ' w' : ''}">${N(n)} ڕۆژی ماوە</span>`; };

/* ---------- state ---------- */
const I = {rooms: null, cat: null, counts: new Map(), rdocs: new Map(), hdr: new Map(), mine: [], err: '', loaded: false, room: null, sel: '', q: '', cf: '', exp: new Set(), subs: new Map()};
function stopSubs() { I.subs.forEach(u => { try { u(); } catch (e) {} }); I.subs.clear(); }
function listen(key, ref, fn) {
  if (I.subs.has(key)) return;
  const u = ref.onSnapshot({includeMetadataChanges: true}, s => { try { fn(s); } catch (e) { console.error('inv', key, e); } I.err = ''; paint(); },
    e => { console.warn('inv listen', key, e && e.code); if (e && e.code === 'permission-denied') I.err = key; I.subs.delete(key); paint(); });
  I.subs.set(key, u);
}
const dget = d => { try { return d.data({serverTimestamps: 'estimate'}); } catch (e) { return d.data(); } };
const docOf = s => s.exists ? Object.assign(U.conv ? U.conv(dget(s)) : dget(s), {id: s.id, _pend: !!(s.metadata && s.metadata.hasPendingWrites)}) : null;
const putRoom = (cid, d) => { if (!I.rdocs.has(cid)) I.rdocs.set(cid, new Map()); if (d) I.rdocs.get(cid).set(d.id, d); };

function start() {
  stopSubs();
  Object.assign(I, {rooms: null, cat: null, counts: new Map(), rdocs: new Map(), hdr: new Map(), mine: [], err: '', loaded: false, room: null, sel: ''});
  if (!Z.K || !Z.started) return;
  const r = Z.role, me = (Z.u && Z.u.emp) || '';
  if (r === 'owner' || r === 'exec') {
    listen('inv/rooms', dref('inv/rooms'), s => { const d = docOf(s); I.rooms = d ? d.L || [] : null; });
    listen('inv/cat', dref('inv/cat'), s => { const d = docOf(s); I.cat = d ? {cats: d.cats || [], items: d.items || []} : null; });
    listen('invc', cref('invc'), s => {
      I.loaded = true;
      const m = new Map(s.docs.map(d => [d.id, Object.assign(U.conv(dget(d)), {id: d.id})]));
      I.counts = m;
      for (const id of m.keys()) listen('invr:' + id, cref(`invc/${id}/rooms`), q => {
        const mm = new Map(); q.docs.forEach(d => mm.set(d.id, Object.assign(U.conv(dget(d)), {id: d.id, _pend: !!(d.metadata && d.metadata.hasPendingWrites)}))); I.rdocs.set(id, mm);
      });
    });
  } else if (me) {
    listen('invme', dref('invme/' + me), s => {
      I.loaded = true;
      const d = docOf(s); I.mine = d ? (d.L || []) : [];
      for (const x of I.mine) {
        listen('invh:' + x.c, dref('invc/' + x.c), q => { const h = docOf(q); if (h) I.hdr.set(x.c, h); });
        listen(`invr:${x.c}:${x.r}`, dref(`invc/${x.c}/rooms/${x.r}`), q => putRoom(x.c, docOf(q)));
      }
    });
  }
}

/* ---------- reading the state ---------- */
const roomsList = () => (I.rooms && I.rooms.length ? I.rooms : DEF_ROOMS).filter(x => !x.off);
const catData = () => I.cat && I.cat.items ? I.cat : DEF_CAT;
const header = c => I.counts.get(c) || I.hdr.get(c) || null;
const roomDoc = (c, r) => (I.rdocs.get(c) || new Map()).get(r) || null;
const countList = () => [...I.counts.values()].sort((a, b) => (b.at || 0) - (a.at || 0));
const openCount = () => countList().find(c => c.st === 'open') || null;
const lastClosed = () => countList().find(c => c.st === 'closed') || null;
const roomIds = h => Object.entries(h.rooms || {}).sort((a, b) => (a[1].o ?? 99) - (b[1].o ?? 99)).map(([id]) => id);
const canEditAll = () => Z.role === 'owner' && !Z.viewAs;
/* rooms where the viewer counts, in a count that is still open */
function myRooms() {
  const me = ME(); if (!me || isBoss()) return [];
  return I.mine.map(x => ({c: x.c, r: x.r, h: I.hdr.get(x.c), d: roomDoc(x.c, x.r)})).filter(x => x.h && x.h.st === 'open' && x.d && x.d.st !== 'closed');
}
function itemsOf(cat, L, prev) {
  const out = (cat.items || []).filter(i => !i.off || (L[i.id] && L[i.id].q) || (prev[i.id] && prev[i.id].q)).map(i => ({k: i.id, n: i.n, c: i.c}));
  const seen = new Set(out.map(x => x.k));
  for (const src of [prev, L]) for (const [k, v] of Object.entries(src || {})) if (!seen.has(k)) { seen.add(k); out.push({k, n: v.n || '(کەلوپەلی سڕاوە)', c: v.c || 'cx', x: k.startsWith('x_')}); }
  return out;
}
const catName = (cat, id) => ((cat.cats || []).find(c => c.id === id) || {}).n || 'هی تر';
const catOrder = (cat, id) => { const i = (cat.cats || []).findIndex(c => c.id === id); return i < 0 ? 999 : i; };
const good = l => Math.max(0, (l.q || 0) - (l.r || 0) - (l.b || 0));
function totals(L) { let k = 0, q = 0, r = 0, b = 0; for (const l of Object.values(L || {})) { if (!l.q) continue; k++; q += l.q || 0; r += l.r || 0; b += l.b || 0; } return {k, q, r, b}; }

/* ---------- the draft: kept on the phone, sent to the server a moment after each change ---------- */
const DR = new Map(), timers = new Map();
const lsKey = (c, r) => `kz_inv_${Z.env}_${c}_${r}`;
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k); } catch (e) {} };
function editable(h, d) {
  if (!h || !d || h.st !== 'open' || d.st === 'closed') return false;
  if (canEditAll()) return true;
  if (Z.viewAs || isBoss()) return false;
  return (d.emps || []).includes(ME()) && (d.st === 'open' || d.st === 'ret');
}
function work(c, r) {
  const h = header(c), d = roomDoc(c, r), k = lsKey(c, r);
  if (!h || !d) return null;
  const ed = editable(h, d);
  if (!ed) { DR.delete(k); if (!canEditAll()) lsSet(k, null); return {L: d.L || {}, note: d.note || '', ed: false, h, d}; }
  let w = DR.get(k) || lsGet(k);
  if (!w || (d.dAt || 0) > (w.at || 0)) w = {L: clone(d.L || {}), note: d.note || '', at: d.dAt || 0};
  DR.set(k, w);
  if ((w.at || 0) > (d.dAt || 0) && !timers.has(k)) push(c, r, 400);
  return {L: w.L, note: w.note, ed: true, h, d, w};
}
function changed(c, r) { const k = lsKey(c, r), w = DR.get(k); if (!w) return; w.at = Date.now(); lsSet(k, w); push(c, r, 900); }
function push(c, r, ms) {
  const k = lsKey(c, r);
  clearTimeout(timers.get(k));
  timers.set(k, setTimeout(() => {
    timers.delete(k);
    const w = DR.get(k); if (!w) return;
    upd(`invc/${c}/rooms/${r}`, {L: w.L, note: w.note || '', dAt: w.at, by: Z.uid, up: TS()}).catch(() => {});
  }, ms));
}

/* ---------- the counting screen (phone first) ---------- */
function rowHTML(it, l, pv, ed, open) {
  l = l || {}; const q = l.q || 0, has = q > 0;
  const st = (f, v, lab) => ed
    ? `<div class="iv-st" aria-label="${lab}"><button type="button" data-inv="dec:${it.k}:${f}" aria-label="کەمکردنەوە">−</button><button type="button" class="iv-n" data-inv="num:${it.k}:${f}" aria-label="${lab}: ${v}">${N(v)}</button><button type="button" data-inv="inc:${it.k}:${f}" aria-label="زیادکردن">+</button></div>`
    : `<span class="iv-ro">${N(v)}</span>`;
  const cond = (l.r || l.b) ? `<span class="iv-tags">${l.r ? `<span class="tag w">چاککردنەوە ${N(l.r)}</span>` : ''}${l.b ? `<span class="tag r">تێکچوو ${N(l.b)}</span>` : ''}</span>` : '';
  const pvq = pv && pv.q != null ? `<small class="iv-pv">پێشتر ${N(pv.q)}</small>` : '';
  return `<div class="iv-row${has ? ' has' : ''}${open ? ' open' : ''}" data-k="${esc(it.k)}" data-s="${esc((it.n || '').toLowerCase())}">
    <div class="iv-top"><div class="iv-l"><b>${esc(it.n)}</b>${pvq}${cond}${l.t && !open ? `<small class="iv-t">${esc(l.t)}</small>` : ''}</div>${st('q', q, 'ژمارە')}</div>
    ${ed || l.r || l.b || l.t ? `<button type="button" class="iv-tg" data-inv="tog:${it.k}">${open ? 'داخستن' : 'دۆخ و تێبینی'}</button>` : ''}
    ${open ? `<div class="iv-x"><div class="iv-c"><span>باش</span><span class="iv-ro g">${N(good(l))}</span></div>
      <div class="iv-c"><span>پێویستی بە چاککردنەوە</span>${st('r', l.r || 0, 'پێویستی بە چاککردنەوە')}</div>
      <div class="iv-c"><span>تێکچوو</span>${st('b', l.b || 0, 'تێکچوو')}</div>
      ${ed ? `<input class="iv-in" data-invt="${esc(it.k)}" value="${esc(l.t || '')}" placeholder="تێبینی (نموونە: قاچێکی شکاوە)" maxlength="200">${it.x ? `<button type="button" class="btn sm warn" data-inv="delx:${it.k}">لابردنی ئەم کەلوپەلە</button>` : ''}` : (l.t ? `<p class="iv-t">${esc(l.t)}</p>` : '')}</div>` : ''}
  </div>`;
}
function countScreen(c, r) {
  const W = work(c, r);
  if (!W) return `<button class="btn sm" data-inv="back">‹ گەڕانەوە</button>${empty('ئامادە دەکرێت…')}`;
  const {h, d, L, ed} = W, cat = h.cat || catData(), prev = d.prev || {};
  const items = itemsOf(cat, L, prev);
  const cats = [...new Set(items.map(i => i.c))].sort((a, b) => catOrder(cat, a) - catOrder(cat, b));
  const q = I.q.trim().toLowerCase();
  const showCat = id => !I.cf || I.cf === id;
  let list = '';
  for (const cid of cats) {
    const its = items.filter(i => i.c === cid);
    list += `<section class="iv-sec" data-c="${esc(cid)}"${!q && !showCat(cid) ? ' hidden' : ''}><h4 class="iv-cat">${esc(catName(cat, cid))} <small>${N(its.filter(i => L[i.k] && L[i.k].q).length)}/${N(its.length)}</small></h4>${its.map(i => rowHTML(i, L[i.k], prev[i.k], ed, I.exp.has(i.k))).join('')}</section>`;
  }
  const t = totals(L), boss = isBoss();
  let ban = '';
  if (d.st === 'ret') ban = `<div class="warnbox"><b>گەڕێندرایەوە بۆ چاککردن</b>${d.mnote ? `<p style="margin:4px 0 0">${esc(d.mnote)}</p>` : ''}<p class="hint" style="margin:4px 0 0">چاکی بکە و دووبارە بینێرە.</p></div>`;
  else if (d.st === 'sub' && !ed) ban = '<div class="infobox">نێردرا بۆ پشکنین. ئەگەر بەڕێوەبەری کارگە شتێکی بوێت بۆت دەگەڕێنێتەوە.</div>';
  else if (d.st === 'sub' && ed) ban = '<div class="infobox">ئەم ژوورە نێردراوە. وەک بەڕێوەبەری کارگە دەتوانیت ژمارەکان ڕاست بکەیتەوە.</div>';
  else if (d.st === 'ok') ban = '<div class="infobox">✓ ئەم ژوورە پەسەندکراوە.</div>';
  else if (h.st === 'closed' || d.st === 'closed') ban = '<div class="infobox">ئەم جەردە داخراوە.</div>';
  const who = (d.emps || []).map(nameOf).join(' و ');
  const sendable = ed && !canEditAll();
  return `<div class="iv-wrap">
    <div class="shead"><div><button class="btn sm" data-inv="back">‹ گەڕانەوە</button></div><div class="tools">${stPill(d.st, d)}</div></div>
    <h2 class="iv-h">${esc(d.n)}</h2>
    <p class="hint" style="margin:0 0 10px">${esc(h.t || 'جەردی کەلوپەل')} · دوا ڕۆژ ${fmtD(h.due)} ${h.st === 'open' ? dueTag(h.due) : ''}${who ? ` · ${esc(who)}` : ''}</p>
    ${ban}
    <div class="iv-bar"><input type="search" id="invQ" placeholder="گەڕان بە ناوی کەلوپەل…" value="${esc(I.q)}" autocomplete="off">
      <div class="chips iv-chips"><button type="button" class="cf${!I.cf ? ' on' : ''}" data-inv="cf:">هەمووی</button>${cats.map(id => `<button type="button" class="cf${I.cf === id ? ' on' : ''}" data-inv="cf:${esc(id)}">${esc(catName(cat, id))}</button>`).join('')}</div></div>
    <div id="ivList">${list || empty('هێشتا هیچ کەلوپەلێک لە لیستەکەدا نییە.')}</div>
    <p class="iv-none hint" id="ivNone" hidden>هیچ کەلوپەلێک بەم ناوە نییە${ed ? ' — دەتوانیت خوارەوە زیادی بکەیت' : ''}.</p>
    ${ed ? '<button type="button" class="btn iv-add" data-inv="add">+ کەلوپەلێک کە لە لیستەکەدا نییە</button>' : ''}
    <div class="fld" style="margin-top:14px"><label for="invNote">تێبینی گشتی بۆ ئەم ژوورە</label>${ed ? `<textarea id="invNote" data-invt="_note" rows="2" maxlength="600" placeholder="هەر شتێک کە پێویستە بەڕێوەبەری کارگە بیزانێت">${esc(W.note || '')}</textarea>` : `<div class="cmsg">${esc(W.note || '—')}</div>`}</div>
    <div class="iv-foot"><div><b id="ivTot">${totTxt(t)}</b><small id="ivSave">${ed ? saveTxt(d) : ''}</small></div>
      ${sendable ? `<button class="btn pri" data-inv="submit">${d.st === 'ret' ? 'دووبارە ناردن' : 'ناردن بۆ پشکنین'}</button>` : ''}
      ${boss && d.st === 'sub' && canEditAll() ? `<button class="btn pri" data-a="invOk:${c}:${r}">پەسەندکردن</button>` : ''}</div>
  </div>`;
}
const totTxt = t => `${N(t.k)} جۆر · ${N(t.q)} دانە${t.r ? ` · ${N(t.r)} چاککردنەوە` : ''}${t.b ? ` · ${N(t.b)} تێکچوو` : ''}`;
const saveTxt = d => (d && d._pend) || !navigator.onLine ? 'لەسەر ئەم مۆبایلە پاشەکەوت کرا · کە ئینتەرنێت هات دەنێردرێت' : 'هەموو گۆڕانکارییەک پاشەکەوت کرا';

function refreshRow(k) {
  const {c, r} = I.room || {}; const W = c && work(c, r); if (!W) return;
  const row = $(`#ivList .iv-row[data-k="${CSS.escape(k)}"]`); if (!row) return paint(true);
  const it = itemsOf(W.h.cat || catData(), W.L, W.d.prev || {}).find(i => i.k === k);
  if (!it) { row.remove(); } else { row.outerHTML = rowHTML(it, W.L[k], (W.d.prev || {})[k], W.ed, I.exp.has(k)); }
  const t = $('#ivTot'); if (t) t.textContent = totTxt(totals(W.L));
  const s = $('#ivSave'); if (s) s.textContent = saveTxt({_pend: true});
}
function setLine(k, f, v) {
  const {c, r} = I.room; const W = work(c, r); if (!W || !W.ed) return;
  const l = Object.assign({q: 0, r: 0, b: 0}, W.L[k] || {});
  l[f] = Math.max(0, Math.min(99999, Math.round(+v || 0)));
  if (f === 'q') { let over = l.r + l.b - l.q; if (over > 0) { const cut = Math.min(l.b, over); l.b -= cut; over -= cut; l.r = Math.max(0, l.r - over); } }
  else if (l.r + l.b > l.q) l.q = l.r + l.b;
  if (!l.q && !l.t && !k.startsWith('x_')) delete W.L[k]; else W.L[k] = l;
  changed(c, r); refreshRow(k);
}
async function numAsk(k, f) {
  const {c, r} = I.room; const W = work(c, r); if (!W || !W.ed) return;
  const l = W.L[k] || {}, lab = {q: 'ژمارە', r: 'پێویستی بە چاککردنەوە', b: 'تێکچوو'}[f];
  const v = await ask(lab, `<div class="fld"><input id="ivNum" type="number" inputmode="numeric" min="0" step="1" value="${l[f] || 0}" style="font-size:22px;text-align:center"></div>`, 'باشە', {collect: m => m.querySelector('#ivNum').value});
  if (v == null || v === true) return;
  setLine(k, f, v);
}
async function addExtra() {
  const {c, r} = I.room; const W = work(c, r); if (!W || !W.ed) return;
  const cat = W.h.cat || catData();
  const v = await ask('کەلوپەلێکی تر', `<div class="fld"><label for="ivXn">ناوی کەلوپەل</label><input id="ivXn" maxlength="80" value="${esc(I.q)}"></div><div class="fld"><label for="ivXc">پۆل</label><select id="ivXc">${(cat.cats || []).map(x => `<option value="${esc(x.id)}">${esc(x.n)}</option>`).join('')}</select></div><div class="fld"><label for="ivXq">ژمارە</label><input id="ivXq" type="number" inputmode="numeric" min="1" value="1"></div>`,
    'زیادکردن', {collect: m => ({n: m.querySelector('#ivXn').value.trim(), c: m.querySelector('#ivXc').value, q: +m.querySelector('#ivXq').value || 1})});
  if (!v || !v.n) return;
  const k = 'x_' + rid(6);
  W.L[k] = {q: Math.max(1, Math.round(v.q)), r: 0, b: 0, n: v.n.slice(0, 80), c: v.c};
  I.q = ''; I.cf = '';
  changed(c, r); paint(true);
}
async function submit() {
  const {c, r} = I.room; const W = work(c, r); if (!W || !W.ed) return;
  const t = totals(W.L);
  const ok = await ask('ناردن بۆ پشکنین', `<p>${esc(W.d.n)}: ${totTxt(t)}.</p><p class="hint">دوای ناردن ناتوانیت دەستکاری بکەیت مەگەر بەڕێوەبەری کارگە بۆت بگەڕێنێتەوە.</p>`, 'ناردن');
  if (!ok) return;
  const k = lsKey(c, r); clearTimeout(timers.get(k)); timers.delete(k);
  const p = upd(`invc/${c}/rooms/${r}`, {L: W.L, note: W.note || '', dAt: Date.now(), by: Z.uid, up: TS(), st: 'sub', subAt: TS(), subBy: ME()});
  p.then(() => { lsSet(k, null); }).catch(() => {});
  U.notify('own', ME(), `${nameOf(ME())} جەردی «${W.d.n}»ی نارد بۆ پشکنین (${totTxt(t)})`, {t: 'جەردی کەلوپەل', link: '#s-inv'});
  toast(navigator.onLine ? 'نێردرا بۆ پشکنین' : 'پاشەکەوت کرا؛ کە ئینتەرنێت هات دەنێردرێت');
  I.room = null; paint(true);
}

/* fast taps on the counting screen: handled here so the page is not redrawn on each tap */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-inv]'); if (!b || !Z.started || !b.closest('#staffMain')) return;
  e.preventDefault();
  const [op, a1, a2] = b.dataset.inv.split(':');
  const R0 = I.room;
  if (op === 'room') { I.room = {c: a1, r: a2}; I.q = ''; I.cf = ''; I.exp = new Set(); window.scrollTo(0, 0); return paint(true); }
  if (op === 'back') { I.room = null; return paint(true); }
  if (op === 'sel') { I.sel = a1 || ''; window.scrollTo(0, 0); return paint(true); }
  if (!R0) return;
  if (op === 'inc' || op === 'dec') { const W = work(R0.c, R0.r); const cur = ((W && W.L[a1]) || {})[a2] || 0; return setLine(a1, a2, cur + (op === 'inc' ? 1 : -1)); }
  if (op === 'num') return numAsk(a1, a2);
  if (op === 'tog') { I.exp.has(a1) ? I.exp.delete(a1) : I.exp.add(a1); return refreshRow(a1); }
  if (op === 'cf') { I.cf = a1 || ''; I.q = ''; return paint(true); }
  if (op === 'add') return addExtra();
  if (op === 'delx') { const W = work(R0.c, R0.r); if (W && W.ed) { delete W.L[a1]; I.exp.delete(a1); changed(R0.c, R0.r); refreshRow(a1); } return; }
  if (op === 'submit') return submit();
});
document.addEventListener('input', e => {
  if (!I.room || !e.target.closest || !e.target.closest('#staffMain')) return;
  if (e.target.id === 'invQ') { I.q = e.target.value; return filterRows(); }
  const k = e.target.dataset && e.target.dataset.invt; if (!k) return;
  const W = work(I.room.c, I.room.r); if (!W || !W.ed) return;
  if (k === '_note') W.w.note = e.target.value.slice(0, 600);
  else { const l = W.L[k] || {q: 0, r: 0, b: 0}; l.t = e.target.value.slice(0, 200); if (!l.q && !l.t && !k.startsWith('x_')) delete W.L[k]; else W.L[k] = l; }
  changed(I.room.c, I.room.r);
});
function filterRows() {
  const q = I.q.trim().toLowerCase();
  let any = 0;
  $$('#ivList .iv-sec').forEach(s => {
    let n = 0;
    $$('.iv-row', s).forEach(r => { const hit = !q || r.dataset.s.includes(q); r.hidden = !hit; if (hit) n++; });
    s.hidden = q ? !n : !!(I.cf && s.dataset.c !== I.cf); if (!s.hidden) any += n;
  });
  const no = $('#ivNone'); if (no) no.hidden = !!any || !q;
}

/* ---------- a room seen by the manager / بینەر ---------- */
function roomTable(h, d) {
  const cat = h.cat || catData(), L = d.L || {}, prev = d.prev || {};
  const its = itemsOf(cat, L, prev).filter(i => (L[i.k] && (L[i.k].q || L[i.k].t)) || (prev[i.k] && prev[i.k].q)).sort((a, b) => catOrder(cat, a.c) - catOrder(cat, b.c));
  if (!its.length) return empty('هێشتا هیچ شتێک نەژمێردراوە.');
  let last = '', rows = '';
  for (const i of its) {
    if (i.c !== last) { last = i.c; rows += `<tr class="grp"><td colspan="7">${esc(catName(cat, i.c))}</td></tr>`; }
    const l = L[i.k] || {}, p = prev[i.k], df = p ? (l.q || 0) - (p.q || 0) : null;
    rows += `<tr><td>${esc(i.n)}${l.t ? `<br><small class="hint">${esc(l.t)}</small>` : ''}</td><td class="n">${N(l.q)}</td><td class="n">${N(good(l))}</td><td class="n">${l.r ? `<span class="tag w">${N(l.r)}</span>` : '0'}</td><td class="n">${l.b ? `<span class="tag r">${N(l.b)}</span>` : '0'}</td><td class="n">${p ? N(p.q) : '—'}</td><td class="n">${df == null ? '—' : df === 0 ? '0' : `<span class="tag ${df < 0 ? 'r' : 'g'}">${df > 0 ? '+' : ''}${N(df)}</span>`}</td></tr>`;
  }
  return `<div class="scroll"><table class="tbl"><thead><tr><th>کەلوپەل</th><th>کۆ</th><th>باش</th><th>چاککردنەوە</th><th>تێکچوو</th><th>پێشتر</th><th>جیاوازی</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function invView(c, r) {
  const h = header(c), d = roomDoc(c, r); if (!h || !d) return;
  const t = totals(d.L);
  const own = canEditAll();
  const body = `<p style="margin:0 0 8px">${stPill(d.st, d)} ${(d.emps || []).length ? esc(d.emps.map(nameOf).join(' و ')) : '<span class="hint">کەس دیاری نەکراوە</span>'}</p>
    <p class="hint" style="margin:0 0 10px">${totTxt(t)}${d.subAt ? ` · نێردرا ${fmtD(new Date(d.subAt).toISOString().slice(0, 10))}` : ''}</p>
    ${d.st === 'ret' && d.mnote ? `<div class="warnbox">تێبینی گەڕاندنەوە: ${esc(d.mnote)}</div>` : ''}
    ${roomTable(h, d)}
    ${d.note ? `<h4>تێبینی گشتی</h4><div class="cmsg">${esc(d.note)}</div>` : ''}`;
  const foot = (own && h.st === 'open' ? `${d.st === 'sub' ? `<button class="btn pri" data-a="invOk:${c}:${r}">پەسەندکردن</button><button class="btn" data-a="invRet:${c}:${r}">گەڕاندنەوە</button>` : ''}${d.st === 'ok' ? `<button class="btn" data-a="invRet:${c}:${r}">گەڕاندنەوە</button>` : ''}<button class="btn" data-a="invEdit:${c}:${r}">دەستکاری</button>` : '')
    + '<button class="btn" data-close>داخستن</button>';
  openView(`invroom:${c}:${r}`, `جەرد · ${d.n}`, body, foot);
}
async function invOk(c, r) {
  if (!canEditAll()) return;
  const d = roomDoc(c, r); if (!d) return;
  try { await upd(`invc/${c}/rooms/${r}`, {st: 'ok', okAt: TS(), okBy: Z.uid}); } catch (e) { return; }
  (d.emps || []).forEach(e => U.notify('emp', e, `جەردی «${d.n}» پەسەندکرا. سوپاس!`, {t: 'جەردی کەلوپەل', link: '#s-inv'}));
  toast('پەسەندکرا'); if (U.drawerKey && U.drawerKey()) closeDr(); if (I.room) I.room = null; paint(true);
}
async function invRet(c, r) {
  if (!canEditAll()) return;
  const d = roomDoc(c, r); if (!d) return;
  const note = await ask(`گەڕاندنەوەی «${d.n}»`, '<div class="fld"><label for="ivRn">چی چاک بکەن؟</label><textarea id="ivRn" rows="3" maxlength="400" placeholder="نموونە: کورسییەکانی ژووری پشوو دووبارە بژمێرە"></textarea></div>', 'گەڕاندنەوە', {collect: m => m.querySelector('#ivRn').value.trim() || false});
  if (!note) return;
  try { await upd(`invc/${c}/rooms/${r}`, {st: 'ret', mnote: note.slice(0, 400), retAt: TS()}); } catch (e) { return; }
  (d.emps || []).forEach(e => U.notify('emp', e, `جەردی «${d.n}» گەڕێندرایەوە: ${note}`.slice(0, 280), {t: 'جەردی کەلوپەل', link: '#s-inv'}));
  toast('گەڕێندرایەوە'); if (U.drawerKey && U.drawerKey()) closeDr(); paint(true);
}
function invEdit(c, r) { if (U.drawerKey && U.drawerKey()) closeDr(); I.room = {c, r}; I.q = ''; I.cf = ''; I.exp = new Set(); U.setView('inv'); }

/* ---------- a whole count ---------- */
function countSum(h) {
  const rd = I.rdocs.get(h.id) || new Map(), ids = roomIds(h);
  const n = {all: ids.length, ok: 0, sub: 0, ret: 0, open: 0, closed: 0}, T = {k: 0, q: 0, r: 0, b: 0};
  for (const id of ids) { const d = rd.get(id); const st = d ? (d.st === 'closed' ? d.fin || 'closed' : d.st) : 'open'; n[st] = (n[st] || 0) + 1; const t = totals(d && d.L); T.q += t.q; T.r += t.r; T.b += t.b; T.k += t.k; }
  return {n, T, rd, ids};
}
function repairRows(h) {
  const cat = h.cat || catData(), {rd, ids} = countSum(h), out = [];
  for (const id of ids) { const d = rd.get(id); if (!d) continue; const its = itemsOf(cat, d.L || {}, {}); for (const i of its) { const l = (d.L || {})[i.k]; if (l && (l.r || l.b)) out.push({room: d.n, n: i.n, c: catName(cat, i.c), r: l.r || 0, b: l.b || 0, t: l.t || ''}); } }
  return out;
}
function compRows(h) {
  const cat = h.cat || catData(), {rd, ids} = countSum(h), out = [];
  for (const id of ids) {
    const d = rd.get(id); if (!d) continue;
    const L = d.L || {}, prev = d.prev || {};
    if (!Object.keys(prev).length && !h.prev) continue;
    for (const i of itemsOf(cat, L, prev)) { const now = (L[i.k] || {}).q || 0, was = (prev[i.k] || {}).q || 0; if (now || was) out.push({room: d.n, n: i.n, c: catName(cat, i.c), was, now, df: now - was}); }
  }
  return out;
}
function countHTML(h, readOnly) {
  const {n, T, rd, ids} = countSum(h), own = canEditAll() && h.st === 'open' && !readOnly;
  const done = n.ok + (h.st === 'closed' ? 0 : 0);
  let out = `<div class="box"><div class="row-bar"><div><h3 style="margin:0">${esc(h.t || 'جەردی کەلوپەل')}</h3>
      <p class="hint" style="margin:2px 0 0">${h.st === 'open' ? `دوا ڕۆژ ${fmtD(h.due)} ${dueTag(h.due)}` : `داخرا${h.closedAt ? ' ' + fmtD(new Date(h.closedAt).toISOString().slice(0, 10)) : ''}`}</p></div>
      <div class="tools"><button class="btn sm" data-a="invXl:${h.id}">Excel</button>${own ? `<button class="btn sm" data-a="invRemind:${h.id}">بیرخستنەوە</button><button class="btn sm" data-a="invAsg:${h.id}">دابەشکردنی ژوورەکان</button><button class="btn sm warn" data-a="invClose:${h.id}">داخستنی جەرد</button>` : ''}</div></div>
    ${h.st === 'open' ? `<div class="iv-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${n.all}" aria-valuenow="${done}"><i style="width:${n.all ? Math.round(done / n.all * 100) : 0}%"></i></div>
    <p class="iv-cnt">${N(n.ok)} پەسەندکرا · ${N(n.sub)} چاوەڕێی پشکنین · ${N(n.ret)} گەڕێندرایەوە · ${N(n.open)} هێشتا لە ژماردندا — لە ${N(n.all)} ژوور</p>` : ''}
    <dl class="iv-kpi"><div><dt>کۆی دانە</dt><dd>${N(T.q)}</dd></div><div><dt>چاککردنەوە</dt><dd>${N(T.r)}</dd></div><div><dt>تێکچوو</dt><dd>${N(T.b)}</dd></div><div><dt>ژوور</dt><dd>${N(n.all)}</dd></div></dl></div>`;
  out += '<div class="list2 iv-grid">' + ids.map(id => {
    const d = rd.get(id) || {n: (h.rooms[id] || {}).n, emps: (h.rooms[id] || {}).e || [], st: 'open', L: {}};
    const st = d.st === 'closed' ? d.fin || 'closed' : d.st, t = totals(d.L);
    return `<div class="rq"><div class="r1"><b>${esc(d.n)}</b>${stPill(st, d)}</div>
      <div class="hint">${(d.emps || []).length ? esc(d.emps.map(nameOf).join(' و ')) : 'کەس دیاری نەکراوە'} · ${totTxt(t)}</div>
      <div class="acts"><button class="btn sm" data-a="invView:${h.id}:${id}">بینین</button>${own && st === 'sub' ? `<button class="btn sm pri" data-a="invOk:${h.id}:${id}">پەسەندکردن</button><button class="btn sm" data-a="invRet:${h.id}:${id}">گەڕاندنەوە</button>` : ''}${own ? `<button class="btn sm" data-inv="room:${h.id}:${id}">ژماردن / دەستکاری</button>` : ''}</div></div>`;
  }).join('') + '</div>';
  const rep = repairRows(h);
  out += `<div class="box" style="margin-top:16px"><h3>پێویستی بە چاککردنەوە و تێکچوو</h3>${rep.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>ژوور</th><th>کەلوپەل</th><th>چاککردنەوە</th><th>تێکچوو</th><th>تێبینی</th></tr></thead><tbody>${rep.map(x => `<tr><td>${esc(x.room)}</td><td>${esc(x.n)}</td><td class="n">${x.r ? `<span class="tag w">${N(x.r)}</span>` : '0'}</td><td class="n">${x.b ? `<span class="tag r">${N(x.b)}</span>` : '0'}</td><td>${esc(x.t)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint" style="margin:0">هیچ کەلوپەلێک بە پێویستی چاککردنەوە یان تێکچوو تۆمار نەکراوە.</p>'}</div>`;
  const cmp = compRows(h).filter(x => x.df);
  out += `<div class="box"><h3>بەراورد لەگەڵ جەردی پێشوو</h3>${!h.prev ? '<p class="hint" style="margin:0">ئەمە یەکەم جەردە؛ جەردی داهاتوو لەگەڵ ئەمە بەراورد دەکرێت.</p>' : cmp.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>ژوور</th><th>کەلوپەل</th><th>پێشتر</th><th>ئێستا</th><th>جیاوازی</th></tr></thead><tbody>${cmp.map(x => `<tr><td>${esc(x.room)}</td><td>${esc(x.n)}</td><td class="n">${N(x.was)}</td><td class="n">${N(x.now)}</td><td class="n"><span class="tag ${x.df < 0 ? 'r' : 'g'}">${x.df > 0 ? '+' : ''}${N(x.df)}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="hint" style="margin:0">هیچ جیاوازییەک لەگەڵ جەردی پێشوو نییە.</p>'}</div>`;
  return out;
}

/* ---------- the section ---------- */
function viewInv() {
  if (I.room) return countScreen(I.room.c, I.room.r);
  if (!isBoss()) return mineHTML();
  if (I.err && !I.loaded) return `<div class="shead"><h2>جەردی کەلوپەل</h2></div><div class="warnbox">داتای جەرد نەهێنرا (دەسەڵاتی پێویست لە سێرڤەر نییە). ئەگەر ئەم بەشە تازە زیاد کراوە، یاساکانی پاراستنی Firestore بۆ جەرد هێشتا دانەنراون.</div>`;
  if (I.sel && I.counts.get(I.sel)) return `<div class="shead"><div><button class="btn sm" data-inv="sel:">‹ گەڕانەوە</button></div></div>${countHTML(I.counts.get(I.sel), true)}`;
  const own = canEditAll();
  const tl = [['now', 'جەردی ئێستا'], ['hist', 'جەردەکانی پێشوو'], ...(own ? [['set', 'ژوورەکان و کەلوپەل']] : [])];
  const t = curTab('inv', 'now');
  let h = `<div class="shead"><h2>جەردی کەلوپەل</h2>${own && !openCount() ? '<div class="tools"><button class="btn pri" data-a="invNew">جەردێکی نوێ دەستپێبکە</button></div>' : ''}</div>` + tabs('inv', tl);
  if (t === 'hist') {
    const L = countList().filter(c => c.st === 'closed');
    h += L.length ? `<div class="list2">${L.map(c => { const s = countSum(c); return `<div class="rq"><div class="r1"><b>${esc(c.t || 'جەرد')}</b>${pill('داخرا', 'new')}</div><div class="hint">دەستپێکرد ${fmtD(new Date(c.at || Date.now()).toISOString().slice(0, 10))}${c.closedAt ? ` · داخرا ${fmtD(new Date(c.closedAt).toISOString().slice(0, 10))}` : ''} · ${N(s.n.all)} ژوور · ${N(s.T.q)} دانە</div><div class="acts"><button class="btn sm" data-inv="sel:${c.id}">بینین</button><button class="btn sm" data-a="invXl:${c.id}">Excel</button></div></div>`; }).join('')}</div>` : empty('هێشتا هیچ جەردێک دانەخراوە.');
  } else if (t === 'set' && own) h += setupHTML();
  else {
    const oc = openCount();
    if (oc) h += countHTML(oc);
    else if (!I.loaded) h += empty('ئامادە دەکرێت…');
    else h += empty(own ? 'ئێستا هیچ جەردێک کراوە نییە. بە «جەردێکی نوێ دەستپێبکە» ژوورەکان دابەش بکە و دوا ڕۆژ دیاری بکە.' : 'ئێستا هیچ جەردێک کراوە نییە.');
  }
  return h;
}
function mineHTML() {
  const L = myRooms();
  let h = '<div class="shead"><h2>جەردی کەلوپەل</h2></div>';
  if (!L.length) return h + empty(I.loaded ? 'ئێستا هیچ ژوورێکت بۆ جەرد پێ نەسپێردراوە.' : 'ئامادە دەکرێت…');
  h += '<p class="hint">ئەم ژوورانەت پێ سپێردراوە. هەموو کەلوپەلەکانی ناو ژوورەکە بژمێرە، دۆخی هەر شتێک دیاری بکە و لە کۆتاییدا بینێرە. ئەوەی دەینووسیت لەسەر مۆبایلەکەت پاشەکەوت دەبێت، تەنانەت بێ ئینتەرنێتیش.</p><div class="list2">';
  h += L.map(x => { const t = totals(x.d.L); const go = x.d.st === 'open' || x.d.st === 'ret';
    return `<div class="rq"><div class="r1"><b>${esc(x.d.n)}</b>${stPill(x.d.st, x.d)}</div><div class="hint">${esc(x.h.t || '')} · دوا ڕۆژ ${fmtD(x.h.due)} ${dueTag(x.h.due)}</div>${t.k ? `<div class="hint">${totTxt(t)}</div>` : ''}${x.d.st === 'ret' && x.d.mnote ? `<div class="warnbox" style="margin:6px 0 0">${esc(x.d.mnote)}</div>` : ''}
      <div class="acts"><button class="btn ${go ? 'pri' : 'sm'}" data-inv="room:${x.c}:${x.r}">${go ? (t.k ? 'بەردەوامبوون لە ژماردن' : 'دەستپێکردنی ژماردن') : 'بینین'}</button></div></div>`; }).join('');
  return h + '</div>';
}
function homeCard() {
  const L = myRooms().filter(x => x.d.st === 'open' || x.d.st === 'ret');
  if (!L.length) return '';
  return `<div class="box iv-home"><div class="row-bar"><h3 style="margin:0">جەردی کەلوپەل</h3><button class="btn sm pri" data-nav="inv">بڕۆ بۆ جەرد</button></div>
    <p style="margin:8px 0 0">${L.map(x => `<b>${esc(x.d.n)}</b>${x.d.st === 'ret' ? ' <span class="tag w">گەڕێندرایەوە</span>' : ''}`).join('، ')} · دوا ڕۆژ ${fmtD(L[0].h.due)} ${dueTag(L[0].h.due)}</p></div>`;
}

/* ---------- rooms and catalogue (factory manager) ---------- */
function setupHTML() {
  const rooms = roomsList(), cat = catData();
  return `<div class="box"><div class="row-bar"><h3 style="margin:0">ژوورەکان (${N(rooms.length)})</h3><button class="btn sm" data-a="invRooms">دەستکاریکردن</button></div>
      <div class="o-chips iv-rl">${rooms.map(x => `<span class="iv-chip">${esc(x.n)}</span>`).join('')}</div>${!I.rooms ? '<p class="hint" style="margin:8px 0 0">ئەمە لیستی سەرەتاییە؛ هەر کاتێک بتەوێت بیگۆڕە.</p>' : ''}</div>
    <div class="box"><div class="row-bar"><h3 style="margin:0">کەلوپەل (${N(cat.items.filter(i => !i.off).length)})</h3><button class="btn sm" data-a="invCat">دەستکاریکردن</button></div>
      ${(cat.cats || []).map(c => { const its = cat.items.filter(i => i.c === c.id && !i.off); return `<h4 class="iv-cat">${esc(c.n)} <small>${N(its.length)}</small></h4><div class="iv-rl">${its.map(i => `<span class="iv-chip">${esc(i.n)}</span>`).join('') || '<span class="hint">—</span>'}</div>`; }).join('')}
      <p class="hint" style="margin:10px 0 0">ئەوەی لە کاتی ژماردندا زیاد دەکرێت و لێرەدا نییە، لە ڕاپۆرتەکەدا بە ناوی خۆیەوە دەردەکەوێت. هیچ نرخێک لەم بەشەدا تۆمار ناکرێت.</p></div>`;
}
function invRooms() {
  if (!canEditAll()) return;
  const L = roomsList();
  const row = x => `<div class="iv-er" data-id="${esc(x.id)}"><input class="ivRn" value="${esc(x.n)}" maxlength="60" aria-label="ناوی ژوور"><button type="button" class="btn sm" data-a="invMv:-1" aria-label="بۆ سەرەوە">▲</button><button type="button" class="btn sm" data-a="invMv:1" aria-label="بۆ خوارەوە">▼</button><button type="button" class="btn sm warn" data-a="invRm" aria-label="لابردن">✕</button></div>`;
  openForm('invrooms', 'ژوورەکان', `<div id="ivRooms">${L.map(row).join('')}</div><button type="button" class="btn sm" data-a="invAddRoom">+ ژوورێکی نوێ</button><p class="hint">لابردنی ژوورێک جەردە کۆنەکان ناگۆڕێت.</p>`,
    '<button class="btn pri" data-a="invRoomsSave">پاشەکەوتکردن</button><button class="btn" data-close>داخستن</button>');
}
function invMv(dir, el) { const r = el.closest('.iv-er'); if (!r) return; const o = +dir < 0 ? r.previousElementSibling : r.nextElementSibling; if (!o) return; +dir < 0 ? o.before(r) : o.after(r); }
function invRm(el) { const r = el.closest('.iv-er, .iv-ei'); if (r) { r.hidden = true; r.dataset.off = '1'; } }
function invAddRoom() { $('#ivRooms').insertAdjacentHTML('beforeend', `<div class="iv-er" data-id="r${rid(6)}"><input class="ivRn" value="" maxlength="60" placeholder="ناوی ژوور" aria-label="ناوی ژوور"><button type="button" class="btn sm" data-a="invMv:-1">▲</button><button type="button" class="btn sm" data-a="invMv:1">▼</button><button type="button" class="btn sm warn" data-a="invRm">✕</button></div>`); $('#ivRooms .iv-er:last-child input').focus(); }
async function invRoomsSave() {
  if (!canEditAll()) return;
  const old = I.rooms && I.rooms.length ? I.rooms : DEF_ROOMS, seen = new Set();
  const L = $$('#ivRooms .iv-er').map(r => ({id: r.dataset.id, n: r.querySelector('input').value.trim(), off: r.dataset.off === '1'})).filter(x => x.n);
  L.forEach(x => seen.add(x.id));
  for (const o of old) if (!seen.has(o.id)) L.push(Object.assign({}, o, {off: true}));
  const clean = L.map(x => x.off ? {id: x.id, n: x.n, off: true} : {id: x.id, n: x.n.slice(0, 60)});
  if (!clean.some(x => !x.off)) return toast('لانیکەم یەک ژوور پێویستە', true);
  try { await U.put('inv/rooms', {L: clean, up: TS(), by: Z.uid}); } catch (e) { return; }
  I.rooms = clean; toast('پاشەکەوت کرا'); closeDr(); paint(true);
}
function invCat() {
  if (!canEditAll()) return;
  const cat = catData();
  const item = i => `<div class="iv-ei" data-id="${esc(i.id)}"><input value="${esc(i.n)}" maxlength="80" aria-label="ناوی کەلوپەل"><button type="button" class="btn sm warn" data-a="invRm" aria-label="لابردن">✕</button></div>`;
  const sec = c => `<section class="iv-ec" data-id="${esc(c.id)}"><div class="iv-eh"><input class="ivCn" value="${esc(c.n)}" maxlength="50" aria-label="ناوی پۆل"></div><div class="iv-eis">${cat.items.filter(i => i.c === c.id && !i.off).map(item).join('')}</div><button type="button" class="btn sm" data-a="invAddItem">+ کەلوپەل</button></section>`;
  openForm('invcat', 'کەلوپەل و پۆلەکان', `<div id="ivCat">${(cat.cats || []).map(sec).join('')}</div><button type="button" class="btn sm" data-a="invAddCat">+ پۆلێکی نوێ</button><p class="hint">بۆ گۆڕینی ناوێک تەنها بینووسەرەوە. لابردنی کەلوپەلێک ژمارە کۆنەکانی ناسڕێتەوە.</p>`,
    '<button class="btn pri" data-a="invCatSave">پاشەکەوتکردن</button><button class="btn" data-close>داخستن</button>');
}
function invAddItem(el) { const s = el.closest('.iv-ec'); s.querySelector('.iv-eis').insertAdjacentHTML('beforeend', `<div class="iv-ei" data-id="i${rid(6)}"><input value="" maxlength="80" placeholder="ناوی کەلوپەل" aria-label="ناوی کەلوپەل"><button type="button" class="btn sm warn" data-a="invRm">✕</button></div>`); s.querySelector('.iv-ei:last-child input').focus(); }
function invAddCat() { $('#ivCat').insertAdjacentHTML('beforeend', `<section class="iv-ec" data-id="c${rid(5)}"><div class="iv-eh"><input class="ivCn" value="" maxlength="50" placeholder="ناوی پۆل" aria-label="ناوی پۆل"></div><div class="iv-eis"></div><button type="button" class="btn sm" data-a="invAddItem">+ کەلوپەل</button></section>`); $('#ivCat .iv-ec:last-child input').focus(); }
async function invCatSave() {
  if (!canEditAll()) return;
  const old = catData(), cats = [], items = [], seen = new Set();
  for (const s of $$('#ivCat .iv-ec')) {
    const cn = s.querySelector('.ivCn').value.trim(); if (!cn) continue;
    cats.push({id: s.dataset.id, n: cn.slice(0, 50)});
    for (const r of $$('.iv-ei', s)) { const n = r.querySelector('input').value.trim(); if (!n) continue; seen.add(r.dataset.id); items.push(r.dataset.off === '1' ? {id: r.dataset.id, n, c: s.dataset.id, off: true} : {id: r.dataset.id, n: n.slice(0, 80), c: s.dataset.id}); }
  }
  if (!cats.length) return toast('لانیکەم یەک پۆل پێویستە', true);
  for (const i of old.items) if (!seen.has(i.id)) items.push(Object.assign({}, i, {off: true}));
  const cat = {cats, items};
  const b = batch().set('inv/cat', {cats, items, up: TS(), by: Z.uid});
  const oc = openCount(); if (oc) b.update('invc/' + oc.id, {cat});   // the people counting now see the new list too
  try { await b.commit(); } catch (e) { return; }
  I.cat = cat; toast('پاشەکەوت کرا'); closeDr(); paint(true);
}

/* ---------- opening a count, giving out the rooms, closing ---------- */
function asgForm(h) {
  const ppl = people().map(e => ({id: e.id, n: e.n, acc: !!(E(e.id) || {}).uid}));
  const sel = (cls, v) => `<select class="${cls}"><option value="">—</option>${ppl.map(p => `<option value="${esc(p.id)}"${p.id === v ? ' selected' : ''}>${esc(p.n)}${p.acc ? '' : ' (بێ هەژمار)'}</option>`).join('')}</select>`;
  const base = h || lastClosed();
  const rooms = roomsList();
  if (h) for (const id of roomIds(h)) if (!rooms.some(x => x.id === id)) rooms.push({id, n: h.rooms[id].n});
  return rooms.map(x => { const p = base && base.rooms && base.rooms[x.id]; const e = (p && p.e) || []; const inc = h ? !!p : true;
    return `<div class="iv-ar" data-id="${esc(x.id)}" data-n="${esc(x.n)}"><label class="chk"><input type="checkbox" class="ivInc"${inc ? ' checked' : ''}> ${esc(x.n)}</label><div class="iv-as">${sel('ivE1', e[0] || '')}${sel('ivE2', e[1] || '')}</div></div>`; }).join('');
}
function invNew() {
  if (!canEditAll()) return;
  if (openCount()) return toast('جەردێکی کراوە هەیە؛ سەرەتا ئەوە دابخە', true);
  const due = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  openForm('invnew', 'جەردێکی نوێ', `<div class="grid3"><div class="fld"><label for="ivT">ناو</label><input id="ivT" maxlength="80" value="جەردی کەلوپەل ${today().slice(0, 4)}"></div><div class="fld"><label for="ivD">دوا ڕۆژ</label><input id="ivD" type="date" value="${due}" min="${today()}"></div></div>
    <p class="hint">بۆ هەر ژوورێک یەک یان دوو کەس هەڵبژێرە. هەر کەسێک تەنها ژووری خۆی دەبینێت و ئاگادارکردنەوەی بۆ دەچێت. ژوورێک کە کەسی بۆ دیاری نەکەیت خۆت دەیژمێریت.</p><div id="ivAsg">${asgForm(null)}</div>`,
    '<button class="btn pri" data-a="invCreate">دەستپێکردن و ناردنی ئاگادارکردنەوە</button><button class="btn" data-close>داخستن</button>');
}
function readAsg() {
  const out = {};
  $$('#ivAsg .iv-ar').forEach((r, i) => { if (!r.querySelector('.ivInc').checked) return; const e = [...new Set([r.querySelector('.ivE1').value, r.querySelector('.ivE2').value].filter(Boolean))]; out[r.dataset.id] = {n: r.dataset.n, e, o: i}; });
  return out;
}
function prevOf(prevId, rid0) {
  const d = prevId && (I.rdocs.get(prevId) || new Map()).get(rid0); if (!d) return {};
  const o = {}; for (const [k, l] of Object.entries(d.L || {})) if (l.q) o[k] = Object.assign({q: l.q}, l.n ? {n: l.n, c: l.c || 'c8'} : {});
  return o;
}
function meDocs(b, rooms, cid, oldWho) {
  const map = {};
  for (const [r, x] of Object.entries(rooms)) for (const e of x.e) (map[e] = map[e] || []).push({c: cid, r});
  for (const e of new Set([...oldWho, ...Object.keys(map)])) b.set('invme/' + e, {L: map[e] || [], up: TS()});
  return Object.keys(map);
}
async function invCreate() {
  if (!canEditAll() || openCount()) return;
  const t = $('#ivT').value.trim() || 'جەردی کەلوپەل', due = $('#ivD').value, rooms = readAsg();
  if (!due) return toast('دوا ڕۆژ دیاری بکە', true);
  if (!Object.keys(rooms).length) return toast('لانیکەم یەک ژوور هەڵبژێرە', true);
  const cid = today().replace(/-/g, '') + '_' + rid(4), prev = lastClosed(), b = batch();
  if (!I.rooms) b.set('inv/rooms', {L: DEF_ROOMS, up: TS(), by: Z.uid});
  if (!I.cat) b.set('inv/cat', Object.assign({}, DEF_CAT, {up: TS(), by: Z.uid}));
  const who = meDocs(b, rooms, cid, []);
  b.set('invc/' + cid, {t: t.slice(0, 80), due, st: 'open', at: TS(), by: Z.uid, who, rooms, cat: catData(), prev: prev ? prev.id : ''});
  for (const [r, x] of Object.entries(rooms)) b.set(`invc/${cid}/rooms/${r}`, {r, n: x.n, emps: x.e, st: 'open', L: {}, note: '', mnote: '', prev: prevOf(prev && prev.id, r), dAt: 0, up: TS()});
  try { await b.commit(); } catch (e) { return; }
  for (const [, x] of Object.entries(rooms)) x.e.forEach(e => U.notify('emp', e, `تۆ بۆ جەردی کەلوپەلی «${x.n}» دیاری کرایت. دوا ڕۆژ ${fmtD(due)}.`, {t: 'جەردی کەلوپەل', link: '#s-inv'}));
  toast('جەرد دەستی پێکرد و ئاگادارکردنەوە نێردرا'); closeDr(); Z.tab.inv = 'now'; paint(true);
}
function invAsg(cid) {
  const h = I.counts.get(cid); if (!canEditAll() || !h || h.st !== 'open') return;
  openForm('invasg', 'دابەشکردنی ژوورەکان', `<div class="fld"><label for="ivD">دوا ڕۆژ</label><input id="ivD" type="date" value="${esc(h.due || '')}"></div><div id="ivAsg">${asgForm(h)}</div>`,
    `<button class="btn pri" data-a="invAsgSave:${cid}">پاشەکەوتکردن</button><button class="btn" data-close>داخستن</button>`);
}
async function invAsgSave(cid) {
  const h = I.counts.get(cid); if (!canEditAll() || !h || h.st !== 'open') return;
  const rooms = readAsg(), due = $('#ivD').value || h.due, rd = I.rdocs.get(cid) || new Map();
  if (!Object.keys(rooms).length) return toast('لانیکەم یەک ژوور هەڵبژێرە', true);
  const gone = roomIds(h).filter(r => !rooms[r]), lost = gone.filter(r => Object.keys((rd.get(r) || {}).L || {}).length);
  if (lost.length && !await ask('لابردنی ژوور', `<p>ئەم ژوورانە ژمارەیان تێدا تۆمار کراوە و دەسڕێنەوە: ${esc(lost.map(r => h.rooms[r].n).join('، '))}</p>`, 'لابردن', {cls: 'warn'})) return;
  const b = batch(), oldWho = h.who || [];
  const who = meDocs(b, rooms, cid, oldWho);
  b.update('invc/' + cid, {rooms, who, due});
  for (const [r, x] of Object.entries(rooms)) {
    if (rd.get(r)) b.update(`invc/${cid}/rooms/${r}`, {emps: x.e, n: x.n});
    else b.set(`invc/${cid}/rooms/${r}`, {r, n: x.n, emps: x.e, st: 'open', L: {}, note: '', mnote: '', prev: prevOf(h.prev, r), dAt: 0, up: TS()});
  }
  gone.forEach(r => b.del(`invc/${cid}/rooms/${r}`));
  try { await b.commit(); } catch (e) { return; }
  for (const [r, x] of Object.entries(rooms)) { const before = ((h.rooms[r] || {}).e) || []; x.e.filter(e => !before.includes(e)).forEach(e => U.notify('emp', e, `تۆ بۆ جەردی کەلوپەلی «${x.n}» دیاری کرایت. دوا ڕۆژ ${fmtD(due)}.`, {t: 'جەردی کەلوپەل', link: '#s-inv'})); }
  toast('پاشەکەوت کرا'); closeDr(); paint(true);
}
async function invRemind(cid) {
  const h = I.counts.get(cid); if (!canEditAll() || !h) return;
  const rd = I.rdocs.get(cid) || new Map(), L = roomIds(h).map(r => rd.get(r)).filter(d => d && (d.st === 'open' || d.st === 'ret') && (d.emps || []).length);
  if (!L.length) return toast('هەموو ژوورەکان نێردراون');
  const ok = await ask('بیرخستنەوە', `<p>ئاگادارکردنەوە بۆ بەرپرسیارانی ئەم ژوورانە دەچێت: ${esc(L.map(d => d.n).join('، '))}</p>`, 'ناردن');
  if (!ok) return;
  L.forEach(d => d.emps.forEach(e => U.notify('emp', e, `بیرخستنەوە: جەردی «${d.n}» تا ${fmtD(h.due)} تەواو بکە و بینێرە.`, {t: 'جەردی کەلوپەل', link: '#s-inv'})));
  toast('بیرخستنەوە نێردرا');
}
async function invClose(cid) {
  const h = I.counts.get(cid); if (!canEditAll() || !h || h.st !== 'open') return;
  const {n, rd, ids} = countSum(h), left = n.all - n.ok;
  const ok = await ask('داخستنی جەرد', `<p>دوای داخستن کەس ناتوانێت دەستکاری بکات و ئەم جەردە دەچێتە «جەردەکانی پێشوو»؛ جەردی داهاتوو لەگەڵ ئەمە بەراورد دەکرێت.</p>${left ? `<div class="warnbox">${N(left)} ژوور هێشتا پەسەند نەکراوە؛ ژمارەکانیان وەک خۆی دەمێننەوە.</div>` : ''}`, 'داخستن', {cls: 'warn'});
  if (!ok) return;
  const b = batch();
  b.update('invc/' + cid, {st: 'closed', closedAt: TS(), closedBy: Z.uid});
  for (const r of ids) { const d = rd.get(r); if (d) b.update(`invc/${cid}/rooms/${r}`, {st: 'closed', fin: d.st === 'closed' ? d.fin || 'ok' : d.st}); }
  for (const e of h.who || []) b.set('invme/' + e, {L: [], up: TS()});
  try { await b.commit(); } catch (e) { return; }
  toast('جەرد داخرا'); paint(true);
}

/* ---------- Excel: one click, every sheet ---------- */
async function invXl(cid) {
  const h = I.counts.get(cid); if (!h || !isBoss()) return;
  if (!KZS.rep || !KZS.rep.xlBook) return toast('Excel ئامادە نییە', true);
  const cat = h.cat || catData(), {rd, ids, n, T} = countSum(h);
  const docs = ids.map(id => rd.get(id) || {id, n: h.rooms[id].n, emps: h.rooms[id].e || [], st: 'open', L: {}, prev: {}});
  const sub = `${h.t || ''} · دوا ڕۆژ ${fmtD(h.due)} · ${h.st === 'closed' ? 'داخراوە' : 'کراوەیە'} · دەرهێنان ${fmtD(today())}`;
  const stN = d => (ST[d.st === 'closed' ? d.fin || 'closed' : d.st] || ST.open)[0];
  const ord = (a, b) => catOrder(cat, a.c) - catOrder(cat, b.c) || (a.n || '').localeCompare(b.n || '', 'ckb');
  const s1 = docs.map((d, i) => { const t = totals(d.L); return [i + 1, d.n, (d.emps || []).map(nameOf).join('، '), stN(d), t.k, t.q, t.q - t.r - t.b, t.r, t.b, d.note || '']; });
  s1.push(['', 'کۆ', '', `${n.ok}/${n.all} پەسەندکرا`, '', T.q, T.q - T.r - T.b, T.r, T.b, '']);
  const s2 = [], s4 = [], s5 = [], byItem = new Map();
  for (const d of docs) {
    const L = d.L || {}, prev = d.prev || {};
    for (const i of itemsOf(cat, L, prev).sort(ord)) {
      const l = L[i.k] || {}, was = (prev[i.k] || {}).q || 0, now = l.q || 0;
      if (now || l.t) s2.push([d.n, catName(cat, i.c), i.n, now, good(l), l.r || 0, l.b || 0, l.t || '']);
      if (l.r || l.b) s4.push([d.n, catName(cat, i.c), i.n, l.r || 0, l.b || 0, l.t || '']);
      if (h.prev && (now || was) && now !== was) s5.push([d.n, catName(cat, i.c), i.n, was, now, now - was]);
      const key = i.x ? 'n:' + i.n : i.k;
      const a = byItem.get(key) || {c: i.c, n: i.n, q: 0, g: 0, r: 0, b: 0, was: 0, rooms: 0};
      a.q += now; a.g += good(l); a.r += l.r || 0; a.b += l.b || 0; a.was += was; if (now) a.rooms++;
      byItem.set(key, a);
    }
  }
  const s3 = [...byItem.values()].filter(a => a.q || a.was).sort(ord).map(a => [catName(cat, a.c), a.n, a.q, a.g, a.r, a.b, h.prev ? a.was : '', h.prev ? a.q - a.was : '', a.rooms]);
  const C2 = s => new Set(s);
  const diffFill = col => (r, c, v) => c === col && typeof v === 'number' && v ? {fg: v < 0 ? 'FFB3372A' : 'FF2E7D45'} : null;
  const sheets = [
    {name: 'پوختە', title: 'جەردی کەلوپەل · پوختە', sub, land: true, head: ['#', 'ژوور', 'بەرپرسیار', 'دۆخ', 'جۆری کەلوپەل', 'کۆی دانە', 'باش', 'پێویستی بە چاککردنەوە', 'تێکچوو', 'تێبینی'], rows: s1, widths: [5, 26, 26, 16, 12, 11, 10, 14, 10, 34], center: C2([0, 3, 4, 5, 6, 7, 8]), wrap: C2([2, 9]),
      fills: (r, c) => r === s1.length - 1 ? {bg: 'FFEFECDF'} : null},
    {name: 'بەپێی ژوور', title: 'جەردی کەلوپەل · بەپێی ژوور', sub, land: true, head: ['ژوور', 'پۆل', 'کەلوپەل', 'کۆ', 'باش', 'پێویستی بە چاککردنەوە', 'تێکچوو', 'تێبینی'], rows: s2, widths: [24, 20, 28, 9, 9, 14, 10, 34], center: C2([3, 4, 5, 6]), wrap: C2([7]),
      fills: (r, c, v) => (c === 5 || c === 6) && v ? {fg: c === 5 ? 'FFBD820F' : 'FFB3372A'} : null},
    {name: 'بەپێی کەلوپەل', title: 'جەردی کەلوپەل · کۆی هەر کەلوپەلێک', sub, land: true, head: ['پۆل', 'کەلوپەل', 'کۆ', 'باش', 'پێویستی بە چاککردنەوە', 'تێکچوو', 'جەردی پێشوو', 'جیاوازی', 'لە چەند ژوور'], rows: s3, widths: [20, 28, 9, 9, 14, 10, 12, 10, 12], center: C2([2, 3, 4, 5, 6, 7, 8]), fills: diffFill(7)},
    {name: 'چاککردنەوە و تێکچوو', title: 'جەردی کەلوپەل · پێویستی بە چاککردنەوە و تێکچوو', sub, land: true, head: ['ژوور', 'پۆل', 'کەلوپەل', 'پێویستی بە چاککردنەوە', 'تێکچوو', 'تێبینی'], rows: s4.length ? s4 : [['هیچ', '', '', '', '', '']], widths: [24, 20, 28, 14, 10, 40], center: C2([3, 4]), wrap: C2([5])},
    {name: 'بەراورد', title: 'جەردی کەلوپەل · بەراورد لەگەڵ جەردی پێشوو', sub: h.prev ? sub : 'ئەمە یەکەم جەردە؛ هیچ جەردێکی پێشوو نییە بۆ بەراورد.', land: true, head: ['ژوور', 'پۆل', 'کەلوپەل', 'جەردی پێشوو', 'ئێستا', 'جیاوازی'], rows: s5.length ? s5 : [[h.prev ? 'هیچ جیاوازییەک نییە' : '—', '', '', '', '', '']], widths: [24, 20, 28, 12, 10, 10], center: C2([3, 4, 5]), fills: diffFill(5)}
  ];
  await KZS.rep.xlBook(`جەردی کەلوپەل ${h.t || ''} ${today()}`, sheets);
}

/* ---------- styles ---------- */
const css = `
.iv-wrap{max-width:780px}
.iv-h{margin:4px 0 2px}
.iv-bar{position:sticky;top:0;z-index:5;background:var(--bg);padding:8px 0 6px;margin:0 0 6px}
.iv-bar input[type=search]{width:100%;font-size:16px;margin-bottom:8px}
.iv-chips{flex-wrap:nowrap;overflow-x:auto;padding-bottom:4px;scrollbar-width:none}
.iv-chips .cf{flex:0 0 auto;min-height:36px;padding:3px 12px;font-size:14px}
.iv-cat{margin:16px 0 6px;font-size:15px;font-weight:normal;color:var(--mut)}
.iv-cat small{font-size:12.5px;border:1px solid var(--line);border-radius:99px;padding:0 7px;margin-inline-start:4px}
.iv-row{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:8px 10px;margin:0 0 8px}
.iv-row.has{border-color:color-mix(in srgb,var(--done) 45%,var(--line))}
.iv-top{display:flex;align-items:center;gap:10px;justify-content:space-between}
.iv-l{min-width:0;display:flex;flex-direction:column;gap:2px}
.iv-l b{font-weight:normal;font-size:16.5px;line-height:1.35}
.iv-pv{font-size:12.5px;color:var(--mut)}
.iv-t{font-size:13px;color:var(--mut);white-space:pre-wrap;margin:0}
.iv-tags{display:flex;gap:4px;flex-wrap:wrap}
.iv-st{display:flex;align-items:center;gap:4px;flex:0 0 auto;direction:ltr}
.iv-st button{width:46px;height:46px;border-radius:12px;border:1px solid var(--line);background:var(--soft);font-size:24px;line-height:1;color:var(--ink);touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.iv-st button:active{transform:scale(.94)}
.iv-st .iv-n{width:58px;background:var(--card);font-size:20px;font-variant-numeric:tabular-nums}
.iv-row.has .iv-n{border-color:var(--done);color:var(--done)}
.iv-ro{font-size:19px;font-variant-numeric:tabular-nums;min-width:40px;text-align:center}
.iv-ro.g{color:var(--done)}
.iv-tg{background:none;border:0;color:var(--prep);font-size:13.5px;padding:6px 0 0;min-height:30px}
.iv-x{display:grid;gap:8px;border-top:1px dashed var(--line);margin-top:8px;padding-top:8px}
.iv-c{display:flex;align-items:center;justify-content:space-between;gap:10px}
.iv-c>span:first-child{font-size:14.5px;color:var(--mut)}
.iv-in{width:100%}
.iv-add{width:100%;margin-top:6px;border-style:dashed}
.iv-foot{position:sticky;bottom:0;z-index:6;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:10px 12px;margin-top:12px;box-shadow:0 -6px 18px rgb(0 0 0/.08)}
.iv-foot>div{display:flex;flex-direction:column;min-width:0}
.iv-foot b{font-weight:normal;font-size:15.5px}
.iv-foot small{font-size:12.5px;color:var(--mut)}
.iv-foot .btn{flex:0 0 auto}
@media(max-width:900px){.iv-foot{bottom:calc(70px + env(safe-area-inset-bottom))}.iv-foot .btn{flex:1 1 100%}}
.iv-prog{height:10px;background:var(--soft);border-radius:99px;overflow:hidden;margin:12px 0 6px}
.iv-prog i{display:block;height:100%;background:var(--done);border-radius:99px}
.iv-cnt{margin:0 0 8px;font-size:14px;color:var(--mut)}
.iv-kpi{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:8px 0 0}
.iv-kpi div{background:var(--soft);border-radius:12px;padding:6px 12px}
.iv-kpi dt{font-size:12.5px;color:var(--mut)}.iv-kpi dd{margin:0;font-size:20px;font-variant-numeric:tabular-nums}
.iv-rl{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.iv-chip{border:1px solid var(--line);border-radius:99px;padding:2px 11px;font-size:14.5px;background:var(--soft)}
.iv-er,.iv-ei{display:flex;gap:6px;align-items:center;margin-bottom:6px}
.iv-er input,.iv-ei input{flex:1 1 auto;min-width:0}
.iv-ec{border:1px solid var(--line);border-radius:12px;padding:10px;margin-bottom:10px}
.iv-eh input{width:100%;font-size:16px;margin-bottom:8px;background:var(--soft)}
.iv-eis{padding-inline-start:10px}
.iv-ar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 10px;border-bottom:1px solid var(--line);padding:8px 0}
.iv-ar .chk{min-width:180px}
.iv-as{display:flex;gap:6px;flex:1 1 260px}
.iv-as select{flex:1 1 0;min-width:0}
.iv-home p{line-height:1.8}
.iv-grid{grid-template-columns:repeat(auto-fill,minmax(290px,1fr))}
`;
const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

/* stop listening when the person signs out */
const stop0 = KZS.stop;
KZS.stop = function () { stopSubs(); DR.clear(); I.room = null; return stop0.apply(this, arguments); };

KZS.MOD.invMine = () => myRooms().length > 0;
KZS.MOD.alerts.push(() => {
  if (!isOwn()) return [];
  const oc = openCount(); if (!oc) return [];
  const {n} = countSum(oc), out = [];
  if (n.sub) out.push({c: 'prep', t: `${N(n.sub)} ژوور چاوەڕێی پشکنینی جەردن`, s: oc.t || '', a: 'go:inv', b: 'بینین'});
  const dl = daysTo(oc.due); if (dl != null && dl < 0 && n.open + n.ret) out.push({c: 'partial', t: `دوا ڕۆژی جەرد تێپەڕیوە · ${N(n.open + n.ret)} ژوور ماوە`, s: oc.t || '', a: 'go:inv', b: 'بینین'});
  return out;
});
KZS.reg({
  views: {inv: viewInv},
  acts: {invOk, invRet, invEdit, invView, invNew, invCreate, invAsg, invAsgSave, invRemind, invClose, invXl, invRooms, invRoomsSave, invMv, invRm, invAddRoom, invCat, invCatSave, invAddItem, invAddCat},
  homes: [{o: 1.5, f: homeCard}],
  onStart: [start],
  after: [() => { if (I.room && I.q) filterRows(); }],
  badges: {inv: () => isOwn() ? (openCount() ? countSum(openCount()).n.sub : 0) : myRooms().filter(x => x.d.st === 'open' || x.d.st === 'ret').length}
});
KZS.inv = {I, DEF_ROOMS, DEF_CAT, totals, itemsOf, myRooms, invXl, countSum};
})();
