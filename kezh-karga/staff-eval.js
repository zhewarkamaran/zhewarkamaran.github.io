/* Kezh staff — daily evaluation (هەڵسەنگاندنی ڕۆژانە) and the monthly result.
   Every day = 40% shared criteria + 60% criteria of the position; «پابەندی بە کات» comes from attendance.
   A day stays editable until 12:00 of the next day, then only the factory manager can change it, with a reason.
   Criteria live in versioned templates: a change starts the next day and the past keeps its own criteria. */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {$, $$, esc, rid, clone, fmtD, today, num, norm, E, nameOf, A, deptN, posN, people, isOwn, isBoss, isSup, R, ME, team, leads, rates,
  put, upd, batch, TS, TSAT, isoNow, attOf, evalOf, srepOf, infoOf, needMonth, monthReady, pill, kv, empty, tabs, curTab, opt, monthNav, dayNav, monOf, dayOf,
  openForm, openView, closeDr, toast, ask, LTR, cref, dref, paint, logLine, supervisors} = U;

const SCALE = C.SCALE;
const fmt1 = v => v == null ? '–' : (Math.round(v * 100) / 100).toFixed(2);
const pct0 = v => v == null ? '–' : Math.round(v) + '%';
const grCls = g => g ? (g.g === 'A+' ? 'Ap' : g.g) : '';
const grTag = s => { const g = C.grade(s); return g ? `<span class="gr ${grCls(g)}" title="${esc(g.n)}">${g.g}</span>` : ''; };
const lockAt = d => C.dayStart(C.addDays(d, 1)) + (+Z.set.evalLockH || 12) * 36e5;
const isLocked = d => Date.now() >= lockAt(d);
const evaluees = () => {
  if (isOwn() && !Z.viewAs) return people().filter(e => !(A(e.id) || {}).sup).map(e => e.id);
  if (Z.viewAs && Z.viewAs.role === 'sup') return team();
  if (isSup() || R() === 'exec') return team();
  return [];
};
const critsFor = (id, d) => { const a = A(id, d) || {}; return Object.assign(C.critsAt(Z.tpls, a.p, d), {p: a.p}); };
/* a salesperson (from C.SREP.from) is judged by the daily report he fills in, not by scores */
const isRep = (id, d) => critsFor(id, d).rep === 'sales';
const isKpi = (id, d) => critsFor(id, d).rep === 'kpi';   // the branch salesperson: one form a month, no daily evaluation
const noDaily = (id, d) => !!critsFor(id, d).rep;      // not among the daily evaluation cards
const evalFor = (id, d) => isRep(id, d) ? C.repEval(srepOf(id, d), isLocked(d)) : evalOf(id, d);
const doneFor = (id, d) => isRep(id, d) ? !!srepOf(id, d) : !!evalOf(id, d);
const evalScore = (id, d) => { const ev = evalFor(id, d), i = infoOf(id, d); if (!i || i.code !== 'P') return null; const cr = critsFor(id, d); return C.dayScore(cr.list, ev && ev.s, C.punct(i, Z.set)); };

/* ---------- drafts: what the evaluator is choosing, kept while the screen redraws ---------- */
Z.ev = Z.ev || {};
function draft(id, d) {
  const k = id + '_' + d;
  if (!Z.ev[k]) { const ev = evalOf(id, d); Z.ev[k] = {s: Object.assign({}, ev && ev.s), r: Object.assign({}, ev && ev.r), note: (ev && ev.note) || '', dirty: false}; }
  return Z.ev[k];
}
function prevEval(id, d) {
  for (let k = 1; k <= 20; k++) { const x = C.addDays(d, -k); needMonth(x.slice(0, 7)); const ev = evalOf(id, x); if (ev && ev.s && Object.keys(ev.s).length) return ev; }
  return null;
}
function likeYesterday(id, d) {
  const p = prevEval(id, d); if (!p) return false;
  const cr = critsFor(id, d), dr = draft(id, d);
  for (const c of cr.list) if (!c.auto && p.s[c.id] != null) { dr.s[c.id] = p.s[c.id]; if (p.r && p.r[c.id]) dr.r[c.id] = p.r[c.id]; }
  dr.dirty = true; return true;
}
const needWhy = v => v === 1 || v === 2 || v === 5;
function missing(id, d) {
  const cr = critsFor(id, d), dr = draft(id, d), out = [];
  for (const c of cr.list) { if (c.auto) continue; const v = dr.s[c.id]; if (v == null) out.push(`«${c.n}» نمرەی نییە`); else if (needWhy(+v) && !(dr.r[c.id] || '').trim()) out.push(`«${c.n}»: نمرەی ${v} هۆکاری دەوێت`); }
  return out;
}

/* ---------- one person's card ---------- */
function teamHint(supId, d) {
  const ids = people(d).filter(x => (C.asg(x, d) || {}).sup === supId).map(x => x.id);
  const pres = ids.filter(id => (infoOf(id, d) || {}).code === 'P');
  const done = pres.filter(id => evalOf(id, d));
  return pres.length ? `تیمەکەی: ${done.length} لە ${pres.length} هەڵسەنگێندران` : 'کەس لە تیمەکەی ئامادە نەبوو';
}
function cardHTML(id, d, ro) {
  const i = infoOf(id, d), cr = critsFor(id, d), dr = draft(id, d), ev = evalOf(id, d);
  const ps = C.punct(i, Z.set);
  const sc = C.dayScore(cr.list, dr.s, ps);
  const rows = cr.list.map(c => {
    if (c.auto === 'time') return `<div class="crit"><div class="cn">${esc(c.n)} <small>${c.w}% · خۆکار لە ئامادەبوون${i && i.lateU > 0 ? ` (${i.lateU} خولەک دواکەوتن)` : i && i.earlyU > 0 ? ' (ڕۆیشتنی زوو)' : ''}</small></div><div class="auto"><b class="score" style="font-size:20px">${ps == null ? '–' : ps}</b> / 5</div></div>`;
    const v = dr.s[c.id] == null ? null : +dr.s[c.id];
    const hint = c.hint === 'team' ? `<small>${esc(teamHint(id, d))}</small>` : '';
    return `<div class="crit"><div class="cn">${esc(c.n)} <small>${c.w}% · ${esc(c.d || '')}</small>${hint}</div>
      <div class="sps">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="sp s${n}${v === n ? ' on' : ''}" ${ro ? 'disabled' : `data-a="sc:${id}:${d}:${c.id}:${n}"`} title="${esc(SCALE[n])}">${n}</button>`).join('')}</div>
      ${v != null && (needWhy(v) || dr.r[c.id]) ? `<div class="why"><input class="evWhy" data-k="${id}_${d}" data-c="${esc(c.id)}" value="${esc(dr.r[c.id] || '')}" placeholder="${needWhy(v) ? 'هۆکار (پێویستە بۆ نمرەی ' + v + ')' : 'هۆکار'}" ${ro ? 'disabled' : ''}></div>` : ''}</div>`;
  }).join('');
  const a = (i && i.a) || A(id, d) || {};
  const done = !!ev && !dr.dirty;
  return `<div class="ecard${done ? ' done' : ''}" id="ec_${id}"><div class="eh"><b>${esc(nameOf(id))}</b><span class="tag">${esc(posN(a.p))}</span>${sc != null ? `<span class="score">${fmt1(sc)}</span>${grTag(sc)}` : ''}${done ? '<span class="tag g">✓ پاشەکەوت کراوە</span>' : dr.dirty ? '<span class="tag w">پاشەکەوت نەکراوە</span>' : ''}</div>
    ${rows}
    <div class="fld" style="margin:8px 0 0"><input class="evNote" data-k="${id}_${d}" value="${esc(dr.note || '')}" placeholder="تێبینیی ئەمڕۆ (ئارەزوومەندانە)${a.p === 'deputy' ? ' — ئەگەر لە جێگەی سەرپەرشتیار بوو، لێرە بینووسە' : ''}" ${ro ? 'disabled' : ''}></div>
    ${ro ? '' : `<div class="acts" style="margin-top:8px"><button class="btn sm pri" data-a="evSave:${id}:${d}">پاشەکەوتکردن</button><button class="btn sm" data-a="evLike:${id}:${d}">وەک دوێنێ</button></div>`}</div>`;
}
async function saveOne(id, d, opts = {}) {
  const miss = missing(id, d);
  if (miss.length) { if (!opts.quiet) toast(`${nameOf(id)}: ${miss[0]}`, true); return false; }
  const dr = draft(id, d), cr = critsFor(id, d), ev = evalOf(id, d);
  const locked = isLocked(d);
  if (locked && Z.role !== 'owner') { toast('ئەم ڕۆژە داخراوە؛ تەنها بەڕێوەبەری کارگە دەتوانێت بیگۆڕێت', true); return false; }
  let why = '';
  if (locked && ev && !opts.why) {
    why = await ask('گۆڕینی هەڵسەنگاندنی داخراو', `<p class="hint">${nameOf(id)} · ${fmtD(d)}. ئەم ڕۆژە داخراوە؛ هۆکاری گۆڕانکارییەکە بنووسە.</p><div class="fld"><input id="mW"></div>`, 'پاشەکەوتکردن', {collect: m => { const w = $('#mW', m).value.trim(); if (!w) { toast('هۆکارەکە بنووسە', true); return false; } return w; }});
    if (!why) return false;
  }
  const s = {}, r = {};
  for (const c of cr.list) { if (c.auto) continue; if (dr.s[c.id] != null) s[c.id] = +dr.s[c.id]; if ((dr.r[c.id] || '').trim()) r[c.id] = dr.r[c.id].trim(); }
  const ed = [...((ev && ev.ed) || [])];
  if (ev) { const ch = Object.keys(Object.assign({}, ev.s, s)).filter(k => ev.s[k] !== s[k]); if (ch.length || why) ed.push({by: Z.uid, at: isoNow(), c: ch.join(','), o: ch.map(k => ev.s[k] ?? '').join(','), v: ch.map(k => s[k] ?? '').join(','), why: why || opts.why || ''}); }
  const doc = {emp: id, date: d, p: cr.p, pv: cr.pv, cv: cr.cv, s, r, note: (dr.note || '').trim(), by: Z.uid, up: isoNow(), ed: ed.slice(-30)};
  if (!ev) doc.at = TS();
  try { await (ev ? upd(`eval/${id}_${d}`, doc) : put(`eval/${id}_${d}`, doc)); } catch (e) { return false; }
  dr.dirty = false;
  if (!opts.quiet) toast(`${nameOf(id)}: پاشەکەوت کرا`);
  paint(true); return true;
}

/* ---------- views ---------- */
function todayHTML() {
  let d = dayOf('ev'); needMonth(d.slice(0, 7));
  const owner = Z.role === 'owner' && !Z.viewAs;
  const ids = evaluees().filter(id => (infoOf(id, d) || {}).code === 'P' && !noDaily(id, d));
  const locked = isLocked(d), ro = locked && !owner;
  let h = `<div class="row-bar">${dayNav('ev', d)}<div class="tools">${ids.length && !ro ? '<button class="btn" data-a="evLikeAll">وەک دوێنێ بۆ هەموو</button><button class="btn pri" data-a="evSaveAll">پاشەکەوتکردنی هەموو</button>' : ''}</div></div>`;
  if (d > today()) return h + empty('ناتوانرێت ڕۆژێکی داهاتوو هەڵبسەنگێندرێت.');
  if (!monthReady(d.slice(0, 7))) return h + '<p class="hint">دەهێنرێت…</p>';
  const done = ids.filter(id => evalOf(id, d)).length;
  h += `<p class="hint">تەنها ئەوانەی ئەمڕۆ ئامادە بوون دەردەکەون؛ کەسی مۆڵەتدار یان نەهاتوو هەڵناسەنگێندرێت و مۆڵەت نمرەی کەس دانابەزێنێت. نمرەی 1، 2 یان 5 هۆکاری دەوێت. ${locked ? (owner ? '<b>ئەم ڕۆژە داخراوە</b>؛ گۆڕانکاری هۆکاری دەوێت.' : '<b>ئەم ڕۆژە داخراوە.</b>') : `تا ${LTR(C.minHM(Z.set.evalLockH * 60 || 720))}ی ڕۆژی دواتر دەستکاری دەکرێت.`} · <b>${done} لە ${ids.length}</b> هەڵسەنگێندران.</p>`;
  if (!ids.length) return h + empty(evaluees().length ? 'ئەمڕۆ کەس لەوانەی هەڵیان دەسەنگێنیت ئامادە نەبووە.' : 'هیچ کەسێک نییە کە تۆ هەڵی بسەنگێنیت.');
  h += ids.sort((a, b) => (!!evalOf(a, d) - !!evalOf(b, d)) || nameOf(a).localeCompare(nameOf(b), 'ckb')).map(id => cardHTML(id, d, ro)).join('');
  return h;
}
function statusHTML() {
  const d = dayOf('evs'); needMonth(d.slice(0, 7));
  let h = `<div class="row-bar">${dayNav('evs', d)}</div><p class="hint">کێ هەڵسەنگاندنی ڕۆژانەی تیمەکەی تەواو کردووە. هەر کارتێک بکەرەوە بۆ بینین یان گۆڕینی نمرەکان.</p>`;
  const groups = [...supervisors().map(s => ({who: s.id, n: s.n, ids: people(d).filter(x => (C.asg(x, d) || {}).sup === s.id).map(x => x.id)})), {who: 'exec', n: 'بینەر (بەڕێوەبەری جێبەجێکار)', ids: people(d).filter(x => (C.asg(x, d) || {}).sup === 'exec').map(x => x.id)}, {who: '', n: 'بەڕێوەبەری کارگە (خۆت)', ids: people(d).filter(x => !(C.asg(x, d) || {}).sup).map(x => x.id)}];
  for (const g of groups.filter(g => g.who !== 'exec' || g.ids.length)) {
    const pres = g.ids.filter(id => (infoOf(id, d) || {}).code === 'P' && !isKpi(id, d)), done = pres.filter(id => doneFor(id, d)), miss = pres.filter(id => !doneFor(id, d));
    h += `<div class="box"><div class="row-bar"><h3 style="margin:0">${esc(g.n)}</h3>${pres.length ? (miss.length ? `<span class="tag w">${done.length} لە ${pres.length}</span>` : '<span class="tag g">✓ تەواو</span>') : '<span class="tag">کەس ئامادە نەبوو</span>'}</div>${pres.length ? `<div class="chk2" style="margin-top:8px">${pres.map(id => { const s = evalScore(id, d); return `<button class="cf" data-a="evOpen:${id}:${d}">${esc(nameOf(id))}${isRep(id, d) ? ' · ڕاپۆرت' : ''} ${doneFor(id, d) ? `<b class="score" style="font-size:14px">${fmt1(s)}</b>` : '<span class="short-txt">✗</span>'}</button>`; }).join('')}</div>` : ''}</div>`;
  }
  return h;
}
function gridHTML(ids, m) {
  if (!monthReady(m)) { needMonth(m); return '<p class="hint">دەهێنرێت…</p>'; }
  const days = C.monthDays(m).filter(d => !C.isRest(Z.set, d));
  const rows = ids.filter(id => E(id) && days.some(d => C.asg(E(id), d)) && !C.kpiTaker(E(id), m));
  if (!rows.length) return empty('هیچ کەسێک نییە.');
  const body = rows.map(id => {
    const res = monthRes(id, m);
    return `<tr><td>${esc(nameOf(id))}</td>${days.map(d => { const i = infoOf(id, d); if (!i || !i.a) return '<td class="c"></td>'; if (i.code !== 'P') return `<td class="c ${i.code}">${i.code === 'A' ? 'X' : C.CODE[i.code] || ''}</td>`; const s = evalScore(id, d), ev = evalFor(id, d); return `<td class="c${ev ? '' : ' flag'}" data-a="evOpen:${id}:${d}" title="${esc(nameOf(id))} · ${fmtD(d)}">${ev ? fmt1(s).replace(/0$/, '') : '·'}</td>`; }).join('')}<td class="tot">${fmt1(res.score)}</td><td class="tot">${grTag(res.score)}</td></tr>`;
  }).join('');
  return `<div class="mgwrap"><table class="mg"><thead><tr><th>کارمەند</th>${days.map(d => `<th>${+d.slice(8)}<br>${U.DAY_S[C.dow(d)]}</th>`).join('')}<th>تێکڕا</th><th>پلە</th></tr></thead><tbody>${body}</tbody></table></div>
    <div class="legend2"><span>ژمارە = نمرەی ڕۆژ لە 5</span><span>· = ئامادە بوو بەڵام هەڵنەسەنگێندرا</span><span>ز مۆڵەت · X نەهاتوو (کات = 0)</span><span>هەینی لابراوە</span></div>`;
}
function monthRes(id, m) {
  const e = E(id); if (!e) return {segs: [], score: null};
  if (C.kpiTaker(e, m)) {
    const k = Z.mkpi.get(`${id}_${m}`) || null, total = C.kpiTotal(k), b = C.kpiBand(total);
    const present = C.monthDays(m).filter(d => d <= today() && (infoOf(id, d) || {}).code === 'P').length;
    return {kpi: true, present, segs: [], form: k ? {tg: k.tg || null, r: k.r || {}, s: k.s || {}, nt: k.nt || {}, strong: k.strong || '', improve: k.improve || '', supN: k.supN || '', fd: k.fd || '', st: k.st || 'draft'} : null,
      score: total == null ? null : Math.round(total / 20 * 100) / 100, pct: total, grade: b ? {g: '', n: b[1]} : null};
  }
  const infos = {}, evals = {};
  for (const d of C.monthDays(m)) { if (d > today()) break; infos[d] = infoOf(id, d); const ev = evalFor(id, d); if (ev) evals[d] = ev; }
  return C.monthEval({e, month: m, infos, evals, tpls: Z.tpls, set: Z.set, upTo: today()});
}
function resultsHTML() {
  const m = monOf('evr'); needMonth(m);
  const owner = Z.role === 'owner' && !Z.viewAs;
  const ids = people(C.monthDays(m).pop() > today() ? today() : C.monthDays(m).pop()).map(e => e.id);
  let h = `<div class="row-bar">${monthNav('evr', m)}<div class="tools">${owner ? '<button class="btn" data-a="mresCalc">هەژمارکردن و پاشەکەوتکردنی ڕەشنووس</button><button class="btn pri" data-a="mresPub">بڵاوکردنەوەی هەموو</button>' : ''}<button class="btn" data-a="repGo:kpi">چاپ / Excel</button></div></div>`;
  if (!monthReady(m)) return h + '<p class="hint">دەهێنرێت…</p>';
  h += '<p class="hint">ئەنجامی هەر پێوەرێک = تێکڕای نمرەکانی ڕۆژانی ئامادەبوون × کێشەکەی. ئەگەر لە ناوەڕاستی مانگدا پۆست گۆڕابێت، هەر پۆستێک بەپێی ڕۆژەکانی خۆی دەژمێردرێت. دوای پەسەندکردن و بڵاوکردنەوە کارمەند دەیبینێت و تا 7 ڕۆژ مافی ناڕەزایی هەیە.</p>';
  const rows = ids.map(id => { const live = monthRes(id, m), saved = Z.mres.get(`${m}_${id}`); return {id, live, saved}; }).filter(x => !(x.saved && x.saved.src === 'excel' && x.live.score == null)).sort((a, b) => (b.live.score ?? -1) - (a.live.score ?? -1));
  const arch = archHTML(m, rows);
  if (!rows.length && arch) return h + arch;
  h += `<div class="scroll"><table class="tbl stack"><thead><tr><th>#</th><th>ناوی کارمەند</th><th>نمرەی کۆتایی (5)</th><th>ڕێژەی سەدی</th><th>پلە</th><th>ڕۆژی ئامادە</th><th>دۆخ</th><th></th></tr></thead><tbody>${rows.map((x, k) => {
    const s = x.saved, st = !s ? '<span class="tag">هێشتا پاشەکەوت نەکراوە</span>' : s.st === 'pub' ? `<span class="tag g">بڵاوکراوەتەوە</span>${s.app ? ' <span class="tag w">ناڕەزایی هەیە</span>' : ''}${s.rep ? ' <span class="tag">وەڵام دراوەتەوە</span>' : ''}` : '<span class="tag w">ڕەشنووس</span>';
    const pres = x.live.kpi ? x.live.present : x.live.segs.reduce((t, g) => t + g.present, 0);
    return `<tr><td class="n">${k + 1}</td><td>${esc(nameOf(x.id))}</td><td class="n"><b class="score" style="font-size:18px">${fmt1(x.live.score)}</b>${s && s.score != null && Math.abs(s.score - (x.live.score ?? 0)) > 0.005 ? `<br><small>پاشەکەوتکراو: ${fmt1(s.score)}</small>` : ''}</td><td class="n">${pct0(x.live.pct)}</td><td>${x.live.kpi ? '' : grTag(x.live.score)} <small>${esc(x.live.grade ? x.live.grade.n : '')}</small>${x.live.kpi ? ' <small class="hint">(فۆرمی مانگانە)</small>' : ''}</td><td class="n">${pres}</td><td>${st}</td><td><button class="btn sm" data-a="mresOpen:${m}:${x.id}">وردەکاری</button></td></tr>`;
  }).join('')}</tbody></table></div>`;
  return h + arch;
}
/* results brought in from the old Excel KPI files (months before the app): saved in mres with src 'excel', shown read-only;
   someone who left before the app keeps only a name (n) and an emp id that is no one's */
function archHTML(m, rows) {
  const shown = new Set(rows.map(x => x.id));
  const L = [...Z.mres.values()].filter(x => x.m === m && x.src === 'excel' && !shown.has(x.emp)).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  if (!L.length) return '';
  return `<h3 style="margin:16px 0 4px">ئەرشیفی ئەنجامەکان (لە Excel)</h3><p class="hint">ئەم نمرانە لە فایلی KPIی Excelەوە هێنراون، پێش ئەوەی ئەپەکە بەکاربێت. پێوەرەکانی ئەو کاتە جیاواز بوون و تەنها بۆ بینینن.</p>
    <div class="scroll"><table class="tbl stack"><thead><tr><th>#</th><th>ناوی کارمەند</th><th>نمرەی کۆتایی (5)</th><th>ڕێژەی سەدی</th><th>پلە</th><th>ڕۆژی هەڵسەنگێندراو</th><th>سەرچاوە</th></tr></thead><tbody>${L.map((x, k) => `<tr><td class="n">${k + 1}</td><td>${esc(x.n || nameOf(x.emp))}</td><td class="n"><b class="score" style="font-size:18px">${fmt1(x.score)}</b></td><td class="n">${pct0(x.pct)}</td><td>${grTag(x.score)} <small>${esc(x.grade ? x.grade.n : '')}</small></td><td class="n">${x.days ?? '–'}</td><td><small>${esc(x.file || 'Excel')}</small>${x.note ? `<br><small class="hint">${esc(x.note)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
}
function mresDetailHTML(id, m, res) {
  if (res.kpi && KZS.sales) return KZS.sales.kpiViewHTML(id, m, res.form);
  const segs = res.segs || [];
  if (!segs.length) return empty('لەم مانگەدا هیچ ڕۆژێکی ئامادەبوون یان هەڵسەنگاندن نییە.');
  return segs.map(g => `<div class="box"><h3>${esc(posN(g.p))} <small style="color:var(--mut);font-size:14px">${fmtD(g.from)} – ${fmtD(g.to)} · ${g.present} ڕۆژی ئامادە</small></h3>
    <div class="scroll"><table class="tbl"><thead><tr><th>پێوەر</th><th>کێش</th><th>ژمارەی ڕۆژ</th><th>تێکڕا</th><th>نمرەی کێشدار</th></tr></thead><tbody>${g.rows.map(r => `<tr><td>${esc(r.n)}${r.auto ? ' <small style="color:var(--mut)">(خۆکار)</small>' : ''}</td><td class="n">${r.w}%</td><td class="n">${r.cnt}</td><td class="n">${fmt1(r.avg)}</td><td class="n">${r.wv == null ? '–' : fmt1(r.wv)}</td></tr>`).join('')}<tr><td><b style="font-weight:normal">کۆ</b></td><td class="n">${g.rows.reduce((t, r) => t + r.w, 0)}%</td><td></td><td></td><td class="n"><b class="score" style="font-size:18px">${fmt1(g.score)}</b></td></tr></tbody></table></div>${g.missing.length ? `<p class="hint">بێ نمرە: ${g.missing.map(esc).join('، ')} (لە ژمێردن دەرهێنراون)</p>` : ''}</div>`).join('') + (segs.length > 1 ? `<p class="hint">نمرەی کۆتایی = تێکڕای پۆستەکان بەپێی ژمارەی ڕۆژەکانیان.</p>` : '');
}
function openMres(m, id) {
  const live = monthRes(id, m), s = Z.mres.get(`${m}_${id}`);
  const owner = Z.role === 'owner' && !Z.viewAs;
  const res = owner || !s ? live : s;
  let body = kv([['کارمەند', esc(nameOf(id))], ['مانگ', esc(C.monthName(m))], res.kpi ? ['نمرەی کۆتایی (فۆرمی مانگانە)', `<b class="score">${res.pct ?? '–'}</b> / 100`] : ['نمرەی کۆتایی', `<b class="score">${fmt1(res.score)}</b> / 5`], res.kpi ? null : ['ڕێژە', pct0(res.pct)], ['پلە', `${res.kpi ? '' : grTag(res.score)} ${esc(res.grade ? res.grade.n : C.grade(res.score)?.n || '')}`]]) + mresDetailHTML(id, m, res);
  if (s && s.note) body += `<div class="infobox"><b>تێبینیی بەڕێوەبەر:</b> ${esc(s.note)}</div>`;
  if (s && s.app) body += `<div class="warnbox"><b>ناڕەزایی کارمەند</b> (${fmtD((s.app.at || '').slice(0, 10))})<div class="cmsg">${esc(s.app.txt)}</div>${s.rep ? `<b>وەڵام:</b><div class="cmsg">${esc(s.rep.txt)}</div>` : ''}</div>`;
  const foot = [];
  if (owner) {
    body += `<div class="fld"><label for="mrNote">تێبینیی بەڕێوەبەر بۆ ئەم مانگە</label><input id="mrNote" value="${esc((s && s.note) || '')}"></div>`;
    foot.push(`<button class="btn pri" data-a="mresSave:${m}:${id}:pub">${s && s.st === 'pub' ? 'نوێکردنەوەی ئەنجامی بڵاوکراوە' : 'پەسەندکردن و بڵاوکردنەوە'}</button><button class="btn" data-a="mresSave:${m}:${id}:draft">پاشەکەوتکردن وەک ڕەشنووس</button>`);
    if (s && s.app && !s.rep) foot.push(`<button class="btn" data-a="mresReply:${m}:${id}">وەڵامدانەوەی ناڕەزایی</button>`);
  }
  if (!owner && s && s.st === 'pub' && s.emp === ME() && !s.app && s.pubAt && Date.now() < s.pubAt + 7 * 864e5 && !Z.viewAs) foot.push(`<button class="btn" data-a="mresApp:${m}:${id}">نووسینی ناڕەزایی</button>`);
  foot.push('<button class="btn" data-close>داخستن</button>');
  openView(`mres:${m}:${id}`, `ئەنجامی مانگانە · ${nameOf(id)}`, body, foot.join(''));
}
function mresDoc(m, id, st, note) {
  const live = monthRes(id, m), s = Z.mres.get(`${m}_${id}`);
  const doc = {emp: id, m, segs: live.segs, score: live.score, pct: live.pct, grade: live.grade, kpi: !!live.kpi, form: live.form || null, st, note: note ?? ((s && s.note) || ''), by: Z.uid, up: isoNow()};
  if (st === 'pub') doc.pubAt = s && s.st === 'pub' && s.pubAt ? TSAT(s.pubAt) : TS();
  return doc;
}
async function mresSave(m, id, st) {
  if (Z.role !== 'owner') return;
  const note = $('#mrNote') ? $('#mrNote').value.trim() : undefined;
  try { await put(`mres/${m}_${id}`, Object.assign({}, Z.mres.get(`${m}_${id}`) ? {app: Z.mres.get(`${m}_${id}`).app || null, rep: Z.mres.get(`${m}_${id}`).rep || null} : {}, mresDoc(m, id, st, note))); } catch (e) { return; }
  if (st === 'pub') U.notify('emp', id, `ئەنجامی هەڵسەنگاندنی ${C.monthName(m)} بڵاوکرایەوە`, {t: 'هەڵسەنگاندنی مانگانە', link: '#s-eval'});
  toast(st === 'pub' ? 'بڵاوکرایەوە' : 'پاشەکەوت کرا'); closeDr();
}
async function mresAll(st) {
  if (Z.role !== 'owner') return;
  const m = monOf('evr');
  const ids = people().map(e => e.id).filter(id => monthRes(id, m).score != null);
  if (!ids.length) return toast('هیچ ئەنجامێک نییە بۆ ئەم مانگە', true);
  const ok = await ask(st === 'pub' ? 'بڵاوکردنەوەی ئەنجامەکان' : 'پاشەکەوتکردنی ڕەشنووس', `<p>${ids.length} کارمەند · ${C.monthName(m)}.${st === 'pub' ? ' دوای بڵاوکردنەوە هەر کارمەندێک ئەنجامی خۆی دەبینێت و تا 7 ڕۆژ دەتوانێت ناڕەزایی بنووسێت.' : ''}</p>`, st === 'pub' ? 'بڵاوکردنەوە' : 'پاشەکەوتکردن');
  if (!ok) return;
  const b = batch();
  for (const id of ids) { const s = Z.mres.get(`${m}_${id}`); b.set(`mres/${m}_${id}`, Object.assign({app: (s && s.app) || null, rep: (s && s.rep) || null}, mresDoc(m, id, st))); }
  try { await b.commit(); } catch (e) { return; }
  if (st === 'pub') ids.filter(id => { const s = Z.mres.get(`${m}_${id}`); return !(s && s.st === 'pub'); }).forEach(id => U.notify('emp', id, `ئەنجامی هەڵسەنگاندنی ${C.monthName(m)} بڵاوکرایەوە`, {t: 'هەڵسەنگاندنی مانگانە', link: '#s-eval'}));
  toast(`${ids.length} ئەنجام ${st === 'pub' ? 'بڵاوکرانەوە' : 'پاشەکەوت کران'}`);
}
async function mresApp(m, id) {
  const r = await ask('ناڕەزایی لەسەر ئەنجامی مانگانە', '<p class="hint">ناڕەزاییەکەت بە ڕوونی بنووسە؛ بەڕێوەبەری کارگە بە نووسین وەڵامت دەداتەوە.</p><div class="fld"><textarea id="mA"></textarea></div>', 'ناردن', {collect: m2 => { const t = $('#mA', m2).value.trim(); if (!t) { toast('دەقەکە بنووسە', true); return false; } return t; }});
  if (!r) return;
  try { await upd(`mres/${m}_${id}`, {app: {txt: r, at: isoNow()}}); U.notify('own', id, `ناڕەزایی لەسەر ئەنجامی ${C.monthName(m)}: ${nameOf(id)}`, {t: 'هەڵسەنگاندنی مانگانە', link: '#s-eval/res'}); toast('ناڕەزاییەکەت نێردرا'); closeDr(); } catch (e) {}
}
async function mresReply(m, id) {
  const r = await ask('وەڵامی ناڕەزایی', '<div class="fld"><textarea id="mR"></textarea></div>', 'ناردن', {collect: m2 => { const t = $('#mR', m2).value.trim(); if (!t) return false; return t; }});
  if (!r) return;
  try { await upd(`mres/${m}_${id}`, {rep: {txt: r, at: isoNow(), by: Z.uid}}); U.notify('emp', id, `وەڵامی ناڕەزاییەکەت لەسەر ئەنجامی ${C.monthName(m)} نووسرا`, {t: 'هەڵسەنگاندنی مانگانە', link: '#s-eval'}); toast('وەڵامەکە نێردرا'); closeDr(); } catch (e) {}
}
function openEval(id, d) {
  needMonth(d.slice(0, 7));
  if (isRep(id, d) && KZS.sales) return KZS.sales.open(id, d);
  if (isKpi(id, d) && KZS.sales) return KZS.sales.openKpi(id, d.slice(0, 7));
  const owner = Z.role === 'owner' && !Z.viewAs;
  const canEdit = owner || (!Z.viewAs && rates(id) && !isLocked(d));
  const ev = evalOf(id, d);
  let body = cardHTML(id, d, !canEdit);
  if (ev) body += `<p class="hint">هەڵسەنگێنەر: ${esc(whoName(ev.by))}${ev.up ? ' · ' + fmtD(ev.up.slice(0, 10)) + ' ' + LTR(new Date(ev.up).toLocaleTimeString('en-GB', {timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit'})) : ''}</p>`;
  if (ev && ev.ed && ev.ed.length) body += `<h4>مێژووی گۆڕانکاری</h4><ul class="hist">${ev.ed.slice().reverse().map(x => `<li>${esc(x.c || '')}: ${esc(x.o || '')} ← ${esc(x.v || '')}<br><small>${esc(whoName(x.by))} · ${fmtD((x.at || '').slice(0, 10))}${x.why ? ' · ' + esc(x.why) : ''}</small></li>`).join('')}</ul>`;
  openView(`eval:${id}:${d}`, `هەڵسەنگاندن · ${nameOf(id)} · ${fmtD(d)}`, body);
}
function whoName(uid) { if (uid === Z.uid) return 'تۆ'; const u = Z.users.get(uid); if (u) return u.n || nameOf(u.emp); const e = [...Z.emps.values()].find(x => x.uid === uid); return e ? e.n : 'بەڕێوەبەری کارگە'; }
function myEvalHTML(inner) {
  const me = ME(); if (!me || !E(me)) return empty('هەژمارەکەت بە کارمەندێک نەبەستراوەتەوە.');
  let h = inner ? '' : '<div class="shead"><h2>هەڵسەنگاندنەکانم</h2></div>';
  if (KZS.sales) h += KZS.sales.mineHTML();   // a salesperson: his daily reports are his evaluation
  const pubs = [...Z.mres.values()].filter(x => x.emp === me && (x.st === 'pub' || isBoss())).sort((a, b) => a.m < b.m ? -1 : 1);
  if (pubs.length) {
    const max = 5;
    h += `<div class="box"><h3>نمرەی مانگانە</h3><div class="spark">${pubs.slice(-12).map(x => `<div><span>${fmt1(x.score)}</span><i style="height:${Math.max(2, (x.score || 0) / max * 70)}px"></i><span>${esc(C.MONTHS[+x.m.slice(5, 7) - 1].split(' ')[0])}</span></div>`).join('')}</div></div>`;
    h += `<div class="list2">${pubs.slice().reverse().map(x => `<div class="rq"><div class="r1"><b>${esc(C.monthName(x.m))}</b><span class="score" style="font-size:20px">${fmt1(x.score)}</span>${grTag(x.score)}<span class="tag">${pct0(x.pct)}</span>${x.app ? '<span class="tag w">ناڕەزایی نێردرا</span>' : ''}${x.rep ? '<span class="tag g">وەڵام دراوەتەوە</span>' : ''}</div><div class="acts"><button class="btn sm" data-a="mresOpen:${x.m}:${me}">وردەکاری</button></div></div>`).join('')}</div>`;
  } else h += empty('هێشتا هیچ ئەنجامێکی مانگانە بڵاو نەکراوەتەوە.');
  if (Z.set.showDaily) {
    const m = monOf('mye'); needMonth(m);
    const days = C.monthDays(m).filter(d => d <= today() && evalFor(me, d));
    if (C.kpiTaker(E(me), m)) h += `<h2>هەڵسەنگاندنی ${esc(C.monthName(m))}</h2><div class="row-bar">${monthNav('mye', m)}</div><div class="infobox">هەڵسەنگاندنی تۆ مانگانەیە: سەرپەرشتیارەکەت لە کۆتایی مانگ فۆرمێک پڕ دەکاتەوە (تارگێتی فرۆش، هەنگوین و هەمەچەشنی، گەڕانەوە و ڕازیبوونی کڕیار، ڕێکخستنی دوکان). ئەنجامەکەی دوای بڵاوکردنەوە لێرە دەردەکەوێت.</div>`;
    else h += `<h2>نمرەی ڕۆژانە</h2><div class="row-bar">${monthNav('mye', m)}</div>${days.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>ڕۆژ</th><th>نمرە</th><th>تێبینی</th></tr></thead><tbody>${days.reverse().map(d => { const s = evalScore(me, d), ev = evalFor(me, d); return `<tr><td>${C.DAYS[C.dow(d)]} ${fmtD(d)}</td><td class="n"><button class="lnk" data-a="evOpen:${me}:${d}">${fmt1(s)}</button> ${grTag(s)}</td><td>${esc(ev.note || '')}</td></tr>`; }).join('')}</tbody></table></div>` : empty('لەم مانگەدا هیچ هەڵسەنگاندنێکی ڕۆژانە نییە.')}`;
  }
  return h;
}
function viewEval() {
  const r = R();
  if (r === 'emp') return myEvalHTML(false);
  const owner = Z.role === 'owner';
  const ids = isBoss() ? people().map(e => e.id) : team();
  const repIds = ids.filter(id => C.repTaker(E(id), today()));   // salespeople: their daily report is their evaluation
  const kpiIds = ids.filter(id => C.kpiTaker(E(id), today().slice(0, 7)) || C.kpiTaker(E(id), C.addMonths(today().slice(0, 7) + '-01', -1).slice(0, 7)));   // branch salespeople: a monthly form
  const rater = r !== 'exec' ? r !== 'sup' || team().some(id => !noDaily(id, today())) : team().some(id => !noDaily(id, today()));
  const t = curTab('eval', rater ? 'today' : repIds.length ? 'srep' : kpiIds.length ? 'kpi' : 'status');
  let h = `<div class="shead"><h2>هەڵسەنگاندن</h2>${owner && !Z.viewAs ? '<div class="tools"><button class="btn" data-a="go:set:tpl">پێوەرەکان</button></div>' : ''}</div>`;
  h += tabs('eval', [...(rater ? [['today', 'هەڵسەنگاندنی ئەمڕۆ', evalBadge() || '']] : []), ...(repIds.length && KZS.sales ? [['srep', 'ڕاپۆرتی فرۆشتن', KZS.sales.badge() || '']] : []), ...(kpiIds.length && KZS.sales ? [['kpi', 'فۆرمی مانگانە', KZS.sales.kpiBadge() || '']] : []), ...(isBoss() ? [['status', 'دۆخی ئەمڕۆ']] : []), ['grid', 'خشتەی مانگ'], ['res', 'ئەنجامی مانگانە'], ...(ME() ? [['mine', 'هی خۆم']] : [])]);
  if (t === 'today') h += todayHTML();
  else if (t === 'status') h += statusHTML();
  else if (t === 'srep' && KZS.sales) h += KZS.sales.listHTML(repIds);
  else if (t === 'kpi' && KZS.sales) h += KZS.sales.kpiListHTML(kpiIds);
  else if (t === 'grid') { const m = monOf('evg'); h += `<div class="row-bar">${monthNav('evg', m)}</div>` + gridHTML(ids, m); }
  else if (t === 'res') h += isBoss() ? resultsHTML() : teamResultsHTML(ids);
  else if (t === 'mine') h += myEvalHTML(true);
  return h;
}
function teamResultsHTML(ids) {
  const m = monOf('evr'); needMonth(m);
  const L = ids.map(id => ({id, live: monthRes(id, m), s: Z.mres.get(`${m}_${id}`)}));
  return `<div class="row-bar">${monthNav('evr', m)}</div><p class="hint">پێشبینی بەپێی هەڵسەنگاندنەکانی ئێستا. ئەنجامی فەرمی دوای پەسەندکردنی بەڕێوەبەری کارگە بڵاو دەکرێتەوە.</p><div class="scroll"><table class="tbl stack"><thead><tr><th>کارمەند</th><th>نمرە (پێشبینی)</th><th>پلە</th><th>فەرمی</th></tr></thead><tbody>${L.map(x => `<tr><td>${esc(nameOf(x.id))}</td><td class="n">${fmt1(x.live.score)}</td><td>${grTag(x.live.score)}</td><td>${x.s ? `${fmt1(x.s.score)} ${grTag(x.s.score)}` : '–'}</td></tr>`).join('')}</tbody></table></div>`;
}
function evalBadge() {
  if (R() === 'emp' || (R() === 'exec' && !team().length)) return 0;
  const d = today(); if (!monthReady(d.slice(0, 7))) return 0;
  return evaluees().filter(id => (infoOf(id, d) || {}).code === 'P' && !noDaily(id, d) && !evalOf(id, d)).length;
}

/* ---------- reminders on the home screen ---------- */
function homeRemind() {
  if (R() === 'emp' || (R() === 'exec' && !team().length)) return '';
  const d = today(); if (!monthReady(d.slice(0, 7))) return '';
  const ids = evaluees().filter(id => (infoOf(id, d) || {}).code === 'P' && !noDaily(id, d) && !evalOf(id, d));
  if (!ids.length) return '';
  const ends = ids.map(id => { const sh = C.shiftOf(Z.set, (A(id) || {}).sh); return C.toMin(sh.s) + C.shiftWork(sh) + (+sh.bm || 0); });
  const late = C.bNowMin(d) >= Math.min(...ends) - 30;
  return `<div class="banner" style="${late ? 'border-color:color-mix(in srgb,var(--partial) 50%,var(--line));background:color-mix(in srgb,var(--partial) 9%,var(--card))' : ''}"><h3>هەڵسەنگاندنی ئەمڕۆ ${late ? 'هێشتا تەواو نەکراوە' : ''}</h3><p class="hint" style="margin:0 0 8px">${ids.length} کەس ماون: ${ids.map(nameOf).map(esc).join('، ')}. بە «وەک دوێنێ» لە دوو خولەکدا تەواو دەبێت.</p><button class="btn pri" data-a="go:eval:today">هەڵسەنگاندن</button></div>`;
}
KZS.MOD.alerts.push(() => {
  if (Z.role !== 'owner' || Z.viewAs) return [];
  const y = C.addDays(today(), -1); if (!monthReady(y.slice(0, 7)) || C.isRest(Z.set, y)) return [];
  const miss = people(y).filter(e => (infoOf(e.id, y) || {}).code === 'P' && !noDaily(e.id, y) && !evalOf(e.id, y));
  return miss.length ? [{c: 'partial', t: `هەڵسەنگاندنی دوێنێ بۆ ${miss.length} کەس نەنووسراوە`, s: miss.map(e => e.n).join('، '), a: 'evDay:' + y, b: 'بینین'}] : [];
});
function homeEmp() {
  if (isBoss()) return '';
  const me = ME(); if (!me) return '';
  const last = [...Z.mres.values()].filter(x => x.emp === me && x.st === 'pub').sort((a, b) => a.m < b.m ? 1 : -1)[0];
  let d = null; for (let k = 0; k < 10; k++) { const x = C.addDays(today(), -k); if (evalFor(me, x)) { d = x; break; } }
  if (!last && !(d && Z.set.showDaily)) return '';
  return `<div class="box"><h3>دوایین هەڵسەنگاندن</h3>${d && Z.set.showDaily ? `<p>${C.DAYS[C.dow(d)]} ${fmtD(d)}: <b class="score" style="font-size:20px">${fmt1(evalScore(me, d))}</b> ${grTag(evalScore(me, d))}</p>` : ''}${last ? `<p>${esc(C.monthName(last.m))}: <b class="score" style="font-size:20px">${fmt1(last.score)}</b> ${grTag(last.score)}</p>` : ''}<button class="btn sm" data-a="go:eval">هەموو هەڵسەنگاندنەکانم</button></div>`;
}

/* ---------- templates (settings → پێوەرەکانی هەڵسەنگاندن) ---------- */
function tplEditor() {
  const ids = ['_common', ...Z.set.pos.map(p => p.id)];
  const cur = Z.tplSel && ids.includes(Z.tplSel) ? Z.tplSel : '_common';
  const tpl = Z.tpls[cur] || {n: posN(cur), v: []};
  const tomorrow = C.addDays(today(), 1);
  const vNow = C.verAt(tpl, today()), vNext = (tpl.v || []).find(v => v.f > today());
  const base = Z.tplDraft && Z.tplDraft.id === cur ? Z.tplDraft.c : clone((vNext || vNow || {c: []}).c);
  Z.tplDraft = {id: cur, c: base};
  const comW = C.wsum((C.verAt(Z.tpls._common, tomorrow) || {c: []}).c);
  const myW = C.wsum(base);
  const total = cur === '_common' ? null : comW + myW;
  let h = `<p class="hint">هەر پۆستێک «قاڵبی هەڵسەنگاندن»ی خۆی هەیە. پێوەرە هاوبەشەکان یەک جار دەگۆڕدرێن و بۆ هەموو پۆستەکان دەگۆڕێن. هەر گۆڕانکارییەک لە <b>${fmtD(tomorrow)}</b>ەوە دەست پێدەکات؛ هەڵسەنگاندنە کۆنەکان لەسەر پێوەرەکانی خۆیان دەمێننەوە.</p>`;
  h += `<div class="chips" style="margin-bottom:12px">${ids.map(id => { const t = Z.tpls[id]; const off = id !== '_common' && t && C.wsum(C.critsAt(Z.tpls, id, tomorrow).list) !== 100; return `<button class="cf${id === cur ? ' on' : ''}" data-a="tplSel:${id}">${esc(id === '_common' ? 'پێوەرە هاوبەشەکان' : posN(id))}${t && t.draft ? ' <span class="tag w">ڕەشنووس</span>' : ''}${off ? ' <span class="tag r">≠100%</span>' : ''}</button>`; }).join('')}</div>`;
  if (cur === C.SREP.pos && C.verAt(tpl, tomorrow) && C.verAt(tpl, tomorrow).rep) return h + `<div class="infobox">لە ${fmtD(C.SREP.from)}ەوە هەڵسەنگاندنی ڕۆژانەی «${esc(posN(cur))}» ڕاپۆرتی ڕۆژانەی خۆیەتی: شەش ئەرکەکەی ڕاپۆرت پێوەرەکانن (هەر یەکە 15%؛ بەڵێ = 5، نەخێر = 1) و پابەندی بە کات (10%) خۆکارە. ڕۆژێکی ئامادەبوون کە ڕاپۆرتی تێدا نەنێردرێت، دوای داخرانی ڕۆژەکە هەموو ئەرکەکانی بە نەکراو دەژمێردرێن.</div><div class="box"><h3>پێوەرەکان</h3><ul class="hist">${C.critsAt(Z.tpls, cur, tomorrow).list.map(c => `<li>${esc(c.n)} · ${c.w}%${c.auto ? ' (خۆکار)' : ''}</li>`).join('')}</ul></div>`;
  if (tpl.draft) h += '<div class="warnbox">ئەم قاڵبە ڕەشنووسە (پێشنیاری سەرەتایی). پێداچوونەوەی بۆ بکە، پاشان پاشەکەوتی بکە.</div>';
  h += `<div class="box"><h3>${esc(cur === '_common' ? 'پێوەرە هاوبەشەکان' : posN(cur))}${vNext ? ` <span class="tag w">وەشانی نوێ لە ${fmtD(vNext.f)}</span>` : ''}</h3>
    <div class="rowx c3" style="font-size:13px;color:var(--mut);grid-template-columns:minmax(0,1.3fr) 80px minmax(0,1.6fr) auto"><span>پێوەر</span><span>کێش %</span><span>ئەمڕۆ چی دەبینرێت</span><span></span></div>
    <div id="tplRows">${base.map((c, k) => `<div class="rowx c3" data-k="${k}" style="grid-template-columns:minmax(0,1.3fr) 80px minmax(0,1.6fr) auto"><input class="tN" value="${esc(c.n)}" ${c.auto ? 'readonly title="خۆکار لە ئامادەبوون"' : ''} aria-label="ناوی پێوەر"><input class="tW" inputmode="numeric" value="${esc(c.w)}" aria-label="کێش"><input class="tD" value="${esc(c.d || '')}" aria-label="وەسف"><button type="button" class="xb" data-a="tplRm:${k}" aria-label="لابردن" ${c.auto ? 'disabled' : ''}>×</button></div>`).join('')}</div>
    <button type="button" class="btn sm" data-a="tplAdd">+ پێوەری نوێ</button>
    <p id="tplSum" class="hint" style="font-size:15px">${sumTxt(cur, myW, comW)}</p>
    <button class="btn pri" data-a="tplSave">پاشەکەوتکردن (لە ${fmtD(tomorrow)}ەوە)</button></div>`;
  const log = (tpl.log || []).slice().reverse();
  if (log.length || (tpl.v || []).length > 1) h += `<div class="box"><h3>مێژووی گۆڕانکاری</h3><ul class="hist">${(tpl.v || []).slice().sort((a, b) => a.f < b.f ? 1 : -1).map(v => `<li>وەشانی ${fmtD(v.f)}: ${v.c.length} پێوەر، کۆ ${C.wsum(v.c)}%</li>`).join('')}${log.map(l => `<li>${esc(l.a)}${l.d ? ' · ' + esc(l.d) : ''}<br><small>${fmtD((l.t || '').slice(0, 10))}</small></li>`).join('')}</ul></div>`;
  return h;
}
function sumTxt(cur, myW, comW) {
  if (cur === '_common') return `کۆی پێوەرە هاوبەشەکان: <b>${myW}%</b>. هەر پۆستێک دەبێت کۆی خۆی + ئەمە = 100% بێت.`;
  const t = comW + myW;
  return t === 100 ? `کۆ: ${comW}% هاوبەش + ${myW}% تایبەت = <b class="P">100% ✓</b>` : `کۆ: ${comW}% هاوبەش + ${myW}% تایبەت = <b class="short-txt">${t}%</b> · ${t < 100 ? `باقی ${100 - t}%` : `${t - 100}% زیادە`}`;
}
function readTpl() {
  return $$('#tplRows .rowx').map(r => { const k = +r.dataset.k, old = (Z.tplDraft.c || [])[k] || {}; return Object.assign({}, old, {id: old.id || 'c' + rid(5), n: norm($('.tN', r).value), w: Math.round(num($('.tW', r).value)), d: $('.tD', r).value.trim()}); }).filter(c => c.n);
}
async function tplSave() {
  if (Z.role !== 'owner') return;
  if (Z.tplDraft.id === C.SREP.pos) return;   // the report decides this position's criteria
  const cur = Z.tplDraft.id, c = readTpl(), tomorrow = C.addDays(today(), 1);
  if (!c.length) return toast('بەلایەنی کەمەوە یەک پێوەر پێویستە', true);
  if (c.some(x => !(x.w > 0))) return toast('هەموو پێوەرێک کێشی هەبێت', true);
  const comW = C.wsum((C.verAt(Z.tpls._common, tomorrow) || {c: []}).c);
  if (cur !== '_common') { const t = comW + C.wsum(c); if (t !== 100) return toast(t < 100 ? `کۆ دەبێت 100% بێت: باقی ${100 - t}%` : `کۆ دەبێت 100% بێت: ${t - 100}% زیادە`, true); }
  else {
    const myW = C.wsum(c), bad = Z.set.pos.filter(p => Z.tpls[p.id] && myW + C.wsum((C.verAt(Z.tpls[p.id], tomorrow) || {c: []}).c) !== 100);
    if (bad.length) { const ok = await ask('کۆی کێشەکان', `<p>بە ${myW}%ی هاوبەش، کۆی ئەم پۆستانە نابێتە 100%: ${bad.map(p => esc(p.n)).join('، ')}. دوای پاشەکەوتکردن کێشی پێوەرە تایبەتەکانیان ڕێک بخە.</p>`, 'پاشەکەوتکردن هەر چۆنێک بێت'); if (!ok) return; }
  }
  const tpl = clone(Z.tpls[cur] || {n: cur === '_common' ? 'پێوەرە هاوبەشەکان' : posN(cur), v: [], log: []});
  const prev = C.verAt(tpl, tomorrow);
  const diff = describe(prev ? prev.c : [], c);
  if (!diff) return toast('هیچ گۆڕانکارییەک نییە');
  tpl.v = (tpl.v || []).filter(v => v.f !== tomorrow); tpl.v.push({f: tomorrow, c});
  tpl.log = [...(tpl.log || []), logLine(`گۆڕدرا (لە ${fmtD(tomorrow)}ەوە)`, diff)].slice(-60);
  tpl.draft = false;
  try { await put('tpl/' + cur, tpl); Z.tplDraft = null; Z.hold = false; toast('پاشەکەوت کرا؛ لە سبەینێوە دەست پێدەکات'); paint(true); } catch (e) {}
}
function describe(a, b) {
  const ch = [], A2 = new Map(a.map(x => [x.id, x])), B2 = new Map(b.map(x => [x.id, x]));
  for (const [id, x] of A2) if (!B2.has(id)) ch.push(`لابرا: ${x.n}`);
  for (const [id, x] of B2) { const p = A2.get(id); if (!p) ch.push(`زیادکرا: ${x.n} ${x.w}%`); else { if (p.n !== x.n) ch.push(`ناو: ${p.n} ← ${x.n}`); if (+p.w !== +x.w) ch.push(`${x.n}: ${p.w}% ← ${x.w}%`); if ((p.d || '') !== (x.d || '')) ch.push(`وەسفی ${x.n} گۆڕا`); } }
  return ch.join('؛ ');
}
document.addEventListener('input', e => {
  if (e.target.closest('#tplRows')) { Z.hold = true; const cur = Z.tplDraft && Z.tplDraft.id; if (!cur) return; const myW = C.wsum(readTpl()); const comW = C.wsum((C.verAt(Z.tpls._common, C.addDays(today(), 1)) || {c: []}).c); const el = $('#tplSum'); if (el) el.innerHTML = sumTxt(cur, myW, comW); return; }
  if (e.target.classList.contains('evWhy')) { const dr = Z.ev[e.target.dataset.k]; if (dr) { dr.r[e.target.dataset.c] = e.target.value; dr.dirty = true; } return; }
  if (e.target.classList.contains('evNote')) { const dr = Z.ev[e.target.dataset.k]; if (dr) { dr.note = e.target.value; dr.dirty = true; } }
});

/* ---------- sample evaluations for the trial copy ---------- */
KZS.MOD.demoGen.push(async n => {
  const out = [], t = today();
  for (let k = n; k >= 1; k--) {
    const d = C.addDays(t, -k); if (C.isRest(Z.set, d)) continue;
    for (const e of people(d)) {
      const i = infoOf(e.id, d); if (!i || i.code !== 'P') continue;
      if (Math.random() < 0.08) continue;
      const cr = critsFor(e.id, d), base = 3 + (e.id.charCodeAt(e.id.length - 1) % 3 === 0 ? 1 : 0), s = {}, r = {};
      if (cr.rep) continue;   // a salesperson's day is his report, a branch salesperson has only the monthly form
      for (const c of cr.list) { if (c.auto) continue; let v = Math.max(1, Math.min(5, base + (Math.random() < 0.2 ? 1 : 0) - (Math.random() < 0.12 ? 1 : 0))); s[c.id] = v; if (needWhy(v)) r[c.id] = v === 5 ? 'کاری زۆر باش و ڕێکوپێک' : 'پێویستی بە سەرنجی زیاترە'; }
      out.push([`eval/${e.id}_${d}`, {emp: e.id, date: d, p: cr.p, pv: cr.pv, cv: cr.cv, s, r, note: '', by: Z.uid, up: isoNow(), ed: []}]);
    }
  }
  return out;
});
KZS.MOD.demoCols.push('eval', 'mres');

KZS.reg({
  views: {eval: viewEval, tplEditor},
  homes: [{o: 12, f: homeRemind}, {o: 40, f: homeEmp}],
  badges: {eval: evalBadge},
  acts: {
    sc: (id, d, c, n) => { const dr = draft(id, d); const v = +n; dr.s[c] = dr.s[c] === v ? null : v; if (dr.s[c] == null) delete dr.s[c]; dr.dirty = true; const el = $('#ec_' + id); if (el && !$('#drawer').contains(el)) { el.outerHTML = cardHTML(id, d, false); } else { const dk = U.drawerKey(); if (dk && dk.startsWith('eval:')) { $('#drBody').innerHTML = cardHTML(id, d, false); } else paint(true); } },
    evSave: (id, d) => saveOne(id, d),
    evLike: (id, d) => { if (!likeYesterday(id, d)) return toast('هیچ هەڵسەنگاندنێکی پێشووی نییە', true); toast('نمرەکانی دوایین ڕۆژ دانران؛ ئەوەی جیاوازە بیگۆڕە'); const el = $('#ec_' + id); if (el) el.outerHTML = cardHTML(id, d, false); },
    evLikeAll: () => { const d = dayOf('ev'); let n = 0; evaluees().filter(id => (infoOf(id, d) || {}).code === 'P' && !evalOf(id, d)).forEach(id => { if (likeYesterday(id, d)) n++; }); toast(n ? `${n} کارت لە دوایین ڕۆژەوە پڕکرانەوە؛ بپشکنە و پاشەکەوتی بکە` : 'هیچ هەڵسەنگاندنێکی پێشوو نەدۆزرایەوە', !n); paint(true); },
    evSaveAll: async () => { const d = dayOf('ev'); const ids = evaluees().filter(id => (infoOf(id, d) || {}).code === 'P' && (draft(id, d).dirty || !evalOf(id, d))); let ok = 0, bad = []; for (const id of ids) { if (!Object.keys(draft(id, d).s).length) continue; (await saveOne(id, d, {quiet: true})) ? ok++ : bad.push(nameOf(id)); } toast(bad.length ? `${ok} پاشەکەوت کران · تەواو نین: ${bad.join('، ')}` : `${ok} پاشەکەوت کران`, !!bad.length); },
    evOpen: (id, d) => openEval(id, d),
    evDay: d => { Z.dayv.evs = d; Z.tab.eval = 'status'; U.setView('eval', 'status'); },
    mresOpen: (m, id) => openMres(m, id),
    mresSave: (m, id, st) => mresSave(m, id, st),
    mresCalc: () => mresAll('draft'),
    mresPub: () => mresAll('pub'),
    mresApp: (m, id) => mresApp(m, id),
    mresReply: (m, id) => mresReply(m, id),
    tplSel: id => { Z.tplSel = id; Z.tplDraft = null; Z.hold = false; paint(true); },
    tplAdd: () => { Z.tplDraft.c = readTpl(); Z.tplDraft.c.push({id: 'c' + rid(5), n: 'پێوەری نوێ', w: 5, d: ''}); Z.hold = false; paint(true); Z.hold = true; },
    tplRm: k => { const c = readTpl(); c.splice(+k, 1); Z.tplDraft.c = c; Z.hold = false; paint(true); Z.hold = true; },
    tplSave: () => tplSave()
  }
});
KZS.ev = {monthRes, evalScore, critsFor, fmt1, grTag, evaluees, isLocked, isRep, isKpi, evalFor};
})();
