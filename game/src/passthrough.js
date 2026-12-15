// pass_through rules (scene file pass_through:, read by game/test/test_scene.js; used by Collider.passThrough): where a
// baked mesh group's triangles are drawn but not walked into. Each rule names its meshes (mesh: a regex on the mesh's or
// its parent's name) and one place:
//   plan: [a0, a1, b0, b1]   a box in the HIA plan frame (the welfare centre; 2026-11-16): a triangle meeting it is passed
//   en: [E0, N0, E1, N1]     a box in EPSG:2326 (2026-11-24): a triangle meeting it is passed
//   en_poly: [[E, N], ...]   a polygon in EPSG:2326 (2026-11-24): a triangle whose centre is inside it is passed
//   y: [y0, y1]              (with any of the above) heights in mPD the triangle must meet
//   keep_posts: m            (2026-11-24) ... except posts: triangles thinner than m in plan and at least 1 m tall stay solid
//   small: { h, w[, thin] }  (2026-11-24) only the small things of the meshes, each no taller than h and no wider than w (m)
//                            (and with thin: no thicker than thin in its smallest dimension, a cloth or a line):
//                            a thing is its triangles joined by shared corners, then by touching boxes (a bucket and its
//                            handle, a stack of pots), so a heap stays one big thing. Limited to en / en_poly when given
// (Shek Tsai Leng, 2026-11-24: "movement seems blocked": the lane's pots and buckets, the laundry, the canopy's tarp)
import * as THREE from 'three';

const E0 = 828000, N0 = 841430;   // the shared origin (CLAUDE.md section 5): x = E - E0, z = N0 - N

function inPoly(poly, x, z) {   // poly in three's (x, z)
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) c = !c;
  }
  return c;
}

// the things (boxes [x0, y0, z0, x1, y1, z1]) of the meshes under roots that `test` accepts and `where` keeps
function things(roots, test, where) {
  const tris = [], v = new THREE.Vector3();
  for (const root of roots) root?.traverse((o) => {
    if (!o.isMesh || !test(o)) return;
    o.updateWorldMatrix(true, false);
    const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const t = [];
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld); t.push(v.x, v.y, v.z); }
      if (where(t)) tris.push(t);
    }
  });
  const par = tris.map((_, i) => i);
  const find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const corner = new Map();
  tris.forEach((t, i) => {
    for (let k = 0; k < 9; k += 3) {
      const key = `${Math.round(t[k] * 1000)},${Math.round(t[k + 1] * 1000)},${Math.round(t[k + 2] * 1000)}`, j = corner.get(key);
      if (j === undefined) corner.set(key, i); else join(i, j);
    }
  });
  const boxes = () => {
    const g = new Map();
    tris.forEach((t, i) => {
      const r = find(i);
      let b = g.get(r);
      if (!b) g.set(r, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
      for (let k = 0; k < 9; k += 3) for (let a = 0; a < 3; a++) { b[a] = Math.min(b[a], t[k + a]); b[a + 3] = Math.max(b[a + 3], t[k + a]); }
    });
    return [...g.entries()];
  };
  for (let pass = 0; pass < 4; pass++) {   // touching boxes join (2 cm), until nothing more joins
    const g = boxes(), e = 0.02;
    let joined = 0;
    for (let a = 0; a < g.length; a++) for (let c = a + 1; c < g.length; c++) {
      const A = g[a][1], B = g[c][1];
      if (A[0] - e < B[3] && B[0] - e < A[3] && A[1] - e < B[4] && B[1] - e < A[4] && A[2] - e < B[5] && B[2] - e < A[5]
        && find(g[a][0]) !== find(g[c][0])) { join(g[a][0], g[c][0]); joined++; }
    }
    if (!joined) break;
  }
  return boxes().map(([, b]) => b);
}

// rules for Collider.passThrough: [{ test(mesh), overlaps(xyz x 3) }]. frame: the HIA plan frame for plan: boxes;
// roots: the scene roots (for small:)
export function passRules(list, { frame, roots = [] } = {}) {
  const PF = frame || [236.17, 1081.19, 0.996657, 0.081702];
  const stats = [];
  const rules = (list || []).map((r) => {
    const re = new RegExp(r.mesh);
    const test = (m) => re.test(m.name) || re.test(m.parent?.name || '');
    const poly = r.en_poly?.map(([E, N]) => [E - E0, N0 - N]);
    const box = r.en && [r.en[0] - E0, N0 - r.en[3], r.en[2] - E0, N0 - r.en[1]];   // x0, z0, x1, z1
    const ext = (t) => {
      const e = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
      for (let k = 0; k < 9; k += 3) for (let a = 0; a < 3; a++) { e[a] = Math.min(e[a], t[k + a]); e[a + 3] = Math.max(e[a + 3], t[k + a]); }
      return e;
    };
    const place = (t) => {   // the rule's place (box, polygon, plan box) and heights
      const e = ext(t);
      if (r.y && (e[4] <= r.y[0] || e[1] >= r.y[1])) return false;
      if (box && !(e[3] > box[0] && e[0] < box[2] && e[5] > box[1] && e[2] < box[3])) return false;
      if (poly && !inPoly(poly, (t[0] + t[3] + t[6]) / 3, (t[2] + t[5] + t[8]) / 3)) return false;
      if (r.plan) {
        let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
        for (let k = 0; k < 9; k += 3) {
          const dx = t[k] - PF[0], dz = t[k + 2] - PF[1], a = dx * PF[2] + dz * PF[3], b = dx * PF[3] - dz * PF[2];
          a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b);
        }
        if (!(a1 > r.plan[0] && a0 < r.plan[1] && b1 > r.plan[2] && b0 < r.plan[3])) return false;
      }
      if (r.keep_posts && Math.max(e[3] - e[0], e[5] - e[2]) < r.keep_posts && e[4] - e[1] >= 1) return false;
      return true;
    };
    let small = null;
    if (r.small) {   // the small things' boxes, binned on a 1 m grid by their corners
      const all = things(roots, test, place);
      const keep = all.filter((b) => b[4] - b[1] <= r.small.h && Math.max(b[3] - b[0], b[5] - b[2]) <= r.small.w
        && (!r.small.thin || Math.min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) <= r.small.thin));   // thin: a cloth, a line, a sheet
      small = new Map();
      for (const b of keep) for (let i = Math.floor(b[0]); i <= Math.floor(b[3]); i++) for (let j = Math.floor(b[2]); j <= Math.floor(b[5]); j++) {
        const k = i * 100003 + j;
        (small.get(k) || small.set(k, []).get(k)).push(b);
      }
      stats.push({ mesh: r.mesh, things: all.length, small: keep.length });
    }
    const inSmall = (t) => {   // the whole triangle inside one small thing's box (1 mm): then it is part of it
      const e = ext(t), d = 0.001;
      for (const b of small.get(Math.floor(e[0]) * 100003 + Math.floor(e[2])) || []) {
        if (e[0] >= b[0] - d && e[3] <= b[3] + d && e[1] >= b[1] - d && e[4] <= b[4] + d && e[2] >= b[2] - d && e[5] <= b[5] + d) return true;
      }
      return false;
    };
    return { test, overlaps: (t) => place(t) && (!small || inSmall(t)) };
  });
  rules.stats = stats;
  return rules;
}
