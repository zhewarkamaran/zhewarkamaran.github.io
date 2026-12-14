/* خۆماڵی کەژ - کارگە — the salesperson's daily report «فۆرمی هەڵسەنگاندنی ڕۆژانەی فرۆشیار».
   The salesperson fills it in every working day; it goes to their supervisor (for ڕەهەند: بینەر), who reads it and marks it seen.
   From C.SREP.from it is that person's daily evaluation (see staff-core: repEval). Data: hr/{env}/srep/{emp}_{date}. */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {$, $$, esc, fmtD, today, num, norm, E, nameOf, A, people, isBoss, R, ME, rates, put, upd, TS, isoNow, srepOf, infoOf,
  needMonth, monthReady, empty, monthNav, dayNav, monOf, dayOf, openForm, openView, closeDr, toast, LTR, paint, notify} = U;
const T = C.SREP_TASKS;
const isLocked = d => KZS.ev.isLocked(d);
const taker = (id, d) => !!E(id) && C.repTaker(E(id), d);
const supAt = (id, d) => (C.asg(E(id), d) || {}).sup || '';
const reviewerN = (id, d) => { const s = supAt(id, d); return s === 'exec' ? 'بینەر' : s ? nameOf(s) : 'بەڕێوەبەری کارگە'; };
const reviewerTo = (id, d) => { const s = supAt(id, d); return s === 'exec' ? 'exec' : s ? 'sup' : 'own'; };
const canReview = (id, d) => !Z.viewAs && (rates(id) || (Z.role === 'owner' && !supAt(id, d)));
const mine = (id) => !Z.viewAs && id === ME();
const amtOf = v => { const s = String(v == null ? '' : v).replace(/[,،٬\s]/g, ''); return s === '' ? null : num(s); };
const money = n => n == null ? '–' : LTR(Math.round(+n).toLocaleString('en-US')) + ' دینار';
const pct = n => n == null ? '–' : LTR(n + '%');
const nonBuy = r => r && r.vis != null && r.buy != null ? Math.max(0, +r.vis - +r.buy) : null;
const DRAFT = (id, d) => `kezh-srep-${Z.env}-${id}_${d}`;
const lsGet = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

/* ---------- the form ---------- */
const blankP = () => ({n: '', b: ['', '', '', '', ''], w: ['', '', '', '', '']});
function formHTML(id, d, r) {
  const a = C.asg(E(id), d) || {}, sh = C.shiftOf(Z.set, a.sh);
  const t = r.t || {};
  const prod = (k, title, p) => `<div class="box srp"><h3>${title}</h3>
    <div class="fld"><label for="rP${k}n">ناوی بەرهەم</label><input id="rP${k}n" value="${esc(p.n)}" maxlength="120"></div>
    <span class="lab">پێنج سوودی بەرهەمەکە</span>${p.b.map((x, i) => `<div class="srl"><span>${i + 1}.</span><input id="rP${k}b${i}" value="${esc(x)}" maxlength="300" aria-label="سوودی ${i + 1}"></div>`).join('')}
    <span class="lab" style="margin-top:10px">پێنج خاڵ لەسەر ئەو کەسانەی نابێت بەرهەمەکە بەکاربهێنن یان پێویستە ئاگاداری تایبەتیان هەبێت</span>${p.w.map((x, i) => `<div class="srl"><span>${i + 1}.</span><input id="rP${k}w${i}" value="${esc(x)}" maxlength="300" aria-label="ئاگاداری ${i + 1}"></div>`).join('')}</div>`;
  return `<div id="srF" data-id="${esc(id)}" data-d="${d}">
    <div class="infobox"><b>کەژ | فۆرمی هەڵسەنگاندنی ڕۆژانەی فرۆشیار 🌿</b><br>١. ${esc(nameOf(id))} · ${C.DAYS[C.dow(d)]} ${fmtD(d)} · ${esc(sh.n || '')}<br><small>دوای ناردن دەچێت بۆ ${esc(reviewerN(id, d))}. تا نیوەڕۆی ڕۆژی دواتر دەتوانیت بیگۆڕیت، مەگەر پێشتر بینرابێت.</small></div>
    <div class="box srp"><h3>٢. چاڵاکییەکانی فرۆشتن</h3>
      <div class="grid2"><div class="fld"><label for="rVis">ژمارەی سەردانکەران</label><input id="rVis" inputmode="numeric" value="${r.vis ?? ''}"></div>
      <div class="fld"><label for="rBuy">ژمارەی ئەو کەسانەی کڕینیان کردووە</label><input id="rBuy" inputmode="numeric" value="${r.buy ?? ''}"></div></div>
      <p class="hint" id="rCalc" style="margin:0 0 10px"></p>
      <div class="fld"><label for="rAmt">کۆی فرۆشی ڕۆژانە (دینار)</label><input id="rAmt" inputmode="numeric" value="${r.amt != null ? Math.round(r.amt).toLocaleString('en-US') : ''}" placeholder="بۆ نموونە 350,000"></div></div>
    <div class="box srp"><h3>٣. هەڵسەنگاندنی ئەرکە ڕۆژانەکان</h3>${T.map(([k, n], i) => `<div class="sryn" data-k="${k}"><span>${i + 1}. ${esc(n)}</span><span class="chips"><button type="button" class="cf${t[k] === true ? ' on' : ''}" data-yn="${k}:1">بەڵێ</button><button type="button" class="cf${t[k] === false ? ' on' : ''}" data-yn="${k}:0">نەخێر</button></span></div>`).join('')}</div>
    ${prod(1, '٤. فێربوونی بەرهەمی یەکەم', r.p1 || blankP())}
    ${prod(2, '٥. فێربوونی بەرهەمی دووەم', r.p2 || blankP())}
    <div class="box srp"><h3>٦. تێبینی و ڕاپۆرتی کۆتایی ڕۆژ</h3>
      <div class="fld"><label for="rProb">کێشەی ڕووبەڕووبوونەوە</label><textarea id="rProb" rows="2" maxlength="1500">${esc(r.prob || '')}</textarea></div>
      <div class="fld"><label for="rSugg">پێشنیار بۆ باشترکردنی فرۆشتن</label><textarea id="rSugg" rows="2" maxlength="1500">${esc(r.sugg || '')}</textarea></div>
      <div class="fld"><label for="rAsk">داواکاری لە سەرپەرشتیار</label><textarea id="rAsk" rows="2" maxlength="1500">${esc(r.ask || '')}</textarea></div></div>
    <div class="warnbox"><b>تێبینی گرنگ:</b> زانیاریی سوود و ئاگادارییەکانی بەرهەم دەبێت لەسەر بنەمای زانیاریی دروست و پشتڕاستکراوەی هەر بەرهەمێک بن، نەک گومان یان بانگەشەی نەسەلمێنراو.</div>
  </div>`;
}
function readForm() {
  const f = $('#srF'); if (!f) return null;
  const t = {}; $$('.sryn', f).forEach(x => { const on = $('.cf.on', x); if (on) t[x.dataset.k] = on.dataset.yn.endsWith(':1'); });
  const v = s => norm($(s).value || '').slice(0, 300), tx = s => ($(s).value || '').trim().slice(0, 1500);
  const p = k => ({n: v(`#rP${k}n`), b: [0, 1, 2, 3, 4].map(i => v(`#rP${k}b${i}`)), w: [0, 1, 2, 3, 4].map(i => v(`#rP${k}w${i}`))});
  const vis = amtOf($('#rVis').value), buy = amtOf($('#rBuy').value), amt = amtOf($('#rAmt').value);
  return {vis: vis == null ? null : Math.round(vis), buy: buy == null ? null : Math.round(buy), amt, t, p1: p(1), p2: p(2), prob: tx('#rProb'), sugg: tx('#rSugg'), ask: tx('#rAsk')};
}
function calc() {
  const r = readForm(), el = $('#rCalc'); if (!r || !el) return;
  el.innerHTML = r.vis != null && r.buy != null ? `ئەوانەی کڕینیان نەکردووە: <b>${LTR(nonBuy(r))}</b> · ڕێژەی گۆڕینی سەردانکەر بۆ کڕیار: <b>${pct(C.repConv(r))}</b>` : 'ژمارەی ئەوانەی نەیانکڕیوە و ڕێژەی گۆڕین خۆکار دەژمێردرێن.';
}
function problems(r) {
  if (r.vis == null || r.vis < 0) return 'ژمارەی سەردانکەران بنووسە';
  if (r.buy == null || r.buy < 0) return 'ژمارەی ئەو کەسانەی کڕینیان کردووە بنووسە';
  if (r.buy > r.vis) return 'ژمارەی کڕیاران لە ژمارەی سەردانکەران زیاتر نابێت';
  if (r.amt == null || r.amt < 0) return 'کۆی فرۆشی ڕۆژانە بنووسە (ئەگەر هیچ نەبوو 0 بنووسە)';
  if (T.some(([k]) => typeof r.t[k] !== 'boolean')) return 'وەڵامی هەر شەش ئەرکەکە بدەرەوە: بەڵێ یان نەخێر';
  if (r.t.t5 && [r.p1, r.p2].some(p => !p.n || p.b.some(x => !x) || p.w.some(x => !x))) return 'ئەرکی 5 «بەڵێ»یە: ناوی هەردوو بەرهەم و پێنج سوود و پێنج ئاگاداریی هەر یەکەیان بنووسە';
  return '';
}
function editable(id, d) { const r = srepOf(id, d); return mine(id) && taker(id, d) && !isLocked(d) && !(r && r.rv) && d <= today(); }
function openFormFor(id, d) {
  needMonth(d.slice(0, 7));
  const r = srepOf(id, d), base = r ? Object.assign({}, r) : (lsGet(DRAFT(id, d)) || {});
  openForm('srep', 'ڕاپۆرتی ڕۆژانەی فرۆشتن', formHTML(id, d, base), `<button class="btn pri" data-a="srSend:${id}:${d}">${r ? 'پاشەکەوتکردنی گۆڕانکاری' : 'ناردن بۆ ' + esc(reviewerN(id, d))}</button><button class="btn" data-close>داخستن</button>`);
  const f = $('#srF'); if (!f) return;
  f.addEventListener('click', e => { const b = e.target.closest('[data-yn]'); if (!b) return; $$('.cf', b.parentNode).forEach(x => x.classList.toggle('on', x === b)); keep(); });
  f.addEventListener('input', () => { calc(); keep(); });
  calc();
  function keep() { if (!srepOf(id, d)) lsSet(DRAFT(id, d), readForm()); }
}
async function send(id, d) {
  if (!editable(id, d)) return toast(isLocked(d) ? 'ئەم ڕۆژە داخراوە' : 'ئەم ڕاپۆرتە ناگۆڕدرێت', true);
  const r = readForm(); if (!r) return;
  const bad = problems(r); if (bad) return toast(bad, true);
  const old = srepOf(id, d);
  const doc = Object.assign({emp: id, date: d}, r, {by: Z.uid, up: isoNow()});
  try {
    if (old) await upd(`srep/${id}_${d}`, doc);
    else { doc.at = TS(); await put(`srep/${id}_${d}`, doc); }
  } catch (e) { return; }
  lsSet(DRAFT(id, d), null);
  if (!old) notify(reviewerTo(id, d), id, `${nameOf(id)}: ڕاپۆرتی ڕۆژانەی فرۆشتن نێردرا · فرۆش ${Math.round(r.amt).toLocaleString('en-US')} دینار · ئەرک ${C.repDone(r)}/6`, {link: '#s-eval', t: 'srep'});
  toast(old ? 'گۆڕانکارییەکان پاشەکەوت کران' : `ڕاپۆرتەکە نێردرا بۆ ${reviewerN(id, d)}`);
  closeDr(); paint(true);
}

/* ---------- reading a report (the reviewer, the owner, the person) ---------- */
function viewHTML(id, d) {
  const r = srepOf(id, d), i = infoOf(id, d) || {};
  if (!r) return empty(`${esc(nameOf(id))} ڕاپۆرتی ${fmtD(d)}ی نەناردووە.${i.code && i.code !== 'P' ? ' (ئەو ڕۆژە ئامادە نەبووە)' : isLocked(d) ? ' ڕۆژەکە داخراوە؛ هەموو ئەرکەکانی بە نەکراو دەژمێردرێن.' : ''}`);
  const yn = v => v === true ? '<span class="tag g">بەڵێ</span>' : v === false ? '<span class="tag r">نەخێر</span>' : '<span class="tag">–</span>';
  const prod = (k, title, p) => !p || (!p.n && !(p.b || []).some(Boolean)) ? `<div class="box"><h3>${title}</h3><p class="hint" style="margin:0">پڕ نەکراوەتەوە.</p></div>`
    : `<div class="box"><h3>${title}: ${esc(p.n || '–')}</h3><b>پێنج سوودی بەرهەمەکە</b><ol class="srol">${(p.b || []).map(x => `<li>${esc(x || '–')}</li>`).join('')}</ol><b>ئەوانەی نابێت بەکاری بهێنن یان پێویستە ئاگاداربن</b><ol class="srol">${(p.w || []).map(x => `<li>${esc(x || '–')}</li>`).join('')}</ol></div>`;
  const txt = (l, v) => `<div class="fld"><span class="lab">${l}</span><div class="srtx">${v ? esc(v) : '<span class="hint">–</span>'}</div></div>`;
  let h = `<div class="srsum"><div><span>کۆی فرۆش</span><b>${money(r.amt)}</b></div><div><span>سەردانکەر</span><b>${LTR(r.vis)}</b></div><div><span>کڕیار</span><b>${LTR(r.buy)}</b></div><div><span>نەیانکڕی</span><b>${LTR(nonBuy(r))}</b></div><div><span>ڕێژەی گۆڕین</span><b>${pct(C.repConv(r))}</b></div><div><span>ئەرک</span><b>${LTR(C.repDone(r) + '/6')}</b></div></div>`;
  h += `<div class="box"><h3>ئەرکە ڕۆژانەکان</h3>${T.map(([k, n], j) => `<div class="sryn"><span>${j + 1}. ${esc(n)}</span>${yn((r.t || {})[k])}</div>`).join('')}</div>`;
  h += prod(1, 'بەرهەمی یەکەم', r.p1) + prod(2, 'بەرهەمی دووەم', r.p2);
  h += `<div class="box"><h3>تێبینی و ڕاپۆرتی کۆتایی ڕۆژ</h3>${txt('کێشەی ڕووبەڕووبوونەوە', r.prob)}${txt('پێشنیار بۆ باشترکردنی فرۆشتن', r.sugg)}${txt('داواکاری لە سەرپەرشتیار', r.ask)}</div>`;
  const when = r.up ? `${fmtD(r.up.slice(0, 10))} ${LTR(new Date(r.up).toLocaleTimeString('en-GB', {timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit'}))}` : '';
  h += `<p class="hint">نێردرا لەلایەن ${esc(nameOf(id))}${when ? ' · ' + when : ''}</p>`;
  if (r.rv) h += `<div class="infobox"><b>${esc(r.rv.n || reviewerN(id, d))} بینیویەتی</b> · ${fmtD((r.rv.at || '').slice(0, 10))}${r.rv.note ? `<br>${esc(r.rv.note)}` : ''}</div>`;
  else if (canReview(id, d)) h += `<div class="box"><h3>بینینی ڕاپۆرت</h3><div class="fld"><label for="srNote">تێبینیی تۆ بۆ ${esc(nameOf(id))} (ئارەزوومەندانە)</label><textarea id="srNote" rows="2" maxlength="1000"></textarea></div><p class="hint" style="margin:0">دوای «بینیم» ڕاپۆرتەکە ئیتر ناگۆڕدرێت.</p></div>`;
  return h;
}
function open(id, d) {
  needMonth(d.slice(0, 7));
  if (editable(id, d) && !srepOf(id, d)) return openFormFor(id, d);
  const r = srepOf(id, d);
  const foot = [r && !r.rv && canReview(id, d) ? `<button class="btn pri" data-a="srSeen:${id}:${d}">بینیم</button>` : '',
    editable(id, d) ? `<button class="btn" data-a="srEdit:${id}:${d}">گۆڕین</button>` : '', '<button class="btn" data-close>داخستن</button>'].join('');
  openView(`srep:${id}:${d}`, `ڕاپۆرتی فرۆشتن · ${nameOf(id)} · ${fmtD(d)}`, viewHTML(id, d), foot);
}
async function seen(id, d) {
  const r = srepOf(id, d); if (!r || r.rv || !canReview(id, d)) return;
  const note = (($('#srNote') || {}).value || '').trim().slice(0, 1000);
  const me = Z.u && Z.u.role === 'exec' ? 'بینەر' : Z.role === 'owner' ? 'بەڕێوەبەری کارگە' : nameOf(ME());
  try { await upd(`srep/${id}_${d}`, {rv: {by: Z.uid, n: me, at: isoNow(), note}}); } catch (e) { return; }
  if (note) notify('emp', id, `${me} ڕاپۆرتی ${fmtD(d)}ی بینی: ${note}`, {link: '#s-eval'});
  toast('بینرا'); closeDr(); paint(true);
}

/* ---------- lists ---------- */
const takersIn = (ids, d) => ids.filter(id => taker(id, d));
function rowOf(id, d) {
  const r = srepOf(id, d), i = infoOf(id, d) || {};
  const st = r ? (r.rv ? '<span class="tag g">بینراوە ✓</span>' : '<span class="tag w">چاوەڕێی بینین</span>') : i.code === 'P' ? (isLocked(d) ? '<span class="tag r">نەنێردرا</span>' : '<span class="tag">هێشتا نەنێردراوە</span>') : `<span class="tag">${i.code ? esc(C.CODE[i.code] || 'ئامادە نەبوو') : '–'}</span>`;
  return {r, st};
}
function dayCards(ids, d) {
  return ids.map(id => { const {r, st} = rowOf(id, d);
    return `<div class="box"><div class="row-bar"><h3 style="margin:0">${esc(nameOf(id))}</h3>${st}</div>${r ? `<div class="srsum sm"><div><span>کۆی فرۆش</span><b>${money(r.amt)}</b></div><div><span>سەردانکەر / کڕیار</span><b>${LTR(r.vis + ' / ' + r.buy)}</b></div><div><span>ڕێژەی گۆڕین</span><b>${pct(C.repConv(r))}</b></div><div><span>ئەرک</span><b>${LTR(C.repDone(r) + '/6')}</b></div></div>` : ''}<button class="btn sm" data-a="srOpen:${id}:${d}">${r ? 'بینینی ڕاپۆرت' : editable(id, d) ? 'پڕکردنەوە' : 'بینین'}</button></div>`; }).join('');
}
function monthTable(id, m) {
  const days = C.monthDays(m).filter(d => d <= today() && taker(id, d));
  if (!days.length) return '';
  const rows = days.map(d => ({d, ...rowOf(id, d)})).filter(x => x.r || (infoOf(id, x.d) || {}).code === 'P');
  const got = rows.filter(x => x.r).map(x => x.r);
  const S = k => got.reduce((t, r) => t + (+r[k] || 0), 0);
  const tot = {vis: S('vis'), buy: S('buy'), amt: S('amt')};
  return `<div class="box"><h3>${esc(nameOf(id))} · ${esc(C.monthName(m))}</h3>
    <div class="srsum sm"><div><span>کۆی فرۆشی مانگ</span><b>${money(tot.amt)}</b></div><div><span>تێکڕای ڕۆژانە</span><b>${got.length ? money(tot.amt / got.length) : '–'}</b></div><div><span>ڕێژەی گۆڕین</span><b>${pct(C.repConv(tot))}</b></div><div><span>ڕاپۆرت</span><b>${LTR(got.length + '/' + rows.length)}</b></div></div>
    ${rows.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>ڕۆژ</th><th>سەردانکەر</th><th>کڕیار</th><th>ڕێژەی گۆڕین</th><th>کۆی فرۆش</th><th>ئەرک</th><th>دۆخ</th></tr></thead><tbody>${rows.slice().reverse().map(x => `<tr><td><button class="lnk" data-a="srOpen:${id}:${x.d}">${C.DAYS[C.dow(x.d)]} ${fmtD(x.d)}</button></td><td class="n">${x.r ? LTR(x.r.vis) : '–'}</td><td class="n">${x.r ? LTR(x.r.buy) : '–'}</td><td class="n">${x.r ? pct(C.repConv(x.r)) : '–'}</td><td class="n">${x.r ? money(x.r.amt) : '–'}</td><td class="n">${x.r ? LTR(C.repDone(x.r) + '/6') : '–'}</td><td>${x.st}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
}
function listHTML(ids) {
  const d = dayOf('srd'), m = monOf('srm'); needMonth(d.slice(0, 7)); needMonth(m);
  const who = takersIn(ids, d);
  let h = `<p class="hint">ڕاپۆرتی ڕۆژانەی فرۆشیار هەڵسەنگاندنی ڕۆژانەکەیەتی: هەر ئەرکێکی «بەڵێ» = 5، «نەخێر» = 1، و پابەندی بە کات خۆکارە. ڕۆژێکی ئامادەبوون بێ ڕاپۆرت، دوای نیوەڕۆی ڕۆژی دواتر، هەموو ئەرکەکانی بە نەکراو دەژمێردرێن.</p>`;
  h += `<div class="row-bar">${dayNav('srd', d)}</div>`;
  h += !monthReady(d.slice(0, 7)) ? '<p class="hint">دەهێنرێت…</p>' : who.length ? dayCards(who, d) : empty('لەم ڕۆژەدا کەس نییە کە ڕاپۆرتی فرۆشتن پڕ بکاتەوە.');
  h += `<h2 style="margin-top:22px">کورتەی مانگ</h2><div class="row-bar">${monthNav('srm', m)}</div>`;
  if (!monthReady(m)) return h + '<p class="hint">دەهێنرێت…</p>';
  const tabs = ids.map(id => monthTable(id, m)).filter(Boolean);
  return h + (tabs.length ? tabs.join('') : empty('لەم مانگەدا هیچ ڕاپۆرتێک نییە.'));
}
function mineHTML() {
  const me = ME(); if (!me || !E(me) || !C.repTaker(E(me), today())) return '';
  const m = monOf('srm'); needMonth(m);
  return `<h2>ڕاپۆرتە ڕۆژانەکانم</h2>${homeTaker() || ''}<div class="row-bar">${monthNav('srm', m)}</div>${monthReady(m) ? monthTable(me, m) || empty('لەم مانگەدا هیچ ڕاپۆرتێک نییە.') : '<p class="hint">دەهێنرێت…</p>'}`;
}

/* ---------- home: the salesperson, and the one who reads the reports ---------- */
function homeTaker() {
  const me = ME(); if (!me || Z.viewAs && Z.viewAs.role !== 'emp') return '';
  const d = today(), y = C.addDays(d, -1);
  if (!E(me) || !(taker(me, d) || taker(me, y)) || !monthReady(d.slice(0, 7)) || !monthReady(y.slice(0, 7))) return '';
  const r = srepOf(me, d), ry = srepOf(me, y), yMiss = taker(me, y) && !ry && (infoOf(me, y) || {}).code === 'P' && !isLocked(y);
  let h = `<div class="banner"><h3>ڕاپۆرتی ڕۆژانەی فرۆشتن</h3>`;
  if (yMiss) h += `<p class="hint" style="margin:0 0 8px"><b>ڕاپۆرتی دوێنێ نەنێردراوە.</b> تا نیوەڕۆی ئەمڕۆ دەتوانیت بینێریت.</p><button class="btn pri" data-a="srOpen:${me}:${y}">پڕکردنەوەی ڕاپۆرتی دوێنێ</button> `;
  if (taker(me, d)) {
    if (r) h += `<p class="hint" style="margin:8px 0">ئەمڕۆ نێردرا ✓ · فرۆش ${money(r.amt)} · ئەرک ${LTR(C.repDone(r) + '/6')} · ${r.rv ? `${esc(r.rv.n || reviewerN(me, d))} بینیویەتی` : `هێشتا ${esc(reviewerN(me, d))} نەیبینیوە`}</p><button class="btn sm" data-a="srOpen:${me}:${d}">${editable(me, d) ? 'بینین و گۆڕین' : 'بینین'}</button>`;
    else h += `<p class="hint" style="margin:8px 0">پێش ڕۆیشتن ڕاپۆرتی ئەمڕۆ پڕ بکەرەوە؛ دەچێت بۆ ${esc(reviewerN(me, d))}.</p><button class="btn pri" data-a="srOpen:${me}:${d}">پڕکردنەوەی ڕاپۆرتی ئەمڕۆ</button>`;
  }
  return h + '</div>';
}
const waiting = () => {
  const out = [];
  for (const d of [today(), C.addDays(today(), -1)]) {
    if (!monthReady(d.slice(0, 7))) continue;
    for (const e of people(d)) { const r = srepOf(e.id, d); if (r && !r.rv && taker(e.id, d) && rates(e.id) && !(Z.role === 'owner' && supAt(e.id, d))) out.push([e.id, d]); }
  }
  return out;
};
function badge() { return Z.viewAs ? 0 : waiting().length; }
function homeReviewer() {
  if (R() === 'emp' || Z.viewAs) return '';
  const w = waiting(); if (!w.length) return '';
  return `<div class="banner"><h3>ڕاپۆرتی فرۆشتن بۆ بینین</h3><p class="hint" style="margin:0 0 8px">${w.map(([id, d]) => `${esc(nameOf(id))} · ${d === today() ? 'ئەمڕۆ' : 'دوێنێ'}`).join('، ')}</p>${w.map(([id, d]) => `<button class="btn sm pri" data-a="srOpen:${id}:${d}">${esc(nameOf(id))} · ${d === today() ? 'ئەمڕۆ' : 'دوێنێ'}</button>`).join(' ')}</div>`;
}
KZS.MOD.alerts.push(() => {
  if (Z.role !== 'owner' || Z.viewAs) return [];
  const y = C.addDays(today(), -1); if (!monthReady(y.slice(0, 7))) return [];
  const miss = people(y).filter(e => taker(e.id, y) && (infoOf(e.id, y) || {}).code === 'P' && !srepOf(e.id, y));
  return miss.length ? [{c: 'partial', t: `ڕاپۆرتی فرۆشتنی دوێنێ نەنێردراوە: ${miss.map(e => e.n).join('، ')}`, s: isLocked(y) ? 'ڕۆژەکە داخرا؛ ئەرکەکانی بە نەکراو دەژمێردرێن' : 'تا نیوەڕۆی ئەمڕۆ دەتوانێت بینێرێت', a: `srOpen:${miss[0].id}:${y}`, b: 'بینین'}] : [];
});

/* ---------- the branch salesperson's monthly form «فۆرمی هەڵسەنگاندنی مانگانەی فرۆشیار» ---------- */
const K = C.MKPI_ROWS;
const kpiOf = (id, m) => Z.mkpi.get(`${id}_${m}`) || null;
const mName = m => C.monthName(m);
const kOpen = m => today() >= m + '-01' && today() <= C.nextMonth(m) + '-10';   // the supervisor fills it in until the 10th of the next month
const canKpi = (id, m) => !Z.viewAs && (Z.role === 'owner' || (rates(id) && kOpen(m)));
const dueMonth = () => { const d = today(), m = d.slice(0, 7), left = C.monthDays(m).length - +d.slice(8); return +d.slice(8) <= 10 ? C.addMonths(m + '-01', -1).slice(0, 7) : left < 3 ? m : null; };
const bandsHTML = total => `<div class="kband">${C.MKPI_BANDS.map((b, i) => { const lo = b[0], hi = i ? C.MKPI_BANDS[i - 1][0] - 1 : 100, on = total != null && C.kpiBand(total) === b;
  return `<div class="${on ? 'on' : ''}"><span class="kbx">${on ? '✓' : ''}</span><span><b>${lo === -Infinity ? `کەمتر لە ${LTR(C.MKPI_BANDS[i - 1][0] + '%')}` : LTR(lo + '% – ' + hi + '%')}</b> · ${esc(b[1])}: ${esc(b[2])}</span></div>`; }).join('')}</div>`;
const tgText = (r, tg) => r.id === 'k1' ? `گەیشتن بە ${money(tg.sales)} فرۆشی ڕاستەقینە` : r.id === 'k2' ? `فرۆشتنی ${LTR(tg.honey)} کیلۆ هەنگوین + فرۆشتنی هەمەچەشنی بەرهەمەکانی کەژ` : r.id === 'k3' ? 'نەبوون/کەمترین گەڕاندنەوەی بەرهەم + ڕازیبوون و گەڕانەوەی کڕیار' : 'تۆمارکردنی ڕۆژانەی فرۆش و پارە + پاک و ڕێکڕاگرتنی دوکان';
const resText = (r, k) => { const x = (k && k.r) || {}; return r.id === 'k1' ? (x.sales != null ? money(x.sales) : '–') : r.id === 'k2' ? (x.honey != null ? LTR(x.honey) + ' کیلۆ هەنگوین' : '–') : esc(x[r.id] || '–'); };
const lastTargets = (id, m) => { for (let i = 1; i <= 12; i++) { const k = kpiOf(id, C.addMonths(m + '-01', -i).slice(0, 7)); if (k && k.tg) return k.tg; } return C.MKPI.tg; };
function kpiViewHTML(id, m, k) {
  if (!k) return empty('فۆرمی ئەم مانگە هێشتا پڕ نەکراوەتەوە.');
  const total = C.kpiTotal(k), tg = k.tg || C.MKPI.tg;
  return `<div class="box"><h3>١. زانیارییە گشتییەکان</h3>${U.kv([['ناوی فرۆشیار', esc(nameOf(id))], ['ماوەی هەڵسەنگاندن', esc(mName(m))], ['ناوی سەرپەرشتیار', esc(k.supN || '–')], ['بەرواری پڕکردنەوەی فۆرم', k.fd ? fmtD(k.fd) : '–']])}</div>
  <div class="box"><h3>٢. ئەنجام و نمرەکان</h3><div class="scroll"><table class="tbl stack"><thead><tr><th>#</th><th>پێوەر</th><th>تارگێت</th><th>کێش</th><th>ئەنجام</th><th>نمرە</th><th>تێبینی</th></tr></thead><tbody>${K.map((r, i) => `<tr><td class="n">${i + 1}</td><td>${esc(r.n)}</td><td>${tgText(r, tg)}</td><td class="n">${r.w}%</td><td>${resText(r, k)}</td><td class="n"><b>${(k.s || {})[r.id] ?? '–'}</b> / ${r.w}</td><td>${esc((k.nt || {})[r.id] || '')}</td></tr>`).join('')}<tr><td></td><td><b>کۆی گشتی</b></td><td></td><td class="n">100%</td><td></td><td class="n"><b class="score">${total ?? '–'}</b> / 100</td><td></td></tr></tbody></table></div></div>
  <div class="box"><h3>٣. دەرەنجام و پۆلێنکردنی ئاستی کارکردن</h3>${bandsHTML(total)}</div>
  <div class="box"><h3>٤. ڕاسپاردە و پلانی مانگی داهاتوو</h3><div class="fld"><span class="lab">خاڵە بەهێزەکانی فرۆشیار لەم مانگەدا</span><div class="srtx">${esc(k.strong || '–')}</div></div><div class="fld"><span class="lab">خاڵەکانی چاکسازی و گرنگیپێدان بۆ مانگی داهاتوو</span><div class="srtx">${esc(k.improve || '–')}</div></div></div>`;
}
function kpiFormHTML(id, m, k) {
  const tg = (k && k.tg) || lastTargets(id, m), r = (k && k.r) || {}, sc = (k && k.s) || {}, nt = (k && k.nt) || {};
  const sup = (k && k.supN) || (Z.u && Z.u.role === 'exec' ? 'بینەر' : Z.role === 'owner' ? (reviewerN(id, m + '-01')) : nameOf(ME()));
  const row = (x, i, tgt, res) => `<div class="box kr" data-k="${x.id}"><h3>${i + 1}. ${esc(x.n)} <small class="hint">· کێش ${x.w}%</small></h3>
    <div class="fld"><span class="lab">تارگێتی دیاریکراو</span>${tgt}</div><div class="fld"><span class="lab">ئەنجامی تۆمارکراو</span>${res}</div>
    <div class="grid2"><div class="fld"><label for="kS_${x.id}">نمرەی بەدەستهاتوو (لە ${x.w})</label><input id="kS_${x.id}" class="kS" data-w="${x.w}" inputmode="decimal" value="${sc[x.id] ?? ''}"></div>
    <div class="fld"><label for="kN_${x.id}">تێبینی</label><input id="kN_${x.id}" value="${esc(nt[x.id] || '')}" maxlength="300"></div></div><p class="hint kH" style="margin:0"></p></div>`;
  return `<div id="kpF" data-id="${esc(id)}" data-m="${m}">
    <div class="infobox"><b>فۆرمی هەڵسەنگاندنی مانگانەی فرۆشیار</b><br>${esc(nameOf(id))} · ${esc(mName(m))}<br><small>تا 10ی ${esc(mName(C.nextMonth(m)))} دەتوانیت پڕی بکەیتەوە و بیگۆڕیت. نمرەی هەر پێوەرێک لە کێشەکەی زیاتر نابێت.</small></div>
    <div class="box"><h3>١. زانیارییە گشتییەکان</h3><div class="grid2"><div class="fld"><span class="lab">ناوی فرۆشیار</span><b>${esc(nameOf(id))}</b></div><div class="fld"><span class="lab">ماوەی هەڵسەنگاندن</span><b>${esc(mName(m))}</b></div>
      <div class="fld"><label for="kSup">ناوی سەرپەرشتیار</label><input id="kSup" value="${esc(sup)}" maxlength="80"></div><div class="fld"><span class="lab">بەرواری پڕکردنەوەی فۆرم</span><b>${fmtD(today())}</b></div></div></div>
    <h3 style="margin:14px 0 8px">٢. خشتەی تۆمارکردنی ئەنجام و نمرەکان (کۆی گشتی: 100%)</h3>
    ${row(K[0], 0, `<div class="srl"><input id="kTs" inputmode="numeric" value="${Math.round(tg.sales).toLocaleString('en-US')}"><span>دینار فرۆشی ڕاستەقینە</span></div>`, `<div class="srl"><input id="kRs" inputmode="numeric" value="${r.sales != null ? Math.round(r.sales).toLocaleString('en-US') : ''}" placeholder="کۆی فرۆشی مانگ"><span>دینار</span></div>`)}
    ${row(K[1], 1, `<div class="srl"><input id="kTh" inputmode="decimal" value="${tg.honey}"><span>کیلۆ هەنگوین + فرۆشتنی هەمەچەشنی بەرهەمەکانی کەژ</span></div>`, `<div class="srl"><input id="kRh" inputmode="decimal" value="${r.honey ?? ''}"><span>کیلۆ هەنگوین</span></div>`)}
    ${row(K[2], 2, `<div>${tgText(K[2])}</div>`, `<input id="kR3" value="${esc(r.k3 || '')}" maxlength="300" placeholder="بۆ نموونە: 2 گەڕانەوە، کڕیاری ڕازی">`)}
    ${row(K[3], 3, `<div>${tgText(K[3])}</div>`, `<input id="kR4" value="${esc(r.k4 || '')}" maxlength="300">`)}
    <div class="box"><h3>کۆی گشتیی نمرەی مانگ: <b class="score" id="kTot">–</b> / 100</h3><h3 style="margin-top:12px">٣. دەرەنجام و پۆلێنکردنی ئاستی کارکردن</h3><div id="kBands"></div></div>
    <div class="box"><h3>٤. ڕاسپاردە و پلانی مانگی داهاتوو</h3><div class="fld"><label for="kStr">خاڵە بەهێزەکانی فرۆشیار لەم مانگەدا</label><textarea id="kStr" rows="2" maxlength="1500">${esc((k && k.strong) || '')}</textarea></div>
      <div class="fld"><label for="kImp">خاڵەکانی چاکسازی و گرنگیپێدان بۆ مانگی داهاتوو</label><textarea id="kImp" rows="2" maxlength="1500">${esc((k && k.improve) || '')}</textarea></div></div></div>`;
}
function kpiRead() {
  const v = s2 => ($(s2) || {}).value || '', n = s2 => amtOf(v(s2));
  const s2 = {}, nt = {};
  for (const x of K) { const t = v('#kS_' + x.id).trim(); s2[x.id] = t === '' ? null : Math.min(x.w, Math.max(0, Math.round(num(t) * 10) / 10)); nt[x.id] = norm(v('#kN_' + x.id)).slice(0, 300); }
  return {tg: {sales: n('#kTs') || 0, honey: n('#kTh') || 0}, r: {sales: n('#kRs'), honey: n('#kRh'), k3: norm(v('#kR3')).slice(0, 300), k4: norm(v('#kR4')).slice(0, 300)},
    s: s2, nt, strong: v('#kStr').trim().slice(0, 1500), improve: v('#kImp').trim().slice(0, 1500), supN: norm(v('#kSup')).slice(0, 80)};
}
function kpiCalc(auto) {
  const f = $('#kpF'); if (!f) return;
  const k = kpiRead();
  if (auto && k.r.sales != null && k.tg.sales > 0) {   // a suggestion for the sales score, until the supervisor types his own
    const sug = Math.round(Math.min(1, k.r.sales / k.tg.sales) * 40 * 2) / 2, el = $('#kS_k1');
    if (el.value === '' || el.dataset.auto === '1') { el.value = sug; el.dataset.auto = '1'; k.s.k1 = sug; }
  }
  const h1 = $('[data-k="k1"] .kH', f), h2 = $('[data-k="k2"] .kH', f);
  h1.textContent = k.r.sales != null && k.tg.sales > 0 ? `${Math.round(k.r.sales / k.tg.sales * 100)}%ی تارگێتی فرۆش · پێشنیار: ${Math.round(Math.min(1, k.r.sales / k.tg.sales) * 80) / 2} لە 40` : '';
  h2.textContent = k.r.honey != null && k.tg.honey > 0 ? `${Math.round(k.r.honey / k.tg.honey * 100)}%ی تارگێتی هەنگوین؛ هەمەچەشنی فرۆشیش لەبەرچاو بگرە` : '';
  const total = C.kpiTotal(k);
  $('#kTot').textContent = total == null ? '–' : total;
  $('#kBands').innerHTML = bandsHTML(total);
}
function openKpi(id, m) {
  needMonth(m);
  const k = kpiOf(id, m);
  if (!canKpi(id, m)) {
    if (!isBoss() && !rates(id)) return;
    return openView(`kpi:${id}:${m}`, `فۆرمی مانگانە · ${nameOf(id)} · ${mName(m)}`, kpiViewHTML(id, m, k), '<button class="btn" data-close>داخستن</button>');
  }
  openForm('kpi', `فۆرمی مانگانە · ${nameOf(id)}`, kpiFormHTML(id, m, k), `<button class="btn pri" data-a="kpiSave:${id}:${m}:done">تەواوکردن و ناردن بۆ بەڕێوەبەری کارگە</button><button class="btn" data-a="kpiSave:${id}:${m}:draft">پاشەکەوتکردن (ڕەشنووس)</button><button class="btn" data-close>داخستن</button>`);
  const f = $('#kpF'); if (!f) return;
  f.addEventListener('input', e => { if (e.target.id === 'kS_k1') e.target.dataset.auto = ''; kpiCalc(['kRs', 'kTs'].includes(e.target.id)); });
  kpiCalc(false);
}
async function kpiSave(id, m, st) {
  if (!canKpi(id, m)) return toast('ئەم مانگە داخراوە', true);
  const k = kpiRead();
  if (st === 'done') {
    const miss = K.filter(x => k.s[x.id] == null);
    if (miss.length) return toast(`نمرەی «${miss[0].n}» بنووسە`, true);
    if (k.r.sales == null) return toast('کۆی فرۆشی مانگ بنووسە', true);
    if (!k.supN) return toast('ناوی سەرپەرشتیار بنووسە', true);
  }
  const old = kpiOf(id, m);
  try { await put(`mkpi/${id}_${m}`, Object.assign({emp: id, m}, k, {fd: today(), st, by: Z.uid, up: isoNow()})); } catch (e) { return; }
  const total = C.kpiTotal(k);
  if (st === 'done' && !(old && old.st === 'done') && Z.role !== 'owner') notify('own', id, `فۆرمی هەڵسەنگاندنی مانگانەی ${nameOf(id)} بۆ ${mName(m)} تەواو کرا: ${total} / 100 · ${C.kpiBand(total)[1]}`, {t: 'فۆرمی مانگانە', link: '#s-eval/res'});
  toast(st === 'done' ? `تەواو کرا: ${total} / 100` : 'پاشەکەوت کرا'); closeDr(); paint(true);
}
function kpiListHTML(ids) {
  const m = Z.mon.kfm || dueMonth() || today().slice(0, 7); needMonth(m);
  let h = `<p class="hint">فرۆشیاری لق ڕۆژانە هەڵناسەنگێندرێت: سەرپەرشتیارەکەی مانگانە ئەم فۆرمە پڕ دەکاتەوە (تا 10ی مانگی دواتر) و کۆی نمرەکەی (لە 100) ئەنجامی مانگەکەیەتی.</p><div class="row-bar">${monthNav('kfm', m)}</div>`;
  const who = ids.filter(id => C.kpiTaker(E(id), m));
  if (!who.length) return h + empty('لەم مانگەدا کەس نییە بەم فۆرمە هەڵبسەنگێندرێت.');
  return h + who.map(id => { const k = kpiOf(id, m), t = C.kpiTotal(k), b = C.kpiBand(t);
    const st = !k ? '<span class="tag">پڕ نەکراوەتەوە</span>' : k.st === 'done' ? '<span class="tag g">تەواو کراوە</span>' : '<span class="tag w">ڕەشنووس</span>';
    return `<div class="box"><div class="row-bar"><h3 style="margin:0">${esc(nameOf(id))} · ${esc(mName(m))}</h3>${st}</div>${k ? `<p style="margin:8px 0"><b class="score">${t ?? '–'}</b> / 100${b ? ` · ${esc(b[1])}` : ''}${k.r && k.r.sales != null ? ` · فرۆش ${money(k.r.sales)}` : ''}</p>` : ''}<button class="btn sm${!k || k.st !== 'done' ? ' pri' : ''}" data-a="kpiOpen:${id}:${m}">${canKpi(id, m) ? (k ? 'کردنەوە و گۆڕین' : 'پڕکردنەوەی فۆرم') : 'بینین'}</button></div>`; }).join('');
}
const kpiDue = () => { const m = dueMonth(); if (!m || Z.viewAs || R() === 'emp') return []; return people().filter(e => C.kpiTaker(e, m) && rates(e.id) && !(Z.role === 'owner' && supAt(e.id, m + '-01')) && !((kpiOf(e.id, m) || {}).st === 'done')).map(e => [e.id, m]); };
const kpiBadge = () => kpiDue().length;
function homeKpi() {
  const w = kpiDue(); if (!w.length) return '';
  return `<div class="banner"><h3>فۆرمی هەڵسەنگاندنی مانگانە</h3><p class="hint" style="margin:0 0 8px">${w.map(([id, m]) => `${esc(nameOf(id))} · ${esc(mName(m))}`).join('، ')} — تا 10ی ${esc(mName(C.nextMonth(w[0][1])))}.</p>${w.map(([id, m]) => `<button class="btn sm pri" data-a="kpiOpen:${id}:${m}">${esc(nameOf(id))}</button>`).join(' ')}</div>`;
}

/* sample reports for the trial copy and the demo: the past days of each salesperson, the older ones already seen */
KZS.MOD.demoGen.push(async n => {
  const out = [], t = today(), R2 = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const PR = ['هەنگوینی سروشتی', 'بنێشتی کەژ', 'زەیتی کونجی', 'سابوونی زەیتی زەیتوون', 'چای گیایی', 'دۆشاوی هەنار'];
  const prod = x => ({n: x, b: [1, 2, 3, 4, 5].map(j => `نموونە: سوودی ${j}`), w: [1, 2, 3, 4, 5].map(j => `نموونە: ئاگاداری ${j}`)});
  for (let k = n; k >= 1; k--) {
    const d = C.addDays(t, -k);
    for (const e of people(d)) {
      if (!taker(e.id, d) || (infoOf(e.id, d) || {}).code !== 'P' || Math.random() < 0.1) continue;
      const vis = R2(20, 60), buy = Math.round(vis * (0.18 + Math.random() * 0.25)), tt = {};
      T.forEach(([id], j) => { tt[id] = Math.random() > (j >= 4 ? 0.35 : 0.12); });
      const doc = {emp: e.id, date: d, vis, buy, amt: R2(120, 650) * 1000, t: tt, p1: tt.t5 ? prod(PR[(2 * k) % PR.length]) : blankP(), p2: tt.t5 ? prod(PR[(2 * k + 1) % PR.length]) : blankP(),
        prob: k % 3 ? '' : 'کڕیارێک پرسیاری داشکاندنی کرد', sugg: k % 4 ? '' : 'نموونەی بچووک بۆ تامکردن دابنرێت', ask: '', by: E(e.id).uid || Z.uid,
        at: U.TSAT(C.dayStart(d) + (22 * 60 + R2(20, 50)) * 6e4), up: new Date(C.dayStart(d) + (22 * 60 + 40) * 6e4).toISOString()};
      if (k > 2) doc.rv = {by: 'demo', n: reviewerN(e.id, d), at: new Date(C.dayStart(C.addDays(d, 1)) + 10 * 3600e3).toISOString(), note: k % 3 === 0 ? 'باشە، بەردەوام بە' : ''};
      out.push([`srep/${e.id}_${d}`, doc]);
    }
  }
  return out;
});
KZS.MOD.demoCols.push('srep', 'mkpi');

KZS.reg({
  homes: [{o: 11, f: homeTaker}, {o: 13, f: homeReviewer}, {o: 14, f: homeKpi}],
  acts: {
    srOpen: (id, d) => open(id, d),
    srEdit: (id, d) => { closeDr(); openFormFor(id, d); },
    srSend: (id, d) => send(id, d),
    srSeen: (id, d) => seen(id, d),
    kpiOpen: (id, m) => openKpi(id, m),
    kpiSave: (id, m, st) => kpiSave(id, m, st)
  }
});
KZS.sales = {open, listHTML, mineHTML, badge, taker, openKpi, kpiListHTML, kpiViewHTML, kpiBadge};
})();
