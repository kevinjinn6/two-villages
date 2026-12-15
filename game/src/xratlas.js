// XR people atlas (r31, 2026-12-08; note_by: claude). The author: "proceed with XR-specific material/texture atlasing,
// starting with the highest-cost people in the busy lane. Preserve geometry, animation, visual detail and material
// appearance. Keep transparent or otherwise incompatible materials separate."
//
// A person in the headset is drawn as one call per mesh per eye. After xrJoinParts (the parts that already share a material,
// joined), what is left are parts with their own small materials: hems, cuffs, boot bakes, buttons, cords, pouches. They
// differ only in their colour picture (a small bake, or none) and colour factor. Those parts are joined here into one
// skinned mesh, bound to the same skeleton, drawing from one atlas of their pictures:
//
// - a part qualifies (class A) when it is a SkinnedMesh with one MeshStandard / MeshPhysical material, opaque (not
//   transparent, no alpha test, opacity 1), with no map other than the colour map (no normal, bump, AO, light, emissive,
//   roughness / metalness, alpha, displacement, clearcoat, sheen, specular, iridescence, transmission or anisotropy map), no
//   vertex colours, no morph targets, no posed creases (userData.wrinkles), a colour factor within 0-1, and a colour map
//   (if any) at most `max_px` on a side, not transformed (offset 0, repeat 1, rotation 0, UV channel 0) with UVs inside
//   [-tol, 1 + tol]. Every other part (the 2048 skin and shirt bakes, normal-mapped trousers, hair, lashes, eyes, the tiled
//   straw hat) is left as it is.
// - parts are joined only with parts of the same parent, skeleton and bind matrix, local matrix, side, shading flags,
//   shadows, roughness and metalness (to 0.005), the physical material's scalars, and attribute set, so the joined mesh shades
//   exactly as each part did; the colour factor is baked into its tile (sRGB decode x factor, encode), the material's colour
//   is white.
// - the atlas: each distinct (picture, colour) a tile at its own size (so the mip level chosen is the same as before), edges
//   extruded 8 px, solid colours a 32 px block (UVs at its centre), shelf-packed into the smallest rectangle that holds them
//   (any size up to 2048: WebGL 2 mipmaps it). It is an ImageBitmap texture (flipY false, as GLTFLoader's), so texlife releases its decoded copy
//   once it is on the GPU. Atlases are cached by their tiles: a variant copy with the same tints shares its atlas.
// - geometry: the parts' geometries (UVs remapped into their tiles, a part without UVs given its tile's centre) merged into
//   one; the originals are disposed, as xrJoinParts does. Joined and original buffers are the same size; the temporary
//   allocations are the UV copies and the 2D canvas (released when the bitmap is made).
// Runtime only, headset pages only (?xratlas=0 off). The skeleton, bones, clips, materials' later patches (patchPerson,
// the room probe) take the joined mesh as any other.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const OTHER_MAPS = ['normalMap', 'bumpMap', 'aoMap', 'lightMap', 'emissiveMap', 'metalnessMap', 'roughnessMap', 'alphaMap',
  'displacementMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap',
  'specularIntensityMap', 'specularColorMap', 'iridescenceMap', 'iridescenceThicknessMap', 'transmissionMap', 'thicknessMap',
  'anisotropyMap', 'envMap'];
const PHYS = ['clearcoat', 'clearcoatRoughness', 'sheen', 'sheenRoughness', 'specularIntensity', 'ior', 'iridescence',
  'transmission', 'thickness', 'anisotropy', 'reflectivity'];
const PAD = 8, SOLID = 32;

/** Why a mesh is not joined (null: it qualifies). */
export function atlasReason(o, opt = {}) {
  const max_px = opt.max_px ?? 512, tol = opt.tol ?? 0.02;
  if (!o.isSkinnedMesh) return 'not skinned';
  if (!o.visible && !opt.ignoreHidden) return 'hidden';
  if (Array.isArray(o.material)) return 'multi-material';
  const m = o.material, g = o.geometry;
  if (!m || !(m.isMeshStandardMaterial)) return 'not standard';
  if (m.transparent || m.alphaTest > 0 || m.opacity < 1 || m.alphaToCoverage || m.transmission > 0) return 'transparent';
  if (m.vertexColors || g.attributes.color) return 'vertex colours';
  if ((g.morphAttributes && Object.keys(g.morphAttributes).length) || o.morphTargetInfluences?.length) return 'morphs';
  if (o.userData.wrinkles || m.userData.wrinkles) return 'creases';
  if (m.onBeforeCompile && m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return 'patched';
  for (const k of OTHER_MAPS) if (m[k]) return 'map:' + k;
  if (m.emissive && (m.emissive.r || m.emissive.g || m.emissive.b) && m.emissiveIntensity > 0) return 'emissive';
  if (m.sheenColor && m.sheen > 0) return 'sheen';
  if (m.color.r > 1 || m.color.g > 1 || m.color.b > 1) return 'colour over 1';
  if (g.groups?.length > 1) return 'groups';
  const t = m.map;
  if (t) {
    const d = t.image, w = d?.width || d?.naturalWidth || 0, h = d?.height || d?.naturalHeight || 0;
    if (!w || !h || d?.released) return 'picture gone';
    if (Math.max(w, h) > max_px) return 'picture ' + Math.max(w, h);
    if (t.channel || t.offset.x || t.offset.y || t.repeat.x !== 1 || t.repeat.y !== 1 || t.rotation) return 'transformed';
    if (t.flipY) return 'flipY';
    const uv = g.attributes.uv;
    if (!uv) return 'no uv';
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < uv.count; i++) { const a = uv.getX(i), b = uv.getY(i); if (a < lo) lo = a; if (b < lo) lo = b; if (a > hi) hi = a; if (b > hi) hi = b; }
    if (lo < -tol || hi > 1 + tol) return 'uv ' + lo.toFixed(2) + '..' + hi.toFixed(2);
  }
  return null;
}

const r3 = (x) => Math.round(x * 200) / 200;   // 0.005
function groupKey(o) {
  const m = o.material, g = o.geometry;
  const attrs = Object.keys(g.attributes).filter((k) => k !== 'uv' && k !== 'uv1' && k !== 'uv2' && k !== 'tangent').sort()
    .map((k) => k + ':' + g.attributes[k].itemSize + ':' + (g.attributes[k].normalized ? 'n' : '')).join(',');
  // the skeleton by its bones and their inverses (a variant copy gives each mesh its own Skeleton object over the same bones)
  const sk = o.skeleton, skKey = sk ? sk.bones.map((b) => b.uuid).join(',') + '#' + sk.boneInverses.map((m) => m.elements.map((x) => x.toFixed(4)).join(',')).join(';') : '';
  return [o.parent?.uuid, skKey, o.bindMatrix.elements.map((x) => x.toFixed(5)).join(','), o.bindMode,
    o.matrix.elements.map((x) => x.toFixed(5)).join(','), m.type, m.side, m.flatShading, m.wireframe, m.fog, m.toneMapped,
    m.depthTest, m.depthWrite, m.polygonOffset, m.dithering, r3(m.roughness), r3(m.metalness), r3(m.envMapIntensity ?? 1),
    m.isMeshPhysicalMaterial ? PHYS.map((k) => r3(m[k] ?? 0)).join(',') + (m.specularColor?.getHexString() || '') : '',
    o.visible, o.castShadow, o.receiveShadow, o.renderOrder, o.layers.mask, attrs].join('|');
}

// sRGB byte -> linear, and linear -> sRGB byte (4096 steps)
const DEC = new Float32Array(256), ENC = new Uint8Array(4097);
for (let i = 0; i < 256; i++) { const c = i / 255; DEC[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
for (let i = 0; i <= 4096; i++) { const l = i / 4096, c = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055; ENC[i] = Math.round(Math.min(1, Math.max(0, c)) * 255); }
const encLin = (l) => ENC[Math.round(Math.min(1, Math.max(0, l)) * 4096)];

const cache = new Map();   // tiles key -> Promise<{ tex, rects, size, bytes }>
const geoCache = new Map();   // the parts' geometries + tiles -> the joined geometry (variant copies share their parts' geometries)
const stats = { meshesBefore: 0, meshesAfter: 0, atlases: 0, atlasBytes: 0, cacheHits: 0, tempBytes: 0, geoBytes: 0, ms: 0, skipped: {} };
const kept = [];
/** (checks, ?xratlas=keep) the joined meshes' skinned vertices against the original parts' (every `step`th vertex), in metres. */
export function xrAtlasVerify(step = 7) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(); let max = 0, n = 0;
  for (const { m, list } of kept) {
    m.updateMatrixWorld(true); let off = 0;
    for (const o of list) {
      const c = o.geometry.attributes.position.count;
      for (let j = 0; j < c; j += step) { m.getVertexPosition(off + j, a); m.localToWorld(a); o.getVertexPosition(j, b); o.localToWorld(b); max = Math.max(max, a.distanceTo(b)); n++; }
      off += c;
    }
  }
  return { meshes: kept.length, vertices: n, max_m: max };
}
/** (checks, ?xratlas=keep) true: the joined meshes drawn; false: the original parts, in the same pose. Returns the count. */
export function xrAtlasShow(on) { for (const { m, list } of kept) { m.visible = !!on; for (const o of list) o.visible = !on; } return kept.length; }
export const xrAtlasStats = () => { const { srcSeen, ...o } = stats; return JSON.parse(JSON.stringify(o)); };

const tileId = (m) => (m.map ? m.map.source.uuid : 'solid') + ':' + m.color.getHexString(THREE.LinearSRGBColorSpace);

function pack(tiles) {
  // tiles: [{ id, w, h }] (padded sizes, multiples of 8); shelf packing, tallest first, at the width that gives the smallest
  // rectangle (WebGL 2 mipmaps a texture of any size, so the atlas is the packed rectangle, not a power of two)
  const list = [...tiles].sort((a, b) => b.h - a.h || b.w - a.w);
  const area = list.reduce((s, t) => s + t.w * t.h, 0), wMax = Math.max(...list.map((t) => t.w)), wSum = list.reduce((s, t) => s + t.w, 0);
  let best = null;
  for (let W = wMax; W <= Math.min(wSum, 2048); W += 8) {
    if (W < Math.sqrt(area) * 0.7 && W < wSum) continue;
    let x = 0, y = 0, shelf = 0; const at = new Map();
    for (const t of list) { if (x + t.w > W) { y += shelf; x = 0; shelf = 0; } at.set(t.id, { x, y }); x += t.w; shelf = Math.max(shelf, t.h); }
    const H = y + shelf;
    if (H > 2048) continue;
    if (!best || W * H < best.W * best.H || (W * H === best.W * best.H && Math.abs(W - H) < Math.abs(best.W - best.H))) best = { W, H, at };
    if (W > Math.sqrt(area) * 2 && best) break;
  }
  return best;
}

async function buildAtlas(mats) {
  const t0 = performance.now();
  const tiles = new Map();
  for (const m of mats) {
    const id = tileId(m);
    if (tiles.has(id)) continue;
    if (m.map) { const d = m.map.image, w = d.width || d.naturalWidth, h = d.height || d.naturalHeight;
      tiles.set(id, { id, m, img: d, iw: w, ih: h, w: Math.ceil((w + 2 * PAD) / 8) * 8, h: Math.ceil((h + 2 * PAD) / 8) * 8 }); }
    else tiles.set(id, { id, m, img: null, iw: SOLID, ih: SOLID, w: SOLID, h: SOLID });
  }
  const P = pack(tiles.values());
  if (!P) return null;
  const W = P.W, H = P.H;
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.imageSmoothingEnabled = false;
  cx.fillStyle = '#808080'; cx.fillRect(0, 0, W, H);
  const rects = new Map();
  let aniso = 1;
  for (const t of tiles.values()) {
    const { x, y } = P.at.get(t.id), c = t.m.color;
    if (t.img) {
      const ox = x + PAD, oy = y + PAD, w = t.iw, h = t.ih, im = t.img;
      cx.drawImage(im, ox, oy);
      // edges extruded to the tile's padding (each side, then the corners)
      cx.drawImage(im, 0, 0, w, 1, ox, oy - PAD, w, PAD); cx.drawImage(im, 0, h - 1, w, 1, ox, oy + h, w, PAD);
      cx.drawImage(im, 0, 0, 1, h, ox - PAD, oy, PAD, h); cx.drawImage(im, w - 1, 0, 1, h, ox + w, oy, PAD, h);
      cx.drawImage(im, 0, 0, 1, 1, ox - PAD, oy - PAD, PAD, PAD); cx.drawImage(im, w - 1, 0, 1, 1, ox + w, oy - PAD, PAD, PAD);
      cx.drawImage(im, 0, h - 1, 1, 1, ox - PAD, oy + h, PAD, PAD); cx.drawImage(im, w - 1, h - 1, 1, 1, ox + w, oy + h, PAD, PAD);
      if (c.r !== 1 || c.g !== 1 || c.b !== 1) {   // the colour factor baked in (in linear light, as the shader multiplies)
        const id = cx.getImageData(ox - PAD, oy - PAD, w + 2 * PAD, h + 2 * PAD), a = id.data;
        stats.tempBytes = Math.max(stats.tempBytes, a.length);
        for (let i = 0; i < a.length; i += 4) { a[i] = encLin(DEC[a[i]] * c.r); a[i + 1] = encLin(DEC[a[i + 1]] * c.g); a[i + 2] = encLin(DEC[a[i + 2]] * c.b); }
        cx.putImageData(id, ox - PAD, oy - PAD);
      }
      rects.set(t.id, { u0: ox / W, v0: oy / H, du: w / W, dv: h / H });
      aniso = Math.max(aniso, t.m.map.anisotropy || 1);
    } else {
      cx.fillStyle = `rgb(${encLin(c.r)},${encLin(c.g)},${encLin(c.b)})`; cx.fillRect(x, y, SOLID, SOLID);
      rects.set(t.id, { u0: (x + SOLID / 2) / W, v0: (y + SOLID / 2) / H, du: 0, dv: 0 });
    }
  }
  const bmp = await createImageBitmap(cv, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (cv.width) { cv.width = cv.height = 1; }   // the canvas's pixels let go
  const tex = new THREE.Texture(bmp);
  tex.name = 'xr_people_atlas'; tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = aniso; tex.needsUpdate = true;
  const bytes = Math.round(W * H * 4 * 4 / 3);
  stats.atlases++; stats.atlasBytes += bytes; stats.tempBytes = Math.max(stats.tempBytes, W * H * 4); stats.ms += performance.now() - t0;
  return { tex, rects, size: W + 'x' + H, bytes, tiles: [...tiles.values()].map((t) => [t.iw, t.ih, t.img ? t.m.map.name || t.m.name : 'solid:' + t.m.name]) };
}

function prepGeometry(o, rect, colour = null) {
  const src = o.geometry, g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) if (k !== 'uv' && k !== 'uv1' && k !== 'uv2' && k !== 'tangent') g.setAttribute(k, a);
  const n = src.attributes.position.count, uv = new Float32Array(n * 2), su = src.attributes.uv;
  for (let i = 0; i < n; i++) {
    const a = su ? su.getX(i) : 0.5, b = su ? su.getY(i) : 0.5;
    uv[2 * i] = rect.u0 + Math.min(1, Math.max(0, a)) * rect.du; uv[2 * i + 1] = rect.v0 + Math.min(1, Math.max(0, b)) * rect.dv;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (colour) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[3 * i] = colour.r; c[3 * i + 1] = colour.g; c[3 * i + 2] = colour.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  if (src.index) g.setIndex(src.index);
  else { const I = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) I[i] = i; g.setIndex(new THREE.BufferAttribute(I, 1)); }
  stats.tempBytes = Math.max(stats.tempBytes, uv.byteLength);
  return g;
}

// a skinIndex of one part Uint8 and another Uint16 (or any attribute's array type differing): all to the widest
function harmonise(geos) {
  for (const k of Object.keys(geos[0].attributes)) {
    const types = new Set(geos.map((g) => g.attributes[k].array.constructor));
    if (types.size < 2) continue;
    const T = types.has(Float32Array) ? Float32Array : types.has(Uint32Array) ? Uint32Array : types.has(Uint16Array) ? Uint16Array : [...types][0];
    for (const g of geos) { const a = g.attributes[k]; if (a.array.constructor !== T) g.setAttribute(k, new THREE.BufferAttribute(new T(a.array), a.itemSize, a.normalized)); }
  }
  const idx = new Set(geos.map((g) => g.index.array.constructor));
  if (idx.size > 1) for (const g of geos) if (g.index.array.constructor !== Uint32Array) g.setIndex(new THREE.BufferAttribute(new Uint32Array(g.index.array), 1));
}

// COPIES (r32 trial, 2026-12-09; note_by: claude; the author: "continue the copied-figure optimization if the existing atlas can be
// reused ... Preserve their individual tints, hidden accessories and independent animation; avoid allocating a new copy of the
// atlas for every person"). A runtime variant copy (src/variants.js) shares one parse of its glb with the other copies. Its atlas
// is made ONCE per parse, from the parse's own (untinted) qualifying pictures and a white tile, hidden accessories' pictures
// included, so every copy finds its tiles there whatever it tints or hides. Each joined part's colour factor (its tint) goes to a
// per-vertex colour, which three multiplies exactly as it multiplies the material's colour (in linear light), so no tint is baked
// into a picture and no copy needs its own atlas. Hidden parts are still never joined (they stay hidden); each copy's joined
// mesh is bound to that copy's own skeleton (its own pose).
const WHITE = new THREE.Color(1, 1, 1);
const plain = (m) => ({ map: m.map || null, color: WHITE, name: m.name });
const sharedCache = new Map();   // a parse's key -> Promise<atlas>
function sharedAtlas(key, source, opt) {
  if (sharedCache.has(key)) { stats.cacheHits++; return sharedCache.get(key); }
  const mats = [{ map: null, color: WHITE, name: 'white' }], seen = new Set();
  source.updateMatrixWorld(true);
  source.traverse((o) => { if (!o.isMesh || atlasReason(o, { ...opt, ignoreHidden: true })) return; const t = o.material.map; if (t && !seen.has(t.source)) { seen.add(t.source); mats.push(plain(o.material)); } });
  const A = buildAtlas(mats); sharedCache.set(key, A); return A;
}

/**
 * Join a person's class-A parts (see the head of this file). Returns { before, after, groups, reasons } (meshes counted
 * over the whole model). opt: { max_px, tol, dry } (dry: count only).
 */
export async function xrAtlasPeople(root, opt = {}) {
  root.updateMatrixWorld(true);
  const groups = new Map(), reasons = {};
  let before = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    before++;
    const why = atlasReason(o, opt);
    if (why) { reasons[why] = (reasons[why] || 0) + 1; return; }
    const k = groupKey(o);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(o);
  });
  let after = before, joined = 0;
  const made = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    if (opt.dry) { after -= list.length - 1; joined += list.length; continue; }
    const SH = opt.shared;   // a copy: the parse's one atlas, colours per vertex
    let key, atlas;
    if (SH) {
      atlas = await sharedAtlas(SH.key, SH.source, opt);
      if (!atlas) { stats.skipped.pack = (stats.skipped.pack || 0) + list.length; continue; }
      const kept = list.filter((o) => atlas.rects.has(tileId(plain(o.material))));
      if (kept.length < list.length) stats.skipped['not in the parse atlas'] = (stats.skipped['not in the parse atlas'] || 0) + list.length - kept.length;
      list.splice(0, list.length, ...kept);
      if (list.length < 2) continue;
      key = 'S:' + SH.key;
    } else {
      const mats = list.map((o) => o.material);
      key = [...new Set(mats.map(tileId))].sort().join('|');
      let A = cache.get(key);
      if (A) stats.cacheHits++;
      else { A = buildAtlas(mats); cache.set(key, A); }
      atlas = await A;
      if (!atlas) { stats.skipped.pack = (stats.skipped.pack || 0) + list.length; continue; }
    }
    if (list.some((o) => !o.parent)) continue;
    const gk = key + '#' + list.map((o) => o.geometry.uuid + (SH ? ':' + o.material.color.getHexString(THREE.LinearSRGBColorSpace) : '')).join(',');
    let geo = geoCache.get(gk) || null, fresh = false;
    if (!geo) {
      const geos = list.map((o) => SH ? prepGeometry(o, atlas.rects.get(tileId(plain(o.material))), o.material.color) : prepGeometry(o, atlas.rects.get(tileId(o.material))));
      try { harmonise(geos); geo = mergeGeometries(geos, false); } catch (e) { geo = null; }
      if (!geo) { stats.skipped.merge = (stats.skipped.merge || 0) + list.length; continue; }
      geoCache.set(gk, geo); fresh = true;
    } else stats.geoShared = (stats.geoShared || 0) + 1;
    const a = list[0], mat = a.material.clone();
    mat.map = atlas.tex; mat.color.setRGB(1, 1, 1); mat.name = 'xr_atlas(' + list.length + ')';
    if (SH) mat.vertexColors = true;
    mat.userData = { ...a.material.userData, xrAtlas: list.map((o) => o.material.name) };
    const m = new THREE.SkinnedMesh(geo, mat);
    m.name = 'xr_atlas:' + list.map((o) => o.name).join('+').slice(0, 120);
    m.position.copy(a.position); m.quaternion.copy(a.quaternion); m.scale.copy(a.scale);
    m.castShadow = a.castShadow; m.receiveShadow = a.receiveShadow; m.frustumCulled = a.frustumCulled; m.renderOrder = a.renderOrder;
    m.layers.mask = a.layers.mask; m.visible = a.visible; m.userData = { ...a.userData, xrAtlas: list.length };
    m.bindMode = a.bindMode; m.bind(a.skeleton, a.bindMatrix);
    a.parent.add(m);
    if (opt.keep) { for (const o of list) o.visible = false; kept.push({ m, list }); }   // (checks: ?xratlas=keep, the parts kept hidden, xrAtlasShow flips)
    else for (const o of list) o.removeFromParent();   // (not disposed: a variant's parts are the shared source's; an unshared one is let go)
    if (fresh) { for (const at of Object.values(geo.attributes)) stats.geoBytes += at.array.byteLength; if (geo.index) stats.geoBytes += geo.index.array.byteLength; }
    after -= list.length - 1; joined += list.length;
    made.push({ parts: list.length, atlas: atlas.size, tiles: atlas.tiles, srcs: [...new Set(list.map((o) => o.material.map?.source).filter(Boolean))] });
  }
  // texture memory: the pictures only the joined parts used, no longer drawn here (as the atlas: 4 bytes a pixel, + 1/3 mips)
  const still = new Set();
  root.traverse((o) => { if (o.isMesh) for (const mt of [].concat(o.material)) for (const v of Object.values(mt || {})) if (v?.isTexture) still.add(v.source); });
  for (const x of made) {
    for (const src of x.srcs) if (!still.has(src) && !stats.srcSeen?.has(src)) {
      (stats.srcSeen ||= new Set()).add(src);
      const d = src.data, w = d?.width || 0, h = d?.height || 0; stats.srcBytes = (stats.srcBytes || 0) + Math.round(w * h * 4 * 4 / 3);
    }
    delete x.srcs;
  }
  stats.meshesBefore += before; stats.meshesAfter += after;
  for (const [k, v] of Object.entries(reasons)) stats.skipped[k] = (stats.skipped[k] || 0) + v;
  return { before, after, joined, made, reasons };
}
