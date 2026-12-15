// Fine surface detail per material family on the baked surfaces (2026-12-04, the author: "lets start with this for the
// desktop, and we can try VR after i make some edits to improve the frame rate there"; earlier: "if it can improve the graphic
// realism with reasonable cost that doesnt effect frame rate it should be done"). note_by: claude. Analogue tier: a drawing
// choice, not evidence.
//
// Why: the baked albedo and lightmap atlases hold ~54 px a metre on Shek Tsai Leng's house fronts (1.85 cm a texel), so the
// millimetre relief Cycles draws (render grain, paint scratches, rust pitting, timber grain) is lost, and a baked normal atlas
// at that texel size added nothing (work/checks/2026-12-04/normal_bake/VERDICT.md, route 2). Here a small tiling detail layer
// per material FAMILY (1 sheet, 2 render, 3 steel, 4 timber, 5 concrete, 6 tile, 7 rust: tools/blender/detail_families.json)
// is laid over the baked surfaces in WORLD space (triplanar, along the surface's own normal), at real scale, and faded out by
// distance and by the pixel's footprint, so up close the surfaces get millimetre relief while the baked light stays exact:
//   - its normal tilts the bake's SUN part (as atmosphere.js relief / ground_detail do) and, a little, the rest by an
//     up-facing sky term, so bumps read in sun and in shade; the same normal goes to the specular part (atmosphere SPEC)
//   - its colour (high-passed luminance, mean 1) modulates the albedo by +-amp, and the roughness the other way (pits rougher)
// Which family a texel is: the group's family map (detail_fam/<group>_fam.webp, in the lightmap UVs, nearest; made from the
// scene file's source materials by tools/blender/detail_family_map.py), checked against the loaded glb by the lightmap UVs'
// area and centre (a re-bake re-packs them: that group is then left without detail, with a warning). The layers: one image,
// game/assets/textures/detail/detail_layers.webp (tools/make_detail_normals.py; CC0, SOURCE.md beside it), uploaded as one
// texture array.
//
// Scene file: atmosphere.detail_normals { near_m, far_m, pix_m: [full to, gone by] (metres a pixel covers), bias (mip bias),
//   sky (0..1: the up-facing sky term), families: { <name>: { tile_m (or [u, v]), normal, albedo, rough } } }. Desktop only for now: the
//   caller skips it on the ?xr page. ?detail=0 (with the ground detail) or ?dn=0 to compare; ?dn=fam colours the families.

import * as THREE from 'three';

const FAMILIES = ['none', 'sheet', 'render', 'steel', 'timber', 'concrete', 'tile', 'rust'];   // ids as detail_families.json

// the group a lightmapped mesh belongs to: the nearest ancestor (or itself) whose node extras name a lightmap
function groupOf(o) {
  for (let p = o; p; p = p.parent) {
    const lm = p.userData?.lightmap;
    if (typeof lm === 'string') return { node: p, name: lm.split('/').pop().replace(/_lm\.[a-z]+$/, '') };
  }
  return null;
}

// the lightmap UVs' area and area-weighted centre over every triangle of a group's nodes (as detail_family_map.py writes; a
// group can be several nodes: the edge stops are 29). SIG_SKIP: meshes whose lightmap UVs the game rewrites at load
// (faichun.js relights the couplets), left out on both sides
const SIG_SKIP = /faichun/i;
function uvSignature(nodes) {
  let A = 0, cu = 0, cv = 0;
  for (const node of nodes) node.traverse((m) => {
    const g = m.isMesh ? m.geometry : null, uv = g?.attributes?.uv1;
    if (!uv || SIG_SKIP.test(Array.isArray(m.material) ? m.material.map((x) => x.name).join(' ') : m.material?.name || '')) return;
    const idx = g.index ? g.index.array : null, n = idx ? idx.length : uv.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2;
      const ax = uv.getX(a), ay = uv.getY(a), bx = uv.getX(b), by = uv.getY(b), cx = uv.getX(c), cy = uv.getY(c);
      const t = 0.5 * Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax));
      A += t; cu += t * (ax + bx + cx) / 3; cv += t * (ay + by + cy) / 3;
    }
  });
  return { area: A, u: A > 0 ? cu / A : 0, v: A > 0 ? cv / A : 0 };
}

// the layer strip -> a texture array (one image download; the decoded pixels are let go after the upload)
async function loadLayers(url) {
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const L = bmp.width, depth = Math.round(bmp.height / L);
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(L, L * depth) : Object.assign(document.createElement('canvas'), { width: L, height: L * depth });
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0); bmp.close?.();
  const data = new Uint8Array(cx.getImageData(0, 0, L, L * depth).data.buffer);   // rows top-down: layer i = rows i*L.. (flipY off)
  const t = new THREE.DataArrayTexture(data, L, L, depth);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.flipY = false; t.unpackAlignment = 4;
  t.onUpdate = () => { t.image.data = null; };   // (CLAUDE.md s. 9: an uploaded array's pixels would stay on the CPU)
  t.needsUpdate = true;
  return t;
}

const GLSL_PARS = /* glsl */`
#ifdef DETAILN
uniform sampler2DArray uDNTex; uniform vec4 uDNK[8]; uniform vec2 uDNS[8]; uniform vec4 uDNF; uniform vec3 uDNSun; uniform vec2 uDNP;
uniform sampler2D uDNFam;
float dnRough = 1.0;
#endif`;

// placed in atmosphere.js's lightmap block, after its relief / ground detail and before the people's shadows: irrAll (all the
// baked light here), sunHere (its sun part), nSp (the shading normal so far) and diffuseColor are all in scope
const GLSL_MAIN = /* glsl */`
#ifdef DETAILN
{
  vec3 dnPw = fwidth(vCW);
  float dnF = (1.0 - smoothstep(uDNF.x, uDNF.y, distance(vCW, cameraPosition)))
            * (1.0 - smoothstep(uDNF.z, uDNF.w, max(max(dnPw.x, dnPw.y), dnPw.z)));   // by distance and by the pixel's footprint
  int dnFam = 0;
  if (dnF > 0.002 || DN_DEBUG > 0) dnFam = int(texture2D(uDNFam, vLightMapUv).r * 255.0 / DN_SCALE + 0.5);   // (one nearest fetch, near only)
  #if DN_DEBUG > 0
    if (dnFam > 0) { vec3 dc[7] = vec3[7](vec3(0.6,0.75,0.9), vec3(0.95,0.9,0.75), vec3(0.2,0.5,1.0), vec3(0.6,0.35,0.1), vec3(0.6,0.6,0.6), vec3(0.9,0.3,0.6), vec3(0.85,0.35,0.05));
      diffuseColor.rgb = dc[clamp(dnFam - 1, 0, 6)]; } else diffuseColor.rgb *= 0.25;
  #endif
  if (dnF > 0.002 && dnFam > 0 && dnFam < 8) {
    vec4 K = uDNK[dnFam];   // y normal strength, z albedo amp, w roughness amp (x unused: the tile is uDNS)
    vec2 S = uDNS[dnFam];   // 1 / the layer's real size along u, v (m)
    vec3 N = normalize(nSp);
    if (dot(N, cameraPosition - vCW) < 0.0) N = -N;                     // (both sides are drawn)
    vec3 w = pow(abs(N), vec3(8.0)); w /= (w.x + w.y + w.z);
    // the planes' coordinates: on an upright face v runs DOWN the image as the world goes up (-y), so a layer stands upright
    // (a photo's runs fall from the top) and its normal's green points up the wall
    vec3 p = vCW; float ly = float(dnFam - 1);
    vec3 sX = vec3(0.5), sY = vec3(0.5), sZ = vec3(0.5);
    if (w.x > 0.02) sX = texture(uDNTex, vec3(vec2(p.z, -p.y) * S, ly), uDNP.x).rgb;
    if (w.y > 0.02) sY = texture(uDNTex, vec3(p.xz * S, ly), uDNP.x).rgb;
    if (w.z > 0.02) sZ = texture(uDNTex, vec3(vec2(p.x, -p.y) * S, ly), uDNP.x).rgb;
    float k = K.y * dnF;
    vec2 tX = (sX.rg * 2.0 - 1.0) * k, tY = (sY.rg * 2.0 - 1.0) * k, tZ = (sZ.rg * 2.0 - 1.0) * k;   // mip-averaged: flatter far off (no renormalising: no sparkle)
    // the layer's slope in world terms, the same on either side of a face (a height field's tangential gradient does not
    // change sign with the side it is seen from): X plane u = +z, v-up = +y; Z plane u = +x, v-up = +y; Y plane u = +x, v = +z
    // (image down = +z: its green points to -z). UDN blend
    vec3 np = normalize(N + w.x * vec3(0.0, tX.y, tX.x) + w.y * vec3(tY.x, 0.0, -tY.y) + w.z * vec3(tZ.x, tZ.y, 0.0));
    // the sun's part tilted by the detail normal; not on a face turned from the sun (a back face whose bake is the front's:
    // the camera-facing N points away from the light the lightmap holds, and the ratio would take the sun out)
    float dnNL = dot(N, uDNSun);
    float dnSun = mix(1.0, clamp(max(dot(np, uDNSun), 0.0) / max(dnNL, 0.08), 0.0, 2.5), smoothstep(0.02, 0.12, dnNL));
    float dnSky = mix(1.0, (0.6 + 0.4 * np.y) / (0.6 + 0.4 * N.y), uDNP.y) * (1.0 - 0.5 * uDNP.y * (1.0 - max(dot(np, N), 0.0)));
    irrAll = (irrAll - sunHere) * dnSky + sunHere * dnSun; sunHere *= dnSun;
    float dnA = 2.0 * (sX.b * w.x + sY.b * w.y + sZ.b * w.z);          // the colour's ratio, 1 = as baked
    diffuseColor.rgb *= max(mix(1.0, dnA, K.z * dnF), 0.0);
    dnRough = mix(1.0, clamp(2.0 - dnA, 0.6, 1.4), K.w * dnF);
    nSp = np;
  }
}
#endif
`;

// cfg: the scene file's atmosphere.detail_normals; root: the baked environment (ENV.scene); famBase: the scene's folder URL
// (beside its glb); assetRoot: the repository root URL (for the layer image); sunTo: () => the bake's sun direction (toward it)
export async function applyDetailNormals({ root, cfg, famBase, assetRoot, sunTo, problems, debug = false }) {
  const t0 = performance.now();
  const res = { on: false, materials: 0, groups: {}, skipped: {}, byFamily: {} };
  if (!cfg || cfg.off === true || !root) return res;
  const famUrl = new URL(cfg.fam_dir || 'detail_fam/', famBase);
  let famJ;
  try { famJ = await (await fetch(new URL('detail_fam.json', famUrl))).json(); }
  catch (e) { problems?.warn?.(`detail normals: no family maps at ${famUrl} (${e.message || e})`); return res; }
  const layers = await loadLayers(new URL(cfg.layers || 'game/assets/textures/detail/detail_layers.webp', assetRoot).href);
  // per family: 1/tile, normal strength, albedo amp, roughness amp (uniform array indexed by the family id)
  const K = FAMILIES.map((name) => {
    const f = cfg.families?.[name];
    return f && f.off !== true ? new THREE.Vector4(1, f.normal ?? 1, f.albedo ?? 0, f.rough ?? 0) : new THREE.Vector4(1, 0, 0, 0);
  });
  // tile_m: one number (square) or [u, v] (a photograph's own size, e.g. the rust layer 1.412 x 1.91 m)
  const Sz = FAMILIES.map((name) => { const t = cfg.families?.[name]?.tile_m ?? 1, [u, v] = Array.isArray(t) ? t : [t, t]; return new THREE.Vector2(1 / u, 1 / v); });
  const shared = {
    uDNTex: { value: layers }, uDNK: { value: K }, uDNS: { value: Sz }, uDNSun: { value: sunTo() },
    uDNF: { value: new THREE.Vector4(cfg.near_m ?? 2, cfg.far_m ?? 12, cfg.pix_m?.[0] ?? 0.004, cfg.pix_m?.[1] ?? 0.012) },
    uDNP: { value: new THREE.Vector2(cfg.bias ?? 0.4, cfg.sky ?? 0.5) },
  };
  const famTex = new Map(), sigOk = new Map(), nodesOf = new Map();
  root.traverse((o) => { const lm = o.userData?.lightmap; if (typeof lm === 'string') { const k = lm.split('/').pop().replace(/_lm\.[a-z]+$/, '');
    if (!nodesOf.has(k)) nodesOf.set(k, []); nodesOf.get(k).push(o); } });
  // every group with a map: checked against this glb, then its map loaded as ONE channel (R8: a 2048 map is 4 MB on the GPU,
  // not the 16 MB an RGBA image upload would take; the decoded pixels are let go after the upload)
  const loadFam = async (url) => {
    const bmp = await createImageBitmap(await (await fetch(url)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const w = bmp.width, h = bmp.height;
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(bmp, 0, 0); bmp.close?.();
    const rgba = cx.getImageData(0, 0, w, h).data, r = new Uint8Array(w * h);
    for (let i = 0; i < r.length; i++) r[i] = rgba[i * 4];
    const t = new THREE.DataTexture(r, w, h, THREE.RedFormat, THREE.UnsignedByteType);   // rows top-down, as the lightmaps (flipY off)
    t.colorSpace = THREE.NoColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.unpackAlignment = 1;
    t.onUpdate = () => { t.image.data = null; }; t.needsUpdate = true;
    return t;
  };
  // the materials that take the detail (the atmosphere's lightmapped ones; not the ground-detail sets, which have their own;
  // not cut-out decal atlases; glass and water are other materials) and their groups: only those groups' maps are loaded
  const wants = (m) => m?.isMeshBasicMaterial && m.lightMap && m.userData && ('sunStandIn' in m.userData) && m.defines?.GDETAIL === undefined && !/~cut/.test(m.name) && !(m.alphaTest > 0);
  const used = new Set();
  root.traverse((o) => { if (o.isMesh && (Array.isArray(o.material) ? o.material : [o.material]).some(wants)) { const g = groupOf(o); if (g) used.add(g.name); } });
  const jobs = [];
  for (const [name, nodes] of nodesOf) {
    const G = famJ.groups?.[name];
    if (!G?.map || !used.has(name)) continue;
    const s = uvSignature(nodes);   // the map must be this glb's: the lightmap UVs' area and centre within a small tolerance
    const ok = Math.abs(s.area - G.uv_area) <= 0.02 * Math.max(G.uv_area, 1e-6) && Math.abs(s.u - G.uv_centre[0]) < 0.01 && Math.abs(s.v - G.uv_centre[1]) < 0.01;
    sigOk.set(name, { ok, glb: [+s.area.toFixed(5), +s.u.toFixed(5), +s.v.toFixed(5)], map: [G.uv_area, ...G.uv_centre] });
    if (!ok) { problems?.warn?.(`detail normals: ${name}'s family map is not this glb's (lightmap UVs differ): left without detail; re-run tools/blender/detail_family_map.py on the matching -baked.blend`); continue; }
    jobs.push(loadFam(new URL(G.map, famUrl).href).then((t) => famTex.set(name, t)).catch((e) => problems?.warn?.(`detail normals: ${G.map}: ${e.message || e}`)));
  }
  await Promise.all(jobs);
  const famOf = (g) => famTex.get(g.name) || null;
  const scale = (famJ.scale || 30).toFixed(1);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      // (as wants() above, counted)
      if (!m?.isMeshBasicMaterial || !m.lightMap || !m.userData || !('sunStandIn' in m.userData)) continue;
      if (m.defines?.GDETAIL !== undefined) { res.skipped.ground_detail = (res.skipped.ground_detail || 0) + 1; continue; }
      if (/~cut/.test(m.name) || m.alphaTest > 0) { res.skipped.cutout = (res.skipped.cutout || 0) + 1; continue; }
      if (m.userData.detailN) continue;   // (a material shared by two meshes: once)
      const g = groupOf(o); if (!g) continue;
      const ft = famOf(g); if (!ft) { res.skipped[g.name] = 'no map'; continue; }
      m.userData.detailN = true; res.materials++; res.groups[g.name] = (res.groups[g.name] || 0) + 1;
      const prevOBC = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);
      m.defines = Object.assign(m.defines || {}, { DETAILN: '', DN_SCALE: scale, DN_DEBUG: debug ? 1 : 0 });
      m.onBeforeCompile = (sh, rr) => {
        prevOBC?.call(m, sh, rr);
        Object.assign(sh.uniforms, shared, { uDNFam: { value: ft } });
        const before = sh.fragmentShader;
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL_PARS}`)
          .replace('float pLit = max(sunHere.r', `${GLSL_MAIN}\n                  float pLit = max(sunHere.r`)
          .replace('reflectedLight.indirectSpecular += spSurface(', '#ifdef DETAILN\n  rSp = clamp(rSp * dnRough, 0.03, 1.0);\n#endif\n  reflectedLight.indirectSpecular += spSurface(');
        if (!sh.fragmentShader.includes('int dnFam') || before === sh.fragmentShader) problems?.warn?.(`detail normals: ${m.name}: the atmosphere's shader changed, no detail`);
      };
      m.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|dn${debug ? 'd' : ''}`;
      m.needsUpdate = true;
    }
  });
  for (const [, t] of famTex) if (t) res.byFamily.maps = (res.byFamily.maps || 0) + 1;
  res.on = res.materials > 0; res.signatures = Object.fromEntries(sigOk); res.ms = Math.round(performance.now() - t0);
  res.setSun = (v) => shared.uDNSun.value.copy(v);
  res.shared = shared;
  return res;
}
