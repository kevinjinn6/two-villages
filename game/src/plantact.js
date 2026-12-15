// The planting, done by hand, 2026-11-24 (the author: "build the planting interaction and the bench as a draft";
// then "make the string easier to see. the hole doesn't look realistic. the tree base with ground also doesn't look
// photorealistic"; approved the same day: "yes, switch it on for everyone"). note_by: claude. On wherever the scene
// file has a plant.act block (draft: true there would need ?draft=1); ?plantact=0 gives back the three read lines it
// replaces (dlg-lhtwc-1982-224..226).
//
// What it is: once the player has the young tree and the bamboo, "Plant" at the end of the walkway crouches the camera
// to the bare earth (the scene does that) and the planting becomes five things the player does, one prompt each:
//   dig (hold)  ->  set the tree in (press)  ->  press the earth down (hold)  ->  push in the bamboo (hold)  ->  tie it (press)
// The tree stands a little crooked until it is tied to the bamboo (the old woman: "on its own the wind will knock it
// over"). A hold also fills by tapping (phones). Esc: before the tree is in, it calls the planting off; after, it finishes it.
//
// How it is drawn (second pass, 2026-11-24):
//  - PlantGround works the scene's own patch of turned earth (the baked mesh with the soil image and its lightmap): the
//    hole is that mesh pushed down, the dug earth that mesh heaped up, the firmed bed round the planted tree that mesh
//    again, all shaded darker where earth is freshly turned, deep, or against the trunk. So the hole has the ground's
//    own texture and baked light, and real depth. The paving and the terrain lie a few centimetres under the patch and
//    would hide a hole: the soil's shader is given one rule (PIT_GLSL), that what is seen down through the hole's mouth
//    takes the mouth's own depth. Loose clods and the tree's root ball are small meshes in the same material.
//  - the string is twine wound three times in a figure of eight round the cane and the trunk, knotted, where the two
//    stand closest (trunkOf); the scene brings the camera close for it.
//
// Tier: dramatised, as the sapling and the whole quest are (story/scenes/sc-lhtwc-1982.yaml plant:). The prompt says so
// with the evidence lens on. Everything here is a drawing of an invented act; nothing is evidence.
//
// This module moves only the planting's own objects, the earth patch and its prompt. The camera, the flags and the
// closing line are the scene's (game/test/test_scene.js plantAct).

const STYLE = `
.act { position: absolute; left: 50%; top: 76%; z-index: 16; transform: translate(-50%, 0); pointer-events: none;
  display: flex; flex-direction: column; align-items: center; gap: 6px; animation: act-in 0.25s ease-out; }
.act[hidden] { display: none; }
.act-row { display: flex; align-items: center; gap: 8px; padding: 5px 14px 5px 6px; border-radius: 999px;
  font-family: var(--tb-font-name); font-size: 15px; color: var(--tb-prompt-text); background: var(--tb-prompt-bg);
  border: var(--tb-name-border); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }
.act-row kbd { font: 600 12px/1 var(--tb-font-name); min-width: 22px; height: 22px; display: inline-grid; place-items: center;
  border-radius: 50%; background: var(--tb-accent); color: #1b1712; }
.act-how { opacity: 0.7; font-size: 12px; }
.act-bar { width: 132px; height: 4px; border-radius: 2px; background: rgba(0, 0, 0, 0.45); overflow: hidden; visibility: hidden; }
.act.hold .act-bar { visibility: visible; }
.act-bar i { display: block; height: 100%; width: 0; background: var(--tb-accent); }
.act-dots { display: flex; gap: 5px; }
.act-dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(255, 255, 255, 0.3); }
.act-dots i.done { background: var(--tb-accent); }
.act-tier { display: none; font: 12px/1.4 ui-monospace, Menlo, monospace; color: #e9e9e9; background: rgba(0, 0, 0, 0.55);
  border-radius: 4px; padding: 2px 8px; }
.act.lens .act-tier:not(:empty) { display: block; }
@keyframes act-in { from { opacity: 0; transform: translate(-50%, 6px); } }
`;

/** The prompt for something done in steps: a label, how (press / hold), a bar that fills while held, a dot per step. */
export class ActPrompt {
  constructor(stage, { lens = () => false, touch = false } = {}) {
    if (!document.getElementById('act-style')) {
      const st = document.createElement('style'); st.id = 'act-style'; st.textContent = STYLE; document.head.appendChild(st);
    }
    const el = document.createElement('div');
    el.className = 'act'; el.hidden = true;
    el.innerHTML = '<div class="act-row"><kbd>E</kbd><span class="act-label"></span><span class="act-how"></span></div>'
      + '<div class="act-bar"><i></i></div><div class="act-dots"></div><div class="act-tier"></div>';
    stage.appendChild(el);
    Object.assign(this, { el, lens, touch });
  }

  show({ label, hold, step, of, tier }) {
    const { el } = this;
    el.querySelector('.act-label').textContent = label;
    el.querySelector('.act-how').textContent = hold ? (this.touch ? '· hold' : '· hold E') : '';
    el.classList.toggle('hold', !!hold);
    el.querySelector('.act-bar i').style.width = '0';
    el.querySelector('.act-dots').innerHTML = Array.from({ length: of }, (_, i) => `<i class="${i < step ? 'done' : ''}"></i>`).join('');
    el.querySelector('.act-tier').textContent = tier || '';
    el.classList.toggle('lens', !!this.lens());
    // (the entry animation plays again for each step)
    el.hidden = true; void el.offsetWidth; el.hidden = false;
  }

  progress(k) { this.el.querySelector('.act-bar i').style.width = `${Math.round(100 * Math.max(0, Math.min(1, k)))}%`; }

  tick() { if (!this.el.hidden) this.el.classList.toggle('lens', !!this.lens()); }

  hide() { this.el.hidden = true; }
}

// ---------- small numbers ----------
const ease = (k) => k * k * (3 - 2 * k);
const mix = (a, b, t) => a + (b - a) * t;
const sstep = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const hash = (x, z) => { const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return h - Math.floor(h); };
const vnoise = (x, z) => {   // smooth value noise, 0..1
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
};
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// the hole's mouth: not a circle (the same two waves in the vertex work below and in PIT_GLSL)
const rimK = (th) => 1 + 0.10 * Math.sin(3 * th + 1.3) + 0.06 * Math.sin(7 * th + 0.4);

/**
 * The young tree's main stem, found by cutting its bark with level planes: each cut gives one closed outline per stem
 * or branch at that height; the stem's is the round one (a slanting branch cuts as an oval) that carries on from the
 * cut below. So the hole is dug under the trunk's foot and the string tied round the real stem, where it stands
 * closest to the cane with no branch in between.
 * tree: the tree's node (upright, as loaded); foot: the cane's foot (world). Returns { base: { x, z } (world),
 * tie: { h, x, z, r, d } } (h over the ground; x, z from the cane's axis; r the stem's radius; d its distance), or null.
 */
export function trunkOf(THREE, tree, foot, { tie_h_m = [0.55, 1.0] } = {}) {
  const tris = [], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  tree?.updateMatrixWorld(true);
  tree?.traverse((o) => {
    if (!o.isMesh || !/bark/i.test(o.material?.name || '')) return;
    const pa = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : pa.count;
    for (let t = 0; t < n; t += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pa, ix ? ix.getX(t + k) : t + k).applyMatrix4(o.matrixWorld);
      tris.push([v[0].x - foot.x, v[0].y - foot.y, v[0].z - foot.z, v[1].x - foot.x, v[1].y - foot.y, v[1].z - foot.z, v[2].x - foot.x, v[2].y - foot.y, v[2].z - foot.z]);
    }
  });
  if (tris.length < 20) return null;
  const cut = (h) => {   // the outlines at height h: [{ x, z, r, el (1 = round), n }]
    const segs = [];
    for (const t of tris) {
      const pts = [];
      for (let k = 0; k < 3; k++) {
        const a = k * 3, b = ((k + 1) % 3) * 3, ya = t[a + 1] - h, yb = t[b + 1] - h;
        if ((ya < 0) === (yb < 0)) continue;
        const f = ya / (ya - yb); pts.push([t[a] + (t[b] - t[a]) * f, t[a + 2] + (t[b + 2] - t[a + 2]) * f]);
      }
      if (pts.length === 2) segs.push(pts);
    }
    const id = new Map(), par = [], find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const node = (p) => { const k = `${Math.round(p[0] * 5000)},${Math.round(p[1] * 5000)}`; let i = id.get(k); if (i === undefined) { i = par.length; par.push(i); id.set(k, i); } return i; };
    const ends = segs.map(([p, q]) => { const a = node(p), b = node(q); par[find(a)] = find(b); return [a, p, q]; });
    const groups = new Map();
    for (const [a, p, q] of ends) { const g = find(a); (groups.get(g) || groups.set(g, []).get(g)).push(p, q); }
    return [...groups.values()].filter(g => g.length >= 6).map((g) => {
      const n = g.length, x = g.reduce((s, p) => s + p[0], 0) / n, z = g.reduce((s, p) => s + p[1], 0) / n;
      let xx = 0, zz = 0, xz = 0, r = 0;
      for (const p of g) { const dx = p[0] - x, dz = p[1] - z; xx += dx * dx; zz += dz * dz; xz += dx * dz; r += Math.hypot(dx, dz) / n; }
      const m = (xx + zz) / 2, d = Math.sqrt(((xx - zz) / 2) ** 2 + xz * xz);
      return { x, z, r, el: Math.sqrt((m + d) / Math.max(1e-12, m - d)), n };
    });
  };
  const y0 = Math.min(...tris.map(t => Math.min(t[1], t[4], t[7])));
  const first = cut(y0 + 0.04).sort((a, b) => b.r - a.r)[0];
  if (!first) return null;
  let cur = first, best = null;
  for (let h = 0.1; h <= tie_h_m[1] + 1e-6; h += 0.05) {
    const all = cut(h), stem = all.filter(c => c.el < 1.5 && c.r > 0.005 && c.r < 0.045 && Math.hypot(c.x - cur.x, c.z - cur.z) < 0.05)
      .sort((a, b) => Math.hypot(a.x - cur.x, a.z - cur.z) - Math.hypot(b.x - cur.x, b.z - cur.z))[0];
    if (!stem) continue;
    cur = stem;
    if (h < tie_h_m[0] - 1e-6) continue;
    const d = Math.hypot(stem.x, stem.z);
    // nothing else in the gap between cane and stem (a branch there would hide the string's crossing)
    const blocked = all.some((c) => { if (c === stem) return false; const t = Math.max(0, Math.min(1, (c.x * stem.x + c.z * stem.z) / (d * d))); return Math.hypot(c.x - stem.x * t, c.z - stem.z * t) < c.r + 0.012; });
    const score = d + (blocked ? 0.05 : 0);
    if (!best || score < best.score) best = { h, x: stem.x, z: stem.z, r: Math.min(0.03, stem.r), d, score, blocked };
  }
  return { base: { x: foot.x + first.x, z: foot.z + first.z, r: first.r }, tie: best };
}

/**
 * The string: twine wound in a figure of eight round the cane (at the origin) and the trunk (d along +x), three turns
 * climbing a little, knotted on the cane, two ends hanging. Unlit, in the colour handed over (the cane's own light),
 * lighter on top and darker beneath so the strands read as round. Returns a Group; its x scale stretches the loop.
 */
function buildTie(THREE, { d, rc, rt, tw = 0.0026, rgb = [0.7, 0.62, 0.42] }) {
  const V = THREE.Vector3, g = new THREE.Group(); g.name = 'plant_tie';
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setRGB(...rgb) });
  const shade = (geo, twist) => {   // top light, underside dark; a faint spiral along a strand (twisted fibre)
    const n = geo.attributes.normal, uv = geo.attributes.uv, col = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) {
      let k = 0.72 + 0.32 * n.getY(i);
      if (twist && uv) k *= 0.9 + 0.12 * Math.sin(6.2832 * (uv.getX(i) * twist + uv.getY(i)));
      col.set([k, k, k * 0.97], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  };
  const add = (geo, twist) => { const m = new THREE.Mesh(shade(geo, twist), mat); m.userData.noCollide = true; m.raycast = () => {}; g.add(m); return m; };
  const pc = rc + tw * 0.9, pt = rt + tw * 0.9, wraps = 3, pts = [];
  const arc = (cx, r, a0, a1, n) => { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push(new V(cx + r * Math.cos(a), 0, r * Math.sin(a))); } };
  const KNOT = Math.PI * 5 / 6;   // on the cane, away from the trunk
  for (let w = 0; w < wraps; w++) {
    arc(0, pc, w === 0 ? KNOT : Math.PI / 3, Math.PI * 5 / 3, 10);          // round the back of the cane
    arc(d, pt, Math.PI * 2 / 3, -Math.PI * 2 / 3, 10);                      // across, and round the back of the trunk
  }
  arc(0, pc, Math.PI / 3, KNOT, 4);                                          // back to the knot
  pts.forEach((p, i) => { p.y = (i / (pts.length - 1) - 0.5) * wraps * tw * 2.3; });
  const knotAt = pts[pts.length - 1].clone();
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), pts.length * 4, tw, 6, false), pts.length * 1.5);
  const knot = add(new THREE.IcosahedronGeometry(tw * 2.3, 1));
  knot.position.copy(knotAt); knot.scale.set(1, 0.8, 1.15);
  const out = new V(Math.cos(KNOT), 0, Math.sin(KNOT));
  for (const [len, side] of [[0.05, 1], [0.034, -1]]) {   // the two ends, hanging
    const s = new V(-out.z, 0, out.x).multiplyScalar(side * 0.004);
    const c = new THREE.CatmullRomCurve3([knotAt.clone(), knotAt.clone().addScaledVector(out, 0.011).add(s).add(new V(0, -0.006, 0)),
      knotAt.clone().addScaledVector(out, 0.014).addScaledVector(s, 2).add(new V(0, -len * 0.55, 0)), knotAt.clone().addScaledVector(out, 0.011).addScaledVector(s, 3.2).add(new V(0, -len, 0))]);
    add(new THREE.TubeGeometry(c, 12, tw * 0.85, 5, false), 6);
  }
  return g;
}

// What is seen down through the hole's mouth takes the mouth's own depth, so the paving and the terrain under the
// patch (3-8 cm down) do not cover the hole. uPit: the mouth's centre x, z and its radius (0: shut); uPitPlane: the
// ground's plane there (y at the centre, slope in x, slope in z); uPitNF: the camera's near and far. Among themselves
// the things in the hole keep their order (the small term on the distance beyond the mouth).
const PIT_GLSL = `
uniform vec4 uPit; uniform vec4 uPitPlane; uniform vec2 uPitNF;
float pitDepth(vec3 w) {
  float z = gl_FragCoord.z;
  if (uPit.z <= 0.0) return z;
  float py = uPitPlane.x + uPitPlane.y * (w.x - uPit.x) + uPitPlane.z * (w.z - uPit.y);
  if (w.y > py - 0.004) return z;
  vec3 rd = w - cameraPosition, n = vec3(-uPitPlane.y, 1.0, -uPitPlane.z);
  float den = dot(rd, n);
  if (den > -1e-5) return z;
  float s = dot(vec3(uPit.x, uPitPlane.x, uPit.y) - cameraPosition, n) / den;
  if (s <= 0.0 || s >= 1.0) return z;
  vec3 P = cameraPosition + rd * s;
  vec2 d = P.xz - uPit.xy;
  float th = atan(d.y, d.x);
  if (length(d) > uPit.z * (1.0 + 0.10 * sin(3.0 * th + 1.3) + 0.06 * sin(7.0 * th + 0.4))) return z;
  float zv = -(viewMatrix * vec4(P, 1.0)).z;
  float dP = uPitNF.y * (zv - uPitNF.x) / (zv * (uPitNF.y - uPitNF.x));
  return min(z, dP - 1e-6 - 2e-5 * (1.0 - clamp(length(w - P) / 0.6, 0.0, 1.0)));
}
`;

/**
 * The patch of turned earth, worked: a hole dug in it, the dug earth heaped beside the hole, the bed firmed round the
 * planted tree. The patch's own mesh is refined (each triangle into 16) and moved; its colours say where the earth is
 * freshly turned (darker, mottled), deep in the hole, or against the trunk and the cane.
 *   patch: the baked earth mesh; trunk: { x, z } the tree's foot (world); stake: { x, z } the cane's foot;
 *   capY: nothing is raised above this height (the scene's light pool lies just over it: what rose through it would
 *   lose its light); cfg: plant.act (hole_r_m, hole_depth_m, heap_h_m, clods); camera: for near / far.
 */
export class PlantGround {
  constructor({ THREE, patch, trunk, stake, capY, cfg = {}, camera }) {
    Object.assign(this, { THREE, patch, capY, cfg });
    this.T = { x: trunk.x, z: trunk.z }; this.S = { x: stake.x, z: stake.z };
    this.R = cfg.hole_r_m ?? 0.16; this.D = cfg.hole_depth_m ?? 0.17;
    patch.updateMatrixWorld(true);
    this.M = patch.matrixWorld.clone(); this.Mi = this.M.clone().invert();
    this.flat = this.M.equals(new THREE.Matrix4());   // the usual case: the patch's vertices are already in world space

    // ---- refine: every triangle into 16 (two rounds), every attribute carried across
    const g0 = patch.geometry, names = Object.keys(g0.attributes).filter(n => n !== 'color');
    const A = names.map((n) => { const a = g0.attributes[n], out = []; for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) out.push(a.getComponent(i, c)); return { n, s: a.itemSize, a: out }; });
    let idx = g0.index ? Array.from(g0.index.array) : Array.from({ length: g0.attributes.position.count }, (_, i) => i);
    for (let L = 0; L < (cfg.refine ?? 2); L++) {
      const mid = new Map(), out = [];
      const midpoint = (i, j) => {
        const key = i < j ? i * 4194304 + j : j * 4194304 + i; let m = mid.get(key);
        if (m === undefined) { m = A[0].a.length / A[0].s; for (const t of A) for (let c = 0; c < t.s; c++) t.a.push((t.a[i * t.s + c] + t.a[j * t.s + c]) / 2); mid.set(key, m); }
        return m;
      };
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t], b = idx[t + 1], c = idx[t + 2];
        if (a === b || b === c || a === c) continue;
        const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
        out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      }
      idx = out;
    }
    const geo = new THREE.BufferGeometry();
    for (const t of A) geo.setAttribute(t.n, new THREE.BufferAttribute(new Float32Array(t.a), t.s));
    geo.setIndex(idx);
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
    this.geo = geo; this.n = n; this.geo0 = g0;
    patch.geometry = geo;

    // ---- what each vertex needs to know, once
    const pa = geo.attributes.position, v = new THREE.Vector3(), { T, S } = this;
    const bx = this.bx = new Float32Array(n), by = this.by = new Float32Array(n), bz = this.bz = new Float32Array(n);
    let cx = 0, cz = 0;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(this.M); bx[i] = v.x; by[i] = v.y; bz[i] = v.z; cx += v.x / n; cz += v.z / n; }
    // the patch's edge, by direction from its middle; nothing is moved or shaded within a few centimetres of it
    const BINS = 48, edge = new Float32Array(BINS), bin = (x, z) => Math.floor(((Math.atan2(z - cz, x - cx) + Math.PI) / (2 * Math.PI)) * BINS) % BINS;
    for (let i = 0; i < n; i++) { const b = bin(bx[i], bz[i]); edge[b] = Math.max(edge[b], Math.hypot(bx[i] - cx, bz[i] - cz)); }
    this.inside = (x, z) => sstep(0, 0.07, edge[bin(x, z)] - Math.hypot(x - cx, z - cz));
    const rr = this.rr = new Float32Array(n), Rn = this.Rn = new Float32Array(n), m1 = this.m1 = new Float32Array(n), m2 = this.m2 = new Float32Array(n),
      dS = this.dS = new Float32Array(n), ef = this.ef = new Float32Array(n);
    this.hw = new Float32Array(n); this.hs = new Float32Array(n);
    const cells = this.cells = new Map(), CELL = 0.02;
    let s1 = 0, sx = 0, sz = 0, sxx = 0, szz = 0, sxz = 0, sy = 0, sxy = 0, szy = 0;
    const u = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];   // the image's u and v as a plane over x, z (least squares)
    const uvA = geo.attributes.uv;
    for (let i = 0; i < n; i++) {
      const dx = bx[i] - T.x, dz = bz[i] - T.z;
      rr[i] = Math.hypot(dx, dz); Rn[i] = this.R * rimK(Math.atan2(dz, dx));
      m1[i] = 0.6 * vnoise(bx[i] * 70, bz[i] * 70) + 0.4 * vnoise(bx[i] * 19 + 5, bz[i] * 19 + 9);
      m2[i] = vnoise(bx[i] * 45 + 7, bz[i] * 45 + 3);
      dS[i] = Math.hypot(bx[i] - S.x, bz[i] - S.z);
      ef[i] = this.inside(bx[i], bz[i]);
      const key = `${Math.floor(bx[i] / CELL)},${Math.floor(bz[i] / CELL)}`;
      (cells.get(key) || cells.set(key, []).get(key)).push(i);
      if (rr[i] < 0.3) { s1++; sx += dx; sz += dz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; sy += by[i]; sxy += dx * by[i]; szy += dz * by[i]; }
      if (uvA) { const U = uvA.getX(i), W = uvA.getY(i); u[0] += dx * dx; u[1] += dx * dz; u[2] += dx; u[3] += dz * dz; u[4] += dz; u[5] += 1; u[6] += dx * U; u[7] += dz * U; u[8] += U; u[9] += dx * W; u[10] += dz * W; u[11] += W; }
    }
    const solve3 = (a, b, c, d, e, f, r0, r1, r2) => {   // [[a b c][b d e][c e f]] x = r
      const det = a * (d * f - e * e) - b * (b * f - e * c) + c * (b * e - d * c);
      if (Math.abs(det) < 1e-12) return null;
      return [(r0 * (d * f - e * e) - b * (r1 * f - e * r2) + c * (r1 * e - d * r2)) / det,
        (a * (r1 * f - e * r2) - r0 * (b * f - e * c) + c * (b * r2 - r1 * c)) / det,
        (a * (d * r2 - r1 * e) - b * (b * r2 - r1 * c) + r0 * (b * e - d * c)) / det];
    };
    const pl = solve3(sxx, sxz, sx, szz, sz, s1, sxy, szy, sy) || [0, 0, s1 ? sy / s1 : by[0]];   // y = gx dx + gz dz + Y0
    this.plane = { gx: pl[0], gz: pl[1], y0: pl[2] };
    const fu = uvA && solve3(u[0], u[1], u[2], u[3], u[4], u[5], u[6], u[7], u[8]), fv = uvA && solve3(u[0], u[1], u[2], u[3], u[4], u[5], u[9], u[10], u[11]);
    this.uvAt = (x, z) => (fu && fv ? [fu[0] * (x - T.x) + fu[1] * (z - T.z) + fu[2], fv[0] * (x - T.x) + fv[1] * (z - T.z) + fv[2]] : [0.5, 0.5]);
    const near0 = this.nearest(T.x, T.z), lm = geo.attributes.uv1;
    this.uv1 = lm && near0 >= 0 ? [lm.getX(near0), lm.getY(near0)] : null;   // the baked light at the tree's foot, for the loose things

    // ---- the soil's material: the vertex shades, and the hole seen through the ground under it
    const m = this.mat = patch.material;
    this.uPit = { value: new THREE.Vector4(T.x, T.z, 0, 0) };
    this.uPitPlane = { value: new THREE.Vector4(this.plane.y0, this.plane.gx, this.plane.gz, 0) };
    this.uPitNF = { value: new THREE.Vector2(camera?.near ?? 0.05, camera?.far ?? 700) };
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey, self = this;
    m.onBeforeCompile = function (sh, r) {
      prev?.call(this, sh, r);
      Object.assign(sh.uniforms, { uPit: self.uPit, uPitPlane: self.uPitPlane, uPitNF: self.uPitNF });
      if (!/varying vec3 vCW/.test(sh.fragmentShader)) {   // (the atmosphere's surfaces already carry the world position)
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;')
          .replace('#include <project_vertex>', '#include <project_vertex>\n  vCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;');
      }
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${PIT_GLSL}`)
        .replace(/\}\s*$/, '  gl_FragDepth = pitDepth(vCW);\n}');
    };
    m.customProgramCacheKey = function () { return `${prevKey ? prevKey.call(this) : ''}|pit`; };
    m.vertexColors = true; m.needsUpdate = true;

    this.clods = new THREE.Group(); this.clods.name = 'plant_clods'; this.clods.visible = false;
    (patch.parent || patch).add(this.clods);
    this.ball = null; this.heap = null; this.state = [-1, -1, -1, -1];
    geo.computeBoundingSphere(); geo.boundingSphere.radius += 0.25;
    this.set(0, 0, 0, 0);
  }

  nearest(x, z) {   // the patch's vertex nearest a point (as it lay before any work), or -1
    const CELL = 0.02, ix = Math.floor(x / CELL), iz = Math.floor(z / CELL); let best = -1, bd = 1e9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of this.cells.get(`${ix + a},${iz + b}`) || []) {
      const d = (this.bx[i] - x) ** 2 + (this.bz[i] - z) ** 2; if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  heightAt(x, z) { const i = this.nearest(x, z); return i >= 0 ? this.by[i] : this.plane.y0 + this.plane.gx * (x - this.T.x) + this.plane.gz * (z - this.T.z); }

  // a small mesh of the same earth: world points and their shades in, the patch's material on it
  soil(pos, col, toLocal) {
    const { THREE } = this, n = pos.length / 3, uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), p = new Float32Array(pos.length);
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], t = this.uvAt(x, z);
      uv.set([t[0] + (y - this.plane.y0) * 0.9, t[1] + (y - this.plane.y0) * 0.6], i * 2);   // a side's height runs across the image too (no streaks)
      if (this.uv1) uv1.set(this.uv1, i * 2);
      const l = toLocal ? toLocal(x, y, z) : [x, y, z]; p.set(l, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (this.uv1) g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.mat);
    m.userData.noCollide = true; m.raycast = () => {};
    return m;
  }

  /** The tree's root ball: a lump of dark earth under the trunk's foot, the tree's own child (it comes down with it,
   *  sits in the hole, and is covered when the earth is pressed back). poolGain: the scene's light pool over the bare
   *  earth lifts only what is under it, so while the ball is still in the air its shades carry that lift (ballLift()). */
  ballFor(pivot, { poolY, poolGain = [1, 1, 1] } = {}) {
    const { THREE, T } = this, ico = new THREE.IcosahedronGeometry(1, 3), q = ico.attributes.position, n = q.count;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), rx = this.cfg.ball_r_m ?? 0.098, ry = rx * 0.84, yc = -(ry + 0.006);
    const P0 = pivot.position.clone();
    for (let i = 0; i < n; i++) {
      const x = q.getX(i), y0 = q.getY(i), y = y0 > 0.55 ? 0.55 + (y0 - 0.55) * 0.45 : y0, z = q.getZ(i);   // its top lower and rounder: where the trunk leaves it
      const j = 0.86 + 0.2 * vnoise(x * 2.6 + y0 * 1.7 + 3, z * 2.6 - y0 * 1.3 + 8) + 0.08 * vnoise(x * 9 + y0 * 5, z * 9 + y0 * 4);   // lumps, not facets
      pos.set([T.x + x * rx * j, this.plane.y0 + yc + y * ry * j, T.z + z * rx * j], i * 3);
      const k = 0.36 * (0.75 + 0.5 * vnoise(x * 11 + y0 * 7 + 1, z * 11 - y0 * 6 + 4)) * (0.8 + 0.2 * (y0 + 1) / 2);   // damp earth held by roots: darker than the ground
      col.set([k, k, k], i * 3);
    }
    const ball = this.soil(pos, col, (x, y, z) => [x - P0.x, y - P0.y, z - P0.z]);
    ball.name = 'plant_root_ball'; ball.visible = false;
    pivot.add(ball);
    this.ball = { mesh: ball, base: col.slice(), y: Array.from({ length: n }, (_, i) => pos[i * 3 + 1]), poolY, poolGain, restY: P0.y };
    return ball;
  }

  /** The ball's shades as the tree stands this high: lifted where it is above the scene's light pool. */
  ballLift(pivotY) {
    const B = this.ball; if (!B) return;
    const a = B.mesh.geometry.attributes.color, dy = pivotY - B.restY;
    for (let i = 0; i < B.y.length; i++) {
      const up = B.poolY != null && B.y[i] + dy > B.poolY;
      a.setXYZ(i, B.base[i * 3] * (up ? B.poolGain[0] : 1), B.base[i * 3 + 1] * (up ? B.poolGain[1] : 1), B.base[i * 3 + 2] * (up ? B.poolGain[2] : 1));
    }
    a.needsUpdate = true;
  }

  /** Where the dug earth goes, and the loose clods round the hole: chosen before a planting, from where the camera is
   *  (to one side of the hole as seen from there, on the lower ground: a heap may not rise above capY). */
  layHeap(viewFrom) {
    const { T, S, n, bx, bz, by } = this, cam = viewFrom ? Math.atan2(viewFrom.z - T.z, viewFrom.x - T.x) : 0;
    const RA = 0.115, RB = 0.15, want = this.cfg.heap_h_m ?? 0.085;
    let best = null;
    [75, -75, 105, -105, 135, -135, 180, 45, -45, 0].forEach((deg, order) => {
      const th = cam + deg * Math.PI / 180, dist = this.R * rimK(th) * 1.12 + RA * 0.92;
      const H = { x: T.x + Math.cos(th) * dist, z: T.z + Math.sin(th) * dist, cos: Math.cos(th), sin: Math.sin(th) };
      let top = -1e9, inside = 1;
      for (let i = 0; i < n; i++) {
        const dx = bx[i] - H.x, dz = bz[i] - H.z; if (Math.abs(dx) > RB || Math.abs(dz) > RB) continue;
        const a = dx * H.cos + dz * H.sin, b = -dx * H.sin + dz * H.cos;
        if ((a / RA) ** 2 + (b / RB) ** 2 > 1) continue;
        top = Math.max(top, by[i]); inside = Math.min(inside, this.ef[i]);
      }
      const room = this.capY - top - 0.004, clear = Math.hypot(H.x - S.x, H.z - S.z) > 0.17;
      const score = Math.min(room, want) * 10 + inside - (clear ? 0 : 1) - order * 0.03;
      if (top > -1e8 && (!best || score > best.score)) best = { ...H, room, score };
    });
    const H = this.heap = best && { ...best, h: Math.max(0.015, Math.min(want, best.room)), RA, RB };
    this.hw.fill(0); this.hs.fill(0);
    if (H) for (let i = 0; i < n; i++) {
      const dx = bx[i] - H.x, dz = bz[i] - H.z, a = dx * H.cos + dz * H.sin, b = -dx * H.sin + dz * H.cos;
      const tt = Math.hypot(a / RA, b / RB);
      if (tt < 1) this.hw[i] = (1 - tt * tt) ** 2 * (0.78 + 0.44 * vnoise(bx[i] * 33 + 2, bz[i] * 33 + 8));
      else if (tt < 1.3) this.hs[i] = 1 - sstep(1.0, 1.3, tt);
    }
    this._clods();
    this.state = [-1, -1, -1, -1];
    return H;
  }

  // loose clods and crumbs thrown round the hole (not where the heap lies, not at the cane's place): three lots, shown
  // as the digging goes on, left lying when the tree is planted
  _clods() {
    const { THREE, T, S, heap: H } = this, rnd = rng(7);
    for (const c of [...this.clods.children]) { c.geometry.dispose(); this.clods.remove(c); }
    const ico = new THREE.IcosahedronGeometry(1, 0), q = ico.attributes.position;
    const lots = [[], [], []], cols = [[], [], []];
    for (let k = 0, N = this.cfg.clods ?? 80; k < N; k++) {
      const th = rnd() * Math.PI * 2, r = this.R * rimK(th) * 1.14 + 0.012 + 0.24 * rnd() ** 2;
      const x = T.x + Math.cos(th) * r, z = T.z + Math.sin(th) * r, s = 0.004 + 0.013 * rnd() ** 3, yaw = rnd() * 6.283, kc = 0.92 * (0.8 + 0.4 * rnd()), lot = k % 3;
      if (this.inside(x, z) < 0.6 || Math.hypot(x - S.x, z - S.z) < 0.05) continue;
      if (H) { const dx = x - H.x, dz = z - H.z; if (Math.hypot((dx * H.cos + dz * H.sin) / H.RA, (-dx * H.sin + dz * H.cos) / H.RB) < 1.08) continue; }
      const y = Math.min(this.heightAt(x, z), this.capY - s) + s * 0.4, cy = Math.cos(yaw), sy = Math.sin(yaw);
      for (let i = 0; i < q.count; i++) {
        const j = 0.75 + 0.5 * hash(Math.round(q.getX(i) * 9) + k * 3.7, Math.round(q.getZ(i) * 9) + Math.round(q.getY(i) * 9) * 1.9);
        const px = q.getX(i) * j, py = q.getY(i) * j * 0.72, pz = q.getZ(i) * j;
        lots[lot].push(x + (px * cy - pz * sy) * s, y + py * s, z + (px * sy + pz * cy) * s);
        const kk = kc * (0.6 + 0.55 * q.getY(i));   // lit from above: its top lighter than the ground, its underside in its own shade
        cols[lot].push(kk, kk, kk);
      }
    }
    lots.forEach((p, i) => { if (!p.length) return; const m = this.soil(new Float32Array(p), new Float32Array(cols[i])); m.name = `plant_clods_${i}`; m.userData.lot = i; this.clods.add(m); });
  }

  /**
   * The earth as the work stands: a the hole dug (0..1), b the earth pressed back and firmed (0..1), c the heap of dug
   * earth (0..1), s the cane in the ground (0..1: its foot shades the earth).
   */
  set(a, b, c, s) {
    if (this.state[0] === a && this.state[1] === b && this.state[2] === c && this.state[3] === s) return;
    this.state = [a, b, c, s];
    const { n, by, rr, Rn, m1, m2, dS, ef, hw, hs, D, capY } = this, H = this.heap, hh = H ? H.h : 0;
    const pos = this.geo.attributes.position, col = this.geo.attributes.color, open = a * (1 - b), v = this.flat ? null : new this.THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const Ra = Rn[i] * (0.5 + 0.5 * a), t = rr[i] / Ra;
      let dy = 0, k = 1;
      const ww = a * (1 - sstep(1.08, 1.5, t));                       // freshly turned earth: darker, mottled
      if (ww > 0) k = mix(1, 0.62 * (0.8 + 0.4 * m1[i]), ww);
      if (open > 0) {
        if (t < 1) { const depth = D * open * (1 - sstep(0.4, 1, t)) * (0.9 + 0.2 * m2[i]); dy -= depth; k *= mix(1, 0.24, Math.pow(depth / D, 0.75)); }
        dy += 0.011 * open * Math.exp(-(((rr[i] - 1.13 * Ra) / 0.028) ** 2));   // the lip of crumbs round the mouth
      }
      if (b > 0) {                                                    // firmed: a low mound at the trunk, a shallow ring round it
        dy += b * (0.032 * Math.exp(-((rr[i] / 0.14) ** 2)) - 0.006 * Math.exp(-(((rr[i] - 0.25) / 0.05) ** 2)));
        k *= mix(1, mix(0.4, 1, sstep(0.02, 0.11, rr[i])), b);        // the trunk's foot in its own shade
      }
      if (s > 0) k *= mix(1, mix(0.55, 1, sstep(0.014, 0.065, dS[i])), s);   // and the cane's
      const h = c * hw[i];
      if (h > 0) { dy += hh * h; k = mix(k, 0.6 * (0.78 + 0.44 * m1[i]) * (0.78 + 0.5 * hw[i]), sstep(0, 0.1, h)); }
      else if (c > 0 && hs[i] > 0) k *= 1 - 0.28 * c * hs[i];         // the heap's foot
      const lw = Math.max(ww, h > 0 ? 1 : 0);
      if (lw > 0) dy += 0.0035 * (m2[i] * 2 - 1) * lw;                // crumbly, not smooth
      if (dy > 0 && by[i] + dy > capY) dy = Math.max(0, capY - by[i]);
      dy *= ef[i]; k = mix(1, k, ef[i]);
      if (v) { v.set(this.bx[i], by[i] + dy, this.bz[i]).applyMatrix4(this.Mi); pos.setXYZ(i, v.x, v.y, v.z); } else pos.setY(i, by[i] + dy);
      col.setXYZ(i, k, k, k);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    this.uPit.value.z = open > 0.001 ? this.R * (0.5 + 0.5 * a) : 0;
    this.clods.visible = a > 0;
    for (const m of this.clods.children) m.visible = a >= [0.3, 0.6, 0.9][m.userData.lot];
  }

  /** As it lies when nothing is being done: bare earth, or the planted tree's firmed bed. */
  rest(planted) {
    if (planted && !this.clods.children.length) this.layHeap(null);
    if (this.ball) this.ball.mesh.visible = false;
    if (planted) this.set(1, 1, 0, 1); else this.set(0, 0, 0, 0);
  }

  summary() { return { state: this.state, verts: this.n, heap: this.heap && { h: +this.heap.h.toFixed(3), room: +this.heap.room.toFixed(3) }, clods: this.clods.children.length, mouth: +this.uPit.value.z.toFixed(3), ball: !!this.ball?.mesh.visible }; }
}

const STEPS = [   // the scene file's plant.act.steps can re-word or re-time them (by id); the order is fixed
  { id: 'dig', en: 'Dig', hold_s: 1.6 },
  { id: 'set', en: 'Set the tree in' },
  { id: 'firm', en: 'Press the earth down', hold_s: 1.2 },
  { id: 'stake', en: 'Push in the bamboo', hold_s: 1.4 },
  { id: 'tie', en: 'Tie it, loosely' },
];

// A HOLD IN REAL SECONDS (Quest r3, 2026-11-30; note_by: claude). The game's dt is capped at 50 ms a frame, so a hold filled
// by it ran slow at a low frame rate (the planting at ~4 fps: a 1.6 s dig took ~8 s). A hold fills by the wall clock between
// the frames it is held in: hold_s of holding is hold_s, at any frame rate. A gap of more than HOLD_GAP_S between two frames
// (a session suspended, the page hidden, a stall) counts nothing and lets the hold go: it never fills on its own across a
// resume, and needs a fresh press. A short press (under TAP_S) still counts as a tap (cfg.tap of the bar, phones), given at
// its release, so a hold held through is exactly hold_s. Used by CrateAct too
export const HOLD_GAP_S = 0.5, TAP_S = 0.3;
export const holdPress = (act, down, tap, now = performance.now()) => {
  if (down) { if (!act.held) { act.held = true; act.downT = now; act.heldT = now; act.got = 0; } return; }
  if (act.held && now - act.downT < TAP_S * 1000) act.p = Math.min(1, act.p + Math.max(0, tap - act.got));   // a tap: its share, less what it filled
  act.held = false; act.heldT = null;
};
export const holdFill = (act, holdS, now = performance.now()) => {
  if (!act.held) return;
  const s = (now - act.heldT) / 1000; act.heldT = now;
  if (s > HOLD_GAP_S) { act.held = false; act.heldT = null; act.gaps = (act.gaps || 0) + 1; return; }   // (let go: press again)
  const k = s / holdS; act.p = Math.min(1, act.p + k); act.got += k;
};

export class PlantAct {
  /**
   * THREE; cfg: the scene file's plant.act; parts: { pivot (the tree, turning about its foot; may be null on a preview
   * model), stake (group: the cane, then the old tie), foot (Vector3: the cane's foot), ground (a PlantGround, or
   * null: then no hole is drawn), trunk (trunkOf's result, for the string), twine ([r, g, b], lit as the cane is) };
   * prompt: an ActPrompt; sound: the game's Sound; onPlanted(): the tree is in the ground (the scene sets the flag);
   * onStep(id): a step's prompt goes up (the scene may move the camera); tier: what the lens shows.
   */
  constructor({ THREE, cfg = {}, parts, prompt, sound, onPlanted, onStep, tier = 'dramatised' }) {
    Object.assign(this, { THREE, cfg, parts, prompt, sound, onPlanted, onStep, tier });
    const over = Object.fromEntries([].concat(cfg.steps || []).map(s => [s.id, s]));
    this.steps = STEPS.map(s => ({ ...s, ...(over[s.id] || {}) }));
    this.lean = cfg.lean_rad ?? 0.13;
    this.i = -1; this.p = 0; this.held = false; this.anim = null; this.t = 0; this.resolve = null;
    // the string: twine in a figure of eight where trunk and cane stand closest, in place of the stake's plain ring
    this.tie = parts.stake?.children?.[1] || null; this.tieAt = null;
    const tr = parts.trunk?.tie;
    if (parts.stake && tr && tr.d > 0.02 && tr.d < 0.2) {
      if (this.tie) { this.tie.visible = false; this.tie.userData.replaced = true; }
      const cane = parts.stake.children[0], rc = cane?.geometry?.parameters ? (cane.geometry.parameters.radiusTop + cane.geometry.parameters.radiusBottom) / 2 : 0.0165;
      this.tie = buildTie(THREE, { d: tr.d, rc, rt: tr.r, tw: cfg.twine_r_m ?? 0.0026, rgb: parts.twine });
      this.tie.position.set(0, tr.h, 0);
      this.tie.rotation.y = Math.atan2(-tr.z, tr.x);   // its +x towards the trunk
      parts.stake.add(this.tie);
      this.tieAt = tr;
    }
  }

  get active() { return this.i >= 0; }

  /** Where the string is tied (world): the middle between cane and trunk. */
  tiePoint() { const f = this.parts.foot, t = this.tieAt; return t ? new this.THREE.Vector3(f.x + t.x / 2, f.y + t.h, f.z + t.z / 2) : null; }

  state() { return { active: this.active, step: this.active ? this.steps[this.i]?.id : null, p: +this.p.toFixed(2), anim: !!this.anim, tie: this.tieAt && { h: +this.tieAt.h.toFixed(2), d: +this.tieAt.d.toFixed(3), r: +this.tieAt.r.toFixed(3), blocked: this.tieAt.blocked }, ground: this.parts.ground?.summary() || null }; }

  /** Begin. Resolves 'done' (planted, staked and tied) or 'cancelled' (called off before the tree was in: nothing changed).
   *  viewFrom (a Vector3, optional): where the camera is; the dug earth is heaped to one side of the hole as seen from there. */
  run({ viewFrom } = {}) {
    const { pivot, stake, ground } = this.parts;
    if (pivot) { pivot.visible = false; pivot.rotation.set(0, 0, 0); pivot.scale.setScalar(1); }
    if (stake) { stake.visible = false; stake.position.y = this.parts.foot.y; }
    if (this.tie) this.tie.visible = false;
    if (ground) { ground.layHeap(viewFrom || null); ground.rest(false); }
    this.planted = false; this.t = 0;
    this._step(0);
    return new Promise((res) => { this.resolve = res; });
  }

  _step(i) {
    this.i = i; this.p = 0; this.held = false; this.cross = 0;
    const s = this.steps[i];
    this.prompt.show({ label: s.en, hold: !!s.hold_s, step: i, of: this.steps.length, tier: this.tier });
    this.onStep?.(s.id);
  }

  /** The act key or a pointer, down or up. */
  press(down) {
    if (!this.active || this.anim) { this.held = false; return; }
    const s = this.steps[this.i];
    if (s.hold_s) holdPress(this, !!down, this.cfg.tap ?? 0.2);   // a tap counts: a hold also fills by tapping (holdPress)
    else if (down) this._do(s.id);
  }

  /** Esc: before the tree is in the ground, call it off; after, finish it. Returns what it did. */
  escape() {
    if (!this.active) return null;
    if (!this.planted) { this._end('cancelled'); return 'cancelled'; }
    this._end('done'); return 'done';
  }

  _end(how) {
    const { pivot, stake, foot, ground } = this.parts;
    const on = how === 'done';
    if (on && !this.planted) { this.planted = true; this.onPlanted?.(); }
    if (pivot) { pivot.visible = on; pivot.rotation.set(0, 0, 0); pivot.position.y = foot.y; pivot.scale.setScalar(1); }
    if (stake) { stake.visible = on; stake.position.y = foot.y; }
    if (this.tie) { this.tie.visible = true; this.tie.scale.setScalar(1); }   // (the stake's own visibility decides)
    ground?.rest(on);
    this.prompt.hide();
    this.i = -1; this.anim = null; this.held = false;
    const r = this.resolve; this.resolve = null; r?.(how);
  }

  _play(dur, f, then) { this.anim = { t: 0, dur, f, then }; this.prompt.hide(); }

  _next() { if (this.i + 1 < this.steps.length) this._step(this.i + 1); else this._end('done'); }

  // a step is complete: what happens, then the next prompt
  _do(id) {
    const { pivot, foot, ground } = this.parts, { sound } = this;
    if (id === 'dig') { this._play(0.25, () => {}, () => this._next()); }
    else if (id === 'set') {
      sound.play('rustle');
      if (pivot) { pivot.visible = true; pivot.scale.setScalar(1); }
      if (ground?.ball) ground.ball.mesh.visible = true;
      this._play(0.9, (e) => {   // lowered into the hole from the hands, root ball first, settling a little crooked
        if (!pivot) return;
        pivot.position.y = foot.y + 0.5 * (1 - e);
        pivot.rotation.z = this.lean * e + 0.05 * Math.sin(e * Math.PI * 3) * (1 - e);
        ground?.ballLift(pivot.position.y);
      }, () => { sound.play('earth', { gain: 0.7 }); this.planted = true; this.onPlanted?.(); this._next(); });
    } else if (id === 'firm') { ground?.set(1, 1, 0, 0); if (ground?.ball) ground.ball.mesh.visible = false; this._play(0.3, () => {}, () => this._next()); }
    else if (id === 'stake') { ground?.set(1, 1, 0, 1); this._play(0.25, () => {}, () => this._next()); }
    else if (id === 'tie') {
      if (this.tie) this.tie.visible = true;
      const from = pivot ? pivot.rotation.z : 0, t = this.tieAt;
      this._play(0.9, (e) => {   // the string drawn in, the trunk brought upright against the bamboo
        if (pivot) pivot.rotation.z = from * (1 - e);
        if (t) { const far = t.d + t.h * Math.sin(from * (1 - e)); this.tie.scale.set(far / t.d, 1, 1 + 0.5 * (1 - e)); }
        else if (this.tie) this.tie.scale.setScalar(1.7 - 0.7 * e);
      }, () => this._next());
    }
  }

  /** Every frame. */
  update(dt) {
    if (!this.active) return;
    this.t += dt;
    this.prompt.tick();
    const { pivot, stake, foot, ground } = this.parts, { sound } = this;
    if (this.anim) {
      const a = this.anim; a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.f(ease(k));
      if (k >= 1) { this.anim = null; a.then(); }
      return;
    }
    const s = this.steps[this.i];
    // unstaked, the young tree moves in the air (until it is tied)
    if (pivot && this.planted && s.id !== 'set') pivot.rotation.z = this.lean + 0.022 * Math.sin(this.t * 1.9) + 0.012 * Math.sin(this.t * 3.1);
    if (!s.hold_s) return;
    holdFill(this, s.hold_s);   // real seconds, not the capped dt (holdFill)
    this.prompt.progress(this.p);
    const beat = Math.floor(this.p * 4);   // four beats to a hold: a sound on each
    const hit = beat > this.cross; this.cross = Math.max(this.cross, beat);
    if (s.id === 'dig') {
      ground?.set(this.p, 0, this.p, 0);
      if (hit) { sound.play('earth', { gain: 0.8 }); sound.footstep('grass', 0.6, beat % 2); }
    } else if (s.id === 'firm') {
      ground?.set(1, this.p, 1 - this.p, 0);
      if (hit) sound.play('earth', { gain: 0.55 });
    } else if (s.id === 'stake') {
      if (stake) { stake.visible = this.p > 0; stake.position.y = foot.y + 0.55 * (1 - ease(this.p)); }
      ground?.set(1, 1, 0, ease(this.p));
      if (hit) sound.footstep('wood', 0.8, beat % 2);
    }
    if (this.p >= 1) this._do(s.id);
  }
}
