// DALIL route line: drawn so it never touches a wall of the floor plan, at any zoom.
// (Founder, 29 Nov 2026: "the line that shows you where you need to go should not ever touch the walls of the floor
// plan... not even on the drawing.")
//
// Three parts:
// 1. drawnWalls(map): the plan's wall lines, minus the pieces where the floor is walkable. Record drawings carry door
//    frames and thresholds as lines across openings; the Mapper already leaves them out of the walking grid, but they
//    were still drawn as walls, so the route crossed them on screen (Fort Sam Houston, Fine Arts, Cal Poly level 2).
// 2. The router keeps routes off walls where there is room (router.js: NEAR_M / CLEAR_M).
// 3. routeRuns(walls, path) + routeHalfWidth(): the line is drawn in metres, as wide as the space around it allows
//    at the current zoom: the line's outer edge stays a pixel and a half clear of the wall's drawn stroke.
import { Router } from './router.js';

const routers = new WeakMap();
/** One router per map, shared by the app, the map views and the real map (its grids are big). */
export function routerFor(map) { if (!map?.nav) return null; let r = routers.get(map); if (!r) routers.set(map, r = new Router(map)); return r; }

const drawn = new WeakMap();
export function drawnWalls(map) {
  if (!map?.plan) return [];
  let out = drawn.get(map); if (out) return out;
  const walls = map.plan.walls || [], g = map.nav ? safeGrid(map) : null;
  if (!g) { drawn.set(map, walls); return walls; }
  const step = Math.min(0.05, g.cell / 2);
  const blocked = (x, y) => { const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell); return i < 0 || j < 0 || i >= g.W || j >= g.H || !!g.occ[j * g.W + i]; };
  out = [];
  for (const w of walls) {
    // One point per sample would be heavy: along a straight piece only the latest point is kept ("movable" tail);
    // a run's first point and the wall's corners stay.
    let run = [], movable = false;
    const flush = () => { if (run.length > 1) { let L = 0; for (let k = 1; k < run.length; k++) L += Math.hypot(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]); if (L >= 0.1) out.push(run); } run = []; movable = false; };
    for (let i = 1; i < w.length; i++) {
      const [ax, ay] = w[i - 1], [bx, by] = w[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / step));
      for (let s = i === 1 ? 0 : 1; s <= n; s++) {
        const x = ax + (bx - ax) * s / n, y = ay + (by - ay) * s / n;
        if (!blocked(x, y)) { flush(); continue; }
        if (run.length && movable) run[run.length - 1] = [x, y]; else run.push([x, y]);
        movable = run.length > 1 && s < n;
      }
    }
    flush();
  }
  drawn.set(map, out); return out;
}
function safeGrid(map) { try { return routerFor(map).grid('walk'); } catch { return null; } }

// ---- Distance to the nearest drawn wall (a bucket grid of segments, 2 m cells) ----
const indexes = new WeakMap();
function indexOf(walls) {
  let ix = indexes.get(walls); if (ix) return ix;
  const B = 2, cells = new Map(), key = (i, j) => i * 100003 + j;
  for (const w of walls) for (let i = 1; i < w.length; i++) {
    const s = [w[i - 1][0], w[i - 1][1], w[i][0], w[i][1]];
    const i0 = Math.floor(Math.min(s[0], s[2]) / B), i1 = Math.floor(Math.max(s[0], s[2]) / B), j0 = Math.floor(Math.min(s[1], s[3]) / B), j1 = Math.floor(Math.max(s[1], s[3]) / B);
    for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = key(a, b); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(s); }
  }
  ix = { B, cells, key }; indexes.set(walls, ix); return ix;
}
const segDist = (px, py, s) => { const dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy; let t = L2 ? ((px - s[0]) * dx + (py - s[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(s[0] + t * dx - px, s[1] + t * dy - py); };
/** Metres from (x, y) to the nearest drawn wall, up to cap. */
export function wallDistance(walls, x, y, cap = 1.2) {
  const { B, cells, key } = indexOf(walls), i = Math.floor(x / B), j = Math.floor(y / B), r = Math.ceil(cap / B);
  let m = cap;
  for (let a = i - r; a <= i + r; a++) for (let b = j - r; b <= j + r; b++) { const l = cells.get(key(a, b)); if (l) for (const s of l) { const d = segDist(x, y, s); if (d < m) m = d; } }
  return m;
}

const LEVELS = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.8, 1.0];
const levelOf = c => { let l = LEVELS[0]; for (const v of LEVELS) if (v <= c) l = v; return l; };
/** The path cut into runs by how much room there is around it: [{ path, room }] (room = metres to the nearest wall,
 *  rounded down to a level). Sampled every 10 cm, so a corner or a doorway gets its own narrower run. */
export function routeRuns(walls, path) {
  if (!path || path.length < 2) return [];
  const runs = []; let cur = null;
  const add = (x, y, room) => {
    if (cur && cur.room === room) { cur.path.push([x, y]); return; }
    const last = cur?.path[cur.path.length - 1];
    cur = { room, path: last ? [last, [x, y]] : [[x, y]] }; runs.push(cur);
  };
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / 0.1));
    for (let s = i === 1 ? 0 : 1; s <= n; s++) { const x = ax + (bx - ax) * s / n, y = ay + (by - ay) * s / n; add(x, y, levelOf(wallDistance(walls, x, y))); }
  }
  // A run's room is the least room along it and at both ends (where it meets its neighbours): round caps reach there too.
  for (let k = 0; k < runs.length; k++) runs[k].room = Math.min(runs[k].room, runs[k - 1]?.room ?? 9, runs[k + 1]?.room ?? 9);
  // Simplify each run's points (collinear ones dropped).
  for (const r of runs) r.path = r.path.filter((p, k, a) => k === 0 || k === a.length - 1 || Math.abs((p[0] - a[k - 1][0]) * (a[k + 1][1] - p[1]) - (p[1] - a[k - 1][1]) * (a[k + 1][0] - p[0])) > 1e-4);
  return runs.filter(r => r.path.length > 1);
}

export const LINE = { maxM: 0.5, maxPx: 8, gapPx: 1.25, gapM: 0.03, minPx: 0.5, fitPpm: 6.5 };
/** Half the line's full width (outline included), in metres, for a run with `room` metres to the nearest wall's
 *  centre line, at `ppm` screen pixels per metre. The wall's own half width counts: wallHalfM when walls are drawn in
 *  metres (the floor map: 1.5 world px = 15 cm, scaling with the zoom), wallPx when they are a fixed screen width
 *  (the real map). Then a clear gap of gapPx on screen plus gapM. 0 = too tight to draw here at this zoom. */
export function routeHalfWidth(room, ppm, { wallHalfM = 0, wallPx = 0, soft = 1 } = {}) {
  // soft: how much the browser stretches the drawing there (a tilted view's near side), which softens edges
  const h = Math.min(LINE.maxM, LINE.maxPx / ppm, room - wallHalfM - (wallPx / 2 + LINE.gapPx * soft) / ppm - LINE.gapM);
  return h * ppm >= LINE.minPx ? h : 0;
}
