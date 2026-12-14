/* Kezh staff — the people's voice: suggestions (پێشنیار), complaints (سکاڵا), announcements with «خوێندمەوە»,
   warnings and investigations (ئاگادارکردنەوە), the anonymous satisfaction survey and employee of the month.
   Anonymous complaints store nothing about the sender: no uid, no device, the date without the time.
   Complaints to بینەر are encrypted on the sender's phone with بینەر's public key; only his passphrase opens them. */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {$, $$, esc, rid, clone, fmtD, today, num, norm, E, nameOf, A, posN, people, isOwn, isBoss, isSup, R, ME, team,
  put, upd, del, batch, TS, isoNow, pill, kv, empty, tabs, curTab, opt, openForm, openView, closeDr, toast, ask, LTR, cref, dref, paint, monOf, monthNav} = U;

/* ---------- crypto (WebCrypto, in the browser only) ---------- */
const te = new TextEncoder(), td = new TextDecoder();
const b64 = buf => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
const ub64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const hex = buf => [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', te.encode(s)));
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const token = () => { const a = crypto.getRandomValues(new Uint8Array(16)); return [...a].map(x => ALPH[x % 32]).join(''); };
const fmtTok = t => t.match(/.{1,4}/g).join('-');
const code = (no, tok) => `S-${String(no).padStart(4, '0')}-${fmtTok(tok)}`;
const fpTxt = fp => (fp || '').slice(0, 16).toUpperCase().match(/.{1,4}/g)?.join(' ') || '';
async function passKey(pass, salt) {
  const base = await crypto.subtle.importKey('raw', te.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}
async function makeKeys(pass) {
  const kp = await crypto.subtle.generateKey({name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256'}, true, ['encrypt', 'decrypt']);
  const spki = await crypto.subtle.exportKey('spki', kp.publicKey), pkcs8 = await crypto.subtle.exportKey('pkcs8', kp.privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await passKey(pass, salt), pkcs8);
  const fp = hex(await crypto.subtle.digest('SHA-256', spki));
  return {pub: b64(spki), fp, vault: {salt: b64(salt), iv: b64(iv), ct: b64(ct), fp}, priv: kp.privateKey};
}
async function unlockKey(pass, v) {
  const pk = await crypto.subtle.decrypt({name: 'AES-GCM', iv: ub64(v.iv)}, await passKey(pass, ub64(v.salt)), ub64(v.ct));
  return crypto.subtle.importKey('pkcs8', pk, {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['decrypt']);
}
async function seal(obj, pubB64) {
  const pub = await crypto.subtle.importKey('spki', ub64(pubB64), {name: 'RSA-OAEP', hash: 'SHA-256'}, false, ['encrypt']);
  const key = await crypto.subtle.generateKey({name: 'AES-GCM', length: 256}, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, te.encode(JSON.stringify(obj)));
  const ek = await crypto.subtle.encrypt({name: 'RSA-OAEP'}, pub, await crypto.subtle.exportKey('raw', key));
  return {iv: b64(iv), ct: b64(ct), ek: b64(ek)};
}
async function unseal(e, priv) {
  const raw = await crypto.subtle.decrypt({name: 'RSA-OAEP'}, priv, ub64(e.ek));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  return JSON.parse(td.decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: ub64(e.iv)}, key, ub64(e.ct))));
}
async function tokKey(tok) {
  const base = await crypto.subtle.importKey('raw', te.encode(tok), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({name: 'PBKDF2', salt: te.encode('kezh-reply'), iterations: 100000, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']);
}
async function sealTxt(txt, tok) { const iv = crypto.getRandomValues(new Uint8Array(12)); return {iv: b64(iv), ct: b64(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await tokKey(tok), te.encode(txt)))}; }
async function openTxt(e, tok) { return td.decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: ub64(e.iv)}, await tokKey(tok), ub64(e.ct))); }

/* ---------- my complaint codes, kept only on this phone ---------- */
const LSK = () => 'kz_cmp_' + Z.env;
const myCodes = () => { try { return JSON.parse(localStorage.getItem(LSK()) || '[]'); } catch (e) { return []; } };
const keepCode = x => { try { const L = myCodes().filter(y => y.tok !== x.tok); L.unshift(x); localStorage.setItem(LSK(), JSON.stringify(L.slice(0, 50))); } catch (e) {} };
const ST = {sent: ['نێردرا', 'new'], read: ['خوێندرایەوە', 'prep'], ans: ['وەڵامدرایەوە', 'done'], closed: ['داخرا', 'closed'], new: ['نوێ', 'prep'], done: ['تەواو', 'done']};
const stP = s => pill((ST[s] || [s])[0], (ST[s] || [0, 'new'])[1]);
const binarName = 'بینەر';

/* ---------- forms ---------- */
function openSugg() {
  openForm('sugg', 'پێشنیار', '<p class="hint">پێشنیارەکەت بە ناوی خۆتەوە دەچێت بۆ بەڕێوەبەری کارگە و بینەر. پێشنیاری بەسوود بۆ کارگە پاداشتی هەیە.</p><div class="fld"><label for="sgT">پێشنیارەکەت</label><textarea id="sgT" style="min-height:160px"></textarea></div>', '<button class="btn pri" data-a="suggSend">ناردن</button><button class="btn" data-close>پاشگەزبوونەوە</button>');
}
async function suggSend() {
  const t = $('#sgT').value.trim(); if (!t) return toast('پێشنیارەکەت بنووسە', true);
  const me = ME(), u = Z.u || {};
  try { await put('sugg/g' + rid(10), {uid: Z.uid, emp: me || '', n: me ? nameOf(me) : (u.n || ''), txt: t, cd: today(), at: TS(), st: 'new', rew: false, rep: ''}); const who = me ? nameOf(me) : (u.n || ''); U.notify('own', me, `${who}: ${t.slice(0, 120)}`, {t: 'پێشنیاری نوێ', link: '#s-voice'}); U.notify('exec', me, `${who}: ${t.slice(0, 120)}`, {t: 'پێشنیاری نوێ', link: '#s-voice'}); } catch (e) { return; }
  toast('پێشنیارەکەت نێردرا، سوپاس'); closeDr();
}
function openCmp() {
  const k = Z.keys && Z.keys.binar;
  openForm('cmp', 'سکاڵا', `<p class="hint">خۆت هەڵدەبژێریت: بە ناوی خۆت یان بێ ناو، و بۆ کێ دەچێت. سکاڵای بێ ناو هیچ شتێک لەسەر تۆ هەڵناگرێت: نە ناو، نە مۆبایل، نە کات (تەنها بەروار).</p>
    <div class="fld"><span class="lab">ناو</span><div class="chips" id="cmN"><button type="button" class="cf on" data-cn="named">بە ناوی خۆم</button><button type="button" class="cf" data-cn="anon">بێ ناو</button></div></div>
    <div class="fld"><span class="lab">بۆ کێ</span><div class="chips" id="cmTo"><button type="button" class="cf on" data-cto="own">بۆ ژێوار (بەڕێوەبەری کارگە)</button><button type="button" class="cf" data-cto="binar">بۆ بینەر (بەڕێوەبەری جێبەجێکار)</button></div>
      <span class="hint" style="margin:0">سکاڵا لەسەر بەڕێوەبەری کارگە با بچێت بۆ بینەر. سکاڵای بینەر بە کلیلی خۆی کۆد دەکرێت و تەنها ئەو دەتوانێت بیخوێنێتەوە.${k ? ` پەنجەمۆری کلیلی بینەر: <bdi dir="ltr">${esc(fpTxt(k.fp))}</bdi>` : ''}</span></div>
    <div class="fld"><label for="cmT">سکاڵاکەت</label><textarea id="cmT" style="min-height:160px"></textarea></div><div id="cmMsg"></div>`, '<button class="btn pri" data-a="cmpSend">ناردن</button><button class="btn" data-close>پاشگەزبوونەوە</button>');
  Z.cf = {n: 'named', to: 'own'}; cmpSync();
}
function cmpSync() {
  $$('#cmN .cf').forEach(b => b.classList.toggle('on', b.dataset.cn === Z.cf.n));
  $$('#cmTo .cf').forEach(b => b.classList.toggle('on', b.dataset.cto === Z.cf.to));
  const k = Z.keys && Z.keys.binar;
  $('#cmMsg').innerHTML = Z.cf.to === 'binar' && !k ? '<div class="warnbox">بینەر هێشتا کلیلی تایبەتی خۆی دانەناوە، بۆیە ئێستا سکاڵا بۆ ئەو نانێردرێت. ئەگەر پەلەیە بە بەڕێوەبەری کارگەی بڵێ تا ئاگاداری بکاتەوە.</div>' : '';
}
async function cmpSend() {
  const txt = $('#cmT').value.trim(); if (!txt) return toast('سکاڵاکەت بنووسە', true);
  const anon = Z.cf.n === 'anon', to = Z.cf.to, k = Z.keys && Z.keys.binar;
  if (to === 'binar' && !k) return toast('کلیلی بینەر هێشتا دانەنراوە', true);
  const me = ME(), tok = token(), ph = await sha(tok), cd = today();
  $$('#drFoot .btn').forEach(b => b.disabled = true);
  let no = 0;
  try {
    const encObj = to === 'binar' ? await seal(Object.assign({txt, anon, cd, tok}, anon ? {} : {n: me ? nameOf(me) : (Z.u && Z.u.n) || '', emp: me || ''}), k.pub) : null;
    const id = 'c' + rid(12);
    await Z.K.store.runTransaction(async tx => {
      const cr = dref('meta/counters'), cs = await tx.get(cr);
      no = (cs.exists ? (cs.data().cmp || 0) : 0) + 1;
      tx.set(cr, {cmp: no});
      const doc = to === 'binar' ? {to, no, cd, enc: Object.assign(encObj, {fp: k.fp}), st: 'sent', ph} : Object.assign({to, no, cd, anon, txt, st: 'sent', ph}, anon ? {} : {uid: Z.uid, n: me ? nameOf(me) : (Z.u && Z.u.n) || '', emp: me || ''});
      tx.set(dref('cmp/' + id), doc);
      tx.set(dref('cmpstat/' + id), {to, no, cd, st: 'sent'});
      tx.set(dref('cmppub/' + ph), {no, cd, st: 'sent', to});
    });
  } catch (e) { $$('#drFoot .btn').forEach(b => b.disabled = false); Z.K.dbErr(e, 'نەنێردرا'); return; }
  keepCode({no, tok, to, cd});
  closeDr();
  await ask('سکاڵاکەت نێردرا', `<p>ئەمە ژمارەی بەدواداچوونەکەتە. لەسەر ئەم مۆبایلە هەڵدەگیرێت؛ بۆ مۆبایلی تر وێنەی بگرە یان بینووسە. کەس بێ ئەم ژمارەیە ناتوانێت وەڵامەکە ببینێت.</p><div class="code-box">${esc(code(no, tok))}</div>`, 'تێگەیشتم', {cls: 'pri'});
  paint(true);
}
async function lookup(c) {
  const s = DIGITS(c).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const tok = s.slice(-16); if (tok.length < 16) return null;
  const ph = await sha(tok);
  const d = await dref('cmppub/' + ph).get();
  if (!d.exists) return {tok, none: true};
  const x = d.data(); let rep = x.rep || '';
  if (x.renc) { try { rep = await openTxt(x.renc, tok); } catch (e) { rep = ''; } }
  return {tok, no: x.no, st: x.st, cd: x.cd, to: x.to, rep, repAt: x.repAt || ''};
}
const DIGITS = s => String(s || '').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632);
async function track(c) {
  const box = $('#trOut'); if (box) box.innerHTML = '<p class="hint">دەگەڕێت…</p>';
  try {
    const r = await lookup(c);
    if (!r || r.none) { if (box) box.innerHTML = '<div class="warnbox">ئەم ژمارەیە نەدۆزرایەوە. دڵنیابە کە تەواوی ژمارەکەت نووسیوە.</div>'; return; }
    keepCode({no: r.no, tok: r.tok, to: r.to, cd: r.cd});
    if (box) box.innerHTML = `<div class="rq"><div class="r1"><b>S-${String(r.no).padStart(4, '0')}</b>${stP(r.st)}<span class="tag">${fmtD(r.cd)}</span><span class="tag">${r.to === 'binar' ? 'بۆ بینەر' : 'بۆ بەڕێوەبەری کارگە'}</span></div>${r.rep ? `<b>وەڵام:</b><div class="cmsg">${esc(r.rep)}</div>` : '<p class="hint" style="margin:0">هێشتا وەڵام نەدراوەتەوە.</p>'}</div>`;
  } catch (e) { if (box) box.innerHTML = `<div class="warnbox">نەکرا: ${esc(e.code || e.message)}</div>`; }
}

/* ---------- views ---------- */
function viewVoice() {
  const r = R();
  if (Z.role === 'owner' && !Z.viewAs) return ownerVoice();
  if (r === 'exec' || (Z.viewAs && Z.viewAs.role === 'exec')) return binarVoice();
  return staffVoice();
}
function staffVoice() {
  const codes = myCodes(), named = [...Z.cmp.values()].filter(x => x.uid === Z.uid).sort((a, b) => b.no - a.no), sg = [...Z.sugg.values()].sort((a, b) => (b.cd || '').localeCompare(a.cd || ''));
  let h = `<div class="shead"><h2>سکاڵا و پێشنیار</h2></div><div class="team" style="margin-bottom:18px"><button class="punch" data-a="suggNew" style="cursor:pointer;border:1px solid var(--line)"><span style="font-size:22px">پێشنیار</span><span class="sub">بیرۆکەیەک بۆ باشترکردنی کارگە</span></button><button class="punch" data-a="cmpNew" style="cursor:pointer;border:1px solid var(--line)"><span style="font-size:22px">سکاڵا</span><span class="sub">بە ناوی خۆت یان بێ ناو</span></button></div>`;
  h += `<div class="box"><h3>بەدواداچوونی سکاڵا</h3><div class="rowx"><input id="trIn" dir="ltr" placeholder="S-0012-XXXX-XXXX-XXXX-XXXX"><button class="btn" data-a="track">گەڕان</button></div><div id="trOut"></div>${codes.length ? `<p class="hint">سکاڵاکانم لەسەر ئەم مۆبایلە:</p><div class="chk2">${codes.map(c => `<button class="cf" data-a="trackCode:${esc(code(c.no, c.tok))}">S-${String(c.no).padStart(4, '0')} · ${fmtD(c.cd)}</button>`).join('')}</div>` : ''}</div>`;
  if (named.length) h += `<h2>سکاڵا بە ناوی خۆم</h2><div class="list2">${named.map(x => `<div class="rq"><div class="r1"><b>S-${String(x.no).padStart(4, '0')}</b>${stP(x.st)}<span class="tag">${fmtD(x.cd)}</span></div><div class="cmsg">${esc(x.txt)}</div>${x.rep ? `<b>وەڵام:</b><div class="cmsg">${esc(x.rep)}</div>` : ''}</div>`).join('')}</div>`;
  if (sg.length) h += `<h2>پێشنیارەکانم</h2><div class="list2">${sg.map(x => `<div class="rq"><div class="r1"><b>${fmtD(x.cd)}</b>${stP(x.st)}${x.rew ? '<span class="tag g">پاداشت ✓</span>' : ''}</div><div class="cmsg">${esc(x.txt)}</div>${x.rep ? `<b>وەڵام:</b><div class="cmsg">${esc(x.rep)}</div>` : ''}</div>`).join('')}</div>`;
  return h;
}
function ownerVoice() {
  const t = curTab('voice', 'cmp');
  const cm = [...Z.cmp.values()].filter(x => x.to === 'own').sort((a, b) => b.no - a.no), sg = [...Z.sugg.values()].sort((a, b) => (b.cd || '').localeCompare(a.cd || ''));
  const nNew = cm.filter(x => x.st === 'sent').length, sNew = sg.filter(x => x.st === 'new').length;
  let h = `<div class="shead"><h2>سکاڵا و پێشنیار</h2></div>` + tabs('voice', [['cmp', 'سکاڵاکان بۆ من', nNew || ''], ['sugg', 'پێشنیارەکان', sNew || ''], ['ann', 'ڕاپرسی و کارمەندی مانگ']]);
  if (t === 'cmp') h += '<p class="hint">ئەمانە ئەو سکاڵایانەن کە بۆ تۆ نێردراون. سکاڵاکانی بینەر کۆدکراون و لێرە دەرناکەون. وەڵامەکەت تەنها بۆ خاوەنی ژمارەی بەدواداچوون دەردەکەوێت.</p>' + (cm.length ? `<div class="list2">${cm.map(x => cmpCard(x, false)).join('')}</div>` : empty('هیچ سکاڵایەک نییە.'));
  else if (t === 'sugg') h += suggList(sg, true);
  else h += surveyEomHTML();
  return h;
}
function cmpCard(x, enc) {
  const body = enc ? (x._open ? x._open : null) : x;
  return `<div class="rq"><div class="r1"><b>S-${String(x.no).padStart(4, '0')}</b>${stP(x.st)}<span class="tag">${fmtD(x.cd)}</span>${body ? (body.anon ? '<span class="tag">بێ ناو</span>' : `<span class="tag g">${esc(body.n || '')}</span>`) : ''}</div>
    ${body ? `<div class="cmsg">${esc(body.txt)}</div>` : '<p class="hint" style="margin:0">🔒 کۆدکراوە</p>'}${x.rep || (x._rep) ? `<b>وەڵامی تۆ:</b><div class="cmsg">${esc(x.rep || x._rep)}</div>` : ''}
    <div class="acts">${body && x.st === 'sent' ? `<button class="btn sm" data-a="cmpSt:${x.id}:read">خوێندمەوە</button>` : ''}${body && x.st !== 'closed' ? `<button class="btn sm pri" data-a="cmpRep:${x.id}">وەڵامدانەوە</button><button class="btn sm" data-a="cmpSt:${x.id}:closed">داخستن</button>` : ''}</div></div>`;
}
function suggList(sg, canAct) {
  if (!sg.length) return empty('هیچ پێشنیارێک نییە.');
  return `<div class="list2">${sg.map(x => `<div class="rq"><div class="r1"><b>${esc(x.n || '—')}</b>${stP(x.st)}<span class="tag">${fmtD(x.cd)}</span>${x.rew ? '<span class="tag g">پاداشت ✓</span>' : ''}</div><div class="cmsg">${esc(x.txt)}</div>${x.rep ? `<b>وەڵام:</b><div class="cmsg">${esc(x.rep)}</div>` : ''}${x.rewNote ? `<p class="hint" style="margin:0">پاداشت: ${esc(x.rewNote)}</p>` : ''}
    ${canAct ? `<div class="acts">${x.st === 'new' ? `<button class="btn sm" data-a="sgSt:${x.id}:read">خوێندمەوە</button>` : ''}<button class="btn sm" data-a="sgRep:${x.id}">وەڵامدانەوە</button>${Z.role === 'owner' ? `<button class="btn sm${x.rew ? '' : ' pri'}" data-a="sgRew:${x.id}">${x.rew ? 'لابردنی پاداشت' : 'پاداشت'}</button>` : ''}${x.st !== 'done' ? `<button class="btn sm" data-a="sgSt:${x.id}:done">تەواو</button>` : ''}</div>` : ''}</div>`).join('')}</div>`;
}
function binarVoice() {
  const t = curTab('voice', 'mine');
  const mine = [...Z.cmp.values()].filter(x => x.to === 'binar').sort((a, b) => b.no - a.no);
  const stats = [...Z.cmpstat.values()].filter(x => x.to === 'own');
  const sg = [...Z.sugg.values()].sort((a, b) => (b.cd || '').localeCompare(a.cd || ''));
  let h = `<div class="shead"><h2>سکاڵا و پێشنیار</h2></div>` + tabs('voice', [['mine', 'سکاڵاکانی من', mine.filter(x => x.st === 'sent').length || ''], ['sugg', 'پێشنیارەکان'], ...(Z.set.binarCounts ? [['stats', 'ئاماری سکاڵاکانی بەڕێوەبەری کارگە']] : [])]);
  if (t === 'mine') {
    if (Z.viewAs) return h + '<div class="infobox">ئەم بەشە تەنها لە هەژماری بینەر خۆیدا دەکرێتەوە: سکاڵاکانی بە کلیلی ئەو کۆدکراون و بەڕێوەبەری کارگەش ناتوانێت بیانخوێنێتەوە.</div>' + (mine.length ? `<p class="hint">${mine.length} سکاڵای کۆدکراو هەیە.</p>` : '');
    if (!Z.vault) return h + `<div class="box"><h3>دانانی کلیلی تایبەتی سکاڵاکان</h3><p class="hint">سکاڵاکانی تۆ لەسەر مۆبایلی کارمەند بە کلیلی تۆ کۆد دەکرێن و تەنها بەم دەستەواژە نهێنییە دەکرێنەوە. ئەمە جیایە لە وشەی نهێنیی چوونەژوورەوە.</p><div class="warnbox"><b>گرنگ:</b> ئەگەر ئەم دەستەواژەیە لەبیر بکەیت، هیچ کەسێک (نە تۆ، نە بەڕێوەبەری کارگە) ناتوانێت سکاڵا کۆنەکان بخوێنێتەوە. لە شوێنێکی سەلامەت بینووسە.</div>
      <div class="grid3"><div class="fld"><label for="kP1">دەستەواژەی نهێنی (لانیکەم 10 پیت)</label><input type="password" id="kP1" autocomplete="new-password"></div><div class="fld"><label for="kP2">دووبارە</label><input type="password" id="kP2" autocomplete="new-password"></div></div><button class="btn pri" data-a="keyMake">دروستکردنی کلیل</button></div>`;
    if (!Z.priv) return h + `<div class="box"><h3>🔒 سکاڵاکان کۆدکراون</h3><p class="hint">${mine.length} سکاڵا. بۆ خوێندنەوە دەستەواژە نهێنییەکەت بنووسە (لەسەر ئەم ئامێرە دەمێنێتەوە تا پەڕەکە دادەخەیت). پەنجەمۆری کلیلەکەت: <bdi dir="ltr">${esc(fpTxt(Z.vault.fp))}</bdi></p><div class="rowx"><input type="password" id="kP" autocomplete="current-password"><button class="btn pri" data-a="keyOpen">کردنەوە</button></div></div>`;
    h += `<p class="hint">کلیلەکەت کراوەیە · پەنجەمۆر <bdi dir="ltr">${esc(fpTxt(Z.vault.fp))}</bdi></p>`;
    h += mine.length ? `<div class="list2">${mine.map(x => cmpCard(Object.assign(x, {_open: (Z.opened || {})[x.id], _rep: (Z.openedRep || {})[x.id]}), true)).join('')}</div>` : empty('هیچ سکاڵایەک نییە.');
    if (mine.some(x => !(Z.opened || {})[x.id])) setTimeout(openAll, 0);
  } else if (t === 'sugg') h += suggList(sg, true);
  else if (t === 'stats') {
    const c = k => stats.filter(x => x.st === k).length;
    h += `<p class="hint">تەنها ژمارە و دۆخ؛ ناوەڕۆکی سکاڵاکان تەنها بۆ بەڕێوەبەری کارگەیە.</p><div class="stats">${['sent', 'read', 'ans', 'closed'].map(k => `<div class="stat" style="--c:var(--${ST[k][1]})"><b>${c(k)}</b><span>${ST[k][0]}</span></div>`).join('')}</div>${stats.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>ژمارە</th><th>بەروار</th><th>دۆخ</th></tr></thead><tbody>${stats.sort((a, b) => b.no - a.no).map(x => `<tr><td>S-${String(x.no).padStart(4, '0')}</td><td>${fmtD(x.cd)}</td><td>${stP(x.st)}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }
  return h;
}
let opening = false;
async function openAll() {
  if (opening || !Z.priv) return; opening = true;
  Z.opened = Z.opened || {}; Z.openedRep = Z.openedRep || {};
  let ch = false;
  for (const x of Z.cmp.values()) {
    if (x.to !== 'binar' || Z.opened[x.id]) continue;
    try { Z.opened[x.id] = await unseal(x.enc, Z.priv); ch = true; if (x.ph) { const p = await dref('cmppub/' + x.ph).get(); if (p.exists && p.data().renc) Z.openedRep[x.id] = await openTxt(p.data().renc, Z.opened[x.id].tok); } }
    catch (e) { Z.opened[x.id] = {txt: '⚠ ئەم سکاڵایە بە کلیلێکی تر کۆد کراوە و ناکرێتەوە.', anon: true}; ch = true; }
  }
  opening = false; if (ch) paint(true);
}
async function keyMake() {
  const a = $('#kP1').value, b = $('#kP2').value;
  if (a.length < 10) return toast('دەستەواژەکە لانیکەم 10 پیت بێت', true);
  if (a !== b) return toast('دوو دەستەواژەکە وەک یەک نین', true);
  if (Z.keys && Z.keys.binar) { const ok = await ask('کلیلی نوێ؟', '<p>کلیلێکی پێشوو هەیە. کلیلی نوێ واتە سکاڵاکانی پێشوو بە کلیلە کۆنەکە دەمێننەوە و ناکرێنەوە مەگەر دەستەواژە کۆنەکەت هەبێت.</p>', 'دروستکردنی کلیلی نوێ', {cls: 'warn'}); if (!ok) return; }
  toast('کلیل دروست دەکرێت…');
  try {
    const k = await makeKeys(a);
    await put('vault/' + Z.uid, Object.assign(k.vault, {at: isoNow()}));
    await put('meta/keys', {binar: {pub: k.pub, fp: k.fp, uid: Z.uid, at: isoNow()}}, true);
    Z.priv = k.priv; toast('کلیلەکە دانرا. پەنجەمۆر: ' + fpTxt(k.fp)); paint(true);
  } catch (e) { toast('نەکرا: ' + (e.code || e.message), true); }
}
async function keyOpen() {
  const p = $('#kP').value; if (!p) return;
  try { Z.priv = await unlockKey(p, Z.vault); toast('کرایەوە'); paint(true); } catch (e) { toast('دەستەواژەکە هەڵەیە', true); }
}
async function setSt(id, st, rep) {
  const x = Z.cmp.get(id); if (!x) return;
  const b = batch();
  const ch = {st}; if (rep != null && x.to === 'own') { ch.rep = rep; ch.repAt = isoNow(); }
  b.update('cmp/' + id, ch).update('cmpstat/' + id, {st});
  const pub = {st}; if (rep != null) { pub.repAt = today(); if (x.to === 'own') pub.rep = rep; else pub.renc = await sealTxt(rep, (Z.opened[id] || {}).tok); }
  if (x.ph) b.update('cmppub/' + x.ph, pub);
  try { await b.commit(); if (rep != null && x.to === 'binar') Z.openedRep[id] = rep; toast(ST[st][0]); } catch (e) {}
}
async function cmpReply(id) {
  const x = Z.cmp.get(id); if (!x) return;
  const r = await ask(`وەڵامی S-${String(x.no).padStart(4, '0')}`, '<p class="hint">وەڵامەکە تەنها بۆ خاوەنی ژمارەی بەدواداچوون دەردەکەوێت.</p><div class="fld"><textarea id="mRp" style="min-height:140px"></textarea></div>', 'ناردن', {collect: m => $('#mRp', m).value.trim() || false});
  if (!r) return;
  await setSt(id, 'ans', r);
}
async function sgSet(id, ch) { try { await upd('sugg/' + id, ch); toast('پاشەکەوت کرا'); } catch (e) {} }

/* ---------- warnings and investigations (in the person's file and «پرۆفایلی من») ---------- */
const WK = {oral: 'ئاگادارکردنەوەی زارەکی', written: 'ئاگادارکردنەوەی نووسراو', inv: 'لێکۆڵینەوە'};
function warnsOf(id) { return [...Z.warn.values()].filter(w => w.emp === id).sort((a, b) => (b.d || '').localeCompare(a.d || '')); }
function warnList(id, asEmp) {
  const L = warnsOf(id);
  if (!L.length) return '<p class="hint">هیچ ئاگادارکردنەوەیەک نییە.</p>';
  return `<div class="list2">${L.map(w => `<div class="rq"><div class="r1"><b>${esc(WK[w.k] || w.k)}</b><span class="tag">${fmtD(w.d)}</span><span class="tag">${esc(w.byn || 'بەڕێوەبەری کارگە')}</span></div><div class="cmsg">${esc(w.why)}</div>
    ${w.rep ? `<b>وەڵامی نووسراوی کارمەند</b> <small style="color:var(--mut)">${fmtD((w.rep.at || '').slice(0, 10))}</small><div class="cmsg">${esc(w.rep.txt)}</div>` : '<p class="hint" style="margin:0">کارمەند هێشتا وەڵامی نەداوەتەوە.</p>'}
    ${w.dec ? `<b>بڕیار</b><div class="cmsg">${esc(w.dec.txt)}</div>` : ''}
    <div class="acts">${asEmp && !w.rep && !Z.viewAs ? `<button class="btn sm pri" data-a="warnRep:${w.id}">نووسینی وەڵام</button>` : ''}${Z.role === 'owner' && !Z.viewAs && !w.dec ? `<button class="btn sm" data-a="warnDec:${w.id}">نووسینی بڕیار</button>` : ''}</div></div>`).join('')}</div>`;
}
async function warnNew(id) {
  if (Z.role !== 'owner') return;
  const r = await ask(`ئاگادارکردنەوە بۆ ${nameOf(id)}`, `<p class="hint">بەپێی دەستووری کار: هیچ لێکۆڵینەوەیەک بەبێ ئاگادارکردنەوەی نووسراو و گوێگرتن لە کارمەند ناکرێت. کارمەند ئەمە لە ئەپەکەی خۆیدا دەبینێت و دەتوانێت وەڵامی نووسراو بدات.</p>
    <div class="grid3"><div class="fld"><label for="wK">جۆر</label><select id="wK">${Object.entries(WK).map(([k, l]) => opt(k, l, k === 'written')).join('')}</select></div><div class="fld"><label for="wD">بەروار</label><input type="date" id="wD" value="${today()}"></div><div class="fld"><label for="wB">دەرکەر</label><input id="wB" value="بەڕێوەبەری کارگە"></div></div>
    <div class="fld"><label for="wW">هۆکار</label><textarea id="wW"></textarea></div>`, 'تۆمارکردن', {cls: 'warn', collect: m => { const w = $('#wW', m).value.trim(); if (!w) { toast('هۆکارەکە بنووسە', true); return false; } return {k: $('#wK', m).value, d: $('#wD', m).value || today(), byn: $('#wB', m).value.trim(), why: w}; }});
  if (!r) return;
  try { await put('warn/w' + rid(10), Object.assign(r, {emp: id, by: Z.uid, at: isoNow()})); U.notify('emp', id, 'ئاگادارکردنەوەیەکی نوێ لە پرۆفایلەکەتدا هەیە', {t: 'ئاگادارکردنەوە', link: '#s-me'}); toast('تۆمار کرا'); U.openEmp(id); } catch (e) {}
}
async function warnRep(wid) {
  const r = await ask('وەڵامی نووسراو', '<p class="hint">ئەم وەڵامە یەک جار دەنێردرێت و لە فایلەکەتدا دەمێنێت.</p><div class="fld"><textarea id="mR" style="min-height:140px"></textarea></div>', 'ناردن', {collect: m => $('#mR', m).value.trim() || false});
  if (!r) return;
  try { await upd('warn/' + wid, {rep: {txt: r, at: isoNow()}}); U.notify('own', ME(), `${nameOf(ME())} وەڵامی ئاگادارکردنەوەکەی نووسی`, {t: 'ئاگادارکردنەوە', link: '#s-emps'}); toast('نێردرا'); } catch (e) {}
}
async function warnDec(wid) {
  const w = Z.warn.get(wid); if (!w) return;
  const r = await ask('بڕیار', `${w.rep ? '' : '<div class="warnbox">کارمەند هێشتا وەڵامی نووسراوی نەداوەتەوە. پێش بڕیار گوێ لە کارمەند بگرە.</div>'}<div class="fld"><textarea id="mD" style="min-height:120px"></textarea></div>`, 'تۆمارکردن', {collect: m => $('#mD', m).value.trim() || false});
  if (!r) return;
  try { await upd('warn/' + wid, {dec: {txt: r, at: isoNow(), by: Z.uid}}); toast('تۆمار کرا'); } catch (e) {}
}

/* ---------- announcements with «خوێندمەوە» ---------- */
function viewAnn() {
  const L = [...Z.ann.values()].sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || (b.at || '').localeCompare(a.at || ''));
  const owner = Z.role === 'owner' && !Z.viewAs;
  let h = `<div class="shead"><h2>تەختەی ڕاگەیاندن</h2>${owner ? '<div class="tools"><button class="btn pri" data-a="annNew">+ ڕاگەیاندنی نوێ</button></div>' : ''}</div>`;
  if (!L.length) return h + empty('هیچ ڕاگەیاندنێک نییە.');
  const people2 = [...Z.users.entries()].filter(([, u]) => u.on && u.role !== 'exec');
  h += `<div class="list2">${L.map(a => {
    const read = !!(a.ack && a.ack[Z.uid]);
    const who = owner ? people2.map(([uid, u]) => ({n: u.n || nameOf(u.emp), ok: !!(a.ack && a.ack[uid])})) : [];
    return `<div class="rq"${a.pin ? ' style="border-color:color-mix(in srgb,var(--g) 45%,var(--line))"' : ''}><div class="r1"><b>${a.pin ? '📌 ' : ''}${esc(a.ttl)}</b><span class="tag">${fmtD((a.at || '').slice(0, 10))}</span>${a.req ? (read ? '<span class="tag g">خوێندمەوە ✓</span>' : '<span class="tag w">نەخوێندراوە</span>') : ''}</div><div class="cmsg">${esc(a.txt)}</div>
      ${owner && a.req ? `<p class="hint" style="margin:4px 0 0">خوێندوویانەتەوە: ${who.filter(x => x.ok).length} لە ${who.length}${who.some(x => !x.ok) ? ` · ماون: ${who.filter(x => !x.ok).map(x => esc(x.n)).join('، ')}` : ''}</p>` : ''}
      <div class="acts">${a.req && !read && !Z.viewAs && Z.role !== 'owner' ? `<button class="btn sm pri" data-a="annAck:${a.id}">خوێندمەوە</button>` : ''}${owner ? `<button class="btn sm" data-a="annEdit:${a.id}">دەستکاری</button><button class="btn sm warn" data-a="annDel:${a.id}">سڕینەوە</button>` : ''}</div></div>`;
  }).join('')}</div>`;
  return h;
}
function annForm(a) {
  openForm('ann', a ? 'دەستکاریی ڕاگەیاندن' : 'ڕاگەیاندنی نوێ', `<div class="fld"><label for="anT">سەردێڕ</label><input id="anT" value="${esc(a ? a.ttl : '')}"></div><div class="fld"><label for="anX">دەق</label><textarea id="anX" style="min-height:220px">${esc(a ? a.txt : '')}</textarea></div>
    <label class="chk"><input type="checkbox" id="anR"${!a || a.req ? ' checked' : ''}> هەموو کەس دەبێت «خوێندمەوە» دابگرێت (بۆ نموونە گۆڕانکاری لە دەستووری کار)</label><label class="chk" style="margin-top:8px"><input type="checkbox" id="anP"${a && a.pin ? ' checked' : ''}> لە سەرەوە بمێنێتەوە</label>`, `<button class="btn pri" data-a="annSave:${a ? a.id : ''}">بڵاوکردنەوە</button><button class="btn" data-close>پاشگەزبوونەوە</button>`);
}
async function annSave(id) {
  const ttl = $('#anT').value.trim(), txt = $('#anX').value.trim();
  if (!ttl || !txt) return toast('سەردێڕ و دەق بنووسە', true);
  const a = id ? Z.ann.get(id) : null;
  const doc = {ttl, txt, req: $('#anR').checked, pin: $('#anP').checked, by: Z.uid, at: a ? a.at : isoNow(), up: isoNow(), ack: a && a.txt === txt ? (a.ack || {}) : {}};
  try { await put('ann/' + (id || 'a' + rid(10)), doc); if (!id) U.notify('all', '', ttl, {t: 'ڕاگەیاندنی نوێ', link: '#s-ann'}); toast('بڵاوکرایەوە'); closeDr(); } catch (e) {}
}

/* ---------- survey (anonymous, every three months) and employee of the month ---------- */
const QS = [['q1', 'چەند ڕازیت لە کارەکەت لە کارگە؟'], ['q2', 'پەیوەندیت لەگەڵ سەرپەرشتیارەکەت چۆنە؟'], ['q3', 'شوێنی کار چەند پاک و سەلامەتە؟'], ['q4', 'کار و ئەرک بە دادپەروەری دابەش دەکرێت؟'], ['q5', 'زانیاری و ڕێنمایی پێویستت لە کاتی خۆیدا پێدەگات؟'], ['q6', 'کارگە بە هاوڕێیەکت پێشنیار دەکەیت بۆ کارکردن؟']];
const openSurveys = () => [...Z.survey.values()].filter(s => s.on && s.f <= today() && today() <= s.t);
function surveyEomHTML() {
  const owner = Z.role === 'owner' && !Z.viewAs;
  const L = [...Z.survey.values()].sort((a, b) => (b.f || '').localeCompare(a.f || ''));
  let h = `<div class="box"><div class="row-bar"><h3 style="margin:0">ڕاپرسی ڕەزامەندی (بێ ناو)</h3>${owner ? '<button class="btn sm pri" data-a="svNew">+ ڕاپرسی نوێ</button>' : ''}</div><p class="hint">هەر 3 مانگ جارێک. وەڵامەکان هیچ ناوێکیان پێوە نییە؛ تەنها تێکڕا و دەقە نووسراوەکان دەردەکەون.</p>`;
  h += L.length ? `<div class="list2">${L.map(s => `<div class="rq"><div class="r1"><b>${esc(s.ttl)}</b><span class="tag">${fmtD(s.f)} – ${fmtD(s.t)}</span>${s.on && today() <= s.t ? '<span class="tag g">کراوەیە</span>' : '<span class="tag">داخراوە</span>'}</div><div class="acts"><button class="btn sm" data-a="svRes:${s.id}">ئەنجامەکان</button>${owner && s.on ? `<button class="btn sm" data-a="svClose:${s.id}">داخستن</button>` : ''}</div></div>`).join('')}</div>` : '<p class="hint">هێشتا هیچ ڕاپرسییەک نەکراوە.</p>';
  h += '</div>';
  const m = monOf('eom'), cand = eomCands(m), cur = Z.eom.get(m);
  h += `<div class="box"><div class="row-bar"><h3 style="margin:0">کارمەندی مانگ</h3>${monthNav('eom', m)}</div><p class="hint">پاڵێوراوەکان خۆکارانە لە نمرەی مانگانە و ئامادەبوون دەردەچن؛ بڕیار هی تۆیە.</p>${cur ? `<div class="infobox">🏅 <b>${esc(nameOf(cur.emp))}</b>${cur.note ? ' · ' + esc(cur.note) : ''}</div>` : ''}
    ${cand.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>پاڵێوراو</th><th>نمرەی مانگ</th><th>ڕۆژی ئامادە</th><th>دواکەوتن</th><th>نەهاتوو</th><th></th></tr></thead><tbody>${cand.map(c => `<tr><td>${esc(nameOf(c.id))}</td><td class="n">${KZS.ev.fmt1(c.score)} ${KZS.ev.grTag(c.score)}</td><td class="n">${c.P}</td><td class="n">${c.late}</td><td class="n">${c.A}</td><td>${owner ? `<button class="btn sm${cur && cur.emp === c.id ? '' : ' pri'}" data-a="eomPick:${m}:${c.id}">${cur && cur.emp === c.id ? 'هەڵبژێردراوە ✓' : 'هەڵبژاردن'}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="hint">داتای پێویست بۆ ئەم مانگە نییە.</p>'}</div>`;
  return h;
}
function eomCands(m) {
  U.needMonth(m);
  if (!U.monthReady(m) || !KZS.ev) return [];
  const days = C.monthDays(m).filter(d => d <= today());
  return people().map(e => {
    const r = KZS.ev.monthRes(e.id, m); let P = 0, A2 = 0, late = 0;
    for (const d of days) { const i = U.infoOf(e.id, d); if (!i) continue; if (i.code === 'P') { P++; if (i.lateU > 0) late++; } if (i.code === 'A') A2++; }
    return {id: e.id, score: r.score, P, A: A2, late};
  }).filter(x => x.score != null && x.A === 0).sort((a, b) => b.score - a.score || a.late - b.late).slice(0, 5);
}
async function eomPick(m, id) {
  const r = await ask(`کارمەندی ${C.monthName(m)}`, `<p><b>${esc(nameOf(id))}</b></p><div class="fld"><label for="mN">تێبینی (ئارەزوومەندانە)</label><input id="mN"></div><label class="chk"><input type="checkbox" id="mA" checked> وەک ڕاگەیاندن بۆ هەمووان بڵاو بکەرەوە</label>`, 'هەڵبژاردن', {collect: m2 => ({n: $('#mN', m2).value.trim(), a: $('#mA', m2).checked})});
  if (!r) return;
  const b = batch().set('eom/' + m, {emp: id, note: r.n, by: Z.uid, at: isoNow()});
  if (r.a) b.set('ann/eom' + m.replace('-', ''), {ttl: `🏅 کارمەندی مانگی ${C.monthName(m)}`, txt: `پیرۆزە ${nameOf(id)}!${r.n ? '\n' + r.n : ''}`, req: false, pin: false, by: Z.uid, at: isoNow(), ack: {}});
  try { await b.commit(); toast('هەڵبژێردرا'); } catch (e) {}
}
async function svNew() {
  const f = today(), t = C.addDays(f, 14);
  const r = await ask('ڕاپرسی ڕەزامەندی', `<div class="fld"><label for="sT">ناو</label><input id="sT" value="ڕاپرسی ڕەزامەندی ${esc(C.monthName(f.slice(0, 7)))}"></div><div class="grid3"><div class="fld"><label for="sF">لە</label><input type="date" id="sF" value="${f}"></div><div class="fld"><label for="sE">تا</label><input type="date" id="sE" value="${t}"></div></div><p class="hint">پرسیارەکان: ${QS.map(q => esc(q[1])).join(' · ')} · لەگەڵ «چی باشتر بکرێت؟» (دەق).</p>`, 'دەستپێکردن', {collect: m => ({ttl: $('#sT', m).value.trim(), f: $('#sF', m).value, t: $('#sE', m).value})});
  if (!r || !r.ttl) return;
  try { await put('survey/s' + rid(8), Object.assign(r, {q: QS.map(([id, n]) => ({id, n, type: 'scale'})).concat([{id: 'txt', n: 'چی باشتر بکرێت؟', type: 'text'}]), on: true, by: Z.uid, at: isoNow()})); U.notify('all', '', 'ڕاپرسییەکی بێ ناو کراوەتەوە؛ ناوت لەگەڵ وەڵامەکانت هەڵناگیرێت', {t: 'ڕاپرسی', link: '#s-voice'}); toast('ڕاپرسییەکە کرایەوە'); } catch (e) {}
}
async function svAnswer(sid) {
  const s = Z.survey.get(sid); if (!s) return;
  openForm('sv:' + sid, s.ttl, `<p class="hint">وەڵامەکانت بێ ناون: هیچ ناو یان کاتێکیان پێوە نییە. تەنها ئەوە تۆمار دەکرێت کە تۆ وەڵامت داوەتەوە، بۆ ئەوەی دووجار نەبێت.</p>${s.q.map(q => q.type === 'text' ? `<div class="fld"><label>${esc(q.n)}</label><textarea class="svT" data-q="${esc(q.id)}"></textarea></div>` : `<div class="crit"><div class="cn">${esc(q.n)}</div><div class="sps svS" data-q="${esc(q.id)}">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="sp" data-sv="${n}">${n}</button>`).join('')}</div></div>`).join('')}<p class="hint">1 = زۆر خراپ · 5 = زۆر باش</p>`, `<button class="btn pri" data-a="svSend:${sid}">ناردن</button><button class="btn" data-close>پاشگەزبوونەوە</button>`);
}
async function svSend(sid) {
  const a = {};
  $$('.svS').forEach(g => { const on = $('.sp.on', g); if (on) a[g.dataset.q] = +on.dataset.sv; });
  $$('.svT').forEach(t => { if (t.value.trim()) a[t.dataset.q] = t.value.trim().slice(0, 2000); });
  if (Object.keys(a).length < 2) return toast('تکایە وەڵامی پرسیارەکان بدەرەوە', true);
  const b = batch().set(`survey/${sid}/done/${Z.uid}`, {cd: today()}).set(`survey/${sid}/r/r${rid(12)}`, {a, cd: today()});
  try { await b.commit(); } catch (e) { return; }
  try { localStorage.setItem(`kz_sv_${Z.env}_${sid}`, '1'); } catch (e) {}
  toast('سوپاس، وەڵامەکانت نێردران'); closeDr(); paint(true);
}
async function svRes(sid) {
  const s = Z.survey.get(sid); if (!s) return;
  try {
    const r = await cref(`survey/${sid}/r`).get(); const L = r.docs.map(d => d.data().a || {});
    const rows = s.q.filter(q => q.type !== 'text').map(q => { const v = L.map(x => x[q.id]).filter(x => x != null); const avg = v.length ? v.reduce((t, x) => t + x, 0) / v.length : null; return `<tr><td>${esc(q.n)}</td><td class="n">${avg == null ? '–' : avg.toFixed(2)}</td><td class="n">${v.length}</td></tr>`; }).join('');
    const txts = L.map(x => x.txt).filter(Boolean);
    openView('svres:' + sid, s.ttl, `<p class="hint">${L.length} وەڵام · بێ ناو.</p><div class="scroll"><table class="tbl"><thead><tr><th>پرسیار</th><th>تێکڕا (لە 5)</th><th>وەڵام</th></tr></thead><tbody>${rows}</tbody></table></div>${txts.length ? `<h4>چی باشتر بکرێت؟</h4>${txts.map(x => `<div class="cmsg" style="margin-bottom:6px">${esc(x)}</div>`).join('')}` : ''}`);
  } catch (e) { toast('نەهێنرا', true); }
}
async function surveyDone(sid) { try { if (localStorage.getItem(`kz_sv_${Z.env}_${sid}`)) return true; const d = await dref(`survey/${sid}/done/${Z.uid}`).get(); if (d.exists) { localStorage.setItem(`kz_sv_${Z.env}_${sid}`, '1'); return true; } } catch (e) {} return false; }
Z.svChecked = Z.svChecked || {};
function homeSurvey() {
  if (Z.role === 'owner' || Z.viewAs) return '';
  const L = openSurveys(); if (!L.length) return '';
  const s = L[0];
  if (Z.svChecked[s.id] == null) { Z.svChecked[s.id] = 'wait'; surveyDone(s.id).then(d => { Z.svChecked[s.id] = d; paint(); }); return ''; }
  if (Z.svChecked[s.id] !== false) return '';
  return `<div class="banner"><h3>${esc(s.ttl)}</h3><p class="hint" style="margin:0 0 8px">ڕاپرسییەکی کورت و بێ ناو، تا ${fmtD(s.t)}.</p><button class="btn pri" data-a="svAns:${s.id}">وەڵامدانەوە</button></div>`;
}
function homeAnn() {
  const unread = [...Z.ann.values()].filter(a => a.req && !(a.ack && a.ack[Z.uid]) && Z.role !== 'owner');
  const eomNow = Z.eom.get(C.addMonths(today().slice(0, 7) + '-01', -1).slice(0, 7));
  let h = '';
  if (eomNow) h += `<div class="infobox">🏅 کارمەندی مانگی ${esc(C.monthName(C.addMonths(today().slice(0, 7) + '-01', -1).slice(0, 7)))}: <b>${esc(nameOf(eomNow.emp))}</b></div>`;
  if (unread.length && !Z.viewAs) h += `<div class="banner"><h3>${unread.length} ڕاگەیاندنی نوێ</h3>${unread.slice(0, 2).map(a => `<p style="margin:4px 0"><b>${esc(a.ttl)}</b></p>`).join('')}<button class="btn pri" data-a="go:ann">خوێندنەوە</button></div>`;
  return h;
}
KZS.MOD.alerts.push(() => {
  if (Z.role !== 'owner' || Z.viewAs) return [];
  const out = [], last = [...Z.survey.values()].map(s => s.f).sort().pop();
  if (Z.setOK && (!last || C.dayDiff(last, today()) > 90)) out.push({c: 'new', t: 'کاتی ڕاپرسی ڕەزامەندی هاتووە (هەر 3 مانگ)', s: last ? `دوایین جار ${fmtD(last)}` : 'هێشتا هیچ ڕاپرسییەک نەکراوە', a: 'go:voice:ann', b: 'دەستپێکردن'});
  const nc = [...Z.cmp.values()].filter(x => x.to === 'own' && x.st === 'sent').length, ns = [...Z.sugg.values()].filter(x => x.st === 'new').length;
  if (nc) out.push({c: 'prep', t: `${nc} سکاڵای نەخوێندراوە`, a: 'go:voice:cmp', b: 'خوێندنەوە'});
  if (ns) out.push({c: 'prep', t: `${ns} پێشنیاری نوێ`, a: 'go:voice:sugg', b: 'خوێندنەوە'});
  const apps = [...Z.mres.values()].filter(x => x.app && !x.rep);
  if (apps.length) out.push({c: 'partial', t: `${apps.length} ناڕەزایی لەسەر ئەنجامی مانگانە`, s: apps.map(x => nameOf(x.emp)).join('، '), a: 'go:eval:res', b: 'بینین'});
  return out;
});

/* the person's file shows warnings; «پرۆفایلی من» shows mine */
KZS.MOD.meParts = KZS.MOD.meParts || [];
KZS.MOD.meParts.push(() => { const me = ME(); return me ? `<div class="box"><h3>ئاگادارکردنەوە و لێکۆڵینەوە</h3>${warnList(me, true)}</div>` : ''; });
KZS.MOD.empParts = KZS.MOD.empParts || [];
KZS.MOD.empParts.push(id => `<h4>ئاگادارکردنەوە و لێکۆڵینەوە</h4>${warnList(id, false)}${Z.role === 'owner' && !Z.viewAs ? `<button class="btn sm" data-a="warnNew:${id}">+ ئاگادارکردنەوە</button>` : ''}`);

KZS.MOD.demoCols.push('sugg', 'cmp', 'cmpstat', 'warn', 'ann');
KZS.reg({
  views: {voice: viewVoice, ann: viewAnn},
  homes: [{o: 3, f: homeAnn}, {o: 4, f: homeSurvey}],
  badges: {
    voice: () => Z.role === 'owner' && !Z.viewAs ? [...Z.cmp.values()].filter(x => x.to === 'own' && x.st === 'sent').length + [...Z.sugg.values()].filter(x => x.st === 'new').length : R() === 'exec' ? [...Z.cmp.values()].filter(x => x.to === 'binar' && x.st === 'sent').length : 0,
    ann: () => Z.role === 'owner' ? 0 : [...Z.ann.values()].filter(a => a.req && !(a.ack && a.ack[Z.uid])).length
  },
  acts: {
    suggNew: () => openSugg(), suggSend: () => suggSend(), cmpNew: () => openCmp(), cmpSend: () => cmpSend(),
    track: () => track($('#trIn').value), trackCode: c => { $('#trIn').value = c; track(c); },
    keyMake: () => keyMake(), keyOpen: () => keyOpen(),
    cmpSt: (id, st) => setSt(id, st), cmpRep: id => cmpReply(id),
    sgSt: (id, st) => sgSet(id, {st}), sgRew: async id => { const x = Z.sugg.get(id); if (!x) return; if (x.rew) return sgSet(id, {rew: false, rewNote: ''}); const r = await ask('پاداشتی پێشنیار', '<div class="fld"><label for="mRw">چ پاداشتێک (ئارەزوومەندانە)</label><input id="mRw"></div>', 'دیاریکردن', {collect: m => $('#mRw', m).value.trim() || ' '}); if (r) sgSet(id, {rew: true, rewNote: r.trim(), st: 'done'}); },
    sgRep: async id => { const r = await ask('وەڵامی پێشنیار', '<div class="fld"><textarea id="mRp"></textarea></div>', 'ناردن', {collect: m => $('#mRp', m).value.trim() || false}); if (r) sgSet(id, {rep: r, st: Z.sugg.get(id).st === 'new' ? 'read' : Z.sugg.get(id).st}); },
    warnNew: id => warnNew(id), warnRep: id => warnRep(id), warnDec: id => warnDec(id),
    annNew: () => annForm(null), annEdit: id => annForm(Z.ann.get(id)), annSave: id => annSave(typeof id === 'string' ? id : ''),
    annDel: async id => { const ok = await ask('سڕینەوەی ڕاگەیاندن؟', '', 'سڕینەوە', {cls: 'warn'}); if (ok) del('ann/' + id).then(() => toast('سڕایەوە'), () => {}); },
    annAck: id => upd('ann/' + id, {['ack.' + Z.uid]: isoNow()}).then(() => toast('سوپاس'), () => {}),
    svNew: () => svNew(), svAns: id => svAnswer(id), svSend: id => svSend(id), svRes: id => svRes(id), svClose: id => upd('survey/' + id, {on: false}).then(() => toast('داخرا'), () => {}),
    eomPick: (m, id) => eomPick(m, id)
  }
});
document.addEventListener('click', e => {
  if (!e.target.closest('#drawer')) return;
  const n = e.target.closest('[data-cn]'); if (n) { Z.cf.n = n.dataset.cn; cmpSync(); return; }
  const t = e.target.closest('[data-cto]'); if (t) { Z.cf.to = t.dataset.cto; cmpSync(); return; }
  const s = e.target.closest('[data-sv]'); if (s) { $$('.sp', s.parentElement).forEach(b => b.classList.toggle('on', b === s)); }
});
KZS.voice = {warnsOf, WK, token, code, sha, seal, unseal, makeKeys, unlockKey, sealTxt, openTxt, lookup};
})();
