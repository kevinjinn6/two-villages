// The apple snail egg clusters and the adult snails at the present's paddy ring (the author, 2026-11-24: "make the eggs in the
// pond more realistic, rather than pink grass"; "start with the eggs and snails").
//
// The baked clusters (make_scene_lhtwc_present.py _snail_eggs) are 26 coarse spheres each, scattered loosely in a 6 cm column and
// flat crimson: from the path they read as a pink blade. The author's photos (IMG_5548-5550; the read shows IMG_5549) show a
// tight bunch like grapes: a hundred or more small glossy eggs, coral pink, a few paler, packed on one side of the stem. Here each
// baked cluster is replaced at load by such a bunch, built once in a few variants and shared (one draw call a cluster). The adult
// snails (Pomacea, the eggs' layers) are new: a few at the waterline and one on a stem. Both are generated; the eggs' look is
// sourced (the photos; SL-LHTWC-067), their size x1.4 as before (analogue, to read from the path); the snails' places and
// number are inferred, their form a drawing (analogue). Lit at runtime by the scene's sun and sky, like the people.
//
// Units: metres, three.js space (Y up).

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SNAIL_EGGS_TIER = {
  eggs: "sourced look (the author's IMG_5548-5550, SL-LHTWC-067); size x1.4 and places inferred; geometry generated",
  snails: 'analogue (generated Pomacea shell); number and places inferred',
};

// a small seeded generator, so every load (and every saved game) shows the same clusters
export function rng32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- the egg bunch: local +Y along the stem (up), +Z away from the stem, the stem side (-Z) left open
export function eggClusterGeometry(seed, o = {}) {
  const rnd = rng32(seed);
  const a = o.half_w ?? 0.0115, c = o.half_l ?? 0.030, b = o.half_d ?? 0.0095;   // half width, half length, half depth
  const r0 = o.egg_r ?? 0.0022, minD = r0 * 1.58, maxN = o.max_eggs ?? 260;
  const stemCut = o.stem_cut ?? -0.55;                                            // no eggs past this far round to the stem side
  const ok = Math.min(a, b, c);
  const pts = [];
  for (let tries = 0; tries < 9000 && pts.length < maxN; tries++) {
    const u = rnd() * 2 - 1, ph = rnd() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const n = [s * Math.cos(ph), u, s * Math.sin(ph)];
    // even over the surface: the sphere-to-ellipsoid stretch, accepted in proportion
    const w = Math.hypot(n[0] / a, n[1] / c, n[2] / b) * ok;
    if (rnd() > w) continue;
    if (n[2] < stemCut) continue;
    // the bunch a little fuller low down and narrower at the top end, as the photos show
    const taper = 1 - 0.18 * Math.max(0, n[1]);
    const p = new THREE.Vector3(n[0] * a * taper, n[1] * c, n[2] * b * taper);
    if (pts.some(q => q.distanceToSquared(p) < minD * minD)) continue;
    pts.push(p);
  }
  // each egg a small sphere, sunk a little into the bunch so they press together
  const egg = new THREE.SphereGeometry(1, 8, 6);
  const ep = egg.attributes.position.array, en = egg.attributes.normal.array, ei = egg.index.array, nv = ep.length / 3;
  // a core inside the shell of eggs (2026-11-24 v6: the bunch was hollow and the gaps showed the background)
  const core = new THREE.SphereGeometry(1, 14, 10), cp = core.attributes.position.array, cn = core.attributes.normal.array, ci = core.index.array;
  const ncv = cp.length / 3, nAll = pts.length * nv + ncv;
  const pos = new Float32Array(nAll * 3), nor = new Float32Array(nAll * 3), col = new Float32Array(nAll * 3);
  const idx = new (nAll > 65535 ? Uint32Array : Uint16Array)(pts.length * ei.length + ci.length);
  const pale = o.pale ?? 0;                        // 0 fresh .. 1 near hatching (paler, pinker)
  // the eggs first (centre, radius, colour), so each vertex can be shaded by its neighbours
  const eggs = pts.map((p) => {
    const rr = r0 * (0.9 + rnd() * 0.18);
    const nrm = new THREE.Vector3(p.x / (a * a), p.y / (c * c), p.z / (b * b)).normalize();
    // sunk well into the bunch so the eggs fuse into one bumpy mass, as in the photo (not loose beads)
    const ctr = p.clone().addScaledVector(nrm, -0.6 * rr);
    // coral red, not bubblegum (the author, 2026-11-24: "colour or texture of eggs still looks wrong"): read off IMG_5549, the
    // mass is ~rgb(235,105,130), hue ~349 deg (v5 at 356 deg read orange-salmon), with a few eggs a shade lighter or deeper; no white eggs. Given in sRGB (setHSL's default is linear)
    // and darker than the photo, since the runtime sun and exposure lift it
    // (set ~10 deg bluer than the photo, 2026-11-24 v6: the warm 16:00 sun and the tone mapping turned 349 deg salmon)
    const h = 0.955 + (rnd() - 0.5) * 0.012 - pale * 0.01;
    const sat = 0.70 - pale * 0.2 + (rnd() - 0.5) * 0.06;
    const lit = 0.53 + pale * 0.12 + (rnd() - 0.5) * 0.05 + (rnd() < 0.08 ? 0.06 : 0);
    return { ctr, rr, nrm, col: new THREE.Color().setHSL(h, sat, lit, THREE.SRGBColorSpace) };
  });
  const C = new THREE.Color(), V = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3();
  eggs.forEach((e, k) => {
    const near = eggs.filter(f => f !== e && f.ctr.distanceToSquared(e.ctr) < (e.rr * 3.2) ** 2);
    for (let v = 0; v < nv; v++) {
      const j = (k * nv + v) * 3;
      N.set(en[v * 3], en[v * 3 + 1], en[v * 3 + 2]);
      V.set(ep[v * 3] * e.rr, ep[v * 3 + 1] * e.rr * 1.06, ep[v * 3 + 2] * e.rr).add(e.ctr);
      pos[j] = V.x; pos[j + 1] = V.y; pos[j + 2] = V.z;
      nor[j] = N.x; nor[j + 1] = N.y; nor[j + 2] = N.z;
      // occlusion: the crevices between eggs and the sides turned into the bunch go dark, as the photo's do
      let occ = 0;
      for (const f of near) {
        D.subVectors(f.ctr, V); const d = D.length();
        occ += Math.max(0, N.dot(D) / d) * Math.max(0, 1 - (d - f.rr) / (e.rr * 1.6));
      }
      occ += Math.max(0, -N.dot(e.nrm)) * 0.8;
      const lightK = 1 - 0.62 * Math.min(1, occ * 0.55);
      C.copy(e.col).multiplyScalar(lightK);
      col[j] = C.r; col[j + 1] = C.g; col[j + 2] = C.b;
    }
    for (let t = 0; t < ei.length; t++) idx[k * ei.length + t] = ei[t] + k * nv;
  });
  {
    const k0 = pts.length * nv, cc = new THREE.Color().setHSL(0.955, 0.6, 0.22, THREE.SRGBColorSpace), sh = 0.8;
    const nn = new THREE.Vector3();
    for (let v = 0; v < ncv; v++) {
      const j = (k0 + v) * 3, x = cp[v * 3] * a * sh, y = cp[v * 3 + 1] * c * 0.92, z = cp[v * 3 + 2] * b * sh;
      pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
      nn.set(x / (a * a), y / (c * c), z / (b * b)).normalize(); nor[j] = nn.x; nor[j + 1] = nn.y; nor[j + 2] = nn.z;
      col[j] = cc.r; col[j + 1] = cc.g; col[j + 2] = cc.b;
    }
    const t0 = pts.length * ei.length;
    for (let t = 0; t < ci.length; t++) idx[t0 + t] = ci[t] + k0;
    core.dispose();
  }
  egg.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.userData.eggs = pts.length;
  return g;
}

export function eggMaterial() {
  // calcareous shells, a soft wet gloss in the photos: a thin clear coat over a fairly smooth coral
  // (no sheen: under the bloom it drew a pink halo round the bunch, 2026-11-24 check)
  // (less clear coat, 2026-11-24: it read as plastic beads and its highlights set off the bloom)
  return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35 });
}

// ---------- the adult apple snail: a log-spiral shell (low spire, big body whorl), apex at local +Y, the aperture facing +Z,
// closed by its operculum (as a snail out of the water or resting is)
export function snailGeometry(seed, o = {}) {
  const rnd = rng32(seed);
  const size = o.size_m ?? 0.055;
  const B = Math.log(o.whorl_growth ?? 3.2) / (2 * Math.PI), D = 1, H = 1.6, A = 0.95;
  const T0 = -4.3 * Math.PI, NT = 96, NS = 20;
  const verts = [], cols = [], C = new THREE.Color();
  // wet Pomacea: dark olive-brown with darker spiral bands (2026-11-24 check: at 0.27 lightness the runtime sun lit it cream)
  // (in sRGB: setHSL's default is the linear working space, where 0.13 is a mid tone)
  const base = new THREE.Color().setHSL(0.11 + (rnd() - 0.5) * 0.03, 0.42, 0.19 + (rnd() - 0.5) * 0.04, THREE.SRGBColorSpace);
  const band = base.clone().multiplyScalar(0.4);
  const worn = new THREE.Color().setHSL(0.09, 0.15, 0.42, THREE.SRGBColorSpace);
  const bandPhase = rnd() * 6.28;
  for (let i = 0; i <= NT; i++) {
    const th = T0 + (0 - T0) * (i / NT), g = Math.exp(B * th);
    const er = new THREE.Vector3(Math.cos(th), 0, Math.sin(th));
    const ctr = new THREE.Vector3(D * Math.cos(th), -H, D * Math.sin(th)).multiplyScalar(g);
    for (let j = 0; j <= NS; j++) {
      const s = (j / NS) * Math.PI * 2;
      const p = ctr.clone().addScaledVector(er, A * g * Math.cos(s)).add(new THREE.Vector3(0, A * g * Math.sin(s), 0));
      verts.push(p);
      // spiral bands (they run with the coil, so they vary round the tube), the apex worn pale, growth lines faint
      const bandK = Math.sin(s * 5 + bandPhase) > 0.72 ? 1 : 0;
      C.copy(base).lerp(band, bandK * 0.85).lerp(worn, Math.max(0, 1 - g * 5) * 0.7);
      C.multiplyScalar(0.92 + 0.08 * Math.sin(th * 23));
      cols.push(C.r, C.g, C.b);
    }
  }
  // the operculum: a dark lid closing the aperture, its rim the tube's last ring (an open lip drew a thin ribbon, 2026-11-24)
  const opC = new THREE.Color().setHSL(0.08, 0.35, 0.10, THREE.SRGBColorSpace), opStart = verts.length, last = NT * (NS + 1);
  const lidC = new THREE.Vector3(D, -H, 0);   // the last ring's centre (g = 1 at th = 0)
  verts.push(lidC); cols.push(opC.r, opC.g, opC.b);
  for (let j = 0; j <= NS; j++) { verts.push(verts[last + j].clone()); cols.push(opC.r, opC.g, opC.b); }
  const index = [];
  for (let i = 0; i < NT; i++) for (let j = 0; j < NS; j++) {
    const a0 = i * (NS + 1) + j, a1 = a0 + 1, b0 = a0 + NS + 1, b1 = b0 + 1;
    index.push(a0, b0, a1, a1, b0, b1);
  }
  for (let j = 0; j < NS; j++) index.push(opStart, opStart + 1 + j, opStart + 2 + j);
  // centre and scale: the shell's longest side = size_m
  const box = new THREE.Box3().setFromPoints(verts), mid = box.getCenter(new THREE.Vector3()), dim = box.getSize(new THREE.Vector3());
  const k = size / Math.max(dim.x, dim.y, dim.z);
  const pos = new Float32Array(verts.length * 3);
  verts.forEach((p, i) => { pos[i * 3] = (p.x - mid.x) * k; pos[i * 3 + 1] = (p.y - mid.y) * k; pos[i * 3 + 2] = (p.z - mid.z) * k; });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export function snailMaterial() {
  return new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4, side: THREE.DoubleSide });
}

// ---------- helpers on a split part (splitMesh shares the full position attribute, so only its index counts)
export function partPoints(mesh) {
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index.array, seen = new Set(), out = [];
  mesh.updateMatrixWorld(true);
  for (let t = 0; t < idx.length; t++) {
    const vi = idx[t]; if (seen.has(vi)) continue; seen.add(vi);
    out.push(new THREE.Vector3().fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld));
  }
  return out;
}

// the main axis of a set of points (power iteration on the covariance), pointing up
export function mainAxis(pts) {
  const m = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const cv = [0, 0, 0, 0, 0, 0];   // xx xy xz yy yz zz
  for (const p of pts) {
    const x = p.x - m.x, y = p.y - m.y, z = p.z - m.z;
    cv[0] += x * x; cv[1] += x * y; cv[2] += x * z; cv[3] += y * y; cv[4] += y * z; cv[5] += z * z;
  }
  let v = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < 24; k++) {
    v = new THREE.Vector3(cv[0] * v.x + cv[1] * v.y + cv[2] * v.z, cv[1] * v.x + cv[3] * v.y + cv[4] * v.z,
      cv[2] * v.x + cv[4] * v.y + cv[5] * v.z).normalize();
  }
  if (v.y < 0) v.negate();
  return { mean: m, axis: v };
}

// a basis: local +Y = up, local +Z = out (made square to up)
export function basisQuat(up, out) {
  const y = up.clone().normalize(), z = out.clone().addScaledVector(y, -out.dot(y)).normalize(), x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

// ---------- the rice stems the eggs sit on (the author, 2026-11-24: "fix the rice stems too"; the baked ones were five-sided
// prisms 12 mm across). Each tuft rebuilt at load: round culms tapering from ~4.5 to ~2.5 mm, gently bowed, swelling a little
// at their nodes, a few blades arching out and drooping; textured with straightened strips of the author's photo IMG_5549
// (game/assets/wildlife/rice_*.png, tools/make_wildlife_textures.py). The egg-carrying culm passes through its bunch.

export function riceMaterials(base) {
  const ld = new THREE.TextureLoader(), K = 0.62;   // the photo already holds daylight (as wildlife.js PHOTO_K)
  const t = (f, mirror) => { const x = ld.load(new URL(f, base).href); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8;
    if (mirror) { x.wrapS = THREE.MirroredRepeatWrapping; x.repeat.set(2, 1); } return x; };
  const m = (map) => { const mm = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }); mm.color.setScalar(K); return mm; };
  return { green: m(t('rice_culm_green.png', true)), dry: m(t('rice_culm_dry.png', true)), blade: m(t('rice_blade.png', false)) };
}

// a tube along `curve` whose radius follows r(t); UVs u round, v along
function taperedTube(curve, r, segs = 22, radial = 8) {
  const fr = curve.computeFrenetFrames(segs, false), pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, P = curve.getPointAt(t), N = fr.normals[i], B = fr.binormals[i], rr = r(t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const n = new THREE.Vector3().addScaledVector(N, c).addScaledVector(B, s);
      pos.push(P.x + n.x * rr, P.y + n.y * rr, P.z + n.z * rr); nor.push(n.x, n.y, n.z); uv.push(j / radial, t);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// a blade: a ribbon from `from` going out along `dir`, arching up then drooping, `len` long, `w` wide at its widest
function blade(from, dir, len, w, rnd) {
  const up = new THREE.Vector3(0, 1, 0), out = dir.clone().setY(0).normalize();
  const pts = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4, rise = Math.sin(t * Math.PI * 0.7) * 0.45 - t * t * (0.35 + rnd() * 0.3);
    pts.push(from.clone().addScaledVector(out, t * len * 0.8).addScaledVector(up, rise * len));
  }
  const curve = new THREE.CatmullRomCurve3(pts), segs = 14, side = new THREE.Vector3().crossVectors(up, out).normalize();
  const pos = [], nor = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, P = curve.getPointAt(t), T = curve.getTangentAt(t);
    const hw = w * 0.5 * Math.min(1, t * 6) * (1 - t * t * 0.95), twist = t * 0.6;
    const sd = side.clone().applyAxisAngle(T, twist), n = new THREE.Vector3().crossVectors(T, sd).normalize();
    for (const k of [-1, 1]) { const p = P.clone().addScaledVector(sd, k * hw); pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uv.push(k < 0 ? 0 : 1, t); }
  }
  for (let i = 0; i < segs; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  return g;
}

// one tuft: n culms from round `base` (x, z; y = baseY, under the water), 0.55-0.75 m; `carrier` { point, axis }: the first
// culm runs through that point along that axis (the egg bunch's own). Returns { group, tips } (the culms' tips: perches)
export function riceTuft({ base, baseY, carrier = null, n = 5, rnd, mats }) {
  const greens = [], drys = [], blades = [], tips = [];
  for (let k = 0; k < n; k++) {
    let b0, dirv, L;
    if (k === 0 && carrier) {
      dirv = carrier.axis.clone().normalize(); if (dirv.y < 0) dirv.negate();
      b0 = carrier.point.clone().addScaledVector(dirv, -(carrier.point.y - baseY) / Math.max(0.4, dirv.y));
      L = (carrier.point.y - baseY) / Math.max(0.4, dirv.y) + 0.25 + rnd() * 0.2;
    } else {
      const a = rnd() * Math.PI * 2, d = 0.012 + rnd() * 0.04;
      b0 = new THREE.Vector3(base.x + Math.cos(a) * d, baseY, base.z + Math.sin(a) * d);
      dirv = new THREE.Vector3(Math.cos(a) * (0.06 + rnd() * 0.14), 1, Math.sin(a) * (0.06 + rnd() * 0.14)).normalize();
      L = 0.55 + rnd() * 0.22;
    }
    // a gentle bow: the middle pushed sideways a little (none on the carrier between the water and the eggs)
    const bend = new THREE.Vector3(rnd() - 0.5, 0, rnd() - 0.5).setLength(k === 0 && carrier ? 0.004 : 0.015 + rnd() * 0.02);
    const top = b0.clone().addScaledVector(dirv, L).addScaledVector(bend, 1.5);
    const mid = b0.clone().addScaledVector(dirv, L * 0.5).add(bend);
    const curve = new THREE.CatmullRomCurve3([b0, b0.clone().addScaledVector(dirv, L * 0.25), mid, top]);
    const nodes = [0.3 + rnd() * 0.06, 0.58 + rnd() * 0.06];
    const r0 = 0.0023 + rnd() * 0.0006;
    const r = (t) => r0 * (1 - 0.45 * t) * (1 + nodes.reduce((s, nd) => s + 0.14 * Math.exp(-(((t - nd) / 0.012) ** 2)), 0)) * (t > 0.985 ? 0.6 : 1);
    (k === 0 || rnd() < 0.85 ? greens : drys).push(taperedTube(curve, r));   // mostly green, a dry one now and then (v1: half dry read as straw sticks among the green rice)
    tips.push(top.clone().add(new THREE.Vector3(0, 0.003, 0)));
    // blades from the nodes: one or two, arching out from the culm
    for (const nd of [0.12 + rnd() * 0.06, ...nodes]) {   // a blade at the base's sheath and at each node, sometimes two
      for (let q = 0, nq = rnd() < 0.4 ? 2 : 1; q < nq; q++) {
        const at = curve.getPointAt(nd), a = rnd() * Math.PI * 2;
        blades.push(blade(at, new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), 0.25 + rnd() * 0.22, 0.008 + rnd() * 0.004, rnd));
      }
    }
  }
  const group = new THREE.Group();
  for (const [list, mat] of [[greens, mats.green], [drys, mats.dry], [blades, mats.blade]]) {
    if (!list.length) continue;
    const m = new THREE.Mesh(mergeGeometries(list), mat); m.castShadow = true; m.receiveShadow = true; group.add(m);
  }
  group.userData.tier = 'analogue: rice culms shaped in 3D, textured from the author\'s photo IMG_5549; places from the bake';
  return { group, tips };
}
