// Decoded image sources released once their textures are on the GPU (graphics pass 2026-11-20, note_by: claude).
//
// Why: three.js keeps every texture's decoded source (glb images as ImageBitmaps, lightmaps / sky / backdrop as <img>)
// after the upload. Measured on the 1982 page: 264 sources, ~1.8 GiB of decoded pixels in the page process, none read
// again in play (work/gfx_pass_2026-11-20/mem/). The GPU copies are what is drawn; they are kept.
//
// Rules (three r160): a GL texture is cached per Source + sampling parameters and re-uploaded only when the texture's
// (or source's) version rises. So a source is released only when EVERY live texture that shares it has a GL texture at
// its current version; afterwards a version bump on those textures is refused (warned, never uploaded from a stub).
// Only ImageBitmap and HTMLImageElement sources are released; canvases and typed arrays (redrawn shade maps, cover
// maps, height data) are left alone. A texture can opt out with userData.keepSource = true. Small results that later
// code needs (hero_grade's meanLuma) are computed at setup, before the first release pass.
//
// Graphics-context loss: released sources cannot be re-uploaded, so the page does not try to restore; the game
// reloads the scene where the player stood (installContextReload), progress kept by flags.js's per-tab store.
import * as THREE from 'three';

const TEXS = Symbol('texlife.textures'), SRC = Symbol('texlife.source'), REL = Symbol('texlife.released');
const sources = [];   // WeakRef<Source>: the registry never keeps a source (or its pixels) alive
const stats = { released: 0, MiB: 0, refused: 0, late: 0 };

// every Texture's source assignment (constructor, copy/clone, GLTFLoader) goes through this accessor
(function install() {
  const P = THREE.Texture.prototype;
  if (Object.getOwnPropertyDescriptor(P, 'source')) return;
  Object.defineProperty(P, 'source', {
    configurable: true,
    get() { return this[SRC]; },
    set(s) {
      this[SRC] = s;
      if (!s || typeof s !== 'object') return;
      if (!s[TEXS]) { Object.defineProperty(s, TEXS, { value: new Set() }); sources.push(new WeakRef(s)); }
      s[TEXS].add(new WeakRef(this));
      if (s[REL]) { stats.late++; console.error(`texlife: texture "${this.name}" made on a released source (it cannot upload; mark the original userData.keepSource)`); }
    },
  });
})();

const kind = (d) => (typeof ImageBitmap !== 'undefined' && d instanceof ImageBitmap) ? 'bitmap'
  : (typeof HTMLImageElement !== 'undefined' && d instanceof HTMLImageElement) ? 'img' : null;

const refuse = (obj, label) => Object.defineProperty(obj, 'needsUpdate', {
  configurable: true,
  set(v) { if (v === true) { stats.refused++; console.error(`texlife: update refused on released ${label} (an image texture changed after load must carry userData.keepSource = true)`); } },
});

/** Release the decoded copies whose textures are all uploaded. Cheap; call it every few seconds. */
export function releaseUploaded(renderer) {
  let n = 0, bytes = 0, pending = 0;
  for (let i = sources.length - 1; i >= 0; i--) {
    const s = sources[i].deref();
    if (!s) { sources.splice(i, 1); continue; }
    if (s[REL]) continue;
    const d = s.data, k = kind(d);
    if (!k) continue;
    const texs = [];
    for (const r of s[TEXS]) { const t = r.deref(); if (t) texs.push(t); else s[TEXS].delete(r); }
    if (!texs.length || texs.some((t) => t.userData?.keepSource)) continue;
    const up = texs.every((t) => { const p = renderer.properties.get(t); return p.__webglTexture !== undefined && p.__version === t.version; });
    if (!up) { pending++; continue; }
    const w = d.width || d.naturalWidth || 0, h = d.height || d.naturalHeight || 0;
    s.data = { width: w, height: h, released: true, src: k === 'img' ? d.src : '' };   // only its size is read from here on (src: the inventory's label)
    if (k === 'bitmap') d.close();
    s[REL] = true;
    refuse(s, `source ${w}x${h}`);
    for (const t of texs) refuse(t, `texture "${t.name}"`);
    n++; bytes += w * h * 4;
  }
  stats.released += n; stats.MiB = Math.round((stats.MiB + bytes / 1048576) * 10) / 10;
  return { released: n, MiB: +(bytes / 1048576).toFixed(1), pending };
}

/** (r26, 2026-12-08; note_by: claude; the author's Quest: Shek Tsai Leng's headset page stopped in the first frame's texture
 *  uploads, 735/762) Release the decoded copies of images that this page will never draw: `unused` is a Set of textures (the
 *  headset page: those only the desktop materials used, which xr.js xrLite replaced for good). A source goes only when EVERY
 *  live texture that shares it is in the set, so an image any other texture still uses (drawn or not yet) is kept. Like a
 *  released upload, such a texture can never be uploaded afterwards (a needsUpdate is refused and warned). Returns the count. */
export function releaseUnused(unused) {
  let n = 0, bytes = 0;
  for (let i = sources.length - 1; i >= 0; i--) {
    const s = sources[i].deref();
    if (!s) { sources.splice(i, 1); continue; }
    if (s[REL]) continue;
    const d = s.data, k = kind(d);
    if (!k) continue;
    const texs = [];
    for (const r of s[TEXS]) { const t = r.deref(); if (t) texs.push(t); else s[TEXS].delete(r); }
    if (!texs.length || texs.some((t) => t.userData?.keepSource || !unused.has(t))) continue;
    const w = d.width || d.naturalWidth || 0, h = d.height || d.naturalHeight || 0;
    s.data = { width: w, height: h, released: true, unused: true, src: k === 'img' ? d.src : '' };
    if (k === 'bitmap') d.close();
    s[REL] = true;
    refuse(s, `source ${w}x${h} (never drawn here)`);
    for (const t of texs) refuse(t, `texture "${t.name}" (never drawn here)`);
    n++; bytes += w * h * 4;
  }
  stats.unused = (stats.unused || 0) + n; stats.unusedMiB = Math.round(((stats.unusedMiB || 0) + bytes / 1048576) * 10) / 10;
  return { released: n, MiB: +(bytes / 1048576).toFixed(1) };
}

/** Run releaseUploaded every `everyMs` (after the first frames are drawn). */
export function startReleasing(renderer, everyMs = 2000) {
  const tick = () => { try { releaseUploaded(renderer); } catch (e) { console.warn('texlife:', e); } };
  tick();
  return setInterval(tick, everyMs);
}

export const texlifeStats = () => ({ ...stats, tracked: sources.length });

/** On graphics-context loss, reload the page where the player stands (released sources cannot be re-uploaded).
 *  where() -> [x, y, z, yaw, pitch]; `leaving()` true while the page is navigating away on purpose. */
// (2026-12-07, note_by: claude; the author's Quest: the page went back to loading again and again) opts, all optional:
//   lost()      told first, on every loss that is not the page leaving (the boot log's record)
//   allow()     -> { ok, why }: whether an automatic reload may happen now (the boot log's limit); refused: no reload,
//               blocked(why) is told instead (the page says so and offers a reload by hand). Without allow: always, as before
//   reloading() told just before the automatic reload
export function installContextReload(canvas, where, leaving = () => false, { lost = null, allow = null, blocked = null, reloading = null } = {}) {
  canvas.addEventListener('webglcontextlost', () => {
    if (leaving()) return;
    try { lost?.(); } catch (e) { /* diagnostics only */ }
    const A = allow ? allow() : { ok: true };
    if (!A.ok) { console.warn(`graphics context lost: NOT reloading automatically (${A.why})`); try { blocked?.(A.why); } catch (e) { /* nothing to show */ } return; }
    console.warn('graphics context lost: reloading the scene where you stood');
    const q = new URLSearchParams(location.search);
    try { const p = where(); if (p && p.every(Number.isFinite)) q.set('at', p.map((v) => v.toFixed(3)).join(',')); } catch (e) { /* the start */ }
    for (const k of ['reset', 'jump', 'pose', 'arrive']) q.delete(k);   // the epoch is the page (scene=); flags and notebook come back from the per-tab store
    try { reloading?.(); } catch (e) { /* diagnostics only */ }
    setTimeout(() => location.replace(`?${q}`), 250);
  }, false);
  // a page brought back from the back/forward cache after a context loss there: reload rather than draw nothing
  addEventListener('pageshow', (e) => { if (e.persisted && canvas.getContext('webgl2')?.isContextLost()) location.reload(); });
}

/** The sources still held, and why (diagnostics: __test.texlifePending(renderer-free)). */
export function texlifePending(renderer) {
  const out = [];
  for (const r of sources) {
    const s = r.deref(); if (!s || s[REL] || !kind(s.data)) continue;
    const texs = [...s[TEXS]].map((x) => x.deref()).filter(Boolean);
    out.push({ w: s.data.width || s.data.naturalWidth, h: s.data.height || s.data.naturalHeight, kind: kind(s.data),
      textures: texs.map((t) => { const p = renderer.properties.get(t); return { name: t.name, v: t.version, up: p.__version ?? null, gl: p.__webglTexture !== undefined, keep: !!t.userData?.keepSource }; }) });
  }
  return out;
}

/** Every image source with its size and texture names, largest first (diagnostics: GPU texture inventory; RGBA8 +
 *  mips assumed, i.e. w x h x 4 x 4/3 when mipmapped). */
export function texlifeInventory() {
  const out = [];
  for (const r of sources) {
    const s = r.deref(); if (!s || !s.data) continue;
    const d = s.data, w = d.width || d.naturalWidth || 0, h = d.height || d.naturalHeight || 0;
    if (!w || !(s[REL] || kind(d))) continue;
    const texs = [...s[TEXS]].map((x) => x.deref()).filter(Boolean);
    const mip = texs.some((t) => t.generateMipmaps !== false && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter);
    out.push({ name: texs[0]?.name || '', src: (d.src || '').split('/').slice(-2).join('/'), w, h, n: texs.length, MiB: +(w * h * 4 * (mip ? 4 / 3 : 1) / 1048576).toFixed(1) });
  }
  return out.sort((a, b) => b.MiB - a.MiB);
}
