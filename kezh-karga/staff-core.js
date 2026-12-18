/* Kezh staff — pure calculations shared by the app and the tests (no DOM, no Firebase).
   Dates are 'YYYY-MM-DD' strings in Asia/Baghdad (UTC+3, no daylight saving); times are minutes. */
(function (root) {
'use strict';
const OFF = 180;
const pad = n => String(n).padStart(2, '0');
const D = s => new Date(s + 'T00:00:00Z');
const ymdU = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = D(s); d.setUTCDate(d.getUTCDate() + n); return ymdU(d); };
const addMonths = (s, n) => {
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last)); return ymdU(t);
};
const dow = s => D(s).getUTCDay();                       // 0 = یەکشەممە … 5 = هەینی, 6 = شەممە
const dayDiff = (a, b) => Math.round((D(b) - D(a)) / 864e5);
const monthOf = s => s.slice(0, 7);
const nextMonth = m => addMonths(m + '-01', 1).slice(0, 7);
const monthDays = m => { const [y, mm] = m.split('-').map(Number); const n = new Date(Date.UTC(y, mm, 0)).getUTCDate(); return Array.from({length: n}, (_, i) => `${m}-${pad(i + 1)}`); };
const range = (f, t) => { const out = []; for (let d = f; d <= t; d = addDays(d, 1)) out.push(d); return out; };
const bDate = (ts = Date.now()) => new Date(ts + OFF * 6e4).toISOString().slice(0, 10);
const bHM = ts => new Date(ts + OFF * 6e4).toISOString().slice(11, 16);
const dayStart = s => Date.parse(s + 'T00:00:00Z') - OFF * 6e4;
const bNowMin = (date, ts = Date.now()) => (ts - dayStart(date)) / 6e4;
const toMin = hm => { if (hm == null || hm === '') return null; const [h, m] = String(hm).split(':').map(Number); return h * 60 + (m || 0); };
const minHM = m => { const r = Math.floor(m + 1e-6); return `${pad(Math.floor(r / 60) % 24)}:${pad(((r % 60) + 60) % 60)}`; };   // like a clock: 08:02:54 shows 08:02
const sum = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0);
const mean = a => a.length ? sum(a) / a.length : null;

const MONTHS = ['کانوونی دووەم', 'شوبات', 'ئازار', 'نیسان', 'ئایار', 'حوزەیران', 'تەممووز', 'ئاب', 'ئەیلوول', 'تشرینی یەکەم', 'تشرینی دووەم', 'کانوونی یەکەم'];
const DAYS = ['یەکشەممە', 'دووشەممە', 'سێشەممە', 'چوارشەممە', 'پێنجشەممە', 'هەینی', 'شەممە'];
const monthName = m => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
const GRADES = [[4.5, 'A+', 'نایاب'], [4, 'A', 'زۆرباش'], [3, 'B', 'باش'], [2, 'C', 'پێویستی بە پێشخستن'], [1, 'D', 'پلانی چاکسازی'], [-Infinity, 'E', 'ڕاهێنان']];
const grade = s => { if (s == null || !isFinite(s)) return null; const g = GRADES.find(x => s >= x[0]); return {g: g[1], n: g[2]}; };

/* ---------- duration text: «3 ڕۆژ و 5 کاتژمێر» in the employee's own working-day length;
   with {hrs: true} and a working day other than 8 hours the clock hours follow, «2 ڕۆژ (8 کاتژمێر)», so a part-time day is not taken for a full one ---------- */
function durTxt(min, dh = 8, opt = {}) {
  if (min == null || !isFinite(min)) return '–';
  const neg = min < 0; let a = Math.round(Math.abs(min));
  const all = a, dm = Math.round(dh * 60);
  const d = opt.noDays ? 0 : Math.floor(a / dm); a -= d * dm;
  const hm = x => { const h = Math.floor(x / 60), m = x - h * 60, p = []; if (h) p.push(`${h} کاتژمێر`); if (m) p.push(`${m} خولەک`); return p; };
  const parts = d ? [`${d} ڕۆژ`, ...hm(a)] : hm(a);
  let s = parts.length ? parts.join(' و ') : '0';
  if (opt.hrs && d && dm !== 480) s += ` (${hm(all).join(' و ')})`;
  return neg ? '−' + s : s;
}
const hmTxt = (min, sign) => { if (min == null) return '–'; const neg = min < 0, a = Math.round(Math.abs(min)); return `${neg ? '−' : (sign && a ? '+' : '')}${Math.floor(a / 60)}:${pad(a % 60)}`; };

/* ---------- settings defaults ---------- */
const DEF = {
  depts: [
    {id: 'mgmt', n: 'بەڕێوەبەرایەتی'},
    {id: 'gum', n: 'بەرهەمهێنانی بنێشت'},
    {id: 'oil', n: 'بەرهەمهێنانی زەیت'},
    {id: 'soap', n: 'بەرهەمهێنانی سابوون'},
    {id: 'wrap', n: 'پێچانەوەی بنێشت'},
    {id: 'pack', n: 'پڕکردن و بەستەبەندی'},
    {id: 'data', n: 'تۆمارکردنی داتا'},
    {id: 'ops', n: 'ئۆپەراسیۆن'},
    {id: 'sales', n: 'فرۆشتن و پێشانگا'}
  ],
  pos: [
    {id: 'wrapper', n: 'کارمەندی پێچانەوەی بنێشت'},
    {id: 'packer', n: 'کارمەندی پڕکردن و بەستەبەندی'},
    {id: 'deputy', n: 'جێگری سەرپەرشتیار'},
    {id: 'super', n: 'سەرپەرشتیاری بەش'},
    {id: 'master', n: 'وەستای بەرهەمهێنان'},
    {id: 'dataentry', n: 'بەرپرسی داتا ئێنتری'},
    {id: 'store', n: 'کۆگا و ئۆپەراسیۆن'},
    {id: 'seller', n: 'فرۆشیار'},
    {id: 'bseller', n: 'فرۆشیاری لق'}
  ],
  shifts: [
    {id: 'day', n: 'دەوامی ئاسایی', s: '08:00', e: '17:00', bs: '12:00', bm: 60},
    {id: 'eve', n: 'دەوامی ئێوارە', s: '14:00', e: '23:00', bs: '18:00', bm: 60},
    {id: 'half', n: 'نیو دەوام', s: '08:00', e: '12:00', bs: '', bm: 0}
  ],
  weekOff: [5],
  hol: [],
  leave: {start: '', probM: 3, resets: ['06-30', '12-31'], mode: 'period', defDays: 20, defHours: 8, noticeHour: 1, noticeShort: 2, shortMax: 2, noticeLong: 7},
  ltypes: [
    {id: 'annual', n: 'مۆڵەتی ئاسایی (ساڵانە)', ded: true, unit: 'day', notice: true},
    {id: 'hourly', n: 'مۆڵەتی کاتژمێری', ded: true, unit: 'hour', notice: true},
    {id: 'sick', n: 'مۆڵەتی نەخۆشی', ded: false, unit: 'day', maxYear: 30, doc: true},
    {id: 'maternity', n: 'مۆڵەتی دایکایەتی', ded: false, unit: 'day', fixed: 72, cal: true},
    {id: 'family', n: 'هاوسەرگیری / لەدایکبوونی منداڵ / کۆچی دوایی', ded: false, unit: 'day', owner: true},
    {id: 'unpaid', n: 'مۆڵەتی بێ مووچە', ded: false, unit: 'day', owner: true}
  ],
  reasons: ['کاری پێویست', 'نەخۆشی', 'ناڕەزایی', 'هی تر'],
  punct: [5, 15, 30],
  forgotAfter: 120,
  geo: {lat: null, lng: null, r: 150},
  places: [],   // other places of work (a branch shop): {id, n, lat, lng, r}; the factory is geo
  showDaily: true,
  binarCounts: true,
  evalLockH: 12
};
function fixSettings(s) {
  const o = Object.assign(JSON.parse(JSON.stringify(DEF)), s || {});
  o.leave = Object.assign({}, DEF.leave, (s || {}).leave || {});
  o.geo = Object.assign({}, DEF.geo, (s || {}).geo || {});
  for (const k of ['depts', 'pos', 'shifts', 'ltypes', 'reasons', 'weekOff', 'punct']) if (!Array.isArray(o[k]) || !o[k].length) o[k] = JSON.parse(JSON.stringify(DEF[k]));
  if (!Array.isArray(o.hol)) o.hol = [];
  if (!Array.isArray(o.places)) o.places = [];
  if (!o.pos.some(x => x.id === 'bseller')) o.pos.push({id: 'bseller', n: 'فرۆشیاری لق'});
  return o;
}

/* ---------- employee assignment on a date (position history) ---------- */
function asg(e, date) {
  const h = (e && e.hist || []).filter(x => x.f <= date).sort((a, b) => a.f < b.f ? -1 : a.f > b.f ? 1 : 0);
  const cur = h[h.length - 1];
  if (!cur || cur.off) return null;
  return Object.assign({d: '', p: '', sup: '', sh: 'day', ld: 20, dh: 8, oc: false}, cur);
}
const firstDay = e => { const h = (e && e.hist || []).filter(x => !x.off).map(x => x.f).sort(); return h[0] || null; };
const shiftOf = (set, id) => set.shifts.find(s => s.id === id) || set.shifts[0];
function shiftWork(sh) {
  const s = toMin(sh.s), e = toMin(sh.e);
  let span = e - s; if (span <= 0) span += 1440;
  return span - (+sh.bm || 0);
}
const isHol = (set, d) => (set.hol || []).some(h => h.d === d);
const isRest = (set, d) => (set.weekOff || []).includes(dow(d)) || isHol(set, d);
const workDays = (f, t, set) => range(f, t).filter(d => !isRest(set, d));

/* ---------- attendance of one person on one day ---------- */
/* A punch made without internet reaches the server later. It keeps the time on the phone at the moment of the press
   (c) instead of the time it arrived (t), and waits for a supervisor's look; refused, the arrival time counts.
   Three minutes of delay or more marks it; past 18 hours the phone's time is not trusted. */
const LATE_MS = 3 * 6e4, LATE_MAX = 18 * 3600e3;
const delayed = x => !!(x && x.c != null && x.t != null && (x.m == null || x.m === '') && x.t - x.c > LATE_MS && x.t - x.c < LATE_MAX);
function attTimes(a, date) {
  if (!a) return {tin: null, tout: null};
  const t = (x, ok, base) => {
    if (!x) return null;
    if (x.m != null && x.m !== '') { let m = toMin(x.m); if (base != null && m < base - 60) m += 1440; return m; }
    if (x.t != null) { const ms = delayed(x) && !(ok && ok.ok === false) ? x.c : x.t; return (ms - dayStart(date)) / 6e4; }
    return null;
  };
  const tin = t(a.ci, a.okCi, null);
  return {tin, tout: t(a.co, a.okCo, tin)};
}
/* leaves = approved requests of this person; returns the day-unit leave covering the date and hourly minutes */
function leaveOn(leaves, date, set) {
  let day = null, hours = 0;
  for (const r of leaves || []) {
    if (r.st !== 'ok' || r.type !== 'leave') continue;
    if (r.unit === 'hour') { if (r.f === date) hours += +r.min || 0; continue; }
    if (date >= r.f && date <= (r.t || r.f) && !isRest(set, date)) day = r;
  }
  return {day, hours};
}
function dayInfo({e, date, att, leaves, set, today, nowTs}) {
  const a = asg(e, date);
  const out = {date, code: '', a};
  if (!a) return out;
  const sh = shiftOf(set, a.sh), s = toMin(sh.s), en = s + shiftWork(sh) + (+sh.bm || 0);
  const rest = isRest(set, date), lv = leaveOn(leaves, date, set);
  out.rest = rest; out.hol = isHol(set, date); out.lv = lv.day; out.hourly = lv.hours; out.sh = sh;
  const hasIn = att && att.ci && (att.ci.t != null || (att.ci.m != null && att.ci.m !== ''));
  if (hasIn) {
    const {tin, tout} = attTimes(att, date);
    out.code = 'P'; out.tin = tin; out.tout = tout;
    out.locIn = !!(att.ci.x || att.ci.nogps); out.locOut = !!(att.co && (att.co.x || att.co.nogps));
    out.offIn = delayed(att.ci); out.offOut = delayed(att.co);              // made without internet: the phone's time counts
    out.xIn = !!((out.locIn || out.offIn) && !(att.okCi && att.okCi.ok != null)); out.xInNo = !!(att.okCi && att.okCi.ok === false);
    out.xOut = !!((out.locOut || out.offOut) && !(att.okCo && att.okCo.ok != null)); out.xOutNo = !!(att.okCo && att.okCo.ok === false);
    out.sv = !!(att.ci.sv || (att.co && att.co.sv));
    out.clock = !!(att.ci.c && att.ci.t && Math.abs(att.ci.c - att.ci.t) > 5 * 6e4 && !out.offIn && (att.ci.m == null || att.ci.m === ''));
    out.fixed = !!(att.fix && att.fix.length);
    const nowM = date === today ? bNowMin(date, nowTs) : Infinity;
    if (tout == null) out.forgot = nowM > en + (+set.forgotAfter || 0);
    const sched = rest ? 0 : Math.max(0, shiftWork(sh) - lv.hours);
    out.sched = sched;
    if (!rest) {
      /* minutes of work missed at the start and at the end: the break is not work, so it is not counted as lateness or leaving early */
      const brk = (x, y) => sh.bs && +sh.bm ? Math.max(0, Math.min(y, toMin(sh.bs) + (+sh.bm)) - Math.max(x, toMin(sh.bs))) : 0;
      const late = Math.max(0, Math.floor(tin - s - brk(s, tin)));
      const early = tout != null ? Math.max(0, Math.floor(en - tout - brk(tout, en))) : 0;
      let cover = lv.hours;
      const lateU = Math.max(0, late - cover); cover = Math.max(0, cover - late);
      const earlyU = Math.max(0, early - cover);
      Object.assign(out, {late, early, lateU, earlyU});
    } else Object.assign(out, {late: 0, early: 0, lateU: 0, earlyU: 0});
    if (tout != null) {
      let worked = tout - tin;
      if (sh.bs && +sh.bm) { const b1 = toMin(sh.bs), b2 = b1 + (+sh.bm); worked -= Math.max(0, Math.min(tout, b2) - Math.max(tin, b1)); }
      out.worked = Math.max(0, Math.round(worked));
      out.diff = out.worked - sched;
      out.otOk = att.ot ? +att.ot.min || 0 : 0;
    }
    return out;
  }
  if (lv.day) { out.code = 'L'; return out; }
  if (rest) { out.code = 'R'; return out; }
  if (a.oc) return out;
  if (date > today) return out;
  if (date === today) { const nowM = bNowMin(date, nowTs); out.code = nowM >= s ? 'W' : ''; out.sched = shiftWork(sh) - lv.hours; return out; }
  out.code = 'A'; out.sched = shiftWork(sh) - lv.hours;
  return out;
}
/* counted extra (only approved overtime) and shortage for totals */
function dayTotals(i) {
  if (!i || i.code !== 'P' || i.worked == null) return {work: 0, plus: 0, minus: 0, raw: 0};
  const d = i.diff || 0;
  return {work: i.worked, raw: d, plus: d > 0 ? Math.min(d, i.otOk || 0) : 0, minus: d < 0 ? -d : 0};
}
/* automatic «پابەندی بە کات» score */
function punct(i, set) {
  if (!i) return null;
  if (i.code === 'A') return 0;
  if (i.code !== 'P' || i.rest) return null;
  const [a, b, c] = set.punct || DEF.punct;
  /* with an approved hourly leave, the minutes beyond the leave (coming later or going earlier) are scored like lateness */
  const L = (i.lateU || 0) + (i.hourly > 0 ? i.earlyU || 0 : 0);
  let s = L <= 0 ? 5 : L <= a ? 4 : L <= b ? 3 : L <= c ? 2 : 1;
  if (!(i.hourly > 0) && (i.earlyU || 0) > 0) s = 1;
  return s;
}
const CODE = {P: '√', L: 'ز', R: 'پ', A: 'X', W: '…', '': ''};

/* ---------- leave balance (movement ledger; resets to zero at every period end) ---------- */
function periodOf(date, resets) {
  const rs = (resets && resets.length ? resets : DEF.leave.resets).slice().sort();
  const y = +date.slice(0, 4);
  const ends = [...rs.map(r => `${y - 1}-${r}`), ...rs.map(r => `${y}-${r}`), ...rs.map(r => `${y + 1}-${r}`)].sort();
  const e = ends.find(x => x >= date);
  const prev = ends[ends.indexOf(e) - 1];
  return {s: addDays(prev, 1), e};
}
/* old staff entered by years of service (no hire date) accrue straight away */
function accrualStart(e, set) {
  if (!e.hire) return '1900-01-01';
  return addMonths(e.hire, +set.leave.probM || 0);
}
const monthlyCredit = a => (+a.ld || 0) * (+a.dh || 0) * 60 / 12;
/* How leave is earned (set.leave.mode):
   'period' (the factory's rule): the whole period's leave on its first day — 10 days for full time on 1 January and on 1 July,
            5 of her 4-hour days for half time. Someone who may only earn leave later in the period (a new assignment, or the
            end of probation) gets the rest of the period by whole months, on the first of the next month. When the app itself
            starts in the middle of a period, nothing is added for that period: the opening balances are typed in by hand.
   'month': each month's share on the 1st (annual days × day hours ÷ 12). */
const monthsTo = (c, e) => (+e.slice(0, 4) * 12 + +e.slice(5, 7)) - (+c.slice(0, 4) * 12 + +c.slice(5, 7)) + 1;
function accruals(e, set, from, to) {
  const out = [], st = accrualStart(e, set), sys = set.leave.start || '1900-01-01';
  const mode = (set.leave && set.leave.mode) || 'period';
  const may = d => d >= st && d >= sys && !!asg(e, d);
  for (let m = monthOf(from); m <= monthOf(to); m = nextMonth(m)) {
    const c = m + '-01';
    if (c < from || c > to || !may(c)) continue;
    const a = asg(e, c);
    if (mode === 'month') { out.push({d: c, k: 'acc', min: monthlyCredit(a)}); continue; }
    const p = periodOf(c, set.leave.resets);
    const prev = addMonths(c, -1);
    if (c !== p.s && !(prev >= p.s && prev >= sys && !may(prev))) continue;   // once a period: at its start, or when one starts earning
    out.push({d: c, k: 'acc', per: true, min: Math.round(monthlyCredit(a) * monthsTo(c, p.e))});
  }
  return out;
}
/* one sentence on the rule, for the leave pages and the reports */
const accrualNote = set => ((set.leave && set.leave.mode) || 'period') === 'month'
  ? 'بەشی هەر مانگێک لە یەکەمی مانگ زیاد دەکرێت.'
  : `مۆڵەتی هەموو ماوەکە لە یەکەم ڕۆژی ماوەکەدا دادەنرێت (دەوامی تەواو ${+((+set.leave.defDays || 20) / ((set.leave.resets || []).length || 2)).toFixed(1)} ڕۆژ)؛ ئەوەی بەکارنەهێنرێت لە کۆتایی ماوەکە دەسوتێت.`;
function balance(e, set, ledger, asOf) {
  const p = periodOf(asOf, set.leave.resets);
  const acc = accruals(e, set, p.s, asOf);
  const L = (ledger || []).filter(x => x.d >= p.s && x.d <= p.e);
  const accSum = sum(acc, x => x.min), use = sum(L.filter(x => x.k === 'use'), x => x.min), adj = sum(L.filter(x => x.k !== 'use'), x => x.min);
  return {p, acc, L, accSum, use, adj, total: accSum + use + adj};
}
/* split a day-leave into ledger movements per balance period (minutes are negative) */
function useEntries(e, set, req) {
  if (req.unit === 'hour') return [{d: req.f, k: 'use', min: -(+req.min || 0)}];
  const days = workDays(req.f, req.t || req.f, set), by = new Map();
  for (const d of days) { const p = periodOf(d, set.leave.resets).s, a = asg(e, d) || asg(e, req.f) || {dh: 8}; by.set(p, (by.get(p) || {d, min: 0})); by.get(p).min -= (+a.dh || 8) * 60; }
  return [...by.values()].map(x => ({d: x.d, k: 'use', min: x.min}));
}
function reqMinutes(e, set, r) {
  if (r.unit === 'hour') return +r.min || 0;
  const a = asg(e, r.f) || {dh: 8};
  return workDays(r.f, r.t || r.f, set).length * (+a.dh || 8) * 60;
}
function noticeWarn(set, r, created) {
  const t = set.ltypes.find(x => x.id === r.lt); if (!t || !t.notice) return null;
  const lead = dayDiff(created, r.f), L = set.leave;
  const days = r.unit === 'hour' ? 0 : workDays(r.f, r.t || r.f, set).length;
  const need = r.unit === 'hour' ? +L.noticeHour : days <= (+L.shortMax || 2) ? +L.noticeShort : +L.noticeLong;
  return lead < need ? {need, lead} : null;
}

/* ---------- evaluation templates and monthly result ---------- */
function verAt(tpl, date) {
  const v = (tpl && tpl.v || []).slice().sort((a, b) => a.f < b.f ? -1 : 1);
  if (!v.length) return null;
  let cur = v[0]; for (const x of v) if (x.f <= date) cur = x;
  return cur;
}
function critsAt(tpls, posId, date) {
  const c = verAt(tpls._common, date), p = verAt(tpls[posId], date), rep = (p && p.rep) || '';
  const cl = (c ? c.c : []).filter(x => !rep || (rep === 'sales' && x.auto));   // the daily report keeps punctuality; the monthly form has no shared criteria
  return {cv: c ? c.f : '', pv: p ? p.f : '', rep, list: [...cl.map(x => Object.assign({g: 'c'}, x)), ...(p ? p.c : []).map(x => Object.assign({g: 'p'}, x))]};
}

/* ---------- the salesperson's daily report «فۆرمی هەڵسەنگاندنی ڕۆژانەی فرۆشیار» ----------
   From SREP.from the daily evaluation of the position SREP.pos is the report the person fills in: each of the six tasks
   is a criterion (yes = 5, no = 1, a day closed without a report = 1 for each), punctuality stays automatic. */
const SREP = {pos: 'seller', from: '2026-12-13'};
const SREP_TASKS = [
  ['t1', 'پەیوەندی و بەدواداچوون بۆ کڕیارە کۆن و نوێیەکان'],
  ['t2', 'پێشنیارکردنی بەرهەمەکانی تری کەژ بە کڕیار'],
  ['t3', 'تۆمارکردنی ژمارەی سەردانکەران و کڕیارەکان'],
  ['t4', 'پاکوخاوێنی شوێنی کار و ڕێکخستنی ڕەفەکان'],
  ['t5', 'فێربوونی دوو بەرهەمی کەژ'],
  ['t6', 'ناردنی زانیاریی دوو بەرهەم بۆ سەرپەرشتیار']];
const repVersion = () => ({f: SREP.from, rep: 'sales', c: SREP_TASKS.map(([id, n]) => ({id, n, w: 15, rep: id, d: 'لە ڕاپۆرتی ڕۆژانەی خۆیەوە: بەڵێ = 5، نەخێر = 1'}))});
function withSalesRep(tpls) {
  const t = Object.assign({n: 'فرۆشیار'}, tpls[SREP.pos] || {});
  t.v = [...(t.v || []).filter(x => x.f < SREP.from), repVersion()];
  const k = Object.assign({n: 'فرۆشیاری لق'}, tpls[MKPI.pos] || {}), kv = kpiVersion();
  k.v = [...(k.v || []).filter(x => x.f < kv.f), kv];
  return Object.assign({}, tpls, {[SREP.pos]: t, [MKPI.pos]: k});
}
const repTaker = (e, d) => { const a = asg(e, d); return !!a && a.p === SREP.pos && d >= SREP.from; };
function repEval(r, closed) {
  if (!r && !closed) return null;
  return {rep: true, s: Object.fromEntries(SREP_TASKS.map(([id]) => [id, r && r.t && r.t[id] === true ? 5 : 1]))};
}
/* ---------- a place of work: the factory (geo) or a branch (places); an assignment names it in pl ---------- */
function placeOf(set, pl) {
  const p = pl && ((set || {}).places || []).find(x => x.id === pl);
  const g = (set || {}).geo || {};
  return p ? {id: p.id, n: p.n, lat: p.lat, lng: p.lng, r: p.r} : {id: '', n: 'کارگە', lat: g.lat, lng: g.lng, r: g.r};
}
/* coordinates from a Google Maps link or «35.17, 45.98» */
function parseLatLng(t) {
  t = String(t || '').trim();
  const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),(-?\d+\.\d+)/, /[?&](?:q|ll|query|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i, /^(-?\d{1,2}\.\d+)\s*[,،]\s*(-?\d{1,3}\.\d+)$/];
  for (const re of pats) { const m = t.match(re); if (m) { const lat = +m[1], lng = +m[2]; if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return {lat: +lat.toFixed(6), lng: +lng.toFixed(6)}; } }
  return null;
}

/* ---------- the branch salesperson's monthly form «فۆرمی هەڵسەنگاندنی مانگانەی فرۆشیار» ----------
   From MKPI.from the evaluation of the position MKPI.pos is one form a month, filled in by the supervisor (for محەمەد: بینەر):
   four criteria with their weights, the total out of 100 is the month's result, no daily evaluation. */
const MKPI = {pos: 'bseller', from: '2026-12', tg: {sales: 7000000, honey: 3}};
const MKPI_ROWS = [
  {id: 'k1', n: 'تارگێتی گشتیی فرۆش', w: 40},
  {id: 'k2', n: 'تارگێتی هەنگوین و هەمەچەشنی', w: 30},
  {id: 'k3', n: 'نەبوونی گەڕانەوە و ڕازیبوونی کڕیار', w: 20},
  {id: 'k4', n: 'سیستەم و ڕێکخستنی دوکان', w: 10}];
const MKPI_BANDS = [
  [85, 'نموونەیی / زۆر باش', 'تارگێتەکانی مانگەکەی بە تەواوی و بە شێوەیەکی تەندروست جێبەجێ کردووە.'],
  [70, 'باش / پێویست بە باشترکردن', 'کارەکانی قبووڵکراون، بەڵام پێویستی بە کارکردنی زیاترە لە خاڵە لاوازەکاندا.'],
  [-Infinity, 'لاواز', 'تارگێتی مانگانەی نەپێکاوە و پێویستە چاوخشاندنەوە بە شێوازی کارکردن و مانەوەیدا بکرێت.']];
const kpiTotal = k => { if (!k || !k.s) return null; let t = 0, n = 0; for (const r of MKPI_ROWS) { const v = k.s[r.id]; if (v != null && v !== '' && isFinite(v)) { t += Math.min(r.w, Math.max(0, +v)); n++; } } return n ? Math.round(t * 10) / 10 : null; };
const kpiBand = t => t == null ? null : MKPI_BANDS.find(b => t >= b[0]);
function kpiTaker(e, m) {   // under the monthly form for that month: the position on its last day (or today, for the running month)
  if (!e || m < MKPI.from) return false;
  const days = monthDays(m), a = asg(e, days[days.length - 1]) || days.map(d => asg(e, d)).filter(Boolean).pop();
  return !!a && a.p === MKPI.pos;
}
const kpiVersion = () => ({f: MKPI.from + '-01', rep: 'kpi', c: MKPI_ROWS.map(r => ({id: r.id, n: r.n, w: r.w, d: 'فۆرمی مانگانە: سەرپەرشتیار لە کۆتایی مانگ دەینووسێت'}))});
const repConv = r => r && +r.vis > 0 ? Math.round(+r.buy / +r.vis * 1000) / 10 : null;
const repDone = r => r && r.t ? SREP_TASKS.filter(([id]) => r.t[id] === true).length : 0;
const wsum = list => sum(list, c => +c.w || 0);
function dayScore(crits, scores, punctScore) {
  let t = 0, w = 0;
  for (const c of crits) { const v = c.auto === 'time' ? punctScore : scores && scores[c.id]; if (v == null || v === '') continue; t += +v * (+c.w || 0); w += +c.w || 0; }
  return w ? t / w : null;
}
/* infos: {date: dayInfo}, evals: {date: eval doc} for one employee and month */
function monthEval({e, month, infos, evals, tpls, set, upTo}) {
  const segs = new Map();
  for (const d of monthDays(month)) {
    if (upTo && d > upTo) break;
    const i = infos[d]; if (!i || (i.code !== 'P' && i.code !== 'A')) continue;
    const a = asg(e, d); if (!a) continue;
    const cr = critsAt(tpls, a.p, d), k = `${a.p}|${cr.pv}|${cr.cv}`;
    if (!segs.has(k)) segs.set(k, {p: a.p, pv: cr.pv, cv: cr.cv, crits: cr.list, vals: {}, n: 0, present: 0, from: d, to: d});
    const g = segs.get(k); g.n++; g.to = d; if (i.code === 'P') g.present++;
    const ps = punct(i, set), ev = evals[d];
    for (const c of g.crits) {
      let v = null;
      if (c.auto === 'time') v = ps;
      else if (i.code === 'P' && ev && ev.s && ev.s[c.id] != null && ev.s[c.id] !== '') v = +ev.s[c.id];
      if (v == null) continue;
      (g.vals[c.id] = g.vals[c.id] || []).push(v);
    }
  }
  const out = [...segs.values()].map(g => {
    const rows = g.crits.map(c => { const v = g.vals[c.id] || [], avg = mean(v); return {id: c.id, n: c.n, w: +c.w || 0, g: c.g, auto: c.auto || '', cnt: v.length, avg, wv: avg == null ? null : avg * (+c.w || 0) / 100}; });
    const have = rows.filter(r => r.avg != null), W = sum(have, r => r.w);
    const score = W ? sum(have, r => r.avg * r.w) / W : null;
    return {p: g.p, pv: g.pv, cv: g.cv, from: g.from, to: g.to, n: g.n, present: g.present, rows, score, missing: rows.filter(r => r.avg == null).map(r => r.n)};
  });
  const sc = out.filter(s => s.score != null), N = sum(sc, s => s.n);
  const score = N ? sum(sc, s => s.score * s.n) / N : null;
  return {segs: out, score, pct: score == null ? null : score / 5 * 100, grade: grade(score)};
}

/* ---------- evaluation templates as written in «پێوەرەکانی هەڵسەنگاندنی ڕۆژانەی کارمەندان» ---------- */
const T = (id, n, w, d, x) => Object.assign({id, n, w, d}, x || {});
const TPL_SEED = {
  _common: {n: 'پێوەرە هاوبەشەکان', c: [
    T('time', 'پابەندی بە کات', 10, 'خۆکار: هاتن لە کاتی خۆی، نەڕۆیشتنی پێش کات بێ مۆڵەت', {auto: 'time'}),
    T('coop', 'هاوکاری و ڕەفتار', 10, 'مامەڵەی ڕێزدار لەگەڵ هاوکاران و بەشەکانی تر، قبووڵکردنی ڕێنمایی و تێبینی'),
    T('clean', 'پاکوخاوێنی و سەلامەتی', 10, 'پاکی شوێنی کار و پاککردنەوەی دوای تەواوبوون، بەکارهێنانی دروستی ئامێر، پاکی بەرهەم'),
    T('rules', 'پابەندی بە ڕێنمایی', 10, 'جلی کار، پابەندی بە SOP و ڕێنمایی سەرپەرشتیار، جێبەجێکردنی ئەرک بەبێ بیرخستنەوەی دووبارە')]},
  wrapper: {n: 'کارمەندی پێچانەوەی بنێشت', c: [
    T('prod', 'بەرهەمداری و ئامانجی ڕۆژانە', 20, 'بڕی پێچراو بەراورد بە ئامانجی ڕۆژ، خێرایی لە کار'),
    T('wq', 'کوالێتی پێچانەوە', 20, 'شێوەی ڕێکی پێچانەوە، کەمی هەڵە و دانەی خراپ'),
    T('mat', 'پشکنینی ماددە و کەمکردنەوەی بەفیڕۆدان', 10, 'پشکنینی بنێشت و کاغەز پێش بەکارهێنان، بەفیڕۆنەدانی کەرەستە'),
    T('resp', 'بەرپرسیارێتی و ڕاپۆرتکردنی کێشە', 10, 'ڕاگەیاندنی کێشە لە کاتی خۆی، قبووڵکردنی هەڵە و چاککردنی بۆ دووبارە نەبوونەوە')]},
  packer: {n: 'کارمەندی پڕکردن و بەستەبەندی', c: [
    T('count', 'دروستی ژمارە و کێش', 20, 'ژمارەی دانە یان کێشی دروست لە هەر پاکەت و قوتوویەک'),
    T('label', 'کوالێتی پاکەتکردن و لەیبڵ', 15, 'پاکەتی ڕێک و داخراو، لەیبڵی دروست و ڕێک'),
    T('ontime', 'تەواوکردنی ئۆردەر لە کاتی خۆی', 15, 'ئامادەکردنی ئۆردەری ئەمڕۆ پێش کاتی ناردن'),
    T('waste', 'کەمکردنەوەی بەفیڕۆدانی کەرەستە', 10, 'بەفیڕۆنەدانی پاکەت، قوتوو، لەیبڵ و کەرەستەی بەستەبەندی')]},
  deputy: {n: 'جێگری سەرپەرشتیار', c: [
    T('org', 'ڕێکخستن و دابەشکردنی ئەرک', 15, 'دابەشکردنی دادپەروەرانەی کار بەپێی توانای کارمەندان'),
    T('watch', 'چاودێری بەرهەم و کوالێتی', 15, 'بەدواداچوونی ئامانجی ڕۆژ و پشکنینی کوالێتی پێش ناردن'),
    T('guide', 'ڕێنمایی و فێرکردنی کارمەندان', 10, 'ڕێنمایی دروست و بەڕێز، فێرکردنی کارمەندی نوێ'),
    T('log', 'تۆمار و ڕاپۆرتی ڕۆژانە', 10, 'تۆمارکردنی بەرهەمی ڕۆژ و گەیاندنی کێشە بە سەرپەرشتیار'),
    T('dec', 'بەرپرسیارێتی و بڕیاردان', 10, 'بڕیاری دروست لە کاتی پێویست، هەڵگرتنی بەرپرسیارێتی ئەنجامەکان')]},
  super: {n: 'سەرپەرشتیاری بەش', c: [
    T('plan', 'جێبەجێکردنی پلانی بەرهەمی ڕۆژانە', 15, 'ڕێژەی تەواوبوونی پلانی ئەمڕۆی بەشەکە'),
    T('team', 'بەڕێوەبردنی تیم و دادپەروەری', 15, 'دابەشکردنی ئەرک، چارەسەرکردنی ناکۆکی، ڕێزگرتن و هاندانی کارمەندان'),
    T('qual', 'کوالێتی بەرهەمی بەشەکە', 10, 'کەمی گەڕاندنەوە و هەڵە لە بەرهەمی بەشەکە'),
    T('rep', 'ڕاپۆرت و هەڵسەنگاندنی تیم لە کاتی خۆی', 10, 'ڕاپۆرتی ڕۆژانە و هەڵسەنگاندنی ڕۆژانەی کارمەندان بەبێ دواکەوتن', {hint: 'team'}),
    T('solve', 'بڕیاردان و چارەسەرکردنی کێشە', 10, 'چارەسەرکردنی کێشە پێش گەورەبوون، ئاگادارکردنەوەی بەڕێوەبەر لە کاتی پێویست')]},
  master: {n: 'وەستای بەرهەمهێنان', c: [
    T('sop', 'پابەندی بە ڕەچەتە و SOP', 20, 'ڕێژە و پلەی گەرمی و قۆناغەکان بەپێی ستانداردی پەسەندکراو'),
    T('plan', 'بەرهەم بەپێی پلان', 15, 'بڕی بەرهەمی ئەمڕۆ بەراورد بە پلان'),
    T('batch', 'تۆماری وەجبە (Batch)', 10, 'تۆمارکردنی ماددەی بەکارهاتوو، بڕ و بەرواری هەر وەجبەیەک'),
    T('waste', 'کەمکردنەوەی بەفیڕۆدان', 10, 'ماددەی خاو و بەرهەمی خراپ لە کەمترین ئاستدا'),
    T('care', 'پاراستنی ئامێر و کەرەستە', 5, 'بەکارهێنانی دروست و پاککردنەوەی ئامێر دوای کار')]},
  dataentry: {n: 'بەرپرسی داتا ئێنتری', c: [
    T('acc', 'دروستی تۆماری ئۆردەر و داواکاری', 20, 'تۆمارکردنی ئۆردەری لقەکان بەبێ هەڵە لە بەرهەم و بڕ'),
    T('speed', 'خێرایی گەیاندن بە بەشەکان', 15, 'گەیاندنی ئۆردەر بە بەشەکان هەر لە ڕۆژی وەرگرتن'),
    T('follow', 'بەدواداچوونی کەموکوڕی و دواکەوتن', 15, 'بەدواداچوونی ئۆردەری نەنێردراو و کەموکوڕی تا داخستن'),
    T('rep', 'ڕاپۆرت لە کاتی خۆی', 10, 'ڕاپۆرتی ڕۆژانە و هەفتانەی داواکاری و کڕین بەبێ دواکەوتن')]},
  store: {n: 'کۆگا و ئۆپەراسیۆن', c: [
    T('inout', 'دروستی تۆماری هاتن و دەرچوونی کۆگا', 20, 'تۆمارکردنی هەموو ماددەی هاتوو و دەرچوو، یەکسانی تۆمار و جەرد'),
    T('buy', 'جێبەجێکردنی کڕین و گەیاندن لە کاتی خۆی', 15, 'کڕینی پەسەندکراو و گەیاندنی داواکاری بەبێ دواکەوتن'),
    T('fix', 'بەدواداچوونی چاکسازی', 15, 'چارەسەرکردنی کێشەی ئاو، کارەبا و ئامێر یان گەیاندنی بە تەکنیشیان'),
    T('order', 'ڕێکخستنی کۆگا', 10, 'شوێنی دیاری هەر ماددەیەک، جیاکردنەوەی ماددەی خاو و بەرهەمی تەواوکراو')]},
  seller: {n: 'فرۆشیار', draft: true, c: [
    T('cust', 'مامەڵە لەگەڵ کڕیار', 20, 'پێشوازی و ڕێزگرتن، وەڵامدانەوەی پرسیار، ناساندنی بەرهەم'),
    T('sales', 'فرۆشتن و ئامانجی ڕۆژانە', 15, 'بڕی فرۆشی ئەمڕۆ بەراورد بە ئامانج، پێشنیارکردنی بەرهەمی تر'),
    T('shop', 'ڕێکخستن و پاکی پێشانگا', 15, 'ڕێکخستنی ڕەفەکان، نرخ و لەیبڵی دیار، پاکی شوێن'),
    T('cash', 'تۆماری فرۆش و پارە', 10, 'تۆماری دروستی فرۆش، یەکسانی پارە لەگەڵ تۆمار، ئاگادارکردنەوەی کەمبوونی کاڵا')]}
};
const SCALE = {1: 'زۆر خوار لە چاوەڕوانی؛ کێشەی دووبارە', 2: 'خوار لە چاوەڕوانی', 3: 'ئاسایی؛ ئەوەی لێی چاوەڕوان دەکرێت', 4: 'باشتر لە چاوەڕوانی', 5: 'نایاب؛ نموونە بۆ کەسانی تر'};
const seedTemplates = from => { const o = {}; for (const [id, t] of Object.entries(TPL_SEED)) o[id] = {n: t.n, draft: !!t.draft, v: [{f: from, c: JSON.parse(JSON.stringify(t.c))}], log: []}; return o; };

/* ---------- geography ---------- */
function distM(a, b) {
  const R = 6371000, rad = x => x * Math.PI / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const api = {OFF, pad, addDays, addMonths, dow, dayDiff, monthOf, nextMonth, monthDays, range, bDate, bHM, dayStart, bNowMin, toMin, minHM, sum, mean,
  MONTHS, DAYS, monthName, GRADES, grade, durTxt, hmTxt, DEF, fixSettings, asg, firstDay, shiftOf, shiftWork, isHol, isRest, workDays,
  attTimes, delayed, accrualNote, leaveOn, dayInfo, dayTotals, punct, CODE, periodOf, accrualStart, monthlyCredit, accruals, balance, useEntries, reqMinutes, noticeWarn,
  verAt, critsAt, wsum, dayScore, monthEval, distM, TPL_SEED, SCALE, seedTemplates,
  SREP, SREP_TASKS, withSalesRep, repTaker, repEval, repConv, repDone,
  placeOf, parseLatLng, MKPI, MKPI_ROWS, MKPI_BANDS, kpiTotal, kpiBand, kpiTaker};
root.KZC = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
