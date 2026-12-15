// Clear spots: things of the bake taken out at runtime, spot by spot (note_by: claude, 2026-11-25, the play agent).
// First use, Shek Tsai Leng's Y1 yard (the author, 2026-11-25: "maybe clear some rows so it looks like we could walk in"):
// an aisle from the yard's opening into the yard, two rows of vats on the line of sight from the gate taken out, so the
// way in reads as walkable (the worker in the opening still stops the player; the walk area still ends at E 828667.5).
//
// How: every PIECE (a vat, a lid, a ring: connected triangles) of a mesh whose name (or its parent's) matches cfg.mesh,
// whose centre is within r_m of a spot in plan, is collapsed in the drawn geometry (its index points at one vertex; a non-indexed mesh gets the three
// corners moved onto one) and switched off in the walk's collision (Collider.disable). The sidecar's pale rings
// (stl_b_y1_rings, shown when the yard empties) are matched too, so the aisle stays bare ground in every state.
// The ground under these vats needs no repaint: they are the bake's bk_stl_vats_y1_gone_b, baked with pf_no_cast (no
// shadow, no contact in the bake's ground), checked by eye in work/checks/2026-11-25/play_r3/.
// The .blend should drop the same vats for the next bake (hand-off to scene, work/coord_2026-11-25.md).
// Scene file: clear_spots: { <name>: { mesh: regex, r_m, spots: [[E, N]...] | grid: { E: [first, step, n], N: [n0, n1...] },
//   band: [E0, N0, E1, N1] (also every piece whose centre lies in this box) } }
import * as THREE from 'three';

const E0 = 828000, N0 = 841430;

export function spotsOf(c) {
  const out = [...(c.spots || [])];
  if (c.grid) {
    const [e0, step, n] = c.grid.E;
    for (const N of c.grid.N) for (let k = 0; k < n; k++) out.push([+(e0 + step * k).toFixed(2), N]);
  }
  return out;
}

// root: the scene (the bake's model and the sidecar's); col: the walk's Collider (or null)
export function clearSpots(root, col, cfg = {}) {
  const t0 = performance.now(), log = {};
  for (const [name, c] of Object.entries(cfg)) {
    const re = new RegExp(c.mesh), r = c.r_m ?? 0.5, r2 = r * r;
    const pts = spotsOf(c).map(([E, N]) => [E - E0, N0 - N]);
    const band = c.band ? [c.band[0] - E0, N0 - c.band[3], c.band[2] - E0, N0 - c.band[1]] : null;   // [E0, N0, E1, N1] -> x/z
    const near = (x, z) => pts.some(([px, pz]) => (x - px) ** 2 + (z - pz) ** 2 <= r2)
      || (band && x >= band[0] && x <= band[2] && z >= band[1] && z <= band[3]);   // (a lid set down off its vat, in the aisle)
    const v = new THREE.Vector3();
    let tris = 0; const meshes = new Set(), gone = new Set();
    const key = (x, y, z) => `${Math.round(x * 50)},${Math.round(y * 50)},${Math.round(z * 50)}`;
    root.traverse((o) => {
      if (!o.isMesh || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
      o.updateWorldMatrix(true, false);
      const g = o.geometry, pos = g.attributes.position, idx = g.index;
      const n = pos.count, W = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }
      // the pieces: vertices joined by triangles, and welded where they share a place (a lathe's seam); one vat or one
      // lid each. A piece goes whole when its centre is within r_m of a spot (2026-11-25: corner-by-corner left the lids'
      // brims floating)
      const par = new Int32Array(n).map((_, i) => i);
      const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
      const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
      const T = idx ? idx.array : null, nT = idx ? idx.count : n;
      for (let t = 0; t + 2 < nT; t += 3) { const a = T ? T[t] : t, b = T ? T[t + 1] : t + 1, c = T ? T[t + 2] : t + 2; join(a, b); join(b, c); }
      const at = new Map();
      for (let i = 0; i < n; i++) { const k = key(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]); const j = at.get(k); if (j === undefined) at.set(k, i); else join(i, j); }
      const sum = new Map();
      for (let i = 0; i < n; i++) { const r0 = find(i); let s0 = sum.get(r0); if (!s0) sum.set(r0, s0 = [0, 0, 0]); s0[0] += W[i * 3]; s0[1] += W[i * 3 + 2]; s0[2]++; }
      const out = new Set();
      for (const [r0, [sx, sz, c]] of sum) if (near(sx / c, sz / c)) out.add(r0);
      if (!out.size) return;
      let k = 0;
      for (let t = 0; t + 2 < nT; t += 3) {
        const a = T ? T[t] : t, b = T ? T[t + 1] : t + 1, c = T ? T[t + 2] : t + 2;
        if (!out.has(find(a))) continue;
        gone.add(key((W[a * 3] + W[b * 3] + W[c * 3]) / 3, (W[a * 3 + 1] + W[b * 3 + 1] + W[c * 3 + 1]) / 3, (W[a * 3 + 2] + W[b * 3 + 2] + W[c * 3 + 2]) / 3));
        if (T) { T[t + 1] = T[t + 2] = T[t]; } else { for (const q of [b, c]) pos.setXYZ(q, pos.getX(a), pos.getY(a), pos.getZ(a)); }
        k++;
      }
      if (T) idx.needsUpdate = true; else pos.needsUpdate = true;
      tris += k; meshes.add(o.name); g.computeBoundingSphere();
    });
    // the collision: the same triangles off (matched by their centre, on a matching mesh)
    let off = 0;
    if (col?.disable && gone.size) {
      const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]), R = r + 2;
      const box = [Math.min(...xs) - R, Math.min(...zs) - R, Math.max(...xs) + R, Math.max(...zs) + R];
      off = col.disable(box, (t, m) => (re.test(m.name) || re.test(m.parent?.name || '')) && gone.has(key((t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3)));
    }
    log[name] = { spots: pts.length, triangles: tris, meshes: [...meshes], collider_off: off };
  }
  log.ms = Math.round(performance.now() - t0);
  return log;
}
