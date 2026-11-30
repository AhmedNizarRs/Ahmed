// DALIL map renderer: the floor plan as SVG (metres) inside a CSS camera (pan, zoom, rotate, tilt).
// Used for the main map (flat, interactive) and the navigation view (tilted, heading-up).
import { drawnWalls, routeRuns, routeHalfWidth, wallDistance } from './routeline.js';
export const BASE = 10; // px per metre in world space
const PERSP = 900;   // .map-view { perspective }
// A run's sample points for the zoom check: its ends and every 3 m between.
const samplesOf = P => { const out = [P[0]]; let acc = 0; for (let i = 1; i < P.length; i++) { acc += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc >= 3 || i === P.length - 1) { out.push(P[i]); acc = 0; } } return out; };
const WALL_HALF_M = 2.2 / 2 / BASE;   // .plan-walls: up to 1.8 px in world space (Day), non-scaling inside the SVG and scaled by the camera, plus a little
const SVGNS = 'http://www.w3.org/2000/svg';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const KEY_CATS = ['toilet', 'toilet_acc', 'lift', 'stairs', 'ramp', 'entrance', 'exit', 'reception', 'prayer', 'wudu', 'cafe', 'baby'];

export class MapView {
  static uid = 0;
  // opts: interactive, points: 'all' | 'key' | 'nodes' | 'none', label(p), pickKey(map, p), onTap({x,y}), onCam(cam),
  //       iconFor(category) → svg (key places drawn as small icon chips instead of dots)
  constructor(el, opts = {}) {
    this.el = el; this.opts = opts;
    this.cam = { x: 0, y: 0, k: 1, rot: 0, tilt: 0, ax: .5, ay: .5 };
    el.innerHTML = '<div class="map-tilt"><div class="map-world"></div></div>';
    this.tiltEl = el.firstChild; this.world = this.tiltEl.firstChild;
    this.markers = []; this.fitTarget = null; this.map = null;
    if (opts.interactive) { el.classList.add('interactive'); this.bindGestures(); }
    new ResizeObserver(() => { if (!this.map) return; if (this.fitTarget) this.fit(this.fitTarget, false); else this.apply(); }).observe(el);
  }

  setMap(map) {
    if (this.map === map) return;
    this.map = map;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const grow = (x, y) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
    for (const w of map.plan.walls) for (const [x, y] of w) grow(x, y);
    for (const w of map.plan.corridors || []) for (const [x, y] of w) grow(x, y);   // surveyed buildings: walked corridors, no walls
    for (const p of map.points) grow(p.x, p.y);
    const pad = 3;
    this.b = { minX: minX - pad, maxY: maxY + pad, W: maxX - minX + 2 * pad, H: maxY - minY + 2 * pad };
    const P = ([x, y]) => `${(x - this.b.minX).toFixed(2)} ${(this.b.maxY - y).toFixed(2)}`;
    const d = lines => lines.filter(l => l.length > 1).map(l => 'M' + l.map(P).join('L')).join('');
    this.walls = drawnWalls(map);   // wall lines, minus pieces across openings (routeline.js)
    const walls = d(this.walls), doors = d(map.plan.doors || []), corr = d(map.plan.corridors || []), cw = map.plan.corridorWidth || 1.8;
    const { W, H } = this.b, gid = `grid${++MapView.uid}`;
    this.world.innerHTML =
      `<svg width="${W * BASE}" height="${H * BASE}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
        <defs><pattern id="${gid}" width="2" height="2" patternUnits="userSpaceOnUse"><path class="plan-grid" d="M2 0H0V2"/></pattern></defs>
        <rect class="plan-floor" x="${pad - 1}" y="${pad - 1}" width="${W - 2 * pad + 2}" height="${H - 2 * pad + 2}" rx="1"/>
        <rect class="plan-gridfill" x="${pad - 1}" y="${pad - 1}" width="${W - 2 * pad + 2}" height="${H - 2 * pad + 2}" fill="url(#${gid})"/>
        <path class="plan-corr" d="${corr}" stroke-width="${cw}"/><path class="plan-doors" d="${doors}"/><path class="plan-walls" d="${walls}"/>
        <path class="plan-closure" d="${d((map.closures || []).map(c => [c.a, c.b]))}"/>
        <circle class="gps-acc" cx="0" cy="0" r="0" visibility="hidden"/><g class="route-layer"><g class="route-done-g"></g><g class="route-cas-g"></g><g class="route-g"></g></g>
      </svg>`;
    const q = s => this.world.querySelector(s);
    this.svgRoute = { done: q('.route-done-g'), cas: q('.route-cas-g'), line: q('.route-g') }; this.runs = []; this.doneRuns = []; this.fitK = null;
    this.gpsEl = q('.gps-acc');
    this.markers = []; this.you = null; this.dest = null; this.start = null; this.arrows = []; this.arrowKey = null;
    this.renderPoints();
  }
  px(x, y) { return [(x - this.b.minX) * BASE, (this.b.maxY - y) * BASE]; }
  pathD(path) { return path && path.length > 1 ? 'M' + path.map(([x, y]) => `${(x - this.b.minX).toFixed(2)} ${(this.b.maxY - y).toFixed(2)}`).join('L') : ''; }
  /* The route line never touches a wall (founder, 29 Nov 2026), at any zoom: it is cut into runs by the room around
     it (routeline.js), each drawn in metres, as wide as that room allows at the current zoom (fitRoute). */
  setRoute(path, done) {
    if (!this.map) return;
    // Every run's outline goes in one group under every run's fill, so the joins between runs don't show.
    const mk = (runs, parts) => {
      for (const [g] of parts) g.replaceChildren();
      return runs.map(r => { const d = this.pathD(r.path); return { room: r.room, at: samplesOf(r.path), els: parts.map(([g, cls]) => { const e = document.createElementNS(SVGNS, 'path'); e.setAttribute('class', cls); e.setAttribute('d', d); g.appendChild(e); return e; }) }; });
    };
    const R = this.svgRoute;
    this.runs = mk(routeRuns(this.walls, path), [[R.cas, 'route-casing'], [R.line, 'route-main']]);
    this.doneRuns = mk(routeRuns(this.walls, done), [[R.done, 'route-done']]);
    this.setArrows(path);
    this.fitRoute(true);
  }
  /** Screen pixels per metre at the middle of the view (worst direction on a tilted floor). */
  ppm() { return BASE * this.cam.k * Math.max(.35, Math.cos((this.cam.tilt || 0) * Math.PI / 180)); }   // CSS px
  /** Screen pixels per metre at a plan point, in its most squashed direction: on the tilted views the far side of
   *  the floor is drawn smaller (perspective 900 px from 35 % down the view, .map-view), so the line is sized for
   *  where each piece of it is on screen. */
  localPpm(x, y) {
    const c = this.cam, t = (c.tilt || 0) * Math.PI / 180;
    if (!t) return BASE * c.k;
    const [vw, vh] = this.size(), [wx, wy] = this.px(x, y), r = c.rot * Math.PI / 180;
    const dx = (wx - c.x) * c.k, dy = (wy - c.y) * c.k, uy = dx * Math.sin(r) + dy * Math.cos(r);   // below the axis: +
    const z = uy * Math.sin(t), f = PERSP / (PERSP - z);   // z < 0: tilted away from you
    void vw; void vh;
    return f > 0 ? BASE * c.k * f * Math.cos(t) : 0;
  }
  /** How much perspective magnifies the drawing at a plan point (≥ 1 on the near side of a tilted view). */
  softAt(x, y) { const c = this.cam, t = (c.tilt || 0) * Math.PI / 180; if (!t) return 1; const [wx, wy] = this.px(x, y), r = c.rot * Math.PI / 180, uy = ((wx - c.x) * Math.sin(r) + (wy - c.y) * Math.cos(r)) * c.k; return Math.max(1, PERSP / (PERSP - uy * Math.sin(t))); }
  fitRoute(force = false) {
    const c = this.cam, sig = `${c.k.toFixed(3)}|${c.tilt ? `${Math.round(c.rot / 3)}|${Math.round(c.x / 20)}|${Math.round(c.y / 20)}|${c.tilt}` : ''}`;
    if (!force && sig === this.fitSig) return;
    this.fitSig = sig;
    const ppmOf = r => { let m = Infinity; for (const [x, y] of r.at) m = Math.min(m, this.localPpm(x, y)); return m; };
    const softOf = r => { let m = 1; for (const [x, y] of r.at) m = Math.max(m, this.softAt(x, y)); return m; };
    const ppm = this.ppm(); this.fitK = ppm;
    for (const r of this.runs) {
      const lp = ppmOf(r), h = lp > 0 ? routeHalfWidth(r.room, lp, { wallHalfM: WALL_HALF_M, soft: softOf(r) }) : 0, [cas, main] = r.els;
      cas.style.display = main.style.display = h ? '' : 'none'; if (!h) continue;
      const edge = Math.min(0.35 * h, Math.max(1.2 / lp, 0.22 * h));   // the outline: at least a pixel, at most a third
      cas.setAttribute('stroke-width', (2 * h).toFixed(3)); main.setAttribute('stroke-width', (2 * (h - edge)).toFixed(3));
    }
    for (const r of this.doneRuns) { const lp = ppmOf(r), h = lp > 0 ? routeHalfWidth(r.room, lp, { wallHalfM: WALL_HALF_M, soft: softOf(r) }) : 0, [e] = r.els; e.style.display = h ? '' : 'none'; if (h) { e.setAttribute('stroke-width', (1.7 * h).toFixed(3)); e.setAttribute('stroke-dasharray', `0.001 ${(4 * h).toFixed(3)}`); } }
    // An arrow shows only where the line is wide enough to hold it on screen.
    const ap = this.el.id === 'navMap' ? 17 : 13;
    for (const m of this.arrows || []) { const lp = this.localPpm(m.x, m.y), h = lp > 0 ? routeHalfWidth(m.room, lp, { wallHalfM: WALL_HALF_M }) : 0; m.el.style.display = 2 * h * lp * 0.7 >= ap + 2 ? '' : 'none'; }
  }
  // Small white arrows along the route, every 5 m, pointing the way (counted from the end, so they stay put as you walk).
  setArrows(path) {
    const pts = [];
    if (path && path.length > 1) {
      let i = path.length - 1, need = 2.5, acc = 0;
      while (i > 0 && pts.length < 60) {
        const [ax, ay] = path[i - 1], [bx, by] = path[i], L = Math.hypot(bx - ax, by - ay);
        if (acc + L >= need) { const f = (need - acc) / L; pts.push({ x: bx - (bx - ax) * f, y: by - (by - ay) * f, a: Math.atan2(by - ay, bx - ax) * 180 / Math.PI }); need += 5; continue; }
        acc += L; i--;
      }
      pts.pop();   // none right at your feet
    }
    const key = pts.length + ':' + (path?.length ? path[path.length - 1].join(',') : '');
    if (key === this.arrowKey) return; this.arrowKey = key;
    for (const m of this.arrows || []) this.removeMarker(m);
    this.arrows = pts.map(q => { const m = this.addMarker('mk-arrow', '<span class="r-arrow"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 7.5 6 4.5l3 3"/></svg></span>', q.x, q.y); m.a = q.a; m.room = wallDistance(this.walls, q.x, q.y); return m; });
    this.fitSig = null;
    this.orientArrows();
  }
  orientArrows() { for (const m of this.arrows || []) m.el.firstChild.style.transform = `translate(-50%, -50%) rotate(${90 - m.a + this.cam.rot}deg)`; }

  /** Turn bubbles along the route: [{ x, y, html, key }] (tap one to hear that step). */
  setTurns(list = []) {
    for (const m of this.turnMks || []) this.removeMarker(m);
    this.turnMks = list.map(t => { const m = this.addMarker('mk-turn', `<button type="button" class="turn-bub" data-turn="${t.key}" tabindex="-1">${t.html}</button>`, t.x, t.y); m.key = t.key; return m; });
  }
  markTurnsDone(isDone) { for (const m of this.turnMks || []) m.el.classList.toggle('done', !!isDone(m.key)); }
  /** The GPS position and how sure it is (a circle of radius acc metres), or null to hide it. */
  setAccuracy(p, acc) {
    if (!this.gpsEl) return;
    if (!p) { this.gpsEl.setAttribute('visibility', 'hidden'); return; }
    this.gpsEl.setAttribute('cx', (p.x - this.b.minX).toFixed(2)); this.gpsEl.setAttribute('cy', (this.b.maxY - p.y).toFixed(2));
    this.gpsEl.setAttribute('r', Math.max(1, acc).toFixed(1)); this.gpsEl.setAttribute('visibility', 'visible');
  }
  addMarker(cls, html, x, y) {
    const el = document.createElement('div'); el.className = 'mk ' + cls; el.innerHTML = `<div class="mk-inner">${html}</div>`;
    this.world.appendChild(el); const m = { el, x, y }; this.markers.push(m); this.placeMarker(m); return m;
  }
  moveMarker(m, x, y) { m.x = x; m.y = y; this.placeMarker(m); }
  removeMarker(m) { if (!m) return; m.el.remove(); this.markers = this.markers.filter(o => o !== m); }
  // Markers lie on the floor plane, screen-up and a constant size (upright ones get sorted behind a tilted floor).
  placeMarker(m) { const [px, py] = this.px(m.x, m.y), c = this.cam; m.el.style.transform = `translate(${px}px,${py}px) rotate(${-c.rot}deg) scale(${1 / c.k}) translateZ(1px)`; }

  renderPoints() {
    if (!this.map) return;
    for (const m of this.markers.filter(m => m.point)) this.removeMarker(m);
    const mode = this.opts.points || 'all';
    if (mode === 'none') return;
    for (const p of this.map.points) {
      if (mode === 'nodes' && !p.dalilNode) continue;
      const key = KEY_CATS.includes(p.category);
      if (mode === 'key' && !key) continue;                          // route preview: only toilets, lifts, stairs, entrances…
      const name = this.opts.label ? this.opts.label(p) : p.nameEn;
      const mark = key && this.opts.iconFor ? `<span class="pt-chip pt-${esc(p.category)}">${this.opts.iconFor(p.category)}</span>` : `<span class="pt-dot pt-${esc(p.category)}${p.dalilNode ? ' node' : ''}"></span>`;
      const inner = `${mark}<span class="pt-label">${esc(name)}</span>`;
      const html = this.opts.interactive && this.opts.pickKey ? `<button type="button" class="pt-btn" tabindex="-1" data-pick="${esc(this.opts.pickKey(this.map, p))}" aria-label="${esc(name)}">${inner}</button>` : inner;
      const m = this.addMarker('mk-point', html, p.x, p.y); m.point = p.id;
    }
  }
  // Hide the place dots that sit under the "you" or destination marker.
  hidePoints(ids = []) { const set = new Set(ids); for (const m of this.markers) if (m.point) m.el.style.visibility = set.has(m.point) ? 'hidden' : ''; }
  setYou(p, headingDeg) {
    if (!p) { this.removeMarker(this.you); this.you = null; return; }
    if (!this.you) this.you = this.addMarker('mk-you', '<div class="you"><span class="you-pulse"></span><span class="you-cone"></span><span class="you-dot"></span></div>', p.x, p.y);
    else this.moveMarker(this.you, p.x, p.y);
    this.you.heading = headingDeg ?? 90; this.orientYou();
  }
  orientYou() { if (this.you) this.you.el.querySelector('.you-cone').style.transform = `rotate(${90 - this.you.heading + this.cam.rot}deg)`; }
  // Start of a planned route (route preview): a white disc with an icon and a "Start" label.
  setStart(p, { icon = '', label = '' } = {}) {
    if (this.start) this.removeMarker(this.start); this.start = null;
    if (!p) return;
    this.start = this.addMarker('mk-start', `<div class="spin"><span class="spin-disc">${icon}</span>${label ? `<span class="spin-label">${esc(label)}</span>` : ''}</div>`, p.x, p.y);
  }
  // Destination: a map pin with the place's icon, its name beside it. An optional caption (e.g. "To Level 2") replaces the name.
  setDest(p, caption = '', { icon = '', name = '' } = {}) {
    if (!p) { this.removeMarker(this.dest); this.dest = null; return; }
    const text = caption || name;
    const html = `<div class="dest dpin"><span class="dpin-pulse"></span><svg class="dpin-shape" viewBox="0 0 36 46" aria-hidden="true"><path d="M18 45s15-15.2 15-27A15 15 0 0 0 3 18c0 11.8 15 27 15 27z"/></svg><span class="dpin-ico">${icon}</span>${text ? `<span class="dpin-label${caption ? ' cap' : ''}">${esc(text)}</span>` : ''}</div>`;
    if (this.dest) this.removeMarker(this.dest);
    this.dest = this.addMarker('mk-dest', html, p.x, p.y);
  }

  size() { return [this.el.clientWidth || 1, this.el.clientHeight || 1]; }
  // Fit plan points into the part of the view not covered by panels.
  fit(target, animate = true) {
    if (!this.map) return;
    this.fitTarget = target;
    let pts = target.pts.map(([x, y]) => this.px(x, y));
    const [vw, vh] = this.size();
    const pl = target.padL ?? 32, pr = target.padR ?? 32, pt = target.padTop ?? 32, pb = target.padBot ?? 32;
    const squash = Math.max(.35, Math.cos((target.tilt ?? 0) * Math.PI / 180));   // a tilted floor looks shorter
    const box = P => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of P) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
    const kFor = ([a, b, c, d]) => Math.max(.05, Math.min((vw - pl - pr) / Math.max(c - a, 30), (vh - pt - pb) / Math.max((d - b) * squash, 30), target.maxK ?? 4));
    let [a, b, c, d] = box(pts), k = kFor([a, b, c, d]);
    // Never so far out that the route line cannot fit between the walls (routeline.js): then show the first part of
    // the route that fits at that zoom, from its start, instead of a whole route too small to draw.
    if (target.minPpm && k * BASE * squash < target.minPpm) {
      const need = target.minPpm / (BASE * squash);
      let n = pts.length; while (n > 2 && kFor(box(pts.slice(0, n))) < need) n--;
      pts = pts.slice(0, n); [a, b, c, d] = box(pts); k = Math.max(need, kFor([a, b, c, d]));
    }
    this.setCam({ x: (a + c) / 2 - ((pl - pr) / 2) / k, y: (b + d) / 2 - ((pt - pb) / 2) / k, k, rot: 0, tilt: target.tilt ?? 0, ax: .5, ay: .5 }, animate);
  }
  setCam(c, animate) {
    Object.assign(this.cam, c);
    this.el.classList.toggle('anim', !!animate && !document.documentElement.classList.contains('reduce-motion'));
    this.apply();
  }
  apply() {
    const [vw, vh] = this.size(), c = this.cam;
    this.tiltEl.style.transformOrigin = `${c.ax * 100}% ${c.ay * 100}%`;
    this.tiltEl.style.transform = `rotateX(${c.tilt}deg)`;
    this.world.style.transform = `translate(${vw * c.ax}px,${vh * c.ay}px) rotate(${c.rot}deg) scale(${c.k}) translate(${-c.x}px,${-c.y}px)`;
    for (const m of this.markers) this.placeMarker(m);
    this.orientYou(); this.orientArrows(); this.fitRoute();
    this.opts.onCam?.(c);
  }
  planToScreen(x, y) { // flat, unrotated view
    const r = this.el.getBoundingClientRect(), c = this.cam, [vw, vh] = this.size(), [wx, wy] = this.px(x, y);
    return { x: r.left + vw * c.ax + (wx - c.x) * c.k, y: r.top + vh * c.ay + (wy - c.y) * c.k };
  }
  screenToPlan(cx, cy) {
    const r = this.el.getBoundingClientRect(), c = this.cam, [vw, vh] = this.size();
    const wx = (cx - r.left - vw * c.ax) / c.k + c.x, wy = (cy - r.top - vh * c.ay) / c.k + c.y;
    return { x: wx / BASE + this.b.minX, y: this.b.maxY - wy / BASE };
  }
  bindGestures() {
    const ptrs = new Map(); let last = null, start = null, moved = false;
    this.el.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; ptrs.set(e.pointerId, [e.clientX, e.clientY]); this.el.setPointerCapture(e.pointerId); if (ptrs.size === 1) { start = [e.clientX, e.clientY]; moved = false; } else moved = true; });
    this.el.addEventListener('pointermove', e => {
      if (!ptrs.has(e.pointerId)) return;
      if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) moved = true;
      if (!moved) return;
      this.fitTarget = null;
      const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (ptrs.size === 1) { this.cam.x -= (e.clientX - prev[0]) / this.cam.k; this.cam.y -= (e.clientY - prev[1]) / this.cam.k; }
      else if (ptrs.size === 2) { const [p, q] = [...ptrs.values()], dist = Math.hypot(p[0] - q[0], p[1] - q[1]); if (last) this.cam.k = Math.max(.05, Math.min(8, this.cam.k * dist / last)); last = dist; }
      this.el.classList.remove('anim'); this.apply();
    });
    const up = e => {
      const tap = ptrs.has(e.pointerId) && ptrs.size === 1 && !moved && e.type === 'pointerup';
      ptrs.delete(e.pointerId); if (ptrs.size < 2) last = null;
      if (tap && this.opts.onTap) this.opts.onTap(this.screenToPlan(e.clientX, e.clientY));
    };
    this.el.addEventListener('pointerup', up); this.el.addEventListener('pointercancel', up);
    this.el.addEventListener('wheel', e => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, false); }, { passive: false });
  }
  zoom(f, animate = true) { this.fitTarget = null; this.setCam({ k: Math.max(.05, Math.min(8, this.cam.k * f)) }, animate); }
}
