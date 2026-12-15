// The way to the goal, found on the scene's own collision (the author, 2026-11-27, after presenting: "it was difficult to
// find out what to do ... maybe a more obvious path where to go like gta on the keymap? for non gamers?"). gp-nt-code,
// note_by: claude (the site-plan designer). The key map draws what this finds (keymap.js routeFor); nothing is drawn in
// the world (the author rejected in-world waypoint icons, 2026-11-12).
//
// The walkable space is NOT a prepared file: it is asked of the game's own collision (collider.js), on a grid of `cell`
// metres, and only where a search looks (lazily):
//   a grid point can be stood on when there is a floor under it within a step of where you come from (Walker.floorAt, as
//   the player's own step) and a box the body's width plus a margin (`body_m` each way, knee to head) cuts no triangle
//   (Collider.boxCount, as the player's body box, a little wider: so walls are kept a body's half-width off without the
//   Walker's seven wall rays per step, which cost ~40 times more in these scenes: 2 M triangles in 2 m bins);
//   a step to a neighbour (8 ways) is walkable when both points can be stood on, the floor between rises no more than a
//   step and falls no more than `max_drop` (a diagonal only when both its square neighbours are walkable too), and the
//   neighbour is inside the era's walk area (the scene file's bounds: polygon; under a roof it is free unless the area
//   says under_roof, as in the game's collide; from outside it, only inwards). The boxes of neighbours overlap, so
//   nothing thin stands unseen between two points. What changes in play (the shut exit door's line, the bolted verandah
//   door) is asked every time through `blocked`, never remembered.
// A search is A* over that grid, a few milliseconds a frame (slice_ms) until done, so walking never waits for it; what it
// learns of the ground is kept, so the next search over the same ground is quick. touch() says the scene may have changed
// (a door opened, a state swapped): the next search asks the collision afresh.
// The found line keeps off walls where there is room (a step that leaves a point beside a wall costs more), is pulled
// straight where the grid stepped, and its corners are rounded: a line to draw, not a path to steer by.
//
// Known gaps (2026-11-27): people and dogs are not obstacles (in play they are solid only towards them); a drop the game
// allows but deeper than max_drop (off the verandah's edge) is not taken, so the line goes by the steps; a gap narrower
// than 2 x body_m + cell at worst (0.7 m) can be missed though the player squeezes through (0.45 m); the goal must be
// within arrive_m of walkable ground in sight of it; else the line ends at the nearest ground within near_m of it (in
// sight of it if any is: a thing on a wall, a person behind a counter), found once the search has gone stall_seen points
// (stall_blind, out of sight) without getting nearer; else there is no route (the key map's pin and rim pointer stay).
// opts.exact (2026-11-30): no such nearest ground: the goal is walkable ground itself (a goal's dest:, the east door's inside),
// and ground merely in sight of it may be on the wrong side of a door (outside the open east door, seen through it).
import * as THREE from 'three';

const DIRS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DLEN = DIRS.map(([a, b]) => Math.hypot(a, b));
const KEY = (i, j) => (i + 32768) * 65536 + (j + 32768);
const BAN = (a, b) => `${a.i},${a.j}>${b.i},${b.j}`;   // a step of the grid, as the walked check bans it

class Heap {   // a binary heap on node.f
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(n) { const a = this.a; let i = a.push(n) - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p].f <= n.f) break; a[i] = a[p]; i = p; } a[i] = n; }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { let i = 0; const n = a.length; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && a[c + 1].f < a[c].f) c++; if (a[c].f >= last.f) break; a[i] = a[c]; i = c; } a[i] = last; }
    return top;
  }
}

export class NavRoute {
  // o: { walker: () => Walker (the era's), feet: () => the player's feet height,
  //      area: () => null | { poly: [{x, y}] (x east, y = z south), underRoof: bool, reach?: (x, z) => number (<= 1 inside) },
  //      blocked?: (ax, az, bx, bz) => bool (what changes in play),
  //      simFrom?: (x, z, feet) => [x, y, z] | null and simStep?: (p, toX, toZ, len) => void (one move of at most len towards
  //        (toX, toZ) on the game's own collision, p changed in place): with both, a found line is WALKED before it is given
  //        (_check below), and the numbers below }
  constructor(o) {
    this.o = { cell: 0.3, body_m: 0.2, arrive_m: 1.5, near_m: 3.5, stall_seen: 1500, stall_blind: 9000, max_nodes: 60000, slice_ms: 2.5, weight: 1.2, wall_cost: [0, 2.4, 0.7, 0], max_drop: 0.45,
      round_m: 0.7, check_ms: 5, check_step_m: 0.2, check_m: 25, check_tries: 6, ...o };
    this.grids = new Map();   // Walker -> { nodes: Map of key -> [levels] }
    this.sid = 0; this.job = null; this.stale = false; this.lastResult = null;
    this.stats = { searches: 0, last: null };
    this._d = new THREE.Vector3(); this._o = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
  }

  touch() { this.stale = true; }

  _grid() {
    const w = this.o.walker();
    if (!w) return null;
    let g = this.grids.get(w);
    if (!g) this.grids.set(w, g = { w, nodes: new Map(), count: 0, polyOf: null, poly: null, ban: new Set() });   // ban: steps the walked check refused
    return g;
  }

  // ---- the walk area (as collide's: inside, or how far outside; from outside, only inwards)
  _out(g, x, y, z) {
    const a = this.o.area?.();
    if (!a) return 0;
    let d = 0;
    if (a.poly) {
      if (g.polyOf !== a.poly) { g.polyOf = a.poly; g.poly = a.poly.map((p) => [p.x, p.y]); }
      const P = g.poly; let inside = false, best = Infinity;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const [ax, az] = P[j], [bx, bz] = P[i];
        if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) inside = !inside;
        const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1, t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
        const dd = Math.hypot(ax + ex * t - x, az + ez * t - z); if (dd < best) best = dd;
      }
      if (inside) return 0;
      d = best + 1e-3;
    } else if (a.reach) { const r = a.reach(x, z); if (r <= 1) return 0; d = r - 1 + 1e-3; }
    else return 0;
    if (!a.underRoof && g.w.col.raycast(this._o.set(x, y + g.w.eye, z), this._up, 15)) return 0;   // under a roof the walls do it
    return d;
  }

  // the grid point (i, j) as met coming from feet height yFrom: its node (ok or not). A point can have more than one level
  // (the lawn under the verandah's edge and the verandah): each is judged once and kept
  _at(g, i, j, yFrom) {
    const key = KEY(i, j), w = g.w;
    let L = g.nodes.get(key);
    if (L) for (const n of L) {
      if (n.ok ? (n.y - yFrom <= w.step + 0.03 && yFrom - n.y <= this.o.max_drop) : Math.abs(n.ref - yFrom) < 0.2) return n;
    }
    const c = this.o.cell, x = i * c, z = j * c, b = this.o.body_m;
    const f = w.floorAt(x, yFrom, z);
    const n = { i, j, x, z, y: f ? f.y : yFrom, ref: yFrom, ok: false, out: 0, room: -1, sid: 0, g: 0, f: 0, parent: null, closed: false };
    if (f && yFrom - f.y <= this.o.max_drop && w.col.boxCount(x - b, f.y + w.step, z - b, x + b, f.y + w.head, z + b, 1) === 0) { n.ok = true; n.out = this._out(g, x, f.y, z); }
    if (L) L.push(n); else g.nodes.set(key, [n]);
    g.count++;
    return n;
  }

  // the step from n to its k-th neighbour: the neighbour's node, or null
  _edge(g, n, k, dyn = true) {
    const m = this._at(g, n.i + DIRS[k][0], n.j + DIRS[k][1], n.y);
    if (!m.ok || (m.out > 0 && m.out > n.out)) return null;
    if (k & 1) {   // a diagonal: only round nothing (both square neighbours walkable, at this level)
      const a = this._at(g, n.i + DIRS[k][0], n.j, n.y), b = this._at(g, n.i, n.j + DIRS[k][1], n.y);
      if (!a.ok || !b.ok) return null;
    }
    if (dyn && this.o.blocked && this.o.blocked(n.x, n.z, m.x, m.z)) return null;
    if (dyn && g.ban.size && g.ban.has(BAN(n, m))) return null;   // a step the game's own collision refused (_check)
    return m;
  }

  // the room round a point: 1 beside something (a neighbour can't be stepped to), 2 one point further off, 3 open
  _room(g, n) {
    if (n.room > 0) return n.room;
    let r = 3;
    for (let k = 0; k < 8 && r > 1; k++) {
      const m = this._edge(g, n, k, false);
      if (!m) { r = 1; break; }
      if (r === 3) for (const q of [k, (k + 1) & 7, (k + 7) & 7]) if (!this._edge(g, m, q, false)) { r = 2; break; }
    }
    return (n.room = r);
  }

  // the grid point to start from: the nearest of those round (x, z) that can be stood on, with no wall between
  // (a generator since 2026-11-30, the Quest performance pass; note_by: claude: it yields between its costly steps, so _run can
  // keep it inside the slice budget. Was called whole from route() / _begin(): on a headset's CPU its walks to six candidate
  // points, each step on the game's full collision, were one long frame every time the key map asked for a way)
  *_start(g, x, z, feet, avoid = null) {
    const c = this.o.cell, w = g.w, i0 = Math.round(x / c), j0 = Math.round(z / c);
    const f0 = w.floorAt(x, feet, z); if (!f0) return null;
    const C = [], sim = this.o.simFrom && this.o.simStep;
    // (asked again with points to avoid: the player stands in a pocket, or the nearest point could not be walked to. Then
    // further afield, 2.4 m, and by walking alone: the way out of a nook is seldom a straight sight line)
    const wide = !!(avoid && avoid.size && sim), R = wide ? 8 : 2;
    let looked = 0;
    for (let di = -R; di <= R; di++) for (let dj = -R; dj <= R; dj++) {
      if (++looked % 16 === 0) yield null;   // (Quest r4: was 64; the ordinary scan has 25 in all)
      const nx = (i0 + di) * c, nz = (j0 + dj) * c, d = Math.hypot(nx - x, nz - z);
      const n = this._at(g, i0 + di, j0 + dj, f0.y);
      if (!n.ok || Math.abs(n.y - f0.y) > 0.5 || avoid?.has(n)) continue;
      if (!wide && d > 0.05 && w.col.raycast(this._o.set(x, f0.y + 0.95, z), this._d.set((nx - x) / d, 0, (nz - z) / d), d)) continue;
      C.push([d, n]);
    }
    if (!C.length) return null;
    C.sort((a, b) => a[0] - b[0]);
    if (wide) {   // the nearest outside the pocket that the player can walk to (every third, to look round: 12 tries at most)
      const step = this.o.check_step_m;
      for (let q = 0, tried = 0; q < C.length && tried < 12; q += 3, tried++) {
        const [d, n] = C[q], p = this.o.simFrom(x, z, feet); if (!p) break;
        for (let k = Math.ceil(d / step) + 6; k > 0 && Math.hypot(n.x - p[0], n.z - p[2]) > 0.12; k--) { this.o.simStep(p, n.x, n.z, step); yield null; }
        if (Math.hypot(n.x - p[0], n.z - p[2]) <= 0.25) return n;
      }
      return null;
    }
    // ... and one the player can really walk to (2026-11-28): the ray alone passes over a bench and through a window's
    // opening, and a start on the wrong side of either gives a line that cannot be begun, or none. The nearest six are tried
    if (sim) {
      const step = this.o.check_step_m;
      for (const [d, n] of C.slice(0, 6)) {
        const p = this.o.simFrom(x, z, feet); if (!p) break;
        for (let k = Math.ceil(d / step) + 3; k > 0 && Math.hypot(n.x - p[0], n.z - p[2]) > 0.12; k--) { this.o.simStep(p, n.x, n.z, step); yield null; }
        if (Math.hypot(n.x - p[0], n.z - p[2]) <= 0.25) return n;
      }
    }
    return C[0][1];
  }

  // ---- the search, in slices
  // from: [x, z]; to: [[x, z], ...] (any of them); -> Promise of { pts: [[x, z], ...], len_m, to: [x, z], ms, nodes } or null
  route(from, to, opts = {}) {
    if (this.job) { const j = this.job; this.job = null; j.resolve(null); }   // a newer question replaces the one in hand
    this.lastResult = null;
    const job = this._begin(from, to, opts);
    if (!job) return Promise.resolve(null);
    return new Promise((resolve) => {
      job.resolve = resolve; this.job = job;
      if (opts.sync) this._run(Infinity); else this._pump();
    });
  }
  // at once (checks): the same search, not sliced
  routeNow(from, to, opts = {}) { this.route(from, to, { ...opts, sync: true }); return this.lastResult; }

  _begin(from, to, opts) {
    const g = this._grid(); if (!g) return null;
    if (this.stale) { for (const q of this.grids.values()) { q.nodes.clear(); q.count = 0; q.ban.clear(); } this.stale = false; }
    const feet = opts.feet ?? this.o.feet();
    const T = (to || []).filter(Boolean);
    if (!T.length && !opts.flood) { this.stats.last = { ok: false, why: 'no goal' }; return null; }
    // the start point is found in _run, inside the slices (_start yields between its walks): nothing costly here
    return { feet, avoid: opts.avoid || null, tries: opts.tries || 0, sync: !!opts.sync, g, sid: 0, open: new Heap(), T, from, start: null, startG: this._start(g, from[0], from[1], feet, opts.avoid),
      best: null, bestD: Infinity, bestAt: 0, seen: null, seenD: Infinity, seenAt: 0, n: 0, ms: 0, slices: 0, worst: 0, line: null, done: false, flood: !!opts.flood, exact: !!opts.exact, max: opts.max ?? this.o.max_nodes, t0: performance.now(), resolve: () => {} };
  }

  _pump() {
    if (this._raf || !this.job) return;
    const tick = () => { this._raf = 0; if (!this.job) return; this._run(this.o.slice_ms); if (this.job) this._raf = requestAnimationFrame(tick); };
    this._raf = requestAnimationFrame(tick);
  }

  _h(J, n) { let d = Infinity; for (const t of J.T) { const q = Math.hypot(t[0] - n.x, t[1] - n.z); if (q < d) d = q; } return d; }

  // is the goal reached from n? within arrive_m of it with nothing between at head height (a counter is talked across, a wall is not)
  _arrived(J, n, d, within = this.o.arrive_m) {
    if (d > within) return null;
    for (const t of J.T) {
      const q = Math.hypot(t[0] - n.x, t[1] - n.z);
      if (q > within) continue;
      if (q < 0.45) return t;
      this._d.set((t[0] - n.x) / q, 0, (t[1] - n.z) / q);
      if (!J.g.w.col.raycast(this._o.set(n.x, n.y + 1.45, n.z), this._d, q - 0.15)) return t;
    }
    return null;
  }

  _run(budget) {
    const J = this.job, t0 = performance.now();
    const more = () => { const dt = performance.now() - t0; J.ms += dt; J.slices++; if (dt > J.worst) J.worst = dt; };
    if (!J.start) {   // the start point first, in slices (its walks to the nearest points)
      let r;
      while (!(r = J.startG.next()).done) if (performance.now() - t0 > budget) { more(); return; }
      if (!r.value) { more(); this.job = null; this.stats.last = { ok: false, why: 'no ground to start from', tries: J.tries, ms: +J.ms.toFixed(1) }; this.lastResult = null; J.resolve(null); return; }
      J.start = r.value; J.sid = ++this.sid;
      J.start.sid = J.sid; J.start.g = 0; J.start.parent = null; J.start.closed = false; J.start.f = 0;
      J.open.push(J.start);
      if (performance.now() - t0 > budget) { more(); return; }
    }
    if (!J.line && !J.done) {
      const W = this.o.weight, WC = this.o.wall_cost, cell = this.o.cell, A = this.o.arrive_m;
      let done = null, found = null;
      while (J.open.size) {
        if (performance.now() - t0 > budget) break;
        const n = J.open.pop();
        if (n.closed) continue;
        n.closed = true; J.n++;
        if (J.n <= 150) (J.first || (J.first = [])).push(n);
        if (!J.flood) {
          const d = this._h(J, n), t = this._arrived(J, n, d);
          if (t) { found = n; done = t; break; }
          if (d < J.bestD - 0.05) { J.bestD = d; J.best = n; J.bestAt = J.n; }
          if (!J.exact && d <= this.o.near_m && d < J.seenD - 0.05 && this._arrived(J, n, d, this.o.near_m)) { J.seenD = d; J.seen = n; J.seenAt = J.n; }
          // near it and no nearer for a long while: as near as the ground gets (the goal is on a wall, behind a counter, among stock)
          if (!J.exact && ((J.seen && J.n - J.seenAt > this.o.stall_seen) || (J.bestD <= this.o.near_m && J.n - J.bestAt > this.o.stall_blind))) { J.open.a.length = 0; break; }
        }
        if (J.n >= J.max) { J.open.a.length = 0; break; }
        const k1 = 1 + (WC[this._room(J.g, n)] || 0);   // leaving a point beside a wall costs more: the line keeps off walls
        for (let k = 0; k < 8; k++) {
          const m = this._edge(J.g, n, k);
          if (!m) continue;
          if (m.sid !== J.sid) { m.sid = J.sid; m.closed = false; m.g = Infinity; } else if (m.closed) continue;
          const g2 = n.g + DLEN[k] * cell * k1;
          if (g2 < m.g) { m.g = g2; m.parent = n; m.f = g2 + (J.flood ? 0 : W * Math.max(0, this._h(J, m) - A)); J.open.push(m); }
        }
      }
      if (!found && J.open.size) { more(); return; }   // more next frame
      // the search is over: reached, or nothing more to look at (then the nearest point reached, if near enough)
      if (!J.flood) {
        if (!found && !J.exact && (J.seen || (J.best && J.bestD <= this.o.near_m))) { found = J.seen || J.best; done = J.T.reduce((a, t) => (Math.hypot(t[0] - found.x, t[1] - found.z) < Math.hypot(a[0] - found.x, a[1] - found.z) ? t : a)); }
        if (found) { const path = []; for (let n = found; n; n = n.parent) path.push(n); path.reverse();
          J.line = { path, target: done, keep: [0], a: 0, b: 1, t: 1, room: Math.min(2, this._room(J.g, path[0])) }; }
      }
      J.done = true;
      // nothing found from a pocket of a few points (150 at most, 13 m2) (the player stands in a nook the grid cannot leave: between a bench and a
      // wall, beside a seated person; the body squeezes through 0.45 m, the grid needs 0.7): asked again from the next
      // nearest point the player can walk to, outside the pocket (2026-11-28)
      if (!J.line && !J.flood && J.n <= 150 && J.tries < this.o.check_tries && this.o.simFrom) {
        const avoid = J.avoid || new Set(); for (const n of J.first || []) avoid.add(n);
        more();
        const J2 = this._begin(J.from, J.T, { feet: J.feet, avoid, tries: J.tries + 1, sync: J.sync });
        if (J2) { J2.resolve = J.resolve; J2.t0 = J.t0; J2.ms = J.ms; J2.slices = J.slices; J2.worst = J.worst; this.job = J2; if (J.sync) this._run(Infinity); return; }
      }
    }
    if (J.line && !this._pull(J, t0, budget)) { more(); return; }   // the line pulled straight, in slices too
    if (J.line && this.o.simFrom && this.o.simStep && !J.flood && !J.checked) {   // ... and walked on the game's own collision
      const c = this._check(J, t0, budget);
      if (c === 'again') { more(); return; }
      if (c === 'search') {   // a step or a start refused: asked again without it
        more();
        const J2 = this._begin(J.from, J.T, { feet: J.feet, avoid: J.avoid, tries: J.tries + 1, sync: J.sync });
        if (J2) { J2.resolve = J.resolve; J2.t0 = J.t0; J2.ms = J.ms; J2.slices = J.slices; J2.worst = J.worst; this.job = J2; if (J.sync) this._run(Infinity); return; }
      }
    }
    more();
    this.job = null;
    const res = J.line ? this._line(J) : null;
    const st = { ok: !!res, walked: J.chk ? J.chk.state : null, tries: J.tries, ms: +J.ms.toFixed(1), slices: J.slices, worst_slice_ms: +J.worst.toFixed(1), wall_ms: +(performance.now() - J.t0).toFixed(0), nodes: J.n, known: J.g.count, len_m: res?.len_m ?? null };
    this.stats.searches++; this.stats.last = st;
    const out = res ? { ...res, ...st } : (J.flood ? { flood: true, ...st } : null);
    this.lastResult = out;
    J.resolve(out);
  }

  // ---- from grid steps to a line
  // pulled straight: from each kept point, the furthest later one a straight line over the grid reaches, with no less room
  // round it than the stepped way had (and not beside a wall where the stepped way was not). false: out of time, more next frame
  _pull(J, t0, budget) {
    const S = J.line, P = S.path, g = J.g;
    while (S.a < P.length - 1) {
      while (S.t < P.length && S.t - S.a < 260) {
        if (performance.now() - t0 > budget) return false;
        S.room = Math.min(S.room, this._room(g, P[S.t]));
        const ok = S.t === S.a + 1 || this._straight(g, P[S.a], P[S.t], S.room, t0 + budget);
        if (ok === null) return false;   // (out of time inside the test: the same test again next slice, from the cached grid)
        if (ok) S.b = S.t; else if (S.t - S.b > 14) break;
        S.t++;
      }
      S.keep.push(S.b); S.a = S.b; S.b = S.t = S.a + 1;
      S.room = Math.min(2, this._room(g, P[S.a]));
    }
    return true;
  }
  _line(J) {
    const S = J.line, path = S.path, target = S.target;
    let pts = S.keep.map((k) => [path[k].x, path[k].z]);
    if (S.keepStart) pts.unshift([J.from[0], J.from[1]]); else pts[0] = [J.from[0], J.from[1]];
    // the last leg to the goal itself when it is close (else the line ends where the walking does)
    const L = pts[pts.length - 1], dT = Math.hypot(target[0] - L[0], target[1] - L[1]);
    if (dT > 0.05 && dT <= this.o.arrive_m) pts.push([target[0], target[1]]);
    if (!S.unpulled) pts = this._round(pts);   // (a line the walked check had to step out again keeps its corners)
    let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return { pts: pts.map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]), len_m: +len.toFixed(1), to: target, grid_steps: path.length };
  }

  // THE LINE WALKED (2026-11-28; the author: "fix route"). The grid judges a point by a box at knee-to-head height and a
  // straight leg by the grid points under it; the player is moved by the game's own collision (walker.move and the scene's
  // rules), which stops at things the grid passes: a low bench beside the start (the start's link was one ray at 0.95 m), a
  // post or a pile on a pulled-straight leg. A test from some hundred standable spots a scene found about 1 line in 25 that
  // could not be walked. So each line is walked before it is given, from where the player stands, leg by leg (not the last
  // hop to the goal itself: that one may cross a counter): a leg that does not arrive is stepped out again point by point; a
  // single step that does not arrive is banned (g.ban) and the way is searched again; a start that cannot be walked to is
  // avoided. In slices (check_ms a frame; Shek Tsai Leng's collision takes ~2 ms a move), the first check_m metres only: the key
  // map asks again every recheck_m walked along the line, so the walked part stays ahead of the player.
  // -> 'ok' | 'again' (more next frame) | 'search' (ask again)
  _check(J, t0, budget) {
    const S = J.line, P = S.path, o = this.o;
    let C = J.chk;
    if (!C) {
      const p = o.simFrom(J.from[0], J.from[1], J.feet);
      if (!p) { J.checked = true; return 'ok'; }
      C = J.chk = { p, k: S.keepStart ? 0 : 1, legFrom: p.slice(), n: 0, walked: 0, state: 'walking', fixed: 0 };
      if (Math.hypot(P[0].x - J.from[0], P[0].z - J.from[1]) < 0.05) { S.keepStart = false; C.k = 1; }
    }
    // (Quest r4, 2026-11-30; note_by: claude) one deadline for every phase: the slice's own (check_ms 5 used to stretch a 2.5 ms
    // slice to 5); a step that would run past it waits for the next slice
    const lim = budget, step = o.check_step_m;
    while (C.k < S.keep.length) {
      const idx = S.keep[C.k], T = P[idx];
      // one leg: towards T until there, or it stops getting nearer
      let d = Math.hypot(T.x - C.p[0], T.z - C.p[2]);
      if (C.n === 0) { C.left = Math.ceil(d / step) + 4; C.best = d; C.legFrom = C.p.slice(); }
      while (d > 0.12 && C.left > 0) {
        if (performance.now() - t0 > lim) return 'again';
        o.simStep(C.p, T.x, T.z, step); C.left--; C.n++; C.walked += step;
        d = Math.hypot(T.x - C.p[0], T.z - C.p[2]);
      }
      if (d <= 0.3) { C.k++; C.n = 0; if (C.walked > o.check_m) break; continue; }
      // the leg did not arrive
      const fromHere = C.k === 0 || (C.k === 1 && !S.keepStart), a = fromHere ? -1 : S.keep[C.k - 1];   // the grid index it left from (-1: where the player stands)
      C.fixed++;
      if (fromHere && !S.keepStart) {   // the first leg ran past the start's own grid point: that point and the ones after it put back
        const add = []; for (let i = 1; i < idx; i++) add.push(i);
        S.keep.splice(1, 0, ...add); S.keepStart = true; S.unpulled = true;
        C.k = 0; C.p = C.legFrom.slice(); C.n = 0;
        continue;
      }
      if (!fromHere && idx - a > 1) {   // a pulled-straight leg: its grid points put back
        const add = []; for (let i = a + 1; i < idx; i++) add.push(i);
        S.keep.splice(C.k, 0, ...add); S.unpulled = true;
        C.p = C.legFrom.slice(); C.n = 0;
        continue;
      }
      if (J.tries >= o.check_tries) { C.state = 'not walkable, given as found'; J.checked = true; return 'ok'; }
      if (a === -1) (J.avoid || (J.avoid = new Set())).add(P[0]);       // the start's grid point cannot be walked to: another
      else { J.g.ban.add(BAN(P[a], T)); J.g.ban.add(BAN(T, P[a])); }     // this one step is not there
      C.state = 'searching again';
      return 'search';
    }
    C.state = C.fixed ? `walked, ${C.fixed} leg(s) stepped out` : 'walked'; J.checked = true;
    return 'ok';
  }

  // can a straight line run from a to b over the grid: each grid point it passes is stepped to from the one before and has
  // `room` round it
  _straight(g, a, b, room, deadline = Infinity) {   // true / false, or null when the deadline passed inside it (Quest r4)
    const c = this.o.cell, L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(L / (c * 0.5)));
    let prev = a;
    for (let s = 1; s <= n; s++) {
      if ((s & 3) === 0 && performance.now() > deadline) return null;
      const t = s / n, i = Math.round((a.x + (b.x - a.x) * t) / c), j = Math.round((a.z + (b.z - a.z) * t) / c);
      if (i === prev.i && j === prev.j) continue;
      const di = i - prev.i, dj = j - prev.j;
      if (Math.abs(di) > 1 || Math.abs(dj) > 1) return false;
      const m = this._edge(g, prev, DIRS.findIndex((d) => d[0] === di && d[1] === dj));
      if (!m || this._room(g, m) < room) return false;
      prev = m;
    }
    return prev === b;
  }

  // corners rounded (each cut back by at most round_m along its two legs, a quadratic curve between)
  _round(pts) {
    const R = this.o.round_m; if (pts.length < 3 || !R) return pts;
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], [cx, cz] = pts[i + 1];
      const la = Math.hypot(bx - ax, bz - az), lc = Math.hypot(cx - bx, cz - bz);
      const r = Math.min(R, la * 0.45, lc * 0.45);
      if (r < 0.08) { out.push(pts[i]); continue; }
      const p0 = [bx + (ax - bx) / la * r, bz + (az - bz) / la * r], p1 = [bx + (cx - bx) / lc * r, bz + (cz - bz) / lc * r];
      for (let s = 0; s <= 4; s++) { const t = s / 4, u = 1 - t; out.push([u * u * p0[0] + 2 * u * t * bx + t * t * p1[0], u * u * p0[1] + 2 * u * t * bz + t * t * p1[1]]); }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  // the feet height of the known ground nearest (x, z), within two grid points (checks: where to put the player), or null
  yNear(x, z) {
    const g = this._grid(); if (!g) return null;
    const c = this.o.cell, i0 = Math.round(x / c), j0 = Math.round(z / c); let best = null, bd = Infinity;
    for (let di = -2; di <= 2; di++) for (let dj = -2; dj <= 2; dj++) for (const n of g.nodes.get(KEY(i0 + di, j0 + dj)) || []) {
      const d = Math.hypot(n.x - x, n.z - z); if (n.ok && d < bd) { bd = d; best = n.y; }
    }
    return best;
  }

  // ---- the debug view (?route=1): everything walkable from `from`, looked at in slices; then debug() for drawing
  flood(from, max = 150000, opts = {}) { return this.route(from, [], { ...opts, flood: true, max }); }
  // what is known of the ground: [x, z, room (1 beside a wall .. 3 open, 0 not yet asked), out (m outside the walk area)] per
  // grid point stood on, and the points refused as [x, z]
  debug() {
    const g = this._grid(); if (!g) return null;
    const nodes = [], walls = [];
    for (const L of g.nodes.values()) for (const n of L) { if (n.ok) nodes.push([n.x, n.z, Math.max(0, n.room), n.out]); else walls.push([n.x, n.z]); }
    return { cell: this.o.cell, nodes, walls };
  }
}
