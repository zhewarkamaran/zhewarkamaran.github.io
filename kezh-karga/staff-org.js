/* Kezh staff — the factory's structure (هەیکەلی کارگە): built from the directory everyone can read (meta/dir),
   so it follows the staff list by itself. Names and posts only. The viewer's own place is marked «تۆ».
   A small «تیمەکەت» card on an employee's home shows their line up to بینەر and whom to go to. */
(function () {
'use strict';
const {Z, C, U} = window.KZS;
const {esc, deptN, posN, ME, R, isBoss, isOwn, empty} = U;

const MGR = window.KEZH_MGR_NAME || 'ژێوار';
const RANK = {super: 0, master: 1, deputy: 2, dataentry: 3, store: 4};
const rank = p => RANK[p] ?? 9;

/* the active people of the directory */
function staff() {
  return Object.entries(Z.dir || {}).filter(([, d]) => d && d.on && d.d && d.d !== 'mgmt').map(([id, d]) => ({id, n: d.n, d: d.d, p: d.p, sup: d.sup || ''}));
}
const byRank = (a, b) => rank(a.p) - rank(b.p) || a.n.localeCompare(b.n, 'ckb');

/* sections: people grouped by department; a department whose people all answer to one person of another department sits inside that person's card */
function build() {
  const L = staff(), byId = new Map(L.map(x => [x.id, x]));
  const order = (Z.set.depts || []).map(d => d.id);
  const groups = new Map();
  for (const x of L) { if (!groups.has(x.d)) groups.set(x.d, []); groups.get(x.d).push(x); }
  const mk = (d, ppl) => ({d, ppl: ppl.sort(byRank), subs: []});
  const all = new Map([...groups].map(([d, ppl]) => [d, mk(d, ppl)]));
  for (const [d, g] of [...all]) {
    const sups = [...new Set(g.ppl.map(x => x.sup))];
    const host = sups.length === 1 && byId.get(sups[0]);
    if (host && host.d !== d && all.has(host.d)) { all.get(host.d).subs.push(g); all.delete(d); }
  }
  const size = g => g.ppl.length + g.subs.reduce((t, s) => t + s.ppl.length, 0);
  const sorted = [...all.values()].sort((a, b) => size(b) - size(a) || order.indexOf(a.d) - order.indexOf(b.d));
  const exec = sorted.filter(g => g.ppl.every(x => x.sup === 'exec'));
  const fac = sorted.filter(g => !exec.includes(g));
  return {fac, exec, size, total: L.length};
}

/* who the viewer is in the picture */
const meId = () => ME() || '';
const meTag = '<span class="o-me">تۆ</span>';
const pers = (x, cls) => `<div class="o-p ${cls || ''}${x.id === meId() ? ' me' : ''}"><span class="n">${esc(x.n)}${x.id === meId() ? meTag : ''}</span><span class="r">${esc(posN(x.p))}</span></div>`;

function cardHTML(g, size) {
  const mine = g.ppl.some(x => x.id === meId()) || g.subs.some(s => s.ppl.some(x => x.id === meId()));
  const heads = g.ppl.filter(x => rank(x.p) < 2), deps = g.ppl.filter(x => x.p === 'deputy'), rest = g.ppl.filter(x => rank(x.p) > 2);
  const samePost = rest.length > 1 && rest.every(x => x.p === rest[0].p);
  let h = `<section class="o-dept${mine ? ' mine' : ''}"><div class="o-dh"><h3>${esc(deptN(g.d))}</h3><span>${size(g)} کەس</span></div>`;
  h += heads.map(x => pers(x, 'lead')).join('');
  h += deps.map(x => pers(x, 'dep')).join('');
  if (rest.length) h += samePost
    ? `<span class="o-cap">${esc(posN(rest[0].p))}</span><ul class="o-ul">${rest.map(x => `<li class="${x.id === meId() ? 'me' : ''}">${esc(x.n)}${x.id === meId() ? meTag : ''}</li>`).join('')}</ul>`
    : `<div class="o-rest">${rest.map(x => pers(x, 'row')).join('')}</div>`;
  h += g.subs.map(s => `<div class="o-sub"><span class="o-cap">${esc(deptN(s.d))}</span>${s.ppl.map(x => pers(x, 'row')).join('')}</div>`).join('');
  return h + '</section>';
}

function viewOrg() {
  const {fac, exec, size, total} = build();
  if (!total) return `<div class="shead"><h2>هەیکەلی کارگە</h2></div>` + empty('لیستی کارمەندان هێشتا ئامادە نییە.');
  const r = R(), ownMe = r === 'owner' && !Z.viewAs, execMe = r === 'exec' && !Z.viewAs;
  const top = (n, t, me, cls) => `<div class="o-node ${cls}${me ? ' me' : ''}"><span class="n">${esc(n)}${me ? meTag : ''}</span><span class="r">${t}</span></div>`;
  let h = `<div class="shead"><h2>هەیکەلی کارگە</h2></div><div class="o-wrap">`;
  const ex = exec.map(g => cardHTML(g, size)).join('');
  h += `<div class="o-top${exec.length ? ' has-side' : ''}"><div></div><div class="o-mid">${top('بینەر', 'بەڕێوەبەری جێبەجێکار', execMe, 'boss')}<div class="o-fill"></div></div>${exec.length ? `<div class="o-side">${ex}</div>` : '<div></div>'}</div>`;
  h += `<div class="o-v"></div>${top(MGR, 'بەڕێوەبەری کارگە', ownMe, 'mgr')}<div class="o-v"></div>`;
  h += `<div class="o-grid" style="--n:${Math.min(fac.length, 5)}">${fac.map(g => cardHTML(g, size)).join('')}</div>${exec.length ? `<div class="o-exec-m">${ex}</div>` : ''}</div>`;
  return h;
}

/* «تیمەکەت» on an employee's home: the line up to بینەر, the people of the same section, and whom to go to */
function homeTeam() {
  if (isBoss()) return '';
  const me = meId(), d = me && Z.dir[me];
  if (!d || !d.on) return '';
  const L = staff(), dirN = id => (Z.dir[id] || {}).n || '';
  const chain = [];
  if (d.sup === 'exec') chain.push('بینەر');
  else { chain.push('بینەر', MGR); if (d.sup && Z.dir[d.sup]) chain.push(dirN(d.sup)); }
  const mates = L.filter(x => x.d === d.d && x.id !== me).sort(byRank);
  const data = L.filter(x => x.d === 'data').sort(byRank)[0];
  const go = [];
  go.push(['مۆڵەت', d.sup && d.sup !== 'exec' && Z.dir[d.sup] ? `${dirN(d.sup)} ← ${MGR}` : MGR]);
  if (data && data.id !== me) go.push(['داواکاری و کڕین', data.n]);
  return `<div class="box o-home"><div class="row-bar"><h3 style="margin:0">تیمەکەت</h3><button class="btn sm" data-nav="org">هەیکەلی کارگە</button></div>
    <div class="o-chain">${chain.map(n => `<span>${esc(n)}</span>`).join('<i>‹</i>')}<i>‹</i><span class="me">تۆ</span></div>
    <p class="o-line"><b>${esc(deptN(d.d))}</b> · ${esc(posN(d.p))}</p>
    ${mates.length ? `<div class="o-mates">${mates.map(x => `<span>${esc(x.n)}</span>`).join('')}</div>` : ''}
    <dl class="o-go">${go.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div>`;
}

/* styles, kept with the module */
const css = `
.o-wrap{padding-bottom:8px}
.o-node{background:var(--card);border:1.5px solid var(--line);border-radius:14px;padding:9px 18px;text-align:center;width:fit-content;margin:0 auto;position:relative}
.o-node.boss{background:var(--g);border-color:var(--g);color:var(--cr)}
.o-node.mgr{background:var(--g2);border-color:var(--g2);color:var(--cr);padding:12px 24px}
.o-node .n,.o-p .n{display:block;font-size:18px}
.o-node .r{font-size:13.5px;opacity:.85}
.o-v{width:2px;height:20px;background:var(--line);margin:0 auto}
.o-top{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:stretch;gap:0}
.o-mid{display:flex;flex-direction:column}
.o-mid .o-node{margin:0}
.o-fill{flex:1;width:2px;background:var(--line);margin:0 auto}
.o-top.has-side .o-node.boss::after{content:"";position:absolute;top:50%;inset-inline-end:-28px;width:28px;height:2px;background:var(--line)}
.o-side{margin-inline-start:28px;max-width:260px;align-self:start}
.o-exec-m{display:none}
.o-grid{position:relative;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:12px;padding-top:20px;align-items:start}
.o-grid::before{content:"";position:absolute;top:0;inset-inline:calc(50% / var(--n));height:2px;background:var(--line)}
.o-grid>.o-dept::before{content:"";position:absolute;top:-20px;left:50%;width:2px;height:20px;background:var(--line)}
.o-dept{position:relative;background:var(--card);border:1.5px solid var(--line);border-radius:14px;overflow:visible}
.o-dept.mine{border-color:var(--prep)}
.o-dh{background:var(--g);color:var(--cr);padding:8px 12px;border-radius:12px 12px 0 0}
.o-dh h3{margin:0;font-size:16.5px;font-weight:normal;line-height:1.35}
.o-dh span{font-size:13px;opacity:.8}
.o-p{padding:9px 12px;border-bottom:1px solid var(--line)}
.o-p:last-child{border-bottom:0}
.o-p .r{font-size:13px;color:var(--mut)}
.o-p.lead .r{color:var(--prep)}
.o-p.row .n{font-size:16px}
.o-cap{display:block;padding:8px 12px 0;font-size:13px;color:var(--mut)}
.o-ul{list-style:none;margin:0;padding:2px 12px 8px}
.o-ul li{padding:5px 0;border-bottom:1px solid var(--line)}
.o-ul li.me{padding-inline:8px}
.o-ul li:last-child{border-bottom:0}
.o-sub{margin:8px 10px 10px;border:1.5px solid var(--line);border-radius:12px}
.o-sub .o-p{border-bottom:0}
.o-p.me,.o-ul li.me{background:color-mix(in srgb,var(--prep) 16%,var(--card));border-radius:10px}
.o-node.boss.me,.o-node.mgr.me{box-shadow:0 0 0 3px var(--prep)}
.o-me{display:inline-block;font-size:12px;background:var(--prep);color:#fff;border-radius:99px;padding:0 9px;margin-inline-start:8px;vertical-align:2px}
.o-home .o-chain{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:10px 0 6px}
.o-home .o-chain span{background:var(--soft);border-radius:99px;padding:2px 12px;font-size:14.5px}
.o-home .o-chain span.me{background:var(--prep);color:#fff}
.o-home .o-chain i{font-style:normal;color:var(--mut)}
.o-home .o-line{margin:4px 0}
.o-home .o-mates{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 4px}
.o-home .o-mates span{border:1px solid var(--line);border-radius:99px;padding:1px 10px;font-size:14px}
.o-home .o-go{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:10px 0 0}
.o-home .o-go div{background:var(--soft);border-radius:10px;padding:6px 10px}
.o-home .o-go dt{font-size:12.5px;color:var(--mut)}.o-home .o-go dd{margin:0}
@media(max-width:1000px){.o-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.o-grid::before,.o-grid>.o-dept::before{display:none}}
@media(max-width:620px){.o-grid{grid-template-columns:minmax(0,1fr)}.o-top{grid-template-columns:minmax(0,1fr)}.o-top>div:first-child,.o-side,.o-fill{display:none}.o-mid .o-node{margin:0 auto}.o-top.has-side .o-node.boss::after{display:none}.o-exec-m{display:grid;gap:12px;margin-top:22px;padding-top:16px;border-top:2px solid var(--line)}}
`;
const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

KZS.reg({
  views: {org: viewOrg},
  homes: [{o: 2, f: homeTeam}]
});
KZS.org = {build, staff};
})();
