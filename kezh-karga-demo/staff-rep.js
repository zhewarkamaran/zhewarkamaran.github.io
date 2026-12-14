/* Kezh staff — reports and exports. Every report opens in a Kezh frame (logo, «خۆماڵی کەژ | name», footer with the page number)
   with the Rudaw font embedded, and prints to PDF from the browser (no jsPDF: it breaks Kurdish letter shaping).
   Excel files are built with ExcelJS (bundled locally, loaded only when needed): right-to-left sheets, RudawRegular font. */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {$, $$, esc, fmtD, today, E, nameOf, A, deptN, posN, shN, people, isOwn, isBoss, isSup, R, ME, team, infoOf, balOf, ledgerOf, needMonth, monthReady,
  pill, empty, opt, toast, ask, LTR, dref, cref, put, paint, curTab, tabs} = U;
const FOOT = 'خۆماڵی کەژ — تامی ڕاستەقینە، هێزی ڕەسەنایەتی';
const XFONT = 'RudawRegular';
const scope = () => isBoss() ? people().map(e => e.id) : [ME(), ...team()].filter(Boolean);
const weekStart = d => { const w = C.dow(d); return C.addDays(d, -((w + 1) % 7)); };   // Saturday
async function ensureMonth(m) { needMonth(m); for (let k = 0; k < 60 && !monthReady(m); k++) await new Promise(r => setTimeout(r, 150)); return monthReady(m); }
async function assets() { if (!Z.rassets) { let font = '', logo = ''; try { font = await Z.K.b64('rudaw.ttf'); } catch (e) {} try { logo = await Z.K.b64('logo.jpg'); } catch (e) {} Z.rassets = {font, logo}; } return Z.rassets; }
const T = s => esc(String(s ?? '').replace(/[⁦⁩⁠]/g, ''));

/* ---------- the printable frame ---------- */
function css(land, font) {
  return `${font ? `@font-face{font-family:Rudaw;src:url(data:font/ttf;base64,${font}) format("truetype")}` : ''}
:root{--g:#414f3e;--cr:#e7e1b1;--ink:#1c251b;--mut:#5b6657;--line:#cfcab4;--soft:#efecdf;--ok:#2e7d45;--bad:#b3372a;--warn:#d2601c;--lv:#bd820f}
*{box-sizing:border-box}body{margin:0;background:#e9e6da;color:var(--ink);font:12px/1.5 Rudaw,Tahoma,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@page{size:A4 ${land ? 'landscape' : 'portrait'};margin:11mm 9mm 13mm;@bottom-center{content:"${FOOT} | پەڕە " counter(page);font-family:Rudaw,Tahoma;font-size:8.5pt;color:#5b6657}}
.sheet{background:#fff;width:${land ? '297mm' : '210mm'};max-width:100%;margin:14px auto;padding:9mm;box-shadow:0 4px 24px rgb(0 0 0/.12)}
table.frame{width:100%;border-collapse:collapse}table.frame>thead>tr>td,table.frame>tbody>tr>td{padding:0;border:0}
.rh{display:flex;align-items:center;gap:10px;border-bottom:2.5px solid var(--g);padding:0 0 7px;margin-bottom:9px}
.rh img{width:44px;height:44px;border-radius:9px;object-fit:cover}.rh .t{font-size:17px}.rh .t b{font-weight:normal;color:var(--g)}.rh .s{font-size:11.5px;color:var(--mut)}
.rh .d{margin-inline-start:auto;font-size:10.5px;color:var(--mut);text-align:end;line-height:1.4}
h2{font-size:15px;font-weight:normal;margin:10px 0 6px;color:var(--g)}h3{font-size:13px;font-weight:normal;margin:8px 0 4px}
table.t{width:100%;border-collapse:collapse;font-size:11px}table.t th,table.t td{border:1px solid var(--line);padding:3px 4px;text-align:center;vertical-align:middle}
table.t th{background:var(--g);color:var(--cr);font-weight:normal;font-size:10.5px}table.t td.l,table.t th.l{text-align:start}
table.t tr:nth-child(even) td{background:#faf9f3}table.t td.we,table.t th.we{background:var(--soft)!important;color:var(--mut)}
table.t.grid td{padding:2px 1px;font-size:10.5px}table.t.grid th{padding:2px 1px;font-size:9px}
.P{color:var(--ok)}.L{color:var(--lv)}.A{color:var(--bad);font-weight:bold}.R{color:var(--mut)}.late{background:#fbe6d8!important}.neg{color:var(--bad)}
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:6px 0 10px}.kpi{border:1px solid var(--line);border-radius:8px;padding:5px 9px}.kpi b{display:block;font-weight:normal;font-size:19px;line-height:1.2}.kpi span{font-size:10.5px;color:var(--mut)}
.kv{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:6px 0}.kv div{border:1px solid var(--line);border-radius:7px;padding:4px 8px}.kv dt{font-size:10px;color:var(--mut)}.kv dd{margin:0}
.note{font-size:10.5px;color:var(--mut);margin:6px 0}.sig{display:flex;gap:40px;margin-top:22px}.sig div{flex:1;border-top:1px solid var(--ink);padding-top:4px;text-align:center;font-size:11px}
.legend{display:flex;flex-wrap:wrap;gap:3px 14px;font-size:10px;color:var(--mut);margin-top:6px}.gr{display:inline-block;min-width:26px;border-radius:5px;padding:0 4px;background:var(--soft)}
.pb{break-after:page;page-break-after:always}.tag{border:1px solid var(--line);border-radius:99px;padding:0 6px;font-size:10px}
@media print{body{background:#fff}.sheet{margin:0;width:auto;padding:0;box-shadow:none}tr{break-inside:avoid}h2,h3{break-after:avoid}}
@media(max-width:700px){.sheet{margin:0;padding:12px;width:auto}.kv,.kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}`;
}
async function frameDoc(title, sub, body, land) {
  const {font, logo} = await assets();
  const head = `<div class="rh">${logo ? `<img src="data:image/jpeg;base64,${logo}" alt="">` : ''}<div><div class="t"><b>خۆماڵی کەژ</b> | ${esc(title)}</div>${sub ? `<div class="s">${esc(sub)}</div>` : ''}</div><div class="d">ئامادەکراوە: ${fmtD(today())} ${C.bHM(Date.now())}</div></div>`;
  return `<!DOCTYPE html><html lang="ckb" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · ${esc(sub || '')}</title><style>${css(land, font)}</style></head><body><div class="sheet"><table class="frame"><thead><tr><td>${head}</td></tr></thead><tbody><tr><td>${body}</td></tr></tbody></table></div></body></html>`;
}
function viewer(doc, name, extra) {
  let ov = $('#repView');
  if (!ov) { ov = document.createElement('div'); ov.id = 'repView'; ov.style.cssText = 'position:fixed;inset:0;z-index:80;background:var(--bg);display:flex;flex-direction:column'; document.body.append(ov); }
  ov.innerHTML = `<div class="rvbar" style="background:var(--g);color:var(--cr);display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:max(10px,env(safe-area-inset-top)) 14px 10px"><b style="font-weight:normal;font-size:18px;flex:1">${esc(name)}</b><button class="btn pri" data-r="print" style="background:var(--cr);color:var(--g2);border-color:var(--cr)">چاپ / PDF</button>${extra && extra.xl ? '<button class="btn" data-r="xl">Excel</button>' : ''}${extra && extra.wa ? '<button class="btn" data-r="wa">واتسئاپ</button>' : ''}<button class="btn" data-r="html">داگرتن</button><button class="btn" data-r="close">داخستن</button></div><iframe id="repFrame" style="flex:1;border:0;width:100%;background:#e9e6da" title="${esc(name)}"></iframe>`;
  $('#repFrame').srcdoc = doc;
  ov.hidden = false;
  ov.onclick = async e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const a = b.dataset.r;
    if (a === 'close') { ov.hidden = true; ov.innerHTML = ''; return; }
    if (extra && extra.used) extra.used(a);
    if (a === 'print') { const w = $('#repFrame').contentWindow; try { w.focus(); w.print(); } catch (er) { const u = URL.createObjectURL(new Blob([doc], {type: 'text/html'})); window.open(u, '_blank'); } return; }
    if (a === 'html') return Z.K.download(`${name} ${today()}.html`, doc);
    if (a === 'xl' && extra.xl) { b.disabled = true; try { await extra.xl(); } catch (er) { console.error(er); toast('Excel دروست نەکرا', true); } b.disabled = false; return; }
    if (a === 'wa' && extra.wa) return share(extra.wa());
  };
}
async function share(t) { if (navigator.share && /Android|iPhone|iPad/i.test(navigator.userAgent)) { try { await navigator.share({text: t}); return; } catch (e) { if (e && e.name === 'AbortError') return; } } Z.K.copyText(t); }

/* ---------- Excel ---------- */
async function loadXL() {
  if (window.ExcelJS) return window.ExcelJS;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'vendor/exceljs.min.js'; s.onload = res; s.onerror = () => rej(new Error('exceljs')); document.head.append(s); });
  return window.ExcelJS;
}
/* sheets: [{name, title, sub, land, head:[...], rows:[[...]], widths:[], center: Set(col idx), fills: (r,c,v)=>argb|null}] */
async function xlBook(file, sheets) {
  toast('فایلی Excel ئامادە دەکرێت…');
  const X = await loadXL(), wb = new X.Workbook(), {logo} = await assets();
  wb.creator = 'خۆماڵی کەژ'; wb.created = new Date();
  const img = logo ? wb.addImage({base64: logo, extension: 'jpeg'}) : null;
  const F = (sz, col) => ({name: XFONT, size: sz || 11, color: col ? {argb: col} : undefined});
  const B = {style: 'thin', color: {argb: 'FFCFCAB4'}};
  for (const sh of sheets) {
    const n = sh.head.length;
    const ws = wb.addWorksheet(sh.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), {views: [{rightToLeft: true, state: 'frozen', ySplit: 4, xSplit: sh.freezeCols || 0}],
      pageSetup: {paperSize: 9, orientation: sh.land ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: {left: 0.3, right: 0.3, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.25}},
      headerFooter: {oddFooter: `&C&"${XFONT}"&9${FOOT} | پەڕە &P`}});
    ws.getRow(1).height = 30; ws.getRow(2).height = 18;
    ws.mergeCells(1, 2, 1, Math.max(2, n)); ws.mergeCells(2, 2, 2, Math.max(2, n));
    Object.assign(ws.getCell(1, 2), {value: `خۆماڵی کەژ | ${sh.title}`}); ws.getCell(1, 2).font = F(15, 'FF414F3E'); ws.getCell(1, 2).alignment = {vertical: 'middle', horizontal: 'right'};
    ws.getCell(2, 2).value = sh.sub || ''; ws.getCell(2, 2).font = F(10, 'FF5B6657'); ws.getCell(2, 2).alignment = {horizontal: 'right'};
    if (img != null) ws.addImage(img, {tl: {col: 0.1, row: 0.1}, ext: {width: 40, height: 40}});
    const hr = ws.getRow(4); hr.values = sh.head; hr.height = 30;
    hr.eachCell(c => { c.font = F(10, 'FFE7E1B1'); c.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: 'FF414F3E'}}; c.alignment = {vertical: 'middle', horizontal: 'center', wrapText: true}; c.border = {top: B, bottom: B, left: B, right: B}; });
    sh.rows.forEach((r, i) => {
      const row = ws.getRow(5 + i); row.values = r;
      for (let c = 1; c <= n; c++) {
        const cell = row.getCell(c); cell.font = F(sh.small ? 10 : 11); cell.border = {top: B, bottom: B, left: B, right: B};
        cell.alignment = {vertical: 'middle', horizontal: sh.center && sh.center.has(c - 1) ? 'center' : 'right', wrapText: !!(sh.wrap && sh.wrap.has(c - 1))};
        const fl = sh.fills ? sh.fills(i, c - 1, r[c - 1]) : null;
        if (fl) { const bg = typeof fl === 'string' ? fl : fl.bg; if (bg) cell.fill = {type: 'pattern', pattern: 'solid', fgColor: {argb: bg}}; if (fl.fg) cell.font = Object.assign(F(sh.small ? 10 : 11), {color: {argb: fl.fg}}); }
      }
    });
    (sh.widths || []).forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    if (sh.after) sh.after(ws, 5 + sh.rows.length, F);
  }
  const buf = await wb.xlsx.writeBuffer();
  await Z.K.download(file.replace(/[^\p{L}\p{N} ._-]/gu, ' ').replace(/\s+/g, ' ').trim() + '.xlsx', new Blob([buf], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
}
const CODEFILL = {'√': {fg: 'FF2E7D45'}, 'ز': {fg: 'FFBD820F'}, 'پ': {bg: 'FFEFECDF', fg: 'FF5B6657'}, 'X': {fg: 'FFB3372A'}};

/* ---------- 1. daily attendance (like the daily attendance paper) ---------- */
function dailyRows(d, ids) {
  return ids.filter(id => (infoOf(id, d) || {}).a).map((id, k) => {
    const i = infoOf(id, d), s = KZS.att.statusOf(i), fl = KZS.att.flags(i).map(f => f[0]);
    const notes = [...(i.code === 'L' && i.lv ? [KZS.att.ltName(i.lv.lt)] : []), ...fl];
    return {k: k + 1, n: nameOf(id), tin: i.code === 'P' ? C.minHM(i.tin) : '', tout: i.code === 'P' && i.tout != null ? C.minHM(i.tout) : '', work: i.worked != null ? C.hmTxt(i.worked) : '', diff: i.diff != null ? C.hmTxt(i.diff, true) : '', type: {P: 'ئامادە', L: 'مۆڵەت', R: 'پشوو', A: 'نەهاتوو', W: 'نەهاتووە'}[i.code] || '', note: notes.join(' · '), code: i.code, late: i.lateU > 0};
  });
}
async function repDaily(d) {
  d = d || U.dayOf('att'); await ensureMonth(d.slice(0, 7));
  const ids = scope(), rows = dailyRows(d, ids), c = KZS.att.countsOf(ids, d);
  const body = `<div class="kpis"><div class="kpi"><b>${c.P} / ${c.total - c.R}</b><span>ئامادە</span></div><div class="kpi"><b>${c.late}</b><span>دواکەوتوو</span></div><div class="kpi"><b>${c.L}</b><span>مۆڵەت</span></div><div class="kpi"><b>${c.A + c.W}</b><span>نەهاتوو</span></div></div>
    <table class="t"><thead><tr><th>ژمارە</th><th class="l">ناوی کارمەند</th><th>کاتی هاتن</th><th>کاتی چوونەدەرەوە</th><th>کۆی کاتژمێر</th><th>کاتی زیادە/کەم<br>(کاتژمێر:خولەک)</th><th>جۆر</th><th class="l">تێبینی</th><th style="width:80px">واژوو</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${r.k}</td><td class="l">${esc(r.n)}</td><td class="${r.late ? 'late' : ''}">${r.tin}</td><td>${r.tout}</td><td>${r.work}</td><td class="${(r.diff || '').startsWith('−') ? 'neg' : ''}">${T(r.diff)}</td><td class="${r.code}">${r.type}</td><td class="l" style="font-size:10px">${esc(r.note)}</td><td></td></tr>`).join('')}</tbody></table>`;
  const name = 'ئامادەبوونی ڕۆژانە', sub = `${C.DAYS[C.dow(d)]} ${fmtD(d)}`;
  viewer(await frameDoc(name, sub, body, true), `${name} ${fmtD(d).replace(/\//g, '-')}`, {
    wa: () => { const keep = U.dayOf('att'); Z.dayv.att = d; const t = KZS.att.waText(); Z.dayv.att = keep; return t; },
    xl: () => xlBook(`Kezh Daily Attendance ${d}`, [{name: 'ئامادەبوون', title: name, sub, land: true, head: ['ژمارە', 'ناوی کارمەند', 'کاتی هاتن', 'کاتی چوونەدەرەوە', 'کۆی کاتژمێر', 'کاتی زیادە/کەم', 'جۆر', 'تێبینی', 'واژوو'],
      rows: rows.map(r => [r.k, r.n, r.tin, r.tout, r.work, r.diff.replace('−', '-'), r.type, r.note, '']), widths: [7, 20, 11, 13, 11, 13, 10, 38, 14], center: new Set([0, 2, 3, 4, 5, 6]), wrap: new Set([7])}])
  });
}

/* ---------- 2. monthly attendance grid and 3. the attendance & leave dashboard ---------- */
function monthData(m, ids) {
  const days = C.monthDays(m), t = today();
  return ids.filter(id => E(id) && days.some(d => C.asg(E(id), d))).map(id => {
    const tot = {P: 0, L: 0, R: 0, A: 0, work: 0, plus: 0, minus: 0};
    const cells = days.map(d => { const i = infoOf(id, d); if (!i || !i.a || d > t) return {c: '', d}; if (tot[i.code] != null) tot[i.code]++; if (i.code === 'P') { const x = C.dayTotals(i); tot.work += x.work; tot.plus += x.plus; tot.minus += x.minus; } return {c: i.code === 'W' ? '' : (C.CODE[i.code] || ''), d, late: i.code === 'P' && i.lateU > 0}; });
    const b = balOf(id);
    return {id, n: nameOf(id), cells, tot, net: tot.plus - tot.minus, bal: b ? b.total : null, dh: (A(id) || {}).dh || 8};
  });
}
async function repMonth(m) {
  m = m || U.monOf('att'); await ensureMonth(m);
  const days = C.monthDays(m), rows = monthData(m, scope());
  const body = `<table class="t grid"><thead><tr><th class="l">ناوی کارمەند</th>${days.map(d => `<th class="${C.isRest(Z.set, d) ? 'we' : ''}">${+d.slice(8)}<br>${U.DAY_S[C.dow(d)]}</th>`).join('')}<th>ئامادە</th><th>مۆڵەت</th><th>پشوو</th><th>نەهاتوو</th><th>کۆی کاتژمێری کار</th><th>زیادە/کەم</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td class="l">${esc(r.n)}</td>${r.cells.map(c => `<td class="${C.isRest(Z.set, c.d) ? 'we ' : ''}${c.c === '√' ? 'P' : c.c === 'ز' ? 'L' : c.c === 'X' ? 'A' : 'R'}${c.late ? ' late' : ''}">${c.c}</td>`).join('')}<td>${r.tot.P}</td><td>${r.tot.L}</td><td>${r.tot.R}</td><td class="${r.tot.A ? 'A' : ''}">${r.tot.A}</td><td>${C.hmTxt(r.tot.work)}</td><td class="${r.net < 0 ? 'neg' : ''}">${T(C.hmTxt(r.net, true))}</td></tr>`).join('')}</tbody></table>
    <div class="legend"><span>√ ئامادە</span><span>ز مۆڵەت</span><span>پ پشوو</span><span>X نەهاتوو</span><span style="background:#fbe6d8;padding:0 5px">دواکەوتن</span><span>«زیادە/کەم» تەنها ئۆڤەرتایمی پەسەندکراو دەژمێرێت</span></div>`;
  const name = 'ئامادەبوونی مانگانە', sub = C.monthName(m);
  viewer(await frameDoc(name, sub, body, true), `${name} ${m}`, {xl: () => xlBook(`Kezh Attendance ${m}`, [{name: C.monthName(m), title: name, sub, land: true, small: true, freezeCols: 1,
    head: ['ناوی کارمەند', ...days.map(d => `${+d.slice(8)} ${U.DAY_S[C.dow(d)]}`), 'ئامادە', 'مۆڵەت', 'پشوو', 'نەهاتوو', 'کۆی کاتژمێری کار', 'زیادە/کەم'],
    rows: rows.map(r => [r.n, ...r.cells.map(c => c.c), r.tot.P, r.tot.L, r.tot.R, r.tot.A, C.hmTxt(r.tot.work), C.hmTxt(r.net, true).replace('−', '-')]),
    widths: [18, ...days.map(() => 4.2), 8, 8, 8, 9, 11, 10], center: new Set([...days.map((_, k) => k + 1), ...[1, 2, 3, 4, 5, 6].map(k => days.length + k)]),
    fills: (i, c, v) => (c >= 1 && c <= days.length) ? (CODEFILL[v] || (C.isRest(Z.set, days[c - 1]) ? {bg: 'FFEFECDF'} : null)) : null}])});
}
async function repDash(m) {
  m = m || U.monOf('att'); await ensureMonth(m);
  const rows = monthData(m, scope());
  const st = r => r.bal == null ? '' : r.bal < 0 ? '⚠ زیادەڕۆیی' : r.bal === 0 ? 'هیچ نەماوە' : 'ماوە هەیە';
  const body = `<table class="t"><thead><tr><th class="l">ناوی کارمەند</th><th>ڕۆژانی ئامادە</th><th>ڕۆژانی مۆڵەت</th><th>ڕۆژانی پشوو</th><th>ڕۆژانی نەهاتوو</th><th>کۆی کاتژمێری کار</th><th>کاتی زیادە/کەم</th><th>مۆڵەتی ماوە</th><th>دۆخی مۆڵەت</th></tr></thead><tbody>${rows.map(r => `<tr><td class="l">${esc(r.n)}</td><td>${r.tot.P}</td><td>${r.tot.L}</td><td>${r.tot.R}</td><td class="${r.tot.A ? 'A' : ''}">${r.tot.A}</td><td>${C.hmTxt(r.tot.work)}</td><td class="${r.net < 0 ? 'neg' : ''}">${T(C.hmTxt(r.net, true))}</td><td class="${r.bal < 0 ? 'neg' : ''}">${r.bal == null ? '' : esc(C.durTxt(r.bal, r.dh))}</td><td class="${r.bal < 0 ? 'neg' : 'P'}">${st(r)}</td></tr>`).join('')}</tbody></table>`;
  const name = 'داشبۆردی ئامادەبوون و مۆڵەت', sub = C.monthName(m);
  viewer(await frameDoc(name, sub, body, true), `${name} ${m}`, {xl: () => xlBook(`Kezh Attendance Dashboard ${m}`, [{name: 'داشبۆرد', title: name, sub, land: true,
    head: ['ناوی کارمەند', 'ڕۆژانی ئامادە', 'ڕۆژانی مۆڵەت', 'ڕۆژانی پشوو', 'ڕۆژانی نەهاتوو', 'کۆی کاتژمێری کار', 'کاتی زیادە/کەم', 'مۆڵەتی ماوە', 'دۆخی مۆڵەت'],
    rows: rows.map(r => [r.n, r.tot.P, r.tot.L, r.tot.R, r.tot.A, C.hmTxt(r.tot.work), C.hmTxt(r.net, true).replace('−', '-'), r.bal == null ? '' : C.durTxt(r.bal, r.dh).replace('−', '-'), st(r)]),
    widths: [20, 11, 11, 11, 12, 13, 12, 22, 14], center: new Set([1, 2, 3, 4, 5, 6]), fills: (i, c, v) => c === 8 && String(v).includes('⚠') ? {fg: 'FFB3372A'} : null}])});
}

/* ---------- 4. leave balances and the leave log ---------- */
async function repBal() {
  const ids = scope().filter(id => A(id)), d = today();
  const rows = ids.map(id => { const b = balOf(id), dh = (A(id) || {}).dh || 8; return {n: nameOf(id), b, dh}; }).filter(x => x.b);
  const p = C.periodOf(d, Z.set.leave.resets);
  const body = `<p class="note">ماوەی ${fmtD(p.s)} – ${fmtD(p.e)} · لە ${fmtD(p.e)} باڵانس دەبێتەوە سفر. ${C.accrualNote(Z.set)}</p><table class="t"><thead><tr><th class="l">ناوی کارمەند</th><th>کۆبووەوە</th><th>بەکارهات</th><th>گۆڕینی دەستی</th><th>ماوە</th><th>دۆخ</th></tr></thead><tbody>${rows.map(r => `<tr><td class="l">${esc(r.n)}</td><td>${esc(C.durTxt(r.b.accSum, r.dh))}</td><td>${esc(C.durTxt(-r.b.use, r.dh))}</td><td>${r.b.adj ? esc(C.durTxt(r.b.adj, r.dh)) : '–'}</td><td class="${r.b.total < 0 ? 'neg' : ''}">${esc(C.durTxt(r.b.total, r.dh))}</td><td class="${r.b.total < 0 ? 'neg' : 'P'}">${r.b.total < 0 ? '⚠ زیادەڕۆیی' : 'ماوە هەیە'}</td></tr>`).join('')}</tbody></table>`;
  const name = 'باڵانسی مۆڵەت', sub = `تا ${fmtD(d)}`;
  viewer(await frameDoc(name, sub, body, false), `${name} ${d}`, {xl: () => xlBook(`Kezh Leave Balance ${d}`, [{name: 'باڵانسی مۆڵەت', title: name, sub, head: ['ناوی کارمەند', 'کۆبووەوە', 'بەکارهات', 'گۆڕینی دەستی', 'ماوە', 'دۆخ'],
    rows: rows.map(r => [r.n, C.durTxt(r.b.accSum, r.dh), C.durTxt(-r.b.use, r.dh), r.b.adj ? C.durTxt(r.b.adj, r.dh) : '', C.durTxt(r.b.total, r.dh, {hrs: true}).replace('−', '-'), r.b.total < 0 ? '⚠ زیادەڕۆیی' : r.b.total === 0 ? 'هیچ نەماوە' : 'ماوە هەیە']), widths: [20, 24, 22, 20, 24, 14]}])});
}
async function repLeaveLog(m) {
  m = m || U.monOf('llog');
  const L = KZS.leave.logRows(m).filter(r => scope().includes(r.emp));
  const LT = KZS.leave.LT;
  const rows = L.map((r, k) => [k + 1, fmtD(r.cd), C.MONTHS[+r.f.slice(5, 7) - 1], nameOf(r.emp), LT(r.lt).n, r.unit === 'hour' ? 'کاتژمێر' : 'ڕۆژ', r.unit === 'hour' ? C.hmTxt(r.min) : (r.days || C.workDays(r.f, r.t || r.f, Z.set).length), fmtD(r.f), fmtD(r.t || r.f), r.sub ? nameOf(r.sub) : '', [r.why, r.note].filter(Boolean).join(' · ')]);
  const head = ['ژ', 'بەروار', 'مانگ', 'ناوی کارمەند', 'جۆری مۆڵەت', 'یەکە (ڕۆژ/کاتژمێر)', 'بڕ', 'لە بەروار', 'تا بەروار', 'جێگرەوە', 'هۆکار'];
  const body = rows.length ? `<table class="t"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, k) => `<td class="${k === 3 || k === 10 ? 'l' : ''}">${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p>لەم مانگەدا هیچ مۆڵەتێکی پەسەندکراو نییە.</p>';
  const name = 'تۆماری مۆڵەت', sub = C.monthName(m);
  viewer(await frameDoc(name, sub, body, true), `${name} ${m}`, {xl: () => xlBook(`Kezh Leave Log ${m}`, [{name: 'تۆماری مۆڵەت', title: name, sub, land: true, head, rows, widths: [5, 11, 13, 18, 22, 12, 7, 11, 11, 15, 30], center: new Set([0, 1, 5, 6, 7, 8]), wrap: new Set([10])}])});
}

/* ---------- 5. monthly evaluation: summary + one landscape page per person ---------- */
function kpiPerson(id, m) {
  const res = KZS.ev.monthRes(id, m), saved = Z.mres.get(`${m}_${id}`);
  const days = C.monthDays(m).filter(d => !C.isRest(Z.set, d));
  return {res, saved, days, segs: res.segs.map(g => {
    const ds = days.filter(d => d >= g.from && d <= g.to);
    const rows = g.rows.map(r => ({r, vals: ds.map(d => { const i = infoOf(id, d); if (!i || (i.code !== 'P' && i.code !== 'A')) return i && i.code === 'L' ? 'ز' : ''; if (r.auto === 'time') return C.punct(i, Z.set); const ev = U.evalOf(id, d); return i.code === 'P' && ev && ev.s && ev.s[r.id] != null ? ev.s[r.id] : ''; })}));
    return {g, ds, rows};
  })};
}
async function repKpi(m) {
  m = m || U.monOf('evr'); await ensureMonth(m);
  const ids = scope().filter(id => KZS.ev.monthRes(id, m).score != null);
  const P = ids.map(id => Object.assign({id}, kpiPerson(id, m))).sort((a, b) => (b.res.score ?? 0) - (a.res.score ?? 0));
  const gr = s => { const g = C.grade(s); return g ? `${g.g} ${g.n}` : ''; };
  if (!P.length) { viewer(await frameDoc('هەڵسەنگاندنی مانگانە', C.monthName(m), '<p>بۆ ئەم مانگە هێشتا هیچ هەڵسەنگاندنێکی ڕۆژانە تۆمار نەکراوە.</p>', true), `هەڵسەنگاندنی مانگانە ${m}`); return; }
  let body = `<h2>پوختە</h2><table class="t"><thead><tr><th>#</th><th class="l">ناوی کارمەند</th><th>نمرەی کۆتایی (٥)</th><th>ڕێژەی سەدی</th><th>پلە</th><th class="l">تێبینی</th></tr></thead><tbody>${P.map((p, k) => `<tr><td>${k + 1}</td><td class="l">${esc(nameOf(p.id))}</td><td>${KZS.ev.fmt1(p.res.score)}</td><td>${Math.round(p.res.pct)}%</td><td>${esc(gr(p.res.score))}</td><td class="l">${esc((p.saved && p.saved.note) || '')}</td></tr>`).join('')}</tbody></table>`;
  body += `<div class="legend"><span>A+ نایاب (≥4.5)</span><span>A زۆرباش (≥4)</span><span>B باش (≥3)</span><span>C پێویستی بە پێشخستن (≥2)</span><span>D پلانی چاکسازی (≥1)</span><span>E ڕاهێنان (&lt;1)</span></div><div class="pb"></div>`;
  for (const p of P) {
    const a = A(p.id) || {};
    body += `<h2>کارگەی خۆماڵی کەژ — فۆرمی هەڵسەنگاندنی مانگانەی کارمەند · <span dir="ltr">Monthly Employee KPI</span></h2><dl class="kv"><div><dt>ناوی کارمەند</dt><dd>${esc(nameOf(p.id))}</dd></div><div><dt>بەش</dt><dd>${esc(deptN(a.d))}</dd></div><div><dt>مانگ</dt><dd>${esc(C.monthName(m))}</dd></div><div><dt>نمرەی کۆتایی</dt><dd>${KZS.ev.fmt1(p.res.score)} / 5 · ${Math.round(p.res.pct)}% · ${esc(gr(p.res.score))}</dd></div></dl>`;
    for (const s of p.segs) {
      body += `${p.segs.length > 1 ? `<h3>${esc(posN(s.g.p))} · ${fmtD(s.g.from)} – ${fmtD(s.g.to)}</h3>` : ''}<table class="t grid"><thead><tr><th class="l" style="min-width:120px">پێوەر</th><th>کێش</th>${s.ds.map(d => `<th>${+d.slice(8)}</th>`).join('')}<th>تێکڕا</th><th>نمرەی کێشدار</th></tr></thead><tbody>${s.rows.map(x => `<tr><td class="l">${esc(x.r.n)}</td><td>${x.r.w}%</td>${x.vals.map(v => `<td class="${v === 'ز' ? 'L' : v === 0 ? 'A' : ''}">${v}</td>`).join('')}<td>${KZS.ev.fmt1(x.r.avg)}</td><td>${x.r.wv == null ? '–' : KZS.ev.fmt1(x.r.wv)}</td></tr>`).join('')}<tr><td class="l">نمرەی ${p.segs.length > 1 ? 'ئەم پۆستە' : 'کۆتایی'}</td><td>${s.g.rows.reduce((t, r) => t + r.w, 0)}%</td><td colspan="${s.ds.length}"></td><td colspan="2"><b>${KZS.ev.fmt1(s.g.score)}</b></td></tr></tbody></table>`;
    }
    body += `<div class="legend"><span>1 زۆر خوار لە چاوەڕوانی</span><span>2 خوار لە چاوەڕوانی</span><span>3 ئاسایی</span><span>4 باشتر لە چاوەڕوانی</span><span>5 نایاب</span><span>پابەندی بە کات خۆکارە (نەهاتن بێ مۆڵەت = 0) · ز = مۆڵەت</span></div>
      <div class="legend"><span>A+ نایاب (≥4.5)</span><span>A زۆرباش (≥4)</span><span>B باش (≥3)</span><span>C پێویستی بە پێشخستن (≥2)</span><span>D پلانی چاکسازی (≥1)</span><span>E ڕاهێنان (&lt;1)</span></div>
      ${p.saved && p.saved.note ? `<p class="note">تێبینی: ${esc(p.saved.note)}</p>` : ''}<div class="sig"><div>ئیمزای کارمەند</div><div>ئیمزای بەڕێوەبەر</div></div><div class="pb"></div>`;
  }
  const name = 'هەڵسەنگاندنی مانگانە', sub = C.monthName(m);
  viewer(await frameDoc(name, sub, body, true), `${name} ${m}`, {xl: () => {
    const sheets = [{name: 'پوختە', title: name, sub, head: ['#', 'ناوی کارمەند', 'نمرەی کۆتایی (٥)', 'ڕێژەی سەدی', 'پلە', 'تێبینی'], rows: P.map((p, k) => [k + 1, nameOf(p.id), +KZS.ev.fmt1(p.res.score), Math.round(p.res.pct) / 100, gr(p.res.score), (p.saved && p.saved.note) || '']), widths: [5, 22, 16, 12, 24, 30], center: new Set([0, 2, 3]),
      after: ws => { ws.getColumn(4).numFmt = '0%'; ws.getColumn(3).numFmt = '0.00'; }}];
    for (const p of P) for (const [k, s] of p.segs.entries()) sheets.push({name: `${nameOf(p.id)}${p.segs.length > 1 ? ' ' + (k + 1) : ''}`, title: 'فۆرمی هەڵسەنگاندنی مانگانەی کارمەند', sub: `${nameOf(p.id)} · ${deptN((A(p.id) || {}).d)} · ${C.monthName(m)}${p.segs.length > 1 ? ' · ' + posN(s.g.p) : ''}`, land: true, small: true, freezeCols: 2,
      head: ['پێوەر', 'کێش', ...s.ds.map(d => String(+d.slice(8))), 'تێکڕا', 'نمرەی کێشدار'],
      rows: [...s.rows.map(x => [x.r.n, x.r.w / 100, ...x.vals.map(v => v === '' ? '' : v), x.r.avg == null ? '' : +x.r.avg.toFixed(2), x.r.wv == null ? '' : +x.r.wv.toFixed(2)]), ['نمرەی کۆتایی', 1, ...s.ds.map(() => ''), '', +KZS.ev.fmt1(s.g.score)]],
      widths: [30, 7, ...s.ds.map(() => 4), 8, 11], center: new Set([1, ...s.ds.map((_, j) => j + 2), s.ds.length + 2, s.ds.length + 3]),
      after: (ws, r) => { ws.getColumn(2).numFmt = '0%'; ws.getCell(r + 1, 1).value = 'ئیمزای کارمەند: ____________________        ئیمزای بەڕێوەبەر: ____________________'; }});
    return xlBook(`Kezh KPI ${m}`, sheets);
  }});
}

/* ---------- 6. the person's full file and the end-of-service report ---------- */
function svcLen(from, to) {
  if (!from) return '';
  let y = +to.slice(0, 4) - +from.slice(0, 4), mo = +to.slice(5, 7) - +from.slice(5, 7), d = +to.slice(8, 10) - +from.slice(8, 10);
  if (d < 0) { mo--; d += 30; } if (mo < 0) { y--; mo += 12; }
  return [y ? `${y} ساڵ` : '', mo ? `${mo} مانگ` : '', d ? `${d} ڕۆژ` : ''].filter(Boolean).join(' و ') || '0';
}
async function repEmp(id, end) {
  const e = E(id); if (!e) return;
  const t = today(), m = t.slice(0, 7), pm = C.addMonths(m + '-01', -1).slice(0, 7);
  await ensureMonth(m); await ensureMonth(pm);
  const last = end ? U.lastDay(e) : t, a = C.asg(e, last) || C.asg(e, C.addDays(last, -1)) || {};
  const b = balOf(id, last), dh = a.dh || 8;
  const hist = (e.hist || []).slice().sort((x, y) => x.f < y.f ? -1 : 1);
  const mres = [...Z.mres.values()].filter(x => x.emp === id).sort((x, y) => x.m < y.m ? 1 : -1);
  const warns = KZS.voice ? KZS.voice.warnsOf(id) : [];
  const lv = [...Z.req.values()].filter(r => r.emp === id && r.type === 'leave' && r.st === 'ok').sort((x, y) => x.f < y.f ? 1 : -1).slice(0, 12);
  const att = mm => { const r = monthData(mm, [id])[0]; return r ? r.tot : null; };
  const kv = rows => `<dl class="kv">${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  let body = kv([['ناو', esc(e.n)], ['ناو بە لاتینی', `<span dir="ltr">${esc(e.nl || '–')}</span>`], ['بەش', esc(deptN(a.d))], ['پۆست', esc(posN(a.p))], ['سەرپەرشتیار', esc(a.sup ? nameOf(a.sup) : 'بەڕێوەبەری کارگە')], ['دەوام', T(shN(a.sh))], ['دامەزراندن', e.hire ? fmtD(e.hire) : e.svc ? `${esc(e.svc)} ساڵ خزمەت` : '–'], ['کۆتایی گرێبەست', e.cend ? fmtD(e.cend) : '–']]);
  if (end) body += `<h2>کۆتایی خزمەت</h2>` + kv([['دوایین ڕۆژی کار', fmtD(last)], ['ماوەی خزمەت', esc(e.hire ? svcLen(e.hire, last) : e.svc ? `${e.svc} ساڵ پێش سیستەم + ${svcLen(hist[0] ? hist[0].f : last, last)}` : svcLen(hist[0] ? hist[0].f : last, last))], ['باڵانسی مۆڵەتی ماوە', b ? `<span class="${b.total < 0 ? 'neg' : ''}">${esc(C.durTxt(b.total, dh))}</span>` : '–'], ['هۆکار', esc((e.arch && e.arch.why) || '–')]]);
  else if (b) body += `<h2>مۆڵەت</h2>` + kv([['باڵانسی ماوە', `<span class="${b.total < 0 ? 'neg' : ''}">${esc(C.durTxt(b.total, dh, {hrs: true}))}</span>`], ['کۆبووەوە لەم ماوەیە', esc(C.durTxt(b.accSum, dh))], ['بەکارهات', esc(C.durTxt(-b.use, dh))], ['ماوە', `${fmtD(b.p.s)} – ${fmtD(b.p.e)}`]]);
  body += `<h2>مێژووی پۆست</h2><table class="t"><thead><tr><th>لە بەرواری</th><th class="l">گۆڕانکاری</th></tr></thead><tbody>${hist.map(h => `<tr><td>${fmtD(h.f)}</td><td class="l">${h.off ? 'کۆتایی خزمەت' + (h.why ? ' · ' + esc(h.why) : '') : `${esc(posN(h.p))} · ${esc(deptN(h.d))} · سەرپەرشتیار: ${esc(h.sup ? nameOf(h.sup) : 'بەڕێوەبەری کارگە')} · ${T(shN(h.sh))}`}</td></tr>`).join('')}</tbody></table>`;
  const am = att(m), ap = att(pm);
  body += `<h2>ئامادەبوون</h2><table class="t"><thead><tr><th>مانگ</th><th>ئامادە</th><th>مۆڵەت</th><th>نەهاتوو</th><th>کۆی کار</th></tr></thead><tbody>${[[pm, ap], [m, am]].filter(x => x[1]).map(([mm, x]) => `<tr><td>${esc(C.monthName(mm))}</td><td>${x.P}</td><td>${x.L}</td><td class="${x.A ? 'A' : ''}">${x.A}</td><td>${C.hmTxt(x.work)}</td></tr>`).join('')}</tbody></table>`;
  body += `<h2>هەڵسەنگاندنی مانگانە</h2>${mres.length ? `<table class="t"><thead><tr><th>مانگ</th><th>نمرە</th><th>ڕێژە</th><th>پلە</th><th class="l">تێبینی</th></tr></thead><tbody>${mres.slice(0, end ? 3 : 12).map(x => `<tr><td>${esc(C.monthName(x.m))}</td><td>${KZS.ev.fmt1(x.score)}</td><td>${Math.round(x.pct || 0)}%</td><td>${esc(x.grade ? x.grade.g + ' ' + x.grade.n : '')}</td><td class="l">${esc(x.note || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">هێشتا هیچ ئەنجامێکی مانگانە نییە.</p>'}`;
  if (!end) body += `<h2>دوایین مۆڵەتەکان</h2>${lv.length ? `<table class="t"><thead><tr><th>جۆر</th><th>لە</th><th>تا</th><th>بڕ</th></tr></thead><tbody>${lv.map(r => `<tr><td>${esc(KZS.leave.LT(r.lt).n)}</td><td>${fmtD(r.f)}</td><td>${fmtD(r.t || r.f)}</td><td>${r.unit === 'hour' ? C.hmTxt(r.min) + ' کاتژمێر' : (r.days || '') + ' ڕۆژ'}</td></tr>`).join('')}</tbody></table>` : '<p class="note">هیچ.</p>'}`;
  body += `<h2>ئاگادارکردنەوە و لێکۆڵینەوە</h2>${warns.length ? `<table class="t"><thead><tr><th>بەروار</th><th>جۆر</th><th class="l">هۆکار</th><th class="l">وەڵام / بڕیار</th></tr></thead><tbody>${warns.map(w => `<tr><td>${fmtD(w.d)}</td><td>${esc(KZS.voice.WK[w.k] || w.k)}</td><td class="l">${esc(w.why)}</td><td class="l">${esc([w.rep && 'وەڵام: ' + w.rep.txt, w.dec && 'بڕیار: ' + w.dec.txt].filter(Boolean).join(' · ') || '–')}</td></tr>`).join('')}</tbody></table>` : '<p class="note">هیچ ئاگادارکردنەوەیەک نییە.</p>'}`;
  body += `<div class="sig"><div>ئیمزای کارمەند</div><div>ئیمزای بەڕێوەبەر</div></div>`;
  const name = end ? 'ڕاپۆرتی کۆتایی خزمەت' : 'فایلی کارمەند';
  viewer(await frameDoc(name, e.n, body, false), `${name} ${e.n}`);
}

/* ---------- 7. the weekly report for بینەر (ready before Thursday night) ---------- */
async function weekData(ws) {
  const days = C.range(ws, C.addDays(ws, 5)).filter(d => d <= today());
  for (const m of new Set(days.map(d => d.slice(0, 7)))) await ensureMonth(m);
  const ids = people().map(e => e.id);
  const perDay = days.map(d => ({d, c: KZS.att.countsOf(ids, d)}));
  const tot = perDay.reduce((t, x) => ({P: t.P + x.c.P, late: t.late + x.c.late, A: t.A + x.c.A, L: t.L + x.c.L, x: t.x + x.c.x + x.c.forgot}), {P: 0, late: 0, A: 0, L: 0, x: 0});
  const lateTop = new Map(); for (const d of days) for (const id of ids) { const i = infoOf(id, d); if (i && i.code === 'P' && i.lateU > 0) lateTop.set(id, (lateTop.get(id) || 0) + 1); }
  const absN = new Map(); for (const d of days) for (const id of ids) { const i = infoOf(id, d); if (i && i.code === 'A') absN.set(id, (absN.get(id) || 0) + 1); }
  const leaves = [...Z.req.values()].filter(r => r.type === 'leave' && r.st === 'ok' && r.f <= C.addDays(ws, 5) && (r.t || r.f) >= ws);
  const pend = [...Z.req.values()].filter(r => ['sup', 'own'].includes(r.st));
  const evDone = days.reduce((t, d) => t + ids.filter(id => (infoOf(id, d) || {}).code === 'P' && U.evalOf(id, d)).length, 0);
  const evNeed = days.reduce((t, d) => t + ids.filter(id => (infoOf(id, d) || {}).code === 'P').length, 0);
  const deptAvg = Z.set.depts.map(dp => { const v = []; for (const d of days) for (const id of ids) { if ((A(id, d) || {}).d !== dp.id) continue; const s = KZS.ev.evalScore(id, d); if (s != null && U.evalOf(id, d)) v.push(s); } return {n: dp.n, avg: v.length ? v.reduce((a, b) => a + b, 0) / v.length : null, cnt: v.length}; }).filter(x => x.cnt);
  const cs = [...Z.cmpstat.values()].filter(x => x.to === 'own'), sg = [...Z.sugg.values()];
  const inWeek = x => x.cd >= ws && x.cd <= C.addDays(ws, 6);
  const alerts = KZS.MOD.alerts.flatMap(f => { try { return f() || []; } catch (e) { return []; } }).filter(a => !/ڕاپرسی/.test(a.t)).slice(0, 8);
  return {ws, we: C.addDays(ws, 5), days, perDay, tot, lateTop: [...lateTop].sort((a, b) => b[1] - a[1]), absN: [...absN], leaves, pend, evDone, evNeed, deptAvg,
    cmp: {n: cs.filter(inWeek).length, open: cs.filter(x => x.st !== 'closed' && x.st !== 'ans').length, by: ['sent', 'read', 'ans', 'closed'].map(k => [k, cs.filter(x => x.st === k).length])},
    sugg: {n: sg.filter(inWeek).length, open: sg.filter(x => x.st === 'new').length, rew: sg.filter(x => x.rew && inWeek(x)).length}, alerts};
}
const CST = {sent: 'نێردرا', read: 'خوێندرایەوە', ans: 'وەڵامدرایەوە', closed: 'داخرا'};
function weekText(w) {
  return [`ڕاپۆرتی هەفتانەی کارمەندان – خۆماڵی کەژ`, `هەفتە: ${fmtD(w.ws)} – ${fmtD(w.we)}`, '',
    `ئامادەبوون: ${w.tot.P} ڕۆژ-کەس · دواکەوتن: ${w.tot.late} · نەهاتوو بێ مۆڵەت: ${w.tot.A} · مۆڵەت: ${w.tot.L}`,
    w.lateTop.length ? `زۆرترین دواکەوتن: ${w.lateTop.slice(0, 4).map(([id, n]) => `${nameOf(id)} (${n})`).join('، ')}` : '',
    w.absN.length ? `نەهاتوو: ${w.absN.map(([id, n]) => `${nameOf(id)} (${n})`).join('، ')}` : '', '',
    `مۆڵەتی پەسەندکراو: ${w.leaves.length} · داواکاری چاوەڕوان: ${w.pend.length}`,
    `هەڵسەنگاندنی ڕۆژانە: ${w.evDone} لە ${w.evNeed} (${w.evNeed ? Math.round(w.evDone / w.evNeed * 100) : 0}%)`,
    ...w.deptAvg.map(x => `• ${x.n}: ${x.avg.toFixed(2)}`), '',
    `سکاڵا بۆ بەڕێوەبەری کارگە: ${w.cmp.n} ئەم هەفتەیە · ${w.cmp.open} کراوە`, `پێشنیار: ${w.sugg.n} ئەم هەفتەیە · ${w.sugg.open} نەخوێندراوە`,
    ...(w.alerts.length ? ['', 'تێبینییە گرنگەکان:', ...w.alerts.map(a => `• ${a.t}`)] : [])].filter((l, k, a) => l !== '' || a[k - 1] !== '').join('\n');
}
async function repWeekly(ws) {
  ws = ws || weekStart(today());
  const w = await weekData(ws);
  const body = `<div class="kpis"><div class="kpi"><b>${w.tot.P}</b><span>ڕۆژی ئامادەبوون (کەس × ڕۆژ)</span></div><div class="kpi"><b>${w.tot.late}</b><span>دواکەوتن</span></div><div class="kpi"><b>${w.tot.A}</b><span>نەهاتوو بێ مۆڵەت</span></div><div class="kpi"><b>${w.tot.L}</b><span>ڕۆژی مۆڵەت</span></div></div>
    <h2>ئامادەبوون بەپێی ڕۆژ</h2><table class="t"><thead><tr><th>ڕۆژ</th><th>ئامادە</th><th>دواکەوتوو</th><th>مۆڵەت</th><th>نەهاتوو</th></tr></thead><tbody>${w.perDay.map(x => `<tr><td>${C.DAYS[C.dow(x.d)]} ${fmtD(x.d)}</td><td>${x.c.P} / ${x.c.total - x.c.R}</td><td>${x.c.late}</td><td>${x.c.L}</td><td class="${x.c.A ? 'A' : ''}">${x.c.A + x.c.W}</td></tr>`).join('')}</tbody></table>
    ${w.lateTop.length ? `<p class="note">زۆرترین دواکەوتن: ${w.lateTop.slice(0, 5).map(([id, n]) => `${esc(nameOf(id))} (${n})`).join('، ')}</p>` : ''}${w.absN.length ? `<p class="note">نەهاتوو بێ مۆڵەت: ${w.absN.map(([id, n]) => `${esc(nameOf(id))} (${n})`).join('، ')}</p>` : ''}
    <h2>مۆڵەت</h2><p class="note">${w.leaves.length} مۆڵەتی پەسەندکراو لەم هەفتەیەدا · ${w.pend.length} داواکاری چاوەڕوان.</p>${w.leaves.length ? `<table class="t"><thead><tr><th class="l">کارمەند</th><th>جۆر</th><th>لە</th><th>تا</th></tr></thead><tbody>${w.leaves.map(r => `<tr><td class="l">${esc(nameOf(r.emp))}</td><td>${esc(KZS.leave.LT(r.lt).n)}</td><td>${fmtD(r.f)}</td><td>${fmtD(r.t || r.f)}</td></tr>`).join('')}</tbody></table>` : ''}
    <h2>هەڵسەنگاندن</h2><p class="note">هەڵسەنگاندنی ڕۆژانە: ${w.evDone} لە ${w.evNeed} (${w.evNeed ? Math.round(w.evDone / w.evNeed * 100) : 0}%) تەواو کراوە.</p>${w.deptAvg.length ? `<table class="t"><thead><tr><th class="l">بەش</th><th>تێکڕای نمرە (لە 5)</th></tr></thead><tbody>${w.deptAvg.map(x => `<tr><td class="l">${esc(x.n)}</td><td>${x.avg.toFixed(2)}</td></tr>`).join('')}</tbody></table>` : ''}
    <h2>سکاڵا و پێشنیار</h2><p class="note">تەنها ژمارە و دۆخ؛ ناوەڕۆکی سکاڵاکان لێرەدا نییە.</p><table class="t"><thead><tr><th class="l">جۆر</th><th>ئەم هەفتەیە</th><th>کراوە</th><th class="l">دۆخ</th></tr></thead><tbody><tr><td class="l">سکاڵا بۆ بەڕێوەبەری کارگە</td><td>${w.cmp.n}</td><td>${w.cmp.open}</td><td class="l">${w.cmp.by.map(([k, n]) => `${CST[k]}: ${n}`).join(' · ')}</td></tr><tr><td class="l">پێشنیار</td><td>${w.sugg.n}</td><td>${w.sugg.open}</td><td class="l">${w.sugg.rew ? `${w.sugg.rew} پاداشت` : ''}</td></tr></tbody></table>
    ${w.alerts.length ? `<h2>تێبینییە گرنگەکان</h2><ul>${w.alerts.map(a => `<li>${esc(a.t)}${a.s ? ` <span class="note">(${esc(a.s)})</span>` : ''}</li>`).join('')}</ul>` : ''}`;
  const name = 'ڕاپۆرتی هەفتانەی کارمەندان', sub = `${fmtD(w.ws)} – ${fmtD(w.we)}`;
  viewer(await frameDoc(name, sub, body, false), `${name} ${w.ws}`, {used: () => markSent(w.ws), wa: () => weekText(w), xl: () => xlBook(`Kezh Weekly Staff ${w.ws}`, [{name: 'هەفتانە', title: name, sub, head: ['ڕۆژ', 'ئامادە', 'دواکەوتوو', 'مۆڵەت', 'نەهاتوو'], rows: w.perDay.map(x => [`${C.DAYS[C.dow(x.d)]} ${fmtD(x.d)}`, x.c.P, x.c.late, x.c.L, x.c.A + x.c.W]), widths: [22, 10, 12, 10, 10], center: new Set([1, 2, 3, 4])}])});
}
/* printed, downloaded or shared: the Thursday reminder for that week stops */
function markSent(ws) {
  if (Z.role !== 'owner' || Z.viewAs || (Z.set.wsent || {})[ws]) return;
  const s = Object.assign({}, Z.set.wsent || {}, {[ws]: new Date().toISOString()});
  put('meta/settings', Object.assign({}, Z.set, {wsent: s})).catch(() => {});
}
KZS.MOD.alerts.push(() => {
  if (Z.role !== 'owner' || Z.viewAs || !Z.setOK) return [];
  const t = today(), w = C.dow(t);
  if (w !== 3 && w !== 4) return [];   // چوارشەممە و پێنجشەممە
  const ws = weekStart(t);
  return (Z.set.wsent || {})[ws] ? [] : [{c: 'prep', t: 'ڕاپۆرتی هەفتانەی بینەر ئامادەیە؛ پێش شەوی پێنجشەممە بینێرە', s: `${fmtD(ws)} – ${fmtD(C.addDays(ws, 5))}`, a: 'repGo:weekly', b: 'کردنەوە'}];
});

/* ---------- the reports page ---------- */
function viewRep() {
  const owner = isBoss();
  const card = (t, d, inner) => `<div class="box"><h3>${esc(t)}</h3><p class="hint">${d}</p><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${inner}</div></div>`;
  const dIn = (id, v) => `<input type="date" id="${id}" value="${v}" style="max-width:190px">`;
  const mIn = (id, v) => `<input type="month" id="${id}" value="${v}" style="max-width:190px;direction:ltr">`;
  const m = today().slice(0, 7), pm = C.addMonths(m + '-01', -1).slice(0, 7);
  let h = `<div class="shead"><h2>ڕاپۆرتەکان</h2></div><p class="hint">هەر ڕاپۆرتێک لە چوارچێوەی کەژ دەکرێتەوە: «چاپ / PDF» بۆ چاپکردن یان پاشەکەوتکردن وەک PDF، «Excel» و «واتسئاپ». ${owner ? '' : 'ڕاپۆرتەکانی تۆ تەنها تیمەکەت دەگرنەوە.'}</p><div class="two" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,340px),1fr))">`;
  h += card('ئامادەبوونی ڕۆژانە', 'وەک کاغەزی ڕۆژانەی ئامادەبوون، لەگەڵ کورتەی واتسئاپ.', `${dIn('rpD', today())}<button class="btn pri" data-a="rep:daily">کردنەوە</button>`);
  h += card('ئامادەبوونی مانگانە', 'خشتەی کارمەندان × ڕۆژەکانی مانگ بە کۆدەکانی √ ز پ X و کۆی کاتژمێر.', `${mIn('rpM', m)}<button class="btn pri" data-a="rep:month">کردنەوە</button>`);
  h += card('داشبۆردی ئامادەبوون و مۆڵەت', 'ڕۆژانی ئامادە، مۆڵەت، پشوو، نەهاتوو، کاتژمێر و مۆڵەتی ماوە.', `${mIn('rpM2', m)}<button class="btn pri" data-a="rep:dash">کردنەوە</button>`);
  const kpiM = [...Z.mres.values()].some(x => x.m === pm) ? pm : m;
  h += card('هەڵسەنگاندنی مانگانە', 'پوختە و پەڕەیەک بۆ هەر کارمەندێک، وەک فۆرمی KPI.', `${mIn('rpM3', kpiM)}<button class="btn pri" data-a="rep:kpi">کردنەوە</button>`);
  if (owner) {
    h += card('باڵانسی مۆڵەت', 'باڵانسی ئێستای هەموو کارمەندان.', '<button class="btn pri" data-a="rep:bal">کردنەوە</button>');
    h += card('تۆماری مۆڵەت', 'هەموو مۆڵەتە پەسەندکراوەکانی مانگێک.', `${mIn('rpM4', m)}<button class="btn pri" data-a="rep:leavelog">کردنەوە</button>`);
    h += card('ڕاپۆرتی هەفتانە بۆ بینەر', 'ئامادەبوون، مۆڵەت، هەڵسەنگاندن، ژمارەی سکاڵا و پێشنیار و تێبینییە گرنگەکان.', `${dIn('rpW', weekStart(today()))}<button class="btn pri" data-a="rep:weekly">کردنەوە</button>`);
    const ps = [...Z.emps.values()].sort(U.byName);
    h += card('فایلی کارمەند / کۆتایی خزمەت', 'زانیاری تەواو، مێژوو، ئامادەبوون، مۆڵەت، هەڵسەنگاندن و ئاگادارکردنەوە.', `<select id="rpE" style="max-width:220px">${ps.map(e => opt(e.id, e.n + (C.asg(e, today()) ? '' : ' (ئەرشیف)'))).join('')}</select><button class="btn pri" data-a="rep:emp">فایلی تەواو</button><button class="btn" data-a="rep:end">کۆتایی خزمەت</button>`);
  }
  return h + '</div>';
}
const val = id => ($('#' + id) || {}).value;
KZS.reg({
  views: {rep: viewRep},
  acts: {
    rep: k => ({daily: () => repDaily(val('rpD')), month: () => repMonth(val('rpM')), dash: () => repDash(val('rpM2')), kpi: () => repKpi(val('rpM3')), bal: () => repBal(), leavelog: () => repLeaveLog(val('rpM4')), weekly: () => repWeekly(weekStart(val('rpW') || today())), emp: () => repEmp(val('rpE')), end: () => repEmp(val('rpE'), true)}[k] || (() => {}))(),
    repGo: k => ({daily: () => repDaily(U.dayOf('att')), month: () => repMonth(U.monOf('att')), kpi: () => repKpi(U.monOf('evr')), leavelog: () => repLeaveLog(U.monOf('llog')), weekly: () => repWeekly()}[k] || (() => U.setView('rep')))(),
    empFile: id => { const e = E(id); repEmp(id, !!(e && !C.asg(e, today()))); }
  }
});
KZS.rep = {repDaily, repMonth, repDash, repBal, repLeaveLog, repKpi, repEmp, repWeekly, weekText, weekData, xlBook, frameDoc};
})();
