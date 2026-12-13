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

KZS.reg({
  homes: [{o: 11, f: homeTaker}, {o: 13, f: homeReviewer}],
  acts: {
    srOpen: (id, d) => open(id, d),
    srEdit: (id, d) => { closeDr(); openFormFor(id, d); },
    srSend: (id, d) => send(id, d),
    srSeen: (id, d) => seen(id, d)
  }
});
KZS.sales = {open, listHTML, mineHTML, badge, taker};
})();
