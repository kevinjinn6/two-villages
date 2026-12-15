// Shek Tsai Leng: three props the author found wanting after playing the live build (2026-12-03). note_by: claude.
//
//   1. THE VAN (veh_van, the movers' HiAce: "Low Poly 2013 Toyota HiAce" by Alvin.Woodly, CC BY 4.0, credit in its glb extras):
//      "texture of truck not photorealistic ... apply same to tailgate, bumper, body etc." The bake ships it as flat colour
//      tiles (prompt_f_bake_stl vehicles.flat_colour) on a faceted low-poly body, with its open rear door a 12-triangle slab
//      whose lightmap islands came out empty (a flat grey board). Here, as the taxi was made better for its film
//      (tools/blender/cs_stl_hsh_taxi.py: satin paint under a clear coat, a dust film on what faces up, road grime low
//      down, a deep semi-gloss black bumper, dusty tyres, lamp lenses with gloss), on the van's own baked meshes:
//        - smooth shading: each part's normals re-made with a crease angle (toCreasedNormals); the bake's sun part is
//          re-weighted by the smooth normal against the normal it was baked with (as atmosphere.js RELIEF does), so the
//          facets go and the bake's light, shadows and passing clouds stay
//        - the surfaces drawn in world space (no texture download): off-white paint with a clear coat, a dust film on
//          what faces up, grime and splash low down and round the wheel arches, faint rain streaks; semi-gloss black
//          bumpers with scuffs; dark rubber tyres dusty low; steel and dull chrome; red lenses with gloss; kraft cardboard
//        - a specular part the baked materials of this scene do not have (atmosphere specular is off here): the sky's
//          reflection, scaled by the bake's own sky light at that point (a shaded panel reflects darkly), and the sun's
//          GGX highlight from the bake's own sun part (its shadows and the clouds kept), base coat + clear coat
//        - the open rear door rebuilt: a 1.44 x 1.21 m top-hinged door, outer skin with a crown, rounded edges, its rear
//          window (the van's own glass material) and the inner trim panel, rubber seal and painted frame seen from below,
//          two gas struts; its light taken from the roof's lightmap (top) and the rear pillars' (underside)
//      State b's hide (veh_van) still hides it all (everything stays under the veh_van node); the ground's baked contact
//      shadow is the ground's own and is not touched. ?vanlook=0 shows the bake's van.
//   2. THE HANDCART in the square (kit_handcart_018 of the scene file, baked into bk_stl_clutter: a block-out of boxes and
//      black octagon wheels): "the texture is very bad, make photorealistic. wheels just come out black". The baked one is
//      taken out of the drawing (its triangles in a box, after the walk's collision was built: it stays solid where it
//      stands, the new one has the same footprint); the new model (tools/blender/stl_handcart.py: timber deck and plank
//      sides, steel frame, spoked steel wheels on treaded tyres, a stand, cardboard boxes; CC0 textures, Poly Haven) is
//      drawn live in its place, lit as the soft props (the scene's sun and sky lights, the sun's shadow map, the clouds'
//      shade, the sky share it sees). Both states (the baked one was). ?handcart=0 shows the bake's.
//   3. THE BAMBOO HEAP by the refuse point (es_refuse_point_0, the edge stops' bake): "bamboo stakes not on grade, end going
//      into ground". The import set the 3.6 m heap flat at the LOWEST ground under its hull (stl_edgestops_import.reground),
//      and the ground there falls ~0.3 m along it, so the poles ran into the slope. Each pole is laid on the grade here:
//      the ground sampled along it, the pole tilted to the ground's line and lifted to clear it, its height in the heap
//      kept (the bottom layer rests on the ground, the rest on each other); the ends that were buried take the lightmap of
//      the pole's open part (the buried part baked black). ?bambooseat=0 shows the bake's.
// Scene file stl_props: { van: {...}, handcart: {...}, bamboo: {...} }. Tiers: the van analogue (a model of the type, its
// weathering a drawing choice), the cart analogue (own model, CC0 textures, placement inferred as the kit's), the heap as the
// edge stops' (analogue). The real fixes for the next bake: docs/runtime_patches.json stl-van-look, stl-handcart, stl-bamboo-seat.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const E0 = 828000, N0 = 841430;
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();

// ------------------------------------------------------------------------------------------------ the van's shader parts
const VAN_KIND = { paint: 0, trim: 1, tyre: 2, steel: 3, chrome: 4, lamp: 5, plate: 6, card: 7, under: 8 };
// which kind each of the van's materials is (the export's names, x_img_ / x_lamp_ prefixed)
const VAN_MATS = [
  [/srp_van_body_white|srp_van_door_white|veh_hiace/, 'paint', 35], [/srp_van_trim_black/, 'trim', 35], [/veh_dark_trim/, 'under', 35],
  [/srp_van_tyre/, 'tyre', 55], [/srp_van_wheel/, 'steel', 50], [/srp_van_hubcap|srp_van_chrome/, 'chrome', 40],
  [/srp_van_under/, 'under', 50], [/x_lamp_/, 'lamp', 40], [/srp_van_plate/, 'plate', 30], [/cardboard/, 'card', 20], [/veh_cage_steel/, 'steel', 30],
];
// per kind: rough, coat, metal, dust amount
const VAN_PAR = { paint: [0.3, 0.75, 0, 1], trim: [0.38, 0, 0, 0.8], tyre: [0.88, 0, 0, 0.9], steel: [0.55, 0, 0.3, 0.8], chrome: [0.28, 0, 0.85, 0.7],
  lamp: [0.07, 1, 0, 0.35], plate: [0.45, 0, 0, 0.8], card: [0.85, 0, 0, 0.3], under: [0.85, 0, 0, 0.6] };

const VAN_VERT_PARS = /* glsl */`
attribute float aVanMask; attribute vec3 aVanN0;
varying vec3 vVanW; varying vec3 vVanN; varying vec3 vVanN0; varying float vVanMask;
`;
const VAN_VERT = /* glsl */`
  vVanW = (modelMatrix * vec4(transformed, 1.0)).xyz; vVanN = normalize(mat3(modelMatrix) * normal);
  vVanN0 = dot(aVanN0, aVanN0) > 0.5 ? normalize(mat3(modelMatrix) * aVanN0) : vVanN; vVanMask = aVanMask;
`;
const VAN_FRAG_PARS = /* glsl */`
varying vec3 vVanW; varying vec3 vVanN; varying vec3 vVanN0; varying float vVanMask;
uniform float uVanKind; uniform vec3 uVanSun; uniform float uVanG; uniform vec4 uVanWheel[4]; uniform vec4 uVanPar;
vec3 vanSpec = vec3(0.0); float vanRough = 0.5; float vanCoat = 0.0; float vanMetal = 0.0;
float vanH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vanN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vanH(i), vanH(i + vec3(1, 0, 0)), f.x), mix(vanH(i + vec3(0, 1, 0)), vanH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(vanH(i + vec3(0, 0, 1)), vanH(i + vec3(1, 0, 1)), f.x), mix(vanH(i + vec3(0, 1, 1)), vanH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float vanF(vec3 p) { float a = 0.0, w = 0.5; for (int i = 0; i < 4; i++) { a += w * vanN(p); p = p * 2.03 + 11.7; w *= 0.5; } return a; }
float vanGGX(vec3 n, vec3 v, vec3 l, float r) {   // D * Vis (Smith, height-correlated), as atmosphere.js spSurface
  float NoL = max(dot(n, l), 0.0), NoV = max(dot(n, v), 1e-3); if (NoL <= 0.0) return 0.0;
  vec3 h = normalize(l + v); float a = r * r, a2 = a * a, NoH = max(dot(n, h), 0.0), d = NoH * NoH * (a2 - 1.0) + 1.0;
  float gv = NoL * sqrt(a2 + (1.0 - a2) * NoV * NoV), gl = NoV * sqrt(a2 + (1.0 - a2) * NoL * NoL);
  return a2 / (PI * d * d) * 0.5 / max(gv + gl, 1e-5);
}
`;
// the surface, in world space: after the map and the vertex colours (diffuseColor is linear)
const VAN_ALBEDO = /* glsl */`
  {
    vec3 p = vVanW; float h = p.y - uVanG; vec3 n = normalize(vVanN);
    float n1 = vanF(p * 2.3), n2 = vanF(p * 9.0 + 3.1), n3 = vanN(p * 37.0);
    float up = smoothstep(0.35, 0.92, n.y), side = 1.0 - abs(n.y);
    float low = 1.0 - smoothstep(0.05, 0.3 + 0.22 * n1, h);
    float splash = 0.0;
    for (int i = 0; i < 4; i++) { vec4 w = uVanWheel[i]; float d = length(p - w.xyz);
      splash = max(splash, (1.0 - smoothstep(w.w * 0.95, w.w * 1.85, d)) * smoothstep(0.42, 0.7, n2 + 0.25 * n3)); }
    float streak = side * smoothstep(0.66, 0.86, vanN(vec3((p.x + p.z) * 26.0, p.y * 0.8, 0.5))) * smoothstep(0.4, 1.3, h);
    const vec3 DUST = vec3(0.36, 0.30, 0.21), GRIME = vec3(0.085, 0.062, 0.04), MUD = vec3(0.14, 0.10, 0.065);
    float k = uVanKind, mask = vVanMask;
    vec3 c = diffuseColor.rgb;
    float dust = uVanPar.w * clamp(up * (0.3 + 0.5 * n1), 0.0, 1.0);
    float grime = uVanPar.w * clamp(low * (0.55 + 0.45 * n2), 0.0, 1.0);
    vanRough = uVanPar.x; vanCoat = uVanPar.y; vanMetal = uVanPar.z;
    if (k < 0.5 && mask > 0.5) { k = 1.0; vanCoat = 0.0; vanRough = 0.55; }   // the rear door's trim and seals
    if (k < 0.5) {   // painted body: off-white satin under a clear coat
      c *= vec3(0.86, 0.855, 0.835) * (0.97 + 0.06 * (n1 - 0.5));   // (the tile's 0.66 read blown out in the low sun)
      c = mix(c, DUST * 1.25, dust * 0.55);
      c = mix(c, GRIME, grime * 0.8);
      c = mix(c, MUD, splash * 0.6);
      c *= 1.0 - 0.16 * streak;
      float dirt = max(dust * 0.9, max(grime, splash));
      vanRough = mix(0.28, 0.85, dirt); vanCoat = uVanPar.y * (1.0 - smoothstep(0.08, 0.6, dirt));
    } else if (k < 1.5) {   // black trim and bumpers: semi-gloss, scuffed, dust on the tops
      float scuff = smoothstep(0.8, 0.95, n3 * 0.55 + n2 * 0.6);
      c = vec3(0.024) * (0.85 + 0.3 * n1);
      c = mix(c, vec3(0.075, 0.072, 0.07), scuff * 0.7);
      c = mix(c, DUST, dust * 0.5 + grime * 0.35);
      vanRough = mix(uVanPar.x, 0.75, max(scuff, max(dust, grime)));
    } else if (k < 2.5) {   // tyres: dark rubber, road dust on the sidewall low down
      c = vec3(0.026) * (0.9 + 0.2 * n2);
      c = mix(c, vec3(0.13, 0.11, 0.085), clamp(0.15 * n1 + 0.2 * low * n2, 0.0, 0.35));
      vanRough = 0.9;
    } else if (k < 3.5) {   // steel wheels, the load cage
      c *= 0.75 + 0.35 * n1; c = mix(c, GRIME, grime * 0.6);
    } else if (k < 4.5) {   // hub caps, dull bright trim
      c = vec3(0.52, 0.53, 0.54) * (0.9 + 0.2 * n1); c = mix(c, DUST, dust * 0.4 + grime * 0.5);
      vanRough = mix(uVanPar.x, 0.7, max(dust, grime)); vanMetal = uVanPar.z * (1.0 - grime);
    } else if (k < 5.5) {   // lamp lenses: the reflector's facets behind a glossy lens
      c *= 0.8 + 0.4 * vanN(p * vec3(70.0, 70.0, 70.0));
    } else if (k < 6.5) {   // number plates
      c = mix(c, GRIME, grime * 0.5 + 0.1 * n2);
    } else if (k < 7.5) {   // cardboard: kraft, box by box
      c = vec3(0.42, 0.27, 0.14) * (0.85 + 0.3 * vanN(floor(p * 2.5)) + 0.08 * (n2 - 0.5));
    } else {   // the underside, the cabin's dark panels
      c = vec3(0.03) * (0.85 + 0.3 * n1);
    }
    diffuseColor.rgb = c;
  }
`;
// the light: in place of the bake's 'reflectedLight.indirectDiffuse += irrOut;' (atmosphere.js, inside its lightmap block)
const VAN_LIGHT = /* glsl */`
  {
    vec3 V = normalize(cameraPosition - vCW);
    vec3 ng = normalize(cross(dFdx(vCW), dFdy(vCW))); if (dot(ng, V) < 0.0) ng = -ng;
    vec3 ns = normalize(vVanN); if (dot(ns, ng) < 0.0) ns = -ns;
    vec3 n0 = normalize(vVanN0); if (dot(n0, ng) < 0.0) n0 = -n0;
    vec3 sunNow = max((sunHere - sunGone) * cLit, 0.0);
    vec3 skyNow = max(irrOut - sunNow, 0.0);
    float rel = clamp(max(dot(ns, uVanSun), 0.0) / max(dot(n0, uVanSun), 0.12), 0.0, 1.8);
    sunNow *= rel;
    float Fv = 0.04 + 0.96 * pow(1.0 - max(dot(ns, V), 1e-3), 5.0);
    reflectedLight.indirectDiffuse += (skyNow + sunNow) * (1.0 - vanMetal) * (1.0 - vanCoat * Fv);   // what the clear coat reflects does not reach the paint
    float r = clamp(vanRough, 0.04, 1.0), NoV = max(dot(ns, V), 1e-3);
    vec3 R = reflect(-V, ns);
    vec3 skyRef = skyNow / max(0.35, 0.55 + 0.45 * ns.y);   // what an open, upward face would see here
    float az = atan(R.z, R.x);   // the tree line round the square, dark in the reflection just above the horizon
    float band = R.y > 0.0 ? 1.0 - smoothstep(0.02, 0.2 + 0.12 * vanN(vec3(az * 5.0, 0.3, 1.7)), R.y) : 0.0;
    vec3 env = skyRef * (R.y > 0.0 ? mix(0.9, 1.4, R.y) * (1.0 - 0.75 * band) : mix(0.4, 0.22, -R.y));
    vec3 F0 = mix(vec3(0.04), diffuseColor.rgb, vanMetal);
    vec3 Fe = F0 + (max(vec3(1.0 - r), F0) - F0) * pow(1.0 - NoV, 5.0);
    vec3 base = Fe * env * mix(1.0, 0.3, r) + PI * sunNow * F0 * vanGGX(ns, V, uVanSun, r) / max(dot(ns, uVanSun), 0.05) * max(dot(ns, uVanSun), 0.0);
    float Fc = 0.04 + 0.96 * pow(1.0 - NoV, 5.0);
    vec3 coat = Fc * env + PI * sunNow * 0.04 * vanGGX(ns, V, uVanSun, 0.06);
    vanSpec = base * (1.0 - vanCoat * Fc) + coat * vanCoat;
  }
`;

// after a bake with the van's own albedo atlas (prompt_f_bake_stl vehicles.flat_colour without veh_van): its colours are the
// bake's; only the surface response stays (scene file stl_props.van.albedo: false)
const VAN_PAR_ONLY = /* glsl */`
  vanRough = uVanPar.x; vanCoat = uVanPar.y; vanMetal = uVanPar.z;
  if (uVanKind < 0.5 && vVanMask > 0.5) { vanCoat = 0.0; vanRough = 0.55; }
`;

function vanKindOf(name) { for (const [re, k, crease] of VAN_MATS) if (re.test(name)) return [k, crease]; return [null, 0]; }

// ------------------------------------------------------------------------------------------------ the module
export class StlProps {
  constructor({ scene, root, atmo = null, walker = null, base, cfg = {} }) {
    Object.assign(this, { scene, root, atmo, walker, base, cfg });
    this.log = {};
  }

  async load() {
    const C = this.cfg;
    if (C.van && C.van.off !== true && q.get('vanlook') !== '0') this.log.van = await this.vanLook(C.van).catch((e) => { console.warn('stl_props van:', e); return { error: String(e.message || e) }; });
    if (C.bamboo && C.bamboo.off !== true && q.get('bambooseat') !== '0') this.log.bamboo = this.tryRun('bamboo', () => this.bambooSeat(C.bamboo));
    if (C.handcart && C.handcart.off !== true && q.get('handcart') !== '0') this.log.handcart = await this.handcart(C.handcart).catch((e) => ({ error: String(e.message || e) }));
    if (C.boxes && C.boxes.off !== true && q.get('boxes') !== '0') this.log.boxes = await this.boxes(C.boxes).catch((e) => { console.warn('stl_props boxes:', e); return { error: String(e.message || e) }; });
    if (C.heap && C.heap.off !== true && q.get('heap') !== '0') this.log.heap = await this.heap(C.heap).catch((e) => { console.warn('stl_props heap:', e); return { error: String(e.message || e) }; });
    if (C.shade_net && C.shade_net.off !== true && q.get('shadenet') !== '0') this.log.shade_net = await this.shadeNet(C.shade_net).catch((e) => { console.warn('stl_props shade_net:', e); return { error: String(e.message || e) }; });
    if (C.entrance && C.entrance.off !== true && q.get('entrance') !== '0') this.log.entrance = await this.entrance(C.entrance).catch((e) => { console.warn('stl_props entrance:', e); return { error: String(e.message || e) }; });
    if (typeof window !== 'undefined') window.__stlProps = this;
    console.info('stl_props:', JSON.stringify(this.log));
    return this;
  }

  tryRun(what, f) { try { return f(); } catch (e) { console.warn(`stl_props ${what}:`, e); return { error: String(e.message || e) }; } }

  // ---------------------------------------------------------------------------------------------- 1. the van
  async vanLook(V) {
    const van = this.root.getObjectByName(V.node || 'veh_van');
    if (!van) return { skipped: 'no veh_van' };
    van.updateMatrixWorld(true);
    const parts = [];
    van.traverse((o) => { if (o.isMesh) parts.push(o); });
    // the wheels: the tyres' vertices in four quadrants about the van's centre (the splash round each arch)
    const tyre = parts.find((o) => /srp_van_tyre/.test(o.material?.name || ''));
    const bb = new THREE.Box3().setFromObject(van), c = bb.getCenter(new THREE.Vector3());
    const wheels = [];
    if (tyre) {
      const p = tyre.geometry.attributes.position, v = new THREE.Vector3(), Q = [0, 1, 2, 3].map(() => new THREE.Box3());
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(tyre.matrixWorld); Q[(v.x > c.x ? 1 : 0) + (v.z > c.z ? 2 : 0)].expandByPoint(v); }
      for (const b of Q) if (!b.isEmpty()) { const m = b.getCenter(new THREE.Vector3()); wheels.push(new THREE.Vector4(m.x, m.y, m.z, (b.max.y - b.min.y) / 2)); }
    }
    while (wheels.length < 4) wheels.push(new THREE.Vector4(0, -1e4, 0, 0.01));
    const groundY = V.ground_y ?? bb.min.y;
    const sun = this.atmo?.sunToward ? this.atmo.sunToward().clone().normalize() : new THREE.Vector3(-0.8, 0.35, 0.1).normalize();
    const shared = { uVanSun: { value: sun }, uVanG: { value: groundY }, uVanWheel: { value: wheels } };
    this.vanU = shared;
    const out = { parts: 0, smoothed: 0, door: null, kinds: {} };
    // the door first (it replaces veh_van_18's slab; its geometry carries its own normals and light sources)
    const doorMesh = parts.find((o) => /srp_van_door_white/.test(o.material?.name || ''));
    if (doorMesh && V.door !== false) {
      out.door = this.vanDoor(van, doorMesh, parts, V.door || {}, await this.lmReader(van).catch(() => null));
      // the old door's own struts (veh_cage_steel) and its window quad (the one glass face behind the body) go with it
      for (const o of parts) {
        const n = o.material?.name || '', b = new THREE.Box3().setFromObject(o);
        if (/veh_cage_steel/.test(n) || (/glass/.test(n) && !/lamp/.test(n) && b.min.z > bb.max.z - 1.3 && b.min.y > doorMesh.geometry.boundingBox.min.y - 0.3 && o.geometry.index?.count <= 12)) {
          o.visible = false; (out.door.hidden ||= []).push(o.name);
        }
      }
    }
    for (const o of parts) {
      const m = o.material;
      if (!m || Array.isArray(m) || !m.isMeshBasicMaterial || !m.lightMap) continue;   // the glass (x_glass_clear) keeps its own
      const [kind, crease] = vanKindOf(m.name);
      if (!kind) continue;
      let g = o.geometry;
      if (!o.userData.vanDoor) {   // smooth shading, the export's normals kept (aVanN0: what the bake's light was made with)
        g = g.clone(); if (g.attributes.normal) g.setAttribute('aVanN0', g.attributes.normal.clone());
        g = toCreasedNormals(g, THREE.MathUtils.degToRad(V.crease_deg?.[kind] ?? crease));
        g.computeBoundingSphere(); g.computeBoundingBox();
        o.geometry = g; out.smoothed++;
      }
      // (the cardboard tile in the load is a copy per mesh: the conversion made one material per mesh; checked 2026-12-03)
      const par = V.par?.[kind] || VAN_PAR[kind];
      const U = { ...shared, uVanKind: { value: VAN_KIND[kind] }, uVanPar: { value: new THREE.Vector4(...par) } };
      const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
      m.onBeforeCompile = (sh, r) => {
        prev?.call(m, sh, r);
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${VAN_VERT_PARS}`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VAN_VERT}`);
        const f0 = sh.fragmentShader;
        sh.fragmentShader = f0.replace('#include <common>', `#include <common>\n${VAN_FRAG_PARS}`)
          .replace('#include <color_fragment>', `#include <color_fragment>\n${V.albedo === false ? VAN_PAR_ONLY : VAN_ALBEDO}`)
          .replace('reflectedLight.indirectDiffuse += irrOut;', VAN_LIGHT)
          .replace('vec3 outgoingLight = reflectedLight.indirectDiffuse;', 'vec3 outgoingLight = reflectedLight.indirectDiffuse + vanSpec;');
        if (!f0.includes('reflectedLight.indirectDiffuse += irrOut;')) console.warn('stl_props van: the lightmap block was not found in', m.name);
      };
      m.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|stlvan`;
      m.needsUpdate = true;
      out.parts++; out.kinds[kind] = (out.kinds[kind] || 0) + 1;
    }
    return out;
  }

  // the open rear door: veh_van_18's slab (its hinge, width and opening angle) rebuilt as a door
  vanDoor(van, slab, parts, D, LM) {
    const g0 = slab.geometry, p0 = g0.attributes.position, v = new THREE.Vector3();
    const bx = new THREE.Box3();
    for (let i = 0; i < p0.count; i++) bx.expandByPoint(v.fromBufferAttribute(p0, i).applyMatrix4(slab.matrixWorld));
    // the slab: hinge at its min z (lower, inside the roof's rear edge), free end at max z, rising toward it
    let yHinge = 0, yEnd = 0, nh = 0, ne = 0;
    for (let i = 0; i < p0.count; i++) { v.fromBufferAttribute(p0, i).applyMatrix4(slab.matrixWorld); if (v.z < bx.min.z + 0.05) { yHinge += v.y; nh++; } else if (v.z > bx.max.z - 0.05) { yEnd += v.y; ne++; } }
    yHinge /= nh; yEnd /= ne;
    const x0 = bx.min.x, x1 = bx.max.x, W = x1 - x0, H0 = new THREE.Vector3(0, yHinge, bx.min.z), E = new THREE.Vector3(0, yEnd, bx.max.z);
    const dv = E.clone().sub(H0); const Lv = dv.length(); dv.normalize();
    const nUp = new THREE.Vector3(0, dv.z, -dv.y).normalize();   // the outer skin's side (up when open)
    const T = D.thick_m ?? 0.07, crown = D.crown_m ?? 0.022, bow = D.bow_m ?? 0.03;
    // its light: one texel of the van's own lightmap per side, read from the bake (the slab's own islands came out empty):
    // the top skin takes the brightest of the roof's rear (open sky and sun, as the opened door's outer face), the underside
    // the brighter ones (85th percentile) of the faces turned down above the wheels (light from the ground: mirrors, sills, the roof's lip)
    const body = parts.find((o) => /srp_van_body_white/.test(o.material?.name || ''));
    const pick = { top: null, under: null }, cand = { top: [], under: [] };
    if (body) {
      const g = body.geometry, P = g.attributes.position, N = g.attributes.aVanN0 || g.attributes.normal, U1 = g.attributes.uv1, w = new THREE.Vector3(), n = new THREE.Vector3();
      const gy = bx.min.y - 1.9;
      for (let i = 0; i < P.count; i++) {
        w.fromBufferAttribute(P, i).applyMatrix4(body.matrixWorld); n.fromBufferAttribute(N, i);
        const uv = [U1.getX(i), U1.getY(i)], e = LM ? LM.irr(uv[0], uv[1]) : 0;
        if (w.z > bx.min.z - 0.9 && w.z < bx.min.z + 0.02 && w.y > yHinge - 0.05 && Math.abs(n.y) > 0.9) cand.top.push([e, uv]);
        if (Math.abs(n.y) > 0.6 && w.y < yHinge - 0.3 && w.y > gy + 0.75) cand.under.push([e, uv]);
      }
      cand.top.sort((a, b) => b[0] - a[0]); cand.under.sort((a, b) => a[0] - b[0]);
      pick.top = cand.top[Math.min(cand.top.length - 1, 2)]?.[1] || null;
      pick.under = cand.under[Math.floor(cand.under.length * (D.under_pct ?? 0.85))]?.[1] || null;
    }
    const uvFrom = (side) => (side > 0 ? pick.top : pick.under) || pick.top || [0.5, 0.5];
    const src = { top: cand.top, under: cand.under };
    // a grid in (u across, s along), its lines on the window's and the trim's edges
    const win = D.window || { u: [0.075, 0.925], s: [0.07, 0.55] };
    const us = [...new Set([0, 0.008, 0.02, 0.04, win.u[0], 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.88, win.u[1], 0.96, 0.98, 0.992, 1].map((x) => +x.toFixed(4)))].sort((a, b) => a - b);
    const ss = [...new Set([0, 0.008, 0.02, 0.04, win.s[0], 0.15, 0.25, 0.35, 0.45, win.s[1], 0.62, 0.7, 0.78, 0.86, 0.92, 0.96, 0.98, 0.992, 1].map((x) => +x.toFixed(4)))].sort((a, b) => a - b);
    const inWin = (u, s) => u > win.u[0] + 1e-4 && u < win.u[1] - 1e-4 && s > win.s[0] + 1e-4 && s < win.s[1] - 1e-4;
    const edgeK = (u, s) => { const d = Math.min(u * W, (1 - u) * W, s * Lv, (1 - s) * Lv); return Math.sqrt(Math.min(1, d / 0.035)); };
    const mid = (u, s) => H0.clone().addScaledVector(dv, s * Lv).setX(x0 + u * W);
    const pos = [], col = [], msk = [], uv1 = [], n0 = [], idx = [];
    const vert = (P, c, m, uv, nn) => { pos.push(P.x, P.y, P.z); col.push(...c); msk.push(m); uv1.push(...uv); n0.push(...nn); return pos.length / 3 - 1; };
    const PAINT = [1, 1, 1], RUBBER = [0.045, 0.045, 0.045], TRIM = [0.27, 0.27, 0.26], RECESS = [0.2, 0.2, 0.195], BLACK = [0.05, 0.05, 0.05];
    const surf = (side) => {   // side +1 outer skin, -1 inner face
      const ix = [];
      for (let j = 0; j < ss.length; j++) {
        ix.push([]);
        for (let i = 0; i < us.length; i++) {
          const u = us[i], s = ss[j], e = edgeK(u, s);
          const bulge = side > 0 ? crown * (1 - (2 * u - 1) ** 2) + bow * Math.sin(Math.PI * s) : 0;
          const P = mid(u, s).addScaledVector(nUp, side * (T / 2) * e + bulge * e);
          let c = PAINT, m = 0;
          const dE = Math.min(u * W, (1 - u) * W, s * Lv, (1 - s) * Lv);
          const nearWin = u >= win.u[0] - 0.035 && u <= win.u[1] + 0.035 && s >= win.s[0] - 0.035 && s <= win.s[1] + 0.035;
          if (side > 0) { if (nearWin) { c = BLACK; m = 1; } }   // the glass's black ceramic band
          else if (dE < 0.028) { c = RUBBER; m = 1; }            // the seal round the edge
          else if (dE < 0.07 || nearWin) { c = nearWin && dE >= 0.07 ? RUBBER : PAINT; m = nearWin && dE >= 0.07 ? 1 : 0; }   // painted frame; the window's rubber
          else { c = s > 0.66 && s < 0.9 && u > 0.25 && u < 0.75 ? RECESS : TRIM; m = 1; }   // the trim panel, its pull recess
          const uv = uvFrom(side);
          ix[j].push(vert(P, c, m, uv, side > 0 ? [0, 1, 0] : [0, 0, 1]));
        }
      }
      for (let j = 0; j + 1 < ss.length; j++) for (let i = 0; i + 1 < us.length; i++) {
        if (inWin((us[i] + us[i + 1]) / 2, (ss[j] + ss[j + 1]) / 2)) continue;
        const a = ix[j][i], b = ix[j][i + 1], c2 = ix[j + 1][i], d = ix[j + 1][i + 1];
        if (side > 0) idx.push(a, c2, b, b, c2, d); else idx.push(a, b, c2, b, d, c2);
      }
      return ix;
    };
    const top = surf(1), bot = surf(-1);
    // the window's reveal: outer to inner round the opening (rubber)
    const iu = [us.indexOf(win.u[0]), us.indexOf(win.u[1])], is = [ss.indexOf(win.s[0]), ss.indexOf(win.s[1])];
    const ring = [];
    for (let i = iu[0]; i <= iu[1]; i++) ring.push([is[0], i]);
    for (let j = is[0] + 1; j <= is[1]; j++) ring.push([j, iu[1]]);
    for (let i = iu[1] - 1; i >= iu[0]; i--) ring.push([is[1], i]);
    for (let j = is[1] - 1; j > is[0]; j--) ring.push([j, iu[0]]);
    const rv = ring.map(([j, i]) => { const a = top[j][i], b = bot[j][i];
      return [vert(new THREE.Vector3(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]), RUBBER, 1, [uv1[b * 2], uv1[b * 2 + 1]], [0, 0, 1]),
              vert(new THREE.Vector3(pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]), RUBBER, 1, [uv1[b * 2], uv1[b * 2 + 1]], [0, 0, 1])]; });
    for (let k = 0; k < rv.length; k++) { const [a, b] = rv[k], [c2, d] = rv[(k + 1) % rv.length]; idx.push(a, b, c2, c2, b, d); }
    // two gas struts, body pillar to the door's underside
    const strut = (xs) => {
      const A = new THREE.Vector3(xs, yHinge - 0.5, bx.min.z - 0.03), Bp = mid((xs - x0) / W, 0.36).addScaledVector(nUp, -T / 2 - 0.01);
      const uvA = uvFrom(-1);
      const seg = (P, Q, r, c) => {
        const d = Q.clone().sub(P), L = d.length(); d.normalize();
        const a = Math.abs(d.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), e1 = new THREE.Vector3().crossVectors(d, a).normalize(), e2 = new THREE.Vector3().crossVectors(d, e1);
        const base = pos.length / 3, S = 8;
        for (let k = 0; k < S; k++) { const t = k / S * Math.PI * 2, o = e1.clone().multiplyScalar(Math.cos(t) * r).addScaledVector(e2, Math.sin(t) * r);
          vert(P.clone().add(o), c, 1, uvA, [o.x, o.y, o.z].map((x) => x / r)); vert(Q.clone().add(o), c, 1, uvA, [o.x, o.y, o.z].map((x) => x / r)); }
        for (let k = 0; k < S; k++) { const a0 = base + k * 2, b0 = base + ((k + 1) % S) * 2; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1); }
        void L;
      };
      const M = A.clone().lerp(Bp, 0.55);
      seg(A, M, 0.014, [0.035, 0.035, 0.035]); seg(M, Bp, 0.0075, [0.55, 0.56, 0.57]);
    };
    strut(x0 + 0.07); strut(x1 - 0.07);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aVanMask', new THREE.Float32BufferAttribute(msk, 1));
    g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
    g.setAttribute('aVanN0', new THREE.Float32BufferAttribute(n0, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // world -> the slab's own frame (its matrix is the identity in the export; kept general)
    g.applyMatrix4(slab.matrixWorld.clone().invert());
    g.computeBoundingSphere(); g.computeBoundingBox();
    slab.userData.vanDoor = true; slab.userData.bakedGeometry = g0;
    slab.geometry = g;
    slab.material.vertexColors = true; slab.material.needsUpdate = true;
    // the rear window: the van's own glass material, on a quad set into the opening
    const glassSrc = parts.find((o) => /glass/.test(o.material?.name || '') && !/lamp/.test(o.material?.name || ''));
    let glass = null;
    if (glassSrc) {
      const gp = [], gi = [];
      const c4 = [[win.u[0], win.s[0]], [win.u[1], win.s[0]], [win.u[1], win.s[1]], [win.u[0], win.s[1]]];
      for (const [u, s] of c4) { const P = mid(u, s).addScaledVector(nUp, T * 0.15); gp.push(P.x, P.y, P.z); }
      gi.push(0, 1, 2, 0, 2, 3);
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setIndex(gi); gg.computeVertexNormals();
      gg.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
      glass = new THREE.Mesh(gg, glassSrc.material); glass.name = 'veh_van_rear_window'; glass.userData.noCollide = true;
      glass.renderOrder = glassSrc.renderOrder;
      van.add(glass);
    }
    return { tris: idx.length / 3, width_m: +W.toFixed(2), length_m: +Lv.toFixed(2), hinge_y: +yHinge.toFixed(2), light_src: { top: src.top.length, under: src.under.length, top_irr: +(src.top[2]?.[0] ?? 0).toFixed(3), under_irr: +(src.under[Math.floor(src.under.length * (D.under_pct ?? 0.85))]?.[0] ?? 0).toFixed(3) }, window: !!glass };
  }

  // the van's lightmap read back (decoded irradiance at a uv1), for choosing the door's light
  async lmReader(van) {
    const ud = van.userData || {}, baseUrl = this.atmo?.baseUrl;
    if (!ud.lightmap || !baseUrl) return null;
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = new URL(ud.lightmap, baseUrl).href; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
    const d = x.getImageData(0, 0, im.width, im.height).data, [A, B] = ud.lm_log || [14, -10];
    return { irr: (u, v) => { const px = Math.min(im.width - 1, Math.max(0, Math.floor(u * im.width))), py = Math.min(im.height - 1, Math.max(0, Math.floor(v * im.height)));
      return 2 ** (d[(py * im.width + px) * 4] / 255 * A + B); } };
  }

  // ---------------------------------------------------------------------------------------------- 2. the handcart
  async handcart(H) {
    // (a) the baked block-out out of the drawing (the walk's collision was built before: it stays solid)
    const box = H.drop;   // { mesh, en: [E0, N0, E1, N1] or obb: { E, N, heading_deg, half: [a, b] }, y: [y0, y1] }
    let dropped = 0;
    if (box) {
      const re = new RegExp(box.mesh || '^bk_stl_clutter'), [y0, y1] = box.y || [-1e9, 1e9];
      const O = box.obb, hr = THREE.MathUtils.degToRad(O.heading_deg);
      // Blender's heading about +Z: its local X is (cos h, sin h) in (E, N) -> three (cos h, -sin h); off: the box's centre along it
      const ax = Math.cos(hr), az = -Math.sin(hr), bxv = -Math.sin(hr), bzv = -Math.cos(hr);
      const cx = O.E - E0 + ax * (O.off ?? 0), cz = N0 - O.N + az * (O.off ?? 0);
      const v = new THREE.Vector3();
      const inside = (P, i, M) => { v.fromBufferAttribute(P, i).applyMatrix4(M); const dx = v.x - cx, dz = v.z - cz;
        return v.y >= y0 && v.y <= y1 && Math.abs(dx * ax + dz * az) <= O.half[0] && Math.abs(dx * bxv + dz * bzv) <= O.half[1]; };
      this.root.traverse((o) => {
        if (!o.isMesh || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
        const g = o.geometry, P = g.attributes.position, idx = g.index; if (!idx) return;
        o.updateWorldMatrix(true, false);
        let n = 0;
        for (let t = 0; t < idx.count; t += 3) {
          const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
          if (a === b && b === c) continue;
          if (inside(P, a, o.matrixWorld) && inside(P, b, o.matrixWorld) && inside(P, c, o.matrixWorld)) { idx.setX(t + 1, a); idx.setX(t + 2, a); n++; }
        }
        if (n) { idx.needsUpdate = true; dropped += n; }
      });
    }
    // (b) the model, at the kit piece's place (its foot on the floor found there)
    const gltf = await new GLTFLoader().loadAsync(new URL(H.glb, this.base).href);
    const node = gltf.scene; node.name = 'stl_handcart';
    const x = H.E - E0, z = N0 - H.N;
    let y = H.y;
    if (y == null && this.walker?.floorAt) { const f = this.walker.floorAt(x, (H.y_hint ?? 12) + 0.5, z); y = f ? f.y : H.y_hint; }
    node.position.set(x, y ?? 0, z);
    node.rotation.y = THREE.MathUtils.degToRad(H.heading_deg ?? 0);   // Blender's heading about +Z = three's about +Y
    node.userData = { ...(gltf.scene.userData || {}), noCollide: true, tier: H.tier || 'analogue (own model, CC0 textures; placement inferred, as the kit piece)' };
    const open = this.openness(new THREE.Vector3(x, (y ?? 0) + 0.6, z));
    let tris = 0;
    node.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.userData.noCollide = true;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        if (m.map) m.map.anisotropy = 8;
        m.envMapIntensity = 0;
        const prev = m.onBeforeCompile;
        m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.uniforms.uHcSky = { value: open };
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHcSky;')
            .replace('#include <lights_fragment_end>', 'irradiance *= uHcSky;\n#include <lights_fragment_end>'); };
        m.customProgramCacheKey = () => 'stl-handcart';
      }
    });
    this.scene.add(node);
    let clouds = 0; try { clouds = this.atmo?.addCloudShadows?.(node) ?? 0; } catch (e) { /* no clouds */ }
    this.cart = node;
    return { dropped_triangles: dropped, tris, at: [x, +(y ?? 0).toFixed(3), z], sky: +open.toFixed(2), clouds };
  }

  // ---------------------------------------------------------------------------------------------- 4. the boxes
  // THE SQUARE'S CARDBOARD BOXES (2026-12-03; the author, of the van's load and the handcart's boxes: "make the edits for the boxes you
  // made more realistic apply to the other boxes" round the van): every kit box of the scene file there (plain srp_cardboard
  // blocks with a tape band, baked into bk_stl_clutter / bk_stl_lane) taken out of the drawing (its triangles inside its own box;
  // the walk's collision was built first, so it stays solid) and a copy of Poly Haven's cardboard_box_01 (CC0;
  // game/assets/stlprops/stl_box.glb, tools/blender/make_stl_box_glb.py) put in its place, scaled to its size (long side to long
  // side), turned to its heading, lit live as the handcart. A stack: { stack: n } splits the piece into n boxes one on another (the
  // wrapped fridge). van: the boxes in the van's load (one mesh, a box per connected piece) the same way. Tier analogue. note_by: claude
  async boxes(B) {
    const gltf = await new GLTFLoader().loadAsync(new URL(B.glb, this.base).href);
    let src = null; gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
    if (!src) return { error: 'no mesh in ' + B.glb };
    src.geometry.computeBoundingBox();
    const ub = src.geometry.boundingBox, U = ub.getSize(new THREE.Vector3());   // three: x = Blender X, y = up, z = Blender Y
    const mat = src.material; if (mat.map) mat.map.anisotropy = 8; mat.envMapIntensity = 0;
    const out = { placed: 0, dropped_triangles: 0, missing: [] };
    const re = new RegExp(B.mesh || '^bk_stl_(clutter|lane)'), meshes = [];
    this.root.traverse((o) => { if (o.isMesh && o.geometry.index && (re.test(o.name) || re.test(o.parent?.name || ''))) meshes.push(o); });
    const v = new THREE.Vector3();
    // drop the baked triangles wholly inside an oriented box (three x, z centre; axis a; half sizes; y range), 3 cm slack
    const drop = (cx, cz, hr, ha, hb, y0, y1) => {
      const ax = Math.cos(hr), az = -Math.sin(hr), bx = -az, bz = ax;   // Blender heading about +Z -> three (cos h, -sin h)
      const inside = (P, i, M) => { v.fromBufferAttribute(P, i).applyMatrix4(M); const dx = v.x - cx, dz = v.z - cz;
        return v.y >= y0 - 0.03 && v.y <= y1 + 0.03 && Math.abs(dx * ax + dz * az) <= ha + 0.03 && Math.abs(dx * bx + dz * bz) <= hb + 0.03; };
      let n = 0;
      for (const o of meshes) {
        const g = o.geometry, P = g.attributes.position, idx = g.index; o.updateWorldMatrix(true, false);
        let k = 0;
        for (let t = 0; t < idx.count; t += 3) {
          const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2); if (a === b && b === c) continue;
          if (inside(P, a, o.matrixWorld) && inside(P, b, o.matrixWorld) && inside(P, c, o.matrixWorld)) { idx.setX(t + 1, a); idx.setX(t + 2, a); k++; }
        }
        if (k) { idx.needsUpdate = true; n += k; }
      }
      return n;
    };
    const group = new THREE.Group(); group.name = 'stl_boxes';
    group.userData = { noCollide: true, tier: 'analogue (cardboard_box_01, Poly Haven CC0; placed as the scene file\'s kit boxes)' };
    const place = (x, yBase, z, hr, dx, dy, dz, seed) => {   // dx, dy: the box's own horizontal sizes (Blender X, Y), dz its height
      let h = hr, sx = dx / U.x, sz = dy / U.z;
      if ((dx >= dy) !== (U.x >= U.z)) { h += Math.PI / 2; sx = dx / U.z; sz = dy / U.x; }   // long side to long side
      const m = new THREE.Mesh(src.geometry, mat);
      m.scale.set(sx, dz / U.y, sz); m.rotation.y = h + (seed % 2 ? Math.PI : 0);   // (half of them turned round: the print differs)
      m.position.set(x, yBase - ub.min.y * (dz / U.y), z);
      m.castShadow = m.receiveShadow = true; m.userData.noCollide = true;
      group.add(m); out.placed++;
    };
    for (const it of [].concat(B.items || [])) {
      const x = it.E - E0, z = N0 - it.N, hr = THREE.MathUtils.degToRad(it.h ?? 0), [dx, dy, dz] = it.d;
      out.dropped_triangles += drop(x, z, hr, dx / 2, dy / 2, it.z, it.z + dz);
      const n = Math.max(1, it.stack || 1);
      for (let k = 0; k < n; k++) place(x, it.z + k * dz / n, z, hr, dx, dy, dz / n, (it.seed ?? out.placed) + k);
    }
    // the van's load: one mesh of boxes (veh_van_20 in the 1 Dec bake: kit cardboard), a box per connected piece
    if (B.van) {
      const vm = []; this.root.getObjectByName(B.van.node || 'veh_van')?.traverse((o) => { if (o.isMesh && new RegExp(B.van.material || 'cardboard').test(o.material?.name || '')) vm.push(o); });
      for (const o of vm) {
        const g = o.geometry, P = g.attributes.position, idx = g.index; o.updateWorldMatrix(true, false);
        const parent = new Int32Array(P.count).map((_, i) => i), find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
        const key = (i) => { v.fromBufferAttribute(P, i); return `${v.x.toFixed(4)},${v.y.toFixed(4)},${v.z.toFixed(4)}`; }, same = new Map();
        for (let i = 0; i < P.count; i++) { const k = key(i); if (same.has(k)) parent[find(i)] = find(same.get(k)); else same.set(k, i); }
        const N = idx ? idx.count : P.count, at = (t) => (idx ? idx.getX(t) : t);   // (the van pass leaves it non-indexed: a triangle's corners joined here)
        for (let t = 0; t < N; t += 3) { const a = find(at(t)); parent[find(at(t + 1))] = a; parent[find(at(t + 2))] = a; }
        const boxes = new Map();
        for (let i = 0; i < P.count; i++) { const r = find(i); v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); (boxes.get(r) || boxes.set(r, new THREE.Box3()).get(r)).expandByPoint(v); }
        let k = 0;
        for (const bb of boxes.values()) {
          const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
          if (Math.min(sz.x, sz.y, sz.z) < 0.05) continue;
          place(c.x, bb.min.y, c.z, 0, sz.x, sz.z, sz.y, k++);   // (axis-aligned: the van stands square to the grid, heading 90)
        }
        o.visible = false; out.van = (out.van || 0) + k;
      }
    }
    for (const m of group.children) {
      const open = this.openness(new THREE.Vector3(m.position.x, m.position.y + 0.6, m.position.z));
      m.material = mat.clone(); const mm = m.material, prev = mm.onBeforeCompile;
      mm.onBeforeCompile = (sh, r) => { prev?.call(mm, sh, r); sh.uniforms.uHcSky = { value: open };
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHcSky;')
          .replace('#include <lights_fragment_end>', 'irradiance *= uHcSky;\n#include <lights_fragment_end>'); };
      mm.customProgramCacheKey = () => 'stl-box';   // (one program; each box its own sky share, a uniform)
    }
    this.scene.add(group);
    try { out.clouds = this.atmo?.addCloudShadows?.(group) ?? 0; } catch (e) { /* no clouds */ }
    this.boxGroup = group;
    return out;
  }

  // ---------------------------------------------------------------------------------------------- 4b. the lane head's props
  // THE LANE HEAD'S PROPS (2026-12-04; the author: "the leaves appear through the planter on the right hanging pots. the textures
  // inside and the objects there should have the same quality we gave the cardboard boxes", then "continue to improve the texture
  // quality of the objects in the first entrance alley scene"): the bake's three hung pots (a 140-face bucket with flat leaf cards
  // through its sides), the two green hose rings (a torus) and the open shed's stock (plain white and brown blocks, a stool of red
  // sticks) are taken out of the drawing (the baked triangles wholly inside each piece's box: the glb's extras entrance_drop, made
  // by the scene-file fix tools/blender/stl_fix_entrance_props_2026_12_04.py from the same geometry), and the fix's pieces drawn
  // live in their place (game/assets/stlprops/stl_entrance_props.glb, tools/blender/make_stl_entrance_glb.py): lathed plastic
  // hanging pots with soil and an arrowhead vine (Poly Haven potted_plant_02's leaves, CC0), Poly Haven's wall hose, crates, paint
  // and oil tins, gallon bottles, a cement bag, cardboard boxes (CC0) and the kit stool. Lit as the boxes (the scene's lights and
  // shadow map, the sky share each piece sees, the clouds). Runtime patch stl-entrance-props; ?entrance=0 shows the bake's.
  async entrance(Ec) {
    const gltf = await new GLTFLoader().loadAsync(new URL(Ec.glb, this.base).href);
    const node = gltf.scene; node.name = 'stl_entrance_props';
    let side = { drop: [] }; node.traverse((o) => { if (o.userData?.entrance_drop) side = { drop: JSON.parse(o.userData.entrance_drop) }; });   // (the drop boxes ride in the glb's extras)
    const out = { pieces: 0, tris: 0, dropped_triangles: 0, boxes: (side.drop || []).length };
    // the drop: one pass over the baked meshes, each vertex tested against the boxes (three x, z centre, axis, half sizes, y range)
    const B = (side.drop || []).map((d) => { const h = THREE.MathUtils.degToRad(d.h || 0), sl = Ec.slack ?? 0.03;
      return { cx: d.E - E0, cz: N0 - d.N, ax: Math.cos(h), az: -Math.sin(h), ha: d.half[0] + sl, hb: d.half[1] + sl, y0: d.z[0] - sl, y1: d.z[1] + sl }; });
    if (B.length) {
      const U = new THREE.Box3(); for (const b of B) { const r = Math.hypot(b.ha, b.hb); U.expandByPoint(new THREE.Vector3(b.cx - r, b.y0, b.cz - r)); U.expandByPoint(new THREE.Vector3(b.cx + r, b.y1, b.cz + r)); }
      const re = new RegExp(Ec.mesh || '^bk_stl_(clutter|facades_v2)'), v = new THREE.Vector3();
      const within = (b) => { const dx = v.x - b.cx, dz = v.z - b.cz;
        return v.y >= b.y0 && v.y <= b.y1 && Math.abs(dx * b.ax + dz * b.az) <= b.ha && Math.abs(-dx * b.az + dz * b.ax) <= b.hb; };
      this.root.traverse((o) => {
        if (!o.isMesh || !o.geometry.index || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
        o.updateWorldMatrix(true, false);
        const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
        if (!g.boundingBox.clone().applyMatrix4(o.matrixWorld).intersectsBox(U)) return;
        const P = g.attributes.position, idx = g.index, inBox = new Int16Array(P.count).fill(-1);
        for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); if (!U.containsPoint(v)) continue;
          for (let k = 0; k < B.length; k++) if (within(B[k])) { inBox[i] = k; break; } }
        let n = 0;
        const test = (i, k) => { v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); return within(B[k]); };
        for (let t = 0; t < idx.count; t += 3) {
          const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2); if (a === b && b === c) continue;
          const k = inBox[a]; if (k < 0 || inBox[b] < 0 || inBox[c] < 0) continue;
          if ((inBox[b] === k || test(b, k)) && (inBox[c] === k || test(c, k))) { idx.setX(t + 1, a); idx.setX(t + 2, a); n++; }
        }
        if (n) { idx.needsUpdate = true; out.dropped_triangles += n; }
      });
    }
    node.userData = { ...(node.userData || {}), noCollide: true, tier: 'analogue (models of the type, CC0: Poly Haven; the hung pots drawn; placed as the scene file\'s own pieces)' };
    // the second pass (2026-12-04, tools/blender/stl_fix_entrance_pass2_2026_12_04.py): each piece's extras (rt_kind, rt_sky_min,
    // rt_gain, rt_parent; on the node, or its group when the piece has several materials): the drawn hose coils lit at least as a
    // third of the open sky (under the eave the sky share left them near black), the wall stains and damp patches as decals (offset
    // onto the baked surface, no shadow), a state-a piece (the washer) moved under its bake group's node, so the state's hide
    // takes it too
    const reparent = [];
    node.traverse((o) => {
      if (!o.isMesh) return;
      const ud = { ...(o.parent?.userData || {}), ...(o.userData || {}) };
      const decal = ud.rt_kind === 'decal';
      o.castShadow = !decal; o.receiveShadow = true; o.userData.noCollide = true; out.pieces++;
      out.tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      const bb = new THREE.Box3().setFromObject(o);
      const open = Math.max(this.openness(bb.getCenter(new THREE.Vector3()).setY(bb.max.y + 0.3)), ud.rt_sky_min ?? 0);
      const gain = ud.rt_gain ?? Ec.gain ?? 0.85;
      if (ud.rt_parent && !reparent.some((r) => r.o === (o.parent?.userData?.rt_parent ? o.parent : o))) reparent.push({ o: o.parent?.userData?.rt_parent ? o.parent : o, to: ud.rt_parent });
      o.material = [].concat(o.material).map((m0) => {
        if (!m0) return m0;
        const m = m0.clone();   // (one material per piece: each its own sky share, a uniform)
        if (m.map) m.map.anisotropy = 8;
        if (m.normalMap) m.normalMap.anisotropy = 8;
        if (decal) { m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; }
        m.envMapIntensity = 0; m.metalness = 0; m.metalnessMap = null;   // (as the bake's export: no metal; with no sky map a metal tin or the hose's arm map drew black)
        m.roughnessMap = null; m.roughness = Math.max(m.roughness ?? 1, Ec.rough ?? 0.8);   // (the scene's baked surfaces have little sheen: the hose's ridges sparkled at the maps' roughness)
        if (m.transparent || m.alphaTest > 0) { m.alphaTest = 0.5; m.transparent = false; m.depthWrite = true; m.side = THREE.DoubleSide; }   // (the vine's leaves: cut out)
        const prev = m.onBeforeCompile;
        m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.uniforms.uHcSky = { value: open }; sh.uniforms.uHcGain = { value: gain };
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHcSky; uniform float uHcGain;')
            .replace('#include <lights_fragment_end>', 'irradiance *= uHcSky * uHcGain; reflectedLight.directDiffuse *= uHcGain; reflectedLight.directSpecular *= uHcGain;\n#include <lights_fragment_end>'); };
        m.customProgramCacheKey = () => 'stl-entrance' + (m.alphaTest > 0 ? '-cut' : '');
        return m;
      });
      if (o.material.length === 1) o.material = o.material[0];
    });
    this.scene.add(node);
    try { out.clouds = this.atmo?.addCloudShadows?.(node) ?? 0; } catch (e) { /* no clouds */ }
    node.updateMatrixWorld(true);
    for (const r of reparent) {
      const to = this.root.getObjectByName(r.to);
      if (to) { to.attach(r.o); out.reparented = (out.reparented || 0) + 1; } else out.no_parent = r.to;
    }
    this.entranceNode = node;
    return out;
  }

  // ---------------------------------------------------------------------------------------------- 5. the covered heap
  // THE SQUARE'S COVERED HEAP (2026-12-03; the author: "i still think the tarp covering the couch doesnt look normal"): the bake's
  // heap (stl_square_heap and its red-white-blue sheet, a smooth field of gaussian bumps; its tyres, bricks, rope and ends) taken out
  // of the drawing, exactly: a baked triangle goes when its three corners are all within 1.2 cm of the old objects' vertices
  // (the glb's extras heap_drop_pts, three coordinates); the walk's collision was built first, so the heap stays solid. In its place
  // tools/blender/stl_heap_tarp.py's tarps hung by cloth over a boxy pile, the tyres and bricks seated on them, the sky's occlusion
  // in their vertex colours; lit live as the handcart. Runtime patch stl-heap-tarp; ?heap=0 shows the bake's. note_by: claude
  async heap(Hc) {
    const gltf = await new GLTFLoader().loadAsync(new URL(Hc.glb, this.base).href);
    const node = gltf.scene; node.name = 'stl_heap_v2';
    let pts = null; node.traverse((o) => { if (!pts && o.userData?.heap_drop_pts) pts = JSON.parse(o.userData.heap_drop_pts); });
    const out = { dropped_triangles: 0, tris: 0, drop_pts: pts ? pts.length : 0 };
    if (pts) {
      const C = 0.02, key = (x, y, z) => `${Math.round(x / C)},${Math.round(y / C)},${Math.round(z / C)}`, grid = new Map();
      for (const p of pts) { const k = key(p[0], p[1], p[2]); (grid.get(k) || grid.set(k, []).get(k)).push(p); }
      const near = (v) => { const i = Math.round(v.x / C), j = Math.round(v.y / C), k = Math.round(v.z / C);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const L = grid.get(`${i + a},${j + b},${k + c}`); if (L) for (const p of L) if (Math.abs(p[0] - v.x) < 0.012 && Math.abs(p[1] - v.y) < 0.012 && Math.abs(p[2] - v.z) < 0.012) return true; }
        return false; };
      const re = new RegExp(Hc.mesh || '^bk_stl_lane'), v = new THREE.Vector3();
      this.root.traverse((o) => {
        if (!o.isMesh || !o.geometry.index || !(re.test(o.name) || re.test(o.parent?.name || ''))) return;
        const g = o.geometry, P = g.attributes.position, idx = g.index; o.updateWorldMatrix(true, false);
        const hit = new Uint8Array(P.count); for (let i = 0; i < P.count; i++) hit[i] = near(v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld)) ? 1 : 0;
        let n = 0;
        for (let t = 0; t < idx.count; t += 3) { const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2); if (a === b && b === c) continue;
          if (hit[a] && hit[b] && hit[c]) { idx.setX(t + 1, a); idx.setX(t + 2, a); n++; } }
        if (n) { idx.needsUpdate = true; out.dropped_triangles += n; }
      });
    }
    node.userData = { ...(node.userData || {}), noCollide: true, tier: 'position sourced (a blue-covered heap on LandsD\'s photo and TDOP 2025); form inferred (drawn)' };
    node.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.userData.noCollide = true;
      out.tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      const bb = new THREE.Box3().setFromObject(o), open = this.openness(bb.getCenter(new THREE.Vector3()).setY(bb.max.y + 0.3));
      for (const m of [].concat(o.material)) {
        if (!m) continue;
        if (m.map) m.map.anisotropy = 8;
        m.envMapIntensity = 0; if (o.geometry.attributes.color) m.vertexColors = true;   // (the baked occlusion in the folds)
        if (m.userData.hcDone) continue; m.userData.hcDone = true;   // (a material shared by several meshes, the six tyres: patched once)
        if (/tarp/.test(m.name)) { m.roughness = Math.max(m.roughness ?? 1, Hc.rough ?? 0.82); if (m.normalScale) m.normalScale.setScalar(Hc.crinkle ?? 0.15); }   // (a used polyethylene tarp is dull: at 0.5 the low sun glared off it in white patches)
        const prev = m.onBeforeCompile;
        m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.uniforms.uHcSky = { value: open }; sh.uniforms.uHcGain = { value: Hc.gain ?? 0.85 }; m.userData.hcU = sh.uniforms;   // (gain: the live light against the baked yard round it)
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uHcSky; uniform float uHcGain;')
            .replace('#include <lights_fragment_end>', 'irradiance *= uHcSky * uHcGain; reflectedLight.directDiffuse *= uHcGain; reflectedLight.directSpecular *= uHcGain;\n#include <lights_fragment_end>'); };
        m.customProgramCacheKey = () => 'stl-heap';
      }
    });
    this.scene.add(node);
    try { out.clouds = this.atmo?.addCloudShadows?.(node) ?? 0; } catch (e) { /* no clouds */ }
    this.heapNode = node;
    return out;
  }

  // ---------------------------------------------------------------------------------------------- 6. the shade net
  // THE SHELTER'S SHADE NETS (2026-12-04; the author: "fix the shade net"; it read as a flat dark slab): the triangles of the two drapes
  // (stl_square_shelter_drape_south / _west, material kit_shade_net_plain; their vertices from the scene file in
  // game/assets/stlprops/stl_shade_net_pts.json) lifted out of the baked mesh into a mesh of their own, its light still the bake's
  // (the same lightmap, the scene material's own shader kept), drawn as knitted HDPE shade net: dark green-black, about 30 % open,
  // its knit holes cut where they are larger than a pixel and a fine stochastic see-through where they are not (no shimmer), both
  // sides. Runtime patch stl-shade-net; ?shadenet=0 shows the bake's. note_by: claude
  async shadeNet(Nc) {
    const pts = await (await fetch(new URL(Nc.pts, this.base).href)).json();
    const C = 0.02, key = (x, y, z) => `${Math.round(x / C)},${Math.round(y / C)},${Math.round(z / C)}`, grid = new Map();
    for (const p of pts.pts) { const k = key(p[0], p[1], p[2]); (grid.get(k) || grid.set(k, []).get(k)).push(p); }
    const near = (v) => { const i = Math.round(v.x / C), j = Math.round(v.y / C), k = Math.round(v.z / C);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) { const L = grid.get(`${i + a},${j + b},${k + c}`); if (L) for (const p of L) if (Math.abs(p[0] - v.x) < 0.012 && Math.abs(p[1] - v.y) < 0.012 && Math.abs(p[2] - v.z) < 0.012) return true; }
      return false; };
    const re = new RegExp(Nc.mesh || '^bk_stl_lane'), v = new THREE.Vector3(), out = { triangles: 0, meshes: 0 };
    const targets = []; this.root.traverse((o) => { if (o.isMesh && o.geometry.index && !o.userData.netDone && (re.test(o.name) || re.test(o.parent?.name || ''))) targets.push(o); });
    for (const o of targets) {
      const g = o.geometry, P = g.attributes.position, idx = g.index; o.updateWorldMatrix(true, false);
      const hit = new Uint8Array(P.count); let any = false;
      for (let i = 0; i < P.count; i++) if ((hit[i] = near(v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld)) ? 1 : 0)) any = true;
      if (!any) continue;
      const tris = [];
      for (let t = 0; t < idx.count; t += 3) { const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2); if (a === b && b === c) continue;
        if (hit[a] && hit[b] && hit[c]) { tris.push(a, b, c); idx.setX(t + 1, a); idx.setX(t + 2, a); } }
      if (!tris.length) continue;
      idx.needsUpdate = true;
      const ng = new THREE.BufferGeometry();
      for (const [name, at] of Object.entries(g.attributes)) {
        const arr = new at.array.constructor(tris.length * at.itemSize);
        tris.forEach((vi, k) => { for (let c = 0; c < at.itemSize; c++) arr[k * at.itemSize + c] = at.array[vi * at.itemSize + c]; });
        ng.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize, at.normalized));
      }
      const src = o.material, m = src.clone();
      const prev = src.onBeforeCompile, prevKey = src.customProgramCacheKey?.bind(src);
      m.side = THREE.DoubleSide; m.transparent = true; m.depthWrite = true;   // (see-through far off)
      m.onBeforeCompile = (sh, r) => {
        prev?.call(m, sh, r);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vNetW;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvNetW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vNetW;')
          .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
          {
            vec3 nn = normalize(cross(dFdx(vNetW), dFdy(vNetW))); vec3 tt = normalize(cross(vec3(0.0, 1.0, 0.0), nn) + vec3(1e-4, 0.0, 0.0));
            float u = dot(vNetW, tt) / 0.014, w = vNetW.y / 0.010;
            float fw = max(fwidth(u), fwidth(w));
            vec2 f = abs(fract(vec2(u, w)) - 0.5);
            float open = step(f.x, 0.26) * step(f.y, 0.3);                       // a knit hole: ~31 % of each cell
            float far = smoothstep(0.3, 0.6, fw);                                 // the knit smaller than a pixel: see-through instead
            if (far < 0.5 && open > 0.5) discard;                                  // the holes, near
            diffuseColor.a *= mix(1.0, 0.72, far);                                 // far off: the same openness as a see-through sheet
            float rib = 0.86 + 0.28 * smoothstep(0.3, 0.5, f.y) * step(fw, 0.45);  // the knit's ribs a touch lighter
            diffuseColor.rgb = vec3(0.045, 0.062, 0.05) * rib;                     // dark green-black HDPE
          }`);
      };
      m.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|shadenet`;
      const nm = new THREE.Mesh(ng, m); nm.name = `${o.name}_shadenet`; nm.matrixAutoUpdate = false; nm.matrix.copy(o.matrixWorld); nm.matrixWorld.copy(o.matrixWorld);
      nm.userData = { noCollide: true, netDone: true, tier: 'inferred (drawn: shade net hung down the shelter\'s sides, after the author\'s drawing); its knit analogue' };
      nm.castShadow = false; nm.receiveShadow = false;
      this.scene.add(nm); out.triangles += tris.length / 3; out.meshes++;
    }
    return out;
  }

  // the share of the sky a point sees (softprops.js openness: 9 rays up a 40-degree cone on the walk's collider)
  openness(p) {
    const C = this.walker?.col;
    if (!C?.raycast) return 1;
    let open = 0;
    const d = new THREE.Vector3();
    for (let k = 0; k < 9; k++) { const a = k * 0.785, t = k === 8 ? 0 : 0.64; d.set(Math.sin(a) * t, 1, Math.cos(a) * t).normalize(); if (!C.raycast(p, d, 30)) open++; }
    return 0.4 + 0.6 * open / 9;
  }

  // ---------------------------------------------------------------------------------------------- 3. the bamboo heap
  bambooSeat(B) {
    const groundRe = new RegExp(B.ground || '^(bk_stl_ground|bk_stl_shoulders|bk_stl_edges|bk_stl_lane|bk_terrain)');
    const grounds = [];
    this.root.traverse((o) => { if (o.isMesh && (groundRe.test(o.name) || groundRe.test(o.parent?.name || ''))) grounds.push(o); });
    const rc = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    const groundAt = (x, z, yTop) => { rc.set(new THREE.Vector3(x, yTop, z), down); rc.far = 6; const h = rc.intersectObjects(grounds, false)[0]; return h ? h.point.y : null; };
    const out = {};
    // whole nodes (the edge stops' heap), and areas of a merged group (the kit's bamboo bundles in bk_stl_clutter: only the long
    // pieces whose middle is within r of E/N, each area its own heap)
    const targets = (B.nodes || []).map((name) => ({ key: name, name, minLen: B.min_len_m ?? 1.2 }))
      .concat((B.areas || []).map((a) => ({ key: a.name || `${a.node}@${a.E},${a.N}`, name: a.node, minLen: a.min_len_m ?? 1.5, cx: a.E - E0, cz: N0 - a.N, r: a.r_m ?? 2 })));
    for (const T of targets) {
      const name = T.key, node = this.root.getObjectByName(T.name);
      if (!node) { out[name] = { skipped: 'no node' }; continue; }
      node.updateMatrixWorld(true);
      const R = out[name] = { poles: 0, lifted_max_m: 0, tilted_max_deg: 0, buried_vertices: 0, skipped_short: 0 };
      node.traverse((o) => {
        if (!o.isMesh || !o.geometry.index) return;
        const g = o.geometry, P = g.attributes.position, U1 = g.attributes.uv1, U0 = g.attributes.uv, N = g.attributes.normal, I = g.index.array;
        const Mw = o.matrixWorld, Mi = Mw.clone().invert();
        let adj = null;
        // connected pieces (one per pole: open tubes)
        const par = new Int32Array(P.count).map((_, i) => i);
        const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
        for (let t = 0; t < I.length; t += 3) { const a = find(I[t]), b = find(I[t + 1]); par[b] = a; const c = find(I[t + 2]); par[c] = find(a); }
        { const seen = new Map();   // a pole's copies of one corner (its UV seams) are one point: welded by position
          for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 2000)},${Math.round(P.getY(i) * 2000)},${Math.round(P.getZ(i) * 2000)}`;
            const j = seen.get(k); if (j === undefined) seen.set(k, i); else { const a = find(i), b = find(j); if (a !== b) par[a] = b; } } }
        const comps = new Map();
        for (let i = 0; i < P.count; i++) { const r = find(i); if (!comps.has(r)) comps.set(r, []); comps.get(r).push(i); }
        const W = new Float32Array(P.count * 3), v = new THREE.Vector3();
        for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(Mw); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; }
        const poles = [];
        for (const vs of comps.values()) {
          // its axis in plan: the principal direction of its vertices
          let mx = 0, mz = 0; for (const i of vs) { mx += W[i * 3]; mz += W[i * 3 + 2]; } mx /= vs.length; mz /= vs.length;
          let sxx = 0, szz = 0, sxz = 0; for (const i of vs) { const dx = W[i * 3] - mx, dz = W[i * 3 + 2] - mz; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; }
          const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax = Math.cos(th), az = Math.sin(th);
          let t0 = 1e9, t1 = -1e9; for (const i of vs) { const t = (W[i * 3] - mx) * ax + (W[i * 3 + 2] - mz) * az; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
          if (T.r && Math.hypot(mx - T.cx, mz - T.cz) > T.r) continue;
          if (t1 - t0 < T.minLen) { R.skipped_short++; continue; }
          // its bottom line now: the lowest vertex near each end, as a line in t
          const lowAt = (tt) => { let m = 1e9; for (const i of vs) { const t = (W[i * 3] - mx) * ax + (W[i * 3 + 2] - mz) * az; if (Math.abs(t - tt) < 0.25 * (t1 - t0)) m = Math.min(m, W[i * 3 + 1]); } return m; };
          const ta = t0 + 0.05, tb = t1 - 0.05, ba = lowAt(t0), bb = lowAt(t1);
          poles.push({ vs, mx, mz, ax, az, t0, t1, ba, bb, mid: (ba + bb) / 2, ta, tb });
        }
        if (!poles.length) return;
        const base = Math.min(...poles.map((p) => p.mid));
        for (const p of poles) {
          // the ground along it: samples every ~0.25 m, a least-squares line, lifted to clear every sample
          const n = Math.max(5, Math.ceil((p.t1 - p.t0) / 0.25) + 1), S = [];
          for (let k = 0; k < n; k++) { const t = p.t0 + (p.t1 - p.t0) * k / (n - 1), gy = groundAt(p.mx + p.ax * t, p.mz + p.az * t, p.mid + 2.5); if (gy != null) S.push([t, gy]); }
          if (S.length < 3) continue;
          let st = 0, sy = 0, stt = 0, sty = 0; for (const [t, y] of S) { st += t; sy += y; stt += t * t; sty += t * y; }
          const k1 = (S.length * sty - st * sy) / Math.max(1e-9, S.length * stt - st * st), k0 = (sy - k1 * st) / S.length;
          let lift = 0; for (const [t, y] of S) lift = Math.max(lift, y - (k0 + k1 * t));
          const stack = p.mid - base;   // its height in the heap (0: the bottom layer)
          const want = (t) => k0 + k1 * t + lift + stack + (B.clear_m ?? 0.004);
          const was = (t) => p.ba + (p.bb - p.ba) * (t - p.t0) / Math.max(1e-6, p.t1 - p.t0);
          // the buried part's light: from the open part of the same pole (the vertex with the nearest normal that was above ground)
          const buried = [], openV = [];
          for (const i of p.vs) { const t = (W[i * 3] - p.mx) * p.ax + (W[i * 3 + 2] - p.mz) * p.az; const gy = k0 + k1 * t; (W[i * 3 + 1] < gy - 0.005 ? buried : openV).push([i, t]); }
          if (U1 && N && buried.length && openV.length) {
            // each buried corner takes the uvs of an open corner of a triangle it is in (the same chart: no jump across the atlas),
            // the one whose normal is nearest its own turned up a little (a face that lay against the ground takes a side's light,
            // not the dark contact); corners with no open neighbour take a fixed neighbour's, a few rings on
            if (!adj) {   // vertex -> its triangles (once per mesh)
              const c = new Int32Array(P.count + 1); for (let t = 0; t < I.length; t++) c[I[t] + 1]++;
              for (let k = 0; k < P.count; k++) c[k + 1] += c[k];
              const at = c.slice(0, P.count), list = new Int32Array(I.length);
              for (let t = 0; t < I.length; t++) list[at[I[t]]++] = t - (t % 3);
              adj = { c, list };
            }
            const isB = new Set(buried.map((b) => b[0])), src = new Map();
            let pending = buried.map((b) => b[0]);
            for (let pass = 0; pass < 6 && pending.length; pass++) {
              const next = [];
              for (const i of pending) {
                const ny0 = Math.max(N.getY(i), 0.25), nl = Math.hypot(N.getX(i), ny0, N.getZ(i)) || 1, nx = N.getX(i) / nl, ny = ny0 / nl, nz = N.getZ(i) / nl;
                let best = -1, bd = -2;
                for (let k = adj.c[i]; k < adj.c[i + 1]; k++) {
                  const t = adj.list[k];
                  for (const j of [I[t], I[t + 1], I[t + 2]]) {
                    if (j === i) continue;
                    const sj = isB.has(j) ? src.get(j) : j; if (sj === undefined) continue;
                    const d = nx * N.getX(j) + ny * N.getY(j) + nz * N.getZ(j); if (d > bd) { bd = d; best = sj; }
                  }
                }
                if (best >= 0) src.set(i, best); else next.push(i);
              }
              pending = next;
            }
            for (const [i, j] of src) { U1.setXY(i, U1.getX(j), U1.getY(j)); if (U0) U0.setXY(i, U0.getX(j), U0.getY(j)); }   // (its colour too)
            U1.needsUpdate = true; if (U0) U0.needsUpdate = true; R.buried_vertices += src.size;
          }
          for (const i of p.vs) {
            const t = (W[i * 3] - p.mx) * p.ax + (W[i * 3 + 2] - p.mz) * p.az, dy = want(t) - was(t);
            v.set(W[i * 3], W[i * 3 + 1] + dy, W[i * 3 + 2]).applyMatrix4(Mi); P.setXYZ(i, v.x, v.y, v.z);
          }
          R.poles++;
          R.lifted_max_m = Math.max(R.lifted_max_m, +Math.max(Math.abs(want(p.t0) - was(p.t0)), Math.abs(want(p.t1) - was(p.t1))).toFixed(3));
          R.tilted_max_deg = Math.max(R.tilted_max_deg, +THREE.MathUtils.radToDeg(Math.atan(Math.abs(k1))).toFixed(1));
        }
        P.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
      });
    }
    return out;
  }
}
