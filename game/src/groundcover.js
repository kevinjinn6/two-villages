// Ground cover: tens of thousands of small plants (grass tufts, clover, daisies, thyme) round the player, in ONE draw call.
// gp-nt-code, 2026-11-12.
//
// Each plant is a card set (two crossed vertical cards and, for mat-forming plants, a horizontal one: 6 triangles) cut
// from an atlas that tools/blender/groundcover_cards.py renders from botaniq under the era's light. The botaniq meshes
// (300-12 000 triangles a clump) never ship: only the renders (CLAUDE.md sections 4 and 8: impostors over raw meshes).
//
// Nothing is placed on the CPU. The instances are a fixed disc of grid cells that follows the camera; the vertex
// shader turns each cell's WORLD index into a jittered position, a species, a size and a turn by hashing it, so a
// plant stays where it is as the player walks, and nothing is rebuilt. Species grow in drifts (value noise per
// species: "cover" = the share of ground a drift species takes, "patch_m" = how big its drifts are). Optional
// textures over the scene, in world metres:
//   mask   R = where cover may grow (0 on paths, floors, water)    height  R = ground height (m), for uneven ground
//   shade  R = light multiplier on the ground (baked tree and building shade, so plants sit in the same shadows)
//   cover  R = where cover may grow, 0..1 (multiplies mask), G = long grass (1) / short (0), B = leaf litter (the
//          'mat' zone, as wedelia; mix zone: litter): a map drawn from the
//          scene's own evidence layers (2026-11-15: tools/make_cover_map_1982.py, the 1982 ground's mosaic)
// Thinning with distance (near_m .. radius_m) keeps the far ring cheap; the ground texture carries it beyond.
//
// Tier: analogue (botaniq stand-ins; placement is a drawing choice, not evidence of what grew where).
import * as THREE from 'three';

const NSP = 12;  // mix entries (the shader's arrays; 8 until 2026-11-15, the present's zoned mix needs 10)

export const GC_DEFAULTS = {
  spacing_m: 0.2,       // grid cell: one plant at most per cell (0.2 m = 25 a square metre)
  radius_m: 22,         // the disc round the player
  near_m: 7,            // full density inside this
  far_keep: 0.4,        // the share of plants kept at the rim (the rest are scaled up a little to cover)
  density: 1,           // 0-1 over everything (a quality setting)
  alpha_cut: 0.45,
  mip_boost: 0.15,      // thin blades lose alpha in small mip levels: put some back
  wind_m: 0.0175,       // sway at a plant's top, metres per metre of height, at wind strength 1 (halved, the author 2026-11-12)
  tint: [1, 1, 1],      // multiplies the cards' colour: match the scene's own baked ground (else a bright ring round the player)
  shade_power: 1,       // >1 deepens the baked shade on the plants
  shade_floor: 0,       // the least light a plant gets in the baked shade (0-1; 2026-11-15: dense canopy read black)
  shade_floor_canopy: null,   // the same under a plant's crown, where a canopy map is given (null: shade_floor; 2026-12-07)
  mix: [],              // [{ id, weight, cover (0-1, 1 = everywhere), patch_m, scale: [min, max], top_from_deg, bright }]
                        // bright: the species' own light multiplier (2026-11-15: long grass on the brightened terrain)
                        // top_from_deg: the top card shows only where the view looks down at least this steeply
};

const GLSL_HASH = /* glsl */`
vec4 gcHash42(vec2 p) {   // Dave Hoskins, hash without sine
  vec4 p4 = fract(vec4(p.xyxy) * vec4(.1031, .1030, .0973, .1099));
  p4 += dot(p4, p4.wzxy + 33.33);
  return fract((p4.xxyz + p4.yzzw) * p4.zywx);
}
float gcHash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float gcNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gcHash12(i), gcHash12(i + vec2(1, 0)), u.x), mix(gcHash12(i + vec2(0, 1)), gcHash12(i + 1.0), u.x), u.y);
}
float gcPatch(vec2 p) { return 0.65 * gcNoise(p) + 0.35 * gcNoise(p * 2.31 + 17.7); }
`;

const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#define NSP ${NSP}
attribute vec2 corner;     // side cards: x -0.5..0.5, y 0..1; top card: both -0.5..0.5
attribute float part;      // 0, 1 = the crossed side cards, 2 = the top card
attribute vec2 aGrid;      // per instance: the cell offset from the camera's cell
uniform vec2 uCam;
uniform float uSpacing, uRadius, uNear, uFarKeep, uDensity, uCount, uTime, uWindM;
uniform vec2 uWind;
uniform vec4 uUv0[NSP], uUv1[NSP], uUvT[NSP];
uniform vec3 uS0[NSP], uS1[NSP];   // side card: width m, height m, where the plant's foot is (fraction up)
uniform vec3 uT[NSP];              // top card: width m (0 = none), height above ground m; plant height m
uniform vec4 uMix[NSP];            // weight, drift size m, cover 0-1, seed
uniform vec4 uScale[NSP];          // size min, max; sin of the view angle the top card shows from (0 = always)
uniform float uGroundY, uShadePow, uShadeFloor, uShadeFloorC;
#ifdef GC_CANOPY
uniform sampler2D uCanopy; uniform vec4 uCanopyB;   // R: 1 under a plant's crown (canopyMapFromScene; 2026-12-07)
#endif
#ifdef GC_HEIGHT
uniform sampler2D uHeight; uniform vec4 uHeightB;
#endif
#ifdef GC_MASK
uniform sampler2D uMask; uniform vec4 uMaskB;
#endif
#ifdef GC_SHADE
uniform sampler2D uShade; uniform vec4 uShadeB;
#endif
#ifdef GC_COVER
uniform sampler2D uCover; uniform vec4 uCoverB;
#endif
#ifdef GC_ZONE
uniform sampler2D uZone; uniform vec4 uZoneB;   // R: 1 where the grass is long (unmown), 0 where short; G: 1 in a wedelia mat
#endif
uniform float uZoneM[NSP];         // per species: 1 grows only where long, -1 only where short, 2 only in wedelia, 0 anywhere
varying vec2 vUv;
varying float vLight;
#ifdef GC_CLOUD
varying vec3 vGW; varying float vSunS;
#endif
${GLSL_HASH}
vec2 gcB(vec2 xz, vec4 b) { return (xz - b.xy) / (b.zw - b.xy); }
void main() {
  vec2 cell = floor(uCam / uSpacing) + aGrid;
  vec4 r = gcHash42(cell);
  vec4 q = gcHash42(cell + 71.37);
  vec2 xz = (cell + r.xy) * uSpacing;
  float d = distance(xz, uCam);
  float far = smoothstep(uNear, uRadius, d);
  float keep = uDensity * mix(1.0, uFarKeep, far);
  float mk = 1.0;
#ifdef GC_MASK
  mk = texture(uMask, gcB(xz, uMaskB)).r;
  keep *= mk;
#endif
  vec3 cvr = vec3(1.0, 0.0, 0.0);
#ifdef GC_COVER
  cvr = texture(uCover, gcB(xz, uCoverB)).rgb;
  mk *= cvr.r; keep *= cvr.r;
#endif
  float edge = 1.0 - smoothstep(uRadius * 0.8, uRadius, d);
  if (r.z >= keep || edge <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }   // not here: clipped
  // the species: weights where its drifts are, picked by the cell's own random number
  float zn = 0.0, zw = 0.0, zl = 0.0;   // zl (2026-11-24): fallen leaves under the trees, the zone map's B (zones.leaves)
#ifdef GC_ZONE
  vec3 zt = texture(uZone, gcB(xz, uZoneB)).rgb; zn = zt.r; zw = zt.g; zl = zt.b;
#endif
#ifdef GC_COVER
  zn = max(zn, cvr.g); zw = max(zw, cvr.b);   // B: leaf litter, the 'mat' zone (as the present's wedelia)
#endif
  float w[NSP]; float tot = 0.0;
  for (int i = 0; i < NSP; i++) {
    w[i] = 0.0;
    if (float(i) >= uCount) continue;
    vec4 m = uMix[i];
    float c = m.z >= 0.999 ? 1.0 : smoothstep(1.0 - m.z - 0.05, 1.0 - m.z + 0.05, gcPatch(xz / m.y + m.w * 31.7));
    if (uZoneM[i] > 2.5) c *= zl * (1.0 - zw); else if (uZoneM[i] > 1.5) c *= zw; else if (uZoneM[i] > 0.5) c *= zn * (1.0 - zw); else if (uZoneM[i] < -0.5) c *= (1.0 - zn) * (1.0 - zw);
    w[i] = m.x * c; tot += w[i];
  }
  if (tot <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float pick = r.w * tot, acc = 0.0; int s = 0;
  for (int i = 0; i < NSP; i++) { if (w[i] > 0.0) { s = i; acc += w[i]; if (pick < acc) break; } }
  float sc = mix(uScale[s].x, uScale[s].y, q.x) * mix(1.0, inversesqrt(max(uFarKeep, 0.05)), far * 0.5) * sqrt(edge)
     * mix(0.5, 1.0, smoothstep(0.35, 0.95, mk));   // smaller at a path's or a wall's edge: cards don't overhang it
  vec3 p; vec4 rect; vec2 uv;
  if (part < 0.5) { vec3 S = uS0[s]; p = vec3(corner.x * S.x, (corner.y - S.z) * S.y, 0.0); rect = uUv0[s]; uv = vec2(corner.x + 0.5, corner.y); }
  else if (part < 1.5) { vec3 S = uS1[s]; p = vec3(0.0, (corner.y - S.z) * S.y, corner.x * S.x); rect = uUv1[s]; uv = vec2(corner.x + 0.5, corner.y); }
  else {
    vec3 T = uT[s];
    if (T.x <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    p = vec3(corner.x * T.x, T.y, -corner.y * T.x); rect = uUvT[s]; uv = corner + 0.5;
    // a top card seen edge-on adds nothing but fragments: grow it in only where the view looks down onto it
    if (uScale[s].z > 0.0) {
      vec3 v = cameraPosition - vec3(xz.x, uGroundY, xz.y);
#ifdef GC_HEIGHT
      v.y = cameraPosition.y - texture(uHeight, gcB(xz, uHeightB)).r;
#endif
      float k = smoothstep(uScale[s].z - 0.08, uScale[s].z + 0.04, v.y / length(v));
      if (k <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
      p.xz *= k;
    }
  }
  p *= sc;
  float yaw = q.y * 6.2831853, cy = cos(yaw), sy = sin(yaw);
  p.xz = mat2(cy, -sy, sy, cy) * p.xz;
  // wind: the top moves, the foot stays
  float h01 = clamp(p.y / max(uT[s].z * sc, 0.03), 0.0, 1.0);
  float t = uTime * uWind.y + q.z * 6.2831853;
  float gust = 0.6 + 0.4 * sin(uTime * 0.37 * uWind.y + xz.x * 0.05);
  vec2 sw = vec2(sin(t + xz.y * 0.3) + 0.35 * sin(2.7 * t + xz.x * 0.5), 0.6 * sin(1.3 * t + xz.x * 0.17));
  p.xz += sw * (h01 * h01 * uWindM * uWind.x * gust * max(uT[s].z * sc, 0.05) * 6.0);
  float gy = uGroundY;
#ifdef GC_HEIGHT
  gy = texture(uHeight, gcB(xz, uHeightB)).r;
#endif
  vec4 mvPosition = viewMatrix * vec4(xz.x + p.x, gy + p.y, xz.y + p.z, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  vUv = mix(rect.xy, rect.zw, uv);
  vLight = (0.86 + 0.26 * q.w) * (uScale[s].w > 0.0 ? uScale[s].w : 1.0);   // plant-to-plant variation; a species' own brightness (mix 'bright')
#ifdef GC_CLOUD
  vGW = vec3(xz.x + p.x, gy + p.y, xz.y + p.z); vSunS = 0.6;
#endif
#ifdef GC_SHADE
  vec2 shd = texture(uShade, gcB(xz, uShadeB)).rg;
  float floorL = uShadeFloor;
  #ifdef GC_CANOPY
  floorL = mix(uShadeFloor, uShadeFloorC, texture(uCanopy, gcB(xz, uCanopyB)).r);   // under a crown: its own floor (2026-12-07)
  #endif
  vLight *= max(pow(shd.r, uShadePow), floorL);   // a floor: under a canopy the sky still lights the floor (2026-11-15)
  #ifdef GC_CLOUD
  vSunS = shd.g;                   // the sun's share of the light here (low under the trees)
  #endif
#endif
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D uAtlas;
uniform vec2 uAtlasSize;
uniform float uEnc, uCut, uMipBoost;
uniform vec3 uTint;
varying vec2 vUv;
varying float vLight;
#ifdef GC_CLOUD
varying vec3 vGW; varying float vSunS;
#endif
void main() {
  vec4 tx = texture2D(uAtlas, vUv);
  vec2 dx = dFdx(vUv * uAtlasSize), dy = dFdy(vUv * uAtlasSize);
  float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  float a = tx.a * (1.0 + mip * uMipBoost);
#ifdef GC_A2C
  a = clamp((a - uCut) / max(fwidth(a), 1e-4) + 0.5, 0.0, 1.0);   // crisp edges through alpha-to-coverage (MSAA)
  if (a <= 0.0) discard;
#else
  if (a < uCut) discard;
  a = 1.0;
#endif
  gl_FragColor = vec4(tx.rgb * uTint * (vLight / uEnc), a);   // the atlas holds radiance x ENC, like the bakes
#ifdef GC_CLOUD
  gl_FragColor.rgb *= 1.0 - vSunS * (1.0 - cloudLit(vGW) * pplLit(vGW));   // passing clouds and the people's shadows (atmosphere.js): the sun's part dims
  gl_FragColor.rgb *= 1.0 - (1.0 - vSunS) * (1.0 - pplAO(vGW));   // the people's contact, on the sky's part (2026-11-24)
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

// The mask, height and shade maps from a BAKED scene itself (game/src/atmosphere.js has set up its lightmaps), so a scene
// needs no extra export: one top-down pass over the scene's lightmapped and combined meshes, the uppermost surface
// winning (roofs over floors, paving over lawn). Where that surface is one the cover grows on (growsOn: a RegExp on the
// mesh's or its parent's name), the mask is 1, the height is that surface's, and the shade is its baked irradiance
// (the lightmap, decoded as atmosphere.js does) over the irradiance in open sun (a high percentile of the lawn's own),
// so plants sit in the same baked tree and building shade as the ground under them. Trees and cards are left out of
// the pass (cover grows under their crowns; their shade is in the lightmap already).
//   bounds: [x0, z0, x1, z1] scene metres; res_m: metres per texel; lmLog: [a, b] of the bake (scene_light.json lm_log)
//   green: (optional, e.g. 1.08) grow only where the surface's own colour map is green-dominant (G over R and B by this
//   factor): for a lawn baked into one mesh with its paths (the present, 2026-11-15); brown leaf patches stay bare too
//   creep: (optional) { cells, share, max_dy_m }: the grass creeps this many cells over the edge of level paving next to it
//   (gravel, brick: within max_dy_m of the lawn's height), on `share` of those cells, so a path's edge is ragged, not cut
//   (2026-11-18, the author: the gravel 'doesnt seem realistic')
export function groundMapsFromScene(renderer, root, { bounds, res_m = 0.1, growsOn, lmLog = [14, -10], openPercentile = 0.9, green = 0, creep = null, open: openGiven = null }) {   // open: a given open-sun irradiance (the impostors' map, 2026-11-19: the lawn's)
  const W = Math.min(4096, Math.ceil((bounds[2] - bounds[0]) / res_m)), H = Math.min(4096, Math.ceil((bounds[3] - bounds[1]) / res_m));
  const box = new THREE.Box3().setFromObject(root);
  const y0 = box.min.y - 1, y1 = box.max.y + 1;
  const vert = /* glsl */`
    uniform vec4 uB; uniform vec2 uY;   // (three declares uv and uv1 for every ShaderMaterial)
    varying float vY; varying vec2 vUv1, vUv0;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vY = wp.y; vUv0 = uv;
      #ifdef USE_UV1
        vUv1 = uv1;
      #else
        vUv1 = uv;    // a mesh without a second UV set (the terrain's combined bake, 2026-11-15): no lightmap to read
      #endif
      // straight down, no camera: x -> columns, z -> rows (row 0 = z0), higher = nearer
      gl_Position = vec4((wp.x - uB.x) / (uB.z - uB.x) * 2.0 - 1.0, (wp.z - uB.y) / (uB.w - uB.y) * 2.0 - 1.0,
                         1.0 - (wp.y - uY.x) / (uY.y - uY.x) * 2.0, 1.0);
    }`;
  const common = { uB: { value: new THREE.Vector4(...bounds) }, uY: { value: new THREE.Vector2(y0, y1) } };
  const block = new THREE.ShaderMaterial({ uniforms: common, vertexShader: vert, side: THREE.DoubleSide,
    fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(0.0, vY, 0.0, 1.0); }' });
  const grows = new Map();   // a lightmap texture -> its material
  const growMat = (lm, sun = null, standIn = 0.85, map = null, comb = null) => {
    if (!green) map = null;
    const key = `${lm?.uuid}|${sun?.uuid}|${map?.uuid}|${comb?.uuid}`;
    if (!grows.has(key)) {
      const A = lmLog[0].toFixed(3), B = lmLog[1].toFixed(3);
      grows.set(key, new THREE.ShaderMaterial({
        uniforms: { ...common, uLm: { value: lm }, uHas: { value: lm ? 1 : 0 }, uSun: { value: sun }, uHasSun: { value: sun ? 1 : 0 }, uStandIn: { value: standIn },
          uMap: { value: map }, uHasMap: { value: map ? 1 : 0 }, uMapCh: { value: map?.channel ?? 0 }, uGreen: { value: green },
          uComb: { value: comb }, uHasComb: { value: comb && !lm ? 1 : 0 } },
        vertexShader: vert, side: THREE.DoubleSide,
        fragmentShader: `uniform sampler2D uLm, uSun, uMap, uComb; uniform float uHas, uHasSun, uStandIn, uHasMap, uMapCh, uGreen, uHasComb; varying float vY; varying vec2 vUv1, vUv0;
          void main() {
            if (uHasMap > 0.5) {   // not green (gravel, brick, bare leaves): a surface, but nothing grows
              vec4 c4 = texture2D(uMap, uMapCh > 0.5 ? vUv1 : vUv0); vec3 c = c4.rgb;
              if (c4.a < 0.5) discard;   // a cut-out surface (the joins' frayed soil strips, 2026-11-18): the ground under it decides
              if (!(c.g > c.r * uGreen && c.g > c.b * uGreen)) { gl_FragColor = vec4(0.0, vY, 0.0, 1.0); return; }
            }
            float e = 1.0, share = 0.6;
            if (uHas > 0.5) { vec3 t = texture2D(uLm, vUv1).rgb; vec3 irr = exp2(t * ${A} + ${B});
              e = dot(irr, vec3(0.2126, 0.7152, 0.0722));
              float es = uHasSun > 0.5 ? dot(max(exp2(texture2D(uSun, vUv1).rgb * ${A} + ${B}) - exp2(${B}), 0.0), vec3(0.2126, 0.7152, 0.0722))
                                       : max(e - uStandIn, 0.0);
              share = clamp(es / max(e, 1e-4), 0.0, 1.0); }
            else if (uHasComb > 0.5) {   // light baked into the colour (the terrain's combined bake, 2026-11-15): its
              // brightness stands for the light, marked negative so it is scaled by its own open-sun level, not the lightmaps'
              e = -max(dot(texture2D(uComb, vUv0).rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-6); }
            gl_FragColor = vec4(1.0 + share, vY, e, 1.0);
          }`,
      }));
    }
    return grows.get(key);
  };
  const saved = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    saved.push([o, o.material, o.visible, o.frustumCulled]);
    const ud = o.userData?.baked ? o.userData : (o.parent?.userData || {});
    const name = `${o.name} ${o.parent?.name || ''}`;
    const surface = ud.baked === 'lightmap' || ud.baked === 'combined';
    o.visible = surface; o.frustumCulled = false;
    if (!surface) return;
    const mats = [].concat(o.material);
    const out = mats.map((m) => (growsOn.test(name) && !/glass|water/i.test(m?.name || '') ? growMat(m?.lightMap || null, m?.userData?.sunMap || null, m?.userData?.sunStandIn ?? 0.85, m?.map || null, ud.baked === 'combined' ? m?.map || null : null) : block));
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  // ancestors hidden by the game (e.g. an era's group) must not hide the pass: only meshes were changed above
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.FloatType, depthBuffer: true });
  const prev = { rt: renderer.getRenderTarget(), clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(),
    auto: renderer.autoClear, tm: renderer.toneMapping, sc: renderer.shadowMap.autoUpdate };
  const cam = new THREE.Camera();   // unused by the shaders; frustum culling is off
  const px = new Float32Array(W * H * 4);
  try {
    renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = true;
    renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.autoUpdate = false;
    const bg = root.isScene ? root.background : null; if (root.isScene) root.background = null;
    renderer.render(root, cam);
    if (root.isScene) root.background = bg;
    renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
  } finally {
    renderer.setRenderTarget(prev.rt); renderer.setClearColor(prev.clear, prev.alpha); renderer.autoClear = prev.auto;
    renderer.toneMapping = prev.tm; renderer.shadowMap.autoUpdate = prev.sc;
    for (const [o, m, v, f] of saved) { o.material = m; o.visible = v; o.frustumCulled = f; }
    rt.dispose(); block.dispose(); for (const m of grows.values()) m.dispose();
  }
  // open sun = a high percentile of the growing surface's irradiance
  const irr = [], irrC = [];   // lightmapped surfaces; surfaces with the light in their colour (negative, 2026-11-15)
  for (let i = 0; i < W * H; i++) if (px[i * 4] > 0.5) (px[i * 4 + 2] < 0 ? irrC.push(-px[i * 4 + 2]) : irr.push(px[i * 4 + 2]));
  irr.sort((a, b) => a - b); irrC.sort((a, b) => a - b);
  const open = openGiven ?? (irr.length ? irr[Math.floor(irr.length * openPercentile)] : 1);
  const openC = irrC.length ? irrC[Math.floor(irrC.length * openPercentile)] : 1;
  const mask = new Uint8Array(W * H), height = new Float32Array(W * H), shade = new Uint8Array(W * H * 2);   // RG: shade, sun share
  let lastY = (y0 + y1) / 2;
  for (let i = 0; i < W * H; i++) {
    const m = px[i * 4] > 0.5;
    mask[i] = m ? 255 : 0;
    height[i] = m ? (lastY = px[i * 4 + 1]) : lastY;   // heights from growing surfaces only (2026-11-15): a wall's, sill's or eave's
    // own height, blended in at its edge, set plants floating halfway up it
    const ev = px[i * 4 + 2];
    shade[i * 2] = m ? Math.round(Math.min(1, (ev < 0 ? -ev / openC : ev / open)) * 255) : 255;
    shade[i * 2 + 1] = m ? Math.round(Math.min(1, Math.max(0, px[i * 4] - 1)) * 255) : 153;
  }
  if (creep && creep.cells > 0) {   // the ragged edge: from the growing cells outwards, one ring a pass
    const share = creep.share ?? 0.55, dy = creep.max_dy_m ?? 0.06;
    let crept = 0;
    for (let pass = 0; pass < creep.cells; pass++) {
      const was = mask.slice();
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (was[i] || !(px[i * 4 + 3] > 0)) continue;              // already growing, or no surface here
        for (const j of [i - 1, i + 1, i - W, i + W]) {
          if (was[j] !== 255 || Math.abs(px[i * 4 + 1] - height[j]) > dy) continue;   // a wall or kerb is higher: not over it
          const h = ((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(pass + 1, 83492791)) >>> 0) % 1000;
          if (h < share * 1000) { mask[i] = 255; height[i] = height[j]; shade[i * 2] = shade[j * 2]; shade[i * 2 + 1] = shade[j * 2 + 1]; crept++; }
          else mask[i] = 1;                                         // tried: stays bare (1, not 0: not tried again next pass)
          break;
        }
      }
    }
    for (let i = 0; i < W * H; i++) if (mask[i] === 1) mask[i] = 0;
    creep.crept = crept;
  }
  const tex = (data, fmt, type, lin = true) => {
    const t = new THREE.DataTexture(data, W, H, fmt, type);
    t.magFilter = t.minFilter = lin ? THREE.LinearFilter : THREE.NearestFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  };
  const b = { bounds };
  return {
    mask: { ...b, texture: tex(mask, THREE.RedFormat, THREE.UnsignedByteType) },
    height: { ...b, texture: tex(height, THREE.RedFormat, THREE.FloatType) },
    shade: { ...b, texture: tex(shade, THREE.RGFormat, THREE.UnsignedByteType) },
    stats: { size: [W, H], grows_texels: irr.length + irrC.length, grows_m2: Math.round((irr.length + irrC.length) * res_m * res_m),   // (2026-12-03: + the combined bake's texels: Shek Tsai Leng's cover grows on its terrain alone)
             open_irradiance: open, crept: creep?.crept ?? 0 },
  };
}

// Where plants' crowns stand over the ground (2026-12-07, the author: "why does present day gardens go near black? should that be
// fixed?"): the cover's plants take the baked ground's shade, and one floor serves badly for two kinds of shade: next to a wall
// (the Bungalow's east path at 16:00) a low floor keeps the clumps from standing brighter than the ground (the author,
// 2026-11-30: "the grass is still floating"), while under a shrub's crown the baked ground is near black (the crown is baked
// opaque) and clumps at that floor read as black cut-outs. A map, R = 1 under a crown, fading to 0 over pad_m past it, lets
// the cover take a second floor there (GroundCover shade_floor_canopy). Crowns from the scene's own plants, matched by name
// (match: a RegExp on the mesh's or its parent's name): an impostor (userData.impostor; each card 4 corners) gives one disc per
// card, its centre and half its width (times card_fill: the card's margins); any other plant mesh gives one disc of its
// footprint (the bounding box's mean half-extent times mesh_fill). Plants under min_h_m tall are left out (low beds).
//   bounds: [x0, z0, x1, z1] as groundMapsFromScene's; res_m: metres per texel
export function canopyMapFromScene(root, { bounds, res_m = 0.1, match, pad_m = 0.3, min_h_m = 0.6, card_fill = 0.8, mesh_fill = 0.8 }) {
  const W = Math.min(4096, Math.ceil((bounds[2] - bounds[0]) / res_m)), H = Math.min(4096, Math.ceil((bounds[3] - bounds[1]) / res_m));
  const sx = W / (bounds[2] - bounds[0]), sz = H / (bounds[3] - bounds[1]);
  const R = new Uint8Array(W * H), discs = [], V = new THREE.Vector3(), V2 = new THREE.Vector3();
  const counts = {};
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position) return;
    const name = `${o.name} ${o.parent?.name || ''}`;
    if (!match.test(name)) return;
    const pos = o.geometry.attributes.position, imp = o.userData?.impostor || o.parent?.userData?.impostor;
    const key = name.split(' ')[0].replace(/[_.]?\d+$/, ''); counts[key] = (counts[key] || 0);
    if (imp && pos.count % 4 === 0) {
      for (let q = 0; q < pos.count; q += 4) {
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, cx = 0, cz = 0;
        for (let k = 0; k < 4; k++) { V.fromBufferAttribute(pos, q + k).applyMatrix4(o.matrixWorld);
          x0 = Math.min(x0, V.x); x1 = Math.max(x1, V.x); y0 = Math.min(y0, V.y); y1 = Math.max(y1, V.y); z0 = Math.min(z0, V.z); z1 = Math.max(z1, V.z); cx += V.x / 4; cz += V.z / 4; }
        if (y1 - y0 < min_h_m) continue;
        discs.push([cx, cz, 0.5 * Math.hypot(x1 - x0, z1 - z0) * card_fill]); counts[key]++;
      }
    } else {
      const bb = new THREE.Box3().setFromObject(o);
      if (bb.max.y - bb.min.y < min_h_m) return;
      bb.getCenter(V); bb.getSize(V2);
      discs.push([V.x, V.z, 0.25 * (V2.x + V2.z) * mesh_fill]); counts[key]++;
    }
  });
  for (const [cx, cz, r] of discs) {
    const rr = r + pad_m;
    const i0 = Math.max(0, Math.floor((cx - rr - bounds[0]) * sx)), i1 = Math.min(W - 1, Math.ceil((cx + rr - bounds[0]) * sx));
    const j0 = Math.max(0, Math.floor((cz - rr - bounds[1]) * sz)), j1 = Math.min(H - 1, Math.ceil((cz + rr - bounds[1]) * sz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = bounds[0] + (i + 0.5) / sx, z = bounds[1] + (j + 0.5) / sz, d = Math.hypot(x - cx, z - cz);
      const v = d <= r ? 255 : d >= rr ? 0 : Math.round(255 * (rr - d) / pad_m);
      if (v > R[j * W + i]) R[j * W + i] = v;
    }
  }
  const t = new THREE.DataTexture(R, W, H, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  let n = 0; for (let i = 0; i < R.length; i++) if (R[i] > 127) n++;
  return { bounds, texture: t, stats: { discs: discs.length, under_m2: Math.round(n / (sx * sz)), by: counts } };
}

// Where the grass is long (unmown) and short (mown), from shapes in EPSG:2326 (the present's gardens, 2026-11-15): a map
// over bounds ([x0, z0, x1, z1] scene metres), R = 1 long, 0 short, softened over soft_m. zones: { soft_m, long: [shape],
// short: [shape], wedelia: [shape] } where a shape is { polygon: [[E, N], ...] } | { circle: [E, N, r] } |
// { line: [[E, N], ...], width_m }; short shapes are painted after long ones (they win). Wedelia (a low leafy ground-cover
// mat, G) takes precedence over both. A mix entry's zone: long | short | wedelia | (none: anywhere).
export function zoneMapFromShapes({ bounds, res_m = 0.25, zones }) {
  const W = Math.ceil((bounds[2] - bounds[0]) / res_m), H = Math.ceil((bounds[3] - bounds[1]) / res_m);
  const P = ([E, N]) => [(E - 828000 - bounds[0]) / res_m, (841430 - N - bounds[1]) / res_m];   // row 0 = z0, as the mask
  const layer = (draw) => {
    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true });
    g.filter = `blur(${((zones.soft_m ?? 1) / res_m / 2).toFixed(1)}px)`;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    draw(g);
    return g.getImageData(0, 0, W, H).data;
  };
  let g;
  const paint = (shape, col) => {
    g.fillStyle = g.strokeStyle = col; g.beginPath();
    if (shape.polygon) { shape.polygon.forEach((q, i) => (i ? g.lineTo(...P(q)) : g.moveTo(...P(q)))); g.closePath(); g.fill(); }
    else if (shape.circle) { const [E, N, r] = shape.circle; const [x, y] = P([E, N]); g.arc(x, y, r / res_m, 0, 2 * Math.PI); g.fill(); }
    else if (shape.line) { g.lineWidth = (shape.width_m ?? 1.5) / res_m; g.lineCap = 'round'; g.lineJoin = 'round';
      shape.line.forEach((q, i) => (i ? g.lineTo(...P(q)) : g.moveTo(...P(q)))); g.stroke(); }
  };
  const lr = layer((c) => { g = c; for (const s of zones.long || []) paint(s, '#fff'); for (const s of zones.short || []) paint(s, '#000'); });
  // wedelia_cut (garden pass 2026-11-24): shapes painted out of the mat after it, e.g. a mown path through a bed
  const lw = layer((c) => { g = c; for (const s of zones.wedelia || []) paint(s, '#fff'); for (const s of zones.wedelia_cut || []) paint(s, '#000'); });
  const ll = layer((c) => { g = c; for (const s of zones.leaves || []) paint(s, '#fff'); });   // fallen leaves under the trees (B)
  const r = new Uint8Array(W * H * 4);
  let long = 0, wed = 0;
  for (let i = 0; i < W * H; i++) { r[i * 4] = lr[i * 4]; r[i * 4 + 1] = lw[i * 4]; r[i * 4 + 2] = ll[i * 4]; r[i * 4 + 3] = 255; if (lr[i * 4] > 127) long++; if (lw[i * 4] > 127) wed++; }
  const t = new THREE.DataTexture(r, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return { bounds, texture: t, stats: { size: [W, H], long_m2: Math.round(long * res_m * res_m), wedelia_m2: Math.round(wed * res_m * res_m) } };
}

export class GroundCover {
  // dirUrl: the folder with groundcover.json and the atlas (game/assets/groundcover/<set>/)
  static async load(dirUrl, opts = {}) {
    const base = new URL(dirUrl, location.href);
    const meta = await fetch(new URL('groundcover.json', base), { cache: 'no-cache' }).then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
      return r.json();
    });
    const atlas = await new THREE.TextureLoader().loadAsync(new URL(meta.atlas, base).href);
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.anisotropy = opts.anisotropy ?? 4;
    atlas.minFilter = THREE.LinearMipmapLinearFilter;
    return new GroundCover({ meta, atlas, ...opts });
  }

  constructor({ meta, atlas, config = {}, groundY = 0, height = null, mask = null, shade = null, zone = null, cover = null, canopy = null, shared = null,
    alphaToCoverage = true, problems = null }) {
    this.meta = meta; this.atlas = atlas; this.problems = problems;
    this.cfg = { ...GC_DEFAULTS, ...config };
    this.shared = shared || { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 1) } };
    this.ownTime = !shared;
    const mix = this.cfg.mix.filter((m) => {
      if (meta.species[m.id]) return true;
      this.warn(`ground cover: no species ${m.id} in ${meta.set} (have: ${Object.keys(meta.species).join(', ')})`);
      return false;
    }).slice(0, NSP);
    if (this.cfg.mix.length > NSP) this.warn(`ground cover: only ${NSP} species per set; the rest are left out`);
    this.mix = mix;
    const arr = (fn, Ctor) => Array.from({ length: NSP }, (_, i) => (mix[i] ? fn(meta.species[mix[i].id], mix[i], i) : new Ctor()));
    const V4 = (a) => new THREE.Vector4(...a);
    const u = {
      uCam: { value: new THREE.Vector2() },
      uSpacing: { value: this.cfg.spacing_m }, uRadius: { value: this.cfg.radius_m }, uNear: { value: this.cfg.near_m },
      uFarKeep: { value: this.cfg.far_keep }, uDensity: { value: this.cfg.density }, uCount: { value: mix.length },
      uWindM: { value: this.cfg.wind_m },
      uTime: this.shared.uTime, uWind: this.shared.uWind,
      uUv0: { value: arr((s) => V4(s.side[0].uv), THREE.Vector4) },
      uUv1: { value: arr((s) => V4(s.side[1].uv), THREE.Vector4) },
      uUvT: { value: arr((s) => V4(s.top ? s.top.uv : [0, 0, 0, 0]), THREE.Vector4) },
      uS0: { value: arr((s) => new THREE.Vector3(s.side[0].w_m, s.side[0].h_m, s.side[0].base), THREE.Vector3) },
      uS1: { value: arr((s) => new THREE.Vector3(s.side[1].w_m, s.side[1].h_m, s.side[1].base), THREE.Vector3) },
      uT: { value: arr((s) => new THREE.Vector3(s.top ? s.top.w_m : 0, s.top ? s.top.y_m : 0, s.height_m), THREE.Vector3) },
      uMix: { value: arr((s, m, i) => new THREE.Vector4(m.weight ?? 1, m.patch_m ?? 4, m.cover ?? 1, i * 1.618 + 0.3), THREE.Vector4) },
      uScale: { value: arr((s, m) => new THREE.Vector4(...(m.scale || [0.85, 1.15]), m.top_from_deg ? Math.sin(m.top_from_deg * Math.PI / 180) : 0, m.bright ?? 1), THREE.Vector4) },
      uZoneM: { value: Array.from({ length: NSP }, (_, i) => ({ long: 1, short: -1, wedelia: 2, litter: 2, leaves: 3 })[mix[i]?.zone] ?? 0) },
      uGroundY: { value: groundY }, uShadePow: { value: this.cfg.shade_power }, uShadeFloor: { value: this.cfg.shade_floor },
      uShadeFloorC: { value: this.cfg.shade_floor_canopy ?? this.cfg.shade_floor },
      uTint: { value: new THREE.Vector3(...this.cfg.tint) },
      uAtlas: { value: atlas }, uAtlasSize: { value: new THREE.Vector2(...meta.atlas_size) },
      uEnc: { value: meta.encode || 0.42 }, uCut: { value: this.cfg.alpha_cut }, uMipBoost: { value: this.cfg.mip_boost },
    };
    const defines = {};
    const tex = (name, t) => {   // { texture, bounds: [x0, z0, x1, z1] } in the scene's metres
      if (!t) return;
      defines[`GC_${name.toUpperCase()}`] = '';
      u[`u${name}`] = { value: t.texture };
      u[`u${name}B`] = { value: new THREE.Vector4(...t.bounds) };
    };
    tex('Height', height); tex('Mask', mask); tex('Shade', shade); tex('Zone', zone); tex('Cover', cover); tex('Canopy', canopy);
    this.defines = defines;
    if (alphaToCoverage) defines.GC_A2C = '';
    const cloud = this.shared.cloud;          // atmosphere.js: passing clouds (uniforms + GLSL), shared with the bakes
    if (cloud) { defines.GC_CLOUD = ''; Object.assign(u, cloud.uniforms); }
    this.material = new THREE.ShaderMaterial({
      name: 'groundcover', uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]), defines,
      vertexShader: VERT, fragmentShader: cloud ? FRAG.replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${cloud.glsl}`) : FRAG, fog: true, side: THREE.DoubleSide, alphaToCoverage,
    });
    Object.assign(this.material.uniforms, u);   // after merge: the textures and shared uniforms are not cloned
    this.u = u;
    this.mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry(), this.material);
    this.mesh.name = 'groundcover';
    this.mesh.frustumCulled = false;            // positions are made in the shader
    this.mesh.userData = { noCollide: true, tier: meta.tier, set: meta.set };
    this.rebuild();
  }

  warn(m) { if (this.problems) this.problems.warn(m); else console.warn(m); }

  // the fixed disc of cells (re-made only when the radius or spacing changes), nearest first so that the depth test
  // throws away hidden plants behind near ones before they are shaded
  rebuild() {
    const s = this.cfg.spacing_m, R = this.cfg.radius_m, n = Math.ceil(R / s) + 1;
    const cells = [];
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
      const d2 = (i * i + j * j) * s * s;
      if (d2 <= (R + s) * (R + s)) cells.push([d2, i, j]);
    }
    cells.sort((a, b) => a[0] - b[0]);
    const grid = new Float32Array(cells.length * 2);
    cells.forEach((c, k) => { grid[k * 2] = c[1]; grid[k * 2 + 1] = c[2]; });
    const g = this.mesh.geometry;
    if (!g.index) {
      // 3 quads: side 0 (in the X-Y plane), side 1 (Z-Y plane), top (X-Z plane)
      const corner = [], part = [], idx = [];
      for (let p = 0; p < 3; p++) {
        const q = p < 2 ? [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]] : [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
        const b = p * 4;
        q.forEach((c) => { corner.push(...c); part.push(p); });
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      g.setIndex(idx);
      g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
      g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12 * 3), 3));   // three wants one
    }
    g.setAttribute('aGrid', new THREE.InstancedBufferAttribute(grid, 2));
    g.instanceCount = cells.length;
    this.u.uSpacing.value = s; this.u.uRadius.value = R;
  }

  set(key, value) {
    this.cfg[key] = value;
    if (key === 'spacing_m' || key === 'radius_m') this.rebuild();
    if (key === 'density') this.u.uDensity.value = value;
    if (key === 'near_m') this.u.uNear.value = value;
    if (key === 'far_keep') this.u.uFarKeep.value = value;
    if (key === 'tint') this.u.uTint.value.set(...value);
    if (key === 'shade_power') this.u.uShadePow.value = value;
    if (key === 'shade_floor') this.u.uShadeFloor.value = value;   // (2026-12-07) settable after load, as shade_power
    if (key === 'shade_floor_canopy') this.u.uShadeFloorC.value = value ?? this.cfg.shade_floor;
  }

  // a canopy map given after load (canopyMapFromScene; null takes it away): the floor under crowns becomes shade_floor_canopy
  setCanopy(canopy) {
    if (canopy) {
      this.u.uCanopy = { value: canopy.texture }; this.u.uCanopyB = { value: new THREE.Vector4(...canopy.bounds) };
      Object.assign(this.material.uniforms, { uCanopy: this.u.uCanopy, uCanopyB: this.u.uCanopyB });
      this.material.defines.GC_CANOPY = '';
    } else delete this.material.defines.GC_CANOPY;
    this.material.needsUpdate = true;
  }

  update(camera, dt = 0) {
    this.u.uCam.value.set(camera.position.x, camera.position.z);
    if (this.ownTime) this.shared.uTime.value += dt;
  }

  // what the GPU is given each frame (an upper bound: cells with no plant are clipped in the vertex shader)
  stats() {
    const n = this.mesh.geometry.instanceCount;
    const s = this.cfg.spacing_m, R = this.cfg.radius_m, Rn = Math.min(this.cfg.near_m, R);
    // expected plants: full density inside near_m, falling to far_keep at the rim (linear-ish), times density
    const area = Math.PI * Rn * Rn + Math.PI * (R * R - Rn * Rn) * (1 + this.cfg.far_keep) / 2;
    const plants = Math.round(area / (s * s) * this.cfg.density);
    return { cells: n, plants_est: plants, tris_max: n * 6, tris_est: plants * 5 };
  }

  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}
