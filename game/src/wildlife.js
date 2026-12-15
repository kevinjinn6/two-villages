// Living things in the scenes (the author, 2026-11-24: "to add to the immersiveness ... butterflies or birds?"; "use the
// Hong Kong and HK picture folders"): butterflies over the flowers, dragonflies over the paddy and the pond, doves and
// sparrows on the lawns. They react to the player as in a Zelda field: birds flush when you come near (sooner when you
// run) and come back later; butterflies and dragonflies shy off and settle again.
//
// Every model is generated here (no library meshes), drawn after the author's own photographs:
//   glassy_tiger   IMG_8619 (Hong Kong Park, 2026): black-brown wings streaked pale blue; slow, gliding
//   mormon         MVI_4704 (Hong Kong Geopark, 11 Jul 2026): black, a band of cream spots on the hindwing, tailed; quick
//   neurothemis    IMG_4981 (Kwu Tung, 18 Jul 2026): a red skimmer, orange wings with clear tips, perched over paddy water
//   spotted_dove   IMG_8750 (the park's resident-birds board): pink-grey, a black collar spotted white, a long white-cornered tail
//   tree_sparrow   IMG_8749 (the same boards): chestnut cap, white cheek with a black spot, black bib, streaked brown back
// Tier: analogue (generated forms after photos of the species taken elsewhere); where and how many: inferred. Sizes x1.25
// for insects so they read at walking distance (analogue). Epochs: a group carries its epoch; December 1982 has birds only
// (no butterflies, dragonflies or cicadas in the dry season's cool, as the sound plan already holds).
//
// Areas come from the page's yaml (wildlife:), in EPSG:2326 like the groundcover zones; perches are derived from the scene
// (the paddy's egg stems, the pond's rocks), never typed in. Units: metres, three.js space (X = E - 828000, Z = 841430 - N).

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const OE = 828000, ON = 841430;
const TAU = Math.PI * 2;
const sp_name = (G) => `${G.kind}:${G.species}`;
export const WILDLIFE_TIER = 'analogue: wings and bodies cut from the author\'s own photographs (IMG_8619, IMG_4981), shaped in 3D; places and numbers inferred';

function rng32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const srgb = (hex) => new THREE.Color(hex);   // CSS hex is sRGB; three converts to its linear working space

// ---------- areas: { marker: name, r } | { circle: [E, N, r] } | { polygon: [[E, N], ...] } | { line: [[E, N], ...], width_m }, or a list of them
function areaOf(spec, markers = {}) {
  const parts = [].concat(spec || []).map((s) => {
    if (s.marker) {   // round a scene marker (spot_*, zone_*): { marker, r } (game coordinates from the glb, never typed)
      const m = markers[s.marker]; if (!m) return null; const r = s.r ?? 4, x = m.x, z = m.z;
      return { a: Math.PI * r * r, in: (px, pz) => (px - x) ** 2 + (pz - z) ** 2 <= r * r, box: [x - r, z - r, x + r, z + r] };
    }
    if (s.circle) { const [e, n, r] = s.circle; const x = e - OE, z = ON - n; return { a: Math.PI * r * r, in: (px, pz) => (px - x) ** 2 + (pz - z) ** 2 <= r * r, box: [x - r, z - r, x + r, z + r] }; }
    if (s.polygon) {
      const P = s.polygon.map(([e, n]) => [e - OE, ON - n]); let A = 0;
      for (let i = 0; i < P.length; i++) { const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length]; A += x0 * z1 - x1 * z0; }
      const xs = P.map(p => p[0]), zs = P.map(p => p[1]);
      const inside = (px, pz) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > pz) !== (zj > pz) && px < (xj - xi) * (pz - zi) / (zj - zi) + xi) c = !c; } return c; };
      return { a: Math.abs(A) / 2, in: inside, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
    }
    if (s.line) {
      const P = s.line.map(([e, n]) => [e - OE, ON - n]), w = (s.width_m ?? 2) / 2; let L = 0;
      for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
      const near = (px, pz) => { for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i]; const dx = bx - ax, dz = bz - az; const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz))); if (Math.hypot(px - ax - t * dx, pz - az - t * dz) <= w) return true; } return false; };
      const xs = P.map(p => p[0]), zs = P.map(p => p[1]);
      return { a: L * 2 * w, in: near, box: [Math.min(...xs) - w, Math.min(...zs) - w, Math.max(...xs) + w, Math.max(...zs) + w] };
    }
    return null;
  }).filter(Boolean);
  const total = parts.reduce((s, p) => s + p.a, 0);
  return {
    parts,
    contains: (x, z) => parts.some(p => p.in(x, z)),
    centre: (() => { const c = new THREE.Vector2(); for (const p of parts) c.add(new THREE.Vector2((p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2).multiplyScalar(p.a / total)); return c; })(),
    sample(rnd) {
      let k = rnd() * total, p = parts[0];
      for (const q of parts) { if (k < q.a) { p = q; break; } k -= q.a; }
      for (let i = 0; i < 40; i++) {
        const x = p.box[0] + rnd() * (p.box[2] - p.box[0]), z = p.box[1] + rnd() * (p.box[3] - p.box[1]);
        if (p.in(x, z)) return new THREE.Vector2(x, z);
      }
      return new THREE.Vector2((p.box[0] + p.box[2]) / 2, (p.box[1] + p.box[3]) / 2);
    },
  };
}

// ---------- photo-textured insects (the author, 2026-11-24: "increase realism ... the bodies of the butterflies are just
// cylinders"): wings and bodies cut from the author's own photographs by tools/make_wildlife_textures.py
// (game/assets/wildlife/, wildlife.json: sizes in metres, the hinge). True size (x1). Bodies are lathed and segmented,
// with antennae, legs and eyes; the wing planes carry the photo's membrane, veins and scales.
const TEX = {};   // url -> THREE.Texture (shared)
// the photos already hold daylight; the runtime sun (intensity ~11 under AgX) lights them again. Diffuse only (Lambert): a
// standard material's 4 % specular alone lifted the black wings to grey (2026-11-24 check: the tiger read white, the skimmer
// peach, at any colour factor). Scaled a little so the photo's tones survive the second lighting
const PHOTO_K = 0.6;
const photoMat = (o) => {
  const { roughness, metalness, ...rest } = o;   // (not Lambert's)
  const m = new THREE.MeshLambertMaterial(rest); m.color.setScalar(PHOTO_K); return m;
};
function tex(base, file, { repeatU = 1 } = {}) {
  const url = new URL(file, base).href;
  if (!TEX[url]) {
    const t = new THREE.TextureLoader().load(url);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    if (repeatU !== 1) { t.wrapS = THREE.RepeatWrapping; t.repeat.set(repeatU, 1); }
    TEX[url] = t;
  }
  return TEX[url];
}

function partMat(hex, o = {}) { return new THREE.MeshStandardMaterial({ color: srgb(hex), roughness: o.rough ?? 0.75, ...o.extra }); }
const matteMat = (hex) => new THREE.MeshLambertMaterial({ color: srgb(hex) });   // legs, antennae: no sheen in the strong sun

// a flat quad in XZ from x0..x1 (metres) and z0..z1, its UVs a window [u0, u1] x [v0, v1] of a texture
function quadXZ(x0, x1, z0, z1, u0, u1, vTop, vBot) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z1], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, vTop, u1, vTop, u1, vBot, u0, vBot], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

// a body of revolution along -Z (head forward): profile [[radius, distance from the head]], UVs u round, v head -> tail
function lathedBody(profile, len, seg = 14, swapUV = false) {
  const pts = profile.map(([r, d]) => new THREE.Vector2(Math.max(1e-5, r), -d));
  const g = new THREE.LatheGeometry(pts, seg);
  g.rotateX(-Math.PI / 2);                     // lathe's +Y (here the head at 0, tail at -len) -> along +Z, head at z = 0
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i);
    if (swapUV) uv.setXY(i, v, u); else uv.setXY(i, u, 1 - v);
  }
  return g;
}

function thinLimb(points, r, mat) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 8, r, 4, false), mat);
}

export function makeButterfly(species, meta, base) {
  const M = meta.glassy_tiger, root = new THREE.Group();
  const span = M.span_m, ar = M.size_px[1] / M.size_px[0], H = span * ar, hu = M.hinge_u, tv = M.thorax_v;
  const wmat = photoMat({ map: tex(base, M.wings), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  // the image's top (v = 1) is forward (-Z); the thorax row at z = 0; the hinge at x = 0
  const z0 = -tv * H, z1 = (1 - tv) * H;
  const L = new THREE.Group(), R = new THREE.Group();
  L.add(new THREE.Mesh(quadXZ(-hu * span, 0, z0, z1, 0, hu, 1, 0), wmat));
  R.add(new THREE.Mesh(quadXZ(0, (1 - hu) * span, z0, z1, hu, 1, 1, 0), wmat));
  // the body: head, thorax, a waist, the abdomen tapering; textured with the photo's own body strip
  const bl = M.body_len_m;
  const prof = [[0, 0], [0.0011, 0.0004], [0.0015, 0.0012], [0.0011, 0.0022], [0.0016, 0.0030], [0.0023, 0.0045], [0.0024, 0.0065],
    [0.0019, 0.0085], [0.0013, 0.0098], [0.0016, 0.0115], [0.0017, 0.016], [0.0014, 0.022], [0.0009, 0.027], [0.0003, bl], [0, bl + 0.0002]];
  const body = new THREE.Mesh(lathedBody(prof, bl), photoMat({ map: tex(base, M.body, { repeatU: 2 }), roughness: 0.9 }));
  body.position.z = z0 + 0.0015 - 0.004;   // the head just ahead of the forewings' root
  const dark = matteMat('#120e0c');
  const hz = body.position.z;
  // eyes, antennae with their clubs, six legs (drawn in when flying)
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.00085, 8, 6), partMat('#0c0a09', { rough: 0.45 })); eye.position.set(sx * 0.0009, 0.0003, hz + 0.0012); root.add(eye);
    const ant = thinLimb([[sx * 0.0006, 0.0008, hz + 0.0006], [sx * 0.003, 0.004, hz - 0.006], [sx * 0.0055, 0.0062, hz - 0.0135]], 0.00016, dark); root.add(ant);
    const club = new THREE.Mesh(new THREE.SphereGeometry(0.00042, 6, 4), dark); club.scale.set(1, 1, 2); club.position.set(sx * 0.0056, 0.0063, hz - 0.0138); root.add(club);
  }
  const legs = [];
  for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) {
    const z = hz + 0.0040 + i * 0.0018;
    const leg = thinLimb([[sx * 0.0012, -0.0012, z], [sx * 0.0045, -0.0035, z - 0.001 + i * 0.0012], [sx * 0.0055, -0.0075, z - 0.0015 + i * 0.0025]], 0.00013, dark);
    root.add(leg); legs.push(leg);
  }
  root.add(body, L, R);
  root.userData = { wings: [L, R], legs, kind: 'butterfly', lift: true };
  return root;
}

// the red skimmer (IMG_4981), rebuilt to a skimmer's anatomy (the author, 2026-11-24: "can we improve the dragonfly body
// more?"): two big compound eyes meeting on top of the head over a small face; a neck; the robust thorax slanting back
// (the wings rise from its top); ten abdominal segments, broad at the base, a little flattened, each joint pinched and
// darker, a dark ridge along the top, two small appendages at the tip; six jointed legs gripping the perch (folded in
// flight). Textures from the photo (thorax, abdomen, eyes); sizes of a ~4 cm skimmer. The origin is where its feet hold
// the perch, so a perched skimmer sits on the stem's tip. Body axis +Z (head at -Z), metres
export function makeDragonfly(meta, base) {
  const M = meta.skimmer, root = new THREE.Group(), mm = 0.001;
  const body = new THREE.Group(); body.position.y = 4.2 * mm; root.add(body);   // the body over its feet
  // wings (the photo's own), from the thorax's top
  const wingMat = (f) => photoMat({ map: tex(base, f), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  const fm = wingMat(M.forewing.file), hm = wingMat(M.hindwing.file), wings = [];
  const add = (W, mat, zRoot, sx, sweep) => {
    const len = W.len_m, wid = len * W.size_px[1] / W.size_px[0] * (W.size_px[0] / W.len_px);
    const piv = new THREE.Group(); piv.position.set(sx * 0.9 * mm, 2.9 * mm, zRoot);
    const g = sx > 0 ? quadXZ(0, len, -wid * 0.55, wid * 0.45, 0, 1, 1, 0) : quadXZ(-len, 0, -wid * 0.55, wid * 0.45, 1, 0, 1, 0);
    const m = new THREE.Mesh(g, mat); piv.add(m); piv.rotation.y = -sx * sweep;
    piv.userData.side = sx; body.add(piv); wings.push(piv);
  };
  for (const sx of [-1, 1]) { add(M.forewing, fm, -2.6 * mm, sx, -0.06); add(M.hindwing, hm, 0.4 * mm, sx, 0.10); }
  // the head: the compound eyes, glossy, meeting at the top; the face under them
  // (v1 wrapped the photo's eye crop round each sphere: its white highlight repeated, cartoon-like. Now the colours a
  // skimmer's eyes have, dark red-brown above, paler grey-brown below, and the gloss from the material)
  const eyeM = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 });
  const eyeG = new THREE.SphereGeometry(2.35 * mm, 24, 18), ep = eyeG.attributes.position, ec = new Float32Array(ep.count * 3);
  const up = new THREE.Color('#3a140c'), low = new THREE.Color('#6e5448');
  for (let i = 0; i < ep.count; i++) { const t = THREE.MathUtils.smoothstep(ep.getY(i) / (2.35 * mm), -0.5, 0.45); const c = low.clone().lerp(up, t); ec.set([c.r, c.g, c.b], i * 3); }
  eyeG.setAttribute('color', new THREE.BufferAttribute(ec, 3));
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(eyeG, eyeM);
    e.scale.set(0.95, 1, 1.05); e.position.set(sx * 1.25 * mm, 0.9 * mm, -6.4 * mm); body.add(e);
  }
  const faceM = matteMat('#7a4a2c');
  const face = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), faceM);
  face.scale.set(1.7 * mm, 1.35 * mm, 1.1 * mm); face.position.set(0, -0.9 * mm, -7.9 * mm); body.add(face);
  const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), matteMat('#5b341e'));
  mouth.scale.set(1.0 * mm, 0.7 * mm, 0.7 * mm); mouth.position.set(0, -2.0 * mm, -7.6 * mm); body.add(mouth);
  // the neck (prothorax) and the thorax, slanting back as a skimmer's does, furry tan from the photo
  const thM = photoMat({ map: tex(base, M.thorax) }); thM.color.setRGB(0.32, 0.25, 0.18);   // a darker tan in the full sun (v2 read beige from above)
  const neck = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), thM);
  neck.scale.set(1.5 * mm, 1.4 * mm, 1.1 * mm); neck.position.set(0, 0.2 * mm, -4.4 * mm); body.add(neck);
  const thorax = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), thM);
  thorax.scale.set(2.6 * mm, 3.1 * mm, 3.7 * mm); thorax.rotation.x = 0.42; thorax.position.set(0, 0.6 * mm, -1.4 * mm); body.add(thorax);
  // the abdomen: ten segments; radius per segment (mm), a pinched darker joint between each
  const segR = [1.65, 1.55, 1.35, 1.18, 1.12, 1.12, 1.2, 1.22, 1.0, 0.8];
  const AL = M.abdomen_len_m, sl = AL / 10, prof = [[0.0001, 0]];
  for (let i = 0; i < 10; i++) {
    const r = segR[i] * mm, z0 = i * sl;
    prof.push([r * 0.8, z0 + sl * 0.02], [r, z0 + sl * 0.18], [r * 1.02, z0 + sl * 0.55], [r * 0.97, z0 + sl * 0.85], [r * 0.82, z0 + sl * 0.98]);
  }
  prof.push([0.45 * mm, AL * 1.005], [0.0001, AL * 1.01]);
  const ag = lathedBody(prof, AL, 14, true);
  ag.scale(1, 0.86, 1);   // a little flattened, as a skimmer's abdomen is
  // darker joints and a dark ridge along the top, as vertex colours over the photo's strip
  const pos = ag.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const f = ((z % sl) + sl) % sl / sl, joint = Math.min(1, Math.min(f, 1 - f) / 0.07);
    const top = Math.atan2(Math.abs(x), y) < 0.18 && y > 0 ? 0.6 : 1;
    const k = (0.62 + 0.38 * joint) * top;
    col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
  }
  ag.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const abM = photoMat({ map: tex(base, M.abdomen), vertexColors: true }); abM.color.setRGB(0.34, 0.19, 0.13);   // the photo's orange-red in the full sun: low enough that AgX keeps it orange (v2-v3 read salmon: red clipped at ~237)
  const abd = new THREE.Mesh(ag, abM); abd.position.set(0, 0.2 * mm, 2.0 * mm); abd.rotation.x = -0.04; body.add(abd);
  // the tip's two appendages
  const darkM = matteMat('#2a1a12');
  for (const sx of [-1, 1]) {
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.22 * mm, 1.6 * mm, 6), darkM);
    c.rotation.x = Math.PI / 2; c.rotation.y = sx * 0.12; c.position.set(sx * 0.3 * mm, 0.25 * mm, 2.0 * mm + AL * 1.01 + 0.7 * mm); body.add(c);
  }
  // six legs, femur and tibia, from under the thorax down to the perch (y = -4.2 mm in the body: the root's origin)
  const legs = [], legM = matteMat('#1d130d');
  const pairs = [[-3.2, -6.5, -2.6], [-1.8, -2.6, -1.2], [-0.4, 0.8, 0.2]];   // [hip z, foot z, knee z] (mm), front to back
  for (const [hz, fz, kz] of pairs) for (const sx of [-1, 1]) {
    const hip = [sx * 0.9 * mm, -1.6 * mm, hz * mm], knee = [sx * 2.6 * mm, -1.2 * mm, kz * mm], foot = [sx * 0.6 * mm, -4.2 * mm, fz * mm];
    const leg = thinLimb([hip, knee, [sx * 1.6 * mm, -3.0 * mm, (kz + fz) / 2 * mm], foot], 0.17 * mm, legM);
    body.add(leg); legs.push(leg);
  }
  root.userData = { wings, legs, kind: 'dragonfly' };
  return root;
}

// ---------- scanned birds (the author, 2026-11-24: "they should only be in game if realistic"; the author downloaded the
// three CC BY 4.0 scans, prepared by tools/blender/prep_wildlife_birds.py; credits in game/assets/wildlife/credits.json):
// the perched tree sparrow for the ground, the house sparrow's take-off pose for flight, the gliding rock dove for the
// fly-overs. Matte (Lambert, the scans' textures hold their own light, as PHOTO_K); flight wingbeats bend the scanned wings
// about the body's axis in the vertex shader (uFlap, radians; > 0 = wings down)
export const BIRD_FILES = { tree_sparrow: 'bird_tree_sparrow.glb', house_sparrow_takeoff: 'bird_house_sparrow_takeoff.glb', rock_dove_glide: 'bird_rock_dove_glide.glb' };

export async function loadBirdModels(base) {
  const ld = new GLTFLoader(), out = {};
  await Promise.all(Object.entries(BIRD_FILES).map(async ([k, f]) => {
    try { const g = await ld.loadAsync(new URL(f, base).href); out[k] = g.scene; } catch (e) { out[k] = null; }
  }));
  return out;
}

function flapMaterial(src, flap) {
  const m = new THREE.MeshLambertMaterial({ map: src.map || null, normalMap: src.normalMap || null, side: THREE.DoubleSide });
  m.color.setScalar(0.5);   // (0.66 read a little bright: the scans' textures hold their own light)
  if (flap) {
    m.userData.flap = { value: 0 }; m.userData.inner = { value: flap.inner }; m.userData.outer = { value: flap.outer };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uFlap = m.userData.flap; sh.uniforms.uIn = m.userData.inner; sh.uniforms.uOut = m.userData.outer;
      sh.vertexShader = 'uniform float uFlap; uniform float uIn; uniform float uOut;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float ax = abs(transformed.x), s = sign(transformed.x), k = smoothstep(uIn, uOut, ax), a = uFlap * k;
          vec2 p = vec2(ax, transformed.y);
          vec2 r = vec2(p.x * cos(a) + p.y * sin(a), -p.x * sin(a) + p.y * cos(a));
          transformed.x = s * r.x; transformed.y = r.y; }`);
    };
    m.customProgramCacheKey = () => 'wl-flap';
  }
  return m;
}

// a copy of a scan with its own materials (so each bird flaps on its own beat)
function scanCopy(scene, flap) {
  const g = scene.clone(true), mats = [];
  // only the sitting bird casts a shadow (it grounds it); the flying copies' would be tiny and far, and their depth shaders
  // compiled at the first flush (2026-11-24: a first-run hitch)
  g.traverse((o) => { if (o.isMesh) { o.material = flapMaterial(o.material, flap); o.castShadow = !flap; o.receiveShadow = false; mats.push(o.material); } });
  return { g, mats };
}

function makeScanBird(species, models) {
  if (species !== 'tree_sparrow' || !models.tree_sparrow || !models.house_sparrow_takeoff) return null;
  const root = new THREE.Group();
  const ground = scanCopy(models.tree_sparrow, null);
  const flight = scanCopy(models.house_sparrow_takeoff, { inner: 0.010, outer: 0.045 });
  flight.g.visible = false;
  root.add(ground.g, flight.g);
  root.userData = { kind: 'scanbird', ground: ground.g, flight: flight.g, flapMats: flight.mats };
  return root;
}

function makeFlyover(models) {
  if (!models.rock_dove_glide) return null;
  const root = new THREE.Group(), d = scanCopy(models.rock_dove_glide, { inner: 0.04, outer: 0.2 });
  root.add(d.g); root.visible = false;
  root.userData = { kind: 'flyover', flapMats: d.mats };
  return root;
}

// a bird of ellipsoids and flat wings: body length `len` metres (beak to tail)
function makeBird(species) {
  const S = species === 'spotted_dove'
    // (darker than the photos: the runtime sun lifts them; v1 read cream)
    ? { len: 0.30, body: '#6e5a50', belly: '#8e7068', head: '#66626a', wing: '#5a4a40', wingMark: '#2b231e', tail: '#40362f', beak: '#1e1a19', leg: '#8e3c40', collar: true }
    : { len: 0.14, body: '#5e4128', belly: '#9c8f7a', head: '#5a2814', wing: '#523720', wingMark: '#1c130d', tail: '#3e2e1f', beak: '#141110', leg: '#7a5c48', cheek: true };
  const k = S.len, root = new THREE.Group(), M = (h, r) => partMat(h, { rough: r ?? 0.85 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M(S.body)); body.scale.set(0.16 * k, 0.17 * k, 0.32 * k); body.position.set(0, 0.25 * k, 0);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M(S.belly)); belly.scale.set(0.14 * k, 0.13 * k, 0.26 * k); belly.position.set(0, 0.2 * k, -0.02 * k);
  const neck = new THREE.Group(); neck.position.set(0, 0.36 * k, -0.22 * k);
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), M(S.head)); head.scale.setScalar(0.11 * k); head.position.set(0, 0.04 * k, -0.04 * k);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.025 * k, 0.09 * k, 6), M(S.beak, 0.5)); beak.rotation.x = -Math.PI / 2; beak.position.set(0, 0.03 * k, -0.17 * k);
  const eyeM = M('#0d0b0a', 0.2);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.018 * k, 6, 4), eyeM); e.position.set(sx * 0.085 * k, 0.07 * k, -0.08 * k); neck.add(e); }
  neck.add(head, beak);
  if (S.collar) {   // the dove's black half-collar, spotted white, on the back and sides of the neck
    const col = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, TAU, 0.9, 1.0), M('#1c1817'));
    col.scale.set(0.115 * k, 0.1 * k, 0.11 * k); col.position.set(0, -0.06 * k, 0.03 * k); col.rotation.x = -0.5; neck.add(col);
    const dotM = M('#efe9e4', 0.7);
    for (let i = 0; i < 12; i++) { const a = -1.4 + i * 0.25; const d = new THREE.Mesh(new THREE.SphereGeometry(0.011 * k, 5, 4), dotM); d.position.set(Math.sin(a) * 0.11 * k, -0.07 * k + (i % 2) * 0.02 * k, 0.03 * k + Math.cos(a) * 0.1 * k); neck.add(d); }
  }
  if (S.cheek) {   // the sparrow's white cheek with its black spot, and the black bib
    for (const sx of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.06 * k, 8, 6), M('#ece6dc')); c.scale.set(0.5, 1, 1); c.position.set(sx * 0.075 * k, 0.02 * k, -0.02 * k); neck.add(c);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.025 * k, 6, 4), M('#141110')); s.position.set(sx * 0.105 * k, 0.015 * k, 0.0); neck.add(s);
    }
    const bib = new THREE.Mesh(new THREE.SphereGeometry(0.05 * k, 8, 6), M('#151211')); bib.position.set(0, -0.06 * k, -0.1 * k); neck.add(bib);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.1 * k, 0.012 * k, 0.36 * k), M(S.tail)); tail.position.set(0, 0.27 * k, 0.42 * k); tail.rotation.x = 0.12;
  if (S.collar) { for (const sx of [-1, 1]) { const tip = new THREE.Mesh(new THREE.BoxGeometry(0.03 * k, 0.014 * k, 0.06 * k), M('#cfc9c2')); tip.position.set(sx * 0.035 * k, 0, 0.16 * k); tail.add(tip); } }   // the white outer corners
  const wings = [];
  for (const sx of [-1, 1]) {
    const piv = new THREE.Group(); piv.position.set(sx * 0.13 * k, 0.33 * k, -0.05 * k);
    const shape = new THREE.Shape(); shape.moveTo(0, -0.12 * k); shape.lineTo(0.5 * k, 0.02 * k); shape.lineTo(0.42 * k, 0.16 * k); shape.lineTo(0, 0.24 * k); shape.closePath();
    const wg = new THREE.ShapeGeometry(shape); wg.rotateX(Math.PI / 2);
    const w = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: srgb(S.wing), roughness: 0.85, side: THREE.DoubleSide }));
    if (sx < 0) w.scale.x = -1;
    // the folded wing's dark marks (dove: dark centres on the coverts; sparrow: streaks)
    const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.16 * k, 0.14 * k), new THREE.MeshStandardMaterial({ color: srgb(S.wingMark), roughness: 0.9, side: THREE.DoubleSide }));
    mark.rotation.x = -Math.PI / 2; mark.position.set(sx * 0.16 * k, 0.004 * k, 0.04 * k); w.add(mark);
    piv.add(w); piv.userData.side = sx; root.add(piv); wings.push(piv);
  }
  const legM = M(S.leg, 0.6), legs = [];
  for (const sx of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.008 * k, 0.008 * k, 0.12 * k, 4), legM); l.position.set(sx * 0.05 * k, 0.06 * k, 0); root.add(l); legs.push(l); }
  root.add(body, belly, neck, tail);
  root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  root.userData = { wings, neck, legs, kind: 'bird', len: k };
  return root;
}

// ---------- the creatures
export class Wildlife {
  // cfg: the page yaml's wildlife: list; epoch: the scene's; ground(x, z, yHint) -> y | null; perches: { name: [Vector3] }
  // noGo: area specs where ground creatures never settle (the groundcover's zones: grass cards would hide them)
  // covered(x, z): grass cards grow there (the groundcover's mask), so a bird would be hidden
  // clear(a, b): nothing solid (the scene's collision: walls, roofs, eaves) between two points; a bird's flight line must be
  // clear, and where it ends must be open sky (the author, 2026-11-24: "dont let sparrows fly into the building")
  // texBase: the URL of game/assets/wildlife/ (wildlife.json, the textures)
  constructor({ scene, cfg, epoch, ground, perches = {}, markers = {}, noGo = [], covered = null, clear = null, sound = null, seed = 20261124, texBase = null, meta = null, models = {} }) {
    this.noGo = areaOf(noGo, markers); this.covered = covered; this.clear = clear;
    this.group = new THREE.Group(); this.group.name = 'wildlife'; scene.add(this.group);
    this.ground = ground; this.sound = sound; this.perches = perches; this.epoch = epoch;
    this.items = []; this.problems = [];
    const rnd = rng32(seed);
    for (const [gi, G] of (cfg || []).entries()) {
      if (G.epoch && G.epoch !== epoch) continue;
      const area = areaOf(G.area, markers);
      if (!area.parts.length) { this.problems.push(`wildlife ${gi} (${G.species}): no area (a marker missing?)`); continue; }
      const n = G.n ?? 1;
      for (let i = 0; i < n; i++) {
        const sp = G.species;
        if ((G.kind === 'butterfly' || G.kind === 'dragonfly') && !meta) { this.problems.push(`wildlife ${gi} (${sp_name(G)}): no game/assets/wildlife/wildlife.json`); break; }
        if (G.kind === 'butterfly' && sp !== 'glassy_tiger') { this.problems.push(`wildlife ${gi}: no photo textures for ${sp}`); break; }
        // birds: only the scans (the generated ones are out: not realistic, the author's professor, 2026-11-24)
        const obj = G.kind === 'butterfly' ? makeButterfly(sp, meta, texBase) : G.kind === 'dragonfly' ? makeDragonfly(meta, texBase)
          : G.kind === 'flyover' ? makeFlyover(models) : makeScanBird(sp, models);
        if (!obj) { this.problems.push(`wildlife ${gi} (${sp_name(G)}): no realistic model (game/assets/wildlife/bird_*.glb)`); break; }
        if (G.scale) obj.scale.setScalar(G.scale);
        obj.name = `wl_${sp}_${gi}_${i}`; obj.userData.tier = WILDLIFE_TIER;
        const p = area.sample(rnd), y0 = this._groundY(p.x, p.y, G.ground_hint) ?? 0;   // no hint: the player's eye height
        const it = { G, area, obj, rnd: rng32(seed + gi * 101 + i * 7), state: 'idle', t: 0, phase: rnd() * TAU, y0,
          pos: new THREE.Vector3(p.x, y0 + (G.kind === 'bird' ? 0 : this._lerp(G.height ?? [0.4, 1.6], rnd())), p.y),
          vel: new THREE.Vector3(), target: new THREE.Vector3(), heading: rnd() * TAU, timer: rnd() * 3, perch: null };
        if (G.flock != null) it.flock = `${gi}`;
        if (G.avoid_area) it.avoidArea = areaOf(G.avoid_area, markers);   // where it never settles (the paddy's water, the pond)
        if (G.kind === 'flyover') { it.state = 'init'; it.phase = rnd() * 6.28; }
        if (G.kind === 'bird') obj.rotation.y = rnd() * 6.283;
        if (G.kind === 'bird') { const sp = this._spot(it); if (sp) { it.pos.copy(sp); it.y0 = sp.y; } else this.problems.push(`wildlife ${gi} (${sp_name(G)}): no ground outside "${G.avoid}" found`); }
        obj.position.copy(it.pos); this.group.add(obj); this.items.push(it);
        if (G.kind !== 'flyover') this._pick(it);
      }
    }
    this.flushed = {};   // a flock's last flush time
  }

  _lerp([a, b], t) { return a + (b - a) * t; }
  _floor(x, z, hint) { const f = this.ground?.(x, z, hint); return f && isFinite(f.y) ? f : null; }
  _groundY(x, z, hint) { return this._floor(x, z, hint)?.y ?? null; }
  // a flight from a to b in the open: the line clear, and open sky above b (not under a roof or the verandah's eaves)
  // (three lines a body's width apart: a single line slipped past thin posts the bird then clipped)
  _openFlight(a, b) {
    if (!this.clear) return true;
    const s = new THREE.Vector3(b.z - a.z, 0, a.x - b.x);
    if (s.lengthSq() > 1e-8) s.normalize().multiplyScalar(0.12);
    for (const k of [0, 1, -1]) if (!this.clear(a.clone().addScaledVector(s, k), b.clone().addScaledVector(s, k))) return false;
    return this.clear(b, new THREE.Vector3(b.x, b.y + 30, b.z));
  }
  // a ground spot in the area whose floor mesh is not one the group avoids (avoid: a regex on mesh names, e.g. lawns, so
  // birds feed on the paving where they are seen). null after 30 tries
  _spot(it, hint) {
    const G = it.G, re = G.avoid ? new RegExp(G.avoid, 'i') : null;
    const lead = it.flock && this.items.find(o => o.flock === it.flock && o !== it && o.state !== 'away' && o.state !== 'flush');   // a flock feeds together
    for (let i = 0; i < 30; i++) {
      const p = lead && i < 20 ? new THREE.Vector2(lead.pos.x + (it.rnd() - 0.5) * 3.5, lead.pos.z + (it.rnd() - 0.5) * 3.5) : it.area.sample(it.rnd);
      const f = this._floor(p.x, p.y, hint);
      if (!f) continue;
      if (G.avoid_cover && ((this.noGo.parts.length && this.noGo.contains(p.x, p.y)) || this.covered?.(p.x, p.y))) continue;
      if (it.avoidArea?.contains(p.x, p.y)) continue;
      if (re && re.test(`${f.mesh?.name || ''} ${f.mesh?.parent?.name || ''}`)) continue;
      if (G.kind === 'bird' && this.clear && !this.clear(new THREE.Vector3(p.x, f.y + 0.25, p.y), new THREE.Vector3(p.x, f.y + 30, p.y))) continue;   // open sky over it: not under the eaves or on a ledge
      return new THREE.Vector3(p.x, f.y, p.y);
    }
    return null;
  }

  setVisible(on) { this.group.visible = !!on; }
  // compile every creature's shaders and upload its textures while the scene loads, so the first flush or fly-over does not
  // stutter (2026-11-24 A/B on the 1982 page: first run 51 ms mean, 188 ms 95th; once warm 16.7 / 25, as without them)
  // (r27, 2026-12-08; note_by: claude; the author's Quest: three of four ordinary gardens loads stopped while "Setting up the animals"
  // was the last label, cause NOT known) ONLY THE CREATURES ARE COMPILED HERE, with the whole scene's lights (three r160
  // compile(object, camera, targetScene)): was compile(scene), which compiled EVERY program of the scene in one synchronous
  // block at this point. The scene's own programs are compiled where they were anyway, in the first frame's compileAsync.
  // Returns its times (ms) for the load record
  prewarm(renderer, camera, scene) {   // scene: the whole one (its lights decide the programs)
    const hidden = [], T = { textures_ms: 0, compile_ms: 0, meshes: 0 };
    this.group.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    const was = this.group.visible; this.group.visible = true;
    try {
      let t = performance.now();
      this.group.traverse((o) => { if (o.isMesh) { T.meshes++; for (const k of ['map', 'normalMap']) if (o.material[k]) renderer.initTexture(o.material[k]); } });
      T.textures_ms = Math.round(performance.now() - t); t = performance.now();
      if (scene && scene !== this.group) renderer.compile(this.group, camera, scene); else renderer.compile(this.group, camera);
      T.compile_ms = Math.round(performance.now() - t);
    } finally { for (const o of hidden) o.visible = false; this.group.visible = was; }
    return T;
  }
  freeze(on) { this.paused = !!on; }

  // a sound at a place: louder near, from its side (the camera faces (-sin yaw, -cos yaw); its right is (cos yaw, -sin yaw))
  _placed(pos, player) {
    const dx = pos.x - player.x, dz = pos.z - player.z, d = Math.hypot(dx, dz) || 0.01, y = this.yaw || 0;
    return { d, gain: Math.min(1, 1.1 / (1 + d / 2.5)), pan: 0.8 * (dx * Math.cos(y) - dz * Math.sin(y)) / d, pos };   // pos: in a headset, placed in 3D (sound.js _route)
  }

  // the flocks on the ground chatter (the author, 2026-11-24: "use my sparrow recordings for the chirps"): now and then one
  // bird calls, a chirp cut from MVI_5226 (manifest sparrow_chirp, 18 takes), sometimes twice; none from birds in the air
  _chatter(dt, time, player) {
    if (!this.sound) return;
    this._chat ||= {};
    for (const it of this.items) {
      if (it.G.kind !== 'bird') continue;
      const key = it.flock || it.obj.name, c = (this._chat[key] ||= { next: time + 0.5 + it.rnd() * 2 });
      if (time < c.next) continue;
      const ground = this.items.filter(o => (o.flock || o.obj.name) === key && (o.state === 'idle' || o.state === 'peck' || o.state === 'hop'));
      c.next = time + 0.4 + it.rnd() * 2.1 * (ground.length > 3 ? 1 : 1.8);   // a bigger flock chatters more
      if (!ground.length) continue;
      const b = ground[Math.floor(it.rnd() * ground.length)], s = this._placed(b.pos, player);
      if (s.d > 30) continue;
      this.sound.play('sparrow_chirp', { gain: s.gain, pan: s.pan, pos: s.pos });
      if (it.rnd() < 0.3) setTimeout(() => this.sound.play('sparrow_chirp', { gain: s.gain * 0.85, pan: s.pan, pos: s.pos }), 120 + it.rnd() * 90);
    }
  }   // the test's stills (?wildlife freeze from __test)
  flyoverNow() { for (const it of this.items) if (it.G.kind === 'flyover') { it.state = 'wait'; it.timer = 0; it.t = 1; } }   // the test's stills

  stats() {
    const by = {};
    for (const it of this.items) { const k = `${it.G.kind}:${it.G.species}`; by[k] = by[k] || { n: 0, states: {} }; by[k].n++; by[k].states[it.state] = (by[k].states[it.state] || 0) + 1; }
    return { n: this.items.length, by, problems: this.problems, blockedFlush: this.blockedFlush || 0 };
  }

  positions() { return this.items.map(it => ({ name: it.obj.name, kind: it.G.kind, state: it.state, pos: it.pos.toArray().map(v => +v.toFixed(2)),
    home: it.home ? it.home.toArray().map(v => +v.toFixed(3)) : undefined, atHome: it.home ? it.state === 'perch' && it.perch === it.home : undefined })); }

  // a new aim inside the area (flyers: at a height; birds: on the ground)
  // a skimmer's own perch (the author, 2026-11-24: "give each one a favourite perch"): one no other skimmer has (shared
  // only when there are more skimmers than perches)
  _claimPerch(P, r) {
    this.claimed ||= new Set();
    const free = P.filter(p => !this.claimed.has(p)), pick = (free.length ? free : P)[Math.floor(r() * (free.length || P.length))];
    this.claimed.add(pick);
    return pick;
  }

  _pick(it) {
    const G = it.G, r = it.rnd;
    if (G.kind === 'dragonfly' && G.perch && this.perches[G.perch]?.length) {
      const P = this.perches[G.perch];
      it.home ||= this._claimPerch(P, r);
      const H = it.home, clear = !this.player || Math.hypot(this.player.x - H.x, this.player.z - H.z) > 2.2;
      if (it.perch === H) {   // on its own perch: a sally, out a metre or two, a moment's hover, and back
        const a = r() * TAU, d = 0.6 + r() * 1.4, x = H.x + Math.cos(a) * d, z = H.z + Math.sin(a) * d;
        const gy = this._groundY(x, z, H.y + 1) ?? H.y - 0.6;
        it.target.set(x, Math.max(gy + 0.25, H.y + (r() - 0.4) * 0.5), z);
        it.perch = null; it.sally = true;
        return;
      }
      if (clear && (it.sally ? r() < 0.88 : r() < 0.75)) { it.perch = H; it.target.copy(H); it.sally = false; return; }   // home (now and then, after a sally, somewhere else a while)
      it.sally = false;
      if (r() < 0.5) { it.perch = P[Math.floor(r() * P.length)]; it.target.copy(it.perch); return; }   // somewhere else a while
    }
    it.perch = null;
    if (G.kind === 'bird' && G.avoid) { const sp = this._spot(it, it.pos.y + 2); if (sp) { it.target.copy(sp); it.gy = sp.y; return; } }
    const p = it.area.sample(r), gy = this._groundY(p.x, p.y, it.pos.y + 2) ?? it.y0;
    const h = G.kind === 'bird' ? 0 : this._lerp(G.height ?? [0.4, 1.6], r());
    it.target.set(p.x, gy + h, p.y); it.gy = gy;
  }

  // the player near: flee. Returns true if this one took fright
  _fright(it, player, speed) {
    const G = it.G, d = Math.hypot(player.x - it.pos.x, player.z - it.pos.z);
    const R = (G.flush_m ?? (G.kind === 'bird' ? (G.species === 'spotted_dove' ? 4.5 : 3.2) : 1.8)) * (speed > 3 ? 1.6 : speed > 0.4 ? 1 : 0.55);
    return d < R;
  }

  update(dt, time, player, speed, yaw = 0) {
    if (!this.group.visible || !this.items.length || this.paused) return;
    dt = Math.min(dt, 0.05);
    this.yaw = yaw; this.player = player;
    this._chatter(dt, time, player);
    for (const it of this.items) {
      const G = it.G;
      if (G.kind === 'bird') this._scanBird(it, dt, time, player, speed);
      else if (G.kind === 'flyover') this._flyover(it, dt, time, player);
      else if (G.kind === 'dragonfly') this._dragonfly(it, dt, time, player, speed);
      else this._butterfly(it, dt, time, player, speed);
      if (G.kind !== 'bird') it.obj.position.copy(it.pos);   // (the scanned birds place themselves: the hop's arc)
    }
  }

  _butterfly(it, dt, time, player, speed) {
    const G = it.G, r = it.rnd, slow = G.species === 'glassy_tiger';
    const [L, R] = it.obj.userData.wings;
    it.t += dt;
    if (it.state === 'perch') {
      // settled on a flower: wings slowly open and close
      // (rotation.z > 0 folds a wing down: v1 hung them like a moth's) closed up over the back, opening slowly to ~45 deg
      const a = -1.45 + 0.7 * (0.5 + 0.5 * Math.sin(time * 1.6 + it.phase));
      L.rotation.z = a; R.rotation.z = -a;
      for (const l of it.obj.userData.legs || []) l.visible = true;
      it.obj.rotation.x = 0;
      if (it.t > it.timer || this._fright(it, player, speed)) { it.state = 'fly'; it.t = 0; it.timer = 4 + r() * 8; this._pick(it); if (this._fright(it, player, speed)) this._away(it, player, 4); }
      return;
    }
    const scared = this._fright(it, player, speed);
    if (scared && it.state !== 'flee') { it.state = 'flee'; it.t = 0; this._away(it, player, 4 + r() * 3); }
    const to = new THREE.Vector3().subVectors(it.target, it.pos), dist = to.length();
    const vmax = (it.state === 'flee' ? 2.2 : slow ? 0.7 : 1.3);
    // an erratic, bobbing course: steer at the target with a wander that turns every moment
    it.heading += (r() - 0.5) * dt * (slow ? 3 : 7);
    const wander = new THREE.Vector3(Math.cos(it.heading), Math.sin(time * (slow ? 2.1 : 4.3) + it.phase) * 0.9, Math.sin(it.heading));
    const steer = to.normalize().multiplyScalar(1.4).add(wander);
    it.vel.lerp(steer.normalize().multiplyScalar(vmax), Math.min(1, dt * 2.5));
    it.pos.addScaledVector(it.vel, dt);
    // stay over the ground's range
    const gy = it.gy ?? it.y0, [h0, h1] = G.height ?? [0.4, 1.6];
    it.pos.y = Math.max(gy + h0 * 0.6, Math.min(gy + h1 * 1.4, it.pos.y));
    if (!it.area.contains(it.pos.x, it.pos.z) && it.state !== 'flee') this._pick(it);
    if (dist < 0.25 || it.t > 14) {
      if (it.state === 'flee' || r() < 0.35) { it.state = r() < 0.5 ? 'perch' : 'fly'; }
      it.t = 0; it.timer = 3 + r() * 6;
      if (it.state === 'perch') {   // only over plants (the floor's mesh not one avoided: paddy mud, water, paving)
        const f = this._floor(it.pos.x, it.pos.z, it.pos.y + 0.5), re = G.avoid ? new RegExp(G.avoid, 'i') : null;
        if (!f || (re && re.test(`${f.mesh?.name || ''} ${f.mesh?.parent?.name || ''}`)) || it.avoidArea?.contains(it.pos.x, it.pos.z)) { it.state = 'fly'; this._pick(it); }
        else it.pos.y = f.y + Math.max(0.25, h0 * 0.8);
      }
      else { it.state = 'fly'; this._pick(it); }
    }
    // the flap: a glassy tiger glides between beats; a mormon beats fast
    const f = slow ? 5 : 10, glide = slow && Math.sin(time * 0.9 + it.phase) > 0.35;
    const a = glide ? -0.12 + 0.06 * Math.sin(time * 3) : -1.15 + 1.45 * (0.5 + 0.5 * Math.sin(time * f * TAU / 2 + it.phase));   // up 66 deg to down 17
    L.rotation.z = a; R.rotation.z = -a;
    for (const l of it.obj.userData.legs || []) l.visible = false;   // tucked in flight
    it.obj.rotation.y = Math.atan2(-it.vel.x, -it.vel.z);
    it.obj.rotation.x = 0.35;   // body raised at the head, as a butterfly flies
  }

  _away(it, player, dist) {
    it.perch = null; it.sally = false;   // (it kept the old perch and snapped back onto it on arrival, 2026-11-24)
    const d = new THREE.Vector3(it.pos.x - player.x, 0, it.pos.z - player.z); if (d.lengthSq() < 1e-4) d.set(1, 0, 0);
    d.normalize();
    it.target.set(it.pos.x + d.x * dist, it.pos.y + 0.6, it.pos.z + d.z * dist);
  }

  _dragonfly(it, dt, time, player, speed) {
    const r = it.rnd, wings = it.obj.userData.wings;
    it.t += dt;
    const scared = this._fright(it, player, speed);
    if (it.state === 'perch') {
      for (const w of wings) w.rotation.z = -w.userData.side * 0.07;   // a perched skimmer: wings out flat, a little down and forward
      for (const l of it.obj.userData.legs || []) l.visible = true;
      it.pos.copy(it.perch);
      if (it.t > it.timer || scared) { it.state = 'dart'; it.t = 0; if (scared) this._away(it, player, 2.5 + r() * 2); else this._pick(it); }
      return;
    }
    // the shimmer: too fast to see, drawn as a flicker of the wing angle
    for (const w of wings) w.rotation.z = w.userData.side * (Math.sin(time * 95 + w.userData.side) * 0.5 + 0.1);
    for (const l of it.obj.userData.legs || []) l.visible = false;
    if (it.state === 'hover') {
      it.pos.y += Math.sin(time * 6 + it.phase) * dt * 0.05;
      if (scared) { it.state = 'dart'; it.t = 0; this._away(it, player, 3); }
      else if (it.t > it.timer) { it.state = 'dart'; it.t = 0; this._pick(it); }
      return;
    }
    // dart: quick, straight, then a dead stop
    const to = new THREE.Vector3().subVectors(it.target, it.pos), d = to.length();
    const v = Math.min(4.5, d * 6 + 0.3);
    if (d > 0.02) { it.pos.addScaledVector(to.normalize(), Math.min(d, v * dt)); it.obj.rotation.y = Math.atan2(-to.x, -to.z); }
    if (d < 0.03) {
      it.t = 0;
      if (it.perch) { it.state = 'perch'; it.timer = 3 + r() * 7; }
      else { it.state = 'hover'; it.timer = 0.6 + r() * 2.2; }
    }
  }

  _bird(it, dt, time, player, speed) {
    const r = it.rnd, ud = it.obj.userData, [wl, wr] = ud.wings, dove = it.G.species === 'spotted_dove';
    it.t += dt;
    // a flock goes up together
    const flockScared = it.flock && this.flushed[it.flock] && time - this.flushed[it.flock] < 0.6;
    if ((it.state === 'walk' || it.state === 'peck' || it.state === 'idle') && (this._fright(it, player, speed) || flockScared)) {
      it.state = 'flush'; it.t = 0;
      if (it.flock) this.flushed[it.flock] = this.flushed[it.flock] && time - this.flushed[it.flock] < 0.6 ? this.flushed[it.flock] : time;
      const d = new THREE.Vector3(it.pos.x - player.x, 0, it.pos.z - player.z).normalize();
      const ang = Math.atan2(d.z, d.x) + (r() - 0.5) * 1.2, far = 14 + r() * 12;
      it.target.set(it.pos.x + Math.cos(ang) * far, it.pos.y + 5 + r() * 4, it.pos.z + Math.sin(ang) * far);
      it.timer = 12 + r() * 18;   // away this long before coming back
      if (this.sound && (!it.flock || !this._soundAt?.[it.flock] || time - this._soundAt[it.flock] > 1)) {
        const pd = Math.hypot(player.x - it.pos.x, player.z - it.pos.z);
        this.sound.play(dove ? 'wing_flush' : 'sparrow_flush', { gain: Math.max(0.15, 1 - pd / 9) });
        if (it.flock) (this._soundAt ||= {})[it.flock] = time;
      }
    }
    if (it.state === 'flush' || it.state === 'return') {
      const to = new THREE.Vector3().subVectors(it.target, it.pos), d = to.length();
      const v = it.state === 'flush' ? (dove ? 6.5 : 5) : (dove ? 4.5 : 3.5);
      if (d > 0.05) it.pos.addScaledVector(to.normalize(), Math.min(d, v * dt));
      it.obj.rotation.y = Math.atan2(-to.x, -to.z);
      it.obj.rotation.x = it.state === 'flush' ? -0.35 : 0.15;
      const f = dove ? 7 : 13, glide = it.state === 'return' && d > 2 && Math.sin(time * 1.3 + it.phase) > 0.3;
      const a = glide ? -0.05 : Math.sin(time * f * TAU + it.phase) * 1.0;
      wl.rotation.z = a; wr.rotation.z = -a;
      for (const l of ud.legs) l.visible = false;
      if (it.state === 'flush' && (d < 0.3 || it.t > 6)) { it.state = 'away'; it.t = 0; it.obj.visible = false; }
      if (it.state === 'return' && d < 0.06) { it.state = 'idle'; it.t = 0; it.obj.visible = true; it.obj.rotation.x = 0; this._fold(it); }
      return;
    }
    if (it.state === 'away') {
      if (it.t > it.timer && Math.hypot(player.x - it.target.x, player.z - it.target.z) > 6) {
        // come back to a new spot, from the flush's side, gliding in
        this._pick(it);
        if (Math.hypot(player.x - it.target.x, player.z - it.target.z) < 6) return;
        const from = it.pos.clone(); it.pos.set(it.target.x + (from.x - it.target.x) * 0.6, it.target.y + 5, it.target.z + (from.z - it.target.z) * 0.6);
        it.state = 'return'; it.t = 0; it.obj.visible = true;
      }
      return;
    }
    // on the ground: walk (doves) or hop (sparrows) to a near spot, peck, look round
    this._fold(it);
    if (it.state === 'idle' && it.t > it.timer) {
      it.t = 0;
      if (r() < 0.55) { it.state = 'peck'; it.timer = 0.6 + r() * 1.8; }
      else {
        it.state = 'walk';
        const a = it.heading + (r() - 0.5) * 2.4, step = dove ? 0.5 + r() * 1.5 : 0.3 + r() * 0.9;
        let x = it.pos.x + Math.cos(a) * step, z = it.pos.z + Math.sin(a) * step;
        if (!it.area.contains(x, z)) { const c = it.area.centre; x = it.pos.x + (c.x - it.pos.x) * 0.2; z = it.pos.z + (c.y - it.pos.z) * 0.2; }
        const f = this._floor(x, z, it.pos.y + 1), re = it.G.avoid ? new RegExp(it.G.avoid, 'i') : null;
        if (!f || Math.abs(f.y - it.pos.y) > 0.25 || (re && re.test(`${f.mesh?.name || ''} ${f.mesh?.parent?.name || ''}`)) || (it.G.avoid_cover && ((this.noGo.parts.length && this.noGo.contains(x, z)) || this.covered?.(x, z))) || it.avoidArea?.contains(x, z)) { it.state = 'idle'; it.t = 0; it.timer = 0.5; it.heading += Math.PI * (0.5 + r()); }
        else { it.target.set(x, f.y, z); it.heading = a; }
      }
    }
    if (it.state === 'peck') {
      ud.neck.rotation.x = Math.sin(it.t * 9) > 0.2 ? 0.9 : 0.1;
      if (it.t > it.timer) { it.state = 'idle'; it.t = 0; it.timer = 0.4 + r() * 2.5; ud.neck.rotation.x = 0; }
    } else if (it.state === 'walk') {
      const to = new THREE.Vector3().subVectors(it.target, it.pos), d = Math.hypot(to.x, to.z);
      if (dove) {   // a walk, the head bobbing with each step
        const v = 0.35; it.pos.x += to.x / (d || 1) * Math.min(d, v * dt); it.pos.z += to.z / (d || 1) * Math.min(d, v * dt);
        ud.neck.position.z = -0.22 * ud.len + Math.sin(it.t * 14) * 0.03 * ud.len;
      } else {      // hops
        const hop = (it.t * 3.2) % 1, v = 0.9;
        if (hop < 0.45) { it.pos.x += to.x / (d || 1) * Math.min(d, v * dt); it.pos.z += to.z / (d || 1) * Math.min(d, v * dt); }
      }
      const gy = this._groundY(it.pos.x, it.pos.z, it.pos.y + 0.5);
      if (gy != null) it.pos.y = gy + (dove ? 0 : Math.max(0, Math.sin(((it.t * 3.2) % 1) / 0.45 * Math.PI)) * 0.03 * ((it.t * 3.2) % 1 < 0.45 ? 1 : 0));
      it.obj.rotation.y = Math.atan2(-to.x, -to.z);
      if (d < 0.03 || it.t > 6) { it.state = 'idle'; it.t = 0; it.timer = 0.5 + r() * 3; }
    } else if (it.state === 'idle') {
      ud.neck.rotation.y = Math.sin(time * 0.7 + it.phase) * 0.5;
    }
  }

  // a scanned sparrow: on the ground the perched scan hops, pecks and turns in jerks (a sparrow's whole-body moves); when the
  // player comes near it swaps to the take-off scan, climbs steeply away beating its wings, and comes back later
  _scanBird(it, dt, time, player, speed) {
    const r = it.rnd, ud = it.obj.userData, o = it.obj;
    it.t += dt;
    const flap = (a) => { for (const m of ud.flapMats) m.userData.flap.value = a; };
    const fly = (on) => { ud.ground.visible = !on; ud.flight.visible = on; };
    const flockScared = it.flock && this.flushed[it.flock] && time - this.flushed[it.flock] < 0.5;
    if ((it.state === 'idle' || it.state === 'peck' || it.state === 'hop') && (this._fright(it, player, speed) || flockScared)) {
      it.state = 'flush'; it.t = 0;
      if (it.flock && !(this.flushed[it.flock] && time - this.flushed[it.flock] < 0.5)) this.flushed[it.flock] = time;
      const d = new THREE.Vector3(it.pos.x - player.x, 0, it.pos.z - player.z).normalize();
      // away from the player, but never through a wall or roof: the first clear line of a dozen tried, swinging further
      // from straight away each time; none clear (a sparrow in a corner of the building): steeply up from where it stands
      const from = it.pos.clone(); from.y += 0.06;   // its body, just off the ground: the line it really flies
      let found = false;
      for (let k = 0; k < 12 && !found; k++) {
        const swing = (k === 0 ? (r() - 0.5) * 1.4 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5 + (r() - 0.5) * 0.4);
        const ang = Math.atan2(d.z, d.x) + swing, far = (12 + r() * 14) * (k < 8 ? 1 : 0.6);
        it.target.set(it.pos.x + Math.cos(ang) * far, it.pos.y + 4 + r() * 5, it.pos.z + Math.sin(ang) * far);
        found = this._openFlight(from, it.target);
      }
      if (!found) { it.target.set(it.pos.x + d.x * 1.5, it.pos.y + 9, it.pos.z + d.z * 1.5); if (this.clear) this.blockedFlush = (this.blockedFlush || 0) + 1; }
      it.timer = 14 + r() * 20; it.phase = r() * 6.28;
      fly(true); o.rotation.set(0, Math.atan2(-(it.target.x - it.pos.x), -(it.target.z - it.pos.z)), 0);
      if (this.sound && (!it.flock || !this._soundAt?.[it.flock] || time - this._soundAt[it.flock] > 1)) {
        // the author's own sparrows' calls as the flock goes up (MVI_5226), the wings' whirr under them
        const s = this._placed(it.pos, player);
        this.sound.play('sparrow_flush', { gain: s.gain * 1.3, pan: s.pan, pos: s.pos });
        this.sound.play('wing_whirr', { gain: s.gain * 0.8, pan: s.pan, pos: s.pos });
        if (it.flock) (this._soundAt ||= {})[it.flock] = time;
      }
    }
    if (it.state === 'flush' || it.state === 'return') {
      const to = new THREE.Vector3().subVectors(it.target, it.pos), d = to.length();
      const v = it.state === 'flush' ? Math.min(7, 2 + it.t * 6) : 4;
      if (d > 0.02) it.pos.addScaledVector(to.normalize(), Math.min(d, v * dt));
      o.position.copy(it.pos);
      o.rotation.y = Math.atan2(-to.x, -to.z);
      // the take-off scan is pitched head-up: level it out as the climb flattens; a sparrow flaps in bursts, folding between
      o.rotation.x = it.state === 'flush' ? -0.15 - Math.min(0.55, it.t * 0.9) : -0.6;
      const burst = it.state === 'return' && d < 1.5 ? 1 : (Math.sin(time * 2.2 + it.phase) > -0.6 ? 1 : 0);
      flap(burst ? 0.45 + 0.75 * Math.sin(time * 13 * 6.283 + it.phase) : 1.1);   // ~13 beats a second; folded between bursts
      if (it.state === 'flush' && (d < 0.3 || it.t > 6)) { it.state = 'away'; it.t = 0; o.visible = false; }
      if (it.state === 'return' && d < 0.03) { it.state = 'idle'; it.t = 0; fly(false); o.rotation.set(0, o.rotation.y, 0); it.timer = 0.6 + r() * 2; }
      return;
    }
    if (it.state === 'away') {
      if (it.t > it.timer) {
        const spot = this._spot(it, it.y0 + 1.5);   // searched down from the ground it first fed on: not from the sky (that found the roof)
        if (!spot || Math.hypot(player.x - spot.x, player.z - spot.z) < 7) { it.t = it.timer - 3; return; }
        // come down from open sky on a clear line (tried from 8 sides); none clear: try again later
        const above = spot.clone(); above.y += 0.06;
        let from = null;
        for (let k = 0, a0 = r() * 6.283; k < 8 && !from; k++) {
          const a = a0 + k * 0.785, p = new THREE.Vector3(spot.x + Math.cos(a) * 9, spot.y + 4, spot.z + Math.sin(a) * 9);
          if (this._openFlight(above, p)) from = p;
        }
        if (!from) { it.t = it.timer - 3; return; }
        it.target.copy(spot); it.pos.copy(from);
        it.state = 'return'; it.t = 0; o.visible = true; fly(true);
      }
      return;
    }
    // on the ground
    o.position.y = it.pos.y;
    if (it.state === 'idle') {
      o.rotation.x = 0;
      if (it.t > it.timer) {
        it.t = 0; const k = r();
        if (k < 0.4) { it.state = 'peck'; it.n = 1 + Math.floor(r() * 3); it.timer = 0.18; }
        else if (k < 0.75) {   // a run of hops to a spot near by
          const a = o.rotation.y + Math.PI + (r() - 0.5) * 2.2;   // (the scan faces -Z: rotation.y + PI is its forward)
          const step = 0.08 + r() * 0.06, n = 1 + Math.floor(r() * 4);
          let x = it.pos.x - Math.sin(o.rotation.y) * step, z = it.pos.z - Math.cos(o.rotation.y) * step;
          void a; void n;
          const f = this._floor(x, z, it.pos.y + 0.5), re = it.G.avoid ? new RegExp(it.G.avoid, 'i') : null;
          const bad = !f || Math.abs(f.y - it.pos.y) > 0.06 || (re && re.test(`${f.mesh?.name || ''} ${f.mesh?.parent?.name || ''}`)) ||
            (it.G.avoid_cover && ((this.noGo.parts.length && this.noGo.contains(x, z)) || this.covered?.(x, z))) || it.avoidArea?.contains(x, z) || !it.area.contains(x, z);
          if (bad) { o.rotation.y += (r() < 0.5 ? -1 : 1) * (0.8 + r() * 1.2); it.timer = 0.3; }
          else { it.state = 'hop'; it.from = it.pos.clone(); it.target.set(x, f.y, z); it.hops = 1 + Math.floor(r() * 3); it.timer = 0.13; }
        } else { o.rotation.y += (r() - 0.5) * 1.6; it.timer = 0.3 + r() * 1.4; }   // a glance: the whole body turns in a jerk
        if (it.state === 'idle') it.timer = Math.max(it.timer, 0.25 + r() * 1.6);
      }
    } else if (it.state === 'peck') {
      const k = it.t / it.timer;
      o.rotation.x = -0.55 * Math.sin(Math.min(1, k) * Math.PI);   // head down to the ground and up
      if (k >= 1) { it.n--; it.t = 0; if (it.n <= 0) { it.state = 'idle'; it.timer = 0.4 + r() * 1.5; o.rotation.x = 0; } }
    } else if (it.state === 'hop') {
      const k = Math.min(1, it.t / it.timer);
      it.pos.lerpVectors(it.from, it.target, k);
      o.position.copy(it.pos); o.position.y += Math.sin(k * Math.PI) * 0.025;
      if (k >= 1) {
        it.hops--; it.t = 0;
        const step = 0.08 + r() * 0.05, x = it.pos.x - Math.sin(o.rotation.y) * step, z = it.pos.z - Math.cos(o.rotation.y) * step;
        const f = this._floor(x, z, it.pos.y + 0.5);
        const ok = it.hops > 0 && f && Math.abs(f.y - it.pos.y) < 0.06 && it.area.contains(x, z) && !it.avoidArea?.contains(x, z) &&
          !(it.G.avoid_cover && ((this.noGo.parts.length && this.noGo.contains(x, z)) || this.covered?.(x, z)));
        if (ok) { it.from = it.pos.clone(); it.target.set(x, f.y, z); it.timer = 0.12 + r() * 0.03; }
        else { it.state = 'idle'; it.timer = 0.3 + r() * 1.2; }
      }
      return;
    }
    o.position.copy(it.pos);
  }

  // rock doves now and then gliding across high over the site, a few wingbeats between glides (the gliding scan)
  _flyover(it, dt, time, player) {
    const r = it.rnd, o = it.obj, ud = o.userData;
    it.t += dt;
    if (it.state !== 'cross') {
      o.visible = false;
      if (it.state !== 'wait') { it.state = 'wait'; it.timer = (it.G.every_s?.[0] ?? 25) + r() * ((it.G.every_s?.[1] ?? 70) - (it.G.every_s?.[0] ?? 25)); it.t = 0; }
      if (it.t > it.timer) {
        const c = player.x != null ? { x: player.x, y: player.z } : it.area.centre, a = r() * 6.283,   // the line is laid over the player (2026-11-30: a crossing 30 m off was never seen or heard together)
               L = it.G.length_m ?? 140, h = (it.G.height ?? [9, 16]);
        const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), side = new THREE.Vector3(-dir.z, 0, dir.x);
        const off = (r() - 0.5) * 14, y = player.y - 1.6 + h[0] + r() * (h[1] - h[0]);
        it.from = new THREE.Vector3(c.x, y, c.y).addScaledVector(dir, -L / 2).addScaledVector(side, off);
        it.target = it.from.clone().addScaledVector(dir, L); it.state = 'cross'; it.t = 0; it.dur = L / (8 + r() * 5);
        o.visible = true; o.rotation.set(0, Math.atan2(-dir.x, -dir.z), 0);
        it.follower = false; it.party = []; it.heard = false; it.beatUntil = 0;
        // party: [min, max] doves crossing together (the author, 2026-11-28: "more frequent, maybe more than one"): waiting
        // doves of the same group join this one, loosely behind and beside it, each on its own bob and wingbeats
        const P = it.G.party;
        if (P) {
          const want = Math.floor(P[0] + r() * (P[1] - P[0] + 1)) - 1;
          const idle = this.items.filter(f => f !== it && f.G === it.G && f.state === 'wait');
          for (const f of idle.slice(0, Math.max(0, want))) {
            const fo = dir.clone().multiplyScalar(-(1.5 + r() * 4)).addScaledVector(side, (r() - 0.5) * 7); fo.y = (r() - 0.5) * 2;
            f.from = it.from.clone().add(fo); f.target = it.target.clone().add(fo);
            f.dur = it.dur * (0.97 + r() * 0.06); f.state = 'cross'; f.t = 0;
            f.obj.visible = true; f.obj.rotation.set(0, o.rotation.y, 0);
            f.follower = true; f.beatUntil = 0; it.party.push(f);
          }
        }
      }
      return;
    }
    const k = it.t / it.dur;
    it.pos.lerpVectors(it.from, it.target, k); it.pos.y += Math.sin(k * Math.PI * 2 + it.phase) * 0.6;
    o.rotation.z = Math.sin(time * 0.7 + it.phase) * 0.12;   // a slight bank
    // their wings heard (the author, 2026-11-28: "8, 1, 2, add them"): once a crossing, as the group first comes within 20 m,
    // a take of manifest dove_wings (Freesound CC0, analogue) from its side; a second, softer one a moment later for a
    // party. The group beats its wings while it plays. Only with the files: no generated stand-in (sound.js would play one)
    if (!it.follower && !it.heard && this.sound?.buffers?.dove_wings) {
      const d3 = it.pos.distanceTo(player);
      // heard as it comes into view (the author, 2026-11-30: "the sound should trigger so when we look up we see the dove"): within
      // 32 m and in front of the camera (+-65 deg of where it faces), or right overhead (< 14 m), so the cue and the bird agree
      const hx = it.pos.x - player.x, hz = it.pos.z - player.z, hd = Math.hypot(hx, hz) || 0.01, yw = this.yaw || 0;
      const front = (hx * -Math.sin(yw) + hz * -Math.cos(yw)) / hd > 0.42;
      if (d3 < 32 && (front || d3 < 14)) {
        it.heard = true;
        const s = this._placed(it.pos, player), g = Math.min(1, 9 / d3);
        this.sound.play('dove_wings', { gain: g, pan: s.pan * 0.35 });   // overhead: near the middle, only a lean to its side (the author, 2026-11-29)
        if (it.party?.length) setTimeout(() => this.sound.play('dove_wings', { gain: g * 0.6, pan: s.pan * 0.25 }), 140 + r() * 200);
        for (const f of [it, ...(it.party || [])]) f.beatUntil = time + 1.6 + r() * 0.5;
      }
    }
    const beat = time < (it.beatUntil || 0) || Math.sin(time * 0.8 + it.phase) > 0.55;      // wingbeats now and then, gliding between
    for (const m of ud.flapMats) m.userData.flap.value = beat ? Math.sin(time * 6 * 6.283) * 0.55 : 0.04;
    o.position.copy(it.pos);
    if (k >= 1) { it.state = 'done'; o.visible = false; }
  }

  _fold(it) {
    const ud = it.obj.userData;
    for (const w of ud.wings) { w.rotation.z = 0; w.rotation.y = w.userData.side * 0.0; }
    // folded: the wing laid along the body, tips back
    ud.wings[0].rotation.set(0, 1.4, -0.08); ud.wings[1].rotation.set(0, -1.4, 0.08);   // (v1 had them forward, like a plane's)
    for (const l of ud.legs) l.visible = true;
  }
}
