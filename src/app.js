// Page code. The calculation is in model.js, all words are in lang.js.
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NF = {}, nf = (x, d = 0) => (NF[LANGS[LI][2] + d] = NF[LANGS[LI][2] + d] || new Intl.NumberFormat(LANGS[LI][2], { minimumFractionDigits: d, maximumFractionDigits: d })).format(x);
const KEY = 'lsl-picker', DEF = { game: 'ETS2', truck: 'daf.2021', sc: 'flat', fuel: 'any', fa: 1, kind: '', ret: 'any', rated: 1, tuned: 0, unit: '', engine: '', box: '', k: 1, c: '', oc: 0, tr: '', ot: 0, tm: 7, ch: 0, km: '' };
let S = { ...DEF }, res, ref, pick = [], cur, recom;
const ICON = {
  eco: '<path d="M5 19c0-9 5-14 15-14 0 10-5 15-12 15-2 0-3-1-3-1zm0 0c2-4 5-7 9-9"/>', bal: '<path d="M12 4v16M7 20h10M4 8h16M4 8l-2 6h5zM20 8l-3 6h5z"/>',
  flex: '<path d="M3 17c4 0 4-10 9-10s5 10 9 10M3 21h18"/>', pull: '<path d="M2 20l7-13 4 7 2-3 7 9z"/>' };
const icon = id => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[id]}</svg>`;

const truck = () => D.T.find(t => t.id === S.truck && t.game === S.game) || D.T.find(t => t.game === S.game);
const set = () => truck();
const cls = () => truck().bus ? 'BUS' : S.game;
const imp = () => (S.unit || (S.game === 'ATS' ? 'us' : 'si')) === 'us';
const uSpeed = v => imp() ? nf(v / 1.609344) + ' mph' : nf(v) + ' ' + tx('kmh');
const uFuel = l => imp() ? nf(235.2146 / l, 1) + ' mpg' : nf(l, 1) + ' ' + tx('l100');
const pct = s => s + (LANGS[LI][0] === 'en' ? '%' : '\u00a0%'), grade = x => pct(nf(x, x % 1 ? 1 : 0));
const cash = (x, d = 0) => { const c = S.game === 'ATS' ? '$' : '€'; return ['de', 'es'].includes(LANGS[LI][0]) ? nf(x, d) + ' ' + c : c + nf(x, d); };
const dist = km => imp() ? tx('kMi', nf(Math.round(km / 16093.44) * 10)) : tx('kKm', nf(km / 1000));
const axle = b => (b[3].match(/(\d\.\d+)(?::1)?\)?\s*$/) || [0, String(b[1])])[1];
// Load: the user gives only the cargo. Truck and trailer come from the game files. S.oc / S.ot = cargo / trailer chosen by the user.
const LB = 2204.6226, sc = () => D.sc[cls()].find(x => x.id === S.sc) || D.sc[cls()][0];
const trl = () => cls() === 'BUS' || S.tr === 'none' ? null : S.tr === 'own' ? { m: +S.tm, lim: 0, type: 'own' } : trailerOf(S.game, S.tr);
const mass = () => { const t = truck().ch[S.ch][1] / 1000, tr = trl(), m = tr ? tr.m : 0, c = S.tr === 'none' && cls() !== 'BUS' ? 0 : +S.c; return { t, m, c, tr, empty: t + m, all: t + m + c, room: tr && tr.lim ? tr.lim - m : 0 }; };
const uNum = t => imp() ? nf(t * LB) : nf(t, Math.abs(t * 10 % 1) < 1e-6 || Math.abs(t * 10 % 1) > 1 - 1e-6 ? (Math.abs(t - Math.round(t)) < 1e-6 ? 0 : 1) : 2);
const uTon = t => imp() ? nf(t * LB) + ' lb' : nf(t, 2) + ' ' + tx('ton');
// Typed number: "22,5", "22.5", "44 000", "44,000", "44.000". Masses in t never have thousands.
const read = s => { s = s.replace(/[\s\u00a0\u202f]/g, ''); if (imp()) s = s.replace(/[.,](?=\d{3}(\D|$))/g, ''); s = s.replace(',', '.'); const x = parseFloat(s); return isFinite(x) && x >= 0 ? Math.min(x / (imp() ? LB : 1), 250) : null; };
// Fill the parts that the user did not choose
function fit() {
  const s = sc(), n = truck().ch.length; if (!(+S.ch >= 0 && +S.ch < n)) S.ch = 0; S.ch = +S.ch;
  if (cls() !== 'BUS' && !['none', 'own'].includes(S.tr) && (!+S.ot || !trailerOf(S.game, S.tr))) { S.tr = s.tr; S.ot = 0; }
  if (!+S.oc || S.c === '' || !isFinite(S.c)) { S.oc = 0; S.c = S.tr === 'none' && s.c == null ? 0 : scenarioCargo(s, truck().ch[S.ch][1] / 1000, trl(), imp() ? 100 / LB : .1); }
}
const job = () => ({ km: +S.km || D.own, fp: D.fp[S.game], t: mass().all, v: +S.v, hill: +S.hill, roll: +S.roll, start: +S.start, ret: sc().ret, empty: mass().empty });
const filter = () => ({ fuel: S.fuel, kind: S.kind || 'any', ret: S.ret, rated: +S.rated, tuned: +S.tuned, engine: S.engine === '' ? null : +S.engine, box: S.box || null });

function useScenario(id) { const s = D.sc[cls()].find(x => x.id === id) || D.sc[cls()][0]; Object.assign(S, { sc: s.id, v: s.v, hill: s.hill, roll: s.roll, start: s.start }); if (s.load) { S.oc = S.ot = 0; S.tr = ''; } fit(); }
function load() {
  // Conditions saved before the choice "any fuel" have no fa: diesel there was only the old default
  const old = o => { if (!o.fa) delete o.fuel; return o; };
  try { S = { ...DEF, ...old(JSON.parse(localStorage.getItem(KEY) || '{}')) }; } catch (e) { }
  if (location.hash.length > 2) S = { ...S, ...old(Object.fromEntries(new URLSearchParams(location.hash.slice(1)))) };
  S.k = Math.min(3, Math.max(0, +S.k || 0));
  if (!D.T.some(t => t.game === S.game)) Object.assign(S, { game: D.T[0].game, truck: '', v: '', ch: 0, oc: 0, ot: 0, tr: '', box: '', engine: '' });   // this game was taken away: usual conditions of the other one
  S.truck = truck().id; clean();
  // A pinned engine is saved as a number: not valid after the data changed
  const db = D.v; if (S.db !== db) { S.engine = ''; S.db = db; } delete S.src; delete S.t; if (S.oc) S.c = +S.c; S.tm = +S.tm || 7;
  if (![S.v, S.hill, S.roll, S.start].every(x => x !== '' && isFinite(x))) useScenario(S.sc); else fit();
}
// Locks must exist for this truck
function clean() {
  if (S.engine !== '' && !set().e.includes(+S.engine)) S.engine = '';
  if (S.box && !set().b.some(b => D.G[b[0]].n === S.box)) S.box = '';
  if (!set().e.some(i => D.E[i].t === S.fuel)) S.fuel = 'any';
}
// Language: the saved choice, else the language of the browser, else English
function setLang(id) { LI = Math.max(0, LANGS.findIndex(l => l[0] === id)); try { localStorage.setItem(KEY + '-lang', LANGS[LI][0]); } catch (e) { } }
function firstLang() { let v; try { v = localStorage.getItem(KEY + '-lang'); } catch (e) { }
  const has = x => LANGS.some(l => l[0] === x); setLang(has(v) ? v : (navigator.languages || [navigator.language]).map(x => String(x).slice(0, 2)).find(has) || 'en'); }
// Steam folders. SRC comes from the program: g = game, s = ok | nomods | none | off, p = library, n of = our mods, miss = [brand, Workshop id]
let srcMsg = '';
const act = (a, g, k) => `<button type="button" class="lk" data-a="${a}" data-g="${g}">${tx(k)}</button>`;
function sources() {
  const row = x => { const st = { ok: () => tx('srcOk', x.n, x.of, `<span style="white-space:nowrap">${x.d}</span>`), nomods: () => tx('srcNomods'), none: () => tx('srcNone'), off: () => tx('srcOff') }[x.s]();
    return `<div class="srow"><b>${x.g}</b> ${st}${x.p ? `<span class="path">${esc(x.p)}</span>` : ''}${x.miss.length ? `<div>${tx('srcMiss')}${x.miss.map(m => `<a target="_blank" rel="noopener noreferrer" href="https://steamcommunity.com/sharedfiles/filedetails/?id=${m[1]}">${esc(m[0])}</a>`).join(', ')}</div>` : ''}<div>${
      x.s === 'off' ? act('add', x.g, 'srcAdd') : act('pick', x.g, x.p ? 'srcOther' : 'srcPick') + act('skip', x.g, 'srcSkip')}</div></div>`; };
  $('src').innerHTML = 'Steam' + SRC.map(x => ` <span class="st ${x.s}">${x.g}</span>`).join(''); $('src').setAttribute('aria-label', tx('src'));
  $('srcBox').innerHTML = SRC.map(row).join('') + `<p>${tx('srcHint')}<br>${tx('upVer', VER.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1.$2.$3 $4:$5'))}</p>`; upUI();
  const q = SRC.find(x => x.s === 'none') || SRC.find(x => x.s === 'nomods'); $('ask').hidden = !q && !srcMsg;
  $('ask').innerHTML = (q ? `<span>${tx(q.s === 'none' ? 'askNone' : 'askNomods', q.g)}</span>${q.s === 'none' ? act('pick', q.g, 'srcPick') : act('box', q.g, 'srcMods')}${act('skip', q.g, 'srcSkip')}` : '') + (srcMsg ? `<small>${srcMsg}</small>` : '');
}
// New version of the program: a small text in the header, only the click starts it. st = new | run | text key of the error
let upSt = '';
function upUI() { const x = $('up'); x.hidden = !upSt; x.innerHTML = upSt === 'new' ? `${tx('upNew')}<button type="button" class="lk" id="upGo">${tx('upGo')}</button>` : upSt === 'run' ? tx('upRun') : upSt ? tx('ue.' + upSt) : '';
  if (upSt === 'new') $('upGo').onclick = async () => { const set = s => { upSt = s; upUI(); }; set('run'); let r = 'net'; try { r = await (await fetch('/update', { method: 'POST', headers: { 'X-LSL': '1' } })).text(); } catch (e) { }
    if (r === 'none') return set(''); if (r !== 'ok') return set(TX['ue.' + r] ? r : 'net');
    for (let i = 0; i < 40; i++) { await new Promise(f => setTimeout(f, 500)); try { const v = await (await fetch('/version', { cache: 'no-store' })).text(); if (v && v !== VER) return location.reload(); } catch (e) { } } set('start'); }; }
fetch('/new').then(r => r.ok ? r.text() : '').then(v => { if (v) { upSt = 'new'; upUI(); } }).catch(() => { });
const box = on => { $('srcBox').hidden = !on; $('src').setAttribute('aria-expanded', on); };
$('src').onclick = () => box($('srcBox').hidden);
document.addEventListener('click', async e => { const b = e.target.closest('[data-a][data-g]'); if (!b) { if (!e.target.closest('.srcw')) box(false); return; }
  const { a, g } = b.dataset; if (a === 'box') return box(true);
  let r = 'gone'; try { const x = await fetch(`/${a}?game=${g}&title=${encodeURIComponent(tx('srcTitle', g))}`, { method: 'POST', headers: { 'X-LSL': '1' } }); if (x.ok) r = await x.text(); } catch (e) { }
  if (r === 'ok') return location.reload(); if (r === 'cancel') return;
  if (r === 'other') { try { sessionStorage.setItem(KEY + '-msg', g); } catch (e) { } return location.reload(); }
  srcMsg = tx('pk.' + r, g); box(false); sources(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('srcBox').hidden) { box(false); $('src').focus(); } });
try { const g = sessionStorage.getItem(KEY + '-msg'); if (g) { sessionStorage.removeItem(KEY + '-msg'); srcMsg = g; } } catch (e) { }
if (typeof EventSource !== 'undefined') window.alive = new EventSource('/alive');   // the program stops when this line to the page ends
function texts() {
  document.documentElement.lang = LANGS[LI][0]; document.title = tx('title');
  document.querySelectorAll('[data-t]').forEach(x => x.textContent = tx(x.dataset.t, x.dataset.a)); document.querySelectorAll('[data-ta]').forEach(x => x.setAttribute('aria-label', tx(x.dataset.ta)));
  seg('lang', LANGS, LANGS[LI][0]); sources();
  $('lang').onclick = e => { const b = e.target.closest('button'); if (!b) return; setLang(b.dataset.v); texts(); if (D.T.length) { controls(); draw(); } $('lang').querySelector('.on').focus(); };
}
let sv;
function save() { clearTimeout(sv); sv = setTimeout(saveNow, 300); }   // not at each step of a slider: the browser limits this
addEventListener('pagehide', () => saveNow());
function saveNow() { clearTimeout(sv); const q = new URLSearchParams(S).toString(); try { localStorage.setItem(KEY, JSON.stringify(S)); history.replaceState(null, '', '#' + q); } catch (e) { } }

const seg = (id, opts, val, fn) => { $(id).innerHTML = opts.map(([v, l]) => `<button type="button" aria-pressed="${v === val}" class="${v === val ? 'on' : ''}" data-v="${v}">${l}</button>`).join('');
  $(id).onclick = e => { const b = e.target.closest('button'); if (b) { fn(b.dataset.v); all(); } }; };
const opts = (rows, val) => rows.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(val) ? ' selected' : ''}>${esc(l)}</option>`).join('');

const byName = (a, b) => a[1].localeCompare(b[1], LANGS[LI][0], { numeric: true });
function controls() {
  const t = truck(), st = set();
  const have = ['ETS2', 'ATS'].filter(g => D.T.some(x => x.game === g)); $('game').parentNode.hidden = have.length < 2;
  seg('game', have.map(g => [g, g]), S.game, v => { if (v === S.game) return; S.game = v; S.truck = v === 'ATS' ? 'peterbilt.389' : 'daf.2021'; S.ch = S.ot = 0; S.tr = ''; S.engine = S.box = ''; clean(); useScenario(S.sc); });
  const by = {}; D.T.filter(x => x.game === S.game).forEach(x => (by[x.brand] = by[x.brand] || []).push(x));
  $('truck').innerHTML = Object.entries(by).map(([b, l]) => `<optgroup label="${esc(b)}">${opts(l.map(x => [x.id, x.name]), t.id)}</optgroup>`).join('');
  $('cntHint').textContent = `${cnt(st.e.length, 'nEng')}, ${cnt(st.b.length, 'nVar')}`;
  $('sc').innerHTML = D.sc[cls()].map(s => `<button type="button" class="chip-btn ${s.id === S.sc ? 'on' : ''}" aria-pressed="${s.id === S.sc}" data-v="${s.id}">${loc(s.name)}</button>`).join('');
  $('sc').onclick = e => { const b = e.target.closest('button'); if (b) { useScenario(b.dataset.v); all(); } };
  const mx = { v: [40, cls() === 'ETS2' ? 100 : 121, 1] };
  loadUI();
  for (const id of ['v', 'hill', 'roll', 'start']) { const el = $(id); if (mx[id]) [el.min, el.max, el.step] = mx[id]; el.step = id === 'v' ? 'any' : el.step; el.value = S[id]; }
  outputs();
  $('km').innerHTML = opts([100, 300, 500, 1000].map(x => [x * 1000, dist(x * 1000)]), +S.km || D.own);
  $('fuel').innerHTML = opts([['any', tx('fAny')]].concat([...new Set(st.e.map(i => D.E[i].t))].sort().map(x => [x, tx(x)])), S.fuel);
  $('kind').value = filter().kind; $('ret').value = S.ret; $('rated').checked = +S.rated; $('tuned').checked = +S.tuned;
  $('engine').innerHTML = opts([['', tx('anyE')]].concat([...new Set(st.e)].map(i => [i, D.E[i].n]).sort(byName)), S.engine);
  $('box').innerHTML = opts([['', tx('kAny')]].concat([...new Set(st.b.map(b => D.G[b[0]].n))].sort().map(n => [n, n])), S.box);
  seg('unit', [['si', tx('uSI')], ['us', tx('uUS')]], imp() ? 'us' : 'si', v => { S.unit = v; });
}
const LEN = L => imp() ? nf(L / .3048) + ' ft' : nf(L, 1) + ' ' + tx('m');
function loadUI() {
  const bus = cls() === 'BUS', ty = D.tr[S.game], now = trl();
  $('trBox').hidden = bus; $('cL').textContent = tx(bus ? 'pax' : 'cargo');
  const id = S.tr === 'none' || S.tr === 'own' ? S.tr : now ? now.type : '';
  $('tr').innerHTML = opts(ty.map(t => [t.id, loc(t.name)]).concat([['own', tx('trOwn')], ['none', tx('trNone')]]), id);
  const t = ty.find(x => x.id === id); $('tv').hidden = !t; $('tmBox').hidden = id !== 'own';
  if (t) $('tv').innerHTML = opts(t.v.map(v => [v.id, `${loc(v.c)}, ${LEN(v.L)}, ${cnt(v.a, 'nAx')}${v.x ? ', ' + loc(v.x) : ''}`]), S.tr);
  $('cU').textContent = $('tmU').textContent = imp() ? 'lb' : tx('ton'); $('tmT').value = uNum(+S.tm); $('cT').value = uNum(mass().c); $('cT').disabled = $('c').disabled = id === 'none';
  $('ch').innerHTML = opts(truck().ch.map((c, i) => [i, `${c[0]}, ${uTon(c[1] / 1000)}`]), S.ch); sumUI();
}
function sumUI() {
  const w = mass(), bus = cls() === 'BUS', max = bus ? 8 : w.room || 100, el = $('c'); el.min = 0; el.max = max; el.step = 'any'; el.value = w.c;
  const row = (k, n, x) => `<i class="${k}"></i><span>${n}</span><span>${x}</span>`;
  $('sum').innerHTML = `<div class="mix" aria-hidden="true"><i style="flex:${w.t}"></i>${w.tr ? `<i style="flex:${w.m}"></i>` : ''}<i class="cg" style="flex:${w.c}"></i></div><div class="mixl">${row('', tx(bus ? 'bus' : 'tractor') + ' ' + truck().ch[S.ch][0], (truck().like ? '≈ ' : '') + uTon(w.t))}${w.tr ? row('t2', tx('emptyTr'), uTon(w.m)) : ''}${row('cg', tx(bus ? 'pax' : 'cargo'), uTon(w.c))}<b>${tx('total')}</b><span>${uTon(w.all)}</span></div>${w.room && w.c > w.room + .005 ? `<p class="lim">▲ ${tx('limit', uTon(w.room))}</p>` : ''}`;
}
function outputs() { $('vO').textContent = uSpeed(+S.v); $('hillO').textContent = grade(+S.hill); $('rollO').textContent = pct(nf(+S.roll, 1)); $('startO').textContent = pct(nf(+S.start)); }

// Rev counter: scale to the engine limit, lit arc = working window, needle = cruise
function gauge(o, e) {
  const max = Math.ceil(e.lim / 500) * 500, A = n => Math.PI * (1.12 - 1.24 * n / max), P = (n, r) => [100 + r * Math.cos(A(n)), 88 - r * Math.sin(A(n))].map(x => x.toFixed(1)).join(' ');
  const arc = (a, b, r) => `M${P(a, r)}A${r} ${r} 0 ${A(a) - A(b) > Math.PI ? 1 : 0} 1 ${P(b, r)}`; let t = '';
  for (let n = 0; n <= max; n += 100) t += `<path class="tk${n % 500 ? '' : ' big'}" d="M${P(n, n % 500 ? 68 : 65)}L${P(n, 72)}"/>`;
  for (let n = 0; n <= max; n += 500) { const [x, y] = P(n, 54).split(' '); t += `<text x="${x}" y="${+y + 4}" text-anchor="middle">${n / 100}</text>`; }
  return `<svg class="gauge" viewBox="14 6 172 108" aria-hidden="true"><path class="rim" d="${arc(0, max, 78)}"/><path class="red" d="${arc(e.lim, max, 78)}"/><path class="lit" d="${arc(e.hi[0], e.pw[1], 78)}"/>${t}<path class="ndl" d="M${P(o.rpm, -10)}L${P(o.rpm, 70)}"/><circle class="hub" cx="100" cy="88" r="7"/></svg>`;
}
const cnt = (n, key) => { const [a, b, c] = tx(key).split('|'), x = n % 100, y = n % 10; return nf(n) + ' ' + (!c ? (n === 1 ? a : b) : x > 10 && x < 20 ? c : y === 1 ? a : y > 1 && y < 5 ? b : c); };
const use = x => !x.ok ? tx('noGo') : x.fuel ? uFuel(x.fuel) : nf(x.kw / x.v * 100) + ' ' + tx('kwh100');
const dist100 = () => tx(imp() ? 'per100mi' : 'per100km');
const bar = (l, v) => `<div><span>${l}</span><i><b style="width:${v.toFixed(0)}%"></b></i><span>${v.toFixed(0)}</span></div>`;
function cards() {
  $('cards').innerHTML = STRATS.map((s, k) => { const o = pick[k]; if (!o) return ''; const e = D.E[o.ei], g = D.G[o.b[0]], bad = ['hill', 'need', 'start', 'rate'].map(n => o.faults.find(f => f[0] === n)).find(Boolean);
    return `<button type="button" class="pick s-${s.id}" role="radio" aria-checked="${k === S.k}" data-k="${k}"><span class="ttl">${tx('st.' + s.id)}${icon(s.id)}</span>${gauge(o, e)}<span class="rpm">${nf(o.rpm)} <small>${tx('atCruise')}</small></span><span class="eng">${esc(e.n)}</span><span class="gb">${esc(g.n)}</span>
      <span class="ax"><small>${tx('axleLow')}</small>${axle(o.b)}</span><span class="bars">${bar(tx('mE'), o.sE)}${bar(tx('mP'), o.sP)}${bar(tx('mF'), o.sF)}${bar(tx('mD'), o.sD)}</span>${bad ? `<span class="no">✕ ${tx('no.' + bad[0])}</span>` : ''}</button>`; }).join('');
  $('cards').onclick = e => { const b = e.target.closest('.pick'); if (b) { S.k = +b.dataset.k; cur = null; draw(); } };
}

function measure(ei, b) { const e = prepEngine(D.E[ei]), g = D.G[b[0]], o = evaluate(e, g, b[1], job(), wheel(truck())); o.ei = ei; o.b = b;
  if (o.ok) { loads(o, e, g, b[1], truck(), job(), wheel(truck())); const c = cost(o, e, job()) || Infinity; marks(o, e, g, job(), Math.min(ref.best, c), ref.top, Math.min(res.best, c), res.reach, ref.gate, res.top); } return o; }
const FAULT = {
  start: o => ['bad', tx('f.start', pct(nf(o.start)), pct(nf(+S.start)))],
  roll: o => o.reach ? ['warn', tx('f.rollMax', pct(nf(o.top, 1)), pct(nf(+S.roll, 1)), pct(nf(o.reach, 1)))] : ['warn', tx('f.roll', pct(nf(o.top, 1)), pct(nf(+S.roll, 1)))],
  gear: o => ['warn', tx('f.gear', o.gear, o.N)],
  rpm: () => ['warn', tx('f.rpm')],
  rate: (o, e, g) => ['bad', tx('f.rate', nf(e.nm), nf(g.nm))],
  ret: () => ['info', tx('f.ret')],
  hill: () => ['bad', tx('f.hill')] };

// Minimum requirements: what this setup does not meet, and the list for the load of the page
const hp = kw => nf(kw / .73549875), upg = g => pct(nf(g, g % 1 ? 2 : 0));
const MISS = { kw: m => tx('f.nKw', hp(m[1]), hp(m[2])), start: m => tx('f.nStart', pct(nf(m[1], 1)), pct(nf(m[2]))), up: m => tx('f.nUp', upg(m[3]), m[1] ? uSpeed(m[1]) : tx('noGo'), uSpeed(m[2])),
  t30: m => tx('f.nT', uSpeed(48.28032), isFinite(m[1]) ? nf(m[1]) : '∞', nf(m[2])), t60: m => tx('f.nT', uSpeed(96.56064), isFinite(m[1]) ? nf(m[1]) : '∞', nf(m[2])) };
const missNotes = o => o.miss.filter(m => m[0] !== 'start' || !o.faults.some(f => f[0] === 'start')).map(m => ['bad', MISS[m[0]](m)]).concat(o.gate > 0 && o.def <= o.gate + .02 ? [['info', tx('f.nNone')]] : []);
function needLine() { const J = job(), q = needs(truck(), J), l = [];
  if (q.kw) l.push(tx('nKw', hp(q.kw))); for (const u of q.up) l.push(tx('nUp', uSpeed(u.v), upg(u.grade))); if (q.start) l.push(tx('nStart', pct(nf(q.start))));
  if (q.t30) l.push(tx('nT', uSpeed(48.28032), nf(q.t30))); if (q.t60) l.push(tx('nT', uSpeed(96.56064), nf(q.t60)));
  return `<p class="need">${tx(S.game === 'ATS' ? 'nUS' : 'nEU', uTon(J.t), l.join('; '))}</p>`; }

function why(o) {
  const J = job(), res = o.hill >= J.v - .01 && o.hillGear === o.gear ? tx('whySame', grade(J.hill)) : o.hill >= J.v - .01 ? tx('whyFull', grade(J.hill), o.hillGear) : o.hill ? tx('whySlow', grade(J.hill), uSpeed(o.hill), o.hillGear) : '';
  return tx('why', uSpeed(J.v), nf(o.rpm), o.gear, o.N, pct(nf(o.load * 100)), pct(nf(o.top, 1))) + ' ' + res;
}
function delta(o, f, d, unit = '') { if (!recom || !recom.ok || o === recom) return ''; const x = f(o) - f(recom); return Math.abs(x) < .5 * 10 ** -d ? '' : `<span class="dl up">${x > 0 ? '+' : '−'}${nf(Math.abs(x), d)}${unit}</span>`; }

function detail() {
  const st = set(), o = cur, e = D.E[o.ei], g = D.G[o.b[0]], k = S.k;
  const engines = [...new Set(st.e)].filter(i => fits(D.E[i], g) || i === o.ei).map(i => [i, D.E[i].n]).sort(byName);
  const boxes = [...new Set(st.b.filter(b => fits(e, D.G[b[0]])).map(b => b[0]))].map(i => [i, D.G[i].n + (D.G[i].rt ? ' · ' + tx('retTag') : '')]).sort(byName);
  const sib = st.b.filter(b => b[0] === o.b[0]).sort((a, b) => a[1] - b[1]), own = o !== recom;
  const all = sib.map(b => b === o.b ? o : measure(o.ei, b)), top = Math.max(...all.map(x => x.ok ? x.rel[k] : 0));
  const notes = !o.ok ? [['bad', tx('noCruise')]] : o.faults.flatMap(f => f[0] === 'need' ? missNotes(o) : [FAULT[f[0]](o, e, g)]);
  if (o.ok && !notes.length) notes.push(['good', tx('allOk')]);
  if (!g.nm) notes.push(['info', tx('noRate')]); else if (g.q) notes.push(['info', tx('codeRate', nf(g.nm))]);
  const stat = (l, v, s) => `<div class="stat"><div class="lbl">${l}</div><div class="val">${v.replace(new RegExp(` (${tx('kwh100')}|${tx('kmh')}|${tx('l100')}|mph|mpg)`), ' <small>$1</small>')}</div><div class="sub">${s}</div></div>`;
  const alt = rank(ref, k, 12, true), lead = ref.list.reduce((a, x) => x.cost && (!a || x.cost < a.cost) ? x : a, null), mile = imp() ? 1.609344 : 1;
  if (ref !== res) { if (recom && !alt.some(x => x.ei === recom.ei)) alt.push(recom);   // the pinned engine is always in the table
    if (o.ok && o.cost && lead && o.cost - lead.cost >= 1) notes.push(['info', tx(imp() ? 'pinMi' : 'pinKm', cash((o.cost - lead.cost) * mile), D.E[lead.ei].n)]); }
  const short = tx('sh.' + STRATS[k].id);
  $('detail').innerHTML = `
  <section class="panel"><div class="panel-head"><h2>${own ? tx('ownBuild') : tx('st.' + STRATS[k].id)}</h2><div class="btn-row">
    ${own ? `<button type="button" class="btn secondary" id="back">${tx('back')}</button>` : ''}<button type="button" class="btn primary" id="copy">${tx('copy')}</button></div></div>
    <div class="build"><div class="field"><label for="dE">${tx('engine')}</label><select class="select filled" id="dE">${opts(engines, o.ei)}</select></div>
      <div class="field"><label for="dG">${tx('box')}</label><select class="select filled" id="dG">${opts(boxes, o.b[0])}</select></div>
      <div class="field"><label for="dA">${tx('axle')}</label><select class="select filled" id="dA">${opts(sib.map((b, i) => [i, axle(b)]), sib.indexOf(o.b))}</select></div></div>
    ${o.ok ? `<p class="why">${why(o)}</p>` : ''}<div class="notes">${notes.map(n => `<span class="badge ${n[0]}">${n[1]}</span>`).join('')}</div>${o.ok ? needLine() : ''}
    ${o.ok ? `<div class="facts">
      ${stat(tx('sRpm'), nf(o.rpm) + delta(o, x => x.rpm, 0), tx('sRpmS', o.gear, o.N) + (o.gear > 1 ? tx('sRpmF', uSpeed(o.from)) : ''))}
      ${stat(tx('sTop'), pct(nf(o.top, 1)) + delta(o, x => x.top, 1), tx('sTopS'))}
      ${stat(tx('sHill'), (o.hill ? uSpeed(o.hill) : tx('noGo')) + delta(o, x => x.hill / (imp() ? 1.609344 : 1), 0), o.hill ? tx('sHillS', o.hillGear, nf(o.hillRpm)) : '')}
      ${stat(tx('sStart'), pct(o.start >= 60 ? tx('over60') : nf(o.start)), tx('sStartS'))}
      ${o.fuel ? stat(tx('sFuel'), uFuel(o.fuel) + delta(o, x => 100 * x.fuel / recom.fuel, 1, pct('')), tx('sFuelS', uFuel(o.game))) : stat(tx('sEn'), nf(o.kw / job().v * 100) + ' ' + tx('kwh100'), tx('sEnS'))}
      ${stat(tx('mF'), nf(o.sF) + delta(o, x => x.sF, 0), tx('sFlexS', uTon(o.light.t), use(o.light), uTon(o.heavy.t), use(o.heavy), o.heavy.hill ? uSpeed(o.heavy.pace) : tx('noGo')))}
      ${stat(tx('mD'), nf(o.sD) + delta(o, x => x.sD, 0), tx('sWheelS', nf(imp() ? o.shifts : o.shifts / 1.609344), dist100(), uSpeed(job().v), isFinite(o.acc) ? nf(o.acc) : '–', grade(job().hill), uSpeed(o.down)))}
      ${stat(tx('sPrice'), cash(e.price + o.b[2]), tx('sPriceS', cash(o.b[2])) + (o.cost ? tx(imp() ? 'sCostMi' : 'sCostKm', cash(o.cost * (imp() ? 1.609344 : 1))) : ''))}</div>` : ''}</section>
  ${o.ok ? `<div class="two"><section class="panel"><div class="panel-head"><h2>${tx('cPull')}</h2></div><div class="chart" id="c1"></div>
    <div class="lg"><span><i style="--c:var(--a)"></i>${tx('gCruise')}</span><span><i style="--c:var(--gear)"></i>${tx('gOther')}</span><span><i style="--c:var(--flat)"></i>${tx('gFlat')}</span><span><i class="d" style="--c:var(--hill)"></i>${tx('gHill', grade(+S.hill))}</span></div></section>
    <section class="panel"><div class="panel-head"><h2>${tx('cEng')}</h2></div><div class="chart" id="c2"></div>
    <div class="lg"><span><i style="--c:var(--a)"></i>${tx('gTq')}</span><span><i class="b" style="--c:var(--win)"></i>${tx('gWin')}</span></div></section></div>` : ''}
  <section class="panel"><div class="panel-head"><h2>${tx('axles')}</h2><span class="muted">${tx('axlesS', short)}</span></div>
    <div class="axles">${all.map((x, i) => `<button type="button" data-i="${i}" class="${x.b === o.b ? 'on' : ''} ${x.ok && x.rel[k] === top && top > 0 ? 'best' : ''}" title="${x.ok ? tx('axT', nf(x.score[k]), x.gear, x.N) : tx('axNo')}">
      <span class="col"><b style="height:${x.ok ? x.rel[k].toFixed(0) : 0}%"></b></span><span class="r">${axle(x.b)}</span><span>${nf(x.topRpm)}</span></button>`).join('')}</div></section>
  <div class="sec-label">${tx('others', short)}</div>
  <div class="table-shell"><div class="table-scroll"><table class="grid dense"><thead><tr><th>${tx('engine')}</th><th>${tx('box')}</th>${['axle', 'thRpm', 'thTop', 'thHill', 'thFuel', 'thPrice', 'thMark'].map(x => `<th class="num">${tx(x)}</th>`).join('')}</tr></thead><tbody>
    ${alt.map((x, i) => `<tr data-i="${i}" tabindex="0" class="${x.ei === o.ei && x.b === o.b ? 'on' : ''}"><td class="cell-main">${esc(D.E[x.ei].n)}</td><td>${esc(D.G[x.b[0]].n)}</td><td class="num">${axle(x.b)}</td><td class="num">${nf(x.rpm)}</td><td class="num">${pct(nf(x.top, 1))}</td><td class="num">${uSpeed(x.hill)}</td><td class="num">${x.fuel ? uFuel(x.fuel) : tx('electric')}</td><td class="num">${cash(D.E[x.ei].price + x.b[2])}</td><td class="num">${nf(x.score[k])}</td></tr>`).join('')}</tbody></table></div></div>
  <section class="panel" style="margin-top:16px"><details class="how"><summary>${tx('how')}</summary><ul>${[tx('h.data', nf(ref.list.length)), tx('h.mass') + (truck().like ? tx('h.like') : ''), tx('h.drag', nf(wheel(truck()), 3)), tx('h.need'), tx('h.gear'), tx('h.fuel'),
      tx('h.eco', dist(job().km), imp() ? tx('prGal', cash(job().fp * 3.785412, 2)) : tx('prL', cash(job().fp, 2))), tx('h.load'), tx('h.wheel'), tx('h.str', cash(HOUR[S.game]))].map(x => `<li>${x}</li>`).join('')}</ul></details></section>`;
  $('dE').onchange = ev => { cur = measure(+ev.target.value, o.b); draw(); };
  $('dG').onchange = ev => { const c = st.b.filter(b => b[0] === +ev.target.value), want = o.b[1] * g.r[g.r.length - 1];   // keep the cruise rpm as near as possible
    const rt = D.G[+ev.target.value].r, l = rt[rt.length - 1]; cur = measure(o.ei, c.reduce((a, b) => Math.abs(b[1] * l - want) < Math.abs(a[1] * l - want) ? b : a)); draw(); };
  $('dA').onchange = ev => { cur = measure(o.ei, sib[+ev.target.value]); draw(); };
  document.querySelector('.axles').onclick = ev => { const b = ev.target.closest('button'); if (b) { const x = document.querySelector('.axles').scrollLeft; cur = all[+b.dataset.i]; draw(); document.querySelector('.axles').scrollLeft = x; } };
  const row = ev => { const r = ev.target.closest('tr[data-i]'); if (r && (ev.type === 'click' || ev.key === 'Enter')) { cur = alt[+r.dataset.i]; draw(); $('detail').scrollIntoView({ block: 'start', behavior: 'smooth' }); } };
  document.querySelector('table.grid tbody').onclick = row; document.querySelector('table.grid tbody').onkeydown = row;
  if (own) $('back').onclick = () => { cur = null; draw(); };
  $('copy').onclick = () => { const s = `${truck().name}\n${tx('engine')}: ${e.n}\n${tx('cpBuild')}: ${o.b[3]}\n${mass().tr ? tx('cpCargo', uTon(mass().c)) : ''}${uTon(mass().all)}, ${uSpeed(+S.v)}` + (o.ok ? tx('cpRpm', nf(o.rpm), o.gear) : '');
    const done = m => { $('toast').textContent = m; $('toast').hidden = false; clearTimeout(done.t); done.t = setTimeout(() => $('toast').hidden = true, 3000); };
    const old = () => { const x = document.createElement('textarea'); x.value = s; document.body.append(x); x.select(); const ok = document.execCommand('copy'); x.remove(); return ok ? Promise.resolve() : Promise.reject(); };
    (navigator.clipboard ? navigator.clipboard.writeText(s).catch(old) : old()).then(() => done(tx('copied')), () => done(tx('copyNo'))); };
  if (o.ok) { chartPull(o, e, g); chartEngine(o, e, g); }
}

const step = (max, n) => { const p = 10 ** Math.floor(Math.log10(max / n)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => max / x <= n); };
const line = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('');
function frame(W, H, L, B, xmax, ymax, X, Y, xl, yl, x0 = 0) {
  const sx = step(xmax - x0, 7), sy = step(ymax, 5); let s = '';
  for (let y = 0; y <= ymax + 1e-9; y += sy) s += `<line class="gl" x1="${L}" x2="${W - 8}" y1="${Y(y)}" y2="${Y(y)}"/><text x="${L - 8}" y="${Y(y) + 4}" text-anchor="end">${nf(y)}</text>`;
  for (let x = Math.ceil(x0 / sx) * sx; x <= xmax + 1e-9; x += sx) s += `<text x="${X(x)}" y="${H - B + 18}" text-anchor="middle">${nf(x)}</text>`;
  return s + `<text x="${W - 8}" y="${H - 4}" text-anchor="end">${xl}</text><text x="${L - 34}" y="12">${yl}</text>`;
}
function hover(box, W, X, inv, fn) {
  const svg = box.querySelector('svg'), tip = document.createElement('div'), cr = svg.querySelector('.cross'); tip.className = 'tipbox'; tip.hidden = true; box.append(tip);
  svg.onpointermove = ev => { const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W, x = inv(px), h = fn(x); tip.hidden = !h; cr.style.display = h ? '' : 'none'; if (!h) return;
    cr.setAttribute('x1', X(x)); cr.setAttribute('x2', X(x)); tip.innerHTML = h; const l = ev.clientX - r.left; tip.style.left = (l > r.width - tip.offsetWidth - 20 ? l - tip.offsetWidth - 14 : l + 14) + 'px'; tip.style.top = Math.max(0, ev.clientY - r.top - 60) + 'px'; };
  svg.onpointerleave = () => { tip.hidden = true; cr.style.display = 'none'; };
}
function chartPull(o, e, g) {
  const box = $('c1'), W = Math.max(330, box.clientWidth), H = W < 500 ? 280 : 350, L = 44, B = 40, R = wheel(truck()), J = job(), m = J.t * 1000, q = imp() ? 1.609344 : 1, d = o.b[1];
  const xmax = Math.ceil(J.v * 1.18 / q / 5) * 5, ymax = Math.max(drag(m, J.v, J.hill) * 2, force(e, g.r[o.gear - 1], d, o.rpm, R) * 1.6) / 1000;
  const X = v => L + v / xmax * (W - L - 8), Y = f => 22 + (1 - f / ymax) * (H - B - 22);
  let s = frame(W, H, L, B, xmax, ymax, X, Y, tx('xSpeed', imp() ? 'mph' : tx('kmh')), tx('yPull')) + `<clipPath id="cp"><rect x="${L}" y="20" width="${W - L - 8}" height="${H - B - 20}"/></clipPath><g clip-path="url(#cp)">`;
  const road = gr => line(Array.from({ length: 61 }, (_, i) => { const v = xmax * i / 60; return [X(v), Y(drag(m, v * q, gr) / 1000)]; }));
  s += `<path class="flat" d="${road(0)}"/><path class="hillr" d="${road(J.hill)}"/>`;
  g.r.forEach((r, i) => { const p = []; for (let n = e.lo[0]; n <= e.pw[1]; n += 15) p.push([X(kmhAt(n, r * d, R) / q), Y(force(e, r, d, n, R) / 1000)]); s += `<path class="gear${i === o.gear - 1 ? ' on' : ''}" d="${line(p)}"/>`; });
  s += '</g>'; const f0 = drag(m, J.v, 0) / 1000, cx = X(J.v / q), right = cx > W - 150;
  s += `<line class="cross" y1="22" y2="${H - B}" style="display:none"/><circle class="dot" cx="${cx}" cy="${Y(f0)}" r="6"/><text class="strong" x="${cx + (right ? -10 : 10)}" y="${Y(f0) - 10}" text-anchor="${right ? 'end' : 'start'}">${tx('pCruise', o.gear)}</text>`;
  if (o.hill) { const hx = X(o.hill / q), hy = Y(drag(m, o.hill, J.hill) / 1000), hr = hx > W - 150; s += `<circle class="dot h" cx="${hx}" cy="${hy}" r="6"/><text class="strong" x="${hx + (hr ? -10 : 10)}" y="${hy - 10}" text-anchor="${hr ? 'end' : 'start'}">${tx('pHill', o.hillGear)}</text>`; }
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${tx('cPull')}">${s}</svg>`;
  hover(box, W, X, px => (px - L) / (W - L - 8) * xmax, v => { if (v < 1 || v > xmax) return ''; let b = -1, bf = 0; g.r.forEach((r, i) => { const n = rpmAt(v * q, r * d, R); if (n < e.lo[0] || n > e.pw[1]) return; const f = force(e, r, d, n, R); if (f > bf) { bf = f; b = i; } });
    if (b < 0) return ''; const gr = 100 * Math.tan(Math.asin(Math.max(-.9, Math.min(.9, (bf - drag(m, v * q, 0)) / (m * G0)))));
    return `<b>${uSpeed(v * q)}</b>${tx('tBest', b + 1, nf(rpmAt(v * q, g.r[b] * d, R)))}<br>${tx('tPull', nf(bf / 1000, 1))}<br>${tx('tGrade', pct(nf(Math.max(0, gr), 1)))}`; });
}
function chartEngine(o, e, g) {
  const box = $('c2'), W = Math.max(300, box.clientWidth), H = W < 500 ? 280 : 350, L = 48, B = 40, r = g.r[o.gear - 1], x0 = 500, xmax = e.lim, T = n => torque(e, r, n);
  let tm = 0; for (let n = x0; n <= xmax; n += 5) tm = Math.max(tm, T(n)); const ymax = tm * 1.15, X = n => L + (n - x0) / (xmax - x0) * (W - L - 8), Y = t => 22 + (1 - t / ymax) * (H - B - 22);
  const p = []; for (let n = x0; n <= xmax; n += 10) p.push([X(n), Y(T(n))]); const need = o.kw * 9549.2966 / o.rpm, cx = X(o.rpm), a = e.hi[0], right = cx > W / 2;
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${tx('cEngA')}"><rect class="win" x="${X(a)}" y="22" width="${X(e.pw[1]) - X(a)}" height="${H - B - 22}"/>${frame(W, H, L, B, xmax, ymax, X, Y, tx('xRpm'), tx('yTq'), x0)}
    <path class="gear on" d="${line(p)}"/><line class="flat" x1="${cx}" x2="${cx}" y1="${Y(need)}" y2="${Y(T(o.rpm))}"/><line class="cross" y1="22" y2="${H - B}" style="display:none"/><circle class="dot" cx="${cx}" cy="${Y(need)}" r="6"/>
    <text class="strong" x="${cx + (right ? -10 : 10)}" y="${Y(need) + 18}" text-anchor="${right ? 'end' : 'start'}">${tx('pNeed', nf(need))}</text><text class="strong" x="${cx + (right ? -10 : 10)}" y="${(Y(need) + Y(T(o.rpm))) / 2 + 4}" text-anchor="${right ? 'end' : 'start'}">${tx('pRes', nf(T(o.rpm) - need))}</text></svg>`;
  hover(box, W, X, px => x0 + (px - L) / (W - L - 8) * (xmax - x0), n => n < x0 || n > xmax ? '' : `<b>${nf(n)} ${tx('rpm')}</b>${nf(T(n))} ${tx('nm')}<br>${nf(T(n) * n / 9549.2966)} ${tx('kw')} (${nf(T(n) * n / 9549.2966 / .7457)} hp)`);
}

// Nothing fits: buttons with the conditions that are in the way
let found = [];
const WAY = { kind: () => tx('box') + ': ' + tx('kAny'), ret: () => tx('ret') + ': ' + tx('rAny'), engine: () => tx('pinE') + ': ' + tx('anyE'), box: () => tx('pinB') + ': ' + tx('kAny'),
  fuel: () => tx('fuel') + ': ' + tx('fAny'), rated: () => tx('wOff', tx('rated')), tuned: () => tx('tuned') };
function nothing() {
  if (!found.length) return tx('noneW');
  return tx(Object.keys(found[0].ch).length > 1 ? 'none2' : 'noneS') + `<div class="ways">${found.map((w, i) => { const o = rank(w.res, S.k, 1)[0];
    return `<button type="button" class="btn" data-w="${i}">${Object.entries(w.ch).map(([k, v]) => esc(WAY[k](v))).join(' + ')}<small>${tx('wBest', esc(D.E[o.ei].n), esc(o.b[3]))}</small></button>`; }).join('')}</div>`;
}
$('detail').addEventListener('click', ev => { const b = ev.target.closest('[data-w]'); if (!b) return;
  for (const [k, v] of Object.entries(found[+b.dataset.w].ch)) S[k] = v == null ? '' : v; all(); });

function draw() {
  document.body.className = 's-' + STRATS[S.k].id; save(); recom = pick[S.k]; if (!cur) cur = recom; cards();
  if (!recom) { $('cards').innerHTML = ''; $('detail').innerHTML = `<section class="panel empty"><b>${tx('none')}</b>${nothing()}</section>`; return; }
  detail();
}
// A pinned engine or box is also compared with everything else that fits the conditions (ref). Nothing fits: also the way out
function* steps() { const f = filter(), J = job(), t = truck(), r = yield* searchSteps(t, t, J, f), out = { res: r, ref: r, found: [] };
  if (f.engine != null || f.box) { const a = out.ref = yield* searchSteps(t, t, J, { ...f, engine: null, box: '' }); a.best = Math.min(a.best, r.best);
    for (const o of r.list) marks(o, D.E[o.ei], D.G[o.b[0]], J, a.best, a.top, r.best, r.reach, a.gate, r.top); }
  if (!r.list.length) out.found = yield* waysSteps(t, t, J, f);
  out.pick = STRATS.map((_, k) => rank(r, k, 1)[0]); return out; }
function show(x) { ({ res, ref, found, pick } = x); cur = null; draw(); }
let turn = 0, busy = false, again = false;
function calc() { turn++; again = false; show(whole(steps())); }
// While a slider moves: calculate in parts of 6 ms, so that the slider stays smooth. A change during the calculation starts it again after the end
const pause = (() => { const c = new MessageChannel(); let go; c.port1.onmessage = () => go(); return () => new Promise(f => { go = f; c.port2.postMessage(0); }); })();
async function flow() {
  if (busy) { again = true; return; } busy = true;
  try { do { again = false; const id = ++turn, it = steps(); let x, t = performance.now();
      while (id === turn && !(x = it.next()).done) if (performance.now() - t > 6) { await pause(); t = performance.now(); }
      if (id === turn) show(x.value); await new Promise(f => requestAnimationFrame(f)); } while (again); } finally { busy = false; }
}
function all() { controls(); calc(); }
const soon = flow;
$('c').oninput = ev => { const x = +ev.target.value, top = +ev.target.max; const c = x >= top - 1e-6 ? top : imp() ? Math.round(x * LB / 500) * 500 / LB : Math.round(x * 2) / 2; if (c === S.c) return; S.c = c; S.oc = 1; $('cT').value = uNum(c); sumUI(); ev.target.value = x; soon(); };
$('cT').oninput = ev => { const x = read(ev.target.value); if (x == null) return; S.c = x; S.oc = 1; sumUI(); soon(); };
$('tmT').oninput = ev => { const x = read(ev.target.value); if (x == null) return; S.tm = x; S.oc = 1; sumUI(); soon(); };
for (const id of ['cT', 'tmT']) { $(id).onfocus = ev => ev.target.select(); $(id).onchange = () => loadUI(); $(id).onkeydown = ev => { if (ev.key === 'Enter') ev.target.blur(); }; }
$('tr').onchange = ev => { const v = ev.target.value, t = D.tr[S.game].find(x => x.id === v), was = trl(); S.ot = 1;
  // keep the size as near as possible to the trailer before
  S.tr = !t ? v : (was && was.a ? t.v.reduce((a, b) => { const d = x => (loc(x.c) === loc(was.c) ? 0 : 50) + 5 * Math.abs(x.a - was.a) + Math.abs(x.L - was.L); return d(b) < d(a) ? b : a; }) : t.v.find(x => x.a === 3) || t.v[0]).id;
  fit(); loadUI(); calc(); };
$('tv').onchange = ev => { S.tr = ev.target.value; S.ot = 1; fit(); loadUI(); calc(); };
$('ch').onchange = ev => { S.ch = +ev.target.value; fit(); loadUI(); calc(); };
for (const id of ['v', 'hill', 'roll', 'start']) $(id).oninput = ev => { let x = +ev.target.value;
  if (id === 'v') x = imp() ? Math.round(x / 1.609344) * 1.609344 : Math.round(x); if (x === S[id]) return; S[id] = x; outputs(); soon(); };
$('truck').onchange = ev => { const was = cls(); S.truck = ev.target.value; S.ch = 0; S.engine = S.box = ''; S.kind = ''; clean(); if (was !== cls()) { S.oc = S.ot = 0; S.tr = ''; useScenario(''); } fit(); all(); };
for (const id of ['fuel', 'kind', 'ret', 'engine', 'box', 'km']) $(id).onchange = ev => { S[id] = ev.target.value; calc(); };
for (const id of ['rated', 'tuned']) $(id).onchange = ev => { S[id] = +ev.target.checked; calc(); };
$('reset').onclick = () => { S = { ...DEF, game: S.game, truck: S.truck, k: S.k, db: S.db }; useScenario(''); all(); };
let rs; addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => cur && cur.ok && (chartPull(cur, D.E[cur.ei], D.G[cur.b[0]]), chartEngine(cur, D.E[cur.ei], D.G[cur.b[0]])), 120); });
firstLang(); if (srcMsg) srcMsg = tx('pk.bad', srcMsg);
if (D.T.length) { load(); texts(); all(); }
else { texts(); document.querySelector('.ctl').hidden = true; document.querySelector('.lay').style.display = 'block'; const no = () => $('detail').innerHTML = `<section class="panel empty"><b>${tx('empty')}</b>${tx('emptyS')}</section>`; no(); $('lang').addEventListener('click', no); }
