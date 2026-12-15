// Atmosphere for a baked scene (Prompt F, docs/villager_kit.md; gp-nt-code 2026-11-12).
//
// The scene glb (tools/blender/prompt_f_bake.py) carries its light: lightmaps beside it (lm/*.webp), terrain and hero
// plants baked, impostor cards rendered under the scene's own sky and sun. This module turns that into what the
// player sees, and adds what a bake can't: per-scene fog, bloom, a colour grade, sun-shaft planes where the sun
// enters an opening (fx_shaft_* nodes), drifting dust / pollen, wind sway on vegetation, and eye adaptation between
// the bright outdoors and the dim rooms. Everything here is the ANALOGUE tier: a drawing choice, not evidence.
//
// Encodings (scene_light.json): a texture holds sRGB(linear x encode); lightmaps sRGB(irradiance x lm_encode).
// Rendering is linear HDR into a half-float target (EffectComposer), then bloom, then AgX tone mapping and sRGB
// (OutputPass, as Blender's AgX view transform), then the grade in display space.
//
//   const atmo = await Atmosphere.create({ renderer, scene, camera, env: gltf, baseUrl, config, problems });
//   atmo.update(dt, eyePosition);   atmo.render();   atmo.setSize(w, h);   atmo.toggleQuality();

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';

// three (X = E, Y = up, Z = -N) from Blender (X = E, Y = N, Z = up)
const fromBlender = (v) => new THREE.Vector3(v[0], v[2], -v[1]);

// AgX's last step in three r160 (Rec.2020 back to sRGB, tonemapping_pars_fragment) is not clamped: a strongly saturated
// colour comes out with NEGATIVE green / blue, and the sRGB transfer after it (OutputPass; the materials' own in a headset
// session) takes pow() of them: NaN, which the grade's luminance spreads to the whole pixel, drawn BLACK. Seen on Shek Tsai
// Leng's fresh fai chun (x_img_srp_faichun_0, door 17_21: black strips with a thin red rim, the author's play of r11,
// 2026-12-04) and the red-leaved shrubs: a deep red (~0.02, 0.0003, 0.0002 linear in shade) leaves AgX at G, B < 0; the
// faded couplets (faichun_1/2) stay just inside. Clamped to 0..1 here, as later three releases do: only pixels that were
// NaN change. note_by: claude
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  /color = LINEAR_REC2020_TO_LINEAR_SRGB \* color;\s*return color;/, 'color = LINEAR_REC2020_TO_LINEAR_SRGB * color;\n\treturn clamp( color, 0.0, 1.0 );');

// ---------- passing clouds (bake handoff 2026-11-12 section 6; the author's lighting, approved that day)
// As the author's Blender set-up (2026-11-13: a huge plane between sun and ground, a 4D noise texture through a colour
// ramp into its alpha, the noise's W animated): one tiling cloud field (own work, made here, no file), re-made on the GPU
// as noise over (x, y, W) with W running on, so the clouds form, thin and break up while the wind carries them. The field:
//  - the ground's cloud shadows: a point p is shaded by the cloud where the line from p towards the sun meets the cloud
//    plane (height uCloudH); the bake's sun part (lm/<group>_sun.webp) is dimmed there, the sky part stays
//  - the clouds overhead on the sky dome (the same plane, so shadows and clouds agree)
// The colour ramp is smoothstep(cover - soft, cover + soft). The sun itself stays fixed (09:30). cloudLit() = 1 in sun,
// 1 - uDark under a cloud. (The beams of 2026-11-12 were removed on 2026-11-13: not what the author wanted.)
const CLOUD_GLSL = /* glsl */`
uniform sampler2D uCloudTex; uniform vec2 uCloudOff; uniform vec3 uSunTo;
uniform float uCloudSize, uCloudH, uCov, uSoft, uDark, uCloudOn, uSunFrac, uThin, uDetail;
vec2 cloudXZ(vec3 p) { return p.xz + uSunTo.xz / max(uSunTo.y, 0.12) * (uCloudH - p.y); }
// the shade follows the cloud's thickness: a cloud's edge takes uThin of the sun's dimming, its core all of it; a second
// sample of the same field, 3.7x finer, breaks the edge into dapples (uDetail). uThin = 1, uDetail = 0: the old ramp
float cloudAmt(vec2 q) {
  vec2 uv = (q - uCloudOff) / uCloudSize;
  float n = texture2D(uCloudTex, uv).r + uDetail * (texture2D(uCloudTex, uv * 3.7 + vec2(0.37, 0.61)).r - 0.5);
  return smoothstep(uCov - uSoft, uCov + uSoft, n) * mix(uThin, 1.0, smoothstep(uCov, 1.0, n));
}
float cloudLit(vec3 p) { return 1.0 - uCloudOn * uDark * cloudAmt(cloudXZ(p)); }
// the present's optional tree (the planting quest; scene_light.json tree_masks): the share of the sun its shadow leaves on
// the ground, baked alone; 1 outside its box, above y_max (walls, roofs) or when the tree was not planted (uTreeOn 0)
uniform sampler2D uTreeMask; uniform vec4 uTreeBox; uniform float uTreeOn;   // box: x0, south_z, size, y_max
float treeLit(vec3 p) {
  if (uTreeOn < 0.5 || p.y > uTreeBox.w) return 1.0;
  vec2 uv = vec2((p.x - uTreeBox.x) / uTreeBox.z, 1.0 - (uTreeBox.y - p.z) / uTreeBox.z);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
  return texture2D(uTreeMask, uv).r;
}
// the people on the baked ground (2026-11-24; Atmosphere.peopleShadows). Every baked surface is unlit, so the sun's shadow
// map, which lights the people, never reached the ground: they stood on it with no shadow and no contact. pplLit: a
// people-only depth map from the bake's sun; where a person is in the sun's way the bake's SUN part goes (beside treeLit),
// so a shadow shows only where the bake has sun (none indoors or in a building's or tree's shade, none doubled). pplAO: a
// soft contact occlusion under each foot and a seated body, on the light that is not the sun's (the sky, a room's light),
// fading over uPAO.y metres up (a bench seat under the thighs, not a ceiling). Analogue tier, a drawing choice
uniform sampler2D uPMap; uniform mat4 uPMat; uniform vec4 uPK;   // uPK: on, PCF step (uv), depth bias, strength
uniform vec4 uPC[24]; uniform float uPCk[24]; uniform vec2 uPAO; // uPC: x, floor y, z, radius; uPCk: strength; uPAO: count, reach (m)
float pplDepth(vec2 uv) { return dot(texture2D(uPMap, uv), vec4(255.0 / 256.0) / vec4(16777216.0, 65536.0, 256.0, 1.0)); }
float pplLit(vec3 p) {
  if (uPK.x < 0.5) return 1.0;
  vec4 s = uPMat * vec4(p, 1.0); vec3 c = s.xyz / s.w * 0.5 + 0.5;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  float z = c.z - uPK.z, sh = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) sh += step(pplDepth(c.xy + vec2(float(i), float(j)) * uPK.y), z);
  return 1.0 - uPK.w * sh / 9.0;
}
float pplAO(vec3 p) {
  float l = 1.0;
  for (int i = 0; i < 24; i++) {
    if (float(i) >= uPAO.x) break;
    vec4 f = uPC[i]; float dy = p.y - f.y;
    if (dy < -0.12 || dy > uPAO.y) continue;
    vec2 d = (p.xz - f.xz) / f.w; float r2 = dot(d, d);
    if (r2 >= 1.0) continue;
    float w = 1.0 - r2;
    l *= 1.0 - uPCk[i] * w * w * (1.0 - smoothstep(0.0, uPAO.y, max(dy, 0.0)));
  }
  return l;
}
// foliage inside a building (setFoliageClip): true where p is inside a footprint and under its ceiling (mask R = (top - 15) / 10)
uniform sampler2D uFClip; uniform vec4 uFClipB; uniform float uFClipOn; uniform vec2 uFClipK;   // K: the ceiling code's base, range (m)
bool fclip(vec3 p) {
  if (uFClipOn < 0.5) return false;
  vec2 t = (p.xz - uFClipB.xy) / (uFClipB.zw - uFClipB.xy);
  if (t.x <= 0.0 || t.y <= 0.0 || t.x >= 1.0 || t.y >= 1.0) return false;
  float r = texture2D(uFClip, t).r;
  return r > 0.0 && p.y < uFClipK.x + r * uFClipK.y;
}
`;

// ---------- the surfaces' specular part (2026-11-19), for the lightmapped materials only (terrain, plants, people,
// glass keep their own). The bake holds the diffuse light; this adds what a surface reflects, from its own roughness
// (continuous GGX, three's DFG approximation for the surroundings), metallic and F0:
//  - the sun: GGX on the bake's sun part that still falls here (its shadows, the trees', the clouds' kept);
//  - the surroundings: static probes captured once from the baked scene (captureProbes), box-projected inside the
//    rooms (plan frame, the walk's walls measured at load), the outdoor probe elsewhere; normalised by the bake's own
//    indirect light here (probe's diffuse look against the lightmap's), so a dark corner reflects darkly and nothing is
//    lit twice. A metal's diffuse part goes (its colour is its reflection).
const PROBE_CUBE = 128, PROBE_H = 4 * PROBE_CUBE, PROBE_MIP = Math.log2(PROBE_H) - 2;   // three's PMREM layout for a 128 px cube
const SPEC_GLSL = /* glsl */`
varying vec3 vSpN;
#ifdef SPEC
uniform float uRough; uniform float uMetal; uniform float uF0; uniform float uSpecOn;
uniform sampler2D uRoughA; uniform sampler2D uRoughM; uniform sampler2D uPrbOut;
uniform sampler2D uPrb0; uniform sampler2D uPrb1; uniform sampler2D uPrb2; uniform sampler2D uPrb3;
uniform vec4 uPrbAB[4]; uniform vec2 uPrbY[4]; uniform vec3 uPrbP[4]; uniform vec3 uPrbMean[4]; uniform vec3 uPrbOutMean;
#define CUBEUV_TEXEL_WIDTH ${(1 / (3 * Math.max(2 ** PROBE_MIP, 112))).toFixed(10)}
#define CUBEUV_TEXEL_HEIGHT ${(1 / PROBE_H).toFixed(10)}
#define CUBEUV_MAX_MIP ${PROBE_MIP.toFixed(1)}
${THREE.ShaderChunk.cube_uv_reflection_fragment.replace('#ifdef ENVMAP_TYPE_CUBE_UV', '#if 1')}
vec2 spDFG(float NoV, float r) {
  const vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022); const vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 rr = r * c0 + c1; float a004 = min(rr.x * rr.x, exp2(-9.28 * NoV)) * rr.x + rr.y;
  return vec2(-1.04, 1.04) * a004 + rr.zw;
}
float spD(float a2, float NoH) { float d = NoH * NoH * (a2 - 1.0) + 1.0; return a2 / (PI * d * d); }
float spVis(float a2, float NoL, float NoV) {
  float gv = NoL * sqrt(a2 + (1.0 - a2) * NoV * NoV), gl = NoV * sqrt(a2 + (1.0 - a2) * NoL * NoL);
  return 0.5 / max(gv + gl, 1e-5);
}
vec2 spPlan(vec2 v) { return vec2(v.x * uWF.z + v.y * uWF.w, v.x * uWF.w - v.y * uWF.z); }   // xz <-> plan (a, b): its own inverse
bool spIn(vec3 p, vec4 ab, vec2 yr) {   // inside a room's box, its walls' faces included (0.15 m)
  vec2 q = spPlan(p.xz - uWF.xy);
  return q.x > ab.x - 0.15 && q.x < ab.y + 0.15 && q.y > ab.z - 0.15 && q.y < ab.w + 0.15 && p.y > yr.x - 0.15 && p.y < yr.y + 0.15;
}
vec3 spBox(vec3 p, vec3 R, vec4 ab, vec2 yr, vec3 c) {   // the reflected ray's exit from the room's box, seen from the probe
  vec2 q = spPlan(p.xz - uWF.xy), rq = spPlan(R.xz);
  vec3 P = vec3(q.x, p.y, q.y), D = vec3(rq.x, R.y, rq.y);
  vec3 sg = vec3(D.x < 0.0 ? -1.0 : 1.0, D.y < 0.0 ? -1.0 : 1.0, D.z < 0.0 ? -1.0 : 1.0); D = sg * max(abs(D), vec3(1e-4));
  vec3 t1 = (vec3(ab.y, yr.y, ab.w) - P) / D, t2 = (vec3(ab.x, yr.x, ab.z) - P) / D, tf = max(t1, t2);
  float t = max(min(min(tf.x, tf.y), tf.z), 0.0);
  vec3 H = P + D * t; vec2 hw = uWF.xy + spPlan(H.xz);
  return vec3(hw.x, H.y, hw.y) - c;
}
void spEnv(vec3 p, vec3 R, float r, out vec3 eR, out vec3 eN) {   // eN: the probe's mean radiance (normalising)
  bool far = r >= 0.85;   // very rough: the reflection is the probe's average (no fetch; 2026-11-19 frame time)
  #if NPRB > 0
  if (spIn(p, uPrbAB[0], uPrbY[0])) { eN = uPrbMean[0]; eR = far ? eN : textureCubeUV(uPrb0, spBox(p, R, uPrbAB[0], uPrbY[0], uPrbP[0]), r).rgb; return; }
  #endif
  #if NPRB > 1
  if (spIn(p, uPrbAB[1], uPrbY[1])) { eN = uPrbMean[1]; eR = far ? eN : textureCubeUV(uPrb1, spBox(p, R, uPrbAB[1], uPrbY[1], uPrbP[1]), r).rgb; return; }
  #endif
  #if NPRB > 2
  if (spIn(p, uPrbAB[2], uPrbY[2])) { eN = uPrbMean[2]; eR = far ? eN : textureCubeUV(uPrb2, spBox(p, R, uPrbAB[2], uPrbY[2], uPrbP[2]), r).rgb; return; }
  #endif
  #if NPRB > 3
  if (spIn(p, uPrbAB[3], uPrbY[3])) { eN = uPrbMean[3]; eR = far ? eN : textureCubeUV(uPrb3, spBox(p, R, uPrbAB[3], uPrbY[3], uPrbP[3]), r).rgb; return; }
  #endif
  eN = uPrbOutMean; eR = far ? eN : textureCubeUV(uPrbOut, R, r).rgb;
}
vec3 spDbg;   // ?specdbg=1 occ, 2 eN, 3 eR, 4 the specular part (the diffuse off)
vec3 spSurface(vec3 N, vec3 base, vec3 eInd, vec3 sunNow, vec3 p, vec3 L, float r) {   // r: the roughness here (main body:
  r = clamp(r, 0.04, 1.0);                                                              // the uv varyings come after this)
  vec3 V = normalize(cameraPosition - p);
  if (dot(N, V) < 0.0) N = -N;
  float NoV = max(dot(N, V), 1e-3);
  vec3 F0 = mix(vec3(uF0), base, uMetal);
  vec2 dfg = spDFG(NoV, r);
  vec3 eR, eN; spEnv(p, reflect(-V, N), r, eR, eN);
  const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
  float occ = clamp(dot(eInd, LW) / max(dot(eN, LW), 1e-5), 0.0, 1.0);   // never brighter than the probe saw (a north wall under a bright sky)
  vec3 spec = (F0 * dfg.x + dfg.y) * eR * occ;
  #if SPDBG == 1
    spDbg = vec3(occ * 0.5);
  #elif SPDBG == 8
    spDbg = vec3(r) * 0.06;   // the roughness used (x0.06: about white at the outdoor exposure)
  #elif SPDBG == 6
    spDbg = eInd;
  #elif SPDBG == 5
    spDbg = vec3(dot(eInd, LW) / max(dot(eN, LW), 1e-5) / 16.0);   // the unclamped ratio, /16
  #elif SPDBG == 2
    spDbg = eN;
  #elif SPDBG == 3
    spDbg = eR;
  #endif
  float NoL = dot(N, L);
  if (NoL > 0.0 && dot(sunNow, LW) > 0.0) {
    vec3 H = normalize(L + V); float a = r * r, a2 = a * a;
    vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(V, H), 0.0), 5.0);
    spec += PI * sunNow * F * spVis(a2, NoL, NoV) * spD(a2, max(dot(N, H), 0.0));
  }
  #if SPDBG == 4
    spDbg = spec;
  #endif
  return spec;
}
#endif
`;

// the cloud field: periodic value-noise fBm over (u, v, W), 5 octaves (4 .. 64 cells per tile), lattice values from an
// integer hash (pcg3d), so the GPU (uint) and the CPU copy below (Math.imul) give the same field; spread to 0..1 by the
// normal CDF of its own spread (measured once), so 'cover' is about the fraction of sky left clear
const FIELD_GLSL = /* glsl */`
precision highp float; precision highp int;
uniform float uW, uMu, uSig;
varying vec2 vUv;
uint h3(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v.x;
}
float lat(int x, int y, int z, int P) { return float(h3(uvec3(uint(x % P), uint(y % P), uint(z % 256)))) / 4294967295.0; }
float vnoise(vec3 p, int P) {
  vec3 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  int x = int(i.x), y = int(i.y), z = int(i.z);
  float a = mix(lat(x, y, z, P), lat(x + 1, y, z, P), f.x), b = mix(lat(x, y + 1, z, P), lat(x + 1, y + 1, z, P), f.x);
  float c = mix(lat(x, y, z + 1, P), lat(x + 1, y, z + 1, P), f.x), d = mix(lat(x, y + 1, z + 1, P), lat(x + 1, y + 1, z + 1, P), f.x);
  return mix(mix(a, b, f.y), mix(c, d, f.y), f.z);
}
float erfA(float x) { float x2 = x * x; return sign(x) * sqrt(1.0 - exp(-x2 * (1.2732395 + 0.147 * x2) / (1.0 + 0.147 * x2))); }
void main() {
  float s = 0.0, amp = 1.0; int P = 4;
  for (int k = 0; k < 5; k++) {   // small cells change faster (W scaled with the octave)
    s += amp * vnoise(vec3(vUv * float(P), uW * float(P) * 0.25 + float(k) * 17.0), P); amp *= 0.52; P *= 2;
  }
  gl_FragColor = vec4(vec3(0.5 + 0.5 * erfA((s - uMu) / (uSig * 1.41421356))), 1.0);
}`;

// the same field on the CPU (one point: the cloud over the player)
const h3 = (x, y, z) => {
  let a = (Math.imul(x, 1664525) + 1013904223) >>> 0, b = (Math.imul(y, 1664525) + 1013904223) >>> 0, c = (Math.imul(z, 1664525) + 1013904223) >>> 0;
  a = (a + Math.imul(b, c)) >>> 0; b = (b + Math.imul(c, a)) >>> 0; c = (c + Math.imul(a, b)) >>> 0;
  a = (a ^ (a >>> 16)) >>> 0; b = (b ^ (b >>> 16)) >>> 0; c = (c ^ (c >>> 16)) >>> 0;
  return ((a + Math.imul(b, c)) >>> 0) / 4294967295;   // the shader returns v.x after the second round's first step
};
function fieldFbm(u, v, w) {
  let s = 0, amp = 1, P = 4;
  for (let k = 0; k < 5; k++) {
    const px = u * P, py = v * P, pz = w * P * 0.25 + k * 17;
    const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
    const sm = (t) => t * t * (3 - 2 * t), fx = sm(px - ix), fy = sm(py - iy), fz = sm(pz - iz);
    const L = (x, y, z) => h3(x % P, y % P, z % 256);
    const m = (p, q, t) => p + (q - p) * t;
    const a = m(L(ix, iy, iz), L(ix + 1, iy, iz), fx), b = m(L(ix, iy + 1, iz), L(ix + 1, iy + 1, iz), fx);
    const c = m(L(ix, iy, iz + 1), L(ix + 1, iy, iz + 1), fx), d = m(L(ix, iy + 1, iz + 1), L(ix + 1, iy + 1, iz + 1), fx);
    s += amp * m(m(a, b, fy), m(c, d, fy), fz); amp *= 0.52; P *= 2;
  }
  return s;
}
const erfA = (x) => { const x2 = x * x; return Math.sign(x) * Math.sqrt(1 - Math.exp(-x2 * (1.2732395 + 0.147 * x2) / (1 + 0.147 * x2))); };

// the ground's fine grain (2026-11-15): 512 px of soil, made here (no image file): fine grit, small stones light and dark,
// and soft blotches, mean 0.5, tiling; mipmapped so it fades cleanly into the bake at a distance
function grainTexture() {
  const N = 512, d = new Uint8Array(N * N * 4);
  let r = 1982; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const lat = (k) => { const g = new Float32Array(k * k); for (let i = 0; i < g.length; i++) g[i] = rnd(); return g; };
  const smooth = (g, k, x, y) => {   // tiling bilinear value noise on a k x k lattice, x, y in 0..1
    const fx = x * k, fy = y * k, i0 = Math.floor(fx), j0 = Math.floor(fy), tx = fx - i0, ty = fy - j0;
    const at = (i, j) => g[((j % k + k) % k) * k + ((i % k + k) % k)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (at(i0, j0) * (1 - sx) + at(i0 + 1, j0) * sx) * (1 - sy) + (at(i0, j0 + 1) * (1 - sx) + at(i0 + 1, j0 + 1) * sx) * sy;
  };
  const L1 = lat(8), L2 = lat(32), L3 = lat(128);
  const v = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, w = y / N;
    v[y * N + x] = 0.30 * smooth(L1, 8, u, w) + 0.30 * smooth(L2, 32, u, w) + 0.25 * smooth(L3, 128, u, w) + 0.15 * rnd();
  }
  for (let k = 0; k < 900; k++) {    // small stones: discs 1-4 px, lighter or darker
    const cx = rnd() * N, cy = rnd() * N, rad = 1 + rnd() * 3, dv = (rnd() < 0.5 ? -1 : 1) * (0.15 + rnd() * 0.2);
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      if (x * x + y * y > rad * rad) continue;
      const i = ((Math.floor(cy) + y + N) % N) * N + ((Math.floor(cx) + x + N) % N); v[i] += dv;
    }
  }
  let mean = 0; for (let i = 0; i < v.length; i++) mean += v[i]; mean /= v.length;
  let dev = 0; for (let i = 0; i < v.length; i++) dev += (v[i] - mean) ** 2; dev = Math.sqrt(dev / v.length);
  for (let i = 0; i < v.length; i++) {
    const g = Math.max(0, Math.min(255, Math.round((0.5 + (v[i] - mean) / dev * 0.16) * 255)));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g; d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const DEFAULTS = {
  fog: { near_m: 30, far_m: 150, mix: 1.0 },              // linear fog towards the sky's own horizon colour
  bloom: { strength: 0.32, radius: 0.55, threshold: 0.92 },  // on linear HDR (before tone mapping)
  grade: { contrast: 1.08, saturation: 1.06, warmth: 0.035, warmth_in: 0.07, lift: 0.012, gamma: 0.98, gain: 1.0, vignette: 0.22 },
  exposure_ev: { out: 0.4, in: 4.2 },                       // stops, as the Blender stills; eased between
  adapt_s: 0.9,
  // fine grain on the baked ground (the terrain's 'combined' bake, ~3-10 cm a pixel): a tiling grain multiplied in, near the
  // eye only (the author, 2026-11-15: the ground that isn't the grass lawn read soft at the map's edges). Analogue tier.
  // amp: +-share of the colour; scale_m: the grain tile's size; near_m / far_m: full strength to none. ?grain=0 turns it off
  grain: { amp: 0.22, scale_m: 0.9, near_m: 4, far_m: 38 },
  // the baked ground's own brightness (2026-11-15, the author: the ground doesn't look good): the 1982 terrain's bake is
  // albedo x light with ground albedos of ~0.02-0.05 (wet asphalt; dry soil is ~0.15-0.25), so its shade fell to black.
  // gain scales the bake (= a brighter albedo: exact, bar a little bounce); lift raises only the darkest texels towards a
  // soil tint (the woodland floor, under the bake's real canopy): a soft floor, sqrt(c^2 + (tint x lift)^2). ?tgain= / ?tlift=
  terrain: { gain: 1.0, lift: 0.0, lift_tint: [0.55, 0.45, 0.32] },
  // a floor under the shade on lightmapped surfaces OUTDOORS (2026-11-16, the author: the buildings' backs read dark): the
  // 09:30 sun comes from the SE through the woodland, whose canopy also takes most of the sky, so the south fronts fell
  // near black. As the terrain's lift: a soft maximum, irr = sqrt(irr^2 + floor^2) (bake units; sunlit walls ~2-3), so only
  // the darkest texels rise. Rooms are left alone: plan rectangles (HIA frame, metres) inside the walls, minus open ones
  // (the Bungalow's courtyard). ?wfloor= to compare. Analogue tier (a drawing choice)
  wall_floor: { irr: 0.0, frame: [236.17, 1081.19, 0.996657, 0.081702], top_y: 19.6, interiors: [], open: [], glimpse_stops: 0 },
  // covered but open-air places (2026-11-16, the author: under the walkway roof the exposure went indoor and washed out):
  // plan rectangles (wall_floor.frame) where a roof overhead does not make it indoors: the eye stays at outdoor exposure
  outdoor_cover: [],
  // glimpse_stops (2026-11-16, the author: rooms seen through open doors and windows read black): the rooms are baked at
  // their own light, ~4 stops under the sunlit outside, and the exposure only rises once the player is under a roof. Seen
  // from outdoors, the rooms' lightmapped surfaces (wall_floor's rectangles) are lifted by this many stops, as the eye half
  // adapts; the lift fades out as the player goes in (the exposure takes over). ?glimpse= to compare. Analogue
  shafts: { intensity: 0.55, colour: [1.0, 0.86, 0.66] },
  dust: { indoor: 450, outdoor: 220, shaft_each: 70, size: 0.012, colour: [1.0, 0.93, 0.8] },
  wind: { strength: 1.0, speed: 1.0 },
  rays: { strength: 0.9, decay: 0.965, density: 0.85, threshold: 0.35, tint: [1.0, 0.86, 0.62] },   // sun rays through cloud and leaf gaps
  sparkles: { range_m: 8, size: 0.09 },                     // a twinkle on what can be read (plaque_*, hs_*)
  // the dynamic lights for the people, in the bake's units. Indoors the exposure rises ~4 stops, so the people's lights
  // must fall as far as the rooms' light does, or they glow (the author, 2026-11-12: "too much like a video game").
  // indoor_sky / indoor_sun apply to a PERSON under a roof, by their own place (lightPerson, 2026-11-24), not the camera's
  characters: { sun: 1.0, sky: 1.0, indoor_sky: 0.07, indoor_sun: 0.0 },
  // passing clouds: size_m = one tile of the cloud field; cover = the clear fraction; dark = how much of the sun a cloud
  // takes; wind towards wind_deg (compass); sun_frac: the sun's share of the light where no sun map was baked (hero
  // plants, cards, the backdrop); stand_in_irr: without a sun map, the lightmap's light above this counts as sun
  // evolve: how fast the noise's W runs (the largest cells, ~600 m, re-form in about 1/evolve seconds; smaller ones faster)
  clouds: { on: true, size_m: 2400, height_m: 900, cover: 0.66, soft: 0.06, dark: 0.75, wind_mps: 9, wind_deg: 225,   // towards the SW: December's north-east monsoon (analogue)
    evolve: 0.015, start_s: 0, field_px: 256,   // start_s: the cloud clock at page load (so the first shadow comes soon)
      // the field: 256 px, re-made every 3rd frame (~0.3 ms each, headless M3)
    sun_frac: 0.62, stand_in_irr: 0.85,
    thin: 1.0, detail: 0.0,   // thickness and dappling (2026-11-13): thin = a cloud edge's share of the dimming, detail = the finer sample
    sky: { opacity: 0.85, soften_hdri: 0.45, lit: 1.0, shade: 0.55, blur: 1.5 } },
  backdrop: { radius_m: 140, haze_extra: 0.06 },          // the distant panorama (bake handoff section 7), if exported
  // light shafts under the canopy (overnight 2026-11-13, the author; analogue): thin slanted strips from a crown's
  // underside down to the ground along the sun, bright only where that crown's top is out of cloud. Off unless a scene
  // file turns them on. centre_EN: the walk area's centre (EPSG:2326); range_m: crowns this far from it
  forest_shafts: { on: false, count: 14, intensity: 0.35, width_m: 0.45, colour: [1.0, 0.9, 0.72], range_m: [6, 45],
    spacing_m: 5, max_len_m: 22, centre_EN: [828250, 840355], crown_match: 'tree|Tree' },
};
const merge = (a, b) => { const o = { ...a }; for (const k of Object.keys(b || {})) o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) ? merge(a[k] || {}, b[k]) : b[k]; return o; };

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null }, uContrast: { value: 1 }, uSaturation: { value: 1 }, uWarmth: { value: 0 },
    uLift: { value: 0 }, uGamma: { value: 1 }, uGain: { value: 1 }, uVignette: { value: 0 }, uAspect: { value: 1 }, uGrain: { value: 0 }, uTime: { value: 0 },
    uGreens: { value: 0 }, uBlues: { value: 0 },
    uLens: { value: 0 }, uReach: { value: new THREE.Vector2(10, 24) }, uCamNF: { value: new THREE.Vector2(0.05, 700) }, tDepth: { value: null },   // the lens's record (setLens)
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uContrast, uSaturation, uWarmth, uLift, uGamma, uGain, uVignette, uAspect, uGrain, uTime, uGreens, uBlues;
    uniform float uLens; uniform vec2 uReach, uCamNF; uniform sampler2D tDepth;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 x = c.rgb;
      x = (x - 0.5) * uContrast + 0.5;                                     // contrast about mid grey (display space)
      float l = dot(x, vec3(0.2126, 0.7152, 0.0722));
      x = mix(vec3(l), x, uSaturation);
      // per-epoch colour (2026-11-16): greens richer, blues quieter, by how green / blue a pixel is
      float gw = clamp((x.g - max(x.r, x.b)) * 4.0, 0.0, 1.0), bw = clamp((x.b - max(x.r, x.g)) * 4.0, 0.0, 1.0);
      x = mix(vec3(l), x, 1.0 + uGreens * gw - uBlues * bw);
      x += vec3(uWarmth, uWarmth * 0.35, -uWarmth) * (0.35 + 0.65 * l);   // warm highlights, cooler shadows kept
      x = uLift + x * (uGain - uLift);
      x = pow(max(x, 0.0), vec3(1.0 / uGamma));
      vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0);
      x *= 1.0 - uVignette * smoothstep(0.35, 0.95, length(d));
      // the evidence lens, the record's reach (the author, 2026-11-25: "wait, no i like C best. no magnifying glass"; option C of work/mockup/lens_item/): with the lens on, the ground and
      // all near the player turn the record, the warm greys of a silver print (after the December 1982 aerial photograph's
      // tone, which is never shown) with fine grain: full within uReach.x, gone by uReach.y (the ghosts' own reach); the far
      // present and the sky stay in colour. A drawing choice (analogue). The ghosts are drawn after this pass, in colour
      if (uLens > 0.001) {
        float dz = texture2D(tDepth, vUv).r;
        float dist = dz >= 0.99999 ? 1e6 : -(uCamNF.x * uCamNF.y) / ((uCamNF.y - uCamNF.x) * dz - uCamNF.y);   // view depth (perspectiveDepthToViewZ)
        float reach = 1.0 - smoothstep(uReach.x, uReach.y, dist);
        float lr = dot(x, vec3(0.2126, 0.7152, 0.0722));
        vec3 rec = (vec3(lr) * vec3(1.05, 1.0, 0.9) - 0.5) * 1.08 + 0.5;
        rec += (fract(sin(dot(vUv * 1500.0 + uTime * 1.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.06;
        x = mix(x, rec, reach * uLens);
      }
      float n = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;   // fine film grain
      x += n * uGrain * (0.6 + 0.4 * (1.0 - l));
      gl_FragColor = vec4(clamp(x, 0.0, 1.0), c.a);
    }`,
};

function softDot() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// a vertical fence panel's texture u along its own direction, from the world position and normal (y up), 1 unit a metre;
// v (height) is kept. For the present chain-link, whose exported u followed X whatever the panel's direction (2026-11-19)
function chainUV(o) {
  const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
  if (!P || !N || !U) return;
  o.updateMatrixWorld(true);
  const nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), p = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); n.fromBufferAttribute(N, i).applyMatrix3(nm);
    const h = Math.hypot(n.x, n.z); if (h < 0.5) continue;   // not a vertical face: left as exported
    U.setX(i, (p.z * n.x - p.x * n.z) / h);
  }
  U.needsUpdate = true;
}

// A BAKED COLOUR ATLAS'S CUT-OUT, PUT BACK AT LOAD (scene file atmosphere.atlas_cutout: { match, threshold, spread };
// 2026-11-27, the author's screenshots: black patches on the Shek Tsai Leng ground; note_by: claude). The 27 Nov bake wrote
// the edge strips and the 190 alpha-cut ground patches (group bk_stl_edges) into one opaque colour atlas: where a patch was
// cut away the atlas is black, and the export has no alpha, so every patch drew as its whole quad, black round the litter.
// Here the atlas's empty texels (every channel <= threshold of 255) become alpha 0 and the material cuts at 0.5; the
// colour is spread `spread` texels out from each island's inner texels first, so neither the filter nor the mip levels
// mix black in (the rim texels, baked half covered and dark, take the spread colour too). One texture per source image,
// as a DataTexture (straight alpha: a canvas would premultiply and bring the black back). Analogue, as the patches are.
// Proper fix, made 2026-11-28: the export ships the group's colour in a packed atlas of its own with the alpha
// (tools/blender/prompt_f_bake.py CUTOUT_ATLAS); a material that arrives transparent is left alone here, so the scene
// file's line is harmless after that bake and can then go
const cutoutCache = new WeakMap();
function atlasCutout(map, thr = 14, spread = 8) {
  const img = map?.image; if (!img || !img.width) return null;
  const hit = cutoutCache.get(img);
  if (hit !== undefined) return hit;
  let tex = null;
  try {
    const W = img.width, H = img.height, N = W * H;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const d = new Uint8Array(g.getImageData(0, 0, W, H).data.buffer); c.width = c.height = 0;
    const mask = new Uint8Array(N); let n = 0;
    for (let i = 0; i < N; i++) if (Math.max(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) > thr) { mask[i] = 1; n++; }
    if (n && n < N) {
      // seeds: an island's inner texels, and the texels of islands too thin to have any (those keep their own colour)
      const core = new Uint8Array(N), filled = new Uint8Array(N);
      for (let y = 1; y < H - 1; y++) for (let x = 1, i = y * W + 1; x < W - 1; x++, i++) if (mask[i] && mask[i - 1] && mask[i + 1] && mask[i - W] && mask[i + W]) core[i] = 1;
      const near = (a, i, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && a[yy * W + xx]) return true; } return false; };
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (core[i] || (mask[i] && !near(core, i, x, y))) filled[i] = 1;
      let front = [];
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (!filled[i] && near(filled, i, x, y)) front.push(i);
      for (let pass = 0; pass <= spread && front.length; pass++) {
        const col = new Float32Array(front.length * 3);
        front.forEach((i, k) => { const x = i % W, y = (i - x) / W; let r = 0, gr = 0, b = 0, m = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (filled[j]) { r += d[j * 4]; gr += d[j * 4 + 1]; b += d[j * 4 + 2]; m++; } }
          col[k * 3] = r / m; col[k * 3 + 1] = gr / m; col[k * 3 + 2] = b / m; });
        front.forEach((i, k) => { d[i * 4] = col[k * 3]; d[i * 4 + 1] = col[k * 3 + 1]; d[i * 4 + 2] = col[k * 3 + 2]; });
        for (const i of front) filled[i] = 1;
        const next = [], seen = new Set();
        for (const i of front) { const x = i % W, y = (i - x) / W;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (!filled[j] && !seen.has(j)) { seen.add(j); next.push(j); } } }
        front = next;
      }
      for (let i = 0; i < N; i++) d[i * 4 + 3] = mask[i] ? 255 : 0;
      tex = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.name = `${map.name || 'atlas'}~cutout`; tex.flipY = false; tex.colorSpace = map.colorSpace; tex.channel = map.channel;
      tex.wrapS = map.wrapS; tex.wrapT = map.wrapT; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true; tex.anisotropy = 8; tex.userData.cutout = { opaque: +(n / N).toFixed(4), threshold: thr, spread }; tex.needsUpdate = true;
    }
  } catch (e) { console.warn('atlas_cutout:', e.message || e); tex = null; }
  cutoutCache.set(img, tex);
  return tex;
}

// an image's mean luminance, linear (the hero_grade's source albedo, 2026-11-19): a 32 px copy on a canvas
function meanLuma(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let s = 0;
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    return s / (d.length / 4);
  } catch (e) { return 0; }
}

// a hero plant's leaf floor (uLeafFloor): k x its sunlit vertex light (90th percentile of the vertex colours' luminance,
// every 7th vertex) x the material's colour scale, divided by the leaf texture's own mean luminance (the floor multiplies it)
function heroLeafFloor(g, scale, texLuma, k) {
  const c = g.attributes.color; if (!c || !(texLuma > 0)) return 0;
  const v = [];
  for (let i = 0; i < c.count; i += 7) v.push(0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i));
  if (!v.length) return 0;
  v.sort((a, b) => a - b);
  return k * v[Math.floor(v.length * 0.9)] * scale / Math.max(texLuma, 0.02);
}

const loadTex = (loader, url, srgb = true) => new Promise((res, rej) => loader.load(url, (t) => {
  t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; res(t);
}, undefined, rej));

// a 1x1 white texture (a mask that changes nothing)
const whiteTexture = () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; };

// wind: a sway weight per vertex (0 at the base, 1 at the top), a phase per plant; uTime shared
function addSway(material, shared, amp) {
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime; sh.uniforms.uWind = shared.uWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 sway;\nuniform float uTime;\nuniform vec2 uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float w = sway.x * sway.x;
        float t = uTime * uWind.y + sway.y * 6.2831;
        vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
        float gust = 0.6 + 0.4 * sin(uTime * 0.37 * uWind.y + wp.x * 0.05);
        transformed.x += w * ${amp.toFixed(3)} * uWind.x * gust * (sin(t + wp.z * 0.21) + 0.35 * sin(2.7 * t + wp.x * 0.5));
        transformed.z += w * ${amp.toFixed(3)} * uWind.x * gust * 0.6 * sin(1.3 * t + wp.x * 0.17);`);
  };
  material.customProgramCacheKey = () => `sway${amp}`;
}

// true impostors (the author, 2026-11-13: the walk area now reaches round and behind the building, where the cards,
// each fixed facing the lawn, showed edge-on). Each card is one quad holding one of its species' 8 atlas views
// (prompt_f_lhtwc.py build_cards: view k seen from azimuth 45k deg, clockwise from north; the atlas 4 x 2 tiles). Here
// each card turns about its vertical axis to face the camera and cross-fades the two views nearest the camera's
// azimuth, so the tree is seen from the right side and lit as the bake's sun lit that side. The quads are found from
// the index buffer; per vertex: impC = the card's centre, impQ = (corner x -0.5/0.5, corner y -0.5/0.5, side S).
function impostorAttrs(g) {
  const pos = g.attributes.position, uv = g.attributes.uv, n = pos.count;
  if (!uv) return null;
  const idx = g.index ? g.index.array : null, nt = idx ? idx.length : n;
  const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
  const find = (i) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let t = 0; t < nt; t += 3) {
    const a = find(idx ? idx[t] : t);
    for (let j = 1; j < 3; j++) { const b = find(idx ? idx[t + j] : t + j); if (b !== a) par[b] = a; }
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
  const C = new Float32Array(n * 3), Q = new Float32Array(n * 3);
  let cards = 0, tileOk = 0, uvOk = 0, uvN = 0;
  const tileUv = (k, cx, cy) => { const r = Math.floor(k / 4), cc = k - 4 * r; return [(cc + cx) / 4, (1 + r) / 2 - cy / 2]; };
  for (const vs of groups.values()) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, um = 0, u0 = Infinity, v0 = Infinity;
    for (const i of vs) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
      um += uv.getX(i) / vs.length; u0 = Math.min(u0, uv.getX(i)); v0 = Math.min(v0, uv.getY(i));
    }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, S = y1 - y0;
    // the card's present tile and facing: a check that the shader's view convention matches the cards' (logged)
    const k0 = Math.round(v0 * 2) * 4 + Math.round(u0 * 4);
    let L = null, R = null;
    for (const i of vs) {
      const sx = uv.getX(i) > um ? 0.5 : -0.5, sy = pos.getY(i) > cy ? 0.5 : -0.5;
      C.set([cx, cy, cz], i * 3); Q.set([sx, sy, S], i * 3);
      if (sy < 0) { if (sx < 0) L = i; else R = i; }
      const [eu, ev] = tileUv(k0, sx + 0.5, sy + 0.5); uvN++;
      if (Math.abs(eu - uv.getX(i)) < 1e-3 && Math.abs(ev - uv.getY(i)) < 1e-3) uvOk++;
    }
    if (L !== null && R !== null) {
      const rx = pos.getX(R) - pos.getX(L), rz = pos.getZ(R) - pos.getZ(L);
      const az = Math.atan2(-rz, -rx);       // the card faced along (-rz, -rx) in E/N (its right = (rx, -rz) in E/N)
      if (((Math.round(az / (Math.PI / 4)) % 8) + 8) % 8 === k0) tileOk++;
    }
    cards++;
  }
  g.setAttribute('impC', new THREE.BufferAttribute(C, 3)); g.setAttribute('impQ', new THREE.BufferAttribute(Q, 3));
  return { cards, tileOk, uvOk: uvOk / Math.max(1, uvN) };
}

// clip: drop the card below this fraction of its height (scene file atmosphere.impostor_clip, per species: the banyan's
// added crown, an Olea A, brought its own paler trunk 0.9 m from the real one and read as a second tree, 2026-11-18)
// cdepth (2026-11-25, the author: leaves in a room's corner): the whole card is depth-tested at its tree's centre, not on its
// sheet. The sheet turns to the eye through the centre, so seen obliquely half of it swung through a wall the tree stands
// near (into a room; out of a yard into a lane). At the centre's depth, whatever stands between the eye and the tree hides
// all of it. Set on gl_Position.z (same depth across the quad, early depth test kept); not when the centre is behind the eye.
// The point is 0.4 m from the centre toward the eye: a plant whose centre sits on or just behind a wall face (wall ivy, a bed
// against a wall: 2026-11-25, several in the present's exports) stays seen; a tree 0.4 m or more off a wall still can't swing through
const CARD_DEPTH = typeof location === 'undefined' || new URLSearchParams(location.search).get('cdepth') !== '0';
// ... except while the eye is inside a roofed room of the foliage clip (uFCam, set each frame in update; 2026-11-27, the
// author: "the tree in the soy sauce crate room still populates through the wall"). From inside, a wall seen at a slant is
// deeper on screen than a tree just outside it (the Tilia card 1.5 m off the Bungalow's east wall drew over that wall's far
// end), so the cards keep their own depth there and the walls hide them; whatever of a card swings into the room is cut by
// the clip (fclip) instead. ?fcam=0: the centre depth everywhere, as before
// fade (2026-11-27, the author: impostors "turn awkwardly ... getting close to many"): scene file atmosphere.impostor_fade
// { near, far, max_h }: a card shorter than max_h (m: shrubs, saplings, not the trees, whose crowns must not vanish over the
// player) dissolves by screen-door dither (no blending, no sorting cost) from far in to near, so it never turns in front of
// the eye. Off when absent
const IMP_FADE_Q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('impfade') : null;   // ?impfade=0 off, ?impfade=1 on (defaults) for an A/B
const IMP_FADE_OFF = IMP_FADE_Q === '0';
function impostorShader(sh, clip = 0, fade = null) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 impC;\nattribute vec3 impQ;\nvarying vec2 vImpB;\nvarying float vImpW;\nvarying float vImpH;\nvarying float vImpF;\nvec3 impCtr;\n' +
      'vec2 impTile(float k, vec2 c) { float r = floor(k / 4.0); float cc = k - 4.0 * r; return vec2((cc + c.x) / 4.0, (1.0 + r) / 2.0 - c.y / 2.0); }')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec3 impWc = (modelMatrix * vec4(impC, 1.0)).xyz; impCtr = impWc;
        vec2 impF = cameraPosition.xz - impWc.xz;
        float impL = length(impF); impF = impL > 1e-4 ? impF / impL : vec2(0.0, -1.0);
        float impA = mod(atan(impF.x, -impF.y) / 0.78539816 + 8.0, 8.0);   // the camera's azimuth from the tree, in 45-degree views
        float impK0 = floor(impA); vImpW = impA - impK0;
        vec2 impCo = impQ.xy + 0.5; vImpH = impCo.y;
        vMapUv = impTile(impK0, impCo); vImpB = impTile(mod(impK0 + 1.0, 8.0), impCo);
        float impS = impQ.z * length(modelMatrix[1].xyz);
        vImpF = ${fade ? `impS < ${(+fade.max_h || 2.5).toFixed(3)} ? smoothstep(${(+fade.near || 1.2).toFixed(3)}, ${(+fade.far || 3.0).toFixed(3)}, length(cameraPosition - impWc)) : 1.0` : '1.0'};
        vec3 impW = impWc + vec3(impF.y, 0.0, -impF.x) * impQ.x * impS + vec3(0.0, impQ.y * impS, 0.0);
        transformed = (inverse(modelMatrix) * vec4(impW, 1.0)).xyz;
      }`);
  if (CARD_DEPTH) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec3 impTo = cameraPosition - impCtr; float impTl = length(impTo);
        vec4 impCc = projectionMatrix * viewMatrix * vec4(impCtr + (impTl > 0.5 ? impTo / impTl * 0.4 : vec3(0.0)), 1.0);
        if (impCc.w > 0.1 && uFCam < 0.5) gl_Position.z = clamp(impCc.z / impCc.w, -1.0, 1.0) * gl_Position.w; }`)
      .replace('#include <common>', '#include <common>\nuniform float uFCam;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec2 vImpB;\nvarying float vImpW;\nvarying float vImpH;\nvarying float vImpF;')
    .replace('#include <map_fragment>', `${clip > 0 ? `if (vImpH < ${clip.toFixed(3)}) discard;` : ''}
    ${fade ? 'if (vImpF < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vImpF) discard;' : ''}
    #ifdef USE_MAP
      vec4 impSa = texture2D(map, vMapUv), impSb = texture2D(map, vImpB);
      float impAl = mix(impSa.a, impSb.a, vImpW);
      vec3 impRgb = (impSa.rgb * impSa.a * (1.0 - vImpW) + impSb.rgb * impSb.a * vImpW) / max(impAl, 1e-3);
      diffuseColor *= vec4(impRgb, impAl);
    #endif`);
}


// a mono offscreen pass inside a headset session (XR repair, 2026-11-29; note_by: claude). With renderer.xr.enabled and a
// session presenting, r160's render() swaps whatever camera it is given for the XR camera, after xr.updateCamera(camera):
// a FullScreenQuad's orthographic camera (near 0, far 1) then became the session's depthNear / depthFar for the next frame
// (session.updateRenderState), the head's pose was copied into the quad's shared camera, and the quad was drawn twice, once
// per eye viewport, into its own small target. Here XR is off for the pass, and the renderer's target (the eye's framebuffer
// in a session), cube face, mip level, viewport, scissor, clear colour and autoClear are put back afterwards, even after a
// throw. The default viewport / scissor first, the target last: setViewport() writes straight to GL in r160, and
// setRenderTarget() recomputes the viewport the restored target uses
export function monoPass(r, fn) {
  const xr = r.xr, xrWas = xr.enabled;
  const rt = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  const vp = r.getViewport(new THREE.Vector4()), sc = r.getScissor(new THREE.Vector4()), scOn = r.getScissorTest();
  const auto = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha();
  xr.enabled = false;
  try { return fn(); } finally {
    xr.enabled = xrWas;
    r.autoClear = auto; r.setClearColor(cc, ca);
    r.setViewport(vp); r.setScissor(sc); r.setScissorTest(scOn);
    r.setRenderTarget(rt, face, mip);
  }
}

// sun rays: light streaming from the sun through gaps in the clouds and the leaves. A radial gather towards the sun's
// screen position over the SKY pixels only (depth at the far plane: walls and alpha-tested leaves block it), added to
// the linear HDR frame before bloom and tone mapping. Off indoors and when the sun is well off screen.
// the exposure meter (review of 2026-11-15): every few frames the scene's linear HDR frame, before exposure, is reduced
// to a 32 x 18 grid of log2 luminance (16 taps a cell) and read back; Atmosphere.update() turns it into an exposure.
// Needs no swap and draws nothing on screen. Costs one tiny draw and a 2.3 KB readback every `every` frames.
class MeterPass extends Pass {
  constructor(every = 6) {
    super();
    this.needsSwap = false; this.every = every; this.n = 0;
    this.rt = new THREE.WebGLRenderTarget(32, 18, { type: THREE.FloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.buf = new Float32Array(32 * 18 * 4);
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main() {
          vec2 cell = vec2(1.0 / 32.0, 1.0 / 18.0); float acc = 0.0;
          for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) {
            vec2 uv = vUv + (vec2(float(i), float(j)) - 1.5) * cell * 0.25;
            vec3 c = texture2D(tDiffuse, uv).rgb;
            acc += log2(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
          }
          gl_FragColor = vec4(acc / 16.0, 0.0, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    }));
    this.logLum = null;
  }
  render(renderer, writeBuffer, readBuffer) {
    if (this.n++ % this.every) return;
    const prev = renderer.getRenderTarget();
    this.quad.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.rt); this.quad.render(renderer);
    renderer.readRenderTargetPixels(this.rt, 0, 0, 32, 18, this.buf);
    renderer.setRenderTarget(prev);
    let acc = 0, w = 0;                        // centre-weighted: what the eye looks at counts most
    for (let y = 0; y < 18; y++) for (let x = 0; x < 32; x++) {
      const dx = (x + 0.5) / 32 - 0.5, dy = (y + 0.5) / 18 - 0.5, wk = Math.exp(-(dx * dx + dy * dy) / 0.08);
      acc += this.buf[(y * 32 + x) * 4] * wk; w += wk;
    }
    this.logLum = acc / w;
  }
}

class SunRaysPass extends ShaderPass {
  constructor(c = {}) {
    super({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uOn: { value: 0 },
        uStrength: { value: c.strength ?? 0.9 }, uDecay: { value: c.decay ?? 0.965 }, uDensity: { value: c.density ?? 0.85 },
        uThresh: { value: c.threshold ?? 0.35 }, uTint: { value: new THREE.Color(...(c.tint || [1, 0.86, 0.62])) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform vec2 uSun; uniform float uOn, uStrength, uDecay, uDensity, uThresh; uniform vec3 uTint;
        varying vec2 vUv;
        void main() {
          vec4 base = texture2D(tDiffuse, vUv);
          // sanitise before bloom (2026-11-15, portfolio capture): a non-finite or huge texel (a half-float overflow is
          // Inf) was spread by the bloom's blur into a large black band over outdoor views. Bad texels go to black, the
          // rest is capped at 64 (far above any lit surface after exposure), so normal highlights are unchanged
          vec3 bc = base.rgb;
          if (!(bc.r >= 0.0 && bc.r < 1e4) || !(bc.g >= 0.0 && bc.g < 1e4) || !(bc.b >= 0.0 && bc.b < 1e4)) bc = vec3(0.0);
          base.rgb = min(bc, vec3(64.0));
          if (uOn < 0.002) { gl_FragColor = base; return; }
          vec2 delta = (vUv - uSun) * uDensity / 40.0; vec2 uv = vUv; float w = 1.0; vec3 acc = vec3(0.0);
          for (int i = 0; i < 40; i++) {
            uv -= delta;
            if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
            float sky = step(0.99999, texture2D(tDepth, uv).x);
            vec3 c = texture2D(tDiffuse, uv).rgb;
            if (!(c.r >= 0.0 && c.r < 1e4) || !(c.g >= 0.0 && c.g < 1e4) || !(c.b >= 0.0 && c.b < 1e4)) c = vec3(0.0);
            acc += uTint * max(dot(c, vec3(0.2126, 0.7152, 0.0722)) - uThresh, 0.0) * sky * w;
            w *= uDecay;
          }
          gl_FragColor = vec4(base.rgb + acc * uStrength * uOn / 40.0, base.a);
        }`,
    });
    this.needsSwap = true;
  }

  update(camera, sunTo, indoor) {
    const p = camera.position.clone().addScaledVector(sunTo, 400).project(camera);
    const front = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).dot(sunTo);
    this.uniforms.uSun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    const off = Math.max(Math.abs(p.x), Math.abs(p.y));                  // 1 = the frame's edge
    this.uniforms.uOn.value = THREE.MathUtils.clamp((front - 0.05) / 0.3, 0, 1) * THREE.MathUtils.clamp(2.2 - off, 0, 1) * (1 - indoor);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    this.uniforms.tDepth.value = this.getDepth?.() || readBuffer.depthTexture;   // the scene pass's depth (other passes run first)
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
  }
}

export class Atmosphere {
  static async create(opts) { const a = new Atmosphere(opts); await a.init(); if (typeof window !== 'undefined') window.__atmo = a; return a; }   // __atmo: test captures (cloudTime)

  constructor({ renderer, scene, camera, env, baseUrl, config = {}, problems = null, sunLight = null, hemiLight = null }) {
    Object.assign(this, { renderer, scene, camera, env, baseUrl, problems, sunLight, hemiLight });
    this.cfg = merge(DEFAULTS, config);
    this.shared = { uTime: { value: 0 }, uWind: { value: new THREE.Vector2(this.cfg.wind.strength, this.cfg.wind.speed) } };
    this.indoor = 0; this.indoorTarget = 0; this.frame = 0; this.quality = 1;
    this.roofs = []; this.shafts = []; this.time = 0;
    // the surfaces' specular part (SPEC_GLSL): up to 4 room probes (scene file atmosphere.probes.rooms: { name, at }) and
    // the outdoor one (probes.outdoor.at, else the start view); off (uSpecOn 0) until they are captured. ?spec=0 to compare
    const pc = this.cfg.probes || {};
    this.probeRooms = (pc.rooms || []).slice(0, 4);
    this.a2cCutU = { value: 0.02 };   // the chain-link's colour-pass cut (A2C_SOFT); 0.5 while the probes are captured
    this.specU = { uSpecOn: { value: 0 }, uPrbOut: { value: null }, uPrb0: { value: null }, uPrb1: { value: null }, uPrb2: { value: null }, uPrb3: { value: null },
      uPrbAB: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -1, 0, -1)) }, uPrbY: { value: [0, 1, 2, 3].map(() => new THREE.Vector2(0, -1)) },
      uPrbP: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, uPrbMean: { value: [0, 1, 2, 3].map(() => new THREE.Vector3(1, 1, 1)) },
      uPrbOutMean: { value: new THREE.Vector3(1, 1, 1) } };
    this.specOff = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('spec') === '0') || pc.off === true;
    this.leafFloorOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('leaffloor') !== '0';   // the hero leaves' floor
    this.atlasCutOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('atlascut') !== '0';   // atlas_cutout (?atlascut=0: as baked)
    this.treeGradeOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('treegrade') !== '0';   // tree_grade (?treegrade=0: the cards as baked)
    this.shrubGradeOn = typeof location === 'undefined' || new URLSearchParams(location.search).get('shrubgrade') !== '0';   // shrub_grade (?shrubgrade=0)
    // scope (2026-11-19): the surface work (specular part, probes, anisotropic base maps) runs where the scene file
    // declares atmosphere.probes: the Lady Ho Tung pages; Shek Tsai Leng and the rest render as before
    this.surfaceOn = !!this.cfg.probes;
    this.probesDone = !this.surfaceOn; this.probeWait = 0;
    this.specDbg = typeof location !== 'undefined' ? +(new URLSearchParams(location.search).get('specdbg') || 0) : 0;
    // URL switches for comparing (overnight 2026-11-13): ?cloudvar=0 = the old all-or-nothing shade, ?shafts=0 = no canopy shafts
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
    this.glitterOff = q.get('glitter') === '0';   // ?glitter=0: the ground outside the fences as the aerial photo only (A/B)
    this.gphotoOff = q.get('gphoto') === '0';   // ?gphoto=0: the lawn's ground from the albedo atlas, as before 2026-11-24 (A/B)
    // ground detail (2026-11-25, Shek Tsai Leng's lane read blurry at eye level: its baked albedo atlas is a few cm a texel):
    // a tiling high-passed detail tile multiplied into the baked colour near the eye (luminance only, so the bake's colour
    // and its blotches stay), and its normal map tilting the bake's sun part (as relief:) on level ground, both fading out by
    // far_m. Scene file atmosphere.ground_detail { near_m, far_m, sets: [{ match (material name part), detail, normal,
    // tile_m, amp, relief }] }; tiles from tools/make_stl_ground_detail.py. Analogue. No bake. ?detail=0 to compare
    const gdc = this.cfg.ground_detail;
    this.gdOn = !!gdc && gdc.off !== true && q.get('detail') !== '0' && Array.isArray(gdc.sets) && gdc.sets.length > 0;
    this.personLightOn = q.get('plight') !== '0';   // ?plight=0: the people lit by the camera's indoor measure, as before 2026-11-24 (A/B)
    this.cloudVarOff = q.get('cloudvar') === '0'; this.forestOff = q.get('shafts') === '0';
    const tr = this.cfg.terrain || {};
    this.terrainGain = q.has('tgain') ? +q.get('tgain') : (tr.gain ?? 1);
    const tLift = q.has('tlift') ? +q.get('tlift') : (tr.lift ?? 0), tt = tr.lift_tint || [0.55, 0.45, 0.32];
    this.liftU = { uLift: { value: new THREE.Vector4(tt[0], tt[1], tt[2], tLift) } };
    const wf = this.cfg.wall_floor || {};
    const wIrr = q.has('wfloor') ? +q.get('wfloor') : (wf.irr ?? 0);
    const rects = (l, n) => Array.from({ length: n }, (_, i) => l?.[i] ? new THREE.Vector4(...l[i]) : new THREE.Vector4(0, -1, 0, -1));
    this.wallFloorU = { uWF: { value: new THREE.Vector4(...(wf.frame || [0, 0, 1, 0])) }, uWFIrr: { value: new THREE.Vector2(wIrr, wf.top_y ?? 19.6) },
      uWFIn: { value: rects(wf.interiors, 4) }, uWFOpen: { value: rects(wf.open, 4) },
      // a higher floor under roofed open air (wall_floor.cover: { irr, rects }): the 1982 bake left the south verandah's back
      // wall near black (~0 irradiance; the author, 2026-11-17: "the one wall still black") until a re-bake fixes it
      uWFCover: { value: rects(wf.cover?.rects, 4) }, uWFCoverIrr: { value: q.has('wcover') ? +q.get('wcover') : (wf.cover?.irr ?? 0) } };
    this.planFrame = wf.frame || [0, 0, 1, 0]; this.coverRects = this.cfg.outdoor_cover || [];
    const gStops = q.has('glimpse') ? +q.get('glimpse') : (wf.glimpse_stops ?? 0);
    this.glimpseStops = gStops; this.wallFloorU.uGlimpse = { value: Math.pow(2, gStops) };
    // daylight on what stands in an outside wall's thickness and just inside it (2026-11-24, the author: "the south side
    // doors and windows on both buildings still look black"): the interiors' rectangles start 8 cm inside the outer wall
    // faces, and a door leaf, a fanlight's bars, the inner half of a frame and an inward-opened leaf sit a few centimetres
    // past that line. They counted as indoors: none of the floor the wall beside them gets (0.08, 0.2 under a verandah),
    // so 15-60x darker than it, black at the outdoor exposure. Seen from outdoors, a surface up to spill_m[1] inside an
    // outside wall that faces out or stands side on takes that floor (whole to spill_m[0], the wall's thickness, fading
    // to nothing at spill_m[1]); faces turned to the room do not, and nothing does once the player is in a room.
    // An upright face side on takes the deeper spill_m[2..3] (default 1.0, 1.4; 2026-11-26, the author: the entrance door
    // "appears two toned?": an inward-opened leaf ran across the first fade, lifted at its hinge end only).
    // wall_floor.spill_m: [whole to, none from, side on whole to, side on none from]; ?wspill=0 to compare. Analogue, as the floor is
    const sp = wf.spill_m || [0.25, 0.7];
    this.spillOn = q.get('wspill') !== '0' && wIrr > 0;
    this.wallFloorU.uWFSpill = { value: this.spillOn ? 1 : 0 };
    this.wallFloorU.uWFBand = { value: new THREE.Vector4(sp[0], sp[1], sp[2] ?? 1.0, sp[3] ?? 1.4) };
    this.wallFloorOn = wIrr > 0 || gStops > 0;
    const gr = this.cfg.grain || {};
    const gAmp = q.has('grain') ? +q.get('grain') : (gr.amp ?? 0);
    this.grainU = { uGrain: { value: new THREE.Vector4(gAmp, gr.scale_m || 0.9, gr.near_m ?? 4, gr.far_m ?? 38) }, uGrainTex: { value: gAmp > 0 ? grainTexture() : null } };
    // fine grain on a baked-colour surface (2026-11-21, the author's screenshot: the 1982 forecourt 'not sharp'): its colour
    // is a share of its group's 2048 albedo atlas (the 40 m forecourt: ~15 px a metre, 6-7 cm a texel; the dirt road beside
    // it is a tiling photo at 512 px a metre). The terrain's grain tile, multiplied in near the eye on the materials whose
    // name holds surface_grain.match; the baked colour and light stay. Analogue. No bake needed. ?sgrain=0 to compare
    const sg = this.cfg.surface_grain || {};
    const sgQ = q.has('sgrain') ? q.get('sgrain').split(',').map(Number) : [];   // ?sgrain=amp[,scale_m]
    const sgAmp = sgQ[0] ?? sg.amp ?? 0;
    this.sgMatch = sgAmp > 0 && sg.match ? sg.match : null;
    this.sgU = { uSGrain: { value: new THREE.Vector4(sgAmp, sgQ[1] || sg.scale_m || 0.5, sg.near_m ?? 3, sg.far_m ?? 30) },
      uSGrainTex: { value: this.sgMatch ? (this.grainU.uGrainTex.value || grainTexture()) : null } };
    this.shaftSets = {};
  }

  // ---- each card's light from its own place (scene file atmosphere.card_light { file, t }; tools/blender/card_place_light.py;
  // 2026-11-29, the author: "do the fix for the light spot"; note_by: claude). A card's atlas is rendered from its plant alone in
  // open sun and sky; the file holds, per plant, how much of the sun and of the sky reach its crown in the real scene (rays
  // against the scene as the bake saw it, the plant's own instance passed through), at 0.25 / 0.55 / 0.85 of its height,
  // for leaf transmittances t_set, and per species the sun's share w of the atlas light (per channel). Here each card gets
  // L = w * sun + (1 - w) * sky (per channel, at t, linear between the file's t values) at the three heights, as vertex
  // attributes; the shader multiplies the card's colour by it, by height. A card it lights takes no impostor_shade (the same
  // shade, guessed from the ground); tree_grade / shrub_grade only with card_light.with_grades (their crown terms; gain x
  // grade_gain). ?cardlight=0: off (the grades as before); ?cardt=, ?cardgs= try other values. Analogue
  async loadCardLight() {
    const CL = this.cfg.card_light;
    this.cardLight = null;
    if (!CL || CL.off === true || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('cardlight') === '0')) return;
    try {
      const d = await fetch(new URL('../../' + CL.file, import.meta.url).href, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
      const tq = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cardt') : null;   // ?cardt= tries another t
      const T = d.t_set, t = THREE.MathUtils.clamp(tq !== null && tq !== '' ? +tq : (CL.t ?? 0.5), T[0], T[T.length - 1]);
      const lerpAt = (tt) => { tt = THREE.MathUtils.clamp(tt, T[0], T[T.length - 1]); let i1 = T.findIndex((x) => x >= tt); if (i1 <= 0) i1 = Math.max(1, i1);
        const i0 = i1 - 1, f = (tt - T[i0]) / Math.max(1e-6, T[i1] - T[i0]); return (arr, h) => arr[i0][h] * (1 - f) + arr[i1][h] * f; };
      // small plants (card_light.small { below_m, t }; 2026-11-30, the author: the planter pots at Shek Tsai Leng's start "coming
      // out black"; note_by: claude): the 29 Nov fit sampled only plants 1 m or taller; checked in Cycles the same way
      // (card_light_check.py --names / --min-h, work/checks/2026-11-30/card_light_pots/), plants under 1 m fit t 0.5 best
      // (the start's 11 pots 0.72x of Cycles at t 0, 0.89x at t 0.5; 16 small plants over the scene 0.61x / 0.86x)
      const at = lerpAt(t), SM = CL.small, atSmall = SM ? lerpAt(tq !== null && tq !== '' ? +tq : SM.t) : at;
      const ws = Object.values(d.species).map((v) => v.w).filter(Boolean);
      const wMean = ws.length ? [0, 1, 2].map((c) => ws.reduce((a, w) => a + w[c], 0) / ws.length) : [0.6, 0.6, 0.6];
      const fl = CL.floor ?? 0;   // the light that bounces in where no sun or sky reaches (the rays count neither)
      const by = new Map();
      for (const [name, v] of Object.entries(d.species)) {
        const w = v.w || wMean;
        by.set(name, v.cards.map(([x, z, y0, h, sun, sky]) => { const sm = SM && h < SM.below_m, A = sm ? atSmall : at, f0 = sm && SM.floor != null ? SM.floor : fl; return { x, z, y0, h,
          L: [0, 1, 2].map((hh) => [0, 1, 2].map((c) => Math.max(f0, w[c] * A(sun, hh) + (1 - w[c]) * A(sky, hh)))) }; }));
      }
      const gq = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('cardgs') : null;   // ?cardgs= tries another grade gain scale
      this.cardLight = { by, t, floor: fl, withGrades: CL.with_grades === true, gradeGain: gq !== null && gq !== '' ? +gq : (CL.grade_gain ?? 1), file: CL.file, meta: d.meta, matched: 0, unmatched: 0, meshes: 0, strength: CL.strength ?? 1 };
    } catch (e) { this.problems?.warn(`card_light ${CL.file}: ${e.message || e} (the cards keep their grades)`); }
  }
  // the light attributes of one card mesh (after impostorAttrs: impC per vertex), matched by species (the mesh name) and the
  // card's centre (x, z within 2 cm). Returns true when the mesh has them
  cardLightAttrs(o, g) {
    const CL = this.cardLight, list = CL?.by.get(o.name) || CL?.by.get(o.name.replace(/[._]\d+$/, ''));   // (exact first: limbed trees' names end in digits)
    if (!list || !g.attributes.impC) return false;
    const C = g.attributes.impC, n = C.count, A = [0, 1, 2].map(() => new Float32Array(n * 3)), Y = new Float32Array(n * 2);
    const v = new THREE.Vector3(); o.updateMatrixWorld(true);
    const grid = new Map(), key = (x, z) => `${Math.round(x * 20)},${Math.round(z * 20)}`;   // 5 cm cells
    for (const e of list) { const k = key(e.x, e.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(e); }
    const seen = new Map();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(C, i).applyMatrix4(o.matrixWorld);
      const ck = `${v.x.toFixed(3)},${v.z.toFixed(3)}`;
      let e = seen.get(ck);
      if (e === undefined) {
        e = null; let best = 0.02;
        const gx = Math.round(v.x * 20), gz = Math.round(v.z * 20);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const q of grid.get(`${gx + dx},${gz + dz}`) || []) {
          const dd = Math.hypot(q.x - v.x, q.z - v.z); if (dd <= best) { best = dd; e = q; } }
        seen.set(ck, e);
        if (e) CL.matched++; else CL.unmatched++;
      }
      for (let hh = 0; hh < 3; hh++) A[hh].set(e ? e.L[hh] : [1, 1, 1], i * 3);
      Y.set(e ? [e.y0, e.h] : [0, 1e6], i * 2);
    }
    g.setAttribute('impL0', new THREE.BufferAttribute(A[0], 3)); g.setAttribute('impL1', new THREE.BufferAttribute(A[1], 3));
    g.setAttribute('impL2', new THREE.BufferAttribute(A[2], 3)); g.setAttribute('impLY', new THREE.BufferAttribute(Y, 2));
    CL.meshes++;
    return true;
  }

  async init() {
    const L = new THREE.TextureLoader();
    await this.loadCardLight();
    const light = await fetch(new URL('scene_light.json', this.baseUrl), { cache: 'no-cache' }).then(r => r.json());
    this.light = light;
    this.enc = light.encode || 0.42; this.lmLog = light.lm_log || [14, -10];
    if (light.exposure_ev && !this.cfg._exposureFromYaml) this.cfg.exposure_ev = { ...light.exposure_ev, ...(this.cfg.exposure_ev || {}) };
    this.setupClouds();
    // the present's optional tree: its shadow mask, applied by setTreeShadow(true) when the tree was planted
    for (const [nm, tm] of Object.entries(light.tree_masks || {})) {
      try {
        const t = await loadTex(L, new URL(tm.map, this.baseUrl).href, false);
        this.cloudU.uTreeMask.value = t; this.cloudU.uTreeBox.value.set(tm.x0, tm.south_z, tm.size_m, tm.y_max);
        this.treeMask = { name: nm, flag: tm.flag };
      } catch (e) { this.problems?.warn(`tree mask ${tm.map}: ${e.message || e}`); }
      break;   // one optional tree for now
    }
    // contact shadows of things that can move or go (scene_light.json shadow_masks; Shek Tsai Leng: the vehicles, the
    // crate, the vats of state a): one mask each, baked alone like the tree's and laid on the same two places (smLit beside
    // treeLit). Up to 6; ON at load (the bake has every one of them standing where the scene opens), the scene code turns
    // one off with setShadowMask(name, false) when its on_while stops holding. A scene with none pays nothing: smLit is 1
    this.shadowMasks = {}; this.smU = {}; let smDecl = '', smBody = '';
    for (const [nm, sm] of Object.entries(light.shadow_masks || {}).slice(0, 6)) {
      try {
        const t = await loadTex(L, new URL(sm.map, this.baseUrl).href, false);
        const i = Object.keys(this.shadowMasks).length;
        this.smU[`uSM${i}`] = { value: t }; this.smU[`uSMBox${i}`] = { value: new THREE.Vector4(sm.x0, sm.south_z, sm.size_m, sm.y_max) };
        this.smU[`uSMOn${i}`] = { value: 1 };
        smDecl += `uniform sampler2D uSM${i}; uniform vec4 uSMBox${i}; uniform float uSMOn${i};\n`;
        smBody += `  l *= smOne(uSM${i}, uSMBox${i}, uSMOn${i}, p);\n`;
        this.shadowMasks[nm] = { slot: i, nodes: sm.nodes || [], on_while: sm.on_while || null };
      } catch (e) { this.problems?.warn(`shadow mask ${sm.map}: ${e.message || e}`); }
    }
    this.smGlsl = smBody ? `${smDecl}float smOne(sampler2D t, vec4 b, float on, vec3 p) {
  if (on < 0.5 || p.y > b.w) return 1.0;
  vec2 uv = vec2((p.x - b.x) / b.z, 1.0 - (b.y - p.z) / b.z);
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return 1.0;
  return texture2D(t, uv).r;
}
float smLit(vec3 p) {\n  float l = 1.0;\n${smBody}  return l;\n}\n` : 'float smLit(vec3 p) { return 1.0; }\n';
    const lmCache = new Map();
    const lm = (p) => { if (!lmCache.has(p)) lmCache.set(p, loadTex(L, new URL(p, this.baseUrl).href, false)); return lmCache.get(p); };   // log-encoded data, no sRGB
    const jobs = [];
    const counts = { lightmapped: 0, combined: 0, vertex: 0, impostor: 0, glass: 0 };
    // the sky first: clear glass reflects it
    this.skyTex = light.sky ? await loadTex(L, new URL(light.sky, this.baseUrl).href) : null;
    if (this.skyTex) this.skyTex.flipY = true;
    let skyEnv = null;
    if (this.skyTex) { skyEnv = this.skyTex.clone(); skyEnv.mapping = THREE.EquirectangularReflectionMapping; skyEnv.needsUpdate = true; }
    this.env.scene.traverse((o) => {
      if (!o.isMesh) return;
      // glTF puts a multi-material object's extras on its node, and its meshes become children: read either
      const own = o.userData || {}, par = o.parent?.userData || {};
      const ud = (own.baked || own.impostor) ? own : (par.baked || par.impostor) ? par : own;
      const mats = [].concat(o.material);
      const conv = (fn) => { const out = mats.map(fn); o.material = Array.isArray(o.material) ? out : out[0]; };
      if (ud.baked === 'lightmap') {
        counts.lightmapped++;
        if (/^bk_lht_/.test(o.name) || /^bk_lht_/.test(o.parent?.name || '')) this.roofs.push(o);
        const sunJob = ud.sun_map ? lm(ud.sun_map).catch((e) => { this.problems?.warn(`sun map ${ud.sun_map}: ${e.message || e}`); return null; }) : Promise.resolve(null);
        if (ud.sun_map) counts.sunmaps = (counts.sunmaps || 0) + 1;
        // the group's roughness atlas (prompt_f_bake.py --stage rough: Cycles' roughness of every face, nodes and all)
        const roughJob = ud.rough_map ? lm(ud.rough_map).catch((e) => { this.problems?.warn(`roughness atlas ${ud.rough_map}: ${e.message || e}`); return null; }) : Promise.resolve(null);
        jobs.push(Promise.all([lm(ud.lightmap), sunJob, roughJob]).then(([tex, sunT, roughT]) => {
          tex.channel = 1; if (sunT) sunT.channel = 1; if (roughT) roughT.channel = 1;
          conv((m) => {
            // the present eco pond's water (export key ~water, 2026-11-19): its diffuse bake is near black (the light times its
            // 0.02 albedo), so it takes the game's own water (makeWater) instead of the lightmap
            if (/~water$/.test(m.name)) { counts.water = (counts.water || 0) + 1; return this.makeWater(); }
            if (/glass/i.test(m.name)) {   // obscure (textured) glass glows pale; clear glass reflects the sky
              counts.glass++;
              if (/obscure/i.test(m.name)) {   // unlit, so its colour is set each frame from the exposure (update): grey glass
                // with a little sky outdoors, a pale glow from inside (the author, 2026-11-17: a fixed 0.55 read as white panes)
                const om = new THREE.MeshBasicMaterial({ name: m.name, color: new THREE.Color(0.55, 0.6, 0.55), envMap: skyEnv, combine: THREE.MixOperation,
                  reflectivity: 0.05, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
                (this.obscureMats ||= []).push(om);
                return om;
              }
              // a scene's windows may take their own pane (scene file atmosphere.glass: [{ match, opacity, reflectivity, colour }],
              // the first whose match is in the material's name; 2026-12-04, the author on Shek Tsai Leng: "very reflective,
              // showing the opposite building": 18 % opaque, the pane showed the LandsD shell's far wall from inside and the
              // sky's clouds at 0.3; a lived-in window reads darker and duller). Defaults as before. note_by: claude
              const glassOff = typeof location !== 'undefined' && new URLSearchParams(location.search).get('glass') === '0';   // (?glass=0: as before, to compare)
              const GC = glassOff ? {} : [].concat(this.cfg.glass || []).find((g) => g?.match && m.name.includes(g.match)) || {};
              const gm = new THREE.MeshBasicMaterial({ name: m.name, color: GC.colour ? new THREE.Color(...GC.colour) : 0x0c1212, envMap: skyEnv, combine: THREE.MixOperation,
                reflectivity: GC.reflectivity ?? 0.3, transparent: true, opacity: GC.opacity ?? 0.18, depthWrite: false, side: THREE.DoubleSide });   // see through to the outside
              gm.userData.refl = GC.reflectivity ?? 0.3;
              (this.glassMats ||= []).push(gm);   // its sky reflection follows the exposure (update)
              return gm;
            }
            // a colour atlas that lost its cut-out in the bake gets it back (atlasCutout above; scene file atmosphere.atlas_cutout)
            // (not where the export already carries the alpha: the cut-out atlas of prompt_f_bake.CUTOUT_ATLAS, 2026-11-28, ships transparent)
            const AC = this.cfg.atlas_cutout, cut = AC?.match && this.atlasCutOn && m.map && !m.transparent && !(m.alphaTest > 0) && new RegExp(AC.match).test(m.name) ? atlasCutout(m.map, AC.threshold, AC.spread) : null;
            if (cut) counts.cutout = (counts.cutout || 0) + 1;
            const nm = new THREE.MeshBasicMaterial({ name: m.name, map: cut || m.map, color: 0xffffff, lightMap: tex,
              alphaTest: cut ? 0.5 : m.alphaTest || (m.map && m.transparent ? 0.5 : 0), side: THREE.DoubleSide });   // Blender shows both sides
            // (r27, 2026-12-08; note_by: claude) the glTF material's own textures, listed (references only: the drawing is unchanged). Its
            // normal and other maps live on only inside this material's shader closure (uNrm ...), which nothing else can see: the
            // headset page, once xr.js xrLite has replaced this material for good, releases what only it used (test_scene.js xrEarly)
            nm.userData.srcTex = Object.values(m).filter((v) => v?.isTexture);
            // a surface's albedo lifted where the export drew it near black (scene file atmosphere.surface_lift: [{ match, box:
            // [x0, z0, x1, z1] (world, metres), gain, metal }], the first rule whose match is in the material's name and whose
            // box holds the mesh's centre; 2026-12-10, the author: "present gardens soy vats read black in the courtyard of the
            // bungalow": the vats' glaze exported at albedo ~0.07 (sRGB) and 40 % metal, so the runtime took 40 % of that
            // diffuse away again). The colour multiplies the albedo (the baked light is kept; the headset's copy keeps it,
            // xr.js xrLite); metal, if given, replaces the export's. Analogue. ?slift=0 to compare. note_by: claude
            const SLr = this.surfaceLiftRule(o, m);
            if (SLr) { nm.color.setScalar(SLr.gain ?? 1); counts.surface_lift = (counts.surface_lift || 0) + 1; }
            // fine cut-out mesh (2026-11-19, the author's screenshot: horizontal bands behind the present garden): the
            // chain-link's 0.5 alpha cut aliased into bands where its wires fall under a pixel (grazing, a few metres off);
            // alpha to coverage (the frame's MSAA) turns the cut into partial coverage. Depth and the cut stay as they were
            if (this.surfaceOn && nm.alphaTest > 0 && /chainlink|netting|expanded_metal|mesh_fence/i.test(m.name)) { nm.alphaToCoverage = true; counts.a2c = (counts.a2c || 0) + 1; }
            // the present chain-link (2026-11-19, the author's screenshots: horizontal green/black bands in the garden): its
            // exported UVs ran along Blender X on every panel (make_scene_lhtwc_present.metric_uv read the normals of new bmesh
            // faces before they were computed), so on the east run (north-south) the 5 cm diamonds were stretched ~66x along the
            // fence into horizontal lines. u is set here from the panel's own direction (1 tile a metre, as v). And r160 defines
            // OPAQUE for a NormalBlending material (alpha forced to 1, alphaToCoverage inert): NoBlending keeps the texture's
            // alpha as the MSAA coverage; the colour pass cuts at uA2CCut (0.02; 0.5 in the single-sample probe capture), while
            // alphaTest stays 0.5 for the shadow pass (three copies it to the depth material). work/task_2026-11-19_present_stripes
            if (this.surfaceOn && /present_chainlink/i.test(m.name) && nm.alphaToCoverage) {
              chainUV(o); nm.blending = THREE.NoBlending; nm.userData.a2cSoft = true; counts.chainlink = (counts.chainlink || 0) + 1;
            }
            // the base map sampled anisotropically (2026-11-19, the author: the present herringbone and the 1982 floor
            // smeared): GLTFLoader leaves anisotropy 1, so paving seen at a low angle took a coarse mip level. The
            // exported image held the detail (herringbone 1024 px a 1.8 m tile); 8 as the lightmaps (loadTex)
            if (this.surfaceOn && m.map && m.map.anisotropy < 8) { m.map.anisotropy = 8; m.map.needsUpdate = true; }
            // the lightmap holds (log2(irradiance) - b) / a: decode, instead of three's linear lightmap / pi. The sun map
            // (same encoding) is the sun's part of it: dimmed where a cloud's shadow falls. Without one (an older export) the
            // light above stand_in_irr counts as sun.
            const [a, b] = ud.lm_log || this.lmLog;
            const A = a.toFixed(3), B = b.toFixed(3);
            nm.userData.sunMap = sunT; nm.userData.sunStandIn = this.cfg.clouds.stand_in_irr;
            nm.defines = nm.userData.a2cSoft ? { A2C_SOFT: '' } : {};   // (A2C_SOFT: the present chain-link, above)
            if (sunT) nm.defines.SUN_MAP = '';
            // relief (2026-11-18, the author: the gravel and the farm beds 'dont seem realistic'): a material shipped with its
            // normal map (a CC0 set's: pebbles, brick, bed soil and boards) tilts the sun's part of the baked light per pixel
            // by the mapped normal against the face's own, and darkens the sky's part a little on tilted facets; a slow
            // world-space variation (+-relief.macro) breaks the tile's repeat. scene file atmosphere.relief: { strength, macro }
            const rel = this.cfg.relief || {}, nrm = m.normalMap && rel.off !== true ? m.normalMap : null;
            if (nrm) { nm.defines.RELIEF = ''; counts.relief = (counts.relief || 0) + 1; }
            // per material (2026-11-20, the author: the present gravel 'still seem flat'): atmosphere.relief.by
            // { <name part>: { strength, cavity } }. cavity darkens the whole light where the mapped normal tilts off the
            // face's (a pebble's flank, the gaps between stones), so the relief also reads in shade, where there is no sun
            // to tilt; 0 = as before
            const relBy = Object.entries(rel.by || {}).find(([k]) => m.name.includes(k))?.[1] || {};
            // pebbles with depth (2026-11-26, the author: "make the gravel more realistic as if actual pebbles with depth and
            // surface"): relief.by.<name>.pom { texture, depth_uv, steps, near_m, far_m } marches the view ray into the set's own
            // height map (parallax occlusion: the stones stand up and hide what is behind them as the view moves) and darkens
            // the gaps between them; the colour, the normal and the relief follow the found point. Up close only (it fades out
            // by far_m). No bake: the height map ships beside the game's textures
            const pom = nrm && relBy.pom && new URLSearchParams(location.search).get('pom') !== '0' ? relBy.pom : null;   // ?pom=0 to compare
            if (pom) { nm.defines.POM = ''; counts.pom = (counts.pom || 0) + 1; if (pom.albedo) nm.defines.POM_ALB = ''; if (pom.normal) nm.defines.POM_NRM = ''; }
            // the paddy ring (2026-11-20, the author: "the original with mud was better, i just wanted a little bit more water
            // puddles like the reference image. now it reads as water"): its export carries one roughness (0.05, the water's)
            // and a pale albedo for the whole ring, so it drew as a sheet of sky. atmosphere.puddles draws its colour and
            // roughness here instead: wet mud (make_scene_lhtwc_present.mud_mat's colour) with puddles in a world-space
            // noise; only the puddles are glossy. The baked light is kept. No bake needed
            const pud = this.cfg.puddles && !this.cfg.puddles.off && m.name.includes(this.cfg.puddles.match) ? this.cfg.puddles : null;
            if (pud) { nm.defines.PUDDLE = ''; counts.puddles = (counts.puddles || 0) + 1; }
            // the lawn's ground from the author's own photograph at its full sharpness (ground_photo, 2026-11-24, the author's
            // screenshots: "these black looking areas"). The lawn's material IS that photo (IMG_5512, own-work), but the bake
            // resamples it into the group's shared albedo atlas at a few cm a texel, where blades and fallen leaves smear into
            // dark blobs. Drawn here from the photo itself by world position, as the scene file's material does (two scales
            // blended by a slow noise, its saturation and value), so its mean stays the baked one and the grass cards' tint
            // still matches; a small floor keeps its gaps off pure black. The baked light is kept. No bake. ?gphoto=0
            const gp = this.cfg.ground_photo, gpOn = !!gp && gp.off !== true && !this.gphotoOff && m.userData?.spec === 0 && m.name.includes(gp.match);
            if (gpOn) { nm.defines.GPHOTO = ''; counts.ground_photo = (counts.ground_photo || 0) + 1; }
            const sgr = !!this.sgMatch && m.name.includes(this.sgMatch);
            const gdS = this.gdOn ? this.cfg.ground_detail.sets.find((G) => G.match && m.name.includes(G.match)) : null;
            if (gdS) { nm.defines.GDETAIL = ''; counts.ground_detail = (counts.ground_detail || 0) + 1; }
            if (sgr) { nm.defines.SGRAIN = ''; counts.surface_grain = (counts.surface_grain || 0) + 1; }
            if (this.wallFloorOn) nm.defines.WFLOOR = '';
            // the surface's own response (2026-11-19): the export carries the source material's roughness (scalar, its own
            // roughness image, or the group's roughness atlas where nodes make it), metallic and F0 (extras f0). The
            // baked light stays the diffuse part; a specular part is added: GGX from the baked sun's part (so the bake's
            // shadows and the passing clouds hold) and the surroundings from the static probes (captureProbes)
            const rsrc = m.userData?.rough_src, roughA = rsrc === 'atlas' ? roughT : null, roughM = rsrc === 'map' ? m.roughnessMap : null;
            if (this.surfaceOn) { nm.defines.SPEC = ''; nm.defines.NPRB = this.probeRooms.length; nm.defines.SPDBG = this.specDbg; }
            if (!o.geometry?.attributes?.normal) nm.defines.SPN_FLAT = '';   // an export without normals (before 2026-11-19): the face's own
            if (roughA) nm.defines.ROUGH_ATLAS = ''; else if (roughM) nm.defines.ROUGH_MAP = '';
            const spU = { uRough: { value: m.roughness ?? 0.9 }, uMetal: { value: SLr?.metal ?? m.metalness ?? 0 }, uF0: { value: m.userData?.f0 ?? 0.04 },
              uRoughA: { value: roughA }, uRoughM: { value: roughM } };
            // the lawn's ground under the grass cards (a dark stand-in, albedo ~0.01) is ground cover, kept with the terrain:
            // no specular part (2026-11-19: the sun's grazing sheen showed it as grey patches between the cards)
            const skipRe = new RegExp(this.cfg.specular?.skip || 'lawn', 'i');
            if (m.userData?.spec === 0 || skipRe.test(o.name) || skipRe.test(o.parent?.name || '')) spU.uSpecOn = { value: 0 };   // (export extras spec 0: a lawn slot in another group)
            nm.userData.surface = { rough: spU.uRough.value, metal: spU.uMetal.value, f0: spU.uF0.value, src: roughA ? 'atlas' : roughM ? 'map' : 'scalar', spec: !spU.uSpecOn };
            counts.spec = counts.spec || {}; counts.spec[nm.userData.surface.src] = (counts.spec[nm.userData.surface.src] || 0) + 1;
            nm.onBeforeCompile = (sh) => {
              Object.assign(sh.uniforms, this.specU, spU);   // (a material's own uSpecOn 0 wins over the shared one)
              sh.uniforms.uA2CCut = this.a2cCutU;
              sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>',
                '#ifdef A2C_SOFT\n  if (diffuseColor.a < uA2CCut) discard;\n#else\n#include <alphatest_fragment>\n#endif')
                .replace('#include <common>', '#include <common>\n#ifdef A2C_SOFT\nuniform float uA2CCut;\n#endif');
              sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpN;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifndef SPN_FLAT\n  vSpN = normalize(mat3(modelMatrix) * normal);\n#endif');
              sh.fragmentShader = sh.fragmentShader.replace('vec3 outgoingLight = reflectedLight.indirectDiffuse;',
                'vec3 outgoingLight = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;');
              sh.uniforms.uSunMap = { value: sunT }; sh.uniforms.uStandIn = this.standInU;
              // the loader's normalScale as a vector: GLTFLoader negates its y on a mesh without tangents (glTF's v runs down
              // the image), and the frame below is three's getTangentFrame; .x for both lit the bumps from the wrong side
              // along v (checked against three's own normal mapping: work/checks/2026-11-18/relief_sign/)
              sh.uniforms.uNrm = { value: nrm }; sh.uniforms.uNrmScale = { value: nrm ? m.normalScale.clone() : new THREE.Vector2(1, 1) };
              sh.uniforms.uSunToR = { value: this.sunToward() };
              sh.uniforms.uRelief = { value: new THREE.Vector4(relBy.strength ?? rel.strength ?? 1.0, rel.macro ?? 0.12, relBy.cavity ?? 0, 0) };
              if (pom) {
                // its own pictures (height; optionally the colour and the normal that go with it, pom.albedo / pom.normal, so the
                // stones the ray finds are the stones drawn), unflipped as the glb's own textures are
                this._pomTex ||= {};
                const pomTex = (f, cs) => { if (!this._pomTex[f]) { const t = this._pomTex[f] = new THREE.TextureLoader().load(new URL('../assets/textures/' + f, import.meta.url).href);
                  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = cs; t.flipY = false; t.anisotropy = 8; } return this._pomTex[f]; };
                sh.uniforms.uPomH = { value: pomTex(pom.texture, THREE.NoColorSpace) };
                if (pom.albedo) sh.uniforms.uPomAlb = { value: pomTex(pom.albedo, THREE.SRGBColorSpace) };
                if (pom.normal) sh.uniforms.uPomNrm = { value: pomTex(pom.normal, THREE.NoColorSpace) };
                sh.uniforms.uPom = { value: new THREE.Vector4(pom.depth_uv ?? 0.018, pom.steps ?? 16, pom.near_m ?? 3, pom.far_m ?? 14) };
                sh.uniforms.uPomAO = { value: pom.ao ?? 0.45 };
              }
              if (pud) Object.assign(sh.uniforms, {
                uPudMud: { value: new THREE.Color(...(pud.mud || [0.12, 0.095, 0.062])) },        // linear albedo
                uPudK: { value: new THREE.Vector4(pud.level ?? 0.42, pud.edge ?? 0.05, pud.scale_m ?? 1.6, pud.wet_dark ?? 0.55) },
                uPudR: { value: new THREE.Vector2(pud.rough_mud ?? 0.7, pud.rough_water ?? 0.06) } });
              Object.assign(sh.uniforms, this.wallFloorU, this.smU);
              if (sgr) Object.assign(sh.uniforms, this.sgU);
              if (gdS) {
                const G = this.cfg.ground_detail, tl = (u) => {   // each tile once (linear data, not colour)
                  const c = (this._gdTex ||= new Map());
                  if (!c.has(u)) { const t = new THREE.TextureLoader().load(new URL('../../' + u, import.meta.url).href);
                    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; c.set(u, t); }
                  return c.get(u);
                };
                Object.assign(sh.uniforms, { uGD: { value: tl(gdS.detail) }, uGDN: { value: gdS.normal ? tl(gdS.normal) : tl(gdS.detail) },
                  uGDK: { value: new THREE.Vector4(1 / (gdS.tile_m ?? 2), gdS.amp ?? 0.6, G.near_m ?? 1.5, G.far_m ?? 15) },
                  uGDR: { value: new THREE.Vector2(gdS.normal ? (gdS.relief ?? 0.6) : 0, 0) }, uGDSun: { value: this.sunToward() } });
              }
              this.cloudShader(sh);
              if (gpOn) {
                if (!this._gpTex) { this._gpTex = new THREE.TextureLoader().load(new URL('../assets/textures/' + gp.texture, import.meta.url).href);
                  this._gpTex.wrapS = this._gpTex.wrapT = THREE.RepeatWrapping; this._gpTex.colorSpace = THREE.SRGBColorSpace; this._gpTex.anisotropy = 8; }
                sh.uniforms.uGP = { value: this._gpTex };
                sh.uniforms.uGPK = { value: new THREE.Vector4(1 / (gp.tile_m ?? 1.1), 1 / (gp.tile2_m ?? 1.37), gp.saturation ?? 1.35, gp.value ?? 0.62) };
                sh.uniforms.uGPF = { value: gp.floor ?? 0.012 };
                sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
                  uniform sampler2D uGP; uniform vec4 uGPK; uniform float uGPF;
                  float gpH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                  float gpN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
                    return mix(mix(gpH(i), gpH(i + vec2(1.0, 0.0)), f.x), mix(gpH(i + vec2(0.0, 1.0)), gpH(i + vec2(1.0, 1.0)), f.x), f.y); }`)
                  .replace('#include <map_fragment>', `#include <map_fragment>
                  {
                    vec2 gq = vec2(vCW.x, -vCW.z);                       // the scene file's metric plan UVs (E, N)
                    vec3 ga = texture2D(uGP, gq * vec2(uGPK.x, uGPK.x / 0.666)).rgb;
                    vec3 gb = texture2D(uGP, (mat2(0.796, 0.605, -0.605, 0.796) * gq) * vec2(uGPK.y, uGPK.y / 0.666) + vec2(0.31, 0.17)).rgb;
                    vec3 gc = mix(ga, gb, smoothstep(0.42, 0.58, gpN(gq * 0.35)));
                    gc = max(mix(vec3(dot(gc, vec3(0.2126, 0.7152, 0.0722))), gc, uGPK.z), 0.0) * uGPK.w;
                    diffuseColor.rgb = sqrt(gc * gc + uGPF * uGPF);
                  }`);
              }
              // the ground detail (ground_detail, above): two scales of the tile (one turned against the other: no repeat shows)
              if (gdS) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
                {
                  gdF = 1.0 - smoothstep(uGDK.z, uGDK.w, distance(vCW, cameraPosition));
                  if (gdF > 0.0) {
                    vec2 gq = vCW.xz * uGDK.x;
                    float d1 = texture2D(uGD, gq).r * 2.0, d2 = texture2D(uGD, mat2(0.8, -0.6, 0.6, 0.8) * gq * 0.43 + vec2(0.37, 0.11)).r * 2.0;
                    diffuseColor.rgb *= mix(1.0, mix(d1, d2, 0.3), gdF * uGDK.y);
                    vec3 tn = texture2D(uGDN, gq).xyz * 2.0 - 1.0;
                    gdNW = normalize(vec3(tn.x, tn.z, tn.y));   // the tile's u along +x, v along +z (world), the ground's normal +y
                  }
                }`);
              // fine grain on the baked colour (surface_grain, above): two scales of one tile, as the terrain's
              if (sgr) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
                {
                  float sgF = (1.0 - smoothstep(uSGrain.z, uSGrain.w, distance(vCW, cameraPosition))) * uSGrain.x;
                  float sg1 = texture2D(uSGrainTex, vCW.xz / uSGrain.y).r;
                  float sg2 = texture2D(uSGrainTex, mat2(0.8, -0.6, 0.6, 0.8) * vCW.xz / (uSGrain.y * 3.7)).r;
                  diffuseColor.rgb *= 1.0 + sgF * ((sg1 * 0.65 + sg2 * 0.35) - 0.5) * 2.0;
                }`);
              // the paddy's colour (atmosphere.puddles, above): mud with a little variation, darker and glossy in the puddles
              if (pud) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
                {
                  vec2 pq = vCW.xz / uPudK.z;
                  float pn = 0.55 * pdNoise(pq) + 0.3 * pdNoise(pq * 2.3 + 7.1) + 0.15 * pdNoise(pq * 6.1 + 3.7);
                  pdWet = 1.0 - smoothstep(uPudK.x - uPudK.y, uPudK.x + uPudK.y, pn);   // the lowest share of the noise
                  float mv = 0.85 + 0.3 * pdNoise(vCW.xz * 5.0 + 21.0);
                  diffuseColor.rgb = uPudMud * mv * mix(1.0, uPudK.w, pdWet);
                }`);
              // the pebbles' depth (atmosphere.relief.by.<name>.pom, above): the colour from the point the view ray finds
              if (pom) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `pomUv = pomParallax(vMapUv, vCW, uSunToR);
                {
                  #ifdef POM_ALB
                  vec4 sampledDiffuseColor = texture2D(uPomAlb, pomUv);
                  #else
                  vec4 sampledDiffuseColor = texture2D(map, pomUv);
                  #endif
                  diffuseColor *= sampledDiffuseColor;
                  diffuseColor.rgb *= pomAO;
                }`);
              sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
                ${this.smGlsl}
                uniform sampler2D uSunMap; uniform float uStandIn;
                #ifdef SGRAIN
                uniform vec4 uSGrain; uniform sampler2D uSGrainTex;
                #endif
                #ifdef GDETAIL
                uniform sampler2D uGD; uniform sampler2D uGDN; uniform vec4 uGDK; uniform vec2 uGDR; uniform vec3 uGDSun;
                float gdF = 0.0; vec3 gdNW = vec3(0.0, 1.0, 0.0);
                #endif
                #ifdef POM
                uniform sampler2D uPomH; uniform vec4 uPom; uniform float uPomAO;
                #ifdef POM_ALB
                uniform sampler2D uPomAlb;
                #endif
                #ifdef POM_NRM
                uniform sampler2D uPomNrm;
                #endif
                vec2 pomUv; float pomAO = 1.0, pomSh = 1.0;
                vec2 pomParallax(vec2 uv, vec3 pW, vec3 L) {   // pW: the fragment's world position (vCW, declared after this block); L: toward the sun
                  float fade = 1.0 - smoothstep(uPom.z, uPom.w, distance(pW, cameraPosition));
                  if (fade <= 0.0) return uv;
                  vec3 q0 = dFdx(pW), q1 = dFdy(pW); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
                  vec3 ng = normalize(cross(q0, q1)); if (dot(ng, cameraPosition - pW) < 0.0) ng = -ng;
                  vec3 q1p = cross(q1, ng), q0p = cross(ng, q0);
                  vec3 T = q1p * st0.x + q0p * st1.x, Bt = q1p * st0.y + q0p * st1.y;
                  T = normalize(T); Bt = normalize(Bt);
                  vec3 V = normalize(cameraPosition - pW);
                  vec3 vt = vec3(dot(V, T), dot(V, Bt), max(dot(V, ng), 0.2));
                  vec2 dUV = -vt.xy / vt.z * uPom.x * fade;          // the whole offset, from the stones' tops to the gaps' floor
                  float n = mix(uPom.y * 0.5, uPom.y, 1.0 - vt.z);     // more steps at a grazing view
                  float layer = 1.0 / n; vec2 duv = dUV * layer;
                  vec2 gx = st0, gy = st1;
                  float d = 0.0, h = textureGrad(uPomH, uv, gx, gy).r, hPrev = h, dPrev = 0.0; vec2 c = uv, cPrev = uv;
                  for (int i = 0; i < 32; i++) {
                    if (float(i) >= n || d >= 1.0 - h) break;
                    cPrev = c; dPrev = d; hPrev = h;
                    c += duv; d += layer; h = textureGrad(uPomH, c, gx, gy).r;
                  }
                  float a = (1.0 - h) - d, b = (1.0 - hPrev) - dPrev;      // the crossing between the last two steps
                  float w = clamp(a / (a - b + 1e-5), 0.0, 1.0);
                  vec2 hit = mix(c, cPrev, w);
                  float hh = textureGrad(uPomH, hit, gx, gy).r;
                  pomAO = mix(1.0, mix(1.0 - uPomAO, 1.0, smoothstep(0.12, 0.62, hh)), fade);   // the gaps between the stones darker
                  // each stone's own shadow: from the found point toward the sun, does a stone stand higher than the ray? (sun only)
                  vec3 Lt = vec3(dot(L, T), dot(L, Bt), dot(L, ng));
                  if (Lt.z > 0.04) {
                    vec2 sdir = Lt.xy / max(Lt.z, 0.12) * uPom.x * fade * (1.0 - hh);
                    float occ = 0.0;
                    for (int i = 1; i <= 8; i++) {
                      float t = float(i) / 8.0;
                      float hS = textureGrad(uPomH, hit + sdir * t, gx, gy).r;
                      occ = max(occ, (hS - (hh + (1.0 - hh) * t)) * (1.0 - 0.6 * t));
                    }
                    pomSh = mix(1.0, 1.0 - clamp(occ * 6.0, 0.0, 0.72), fade);
                  } else pomSh = mix(1.0, 0.25, fade);
                  return hit;
                }
                #endif
                #ifdef RELIEF
                uniform sampler2D uNrm; uniform vec2 uNrmScale; uniform vec3 uSunToR; uniform vec4 uRelief;
                float rlHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                float rlNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
                  return mix(mix(rlHash(i), rlHash(i + vec2(1, 0)), f.x), mix(rlHash(i + vec2(0, 1)), rlHash(i + vec2(1, 1)), f.x), f.y); }
                #endif
                #ifdef PUDDLE
                uniform vec3 uPudMud; uniform vec4 uPudK; uniform vec2 uPudR;
                float pdHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
                float pdNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
                  return mix(mix(pdHash(i), pdHash(i + vec2(1, 0)), f.x), mix(pdHash(i + vec2(0, 1)), pdHash(i + vec2(1, 1)), f.x), f.y); }
                float pdWet = 0.0;   // 1 in a puddle
                #endif
                uniform vec4 uWF; uniform vec2 uWFIrr; uniform vec4 uWFIn[4]; uniform vec4 uWFOpen[4]; uniform float uGlimpse;
                uniform vec4 uWFCover[4]; uniform float uWFCoverIrr; uniform float uWFSpill; uniform vec4 uWFBand;
                bool wfInRect(vec2 ab, vec4 r, float ins) { return ab.x > r.x + ins && ab.x < r.y - ins && ab.y > r.z + ins && ab.y < r.w - ins; }
                bool wfIndoor(vec3 p, float ins) {   // inside a room: plan (a, b) in the HIA frame, under the eaves; ins: inset (m)
                  if (p.y > uWFIrr.y) return false;
                  vec2 d = p.xz - uWF.xy;
                  vec2 ab = vec2(d.x * uWF.z + d.y * uWF.w, d.x * uWF.w - d.y * uWF.z);
                  bool inside = false;
                  for (int i = 0; i < 4; i++) inside = inside || wfInRect(ab, uWFIn[i], ins);
                  for (int i = 0; i < 4; i++) inside = inside && !wfInRect(ab, uWFOpen[i], -ins);
                  return inside;
                }
                float wfFloor(vec3 p) {   // the floor's irradiance here: the cover's under a roofed open-air rectangle
                  if (p.y > uWFIrr.y) return uWFIrr.x;
                  vec2 d = p.xz - uWF.xy;
                  vec2 ab = vec2(d.x * uWF.z + d.y * uWF.w, d.x * uWF.w - d.y * uWF.z);
                  for (int i = 0; i < 4; i++) if (wfInRect(ab, uWFCover[i], 0.0)) return max(uWFIrr.x, uWFCoverIrr);
                  return uWFIrr.x;
                }
                // a point in a room, near an outside wall: xy the way out in plan (a, b), z how far inside the nearest outside
                // face of the rooms' rectangles (m); the faces of an open court or side verandah cut out of a block count too
                vec3 wfEdge(vec3 p) {
                  vec2 d = p.xz - uWF.xy;
                  vec2 ab = vec2(d.x * uWF.z + d.y * uWF.w, d.x * uWF.w - d.y * uWF.z);
                  vec3 best = vec3(0.0, 0.0, 1e3);
                  for (int i = 0; i < 4; i++) { vec4 r = uWFIn[i];
                    if (ab.x > r.x && ab.x < r.y && ab.y > r.z && ab.y < r.w) {
                      if (ab.x - r.x < best.z) best = vec3(-1.0, 0.0, ab.x - r.x);
                      if (r.y - ab.x < best.z) best = vec3(1.0, 0.0, r.y - ab.x);
                      if (ab.y - r.z < best.z) best = vec3(0.0, -1.0, ab.y - r.z);
                      if (r.w - ab.y < best.z) best = vec3(0.0, 1.0, r.w - ab.y);
                    } }
                  for (int i = 0; i < 4; i++) { vec4 r = uWFOpen[i];
                    if (r.y < r.x) continue;   // (an unused slot)
                    if (ab.y > r.z && ab.y < r.w) {
                      if (ab.x <= r.x && r.x - ab.x < best.z) best = vec3(1.0, 0.0, r.x - ab.x);
                      if (ab.x >= r.y && ab.x - r.y < best.z) best = vec3(-1.0, 0.0, ab.x - r.y); }
                    if (ab.x > r.x && ab.x < r.y) {
                      if (ab.y <= r.z && r.z - ab.y < best.z) best = vec3(0.0, 1.0, r.z - ab.y);
                      if (ab.y >= r.w && ab.y - r.w < best.z) best = vec3(0.0, -1.0, ab.y - r.w); }
                  }
                  return best;
                }
                ${SPEC_GLSL}`)
                .replace('reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;', `{
                  vec3 irrAll = exp2(lightMapTexel.rgb * ${A} + ${B});
                  #ifdef WFLOOR
                    if (!wfIndoor(vCW, 0.0)) { float fl = wfFloor(vCW); irrAll = sqrt(irrAll * irrAll + vec3(fl * fl)); }
                    else {
                      if (wfIndoor(vCW, 0.4)) irrAll *= uGlimpse;      // a room seen from outdoors (1 once the player is in);
                                                                         // 0.4 m in: past the wall and its windows' joinery
                      if (uWFSpill > 0.0) {                              // in the wall's thickness or just inside it: daylight (above)
                        vec3 wfE = wfEdge(vCW);
                        if (wfE.z < uWFBand.y) {
                          vec3 wfN = normalize(cross(dFdx(vCW), dFdy(vCW)));
                          if (dot(wfN, cameraPosition - vCW) < 0.0) wfN = -wfN;
                          float wfOut = dot(vec2(wfN.x * uWF.z + wfN.z * uWF.w, wfN.x * uWF.w - wfN.z * uWF.z), wfE.xy);   // 1 facing out, 0 side on, -1 facing the room
                          // an upright face standing side on (an inward-opened leaf, a jamb) takes the deeper band (zw,
                          // 2026-11-26, the author: the entrance door "appears two toned?": the leaf ran across the 0.25-0.7
                          // fade, its hinge end lifted and the rest not); faces turned out and level ones keep xy
                          float wfSide = (1.0 - smoothstep(0.2, 0.6, wfOut)) * (1.0 - smoothstep(0.3, 0.6, abs(wfN.y)));
                          vec2 wfB = mix(uWFBand.xy, uWFBand.zw, wfSide);
                          float wfW = smoothstep(-0.5, -0.1, wfOut) * (1.0 - smoothstep(wfB.x, wfB.y, wfE.z)) * uWFSpill;
                          if (wfW > 0.0) {
                            vec2 wfO = vec2(wfE.x * uWF.z + wfE.y * uWF.w, wfE.x * uWF.w - wfE.y * uWF.z);   // the way out, in world x, z
                            float fl = wfFloor(vCW + vec3(wfO.x, 0.0, wfO.y) * (wfE.z + 0.15)) * wfW;      // the floor just outside that wall
                            irrAll = sqrt(irrAll * irrAll + vec3(fl * fl));
                          }
                        }
                      }
                    }
                  #endif
                  #ifdef SUN_MAP
                    vec3 irrSun = max(exp2(texture2D(uSunMap, vLightMapUv).rgb * ${A} + ${B}) - exp2(${B}), 0.0);
                  #else
                    vec3 irrSun = max(irrAll - vec3(uStandIn), 0.0);
                  #endif
                  vec3 sunHere = min(irrSun, irrAll);
                  float macroR = 1.0;
                  #ifdef SPN_FLAT
                    vec3 nSp = normalize(cross(dFdx(vCW), dFdy(vCW)));
                  #else
                    vec3 nSp = normalize(vSpN);
                  #endif
                  #ifdef RELIEF
                  {
                    vec3 q0 = dFdx(vCW), q1 = dFdy(vCW); vec2 st0 = dFdx(vMapUv), st1 = dFdy(vMapUv);
                    vec3 ng = normalize(cross(q0, q1));
                    if (dot(ng, cameraPosition - vCW) < 0.0) ng = -ng;
                    #if defined(POM_NRM)
                    vec3 tn = texture2D(uPomNrm, pomUv).xyz * 2.0 - 1.0; tn.xy *= uNrmScale;
                    #elif defined(POM)
                    vec3 tn = texture2D(uNrm, pomUv).xyz * 2.0 - 1.0; tn.xy *= uNrmScale;
                    #else
                    vec3 tn = texture2D(uNrm, vMapUv).xyz * 2.0 - 1.0; tn.xy *= uNrmScale;
                    #endif
                    vec3 q1p = cross(q1, ng), q0p = cross(ng, q0);
                    vec3 T = q1p * st0.x + q0p * st1.x, Bt = q1p * st0.y + q0p * st1.y;
                    float det = max(dot(T, T), dot(Bt, Bt)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
                    vec3 np = normalize(T * (tn.x * sc) + Bt * (tn.y * sc) + ng * tn.z);
                    float relief = mix(1.0, clamp(max(dot(np, uSunToR), 0.0) / max(dot(ng, uSunToR), 0.08), 0.0, 2.5), uRelief.x);
                    #ifdef POM
                    relief *= pomSh;   // the stones' own shadows, on the sun only
                    #endif
                    float skyR = mix(1.0, 0.55 + 0.45 * max(dot(np, ng), 0.0), uRelief.x);
                    irrAll = (irrAll - sunHere) * skyR + sunHere * relief; sunHere *= relief;
                    float cav = clamp(1.0 - uRelief.z * (1.0 - max(dot(np, ng), 0.0)), 0.35, 1.0);   // (relief.by cavity)
                    irrAll *= cav; sunHere *= cav;
                    macroR = 1.0 + uRelief.y * (2.0 * (0.65 * rlNoise(vCW.xz * 0.45) + 0.35 * rlNoise(vCW.xz * 1.7 + 13.0)) - 1.0);
                    nSp = np;
                  }
                  #endif
                  #ifdef GDETAIL
                  if (gdF * uGDR.x > 0.001) {   // the detail's relief: its normal tilts the sun's part, on level ground only
                    vec3 ng = normalize(cross(dFdx(vCW), dFdy(vCW)));
                    if (dot(ng, cameraPosition - vCW) < 0.0) ng = -ng;
                    float k = gdF * uGDR.x * smoothstep(0.6, 0.85, ng.y);
                    vec3 np = normalize(mix(ng, gdNW, k));
                    float relief = clamp(max(dot(np, uGDSun), 0.0) / max(dot(ng, uGDSun), 0.08), 0.0, 2.5);
                    float skyR = 0.6 + 0.4 * max(dot(np, ng), 0.0);
                    irrAll = (irrAll - sunHere) * skyR + sunHere * relief; sunHere *= relief;
                    nSp = np;
                  }
                  #endif
                  // the people's shadows: only where the bake has sun (the 9 taps are skipped indoors and in baked shade)
                  float pLit = max(sunHere.r, max(sunHere.g, sunHere.b)) > 1e-4 ? pplLit(vCW) : 1.0;
                  vec3 sunGone = sunHere * (1.0 - treeLit(vCW) * smLit(vCW) * pLit);   // the planted tree's shadow, the movable things' (none in the base bake), the people's
                  float cLit = cloudLit(vCW);
                  vec3 irrOut = (irrAll - sunGone - (sunHere - sunGone) * (1.0 - cLit)) * macroR;
                  irrOut -= max(irrAll - sunHere, 0.0) * (1.0 - pplAO(vCW)) * macroR;   // the people's contact, on the light that isn't the sun's
                  reflectedLight.indirectDiffuse += irrOut;
                  // the specular part: the baked sun that still falls here, and the rest of the light (the surroundings)
                  #ifdef SPEC
                  vec3 sunNow = (sunHere - sunGone) * cLit * macroR;
                  float rSp = uRough;
                  #if defined(ROUGH_ATLAS)
                    rSp = texture2D(uRoughA, vLightMapUv).g;
                  #elif defined(ROUGH_MAP)
                    rSp *= texture2D(uRoughM, vMapUv).g;
                  #endif
                  #ifdef PUDDLE
                    rSp = mix(uPudR.x, uPudR.y, pdWet);
                  #endif
                  reflectedLight.indirectSpecular += spSurface(nSp, diffuseColor.rgb, irrOut - sunNow, sunNow, vCW, uSunTo, rSp) * uSpecOn;
                  reflectedLight.indirectDiffuse *= 1.0 - uMetal * uSpecOn;   // a metal's colour goes to its reflection
                  #if SPDBG > 0
                    reflectedLight.indirectDiffuse = vec3(0.0); reflectedLight.indirectSpecular = spDbg;
                  #endif
                  #endif
                }`);
            };
            nm.customProgramCacheKey = () => `lmlog${a},${b},${sunT ? 1 : 0},${this.wallFloorOn ? 'wf' : ''}${nrm ? 'rl' : ''}${pud ? 'pd' : ''}${sgr ? 'sg' : ''}${pom ? 'pom' + (pom.albedo ? 'a' : '') + (pom.normal ? 'n' : '') : ''},sp${roughA ? 'a' : roughM ? 'm' : 's'}${this.probeRooms.length}`;
            return nm;
          });
        }).catch((e) => this.problems?.warn(`lightmap ${ud.lightmap}: ${e.message || e}`)));
      } else if (ud.baked === 'combined') {
        counts.combined++;
        const sunJob = ud.sun_map ? loadTex(L, new URL(ud.sun_map, this.baseUrl).href, true).catch((e) => { this.problems?.warn(`sun map ${ud.sun_map}: ${e.message || e}`); return null; }) : Promise.resolve(null);
        jobs.push(sunJob.then((sunT) => conv((m) => {
          const nm = new THREE.MeshBasicMaterial({ name: m.name, map: m.map, color: new THREE.Color().setScalar(this.terrainGain / (ud.albedo_scale || 1) / (ud.encode || this.enc)) });   // a bake that already brightened the ground (albedo_scale) gets the rest only
          nm.userData.srcTex = Object.values(m).filter((v) => v?.isTexture);   // (r27: as above)
          const grain = !!this.grainU.uGrainTex.value, lift = this.liftU.uLift.value.w > 0;
          nm.defines = {};
          if (grain) nm.defines.GRAIN = '';
          if (lift) nm.defines.LIFT = '';
          // the shaded ground outside the fences (ground_litter, 2026-11-24, the author: "should we add that ground that is outside
          // fence since we can see it"): there the terrain is LandsD's aerial photo of the neighbours' treetops laid flat, a blur of
          // blue-grey patches in the shade. Inside `rects` (scene metres x0, z0, x1, z1) and where the baked ground is dark (`below`),
          // leaf litter on earth from the author's own photo (another place: analogue) is drawn by world position at the baked
          // brightness, with its own small floor; sunlit ground, roads and roofs keep the aerial photo. No bake. ?glitter=0
          const gl = this.cfg.ground_litter, glOn = !!gl && gl.off !== true && !this.glitterOff;
          if (glOn) { nm.defines.GLITTER = ''; counts.ground_litter = (counts.ground_litter || 0) + 1; }
          nm.onBeforeCompile = (sh) => {
            sh.uniforms.uSunMap = { value: sunT };
            if (glOn) {
              if (!this._glTex) { this._glTex = new THREE.TextureLoader().load(new URL('../assets/textures/' + gl.texture, import.meta.url).href);
                this._glTex.wrapS = this._glTex.wrapT = THREE.RepeatWrapping; this._glTex.colorSpace = THREE.SRGBColorSpace; this._glTex.anisotropy = 8; }
              const rc = gl.rects || [];
              Object.assign(sh.uniforms, { uGL: { value: this._glTex },
                uGLK: { value: new THREE.Vector4(gl.below?.[0] ?? 0.03, gl.below?.[1] ?? 0.09, 1 / (gl.tile_m ?? 1.5), gl.floor ?? 0.012) },
                uGLTint: { value: new THREE.Vector4(...(gl.tint || [1, 1, 1]), gl.mean ?? 0.15) }, uGLSat: { value: gl.saturation ?? 1 },
                uGLRect: { value: [0, 1, 2].map((i) => new THREE.Vector4(...(rc[i] || [0, 0, -1, -1]))) } });
            }
            Object.assign(sh.uniforms, this.grainU, this.liftU, this.smU);
            this.cloudShader(sh, sunT ? 'outgoingLight = max(outgoingLight - diffuse * texture2D(uSunMap, vMapUv).rgb * (1.0 - treeLit(vCW) * smLit(vCW) * cloudLit(vCW) * pplLit(vCW)), 0.0);'
              : 'outgoingLight *= 1.0 - uSunFrac * (1.0 - cloudLit(vCW));');
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${this.smGlsl}uniform sampler2D uSunMap; uniform vec4 uGrain; uniform sampler2D uGrainTex; uniform vec4 uLift;
              #ifdef GLITTER
              uniform sampler2D uGL; uniform vec4 uGLK, uGLTint; uniform vec4 uGLRect[3]; uniform float uGLSat;
              float glH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
              float glN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
                return mix(mix(glH(i), glH(i + vec2(1.0, 0.0)), f.x), mix(glH(i + vec2(0.0, 1.0)), glH(i + vec2(1.0, 1.0)), f.x), f.y); }
              #endif`)
              .replace('#include <map_fragment>', `#include <map_fragment>
              #ifdef GLITTER
              {
                float gIn = 0.0;
                for (int i = 0; i < 3; i++) { vec4 r = uGLRect[i]; gIn = max(gIn, step(r.x, vCW.x) * step(vCW.x, r.z) * step(r.y, vCW.z) * step(vCW.z, r.w)); }
                if (gIn > 0.0) {
                  float gL = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
                  float gK = 1.0 - smoothstep(uGLK.x, uGLK.y, gL);
                  // a steep face (the terrain's drop at a fence's foot) takes the picture up its own height: by plan position
                  // alone it drew as vertical streaks
                  vec3 gNrm = normalize(cross(dFdx(vCW), dFdy(vCW)));
                  vec2 gUV = abs(gNrm.y) > 0.6 ? vCW.xz : vec2(dot(vCW.xz, vec2(0.7071)), vCW.y);
                  vec3 gA = texture2D(uGL, gUV * uGLK.z).rgb;
                  vec3 gB = texture2D(uGL, (mat2(0.8, -0.6, 0.6, 0.8) * gUV) * uGLK.z * 0.73 + vec2(0.31, 0.17)).rgb;
                  vec3 gT = mix(gA, gB, smoothstep(0.42, 0.58, glN(vCW.xz * 0.3)));
                  gT = mix(vec3(dot(gT, vec3(0.2126, 0.7152, 0.0722))), gT, uGLSat);   // the photo's cool cast read pink where the light is strong
                  float gE = sqrt(gL * gL + uGLK.w * uGLK.w);
                  diffuseColor.rgb = mix(diffuseColor.rgb, gT * uGLTint.rgb * (gE / uGLTint.w), gK);
                }
              }
              #endif
              #ifdef LIFT
              {   // a floor under the shade (the sky still lights a woodland floor): a soft maximum with a dim soil tone, so
                  // the darkest texels rise to it and the lit ground is untouched (2026-11-15: was an additive lift; the
                  // tree shade behind the Bungalow still read black)
                vec3 fl = uLift.xyz * uLift.w;
                diffuseColor.rgb = sqrt(diffuseColor.rgb * diffuseColor.rgb + fl * fl);
              }
              #endif
              #ifdef GRAIN
              {   // fine grain near the eye: two scales of one tile (turned and stretched against each other: no repeat shows)
                float f = (1.0 - smoothstep(uGrain.z, uGrain.w, distance(vCW, cameraPosition))) * uGrain.x;
                float g1 = texture2D(uGrainTex, vCW.xz / uGrain.y).r;
                float g2 = texture2D(uGrainTex, mat2(0.8, -0.6, 0.6, 0.8) * vCW.xz / (uGrain.y * 3.7)).r;
                diffuseColor.rgb *= 1.0 + f * ((g1 * 0.65 + g2 * 0.35) - 0.5) * 2.0;
              }
              #endif`);
          };
          nm.customProgramCacheKey = () => `terrain${sunT ? 1 : 0}${grain ? 'g' : ''}${lift ? 'l' : ''}`;
          return nm;
        })));
      } else if (ud.baked === 'vertex') {
        counts.vertex++;
        const g = o.geometry; g.computeBoundingBox();
        const y0 = g.boundingBox.min.y, hgt = Math.max(0.5, g.boundingBox.max.y - y0);
        const pa = g.attributes.position, sw = new Float32Array(pa.count * 3), ph = (o.id * 0.6180339) % 1;
        for (let i = 0; i < pa.count; i++) { sw[i * 3] = Math.max(0, (pa.getY(i) - y0) / hgt - 0.15) / 0.85; sw[i * 3 + 1] = ph; sw[i * 3 + 2] = 1; }
        g.setAttribute('sway', new THREE.BufferAttribute(sw, 3));
        conv((m) => {
          const leaf = !!(m.map && (m.alphaTest > 0 || m.transparent || /leaf|needle/i.test(m.name)));
          const nm = new THREE.MeshBasicMaterial({ name: m.name, map: m.map, vertexColors: true, color: new THREE.Color().setScalar((ud.lift || 1) / (ud.encode || this.enc)),   // ud.lift: a plant brightened by the scene (the young tree, 2026-11-15)
            alphaTest: leaf ? 0.5 : 0, side: leaf ? THREE.DoubleSide : THREE.FrontSide });
          // the vertex colour already holds albedo x light: the leaf texture gives only its shape and a little detail
          const sunTo = this.sunToward(), glow = leaf ? 0.07 * (this.light?.sun?.strength || 3) : 0;
          // a stand-in's colour regraded (scene file atmosphere.hero_grade, 2026-11-19, the author: the pond's botaniq
          // sandstone read orange; grey like the reference, the pebbles and the slabs): the vertex colour's luminance keeps
          // the baked light and shade, its hue becomes tint, its albedo is scaled from the texture's own mean to luma
          const hg = (this.cfg.hero_grade || []).find((r) => o.name.includes(r.match));
          // min_luma (2026-11-21): the two-pass hero bake holds the real canopy shade, which leaves the pond's grey
          // boulders black under the walnut; below this luminance (the vertex bake's own, before the grade) the shade is
          // compressed (l -> knee x (l / knee)^(1 - shade_pow)), so contours stay readable; nothing changes above it (sunlit rock ~0.1).
          // Only for the rule's own meshes, no scene-wide lift
          const hgU = { uHGTint: { value: new THREE.Vector3(1, 1, 1) }, uHGKeep: { value: 1 }, uHGFloor: { value: hg?.min_luma ?? 0 }, uHGPow: { value: hg?.shade_pow ?? 0.5 } };
          // the leaves' floor (2026-11-25, the author: "issues with the imposter cards", a hero Tilia by the Bungalow read black-
          // speckled): the vertex bake samples each leaf at its corners, and a corner deep in the crown (or inside the next leaf)
          // gets almost no light: ~10 % of the Tilias' leaf corners are 0 and the median sits ~4 stops under the sunlit leaves,
          // and the game shows that light alone (no ambient), so those leaves drew black. Here a leaf keeps at least its own
          // texture's colour at leaf_floor (scene file atmosphere.hero_leaf_floor, default 0.12) of the tree's sunlit leaves
          // (the 90th percentile of its vertex light). An analogue lift: the bake's shade above the floor is unchanged. ?leaffloor=0 off
          hgU.uLeafFloor = { value: leaf && m.map?.image && this.leafFloorOn ? heroLeafFloor(g, nm.color.r, meanLuma(m.map.image), this.cfg.hero_leaf_floor ?? 0.12) : 0 };
          // the scene's own floor for its heroes (scene file atmosphere.hero_light_floor, in vertex-light units as baked, before
          // 1/encode; 2026-11-27, the author: "work on the dark plant"): a hero whose whole plant baked near black (Shek Tsai
          // Leng's basil pot by the shutter baked at 0.0013, one pot at 0: boxed in by the bake's other geometry) has no sunlit
          // leaves for the floor above to scale from. Every part with a texture (leaves, stems, pots) keeps at least its texture's
          // colour at this light; the scene's typical hero sits ~0.006, so only the deepest shade is lifted. Analogue. ?leaffloor=0 off
          // hero_light_floor_leaf (2026-11-29 overnight, the author: trees "as close to the blender render as possible"; note_by:
          // claude): the floor for LEAF parts, in place of hero_light_floor (default: the same). The present gardens set 0: their
          // big crowns were held flat by the trunk-protecting floor (shade lifted on every leaf), while the leaves' own floor
          // (hero_leaf_floor, relative to the tree's sunlit leaves) still keeps a deep leaf off black
          // hero_floor_by (2026-11-30, the author: the herb spiral's plants and the courtyard's small tree "dark"; note_by: claude): a
          // floor per plant, [{ match, leaf, trunk }] on the object's name, in place of the scene's own. For heroes standing wholly in
          // shade (the vertex bake put the herb spiral's leaves at a median 0.0003-0.003 and the courtyard tree's at 0.0008, the
          // sunlit crowns at 0.004-0.007), whose own sunlit leaves are dark too, so hero_leaf_floor has nothing to scale from.
          // Values matched to the Cycles render of the same view (work/checks/2026-11-30/present_fixes). ?leaffloor=0 off
          const hfb = (this.cfg.hero_floor_by || []).find((r) => o.name.includes(r.match));
          const lfl = hfb && (leaf ? hfb.leaf : hfb.trunk) != null ? (leaf ? hfb.leaf : hfb.trunk)
            : leaf ? (this.cfg.hero_light_floor_leaf ?? this.cfg.hero_light_floor) : this.cfg.hero_light_floor;
          if (lfl > 0 && m.map?.image && this.leafFloorOn) {
            const f = lfl * nm.color.r / Math.max(meanLuma(m.map.image) || 0.09, 0.02);
            if (f > hgU.uLeafFloor.value) hgU.uLeafFloor.value = f;
          }
          if (hgU.uLeafFloor.value > 0) (this.leafFloorLog ||= []).push({ name: o.name, floor: +hgU.uLeafFloor.value.toFixed(4) });
          if (hg && m.map?.image) {
            const src = meanLuma(m.map.image) || 0.09, gain = (hg.luma ?? 0.16) / src, t = hg.tint || [1, 1, 1];
            hgU.uHGTint.value.set(t[0] * gain, t[1] * gain, t[2] * gain); hgU.uHGKeep.value = hg.keep ?? 0.1;
            (this.heroGradeLog ||= []).push({ name: o.name, src_luma: +src.toFixed(3), gain: +gain.toFixed(2) });
          }
          nm.onBeforeCompile = (sh) => {
            sh.uniforms.uTime = this.shared.uTime; sh.uniforms.uWind = this.shared.uWind;
            sh.uniforms.uSunTo = { value: sunTo }; sh.uniforms.uGlow = { value: glow }; Object.assign(sh.uniforms, hgU);
            sh.fragmentShader = 'uniform float uGlow, uHGKeep, uHGFloor, uHGPow, uLeafFloor;\nuniform vec3 uHGTint;\nvarying float vBack;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
              #ifdef USE_MAP
                diffuseColor.rgb += tx.rgb * uGlow * pow(vBack, 6.0);   // backlit leaves glow (translucency the vertex bake can't hold)
              #endif
              { float hl = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
                float hf = hl < uHGFloor ? pow(uHGFloor / max(hl, 1e-5), uHGPow) : 1.0;   // below the knee: shade compressed, contours kept
                diffuseColor.rgb = mix(vec3(hl) * uHGTint, diffuseColor.rgb * dot(uHGTint, vec3(0.3333)), uHGKeep) * hf; }
              #ifdef USE_MAP
                if (uLeafFloor > 0.0) diffuseColor.rgb = max(diffuseColor.rgb, tx.rgb * uLeafFloor);
              #endif`).replace('#include <map_fragment>', `#ifdef USE_MAP
                vec4 tx = texture2D(map, vMapUv);
                float lum = dot(tx.rgb, vec3(0.2126, 0.7152, 0.0722));
                diffuseColor.rgb *= clamp(0.55 + lum * 1.8, 0.6, 1.5);
                diffuseColor.a *= tx.a;
              #endif`);
            sh.vertexShader = sh.vertexShader
              .replace('#include <common>', '#include <common>\nattribute vec3 sway;\nuniform float uTime;\nuniform vec2 uWind;\nuniform vec3 uSunTo;\nvarying float vBack;')
              .replace('#include <begin_vertex>', `#include <begin_vertex>
                vBack = max(0.0, dot(normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition), uSunTo));
                float w = sway.x * sway.x; float t = uTime * uWind.y + sway.y * 6.2831;
                vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
                transformed.x += w * 0.07 * uWind.x * (sin(t + wp.z * 0.3) + 0.4 * sin(3.1 * t + wp.y * 1.7));
                transformed.z += w * 0.05 * uWind.x * sin(1.4 * t + wp.x * 0.3);
                transformed.y += w * 0.015 * uWind.x * sin(4.3 * t + wp.x * 2.1 + wp.z * 1.3);`);
            this.cloudShader(sh, 'outgoingLight *= 1.0 - uSunFrac * (1.0 - cloudLit(vCW));');
            sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', 'if (fclip(vCW)) discard;\n#include <alphatest_fragment>');
          };
          nm.customProgramCacheKey = () => 'heroplant';
          return nm;
        });
        o.userData.noCollide = true; o.castShadow = true;
      } else if (ud.impostor) {
        counts.impostor++;
        const g = o.geometry, c = g.attributes.color;
        if (c) {   // COLOR_0 on a card = (height 0/1, phase, brightness/2): the sway attribute, and a per-tree tint
          const n = c.count, sw = new Float32Array(n * 3), col = new Float32Array(n * 3);
          for (let i = 0; i < n; i++) { sw[i * 3] = c.getX(i); sw[i * 3 + 1] = c.getY(i); sw[i * 3 + 2] = 1; const b = Math.max(0.2, c.getZ(i) * 2); col.set([b, b, b], i * 3); }
          g.setAttribute('sway', new THREE.BufferAttribute(sw, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        }
        const imp = this.cfg.true_impostors !== false ? impostorAttrs(g) : null;   // the cards turn to the camera
        if (imp) {
          (this.impostorLog ||= []).push({ name: o.name, ...imp });
          if (imp.tileOk < imp.cards * 0.95 || imp.uvOk < 0.95) console.warn('impostors: view convention check failed', o.name, imp);
        }
        const cardLit = !!(imp && this.cardLight && this.cardLightAttrs(o, g));   // card_light (above): the grades stand down for it
        conv((m) => {
          const nm = new THREE.MeshBasicMaterial({ name: m.name, map: m.map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: !!c,
            color: new THREE.Color().setScalar(1 / (ud.encode || this.enc)) });
          // a species' tint (scene file atmosphere.impostor_tint, keyed by the start of the species name; 2026-11-18: the
          // maize stand-in, Cenchrus, rendered pale straw against the other crops)
          const spc = o.name.replace(/^pf_impostors_/, ''), tint = Object.entries(this.cfg.impostor_tint || {}).find(([k]) => spc.startsWith(k));
          if (tint) nm.color.multiply(new THREE.Color(...tint[1]));
          addSway(nm, this.shared, 0.16);
          const sway = nm.onBeforeCompile;
          const clip = +(this.cfg.impostor_clip?.[o.name.replace(/^pf_impostors_/, '').replace(/[._]\d+$/, '')] || 0);
          // the baked shade of the ground beside the plant (2026-11-19, the author: the variegated shrubs under the walnut
          // glowed): the cards are rendered in open sun and sky, so under a canopy they kept full light while the baked
          // ground beside them is in shade. Not trees (their own crowns make the shade under them). setImpostorShade
          // 2026-11-29 (Shek Tsai Leng; note_by: claude): with impostor_shade.tree set, the trees' cards take it too, but per CARD,
          // not per pixel: the most-lit of six ground points on a ring round the crown (radius ring x the card's size), so a
          // crown in a grove (shaded ground all round) darkens and a lone crown (its own shadow on one side only) does not;
          // strength (mix) and floor of their own. Others may have their own floor (impostor_shade.floor_plants)
          const ISC = this.cfg.impostor_shade || {}, treeCard = /^pf_impostors_(bq_Tree|srp_limb)/i.test(o.name);
          const treeShade = treeCard && ISC.tree && ISC.tree.off !== true;
          const shadeIt = !cardLit && (!/^pf_impostors_bq_Tree/i.test(o.name) || treeShade);
          const U = this.impShadeU ||= { uImpShade: { value: new THREE.DataTexture(new Uint8Array([255, 255]), 1, 1, THREE.RGFormat) },
            uImpShadeB: { value: new THREE.Vector4(0, 0, 1, 1) }, uImpShadeK: { value: new THREE.Vector4(0, 0.2, 0, 0) } };
          if (shadeIt) U.uImpShade.value.needsUpdate = true;
          // per material: x strength, y floor (< 0: the scene's), z ring (0: per pixel)
          const uSF = { uImpSF: { value: treeShade ? new THREE.Vector3(ISC.tree.strength ?? 1, ISC.tree.floor ?? -1, imp ? (ISC.tree.ring ?? 0.6) : 0)
            : new THREE.Vector3(1, ISC.floor_plants ?? -1, 0) } };
          // the tree cards' grade (scene file atmosphere.tree_grade; 2026-11-29, the author: "the blender trees are much better
          // ... how to get same look?"; note_by: claude). A card is rendered from one lone tree under open sun and sky, so its
          // crown keeps the sky's fill all round: in the full Cycles render of the scene the same crowns sit in each other's and
          // their neighbours' shade, read 2-5x darker, greener and with a dark inside. Until a bake renders the cards in place,
          // this darkens them toward that render: gain (linear, per channel), contrast about pivot (on the card's luminance,
          // so the leaves' own light and shade stay, spread wider), sat, and a crown shade: inner = the share of the light lost
          // where the card's blurred coverage (mip bias inner_mip) says the pixel is deep in the crown, bottom = lost at the
          // crown's foot; bark and twigs (pixels not green over red and blue) take only bark, so trunks don't go black.
          // All on the card's own colour (multiply, never a flat colour). Analogue. Only the meshes named by
          // match (default: the tree species' cards); ?treegrade=0 to compare. Absent in a scene file: nothing changes
          // shrub_grade (2026-11-29, the author: "shrub cards need the darken fix as well"): the same grade, its own numbers, on
          // the shrubs', saplings', plants', ivy's and grasses' cards (rendered as lone as the trees'). The tree edge's runtime
          // fill (treeedge.js, retired 2026-11-29) shared these materials. ?shrubgrade=0 to compare
          const grade = [['tree_grade', '^pf_impostors_(bq_Tree|srp_limb)', this.treeGradeOn],
            ['shrub_grade', '^pf_impostors_bq_(Shrub|Sapling|Plant|Ivy|Grass)', this.shrubGradeOn]]
            .find(([k, d, on]) => (!cardLit || this.cardLight.withGrades) && on && this.cfg[k] && this.cfg[k].off !== true && new RegExp(this.cfg[k].match || d).test(o.name));
          const TG = grade && this.cfg[grade[0]], tgOn = !!grade;
          if (tgOn) {
            const GU = this.gradeU ||= {};
            GU[grade[0]] ||= { uTGGain: { value: new THREE.Vector3(...(TG.gain || [1, 1, 1])).multiplyScalar(cardLit ? this.cardLight.gradeGain : 1) },   // (card_light with_grades: the grade's gain scaled, its crown terms kept)
              uTGK: { value: new THREE.Vector4(TG.contrast ?? 1, TG.pivot ?? 0.06, TG.sat ?? 1, TG.inner ?? 0) },
              uTGS: { value: new THREE.Vector4(TG.inner_mip ?? 4, TG.bottom ?? 0, TG.inner_lo ?? 0.35, TG.bark ?? 1) } };
            if (grade[0] === 'tree_grade') this.treeGradeU = GU.tree_grade;
            (this.treeGradeLog ||= []).push(o.name);
          }
          const tgU = tgOn ? this.gradeU[grade[0]] : null;
          nm.onBeforeCompile = (sh, r) => {
            sway(sh, r); if (imp) impostorShader(sh, clip, IMP_FADE_OFF ? null : this.cfg.impostor_fade || (IMP_FADE_Q === '1' ? { near: 1.2, far: 3.0, max_h: 2.5 } : null)); this.cloudShader(sh, 'outgoingLight *= 1.0 - uSunFrac * (1.0 - cloudLit(vCW));');
            sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', 'if (fclip(vCW)) discard;\n#include <alphatest_fragment>');
            if (cardLit) {   // card_light: the card's own measured light, by height in its plant (0.25 / 0.55 / 0.85 of it)
              sh.uniforms.uCLK = { value: this.cardLight.strength };
              sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 impL0, impL1, impL2; attribute vec2 impLY; varying vec3 vCL0, vCL1, vCL2; varying vec2 vCLY;')
                .replace('#include <fog_vertex>', '#include <fog_vertex>\n  vCL0 = impL0; vCL1 = impL1; vCL2 = impL2; vCLY = impLY;');
              sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCLK; varying vec3 vCL0, vCL1, vCL2; varying vec2 vCLY;')
                .replace('#include <opaque_fragment>', `{
                  float clh = clamp((vCW.y - vCLY.x) / max(vCLY.y, 1e-3), 0.0, 1.0);
                  vec3 cl = clh < 0.55 ? mix(vCL0, vCL1, clamp((clh - 0.25) / 0.30, 0.0, 1.0)) : mix(vCL1, vCL2, clamp((clh - 0.55) / 0.30, 0.0, 1.0));
                  outgoingLight *= mix(vec3(1.0), cl, uCLK);
                }
                #include <opaque_fragment>`);
            }
            if (tgOn) {
              Object.assign(sh.uniforms, tgU);
              sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTGGain; uniform vec4 uTGK, uTGS;')
                .replace('#include <color_fragment>', `#include <color_fragment>
                {
                  vec3 tg0 = diffuseColor.rgb, tgC = tg0;
                  // leaves (green over red and blue) take the whole grade; bark and twigs only the bark gain (uTGS.w), so
                  // trunks keep their grey-brown instead of going black under the contrast and the crown shade
                  float tgLeaf = smoothstep(0.0, 0.1, (tg0.g - max(tg0.r, tg0.b)) / max(tg0.g, 1e-4));
                  float tgL = max(dot(tgC, vec3(0.2126, 0.7152, 0.0722)), 1e-6);
                  tgC *= uTGK.y * pow(tgL / uTGK.y, uTGK.x) / tgL;                       // contrast about the pivot
                  float tgL2 = dot(tgC, vec3(0.2126, 0.7152, 0.0722));
                  tgC = max(mix(vec3(tgL2), tgC, uTGK.z), 0.0);                          // saturation
                  ${imp ? `float tgCov = mix(texture2D(map, vMapUv, uTGS.x).a, texture2D(map, vImpB, uTGS.x).a, vImpW);
                  float tgH = vImpH;` : `float tgCov = texture2D(map, vMapUv, uTGS.x).a; float tgH = 1.0;`}
                  float tgShade = (1.0 - uTGK.w * smoothstep(uTGS.z, 1.0, tgCov)) * (1.0 - uTGS.y * (1.0 - smoothstep(0.0, 0.7, tgH)));
                  diffuseColor.rgb = mix(tg0 * uTGS.w, tgC * uTGGain * tgShade, tgLeaf);
                }`);
            }
            if (!shadeIt) return;
            Object.assign(sh.uniforms, U, uSF);
            if (imp) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec4 vImpTC;')
              .replace('#include <fog_vertex>', '#include <fog_vertex>\n  vImpTC = vec4(impCtr, impQ.z * length(modelMatrix[1].xyz));');
            sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uImpShade; uniform vec4 uImpShadeB, uImpShadeK; uniform vec3 uImpSF;${imp ? '\nvarying vec4 vImpTC;' : ''}
              float impShadeAt(vec2 p) { vec2 t = (p - uImpShadeB.xy) / (uImpShadeB.zw - uImpShadeB.xy);
                return (t.x > 0.0 && t.y > 0.0 && t.x < 1.0 && t.y < 1.0) ? texture2D(uImpShade, t).r : 1.0; }`)
              .replace('#include <opaque_fragment>', `if (uImpShadeK.x > 0.5) {
                float impSh = impShadeAt(vCW.xz + uImpShadeK.zw);
                ${imp ? `if (uImpSF.z > 0.0) { impSh = 0.0; float impR = vImpTC.w * uImpSF.z;
                  for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; impSh = max(impSh, impShadeAt(vImpTC.xz + uImpShadeK.zw + impR * vec2(cos(a), sin(a)))); } }` : ''}
                outgoingLight *= mix(1.0, max(impSh, uImpSF.y >= 0.0 ? uImpSF.y : uImpShadeK.y), uImpSF.x);
              }
              #include <opaque_fragment>`);
          };
          // (r32 candidate, 2026-12-09; note_by: claude) what this card's shader patch depends on beyond its key, for the headset's
          // texture-array merge (xrarray.js): materials with the same value (and the same everything else but the picture) draw alike
          nm.userData.xrArrKey = `imp${imp ? 1 : 0}|clip${clip}|grade${grade ? grade[0] : '-'}|shade${shadeIt ? 1 : 0}|tree${treeShade ? 1 : 0}|cl${cardLit ? 1 : 0}`;
          if (imp) nm.customProgramCacheKey = () => `sway0.16imp${clip}${shadeIt ? 'is' : ''}${tgOn ? 'tg' : ''}${cardLit ? 'cl' : ''}`;
          else if (shadeIt || tgOn) nm.customProgramCacheKey = () => `sway0.16${shadeIt ? 'is' : ''}${tgOn ? 'tg' : ''}`;
          return nm;
        });
        if (imp) o.frustumCulled = false;   // the cards move in the shader: the static bounds no longer hold them
        o.userData.noCollide = true; o.castShadow = false;
      } else if (/water/i.test([].concat(o.material)[0]?.name || '')) {
        o.material = this.makeWater();
      }
    });
    await Promise.all(jobs);
    this.counts = counts;

    const fogC = new THREE.Color().setRGB(...(light.fog_rgb_linear || [0.6, 0.6, 0.6]), THREE.LinearSRGBColorSpace);
    // the sky dome: the scene's own sky (same HDRI, rotation, clamp and strength as the bake), its own still clouds
    // softened, and the moving cloud layer over it (the plane the cloud shadows come from)
    if (light.sky) {
      this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(500, 64, 32), this.skyMaterial(fogC));
      this.skyDome.renderOrder = -10; this.skyDome.name = 'sky_dome'; this.skyDome.userData.noCollide = true;
      this.scene.add(this.skyDome);
    }
    this.fogColour = fogC;
    this.scene.background = fogC.clone();
    // ?fog=near,far (metres) to compare (2026-11-17: the author asked for more fog without a bake)
    { const fq = new URLSearchParams(location.search).get('fog'); if (fq) { const [n, f] = fq.split(',').map(Number); if (f > n) { this.cfg.fog.near_m = n; this.cfg.fog.far_m = f; } } }
    this.scene.fog = new THREE.Fog(fogC.clone(), this.cfg.fog.near_m, this.cfg.fog.far_m);
    await this.buildBackdrop(L).catch((e) => this.problems?.warn(`backdrop: ${e.message || e}`));
    this.buildLamps();

    // the sun, for the people (dynamic): the bake's units. Cycles: white face-on to a sun of strength S = S;
    // three: radiance = albedo x intensity / pi, so intensity = pi x S. The sky's level-ground share likewise.
    const s = light.sun || {};
    if (this.sunLight && s.strength) {
      this.sunLight.color.setRGB(...(s.rgb || [1, 1, 1]), THREE.LinearSRGBColorSpace);
      this.sunBase = Math.PI * s.strength * this.cfg.characters.sun;
      this.sunLight.intensity = this.sunBase;
    }
    if (this.hemiLight) {
      this.hemiLight.color.copy(fogC).multiplyScalar(1 / Math.max(fogC.r, fogC.g, fogC.b, 1e-3));
      this.hemiLight.groundColor.setRGB(0.32, 0.27, 0.18, THREE.LinearSRGBColorSpace);
      this.hemiBase = Math.PI * (s.strength || 3) * Math.sin(THREE.MathUtils.degToRad(s.elevation_deg || 44)) / 2.6 * this.cfg.characters.sky;
      this.hemiLight.intensity = this.hemiBase;
    }

    this.buildShafts();
    this.forestLog = { main: this.buildForestShafts(this.env.scene, 'main', this.cfg.forest_shafts) };
    this.buildSparkles();
    this.buildDust();
    this.buildComposer();
    // (all layers, 2026-11-30: the headset's merge, xr.js xrMerge, moves the original roof meshes to a layer no camera draws;
    // this ray tests only its own list of them, this.roofs, so it must see that layer, and never tests the merged copies)
    this.ray = new THREE.Raycaster(); this.ray.far = 30; this.ray.layers.enableAll();
  }

  // ---------- passing clouds: the field, its uniforms (shared with the ground cover), and a CPU copy for the people
  setupClouds() {
    const c = this.cfg.clouds, N = c.field_px || 512;
    // the field's own spread at W = 0 (for the CDF that makes 'cover' a clear fraction)
    let m = 0, m2 = 0; const n = 4096;
    for (let i = 0; i < n; i++) { const v = fieldFbm(((i * 0.6180339887) % 1), ((i * 0.7548776662) % 1), (i % 7) * 0.37); m += v; m2 += v * v; }
    m /= n; this.fieldMu = m; this.fieldSig = Math.sqrt(Math.max(m2 / n - m * m, 1e-6));
    this.fieldRT = new THREE.WebGLRenderTarget(N, N, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    this.fieldMat = new THREE.ShaderMaterial({
      uniforms: { uW: { value: 0 }, uMu: { value: this.fieldMu }, uSig: { value: this.fieldSig } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: FIELD_GLSL, depthTest: false, depthWrite: false,
    });
    this.fieldQuad = new FullScreenQuad(this.fieldMat);
    this.fieldW = -1;
    this.cloudU = {
      uCloudTex: { value: this.fieldRT.texture }, uCloudOff: { value: new THREE.Vector2() }, uSunTo: { value: this.sunToward() },
      uCloudSize: { value: c.size_m }, uCloudH: { value: c.height_m }, uCov: { value: c.cover }, uSoft: { value: c.soft },
      uDark: { value: c.dark }, uCloudOn: { value: c.on ? 1 : 0 }, uSunFrac: { value: c.sun_frac },
      uThin: { value: this.cloudVarOff ? 1 : (c.thin ?? 1) }, uDetail: { value: this.cloudVarOff ? 0 : (c.detail ?? 0) },
      uCloudHere: { value: 1 },   // the sun's light at the eye (cloudHere): live-lit models divide it back out (addCloudShadows)
      uTreeMask: { value: whiteTexture() }, uTreeBox: { value: new THREE.Vector4(0, 0, 1, -1e4) }, uTreeOn: { value: 0 },
      // the people on the baked ground (peopleShadows): off until a frame sets them
      uPMap: { value: whiteTexture() }, uPMat: { value: new THREE.Matrix4() }, uPK: { value: new THREE.Vector4(0, 0, 0, 0) },
      uPC: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, -1e4, 0, 1)) }, uPCk: { value: new Array(24).fill(0) },
      uPAO: { value: new THREE.Vector2(0, 0.6) },
      uFClip: { value: whiteTexture() }, uFClipB: { value: new THREE.Vector4(0, 0, 1, 1) }, uFClipOn: { value: 0 }, uFClipK: { value: new THREE.Vector2(15, 10) }, uFCam: { value: 0 },   // setFoliageClip
    };
    this.standInU = { value: c.stand_in_irr };
    const a = THREE.MathUtils.degToRad(c.wind_deg);
    this.windV = new THREE.Vector2(Math.sin(a), -Math.cos(a)).multiplyScalar(c.wind_mps);   // three x = E, z = -N
    this.cloudHere = 1; this.sunVisible = 1;
    this.shared.cloud = { uniforms: this.cloudU, glsl: CLOUD_GLSL };
    this.drawField(0);
  }

  // re-make the field at W (the colour ramp is applied where it is sampled)
  drawField(w) {
    if (Math.abs(w - this.fieldW) < 1e-6) return;
    this.fieldW = w; this.fieldMat.uniforms.uW.value = w;
    const r = this.renderer;
    monoPass(r, () => { r.setRenderTarget(this.fieldRT); this.fieldQuad.render(r); });   // its own camera, not the headset's
  }

  // foliage inside the buildings (2026-11-25, the author's screenshot of tree leaves in a room's corner): a turning card stands
  // on a quad through its tree's centre, so seen obliquely from a room it swings through the wall when the tree is closer to it
  // than half its card (the Tilias 1.4 m off the Bungalow's east wall: 10 m cards); and the hero young banyan's crown reaches
  // into the Bungalow's west wing below its ceiling (6476 vertices, measured on the 2026-11-25 export):
  // fps = [{ poly: [[x, z], ...] (three x, z), top (m, the ceiling) }] drawn into a mask (px m a texel); a hero leaf or a card
  // pixel inside a footprint and under its ceiling is not drawn (fclip). Above the ceiling (the roof space) it stays, so a
  // crown over a roof still shows above the slope. Only where there is a roof: with the walk collider, a 0.25 m cell counts
  // when a ray straight up from 0.6 m over the floor meets something within 8 m (the key map's Bungalow outline holds its
  // open yard, where the young banyan's leaves may hang). ?fclip=0 off
  // grow (m, 2026-11-27): each footprint widened by this much, still only where a roof is found. The key map's outlines
  // stop ~0.2-0.4 m short of the walls (the soy sauce crate room's south wall: outline z 1084.3, wall 1083.9-1084.1), and
  // the hero lime mk_059's leaves showed in that strip inside the room (the author: "the tree in the soy sauce crate room
  // still populates through the wall"). ?fgrow=<m> to compare (0 = the outlines as drawn)
  // opts (2026-11-29, Shek Tsai Leng; the author: "we need to have the foliage clip check here as well even though they cant be
  // seen from inside they still shouldnt go inside walls"; note_by: claude): { base, range } (m) the ceiling code's span (the
  // welfare centre's 15 + 10: its floor slab is +15.30 mPD; Shek Tsai Leng's ground is ~8-12 mPD, so 5 + 15 there);
  // ceiling: 'collider' = each footprint's ceiling read per 0.25 m cell from the walk collider (a ray down from the sky meets
  // the roof, a second ray from under it meets the floor, a ray up from 0.6 m over that floor meets the ceiling; no ceiling
  // within 8 m = open, not clipped) in place of a fixed top per footprint. A negative grow SHRINKS each footprint by that much
  // (Shek Tsai Leng's outlines are its ROOFS, eaves included: the potted plants along the lane stand under the eaves)
  setFoliageClip(fps, px = 0.05, floorY = 15.3, grow = 0.45, opts = {}) {
    const q = new URLSearchParams(location.search); if (q.has('fgrow')) grow = +q.get('fgrow') || 0;
    const U = this.cloudU; if (!U || !fps?.length || q.get('fclip') === '0') return null;
    const base = opts.base ?? 15, range = opts.range ?? 10, byCol = opts.ceiling === 'collider' && !!this.collider;
    const down = new THREE.Vector3(0, -1, 0), ceil = new Map();
    const ceilingAt = (x, z) => {   // (byCol) the ceiling's height over this cell, or null where none within 8 m of a floor
      const cx = (Math.floor(x / 0.25) + 0.5) * 0.25, cz = (Math.floor(z / 0.25) + 0.5) * 0.25, k = cx + ',' + cz;
      if (ceil.has(k)) return ceil.get(k);
      let c = null;
      const top = this.collider.raycast(new THREE.Vector3(cx, 200, cz), down, 400);
      if (top) {
        const fl = this.collider.raycast(new THREE.Vector3(cx, top.point.y - 0.3, cz), down, 30);
        if (fl) { const up2 = this.collider.raycast(new THREE.Vector3(cx, fl.point.y + 0.6, cz), new THREE.Vector3(0, 1, 0), 8); if (up2) c = up2.point.y; }
      }
      ceil.set(k, c); return c;
    };
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const f of fps) for (const [x, z] of f.poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    x0 -= 1 + grow; z0 -= 1 + grow; x1 += 1 + grow; z1 += 1 + grow;
    const W = Math.ceil((x1 - x0) / px), H = Math.ceil((z1 - z0) / px), d = new Uint8Array(W * H);
    const near = (P, x, z) => { for (let i = 0, j = P.length - 1; i < P.length; j = i++) {   // within grow of an edge
      const [xi, zi] = P[i], [xj, zj] = P[j], ex = xj - xi, ez = zj - zi, L2 = ex * ex + ez * ez || 1;
      const s = Math.max(0, Math.min(1, ((x - xi) * ex + (z - zi) * ez) / L2)), dx = x - xi - s * ex, dz = z - zi - s * ez;
      if (dx * dx + dz * dz < grow * grow) return true; } return false; };
    const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, zi] = P[i], [xj, zj] = P[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; }
      return grow < 0 ? c && !near(P, x, z) : c || (grow > 0 && near(P, x, z)); };
    let n = 0, open = 0;
    const col = this.collider, up = new THREE.Vector3(0, 1, 0), o = new THREE.Vector3(), roof = new Map();
    const roofed = (x, z) => {
      if (!col) return true;
      const k = Math.floor(x / 0.25) + ',' + Math.floor(z / 0.25);
      if (!roof.has(k)) roof.set(k, !!col.raycast(o.set((Math.floor(x / 0.25) + 0.5) * 0.25, floorY + 0.6, (Math.floor(z / 0.25) + 0.5) * 0.25), up, 8));
      return roof.get(k);
    };
    for (const f of fps) {
      const code = (top) => Math.max(1, Math.min(255, Math.round((top - base) / range * 255)));
      const v = byCol ? 0 : code(f.top);
      const g = Math.max(grow, 0);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, z] of f.poly) { a0 = Math.min(a0, x - g); a1 = Math.max(a1, x + g); b0 = Math.min(b0, z - g); b1 = Math.max(b1, z + g); }
      for (let j = Math.max(0, Math.floor((b0 - z0) / px)); j <= Math.min(H - 1, Math.ceil((b1 - z0) / px)); j++)
        for (let i = Math.max(0, Math.floor((a0 - x0) / px)); i <= Math.min(W - 1, Math.ceil((a1 - x0) / px)); i++) {
          const x = x0 + (i + 0.5) * px, z = z0 + (j + 0.5) * px;
          if (!inside(f.poly, x, z)) continue;
          if (byCol) {
            const c = ceilingAt(x, z);
            if (c === null) { open++; continue; }
            d[j * W + i] = Math.max(d[j * W + i], code(c - 0.05)); n++;
            continue;
          }
          if (!roofed(x, z)) { open++; continue; }
          d[j * W + i] = Math.max(d[j * W + i], v); n++;
        }
    }
    const t = new THREE.DataTexture(d, W, H, THREE.RedFormat, THREE.UnsignedByteType);
    t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    U.uFClip.value = t; U.uFClipB.value.set(x0, z0, x1, z1); U.uFClipOn.value = 1; U.uFClipK.value.set(base, range);
    this.fclipCpu = q.get('fcam') === '0' ? null : { d, W, H, x0, z0, px, base, range };   // (update: is the eye inside a room)
    return { footprints: fps.length, size: [W, H], texels: n, open_texels: open, roof_test: !!col, grow, base, range, ceiling: byCol ? 'collider' : 'fixed', cells: ceil.size };
  }

  // a material's shader: the world position to the fragment, the cloud functions, and (body) a line before the output
  // the impostor cards' baked shade (2026-11-19): shade = groundMapsFromScene(...).shade over every baked surface (R: the
  // baked irradiance over open sun); sampled off_m toward the sun from each card pixel, so a plant's own baked shadow on
  // the ground (it falls away from the sun) doesn't darken it; floor: the least it keeps. cfg: scene file atmosphere.impostor_shade
  setImpostorShade(shade, cfg = {}) {
    if (!this.impShadeU || !shade?.texture) return null;
    const to = this.sunToward(), h = Math.hypot(to.x, to.z) || 1, off = cfg.off_m ?? 0.8;
    const [x0, z0, x1, z1] = shade.bounds;
    this.impShadeU.uImpShade.value = shade.texture;
    this.impShadeU.uImpShadeB.value.set(x0, z0, x1, z1);
    this.impShadeU.uImpShadeK.value.set(1, cfg.floor ?? 0.2, to.x / h * off, to.z / h * off);
    return { off_m: off, floor: cfg.floor ?? 0.2 };
  }

  cloudShader(sh, body = '') {
    Object.assign(sh.uniforms, this.cloudU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vCW;\n${CLOUD_GLSL}`);
    if (body) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `${body}\n\t#include <opaque_fragment>`);
  }

  // the cloud shadows on a live-lit model (no bake: the present's preview, until the present is baked): the sun's direct
  // light per pixel times cloudLit, divided by the sun light's own dimming at the eye (update() scales the sun light by
  // cloudHere for the people), so the shadow's edge sweeps across the ground instead of the whole model dimming at once
  addCloudShadows(root) {
    let n = 0;
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m || m.userData.cloudShadows || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) continue;
        const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
        m.onBeforeCompile = (sh, r) => {
          prev?.call(m, sh, r);
          this.cloudShader(sh);
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uCloudHere;')
            .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
            float cl = cloudLit(vCW) / max(uCloudHere, 0.05);
            reflectedLight.directDiffuse *= cl; reflectedLight.directSpecular *= cl;`);
        };
        m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|cloudsh';
        m.userData.cloudShadows = true; m.needsUpdate = true; n++;
      }
    });
    return n;
  }

  // the cloud amount (0 clear .. 1 cloud) over a point, along the line to the sun: as the shaders' cloudAmt(cloudXZ(p))
  fieldAt(u, v) { return 0.5 + 0.5 * erfA((fieldFbm(u, v, this.fieldW) - this.fieldMu) / (this.fieldSig * Math.SQRT2)); }

  cloudAmtAt(p) {
    const u = this.cloudU, s = u.uSunTo.value;
    const k = (u.uCloudH.value - p.y) / Math.max(s.y, 0.12), fr = (x) => x - Math.floor(x);
    const x = fr((p.x + s.x * k - u.uCloudOff.value.x) / u.uCloudSize.value), z = fr((p.z + s.z * k - u.uCloudOff.value.y) / u.uCloudSize.value);
    // texture v runs with three z here as in the shaders (uv = q / size); the render target's row 0 is v = 0
    let n = this.fieldAt(x, z);
    if (u.uDetail.value) n += u.uDetail.value * (this.fieldAt(fr(x * 3.7 + 0.37), fr(z * 3.7 + 0.61)) - 0.5);   // as the shader's finer sample
    const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    const edge = ss(u.uCov.value - u.uSoft.value, u.uCov.value + u.uSoft.value, n);
    const thick = u.uThin.value + (1 - u.uThin.value) * ss(u.uCov.value, 1, n);
    return u.uCloudOn.value * edge * thick;
  }

  skyMaterial(fogC) {
    const sk = this.cfg.clouds.sky || {}, s = this.light.sun || {};
    const sunC = new THREE.Color(...(s.rgb || [1, 0.9, 0.76])).multiplyScalar(s.strength || 3);
    return new THREE.ShaderMaterial({
      uniforms: { map: { value: this.skyTex }, uInvEnc: { value: 1 / this.enc }, uSoften: { value: sk.soften_hdri ?? 0.45 }, uOpacity: { value: sk.opacity ?? 0.9 }, uBlur: { value: sk.blur ?? 1.5 },
        uLitC: { value: fogC.clone().multiplyScalar(1.2 * (sk.lit ?? 1)).add(sunC.clone().multiplyScalar(0.1 * (sk.lit ?? 1))) },
        uShadeC: { value: fogC.clone().multiplyScalar(sk.shade ?? 0.55) }, uSunC: { value: sunC }, ...this.cloudU },
      vertexShader: 'varying vec2 vUv; varying vec3 vDir; void main() { vUv = uv; vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${CLOUD_GLSL}
        uniform sampler2D map; uniform float uInvEnc, uSoften, uOpacity, uBlur; uniform vec3 uLitC, uShadeC, uSunC;
        varying vec2 vUv; varying vec3 vDir;
        void main() {
          vec3 sky = mix(texture2D(map, vUv).rgb, texture2D(map, vUv, 4.0).rgb, uSoften) * uInvEnc;   // the HDRI's still clouds softened
          vec3 d = normalize(vDir);
          if (d.y > 0.005 && uCloudOn > 0.0) {
            vec2 q = cameraPosition.xz + d.xz * (uCloudH - cameraPosition.y) / d.y;
            float n = texture2D(uCloudTex, (q - uCloudOff) / uCloudSize, uBlur).r;   // a coarser mip: no fine cotton overhead
            float c = smoothstep(uCov - uSoft, uCov + uSoft * 2.5, n), thick = smoothstep(uCov, 1.0, n);
            float mu = max(dot(d, uSunTo), 0.0);
            vec3 col = mix(uLitC, uShadeC, thick * 0.85) + uSunC * 0.07 * pow(mu, 12.0) * (1.0 - thick);   // a bright rim near the sun
            col = mix(sky, col, 0.25 + 0.75 * smoothstep(0.02, 0.3, d.y));                                   // far clouds sink into the haze
            sky = mix(sky, col, c * uOpacity * min(uCloudOn, 1.0) * smoothstep(0.005, 0.06, d.y));   // uCloudOn < 1: fading in
          }
          // steeply below the horizon the dome is only ever seen through a crack in the ground (a paving piece's edge, 2026-11-15:
          // the author's white slivers): there it is dark earth, not pale sky. The far horizon (a degree or so down) is untouched
          sky = mix(sky, uShadeC * vec3(0.16, 0.15, 0.10), smoothstep(-0.06, -0.2, d.y));
          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
  }

  // ---------- the distant backdrop (bake handoff section 7): the site beyond the export radius, rendered in Blender under
  // this scene's sun and sky (prompt_f_bake.py --stage backdrop) as 8 perspective tiles; here an octagonal ring of 8 flat
  // panels round the render's eye (exact from there), one draw call, unlit, alpha cut where the sky shows, under the haze
  // the bulbs in the enamel pendants (scene_light.json 'lamps', tier inferred): their light is baked into the lightmaps,
  // the shades are in the glb; here only the glowing bulb under each shade (unlit, in the bake's units: indoors the
  // exposure is ~x18, so 0.5 shows near 9 and blooms a little). One draw call.
  buildLamps() {
    const L = this.light.lamps;
    if (!L?.items?.length) return;
    const bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 12, 8),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...L.rgb).multiplyScalar(0.5), fog: false }), L.items.length);
    const m = new THREE.Matrix4();
    L.items.forEach((it, i) => bulb.setMatrixAt(i, m.makeTranslation(...it.p)));
    bulb.frustumCulled = false; bulb.userData.tier = L.tier; bulb.userData.note = L.note;
    this.scene.add(bulb); this.lamps = { bulb };
  }

  async buildBackdrop(L) {
    const name = this.cfg.backdrop?.json || this.light.backdrop;
    if (!name) return;
    const r = await fetch(new URL(name, this.baseUrl), { cache: 'no-cache' });
    if (!r.ok) { this.problems?.warn(`backdrop ${name}: ${r.status}`); return; }
    const bd = await r.json();
    const tex = await loadTex(L, new URL(bd.image, this.baseUrl).href);
    tex.flipY = true; tex.anisotropy = 4; tex.needsUpdate = true;
    const max = this.renderer.capabilities.maxTextureSize;
    if (bd.size_px[0] > max) this.problems?.warn(`backdrop: ${bd.size_px[0]} px is over this GPU's ${max}`);
    const R = this.cfg.backdrop.radius_m, n = bd.tiles, half = Math.PI / n, th = Math.tan(half);
    const [ex, ey, ez] = bd.eye_three, pos = [], uv = [], idx = [];
    for (let i = 0; i < n; i++) {
      const az = i * 2 * half, f = [Math.sin(az), -Math.cos(az)], rt = [Math.cos(az), Math.sin(az)];   // forward, camera right (three x, z)
      const cx = ex + R * f[0], cz = ez + R * f[1], k = pos.length / 3;
      for (const [su, sv] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        pos.push(cx + su * R * th * rt[0], ey + R * (sv ? bd.tan_hi : bd.tan_lo), cz + su * R * th * rt[1]);
        uv.push((i + (su + 1) / 2) / n, sv);
      }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const f = this.cfg.fog, e = THREE.MathUtils.clamp((R * 0.82 - f.near_m) / (f.far_m - f.near_m), 0, 1);   // three's fog: smoothstep(near, far, depth)
    const haze = Math.min(1, e * e * (3 - 2 * e) + (this.cfg.backdrop.haze_extra ?? 0));
    this.backdropHaze0 = haze;   // (setMood eases the far haze up from here)
    this.backdropMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, uInvEnc: { value: 1 / (bd.encode || this.enc) }, uFogC: { value: this.fogColour }, uHaze: { value: haze }, ...this.cloudU },
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${CLOUD_GLSL}
        uniform sampler2D map; uniform float uInvEnc, uHaze; uniform vec3 uFogC; varying vec2 vUv; varying vec3 vW;
        void main() {
          vec4 t = texture2D(map, vUv);
          if (t.a < 0.5) discard;
          vec3 c = t.rgb * uInvEnc * (1.0 - uSunFrac * 0.7 * (1.0 - cloudLit(vW)));   // passing cloud shadows, a little
          gl_FragColor = vec4(mix(c, uFogC, uHaze), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide, fog: false,
    });
    this.backdrop = new THREE.Mesh(g, this.backdropMat);
    this.backdrop.name = 'backdrop_ring'; this.backdrop.userData = { noCollide: true, tier: bd.tier }; this.backdrop.frustumCulled = false;
    this.scene.add(this.backdrop);
    this.backdropInfo = { tiles: n, size: bd.size_px, radius_m: R, haze: +haze.toFixed(2) };
  }

  // ---------- sun shafts: an open prism from each lit opening, along the sun, additive and soft-edged
  buildShafts() {
    const c = this.cfg.shafts;
    const mat = new THREE.ShaderMaterial({
      uniforms: { uColour: { value: new THREE.Color(...c.colour) }, uI: { value: c.intensity }, uTime: this.shared.uTime, uIndoor: { value: 0 } },
      vertexShader: `attribute vec2 st; varying vec2 vSt; varying vec3 vW;
        void main() { vSt = st; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 uColour; uniform float uI, uTime, uIndoor; varying vec2 vSt; varying vec3 vW;
        void main() {
          float along = clamp(vSt.y, 0.0, 1.0);                  // 0 at the opening, 1 at the shaft's end (clamped:
                                                                 // a hair over 1 made pow() NaN, a dashed black edge)
          float edge = smoothstep(0.0, 0.22, vSt.x) * (1.0 - smoothstep(0.78, 1.0, vSt.x));   // edges in order (a reversed smoothstep is undefined in GLSL, 2026-11-17)
          float fade = pow(1.0 - along, 1.6) * smoothstep(0.0, 0.08, along);
          float flick = 0.85 + 0.15 * sin(uTime * 0.7 + vW.x * 1.3 + vW.z * 0.9);
          float a = uI * edge * fade * flick * (0.35 + 0.65 * uIndoor);
          gl_FragColor = vec4(uColour * a, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    this.shaftMat = mat;
    this.env.scene.updateMatrixWorld(true);
    this.env.scene.traverse((o) => {
      if (!/^fx_shaft_/.test(o.name)) return;
      const ud = o.userData, q = new THREE.Quaternion(), p = new THREE.Vector3();
      o.getWorldQuaternion(q); o.getWorldPosition(p);
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q), ay = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
      const d = fromBlender(ud.dir_blender).normalize(), len = ud.length || 4;
      const hw = (ud.w || 1) / 2, hh = (ud.h || 2) / 2;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => p.clone().addScaledVector(ax, i * hw).addScaledVector(ay, j * hh));
      const pos = [], st = [];
      for (let k = 0; k < 4; k++) {          // the four side faces of the prism
        const a = corners[k], b = corners[(k + 1) % 4];
        const a2 = a.clone().addScaledVector(d, len), b2 = b.clone().addScaledVector(d, len);
        pos.push(...a.toArray(), ...b.toArray(), ...b2.toArray(), ...a.toArray(), ...b2.toArray(), ...a2.toArray());
        st.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('st', new THREE.Float32BufferAttribute(st, 2));
      const m = new THREE.Mesh(g, mat); m.name = 'fxmesh_' + o.name; m.userData.noCollide = true; m.renderOrder = 5;
      m.frustumCulled = false;
      this.scene.add(m);
      this.shafts.push({ origin: p, ax, ay, d, len, hw, hh, mesh: m });
    });
  }

  // ---------- canopy light shafts (overnight 2026-11-13; the author: "light shafts through the trees" that come and go
  // with the clouds, the Ocarina of Time remake's woods as the benchmark; analogue tier). Where: the crowns of the loaded
  // model itself (hero trees' bounds, impostor cards' centres and sizes, or meshes named by crown_match), never typed.
  // Each shaft hangs from a crown's underside on its sun side and runs down along the sun to the ground (a ray onto the
  // model); dropped where a building stands between it and the sun, or where it would run over open ground
  // (max_len_m). One instanced draw: a soft ribbon turned to the camera about its own axis, faded at both ends, with a
  // slow drift; its brightness is the clear sky over its top (cloudAmt), so it shows only when a gap in the clouds passes.
  crownsOf(root, cfg) {
    const out = [], box = new THREE.Box3(), v = new THREE.Vector3(), re = new RegExp(cfg.crown_match || 'tree|Tree');
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const ud = o.userData || {}, pd = o.parent?.userData || {};
      const g = o.geometry;
      if (g.attributes.impC && g.attributes.impQ) {          // impostor cards: one per tree (impostorAttrs)
        const C = g.attributes.impC, Q = g.attributes.impQ, seen = new Set();
        for (let i = 0; i < C.count; i++) {
          const key = `${C.getX(i).toFixed(2)},${C.getZ(i).toFixed(2)}`;
          if (seen.has(key)) continue; seen.add(key);
          v.set(C.getX(i), C.getY(i), C.getZ(i)).applyMatrix4(o.matrixWorld);
          const S = Q.getZ(i);
          out.push({ x: v.x, z: v.z, r: 0.33 * S, yb: v.y - S / 2 + 0.38 * S, yt: v.y + S / 2, kind: 'card' });
        }
        return;
      }
      const hero = (ud.baked || pd.baked) === 'vertex';
      if (!hero && !re.test(o.name) && !re.test(o.parent?.name || '')) return;
      box.setFromObject(o);
      const sz = box.getSize(new THREE.Vector3());
      if (sz.y < 2.5) return;
      if (Math.max(sz.x, sz.z) < 14) {                       // one tree
        out.push({ x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, r: 0.4 * Math.max(sz.x, sz.z),
          yb: box.min.y + 0.38 * sz.y, yt: box.max.y, kind: hero ? 'hero' : 'mesh' });
        return;
      }
      // a merged mesh of many trees (the present preview's trees): crowns as 4 m cells of its vertices
      const pos = g.attributes.position, cells = new Map();
      for (let i = 0; i < pos.count; i += 3) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const k = `${Math.floor(v.x / 4)},${Math.floor(v.z / 4)}`;
        const c = cells.get(k) || { lo: Infinity, hi: -Infinity, x: 0, z: 0, n: 0 };
        c.lo = Math.min(c.lo, v.y); c.hi = Math.max(c.hi, v.y); c.x += v.x; c.z += v.z; c.n++; cells.set(k, c);
      }
      for (const c of cells.values()) {
        if (c.hi - c.lo < 3 || c.n < 8) continue;
        out.push({ x: c.x / c.n, z: c.z / c.n, r: 2.0, yb: c.lo + 0.45 * (c.hi - c.lo), yt: c.hi, kind: 'cell' });
      }
    });
    return out;
  }

  buildForestShafts(root, key, cfg0) {
    const cfg = { ...DEFAULTS.forest_shafts, ...(cfg0 || {}) };
    if (!cfg.on || !root) return { key, on: false };
    const sunTo = this.sunToward(), down = sunTo.clone().negate();
    const sh = new THREE.Vector3(sunTo.x, 0, sunTo.z).normalize();
    const cen = new THREE.Vector3(cfg.centre_EN[0] - 828000, 0, 841430 - cfg.centre_EN[1]);
    const crowns = this.crownsOf(root, cfg);
    const solid = [];                                          // what a shaft may hit or be blocked by: not foliage
    const re = new RegExp(cfg.crown_match || 'tree|Tree');
    root.traverse((o) => { if (o.isMesh && !o.userData.noCollide && !(o.geometry.attributes.impC) && !re.test(o.name) && !/^sky_dome|^fx/.test(o.name)) solid.push(o); });
    const rc = new THREE.Raycaster(); rc.firstHitOnly = true; rc.layers.enableAll();   // (its own list of meshes, whatever layer: 2026-11-30)
    const cand = [];
    for (const c of crowns) {
      const d = Math.hypot(c.x - cen.x, c.z - cen.z);
      if (d < cfg.range_m[0] || d > cfg.range_m[1]) continue;
      // just under the crown's leaves, on its side towards the walk area: seen from where the player walks, not through
      // the impostor's foliage (which hid shafts started inside the crown, 2026-11-13 test)
      const toC = new THREE.Vector3(cen.x - c.x, 0, cen.z - c.z).normalize();
      const start = new THREE.Vector3(c.x + toC.x * 0.55 * c.r, c.yb - 0.3, c.z + toC.z * 0.55 * c.r);
      rc.set(start, down); rc.far = cfg.max_len_m;
      const g = rc.intersectObjects(solid, false)[0];
      if (!g || g.distance < 1.5) continue;                     // over open ground or nothing under it: no shaft
      // under the canopy all the way down (the author: nothing in open air): a quarter, half and three quarters of the way
      // down, the shaft must stand inside some crown's footprint and below its top (a woodland, not a lone tree on a lawn)
      const under = [0.25, 0.5, 0.75].every((f) => {
        const q = start.clone().addScaledVector(down, g.distance * f);
        return crowns.some(k => k.yt > q.y + 1 && (k.x - q.x) ** 2 + (k.z - q.z) ** 2 < ((k.kind === 'cell' ? 1.1 : 1.4) * k.r) ** 2);
      });
      if (!under) continue;
      rc.set(start, sunTo); rc.far = 80;
      if (rc.intersectObjects(solid, false).length) continue;   // a building between it and the sun
      cand.push({ start, len: g.distance, d, c });
    }
    cand.sort((a, b) => a.d - b.d);
    const pick = [];
    for (const k of cand) {
      if (pick.length >= cfg.count) break;
      if (pick.some(p => p.start.distanceTo(k.start) < cfg.spacing_m)) continue;
      pick.push(k);
    }
    if (!pick.length) { this.problems?.warn(`canopy shafts (${key}): no crowns in range (${crowns.length} crowns)`); return { key, on: true, crowns: crowns.length, shafts: 0 }; }
    // each gap in a crown lets through a cluster of 3-5 near-parallel blades (review A, 2026-11-13: one rod per tree read
    // as a searchlight): own width (x 0.5-2.5), own strength, offsets across the sun's direction, the same slant
    const geo = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1, 1, 10);
    geo.index = base.index; geo.setAttribute('position', base.attributes.position);
    const across = new THREE.Vector3(sh.z, 0, -sh.x);         // horizontal, square to the sun
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const blades = [];
    for (const k of pick) {
      const n = 3 + Math.floor(rnd() * 3);
      for (let j = 0; j < n; j++) {
        const off = (rnd() - 0.5) * 1.6, along = (rnd() - 0.5) * 0.6;
        const s0 = k.start.clone().addScaledVector(across, off).addScaledVector(sh, along);
        blades.push([s0, k.len * (0.9 + 0.2 * rnd()), cfg.width_m * (0.5 + 2.0 * rnd()), rnd()]);
      }
    }
    const st = new Float32Array(blades.length * 3), pr = new Float32Array(blades.length * 3);
    blades.forEach((b, i) => { st.set(b[0].toArray(), i * 3); pr.set([b[1], b[2], b[3]], i * 3); });
    geo.setAttribute('aStart', new THREE.InstancedBufferAttribute(st, 3)); geo.setAttribute('aP', new THREE.InstancedBufferAttribute(pr, 3));
    geo.instanceCount = blades.length;
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...this.cloudU, uDir: { value: down.clone() }, uI: { value: 0 }, uCol: { value: new THREE.Color(...cfg.colour) }, uTime: this.shared.uTime },
      vertexShader: `${CLOUD_GLSL}
        attribute vec3 aStart, aP; uniform vec3 uDir; varying vec2 vUv; varying float vLit, vPh, vNear, vSide, vPhase;
        void main() {
          float t = position.y + 0.5;                                  // 0 at the crown, 1 on the ground
          vec3 p = aStart + uDir * t * aP.x;
          vec3 toCam = normalize(cameraPosition - p);
          vec3 side = normalize(cross(uDir, toCam) + vec3(1e-4, 0.0, 0.0));
          vSide = 1.0 - pow(abs(dot(uDir, toCam)), 4.0);             // seen along its axis, a ribbon is a streak: fade it
          float cs = dot(-toCam, -uDir);                               // looking towards the sun: forward scattering
          vPhase = 0.5 + 2.5 * pow(0.5 + 0.5 * cs, 2.0);                // x3 into the sun, x0.5 away (review A)
          p += side * position.x * aP.y * (0.75 + 0.5 * t);           // a little wider as it falls
          vUv = vec2(position.x + 0.5, t); vPh = aP.z;
          vLit = 1.0 - uCloudOn * cloudAmt(cloudXZ(aStart));           // the clear sky over its top
          // the eye's closest approach to the shaft's axis: a shaft that passes by the eye would sweep the screen as a streak
          float ta = clamp(dot(cameraPosition - aStart, uDir), 0.0, aP.x);
          vNear = smoothstep(3.5, 8.0, distance(cameraPosition, aStart + uDir * ta));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: `uniform float uI, uTime; uniform vec3 uCol; varying vec2 vUv; varying float vLit, vPh, vNear, vSide, vPhase;
        void main() {
          float x = vUv.x * 2.0 - 1.0, t = vUv.y;
          float across = exp(-x * x * 5.0) * (1.0 - smoothstep(0.85, 1.0, abs(x)));   // edges in order (2026-11-17)           // a soft Gaussian blade (review A)
          float ends = smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(0.8, 1.0, t));       // out of the leaves, down to the ground
          float own = 0.55 + 0.45 * fract(vPh * 7.31);                                  // each shaft its own strength
          float drift = 0.72 + 0.28 * sin(t * 7.0 - uTime * 0.45 + vPh * 6.283) * sin(x * 2.5 + uTime * 0.21 + vPh * 3.1);
          float a = uI * across * ends * drift * own * vLit * vNear * vSide * vPhase;
          gl_FragColor = vec4(uCol * a, 1.0);
        }`,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    const m = new THREE.Mesh(geo, mat);
    m.name = 'fx_forest_shafts_' + key; m.frustumCulled = false; m.userData.noCollide = true; m.renderOrder = 6; m.visible = false;
    m.count = blades.length;
    this.scene.add(m);
    this.shaftSets[key] = m;
    return { key, on: true, crowns: crowns.length, candidates: cand.length, shafts: pick.length, blades: blades.length,
      at: pick.map(k => [+(k.start.x + 828000).toFixed(1), +(841430 - k.start.z).toFixed(1), +k.start.y.toFixed(1), +k.len.toFixed(1), k.c.kind]) };
  }

  // a second model (the present's, loaded beside the main one) gets its own shafts, from its own crowns, with the
  // present's settings (atmosphere.eras.present.forest_shafts merged over the scene's)
  addShaftSource(root, era) {
    const c0 = this.cfg0 || this.cfg;
    const cfg = merge(c0.forest_shafts || {}, c0.eras?.[era]?.forest_shafts || {});
    const keep = this.eraSun, sun0 = c0.eras?.[era]?.sun;
    if (sun0) this.eraSun = sun0;                              // the present's sun for the placement
    const r = this.buildForestShafts(root, era, cfg);
    this.eraSun = keep;
    (this.forestLog ||= {})[era] = r;
    if (this.era) this.setEra(this.era);
    return r;
  }

  // only the markers with an active read twinkle (the scene file's reads:, not reads_parked)
  setClickable(names) {
    this.clickable = new Set(names);
    if (this.sparkles) { this.scene.remove(this.sparkles); this.sparkles.geometry.dispose(); this.sparkles = null; }
    this.buildSparkles();
  }

  // ---------- sparkles: a soft twinkle over each thing that can be read (markers plaque_*, hs_*), near the player
  buildSparkles() {
    const pts = [];
    this.env.scene.updateMatrixWorld(true);
    // a read the scene file places elsewhere (typed targets, before the scene file's marker is moved) twinkles where it is read, not
    // at the model's old marker (2026-11-27: the soy pair moved to the courtyard still twinkled on the old wall). sparkleAt(name)
    // gives that place or null; the page sets it
    this.env.scene.traverse((o) => { if (/^(plaque_|hs_)/.test(o.name) && (!this.clickable || this.clickable.has(o.name))) pts.push(this.sparkleAt?.(o.name, o) || o.getWorldPosition(new THREE.Vector3())); });
    if (!pts.length) return;
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    g.setAttribute('seed', new THREE.Float32BufferAttribute(pts.map((_, i) => (i * 0.618) % 1), 1));
    const c = this.cfg.sparkles;
    this.sparkles = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: this.shared.uTime, uEye: { value: new THREE.Vector3() }, uRange: { value: c.range_m }, uSize: { value: c.size * 900 }, uMap: { value: softDot() } },
      vertexShader: `attribute float seed; uniform float uTime, uRange, uSize; uniform vec3 uEye; varying float vA;
        void main() {
          float d = distance(position, uEye);
          vA = (1.0 - smoothstep(uRange * 0.6, uRange, d)) * (0.55 + 0.45 * sin(uTime * 2.4 + seed * 40.0));
          vec4 mv = viewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(uSize / max(-mv.z, 0.3), 3.0, 26.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D uMap; varying float vA;
        void main() { vec2 q = gl_PointCoord - 0.5; float star = max(0.0, 1.0 - 9.0 * abs(q.x * q.y) * 6.0 - length(q) * 1.4);
          float a = (texture2D(uMap, gl_PointCoord).a * 0.6 + star) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vec3(1.0, 0.95, 0.8) * a * 2.0, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }));
    this.sparkles.frustumCulled = false; this.sparkles.name = 'fx_sparkles'; this.sparkles.renderOrder = 6;
    this.scene.add(this.sparkles);
  }

  // ---------- dust / pollen: motes round the eye (wrapping), denser and brighter inside the shafts
  buildDust() {
    const c = this.cfg.dust;
    const N = c.indoor + c.outdoor + this.shafts.length * c.shaft_each;
    const pos = new Float32Array(N * 3), seed = new Float32Array(N * 4);
    let k = 0;
    for (let i = 0; i < c.indoor + c.outdoor; i++, k++) {
      seed.set([Math.random(), Math.random(), Math.random(), i < c.indoor ? 0 : 1], k * 4);   // w: 0 room dust, 1 pollen
    }
    this.shaftStart = k;
    for (const sh of this.shafts) for (let i = 0; i < c.shaft_each; i++, k++) {
      const p = sh.origin.clone().addScaledVector(sh.ax, (Math.random() * 2 - 1) * sh.hw * 0.9).addScaledVector(sh.ay, (Math.random() * 2 - 1) * sh.hh * 0.9)
        .addScaledVector(sh.d, Math.random() * sh.len * 0.85);
      pos.set(p.toArray(), k * 3); seed.set([Math.random(), Math.random(), Math.random(), 2], k * 4);   // w 2: in a shaft
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: this.shared.uTime, uEye: { value: new THREE.Vector3() }, uSize: { value: c.size * 900 }, uIndoor: { value: 0 },
        uColour: { value: new THREE.Color(...c.colour) }, uMap: { value: softDot() }, uScale: { value: 1 }, uGain: { value: 1 } },
      vertexShader: `attribute vec4 seed; uniform float uTime, uSize, uIndoor, uScale, uGain; uniform vec3 uEye; varying float vA;
        void main() {
          vec3 p = position; float kind = seed.w; float t = uTime;
          if (kind < 1.5) {                                      // round the eye, wrapped in a box (10 m rooms, 24 m outdoors)
            float B = kind < 0.5 ? 10.0 : 24.0;
            vec3 r = seed.xyz * B + vec3(sin(t * 0.07 + seed.x * 9.0), sin(t * 0.05 + seed.y * 7.0) * 0.6 - t * (kind < 0.5 ? 0.008 : 0.02), cos(t * 0.06 + seed.z * 8.0)) * (kind < 0.5 ? 0.6 : 2.0);
            p = uEye + mod(r - uEye + B * 0.5, B) - B * 0.5;
            p.y = uEye.y - 1.4 + mod(r.y - uEye.y + 1.4, kind < 0.5 ? 3.2 : 6.0);
            vA = kind < 0.5 ? 0.12 * uIndoor : 0.09 * (1.0 - uIndoor);
          } else {                                               // in a sun shaft: slow drift, sparkling
            p += vec3(sin(t * 0.13 + seed.x * 20.0), sin(t * 0.11 + seed.y * 20.0), cos(t * 0.12 + seed.z * 20.0)) * 0.12;
            vA = (0.55 + 0.45 * sin(t * (0.8 + seed.x) + seed.y * 30.0)) * 0.9 * (0.3 + 0.7 * uIndoor);
          }
          vec4 mv = viewMatrix * vec4(p, 1.0);
          float d = -mv.z; vA *= smoothstep(0.6, 1.6, d) * (1.0 - smoothstep(14.0, 22.0, d)) * uGain;
          gl_PointSize = clamp(uSize * uScale * (0.5 + seed.x) / max(d, 0.1), 1.0, 4.0 * uScale + 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uColour; varying float vA;
        void main() { float a = texture2D(uMap, gl_PointCoord).a * vA; if (a < 0.004) discard; gl_FragColor = vec4(uColour * a * 1.6, 1.0); }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.dust = new THREE.Points(g, mat); this.dust.frustumCulled = false; this.dust.name = 'fx_dust';
    this.scene.add(this.dust);
  }

  buildComposer() {
    const r = this.renderer;
    r.toneMapping = THREE.AgXToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const size = r.getSize(new THREE.Vector2());
    // MSAA in the composer's own targets (review of 2026-11-15): the canvas's antialias:true does nothing once the frame
    // goes through EffectComposer, so leaves, bars, drain slots and the ground cover's alphaToCoverage crawled without it.
    // cfg.msaa (default 4, 0 = off); r160 resolves colour AND depth (the sun rays' mask) when it blits the samples.
    const samples = Math.min(this.cfg.msaa ?? 4, r.capabilities.maxSamples ?? 4);
    this.composer = new EffectComposer(r);     // its own half-float targets at the renderer's pixel ratio
    // one scene target (graphics pass 2026-11-21): the scene pass draws into the composer's read buffer, which traded
    // places with the write buffer every frame whenever an odd number of passes swapped (1982 with sun rays: rays,
    // output, grade), so both targets carried 4x MSAA colour + depth (2 x ~66 MiB at 1600x900). Now render() swaps back
    // first, so the scene always lands in sceneRT (MSAA + the rays' depth) and the other target only ever takes
    // full-screen post quads: single-sample, no depth. ?msaa2=1 restores both (A/B).
    this.sceneRT = this.composer.renderTarget2;   // the read buffer after reset()/setSize()
    const both = typeof location !== 'undefined' && new URLSearchParams(location.search).get('msaa2') === '1';
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {   // depth for the sun rays' mask
      if (rt !== this.sceneRT && !both) continue;
      rt.samples = samples;                     // read when the target is first set up (not yet used here)
      rt.depthTexture = new THREE.DepthTexture(size.x, size.y); rt.depthTexture.type = THREE.UnsignedIntType;
    }
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (this.cfg.exposure_meter?.ref_out != null && new URLSearchParams(location.search).get('meter') !== '0') {   // ?meter=0: off, to compare   // off unless a scene calibrates it (2026-11-15: not needed for the doorway, see fog)
      this.meter = new MeterPass(this.cfg.exposure_meter.every ?? 6);
      this.composer.addPass(this.meter);
    }
    this.rays = new SunRaysPass(this.cfg.rays);
    this.rays.getDepth = () => this.sceneDepth;
    this.composer.addPass(this.rays);
    const b = this.cfg.bloom;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), b.strength, b.radius, b.threshold);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE_SHADER);
    const g = this.cfg.grade, u = this.grade.uniforms;
    u.uContrast.value = g.contrast; u.uSaturation.value = g.saturation; u.uWarmth.value = g.warmth; u.uLift.value = g.lift;
    u.uGamma.value = g.gamma; u.uGain.value = g.gain; u.uVignette.value = g.vignette; u.uGrain.value = g.grain ?? 0;
    u.uGreens.value = g.greens ?? 0; u.uBlues.value = g.blues ?? 0;
    this.composer.addPass(this.grade);
    this.setExposure(this.cfg.exposure_ev.out);
  }

  setExposure(ev) { this.renderer.toneMappingExposure = Math.pow(2, ev); }
  // the evidence lens's record: k 0-1 (its fade), the reach in metres (full within near, gone by far). False when the
  // grade pass is off
  setLens(k, near = 10, far = 24) {
    const u = this.quality ? this.grade?.uniforms : null;
    if (!u) return false;
    u.uLens.value = k; u.uReach.value.set(near, far); u.uCamNF.value.set(this.camera.near, this.camera.far);
    return true;
  }

  // the walk's collider (its grid raycast is cheap): with it, 'indoor' becomes a continuous measure (review of
  // 2026-11-15: one upward ray flipped the exposure by ~4 stops at a doorway; looking out of the exit corridor the
  // courtyard burned white and the verandah outside went black)
  setCollider(col) {
    this.collider = col;
    this.roofSet = new Set();
    for (const o of this.roofs) o.traverse((x) => { if (x.isMesh) this.roofSet.add(x); });
    this.trimShafts();
  }

  // the window shafts end where their light lands (2026-11-16, the author: in the consultation room a shaft ran on through
  // the chimney breast and read as light coming down a chimney; the overnight notes' 'pale plane' at the exit door). Each
  // corner of a prism runs from just inside its opening along the sun to the first surface the walk's collider knows
  // (floor, wall, chimney breast, furniture), never past the bake's own length
  trimShafts() {
    const C = this.collider;
    if (!C || !this.shafts?.length) return;
    let cut = 0;
    for (const s of this.shafts) {
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => s.origin.clone().addScaledVector(s.ax, i * s.hw).addScaledVector(s.ay, j * s.hh));
      const lens = corners.map((c) => {
        const h = C.raycast(c.clone().addScaledVector(s.d, 0.15), s.d, s.len);
        return h ? Math.max(0.2, Math.min(s.len, h.t + 0.15)) : s.len;
      });
      if (lens.every((l) => l >= s.len - 1e-3)) continue;
      const pos = [];
      for (let k = 0; k < 4; k++) {
        const a = corners[k], b = corners[(k + 1) % 4];
        const a2 = a.clone().addScaledVector(s.d, lens[k]), b2 = b.clone().addScaledVector(s.d, lens[(k + 1) % 4]);
        pos.push(...a.toArray(), ...b.toArray(), ...b2.toArray(), ...a.toArray(), ...b2.toArray(), ...a2.toArray());
      }
      s.mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      s.mesh.geometry.attributes.position.needsUpdate = true;
      s.lens = lens; cut++;
    }
    this.shaftsCut = cut;
  }

  // 0 = open sky, 1 = deep inside: the share of a small cone overhead (5 rays) under the building, less what the eye
  // looks out at through an opening (3 rays ahead, a little down: a first hit that isn't the building is the outside)
  // when openness() is asked again (Quest performance pass, 2026-11-30; note_by: claude): on the desktop every third frame, as
  // before; in a headset (slowOpen, set by the page while a session is on) at most four times a second and only when the eye
  // has moved 0.15 m or turned ~9 deg, else once a second. Its ~17 rays on the collider (six of them 40 m long) were 8-19 ms a
  // call on a slowed CPU, every third frame; what it gives (the eye's indoor measure) eases over seconds anyway
  _openDue(eye) {
    if (!this.slowOpen) return true;
    const t = performance.now(), L = this._openLast;
    const f = this._openF ||= new THREE.Vector3(); this.camera.getWorldDirection(f);
    if (L && (t - L.t < 250 || (t - L.t < 1000 && L.p.distanceToSquared(eye) < 0.0225 && L.f.dot(f) > 0.988))) return false;
    this._openLast = { t, p: eye.clone(), f: f.clone() };
    return true;
  }
  openness(eye) {
    const C = this.collider, S = this.roofSet, cfg = this.cfg.exposure_meter || {};
    const o = eye.clone(), d = new THREE.Vector3();
    const cover = this.roofCone(o);
    if (cover === 0) return 0;
    const f = new THREE.Vector3(); this.camera.getWorldDirection(f); f.y = 0;
    if (f.lengthSq() < 1e-6) return cover;
    f.normalize();
    // what the eye looks at is outside when the point 1.5 m in front of it has no roof over it (the walkway's tiles
    // and the Bungalow's sunlit wall across the gap are part of the building's meshes, but they are outside)
    const UP = new THREE.Vector3(0, 1, 0), q = new THREE.Vector3();
    const roofed = (p) => { const h = C.raycast(p, UP, cfg.roof_m ?? 15); return !!(h && S.has(h.mesh)); };
    let open = 0, n = 0;
    for (const a of [-0.3, 0, 0.3]) {
      for (const dy of [-0.08, 0.05]) {
        d.copy(f).applyAxisAngle(UP, a); d.y = dy; d.normalize(); n++;
        const h = C.raycast(o, d, cfg.view_m ?? 40);
        if (!h) { open++; continue; }
        q.copy(h.point).addScaledVector(h.normal, 1.5); q.y += 0.3;
        if (!roofed(q)) open++;
      }
    }
    return cover * (1 - (cfg.view_open_weight ?? 0.55) * open / n);
  }

  // the share of a small cone overhead (5 rays on the walk's collider) that meets the building's roofs: 0 open sky, 1 under
  // a roof. The eye's openness() starts from it; so does a person's own light (lightPerson)
  roofCone(p) {
    const C = this.collider, S = this.roofSet, cfg = this.cfg.exposure_meter || {};
    const tilt = Math.sin(THREE.MathUtils.degToRad(cfg.cone_deg ?? 30)), up = Math.cos(THREE.MathUtils.degToRad(cfg.cone_deg ?? 30));
    const d = this._coneD ||= new THREE.Vector3();
    let cover = 0;
    for (const [x, y, z] of [[0, 1, 0], [tilt, up, 0], [-tilt, up, 0], [0, up, tilt], [0, up, -tilt]]) {
      const h = C.raycast(p, d.set(x, y, z), cfg.roof_m ?? 15);
      if (h && S.has(h.mesh)) cover++;
    }
    return cover / 5;
  }

  // in one of the scene's covered-but-open-air rectangles (outdoor_cover: the walkway, the verandahs, the eaves)
  inOutdoorCover(p) {
    if (!this.coverRects.length) return false;
    const [x0, z0, ux, uz] = this.planFrame, dx = p.x - x0, dz = p.z - z0, a = dx * ux + dz * uz, b = dx * uz - dz * ux;
    return this.coverRects.some(r => a > r[0] && a < r[1] && b > r[2] && b < r[3]);
  }

  // ---- the people's own light (2026-11-24) ----
  // The sun and hemisphere lights light only the people (every baked surface is unlit, its light in the bake). They carry
  // the OUTDOOR light (sun at the eye's cloud, the whole sky); each person scales them by where THEY stand, through
  // three uniforms on their own materials:
  //   uPSky  the sky (hemisphere) share: 1 in the open, characters.indoor_sky under a roof (the person's own roof cone)
  //   uPSun  the sun: the same with characters.indoor_sun, and the cloud over the person instead of over the eye
  //   uPView rooms seen from outdoors are lifted wall_floor.glimpse_stops (a drawing choice on the baked rooms); a person
  //          inside such a room is lifted with them, or they read darker than their own room through a door
  // Before this, both lights followed the CAMERA's indoor measure: walking in dimmed the people outside to the rooms' level
  // while the exposure rose ~4 stops (they went dark against a burnt-out lawn), and from the lawn the people inside took
  // the full outdoor sky (they glowed in their dim rooms). The camera's indoor measure stays the eye's: exposure, grade,
  // fog, shafts, dust, glass. Analogue tier (a drawing choice), as all of this file.
  lightPerson(root, dt) {
    if (!this.personLightOn) return null;
    const C = this.cfg.characters || {};
    let s = root.userData.personLight;
    if (!s) s = root.userData.personLight = { u: { uPSky: { value: 1 }, uPSun: { value: 1 }, uPView: { value: 1 } }, cover: -1, coverT: 0, cloud: 1, room: false, t: 0, at: new THREE.Vector3() };
    if ((s.t -= dt) <= 0) {   // 5 rays, a cloud sample and the material check, 5 times a second
      s.t = 0.2;
      this.patchPerson(root, s.u);
      const p = root.getWorldPosition(s.at); p.y += 1.2;   // the chest
      s.coverT = this.coverAt(p);
      s.cloud = this.cloudU ? 1 - this.cfg.clouds.dark * this.cloudAmtAt(p) : 1;
      s.room = this.inGlimpseRoom(p);
    }
    s.cover = s.cover < 0 ? s.coverT : s.cover + (s.coverT - s.cover) * (1 - Math.exp(-dt / 0.3));   // a walker eases through a doorway
    s.u.uPSky.value = 1 - s.cover * (1 - (C.indoor_sky ?? 1));
    s.u.uPSun.value = (1 - s.cover * (1 - (C.indoor_sun ?? 0))) * s.cloud / Math.max(this.cloudHere, 0.05);   // the light carries the eye's cloud
    s.u.uPView.value = s.room && this.wallFloorU?.uGlimpse ? this.wallFloorU.uGlimpse.value : 1;
    return s;
  }

  // a person's cover: their roof cone (the walk's collider), open under outdoor_cover; with no collider, one ray up
  coverAt(p) {
    if (!this.roofs.length || this.inOutdoorCover(p)) return 0;
    if (this.collider && this.roofSet) return this.roofCone(p);
    this.ray.set(p, new THREE.Vector3(0, 1, 0));
    const mats = this.roofs.flatMap(m => [].concat(m.material)), sides = mats.map(m => m.side);
    for (const m of mats) m.side = THREE.DoubleSide;
    const hit = this.ray.intersectObjects(this.roofs, false).length ? 1 : 0;
    mats.forEach((m, i) => { m.side = sides[i]; });
    return hit;
  }

  // as the baked surfaces' wfIndoor(p, 0.4) (the same uniforms): inside a room that the glimpse lift brightens
  inGlimpseRoom(p) {
    const U = this.wallFloorU;
    if (!this.wallFloorOn || !U || p.y > U.uWFIrr.value.y) return false;
    const F = U.uWF.value, dx = p.x - F.x, dz = p.z - F.y, a = dx * F.z + dz * F.w, b = dx * F.w - dz * F.z, ins = 0.4;
    const inR = (r, k) => a > r.x + k && a < r.y - k && b > r.z + k && b < r.w - k;
    return U.uWFIn.value.some(r => inR(r, ins)) && !U.uWFOpen.value.some(r => inR(r, -ins));
  }

  // the three uniforms on every live-lit material under a person (a model, its placeholder, a prop in hand); once each
  patchPerson(root, u) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m || m.userData.personLit || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) continue;
        const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
        m.onBeforeCompile = (sh, r) => {
          prev?.call(m, sh, r);
          Object.assign(sh.uniforms, u);
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uPSky, uPSun, uPView;')
            .replace('#include <lights_fragment_end>', `irradiance *= uPSky;   // the hemisphere (no lightmap or ambient on the people); the room probe is apart
            reflectedLight.directDiffuse *= uPSun; reflectedLight.directSpecular *= uPSun;
            #include <lights_fragment_end>`)
            .replace('#include <opaque_fragment>', 'outgoingLight *= uPView;\n#include <opaque_fragment>');
        };
        m.customProgramCacheKey = () => `${key ? key.call(m) : ''}|person`;
        m.userData.personLit = true; m.needsUpdate = true;
      }
    });
  }

  // ---- the people on the baked ground (2026-11-24): their sun shadows and contact (CLOUD_GLSL pplLit / pplAO) ----
  // Each frame: (1) the people within half_m of the eye drawn alone (each one's own group, a depth material per mesh, hair cut-outs
  // kept, eyes and teeth left out) into a depth map seen from the bake's sun (sunToward), texel-snapped so it holds
  // still as the eye moves; (2) up to 24 contact blobs within contact.range_m: one under each foot (its Foot and ToeBase
  // bones), one under the hips (a seated body over its bench). Scene file atmosphere.people_shadows { off, map_px, half_m,
  // strength, bias, contact: { off, foot_r, foot_k, body_r, body_k, reach_m, range_m } }; ?pshadow=0 off, =sun, =contact
  // Only a person the sun reaches is drawn (a ray to the sun from the knee or the chest on col, the era's walk collider,
  // tested 5 times a second or when they move; no collider: all): one in a building's shade, or indoors away from a
  // sunlit door, can't throw a shadow the bake would show. With none, no pass (measured 2026-11-24: drawing all ten
  // 1982 people every frame cost ~2 ms)
  peopleShadows(groups, eye, col = this.collider) {
    const U = this.cloudU; if (!U) return null;
    let S = this.ppl;
    if (!S) {
      const P = this.cfg.people_shadows || {}, q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('pshadow') : null;
      const size = P.map_px ?? 2048, h = P.half_m ?? 20;
      S = this.ppl = { P, size, h, C: { foot_r: 0.25, foot_k: 0.7, body_r: 0.48, body_k: 0.4, reach_m: 0.6, range_m: 30, ...(P.contact || {}) },   // (0.5/0.3 first: too faint indoors, 2026-11-24)
        sunOn: !P.off && q !== '0' && q !== 'contact', aoOn: !P.off && !P.contact?.off && q !== '0' && q !== 'sun',
        depth: new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), cut: new Map(), cc: new THREE.Color(), stats: {} };
      if (S.sunOn) {
        S.rt = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true });
        S.rt.texture.name = 'people_shadow';
        S.cam = new THREE.OrthographicCamera(-h, h, h, -h, 0.5, 90);
        U.uPMap.value = S.rt.texture;
      }
    }
    const near = [], range = S.C.range_m;
    for (const g of groups) {
      if (!g.visible) continue;
      const d = g.position.distanceTo(eye);
      if (d < Math.max(range, S.h * 1.5)) near.push([d, g]);
    }
    near.sort((a, b) => a[0] - b[0]);
    // (1) the sun
    U.uPK.value.x = 0;
    const to = this.sunToward(), now = performance.now(), sv = this._pplS ||= new THREE.Vector3();
    const inSun = (g) => {
      const ud = g.userData;
      if (!ud.pplSunP || now - ud.pplSunAt > 200 || g.position.distanceToSquared(ud.pplSunP) > 0.04) {
        ud.pplSunAt = now; (ud.pplSunP ||= new THREE.Vector3()).copy(g.position);
        ud.pplSun = !col || [0.4, 1.2].some((hgt) => !col.raycast(sv.set(g.position.x, g.position.y + hgt, g.position.z), to, 80));
      }
      return ud.pplSun;
    };
    // ...and only while their shadow can be on screen: a sphere over the person and the ground their shadow covers
    const fr = this._pplF ||= new THREE.Frustum(), sph = this._pplSph ||= new THREE.Sphere(), hz = Math.hypot(to.x, to.z) || 1;
    const len = Math.min(1.8 / Math.max(to.y, 0.1), 8);   // a 1.8 m figure's shadow length on level ground
    this.camera.updateMatrixWorld();
    fr.setFromProjectionMatrix((this._pplPM ||= new THREE.Matrix4()).multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    const seen = (g) => fr.intersectsSphere(sph.set(sph.center.set(g.position.x - to.x / hz * len / 2, g.position.y + 0.9, g.position.z - to.z / hz * len / 2), len / 2 + 1.2));
    const casters = S.sunOn ? near.filter(([d, g]) => d < S.h * 1.2 && seen(g) && inSun(g)) : [];
    S.stats.casters = casters.length;
    if (casters.length) {
      const cam = S.cam, meshes = [], skip = [];
      for (const [, g] of casters) {
        if (!g.userData.pplMeshes || (g.userData.pplT = (g.userData.pplT || 0) - 1) < 0) {   // a model loads late: look again now and then
          g.userData.pplT = 60; g.userData.pplMeshes = []; g.userData.pplSkip = [];
          g.traverse((o) => {
            if (!o.isMesh) return;
            const m = [].concat(o.material)[0];   // eyes, teeth, tongue (transparent): inside the head's own shadow
            (!m || (m.transparent && !(m.alphaTest > 0)) ? g.userData.pplSkip : g.userData.pplMeshes).push(o);
          });
        }
        meshes.push(...g.userData.pplMeshes); skip.push(...g.userData.pplSkip);
      }
      const t = (2 * S.h) / S.size, c = this._pplC ||= new THREE.Vector3();
      cam.position.copy(to).multiplyScalar(45); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
      const rx = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), uy = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      c.copy(eye); const a = c.dot(rx), b = c.dot(uy);
      c.addScaledVector(rx, Math.round(a / t) * t - a).addScaledVector(uy, Math.round(b / t) * t - b);   // whole texels: no crawl
      cam.position.copy(c).addScaledVector(to, 45); cam.lookAt(c); cam.updateMatrixWorld();
      const r = this.renderer, prevT = r.getRenderTarget(), prevAC = r.autoClear, ca = r.getClearAlpha();
      r.getClearColor(S.cc);
      const mats = meshes.map((o) => o.material);
      for (const o of meshes) {
        const m = [].concat(o.material)[0];
        if (m.alphaTest > 0 && m.map) {
          let dm = S.cut.get(m);
          if (!dm) S.cut.set(m, dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide, map: m.map, alphaTest: m.alphaTest }));
          o.material = dm;
        } else o.material = S.depth;
      }
      const vis = skip.map((o) => o.visible); for (const o of skip) o.visible = false;
      // each caster's own group is drawn, not the scene: render(scene) would update and walk the whole scene graph
      try {   // its own sun camera, also in a headset (?xrfull draws this pass there): monoPass
        monoPass(r, () => {
          r.setRenderTarget(S.rt); r.setClearColor(0xffffff, 1); r.clear(); r.autoClear = false;
          for (const [, g] of casters) r.render(g, cam);
        });
      } finally { meshes.forEach((o, i) => { o.material = mats[i]; }); skip.forEach((o, i) => { o.visible = vis[i]; }); }
      r.setRenderTarget(prevT); r.setClearColor(S.cc, ca); r.autoClear = prevAC;
      U.uPMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      U.uPK.value.set(1, 1.25 / S.size, S.P.bias ?? 0.00025, S.P.strength ?? 1);
      S.stats.sunMeshes = meshes.length;
    }
    // (2) contact
    let n = 0;
    if (S.aoOn) {
      const C = S.C, add = (x, y, z, rad, k) => { if (n < 24) { U.uPC.value[n].set(x, y, z, rad); U.uPCk.value[n] = k; n++; } };
      const v = this._pplV ||= new THREE.Vector3(), w = this._pplW ||= new THREE.Vector3();
      for (const [d, g] of near) {
        if (d > range || n >= 24) break;
        let B = g.userData.pplBones;
        if (!B || (!B.hips && (g.userData.pplBT = (g.userData.pplBT || 0) - 1) < 0)) {
          g.userData.pplBT = 60; B = g.userData.pplBones = {};
          g.traverse((o) => {
            if (!o.isBone) return;
            const nm = o.name.replace(/^mixamorig:?/i, '');
            if (/^Hips$/i.test(nm)) B.hips = o;
            else if (/^LeftFoot$/i.test(nm)) B.lf = o; else if (/^RightFoot$/i.test(nm)) B.rf = o;
            else if (/^LeftToeBase$/i.test(nm)) B.lt = o; else if (/^RightToeBase$/i.test(nm)) B.rt = o;
          });
        }
        const y = g.position.y;
        if (B.hips && B.lf && B.rf) {
          for (const [f, toe] of [[B.lf, B.lt], [B.rf, B.rt]]) {
            f.getWorldPosition(v); if (toe) { toe.getWorldPosition(w); v.lerp(w, 0.5); }
            add(v.x, y, v.z, C.foot_r, C.foot_k);
          }
          B.hips.getWorldPosition(v); add(v.x, y, v.z, C.body_r, C.body_k);
        } else if (g.userData.pplBlob === false) { /* no blob: a thing with its own contact shade (the edge stops, 2026-11-25) */ }
        else if (g.userData.pplBlob) add(g.position.x, y, g.position.z, g.userData.pplBlob.r, g.userData.pplBlob.k);   // its own blob (a dog, 2026-11-25)
        else add(g.position.x, y, g.position.z, C.body_r * 1.2, C.foot_k);   // a placeholder figure: one blob
      }
    }
    U.uPAO.value.set(n, S.C.reach_m);
    S.stats.blobs = n; S.stats.sun = U.uPK.value.x;
    return S.stats;
  }

  // the planted tree's shadow on the baked ground (scene_light.json tree_masks); false = the base bake, no tree
  // a movable thing's contact shadow (scene_light.json shadow_masks), by name; false once the thing has moved or gone
  setShadowMask(name, on) { const m = this.shadowMasks?.[name]; if (m) this.smU[`uSMOn${m.slot}`].value = on ? 1 : 0; return !!m; }
  setTreeShadow(on) { if (this.cloudU) this.cloudU.uTreeOn.value = on && this.treeMask ? 1 : 0; return !!(on && this.treeMask); }

  // the direction towards the sun, three axes (X = E, Y = up, Z = -N); an era's own sun (eras.<era>.sun) over the bake's
  // the scene file's surface_lift rule for this mesh and material, or null (see the lightmap conversion; 2026-12-10)
  surfaceLiftRule(o, m) {
    const R = this.cfg.surface_lift;
    if (!R?.length || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('slift') === '0')) return null;
    const rules = R.filter((r) => r?.match && m?.name?.includes(r.match));
    if (!rules.length) return null;
    o.updateWorldMatrix(true, false);
    const c = new THREE.Box3().setFromObject(o, false).getCenter(new THREE.Vector3());
    return rules.find((r) => !r.box || (c.x >= r.box[0] && c.x <= r.box[2] && c.z >= r.box[1] && c.z <= r.box[3])) || null;
  }

  sunToward() {
    const s = this.eraSun || this.light?.sun || { azimuth_deg: 186, elevation_deg: 44 };
    const a = THREE.MathUtils.degToRad(s.azimuth_deg), e = THREE.MathUtils.degToRad(s.elevation_deg);
    return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
  }

  // no grade, no bloom (same tone mapping and exposure): to compare a frame with the un-graded Blender render
  // ---- a later light, at runtime (scene file states.<name>.light; 2026-11-29, the author: "is it possible to change the sun in
  // the trigger after the soy factory is closed? just slightly, to say 17:45 ... lets try option 2"; note_by: claude). The
  // bake's light and shadows stay (17:15 at Shek Tsai Leng); what changes is how the frame is lit and graded: the grade's
  // warmth (+), gain and saturation (x), the live sun on the people (its colour, its strength x), and the far haze (+).
  // m: { warmth, gain, saturation, contrast, sun, sun_rgb, haze }; ease_s: seconds to ease in (0: at once, under a fade).
  // The people's shadows keep the bake's sun direction, so they never disagree with the baked shadows beside them.
  // Analogue (a drawing choice, not a dated sun). __test.mood() reads it
  // (r35, 2026-12-09; note_by: claude) THE FOG HELD, NOT TAKEN OFF (the headset page, a scene whose later state brings fog: the
  // emptied Shek Tsai Leng): an era with no fog keeps scene.fog, its distances far past anything drawn (smoothstep(near, far,
  // depth) is exactly 0 there, within mediump's range), so every material keeps one shader from load to the end and the
  // state's fog only moves the distances. It was null, then set at the emptying: every fogged material changed shader in that
  // frame (the r34 Quest run's 1.3 s render after the swap). The picture is the same; the cost a few operations a pixel
  holdFog() {
    if (!this.fogKept) return false;
    this.fogHold = true; this.fogHeld = true;
    this.fogKept.near = 30000; this.fogKept.far = 60000;
    this.scene.fog = this.fogKept;
    return true;
  }
  setMood(m, easeS = 0) {
    if (!m) { this.mood = null; this.moodSunK = 1; return; }
    const k = this.mood?.k ?? 0;
    this.mood = { m, k: easeS > 0 ? k : 1, ease: easeS };
    this.moodTick(0);
  }
  moodTick(dt) {
    const M = this.mood, m = M.m;
    if (M.k < 1) M.k = M.ease > 0 ? Math.min(1, M.k + dt / M.ease) : 1;
    const e = M.k * M.k * (3 - 2 * M.k), f = (v, d) => 1 + e * ((v ?? d) - d);
    if (this.grade && !this.neutral) {
      const u = this.grade.uniforms, g = this.cfg.grade;
      u.uGain.value = g.gain * f(m.gain, 1);   // (the warmth: update(), with the indoor warmth)
      u.uSaturation.value = g.saturation * f(m.saturation, 1); u.uContrast.value = g.contrast * f(m.contrast, 1);
    }
    this.moodSunK = f(m.sun, 1);
    const s0 = (this.eraSun || this.light?.sun || {}).rgb || [1, 1, 1], s1 = m.sun_rgb || s0;
    if (this.sunLight) this.sunLight.color.setRGB(...s0.map((v, i) => v + e * (s1[i] - v)), THREE.LinearSRGBColorSpace);
    if (this.backdropMat && this.backdropHaze0 !== undefined) this.backdropMat.uniforms.uHaze.value = Math.min(1, this.backdropHaze0 + e * (m.haze ?? 0));
    // the past's look (2026-11-29, the author: "take away the rule of no dust specs fog ect for the left scene, and add that in
    // based on what we have from 1982 to give it a past nostalgic look"): m.fog [near, far] (m, eased in from far away), m.rays
    // { strength, tint }, m.dust (0-1, the motes' gain; m.dust_size), m.grain / m.vignette / m.bloom (added). The fog's first
    // frame recompiles the materials once (give it under a fade)
    if (m.fog && this.fogKept) {
      if (!this.scene.fog) this.scene.fog = this.fogKept;
      this.scene.fog.near = 2000 + e * (m.fog[0] - 2000); this.scene.fog.far = 4000 + e * (m.fog[1] - 4000);
    }
    if (m.rays && this.rays && !this.neutral) {
      this.rays.enabled = true; this.rays.uniforms.uStrength.value = e * (m.rays.strength ?? 0.3);
      if (m.rays.tint) this.rays.uniforms.uTint.value.setRGB(...m.rays.tint);
    }
    if (m.dust && this.dust) {
      this.dust.visible = !!this.quality; this.moodDust = e * m.dust;
      if (m.dust_size) this.dust.material.uniforms.uSize.value = (this.cfg.dust.size + e * (m.dust_size - this.cfg.dust.size)) * 900;
    }
    if (this.grade && !this.neutral) {
      const u = this.grade.uniforms, g = this.cfg.grade;
      u.uGrain.value = (g.grain ?? 0) + e * (m.grain ?? 0); u.uVignette.value = g.vignette + e * (m.vignette ?? 0);
    }
    if (this.bloom && !this.neutral && m.bloom) this.bloom.strength = this.cfg.bloom.strength + e * m.bloom;
    this.moodK = e;
  }

  setNeutral(on = true) {
    this.neutral = on;
    if (on) this.grade.uniforms.uWarmth.value = 0;
    const u = this.grade.uniforms, g = this.cfg.grade;
    u.uContrast.value = on ? 1 : g.contrast; u.uSaturation.value = on ? 1 : g.saturation; u.uLift.value = on ? 0 : g.lift;
    u.uGamma.value = on ? 1 : g.gamma; u.uGain.value = on ? 1 : g.gain; u.uVignette.value = on ? 0 : g.vignette; u.uGrain.value = on ? 0 : (g.grain ?? 0);
    u.uGreens.value = on ? 0 : (g.greens ?? 0); u.uBlues.value = on ? 0 : (g.blues ?? 0);
    if (this.rays) this.rays.enabled = !on && (this.cfg.rays?.strength ?? 0) > 0;   // an era may have none (the present)
    if (this.cloudU) this.cloudU.uCloudOn.value = on ? 0 : (this.cfg.clouds.on ? 1 : 0);
    this.bloom.strength = on ? 0 : this.cfg.bloom.strength;
  }

  // the era's atmosphere (the scene file's atmosphere.eras.<era>, merged over the scene's own settings; an era without
  // an entry gets the scene's own back). Called at the time jump. What it can change: the sun (direction, colour and
  // strength: for the people, the unbaked present model, the cloud shadows and the rays), fog (off: true), dust
  // (off: true), rays, bloom, grade, exposure, clouds. The baked lightmaps and the sky dome stay the scene's own (the
  // present has no bake of its own yet). The present (the author, 2026-11-13): 1 Aug 16:00, no fog, no motes, no rays.
  setEra(era) {
    this.cfg0 = this.cfg0 || this.cfg;
    const over = this.cfg0.eras?.[era];
    this.era = era;
    this.cfg = over ? merge(this.cfg0, over) : this.cfg0;
    const c = this.cfg;
    this.eraSun = over?.sun || null;
    if (this.shared) this.shared.uWind.value.set(c.wind?.strength ?? 1, c.wind?.speed ?? 1);   // the era's own sway (2026-11-18)
    const sunTo = this.sunToward();
    // the sun, for the people and anything lit live
    const s = this.eraSun || this.light?.sun || {};
    if (this.sunLight && s.strength) {
      this.sunLight.color.setRGB(...(s.rgb || [1, 1, 1]), THREE.LinearSRGBColorSpace);
      this.sunBase = Math.PI * s.strength * c.characters.sun;
    }
    if (this.hemiLight && this.hemiBase !== undefined) {
      this.hemiBase = Math.PI * (s.strength || 3) * Math.sin(THREE.MathUtils.degToRad(s.elevation_deg || 44)) / 2.6 * c.characters.sky;
    }
    // fog: kept aside, not rebuilt (materials recompile once when it comes and goes; the jump's flash covers that)
    if (this.scene.fog) this.fogKept = this.scene.fog;
    if (c.fog?.off && this.fogHold && this.fogKept) this.holdFog();   // (r35: held far away, not taken off: see holdFog)
    else {
      if (this.fogHeld && this.fogKept) { this.fogKept.near = this.cfg.fog.near_m; this.fogKept.far = this.cfg.fog.far_m; }
      this.fogHeld = false;
      this.scene.fog = c.fog?.off ? null : (this.fogKept || this.scene.fog);
    }
    if (this.dust) this.dust.visible = !c.dust?.off;
    if (this.rays) { this.rays.enabled = !this.neutral && (c.rays?.strength ?? 0) > 0; this.rays.uniforms.uStrength.value = c.rays?.strength ?? 0; }
    if (this.bloom && !this.neutral) { this.bloom.strength = c.bloom.strength; this.bloom.radius = c.bloom.radius; this.bloom.threshold = c.bloom.threshold; }
    if (this.grade && !this.neutral) {
      const g = c.grade, u = this.grade.uniforms;
      u.uContrast.value = g.contrast; u.uSaturation.value = g.saturation; u.uWarmth.value = g.warmth; u.uLift.value = g.lift;
      u.uGamma.value = g.gamma; u.uGain.value = g.gain; u.uVignette.value = g.vignette; u.uGrain.value = g.grain ?? 0;
    u.uGreens.value = g.greens ?? 0; u.uBlues.value = g.blues ?? 0;
    }
    if (this.cloudU) {
      const k = c.clouds, u = this.cloudU;
      u.uSunTo.value.copy(sunTo);
      u.uCloudSize.value = k.size_m; u.uCloudH.value = k.height_m; u.uCov.value = k.cover; u.uSoft.value = k.soft; u.uDark.value = k.dark;
      u.uThin.value = this.cloudVarOff ? 1 : (k.thin ?? 1); u.uDetail.value = this.cloudVarOff ? 0 : (k.detail ?? 0);
      const a = THREE.MathUtils.degToRad(k.wind_deg);
      this.windV.set(Math.sin(a), -Math.cos(a)).multiplyScalar(k.wind_mps);
      // clouds that come in slowly (fade_delay_s, then fade_in_s): the sky clears at the jump and the clouds gather after
      this.cloudFade = k.on && k.fade_in_s ? { t: 0, delay: k.fade_delay_s ?? 0, dur: k.fade_in_s } : null;
      if (!this.neutral) u.uCloudOn.value = k.on && !this.cloudFade ? 1 : 0;
    }
    // the canopy shafts: the era's own set (a present model registered with addShaftSource), else the main model's;
    // their direction follows the era's sun; they come in with the era's clouds (cloudFade)
    for (const [k, m] of Object.entries(this.shaftSets)) m.visible = false;
    this.forestNow = this.shaftSets[era === 'present' && this.shaftSets.present ? 'present' : 'main'] || null;
    if (this.forestNow) { this.forestNow.visible = !!c.forest_shafts?.on && !this.forestOff; this.forestNow.material.uniforms.uDir.value.copy(sunTo).negate(); }
    return { era, sun: this.eraSun ? [this.eraSun.azimuth_deg, this.eraSun.elevation_deg] : 'scene', fog: !!this.scene.fog && !this.fogHeld, fogHeld: !!this.fogHeld, dust: this.dust?.visible ?? null, rays: this.rays?.enabled ?? null,
      shafts: this.forestNow ? { on: this.forestNow.visible, n: this.forestNow.count } : null };
  }

  setSize(w, h) {
    this.composer?.setSize(w, h);
    for (const rt of this.composer ? [this.composer.renderTarget1, this.composer.renderTarget2] : []) {
      if (rt.depthTexture && (rt.depthTexture.image.width !== rt.width || rt.depthTexture.image.height !== rt.height)) {
        rt.depthTexture.dispose(); rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height); rt.depthTexture.type = THREE.UnsignedIntType;
      }
    }
    this.bloom?.setSize(w, h);
    if (this.grade) this.grade.uniforms.uAspect.value = w / Math.max(1, h);
    if (this.dust) this.dust.material.uniforms.uScale.value = h / 900;
  }

  // indoor = something of the welfare centre straight above the eye (checked every few frames), eased
  // a room's box for its probe, in the plan frame (wall_floor.frame): from the probe, rays along +-a, +-b and +-y on the
  // walk's collider, 9 per side (0.4 m apart, 0.6 m up and down); the median, so a chair or a doorway doesn't move a wall
  measureRoom(p) {
    const C = this.collider, [, , c, s] = this.planFrame, cap = 12;
    const A = new THREE.Vector3(c, 0, s), Bv = new THREE.Vector3(s, 0, -c), Y = new THREE.Vector3(0, 1, 0);
    const side = (dir, u, v) => {
      const ts = [];
      for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
        const o = p.clone().addScaledVector(u, 0.4 * i).addScaledVector(v, 0.6 * j);
        const h = C.raycast(o, dir, cap); ts.push(h ? h.t : cap);
      }
      ts.sort((x, y) => x - y); return ts[4];
    };
    const ta = side(A, Bv, Y), tA = side(A.clone().negate(), Bv, Y), tb = side(Bv, A, Y), tB = side(Bv.clone().negate(), A, Y);
    const ty = side(Y, A, Bv), tY = side(Y.clone().negate(), A, Bv);
    const [ox, oz] = this.planFrame, dx = p.x - ox, dz = p.z - oz, qa = dx * c + dz * s, qb = dx * s - dz * c;
    return { ab: new THREE.Vector4(qa - tA, qa + ta, qb - tB, qb + tb), y: new THREE.Vector2(p.y - tY, p.y + ty) };
  }

  // the static probes: each a 128 px cube of the baked scene (only the model, sky, backdrop and lamps: no people, dust,
  // grass cards or shafts), pre-filtered by roughness (three's PMREM). Once, ~20 frames after the walk's collider came
  captureProbes(eye) {
    this.probesDone = true;
    const R = this.renderer, t0 = performance.now(), pc = this.cfg.probes || {};
    let top = this.env.scene; while (top.parent && top.parent !== this.scene) top = top.parent;
    const keep = new Set([top, this.skyDome, this.backdrop, this.lamps?.bulb].filter(Boolean));
    const hidden = this.scene.children.filter((o) => o.visible && !keep.has(o));
    hidden.forEach((o) => { o.visible = false; });
    const skyAt = this.skyDome?.position.clone();
    const pm = new THREE.PMREMGenerator(R);
    const shot = (p) => {
      const rt = new THREE.WebGLCubeRenderTarget(PROBE_CUBE, { type: THREE.HalfFloatType });
      const cam = new THREE.CubeCamera(0.05, 600, rt); cam.position.copy(p); cam.updateMatrixWorld(true);
      if (this.skyDome) this.skyDome.position.copy(p);
      this.a2cCutU.value = 0.5; cam.update(R, this.scene); this.a2cCutU.value = 0.02;   // (no MSAA there: a hard cut, as before)
      const out = pm.fromCubemap(rt.texture); rt.dispose();
      // its mean radiance: the blurriest level's six tiles (three's PMREM layout for a 128 px cube: x 288-336, y 448-480)
      const buf = new Uint16Array(48 * 32 * 4); R.readRenderTargetPixels(out, 288, 448, 48, 32, buf);
      const m = [0, 0, 0]; for (let k = 0; k < 48 * 32; k++) for (let c = 0; c < 3; c++) m[c] += THREE.DataUtils.fromHalfFloat(buf[k * 4 + c]);
      out.texture.userData.mean = new THREE.Vector3(m[0], m[1], m[2]).multiplyScalar(1 / (48 * 32));
      return out.texture;
    };
    const log = { rooms: [] };
    try {
      const oat = pc.outdoor?.at ? new THREE.Vector3(...pc.outdoor.at) : eye.clone();
      this.specU.uPrbOut.value = shot(oat); log.outdoor = oat.toArray().map((v) => +v.toFixed(2));
      this.specU.uPrbOutMean.value.copy(this.specU.uPrbOut.value.userData.mean); log.outdoorMean = this.specU.uPrbOutMean.value.toArray().map((v) => +v.toFixed(4));
      if (this.specU.uPrbOut.value.image?.height !== PROBE_H) throw new Error(`probe layout ${this.specU.uPrbOut.value.image?.height} != ${PROBE_H}`);
      this.probeRooms.forEach((r, i) => {
        const p = new THREE.Vector3(...r.at);
        if (!this.collider) { log.rooms.push({ name: r.name, skipped: 'no collider' }); return; }
        const box = this.measureRoom(p);
        this.specU.uPrbAB.value[i].copy(box.ab); this.specU.uPrbY.value[i].copy(box.y); this.specU.uPrbP.value[i].copy(p);
        // a room's probe sees its room as the player inside it does (gfx pass 2026-11-20, agent B): the glimpse lift
        // (rooms seen from outdoors, wall_floor.glimpse_stops) follows the player's 'indoor' at capture time; at the
        // lawn start it was 2 stops, so the room probes held walls 4x brighter against their windows, and the windows'
        // reflections in the varnish and the glazed tiles came out ~4x too dim after the normalisation
        const gU = this.wallFloorU?.uGlimpse, g0 = gU ? gU.value : 1; if (gU) gU.value = 1;
        const sU = this.wallFloorU?.uWFSpill, s0 = sU ? sU.value : 0; if (sU) sU.value = 0;   // (and no daylight spill: the room as from inside)
        this.specU[`uPrb${i}`].value = shot(p); this.specU.uPrbMean.value[i].copy(this.specU[`uPrb${i}`].value.userData.mean);
        if (gU) gU.value = g0;
        if (sU) sU.value = s0;
        log.rooms.push({ name: r.name, ab: box.ab.toArray().map((v) => +v.toFixed(2)), y: box.y.toArray().map((v) => +v.toFixed(2)) });
      });
      this.specU.uSpecOn.value = this.specOff ? 0 : (pc.strength ?? 1);
    } catch (e) {
      this.problems?.warn(`probes: ${e.message || e}`); log.error = String(e.message || e);
      this.specU.uSpecOn.value = 0;
    } finally {
      pm.dispose();
      hidden.forEach((o) => { o.visible = true; });
      if (this.skyDome && skyAt) this.skyDome.position.copy(skyAt);
    }
    log.ms = Math.round(performance.now() - t0); log.on = this.specU.uSpecOn.value;
    this.probeLog = log;
    console.info('probes', JSON.stringify(log));
  }

  update(dt, eye) {
    this.time += dt; this.shared.uTime.value = this.time; this.frame++;
    if (this.fclipCpu && eye && this.cloudU) {   // the eye inside a roofed room: the cards keep their own depth (CARD_DEPTH)
      const F = this.fclipCpu, i = Math.floor((eye.x - F.x0) / F.px), j = Math.floor((eye.z - F.z0) / F.px);
      const v = i >= 0 && j >= 0 && i < F.W && j < F.H ? F.d[j * F.W + i] : 0;
      this.cloudU.uFCam.value = v > 0 && eye.y < (F.base ?? 15) + v / 255 * (F.range ?? 10) ? 1 : 0;
    }
    if (!this.probesDone && ++this.probeWait > (this.collider ? 20 : 150)) monoPass(this.renderer, () => this.captureProbes(eye));   // (the PMREM step has no XR guard of its own)
    if (this.skyDome) this.skyDome.position.copy(eye);
    if (this.grade) this.grade.uniforms.uTime.value = this.time % 100;
    if (this.mood) this.moodTick(dt);
    if (this.cloudFade && this.cloudU) {   // an era's clouds gathering (setEra): 0 -> 1, eased
      const f = this.cloudFade; f.t += dt;
      if (!this.neutral) this.cloudU.uCloudOn.value = THREE.MathUtils.smootherstep(f.t, f.delay, f.delay + f.dur);
      if (f.t >= f.delay + f.dur) this.cloudFade = null;
    }
    if (this.cloudU) {
      const ct = this.cloudTime ?? (this.time + (this.cfg.clouds.start_s ?? 0));
      this.cloudU.uCloudOff.value.copy(this.windV).multiplyScalar(ct);
      if (this.frame % 3 === 0 || this.cloudTime !== undefined) this.drawField(ct * (this.cfg.clouds.evolve ?? 0));   // W runs on
      const amt = this.cloudAmtAt(eye);
      this.sunVisible = 1 - amt;                                   // the sun's disc behind a cloud
      this.cloudHere = 1 - this.cfg.clouds.dark * amt;             // the sun's light here
      this.cloudU.uCloudHere.value = this.cloudHere;
    }
    if (this.rays) {
      this.rays.update(this.camera, this.sunToward(), this.indoor);
      this.rays.uniforms.uOn.value *= 0.15 + 0.85 * this.sunVisible;
    }
    if (this.sparkles) { this.sparkles.material.uniforms.uEye.value.copy(eye); }
    if (this.collider && this.roofs.length && this.frame % 3 === 0 && this._openDue(eye)) {
      this.indoorTarget = this.openness(eye);
    } else if (!this.collider && this.frame % 6 === 0 && this.roofs.length) {
      this.ray.set(eye, new THREE.Vector3(0, 1, 0));
      // a roof seen from below is its back face: raycast double-sided for the test, then put the sides back
      const mats = this.roofs.flatMap(m => [].concat(m.material)), sides = mats.map(m => m.side);
      for (const m of mats) m.side = THREE.DoubleSide;
      this.indoorTarget = this.ray.intersectObjects(this.roofs, false).length ? 1 : 0;
      mats.forEach((m, i) => { m.side = sides[i]; });
    }
    const k = 1 - Math.exp(-dt / this.cfg.adapt_s);
    if (this.indoorTarget > 0 && this.inOutdoorCover(eye)) this.indoorTarget = 0;   // under the walkway's or a verandah's roof: still outdoors
    this.indoor += (this.indoorTarget - this.indoor) * k;
    if (this.wallFloorU?.uGlimpse) this.wallFloorU.uGlimpse.value = Math.pow(2, this.glimpseStops * (1 - this.indoor));
    if (this.wallFloorU?.uWFSpill) this.wallFloorU.uWFSpill.value = this.spillOn ? 1 - this.indoor : 0;
    const E = this.cfg.exposure_ev, M = this.cfg.exposure_meter || {};
    let ev = E.out + (E.in - E.out) * this.indoor;
    // the meter: an exposure from what the frame actually shows (log-average luminance before exposure), mapped so the
    // scene's own reference brightnesses land on its out / in exposures; blended with the roof test and eased
    if (this.meter?.logLum != null && M.ref_out != null && M.ref_in != null && this.quality) {
      const t = THREE.MathUtils.clamp((M.ref_out - this.meter.logLum) / Math.max(M.ref_out - M.ref_in, 0.5), -0.15, 1.1);
      const target = E.out + ((M.ev_in ?? E.in) - E.out) * t;   // ev_in (2026-11-24): the meter's own top, where 'in' must stay what a roof gives
      this.meterEv = this.meterEv == null ? target : this.meterEv + (target - this.meterEv) * k;
      ev = ev + ((M.weight ?? 0.6) * (this.meterEv - ev));
    }
    this.setExposure(ev);
    // the people's lights: the outdoor light, whatever the eye's indoor measure; each person's place scales it (lightPerson)
    const eyeIn = this.personLightOn ? 0 : this.indoor;   // (?plight=0: dimmed by the eye's indoor measure, the old way)
    if (this.hemiLight && this.hemiBase) this.hemiLight.intensity = this.hemiBase * (1 - eyeIn * (1 - this.cfg.characters.indoor_sky));
    if (this.sunLight && this.sunBase) this.sunLight.intensity = this.sunBase * (this.moodSunK ?? 1) * this.cloudHere * (1 - eyeIn * (1 - (this.cfg.characters.indoor_sun ?? 0)));   // the eye's cloud (addCloudShadows divides it out per pixel)
    if (this.shaftMat) this.shaftMat.uniforms.uIndoor.value = this.indoor;
    // shafts and motes are added light: keep them at the same on-screen strength whatever the exposure (indoors x18)
    const keep = Math.pow(2, this.cfg.exposure_ev.out - ev);
    if (this.shaftMat) this.shaftMat.uniforms.uI.value = this.cfg.shafts.intensity * keep * Math.max(0, (this.cloudHere - (1 - this.cfg.clouds.dark)) / this.cfg.clouds.dark);   // the window shafts fade with the clouds
    if (this.dust) this.dust.material.uniforms.uGain.value = keep * (this.mood?.m.dust ? (this.moodDust ?? 0) : 1);   // (setMood's motes fade in)
    if (this.glassMats) for (const g of this.glassMats) g.reflectivity = (g.userData.refl ?? 0.3) * keep;   // no milky panes at the indoor exposure
    if (this.obscureMats) {   // obscure glass: ~0.07 of a pale pane outdoors (darker than the render), daylight through it indoors
      const og = this.cfg.obscure_glass || {}, f = (og.out ?? 0.07) * (1 - this.indoor) + (og.in ?? 0.8) * keep * this.indoor;
      for (const g of this.obscureMats) { g.color.setRGB(0.55 * f, 0.6 * f, 0.55 * f); g.reflectivity = 0.05 * keep; }
    }
    // the fog's colour is the outdoor haze at the outdoor exposure: indoors (x14 at +4.2 EV) everything far enough to be
    // fogged, i.e. the view out of a door or window, turned to a white-yellow wash (review of 2026-11-15, the exit
    // corridor). Kept at its outdoor on-screen brightness, as the shafts and the dust are
    if (this.scene.fog && this.fogColour) this.scene.fog.color.copy(this.fogColour).multiplyScalar(Math.pow(keep, this.cfg.fog?.keep ?? 1.0));
    if (this.forestNow) {   // canopy shafts: kept on screen through the exposure, off indoors, faded in with an era's clouds
      const fc = this.cfg.forest_shafts || {}, mu = this.forestNow.material.uniforms;
      const gather = this.cloudFade ? THREE.MathUtils.smootherstep(this.cloudFade.t, this.cloudFade.delay, this.cloudFade.delay + this.cloudFade.dur) : 1;
      mu.uI.value = (fc.intensity ?? 0.35) * keep * (1 - this.indoor) * gather;
      mu.uCol.value.setRGB(...(fc.colour || [1, 0.9, 0.72]));
    }
    // rooms are lit by the sky alone (cool): warmer grade indoors, eased with the exposure (review 2026-11-12)
    if (this.grade && !this.neutral) this.grade.uniforms.uWarmth.value = this.cfg.grade.warmth + ((this.cfg.grade.warmth_in ?? this.cfg.grade.warmth) - this.cfg.grade.warmth) * this.indoor
      + (this.mood ? (this.moodK ?? 0) * (this.mood.m.warmth ?? 0) : 0);   // (setMood's warmth: here, since this line sets the warmth each frame)
    if (this.dust) { this.dust.material.uniforms.uEye.value.copy(eye); this.dust.material.uniforms.uIndoor.value = this.indoor; }
    // fog thins indoors (a room isn't 30 m deep, but the haze outside the doors stays)
    if (this.scene.fog) this.scene.fog.near = (this.mood?.m.fog ? 2000 + (this.moodK ?? 0) * (this.mood.m.fog[0] - 2000) : this.cfg.fog.near_m) * (1 + this.indoor * 0.5);   // (setMood's fog: its near here, this line sets it each frame)
  }

  render() {
    if (this.quality) {   // the scene pass draws into readBuffer: kept on sceneRT (see buildComposer)
      if (this.sceneRT && this.composer.readBuffer !== this.sceneRT) this.composer.swapBuffers();
      this.sceneDepth = this.composer.readBuffer.depthTexture;
      if (this.grade) this.grade.uniforms.tDepth.value = this.sceneDepth;   // the lens's reach reads it (setLens)
      this.composer.render();
    }
    else this.renderer.render(this.scene, this.camera);
  }

  toggleQuality() {
    this.quality = this.quality ? 0 : 1;
    if (this.dust) this.dust.visible = !!this.quality;
    for (const s of this.shafts) s.mesh.visible = !!this.quality;
    this.renderer.setPixelRatio(this.quality ? Math.min(devicePixelRatio, 1.5) : 1);
    return this.quality;
  }

  // water (not in the welfare-centre scene; ponds, vats, the river elsewhere): two scrolling copies of the own-work
  // ripple normal tile, Fresnel between the sky's horizon colour and a murky depth tint, and a sun glint
  makeWater() {
    if (this._water) return this._water;
    const nrm = new THREE.TextureLoader().load(new URL('../assets/textures/water_normal.webp', import.meta.url).href);
    nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping;
    const s = this.light?.sun || { azimuth_deg: 186, elevation_deg: 44 };
    const a = THREE.MathUtils.degToRad(s.azimuth_deg), e = THREE.MathUtils.degToRad(s.elevation_deg);
    // the surroundings in the water (gfx pass 2026-11-20, agent B): the pond reflected one constant colour (the fog's; and
    // the fallback 0.6/0.65/0.7, since makeWater runs before the fog colour exists), and its body colour was unlit, the
    // same in the walnut's shade as in the sun: a flat pale green sheet. With a room probe named by atmosphere.water.probe
    // (the present: eco_pond), the water reflects that probe (the canopy, the sky's gaps, the bank) by Fresnel, and its
    // body is lit by the probe's mean against the outdoor probe's. Without probes (?spec=0, other scenes): as before,
    // with the fog colour read when it exists.
    const wp = this.cfg.water?.probe, pi = wp ? this.probeRooms.findIndex((r) => r.name === wp) : -1, useP = this.surfaceOn && pi >= 0 && !this.specOff;
    const self = this, skyFallback = new THREE.Color(0.6, 0.65, 0.7);
    const uniforms = { uN: { value: nrm }, uTime: this.shared.uTime, uSky: { get value() { return self.fogColour || skyFallback; } },
      uDeep: { value: new THREE.Color(...(this.cfg.water?.deep || [0.045, 0.06, 0.035])) },
      uSkyK: { value: this.cfg.water?.sky ?? 1.0 },
      uSun: { value: new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)) },
      uSunC: { value: new THREE.Color(...(s.rgb || [1, 0.92, 0.8])).multiplyScalar((s.strength || 3) * 4) } };
    // the floating cover (garden pass 2026-11-24, note_by: claude; scene file atmosphere.water.cover): the eco pond's floating
    // fern, drawn from the author's own photo (IMG_5541, 1 Aug 2026: own-work) on the water in patches with open gaps (a
    // world-space noise), none inside `clear` ([x0, z0, x1, z1], scene metres: east of the stepping slabs). The fern's
    // look is the photo's; where its patches lie is a drawing choice (analogue). No cover block: the water as before
    const cv = this.cfg.water?.cover;
    if (cv) {
      const ct = new THREE.TextureLoader().load(new URL('../assets/textures/' + cv.texture, import.meta.url).href);
      ct.wrapS = ct.wrapT = THREE.RepeatWrapping; ct.colorSpace = THREE.SRGBColorSpace; ct.anisotropy = 8;
      const gn = cv.gain ?? 1.5;
      Object.assign(uniforms, { uCov: { value: ct },
        uCovP: { value: new THREE.Vector4(1 / (cv.tile_m || 0.9), cv.amount ?? 0.7, 1 / (cv.patch_m || 1.4), cv.edge ?? 0.06) },
        uCovClear: { value: new THREE.Vector4(...(cv.clear || [0, 0, 0, 0])) },
        uCovGain: { value: new THREE.Vector3(...(Array.isArray(gn) ? gn : [gn, gn, gn])) }, uCovShade: { value: cv.shade ?? 0.35 } });
    }
    if (useP) Object.assign(uniforms, { uWP: this.specU[`uPrb${pi}`], uWOn: this.specU.uSpecOn,
      uWMean: { get value() { return self.specU.uPrbMean.value[pi]; } }, uWOutMean: this.specU.uPrbOutMean,
      uWRough: { value: this.cfg.water?.rough ?? 0.08 } });
    this._water = new THREE.ShaderMaterial({ name: 'water',   // (named: the ground cover's pass leaves water bare, 2026-11-19)
      defines: Object.assign(useP ? { WPROBE: '' } : {}, cv ? { WCOVER: '' } : {}),
      uniforms,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform sampler2D uN; uniform float uTime, uSkyK; uniform vec3 uSky, uDeep, uSun, uSunC; varying vec3 vW;
        #ifdef WCOVER
        uniform sampler2D uCov; uniform vec4 uCovP, uCovClear; uniform vec3 uCovGain; uniform float uCovShade;
        float wh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(wh(i), wh(i+vec2(1.0,0.0)), f.x), mix(wh(i+vec2(0.0,1.0)), wh(i+vec2(1.0,1.0)), f.x), f.y); }
        #endif
        #ifdef WPROBE
        uniform sampler2D uWP; uniform float uWOn, uWRough; uniform vec3 uWMean, uWOutMean;
        #define CUBEUV_TEXEL_WIDTH ${(1 / (3 * Math.max(2 ** PROBE_MIP, 112))).toFixed(10)}
        #define CUBEUV_TEXEL_HEIGHT ${(1 / PROBE_H).toFixed(10)}
        #define CUBEUV_MAX_MIP ${PROBE_MIP.toFixed(1)}
        ${THREE.ShaderChunk.cube_uv_reflection_fragment.replace('#ifdef ENVMAP_TYPE_CUBE_UV', '#if 1')}
        #endif
        void main(){
          vec2 uv = vW.xz * 0.25;
          vec3 n1 = texture2D(uN, uv + vec2(uTime*0.012, uTime*0.008)).xzy*2.0-1.0;
          vec3 n2 = texture2D(uN, uv*1.7 - vec2(uTime*0.009, -uTime*0.011)).xzy*2.0-1.0;
          vec3 n = normalize(vec3(n1.x+n2.x, 2.5, n1.z+n2.z));
          vec3 v = normalize(cameraPosition - vW);
          float f = 0.02 + 0.98*pow(1.0-max(dot(n,v),0.0),5.0);
          vec3 col = mix(uDeep, uSky * uSkyK, f);
          float litC = 1.0, glint = 1.0;
          #ifdef WPROBE
          if (uWOn > 0.0) {
            const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
            float lit = clamp(dot(uWMean, LW) / max(dot(uWOutMean, LW), 1e-5), 0.1, 1.0);
            vec3 R = reflect(-v, n); R.y = abs(R.y);   // (a ripple never reflects below the surface)
            col = mix(uDeep * lit, textureCubeUV(uWP, R, uWRough).rgb, f); litC = lit;
          }
          #endif
          #ifdef WCOVER
          {
            vec4 ct = texture2D(uCov, vW.xz * uCovP.x);
            float m = wn(vW.xz * uCovP.z) * 0.65 + wn(vW.xz * uCovP.z * 2.7 + 7.3) * 0.35;
            float cov = smoothstep(1.0 - uCovP.y - uCovP.w, 1.0 - uCovP.y + uCovP.w, m);
            cov *= 1.0 - step(uCovClear.x, vW.x) * step(vW.x, uCovClear.z) * step(uCovClear.y, vW.z) * step(vW.z, uCovClear.w);
            float ca = ct.a * cov;
            col = mix(col, ct.rgb * uCovGain * mix(uCovShade, 1.0, litC), ca); glint = 1.0 - ca;
          }
          #endif
          col += glint * uSunC * uSkyK * pow(max(dot(reflect(-uSun,n), v),0.0), 220.0);
          gl_FragColor = vec4(col,1.0);
        }`,
    });
    return this._water;
  }

  // ---------- graphics pass 2026-11-20 (note_by: claude; agent C's findings, work/gfx_pass_2026-11-20/) ----------
  // Lady Ho Tung pages only (surfaceOn: atmosphere.probes declared); Shek Tsai Leng renders as before.

  /** The present's small hero plants and pond rocks take the baked shade of the ground beside them, as the impostor
   *  plants do (impostor_shade). Their vertex light was baked with every botaniq instancer hidden (prompt_f_bake.py,
   *  PRESENT_BQ), so the walnut over the pond and the trees over the back fence cast nothing on them and they glowed in
   *  the shade. Stopgap until a heroes-only vertex re-bake (hide only each hero's own instancer). Scene file:
   *  atmosphere.impostor_shade.heroes: regex of names (none: off). Not the big crowns (their LOD work is separate). */
  heroShade(root) {
    const re = this.cfg.impostor_shade?.heroes, U = this.impShadeU;
    if (!this.surfaceOn || !re || !U) return 0;
    const RE = new RegExp(re), done = new Set(), heroFloor = { value: this.cfg.impostor_shade?.hero_floor ?? this.cfg.impostor_shade?.floor ?? 0.2 };
    root.traverse((o) => {
      if (!o.isMesh) return;
      const ud = o.userData.baked ? o.userData : o.parent?.userData || {};
      if (ud.baked !== 'vertex' || !(RE.test(o.name) || RE.test(o.parent?.name || ''))) return;
      for (const m of [].concat(o.material)) {
        if (!m || done.has(m)) continue; done.add(m);
        const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
        m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); Object.assign(sh.uniforms, U, { uHeroFloor: heroFloor });
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uImpShade; uniform vec4 uImpShadeB, uImpShadeK; uniform float uHeroFloor;')
            .replace('#include <opaque_fragment>', `if (uImpShadeK.x > 0.5) {
              vec2 tS = (vCW.xz + uImpShadeK.zw - uImpShadeB.xy) / (uImpShadeB.zw - uImpShadeB.xy);
              if (tS.x > 0.0 && tS.y > 0.0 && tS.x < 1.0 && tS.y < 1.0) {
                // shade is skylight, not the warm sun: toward neutral as it deepens, with its own floor (hero_floor), so a
                // shaded rock stays a readable grey, not near-black olive (2026-11-21 pond check)
                float sh = max(texture2D(uImpShade, tS).r, uHeroFloor);
                outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, sh) * sh;
              }
            }
            #include <opaque_fragment>`); };
        m.customProgramCacheKey = () => `${key ? key.call(m) : ''}|heroshade`; m.needsUpdate = true;
      }
    });
    return done.size;
  }

  /** Soft alpha-to-coverage on the alpha-tested foliage (impostor cards, hero leaves), as the ground cover and the
   *  chain-link already have. In three r160 alphaToCoverage alone is inert (a NormalBlending opaque material gets OPAQUE,
   *  and the alpha test is a hard discard at 0.5), so 4x MSAA never smoothed a leaf edge: NoBlending (nothing was
   *  blended), coverage from a screen-space-sharpened alpha, discard below a2cCutU (0.5 in the single-sample probe
   *  capture). The shadow pass keeps its own 0.5 alpha test. Measured: shimmer between two frames 4 mm apart halved. */
  foliageEdges(root) {
    if (!this.surfaceOn || this.cfg.foliage_a2c === false) return 0;
    let n = 0;
    root.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (!m || !(m.alphaTest > 0) || !m.map || m.userData.a2cFoliage || m.userData.a2cSoft || /chainlink|netting|mesh_fence|expanded_metal/i.test(m.name)) continue;
        m.userData.a2cFoliage = true; m.alphaToCoverage = true; m.blending = THREE.NoBlending;
        const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
        m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.uniforms.uA2CCutF = this.a2cCutU;
          sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uA2CCutF;')
            .replace('#include <alphatest_fragment>', `diffuseColor.a = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 1e-4) + 0.5, 0.0, 1.0);
            if (diffuseColor.a < uA2CCutF) discard;`); };
        m.customProgramCacheKey = () => `${key ? key.call(m) : ''}|a2cf`; m.needsUpdate = true; n++;
      }
    });
    return n;
  }

  /** The room a point stands in (a probed room's measured box), or null: for the people's room light. */
  probeRoomAt(p) {
    if (!this.surfaceOn || !this.probesDone || !this.probeRooms) return null;
    const PF = this.planFrame, dx = p.x - PF[0], dz = p.z - PF[1], A = dx * PF[2] + dz * PF[3], B = dx * PF[3] - dz * PF[2];
    for (let i = 0; i < this.probeRooms.length; i++) {
      const ab = this.specU.uPrbAB.value[i], y = this.specU.uPrbY.value[i], tex = this.specU[`uPrb${i}`]?.value;
      if (tex && A > ab.x && A < ab.y && B > ab.z && B < ab.w && p.y + 1 > y.x && p.y + 1 < y.y) return { name: this.probeRooms[i].name, tex };
    }
    return null;
  }

}
