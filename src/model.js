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
  return e.tref = refs.get(block(e));
}
function bsfc(e, T) { const f = D.fr * e.res; return 200 * e.k * (1 + f / T) / (1 + f / (e.tref || tref(e))); }
// Fuel of the game for each kWh against rpm: measured in ATS with two engines, 2026-12-27 (MPS & BSFC 1.5, section 4.6). Flat up to 1350 rpm
const GAME_RPM = [[1350, 1], [1450, 1.03], [1550, 1.05], [1650, 1.08], [1750, 1.11], [1950, 1.19]];
function gameRpm(n) { const P = GAME_RPM; if (n <= P[0][0]) return 1; let i = 1; while (i < P.length - 1 && n > P[i][0]) i++;
  const [a, x] = P[i - 1], [b, y] = P[i]; return x + (y - x) * (n - a) / (b - a); }
// Money for 100 km: fuel + purchase price spread over the distance of ownership
const cost = (o, e, job) => o.fuel ? o.fuel * job.fp + ((e.price || 0) + (o.b[2] || 0)) / job.km * 100 : null;

// Balance: money for 100 km with the time of the driver. EUR and USD for one hour of work: see the decision of 2026-12-29 for the sources.
// The value is approximate: 20 to 90 for an hour seldom changes the cheapest setup
const HOUR = { ETS2: 28, ATS: 41 };

// Cruise needs this distance above the upshift limit: the rule has an error up to 17 rpm, and the wheel of the game is 0.3 % larger.
// Without it the T680 2022 with MX-11 445, Allison and 2.79 stays in gear 5 at 65 mph (seen in the game)
const SURE = 1.02;
// Road load of one job: the same for all setups, so it is calculated once. Rows: speeds from job.v down to 3 km/h in steps of 1.
// F = resistance in N, P = engine power in kW that it needs (0.2 % lower: the torque table has steps of 1 rpm)
const roads = new WeakMap(), STEP = 4;
function road(job) {
  let q = roads.get(job); if (q && q.t === job.t && q.v === job.v && q.h === job.hill && q.r === job.roll) return q;
  const m = job.t * 1000, V = []; for (let v = job.v; v >= 3; v -= 1) V.push(v);
  const row = grade => { const F = Float64Array.from(V, v => drag(m, v, grade)); return { F, P: F.map((f, i) => f * V[i] / 3600 / D.road.eta / 1.002), low: drag(m, 3, grade) }; };
  const acc = []; for (let u = STEP / 2; u < job.v; u += STEP) acc.push(drag(m, u, 0));
  q = { t: job.t, v: job.v, h: job.hill, r: job.roll, V, flat: drag(m, job.v, 0), hill: row(job.hill), roll: row(job.roll), down: row(-job.hill).F, acc, parts: ROAD.map(([part, hills]) => ({ ...row(job.hill * part), hills })) };
  roads.set(job, q); return q;
}
// Work space for one setup, used again for the next one. For each gear: K = rpm for each km/h, Q = N at the wheel for each Nm, A = torque table, L = lower shift limit
const K = new Float64Array(32), Q = new Float64Array(32), L = new Float64Array(32), A = [];
function gears(e, r, d, R) {
  const N = r.length;
  for (let i = 0; i < N; i++) { K[i] = rpmAt(1, r[i] * d, R); Q[i] = r[i] * d * D.road.eta / R; A[i] = e.sn && r[i] <= e.sr + 1e-6 ? e.S : e.T; L[i] = lower(e, i, N); }
}
const pull = (i, n) => A[i][n + .5 | 0] * Q[i];   // force() for a gear of the work space, n from 0 to the engine limit

// part: 0 = all, 1 = without the marks of the driver (heavy load), 2 = only the cruise and its fuel (light load)
function evaluate(e, g, d, job, R, ent = entry(e, g), part = 0) {
  const r = g.r, N = r.length, m = job.t * 1000, o = {}, W = road(job), flat = W.flat, V = W.V, lo = e.lo[0], pw = e.pw[1];
  gears(e, r, d, R);
  // Cruise gear with adaptive off: the highest gear that the game puts in at this speed and that has the pull for a flat road
  let c = -1;
  for (let i = N - 1; i >= 0; i--) {
    const n = K[i] * job.v;
    if (n > e.lim) break;
    if (n >= ent[i] * SURE && pull(i, n) >= flat) { c = i; break; }
  }
  o.topRpm = K[N - 1] * job.v;
  if (c < 0) { o.ok = false; return o; }
  o.ok = true; o.gear = c + 1; o.N = N; o.rpm = K[c] * job.v; o.from = ent[c] / K[c];   // from = speed of the upshift into this gear
  const F = pull(c, o.rpm);
  o.top = 100 * Math.tan(Math.asin(Math.min(.99, Math.max(0, (F - flat) / (m * G0)))));
  o.kw = flat * job.v / 3.6 / 1000 / D.road.eta;
  o.load = o.kw * 9549.2966 / o.rpm / (F / Q[c]);
  if (e.k) {
    const T = o.kw * 9549.2966 / o.rpm;
    o.fuel = o.kw * bsfc(e, T) / D.rho / job.v * 100;           // l/100 km, real-engine physics
    o.game = o.kw * 200 * e.k * gameRpm(o.rpm) / D.rho / job.v * 100;   // l/100 km, the game
  }
  if (part === 2) return o;
  // Highest steady speed on a grade, best gear inside the working rpm range
  let bg = 0;
  const climb = ({ F, P }) => { for (let j = 0; j < V.length; j++) { if (P[j] > e.kw) continue; const v = V[j]; let b = -1, bf = 0;
      for (let i = 0; i < N; i++) { const n = K[i] * v; if (n > pw) continue; if (n < lo) break; const f = pull(i, n); if (f > bf) { bf = f; b = i; } }
      if (b >= 0 && bf >= F[j]) { bg = b; return j; } } return -1; };
  const h = climb(W.hill); o.hill = h < 0 ? 0 : V[h]; o.hillGear = h < 0 ? 0 : bg + 1;
  // Shown gear: the highest one that holds this speed on the hill above its lower shift limit (no downshift without need)
  if (o.hill) for (let i = N - 1; i >= 0; i--) { const n = K[i] * o.hill;
    if (n >= L[i] && n <= pw && pull(i, n) >= W.hill.F[h]) { o.hillGear = i + 1; break; } }
  o.hillRpm = o.hill ? K[o.hillGear - 1] * o.hill : 0;
  // Start: clutch closes at 800 rpm (or idle if higher). Converter multiplies the torque.
  const Fs = torque(e, r[0], Math.max(D.clutch, e.idle || 0)) * (g.stall || 1) * Q[0];
  o.start = 100 * Math.tan(Math.asin(Math.min(.7, Math.max(0, Fs / (m * G0) - D.road.crr))));
  rolling(o, e, r, job, W, c); if (part) return o;
  // Highest steady speed on the usual grade, in any gear of the working range
  const u = climb(W.roll); o.rollV = u < 0 ? 0 : V[u];
  atWheel(o, e, g, d, job, R, W);
  return o;
}

// Minimum requirements for the load of the page (decision of 2026-12-29). First who meets them, then the marks: a cheap weak engine cannot win.
// ETS2 = rules in force. EU 2021/535: start on 12 %, 5 kW/t. Sweden TSFS 2018:40: 5 kW/t up to 44 t plus 2 kW/t up to 64 t; above 64 t hold 70 km/h on 1 %.
// Sweden TSFS 2025:17: 310 kW above 64 t (written for trains longer than 25.25 m). Finland TRAFICOM/621106/2023: above 76 t 380 kW + 0.5 kW/t, at most 450 kW.
//   70 km/h above 74 t is our extension: these trains are not in the Swedish rule.
// ATS = targets of the open tool T3CO for a Class 8 truck of 36,287 kg: 30 mph on 6 %, 65 mph on 1.25 %, 0-30 mph in 20 s, 0-60 mph in 80 s.
//   Heavier: speeds divided by, times multiplied by (mass ratio) ^ 0.7. Our assumption: a heavy truck needs more power, but not in proportion.
//   0.7 is set so that the strongest factory engines (605 hp) are sufficient up to about 80 t, the "oversize" scenario.
// No requirement asks for more speed than the cruise speed of the page.
const euPower = t => t <= 44 ? 5 * t : t <= 64 ? 220 + 2 * (t - 44) : t <= 76 ? 310 : Math.min(450, 380 + .5 * (t - 76));
const MPH = 1.609344, GVWR = 36.287, needsOf = new WeakMap();
function needs(truck, job) {
  let q = needsOf.get(job); if (q && q.game === truck.game && q.bus === !!truck.bus && q.t === job.t && q.v === job.v) return q;
  const t = job.t, k = Math.max(1, t / GVWR) ** .7; q = { game: truck.game, bus: !!truck.bus, t, v: job.v, kw: 0, start: 0, t30: 0, t60: 0, up: [] };
  const up = (grade, v) => { v = Math.min(v, job.v); const V = []; for (let x = v; x >= 3; x -= 1) V.push(x); const F = V.map(x => drag(t * 1000, x, grade)); q.up.push({ grade, v, V, F, P: F.map((f, i) => f * V[i] / 3600 / D.road.eta / 1.002) }); };
  if (truck.game === 'ATS') { up(6, 30 * MPH / k); up(1.25, 65 * MPH / k); q.t30 = 20 * k; if (job.v >= 60 * MPH - .1) q.t60 = 80 * k; }
  else { q.kw = truck.bus ? 5 * t : euPower(t); q.start = 12; if (t > 64) up(1, 70); }
  needsOf.set(job, q); return q;
}
// o.miss = requirements that this setup does not meet: [name, has, needed, grade]. o.def = largest shortfall, 0 = meets all. Uses the work space of the last evaluate()
function shortfall(o, e, g, truck, job) {
  const q = needs(truck, job), N = g.r.length, lo = e.lo[0], pw = e.pw[1], miss = o.miss = []; let def = 0;
  const low = (id, x, want, grade) => { if (x < want * .995) { miss.push([id, x, want, grade]); def = Math.max(def, 1 - x / want); } };
  if (q.kw) low('kw', e.kw, q.kw); if (q.start) low('start', o.start, q.start);
  for (const { grade, v, V, F, P } of q.up) { let has = 0;
    for (let j = 0; j < V.length && !has; j++) { if (P[j] > e.kw) continue; for (let i = 0; i < N; i++) { const n = K[i] * V[j]; if (n > pw) continue; if (n < lo) break; if (pull(i, n) >= F[j]) { has = V[j]; break; } } }
    low('up', has, v, grade); }
  for (const [id, x, want] of [['t30', o.t30, q.t30], ['t60', o.acc60, q.t60]]) if (want && x > want * 1.005) { miss.push([id, x, want]); def = Math.max(def, 1 - want / x); }
  o.def = def;
}
// The smallest shortfall of the list: 0 = some setup meets all requirements. passes = this setup is as good as the best one
const gateOf = list => list.reduce((a, o) => Math.min(a, o.def), Infinity), passes = (o, gate) => o.def <= (gate > 0 ? gate + .02 : 0);

// Adaptability: one drivetrain that hauls very light and very heavy loads effectively.
// Light = the empty trailer. Heavy = the "heavy" scenario of the game (59-60 t), or the load of the page if it is larger. Bus: empty and full
const others = new WeakMap();
function loads(o, e, g, d, truck, job, R, ent) {
  shortfall(o, e, g, truck, job);
  let q = others.get(job);
  if (!q || q.truck !== truck || q.t !== job.t || q.v !== job.v) { const h = !truck.bus && D.sc[truck.game].find(s => s.id === 'heavy');
    q = { truck, t: job.t, v: job.v, light: { ...job, t: Math.min(job.empty, job.t) }, heavy: { ...job, t: Math.max(job.t, h ? h.t : 0), v: h ? Math.min(job.v, h.v) : job.v } }; others.set(job, q); }
  const one = (j, part) => { const x = part === 1 && j.t === job.t && j.v === job.v ? { ok: o.ok, kw: o.kw, fuel: o.fuel, hill: o.hill, pace: o.pace } : evaluate(e, g, d, j, R, ent, part);
    x.b = o.b; x.t = j.t; x.v = j.v; x.cost = x.ok ? cost(x, e, job) : null; return x; };
  o.light = one(q.light, 2); o.heavy = one(q.heavy, 1);
  const c = cost(o, e, job); o.trip = c && o.pace ? c + HOUR[truck.game] * 100 / o.pace : null;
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
function rolling(o, e, r, job, W, c) {
  const N = r.length, pw = e.pw[1], V = W.V;
  const gear = (v, need) => { for (let k = N - 1; k >= 0; k--) { const q = K[k] * v; if (q < L[k]) continue; if (q > pw) break; if (pull(k, q) >= need) return k; } return -1; };
  let j = 0, v = job.v, n = 0, time = 50 / job.v, i = c;
  for (const { F, P, low, hills } of W.parts) {
    let k = -1;
    for (; j < V.length; j++) { if (P[j] > e.kw) continue; k = gear(V[j], F[j]); if (k >= 0) { v = V[j]; break; } }
    if (k < 0) { v = 3; k = Math.max(0, gear(3, low)); }
    i = k;
    if (i < c) n += 2 * hills * Math.min(c - i, Math.ceil(Math.log(r[i] / r[c]) / Math.log(1.45)));
    time += hills / v + hills / job.v;
  }
  o.shifts = n; o.pace = 100 / time;
}
function atWheel(o, e, g, d, job, R, W) {
  const r = g.r, N = r.length, m = job.t * 1000, pw = e.pw[1], n = o.shifts, V = W.V;
  // From standstill to cruise at full throttle on a flat road, with the time of the shifts
  const F1 = force(e, r[0], d, Math.max(D.clutch, e.idle || 0), R); let t = 0, last = 0; o.t30 = o.acc60 = Infinity;
  for (let u = STEP / 2, j = 0; u < job.v; u += STEP, j++) { let f = 0, b = 0;
    for (let top = pw, z = 0; z < 2 && !f; z++, top = e.lim) {   // a large step (Allison 1-2): the engine must turn above the working range
      for (let k = last; k < N; k++) { const q = K[k] * u; if (q > top) continue;
        const x = q < e.lo[0] ? (k ? 0 : F1) : pull(k, q); if (x > f * 1.02) { f = x; b = k; } } }
    const a = (f - W.acc[j]) / (m * 1.05); if (a <= 0) { t = Infinity; break; }
    const s = Math.min(STEP, job.v - u + STEP / 2), v0 = u - STEP / 2, at = v => { const x = Math.min(v, job.v); return v0 < x && v0 + s >= x - 1e-9 ? t + (x - v0) / 3.6 / a : 0; };
    if (b > last) { t += g.st || .3; last = b; } o.t30 = at(30 * MPH) || o.t30; o.acc60 = at(60 * MPH) || o.acc60; t += s / 3.6 / a; }
  o.acc = t; if (o.t30 === Infinity) o.t30 = t; if (o.acc60 === Infinity) o.acc60 = t;   // the last part step up to the cruise speed is not in the loop
  // Highest speed at which engine brake and retarder alone hold the truck on the steepest hill
  const er = e.er ? e.er[1] : e.lim, eb = EBR * (e.res + 67.8217 * (e.vol || 0) * (e.eb || 0)) * d / R, rt = g.rt ? RET * d * d / 3.6 : 0; o.down = 0;
  for (let j = 0, k = 0; j < V.length; j++) { const u = V[j]; while (k < N - 1 && K[k] * u > er) k++; while (k && K[k - 1] * u <= er) k--;
    if (K[k] * u <= er && rt * u + eb * r[k] >= -W.down[j]) { o.down = u; break; } }
  const p = [1 / (1 + n * (SHIFT[g.kind] ?? .5) / 20), (o.pace / job.v - .5) / .5, (180 - t) / 135, o.down / job.v].map(x => clamp(x, 0, 1));
  o.wheel = p; o.sD = 100 * p.reduce((a, x, k) => a + x * WHEEL[k], 0);
}
// Parts of the mark: few shifts, keeps the speed, pulls away, brakes. The yard is not here: all gearboxes of the mods creep at 4 km/h or less
const WHEEL = [.35, .30, .20, .15];

// Weights: economy, pull, very light and very heavy load, behind the wheel. Agreed, not measured. Adaptability stands at the bend of the curve
// (sweep of 301 cases, 2026-12-28): more weight on performance costs more than it gives.  Names: lang.js, st.<id>.
// Balance has a target, not weights: the most pleasant drive for a trip cost of at most 2 % (limit) above the cheapest setup
// speed: points are lost for a low speed on the usual grade in any gear, not for the top gear (power gives speed, a short axle does not)
const STRATS = [
  { id: 'eco', w: [.80, .08, 0, .12] },
  { id: 'bal', limit: .02 },
  { id: 'flex', w: [0, 0, .80, .20], speed: 1 },
  { id: 'pull', w: [.05, .72, 0, .23] },
];
const clamp = (x, a = 0, b = 100) => Math.min(b, Math.max(a, x));

// No setup holds the wanted grade in top gear: do not take points for that
const reachOf = (list, job) => list.reduce((a, o) => o.hill && o.gear === o.N && o.start >= job.start ? Math.max(a, o.top) : a, 0);

// Faults: conditions of the page that this setup does not meet, and the points that they cost
function faultsOf(o, e, g, job, reach, gate) {
  const F = [], cap = e.hi[0] + .65 * (e.pw[1] - e.hi[0]);
  if (o.miss.length) F.push(['need', passes(o, gate) ? 0 : 10 + 100 * o.def]);
  if (o.start < job.start) F.push(['start', 40 * (1 - o.start / job.start) + 5]);
  const no = reach > 0 && reach < job.roll - .05;   // .05 = the page shows one decimal
  o.reach = no ? reach : 0; o.inTop = 0;
  if (o.top < job.roll - .05) F.push(['roll', o.inTop = no ? 0 : 25 * (1 - o.top / job.roll)]);
  if (o.gear < o.N) F.push(['gear', 12]);
  if (o.rpm > cap) F.push(['rpm', Math.min(30, (o.rpm - cap) / 10)]);
  if (over(e, g)) F.push(['rate', 10 + 100 * (e.nm / g.nm - 1)]);
  if (job.ret && !g.rt) F.push(['ret', 6]);
  if (!o.hill) F.push(['hill', 40]);
  o.gate = gate; o.faults = F; o.pen = F.reduce((a, x) => a + x[1], 0);
}
// Balance. lim.trip = trip cost of the cheapest setup that meets the conditions, lim.nice = best mark inside the limit. The mark is the one of "behind the wheel" minus the faults
// (not the one for the top gear: the shifts are already in the mark). A difference of 1 point is not felt: the cheaper setup wins, so the full 2 % cost 1 point.
// Above the limit: always below the best setup inside it, and 8 points less for each 1 % more, as in Economy. No fuel cost (electric): as 6 % above the limit
const LIMIT = STRATS.find(s => s.limit).limit;
function balance(o, lim) {
  const x = !isFinite(lim.trip) ? 0 : o.trip ? o.trip / lim.trip - 1 : LIMIT + .06, m = o.sD - o.pen + o.inTop - clamp(x, 0, LIMIT) / LIMIT;
  return x <= LIMIT ? m : Math.min(m, lim.nice) - 800 * (x - LIMIT);
}
function budget(top, list, job) {
  const low = l => l.reduce((a, o) => o.trip ? Math.min(a, o.trip) : a, Infinity), clean = list.filter(o => o.hill && !o.faults.some(f => ['start', 'ret', 'rate'].includes(f[0])));
  top.trip = low(clean); if (!isFinite(top.trip)) top.trip = low(list);
  top.nice = Infinity; top.nice = list.reduce((a, o) => o.hill && (!isFinite(top.trip) || o.trip && o.trip <= top.trip * (1 + LIMIT)) ? Math.max(a, balance(o, top)) : a, -Infinity);
  if (!isFinite(top.nice)) top.nice = 100;
}

// Three marks 0-100, then faults that are the same for every strategy
// reach = best grade in top gear of all setups in the list, 0 = not known
// best = lowest cost of all engines for this truck. own = lowest cost inside the pinned choice: it sets the order and o.rel, or an expensive pinned engine has economy 0 everywhere
// Points for each 1 % of mean speed lost with the heavy load
const SLOW = 4;
// top = topOf() of all setups for this truck
// gate = smallest shortfall of all setups in the minimum requirements. lim = top of the pinned choice: it sets the order of Balance, as own does for the cost
function marks(o, e, g, job, best, top, own = best, reach = 0, gate = 0, lim = top) {
  o.cost = cost(o, e, job);
  // open = the mark can go below 0: a setup that costs 50 % more is worse than one that costs 15 % more, and the order must know it
  const open = (c, b, k = 8) => c ? Math.min(100, 100 - k * 100 * (c / b - 1)) : 50, dear = (c, b, k) => clamp(open(c, b, k));
  o.sE = dear(o.cost, best);
  o.sP = 100 * (.6 * o.hill / job.v + .4 * Math.min(1, o.top / 3));
  // Light: cost. Heavy: cost, and mean speed on the whole rolling road (one hill alone shows only which gear is by chance the fastest there).
  // The product: a setup that is bad with one of the two loads is not adaptable
  const L = o.light.ok ? dear(o.light.cost, top.light, 2) : 0;
  const H = o.heavy.ok && o.heavy.hill && top.pace ? .3 * dear(o.heavy.cost, top.heavy, 2) + .7 * clamp(100 - SLOW * 100 * (1 - o.heavy.pace / top.pace)) : 0;
  o.sL = L; o.sH = H; o.sF = Math.sqrt(L * H);
  faultsOf(o, e, g, job, reach, gate);
  const slow = top.rollV ? 60 * (1 - o.rollV / top.rollV) : 0;
  const sum = (E, l) => STRATS.map(s => s.limit ? balance(o, l) : s.w[0] * E + s.w[1] * o.sP + s.w[2] * o.sF + s.w[3] * o.sD - o.pen + (s.speed ? o.inTop - slow : 0)), raw = sum(open(o.cost, own), lim);
  o.score = sum(open(o.cost, best), top).map(x => clamp(x)); o.rel = raw.map(x => clamp(x));
  // Order: a drivetrain that climbs the hill is always above one that does not, then one that meets the requirements. No clamp here, or hard cases all become 0.
  o.ord = raw.map(x => x - (o.hill ? 0 : 1e5) - (passes(o, gate) ? 0 : 1e4));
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
// A generator: the page can stop between two steps, so that it stays smooth. whole() = without stops
const whole = it => { for (;;) { const x = it.next(); if (x.done) return x.value; } };
const search = (...a) => whole(searchSteps(...a)), ways = (...a) => whole(waysSteps(...a));
function* searchSteps(truck, set, job, f) {
  const R = wheel(truck), out = [], cache = new Map();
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
      if (out.push(o) % 50 === 0) yield;
    }
    yield;
  }
  // The best values come only from setups that meet the requirements: a weak cheap engine must not set the scale
  const gate = gateOf(out), ok = out.filter(o => passes(o, gate)), reach = reachOf(ok, job), top = topOf(ok), best = ok.reduce((a, o) => o.fuel ? Math.min(a, cost(o, D.E[o.ei], job)) : a, Infinity);
  for (const o of out) faultsOf(o, D.E[o.ei], D.G[o.b[0]], job, reach, gate); budget(top, ok, job);
  let i = 0; for (const o of out) { marks(o, D.E[o.ei], D.G[o.b[0]], job, best, top, best, reach, gate); if (++i % 500 === 0) yield; }
  return { list: out, best, top, reach, gate };
}
// Nothing fits: the smallest changes of the conditions that give a result. One condition, or two together, or all. Empty = the load or the speed is too high
function* waysSteps(truck, set, job, f) {
  const one = [];
  if (!f.box && f.kind !== 'any') one.push({ kind: 'any' });
  if (f.ret !== 'any') one.push({ ret: 'any' });
  if (f.engine != null) one.push({ engine: null }); else if (f.fuel !== 'any') one.push({ fuel: 'any' });
  if (f.box) one.push({ box: null }); else if (f.rated) one.push({ rated: 0 });
  if (!f.tuned) one.push({ tuned: 1 });
  const go = function* (l) { const out = []; for (const ch of l) { const res = yield* searchSteps(truck, set, job, { ...f, ...ch }); if (res.list.length) out.push({ ch, res }); } return out; };
  let w = yield* go(one); if (w.length) return w;
  w = yield* go(one.flatMap((a, i) => one.slice(i + 1).filter(b => Object.keys(a)[0] !== Object.keys(b)[0]).map(b => ({ ...a, ...b })))); if (w.length) return w;
  return yield* go([Object.assign({}, ...one)]);
}
// Best first. Equal marks (.05): the lower price wins. One row for each engine + ratio set + axle, or one for each engine.
function rank(res, k, limit, perEngine) {
  const price = o => D.E[o.ei].price + o.b[2], id = o => perEngine ? D.E[o.ei].n : D.E[o.ei].n + '|' + D.G[o.b[0]].r.join() + '|' + o.b[1], rows = [];
  // Highest mark of each group first: then each row needs only the groups that are left
  const groups = new Map(); if (limit > 1) for (const o of res.list) { const x = id(o), a = groups.get(x); if (a) { a.l.push(o); if (o.ord[k] > a.max) a.max = o.ord[k]; } else groups.set(x, { l: [o], max: o.ord[k] }); }
  else if (res.list.length) groups.set('', { l: res.list, max: res.list.reduce((a, o) => Math.max(a, o.ord[k]), -Infinity) });
  while (groups.size && rows.length < limit) {
    let max = -Infinity, w = null, of; for (const a of groups.values()) if (a.max > max) max = a.max;
    for (const [x, a] of groups) if (a.max >= max - .05) for (const o of a.l) if (o.ord[k] >= max - .05 && (!w || price(o) < price(w))) { w = o; of = x; }
    rows.push(w); groups.delete(of);
  }
  return rows;
}
// Axle that puts the cruise gear at a wanted rpm
const idealAxle = (rpm, v, ratio, R) => rpm / rpmAt(v, ratio, R);
if (typeof module !== 'undefined') module.exports = { drag, rpmAt, kmhAt, prepEngine, torque, lower, upper, force, bsfc, evaluate, search, searchSteps, ways, waysSteps, rank, STRATS, wheel, idealAxle, fits, entry, over, marks, loads, RET, EBR, trailerOf, scenarioCargo, cost, needs, euPower, HOUR };
