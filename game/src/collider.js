// Collision against a scene glb's own triangles (2026-11-12): walls, furniture and floors, for walking.
// The triangles are taken once in world space and binned on a flat grid (x/z), so a short ray only tests the
// few triangles in the cells it crosses. Rays are double-sided (a wall seen from inside still blocks).
// A mesh can be left out with mesh.userData.noCollide = true (checked at query time, so a door leaf can be
// switched off when it opens).
import * as THREE from 'three';

export class Collider {
  constructor(cell = 2, fine = 0.5) {
    this.cell = cell; this.fine = fine;
    this.meshes = [];
    this.pos = [];        // flat xyz per vertex, 3 vertices per triangle
    this.owner = [];      // mesh index per triangle
    this.grid = new Map();
  }

  // pass-through boxes (2026-11-16, the author: a door leaf the player snagged on): [{ test(mesh) -> bool, overlaps(xyz x 3) -> bool }].
  // A triangle of a matching mesh whose extent meets the box is left out of the collision (it stays drawn)
  passThrough(rules) { this.passRules = rules || []; this.passed = 0; }

  add(mesh) {
    const g = mesh.geometry, p = g.attributes.position, idx = g.index;
    const n = idx ? idx.count : p.count, mi = this.meshes.push(mesh) - 1;
    mesh.updateWorldMatrix(true, false);
    const rules = (this.passRules || []).filter((r) => r.test(mesh));
    const v = new THREE.Vector3(), t = [];
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(mesh.matrixWorld);
      t.push(v.x, v.y, v.z);
      if (i % 3 !== 2) continue;
      if (rules.length && rules.some((r) => r.overlaps(t))) {   // the triangle's extent meets the box: not walked into, but
        this.passed++; (this.held ||= { pos: [], owner: [] }); this.held.pos.push(...t); this.held.owner.push(mi);   // kept for sight()
        t.length = 0; continue;
      }
      this.pos.push(...t); this.owner.push(mi); t.length = 0;
    }
  }

  build() {
    this.P = Float32Array.from(this.pos); this.pos = null;
    this.O = Uint32Array.from(this.owner); this.owner = null;
    const nt = this.O.length, c = this.cell, P = this.P;
    // (Quest r4, 2026-11-30; note_by: claude) TWO GRIDS: a triangle spanning at most 16 cells of a fine grid (fine m, 0.5) goes
    // there; a larger one (terrain, a whole floor) stays in the coarse grid (cell m), so the fine grid never fills with copies of
    // big triangles. A query gathers from both: the same triangles as one grid, far fewer candidates where the rooms are dense
    // (the 1982 hall: ~4,300 a query in 2 m cells). fine 0: one grid, as before (?colcell=0)
    const f = this.fine || 0; this.fgrid = f ? new Map() : null;
    for (let t = 0; t < nt; t++) {
      const k = t * 9;
      const x0 = Math.min(P[k], P[k + 3], P[k + 6]), x1 = Math.max(P[k], P[k + 3], P[k + 6]);
      const z0 = Math.min(P[k + 2], P[k + 5], P[k + 8]), z1 = Math.max(P[k + 2], P[k + 5], P[k + 8]);
      let G = this.grid, s = c;
      if (f && (Math.floor(x1 / f) - Math.floor(x0 / f) + 1) * (Math.floor(z1 / f) - Math.floor(z0 / f) + 1) <= 16) { G = this.fgrid; s = f; }
      for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) {
        for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
          const key = i * 100003 + j;
          let a = G.get(key);
          if (!a) G.set(key, a = []);
          a.push(t);
        }
      }
    }
    this.stamp = new Uint32Array(nt); this.pass = 0;
    // (Quest r4, 2026-11-30; note_by: claude) each triangle's bounds, padded 1 mm: a ray or a box that misses them misses the
    // triangle, so it is rejected with a few comparisons before the exact test (the exact tests, the triangles and the nearest
    // hit are unchanged). Collider.fast = false: the exact test on every candidate, as before (?colfast=0, to compare).
    // stats: queries, candidates gathered, candidates past the bounds, exact tests
    const B = this.B = new Float32Array(nt * 6), E = 1e-3;
    for (let t = 0; t < nt; t++) {
      const k = t * 9, b = t * 6;
      B[b] = Math.min(P[k], P[k + 3], P[k + 6]) - E; B[b + 1] = Math.max(P[k], P[k + 3], P[k + 6]) + E;
      B[b + 2] = Math.min(P[k + 1], P[k + 4], P[k + 7]) - E; B[b + 3] = Math.max(P[k + 1], P[k + 4], P[k + 7]) + E;
      B[b + 4] = Math.min(P[k + 2], P[k + 5], P[k + 8]) - E; B[b + 5] = Math.max(P[k + 2], P[k + 5], P[k + 8]) + E;
    }
    this.stats = { rays: 0, boxes: 0, cand: 0, tested: 0 };
    if (this.held) {   // the pass-through triangles in a grid of their own (sight only)
      const h = new Collider(c); h.meshes = this.meshes; h.pos = this.held.pos; h.owner = this.held.owner;
      this.held = null; this.drawnOnly = h.build();
    }
    return this;
  }

  // a sight line (2026-11-24): like raycast, but through everything DRAWN, the pass-through door leaves and furniture
  // included (they are walked through, not seen through)
  sight(o, d, far) {
    const a = this.raycast(o, d, far);
    return this.drawnOnly?.raycast(o, d, a ? a.t : far) || a;
  }

  get triangles() { return this.O ? this.O.length : 0; }

  // nearest hit along origin + dir * t, 0 < t < far: { t, point, normal (unit, world), mesh } or null
  // every cell of grid G (cell size c) the ray's x/z shadow crosses, in order (a 2D grid walk), its new triangles into cand.
  // 2026-11-24: was points every half cell, which stepped over the corner cell of a diagonal ray (the soy sauce room's screen)
  _walk(G, c, o, d, far, cand) {
    let i = Math.floor(o.x / c), j = Math.floor(o.z / c);
    const i1 = Math.floor((o.x + d.x * far) / c), j1 = Math.floor((o.z + d.z * far) / c);
    const si = d.x > 0 ? 1 : -1, sj = d.z > 0 ? 1 : -1;
    const tdx = d.x ? c / Math.abs(d.x) : Infinity, tdz = d.z ? c / Math.abs(d.z) : Infinity;
    let tx = d.x ? ((si > 0 ? i + 1 : i) * c - o.x) / d.x : Infinity, tz = d.z ? ((sj > 0 ? j + 1 : j) * c - o.z) / d.z : Infinity;
    for (let n = Math.abs(i1 - i) + Math.abs(j1 - j) + 1; n > 0; n--) {
      const a = G.get(i * 100003 + j);
      if (a) for (const tri of a) if (this.stamp[tri] !== this.pass) { this.stamp[tri] = this.pass; cand.push(tri); }
      if (tx < tz) { i += si; tx += tdx; } else { j += sj; tz += tdz; }
    }
  }

  raycast(o, d, far) {
    const P = this.P, cand = [];
    this.pass++;
    this._walk(this.grid, this.cell, o, d, far, cand);
    if (this.fgrid) this._walk(this.fgrid, this.fine, o, d, far, cand);
    let best = far, hit = -1, nx = 0, ny = 0, nz = 0;
    const off = this.off, B = this.B, fast = this.fast !== false && B, S = this.stats;
    const ix = 1 / d.x, iy = 1 / d.y, iz = 1 / d.z;   // (Infinity for an axis the ray does not move along: handled below)
    S.rays++; S.cand += cand.length;
    for (const tri of cand) {
      if (fast) {   // the ray's span [0, best] against the triangle's bounds (slabs)
        const b = tri * 6; let t0 = 0, t1 = best;
        if (d.x !== 0) { let a = (B[b] - o.x) * ix, c2 = (B[b + 1] - o.x) * ix; if (a > c2) { const q = a; a = c2; c2 = q; } if (a > t0) t0 = a; if (c2 < t1) t1 = c2; if (t0 > t1) continue; }
        else if (o.x < B[b] || o.x > B[b + 1]) continue;
        if (d.y !== 0) { let a = (B[b + 2] - o.y) * iy, c2 = (B[b + 3] - o.y) * iy; if (a > c2) { const q = a; a = c2; c2 = q; } if (a > t0) t0 = a; if (c2 < t1) t1 = c2; if (t0 > t1) continue; }
        else if (o.y < B[b + 2] || o.y > B[b + 3]) continue;
        if (d.z !== 0) { let a = (B[b + 4] - o.z) * iz, c2 = (B[b + 5] - o.z) * iz; if (a > c2) { const q = a; a = c2; c2 = q; } if (a > t0) t0 = a; if (c2 < t1) t1 = c2; if (t0 > t1) continue; }
        else if (o.z < B[b + 4] || o.z > B[b + 5]) continue;
      }
      if (off && off[tri]) continue;
      if (this.meshes[this.O[tri]].userData.noCollide) continue;
      S.tested++;
      const k = tri * 9;
      const e1x = P[k + 3] - P[k], e1y = P[k + 4] - P[k + 1], e1z = P[k + 5] - P[k + 2];
      const e2x = P[k + 6] - P[k], e2y = P[k + 7] - P[k + 1], e2z = P[k + 8] - P[k + 2];
      const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (Math.abs(det) < 1e-10) continue;
      const inv = 1 / det;
      const tx = o.x - P[k], ty = o.y - P[k + 1], tz = o.z - P[k + 2];
      const u = (tx * px + ty * py + tz * pz) * inv;
      if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
      const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
      if (v < 0 || u + v > 1) continue;
      const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
      if (t > 1e-4 && t < best) {
        best = t; hit = tri;
        nx = e1y * e2z - e1z * e2y; ny = e1z * e2x - e1x * e2z; nz = e1x * e2y - e1y * e2x;
      }
    }
    // the late solids (2026-11-25, see late()): nearer than anything found here wins
    const e = this.extra?.raycast(o, d, best);
    if (e) { e.late = true; return e; }   // (r37: the occlusion test does not keep an answer a late solid gave)
    if (hit < 0) return null;
    const normal = new THREE.Vector3(nx, ny, nz).normalize();
    if (normal.dot(d) > 0) normal.negate();   // face the ray
    return { t: best, point: o.clone().addScaledVector(d, best), normal, mesh: this.meshes[this.O[hit]] };
  }

  // (2026-11-25, Shek Tsai Leng, the author: "hit detection weird with objects"; note_by: claude) the collision built at load
  // is fixed, but some things arrive later or go: the soft props' live models replace baked block-out placeholders (drawn as
  // nothing, but still walked into), and they themselves need solid shapes. disable(test) takes triangles out for good
  // (test(xyz x 9 array view, mesh) -> bool, over the triangles of the grid cells meeting [x0, z0, x1, z1]); late(c) adds a
  // second, built collider whose triangles every query also meets (its meshes' noCollide switches them per scene state)
  disable(box, test) {
    const c = this.cell, P = this.P, t9 = new Float32Array(9);
    this.off ||= new Uint8Array(this.O.length);
    let n = 0; this.ver = (this.ver || 0) + 1;   // (r37: any edit, counted: the occlusion test's reused answers lapse)
    for (const [G, c] of this.fgrid ? [[this.grid, this.cell], [this.fgrid, this.fine]] : [[this.grid, this.cell]])   // (both grids: Quest r4)
    for (let i = Math.floor(box[0] / c); i <= Math.floor(box[2] / c); i++) for (let j = Math.floor(box[1] / c); j <= Math.floor(box[3] / c); j++) {
      for (const tri of G.get(i * 100003 + j) || []) {
        if (this.off[tri]) continue;
        for (let k = 0; k < 9; k++) t9[k] = P[tri * 9 + k];
        if (test(t9, this.meshes[this.O[tri]])) { this.off[tri] = 1; n++; }
      }
    }
    return n;
  }

  late(c) { this.extra = c; this.ver = (this.ver || 0) + 1; return this; }
}

// how many triangles of the collider cut the box [x0..x1, y0..y1, z0..z1] (up to `limit`): a separating-axis test
// (Akenine-Moller) per triangle, after a bounding-box reject. Slatted benches, legs and door edges all count.
Collider.prototype.boxCount = function (x0, y0, z0, x1, y1, z1, limit = Infinity) {
  const c = this.cell, P = this.P;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2, hz = (z1 - z0) / 2;
  this.pass++;
  const S = this.stats || (this.stats = { rays: 0, boxes: 0, cand: 0, tested: 0 }), B = this.fast !== false ? this.B : null; S.boxes++;
  let n = 0;
  for (const [G, c] of this.fgrid ? [[this.grid, this.cell], [this.fgrid, this.fine]] : [[this.grid, this.cell]])
  for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
    for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const a = G.get(i * 100003 + j);
      if (!a) continue;
      for (const tri of a) {
        if (this.stamp[tri] === this.pass) continue;
        this.stamp[tri] = this.pass;
        S.cand++;
        if (B) { const b = tri * 6; if (B[b] > x1 || B[b + 1] < x0 || B[b + 2] > y1 || B[b + 3] < y0 || B[b + 4] > z1 || B[b + 5] < z0) continue; }   // (bounds: Quest r4)
        if (this.off && this.off[tri]) continue;
        if (this.meshes[this.O[tri]].userData.noCollide) continue;
        S.tested++;
        const k = tri * 9;
        const ax = P[k] - cx, ay = P[k + 1] - cy, az = P[k + 2] - cz;
        const bx = P[k + 3] - cx, by = P[k + 4] - cy, bz = P[k + 5] - cz;
        const qx = P[k + 6] - cx, qy = P[k + 7] - cy, qz = P[k + 8] - cz;
        if (Math.min(ax, bx, qx) > hx || Math.max(ax, bx, qx) < -hx) continue;
        if (Math.min(ay, by, qy) > hy || Math.max(ay, by, qy) < -hy) continue;
        if (Math.min(az, bz, qz) > hz || Math.max(az, bz, qz) < -hz) continue;
        const e = [[bx - ax, by - ay, bz - az], [qx - bx, qy - by, qz - bz], [ax - qx, ay - qy, az - qz]];
        let sep = false;
        for (let m = 0; m < 3 && !sep; m++) {
          const [ex, ey, ez] = e[m];
          // axes: x cross e, y cross e, z cross e
          for (const [px, py, pz] of [[0, -ez, ey], [ez, 0, -ex], [-ey, ex, 0]]) {
            const pa = ax * px + ay * py + az * pz, pb = bx * px + by * py + bz * pz, pq = qx * px + qy * py + qz * pz;
            const rad = hx * Math.abs(px) + hy * Math.abs(py) + hz * Math.abs(pz);
            if (Math.min(pa, pb, pq) > rad || Math.max(pa, pb, pq) < -rad) { sep = true; break; }
          }
        }
        if (sep) continue;
        const [e0x, e0y, e0z] = e[0], [e1x, e1y, e1z] = e[1];
        const nx = e0y * e1z - e0z * e1y, ny = e0z * e1x - e0x * e1z, nz = e0x * e1y - e0y * e1x;
        if (Math.abs(nx * ax + ny * ay + nz * az) > hx * Math.abs(nx) + hy * Math.abs(ny) + hz * Math.abs(nz)) continue;
        if (++n >= limit) return n;
      }
    }
  }
  if (this.extra) n += this.extra.boxCount(x0, y0, z0, x1, y1, z1, limit - n);   // the late solids (2026-11-25)
  return n;
};

// A walker on the collider: a body of radius r, eye height eye, that steps up at most `step`.
// move(pos, prev) turns a wanted move prev -> pos into an allowed one (pos is changed in place):
//  - the floor is looked for from knee height down, so door heads and lintels are never taken for floor
//  - the body (a box from knee height to the head) must cut no triangle: benches, slats, tables and low beams block
//  - walls are found by rays at three heights, from the body's centre and both its edges (no corner clipping),
//    and slid along, not stopped at
//  - a body pressed into something may always make a move that gives it more room (it can't get stuck)
export class Walker {
  constructor(col, { r = 0.22, eye = 1.6, step = 0.3, head = 1.75 } = {}) {
    Object.assign(this, { col, r, eye, step, head });
    this.stats = { moves: 0, stuck: 0, ordinary: 0, slide: 0, openSide: 0, recovery: 0 };   // (Quest r4: what kind of moves, counted)
    this.down = new THREE.Vector3(0, -1, 0);
  }

  floorAt(x, feet, z) {   // { y, mesh } of the floor under (x, z), searched from knee height down
    const h = this.col.raycast(new THREE.Vector3(x, feet + this.step + 0.02, z), this.down, 8);
    return h ? { y: h.point.y, mesh: h.mesh } : null;
  }

  overlap(x, feet, z, limit = Infinity) {   // triangles cutting the body box, knee height to the top of the head
    const k = this.r * 0.8;
    return this.col.boxCount(x - k, feet + this.step, z - k, x + k, feet + this.head, z + k, limit);
  }

  columnClear(x, feet, z) { return this.overlap(x, feet, z, 1) === 0; }

  wallHit(from, feet, dir, dist) {   // nearest steep hit along dir: centre rays reach dist + r, edge rays dist + r/2
    let best = null;
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.r * 0.9);
    for (const h of [this.step + 0.05, 0.95, 1.55]) {
      // edge rays at hip and head height only: low furniture (bench legs) is the body column's to judge
      for (const [k, reach] of h < 0.5 ? [[0, this.r]] : [[0, this.r], [1, this.r * 0.5], [-1, this.r * 0.5]]) {
        const o = new THREE.Vector3(from.x + side.x * k, feet + h, from.z + side.z * k);
        const hit = this.col.raycast(o, dir, dist + reach);
        if (hit && Math.abs(hit.normal.y) < 0.7 && (!best || hit.t - reach < best.t - best.reach)) { best = hit; best.reach = reach; }
      }
    }
    return best;
  }

  clearance(x, feet, z) {   // the room around the body: the nearest steep hit within r, 8 directions, 3 heights
    let c = this.r;
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4));
      for (const h of [this.step + 0.05, 0.95, 1.55]) {
        const hit = this.col.raycast(new THREE.Vector3(x, feet + h, z), d, this.r);
        if (hit && Math.abs(hit.normal.y) < 0.7 && hit.t < c) c = hit.t;
      }
    }
    return c;
  }

  // can the body stand at (x, z), coming from feet height `feet`? returns the new feet height or null
  stand(x, feet, z) {
    const f = this.floorAt(x, feet, z);
    if (!f) return null;
    if (!this.columnClear(x, f.y, z)) return null;
    return f.y;
  }

  move(pos, prev) {
    const feet0 = prev.y - this.eye;
    const want = new THREE.Vector3(pos.x - prev.x, 0, pos.z - prev.z);
    const len = want.length();
    pos.copy(prev);
    if (len < 1e-6) return;
    this.stats.moves++;
    const o0 = this.overlap(prev.x, feet0, prev.z), stuck = o0 > 0;   // already cutting into something
    if (stuck) this.stats.stuck++;
    const tries = [want.clone()];
    const wall = this.wallHit(prev, feet0, want.clone().normalize(), len);
    let wn = null;
    if (wall) {   // slide along the wall: remove the part of the move going into it
      wn = new THREE.Vector3(wall.normal.x, 0, wall.normal.z).normalize();
      tries.unshift(want.clone().addScaledVector(wn, -want.dot(wn)));
    }
    tries.push(new THREE.Vector3(want.x, 0, 0), new THREE.Vector3(0, 0, want.z));
    const wdir = want.clone().divideScalar(len);
    if (stuck) {
      for (const m of tries) {   // only towards less overlap: out of it, never further in
        if (m.length() < 1e-5) continue;
        const x = prev.x + m.x, z = prev.z + m.z, f = this.floorAt(x, feet0, z);
        if (f && this.overlap(x, f.y, z) < o0) { pos.set(x, f.y + this.eye, z); return; }
      }
      // (2026-11-24) the count of cut triangles is not a depth: a body caught a few cm into a planter's corner keeps the
      // same count until it is out, so no one step lowers it. Step out to the nearest clear spot within 12 cm, in one of 8
      // directions (the one nearest the wanted direction first), across no wall
      let out = null, score = -Infinity;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4, d = new THREE.Vector3(wdir.x * Math.cos(a) - wdir.z * Math.sin(a), 0, wdir.x * Math.sin(a) + wdir.z * Math.cos(a));
        for (const k of [0.03, 0.06, 0.09, 0.12]) {
          if (this.wallHit(prev, feet0, d, k)) break;
          const x = prev.x + d.x * k, z = prev.z + d.z * k, f = this.floorAt(x, feet0, z);
          if (f && this.overlap(x, f.y, z, 1) === 0) {
            const sc = d.dot(wdir) - k * 4;
            if (sc > score) { score = sc; out = [x, f.y + this.eye, z]; }
            break;
          }
        }
      }
      if (out) pos.set(...out);
      return;
    }
    this.stats.ordinary++;
    if (this.tryStep(pos, prev, feet0, want, len, wall)) return;   // the step as wanted (its wallHit: the one asked above)
    this.stats.slide++;
    // refused (2026-11-24, Shek Tsai Leng "movement seems blocked": the walker stopped dead at every corner, pot and plank):
    // slide instead of stopping. Besides the wall-projected and axis-aligned steps, the step turned 25/50/75 deg, at full
    // length (the pace is kept); the one that gets furthest along the wanted direction is taken. Every candidate passes the
    // same wall and body tests as the wanted step, so nothing is walked through. Against a wall met nearly head-on (within
    // 10 deg) there is no turning unless the thing ends within 0.95 m to one side: a wall stops the player, as before,
    // rather than skating sideways
    // turn away from the wall only: a +turn raises the move's part along the wall's normal when `away` is > 0. Met head-on,
    // or held by the body box alone (no wall ray hit), turn only towards a side that opens: one side, so no wobbling
    const away = wn ? want.x * wn.z - want.z * wn.x : 0;
    const sides = wn && Math.abs(away) >= len * 0.17 ? [Math.sign(away)] : (this.stats.openSide++, this.openSide(prev, feet0, wdir, len));
    for (const deg of [25, 50, 75]) for (const s of sides) {
      const r = s * deg * Math.PI / 180, c = Math.cos(r), sn = Math.sin(r);
      tries.push(new THREE.Vector3(want.x * c - want.z * sn, 0, want.x * sn + want.z * c));
    }
    const test = new THREE.Vector3();
    let best = null, gain = 1e-4;
    for (const m of tries) {
      if (m === tries[wn ? 1 : 0]) continue;   // the wanted step, refused above
      const l = m.length();
      if (l < 1e-5 || m.dot(wdir) <= gain) continue;   // can't beat what's found (or goes backwards)
      if (this.tryStep(test.copy(pos), prev, feet0, m, l)) { best = test.clone(); gain = m.dot(wdir); }
    }
    if (best) { pos.copy(best); return; }
    // nothing passed: if the body is pressed into something (a narrow gap, a corner), take any move that keeps at least
    // as much room and crosses no wall at hip height
    const c0 = this.clearance(prev.x, feet0, prev.z);
    this.stats.recovery++;
    if (c0 < this.r) {
      for (const m of tries) {
        const l = m.length();
        if (l < 1e-5) continue;
        if (this.col.raycast(new THREE.Vector3(prev.x, feet0 + 0.95, prev.z), m.clone().divideScalar(l), l + 0.02)) continue;
        const x = prev.x + m.x, z = prev.z + m.z, feet = this.stand(x, feet0, z);
        if (feet !== null && this.clearance(x, feet, z) >= c0 - 0.005) { pos.set(x, feet + this.eye, z); return; }
      }
    }
  }

  // met head-on, or blocked by the body alone (a tabletop, a low plank pile): is it a narrow thing (a box, a drum, a table)
  // the body can pass on one side? The body moved 0.25 to 0.95 m to either side (with room to get there), then a step on
  // along the wanted direction, clear by rays and by the body box: the side that opens first, as [+1] or [-1] (the turn's
  // sign in move), or [] for a wall (nothing opens within 0.95 m)
  openSide(prev, feet0, wdir, len) {
    for (const off of [0.25, 0.4, 0.55, 0.75, 0.95]) {
      for (const s of [1, -1]) {
        const lat = new THREE.Vector3(-s * wdir.z, 0, s * wdir.x);   // wdir turned by s * 90 deg (move's convention)
        let room = true;
        for (const h of [this.step + 0.05, 0.95]) if (this.col.raycast(new THREE.Vector3(prev.x, feet0 + h, prev.z), lat, off + this.r)) room = false;
        if (!room) continue;
        const o = prev.clone().addScaledVector(lat, off), q = o.clone().addScaledVector(wdir, len + 0.1);
        let open = true;
        for (const h of [this.step + 0.05, 0.95, 1.55]) {
          const hit = this.col.raycast(new THREE.Vector3(o.x, feet0 + h, o.z), wdir, len + this.r + 0.1);
          if (hit && Math.abs(hit.normal.y) < 0.7) { open = false; break; }
        }
        if (open && this.stand(o.x, feet0, o.z) !== null && this.stand(q.x, feet0, q.z) !== null) return [s];
      }
    }
    return [];
  }

  // the step m (length l) from prev: no wall crossed, a floor within a step, the body clear; pos is set (and pushed off
  // walls) when it passes
  tryStep(pos, prev, feet0, m, l, wallPre) {
    // (Quest r4) wallPre: the same wallHit already asked by move() for this very step (undefined: ask it here)
    if (wallPre !== undefined ? wallPre : this.wallHit(prev, feet0, m.clone().divideScalar(l), l)) return false;
    const x = prev.x + m.x, z = prev.z + m.z, feet = this.stand(x, feet0, z);
    if (feet === null) return false;
    pos.set(x, feet + this.eye, z);
    this.pushOut(pos);
    return true;
  }

  pushOut(pos) {   // keep the body a radius off walls (8 rays at hip height)
    const feet = pos.y - this.eye;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const hit = this.col.raycast(new THREE.Vector3(pos.x, feet + 0.95, pos.z), d, this.r);
      if (hit && Math.abs(hit.normal.y) < 0.7) {
        const a = this.r - hit.t, back = d.clone().negate();
        if (this.col.raycast(new THREE.Vector3(pos.x, feet + 0.95, pos.z), back, a + 0.03)) continue;   // never pushed through
        const nx = pos.x + back.x * a, nz = pos.z + back.z * a;
        if (this.stand(nx, feet, nz) !== null) { pos.x = nx; pos.z = nz; }
      }
    }
  }
}
