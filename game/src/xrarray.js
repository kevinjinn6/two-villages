// XR texture-array merge (unpublished FPS repair candidate, 2026-12-10). The author: "Prioritize the largest whole-frame costs
// at the busy-village viewpoints." Measured (emulated Quest 2, Shek Tsai Leng, the lane and the taxi, four headings): of
// ~1,000-1,150 draws a frame, the plant and tree impostor cards were 162-176 (54 meshes, frustum culling off: every card
// mesh is drawn in every view, once an eye) and the plain baked buildings ~130 (92 meshes, ~6,000 triangles in all). The
// building merge (xr.js xrMerge) cannot join them: each has its own colour picture.
//
// Here, for the scene file's xr_array.meshes only, meshes whose headset materials are the same in everything but the colour
// picture (xr.js xrMaterialKey with the picture's own identity replaced by its shape: size, colour space, wrapping,
// filtering, UV channel and transform), whose geometry has the same attributes, and whose world matrix is the same, are
// joined into one mesh. Each picture becomes one layer of a GPU texture array (WebGL 2 TEXTURE_2D_ARRAY, the same internal
// format, SRGB8_ALPHA8 or RGBA8). Every original mip is copied through one reusable layer buffer into a renderer-owned
// array; no array framebuffer blits or mip generation. The actual array sampler is compared with each source before
// any original is hidden. No decoded image is needed or retained. Each vertex
// carries its layer (attribute xrLayer). The material is a copy of the first's; its shader is the original's, every sample
// of `map` read from the array instead (`texture2D(map, uv[, bias])` -> the layer's texel). So the same pixels, the same
// shading, sway, billboarding, card light and grades: only the number of draws changes.
//
// - The originals stay in the scene (names, materials, collision, the state code's cut boxes), on layer 7 (no camera draws
//   it), as xrMerge's. A cut box that edits an original's index afterwards (a state's: the emptied lane's potted plants)
//   calls the joined mesh's rebuild(), so the cut shows in the headset too.
// - Planned before anything is copied (r32, 2026-12-09): the root batches and the owner-local ones together; pictures alike in
//   storage and sampling share arrays (at most max_mb each, default 64 MB with mips), each picture copied ONCE whatever groups
//   use it (a group split over two arrays only when it must be); a chunk copies only pictures a joined piece draws.
// - A chunk's pictures leave the GPU right after it is built, if a fresh look at the whole scene finds nothing else needing
//   them: no object not merged (the joined meshes' other maps included), no mesh still to be joined by any slot but its colour
//   picture. (An earlier per-chunk deletion from a stale count freed pictures still drawn: three then re-uploaded a released
//   image.) So the GPU holds at most one chunk more than before while the arrays are built.
// - The joined originals' vertex buffers then leave the GPU too (freeMergedGeometry; also after xr.js xrMerge).
// - Only meshes on layer 0, visible with all their ancestors, one material, no groups, morphs, own draw order or hooks.
// - A material with its own shader patch joins only if that patch is known to depend on nothing but its key: xrLite's
//   lightmap decode (key xrlm...) or a material that names its patch's inputs (userData.xrArrKey: atmosphere.js's cards).
// ?xrarray=0 leaves it out; ?xrarray=keep keeps the pictures on the GPU, for a same-frame comparison (__test.xrArrayShow).
import * as THREE from 'three';
import { xrMaterialKey } from './xr.js?v=20261210r38';
import { makeArrayCopier, arrayLevels } from './xrarraycopy.js?v=20261210r36';

const shapeKey = (t) => [t.image?.width, t.image?.height, t.colorSpace, t.channel, t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.rotation,
  t.center.x, t.center.y, t.wrapS, t.wrapT, t.flipY, t.magFilter, t.minFilter, t.anisotropy, t.format, t.type, t.generateMipmaps, t.premultiplyAlpha, t.internalFormat, arrayLevels(t)].join(',');
const texId = (t) => t.source?.uuid ?? t.uuid;

function patchShader(sh) {
  if (sh.fragmentShader.includes('#include <map_fragment>')) sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment);
  const n0 = (sh.fragmentShader.match(/texture2D\s*\(\s*map\s*,/g) || []).length;
  sh.fragmentShader = sh.fragmentShader.replace(/texture2D\s*\(\s*map\s*,/g, 'xrArrMap(')
    .replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uXrArr;\nflat varying highp float vXrL;\n' +
      'vec4 xrArrMap(vec2 uv) { return texture(uXrArr, vec3(uv, vXrL)); }\nvec4 xrArrMap(vec2 uv, float b) { return texture(uXrArr, vec3(uv, vXrL), b); }');
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute highp float xrLayer;\nflat varying highp float vXrL;')
    .replace(/void\s+main\s*\(\s*\)\s*\{/, (m) => `${m}\n  vXrL = xrLayer;`);
  return n0;
}

// one joined geometry: every attribute concatenated (the first part's array type where all agree, else Float32), the index
// Uint32, each part's vertices offset; plus xrLayer
function joinGeometry(parts, layerOf) {
  const g0 = parts[0].geometry, names = Object.keys(g0.attributes);
  let nV = 0, nI = 0; const starts = [];
  for (const o of parts) { const g = o.geometry, v = g.attributes.position.count; starts.push(nV); nV += v; nI += g.index ? g.index.count : v; }
  const out = new THREE.BufferGeometry();
  for (const k of names) {
    const a0 = g0.attributes[k], same = parts.every((o) => { const a = o.geometry.attributes[k]; return a && !a.isInterleavedBufferAttribute && a.array.constructor === a0.array.constructor && a.itemSize === a0.itemSize && a.normalized === a0.normalized; });
    const Ctor = same ? a0.array.constructor : Float32Array, arr = new Ctor(nV * a0.itemSize);
    parts.forEach((o, i) => { const a = o.geometry.attributes[k];
      if (same) arr.set(a.array.subarray(0, a.count * a.itemSize), starts[i] * a.itemSize);
      else for (let j = 0; j < a.count; j++) for (let c = 0; c < a0.itemSize; c++) arr[(starts[i] + j) * a0.itemSize + c] = a.getComponent(j, c); });
    out.setAttribute(k, new THREE.BufferAttribute(arr, a0.itemSize, same ? a0.normalized : false));
  }
  const L = new Float32Array(nV); parts.forEach((o, i) => L.fill(layerOf(o), starts[i], starts[i] + o.geometry.attributes.position.count));
  out.setAttribute('xrLayer', new THREE.BufferAttribute(L, 1));
  out.setIndex(new THREE.BufferAttribute(new Uint32Array(nI), 1));
  const rebuild = () => {   // each part's index as it is now (a cut box may have dropped triangles), offset to its vertices
    const ix = out.index.array; let w = 0;
    parts.forEach((o, i) => { const g = o.geometry, s = starts[i];
      if (g.index) { const a = g.index.array, c = g.index.count; for (let j = 0; j < c; j++) ix[w++] = a[j] + s; }
      else for (let j = 0, c = g.attributes.position.count; j < c; j++) ix[w++] = j + s; });
    out.setDrawRange(0, w); out.index.needsUpdate = true; return w;
  };
  rebuild();
  out.computeBoundingBox(); out.computeBoundingSphere();
  return { geometry: out, rebuild };
}

// the array's storage and sampling: pictures alike in these share one array whatever material, place or state uses them
const poolKey = (t) => [t.image?.width, t.image?.height, t.colorSpace, t.format, t.type, t.generateMipmaps, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.internalFormat, arrayLevels(t), t.flipY, t.premultiplyAlpha, t.unpackAlignment].join(',');

// every texture a material holds (its maps, its uniforms, its userData), as the page's sceneTextures(true); skip: a slot left out
function texOf(m, add, skip = null) {
  const a = (v) => { if (v?.isTexture) add(v); else if (Array.isArray(v)) v.forEach(a); };
  for (const [k, v] of Object.entries(m)) if (k !== skip) a(v);
  if (m.uniforms) for (const u of Object.values(m.uniforms)) a(u?.value);
  if (m.userData) for (const v of Object.values(m.userData)) a(v);
}

// The vertex buffers of every mesh a headset merge drew another way (userData.xrMergedInto: xr.js xrMerge's and this file's
// originals, on layer 7, never drawn again) off the GPU, unless a mesh still drawn shares the geometry. Their arrays stay in
// memory: a restore, a same-frame comparison or a later user uploads them again. uploaded_MiB counts only geometry three had
// uploaded (it listens for a geometry's dispose from its first upload on); the rest was never on the GPU.
export function freeMergedGeometry(root) {
  const live = new Set(), hidden = new Set();
  root.traverse((o) => { if (!o.isMesh) return; (o.userData.xrMergedInto ? hidden : live).add(o.geometry); });
  let up = 0, never = 0, n = 0;
  for (const g of hidden) { if (live.has(g) || g.userData.xrFreed) continue;
    let b = g.index ? g.index.array.byteLength : 0; for (const a of Object.values(g.attributes)) b += (a.array || a.data?.array)?.byteLength || 0;
    if (g._listeners?.dispose?.length) { up += b; n++; g.dispose(); g.userData.xrFreed = true; } else never += b; }
  return { freed: n, uploaded_MiB: +(up / 1048576).toFixed(1), never_uploaded_MiB: +(never / 1048576).toFixed(1) };
}

// passes: [{ meshes, owner_local }] planned together, so a picture used by several groups (a root batch and a state's, two
// vehicles) is copied ONCE, into one array that every group using it draws from (r32: 19 pictures, 87 MiB, had been copied twice)
export async function xrArrayMerge(root, renderer, { verify = false, meshes = [], owner_local = false, passes = null, max_mb = 64, yieldFn = null, keep = false, users = null, free_geometry = true } = {}) {
  const gl = renderer.getContext(), t0 = performance.now(), MiB = 1048576;
  if (!(typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext)) return { skipped: { 'not WebGL 2': 1 }, made: 0, restore() {} };
  passes ||= [{ meshes, owner_local }];
  root.updateMatrixWorld(true);
  const rootInv = root.matrixWorld.clone().invert(), skipped = {}, skip = (w) => { skipped[w] = (skipped[w] || 0) + 1; };
  const groups = [], claimed = new Set(); let before = 0;
  // ---- 1. the groups (as before: same headset material but the picture, same attributes, same matrix), pass by pass
  for (const P of passes) {
    const ol = !!P.owner_local, list = P.meshes || [];
    const listed = (n) => { n = n.replace(/~xr\d+$/, ''); return list.some((p) => (p.endsWith('*') ? n.startsWith(p.slice(0, -1)) : n === p)); };
    // owner-local (as xrMerge's): the owner is the mesh's nearest listed ANCESTOR, the joined mesh goes under it (its motion,
    // show / hide and state still take it), and only its direct children join
    const ownerOf = (o) => { for (let p = ol ? o.parent : o; p && p !== root; p = p.parent) if (listed(p.name || '')) return p; return null; };
    const shown = (o, own) => { for (let p = o; p && !(ol && p === own); p = p.parent) if (!p.visible) return false; return true; };
    const byKey = new Map();
    root.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || claimed.has(o)) return;
      const own = ownerOf(o); if (!own) return;
      if (ol && o.parent !== own) return skip('owner-local boundary');
      if (o.userData.xrMergedInto || o.layers.mask !== 1) return skip('not drawn (merged or culled layer)');
      if (!shown(o, own)) return skip('hidden');
      const m = o.material;
      if (Array.isArray(m)) return skip('material array');
      const mk = xrMaterialKey(m);
      if (!mk || !m.map) return skip('not a plain headset material with a picture');
      if (m.transparent || m.opacity !== 1) return skip('transparent or faded (drawn in its own order)');
      const ck = typeof m.customProgramCacheKey === 'function' ? String(m.customProgramCacheKey()) : '';
      if (m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && !(m.userData.xrArrKey != null || /^xrlm-?[\d.]+,-?[\d.]+$/.test(ck))) return skip('own shader patch, inputs not named');
      const g = o.geometry;
      if (g.groups?.length > 1 || Object.keys(g.morphAttributes || {}).length || g.attributes.xrLayer) return skip('groups or morphs');
      if (o.renderOrder || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return skip('own draw order or hook');
      const tp = renderer.properties.get(m.map);
      if (!tp.__webglTexture || m.map.isCompressedTexture || m.map.isDataArrayTexture || m.map.isCubeTexture || m.map.isVideoTexture || m.map.isCanvasTexture) return skip('picture not on the GPU as a plain 2D texture');
      if (m.map.type !== THREE.UnsignedByteType || m.map.format !== THREE.RGBAFormat) return skip('picture not RGBA8');
      if (m.map.image.width > gl.getParameter(gl.MAX_TEXTURE_SIZE) || m.map.image.height > gl.getParameter(gl.MAX_TEXTURE_SIZE)) return skip('picture exceeds array size limit');
      let layerBytes = 0; for (let level = 0; level < arrayLevels(m.map); level++) layerBytes += Math.max(1, m.map.image.width >> level) * Math.max(1, m.map.image.height >> level) * 4;
      if (layerBytes > max_mb * MiB) return skip('picture exceeds array memory budget');
      const attrs = Object.keys(g.attributes).sort().map((k) => `${k}:${g.attributes[k].itemSize}`).join(',');
      const key = [mk.split('|').map((s, i) => (i === 1 ? shapeKey(m.map) : s)).join('|'), m.userData.xrArrKey ?? '', attrs,
        ol ? own.uuid + ':' + o.matrix.elements.map((v) => v.toFixed(5)).join(',') : o.matrixWorld.elements.map((v) => v.toFixed(5)).join(','), o.frustumCulled, o.castShadow, o.receiveShadow].join('#');
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(o);
    });
    for (const l of byKey.values()) { before += l.length; if (l.length < 2) continue;
      l.forEach((o) => claimed.add(o)); groups.push({ list: l, ol, own: ownerOf(l[0]) }); }
  }
  // ---- 2. the plan: pools (pictures alike in storage and sampling), chunks of at most max_mb, each picture in ONE chunk
  const pools = new Map();
  for (const G of groups) {
    const t = G.list[0].material.map, k = poolKey(t);
    if (!pools.has(k)) { let lb = 0; for (let level = 0; level < arrayLevels(t); level++) lb += Math.max(1, t.image.width >> level) * Math.max(1, t.image.height >> level) * 4;
      pools.set(k, { t0: t, layerBytes: lb, perArr: Math.max(1, Math.min(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS), Math.floor(max_mb * MiB / lb))), groups: [], chunks: [], chunkOf: new Map() }); }
    G.pool = pools.get(k);
    G.srcs = []; G.tex = new Map();
    for (const o of G.list) { const id = texId(o.material.map); if (!G.tex.has(id)) { G.tex.set(id, o.material.map); G.srcs.push(id); } }
    pools.get(k).groups.push(G);
  }
  const chunks = [];
  for (const P of pools.values()) {
    const chunkOf = P.chunkOf;
    // the largest groups first; a group's new pictures go together into the chunk that already holds most of its others and
    // has room for them all (so a group is split over two arrays, two draws, only when it must be)
    for (const G of [...P.groups].sort((a, b) => b.srcs.length - a.srcs.length)) {
      const need = G.srcs.filter((id) => !chunkOf.has(id)); if (!need.length) continue;
      const have = new Map(); for (const id of G.srcs) { const c = chunkOf.get(id); if (c) have.set(c, (have.get(c) || 0) + 1); }
      let best = null, bestN = -1;
      for (const c of P.chunks) if (c.srcs.length + need.length <= P.perArr && (have.get(c) || 0) > bestN) { best = c; bestN = have.get(c) || 0; }
      const put = (c, ids) => ids.forEach((id) => { c.srcs.push(id); c.tex.set(id, G.tex.get(id)); chunkOf.set(id, c); });
      if (best) put(best, need);
      else for (let i = 0; i < need.length; i += P.perArr) { const c = { pool: P, srcs: [], tex: new Map(), parts: [] }; P.chunks.push(c); chunks.push(c); put(c, need.slice(i, i + P.perArr)); }
    }
  }
  // each group's meshes, by the chunk of their picture: a piece of 2+ joins; a lone mesh stays as it is
  const joinedObjs = new Set(); let splitGroups = 0;
  for (const G of groups) {
    const by = new Map(); for (const o of G.list) { const c = G.pool.chunkOf.get(texId(o.material.map)); if (!by.has(c)) by.set(c, []); by.get(c).push(o); }
    if (by.size > 1) splitGroups++;
    for (const [c, list] of by) if (list.length > 1) { c.parts.push({ G, list }); list.forEach((o) => joinedObjs.add(o)); }
  }
  // a chunk copies only the pictures a joined piece draws from
  for (const c of chunks) { const used = new Set(); for (const p of c.parts) for (const o of p.list) used.add(texId(o.material.map));
    c.srcs = c.srcs.filter((id) => used.has(id)); c.layer = new Map(c.srcs.map((id, i) => [id, i])); }
  // every texture object of each picture source (three keeps one GPU copy per source while any of them is a user)
  const srcObjs = new Map();
  (users || root).traverse((o) => { if (o.material) for (const m of [].concat(o.material)) if (m) texOf(m, (t) => { const id = texId(t); if (!srcObjs.has(id)) srcObjs.set(id, new Set()); srcObjs.get(id).add(t); }); });
  // ---- 3. build, chunk by chunk; each chunk's pictures off the GPU as soon as it is built, if nothing else needs them
  const made = [], originals = [], arrays = [], deletedSrc = (xrArrayMerge.deleted ||= new Set()), keptBy = [];
  const verified = []; let dropped = 0;
  let layersN = 0, arrBytes = 0, texDeleted = 0, texDeletedBytes = 0, texKept = 0, texObjsDisposed = 0, extra = 0, peakExtra = 0, checkMs = 0;
  const stagingBytes = Math.max(0, ...chunks.filter((c) => c.srcs.length).map((c) => c.pool.t0.image.width * c.pool.t0.image.height * 4));
  const copier = makeArrayCopier(renderer, stagingBytes, yieldFn);
  const pending = new Map();
  for (const c of chunks) for (const id of c.srcs) pending.set(id, (pending.get(id) || 0) + 1);
  let copyStats;
  try {
    for (const c of chunks) {
      if (!c.srcs.length) continue;
      const t0m = c.pool.t0, w = t0m.image.width, h = t0m.image.height, n = c.srcs.length;
      peakExtra = Math.max(peakExtra, extra + c.pool.layerBytes * n);
      let copied;
      try {
        copied = await copier.copy(c.srcs.map((id) => c.tex.get(id)));
      } catch (e) {
        for (const id of c.srcs) pending.set(id, pending.get(id) - 1);
        for (const part of c.parts) for (const o of part.list) joinedObjs.delete(o);
        dropped++; skip('array copy or sampler failed');
        verified.push({ array: `${w}x${h}x${n}`, fmt: t0m.colorSpace === THREE.SRGBColorSpace ? 'SRGB8_ALPHA8' : 'RGBA8', ok: false, err: { copy: String(e.message || e) }, fb: null, px: [], error: String(e.message || e) });
        continue; // No original, geometry or source texture has been changed.
      }
      for (const id of c.srcs) pending.set(id, pending.get(id) - 1);
      const at = copied.tex;
      // Prepare the entire chunk privately. A failed geometry/material allocation must leave
      // every original visible, with its original material data and GPU texture still alive.
      const prepared = [];
      try { for (const { G, list: parts } of c.parts) {
        const m0 = parts[0].material, tm = m0.map;
        let geometry, rebuild, dummy, nm;
        try {
        ({ geometry, rebuild } = joinGeometry(parts, (o) => c.layer.get(texId(o.material.map))));
        // the stand-in map keeps USE_MAP and the group's own UV transform (offset, repeat, rotation, centre)
        dummy = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); dummy.channel = tm.channel; dummy.colorSpace = tm.colorSpace;
        dummy.offset.copy(tm.offset); dummy.repeat.copy(tm.repeat); dummy.rotation = tm.rotation; dummy.center.copy(tm.center); dummy.matrixAutoUpdate = tm.matrixAutoUpdate; dummy.matrix.copy(tm.matrix); dummy.needsUpdate = true;
        const ud0 = m0.userData;
        try { m0.userData = {}; nm = m0.clone(); } finally { m0.userData = ud0; }
        nm.name = `${m0.name} (xr array)`; nm.map = dummy; nm.userData = { ...ud0, xrArray: at.name };
        const prev = m0.onBeforeCompile, prevKey = m0.customProgramCacheKey, U = { value: at };
        nm.onBeforeCompile = (sh, r) => { if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(m0, sh, r); sh.uniforms.uXrArr = U; nm.userData.xrArrSamples = patchShader(sh); };
        nm.customProgramCacheKey = () => `${typeof prevKey === 'function' ? prevKey.call(m0) : ''}|xrarr`;
        const mesh = new THREE.Mesh(geometry, nm);
        const own = G.own, parent = G.ol ? own : root;
        mesh.name = `${own.name.replace(/~xr\d+$/, '')}~xra${made.length + prepared.length}${G.ol ? 'o' : ''}`;
        mesh.matrix.multiplyMatrices(G.ol ? own.matrixWorld.clone().invert() : rootInv, parts[0].matrixWorld); mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale); mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = parts[0].frustumCulled; mesh.castShadow = parts[0].castShadow; mesh.receiveShadow = parts[0].receiveShadow;
        mesh.userData.xrArrayOf = parts.map((o) => o.name); mesh.userData.rebuild = rebuild;
        prepared.push({ mesh, parent, parts, rebuild });
        } catch (e) { geometry?.dispose(); dummy?.dispose(); nm?.dispose(); throw e; }
      } } catch (e) {
        for (const { mesh } of prepared) { mesh.geometry.dispose(); mesh.material.map?.dispose(); mesh.material.dispose(); }
        copied.target.dispose();
        for (const part of c.parts) for (const o of part.list) joinedObjs.delete(o);
        dropped++; skip('array geometry or material preparation failed');
        verified.push({ array: `${w}x${h}x${n}`, ok: false, err: { prepare: String(e.message || e) }, fb: null, px: [], error: String(e.message || e) });
        continue;
      }
      verified.push({ array: `${w}x${h}x${n}`, ok: true, levels: copied.levels });
      arrays.push(copied); arrBytes += c.pool.layerBytes * n; layersN += n; extra += c.pool.layerBytes * n;
      for (const { mesh, parent, parts, rebuild } of prepared) {
        parent.add(mesh); mesh.updateMatrixWorld(true); made.push(mesh);
        for (const o of parts) { originals.push([o, o.layers.mask]); o.layers.set(7); o.userData.xrMergedInto = mesh.name; o.userData.xrArrayRebuild = rebuild; }
      }
      // this chunk's pictures off the GPU, unless anything still needs them NOW (counted afresh: the scene may have changed
      // during the yields): every object not merged (the joined meshes included: their other maps), and the meshes still to be
      // joined (later chunks) by every slot but their colour picture, which the arrays take
      if (!keep) {
        const tc = performance.now(), inUse = new Map(), note = (o, m) => (t) => { const id = texId(t); if (!inUse.has(id)) inUse.set(id, `${o.name || o.type}/${m.name}`); };
        (users || root).traverse((o) => { if (!o.material || o.userData.xrMergedInto) return;
          const later = joinedObjs.has(o);
          for (const m of [].concat(o.material)) if (m) texOf(m, note(o, m), later ? 'map' : null); });
        if (users?.environment?.isTexture) inUse.set(texId(users.environment), 'environment');
        for (const [id, count] of pending) if (count > 0) inUse.set(id, 'source of a later array pool');
        for (const id of c.srcs) {
          const t = c.tex.get(id);
          if (inUse.has(id) || deletedSrc.has(id)) { texKept++; keptBy.push(`${t.name || id.slice(0, 8)} <- ${inUse.get(id) || 'deleted before'}`); continue; }
          const b = c.pool.layerBytes; texDeletedBytes += b; extra -= b; texDeleted++;
          for (const u of srcObjs.get(id) || [t]) { u.userData.xrArrDeleted = true; u.dispose(); texObjsDisposed++; } deletedSrc.add(id); }
        checkMs += performance.now() - tc;
      }
      if (yieldFn) await yieldFn(`texture arrays ${made.length}`);
    }
  } finally {
    copyStats = copier.stats(); copier.dispose();
  }
  // ---- 4. the joined originals' vertex buffers off the GPU (freeMergedGeometry)
  const geo = free_geometry ? freeMergedGeometry(users || root) : null;
  const after = before - originals.length + made.length;
  return {
    before, after, made: made.length, arrays_n: arrays.length, layers: layersN, groups: groups.length, groups_split: splitGroups,
    array_MiB: +(arrBytes / MiB).toFixed(1), pictures_deleted: texDeleted, pictures_deleted_MiB: +(texDeletedBytes / MiB).toFixed(1),
    pictures_kept_in_use: texKept, kept_by: keptBy, texture_objects_disposed: texObjsDisposed,
    est_settled_extra_MiB: +(extra / MiB).toFixed(1), est_peak_extra_MiB: +((peakExtra + stagingBytes) / MiB).toFixed(1), geometry: geo,
    check_ms: Math.round(checkMs), ms: Math.round(performance.now() - t0), skipped,
    verify: { checked: verified.length, failed: dropped, first_fail: verified.find((v) => !v.ok) || null, sample: verified[0] || null },
    transfer: copyStats,
    arrays: made.map((m) => [m.name, m.userData.xrArrayOf.length, m.material.userData.xrArray]),
    // for the test page only (?xrarray=keep: the pictures not deleted): the joined meshes (on) or their originals (off), same frame
    show(on) { for (const m of made) m.visible = !!on; for (const [o, mask] of originals) o.layers.mask = on ? 128 : mask; return made.length; },
    // for the test page only: the originals drawn again (their pictures, deleted above, upload again only if still decoded)
    restore() { for (const m of made) { m.removeFromParent(); m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); }
      for (const [o, mask] of originals) { o.layers.mask = mask; delete o.userData.xrMergedInto; delete o.userData.xrArrayRebuild; }
      for (const a of arrays) a.target.dispose(); renderer.resetState(); },
  };
}
