// DALIL "find me": where you are on the floor, worked out by the app instead of asked.
// (Founder, 29 Nov 2026: "I don't want it to ask me where are you now. I want it to already know by itself.")
//
// Indoors GPS is only good to ±10–30 m: several rooms. But a building only lets you walk where its corridors are.
// So the app spreads guesses ("particles") over every walkable spot the GPS circle allows, moves each guess with
// your steps and compass, and drops the guesses that would have walked through a wall. After a few turns only the
// spots that fit your walk are left: that is where you are. GPS fixes, when they come, weigh the guesses too.
//
// Works on the router's walkable grid (map.nav, inflated by the walking clearance, outside blocked).
// Plan angle from a compass bearing: θ = 90 + beta − H (tracker.js), beta from priorFor() in app.js.

const D2R = Math.PI / 180;
const gauss = rnd => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

/** Weighted mean of recent GPS fixes on the plan (q = {x, y, acc, t}); fixes older than maxAge ms are left out.
 *  Indoors the errors of nearby fixes go together (the same walls bounce the signal), so the result is no better
 *  than the best single fix. */
export function meanFix(fixes, now = Date.now(), maxAge = 30000) {
  const use = fixes.filter(f => now - f.t <= maxAge && f.acc > 0);
  if (!use.length) return null;
  let W = 0, x = 0, y = 0, best = Infinity;
  for (const f of use) { const w = 1 / (f.acc * f.acc); W += w; x += w * f.x; y += w * f.y; best = Math.min(best, f.acc); }
  return { x: x / W, y: y / W, acc: Math.max(4, best), n: use.length };
}

/* How deep inside a blocked area each cell is (metres to the nearest walkable cell), worked out once per grid.
   The walking grid keeps a margin (the walking clearance) around every wall. People do brush that margin, and the
   route itself cuts corners through its edge, so a guess only drops out when it goes deeper than DEEP, which is
   less than half a thin wall's band: it cannot slip through a wall, but brushing one is fine. (Without this, on
   UoS B3 the guesses that walked your real path died at corners and the cloud settled 14 m off.) */
const DEEP = 0.18, depths = new WeakMap();
function depthOf(g) {
  let D = depths.get(g); if (D) return D;
  const { W, H, occ } = g, INF = 1e9; D = new Float32Array(W * H);
  for (let k = 0; k < W * H; k++) D[k] = occ[k] ? INF : 0;
  const a = 1, b = Math.SQRT2;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (!D[k]) continue; let v = D[k];
    if (i > 0) v = Math.min(v, D[k - 1] + a); if (j > 0) { v = Math.min(v, D[k - W] + a); if (i > 0) v = Math.min(v, D[k - W - 1] + b); if (i < W - 1) v = Math.min(v, D[k - W + 1] + b); } D[k] = v; }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) { const k = j * W + i; if (!D[k]) continue; let v = D[k];
    if (i < W - 1) v = Math.min(v, D[k + 1] + a); if (j < H - 1) { v = Math.min(v, D[k + W] + a); if (i < W - 1) v = Math.min(v, D[k + W + 1] + b); if (i > 0) v = Math.min(v, D[k + W - 1] + b); } D[k] = v; }
  for (let k = 0; k < W * H; k++) D[k] *= g.cell;
  depths.set(g, D); return D;
}
const depthAt = (g, D, x, y) => { const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell); return i >= 0 && j >= 0 && i < g.W && j < g.H ? D[j * g.W + i] : Infinity; };
const free = (g, x, y) => { const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell); return i >= 0 && j >= 0 && i < g.W && j < g.H && !g.occ[j * g.W + i]; };
/** The walkable spot nearest to (x, y) within R metres, or null. */
export function nearestFree(g, x, y, R = 30) {
  if (free(g, x, y)) return { x, y };
  const ci = Math.floor((x - g.x0) / g.cell), cj = Math.floor((y - g.y0) / g.cell), maxK = Math.ceil(R / g.cell);
  for (let k = 1; k <= maxK; k++) {
    let best = null, bd = Infinity;
    for (let j = cj - k; j <= cj + k; j++) for (let i = ci - k; i <= ci + k; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== k || i < 0 || j < 0 || i >= g.W || j >= g.H || g.occ[j * g.W + i]) continue;
      const px = g.x0 + (i + 0.5) * g.cell, py = g.y0 + (j + 0.5) * g.cell, d = Math.hypot(px - x, py - y);
      if (d < bd) { bd = d; best = { x: px, y: py }; }
    }
    if (best) return best;
  }
  return null;
}

/* Three independent clouds of guesses, and an answer only when all three agree.
   In a building with repeating rooms (UoS B3: lab doors every 11-15 m along the corridor) two spots can fit a walk
   equally well; one cloud then settles on either by chance (offline, 31 of 80 settled answers were 11-21 m off).
   Independent clouds that settle on the same spot are very unlikely to be wrong together; when the building is
   truly ambiguous they disagree, and the app keeps the start it has instead of jumping to a wrong one. */
export class FindMe {
  /** grid: the router's walk grid { W, H, x0, y0, cell, occ }; beta: compass → plan (deg); stride: metres per step. */
  constructor(grid, { beta, stride = 0.68, clouds = 3, n = 2500, rnd = Math.random, ...rest } = {}) {
    this.c = Array.from({ length: clouds }, () => new Cloud(grid, { beta, stride, n, rnd, ...rest }));
    this.steps = 0;
  }
  seed(x, y, r) { return Math.min(...this.c.map(c => c.seed(x, y, r))); }
  step(H) { if (H == null) return; this.steps++; for (const c of this.c) c.step(H); this.c = this.c.filter(c => !c.lost); }
  fix(x, y, acc) { for (const c of this.c) c.fix(x, y, acc); }
  get lost() { return this.c.length < 2; }
  get survived() { return Math.min(...this.c.map(c => c.survived ?? 1)); }
  get p() { return this.c.flatMap(c => c.p); }
  estimate() {
    const es = this.c.map(c => c.estimate()).filter(Boolean); if (!es.length) return null;
    const x = es.reduce((a, e) => a + e.x, 0) / es.length, y = es.reduce((a, e) => a + e.y, 0) / es.length;
    const spread = Math.max(...es.map(e => Math.hypot(e.spread, Math.hypot(e.x - x, e.y - y))));
    return { x, y, spread, steps: this.steps };
  }
  sure() {
    const es = this.c.map(c => c.sure()); if (es.length < 2 || es.some(e => !e)) return null;
    const e = this.estimate();
    return es.every(a => Math.hypot(a.x - e.x, a.y - e.y) <= 2) ? e : null;
  }
}

class Cloud {
  constructor(grid, { beta, stride = 0.68, n = 2500, biasSd = 6, turnSd = 5, rnd = Math.random } = {}) {
    this.g = grid; this.beta = beta; this.stride = stride; this.n = n; this.rnd = rnd; this.biasSd = biasSd; this.turnSd = turnSd;
    this.p = []; this.steps = 0; this.reseeds = 0; this.calm = 0;
  }
  /** Spread the guesses over the walkable spots within r metres of (x, y). Returns how many found a spot. */
  seed(x, y, r) {
    const { g, rnd } = this; this.p = []; this.r = r; this.cx = x; this.cy = y;
    for (let tries = 0; this.p.length < this.n && tries < this.n * 40; tries++) {
      const a = rnd() * 2 * Math.PI, d = r * Math.sqrt(rnd()), px = x + d * Math.cos(a), py = y + d * Math.sin(a);
      if (!free(g, px, py)) continue;
      // Each guess has its own compass error and step length: the phone's compass is off by a steady few degrees
      // indoors, and nobody's steps are exactly the setting.
      this.p.push({ x: px, y: py, w: 1, bias: gauss(rnd) * this.biasSd, k: 1 + gauss(rnd) * 0.1 });
    }
    return this.p.length;
  }
  /** One step, facing compass bearing H (degrees). */
  step(H) {
    if (H == null || !this.p.length) return;
    this.steps++;
    const { g, rnd } = this, D = depthOf(g); let alive = 0, before = 0;
    for (const q of this.p) {
      if (!q.w) continue;
      before++;
      const th = (90 + this.beta + q.bias - H + gauss(rnd) * this.turnSd) * D2R, L = this.stride * q.k * (1 + gauss(rnd) * 0.06);
      const nx = q.x + L * Math.cos(th), ny = q.y + L * Math.sin(th);
      // Through a wall (checked every 8 cm along the step): this guess cannot be you.
      const n = Math.max(2, Math.ceil(L / 0.08)); let hit = false;
      for (let m = 1; m <= n && !hit; m++) hit = depthAt(g, D, q.x + (nx - q.x) * m / n, q.y + (ny - q.y) * m / n) > DEEP;
      if (hit) { q.w = 0; continue; }
      q.x = nx; q.y = ny; alive++;
    }
    this.survived = before ? alive / before : 0;
    this.settle();
    // Sure only when the guesses have agreed for several steps in a row and no step just wiped most of them out
    // (then the few left could all be wrong, copied many times over).
    const e = this.last;
    this.calm = e && e.spread <= 2.5 && this.survived > 0.2 ? this.calm + 1 : 0;
  }
  /** A GPS fix on the plan: guesses far from it count for less (never zero: indoor GPS can be badly off). */
  fix(x, y, acc) {
    if (!this.p.length) return;
    const s = Math.max(8, acc);
    for (const q of this.p) if (q.w) q.w *= 0.15 + Math.exp(-((q.x - x) ** 2 + (q.y - y) ** 2) / (2 * s * s));
    this.settle();
  }
  settle() {
    let W = 0, W2 = 0;
    for (const q of this.p) { W += q.w; W2 += q.w * q.w; }
    if (W <= 0) {
      // Every guess walked into a wall: the start was further off than the GPS said. Look wider, from the last estimate.
      const e = this.last || { x: this.cx, y: this.cy };
      if (++this.reseeds > 3 || !this.seed(e.x, e.y, this.r + 8)) { this.p = []; this.lost = true; }
      return;
    }
    for (const q of this.p) q.w /= W;
    if (1 / (W2 / (W * W)) < this.p.length / 2) this.resample();
    this.last = this.estimate();
  }
  resample() {
    const { p, rnd } = this, n = p.length, out = [];
    let c = p[0].w, i = 0; const u0 = rnd() / n;
    for (let m = 0; m < n; m++) {
      const u = u0 + m / n; while (u > c && i < n - 1) c += p[++i].w;
      const q = p[i], jx = q.x + gauss(rnd) * 0.25, jy = q.y + gauss(rnd) * 0.25, ok = free(this.g, jx, jy);
      out.push({ x: ok ? jx : q.x, y: ok ? jy : q.y, w: 1 / n, bias: q.bias + gauss(rnd) * 1.5, k: q.k * (1 + gauss(rnd) * 0.01) });
    }
    this.p = out;
  }
  /** Weighted middle of the guesses and how spread out they are (metres, root mean square). */
  estimate() {
    let W = 0, x = 0, y = 0;
    for (const q of this.p) { W += q.w; x += q.w * q.x; y += q.w * q.y; }
    if (W <= 0) return null;
    x /= W; y /= W;
    let v = 0; for (const q of this.p) v += q.w * ((q.x - x) ** 2 + (q.y - y) ** 2);
    return { x, y, spread: Math.sqrt(v / W), steps: this.steps };
  }
  /** Sure enough to say where you are: the guesses have agreed within 2.5 m for 4 steps in a row, after at least 8. */
  sure() { const e = this.estimate(); return e && this.steps >= 8 && this.calm >= 4 && e.spread <= 2.5 ? e : null; }
}
