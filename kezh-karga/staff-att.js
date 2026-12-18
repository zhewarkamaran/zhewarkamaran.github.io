/* Kezh staff — attendance (ئامادەبوون): the هاتن / ڕۆیشتن button with a one-time location check, the supervisor's team board,
   corrections with a log, the month grid with the codes of the attendance sheet (√ ز پ X), and «ئێستا کێ لێرەیە». */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {$, $$, esc, fmtD, today, num, E, nameOf, A, deptN, posN, shN, people, visibleIds, isOwn, isBoss, isSup, R, ME, team, leads,
  put, upd, del, TS, isoNow, attOf, infoOf, needMonth, monthReady, pill, kv, empty, tabs, curTab, monthNav, dayNav, monOf, dayOf,
  openForm, openView, closeDr, toast, ask, localDevice, LTR, cref, paint, DAY_S} = U;

const ltName = id => (Z.set.ltypes.find(x => x.id === id) || {}).n || 'مۆڵەت';
const hm = m => m == null ? '–' : LTR(C.minHM(m));
function statusOf(i) {
  if (!i || !i.a) return {t: 'لە دەرەوەی خزمەت', c: 'new'};
  if (i.code === 'P') {
    if (i.rest) return {t: i.hol ? 'کار لە پشووی فەرمی' : 'کار لە ڕۆژی پشوو', c: 'closed'};
    if (i.lateU > 0) return {t: `${i.lateU} خولەک دواکەوت`, c: 'partial'};
    return {t: i.tout != null ? 'ئامادە بوو' : 'ئامادەیە', c: 'done'};
  }
  if (i.code === 'L') return {t: (i.lv && ltName(i.lv.lt)) || 'لە مۆڵەتدا', c: 'prep'};
  if (i.code === 'R') return {t: i.hol ? 'پشووی فەرمی' : 'پشوو', c: 'new'};
  if (i.code === 'A') return {t: 'نەهاتووە (بێ مۆڵەت)', c: 'cancel'};
  if (i.code === 'W') return {t: 'هێشتا نەهاتووە', c: 'partial'};
  return {t: i.a.oc ? 'بەپێی پێویست' : 'هێشتا کاتی دەوام نییە', c: 'new'};
}
function flags(i) {
  const f = [];
  if (!i || i.code !== 'P') return f;
  if (i.xIn && i.locIn) f.push(['⚠ هاتن لە دەرەوەی شوێن', 'w']);
  if (i.offIn && !i.xInNo) f.push(['هاتن بێ ئینتەرنێت تۆمارکرا · کاتی مۆبایل', i.xIn ? 'w' : '']);
  if (i.xInNo) f.push([i.locIn ? 'هاتنی دەرەوە ڕەتکرایەوە' : 'کاتی مۆبایلی هاتن ڕەتکرایەوە · کاتی گەیشتن دەژمێردرێت', 'r']);
  if (i.xOut && i.locOut) f.push(['⚠ ڕۆیشتن لە دەرەوەی شوێن', 'w']);
  if (i.offOut && !i.xOutNo) f.push(['ڕۆیشتن بێ ئینتەرنێت تۆمارکرا · کاتی مۆبایل', i.xOut ? 'w' : '']);
  if (i.xOutNo) f.push([i.locOut ? 'ڕۆیشتنی دەرەوە ڕەتکرایەوە' : 'کاتی مۆبایلی ڕۆیشتن ڕەتکرایەوە · کاتی گەیشتن دەژمێردرێت', 'r']);
  if (i.forgot) f.push(['ڕۆیشتن تۆمار نەکراوە', 'r']);
  if (i.clock) f.push(['کاتی مۆبایل جیاوازە', 'w']);
  if (i.earlyU > 0) f.push([`${i.earlyU} خولەک زوو ڕۆیشت`, 'w']);
  if (i.sv) f.push(['سەرپەرشتیار تۆماری کرد', '']);
  if (i.fixed) f.push(['دەستکاری کراوە', '']);
  if (i.otOk) f.push([`ئۆڤەرتایمی پەسەندکراو ${C.hmTxt(i.otOk)}`, 'g']);
  return f;
}
const needsAction = i => !!(i && i.code === 'P' && (i.xIn || i.xOut || i.forgot || i.clock));

/* ---------- location, at the moment of the press ----------
   The first fix indoors is often rough (hundreds of metres), so the phone is listened to for a few seconds and the best fix is kept;
   it stops as soon as a fix puts the person inside the place. If the precise GPS gives nothing, a quick rough fix is tried.
   A fix counts as inside when the place is within its own accuracy (up to 100 m) of the circle. */
const GEO_K = () => 'kz_geo_' + Z.env;
const geoMem = v => { try { if (v === undefined) return JSON.parse(localStorage.getItem(GEO_K()) || '{}'); localStorage.setItem(GEO_K(), JSON.stringify(v)); } catch (e) {} return {}; };
const inside = (g, p) => C.distM(g, p) - Math.min(p.acc || 0, 100) <= (+g.r || 150);
function locate(g, wait = 10000) {
  return new Promise(res => {
    if (!navigator.geolocation) return res({nogps: true, err: 'none'});
    let best = null, done = false, wid = null, t1 = null;
    const finish = r => { if (done) return; done = true; if (wid != null) navigator.geolocation.clearWatch(wid); clearTimeout(t1); res(r); };
    const take = p => { const r = {lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy)}; if (!best || r.acc < best.acc) best = r; if (best.acc <= 20 || (g && inside(g, best))) finish(best); };
    const rough = () => navigator.geolocation.getCurrentPosition(p => { take(p); finish(best); }, e => finish(best || {nogps: true, err: e.code}), {enableHighAccuracy: false, maximumAge: 60000, timeout: 8000});
    try { wid = navigator.geolocation.watchPosition(take, e => { if (e.code === 1) finish({nogps: true, err: 1}); }, {enableHighAccuracy: true, maximumAge: 0, timeout: wait}); } catch (e) { return rough(); }
    t1 = setTimeout(() => { if (best) finish(best); else { if (wid != null) navigator.geolocation.clearWatch(wid); wid = null; rough(); } }, wait);
  });
}
async function stamp(pl) {   // pl: the person's place of work (a branch), '' = the factory
  const g = C.placeOf(Z.set, pl), rec = {t: TS(), c: Date.now(), dev: localDevice(), by: Z.uid, x: false};
  if (g && g.lat != null && g.lng != null) {
    const p = await locate(g);
    if (p.nogps) { rec.nogps = true; rec.gerr = p.err ?? ''; geoMem({err: p.err ?? 'x', at: Date.now()}); }
    else { rec.lat = p.lat; rec.lng = p.lng; rec.acc = p.acc; rec.dist = Math.round(C.distM(g, p)); rec.x = !inside(g, p); geoMem({ok: Date.now()}); }
  }
  return rec;
}

/* «لۆکەیشن» on the home page, like the card that switches on notifications: shown until the phone gives a location */
let geoPerm = '', geoBusy = false;
function watchPerm() {
  try { navigator.permissions && navigator.permissions.query({name: 'geolocation'}).then(st => { geoPerm = st.state; paint(); st.onchange = () => { geoPerm = st.state; paint(); }; }).catch(() => {}); } catch (e) {}
}
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function geoHelp() {
  return isIOS()
    ? '<ol class="geo-steps"><li>Location Services داگیرسێنە: <bdi dir="ltr">Settings → Privacy &amp; Security → Location Services</bdi></li><li>لە هەمان لیست: <bdi dir="ltr">Safari Websites (or Chrome) → While Using the App</bdi></li><li>دواتر ئێرە «تاقیکردنەوە» دابگرە.</li></ol>'
    : '<ol class="geo-steps"><li>لە سەرەوەی شاشەکە ڕایبکێشە بۆ خوارەوە و <bdi dir="ltr">Location</bdi> داگیرسێنە.</li><li>ڕێگە بە ئەپەکە بدە: <bdi dir="ltr">Settings → Apps → Chrome → Permissions → Location → Allow</bdi></li><li>دواتر ئێرە «تاقیکردنەوە» دابگرە.</li></ol>';
}
function geoCardHTML() {
  if (isBoss() || Z.viewAs) return '';
  const me = ME(); if (!me || !E(me)) return '';
  const g = C.placeOf(Z.set, (A(me) || {}).pl || '');
  if (!g || g.lat == null || g.lng == null) return '';
  const m = geoMem(), errNow = m.err != null && !(m.ok && m.ok > (m.at || 0));
  if (geoPerm === 'granted' && !errNow) return '';
  if (!geoPerm && m.ok && !errNow) return '';
  const btn = geoBusy ? '<button class="btn pri" disabled>شوێن دەپشکنرێت…</button>' : `<button class="btn pri" data-a="geoTest">${geoPerm === 'denied' || errNow ? 'تاقیکردنەوە' : 'چالاککردن'}</button>`;
  let t, s, help = '';
  if (geoPerm === 'denied' || m.err === 1) { t = 'لۆکەیشن بۆ ئەم ئەپە ڕێگەی پێنەدراوە'; s = 'بێ لۆکەیشن، هاتن و ڕۆیشتنت بە «بێ شوێن» تۆمار دەکرێت و پەسەندکردنی سەرپەرشتیاری دەوێت.'; help = geoHelp(); }
  else if (errNow) { t = 'مۆبایلەکەت شوێنی نەدۆزییەوە'; s = 'لەوانەیە Location لە مۆبایلەکەت کوژابێتەوە. دایبگیرسێنە و تاقیی بکەرەوە.'; help = geoHelp(); }
  else { t = 'لۆکەیشن لەسەر ئەم مۆبایلە چالاک بکە'; s = 'بۆ ئەوەی هاتن و ڕۆیشتنت لە کارگە ڕاستەوخۆ و بێ پەسەندکردن تۆمار بکرێت.'; }
  return `<div class="banner geo-card"><div class="row-bar"><div><h3 style="margin:0">📍 ${t}</h3><p class="hint" style="margin:4px 0 0">${s}</p></div>${btn}</div>${help}</div>`;
}
async function geoTest() {
  if (geoBusy) return;
  const me = ME(), g = C.placeOf(Z.set, (A(me) || {}).pl || '');
  geoBusy = true; paint(true);
  const p = await locate(g && g.lat != null ? g : null, 12000);
  geoBusy = false;
  if (p.nogps) { geoMem({err: p.err ?? 'x', at: Date.now()}); toast(p.err === 1 ? 'ڕێگە بە لۆکەیشن نەدراوە؛ هەنگاوەکانی خوارەوە بکە' : 'شوێن نەدۆزرایەوە؛ Location داگیرسێنە و دووبارە تاقیبکەرەوە', true); }
  else { geoMem({ok: Date.now()}); const d = g && g.lat != null ? Math.round(C.distM(g, p)) : null; toast(`✓ لۆکەیشن کار دەکات${d != null ? ` · ${d} مەتر لە ${g.n} (±${p.acc} م)` : ''}`); }
  watchPerm(); paint(true);
}
const geoCss = document.createElement('style');
geoCss.textContent = '.geo-card .row-bar{align-items:center}.geo-steps{margin:10px 0 0;padding-inline-start:20px;font-size:14px;line-height:1.7}.geo-steps li{margin:2px 0}.geo-steps bdi{display:inline-block;font-size:13px;background:var(--soft);border-radius:6px;padding:0 6px}';
document.head.appendChild(geoCss);
let punching = '';
async function punch(kind, date) {
  if (punching) return;
  const me = ME(); if (!me) return;
  const asOwner = !!Z.viewAs && Z.env === 'test' && Z.role === 'owner';   // trial copy: the owner can try the button for someone
  if (Z.viewAs && !asOwner) return;
  const u = asOwner ? {dev: localDevice()} : Z.u; if (!u) return toast('هەژمارەکەت هێشتا پەسەند نەکراوە', true);
  const dev = localDevice();
  if (!asOwner && u.dev && u.dev !== dev) {
    cref('alerts').add({k: 'dev', uid: Z.uid, emp: me, at: TS(), d: kind === 'in' ? 'هاتن' : 'ڕۆیشتن', seen: false}).catch(() => {});
    U.notify('own', me, `${nameOf(me)} هەوڵی دا لە مۆبایلێکی ترەوە ${kind === 'in' ? 'هاتن' : 'ڕۆیشتن'} تۆمار بکات`, {t: '⚠ مۆبایلی نەناسراو', link: '#s-home'});
    return toast('ئەم مۆبایلە مۆبایلی تۆمارکراوی تۆ نییە؛ بەڕێوەبەری کارگە ئاگادار کرایەوە', true);
  }
  punching = kind; paint(true);
  try {
    if (!asOwner && !u.dev) { await upd('users/' + Z.uid, {dev}); Z.u.dev = dev; }
    const d = date || today(), id = `${me}_${d}`, pl = (C.asg(E(me), d) || {}).pl || '', pn = C.placeOf(Z.set, pl).n;
    const rec = await stamp(pl);
    const w = kind === 'in' ? put('att/' + id, {emp: me, date: d, ci: rec}) : upd('att/' + id, {co: rec});
    w.catch(() => {});
    const t = C.bHM(Date.now());
    toast(`${kind === 'in' ? 'هاتنت' : 'ڕۆیشتنت'} تۆمار کرا · ${t}${navigator.onLine ? '' : ' · کە ئینتەرنێت گەڕایەوە دەنێردرێت'}`);
    if (navigator.onLine === false && !asOwner && !rec.x && !rec.nogps) U.notify('sup', me, `${nameOf(me)} ${kind === 'in' ? 'هاتنی' : 'ڕۆیشتنی'} بێ ئینتەرنێت تۆمار کرد (کاتی مۆبایل ${t})؛ سەیری بکە`, {t: 'ئامادەبوون', link: '#s-att'});
    if ((rec.x || rec.nogps) && !asOwner) U.notify('sup', me, `${nameOf(me)} ${kind === 'in' ? 'هاتنی' : 'ڕۆیشتنی'} ${rec.x ? `لە ${rec.dist} مەتر دوور لە ${pn}ەوە` : 'بێ شوێن (GPS)'} تۆمار کرد؛ پەسەندکردنی دەوێت`, {t: 'ئامادەبوون', link: '#s-att'});
    if (rec.x) setTimeout(() => toast(`⚠ ${rec.dist} مەتر دووریت لە ${pn}؛ سەرپەرشتیار پەسەندی دەکات`, true), 2700);
    else if (rec.nogps) setTimeout(() => toast('⚠ شوێنەکەت نەدۆزرایەوە؛ سەرپەرشتیار پەسەندی دەکات', true), 2700);
  } catch (e) { /* the write function already showed the reason */ }
  finally { punching = ''; paint(true); }
}
function punchHTML() {
  const me = ME(); if (!me || !E(me)) return '';
  const d = today(), i = infoOf(me, d) || {}, att = attOf(me, d);
  const y = C.addDays(d, -1), ya = attOf(me, y), yOpen = ya && ya.ci && !ya.co && ya.ci.t && Date.now() - ya.ci.t < 20 * 36e5;
  const a = A(me) || {}, sh = C.shiftOf(Z.set, a.sh);
  const hasIn = i.code === 'P', hasOut = hasIn && i.tout != null;
  const u = Z.u || {}, dev = localDevice(), devBad = !Z.viewAs && u.dev && u.dev !== dev;
  let btn;
  if (punching) btn = `<button class="bigbtn${punching === 'out' ? ' out' : ''}" disabled>…<small>شوێن دەپشکنرێت</small></button>`;
  else if (Z.viewAs && !(Z.env === 'test' && Z.role === 'owner')) btn = '<button class="bigbtn" disabled>هاتن<small>تەنها بینین</small></button>';
  else if (devBad) btn = '<button class="bigbtn" disabled>هاتن<small>مۆبایلی تر</small></button>';
  else if (yOpen && !hasIn) btn = `<button class="bigbtn out" data-a="punch:out:${y}">ڕۆیشتن<small>دەوامی دوێنێ</small></button>`;
  else if (!hasIn) btn = '<button class="bigbtn" data-a="punch:in">هاتن<small>دەستپێکردنی کار</small></button>';
  else if (!hasOut) btn = `<button class="bigbtn out" data-a="punch:out:${d}">ڕۆیشتن<small>کۆتایی کار</small></button>`;
  else btn = '<button class="bigbtn" disabled>✓<small>کاری ئەمڕۆ تەواو بوو</small></button>';
  let line = '';
  if (hasIn) line = i.rest ? 'کار لە ڕۆژی پشوو؛ وەک کاتی زیادە دەژمێردرێت' : i.lateU > 0 ? `<span class="short-txt">${i.lateU} خولەک دواکەوتیت</span>` : 'لە کاتی خۆیدا هاتیت';
  else if (i.code === 'L') line = `ئەمڕۆ لە ${esc(ltName(i.lv && i.lv.lt))}دایت`;
  else if (i.code === 'R') line = i.hol ? 'ئەمڕۆ پشووی فەرمییە' : 'ئەمڕۆ پشووە';
  const fl = flags(i).filter(x => x[1]);
  let note = '';
  if (devBad) note = `<div class="warnbox" style="margin:0">ئەم مۆبایلە مۆبایلی تۆمارکراوی تۆ نییە، بۆیە هاتن و ڕۆیشتن لێرەوە تۆمار ناکرێت. ${u.devReq === dev ? 'داوای گۆڕینت نارد؛ چاوەڕێی پەسەندکردن بە.' : '<button class="btn sm" data-a="devAsk">داواکردنی گۆڕین بۆ ئەم مۆبایلە</button>'}</div>`;
  else if (!Z.viewAs && !u.dev) note = '<p class="hint" style="margin:0">یەکەم «هاتن» ئەم مۆبایلە وەک مۆبایلی تۆ تۆمار دەکات؛ دواتر لە مۆبایلی تر ناکرێت.</p>';
  if (att && att._pend) note += '<p class="hint" style="margin:0">⏳ هێشتا نەگەیشتووە بە سێرڤەر؛ کە ئینتەرنێت هەبوو خۆی دەنێردرێت.</p>';
  return `<div class="punch"><div class="sub">${C.DAYS[C.dow(d)]} ${fmtD(d)} · ${esc(sh.n)} ${LTR(sh.s + '–' + sh.e)}</div><div class="clock">${LTR(C.bHM(Date.now()))}</div>${btn}
    <div class="times"><div><b>${hasIn ? hm(i.tin) : '–'}</b><span>هاتن</span></div><div><b>${hasOut ? hm(i.tout) : '–'}</b><span>ڕۆیشتن</span></div>${i.worked != null ? `<div><b>${LTR(C.hmTxt(i.worked))}</b><span>کۆی کار</span></div>` : ''}</div>
    ${line ? `<div class="sub">${line}</div>` : ''}${fl.length ? `<div class="chk2">${fl.map(([t, c]) => `<span class="tag ${c}">${esc(t)}</span>`).join('')}</div>` : ''}${note}</div>`;
}

/* ---------- team board ---------- */
const ORDER = {A: 0, W: 1, P: 2, L: 3, R: 4, '': 5};
function cardHTML(id, d) {
  const i = infoOf(id, d), s = statusOf(i), fl = flags(i), a = (i && i.a) || {};
  const can = Z.viewAs ? Z.role === 'owner' : leads(id);
  const act = [];
  if (can && i) {
    if (i.xIn) act.push(`<button class="btn sm pri" data-a="okx:ci:${id}:${d}:1">${i.locIn ? 'قبووڵکردنی هاتن' : 'قبووڵکردنی کاتی مۆبایل'}</button><button class="btn sm" data-a="okx:ci:${id}:${d}:0">ڕەتکردنەوە</button>`);
    if (i.xOut) act.push(`<button class="btn sm pri" data-a="okx:co:${id}:${d}:1">${i.locOut ? 'قبووڵکردنی ڕۆیشتن' : 'قبووڵکردنی کاتی مۆبایل'}</button><button class="btn sm" data-a="okx:co:${id}:${d}:0">ڕەتکردنەوە</button>`);
    if (i.forgot) act.push(`<button class="btn sm pri" data-a="setTime:co:${id}:${d}">نووسینی کاتی ڕۆیشتن</button>`);
    if ((i.code === 'A' || i.code === 'W' || (i.code === '' && d <= today() && i.a)) && d <= today()) act.push(`<button class="btn sm" data-a="setTime:ci:${id}:${d}">تۆمارکردنی هاتن</button>`);
    if (i.code === 'P' && i.tout == null && !i.forgot && d === today()) act.push(`<button class="btn sm" data-a="setTime:co:${id}:${d}">تۆمارکردنی ڕۆیشتن</button>`);
  }
  return `<div class="tmc" style="--c:var(--${s.c})"><div class="t1"><b>${esc(nameOf(id))}</b>${pill(s.t, s.c)}</div>
    <div class="t2">${esc(posN(a.p))} · ${esc(shN(a.sh))}</div>
    ${i && i.code === 'P' ? `<div class="t2">هاتن ${hm(i.tin)} · ڕۆیشتن ${hm(i.tout)}${i.worked != null ? ` · کار ${LTR(C.hmTxt(i.worked))}` : ''}${i.diff ? ` · <span class="${i.diff < 0 ? 'short-txt' : ''}">${LTR(C.hmTxt(i.diff, true))}</span>` : ''}</div>` : ''}
    ${fl.length ? `<div class="chk2">${fl.map(([t, c]) => `<span class="tag ${c}">${esc(t)}</span>`).join('')}</div>` : ''}
    <div class="acts">${act.join('')}<button class="btn sm" data-a="attDay:${id}:${d}">وردەکاری</button></div></div>`;
}
function boardHTML(ids, d) {
  const L = ids.map(id => ({id, i: infoOf(id, d)})).filter(x => x.i && x.i.a);
  if (!L.length) return empty('هیچ کەسێک نییە.');
  L.sort((a, b) => (needsAction(b.i) - needsAction(a.i)) || (ORDER[a.i.code] - ORDER[b.i.code]) || nameOf(a.id).localeCompare(nameOf(b.id), 'ckb'));
  return `<div class="team">${L.map(x => cardHTML(x.id, d)).join('')}</div>`;
}
function countsOf(ids, d) {
  const c = {P: 0, late: 0, L: 0, A: 0, W: 0, R: 0, x: 0, forgot: 0, in: 0, total: 0};
  for (const id of ids) {
    const i = infoOf(id, d); if (!i || !i.a) continue;
    if (i.code === 'R' && !i.a) continue;
    c.total++;
    if (i.code === 'P') { c.P++; if (i.lateU > 0) c.late++; if (i.xIn || i.xOut) c.x++; if (i.forgot) c.forgot++; if (i.tout == null) c.in++; }
    else if (c[i.code] != null) c[i.code]++;
  }
  return c;
}
const stat = (n, l, c, act) => `<button class="stat" style="--c:var(--${c})" ${act ? `data-a="${act}"` : 'tabindex="-1"'}><b>${n}</b><span>${esc(l)}</span></button>`;

/* ---------- month grid ---------- */
function gridHTML(ids, m) {
  const days = C.monthDays(m), t = today();
  if (!monthReady(m)) { needMonth(m); return '<p class="hint">داتای ئەم مانگە دەهێنرێت…</p>'; }
  const rows = ids.filter(id => E(id) && days.some(d => C.asg(E(id), d)));
  if (!rows.length) return empty('هیچ کەسێک لەم مانگەدا نییە.');
  const perDay = days.map(() => 0);
  const body = rows.map(id => {
    const tot = {P: 0, L: 0, R: 0, A: 0, work: 0, plus: 0, minus: 0};
    const cells = days.map((d, k) => {
      const i = infoOf(id, d);
      if (!i || !i.a) return `<td class="c${C.isRest(Z.set, d) ? ' we' : ''}"></td>`;
      if (i.code === 'P' || i.code === 'L' || i.code === 'R' || i.code === 'A') tot[i.code]++;
      if (i.code === 'P') { perDay[k]++; const x = C.dayTotals(i); tot.work += x.work; tot.plus += x.plus; tot.minus += x.minus; }
      const cls = ['c', i.code, C.isRest(Z.set, d) ? 'we' : '', i.code === 'P' && i.lateU > 0 ? 'late' : '', needsAction(i) ? 'flag' : ''].filter(Boolean).join(' ');
      const tip = `${nameOf(id)} · ${fmtD(d)} · ${statusOf(i).t}${i.code === 'P' ? ` · ${C.minHM(i.tin)}–${i.tout != null ? C.minHM(i.tout) : '?'}` : ''}`;
      return `<td class="${cls}" data-a="attDay:${id}:${d}" title="${esc(tip)}">${C.CODE[i.code] || ''}</td>`;
    }).join('');
    const net = tot.plus - tot.minus;
    return `<tr><td>${esc(nameOf(id))}</td>${cells}<td class="tot">${tot.P}</td><td class="tot">${tot.L}</td><td class="tot">${tot.R}</td><td class="tot${tot.A ? ' A' : ''}">${tot.A}</td><td class="tot">${LTR(C.hmTxt(tot.work))}</td><td class="tot${net < 0 ? ' A' : ''}">${LTR(C.hmTxt(net, true))}</td></tr>`;
  }).join('');
  const head = `<tr><th>کارمەند</th>${days.map(d => `<th class="${C.isRest(Z.set, d) ? 'we' : ''}${d === t ? ' tdy' : ''}">${+d.slice(8)}<br>${DAY_S[C.dow(d)]}</th>`).join('')}<th>ئامادە</th><th>مۆڵەت</th><th>پشوو</th><th>نەهاتوو</th><th>کۆی کار</th><th>زیادە/کەم</th></tr>`;
  const foot = `<tr><td>ئامادەبووان</td>${perDay.map((n, k) => `<td class="tot${C.isRest(Z.set, days[k]) ? ' we' : ''}">${days[k] <= t && n ? n : ''}</td>`).join('')}<td colspan="6"></td></tr>`;
  return `<div class="mgwrap"><table class="mg"><thead>${head}</thead><tbody>${body}${foot}</tbody></table></div>
    <div class="legend2"><span>√ ئامادە</span><span>ز مۆڵەت</span><span>پ پشوو</span><span>X نەهاتوو بێ مۆڵەت</span><span>… هێشتا نەهاتووە</span><span style="background:color-mix(in srgb,var(--partial) 18%,transparent);padding:0 6px;border-radius:4px">دواکەوتن</span><span style="background:color-mix(in srgb,var(--closed) 22%,transparent);padding:0 6px;border-radius:4px">پێویستی بە بڕیارە</span><span>«زیادە/کەم» تەنها ئۆڤەرتایمی پەسەندکراو دەژمێرێت</span></div>`;
}

/* ---------- views ---------- */
function viewAtt() {
  const r = R();
  if (r === 'emp') return myAttHTML();
  const ids = isBoss() ? people().map(e => e.id) : team();
  const t = curTab('att', 'day');
  let h = `<div class="shead"><h2>${isSup() ? 'تیمەکەم' : 'ئامادەبوون'}</h2>${t === 'day' ? `<div class="tools"><button class="btn" data-a="repGo:daily">چاپ / PDF</button><button class="btn" data-a="attWa">کۆپی بۆ واتسئاپ</button></div>` : t === 'month' ? `<div class="tools">${isOwn() && (!Z.viewAs || Z.env === 'test') ? '<button class="btn pri" data-a="bulkAtt">پڕکردنەوەی ڕۆژانی پێشوو</button>' : ''}<button class="btn" data-a="repGo:month">چاپ / Excel</button></div>` : ''}</div>`;
  h += tabs('att', [['day', 'ڕۆژانە'], ['month', 'مانگانە'], ...(isBoss() ? [['fixes', 'گۆڕانکارییەکان']] : []), ...(ME() ? [['mine', 'ئامادەبوونی خۆم']] : [])]);
  if (t === 'day') {
    const d = dayOf('att'); needMonth(d.slice(0, 7));
    const c = countsOf(ids, d);
    h += `<div class="row-bar">${dayNav('att', d)}</div><div class="stats">${stat(c.P, 'ئامادە', 'done')}${stat(c.late, 'دواکەوتوو', 'partial')}${stat(c.L, 'لە مۆڵەتدا', 'prep')}${stat(c.A + c.W, d === today() ? 'نەهاتووە' : 'نەهاتوو', 'cancel')}${stat(c.x + c.forgot, 'پێویستی بە بڕیارە', 'closed')}</div>`;
    if (isBoss()) {
      const groups = new Map();
      for (const id of ids) { const a = A(id, d) || A(id) || {}; const k = a.d || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(id); }
      for (const dp of Z.set.depts) { const g = groups.get(dp.id); if (!g || !g.length) continue; const cc = countsOf(g, d); h += `<h2>${esc(dp.n)} <small>${cc.P} لە ${cc.total} ئامادە</small></h2>` + boardHTML(g, d); }
      const rest = [...groups.entries()].filter(([k]) => !Z.set.depts.some(x => x.id === k)).flatMap(([, v]) => v);
      if (rest.length) h += '<h2>بێ بەش</h2>' + boardHTML(rest, d);
    } else h += boardHTML(ids, d);
  } else if (t === 'month') { const m = monOf('att'); h += `<div class="row-bar">${monthNav('att', m)}</div>` + gridHTML(ids, m); }
  else if (t === 'fixes') h += fixesHTML(ids);
  else if (t === 'mine') h += myAttHTML(true);
  return h;
}
function myAttHTML(inner) {
  const me = ME(); if (!me) return empty('هەژمارەکەت بە کارمەندێک نەبەستراوەتەوە.');
  const m = monOf('my'); needMonth(m);
  const days = C.monthDays(m).filter(d => d <= today());
  let h = inner ? '' : '<div class="shead"><h2>ئامادەبوونی من</h2></div>';
  h += `<div class="row-bar">${monthNav('my', m)}</div>`;
  if (!monthReady(m)) return h + '<p class="hint">دەهێنرێت…</p>';
  const L = days.map(d => ({d, i: infoOf(me, d)})).filter(x => x.i && x.i.a);
  const n = k => L.filter(x => x.i.code === k).length, late = L.filter(x => x.i.code === 'P' && x.i.lateU > 0).length;
  let work = 0, plus = 0, minus = 0; L.forEach(x => { const t = C.dayTotals(x.i); work += t.work; plus += t.plus; minus += t.minus; });
  h += `<div class="stats">${stat(n('P'), 'ڕۆژی ئامادە', 'done')}${stat(late, 'دواکەوتن', 'partial')}${stat(n('L'), 'مۆڵەت', 'prep')}${stat(n('A'), 'نەهاتوو', 'cancel')}${stat(LTR(C.hmTxt(work)), 'کۆی کاتژمێری کار', 'g')}${stat(LTR(C.hmTxt(plus - minus, true)), 'زیادە/کەم', plus - minus < 0 ? 'cancel' : 'g')}</div>`;
  h += `<div class="scroll"><table class="tbl stack"><thead><tr><th>ڕۆژ</th><th>هاتن</th><th>ڕۆیشتن</th><th>کار</th><th>دۆخ</th></tr></thead><tbody>${L.slice().reverse().map(({d, i}) => { const s = statusOf(i); return `<tr><td>${C.DAYS[C.dow(d)]} ${fmtD(d)}</td><td class="n">${i.code === 'P' ? hm(i.tin) : '–'}</td><td class="n">${i.code === 'P' ? hm(i.tout) : '–'}</td><td class="n">${i.worked != null ? LTR(C.hmTxt(i.worked)) : '–'}</td><td>${pill(s.t, s.c)} ${flags(i).filter(f => f[1]).map(f => `<span class="tag ${f[1]}">${esc(f[0])}</span>`).join(' ')}</td></tr>`; }).join('')}</tbody></table></div>`;
  return h;
}
function fixesHTML(ids) {
  const m = monOf('fix'); needMonth(m);
  const M = Z.attM[m]; if (!M) return `<div class="row-bar">${monthNav('fix', m)}</div><p class="hint">دەهێنرێت…</p>`;
  const L = [];
  for (const a of M.values()) for (const f of a.fix || []) L.push({a, f});
  L.sort((x, y) => y.f.at.localeCompare(x.f.at));
  return `<div class="row-bar">${monthNav('fix', m)}</div><p class="hint">هەموو دەستکارییەکی کاتی هاتن و ڕۆیشتن: کێ، کەی، کاتی پێشوو و کاتی نوێ.</p>${L.length ? `<div class="scroll"><table class="tbl stack"><thead><tr><th>کەی</th><th>کێ</th><th>کارمەند و ڕۆژ</th><th>گۆڕانکاری</th><th>هۆکار</th></tr></thead><tbody>${L.map(({a, f}) => `<tr><td class="n">${fmtD(f.at.slice(0, 10))} ${LTR(new Date(f.at).toLocaleTimeString('en-GB', {timeZone: 'Asia/Baghdad', hour: '2-digit', minute: '2-digit'}))}</td><td>${esc(whoName(f.by))}</td><td>${esc(nameOf(a.emp))}<br><small>${fmtD(a.date)}</small></td><td>${f.f === 'ci' ? 'هاتن' : f.f === 'co' ? 'ڕۆیشتن' : esc(f.f)}: ${f.o ? LTR(f.o) : '–'} ← ${LTR(f.v || '–')}</td><td>${esc(f.why || '')}</td></tr>`).join('')}</tbody></table></div>` : empty('لەم مانگەدا هیچ دەستکارییەک نەکراوە.')}`;
}
function whoName(uid) { if (uid === Z.uid) return 'تۆ'; const u = Z.users.get(uid); if (u) return u.n || nameOf(u.emp); if (Z.u && uid === Z.uid) return 'تۆ'; const e = [...Z.emps.values()].find(x => x.uid === uid); return e ? e.n : (Z.role === 'owner' ? '—' : 'بەڕێوەبەری کارگە'); }

/* ---------- one day of one person ---------- */
function openDay(id, d) {
  const i = infoOf(id, d), att = attOf(id, d), s = statusOf(i);
  if (!i) return;
  const can = Z.viewAs ? Z.role === 'owner' : leads(id);
  const src = x => !x ? '' : x.sv ? 'سەرپەرشتیار تۆماری کرد' : x.nogps ? 'بێ شوێن (GPS نەدۆزرایەوە)' : x.dist != null ? `${x.dist} مەتر لە ${esc(C.placeOf(Z.set, (C.asg(E(id), d) || {}).pl).n)} (±${x.acc || '?'})${x.x ? ' · دەرەوەی بازنە' : ''}` : 'مۆبایل';
  const late = x => C.delayed(x) ? ` · بێ ئینتەرنێت: کاتی مۆبایل ${C.bHM(x.c)}، گەیشتە سێرڤەر ${C.bHM(x.t)}` : '';
  let body = kv([['ڕۆژ', `${C.DAYS[C.dow(d)]} ${fmtD(d)}`], ['دەوام', esc(shN((i.a || {}).sh))], ['دۆخ', pill(s.t, s.c)],
    ['هاتن', i.code === 'P' ? `${hm(i.tin)}<br><small>${esc(src(att && att.ci) + late(att && att.ci))}</small>` : '–'], ['ڕۆیشتن', i.code === 'P' && i.tout != null ? `${hm(i.tout)}<br><small>${esc(src(att && att.co) + late(att && att.co))}</small>` : '–'],
    ['کۆی کار', i.worked != null ? LTR(C.hmTxt(i.worked)) : '–'], ['زیادە/کەم', i.diff != null ? `${LTR(C.hmTxt(i.diff, true))}${i.diff > 0 ? `<br><small>${i.otOk ? 'ئۆڤەرتایمی پەسەندکراو: ' + C.hmTxt(i.otOk) : 'وەک ئۆڤەرتایم پەسەند نەکراوە'}</small>` : ''}` : '–'],
    i.hourly ? ['مۆڵەتی کاتژمێری', LTR(C.hmTxt(i.hourly))] : null]);
  const fl = flags(i); if (fl.length) body += `<div class="chk2" style="margin:8px 0">${fl.map(([t, c]) => `<span class="tag ${c}">${esc(t)}</span>`).join('')}</div>`;
  if (att && att.ci && att.ci.lat != null) body += `<p class="hint"><a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${att.ci.lat},${att.ci.lng}">شوێنی هاتن لەسەر نەخشە</a>${att.co && att.co.lat != null ? ` · <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=${att.co.lat},${att.co.lng}">شوێنی ڕۆیشتن</a>` : ''}</p>`;
  if (att && att.fix && att.fix.length) body += `<h4>مێژووی دەستکاری</h4><ul class="hist">${att.fix.slice().reverse().map(f => `<li>${f.f === 'ci' ? 'هاتن' : 'ڕۆیشتن'}: ${f.o ? LTR(f.o) : '–'} ← ${LTR(f.v)}<br><small>${esc(whoName(f.by))} · ${fmtD(f.at.slice(0, 10))}${f.why ? ' · ' + esc(f.why) : ''}</small></li>`).join('')}</ul>`;
  const b = [];
  if (can && d <= today()) {
    b.push(`<button class="btn pri" data-a="editAtt:${id}:${d}">گۆڕینی کاتەکان</button>`);
    if (i.xIn) b.push(`<button class="btn" data-a="okx:ci:${id}:${d}:1">قبووڵکردنی هاتن</button>`);
    if (i.xOut) b.push(`<button class="btn" data-a="okx:co:${id}:${d}:1">قبووڵکردنی ڕۆیشتن</button>`);
  }
  if (isOwn() && !Z.viewAs && i.code === 'P' && i.diff > 0) b.push(`<button class="btn" data-a="otOk:${id}:${d}">پەسەندکردنی ئۆڤەرتایم</button>`);
  if (isOwn() && !Z.viewAs && att) b.push(`<button class="btn warn" data-a="attDel:${id}:${d}">سڕینەوەی تۆمار</button>`);
  b.push('<button class="btn" data-close>داخستن</button>');
  openView(`att:${id}:${d}`, `${nameOf(id)} · ${fmtD(d)}`, body, b.join(''));
}
async function writeTimes(id, d, ch, why) {
  const att = attOf(id, d), path = `att/${id}_${d}`;
  const fix = [...((att && att.fix) || [])];
  const now = isoNow();
  for (const [f, v] of Object.entries(ch)) { const old = att && att[f] ? (att[f].m || (att[f].t ? C.bHM(att[f].t) : null)) : null; if (old === v) continue; fix.push({by: Z.uid, at: now, f, o: old, v, why}); }
  if (!att) { const doc = {emp: id, date: d, fix: fix.slice(-40)}; for (const [f, v] of Object.entries(ch)) doc[f] = {m: v, sv: true, by: Z.uid}; await put(path, doc); }
  else { const u2 = {fix: fix.slice(-40)}; for (const [f, v] of Object.entries(ch)) { if (att[f]) { u2[f + '.m'] = v; u2[f + '.sv'] = true; u2[f + '.mby'] = Z.uid; } else u2[f] = {m: v, sv: true, by: Z.uid}; } await upd(path, u2); }
}
async function setTime(f, id, d) {
  const i = infoOf(id, d) || {}, sh = i.sh || C.shiftOf(Z.set, (A(id, d) || {}).sh);
  const cur = f === 'ci' ? i.tin : i.tout;
  const def = cur != null ? C.minHM(cur) : d === today() && !(f === 'co' && i.forgot) ? C.bHM(Date.now()) : (f === 'ci' ? sh.s : sh.e);
  const r = await ask(f === 'ci' ? `تۆمارکردنی هاتنی ${nameOf(id)}` : `کاتی ڕۆیشتنی ${nameOf(id)}`, `<p class="hint">${C.DAYS[C.dow(d)]} ${fmtD(d)}${f === 'ci' ? ' · بۆ کەسێک کە مۆبایلی نییە یان نەیتوانی تۆمار بکات. لە تۆمارەکەدا دەنووسرێت «سەرپەرشتیار تۆماری کرد».' : ''}</p><div class="fld"><label for="mT">کات</label><input type="time" id="mT" value="${def}"></div><div class="fld"><label for="mW">هۆکار</label><input id="mW" placeholder="${f === 'co' ? 'بۆ نموونە: لەبیری چوو ڕۆیشتن تۆمار بکات' : 'بۆ نموونە: مۆبایلی پێ نییە'}"></div>`, 'پاشەکەوتکردن', {collect: m => { const t = $('#mT', m).value; if (!t) { toast('کات بنووسە', true); return false; } return {t, why: $('#mW', m).value.trim()}; }});
  if (!r) return;
  try { await writeTimes(id, d, {[f]: r.t}, r.why || (f === 'co' ? 'ڕۆیشتن تۆمار نەکرابوو' : 'سەرپەرشتیار تۆماری کرد')); toast('پاشەکەوت کرا'); } catch (e) {}
}
function editAtt(id, d) {
  const i = infoOf(id, d) || {};
  openForm(`attedit:${id}:${d}`, `گۆڕینی کاتەکانی ${nameOf(id)}`, `<p class="hint">${C.DAYS[C.dow(d)]} ${fmtD(d)} · هەموو گۆڕانکارییەک بە کاتی پێشوو و ناوی تۆوە تۆمار دەکرێت.</p>
    <div class="grid3"><div class="fld"><label for="aIn">هاتن</label><input type="time" id="aIn" value="${i.tin != null ? C.minHM(i.tin) : ''}"></div><div class="fld"><label for="aOut">ڕۆیشتن</label><input type="time" id="aOut" value="${i.tout != null ? C.minHM(i.tout) : ''}"></div></div>
    <div class="fld"><label for="aWhy">هۆکار (پێویستە)</label><input id="aWhy" placeholder="بۆ نموونە: مۆبایلەکەی کوژابووەوە"></div>`, `<button class="btn pri" data-a="editAttSave:${id}:${d}">پاشەکەوتکردن</button><button class="btn" data-close>پاشگەزبوونەوە</button>`);
}
async function editAttSave(id, d) {
  const why = $('#aWhy').value.trim(); if (!why) return toast('هۆکارەکە بنووسە', true);
  const i = infoOf(id, d) || {}, ch = {};
  const vi = $('#aIn').value, vo = $('#aOut').value;
  if (vi && vi !== (i.tin != null ? C.minHM(i.tin) : '')) ch.ci = vi;
  if (vo && vo !== (i.tout != null ? C.minHM(i.tout) : '')) ch.co = vo;
  if (!Object.keys(ch).length) return toast('هیچ گۆڕانکارییەک نییە');
  if (!vi && !(i.tin != null)) return toast('کاتی هاتن بنووسە', true);
  try { await writeTimes(id, d, ch, why); toast('پاشەکەوت کرا'); closeDr(); } catch (e) {}
}
/* ---------- the owner fills past days at once: the days before the app, or days kept on the paper sheet.
   Only days with no record are filled; rest days, official holidays and approved leaves are skipped. Every day can be
   changed afterwards with «گۆڕینی کاتەکان» or removed with «سڕینەوەی تۆمار»; each one carries the reason in its log. */
function bulkRange() {
  const f = ($('#bfF') || {}).value, t = ($('#bfT') || {}).value, y = C.addDays(today(), -1);
  if (!f || !t) return {err: 'بەرواری دەستپێک و کۆتایی بنووسە'};
  if (f > t) return {err: 'بەرواری دەستپێک دەبێت پێش کۆتایی بێت'};
  if (t > y) return {err: 'تەنها ڕۆژانی ڕابردوو پڕ دەکرێنەوە'};
  const days = []; for (let d = f; d <= t && days.length < 62; d = C.addDays(d, 1)) days.push(d);
  return {days, months: [...new Set(days.map(d => d.slice(0, 7)))]};
}
function bulkPlan() {
  const r = bulkRange(); if (r.err) return r;
  r.months.forEach(m => needMonth(m));
  if (!r.months.every(m => monthReady(m))) return {wait: true};
  const fixed = ($('#bfM') || {}).value === 'fx';
  const fi = ($('#bfI') || {}).value, fo = ($('#bfO') || {}).value;
  if (fixed && (!fi || !fo)) return {err: 'کاتی هاتن و ڕۆیشتن بنووسە'};
  const ids = [...document.querySelectorAll('#bfBox .bfE:checked')].map(x => x.value);
  const list = [], who = new Set();
  for (const d of r.days) for (const id of ids) {
    const i = infoOf(id, d); if (!i || !i.a || attOf(id, d)) continue;   // not in service yet, or a record exists
    if (i.rest || i.code === 'L' || i.code === 'P') continue;             // rest day, holiday, approved leave
    const sh = i.sh || C.shiftOf(Z.set, i.a.sh);
    list.push([id, d, fixed ? fi : sh.s, fixed ? fo : sh.e]); who.add(id);
  }
  return {list, people: who.size, days: r.days.length};
}
function bfSum() {
  const box = $('#bfSum'); if (!box) return;
  const p = bulkPlan();
  box.innerHTML = p.err ? `<span class="short-txt">${esc(p.err)}</span>` : p.wait ? 'تۆمارەکانی ئەو مانگە دەهێنرێن…'
    : `${num(p.list.length)} ڕۆژی کار بۆ ${num(p.people)} کارمەند پڕ دەکرێتەوە.`;
  return p;
}
function bulkForm() {
  if (!isOwn()) return;
  const y = C.addDays(today(), -1), st = (Z.set.leave && Z.set.leave.start) || today().slice(0, 8) + '01';
  const from = st < y ? (st > C.addDays(y, -45) ? st : C.addDays(y, -30)) : y;
  const ids = people().map(e => e.id);
  openForm('attbulk', 'پڕکردنەوەی ڕۆژانی پێشوو', `<div id="bfBox">
    <p class="hint">بۆ ئەو ڕۆژانەی پێش دەستپێکردنی ئەپەکە، یان ئەو ڕۆژانەی بە کاغەز تۆمار کراون. تەنها ڕۆژانی بێ تۆمار پڕ دەکرێنەوە؛ پشوو، پشووی فەرمی و مۆڵەتی پەسەندکراو تێپەڕ دەکرێن. دواتر هەر ڕۆژێک لە «وردەکاری» دەگۆڕدرێت یان دەسڕدرێتەوە.</p>
    <div class="grid3"><div class="fld"><label for="bfF">لە بەروار</label><input type="date" id="bfF" value="${from}" max="${y}"></div><div class="fld"><label for="bfT">تا بەروار</label><input type="date" id="bfT" value="${y}" max="${y}"></div></div>
    <div class="fld"><label for="bfM">کاتی هاتن و ڕۆیشتن</label><select id="bfM"><option value="sh">بەپێی دەوامی هەر کارمەندێک</option><option value="fx">هەمان کات بۆ هەمووان</option></select></div>
    <div class="grid3" id="bfTimes" hidden><div class="fld"><label for="bfI">هاتن</label><input type="time" id="bfI" value="08:00"></div><div class="fld"><label for="bfO">ڕۆیشتن</label><input type="time" id="bfO" value="17:00"></div></div>
    <div class="fld"><label>کارمەندان · <button type="button" class="btn sm" data-a="bfAll:1">هەمووی</button> <button type="button" class="btn sm" data-a="bfAll:0">هیچ</button></label>
      <div class="bfgrid">${ids.map(id => `<label class="chk"><input type="checkbox" class="bfE" value="${id}" ${(A(id) || {}).oc ? '' : 'checked'}> ${esc(nameOf(id))}</label>`).join('')}</div></div>
    <div class="fld"><label for="bfW">هۆکار (پێویستە)</label><input id="bfW" value="پێش دەستپێکردنی ئەپەکە · لە کاغەزی ئامادەبوون"></div>
    <div class="infobox" id="bfSum">…</div></div>`,
    '<button class="btn pri" data-a="bulkAttSave">پڕکردنەوە</button><button class="btn" data-close>داخستن</button>');
  const box = $('#bfBox'); if (box) box.oninput = box.onchange = () => { const t = $('#bfTimes'); if (t) t.hidden = $('#bfM').value !== 'fx'; bfSum(); };
  const tick = n => { const p = bfSum(); if (p && p.wait && n < 40 && $('#bfBox')) setTimeout(() => tick(n + 1), 500); };
  tick(0);
}
async function bulkSave() {
  const p = bulkPlan();
  if (p.err) return toast(p.err, true);
  if (p.wait) return toast('تۆمارەکانی ئەو مانگە هێشتا دەهێنرێن؛ کەمێکی تر', true);
  if (!p.list.length) return toast('هیچ ڕۆژێکی بێ تۆمار نییە بۆ پڕکردنەوە');
  const why = ($('#bfW').value || '').trim(); if (!why) return toast('هۆکارەکە بنووسە', true);
  const ok = await ask('پڕکردنەوەی ڕۆژانی پێشوو', `<p>${num(p.list.length)} ڕۆژی کار بۆ ${num(p.people)} کارمەند دادەنرێت، بە کاتی هاتن و ڕۆیشتنەوە.</p><p class="hint">هۆکار: ${esc(why)}. دواتر هەر ڕۆژێک دەگۆڕدرێت یان دەسڕدرێتەوە.</p>`, 'پڕکردنەوە');
  if (!ok) return;
  const now = isoNow(); let n = 0;
  try {
    for (let k = 0; k < p.list.length; k += 25) {
      await Promise.all(p.list.slice(k, k + 25).map(([id, d, s, e]) => put(`att/${id}_${d}`, {emp: id, date: d,
        ci: {m: s, sv: true, by: Z.uid}, co: {m: e, sv: true, by: Z.uid},
        fix: [{by: Z.uid, at: now, f: 'ci', o: null, v: s, why}, {by: Z.uid, at: now, f: 'co', o: null, v: e, why}]}).then(() => { n++; })));
    }
    toast(`${num(n)} ڕۆژ پڕ کرایەوە`); closeDr();
  } catch (e) { toast(`${num(n)} ڕۆژ پڕ کرایەوە؛ ئەوانی تر نەکران`, true); }
}
async function okx(f, id, d, ok) {
  const k = f === 'ci' ? 'okCi' : 'okCo';
  try { await upd(`att/${id}_${d}`, {[k]: {ok: ok === '1', by: Z.uid, at: isoNow()}}); toast(ok === '1' ? 'قبووڵ کرا' : 'ڕەتکرایەوە'); } catch (e) {}
}
async function otOk(id, d) {
  const i = infoOf(id, d); if (!i || !(i.diff > 0)) return;
  const r = await ask('پەسەندکردنی ئۆڤەرتایم', `<p class="hint">${nameOf(id)} · ${fmtD(d)} · کاتی زیادە: ${C.hmTxt(i.diff)}. ئۆڤەرتایم تەنها کاتێک دەژمێردرێت کە پەسەند کرابێت.</p><div class="fld"><label for="mM">چەند خولەک پەسەند دەکەیت</label><input id="mM" inputmode="numeric" value="${i.diff}"></div>`, 'پەسەندکردن', {collect: m => Math.max(0, Math.round(num($('#mM', m).value)))});
  if (r == null || r === false) return;
  try { await upd(`att/${id}_${d}`, {ot: {min: r, by: Z.uid, at: isoNow()}}); toast('پەسەند کرا'); closeDr(); } catch (e) {}
}
async function attDel(id, d) {
  const ok = await ask('سڕینەوەی تۆماری ئامادەبوون؟', `<p>${nameOf(id)} · ${fmtD(d)}. ئەگەر بە هەڵە تۆمار کرابێت.</p>`, 'سڕینەوە', {cls: 'warn'}); if (!ok) return;
  try { await del(`att/${id}_${d}`); toast('سڕایەوە'); closeDr(); } catch (e) {}
}
function waText() {
  const d = dayOf('att'), ids = isBoss() ? people().map(e => e.id) : team();
  const L = ids.map(id => ({id, i: infoOf(id, d)})).filter(x => x.i && x.i.a);
  const c = countsOf(ids, d);
  const names = k => L.filter(x => k(x.i)).map(x => nameOf(x.id));
  const late = L.filter(x => x.i.code === 'P' && x.i.lateU > 0).map(x => `${nameOf(x.id)} (${x.i.lateU} خولەک)`);
  const lv = L.filter(x => x.i.code === 'L').map(x => `${nameOf(x.id)} (${ltName(x.i.lv && x.i.lv.lt)})`);
  return [`ئامادەبوونی ${C.DAYS[C.dow(d)]} ${fmtD(d)} – خۆماڵی کەژ`, '', `ئەمڕۆ ئامادە ${c.P} لە ${c.total - c.R}`,
    lv.length ? `مۆڵەت: ${lv.join('، ')}` : 'مۆڵەت: –', late.length ? `دواکەوتن: ${late.join('، ')}` : 'دواکەوتن: –',
    names(i => i.code === 'A' || i.code === 'W').length ? `نەهاتوو: ${names(i => i.code === 'A' || i.code === 'W').join('، ')}` : '',
    names(i => i.forgot).length ? `ڕۆیشتن تۆمار نەکراوە: ${names(i => i.forgot).join('، ')}` : ''].filter((l, k, a) => l !== '' || a[k - 1] !== '').join('\n');
}

/* ---------- home blocks ---------- */
function bossHome() {
  if (!isBoss()) return '';
  const d = today(), ids = people().map(e => e.id); needMonth(d.slice(0, 7));
  if (!monthReady(d.slice(0, 7))) return '<p class="hint">داتای ئەمڕۆ دەهێنرێت…</p>';
  const c = countsOf(ids, d);
  let h = `<div class="shead"><h2>ئێستا کێ لێرەیە <small>${C.DAYS[C.dow(d)]} ${fmtD(d)} · ${LTR(C.bHM(Date.now()))}</small></h2><div class="tools"><button class="btn" data-a="go:att:day">تەختەی ئەمڕۆ</button></div></div>`;
  h += `<div class="stats">${stat(c.in, 'ئێستا لە کاردان', 'done', 'go:att:day')}${stat(c.P, 'ئەمڕۆ هاتوون', 'g', 'go:att:day')}${stat(c.late, 'دواکەوتوو', 'partial', 'go:att:day')}${stat(c.L, 'لە مۆڵەتدا', 'prep', 'go:att:day')}${stat(c.A + c.W, 'نەهاتووە', 'cancel', 'go:att:day')}${stat(c.x + c.forgot, 'پێویستی بە بڕیارە', 'closed', 'go:att:day')}</div>`;
  const rows = [];
  for (const dp of Z.set.depts) {
    const g = ids.filter(id => (A(id) || {}).d === dp.id); if (!g.length) continue;
    const cc = countsOf(g, d), exp = cc.total - cc.R - cc.L - (people().filter(e => g.includes(e.id) && (A(e.id) || {}).oc && !(infoOf(e.id, d) || {}).code).length);
    const short = exp > 0 && cc.P < exp && (cc.A + cc.W) >= Math.max(1, Math.ceil(exp / 2));
    const lvN = cc.L;
    rows.push(`<tr><td>${esc(dp.n)}</td><td class="n">${cc.P} / ${cc.total}</td><td>${g.map(id => { const i = infoOf(id, d) || {}; const s = statusOf(i); return `<span class="tag ${s.c === 'done' ? 'g' : s.c === 'cancel' ? 'r' : s.c === 'partial' ? 'w' : ''}" title="${esc(s.t)}">${esc(nameOf(id))}</span>`; }).join(' ')}</td><td>${short ? '<span class="tag r">بەشەکە کەمە</span>' : lvN > 1 ? `<span class="tag w">${lvN} کەس لە مۆڵەتدان</span>` : ''}</td></tr>`);
  }
  h += `<div class="box"><h3>بەپێی بەش</h3><div class="scroll"><table class="tbl stack"><thead><tr><th>بەش</th><th>ئامادە</th><th>کارمەندان</th><th></th></tr></thead><tbody>${rows.join('')}</tbody></table></div><div class="legend2"><span><span class="tag g">ناو</span> ئامادە</span><span><span class="tag w">ناو</span> دواکەوتوو / هێشتا نەهاتووە</span><span><span class="tag r">ناو</span> نەهاتوو</span><span><span class="tag">ناو</span> مۆڵەت یان پشوو</span></div></div>`;
  return h;
}
function supHome() {
  if (!isSup()) return '';
  const d = today(), ids = team(); if (!ids.length) return '';
  const c = countsOf(ids, d);
  const act = ids.filter(id => needsAction(infoOf(id, d)));
  return `<div class="shead"><h2>تیمەکەم ئێستا <small>${c.P} لە ${c.total} ئامادە</small></h2><div class="tools"><button class="btn" data-a="go:att:day">هەموو تیمەکە</button></div></div>
    <div class="stats">${stat(c.in, 'ئێستا لە کاردان', 'done', 'go:att:day')}${stat(c.late, 'دواکەوتوو', 'partial', 'go:att:day')}${stat(c.L, 'لە مۆڵەتدا', 'prep', 'go:att:day')}${stat(c.A + c.W, 'نەهاتووە', 'cancel', 'go:att:day')}</div>
    ${act.length ? `<h2>پێویستی بە بڕیاری تۆیە</h2><div class="team">${act.map(id => cardHTML(id, d)).join('')}</div>` : ''}`;
}
function empHome() {
  if (isBoss()) return '';
  return punchHTML();
}

KZS.reg({
  views: {att: viewAtt},
  homes: [{o: 0.5, f: geoCardHTML}, {o: 1, f: empHome}, {o: 10, f: bossHome}, {o: 20, f: supHome}],
  onStart: [watchPerm],
  badges: {att: () => { if (R() === 'emp' || Z.role === 'exec') return 0; const ids = isBoss() ? people().map(e => e.id) : team(); return ids.filter(id => needsAction(infoOf(id, today()))).length; }},
  acts: {
    punch: (k, d) => punch(k, typeof d === 'string' ? d : ''),
    geoTest: () => geoTest(),
    attDay: (id, d) => openDay(id, d),
    setTime: (f, id, d) => setTime(f, id, d),
    editAtt: (id, d) => editAtt(id, d),
    editAttSave: (id, d) => editAttSave(id, d),
    okx: (f, id, d, ok) => okx(f, id, d, ok),
    otOk: (id, d) => otOk(id, d),
    attDel: (id, d) => attDel(id, d),
    attWa: () => Z.K.copyText(waText()),
    bulkAtt: () => bulkForm(),
    bulkAttSave: () => bulkSave(),
    bfAll: v => { document.querySelectorAll('#bfBox .bfE').forEach(x => { x.checked = v === '1'; }); bfSum(); }
  }
});
/* sample attendance for the trial copy: mostly on time, some late, an absence, a forgotten check-out */
KZS.MOD.demoGen.push(async n => {
  const out = [], t = today(), R2 = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const now = C.bNowMin(t);
  for (let k = n; k >= 0; k--) {                                          // k = 0: today, only what has already happened
    const d = C.addDays(t, -k); if (C.isRest(Z.set, d)) continue;
    for (const e of people()) {
      const a = C.asg(e, d); if (!a) continue;
      if (a.oc && Math.random() < 0.6) continue;
      const r = Math.random(); if (r < 0.04) continue;                       // absent
      const sh = C.shiftOf(Z.set, a.sh), s = C.toMin(sh.s), en = s + C.shiftWork(sh) + (+sh.bm || 0);
      const tin = r < 0.14 ? s + R2(6, 40) : s - R2(0, 12) + (Math.random() < 0.3 ? R2(1, 4) : 0);
      const tout = Math.random() < 0.04 ? en - R2(15, 45) : en + R2(-2, 18);
      const ms = m => C.dayStart(d) + m * 6e4 + R2(0, 50) * 1000;
      const rec = m => ({t: U.TSAT(ms(m)), c: ms(m), dev: 'demo', by: Z.uid, x: false});
      if (k === 0 && tin > now) continue;
      const doc = {emp: e.id, date: d, ci: rec(tin)};
      if (Math.random() > 0.03 && (k > 0 || tout <= now)) doc.co = rec(tout);
      out.push([`att/${e.id}_${d}`, doc]);
    }
  }
  return out;
});
KZS.att = {statusOf, flags, countsOf, needsAction, gridHTML, waText, ltName, hm, writeTimes};
})();
