// Runtime variants of a built character (2026-12-01, the author: "start runtime variants"; note_by: claude). The far and
// background people of Shek Tsai Leng (walkers, cyclist, hawker, the second mover, the yard workers) reuse the glb of a built
// character (the mover, the Y1 worker) with a few changes made when the figure is made, so no new file ships:
//   scale  a factor on height and build (0.95-1.06)
//   tint   { <material name part>: '#rrggbb' | { flat: '#rrggbb' } }  matched on the material's name, case-insensitive.
//          '#rrggbb' multiplies the cloth's colour texture (darkens and shifts it; pale tints read best); { flat } swaps the
//          colour texture for that plain colour and keeps the normal map (folds), so a shirt can change colour outright
//   hide   [<mesh name part>]  meshes left out (the towel, the gloves, the phone, the hat)
// One parse of the glb is shared by every variant of it: each figure gets its own skinned copy (the same geometry and
// textures) and its own copies of the materials it tints. Faces and hair are the base's: use these for people seen from
// 8 m or more; near people get a built variant. Tier: dramatised, like the base.
import * as THREE from 'three';

const SHARED = new Map();   // glb url -> the one parsed gltf (a promise)
export const sharedGlb = (url, load) => { if (!SHARED.has(url)) SHARED.set(url, load(url)); return SHARED.get(url); };

// SkeletonUtils.clone (three r160), for a skinned model: a copy whose skeleton is its own (one per source skeleton, r31)
export function cloneModel(source) {
  const src = new Map(), dst = new Map();
  const clone = source.clone();
  const walk = (a, b) => { src.set(b, a); dst.set(a, b); for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]); };
  walk(source, clone);
  // (r31, 2026-12-08; note_by: claude) ONE skeleton copy per source skeleton, as the parse itself has (GLTFLoader caches a
  // skin's Skeleton for all its meshes). Each skinned mesh had its own copy over the same bones: three computes a skeleton's
  // bone matrices and uploads its bone texture once per render per skeleton, so a variant of ~20 parts did that ~20 times a
  // frame (measured, emulated Quest 2: ~400-500 bone-texture uploads a second in the lane). The same bones, inverses and
  // bind matrices: the pose drawn is the same. ?skelshare=0: a copy per mesh, as before (to compare)
  const share = typeof location === 'undefined' || new URLSearchParams(location.search).get('skelshare') !== '0';
  const skels = new Map();
  clone.traverse((n) => {
    if (!n.isSkinnedMesh) return;
    const s = src.get(n);
    let k = share ? skels.get(s.skeleton) : null;
    if (!k) { k = s.skeleton.clone(); k.bones = s.skeleton.bones.map((b) => dst.get(b)); skels.set(s.skeleton, k); }
    n.skeleton = k;
    n.bindMatrix.copy(s.bindMatrix);
    n.bind(n.skeleton, n.bindMatrix);
  });
  return clone;
}

export function applyVariant(model, v = {}) {
  if (v.scale && v.scale !== 1) model.scale.multiplyScalar(v.scale);
  const hide = (v.hide || []).map((s) => s.toLowerCase());
  const tints = Object.entries(v.tint || {}).map(([k, c]) => [k.toLowerCase(), typeof c === 'string' ? { mul: new THREE.Color(c) } : { flat: new THREE.Color(c.flat) }]);
  const copies = new Map();   // an original material -> its copy, so meshes that shared one still do
  model.traverse((o) => {
    if (!o.isMesh) return;
    const nm = (o.name || '').toLowerCase();
    if (hide.some((h) => nm.includes(h))) { o.visible = false; return; }
    if (!tints.length) return;
    const mats = [].concat(o.material).map((m) => {
      const hit = tints.find(([k]) => (m.name || '').toLowerCase().includes(k));
      if (!hit) return m;
      if (!copies.has(m)) {
        const c = m.clone(), t = hit[1];
        if (t.flat) { c.map = null; c.color.copy(t.flat); } else c.color.multiply(t.mul);
        copies.set(m, c);
      }
      return copies.get(m);
    });
    o.material = Array.isArray(o.material) ? mats : mats[0];
  });
}
