/* Kezh staff — leave (مۆڵەت) and other requests: request → supervisor → factory manager (always the last approval).
   The balance is a list of movements (monthly share, leave taken, manual change with a reason), reset to zero at every period end. */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {$, $$, esc, rid, fmtD, fmtDs, today, num, norm, E, nameOf, A, deptN, posN, people, isOwn, isBoss, isSup, R, ME, team, leads,
  put, upd, del, batch, TS, isoNow, leavesOf, ledgerOf, balOf, infoOf, needMonth, pill, kv, empty, tabs, curTab, opt, monthNav, monOf,
  openForm, openView, closeDr, toast, ask, LTR, cref, dref, paint, syncAll, supervisors} = U;

const LT = id => Z.set.ltypes.find(x => x.id === id) || {id, n: id, ded: false, unit: 'day'};
const dhOf = id => (A(id) || C.asg(E(id), U.lastDay(E(id) || {})) || {dh: 8}).dh || 8;
const dur = (min, id) => C.durTxt(min, dhOf(id));
const ST = {sup: ['لای سەرپەرشتیار', 'prep'], own: ['لای بەڕێوەبەری کارگە', 'partial'], ok: ['پەسەندکرا', 'done'], no: ['ڕەتکرایەوە', 'cancel'], x: ['هەڵوەشێنرایەوە', 'new']};
const stPill = r => pill(ST[r.st] ? ST[r.st][0] : r.st, ST[r.st] ? ST[r.st][1] : 'new');
const reqs = () => [...Z.req.values()];
const byNew = (a, b) => (b.cd || '').localeCompare(a.cd || '') || String(b.up || '').localeCompare(String(a.up || ''));

/* ---------- describing a request ---------- */
function whatTxt(r) {
  if (r.type === 'attfix') return `ڕاستکردنەوەی ئامادەبوونی ${fmtD(r.ad)}: ${r.ain ? 'هاتن ' + r.ain : ''}${r.ain && r.aout ? ' · ' : ''}${r.aout ? 'ڕۆیشتن ' + r.aout : ''}`;
  const t = LT(r.lt);
  if (r.unit === 'hour') return `${t.n} · ${C.hmTxt(r.min)} کاتژمێر · ${fmtD(r.f)}`;
  const n = r.days || C.workDays(r.f, r.t || r.f, Z.set).length;
  return `${t.n} · ${n} ڕۆژ · ${fmtD(r.f)}${r.t && r.t !== r.f ? ' – ' + fmtD(r.t) : ''}`;
}
function stepsHTML(r) {
  const s = [];
  const step = w => (r.steps || []).filter(x => x.w === w).pop();
  const sv = step('sup'), ow = step('own');
  if (r.route === 'sup' || sv) s.push(sv ? `<span class="${sv.ok ? 'ok' : 'no'}">سەرپەرشتیار: ${sv.ok ? '✓' : '✗'}${sv.dep ? ' (جێگر)' : ''}</span>` : `<span class="${r.st === 'sup' ? 'now' : ''}">سەرپەرشتیار</span>`);
  s.push(ow ? `<span class="${ow.ok ? 'ok' : 'no'}">بەڕێوەبەری کارگە: ${ow.ok ? '✓' : '✗'}</span>` : `<span class="${r.st === 'own' || (r.st === 'sup' && !r.route) ? 'now' : ''}">بەڕێوەبەری کارگە</span>`);
  const notes = (r.steps || []).filter(x => x.note).map(x => `<small>${x.w === 'sup' ? 'سەرپەرشتیار' : x.w === 'own' ? 'بەڕێوەبەر' : 'کارمەند'}: ${esc(x.note)}</small>`);
  return `<div class="steps">${s.join('')}</div>${notes.join('<br>')}`;
}
/* warnings shown at approval: advance notice, others of the department off the same days, negative balance, sick-day limit, missing report */
function warnings(r) {
  const out = [];
  if (r.type !== 'leave') return out;
  const t = LT(r.lt), e = E(r.emp);
  const nw = C.noticeWarn(Z.set, r, r.cd || today());
  if (nw) out.push(`ماوەی داواکردنی پێشوەختە: دەبوو ${nw.need} ڕۆژ پێشتر بێت، ${nw.lead <= 0 ? 'هەمان ڕۆژ' : nw.lead + ' ڕۆژ پێشتر'} داواکراوە`);
  if (r.unit !== 'hour') {
    const days = C.workDays(r.f, r.t || r.f, Z.set), a = A(r.emp, r.f) || {};
    const dept = people(r.f).filter(x => (C.asg(x, r.f) || {}).d === a.d);
    const others = reqs().filter(x => x.id !== r.id && x.type === 'leave' && x.unit !== 'hour' && ['sup', 'own', 'ok'].includes(x.st) && x.emp !== r.emp && (A(x.emp, x.f) || {}).d === a.d);
    for (const d of days) {
      const off = others.filter(x => d >= x.f && d <= (x.t || x.f));
      if (off.length) { const left = dept.length - off.length - 1; out.push(`${fmtD(d)}: ${off.map(x => nameOf(x.emp) + (x.st === 'ok' ? '' : ' (چاوەڕوان)')).join('، ')} لە مۆڵەتدان؛ بەشی ${deptN(a.d)} تەنها ${left} کەسی تێدا دەمێنێت`); if (out.length > 6) break; }
    }
  }
  if (t.ded && e) {
    const b = balOf(r.emp, r.f >= today() ? r.f : today());
    const already = r.st === 'ok';
    const after = b ? (already ? b.total : b.total - (+r.min || 0)) : null;
    if (after != null && after < 0) out.push(`⚠ زیادەڕۆیی: باڵانس دوای ئەم مۆڵەتە دەبێتە ${dur(after, r.emp)}`);
  }
  if (r.lt === 'sick') {
    const y = (r.f || today()).slice(0, 4), max = +t.maxYear || 30;
    const used = reqs().filter(x => x.emp === r.emp && x.lt === 'sick' && x.st === 'ok' && x.id !== r.id && (x.f || '').startsWith(y)).reduce((s, x) => s + C.range(x.f, x.t || x.f).length, 0);
    const mine = C.range(r.f, r.t || r.f).length;
    if (used + mine > max) out.push(`مۆڵەتی نەخۆشی ئەمساڵ دەبێتە ${used + mine} ڕۆژ (زیاتر لە ${max} ڕۆژی بە مووچە)`);
    if (!r.file) out.push('ڕاپۆرتی پزیشکی هێشتا بار نەکراوە');
  }
  return out;
}

/* ---------- the request form ---------- */
function colleagues(me) {
  const a = A(me) || {};
  const all = people().filter(x => x.id !== me);
  const same = all.filter(x => (A(x.id) || {}).d === a.d);
  const skilled = all.filter(x => (A(x.id) || {}).d !== a.d && (x.skills || []).includes(a.d));
  return {same, skilled, rest: all.filter(x => !same.includes(x) && !skilled.includes(x))};
}
function subSelect(me, sel) {
  const {same, skilled, rest} = colleagues(me);
  const g = (l, list) => list.length ? `<optgroup label="${esc(l)}">${list.map(x => opt(x.id, x.n, x.id === sel)).join('')}</optgroup>` : '';
  const dirOpts = !isBoss() && !same.length && !skilled.length ? Object.entries(Z.dir).filter(([id, d]) => id !== me && d.on).map(([id, d]) => opt(id, d.n, id === sel)).join('') : '';
  return `<select id="lSub">${opt('', '— هیچ —', !sel)}${g('هەمان بەش', same)}${g('شارەزای ئەم بەشە', skilled)}${g('هی تر', rest)}${dirOpts}</select>`;
}
function openReq(kind) {
  const me = ME(); if (!me || !E(me)) return toast('هەژمارەکەت بە کارمەندێک نەبەستراوەتەوە', true);
  if (kind === 'attfix') {
    openForm('attfix', 'داواکردنی ڕاستکردنەوەی ئامادەبوون', `<p class="hint">بۆ نموونە ئەگەر لەبیرت چوو هاتن یان ڕۆیشتن تۆمار بکەیت. دەچێت بۆ سەرپەرشتیار و پاشان بەڕێوەبەری کارگە.</p>
      <div class="grid3"><div class="fld"><label for="fxD">ڕۆژ</label><input type="date" id="fxD" value="${today()}" max="${today()}"></div><div class="fld"><label for="fxI">کاتی هاتن</label><input type="time" id="fxI"></div><div class="fld"><label for="fxO">کاتی ڕۆیشتن</label><input type="time" id="fxO"></div></div>
      <div class="fld"><label for="fxW">هۆکار</label><input id="fxW" placeholder="بۆ نموونە: مۆبایلەکەم کوژابووەوە"></div>`, '<button class="btn pri" data-a="reqSend:attfix">ناردن</button><button class="btn" data-close>پاشگەزبوونەوە</button>');
    return;
  }
  const types = Z.set.ltypes, d1 = C.addDays(today(), 1);
  openForm('leave', 'داواکردنی مۆڵەت', `<div class="fld"><span class="lab">جۆری مۆڵەت</span><div class="chips" id="lType">${types.map((t, i) => `<button type="button" class="cf${i === 0 ? ' on' : ''}" data-lt="${esc(t.id)}">${esc(t.n)}</button>`).join('')}</div></div>
    <div class="grid3" id="lDays"><div class="fld"><label for="lF">لە بەروار</label><input type="date" id="lF" value="${d1}"></div><div class="fld"><label for="lT">تا بەروار</label><input type="date" id="lT" value="${d1}"></div></div>
    <div class="grid3" id="lHours" hidden><div class="fld"><label for="lHD">ڕۆژ</label><input type="date" id="lHD" value="${d1}"></div><div class="fld"><label for="lHH">چەند کاتژمێر</label><input id="lHH" inputmode="numeric" value="1"></div><div class="fld"><label for="lHM">خولەک</label><select id="lHM">${[0, 15, 30, 45].map(m => opt(m, m)).join('')}</select></div></div>
    <div class="fld"><span class="lab">هۆکار</span><div class="chips" id="lWhy">${Z.set.reasons.map(x => `<button type="button" class="cf" data-why="${esc(x)}">${esc(x)}</button>`).join('')}</div><input id="lNote" placeholder="ڕوونکردنەوە (ئارەزوومەندانە)" style="margin-top:8px"></div>
    <div class="fld"><label for="lSub">جێگرەوە</label>${subSelect(me, '')}</div>
    <div class="fld" id="lFileW" hidden><label for="lFile">وێنەی ڕاپۆرتی پزیشکی</label><input type="file" id="lFile" accept="image/*"><span class="hint" style="margin:0">ئەگەر نەخۆشییەکە کتوپڕە، پێش دەستپێکی دەوام سەرپەرشتیار ئاگادار بکەرەوە و ڕاپۆرتەکە لە کاتی گەڕانەوەدا بار بکە.</span></div>
    <div id="lPrev"></div>`, '<button class="btn pri" data-a="reqSend:leave">ناردنی داواکاری</button><button class="btn" data-close>پاشگەزبوونەوە</button>');
  Z.lf = {lt: types[0].id, why: ''};
  formSync();
}
function readLeaveForm() {
  const me = ME(), t = LT(Z.lf.lt);
  const r = {type: 'leave', emp: me, lt: t.id, unit: t.unit === 'hour' ? 'hour' : 'day'};
  if (r.unit === 'hour') { r.f = $('#lHD').value; r.t = r.f; r.min = Math.max(0, Math.round(num($('#lHH').value) * 60 + num($('#lHM').value))); }
  else { r.f = $('#lF').value; r.t = $('#lT').value || r.f; if (t.fixed && t.cal) r.t = C.addDays(r.f, (+t.fixed || 1) - 1); if (r.t < r.f) r.t = r.f; r.days = t.cal ? C.range(r.f, r.t).length : C.workDays(r.f, r.t, Z.set).length; r.min = t.ded ? C.reqMinutes(E(me), Z.set, r) : 0; }
  r.why = Z.lf.why || ''; r.note = ($('#lNote').value || '').trim(); r.sub = $('#lSub').value || '';
  return r;
}
function formSync() {
  if (!$('#lType')) return;
  const t = LT(Z.lf.lt);
  $$('#lType .cf').forEach(b => b.classList.toggle('on', b.dataset.lt === Z.lf.lt));
  $$('#lWhy .cf').forEach(b => b.classList.toggle('on', b.dataset.why === Z.lf.why));
  $('#lDays').hidden = t.unit === 'hour'; $('#lHours').hidden = t.unit !== 'hour'; $('#lFileW').hidden = !t.doc;
  if (t.fixed && t.cal && $('#lF').value) $('#lT').value = C.addDays($('#lF').value, (+t.fixed || 1) - 1);
  const r = readLeaveForm(), me = ME(), b = balOf(me, r.f && r.f > today() ? r.f : today());
  const w = warnings(Object.assign({}, r, {cd: today(), id: '_new'}));
  let h = '';
  if (r.unit === 'hour') h += `<div class="infobox">${C.hmTxt(r.min)} کاتژمێر${t.ded ? ' لە باڵانسەکەت دەبڕێت' : ''}.`;
  else h += `<div class="infobox">${r.days} ڕۆژی کار${t.ded ? ` = ${dur(r.min, me)} لە باڵانسەکەت دەبڕێت` : ' (لە باڵانس نابڕێت)'}.`;
  if (t.ded && b) h += ` باڵانسی ئێستا ${dur(b.total, me)} · دوای ئەم مۆڵەتە <b class="${b.total - r.min < 0 ? 'short-txt' : ''}">${dur(b.total - r.min, me)}</b>`;
  if (t.owner) h += ' ژمارەی ڕۆژەکان بەڕێوەبەری کارگە لە کاتی پەسەندکردندا دیاری دەکات.';
  h += '</div>';
  if (w.length) h += `<div class="warnbox"><b>ئاگاداری</b> (ڕێگری نییە، داواکارییەکە دەنێردرێت)<ul>${w.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
  $('#lPrev').innerHTML = h;
}
async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    let side = 1600, q = 0.72, data = '';
    for (let k = 0; k < 8; k++) {
      const s = Math.min(1, side / Math.max(img.width, img.height)), c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      data = c.toDataURL('image/jpeg', q).split(',')[1];
      if (data.length < 380000) break;
      side = Math.round(side * 0.82); q = Math.max(0.45, q - 0.07);
    }
    return data;
  } finally { URL.revokeObjectURL(url); }
}
async function uploadFile(emp, reqId, file) {
  const data = await compressImage(file);
  const id = 'f' + rid(10);
  await put('files/' + id, {emp, req: reqId, mime: 'image/jpeg', data, n: (file.name || '').slice(0, 80), at: isoNow(), by: Z.uid});
  return id;
}
function routeOf(me) {
  const a = A(me) || {}; const s = a.sup ? E(a.sup) || null : null;
  if (!a.sup || a.sup === 'exec' || (E(me) || {}).role === 'sup') return 'own';   // under بینەر: requests go to the factory manager
  const sd = s || {};
  const away = sd.away && sd.away.f && sd.away.t && today() >= sd.away.f && today() <= sd.away.t;
  if (away && !sd.dep) return 'own';
  return 'sup';
}
async function sendReq(kind) {
  const me = ME(); if (!me) return;
  if (Z.viewAs && !(Z.env === 'test' && Z.role === 'owner')) return toast('لە دۆخی بینیندا ناکرێت', true);
  let r;
  if (kind === 'attfix') {
    const ad = $('#fxD').value, ain = $('#fxI').value, aout = $('#fxO').value, why = $('#fxW').value.trim();
    if (!ad || (!ain && !aout)) return toast('ڕۆژ و بەلایەنی کەمەوە یەک کات بنووسە', true);
    if (!why) return toast('هۆکارەکە بنووسە', true);
    r = {type: 'attfix', emp: me, ad, ain, aout, why};
  } else {
    r = readLeaveForm();
    const t = LT(r.lt);
    if (!r.f) return toast('بەروار دیاری بکە', true);
    if (r.unit === 'hour' && !(r.min > 0)) return toast('ژمارەی کاتژمێر بنووسە', true);
    if (r.unit !== 'hour' && !t.cal && !r.days) return toast('ئەم ماوەیە هیچ ڕۆژێکی کاری تێدا نییە', true);
    if (!r.why) return toast('هۆکارێک هەڵبژێرە', true);
    r.f0 = r.f; r.t0 = r.t;
  }
  const id = 'r' + rid(10), route = routeOf(me);
  Object.assign(r, {st: route, route, steps: [{w: 'emp', by: Z.uid, at: isoNow(), ok: true}], at: TS(), cd: today(), up: isoNow()});
  const f = kind === 'leave' && $('#lFile') && $('#lFile').files[0];
  $$('#drFoot .btn').forEach(b => b.disabled = true);
  try {
    if (f) { toast('وێنەکە بچووک دەکرێتەوە و بار دەکرێت…'); r.file = await uploadFile(me, id, f); }
    await put('req/' + id, r);
    queueNotify(route === 'sup' ? 'sup' : 'own', me, `داواکاری نوێ: ${nameOf(me)} · ${whatTxt(r)}`);
  } catch (e) { $$('#drFoot .btn').forEach(b => b.disabled = false); return; }
  toast('داواکارییەکەت نێردرا'); closeDr(); paint(true);
}
/* the push sender (when it is switched on) reads this queue; until then the badges in the app show the same */
function queueNotify(to, emp, txt) { U.notify(to, emp, txt, {t: 'مۆڵەت و داواکاری', link: '#s-leave'}); }

/* ---------- decisions ---------- */
async function decide(id, ok, opts = {}) {
  const r = Z.req.get(id); if (!r) return;
  const asOwner = Z.role === 'owner';
  const asLead = !asOwner && leads(r.emp) && r.st === 'sup';
  if (!asOwner && !asLead) return toast('ئەم بڕیارە لە دەسەڵاتی تۆدا نییە', true);
  let note = opts.note || '';
  let tFix = null;
  if (!opts.bulk) {
    const w = warnings(r), t = LT(r.lt);
    const needDays = ok && asOwner && r.type === 'leave' && t.owner && r.unit !== 'hour';
    const body = `<p><b>${esc(nameOf(r.emp))}</b> · ${esc(whatTxt(r))}</p>${r.why ? `<p class="hint">هۆکار: ${esc(r.why)}${r.note ? ' · ' + esc(r.note) : ''}</p>` : ''}${w.length ? `<div class="warnbox"><b>ئاگاداری</b><ul>${w.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
      ${needDays ? `<div class="fld"><label for="mTo">تا بەروار (ژمارەی ڕۆژەکان تۆ دیاری دەکەیت)</label><input type="date" id="mTo" value="${esc(r.t || r.f)}" min="${esc(r.f)}"></div>` : ''}
      <div class="fld"><label for="mNote">${ok ? 'تێبینی (ئارەزوومەندانە)' : 'هۆکاری ڕەتکردنەوە'}</label><input id="mNote"></div>`;
    const res = await ask(ok ? (asOwner ? 'پەسەندکردنی کۆتایی' : 'پەسەندکردن و ناردن بۆ بەڕێوەبەری کارگە') : 'ڕەتکردنەوە', body, ok ? 'پەسەندکردن' : 'ڕەتکردنەوە', {cls: ok ? 'pri' : 'warn', collect: m => { const n = $('#mNote', m).value.trim(); if (!ok && !n) { toast('هۆکاری ڕەتکردنەوە بنووسە', true); return false; } return {n, to: $('#mTo', m) ? $('#mTo', m).value : null}; }});
    if (!res) return;
    note = res.n; tFix = res.to;
  }
  const step = {w: asOwner ? 'own' : 'sup', by: Z.uid, at: isoNow(), ok: !!ok, note};
  if (asLead && Z.u && (Z.u.dteam || []).includes(r.emp) && !(Z.u.team || []).includes(r.emp)) step.dep = true;   // the deputy acted for an absent supervisor
  const st = !ok ? 'no' : asOwner ? 'ok' : 'own';
  const b = batch();
  const ch = {st, steps: [...(r.steps || []), step], up: isoNow()};
  let r2 = Object.assign({}, r, ch);
  if (asOwner && ok && tFix && tFix !== r.t) { ch.t = tFix; r2.t = tFix; ch.days = C.workDays(r.f, tFix, Z.set).length; }
  b.update('req/' + id, ch);
  if (asOwner && ok && r.type === 'leave') {
    const t = LT(r.lt), e = E(r.emp);
    if (t.ded && e) C.useEntries(e, Z.set, r2).forEach((x, k) => b.set(`ledger/${id}_${k}`, {emp: r.emp, k: 'use', min: x.min, d: x.d, ref: id, lt: r.lt, by: Z.uid, at: isoNow()}));
    if (e && (e.role === 'sup') && e.dep && r.unit !== 'hour') b.update('emp/' + r.emp, {away: {f: r.f, t: r2.t || r.f}});
  }
  if (asOwner && ok && r.type === 'attfix' && KZS.att && KZS.att.writeTimes) {
    try { await b.commit(); const chT = {}; if (r.ain) chT.ci = r.ain; if (r.aout) chT.co = r.aout; await KZS.att.writeTimes(r.emp, r.ad, chT, 'داواکاری پەسەندکراو: ' + (r.why || '')); }
    catch (e) { return; }
  } else {
    try { await b.commit(); } catch (e) { return; }
  }
  if (asOwner && ok && r.type === 'leave' && E(r.emp) && E(r.emp).role === 'sup' && E(r.emp).dep) { E(r.emp).away = {f: r.f, t: r2.t || r.f}; syncAll().catch(() => {}); }
  if (!asOwner && ok) queueNotify('own', r.emp, `داواکاری پەسەندکرا لەلایەن سەرپەرشتیار: ${nameOf(r.emp)} · ${whatTxt(r)}`);
  queueNotify('emp', r.emp, `${whatTxt(r)}: ${ST[st][0]}`);
  if (!opts.bulk) toast(ST[st][0]);
  paint(true);
}
async function bulkApprove() {
  const ids = $$('.rqChk').filter(x => x.checked).map(x => x.value);
  if (!ids.length) return toast('سەرەتا داواکارییەکان دیاری بکە', true);
  const L = ids.map(id => Z.req.get(id)).filter(Boolean);
  const needDays = L.filter(r => r.type === 'leave' && LT(r.lt).owner);
  if (needDays.length) return toast('مۆڵەتی هاوسەرگیری/لەدایکبوون/کۆچی دوایی و بێ مووچە یەک یەک پەسەند بکە، چونکە ژمارەی ڕۆژ دیاری دەکەیت', true);
  const rows = L.map(r => { const w = warnings(r); return `<li><b>${esc(nameOf(r.emp))}</b> · ${esc(whatTxt(r))}${w.length ? `<br><small class="short-txt">${w.map(esc).join(' · ')}</small>` : ''}</li>`; }).join('');
  const ok = await ask(`پەسەندکردنی ${L.length} داواکاری`, `<ul style="padding-inline-start:18px;line-height:1.8">${rows}</ul>`, 'پەسەندکردنی هەموویان'); if (!ok) return;
  let n = 0; for (const r of L) { try { await decide(r.id, true, {bulk: true}); n++; } catch (e) {} }
  toast(`${n} داواکاری پەسەند کران`);
}
async function cancelReq(id) {
  const r = Z.req.get(id); if (!r) return;
  if (r.st === 'ok') {
    if (Z.role !== 'owner') return;
    const ok = await ask('هەڵوەشاندنەوەی مۆڵەتی پەسەندکراو؟', '<p>ئەو بڕەی لە باڵانس بڕابوو دەگەڕێتەوە و لە ئامادەبوونیش لادەبرێت.</p>', 'هەڵوەشاندنەوە', {cls: 'warn'}); if (!ok) return;
    const b = batch().update('req/' + id, {st: 'x', steps: [...(r.steps || []), {w: 'own', by: Z.uid, at: isoNow(), ok: false, note: 'هەڵوەشێنرایەوە دوای پەسەندکردن'}], up: isoNow()});
    ledgerOf(r.emp).filter(x => x.ref === id).forEach(x => b.del('ledger/' + x.id));
    try { await b.commit(); toast('هەڵوەشێنرایەوە'); } catch (e) {}
    return;
  }
  const ok = await ask('هەڵوەشاندنەوەی داواکاری؟', `<p>${esc(whatTxt(r))}</p>`, 'هەڵوەشاندنەوە', {cls: 'warn'}); if (!ok) return;
  try { await upd('req/' + id, {st: 'x', steps: [...(r.steps || []), {w: 'emp', by: Z.uid, at: isoNow(), ok: false, note: 'هەڵوەشێنرایەوە'}], up: isoNow()}); toast('هەڵوەشێنرایەوە'); } catch (e) {}
}
async function attachFile(id) {
  const r = Z.req.get(id); if (!r) return;
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { toast('بار دەکرێت…'); const fid = await uploadFile(r.emp, id, f); await upd('req/' + id, {file: fid}); toast('ڕاپۆرتەکە بار کرا'); } catch (e) {} };
  inp.click();
}
async function showFile(fid) {
  try { const s = await dref('files/' + fid).get(); if (!s.exists) return toast('فایلەکە نەدۆزرایەوە', true); const d = s.data(); openView('file:' + fid, 'ڕاپۆرتی پزیشکی', `<img src="data:${esc(d.mime || 'image/jpeg')};base64,${d.data}" alt="ڕاپۆرتی پزیشکی" style="width:100%;border-radius:12px">`); }
  catch (e) { toast('نەکرایەوە: ' + (e.code || ''), true); }
}

/* ---------- lists ---------- */
function reqCard(r, opts = {}) {
  const canOwn = Z.role === 'owner' && !Z.viewAs && ['sup', 'own'].includes(r.st);
  const canLead = !Z.viewAs && Z.role !== 'owner' && r.st === 'sup' && leads(r.emp);
  const mine = r.emp === ME() && !Z.viewAs;
  const w = (canOwn || canLead || opts.warn) ? warnings(r) : [];
  const b = [];
  if (canOwn || canLead) b.push(`<button class="btn sm pri" data-a="reqOk:${r.id}">${canOwn ? 'پەسەندکردن' : 'پەسەندکردن ← بەڕێوەبەر'}</button><button class="btn sm warn" data-a="reqNo:${r.id}">ڕەتکردنەوە</button>`);
  if (mine && ['sup', 'own'].includes(r.st)) b.push(`<button class="btn sm" data-a="reqX:${r.id}">هەڵوەشاندنەوە</button>`);
  if (Z.role === 'owner' && !Z.viewAs && r.st === 'ok' && r.type === 'leave') b.push(`<button class="btn sm" data-a="reqX:${r.id}">هەڵوەشاندنەوە</button>`);
  if (r.file) b.push(`<button class="btn sm" data-a="showFile:${r.file}">ڕاپۆرتی پزیشکی</button>`);
  else if (mine && LT(r.lt).doc && r.st !== 'x' && r.st !== 'no') b.push(`<button class="btn sm" data-a="attach:${r.id}">بارکردنی ڕاپۆرتی پزیشکی</button>`);
  return `<div class="rq">${opts.chk && (canOwn) ? `<label class="chk" style="margin:0"><input type="checkbox" class="rqChk" value="${r.id}"> هەڵبژاردن</label>` : ''}<div class="r1"><b>${esc(nameOf(r.emp))}</b>${stPill(r)}<span class="tag">${fmtD(r.cd)}</span></div>
    <div>${esc(whatTxt(r))}${r.type === 'leave' && LT(r.lt).ded && r.min ? ` <small style="color:var(--mut)">(${esc(dur(r.min, r.emp))})</small>` : ''}</div>
    ${r.why ? `<div class="hint" style="margin:0">هۆکار: ${esc(r.why)}${r.note ? ' · ' + esc(r.note) : ''}${r.sub ? ` · جێگرەوە: ${esc(nameOf(r.sub))}` : ''}</div>` : ''}
    ${stepsHTML(r)}${w.length ? `<div class="warnbox" style="margin:4px 0 0"><ul style="margin:0">${w.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${b.length ? `<div class="acts">${b.join('')}</div>` : ''}</div>`;
}
const pendingForMe = () => reqs().filter(r => Z.role === 'owner' ? ['sup', 'own'].includes(r.st) : (r.st === 'sup' && leads(r.emp) && r.emp !== ME())).sort((a, b) => (a.st === 'own' ? 0 : 1) - (b.st === 'own' ? 0 : 1) || (a.cd || '').localeCompare(b.cd || ''));
function balanceCard(id) {
  const b = balOf(id); if (!b) return '';
  const dh = dhOf(id), next = C.addMonths(today().slice(0, 7) + '-01', 1);
  return `<div class="box"><h3>باڵانسی مۆڵەت</h3><div class="bal ${b.total < 0 ? 'neg' : ''}">${esc(C.durTxt(b.total, dh, {hrs: true}))}${b.total < 0 ? ' <span class="tag r">⚠ زیادەڕۆیی</span>' : ''}</div>
    <p class="hint">ماوەی ${fmtD(b.p.s)} – ${fmtD(b.p.e)} · کۆبووەوە ${esc(C.durTxt(b.accSum, dh))} · بەکارهات ${esc(C.durTxt(-b.use, dh))}${b.adj ? ` · گۆڕینی دەستی ${esc(C.durTxt(b.adj, dh))}` : ''}. بەشی مانگی داهاتوو لە ${fmtD(next)} زیاد دەکرێت؛ لە ${fmtD(b.p.e)} باڵانس دەبێتەوە سفر.</p>
    <button class="btn sm" data-a="ledger:${id}">وردەکاری جووڵەکان</button></div>`;
}
function openLedger(id) {
  const b = balOf(id); if (!b) return;
  const dh = dhOf(id);
  const L = [...b.acc.map(x => ({d: x.d, t: x.per ? 'مۆڵەتی ئەم ماوەیە' : 'بەشی مانگ', min: x.min})), ...b.L.map(x => ({d: x.d, t: x.k === 'use' ? `${LT(x.lt).n || 'مۆڵەت'}` : `گۆڕینی دەستی${x.why ? ': ' + x.why : ''}`, min: x.min}))].sort((a, c) => a.d < c.d ? -1 : 1);
  let run = 0;
  const rows = L.map(x => { run += x.min; return `<tr><td>${fmtD(x.d)}</td><td>${esc(x.t)}</td><td class="n${x.min < 0 ? ' short-txt' : ''}">${x.min > 0 ? '+' : ''}${esc(C.durTxt(x.min, dh))}</td><td class="n">${esc(C.durTxt(run, dh))}</td></tr>`; }).join('');
  const prev = C.addDays(b.p.s, -1), pb = balOf(id, prev);
  openView('ledger:' + id, `جووڵەکانی مۆڵەتی ${nameOf(id)}`, `<p class="hint">ماوەی ${fmtD(b.p.s)} – ${fmtD(b.p.e)}، لە سفرەوە دەست پێدەکات. هەر ژمارەیەک لێرە سەرچاوەکەی دیارە.${+dh !== 8 ? ` ڕۆژێکی ${esc(nameOf(id))} ${dh} کاتژمێرە.` : ''}</p><div class="scroll"><table class="tbl"><thead><tr><th>بەروار</th><th>جووڵە</th><th>بڕ</th><th>باڵانس</th></tr></thead><tbody>${rows || '<tr><td colspan="4">هیچ جووڵەیەک نییە</td></tr>'}</tbody></table></div>${pb && (pb.acc.length || pb.L.length) ? `<p class="hint">ماوەی پێشوو بە ${esc(C.durTxt(pb.total, dh))} کۆتایی هات و سفر کرایەوە.</p>` : ''}${Z.role === 'owner' && !Z.viewAs ? `<button class="btn" data-a="adj:${id}">گۆڕینی دەستی</button>` : ''}`);
}
async function adjust(id) {
  if (Z.role !== 'owner') return;
  const r = await ask(`گۆڕینی دەستیی باڵانسی ${nameOf(id)}`, `<p class="hint">بۆ نموونە باڵانسی پێش دەستپێکی ئەپەکە، یان ڕۆژی قەرەبوو بۆ کارکردن لە پشوودا. هەموو گۆڕانکارییەک بە هۆکارەوە لە جووڵەکاندا دەمێنێت.</p>
    <div class="grid3"><div class="fld"><label for="mSg">جۆر</label><select id="mSg">${opt('+', 'زیادکردن')}${opt('-', 'کەمکردنەوە')}</select></div><div class="fld"><label for="mD">ڕۆژ</label><input id="mD" inputmode="decimal" value="0"></div><div class="fld"><label for="mH">کاتژمێر</label><input id="mH" inputmode="decimal" value="0"></div><div class="fld"><label for="mDt">بەروار</label><input type="date" id="mDt" value="${today()}"></div></div>
    <div class="fld"><label for="mW">هۆکار (پێویستە)</label><input id="mW" placeholder="بۆ نموونە: باڵانسی سەرەتا لە فایلی ئێکسڵ"></div>`, 'پاشەکەوتکردن', {collect: m => { const w = $('#mW', m).value.trim(); const min = Math.round(num($('#mD', m).value) * dhOf(id) * 60 + num($('#mH', m).value) * 60); if (!w) { toast('هۆکارەکە بنووسە', true); return false; } if (!min) { toast('بڕەکە بنووسە', true); return false; } return {min: $('#mSg', m).value === '-' ? -min : min, d: $('#mDt', m).value || today(), w}; }});
  if (!r) return;
  try { await put('ledger/a' + rid(10), {emp: id, k: 'adj', min: r.min, d: r.d, why: r.w, by: Z.uid, at: isoNow()}); toast('پاشەکەوت کرا'); closeDr(); } catch (e) {}
}

/* ---------- views ---------- */
function viewLeave() {
  const r = R(), me = ME();
  if (r === 'emp') return myLeaveHTML(true);
  const pend = pendingForMe();
  const tab = curTab('leave', 'pend');
  let h = `<div class="shead"><h2>${isBoss() ? 'مۆڵەت و داواکارییەکان' : 'مۆڵەت'}</h2><div class="tools">${me ? '<button class="btn pri" data-a="reqNew:leave">+ داواکردنی مۆڵەت</button>' : ''}</div></div>`;
  h += tabs('leave', [['pend', 'چاوەڕێی بڕیار', pend.length || ''], ...(isBoss() ? [['bal', 'باڵانسی مۆڵەت'], ['log', 'تۆماری مۆڵەت'], ['all', 'هەموو داواکارییەکان']] : [['team', 'داواکاری و باڵانسی تیم']]), ...(me ? [['mine', 'مۆڵەتی خۆم']] : [])]);
  if (tab === 'pend') {
    if (!pend.length) h += empty(Z.role === 'exec' ? 'هیچ داواکارییەکی کراوە نییە.' : 'هیچ داواکارییەک چاوەڕێی بڕیاری تۆ نییە.');
    else { const canBulk = Z.role === 'owner' && !Z.viewAs && pend.some(x => true); h += `${canBulk ? '<div class="row-bar" style="margin-bottom:10px"><label class="chk"><input type="checkbox" id="rqAll"> هەموو</label><button class="btn pri" data-a="bulk">پەسەندکردنی دیاریکراوەکان</button></div>' : ''}<div class="list2">${pend.map(x => reqCard(x, {chk: true})).join('')}</div>`; }
    if (Z.role === 'exec') { const open = reqs().filter(x => ['sup', 'own'].includes(x.st)); if (open.length) h += `<div class="list2">${open.map(x => reqCard(x, {warn: true})).join('')}</div>`; }
  } else if (tab === 'bal') h += balancesHTML();
  else if (tab === 'log') h += logHTML();
  else if (tab === 'all') { const L = reqs().sort(byNew).slice(0, 200); h += L.length ? `<div class="list2">${L.map(x => reqCard(x)).join('')}</div>` : empty('هێشتا هیچ داواکارییەک نییە.'); }
  else if (tab === 'team') { const ids = team(); h += balancesHTML(ids); const L = reqs().filter(x => ids.includes(x.emp)).sort(byNew).slice(0, 80); h += `<h2>داواکارییەکانی تیم</h2>` + (L.length ? `<div class="list2">${L.map(x => reqCard(x)).join('')}</div>` : empty('هیچ داواکارییەک نییە.')); }
  else if (tab === 'mine') h += myLeaveHTML(false);
  return h;
}
function myLeaveHTML(top) {
  const me = ME(); if (!me || !E(me)) return empty('هەژمارەکەت بە کارمەندێک نەبەستراوەتەوە.');
  const L = reqs().filter(r => r.emp === me).sort(byNew);
  let h = top ? `<div class="shead"><h2>مۆڵەت</h2><div class="tools"><button class="btn pri" data-a="reqNew:leave">+ داواکردنی مۆڵەت</button></div></div>` : '';
  h += balanceCard(me);
  h += `<div class="row-bar" style="margin:4px 0 10px"><h2 style="margin:0">داواکارییەکانم</h2><button class="btn sm" data-a="reqNew:attfix">داواکردنی ڕاستکردنەوەی ئامادەبوون</button></div>`;
  h += L.length ? `<div class="list2">${L.map(x => reqCard(x)).join('')}</div>` : empty('هێشتا هیچ داواکارییەکت نییە.');
  return h;
}
function balancesHTML(ids) {
  const list = (ids || people().map(e => e.id)).filter(id => E(id) && A(id));
  if (!list.length) return empty('هیچ کەسێک نییە.');
  const rows = list.map(id => { const b = balOf(id), dh = dhOf(id); return {id, b, dh}; }).sort((x, y) => (x.b ? x.b.total : 0) - (y.b ? y.b.total : 0));
  return `<div class="scroll"><table class="tbl stack"><thead><tr><th>کارمەند</th><th>کۆبووەوە</th><th>بەکارهات</th><th>گۆڕینی دەستی</th><th>ماوە</th><th>دۆخ</th><th></th></tr></thead><tbody>${rows.map(({id, b, dh}) => b ? `<tr><td>${esc(nameOf(id))}${+dh !== 8 ? `<br><small style="color:var(--mut)">ڕۆژ = ${dh} کاتژمێر</small>` : ''}</td><td>${esc(C.durTxt(b.accSum, dh))}</td><td>${esc(C.durTxt(-b.use, dh))}</td><td>${b.adj ? esc(C.durTxt(b.adj, dh)) : '–'}</td><td><b class="${b.total < 0 ? 'short-txt' : ''}" style="font-weight:normal">${esc(C.durTxt(b.total, dh, {hrs: true}))}</b></td><td>${b.total < 0 ? '<span class="tag r">⚠ زیادەڕۆیی</span>' : b.total === 0 ? '<span class="tag">هیچ نەماوە</span>' : '<span class="tag g">ماوە هەیە</span>'}</td><td><button class="btn sm" data-a="ledger:${id}">وردەکاری</button>${Z.role === 'owner' && !Z.viewAs ? ` <button class="btn sm" data-a="adj:${id}">گۆڕین</button>` : ''}</td></tr>` : '').join('')}</tbody></table></div>
    <p class="hint">ماوەی ئێستا: ${fmtD(C.periodOf(today(), Z.set.leave.resets).s)} – ${fmtD(C.periodOf(today(), Z.set.leave.resets).e)}. ${C.accrualNote(Z.set)}</p>`;
}
function logRows(m) {
  return reqs().filter(r => r.type === 'leave' && r.st === 'ok' && (r.f || '').slice(0, 7) === m).sort((a, b) => a.f < b.f ? -1 : 1);
}
function logHTML() {
  const m = monOf('llog'), L = logRows(m);
  return `<div class="row-bar">${monthNav('llog', m)}<div class="tools"><button class="btn" data-a="repGo:leavelog">چاپ / Excel</button></div></div>${L.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>ژ</th><th>بەروار</th><th>مانگ</th><th>ناوی کارمەند</th><th>جۆری مۆڵەت</th><th>یەکە</th><th>بڕ</th><th>لە بەروار</th><th>تا بەروار</th><th>جێگرەوە</th><th>هۆکار</th></tr></thead><tbody>${L.map((r, k) => `<tr><td class="n">${k + 1}</td><td class="n">${fmtD(r.cd)}</td><td>${esc(C.MONTHS[+r.f.slice(5, 7) - 1])}</td><td>${esc(nameOf(r.emp))}</td><td>${esc(LT(r.lt).n)}</td><td>${r.unit === 'hour' ? 'کاتژمێر' : 'ڕۆژ'}</td><td class="n">${r.unit === 'hour' ? LTR(C.hmTxt(r.min)) : (r.days || C.workDays(r.f, r.t || r.f, Z.set).length)}</td><td class="n">${fmtD(r.f)}</td><td class="n">${fmtD(r.t || r.f)}</td><td>${esc(r.sub ? nameOf(r.sub) : '–')}</td><td>${esc([r.why, r.note].filter(Boolean).join(' · '))}</td></tr>`).join('')}</tbody></table></div>` : empty('لەم مانگەدا هیچ مۆڵەتێکی پەسەندکراو نییە.')}`;
}

/* ---------- home blocks and badges ---------- */
function homeEmp() {
  if (isBoss()) return '';
  const me = ME(); if (!me || !E(me)) return '';
  const b = balOf(me), dh = dhOf(me);
  const L = reqs().filter(r => r.emp === me && (['sup', 'own'].includes(r.st) || (r.up && Date.now() - Date.parse(r.up) < 7 * 864e5))).sort(byNew).slice(0, 4);
  return `<div class="box" style="margin-top:16px"><div class="row-bar"><h3 style="margin:0">مۆڵەت</h3><button class="btn sm pri" data-a="reqNew:leave">+ داواکردن</button></div>
    ${b ? `<div class="bal ${b.total < 0 ? 'neg' : ''}" style="margin-top:6px">${esc(C.durTxt(b.total, dh, {hrs: true}))}${b.total < 0 ? ' <span class="tag r">⚠ زیادەڕۆیی</span>' : ''}</div><p class="hint" style="margin:0">باڵانسی ماوە تا ${fmtD(b.p.e)}</p>` : ''}
    ${L.length ? `<div class="list2" style="margin-top:10px">${L.map(r => `<div class="rq"><div class="r1"><b style="font-size:15px">${esc(whatTxt(r))}</b>${stPill(r)}</div></div>`).join('')}</div>` : ''}</div>`;
}
function homeBoss() {
  if (R() === 'emp') return '';
  const p = pendingForMe(); if (!p.length) return '';
  return `<h2>داواکارییەکان چاوەڕێی ${Z.role === 'exec' ? 'بڕیارن' : 'تۆن'} <small>(${p.length})</small></h2><div class="list2">${p.slice(0, 5).map(x => reqCard(x)).join('')}</div>${p.length > 5 ? '<button class="btn" data-a="go:leave:pend" style="margin-top:8px">هەمووی</button>' : ''}`;
}
KZS.MOD.alerts.push(() => {
  if (!isBoss()) return [];
  const neg = people().map(e => ({e, b: balOf(e.id)})).filter(x => x.b && x.b.total < 0);
  return neg.length ? [{c: 'cancel', t: `${neg.length} کەس باڵانسی مۆڵەتیان سالبە (⚠ زیادەڕۆیی)`, s: neg.map(x => `${x.e.n}: ${C.durTxt(x.b.total, dhOf(x.e.id))}`).join(' · '), a: 'go:leave:bal', b: 'بینین'}] : [];
});

/* sample requests for the trial copy */
KZS.MOD.demoGen.push(async n => {
  const out = [], t = today(), ps = people().filter(e => !(C.asg(e, t) || {}).oc);
  const pick = () => ps[Math.floor(Math.random() * ps.length)];
  const mk = (e, x) => { const id = 'rdemo' + rid(6); const r = Object.assign({type: 'leave', emp: e.id, unit: 'day', why: Z.set.reasons[0], note: '', sub: '', route: (A(e.id) || {}).sup ? 'sup' : 'own', cd: C.addDays(x.f, -3), up: isoNow(), at: Date.now()}, x); if (r.unit === 'day') { r.days = C.workDays(r.f, r.t, Z.set).length; r.min = LT(r.lt).ded ? C.reqMinutes(e, Z.set, r) : 0; } r.steps = [{w: 'emp', by: Z.uid, at: isoNow(), ok: true}];
    if (r.st !== 'ok') { out.push(['req/' + id, r]); return; }
    // approved ones are saved as waiting for the owner, then approved, like the real flow (the rules allow nothing else)
    const steps = [...r.steps, ...(r.route === 'sup' ? [{w: 'sup', by: Z.uid, at: isoNow(), ok: true}] : []), {w: 'own', by: Z.uid, at: isoNow(), ok: true}];
    out.push(['req/' + id, Object.assign({}, r, {st: 'own'})]);
    out.push(['req/' + id, {st: 'ok', steps, up: isoNow()}, 1]);
    if (LT(r.lt).ded) C.useEntries(e, Z.set, r).forEach((u, k) => out.push([`ledger/${id}_${k}`, {emp: e.id, k: 'use', min: u.min, d: u.d, ref: id, lt: r.lt, by: Z.uid, at: isoNow()}, 1]));
  };
  for (let k = 0; k < 3 && ps.length; k++) { const d = C.addDays(t, -Math.floor(Math.random() * n) - 1); if (C.isRest(Z.set, d)) continue; mk(pick(), {lt: 'annual', f: d, t: d, st: 'ok'}); }
  if (ps.length) mk(pick(), {lt: 'hourly', unit: 'hour', f: C.addDays(t, -2), t: C.addDays(t, -2), min: 120, st: 'ok', why: 'کاری پێویست'});
  const led = ps.filter(e => (A(e.id) || {}).sup);
  if (led.length) mk(led[Math.floor(Math.random() * led.length)], {lt: 'annual', f: C.addDays(t, 3), t: C.addDays(t, 4), st: 'sup', cd: t});
  if (ps.length) mk(pick(), {lt: 'sick', f: C.addDays(t, 1), t: C.addDays(t, 1), st: 'own', why: 'نەخۆشی', cd: t});
  return out;
});
KZS.MOD.demoCols.push('req', 'ledger');

KZS.reg({
  views: {leave: viewLeave},
  homes: [{o: 30, f: homeEmp}, {o: 15, f: homeBoss}],
  badges: {leave: () => R() === 'emp' || Z.role === 'exec' ? 0 : pendingForMe().length},
  acts: {
    reqNew: k => openReq(typeof k === 'string' ? k : 'leave'),
    reqSend: k => sendReq(k),
    reqOk: id => decide(id, true),
    reqNo: id => decide(id, false),
    reqX: id => cancelReq(id),
    bulk: () => bulkApprove(),
    attach: id => attachFile(id),
    showFile: id => showFile(id),
    ledger: id => openLedger(id),
    adj: id => adjust(id)
  }
});
/* the request form reacts to its chips and dates */
document.addEventListener('click', e => {
  if (!$('#lType') || !e.target.closest('#drawer')) return;
  const t = e.target.closest('[data-lt]'); if (t) { Z.lf.lt = t.dataset.lt; formSync(); return; }
  const w = e.target.closest('[data-why]'); if (w) { Z.lf.why = Z.lf.why === w.dataset.why ? '' : w.dataset.why; formSync(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'rqAll') { $$('.rqChk').forEach(x => x.checked = e.target.checked); return; }
  if ($('#lType') && e.target.closest('#drawer') && /^(lF|lT|lHD|lHH|lHM|lSub)$/.test(e.target.id)) formSync();
});
document.addEventListener('input', e => { if ($('#lType') && e.target.closest('#drawer') && /^(lHH)$/.test(e.target.id)) formSync(); });
KZS.leave = {LT, whatTxt, warnings, logRows, dur, dhOf, pendingForMe};
})();
