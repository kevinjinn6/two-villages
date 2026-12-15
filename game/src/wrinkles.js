// Posed creases: folds that follow the pose (step 2 of the people's cloth, a TRIAL on the ecologist; the author,
// 2026-12-04: "do step 2 on ecologist"; then "if the ecologist improvements to wear can apply to the other moving
// characters, do this": the Shek Tsai Leng movers, the resident, the Y1 worker and the passer-by, and their runtime
// variants; the short-sleeved tops take a shoulder region instead of the elbow). note_by: claude. Tier: analogue (drawn
// folds, a drawing choice).
//
// Step 1 (tools/crowd_crease_maps.py) gave a garment one static crease map (its material's normalMap). Step 2 adds,
// for a glb whose asset.extras.wrinkles lists regions, per garment (material extras.wrinkles):
//   map   a second tangent-space normal map: the EXTRA folds a bent joint makes (behind and above a bent knee, the lap
//         when the thigh lifts, the crook of a bent elbow), drawn on the same UVs as the static map
//   mask  an RGBA image, one region per channel (channels: ['knee_L', ...]): 0.5 nothing, above it the region
//         compresses (the posed folds come in), below it the region stretches (the static folds are pulled smooth)
// Each frame every region's weight follows its joint's bend past the rest pose (smoothstep over its deg range, eased
// over ~60 ms): the knee (thigh to shin), the hip (the thigh swung forward of the trunk, in the body's own sagittal
// plane: a stride's back leg and a sideways step do not count), the elbow (upper arm to forearm). The shader adds the
// posed slopes and scales the static ones; at weight 0 the result is exactly the static map (so ?wrinkles=0 and a
// straight leg look the same). Cost: a few vector ops per person per frame, two texture reads on the garments.
//
// Use: prepWrinkles(gltf) inside the loader's parse callback (it needs gltf.parser, which the page then drops), then
// installWrinkles(gltf, model) once the model is in place, and w.update(dt) after the mixer's update.
import * as THREE from '../vendor/three.module.js';

export async function prepWrinkles(gltf) {
  const ax = gltf?.parser?.json?.asset?.extras?.wrinkles;
  if (!ax) return;
  const idx = new Set();
  for (const m of gltf.parser.json.materials || []) {
    const w = m.extras?.wrinkles;
    if (w) { idx.add(w.map); idx.add(w.mask); }
  }
  const tex = {};
  await Promise.all([...idx].map(async (i) => { tex[i] = await gltf.parser.getDependency('texture', i); }));
  gltf.userData = { ...(gltf.userData || {}), wrinkles: { ax, tex } };
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const DEG = 180 / Math.PI;

// the bend (degrees) of a joint from bone positions: get(boneName) -> Vector3 (a copy)
function measure(joint, side, get) {
  if (joint === 'knee' || joint === 'elbow') {
    const [p0, p1, p2] = joint === 'knee' ? ['UpLeg', 'Leg', 'Foot'] : ['Arm', 'ForeArm', 'Hand'];
    const a = get(side + p0), b = get(side + p1), c = get(side + p2);
    if (!a || !b || !c) return null;
    _d.subVectors(b, a).normalize(); _e.subVectors(c, b).normalize();
    return Math.acos(THREE.MathUtils.clamp(_d.dot(_e), -1, 1)) * DEG;
  }
  if (joint === 'hip') {   // the thigh forward of the trunk's down axis, in the plane of the body's front
    const hips = get('Hips'), spine = get('Spine'), ul = get('LeftUpLeg'), ur = get('RightUpLeg'), h = get(side + 'UpLeg'), k = get(side + 'Leg');
    if (!hips || !spine || !ul || !ur || !h || !k) return null;
    const up = _a.subVectors(spine, hips).normalize(), left = _b.subVectors(ul, ur).normalize();
    const fwd = _c.crossVectors(left, up).normalize(), d = _d.subVectors(k, h).normalize();
    return Math.atan2(d.dot(fwd), -d.dot(up)) * DEG;
  }
  if (joint === 'shoulder') {   // the upper arm lifted forward of the chest's plane (carrying, stirring, reaching), 0 in the
    // bind pose's T or A; asin, not the hip's atan2: an arm held out sideways has no stable angle in the sagittal plane
    const hips = get('Hips'), neck = get('Neck'), al = get('LeftArm'), ar = get('RightArm'), s = get(side + 'Arm'), e = get(side + 'ForeArm');
    if (!hips || !neck || !al || !ar || !s || !e) return null;
    const up = _a.subVectors(neck, hips).normalize(), left = _b.subVectors(al, ar).normalize();
    const fwd = _c.crossVectors(left, up).normalize(), d = _d.subVectors(e, s).normalize();
    return Math.asin(THREE.MathUtils.clamp(d.dot(fwd), -1, 1)) * DEG;
  }
  return null;
}

export function installWrinkles(gltf, root) {
  const W = gltf?.userData?.wrinkles;
  if (!W) return null;
  const { ax, tex } = W;
  const bone = (n) => root.getObjectByName('mixamorig' + n) || root.getObjectByName('mixamorig:' + n);
  // the rest pose from the skin's bind matrices (the clip is already running by now)
  const skinned = []; root.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  const sk = skinned[0]?.skeleton;
  const restPos = new Map();
  if (sk) sk.bones.forEach((b, i) => restPos.set(b, new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert())));
  const getRest = (n) => { const b = bone(n); return b && restPos.has(b) ? restPos.get(b).clone() : null; };
  // the bones' world matrices as the last frame drew them (no update walk up the tree: a frame late, ~30x cheaper)
  const bones = new Map();
  const getNow = (n) => { let b = bones.get(n); if (b === undefined) { b = bone(n) || null; bones.set(n, b); } return b ? new THREE.Vector3().setFromMatrixPosition(b.matrixWorld) : null; };
  const regions = {};
  for (const [name, R] of Object.entries(ax.regions || {})) {
    const rest = measure(R.joint, R.side, getRest);
    if (rest == null) { console.warn(`wrinkles: ${name}: bones not found`); continue; }
    regions[name] = { ...R, rest, w: 0, bend: 0 };
  }
  const mats = [];
  // a material another figure already drives (runtime variants share one parse of the glb, and an untinted garment's
  // material with it: src/variants.js): this figure gets its own copy, else its folds would follow the other's pose
  // (Material.copy keeps the maps and userData, not onBeforeCompile; STL movers, 2026-12-04)
  const own = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const list = [].concat(o.material);
    let swapped = false;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m?.userData?.wrinklesOn || own.has(m) || [...own.values()].includes(m)) continue;
      const c = m.clone(); c.userData.wrinklesOn = false; own.set(m, c);
    }
    for (let i = 0; i < list.length; i++) if (own.has(list[i])) { list[i] = own.get(list[i]); swapped = true; }
    if (swapped) o.material = Array.isArray(o.material) ? list : list[0];
  });
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      const w = m?.userData?.wrinkles;
      if (!w || !m.normalMap || m.userData.wrinklesOn || !tex[w.map] || !tex[w.mask]) continue;
      const u = { uWMap: { value: tex[w.map] }, uWMask: { value: tex[w.mask] }, uWW: { value: new THREE.Vector4() }, uWScale: { value: w.scale ?? 1 } };
      const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = (sh, r) => {
        prev?.call(m, sh, r);
        Object.assign(sh.uniforms, u);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nuniform sampler2D uWMap, uWMask;\nuniform vec4 uWW;\nuniform float uWScale;')
          .replace('mapN.xy *= normalScale;', `{
            vec3 wN = texture2D( uWMap, vNormalMapUv ).xyz * 2.0 - 1.0;
            vec4 wM = texture2D( uWMask, vNormalMapUv ) * 2.0 - 1.0;
            float wc = dot( max( wM, 0.0 ), uWW );
            float ws = clamp( dot( max( - wM, 0.0 ), uWW ), 0.0, 1.0 );
            mapN.xy = mapN.xy * ( 1.0 - 0.75 * ws ) + uWScale * wc * mapN.z * wN.xy / max( wN.z, 0.25 );
          }
          mapN.xy *= normalScale;`);
      };
      m.customProgramCacheKey = () => `${key ? key.call(m) : ''}|wrinkles`;
      m.userData.wrinklesOn = true; m.needsUpdate = true;
      mats.push({ m, u, channels: w.channels || [] });
    }
  });
  if (!mats.length) return null;
  const update = (dt) => {
    const k = 1 - Math.exp(-Math.max(dt, 0) / 0.06);
    for (const R of Object.values(regions)) {
      const b = measure(R.joint, R.side, getNow);
      if (b == null) continue;
      R.bend = b - R.rest;
      const t = THREE.MathUtils.smoothstep(R.bend, R.deg[0], R.deg[1]);
      R.w += (t - R.w) * (dt > 0 ? k : 1);
    }
    for (const M of mats) {
      const v = M.u.uWW.value;
      v.set(...[0, 1, 2, 3].map((i) => (api.enabled ? regions[M.channels[i]]?.w || 0 : 0)));
    }
  };
  // (enabled false: the static map only; setScale(k): the posed folds' strength, to try values in the page)
  const api = { update, regions, mats: mats.map((M) => M.m.name), enabled: true, setScale: (k) => mats.forEach((M) => { M.u.uWScale.value = k; }) };
  update(0);
  return api;
}
