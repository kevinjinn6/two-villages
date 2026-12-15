// The stand-in mannequin: a neutral grey body of capsules that rides the bones of a stand-in rig (bones and clips only,
// game/assets/characters/standin/rig_*.glb, made by tools/make_standin_rigs.py from the game's character glbs), so a
// person with no model of their own yet moves as a person and the motion can be judged. note_by: claude, 2026-11-25
// (unattended session), a draft for the author.
//
// - nobody's look: capsules only (no face, hair or clothes); one grey, a little lighter or darker per person
// - one skinned mesh per person (each capsule bound rigidly to its bone): one draw call, ~3k triangles, and it goes through
//   the people's own lighting and shadows (atmosphere.js lightPerson / peopleShadows: its Foot / ToeBase bones are Bones)
// - each clip plays on the rig it was made for (no retargeting); a rig keeps its source's bone lengths and nothing else
// - stride(): the speed at which a walk clip's feet don't slide (from the clip itself), for the route follower
// Tier: analogue (a stand-in). Use: const m = await loadMannequin(url); const { scene, clips, stride } = m.make(grey)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const P = 'mixamorig';
// [bone, to (a bone, or [bone it extends, metres]), radius]: each capsule is bound to its first bone
const SEGS = [
  ['Hips', 'Spine', 0.12], ['Spine', 'Spine1', 0.125], ['Spine1', 'Spine2', 0.135], ['Spine2', 'Neck', 0.14],
  ['Neck', 'Head', 0.055], ['Head', ['Neck', 0.17], 0.098],
  ['Hips', 'LeftUpLeg', 0.1], ['Hips', 'RightUpLeg', 0.1],
  ['Spine2', 'LeftArm', 0.075], ['Spine2', 'RightArm', 0.075],
  ...['Left', 'Right'].flatMap((s) => [
    [`${s}Arm`, `${s}ForeArm`, 0.052], [`${s}ForeArm`, `${s}Hand`, 0.042], [`${s}Hand`, `${s}HandMiddle1`, 0.036],
    [`${s}HandMiddle1`, `${s}HandMiddle3`, 0.026],
    [`${s}UpLeg`, `${s}Leg`, 0.078], [`${s}Leg`, `${s}Foot`, 0.056], [`${s}Foot`, `${s}ToeBase`, 0.048], [`${s}ToeBase`, [`${s}Foot`, 0.07], 0.038],
  ]),
];

const cache = new Map();
export function loadMannequin(url) {
  if (!cache.has(url)) cache.set(url, new GLTFLoader().loadAsync(url).then((g) => new Mannequin(g, url)));
  return cache.get(url);
}

// the rig's plain nodes as Bones (the rig glb has no skin, so the loader made Object3Ds), names kept for the clips
function asBones(o) {
  const b = new THREE.Bone();
  b.name = o.name; b.position.copy(o.position); b.quaternion.copy(o.quaternion); b.scale.copy(o.scale);
  for (const c of [...o.children]) b.add(asBones(c));
  return b;
}

class Mannequin {
  constructor(gltf, url) {
    this.url = url;
    this.clips = gltf.animations;
    const src = gltf.scene.getObjectByName('standin_rig') || gltf.scene.children[0];
    const hips = src.getObjectByName(`${P}Hips`);
    this.src = { hips, rigRoot: src };
    const root = new THREE.Group(), rigRoot = new THREE.Group();
    rigRoot.position.copy(src.position); rigRoot.quaternion.copy(src.quaternion); rigRoot.scale.copy(src.scale);
    rigRoot.add(asBones(hips)); root.add(rigRoot);
    root.updateMatrixWorld(true);
    const bones = []; rigRoot.traverse((o) => { if (o.isBone) bones.push(o); });
    const idx = new Map(bones.map((b, i) => [b.name, i]));
    const at = (n) => root.getObjectByName(P + n)?.getWorldPosition(new THREE.Vector3());
    const geos = [];
    for (const [a, to, r] of SEGS) {
      const A = at(a); if (!A) continue;
      let B;
      if (Array.isArray(to)) { const from = at(to[0]); if (!from) continue; B = A.clone().add(A.clone().sub(from).normalize().multiplyScalar(to[1])); }
      else B = at(to);
      if (!B) continue;
      const d = B.clone().sub(A), len = d.length();
      if (len < 1e-3) continue;
      const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 0.6), 3, 10);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().divideScalar(len)));
      g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
      const n = g.attributes.position.count, bi = idx.get(P + a);
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4).map((_, k) => (k % 4 === 0 ? bi : 0)), 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, k) => (k % 4 === 0 ? 1 : 0)), 4));
      g.deleteAttribute('uv');
      geos.push(g);
    }
    this.geo = mergeGeometries(geos);
    this.src = { hips, rigRoot: src };
    this.inverses = new THREE.Skeleton(bones).boneInverses;   // the bind pose (the rig at rest, the root at the origin)
    this.tris = this.geo.index.count / 3;
    this.strideCache = new Map();
  }

  // a fresh copy: the rig's bones (as Bones) under a root, the shared body geometry bound to them
  instance() {
    const root = new THREE.Group(); root.name = 'standin_mannequin';
    const S = this.src.rigRoot, rigRoot = new THREE.Group(); rigRoot.name = 'standin_rig';
    rigRoot.position.copy(S.position); rigRoot.quaternion.copy(S.quaternion); rigRoot.scale.copy(S.scale);
    rigRoot.add(asBones(this.src.hips));
    root.add(rigRoot);
    const bones = []; rigRoot.traverse((o) => { if (o.isBone) bones.push(o); });
    const mesh = new THREE.SkinnedMesh(this.geo, new THREE.MeshStandardMaterial({ color: 0x6b6b6b, roughness: 0.8 }));
    mesh.name = 'standin_mannequin_body';
    root.add(mesh);
    mesh.bind(new THREE.Skeleton(bones, this.inverses.map((m) => m.clone())), new THREE.Matrix4());
    return root;
  }

  // a person: their own copy of the rig and body, their own grey (0..1 lightness offset), the clips by name
  make(shade = 0) {
    const scene = this.instance();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.color.setRGB(0.3, 0.3, 0.3).offsetHSL(0, 0, shade * 0.08);
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    });
    scene.userData.standIn = true;
    return { scene, clips: this.clips, stride: (name) => this.stride(name) };
  }

  // the speed (m/s) at which a walk clip's planted feet keep still on the ground: the clip sampled 60 times; a foot's
  // travel along the walk direction (hips' local forward, +Z) from its furthest forward to its furthest back, twice per
  // cycle (two steps), over the clip's duration
  stride(name = 'walk') {
    if (this.strideCache.has(name)) return this.strideCache.get(name);
    const clip = this.clips.find((c) => c.name === name);
    let v = null;
    if (clip) {
      const s = this.instance(); s.updateMatrixWorld(true);
      const mx = new THREE.AnimationMixer(s), act = mx.clipAction(clip); act.play();
      const hips = s.getObjectByName(`${P}Hips`), feet = ['LeftFoot', 'RightFoot'].map((n) => s.getObjectByName(P + n));
      const range = feet.map(() => [Infinity, -Infinity]), p = new THREE.Vector3(), h = new THREE.Vector3();
      for (let i = 0; i < 60; i++) {
        mx.setTime(clip.duration * i / 60); s.updateMatrixWorld(true);
        hips.getWorldPosition(h);
        feet.forEach((f, k) => { const z = f.getWorldPosition(p).z - h.z; range[k][0] = Math.min(range[k][0], z); range[k][1] = Math.max(range[k][1], z); });
      }
      const sweep = (range[0][1] - range[0][0] + range[1][1] - range[1][0]) / 2;
      v = sweep * 2 / clip.duration;
    }
    this.strideCache.set(name, v);
    return v;
  }
}
