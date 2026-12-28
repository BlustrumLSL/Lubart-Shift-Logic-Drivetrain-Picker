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

// Cruise needs this distance above the upshift limit: the rule has an error up to 17 rpm, and the wheel of the game is 0.3 % larger.
// Without it the T680 2022 with MX-11 445, Allison and 2.79 stays in gear 5 at 65 mph (seen in the game)
const SURE = 1.02;
function evaluate(e, g, d, job, R, ent = entry(e, g), brief = false) {   // brief = without the marks of the driver
  const r = g.r, N = r.length, m = job.t * 1000, o = {};
  const flat = drag(m, job.v, 0);
  // Cruise gear with adaptive off: the highest gear that the game puts in at this speed and that has the pull for a flat road
  let c = -1;
  for (let i = N - 1; i >= 0; i--) {
    const n = rpmAt(job.v, r[i] * d, R);
    if (n > e.lim) break;
    if (n >= ent[i] * SURE && force(e, r[i], d, n, R) >= flat) { c = i; break; }
  }
  o.topRpm = rpmAt(job.v, r[N - 1] * d, R);
  if (c < 0) { o.ok = false; return o; }
  o.ok = true; o.gear = c + 1; o.N = N; o.rpm = rpmAt(job.v, r[c] * d, R); o.from = kmhAt(ent[c], r[c] * d, R);   // from = speed of the upshift into this gear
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
  if (brief) { rolling(o, e, g, d, job, R, c); return o; }
  // Highest steady speed on the usual grade, in any gear of the working range
  o.rollV = 0; for (let v = job.v; v >= 3; v -= 1) if (hf(v)[1] >= drag(m, v, job.roll)) { o.rollV = v; break; }
  rolling(o, e, g, d, job, R, c); atWheel(o, e, g, d, job, R);
  return o;
}

// Adaptability: one drivetrain that hauls very light and very heavy loads effectively.
// Light = the empty trailer. Heavy = the "heavy" scenario of the game (59-60 t), or the load of the page if it is larger. Bus: empty and full
function loads(o, e, g, d, truck, job, R, ent) {
  const h = !truck.bus && D.sc[truck.game].find(s => s.id === 'heavy'), one = (t, v) => { const x = evaluate(e, g, d, { ...job, t, v }, R, ent, true); x.b = o.b; x.t = t; x.v = v; x.cost = x.ok ? cost(x, e, job) : null; return x; };
  o.light = one(Math.min(job.empty, job.t), job.v);
  o.heavy = one(Math.max(job.t, h ? h.t : 0), h ? Math.min(job.v, h.v) : job.v);
}
// The best values of all setups for one truck: lowest cost with each load, highest mean speed on the rolling road with the heavy load, highest speed on the usual grade
function topOf(list) {
  const t = { light: Infinity, heavy: Infinity, pace: 0, rollV: 0 };
  for (const o of list) { if (o.light.cost) t.light = Math.min(t.light, o.light.cost); if (o.heavy.cost) t.heavy = Math.min(t.heavy, o.heavy.cost);
    if (o.heavy.ok) t.pace = Math.max(t.pace, o.heavy.hill ? o.heavy.pace : 0); t.rollV = Math.max(t.rollV, o.rollV); }
  return t;
}

// Behind the wheel: what makes the drive pleasant. Only things that the files let us calculate.
// ROAD = an assumption, not a measured road: part of the steepest hill, hills of this kind in 100 miles (each 1 mile up and 1 mile down)
const ROAD = [[1 / 7, 12], [2 / 7, 7], [4 / 7, 4], [1, 2]];
// Work of one shift for the driver: by hand 1, automated gearbox 0.5 (break in the pull), converter gearbox 0.25. Agreed, not measured
const SHIFT = { m: 1, a: .5, c: .25, e: 0 };
// Auxiliary brakes, telemetry of 2026-12-25 (one truck, Peterbilt 389, MX-13 455, axle 3.55): retarder 1290 N for each m/s at share 0.85,
// it follows the propeller shaft; engine brake 3650 Nm. Other trucks: scaled by axle, and by volume x engine_brake + resistance
const RET = 1290 / .85 / (3.55 * 3.55), EBR = 3650 / (258 + 67.8217 * 12.9 * 1.5);
// Shifts and mean speed on the rolling road. One shift can jump over gears, but not more than a ratio step of about 1.45
function rolling(o, e, g, d, job, R, c) {
  const r = g.r, N = r.length, m = job.t * 1000, K = r.map(x => rpmAt(1, x * d, R)), lo = r.map((x, k) => lower(e, k, N)), pw = e.pw[1];
  let v = job.v, n = 0, time = 50 / job.v, i = c;
  for (const [part, hills] of ROAD) {
    let ok = false;
    for (; v >= 3; v -= 1) { const need = drag(m, v, job.hill * part);
      for (let k = N - 1; k >= 0; k--) { const q = K[k] * v; if (q < lo[k]) continue; if (q > pw) break;
        if (force(e, r[k], d, q, R) >= need) { ok = true; i = k; break; } }
      if (ok) break; }
    if (!ok) { v = 3; i = 0; }
    if (i < c) n += 2 * hills * Math.min(c - i, Math.ceil(Math.log(r[i] / r[c]) / Math.log(1.45)));
    time += hills / v + hills / job.v;
  }
  o.shifts = n; o.pace = 100 / time;
}
function atWheel(o, e, g, d, job, R) {
  const r = g.r, N = r.length, m = job.t * 1000, K = r.map(x => rpmAt(1, x * d, R)), pw = e.pw[1], n = o.shifts;
  // From standstill to cruise at full throttle on a flat road, with the time of the shifts
  const F1 = force(e, r[0], d, Math.max(D.clutch, e.idle || 0), R), STEP = 4; let t = 0, last = 0;
  for (let u = STEP / 2; u < job.v; u += STEP) { let f = 0, b = 0;
    for (const top of [pw, e.lim]) { if (f) break;   // a large step (Allison 1-2): the engine must turn above the working range
      for (let k = last; k < N; k++) { const q = K[k] * u; if (q > top) continue;
        const x = q < e.lo[0] ? (k ? 0 : F1) : force(e, r[k], d, q, R); if (x > f * 1.02) { f = x; b = k; } } }
    const a = (f - drag(m, u, 0)) / (m * 1.05); if (a <= 0) { t = Infinity; break; }
    t += Math.min(STEP, job.v - u + STEP / 2) / 3.6 / a; if (b > last) { t += g.st || .3; last = b; } }
  o.acc = t;
  // Highest speed at which engine brake and retarder alone hold the truck on the steepest hill
  const er = e.er ? e.er[1] : e.lim, eb = EBR * (e.res + 67.8217 * (e.vol || 0) * (e.eb || 0)) * d / R, rt = g.rt ? RET * d * d / 3.6 : 0; o.down = 0;
  for (let u = job.v, k = 0; u >= 3; u -= 1) { while (k < N - 1 && K[k] * u > er) k++; while (k && K[k - 1] * u <= er) k--;
    if (K[k] * u <= er && rt * u + eb * r[k] >= -drag(m, u, -job.hill)) { o.down = u; break; } }
  const p = [1 / (1 + n * (SHIFT[g.kind] ?? .5) / 20), (o.pace / job.v - .5) / .5, (180 - t) / 135, o.down / job.v].map(x => clamp(x, 0, 1));
  o.wheel = p; o.sD = 100 * p.reduce((a, x, k) => a + x * WHEEL[k], 0);
}
// Parts of the mark: few shifts, keeps the speed, pulls away, brakes. The yard is not here: all gearboxes of the mods creep at 4 km/h or less
const WHEEL = [.35, .30, .20, .15];

// Weights: economy, pull, very light and very heavy load, behind the wheel. Agreed, not measured. Balance and Adaptability stand at the bend of the curve
// (sweep of 301 cases, 2026-12-28): more weight on performance costs more than it gives.  Names: lang.js, st.<id>.
// speed: points are lost for a low speed on the usual grade in any gear, not for the top gear (power gives speed, a short axle does not)
const STRATS = [
  { id: 'eco', w: [.80, .08, 0, .12] },
  { id: 'bal', w: [.25, .435, 0, .315], speed: 1 },
  { id: 'flex', w: [0, 0, .80, .20], speed: 1 },
  { id: 'pull', w: [.05, .72, 0, .23] },
];
const clamp = (x, a = 0, b = 100) => Math.min(b, Math.max(a, x));

// No setup holds the wanted grade in top gear: do not take points for that
const reachOf = (list, job) => list.reduce((a, o) => o.hill && o.gear === o.N && o.start >= job.start ? Math.max(a, o.top) : a, 0);

// Three marks 0-100, then faults that are the same for every strategy
// reach = best grade in top gear of all setups in the list, 0 = not known
// best = lowest cost of all engines for this truck. own = lowest cost inside the pinned choice: it sets the order and o.rel, or an expensive pinned engine has economy 0 everywhere
// Points for each 1 % of mean speed lost with the heavy load
const SLOW = 4;
// top = topOf() of all setups for this truck
function marks(o, e, g, job, best, top, own = best, reach = 0) {
  o.cost = cost(o, e, job);
  const dear = (c, b, k = 8) => c ? clamp(100 - k * 100 * (c / b - 1)) : 50, rel = dear(o.cost, own);
  o.sE = dear(o.cost, best);
  o.sP = 100 * (.6 * o.hill / job.v + .4 * Math.min(1, o.top / 3));
  // Light: cost. Heavy: cost, and mean speed on the whole rolling road (one hill alone shows only which gear is by chance the fastest there).
  // The product: a setup that is bad with one of the two loads is not adaptable
  const L = o.light.ok ? dear(o.light.cost, top.light, 2) : 0;
  const H = o.heavy.ok && o.heavy.hill && top.pace ? .3 * dear(o.heavy.cost, top.heavy, 2) + .7 * clamp(100 - SLOW * 100 * (1 - o.heavy.pace / top.pace)) : 0;
  o.sL = L; o.sH = H; o.sF = Math.sqrt(L * H);
  const F = [];
  if (o.start < job.start) F.push(['start', 40 * (1 - o.start / job.start) + 5]);
  const no = reach > 0 && reach < job.roll - .05;   // .05 = the page shows one decimal
  o.reach = no ? reach : 0;
  if (o.top < job.roll - .05) F.push(['roll', no ? 0 : 25 * (1 - o.top / job.roll)]);
  if (o.gear < o.N) F.push(['gear', 12]);
  const cap = e.hi[0] + .65 * (e.pw[1] - e.hi[0]);
  if (o.rpm > cap) F.push(['rpm', Math.min(30, (o.rpm - cap) / 10)]);
  if (over(e, g)) F.push(['rate', 10 + 100 * (e.nm / g.nm - 1)]);
  if (job.ret && !g.rt) F.push(['ret', 6]);
  if (!o.hill) F.push(['hill', 40]);
  o.faults = F; o.pen = F.reduce((a, x) => a + x[1], 0);
  const inTop = (F.find(x => x[0] === 'roll') || [0, 0])[1], slow = top.rollV ? 60 * (1 - o.rollV / top.rollV) : 0;
  const sum = E => STRATS.map(s => s.w[0] * E + s.w[1] * o.sP + s.w[2] * o.sF + s.w[3] * o.sD - o.pen + (s.speed ? inTop - slow : 0)), raw = sum(rel);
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
    if (f.engine != null ? ei !== f.engine : (!f.tuned && e.a) || (f.fuel !== 'any' && e.t !== f.fuel)) continue;
    for (const b of set.b) {
      const g = D.G[b[0]];
      if (!fits(e, g)) continue;
      if (f.box ? g.n !== f.box : (!f.tuned && g.a && g.kind !== 'c') || !kindOk(f.kind, g.kind)) continue;
      if ((f.ret === 'yes' && !g.rt) || (f.ret === 'no' && g.rt)) continue;
      if (f.rated && !f.box && over(e, g)) continue;
      const key = ei + ':' + b[0]; if (!cache.has(key)) cache.set(key, entry(e, g));
      const ent = cache.get(key), o = evaluate(e, g, b[1], job, R, ent);
      if (!o.ok) continue;
      o.ei = ei; o.b = b; loads(o, e, g, b[1], truck, job, R, ent);
      if (o.fuel) best = Math.min(best, cost(o, e, job));
      out.push(o);
    }
  }
  const reach = reachOf(out, job), top = topOf(out);
  for (const o of out) marks(o, D.E[o.ei], D.G[o.b[0]], job, best, top, best, reach);
  return { list: out, best, top, reach };
}
// Nothing fits: the smallest changes of the conditions that give a result. One condition, or two together, or all. Empty = the load or the speed is too high
function ways(truck, set, job, f) {
  const one = [];
  if (!f.box && f.kind !== 'any') one.push({ kind: 'any' });
  if (f.ret !== 'any') one.push({ ret: 'any' });
  if (f.engine != null) one.push({ engine: null }); else if (f.fuel !== 'any') one.push({ fuel: 'any' });
  if (f.box) one.push({ box: null }); else if (f.rated) one.push({ rated: 0 });
  if (!f.tuned) one.push({ tuned: 1 });
  const go = l => l.map(ch => ({ ch, res: search(truck, set, job, { ...f, ...ch }) })).filter(w => w.res.list.length);
  let w = go(one); if (w.length) return w;
  w = go(one.flatMap((a, i) => one.slice(i + 1).filter(b => Object.keys(a)[0] !== Object.keys(b)[0]).map(b => ({ ...a, ...b })))); if (w.length) return w;
  return go([Object.assign({}, ...one)]);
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
if (typeof module !== 'undefined') module.exports = { drag, rpmAt, kmhAt, prepEngine, torque, lower, upper, force, bsfc, evaluate, search, ways, rank, STRATS, wheel, idealAxle, fits, entry, over, marks, loads, RET, EBR, trailerOf, scenarioCargo, cost };
