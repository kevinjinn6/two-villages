// Soft props: the laundry, lines, bamboo poles, pegs, hangers and tarps of a scene, as one runtime-lit glb beside the
// bake (game/assets/softprops/<scene>-softprops.glb, made by tools/blender/make_softprops_stl.py). note_by: claude,
// 2026-11-25 (unattended session), a draft for the author.
//
// Why (the author, 2026-11-25): "small things like the hanging laundry don't look like real fabric clothes". The scene's
// laundry was a block-out baked into bk_stl_clutter; there is no Shek Tsai Leng bake until the layout settles, so the
// real garments (cloth-simulated in Blender, CC0 fabrics) are drawn live:
//   - the placeholder triangles are hidden: the glb's scene extras `placeholders` give boxes (three axes) and the mesh
//     name; a triangle of such a mesh with all three corners in a box is collapsed (drawn as nothing; walked as before)
//   - one merged mesh per fabric (5) + hardware (lines, pegs, hangers) + bamboo + the tarp: ~8 draw calls
//   - sway in the vertex shader: the wind from the scene's clouds (atmosphere clouds.wind_deg, towards), gentle and
//     different per piece, nothing at the pegs (the weight grows with the drop below the hang point)
//   - thin-fabric light: a back-lit term (the sun behind the cloth glows through it, the 17:15 sun is low), two-sided
//   - lit as the people are (atmosphere.js lightPerson / addCloudShadows): the scene's sun and sky lights (they light
//     only live things), the sun's shadow map (the baked buildings cast into it), the clouds' moving shade, and the sky
//     share cut by each piece's own openness (a cone of rays up on the walk's collider, once at load)
//   - setState(name): everything goes in an emptied state (cfg.empty_states, default ['b']) but what the glb marks
//     sp_state 'both' (one bare pole at her window, the tarp)
// Tier: analogue (CC0 fabrics, modelled garments), placement inferred (docs/stl_scene_brief.md). Its cost: see stats().
//
// Use (the page): const sp = await new SoftProps({ scene, root: ENV.scene, atmo, col: walker.col, url, cfg }).load();
//   sp.setState('b') at a state swap (it also answers the page's 'gpnt:scene' state events by itself)
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PRINT = { plain: 0, floral: 1, stripes_h: 2, stripes_side: 3, rwb: 4, leafy: 5 };
const srgb = (a) => new THREE.Color().setRGB(a[0], a[1], a[2], THREE.SRGBColorSpace);

// the sway, the per-piece colour and the openness: the garments' vertex additions
const VERT_PARS = /* glsl */`
attribute vec3 aTint; attribute vec3 aTint2; attribute vec4 aSway; attribute vec2 aSwing; attribute vec3 aLook; attribute vec2 aUv0; attribute vec2 aUv1;
attribute vec2 aSpBase; attribute float aSpGrime;
uniform float uSpTime; uniform float uSpSwayK;
varying vec3 vSpTint; varying vec3 vSpTint2; varying vec3 vSpLook; varying vec2 vSpMet; varying vec2 vSpPat; varying vec3 vSpBase; varying float vSpY;
varying vec3 vSpRip; varying vec4 vSpRipW; varying float vSpDrop;
`;
// aSway: (hang point y, drop length (<0: a tarp, weight from its pattern), phase, amplitude m); aSwing: the swing
// direction (xz, scaled by how square the wind meets the cloth); aLook: (print, fade, sky openness)
const VERT_SWAY = /* glsl */`
  vSpTint = aTint; vSpTint2 = aTint2; vSpLook = aLook; vSpMet = aUv0; vSpPat = aUv1; vSpBase = vec3(aSpBase, aSpGrime); vSpY = transformed.y;
  {
    float sw = aSway.y > 0.0 ? clamp((aSway.x - transformed.y) / aSway.y, 0.0, 1.0) : sin(3.14159 * aUv1.x) * sin(3.14159 * aUv1.y);
    sw = pow(sw, 1.35);
    float ph = aSway.z, t = uSpTime;
    float gust = 0.55 + 0.45 * sin(t * 0.29 + ph * 0.37) * sin(t * 0.13 + 1.3 + ph * 0.11);
    float s = 0.7 * sin(t * 1.6 + ph) + 0.3 * sin(t * 2.9 + ph * 1.9 + transformed.y * 4.0);
    float a = aSway.w * uSpSwayK * sw;
    transformed += vec3(aSwing.x, 0.0, aSwing.y) * a * (0.65 * gust + 0.35 * s);
    transformed.y += a * 0.2 * sw * gust;
    transformed += objectNormal * a * 0.22 * sin(t * 5.1 + ph * 2.3 + transformed.x * 7.0 + transformed.z * 5.0);
    vSpRip = transformed; vSpRipW = vec4(aSwing, sw * gust, ph);
    vSpDrop = aSway.y > 0.0 ? clamp((aSway.x - position.y) / aSway.y, 0.0, 1.0) : -1.0;   // (the drape folds: how far below the pegs, at rest)   // (the ripples: where, the wind's way, how free and how gusty, the phase)
  }
`;
const FRAG_PARS = /* glsl */`
uniform sampler2D uSpDR; uniform sampler2D uSpFloral; uniform sampler2D uSpGrimeTex; uniform float uSpTile; uniform float uSpThin; uniform vec3 uSpLeaf; uniform vec3 uSpHeart; uniform vec3 uSpBlue; uniform vec3 uSpStem;
varying vec3 vSpTint; varying vec3 vSpTint2; varying vec3 vSpLook; varying vec2 vSpMet; varying vec2 vSpPat; varying vec3 vSpBase; varying float vSpY;
varying vec3 vSpRip; varying vec4 vSpRipW; uniform float uSpRipple; uniform float uSpTime;
varying float vSpDrop; uniform float uSpFolds;
`;
// the cloth's colour: its tint, a print (floral: the own-work mask; stripes), sun-fading, and the fabric's weave
const FRAG_MAP = /* glsl */`
  vec4 dr = texture2D(uSpDR, vSpMet / uSpTile);
  vec3 base = vSpTint;
  if (vSpLook.x > 0.5 && vSpLook.x < 1.5) {
    vec3 fl = texture2D(uSpFloral, vSpMet / 0.26).rgb;
    base = mix(base, vSpTint2, fl.r); base = mix(base, uSpLeaf, fl.g * 0.9); base = mix(base, uSpHeart, fl.b);
  } else if (vSpLook.x > 1.5 && vSpLook.x < 2.5) {
    base = mix(base, vSpTint2, smoothstep(0.42, 0.5, abs(fract(vSpMet.y / 0.024) - 0.5) * 2.0));
  } else if (vSpLook.x > 2.5 && vSpLook.x < 3.5) {
    float e = min(vSpPat.x, 1.0 - vSpPat.x);
    base = mix(base, vSpTint2, step(e, 0.075) * step(0.012, e) * step(0.45, fract(e / 0.025)));
  } else if (vSpLook.x > 3.5 && vSpLook.x < 4.5) {   // the red-white-blue woven bag: bands both ways, a check
    float a = fract(vSpMet.x / 0.13), b = fract(vSpMet.y / 0.13);
    vec3 ca = a < 0.2 ? vSpTint2 : (a < 0.5 ? base : (a < 0.7 ? uSpBlue : base));
    vec3 cb = b < 0.2 ? vSpTint2 : (b < 0.5 ? base : (b < 0.7 ? uSpBlue : base));
    base = mix(ca, cb, 0.5);
  } else if (vSpLook.x > 4.5) {   // a leaf: pale stem to green blade
    base = mix(uSpStem, base, smoothstep(0.0, 0.5, vSpPat.y));
  }
  {   // grime: dirtier towards the ground, stains from an own-work noise (the kit; garments carry none)
    float hb = clamp((vSpY - vSpBase.x) / max(vSpBase.y, 0.05), 0.0, 1.0);
    vec2 gt = texture2D(uSpGrimeTex, vSpMet * 0.6).rg;
    float dirt = vSpBase.z * clamp(0.6 * (1.0 - smoothstep(0.0, 0.3, hb)) + 0.55 * gt.r + 0.3 * gt.g - 0.15, 0.0, 1.0);
    base = mix(base, base * vec3(0.5, 0.45, 0.38) + vec3(0.03, 0.025, 0.018), dirt);
  }
  float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
  base = mix(base, mix(vec3(l), base, 0.55) * 0.82 + vec3(0.10, 0.095, 0.08), vSpLook.y);   // sun-faded: paler, greyer
  diffuseColor.rgb *= base * mix(1.0, dr.r * 2.0, 0.55);
`;
// THE DRAWN KIT (2026-12-04, note_by: claude): the stools and washers are the scene file's pass-2 models (tools/blender/
// stl_fix_entrance_pass2_2026_12_04.py; put in this glb by make_softprops_stl.py --patch-glb), material spd_<model>__main with
// its own image: rgb = the wear that does not depend on the piece's colour (scratches, grime, the faded chalk), alpha = 1 - what
// multiplies the colour / 1.25 (the glb's scene extras drawn_kit). Each copy keeps its own colour (sp_roles main.tint) and a light
// share of its own sun-fade; the procedural grime and weave are not added (the image has them). The washer's alpha is 1 (drawn as is)
const DRAWN_SKY_MIN = 0.55;   // (drawnMaterial2: the least sky a drawn piece's ambient keeps; 2026-12-09)
const DRAWN_MAP = /* glsl */`
  vec4 spW = texture2D(map, vMapUv);
  vec3 base = vSpTint * (1.0 - spW.a) * 1.25 + spW.rgb;
  float l = dot(base, vec3(0.2126, 0.7152, 0.0722));
  base = mix(base, mix(vec3(l), base, 0.55) * 0.82 + vec3(0.10, 0.095, 0.08), vSpLook.y * 0.35);
  diffuseColor.rgb *= base;
`;
// thin fabric: the sun from behind comes through (each directional light, its shadow already in directLight.color)
// RIPPLES (2026-12-04; the author: "do the laundry ripples"; note_by: claude): small waves of fold running through each hanging
// garment with the scene's wind: two crossing travelling waves in the cloth's own space, stronger where it hangs free (the sway's
// weight) and in a gust, tilting the shading normal (a bump from the waves' screen-space slope), gone beyond ~18 m so they never
// shimmer. Light and shadow move across the fabric while the cloth itself only sways. Analogue. ?ripple=0 to compare
const RIPPLE = /* glsl */`
  if (uSpRipple > 0.0) {
    vec2 wd = length(vSpRipW.xy) > 1e-4 ? normalize(vSpRipW.xy) : vec2(1.0, 0.0), wp = vec2(-wd.y, wd.x);
    float t = uSpTime, ph = vSpRipW.w, along = dot(vSpRip.xz, wd), across = dot(vSpRip.xz, wp);
    float far = 1.0 - smoothstep(9.0, 18.0, length(vViewPosition));
    float amp = uSpRipple * 0.12 * (0.35 + 0.65 * clamp(vSpRipW.z, 0.0, 1.0)) * far;   // (~1 cm folds: their slope, not their height, is what shows)
    float f1 = along * 15.0 - t * 3.3 + vSpRip.y * 9.0 + ph, f2 = vSpRip.y * 24.0 - t * 4.6 + across * 13.0 + ph * 1.7, f3 = (along + across) * 31.0 - t * 6.1 + ph * 0.6;
    vec3 w3 = vec3(wd.x, 0.0, wd.y), p3 = vec3(wp.x, 0.0, wp.y), up = vec3(0.0, 1.0, 0.0);
    vec3 g = amp * (0.6 * cos(f1) * (15.0 * w3 + 9.0 * up) + 0.4 * cos(f2) * (24.0 * up + 13.0 * p3) + 0.25 * cos(f3) * 31.0 * (w3 + p3));   // the waves' slope, per metre
    vec3 gv = (viewMatrix * vec4(g, 0.0)).xyz;
    normal = normalize(normal - (gv - dot(gv, normal) * normal));
    // and the folds' own light and dark (in soft sky light a tilted normal hardly shows): lighter where a fold faces up and
    // with the wind, darker on its far side, travelling with it
    diffuseColor.rgb *= 1.0 + clamp(dot(g, normalize(w3 + up * 0.7)) * 0.9, -0.22, 0.22);
  }
`;
// DRAPE FOLDS (2026-12-07, the default since the author's "folds very good. make default for laundry"; the author on the ripple comparison: "any other way to make it more like real clothes? maybe
// its a little bit fixing the flatness?"; note_by: claude): a hanging garment's still folds, which the cloth's nearly flat mesh
// lacks: vertical waves across the line (two per piece, its own phase and spacing, 8-16 cm), shallow at the pegs and fanning
// deeper towards the hem, tilting the shading normal; the hollows darker (less sky reaches in), the crests a touch lighter. They
// ride with the sway (cloth space) and never travel, so nothing shimmers. Strength softprops.folds (3); ?clothlook=1 off. Analogue.
const FOLDS = /* glsl */`
  if (uSpFolds > 0.0 && vSpDrop >= 0.0) {
    vec2 wd = length(vSpRipW.xy) > 1e-4 ? normalize(vSpRipW.xy) : vec2(1.0, 0.0), wp = vec2(-wd.y, wd.x);
    float ph = vSpRipW.w, across = dot(vSpRip.xz, wp);
    float k1 = 6.2832 / (0.10 + 0.06 * fract(ph * 0.37)), k2 = k1 * 1.83;
    float d = smoothstep(0.0, 1.0, vSpDrop), A = uSpFolds * (0.25 + 0.75 * d);
    float a1 = k1 * across + ph * 3.1 + vSpDrop * 1.4, a2 = k2 * across + ph * 5.3 - vSpDrop * 2.2;
    float h = 0.65 * sin(a1) + 0.35 * sin(a2);                               // the fold's height, -1..1
    float sl = A * 0.55 * (0.65 * cos(a1) + 0.35 * 1.83 * cos(a2));          // its slope across the cloth
    vec3 gv = (viewMatrix * vec4(wp.x * sl, 0.0, wp.y * sl, 0.0)).xyz;
    normal = normalize(normal - (gv - dot(gv, normal) * normal));
    diffuseColor.rgb *= 1.0 + A * (0.10 * h - 0.08);                          // the hollows darker, the crests a little lighter
  }
`;
const TRANSMIT = /* glsl */`
    {
      float back = saturate(dot(-geometryNormal, directLight.direction));
      float thru = pow(saturate(dot(-geometryViewDir, directLight.direction)), 3.0);
      reflectedLight.directDiffuse += directLight.color * material.diffuseColor * RECIPROCAL_PI * uSpThin * back * (0.45 + 2.2 * thru);
    }
`;

function lightsWithTransmission() {
  const src = THREE.ShaderChunk.lights_fragment_begin, key = 'NUM_DIR_LIGHTS > 0';
  const at = src.indexOf(key);
  const call = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const i = src.indexOf(call, at);
  if (at < 0 || i < 0) return null;
  return src.slice(0, i + call.length) + TRANSMIT + src.slice(i + call.length);
}

// AFTER THE BAKE (2026-11-26, note_by: claude; the author: "you can do the soft props now"): the kinds that stand in both states
// are baked into the scene (tools/blender/make_softprops_bake_stl.py -> stl_softprops_import.py -> prompt_f_bake_stl group
// bk_stl_softprops). Once the scene's glb has that node, these pieces are not drawn here (the bake has their light, AO and
// contact shadows) but keep their collision (propsolids.js reads solidSrc); the baked node is never collided; their old
// placeholders' boxes are left alone (the scene file retired those placeholders); and, as the bake was made from the scene
// file that already follows this layout (moved pots and plants, no ghosts), the impostor moves and the ground repaint are off.
// The state-a kinds, the crates (alpha-cut model), laundry, lines, poles and the tarp stay runtime. Before the bake: a no-op.
// ?softpropsbaked=0 (or cfg.use_baked: false) draws everything as before. Keep BAKED_KINDS in step with make_softprops_bake_stl.py
const BAKED_KINDS = ['barrel', 'bucket', 'redbucket', 'gas', 'polybox', 'chair', 'pot', 'plant', 'tyre'];

export class SoftProps {
  constructor({ scene, root, atmo = null, col = null, url, cfg = {} }) {
    Object.assign(this, { scene, root: root || scene, atmo, col, url, cfg });
    this.group = new THREE.Group(); this.group.name = 'softprops';
    if (typeof window !== 'undefined') window.__softprops = this;   // (checks: the ripples' uniform, 2026-12-04)
    this.parts = [];   // { mesh, state }
    this.uniforms = { uSpTime: { value: 0 }, uSpSwayK: { value: cfg.sway ?? 1 },
      uSpRipple: { value: new URLSearchParams(location.search).get('ripple') === '0' ? 0 : (cfg.ripple ?? 1) },   // (the ripples' strength, scene file softprops.ripple; ?ripple=0 off)
      uSpFolds: { value: new URLSearchParams(location.search).get('clothlook') === '1' ? 0 : (cfg.folds ?? 3) } };   // (the drape folds, the author 2026-12-07: "folds very good. make default for laundry"; ?clothlook=1 the old flat look)
    this.state = null; this.hidden = 0; this.log = {};
  }

  async load() {
    const t0 = performance.now();
    this.baked = null;
    if (this.cfg.use_baked !== false && (typeof location === 'undefined' || new URLSearchParams(location.search).get('softpropsbaked') !== '0'))
      this.root.traverse((o) => { if (!this.baked && o.name === (this.cfg.baked_node || 'bk_stl_softprops')) this.baked = o; });
    // (2026-12-08, fix 11, note_by: claude) the household's soft props, gone in state b, bake into their own node from the next
    // bake (bk_stl_softprops_a, hidden in b): either node means the bake draws them
    this.bakedA = null;
    if (this.cfg.use_baked !== false) this.root.traverse((o) => { if (!this.bakedA && o.name === (this.cfg.baked_node_a || 'bk_stl_softprops_a')) this.bakedA = o; });
    if (!this.baked && this.bakedA) this.baked = this.bakedA;
    if (this.bakedA && this.bakedA !== this.baked) this.bakedA.traverse((c) => { c.userData.noCollide = true; });
    const bakedKinds = new Set(this.cfg.baked_kinds || BAKED_KINDS), notDrawn = new Set(this.cfg.not_drawn || []);
    if (this.baked) this.baked.traverse((c) => { c.userData.noCollide = true; });   // the runtime prisms are the collision
    const gltf = await new GLTFLoader().loadAsync(this.url);
    const ex = gltf.scene.userData || {};
    const fabrics = typeof ex.fabrics === 'string' ? JSON.parse(ex.fabrics) : (ex.fabrics || {});
    const base = new URL('tex/', this.url).href;
    const tl = new THREE.TextureLoader();
    const tex = (f, colour = false) => { const t = tl.load(base + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const floral = tex('floral.webp');
    this.grimeTex = tex('grime.webp');
    // the wind: towards the clouds' wind_deg (compass), as atmosphere.js moves the clouds
    const wdeg = this.cfg.wind_deg ?? this.atmo?.cfg?.clouds?.wind_deg ?? 45, wr = THREE.MathUtils.degToRad(wdeg);
    const wind = new THREE.Vector2(Math.sin(wr), -Math.cos(wr));
    // a piece set somewhere else at load (cfg.moves: { <node>: { x, y, z, yaw } }, three's axes; the page fills it: the
    // resident's red-white-blue bag at her hands, 2026-11-25): before anything reads its world matrix, so its drawing, its
    // solid (propsolids.js) and its painted contact shadow (groundPaint) all go with it
    for (const [name, mv] of Object.entries(this.cfg.moves || {})) {
      const o = gltf.scene.getObjectByName(name);
      if (!o) { console.warn(`softprops moves: no ${name}`); continue; }
      o.position.set(mv.x, mv.y ?? o.position.y, mv.z);
      if (mv.yaw != null) o.quaternion.setFromEuler(new THREE.Euler(0, mv.yaw, 0));
    }
    gltf.scene.updateMatrixWorld(true);
    const buckets = new Map();   // key -> { geos: [], kind, fabric, state }
    const put = (key, o) => { if (!buckets.has(key)) buckets.set(key, { geos: [], ...o }); return buckets.get(key); };
    const n3 = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const u = o.userData.sp_kind ? o.userData : (o.parent?.userData || {}), kind = u.sp_kind, state0 = u.sp_state === 'both' ? 'both' : 'a';
      o.getWorldPosition(p3);
      const state = state0, region = p3.x < 625 ? 'sq' : 'ln';   // the square / the lane: two merged meshes each, so each can be culled
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const n = g.attributes.position.count;
      // the collision side (the walk agent, 2026-11-25; game/src/propsolids.js): each model's or kit piece's world vertices,
      // for its solid (read once, then dropped)
      // a piece the bake draws: a baked kind standing in both states, or one gone in state b that a bake drew where it stands
      // (extras sp_bake_drawn, tools/stl_b_bare_runtime_2026_12_08.py: the 5 Dec bake drew them all as 'both'; a piece moved
      // since (fix 13) is drawn live until the next bake, its old baked copy cut by the scene file's cut_boxes sp_moved_baked)
      const isBaked = this.baked && (kind === 'prop' || kind === 'kitprop') && (state0 === 'both' || u.sp_bake_drawn === true) && bakedKinds.has(u.sp_prop);
      if (kind === 'prop' || kind === 'kitprop') (this.solidSrc ||= []).push({ key: (o.userData.sp_kind ? o : o.parent).uuid, name: (o.userData.sp_kind ? o : o.parent).name, state, pos: g.attributes.position });
      if (isBaked) { this.bakedPieces = (this.bakedPieces || 0) + 1; return; }   // drawn by the bake (its solid above stays)
      // a piece another layer draws in the same place (cfg.not_drawn: node names; 2026-12-04: sp_kp_washer_001, which stlprops.js
      // entrance() draws as pass 2's washer kit_washer_028, 5 cm off: the two showed as one mixed machine): its solid stays
      if (notDrawn.has((o.userData.sp_kind ? o : o.parent).name)) { (this.notDrawnLog ||= []).push((o.userData.sp_kind ? o : o.parent).name); return; }
      if (kind === 'prop' || kind === 'kitprop') {   // the ground repaint's casters (groundPaint): the piece's own box, in its own frame
        const node = o.userData.sp_kind ? o : o.parent, bb = o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
        (this.casters ||= []).push({ key: node.uuid, M: o.matrixWorld.clone(), lo: bb.min.clone(), hi: bb.max.clone(), state,
          round: /^(pot|plant|bucket|redbucket|barrel|gas|stool|redstool|tyre)$/.test(node.userData.sp_prop || '') });
      }
      if (kind === 'line' || kind === 'peg' || kind === 'hanger') {
        const h = new THREE.BufferGeometry();
        h.setAttribute('position', g.attributes.position); h.setAttribute('normal', g.attributes.normal);
        if (g.index) h.setIndex(g.index);
        const c = srgb(u.sp_tint || [0.5, 0.5, 0.5]), col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
        h.setAttribute('color', new THREE.BufferAttribute(col, 3));
        put(`hw|${state}|${region}`, { kind: 'hardware', state }).geos.push(h);
        return;
      }
      if (kind === 'prop') {   // a CC0 model in place of a block-out prop: its own material, the sky it sees
        const h = new THREE.BufferGeometry();
        for (const k of ['position', 'normal', 'uv']) if (g.attributes[k]) h.setAttribute(k, g.attributes[k]);
        if (!h.attributes.uv) h.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        if (g.index) h.setIndex(g.index);
        o.matrixWorld.decompose(p3, q, sc);
        const sky = this.openness(p3.clone().setY(p3.y + 0.45)), a = new Float32Array(n).fill(sky);
        h.setAttribute('aSpSky', new THREE.BufferAttribute(a, 1));
        const b = put(`prop|${o.material.name || o.material.uuid}|${state}|${region}`, { kind: 'prop', state, material: o.material });
        b.geos.push(h);
        return;
      }
      if (kind === 'pole') {
        const h = new THREE.BufferGeometry();
        for (const k of ['position', 'normal', 'uv']) if (g.attributes[k]) h.setAttribute(k, g.attributes[k]);
        if (g.index) h.setIndex(g.index);
        put(`pole|${state}|${region}`, { kind: 'pole', state }).geos.push(h);
        return;
      }
      // cloth (garments and the tarp): its own attributes per vertex
      // the small kit (round 2): its material slot names the fabric and the role; the node's sp_roles colour each role
      const slot = kind === 'kitprop' ? /^sp[md]_([a-z]+)__([a-z0-9]+)/.exec(o.material?.name || '') : null;
      const drawn = !!slot && o.material.name.startsWith('spd_');   // (the drawn kit: its own image, DRAWN_MAP)
      const R = slot ? (u.sp_roles?.[slot[2]] || {}) : u;
      const fabric = kind === 'tarp' ? 'tarp' : slot ? slot[1] : (u.sp_fabric || 'jersey');
      const c1 = srgb((slot ? R.tint : u.sp_tint) || [0.8, 0.8, 0.8]), c2 = srgb((slot ? (R.tint2 || R.tint) : (u.sp_tint2 || u.sp_tint)) || [0.8, 0.8, 0.8]);
      o.matrixWorld.decompose(p3, q, sc);
      n3.set(0, 1, 0).applyQuaternion(q);   // the piece's face (Blender's local y): what the wind pushes
      const face = new THREE.Vector2(n3.x, n3.z); if (face.lengthSq() < 1e-6) face.set(1, 0); face.normalize();
      const dot = face.dot(wind), swing = face.clone().multiplyScalar(Math.sign(dot || 1) * (0.3 + 0.7 * Math.abs(dot)));
      const sky = this.openness(p3.clone().setY(slot ? (u.sp_base_z ?? p3.y) + 0.4 : (u.sp_anchor_z ?? p3.y) - 0.3));
      const isTarp = kind === 'tarp';
      const amp = slot ? 0 : isTarp ? 0.05 : (0.05 + 0.05 * rnd()) * (kind === 'sheet' ? 0.6 : kind === 'socks' ? 1.4 : 1);
      const sway = [isTarp ? 0 : (u.sp_anchor_z ?? p3.y), isTarp ? -1 : Math.max(0.1, u.sp_hang ?? 0.5), rnd() * 6.283, amp];
      const look = [PRINT[slot ? R.print : u.sp_print] ?? 0, (slot ? R.fade : u.sp_fade) ?? 0.2, sky];
      const fill = (k, v) => { const a = new Float32Array(n * v.length); for (let i = 0; i < n; i++) a.set(v, i * v.length); g.setAttribute(k, new THREE.BufferAttribute(a, v.length)); };
      fill('aSpBase', slot ? [u.sp_base_z ?? p3.y, u.sp_height ?? 0.5] : [-1e4, 1]); fill('aSpGrime', [slot ? (R.grime ?? 0.4) : 0]);
      fill('aTint', [c1.r, c1.g, c1.b]); fill('aTint2', [c2.r, c2.g, c2.b]); fill('aSway', sway); fill('aSwing', [swing.x, swing.y]); fill('aLook', look);
      g.setAttribute('aUv0', g.attributes.uv || new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      g.setAttribute('aUv1', g.attributes.uv1 || g.attributes.uv || new THREE.BufferAttribute(new Float32Array(n * 2), 2));
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'aTint', 'aTint2', 'aSway', 'aSwing', 'aLook', 'aUv0', 'aUv1', 'aSpBase', 'aSpGrime'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', g.attributes.aUv0);
      if (drawn) {
        if (/stool/.test(o.material.name)) {   // (the baked stools' swap, below: where each live stool stands, and one to copy)
          (this._drawnStools ||= []).push([p3.x, p3.z]);
          if (!this._stoolTpl || (u.sp_prop === 'stool' && this._stoolTpl.prop !== 'stool')) this._stoolTpl = { g, prop: u.sp_prop, fabric, mat: o.material };
        }
        put(`drawn|${o.material.name}|${state}|${region}`, { kind: 'drawn', fabric, state, material: o.material }).geos.push(g); return;
      }
      put(`cloth|${fabric}|${state}|${region}`, { kind: 'cloth', fabric, state }).geos.push(g);
    });
    // EVERY STOOL LIVE (2026-12-09, the author: "the red stool has black texture on it, not reading as textured well still flat ... it
    // is all red stools. the one at the entrance at the beginning, the one in the main yard square"; note_by: claude): the bake
    // drew pass 2's red stools (material ep2_stool_red: bk_stl_state_a_only_*, bk_stl_clutter_*) dark maroon, near black under the
    // square's tarps, and most of them where a live stool of this kit also stands (the two drawn over each other). Each baked
    // stool is found (its triangles, gathered by place), hidden, and where no live stool stands (the neighbours' two seats, the
    // lane's entrance) a live red stool is put in its place, on its ground, in its state. ?stoolswap=0: the baked ones, as before
    if (this._stoolTpl && (typeof location === 'undefined' || new URLSearchParams(location.search).get('stoolswap') !== '0')) {
      try { this.swapBakedStools(put); } catch (e) { console.warn('softprops stool swap:', e.message); }
    }
    let tris = 0;
    for (const [key, b] of buckets) {
      const geo = mergeGeometries(b.geos, false);
      if (!geo) { console.warn('softprops: could not merge', key); continue; }
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
      const mat = b.kind === 'prop' ? this.propMaterial(b.material) : b.kind === 'drawn' ? this.drawnMaterial(b.material, tex) : b.kind === 'hardware' ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0 })
        : b.kind === 'pole' ? new THREE.MeshStandardMaterial({ map: tex('bamboo_c.webp', true), normalMap: tex('bamboo_n.webp'), roughness: 0.55, metalness: 0 })
          : this.clothMaterial(b.fabric, fabrics[b.fabric] || {}, tex, floral);
      const m = new THREE.Mesh(geo, mat);
      m.name = `softprops_${key.replace(/\|/g, '_')}`;
      m.receiveShadow = true; m.castShadow = false;   // the buildings' shadows fall on it; it does not shade itself (thin cloth)
      m.userData.noCollide = true;
      this.group.add(m); this.parts.push({ mesh: m, state: b.state, kind: b.kind });
    }
    this.scene.add(this.group);
    // the clouds' moving shade on live-lit things, as the people (atmosphere.js addCloudShadows)
    try { this.clouds = this.atmo?.addCloudShadows?.(this.group) ?? 0; } catch (e) { console.warn('softprops clouds:', e.message); }
    // the uniforms' clock: on any cloth mesh's draw (some are culled), once a frame
    let last = -1;
    const tick = (r) => { const f = r.info.render.frame; if (f !== last) { last = f; this.uniforms.uSpTime.value = performance.now() / 1000; } };
    for (const p of this.parts) if (p.kind === 'cloth') p.mesh.onBeforeRender = tick;
    // distance culling (round 2): a region's merged mesh beyond cfg.cull_m (default 38 m, from its bounding sphere's
    // edge) is not drawn; the lane's walls hide the square and the other way round. Chained on the scene's
    // onBeforeRender (before the renderer collects what it draws)
    const cullM = this.cfg.cull_m ?? 38, prevSBR = this.scene.onBeforeRender, sph = new THREE.Sphere();
    this.scene.onBeforeRender = (r, sc_, cam, rt) => {
      prevSBR?.call(this.scene, r, sc_, cam, rt);
      if (!cam?.isPerspectiveCamera) return;
      for (const p of this.parts) {
        if (!p.on) { p.mesh.visible = false; continue; }
        sph.copy(p.mesh.geometry.boundingSphere);
        p.mesh.visible = cam.position.distanceTo(sph.center) - sph.radius < cullM;
      }
    };
    for (const p of this.parts) p.on = true;
    this.placeholderSpec = ex.placeholders;
    if (this.baked) {   // the baked kinds' placeholders were retired in the scene file: their boxes hide nothing (nor switch collision off)
      const P0 = typeof ex.placeholders === 'string' ? JSON.parse(ex.placeholders) : ex.placeholders;
      if (P0?.boxes) this.placeholderSpec = { ...P0, boxes: P0.boxes.filter((b) => !bakedKinds.has(b.kind) && !(b.kind === 'tyres' && bakedKinds.has('tyre'))) };   // (a tyre's placeholder kind is 'tyres')
    }
    this.hidden = this.hidePlaceholders(this.placeholderSpec);
    // THE DRAWN KIT'S BAKED TWINS (2026-12-09, the author: "the red stool has black texture on it ... it is all red stools"; note_by:
    // claude): the 8 Dec bake put pass 2's stools and washers (fix 11, stl_lane_edge, state_only a) into bk_stl_state_a_only_*, at
    // the very places these pieces stand, so each stool was drawn twice: the baked one dark maroon, nearly black in the square's
    // shade, and the two fighting (a green or cream copy showed red faces). Their boxes now hide the baked twin in that mesh too.
    // ?drawntwins=1: both, as before
    if (typeof location === 'undefined' || new URLSearchParams(location.search).get('drawntwins') !== '1') {
      const P1 = typeof this.placeholderSpec === 'string' ? JSON.parse(this.placeholderSpec) : this.placeholderSpec;
      const boxes = (P1?.boxes || []).filter((b) => (this.stoolLog ? ['washer'] : ['stool', 'redstool', 'washer']).includes(b.kind));   // (the stools: swapBakedStools, when it ran)
      const undo = this.placeholderUndo || [];
      this.hiddenTwins = boxes.length ? this.hidePlaceholders({ mesh: '^bk_stl_state_a_only', boxes }) : 0;
      this.placeholderUndo = undo.concat(this.placeholderUndo || []);
      this.hidden += this.hiddenTwins;
    }
    this.impostorLog = this.baked ? { skipped: 'baked: the scene file moved the cards with their pots' } : this.moveImpostors(ex.impostor_moves);
    this.groundLog = null;
    const gpOff = !!this.baked || this.cfg.ground_paint === false || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('groundpaint') === '0');
    if (!gpOff) this.groundLog = await this.groundPaint(ex).catch((e) => { console.warn('softprops ground paint:', e); return { error: String(e.message || e) }; });
    addEventListener('gpnt:scene', this._onScene = (e) => { const d = e.detail; if (d?.kind === 'state' && d.phase === 'swap') this.setState(d.state); });
    this.log = { meshes: this.parts.length, tris, garments: buckets.size, hidden_triangles: this.hidden, wind_deg: wdeg, ms: Math.round(performance.now() - t0),
      baked: this.baked ? { node: this.baked.name, meshes_not_drawn: this.bakedPieces || 0 } : null, not_drawn: this.notDrawnLog || [],
      counts: typeof ex.counts === 'string' ? JSON.parse(ex.counts) : ex.counts, impostors: this.impostorLog, ground: this.groundLog };
    console.info('softprops:', JSON.stringify(this.log));
    return this;
  }

  clothMaterial(fabric, f, tex, floral) {
    const isTarp = fabric === 'tarp';
    const dr = tex(`${isTarp ? 'linen' : fabric}_dr.webp`), nm = tex(`${isTarp ? 'linen' : fabric}_n.webp`);
    const tile = isTarp ? 0.06 : (f.tile ?? 0.18);
    nm.repeat.set(1 / tile, 1 / tile);
    const look2 = !isTarp && this.uniforms.uSpFolds.value > 0;   // (with the folds: a fabric's sheen, the soft grazing light of its fibres; ?clothlook=1 off)
    const mat = new (look2 ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ side: THREE.DoubleSide, roughness: isTarp ? 0.6 : 1.0, metalness: 0, normalMap: nm,
      normalScale: new THREE.Vector2(isTarp ? 0.5 : 0.9, isTarp ? 0.5 : 0.9), ...(look2 ? { sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color(0.30, 0.30, 0.29) } : {}) });
    const U = { ...this.uniforms, uSpDR: { value: dr }, uSpFloral: { value: floral }, uSpTile: { value: tile }, uSpThin: { value: isTarp ? 0.35 : (f.thin ?? 0.5) },
      uSpLeaf: { value: srgb([0.33, 0.42, 0.24]) }, uSpHeart: { value: srgb([0.93, 0.80, 0.36]) }, uSpBlue: { value: srgb([0.12, 0.24, 0.55]) },
      uSpStem: { value: srgb([0.78, 0.85, 0.62]) }, uSpGrimeTex: { value: this.grimeTex } };
    const lights = lightsWithTransmission();
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_SWAY}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
        .replace('#include <map_fragment>', FRAG_MAP)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RIPPLE}\n${FOLDS}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix(0.85, 1.0, dr.g);')
        .replace('#include <lights_fragment_end>', 'irradiance *= vSpLook.z;\n#include <lights_fragment_end>');
      if (lights) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', lights);
    };
    mat.customProgramCacheKey = () => `softprops-cloth|${lights ? 't' : ''}|${look2 ? 's' : ''}`;
    mat.userData.softprops = fabric;
    return mat;
  }

  // a drawn kit piece (DRAWN_MAP): the glb material's image and normal map (GLTFLoader's normalScale kept: it flips y for
  // derivative tangents), its colour per copy, lit as the kit (the sky share, the scene's lights and shadows, the clouds)
  // THE DRAWN KIT'S LOOK (2026-12-09, the author: "the red stool has black texture on it, not reading as textured well still flat
  // ... it is all red stools. the one at the entrance at the beginning, the one in the main yard square"; note_by: claude): three
  // things made them flat and dark. (1) Each piece's whole light was cut by its one sky value (vSpLook.z: 0.4 at the lane's stool,
  // less under the square's tarps), so a stool in shade went near black inside its legs; it is now floored at DRAWN_SKY_MIN.
  // (2) Top, sides and underside took the same light; the sky's share now leans on the face's slope (tops +, undersides -) and
  // the feet take a little grime light-loss, so the moulded shape reads. (3) Its own normal map is near empty (2 KB): the plastic
  // grain (softprops/tex/plastic_n.webp, already the cloth's) is laid over it, finer than the image. Runtime only; analogue.
  // ?stoollook=0: as before
  drawnMaterial(src, tex = null) {
    const LOOK = typeof location === 'undefined' || new URLSearchParams(location.search).get('stoollook') !== '0';
    if (LOOK && tex) return this.drawnMaterial2(src, tex);
    const mat = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, normalScale: src.normalScale?.clone() || new THREE.Vector2(1, 1),
      roughness: src.roughness ?? 0.55, metalness: 0 });
    if (mat.map) mat.map.anisotropy = 8;
    const U = { ...this.uniforms };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_SWAY}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
        .replace('#include <map_fragment>', DRAWN_MAP)
        .replace('#include <lights_fragment_end>', 'irradiance *= vSpLook.z;\n#include <lights_fragment_end>');
    };
    mat.customProgramCacheKey = () => 'softprops-drawn';
    mat.userData.softprops = src.name;
    return mat;
  }

  drawnMaterial2(src, tex) {
    const mat = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, normalScale: src.normalScale?.clone() || new THREE.Vector2(1, 1),
      roughness: Math.min(src.roughness ?? 0.55, 0.48), metalness: 0 });
    if (mat.map) mat.map.anisotropy = 8;
    const grain = this._grainTex ||= tex('plastic_n.webp');
    const U = { ...this.uniforms, uSpGrain: { value: grain }, uSpGrainTile: { value: 9.0 }, uSpGrainK: { value: 0.55 } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VERT_PARS}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERT_SWAY}`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_PARS}\nuniform sampler2D uSpGrain; uniform float uSpGrainTile; uniform float uSpGrainK;`)
        .replace('#include <map_fragment>', DRAWN_MAP.replace('diffuseColor.rgb *= base;', 'base = max(base, vSpTint * 0.6);   // (its grime never takes a face below 0.6 of its own colour: the legs\' insides went black)\n  diffuseColor.rgb *= base;'))
        .replace('#include <normal_fragment_maps>', `#if defined( USE_NORMALMAP_TANGENTSPACE )
  vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
  vec3 spGr = texture2D( uSpGrain, vNormalMapUv * uSpGrainTile ).xyz * 2.0 - 1.0;
  float spFar = 1.0 - smoothstep( 6.0, 14.0, length( vViewPosition ) );   // (no shimmer far off)
  mapN.xy = mapN.xy * normalScale + spGr.xy * uSpGrainK * spFar;
  normal = normalize( tbn * mapN );
#else
  #include <normal_fragment_maps>
#endif`)
        .replace('#include <lights_fragment_end>', `{
  vec3 spUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  float spF = dot( normal, spUp );
  float spFoot = vSpBase.x > -1000.0 ? 0.6 + 0.4 * smoothstep( 0.0, 0.3, vSpY - vSpBase.x ) : 1.0;
  irradiance *= max( vSpLook.z, ${DRAWN_SKY_MIN.toFixed(2)} ) * ( 0.74 + 0.5 * spF ) * spFoot;
  reflectedLight.directDiffuse *= spFoot;
}
#include <lights_fragment_end>`);
    };
    mat.customProgramCacheKey = () => 'softprops-drawn2';
    mat.userData.softprops = src.name;
    return mat;
  }

  // a CC0 prop's own material (its colour, normal and ARM maps), with the sky share it sees (as the cloth's)
  propMaterial(m) {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSpSky; varying float vSpSky;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpSky = aSpSky;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSpSky;')
        .replace('#include <lights_fragment_end>', 'irradiance *= vSpSky;\n#include <lights_fragment_end>');
    };
    m.customProgramCacheKey = () => 'softprops-prop';
    m.envMapIntensity = 0;
    return m;
  }

  // the share of the sky a piece sees: 9 rays up a 40-degree cone on the walk's collider (the lane's walls and eaves)
  openness(p) {
    const C = this.col;
    if (!C?.raycast) return 1;
    let open = 0, n = 0;
    const d = new THREE.Vector3();
    for (let k = 0; k < 9; k++) {
      const a = k * 0.785, t = k === 8 ? 0 : 0.64;
      d.set(Math.sin(a) * t, 1, Math.cos(a) * t).normalize();
      const h = C.raycast(p, d, 30);
      n++; if (!h) open++;
    }
    return 0.4 + 0.6 * open / n;
  }

  swapBakedStools(put) {
    const T = this._stoolTpl, live = this._drawnStools || [], v = new THREE.Vector3();
    T.g.computeBoundingBox();
    const tb = T.g.boundingBox, tc = new THREE.Vector3((tb.min.x + tb.max.x) / 2, tb.min.y, (tb.min.z + tb.max.z) / 2);
    const RED = [0.48, 0.02, 0.01];   // (the kit's red stool, linear: as the square's red copies)
    const log = { meshes: [], hidden_tris: 0, added: [], twins: 0 };
    this.stoolUndo = [];
    this.root.traverse((o) => {
      if (!o.isMesh || !/^bk_stl_/.test(o.name) || !/ep2_stool/.test(o.material?.name || '') || !o.geometry.index) return;
      o.updateWorldMatrix(true, false);
      const pos = o.geometry.attributes.position, idx = o.geometry.index, arr = idx.array;
      const cl = [];
      for (let t = 0; t + 2 < arr.length; t += 3) {
        v.fromBufferAttribute(pos, arr[t]).applyMatrix4(o.matrixWorld);
        let c = cl.find((c) => Math.hypot(c.sx / c.n - v.x, c.sz / c.n - v.z) < 0.4);   // (by the gathered middle so far)
        if (!c) cl.push(c = { y0: v.y, n: 0, sx: 0, sz: 0 });
        c.n++; c.sx += v.x; c.sz += v.z; c.y0 = Math.min(c.y0, v.y);
      }
      for (let i = 0; i < cl.length; i++) for (let j = cl.length - 1; j > i; j--) {   // (one stool gathered as two: joined)
        const A = cl[i], B = cl[j];
        if (Math.hypot(A.sx / A.n - B.sx / B.n, A.sz / A.n - B.sz / B.n) < 0.45) { A.n += B.n; A.sx += B.sx; A.sz += B.sz; A.y0 = Math.min(A.y0, B.y0); cl.splice(j, 1); }
      }
      const state = /state_a_only|moving_out/.test(o.name) ? 'a' : 'both';
      for (const c of cl) {
        if (c.n < 20) continue;   // (a sliver, not a stool)
        const x = c.sx / c.n, z = c.sz / c.n;
        if (live.some(([lx, lz]) => Math.hypot(lx - x, lz - z) < 0.45)) { log.twins++; continue; }
        const g = T.g.clone(); g.translate(x - tc.x, c.y0 - tc.y, z - tc.z);
        const n = g.attributes.position.count, fill = (k, val) => { const a = g.attributes[k]; if (!a) return; for (let i = 0; i < n; i++) for (let j = 0; j < val.length; j++) a.array[i * val.length + j] = val[j]; a.needsUpdate = true; };
        fill('aTint', RED); fill('aTint2', RED);
        if (g.attributes.aSpBase) for (let i = 0; i < n; i++) g.attributes.aSpBase.array[i * 2] = c.y0;
        if (g.attributes.aLook) { const sky = this.openness(new THREE.Vector3(x, c.y0 + 0.4, z)); for (let i = 0; i < n; i++) { g.attributes.aLook.array[i * 3 + 1] = 0.25; g.attributes.aLook.array[i * 3 + 2] = sky; } }   // (fade as the square's reds)
        put(`drawn|${T.mat.name}|${state}|${x < 625 ? 'sq' : 'ln'}`, { kind: 'drawn', fabric: T.fabric, state, material: T.mat }).geos.push(g);
        log.added.push([+x.toFixed(2), +c.y0.toFixed(2), +z.toFixed(2), state]);
      }
      const before = arr.slice();
      for (let t = 0; t + 2 < arr.length; t += 3) arr[t + 1] = arr[t + 2] = arr[t];
      idx.needsUpdate = true; this.stoolUndo.push([idx, before]);
      log.meshes.push(o.name); log.hidden_tris += arr.length / 3;
    });
    this.stoolLog = log;
    return log;
  }

  // collapse the placeholder's triangles (all three corners inside a box) in the scene's meshes named by `mesh`
  hidePlaceholders(spec) {
    const P = typeof spec === 'string' ? JSON.parse(spec) : spec;
    if (!P?.boxes?.length) return 0;
    const re = new RegExp(P.mesh || '^bk_stl_clutter'), boxes = P.boxes;
    const v = new THREE.Vector3();
    const inBox = (x, y, z) => boxes.some((b) => {
      const dx = x - b.c[0], dy = y - b.c[1], dz = z - b.c[2];
      if (Math.abs(dy) > b.hy) return false;
      const a = dx * b.d[0] + dz * b.d[1], c = -dx * b.d[1] + dz * b.d[0];
      return Math.abs(a) <= b.hd && Math.abs(c) <= b.hn;
    });
    let hid = 0;
    this.placeholderUndo = [];
    this.root.traverse((o) => {
      if (!o.isMesh || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
      o.updateWorldMatrix(true, false);
      const g = o.geometry, pos = g.attributes.position, idx = g.index;
      if (!idx) return;
      const inside = new Uint8Array(pos.count);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); inside[i] = inBox(v.x, v.y, v.z) ? 1 : 0; }
      const arr = idx.array, before = arr.slice();
      let k = 0;
      for (let t = 0; t + 2 < arr.length; t += 3) {
        if (inside[arr[t]] && inside[arr[t + 1]] && inside[arr[t + 2]]) { arr[t + 1] = arr[t + 2] = arr[t]; k++; }
      }
      if (k) { idx.needsUpdate = true; hid += k; this.placeholderUndo.push([idx, before]); }
    });
    return hid;
  }

  // ---- the ground under the props (2026-11-25 day run) ----------------------------------------------------------------
  // The 17 Nov bake drew the block-out's props into the ground's lightmap and sun map: their sun shadows and contact
  // darkening stayed where the props stood, in the same two rows down the lane ("airport strip"), after the props moved.
  // Once at load, on the CPU, in the ground's own maps (bk_stl_lane, bk_stl_ground_*, bk_stl_shoulders):
  //   (1) where the bake has an OLD prop's shadow (a ray to the bake's sun meets its box, the plant above a pot included)
  //       or its contact (within 0.5 m of its foot), the light is filled in from the clean ground round it, in world space
  //       (irradiance is continuous across the ground's meshes and charts): the sky's part and the sun's part apart
  //   (2) each NEW piece throws its shadow (rays to the same sun on its own box or upright cylinder; 4 jittered rays, a
  //       soft edge) into the sun's part and darkens the sky's part at its foot (contact), as the bake would have
  // and the edited rectangle goes up into the GPU texture as it is (renderer.copyTextureToTexture: the texture's source,
  // released by texlife, is never touched). Encoding as the bake's: lightmap = (log2 E - B) / A, sun = (log2(E_sun + 2^B) - B) / A.
  // In an emptied state the move-out pieces' shadows stay (painted once): the pieces that go are the boxes and bags, small.
  // ?groundpaint=0 (or scene file softprops.ground_paint: false) shows the bake as it is. Tier: analogue (a drawn shadow)
  async groundPaint(ex) {
    const atmo = this.atmo, renderer = atmo?.renderer;
    if (!atmo || !renderer || !atmo.baseUrl) return { skipped: 'no atmosphere' };
    const t0 = performance.now();
    const P = typeof ex.placeholders === 'string' ? JSON.parse(ex.placeholders) : ex.placeholders;
    const sun = atmo.sunToward().normalize();
    const shLen = (h) => Math.min(h / Math.max(sun.y, 0.12), 9);
    const hx = Math.hypot(sun.x, sun.z) || 1, sx = sun.x / hx, sz = sun.z / hx;
    // casters: OLD = the placeholders' boxes (+ the plant above a pot), NEW = the pieces (+ the plant on a pot)
    const OLD = (P?.boxes || []).filter((b) => b.kind).map((b) => ({ c: b.c, d: b.d, hd: b.hd, hn: b.hn, y0: b.c[1] - b.hy, y1: b.c[1] + b.hy + (b.ph || 0) }));
    const NEW = [];
    for (const c of this.casters || []) {
      const Mi = c.M.clone().invert(), w = new THREE.Vector3(), lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
      for (let k = 0; k < 8; k++) { w.set(k & 1 ? c.hi.x : c.lo.x, k & 2 ? c.hi.y : c.lo.y, k & 4 ? c.hi.z : c.lo.z).applyMatrix4(c.M); lo.min(w); hi.max(w); }
      NEW.push({ M: c.M, Mi, lo: c.lo, hi: c.hi, round: c.round, wlo: lo, whi: hi, cx: (c.lo.x + c.hi.x) / 2, cz: (c.lo.z + c.hi.z) / 2,
        r: Math.min(c.hi.x - c.lo.x, c.hi.z - c.lo.z) / 2, op: 1 });
    }
    const mv = typeof ex.impostor_moves === 'string' ? JSON.parse(ex.impostor_moves) : ex.impostor_moves;
    for (const m of mv?.moves || []) {   // the plant on a pot: a soft-edged cylinder of leaves
      if (m.hide) continue;
      const s = m.s || 1, r = (m.kind === 'plant' ? 0.32 : 0.2) * s, h = (m.kind === 'plant' ? 1.1 : 0.5) * s;
      const M = new THREE.Matrix4().makeTranslation(m.t[0], m.t[1], m.t[2]);
      NEW.push({ M, Mi: M.clone().invert(), lo: new THREE.Vector3(-r, 0.05, -r), hi: new THREE.Vector3(r, h, r), round: true, op: 0.6,
        wlo: new THREE.Vector3(m.t[0] - r, m.t[1], m.t[2] - r), whi: new THREE.Vector3(m.t[0] + r, m.t[1] + h, m.t[2] + r), cx: 0, cz: 0, r, plant: true });
    }
    // a 2 m grid of what can shade a spot: each caster's footprint and its shadow's reach
    const G = new Map(), cellOf = (x, z) => `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
    const put = (x0, z0, x1, z1, item) => { for (let i = Math.floor(x0 / 2); i <= Math.floor(x1 / 2); i++) for (let j = Math.floor(z0 / 2); j <= Math.floor(z1 / 2); j++) { const k = `${i},${j}`; (G.get(k) || G.set(k, []).get(k)).push(item); } };
    const reach = (x0, z0, x1, z1, top, item, pad) => {
      const L = shLen(top), ex_ = -sx * L, ez = -sz * L;
      put(Math.min(x0, x0 + ex_) - pad, Math.min(z0, z0 + ez) - pad, Math.max(x1, x1 + ex_) + pad, Math.max(z1, z1 + ez) + pad, item);
    };
    for (const b of OLD) { const R = Math.hypot(b.hd, b.hn); reach(b.c[0] - R, b.c[2] - R, b.c[0] + R, b.c[2] + R, b.y1 - b.y0, { old: b }, 0.6); }
    for (const n of NEW) reach(n.wlo.x, n.wlo.z, n.whi.x, n.whi.z, n.whi.y - n.wlo.y, { nw: n }, 0.5);
    // ray tests: an old box (its frame: a along d, c across), a new piece in its own frame (box or upright cylinder)
    const hitOld = (b, px, py, pz, infl) => {
      const dx = px - b.c[0], dz = pz - b.c[2], a = dx * b.d[0] + dz * b.d[1], c = -dx * b.d[1] + dz * b.d[0];
      const da = sun.x * b.d[0] + sun.z * b.d[1], dc = -sun.x * b.d[1] + sun.z * b.d[0];
      let tn = 0, tf = 60;
      for (const [o, d, lo, hi] of [[a, da, -b.hd - infl, b.hd + infl], [c, dc, -b.hn - infl, b.hn + infl], [py, sun.y, b.y0, b.y1 + infl]]) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return false; continue; }
        let t1 = (lo - o) / d, t2 = (hi - o) / d; if (t1 > t2) [t1, t2] = [t2, t1];
        tn = Math.max(tn, t1); tf = Math.min(tf, t2); if (tn > tf) return false;
      }
      return true;
    };
    const o3 = new THREE.Vector3(), e3 = new THREE.Vector3();
    const hitNew = (n, px, py, pz) => {
      o3.set(px, py, pz).applyMatrix4(n.Mi); e3.set(px + sun.x * 20, py + sun.y * 20, pz + sun.z * 20).applyMatrix4(n.Mi).sub(o3);
      let tn = 0, tf = 1;
      if (n.round) {      // upright cylinder (local y), radius n.r about (cx, cz)
        const ox = o3.x - n.cx, oz = o3.z - n.cz, A = e3.x * e3.x + e3.z * e3.z, B = 2 * (ox * e3.x + oz * e3.z), C = ox * ox + oz * oz - n.r * n.r;
        if (A < 1e-12) { if (C > 0) return false; } else {
          const D = B * B - 4 * A * C; if (D < 0) return false;
          const q = Math.sqrt(D); tn = Math.max(tn, (-B - q) / (2 * A)); tf = Math.min(tf, (-B + q) / (2 * A)); if (tn > tf) return false;
        }
        const ys = [[o3.y, e3.y, n.lo.y, n.hi.y]];
        for (const [o, d, lo, hi] of ys) { if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return false; continue; } let t1 = (lo - o) / d, t2 = (hi - o) / d; if (t1 > t2) [t1, t2] = [t2, t1]; tn = Math.max(tn, t1); tf = Math.min(tf, t2); if (tn > tf) return false; }
        return tf > 1e-4;
      }
      for (const [o, d, lo, hi] of [[o3.x, e3.x, n.lo.x, n.hi.x], [o3.y, e3.y, n.lo.y, n.hi.y], [o3.z, e3.z, n.lo.z, n.hi.z]]) {
        if (Math.abs(d) < 1e-12) { if (o < lo || o > hi) return false; continue; }
        let t1 = (lo - o) / d, t2 = (hi - o) / d; if (t1 > t2) [t1, t2] = [t2, t1];
        tn = Math.max(tn, t1); tf = Math.min(tf, t2); if (tn > tf) return false;
      }
      return tf > 1e-4;
    };
    const footDist = (x, z, wlo, whi) => Math.hypot(Math.max(wlo.x - x, 0, x - whi.x), Math.max(wlo.z - z, 0, z - whi.z));
    // the ground's meshes, their maps (one lightmap / sun map pair per group of meshes)
    const groups = new Map();
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      const own = o.userData || {}, par = o.parent?.userData || {}, ud = own.baked ? own : par.baked ? par : own;
      const nm = /^bk_stl_(lane|ground|shoulders)/.test(o.name) ? o.name : /^bk_stl_(lane|ground|shoulders)/.test(o.parent?.name || '') ? o.parent.name : null;
      if (!nm || ud.baked !== 'lightmap' || !ud.lightmap || !ud.sun_map || !o.geometry.attributes.uv1) return;
      const m = [].concat(o.material)[0];
      if (!m?.lightMap || !m.userData?.sunMap) return;
      if (!groups.has(ud.lightmap)) groups.set(ud.lightmap, { ud, lmT: m.lightMap, sunT: m.userData.sunMap, meshes: [] });
      groups.get(ud.lightmap).meshes.push(o);
    });
    const decode = async (path) => {
      const blob = await fetch(new URL(path, atmo.baseUrl)).then((r) => r.blob());
      const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
      const cv = new OffscreenCanvas(bmp.width, bmp.height), cx = cv.getContext('2d', { willReadFrequently: true });
      cx.drawImage(bmp, 0, 0); bmp.close?.();
      return { cx, W: cv.width, H: cv.height };
    };
    // the world grid of clean light (0.1 m) round the casters
    // (keyed by height too, 8 cm layers: a drain's floor or a plinth's top never fills the lane beside it)
    const CELL = 0.1, grid = new Map(), KI = 20011 * 256, KJ = 256;
    const gk = (x, z, y) => (Math.floor(x / CELL) * 20011 + Math.floor(z / CELL)) * 256 + (((Math.floor(y / 0.08) % 256) + 256) % 256);
    const log = { groups: groups.size, texels: 0, old_masked: 0, new_shaded: 0, filled: 0, unfilled: 0, ms: 0 };
    const jobs = [];
    const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
    for (const [path, g] of groups) {
      const [A, B] = g.ud.lm_log || atmo.lmLog || [14, -10];
      const tris = [];   // [world xyz x3, uv1 x3]
      let u0 = 1, u1 = 0, w0 = 1, w1 = 0;
      for (const o of g.meshes) {
        o.updateWorldMatrix(true, false);
        const geo = o.geometry, pos = geo.attributes.position, uv = geo.attributes.uv1, idx = geo.index, n = idx ? idx.count : pos.count;
        for (let t = 0; t + 2 < n; t += 3) {
          const ia = idx ? idx.getX(t) : t, ib = idx ? idx.getX(t + 1) : t + 1, ic = idx ? idx.getX(t + 2) : t + 2;
          v0.fromBufferAttribute(pos, ia).applyMatrix4(o.matrixWorld); v1.fromBufferAttribute(pos, ib).applyMatrix4(o.matrixWorld); v2.fromBufferAttribute(pos, ic).applyMatrix4(o.matrixWorld);
          const x0 = Math.min(v0.x, v1.x, v2.x), x1 = Math.max(v0.x, v1.x, v2.x), z0 = Math.min(v0.z, v1.z, v2.z), z1 = Math.max(v0.z, v1.z, v2.z);
          {   // the ground only: a face turned up (not a plinth's or a drain's side)
            const ax_ = v1.x - v0.x, ay_ = v1.y - v0.y, az_ = v1.z - v0.z, bx_ = v2.x - v0.x, by_ = v2.y - v0.y, bz_ = v2.z - v0.z;
            const nx_ = ay_ * bz_ - az_ * by_, ny_ = az_ * bx_ - ax_ * bz_, nz_ = ax_ * by_ - ay_ * bx_;
            if (Math.abs(ny_) < 0.85 * Math.hypot(nx_, ny_, nz_)) continue;
          }
          let near = false;
          for (let i = Math.floor(x0 / 2); i <= Math.floor(x1 / 2) && !near; i++) for (let j = Math.floor(z0 / 2); j <= Math.floor(z1 / 2) && !near; j++) if (G.has(`${i},${j}`)) near = true;
          if (!near) continue;
          const T = [v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z, uv.getX(ia), uv.getY(ia), uv.getX(ib), uv.getY(ib), uv.getX(ic), uv.getY(ic)];
          tris.push(T);
          u0 = Math.min(u0, T[9], T[11], T[13]); u1 = Math.max(u1, T[9], T[11], T[13]); w0 = Math.min(w0, T[10], T[12], T[14]); w1 = Math.max(w1, T[10], T[12], T[14]);
        }
      }
      if (!tris.length) continue;
      jobs.push({ path, g, A, B, tris, rect: [u0, w0, u1, w1] });
    }
    // pass 1: every texel of those triangles: its world spot, its light, whether an old prop darkened it, the new shade
    const recs = [], tm = { tris: Math.round(performance.now() - t0), decode: 0, texels: 0 };
    for (const J of jobs) {
      let ta = performance.now();
      const [L, S] = await Promise.all([decode(J.g.ud.lightmap), decode(J.g.ud.sun_map)]);
      const W = L.W, H = L.H;
      const rx0 = Math.max(0, Math.floor(J.rect[0] * W) - 1), ry0 = Math.max(0, Math.floor(J.rect[1] * H) - 1);
      const rx1 = Math.min(W, Math.ceil(J.rect[2] * W) + 1), ry1 = Math.min(H, Math.ceil(J.rect[3] * H) + 1), RW = rx1 - rx0, RH = ry1 - ry0;
      const Ld = L.cx.getImageData(rx0, ry0, RW, RH), Sd = S.cx.getImageData(rx0, ry0, RW, RH);
      tm.decode += performance.now() - ta; ta = performance.now();
      J.Ld = Ld; J.Sd = Sd; J.rx0 = rx0; J.ry0 = ry0; J.RW = RW; J.RH = RH; J.dirty = [Infinity, Infinity, -Infinity, -Infinity];
      const seen = new Uint8Array(RW * RH);
      const b2 = Math.pow(2, J.B), DEC = new Float32Array(256).map((_, v) => Math.pow(2, J.A * v / 255 + J.B));
      for (const T of J.tris) {
        const ax = T[9] * W, ay = T[10] * H, bx = T[11] * W, by = T[12] * H, cx_ = T[13] * W, cy = T[14] * H;
        const den = (by - cy) * (ax - cx_) + (cx_ - bx) * (ay - cy);
        if (Math.abs(den) < 1e-12) continue;
        for (let py = Math.max(ry0, Math.floor(Math.min(ay, by, cy))); py <= Math.min(ry1 - 1, Math.ceil(Math.max(ay, by, cy))); py++) {
          for (let px = Math.max(rx0, Math.floor(Math.min(ax, bx, cx_))); px <= Math.min(rx1 - 1, Math.ceil(Math.max(ax, bx, cx_))); px++) {
            const qx = px + 0.5, qy = py + 0.5;
            const l1 = ((by - cy) * (qx - cx_) + (cx_ - bx) * (qy - cy)) / den, l2 = ((cy - ay) * (qx - cx_) + (ax - cx_) * (qy - cy)) / den, l3 = 1 - l1 - l2;
            if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
            const li = (py - ry0) * RW + (px - rx0);
            if (seen[li]) continue; seen[li] = 1;
            const x = l1 * T[0] + l2 * T[3] + l3 * T[6], y = l1 * T[1] + l2 * T[4] + l3 * T[7], z = l1 * T[2] + l2 * T[5] + l3 * T[8];
            const cand = G.get(cellOf(x, z));
            if (!cand) continue;
            let oldHit = false, newSh = 0, ao = 1;
            // (a quick reject: the stretch of the ray to the sun between a caster's bottom and top, in plan, against its plan box)
            const across = (y0_, y1_, x0, z0, x1, z1, pad) => {
              const t0_ = Math.max(0, (y0_ - y) / sun.y), t1_ = Math.max(0, (y1_ - y) / sun.y);
              const ax_ = x + sun.x * t0_, bx_ = x + sun.x * t1_, az_ = z + sun.z * t0_, bz_ = z + sun.z * t1_;
              return Math.max(ax_, bx_) > x0 - pad && Math.min(ax_, bx_) < x1 + pad && Math.max(az_, bz_) > z0 - pad && Math.min(az_, bz_) < z1 + pad;
            };
            for (const it of cand) {
              if (it.old) {
                if (oldHit) continue;
                const b = it.old, R = b.R ??= Math.hypot(b.hd, b.hn);
                const dc = Math.hypot(x - b.c[0], z - b.c[2]);
                if (dc < R + 0.5 && y < b.y0 + 0.4) { oldHit = true; continue; }
                if (across(b.y0, b.y1 + 0.1, b.c[0] - R, b.c[2] - R, b.c[0] + R, b.c[2] + R, 0.12) && hitOld(b, x, y + 0.02, z, 0.1)) oldHit = true;
              } else {
                const n = it.nw;
                if (!n.plant && n.wlo.y < y + 0.25) { const d = footDist(x, z, n.wlo, n.whi); if (d < 0.45) ao = Math.min(ao, 1 - 0.42 * Math.exp(-d / 0.09)); }
                if (!across(n.wlo.y, n.whi.y, n.wlo.x, n.wlo.z, n.whi.x, n.whi.z, 0.06)) continue;
                let h = 0;
                for (const [jx, jz] of [[-0.025, -0.025], [0.025, 0.025], [0.025, -0.025], [-0.025, 0.025]]) if (hitNew(n, x + jx, y + 0.01, z + jz)) h++;
                if (h) newSh = Math.max(newSh, h / 4 * n.op);
              }
            }
            const k = li * 4, sunE = [0, 0, 0], skyE = [0, 0, 0];
            for (let ch = 0; ch < 3; ch++) { const e = DEC[Ld.data[k + ch]]; sunE[ch] = Math.max(DEC[Sd.data[k + ch]] - b2, 0); skyE[ch] = Math.max(e - sunE[ch], 0); }
            log.texels++;
            if (!oldHit) {   // clean: into the grid
              const key = gk(x, z, y); let c = grid.get(key);
              if (!c) grid.set(key, c = { n: 0, sky: [0, 0, 0], sun: [0, 0, 0], masked: false });
              c.n++; for (let ch = 0; ch < 3; ch++) { c.sky[ch] += skyE[ch]; c.sun[ch] += sunE[ch]; }
            } else {
              log.old_masked++;
              const key = gk(x, z, y); if (!grid.has(key)) grid.set(key, { n: 0, sky: [0, 0, 0], sun: [0, 0, 0], masked: true });
            }
            if (oldHit || newSh > 0 || ao < 1) recs.push({ J, li, px, py, x, y, z, oldHit, newSh, ao, skyE, sunE });
          }
        }
      }
    }
    tm.texels = Math.round(performance.now() - t0 - tm.tris - tm.decode); tm.decode = Math.round(tm.decode);
    // the fill: each masked cell from its clean neighbours, outwards (a few rings at a time: soft, and no long streaks)
    for (const c of grid.values()) if (c.n) { for (let ch = 0; ch < 3; ch++) { c.sky[ch] /= c.n; c.sun[ch] /= c.n; } c.ok = true; }
    let todo = [...grid.entries()].filter(([, c]) => !c.ok);
    for (let it = 0; it < 60 && todo.length; it++) {
      const done = [];
      for (const [key, c] of todo) {   // (the neighbours by key arithmetic: the 8 round it, on its own layer or one up or down)
        let n = 0; const sky = [0, 0, 0], sn = [0, 0, 0];
        for (const di of [-1, 0, 1]) for (const dj of [-1, 0, 1]) for (const dl of [0, -1, 1]) {
          if (!di && !dj) continue;
          const q = grid.get(key + di * KI + dj * KJ + dl);
          if (q?.ok) { n++; for (let ch = 0; ch < 3; ch++) { sky[ch] += q.sky[ch]; sn[ch] += q.sun[ch]; } }
        }
        if (n >= 2 || (n && it > 6)) done.push([c, n, sky, sn]);
      }
      for (const [c, n, sky, sn] of done) { for (let ch = 0; ch < 3; ch++) { c.sky[ch] = sky[ch] / n; c.sun[ch] = sn[ch] / n; } c.ok = true; }
      todo = todo.filter(([, c]) => !c.ok);
    }
    // pass 2: write
    const enc = (e, J) => Math.max(0, Math.min(255, Math.round((Math.log2(Math.max(e, 1e-6)) - J.B) / J.A * 255)));
    for (const r of recs) {
      const J = r.J; let sky = r.skyE, sn = r.sunE;
      if (r.oldHit) {
        const c = grid.get(gk(r.x, r.z, r.y));
        // (a ghost only darkens: the fill never makes a texel darker than the bake had it, so a plinth's top or a drain's
        // lip filled from its shaded neighbours keeps its own light)
        if (c?.ok) { sky = sky.map((v, ch) => Math.max(v, c.sky[ch])); sn = sn.map((v, ch) => Math.max(v, c.sun[ch])); log.filled++; } else { log.unfilled++; }
      }
      if (r.newSh > 0) log.new_shaded++;
      const k = r.li * 4, b2 = Math.pow(2, J.B);
      for (let ch = 0; ch < 3; ch++) {
        const s2 = sn[ch] * (1 - 0.94 * r.newSh), k2 = sky[ch] * r.ao;
        J.Ld.data[k + ch] = enc(k2 + s2, J); J.Sd.data[k + ch] = enc(s2 * (r.ao * 0.5 + 0.5) + b2, J);
      }
      const d = J.dirty; d[0] = Math.min(d[0], r.px); d[1] = Math.min(d[1], r.py); d[2] = Math.max(d[2], r.px); d[3] = Math.max(d[3], r.py);
    }
    // up to the GPU: the dirty rectangle of each map, into the textures as drawn
    for (const J of jobs) {
      const d = J.dirty; if (!(d[2] >= d[0])) continue;
      const w = d[2] - d[0] + 1, h = d[3] - d[1] + 1;
      for (const [img, tex] of [[J.Ld, J.g.lmT], [J.Sd, J.g.sunT]]) {
        const sub = new Uint8Array(w * h * 4);
        for (let yy = 0; yy < h; yy++) sub.set(img.data.subarray(((d[1] - J.ry0 + yy) * J.RW + (d[0] - J.rx0)) * 4, ((d[1] - J.ry0 + yy) * J.RW + (d[0] - J.rx0 + w)) * 4), yy * w * 4);
        const src = new THREE.DataTexture(sub, w, h, THREE.RGBAFormat);
        renderer.copyTextureToTexture(new THREE.Vector2(d[0], d[1]), src, tex);
        src.dispose();
      }
      J.Ld = J.Sd = null;
    }
    log.ms = Math.round(performance.now() - t0); log.phases = tm;
    log.casters = { old: OLD.length, new: NEW.length };
    return log;
  }

  // the lived-in layout (2026-11-25 day run): each potted plant's impostor card goes with its pot. spec (the glb's scene
  // extras impostor_moves): { mesh: regex, moves: [{ f: its old base (three axes), t: its new base, s: scale, hide }] }.
  // A card is one quad (atmosphere.js impostorAttrs: impC its centre, impQ.z its size); matched by its base within 0.35 m
  // of f in plan and -0.75..+0.3 m in height; moved and scaled about the old base, or collapsed (an empty pot, a pot on its side)
  moveImpostors(spec) {
    const P = typeof spec === 'string' ? JSON.parse(spec) : spec;
    if (!P?.moves?.length) return null;
    const re = new RegExp(P.mesh || '^pf_impostors_bq_Plant_'), moves = P.moves;
    const used = new Uint8Array(moves.length), log = { cards: 0, moved: 0, hidden: 0, unmatched_moves: 0 }, cards = [];
    this.impostorUndo = [];
    const v = new THREE.Vector3();
    this.root.traverse((o) => {
      if (!o.isMesh || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
      o.updateWorldMatrix(true, false);
      const g = o.geometry, pos = g.attributes.position, idx = g.index, C = g.attributes.impC, Q = g.attributes.impQ;
      if (!idx) return;
      const W = o.matrixWorld, Wi = W.clone().invert();
      this.impostorUndo.push([g, pos.array.slice(), C?.array.slice(), Q?.array.slice(), idx.array.slice()]);
      const n = pos.count, par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
      const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
      const ia = idx.array;
      for (let t = 0; t < ia.length; t += 3) { const a = find(ia[t]); for (let j = 1; j < 3; j++) { const b = find(ia[t + j]); if (b !== a) par[b] = a; } }
      const groups = new Map();
      for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
      const hideV = new Uint8Array(n);
      for (const vs of groups.values()) {
        log.cards++;
        let x = 0, z = 0, y0 = Infinity;
        for (const i of vs) { v.fromBufferAttribute(pos, i).applyMatrix4(W); x += v.x / vs.length; z += v.z / vs.length; y0 = Math.min(y0, v.y); }
        let best = -1, bd = 0.35;
        moves.forEach((m, k) => { const d = Math.hypot(x - m.f[0], z - m.f[2]); if (d < bd && y0 - m.f[1] > -0.75 && y0 - m.f[1] < 0.3) { bd = d; best = k; } });   // (a big plant's card starts down in its pot)
        cards.push([x, y0, z, best]);
        if (best < 0) continue;
        const m = moves[best]; used[best] = 1;
        if (m.hide) { for (const i of vs) hideV[i] = 1; log.hidden++; continue; }
        const piv = new THREE.Vector3(x, m.f[1], z), to = new THREE.Vector3(...m.t), s = m.s ?? 1;   // (about its old base: a card set down in the pot stays down in it)
        const move = (arr, i) => { v.fromArray(arr, i * 3).applyMatrix4(W).sub(piv).multiplyScalar(s).add(to).applyMatrix4(Wi); v.toArray(arr, i * 3); };
        for (const i of vs) { move(pos.array, i); if (C) move(C.array, i); if (Q) Q.array[i * 3 + 2] *= s; }
        log.moved++;
      }
      let k = 0;
      for (let t = 0; t + 2 < ia.length; t += 3) if (hideV[ia[t]]) { ia[t + 1] = ia[t + 2] = ia[t]; k++; }
      pos.needsUpdate = true; if (C) C.needsUpdate = true; if (Q) Q.needsUpdate = true; if (k) idx.needsUpdate = true;
      g.computeBoundingSphere(); g.computeBoundingBox();
    });
    log.unmatched_moves = moves.length - used.reduce((a, b) => a + b, 0);
    // (a check: each unmatched move and the card nearest it)
    log.unmatched = moves.map((m, k) => [m, k]).filter(([, k]) => !used[k]).slice(0, 12).map(([m]) => {
      const c = cards.filter((q) => q[3] < 0).map((q) => [Math.hypot(q[0] - m.f[0], q[2] - m.f[2]), q[1] - m.f[1]]).sort((a, b) => a[0] - b[0])[0];
      return { f: m.f, kind: m.kind, near_card: c && c.map((v) => +v.toFixed(2)) };
    });
    log.free_cards = cards.filter((q) => q[3] < 0).length;
    return log;
  }

  // put the placeholder back (A/B checks): the old kit's triangles and the potted plants' cards where they were
  showPlaceholders() {
    for (const [idx, before] of [...(this.placeholderUndo || []), ...(this.stoolUndo || [])]) { idx.array.set(before); idx.needsUpdate = true; }
    for (const [g, p, c, q, ix] of this.impostorUndo || []) {
      g.attributes.position.array.set(p); g.attributes.position.needsUpdate = true;
      if (c) { g.attributes.impC.array.set(c); g.attributes.impC.needsUpdate = true; }
      if (q) { g.attributes.impQ.array.set(q); g.attributes.impQ.needsUpdate = true; }
      g.index.array.set(ix); g.index.needsUpdate = true; g.computeBoundingSphere();
    }
  }

  // a scene state: the busy village ('a' or null) shows everything; an emptied one keeps only what is marked 'both'
  setState(name) {
    this.state = name;
    const empty = (this.cfg.empty_states || ['b']).includes(name);
    for (const p of this.parts) p.mesh.visible = p.on = !empty || p.state === 'both';
    return this.stats();
  }

  stats() {
    const vis = this.parts.filter((p) => p.mesh.visible);
    return { state: this.state, meshes: this.parts.length, visible: vis.length, tris: vis.reduce((s, p) => s + (p.mesh.geometry.index ? p.mesh.geometry.index.count : p.mesh.geometry.attributes.position.count) / 3, 0),
      hidden_triangles: this.hidden, hidden_twins: this.hiddenTwins ?? null, stools: this.stoolLog ?? null, clouds: this.clouds ?? 0, load_ms: this.log.ms, impostors: this.impostorLog, ground: this.groundLog };
  }

  dispose() {
    removeEventListener('gpnt:scene', this._onScene);
    this.showPlaceholders();
    this.scene.remove(this.group);
    for (const p of this.parts) { p.mesh.geometry.dispose(); p.mesh.material.dispose(); }
  }
}
