// Drivetrain model. No page code here: node can test it (test_model.js).
// Road load, wheel radius: lsl_config.json "road". Shift limits: MPS & BSFC 1.5, section 2 (adaptive off).
const G0 = 9.81;
const wheel = t => t.bus ? D.road.wheel_r_bus : D.road.wheel_r_truck;
const rpmAt = (kmh, ratio, R) => kmh / 3.6 / (2 * Math.PI * R) * 60 * ratio;
const kmhAt = (rpm, ratio, R) => rpm / 60 / ratio * 2 * Math.PI * R * 3.6;
// Resistance in N. m in kg, v in km/h, grade in %
function drag(m, v, grade) {
  const a = Math.atan(grade / 100), w = v / 3.6;
  return m * G0 * (D.road.crr * Math.cos(a) + Math.sin(a)) + 0.5 * D.road.rho * D.road.cda * w * w;
}
function table(nm, curve, lim) {
  const T = new Float32Array(Math.ceil(lim) + 2); let i = 0;
  for (let n = 0; n < T.length; n++) {
    if (n < curve[0][0] || n > curve[curve.length - 1][0]) continue;
    while (i < curve.length - 2 && n > curve[i + 1][0]) i++;
    const [a, x] = curve[i], [b, y] = curve[i + 1];
    T[n] = nm * (x + (y - x) * (n - a) / (b - a));
  }
  return T;
}
function prepEngine(e) {
  if (e.T) return e;
  e.T = table(e.nm, e.c, e.lim);
  e.S = e.sn ? table(e.sn, e.sc, e.lim) : e.T;
  e.tmax = Math.max(e.nm, e.sn || 0); e.kw = 0;
  for (const A of [e.T, e.S]) for (let n = 0; n < A.length; n++) e.kw = Math.max(e.kw, A[n] * n / 9549.2966);
  return e;
}
// Full-load torque in a gear. The second curve works in gears with a ratio up to sr.
const torque = (e, r, n) => n < 0 || n > e.lim ? 0 : (e.sn && r <= e.sr + 1e-6 ? e.S : e.T)[Math.round(n)] || 0;
const lower = (e, g, N) => e.lo[0] + g / (N - 1) * (e.hi[0] - e.lo[0]);   // g from 0
const upper = (e, g, N) => e.lo[1] + g / (N - 1) * (e.hi[1] - e.lo[1]);
const force = (e, r, d, n, R) => torque(e, r, n) * r * d * D.road.eta / R;

// Lowest rpm at which the game puts a gear in on a flat road (MPS & BSFC 1.5, section 2.2, with the smallest gap)
function entry(e, g) {
  const N = g.r.length;
  return g.r.map((x, i) => { if (!i) return 0; const land = upper(e, i - 1, N) * x / g.r[i - 1];
    return Math.max(land, (land + lower(e, i, N)) / 2 + D.gap.gap_up); });
}
// Lowest share of the maximum torque after an upshift, upper half of the gears (shift_map.py flag F)
function landing(e, g) {
  const r = g.r, N = r.length; let low = 1;
  for (let i = Math.max(0, (N >> 1) - 1); i < N - 1; i++) {
    const s = r[i] / r[i + 1], U = upper(e, i, N), n = Math.max(U, s * ((U / s + lower(e, i + 1, N)) / 2 + D.gap.gap_up));
    let best = i + 1;
    for (let t = i + 2; t < N; t++) if (n * r[t] / r[i] >= lower(e, t, N) + 10) best = t;
    const m = Math.min(n, e.lim) * r[best] / r[i];
    low = Math.min(low, torque(e, r[best], m) / (e.sn && r[best] <= e.sr + 1e-6 ? e.sn : e.nm));
  }
  return low;
}
// Fuel at part load: Willans line through the full-load point. bsfc(T) = 200 x k x (1 + f/T) / (1 + f/Tref)
// Tref = the strongest rating of the same engine (same k, friction, volume): one block has one fuel map, so all its ratings use the same fuel at the same load
const refs = new Map(), block = e => [e.k, e.res, e.vol].join();
function tref(e) {
  if (!refs.size) for (const x of D.E) refs.set(block(x), Math.max(refs.get(block(x)) || 0, x.nm, x.sn || 0));
  return refs.get(block(e));
}
function bsfc(e, T) { const f = D.fr * e.res; return 200 * e.k * (1 + f / T) / (1 + f / tref(e)); }
// Fuel of the game for each kWh against rpm: measured in ATS with two engines, 2026-12-27 (MPS & BSFC 1.5, section 4.6). Flat up to 1350 rpm
const GAME_RPM = [[1350, 1], [1450, 1.03], [1550, 1.05], [1650, 1.08], [1750, 1.11], [1950, 1.19]];
function gameRpm(n) { const P = GAME_RPM; if (n <= P[0][0]) return 1; let i = 1; while (i < P.length - 1 && n > P[i][0]) i++;
  const [a, x] = P[i - 1], [b, y] = P[i]; return x + (y - x) * (n - a) / (b - a); }
// Money for 100 km: fuel + purchase price spread over the distance of ownership
const cost = (o, e, job) => o.fuel ? o.fuel * job.fp + ((e.price || 0) + (o.b[2] || 0)) / job.km * 100 : null;

function evaluate(e, g, d, job, R, ent = entry(e, g)) {
  const r = g.r, N = r.length, m = job.t * 1000, o = {};
  const flat = drag(m, job.v, 0);
  // Cruise gear with adaptive off: the highest gear that the game puts in at this speed and that has the pull for a flat road
  let c = -1;
  for (let i = N - 1; i >= 0; i--) {
    const n = rpmAt(job.v, r[i] * d, R);
    if (n > e.lim) break;
    if (n >= ent[i] && force(e, r[i], d, n, R) >= flat) { c = i; break; }
  }
  o.topRpm = rpmAt(job.v, r[N - 1] * d, R);
  if (c < 0) { o.ok = false; return o; }
  o.ok = true; o.gear = c + 1; o.N = N; o.rpm = rpmAt(job.v, r[c] * d, R);
  const F = force(e, r[c], d, o.rpm, R);
  o.top = 100 * Math.tan(Math.asin(Math.min(.99, Math.max(0, (F - flat) / (m * G0)))));
  o.kw = flat * job.v / 3.6 / 1000 / D.road.eta;
  o.load = o.kw * 9549.2966 / o.rpm / (F * R / (r[c] * d * D.road.eta));
  if (e.k) {
    const T = o.kw * 9549.2966 / o.rpm;
    o.fuel = o.kw * bsfc(e, T) / D.rho / job.v * 100;           // l/100 km, real-engine physics
    o.game = o.kw * 200 * e.k * gameRpm(o.rpm) / D.rho / job.v * 100;   // l/100 km, the game
  }
  // Highest steady speed on the hill, best gear inside the working rpm range
  const hf = v => { let b = -1, bf = 0; for (let i = 0; i < N; i++) { const n = rpmAt(v, r[i] * d, R);
      if (n < e.lo[0] || n > e.pw[1]) continue; const f = force(e, r[i], d, n, R); if (f > bf) { bf = f; b = i; } } return [b, bf]; };
  o.hill = 0; o.hillGear = 0;
  for (let v = job.v; v >= 3; v -= 1) { const [b, f] = hf(v); if (b >= 0 && f >= drag(m, v, job.hill)) { o.hill = v; o.hillGear = b + 1; break; } }
  // Shown gear: the highest one that holds this speed on the hill above its lower shift limit (no downshift without need)
  if (o.hill) for (let i = N - 1; i >= 0; i--) { const n = rpmAt(o.hill, r[i] * d, R);
    if (n >= lower(e, i, N) && n <= e.pw[1] && force(e, r[i], d, n, R) >= drag(m, o.hill, job.hill)) { o.hillGear = i + 1; break; } }
  o.hillRpm = o.hill ? rpmAt(o.hill, r[o.hillGear - 1] * d, R) : 0;
  // Start: clutch closes at 800 rpm (or idle if higher). Converter multiplies the torque.
  const Fs = torque(e, r[0], Math.max(D.clutch, e.idle || 0)) * (g.stall || 1) * r[0] * d * D.road.eta / R;
  o.start = 100 * Math.tan(Math.asin(Math.min(.7, Math.max(0, Fs / (m * G0) - D.road.crr))));
  // Flexibility: 36 cases, 3 masses x 3 speeds x 4 grades. 1 = held without a downshift, 0.5 = with one, 0 = speed falls
  const E = job.empty; let s = 0;
  for (const mt of [Math.min(E, job.t), (Math.min(E, job.t) + job.t) / 2, job.t]) for (const v of [job.v, job.v - 10, job.v - 25]) {
    let rest = -1; const ns = r.map(x => rpmAt(v, x * d, R));
    for (let i = N - 1; i >= 0; i--) if (ns[i] >= ent[i]) { rest = i; break; }
    if (rest < 0) continue;
    for (const gr of [0, 1, 2, 3]) {
      const need = drag(mt * 1000, v, gr);
      for (let i = rest; i >= 0; i--) { if (ns[i] > e.pw[1]) break;
        if (force(e, r[i], d, ns[i], R) >= need) { s += i === rest ? 1 : .5; break; } }
    }
  }
  o.flex = s / 36;
  return o;
}

// Weights: economy, pull, flexibility. Names: lang.js, st.<id>
const STRATS = [
  { id: 'eco', w: [.80, .08, .12] },
  { id: 'bal', w: [.40, .32, .28] },
  { id: 'flex', w: [.20, .20, .60] },
  { id: 'pull', w: [.05, .80, .15] },
];
const clamp = (x, a = 0, b = 100) => Math.min(b, Math.max(a, x));

// Three marks 0-100, then faults that are the same for every strategy
// best = lowest cost of all engines for this truck. own = lowest cost inside the pinned choice: it sets the order and o.rel, or an expensive pinned engine has economy 0 everywhere
function marks(o, e, g, job, best, own = best) {
  o.cost = cost(o, e, job);
  const eco = b => o.cost ? clamp(100 - 8 * 100 * (o.cost / b - 1)) : 50, rel = eco(own);
  o.sE = eco(best);
  o.sP = 100 * (.6 * o.hill / job.v + .4 * Math.min(1, o.top / 3));
  o.sF = 100 * (.8 * o.flex + .2 * clamp((o.land - .6) / .35, 0, 1));
  const F = [];
  if (o.start < job.start) F.push(['start', 40 * (1 - o.start / job.start) + 5]);
  if (o.top < job.roll) F.push(['roll', 25 * (1 - o.top / job.roll)]);
  if (o.gear < o.N) F.push(['gear', 12]);
  const cap = e.hi[0] + .65 * (e.pw[1] - e.hi[0]);
  if (o.rpm > cap) F.push(['rpm', Math.min(30, (o.rpm - cap) / 10)]);
  if (over(e, g)) F.push(['rate', 10 + 100 * (e.nm / g.nm - 1)]);
  if (job.ret && !g.rt) F.push(['ret', 6]);
  if (!o.hill) F.push(['hill', 40]);
  o.faults = F; o.pen = F.reduce((a, x) => a + x[1], 0);
  const sum = E => STRATS.map(s => s.w[0] * E + s.w[1] * o.sP + s.w[2] * o.sF - o.pen), raw = sum(rel);
  o.score = sum(o.sE).map(x => clamp(x)); o.rel = raw.map(x => clamp(x));
  // Order: a drivetrain that climbs the hill is always above one that does not. No clamp here, or hard cases all become 0.
  o.ord = raw.map(x => x - (o.hill ? 0 : 1000));
  return o;
}

// Box rating against the torque of the lower gears. The second (higher) torque works only in the top gears: the maker made it for this box.
const over = (e, g) => g.nm && e.nm > g.nm * 1.001;
const fits = (e, g) => (e.t === 'electric') === (g.kind === 'e') && (!g.sf || g.sf.includes(e.f));

// road = AMT and manual, without converter boxes
const kindOk = (want, k) => k === 'e' || want === 'any' || (want === 'road' ? k !== 'c' : k === want);

// Masses in t. The game: truck kerb weight + empty trailer + cargo, nothing for fuel.
const trailerOf = (game, id) => { for (const t of D.tr[game] || []) for (const v of t.v) if (v.id === id) return { ...v, type: t.id }; return null; };
// Cargo of a scenario: its usual total mass minus truck and trailer, but not above the limit of the trailer. q = rounding step in t
function scenarioCargo(s, truckT, tr, q = .1) {
  if (s.c != null) return s.c;
  const room = Math.max(0, (tr && tr.lim ? tr.lim : Infinity) - (tr ? tr.m : 0));
  return Math.max(0, Math.min(Math.round((s.t - truckT - (tr ? tr.m : 0)) / q) * q, Math.floor(room / q + 1e-6) * q));
}

// All pairs of one truck. set = {e:[...], b:[[gearset, axle, price, name]]}
function search(truck, set, job, f) {
  const R = wheel(truck), out = [], cache = new Map(); let best = Infinity;
  for (const ei of new Set(set.e)) {
    const e = prepEngine(D.E[ei]);
    if (f.engine != null ? ei !== f.engine : (!f.tuned && e.a) || (f.fuel === 'petrol' ? e.t !== 'petrol' : e.t !== f.fuel)) continue;
    for (const b of set.b) {
      const g = D.G[b[0]];
      if (!fits(e, g)) continue;
      if (f.box ? g.n !== f.box : (!f.tuned && g.a && g.kind !== 'c') || !kindOk(f.kind, g.kind)) continue;
      if ((f.ret === 'yes' && !g.rt) || (f.ret === 'no' && g.rt)) continue;
      if (f.rated && !f.box && over(e, g)) continue;
      const key = ei + ':' + b[0]; if (!cache.has(key)) cache.set(key, [entry(e, g), landing(e, g)]);
      const [ent, land] = cache.get(key), o = evaluate(e, g, b[1], job, R, ent);
      if (!o.ok) continue;
      o.land = land; o.ei = ei; o.b = b;
      if (o.fuel) best = Math.min(best, cost(o, e, job));
      out.push(o);
    }
  }
  for (const o of out) marks(o, D.E[o.ei], D.G[o.b[0]], job, best);
  return { list: out, best };
}
// Best first. Equal marks: the lower price wins. One row for each engine + ratio set + axle, or one for each engine.
function rank(res, k, limit, perEngine) {
  const price = o => D.E[o.ei].price + o.b[2], seen = new Set(), rows = [];
  for (const o of [...res.list].sort((a, b) => Math.abs(b.ord[k] - a.ord[k]) > .05 ? b.ord[k] - a.ord[k] : price(a) - price(b))) {
    const id = perEngine ? D.E[o.ei].n : D.E[o.ei].n + '|' + D.G[o.b[0]].r.join() + '|' + o.b[1];
    if (seen.has(id)) continue; seen.add(id); rows.push(o);
    if (rows.length >= limit) break;
  }
  return rows;
}
// Axle that puts the cruise gear at a wanted rpm
const idealAxle = (rpm, v, ratio, R) => rpm / rpmAt(v, ratio, R);
if (typeof module !== 'undefined') module.exports = { drag, rpmAt, kmhAt, prepEngine, torque, lower, upper, force, landing, bsfc, evaluate, search, rank, STRATS, wheel, idealAxle, fits, entry, over, marks, trailerOf, scenarioCargo, cost };
