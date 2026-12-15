// The soft props' collision (note_by: claude, 2026-11-25, the walk agent; Shek Tsai Leng). The author, after playing:
// "cant move forward in screen shot for some reason. hit detection weird with objects".
//
// Why: the soft props (game/src/softprops.js) draw live CC0 models and kit (barrels, jars, crates, stools, the sofa) in
// place of block-out placeholders baked into bk_stl_clutter. softprops.js collapses the placeholders' triangles in the
// DRAWN mesh only, after the collision was built, so the player kept walking into invisible block-out boxes, while the
// models seen (marked noCollide) could be walked through. Once the props move (the props agent's "less like an airport
// strip" pass), the two drift further apart.
//
// What this does, once the soft props have loaded:
//   1. the placeholder triangles (all three corners inside one of the glb's placeholder boxes, on the placeholder mesh)
//      are taken out of the collision too (Collider.disable): what is not drawn is not walked into
//   2. every live prop or kit piece gets a tight solid: the convex hull of its footprint, as an upright prism from its
//      base to its top (a barrel is its circle, a crate its turned rectangle), shrunk by `inset` (grazing is free)
//   3. small things stay passable, by the same rule as the baked clutter (scene file pass_through: small h 0.8, w 0.65):
//      no taller than small.h and no wider than small.w, or no taller than low_h (a mat, a flat foam box, a low crate)
//   4. the solids of state-a pieces go in an emptied state (the soft props' own rule), the 'both' ones stay
// The solids form a second collider (Collider.late), so the walker, the route people and the dogs all meet them.
// Config: the scene file's prop_solids: { small: { h, w }, low_h, inset_m, skip: regex on the piece's name }.
import * as THREE from 'three';

// the convex hull of [[x, z], ...] (monotone chain), counter-clockwise, no repeats
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// the hull's smallest enclosing rectangle's sides (rotating calipers over the hull's edges): [long, short]
function sides(h) {
  if (h.length < 3) return [0, 0];
  let best = null;
  for (let i = 0; i < h.length; i++) {
    const a = h[i], b = h[(i + 1) % h.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-6) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const q of h) { const u = q[0] * ux + q[1] * uz, v = -q[0] * uz + q[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const s = [u1 - u0, v1 - v0].sort((x, y) => y - x);
    if (!best || s[0] * s[1] < best[0] * best[1]) best = s;
  }
  return best;
}

// shrink a convex ccw polygon towards its centroid by d metres (approximately: each corner moved d along its bisector)
function inset(h, d) {
  if (d <= 0 || h.length < 3) return h;
  let cx = 0, cz = 0; for (const q of h) { cx += q[0]; cz += q[1]; } cx /= h.length; cz /= h.length;
  return h.map(([x, z]) => { const L = Math.hypot(x - cx, z - cz); const k = L > d * 2 ? (L - d) / L : 0.5; return [cx + (x - cx) * k, cz + (z - cz) * k]; });
}

// an upright prism's triangles (sides and a top cap) into arr
function prism(arr, h, y0, y1) {
  for (let i = 0; i < h.length; i++) {
    const [ax, az] = h[i], [bx, bz] = h[(i + 1) % h.length];
    arr.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
  }
  for (let i = 1; i + 1 < h.length; i++) arr.push(h[0][0], y1, h[0][1], h[i][0], y1, h[i][1], h[i + 1][0], y1, h[i + 1][1]);
}

// col: the walk's Collider (built); sp: a loaded SoftProps (its placeholderSpec and solidSrc); cfg: prop_solids:
export function propSolids(col, sp, cfg = {}) {
  const t0 = performance.now();
  const small = cfg.small || { h: 0.8, w: 0.65 }, lowH = cfg.low_h ?? 0.35, ins = cfg.inset_m ?? 0.03;
  const skip = cfg.skip ? new RegExp(cfg.skip) : null;
  const log = { placeholder_triangles_off: 0, pieces: 0, solid: 0, passable: 0, ms: 0, solids: [] };
  // 1. the placeholders out of the collision
  const P = typeof sp.placeholderSpec === 'string' ? JSON.parse(sp.placeholderSpec) : sp.placeholderSpec;
  if (P?.boxes?.length && col.disable) {
    const re = new RegExp(P.mesh || '^bk_stl_clutter');
    const isPh = (m) => re.test(m.name) || re.test(m.parent?.name || '');
    for (const b of P.boxes) {
      const r = Math.hypot(b.hd, b.hn) + 0.01;
      const inBox = (x, y, z) => { const dx = x - b.c[0], dy = y - b.c[1], dz = z - b.c[2]; if (Math.abs(dy) > b.hy) return false;
        const a = dx * b.d[0] + dz * b.d[1], c = -dx * b.d[1] + dz * b.d[0]; return Math.abs(a) <= b.hd && Math.abs(c) <= b.hn; };
      log.placeholder_triangles_off += col.disable([b.c[0] - r, b.c[2] - r, b.c[0] + r, b.c[2] + r],
        (t, m) => isPh(m) && inBox(t[0], t[1], t[2]) && inBox(t[3], t[4], t[5]) && inBox(t[6], t[7], t[8]));
    }
  }
  // 2-4. the pieces' solids, by state
  const byKey = new Map();
  for (const s of sp.solidSrc || []) {
    if (skip && skip.test(s.name)) continue;
    let e = byKey.get(s.key);
    if (!e) byKey.set(s.key, e = { name: s.name, state: s.state, pts: [], y0: Infinity, y1: -Infinity });
    const a = s.pos.array;
    for (let i = 0; i < a.length; i += 3) { e.pts.push([a[i], a[i + 2]]); e.y0 = Math.min(e.y0, a[i + 1]); e.y1 = Math.max(e.y1, a[i + 1]); }
  }
  const tris = { a: [], both: [] };
  for (const e of byKey.values()) {
    log.pieces++;
    const h = hull(e.pts), [L, S] = sides(h), H = e.y1 - e.y0;
    const pass = H <= lowH || (H <= small.h && L <= small.w);
    if (pass) { log.passable++; continue; }
    log.solid++;
    let cx = 0, cz = 0; for (const q of h) { cx += q[0]; cz += q[1]; }
    if (log.solids.length < 400) log.solids.push([e.name, +(cx / h.length).toFixed(2), +(cz / h.length).toFixed(2), +H.toFixed(2), +L.toFixed(2), +S.toFixed(2)]);
    prism(tris[e.state === 'both' ? 'both' : 'a'], inset(h, ins), e.y0, e.y1);
  }
  // tree trunks (scene file prop_solids.trunks: [[E, N, r_m?], ...] in EPSG:2326; 2026-11-29, the author on the walkway's hero
  // trees: "should they have collision?"; note_by: claude). Trees and their cards are noCollide and the walk area only keeps
  // a trunk out when its edge happens to pass it (stl_walk_area.py builds trunk holes from the export's CARDS, so a hero tree,
  // no longer a card, would lose its hole on a regeneration). An upright octagon round each trunk, from 0.2 m under the
  // ground to 4.2 m, in both states; the crowns are walked under. log.trunks counts them
  for (const [E, N, r = 0.35] of cfg.trunks || []) {
    const x = E - 828000, z = 841430 - N;
    const hit = col.raycast(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0), 400);
    if (!hit) { (log.trunks_no_ground ||= []).push([E, N]); continue; }
    const y0 = hit.point.y - 0.2, ring = [];
    for (let k = 0; k < 8; k++) ring.push([x + r * Math.cos(k * Math.PI / 4), z + r * Math.sin(k * Math.PI / 4)]);
    prism(tris.both, ring, y0, y0 + 4.4);
    log.trunks = (log.trunks || 0) + 1;
  }
  const extra = new col.constructor(col.cell), meshes = {};   // a Collider (the page's own module instance)
  for (const st of ['a', 'both']) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris[st], 3));
    const m = meshes[st] = new THREE.Mesh(g); m.name = `prop_solids_${st}`;   // never drawn: not added to the scene
    if (tris[st].length) extra.add(m);
  }
  extra.build();
  col.late(extra);
  sp.solidSrc = null;   // the vertex arrays it held (each piece's world positions) can go
  const empty = sp.cfg?.empty_states || ['b'];
  const setState = (name) => { meshes.a.userData.noCollide = empty.includes(name); };
  addEventListener('gpnt:scene', (ev) => { const d = ev.detail; if (d?.kind === 'state' && d.phase === 'swap') setState(d.state); });
  if (sp.state) setState(sp.state);
  log.ms = Math.round(performance.now() - t0);
  log.triangles = extra.triangles;
  return { log, setState };
}
