// Edge stops (note_by: claude, 2026-11-25, the play agent; Shek Tsai Leng). The author approved "build the dog wayfinding
// and the barriers"; the lead's dressing rules (work/coord_2026-11-25.md "Round 2"): where the walk area still ends on open
// ground, something seen says WHY the player can't go on. Runtime only (no bake): the road's water-filled barriers, the
// hoarding facing the Lot 279 works, the yard's move-out stock, the bamboo-and-netting fence, old corrugated sheets, and
// what the leavers left (sofa, mattress, rubbish bags, a bin).
//
// The layout: game/assets/edgestops/<scene>-edgestops.json (tools/stl_edgestops_layout.py; EPSG:2326 positions, `b` the
// bearing of each piece's long side, its back to the right; `kinds` gives each kind's tier and source, for the evidence
// lens and the credits). The models: made here, in three.js, at load (own work; no polygoniq, no download): low-poly
// shapes, vertex colours with a little per-piece wear, dirt darkening toward the ground.
//
// Light and shade, as the people's (atmosphere.js): lit by the scene's live sun and sky lights, the clouds' moving shade
// (addCloudShadows); each cluster is a caster in the people's sun-shadow pass (atmo.peopleShadows: the page adds
// `groups`), and every piece has a soft contact shade of its own, draped on the ground under it.
// Collision: an upright prism per piece (the convex hull of its footprint), in a collider chained to the walk's (the
// player, the route people and the dogs all meet them), as game/src/propsolids.js does for the soft props.
// Tier per kind (the json): analogue (barriers, hoarding, tarp stacks, fences, sheets, the bin), inferred (crates and jars:
// the yards' stock, placement a drawing choice), dramatised (the leavers' sofa, mattress and bags). Epoch present; shown in
// both states (cfg.states to limit). ?edgestops=0 leaves them out.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const srgb = (hex) => new THREE.Color(hex);   // (three's Color takes hex as sRGB and converts to linear)
const E0 = 828000, N0 = 841430;

// a tiny seeded random
const rand = (seed) => { let s = (seed >>> 0) || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

// a geometry, non-indexed, with a colour per vertex: c (THREE.Color) jittered per face, darker toward the ground (dirt)
function paint(geo, c, r, { jitter = 0.06, dirt = 0.35, dirtH = 0.35, y0 = 0 } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  const p = g.attributes.position, n = p.count, col = new Float32Array(n * 3);
  for (let f = 0; f < n; f += 3) {
    const k = 1 + (r() - 0.5) * 2 * jitter;
    for (let v = f; v < f + 3 && v < n; v++) {
      const h = Math.max(0, Math.min(1, (p.getY(v) - y0) / dirtH)), d = 1 - dirt * (1 - h);
      col[v * 3] = c.r * k * d; col[v * 3 + 1] = c.g * k * d * 0.98; col[v * 3 + 2] = c.b * k * d * 0.95;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
const at = (g, x, y, z, ry = 0, rx = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
const cyl = (r0, r1, h, s = 8) => new THREE.CylinderGeometry(r1, r0, h, s, 1).translate(0, h / 2, 0);
// value noise in 0..1 (a hash on the integer lattice, smoothly blended)
const hash2 = (i, j) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
// a cylinder between two points (a pole)
function pole(a, b, r, s = 6) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r, r * 1.08, L, s, 1).translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate(a.x, a.y, a.z);
}

// ---------- the kinds: each returns [{ geo, mat }, ...] in local space (x along the long side, z its back, y up, the
// ground at y 0) and optional solids [{ pts: [[x, z]...], h }] (else the pieces' own footprint) ----------
const K = {};

// HONG KONG WATER-FILLED ROAD BARRIER ("水馬"): ~1.5 m long, 0.45 m at the foot, 0.8 m tall, a waist, a rounded top with
// a filler cap, two lugs at the ends; one colour each, red or white, alternating; text-free
K.water_barrier = (o, r) => {
  const s = new THREE.Shape();
  const half = [[0.225, 0], [0.225, 0.08], [0.19, 0.16], [0.13, 0.5], [0.12, 0.66], [0.1, 0.76]];
  s.moveTo(-half[0][0], 0);
  for (const [x, y] of half) s.lineTo(x, y);
  s.quadraticCurveTo(0.08, 0.82, 0, 0.82);
  s.quadraticCurveTo(-0.08, 0.82, -0.1, 0.76);
  for (const [x, y] of half.slice().reverse().slice(1)) s.lineTo(-x, y);
  s.lineTo(-0.225, 0);
  const L = 1.42;
  const body = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.03, bevelSegments: 2, curveSegments: 4 });
  body.rotateY(-Math.PI / 2).translate(L / 2, 0, 0);   // the extrusion along x, centred
  const red = o.colour === 'red', c = red ? srgb(0xa8231b) : srgb(0xdedbd2);
  const fade = 0.85 + r() * 0.15;
  const out = [{ geo: paint(body, c.clone().multiplyScalar(fade), r, { jitter: 0.03, dirt: 0.45, dirtH: 0.3 }), mat: 'plastic' }];
  const cap = paint(cyl(0.07, 0.065, 0.04, 10), red ? srgb(0x8a1c16) : srgb(0xc9c6bd), r, { dirt: 0 });
  out.push({ geo: at(cap, -0.35 + r() * 0.1, 0.8, 0), mat: 'plastic' });
  for (const sx of [-1, 1]) {   // the lugs (the interlock)
    const lug = paint(boxG(0.12, 0.16, 0.22), c.clone().multiplyScalar(fade * 0.93), r, { dirt: 0.2, dirtH: 0.6 });
    out.push({ geo: at(lug, sx * (L / 2 + 0.07), sx > 0 ? 0.5 : 0.32, 0), mat: 'plastic' });
  }
  if (o.lamp != null) out.push(...lampParts(r, o.lamp, 0.8, 0));   // an amber flashing lamp on its top (2026-11-26)
  return { parts: out };
};

// THE ROADWORKS KIT (2026-11-26; the author's photos work/references/props/construction_hk: "i like the helmet in particular
// ... i think the orange and white barrier need to be a lot more realistic"). Runtime stand-ins until the bake; the baked models
// are tools/blender/make_edgestops_stl.py's. An amber flashing lamp: a yellow housing, a round amber lens facing the walk (-z)
function lampParts(r, x, y, z) {
  const out = [];
  out.push({ geo: at(paint(boxG(0.13, 0.19, 0.08), srgb(0xd9b21c), r, { dirt: 0.15, dirtH: 0.1 }), x, y, z), mat: 'plastic' });
  out.push({ geo: at(paint(cyl(0.085, 0.08, 0.04, 16).rotateX(Math.PI / 2), srgb(0xe2860e), r, { dirt: 0 }), x, y + 0.2, z - 0.02), mat: 'glass' });
  return out;
}
// an orange mesh pedestrian barrier (the classic Hong Kong kind) on two black A-frame feet: tubes, the top rail sleeved red
// and white, infill bars; lamps clamped on its top rail (o.lamps: x along it)
K.mesh_barrier = (o, r) => {
  const L = o.L || 1.9, H = 1.0, out = [], org = srgb(0xe2701c).multiplyScalar(0.85 + r() * 0.15), V = (x, y) => new THREE.Vector3(x, y, 0);
  const tube = (a, b, c = org, rr = 0.017) => out.push({ geo: paint(pole(a, b, rr, 8), c, r, { jitter: 0.03, dirt: 0.25, dirtH: 0.4 }), mat: 'plastic' });
  for (const sx of [-1, 1]) { tube(V(sx * L / 2, 0.1), V(sx * L / 2, H - 0.08)); tube(V(sx * L / 2, H - 0.08), V(sx * (L / 2 - 0.08), H)); }
  const n = Math.round((L - 0.16) / 0.16);
  for (let i = 0; i < n; i++) { const x0 = -(L / 2 - 0.08) + i * (L - 0.16) / n, x1 = x0 + (L - 0.16) / n;
    tube(V(x0, H), V(x1, H), srgb(i % 2 ? 0xe9e6dc : 0xb3261e), 0.019); }   // the red-and-white sleeve
  tube(V(-L / 2, 0.24), V(L / 2, 0.24));
  for (let i = 1; i < 8; i++) { const x = -L / 2 + i * L / 8; tube(V(x, 0.24), V(x, H), org, 0.012); }
  for (const sx of [-1, 1]) {   // the A-frame feet
    const f = new THREE.Shape([new THREE.Vector2(-0.28, 0), new THREE.Vector2(0.28, 0), new THREE.Vector2(0.06, 0.22), new THREE.Vector2(-0.06, 0.22)]);
    const g = new THREE.ExtrudeGeometry(f, { depth: 0.09, bevelEnabled: false }).translate(0, 0, -0.045).rotateY(Math.PI / 2);
    out.push({ geo: at(paint(g, srgb(0x262626), r, { dirt: 0.3, dirtH: 0.1 }), sx * L / 2, 0, 0), mat: 'rough' });
  }
  for (const x of o.lamps || []) out.push(...lampParts(r, x, H + 0.02, -0.02));
  if (o.sign) out.push({ geo: at(paint(new THREE.BoxGeometry(0.9, 0.6, 0.02), srgb(0xffffff), r, { jitter: 0, dirt: 0 }), o.sign.x || 0, H - 0.32, -0.035), mat: o.sign.arrow === 'right' ? 'sign_r' : 'sign' });   // the sign hung on it
  return { parts: out, solids: [{ pts: [[-L / 2 - 0.05, -0.28], [L / 2 + 0.05, -0.28], [L / 2 + 0.05, 0.28], [-L / 2 - 0.05, 0.28]], h: H }] };
};
// a traffic cone on a heavy black rubber base, a plain white sleeve (no logo)
K.cone = (o, r) => {
  const out = [], org = srgb(0xd9581c).multiplyScalar(0.85 + r() * 0.15);
  out.push({ geo: paint(cyl(0.23, 0.22, 0.05, 8), srgb(0x1d1d1d), r, { dirt: 0.2, dirtH: 0.05 }), mat: 'rough' });
  const seg = (y0, y1, c) => { const R = (y) => 0.17 - (0.17 - 0.035) * (y - 0.05) / 0.72; out.push({ geo: paint(cyl(R(y0), R(y1), y1 - y0, 18).translate(0, y0, 0), c, r, { dirt: 0.2, dirtH: 0.3 }), mat: 'plastic' }); };
  seg(0.05, 0.36, org); seg(0.36, 0.56, srgb(0xdedbd2)); seg(0.56, 0.77, org);
  out.push({ geo: paint(cyl(0.03, 0.025, 0.05, 10).translate(0, 0.77, 0), org, r, { dirt: 0 }), mat: 'plastic' });
  return { parts: out, solids: [{ pts: Array.from({ length: 8 }, (_, k) => [Math.cos(k * 0.785) * 0.23, Math.sin(k * 0.785) * 0.23]), h: 0.8 }] };
};
// a yellow safety helmet left upside down and tipped on its side (on a barrier: o.lift; on a concrete block at a wall's foot:
// o.plinth), the grey cradle in it. 2026-11-30 (the author: "yellow helmet not modelled well, inside a barrier"): was an open
// half-sphere tipped into the barrier's top; now the bake's own shape (tools/blender/make_edgestops_stl.py k_helmet): a lathe
// shell with a crown ridge, a front peak and a rolled rim, its inner face, the headband and two straps; set down so its lowest
// point rests on the top (its own bounding box), never in it
K.helmet = (o, r) => {
  const out = [], y0 = o.plinth ? 0.22 : (o.lift || 0);
  if (o.plinth) out.push({ geo: paint(boxG(0.42, 0.22, 0.3), srgb(0x8d8a82), r, { dirt: 0.35, dirtH: 0.15 }), mat: 'rough' });
  const outer = [[0.0, 0.15], [0.03, 0.149], [0.06, 0.143], [0.085, 0.132], [0.105, 0.115], [0.12, 0.093], [0.128, 0.068], [0.131, 0.04], [0.132, 0.012]];
  const rim = [[0.142, 0.004], [0.14, -0.004], [0.128, -0.002]];
  const inner = outer.slice(1).reverse().map(([a, b]) => [a - 0.004, b - 0.004]).concat([[0.0, 0.146]]);
  const prof = [...outer, ...rim, ...inner].reverse().map(([a, b]) => new THREE.Vector2(a, b));   // (reversed: the lathe's faces outward)
  const shell = new THREE.LatheGeometry(prof, 28), pa = shell.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    let x = pa.getX(i) * 1.12, y = pa.getY(i); const z = pa.getZ(i);
    if (y < 0.05 && x > 0) { const k = Math.min(1, x / 0.15) ** 2 * (1 - y / 0.05); x += 0.05 * k; y -= 0.012 * k; }   // the front peak
    if (Math.abs(z) < 0.018 && y > 0.06) y += 0.007 * (1 - Math.abs(z) / 0.018) * Math.min(1, (y - 0.06) / 0.03);       // the crown ridge
    pa.setXYZ(i, x, y, z);
  }
  shell.computeVertexNormals();
  const grey = srgb(0x5b5c5a);
  const band = new THREE.TorusGeometry(0.104, 0.008, 6, 24).rotateX(Math.PI / 2).scale(1.12, 1, 1).translate(0, 0.035, 0);
  const straps = [0.6, -0.6].map((a) => new THREE.BoxGeometry(0.21, 0.006, 0.018).rotateY(a).translate(0, 0.118, 0));
  // upside down, tipped onto its side, turned at random; then lifted so its lowest point sits on the top
  const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(Math.PI - 0.75, r() * 6.28, (r() - 0.5) * 0.3, 'YXZ'));
  const parts = [{ g: shell, c: srgb(0xe3a215).multiplyScalar(0.85 + r() * 0.1), mat: 'plastic', o: { jitter: 0.05, dirt: 0.3, dirtH: 0.2 } },
    { g: band, c: grey, mat: 'rough', o: { dirt: 0.1 } }, ...straps.map((g) => ({ g, c: grey, mat: 'rough', o: { dirt: 0.1 } }))];
  for (const P of parts) P.g.applyMatrix4(M);
  shell.computeBoundingBox();
  const bb = shell.boundingBox, c = bb.getCenter(new THREE.Vector3()), lift = y0 + 0.003 - bb.min.y;
  for (const P of parts) { P.g.translate(-c.x, lift, -c.z); out.push({ geo: paint(P.g, P.c, r, P.o), mat: P.mat }); }
  const R0 = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) / 2;
  return { parts: out, solids: [{ pts: o.plinth ? [[-0.21, -0.15], [0.21, -0.15], [0.21, 0.15], [-0.21, 0.15]] : Array.from({ length: 8 }, (_, k) => [Math.cos(k * 0.785) * R0, Math.sin(k * 0.785) * R0]), h: y0 + (bb.max.y - bb.min.y) }] };
};
// a "PEDESTRIANS <- 行人" board on an orange stand with A-frame feet (generic roadworks signage; the text faces the walk)
K.sign = (o, r) => {
  const out = [], org = srgb(0xe2701c), V = (x, y, z = 0.03) => new THREE.Vector3(x, y, z);
  const g = new THREE.BoxGeometry(0.9, 0.6, 0.02).translate(0, 0.78, 0);
  out.push({ geo: paint(g, srgb(0xffffff), r, { jitter: 0, dirt: 0 }), mat: 'sign' });
  for (const sx of [-1, 1]) {
    out.push({ geo: paint(pole(V(sx * 0.4, 0.1), V(sx * 0.4, 1.1), 0.017, 8), org, r, { dirt: 0.25 }), mat: 'plastic' });
    const f = new THREE.Shape([new THREE.Vector2(-0.26, 0), new THREE.Vector2(0.26, 0), new THREE.Vector2(0.06, 0.2), new THREE.Vector2(-0.06, 0.2)]);
    out.push({ geo: at(paint(new THREE.ExtrudeGeometry(f, { depth: 0.09, bevelEnabled: false }).translate(0, 0, -0.045).rotateY(Math.PI / 2), srgb(0x262626), r, { dirt: 0.3 }), sx * 0.4, 0, 0.03), mat: 'rough' });
  }
  return { parts: out, solids: [{ pts: [[-0.5, -0.27], [0.5, -0.27], [0.5, 0.3], [-0.5, 0.3]], h: 1.1 }] };
};

// THE KWU TUNG KIT (2026-11-26; the author: "yes go with both recommendations, rebuild the kit", after their own photos of the
// NDA's works, work/references/props/construction_ktn/README.md). The water barriers and the orange mesh barrier above were
// Hong Kong Island's (unused since); these are what stands along Castle Peak Road and Ho Sheung Heung Road.
// THE STACKING WATER BARRIER (IMG_4931-4942, 4948; one tier: IMG_4878, 5758): a lower box ~1.45 x 0.5 x 1.0 m, red or white,
// waisted at half height (it reads as two blocks), hand slots at the foot, slots on its top, hinge-pin knuckles at its ends,
// red reflective strips on the white ones; o.tiers 2 adds the upper panel: white, ~0.78 m, rounded top corners, a raised oval
// on both faces (the maker's letter left out), knuckles. o.sticker: the CEDD label on its face (IMG_8499); o.board: the CEDD
// apology board (IMG_8497; its phone, description and dates illegible: tools/make_edgestops_decals.py); o.lamp: an amber lamp
// on the lower box's top (in front of the panel when there is one). No maker's name.
K.barrier_stack = (o, r) => {
  const L = 1.45, out = [], red = o.colour === 'red', fade = 0.84 + r() * 0.14;
  const c = (red ? srgb(0xae2a20) : srgb(0xdedbd2)).multiplyScalar(fade), white = srgb(0xe2dfd6).multiplyScalar(0.86 + r() * 0.12);
  const half = [[0.25, 0], [0.255, 0.03], [0.25, 0.07], [0.235, 0.11], [0.232, 0.46], [0.216, 0.485], [0.216, 0.515], [0.228, 0.54], [0.214, 0.92], [0.198, 0.97], [0.16, 0.995]];
  const s = new THREE.Shape(); s.moveTo(-0.25, 0);
  for (const [x, y] of half) s.lineTo(x, y);
  s.lineTo(-0.16, 0.995);
  for (const [x, y] of half.slice().reverse().slice(1)) s.lineTo(-x, y);
  const body = new THREE.ExtrudeGeometry(s, { depth: L - 0.06, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.012, bevelSegments: 2, curveSegments: 2 });
  body.rotateY(-Math.PI / 2).translate((L - 0.06) / 2, 0, 0);
  out.push({ geo: paint(body, c, r, { jitter: 0.03, dirt: 0.5, dirtH: 0.35 }), mat: 'plastic' });
  const dark = c.clone().multiplyScalar(0.5);
  for (const sz of [-1, 1]) {
    for (const sx of [-1, 1]) {
      out.push({ geo: at(paint(boxG(0.22, 0.08, 0.02), dark, r, { dirt: 0.2 }), sx * 0.38, 0.09, sz * 0.245), mat: 'plastic' });   // the hand slots
      if (!red) out.push({ geo: at(paint(boxG(0.17, 0.035, 0.006), srgb(0xb3241d), r, { dirt: 0, jitter: 0.02 }), sx * 0.5, 0.8, sz * 0.224), mat: 'plastic' });   // reflectors
    }
  }
  for (const sx of [-1, 1]) out.push({ geo: at(paint(boxG(0.3, 0.015, 0.08), dark, r, { dirt: 0 }), sx * 0.34, 0.985, 0), mat: 'plastic' });   // the top slots
  const knuckles = (ys, x, col, y0 = 0) => { for (const y of ys) out.push({ geo: at(paint(cyl(0.042, 0.042, 0.13, 10), col.clone().multiplyScalar(0.93), r, { dirt: 0.15, dirtH: 0.5 }), x, y0 + y, 0), mat: 'plastic' }); };
  knuckles([0.08, 0.45, 0.8], L / 2 + 0.03, c); knuckles([0.27, 0.63], -L / 2 - 0.03, c);
  out.push({ geo: paint(pole(new THREE.Vector3(L / 2 + 0.03, 0.04, 0), new THREE.Vector3(L / 2 + 0.03, 0.97, 0), 0.011, 6), srgb(0x6e6c68), r, { dirt: 0.2 }), mat: 'metal' });   // the pin
  if (o.tiers === 2) {
    const R0 = 0.12, W2 = L - 0.04, y0 = 0.975, y1 = 1.755, p = new THREE.Shape();
    p.moveTo(-W2 / 2, y0); p.lineTo(W2 / 2, y0); p.lineTo(W2 / 2, y1 - R0); p.quadraticCurveTo(W2 / 2, y1, W2 / 2 - R0, y1);
    p.lineTo(-W2 / 2 + R0, y1); p.quadraticCurveTo(-W2 / 2, y1, -W2 / 2, y1 - R0); p.closePath();
    const panel = new THREE.ExtrudeGeometry(p, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -0.06);
    out.push({ geo: paint(panel, white, r, { jitter: 0.025, dirt: 0.25, dirtH: 1.4, y0 }), mat: 'plastic' });
    const ov = new THREE.Shape(); ov.absellipse(0, 0, 0.5, 0.25, 0, Math.PI * 2, false, 0);
    const hole = new THREE.Path(); hole.absellipse(0, 0, 0.465, 0.215, 0, Math.PI * 2, true, 0); ov.holes.push(hole);
    for (const sz of [-1, 1]) {
      const ring = new THREE.ExtrudeGeometry(ov, { depth: 0.014, bevelEnabled: false, curveSegments: 24 }).translate(0, 1.37, sz > 0 ? 0.075 : -0.089);
      out.push({ geo: paint(ring, white.clone().multiplyScalar(0.94), r, { jitter: 0.02, dirt: 0.15, dirtH: 1.4, y0 }), mat: 'plastic' });
    }
    knuckles([0.17, 0.52], L / 2 + 0.03, white, y0); knuckles([0.35, 0.66], -L / 2 - 0.03, white, y0);
    if (o.board) {   // the apology board, screwed to the panel's face (-z, the walk)
      out.push({ geo: at(paint(new THREE.BoxGeometry(1.0, 0.62, 0.012), srgb(0x9a7420), r, { dirt: 0 }), 0, 1.37, -0.087), mat: 'painted' });
      out.push({ geo: at(paint(new THREE.PlaneGeometry(0.996, 0.616).rotateY(Math.PI), srgb(0xffffff), r, { jitter: 0, dirt: 0 }), 0, 1.37, -0.094), mat: 'cedd_board' });
    } else if (o.sticker) {
      const sx = o.sticker.x ?? 0;
      out.push({ geo: at(paint(new THREE.PlaneGeometry(0.26, 0.36).rotateY(Math.PI), srgb(0xffffff), r, { jitter: 0, dirt: 0 }), sx, 1.4, -0.077), mat: 'cedd' });
    }
  }
  if (o.lamp != null) out.push(...lampParts(r, o.lamp, 0.99, o.tiers === 2 ? -0.15 : 0));
  return { parts: out, solids: [{ pts: [[-L / 2 - 0.07, -0.26], [L / 2 + 0.07, -0.26], [L / 2 + 0.07, 0.26], [-L / 2 - 0.07, 0.26]], h: o.tiers === 2 ? 1.76 : 1.0 }] };
};
// THE TUBE PEDESTRIAN BARRIER (IMG_5758, 5759, 5763, 5764): ~2.0 x 1.0 m, white end hoops, the top rail white with red bands,
// salmon rails and uprights with orange clips, on two black rubber feet; o.permit: a works permit in a plastic sleeve hung on
// it (IMG_5758; unreadable); o.sign: the PEDESTRIANS board hung on its front (as K.mesh_barrier's)
K.tube_barrier = (o, r) => {
  const L = o.L || 2.0, H = 1.0, out = [], V = (x, y) => new THREE.Vector3(x, y, 0);
  const wht = srgb(0xe6e3da).multiplyScalar(0.86 + r() * 0.1), sal = srgb(0xe7a47f).multiplyScalar(0.85 + r() * 0.12);
  const tube = (a, b, c, rr = 0.019, s = 8) => out.push({ geo: paint(pole(a, b, rr, s), c, r, { jitter: 0.03, dirt: 0.3, dirtH: 0.4 }), mat: 'plastic' });
  const bend = 0.1;
  for (const sx of [-1, 1]) {
    const x = sx * L / 2;
    tube(V(x, 0.08), V(x, H - bend), wht);
    let prev = V(x, H - bend);
    for (const t of [Math.PI / 6, Math.PI / 3, Math.PI / 2]) { const q = V(x - sx * bend * (1 - Math.cos(t)), H - bend + bend * Math.sin(t)); tube(prev, q, wht); prev = q; }
  }
  const x0 = -L / 2 + bend, x1 = L / 2 - bend, n = 9;
  for (let i = 0; i < n; i++) tube(V(x0 + (x1 - x0) * i / n, H), V(x0 + (x1 - x0) * (i + 1) / n, H), i % 3 === 1 ? srgb(0xb3261e) : wht, 0.021);
  for (const y of [0.25, 0.6]) tube(V(-L / 2, y), V(L / 2, y), sal, 0.016);
  const nv = 6;
  for (let i = 1; i < nv; i++) {
    const x = -L / 2 + i * L / nv; tube(V(x, 0.25), V(x, H), sal, 0.013, 6);
    for (const y of [0.25, 0.6]) out.push({ geo: at(paint(boxG(0.05, 0.05, 0.045), srgb(0xe07a22), r, { dirt: 0.1 }), x, y - 0.025, 0), mat: 'plastic' });   // the clips
  }
  for (const sx of [-1, 1]) {   // the rubber feet
    const f = new THREE.Shape([new THREE.Vector2(-0.3, 0), new THREE.Vector2(0.3, 0), new THREE.Vector2(0.07, 0.16), new THREE.Vector2(-0.07, 0.16)]);
    const g = new THREE.ExtrudeGeometry(f, { depth: 0.1, bevelEnabled: false }).translate(0, 0, -0.05).rotateY(Math.PI / 2);
    out.push({ geo: at(paint(g, srgb(0x2a2a2a), r, { dirt: 0.25, dirtH: 0.1 }), sx * L / 2, 0, 0), mat: 'rough' });
  }
  if (o.permit != null) {   // the permit in its sleeve, hung from the mid rail, facing the walk
    out.push({ geo: at(paint(new THREE.BoxGeometry(0.24, 0.34, 0.006), srgb(0xe9b48a), r, { jitter: 0, dirt: 0 }), o.permit, 0.42, -0.03), mat: 'glass' });
    out.push({ geo: at(paint(new THREE.BoxGeometry(0.2, 0.28, 0.002), srgb(0xebe8de), r, { jitter: 0.02, dirt: 0 }), o.permit, 0.42, -0.034), mat: 'rough' });
  }
  if (o.sign) out.push({ geo: at(paint(new THREE.BoxGeometry(0.9, 0.6, 0.02), srgb(0xffffff), r, { jitter: 0, dirt: 0 }), o.sign.x || 0, H - 0.32, -0.04), mat: o.sign.arrow === 'right' ? 'sign_r' : 'sign' });
  return { parts: out, solids: [{ pts: [[-L / 2 - 0.05, -0.3], [L / 2 + 0.05, -0.3], [L / 2 + 0.05, 0.3], [-L / 2 - 0.05, 0.3]], h: H }] };
};
// THE BROKEN LAMPS IN THE DRAIN (2026-11-26; the author: "broken flashing lamps in drain would be good"; IMG_9090 and its
// video IMG_9091, Long Valley 18:36: "construction lights broken but flashing on and off still"): a run of cast-iron gratings
// in a concrete lip at the road's edge, one section open; in it two amber road lamps fallen in, their yellow housings on their
// sides, the lenses smashed to shards, a solar cell, loose wires, dry grass over it all; ONE LED STILL BLINKS (material 'blink',
// animated in load(): an uneven flash, some beats missed). Flat: no collision (walked over, as a grating is)
K.drain_lamps = (o, r) => {
  const out = [], L = o.L || 1.5, D = 0.42, n = 3, iron = srgb(0x3a3936), open = o.open ?? 1, sec = L / n;
  out.push({ geo: paint(boxG(L + 0.16, 0.025, D + 0.16), srgb(0x6f6c66), r, { jitter: 0.08, dirt: 0.45, dirtH: 0.03 }), mat: 'rough' });   // the concrete lip
  for (let i = 0; i < n; i++) {
    const x0 = -L / 2 + i * sec;
    if (i === open) {   // the open section: the dark of the channel, the grating gone
      out.push({ geo: at(paint(new THREE.PlaneGeometry(sec - 0.02, D).rotateX(-Math.PI / 2), srgb(0x0b0a09), r, { jitter: 0, dirt: 0 }), x0 + sec / 2, 0.027, 0), mat: 'rough' });
      continue;
    }
    for (const sz of [-1, 1]) out.push({ geo: at(paint(boxG(sec - 0.01, 0.03, 0.03), iron, r, { dirt: 0 }), x0 + sec / 2, 0.025, sz * (D / 2 - 0.015)), mat: 'metal' });
    for (let k = 0; k <= 7; k++) out.push({ geo: at(paint(boxG(0.026, 0.03, D - 0.03), iron.clone().multiplyScalar(0.85 + r() * 0.3), r, { dirt: 0 }), x0 + 0.02 + k * (sec - 0.04) / 7, 0.025, 0), mat: 'metal' });
  }
  const xo = -L / 2 + (open + 0.5) * sec, yel = srgb(0xd9b21c), amber = srgb(0xe2860e);
  // the two housings, fallen in, tipped (their lower halves in the channel, below the ground: hidden)
  for (const [dx, dz, ry, rz, k] of [[-0.07, -0.06, 0.4, 1.2, 0.9], [0.09, 0.07, -0.9, 1.45, 0.75]]) {
    const h = paint(boxG(0.13, 0.19, 0.08), yel.clone().multiplyScalar(k), r, { jitter: 0.05, dirt: 0.5, dirtH: 0.2 });
    out.push({ geo: at(h, xo + dx, -0.03, dz, ry, 0, rz), mat: 'plastic' });
  }
  // (2026-11-26, the author: "improve the lighting to make them illuminate rather than flat chips that blink on and off") the
  // working lamp keeps most of its lens: a cracked amber Fresnel dome (a wedge broken out), tipped on its side out of the hole,
  // lit from inside by the LED (material 'lenslit': its emissive set each frame in load()); the light it throws (a halo at the
  // lens and a pool on the gratings) is drawn in load() from `glow`. The shards: thin amber flakes, fewer, not dots
  const lx = xo + 0.02, ly = 0.085, lz = -0.03, lens = new THREE.SphereGeometry(0.085, 20, 8, 0.6, Math.PI * 2 - 1.15, 0, 0.75).scale(1, 0.45, 1);
  out.push({ geo: at(paint(lens, srgb(0xf0a020), r, { jitter: 0.03, dirt: 0 }), lx, ly, lz, 0.5, 0, -1.25), mat: 'lenslit' });
  out.push({ geo: at(paint(new THREE.CylinderGeometry(0.088, 0.09, 0.03, 20, 1, true), yel.clone().multiplyScalar(0.8), r, { dirt: 0.3 }), lx - 0.012, ly - 0.004, lz, 0.5, 0, -1.25), mat: 'plastic' });   // its bezel
  // THE SHARDS (third try, 2026-11-27, the author: "the drain light fragments dont read as broken light pieces but as crackers";
  // IMG_9090): the smashed lenses lie as a HEAP of thin, curved, see-through amber slivers in the open section, spilling onto
  // the next grating, many on edge, the lens's concentric rings in them; two big half-lens pieces with their rims. Each sliver
  // a jagged 3-5 point outline, long and narrow, bent as a piece of the dome; its uv a different patch of the ring texture.
  // The pieces nearest the LED are lit with each flash ('lenslit'); the rest are 'shard' (transparent, the rings as colour)
  const sliver = (len, wid) => {
    const n = 3 + Math.floor(r() * 3), pts = [];
    for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2 + (r() - 0.5) * 0.8, rr = 0.55 + r() * 0.45; pts.push(new THREE.Vector2(Math.cos(a) * len * rr / 2, Math.sin(a) * wid * rr / 2)); }
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts)), P = g.attributes.position, U = g.attributes.uv, ox = r() * 2, oy = r() * 2, bend = 2 + r() * 3;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i); P.setZ(i, -bend * (x * x + y * y)); U.setXY(i, ox + x * 4, oy + y * 4); }
    g.computeVertexNormals();
    return g;
  };
  const heap = (k) => {   // a point in the heap: centred on the hole, spilling toward the +x grating; higher in the middle
    const gx = (r() + r() + r() - 1.5) * 0.17 + (r() < 0.4 ? sec * 0.6 : 0), gz = (r() + r() + r() - 1.5) * 0.12, d2 = (gx * gx) / 0.03 + (gz * gz) / 0.02;
    return [xo + gx, 0.04 + 0.09 * Math.exp(-d2) + r() * 0.02, gz];
  };
  const amberS = srgb(0xf0a030);
  for (let k = 0; k < 130; k++) {
    const [x, y, z] = heap(k), len = 0.04 + r() * 0.08, wid = len * (0.25 + r() * 0.35);
    const lit = Math.hypot(x - lx, z - lz) < 0.16;
    const g = at(sliver(len, wid).rotateX(-Math.PI / 2), 0, 0, 0, r() * 6.3, (r() - 0.5) * 2.2, (r() - 0.5) * 1.6);   // on edge, tilted, any turn
    out.push({ geo: at(paint(g, amberS.clone().multiplyScalar(0.75 + r() * 0.45), r, { jitter: 0.06, dirt: 0 }), x, y, z), mat: lit ? 'lenslit' : 'shard' });
  }
  for (const [dx, dz, a0, sw] of [[0.09, 0.08, 0.3, 2.2], [-0.12, -0.07, 2.4, 1.6]]) {   // two half-lens pieces, rims on
    const hl = new THREE.SphereGeometry(0.085, 18, 6, a0, sw, 0, 0.8).scale(1, 0.4, 1);
    out.push({ geo: at(paint(hl, amber.clone().multiplyScalar(0.9), r, { jitter: 0.04, dirt: 0 }), xo + dx, 0.06, dz, r() * 6.3, 0.9 + r() * 0.5, 0.3), mat: 'shard' });
  }
  out.push({ geo: at(paint(boxG(0.11, 0.008, 0.07), srgb(0x1c2230), r, { dirt: 0 }), xo - 0.02, 0.035, 0.1, 0.5, 0.25), mat: 'glass' });   // the solar cell
  for (let k = 0; k < 3; k++) {   // loose wires, white and red
    const a = new THREE.Vector3(xo + (r() - 0.5) * 0.2, 0.02, (r() - 0.5) * 0.2), b = a.clone().add(new THREE.Vector3((r() - 0.5) * 0.3, 0.04, (r() - 0.5) * 0.3));
    out.push({ geo: paint(pole(a, b, 0.003, 4), k ? srgb(0xd8d6cf) : srgb(0xa5261c), r, { dirt: 0 }), mat: 'plastic' });
  }
  // (2026-11-26, the author: "remove grass from the drain": the dry stems are gone)
  // the LED that still works, inside the lens
  out.push({ geo: at(new THREE.SphereGeometry(0.012, 10, 6).toNonIndexed(), lx, ly - 0.01, lz), mat: 'blink' });
  return { parts: out, solids: [], drape: true, glow: [{ x: lx, y: ly - 0.01, z: lz }] };
};
// STEEL SHEET PILES (2026-11-26; IMG_5748 at Long Valley, IMG_4869/4877 on the Sheung Yue): Larssen U-section piles, ~0.6 m wide,
// ~0.22 m deep, ~6 m long, rusted all over, nested in two columns on three timber bearers; their ends staggered
const PILE = [[-0.3, 0], [-0.25, 0], [-0.13, 0.21], [0.13, 0.21], [0.25, 0], [0.3, 0]];
function pileGeo(L, t = 0.012) {
  const s = new THREE.Shape(); s.moveTo(PILE[0][0], PILE[0][1]);
  for (const [x, y] of PILE.slice(1)) s.lineTo(x, y);
  for (const [x, y] of PILE.slice().reverse()) s.lineTo(x + (Math.abs(x) > 0.2 && Math.abs(x) < 0.29 ? -Math.sign(x) * t : 0), y + t);
  const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
  return g.rotateY(-Math.PI / 2).translate(L / 2, 0, 0);   // along x, centred; the section across z (its width) and y
}
K.sheet_piles = (o, r) => {
  const out = [], L = o.L || 6.0, rows = o.rows || 5, rust = srgb(0x7a3f1f);
  for (const x of [-L * 0.37, 0, L * 0.37]) out.push({ geo: at(paint(boxG(0.14, 0.12, 1.5), srgb(0x6b5a44), r, { dirt: 0.3, dirtH: 0.12 }), x + (r() - 0.5) * 0.3, 0, 0, (r() - 0.5) * 0.1), mat: 'wood' });   // the timber bearers
  for (const zc of [-0.31, 0.31]) for (let k = 0; k < rows - (zc > 0 ? 1 : 0); k++) {
    const len = L * (0.92 + r() * 0.12);
    out.push({ geo: at(paint(pileGeo(len), rust.clone().multiplyScalar(0.75 + r() * 0.4), r, { jitter: 0.08, dirt: 0.2, dirtH: 0.3 }), (r() - 0.5) * 0.4, 0.12 + k * 0.055, zc), mat: 'metal' });
  }
  return { parts: out, solids: [{ pts: [[-L / 2 - 0.2, -0.75], [L / 2 + 0.2, -0.75], [L / 2 + 0.2, 0.75], [-L / 2 - 0.2, 0.75]], h: 0.12 + rows * 0.055 + 0.22 }] };
};
// THE NOISE BARRIER BANNER (IMG_4945, 4946): a white PVC banner tied by its eyelets to the hoarding's face, sagging a little
// between the ties; its print (tools/make_edgestops_decals.py) to the walk (-z). Hung on the hoarding (no solid of its own)
K.noise_banner = (o, r) => {
  const out = [], W = o.W || 3.6, H = o.H || 0.9, y0 = o.y0 ?? 1.2, g = new THREE.PlaneGeometry(W, H, 24, 6).rotateY(Math.PI);
  const p = g.attributes.position, ties = [-W / 2, -W / 6, W / 6, W / 2];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), d = Math.min(...ties.map((t) => Math.abs(x - t))), top = (y + H / 2) / H;
    p.setY(i, y + H / 2 + y0 - 0.035 * Math.sin(Math.PI * Math.min(1, d / (W / 6))) * top);   // sag between the ties
    p.setZ(i, -0.06 - 0.012 * Math.sin(x * 5.3 + r() * 0.2) * (1 - top * 0.5));   // a slight ripple
  }
  g.computeVertexNormals();
  out.push({ geo: paint(g, srgb(0xffffff), r, { jitter: 0, dirt: 0.15, dirtH: 0.5, y0 }), mat: 'banner' });
  for (const t of ties) for (const y of [y0 + H - 0.03, y0 + 0.03]) out.push({ geo: at(paint(boxG(0.01, 0.05, 0.02), srgb(0x111111), r, { dirt: 0 }), t * 0.985, y - 0.025, -0.05), mat: 'rough' });   // the cable ties
  return { parts: out, solids: [] };
};
// THE COMMUNAL REFUSE BIN (IMG_5721, 5722, Ho Sheung Heung's village road): a 660-litre bin, charcoal plastic, ~1.26 x 0.78 x
// 1.1 m on four castors, a hinged lid (o.ajar: lifted on a bag), side lugs; the collecting department's lettering on its front
// (material 'fehd'). Its front (-z) to the walk
K.bin660 = (o, r) => {
  // (2026-11-26, the author: "something looks off where the black garbage bins ... are": in the low sun their sides and tops
  // read near white, the plastic's sheen on a near-black body; now a matt HDPE material of their own, 'binplastic', a weak
  // specular, the body a little lighter; the bag on the open one a lumpy black bag, not a grey dome)
  const out = [], W = 1.26, D = 0.78, H = 1.08, c = srgb(0x3b3f3f).multiplyScalar(0.85 + r() * 0.25);
  const body = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) { const top = p.getY(i) > 0, k = top ? 1 : 0.88; p.setXYZ(i, p.getX(i) * W * k, p.getY(i) * (H - 0.2) + (H - 0.2) / 2 + 0.17, p.getZ(i) * D * k); }
  body.computeVertexNormals();
  out.push({ geo: paint(body, c, r, { jitter: 0.03, dirt: 0.45, dirtH: 0.5 }), mat: 'binplastic' });
  for (const t of [0.35, 0.62]) out.push({ geo: at(paint(boxG(W * (0.88 + 0.12 * t) + 0.02, 0.03, D * (0.88 + 0.12 * t) + 0.02), c.clone().multiplyScalar(0.9), r, { dirt: 0.2 }), 0, 0.17 + (H - 0.2) * t, 0), mat: 'binplastic' });   // moulded ribs
  out.push({ geo: at(paint(boxG(W + 0.06, 0.05, D + 0.06), c.clone().multiplyScalar(0.92), r, { dirt: 0.1 }), 0, H - 0.06, 0), mat: 'binplastic' });   // the rim
  const lid = paint(boxG(W + 0.04, 0.05, D + 0.1).translate(0, 0, -(D + 0.1) / 2), c.clone().multiplyScalar(0.95), r, { dirt: 0.05 });   // hinged at its back (+z)
  out.push({ geo: at(lid, 0, H - 0.01, (D + 0.1) / 2, 0, o.ajar ? 0.28 : 0), mat: 'binplastic' });
  if (o.ajar) {   // a full black bag holding the lid up: lumpy, creased, its knot showing at the front
    const g0 = new THREE.IcosahedronGeometry(0.3, 3); g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
    const g = mergeVertices(g0), p = g.attributes.position, ph = r() * 9;
    for (let k = 0; k < p.count; k++) { const x0 = p.getX(k), y = p.getY(k), z0 = p.getZ(k), lump = 1 + 0.1 * Math.sin(x0 * 13 + ph) * Math.sin(z0 * 11 + y * 7) + 0.06 * Math.sin(y * 21 + x0 * 5);
      p.setXYZ(k, x0 * lump * 1.25, y * lump * 0.6, z0 * lump); }
    g.computeVertexNormals();
    out.push({ geo: at(paint(g, srgb(0x0a0a0a), r, { jitter: 0.04, dirt: 0 }), (r() - 0.5) * 0.25, H - 0.04, 0.02), mat: 'bag' });
    out.push({ geo: at(paint(new THREE.SphereGeometry(0.035, 8, 6).scale(1, 0.8, 1), srgb(0x0a0a0a), r, { dirt: 0 }), 0.1, H + 0.06, -0.22), mat: 'bag' });
  }
  for (const sx of [-1, 1]) {
    out.push({ geo: at(paint(boxG(0.05, 0.08, 0.5), c.clone().multiplyScalar(0.9), r, { dirt: 0.1 }), sx * (W / 2 + 0.03), H - 0.3, 0), mat: 'binplastic' });   // lugs
    for (const sz of [-1, 1]) {   // castors: a fork, a black wheel
      out.push({ geo: at(paint(boxG(0.06, 0.08, 0.06), srgb(0x4a4a48), r, { dirt: 0.2 }), sx * (W / 2 - 0.1), 0.1, sz * (D / 2 - 0.1)), mat: 'metal' });
      out.push({ geo: at(paint(new THREE.CylinderGeometry(0.065, 0.065, 0.045, 12).rotateX(Math.PI / 2), srgb(0x161616), r, { dirt: 0 }), sx * (W / 2 - 0.1), 0.065, sz * (D / 2 - 0.1), r() * 3), mat: 'rough' });
    }
  }
  out.push({ geo: at(paint(new THREE.PlaneGeometry(0.6, 0.375).rotateX(0.03).rotateY(Math.PI), srgb(0xffffff), r, { jitter: 0, dirt: 0 }), (r() - 0.5) * 0.1, 0.66, -(D * 0.94) / 2 - 0.006), mat: 'fehd' });
  return { parts: out, solids: [{ pts: [[-W / 2 - 0.05, -D / 2 - 0.05], [W / 2 + 0.05, -D / 2 - 0.05], [W / 2 + 0.05, D / 2 + 0.05], [-W / 2 - 0.05, D / 2 + 0.05]], h: H }] };
};
// A HEAP OF SCAFFOLD BAMBOO (IMG_5721, 5722, 9043): weathered poles 3-5.5 m long, 5-8 cm across, open cut ends, stacked loose
// in a low mound along x (o.L long, o.D deep), a few crossing askew; a crushed carton and green cuttings at one end
// (2026-11-26, the author: "something looks off where the ... bamboo stack" is: the poles read as brown planks fanned over the
// path's edge) now a tight heap, the poles near parallel (a few askew), round (8 sides), weathered grey-khaki, the nodes ringed
// darker and a little proud every ~0.4 m (a pole of its own, bamboo_pole), the heap lower
function bambooPole(a, b, rad, r) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length(), ys = [0], nodes = [];
  for (let y = 0.15 + r() * 0.3; y < L - 0.05; y += 0.33 + r() * 0.12) { nodes.push(y); ys.push(y - 0.012, y, y + 0.012); }
  ys.push(L);
  const pts = [];   // a lathe profile: radius at each y (the nodes proud)
  for (const y of ys) pts.push(new THREE.Vector2(rad * (nodes.includes(y) ? 1.1 : 1), y));
  const g = new THREE.LatheGeometry(pts, 8).toNonIndexed();
  g.computeVertexNormals();
  const P = g.attributes.position, col = new Float32Array(P.count * 3), c0 = srgb(r() < 0.5 ? 0x9d9272 : 0x8a7f62).multiplyScalar(0.8 + r() * 0.35), c = new THREE.Color();
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), nd = nodes.some((n) => Math.abs(n - y) < 0.006);
    c.copy(c0).multiplyScalar((nd ? 0.55 : 1) * (0.9 + 0.2 * vnoise(y * 1.7, i % 8)));
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(P.count * 2), 2));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate(a.x, a.y, a.z);
}
K.bamboo_heap = (o, r) => {
  const out = [], L = o.L || 4.4, D = o.D || 1.1, n = o.n || 70;
  for (let i = 0; i < n; i++) {
    const len = 3 + r() * 2.5, rad = 0.022 + r() * 0.012, z = (r() - 0.5) * D, prof = 1 - (2 * z / D) ** 2;
    const y = rad + r() * 0.38 * prof, xc = (r() - 0.5) * (L - len) * 0.6, skew = (r() < 0.08 ? 0.18 : 0.025) * (r() - 0.5);
    const a = new THREE.Vector3(xc - len / 2, y + (r() - 0.5) * 0.03, z - Math.sin(skew) * len / 2), b = new THREE.Vector3(xc + len / 2, y + (r() - 0.5) * 0.03, z + Math.sin(skew) * len / 2);
    out.push({ geo: bambooPole(a, b, rad, r), mat: 'bamboo' });
  }
  out.push({ geo: at(paint(boxG(0.55, 0.32, 0.4), srgb(0x9a7a52), r, { jitter: 0.08, dirt: 0.3 }), -L / 2 + 0.2, 0, -D / 2 - 0.1, 0.4, 0, 0.12), mat: 'rough' });   // the carton
  // (2026-11-26: the green cuttings, low-poly lumps that read as rocks, taken out)
  return { parts: out, solids: [{ pts: [[-L / 2 - 0.3, -D / 2 - 0.1], [L / 2 + 0.3, -D / 2 - 0.1], [L / 2 + 0.3, D / 2 + 0.1], [-L / 2 - 0.3, D / 2 + 0.1]], h: 0.7 }] };
};
// THE GUARD CABIN (IMG_4938, Yin Kong works, and IMG_4950/4951's site cabins): a blue steel cabin ~2.4 x 1.6 x 2.5 m on
// concrete blocks, a roof cap with a little overhang, a window band toward the road (-z) and on its ends, a door on its -x end,
// a solar flood lamp on a pole on its roof; no name, no stickers
K.guard_cabin = (o, r) => {
  const out = [], W = 2.4, D = 1.6, H = 2.45, z0 = 0.15, blue = srgb(0x2a63a8).multiplyScalar(0.8 + r() * 0.15), frame = srgb(0xd8d8d2);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.push({ geo: at(paint(boxG(0.3, z0, 0.3), srgb(0x8d8a82), r, { dirt: 0.3, dirtH: 0.1 }), x * (W / 2 - 0.2), 0, z * (D / 2 - 0.2)), mat: 'rough' });
  out.push({ geo: at(paint(boxG(W, H, D), blue, r, { jitter: 0.03, dirt: 0.4, dirtH: 0.6 }), 0, z0, 0), mat: 'painted' });
  out.push({ geo: at(paint(boxG(W + 0.16, 0.1, D + 0.16), frame.clone().multiplyScalar(0.85), r, { dirt: 0.1 }), 0, z0 + H, 0), mat: 'painted' });   // the roof cap
  for (const zz of [z0 + 0.04, z0 + H - 0.04]) out.push({ geo: at(paint(boxG(W + 0.02, 0.06, D + 0.02), frame, r, { dirt: 0.3 }), 0, zz - 0.03, 0), mat: 'painted' });
  const win = (x, z, w, ry) => {
    out.push({ geo: at(paint(new THREE.BoxGeometry(w + 0.08, 0.98, 0.03), frame, r, { dirt: 0.1 }), x, z0 + 1.55, z, ry), mat: 'painted' });
    out.push({ geo: at(paint(new THREE.BoxGeometry(w, 0.9, 0.035), srgb(0x1a2228), r, { jitter: 0.02, dirt: 0 }), x, z0 + 1.55, z, ry), mat: 'glass' });
    out.push({ geo: at(paint(new THREE.BoxGeometry(0.03, 0.9, 0.04), frame, r, { dirt: 0 }), x, z0 + 1.55, z, ry), mat: 'painted' });
  };
  win(0.15, -D / 2 - 0.01, 1.7, 0);                 // the window band toward the road
  win(W / 2 + 0.01, 0, 1.0, Math.PI / 2);            // and on its +x end
  out.push({ geo: at(paint(new THREE.BoxGeometry(0.04, 2.0, 0.85), blue.clone().multiplyScalar(0.85), r, { dirt: 0.4, dirtH: 0.5 }), -W / 2 - 0.02, z0 + 1.0, 0.1), mat: 'painted' });   // the door
  out.push({ geo: at(paint(new THREE.BoxGeometry(0.06, 0.04, 0.12), srgb(0x9a9a96), r, { dirt: 0 }), -W / 2 - 0.05, z0 + 1.0, -0.22), mat: 'metal' });   // its handle
  out.push({ geo: at(paint(boxG(0.7, 0.04, 0.5), srgb(0x2b2b2b), r, { dirt: 0 }), 0.5, z0 + 0.8, -D / 2 - 0.3), mat: 'rough' });   // the step
  const pTop = z0 + H + 0.1;
  out.push({ geo: paint(pole(new THREE.Vector3(-0.8, pTop, 0.4), new THREE.Vector3(-0.8, pTop + 1.1, 0.4), 0.03, 8), srgb(0x9a9a96), r, { dirt: 0.1 }), mat: 'metal' });
  out.push({ geo: at(paint(new THREE.BoxGeometry(0.55, 0.03, 0.4), srgb(0x1c2230), r, { dirt: 0 }), -0.8, pTop + 1.15, 0.4, 0, 0.5), mat: 'glass' });   // the solar panel
  out.push({ geo: at(paint(new THREE.BoxGeometry(0.22, 0.14, 0.08), srgb(0x2b2b2b), r, { dirt: 0 }), -0.8, pTop + 0.9, 0.3, 0, 0.3), mat: 'plastic' });   // the flood lamp
  return { parts: out, solids: [{ pts: [[-W / 2 - 0.1, -D / 2 - 0.1], [W / 2 + 0.1, -D / 2 - 0.1], [W / 2 + 0.1, D / 2 + 0.1], [-W / 2 - 0.1, D / 2 + 0.1]], h: H + z0 }] };
};

// ---- THINGS LEANED ON A WALL (2026-11-26, the author: "add the 5720 junk pile in the lane too ... add the windows, old doors,
// corrugated sheets leaned against either our containers or houses where we lack props in the yards"; IMG_5720, Ho Sheung
// Heung: old aluminium sliding windows, glass panes, doors and white-painted corrugated sheets stacked against a squatter hut).
// One piece per item: its origin ON THE WALL'S FOOT LINE, the wall behind (+z), the walk in front (-z). The layout
// (tools/stl_edgestops_layout.py) gives each piece its size, lean (o.tilt, rad), layer (o.layer: 0 against the wall, then each
// in front of the last) and finish, so the runtime and the Blender build (make_edgestops_stl.py) draw the same thing.
// lean(g, H, o): g built upright (x across, y 0..H, its thickness about z 0) -> leaned back on the wall (or the piece behind)
function lean(g, H, o, t = 0.04) {
  const th = o.tilt ?? 0.2, zTop = -(0.02 + (o.layer || 0) * 0.075) - t / 2;
  g.rotateX(th).translate(0, 0, zTop - H * Math.sin(th));
  if (o.yaw) g.rotateY(THREE.MathUtils.degToRad(o.yaw));
  return g;
}
// an old aluminium sliding window: its outer frame and two sashes (one behind the other), clear or frosted panes, a pane gone
K.lean_window = (o, r) => {
  const W = o.W || 1.1, H = o.H || 1.4, fc = srgb({ silver: 0xb4b7b6, white: 0xe0ded5, bronze: 0x4b3d30 }[o.frame || 'silver']), mat = o.frame === 'white' ? 'painted' : 'alu';
  const parts = [], fw = 0.045, fd = 0.06, sw = W / 2 + 0.02, sh = H - 2 * fw + 0.01;
  const add = (g, m, c) => parts.push({ geo: paint(g, c, r, { jitter: 0.04, dirt: 0.35, dirtH: 0.3 }), mat: m });
  add(boxG(W, fw, fd), mat, fc); add(boxG(W, fw, fd).translate(0, H - fw, 0), mat, fc);
  for (const s of [-1, 1]) add(boxG(fw, H, fd).translate(s * (W - fw) / 2, 0, 0), mat, fc);
  (o.glass || ['clear', 'clear']).forEach((gl, i) => {
    const xs = (i ? 1 : -1) * (W / 4 - 0.01), zs = (i ? 1 : -1) * 0.013, y0 = fw - 0.005, sf = 0.035, c = fc.clone().multiplyScalar(0.92 + r() * 0.1);
    add(boxG(sw, sf, 0.028).translate(xs, y0, zs), mat, c); add(boxG(sw, sf, 0.028).translate(xs, y0 + sh - sf, zs), mat, c);
    for (const s of [-1, 1]) add(boxG(sf, sh, 0.028).translate(xs + s * (sw - sf) / 2, y0, zs), mat, c);
    if (gl !== 'none') parts.push({ geo: paint(boxG(sw - 2 * sf + 0.01, sh - 2 * sf + 0.01, 0.005).translate(xs, y0 + sf - 0.005, zs), srgb(0xffffff), r, { jitter: 0, dirt: 0 }), mat: gl === 'frosted' ? 'frosted' : 'pane' });
  });
  for (const p of parts) lean(p.geo, H, o, fd);
  return { parts };
};
// an old door: timber, four raised panels (or flush), its paint faded and peeling to the grey wood, a knob, two hinges
K.lean_door = (o, r) => {
  const W = o.W || 0.8, H = o.H || 2.0, T = 0.038, paintC = srgb(o.colour ?? 0x5b7a62), wood = srgb(0x8a7a62), ph = r() * 30, peel = o.peel ?? 0.45;
  const slab = new THREE.BoxGeometry(W, H, T, 10, 24, 1).translate(0, H / 2, 0).toNonIndexed(), P = slab.attributes.position, col = new Float32Array(P.count * 3), c = new THREE.Color();
  slab.computeVertexNormals();
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), n = 0.6 * vnoise(x * 6 + ph, y * 2.2) + 0.4 * vnoise(x * 17 - ph, y * 9);
    const bare = THREE.MathUtils.smoothstep(n + (1 - y / H) * 0.25 * peel, 1 - peel * 0.55, 1.08 - peel * 0.55);
    c.copy(paintC).lerp(wood, bare).multiplyScalar(0.92 + 0.12 * vnoise(x * 3 - ph, y * 0.8)).multiplyScalar(1 - 0.35 * Math.max(0, 0.25 - y) * 4);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  slab.setAttribute('color', new THREE.BufferAttribute(col, 3));
  slab.deleteAttribute('uv'); slab.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(P.count * 2), 2));
  const parts = [{ geo: slab, mat: 'painted' }];
  if ((o.style || 'panel') === 'panel') for (const [px, py] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) for (const sz of [-1, 1]) {
    const pw = W * 0.34, phh = H * (py ? 0.4 : 0.3), yy = py ? H * 0.47 : H * 0.1;
    parts.push({ geo: paint(boxG(pw, phh, 0.012).translate(px * W * 0.215, yy, sz * (T / 2 + 0.004)), paintC.clone().lerp(wood, peel * 0.5 * r()).multiplyScalar(0.95), r, { jitter: 0.06, dirt: 0.2, dirtH: 0.5 }), mat: 'painted' });
  }
  parts.push({ geo: paint(new THREE.SphereGeometry(0.028, 10, 6).translate(W / 2 - 0.07, H * 0.48, -T / 2 - 0.03), srgb(0x8c7a52), r, { dirt: 0 }), mat: 'alu' });   // the knob
  for (const y of [0.25, H - 0.3]) parts.push({ geo: paint(boxG(0.03, 0.1, T + 0.01).translate(-W / 2 - 0.01, y, 0), srgb(0x4a4640), r, { dirt: 0 }), mat: 'alu' });   // hinges
  for (const p of parts) lean(p.geo, H, o, T);
  return { parts };
};
// a loose glass pane, frameless, greenish at its edges
K.lean_glass = (o, r) => {
  const W = o.W || 1.0, H = o.H || 1.6, parts = [{ geo: paint(boxG(W, H, 0.006), srgb(0xffffff), r, { jitter: 0, dirt: 0 }), mat: o.frosted ? 'frosted' : 'pane' }];
  lean(parts[0].geo, H, o, 0.006);
  return { parts };
};
// a corrugated sheet leaned on the wall: white-painted and streaked dark (IMG_5720's hut is clad in them), or rusted, or dull zinc
K.lean_sheet = (o, r) => {
  const W = o.W || 0.86, H = o.H || 2.0, nu = 22;
  const g = new THREE.PlaneGeometry(W, H, nu, 8).translate(0, H / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.018 * Math.sin(p.getX(i) / 0.076 * Math.PI * 2) + 0.015 * Math.sin(p.getY(i) * 1.7 + r() * 0.2));
  g.computeVertexNormals();
  const pg = g.toNonIndexed(), q = pg.attributes.position, col = new Float32Array(q.count * 3), c = new THREE.Color(), ph = r() * 20;
  const fin = o.finish || 'white', base = srgb({ white: 0xcdc9bd, rust: 0x7a4a2c, zinc: 0x8d8f8a }[fin]), rust = srgb(0x6e3f24), dark = srgb(0x3a3430);
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i);
    const streak = Math.pow(vnoise(x * 11 + ph, y * 0.5), 3) * (0.4 + 0.6 * (1 - y / H)), rr = Math.max(0, vnoise(x * 3 + ph, y * 2.3) - 0.55) * 2 * (fin === 'zinc' ? 0.8 : 0.4);
    c.copy(base).lerp(dark, Math.min(0.85, streak * (fin === 'white' ? 2.2 : 0.6))).lerp(rust, Math.min(1, rr + (fin === 'rust' ? 0.3 : 0))).lerp(dark, Math.max(0, 0.35 - y) * 1.2);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  lean(pg, H, o, 0.04);
  return { parts: [{ geo: pg, mat: 'metal' }] };
};
// a 200-litre plastic drum, blue, its two rolling hoops, the bungs on its top, a pale label
K.drum = (o, r) => {
  const c = srgb(o.colour ?? 0x2a56a0).multiplyScalar(0.85 + r() * 0.2), parts = [];
  parts.push({ geo: paint(cyl(0.285, 0.29, 0.9, 20), c, r, { jitter: 0.02, dirt: 0.4, dirtH: 0.3 }), mat: 'plastic' });
  for (const y of [0.3, 0.6]) parts.push({ geo: paint(new THREE.TorusGeometry(0.29, 0.012, 6, 24).rotateX(Math.PI / 2).translate(0, y, 0), c.clone().multiplyScalar(0.95), r, { dirt: 0.2 }), mat: 'plastic' });
  for (const x of [-0.15, 0.16]) parts.push({ geo: paint(cyl(0.03, 0.03, 0.02, 10).translate(x, 0.9, 0.05), c.clone().multiplyScalar(0.8), r, { dirt: 0 }), mat: 'plastic' });
  parts.push({ geo: paint(new THREE.CylinderGeometry(0.292, 0.292, 0.22, 20, 1, true, -0.5, 1.0).translate(0, 0.52, 0), srgb(0xe6e2d6), r, { jitter: 0.03, dirt: 0.1 }), mat: 'painted' });   // the label
  return { parts, solids: [{ pts: Array.from({ length: 8 }, (_, k) => [Math.cos(k * 0.785) * 0.3, Math.sin(k * 0.785) * 0.3]), h: 0.92 }] };
};
// a crushed carton: a box sagging in on itself, a flap loose
K.carton = (o, r) => {
  const g = new THREE.BoxGeometry(o.W || 0.55, 0.3, o.D || 0.42, 4, 2, 4).translate(0, 0.15, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + (r() - 0.5) * 0.03, y * (0.55 + 0.45 * Math.abs(x) / 0.3) * (0.8 + r() * 0.25), z + (r() - 0.5) * 0.03); }
  g.computeVertexNormals();
  const k = srgb(0xa07c52).multiplyScalar(0.85 + r() * 0.2);
  return { parts: [{ geo: paint(g, k, r, { jitter: 0.12, dirt: 0.4, dirtH: 0.15 }), mat: 'rough' },
    { geo: at(paint(boxG(0.5, 0.004, 0.25), k.clone().multiplyScalar(0.9), r, { dirt: 0.3 }), 0.05, 0.12, -0.3, 0.3, 0.5, 0), mat: 'rough' }] };
};

// a rounded box (soft furniture: cushions, arms, a mattress): a subdivided box whose corners are pushed round, radius rad
function roundBox(w, h, d, rad, seg = 4) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3();
  const hx = w / 2 - rad, hy = h / 2 - rad, hz = d / 2 - rad;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(THREE.MathUtils.clamp(v.x, -hx, hx), THREE.MathUtils.clamp(v.y, -hy, hy), THREE.MathUtils.clamp(v.z, -hz, hz));
    const dlt = v.clone().sub(c); if (dlt.lengthSq() > 1e-9) dlt.setLength(rad);
    p.setXYZ(i, c.x + dlt.x, c.y + dlt.y, c.z + dlt.z);
  }
  g.computeVertexNormals();
  return g.translate(0, h / 2, 0);
}

// SITE HOARDING (polish pass, 2026-11-25): separate painted steel panels, each ribbed and a little dented, a seam between
// them, a steel post at each joint, a channel rail along the back at two thirds, bolts through it, dirt and splash at the foot
// (the hoard material's own grime); faded paint, each panel its own; no logo, no text
K.hoarding = (o, r) => {
  const W = 1.2, H = o.h || 2.4, base = srgb(0xa7b0a2).multiplyScalar(0.86 + r() * 0.16), out = [];
  const nu = 10, nv = 14, g = new THREE.PlaneGeometry(W - 0.02, H, nu, nv).translate(0, H / 2 + 0.04, 0);
  const p = g.attributes.position, dents = Array.from({ length: 2 + Math.floor(r() * 3) }, () => [(r() - 0.5) * W * 0.8, 0.2 + r() * (H - 0.5), 0.12 + r() * 0.2, 0.012 + r() * 0.02]);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i); let z = 0;
    for (const [dx, dy, rr, dd] of dents) { const q = Math.hypot(x - dx, y - dy) / rr; if (q < 1) z += dd * (1 - q * q); }
    z += 0.006 * Math.sin((x + W / 2) / W * Math.PI * 8) * Math.sin(y * 1.3);   // the sheet's waviness
    p.setZ(i, z);
  }
  g.computeVertexNormals();
  out.push({ geo: paint(g, base, r, { jitter: 0.015, dirt: 0.25, dirtH: 0.5 }), mat: 'hoard' });
  out.push({ geo: paint(new THREE.PlaneGeometry(W - 0.02, H).rotateY(Math.PI).translate(0, H / 2 + 0.04, 0.012), base.clone().multiplyScalar(0.8), r, { dirt: 0.3, dirtH: 0.5 }), mat: 'hoard' });
  for (let i = 0; i < 4; i++) out.push({ geo: paint(boxG(0.045, H - 0.08, 0.022).translate(-W / 2 + 0.15 + i * 0.3, 0.08, -0.012), base.clone().multiplyScalar(0.97), r, { dirt: 0.3, dirtH: 0.6 }), mat: 'hoard' });   // the ribs
  const steel = srgb(0x545a58);
  out.push({ geo: paint(boxG(0.07, H + 0.12, 0.07).translate(W / 2, -0.06, 0.05), steel, r, { dirt: 0.35, dirtH: 0.5 }), mat: 'painted' });   // the post at the joint
  const ry = H * 0.66;
  out.push({ geo: paint(boxG(W + 0.04, 0.08, 0.04).translate(0, ry, 0.045), steel.clone().multiplyScalar(1.1), r, { dirt: 0 }), mat: 'painted' });   // the rail
  for (const bx of [-W / 2 + 0.12, W / 2 - 0.12]) out.push({ geo: paint(cyl(0.012, 0.012, 0.02, 6).rotateX(Math.PI / 2).translate(bx, ry + 0.04, -0.004), srgb(0x3b3e3c), r, { dirt: 0 }), mat: 'painted' });   // the bolts' heads
  out.push({ geo: paint(pole(new THREE.Vector3(W / 2, H * 0.72, 0.09), new THREE.Vector3(W / 2 - 0.05, 0, 1.15), 0.025), steel, r, { dirt: 0.3 }), mat: 'painted' });   // the strut
  out.push({ geo: paint(boxG(0.32, 0.16, 0.32).translate(W / 2 - 0.05, 0, 1.15), srgb(0x8d8a82), r, { dirt: 0.25 }), mat: 'rough' });   // its ballast block
  return { parts: out, solids: [{ pts: [[-W / 2, -0.04], [W / 2, -0.04], [W / 2, 0.12], [-W / 2, 0.12]], h: H }] };
};

// TIMBER PALLET (polish pass): seven top boards with gaps, three stringers on nine blocks, three bottom boards; each board its
// own weathered tone, the grain from the wood material
function pallet(r) {
  const out = [], tone = () => srgb(0x8b7356).multiplyScalar(0.7 + r() * 0.35);
  for (let i = 0; i < 7; i++) out.push(paint(boxG(1.2, 0.02, 0.1).translate(0, 0.124, -0.45 + i * 0.15), tone(), r, { jitter: 0.08, dirt: 0.1 }));
  for (const z of [-0.45, 0, 0.45]) {
    out.push(paint(boxG(1.2, 0.022, 0.1).translate(0, 0.102, z), tone(), r, { jitter: 0.08, dirt: 0.2 }));
    for (const x of [-0.53, 0, 0.53]) out.push(paint(boxG(0.13, 0.078, 0.1).translate(x, 0.022, z), tone().multiplyScalar(0.85), r, { jitter: 0.08, dirt: 0.35, dirtH: 0.1 }));
    out.push(paint(boxG(1.2, 0.02, 0.1).translate(0, 0.002, z), tone().multiplyScalar(0.8), r, { jitter: 0.08, dirt: 0.5, dirtH: 0.05 }));
  }
  return out.map((geo) => ({ geo, mat: 'wood' }));
}

// AN EMPTY PLASTIC BOTTLE CRATE (polish pass): slotted walls and floor (the crate material's slot pattern, cut by its alpha),
// a hand hole in each end, a rim round the top, four stacking feet; sun-faded colour; empty, or a few bottles, or a lid on top
const CRATE_C = [0x24508a, 0x3f6a4c, 0xa8862a, 0x2a4660, 0x434a3c];   // dull blue, grey-green, faded yellow, slate, a dark olive grey (a pale grey read as blue-white in the sun) (no candy colours)
function crate(r, c, x, y, z, ry, fill) {
  const L = 0.6, H = 0.31, D = 0.4, out = [];
  const wall = (w, along, off, rot) => { const g = new THREE.PlaneGeometry(w, H - 0.03).translate(0, (H - 0.03) / 2 + 0.015, 0); g.rotateY(rot); g.translate(...(along ? [0, 0, off] : [off, 0, 0])); return g; };
  const walls = [wall(L, true, D / 2, 0), wall(L, true, -D / 2, Math.PI), wall(D, false, L / 2, Math.PI / 2), wall(D, false, -L / 2, -Math.PI / 2)];
  // the end walls' uv: a hand hole in the slot texture's upper band (uv x 0.5..1); the long sides use the left half (slots only)
  walls.forEach((g, i) => { const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (i < 2 ? 0 : 0.5) + uv.getX(k) * 0.5); });
  const floor = new THREE.PlaneGeometry(L - 0.02, D - 0.02).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
  { const uv = floor.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * 0.5); }
  for (const g of [...walls, floor]) out.push({ geo: at(paint(g, c, r, { jitter: 0.02, dirt: 0.15, dirtH: 0.3 }), x, y, z, ry), mat: 'crate' });
  const rim = c.clone().multiplyScalar(0.92);
  for (const [w, d, ox, oz] of [[L + 0.012, 0.022, 0, D / 2], [L + 0.012, 0.022, 0, -D / 2], [0.022, D, L / 2, 0], [0.022, D, -L / 2, 0]])
    out.push({ geo: at(paint(boxG(w, 0.028, d).translate(ox, H - 0.028, oz), rim, r, { jitter: 0.03, dirt: 0 }), x, y, z, ry), mat: 'plastic' });
  for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
    out.push({ geo: at(paint(boxG(0.06, 0.018, 0.06).translate(ox * (L / 2 - 0.04), 0, oz * (D / 2 - 0.04)), rim.clone().multiplyScalar(0.8), r, { dirt: 0.3, dirtH: 0.02 }), x, y, z, ry), mat: 'plastic' });
  if (fill === 'bottles') {   // a few empty brown sauce bottles left standing in it
    const glass = srgb(0x2e1d10);
    for (let i = 0; i < 12; i++) { if (r() < 0.35) continue; const bx = -L / 2 + 0.06 + (i % 6) * 0.096, bz = i < 6 ? -0.09 : 0.09;
      const b = new THREE.LatheGeometry([[0, 0], [0.032, 0], [0.034, 0.02], [0.034, 0.2], [0.02, 0.25], [0.012, 0.28], [0.012, 0.3], [0, 0.3]].map(([a, h]) => new THREE.Vector2(a, h)), 8);
      out.push({ geo: at(paint(b, glass, r, { jitter: 0.1, dirt: 0 }).translate(bx, 0.02, bz), x, y, z, ry), mat: 'glass' }); }
  } else if (fill === 'lid') out.push({ geo: at(paint(boxG(L + 0.01, 0.02, D + 0.01).translate(0, H, 0), c.clone().multiplyScalar(0.95), r, { dirt: 0 }), x, y, z, ry + (r() - 0.5) * 0.2), mat: 'plastic' });
  return out;
}
K.pallet_crates = (o, r) => {
  const out = pallet(r), base = CRATE_C[Math.floor(r() * CRATE_C.length)], layers = o.layers || 3;
  for (let l = 0; l < layers; l++) {
    const turn = l % 2 ? Math.PI / 2 : 0;
    const slots = turn ? [[-0.3, -0.21], [-0.3, 0.21], [0.3, -0.21], [0.3, 0.21]].map(([a, b]) => [b, a]) : [[-0.3, -0.21], [0.3, -0.21], [-0.3, 0.21], [0.3, 0.21]];
    slots.forEach(([sx, sz]) => {
      if (l === layers - 1 && r() < 0.3) return;   // the top layer short of one or two
      const c = srgb(r() < 0.12 ? CRATE_C[Math.floor(r() * CRATE_C.length)] : base).multiplyScalar(0.82 + r() * 0.22);
      const fill = l === layers - 1 ? (r() < 0.3 ? 'bottles' : r() < 0.25 ? 'lid' : null) : null;
      out.push(...crate(r, c, sx + (r() - 0.5) * 0.04, 0.146 + l * 0.31, sz + (r() - 0.5) * 0.04, turn + (r() - 0.5) * 0.08, fill));
    });
  }
  return { parts: out };
};

// SAUCE JARS, UPTURNED to drain (polish pass): stoneware ~0.72 m, a rolled rim, a short neck, a high shoulder, a full belly
// and a flat unglazed foot (now on top, dusty); a matt dark-brown glaze with runs and a chip or two (the glaze material's
// own texture); one or two upright with a wooden lid
function jarGeo(up) {
  const prof = [[0.0, 0], [0.165, 0], [0.175, 0.012], [0.2, 0.05], [0.245, 0.14], [0.272, 0.26], [0.282, 0.38], [0.27, 0.47], [0.235, 0.55], [0.18, 0.62],
    [0.14, 0.655], [0.128, 0.675], [0.132, 0.69], [0.152, 0.7], [0.155, 0.715], [0.14, 0.722], [0.122, 0.715], [0.118, 0.69], [0.0, 0.69]];
  const pts = prof.map(([x, y]) => new THREE.Vector2(x, up ? y : 0.722 - y));
  if (!up) pts.reverse();
  return new THREE.LatheGeometry(pts, 20);
}
K.jars = (o, r) => {
  const n = o.n || 4, out = [], placed = [];
  for (let i = 0; i < n * 4 && placed.length < n; i++) {
    const x = (r() - 0.5) * 1.1, z = (r() - 0.5) * 0.45;
    if (placed.some(([a, b]) => Math.hypot(a - x, b - z) < 0.6)) continue;
    placed.push([x, z]);
    const up = r() < 0.2, g = jarGeo(up), P = g.attributes.position, col = new Float32Array(P.count * 3);
    const glaze = srgb(0x3a2618).multiplyScalar(0.85 + r() * 0.35), biscuit = srgb(0x9a7b5c), dust = srgb(0xb9ad98), ph = r() * 9;
    const c = new THREE.Color();
    for (let k = 0; k < P.count; k++) {   // the foot unglazed (biscuit), dust on the upturned foot, the glaze a little uneven
      const y = P.getY(k), hf = up ? y : 0.722 - y;   // height from the foot
      c.copy(glaze).multiplyScalar(0.9 + 0.2 * Math.sin(Math.atan2(P.getZ(k), P.getX(k)) * 5 + ph));
      if (hf < 0.06) c.lerp(biscuit, 0.85);
      if (!up && hf < 0.12) c.lerp(dust, 0.35 * (1 - hf / 0.12));
      col.set([c.r, c.g, c.b], k * 3);
    }
    const ng = g.toNonIndexed(); const idx = g.index.array, cc = new Float32Array(idx.length * 3);
    for (let k = 0; k < idx.length; k++) cc.set(col.subarray(idx[k] * 3, idx[k] * 3 + 3), k * 3);
    ng.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    out.push({ geo: at(ng, x, 0, z, r() * 6.28, (r() - 0.5) * 0.04), mat: 'glaze' });
    if (up) out.push({ geo: at(paint(cyl(0.17, 0.165, 0.035, 18), srgb(0x6d5a44), r, { dirt: 0 }), x, 0.722, z, r() * 6), mat: 'wood' });
  }
  return { parts: out, solids: placed.map(([x, z]) => ({ pts: Array.from({ length: 8 }, (_, k) => [x + Math.cos(k * 0.785) * 0.28, z + Math.sin(k * 0.785) * 0.28]), h: 0.72 })) };
};

// A SPARE VAT of the yard's own kind (2026-11-26, the layout agent; the author on the Y1 yard's west strip: "maybe more vats
// upside down or right side up?"): the scene's vat (vat_jar_stl, 0.95 m across, 0.8 m) and its coated conical lid
// (srp_vat_hat_lo0, 1.16 m), as lathes of their measured profiles. o.pose: 'down' (upturned on its rim), 'up_lid' (upright,
// its lid on a little askew), 'lid_lean' (a lid alone, leaning back on its brim), 'lid_stack' (o.n lids nested, 7.5 cm
// apart). The bake has the scene's real vats here instead (tools/blender/stl_realism_pass.py area r3_layout, spare_vats, from
// stl_edgestops_placed.json): this runtime one is drawn only until a bake has the cluster's es_ node. Tier inferred
const VAT_P = [[0.0, 0], [0.235, 0], [0.25, 0.033], [0.33, 0.167], [0.42, 0.367], [0.468, 0.533], [0.475, 0.6], [0.455, 0.7], [0.435, 0.733], [0.455, 0.767], [0.46, 0.8], [0.40, 0.8], [0.40, 0.74], [0.0, 0.74]];
const LID_P = [[0.0, 0.06], [0.5, 0.06], [0.566, 0], [0.579, 0.02], [0.55, 0.041], [0.524, 0.061], [0.524, 0.082], [0.352, 0.224], [0.175, 0.387], [0.015, 0.489], [0.0, 0.49]];
function vatGeo(down, r) {
  const pts = VAT_P.map(([x, y]) => new THREE.Vector2(x, down ? 0.8 - y : y));
  if (down) pts.reverse();
  const g = new THREE.LatheGeometry(pts, 24).toNonIndexed(), P = g.attributes.position, col = new Float32Array(P.count * 3);
  const glaze = srgb(0x2b1a11).multiplyScalar(0.85 + r() * 0.3), foot = srgb(0x7d6450), salt = srgb(0xb8b2a4), c = new THREE.Color(), ph = r() * 9;
  for (let k = 0; k < P.count; k++) {
    const y = P.getY(k), hf = down ? 0.8 - y : y;   // height from its foot
    c.copy(glaze).multiplyScalar(0.9 + 0.15 * Math.sin(Math.atan2(P.getZ(k), P.getX(k)) * 4 + ph));
    if (hf < 0.04) c.lerp(foot, 0.8);
    if (hf > 0.62 && hf < 0.74) c.lerp(salt, 0.25 * (0.5 + 0.5 * Math.sin(Math.atan2(P.getZ(k), P.getX(k)) * 7 + ph)));   // salt bloom under the rim
    col.set([c.r, c.g, c.b], k * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function lidGeo(r) {
  const g = new THREE.LatheGeometry(LID_P.map(([x, y]) => new THREE.Vector2(x, y)), 24).toNonIndexed(), P = g.attributes.position, col = new Float32Array(P.count * 3);
  const coat = srgb(0x1f1c19).multiplyScalar(0.9 + r() * 0.3), hoop = srgb(0xb3a78c), c = new THREE.Color();
  for (let k = 0; k < P.count; k++) { const y = P.getY(k); c.copy(y < 0.07 && Math.hypot(P.getX(k), P.getZ(k)) > 0.5 ? hoop : coat); col.set([c.r, c.g, c.b], k * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
K.spare_vat = (o, r) => {
  const pose = o.pose || 'down', out = [], circ = (R, h) => [{ pts: Array.from({ length: 10 }, (_, k) => [Math.cos(k * 0.628) * R, Math.sin(k * 0.628) * R]), h }];
  if (pose === 'down' || pose === 'up_lid') {
    out.push({ geo: at(vatGeo(pose === 'down', r), 0, 0, 0, r() * 6.28, (r() - 0.5) * 0.03), mat: 'glaze' });
    if (pose === 'up_lid') out.push({ geo: at(lidGeo(r), (r() - 0.5) * 0.06, 0.716, (r() - 0.5) * 0.06, r() * 6.28, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08), mat: 'rough' });
    return { parts: out, solids: circ(pose === 'down' ? 0.48 : 0.55, pose === 'down' ? 0.8 : 1.2) };
  }
  if (pose === 'lid_lean') {   // stood on its brim, leaning back (+z) ~65 deg from flat, the brim's foot at the origin
    const g = lidGeo(r).rotateX(-(1.05 + r() * 0.2)); g.computeBoundingBox();
    g.translate(0, -g.boundingBox.min.y, -g.boundingBox.min.z - 0.05);
    out.push({ geo: g, mat: 'rough' });
    return { parts: out };
  }
  const n = o.n || 3;   // lid_stack
  for (let i = 0; i < n; i++) out.push({ geo: at(lidGeo(r), (r() - 0.5) * 0.05, i * 0.075, (r() - 0.5) * 0.05, r() * 6.28, (r() - 0.5) * 0.04), mat: 'rough' });
  return { parts: out, solids: circ(0.58, 0.49 + n * 0.075) };
};

// A STACK UNDER A ROPED TARP: a lumpy box (1.4 x ~1.1 x 1.1), the skirt flaring at the foot; blue, green or the striped
// red-white-blue woven sheet; two ropes over it
K.tarp_stack = (o, r) => {
  const W = 1.35 + r() * 0.15, D = 1.0 + r() * 0.15, H = 0.95 + r() * 0.3;
  const g = new THREE.BoxGeometry(W, H, D, 8, 5, 6).translate(0, H / 2, 0);
  const p = g.attributes.position, ph = r() * 10;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = y / H;
    const bump = 0.04 * Math.sin(x * 6.1 + ph) * Math.sin(z * 5.3 + ph * 0.7) + 0.03 * Math.sin(y * 9 + x * 3 + ph);
    const sag = t > 0.98 ? -0.06 * Math.cos(x / W * Math.PI) * Math.cos(z / D * Math.PI) : 0;
    const flare = 1 + 0.08 * Math.max(0, 0.25 - t) * 4;
    x = x * flare + Math.sign(x) * bump; z = z * flare + Math.sign(z) * bump; y = Math.max(0, y + sag + (t > 0.05 ? bump * 0.5 : 0));
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const cols = { blue: 0x1f3a5e, green: 0x34472e, stripes: 0x7d838e };
  const out = [{ geo: paint(g, srgb(cols[o.colour] || cols.blue).multiplyScalar(0.85 + r() * 0.2), r, { jitter: 0.05, dirt: 0.3, dirtH: 0.4 }), mat: o.colour === 'stripes' ? 'stripes' : 'tarp' }];
  for (const x of [-W * 0.25, W * 0.28]) {   // the ropes: over the top and down both sides
    const a = new THREE.Vector3(x, 0.05, -D / 2 - 0.05), b = new THREE.Vector3(x + 0.02, H - 0.02, -D / 2 + 0.05), c = new THREE.Vector3(x - 0.02, H - 0.02, D / 2 - 0.05), d = new THREE.Vector3(x, 0.05, D / 2 + 0.05);
    for (const [u, v] of [[a, b], [b, c], [c, d]]) out.push({ geo: paint(pole(u, v, 0.008, 4), srgb(0xc9b98a), r, { dirt: 0 }), mat: 'rough' });
  }
  return { parts: out };
};

// THE BAMBOO-POLE FENCE WITH GREEN NETTING: posts (o.posts, world E/N, made local by the caller), 2 rails, the netting
// sagging between posts, a tear here and there (o.torn: fractions along the fence)
K.bamboo_fence = (o, r, local) => {
  const P = local, H = o.h || 1.45, out = [], solids = [], bam = srgb(0xb3a272);
  const top = P.map(() => H - 0.12 + r() * 0.25), lean = P.map(() => [(r() - 0.5) * 0.1, (r() - 0.5) * 0.1]);
  P.forEach(([x, z], i) => out.push({ geo: paint(pole(new THREE.Vector3(x, -0.15, z), new THREE.Vector3(x + lean[i][0], top[i], z + lean[i][1]), 0.028 + r() * 0.01), bam.clone().multiplyScalar(0.8 + r() * 0.3), r, { dirt: 0.3, dirtH: 0.4 }), mat: 'rough' }));
  let along = 0; const total = P.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0);
  for (let i = 0; i + 1 < P.length; i++) {
    const [ax, az] = P[i], [bx, bz] = P[i + 1], L = Math.hypot(bx - ax, bz - az);
    for (const hh of [0.45, H - 0.15]) {   // the rails, lashed a little below each post's top
      const ya = Math.min(hh, top[i] - 0.05), yb = Math.min(hh, top[i + 1] - 0.05);
      out.push({ geo: paint(pole(new THREE.Vector3(ax - (bx - ax) / L * 0.15, ya, az - (bz - az) / L * 0.15), new THREE.Vector3(bx + (bx - ax) / L * 0.15, yb, bz + (bz - az) / L * 0.15), 0.02), bam, r, { dirt: 0.1 }), mat: 'rough' });
    }
    // the net: a grid between the posts, sagging in the middle, its foot on the ground, a tear (a gap at the top) if asked
    const nu = Math.max(2, Math.round(L / 0.4)), nv = 4, net = [];
    const tornHere = (o.torn || []).some((f) => f * total >= along && f * total < along + L);
    for (let u = 0; u <= nu; u++) for (let v = 0; v <= nv; v++) {
      const t = u / nu, s = v / nv, sag = Math.sin(t * Math.PI) * (0.1 + 0.06 * s), y = 0.02 + s * (Math.min(top[i], top[i + 1]) - 0.1) - sag * s;
      net.push(ax + (bx - ax) * t, tornHere && s > 0.7 && t > 0.35 && t < 0.7 ? y - 0.35 * Math.sin((t - 0.35) / 0.35 * Math.PI) : y, az + (bz - az) * t + 0.03 * Math.sin(t * 9 + v));
    }
    const idx = [];
    for (let u = 0; u < nu; u++) for (let v = 0; v < nv; v++) { const a = u * (nv + 1) + v, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(net, 3)); ng.setIndex(idx);
    const uv = []; for (let u = 0; u <= nu; u++) for (let v = 0; v <= nv; v++) uv.push(u / nu * L, v / nv * H); ng.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    ng.computeVertexNormals();
    const ngNI = ng.toNonIndexed(); ngNI.setAttribute('uv', ngNI.attributes.uv);
    out.push({ geo: paint(ngNI, srgb(0x2f6b3a).multiplyScalar(0.8 + r() * 0.3), r, { jitter: 0.02, dirt: 0.3, dirtH: 0.4 }), mat: 'net' });
    // its solid: a thin slab post to post
    const nx = -(bz - az) / L * 0.08, nz = (bx - ax) / L * 0.08;
    solids.push({ pts: [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]], h: H });
    along += L;
  }
  return { parts: out, solids };
};

// OLD CORRUGATED IRON SHEETS, propped up and leaning back on a bamboo pole: 0.9 x ~1.8 m, rusted, the corrugation along
// its height
K.corrugated = (o, r) => {
  const W = 0.86, Hh = 1.2 + r() * 0.45, nu = 22, out = [];
  const g = new THREE.PlaneGeometry(W, Hh, nu, 6).translate(0, Hh / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.018 * Math.sin(p.getX(i) / 0.076 * Math.PI * 2) + 0.03 * Math.sin(p.getY(i) * 2.1 + r() * 0.2));
  g.computeVertexNormals();
  const tilt = -(0.1 + r() * 0.22);   // leaning back (toward its back, +z)
  g.rotateX(tilt).translate(0, 0, 0.05);
  const pg = g.toNonIndexed(), q = pg.attributes.position, col = new Float32Array(q.count * 3);
  // galvanised grey gone dull, rust coming through in patches (heavier toward the foot and on the oldest sheets)
  const zinc = srgb(0x8d8f8a), rust = srgb(0x6e3f24), dark = srgb(0x3e3328), old = 0.25 + r() * 0.6, ph = r() * 20;
  const c = new THREE.Color();
  for (let i = 0; i < q.count; i++) {
    const x = q.getX(i), y = q.getY(i);
    const n = 0.65 * vnoise(x * 3.1 + ph, y * 2.3) + 0.35 * vnoise(x * 9.7 - ph, y * 7.9 + ph);
    const rr = Math.min(1, Math.max(0, n * old * 1.6 + (1 - y / Hh) * 0.35 * old - 0.15));
    c.copy(zinc).lerp(rust, rr).lerp(dark, Math.max(0, 0.25 - y) * 1.2);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  pg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.push({ geo: pg, mat: 'metal' });
  out.push({ geo: paint(pole(new THREE.Vector3((r() - 0.5) * 0.4, -0.1, 0.45 + r() * 0.2), new THREE.Vector3((r() - 0.5) * 0.3, Hh * 0.85, 0.1), 0.025), srgb(0xb3a272), r, { dirt: 0.2 }), mat: 'rough' });
  return { parts: out, solids: [{ pts: [[-W / 2, -0.04], [W / 2, -0.04], [W / 2, 0.5], [-W / 2, 0.5]], h: Hh * 0.95 }] };
};

// A SOFA LEFT BEHIND (polish pass): soft rounded parts (a base, a back, two arms, two seat and two back cushions), the seat
// sagging, a cushion askew, short dark feet; worn upholstery (the fabric material: a weave and a sheen, not plywood)
K.sofa = (o, r) => {
  const c = srgb(o.colour === 'olive' ? 0x55583f : 0x5f4334).multiplyScalar(0.85 + r() * 0.2), out = [];
  const add = (g, k = 1) => out.push({ geo: paint(g, c.clone().multiplyScalar(k), r, { jitter: 0.03, dirt: 0.3, dirtH: 0.25 }), mat: 'fabric' });
  add(roundBox(1.85, 0.3, 0.85, 0.06, 5).translate(0, 0.08, 0), 0.9);   // the base
  add(roundBox(1.75, 0.5, 0.22, 0.09, 5).translate(0, 0.36, 0.31));     // the back
  for (const s of [-1, 1]) add(roundBox(0.2, 0.36, 0.86, 0.08, 5).translate(s * 0.83, 0.3, 0), 0.95);   // the arms
  for (const s of [-1, 1]) {   // the seat cushions, sagging in the middle; one shoved askew
    const g = roundBox(0.72, 0.15, 0.62, 0.06, 6), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); if (P.getY(i) > 0.1) P.setY(i, P.getY(i) - 0.035 * Math.cos(x / 0.72 * Math.PI) * Math.cos(z / 0.62 * Math.PI)); }
    g.computeVertexNormals();
    add(at(g, s * 0.37 + (r() - 0.5) * 0.06, 0.38, -0.07, (r() - 0.5) * 0.12, s > 0 && r() < 0.5 ? 0.12 : 0, 0), 1.05);
    add(at(roundBox(0.7, 0.42, 0.16, 0.07, 5), s * 0.37, 0.48, 0.2, 0, -0.18, 0), 1.02);   // the back cushions, leaning
  }
  for (const s of [-1, 1]) for (const z of [-0.36, 0.36]) out.push({ geo: paint(boxG(0.05, 0.08, 0.05).translate(s * 0.84, 0, z), srgb(0x2a2420), r, { dirt: 0 }), mat: 'rough' });
  return { parts: out };
};

// A MATTRESS ON ITS SIDE (polish pass): a soft rounded slab, quilted (tufted dimples on a grid), sagging and bowed as it leans
// back against the shrubs; pale ticking stripes and stains (the ticking material), a fabric sheen
K.mattress = (o, r) => {
  const g = roundBox(1.9, 0.2, 1.2, 0.07, 1), P0 = null;
  const q = new THREE.BoxGeometry(1.9, 0.2, 1.2, 24, 2, 16), P = q.attributes.position;
  for (let i = 0; i < P.count; i++) {
    let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const ex = Math.max(0, Math.abs(x) - 0.88) / 0.07, ez = Math.max(0, Math.abs(z) - 0.53) / 0.07;   // round the edges
    y *= 1 - 0.35 * Math.min(1, Math.hypot(ex, ez)) ** 2;
    const tu = Math.cos(x / 0.19 * Math.PI) * Math.cos(z / 0.2 * Math.PI);   // the tufts
    if (Math.abs(y) > 0.05) y -= Math.sign(y) * 0.012 * Math.max(0, tu) ** 4;
    P.setXYZ(i, x, y, z);
  }
  q.computeVertexNormals();
  q.translate(0, 0.6, 0);
  q.rotateX(Math.PI / 2);   // on its long side: the 1.2 m across stands up, the 0.2 m thickness faces out
  const Q = q.attributes.position;
  for (let i = 0; i < Q.count; i++) { const x = Q.getX(i), y = Q.getY(i); Q.setZ(i, Q.getZ(i) + 0.05 * Math.sin((y / 1.2) * Math.PI) * (1 - Math.abs(x) / 1.2)); }   // bowed
  q.computeVertexNormals();
  q.translate(0, 0.6, 0).rotateX(-(0.18 + r() * 0.12)).translate(0, 0, 0.1);
  void g; void P0;
  return { parts: [{ geo: paint(q, srgb(0xd2cbb8).multiplyScalar(0.8 + r() * 0.12), r, { jitter: 0.02, dirt: 0.4, dirtH: 0.45 }), mat: 'ticking' }],
    solids: [{ pts: [[-0.95, -0.05], [0.95, -0.05], [0.95, 0.45], [-0.95, 0.45]], h: 1.15 }] };
};

// BAGGED RUBBISH (polish pass): black bin bags, full and lumpy, creased, each tied off in a knot with two ears; shinier plastic
K.bags = (o, r) => {
  const n = o.n || 3, out = [], solid = [];
  for (let i = 0; i < n; i++) {
    const R = 0.26 + r() * 0.08, g0 = new THREE.IcosahedronGeometry(R, 3); g0.deleteAttribute('normal'); g0.deleteAttribute('uv');
    const g = mergeVertices(g0), p = g.attributes.position, ph = r() * 9;
    for (let k = 0; k < p.count; k++) {
      const x0 = p.getX(k), y = p.getY(k), z0 = p.getZ(k);
      const lump = 1 + 0.08 * Math.sin(x0 * 13 + ph) * Math.sin(z0 * 11 + y * 7) + 0.05 * Math.sin(y * 21 + x0 * 5);
      const crease = 1 - 0.035 * Math.pow(Math.abs(Math.sin(Math.atan2(z0, x0) * 7 + y * 6 + ph)), 12);   // the folds
      const neck = y > R * 0.55 ? 1 - 0.55 * (y - R * 0.55) / (R * 0.45) : 1;   // gathered to the knot
      p.setXYZ(k, x0 * lump * crease * neck, (y > 0 ? y * 1.18 : y * 0.62), z0 * lump * crease * neck);
    }
    g.computeVertexNormals();
    const x = (i - (n - 1) / 2) * 0.42 + (r() - 0.5) * 0.15, z = (r() - 0.5) * 0.3, yy = R * 0.6 + (i === n - 1 && n > 2 && r() < 0.5 ? 0.24 : 0), rot = r() * 6;
    out.push({ geo: at(paint(g, srgb(0x141414), r, { jitter: 0.04, dirt: 0 }), x, yy, z, rot), mat: 'bag' });
    const knotY = yy + R * 1.18;
    out.push({ geo: at(paint(new THREE.SphereGeometry(0.035, 8, 6), srgb(0x161616), r, { dirt: 0 }), x, knotY, z), mat: 'bag' });
    for (const s of [-1, 1]) out.push({ geo: at(paint(new THREE.ConeGeometry(0.03, 0.11, 6).rotateZ(s * 0.9), srgb(0x161616), r, { dirt: 0 }), x + s * 0.04, knotY + 0.04, z, rot), mat: 'bag' });   // the ears
    solid.push([x, z, R]);
  }
  return { parts: out, solids: solid.map(([x, z, R]) => ({ pts: Array.from({ length: 8 }, (_, k) => [x + Math.cos(k * 0.785) * R, z + Math.sin(k * 0.785) * R]), h: 0.55 })) };
};

// A 240-LITRE WHEELIE BIN (polish pass): a tapered body (wider at the top), a top rim, a lid with an overhang hinged at the back
// and a little open, the handle bar along the back, the axle and two wheels at the back's foot, a lip at the front
K.bin = (o, r) => {
  const c = srgb(0x2d4836).multiplyScalar(0.85 + r() * 0.2), out = [], H = 0.98;
  const body = new THREE.BoxGeometry(0.58, H, 0.72, 2, 4, 2).translate(0, H / 2 + 0.04, 0), P = body.attributes.position;
  for (let i = 0; i < P.count; i++) { const t = (P.getY(i) - 0.04) / H, k = 0.86 + 0.14 * t; P.setX(i, P.getX(i) * k); P.setZ(i, P.getZ(i) * k); }
  body.computeVertexNormals();
  out.push({ geo: paint(body, c, r, { jitter: 0.02, dirt: 0.35, dirtH: 0.4 }), mat: 'plastic' });
  out.push({ geo: paint(boxG(0.62, 0.035, 0.76).translate(0, H + 0.02, 0), c.clone().multiplyScalar(1.05), r, { dirt: 0 }), mat: 'plastic' });   // the rim
  const lid = boxG(0.64, 0.035, 0.8).translate(0, 0, -0.4);   // hinged at the back edge
  out.push({ geo: paint(lid.rotateX(0.14).translate(0, H + 0.06, 0.38), c.clone().multiplyScalar(0.95), r, { dirt: 0 }), mat: 'plastic' });
  out.push({ geo: paint(pole(new THREE.Vector3(-0.27, H - 0.02, 0.42), new THREE.Vector3(0.27, H - 0.02, 0.42), 0.018, 8), c.clone().multiplyScalar(0.8), r, { dirt: 0 }), mat: 'plastic' });   // the handle
  out.push({ geo: paint(pole(new THREE.Vector3(-0.31, 0.11, 0.33), new THREE.Vector3(0.31, 0.11, 0.33), 0.012, 6), srgb(0x5a5d5e), r, { dirt: 0 }), mat: 'painted' });   // the axle
  for (const s of [-1, 1]) {
    out.push({ geo: paint(cyl(0.1, 0.1, 0.05, 14).rotateZ(Math.PI / 2).translate(s * 0.31, 0.1, 0.33), srgb(0x1b1b1b), r, { dirt: 0 }), mat: 'rough' });
    out.push({ geo: paint(cyl(0.045, 0.045, 0.054, 10).rotateZ(Math.PI / 2).translate(s * 0.31, 0.1, 0.33), srgb(0x6a6d6e), r, { dirt: 0 }), mat: 'painted' });
  }
  out.push({ geo: paint(boxG(0.5, 0.05, 0.04).translate(0, 0.62, -0.38), c.clone().multiplyScalar(0.9), r, { dirt: 0 }), mat: 'plastic' });   // the front lip
  return { parts: out };
};

// A SACK TRUCK (hand truck) standing on its nose plate and wheels, the movers' kind: 1.15 m, two rails and a handle, a
// nose plate at the foot, two rubber tyres with grey hubs on an axle behind (2026-11-25: the 17 Nov bake's block-out trucks had
// flat black discs for wheels; these replace them at runtime)
K.hand_truck = (o, r) => {
  const out = [], steel = srgb(0x9aa0a4).multiplyScalar(0.9 + r() * 0.15), rubber = srgb(0x1e1e1e), hub = srgb(0x8a8d8f);
  const lean = 0.12, H = 1.15, Wd = 0.46;
  for (const sx of [-1, 1]) out.push({ geo: paint(pole(new THREE.Vector3(sx * Wd / 2, 0.06, 0.02), new THREE.Vector3(sx * Wd / 2 * 0.85, H, 0.02 + Math.sin(lean) * H), 0.014, 6), steel, r, { dirt: 0.2 }), mat: 'painted' });
  out.push({ geo: paint(pole(new THREE.Vector3(-Wd / 2 * 0.85, H, 0.02 + Math.sin(lean) * H), new THREE.Vector3(Wd / 2 * 0.85, H, 0.02 + Math.sin(lean) * H), 0.014, 6), steel, r, { dirt: 0 }), mat: 'painted' });
  for (const t of [0.35, 0.7]) out.push({ geo: paint(pole(new THREE.Vector3(-Wd / 2 * 0.93, H * t, 0.02 + Math.sin(lean) * H * t), new THREE.Vector3(Wd / 2 * 0.93, H * t, 0.02 + Math.sin(lean) * H * t), 0.009, 5), steel, r, { dirt: 0.1 }), mat: 'painted' });
  out.push({ geo: paint(boxG(Wd * 0.95, 0.012, 0.26).translate(0, 0, -0.13), steel.clone().multiplyScalar(0.85), r, { dirt: 0.4, dirtH: 0.05 }), mat: 'painted' });   // the nose plate
  const R = 0.125;
  for (const sx of [-1, 1]) {
    const tyre = new THREE.TorusGeometry(R - 0.03, 0.032, 8, 18).rotateY(Math.PI / 2).translate(sx * (Wd / 2 + 0.05), R, 0.12);
    out.push({ geo: paint(tyre, rubber, r, { jitter: 0.04, dirt: 0 }), mat: 'rough' });
    out.push({ geo: paint(cyl(0.06, 0.06, 0.05, 12).rotateZ(Math.PI / 2).translate(sx * (Wd / 2 + 0.05) - 0.025 * sx, R, 0.12), hub, r, { dirt: 0 }), mat: 'painted' });
  }
  out.push({ geo: paint(pole(new THREE.Vector3(-(Wd / 2 + 0.05), R, 0.12), new THREE.Vector3(Wd / 2 + 0.05, R, 0.12), 0.012, 6), steel, r, { dirt: 0 }), mat: 'painted' });   // the axle
  return { parts: out, solids: [{ pts: [[-0.32, -0.26], [0.32, -0.26], [0.32, 0.26], [-0.32, 0.26]], h: H }] };
};

// ---------- textures (own work, drawn at load) ----------
function canvasTex(w, h, draw, { repeat = null, colour = false } = {}) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (repeat) t.repeat.set(...repeat);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// the hull of [[x, z]...] (as propsolids.js)
function hull(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function prism(arr, h, y0, y1) {
  for (let i = 0; i < h.length; i++) {
    const [ax, az] = h[i], [bx, bz] = h[(i + 1) % h.length];
    arr.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az);
  }
  for (let i = 1; i + 1 < h.length; i++) arr.push(h[0][0], y1, h[0][1], h[i][0], y1, h[i][1], h[i + 1][0], y1, h[i + 1][1]);
}

export class EdgeStops {
  // scene: where they go; walker: the walk's Walker (its floor and collider); atmo: the atmosphere (clouds); url: the json
  constructor({ scene, walker, atmo = null, url, cfg = {} }) {
    Object.assign(this, { scene, walker, atmo, url, cfg });
    this.root = new THREE.Group(); this.root.name = 'edgestops';
    this.groups = []; this.log = {}; this.problems = [];
  }

  materials() {
    // a crate's walls (polish pass): white plastic (the vertex colour tints it), alpha-cut slots in rows; the right half of the
    // texture is an end wall with a hand hole over the slots; scuffs (darker streaks) here and there
    const slots = canvasTex(256, 128, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.fillStyle = '#e6e6e2'; x.fillRect(0, 0, w, h);
      const holes = (x0, cols, rows, wid, hei, gx, gy, top) => { for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { x.beginPath(); x.roundRect(x0 + i * gx, top + j * gy, wid, hei, 3); x.fill(); } };
      x.globalCompositeOperation = 'destination-out';
      holes(9, 9, 3, 5.5, 24, 13.4, 34, 15);                    // the long side: three rows of slots (narrow: wide ones let the pale
      holes(137, 7, 2, 6.5, 20, 16.5, 32, 51);                  //   walls behind show through); the end: two rows below...
      x.beginPath(); x.roundRect(160, 14, 72, 20, 10); x.fill(); // ...a hand hole above
      x.globalCompositeOperation = 'source-over';
      x.strokeStyle = 'rgba(80, 80, 75, 0.35)'; x.lineWidth = 1;
      for (let k = 0; k < 14; k++) { const sx = Math.random() * w, sy = Math.random() * h; x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + 6 + Math.random() * 18, sy + (Math.random() - 0.5) * 4); x.stroke(); }
    }, { colour: true });
    // timber grain (pallets, lids): pale streaks along the board, a knot or two
    const grain = canvasTex(128, 32, (x, w, h) => {
      x.fillStyle = '#d8cbb8'; x.fillRect(0, 0, w, h);
      for (let k = 0; k < 26; k++) { x.strokeStyle = `rgba(90, 70, 45, ${0.08 + Math.random() * 0.18})`; x.lineWidth = 0.6 + Math.random(); const y = Math.random() * h;
        x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 4, w * 0.7, y + (Math.random() - 0.5) * 4, w, y + (Math.random() - 0.5) * 3); x.stroke(); }
      x.fillStyle = 'rgba(70, 50, 30, 0.45)'; x.beginPath(); x.ellipse(w * 0.62, h * 0.45, 3, 2, 0, 0, 7); x.fill();
    }, { colour: true, repeat: [1, 1] });
    // the jars' glaze: runs down from the shoulder (lighter streaks), a chip or two showing the pale body, specks of dust
    const runs = canvasTex(256, 128, (x, w, h) => {
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
      for (let k = 0; k < 12; k++) { const sx = Math.random() * w, l = 20 + Math.random() * 60; const g = x.createLinearGradient(0, h * 0.25, 0, h * 0.25 + l);
        g.addColorStop(0, 'rgba(150, 120, 90, 0.2)'); g.addColorStop(1, 'rgba(150, 120, 90, 0)'); x.fillStyle = g; x.fillRect(sx, h * 0.25, 1.5 + Math.random() * 2.5, l); }
      for (let k = 0; k < 4; k++) { x.fillStyle = 'rgba(205, 180, 150, 0.9)'; x.beginPath(); x.ellipse(Math.random() * w, h * (0.1 + Math.random() * 0.8), 2 + Math.random() * 3, 1.5 + Math.random() * 2, Math.random() * 3, 0, 7); x.fill(); }
      for (let k = 0; k < 220; k++) { x.fillStyle = `rgba(200, 190, 170, ${0.15 + Math.random() * 0.3})`; x.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
    }, { colour: true });
    // painted steel's grime (the hoarding): dirt and splash at the foot, streaks from the rail, faded patches
    const grime = canvasTex(128, 256, (x, w, h) => {
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
      const g = x.createLinearGradient(0, h, 0, h * 0.78); g.addColorStop(0, 'rgba(95, 80, 60, 0.75)'); g.addColorStop(1, 'rgba(95, 80, 60, 0)'); x.fillStyle = g; x.fillRect(0, h * 0.78, w, h * 0.22);
      for (let k = 0; k < 90; k++) { x.fillStyle = `rgba(90, 75, 55, ${0.15 + Math.random() * 0.35})`; x.beginPath(); x.arc(Math.random() * w, h * (0.8 + Math.random() * 0.2), 0.8 + Math.random() * 2.2, 0, 7); x.fill(); }   // the splash
      for (let k = 0; k < 10; k++) { const sx = Math.random() * w, sy = h * (0.25 + Math.random() * 0.2); const gg = x.createLinearGradient(0, sy, 0, sy + 70); gg.addColorStop(0, 'rgba(120, 90, 60, 0.35)'); gg.addColorStop(1, 'rgba(120, 90, 60, 0)'); x.fillStyle = gg; x.fillRect(sx, sy, 2, 70); }   // rust streaks
      for (let k = 0; k < 6; k++) { x.fillStyle = 'rgba(255, 255, 250, 0.12)'; x.beginPath(); x.ellipse(Math.random() * w, Math.random() * h * 0.7, 10 + Math.random() * 25, 6 + Math.random() * 18, 0, 0, 7); x.fill(); }   // faded patches
    }, { colour: true });
    const netA = canvasTex(64, 64, (x, w, h) => {   // the green netting: a diamond mesh (alpha)
      x.clearRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 9;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(w, h); x.moveTo(w, 0); x.lineTo(0, h); x.stroke();
    }, { repeat: [1 / 0.06, 1 / 0.06] });
    const stripes = canvasTex(64, 64, (x, w, h) => {   // the red-white-blue woven sheet
      const c = ['#c9c9c9', '#b23a32', '#c9c9c9', '#2f4f8f'];
      for (let i = 0; i < 4; i++) { x.fillStyle = c[i]; x.fillRect(i * 16, 0, 16, h); }
      x.globalAlpha = 0.5; for (let i = 0; i < 4; i++) { x.fillStyle = c[(i + 1) % 4]; x.fillRect(0, i * 16, w, 8); }
    }, { repeat: [3, 3], colour: true });
    const ticking = canvasTex(128, 128, (x, w, h) => {   // a mattress's cover: pale ticking stripes, quilting tufts, a stain or two
      x.fillStyle = '#eeeae0'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#b9b4a8'; for (let i = 0; i < w; i += 8) x.fillRect(i, 0, 2, h);
      x.fillStyle = '#8f8a80'; for (let i = 6; i < w; i += 21) for (let j = 6; j < h; j += 21) x.fillRect(i, j, 3, 3);
      const g = x.createRadialGradient(80, 70, 4, 80, 70, 34); g.addColorStop(0, 'rgba(150,120,70,0.55)'); g.addColorStop(1, 'rgba(150,120,70,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    }, { colour: true });
    // the roadworks sign's face (2026-11-26): drawn here, a red board, a pale border, PEDESTRIANS, the arrow, 行人, some grime
    const signFace = (right) => canvasTex(512, 342, (x, w, h) => {
      x.fillStyle = '#efe9d8'; x.fillRect(0, 0, w, h); x.fillStyle = '#a8201c'; x.fillRect(10, 10, w - 20, h - 20);
      x.strokeStyle = '#efe0a8'; x.lineWidth = 4; x.strokeRect(22, 22, w - 44, h - 44);
      x.fillStyle = '#f2dc96'; x.textAlign = 'center'; x.font = 'bold 66px Arial, Helvetica, sans-serif'; x.fillText('PEDESTRIANS', w / 2, 110);
      x.save(); if (right) { x.translate(w, 0); x.scale(-1, 1); }   // (the arrow only: right-pointing for the sign_r face)
      x.beginPath(); x.moveTo(170, 175); x.lineTo(215, 150); x.lineTo(215, 166); x.lineTo(340, 166); x.lineTo(340, 184); x.lineTo(215, 184); x.lineTo(215, 200); x.closePath(); x.fill();
      x.restore();
      x.font = 'bold 84px "PingFang HK", "PingFang TC", "Hiragino Sans GB", "STHeiti", sans-serif'; x.fillText('行人', w / 2, 300);
      for (let k = 0; k < 160; k++) { x.fillStyle = `rgba(40, 30, 20, ${0.05 + Math.random() * 0.25})`; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 1 + Math.random() * 3); }
    }, { colour: true });
    const signTex = signFace(false), signTexR = signFace(true);
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o });
    const phys = (o) => new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0, ...o });
    // fabric (sofa, mattress): the soft props' own weave normal maps (game/assets/softprops/tex, CC0-derived) and a sheen
    const tl = new THREE.TextureLoader(), texBase = new URL('../softprops/tex/', this.url);
    const nmap = (f, rep) => { const t = tl.load(new URL(f, texBase).href); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 4; return t; };
    // the CEDD sticker and apology board (2026-11-26): own drawings, tools/make_edgestops_decals.py (game/assets/edgestops/tex)
    const decal = (f) => { const t = tl.load(new URL(`tex/${f}`, this.url).href); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    const M = {
      plastic: std({ roughness: 0.55 }),
      painted: std({ roughness: 0.7 }),
      rough: std({ roughness: 0.92 }),
      // the crates' plastic: a weaker specular (Physical specularIntensity) so a dark dull colour isn't washed by the sun's sheen
      crate: phys({ roughness: 0.7, specularIntensity: 0.35, map: slots, alphaTest: 0.5, side: THREE.DoubleSide }),
      wood: std({ roughness: 0.9, map: grain }),
      glass: std({ roughness: 0.25 }),
      glaze: std({ roughness: 0.5, map: runs }),   // matt-ish stoneware glaze, not a shiny egg (fewer, fainter runs: many read as wood grain)
      hoard: std({ roughness: 0.72, map: grime, side: THREE.DoubleSide }),
      tarp: std({ roughness: 0.7, side: THREE.DoubleSide }),
      stripes: std({ roughness: 0.75, map: stripes, side: THREE.DoubleSide }),
      net: std({ roughness: 0.9, alphaMap: netA, alphaTest: 0.5, side: THREE.DoubleSide, transparent: false }),
      metal: std({ roughness: 0.65, metalness: 0.25, side: THREE.DoubleSide }),
      fabric: phys({ roughness: 0.92, sheen: 0.7, sheenRoughness: 0.6, sheenColor: new THREE.Color(0.35, 0.33, 0.3), normalMap: nmap('melange_n.webp', 6), normalScale: new THREE.Vector2(0.6, 0.6) }),
      ticking: phys({ roughness: 0.9, map: ticking, sheen: 0.5, sheenRoughness: 0.7, sheenColor: new THREE.Color(0.4, 0.4, 0.38), normalMap: nmap('poplin_n.webp', 8), normalScale: new THREE.Vector2(0.4, 0.4) }),
      sign: std({ roughness: 0.75, map: signTex }),
      sign_r: std({ roughness: 0.75, map: signTexR }),
      cedd: std({ roughness: 0.6, map: decal('cedd_sticker.jpg'), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      cedd_board: std({ roughness: 0.55, map: decal('cedd_board.jpg') }),
      fehd: std({ roughness: 0.7, map: decal('fehd_bin.jpg'), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      banner: std({ roughness: 0.6, map: decal('noise_banner.jpg'), side: THREE.DoubleSide }),
      blink: new THREE.MeshBasicMaterial({ color: 0x000000 }),   // the drain's last working LED: its colour set each frame (load())
      // (2026-11-26) the drain's lens: amber plastic, lit from inside (emissive set each frame, a Fresnel ring texture); the shards
      // thin amber flakes, a little see-through
      lenslit: std({ roughness: 0.3, emissive: new THREE.Color(1, 0.45, 0.06), emissiveIntensity: 0, emissiveMap: canvasTex(128, 128, (x, w, h) => {
        const g = x.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#c8c8c8'); g.addColorStop(1, '#707070');
        x.fillStyle = g; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(0,0,0,0.25)'; x.lineWidth = 2;
        for (let k = 6; k < w / 2; k += 6) { x.beginPath(); x.arc(w / 2, h / 2, k, 0, 7); x.stroke(); }
      }), side: THREE.DoubleSide }),
      shard: phys({ roughness: 0.12, transparent: true, opacity: 0.85, specularIntensity: 1, side: THREE.DoubleSide, depthWrite: false, emissive: new THREE.Color(1.0, 0.42, 0.05), emissiveIntensity: 0.08,
        map: canvasTex(128, 128, (x, w, h) => {   // a Fresnel lens's look: concentric ridges, a band of small prisms, bright amber
          x.fillStyle = '#ffd27a'; x.fillRect(0, 0, w, h);
          for (let k = 2; k < 90; k += 3) { x.strokeStyle = k % 6 ? 'rgba(200,110,10,0.55)' : 'rgba(255,240,200,0.7)'; x.lineWidth = 1.2; x.beginPath(); x.arc(w * 0.3, h * 0.3, k, 0, 7); x.stroke(); }
          x.strokeStyle = 'rgba(170,80,0,0.35)'; for (let i = -h; i < w; i += 7) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.moveTo(i + h, 0); x.lineTo(i, h); x.stroke(); }
        }, { colour: true, repeat: [1, 1] }) }),
      // (2026-11-26) the bins: matt HDPE, a weak sheen (the plastic's read near white on their sunlit sides)
      binplastic: phys({ roughness: 0.78, specularIntensity: 0.25 }),
      bamboo: phys({ roughness: 0.6, specularIntensity: 0.4, side: THREE.DoubleSide }),
      // the leaned junk (2026-11-26): anodised aluminium frames; glass panes, clear and frosted (see-through: drawn over a bake too)
      alu: std({ roughness: 0.38, metalness: 0.7 }),
      pane: new THREE.MeshPhysicalMaterial({ color: 0x86a197, transparent: true, opacity: 0.2, roughness: 0.05, specularIntensity: 1, depthWrite: false, side: THREE.DoubleSide }),
      frosted: new THREE.MeshPhysicalMaterial({ color: 0xd4dbd6, transparent: true, opacity: 0.8, roughness: 0.55, depthWrite: false, side: THREE.DoubleSide }),
      bag: phys({ roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.35, sheen: 0.6, sheenRoughness: 0.45, sheenColor: new THREE.Color(0.22, 0.22, 0.23) }),   // a soft gloss and a sheen so the creases and the knot read in shade too
    };
    for (const m of Object.values(M)) m.envMapIntensity = 0;
    // the crates' slots are a hard cut-out (not atmosphere's foliage alpha-to-coverage, which made their walls part see-through)
    M.crate.userData.a2cSoft = true;
    // the boxes' uv: per face 0..1 is what BoxGeometry gives (the crate's slots fit a face)
    return M;
  }

  // the contact shade under a footprint: a soft dark quad grid draped on the ground (corners from the floor)
  contact(hullW, y0) {
    let cx = 0, cz = 0; for (const [x, z] of hullW) { cx += x; cz += z; } cx /= hullW.length; cz /= hullW.length;
    let r = 0; for (const [x, z] of hullW) r = Math.max(r, Math.hypot(x - cx, z - cz));
    // the hull's oriented box: the longest edge's direction
    let best = null;
    for (let i = 0; i < hullW.length; i++) {
      const a = hullW[i], b = hullW[(i + 1) % hullW.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-3) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, z] of hullW) { const u = (x - cx) * ux + (z - cz) * uz, v = -(x - cx) * uz + (z - cz) * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      if (!best || (u1 - u0) * (v1 - v0) < best.A) best = { A: (u1 - u0) * (v1 - v0), ux, uz, u0, u1, v0, v1 };
    }
    if (!best) return null;
    const pad = 0.22, n = 4, pos = [], uv = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const u = best.u0 - pad + (best.u1 - best.u0 + 2 * pad) * i / n, v = best.v0 - pad + (best.v1 - best.v0 + 2 * pad) * j / n;
      const x = cx + u * best.ux - v * best.uz, z = cz + u * best.uz + v * best.ux;
      const f = this.walker?.floorAt(x, y0 + 0.3, z);
      pos.push(x, (f && Math.abs(f.y - y0) < 0.6 ? f.y : y0) + 0.015, z); uv.push(i / n, j / n);
    }
    const idx = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    // the shade's strength across the quad: the texture is the footprint's box, soft at its edge (k: the pad's share)
    const ku = pad / (best.u1 - best.u0 + 2 * pad), kv = pad / (best.v1 - best.v0 + 2 * pad);
    g.userData.k = [ku, kv];
    return g.toNonIndexed();
  }

  async load() {
    const t0 = performance.now();
    const doc = await (await fetch(this.url, { cache: 'no-cache' })).json();   // (revalidated: the layout file changes without a new name)
    this.doc = doc;
    // AFTER A BAKE (2026-11-25, note_by: claude): tools/blender/make_edgestops_stl.py builds these clusters as real models with
    // photo PBR materials for the scene's bake (work/blender/stl_edgestops.blend, imported by tools/blender/stl_edgestops_import.py);
    // the scene's glb then has one node per cluster, named es_<cluster> (prompt_f_bake_stl.py keep_separate 'es_*'). A cluster
    // whose baked node is in the scene is not drawn here (its light, AO and contact shadows are baked) but keeps its solids and
    // its state switch; the baked node itself is never collided (the prisms are). Materials in cfg.baked_keep (default: the
    // netting, an alpha mesh the bake's atlas cannot carry) are still drawn. Until a bake has es_* nodes this is a no-op.
    // ?edgestopsbaked=0 (or cfg.use_baked: false) draws everything at runtime as before.
    this.baked = new Map(); this.placed = [];
    if (this.cfg.use_baked !== false && new URLSearchParams(location.search).get('edgestopsbaked') !== '0')
      this.scene.traverse((o) => { const m = /^es_(.+)$/.exec(o.name); if (m && !/^es_/.test(o.parent?.name || '')) this.baked.set(m[1], o); });
    for (const o of this.baked.values()) o.traverse((c) => { c.userData.noCollide = true; });
    // cfg.runtime_groups (2026-11-26): edges whose layout changed since the last bake: their baked nodes are hidden and the
    // runtime models drawn instead, until a re-bake carries the new ones (then the name comes out of the list)
    for (const pre of this.cfg.runtime_groups || []) for (const [k, o] of [...this.baked]) if (k.startsWith(pre)) { o.visible = false; this.baked.delete(k); }
    const bakedKeep = this.cfg.baked_keep || ['net'];
    const M = this.materials(); this.materials_ = M;
    const shadeTex = canvasTex(64, 64, (x, w, h) => {   // a soft box: dark inside, fading over its outer 30 %
      const img = x.createImageData(w, h);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const u = Math.min(i + 0.5, w - i - 0.5) / (w * 0.3), v = Math.min(j + 0.5, h - j - 0.5) / (h * 0.3);
        const a = Math.min(1, u) * Math.min(1, v), k = (j * w + i) * 4;
        img.data[k] = img.data[k + 1] = img.data[k + 2] = 0; img.data[k + 3] = Math.round(255 * a * a * (3 - 2 * a));
      }
      x.putImageData(img, 0, 0);
    });
    const shadeMat = new THREE.MeshBasicMaterial({ color: 0x000000, map: shadeTex, transparent: true, opacity: this.cfg.contact ?? 0.5, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    shadeMat.userData.edgeShade = true;
    const W = this.walker, solidTris = [], solidTrisA = [];   // (A: the groups shown only in state a, e.g. the Y1 line's stock)
    const counts = {}, glows = [];
    // each edge in clusters of up to ~5 m (a fence on its own): the people's shadow pass culls and sorts each by its centre
    const chunks = [];
    for (const G0 of doc.groups) {
      const parts = [];
      for (const it of G0.items) {
        if (it.posts) { parts.push([it]); continue; }
        const c = parts.find((p) => !p[0].posts && Math.hypot(p[0].E - it.E, p[0].N - it.N) < 5);
        if (c) c.push(it); else parts.push([it]);
      }
      parts.forEach((items, k) => chunks.push({ ...G0, name: `${G0.name}_${k}`, edge: G0.name, items }));
    }
    for (const G of chunks) {
      const byMat = new Map(), shades = [], bakedNode = this.baked.get(G.name);
      const grp = new THREE.Group(); grp.name = `edgestops_${G.name}`;
      const wc = new THREE.Vector3(); let nPieces = 0;
      for (const it of G.items) {
        const make = K[it.k];
        if (!make) { this.problems.push(`edgestops: no kind ${it.k}`); continue; }
        counts[it.k] = (counts[it.k] || 0) + 1;
        const r = rand(it.seed || 1);
        // its place: three's axes; the ground from the walk's floor near the group's height hint
        let x, z, rotY, local = null;
        if (it.posts) {   // a fence: its own local frame at its first post, the posts in it
          x = it.posts[0][0] - E0; z = N0 - it.posts[0][1]; rotY = 0;
          local = it.posts.map(([e, n]) => [e - E0 - x, (N0 - n) - z]);
        } else { x = it.E - E0; z = N0 - it.N; rotY = Math.PI / 2 - THREE.MathUtils.degToRad(it.b || 0); }
        const fy = (px, pz) => { const f = W?.floorAt(px, (G.y_hint ?? 10) + 0.5, pz); return f ? f.y : null; };
        const { parts, solids, drape, glow } = make(it, r, local);
        const Mx = new THREE.Matrix4().makeRotationY(rotY);
        // the footprint in world x/z, then the ground: the lowest floor under its corners (sunk a little)
        const fp = [];
        for (const pt of parts) { const g = pt.geo; g.computeBoundingBox(); const b = g.boundingBox; for (const [a, c] of [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]]) { const v = new THREE.Vector3(a, 0, c).applyMatrix4(Mx); fp.push([v.x + x, v.z + z]); } }
        const H = hull(fp);
        let y = Infinity;
        if (local) for (const [lx, lz] of local) { const f = fy(lx + x, lz + z); if (f !== null) y = Math.min(y, f); }
        else for (const [px, pz] of H.concat([[x, z]])) { const f = fy(px, pz); if (f !== null) y = Math.min(y, f); }
        if (!isFinite(y)) { y = G.y_hint ?? 10; this.problems.push(`edgestops: no ground under ${G.name} ${it.k} (E ${it.E ?? it.posts?.[0]?.[0]}): at its hint`); }
        y -= 0.02;
        let Mw = new THREE.Matrix4().makeTranslation(x, y, z).multiply(Mx);
        // a pose the scene file's own fix worked out (cfg.poses: { <item's was>: 16 numbers, three's column order, the kind's
        // local frame -> world }; 2026-12-04, note_by: claude; runtime patch stl-handtrucks-rest): the movers' sack trucks stood
        // at the lowest ground under their hull, 2 cm down, so the nose plate was under the ground (a frame on two wheels) and on
        // the slopes half the truck went in. tools/blender/stl_fix_wall_handtrucks_2026_12_04.py rests each on its tyres and
        // plate on the bake's ground (one moved off a 26 deg bank into the row) and writes these poses; the solids follow the pose
        const pose = it.was && this.cfg.poses?.[it.was];
        if (Array.isArray(pose) && pose.length === 16) {
          Mw = new THREE.Matrix4().fromArray(pose);
          x = pose[12]; y = pose[13]; z = pose[14]; rotY = Math.atan2(-pose[2], pose[0]); Mx.makeRotationY(rotY);
          this.posed = (this.posed || 0) + 1;
        }
        // drape (a flat kind): the ground's best-fit plane under its hull and centre (least squares), the offset from y at (x, z)
        let tilt = null;
        if (drape && W) {
          const S = []; for (const [px, pz] of H.concat([[x, z]])) { const f = fy(px, pz); if (f !== null && Math.abs(f - y) < 0.6) S.push([px - x, pz - z, f - 0.02 - y]); }
          if (S.length >= 3) {
            let a = 0, b = 0, c = 0, d = 0, e = 0, n0 = S.length, sy = 0, sxy = 0, szy = 0;
            for (const [u, v, w] of S) { a += u * u; b += u * v; c += v * v; d += u; e += v; sy += w; sxy += u * w; szy += v * w; }
            // solve [a b d; b c e; d e n0] [p q k] = [sxy szy sy]
            const A = [[a, b, d, sxy], [b, c, e, szy], [d, e, n0, sy]];
            for (let i = 0; i < 3; i++) { let m = i; for (let j = i + 1; j < 3; j++) if (Math.abs(A[j][i]) > Math.abs(A[m][i])) m = j; [A[i], A[m]] = [A[m], A[i]];
              for (let j = 0; j < 3; j++) if (j !== i && A[i][i]) { const f = A[j][i] / A[i][i]; for (let k = i; k < 4; k++) A[j][k] -= f * A[i][k]; } }
            const pp = A[0][3] / A[0][0], qq = A[1][3] / A[1][1], kk = A[2][3] / A[2][2];
            if ([pp, qq, kk].every(Number.isFinite)) tilt = (wx, wz) => kk + pp * (wx - x) + qq * (wz - z);
          }
        }
        const alb = it.albedo ?? this.cfg.albedo ?? 0.6;   // live-lit models read ~2-3x too light beside the bake (2026-11-25 check): one scale
        const albM = this.cfg.albedo_mat || {};            // ... and per material (the polish pass: the glaze, the crates' plastic)
        const tintM = this.cfg.tint_mat || {};             // ... and a per-material [r, g, b] tint toward the neighbours (the crates: the live sky's
        for (const pt of parts) {                          //     blue fill read them pale blue-grey in deep shade)
          pt.geo.applyMatrix4(Mw);
          if (tilt) {   // a flat kind (the drain): tilted as one piece onto the ground's plane under it (fitted below)
            const P = pt.geo.attributes.position;
            for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + tilt(P.getX(i), P.getZ(i)));
          }
          if (bakedNode && it.posts && bakedKeep.includes(pt.mat) && W) {   // baked: the kept net follows the ground under it, as the baked
            const P = pt.geo.attributes.position;                          // fence's posts do (stl_edgestops_import drapes them vertex by vertex)
            for (let i = 0; i < P.count; i++) { const f = W.floorAt(P.getX(i), y + 2.0, P.getZ(i)); if (f && Math.abs(f.y - 0.02 - y) < 1.5) P.setY(i, P.getY(i) + f.y - 0.02 - y); }
          }
          const ca = pt.geo.attributes.color, k = alb * (albM[pt.mat] ?? 1), tn = tintM[pt.mat] || [1, 1, 1];
          if (ca) { for (let i = 0; i < ca.array.length; i++) ca.array[i] *= k * tn[i % 3]; }
          (byMat.get(pt.mat) || byMat.set(pt.mat, []).get(pt.mat)).push(pt.geo);
        }
        // the solids (world): the kind's own, else the pieces' hull; each an upright prism from the ground to its top
        const top = (g) => { g.computeBoundingBox(); return g.boundingBox.max.y; };
        const tallest = Math.max(...parts.map((pt) => top(pt.geo))) - y;
        // a light it throws (the drain's LED): its world place (tilted with the piece), drawn after the groups (glows)
        for (const gl of glow || []) { const v = new THREE.Vector3(gl.x, gl.y, gl.z).applyMatrix4(Mw); if (tilt) v.y += tilt(v.x, v.z); glows.push({ p: v, cluster: G.name }); }
        const sl = solids ? solids.map((s) => ({ pts: s.pts.map(([a, c]) => { const v = new THREE.Vector3(a, 0, c).applyMatrix4(Mx); return [v.x + x, v.z + z]; }), h: s.h })) : [{ pts: H, h: tallest }];
        for (const s of sl) { const h2 = hull(s.pts); prism(G.states ? solidTrisA : solidTris, h2, y - 0.3, y + Math.max(0.4, s.h)); const cg = this.contact(h2, y + 0.02); if (cg) shades.push(cg); }
        wc.add(new THREE.Vector3(x, y, z)); nPieces++;
        // where it stands (three's axes, the ground found here): read by tools/edgestops_placements.js for the Blender build, so the
        // baked models stand where these do and fit these solids (local solids: the kind's own, in its frame before rotY)
        this.placed.push({ cluster: G.name, edge: G.edge, states: G.states || null, k: it.k, seed: it.seed, x, y, z, rotY, posts: local,
          solids: solids ? solids.map((s) => ({ pts: s.pts, h: s.h })) : null, hull: H, tallest });
      }
      if (bakedNode) shades.length = 0;   // the bake has its contact shadows
      for (const [mat, geos] of byMat) {
        if (bakedNode && !bakedKeep.includes(mat)) continue;
        const g = mergeGeometries(geos, false);
        if (!g) { this.problems.push(`edgestops: could not merge ${G.name} ${mat}`); continue; }
        g.computeBoundingSphere();
        const m = new THREE.Mesh(g, M[mat]); m.name = `edgestops_${G.name}_${mat}`;
        m.castShadow = false; m.receiveShadow = true; m.userData.noCollide = true;
        grp.add(m);
      }
      if (shades.length) {
        const g = mergeGeometries(shades, false);
        if (g) { const m = new THREE.Mesh(g, shadeMat); m.name = `edgestops_${G.name}_contact`; m.renderOrder = 1; m.userData.noCollide = true; m.userData.noShadow = true; grp.add(m); }
      }
      // the group's position: the pieces' centre (the people's shadow pass sorts and culls by it); its meshes stay in world
      // space (the group's own transform is undone in the children)
      if (nPieces) { wc.divideScalar(nPieces); grp.position.copy(wc); for (const c of grp.children) c.position.sub(wc); }
      grp.userData = { edgestops: G.name, edge: G.edge, why: G.why, states: G.states || null, tier: [...new Set(G.items.map((i) => doc.kinds?.[i.k]?.tier).filter(Boolean))].join(', '), pplBlob: false, baked: bakedNode ? bakedNode.name : null };
      this.root.add(grp); this.groups.push(grp);
    }
    this.scene.add(this.root);
    // THE DRAIN LAMP'S LIGHT (2026-11-26, the author: "improve the lighting to make them illuminate rather than flat chips that
    // blink on and off"): at each glow point a soft amber halo (a sprite, additive) and the light it throws on the gratings and
    // shards round it (a draped disc, additive, falling off from the lamp), both animated with the LED (onBeforeRender). No real
    // light (one would recompile and cost every lit material in the scene). Strengths: scene file edgestops.glow { halo, pool,
    // lens, halo_m, pool_m }. Drawn over a bake as well (runtime only)
    const GL = { halo: 0.5, pool: 0.38, lens: 2.2, halo_m: 0.45, pool_m: 0.8, ...(this.cfg.glow || {}) };
    const radial = (stops) => canvasTex(128, 128, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); for (const [s, a] of stops) g.addColorStop(s, `rgba(255,255,255,${a})`); x.clearRect(0, 0, w, h); x.fillStyle = g; x.fillRect(0, 0, w, h); });
    const amberC = new THREE.Color(1.0, 0.42, 0.05);
    this.glows = glows.map(({ p }) => {
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: radial([[0, 1], [0.12, 0.55], [0.4, 0.12], [1, 0]]), color: amberC, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      halo.position.copy(p); halo.scale.setScalar(GL.halo_m); halo.renderOrder = 3; halo.userData.noCollide = true; halo.name = 'edgestops_glow_halo';
      const n = 24, rings = 5, pos = [], uv = [], idx = [];
      for (let i = 0; i <= rings; i++) for (let j = 0; j < n; j++) {
        const rr = GL.pool_m * i / rings, a = j / n * Math.PI * 2, px = p.x + Math.cos(a) * rr, pz = p.z + Math.sin(a) * rr;
        const f = W?.floorAt(px, p.y + 0.4, pz); pos.push(px, (f && Math.abs(f.y - p.y) < 0.5 ? f.y : p.y - 0.06) + 0.065, pz);
        uv.push(0.5 + Math.cos(a) * 0.5 * i / rings, 0.5 + Math.sin(a) * 0.5 * i / rings);
      }
      for (let i = 0; i < rings; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); pg.setIndex(idx);
      const pool = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: radial([[0, 1], [0.25, 0.45], [0.6, 0.1], [1, 0]]), color: amberC, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide }));
      pool.renderOrder = 2; pool.userData.noCollide = true; pool.userData.noShadow = true; pool.name = 'edgestops_glow_pool';
      this.root.add(halo, pool);
      return { halo, pool, p };
    });
    try { this.clouds = this.atmo?.addCloudShadows?.(this.root) ?? 0; } catch (e) { this.problems.push(`edgestops clouds: ${e.message}`); }
    // the solids: a collider of their own, chained to the walk's (after whatever late solids it already has)
    if (W?.col && (solidTris.length || solidTrisA.length)) {
      const col = W.col, extra = new col.constructor(col.cell);
      const mk = (tris, name) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
        const m = new THREE.Mesh(g); m.name = name; if (tris.length) extra.add(m); return m; };   // never drawn
      const m = mk(solidTris, 'edgestops_solids'); this.solidMeshA = mk(solidTrisA, 'edgestops_solids_a');
      extra.build();
      if (col.extra) extra.late(col.extra);
      col.late(extra);
      this.solidMesh = m; this.collider = extra;
    }
    // a group with states: [..] is shown (and solid) only in those scene states (the page's state events)
    this.setState = (name) => {
      this.state = name;
      for (const grp of this.groups) grp.userData.off = !!(grp.userData.states && !grp.userData.states.includes(name));
      if (this.solidMeshA) this.solidMeshA.userData.noCollide = this.groups.some((g) => g.userData.states && g.userData.off);
    };
    addEventListener('gpnt:scene', (e) => { const d = e.detail; if (d?.kind === 'state' && d.phase === 'swap') this.setState(d.state); });
    this.setState('a');
    // far ones not drawn (beyond cull_m from the camera, from each group's bounding sphere's edge)
    const cullM = this.cfg.cull_m ?? 70, prev = this.scene.onBeforeRender, sph = new THREE.Sphere(), v = new THREE.Vector3();
    for (const grp of this.groups) { const b = new THREE.Box3().setFromObject(grp); grp.userData.sphere = b.getBoundingSphere(new THREE.Sphere()); }
    // the broken lamp's LED in the drain (K.drain_lamps): an uneven amber flash, ~1.1 s apart, a beat missed now and then, a
    // stutter on others (the author's IMG_9091: "still blinking")
    // (2026-11-26) the flash has a shape now: a fast rise, a short hold, a quick fall (the lens and the light on the gratings
    // fade with it), so it reads as a lamp, not a dot switched on and off; window.__esBlink (0..1) holds it for a still
    const blink = this.materials_?.blink, lensM = this.materials_?.lenslit, hashB = (i) => { const h = Math.sin(i * 91.7 + 3.1) * 43758.5453; return h - Math.floor(h); };
    const env1 = (ph) => ph < 0.03 ? ph / 0.03 : ph < 0.12 ? 1 : Math.exp(-(ph - 0.12) / 0.07);
    this.scene.onBeforeRender = (r, sc, cam, rt) => {
      prev?.call(this.scene, r, sc, cam, rt);
      if (blink) {
        const t = performance.now() / 1000, beat = Math.floor(t / 1.1), ph = t - beat * 1.1, hb = hashB(beat);
        let e = hb < 0.22 ? 0 : Math.max(env1(ph), hb > 0.78 && ph > 0.2 ? 0.8 * env1(ph - 0.2) : 0);
        if (typeof window.__esBlink === 'number') e = window.__esBlink;
        blink.color.setRGB(0.05 + e * 5.0, 0.025 + e * 2.0, e * 0.2);
        if (lensM) lensM.emissiveIntensity = 0.02 + e * GL.lens;
        for (const g of this.glows || []) { g.halo.material.opacity = e * GL.halo; g.pool.material.opacity = e * GL.pool; g.halo.visible = g.pool.visible = e > 0.002; }
      }
      if (!cam?.isPerspectiveCamera || this.off) return;
      for (const grp of this.groups) { sph.copy(grp.userData.sphere); grp.visible = !grp.userData.off && cam.getWorldPosition(v).distanceTo(sph.center) - sph.radius < cullM; }
    };
    this.log = { groups: this.groups.length, pieces: Object.values(counts).reduce((a, b) => a + b, 0), kinds: counts, solid_triangles: (solidTris.length + solidTrisA.length) / 9,
      draw_calls: this.groups.reduce((n, g) => n + g.children.length, 0), baked: this.groups.filter((g) => g.userData.baked).length, posed: this.posed || 0, ms: Math.round(performance.now() - t0) };
    console.info('edgestops:', JSON.stringify(this.log));
    return this;
  }

  setOn(on) { this.off = !on; this.root.visible = on; if (this.solidMesh) this.solidMesh.userData.noCollide = !on; }
  placements() { return { origin: [E0, N0], note: 'three axes: x = E - E0, y = mPD, z = N0 - N; rotY about +y', items: this.placed }; }   // (tools/edgestops_placements.js)
  stats() { return { ...this.log, state: this.state, problems: this.problems, groups: this.groups.map((g) => ({ name: g.userData.edgestops, at: g.position.toArray().map((v) => +v.toFixed(1)), visible: g.visible, off: !!g.userData.off, tier: g.userData.tier })) }; }
}
