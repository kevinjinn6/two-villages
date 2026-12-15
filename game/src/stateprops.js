// State props: a scene state's own models from a runtime sidecar glb, lit live beside the bake until the next bake carries
// them (Shek Tsai Leng's emptied state: steel sheets over 19 doors, pale rings where Y1's gone vats stood, stacks of lids, a vat
// on its side; tools/blender/export_stl_sidecar.py). note_by: claude, 2026-11-25 (unattended session), a draft for the author.
//
// The sidecar's meshes tagged extras sidecar_state (or listed in its scene extras state_b_nodes) go into one group named by
// cfg.group (default bk_stl_state_b, the name the next bake gives them), so the scene file's states.<name>.show finds them as
// it would the bake's node; the page hides them at load and shows them in their state. If the main glb already has a node of
// that name (the bake has them), the sidecar's models are not used.
// Lit as the soft props (game/src/softprops.js propMaterial): the scene's sun and sky lights (they light only live things),
// the sun's shadow map (the baked buildings cast into it), the clouds' moving shade (atmosphere.addCloudShadows), and the sky
// share each piece sees (a cone of rays up on the walk's collider, once at load). A base colour the exporter flattened from a
// noise -> colour ramp (material extras sp_ramp, sp_noise_scale) gets its variation back from the soft props' own-work
// grime noise, in world space. Not walked into (the doors they seal are walls already; the Y1 pieces are behind the gate).
// Tier: dramatised (the emptied state), forms analogue (the glb's own extras say so, node by node).
import * as THREE from 'three';

const E0 = 828000, N0 = 841430;   // the shared origin (CLAUDE.md section 5): x = E - E0, z = N0 - N

// NAMED PARTS of the baked model's merged groups (scene file parts:, 2026-11-25, the y1 agent; the author: "it should be open
// to see the soy sauce vats"). A bake merges a whole collection into one node of many primitives (bk_stl_lane holds the lane's
// dressing AND STL-Y1's west wall and barred gate), so no node name hides one thing. A rule
//   <name>: { mesh: <regex on the node or its parent>, en: [E0, N0, E1, N1], y?: [y0, y1] }
// gathers every primitive whose triangles ALL lie inside that EPSG:2326 box (and heights in mPD) into a new group <name>,
// a sibling under the same parent, with the parent's extras copied (its lightmap and atlas, so the bake's light still
// finds them). The scene file's states then hide or show <name> like any node (states.<s>.show / hide; a later state's
// show list is hidden at load and not walked into). Run once, before the collision and the atmosphere are built.
// Returns { <name>: { primitives, triangles } }; a rule that takes nothing is reported, never guessed.
export function groupParts(root, rules = {}) {
  const out = {}, v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  for (const [name, R] of Object.entries(rules)) {
    const re = new RegExp(R.mesh || '.'), [e0, n0, e1, n1] = R.en, [y0, y1] = R.y || [-1e9, 1e9];
    const x0 = e0 - E0, x1 = e1 - E0, z0 = N0 - n1, z1 = N0 - n0;
    const take = [];
    root.traverse((o) => {
      if (!o.isMesh || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
      const p = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : p.count;
      if (!n) return;
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
        if (v.x < x0 || v.x > x1 || v.z < z0 || v.z > z1 || v.y < y0 || v.y > y1) return;
      }
      take.push(o);
    });
    let tris = 0;
    const groups = new Map();
    for (const o of take) {
      const par = o.parent;
      let g = groups.get(par);
      if (!g) {
        g = new THREE.Group(); g.name = name; g.userData = { ...(par.userData || {}), part_of: par.name, part: name };
        par.add(g); groups.set(par, g);
      }
      g.add(o);   // (identity group under the same parent: the primitive's own transform is kept)
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    }
    out[name] = { primitives: take.length, triangles: tris, from: [...groups.keys()].map((p) => p.name) };
  }
  return out;
}

// FACES THE SCENE FILE DROPS (scene file drop_faces: <name>: { mesh: <regex>, en: [E0, N0, E1, N1], y: [mPD0, mPD1], normal: [E, N, up], why },
// 2026-11-27, the author: "do the runtime fix for the black bands"): every triangle of a matching mesh whose three corners
// lie inside the box is collapsed to nothing (its indices point at one corner), so a baked fault can be taken out of the game
// before the scene file is fixed and baked again. The merged groups are one mesh, so parts: (whole primitives) can't do it.
// normal (optional): only triangles facing that way (EPSG:2326 east, north, up; within ~25 deg), e.g. a box's inward faces
// beside a coplanar outward skin. Returns { <name>: { triangles, meshes } }; a rule that drops nothing is the caller's to
// report. ?dropfaces=0 to compare
export function dropFaces(root, rules = {}) {
  const out = {}, v = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  root.updateMatrixWorld(true);
  for (const [name, R] of Object.entries(rules)) {
    const re = new RegExp(R.mesh || '.'), [e0, n0, e1, n1] = R.en, [y0, y1] = R.y || [-1e9, 1e9];
    const x0 = e0 - E0, x1 = e1 - E0, z0 = N0 - n1, z1 = N0 - n0;
    const want = R.normal ? new THREE.Vector3(R.normal[0], R.normal[2], -R.normal[1]).normalize() : null;   // (E, N, up) -> three's (x, y, z)
    const inside = (p, i, m) => { v.fromBufferAttribute(p, i).applyMatrix4(m); return v.x >= x0 && v.x <= x1 && v.z >= z0 && v.z <= z1 && v.y >= y0 && v.y <= y1; };
    const facing = (p, a, b, c, m) => {
      if (!want) return true;
      A.fromBufferAttribute(p, a).applyMatrix4(m); B.fromBufferAttribute(p, b).applyMatrix4(m); C.fromBufferAttribute(p, c).applyMatrix4(m);
      B.sub(A); C.sub(A); B.cross(C);
      return B.lengthSq() > 0 && B.normalize().dot(want) > 0.9;
    };
    let tris = 0; const meshes = [];
    root.traverse((o) => {
      if (!o.isMesh || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
      const g = o.geometry, p = g.attributes.position, idx = g.index;
      if (!idx) return;   // (every baked group is indexed)
      let n = 0;
      for (let t = 0; t < idx.count; t += 3) {
        const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
        if (a === b && b === c) continue;
        if (inside(p, a, o.matrixWorld) && inside(p, b, o.matrixWorld) && inside(p, c, o.matrixWorld) && facing(p, a, b, c, o.matrixWorld)) { idx.setX(t + 1, a); idx.setX(t + 2, a); n++; }
      }
      if (n) { idx.needsUpdate = true; tris += n; meshes.push(o.name); }
    });
    out[name] = { triangles: tris, meshes };
  }
  return out;
}

// AN ITEM'S OWN MODEL, made at load (scene file items: <key>: { node, model: { sidecar, at, yaw_deg } }, 2026-11-25, the y1
// agent): a copy of one of the sidecar's pieces (a vat lid of Y1's stacks) set on a marker's foot, named <node> under the
// main model's root, so the items' code shows and hides it like a baked node (and items.returned copies it). Lit live as the
// sidecar's pieces are. Without the sidecar (or the piece) a plain cone of the lid's size stands in, so the errand still plays.
export function placeItemModel({ root, name, model, marker, sidecar = null }) {
  const srcs = [];   // every primitive of that node (a lid is three: its cone, rim and band)
  for (const r of [].concat(sidecar || [])) r?.traverse((o) => {
    if (o.isMesh && !srcs.includes(o) && (o.name === model.sidecar || o.parent?.name === model.sidecar || o.userData.sidecarNode === model.sidecar)) srcs.push(o);
  });
  const node = new THREE.Group();
  if (srcs.length) {
    for (const src of srcs) {
      src.updateWorldMatrix(true, false);
      const m = new THREE.Mesh(src.geometry, src.material);
      src.matrixWorld.decompose(m.position, m.quaternion, m.scale);
      m.castShadow = true; m.receiveShadow = true; m.userData = { noCollide: true, itemModel: true };
      node.add(m);
    }
  } else {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.32, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x77736a, roughness: 0.9, side: THREE.DoubleSide }));
    m.castShadow = true; m.userData = { noCollide: true, itemModel: true };
    node.add(m);
  }
  node.updateMatrixWorld(true);
  const c = new THREE.Box3().setFromObject(node).getCenter(new THREE.Vector3());
  for (const m of node.children) m.position.sub(c);   // centred on the group's origin, so the yaw turns it in place
  node.name = name;
  node.userData = { noCollide: true, itemModel: true, tier: 'analogue (the vat lid of the shared vat model; placed by the errand, dramatised)' };
  if (model.yaw_deg) node.rotation.y = THREE.MathUtils.degToRad(model.yaw_deg);
  node.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(node);
  node.position.set(marker.x, (marker.y ?? 0) - box.min.y + (model.lift_m ?? 0), marker.z);
  root.add(node);
  return { node, from: srcs.length ? `sidecar ${model.sidecar} (${srcs.length} primitives)` : 'a stand-in cone (no sidecar piece)' };
}

export class StateProps {
  // gltf: the sidecar (already parsed); root: the main scene model (to see whether the bake has the group); grime: a url
  constructor({ scene, gltf, root = null, atmo = null, col = null, cfg = {}, grime = null }) {
    Object.assign(this, { scene, gltf, root, atmo, col, cfg, grimeUrl: grime });
    this.name = cfg.group || 'bk_stl_state_b';
    this.state = cfg.state || 'b';
    this.group = new THREE.Group(); this.group.name = this.name; this.group.visible = false;
    // cfg.split { <group name>: <regex on the piece's node name> } (2026-11-25, the y1 agent): pieces that come on in a state of
    // their own go in a group of their own (Y1's rings, lid stacks and fallen vat: bk_stl_y1_late, when the player comes back
    // with the lid, before the whole village empties). Each such group is shown by name like the main one
    this.splits = Object.entries(cfg.split || {}).map(([n, re]) => {
      const g = new THREE.Group(); g.name = n; g.visible = false;
      return { g, re: new RegExp(re) };
    });
    this.log = { meshes: 0, tris: 0, skipped: null };
  }

  // a group of these models by its name (the main one or a split's), null if none (or the bake has them)
  groupNamed(n) {
    if (this.log.skipped) return null;
    if (n === this.name) return this.group;
    return this.splits.find((s) => s.g.name === n)?.g || null;
  }

  load() {
    const t0 = performance.now();
    if (this.root?.getObjectByName(this.name)) { this.log.skipped = `the scene model has ${this.name} (baked): the sidecar's not used`; return this; }
    const ex = this.gltf.scene.userData || {};
    let listed = [];
    try { listed = typeof ex.state_b_nodes === 'string' ? JSON.parse(ex.state_b_nodes) : (ex.state_b_nodes || []); } catch (e) { listed = []; }
    this.gltf.scene.updateMatrixWorld(true);
    const take = [];
    this.gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const n = o.userData.sidecar_state ? o : o.parent;
      const tagged = n?.userData?.sidecar_state === this.state || listed.includes(o.name) || listed.includes(n?.name);
      if (tagged) take.push(o);
    });
    let grime = null;
    if (this.grimeUrl) { grime = new THREE.TextureLoader().load(this.grimeUrl); grime.wrapS = grime.wrapT = THREE.RepeatWrapping; }
    const mats = new Map();
    for (const o of take) {
      const m = o.matrixWorld.clone();
      // its node's name, read BEFORE it leaves its parent (2026-11-25, the y1 agent: read after, a multi-primitive node's pieces,
      // the lid stacks' vat_hat_stl*, took their own mesh names, so the gain and the split never matched them)
      const nodeName = o.userData.sidecar_state ? o.name : (o.parent?.name || o.name);
      o.parent.remove(o);
      o.matrix.copy(m); o.matrix.decompose(o.position, o.quaternion, o.scale);
      o.castShadow = false; o.receiveShadow = true;   // bake_no_cast: their shade is the next bake's job
      o.userData.noCollide = true; o.userData.sidecarModel = true;
      const sky = this.openness(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).add(new THREE.Vector3(0, 0.3, 0)));
      // cfg.gain { <node name start>: k } (2026-11-25): a piece's colour scaled, where live light reads it paler than the bake
      // round it (Y1's rings in the slab's baked light)
      const gk = Object.entries(this.cfg.gain || {}).find(([k]) => nodeName.startsWith(k))?.[1] ?? 1;
      o.material = [].concat(o.material).map((mt) => {
        const key = `${mt.uuid}|${sky.toFixed(2)}|${gk}`;
        if (!mats.has(key)) mats.set(key, this.material(mt.clone(), sky, grime, gk));
        return mats.get(key);
      });
      if (o.material.length === 1) o.material = o.material[0];
      o.userData.sidecarNode = nodeName;   // (its node's name, kept: the piece's own mesh name is the model's, e.g. a lid's)
      (this.splits.find((s) => s.re.test(nodeName))?.g || this.group).add(o);
      this.log.meshes++;
      this.log.tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    }
    this.scene.add(this.group);
    for (const s of this.splits) { this.scene.add(s.g); this.log[s.g.name] = s.g.children.length; }
    try {
      this.log.clouds = this.atmo?.addCloudShadows?.(this.group) ?? 0;
      for (const s of this.splits) this.log.clouds += this.atmo?.addCloudShadows?.(s.g) ?? 0;
    } catch (e) { console.warn('stateprops clouds:', e.message); }
    this.log.materials = mats.size;
    this.log.ms = Math.round(performance.now() - t0);
    console.info('stateprops:', JSON.stringify(this.log));
    return this;
  }

  // the live material: the sky share it sees, no environment map (the sky light does it), the ramp's variation in world space
  material(m, sky, grime, gain = 1) {
    const ex = m.userData || {};
    let ramp = null;
    try { ramp = typeof ex.sp_ramp === 'string' ? JSON.parse(ex.sp_ramp) : ex.sp_ramp; } catch (e) { ramp = null; }
    const c0 = ramp && new THREE.Color().setRGB(...ramp[0], THREE.LinearSRGBColorSpace), c1 = ramp && new THREE.Color().setRGB(...ramp[1], THREE.LinearSRGBColorSpace);
    const scale = ex.sp_noise_scale ?? 4;
    m.envMapIntensity = 0;
    m.metalness = Math.min(m.metalness ?? 0, 0.2);
    const U = { uStSky: { value: sky }, uStGrime: { value: grime }, uStC0: { value: c0 || new THREE.Color(1, 1, 1) }, uStC1: { value: c1 || new THREE.Color(1, 1, 1) },
      uStScale: { value: scale / 3 } };
    const useRamp = !!(ramp && grime);
    if (useRamp) m.color.setRGB(1, 1, 1);
    m.color.multiplyScalar(gain);
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vStW;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvStW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vStW; uniform float uStSky; uniform sampler2D uStGrime; uniform vec3 uStC0; uniform vec3 uStC1; uniform float uStScale;')
        .replace('#include <lights_fragment_end>', 'irradiance *= uStSky;\n#include <lights_fragment_end>');
      if (useRamp) {
        sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          {   // the ramp's two stops mixed by a world-space noise (both projections, so walls and the ground both vary)
            vec2 a = texture2D(uStGrime, vStW.xz * uStScale * 0.5).rg, b = texture2D(uStGrime, vec2(vStW.x + vStW.z, vStW.y) * uStScale * 0.5).rg;
            float n = clamp(0.5 * (a.r + b.r) + 0.35 * (a.g - 0.5), 0.0, 1.0);
            diffuseColor.rgb *= mix(uStC0, uStC1, smoothstep(0.25, 0.75, n));
          }`);
      }
    };
    m.customProgramCacheKey = () => `stateprops|${useRamp ? 'r' : ''}`;
    m.needsUpdate = true;
    return m;
  }

  // the share of the sky a piece sees: 9 rays up a 40-degree cone on the walk's collider (as softprops.js)
  openness(p) {
    const C = this.col;
    if (!C?.raycast) return 1;
    let open = 0;
    const d = new THREE.Vector3();
    for (let k = 0; k < 9; k++) {
      const a = k * 0.785, t = k === 8 ? 0 : 0.64;
      d.set(Math.sin(a) * t, 1, Math.cos(a) * t).normalize();
      if (!C.raycast(p, d, 30)) open++;
    }
    return 0.4 + 0.6 * open / 9;
  }

  stats() { return { ...this.log, name: this.name, state: this.state, visible: this.group.visible }; }
}
