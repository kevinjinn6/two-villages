// Test scene for the dialogue system: one placeholder villager, a Talk prompt, text boxes, choices,
// flags, the notebook, a locked door that opens once its conditions are met, the time jump, and
// placeholder sounds. Geometry is deliberately plain: it tests the system, not a scene's look.
//
// Scene file: sc-test.yaml (its markers are typed in for the test only; real scenes read them from
// the Blender glb). Villager: ch-test-villager.yaml. Look: ../ui_style.yaml. Sounds: media/manifest.json.
import * as THREE from 'three';
// first after three: it registers every texture's source before any texture exists (graphics pass 2026-11-20)
import { startReleasing, releaseUploaded, releaseUnused, texlifeStats, texlifePending, texlifeInventory, installContextReload } from '../src/texlife.js?v=20261208r27';
import { BootLog } from '../src/bootlog.js?v=20261208r25';
import { reportText, copyReport, saveReport } from '../src/xrreport.js?v=20261208r28';   // (2026-12-07) each load's record across reloads: how the last one ended
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { Atmosphere } from '../src/atmosphere.js?v=20261210r38';   // version tags: VS Code's browser held old copies
import { GroundCover, groundMapsFromScene, zoneMapFromShapes, canopyMapFromScene } from '../src/groundcover.js?v=20261207c';
import { loadYaml, loadJson, applyStyle } from '../src/style.js';
import { Store, SAVE, test, qualify, checkCondition, clearPlaythrough, newGameQuery } from '../src/flags.js?v=20261210r38';   // (r38: the new game's reset)
import { loadCharacter, validate, Conversation, Problems, ANIMS, lensRecords, recFlag } from '../src/dialogue.js?v=20261201r5';   // Conversation.escape (no_escape boxes)
import { TextBox } from '../src/textbox.js?v=20261130u';
import { Sound, PLACEHOLDER_SLOTS, TIME_SHIFT_STYLES } from '../src/sound.js?v=20261204r12';   // (the speaker's pan, 2026-11-24)
import { Notebook } from '../src/notebook.js?v=20261210r38';   // tabs (the key map's Map tab)
import { KeyMap } from '../src/keymap.js?v=20261208r30';
import { Music } from '../src/music.js?v=20261128e';
import { SceneSound } from '../src/scenesound.js?v=20261128r4';   // a scene's spot sounds in the world (Shek Tsai Leng, 2026-11-25)
import { runMapJump } from '../src/mapjump.js?v=20261125f';
import { GroundMist } from '../src/groundmist.js?v=20261117l';
import { TimeSkipFX } from '../src/timeskip.js?v=20261204r12';
import { Overheard } from '../src/overheard.js';
import { sharedGlb, cloneModel, applyVariant } from '../src/variants.js?v=20261208r31';
import { prepWrinkles, installWrinkles } from '../src/wrinkles.js?v=20261204x';   // posed creases, step 2 trial (the ecologist, 2026-12-04)   // runtime variants of a built character (2026-12-01)
import { Collider, Walker } from '../src/collider.js?v=20261210r37';   // sliding (2026-11-24); late solids (2026-11-25)
import { passRules as makePassRules } from '../src/passthrough.js?v=20261124s';   // pass_through: en boxes, polygons, small things
import { LoadScreen } from '../src/loadscreen.js?v=20261208r25';
import { PrepQueue } from '../src/prepqueue.js?v=20261130t';   // loading steps that wait for a frame, met by whichever loop draws (Quest loading repair, 2026-11-30)
import { phoneCheck, graphicsCheck } from '../src/devicecheck.js?v=20261126a';
import { Wildlife, loadBirdModels } from '../src/wildlife.js?v=20261208r27';
import { eggClusterGeometry, eggMaterial, snailGeometry, snailMaterial, partPoints, mainAxis, basisQuat, SNAIL_EGGS_TIER, riceMaterials, riceTuft, rng32 } from '../src/snaileggs.js?v=20261124i';
import { ActPrompt, PlantAct, PlantGround, trunkOf } from '../src/plantact.js?v=20261130v';
import { Routes, reach as reachArm } from '../src/routes.js?v=20261209r35';   // background people on their routes (2026-11-25)
import { loadMannequin as getMannequin } from '../src/mannequin.js?v=20261125a';   // the stand-ins' grey mannequin (2026-11-25)
import { Ghosts } from '../src/ghosts.js?v=20261208r29';   // the lens's 1982 ghosts in the present (2026-11-24)
import { Dogs, dogProf } from '../src/dog.js?v=20261210r37';
import { XRFilm360 } from '../src/film360.js?v=20261209r35';
import { StateProps, groupParts, dropFaces, placeItemModel } from '../src/stateprops.js?v=20261127d';   // a state's own models from the sidecar glb (2026-11-25)   // her dog and dog B, Shek Tsai Leng (2026-11-25)
import { applyDetailNormals } from '../src/detailnormals.js?v=20261204dn6';   // per-family surface detail on the baked surfaces, desktop only (2026-12-04)
import { CrateAct } from '../src/crateact.js?v=20261130v';   // DRAFT (?draft=1): the crate of empties picked up by hand   // DRAFT (?draft=1): the planting done by hand
import { xrAtlasPeople, xrAtlasStats, xrAtlasShow, xrAtlasVerify } from '../src/xratlas.js?v=20261209r32';
import { xrArrayMerge, freeMergedGeometry } from '../src/xrarray.js?v=20261210r38';   // (r36: the repaired array copy, xrarraycopy.js; r32 candidate) the cards and plain buildings joined over texture arrays
import { XRMode, XRComfort, XRPanel, XRLabel, XRLook, XRHands, readTextBox, readActPrompt, XRPicture, XRCaption, XRCard, readOverheard, readArrival, XR_CONFIRM, XR_HELP, XR_HELP_HANDS, sendKey, thinHeroTree, xrLite, XRCull, XRStats, XRObjective, XRWrist, XRTeleport, xrJoinParts, XRDock, xrMerge, XRFilm, FILM_LAYER } from '../src/xr.js?v=20261210r38';
import { XRNotebook } from '../src/xrnotebook.js?v=20261210r38';
import { FrameProf, XRProfHUD, readBuild, showSummary } from '../src/xrprof.js?v=20261209r35';   // the headset's frame profiler and readout (Quest performance pass, 2026-11-30)   // ?xr: the notebook in the headset (VR presentation pass, 2026-11-29)   // ?xr: the Quest 2 headset (2026-11-26)   // DRAFT (?draft=1): the crate of empties picked up by hand   // DRAFT (?draft=1): the planting done by hand
import { VisualAnimationGuard } from '../src/visualanim.js?v=20261204r1';
import { Missions, GuideHud, settableFlags, escG } from '../src/missions.js?v=20261208r29';   // ---- GUIDE (missions, 2026-11-27) ---- the mission list, "Next: ..." (story/missions.yaml)
import { CUE_SETS, CueLine, CueWorld, CueStrip, CueTurn, markWords, cueColours, nextBend } from '../src/guidecue.js?v=20261129a';   // ---- CUES (in-world guidance, 2026-11-28) ---- the step said large, the marks in the world, the strip (an experiment)
import { Puzzle } from '../src/puzzle.js?v=20261128c';   // ---- PUZZLE (2026-11-27) ---- "Whose land?", the matching page in the notebook (story/puzzles/pz-tenure.yaml)

// glbs are fetched with no-cache: the browser asks the server each time and gets the file only if it changed
// (2026-11-12: a cached copy of an older scene export hid the walk boundary)
const TEXLIFE = new URLSearchParams(location.search).get('texlife') !== '0';   // ?texlife=0: keep decoded sources (A/B memory checks)
// The lightmaps start with the glb (2026-11-26, the author: "start the lightmaps alongside the glb"). The glb's JSON chunk is its
// first ~250 KB and names every lightmap, sun map and roughness map (node extras under lm/); as it arrives, each is fetched at
// once into a blob, and three's default loading manager hands the blob to the atmosphere's TextureLoader when it asks for that
// URL, which used to start only after the whole glb was downloaded and decoded. Anything not fetched (or failed) loads from its
// URL as before. ?noprefetch for the old order. The blobs are let go once the atmosphere is built (releasePrefetch)
const PRE = new Map(), PREP = [];   // PREP: the fetches in flight (awaited before the atmosphere asks, so none is downloaded twice)
if (!new URLSearchParams(location.search).has('noprefetch')) THREE.DefaultLoadingManager.setURLModifier((u) => PRE.get(u) || u);
const releasePrefetch = () => { for (const b of PRE.values()) URL.revokeObjectURL(b); PRE.clear(); };
const prefetchFromJson = (json, glbUrl) => {
  const want = new Set();
  const walk = (o) => { if (typeof o === 'string') { if (/^lm\/.+\.(webp|png|jpg)$/.test(o)) want.add(o); } else if (o && typeof o === 'object') for (const v of Object.values(o)) walk(v); };
  walk([json.nodes, json.meshes, json.materials]);
  for (const p of want) {
    const u = new URL(p, glbUrl).href;
    PREP.push(fetch(u).then((r) => r.ok ? r.blob() : null).then((b) => { if (b) PRE.set(u, URL.createObjectURL(b)); }).catch(() => {}));
  }
  console.info(`prefetch: ${want.size} lightmap files started with the glb`);
};
const loadGlb = async (url, onBytes = null, onJson = null) => {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  let buf;
  if (onBytes && r.body) {   // the loading screen's bar (2026-11-20): streamed, so the bytes can be counted
    const total = +(r.headers.get('content-length') || 0), reader = r.body.getReader(), parts = [];
    let got = 0, jsonDone = !onJson;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; onBytes(got, total);
      if (!jsonDone && got >= 20) {   // the glb header (12) and the JSON chunk's header (8), then the JSON itself
        const head = new Uint8Array(20); let o = 0; for (const p of parts) { const n = Math.min(p.length, 20 - o); head.set(p.subarray(0, n), o); o += n; if (o >= 20) break; }
        const len = new DataView(head.buffer).getUint32(12, true);
        if (got >= 20 + len) {
          jsonDone = true;
          try { const all = new Uint8Array(20 + len); let q = 0; for (const p of parts) { const n = Math.min(p.length, all.length - q); all.set(p.subarray(0, n), q); q += n; if (q >= all.length) break; }
            onJson(JSON.parse(new TextDecoder().decode(all.subarray(20)))); } catch (e) { console.warn('prefetch: glb json not read', e); }
        }
      }
    }
    const all = new Uint8Array(got); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
    buf = all.buffer;
  } else buf = await r.arrayBuffer();
  onBytes?.(-1, 0);   // downloaded: decoding next
  // the parser is dropped once parsed (graphics pass 2026-11-20): its caches keep an unused original of every texture
  // (each material gets a clone), which pinned the decoded images (game/src/texlife.js), and the glb's binary chunk.
  // Nothing reads gltf.parser afterwards.
  return new Promise((res, rej) => new GLTFLoader().setDRACOLoader(DRACO).parse(buf, url.replace(/[^/]*$/, ''), (g) => {
    // a person's posed-crease textures fetched while the parser is still here (game/src/wrinkles.js; none in most glbs)
    prepWrinkles(g).catch((e) => console.warn('wrinkles:', e)).then(() => { if (TEXLIFE) g.parser = null; res(g); });
  }, rej));
};
// the scene model a page actually loads, and the folder its files come from (XR repair, 2026-11-29; note_by: claude). In a
// headset page (?xr) that is the headset copy beside the scene's folder (<folder>-xr/<same name>, tools/make_xr_lite.py)
// when it is there and not switched off (?xrlite=0); else the scene's own glb, as on the desktop. The lightmaps (lm/...),
// scene_light.json, the sky and the backdrop are read beside whichever glb it is. Both this page's load and the prefetch of
// the next page's model (prefetchPresent) ask here, so the prefetch fetches what the next page will load. { url (as the
// scene file writes it, root-relative), href, base (the folder, absolute), lite, missing (the headset copy looked for, if absent) }
const xrLiteOf = (env, suffix = '-xr') => env.replace(/\/([^/]+)\/([^/]+\.glb)$/, `/$1${suffix}/$2`);
// (r23 diagnostic, 2026-12-07; note_by: claude) ?xr&xrtex=lo: an OPTIONAL test with smaller copies of the same textures, loaded
// from the start: the scene's second headset copy (<folder>-xrlo/: images 512, lightmaps 1024, tools/make_xr_lite.py --suffix=-xrlo)
// and the people's (game/assets/characters-xrlo/, 1024, tools/make_xr_lo_chars.py). The same geometry, UVs, bake, collision,
// story and saves (the scene id is the page's); missing copies: the ordinary headset copy, said in the console and the diagnostics
const XRTEX_LO = (() => { const q = new URLSearchParams(location.search); return q.has('xr') && q.get('xrtex') === 'lo'; })();
const XRLO_CHARS = XRTEX_LO ? fetch(new URL('../../game/assets/characters-xrlo/index.json', import.meta.url), { cache: 'no-cache' })
  .then((r) => r.ok ? r.json() : null).then((j) => new Set(Object.keys(j?.files || {}))).catch(() => new Set()) : null;
const XRLO_USED = [];   // (the diagnostics: which people came from the smaller copies)
const xrloChar = async (path) => {
  if (!XRLO_CHARS) return path;
  const m = /^game\/assets\/characters\/([^/]+\.glb)$/.exec(path), have = await XRLO_CHARS;
  if (m && have.has(m[1])) { XRLO_USED.push(m[1]); return `game/assets/characters-xrlo/${m[1]}`; }
  return path;
};
const resolveEnvironment = async (env, root, q = new URLSearchParams(location.search)) => {
  if (!env) return null;
  let url = env, lite = false, missing = null, lo = false;
  if (q.has('xr') && q.get('xrlite') !== '0') {
    if (q.get('xrtex') === 'lo') {
      const c0 = xrLiteOf(env, '-xrlo');
      if (c0 !== env && await fetch(new URL(c0, root), { method: 'HEAD' }).then((r) => r.ok).catch(() => false)) { url = c0; lite = true; lo = true; }
      else console.warn(`xrtex=lo: no ${c0}; the ordinary headset copy`);
    }
    const cand = xrLiteOf(env);
    const ok = !lo && cand !== env && await fetch(new URL(cand, root), { method: 'HEAD' }).then((r) => r.ok).catch(() => false);
    if (lo) { /* the smaller copy */ } else if (ok) { url = cand; lite = true; } else missing = cand;
  }
  const href = new URL(url, root).href;
  return { url, href, base: new URL('.', href).href, lite, missing, lo };
};
// Draco-compressed scene glbs (the baked scenes, tools/blender/prompt_f_bake.py): the decoder is vendored
const DRACO = new DRACOLoader().setDecoderPath(new URL('../vendor/addons/libs/draco/gltf/', import.meta.url).href);
const HERE = new URL('./', import.meta.url);
const ROOT = new URL('../../', import.meta.url);
const params = new URLSearchParams(location.search);
// (r38, 2026-12-10; note_by: claude) ?newgame=1 (a confirmed New game, the homepage's presentation button): this tab's run is forgotten
// before anything reads it (flags.js clearPlaythrough: the saves, not the diagnostics), then the switch leaves the address, so a
// reload or the next scene's page goes on with the new run instead of forgetting it again
const NEWGAME = params.has('newgame') ? clearPlaythrough() : null;
if (NEWGAME) { params.delete('newgame'); try { history.replaceState(history.state, '', `${location.pathname}?${params}${location.hash}`); } catch (e) { /* kept: forgotten once more on a reload */ } console.info('new game: forgot', NEWGAME.join(', ') || 'nothing (already fresh)'); }
const stage = document.getElementById('stage');
const banner = document.getElementById('banner');
const devbody = document.getElementById('devbody');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rad = THREE.MathUtils.degToRad;

// ground skirts (2026-11-24): the baked ground's open edges hang an apron depth_m straight down, in the edge's own UVs and
// baked material, so a crack between two ground meshes shows the ground going on down instead of the pale backdrop through
// it. Found by a scan of the present: 48 slits along the site ground's seam with the terrain (the back fence's showed a
// white triangle through the chain-link). Only an edge with no ground beyond it gets one: 6 cm out from it, straight down on
// the walk's collider (col), nothing within 0.25 m under the edge at its middle (a sloped edge: also at 15 and 85 % along it,
// as it can be covered at one end and open at the other): a strip or decal lying on other ground, the paving's joins get
// none. Scene file ground_skirts: { match: <regex on mesh names>, depth_m }; ?skirts=0 off. Not collided
function addGroundSkirts(root, cfg, col) {
  const re = new RegExp(cfg.match), depth = cfg.depth_m ?? 1.0, out = { meshes: 0, edges: 0, covered: 0, ms: 0 }, t0 = performance.now();
  const down = new THREE.Vector3(0, -1, 0), pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3(), o0 = new THREE.Vector3();
  const open = (o, e, c) => {   // the edge (a, b) of a triangle whose third corner is c: is there ground just beyond it?
    if (!col) return true;
    const P = o.geometry.attributes.position;
    pa.fromBufferAttribute(P, e.a).applyMatrix4(o.matrixWorld); pb.fromBufferAttribute(P, e.b).applyMatrix4(o.matrixWorld);
    pc.fromBufferAttribute(P, c).applyMatrix4(o.matrixWorld);
    let px = -(pb.z - pa.z), pz = pb.x - pa.x; const l = Math.hypot(px, pz) || 1; px /= l; pz /= l;
    const mx = (pa.x + pb.x) / 2, mz = (pa.z + pb.z) / 2;
    if (px * (pc.x - mx) + pz * (pc.z - mz) > 0) { px = -px; pz = -pz; }   // away from the triangle
    // its front faces the gap (a single-sided material, the terrain's combined bake, culls the other side): the quad
    // (a, b, a') faces (ez, -ex), e = b - a; a mirrored frame turns it round
    e.flip = ((pb.z - pa.z) * px - (pb.x - pa.x) * pz < 0) !== (o.matrixWorld.determinant() < 0);
    return (Math.abs(pb.y - pa.y) > 0.15 ? [0.5, 0.15, 0.85] : [0.5]).some((f) => {
      const x = pa.x + (pb.x - pa.x) * f, y = pa.y + (pb.y - pa.y) * f, z = pa.z + (pb.z - pa.z) * f;
      const h = col.raycast(o0.set(x + px * 0.06, y + 0.4, z + pz * 0.06), down, 1.5);
      return !(h && h.point.y > y - 0.25);
    });
  };
  const list = []; root.traverse((o) => { if (o.isMesh && re.test(o.name)) list.push(o); });
  root.updateMatrixWorld(true);
  for (const o of list) {
    const g = o.geometry, pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count;
    const vi = (j) => (idx ? idx.getX(j) : j);
    const keys = new Int32Array(pos.count), weld = new Map();   // one id per position (2 mm): UV seams are not edges
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, ny = Math.ceil((bb.max.y - bb.min.y) * 500) + 2, nz = Math.ceil((bb.max.z - bb.min.z) * 500) + 2;
    for (let i = 0; i < pos.count; i++) {   // a number from the mesh's own box (under 2^53 for a few hundred metres)
      const k = (Math.round((pos.getX(i) - bb.min.x) * 500) * ny + Math.round((pos.getY(i) - bb.min.y) * 500)) * nz + Math.round((pos.getZ(i) - bb.min.z) * 500);
      let id = weld.get(k); if (id === undefined) weld.set(k, id = weld.size); keys[i] = id;
    }
    const E = new Map(), M = 2 ** 22;
    for (let t = 0; t < n; t += 3) for (let k = 0; k < 3; k++) {
      const a = vi(t + k), b = vi(t + (k + 1) % 3), ka = keys[a], kb = keys[b];
      if (ka === kb) continue;
      const ek = ka < kb ? ka * M + kb : kb * M + ka, e = E.get(ek);
      if (e) e.c++; else E.set(ek, { c: 1, a, b, t });
    }
    const groups = g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }];
    const byMat = new Map();
    for (const e of E.values()) {
      if (e.c !== 1) continue;
      const c = [vi(e.t), vi(e.t + 1), vi(e.t + 2)].find((v) => keys[v] !== keys[e.a] && keys[v] !== keys[e.b]);
      if (c === undefined || !open(o, e, c)) { out.covered++; continue; }
      const mi = groups.find((G) => e.t >= G.start && e.t < G.start + G.count)?.materialIndex ?? 0;
      (byMat.get(mi) || byMat.set(mi, []).get(mi)).push(e);
    }
    hangEdges(o, byMat, depth, 'skirt', out);
    out.meshes++;
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

// hang each listed edge (a, b: vertex indices of o; flip: the quad's winding) depth_m straight down as a quad in the edge's own
// attributes (UVs, lightmap UVs, normals) and material: one child mesh per material, not collided. Ground and foot skirts
function hangEdges(o, byMat, depth, prefix, out) {
  const g = o.geometry, w = new THREE.Vector3(), inv = new THREE.Matrix4();
  inv.copy(o.matrixWorld).invert();
  for (const [mi, es] of byMat) {
    const attrs = {};
    for (const [nm, A] of Object.entries(g.attributes)) attrs[nm] = new Float32Array(es.length * 4 * A.itemSize);
    const index = [];
    es.forEach((e, q) => {
      const vs = [e.a, e.b, e.a, e.b];
      for (const [nm, A] of Object.entries(g.attributes)) {   // (getX..getW: denormalised, so quantised attributes copy as floats)
        const T = attrs[nm], s = A.itemSize, get = [A.getX, A.getY, A.getZ, A.getW];
        vs.forEach((v, r) => { for (let c = 0; c < s; c++) T[(q * 4 + r) * s + c] = get[c].call(A, v); });
        const off = e.uvUp?.[nm];   // the lower row's UVs moved (foot skirts: up the side face, its texture mirrored down)
        if (off) for (const r of [2, 3]) { T[(q * 4 + r) * s] += off[r - 2][0]; T[(q * 4 + r) * s + 1] += off[r - 2][1]; }
      }
      const P = attrs.position;
      for (const r of [2, 3]) {   // the lower row: the edge's world point, depth_m down, back in the mesh's own frame
        w.set(P[(q * 4 + r) * 3], P[(q * 4 + r) * 3 + 1], P[(q * 4 + r) * 3 + 2]).applyMatrix4(o.matrixWorld);
        w.y -= (es[q].d ? es[q].d[r - 2] : depth); w.applyMatrix4(inv);   // (wall feet: a depth at each end, the ground slopes)
        P[(q * 4 + r) * 3] = w.x; P[(q * 4 + r) * 3 + 1] = w.y; P[(q * 4 + r) * 3 + 2] = w.z;
      }
      const b0 = q * 4;
      if (e.flip) index.push(b0, b0 + 2, b0 + 1, b0 + 1, b0 + 2, b0 + 3); else index.push(b0, b0 + 1, b0 + 2, b0 + 1, b0 + 3, b0 + 2);
    });
    const sg = new THREE.BufferGeometry();
    for (const [nm, A] of Object.entries(g.attributes)) sg.setAttribute(nm, new THREE.BufferAttribute(attrs[nm], A.itemSize));
    sg.setIndex(index);
    const m = new THREE.Mesh(sg, [].concat(o.material)[mi]);
    m.name = `${prefix}_${o.name}_${mi}`; m.userData.noCollide = true;
    o.add(m);   // the source's own frame
    out.edges += es.length;
  }
}

// WALL FEET (2026-12-09, the author: "that wall needs to come down to the ground ... you do not get another bake before dec 10";
// note_by: claude): a baked wall's bottom edge is a straight line in the export while the ground under it slopes, so on the lower
// side the wall hangs in the air and the ground shows under it (Shek Tsai Leng's lane, the wall at the south-west corner). Each
// open bottom edge of a matched mesh (a boundary edge of an upright triangle, near level, its triangle above it) hangs down to
// the ground under each of its ends, the lower of the two sides, plus 5 cm into it, in the edge's own UVs, lightmap and
// material (hangEdges, per-end depth). Ground is read on the walk's collider (col), 6 cm to either side of the edge: an end
// with no ground within max_gap_m (a door or window head over a floor, a roof edge) leaves the edge alone, as does an edge
// that already reaches the ground (under min_gap_m). Scene file wall_feet: { match, max_gap_m, min_gap_m }; ?wallfeet=0 off.
// Not collided. Runtime patch stl-wall-feet (docs/runtime_patches.json); its real fix is the next bake's stl_fix_wall_feet
function addWallFeet(root, cfg, col) {
  const re = new RegExp(cfg.match), gre = new RegExp(cfg.ground_match ?? '^bk_(stl_ground|terrain)'), maxGap = cfg.max_gap_m ?? 1.0, minGap = cfg.min_gap_m ?? 0.03, out = { meshes: 0, edges: 0, skipped: 0, maxDepth: 0, ms: 0 }, t0 = performance.now();
  const down = new THREE.Vector3(0, -1, 0), o0 = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3(), v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
  const list = []; root.traverse((o) => { if (o.isMesh && re.test(o.name)) list.push(o); });
  root.updateMatrixWorld(true);
  const groundAt = (x, y, z, px, pz) => {   // the lowest ground within 6 cm either side of (x, z), under y; null: none within max_gap_m
    let low = null;
    for (const sg of [1, -1]) {
      const h = col.raycast(o0.set(x + px * 0.06 * sg, y + 0.05, z + pz * 0.06 * sg), down, maxGap + 0.4);
      if (h && h.point.y < y + 0.02 && gre.test(h.mesh?.name || '')) low = low === null ? h.point.y : Math.min(low, h.point.y);   // the ground itself: not a sill, a step, a prop
    }
    return low;
  };
  for (const o of list) {
    const g = o.geometry, pos = g.attributes.position, idx = g.index, cnt = idx ? idx.count : pos.count, vi = (j) => (idx ? idx.getX(j) : j);
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, ny = Math.ceil((bb.max.y - bb.min.y) * 500) + 2, nz = Math.ceil((bb.max.z - bb.min.z) * 500) + 2;
    const keys = new Int32Array(pos.count), weld = new Map();
    for (let i = 0; i < pos.count; i++) {
      const k = (Math.round((pos.getX(i) - bb.min.x) * 500) * ny + Math.round((pos.getY(i) - bb.min.y) * 500)) * nz + Math.round((pos.getZ(i) - bb.min.z) * 500);
      let id = weld.get(k); if (id === undefined) weld.set(k, id = weld.size); keys[i] = id;
    }
    const E = new Map(), M = 2 ** 22;
    for (let t = 0; t < cnt; t += 3) for (let k = 0; k < 3; k++) {
      const a = vi(t + k), b = vi(t + (k + 1) % 3), ka = keys[a], kb = keys[b];
      if (ka === kb) continue;
      const ek = ka < kb ? ka * M + kb : kb * M + ka, e = E.get(ek);
      if (e) e.c++; else E.set(ek, { c: 1, a, b, t });
    }
    const groups = g.groups.length ? g.groups : [{ start: 0, count: cnt, materialIndex: 0 }];
    const byMat = new Map(), det = o.matrixWorld.determinant() < 0;
    for (const e of E.values()) {
      if (e.c !== 1) continue;
      const tri = [vi(e.t), vi(e.t + 1), vi(e.t + 2)], c = tri.find((v) => keys[v] !== keys[e.a] && keys[v] !== keys[e.b]);
      if (c === undefined) continue;
      pa.fromBufferAttribute(pos, e.a).applyMatrix4(o.matrixWorld); pb.fromBufferAttribute(pos, e.b).applyMatrix4(o.matrixWorld); pc.fromBufferAttribute(pos, c).applyMatrix4(o.matrixWorld);
      nn.crossVectors(e1.subVectors(pb, pa), e2.subVectors(pc, pa)).normalize();
      const L = Math.hypot(pb.x - pa.x, pb.z - pa.z);
      if (Math.abs(nn.y) > 0.35 || L < 0.1 || Math.abs(pb.y - pa.y) > 0.6 * L) continue;   // upright face, a near-level edge
      if (pc.y < (pa.y + pb.y) / 2 + 0.15) continue;                                         // its triangle above it: a bottom edge
      let px = -(pb.z - pa.z) / L, pz = (pb.x - pa.x) / L;
      const gA = groundAt(pa.x, pa.y, pa.z, px, pz), gB = groundAt(pb.x, pb.y, pb.z, px, pz);
      if (gA === null || gB === null) { out.skipped++; (out.log ||= []).push([o.name, +pa.x.toFixed(1), +pa.y.toFixed(2), +pa.z.toFixed(1), +pb.x.toFixed(1), +pb.y.toFixed(2), +pb.z.toFixed(1), 'noground']); continue; }
      const dA = pa.y - gA, dB = pb.y - gB;
      if (dA < minGap && dB < minGap) continue;                                               // already on the ground
      if (dA > maxGap || dB > maxGap) { out.skipped++; (out.log ||= []).push([o.name, +pa.x.toFixed(1), +pa.y.toFixed(2), +pa.z.toFixed(1), +pb.x.toFixed(1), +pb.y.toFixed(2), +pb.z.toFixed(1), 'gap', +dA.toFixed(2), +dB.toFixed(2)]); continue; }
      e1.subVectors(pb, pa);
      const flip = (e1.z * nn.x - e1.x * nn.z < 0) !== det;
      const mi = groups.find((G) => e.t >= G.start && e.t < G.start + G.count)?.materialIndex ?? 0;
      // the foot's texture: the face's own lowest stretch mirrored down (the lower row's UVs moved UP the face by up m, up = the
      // foot's depth, 0.5 m at most), not the edge's one row of texels stretched into streaks (as the plinth aprons, addFootSkirts)
      const dd = [Math.max(0, dA) + 0.05, Math.max(0, dB) + 0.05], uvUp = {};
      v0.fromBufferAttribute(pos, tri[0]).applyMatrix4(o.matrixWorld); v1.fromBufferAttribute(pos, tri[1]).applyMatrix4(o.matrixWorld).sub(v0); v2.fromBufferAttribute(pos, tri[2]).applyMatrix4(o.matrixWorld).sub(v0);
      const a11 = v1.dot(v1), a12 = v1.dot(v2), a22 = v2.dot(v2), dt = a11 * a22 - a12 * a12;
      if (Math.abs(dt) > 1e-10) {
        const gx = (v1.y * a22 - v2.y * a12) / dt, gy = (v2.y * a11 - v1.y * a12) / dt;   // one metre up the face = gx d1 + gy d2
        for (const [nm, U] of Object.entries(g.attributes)) {
          if (!/^uv/.test(nm) || U.itemSize !== 2) continue;
          const du = gx * (U.getX(tri[1]) - U.getX(tri[0])) + gy * (U.getX(tri[2]) - U.getX(tri[0]));
          const dv = gx * (U.getY(tri[1]) - U.getY(tri[0])) + gy * (U.getY(tri[2]) - U.getY(tri[0]));
          uvUp[nm] = dd.map((d) => { const u = Math.min(0.5, d); return [du * u, dv * u]; });
        }
      }
      (byMat.get(mi) || byMat.set(mi, []).get(mi)).push({ a: e.a, b: e.b, flip, d: dd, uvUp });
      out.edges++; out.maxDepth = Math.max(out.maxDepth, +(Math.max(dA, dB) + 0.05).toFixed(2));
    }
    if (byMat.size) hangEdges(o, byMat, 0, 'wallfoot', out);
    out.meshes++;
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

// foot skirts (Quest r5, 2026-12-01): the building's plinth stands on its slab's outline at 15.10 mPD, but the site ground beside
// it falls away (the Bungalow's east path is 0.1-0.56 m lower, its SE corner had no ground at all): from outside one saw under
// the plinth into the hole the ground leaves for the building, and at the corner the sky through it (recording 4de02e6c 2:39).
// The plinth's bottom outline (its down-facing faces at or under below_m, their outer edges) hangs an apron depth_m straight
// down in the side face's material, with the UVs and baked light of the face's lowest mirror_m mirrored down (stretched, the
// bottom row's texels read as streaks), so the plinth goes on down into the ground. Where the ground is
// higher the apron is under it, unseen. Scene file foot_skirts: { match, below_m, depth_m, mirror_m }; ?footskirts=0 off. Not collided
// (the building's walls are). Runtime patch p-plinth-foot (docs/runtime_patches.json); its scene-file fix: make_scene_lhtwc_present
// _plinth_foot, at the next gardens bake
function addFootSkirts(root, cfg) {
  const re = new RegExp(cfg.match), depth = cfg.depth_m ?? 1.0, below = cfg.below_m ?? Infinity, mirror = cfg.mirror_m ?? 0.5, out = { meshes: 0, edges: 0, unmatched: 0, ms: 0 }, t0 = performance.now();
  const list = []; root.traverse((o) => { if (o.isMesh && re.test(o.name)) list.push(o); });
  root.updateMatrixWorld(true);
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (const o of list) {
    const g = o.geometry, pos = g.attributes.position, idx = g.index, cnt = idx ? idx.count : pos.count, vi = (j) => (idx ? idx.getX(j) : j);
    const W = new Float32Array(pos.count * 3);   // world positions, and one id per position (2 mm): UV seams are not edges
    const keys = new Int32Array(pos.count), weld = new Map();
    for (let i = 0; i < pos.count; i++) {
      A.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); W[i * 3] = A.x; W[i * 3 + 1] = A.y; W[i * 3 + 2] = A.z;
      const k = `${Math.round(A.x * 500)},${Math.round(A.y * 500)},${Math.round(A.z * 500)}`;
      let id = weld.get(k); if (id === undefined) weld.set(k, id = weld.size); keys[i] = id;
    }
    const at = (i, v) => v.set(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]);
    const normalOf = (t) => { at(vi(t), A); at(vi(t + 1), B); at(vi(t + 2), C); return n.crossVectors(e1.subVectors(B, A), e2.subVectors(C, A)).normalize(); };
    const M = 2 ** 22, ek = (a, b) => { const ka = keys[a], kb = keys[b]; return ka < kb ? ka * M + kb : kb * M + ka; };
    const bottom = new Map(), side = new Map();
    for (let t = 0; t < cnt; t += 3) {
      const ny = normalOf(t).y;
      const low = W[vi(t) * 3 + 1] <= below && W[vi(t + 1) * 3 + 1] <= below && W[vi(t + 2) * 3 + 1] <= below;
      for (let k = 0; k < 3; k++) {
        const a = vi(t + k), b = vi(t + (k + 1) % 3); if (keys[a] === keys[b]) continue;
        if (ny < -0.9 && low) { const key = ek(a, b), e = bottom.get(key); if (e) e.c++; else bottom.set(key, { c: 1 }); }
        else if (Math.abs(ny) < 0.5) side.set(ek(a, b), t);
      }
    }
    const groups = g.groups.length ? g.groups : [{ start: 0, count: cnt, materialIndex: 0 }];
    const byMat = new Map();
    for (const [key, e] of bottom) {
      if (e.c !== 1) continue;                                // inside the bottom face: not the outline
      const t = side.get(key); if (t === undefined) { out.unmatched++; continue; }
      const kb = key % M, ka = (key - kb) / M, tri = [vi(t), vi(t + 1), vi(t + 2)];
      const a = tri.find((v) => keys[v] === ka), b = tri.find((v) => keys[v] === kb);
      const ns = normalOf(t).clone();                         // the apron faces as the side face does: (b - a) x down
      at(a, A); at(b, B); e1.subVectors(B, A);   // (a, b, a') faces (ez, -ex); a mirrored frame turns it round
      const flip = (e1.z * ns.x - e1.x * ns.z < 0) !== (o.matrixWorld.determinant() < 0);
      // the apron's texture: the side face's own lowest mirror_m mirrored down (its UVs moved up the face by that much, along
      // each UV set's gradient on the side triangle), not the bottom row's texels stretched into streaks; within the face's island
      const uvUp = {}, P0 = new THREE.Vector3(), d1 = new THREE.Vector3(), d2 = new THREE.Vector3(), up = Math.min(mirror, depth);
      at(tri[0], P0); at(tri[1], d1).sub(P0); at(tri[2], d2).sub(P0);
      const a11 = d1.dot(d1), a12 = d1.dot(d2), a22 = d2.dot(d2), det = a11 * a22 - a12 * a12;
      if (Math.abs(det) > 1e-10) {
        const x = (d1.y * up * a22 - d2.y * up * a12) / det, y = (d2.y * up * a11 - d1.y * up * a12) / det;   // up * Y = x d1 + y d2
        for (const [nm, U] of Object.entries(g.attributes)) {
          if (!/^uv/.test(nm) || U.itemSize !== 2) continue;
          const du = x * (U.getX(tri[1]) - U.getX(tri[0])) + y * (U.getX(tri[2]) - U.getX(tri[0]));
          const dv = x * (U.getY(tri[1]) - U.getY(tri[0])) + y * (U.getY(tri[2]) - U.getY(tri[0]));
          uvUp[nm] = [[du, dv], [du, dv]];
        }
      }
      const mi = groups.find((G) => t >= G.start && t < G.start + G.count)?.materialIndex ?? 0;
      (byMat.get(mi) || byMat.set(mi, []).get(mi)).push({ a, b, flip, uvUp });
    }
    hangEdges(o, byMat, depth, 'foot', out);
    out.meshes++;
  }
  out.ms = Math.round(performance.now() - t0);
  return out;
}

const PALETTE = {
  '1982-12': { sky: 0xd8c7a3, fog: 0xd2c19c, ground: 0x9a8865, wall: 0xd9cdb2, door: 0x5c4630, sunC: 0xffdfb0, sunI: 2.4, hemiSky: 0xf2e2c0, hemiGround: 0x6b5a40, hemiI: 1.1, cloth: 0x6f8191, grass: 0x6e7444, exposure: 0.95 },
  present: { sky: 0xb9d0dd, fog: 0xc4d6df, ground: 0x7d8873, wall: 0xe4e6e2, door: 0x4d5a5f, sunC: 0xffffff, sunI: 2.6, hemiSky: 0xdcecf5, hemiGround: 0x4f5b4a, hemiI: 1.0, cloth: 0x8b6d58, grass: 0x5c7a3e, exposure: 1.0 },
};

if (new URLSearchParams(location.search).has('arrive')) {
  const st = document.getElementById('start'); st.classList.add('from-jump');
  // the jump's last frame from the 1982 page (2026-11-26): the loading picture, blooming to the flash while the present sets up
  let jf = null; try { jf = new URLSearchParams(location.search).get('arrive') === 'fx' ? sessionStorage.getItem('gpnt.jumpframe') : null; } catch (e) { /* none */ }
  if (jf) { st.style.setProperty('--jumpframe', `url("${jf}")`); st.classList.add('jump-frozen'); }
}   // group 4 (2026-11-25): the jump's white while the present loads
const LS = new LoadScreen(document.getElementById('start'));   // the loading screen (2026-11-20): from the first paint
addEventListener('unhandledrejection', (e) => { if (!LS.done) LS.fail(e.reason); });
// ---- LOADING THAT CANNOT BE STRANDED, AND SAYS WHERE IT IS (Quest loading repair, 2026-11-30; note_by: claude) ----
// FRAMEQ: the loading steps that wait for a frame (the people's texture uploads, the first frame's wait) are queued here and
// met by the game's loop, whichever is drawing (the page's or the headset's), or by a timer if none is: a headset session
// entered while loading can no longer strand them (game/src/prepqueue.js). LD: where loading is (the stage, the item, done of
// total, its address, the last error, the time of the last real progress), for the readout, the summary and the checks
// (window.__gpLoad before __test exists). With no progress for ?ldstall= seconds (default 60; 120 while compiling) the card
// and the headset's panel say what it waits for and offer Retry (a reload); nothing is marked ready by the wait
const FRAMEQ = new PrepQueue({ budgetMs: 6, fallbackMs: 250 });
const LD = window.__gpLoad = { stage: 'start', item: '', done: 0, total: 0, url: '', error: '', lastT: performance.now(), stalled: null, people: {}, log: [] };
// (2026-12-07; note_by: claude; the author's Quest at Shek Tsai Leng went back to its loading screen again and again) THIS LOAD'S
// RECORD, KEPT ACROSS RELOADS (game/src/bootlog.js), written before anything expensive: the build's tag, the scene, headset or
// not, then each stage as it begins; the next load says how this one ended (the game's own reload and why, a graphics-context
// loss and the sequence of losses and restores, an unload, a discard the browser reports, or no recorded exit: cause unknown).
// It also limits the automatic reloads (protection against repeated interrupted loads). A record, never a diagnosis
const BOOT = window.__gpBoot = new BootLog({ build: new URL(import.meta.url).searchParams.get('v') || 'dev', scene: params.get('scene') || 'sc-test', xr: params.has('xr') });
console.info('boot:', BOOT.lines().join(' | '));
const ldMark = (stage, item = '', done = 0, total = 0, url = '') => {
  const t = performance.now();
  BOOT.stage(stage, item);
  // (r23 candidate, 2026-12-07; note_by: claude; the author's Quest r22: the panel stayed on "her dog: placing and her lead" while, as
  // the emulator showed, the page was already in "Preparing the first frame": the panel is redrawn every 500 ms and cannot be while
  // a step blocks the page) each stage as it begins, to the console too: a USB capture (tools/quest_capture.py) has it at once
  if (stage !== LD.stage || item !== LD.item) console.info('stage:', stage + (item ? ' / ' + item : ''), Math.round(t));
  Object.assign(LD, { stage, item, done, total, url: url || (stage === LD.stage && item === LD.item ? LD.url : ''), lastT: t });
  LD.log.push([Math.round(t), stage, item, done, total]); if (LD.log.length > 200) LD.log.shift();
  if (LD.stalled) { LD.stalled = null; LS.unstall(); }
};
{ const ph0 = LS.phase.bind(LS), by0 = LS.bytes.bind(LS);
  LS.phase = (text) => { if (!LS.done && !LS.failed) ldMark(text); ph0(text); };
  LS.bytes = (text, loaded, total) => { if (!LS.done && !LS.failed && (text !== LD.stage || loaded !== LD.done)) ldMark(text, '', loaded, total); by0(text, loaded, total); }; }
// (Quest r4, 2026-11-30; note_by: claude; the author: Shek Tsai Leng stayed on "Building the walkable ground", no error, no
// Retry) SUBSTAGES, TIMED: each setup step after the scene's model is its own stage (shown, logged with its time), and a
// heartbeat every 100 ms keeps the longest stretch the page did not answer (LD.gap: its ms and the stage it fell in): a step that
// blocks the page shows there, one that waits shows as no progress (LD_WATCH below)
const ldYield = () => new Promise((r) => setTimeout(r, 0));   // (the page answers between the long steps: Quest r4)
const ldSub = (name) => { if (LS.done || LS.failed) return; const t = performance.now(); if (LD.subT) LD.subs.push([LD.sub, Math.round(t - LD.subT)]); LD.sub = name; LD.subT = t; LS.phase(name); };
// (r22 candidate, 2026-12-07; note_by: claude; the author's Quest r21: 40.5 s on "Bringing in the dogs", an entry that failed with no
// headset readout or summary, and the casting lost on the failure) THE HEADSET PAGE'S DIAGNOSTICS ON THE FLAT PAGE, readable
// without entering VR: the build, the loading stage and its step with their times (the record's own log), the dogs' measured
// load, this load's timings, how the load before ended and its timings, the VR session's state and last failure, and the
// session's and the input's event log (xr.js XRMode.log, kept in the tab: the page before's too). ?xr pages only; open while
// loading, then one line (click to open); opens by itself when an entry fails. Reads only; nothing in play changes
function mountXrFlatDiag(XR) {
  const el = document.createElement('details'); el.id = 'gp-xrdiag'; el.open = true;
  Object.assign(el.style, { position: 'fixed', left: '8px', top: '8px', zIndex: 95, maxWidth: 'min(720px, 62vw)', maxHeight: '46vh', overflow: 'auto',
    background: 'rgba(12,14,12,0.84)', color: '#e6e8e0', font: '11px/1.45 ui-monospace, Menlo, monospace', padding: '4px 8px', borderRadius: '6px', whiteSpace: 'pre-wrap' });
  el.innerHTML = '<summary style="cursor:pointer;opacity:.9"></summary><div></div>';
  document.body.appendChild(el);
  const sum = el.querySelector('summary'), body = el.querySelector('div');
  let toggledByHand = false, wasDone = false, failSeen = '';
  sum.addEventListener('click', () => { toggledByHand = true; });
  const s1 = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1)} s`;
  const render = () => {
    if (XR.presenting) return;   // (the page is not seen in the headset)
    const now = performance.now(), C = BOOT.cur, T = C.times || {}, O = XR.owner;
    // the current stage's steps, from the record's log: [t, stage, item]; the last one still running
    let k = LD.log.length; while (k > 0 && LD.log[k - 1][1] === LD.stage) k--;
    const run = LD.log.slice(k), st0 = run.length ? run[0][0] : LD.lastT, steps = [];
    for (let i = 0; i < run.length; i++) { const [t, , item] = run[i]; if (!item || (steps.length && steps[steps.length - 1][0] === item)) continue; steps.push([item, t]); }
    const stepTxt = steps.map(([it, t], i) => `${it} ${s1((i + 1 < steps.length ? steps[i + 1][1] : now) - t)}${i + 1 < steps.length ? '' : ' (running)'}`).join(', ');
    const D = T.dogs, ms = (x) => (x?.ms ?? x);
    const L = [`build ${C.build} · src ${C.src || '-'} · ${C.scene} · headset page`];
    if (!LS.done) L.push(`loading ${s1(Date.now() - C.t0)}: ${LD.stage}${LD.item ? ' / ' + LD.item : ''} · ${s1(now - st0)} in this stage${LD.stalled ? ' · NO PROGRESS' : ''}${LS.failed ? ' · FAILED' : ''}`, ...(stepTxt ? [`  steps: ${stepTxt}`] : []));
    else L.push(`loaded · ${XR.presenting ? 'in VR' : 'on the page'}`);
    L.push(D ? `dogs ${ms(D)} ms: fetch ${D.fetch_ms ?? '-'} (${D.bytes ? (D.bytes / 1e6).toFixed(1) + ' MB' : '-'}), parse ${(D.parse_ms || []).join('/') || '-'}, her ${D.her?.init_ms ?? '-'} (lead ${D.her?.lead_ms ?? '-'}, placing ${D.her?.place_ms ?? '-'})${D.b?.skipped ? ', dog B ' + D.b.skipped : ''}`
      : /dogs/i.test(LD.stage) ? 'dogs: loading now (the steps above)' : 'dogs: not loaded yet');
    L.push(BOOT.timesLine() || 'load ms: not recorded yet');
    L.push(`came after: ${BOOT.verdict.text}`);
    if (!['first', 'navigated'].includes(BOOT.verdict.kind)) { const tl = BOOT.timesLine(true); if (tl) L.push(tl); }
    L.push(`VR: ${XR.presenting ? 'presenting' : O.state}${O.seq ? ` · attempts ${O.seq}` : ''}${XR.sessions ? ` · sessions ${XR.sessions}` : ''}${O.lastError ? ` · LAST FAILURE: ${O.lastError.name && O.lastError.name !== 'Error' ? O.lastError.name + ': ' : ''}${O.lastError.message || O.lastError}` : ''}`);
    // (r23: 40 / 30 lines, the raw input trace's lines among them: the headset's own record when no USB capture is taken)
    // (r24) the session's events first, the rolling raw input after them in a block of its own: the raw lines arrive many times
    // more often and, merged, pushed the events (a failure's xr-failed among them) out of the box
    const evL = XR.log.lines(30, XR.log.cur, { raw: false }), rawL = XR.log.lines(12, XR.log.cur, { ev: false });
    L.push('session / input log (this page):', ...(evL.length ? evL : ['  (nothing yet)']));
    if (rawL.length) L.push('raw input, latest:', ...rawL);
    const prev = XR.log.last(); if (prev) L.push(`the page before (${new Date(prev.t0).toISOString().slice(11, 19)} UTC):`, ...XR.log.lines(24, prev, { raw: false }), ...XR.log.lines(8, prev, { ev: false }));
    body.textContent = L.join('\n');
    sum.textContent = `diagnostics · ${C.build} · VR ${XR.presenting ? 'presenting' : O.state}${O.lastError ? ' · entry FAILED' : ''} · ${!LS.done ? `loading: ${LD.stage}${LD.item ? ' / ' + LD.item : ''} ${s1(now - st0)}` : 'loaded'}`;
    if (!toggledByHand && LS.done && !wasDone) { wasDone = true; el.open = false; }
    const f = O.lastError ? String(O.lastError.message || O.lastError) : '';
    if (f && f !== failSeen) { failSeen = f; el.open = true; }
  };
  render(); setInterval(render, 500);
  return el;
}
Object.assign(LD, { sub: '', subT: 0, subs: [], gap: { ms: 0, stage: '' }, beatT: performance.now() });
const LD_BEAT = setInterval(() => { const t = performance.now(), g = t - LD.beatT - 100; LD.beatT = t; if (g > LD.gap.ms) LD.gap = { ms: Math.round(g), stage: LD.stage }; if (LS.done || LS.failed) clearInterval(LD_BEAT); }, 100);
const LD_WATCH = setInterval(() => {
  if (LS.done || LS.failed) { clearInterval(LD_WATCH); return; }
  if (LS.held) return;   // (r25, 2026-12-08; note_by: claude) the recovery hold is an intended wait: no deadline runs (it starts again on "Load the scene")
  const lim = +params.get('ldstall') || (/compil|Preparing/i.test(LD.stage) ? 120 : 60), idle = (performance.now() - LD.lastT) / 1000;
  if (idle < lim || LD.stalled) return;
  // who is still waited for (the people's loading: each one not ready yet, at its stage, with its address)
  const waiting = Object.entries(LD.people).filter(([, p]) => !['ready', 'failed'].includes(p.stage)).map(([id, p]) => `${id}: ${p.stage}${p.total ? ` ${p.done}/${p.total}` : ''}`);
  const urls = Object.values(LD.people).filter((p) => !['ready', 'failed'].includes(p.stage) && p.url).map((p) => p.url);
  LD.stalled = { at: LD.stage, item: waiting.join(', ') || LD.item, url: urls[0] || LD.url, idle_s: Math.round(idle) };
  console.warn('loading: no progress', JSON.stringify(LD.stalled));
  LS.stall({ en: 'Loading has stopped making progress.', detail: `Waiting at: ${LD.stalled.at}${LD.stalled.item ? ' (' + LD.stalled.item + ')' : ''} for ${Math.round(idle)} s. Retry reloads the page; your progress is kept.` });
}, 1000);

async function main() {
  const problems = new Problems();
  // (r27, 2026-12-08; note_by: claude; the author's Quest r24 report: four loads of index.html?scene=sc-lhtwc-present-lit WITHOUT ?xr,
  // the ordinary page on the Quest's browser, stopped before play (three last at "Setting up the animals", one at "Reading what
  // there is to do"; cause NOT known), while the gardens' headset page (?xr) loads there. Measured on the emulator
  // (tools/xr_tex_census.py: allocations the page asks for, not the Quest's own memory): the ordinary gardens page takes the
  // desktop model and asks for ~3800 MB of GPU textures with ~2620 MB of decoded copies at its peak; the headset page ~2055 + 1405)
  // ON THE QUEST'S OWN BROWSER THE ORDINARY PAGE BECOMES THE HEADSET PAGE: the same link with xr added (its headset copy of the
  // model, its lighter drawing; the flat view and Enter VR as the headset links), before anything is downloaded. The record says
  // so (a navigation, not an unknown end). ?flat=1 keeps the ordinary page there (to compare)
  if (!params.has('xr') && !params.has('flat') && /OculusBrowser|Quest/i.test(navigator.userAgent)) {
    const q = new URLSearchParams(location.search); q.set('xr', '');
    BOOT.event('to-headset-page', 'Quest browser, no ?xr'); BOOT.end('navigate', 'the Quest browser: the headset page (?xr)');
    console.info('Quest browser without ?xr: the headset page'); location.replace(`?${q.toString().replace(/xr=(&|$)/, 'xr$1')}`); return;
  }
  LS.phase('Reading the scene');
  // ---------- the device, before anything is downloaded (2026-11-26) ----------
  { const ph = params.has('nocheck') || params.has('xr') ? null : phoneCheck(); if (ph) { LS.block(ph); return; } }   // ?xr: a headset is not a phone
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); } catch (e) { LS.fail(e); return; }   // no graphics context: said at once, before any download
  // (2026-12-07) a graphics-context loss is recorded from here on, loading included (the reload below is installed only once
  // loaded); a loss while the page leaves on purpose is not one
  renderer.domElement.addEventListener('webglcontextlost', () => { let away = false; try { away = leavingPage; } catch (e) { /* declared below */ } if (!away) { BOOT.contextLost(); console.warn('graphics context lost at', BOOT.cur.stage); } });
  renderer.domElement.addEventListener('webglcontextrestored', () => BOOT.contextRestored());
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  stage.prepend(renderer.domElement);
  // ?xr (the author, 2026-11-26: "start preparing the vr 1982 scene for quest 2 vr now"): the headset page. The scene's
  // lighter copy (tools/make_xr_lite.py: images capped for a Quest Browser tab), the hero trees thinned, no post-processing
  // in the headset, an Enter VR button; ?xr=seated puts the eye at the scene's eye height whatever the player's own.
  // game/src/xr.js holds the rig, the buttons and the text panels. Without ?xr nothing here changes
  const XR = params.has('xr') ? new XRMode(renderer, { seated: params.get('xr') === 'seated', scale: +(params.get('xrscale') || 0.85) }) : null;
  // (r22 candidate, 2026-12-07; note_by: claude; the author's Quest r21: VR could not be entered again while the browser said an
  // immersive experience was running in the background) A LOST GRAPHICS CONTEXT ENDS THE SESSION THE PAGE OWNS: three r160 does
  // not, and nothing can be drawn into the headset any more. Asked here, before the automatic reload's own listener (installed
  // once loaded) decides: the session is still presenting then, so that one holds the reload and keeps the summary; the
  // session's end then runs the usual Exit VR path (xr-end, the summary). A session still starting is called off the same way
  if (XR) {
    renderer.domElement.addEventListener('webglcontextlost', () => {
      let away = false; try { away = leavingPage; } catch (e) { /* declared below */ }
      if (away) return;
      const st = XR.owner.state;
      if (XR.presenting || st !== 'idle') { BOOT.event('xr-end-asked', `graphics context lost (${XR.presenting ? 'presenting' : st})`); XR.log.add('ctx-lost', `the session (${XR.presenting ? 'presenting' : st}) is ended: nothing can be drawn into it`); XR.endOwned('graphics context lost'); }
      else XR.log.add('ctx-lost', 'no session');
    });
    mountXrFlatDiag(XR);
  }
  // the headset's start / input / darkness record (XR startup repair, 2026-11-30; note_by: claude): what the readout's status
  // lines say and __test.xrDiag() returns. How play began, where the session was placed and which way it faced, the confirm
  // button's path (pressed, queued, sent, used, and why not), the call back's arming, and what darkened the view
  const XRD = {
    reset() {
      Object.assign(this, { enteredLoading: false, place: null, facing: null, poseLost: 0,
        cf: { in: 0, queued: 0, sent: 0, used: 0, ignored: 0, dropped: 0, last: '' },
        edge: { armed: false, push: 0, lastT: 0, calls: 0, why: '' },
        dark: { since: 0, recentred: 0, max: 0, cause: '' }, hand: { jumps: 0, cancelled: 0, ui: 0, last: '' },
        head: { calls: 0, tests: 0, max: 0 }, choice: { stick: 0, rayBack: 0 } });   // the head's own steps met on the collision: calls, the collider's queries (rays + body boxes), the most in one
    },
    note(why) { if (/^ignored/.test(why)) this.cf.ignored++; else this.cf.used++; this.cf.last = why; },
  };
  XRD.reset();
  // the frame profiler (Quest performance pass, 2026-11-30; game/src/xrprof.js): on in a headset page, and with ?prof=1 on the
  // desktop (the checks). Draws are counted over the whole frame (every pass): info is reset at the loop's entry, not per render
  const PROF = XR || params.get('prof') === '1' ? new FrameProf({ frames: 7200 }) : null;
  if (PROF) dogProf(PROF);   // (r32 candidate) the dogs' own sections (dog.js)
  if (PROF) {
    PROF.watchGL(renderer.getContext()); renderer.info.autoReset = false;
    addEventListener('error', (e) => PROF.error(e.error || e.message, 'error'));
    addEventListener('unhandledrejection', (e) => PROF.error(e.reason, 'rejection'));
  }
  // (2026-12-07; note_by: claude) ?profcol=1: the collision's own time, 'col' (a nested section: counted inside whichever section
  // asked: walk, in.head, people, a.dogs...), every collider query timed (raycast, sight, boxCount; outermost call only). Off by
  // default: a timer per query costs something itself; compare runs with the same switch
  if (PROF && params.get('profcol') === '1') {
    let depth = 0;
    for (const k of ['raycast', 'sight', 'boxCount']) {
      const f0 = Collider.prototype[k]; if (!f0) continue;
      Collider.prototype[k] = function (...a) {
        if (depth++) { try { return f0.apply(this, a); } finally { depth--; } }
        const t = performance.now(); try { return f0.apply(this, a); } finally { depth--; PROF.add('col', performance.now() - t); }
      };
    }
  }
  const visualAnimation = new VisualAnimationGuard({ enabled: params.get('xrvisanim') === '1' });
  // which build this is (the readout's first line): the entry's version tag, and game/build.json's source commit if published
  const BUILD = PROF ? await readBuild(import.meta.url, import.meta.url) : null;
  if (BUILD) BOOT.set('src', BUILD.src);
  // the diagnostic switches in use, said on the readout and the summary (one at a time is the idea)
  const PROF_FLAGS = ['route', 'routecheck', 'xrscale', 'xrfull', 'xrlite', 'xrprops', 'xranimals', 'xrleaf', 'xrbark', 'xrjoin', 'xrvisanim', 'xrwrist', 'xrmove', 'guide', 'xrmerge', 'xrvehiclemerge', 'xrstatemerge', 'xrdogb', 'dog', 'profcol', 'xrtex', 'xrarray', 'xrocccache', 'xrexitlite']
    .filter((k) => params.has(k)).map((k) => `${k}=${params.get(k)}`).join(' ');
  // (the films play in a headset too since 2026-11-30, on a screen in the world: xr.js XRFilm. ?film=off as on the desktop)
  let leavingPage = false;   // set when the page navigates on purpose (a context loss then is not a fault)
  // leaving the page (the jump, a map jump, a new game): the graphics context is released first (graphics pass
  // 2026-11-21). In a normal Chrome the old page's GPU memory otherwise stayed until a garbage collection, so after the
  // 1982 -> present jump the GPU process held both scenes (3.7 -> 6.4 GB, work/gfx_pass_2026-11-20/mem/headed2.json).
  // A page later restored from the back/forward cache finds its context lost and reloads (texlife.installContextReload).
  // The render loop stops first (tick returns once leavingPage is set): a disposed renderer forgets what it uploaded
  // and would try to re-upload released sources (texlife) on the next frame.
  const releaseGpu = () => {
    if (leavingPage) return; leavingPage = true;
    try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) { /* leaving anyway */ }
  };
  const goNow = (q) => { BOOT.end('navigate', `to ${q.get('scene') || 'the page'}`); releaseGpu(); location.search = q.toString(); };
  // (r38, 2026-12-10; note_by: claude; the author's Quest: the time jump went to the gardens while the headset's session still ran,
  // and the gardens' load stopped while decoding its model, cause unknown: a hypothesis, the old page's session and its frames
  // still held while the next page decodes) A PAGE CHANGE FROM A HEADSET SESSION ENDS THE SESSION FIRST, through its owner as Exit
  // VR does (at most 3 s), then the page goes; the next page shows Enter VR, as before. ?xrnavend=0: as before (the page goes at once)
  let goingTo = null;
  const goTo = (q) => {
    if (goingTo) return; goingTo = q;
    if (!XR?.presenting || params.get('xrnavend') === '0') { goNow(q); return; }
    BOOT.event('xr-end-asked', `page change to ${q.get('scene') || 'the page'}`); XR.log?.add?.('nav-end', `to ${q.get('scene') || 'the page'}: the session ended first`);
    Promise.race([XR.endOwned(`page change to ${q.get('scene') || 'the page'}`), sleep(3000)]).catch(() => {}).then(() => goNow(q));
  };
  // the browser's own Back/Forward/close (no goTo): released as the page is hidden for good or put in the cache
  addEventListener('pagehide', releaseGpu);
  if (!params.has('nocheck')) {   // ?nocheck: skip the device check (tests)
    const dv = graphicsCheck(renderer);
    if (dv.block) { renderer.dispose(); LS.block(dv.block); return; }
    for (const n of dv.notes) LS.note(n);
    if (dv.gpu) console.info('graphics:', dv.gpu);
  }
  let started = params.has('nostart');   // no walking or acting before the start card's click (2026-11-20)
  // (r27, 2026-12-08; note_by: claude) ?reset clears this tab's progress and the game's own settings (gp.*) only: it used to clear the
  // whole origin's localStorage, i.e. the headset's kept report (gpnt.xrlog.v1, gpnt.view360.xrlog.v1, gpnt.boot.mirror.v1) and
  // anything else this site's address keeps
  if (params.has('reset')) { try { SAVE.clear(); for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('gp.')) localStorage.removeItem(k); } } catch (e) { /* ignore */ } }
  // a page the browser kept in its back-forward cache would come back with its old threads in memory (2026-11-20):
  // load it again instead, from the tab's saved progress
  addEventListener('pageshow', (e) => { if (e.persisted) { BOOT.end('app-reload', 'back/forward cache'); location.reload(); } });
  // (2026-12-07) the last load's end, said on the loading card when it was not a plain one (the game's own reload, a context
  // loss, no recorded exit): the headset's player sees it without developer tools. A record, not a cause (bootlog.js)
  if (['app-reload', 'context-lost', 'discarded', 'no-exit'].includes(BOOT.verdict.kind)) LS.note({ en: `Last load: ${BOOT.verdict.text}.` });
  LS.onRetry = (why) => BOOT.end('app-reload', why);   // the card's Retry (by hand) is said in the record
  // (r21) A RECOVERED SUMMARY: after a load that did not end plainly (or a reload by the browser or the player), the last compact
  // VR summary the run before kept (bootlog.js snap), shown on the page, labelled as recovered (not this page's), tap to close
  if (!['first', 'navigated'].includes(BOOT.verdict.kind)) {
    const R = BOOT.recovered();
    if (R) {
      const el = document.createElement('div'); el.id = 'gp-recovered-summary';
      Object.assign(el.style, { position: 'fixed', right: '12px', top: '12px', zIndex: 200, maxWidth: 'min(560px, 92vw)', maxHeight: '70vh', overflow: 'auto', background: 'rgba(30,22,10,0.92)',
        border: '1px solid rgba(233,217,166,0.6)', color: '#f0e8d0', font: '12px/1.45 ui-monospace, Menlo, monospace', padding: '10px 12px', borderRadius: '8px', whiteSpace: 'pre-wrap' });
      const S = (k, X) => X ? `${k}: ${X.frames} frames in ${X.s} s, ${X.fps} fps · interval p50 ${X.iv?.p50} p95 ${X.iv?.p95} max ${X.iv?.max} ms · work p50 ${X.work?.p50 ?? '-'} p95 ${X.work?.p95 ?? '-'} ms · ${X.draws} draws · ${(X.tris / 1e6).toFixed(2)} M tris\n  ${X.top}\n` : `${k}: -\n`;
      el.textContent = `RECOVERED from the previous run (not this page) · ${R.kind === 'exit' ? 'taken at its VR exit' : 'its last 10 s in VR'}, ${new Date(R.at).toISOString().slice(11, 19)} UTC\n`
        + `build ${R.build} · src ${R.src || '-'} · ${R.scene} · session ${R.session}${R.rate ? ' · ' + R.rate + ' Hz' : ''}\n${R.ident || ''}\n`
        + `how that run ended: ${R.howText}\n` + (R.assets ? `assets: ${R.assets.kind} (${R.assets.env})${R.assets.fallback ? ' · FALLBACK: ' + R.assets.fallback : ''}${R.assets.people_lo ? ' · ' + R.assets.people_lo : ''}\n` : '') + S('session', R.whole) + S('last 10 s', R.last10s)
        + `state ${R.state || '-'} · at ${R.pos?.join(', ')}${R.first_error ? '\nfirst error ' + R.first_error : ''}\nevents: ${R.events.join(', ') || '-'}\n(tap to close)`;
      el.onclick = () => el.remove(); document.body.appendChild(el);
      console.info('recovered summary:', JSON.stringify(R));
    }
  }
  // PROTECTION AGAINST REPEATED INTERRUPTED LOADS (2026-12-07): when the last two loads of this scene in this tab ended without a
  // recorded exit before or soon after play (cause unknown: bootlog.js), this one waits here, before the scene's download and
  // setup, for the player's go, so that an interrupted load does not repeat by itself. Progress is kept (flags.js); nothing is
  // cleared. ?nohold: never
  const streak = BOOT.interruptedStreak();
  // (r24, 2026-12-08; note_by: claude; the author's Quest r23: the recovered report was hard to inspect while the scene began loading
  // again, and casting was unreliable) THE REPORT FIRST, ON HEADSET PAGES: when the run before ended without a recorded exit (or
  // with a graphics-context loss), the card holds here, before the scene's download, with the report to open (game/test/xrreport.html,
  // no scene loaded there), copy or save; loading goes on only with "Load the scene". Not after a plain end. ?nohold: never
  // (r38, 2026-12-10; note_by: claude; the author's Quest: after the time jump the gardens' first load stopped, cause unknown, and its
  // reload WAITED on this card, whose buttons could not be seen, so the game could not go on) ONE interrupted load no longer
  // holds: the page loads again by itself (the progress was saved before the jump; the report stays on the homepage's Headset
  // report link and in the readout). Two or more in a row still hold, with buttons that show. ?xrholdone=1: hold after one, as r24
  const ab = params.get('xrholdone') === '1' && ['no-exit', 'discarded', 'context-lost'].includes(BOOT.verdict.kind) && params.has('xr');
  if (!ab && streak < 2 && ['no-exit', 'discarded', 'context-lost'].includes(BOOT.verdict.kind)) BOOT.event('no-hold', `one interrupted load (${BOOT.verdict.kind}): loading again by itself`);
  if ((streak >= 2 || ab) && !params.has('nohold')) {
    BOOT.stage(streak >= 2 ? 'held: repeated interrupted loads' : 'held: the report of the run before', streak >= 2 ? `${streak} in a row` : BOOT.verdict.kind);
    const here = location.pathname.split('/').pop() + location.search;
    // (r25, 2026-12-08; note_by: claude; the author's Quest r24: the card still said "Reading the scene" while it waited, and the
    // no-progress watchdog replaced the hold with Retry) the wait has its own stage, said on the card, in the flat readout and the
    // console; the watchdog is suspended while LS.held; "Load the scene" starts the progress deadline again from that moment
    if (LD.stalled) { LD.stalled = null; LS.unstall(); }
    Object.assign(LD, { stage: 'Waiting for you to load the scene', item: streak >= 2 ? `${streak} interrupted loads` : BOOT.verdict.kind, lastT: performance.now() });
    LD.log.push([Math.round(performance.now()), LD.stage, LD.item, 0, 0]);
    console.info('stage:', LD.stage + ' / ' + LD.item, Math.round(performance.now()));
    LS.onResume = () => { BOOT.event('hold-resume', LD.item); ldMark('Reading the scene', 'after the pause'); };
    await LS.hold({ en: streak >= 2 ? `The last ${streak} loads of this scene stopped without finishing (cause unknown).` : 'The last run stopped without a recorded exit (cause unknown).',
      detail: `${BOOT.verdict.text}. Your progress is kept. Its report: open it, copy it or save it now; then load the scene.`, button: 'Load the scene',
      extra: [['Open the report', () => { location.assign(`xrreport.html?from=${encodeURIComponent(here)}`); return 'Opening…'; }],
        ['Copy the report', () => { copyReport(reportText({ build: BOOT.cur.build })).then((w) => { console.info('report:', w); }); return 'Copied (if allowed)'; }],
        ['Save the report', () => saveReport(reportText({ build: BOOT.cur.build }))]] });
  }

  // ---------- data ----------
  const style = await loadYaml(new URL('../ui_style.yaml', import.meta.url));
  let variant = params.get('variant') || style.active_variant || 'A';
  const manifest = await loadJson(new URL('media/manifest.json', ROOT)).catch(e => { problems.error(`media/manifest.json: ${e.message}`); return { entries: [] }; });
  const manifestIds = new Set(manifest.entries.map(e => e.id));
  // the scene: ?scene=<file> (default sc-test); "include" pulls in other scene files (cast, doors, overheard...)
  const SCENE = params.get('scene') || 'sc-test';
  const loadScene = async (url) => {
    const sf = await loadYaml(url);
    if (sf.reads_eras) for (const k of Object.keys(sf.reads_eras)) sf.reads_eras[k] = new URL(sf.reads_eras[k], url).href;
    for (const inc of [].concat(sf.include || [])) {
      const sub = await loadScene(new URL(inc, url));
      sf.cast = [...new Set([...(sub.cast || []), ...(sf.cast || [])])];
      sf.doors = { ...(sub.doors || {}), ...(sf.doors || {}) };
      for (const k of Object.keys(sf.doors)) if (sub.doors?.[k] && sf.doors[k] !== sub.doors[k]) sf.doors[k] = { ...sub.doors[k], ...sf.doors[k] };   // a door's fields merge
      sf.overheard = [...(sf.overheard || []), ...(sub.overheard || [])];
      for (const k of ['crowd', 'player', 'surfaces', 'bounds', 'sun', 'waypoints', 'environments', 'reads_eras', 'items', 'plant', 'knock', 'walks', 'arrival_title', 'sound_room', 'goals', 'jumps', 'entrance_film', 'ghosts', 'present_stake', 'stand_ins', 'stand_in_rigs', 'routes', 'lookers', 'softprops', 'tree_edge', 'states', 'zones', 'cards', 'dog', 'sidecar', 'spot_people', 'edgestops', 'clear_spots', 'tasks', 'figure_props', 'talk_sets']) if (sf[k] === undefined && sub[k] !== undefined) sf[k] = sub[k];
      sf.markers = { ...(sub.markers || {}), ...(sf.markers || {}) };
      sf.targets = { ...(sub.targets || {}), ...(sf.targets || {}) };
      sf.reads = { ...(sub.reads || {}), ...(sf.reads || {}) };
    }
    return sf;
  };
  const sceneFile = await loadScene(new URL(`${SCENE}.yaml`, HERE));
  // (r35) the walks planned beforehand for this scene (scene file walk_plans: a JSON file beside it; planWalk's shippedWalk)
  const WALKPLANS = sceneFile.walk_plans ? await fetch(new URL(sceneFile.walk_plans, HERE), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null, WALKPLAN_LOG = [];
  if (sceneFile.walk_plans && !WALKPLANS) console.warn(`walk_plans ${sceneFile.walk_plans}: not loaded (the walks are searched in play)`);
  const glossary = await loadYaml(new URL('story/glossary.yaml', ROOT)).catch(e => { problems.warn(`story/glossary.yaml: ${e.message} (no coloured words)`); return {}; });
  const S = sceneFile.scene;
  {   // the loading screen's name: the scene's own card (arrival_title) for its era, else its start title; the era in both languages
    const at = sceneFile.arrival_title, card = at && (at.en ? at : at[S.epoch]);
    const era = S.epoch === 'present' ? { sub_en: 'Present', sub_zh: '現在' } : /^1982/.test(S.epoch || '') ? { sub_en: 'December 1982', sub_zh: '一九八二年十二月' } : {};
    LS.title({ en: card?.en || S.start_title || S.title || 'Loading', zh: card?.zh || '', ...era, ...(card?.sub_en ? { sub_en: card.sub_en, sub_zh: card.sub_zh } : {}) });
    if (S.title) document.title = S.title;
  }

  // ---------- a real scene: scene.environment names a glb exported from Blender ----------
  // Its markers (spot_*, door_*, plaque_*, hs_*) replace any typed into scene files (CLAUDE.md section 7):
  // position, the compass direction it faces (a marker faces along its +Z here, -Y in Blender), and its extras.
  // scene file environments: { present: <glb> }: the present's own model, loaded beside the main one (same origin) and
  // swapped in at the time jump with its own collision and markers (the author, 2026-11-12: route A, the rough preview)
  // ?present=baked goes on to the present's own baked page at the jump, so the rough preview is never needed (and is
  // not in the shared build: raw polygoniq meshes)
  if (XR && S.environment) {   // the headset copy beside the scene's folder (<folder>-xr), if built (resolveEnvironment)
    const R = await resolveEnvironment(S.environment, ROOT, params);
    if (R.missing) problems.warn(`?xr: no ${R.missing} (tools/make_xr_lite.py); the full scene loads`);
    LD.env = { url: R.url, headset_copy: R.lite, fallback: !!R.missing, missing: R.missing || null };
    if (XRTEX_LO) { LD.env.xrtex = R.lo ? 'lo' : 'lo asked, NOT found: the ordinary headset copy'; LD.xrloPeople = XRLO_USED; console.info('xrtex:', LD.env.xrtex, R.url); if (!R.lo) problems.warn(`?xrtex=lo: no smaller copy of ${R.url}`); }   // (Quest r4: which model, and whether it fell back)
    // (r24, 2026-12-08; note_by: claude) WHICH ASSETS THIS LOAD TOOK, in the load's record (bootlog.js): the recovered report and the
    // report page say whether the smaller copies were asked for, found and used (people: counted again once they have loaded)
    BOOT.set('assets', { env: R.url.split('/').slice(-2).join('/'), kind: R.lo ? 'small (xrtex=lo)' : R.lite ? 'headset copy' : R.missing ? 'FULL model (no headset copy found)' : 'desktop model',
      asked: XRTEX_LO ? 'xrtex=lo' : params.has('xr') ? 'headset' : 'desktop', fallback: XRTEX_LO && !R.lo ? 'xrtex=lo asked: no smaller copy found, the ordinary headset copy' : R.missing ? `no ${R.missing}` : null, people_lo: null });
    S.environment = R.url;
    console.info('xr scene:', S.environment);
  }
  const ENVP_URL = S.environment && params.get('present') !== 'baked' && sceneFile.environments?.present;
  const envPLoad = ENVP_URL ? loadGlb(new URL(ENVP_URL, ROOT).href).catch((e) => {
    problems.warn(`${ENVP_URL}: ${e.message || e} (export it with tools/blender/export_preview_present.py); the present stays on the 1982 model`);
    return null;
  }) : Promise.resolve(null);
  // the runtime sidecar (scene file sidecar: { file, state, group }; tools/blender/export_stl_sidecar.py, 2026-11-25): a glb
  // of the scene file's markers and a state's own models, exported (read-only) from the scene's .blend between bakes. Its
  // markers override the main glb's of the same name (and add the new ones); its models are lit live (game/src/stateprops.js)
  // and shown only in their state. Refused (a warning) unless its origin is the shared one (CLAUDE.md s. 5). ?sidecar=0: off
  const SIDE_URL = S.environment && params.get('sidecar') !== '0' && sceneFile.sidecar?.file;
  const sideLoad = SIDE_URL ? loadGlb(new URL(SIDE_URL, ROOT).href).catch((e) => {
    problems.warn(`${SIDE_URL}: ${e.message || e} (export it with tools/blender/export_stl_sidecar.py); the main glb's markers are used`);
    return null;
  }) : Promise.resolve(null);
  const ENV = S.environment ? await loadGlb(new URL(S.environment, ROOT).href, (got, total) => got < 0 ? LS.phase('Decoding the scene model') : LS.bytes('Downloading the scene model', got, total), (j) => prefetchFromJson(j, new URL(S.environment, ROOT).href)).catch((e) => {
    throw new Error(`${S.environment}: ${e.message || e} (export it with its tools/blender script)`);
  }) : null;
  const ENVP = ENV ? await envPLoad : null;
  let SIDE = ENV ? await sideLoad : null;
  let sidecarLog = null;
  let walker = null, walker82 = null, walkerP = null;   // the collision in use, the main model's, the present's
  let wildlife = null;   // game/src/wildlife.js (built after the eggs: their stems are perches)
  // __test.wildlifeEscort's state and step (film captures only; null in play): after wildlife.update, the butterfly is put on its
  // course in the camera's frame, faced along it, its wings beating (the glassy tiger's own beat, the glide left out)
  const escorts = new Map();   // butterfly index -> its escort (several at once since 2026-12-07)
  let scare = null;   // __test.wildlifeScare: a figure that flushes the birds in the player's place (film captures only; null in play)
  // A course is either the wandering one round (x, y) (amplitudes ax, ay; tOff shifts its phase; drop: { dur, dy } brings it in
  // from dy above, eased into the course) or keys: [[t, x, y, d], ...] (seconds from its start, a Catmull-Rom spline through
  // them, flutter added; held at the last key, which may lie outside the frame). delay: seconds hidden before it starts
  const escortAt = (E, t) => {
    if (E.keys) {
      const K = E.keys; let i = 0;
      if (t <= K[0][0]) return [K[0][1], K[0][2], K[0][3]];
      if (t >= K[K.length - 1][0]) { const L = K[K.length - 1]; return [L[1], L[2], L[3]]; }
      while (t > K[i + 1][0]) i++;
      const p0 = K[Math.max(i - 1, 0)], p1 = K[i], p2 = K[i + 1], p3 = K[Math.min(i + 2, K.length - 1)], u = (t - p1[0]) / (p2[0] - p1[0]);
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
      return [1, 2, 3].map((k) => cr(p0[k], p1[k], p2[k], p3[k]));
    }
    const tp = t + (E.tOff || 0);
    return [E.x + E.ax * Math.sin(0.55 * tp + 0.3) + 0.05 * Math.sin(1.7 * tp + 1.1), E.y + E.ay * Math.sin(0.9 * tp), E.d + 0.2 * Math.sin(0.37 * tp + 0.8)];
  };
  const escortStep = (E, time) => {
    const it = E.it, o = it.obj, t = time - E.t0 - (E.delay || 0);
    it.state = 'fly'; it.t = 0;
    if (t < 0) { o.visible = false; return; }   // not on yet
    o.visible = true;
    const [bx, by, d] = escortAt(E, t);
    const fl = E.keys ? 0.03 * Math.sin(7.3 * t + it.phase) + 0.02 * Math.sin(11.9 * t) : 0;   // a flit's flutter
    const sx = bx + fl, sy = by + 0.035 * Math.sin(4.1 * t + it.phase) + (E.keys ? 0.025 * Math.sin(9.1 * t + 0.7) : 0);   // the bob
    const k = E.drop ? Math.min(t / E.drop.dur, 1) : 1, dyo = E.drop ? E.drop.dy * (1 - k) ** 3 : 0;   // the drop, eased out
    const f = new THREE.Vector3(); camera.getWorldDirection(f);
    const r = new THREE.Vector3().crossVectors(f, camera.up).normalize(), u = new THREE.Vector3().crossVectors(r, f);
    const h = d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), w = h * camera.aspect;
    const c = camera.getWorldPosition(new THREE.Vector3()).addScaledVector(f, d).addScaledVector(r, sx * w);
    const q = c.clone().addScaledVector(u, sy * h), p = q.clone().addScaledVector(u, dyo * h);
    if (E.last) { const v = q.clone().sub(E.last); if (v.lengthSq() > 1e-10) o.rotation.y = Math.atan2(-v.x, -v.z); }   // faced along its course (not the drop)
    E.last = q;
    it.pos.copy(p); o.position.copy(p); it.target.copy(p).addScaledVector(f, 10);   // never settles
    const a = -1.15 + 1.45 * (0.5 + 0.5 * Math.sin(time * 5 * Math.PI + it.phase));   // wildlife.js _butterfly's beat (f 5)
    const [L, R] = o.userData.wings; L.rotation.z = a; R.rotation.z = -a;
    for (const l of o.userData.legs || []) l.visible = false;
    o.rotation.x = 0.35;
  };
  let dogs = null;       // game/src/dog.js (scene file dog:; Shek Tsai Leng, 2026-11-25)
  let gcMask = null;     // the groundcover's grow mask on the CPU ({ data, W, H, b }), for the wildlife
  let brushAt = null;    // (x, z) -> the sound of the tall ground cover there, or null (scene file groundcover.brush; the footsteps' block)
  let atmo = null;   // a baked scene's atmosphere (scene file atmosphere:, game/src/atmosphere.js)
  let gcover = null; // ground cover on the baked ground (scene file groundcover:, game/src/groundcover.js)
  if (ENV && XR) {   // the hero trees thinned for the headset (?xrleaf=4 one leaf card in 4, ?xrbark=0.35 of the bark): xr.js thinHeroTree
    const done = new Set(), log = [];
    const opt = { leafKeep: +(params.get('xrleaf') || 8), barkKeep: +(params.get('xrbark') || 0.2) };   // (4 / 0.35 until the first headset run, 2026-11-27: too heavy)
    ENV.scene.traverse((o) => { if (o.isMesh && /^pf_herotree_/.test(o.name + ' ' + (o.parent?.name || '')) && !done.has(o.geometry)) { done.add(o.geometry); const r = thinHeroTree(o, opt); if (r) log.push(r); } });
    const sum = (k) => log.reduce((a, r) => a + r[k], 0);
    console.info('xr hero trees:', JSON.stringify({ meshes: log.length, tris_before: sum('before'), tris_after: sum('after') }));
    XR.heroLog = { meshes: log.length, tris_before: sum('before'), tris_after: sum('after') };
  }
  if (ENV) {
    ENV.scene.updateMatrixWorld(true);
    const mk = {}, tg = {};
    const readMarkers = (root, onlyNew, M = mk, T = tg) => root.traverse((o) => {
      if (!/^(spot_|door_|plaque_|hs_|path_|zone_|view_|try_|look_)/.test(o.name)) return;   // path_/zone_: CLAUDE.md s7 (2026-11-15)
      const into = /^(plaque_|hs_|view_|try_|look_)/.test(o.name) ? T : M;   // look targets keep their own height (view_/try_/look_: 2026-11-29)
      if (onlyNew && into[o.name]) return;   // a name in both models (door_exit, plaque_name_panel): the main model's
      const p = o.getWorldPosition(new THREE.Vector3());
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
      into[o.name] = { x: p.x, y: p.y, z: p.z, face: (THREE.MathUtils.radToDeg(Math.atan2(f.x, -f.z)) + 360) % 360, extras: o.userData || {} };
    });
    readMarkers(ENV.scene, false);
    if (ENVP) { ENVP.scene.updateMatrixWorld(true); readMarkers(ENVP.scene, true); }   // spot_ecologist_present, hs_plant_building...
    if (SIDE) {   // the sidecar's markers over the main glb's (same name: the sidecar's; new names added)
      const o0 = SIDE.scene.userData?.origin_EN, o1 = ENV.scene.userData?.origin_EN;
      if (!o0 || Math.abs(o0[0] - 828000) > 1e-3 || Math.abs(o0[1] - 841430) > 1e-3 || (o1 && (o1[0] !== o0[0] || o1[1] !== o0[1]))) {
        problems.warn(`${SIDE_URL}: origin ${JSON.stringify(o0)} is not the shared one (E 828000, N 841430): refused`); SIDE = null;
      } else {
        SIDE.scene.updateMatrixWorld(true);
        const smk = {}, stg = {}, L = sidecarLog = { file: SIDE_URL, source: SIDE.scene.userData?.source_blend, overridden: [], added: [] };
        readMarkers(SIDE.scene, false, smk, stg);
        for (const [into, from] of [[mk, smk], [tg, stg]]) for (const [k, v] of Object.entries(from)) {
          if (into[k]) { if (Math.hypot(into[k].x - v.x, into[k].z - v.z) > 0.01 || Math.abs(into[k].face - v.face) > 0.5) L.overridden.push(k); } else L.added.push(k);
          into[k] = v;
        }
        console.info('sidecar markers:', JSON.stringify({ moved: L.overridden.length, added: L.added.length, from: L.source }));
      }
    }
    // the scene file's own markers (markers: <name>: { E, N, z, face, note }, 2026-11-25, the y1 agent): a place the game needs
    // before the scene file (.blend) has its empty, in EPSG:2326 and mPD, read only where neither model has the name (the
    // model's wins: once the scene owner adds the empty, this entry is ignored and can go). hs_/plaque_ names are targets,
    // and view_/try_/look_ too, at their own height, as readMarkers sorts them (2026-12-04, look_insect_hotel; note_by: claude)
    for (const [n, M] of Object.entries(sceneFile.markers_add || {})) {
      const into = /^(plaque_|hs_|view_|try_|look_)/.test(n) ? tg : mk;
      if (into[n]) continue;
      if (!Number.isFinite(M?.E) || !Number.isFinite(M?.N)) { problems.warn(`markers_add ${n}: needs E and N (EPSG:2326)`); continue; }
      into[n] = { x: M.E - 828000, y: M.z ?? 0, z: 841430 - M.N, face: M.face ?? 0, extras: { ...M, from_scene_file: true } };
    }
    // markers the scene file MOVES (markers_move: <name>: { E, N, z?, why }, 2026-11-26, the post-bake check): an existing
    // marker of the model put elsewhere until the scene file's empty is moved (then delete the line). Before the routes and
    // the dogs read them, so a route and the lead that follows it stay in step. A name the model lacks is reported
    for (const [n, M] of Object.entries(sceneFile.markers_move || {})) {
      const o = (/^(plaque_|hs_)/.test(n) ? tg : mk)[n];
      if (!o) { problems.warn(`markers_move ${n}: no such marker in the model`); continue; }
      if (!Number.isFinite(M?.E) || !Number.isFinite(M?.N)) { problems.warn(`markers_move ${n}: needs E and N (EPSG:2326)`); continue; }
      o.extras = { ...(o.extras || {}), moved_by_scene_file: { from_EN: [+(o.x + 828000).toFixed(2), +(841430 - o.z).toFixed(2)], why: M.why || '' } };
      o.x = M.E - 828000; o.z = 841430 - M.N; if (Number.isFinite(M.z)) o.y = M.z;
    }
    if (S.start_marker) {
      if (mk[S.start_marker]) mk.player_start = mk[S.start_marker];
      else problems.error(`${S.environment}: no start marker ${S.start_marker}`);
    }
    const d = mk.door_exit;
    if (d && !tg.look_back) {   // the time jump looks back into the place being left: 6 m back in from the exit door
      const f = new THREE.Vector3(Math.sin(rad(d.face)), 0, -Math.cos(rad(d.face)));
      tg.look_back = { x: d.x - f.x * 6, y: d.y + 1.4, z: d.z - f.z * 6 };
    }
    // door_exit_in: 2 m back in from the exit door, on the inside (the corridor at sc-lhtwc-1982): where the key map's way to
    // the door runs to (a goal's dest:), so it arrives from inside, the only side the time jump goes from (the author,
    // 2026-11-30: the line ran out of the front, round the east end and up to the door from outside)
    if (d && !tg.door_exit_in) {
      const f = new THREE.Vector3(Math.sin(rad(d.face)), 0, -Math.cos(rad(d.face)));
      tg.door_exit_in = { x: d.x - f.x * 2, y: d.y + 1.5, z: d.z - f.z * 2 };
    }
    sceneFile.markers = mk;
    sceneFile.targets = { ...tg, ...(sceneFile.targets || {}) };
    // routes: path_<who>_<nnn> in order (a moving figure's way, extras mode / speed / stop / talk / box)
    sceneFile.paths = {};
    for (const [name, m] of Object.entries(mk)) {
      const r = name.match(/^path_(.+)_(\d+)$/);
      if (r) (sceneFile.paths[r[1]] ||= []).push({ name, n: +r[2], ...m });
    }
    for (const k of Object.keys(sceneFile.paths)) sceneFile.paths[k].sort((a, b) => a.n - b.n);
  }
  const store = new Store(`gpnt.test.${S.id}`);
  // game.headset (2026-12-02; note_by: claude): true while a VR session presents, answered here and never saved (the resident's
  // 360 memory is said and shown only in a headset: ch-stl-resident.yaml box farewell)
  { const has0 = store.has.bind(store); store.has = (f) => has0(f) || (f === 'game.headset' && !!XR?.presenting); }
  // ?set=flag,flag: start with these flags set, to test a route without playing it through (2026-11-27, the author: "open
  // the local site with the tree planted so i can test"). On the local server only: the shared site plays as found
  if (params.get('set') && ['localhost', '127.0.0.1'].includes(location.hostname)) {
    for (const f of params.get('set').split(',').map(s => s.trim()).filter(Boolean)) store.set(f);
  }
  // THE NOTEBOOK ON A DIRECT ENTRY (2026-12-04; note_by: claude): the author's Quest test entered Shek Tsai Leng from the
  // homepage's VR link with no notebook (the 1982 nurse gives it: story/dialogue/ch-nurse.yaml give_notebook), so Y opened only
  // the Controls menu. A page whose scene file says notebook_on_entry: true (the present gardens, Shek Tsai Leng) grants the
  // ACCESS when it is missing (a fresh tab, a deep link, a save made before it): the flag game.has_notebook and nothing else,
  // no page, no objective, no talk or transition marked done; the pages already held stay. 1982 keeps the nurse's handover
  const nbGranted = !!sceneFile.notebook_on_entry && !store.has('game.has_notebook');
  if (nbGranted) { store.set('game.has_notebook'); console.info('notebook: access granted on entry (notebook_on_entry)'); }
  // a past scene's page always opens in its own epoch (the author, 2026-11-17: a reload after the time jump opened in the
  // present: the present's name card and no 1982 people). The rest of the progress is kept; the jump can be made again
  if (S.epoch !== 'present' && !params.has('arrive') && store.has('game.present')) store.unset('game.present');

  const cast = {}, raws = {};
  for (const id of sceneFile.cast) {
    try {
      const { def, raw } = await loadCharacter(new URL(`${S.dialogue_folder}${id}.yaml`, HERE));
      cast[id] = def; raws[id] = raw;
    } catch (e) { problems.error(`${id}: ${e.message}`); }
  }
  // flags anyone can set: the boxes' "set" lists, plus the game's own
  const allSetFlags = new Set(['game.has_notebook', 'game.present', `${S.id}.door_exit_open`]);
  for (const d of Object.values(cast)) for (const b of Object.values(d.boxes)) for (const f of [].concat(b?.set || [])) allSetFlags.add(qualify(f, d.id));
  if (sceneFile.plant?.after?.set) allSetFlags.add(qualify(sceneFile.plant.after.set, S.id));   // set at planting (plant.after)
  for (const R of [].concat(sceneFile.talk_sets || [])) for (const f of [].concat(R?.set || [])) allSetFlags.add(qualify(f, S.id));
  for (const C of Object.values(sceneFile.routes || {})) for (const F of [].concat(C?.figures || [])) { const H = F?.hold_if || C?.hold_if; if (H?.set) allSetFlags.add(qualify(H.set, S.id)); }   // a route body holding at its marker (hold_if set, 2026-12-03)   // set when a talk ends (talk_sets, 2026-12-03)
  const entries = {};
  for (const door of Object.values(sceneFile.doors || {})) if (door.locked) (entries[door.locked.character] ||= {})[door.locked.box] = true;
  for (const o of sceneFile.overheard || []) (entries[o.character] ||= {})[o.box] = true;
  for (const b of Object.values(sceneFile.bounds || {})) if (b?.call) (entries[b.call.character] ||= {})[b.call.box] = true;
  for (const r of Object.values(sceneFile.reads || {})) if (r?.call) (entries[r.call.character] ||= {})[r.call.box] = true;   // a read that calls a character (2026-11-18)
  for (const r of Object.values(sceneFile.reads || {})) if (r?.then_call) (entries[r.then_call.character] ||= {})[r.then_call.box] = true;   // or calls her after it (2026-11-26)
  if (sceneFile.crowd) for (const b of sceneFile.crowd.boxes || []) (entries[sceneFile.crowd.character] ||= {})[b] = true;
  for (const [id, W] of Object.entries(sceneFile.walks || {})) for (const p of sceneFile.paths?.[W.path] || []) if (p.extras?.box) (entries[id] ||= {})[p.extras.box] = true;   // a walk's stop opens its box
  for (const [id, W] of Object.entries(sceneFile.walks || {})) for (const box of Object.values(W.stop_boxes || {})) (entries[id] ||= {})[box] = true;   // or the scene file's stop_boxes
  for (const [id, W] of Object.entries(sceneFile.walks || {})) for (const a of W.old_export?.append || []) if (a.box) (entries[id] ||= {})[a.box] = true;   // or a typed stop (walks old_export, 2026-11-25)
  const lineIds = new Map();
  const perChar = {};
  // a character file's figures: (bodies that speak its boxes) may carry a name: of their own (the stool neighbour who
  // answers, 2026-11-25): their lines' name tab shows it, and the check counts them as in the cast
  const figureNames = {};
  for (const d of Object.values(cast)) for (const cf of d.character.figures || []) if (cf?.id) figureNames[cf.id] = cf.name || d.name;
  const castAndFigures = { ...Object.fromEntries(Object.keys(figureNames).map(k => [k, { id: k }])), ...cast };
  for (const [id, def] of Object.entries(cast)) {
    const p = validate(def, raws[id], { style, manifestIds, lineIds, cast: castAndFigures, allSetFlags, scene: { markers: sceneFile.markers, targets: sceneFile.targets, entries, items: sceneFile.items } });
    perChar[id] = p;
    p.errors.forEach(m => problems.error(m));
    p.warnings.forEach(m => problems.warn(m));
    if (!manifestIds.has(`blip_${id}`)) problems.warn(`${id}: no blip_${id} entry in media/manifest.json (the generated blip plays)`);
  }
  for (const [name, door] of Object.entries(sceneFile.doors || {})) {
    if (door.opens_if !== undefined || door.locked) checkCondition(door.opens_if, S.id, `${SCENE}.yaml door ${name}`, problems).forEach(f => {   // (a door with no rule: Shek Tsai Leng's way out)
      if (!allSetFlags.has(f)) problems.warn(`${SCENE}.yaml door ${name}: flag ${f} is never set by anyone`);
    });
    const l = door.locked;
    if (l && !cast[l.character]?.boxes?.[l.box]) problems.error(`${SCENE}.yaml door ${name}: locked -> ${l.character} box ${l.box} doesn't exist`);
  }
  const ohBoxes = [...(sceneFile.overheard || []).map(o => [o.character, o.box, o.near]),
    ...(sceneFile.crowd ? (sceneFile.crowd.boxes || []).map(b => [sceneFile.crowd.character, b, sceneFile.crowd.near]) : [])];
  for (const [c, b, near] of ohBoxes) {
    const box = cast[c]?.boxes?.[b];
    if (!box) problems.error(`${SCENE}.yaml overheard: ${c} box ${b} doesn't exist`);
    else if (box.choices) problems.error(`${SCENE}.yaml overheard: ${c} box ${b} has choices; overheard boxes can't`);
    if (near && !sceneFile.markers?.[near] && !cast[near]) problems.warn(`${SCENE}.yaml overheard: "${near}" is not a marker in the scene`);
  }
  const usable = (id) => cast[id] && perChar[id]?.ok;

  // ---------- 3D ----------
  // (the renderer and the device check now run at the top of main(), before the downloads)
  const scene = new THREE.Scene();
  // a real scene: a haze that closes before the terrain's cut edge (the export keeps 110 m round its centre)
  scene.fog = ENV ? new THREE.Fog(0xffffff, (sceneFile.haze?.near_m ?? 35), (sceneFile.haze?.far_m ?? 95)) : new THREE.Fog(0xffffff, 14, 42);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.05, ENV ? 700 : 200);
  camera.rotation.order = 'YXZ';

  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(-8, 14, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);
  // a real scene: its sun (scene file sun:, compass azimuth and elevation), a shadow box that follows the player
  const PL0 = sceneFile.player || {};
  const SUN = sceneFile.sun || { azimuth_deg: 186, elevation_deg: 44 };
  const sunDir = new THREE.Vector3(Math.sin(rad(SUN.azimuth_deg)) * Math.cos(rad(SUN.elevation_deg)), Math.sin(rad(SUN.elevation_deg)),
    -Math.cos(rad(SUN.azimuth_deg)) * Math.cos(rad(SUN.elevation_deg)));
  const sunDir0 = sunDir.clone();   // the scene's own; an era with its own sun (atmosphere eras.<era>.sun) swaps it at the jump
  if (ENV) {
    sun.shadow.mapSize.set(XR ? 1024 : 4096, XR ? 1024 : 4096);   // the headset: the people's shadows only, the scene's are baked
    Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 260 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    scene.add(ENV.scene);
    // named parts of the bake's merged groups (scene file parts:, game/src/stateprops.js groupParts; 2026-11-25, the y1 agent:
    // STL-Y1's west wall and gate out of bk_stl_lane, so the states can hide and show them): before the collision and the light
    if (sceneFile.parts) {
      const r = groupParts(ENV.scene, sceneFile.parts);
      for (const [n, x] of Object.entries(r)) if (!x.primitives) problems.warn(`parts ${n}: nothing in the model lies wholly inside its box`);
      console.info('parts:', JSON.stringify(r));
    }
    // faces the scene file drops (drop_faces:, game/src/stateprops.js dropFaces; 2026-11-27): a baked fault taken out until the
    // scene file is fixed and baked again. ?dropfaces=0 shows them, to compare
    if (sceneFile.drop_faces && new URLSearchParams(location.search).get('dropfaces') !== '0') {
      const r = dropFaces(ENV.scene, sceneFile.drop_faces);
      for (const [n, x] of Object.entries(r)) if (!x.triangles) problems.warn(`drop_faces ${n}: no triangle of the model lies wholly inside its box`);
      console.info('drop_faces:', JSON.stringify(r));
    }
    // a baked material's picture the scene file replaces (material_maps: <material name>: <image path>, 2026-11-28): a
    // redrawn image seen at once, until the scene file takes it and is baked again. Its UVs and light are the bake's own.
    // ?matmaps=0 shows the bake's pictures, to compare. A name no material has is reported
    if (sceneFile.material_maps && params.get('matmaps') !== '0') {
      const want = sceneFile.material_maps, hit = {};
      ENV.scene.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (want[m.name]) (hit[m.name] ||= new Set()).add(m); });
      for (const [name, src] of Object.entries(want)) {
        if (!hit[name]) { problems.warn(`material_maps ${name}: no such material in the model`); continue; }
        const tex = new THREE.TextureLoader().load(new URL(src, ROOT).href);
        tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;   // as glTF's own (top of the image = v 0)
        for (const m of hit[name]) { if (m.map) { tex.wrapS = m.map.wrapS; tex.wrapT = m.map.wrapT; } m.map = tex; m.needsUpdate = true; }
      }
      console.info('material_maps:', JSON.stringify(Object.fromEntries(Object.entries(hit).map(([k, s]) => [k, s.size]))));
    }
    // (the fai chun's couplet remap, faichun: / game/src/faichun.js of 2026-11-28, retired 2026-12-05: the 5 Dec STL bake ships the
    // couplet images on their UVs, facing out; runtime patches stl-faichun, stl-faichun-lightmap. note_by: claude)
    // door_swings (2026-12-04, the author, playing r11: "this black room inside the first house on the left that you can look in";
    // note_by: claude; runtime patch stl-lanehead-door-shut): a baked door leaf turned shut on its hinge, before the collision is
    // built (so the player walks where it stood). Each { name, hinge: [E, N] the hinge edge's middle, tip: [E, N] the far edge's
    // middle, half_m (half the leaf's thickness, with a margin), mpd: [z0, z1], deg (counter-clockwise seen from above), pivot:
    // [E, N] (default hinge), drop: { hinge, tip, half_m, mpd } }: every triangle with its three corners in the leaf's box is
    // turned, its normals with it; every triangle in the drop box (the black card painted in the doorway) is left out.
    // ?doorswing=0 to compare. The log: window.__doorSwings
    if (sceneFile.door_swings && params.get('doorswing') !== '0') {
      const V = new THREE.Vector3(), I3 = new THREE.Matrix3();
      const boxTest = (B) => { const [hE, hN] = B.hinge, [tE, tN] = B.tip, L = Math.hypot(tE - hE, tN - hN), uE = (tE - hE) / L, uN = (tN - hN) / L, hw = B.half_m ?? 0.04;
        return (p) => { const dE = p.x + 828000 - hE, dN = 841430 - p.z - hN, al = dE * uE + dN * uN, ac = -dE * uN + dN * uE;
          return al >= -hw && al <= L + hw && Math.abs(ac) <= hw && p.y >= B.mpd[0] && p.y <= B.mpd[1]; }; };
      for (const D of [].concat(sceneFile.door_swings)) {
        const inLeaf = boxTest(D), inDrop = D.drop ? boxTest(D.drop) : () => false, log = {};
        const [pE, pN] = D.pivot || D.hinge, a = rad(D.deg), ca = Math.cos(a), sa = Math.sin(a);
        const turnEN = (E, N) => [pE + (E - pE) * ca - (N - pN) * sa, pN + (E - pE) * sa + (N - pN) * ca];
        ENV.scene.updateMatrixWorld(true);
        ENV.scene.traverse((o) => {
          if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry?.attributes?.position) return;
          const g = o.geometry, pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count;
          if (!g.boundingBox) g.computeBoundingBox();
          const bb = g.boundingBox.clone().applyMatrix4(o.matrixWorld), [hE, hN] = D.hinge;
          if (bb.distanceToPoint(new THREE.Vector3(hE - 828000, (D.mpd[0] + D.mpd[1]) / 2, 841430 - hN)) > 2) return;
          if (!new THREE.Matrix3().setFromMatrix4(o.matrixWorld).equals(I3)) { problems.warn(`door_swings ${D.name}: ${o.name} is rotated or scaled: left as it is`); return; }
          const at = (i) => V.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          const turn = new Set(), keep = [], outside = new Set(); let dropped = 0;
          for (let t = 0; t + 2 < n; t += 3) {
            const tri = [0, 1, 2].map((k) => idx ? idx.getX(t + k) : t + k);
            if (tri.every((i) => inDrop(at(i)))) { dropped++; continue; }
            keep.push(...tri);
            if (tri.every((i) => inLeaf(at(i)))) tri.forEach((i) => turn.add(i)); else tri.forEach((i) => outside.add(i));
          }
          const shared = [...turn].filter((i) => outside.has(i));
          if (shared.length) { problems.warn(`door_swings ${D.name}: ${o.name}: ${shared.length} corners shared with triangles outside the leaf: not turned`); shared.forEach((i) => turn.delete(i)); }
          const nrm = g.attributes.normal, tan = g.attributes.tangent;
          for (const i of turn) {
            const p = at(i), [E, N] = turnEN(p.x + 828000, 841430 - p.z);
            p.x = E - 828000; p.z = 841430 - N; p.applyMatrix4(new THREE.Matrix4().copy(o.matrixWorld).invert());
            pos.setXYZ(i, p.x, p.y, p.z);
            for (const A of [nrm, tan]) if (A) { const x = A.getX(i), z = A.getZ(i); A.setX(i, x * ca + z * sa); A.setZ(i, -x * sa + z * ca); }   // (E, N) = (x, -z)
          }
          if (dropped) g.setIndex(keep);
          if (turn.size || dropped) { pos.needsUpdate = true; if (nrm) nrm.needsUpdate = true; if (tan) tan.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere(); log[o.name] = { turned: turn.size, dropped }; }
        });
        console.info(`door_swings ${D.name}:`, JSON.stringify(log));
        if (!Object.keys(log).length) problems.warn(`door_swings ${D.name}: no leaf found in its box`);
        (window.__doorSwings ||= {})[D.name] = log;
      }
    }
    // door_repaint (2026-12-04, the author, playing r11, of a green panel door close up: "the door colour texture"; note_by: claude;
    // runtime patch stl-door-paint): the bake ships the door paint as its own image material (x_img_srp_door_paint_green: a
    // CC0 peeling-paint photo graded green and tiled on world-scale UVs, read as a camouflage of streaks). Here its image is
    // the drawn aged enamel of tools/blender/stl_fix_door_paint_2026_12_04.py and each leaf (an island of its triangles)
    // takes the same door-space UVs as that script gives it: u across the leaf along the wall (its horizontal normal turned
    // east, or north), v up from its foot. { material, map, [box, roughness, metalness] } (box: see below). ?doorpaint=0 to
    // compare. The log: window.__doorRepaint
    if (sceneFile.door_repaint && params.get('doorpaint') !== '0') {
      for (const D of [].concat(sceneFile.door_repaint)) {
        const tex = new THREE.TextureLoader().load(new URL(D.map, ROOT).href);
        tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        const log = {}, V = new THREE.Vector3(), A = new THREE.Vector3(), Bv = new THREE.Vector3(), C = new THREE.Vector3();
        ENV.scene.updateMatrixWorld(true);
        // a leaf baked into an albedo-atlas group (2026-12-04, the final pass, note_by: claude: the lane-head house's blue steel
        // door, fac_door_13_16, in bk_stl_state_a_only): box: { hinge, tip, half_m, mpd, from } (the leaf where it stands, as
        // door_swings measures it, after door_swings has turned it): the triangles of a material matching `from` with all three
        // corners in the box are split off into a mesh of their own beside the group's (the same node extras, lightmap UVs and
        // light), its material a copy named D.material (roughness / metalness from D), so the image below goes on the leaf alone
        if (D.box) {
          const B = D.box, [hE, hN] = B.hinge, [tE, tN] = B.tip, L = Math.hypot(tE - hE, tN - hN), uE = (tE - hE) / L, uN = (tN - hN) / L, hw = B.half_m ?? 0.05;
          const inBox = (p) => { const dE = p.x + 828000 - hE, dN = 841430 - p.z - hN, al = dE * uE + dN * uN, ac = -dE * uN + dN * uE;
            return al >= -hw && al <= L + hw && Math.abs(ac) <= hw && p.y >= B.mpd[0] && p.y <= B.mpd[1]; };
          const P = new THREE.Vector3(), mid = new THREE.Vector3(hE - 828000, (B.mpd[0] + B.mpd[1]) / 2, 841430 - hN), found = [];
          ENV.scene.traverse((o) => {
            if (!o.isMesh || Array.isArray(o.material) || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry?.attributes?.position) return;
            if (B.from && !new RegExp(B.from).test(o.material?.name || '')) return;
            const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
            if (g.boundingBox.clone().applyMatrix4(o.matrixWorld).distanceToPoint(mid) > 2) return;
            found.push(o);
          });
          for (const o of found) {
            const g = o.geometry, pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, take = [], keep = [];
            for (let t = 0; t + 2 < n; t += 3) {
              const tri = [0, 1, 2].map((k) => idx ? idx.getX(t + k) : t + k);
              (tri.every((i) => inBox(P.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld))) ? take : keep).push(...tri);
            }
            if (!take.length) continue;
            const g2 = g.clone(); g2.setIndex(take); g.setIndex(keep); g.computeBoundingSphere(); g2.computeBoundingBox(); g2.computeBoundingSphere();
            const m2 = o.material.clone(); m2.name = D.material; delete m2.userData.rough_src;
            if (D.roughness != null) m2.roughness = D.roughness;
            if (D.metalness != null) m2.metalness = D.metalness;
            const o2 = new THREE.Mesh(g2, m2); o2.name = `${o.name}_${D.material}`; o2.userData = { ...(o.userData || {}) };
            o2.position.copy(o.position); o2.quaternion.copy(o.quaternion); o2.scale.copy(o.scale);
            (o.parent || ENV.scene).add(o2); o2.updateMatrixWorld(true);
            log[`split ${o.name}`] = take.length / 3;
          }
          if (!found.length) problems.warn(`door_repaint ${D.material}: no mesh near its box`);
        }
        ENV.scene.traverse((o) => {
          if (!o.isMesh || Array.isArray(o.material) || o.material?.name !== D.material || !o.geometry.attributes.uv) return;
          const g = o.geometry, pos = g.attributes.position, uv = g.attributes.uv, idx = g.index, nt = (idx ? idx.count : pos.count) / 3;
          const vi = (t, k) => idx ? idx.getX(3 * t + k) : 3 * t + k;
          const W = (i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          // islands: triangles joined by a shared corner (by place, to the mm: the export splits vertices at seams)
          const key = (i) => { const p = W(i); return `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)},${Math.round(p.z * 1000)}`; };
          const par = [...Array(nt).keys()], find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, seen = new Map();
          for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const kk = key(vi(t, k)); if (seen.has(kk)) par[find(t)] = find(seen.get(kk)); else seen.set(kk, t); }
          const isl = new Map(); for (let t = 0; t < nt; t++) { const r = find(t); if (!isl.has(r)) isl.set(r, []); isl.get(r).push(t); }
          // a door modelled in pieces (the facades' leaves: a leaf and four raised panels) is mapped as one: an island inside a
          // bigger one's box (6 cm slack) takes the bigger one's frame (as the script)
          const I = [...isl.values()].map((tris) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
            for (const t of tris) for (let k = 0; k < 3; k++) { const p = W(vi(t, k)); [p.x, p.y, p.z].forEach((c, j) => { lo[j] = Math.min(lo[j], c); hi[j] = Math.max(hi[j], c); }); }
            return { tris, lo, hi, vol: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) }; });
          const rootOf = (a) => { let b = a; for (const c of I) if (c.vol > b.vol && [0, 1, 2].every((j) => c.lo[j] - 0.06 <= a.lo[j] && a.hi[j] <= c.hi[j] + 0.06)) b = c; return b; };
          const frames = new Map();
          const frameOf = (R) => {
            if (frames.has(R)) return frames.get(R);
            let best = null;
            for (const t of R.tris) {
              A.copy(W(vi(t, 0))); Bv.copy(W(vi(t, 1))); C.copy(W(vi(t, 2)));
              const nn = Bv.clone().sub(A).cross(C.clone().sub(A)), area = nn.length() / 2; nn.normalize();
              const hE = nn.x, hN = -nn.z, hl = Math.hypot(hE, hN);   // (E, N) = (x, -z)
              if (hl > 0.5 && (!best || area > best.area)) best = { area, E: hE / hl, N: hN / hl };
            }
            let fr = null;
            if (best) {
              let { E: nE, N: nN } = best;
              if (nE < -1e-3 || (Math.abs(nE) <= 1e-3 && nN < 0)) { nE = -nE; nN = -nN; }   // one sign for either face (as the script)
              const tE = -nN, tN = nE, S = R.tris.flatMap((t) => [0, 1, 2].map((k) => { const p = W(vi(t, k)); return [(p.x + 828000) * tE + (841430 - p.z) * tN, p.y]; }));
              fr = { nE, nN, tE, tN, s0: Math.min(...S.map((q) => q[0])), s1: Math.max(...S.map((q) => q[0])), z0: Math.min(...S.map((q) => q[1])), z1: Math.max(...S.map((q) => q[1])) };
              if (fr.s1 - fr.s0 < 0.2 || fr.z1 - fr.z0 < 0.5) fr = null;
            }
            frames.set(R, fr); return fr;
          };
          let n = 0;
          for (const a of I) {
            const R = rootOf(a), fr = frameOf(R);
            if (!fr) continue;
            if (R === a) n++;
            for (const t of a.tris) {
              A.copy(W(vi(t, 0))); Bv.copy(W(vi(t, 1))); C.copy(W(vi(t, 2)));
              const nn = Bv.clone().sub(A).cross(C.clone().sub(A)).normalize(), back = nn.x * fr.nE + -nn.z * fr.nN < -0.5;   // the leaf's back mirrored (as the script)
              for (let k = 0; k < 3; k++) {
                const i = vi(t, k), p = W(i), u0 = THREE.MathUtils.clamp(((p.x + 828000) * fr.tE + (841430 - p.z) * fr.tN - fr.s0) / (fr.s1 - fr.s0), 0, 1);
                uv.setXY(i, back ? 1 - u0 : u0, 1 - THREE.MathUtils.clamp((p.y - fr.z0) / (fr.z1 - fr.z0), 0, 1));
              }
            }
          }
          uv.needsUpdate = true;
          o.material.map = tex; o.material.needsUpdate = true;
          log[o.name] = n;
        });
        console.info(`door_repaint ${D.material}:`, JSON.stringify(log));
        if (!Object.keys(log).length) problems.warn(`door_repaint: no mesh with ${D.material}`);
        (window.__doorRepaint ||= {})[D.material] = log;
      }
    }
    // wall_repaint (2026-12-04, the author, playing r11, of STL-Y1's west wall close up: "a blurry smear"; note_by: claude;
    // runtime patch stl-y1-wall-concrete): the bake drew the wall's colour into its group's 512 px atlas (7 cm a texel). Here
    // its material takes the drawn cast concrete of tools/blender/stl_fix_wall_handtrucks_2026_12_04.py (560 px/m), mapped as
    // that script maps it: u = (the point along the wall - s0) / tile_m[0]; v = depth below its slab's top / tile_m[1] on the
    // sides and ends (the coping, the drip and the tie rows level), the top face in the drawing's band from top_band_m. The
    // bake's box has its foot at the drawing's ground line (2.30 m down), so the damp foot lands on it. The baked light is
    // kept. { material, map, along: [E, N] unit, s0, tile_m: [u, v], top_band_m, foot_m }. ?wallpaint=0 to compare
    if (sceneFile.wall_repaint && params.get('wallpaint') !== '0') {
      for (const D of [].concat(sceneFile.wall_repaint)) {
        const tex = new THREE.TextureLoader().load(new URL(D.map, ROOT).href);
        tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.channel = 0;
        tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
        const [tE, tN] = D.along, cE = tN, cN = -tE, [TU, TV] = D.tile_m, log = {};
        const alongOf = (p) => (p.x + 828000) * tE + (841430 - p.z) * tN, acrossOf = (p) => (p.x + 828000) * cE + (841430 - p.z) * cN;
        ENV.scene.updateMatrixWorld(true);
        ENV.scene.traverse((o) => {
          if (!o.isMesh || Array.isArray(o.material) || o.material?.name !== D.material || !o.geometry.attributes.uv) return;
          const g = o.geometry, pos = g.attributes.position, uv = g.attributes.uv, idx = g.index, nt = (idx ? idx.count : pos.count) / 3;
          const vi = (t, k) => idx ? idx.getX(3 * t + k) : 3 * t + k;
          const W = (i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
          // the slabs: triangles joined by a shared corner (by place, to the mm)
          const key = (i) => { const p = W(i); return `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)},${Math.round(p.z * 1000)}`; };
          const par = [...Array(nt).keys()], find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; }, seen = new Map();
          for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) { const kk = key(vi(t, k)); if (seen.has(kk)) par[find(t)] = find(seen.get(kk)); else seen.set(kk, t); }
          const slab = new Map();
          for (let t = 0; t < nt; t++) { const r = find(t); const s = slab.get(r) || { top: -1e9, c0: 1e9 }; for (let k = 0; k < 3; k++) { const p = W(vi(t, k)); s.top = Math.max(s.top, p.y); s.c0 = Math.min(s.c0, acrossOf(p)); } slab.set(r, s); }
          const A = new THREE.Vector3(), Bv = new THREE.Vector3(), C = new THREE.Vector3();
          for (let t = 0; t < nt; t++) {
            const s = slab.get(find(t));
            A.copy(W(vi(t, 0))); Bv.copy(W(vi(t, 1))); C.copy(W(vi(t, 2)));
            const n = Bv.clone().sub(A).cross(C.clone().sub(A)).normalize(), nAl = Math.abs(n.x * tE - n.z * tN);
            for (let k = 0; k < 3; k++) {
              const i = vi(t, k), p = W(i), across = acrossOf(p) - s.c0;
              let u = (alongOf(p) - D.s0) / TU, v;
              if (n.y > 0.7) v = (D.top_band_m + across) / TV;                 // the coping's top
              else if (n.y < -0.7) v = (D.foot_m + 0.3) / TV;                  // the bottom (hidden)
              else { v = (s.top - p.y) / TV; if (nAl > 0.7) u += across / TU; }   // the sides; the ends run on across
              uv.setXY(i, u, v);
            }
          }
          uv.needsUpdate = true;
          o.material.map = tex; o.material.needsUpdate = true;
          log[o.name || o.parent?.name] = slab.size;
        });
        console.info(`wall_repaint ${D.material}:`, JSON.stringify(log));
        if (!Object.keys(log).length) problems.warn(`wall_repaint: no mesh with ${D.material} (a bake has replaced it: remove the yaml block)`);
        (window.__wallRepaint ||= {})[D.material] = log;
      }
    }
    const colFine = params.has('colcell') ? +params.get('colcell') : 0.5;   // (?colcell=0: one 2 m grid, as before: Quest r4)
    const col = new Collider(2, colFine); if (params.get('colfast') === '0') col.fast = false;   // (?colfast=0: no bounds reject, to compare: Quest r4)
    // pass_through (scene file; the author, 2026-11-16): where a baked mesh group's triangles are not collided, e.g. a door
    // leaf standing into a narrow doorway (plan boxes in the HIA frame), or (2026-11-24) Shek Tsai Leng's pots, laundry and
    // canopy tarp (EPSG:2326 boxes and polygons, small things). Drawn as before; walked past. game/src/passthrough.js
    const passRules = makePassRules(sceneFile.pass_through, { frame: sceneFile.atmosphere?.wall_floor?.frame, roots: [ENV.scene, ENVP?.scene] });
    col.passThrough?.(passRules);   // (an old cached collider.js has no passThrough: the scene still loads)
    if (passRules.stats.length) console.info('pass_through small things:', JSON.stringify(passRules.stats));
    // (Quest r5, 2026-12-01; note_by: claude) the hero plants (vertex-baked botaniq: their extras on the mesh or its node) are
    // walked through: the atmosphere marks them noCollide (atmosphere.js, baked 'vertex'), but only after this, so their leaves
    // stayed in the collision's grids, skipped by every query only after it had gathered them: in Shek Tsai Leng 97 meshes,
    // 468,000 of 2.17 million triangles, up to 17,000 in one 0.5 m cell by her door (the dogs' setup took 2.4 s of CPU, 14 s at
    // 6x). Left out here, as the atmosphere would: the same answers, fewer candidates. ?herocol=1: added, as before (to compare)
    const heroPlants = !!sceneFile.atmosphere && params.get('herocol') !== '1';
    const bakedHero = (o) => { const own = o.userData || {}, par = o.parent?.userData || {}; return ((own.baked || own.impostor) ? own : (par.baked || par.impostor) ? par : own).baked === 'vertex'; };
    const prepare = (root, c) => root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = !/terrain/.test(o.name); o.receiveShadow = true;
      for (const m of [].concat(o.material)) if (m && m.opacity < 1) { m.transparent = true; m.depthWrite = false; }
      if (!/^preview_(trees|plants)/.test(o.name) && !o.userData.noCollide && !(heroPlants && bakedHero(o))) c.add(o);   // trees, plants, impostor cards: seen, not walked into
    });
    // a thing the player can take (scene file items: <key>: { node }): its own node in the glb, not walked into (it goes
    // when taken, and the collision is built once)
    for (const it of Object.values(sceneFile.items || {})) if (it?.node) ENV.scene.getObjectByName(it.node)?.traverse((o) => { o.userData.noCollide = true; });
    prepare(ENV.scene, col);
    if (ENVP) {   // the present's model: hidden until its era, its own collision
      const colP = new Collider(2, colFine); if (params.get('colfast') === '0') colP.fast = false;
      prepare(ENVP.scene, colP);
      ENVP.scene.visible = false;
      scene.add(ENVP.scene);
      colP.build();
      walkerP = new Walker(colP, { r: PL0.radius_m ?? 0.22, eye: PL0.eye_m ?? 1.6, step: PL0.step_m ?? 0.3 });
      console.info(`present model: ${ENVP_URL}, collider ${colP.triangles} triangles`);
    }
    // a baked scene (Prompt F): its lightmaps, sky, fog, bloom, grade, sun shafts, dust and wind
    if (sceneFile.atmosphere) {
      if (params.get('imp') === '0') sceneFile.atmosphere.true_impostors = false;   // test: the fixed cards, as before 2026-11-13
      if (PREP.length) { LS.phase('Downloading the lightmaps'); await Promise.all(PREP); }   // started with the glb: usually done by now
      LS.phase('Setting up the light and the materials');
      atmo = await Atmosphere.create({ renderer, scene, camera, env: ENV, baseUrl: new URL(S.environment, ROOT), config: sceneFile.atmosphere,
        problems, sunLight: sun, hemiLight: hemi });
      // the near terrain is LandsD's low-resolution ground photo on an unlit material, so it never took the ground detail layer and
      // read as a flat olive sheet (2026-11-26, the author: "the ground is not detailed or realistic"): its fine structure is
      // added here, in world space, fading out with distance (scene file atmosphere.terrain_detail). Analogue; ?detail=0 to compare
      { const TD = sceneFile.atmosphere?.terrain_detail;
        if (TD && params.get('detail') !== '0') {
          const tl = new THREE.TextureLoader(), tex = tl.load(new URL(TD.detail, ROOT).href); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 8;
          ENV.scene.traverse((o) => { if (!o.isMesh || !new RegExp(TD.match).test(o.name)) return;
            const m = o.material; if (!m || m.isMeshBasicMaterial !== true) return;
            const prevOBC = m.onBeforeCompile, prevKey = m.customProgramCacheKey?.bind(m);   // (the atmosphere's own grade/lift patch stays)
            m.onBeforeCompile = (sh, rr) => {
              prevOBC?.call(m, sh, rr);
              sh.uniforms.uTdTex = { value: tex }; sh.uniforms.uTdTile = { value: TD.tile_m || 1.2 }; sh.uniforms.uTdAmp = { value: TD.amp ?? 1.0 };
              sh.uniforms.uTdNear = { value: TD.near_m ?? 2 }; sh.uniforms.uTdFar = { value: TD.far_m ?? 22 };
              sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTdW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTdW = (modelMatrix * vec4(position, 1.0)).xyz;');
              sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTdW; uniform sampler2D uTdTex; uniform float uTdTile, uTdAmp, uTdNear, uTdFar;')
                .replace(/#include <(opaque_fragment|output_fragment)>/, `{ float tdA = texture2D(uTdTex, vTdW.xz / uTdTile).r, tdB = texture2D(uTdTex, vTdW.xz / (uTdTile * 4.3) + 0.37).r, tdC = texture2D(uTdTex, vTdW.xz / (uTdTile * 0.31) + 0.11).r;
                    float tdK = 1.0 - smoothstep(uTdNear, uTdFar, distance(cameraPosition, vTdW));
                    outgoingLight *= max(0.25, 1.0 + uTdAmp * ((tdA - tdB) * 0.9 + (tdC - 0.5) * 0.5) * tdK); }
                  #include <$1>`);
            };
            m.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|terrain_detail`; m.needsUpdate = true; }); } }
      // ---- DETAIL NORMALS (2026-12-04, the author: "lets start with this for the desktop, and we can try VR after i make some
      // edits to improve the frame rate there") ---- millimetre relief per material family on the baked surfaces, in world space,
      // faded by distance (game/src/detailnormals.js; scene file atmosphere.detail_normals). Desktop only: skipped on the ?xr page
      // (the headset path, XR above). ?detail=0 or ?dn=0 to compare; ?dn=fam colours the families. note_by: claude
      if (sceneFile.atmosphere?.detail_normals && !XR && params.get('detail') !== '0' && params.get('dn') !== '0') {
        try {
          const dn = await applyDetailNormals({ root: ENV.scene, cfg: sceneFile.atmosphere.detail_normals, famBase: new URL(S.environment, ROOT),
            assetRoot: ROOT, sunTo: () => atmo.sunToward(), problems, debug: params.get('dn') === 'fam' });
          window.__detailN = dn; console.info('detail normals', dn.materials, 'materials', JSON.stringify(dn.groups), `${dn.ms} ms`);
        } catch (e) { problems?.warn?.(`detail normals: ${e.message || e}`); }
      }
      releasePrefetch();
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      console.info('atmosphere', atmo.counts, `${atmo.shafts.length} sun shafts`);
      // only what can be read twinkles (not reads_parked), and a read with if: only while it holds (2026-11-26: the fallen star
      // fruit twinkled over bare gravel when the tree was never planted, and after it was picked up)
      const clickableNow = () => Object.entries(sceneFile.reads || {}).filter(([, r]) => !r?.if || test(r.if, S.id, store)).map(([k]) => k);
      let clickKey = null;
      const syncClickable = () => { const n = clickableNow(), k = n.join('|'); if (k !== clickKey) { clickKey = k; atmo.setClickable(n); } };
      // a typed target more than 0.5 m from the model's marker moved the read: twinkle there (2026-11-27, the soy pair in the courtyard)
      atmo.sparkleAt = (n, o) => { const t = sceneFile.targets?.[n]; if (!t || !Number.isFinite(t.x)) return null;
        const w = o.getWorldPosition(new THREE.Vector3()); return Math.hypot(t.x - w.x, t.z - w.z) > 0.5 ? new THREE.Vector3(t.x, t.y ?? w.y, t.z) : null; };
      syncClickable();
      if (Object.values(sceneFile.reads || {}).some(r => r?.if)) store.onChange(syncClickable);
      if (ENVP) console.info('cloud shadows on the present model:', atmo.addCloudShadows(ENVP.scene), 'materials');   // unbaked: lit live
      if (ENVP) console.info('canopy shafts on the present model:', JSON.stringify(atmo.addShaftSource(ENVP.scene, 'present')));
      console.info('canopy shafts:', JSON.stringify(atmo.forestLog?.main));
      // graphics pass 2026-11-20: hero plants in the canopy's shade, soft foliage edges (Lady Ho Tung pages only)
      console.info('hero shade:', atmo.heroShade(ENV.scene), 'materials; foliage edges:', atmo.foliageEdges(ENV.scene) + (ENVP ? atmo.foliageEdges(ENVP.scene) : 0), 'materials');
    }
    // ground cover: grass (or flowers) as instanced cards, on the baked meshes named by grows_on; its mask, height and
    // shade come from the scene itself (groundMapsFromScene), over the walk area grown by the cover's radius
    const GCF = sceneFile.groundcover;
    if (GCF && XR) { GCF.radius_m = Math.min(GCF.radius_m ?? 22, +(params.get('xrcover') || 12)); GCF.spacing_m = Math.max(GCF.spacing_m ?? 0.2, 0.3); }   // the headset: ~1/10 of the cards
    if (GCF && atmo && params.get('cover') !== '0') {
      LS.phase('Growing the ground cover'); await ldYield();
      try {
        const t1 = performance.now();
        const R = GCF.radius_m ?? 22, A = sceneFile.bounds?.[S.epoch];
        let bnd = GCF.bounds_m;
        if (!bnd && A?.centre) {
          const cx = A.centre.E - 828000, cz = 841430 - A.centre.N, r = A.radii_m || {};
          bnd = [cx - (r.west ?? 30) - R, cz - (r.north ?? 30) - R, cx + (r.east ?? 30) + R, cz + (r.south ?? 30) + R];
        } else if (!bnd && A?.polygon) {
          const xs = A.polygon.map((p) => p[0] - 828000), zs = A.polygon.map((p) => 841430 - p[1]);
          bnd = [Math.min(...xs) - R, Math.min(...zs) - R, Math.max(...xs) + R, Math.max(...zs) + R];
        }
        if (!bnd) throw new Error(`no bounds_m and no walk area for ${S.epoch}`);
        const maps = groundMapsFromScene(renderer, ENV.scene, { bounds: bnd, res_m: GCF.res_m ?? 0.1,
          growsOn: new RegExp(GCF.grows_on || '^bk_lawn'), lmLog: atmo.lmLog, green: GCF.grows_green || 0, creep: params.get('creep') === '0' ? null : (GCF.creep || null) });   // ?creep=0: path edges cut clean (comparing)
        if (!maps.stats.grows_texels) throw new Error(`nothing in the scene matches grows_on ${GCF.grows_on}`);
        { const [W, H] = maps.stats.size; gcMask = { data: maps.mask.texture.image.data, W, H, b: bnd }; }   // kept for wildlife.js: no bird lands where grass cards grow
        const { set, grows_on, grows_green, zones, bounds_m, res_m, cover_map, creep, brush, impostor_shade: gcImpShade, canopy: gcCanopy, ...config } = GCF;   // (impostor_shade: false: the cards' shade keeps the scene's own pass below, 2026-12-03)
        const zone = zones ? zoneMapFromShapes({ bounds: bnd, res_m: zones.res_m ?? 0.25, zones }) : null;   // long / short grass
        // the cover map (2026-11-15): R where cover may grow, G long grass, over its extent in EPSG:2326 ([E0, N0, E1, N1])
        let cover = null;
        if (cover_map && params.get('covermap') !== '0') {
          const ct = await new THREE.TextureLoader().loadAsync(new URL(cover_map.url, ROOT).href);
          ct.flipY = false; ct.colorSpace = THREE.NoColorSpace; ct.minFilter = ct.magFilter = THREE.LinearFilter; ct.generateMipmaps = false;
          const [E0, N0, E1, N1] = cover_map.bounds_EN;
          cover = { texture: ct, bounds: [E0 - 828000, 841430 - N1, E1 - 828000, 841430 - N0] };
        }
        // BRUSHING THROUGH PLANTS (the author, 2026-11-28: "should there be rustlying when hit plants"; "grass keep round 1 ...
        // apply"; sound.js brush_*): scene file groundcover.brush names a sound for a zone of tall cover ({ long, wedelia }).
        // brushAt(x, z) reads the zone under a point from the maps the cards themselves are drawn with, kept on the CPU: the
        // grow mask (no cards, no sound: paths, paving, mown-out shapes), the present's zone map (R long, G wedelia; wedelia
        // first, as the cards), 1982's cover map (R cover grows, G long grass, B leaf litter). Short grass, leaf litter and
        // everything else: null. ?brush=0 leaves it out
        if (brush && params.get('brush') !== '0') {
          let cpx = null;
          if (cover) {
            const im = cover.texture.image, cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
            const g2 = cv.getContext('2d', { willReadFrequently: true }); g2.drawImage(im, 0, 0);
            cpx = { data: g2.getImageData(0, 0, im.width, im.height).data, W: im.width, H: im.height, b: cover.bounds };
          }
          const zpx = zone ? { data: zone.texture.image.data, W: zone.stats.size[0], H: zone.stats.size[1], b: bnd } : null;
          const px = (M, x, z, ch = 0, n = 4) => {
            const u = (x - M.b[0]) / (M.b[2] - M.b[0]), v = (z - M.b[1]) / (M.b[3] - M.b[1]);
            return u < 0 || u >= 1 || v < 0 || v >= 1 ? 0 : M.data[(Math.floor(v * M.H) * M.W + Math.floor(u * M.W)) * n + ch];
          };
          brushAt = (x, z) => {
            if (!gcMask || !px(gcMask, x, z, 0, 1)) return null;
            if (zpx && px(zpx, x, z, 1) > 127) return brush.wedelia || null;
            if (zpx && px(zpx, x, z, 0) > 127) return brush.long || null;
            if (cpx && px(cpx, x, z, 0) > 51 && px(cpx, x, z, 1) > 127 && px(cpx, x, z, 2) < 128) return brush.long || null;
            return null;
          };
          for (const slot of Object.values(brush)) if (!PLACEHOLDER_SLOTS.includes(slot) && !manifest?.entries?.some((e) => e.id === slot)) problems.warn(`groundcover brush: no sound called ${slot}`);
        }
        // the impostor plants' baked shade (scene file atmosphere.impostor_shade; 2026-11-19): the same top-down pass over
        // every baked surface (the plants stand in beds, not on the lawn), scaled to the lawn's open sun
        const IS = sceneFile.atmosphere?.impostor_shade;
        if (IS && IS.on !== false && gcImpShade !== false && params.get('impshade') !== '0') {
          ldSub('Shading the trees from the ground\'s light'); await ldYield();
          const sm = groundMapsFromScene(renderer, ENV.scene, { bounds: bnd, res_m: IS.res_m ?? 0.2, growsOn: /./, lmLog: atmo.lmLog, open: maps.stats.open_irradiance });
          console.info('impostor shade', JSON.stringify(atmo.setImpostorShade(sm.shade, IS)), JSON.stringify(sm.stats.size));
        }
        // the plants' crowns (scene file groundcover.canopy: { match, pad_m, min_h_m }, with groundcover.shade_floor_canopy; 2026-12-07):
        // under a shrub or tree the clumps take that floor, not shade_floor (groundcover.js canopyMapFromScene). ?canopy=0 compares
        const canopyMap = gcCanopy && params.get('canopy') !== '0' ? canopyMapFromScene(ENV.scene, { bounds: bnd, res_m: gcCanopy.res_m ?? 0.1,
          match: new RegExp(gcCanopy.match), pad_m: gcCanopy.pad_m ?? 0.3, min_h_m: gcCanopy.min_h_m ?? 0.6 }) : null;
        if (canopyMap) console.info('groundcover canopy', JSON.stringify(canopyMap.stats));
        gcover = await GroundCover.load(new URL(set, ROOT), { config, ...maps, zone, cover, canopy: canopyMap, shared: atmo.shared, problems });
        if (gcover.meta.epoch !== S.epoch) problems.warn(`groundcover ${gcover.meta.set}: rendered for ${gcover.meta.epoch}, the scene is ${S.epoch}`);
        scene.add(gcover.mesh);
        console.info('groundcover', gcover.meta.set, JSON.stringify(maps.stats), JSON.stringify(gcover.stats()), `${(performance.now() - t1).toFixed(0)} ms`);
      } catch (e) { problems.warn(`groundcover: ${e.message || e}`); }
    }
    // the impostor cards' baked shade in a scene WITHOUT ground cover (2026-11-29, Shek Tsai Leng; the author: the shrub cards
    // "need the darken fix as well", the trees "as close to the blender render as possible"; note_by: claude): the same top-down
    // pass over every baked surface as above, over the walk area grown by radius_m, so a card under the canopy takes the baked
    // shade of the ground under it (the cards are rendered in open sun and sky). Scene file atmosphere.impostor_shade
    // { res_m, radius_m, off_m, floor }. ?impshade=0 to compare
    const IS0 = sceneFile.atmosphere?.impostor_shade;
    if ((!GCF || GCF.impostor_shade === false) && IS0 && IS0.on !== false && atmo && params.get('impshade') !== '0') {
      try {
        const t2 = performance.now(), R = IS0.radius_m ?? 12, A = sceneFile.bounds?.[S.epoch];
        let bnd = IS0.bounds_m;
        if (!bnd && A?.centre) {
          const cx = A.centre.E - 828000, cz = 841430 - A.centre.N, r = A.radii_m || {};
          bnd = [cx - (r.west ?? 30) - R, cz - (r.north ?? 30) - R, cx + (r.east ?? 30) + R, cz + (r.south ?? 30) + R];
        } else if (!bnd && A?.polygon) {
          const xs = A.polygon.map((p) => p[0] - 828000), zs = A.polygon.map((p) => 841430 - p[1]);
          bnd = [Math.min(...xs) - R, Math.min(...zs) - R, Math.max(...xs) + R, Math.max(...zs) + R];
        }
        if (!bnd) throw new Error(`no bounds_m and no walk area for ${S.epoch}`);
        // (Quest r5, 2026-12-01; note_by: claude) this pass is the scene's first draw, so it also sends every mesh to the graphics
        // card: in Shek Tsai Leng ~1.1 s of its 1.25 s on this Mac (without it the first frame grew by as much: measured with
        // tools/load_profile.py, ?impshade=0), ~7.5 s at 6x CPU. The stage says so, so the long wait reads as what it is
        ldSub('Sending the scene to the graphics card, shading the trees'); await ldYield();
        const sm = groundMapsFromScene(renderer, ENV.scene, { bounds: bnd, res_m: IS0.res_m ?? 0.25, growsOn: /./, lmLog: atmo.lmLog, openPercentile: IS0.open_percentile ?? 0.9 });
        console.info('impostor shade', JSON.stringify(atmo.setImpostorShade(sm.shade, IS0)), JSON.stringify(sm.stats), `${(performance.now() - t2).toFixed(0)} ms`);
      } catch (e) { problems.warn(`impostor_shade: ${e.message || e}`); }
    }
    // (r27, 2026-12-08; note_by: claude) ON HEADSET PAGES, the decoded copies of what the shading passes above have just sent to the
    // graphics card are released now, not after the first frame: the emulator's measure put this page's process memory at its
    // peak a little later, while the people and the dogs load (STL: ~3.4 GB on this Mac). Nothing reads those pixels again (the
    // reads, hero luma and the atlas cut-outs, are made at the materials' setup, before). As texlife's own release, a texture
    // changed after this is refused, not uploaded from a stub (the counts: texlife refused / late). ?xrorder=old: as r25
    if (XR && TEXLIFE && !params.has('xrfull') && params.get('xrorder') !== 'old') { try { const r = releaseUploaded(renderer); LD.earlyRelease = r; console.info('texlife: released after the shading passes', JSON.stringify(r)); } catch (e) { console.warn('texlife:', e); } }
    LS.phase('Building the walkable ground'); await ldYield();
    const t0 = performance.now();
    col.build();
    ldSub('Building the walkable ground: done (' + col.triangles + ' triangles, ' + Math.round(performance.now() - t0) + ' ms)'); await ldYield();
    walker = walker82 = new Walker(col, { r: PL0.radius_m ?? 0.22, eye: PL0.eye_m ?? 1.6, step: PL0.step_m ?? 0.3 });
    atmo?.setCollider?.(col);   // the exposure meter's rays (2026-11-15)
    if (atmo && sceneFile.wall_feet && params.get('wallfeet') !== '0') { const wf = addWallFeet(ENV.scene, sceneFile.wall_feet, col); window.__wallFeetLog = wf.log; delete wf.log; console.info('wall feet:', JSON.stringify(wf)); }   // (2026-12-09)
    if (atmo && sceneFile.ground_skirts && params.get('skirts') !== '0') { ldSub('Laying the ground\'s edges'); await ldYield(); console.info('ground skirts:', JSON.stringify(addGroundSkirts(ENV.scene, sceneFile.ground_skirts, col))); ldSub('Placing the people'); await ldYield(); }
    if (atmo && sceneFile.foot_skirts && params.get('footskirts') !== '0') console.info('foot skirts:', JSON.stringify(addFootSkirts(ENV.scene, sceneFile.foot_skirts)));   // the plinths' aprons (Quest r5)
    console.info(`collider: ${col.triangles} triangles, ${(performance.now() - t0).toFixed(0)} ms`);
    // a ground skirt from near the terrain's cut edge to the horizon, at the edge's mean height, under the haze
    ldSub('Drawing the horizon'); await ldYield();
    const ter = ENV.scene.getObjectByName('preview_terrain') || ENV.scene.getObjectByName('bk_terrain_far');
    const ex = ENV.scene.userData || {};
    const cx = (ex.centre_E ?? 828250) - 828000, cz = 841430 - (ex.centre_N ?? 840355);   // the export's centre
    if (ter) {
      const pa = ter.geometry.attributes.position, v = new THREE.Vector3();
      let sum = 0, n = 0, far = 0;
      for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(ter.matrixWorld); far = Math.max(far, Math.hypot(v.x - cx, v.z - cz)); }
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(ter.matrixWorld);
        if (Math.hypot(v.x - cx, v.z - cz) > far - 12) { sum += v.y; n++; }
      }
      const skirt = new THREE.Mesh(new THREE.RingGeometry(far - 14, 4000, 96, 1), atmo
        ? new THREE.MeshBasicMaterial({ color: atmo.fogColour.clone().multiplyScalar(0.55) })
        : new THREE.MeshStandardMaterial({ color: 0x8f7f60, roughness: 1 }));
      skirt.rotation.x = -Math.PI / 2;
      skirt.position.set(cx, (n ? sum / n : 14) - 0.6, cz);
      skirt.receiveShadow = true;
      skirt.name = 'horizon_skirt';
      scene.add(skirt);
    }
  }

  const tex = (() => {   // paving: a grid with speckle, so walking reads
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = '#bbb'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2500; i++) { const v = 150 + Math.random() * 80 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    g.strokeStyle = 'rgba(60,60,60,.55)'; g.lineWidth = 3;
    for (let i = 0; i <= 256; i += 128) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(15, 15); t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  })();
  const groundMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  const plain = new THREE.Group();   // the test space's own geometry; hidden when a real scene is loaded
  plain.visible = !ENV;
  scene.add(plain);
  plain.add(ground);

  // footstep surfaces: the scene file's zones (a grass patch is drawn for the test)
  const SURF = sceneFile.surfaces || { default: 'paving', zones: [] };
  const surfaceAt = (p) => {
    if (walker) {   // a real scene: by the name of the mesh underfoot (scene file surfaces: by_mesh)
      const nm = walker.floorAt(p.x, p.y - walker.eye, p.z)?.mesh?.name || '';
      return (SURF.by_mesh || []).find(r => new RegExp(r.match, 'i').test(nm))?.surface || SURF.default || 'paving';
    }
    return (SURF.zones || []).find(z => p.x >= z.x[0] && p.x <= z.x[1] && p.z >= z.z[0] && p.z <= z.z[1])?.surface || SURF.default || 'paving';
  };
  const grassMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  for (const z of (SURF.zones || []).filter(z => z.surface === 'grass')) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(z.x[1] - z.x[0], z.z[1] - z.z[0]), grassMat);
    m.rotation.x = -Math.PI / 2; m.position.set((z.x[0] + z.x[1]) / 2, 0.01, (z.z[0] + z.z[1]) / 2); m.receiveShadow = true;
    plain.add(m);
  }
  const FS = style.footsteps || {};
  let villagerStep = null;   // (f, pos) -> true when a walking villager's step was placed (set with the scene's sound, below)

  const wallMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
  const box = (w, h, d, x, y, z, mat = wallMat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; plain.add(m); return m;
  };
  const DOOR_W = 1.4, DOOR_H = 2.2, WALL_Z = sceneFile.markers.door_exit.z;
  box(9 - DOOR_W / 2, 3, 0.25, -(9 + DOOR_W / 2) / 2, 1.5, WALL_Z);
  box(9 - DOOR_W / 2, 3, 0.25, (9 + DOOR_W / 2) / 2, 1.5, WALL_Z);
  box(DOOR_W, 3 - DOOR_H, 0.25, 0, DOOR_H + (3 - DOOR_H) / 2, WALL_Z);
  for (const [w, d, x, z] of [[18, 0.2, 0, 9], [0.2, 23, -9, -2.5], [0.2, 23, 9, -2.5]]) box(w, 0.5, d, x, 0.25, z);
  box(1.6, 0.45, 0.45, -3.2, 0.225, 1.3);   // a bench, for scale
  const doorMat = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-DOOR_W / 2, 0, WALL_Z);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W, DOOR_H, 0.06), doorMat);
  doorPanel.position.set(DOOR_W / 2, DOOR_H / 2, 0); doorPanel.castShadow = true;
  doorPivot.add(doorPanel); plain.add(doorPivot);
  const lampT = sceneFile.targets?.lamp || { x: 99, y: 2.6, z: 99 };   // the test's lamp (absent in the preview)
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, lampT.y, 12), new THREE.MeshStandardMaterial({ color: 0x2c2a27, roughness: 0.6 }));
  pole.position.set(lampT.x, lampT.y / 2, lampT.z); pole.castShadow = true; plain.add(pole);
  const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.28), new THREE.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffd58a, emissiveIntensity: 1.2 }));
  lantern.position.set(lampT.x, lampT.y + 0.1, lampT.z); plain.add(lantern);

  // ---------- villagers (placeholder figures) ----------
  const markerPos = (m) => new THREE.Vector3(m.x, m.y ?? 0, m.z);
  // a way round from a to b (floor points, Vector3) on the player's own collision, for a person walking between markers (2026-12-03,
  // the author: the Shek Tsai Leng resident "jumps into the wall": her goodbye walk went straight from her emptied-state spot to the
  // passage, through the house front). [] when the straight line is clear (a knee-high ray), else the turning points of a 0.3 m
  // search (reachable()'s, below), string-pulled so she walks straight lines between them; null when no way is found (straight
  // then, as before: the road beyond the walk area). note_by: claude
  // (r35, 2026-12-09; note_by: claude) the search is a generator (waySearch: it yields every 64 nodes, its answer the generator's
  // return value), so it can be run at once (wayAround: as before, the same node cap and time budget) or a slice a frame
  // (walkJobs, below): the r34 Quest run's 4.2 s stall at the emptying was 2.85 s of the resident's walk planned at once
  // a straight stretch is clear when the BODY fits along it, not a thin line (2026-12-09, the author: "at empty scene, the resident
  // leaves and still walks through an object near the corner house"; note_by: claude): the string-pulled way was tested by one ray
  // at 0.45 m, so it shaved corners and props by up to her half-width. Now rays at her middle and 0.24 m to either side, at knee
  // and hip height (0.3, 0.9 m), from the start to the end. ?waywide=0: the one ray (to compare). (r35) one test for the search,
  // the shipped plans' check (shippedWalk) and the plans' making (walkPlanMake)
  const WAY_WIDE = params.get('waywide') === '0' ? [[0, 0.45]] : [[0, 0.3], [0, 0.9], [0.24, 0.3], [-0.24, 0.3], [0.24, 0.9], [-0.24, 0.9]];
  // slope: the rays follow the line from feet to feet (a level ray at knee height meets ground rising 0.3 m along the leg, as her
  // first leg out does: bk_terrain_near at ~10 m, 2026-12-09), in the search, the shipped plans' check and their record
  const wideClear = (p, q, slope = false) => {
    const d = new THREE.Vector3(q.x - p.x, slope ? q.y - p.y : 0, q.z - p.z), L = d.length(); if (L < 0.05) return true;
    d.divideScalar(L); const hz = Math.hypot(d.x, d.z) || 1, sx = -d.z / hz, sz = d.x / hz;
    for (const [s, h] of WAY_WIDE) if (walker.col.raycast(new THREE.Vector3(p.x + sx * s, p.y + h, p.z + sz * s), d, L)) return false;
    return true;
  };
  const wayAround = (a, b, max = 2500, budgetMs = 40) => {
    const it = waySearch(a, b, max), t0 = performance.now();
    for (;;) { const r = it.next(); if (r.done) return r.value; if (performance.now() - t0 > budgetMs) return null; }
  };
  function* waySearch(a, b, max = 2500) {
    if (!walker) return null;
    wayWhy = null;
    // (the body-width test, above, along the ground's slope: level rays met the rising lane and the road as walls, and the line up
    // the road was straightened past the parked taxi's corner, 0.23 m from her middle. ?wayslope=0: level rays, as the play-fix)
    const WAY_NEAR = params.get('waywide') !== '0', SLOPE = params.get('wayslope') !== '0', clear = (p, q) => wideClear(p, q, SLOPE);
    if (clear(a, b)) { wayWhy = 'clear'; return []; }
    if (Math.hypot(b.x - a.x, b.z - a.z) > 40) { wayWhy = 'long'; return null; }   // (a long leg: straight, as before)
    // the key map's own way-finder first (2026-12-09; note_by: claude): its grid keeps a body's width off every wall and its line is
    // walked on the real collision before it is given (navroute.js), in ~20 ms; the search below had 600 ms for her walk out's first
    // leg and gave up 7 m short (1,088 nodes), so the leg was walked straight through the corner house. Its own instance (walkNav),
    // not the key map's, with no walk area (people may walk where the player may not). ?waynav=0: the search below alone
    if (walkNav && params.get('waynav') !== '0') {
      // (r35) in slices too: the nav's own search run 1.5 ms at a time here, a yield between (its own pump is window's animation
      // frame, which does not run while a headset presents); at once it was one 36 ms step on this Mac (a stale plan's search)
      let r; const J = walkNav._begin([a.x, a.z], [[b.x, b.z]], { feet: a.y });
      if (J) { let out; J.resolve = (v) => { out = v; }; walkNav.job = J; walkNav.lastResult = null;
        for (let n = 0; out === undefined && walkNav.job; n++) { walkNav._run(1.5); if (out === undefined) yield -1 - n; }
        r = out || null; }
      if (r?.ok && r.pts?.length > 1) {
        let y = a.y; const raw = r.pts.slice(1, -1).map(([x, z]) => { const f = walker.floorAt(x, y + 0.6, z); if (f) y = f.y; return new THREE.Vector3(x, y, z); });
        raw.push(b.clone());
        const out = []; let last = a;
        for (let i = 0; i < raw.length; i++) if (!clear(last, raw[i]) && i > 0) { out.push(raw[i - 1]); last = raw[i - 1]; }
        wayWhy = `nav ${r.pts.length} -> ${out.length}`; return out;
      }
    }
    const key = (p) => `${Math.round(p.x / 0.3)},${Math.round(p.z / 0.3)}`;
    const f0 = walker.floorAt(a.x, a.y + 0.6, a.z); if (!f0) { wayWhy = 'no floor'; return null; }
    // A* on the 0.3 m lattice (a binary heap on f = g + the straight distance left), capped in nodes and time
    const h = (p) => Math.hypot(p.x - b.x, p.z - b.z);
    const start = new THREE.Vector3(a.x, f0.y + PL.eye_m, a.z); start.g = 0; start.f = h(start);
    const heap = [start], from = new Map(), best = new Map([[key(start), 0]]);
    const push = (n) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j].f <= heap[i].f) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l].f < heap[m].f) m = l; if (r < heap.length && heap[r].f < heap[m].f) m = r; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; } } return top; };
    const build = (p) => {
      const raw = []; for (let c = p; c; c = from.get(c)) raw.push(new THREE.Vector3(c.x, c.y - PL.eye_m, c.z));
      raw.reverse(); raw.push(b.clone());
      const out = []; let last = a;
      for (let i = 1; i < raw.length; i++) if (!clear(last, raw[i])) { out.push(raw[i - 1]); last = raw[i - 1]; }
      return out;
    };
    // a goal the lattice cannot reach within 0.6 m (a marker by a wall: her walk out's path_movers_007, 2026-12-09) gave null, and
    // the leg was walked straight through the corner house: the nearest node reached, if within 1.5 m of it, ends the way instead
    let near = start;
    for (let n = 0; heap.length && n < max; n++) {
      if ((n & 63) === 63) yield n;   // (r35: a slice's end; the caller keeps the time, wayAround or walkPlanTick)
      const p = pop();
      if (h(p) < h(near)) near = p;
      if (h(p) < 0.6) { wayWhy = `found ${n}`; return build(p); }
      for (let k = 0; k < 8; k++) {
        const t = p.clone(); t.x += Math.sin(k * 0.785) * 0.3; t.z += Math.cos(k * 0.785) * 0.3;
        collideSim(t, p.clone());
        const step = t.distanceTo(p); if (step < 0.1) continue;
        const kk = key(t), g = p.g + step; if (best.has(kk) && best.get(kk) <= g) continue;
        best.set(kk, g); t.g = g; t.f = g + h(t); from.set(t, p); push(t);
      }
    }
    wayWhy = `exhausted near ${h(near).toFixed(2)}`;
    return h(near) < 1.5 && WAY_NEAR ? build(near) : null;
  }
  let wayWhy = null;   // (the last way's outcome: __test.wayAround)
  // a walk_to list planned once (the legs with their ways round), kept by start and list: planned ahead under the emptying's fade
  // (runState: the kept people's walk_to cues), so the goodbye itself costs nothing; on the spot (a short budget) otherwise
  const walkPlans = new Map();
  let walkNav = null;   // the people's way-finder (wayAround; a NavRoute, made with the key map's below)
  let pendingWalkPlans = null;   // (a page loaded in a state with kept people: planned once play begins, when the collision is ready)
  const walkKey = (from, list) => `${from.x.toFixed(1)},${from.z.toFixed(1)}|${list.join(',')}`;
  const walkPts = (list) => list.filter((x) => !x.startsWith('!')).map((n) => sceneFile.markers[n] || (console.warn(`walk_to: no marker ${n}`), null)).filter(Boolean);
  // (r35) SHIPPED PLANS (scene file walk_plans: the file tools/make_walk_plans.py writes, beside the scene file): each list's legs
  // as the search finds them with no time budget, on the collision of the state it is walked in, so a device's speed no longer
  // decides her way (r34 planned it against the clock: a slower headset could give up on a leg a faster one found). A plan is
  // taken only when (1) its fingerprint matches this page (WALK_PLANNER, the list's marker positions, the collision's triangle
  // count: walkPrint) and (2) each turning point is still in clear sight of the next for her whole body (wideClear, the search's
  // own test) on this page's collision. A refused plan is said in the log (walkWarn: the console, the headset's log, __test) and
  // searched again a slice a frame (walkJobs); she waits where she stands until it is done. NOTHING here searches at once: the
  // r34 Quest run's 4.2 s stall at the emptying was 2.85 s of her walk planned in one frame. Ways that found none (the road
  // beyond the walk area) stay straight, as the search gives them
  const WALK_PLANNER = 'r35 wide6 nav0.3 slope';   // (bump when waySearch, wideClear or walkNav's rules change: older plans are then refused)
  const walkPrint = (list) => ({ planner: WALK_PLANNER, tris: walker?.col?.triangles ?? null,
    markers: walkPts(list).map((m) => markerPos(m).toArray().map((x) => +x.toFixed(2)).join(',')).join(' ') });
  const walkWarn = (k, msg) => { console.warn(`walk plan: ${msg}`); try { XR?.log?.add('walk-plan', msg); } catch (e) { /* the log is optional */ } WALKPLAN_LOG.push({ k, warn: msg }); };
  const shippedWalk = (k, list, quiet = false) => {
    const P = WALKPLANS?.plans?.[k]; if (!P || !walker) return null;
    if (list) { const fp = walkPrint(list), was = P.print || {};
      const bad = ['planner', 'markers', 'tris'].filter((x) => String(was[x]) !== String(fp[x]));
      if (bad.length) { if (!quiet) walkWarn(k, `shipped plan refused, stale (${bad.join(', ')} differ: made ${bad.map((x) => was[x]).join(' / ')}, page ${bad.map((x) => fp[x]).join(' / ')}); searched a slice a frame`); return null; } }
    const pts = P.legs.map((v) => new THREE.Vector3(v[0], v[1], v[2]));
    let at = new THREE.Vector3(P.from[0], P.from[1], P.from[2]);
    for (let i = 0; i < pts.length; i++) { if (P.clear?.[i] && !wideClear(at, pts[i], true)) { if (!quiet) walkWarn(k, `shipped plan refused, leg ${i} blocked on this page's collision; searched a slice a frame`); return null; } at = pts[i]; }
    if (!quiet) WALKPLAN_LOG.push({ k, held: true }); return pts;
  };
  // the legs of a walk_to list from here: planned already, or the shipped plan if it holds; otherwise null and a job is queued (first
  // in line) for walkPlanTick: the caller waits for walkPlans.get(k) (walkTo: walkPending)
  const planWalk = (from, list) => {
    const k = walkKey(from, list);
    if (walkPlans.has(k)) return walkPlans.get(k);
    const shipped = shippedWalk(k, list); if (shipped) { walkPlans.set(k, shipped); return shipped; }
    const job = walkJobs.find((j) => j.k === k);
    if (job) { walkJobs.splice(walkJobs.indexOf(job), 1); walkJobs.unshift(job); job.wanted = performance.now(); }
    else { walkJobs.unshift({ k, it: walkJob(from, list), ms: 0, frames: 0, wanted: performance.now() }); if (!WALKPLANS?.plans?.[k]) walkWarn(k, 'no shipped plan; searched a slice a frame'); }
    return null;
  };
  // a list with no shipped plan that holds: searched a slice a frame (walkPlanTick, from the loop; 2 ms in a headset, 4 ms otherwise,
  // twice that while someone waits for it), the plan ahead's node cap, no clock: done when done (her first leg's nav route is one
  // ~20 ms step; the lattice search, if the route fails, 64 nodes a step)
  const walkJobs = [];
  // (r35) walkNav's grid is filled as it is asked and kept (navroute.js _grid); the state's collision changes under it (props
  // switched off, sealed doors): a job asks it afresh (as the key map's nav, touched on every store change). Found 2026-12-09:
  // a search at the swap kept the populated state's nodes, and her emptied walk cut the corner house's diagonal
  function* walkJob(from, list) {
    walkNav?.touch();
    const legs = []; let at = from.clone();
    for (const m of walkPts(list)) { const to = markerPos(m), via = (yield* waySearch(at, to, 20000)) || []; yield 0; for (const v of via) legs.push(v); legs.push(to); at = to; }
    return legs;
  }
  const walkPlanTick = (ms) => {
    const t0 = performance.now();
    const j = walkJobs[0]; if (!j.wanted && j.after && performance.now() < j.after) return;   // (a plan ahead waits for the state to stand)
    j.frames++; if (j.wanted) ms *= 2;
    for (;;) {
      const r = j.it.next(), t = performance.now();
      j.slowest = Math.max(j.slowest || 0, t - (j.last || t0)); j.last = t;
      if (r.done) { walkJobs.shift(); if (!walkPlans.has(j.k)) walkPlans.set(j.k, r.value); j.ms += t - t0; WALKPLAN_LOG.push({ k: j.k, sliced_ms: Math.round(j.ms), frames: j.frames, slowest_step_ms: Math.round(j.slowest), waited_ms: j.wanted ? Math.round(t - j.wanted) : 0 }); j.last = 0; return; }
      if (t - t0 >= ms) { j.ms += t - t0; j.last = 0; return; }
    }
  };
  const planAheadWalks = (ids) => {   // every walk_to list of these people's lines, from where they stand now: shipped, or a job
    for (const id of ids) { const f = figures[id], def = cast[id]; if (!f || !def) continue;
      for (const b of Object.values(def.boxes || {})) for (const l of [].concat(b?.lines || [])) for (const c of [].concat(l?.cue || [])) { const w = c?.event?.walk_to;
        if (!w || !String(w).includes(',')) continue;
        const list = String(w).split(',').map((x) => x.trim()).filter(Boolean), from = f.group.position.clone(), k = walkKey(from, list);
        if (walkPlans.has(k) || walkJobs.some((j) => j.k === k)) continue;
        // a shipped plan is checked when she sets off (planWalk), not here: in the swap's own frame the state's collision is
        // still settling (emulated: the first leg's sight blocked at the swap, clear once the state stands)
        // (its fingerprint is checked now: a stale file is said at once and searched a slice a frame from here)
        if (WALKPLANS?.plans?.[k]) { const fp = walkPrint(list), was = WALKPLANS.plans[k].print || {};
          if (['planner', 'markers', 'tris'].every((x) => String(was[x]) === String(fp[x]))) { WALKPLAN_LOG.push({ k, shipped: true }); continue; }
          walkWarn(k, 'shipped plan stale at the plan ahead (fingerprint); searched a slice a frame'); }
        else if (sceneFile.walk_plans) walkWarn(k, WALKPLANS ? 'no shipped plan for this walk; searched a slice a frame' : `walk_plans ${sceneFile.walk_plans} not loaded; searched a slice a frame`);
        walkJobs.push({ k, it: walkJob(from, list), ms: 0, frames: 0, after: performance.now() + 2500 }); } }   // (after: the swap's collision settled)
  };
  const faceYaw = (deg) => Math.PI - rad(deg);   // figure's front is local +z; compass 0 = north = -z

  // the speed (m/s) at which a walk clip's planted feet keep still: as mannequin.js stride(), on a copy of the model's bones alone (no
  // meshes; the clip's tracks find them by name): each foot's travel along the body's forward (+z) relative to the hips, from its
  // furthest forward to its furthest back, twice a cycle, over the clip's duration. Cached by clip and model scale
  const CARRY_ON_WALK = new Map(), UPPER = /^mixamorig(Spine|Neck|Head|LeftShoulder|RightShoulder|LeftArm|RightArm|LeftForeArm|RightForeArm|LeftHand|RightHand)/;
  const carryOnWalk = (walk, carry) => {
    const key = walk.uuid + '|' + carry.uuid;
    if (CARRY_ON_WALK.has(key)) return CARRY_ON_WALK.get(key);
    const k = walk.duration / carry.duration, up = new Set();
    const tracks = carry.tracks.filter((t) => UPPER.test(t.name)).map((t) => { up.add(t.name); const c = t.clone(); for (let i = 0; i < c.times.length; i++) c.times[i] *= k; return c; });
    for (const t of walk.tracks) if (!up.has(t.name)) tracks.push(t.clone());
    const clip = new THREE.AnimationClip('carry_walk', walk.duration, tracks);
    clip.userData = { carryOnWalk: true, from: [walk.name, carry.name] };
    CARRY_ON_WALK.set(key, clip); return clip;
  };
  const STRIDES = new Map();
  const clipStride = (model, clip) => {
    if (!clip || !model) return null;
    const key = clip.uuid + '|' + model.scale.x.toFixed(3);
    if (STRIDES.has(key)) return STRIDES.get(key);
    const copy = (o) => { const c = new THREE.Object3D(); c.name = o.name; c.position.copy(o.position); c.quaternion.copy(o.quaternion); c.scale.copy(o.scale); for (const k of o.children) if (!k.isMesh && !k.isLight && !k.isCamera) c.add(copy(k)); return c; };
    const root = copy(model);
    const hips = root.getObjectByName('mixamorigHips'), feet = ['mixamorigLeftFoot', 'mixamorigRightFoot'].map((n) => root.getObjectByName(n));
    let v = null;
    if (hips && feet.every(Boolean)) {
      const mx = new THREE.AnimationMixer(root); mx.clipAction(clip).play();
      const range = feet.map(() => [Infinity, -Infinity]), p = new THREE.Vector3(), h = new THREE.Vector3();
      for (let i = 0; i < 60; i++) {
        mx.setTime(clip.duration * i / 60); root.updateMatrixWorld(true); hips.getWorldPosition(h);
        feet.forEach((f, k) => { const z = f.getWorldPosition(p).z - h.z; range[k][0] = Math.min(range[k][0], z); range[k][1] = Math.max(range[k][1], z); });
      }
      mx.stopAllAction(); mx.uncacheRoot(root);
      const sweep = (range[0][1] - range[0][0] + range[1][1] - range[1][0]) / 2;
      v = sweep > 0.05 ? sweep * 2 / clip.duration : null;
    }
    STRIDES.set(key, v); return v;
  };
  const LOOK_V = new THREE.Vector3(), LOOK_Q1 = new THREE.Quaternion(), LOOK_Q2 = new THREE.Quaternion(), LOOK_Q3 = new THREE.Quaternion();
  class Figure {
    constructor(def) {
      this.def = def;
      const g = this.group = new THREE.Group();
      const spot = sceneFile.markers[def.character.spot] || { x: 0, z: 0, face: 180 };
      // stand_ins (scene file, 2026-11-25): a person with no model of their own yet, drawn as a neutral grey placeholder
      // (never another character's model); { pose: sit } seats it where the marker has no pose of its own
      this.standIn = sceneFile.stand_ins?.[def.id] || null;
      this.seated = spot.extras?.pose === 'sit' || this.standIn?.pose === 'sit';
      this.lift = this.seated ? -0.38 : 0;   // a seat (marker extras pose: sit): the placeholder sits down
      this.cloth = new THREE.MeshStandardMaterial({ roughness: 0.85 });
      const skin = new THREE.MeshStandardMaterial({ color: sceneFile.stand_ins?.[def.id] ? 0x8c8c8c : 0xb08a6a, roughness: 0.7 });
      this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.9, 6, 16), this.cloth);
      this.body.position.y = 0.67 + this.lift;
      this.head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 16), skin);
      this.head.position.y = 1.52 + this.lift;
      const nose = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.06), skin);
      nose.position.set(0, 0, 0.13); this.head.add(nose);
      const arm = (x) => {
        const pivot = new THREE.Group(); pivot.position.set(x, 1.28 + this.lift, 0);
        const geo = new THREE.CapsuleGeometry(0.05, 0.48, 4, 10); geo.translate(0, -0.3, 0);
        const m = new THREE.Mesh(geo, this.cloth); m.castShadow = true; pivot.add(m); g.add(pivot); return pivot;
      };
      this.armR = arm(-0.29); this.armL = arm(0.29);
      for (const m of [this.body, this.head]) { m.castShadow = true; g.add(m); }
      g.position.copy(markerPos(spot));
      this.yaw = this.wantYaw = faceYaw(spot.face);
      g.rotation.y = this.yaw;
      this.t = Math.random() * 10;
      this.anim = null;
      this.walk = null;
      scene.add(g);
      // a deferred person (scene file deferred_cast, 2026-11-26): the placeholder is hidden and the model not fetched until
      // startDeferred() (after the first frame, under the entrance film; or up front when no film hides it)
      if (def.character.model && !this.standIn && DEFER.has(def.id)) { this.pending = true; this.deferModel = def.character.model; g.visible = false; }
      else if (def.character.model && !this.standIn) this.loadModel(def.character.model);
      else if (this.standIn && sceneFile.stand_in_rigs && this.standIn.rig !== 'none') {   // the grey mannequin (scene file stand_in_rigs, 2026-11-25)
        const rig = sceneFile.stand_in_rigs[this.standIn.rig || (this.seated ? 'seated' : 'adult')];
        if (rig) this.loadMannequin(rig); else console.warn(`stand_ins ${def.id}: no rig ${this.standIn.rig} in stand_in_rigs`);
      }
    }
    // ---- a stand-in's mannequin (game/src/mannequin.js): grey capsules on a rig of bones and clips only, nobody's look.
    // Its clips: idle, talk, walk, nod (seated rigs: idle). Each starts at a random point, so no two move in step
    loadMannequin(path) {
      getMannequin(new URL('../../' + path, import.meta.url).href).then((M) => {
        const { scene: m, clips, stride } = M.make(hue(this.def.id));
        for (const p of [this.body, this.head, this.armR, this.armL]) p.visible = false;
        if (this.seated) m.position.y = this.standIn?.seat_dy ?? 0;
        this.group.add(m);
        this.model = m;
        this.headH = 1.5;
        this.headBone = m.getObjectByName('mixamorigHead') || null;
        this.mixer = new THREE.AnimationMixer(m);
        this.clips = Object.fromEntries(clips.map(c => [c.name, c]));
        this.strideV = stride('walk');   // the pace (m/s) at which its walk clip's feet don't slide (routes.js)
        this.isMannequin = !this.seated;   // (relaxArms below)
        this.mixer.addEventListener('finished', (e) => {
          if (e.action !== this.once) return;
          this.once.fadeOut(0.3);
          this.once = null;
          this.baseAction?.reset().setEffectiveWeight(1).fadeIn(0.3).play();   // weight back to 1 (2026-11-27: a base set during a clip waits at weight 0; reset and fadeIn keep it, so the ecologist stood in the bind pose after her nod)
        });
        this.setBase('idle');
        if (this.baseAction) this.baseAction.time = Math.random() * this.baseAction.getClip().duration;
      }).catch((e) => console.warn(`mannequin ${path}: ${e.message || e}`));
    }
    // ---- a real model (character file `model:`, a glb from tools/blender/assemble_character_glb.py) ----
    // Its clips: `idle` at rest, `talk` while in conversation, `walk` while walking, `rest` (if it has one) when
    // the player is far away, and any clip a cue names (`nod` ...) played once. Without a model, the
    // placeholder figure above stays.
    loadModel(path) {
      const variant = this.def.character.variant || null;   // a runtime variant of a built character (src/variants.js): one parse, a copy each
      // (r23 diagnostic) ?xrtex=lo: the person's smaller copy when game/assets/characters-xrlo/index.json lists it
      this.loading = xrloChar(path).then((p) => { const url = new URL('../../' + p, import.meta.url).href; return variant ? sharedGlb(url, loadGlb) : loadGlb(url); }).then(async (gltf) => {
        const m = variant ? cloneModel(gltf.scene) : gltf.scene;
        if (variant) applyVariant(m, variant);
        m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
        // no physical transmission on the people (graphics pass 2026-11-21): one material (the farmer's plastic sandal,
        // transmission 0.25) made three.js keep a full-screen 4x MSAA half-float target (~66 MiB at 1600x900) and draw the
        // opaque scene into it again every frame. ?transmission=1 keeps it (A/B)
        if (params.get('transmission') !== '1') m.traverse(o => { if (o.isMesh) for (const mt of [].concat(o.material)) if (mt?.transmission > 0) { mt.transmission = 0; mt.needsUpdate = true; } });
        // a headset: a person's parts that share a material joined (xr.js xrJoinParts, 2026-11-29: the grandmother 52 meshes -> 34)
        if (XR && !params.has('xrfull') && params.get('xrjoin') !== '0') try { const r = xrJoinParts(m); (XR.joinLog ||= []).push([this.def.id, r.before, r.after]); } catch (e) { console.warn('xr join:', e); }
        // (r31, 2026-12-08; note_by: claude; the author: "XR-specific material/texture atlasing, starting with the highest-cost
        // people in the busy lane") a headset: the person's remaining opaque parts with only a small colour picture (or none)
        // joined into one skinned mesh over one atlas (src/xratlas.js; skin, normal-mapped, creased, cut-out and transparent
        // parts stay apart). Scene file xr_atlas: { people: [ch-ids] or '*', max_px }; ?xratlas=0 off, =all every person, =dry count only
        const XA = sceneFile.xr_atlas, xaQ = params.get('xratlas');
        // (r32 trial) the runtime copies (variants) too, when xr_atlas.copies: one atlas per shared parse, tints per vertex
        // (src/xratlas.js COPIES); ?xratlascopies=0 leaves the copies out
        const xaCopy = !!variant && !!XA?.copies && params.get('xratlascopies') !== '0';
        if (XR && !params.has('xrfull') && xaQ !== '0' && (xaQ === 'all' || xaQ === 'dry' || xaQ === 'keep' || xaCopy || XA?.people === '*' || XA?.people?.includes(this.def.id))) {
          try { const r = await xrAtlasPeople(m, { max_px: XA?.max_px ?? 512, dry: xaQ === 'dry', keep: xaQ === 'keep', shared: variant ? { key: path, source: gltf.scene } : null }); (XR.atlasLog ||= []).push([this.def.id, r.before, r.after, r.joined, r.made.map((x) => [x.parts, x.atlas, x.tiles])]); }
          catch (e) { console.warn('xr atlas:', e); }
        }
        // PEOPLE OUT OF VIEW NOT DRAWN, in a headset (Quest r4, 2026-11-30; note_by: claude): their meshes were never frustum
        // culled (frustumCulled false: a skinned mesh's bind-pose bounds miss a seated or bending pose), so everyone was drawn
        // for both eyes wherever the player looked. Each mesh's own bounds (r160 SkinnedMesh.computeBoundingSphere, from its
        // bones), widened 1.6 x so no pose of its clips leaves them, and culled as any mesh. ?xrpcull=0: as before (to compare)
        if (XR && params.get('xrpcull') !== '0') m.traverse((o) => { if (!o.isMesh) return; try { m.updateMatrixWorld(true);
          if (o.isSkinnedMesh) { o.computeBoundingSphere(); o.boundingSphere.radius *= 1.6; } else { o.geometry.computeBoundingSphere(); o.geometry.boundingSphere.radius *= 1.6; }
          o.frustumCulled = true; } catch (e) { o.frustumCulled = false; } });
        for (const p of [this.body, this.head, this.armR, this.armL]) p.visible = false;
        // SEAT FIT (Quest r3, 2026-11-30; note_by: claude; the author: a woman in the waiting room cut through the bench): a
        // seated person's model moved in the seat's own frame (forward_m along the way they face, up_m), the bench and the
        // room untouched. Scene file seat_fit: { <ch-id>: { forward_m, up_m } }, fitted with tools/seat_fit_check.py
        const SF = this.seated ? sceneFile.seat_fit?.[this.def.id] : null;
        if (SF) m.position.set(0, SF.up_m || 0, SF.forward_m || 0);
        this.group.add(m);
        this.model = m;
        // POSE FIT (2026-12-06, note_by: claude; the author on trailer draft 7: "the ecologist notebook goes into her pants. can
        // that be fixed for the character in games ... without a bake?"): a bone turned a few degrees on top of every clip,
        // character file pose_fit: { <bone>: [x, y, z] degrees in the bone's own frame }. The ecologist's left arm out from her
        // side, so the notebook on her palm clears her thigh. Each bone goes back to its rest turn before the clip writes it
        // (a clip with no track for it would otherwise pile the turn up), then the fit is added. ?posefit=0: without (compare)
        const PF = this.def.character.pose_fit;
        if (PF && params.get('posefit') !== '0') this.poseFit = Object.entries(PF)
          .map(([n, d]) => [m.getObjectByName('mixamorig' + n), new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(d[0]), rad(d[1]), rad(d[2])))])
          .filter(([b]) => b).map(([b, q]) => [b, q, b.quaternion.clone()]);
        // posed creases (step 2 trial, 2026-12-04): only a glb that carries them (the ecologist); ?wrinkles=0 to compare
        // (and on runtime variants since 2026-12-04, the STL movers: a garment material shared with another figure is copied)
        if (params.get('wrinkles') !== '0') this.wrinkles = installWrinkles(gltf, m);
        const box = new THREE.Box3().setFromObject(m);
        this.headH = box.max.y - this.group.position.y - 0.12;
        // the head bone, where there is one: the bounding box is the standing bind pose, so a seated character's
        // talk camera and Talk label would aim ~0.4 m over the head (2026-11-12, the bench sitters)
        this.headBone = m.getObjectByName('mixamorigHead') || null;
        this.mixer = new THREE.AnimationMixer(m);
        this.clips = Object.fromEntries(gltf.animations.map(c => [c.name, c]));
        // the paces at which its walk clips' feet keep still (2026-12-09, the author: the mover's walk to take her crate "still looks slow
        // motion. it doesnt match his gait"; note_by: claude): measured from the clips, as the stand-ins' (mannequin.js stride); a built
        // model had none, so routes.js played every walk as if its stride were 1.1 m/s. ?stridefit=0: as before
        // a carry walk on the person's own legs (2026-12-09, the same note; note_by: claude): the mover's carry_walk lifts each foot ~0.38 m
        // (his walk ~0.2 m), a high-stepping jog at a walking pace, which read as running in slow motion. Its upper body (spine, neck,
        // head, shoulders, arms, hands: the grip on the box) is laid over his own walk's legs and hips, its keys stretched to the walk's
        // cycle, so he walks with the box as he walks without it. ?carrylegs=0: the clip as made
        if (this.clips.carry_walk && this.clips.walk && params.get('carrylegs') !== '0') this.clips.carry_walk = carryOnWalk(this.clips.walk, this.clips.carry_walk);
        if (params.get('stridefit') !== '0') { this.strideV = clipStride(m, this.clips.walk); this.strideC = clipStride(m, this.clips.carry_walk); }
        this.mixer.addEventListener('finished', (e) => {
          if (e.action !== this.once) return;
          this.once.fadeOut(0.3);
          this.once = null;
          this.baseAction?.reset().setEffectiveWeight(1).fadeIn(0.3).play();   // weight back to 1 (2026-11-27: a base set during a clip waits at weight 0; reset and fadeIn keep it, so the ecologist stood in the bind pose after her nod)
        });
        this.setBase('idle');
      }).catch((e) => console.warn(`model ${path}: ${e.message || e}`));
    }
    action(name) { const c = this.clips?.[name]; return c ? this.mixer.clipAction(c) : null; }
    // a standing stand-in's arms at its sides while it idles (2026-11-30, the author: the crate worker "stuck in A frame"): the
    // stand-in rigs' idle (cut from the game's character glbs) holds the arms out from the capsule body, which reads as a bind
    // pose. Laid over the clip after the mixer: hands by the hips, elbows a little bent; eased in and out with the idle (0.4 s,
    // as the clips cross-fade). Not while walking, talking, carrying, or walking a bike (routes.js dress poses those)
    relaxArms(dt) {
      const on = this.baseName === 'idle' && !this.once && !this.route?.spec?.bike && !(this.route?.box?.visible);
      this.relaxW = THREE.MathUtils.clamp((this.relaxW || 0) + (on ? dt : -dt) / 0.4, 0, 1);
      if (!this.relaxW) return;
      const b = this.relaxBones ||= Object.fromEntries(['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'Hips']
        .map((n) => [n, this.model.getObjectByName('mixamorig' + n)]));
      if (!b.LeftArm || !b.RightArm || !b.Hips) return;
      const g = this.group; g.updateMatrixWorld(true);
      const hipY = g.worldToLocal(b.Hips.getWorldPosition(new THREE.Vector3())).y;
      for (const [s, x] of [['Left', 0.2], ['Right', -0.2]]) {
        const arm = b[s + 'Arm'], fore = b[s + 'ForeArm'], q0 = arm.quaternion.clone(), q1 = fore.quaternion.clone();
        reachArm(arm, fore, b[s + 'Hand'], g.localToWorld(new THREE.Vector3(x, hipY - 0.06, 0.07)), 0.05);
        if (this.relaxW < 1) { arm.quaternion.copy(q0.slerp(arm.quaternion, this.relaxW)); fore.quaternion.copy(q1.slerp(fore.quaternion, this.relaxW)); arm.updateMatrixWorld(true); }
      }
    }
    setBase(name) {
      if (!this.mixer || this.baseName === name) return;
      const next = this.action(name) || this.action('idle');
      if (!next || next === this.baseAction) { this.baseName = name; return; }
      next.reset().setLoop(THREE.LoopRepeat, Infinity);
      if (!this.once) next.fadeIn(0.4).play(); else next.play().setEffectiveWeight(0);
      this.baseAction?.fadeOut(0.4);
      this.baseAction = next;
      this.baseName = name;
    }
    playOnce(name) {
      const a = this.action(name);
      if (!a) return false;
      a.reset().setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = false;
      a.fadeIn(0.25).play();
      this.baseAction?.fadeOut(0.25);
      this.once = a;
      return true;
    }
    get headPos() {
      if (this.headBone) {   // the bone sits at the base of the skull: eye level is ~7 cm up
        const p = this.headBone.getWorldPosition(new THREE.Vector3()); p.y += 0.07; return p;
      }
      return this.group.position.clone().add(new THREE.Vector3(0, this.headH || 1.55 + this.lift, 0));
    }
    faceTo(p) {   // a seated character stays as the bench sits them (turning would swing them, and their props, through it)
      if (this.seated && !this.walk) return;
      this.wantYaw = Math.atan2(p.x - this.group.position.x, p.z - this.group.position.z);
    }
    play(name, opts = {}) {
      if (!ANIMS.includes(name)) { console.warn(`animation ${name} doesn't exist yet`); return; }
      if (name === 'point' && opts.at) { this.faceTo(opts.at); this.returnTo = opts.back; }
      if (this.mixer) {                     // a real model plays its clip, if it has one
        if (!this.playOnce(name)) console.info(`${this.def.character.id}: no '${name}' clip; skipped`);
        return;
      }
      this.anim = { name, t: 0, dur: { wave: 1.8, nod: 1.0, shake_head: 1.0, point: 2.4, look_up: 1.2 }[name] || 0 };
    }
    // people notice the player (the author, 2026-11-24: "lets do groups 3"): within 4 m (the crowd 2.5 m), standing or seated, not walking, the
    // head (60 %) and neck (40 %) turn toward the eye over the clip, up to 60 deg aside and 20 deg up or down, eased in
    // ~0.3 s and back when the player leaves or goes behind them. Added after the mixer, so the clip's own head motion stays
    lookAtPlayer(dt) {
      const g = this.group, eye = camera.position, hb = this.headBone, hp = hb.getWorldPosition(LOOK_V);
      const d = Math.hypot(eye.x - hp.x, eye.z - hp.z);
      let yaw = 0, pitch = 0, on = g.visible && !this.walk && d < (this.crowd ? 2.5 : 4) && d > 0.3;
      if (on) {
        yaw = Math.atan2(eye.x - hp.x, eye.z - hp.z) - this.yaw; yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
        if (Math.abs(yaw) > 1.9) on = false;   // behind them: they don't wrench round
        yaw = THREE.MathUtils.clamp(yaw, -1.05, 1.05);
        pitch = THREE.MathUtils.clamp(Math.atan2(eye.y - hp.y, d), -0.35, 0.35);
      }
      const L = this.look ||= { w: 0, y: 0, p: 0 }, k = 1 - Math.exp(-dt / 0.3);
      L.w += ((on ? 1 : 0) - L.w) * k;
      if (on) { L.y += (yaw - L.y) * k; L.p += (pitch - L.p) * k; }   // fading out, the last aim is held
      if (L.w < 1e-3) return;
      // the face's axis in the head bone, found once: the bone axis (+-X, +-Z) nearest the body's facing (the models'
      // rigs differ: the nurse's face is +Z, the old woman's +X)
      if (!this.faceAxis) {
        const q = hb.getWorldQuaternion(LOOK_Q3), body = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        let best = -2;
        for (const a of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
          const w = new THREE.Vector3(...a).applyQuaternion(q).setY(0); if (w.lengthSq() < 0.05) continue;
          const dd = w.normalize().dot(body); if (dd > best) { best = dd; this.faceAxis = new THREE.Vector3(...a); }
        }
        this.faceAxis ||= new THREE.Vector3(0, 0, 1);
      }
      this.neckBone ||= this.model.getObjectByName('mixamorigNeck') || null;
      const th = this.yaw + L.y, T = new THREE.Vector3(Math.sin(th) * Math.cos(L.p), Math.sin(L.p), Math.cos(th) * Math.cos(L.p));
      // the turn that brings the face onto T: 40 % in the neck, the rest in the head, all scaled by the fade
      for (const [b, share] of [[this.neckBone, 0.4], [hb, 1]]) {
        if (!b?.parent) continue;
        hb.updateWorldMatrix(true, false);
        const F = this.faceAxis.clone().applyQuaternion(hb.getWorldQuaternion(LOOK_Q3)).normalize();
        const qw = LOOK_Q1.setFromUnitVectors(F, T); LOOK_Q2.identity().slerp(qw, share * L.w);
        const P = b.parent.getWorldQuaternion(LOOK_Q3), Pi = P.clone().invert();
        b.quaternion.premultiply(Pi.multiply(LOOK_Q2).multiply(P));
        b.updateMatrixWorld(true);
      }
    }
    // a one-off clip (her goodbye wave) still playing when a walk starts held the walk clip at weight 0, so she slid away in the
    // wave's pose until it ended (the author, 2026-11-30: "the resident in the emptying scene floats away before her walk
    // animation starts"): end it now, the base clip back to weight 1
    stopOnce() {
      if (!this.once) return;
      this.once.fadeOut(0.2); this.once = null;
      this.baseAction?.reset().setEffectiveWeight(1).fadeIn(0.3).play();
    }
    walkTo(marker) {
      this.stopOnce();
      // a list "a,b,c" walks each in turn, on the floor, at the character's walk_mps (0.8); "!hide": gone at the last (the
      // Shek Tsai Leng resident walking out with her dog after her goodbye, 2026-11-25)
      const list = String(marker).split(',').map((x) => x.trim()).filter(Boolean);
      if (list.length > 1) {
        const pts = list.filter((x) => !x.startsWith('!')).map((n) => sceneFile.markers[n] || (console.warn(`walk_to: no marker ${n}`), null)).filter(Boolean);
        if (!pts.length) return;
        const sp = this.def.character.walk_mps || 0.8;
        // each leg round what stands in the way (wayAround / planWalk, 2026-12-03): the turning points put in before its marker
        // (r35) never searched in this frame: planned already or shipped, or she waits where she stands for the slices (walkPending,
        // update); a wait over 15 s (it should be frames) walks the markers straight, said in the log
        const legs = planWalk(this.group.position, list);
        this.walkHide = list.includes('!hide');
        if (!legs) { this.walkPending = { k: walkKey(this.group.position, list), sp, t0: performance.now(), list }; this.walk = null; this.walkQ = []; return; }
        this.startLegs(legs, sp);
        return;
      }
      const m = sceneFile.markers[marker];
      if (!m) { console.warn(`walk_to: no marker ${marker}`); return; }
      this.walkPending = null;
      this.walk = { to: markerPos(m), face: m.face };
    }
    startLegs(legs, sp) {
      this.walkPending = null;
      this.walkQ = legs.slice(1).map((to) => ({ to, face: null, ground: true, speed: sp }));
      this.walk = legs.length ? { to: legs[0], face: null, ground: true, speed: sp } : null;
    }
    update(dt) {
      this.t += dt;
      const g = this.group;
      if (this.walkPending) { const P = this.walkPending, L = walkPlans.get(P.k);   // (r35) her plan's slices done: she sets off
        if (L) this.startLegs(L, P.sp);
        else if (performance.now() - P.t0 > 15000) { walkWarn(P.k, 'plan not done in 15 s: the markers walked straight'); const L2 = walkPts(P.list).map((m) => markerPos(m)); walkPlans.set(P.k, L2); this.startLegs(L2, P.sp); } }
      if (this.mixer) {
        const talking = convo && convo.owner === this.def.character.id;
        const visualWork = visualAnimation.update(this, dt, { epoch: era, xr: !!XR?.presenting, talkingId: talking ? this.def.character.id : null });
        if (visualWork) {
          const far = g.position.distanceTo(player.pos) > 7;
          // hold: a clip a walk's stop asks for (walks stop_clips: the ecologist crouched at the pond, 2026-11-17), kept while talking
          this.setBase(this.walk && this.clips.walk ? 'walk' : (this.hold && this.clips[this.hold]) ? this.hold : talking ? 'talk' : (far && this.clips.rest) ? 'rest' : 'idle');
          // the head and neck back to their rest pose before the clip writes them (2026-11-26, the author: "the head spins over
          // and over like a spinning top"): lookAtPlayer adds its turn onto the bones; a clip with no head or neck track
          // never resets them, so the turn piled up frame on frame. A clip that has the track overwrites this
          if (this.headBone) {
            this.neckBone ||= this.model.getObjectByName('mixamorigNeck') || null;
            this.restQ ||= new Map([this.headBone, this.neckBone].filter(Boolean).map((b) => [b, b.quaternion.clone()]));
            for (const [b, q] of this.restQ) b.quaternion.copy(q);
          }
          if (this.poseFit) for (const [b, , rest] of this.poseFit) b.quaternion.copy(rest);
          this.mixer.update(dt);
          if (this.poseFit) for (const [b, q] of this.poseFit) b.quaternion.multiply(q);   // pose_fit, on top of the clip
          this.wrinkles?.update(dt);   // posed creases (2026-12-04), inside the 1982 XR pose guard (merged 2026-12-05)
          if (this.headBone) this.lookAtPlayer(dt);
          if (this.isMannequin) this.relaxArms(dt);
        }
      }
      // reset pose, then add the idle and the current animation
      this.head.rotation.set(0, 0, 0); this.armR.rotation.set(0, 0, 0.06); this.armL.rotation.set(0, 0, -0.06);
      this.body.rotation.z = Math.sin(this.t * 1.1) * 0.015;
      this.body.position.y = 0.67 + this.lift;
      if (this.walk) {
        const d = this.walk.to.clone().sub(g.position); d.y = 0;
        const dist = d.length();
        if (dist < 0.05) {
          g.position.copy(this.walk.to); if (this.walk.face != null) this.wantYaw = faceYaw(this.walk.face); this.walk = null;
          if (this.walkQ?.length) this.walk = this.walkQ.shift();   // the next of a list (walk_to "a,b,c")
          else if (this.walkHide) { this.walkHide = false; this.left = true; g.visible = false; }   // out of sight: gone
        }
        else {
          const mv = Math.min(dist, (this.walk.speed || 1.1) * dt);
          g.position.addScaledVector(d.normalize(), mv);
          if (this.walk.ground && walker) {   // on a route over sloping ground: keep the feet on the floor
            const fl = walker.floorAt(g.position.x, g.position.y + 0.3, g.position.z);
            if (fl && Math.abs(fl.y - g.position.y) < 0.8) g.position.y += (fl.y - g.position.y) * Math.min(1, dt * 10);
          }
          this.stepD = (this.stepD || 0) + mv;
          if (this.stepD >= (FS.villager_step_m || 0.75)) {   // their footsteps: another person's step, placed (villagerStep, below)
            this.stepD = 0; this.side = !this.side;
            if (!villagerStep?.(this, g.position)) {   // ?steps=0: as before, the player's own step's sound, fading with distance
              const gain = 0.8 * Math.max(0, 1 - g.position.distanceTo(player.pos) / (FS.villager_hearing_m || 14));
              sound.footstep(surfaceAt(g.position), gain, this.side ? 1 : 0);
            }
          }
          this.wantYaw = Math.atan2(d.x, d.z);
          this.body.position.y = 0.67 + this.lift + Math.abs(Math.sin(this.t * 8)) * 0.03;
          this.armR.rotation.x = Math.sin(this.t * 8) * 0.35; this.armL.rotation.x = -Math.sin(this.t * 8) * 0.35;
        }
      }
      const a = this.anim;
      if (a) {
        a.t += dt;
        const k = Math.min(1, a.t / a.dur), env = Math.sin(Math.PI * k);
        if (a.name === 'wave') this.armR.rotation.z = -2.5 * Math.min(1, env * 3) + Math.sin(a.t * 10) * 0.3 * env;
        if (a.name === 'nod') this.head.rotation.x = Math.sin(k * Math.PI * 4) * 0.22;
        if (a.name === 'shake_head') this.head.rotation.y = Math.sin(k * Math.PI * 4) * 0.35;
        if (a.name === 'look_up') this.head.rotation.x = -0.4 * env;
        if (a.name === 'point') this.armR.rotation.x = -1.4 * Math.min(1, env * 3);
        if (k >= 1) { this.anim = null; if (this.returnTo) { this.faceTo(this.returnTo()); this.returnTo = null; } }
      }
      let dy = this.wantYaw - this.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.yaw += dy * Math.min(1, dt * 6);
      g.rotation.y = this.yaw;
    }
  }
  const figures = {};
  const DEFER = new Set(params.has('nodefer') ? [] : sceneFile.deferred_cast?.characters || []);   // ?nodefer: everyone up front (A/B)
  ldSub('Placing the people'); await ldYield();
  for (const id of Object.keys(cast)) if (cast[id].character.figure !== 'none') figures[id] = new Figure(cast[id]);
  // the crowd's bodies (character file figures:, review R10): idle only, never offered Talk; solid like the others;
  // each speaks the crowd boxes it lists (crowd lines are heard near their speaker)
  for (const id of Object.keys(cast)) for (const cf of cast[id].character.figures || []) {
    const f = figures[cf.id] = new Figure({ ...cast[id], id: cf.id, name: cf.name || cast[id].name, character: { ...cast[id].character, id: cf.id, spot: cf.spot, model: cf.model, name: cf.name || cast[id].character.name } });
    f.crowd = { of: id, boxes: cf.boxes || [], spot: cf.spot };
  }
  // ---------- routes (scene file routes:, 2026-11-25; game/src/routes.js): background people walking their own path_<who>_*
  // routes on the real collision. A route's figures: are cast bodies by id (the mover, the passer-by) or new stand-ins made
  // here (never offered Talk); the page shows them in their era and state, the routes hide them between runs
  let routes = null;
  if (sceneFile.routes && ENV && walker && params.get('routes') !== '0') {   // ?routes=0: none (A/B)
    ldSub('Setting up the walkers\' routes'); await ldYield();
    routes = new Routes({ paths: sceneFile.paths, markers: sceneFile.markers, cfg: sceneFile.routes,
      bodyFor: (spec, who) => {
        let f = figures[spec.id];
        if (!f) {
          const name = spec.name || { en: 'Passer-by', zh: '路人' }, pts = sceneFile.paths[who];
          // spec.model (+ spec.variant): a runtime variant of a built character (src/variants.js), not a grey stand-in
          if (!spec.model) { sceneFile.stand_ins ||= {}; sceneFile.stand_ins[spec.id] ||= { rig: spec.rig || 'adult' }; }
          f = figures[spec.id] = new Figure({ id: spec.id, name, boxes: {}, character: { id: spec.id, name, epoch: spec.epoch || S.epoch, spot: pts[0].name, ...(spec.model ? { model: spec.model, variant: spec.variant || {} } : {}) } });
          f.crowd = { of: '(route)', boxes: [], spot: pts[0].name };   // a body only: no Talk, no lines
        }
        f.routeBody = true;   // brushed past when the player keeps pushing (collide, 2026-11-25)
        return f;
      },
      walkerFor: () => new Walker(walker.col, { r: 0.2, eye: 1.6, step: 0.3, head: 1.5 }),   // head 1.5: the lane's low eaves (the stand-ins are ~1.6 m)
      player: { get pos() { return player.pos; } },
      test: (c) => test(c, S.id, store),
      shown: (f) => (!f.def.character.epoch || f.def.character.epoch === era) && keptInState(f.def.id),
      seen: (p) => canSee(p) && onScreen(p),   // (hold_if snap_m, 2026-12-03: only put in place where the player cannot see it happen)
      setFlag: (f, on) => { const q = qualify(f, S.id); if (on && !store.has(q)) store.set(q); else if (!on && store.has(q)) store.unset?.(q); },   // (hold_if set)
      // (2026-12-04, the author: the passer-by stepping aside "will walk into walls"; note_by: claude) a sidestep stays in the walk
      // area: the page's reach() and area() below, defined later in this function (read only once the routes run)
      areaReach: (x, z) => { try { const a = area(); return a ? reach(a, x, z) : 0; } catch { return 0; } },
      warn: (m) => problems.warn(m) });
    for (const [id, L] of Object.entries(sceneFile.lookers || {})) {
      if (figures[id]) routes.addLooker(figures[id], L?.partner ? figures[L.partner] : null);
      else problems.warn(`lookers: ${id} is not a person in this scene`);
    }
    console.info('routes:', JSON.stringify({ bodies: routes.stats.bodies, gaps: routes.gaps }));
  }
  // people on a spot of their own (scene file spot_people: { <id>: { spot, rig, name, while_node } }, 2026-11-25): grey
  // stand-ins at a marker, facing its way, never offered Talk (the Y1 worker behind the gate, the hawker at the truck);
  // shown in their era and state as the others; while_node: only while that node of the scene model is shown
  const spotPeople = [];
  for (const [id, P] of Object.entries(sceneFile.spot_people || {})) {
    if (figures[id]) { problems.warn(`spot_people: ${id} is already a person in this scene`); continue; }
    if (!sceneFile.markers?.[P.spot]) { problems.warn(`spot_people ${id}: ${P.spot} is not a marker in the scene`); continue; }
    const name = P.name || { en: 'Villager', zh: '村民' };
    if (!P.model) { sceneFile.stand_ins ||= {}; sceneFile.stand_ins[id] ||= { rig: P.rig || 'adult', ...(P.pose ? { pose: P.pose } : {}) }; }
    const f = figures[id] = new Figure({ id, name, boxes: {}, character: { id, name, epoch: P.epoch || S.epoch, spot: P.spot, ...(P.model ? { model: P.model, variant: P.variant || {} } : {}) } });
    if (P.clip) f.hold = P.clip;   // a clip it keeps (a worker's stir), where its model has it
    f.crowd = { of: '(spot)', boxes: [], spot: P.spot };   // a body only
    f.whileNode = P.while_node ? ENV?.scene.getObjectByName(P.while_node) || null : null;
    if (P.while_node && !f.whileNode) problems.warn(`spot_people ${id}: while_node ${P.while_node} is not in the scene model`);
    spotPeople.push(f);
  }
  // the scene's state (scene file states:, 2026-11-25; Shek Tsai Leng's emptying): the name of the state in force (null: the
  // scene as built, its first state), set below. A state with people: off keeps only the people it names in keep:
  let stateNow = null;
  const stateDef = () => (stateNow && sceneFile.states?.[stateNow]) || null;
  const layersOn = new Set();   // the LAYER states in force (states: <name>: { layer: true }, 2026-11-25, the y1 agent; below)
  const keptInState = (id) => {
    for (const n of layersOn) if ([].concat(sceneFile.states?.[n]?.people_off || []).includes(id)) return false;   // a layer's people_off
    const D = stateDef(); return !D || D.people !== 'off' || D.keep?.[id] !== undefined;
  };
  const hue = (id) => ([...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 1000) / 1000 - 0.5;   // a small colour shift per character
  const here = (f) => f.group.visible;
  const shownInScene = (n) => { for (let o = n; o; o = o.parent) if (!o.visible) return false; return true; };
  // ---------- deferred people (scene file deferred_cast, 2026-11-26) ----------
  // the people who are only inside the welfare centre (the waiting hall, the side room) are not fetched with the scene: their
  // ~23 MB came after every other download, the longest wait on a slow line. startDeferred() fetches them in the background
  // once the first frame is up (the player is on the lawn, reading the card), and gives each, before it is ever drawn, what
  // the loading screen used to give: the person-light pass (atmosphere.patchPerson), the room's probe, the textures on the GPU
  // a frame apart, the shaders compiled off the main thread. Until then the figure is not "here": no Talk, no overheard line,
  // not solid, no light. The entrance film waits for deferredDone before it fades out (the first step into the hall).
  let deferredDone = null;
  let deferOn = false;   // set after the start pose is known (before the first frame): the film is going to hide the people's loading
  // (Quest loading repair, 2026-11-30): each texture upload is a FRAMEQ step (was: initTexture, then a wait on the window's
  // requestAnimationFrame, which a headset session entered meanwhile could strand for ever: "Meeting the people"). Each
  // person's stage is kept in LD.people (download, upload i of n, compile, ready, failed) and counts as progress; a person
  // is ready (pending false) only when their model is in, or has failed to load (said, with its address), never by a timer
  const startDeferred = () => deferredDone ||= (async () => {
    const t0 = performance.now(), list = Object.values(figures).filter((f) => f.pending);
    let ready = 0;
    const said = () => { if (!LS.done) LS.phase(`Meeting the people (${ready} of ${list.length})`); };
    const step = (f, st, done = 0, total = 0, url = '') => { LD.people[f.def.id] = { stage: st, done, total, url }; ldMark(`Meeting the people (${ready} of ${list.length})`, `${f.def.id}: ${st}${total ? ` ${done}/${total}` : ''}`, ready, list.length, url); };
    said();
    await Promise.all(list.map(async (f) => {
      const url = new URL('../../' + f.deferModel, import.meta.url).href;
      step(f, 'download', 0, 0, url);
      f.loadModel(f.deferModel); await f.loading;
      if (f.model) {
        try { atmo?.lightPerson(f.group, 1); roomLight(); } catch (e) { /* lit at its first frame instead */ }
        const texs = new Set();
        f.model.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) for (const v of Object.values(m || {})) if (v?.isTexture) texs.add(v); });
        let i = 0;
        for (const t of texs) {
          i++; step(f, 'upload', i, texs.size, url);
          await FRAMEQ.run(`upload ${f.def.id} ${i}/${texs.size}`, () => { try { if (t.image && renderer.initTexture) renderer.initTexture(t); } catch (e) { /* uploaded when drawn */ } });
        }
        step(f, 'compile', 0, 0, url);
        try { if (renderer.compileAsync) await renderer.compileAsync(f.model, camera, scene); } catch (e) { /* compiled when drawn */ }
        step(f, 'ready');
      } else { step(f, 'failed', 0, 0, url); LD.error = `model ${f.deferModel} did not load`; }
      f.pending = false;
      f.group.visible = !f.def.character.epoch || f.def.character.epoch === era;
      ready++; said();
    }));
    console.info(`deferred people ready after ${(performance.now() - t0).toFixed(0)} ms`);
  })();
  const pendingCrowd = () => Object.values(figures).some((f) => f.pending);

  // ---------- era ----------
  let era = store.has('game.present') ? 'present' : S.epoch;
  const setEra = (e) => {
    era = e;
    if (ENVP) {   // the present's own model and collision (scene file environments: present)
      ENV.scene.visible = e !== 'present'; ENVP.scene.visible = e === 'present';
      walker = e === 'present' ? walkerP : walker82;
    }
    if (gcover) gcover.mesh.visible = gcover.meta.epoch === e || !ENVP;   // the 1982 lawn's cover grows on the 1982 model
    const P = PALETTE[e] || PALETTE['1982-12'];
    if (atmo) {   // the era's atmosphere (scene file atmosphere.eras): the present = 1 Aug 16:00, no fog, no motes, no rays
      const r = atmo.setEra(e);
      // the people's sun is the bake's (2026-11-24): sunToward() = the era's sun, else scene_light.json's. Was the scene
      // file's sun: (the unbaked preview's 12:41 photo sun, 186/44) in 1982, while the bake is lit at 09:30 (135/28), so the
      // people's lit side and their shadows disagreed with every baked shadow round them. ?psun=file: the old way (A/B)
      sunDir.copy(atmo.eraSun || (atmo.light?.sun && params.get('psun') !== 'file') ? atmo.sunToward() : sunDir0);
      console.info('atmosphere era', JSON.stringify(r));
    }
    if (!atmo) {   // a baked scene keeps its own sky, fog and light (scene_light.json)
      scene.background = new THREE.Color(ENV ? P.fog : P.sky);   // a real scene: sky and haze one colour, no seam
      scene.fog.color.set(P.fog);
    }
    groundMat.color.set(P.ground);
    grassMat.color.set(P.grass);
    wallMat.color.set(P.wall);
    doorMat.color.set(P.door);
    if (!atmo) {
      sun.color.set(P.sunC); sun.intensity = P.sunI;
      hemi.color.set(P.hemiSky); hemi.groundColor.set(P.hemiGround); hemi.intensity = P.hemiI;
      renderer.toneMappingExposure = P.exposure;
    }
    for (const f of Object.values(figures)) {
      if (f.standIn) f.cloth.color.setRGB(0.42, 0.42, 0.42).offsetHSL(0, 0, hue(f.def.id) * 0.06);   // a stand-in: neutral grey, only a little lighter or darker each
      else f.cloth.color.set(P.cloth).offsetHSL(hue(f.def.id) * 0.25, hue(f.def.id + 'x') * 0.2, hue(f.def.id + 'y') * 0.12);
      f.group.visible = !f.left && (!f.def.character.epoch || f.def.character.epoch === e) && keptInState(f.def.id) && !f.pending   // each character only in their own era (and state); f.left: walked out; a deferred one when its model is there
        && (!f.whileNode || shownInScene(f.whileNode));   // (spot_people while_node: only while that node is shown)
    }
    notebook.cast = castHere();
    overheard?.stop();
    try { applyStyle(stage, style, variant, e); } catch (err) { problems.error(err.message); }
    music.setEra(e);
    keymap?.setEra(e);
    wildlife?.setVisible(e === S.epoch);   // the page's own creatures in its own era only
    { const DM = dogsShown();              // ... and the dogs, in its own era and a state they are in; dogs: her = her dog alone, at her side
      dogs?.setOn(DM !== 'off', DM === 'her' ? 'her' : null);
      const owner = figures[sceneFile.dog?.her_dog?.owner || 'ch-stl-resident'];
      dogs?.stayBy(DM === 'her' && owner ? owner.group.position : null, owner ? owner.group.rotation.y : null); }
    renderDev();
  };

  // ---------- player ----------
  // reloaded in the present: its own start marker, if its model has one
  const start = (store.has('game.present') && ENVP && sceneFile.markers.spot_player_start_present) || sceneFile.markers.player_start;
  // talk_range_m: how far away "Talk" appears; talk_distance_m: a conversation is held at least this far apart
  // (the player eases back if nearer), with the camera level rather than looking down (the author, 2026-11-11)
  // talk_seated_frame: a SEATED character (marker pose: sit) can't be framed level from the ~1.5 m a bench row leaves:
  // the camera tilts down just enough to hold the head this far from the centre towards the bottom edge (0.3 = above
  // the text box), never more (the author approved, 2026-11-12)
  // movement for exploring (2026-11-20, the author: slower, so the audience sees the scenery; was 5.6 m/s, Shift x3):
  // a walk of 1.6 m/s (a person's pace), Shift x2.5 = 4.0 m/s; speed eases up over accel_s and down over decel_s
  // (time to ~95 %); one footstep every stride_m walked (run_stride_m running), so the steps follow the distance
  const PL = { walk_m_s: 1.6, run_multiplier: 2.5, accel_s: 0.2, decel_s: 0.14, stride_m: 0.75, run_stride_m: 1.1, eye_m: 1.6, talk_range_m: 4, talk_distance_m: 2.8, talk_pitch: -0.04,
    talk_seated_frame: 0.3, ...(sceneFile.player || {}) };
  const player = { pos: new THREE.Vector3(start.x, (start.y ?? 0) + PL.eye_m, start.z), yaw: -rad(start.face), pitch: -0.05 };
  let stepDist = 0, stepSide = 0, moving = false, stepCount = 0;   // (stepCount: __test.view, the checks)
  let brushed = true, brushCount = 0;   // the stride's brush through tall cover has played (the footsteps' block); how many so far (the checks)
  // A THING CARRIED THAT KNOCKS AS THE PLAYER WALKS (the author, 2026-11-28: "how about glass clinking when walking with the soy
  // sauce crate until we give it to the soy sauce worker"): a scene's items.<key>.carry: { slot } (1982's crate of empties:
  // sound.js bottle_clink). carryStep runs on each of the player's footfalls: while the item is in the player's hands (its
  // flag set, its returned.if not yet true, in its own era) the sound plays on some footfalls only (ui_style.yaml
  // sound.crate_clink: every [2, 3] = each 2nd or 3rd at random; running: run_every, run_gain), just after the foot lands, at
  // crate_clink.gain: under the footstep. Tied to footfalls, so nothing when standing; the moment it is handed over
  // (returned.if) it stops. ?crateclink=0 leaves it out. carryCount: how many so far (the checks)
  const CARRY = params.get('crateclink') === '0' ? [] : Object.values(sceneFile.items || {}).filter((it) => it?.carry?.slot && it.flag);
  const CK = { gain: 0.069, every: [2, 3], run_every: [2, 2], run_gain: 1.25, ...(style.sound?.crate_clink || {}) };
  let carryLeft = 2, carryCount = 0;
  const carryStep = (running) => {
    const it = CARRY.find((c) => store.has(c.flag) && !(c.returned?.if && test(c.returned.if, S.id, store)) && (!c.epoch || c.epoch === era));
    if (!it) { carryLeft = 2; return; }   // (nothing carried: the next thing picked up clinks on the second footfall)
    if (--carryLeft > 0) return;
    const [a, b] = [].concat((running && CK.run_every) || CK.every);
    carryLeft = a + Math.floor(Math.random() * ((b ?? a) - a + 1));
    carryCount++;
    const gain = CK.gain * (running ? CK.run_gain ?? 1 : 1) * (it.carry.gain ?? 1);
    setTimeout(() => sound.play(it.carry.slot, { gain }), 60);
  };
  const vel = new THREE.Vector3();   // the player's horizontal velocity (m/s), eased towards the keys' (accel_s / decel_s)
  let turn = null;   // camera turn tween
  // opts.pitch fixes the end pitch (a level look); opts.from moves the player there during the turn
  const turnTo = (p, dur = 0.6, opts = {}) => new Promise((resolve) => {
    const from = opts.from || player.pos;
    const d = p.clone().sub(from);
    const yaw = Math.atan2(-d.x, -d.z), pitch = opts.pitch ?? Math.atan2(d.y, Math.hypot(d.x, d.z));
    let dyaw = yaw - player.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    turn = { y0: player.yaw, p0: player.pitch, dy: dyaw, dp: pitch - player.pitch, t: 0, dur, resolve, look: p.clone(),
      pos0: opts.from ? player.pos.clone() : null, pos1: opts.from || null };
  });
  const targetPos = (name) => {
    if (figures[name]) return figures[name].headPos;
    const t = sceneFile.targets?.[name];
    if (t) return new THREE.Vector3(t.x, t.y ?? 1.5, t.z);
    const m = sceneFile.markers?.[name] || (cast[name] && sceneFile.markers?.[cast[name].character.spot]);
    return m ? new THREE.Vector3(m.x, (m.y ?? 0) + 1.5, m.z) : null;   // a marker is on the floor: look at head height
  };
  // can the player see this point? (a real scene: nothing of the model between; through a wall, nobody talks)
  const UP = new THREE.Vector3(0, 1, 0);
  const canSee = (to) => {
    if (!walker) return true;
    // a headset (2026-11-27, the second headset run: 24 fps, 3 on a walk): these sight lines were ~40 % of a frame on a slowed
    // CPU, asked again every frame for every person, sign and caption. In a session an answer is kept 0.4 s, or until the
    // player has moved 0.5 m
    // from the eye that sees: in a headset the tracked head (camera), not the walker's eye at the scene's eye height (a
    // seated or leaning player's head is elsewhere; Quest performance pass, 2026-11-30)
    const o = XR?.presenting ? camera.position : player.pos;
    const key = XR?.presenting ? `${to.x.toFixed(2)},${to.y.toFixed(2)},${to.z.toFixed(2)}` : null;
    if (key) { const c = seeMemo.get(key), now = performance.now();
      if (c && now - c.t < 400 && c.at.distanceToSquared(o) < 0.25) return c.v; }
    const d = to.clone().sub(o), L = d.length();
    const v = L < 0.5 || !walker.col.raycast(o.clone(), d.divideScalar(L), L - 0.4);
    if (key) { if (seeMemo.size > 400) seeMemo.clear(); seeMemo.set(key, { v, t: performance.now(), at: o.clone() }); }
    return v;
  };
  const seeMemo = new Map();
  const underRoof = (p) => !!walker?.col.raycast(new THREE.Vector3(p.x, p.y, p.z), UP, 15);
  // the clinic's murmur (music.roomGain): the scene file's sound_room { frame, rooms: [[a0, a1, b0, b1]...], near: [...],
  // near_gain } in the plan frame of atmosphere.wall_floor. On a verandah near_gain, else in a room 1, elsewhere 0. Without
  // it, any roof counts (as before)
  const roomGainAt = (p) => {
    const R = sceneFile.sound_room || S.sound_room; if (!R) return 1;
    const [x0, z0, ux, uz] = R.frame, dx = p.x - x0, dz = p.z - z0, a = dx * ux + dz * uz, b = dx * uz - dz * ux;
    const inR = (r) => a > r[0] && a < r[1] && b > r[2] && b < r[3];
    return (R.near || []).some(inR) ? (R.near_gain ?? 0.35) : (R.rooms || []).some(inR) ? 1 : 0;   // near first: the side verandahs lie inside the rooms' rectangle
  };
  // who the notebook lists under "People here": those with a body, in this era
  const castHere = () => (sceneFile.cast || []).filter(id => figures[id] && cast[id].character.epoch === era)
    .map(id => ({ id, name: cast[id]?.name || { en: id }, metFlag: `${id}.met_before` }));

  // ---------- UI ----------
  const sound = new Sound({ style, manifest, base: ROOT });
  const textbox = new TextBox(stage, { style, sound, lens: false, glossary });
  const music = new Music(sound, { scene: sceneFile.music, cicadas: sceneFile.ambience?.cicadas ?? 0 });   // a scene's own voice (Shek Tsai Leng: 'stuck'); cicadas: opt-in per page
  const fx = new TimeSkipFX(renderer, style.time_skip);
  let musicOn = true;
  let holdMusic = false;   // a map jump's score has the stage until its handover
  const startMusic = () => { sound.unlock(); if (musicOn && !holdMusic && !music.running && sound.ctx) music.start(era); };
  // the scene's spot sounds (scene file sound:; game/src/scenesound.js; docs/stl_sound_plan.md beats 2-11): placed at markers,
  // the cast's bodies or the model's nodes (a node's box centre), heard by the player's position and facing
  const nodeCentre = {};
  const soundWhere = (name) => {
    if (figures[name]) return figures[name].group.position;
    const m = sceneFile.markers?.[name] || sceneFile.targets?.[name];
    if (m) return new THREE.Vector3(m.x, m.y ?? 0, m.z);
    const pe = /^path_(.+)_end$/.exec(name), pp = pe && sceneFile.paths?.[pe[1]];   // a route's last point (the movers' tailgate,
    if (pp?.length) { const q = pp[pp.length - 1]; return new THREE.Vector3(q.x, q.y ?? 0, q.z); }   // whatever its number)
    if (nodeCentre[name] === undefined) {
      const o = ENV?.scene.getObjectByName(name);
      nodeCentre[name] = o ? new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()) : null;
    }
    return nodeCentre[name];
  };
  const sceneSound = sceneFile.sound ? new SceneSound({ sound, cfg: sceneFile.sound, where: soundWhere,
    listener: () => ({ pos: player.pos, yaw: player.yaw }), test: (c) => test(c, S.id, store),
    talking: () => document.body.classList.contains('talking'),
    bodies: (who) => (routes ? routes.bodies.filter((B) => B.R.who === who && !B.hidden && B.f.group.visible).map((B) => B.f.group.position) : []),
    people: (who) => (routes ? routes.bodies.filter((B) => B.R.who === who && !B.hidden && B.f.group.visible).map((B) => ({ key: B.f.def.id, pos: B.f.group.position, loaded: !!B.box?.visible })) : []),
    warn: (m) => problems.warn(m) }) : null;
  // A WALKING VILLAGER'S STEP (2026-11-28; the author: "good for the new sounds"): the ecologist on her walk, the resident walking
  // out after her goodbye. Another person's step (sound.js walker_step), placed where they are by the scene sound's law
  // (scenesound.js playRecipe; a scene with no sound: block gets a placer of its own), not the player's own step in the
  // middle. ui_style.yaml sound.walker_step: ref_m, max_m, gain_by (a person's own gain: she is the one followed). ?steps=0: as before
  const stepPlacer = sceneSound || new SceneSound({ sound, cfg: {}, where: soundWhere, listener: () => ({ pos: player.pos, yaw: player.yaw }), warn: (m) => problems.warn(m) });
  villagerStep = (f, pos) => {
    if (sound.off.has('walker_step')) return false;
    const W = { ref_m: 2, max_m: 9, ...(style.sound?.walker_step || {}) };
    const sf = surfaceAt(new THREE.Vector3(pos.x, pos.y + (walker?.eye ?? PL.eye_m), pos.z));   // (surfaceAt looks down from the eye)
    stepPlacer.playRecipe('walker_step', pos, { ref_m: W.ref_m, max_m: W.max_m, gain: W.gain_by?.[f.def.id] ?? 1 }, { side: f.side ? 1 : 0, surface: sf === 'grass' ? 'grass' : undefined });
    return true;
  };
  if (sceneFile.sound) for (const [k, slot] of Object.entries({ ...sceneFile.sound.cues, ...Object.fromEntries(Object.values(sceneFile.sound.emitters || {}).flatMap((c) => [].concat(c.slot || [], c.alternate || []).map((x) => [x, x]))) }))
    if (!manifest?.entries?.some((e) => e.id === slot) && !PLACEHOLDER_SLOTS.includes(slot)) problems.warn(`sound: ${k} -> ${slot}: no such slot in media/manifest.json, nor a generated one (sound.js)`);
  // a new game from the notebook (the author, 2026-11-15): every page's saved progress is forgotten and the game starts
  // again at the 1982 scene (from the baked present: the page it was jumped from, ?from=)
  // (r38, 2026-12-10; note_by: claude; the author: "a clean New Game for each reviewer") A NEW GAME, wherever it is asked for (the
  // notebook, the headset's Menu and notebook, the end card, the dev panel): always 1982 with the present baked and the ordinary
  // settings (flags.js newGameQuery: not the scene's `from`, none of a test link's switches), `xr` kept on the headset page. The
  // headset's session is ended through its owner first (as Exit VR), then this run is forgotten (flags.js clearPlaythrough: the
  // diagnostics kept) and the page goes; the next page forgets once more (?newgame) before it reads its save
  let newGameGoing = false;
  const newGame = async (why = 'notebook') => {
    if (newGameGoing) return; newGameGoing = true;
    BOOT.event('new-game', why); XR?.log?.add?.('new-game', why);
    if (XR?.presenting) {
      if (xrUI?.book.open) { if (xrUI.book.menuOnly) xrUI.book.hide(); else notebook.close(); }
      BOOT.event('xr-end-asked', `New game (${why})`);
      try { await Promise.race([XR.endOwned(`New game (${why})`), sleep(4000)]); } catch (e) { /* ended or failed: the page goes anyway */ }
    }
    store.reset(); clearPlaythrough();
    goTo(newGameQuery(params.has('xr')));
  };
  // the key map (the author, 2026-11-16; game/src/keymap.js): the small map while playing, the big one on the notebook's
  // Map tab. Only on a real scene (an environment in the shared origin); ?keymap=0 leaves it out. Without its files
  // (game/assets/keymap/) it stays off and the notebook has no tabs
  ldSub('Opening the key map'); await ldYield();
  const keymap = ENV && params.get('keymap') !== '0' ? await KeyMap.create(stage, { style, base: new URL('../assets/keymap/', import.meta.url) }) : null;
  // the small map's turning (the author, 2026-11-28: "key map should actually have our arrow always pointed up, like grand theft
  // auto 6 keymap, even if north isnt up. reexamine"): ?maprot=head | north overrides ui_style.yaml (siteplan / stlplan north_up)
  if (keymap && params.get('mapahead') !== null && isFinite(+params.get('mapahead'))) keymap.cfg.minimap.ahead = Math.max(0, Math.min(0.8, +params.get('mapahead')));
  if (keymap && ['head', 'north'].includes(params.get('maprot'))) { const nu = params.get('maprot') === 'north'; keymap.cfg.siteplan.north_up = nu; if (keymap.cfg.stlplan) keymap.cfg.stlplan.north_up = nu; }
  if (keymap && params.get('edge') === '1') keymap.edgeOn = true;
  // ground mist over the grass and round the trunks (the author, 2026-11-17; game/src/groundmist.js): a scene file's
  // atmosphere.ground_mist; off where the era has no fog (the present)
  const mist = atmo && walker && sceneFile.atmosphere?.ground_mist && params.get('mist') !== '0'
    ? new GroundMist({ scene, collider: walker.col, cfg: sceneFile.atmosphere.ground_mist, fogColour: () => scene.fog?.color, isHard: (() => {
      // no mist on hard ground (the author, 2026-11-17: "only ground and lawn"): the traced 1982 roads, yards, paths and
      // tracks near the site (the key map's ground.json); the forecourt paving is left out by its mesh name
      // (roads, footpaths and tracks only: 'yard (open ground)' is earth, and covers much of the lawn's tracing)
      const H = (keymap?.ground?.['1982-12']?.surfaces || []).filter(h => /road|footpath|track/i.test(h.kind || '')), o = keymap?.data?.origin, e = keymap?.data?.extent;
      if (!H.length || !o) return () => false;
      const inP = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
      return (x, z) => { const mx = x + o.E - e.E0, my = e.N1 - o.N + z; return H.some(h => inP(h.poly, mx, my)); };
    })() }) : null;
  if (mist?.count != null) console.info(`ground mist: ${mist.count} cards`);   // the small map's edge marker, to compare (2026-11-17)
  // ---- GUIDE (missions, 2026-11-27) ---- the mission list of the whole game (story/missions.yaml, game/src/missions.js):
  // the notebook's "To do" page, the line "Next: ..." and the goals' words. Without the file the game plays as before
  // (a warning); ?guide=0 leaves it out, to compare
  ldSub('Reading what there is to do');
  const missions = params.get('guide') === '0' ? null : await Missions.load(new URL('story/missions.yaml', ROOT), { store, sceneId: S.id, era: () => era, xr: !!XR })
    .catch((e) => { problems.warn(`story/missions.yaml: ${e.message || e} (no mission list, no "Next" line)`); return null; });
  // ---- /GUIDE ----
  // ---- PUZZLE (2026-11-27) ---- "Whose land?" (the author, after the presentation: "can a small puzzle be included for
  // interactivity?"): a matching page in the notebook, four papers and the four who hold them (game/src/puzzle.js; words,
  // sources and tiers: story/puzzles/pz-tenure.yaml; note_by: claude). Made only on a page whose era is the present: it names
  // 1905 to 2024 together, so the December 1982 scenes never have it. Without the file the game plays as before (a warning);
  // ?puzzle=0 leaves it out, ?puzzle=open opens it as the scene starts
  const puzzle = era !== 'present' || params.get('puzzle') === '0' ? null
    : await Puzzle.load(new URL('story/puzzles/pz-tenure.yaml', ROOT), { store, sound, owner: S.id, lens: () => lens, toast: (h) => toast(h) })
      .catch((e) => { problems.warn(`story/puzzles/pz-tenure.yaml: ${e.message || e} (no puzzle page)`); return null; });
  for (const m of puzzle?.problems || []) problems.error(`story/puzzles/pz-tenure.yaml: ${m}`);
  // ---- /PUZZLE ----
  const notebook = new Notebook(stage, {
    store, sound, title: S.title, onNewGame: () => newGame('notebook'), missions, next: () => nxHud?.line,   // (missions, next: GUIDE, 2026-11-27: the list, and the step the line on screen shows)
    paper: { ...(style.notebook || {}), fonts: style.fonts },   // the exercise book's colours (ui_style.yaml notebook, 2026-11-17)
    tabs: (keymap ? [{ id: 'map', label: 'Map', wide: true, render: (el) => keymap.renderFull(el) }] : []).concat(puzzle ? [puzzle.tab()] : []),   // (.concat: PUZZLE, 2026-11-27, its page as the last tab)
    cast: [],
    // records found with the lens among this era's people (2026-11-28): one per distinct lens beat (dialogue.js lensRecords)
    records: () => {
      const recs = Object.values(cast).filter(d => d.character.epoch === era).flatMap(lensRecords);
      return { found: recs.filter(ids => ids.some(i => store.has(recFlag(i)))).length, total: recs.length };
    },
    hint: () => {
      const d = sceneFile.doors?.door_exit;
      if (!d) return '';
      if (store.has(`${S.id}.door_exit_open`)) return d.opened_toast ? `${d.opened_toast}.` : 'The door is open.';
      return test(d.opens_if, S.id, store) ? 'The door should open for you now.' : (d.hint || '');
    },
  });
  // ---- PUZZLE (2026-11-27) ---- the notebook it opens in; its page added to the notebook as any other (the game's sound and toast)
  puzzle?.attach(notebook, { ready: () => started && !convo && !busy && !memory, add: (page) => { if (notebook.add(page)) { sound.play('notebook_add'); toast(`Notebook: <b>${page.title.replace(/</g, '&lt;')}</b>`); } } });
  // ---- /PUZZLE ----
  const overheard = new Overheard(stage, { glossary });
  const guide = new Overheard(stage, { glossary });   // a standing line over a guide's head (scene knock.guide: the ecologist, 2026-11-25)
  guide.el.classList.add('oh-guide'); guide.minFade = 0.75;
  const prompt = document.createElement('div');
  prompt.className = 'prompt'; prompt.hidden = true;
  prompt.innerHTML = '<kbd>E</kbd><span></span><i class="prompt-eye" hidden title="More to hear with the lens (L)"></i>';   // the eye: this person has a record not found yet (2026-11-28)
  stage.appendChild(prompt);
  const fade = document.createElement('div'); fade.className = 'fade'; stage.appendChild(fade);
  // waypoints (scene file waypoints:): an icon over a marker, outdoors, until a flag is set; at the screen's edge
  // when the marker is out of view
  const DOOR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V8a6 6 0 0 1 12 0v13" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 21h18" stroke="currentColor" stroke-width="2"/><circle cx="14.5" cy="14" r="1.2" fill="currentColor"/></svg>';
  const wps = (sceneFile.waypoints || []).map((w) => {
    const el = document.createElement('div');
    el.className = 'waypoint'; el.hidden = true;
    el.innerHTML = `${DOOR_ICON}<span></span><small></small>`;
    el.querySelector('span').textContent = w.label || w.marker;
    stage.appendChild(el);
    return { ...w, el };
  });
  // toasts queue 1.5 s apart (four notebook pages no longer land at once), below the preview badge if there is one
  const toastQ = [];
  let toastBusy = false;
  const toastNext = () => {
    const html = toastQ.shift();
    if (html === undefined) { toastBusy = false; return; }
    toastBusy = true;
    const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = html;
    if (stage.querySelector('.badge')) t.style.top = '58px';
    stage.appendChild(t);
    setTimeout(() => t.classList.add('hide'), 2400); setTimeout(() => t.remove(), 2900);
    setTimeout(toastNext, 1500);
  };
  const toast = (html) => { toastQ.push(html); if (!toastBusy) toastNext(); };

  // memory video: plays the manifest's file, or a placeholder card until one exists
  const memEl = document.createElement('div'); memEl.className = 'mem'; memEl.hidden = true; stage.appendChild(memEl);
  let memory = null;
  // under: lines shown under the picture while it plays (a dialogue line's under_video: { from_s, until_s }; the author,
  // 2026-11-27: "go with split"): Cantonese over English, no name, no typing. Resolves with the ids of those that were up
  // for UNDER_SEEN_S or to their end, so a film skipped early leaves its line to the text box
  const UNDER_SEEN_S = 2.5;
  // A FILM THAT CANNOT PLAY, IN A HEADSET (Quest r3, 2026-11-30; note_by: claude): its file failing, or the browser refusing
  // to start it even muted, closed the film at once and the player was back in the world having seen nothing. In a headset
  // it is held on the film's screen instead (xr.js XRFilm's card): Retry (the file asked for again), Play (refused: started
  // by the player's own trigger), and Continue / Skip, which ends it as failed (never recorded as seen). On the desktop, as
  // before: given up at once. xrUnseen: in a headset, a film that never showed a picture (skipped while loading, failed) is
  // not a film watched
  const filmTrouble = (video, kind, { giveUp, retry = true } = {}) => {
    if (!XR?.presenting) { giveUp(); return; }
    // (a missing or broken file refuses play() too, and that can come before its error: a media error is always 'failed')
    if (video.error || (kind === 'blocked' && video.networkState === 3)) { kind = 'failed'; retry = true; }
    if (video.xrStatus?.kind === 'failed' && kind === 'blocked') return;
    console.warn(`xr film: ${kind}`, video.currentSrc || video.src);
    video.xrStatus = { kind, skip: giveUp,
      retry: retry && (() => { video.xrStatus = null; const u = video.src; video.removeAttribute('src'); video.load(); video.src = u; video.load(); video.play()?.catch(() => filmTrouble(video, 'blocked', { giveUp })); }),
      play: () => { video.xrStatus = null; video.play()?.catch(() => { video.muted = true; video.play()?.catch(() => filmTrouble(video, 'failed', { giveUp })); }); } };
  };
  // ONE RESULT PER PLAYBACK (Quest r4, 2026-11-30; note_by: claude): was this film seen? Kept on the video itself, read before
  // it is taken down, the same for every way a film ends (its natural end, a skip, an error, leaving the headset): shown in a
  // headset (video.xrSession) and never pictured there (video.xrPictured, xr.js XRFilm) nor played on the desktop page
  // (video.deskSeen) is unseen: its media time reaching the end does not make it watched
  const filmWatch = (video) => {
    video.addEventListener('timeupdate', () => { if (!XR?.presenting && video.currentTime > 0.5) video.deskSeen = true; });
    return video;
  };
  const filmUnseen = (video) => !!video && (!!video.error || (!!video.xrSession && !video.xrPictured && !video.deskSeen));
  const xrUnseen = filmUnseen;   // (r3's name, the skips below)
  // A 360 MEMORY (manifest projection: equirect; 2026-12-02, note_by: claude; the author, 2026-12-01: the busy Shek Tsai Leng,
  // "VR only", shown by the resident before her goodbye): around the player in a headset (film360.js kind 'story': starts by
  // itself, Skip / B, back to the conversation at its end), its centre where the player faces. Off a headset its flat cut
  // plays instead (manifest `flat`; the author, 2026-12-03: "the desktop version flat video to desktop game"); a 360 film
  // with no flat cut is not played off a headset, so the conversation simply goes on
  const playMemory = (id, opts = {}) => {
    const e = manifest.entries.find(x => x.id === id);
    if (e?.projection === 'equirect') return !XR?.presenting && e.flat ? playMemoryFlat(e.flat, opts) : playMemory360(e);
    return playMemoryFlat(id, opts);
  };
  const playMemory360 = (e) => new Promise((resolve) => {
    const still = manifest.entries.find(x => x.id === e.still && x.local);
    if (!XR?.presenting || !xr360 || xr360.active || !e.local || !still) {
      console.info(`memory ${e.id}: a 360 film, played only in a headset (${!XR?.presenting ? 'no headset' : !e.local || !still ? 'its media missing' : 'no 360 player'})`);
      resolve(new Set()); return;
    }
    if (xrUI?.book.open) { if (xrUI.book.menuOnly) xrUI.book.hide(); else notebook.close(); }
    music.duck((e.duration || 15) + 1, { to: 0.04, back: 1.5 });
    xr360.open({ still: new URL(still.local, ROOT).href, video: new URL(e.local, ROOT).href, camera, session: renderer.xr.getSession?.() || null,
      refSpace: renderer.xr.getReferenceSpace?.() || null, title: e.shows_date ? `Shek Tsai Leng, ${e.shows_date}` : '', kind: 'story', autoplay: true, endHoldS: 0.5,
      onDone: (r) => { music.duck(0, { to: 1, back: 1.5 }); console.info('xr 360 memory:', e.id, r); resolve(new Set()); } });
    XRD.note?.(`360 memory ${e.id}`); console.info('xr 360: memory', e.id);
  });
  const playMemoryFlat = (id, { under = [] } = {}) => new Promise((resolve) => {
    const e = manifest.entries.find(x => x.id === id) || { id, duration: 4 };
    const seen = new Set();
    // look: plain (manifest): the author's own present-day footage (Long Valley, 2026-11-25: "go with A and add the film
    // cue to the game"), not a memory: no sepia, grain, vignette or memory chime; it fades in over the game (0.5 s) and
    // out to it (0.9 s), with its place and date in a corner (caption)
    // frame: window (manifest; the author, 2026-11-27: the film "is jarring and not cut smoothly ... see if a fade in will
    // work better. or maybe not a full screen window, but the same window size as when the soy sauce cut scene plays"): the
    // picture in a window of about the size the soy film's dark edge leaves, over the game darkened behind it. The dark
    // comes up first (0.7 s) and the picture inside it more slowly (1.1 s); the picture leaves over its last 1.2 s, with
    // its sound, then the dark lifts (0.8 s)
    const plain = e.look === 'plain', win = plain && e.frame === 'window';
    if (!plain) sound.play('memory_start');
    memEl.classList.toggle('plain', plain); memEl.classList.toggle('win', win);
    memEl.style.transition = ''; memEl.style.opacity = plain ? '0' : '';
    memEl.hidden = false;
    if (plain) requestAnimationFrame(() => { memEl.style.transition = `opacity ${win ? 700 : 500}ms ease`; memEl.style.opacity = '1'; });
    // the text box (the line just said) steps out while a windowed film is up: it showed through the dark, behind the film's
    // own line (2026-11-27 check); it is back for the next line
    if (win) { textbox.el.style.transition = 'opacity 400ms ease'; textbox.el.style.opacity = '0'; }
    let timer, raf, video, box, finished = false;
    // a film with its own sound (manifest audio: true; the soy film's, the author, 2026-11-24: "the sound is fine to be
    // put in game") has the stage: the music and birds duck for its length, and come back early if it's skipped
    const own = !!(e.local && e.audio);
    if (own) music.duck((e.duration || 10) + 0.3, { to: 0.04, back: 1.5 });
    const done = () => {
      if (finished) return; finished = true;
      clearTimeout(timer); cancelAnimationFrame(raf); memory = null;
      const end = () => { video?.pause(); memEl.hidden = true; memEl.innerHTML = ''; memEl.style.transition = ''; memEl.style.opacity = '';
        if (win) { textbox.el.style.transition = ''; textbox.el.style.opacity = ''; }
        if (own) music.duck(0, { to: 1, back: 1.5 }); resolve(seen); };
      if (!plain) { end(); return; }
      const out = win ? 800 : 900;
      memEl.style.transition = `opacity ${out}ms ease`; memEl.style.opacity = '0'; setTimeout(end, out + 50);
    };
    memory = { skip: done };
    if (e.local) {
      video = document.createElement('video');
      video.src = new URL(e.local, ROOT); video.autoplay = true; video.playsInline = true; filmWatch(video);
      video.onended = done; video.onerror = () => { console.warn(`video ${id}: cannot play ${e.local}`); filmTrouble(video, 'failed', { giveUp: done }); };
      if (win) {
        box = document.createElement('div'); box.className = 'mem-win';
        const pic = document.createElement('div'); pic.className = 'mem-pic'; pic.append(video); box.append(pic); memEl.append(box);
        video.addEventListener('playing', () => requestAnimationFrame(() => { if (!finished) pic.classList.add('on'); }), { once: true });
        const watch = () => {   // the picture leaves with its sound, before the film's end
          if (finished) return;
          if (video.duration && video.currentTime > video.duration - 1.2) { pic.classList.add('off'); return; }
          raf = requestAnimationFrame(watch);
        };
        raf = requestAnimationFrame(watch);
      } else memEl.append(video);
      // a browser that won't start it with sound (no click yet, on a reload): muted rather than a frozen black frame
      video.play()?.catch(() => { if (memory?.skip !== done) return; video.muted = true; video.play().catch(() => filmTrouble(video, 'blocked', { giveUp: done, retry: false })); });
    } else {
      memEl.innerHTML = `<div class="mem-card"><div class="mem-title">A memory</div><div class="mem-meta"></div></div><div class="mem-grain"></div>`;
      memEl.querySelector('.mem-meta').textContent = `${id} -- placeholder: no video file yet${e.shows_date ? ` · shows ${e.shows_date}` : ''}. In the game this is an old-film-look clip under ~30 s.`;
      const dur = (e.duration || 4) * 1000, t0 = performance.now();
      const bar = document.createElement('div'); bar.className = 'mem-bar'; bar.innerHTML = '<i></i>'; memEl.append(bar);
      const step = () => { bar.firstChild.style.width = `${Math.min(100, (performance.now() - t0) / dur * 100)}%`; raf = requestAnimationFrame(step); };
      step();
      timer = setTimeout(done, dur);
    }
    if (!plain) memEl.insertAdjacentHTML('beforeend', '<div class="mem-vignette"></div>');
    if (plain && e.caption) { const c = document.createElement('div'); c.className = 'mem-caption'; c.textContent = e.caption; (box || memEl).append(c); }
    if (video && under.length) {
      const els = under.map((l) => {
        const d = document.createElement('div'); d.className = 'mem-line';
        if (l.zh) { const z = document.createElement('div'); z.className = 'mem-line-zh'; z.lang = 'zh-Hant'; z.textContent = l.zh; d.append(z); }
        if (l.en) { const n = document.createElement('div'); n.className = 'mem-line-en'; n.textContent = l.en; d.append(n); }
        return d;
      });
      const holder = document.createElement('div'); holder.className = 'mem-lines'; holder.append(...els); (box || memEl).append(holder);
      const tickUnder = () => {
        if (finished) return;
        const t = video.currentTime;
        under.forEach((l, i) => {
          const u = l.under_video, on = t >= u.from_s && t < u.until_s;
          els[i].classList.toggle('on', on);
          if (t >= Math.min(u.until_s, u.from_s + UNDER_SEEN_S)) seen.add(l.id);
        });
        requestAnimationFrame(tickUnder);
      };
      requestAnimationFrame(tickUnder);
    }
    memEl.insertAdjacentHTML('beforeend', '<div class="mem-skip">Space / Esc / click: skip</div>');
    memEl.onclick = done;
  });

  // the entrance film (2026-11-21, the author: "run the lady ho tung center entrance cutscene 240 frame at high quality and
  // put into the game"): the scene file's entrance_film { video, epoch, flag, end_pose: [x, y, z, yaw, pitch, fov], xfade_s }
  // plays once, the first time the player is inside the clinic's rooms (sound_room) in its era; its last frame is the game's
  // own view from end_pose, so the player is set there under the film and the film dissolves into live play. Full frame, no
  // memory filter (a pre-rendered cut scene, not a memory). Space / Esc / click skip it (to the same pose). ?film=now plays
  // it at the start (checks); ?film=off never.
  // 2026-11-24 (the author: "the cut scene should end at the entrance where the player walked in"): a film may also give
  // start_pose (its first frame's view), at (a marker, the door it is entered by) + radius_m, glide_s and xfade_in_s. Then it
  // plays only on the step in through that door (tick, below); the player is glided to start_pose (a step, ~0.5 s), the
  // film fades in over that same view, and with end_pose = start_pose it fades out where the player walked in
  const filmEl = document.createElement('div'); filmEl.className = 'film'; filmEl.hidden = true; stage.appendChild(filmEl);
  const filmGlide = (sp, dur) => new Promise((done) => {
    if (XR?.presenting) dur = 0;   // a headset: never a glide (comfort); set there at once, under the film's screen
    if (!sp) { done(); return; }
    if (sp[5]) { camera.fov = sp[5]; camera.updateProjectionMatrix(); }
    const to = new THREE.Vector3(sp[0], sp[1], sp[2]);
    if (player.pos.distanceTo(to) > 3 || !(dur > 0)) {   // ?film=now (from the start spot): set there, no glide through walls
      player.pos.copy(to); player.yaw = sp[3]; player.pitch = sp[4]; done(); return;
    }
    let dy = sp[3] - player.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    turn = { y0: player.yaw, p0: player.pitch, dy, dp: sp[4] - player.pitch, t: 0, dur, resolve: done, pos0: player.pos.clone(), pos1: to };
  });
  // opts.move false (the notebook's replay): nobody is moved (no start or end pose), the film's own fades kept
  const playFilm = (F, opts = {}) => new Promise(async (resolve) => {
    const move = opts.move !== false;
    const e = manifest.entries.find(x => x.id === F.video);
    if (!e?.local) { problems.warn(`entrance film ${F.video}: no local file in media/manifest.json`); resolve(false); return; }
    const ep = F.end_pose, xf = (F.xfade_s ?? 1.0) * 1000, xin = (F.start_pose ? (F.xfade_in_s ?? 0.5) : 0) * 1000;
    const toPose = () => {
      if (!ep || !move) return;
      player.pos.set(ep[0], ep[1], ep[2]); player.yaw = ep[3]; player.pitch = ep[4];
      if (ep[5]) { camera.fov = ep[5]; camera.updateProjectionMatrix(); }
    };
    if (move) await filmGlide(F.start_pose, F.glide_s ?? 0.5);
    filmEl.innerHTML = ''; filmEl.hidden = false; filmEl.style.transition = ''; filmEl.style.opacity = xin ? '0' : '1';
    const video = document.createElement('video');
    // the film's first frames hold the start pose: it fades in over the live view once it is really playing
    if (xin) video.addEventListener('playing', () => requestAnimationFrame(() => {
      if (filmEl.style.transition) return;                           // skipped already: finish() owns the fade
      filmEl.style.transition = `opacity ${xin}ms ease`; filmEl.style.opacity = '1';
    }), { once: true });
    video.src = new URL(e.local, ROOT); video.autoplay = true; video.playsInline = true; video.preload = 'auto';
    filmWatch(video); filmEl.append(video);
    filmEl.insertAdjacentHTML('beforeend', '<div class="mem-skip">Space / Esc / click: skip</div>');
    let ended = false;
    // failed: the film could not play (its file, the browser refusing it even muted): the view is put back the same way, but it
    // resolves false, so it is not recorded as seen and plays on the next step in (2026-11-30; was resolve(true) either way)
    const finish = async (failed = false) => {
      if (ended) return; ended = true; memory = null;
      // the people deferred behind this film (deferred_cast) are not all here yet: the film's last frame holds, with a quiet
      // line, until they are (at most 90 s), so nobody walks into a hall of empty benches
      if (pendingCrowd()) {
        const wait = setTimeout(() => filmEl.insertAdjacentHTML('beforeend', '<div class="mem-skip film-wait">The rooms are still loading…</div>'), 400);
        video.pause(); video.xrStatus = { kind: 'held', text: 'The rooms are still loading…', skip: false };   // (the headset's screen says so too)
        await Promise.race([startDeferred(), new Promise((r) => setTimeout(r, 90000))]); clearTimeout(wait); video.xrStatus = null;
      }
      toPose();                                                      // under the film's last frame: the same view
      filmEl.querySelectorAll('.mem-skip').forEach((n) => n.remove());
      requestAnimationFrame(() => { filmEl.style.transition = `opacity ${xf}ms ease`; filmEl.style.opacity = '0'; });
      setTimeout(() => { video.pause(); filmEl.hidden = true; filmEl.innerHTML = ''; resolve(!failed); }, xf + 60);
    };
    memory = { skip: () => finish(xrUnseen(video)) };   // (a headset: skipped before any picture showed is not seen)
    video.onended = () => finish(filmUnseen(video));   // (its natural end: seen only if it was shown; Quest r4)
    video.onerror = () => { console.warn(`film ${F.video}: cannot play ${e.local}`); filmTrouble(video, 'failed', { giveUp: () => finish(true) }); };
    filmEl.onclick = () => finish(false);
    // a browser that refuses sound before a gesture still shows the film, muted (the autoplay rule)
    const pr = video.play(); if (pr?.catch) pr.catch(() => { video.muted = true; video.play().catch(() => filmTrouble(video, 'blocked', { giveUp: () => finish(true), retry: false })); });
  });
  const filmTarget = (fv, box) => {
    let t = 1;
    if (box.style.opacity !== '') t = Math.min(t, +box.style.opacity || 0);
    const pic = fv.closest('.mem-pic'); if (pic) t = Math.min(t, pic.classList.contains('on') && !pic.classList.contains('off') ? 1 : 0);
    if (box.classList.contains('ending')) t = Math.min(t, box.classList.contains('on') && !box.classList.contains('card') ? 1 : 0);
    return t;
  };
  let filmSeen = false, filmWasIn = null, filmLastPos = null;   // filmWasIn: the player was inside the rooms last frame (null: not known yet)
  // the entrance film again, from the headset notebook's Controls page (Quest r3, 2026-11-30; note_by: claude): r2 / s played it in
  // a headset with no picture (the screen's texture never uploaded) and recorded it seen. Played where the player stands (no
  // start or end pose: nobody is moved), its flag untouched, nothing else changed (the people, the doors, the story's flags)
  // (Quest r5, 2026-12-01; note_by: claude) also the FIRST viewing for a player who never got it at the door (hands only, the
  // author: the Y instructions could not be followed): seen once it plays through (its flag set, as at the door); again: no
  // story effect. A failed or unseen playing stays to be watched
  const replayEntrance = () => {
    const EFm = sceneFile.entrance_film, flag = EFm?.flag || 'game.seen_entrance_film', first = !!EFm && !store.has(flag);
    if (!EFm || convo || busy || memory) { toast('Not now: finish what you are doing first.'); return false; }
    notebook.close(); if (xrUI?.book.open) xrUI.book.hide(); busy = true; filmSeen = true;
    music.duck((EFm.duck_s ?? 11), { to: 0.04, back: 1.5 });
    (use360() ? play360Story(EFm, { move: false }) : playFilm(EFm, { move: false })).then((ok) => { busy = false; if (ok && first) store.set(flag); else if (first) filmSeen = false; });   // (its own fades, as at the door; not seen: the door may play it again)
    return true;
  };
  // THE ENTRANCE FILM IN 360 IN A HEADSET (2026-12-02; note_by: claude; the author, after the r8 Quest test: "The 360 plays with
  // sound, full 360 camera. can we put it in the main vr game session? ... just have it auto play when we enter with sound"):
  // in a headset, in 1982, the step in through the front door (and the menu's "Watch the entrance film") plays the 360 film
  // (film360.js kind 'story') in place of the flat one: around the player, with its score, starting by itself; its centre along
  // the building's axis (the start pose's yaw), so its hall lies on the real one; Skip on its card or B. At its end (after the
  // rooms' people, if still loading) the player stands at the doorway (move: the end pose's place, never the head's facing).
  // Seen as the flat film is: once it has shown a picture. ?film360=0: the flat film in the headset as before. The desktop: flat
  const use360 = () => !!(XR?.presenting && xr360 && F360.film && F360.still && era === '1982-12');
  const play360Story = (F, { move = true } = {}) => new Promise((resolve) => {
    const ep = F.end_pose;
    xr360.open({ still: new URL(F360.still.local, ROOT).href, video: new URL(F360.film.local, ROOT).href, camera, session: renderer.xr.getSession?.() || null,
      refSpace: renderer.xr.getReferenceSpace?.() || null, title: 'December 1982', kind: 'story', autoplay: true, yawWorld: F.start_pose?.[3] ?? null, endHoldS: 0.5,
      beforeReturn: () => (pendingCrowd() ? startDeferred() : null),
      onDone: (r) => { if (move && ep && r.pictured) player.pos.set(ep[0], ep[1], ep[2]); console.info('xr 360 entrance film:', r); resolve(!!r.pictured); } });
    XRD.note?.('360 entrance film'); console.info('xr 360: the entrance film (story)');
  });

  ldSub('Setting up the doors');   // (r27 boundary)
  // ---------- doors ----------
  // in the present the welfare centre is closed: its doors stay shut (the author, 2026-11-12)
  const door = { cfg: sceneFile.doors?.door_exit, open: store.has(`${S.id}.door_exit_open`) && !store.has('game.present'), angle: 0, passed: false };
  if (door.open) { door.angle = 1.75; doorPivot.rotation.y = door.angle; }
  // a real scene: the door is the marker door_exit (facing out); its leaves (scene file doors: door_exit: leaves) are
  // the model's own meshes, turned shut about their hinges while it's locked and swung back to the model's pose when
  // it opens. Shut, an invisible line across the doorway stops the player.
  const dm = sceneFile.markers?.door_exit;
  const doorAt = dm ? new THREE.Vector3(dm.x, dm.y ?? 0, dm.z) : new THREE.Vector3(0, 0, WALL_Z);
  const doorF = dm && ENV ? new THREE.Vector3(Math.sin(rad(dm.face)), 0, -Math.cos(rad(dm.face))) : new THREE.Vector3(0, 0, -1);
  const doorL = new THREE.Vector3(-doorF.z, 0, doorF.x);
  const leaves = [];
  if (ENV) for (const name of door.cfg?.leaves || []) {
    const mesh = ENV.scene.getObjectByName(name);
    if (!mesh) { problems.warn(`door_exit: leaf ${name} is not in ${S.environment}`); continue; }
    const box = new THREE.Box3().setFromObject(mesh);
    const ends = (box.max.x - box.min.x) > (box.max.z - box.min.z)
      ? [new THREE.Vector3(box.min.x, 0, (box.min.z + box.max.z) / 2), new THREE.Vector3(box.max.x, 0, (box.min.z + box.max.z) / 2)]
      : [new THREE.Vector3((box.min.x + box.max.x) / 2, 0, box.min.z), new THREE.Vector3((box.min.x + box.max.x) / 2, 0, box.max.z)];
    ends.sort((a, b) => b.clone().sub(doorAt).dot(doorF) - a.clone().sub(doorAt).dot(doorF));   // the hinge: the end nearest the outside
    const [hinge, tip] = ends;
    const leafDir = tip.clone().sub(hinge).normalize();
    const shutDir = doorAt.clone().sub(hinge).setY(0); shutDir.addScaledVector(doorF, -shutDir.dot(doorF)).normalize();   // across the doorway
    const shut = Math.atan2(leafDir.z, leafDir.x) - Math.atan2(shutDir.z, shutDir.x);   // rotation.y that turns leafDir onto shutDir
    const pivot = new THREE.Group(); pivot.position.set(hinge.x, 0, hinge.z);
    mesh.parent.add(pivot); pivot.attach(mesh);
    mesh.traverse((o) => { o.userData.noCollide = true; });   // it moves: the shut-door line stands in for it
    const s0 = Math.atan2(Math.sin(shut), Math.cos(shut));
    // open_extra_deg (scene file): swing on past the model's pose, back against the wall, out of the way (the author, 2026-11-12)
    leaves.push({ pivot, shut: s0, extra: -Math.sign(s0) * rad(door.cfg?.open_extra_deg || 0) });
  }
  const setLeaves = (k) => { for (const l of leaves) l.pivot.rotation.y = l.shut * (1 - k) + l.extra * k; };   // k: 0 shut, 1 open
  setLeaves(door.open ? 1 : 0);
  const sideOfDoor = (p) => p.clone().sub(doorAt).setY(0).dot(doorF);   // > 0 outside

  // light cards (ANALOGUE tier, a drawing choice): warm daylight in the open exit door and on the corridor floor
  // inside it (review decision 8), and a line of warm light under the shut Treatment Room door (door_treatment, decision 6)
  const glowTex = (kind) => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128;
    const g = c.getContext('2d');
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
      const u = x / 63, v = y / 127, side = Math.sin(Math.PI * u) ** 0.8;
      const a = kind === 'card' ? side * Math.sin(Math.PI * Math.min(1, v * 1.15)) ** 0.5 : side * (1 - v) ** 2.2;   // floor: bright at the door (v = 0)
      g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; g.fillRect(x, y, 1, 1);
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const glow = (w, h, kind, colour) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: glowTex(kind), color: colour,
      transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, toneMapped: false }));
    m.userData.noCollide = true; m.renderOrder = 6; m.raycast = () => {};
    scene.add(m); return m;
  };
  const exitGlow = [];
  if (ENV && dm && door.cfg?.line !== false) {
    const inward = doorF.clone().negate();
    const card = glow(1.5, 2.5, 'card', 0xffd49a);           // the doorway itself, just inside the leaves
    card.position.copy(doorAt).addScaledVector(inward, 0.12).add(new THREE.Vector3(0, 1.3, 0));
    card.lookAt(card.position.clone().add(inward));
    const floor = glow(1.5, 4.0, 'floor', 0xffc98a);         // the spill along the floor, fading into the corridor
    floor.position.copy(doorAt).addScaledVector(inward, 2.0).add(new THREE.Vector3(0, 0.012, 0));
    floor.rotation.set(-Math.PI / 2, 0, Math.atan2(inward.x, inward.z));   // the texture's bright end towards the door
    exitGlow.push([card, 0.32], [floor, 0.5]);
  }
  const setExitGlow = (k) => { for (const [m, peak] of exitGlow) m.material.opacity = peak * k; };
  setExitGlow(door.open ? 1 : 0);
  const d8 = sceneFile.markers?.door_treatment;
  const d8Glow = ENV && d8 ? glow(1.3, 0.7, 'floor', 0xffbe7a) : null;
  if (d8Glow) {
    const f8 = new THREE.Vector3(Math.sin(rad(d8.face)), 0, -Math.cos(rad(d8.face)));   // towards the hall
    d8Glow.position.set(d8.x, (d8.y ?? 0) + 0.012, d8.z).addScaledVector(f8, 0.35);
    d8Glow.rotation.set(-Math.PI / 2, 0, Math.atan2(f8.x, f8.z));
    d8Glow.material.opacity = 0.55;
  }

  // the present's files into the browser's cache while the player is still in 1982 (the exit door has opened): most of
  // the load is done before the jump (the author, 2026-11-25, group 4: "do all", from work/mockup/group4/). One file at a time, low priority; the glb's own JSON names its lightmaps
  let presentFetched = false, presentFetchDone = false;   // done: the present's files are in the browser's cache (the jump waits on it)
  let presentPrefetchUrl = null;   // the model prefetched (the checks read it: __test.prefetch)
  const prefetchPresent = async () => {
    if (presentFetched || !PRESENT_PAGE || params.get('prefetch') === '0') return;
    presentFetched = true;
    try {
      const t0 = performance.now(), sf = await loadYaml(new URL(`${PRESENT_PAGE}.yaml`, location.href).href);
      // the model the present's page will load with this page's switches (?xr, ?xrlite: they travel with goBakedPresent), and
      // its folder: a headset prefetches the -xr copy and its lightmaps, light, sky and backdrop, never the desktop's glb first
      const R = await resolveEnvironment(sf.scene.environment, ROOT, params);
      const base = new URL(R.base), get = (u) => fetch(u, { priority: 'low' }).then((r) => r.arrayBuffer());
      presentPrefetchUrl = R.href;
      const glb = await get(R.href), n = new DataView(glb).getUint32(12, true), json = new TextDecoder().decode(new Uint8Array(glb, 20, n));
      const urls = new Set(['scene_light.json']);
      for (const m of json.matchAll(/"((?:lm|maps?|tex)\/[^"]+\.(?:webp|png|jpg|ktx2))"/g)) urls.add(m[1]);
      const light = await fetch(new URL('scene_light.json', base)).then((r) => r.json()).catch(() => ({}));
      for (const k of ['sky']) if (light[k]) urls.add(light[k]);
      // the backdrop as the atmosphere reads it (buildBackdrop): the scene file's atmosphere.backdrop.json, else scene_light.json's
      // backdrop (a file name), whose JSON names the image; both beside the glb. (Was light.backdrop.image, which no export
      // writes: the backdrop was never prefetched)
      const bdName = sf.atmosphere?.backdrop?.json || (typeof light.backdrop === 'string' ? light.backdrop : null);
      if (bdName) {
        urls.add(bdName);
        const bd = await fetch(new URL(bdName, base), { priority: 'low' }).then((r) => r.json()).catch(() => null);
        if (bd?.image) urls.add(bd.image);
      } else if (light.backdrop?.image) urls.add(light.backdrop.image);
      let bytes = glb.byteLength;
      for (const u of urls) { if (leavingPage) return; bytes += (await get(new URL(u, base).href).catch(() => new ArrayBuffer(0))).byteLength; }
      console.info(`prefetch: the present, ${urls.size + 1} files, ${(bytes / 1048576).toFixed(1)} MB in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) { console.warn('prefetch:', e); }
    finally { presentFetchDone = true; }
  };
  const openDoor = () => {
    if (door.open) return;
    door.open = true; prefetchPresent();
    store.set(`${S.id}.door_exit_open`);
    sound.play('door_open');
    toast(door.cfg?.opened_toast || 'The door opens');
  };
  // the time jump to the present shuts the exit door behind the player, under the flash: the building is closed now
  const shutDoor = () => {
    door.open = false; door.angle = 0; doorPivot.rotation.y = 0;
    setLeaves(0); setExitGlow(0);
    store.unset(`${S.id}.door_exit_open`);
  };

  ldSub('Setting up the things given');   // (r27 boundary)
  // ---------- things given, and the young tree (scene file items: and plant:; the author, 2026-11-15) ----------
  // The old woman gives the young star fruit tree, the farmer the bamboo and string; the player plants it at the end of
  // the walkway (read hs_tree_courtyard). Until then the baked sapling is hidden; the stake is drawn here (the 2026-11-13
  // bake merged its own into the shell: those triangles are dropped at load). Dramatised, as the sapling.
  // got: (DRAFT, 2026-11-24, the author: "follow verbal text dialogue of ocarina of time how they interact with objects ...
  // just to the point with some feeling. they are just on what we handle") an item with a got: line says it in the text
  // box as it comes into the player's hands, in place of the toast: within a talk between its lines, else as a box of its
  // own. Switched on for everyone the same day ("switch it on for everyone and push"); a got: with draft: true would
  // show only with ?draft=1
  const itemLine = (key, it) => {
    const G = it.got && params.get('itemtext') !== '0' && (!it.got.draft || params.get('draft') === '1') ? it.got : null;   // ?itemtext=0: the toast, as before (to compare)
    return G && { epoch: S.epoch, tier: 'dramatised', sl: [], ...G, cue: [], speaker: `item:${key}` };
  };
  const checkLine = (l, w) => {   // (the reads' checks, for lines kept outside reads and dialogue files)
    if (!/^dlg-[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/.test(l.id || '')) problems.error(`${w}: line id "${l.id}" must look like dlg-<scene>-001`);
    else if (lineIds.has(l.id)) problems.error(`${w}: line id ${l.id} is used twice (also in ${lineIds.get(l.id)})`);
    else lineIds.set(l.id, w);
    if (!l.en) problems.error(`${w} ${l.id}: no English text`);
    if (!Array.isArray(l.sl)) problems.error(`${w} ${l.id}: needs "sl" ([] if it states no fact)`);
  };
  for (const [k, it] of Object.entries(sceneFile.items || {})) if (it?.got) checkLine(it.got, `items ${k} got`);
  const giveItem = async (key) => {
    const it = sceneFile.items?.[key];
    if (!it) { console.warn(`give_item: no item ${key}`); return; }
    if (store.has(it.flag)) return;
    store.set(it.flag);
    // (r24, the author's Quest r23: "the soy-sauce-vat popup causes a substantial performance drop"; note_by: claude) the headset's
    // frame record tags this give's frames (the flash's 2.6 s: nbMark's window is 1.5 s after t) and its log says when, so the
    // next headset run shows whether its slow frames are these. A measurement only
    if (XR) { XR.nbMark = { note: `item ${key} given (flash, text box, layer swaps)`, t: performance.now() + 1100, k: 0 }; XR.log?.add?.('item', `${key} given`); }
    flashItem(key);
    if (sceneFile.sound?.item_jingle) { if (sceneFile.sound.item_duck) sound.duckBed?.(...sceneFile.sound.item_duck); sound.play(sceneFile.sound.item_jingle, { raw: true }); } else sound.play('item_get');   // item_jingle: the planting's own jingle, past the scene's muted cue (2026-11-26)
    const line = itemLine(key, it);
    if (!line) { toast(`You got <b>${String(it.name?.en || key).replace(/</g, '&lt;')}</b>.`); return; }
    if (convo && textbox.isOpen) { await textbox.say(line, hooks.speakerOf(line.speaker)); return; }
    const was = document.body.classList.contains('talking');
    document.body.classList.add('talking');
    convo = new Conversation({ id: line.speaker, character: { id: line.speaker }, name: line.title || it.name, start: [{ go: 'r' }],
      boxes: { r: { lines: [line], set: [], unset: [], end: true } }, notebook: {} }, { store, ui: textbox, hooks, entry: 'r' });
    renderDev();
    await convo.run();
    convo = null;
    if (!was) document.body.classList.remove('talking');
    renderDev();
  };
  const PLANT = sceneFile.plant && ENV && S.epoch !== 'present' ? sceneFile.plant : null;   // the 1982 side; the present only strips (below)
  // The young star fruit tree's maps (look 2b; the author, 2026-12-07, of the pop-up mockups: "actually option 2b robinia plus
  // normal looks fine"; then "maybe the bark also needs a detail pass like the stl skill?"; note_by: claude): botaniq's Robinia leaf
  // normal map, which the 1982 glb's young tree lacks, and its bark at 1024 x 2048 with its normal map (the glb's bark is 512 x 1024,
  // no normal), on the tree's own UVs. Read from a small glb the scene file names (items.<x>.flash.maps_glb for the pop-up,
  // plant.maps_glb for the planted tree; tools/blender/export_young_tree_leaf.py). RUNTIME PATCH young-tree-leaf-normal
  // (docs/runtime_patches.json): retires when a 1982 bake ships them (prompt_f_bake.py HERO_LEAF_NORMAL). ?flashlook=1 (or 0): the
  // old look, none of it; ?flashbark=0: the bark as shipped (to judge the bark alone). Analogue
  const FLASHLOOK_Q = params.get('flashlook'), FLASH_OLD = FLASHLOOK_Q === '1' || FLASHLOOK_Q === '0', FLASH_BARK = params.get('flashbark') !== '0';
  const youngMaps = (() => {
    const cache = {};
    return (url) => cache[url] ||= loadGlb(new URL(url, ROOT).href).then((g) => {
      const T = { leafN: null, barkMap: null, barkN: null }, an = renderer.capabilities.getMaxAnisotropy();
      g.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = [].concat(o.material)[0];
        if (/leaf/i.test(o.name)) T.leafN = m?.normalMap || null;
        if (/bark/i.test(o.name) && FLASH_BARK) { T.barkMap = m?.map || null; T.barkN = m?.normalMap || null; }
      });
      for (const t of Object.values(T)) if (t) t.anisotropy = an;
      if (!T.leafN) problems.warn(`${url}: no leaf normal map in it`);
      return T;
    }).catch((e) => { problems.warn(`${url}: ${e.message} (the young tree's leaves and bark as shipped)`); return {}; });
  })();
  let plantPivot = null, plantStake = null, plantAnim = false, plantFoot = null, plantPool = null, plantRing = null;
  let crateActor = null;   // DRAFT (crateact.js): the crate of empties picked up by hand (set below)
  let plantGround = null, plantTrunk = null, plantPoolMesh = null;   // DRAFT (plantact.js): the patch of turned earth as worked; the young tree's stem; the light pool's mesh
  // The farmer's hoe (鋤頭; the author, 2026-11-30; scene file items.hoe, plant.hoe). Drawn here, as the stake is: a worn wooden
  // handle, an iron head with a socket round the handle's foot and a blade at ~70 deg to it, rust, a bright worn edge and dry
  // earth on its lower half. Its frame: the head at the origin, the handle up +Y (handle_m), the blade out toward +Z and up by
  // lean (so that, the whole leaned onto a wall by lean about X, the blade lies flat). mat(kind, map): the caller's material
  // (the wall's copy is lit from the sapling's bake; the one in the player's hands, by the scene's lights). Analogue
  const hoeMaps = (() => {
    let maps = null;
    return () => {
      if (maps) return maps;
      let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      const wood = document.createElement('canvas'); wood.width = 64; wood.height = 512;
      let x = wood.getContext('2d'); x.fillStyle = '#9b7a52'; x.fillRect(0, 0, 64, 512);
      for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(${rnd() < 0.5 ? '90,62,36' : '178,146,104'},${0.12 + rnd() * 0.18})`; x.lineWidth = 0.6 + rnd() * 1.6;
        const u = rnd() * 64; x.beginPath(); x.moveTo(u, 0); x.bezierCurveTo(u + (rnd() - 0.5) * 6, 170, u + (rnd() - 0.5) * 6, 340, u + (rnd() - 0.5) * 4, 512); x.stroke(); }
      for (const [y0, y1] of [[0, 150], [330, 512]]) {   // the grips (v 0 = the top): darker, polished by hands
        const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, 'rgba(70,46,26,0)'); g.addColorStop(0.5, 'rgba(70,46,26,0.32)'); g.addColorStop(1, 'rgba(70,46,26,0)');
        x.fillStyle = g; x.fillRect(0, y0, 64, y1 - y0); }
      const iron = document.createElement('canvas'); iron.width = iron.height = 256;
      x = iron.getContext('2d'); x.fillStyle = '#34312e'; x.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 260; i++) { const r = 3 + rnd() * 16; x.fillStyle = `rgba(${rnd() < 0.6 ? '122,66,30' : '58,52,46'},${0.15 + rnd() * 0.3})`;
        x.beginPath(); x.ellipse(rnd() * 256, rnd() * 256, r, r * (0.5 + rnd()), rnd() * 3, 0, 7); x.fill(); }
      for (let i = 0; i < 70; i++) {   // dry earth toward the edge (the canvas's lower part)
        const r = 2 + rnd() * 8; x.fillStyle = `rgba(128,96,62,${0.3 + rnd() * 0.3})`; x.beginPath(); x.ellipse(rnd() * 256, 160 + rnd() * 72, r * 1.4, r, rnd() * 3, 0, 7); x.fill(); }
      x.fillStyle = 'rgba(150,146,138,0.8)'; x.fillRect(0, 244, 256, 12);   // the worn edge, bright
      maps = { wood: new THREE.CanvasTexture(wood), iron: new THREE.CanvasTexture(iron) };
      for (const t of Object.values(maps)) t.colorSpace = THREE.SRGBColorSpace;
      return maps;
    };
  })();
  const makeHoe = (mat, { handle_m = 1.15, lean = rad(20) } = {}) => {
    const M = hoeMaps(), g = new THREE.Group(); g.name = 'hoe';
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, handle_m, 10, 1).translate(0, handle_m / 2 + 0.01, 0), mat('wood', M.wood));
    const head = new THREE.Group();
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.028, 0.075, 10).translate(0, 0.03, 0), mat('iron', M.iron));
    // the blade: a trapezoid (0.13 m wide at the neck to 0.21 at the edge, 0.23 long, 6 mm thick), along +Z, then tipped up by lean
    const sh = new THREE.Shape(); sh.moveTo(-0.065, 0); sh.lineTo(0.065, 0); sh.lineTo(0.105, 0.23); sh.lineTo(-0.105, 0.23); sh.closePath();
    const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false });
    bg.rotateX(Math.PI / 2).translate(0, 0.003, 0.012);   // shape y -> +Z (along), depth -> -Y (thickness)
    { const uv = bg.attributes.uv, pa = bg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pa.getX(i) / 0.21 + 0.5, 1 - pa.getZ(i) / 0.245); }   // v 0 at the edge (the canvas's foot: flipY)
    bg.rotateX(-lean); bg.computeVertexNormals();
    const blade = new THREE.Mesh(bg, mat('iron', M.iron));
    head.add(sock, blade);
    g.add(handle, head);
    g.traverse((o) => { if (o.isMesh) { o.userData.noCollide = true; o.raycast = () => {}; o.castShadow = true; } });
    return g;
  };
  let plantHoe = null;   // the hoe against the wall (node plant_hoe)
  if (PLANT) {
    const tree = ENV.scene.getObjectByName(PLANT.tree);
    const mk = sceneFile.targets?.[PLANT.marker] || sceneFile.markers?.[PLANT.marker];
    const sx = PLANT.stake.E - 828000, sz = 841430 - PLANT.stake.N;   // CLAUDE.md section 5
    let ground = mk ? mk.y - 1.3 : 0;                                  // the marker stands 1.3 m over the spot
    if (tree) {
      tree.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(tree), c = box.getCenter(new THREE.Vector3());
      ground = box.min.y;
      plantPivot = new THREE.Group(); plantPivot.name = 'plant_pivot';
      plantPivot.position.set(c.x, ground, c.z);
      ENV.scene.add(plantPivot); plantPivot.updateMatrixWorld(true);
      plantPivot.attach(tree);                                         // grows from its foot (its vertices are in world space)
    } else problems.warn(`plant: no node ${PLANT.tree} in the scene (the preview model has none): the stake only`);
    plantFoot = new THREE.Vector3(sx, ground, sz);
    // the stake and its string (bamboo colour as prompt_f_dress_1982.young_tree's pf_bamboo, linear)
    const h = PLANT.stake.height_m || 1.9;
    plantStake = new THREE.Group(); plantStake.name = 'plant_stake';
    // a dry bamboo cane (2026-11-27, the author: "improve the graphics of the bamboo that you stake in"): a drawn texture at
    // ~1 px a millimetre (fibres along the culm, a node every ~28 cm with its dark ring, band and pale sheath scar, grey
    // weathering and flecks, earth on the foot), the nodes raised ~3 mm in the mesh, rounded by a fixed side light in its
    // vertex colours (it is lit as the baked sapling, unlit otherwise), the cut top hollow and dark. Drawn, no bake
    const cane = (() => {
      const R0 = 0.018, R1 = 0.014, SEG = 14, NODE = 0.28, rows = Math.ceil(h / 0.004);
      const geo = new THREE.CylinderGeometry(R1, R0, h, SEG, rows, false).translate(0, h / 2, 0);
      const pa = geo.attributes.position, nrm = geo.attributes.normal, col = new Float32Array(pa.count * 3);
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const nodes = []; for (let y = 0.07 + NODE * 0.6; y < h - 0.03; y += NODE * (0.88 + 0.24 * rnd())) nodes.push(y);
      const sun = new THREE.Vector2(0.7, 0.7).normalize();
      for (let i = 0; i < pa.count; i++) {
        const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), r = Math.hypot(x, z);
        if (Math.abs(nrm.getY(i)) > 0.9) { const k = y > h / 2 ? (r < R1 * 0.7 ? 0.25 : 0.8) : 0.5; col.set([k, k, k], i * 3); continue; }   // caps: the top hollow
        const d = Math.min(...nodes.map((n) => Math.abs(y - n)));
        const bulge = d < 0.008 ? 0.0032 * (1 - (d / 0.008) ** 2) : 0;              // the node's ring, raised ~3 mm
        if (bulge && r > 1e-4) { pa.setX(i, x * (1 + bulge / r)); pa.setZ(i, z * (1 + bulge / r)); }
        const ang = Math.atan2(z, x), side = 0.5 + 0.5 * Math.max(0, Math.cos(ang) * sun.x + Math.sin(ang) * sun.y);
        col.set([side, side, side], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
      // the texture: u round the culm (64 px), v along it (1 px = h / 2048)
      const W = 64, H2 = 2048, cv = document.createElement('canvas'); cv.width = W; cv.height = H2;
      const g = cv.getContext('2d'), py = (y) => H2 - y / h * H2;                // canvas y from height (m)
      const grd = g.createLinearGradient(0, H2, 0, 0);
      grd.addColorStop(0, '#b19a66'); grd.addColorStop(0.5, '#c2ab74'); grd.addColorStop(1, '#bba675');
      g.fillStyle = grd; g.fillRect(0, 0, W, H2);
      for (let k = 0; k < 420; k++) {                                              // fibres: thin long streaks, darker and paler
        const x0 = rnd() * W, y0 = rnd() * H2, len = 60 + rnd() * 380, dark = rnd() < 0.6;
        g.fillStyle = dark ? `rgba(92,74,40,${0.08 + rnd() * 0.16})` : `rgba(236,222,180,${0.08 + rnd() * 0.14})`;
        g.fillRect(x0, y0, 0.6 + rnd() * 1.2, len);
      }
      for (let k = 0; k < 26; k++) {                                               // grey weathering, soft blotches
        const x0 = rnd() * W, y0 = rnd() * H2, rr = 6 + rnd() * 22, gg = g.createRadialGradient(x0, y0, 0, x0, y0, rr);
        gg.addColorStop(0, `rgba(120,116,104,${0.25 + rnd() * 0.25})`); gg.addColorStop(1, 'rgba(120,116,104,0)');
        g.fillStyle = gg; g.save(); g.translate(x0, y0); g.scale(1, 2.5); g.translate(-x0, -y0); g.fillRect(x0 - rr, y0 - rr, 2 * rr, 2 * rr); g.restore();
      }
      for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '60,52,40' : '150,146,136'},${0.25 + rnd() * 0.4})`; g.fillRect(rnd() * W, rnd() * H2, 1 + rnd(), 1 + rnd() * 2); }   // flecks
      for (const n of nodes) {
        const y = py(n);
        const band = g.createLinearGradient(0, y + 26, 0, y - 10);                 // darker below the ring, a little above
        band.addColorStop(0, 'rgba(70,52,26,0)'); band.addColorStop(0.62, 'rgba(70,52,26,0.55)'); band.addColorStop(0.75, 'rgba(70,52,26,0.35)'); band.addColorStop(1, 'rgba(70,52,26,0)');
        g.fillStyle = band; g.fillRect(0, y - 10, W, 36);
        g.fillStyle = 'rgba(48,36,18,0.85)'; g.fillRect(0, y - 1.5, W, 3);         // the ring
        g.fillStyle = 'rgba(232,218,176,0.45)'; g.fillRect(0, y - 9, W, 4);        // the sheath scar just above
        for (let x = 0; x < W; x += 2 + rnd() * 6) { g.fillStyle = `rgba(48,36,18,${0.2 + rnd() * 0.3})`; g.fillRect(x, y - 3 - rnd() * 3, 1, 3 + rnd() * 4); }   // its ragged edge
      }
      const foot = g.createLinearGradient(0, H2, 0, py(0.12));                     // earth on the foot
      foot.addColorStop(0, 'rgba(62,46,30,0.9)'); foot.addColorStop(0.5, 'rgba(70,52,34,0.45)'); foot.addColorStop(1, 'rgba(70,52,34,0)');
      g.fillStyle = foot; g.fillRect(0, py(0.12), W, H2 - py(0.12));
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, color: 0x8a8a8a, roughness: 0.8 }));
      m.userData.caneMap = tex;
      return m;
    })();
    // the string: two turns of twine, a figure of eight from the cane round the stem (the stem stands 8 cm west)
    const tie = (() => {
      const pts = [];
      for (let i = 0; i <= 96; i++) {
        const t = i / 96 * Math.PI * 4, a = t;                                       // two turns
        const x = -0.04 + 0.06 * Math.cos(a), z = 0.022 * Math.sin(2 * a) * 0.6 + 0.012 * Math.sin(a);
        pts.push(new THREE.Vector3(x, 1.15 + 0.006 * Math.sin(t * 0.5) + i * 0.00012, z));
      }
      return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 140, 0.0022, 5, false),
        new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(0.52, 0.46, 0.33), roughness: 0.95 }));
    })();
    // light it as the baked sapling is lit: its bark's vertex colours hold albedo x light (prompt_f_bake.py, encoded by
    // extras.encode); light = bark / ~0.1 albedo (dark bark), then the cane's own colour, unlit (a realtime-sunlit cane glowed in the shade)
    let L = null;
    tree?.traverse((o) => {
      const c = o.isMesh && /bark/i.test(o.material?.name || '') && o.geometry.attributes.color;
      if (!c || L !== null) return;
      let sum = 0; for (let i = 0; i < c.count; i++) sum += 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
      L = sum / c.count / (tree.userData.encode || o.userData.encode || 0.42) / 0.1;
    });
    if (L !== null) {
      cane.material = new THREE.MeshBasicMaterial({ map: cane.userData.caneMap, vertexColors: true, color: new THREE.Color().setScalar(L * 0.42) });   // its own texture x the sapling's light
      tie.material = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.2 * L, 0.17 * L, 0.11 * L) });
      console.info(`plant: stake lit from the sapling's bake, light ${L.toFixed(2)}`);
    }
    // the spot read too dark in the shade of the gap's trees (the author, 2026-11-15: "lighten it so the player can see"):
    // the young tree and its stake are lifted by plant.lift, and a soft pool over the bare earth brightens what is baked
    // there (it multiplies the ground, dst x (1 + k): the soil's own texture stays). Analogue (a drawing choice)
    // lift: at least this factor; light_floor: or as much as brings the bark's baked light (L) up to this level
    const LIFT = Math.max(PLANT.lift ?? 1.0, L && PLANT.light_floor ? PLANT.light_floor / L : 1);
    console.info(`plant: young tree and stake lifted x${LIFT.toFixed(1)}`);
    if (LIFT !== 1) {
      const seen = new Set();
      tree?.traverse((o) => {
        if (!o.isMesh) return;
        o.userData.lift = LIFT;   // the atmosphere's baked-plant materials read it when they are made (atmosphere.js)
        const ms = [].concat(o.material).map((m) => {
          if (seen.has(m)) return m;
          const c = m.clone(); c.color?.multiplyScalar(LIFT); seen.add(c);
          if (m.onBeforeCompile) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; }   // already converted
          return c;
        });
        o.material = Array.isArray(o.material) ? ms : ms[0];
      });
      for (const m of [cane, tie]) m.material.color.multiplyScalar(LIFT);
    }
    // the planted tree takes the pop-up's maps too (look 2b, at youngMaps above), under its baked light: the leaves' normal map,
    // and the bark's finer image and normal map. The vertex bake holds the light at the mesh's corners, so a normal map only shades
    // within a leaf or along the bark, as relief against the sky (the tree stands in the gap's shade: the sky, not the sun, lights
    // it): light x (1 + k (n'.up - n.up)), n' the mapped normal, n the mesh's own, k = plant.leaf_normal_k (default 0.5), held to
    // 0.75..1.25, so the bake's level is kept. On its own copies of the materials (the other Robinia heroes share the originals).
    // ?plantnormal=0 off. Analogue
    if (tree && PLANT.maps_glb && !FLASH_OLD && params.get('plantnormal') !== '0') youngMaps(PLANT.maps_glb).then((T) => {
      const k = PLANT.leaf_normal_k ?? 0.5;
      let n = 0;
      tree.traverse((o) => {
        if (!o.isMesh) return;
        const ms = [].concat(o.material), m = ms[0], nm = `${m?.name || ''} ${m?.map?.name || ''}`;
        if (!m?.map) return;
        const leaf = /leaf/i.test(nm), tex = leaf ? T.leafN : /bark/i.test(nm) ? T.barkN : null;
        if (!tex) return;
        const c = m.clone(), prev = m.onBeforeCompile, key = m.customProgramCacheKey;
        if (!leaf && T.barkMap) c.map = T.barkMap;   // the bark's own image at 1024 x 2048 (same UVs, same mean: the bake's level kept)
        c.onBeforeCompile = (sh, r) => {
          prev?.call(c, sh, r);
          sh.uniforms.uLeafN = { value: tex }; sh.uniforms.uLeafNK = { value: k };
          sh.vertexShader = 'varying vec3 vLNn, vLNp;\n' + sh.vertexShader.replace('#include <project_vertex>',
            '#include <project_vertex>\n  vLNn = normalize(normalMatrix * normal); vLNp = mvPosition.xyz;');
          sh.fragmentShader = 'uniform sampler2D uLeafN;\nuniform float uLeafNK;\nvarying vec3 vLNn, vLNp;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `{
            #ifdef USE_MAP
            float fd = gl_FrontFacing ? 1.0 : -1.0;
            vec3 N = normalize(vLNn) * fd, q0 = dFdx(vLNp), q1 = dFdy(vLNp);   // three's getTangentFrame (no tangents in the glb)
            vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);
            vec3 q1p = cross(q1, N), q0p = cross(N, q0), T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y;
            float det = max(dot(T, T), dot(B, B)), sc = det == 0.0 ? 0.0 : inversesqrt(det);
            vec3 mn = texture2D(uLeafN, vMapUv).xyz * 2.0 - 1.0;
            vec3 Np = normalize(T * (sc * fd * mn.x) + B * (sc * fd * mn.y) + N * mn.z);
            vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            outgoingLight *= clamp(1.0 + uLeafNK * (dot(Np, up) - dot(N, up)), 0.75, 1.25);
            #endif
          }
          #include <opaque_fragment>`);
        };
        c.customProgramCacheKey = () => `${key ? key.call(m) : ''}|leafN`;
        ms[0] = c; o.material = Array.isArray(o.material) ? ms : c; n++;
      });
      console.info(`plant: the young tree's maps (maps_glb) on ${n} material(s), k ${k}`);
    });
    const P = PLANT.pool;
    if (P) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g2 = cv.getContext('2d'), gr = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
      // the brightness lives in the RGB (this blend ignores alpha): white in the middle, black (no change) at the rim
      for (const [t, a] of [[0, 1], [0.3, 0.75], [0.65, 0.28], [0.88, 0.06], [1, 0]]) { const v = Math.round(255 * a); gr.addColorStop(t, `rgb(${v},${v},${v})`); }
      g2.fillStyle = '#000'; g2.fillRect(0, 0, 128, 128); g2.fillStyle = gr; g2.fillRect(0, 0, 128, 128);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.NoColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(...(P.rgb || [1, 0.92, 0.78])).multiplyScalar(P.strength ?? 1),
        transparent: true, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor });
      const pool = new THREE.Mesh(new THREE.CircleGeometry(P.radius_m || 1.0, 40).rotateX(-Math.PI / 2), mat);
      pool.position.set(sx, ground + 0.03, sz);
      pool.renderOrder = 5; pool.userData.noCollide = true; pool.raycast = () => {};
      ENV.scene.add(pool); plantPoolMesh = pool;
      const k0 = P.strength ?? 1;
      plantPool = (t) => {   // breathes gently while the player carries the sapling and it isn't planted yet: the cue
        const cue = store.has('game.has_sapling') && !store.has(PLANT.flag);
        mat.color.setRGB(...(P.rgb || [1, 0.92, 0.78])).multiplyScalar(k0 * (cue ? 1 + (P.pulse ?? 0.35) * (0.5 + 0.5 * Math.sin(t * 2.1)) : 1));
      };
    }
    for (const m of [cane, tie]) { m.castShadow = true; m.userData.noCollide = true; plantStake.add(m); }
    plantStake.position.copy(plantFoot);
    ENV.scene.add(plantStake);
    // the farmer's hoe against the wall (plant.hoe; makeHoe above), lit as the cane is: its own texture x the sapling's baked
    // light, lifted as the spot is. Shown and hidden as an item (items.hoe node plant_hoe: gone once taken, back once planted)
    if (PLANT.hoe) {
      const H = PLANT.hoe, hx = H.E - 828000, hz = 841430 - H.N, lean = rad(H.lean_deg ?? 20), b = rad(H.toward_deg ?? 90);
      const k = (L !== null ? L * 0.42 : 1) * LIFT;
      const hoe = makeHoe((kind, map) => (L !== null ? new THREE.MeshBasicMaterial({ map, color: new THREE.Color().setScalar(k * (kind === 'iron' ? 1.15 : 1)) })
        : new THREE.MeshStandardMaterial({ map, roughness: kind === 'iron' ? 0.55 : 0.8, metalness: kind === 'iron' ? 0.3 : 0 })), { handle_m: H.handle_m ?? 1.15, lean });
      const fl = walker?.floorAt(hx, plantFoot.y + 0.6, hz);
      hoe.name = 'plant_hoe';
      hoe.rotation.order = 'YXZ';
      hoe.rotation.set(lean, Math.atan2(Math.sin(b), -Math.cos(b)), 0);   // leaned toward the wall, the blade flat under it
      hoe.position.set(hx, (fl ? fl.y : plantFoot.y) + 0.002, hz);
      ENV.scene.add(hoe); plantHoe = hoe;
      console.info(`plant: the hoe against the wall at ${hx.toFixed(2)}, ${hoe.position.y.toFixed(2)}, ${hz.toFixed(2)}${L !== null ? `, lit ${k.toFixed(2)}` : ''}`);
    }
    // the pressed earth round the trunk once planted (dlg-lhtwc-1982-224 "press the earth down round it"; the author,
    // 2026-11-15): a smoothed, darker ring on the turned earth's heap (prompt_f_dress_1982 EARTH_R 0.6 m, EARTH_H 0.03 m),
    // lit from the sapling's bake as the stake is. Dramatised
    {
      const RG = { r: 0.36, R: 0.6, H: 0.03 };
      const g = new THREE.CircleGeometry(RG.r, 48).rotateX(-Math.PI / 2);
      const pa = g.attributes.position, col = new Float32Array(pa.count * 4), Lr = (L ?? 0.1) * LIFT * 0.1;   // lit and lifted as the sapling and stake are; darker than the turned earth (to check once baked)
      for (let i = 0; i < pa.count; i++) {
        const rr = Math.hypot(pa.getX(i), pa.getZ(i)), f = rr / RG.R;
        pa.setY(i, 0.006 + RG.H * (1 - f * f) + 0.004);
        const a = 1 - Math.max(0, (rr / RG.r - 0.7) / 0.3);           // soft edge
        col.set([0.62 * Lr, 0.46 * Lr, 0.33 * Lr, a], i * 4);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 4));
      const ring = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
      ring.name = 'plant_ring'; ring.userData.noCollide = true; ring.raycast = () => {}; ring.renderOrder = 4;
      ring.position.copy(plantFoot); ring.visible = false;
      ENV.scene.add(ring); plantRing = ring;                           // shown with the tree (plantSync, plant('tree'))
    }
    // drop the baked stake: triangles of the named shell whose three corners all lie within 4.5 cm of the stake's axis
    if (PLANT.strip_baked) {
      let n = 0;
      // strip_keep (2026-11-24): a material the strip leaves alone. The patch of turned earth is fine enough to have
      // whole triangles inside the stake's 4.5 cm: 60 of them were dropped with the stake, a hole at the foot of the
      // spot showing the paving under it (a pale mark on the bare earth, and under the planted tree)
      const keep = PLANT.strip_keep ? new RegExp(PLANT.strip_keep) : null;
      ENV.scene.getObjectByName(PLANT.strip_baked)?.traverse((o) => {
        if (!o.isMesh || !o.geometry.index) return;
        if (keep && [].concat(o.material).some(m => keep.test(m?.name || ''))) return;
        const pa = o.geometry.attributes.position, idx = o.geometry.index.array, v = new THREE.Vector3();
        o.updateMatrixWorld(true);
        const near = new Uint8Array(pa.count);
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld);
          near[i] = Math.hypot(v.x - sx, v.z - sz) < 0.045 && v.y > ground - 0.15 && v.y < ground + h + 0.15 ? 1 : 0;
        }
        let k0 = n;
        for (let k = 0; k < idx.length; k += 3) if (near[idx[k]] && near[idx[k + 1]] && near[idx[k + 2]]) { idx[k + 1] = idx[k + 2] = idx[k]; n++; }
        if (n > k0) o.geometry.index.needsUpdate = true;
      });
      console.info(`plant: dropped ${n} baked stake triangles from ${PLANT.strip_baked}`);
    }
  }
  // show the tree and the stake as the flag says (a reload, the test panel's reset, Esc in the middle of planting)
  const plantSync = () => {
    if (!PLANT || plantAnim) return;
    const on = store.has(PLANT.flag);
    if (plantPivot) { plantPivot.visible = on; plantPivot.scale.setScalar(1); }
    if (plantStake) { plantStake.visible = on; plantStake.position.y = plantFoot.y; }
    if (plantRing) plantRing.visible = on;
    plantGround?.rest(on);   // DRAFT: the bare earth, or the planted tree's firmed bed (plantact.js)
  };
  plantSync();
  store.onChange(plantSync);
  // the present without the tree (the author, 2026-11-15: not planted -> no tree; the lens says what is real). The star
  // fruit tree is part of merged meshes (an impostor card in the baked present, preview_trees in the preview): its
  // triangles are dropped, once, when the present is shown and the flag is not set. Scene file plant.present_strip:
  // [{ mesh, radius_m, max_h_m }] around plant.stake (E, N). Its baked shadow on the ground stays (until a bake without it).
  let presentStripped = false;
  const stripPresentTree = (root) => {
    const cfg = (sceneFile.plant || {}).present_strip;
    if (presentStripped || !cfg || !root || store.has(sceneFile.plant.flag) || params.get('strip') === '0') return;   // ?strip=0: keep it (comparing)
    presentStripped = true;
    const cx = sceneFile.plant.stake.E - 828000, cz = 841430 - sceneFile.plant.stake.N;
    for (const c of cfg) {
      let n = 0;
      root.getObjectByName(c.mesh)?.traverse((o) => {
        if (!o.isMesh || !o.geometry.index) return;
        const pc = o.geometry.attributes.impC || o.geometry.attributes.position;   // an impostor card: its tree's centre
        const pa = o.geometry.attributes.position, idx = o.geometry.index.array, v = new THREE.Vector3();
        o.updateMatrixWorld(true);
        let y0 = Infinity; const ok = new Uint8Array(pa.count), ys = new Float32Array(pa.count);
        for (let i = 0; i < pa.count; i++) {
          v.fromBufferAttribute(pc, i).applyMatrix4(o.matrixWorld); ys[i] = v.y;
          if (Math.hypot(v.x - cx, v.z - cz) < c.radius_m) { ok[i] = 1; y0 = Math.min(y0, v.y); }
        }
        if (c.max_h_m) for (let i = 0; i < pa.count; i++) if (ok[i] && ys[i] > y0 + c.max_h_m) ok[i] = 0;
        const k0 = n;
        for (let k = 0; k < idx.length; k += 3) if (ok[idx[k]] && ok[idx[k + 1]] && ok[idx[k + 2]]) { idx[k + 1] = idx[k + 2] = idx[k]; n++; }
        if (n > k0) o.geometry.index.needsUpdate = true;
      });
      console.info(`plant: not planted, so no tree in the present: dropped ${n} triangles of ${c.mesh}`);
    }
  };
  if (S.epoch === 'present') stripPresentTree(ENV?.scene);
  // the tree's own pieces kept as separate nodes by the bake (the fruit in its crown, the painted plate; prompt_f_bake
  // KEEP_SEPARATE, 2026-11-26): hidden with the tree when it was never planted. Scene file plant.present_hide: [node names]
  if (S.epoch === 'present' && ENV && sceneFile.plant?.flag && !store.has(sceneFile.plant.flag) && params.get('strip') !== '0')
    for (const n of [].concat(sceneFile.plant.present_hide || [])) {
      const o = ENV.scene.getObjectByName(n);
      if (o) o.visible = false; else problems.warn(`plant present_hide: no node ${n} in the scene`);
    }
  // the planted present (the author, 2026-11-24: "let's try visible stake and tree position, and the ghosts"): the star fruit tree stands where the 1982 sapling was staked
  // (the 2026-11-18 bake put its trunk 8 cm from the stake). A bamboo cane would not last 42 years in the ground: what is
  // left is a grey broken stub at its foot, and a ring in the bark where the string was, grown in. Shown only if planted.
  // Scene file present_stake: { tree, stub_m, tie_m }. Dramatised, as the planting
  const PSK = S.epoch === 'present' && ENV && sceneFile.present_stake && sceneFile.plant?.stake ? sceneFile.present_stake : null;
  let presentStake = null;
  if (PSK) {
    const tree = ENV.scene.getObjectByName(PSK.tree);
    if (!tree) problems.warn(`present_stake: no node ${PSK.tree} in the scene`);
    else {
      tree.updateMatrixWorld(true);
      const v = new THREE.Vector3(), pts = [];
      let L = null;
      tree.traverse((o) => {
        if (!o.isMesh || !/bark/i.test([].concat(o.material).map(m => m?.name || '').join(' '))) return;
        const pa = o.geometry.attributes.position, c = o.geometry.attributes.color;
        for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); pts.push(v.clone()); }
        if (c && L === null) { let sum = 0; for (let i = 0; i < c.count; i++) sum += 0.2126 * c.getX(i) + 0.7152 * c.getY(i) + 0.0722 * c.getZ(i);
          L = sum / c.count / (tree.userData.encode || o.userData.encode || 0.42) / 0.1; }
      });
      if (pts.length) {
        let y0 = Infinity; for (const q of pts) y0 = Math.min(y0, q.y);
        const low = pts.filter(q => q.y < y0 + 0.4), cx = low.reduce((a, q) => a + q.x, 0) / low.length, cz = low.reduce((a, q) => a + q.z, 0) / low.length;
        const tieY = y0 + (PSK.tie_m ?? 1.15), band = pts.filter(q => Math.abs(q.y - tieY) < 0.1);
        const rT = band.length ? band.reduce((a, q) => a + Math.hypot(q.x - cx, q.z - cz), 0) / band.length : 0.06;
        const k = L !== null ? Math.min(Math.max(L, 0.25), 1.4) : 1;
        const mat = (rgb) => L !== null ? new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...rgb.map(x => x * k)) })
          : new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(...rgb), roughness: 0.95 });
        presentStake = new THREE.Group(); presentStake.name = 'present_stake';
        const sx = sceneFile.plant.stake.E - 828000, sz = 841430 - sceneFile.plant.stake.N, h = PSK.stub_m ?? 0.42;
        // the stub: grey, weathered, split at the top, leaning a little away from the trunk; at the stake's own spot
        const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.017, h, 7, 1, false, 0, Math.PI * 1.6).translate(0, h / 2, 0), mat([0.46, 0.44, 0.40]));
        const away = Math.atan2(sx - cx, sz - cz);
        stub.position.set(sx, y0 - 0.04, sz); stub.rotation.set(0.14 * Math.cos(away), 0, -0.14 * Math.sin(away));
        // the string grown into the bark: a dark ring just proud of the trunk at the tie's height
        const scar = new THREE.Mesh(new THREE.TorusGeometry(rT + 0.003, 0.006, 5, 24).rotateX(Math.PI / 2), mat([0.075, 0.06, 0.045]));
        scar.position.set(cx, tieY, cz);
        for (const m of [stub, scar]) { m.userData.noCollide = true; m.raycast = () => {}; presentStake.add(m); }
        ENV.scene.add(presentStake);
        const sync = () => { presentStake.visible = store.has(sceneFile.plant.flag); };
        sync(); store.onChange(sync);
        console.info(`present stake: trunk at ${(cx + 828000).toFixed(2)} E ${(841430 - cz).toFixed(2)} N, ${Math.hypot(sx - cx, sz - cz).toFixed(2)} m from the 1982 stake; trunk r ${rT.toFixed(3)} m at the tie; light ${L === null ? 'realtime' : L.toFixed(2)}`);
      }
    }
  }
  // framed pictures drawn by the page, not baked (scene file frames:, 2026-11-27, the author: the sauce-vat picture "inside the
  // courtyard on the wall ... to reward players for going in here"), so one shows before the next bake. Each { name, epoch,
  // src (a media/manifest.json still), at: [E, N, mPD] the wall's face at the picture's centre, face_deg (the bearing the
  // picture faces), w_m, h_m, light (its shade, matched by eye to the baked wall round it), tier }. Its read is an
  // ordinary read with a typed target. kind: card (2026-11-27): a caption card, as the verandah's (make_scene: no frame,
  // the card 6 mm off the wall, a little thickness at its edge)
  for (const F of [].concat(sceneFile.frames || [])) {
    if (!ENV || (F.epoch && F.epoch !== S.epoch)) continue;
    const card = F.kind === 'card';
    const k = F.light ?? 1, w = F.w_m, h = F.h_m, dep = F.depth_m ?? (card ? 0.006 : 0.025), rim = F.rim_m ?? (card ? 0 : 0.01);
    const tex = new THREE.TextureLoader().load(new URL(F.src, ROOT).href); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const edge = card ? 0.62 : 0.03;   // a card's edge: its paper, a little shaded; a frame: black
    const box = new THREE.Mesh(new THREE.BoxGeometry(w + 2 * rim, h + 2 * rim, dep), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(edge * k, edge * k, edge * k * 0.95) }));
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color().setRGB(k, k, k) }));
    box.position.z = dep / 2; pic.position.z = dep + 0.001;
    const g = new THREE.Group(); g.name = F.name; g.add(box, pic);
    g.position.set(F.at[0] - 828000, F.at[2], 841430 - F.at[1]);
    g.rotation.y = Math.PI - rad(F.face_deg);   // local +Z onto the bearing (x = E, z = -N)
    for (const m of [box, pic]) { m.userData.noCollide = true; m.userData.tier = F.tier || ''; }
    g.userData.tier = F.tier || '';
    ENV.scene.add(g);
  }
  // faces taken out of the baked scene until the next bake (scene file cut_boxes:, 2026-11-27, the author: the soy sauce pair
  // moved into the courtyard, "remove the old soy sauce plaque and picture from the previous location on the wall so there
  // isnt a duplicate"). Each { name, box: [E0, E1, N0, N1, mPD0, mPD1] } or, square to a wall, { name, wall: [E, N] a point
  // on its face, face_deg (the bearing the face looks), along_m, out_m: [from, to] (out from the face), mpd: [z0, z1] }:
  // every triangle whose three corners lie inside is dropped (or, by: centroid, whose centre does; node: only meshes under that
  // node, material: only faces of that material) (out_m from 1 mm keeps the wall's own face). The count per
  // mesh is logged (console, problems, window.__cutLog)
  // A cut box may name a state (state: b, 2026-12-06, the author: "remove the plain red cubes with the villagers when they go,
  // then it would be empty"): it is cut when that state is applied (applyState), not at load
  const cutDone = new Set();
  // (2026-12-07; note_by: claude) each cut timed (LD.cuts and the boot record's times: ms, meshes tested, triangles visited,
  // cut), and the record's item names the box while it runs: a load that stops inside one says which. A measurement only
  // (r35) a cut box's outer bounds in scene space (the box cutBox tests against first), for the headset plant merge's exclusions
  const cutBoxBounds = (C) => {
    if (C.wall) { const [WE, WN] = C.wall, A = C.along_m, O = C.out_m, Z = C.mpd, r = Math.max(Math.abs(A[0]), Math.abs(A[1])) + O[1];
      return new THREE.Box3(new THREE.Vector3(WE - 828000 - r, Z[0], 841430 - WN - r), new THREE.Vector3(WE - 828000 + r, Z[1], 841430 - WN + r)); }
    const L = C.boxes || (C.box ? [C.box] : []); if (!L.length) return null;
    return L.map(([e0, e1, n0, n1, y0, y1]) => new THREE.Box3(new THREE.Vector3(Math.min(e0, e1) - 828000, Math.min(y0, y1), 841430 - Math.max(n0, n1)),
      new THREE.Vector3(Math.max(e0, e1) - 828000, Math.max(y0, y1), 841430 - Math.min(n0, n1)))).reduce((u, b) => u.union(b), new THREE.Box3());
  };
  const cutBox = (C) => {
    if (!ENV || cutDone.has(C.name)) return;
    cutDone.add(C.name);
    const cT0 = performance.now(); let cMeshes = 0, cTris = 0, cCut = 0;
    BOOT.stage(BOOT.cur.stage, `cut box ${C.name}`);
    const V = new THREE.Vector3();
    {
      let bx, test;
      if (C.wall) {   // square to the wall: (along, out, mPD) in the face's own frame
        const f = rad(C.face_deg), sf = Math.sin(f), cf = Math.cos(f), [WE, WN] = C.wall, A = C.along_m, O = C.out_m, Z = C.mpd;
        test = (p) => { const dE = p.x + 828000 - WE, dN = 841430 - p.z - WN, out = dE * sf + dN * cf, al = dE * cf - dN * sf;
          return out >= O[0] && out <= O[1] && al >= A[0] && al <= A[1] && p.y >= Z[0] && p.y <= Z[1]; };
        const r = Math.max(Math.abs(A[0]), Math.abs(A[1])) + O[1];
        bx = new THREE.Box3(new THREE.Vector3(WE - 828000 - r, Z[0], 841430 - WN - r), new THREE.Vector3(WE - 828000 + r, Z[1], 841430 - WN + r));
      } else if (C.boxes) {   // (2026-12-06) many small boxes in one pass (the vat rings: 190 of them), each [E0, E1, N0, N1, mPD0, mPD1]
        const B = C.boxes.map(([e0, e1, n0, n1, y0, y1]) => new THREE.Box3(
          new THREE.Vector3(Math.min(e0, e1) - 828000, Math.min(y0, y1), 841430 - Math.max(n0, n1)),
          new THREE.Vector3(Math.max(e0, e1) - 828000, Math.max(y0, y1), 841430 - Math.min(n0, n1))));
        bx = B.reduce((u, b) => u.union(b), new THREE.Box3());
        test = (p) => bx.containsPoint(p) && B.some((b) => b.containsPoint(p));
      } else {
        const [e0, e1, n0, n1, y0, y1] = C.box;
        bx = new THREE.Box3(new THREE.Vector3(Math.min(e0, e1) - 828000, Math.min(y0, y1), 841430 - Math.max(n0, n1)),
                            new THREE.Vector3(Math.max(e0, e1) - 828000, Math.max(y0, y1), 841430 - Math.min(n0, n1)));
        test = (p) => bx.containsPoint(p);
      }
      const log = {};
      ENV.scene.updateMatrixWorld(true);
      ENV.scene.traverse((o) => {
        if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry?.attributes?.position) return;
        if (C.material && ![].concat(o.material).some((m) => m?.name?.includes(C.material))) return;   // (2026-12-07) only faces of a material (the emptied lane's fai chun)
        if (C.node) { let a = o; while (a && a.name !== C.node) a = a.parent; if (!a) return; }   // (2026-12-08) only meshes under a node (a bake group: every material of it)
        const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
        if (!g.boundingBox.clone().applyMatrix4(o.matrixWorld).intersectsBox(bx)) return;
        // (r30) a piece the headset merge joined into a batch (xr.js xrMerge) is drawn by the batch: a cut after the merge (a
        // state's box) would not show there. None does today (the one state box cuts impostor cards, never merged): said if so
        if (o.userData.xrMergedInto && !o.userData.xrArrayRebuild) problems.warn(`cut_boxes ${C.name}: ${o.name} is drawn by the headset batch ${o.userData.xrMergedInto}: the cut will not show in the headset`);
        const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count;
        const inside = (i) => test(V.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
        // by: centroid (2026-12-08): a triangle goes when its centre is inside (an impostor card larger than its plant's box)
        const V2 = new THREE.Vector3(), V3 = new THREE.Vector3();
        const centreIn = (a, b, c) => test(V.fromBufferAttribute(pos, a).add(V2.fromBufferAttribute(pos, b)).add(V3.fromBufferAttribute(pos, c)).multiplyScalar(1 / 3).applyMatrix4(o.matrixWorld));
        const keep = []; let cut = 0; cMeshes++; cTris += Math.floor(n / 3);
        for (let t = 0; t + 2 < n; t += 3) {
          const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
          if (C.by === 'centroid' ? centreIn(a, b, c) : (inside(a) && inside(b) && inside(c))) cut++; else keep.push(a, b, c);
        }
        if (!cut) return;
        cCut += cut;
        g.setIndex(keep);
        if (o.userData.xrArrayRebuild) o.userData.xrArrayRebuild();   // (r32 candidate) the headset's texture-array mesh drawing this piece takes the cut too
        const mn = [].concat(o.material).map(m => m?.name || '').join('+');
        log[`${o.name}|${mn}`] = cut;
      });
      console.info(`cut_boxes ${C.name}:`, JSON.stringify(log));
      if (!Object.keys(log).length) problems.warn(`cut_boxes ${C.name}: nothing inside the box`);
      (window.__cutLog ||= {})[C.name] = log;
    }
    const cMs = performance.now() - cT0, cRec = { ms: Math.round(cMs), meshes: cMeshes, tris: cTris, cut: cCut, boxes: C.boxes ? C.boxes.length : 1, at: C.state ? `state ${C.state}` : 'load' };
    (LD.cuts ||= {})[C.name] = cRec;
    BOOT.time(`cut ${C.name}`, cMs, { meshes: cMeshes, tris: cTris, cut: cCut, at: cRec.at });
    console.info(`cut_boxes ${C.name}: ${cRec.ms} ms (${cMeshes} meshes, ${cTris} triangles tested, ${cCut} cut)`);
  };
  if (ENV && sceneFile.cut_boxes && S.epoch === 'present') {
    for (const C of [].concat(sceneFile.cut_boxes)) if (!C.state) cutBox(C);
  }
  // the lens's 1982 ghosts (game/src/ghosts.js) (the author, 2026-11-24: "let's try visible stake and tree position, and the ghosts"): scene file ghosts: { file, near_m, far_m }
  let ghosts = null;
  if (sceneFile.ghosts && walker && S.epoch === 'present') {
    try {
      const data = await loadJson(new URL(sceneFile.ghosts.file, ROOT).href);
      ghosts = new Ghosts({ scene, data, col: walker.col, top: player.pos.y + 25, near_m: sceneFile.ghosts.near_m, far_m: sceneFile.ghosts.far_m, overlay: !!atmo,
        budget_ms: XR ? 3 : 8 });   // (built a slice a frame once the lens is on, nearest first: 2026-12-04, the Quest's ~4 s freeze at the first X)
    } catch (e) { problems.warn(`ghosts: ${e.message}`); }
  }
  // the soft props (game/src/softprops.js, 2026-11-25): the laundry, lines, poles and tarps drawn live beside the bake;
  // scene file softprops: { file, empty_states } (everything but the glb's sp_state 'both' goes in those states)
  let softprops = null, propSolidsLog = null;
  if (sceneFile.softprops && ENV) {
    try {
      const { SoftProps } = await import('../src/softprops.js?v=20261209r35');
      // a piece by a person's hands (softprops.by_figure: { <node>: { figure, fwd_m, side_m, yaw_deg } }, 2026-11-25: the resident's
      // red-white-blue bag where her right hand reaches as she kneels to pack): its place from the figure's own, on the floor
      const moves = {};
      for (const [node, B] of Object.entries(sceneFile.softprops.by_figure || {})) {
        const f = figures[B.figure]; if (!f) { problems.warn(`softprops by_figure ${node}: no figure ${B.figure}`); continue; }
        const y = f.yaw, fw = B.fwd_m ?? 0.5, sd = B.side_m ?? 0, p = f.group.position;
        const x = p.x + Math.sin(y) * fw + Math.cos(y) * sd, z = p.z + Math.cos(y) * fw - Math.sin(y) * sd, fl = walker?.floorAt(x, p.y + 0.3, z);
        moves[node] = { x, y: fl ? fl.y : p.y, z, yaw: y + THREE.MathUtils.degToRad(B.yaw_deg ?? 0) };
      }
      ldSub('Placing the movable things');
      softprops = await new SoftProps({ scene, root: ENV.scene, atmo, col: walker?.col, url: new URL(sceneFile.softprops.file, ROOT).href, cfg: { ...sceneFile.softprops, moves } }).load();
    } catch (e) { problems.warn(`softprops: ${e.message}`); }
    // their collision (2026-11-25, the author: "hit detection weird with objects"): the hidden placeholders out, a tight solid
    // per prop seen (game/src/propsolids.js; scene file prop_solids:; ?propsolids=0 for the old collision, to compare)
    if (softprops && walker && params.get('propsolids') !== '0') {
      try {
        const { propSolids } = await import('../src/propsolids.js?v=20261129t');
        propSolidsLog = propSolids(walker.col, softprops, sceneFile.prop_solids || {}).log;
        console.info('prop solids:', JSON.stringify({ ...propSolidsLog, solids: propSolidsLog.solids.length }));
      } catch (e) { problems.warn(`prop solids: ${e.message}`); }
    }
  }
  // the EDGE STOPS (game/src/edgestops.js, 2026-11-25, the play agent; the author approved "build ... the barriers"): where
  // the walk area ends on open ground, what says why (road barriers, hoarding, the yard's stock, fences, what the leavers
  // left); runtime models from tools/stl_edgestops_layout.py's file, solid on the walk's collision (chained after the prop
  // solids), casters in the people's shadow pass. Scene file edgestops: { file, cull_m, contact }. ?edgestops=0 leaves them out
  let edgeStops = null;
  if (sceneFile.edgestops && ENV && walker && params.get('edgestops') !== '0') {
    try {
      const { EdgeStops } = await import('../src/edgestops.js?v=20261204wh');
      ldSub('Placing the roadside stops');
      edgeStops = await new EdgeStops({ scene, walker, atmo, url: new URL(sceneFile.edgestops.file, ROOT).href, cfg: sceneFile.edgestops }).load();
      edgeStops.problems.forEach((m) => problems.warn(m));
    } catch (e) { problems.warn(`edgestops: ${e.message || e}`); }
  }
  // STL PROPS (game/src/stlprops.js, 2026-12-03; note_by: claude; the author after playing: the van "not photorealistic", the
  // handcart's "texture is very bad", the refuse point's "bamboo stakes not on grade"): the van's surfaces, smooth shading,
  // specular and rebuilt rear door; the handcart's model in place of the baked block-out; the bamboo heap laid on the grade.
  // Scene file stl_props: { van, handcart, bamboo }. ?vanlook=0 / ?handcart=0 / ?bambooseat=0 show the bake's, to compare
  let stlProps = null;
  if (sceneFile.stl_props && ENV && params.get('stlprops') !== '0') {
    try {
      const { StlProps } = await import('../src/stlprops.js?v=20261204f');
      stlProps = await new StlProps({ scene, root: ENV.scene, atmo, walker, base: ROOT, cfg: sceneFile.stl_props }).load();
      for (const [k, v] of Object.entries(stlProps.log)) if (v?.error) problems.warn(`stl_props ${k}: ${v.error}`);
    } catch (e) { problems.warn(`stl_props: ${e.message || e}`); }
  }
  // (the tree edges' runtime fill, game/src/treeedge.js, was here until 2026-11-29: the bakes since 26 Nov carry the edge)
  // a state's own models from the sidecar (scene file sidecar:, 2026-11-25): one group named as the bake will name it
  // (bk_stl_state_b), so states.<name>.show finds it either way; hidden at load with the rest of the states' shows (below)
  let stateProps = null;
  if (SIDE && sceneFile.sidecar && ENV) {
    try {
      ldSub('Setting up the scene\'s states');
      stateProps = new StateProps({ scene, gltf: SIDE, root: ENV.scene, atmo, col: walker?.col, cfg: sceneFile.sidecar,
        grime: new URL('game/assets/softprops/tex/grime.webp', ROOT).href }).load();
      if (stateProps.log.skipped) console.info('stateprops:', stateProps.log.skipped);
    } catch (e) { problems.warn(`sidecar models: ${e.message || e}`); }
  }
  // FIGURE PROPS (2026-11-25, the play agent: the resident kneels to pack at her door): a piece of a glb (scene file
  // figure_props: { <cast id>: { glb, node, fwd_m, side_m, yaw_deg, states } }) set on the floor in front of the person, where
  // their hands reach in the rest pose; shown only in the states listed (default all). Lit live, the clouds' shade
  const figureProps = [];
  for (const [id, P] of Object.entries(sceneFile.figure_props || {})) {
    const f = figures[id]; if (!f || !ENV) continue;
    try {
      const gl = await loadGlb(new URL(P.glb, ROOT).href);
      const src = gl.scene.getObjectByName(P.node); if (!src) { problems.warn(`figure_props ${id}: no node ${P.node} in ${P.glb}`); continue; }
      src.updateWorldMatrix(true, true);
      const piece = new THREE.Group(); piece.name = `figure_prop_${id}`;
      const c = src.clone(true); c.position.set(0, 0, 0); c.quaternion.identity(); c.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(c); c.position.y -= bb.min.y; c.position.x -= (bb.min.x + bb.max.x) / 2; c.position.z -= (bb.min.z + bb.max.z) / 2;
      c.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData.noCollide = true; } });
      piece.add(c);
      const yaw = f.yaw, fw = P.fwd_m ?? 0.5, sd = P.side_m ?? 0;
      const x = f.group.position.x + Math.sin(yaw) * fw + Math.cos(yaw) * sd, z = f.group.position.z + Math.cos(yaw) * fw - Math.sin(yaw) * sd;
      const fl = walker?.floorAt(x, f.group.position.y + 0.3, z);
      piece.position.set(x, fl ? fl.y : f.group.position.y, z); piece.rotation.y = yaw + THREE.MathUtils.degToRad(P.yaw_deg ?? 0);
      scene.add(piece); try { atmo?.addCloudShadows?.(piece); } catch (e) { /* no clouds */ }
      figureProps.push({ piece, states: P.states || null });
    } catch (e) { problems.warn(`figure_props ${id}: ${e.message || e}`); }
  }
  addEventListener('gpnt:scene', (e) => { const d = e.detail; if (d?.kind === 'state' && d.phase === 'swap') for (const q of figureProps) q.piece.visible = !q.states || q.states.includes(d.state); });
  // CLEAR SPOTS (game/src/clearspots.js, 2026-11-25, the play agent; the author: "clear some rows so it looks like we could
  // walk in"): the bake's (and the sidecar's) triangles at listed spots taken out, drawn and walked: the Y1 yard's aisle.
  // Scene file clear_spots: { <name>: { mesh, r_m, spots | grid } }. ?clearspots=0 to compare
  let clearLog = null;
  if (sceneFile.clear_spots && ENV && params.get('clearspots') !== '0') {
    try {
      const { clearSpots } = await import('../src/clearspots.js?v=20261125c');
      clearLog = clearSpots(scene, walker?.col, sceneFile.clear_spots);
      console.info('clear spots:', JSON.stringify(clearLog));
      for (const [k, L] of Object.entries(clearLog)) if (L && L.spots && !L.triangles) problems.warn(`clear_spots ${k}: nothing found at its ${L.spots} spots`);
    } catch (e) { problems.warn(`clear_spots: ${e.message || e}`); }
  }
  // an item with a model of its own made at load (items: <key>: { node, model: { sidecar, at } }, 2026-11-25, the y1 agent:
  // the vat lid of the Y1 errand, a copy of a sidecar lid, lying by the square's old vats): named <node> under the model's
  // root before the items' nodes are looked up (game/src/stateprops.js placeItemModel)
  for (const [key, it] of Object.entries(sceneFile.items || {})) {
    if (!it?.model || !it.node || !ENV || ENV.scene.getObjectByName(it.node)) continue;
    const at = sceneFile.markers?.[it.model.at] || sceneFile.targets?.[it.model.at];
    if (!at) { problems.warn(`items ${key}: model at ${it.model.at}: not a marker in the scene`); continue; }
    const r = placeItemModel({ root: ENV.scene, name: it.node, model: it.model, marker: at, sidecar: [stateProps?.group, ...(stateProps?.splits || []).map((x) => x.g), SIDE?.scene] });
    console.info(`items ${key}: model from ${r.from}`);
  }
  // a thing found lying in the scene (items: <key>: { node, gone_if }; the author, 2026-11-16: the garage's crate of soy
  // sauce bottles): its node shows until the item's flag (or gone_if) is set; a new game puts it back. Its baked contact
  // shadow stays on the floor. A scene without the node yet (an older bake) warns once
  // An item of the present (epoch: present; the star fruit, 2026-11-26) is found in the present; the others only in 1982.
  // shown_if: its node shows only while that holds as well (the star fruit: only if the tree was planted in 1982)
  const itemHere = (it) => ENV && (it.epoch === 'present' ? S.epoch === 'present' : S.epoch !== 'present');
  const itemNodes = Object.entries(sceneFile.items || {}).filter(([, it]) => it?.node).map(([key, it]) => {
    const node = itemHere(it) ? ENV.scene.getObjectByName(it.node) : null;
    if (!node && itemHere(it)) problems.warn(`items ${key}: no node ${it.node} in the scene (it comes with the next bake)`);
    return { it, node };
  }).filter(x => x.node);
  // set down again somewhere (items: <key>: { returned: { if: <flag>, marker } }; the author, 2026-11-16: the crate at the
  // soy sauce worker's feet once it is brought): a copy of the node, its foot on the marker, shown while the flag holds.
  // It keeps the light baked where it was found (the garage's): near enough in a dim room
  for (const x of itemNodes) {
    const R = x.it.returned, at = R && (sceneFile.targets?.[R.marker] || sceneFile.markers?.[R.marker]);
    if (R && !at) problems.warn(`items: no marker ${R.marker} in the scene for the returned ${x.it.node} (it comes with the next bake)`);
    if (!at) continue;
    const box = new THREE.Box3().setFromObject(x.node), c = box.getCenter(new THREE.Vector3());
    x.back = x.node.clone(true);
    x.back.name = `${x.node.name}__returned`;
    x.back.position.add(new THREE.Vector3(at.x - c.x, at.y - box.min.y, at.z - c.z));
    x.back.traverse((o) => { o.userData.noCollide = true; });
    (x.node.parent || ENV.scene).add(x.back);
  }
  const itemSync = () => {
    for (const { it, node, back } of itemNodes) {
      // left_if (2026-11-25): shown again where it was found once this holds (Shek Tsai Leng's emptied state: one such crate
      // left at her sealed door, docs/stl_scene_brief.md s. 15.1a)
      node.visible = !(store.has(it.flag) || (it.gone_if && store.has(it.gone_if)) || (it.shown_if && !test(it.shown_if, S.id, store))) || !!(it.left_if && store.has(it.left_if));
      if (back) back.visible = store.has(it.returned.if);
    }
    if (crateActor?.ok && !crateActor.active && !store.has(sceneFile.items.crate.flag)) crateActor.rest();   // (a new game: the bottle on the floor again)
  };
  // the baked contact shadows of things that can move or go (scene_light.json shadow_masks; atmosphere.js setShadowMask): each
  // laid on while its on_while holds: { node, visible: true } while the node (and its parents) are shown; { node, at_marker,
  // within_m } while the node also stands where it was baked (moved no further than within_m: a vehicle on a route).
  // Synced after anything shows, hides or moves such a node (2026-11-25: the crate, state b's vats and vehicles)
  const syncShadowMasks = () => {
    if (!atmo?.shadowMasks || !ENV) return;
    for (const [nm, m] of Object.entries(atmo.shadowMasks)) {
      const W = m.on_while, n = W?.node && ENV.scene.getObjectByName(W.node);
      if (!n) continue;
      let on = true;
      for (let o = n; o; o = o.parent) if (!o.visible) { on = false; break; }
      if (W.at_marker) { n.userData.bakedAt ||= n.position.clone(); on &&= n.position.distanceTo(n.userData.bakedAt) <= (W.within_m ?? 0.3); }
      if (m.on !== on) { atmo.setShadowMask(nm, on); m.on = on; }
    }
  };
  if (itemNodes.length) { itemSync(); store.onChange(itemSync); }
  // The thing you are given is SHOWN for a moment, as in Zelda (2026-11-26, the author: "you get the item and it appears on screen
  // briefly ... then goes away, not that we are holding it"): items: <key>: { flash: { size_m, kind? } } lifts a copy of the item
  // (its node, or kind: sapling, a young tree drawn here) up in front of the camera, turning, for ~2.4 s, then lets it go.
  // giveItem starts it with the jingle, before the words.
  const flashProps = {};
  // On top of the world, yet solid (2026-11-27, the author: "the soy sauce container you hold upright gets transparent when it
  // turns"): with the depth test off, its far side drew over its near side as it turned. Now it is depth-tested against
  // itself, its depth squeezed into the nearest thousandth of the buffer, so nothing in the world (a wall at 0.3 m) hides it
  const onTop = (m) => {
    m.depthTest = true; m.depthWrite = true;
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey?.bind(m);
    m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace(/\}\s*$/, '\tgl_FragDepth = gl_FragCoord.z * 0.001;\n}'); };
    m.customProgramCacheKey = () => `${key ? key() : ''}|ontop`;
    return m;
  };
  const makeSapling = () => {
    const g = new THREE.Group(), mk = (geo, col, r = 0.8) => new THREE.Mesh(geo, onTop(new THREE.MeshStandardMaterial({ color: col, roughness: r })));
    const stem = mk(new THREE.CylinderGeometry(0.008, 0.012, 0.5, 6).translate(0, 0.05, 0), 0x6b5236); g.add(stem);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, h = 0.0 + i * 0.045, leaf = mk(new THREE.SphereGeometry(0.05, 8, 6).scale(1, 0.25, 0.55), i % 2 ? 0x4f8a35 : 0x5f9a3c, 0.6);
      leaf.position.set(Math.cos(a) * 0.06, h + 0.1, Math.sin(a) * 0.06); leaf.rotation.set(0.5 * Math.sin(a), a, 0.4); g.add(leaf); }
    const ball = mk(new THREE.SphereGeometry(0.07, 10, 8).scale(1, 0.8, 1).translate(0, -0.2, 0), 0x3b2a1c, 1); g.add(ball);
    return g;
  };
  // flash.skin: starfruit (2026-11-30, the author: "deeper yellow, more texture"): the picked-up fruit shown in the pop-up
  // gets a drawn skin instead of its flat baked colour: golden yellow, waxy, the ridge edges darker and greener, fine brown
  // speckles and streaks along it (no bump map); lit by the scene's own lights, with a soft fill of its own skin (flash.fill, 0.16: the underside, facing
  // the ground, had almost no light and the grade crushed it to black patches). Only the pop-up: the fruit on the paving
  // keeps its bake. UVs: round its long axis (u) and along it (v), per triangle, so the seam does not smear. Analogue.
  const skinStarfruit = (g, F) => {
    const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
    const x = cv.getContext('2d'), rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    x.fillStyle = F.base || '#dba10c'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < 900; i++) {   // mottling: soft patches lighter (gold) and deeper (amber)
      const r = 4 + rnd() * 14, a = 0.05 + rnd() * 0.08;
      x.fillStyle = rnd() < 0.5 ? `rgba(255,226,92,${a})` : `rgba(206,150,16,${a * 0.8})`;
      x.beginPath(); x.ellipse(rnd() * S, rnd() * S, r * 0.6, r * 1.6, 0, 0, 7); x.fill();
    }
    for (let i = 0; i < 18; i++) {    // faint streaks along the fruit (v runs along it)
      x.strokeStyle = `rgba(150,120,30,${0.03 + rnd() * 0.04})`; x.lineWidth = 0.6 + rnd();
      const u = rnd() * S, v = rnd() * S; x.beginPath(); x.moveTo(u, v); x.lineTo(u + (rnd() - 0.5) * 4, v + 20 + rnd() * 50); x.stroke();
    }
    for (let i = 0; i < 260; i++) {   // lenticels: tiny brown speckles
      x.fillStyle = `rgba(120,90,20,${0.2 + rnd() * 0.3})`;
      x.beginPath(); x.arc(rnd() * S, rnd() * S, 0.3 + rnd() * 0.6, 0, 7); x.fill();
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
    const ridge = new THREE.Color(F.ridge || '#7d8a22').convertSRGBToLinear(), valley = new THREE.Color('#ffffff');
    g.traverse((o) => {
      if (!o.isMesh) return;
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
      geo.applyMatrix4(o.matrix); o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix();
      geo.computeBoundingBox(); const bb = geo.boundingBox, sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
      const ax = sz.x >= sz.y && sz.x >= sz.z ? 'x' : sz.y >= sz.z ? 'y' : 'z', [p1, p2] = { x: ['y', 'z'], y: ['z', 'x'], z: ['x', 'y'] }[ax];
      const pa = geo.attributes.position, n = pa.count, uv = new Float32Array(n * 2), col = new Float32Array(n * 3), v = new THREE.Vector3();
      const radA = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pa, i).sub(c);
        uv[2 * i] = (Math.atan2(v[p2], v[p1]) / (2 * Math.PI) + 1) % 1 * 2;   // twice round the texture per turn
        uv[2 * i + 1] = (v[ax] / sz[ax] + 0.5) * 1.2;
        radA[i] = Math.hypot(v[p1], v[p2]);
      }
      const ring = new Map(), rk = (i) => Math.round(v.fromBufferAttribute(pa, i).sub(c)[ax] * 2000);   // the rings: vertices at one place along the axis
      for (let i = 0; i < n; i++) { const k = rk(i); ring.set(k, Math.max(ring.get(k) || 0, radA[i])); }
      const rTop = Math.max(...ring.values(), 1e-5);
      for (let i = 0; i < n; i++) {   // the ridge tips are each ring's outermost vertices
        const rm = ring.get(rk(i)), tip = rm > 0.15 * rTop && radA[i] / rm > 0.9 ? 1 : 0;
        const cc = valley.clone().lerp(ridge, tip * 0.85);
        col.set([cc.r, cc.g, cc.b], 3 * i);
      }
      for (let t = 0; t < n; t += 3) {   // per triangle: no u jump across the seam
        const us = [uv[2 * t], uv[2 * t + 2], uv[2 * t + 4]], hi = Math.max(...us);
        for (let k = 0; k < 3; k++) if (hi - us[k] > 1) uv[2 * (t + k)] += 2;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      if (!geo.attributes.normal) geo.computeVertexNormals();
      o.geometry = geo;
      o.material = onTop(new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.6, metalness: 0, side: THREE.DoubleSide,
        emissiveMap: tex, emissive: new THREE.Color(1, 1, 1).multiplyScalar(F.fill ?? 0.16) }));
    });
  };
  // Look 2 (2026-12-07, the author on trailer draft 27: "make starfruit sapling better it reads flat and not realistic";
  // note_by: claude; first a mockup behind ?flashlook=2). The relit hero tree in the pop-up read flat because every leaf card is
  // one flat colour lit two ways only: the face toward the sun full (pale, washed by the grade), the face away near black (one flat
  // normal per card, double-sided), with no shade inside the crown, no light through the leaves and no leaf unlike the next. With the
  // flag, on a copy of the geometry (the planted tree's buffers are left alone): (1) a vertex colour per leaf: shade by its place in
  // the crown (inner and low darker, outer tips lighter), a small hue and value change leaf by leaf, young tips a little yellower;
  // (2) light through the leaves: a face turned from the sun takes the sun's colour through it, warm yellow-green, more when the
  // camera looks toward the sun; (3) a key from the upper left front and a soft rim of its own (the pop-up's, as an item-get's
  // presentation light), a floor so no side goes black; (4) leaves a deeper green and a little glossy (roughness 0.5). Bark: shade by
  // height and the same key and rim. The botaniq geometry and textures are kept. Analogue (a drawing choice)
  // 2b (2026-12-07, the author on the flashlook=2 sheet: "compare leaves to other botaniq tree assets ... are there any high
  // resolution subtitue we maybe use then?"; then: "actually option 2b robinia plus normal looks fine"): 2 plus the Robinia leaf's
  // own normal map (youngMaps, above; the scene file's flash.maps_glb), and the bark's finer image and normal map. THE DEFAULT since 2026-12-07 for an item whose scene file
  // flash says look: 2b (the young tree); ?flashlook=2 / 2b sets it for the page, ?flashlook=1 (or 0) gives the old pop-up back
  const lookTree = (o, m0, mat, node, c, look, mapsGlb) => {
    const leaf = /leaf/i.test(`${m0.name || ''} ${m0.map?.name || ''}`);
    const geo = o.geometry.clone(), pa = geo.attributes.position, n = pa.count, v = new THREE.Vector3();
    if (!node.userData.__look2) {   // the tree's frame: its height range and the stem's foot (the lowest bark), in world space
      let y0 = Infinity, y1 = -Infinity, sx = 0, sz = 0, sn = 0, rMax = 0;
      const all = []; node.traverse((q) => { if (q.isMesh) all.push(q); });
      for (const q of all) { const p = q.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); } }
      for (const q of all) {
        const qm = Array.isArray(q.material) ? q.material[0] : q.material;
        if (/leaf/i.test(`${qm.name || ''} ${qm.map?.name || ''}`)) continue;
        const p = q.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld); if (v.y < y0 + 0.12 * (y1 - y0)) { sx += v.x; sz += v.z; sn++; } }
      }
      const ax = sn ? sx / sn : c.x, az = sn ? sz / sn : c.z;
      for (const q of all) { const p = q.geometry.attributes.position; for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i).applyMatrix4(q.matrixWorld); rMax = Math.max(rMax, Math.hypot(v.x - ax, v.z - az)); } }
      node.userData.__look2 = { y0, y1, ax, az, rMax: rMax || 1 };
    }
    const F = node.userData.__look2, H = Math.max(F.y1 - F.y0, 1e-3);
    // the leaves' islands (one card or leaflet each): joined by shared vertices, or by position where the mesh is not welded
    const par = new Int32Array(n).map((_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
    const weld = new Map();
    for (let i = 0; i < n; i++) { const k = `${Math.round(pa.getX(i) * 2000)},${Math.round(pa.getY(i) * 2000)},${Math.round(pa.getZ(i) * 2000)}`; if (weld.has(k)) join(i, weld.get(k)); else weld.set(k, i); }
    const idx = geo.index;
    if (idx) for (let t = 0; t < idx.count; t += 3) { join(idx.getX(t), idx.getX(t + 1)); join(idx.getX(t), idx.getX(t + 2)); }
    else for (let t = 0; t < n; t += 3) { join(t, t + 1); join(t, t + 2); }
    const cen = new Map(), W = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); W.set([v.x, v.y, v.z], 3 * i); const r = find(i), s = cen.get(r) || [0, 0, 0, 0]; s[0] += v.x; s[1] += v.y; s[2] += v.z; s[3]++; cen.set(r, s); }
    const hash = (x) => { const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const r = find(i), s = cen.get(r), cx = s[0] / s[3], cy = s[1] / s[3], cz = s[2] / s[3];
      const hI = (cy - F.y0) / H, rI = Math.hypot(cx - F.ax, cz - F.az) / F.rMax;
      const hV = (W[3 * i + 1] - F.y0) / H, rV = Math.hypot(W[3 * i] - F.ax, W[3 * i + 2] - F.az) / F.rMax;
      if (leaf) {
        const out = 0.7 * (0.35 * hI + 0.65 * rI) + 0.3 * (0.35 * hV + 0.65 * rV);
        const ao = 0.45 + 0.55 * sm(0.05, 0.85, out);
        const a = hash(r * 0.731 + 0.17) * 2 - 1, b = hash(r * 1.93 + 4.1);
        const val = ao * (0.86 + 0.24 * b), young = sm(0.7, 1.0, hI) * 0.10;
        col.set([val * (1 + 0.06 * a + young), val * (1 + 0.02 * a + young * 0.4), val * (1 - 0.09 * a - young * 0.6)], 3 * i);
      } else {
        const ao = 0.62 + 0.38 * sm(0.0, 0.6, hV);
        col.set([ao, ao, ao], 3 * i);
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (leaf && geo.attributes.normal) {   // (5) each leaf domed: its normals bent out from its own middle, so light falls across it
      const na = geo.attributes.normal, lc = new Map(), u = new THREE.Vector3(), q = new THREE.Vector3();
      for (let i = 0; i < n; i++) { const r = find(i), s = lc.get(r) || [0, 0, 0, 0, 0]; s[0] += pa.getX(i); s[1] += pa.getY(i); s[2] += pa.getZ(i); s[3]++; lc.set(r, s); }
      for (let i = 0; i < n; i++) { const s = lc.get(find(i)); s[4] = Math.max(s[4], Math.hypot(pa.getX(i) - s[0] / s[3], pa.getY(i) - s[1] / s[3], pa.getZ(i) - s[2] / s[3])); }
      for (let i = 0; i < n; i++) {
        const s = lc.get(find(i)); if (s[3] < 3 || s[4] < 1e-5) continue;
        u.fromBufferAttribute(na, i).normalize();
        q.set(pa.getX(i) - s[0] / s[3], pa.getY(i) - s[1] / s[3], pa.getZ(i) - s[2] / s[3]).divideScalar(s[4]);
        q.addScaledVector(u, -q.dot(u));                     // in the leaf's plane only
        u.addScaledVector(q, 0.7).normalize(); na.setXYZ(i, u.x, u.y, u.z);
      }
      na.needsUpdate = true;
    }
    mat.vertexColors = true;
    if (leaf) { mat.color.setRGB(0.70, 0.86, 0.60); mat.roughness = 0.58; }
    if (look === '2b' && mapsGlb) youngMaps(mapsGlb).then((T) => {
      if (leaf && T.leafN) mat.normalMap = T.leafN;
      if (!leaf && T.barkMap && /bark/i.test(`${m0.name || ''} ${m0.map?.name || ''}`)) { mat.map = T.barkMap; mat.normalMap = T.barkN; }
      mat.needsUpdate = true;
    });
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
        vec3 N = normal, V = normalize(vViewPosition), add = vec3(0.0);
        #if NUM_DIR_LIGHTS > 0
        ${leaf ? `vec3 L = directionalLights[0].direction, Lc = directionalLights[0].color;
          float tr = clamp(-dot(N, L), 0.0, 1.0), fwd = pow(clamp(dot(L, -V), 0.0, 1.0), 4.0);
          add += diffuseColor.rgb * vec3(1.06, 1.12, 0.52) * Lc * tr * (0.32 + 0.55 * fwd);` : ''}
        #endif
        vec3 Lk = normalize(vec3(-0.45, 0.55, 0.70));
        add += diffuseColor.rgb * max(dot(N, Lk), 0.0) * ${leaf ? '0.28' : '0.35'};
        float rim = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 3.0);
        add += diffuseColor.rgb * rim * 0.30 + vec3(0.025, 0.03, 0.015) * rim;
        add += diffuseColor.rgb * 0.07;
        outgoingLight += add;
      }
      #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => `flashlook${look}|${leaf ? 'leaf' : 'bark'}`;
    return geo;
  };
  for (const [key, it] of Object.entries(sceneFile.items || {})) {
    if (!it?.flash || !ENV) continue;
    let g = null, size = it.flash.size_m || 0.3;
    // flash.node: show that node instead of the item's own (2026-11-27, the author: "the pop up tree ... could be rendered
    // better? maybe a botaniq tree": the sapling shows the planted hero tree itself, pf_herotree_lawn1982_young_tree, its
    // geometry shared, not copied). flash.relight: its baked vertex light (albedo x the gap's shade, ~0.03) is left out and
    // it is lit by the scene's own lights, its leaf textures and their alpha cut kept; bark without a map takes flash.bark
    const nm = it.flash.node || it.node, node = nm ? ENV.scene.getObjectByName(nm) : null;   // (no name: getObjectByName('') found any unnamed node)
    if (node) {
      node.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(node), c = box.getCenter(new THREE.Vector3());
      const relight = !!it.flash.relight, bark = new THREE.Color(it.flash.bark || 0x6a5640);
      g = new THREE.Group();
      node.traverse((o) => {
        if (!o.isMesh) return;
        const m0 = Array.isArray(o.material) ? o.material[0] : o.material, tex = m0.map || null;
        const mat = new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : (relight ? bark : (m0.color ? m0.color.clone() : 0x9a7a52)),
          vertexColors: !relight && !tex && !!o.geometry.attributes.color, roughness: 0.85, metalness: 0,
          alphaTest: tex ? Math.max(m0.alphaTest || 0, 0.4) : 0, side: THREE.DoubleSide });
        if (it.flash.fill && tex) { mat.emissiveMap = tex; mat.emissive = new THREE.Color().setScalar(it.flash.fill); }   // fill (2026-11-30): its own skin, faintly, so a side turned from the lights is never crushed to black (the hoe)
        const look = FLASH_OLD ? '' : (FLASHLOOK_Q || it.flash.look || '');   // look 2 / 2b (above): a copy, coloured
        const look2 = relight && ['2', '2b'].includes(look) ? lookTree(o, m0, mat, node, c, look, it.flash.maps_glb) : null;
        onTop(mat);
        let geo = look2 || o.geometry;
        if (!relight) geo = geo.clone().applyMatrix4(o.matrixWorld).translate(-c.x, -c.y, -c.z);   // small items: a copy, as before
        const mesh = new THREE.Mesh(geo, mat);
        if (!relight) mesh.userData.flashOf = { src: o, c };   // (the crate's bottles are swapped for the bottle-in state below)
        if (relight) { mesh.applyMatrix4(o.matrixWorld); mesh.position.sub(c); }                   // the tree: its buffers shared
        g.add(mesh);
      });
    } else if (it.flash.kind === 'sapling') g = makeSapling();   // the preview model has no hero tree: the drawn one
    else continue;
    if (it.flash.skin === 'starfruit') skinStarfruit(g, it.flash);
    if (it.flash.tilt_deg) { const t = new THREE.Group(); t.add(...g.children); t.rotation.z = rad(it.flash.tilt_deg); g.add(t); }   // tilt_deg (2026-11-30): a long thing (the hoe) turns on a slant, not about its own length
    const wrap = new THREE.Group(); wrap.add(g); wrap.visible = false; wrap.name = `flash_${key}`;
    const bb = new THREE.Box3().setFromObject(g), sz = bb.getSize(new THREE.Vector3()), cc = bb.getCenter(new THREE.Vector3());
    g.position.sub(cc); wrap.scale.setScalar(size / Math.max(sz.x, sz.y, sz.z, 0.01));
    wrap.traverse((o) => { if (o.isMesh) { o.renderOrder = 998; o.frustumCulled = false; o.raycast = () => {}; o.userData.noCollide = true; } });
    if (!camera.parent) scene.add(camera);
    camera.add(wrap); flashProps[key] = { wrap, g, base: wrap.scale.x };
  }
  let flashing = null;
  const flashItem = (key) => { const f = flashProps[key]; if (!f) return; if (flashing) flashing.f.wrap.visible = false; f.wrap.visible = true; flashing = { f, t: 0 }; };
  const heldTick = (dt) => {
    if (!flashing) return;
    const F = flashing, T = 2.6; F.t += dt;
    const k = Math.min(1, F.t / 0.45), up = 1 - (1 - k) ** 3, out = Math.max(0, (F.t - (T - 0.4)) / 0.4);
    F.f.wrap.position.set(0, -0.45 + 0.55 * up + out * 0.12, -0.9);
    F.f.wrap.scale.setScalar(F.f.base * (0.4 + 0.6 * up) * (1 - out));
    F.f.g.rotation.set(0.2, F.t * 1.8, 0);
    if (F.t >= T) { F.f.wrap.visible = false; flashing = null; }
  };
  const heldItems = Object.keys(flashProps);
  syncShadowMasks(); store.onChange(syncShadowMasks);

  ldSub('Setting up the scene states');   // (r27 boundary)
  // ---------- the scene's states (scene file states:, 2026-11-25; docs/stl_scene_brief.md s. 15.1): one scene, more than one
  // state of it. A state <name>: { when, flag, after_s, hide, show, people, keep, player_to, card, sound }:
  //   when      the condition that brings it on (a flag condition, as a door's opens_if); it waits until nobody is talking
  //             and nothing is playing, then after_s more seconds (a beat after the last line)
  //   flag      set as it comes on; with the flag already set at load the state is simply there (no fade, no card)
  //   hide/show nodes of the scene model (by name); hidden ones are walked through too. The bake's own list
  //             (scene_light.json states.<name>.hide) is added to hide
  //   people    off: everyone goes but those in keep: { <id>: <marker> } (moved to that marker)
  //   player_to a marker: where the player stands as it fades in (facing its way); with in_place: true, only if they'd be boxed in
  //   card      the name card as it fades in ({ en, zh, sub_en, sub_zh, note, hold_s }); also the start card on a reload
  //   notebook  a notebook page given as the state settles ({ id: nb-..., title, summary, ... }, as a read's; 2026-11-27)
  //   sound     left for the sound (music.onSceneEvent / sound.onSceneEvent, if they exist): sceneEvent below says
  //             { kind: 'state', state, phase: 'begin' | 'swap' | 'card' | 'settled', sound } at each step
  // The fade is the time jump's plain fade (the .fade overlay)
  const STATES = sceneFile.states || {};
  // the sound's hook (2026-11-25; docs/stl_sound_plan.md beats 7, 10-12): every scene event the sound may answer, in one place.
  // Nothing in music.js / sound.js answers yet: the sound director wires onSceneEvent (state b's music leaving on the last
  // note, floor a -> floor b, the zones' engine rev)
  const sceneEvent = (detail) => {
    console.info('scene event', JSON.stringify(detail));
    try { music.onSceneEvent?.(detail); sound.onSceneEvent?.(detail); sceneSound?.onSceneEvent(detail); } catch (e) { console.warn('scene event sound:', e.message || e); }
    dispatchEvent(new CustomEvent('gpnt:scene', { detail }));
  };
  const nodesOf = (names) => [].concat(names || []).map((n) => {
    const o = ENV?.scene.getObjectByName(n) || stateProps?.groupNamed?.(n) || null;   // (the sidecar's group, or one of its split groups)
    if (!o) problems.warn(`states: no node ${n} in the scene model`);
    return o;
  }).filter(Boolean);
  for (const [name, D] of Object.entries(STATES)) {
    // + the bake's own state_only marks (2026-12-09, the author: "in empty stl, there is 2 plants near entrance that floats"; note_by:
    // claude): a node of the scene model whose glb extras say state_only: a is hidden in every other state. The 8 Dec bare pass
    // (fix 11) marked 19 potted hero plants so; the scene file's hide list named 10, so the 9 pf_herotree_kit_pot_* stood in the
    // emptied state over the pots that went with it. ?stateonly=0: the scene file's list alone (to compare)
    const soNames = [];
    if (!D.layer && params.get('stateonly') !== '0') ENV?.scene.traverse((o) => { const so = o.userData?.state_only; if (so && o.name && ![].concat(so).includes(name)) soNames.push(o.name); });
    D.hideAll = [...new Set([...[].concat(D.hide || []), ...[].concat(atmo?.light?.states?.[name]?.hide || []), ...soNames])];
    D.showAll = [...new Set([...[].concat(D.show || []), ...[].concat(atmo?.light?.states?.[name]?.show || [])])]   // the bake's own show list too,
      .filter((n) => ![].concat(D.hide || []).includes(n));   // minus what the scene file's own hide names (it wins: a baked group swapped for a live one, 2026-11-26)
    if (D.when !== undefined) checkCondition(D.when, S.id, `${SCENE}.yaml states ${name} when`, problems);
    for (const [id, mk] of Object.entries(D.keep || {})) {
      if (!figures[id]) problems.warn(`states ${name}: keep ${id} is not in the cast`);
      if (!sceneFile.markers?.[mk]) problems.warn(`states ${name}: keep ${id} at ${mk}: not a marker in the scene`);
    }
    if (D.player_to && !sceneFile.markers?.[D.player_to]) problems.warn(`states ${name}: player_to ${D.player_to} is not a marker in the scene`);
    if (D.notebook && (!/^nb-[a-z0-9-]+$/.test(D.notebook.id || '') || !D.notebook.title || !D.notebook.summary)) problems.error(`states ${name}: notebook needs id (nb-...), title and summary`);
    for (const id of [].concat(D.people_off || [])) if (!figures[id]) problems.warn(`states ${name}: people_off ${id} is not a person in the scene`);
    if (D.layer && D.away && !sceneFile.markers?.[D.away.marker] && !sceneFile.targets?.[D.away.marker]) problems.warn(`states ${name}: away ${D.away.marker} is not a marker in the scene`);
  }
  // (r35, 2026-12-09; note_by: claude) the swap's own steps timed, as the cut boxes are (LD.swap, the boot record's times):
  // the Quest's 4.2 s stall at the emptying was "xrui" (the swap runs inside XR.stepFade there) + the next render. A measurement
  const swapT = {}, ST = (k, f) => { const t = performance.now(); try { return f(); } finally { swapT[k] = Math.round((swapT[k] || 0) + performance.now() - t); } };
  const applyState = (name, { load = false } = {}) => {   // the swap itself, at once (under the fade, or at load: the page's setEra below then shows its people)
    const D = STATES[name];
    if (XR) XR.occEpoch = (XR.occEpoch || 0) + 1;   // (r37) the people's occlusion answers are not reused across a swap
    if (!D) return;
    stateNow = name;
    ST('softprops', () => softprops?.setState(name));
    ST('cut_boxes', () => { if (S.epoch === 'present') for (const C of [].concat(sceneFile.cut_boxes || [])) if (C.state === name) cutBox(C); });   // (2026-12-06) a state's own cut boxes
    ST('hide_show', () => {
      for (const o of nodesOf(D.hideAll)) { o.visible = false; o.traverse((m) => { m.userData.noCollide = true; }); }
      for (const o of nodesOf(D.showAll)) { o.visible = true; o.traverse((m) => { m.userData.noCollide = !!m.userData.sidecarModel; }); }   // (the sidecar's: never walked into)
    });
    for (const [id, mk] of Object.entries(D.keep || {})) {
      const f = figures[id], m = sceneFile.markers?.[mk];
      if (!f || !m) continue;
      f.walk = null; f.group.position.copy(markerPos(m)); f.yaw = f.wantYaw = faceYaw(m.face); f.group.rotation.y = f.yaw;
    }
    if (!load) { ST('setEra', () => setEra(era)); ST('overheard', () => overheard.stop()); }   // the people of this era and state
    if (D.light) ST('setMood', () => atmo?.setMood(D.light, 0));   // a later light (atmosphere.setMood): at once, under the fade
    ST('itemSync', () => itemSync()); ST('shadowMasks', () => syncShadowMasks());
  };
  const placePlayerAt = (mk) => {
    const m = sceneFile.markers?.[mk];
    if (!m) return;
    const f = walker?.floorAt(m.x, (m.y ?? 0) + 0.6, m.z);
    player.pos.set(m.x, (f ? f.y : (m.y ?? 0)) + PL.eye_m, m.z); player.yaw = -rad(m.face); player.pitch = -0.05; turn = null;
  };
  let statePending = null;   // { name, at }: its condition holds; it comes on once the scene is free, after_s later
  const stateCheck = () => {
    if (statePending) return;
    for (const [name, D] of Object.entries(STATES)) {
      if (D.layer || name === stateNow || D.when === undefined || (D.flag && store.has(D.flag)) || !test(D.when, S.id, store)) continue;
      statePending = { name, at: null }; return;
    }
  };
  const runState = async (name) => {
    const D = STATES[name];
    busy = true;
    sceneEvent({ kind: 'state', state: name, phase: 'begin', sound: D.sound || null });
    // in_place (2026-11-30, the author: "can you do the load in place rather than the abrupt jump"): the player stays where they
    // stand and sees the change from there; player_to only if the state's new walls (a sealed door, the Y1 gate) leave them
    // with nowhere to step (eight 25 cm steps on the walk's collision, none moving)
    const boxedIn = () => { let ok = 0; for (let k = 0; k < 8; k++) { const t = player.pos.clone(); t.x += Math.sin(k * Math.PI / 4) * 0.25; t.z += Math.cos(k * Math.PI / 4) * 0.25; collide(t, player.pos.clone()); if (t.distanceTo(player.pos) > 0.1) ok++; } return ok === 0; };
    // (r38, 2026-12-10; note_by: claude) in_place, but never left where the new state shuts them in: inside one of the state's move_from
    // outlines (EPSG:2326; the Y1 yard behind its gate) or over move_if_outside_m outside the walk area (a headset's room step)
    const mustMove = () => {
      const x = player.pos.x, z = player.pos.z, why = [];
      for (const poly of D.move_from || []) {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const ax = poly[j][0] - 828000, az = 841430 - poly[j][1], bx = poly[i][0] - 828000, bz = 841430 - poly[i][1];
          if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) inside = !inside;
        }
        if (inside) why.push('in a move_from outline');
      }
      const a = area(); if (D.move_if_outside_m != null && a && reach(a, x, z) > 1 + D.move_if_outside_m) why.push(`outside the walk area by ${(reach(a, x, z) - 1).toFixed(1)} m`);
      if (why.length) { BOOT.event('state-move', `${name}: ${why.join(', ')} at ${x.toFixed(1)},${z.toFixed(1)}`); console.info(`state ${name}: the player moved to ${D.player_to} (${why.join(', ')})`); }
      return why.length > 0;
    };
    const swap = () => {
      const t0 = performance.now(); for (const k in swapT) delete swapT[k];
      ST('flag', () => { if (D.flag) store.set(D.flag); });
      applyState(name);
      ST('planAheadWalks', () => { try { planAheadWalks(Object.keys(D.keep || {})); } catch (e) { console.warn('planAheadWalks', e); } });   // (2026-12-03) the kept people's walks planned now, under the swap's cover (merged 2026-12-05)
      ST('player_to', () => { if (D.player_to && (!D.in_place || mustMove() || boxedIn())) placePlayerAt(D.player_to); });
      ST('sceneEvent', () => sceneEvent({ kind: 'state', state: name, phase: 'swap', sound: D.sound || null }));
      const ms = performance.now() - t0; (LD.swap ||= {})[name] = { ms: Math.round(ms), ...swapT };
      BOOT.time(`swap ${name}`, ms, { ...swapT });
    };
    // a state's transition (scene file states.<name>.transition, 2026-12-04; the author: "a transition, similar to 1982 to present
    // lhtc, with sound as well"): the time jump's step-print, the state's own shorter, milder settings, over the scene's own look
    // (atmosphere drawn first, the effect on its picture), the swap at the flash, facing on; in a headset its sound and the
    // headset's fade (a page overlay is not drawn there: the old fade showed nothing, an abrupt swap). ?emptyfx=0: the old fade
    const T = params.get('emptyfx') === '0' ? null : D.transition;
    if (T && XR?.presenting) {
      if (T.sound) sound.play('time_shift', { style: T.sound });
      await XR.blink(swap, T.xr?.out_s ?? 1.2, T.xr?.in_s ?? 1.0);
      await sleep(300);
    } else if (T) {
      if (T.sound) sound.play('time_shift', { style: T.sound });
      const v = { y: player.yaw, p: player.pitch }, drift = rad(T.fx?.drift_deg ?? 4);
      await fx.run({ cfg: T.fx || {}, source: atmo?.quality ? () => atmo.render() : null,
        onPeak: () => { player.yaw = v.y; player.pitch = v.p; swap(); v.y = player.yaw; v.p = player.pitch; },   // (moved if boxed in: its marker's facing)
        onFrame: (a, t) => {   // facing on (the author: "keep facing"), a small hand-held sway; the view the player had, after
          player.yaw = v.y + drift * a * Math.sin(t * 0.7) * 0.5 + 0.003 * a * Math.sin(t * 13.1);
          player.pitch = v.p + 0.02 * a * Math.sin(t * 0.5) + 0.002 * a * Math.sin(t * 17.3);
        } });
      player.yaw = v.y; player.pitch = v.p;
    } else {
      fade.classList.add('on');
      await sleep(1500);
      swap();
      await sleep(600);
      fade.classList.remove('on');
      await sleep(400);
    }
    if (D.card) { arrival(D.card.hold_s ?? 5, { card: D.card }); sceneEvent({ kind: 'state', state: name, phase: 'card', sound: D.sound || null }); }
    await sleep(800);
    busy = false;
    if (D.notebook) hooks.notebookAdd({ ...D.notebook });   // the state's own page (no "from": it is nobody's line)
    sceneEvent({ kind: 'state', state: name, phase: 'settled', sound: D.sound || null });
    renderDev();
  };
  // a LAYER state (states: <name>: { layer: true, when, flag, hide, show, people_off, away }, 2026-11-25, the y1 agent; the
  // author: "when we do get it and go its too late"): a part of the scene that changes on its own, over whatever state is in
  // force, with no fade and no card, while the player isn't there to see it: it comes on once its condition holds AND the
  // player stands farther than away.m from away.marker (the Y1 yard cleared while the player fetches the lid in the square).
  // people_off: those people go (their routes stop showing them); hide/show: nodes, as a state's. Its flag is set as it comes
  // on; with the flag set at load it is simply there. A later full state (b) still applies on top of it
  const applyLayer = (name, { load = false } = {}) => {
    const D = STATES[name];
    if (XR) XR.occEpoch = (XR.occEpoch || 0) + 1;   // (r37) nor across a layer
    if (!D || layersOn.has(name)) return;
    layersOn.add(name);
    if (D.flag && !store.has(D.flag)) store.set(D.flag);
    for (const o of nodesOf(D.hideAll)) { o.visible = false; o.traverse((m) => { m.userData.noCollide = true; }); }
    for (const o of nodesOf(D.showAll)) { o.visible = true; o.traverse((m) => { m.userData.noCollide = !!m.userData.sidecarModel; }); }
    for (const id of [].concat(D.people_off || [])) if (figures[id]) figures[id].group.visible = false;
    if (D.light) atmo?.setMood(D.light, load ? 0 : (D.light.ease_s ?? 30));   // a later light, eased in while the player is away
    itemSync(); syncShadowMasks();
    sceneEvent({ kind: 'layer', state: name, phase: load ? 'load' : 'on', sound: D.sound || null });
  };
  const layerTick = () => {
    for (const [name, D] of Object.entries(STATES)) {
      if (!D.layer || layersOn.has(name) || !test(D.when, S.id, store)) continue;
      const A = D.away, m = A && (sceneFile.markers?.[A.marker] || sceneFile.targets?.[A.marker]);
      if (A && (!m || Math.hypot(player.pos.x - m.x, player.pos.z - m.z) < (A.m ?? 25))) continue;
      applyLayer(name);
    }
  };
  const stateTick = () => {   // (the loop) a pending state comes on when the scene is free, after its beat
    layerTick();
    const P = statePending;
    if (!P) return;
    const free = started && !convo && !busy && !memory && !notebook.isOpen && !ohPlaying;
    if (!free) { P.at = null; return; }
    const now = performance.now();
    if (P.at === null) { P.at = now + (STATES[P.name].after_s ?? 2.5) * 1000; return; }
    if (now >= P.at) { statePending = null; runState(P.name); }
  };
  {   // at load, the scene's first state (a): what the bake's states.a.hide lists, and every later state's own show list (the
    // sheets, rings and the fallen vat of state b), hidden and not walked into until their state comes on (2026-11-25)
    const first = new Set([...[].concat(atmo?.light?.states?.a?.hide || []), ...Object.values(STATES).flatMap((D) => D.showAll || [])]);
    for (const o of nodesOf([...first])) { o.visible = false; o.traverse((m) => { m.userData.noCollide = true; }); }
  }
  // hide_nodes (2026-11-30): baked nodes the page leaves out until the next bake drops them at the source (each one listed in
  // docs/runtime_patches.json; the STL spill patches, stl-spill-patches). Hidden and not walked into
  for (const n of [].concat(sceneFile.hide_nodes || [])) {
    const o = ENV?.scene.getObjectByName(n);
    if (o) { o.visible = false; o.traverse((m) => { m.userData.noCollide = true; }); } else problems.warn(`hide_nodes: no node ${n} in the scene (the bake has dropped it: remove it here)`);
  }
  // cards_to_floor (2026-11-30): impostor card meshes whose cards stood under the floor (the STL vines: botaniq's vine hangs
  // below its origin, so the bake set each climber ~2.2 m deep and only its card's top poked through the lane, swaying, "it
  // moves in the wind and goes into the ground", the author). Each card (four vertices in order) is lifted so its foot sits
  // on the floor under it; runtime patch stl-vine-cards, until the next bake (the scene scripts seat them at the source)
  for (const n of [].concat(sceneFile.cards_to_floor || [])) {
    const o = ENV?.scene.getObjectByName(n);
    if (!o?.isMesh) { problems.warn(`cards_to_floor: no card mesh ${n} in the scene (the bake has fixed it: remove it here)`); continue; }
    o.updateMatrixWorld(true);
    const pa = o.geometry.attributes.position, v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
    let moved = 0;
    for (let q = 0; q * 4 + 3 < pa.count; q++) {
      let ymin = Infinity, ymax = -Infinity, cx = 0, cz = 0;
      for (let k = 0; k < 4; k++) { v.fromBufferAttribute(pa, q * 4 + k).applyMatrix4(o.matrixWorld); ymin = Math.min(ymin, v.y); ymax = Math.max(ymax, v.y); cx += v.x / 4; cz += v.z / 4; }
      const fl = walker?.floorAt(cx, ymax + 0.5, cz);
      if (!fl || fl.y - ymin < 0.05) continue;   // stands on the floor already
      for (let k = 0; k < 4; k++) { v.fromBufferAttribute(pa, q * 4 + k).applyMatrix4(o.matrixWorld); v.y += fl.y - ymin; v.applyMatrix4(inv); pa.setXYZ(q * 4 + k, v.x, v.y, v.z); }
      moved++;
    }
    pa.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
    console.info(`cards_to_floor ${n}: ${moved} card(s) set on the floor`);
  }
  // cards_fix / atmosphere.card_floor (2026-12-03, game/src/cardfix.js; runtime patches stl-vine-leaf-cards, stl-card-floor):
  // impostor cards dropped or moved, and cards far darker than the plants round them raised. ?cardfix=0 / ?cardfloor=0 to compare
  if (sceneFile.cards_fix || sceneFile.atmosphere?.card_floor) {
    const CF = await import('../src/cardfix.js?v=20261203s');
    if (sceneFile.cards_fix && params.get('cardfix') !== '0') {
      const r = CF.fixCards(ENV.scene, sceneFile.cards_fix, THREE);
      for (const x of r) if (!x.cards) problems.warn(`cards_fix ${x.mesh}${x.at ? ' at ' + x.at : ''}: no card (the bake has fixed it: remove it here)`);
      console.info('cards_fix:', JSON.stringify(r));
    }
    if (sceneFile.atmosphere?.card_floor && atmo?.cardLight && params.get('cardfloor') !== '0') console.info('card_floor:', JSON.stringify(CF.cardLightFloor(ENV.scene, sceneFile.atmosphere.card_floor, THREE)));
  }
  {   // at load: a state whose flag is set is already there
    for (const [n, D] of Object.entries(STATES)) if (D.layer && D.flag && store.has(D.flag)) applyLayer(n, { load: true });   // (layers first; a full state on top)
    const at0 = Object.entries(STATES).find(([, D]) => !D.layer && D.flag && store.has(D.flag));
    if (at0) { applyState(at0[0], { load: true }); pendingWalkPlans = Object.keys(STATES[at0[0]]?.keep || {}); music.setSceneState?.(at0[0]); sceneSound?.setState(at0[0]); edgeStops?.setState?.(at0[0]); }   // (2026-12-04, note_by: claude: the edge stops' state-a groups, the movers' trucks and the Y1 line's stock, took the state only from a swap event, so a page loaded in state b still showed them)
  }
  stateCheck(); store.onChange(stateCheck);
  // the planted tree's own baked shadow (scene_light.json tree_masks, 2026-11-15): the base bake has no tree, so its sun
  // shadow is laid on only when it was planted in 1982 (an older bake has no mask: nothing changes)
  if (S.epoch === 'present' && sceneFile.plant?.flag) atmo?.setTreeShadow(store.has(sceneFile.plant.flag) || params.get('strip') === '0');   // ?strip=0 keeps the tree
  const tween = (dur, f) => new Promise((res) => {
    const t0 = performance.now();
    const step = () => { const k = Math.min(1, (performance.now() - t0) / (dur * 1000)); f(k * k * (3 - 2 * k)); if (k < 1) requestAnimationFrame(step); else res(); };
    requestAnimationFrame(step);
  });
  const plant = async (what) => {
    if (!PLANT) return;
    plantAnim = true;
    if (what === 'tree') {
      await turnTo(plantFoot.clone().add(new THREE.Vector3(0, 0.4, 0)), 0.6);   // look down at the spot
      for (let i = 0; i < 3; i++) { sound.play('earth', { gain: 0.8 }); sound.footstep('grass', 0.6, i % 2); await sleep(300); }   // digging
      store.set(PLANT.flag);
      if (plantRing) plantRing.visible = true;
      if (plantPivot) { plantPivot.visible = true; await tween(1.2, (e) => plantPivot.scale.setScalar(0.15 + 0.85 * e)); }
    } else if (what === 'stake') {
      store.set(PLANT.flag);
      if (plantPivot) { plantPivot.visible = true; plantPivot.scale.setScalar(1); }
      if (plantStake) {
        plantStake.visible = true;
        await tween(0.7, (e) => { plantStake.position.y = plantFoot.y - 0.6 * (1 - e); });
        sound.footstep('wood', 0.7, 0);
      }
      await sleep(250);
      sound.play('discovery');
      // plant.after (the author, 2026-11-15): planted once the door is open, a flag the scene's overheard call waits for
      const A = PLANT.after;
      if (A && test(A.if, S.id, store)) store.set(qualify(A.set, S.id));
    }
    plantAnim = false;
    plantSync();
  };
  // ---------- DRAFT, 2026-11-24 (the author: "build the planting interaction ... as a draft"; note_by: claude): the
  // planting done by hand (game/src/plantact.js) instead of read. Scene file plant.act { draft, if, eye_m, from_m, look_m,
  // ground_material, tie_h_m, tie_view, after_lines, steps }; with draft: true it is on only with ?draft=1, else the three read lines play as before.
  // "Plant" at the spot (readSign) crouches the camera to the bare earth, on the player's own side of it; then dig (hold),
  // set the tree in, press the earth down (hold), push in the bamboo (hold), tie it; the read's closing line
  // (after_lines) in the text box; the camera stands again where the player stood. Esc before the tree is in calls it
  // off. The flag (plant.flag) is set when the tree is in the ground, as the read's cue set it. Dramatised
  // 2026-11-24, later: approved (the author: "yes, switch it on for everyone"): the scene file's block no longer says
  // draft, so it is on for every player; ?plantact=0 gives the three read lines back (to compare)
  const PACT = PLANT?.act && plantStake && params.get('plantact') !== '0' && (!PLANT.act.draft || params.get('draft') === '1') ? PLANT.act : null;
  const CR = sceneFile.items?.crate, CACT = CR?.act && ENV && S.epoch !== 'present' && params.get('crateact') !== '0' && (!CR.act.draft || params.get('draft') === '1') ? CR.act : null;   // the crate picked up by hand (below); ?crateact=0: its read, as before
  const actPrompt = PACT || CACT ? new ActPrompt(stage, { lens: () => lens, touch: params.has('touch') || matchMedia('(pointer: coarse)').matches }) : null;
  // the earth itself is worked (PlantGround): the baked patch of turned earth (plant.act.ground_material names its
  // material) is dug, heaped and firmed, in its own image and light; the tree gets a root ball; the string is twine tied
  // where trunk and cane stand closest (trunkOf). The flat ring of pressed earth is not drawn then
  if (PACT) {
    plantTrunk = trunkOf(THREE, plantPivot, plantFoot, { tie_h_m: PACT.tie_h_m });
    let patch = null;
    if (PACT.ground_material) ENV.scene.traverse((o) => { if (!patch && o.isMesh && !Array.isArray(o.material) && (o.material?.name || '').includes(PACT.ground_material)) patch = o; });
    if (patch && plantTrunk) {
      // the light pool over the bare earth (above) lights only what lies under its plane, 3 cm over the spot: a heap of dug
      // earth rising through it went dark, and the lowest 3 cm of the trunk and the cane were lit by it (a pale band at
      // their feet). Here the plane is lifted over the heap (plant.act.pool_h_m), and the young tree, the cane and the
      // string are drawn after the pool, so it never lights them: their materials go to the late pass, in order after it
      const P = PLANT.pool, poolY = plantFoot.y + (PACT.pool_h_m ?? 0.11);
      if (plantPoolMesh) {
        plantPoolMesh.position.y = poolY;
        const late = (o) => { if (!o.isMesh) return; o.renderOrder = plantPoolMesh.renderOrder + 1;
          o.material = [].concat(o.material).map((m) => { if (m.userData.afterPool) return m; const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.transparent = true; c.userData.afterPool = true; return c; })[0]; };
        plantPivot?.traverse(late); plantStake.traverse(late);
      }
      plantGround = new PlantGround({ THREE, patch, trunk: plantTrunk.base, stake: plantFoot, capY: poolY - 0.006, cfg: PACT, camera });
      // the pool's lift at its middle (its gradient 0.96 there), at the middle of its breathing: for the root ball in the air
      const kP = P ? (P.strength ?? 1) * (1 + (P.pulse ?? 0.35) / 2) * 0.96 : 0;
      if (plantPivot) plantGround.ballFor(plantPivot, { poolY, poolGain: (P?.rgb || [1, 0.92, 0.78]).map(c => 1 + kP * c) });
      if (plantRing) { plantRing.visible = false; plantRing = null; }
      console.info('plant: the earth patch is worked', JSON.stringify(plantGround.summary()), JSON.stringify(plantTrunk.tie));
      plantSync();   // planted before this page was opened: its firmed bed
    } else problems.warn(`plant.act: no ${patch ? 'trunk to trace' : `earth patch (ground_material ${PACT.ground_material})`} in this model: the planting plays without the hole`);
  }
  const caneRGB = plantStake?.children[0]?.material?.color;   // lit as the sapling is (and lifted): the twine is a paler straw
  const plantActor = PACT ? new PlantAct({ THREE, cfg: PACT, prompt: actPrompt, sound, tier: 'dramatised · the planting is the story\'s',
    parts: { pivot: plantPivot, stake: plantStake, foot: plantFoot, ground: plantGround, trunk: plantTrunk,
      twine: caneRGB ? [caneRGB.r * 0.55, caneRGB.g * 0.47, caneRGB.b * 0.3] : undefined },   // 2026-11-27: the cane's colour is now grey x its texture: straw from the grey
    onPlanted: () => store.set(PLANT.flag),
    // the string is small: for the tie the camera comes close to it (plant.act.tie_view { dist_m, up_m }), square on to
    // the gap between cane and trunk where it can, from the player's side where it can: of the places tried (both
    // sides, a fan of 100 degrees, two heights) the one from which the young tree's own leaves and branches hide least
    // of the string (sight lines to its two ends and its middle, tested on the tree's meshes)
    onStep: (id) => {
      const at = id === 'tie' && plantActor.tiePoint(), t = plantTrunk?.tie;
      if (!at || !t) return;
      const V = PACT.tie_view || {}, D = V.dist_m ?? 0.42, side0 = new THREE.Vector3(-t.z, 0, t.x).normalize();
      if (side0.dot(player.pos.clone().sub(at)) < 0) side0.negate();
      const along = new THREE.Vector3(t.x, 0, t.z).multiplyScalar(0.5);   // from the string's middle to the trunk (and, negated, to the cane)
      const aims = [at, at.clone().add(along), at.clone().sub(along)];
      // (Quest r3, 2026-11-30; note_by: claude) the 20 places' sight lines are the same for either side the player stands
      // on (only the score's side penalty differs), and the tree is tied in one pose: tested once a page (plantTieClear) and
      // timed (__test.plantTie). A one-off at the step's start, not the sustained cost of the crouch's collision
      const sideA = new THREE.Vector3(-t.z, 0, t.x).normalize(), T0 = performance.now();
      if (!plantTieClear) {
        const meshes = [];
        plantPivot?.updateMatrixWorld(true); plantPivot?.traverse((o) => { if (o.isMesh && /herotree/.test(o.name)) meshes.push(o); });
        const ray = new THREE.Raycaster(); plantTieClear = new Map(); let rays = 0;
        for (const sg of [1, -1]) for (const deg of [0, 25, -25, 50, -50]) for (const up of [V.up_m ?? 0.07, (V.up_m ?? 0.07) + 0.1]) {
          const from = at.clone().addScaledVector(sideA.clone().multiplyScalar(sg).applyAxisAngle(UP, rad(deg)), D).add(new THREE.Vector3(0, up, 0));
          let clear = 0;
          for (const a of aims) { const d = a.clone().sub(from), L = d.length(); ray.set(from, d.divideScalar(L)); ray.far = L - 0.03; rays++; if (!ray.intersectObjects(meshes, false).length) clear++; }
          plantTieClear.set(`${sg},${deg},${up}`, { from, clear });
        }
        plantTie = { ms: +(performance.now() - T0).toFixed(2), rays, meshes: meshes.length, tris: meshes.reduce((n, m) => n + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0), reused: 0 };
      } else plantTie.reused++;
      const mine = side0.dot(sideA) > 0 ? 1 : -1;   // the player's own side, as side0 was chosen
      let best = null;
      for (const flip of [1, -1]) for (const deg of [0, 25, -25, 50, -50]) for (const up of [V.up_m ?? 0.07, (V.up_m ?? 0.07) + 0.1]) {
        const { from, clear } = plantTieClear.get(`${flip * mine},${deg},${up}`);
        const score = clear * 10 - Math.abs(deg) / 25 - (flip < 0 ? 1.5 : 0) - (up > (V.up_m ?? 0.07) ? 0.5 : 0);
        if (!best || score > best.score) best = { from: from.clone(), score, clear };
      }
      plantTie.lastMs = +(performance.now() - T0).toFixed(2);
      console.info(`plant: the tie's view, ${best.clear} of ${aims.length} sight lines clear (${plantTie.lastMs} ms)`);
      turnTo(at, 0.7, { from: best.from });
    } }) : null;
  if (PACT) console.info('plant: the planting by hand (plantact.js) is on');
  let plantTieClear = null, plantTie = null;   // the tie's view search, once a page (onStep above)
  // the hoe in the player's hands while digging (the author, 2026-11-30): a copy on the camera, from the hands (low right) to
  // the hole, chopping while the dig is held and resting raised between; only during the dig step. Lit by the scene's
  // lights with a faint fill of its own (as the things given are shown). Analogue drawing of a dramatised act
  let handHoe = null;
  if (PACT && plantHoe && camera) {
    const pivot = new THREE.Group(); pivot.name = 'hand_hoe'; pivot.visible = false;
    const grip = new THREE.Vector3(0.24, -0.34, -0.22), headAt = new THREE.Vector3(0.02, -0.36, -1.12);   // camera space: the hands; the hole, crouched (eye 0.8 m, ~1.1 m off)
    const u = grip.clone().sub(headAt), len = u.length(); u.divideScalar(len);
    const down = new THREE.Vector3(0, -0.91, -0.41), z = down.clone().addScaledVector(u, -down.dot(u)).normalize(), x = new THREE.Vector3().crossVectors(u, z);
    const hoe = makeHoe((kind, map) => onTop(new THREE.MeshStandardMaterial({ map, roughness: kind === 'iron' ? 0.5 : 0.8, metalness: kind === 'iron' ? 0.35 : 0,
      emissiveMap: map, emissive: new THREE.Color().setScalar(0.18), side: THREE.DoubleSide })), { handle_m: len + 0.12, lean: rad(20) });
    hoe.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, z));
    hoe.position.copy(headAt).sub(grip);
    hoe.traverse((o) => { if (o.isMesh) { o.renderOrder = 998; o.frustumCulled = false; o.castShadow = false; } });
    pivot.position.copy(grip); pivot.add(hoe);
    if (!camera.parent) scene.add(camera);
    camera.add(pivot);
    let ph = 0, ang = 0.6;
    handHoe = (dt) => {
      const st = plantActor.active && plantActor.steps[plantActor.i]?.id === 'dig' && !plantActor.anim;
      pivot.visible = st;
      if (!st) { ph = 0; ang = 0.6; return; }
      let want;
      if (plantActor.held) { ph = (ph + dt / 0.62) % 1; want = ph < 0.7 ? 0.62 * (ph / 0.7) : 0.62 * (1 - (ph - 0.7) / 0.3) ** 2; }   // lifted slowly, struck fast
      else { ph = 0; want = 0.45; }
      ang += (want - ang) * Math.min(1, dt * (plantActor.held ? 30 : 6));
      pivot.rotation.x = ang;   // about the hands: + lifts the blade out of the hole
    };
  }
  // where the camera crouches to something on the ground: on the line from it to the player, [nearest, farthest] from
  // it; a player standing nearer steps back first (10 cm steps on the real collision, as a talk does); eye: over the floor there
  const crouchSpot = (foot, [near, far], eye) => {
    const out = player.pos.clone().sub(foot).setY(0), dist = out.length();
    if (dist > 0.01) out.divideScalar(dist); else out.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
    const D = THREE.MathUtils.clamp(dist, near, far);
    const at = foot.clone().addScaledVector(out, D).setY(player.pos.y);
    if (D > dist + 0.01) {
      const p = player.pos.clone(), step = at.clone().sub(p), n = Math.max(1, Math.ceil(step.length() / 0.1));
      step.divideScalar(n);
      for (let i = 0; i < n; i++) { const prev = p.clone(); p.add(step); collide(p, prev); }
      at.copy(p);
    }
    const fl = walker?.floorAt(at.x, at.y - PL.eye_m + 0.6, at.z);
    at.y = (fl ? fl.y : at.y - PL.eye_m) + eye;
    return at;
  };
  const plantAct = async (d) => {
    busy = true; plantAnim = true;
    prompt.hidden = true; current = null;
    overheard.stop(); ohPlaying = null;
    const back = player.pos.clone();
    const at = crouchSpot(plantFoot, PACT.from_m || [0.95, 1.25], PACT.eye_m ?? 0.8);
    document.body.classList.add('talking');
    renderDev();
    await turnTo(plantFoot.clone().add(new THREE.Vector3(0, PACT.look_m ?? 0.3, 0)), 0.8, { from: at });
    const how = await plantActor.run({ viewFrom: at });
    if (how === 'done') {
      sound.play('discovery');
      const A = PLANT.after;   // planted once the door is open: the nurse calls again (as plant('stake'))
      if (A && test(A.if, S.id, store)) store.set(qualify(A.set, S.id));
      d.boxes.r.set.forEach(fl => store.set(qualify(fl, S.id)));
      // the read's closing line(s), said while still down at the trunk
      const ids = [].concat(PACT.after_lines || []);
      const lines = d.boxes.r.lines.filter(l => ids.includes(l.id)).map(l => ({ ...l, if: undefined, cue: [] }));
      if (lines.length) {
        d.name = d.titleWhen.find(x => test(x.if, S.id, store))?.title || d.title0;
        convo = new Conversation({ ...d, boxes: { r: { lines, set: [], unset: [], end: true } } }, { store, ui: textbox, hooks, entry: 'r' });
        renderDev();
        await convo.run();
        convo = null;
      }
      store.set(`${S.id}.${d.flag}`);
    }
    // up again, where the player stood: looking at the young tree, or (called off) at the bare earth as before
    const top = plantPivot && how === 'done' ? new THREE.Box3().setFromObject(plantPivot).max.y : plantFoot.y + 0.4;
    await turnTo(new THREE.Vector3(plantFoot.x, plantFoot.y + 0.62 * (top - plantFoot.y), plantFoot.z), 0.8, { from: back });
    document.body.classList.remove('talking');
    plantAnim = false;
    plantSync();
    busy = false;
    renderDev();
  };
  // ---------- DRAFT, 2026-11-24 (the author: "putting the fallen soy sauce bottle back into the crate with an action then
  // picking it up to give to the soy sauce worker ... build the gating and two step action"; note_by: claude): the crate of
  // empties picked up by hand (game/src/crateact.js). Scene file items.crate.act { draft, read, asked, labels, notice,
  // notice_from_read, eye_m, from_m, lift_m, steps }. Approved and on for everyone the same day ("switch it on for
  // everyone and push"); ?crateact=0, or draft: true without ?draft=1, leaves the crate to the garage's read as before. While the crate is still in the garage its read (act.read) is taken over (readSign): until the
  // worker has spoken of it (flag act.asked) it is only noticed (the read's own lines named in notice_from_read, then
  // act.notice); after that "Pick up" crouches the camera to it, the lying bottle is put back, the crate lifted, and the
  // item's words (items.crate.got) follow. A copy of the crate set down elsewhere (returned:) has the bottle in it
  if (CACT) {
    const node = ENV.scene.getObjectByName(CR.node);
    const actor = node ? new CrateAct({ THREE, node, cfg: CACT, prompt: actPrompt, sound, tier: 'dramatised · the crate is the story\'s' }) : null;
    if (actor?.ok) {
      crateActor = actor;
      for (const x of itemNodes) if (x.it === CR && x.back) x.back.traverse((o) => { if (o.isMesh && /bottle/i.test(o.material?.name || '')) o.geometry = actor.geoIn; });
      // the crate lifted up on screen shows the bottle put back too, not lying beside the crate as baked (2026-11-27)
      flashProps.crate?.g.traverse((o) => { const F = o.userData.flashOf; if (F?.src === actor.bottles) o.geometry = actor.geoIn.clone().applyMatrix4(F.src.matrixWorld).translate(-F.c.x, -F.c.y, -F.c.z); });
      for (const l of [].concat(CACT.notice || [])) checkLine(l, 'items crate act notice');
      itemSync();
      console.info('crate: the pick-up by hand (crateact.js) is on');
    } else problems.warn(`items crate act: ${node ? 'no lying bottle or no free place in the crate' : `no node ${CR.node}`} in this model: the garage's read takes the crate`);
  }
  const crateAsked = () => store.has(qualify(CACT.asked, S.id));
  const crateNotice = async (d) => {   // not asked for yet: looked at, not taken
    prompt.hidden = true; current = null;
    overheard.stop(); ohPlaying = null;
    const t = readAt(d); if (t) turnTo(t, 0.5);
    document.body.classList.add('talking');
    const keep = [].concat(CACT.notice_from_read || []);
    const lines = d.boxes.r.lines.filter(l => keep.includes(l.id)).map(l => ({ ...l, if: undefined, cue: [] }))
      .concat([].concat(CACT.notice || []).map(l => ({ epoch: S.epoch, tier: 'dramatised', ...l, cue: [], speaker: d.id })));
    d.name = d.title0;
    convo = new Conversation({ ...d, boxes: { r: { lines, set: [], unset: [], end: true } } }, { store, ui: textbox, hooks, entry: 'r' });
    renderDev();
    await convo.run();
    convo = null;
    store.set(`${S.id}.${d.flag}`);
    document.body.classList.remove('talking');
    renderDev();
  };
  const crateAct = async (d) => {
    busy = true;
    prompt.hidden = true; current = null;
    overheard.stop(); ohPlaying = null;
    const back = player.pos.clone(), top = crateActor.centre();
    const fl = walker?.floorAt(top.x, top.y + 0.3, top.z), foot = new THREE.Vector3(top.x, fl ? Math.min(fl.y, top.y) : top.y - 0.17, top.z);
    const at = crouchSpot(foot, CACT.from_m || [0.8, 1.1], CACT.eye_m ?? 0.78);
    document.body.classList.add('talking');
    renderDev();
    await turnTo(top, 0.7, { from: at });
    const how = await crateActor.run();
    if (how === 'done') { await giveItem('crate'); store.set(`${S.id}.${d.flag}`); }   // (the flag hides the crate: it is carried)
    await turnTo(top, 0.7, { from: back });
    document.body.classList.remove('talking');
    busy = false;
    renderDev();
  };
  // the keys and the pointer of whichever of these is being done (the planting, the crate)
  const acting = () => (plantActor?.active ? plantActor : crateActor?.active ? crateActor : null);
  addEventListener('blur', () => acting()?.press(false));
  if (plantActor || crateActor) {   // a pointer held on the picture is the act key held (phones; the mouse)
    renderer.domElement.addEventListener('pointerdown', () => acting()?.press(true));
    for (const t of ['pointerup', 'pointercancel']) renderer.domElement.addEventListener(t, () => acting()?.press(false));
  }

  ldSub('Setting up the snail eggs');   // (r27 boundary)
  // ---------- the apple snail eggs knocked into the water (scene file knock:; the author, 2026-11-15: "knocked out and shake the
  // plant, with a scratchy sound"; 2026-11-17: "each of the 8 should be able to be individually knocked over, with the same sound
  // effect and animation"). The eggs and their stems are one node each in the baked present (prompt_f_bake.py KEEP_SEPARATE); here
  // they are split into their clusters by distance (make_scene_lhtwc_present.py _snail_eggs: eight tufts round the ring, each with
  // one cluster), numbered by their angle round the ring so a saved game finds the same ones. Each cluster has a Knock prompt; the
  // knock shakes its tuft and drops it into the water. Flags: game.egg_<n> per cluster, `any` after the first, `flag` when all
  // are gone (the discovery jingle). Lines: `first` after the first knock, `last` after the last, a count toast between.
  // Dramatised, as the task
  const KN = sceneFile.knock;
  const eggClusters = [];   // { n, flag, egg, stem, at }
  const snails = [];        // the adult apple snails (snaileggs.js), for the test API
  let knockFirst = null, knockLast = null, knocking = false;
  // her guide while the player helps (scene knock.guide; the author, 2026-11-25: "she guides us with an omnipresent text
  // bubble (like the crowd text bubbles) to guide us how"): a standing line over her head, or on the strip when she is out
  // of view, while knock.guide.if holds. The first line whose `if` holds (and `aiming`, if given: a Knock prompt showing)
  // is shown; {left} = the clusters still on the rice. Hidden while anything else has the player (a talk, the notebook)
  let knockGuide = null, guideKey = null;
  const guideTick = (free, project) => {
    if (!knockGuide) return;
    const f = figures[knockGuide.who];
    let L = null;
    if (free && era === 'present' && f && here(f) && test(knockGuide.if, S.id, store)) {
      const aiming = current?.kind === 'knock' || knocking;
      L = knockGuide.lines.find(l => test(l.if, S.id, store) && (l.aiming === undefined || l.aiming === aiming)) || null;
    }
    const left = eggClusters.filter(c => !store.has(c.flag)).length;
    const key = L ? `${L.id}:${left}` : null;
    if (key !== guideKey) {
      guideKey = key;
      const fill = (s) => s && s.replace('{left}', left);
      if (L) guide.show({ line: { ...L, en: fill(L.en), zh: fill(L.zh) }, at: captionAt(f), name: cast[knockGuide.who]?.name?.en });
      else guide.hide();
    }
    guide.update(project);
  };
  const meshIn = (o) => { let m = null; o?.traverse((x) => { if (!m && x.isMesh) m = x; }); return m; };
  // a mesh's triangles grouped: assign(c) gives each triangle (its world centroid) a group number, or -1 to leave it out
  const splitMesh = (mesh, groupOf) => {
    const g = mesh.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null;
    const nTri = (idx ? idx.length : pos.count) / 3, out = new Map(), v = new THREE.Vector3(), c = new THREE.Vector3();
    mesh.updateMatrixWorld(true);
    for (let t = 0; t < nTri; t++) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) { const vi = idx ? idx[t * 3 + k] : t * 3 + k; v.fromBufferAttribute(pos, vi).applyMatrix4(mesh.matrixWorld); c.add(v); }
      c.multiplyScalar(1 / 3);
      const gi = groupOf(c);
      if (gi < 0) continue;
      if (!out.has(gi)) out.set(gi, []);
      const a = out.get(gi); for (let k = 0; k < 3; k++) a.push(idx ? idx[t * 3 + k] : t * 3 + k);
    }
    const parts = new Map();
    for (const [gi, a] of out) {
      const geo = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(g.attributes)) geo.setAttribute(name, attr);
      geo.setIndex(a); geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mesh.material);
      m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale);
      m.name = `${mesh.name}_part${gi}`; m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow;
      mesh.parent.add(m); parts.set(gi, m);
    }
    mesh.visible = false;
    return parts;
  };
  if (KN && ENV && S.epoch === 'present') {
    const eggsM = meshIn(ENV.scene.getObjectByName(KN.eggs)), stemsM = meshIn(ENV.scene.getObjectByName(KN.stems));
    if (!eggsM) problems.warn(`knock: no node ${KN.eggs} in the scene (it comes with the next present bake)`);
    else {
      // the clusters: triangles within join_m of a cluster's first triangle join it
      const seeds = [], JOIN = KN.join_m || 0.3;
      const eggParts = splitMesh(eggsM, (c) => {
        let k = seeds.findIndex(s => s.distanceTo(c) < JOIN);
        if (k < 0) { seeds.push(c.clone()); k = seeds.length - 1; }
        return k;
      });
      const ctr = seeds.reduce((a, s) => a.add(s), new THREE.Vector3()).multiplyScalar(1 / seeds.length);
      const order = seeds.map((s, k) => ({ k, ang: Math.atan2(s.z - ctr.z, s.x - ctr.x) })).sort((a, b) => a.ang - b.ang);
      // each stem triangle to its nearest cluster on the ground plane (its tuft), within tuft_m
      const stemParts = stemsM ? splitMesh(stemsM, (c) => {
        let best = -1, bd = KN.tuft_m || 0.5;
        seeds.forEach((s, k) => { const d = Math.hypot(s.x - c.x, s.z - c.z); if (d < bd) { bd = d; best = k; } });
        return best;
      }) : new Map();
      order.forEach(({ k }, i) => {
        const n = i + 1, egg = eggParts.get(k);
        eggClusters.push({ n, flag: `${KN.each || 'game.egg_'}${n}`, egg, stem: stemParts.get(k) || null, at: seeds[k].clone(), home: egg.position.clone() });
      });
      if (eggClusters.length !== (KN.clusters || 8)) problems.warn(`knock: found ${eggClusters.length} egg clusters, expected ${KN.clusters || 8} (join_m ${JOIN})`);
      // the bunches and the snails (game/src/snaileggs.js; the author, 2026-11-24: "more realistic, rather than pink grass"): each
      // baked cluster gives way to a tight bunch of small glossy eggs on the stem's outer side, and a few adult snails sit at the
      // waterline and on one stem. ?eggs=baked shows the baked clusters and no snails (A/B)
      if (params.get('eggs') !== 'baked' && eggClusters.length) {
        const water = ENV.scene.getObjectByName('present_paddy_water');
        const stemLow = (st) => st ? Math.min(...partPoints(st).map(p => p.y)) : null;
        let waterY = water ? new THREE.Box3().setFromObject(water).max.y : null;
        if (waterY == null || !isFinite(waterY)) {   // the stems start 0.08 m under the water (make_scene_lhtwc_present.py)
          const lows = eggClusters.map(c => stemLow(c.stem)).filter(v => v != null);
          waterY = lows.length ? Math.min(...lows) + 0.08 : null;
          // (the bake merges the water into its ground groups, so this is the usual case)
        }
        let riceMats = null;
        const eggGeos = [0, 1, 2].map(v => eggClusterGeometry(9100 + v));
        const paleGeo = eggClusterGeometry(9177, { pale: 0.8 });   // one older bunch, near hatching
        const eggMat = eggMaterial();
        const snailMat = snailMaterial();
        let snailN = 0;
        snails.length = 0;
        const addSnail = (seed, at, quat, sink) => {
          const m = new THREE.Mesh(snailGeometry(seed, { size_m: 0.048 + (seed % 3) * 0.006 }), snailMat);
          m.name = `apple_snail_${++snailN}`; m.userData.tier = SNAIL_EGGS_TIER.snails;
          m.quaternion.copy(quat); m.position.copy(at); m.castShadow = true; m.receiveShadow = true;
          scene.add(m); snails.push(m);
          if (sink != null && waterY != null) {   // set it down so its lowest point is `sink` under the water
            m.updateMatrixWorld(true);
            m.position.y += (waterY - sink) - new THREE.Box3().setFromObject(m).min.y;
          }
          return m;
        };
        for (const c of eggClusters) {
          const { mean, axis } = mainAxis(partPoints(c.egg));
          const out = new THREE.Vector3(mean.x - ctr.x, 0, mean.z - ctr.z).normalize();
          const m = new THREE.Mesh(c.n === 6 ? paleGeo : eggGeos[c.n % 3], eggMat);
          m.name = `snail_eggs_bunch_${c.n}`; m.userData.tier = SNAIL_EGGS_TIER.eggs;
          m.quaternion.copy(basisQuat(axis, out));
          m.position.copy(mean).addScaledVector(out, -0.003);   // pressed to the stem
          m.castShadow = true; m.receiveShadow = true;
          scene.add(m);
          c.egg.visible = false;
          c.egg = m; c.home = m.position.clone();
          // the tuft's stems, rebuilt round and tapered from the author's photo (the baked ones were 12 mm prisms); ?stems=baked: A/B
          if (c.stem && params.get('stems') !== 'baked') {
            const sp = partPoints(c.stem), baseY = Math.min(...sp.map(p => p.y));
            const low = sp.filter(p => p.y < baseY + 0.05), base = low.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / low.length);
            const T = riceTuft({ base, baseY, n: 5, rnd: rng32(9500 + c.n), mats: (riceMats ||= riceMaterials(new URL('game/assets/wildlife/', ROOT).href)),
              carrier: { point: mean.clone().addScaledVector(out, -0.012), axis } });
            T.group.name = `rice_tuft_${c.n}`; scene.add(T.group);
            c.stem.visible = false; c.stem = T.group; c.stemTips = T.tips;
          }
          if (waterY == null || !KN.snails) continue;   // the snails: only with knock.snails (the author, 2026-11-24: only realistic animals; the generated shell is not)
          const side = new THREE.Vector3(-out.z, 0, out.x);
          if (c.n === 2 || c.n === 5) {   // resting at the waterline between the tuft and the ring wall, aperture down
            const at = mean.clone().addScaledVector(out, 0.16).addScaledVector(side, c.n === 2 ? 0.05 : -0.04);
            const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.05, c.n * 1.7, 0, 'YXZ'));
            addSnail(9300 + c.n, at, q, 0.022);
          } else if (c.n === 7) {          // on the stem under the bunch, its aperture to the stem, the shell's foot in the water
            const stemAt = mean.clone().addScaledVector(out, -0.012);
            const at = stemAt.addScaledVector(out, 0.02); at.y = waterY + 0.012;
            addSnail(9300 + c.n, at, basisQuat(new THREE.Vector3(0.15, 1, 0), out.clone().negate()), null);
          }
        }
      }
      // the lines said after the first and after the last knock: checked as the reads' lines are
      const linesOf = (list, w) => [].concat(list || []).map(l => {
        const L = { epoch: S.epoch, tier: 'dramatised', speaker: 'read:knock', ...l, cue: [].concat(l.cue || []) };
        if (!/^dlg-[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/.test(L.id || '')) problems.error(`${w}: line id "${L.id}" must look like dlg-<scene>-001`);
        else if (lineIds.has(L.id)) problems.error(`${w}: line id ${L.id} is used twice (also in ${lineIds.get(L.id)})`);
        else lineIds.set(L.id, w);
        if (!Array.isArray(L.sl)) problems.error(`${w} ${L.id}: needs "sl" ([] if it states no fact)`);
        return L;
      });
      const asDef = (lines) => lines.length ? { id: 'read:knock', character: { id: 'read:knock' }, name: KN.title || { en: 'Paddy field' },
        start: [{ go: 'r' }], boxes: { r: { lines, set: [], unset: [], end: true } }, notebook: {} } : null;
      knockFirst = asDef(linesOf(KN.first, `${SCENE}.yaml knock first`));
      knockLast = asDef(linesOf(KN.last, `${SCENE}.yaml knock last`));
      if (KN.guide) {
        knockGuide = { ...KN.guide, lines: linesOf(KN.guide.lines, `${SCENE}.yaml knock guide`) };
        if (!cast[knockGuide.who]) problems.warn(`${SCENE}.yaml knock guide: "${knockGuide.who}" is not in the cast`);
      }
      const sync = () => { for (const c of eggClusters) if (!c.dropping) c.egg.visible = !(store.has(c.flag) || store.has(KN.flag)); };
      sync();
      store.onChange(sync);   // a new game (reset) brings them back
    }
  }
  ldSub('Loading the animals');   // (r27 boundary)
  // ---------- living things (game/src/wildlife.js; the author, 2026-11-24): butterflies, dragonflies and birds from the page
  // yaml's wildlife: list (areas in EPSG:2326). Perches derived from the scene: the paddy's egg stems' tips, the pond's rocks'
  // tops. ?wildlife=0 leaves them out (A/B, frame time)
  if (ENV && sceneFile.wildlife && params.get('wildlife') !== '0') {
    const perches = { paddy_stems: [], pond_rocks: [] };
    for (const c of eggClusters) if (c.stemTips) perches.paddy_stems.push(...c.stemTips);   // the rebuilt culms' tips
    else if (c.stem?.isMesh) {
      const pts = partPoints(c.stem).sort((a, b) => b.y - a.y);
      const tips = [];   // the tuft's stem tips: the highest points, at least 4 cm apart
      for (const p of pts) { if (tips.length >= 3) break; if (tips.every(q => q.distanceTo(p) > 0.04)) tips.push(p.clone().add(new THREE.Vector3(0, 0.006, 0))); }
      perches.paddy_stems.push(...tips);
    }
    ENV.scene.traverse((o) => {
      if (!o.isMesh || !/present_pond_rock/.test(o.name + ' ' + (o.parent?.name || ''))) return;   // pf_herotree_present_pond_rock_*
      const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return;
      const c = b.getCenter(new THREE.Vector3()); c.y = b.max.y + 0.004; perches.pond_rocks.push(c);
    });
    const hint0 = player.pos.y;
    const gz = sceneFile.groundcover?.zones || {}, noGo = [...(gz.long || []), ...(gz.short || []), ...(gz.wedelia || [])];   // where grass cards grow tall
    const covered = gcMask ? (x, z) => {   // grass cards grow here (the groundcover's mask: grows_on, green, creep)
      const { data, W, H, b } = gcMask, u = (x - b[0]) / (b[2] - b[0]), v = (z - b[1]) / (b[3] - b[1]);
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
      return data[Math.floor(v * H) * W + Math.floor(u * W)] > 0;
    } : null;
    const wlBase = new URL('game/assets/wildlife/', ROOT);
    const wlMeta = await loadJson(new URL('wildlife.json', wlBase).href).catch((e) => { problems.warn(`wildlife: ${e.message || e} (tools/make_wildlife_textures.py)`); return null; });
    const wlModels = sceneFile.wildlife.some(G => G.kind === 'bird' || G.kind === 'flyover') ? await loadBirdModels(wlBase.href) : {};   // the scanned birds (CC BY 4.0)
    ldSub('Setting up the animals');
    wildlife = new Wildlife({ scene, cfg: sceneFile.wildlife, epoch: S.epoch, sound, perches, noGo, covered, markers: sceneFile.markers || {}, texBase: wlBase.href, meta: wlMeta, models: wlModels,
      ground: (x, z, hint) => walker?.floorAt(x, (hint ?? hint0) - 0.32, z),   // { y, mesh }: the ray starts at the hint and looks 8 m down
      // the era's collision: a bird never flies through a wall or roof (the author, 2026-11-24); ?birdwalls=0: the old way, for an A/B
      clear: params.get('birdwalls') === '0' ? null : (a, b) => { const c = walker?.col; if (!c) return true;
        const d = new THREE.Vector3().subVectors(b, a), L = d.length(); if (L < 1e-3) return true;
        d.divideScalar(L); return !(c.sight ? c.sight(a, d, L) : c.raycast(a, d, L)); } });
    ldSub('Setting up the animals: their textures and shaders');   // (r27: its own boundary, timed)
    try { const W = wildlife.prewarm(renderer, camera, scene); BOOT.time('animals prewarm', (W?.textures_ms || 0) + (W?.compile_ms || 0), W || null); } catch (e) { problems.warn(`wildlife prewarm: ${e.message || e}`); }
    ldSub('Setting up the animals: done');
    for (const m of wildlife.problems) problems.warn(m);
    for (const G of sceneFile.wildlife) if (G.perch && !perches[G.perch]?.length) problems.warn(`wildlife: no perches "${G.perch}" in this scene`);
  }
  // the dogs (game/src/dog.js; scene file dog:, 2026-11-25): her dog at spot_stl_dog, dog B crossing the square on path_dog_*.
  // On the walk's collision, lit as the people (lightPerson, peopleShadows: one contact blob each, userData.pplBlob), solid
  // towards the player as the people are; her dog goes to her side while she talks. Gone in a state with people: off (she
  // has left) unless the state says dogs: on. ?dog=0 leaves them out (A/B, frame time)
  // THE HEADSET'S DOGS (2026-12-07; note_by: claude; the author's Quest 2 at Shek Tsai Leng: 29 s on "Bringing in the dogs",
  // single-digit fps, the page going back to loading, and "the second dog jumps and appears unnaturally in the second area"):
  // a headset page (?xr, chosen while loading: XR.presenting may still be false) takes the scene file's dog.xr over its dog
  // block, a shallow copy for this page alone (the scene file and dog.js's defaults are not changed). Shek Tsai Leng's says
  // dog_b: false: her dog alone, so dog B's second parse, its black coat, its crossing's planning and its animation mixer are
  // never made (dog.js loadLog says what was). Her dog keeps its talk, its lead, its following and both states. The desktop
  // page takes the block without dog.xr, as before. ?xrdogb=1: dog B in the headset too (to compare, one variable)
  const dogCfg = !sceneFile.dog ? null : (() => { const { xr: dx, ...base } = sceneFile.dog; return XR && dx && params.get('xrdogb') !== '1' ? { ...base, ...dx } : base; })();
  if (ENV && dogCfg && params.get('dog') !== '0') {
    try {
      ldSub('Bringing in the dogs');
      dogs = await new Dogs({ scene, col: walker?.col, markers: sceneFile.markers, paths: sceneFile.paths, cfg: dogCfg, root: ROOT,
        stage: (item) => ldMark('Bringing in the dogs', item) }).load();
      LD.dogs = dogs.loadLog; console.info('dogs loaded:', JSON.stringify(dogs.loadLog));
      { const L = dogs.loadLog; BOOT.time('dogs', L.total_ms, { fetch_ms: L.fetch_ms, bytes: L.bytes, parse_ms: L.parse_ms, her: L.her && { init_ms: L.her.init_ms, lead_ms: L.her.lead_ms, place_ms: L.her.place_ms }, b: L.b }); }   // (2026-12-07: kept across reloads)
      dogs.problems.forEach(m => problems.warn(m));
      // the villagers and the route people are solid to the dogs (dog.js separate, 2026-12-08)
      dogs.people = () => { const o = []; for (const f of Object.values(figures)) if (f.group.visible) o.push(f.group.position);
        for (const B of routes?.bodies || []) if (!B.hidden && B.f.group.visible) o.push(B.pos); return o; };
      for (const g of dogs.groups) g.userData.pplBlob = { r: 0.42, k: 0.6 };   // one soft blob under the body (no foot bones)
      // her dog keeps to her when she walks out (dog.js heel; scene file dog.her_dog.owner, default the resident)
      const owner = figures[sceneFile.dog?.her_dog?.owner || 'ch-stl-resident'];
      if (owner && dogs.her) dogs.her.owner = owner.group;
      // her dog's one bark when it first stops to wait while leading (the author, 2026-11-25; scene file dog.her_dog.lead.bark):
      // a spot sound at the dog, slot from media/manifest.json; no entry or no file: silent, no warning (the takes come later)
      const BK = sceneFile.dog?.her_dog?.lead?.bark;
      if (BK) dogs.onBark = (p) => { if (sceneSound && sound.buffers?.[BK.slot]?.length) sceneSound._voice(BK.slot, p, BK); };
      // the dogs' noses (the author, 2026-11-28: "ok you can do sniffs for the dog as you recommend"; dog.js header): a sniff on
      // each beat of a dog's sniff clip (scene file dog.sniff), her dog's huff as it stops to wait while leading
      // (dog.her_dog.lead.huff). Generated recipes (sound.js dog_sniff, dog_huff), placed at the dog. ?dogsniff=0 leaves them out
      const SN = sceneFile.dog?.sniff, HF = sceneFile.dog?.her_dog?.lead?.huff;
      if (sceneSound && params.get('dogsniff') !== '0') {
        if (SN) dogs.onSniff = (p, b) => { sceneSound.playRecipe(SN.slot, p, SN, { b }); };
        if (HF) dogs.onHuff = (p) => { sceneSound.playRecipe(HF.slot, p, HF); };
        for (const c of [SN, HF]) if (c && !PLACEHOLDER_SLOTS.includes(c.slot)) problems.warn(`dog: no generated sound called ${c.slot} (sound.js)`);
      }
      // paw taps (2026-11-30, the author: "can the dogs get small trot sounds?"): generated (sound.pawstep), fading with distance
      dogs.onStep = (p, trot) => { const g = (trot ? 0.55 : 0.4) * Math.max(0, 1 - p.distanceTo(player.pos) / (FS.dog_hearing_m || 12)); if (g > 0) sound.pawstep(g, trot); };
      // dog B's barks (2026-11-30; scene file dog.dog_b.bark { slot, gain, ref_m, max_m, rate }): as hers, at its own pitch
      const BB = dogCfg.dog_b?.bark;   // (none when the page has no dog B)
      if (BB) dogs.onBarkB = (p) => { if (sceneSound && sound.buffers?.[BB.slot]?.length) sceneSound._voice(BB.slot, p, BB, { rate: BB.rate || 1 }); };
    } catch (e) { problems.warn(`dog: ${e.message || e}`); dogs = null; }
  }
  // 'on' | 'off' | 'her' (her dog alone, beside her: Shek Tsai Leng's emptied state, the author 2026-11-25)
  const dogsShown = () => { const D = stateDef(); return era !== S.epoch ? 'off' : !D ? 'on' : String(D.dogs ?? (D.people === 'off' ? 'off' : 'on')); };

  const knockEgg = async (n) => {
    const c = eggClusters.find(x => x.n === n);
    if (!c || knocking || convo || busy || store.has(c.flag) || store.has(KN.flag)) return false;
    knocking = true; c.dropping = true;
    sound.play('rustle');
    const st = c.stem, s0 = st ? st.position.clone() : null, e0 = c.home;
    store.set(c.flag);
    await tween(1.0, (k) => {
      if (st) { const a = 0.03 * (1 - k); st.position.set(s0.x + a * Math.sin(k * 46), s0.y, s0.z + a * Math.cos(k * 37)); }
      const t = Math.min(1, k / 0.42);
      c.egg.position.set(e0.x, e0.y - 0.22 * t * t, e0.z);   // the cluster falls to the water
      if (k >= 0.42) c.egg.visible = false;
    });
    if (st) st.position.copy(s0);
    c.egg.position.copy(e0); c.egg.visible = false; c.dropping = false;
    const done = eggClusters.filter(x => store.has(x.flag)).length, of = eggClusters.length;
    const first = !store.has(KN.any);
    if (KN.any) store.set(KN.any);
    // the discovery jingle (the planting's) on the first cluster and on the last (the author, 2026-11-25: "make the same
    // completion sound when you plant the tree happen when you first knock off the snail eggs")
    if (first) sound.play('discovery');
    if (done >= of && !store.has(KN.flag)) { store.set(KN.flag); if (!first) sound.play('discovery'); }
    const def = done >= of ? knockLast : first ? knockFirst : null;
    knocking = false;
    if (!def && KN.count) toast(KN.count.en.replace('{n}', done).replace('{of}', of));
    if (def && !convo) {
      prompt.hidden = true; current = null;
      document.body.classList.add('talking');
      convo = new Conversation(def, { store, ui: textbox, hooks, entry: 'r' });
      renderDev();
      await convo.run();
      convo = null;
      document.body.classList.remove('talking');
      renderDev();
    }
    return true;
  };

  // ---------- conversations ----------
  ldSub('Setting up the conversations');   // (r27, 2026-12-08; note_by: claude: a boundary, so a load that stops here says where; the author's Quest: "Setting up the animals" stayed on through all of this)
  let convo = null, busy = false;
  // a cue that turned the view away from the speaker (her Long Valley, the name panel): the next line said turns it back to
  // whoever says it, unless that line turns the view itself. The last line's turn is kept (the door, the way to go) (2026-11-24 desktop review, the author: "go ahead with groups 1 and 2")
  let lookedAway = false;
  // a speaker's voice blips from where they stand (the author, 2026-11-24: "lets do groups 3"): panned by their side of the view, quieter farther
  // off (the wildlife chirps' rule). Placed when the line starts
  const placedBlip = (blip, f) => {
    if (!f || !blip) return blip;
    const p = f.headPos, dx = p.x - camera.position.x, dz = p.z - camera.position.z, d = Math.hypot(dx, dz) || 0.01, y = player.yaw;
    return { ...blip, pan: THREE.MathUtils.clamp(0.75 * (dx * Math.cos(y) - dz * Math.sin(y)) / d, -0.75, 0.75), gain: THREE.MathUtils.clamp(1.15 - d / 14, 0.45, 1), pos: { x: p.x, y: p.y, z: p.z } };   // pos: a headset places the voice in 3D
  };
  let talkSpeaker = null;   // the figure saying the line now (a headset keeps it drawn: XRCull's keep)
  // the nearest approach of a ray (o, unit d; t >= 0) to the segment a-b: { dist, along (m along the ray) } (consider's body)
  const raySeg = (o, d, a, b) => {
    const u = b.clone().sub(a), w = o.clone().sub(a), A = d.dot(d), B = d.dot(u), C = u.dot(u), D = d.dot(w), E = u.dot(w), den = A * C - B * B;
    let t = den > 1e-9 ? (B * E - C * D) / den : 0, sg = den > 1e-9 ? (A * E - B * D) / den : (C > 0 ? E / C : 0);
    sg = Math.max(0, Math.min(1, sg)); t = Math.max(0, (sg * B - D) / A);   // (the segment's point clamped, the ray's again from it)
    const pr = o.clone().addScaledVector(d, t), ps = a.clone().addScaledVector(u, sg);
    return { dist: pr.distanceTo(ps), along: t };
  };
  const hooks = {
    lineStart: (line, conv) => {
      talkSpeaker = (figures[line.speaker] || figures[conv.owner])?.group || null;
      if (!lookedAway) return;
      lookedAway = false;
      if ([].concat(line.cue).some(c => c.camera)) return;
      const f = figures[line.speaker] || figures[conv.owner];
      if (f && here(f)) turnTo(f.headPos, 0.6, { pitch: PL.talk_pitch });
    },
    // the knock's lines (read:knock) are not a marker's read: their tab is the knock's own title (2026-11-20, was "Read")
    speakerOf: (id) => id.startsWith('item:') ? { id, name: sceneFile.items?.[id.slice(5)]?.got?.title || sceneFile.items?.[id.slice(5)]?.name || { en: 'Item' }, blip: { silent: true } }
      : id.startsWith('zone:') ? { id, name: sceneFile.zones?.[id.slice(5)]?.confirm?.title || { en: 'Leave?' }, blip: { silent: true } }
      : id.startsWith('read:') ? { id, name: (id === 'read:knock' ? KN?.title || { en: 'Paddy field' } : readDefs[id.slice(5)]?.name) || { en: 'Read' }, blip: { silent: true } }
      : { id, name: cast[id]?.name || figureNames[id] || { en: id }, blip: placedBlip(cast[id]?.character?.blip || figures[id]?.def.character.blip, figures[id]), noTab: cast[id]?.character?.name_tab === false },
    // a page heard before the notebook is given is kept quietly (the grandmother on the lawn comes before reception)
    notebookAdd: (page) => { if (notebook.add(page) && store.has('game.has_notebook')) { sound.play('notebook_add'); toast(`Notebook: <b>${page.title.replace(/</g, '&lt;')}</b>`); } },
    cue: async (cue, line, conv) => {
      const who = figures[line.speaker] || figures[conv.owner];
      if (cue.sound) sound.play(cue.sound);
      if (cue.anim) {
        const cam = [].concat(line.cue).find(c => c.camera && c.camera !== conv.owner);
        who?.play(cue.anim, { at: cam ? targetPos(cam.camera) : null, back: () => player.pos });
      }
      if (cue.camera) { const p = targetPos(cue.camera); if (p) { turnTo(p); lookedAway = !!figures[conv.owner] && cue.camera !== conv.owner && cue.camera !== line.speaker; } }
      if (cue.event) {
        const [name, arg] = typeof cue.event === 'string' ? [cue.event] : Object.entries(cue.event)[0];
        if (name === 'give_notebook' && !store.has('game.has_notebook')) { store.set('game.has_notebook'); sound.play('notebook_add'); toast(`You got a <b>notebook</b>. Press ${XR?.presenting ? 'Y' : 'N'} to open it.`); }   // (a headset: Y opens it)
        if (name === 'play_video') {
          // the box's lines kept for under this film's picture (under_video), where their `if:` holds
          const under = (conv.box?.lines || []).filter(l => l.under_video?.id === arg && test(l.if, conv.owner, store));
          const seen = await playMemory(arg, { under });
          for (const id of seen || []) (conv.underShown ||= new Set()).add(id);
        }
        if (name === 'walk_to') figures[conv.owner]?.walkTo(arg);
        if (name === 'open_door') openDoor();
        if (name === 'time_shift') await timeShift(arg);
        if (name === 'give_item') await giveItem(arg);
        if (name === 'set_flag') { if (!store.has(arg)) { store.set(arg); sound.play('discovery'); } }   // a task done (the eggs, 2026-11-15)
        if (name === 'plant') await plant(arg);
      }
    },
  };
  // where a conversation is held: a little apart, camera level, never looking down at them. The player eases back to
  // talk_distance_m if nearer, in 10 cm steps on the real collision (one long step passed through the hall's north wall
  // from the front bench, 2026-11-12).
  // 2026-11-24 (the author: "when you talk to the soy worker, often you are then stuck looking at the door. make us be
  // able to see her when talking"): straight back from her side room led into the open door leaf and the screen, which
  // are walked through (scene file pass_through) but drawn, so the camera sat inside the leaf or behind the screen.
  // Now spots along a fan of directions round "straight back" are walked to, and the best one from which the DRAWN scene
  // leaves her head and chest in sight is taken (nearest talk_distance_m, least moved, least turned). null: stay put.
  const talkSpot = (f) => {
    const c = f.group.position, eye = player.pos;
    const away = eye.clone().sub(c).setY(0), dist = away.length();
    if (dist > 0.01) away.divideScalar(dist); else away.set(Math.sin(player.yaw), 0, Math.cos(player.yaw));
    const D = PL.talk_distance_m;
    const straight = () => {   // the old step straight back (no sight test: preview scenes without a model)
      if (dist >= D) return null;
      const p = eye.clone(), step = c.clone().addScaledVector(away, D).setY(eye.y).sub(p), n = Math.max(1, Math.ceil(step.length() / 0.1));
      step.divideScalar(n);
      for (let i = 0; i < n; i++) { const prev = p.clone(); p.add(step); collide(p, prev); }
      return p;
    };
    if (!walker?.col.sight) return straight();
    const head0 = f.headPos.sub(c);   // her head from her feet; she turns to face the spot, the head swinging with her
    const seen = (p) => {   // her head and, of her face's sides and chest, at least two: nothing drawn in between
      const turn = f.seated ? 0 : Math.atan2(p.x - c.x, p.z - c.z) - f.yaw;
      const head = head0.clone().applyAxisAngle(UP, turn).add(c), to = p.clone().sub(head).setY(0).normalize();
      const side = new THREE.Vector3(-to.z, 0, to.x);
      const aims = [head, head.clone().addScaledVector(side, 0.15), head.clone().addScaledVector(side, -0.15), head.clone().setY(head.y - 0.45)];
      let n = 0;
      for (let i = 0; i < aims.length; i++) {
        const d = aims[i].clone().sub(p), L = d.length();
        const clear = L < 0.3 || !walker.col.sight(p, d.divideScalar(L), L - 0.15);
        if (!clear && i === 0) return false;
        n += clear;
      }
      return n >= 3;
    };
    if (dist > D + 0.6 && seen(eye)) {   // begun from range: step in to D on the real collision, if she stays in sight (2026-11-24 desktop review, the author: "go ahead with groups 1 and 2")
      const p = eye.clone(), step = c.clone().addScaledVector(away, D).setY(eye.y).sub(p), n = Math.max(1, Math.ceil(step.length() / 0.1));
      step.divideScalar(n);
      const wasBusy = busy; busy = true;
      try { for (let i = 0; i < n; i++) { const prev = p.clone(); p.add(step); collide(p, prev); } } finally { busy = wasBusy; }
      return seen(p) && Math.hypot(p.x - eye.x, p.z - eye.z) > 0.3 ? p : null;
    }
    if (dist >= D && seen(eye)) return null;
    const flatTo = (p) => Math.hypot(p.x - c.x, p.z - c.z);
    // the spots: along each direction of the fan, out to the first wall (one ray at hip height) or talk_distance_m;
    // ranked, then sight-tested and walked to (10 cm steps on the real collision) best first, until one holds
    const minD = Math.min(1.3, dist), hip = (walker.eye ? -walker.eye : -PL.eye_m) + 0.95, cand = [];
    const score = (k) => Math.max(0, D - k.d) + 0.35 * k.moved + 0.5 * k.turn;
    if (seen(eye)) cand.push({ p: eye.clone(), d: dist, turn: 0, stay: true });
    for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.1, -2.1, Math.PI]) {
      const dir = away.clone().applyAxisAngle(UP, off);
      const wall = walker.col.raycast(new THREE.Vector3(c.x, eye.y + hip, c.z), dir, D + 0.4);
      const far = Math.min(D, wall ? wall.t - (walker.r ?? 0.22) - 0.05 : D);
      for (let d = far; d >= minD - 1e-6; d -= 0.25) cand.push({ p: new THREE.Vector3(c.x + dir.x * d, eye.y, c.z + dir.z * d), d, turn: Math.abs(off) });
    }
    for (const k of cand) { k.moved = k.stay ? 0 : Math.hypot(k.p.x - eye.x, k.p.z - eye.z); k.score = score(k); }
    cand.sort((a, b) => a.score - b.score);
    const wasBusy = busy; busy = true;   // collide's walk-area call-back stays quiet while spots are tried
    try {
      let walks = 0, short = null;
      for (const k of cand) {
        if (k.stay) return null;
        if (!seen(k.p)) continue;
        const p = eye.clone(), step = k.p.clone().sub(p).setY(0), n = Math.max(1, Math.ceil(step.length() / 0.1));
        step.divideScalar(n);
        for (let i = 0; i < n; i++) { const prev = p.clone(); p.add(step); collide(p, prev); }
        const inSight = seen(p);
        if (inSight && Math.hypot(p.x - k.p.x, p.z - k.p.z) < 0.25) return p;   // reached, and still in sight
        if (inSight && !short && flatTo(p) >= minD) short = p;   // stopped short, but she's in sight from there
        if (++walks >= 12) break;
      }
      if (short) return short;
    } finally { busy = wasBusy; }
    return seen(eye) ? null : straight();   // nowhere better: stay if she's in sight, else as before
  };
  const talk = async (id, entry) => {
    if (convo || busy) return;
    if (!usable(id)) { toast(`${id}'s script has errors: see the test panel`); return; }
    const f = figures[id];
    // called from afar (the walk area's edge: the old woman, the ecologist at the paddy): she calls, the view turns to her,
    // the player stays where they are. talkSpot walked the player to her through anything in between (~58 m in 0.6 s)
    // (2026-11-24 desktop review, the author: "go ahead with groups 1 and 2")
    const far = flat(f.group.position) > PL.talk_range_m + 0.5;
    // in a headset the player is never moved to a talking place (Quest performance pass, 2026-11-30): talkSpot's search walked
    // candidate spots on the full collision before the first line could show, and a headset never moves the view anyway (a
    // turn there resolves at once). The conversation opens where the player stands. A cue's own pose (a story move) still blinks
    const inXR = !!XR?.presenting;
    PROF?.b('talkspot'); const from = far || inXR ? null : talkSpot(f); PROF?.e('talkspot');
    f.faceTo(from || player.pos);
    let pitch = far ? undefined : PL.talk_pitch;
    lookedAway = false;
    if (f.seated && !far) {   // level unless that loses the face: then just enough to hold the head above the text box
      const eye = from || player.pos, h = f.headPos;
      const toHead = Math.atan2(h.y - eye.y, Math.hypot(h.x - eye.x, h.z - eye.z));
      const below = Math.atan(PL.talk_seated_frame * Math.tan(rad(camera.fov / 2)));
      pitch = Math.min(PL.talk_pitch, toHead + below);
    }
    turnTo(f.headPos, 0.6, { pitch, from });
    prompt.hidden = true; current = null;
    // talking to someone in the exchange playing now (the bench pair) cuts it short but counts it as heard: its flags and
    // notebook page are set, so it doesn't start again over the pair when the talk ends (2026-11-24)
    if (ohPlaying?.figs?.has(f)) ohPlaying.heard();
    overheard.stop(); ohPlaying = null;
    document.body.classList.add('talking'); helpOff();
    const withDog = id === 'ch-stl-resident' && dogs;   // her dog comes to her side and sits while she talks (dog.js talk)
    // the talk's state is always let go (Quest performance pass, 2026-11-30): a conversation that threw left `convo` set, and
    // with it every later talk refused (free stays false) for the rest of the visit. A failure closes the box as it stands:
    // nothing is set or given again (Conversation.close's goodbye is not run), the error is counted on the headset's readout
    let ok = false;
    try {
      convo = new Conversation(cast[id], { store, ui: textbox, hooks, entry });
      renderDev();
      if (withDog) dogs.talk(true, figures[id].group.position, new THREE.Vector3(player.pos.x, player.pos.y - PL.eye_m, player.pos.z));
      await convo.run();
      ok = true;
    } catch (e) {
      PROF?.error(e, 'talk'); console.error(`talk ${id} failed:`, e);
      try { if (convo) convo.closed = true; textbox.cancel(); } catch (e2) { /* */ }
    } finally {
      if (withDog) dogs.talk(false);
      convo = null; talkSpeaker = null;
      quietUntil = performance.now() + 400; lastPrompt = `talk${id}`;   // (lastPrompt: no prompt sound for the same person again)
      document.body.classList.remove('talking');
      renderDev();
    }
    // her dog leads the way to the square after the talk (dog.js lead; scene file dog.her_dog.lead, its if:), once
    if (ok && withDog && sceneFile.dog?.her_dog?.lead && test(sceneFile.dog.her_dog.lead.if, S.id, store)) dogs.lead();
    // TALK SETS (scene file talk_sets, 2026-12-03; note_by: claude): a talk with this person that ended while `if` holds sets the
    // flags, whichever box was said (Shek Tsai Leng: the sauce worker's last talk once the three tasks are done empties the village)
    if (ok) for (const R of [].concat(sceneFile.talk_sets || [])) if (R?.character === id && (R.if === undefined || test(R.if, S.id, store))) for (const f of [].concat(R.set || [])) store.set(qualify(f, S.id));
  };
  // reads (scene file reads:, keyed by a plaque_* / hs_* marker): the name panel, the portraits, the signs... a "Read"
  // prompt, then the text in the text box with the panel's name on the tab (review D3; 1982: typed text only)
  // reads_eras: { present: <scene file> }: that era's reads on the same markers (the present's star fruit tree and its
  // plate, on the 1982 sapling's marker), shown only in that era; keyed <marker>@<era>
  const readSrc = [[S.epoch, sceneFile.reads || {}, SCENE]];
  for (const [e, u] of Object.entries(sceneFile.reads_eras || {})) {
    const f = await loadYaml(u).catch(err => { problems.error(`reads_eras ${e}: ${err.message}`); return {}; });
    readSrc.push([e, f.reads || {}, u.split('/').pop().replace(/\.yaml$/, '')]);
    sceneFile.targets = { ...(f.targets || {}), ...(sceneFile.targets || {}) };   // that era's typed places come with its reads (2026-11-25: the present's doors and looks)
  }
  const readDefs = {};
  // lens: true = offered only while the evidence lens is on ("Look closer"); marker: the marker it sits on, when the read's
  // own name is not a marker (a lens read beside an ordinary read on the same marker) (the author, 2026-11-24: "build lens ideas 1-3")
  for (const [ep, reads, file] of readSrc) for (const [rk, r] of Object.entries(reads)) {
    if (ep !== S.epoch && r?.page_only) continue;   // page_only: not offered on another era's page (reads_eras): the fallen star fruit needs its own scene's node and cast (2026-11-26)
    const mk = r?.marker || rk;
    const key = ep === S.epoch ? rk : `${rk}@${ep}`;
    const w = `${file}.yaml reads ${rk}`;
    if (!sceneFile.targets?.[mk] && !sceneFile.markers?.[mk]) problems.warn(`${w}: not a marker in the scene`);
    const lines = [].concat(r?.lines || []).map(l => ({ epoch: r.epoch || ep, tier: r.tier, speaker: `read:${key}`, ...l, cue: [].concat(l.cue || []) }));   // cues: the planting (plant, 2026-11-15)
    if (!lines.length) problems.error(`${w}: no lines`);
    for (const l of lines) {
      if (!/^dlg-[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/.test(l.id || '')) problems.error(`${w}: line id "${l.id}" must look like dlg-<scene>-001`);
      else if (lineIds.has(l.id)) problems.error(`${w}: line id ${l.id} is used twice (also in ${lineIds.get(l.id)})`);
      else lineIds.set(l.id, w);
      if (!l.en) problems.error(`${w} ${l.id}: no English text`);
      if (!Array.isArray(l.sl)) problems.error(`${w} ${l.id}: needs "sl" ([] if it states no fact)`);
      else l.sl.forEach(x => { if (!/^SL-[A-Z]+-\d{3}$/.test(x)) problems.error(`${w} ${l.id}: "${x}" is not an SL-id`); });
      if (!['sourced', 'rule-based', 'inferred', 'analogue', 'dramatised', 'counterfactual'].includes(l.tier)) problems.error(`${w} ${l.id}: tier "${l.tier}"`);
      if (l.tier === 'counterfactual' && !l.lens_note) problems.error(`${w} ${l.id}: a counterfactual line needs lens_note (what is real, with its SL-id)`);
    }
    readDefs[key] = { mk, lens: !!r.lens, flag: ep === S.epoch ? `read_${rk}` : `read_${rk}_${ep}`, id: `read:${key}`, epoch: r.epoch || ep, character: { id: `read:${key}` }, name: r.title || { en: 'Read' },
      title0: r.title || { en: 'Read' }, titleWhen: [].concat(r.title_when || []), labels: [].concat(r.label || []),   // first that holds (flags.js test), else title / Read
      range: r.range_m,   // range_m: from how far the prompt shows (default 2.6; the paddy ring is 4.8 m across)
      start: [{ go: 'r' }], boxes: { r: { lines, set: [].concat(r.set || []), unset: [], end: true } }, notebook: {},   // set: game flags when read (2026-11-15)
      page: r.notebook ? { ...r.notebook } : null,   // notebook: a page the read adds when read (a caption card's full text, group 4, 2026-11-25)
      call: r.call || null,   // call: { character, box, if }: while if holds, looking at it has that character call out her box
      show: r.if ?? null,     // if: the read is offered only while this holds (the fallen star fruit, 2026-11-26; the Y1 errand's lid, 2026-11-25)
      follow: r.follow || null,   // follow: a person's id: the read sits on that person (the chest), not on its marker (the crate's hand-over
                                  // on the mover, 2026-12-09, the author: "the crate interaction is still pointed at the ground in front of the van")
      thenCall: r.then_call || null };   // then_call: { character, box, if, range_m }: after its own lines, she calls out (once her if holds,
    // she is in the scene, not walking, and within range_m, default 20) (the star fruit picked up, 2026-11-26)
    if (r.if !== undefined) checkCondition(r.if, S.id, `${w} if`, problems);
    // instead of the read's own lines (the author, 2026-11-18: the agar tree and the farm call the ecologist's lines once her
    // walk has ended in the backyard)
    if (r.notebook && (!/^nb-[a-z0-9-]+$/.test(r.notebook.id || '') || !r.notebook.title || !r.notebook.summary)) problems.error(`${w}: notebook needs id (nb-...), title and summary`);
    if (r.call && ep !== S.epoch) { /* another era's read on this page (reads_eras): without its caller here it shows its own lines */ }
    else if (r.call && !cast[r.call.character]) problems.error(`${w}: call: ${r.call.character} is not in the cast`);
    else if (r.call && !cast[r.call.character].boxes?.[r.call.box]) problems.error(`${w}: call: ${r.call.character} has no box "${r.call.box}"`);
    const tc = r.then_call;
    if (tc && ep === S.epoch && !cast[tc.character]) problems.error(`${w}: then_call: ${tc.character} is not in the cast`);
    else if (tc && ep === S.epoch && !cast[tc.character].boxes?.[tc.box]) problems.error(`${w}: then_call: ${tc.character} has no box "${tc.box}"`);
  }
  if (crateActor && readDefs[CACT.read]) {   // DRAFT: the garage's prompt while the crate is there: Look, then Pick up
    const L = CACT.labels || {}, has = CR.flag;
    readDefs[CACT.read].labels.unshift({ if: [CACT.asked, `not ${has}`], text: L.take || 'Pick up' }, { if: [`not ${CACT.asked}`, `not ${has}`], text: L.look || 'Look' });
  }
  // the plaques' pictures (scene file photos:, 2026-11-20)
  const PHOTOS = sceneFile.photos || {};
  for (const k of Object.keys(PHOTOS)) if (!readDefs[k]) problems.warn(`photos ${k}: no read of that name`);
  // (2026-11-20, the author: not full screen, larger, in the same text box) a read with pictures runs as any read; each line
  // shows its picture large over the box (line i -> picture i, the last one holding)
  for (const [k, ps] of Object.entries(PHOTOS)) {
    const d = readDefs[k], items = [].concat(ps);
    if (!d || !items.length) continue;
    d.boxes.r.lines.forEach((l, i) => { const it = items[Math.min(i, items.length - 1)];
      l.image = { src: new URL(it.src, ROOT).href, caption: it.credit || '', large: true }; });
  }
  // the nearest 1982 ghost's lens read ("Look closer · 1982"): one read whose place and lines follow the nearest ghost
  // within 3.5 m. Its line ids are templates (the feature's FP id is in the text). Wording: Claude's (the author, 2026-11-24: "let's try visible stake and tree position, and the ghosts")
  const GHOST_NOUN_ZH = { 'a permanent building': '一座永久建築', 'a temporary structure': '一個臨時構築物', 'an open-sided structure': '一個開放式構築物',
    'a structure the photo shows but no sheet draws': '一個照片見到、測量圖冇畫嘅構築物', 'an open-sided structure the photo shows but no sheet draws': '一個照片見到、測量圖冇畫嘅開放式構築物', 'a structure': '一個構築物' };
  const GHOST_IDS = S.id.startsWith('sc-stl') ? ['dlg-stl-present-007', 'dlg-stl-present-008', 'dlg-stl-present-009', 'dlg-stl-present-010'] : ['dlg-lhtwc-present-423', 'dlg-lhtwc-present-424', 'dlg-lhtwc-present-425', 'dlg-lhtwc-present-426'];   // (411 is the ecologist's since 2026-11-25; 412, 413, 415 retired)
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const ZH_DIGIT = '〇一二三四五六七八九';
  const resumedLine = (r, base, D) => {   // the land under a ghost was resumed (the LandsD resumption plans, SL-TEN-057)
    const [y, m, d] = r.date.split('-').map(Number), zhNum = (n) => n <= 10 ? '〇一二三四五六七八九十'[n] : n < 20 ? '十' + ZH_DIGIT[n - 10] : ZH_DIGIT[Math.floor(n / 10)] + '十' + (n % 10 ? ZH_DIGIT[n % 10] : '');
    return { ...base, id: GHOST_IDS[3], tier: 'sourced', sl: [D.sl.resumed],
      en: `Its land was resumed for the new town, under the gazette of ${d} ${MONTHS[m - 1]} ${y}.`,
      zh: `呢幅地喺${String(y).split('').map(c => ZH_DIGIT[+c]).join('')}年${zhNum(m)}月${zhNum(d)}日刊憲，為新發展區收回。` };
  };
  let ghostAt = null, ghostClock = 0;
  if (ghosts) {
    GHOST_IDS.forEach(id => lineIds.set(id, 'ghosts'));   // (the last: the resumption line)
    readDefs.ghost_1982 = { mk: 'ghost_1982_at', lens: true, flag: 'read_ghost_1982', id: 'read:ghost_1982', epoch: S.epoch, character: { id: 'read:ghost_1982' },
      name: { en: '1982', zh: '一九八二年' }, title0: { en: '1982', zh: '一九八二年' }, titleWhen: [], labels: [{ text: 'Look closer · 1982' }], range: 4,
      start: [{ go: 'r' }], boxes: { r: { lines: [], set: [], unset: [], end: true } }, notebook: {}, call: null };
  }
  const ghostTick = (dt) => {
    if (!ghosts || !lens || (ghostClock -= dt) > 0) return;
    ghostClock = 0.2;
    // (r29) the headset's live lens builds no ghost picture (its overlay is never drawn there): the same places and reach from the
    // data alone (ghosts.js nearestLite); the desktop's from the built items, as before
    const n = LENS_LIVE ? ghosts.nearestLite(player.pos, 3.5) : ghosts.nearest(player.pos, 3.5);
    if (!n) { if (ghostAt) { delete sceneFile.targets.ghost_1982_at; ghostAt = null; } return; }
    sceneFile.targets ||= {};
    sceneFile.targets.ghost_1982_at = { x: n.point.x, y: n.point.y + 0.25, z: n.point.z };
    if (ghostAt === n.item) return;
    ghostAt = n.item;
    const base = { epoch: S.epoch, speaker: 'read:ghost_1982', note_by: 'claude', zh_by: 'claude', cue: [] }, D = ghosts.data;
    readDefs.ghost_1982.boxes.r.lines = n.item.kind === 'vat' ? [
      { ...base, id: GHOST_IDS[2], tier: 'inferred', sl: [D.sl.vats],   // (claim check 2026-11-25, the author: "yes apply all nine")
        en: 'A dark round mark on the aerial photograph of 21 December 1982, read as a vat: one of many in this yard.',
        zh: '喺一九八二年十二月二十一日嘅航空照片上面，呢度有個深色圓點，讀作一個醬缸：係呢個醬園入面好多個之一。',
        lens_note: `Read by machine from the photograph: one reader, not yet checked (${D.sl.vats}, low confidence).` },
      ...(n.item.src.resumed ? [resumedLine(n.item.src.resumed, base, D)] : []),
    ] : [
      // (claim check 2026-11-25, the author: "yes apply all nine"): "probably" for an inferred feature; the photo "was read as" showing it, with how it was read
      { ...base, id: GHOST_IDS[0], tier: n.item.src.tier || 'inferred', sl: [D.sl.outlines],
        en: `${n.item.src.id}: ${n.item.src.kind} ${n.item.src.tier === 'sourced' ? '' : 'probably '}stood here in December 1982.`,
        zh: `${n.item.src.id}：一九八二年十二月，呢度${n.item.src.tier === 'sourced' ? '' : '大概'}有${GHOST_NOUN_ZH[n.item.src.kind] || '一個構築物'}。` },
      { ...base, id: GHOST_IDS[1], tier: n.item.src.tier || 'inferred', sl: [D.sl.outlines],
        en: 'Its outline is from the 1:1000 survey sheets, editions nearest 1982, or traced off the photo where no sheet draws it. The aerial photograph of 21 December 1982 was read as showing it standing.',
        zh: '輪廓取自最接近一九八二年版本嘅一千分一測量圖，測量圖冇畫嘅就喺照片上描。一九八二年十二月二十一日嘅航空照片，讀到佢仲喺度。',
        lens_note: n.item.src.checked ? `Read on the photograph by ${['', 'one automated reader', 'two automated readers', 'three automated readers'][n.item.src.readers || 1]}, and checked by eye by the author.`
          : `Read on the photograph by ${['', 'one automated reader', 'two automated readers', 'three automated readers'][n.item.src.readers || 1]}; not yet checked by eye.` },
      ...(n.item.src.resumed ? [resumedLine(n.item.src.resumed, base, D)] : []),
    ];
  };
  // a read on a person (follow:): at the chest, where a thing is handed over (the person's feet + 1.15 m)
  const readFollowAt = (f) => ({ x: f.group.position.x, y: f.group.position.y + 1.15, z: f.group.position.z });
  const readAt = (d) => { const f = d.follow && figures[d.follow]; return f ? new THREE.Vector3(...Object.values(readFollowAt(f))) : targetPos(d.mk); };
  const readSign = async (key) => {
    const d = readDefs[key];
    if (convo || busy || !d) return;
    // DRAFT (?draft=1): the crate in the garage waits for the worker's word, then is picked up by hand (crateAct above)
    if (crateActor && key === CACT.read && era === S.epoch && !store.has(CR.flag)) return crateAsked() ? crateAct(d) : crateNotice(d);
    // DRAFT (?draft=1): the planting is done by hand, not read (plantAct above), while plant.act.if holds
    if (plantActor && key === PLANT.marker && era === S.epoch && test(PACT.if ?? ['game.has_stake', `not ${PLANT.flag}`], S.id, store)) return plantAct(d);
    if (d.call && figures[d.call.character] && test(d.call.if, S.id, store)) {   // she calls out from where she stands
      store.set(`${S.id}.${d.flag}`);
      return talk(d.call.character, d.call.box);
    }
    const t = readAt(d);
    if (t) turnTo(t, 0.5);
    prompt.hidden = true; current = null;
    overheard.stop(); ohPlaying = null;
    document.body.classList.add('talking');
    d.name = d.titleWhen.find(x => test(x.if, S.id, store))?.title || d.title0;
    convo = new Conversation(d, { store, ui: textbox, hooks, entry: 'r' });
    renderDev();
    await convo.run();
    convo = null;
    quietUntil = performance.now() + 400; lastPrompt = `read${key}`;
    if (d.page) hooks.notebookAdd({ ...d.page, from: d.id });
    plantSync();
    store.set(`${S.id}.${d.flag}`);
    document.body.classList.remove('talking');
    renderDev();
    const tc = d.thenCall, tf = tc && figures[tc.character];
    if (tf && here(tf) && !tf.walk && test(tc.if, S.id, store) && flat(tf.group.position) <= (tc.range_m ?? 20)) {
      quietUntil = 0;
      await talk(tc.character, tc.box);
    }
  };
  const tryDoor = () => {
    if (door.open || !door.cfg || era === 'present') return;
    if (test(door.cfg.opens_if, S.id, store)) openDoor();
    else {
      sound.play('door_locked');
      const l = door.cfg.locked;
      if (l) talk(l.character, l.box);
    }
  };
  // the present-day arrival card after the flash (review B, the author 2026-11-12): it stands in for the scene swap
  // until sc-lhtwc-present is exported; the music holds ~1.5 s of near silence under it, then the bird (music.js)
  const arrivalEl = document.createElement('div'); arrivalEl.className = 'arrival'; arrivalEl.hidden = true;
  // a scene's own name card (scene file arrival_title; the author 2026-11-16: "arrival should have text centred saying Shek
  // Tsai Leng, present", as adventure games name an area on entry; 2026-11-17: the same card for both welfare-centre
  // epochs). Either one card { en, zh, sub_en, sub_zh, note, hold_s, on_start } or one per era { '1982-12': {...},
  // present: {...} }: a page that jumps live from 1982 to the present shows the era it lands in
  const AT = sceneFile.arrival_title;
  const escH = (t) => String(t ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const cardFor = (ep) => stateDef()?.card || (!AT ? null : (AT.en ? AT : (AT[ep] || null)));   // (a state's own card first: Shek Tsai Leng emptied, on a reload)
  stage.appendChild(arrivalEl);
  // plain (the entrance film's card, the author, 2026-11-24: "just needs to say Lady Ho Tung centre, not 1982 with the
  // subtitle ... right now its too busy to read"): the name and its Chinese only, no rule, no date
  const arrival = (holdS, { plain = false, card = null } = {}) => {
    const C0 = card || cardFor(era), C = C0 && plain ? { en: C0.en, zh: C0.zh, hold_s: C0.hold_s } : C0;
    arrivalEl.classList.toggle('named', !!C);
    arrivalEl.innerHTML = C
      // as the start card (the author, 2026-11-17, item 2 of work/mockup/ui_frontend/, centred): the name, its Chinese, a
      // short rule, the date in both languages in sentence case
      ? `<div class="arrival-scrim"></div><div class="arrival-title">${escH(C.en)}</div>${C.zh ? `<div class="arrival-zh" lang="zh-Hant">${escH(C.zh)}</div>` : ''}`
        + (plain ? '' : `<div class="arrival-rule"></div><div class="arrival-sub"><span>${escH(C.sub_en || '')}</span>${C.sub_zh ? `<span lang="zh-Hant">${escH(C.sub_zh)}</span>` : ''}</div>`)
        + (C.note ? `<div class="arrival-note">${escH(C.note)}</div>` : '')
      : '<div class="arrival-title">The present</div><div class="arrival-sub">Present-day scenes set c. 2024 · built from 2026 fieldwork</div>';
    const hold = (holdS ?? C?.hold_s ?? 5) * 1000;   // 3.6 -> 5 s (the author, 2026-11-17: the centre text faded too fast)
    arrivalEl.hidden = false; arrivalEl.classList.remove('out');
    setTimeout(() => arrivalEl.classList.add('out'), hold);
    setTimeout(() => { arrivalEl.hidden = true; }, hold + 1000);
  };
  // ?present=baked (demo day, 2026-11-13): the jump into the present goes on to the present's own BAKED scene (the page
  // game/test/sc-lhtwc-present-lit.yaml) at the jump's peak, instead of lighting the preview model live here. The flags
  // and the notebook travel with it. Without the switch nothing changes.
  const PRESENT_PAGE = params.get('present') === 'baked' && S.epoch !== 'present' ? 'sc-lhtwc-present-lit' : null;
  // the way out of a scene (bounds leave { to, page, jump }): the next page, with this run's flags and notebook, its map
  // jump played there after its start card (2026-11-17: the gardens to Shek Tsai Leng)
  const leaveFor = (L) => {
    if (busy) return;
    busy = true;
    for (const f of [].concat(L.set || [])) store.set(qualify(f, S.id));   // ---- GUIDE (missions, 2026-11-27) ---- leave: { set: [flags] }, as a zone's set: the way out taken (game.left_gardens), carried to the next page
    try { SAVE.setItem(`gpnt.test.${L.page}`, JSON.stringify({ flags: [...store.flags], pages: store.pages })); } catch (e) { /* no storage: arrive fresh */ }
    const q = new URLSearchParams(location.search);
    if (!q.get('from')) q.set('from', SCENE);   // a new game from there goes back to the start
    q.set('scene', L.page); for (const k of ['present', 'pose', 'reset', 'arrive', 'at']) q.delete(k);
    if (L.jump) q.set('jump', L.jump); else q.delete('jump');
    goTo(q);
  };
  const goBakedPresent = (stepFx = false) => {
    try {
      const s = { flags: [...new Set([...store.flags, 'game.present'])], pages: store.pages };
      SAVE.setItem(`gpnt.test.${PRESENT_PAGE}`, JSON.stringify(s));
    } catch (e) { /* no storage: arrive fresh */ }
    const q = new URLSearchParams(location.search);
    q.set('scene', PRESENT_PAGE); q.delete('present'); q.delete('pose'); q.delete('reset'); q.set('arrive', stepFx ? 'fx' : '1');
    q.set('from', SCENE);   // a new game from the present's notebook goes back here
    // arrive where you stood, facing the way you faced: the two models share one origin (CLAUDE.md section 5)
    q.set('at', [player.pos.x, player.pos.y, player.pos.z, player.yaw, player.pitch].map(v => v.toFixed(3)).join(','));
    goTo(q);
  };
  const timeShift = async (to) => {
    if (to === 'present' && PRESENT_PAGE) {
      busy = true;
      store.set('game.present');
      // in a headset (2026-11-27): the sound and a slow fade to dark, then the present's page. Not the step-print: it turns
      // the view (never, while it can be seen) and waits on the desktop picture. The page change ends the VR session; the
      // present's page loads its own headset copy and shows Enter VR again
      if (XR?.presenting) {   // (r38: no prefetch here: the page goes in 1.4 s, its buffers would only add to this page's memory)
        sound.play('time_shift');
        await XR.blink(() => goBakedPresent(), 1.4, 0.3);
        return;
      }
      // the step-printed jump across the page change (the author, 2026-11-26: "add the transition we had in the wan kai war
      // style from going through the side door, instead of the white time skip we have now"). ?jumpfx=white: the plain white
      // fade of 2026-11-25, to compare
      if (style.time_skip?.picture === false || params.get('jumpfx') === 'white') {
        sound.play('time_shift');
        fade.classList.add('on');
        await sleep(1500);
        goBakedPresent();
        return;
      }
      music.duck((style.time_skip?.duration_s ?? 4.6) + 6);
      sound.play('time_shift');
      prefetchPresent();
      const P = style.time_skip?.peak_s ?? 2.3;
      // look back (ui_style time_skip.look_back; the author, 2026-11-26: "yes I want that in"): the view turns back through
      // the doorway at the hall being left, and the present opens facing that same doorway, shut. The step-print then holds
      // there, still smearing the live hall, until the present's files are downloaded (holdUntil, at most 8 s), and its last
      // frame is carried over as the present page's loading picture, which blooms to the flash while that page sets up;
      // the present's page plays the rest from the flash (arrive=fx)
      const yawStart = player.yaw, pitchStart = player.pitch, drift = rad(style.time_skip?.drift_deg ?? 12), turnS = style.time_skip?.look_back_s ?? 1.4;
      let yawBack = yawStart, pitchBack = pitchStart;
      if (style.time_skip?.look_back !== false) {
        const back = (sceneFile.targets?.look_back) || { x: 0, y: 1.4, z: 0 };
        const dx = back.x - player.pos.x, dz = back.z - player.pos.z;
        yawBack = Math.atan2(-dx, -dz); yawBack = yawStart + Math.atan2(Math.sin(yawBack - yawStart), Math.cos(yawBack - yawStart));
        pitchBack = Math.atan2((back.y ?? 1.4) - player.pos.y, Math.hypot(dx, dz));
      }
      await fx.run({
        endAt: P - 0.3, holdUntil: () => presentFetchDone, holdMax_s: 8,
        onEnd: () => { try { SAVE.setItem('gpnt.jumpframe', renderer.domElement.toDataURL('image/jpeg', 0.72)); } catch (e) { /* no storage: a plain white */ } },
        onFrame: (a, t) => {
          const k = Math.min(1, t / turnS), e = k * k * (3 - 2 * k);
          player.yaw = yawStart + (yawBack - yawStart) * e + drift * a * Math.sin(t * 0.7) * 0.5 + 0.004 * a * Math.sin(t * 13.1);
          player.pitch = pitchStart + (pitchBack - pitchStart) * e + 0.04 * a * Math.sin(t * 0.5) + 0.003 * a * Math.sin(t * 17.3);
        },
      });
      player.yaw = yawBack; player.pitch = pitchBack;
      goBakedPresent(true);
      return;
    }
    if (style.time_skip?.picture !== false) {   // the step-printed picture, with the chosen sound
      busy = true;
      // ui_style time_skip.look_back: true turns the view back through the doorway at the place you've left; false
      // (the author, 2026-11-12) keeps it facing on, out over the gardens, with only the hand-held sway
      const yawStart = player.yaw, pitchStart = player.pitch;
      let yawBack = yawStart, pitchBack = pitchStart;
      if (style.time_skip?.look_back !== false) {
        const back = (sceneFile.targets?.look_back) || { x: 0, y: 1.4, z: 0 };
        const dx = back.x - player.pos.x, dz = back.z - player.pos.z;
        yawBack = Math.atan2(-dx, -dz);
        const dyw = yawBack - yawStart;
        yawBack = yawStart + Math.atan2(Math.sin(dyw), Math.cos(dyw));
        pitchBack = Math.atan2((back.y ?? 1.4) - player.pos.y, Math.hypot(dx, dz));
      }
      const drift = rad(style.time_skip?.drift_deg ?? 12), turnS = style.time_skip?.look_back_s ?? 1.4;
      if (sound.timeShiftStyle === 'doyle') {   // the background freezes into a stutter and comes back
        if (music.running) music.timeSkip(to, { peak_s: style.time_skip?.peak_s ?? 2.3 });
        else setTimeout(() => sound.play('time_shift', { style: 'swell', gain: style.music?.swell_gain ?? 1.5 }), 700);
      } else {                                   // a sound-only option (e.g. swell_field), the background dipped under it
        music.duck((style.time_skip?.duration_s ?? 4.6) + 0.5);
        sound.play('time_shift');
      }
      await fx.run({
        onPeak: () => { if (to === 'present') { store.set('game.present'); stripPresentTree(ENVP?.scene); } else store.unset('game.present'); setEra(to); if (to === 'present') { shutDoor(); arrival(); if (sound.timeShiftStyle !== 'doyle') music.duck(1.5, { to: 0.02, back: 1.0 }); } },   // near silence, then the bird
        onFrame: (a, t) => {   // turn back, then a slow hand-held sway with a little shake
          const k = Math.min(1, t / turnS), e = k * k * (3 - 2 * k);
          player.yaw = yawStart + (yawBack - yawStart) * e + drift * a * Math.sin(t * 0.7) * 0.5 + 0.004 * a * Math.sin(t * 13.1);
          player.pitch = pitchStart + (pitchBack - pitchStart) * e + 0.04 * a * Math.sin(t * 0.5) + 0.003 * a * Math.sin(t * 17.3);
        },
      });
      player.yaw = yawBack; player.pitch = pitchBack;
      busy = false;
      if (to !== 'present') toast('December 1982');
      return;
    }
    busy = true;
    sound.play('time_shift');
    fade.classList.add('on');
    await sleep(1500);
    if (to === 'present') { store.set('game.present'); stripPresentTree(ENVP?.scene); } else store.unset('game.present');
    setEra(to);
    if (to === 'present') { shutDoor(); arrival(); }
    await sleep(500);
    fade.classList.remove('on');
    await sleep(800);
    busy = false;
    if (to !== 'present') toast('December 1982');
  };

  // ---------- zones (scene file zones:, 2026-11-25; CLAUDE.md s. 7 zone_* markers) ----------
  ldSub('Setting up the zones and the story states');   // (r27 boundary)
  // Every zone_* marker of the model is a zone: a disc of radius_m (the scene file's, else the marker's extras.radius_m,
  // else 2 m) round it, 3 m up and down. Entering and leaving any zone is a scene event (sceneEvent { kind: 'zone', zone,
  // phase: 'enter' | 'exit' }; onZone(fn) inside this file), so routes, sounds and beats can start on it. A zone the scene
  // file configures does something there:
  //   zones: <name>: { marker?, radius_m?, if?, prompt?, once?, confirm?, set?, leave?, toast?, sound? }
  //     marker    the marker it sits on, when the key isn't one (door_exit)
  //     if        a flag condition: offered only while it holds
  //     prompt    the E prompt's words while inside; without one the zone acts as the player walks in (once: true default)
  //     confirm   { id, en, zh, title, yes, no }: a question in the text box first (a line id, as any shown line)
  //     set       flags set when it acts
  //     leave     { to, page, jump } the next page, as bounds leave; { to, card } a stand-in card (cards: <card>) while the
  //               next scene isn't built
  //     talk      <character> or { character, box }: that person talks as the player walks in (2026-11-25, the y1 agent: the
  //               Y1 worker stops the player at the yard's opening; with once: false, again each time the player walks back in)
  const ZCFG = sceneFile.zones || {};
  const zoneListeners = [];
  const onZone = (fn) => zoneListeners.push(fn);
  const zones = {};
  for (const [name, m] of Object.entries(sceneFile.markers || {})) if (name.startsWith('zone_')) zones[name] = { name, m, cfg: null };
  for (const [name, Z] of Object.entries(ZCFG)) {
    const m = sceneFile.markers?.[Z.marker || name] || sceneFile.targets?.[Z.marker || name];
    if (!m) { problems.warn(`zones ${name}: no marker ${Z.marker || name} in the scene`); continue; }
    zones[name] = { name, m, cfg: Z };
    if (Z.if !== undefined) checkCondition(Z.if, S.id, `${SCENE}.yaml zones ${name} if`, problems);
    if (Z.talk && !cast[Z.talk.character || Z.talk]) problems.warn(`zones ${name}: talk ${Z.talk.character || Z.talk} is not in the cast`);
    if (Z.confirm) checkLine(Z.confirm, `zones ${name} confirm`);
    if (Z.leave?.card && !sceneFile.cards?.[Z.leave.card]) problems.warn(`zones ${name}: leave card ${Z.leave.card} is not in cards:`);
    if (Z.leave?.travel && !manifest.entries.some((x) => x.id === Z.leave.travel && x.kind === 'video')) problems.warn(`zones ${name}: leave travel ${Z.leave.travel} is not a video in media/manifest.json`);
  }
  for (const z of Object.values(zones)) z.r = z.cfg?.radius_m ?? z.m.extras?.radius_m ?? 2;
  const inZone = (z, p = player.pos) => Math.hypot(p.x - z.m.x, p.z - z.m.z) < z.r && Math.abs(p.y - PL.eye_m - (z.m.y ?? 0)) < 3;
  const zoneOffered = (z) => !!z.cfg && test(z.cfg.if, S.id, store) && !((z.cfg.once ?? !z.cfg.prompt) && store.has(`${S.id}.used_${z.name}`));
  // the stand-in for a scene not built yet (leave { card }): the progress kept for it, a fade, its name card held, and a way
  // back (testers). Its card: cards: <name> { en, zh, sub_en, sub_zh, note }
  const standInEl = document.createElement('div'); standInEl.className = 'standin'; standInEl.hidden = true; stage.appendChild(standInEl);
  let standInAt = null;
  const standIn = async (L, { after = false } = {}) => {   // after: it follows the departure film (travelFilm), which saved and left already
    const C = sceneFile.cards?.[L.card] || { en: L.to };
    busy = true; prompt.hidden = true; current = null;
    if (!after) {
      try { SAVE.setItem(`gpnt.test.${L.to}`, JSON.stringify({ flags: [...store.flags], pages: store.pages })); } catch (e) { /* no storage */ }
      sceneEvent({ kind: 'leave', to: L.to, card: L.card });
      overheard.stop(); ohPlaying = null;
    }
    fade.classList.add('on');
    await sleep(after ? 300 : 1500);
    standInEl.innerHTML = `<div class="standin-title">${escH(C.en)}</div>${C.zh ? `<div class="standin-zh" lang="zh-Hant">${escH(C.zh)}</div>` : ''}`
      + `<div class="standin-rule"></div><div class="standin-sub"><span>${escH(C.sub_en || '')}</span>${C.sub_zh ? `<span lang="zh-Hant">${escH(C.sub_zh)}</span>` : ''}</div>`
      + (C.note ? `<div class="standin-note">${escH(C.note)}</div>` : '') + `<button class="standin-back">Back to ${escH(S.title || 'the scene')}</button>`;
    standInEl.hidden = false; standInAt = L.to;
    requestAnimationFrame(() => standInEl.classList.add('on'));
    standInEl.querySelector('.standin-back').onclick = standInBack;
    renderDev();
  };
  // the way back from the stand-in: its button on the page; in a headset its row on the panel, B, the trigger or a pinch (the
  // key handler and uiConfirm below). (2026-12-04, the author's Quest test, note_by: claude: the card was a page element only,
  // never drawn in the headset, and busy took every button, so taxi_after left the player frozen with nothing shown)
  const standInBack = () => {
    if (!standInAt) return;
    standInEl.classList.remove('on'); standInEl.hidden = true; standInAt = null;
    fade.classList.remove('on'); busy = false; quietUntil = performance.now() + 400; sceneEvent({ kind: 'back', to: S.id }); renderDev();
  };
  // the stand-in as the headset's panel shows it (its title, Chinese, date line, note, and the way back as its one row)
  const standInXR = () => standInAt && !standInEl.hidden ? { name: standInEl.querySelector('.standin-title')?.textContent || '',
    zh: standInEl.querySelector('.standin-zh')?.textContent || '', en: [...standInEl.querySelectorAll('.standin-sub span')].map((x) => x.textContent).filter(Boolean).join('  '),
    note: standInEl.querySelector('.standin-note')?.textContent || '', choices: [standInEl.querySelector('.standin-back')?.textContent || 'Back'], sel: XR?.endSel ?? -1 } : null;
  // ---- ENDING (film + end card, 2026-11-27) ----
  // leave { film: <media manifest id>, card: <cards: name> } (the author, 2026-11-27: "for the final, have an end video
  // for a conclusion of the game"): the two ways out of Shek Tsai Leng. The scene's leave event first (its sound goes
  // out; nothing brings it back), a fade to black, the film full frame (Space / Esc / Enter / click skip it), then the
  // END CARD over black: the title, the credits line, "Start a new game", and an empty .end-missions (filled by whoever
  // listens for the scene event { kind: 'ending', phase: 'card' } on window 'gpnt:scene'). game.ending_seen is set when
  // the film has played or been skipped. A player who left early never saw the village emptied: the film tells it, and
  // the author's page "What remains" (states b notebook:) is given here, quietly, if not held. The card comes up at
  // the manifest's film_s (else the film's end): a score may ring on after it (work/cutscenes/cs-ending/SOUND.md). The
  // card has no sound of its own. Its look is in this block (no ui.css rule needed).
  const endingEl = document.createElement('div'); endingEl.className = 'ending'; endingEl.hidden = true; stage.appendChild(endingEl);
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: `
    .ending { position: absolute; inset: 0; z-index: 64; background: #000; color: #f3f1e9; opacity: 0; transition: opacity 1.2s ease; overflow: hidden; }
    .ending[hidden] { display: none; }
    .ending.on { opacity: 1; }
    .ending video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; background: #000; transition: opacity 1s ease; }
    .ending.card video { opacity: 0; }
    .ending-skip { position: absolute; right: 26px; top: 24px; color: #e9dcc0; opacity: 0; font: 13px var(--tb-font-name); pointer-events: none;
      text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9); animation: ending-skip 7s ease 0.6s 1 both; }   /* top right: the film's credit line runs along its bottom edge; it leaves after a few seconds */
    @keyframes ending-skip { 0% { opacity: 0; } 8% { opacity: 0.75; } 80% { opacity: 0.75; } 100% { opacity: 0; } }
    .ending.card .ending-skip { display: none; }
    .end-card { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; text-align: center;
      padding: 5vh 6vw; box-sizing: border-box; overflow: auto; opacity: 0; pointer-events: none; transition: opacity 1.4s ease; }
    .end-card::before, .end-card::after { content: ''; flex: 1 0 0; }   /* centred, and scrolls from its top when taller than the stage */
    .ending.card .end-card { opacity: 1; pointer-events: auto; }
    .end-title { font: 400 52px/1.15 'Noto Serif TC', serif; }
    .end-zh { font: 400 34px/1.3 'Noto Serif TC', serif; margin-top: 8px; opacity: 0.92; letter-spacing: 0.08em; }
    .end-rule { width: 64px; height: 1px; background: currentColor; opacity: 0.5; margin: 20px auto 14px; flex: none; }
    .end-sub { font: 400 16px/1.5 'Noto Sans TC', sans-serif; opacity: 0.85; display: flex; flex-wrap: wrap; gap: 4px 16px; justify-content: center; }
    .end-missions { width: min(760px, 100%); margin: 26px auto 0; text-align: left; font: 400 15px/1.55 'Noto Sans TC', sans-serif; }
    .end-missions:empty { margin: 0; }
    .end-actions { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; margin-top: 30px; }
    .end-actions button { font: 500 15px/1 'Noto Sans TC', sans-serif; color: inherit; background: none; border: 1px solid rgba(243, 241, 233, 0.45);
      border-radius: 4px; padding: 12px 20px; cursor: pointer; }
    .end-actions button.end-new { background: #f3f1e9; color: #14110e; border-color: #f3f1e9; }
    .end-actions button:hover, .end-actions button:focus-visible { outline: 2px solid #e9dcc0; outline-offset: 2px; }
    .end-actions button span + span { margin-left: 0.7em; opacity: 0.8; }
    .end-credits { max-width: 820px; margin-top: 34px; font: 400 12.5px/1.6 'Noto Sans TC', sans-serif; opacity: 0.62; display: grid; gap: 6px; }
  ` }));
  let endingAt = null;   // null | 'film' | 'card'
  const endingCard = (L) => {
    if (endingAt === 'card') return;
    endingAt = 'card';
    const C = sceneFile.cards?.[L.card] || { en: 'The end' };
    const two = (o, d) => `<span>${escH(o?.en || d)}</span>${o?.zh ? `<span lang="zh-Hant">${escH(o.zh)}</span>` : ''}`;
    let card = endingEl.querySelector('.end-card');
    if (!card) { card = document.createElement('div'); card.className = 'end-card'; endingEl.appendChild(card); }
    card.innerHTML = `<div class="end-title">${escH(C.en)}</div>${C.zh ? `<div class="end-zh" lang="zh-Hant">${escH(C.zh)}</div>` : ''}<div class="end-rule"></div>`
      + `<div class="end-sub"><span>${escH(C.sub_en || '')}</span>${C.sub_zh ? `<span lang="zh-Hant">${escH(C.sub_zh)}</span>` : ''}</div>`
      + `<div class="end-missions"></div>`
      + `<div class="end-actions"><button type="button" class="end-new">${two(C.new_game, 'Start a new game')}</button>`
      + `<button type="button" class="end-again">${two(C.again, 'Watch the film again')}</button>`
      + `<button type="button" class="end-back">${two(C.back, `Return to ${S.title || 'the scene'}`)}</button></div>`
      + `<div class="end-credits"><span>${escH(C.credits || '')}</span>${C.credits_zh ? `<span lang="zh-Hant">${escH(C.credits_zh)}</span>` : ''}`
      + `${keymap?.data?.credits?.csdi_short ? `<span>${escH(keymap.data.credits.csdi_short)}</span>` : ''}</div>`;
    card.onclick = (ev) => ev.stopPropagation();   // a click on the card is never the film's "click to skip"
    card.querySelector('.end-new').onclick = () => newGame('end card');
    card.querySelector('.end-again').onclick = () => endingFilm(L, true);
    card.querySelector('.end-back').onclick = () => endingReturn();
    endingEl.classList.add('card');
    sceneEvent({ kind: 'ending', phase: 'card', card: L.card });
    renderDev();
  };
  const endingFilm = async (L, again = false) => {
    if (endingAt === 'film' || (busy && !again)) return;
    const e = manifest.entries.find(x => x.id === L.film && x.kind === 'video');
    busy = true; prompt.hidden = true; current = null; endingAt = 'film';
    if (!again) {
      try { SAVE.setItem(`gpnt.test.${L.to}`, JSON.stringify({ flags: [...store.flags], pages: store.pages })); } catch (err) { /* no storage */ }
      sceneEvent({ kind: 'leave', to: L.to, film: L.film, card: L.card });
      overheard.stop(); ohPlaying = null;
    }
    endingEl.classList.remove('card'); endingEl.querySelector('video')?.remove(); endingEl.querySelector('.ending-skip')?.remove();
    endingEl.hidden = false;
    requestAnimationFrame(() => endingEl.classList.add('on'));
    if (!again) await sleep(2000);   // the black comes up while the scene's sound goes out (its leave event: 2 s)
    let video = null, raf = 0, settled = false;
    // failed (2026-11-30): the film could not play (its file, the browser refusing it even muted): on to the card, but not
    // recorded as seen (game.ending_seen stays unset; the card's "again" plays it); was recorded either way
    const finish = (skipped, failed = false) => {
      if (settled) return; settled = true;
      cancelAnimationFrame(raf); memory = null;
      if (!failed && !store.has('game.ending_seen')) store.set('game.ending_seen');
      const page = sceneFile.states?.b?.notebook;   // the author's reflection, for the player who never saw the emptying
      if (page && !store.pages.some(p => p.id === page.id)) notebook.add({ ...page });
      if (video && skipped) {   // a skipped film's sound fades, never cuts; then the card in silence
        const v = video, v0 = v.volume, t0 = performance.now();
        const down = () => { const k = Math.min(1, (performance.now() - t0) / 500); v.volume = v0 * (1 - k); if (k < 1) requestAnimationFrame(down); else v.pause(); };
        down();
      }
      sceneEvent({ kind: 'ending', phase: failed ? 'failed' : skipped ? 'skipped' : 'played', film: L.film });
      endingCard(L);
    };
    memory = { skip: () => finish(true, xrUnseen(video)) };   // Space / Esc / Enter, as any film (the key handler's `memory`; a headset: no picture yet, not seen)
    endingEl.onclick = () => { if (endingAt === 'film') finish(true); };
    sceneEvent({ kind: 'ending', phase: 'film', film: L.film });
    if (!e?.local) {   // no file yet: straight to the card (the flag still set: there was nothing to watch)
      problems.warn(`ending film ${L.film}: no local file in media/manifest.json`); finish(false); return;
    }
    video = document.createElement('video');
    video.src = new URL(e.local, ROOT); video.playsInline = true; video.preload = 'auto'; filmWatch(video);
    video.onended = () => finish(false, filmUnseen(video));
    video.onerror = () => { console.warn(`ending film ${L.film}: cannot play ${e.local}`); filmTrouble(video, 'failed', { giveUp: () => finish(false, true) }); };
    endingEl.prepend(video);
    endingEl.insertAdjacentHTML('beforeend', '<div class="ending-skip">Space / Esc / click: skip</div>');
    const cardAt = e.film_s || Infinity;   // the picture's own length: a score's tail may ring on under the card
    const watch = () => { if (settled) return; if (video.currentTime >= cardAt) { finish(false, filmUnseen(video)); return; } raf = requestAnimationFrame(watch); };
    raf = requestAnimationFrame(watch);
    video.play()?.catch(() => { if (settled) return; video.muted = true; video.play().catch(() => filmTrouble(video, 'blocked', { giveUp: () => finish(false, true), retry: false })); });
    renderDev();
  };
  // BACK TO THE SCENE FROM THE END CARD (2026-12-04, the author's Quest test: the card had only a new game and the film again; no
  // way back to Shek Tsai Leng; note_by: claude): its third button, or B / Esc. The card and the film taken down (the video
  // element released, so the headset's film screen and its layers go), busy and the scene's sound back (its 'back' event, as the
  // stand-in's), the prompt quiet for 0.4 s. The progress is kept as it is: the flags the way out set (game.stl_left...), the
  // village as it was (populated or emptied), game.ending_seen if the film was seen; the taxi can be taken again
  const endingReturn = () => {
    if (endingAt !== 'card') return;
    endingAt = null; memory = null;
    const v = endingEl.querySelector('video'); if (v) { v.pause(); v.removeAttribute('src'); v.load?.(); v.remove(); }
    endingEl.querySelector('.ending-skip')?.remove();
    endingEl.classList.remove('on', 'card'); endingEl.hidden = true;
    if (XR) XR.endSel = -1;
    busy = false; prompt.hidden = true; current = null; quietUntil = performance.now() + 400;
    sceneEvent({ kind: 'back', to: S.id }); sceneEvent({ kind: 'ending', phase: 'returned' });
    renderDev();
  };
  // ---- /ENDING ----
  // ---- THE DEPARTURE FILM (leave { travel: <manifest id>, card }, 2026-12-04; note_by: claude) ----
  // The author, 2026-12-04: after the emptying, "Ride to Ho Sheung Heung -> play the existing approved
  // cs-map-jump-stl-hsh_part1 -> show the repaired hsh_stand_in card -> Back returns to playable STL", played from this page
  // (the map jump's own path, ?jump=, plays on the destination page, and Ho Sheung Heung's page does not exist yet). Travel,
  // not the ending: the progress kept and the scene's leave event as the stand-in's (its sound goes out; Back brings it back),
  // no flag, no notebook page, no end card. The clip as approved: full frame, letterboxed (its 16:9 kept), its own (silent)
  // track, no look, no music added. In a headset it is on the film screen (xr.js XRFilm finds the .film box's video); Skip
  // there (pinch / trigger), or B, Space, Esc, Enter, a click. A press within 1 s of the start does not skip it (the press
  // that asked for it, or a quick second one: the emulated check's double press landed at 0.7 s). A file that cannot play: Retry / Continue in a headset, at once on the desktop; then the card as
  // well, its result 'failed' (never 'played'). travelLog: the last results, for the checks (__test.travel)
  const travelEl = document.createElement('div'); travelEl.className = 'film travel'; travelEl.hidden = true; stage.appendChild(travelEl);
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent:
    '.film.travel { transition: opacity 0.6s ease; } .film.travel video { width: 100%; height: 100%; object-fit: contain; }' }));
  let travelAt = null; const travelLog = [];
  const travelFilm = async (L) => {
    if (travelAt || busy || memory) return;
    const e = manifest.entries.find(x => x.id === L.travel && x.kind === 'video');
    travelAt = L.travel; busy = true; prompt.hidden = true; current = null;
    try { SAVE.setItem(`gpnt.test.${L.to}`, JSON.stringify({ flags: [...store.flags], pages: store.pages })); } catch (err) { /* no storage */ }
    sceneEvent({ kind: 'leave', to: L.to, travel: L.travel, card: L.card });
    overheard.stop(); ohPlaying = null;
    const rec = { id: L.travel, t0: performance.now(), result: null, media_s: 0, xrPictured: false };
    travelLog.push(rec); if (travelLog.length > 8) travelLog.shift();
    let video = null, settled = false;
    const finish = (how) => {   // how: 'played' | 'skipped' | 'unseen' (a headset never pictured it) | 'failed' (the file could not play)
      if (settled) return; settled = true; memory = null;
      if (how === 'played' && filmUnseen(video)) how = video?.error ? 'failed' : 'unseen';
      Object.assign(rec, { result: how, media_s: video ? +video.currentTime.toFixed(2) : 0, xrPictured: !!video?.xrPictured, ms: Math.round(performance.now() - rec.t0) });
      sceneEvent({ kind: 'travel', phase: how, film: L.travel });
      travelEl.style.opacity = '0';
      setTimeout(() => { video?.pause(); video?.removeAttribute('src'); video?.load?.(); travelEl.hidden = true; travelEl.innerHTML = ''; travelEl.style.opacity = '';
        travelAt = null; standIn(L, { after: true }); }, 600);
    };
    memory = { skip: () => { if (performance.now() - rec.t0 > 1000) finish(video?.error ? 'failed' : filmUnseen(video) ? 'unseen' : 'skipped'); } };
    travelEl.onclick = () => memory?.skip?.();
    travelEl.style.opacity = '0'; travelEl.hidden = false;
    if (XR?.presenting) travelEl.style.opacity = '1'; else requestAnimationFrame(() => { travelEl.style.opacity = '1'; });   // (a headset's page may not animate: the intent at once)
    if (!e?.local) { problems.warn(`travel film ${L.travel}: no local file in media/manifest.json`); finish('failed'); return; }
    video = document.createElement('video');
    video.src = new URL(e.local, ROOT); video.playsInline = true; video.preload = 'auto'; filmWatch(video);
    video.onended = () => finish('played');
    video.onerror = () => { console.warn(`travel film ${L.travel}: cannot play ${e.local}`); filmTrouble(video, 'failed', { giveUp: () => finish('failed') }); };
    travelEl.append(video);
    travelEl.insertAdjacentHTML('beforeend', '<div class="mem-skip">Space / Esc / click: skip</div>');
    video.play()?.catch(() => { if (settled) return; video.muted = true; video.play().catch(() => filmTrouble(video, 'blocked', { giveUp: () => finish('failed'), retry: false })); });
    renderDev();
  };
  // ---- /THE DEPARTURE FILM ----
  const leaveTo = (L) => {
    if (L.page) return leaveFor(L);
    if (L.film) return endingFilm(L);   // ---- ENDING (film + end card, 2026-11-27) ----
    if (L.travel) return travelFilm(L);   // the departure film, then its card (2026-12-04)
    if (L.card) return standIn(L);
    toast(L.toast || `Leaving for ${L.to}`);
  };
  const zoneConfirm = async (z) => {   // the question in the text box; true = go
    const C = z.cfg.confirm, yes = `${S.id}.zone_${z.name}_yes`, owner = `zone:${z.name}`;
    const line = { epoch: S.epoch, tier: 'dramatised', sl: [], ...C, cue: [], speaker: owner };
    const def = { id: owner, character: { id: owner }, name: C.title || { en: 'Leave?' }, start: [{ go: 'q' }], notebook: {},
      boxes: { q: { lines: [line], set: [], unset: [], choices: [{ text: C.yes?.en || 'Yes', zh: C.yes?.zh, go: 'y' }, { text: C.no?.en || 'Not yet', zh: C.no?.zh, go: 'n' }] },
        y: { lines: [], set: [yes], unset: [], end: true }, n: { lines: [], set: [], unset: [], end: true } } };
    document.body.classList.add('talking');
    convo = new Conversation(def, { store, ui: textbox, hooks, entry: 'q' });
    renderDev();
    await convo.run();
    convo = null;
    quietUntil = performance.now() + 400;
    document.body.classList.remove('talking');
    const go = store.has(yes); store.unset(yes); store.unset(`${owner}.met_before`);
    renderDev();
    return go;
  };
  const runZone = async (name) => {
    const z = zones[name];
    if (!z?.cfg || convo || busy || !zoneOffered(z)) return;
    prompt.hidden = true; current = null;
    if (z.cfg.confirm && !(await zoneConfirm(z))) { sceneEvent({ kind: 'zone', zone: name, phase: 'declined' }); return; }
    store.set(`${S.id}.used_${name}`);
    for (const f of [].concat(z.cfg.set || [])) store.set(qualify(f, S.id));
    sceneEvent({ kind: 'zone', zone: name, phase: 'action', sound: z.cfg.sound || null });
    if (z.cfg.leave) leaveTo(z.cfg.leave);
    else if (z.cfg.talk) { const T = z.cfg.talk; talk(T.character || T, T.box); }   // talk: <character> or { character, box } (the Y1 worker at the opening)
    else if (z.cfg.toast) toast(z.cfg.toast);
  };
  const zoneTick = () => {
    for (const z of Object.values(zones)) {
      const inside = inZone(z);
      if (inside !== !!z.inside) {
        z.inside = inside;
        if (!inside) z.fired = false;   // (a zone that acts on walking in acts again only after the player has left it)
        const d = { kind: 'zone', zone: z.name, phase: inside ? 'enter' : 'exit' };
        sceneEvent(d); for (const fn of zoneListeners) { try { fn(d); } catch (e) { console.warn(e); } }
      }
      if (inside && z.cfg && !z.cfg.prompt && !z.fired && zoneOffered(z) && started && !convo && !busy && !memory && !notebook.isOpen) { z.fired = true; runZone(z.name); }
    }
  };
  const zonePromptHere = () => Object.values(zones).find(z => z.cfg?.prompt && z.inside && zoneOffered(z)) || null;

  // ---------- input ----------
  ldSub('Setting up the controls');   // (r27 boundary)
  const keys = new Set();
  let current = null;   // what the prompt points at: {kind, id}
  let quietUntil = 0;   // a talk or read just ended: E and clicks wait 0.4 s, so the press that closed it doesn't open it again (2026-11-24 desktop review, the author: "go ahead with groups 1 and 2")
  const interact = () => {
    if (!current || performance.now() < quietUntil) return;
    if (current.kind === 'talk') talk(current.id);
    else if (current.kind === 'door') tryDoor();
    else if (current.kind === 'read') readSign(current.id);
    else if (current.kind === 'knock') knockEgg(current.id);
    else if (current.kind === 'zone') runZone(current.id);
  };
  let lens = false;
  // the evidence lens (L): the record shows and the life around goes quiet: overheard talk pauses, the song and birds drop,
  // the insects hold still. Read the record or live in the scene, not both at once (the author, 2026-11-24: "build lens ideas 1-3")
  // L toggles it from the start; the near world turns the record (RECORD, the grade pass), the ghosts show over it (option C,
  // 2026-11-25; the hand lens of 9606c76 was dropped the same day: "no magnifying glass")
  // (r29, 2026-12-08; note_by: claude; the author, for the VR demo: "evidence available by default ... retaining the current
  // colour appearance and keeping X as a toggle ... preserve normal wildlife and ambient speech/music") THE HEADSET'S LIVE LENS:
  // on the headset page (?xr) the lens shows the record (the text box's and overheard lines' footing, Look closer reads, the
  // eye) but the world goes on: no freeze, no pause of overheard talk, no hush of the music, no record grade (a desktop post
  // pass, not drawn in a headset anyway). The 1982 ghosts are not built there: they draw only in an overlay pass the headset
  // never renders (renderOverlay is desktop-only), so building them was invisible work. ?xrlenslive=0: the old quiet lens
  const LENS_LIVE = !!XR && params.get('xrlenslive') !== '0';
  const LENS_PREF = 'gp.xrLensChoice';   // the headset player's own X choice this browsing session (not a story flag)
  const setLensOn = (on, how = 'user') => {
    lens = !!on; textbox.setLens(lens); overheard.setLens(lens); guide.setLens(lens);
    if (!LENS_LIVE) { wildlife?.freeze(lens); ghosts?.setOn(lens); }
    if (LENS_LIVE && how === 'user') { try { sessionStorage.setItem(LENS_PREF, lens ? 'on' : 'off'); } catch (e) { /* private mode: this page only */ } }
    if (XR) XR.log?.add?.('lens', `${lens ? 'on' : 'off'} · ${how}${LENS_LIVE ? ' · live (world not frozen)' : ''}`);
    renderDev();
  };
  // the demo default: once per page, when the scene and its UI are ready (the LS.ready block); never per frame, never on a
  // re-entry into VR, and not over the player's own choice (X) made earlier in this browsing session. Enabling it sets no flag:
  // a record counts as found only when its line is said (dialogue.js recFlag). ?xrlens=0: off by default, as before
  let lensDemoDone = false;
  const lensDemoDefault = () => {
    if (lensDemoDone || !XR || params.get('xrlens') === '0') return;
    lensDemoDone = true;
    let pref = null; try { pref = sessionStorage.getItem(LENS_PREF); } catch (e) { /* */ }
    if (pref === 'off') { XR.log?.add?.('lens', 'demo default skipped: the player turned it off earlier'); return; }
    if (!lens) setLensOn(true, 'demo default');
  };
  // a key by where it is on the keyboard, not what it types (2026-11-20, the author: walking went on after letting go,
  // with the Sucheng (速成) input method on): an input method reports keys as 'Process' (on the press or the release), so
  // a walk key was added and never removed. e.code is the physical key, the same under any input method or layout
  const keyOf = (e) => {
    const c = e.code || '';
    if (c === 'ShiftLeft' || c === 'ShiftRight') return 'Shift';
    if (c.startsWith('Arrow')) return c;
    if (/^Key[A-Z]$/.test(c)) return c.slice(3).toLowerCase();
    if (/^Digit[0-9]$/.test(c) && (e.key === 'Process' || e.isComposing)) return c.slice(5);
    if (c === 'Space') return ' ';
    if (c === 'Enter' || c === 'NumpadEnter') return 'Enter';
    return e.key.length === 1 ? e.key.toLowerCase() : e.key;
  };
  // the held-key watchdog (2026-11-24, the author, on the live site: W let go, the walk went on into the building until the
  // entrance film stopped it). A key's release can go missing (an input method, the OS, a focus change) and a page cannot
  // ask whether a key is down. But a held key repeats (keydown, repeat) for as long as it is down while it is the last key
  // pressed, so the last walk key pressed counts as let go when its repeats stop: 3x the repeat gap measured (+150 ms),
  // or, before its first repeat, 1.5x the first-repeat delay measured on an earlier hold (+250 ms). A wrong guess costs a
  // hitch, never a stuck walk: the next repeat of a key still down adds it back. Another key pressed, or another key's
  // repeat, stops the watch for that hold (that key has the repeat now)
  // Running (2026-11-24, the author: "can we fix the shift input too?"): a modifier pressed (Shift) keeps the watch, but
  // it only lets the walk key go once that key has been seen repeating with the modifier down (macOS repeats through
  // Shift; on other systems Shift takes the repeat over and its own repeats end the watch). Repeats that stop just as
  // Shift goes down can't be read either way, so the watch ends there and a run held on is never cut short
  const WALK_KEYS = new Set(['w', 'a', 's', 'd', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  const MOD_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn', 'AltGraph']);
  const held = { k: null, t0: 0, last: 0, n: 0, mod: false, modOk: false };
  let repDelay = 0, repGap = 0;
  const watchKey = (e, k) => {
    const now = performance.now();
    if (MOD_KEYS.has(k)) {
      if (e.repeat) held.k = null;                                        // the modifier repeats: it has the repeat now
      else if (held.k) { held.mod = true; held.modOk = false; }
      return;
    }
    if (!e.repeat) { Object.assign(held, { k: WALK_KEYS.has(k) ? k : null, t0: now, last: now, n: 0, mod: false, modOk: false }); return; }
    if (!WALK_KEYS.has(k)) { held.k = null; return; }
    if (held.k !== k) { Object.assign(held, { k, t0: now, last: now, n: 1, mod: false, modOk: false }); return; }   // watched again after a hitch
    if (held.n === 0) repDelay = now - held.t0;
    else repGap = repGap ? Math.max(0.9 * repGap, now - held.last) : now - held.last;
    held.n++; held.last = now;
    if (held.mod) held.modOk = true;                                      // it repeats through the modifier: still readable
  };
  const keyWatchdog = () => {
    if (!held.k || !keys.has(held.k)) return;
    const limit = held.n ? (repGap ? 3 * repGap + 150 : 1000) : (repDelay ? 1.5 * repDelay + 250 : Infinity);
    if (performance.now() - held.last <= limit) return;
    if (!(held.mod && !held.modOk)) keys.delete(held.k);                  // stopped with a modifier just down: can't tell, keep it
    held.k = null;
  };
  // Shift as every key and pointer event reports it (e.shiftKey), not only its own press and release: a lost release of
  // Shift no longer keeps the run on, and Shift pressed during a talk or a card runs as soon as the walk resumes
  // (not a headset controller's synthetic key, e.xr: its shiftKey is always false; a grip's run is XRMode.holding('run'))
  const syncShift = (e) => { if (e.xr) return; if (e.shiftKey) keys.add('Shift'); else keys.delete('Shift'); };
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) addEventListener(t, (e) => { if (started) syncShift(e); }, { capture: true, passive: true });
  addEventListener('keydown', (e) => {
    watchKey(e, keyOf(e));
    const cfx = !!(XR && e.xr && e.code === XR_CONFIRM);   // a headset's trigger / A: what it did is kept (XRD, the readout)
    if (!started) { if (cfx) XRD.note('ignored: play not begun'); return; }   // the loading screen / start card is up (2026-11-20): no walking, no acting
    syncShift(e);
    sound.unlock();
    const k = keyOf(e);
    if ([' ', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(k)) e.preventDefault();
    if (textbox.zoomed) { if (cfx) XRD.note('picture closed'); if (!e.repeat) textbox.unzoom(); return; }   // an enlarged picture: any key closes it, nothing else
    if (xr360?.active) { if (k === 'Escape' && !e.repeat) { xr360.close(); console.info('xr 360: closed (B)'); } return; }   // (the 360 prototype: B closes; nothing else acts)
    if (memory) { if (cfx) XRD.note('film skipped'); if ([' ', 'Escape', 'Enter'].includes(k) && !e.repeat) memory.skip(); return; }
    // ---- PUZZLE (2026-11-27) ---- while its page is up: its own keys (the arrows choose, Enter pastes), and L, so its cards can be
    // read through the evidence lens; every other key is the notebook's as before (Q / E, N, Esc)
    if (puzzle?.showing) { if (k === 'l') { setLensOn(!lens); puzzle.refresh(); return; } if (puzzle.handleKey(k, e)) return; }
    // ---- /PUZZLE ----
    if (notebook.isOpen) { if (cfx) XRD.note('notebook'); if (notebook.handleKey(k)) return; if (['n', 'N', 'Escape', 'Tab'].includes(k)) notebook.close(); return; }   // Q/E, arrows: its tabs
    startMusic();
    if (k === 'l' || k === 'L') { setLensOn(!lens); return; }
    if ((k === 'g' || k === 'G') && atmo) {
      const q = atmo.toggleQuality(); resize(); toast?.(q ? 'Atmosphere on' : 'Atmosphere off (faster)');
      if (gcover) gcover.set('density', (sceneFile.groundcover.density ?? 1) * (q ? 1 : 0.55));   // thinner cover when faster
      return;
    }
    if (keymap && k.length === 1 && k.toLowerCase() === String(style.keymap?.key || 'k').toLowerCase()) { keymap.toggle(); return; }   // the small key map on / off
    if (k === 'm' || k === 'M') {   // the background: birds only -> birds + faint song -> the song -> off -> ...
      const order = ['ambience', 'faint', 'full', 'off'];
      const next = order[(order.indexOf(musicOn ? music.mode : 'off') + 1) % order.length];
      if (next === 'off') { musicOn = false; music.stop(); }
      else { musicOn = true; music.setMode(next); startMusic(); }
      toast({ ambience: 'Background: birds', faint: 'Background: birds + faint song', full: 'Background: the song', off: 'Background off' }[next]);
      renderDev(); return;
    }
    if (acting()) {   // the planting's or the crate's own keys (the act key held or pressed; Esc calls it off or finishes it)
      if (cfx) XRD.note('hand step');
      if (k === 'Escape') acting().escape(); else if (['e', ' ', 'Enter'].includes(k) && !e.repeat) acting().press(true);
      return;
    }
    if (convo) {   // escape(): refused in a no_escape box
      if (k === 'Escape') { const ok = convo.escape(); if (XR && e.xr) XRD.cf.last = `B: ${convo.owner}/${convo.boxName || ''} ${ok ? 'left' : 'refused (no_escape)'}`; return; }
      const st0 = textbox.state; textbox.handleKey(e);
      if (cfx) XRD.note(`talk ${convo?.owner || ''}/${convo?.boxName || ''}: ${st0} -> ${textbox.state}`);
      return;
    }
    if (endingAt === 'card') { if (k === 'Escape' && !e.repeat) { if (cfx || e.xr) XRD.note('ending: back'); endingReturn(); } return; }   // the end card: B / Esc back to the scene; its buttons by ray or click
    if (standInAt) { if (['Escape', 'e', ' ', 'Enter'].includes(k) && !e.repeat) { if (cfx || e.xr) XRD.note('stand-in: back'); standInBack(); } return; }   // the stand-in's way back (B / Esc, the trigger / a pinch / E / Enter)
    if (busy) { if (cfx) XRD.note('ignored: busy'); return; }
    if (missions && k === String(missions.guide.key || 't').toLowerCase()) { nxToggle(); return; }   // ---- GUIDE (missions, 2026-11-27) ---- T: the "Next" line and the map's pin off / on
    if (cueKey && k.toLowerCase() === cueKey) { cueAsk(); return; }   // ---- CUES (in-world guidance, 2026-11-28) ---- F: the step said large again
    if (k === 'h' || k === 'H') { document.body.classList.toggle('help-off'); return; }   // the controls panel back, or away (group 4)
    // ---- PUZZLE (2026-11-27) ---- N goes straight to its page the first time after its toast ("Press N"), and whenever there is no
    // notebook item (a scene opened directly), once the page has been offered (puzzle.js wantsN)
    if (puzzle?.wantsN && (k === 'n' || k === 'Tab')) { puzzle.open(); return; }
    // ---- /PUZZLE ----
    if (k === 'n' || k === 'N' || k === 'Tab') { if (!notebook.toggle()) toast('No notebook yet.'); return; }
    if ((k === 'e' || k === 'E' || k === ' ' || k === 'Enter') && !e.repeat) { if (cfx) XRD.note(current ? `interact ${current.kind}:${current.id}` : 'interact: nothing aimed at'); interact(); return; }
    if (!e.metaKey && !e.ctrlKey) keys.add(k);
  });
  // (macOS sends no keyup for a letter released while Cmd is down, so the walk key stuck on: Cmd's own keyup clears all)
  // capture phase, so nothing on the page can stop a release on its way; a release that doesn't say which key it was
  // (no e.code: an input method's 'Process') lets every walk key go (one still held comes back on its next repeat)
  addEventListener('keyup', (e) => {
    const k = keyOf(e);
    if (acting() && ['e', ' ', 'Enter'].includes(k)) acting().press(false);   // the act key let go
    if (k === held.k) held.k = null;
    if (e.key === 'Meta' || !e.code || e.key === 'Process') keys.clear(); else if (k !== 'Shift') keys.delete(k);
    if (started) syncShift(e);   // Shift's own release too: one Shift let go while the other is held still runs
  }, true);
  addEventListener('blur', () => keys.clear());
  document.addEventListener('visibilitychange', () => { keys.clear(); if (document.hidden) acting()?.press(false); });   // (a hold lets go: Quest r3)
  let drag = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { sound.unlock(); drag = { x: e.clientX, y: e.clientY, moved: 0 }; renderer.domElement.setPointerCapture(e.pointerId); });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (convo || busy || memory) return;   // the view is held while talking
    player.yaw -= dx * 0.0035;
    player.pitch = THREE.MathUtils.clamp(player.pitch - dy * 0.0035, -1.2, 1.2);
    turn = null;
  });
  renderer.domElement.addEventListener('pointerup', () => {
    if (drag && drag.moved < 6) {
      if (memory) memory.skip();
      else if (convo) textbox.handleClick();
      else if (!busy) interact();
    }
    drag = null;
  });
  // touch screens (2026-11-20, the author: the audience plays from a QR code on their phones): a stick at the bottom left
  // walks (it sets the same w/a/s/d the keys do); drag anywhere else looks; a tap talks, reads or goes on, as a click does.
  // ?touch=1 shows it on any screen (testing)
  const touchUI = params.has('touch') || matchMedia('(pointer: coarse)').matches;
  if (touchUI) {
    document.body.classList.add('touch');
    const help = document.getElementById('help');
    if (help) help.innerHTML = 'Stick: walk · drag: look · tap: talk, read, next line';
    const joy = document.createElement('div'); joy.id = 'joy'; joy.innerHTML = '<div class="joy-knob"></div>';
    stage.appendChild(joy);
    const knob = joy.firstChild; let jid = null;
    const setFromVec = (vx, vy) => {
      for (const k of ['w', 'a', 's', 'd']) keys.delete(k);
      held.k = null;   // the stick's own keys: no repeats to watch
      if (!started || busy || convo) return;
      if (vy < -0.35) keys.add('w'); if (vy > 0.35) keys.add('s');
      if (vx < -0.35) keys.add('a'); if (vx > 0.35) keys.add('d');
    };
    const move = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width / 2;
      let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R); const L = Math.hypot(dx, dy);
      if (L > R) { dx *= R / L; dy *= R / L; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`; setFromVec(dx / R, dy / R);
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); sound.unlock(); jid = e.pointerId; try { joy.setPointerCapture(jid); } catch (err) { /* (a synthetic pointer) */ } move(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) move(e); });
    const up = (e) => { if (e.pointerId !== jid) return; jid = null; knob.style.transform = ''; setFromVec(0, 0); };
    joy.addEventListener('pointerup', up); joy.addEventListener('pointercancel', up);
  }
  const startEl = document.getElementById('start');
  if (S.badge) { const b = document.createElement('div'); b.className = 'badge'; b.textContent = S.badge; stage.appendChild(b); }
  if (S.title) document.title = S.title;
  // the map jump into this page (?jump=, from the last scene's way out: leaveFor): played after the start card, so the
  // click's gesture starts its score; the arrival card at the handover; the page's own music waits (the score's stuck
  // voice carries the arrival). game/src/mapjump.js
  const JUMP = params.get('jump') && sceneFile.jumps?.[params.get('jump')];
  const playJump = async () => {
    busy = true; holdMusic = true;
    const D = keymap.data, o = D.origin, e = D.extent, st = sceneFile.markers.player_start;
    const toMap = (x, z) => [x + o.E - e.E0, e.N1 - o.N + z];
    // the rendered film in place of the drawn map, once it has a manifest entry with a local file (2026-11-25, the author:
    // questions 15-16 "all yes"); film: false in the jump keeps the drawn map
    const FE = JUMP.film !== false && manifest.entries.find(x => x.id === JUMP.id && x.kind === 'video' && x.local);
    // the handover's fov (2026-12-08, note_by: claude; the author on the live film: "it is not matching the hoses are in
    // different places"): mapjump.js shows the 16:9 film with object-fit: cover, so on a window wider than 16:9 its last
    // frame is the start view scaled to the window's WIDTH (top and bottom cut: ~1.18x on a 2.09:1 window), while the game
    // draws a fixed 60 deg vertical fov: everything jumped at the cut. The camera now opens at the vertical fov the film was
    // showing (the film's horizontal fov kept) and eases to 60 deg after a short hold. A window at 16:9 or narrower (cover
    // cuts the film's sides) already matches at 60 deg. ?handoverfov=0 turns it off (to compare)
    const handoverFov = () => {
      const FA = 16 / 9, a = stage.clientWidth / stage.clientHeight, f1 = camera.fov;
      if (XR?.presenting || params.get('handoverfov') === '0' || !(a > FA + 0.01)) return;
      const f0 = 2 * Math.atan(Math.tan(rad(f1 / 2)) * FA / a) * 180 / Math.PI, HOLD = 0.6, EASE = 2.2, t0 = performance.now() / 1000;
      let set = f0; camera.fov = f0; camera.updateProjectionMatrix();
      const step = () => {
        if (Math.abs(camera.fov - set) > 1e-6) return;          // something else took the camera's fov: leave it alone
        const u = Math.min(1, Math.max(0, (performance.now() / 1000 - t0 - HOLD) / EASE)), s = u * u * (3 - 2 * u);
        set = f0 + (f1 - f0) * s; camera.fov = set; camera.updateProjectionMatrix();
        if (u < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      console.info(`map jump: handover fov ${f0.toFixed(1)} -> ${f1} deg (window ${a.toFixed(3)}:1, film 16:9 under cover)`);
    };
    const res = await runMapJump({ keymap, sound, stage, slot: JUMP.score, to: toMap(st.x, st.z), toStop: JUMP.to_stop,
      film: FE ? { src: new URL(FE.local, ROOT).href, duration: FE.duration } : null,
      onHandover: () => { busy = false; holdMusic = false; if (FE) handoverFov(); if (music.stuck) music.enterAtHandover(); startMusic(); if (cardFor(era)) arrival(); } });   // the scene's stuck loop in step with the score's
    holdMusic = false; startMusic();
    busy = false;
    const q = new URLSearchParams(location.search); q.delete('jump'); history.replaceState(null, '', `?${q}`);   // a reload doesn't replay it
    console.info('map jump', JSON.stringify(res));
  };
  if (JUMP && !keymap) problems.warn(`jump ${params.get('jump')}: no key map, so no map jump`);
  // the start card IS the scene's name card (the author, 2026-11-17, approved from work/mockup/ui_frontend/): the name, its
  // Chinese, the date in both languages and one action; the click fades it and play begins (no second card). Not on a
  // jump's page (the name lands at the handover) nor on arriving from the time jump (?arrive: the arrival card plays)
  const SC = !JUMP && !params.has('arrive') && cardFor(era)?.on_start ? cardFor(era) : null;
  let startHTML = '<div class="sc-begin"><div class="sc-go">Click to continue</div><div class="sc-hint">With sound.</div></div>';   // (no name: the arrival card follows)
  if (SC) {
    startHTML = `<div class="sc-scrim"></div><div class="sc-name"><div class="sc-en">${escH(SC.en)}</div>`
      + (SC.zh ? `<div class="sc-zh" lang="zh-Hant">${escH(SC.zh)}</div>` : '') + '<div class="sc-rule"></div>'
      + `<div class="sc-when"><span>${escH(SC.sub_en || '')}</span>${SC.sub_zh ? `<span lang="zh-Hant">${escH(SC.sub_zh)}</span>` : ''}</div>`
      + (SC.note ? `<div class="sc-note">${escH(SC.note)}</div>` : '') + '</div>'
      + '<div class="sc-begin"><div class="sc-go">Click to begin</div><div class="sc-hint">With sound.</div></div>'
      + (S.start_note ? `<div class="sc-dev">${escH(S.start_note)}</div>` : '');
    // ---- GUIDE (missions, 2026-11-27) ---- the first three actions in plain words under the button (story/missions.yaml guide.start; [W] = a key)
    if (missions?.guide.start) startHTML += `<div class="sc-how">${missions.guide.start.map((r) => `<b>${escH(r.do)}</b><span>${escH(r.with).replace(/\[([^\]]+)\]/g, '<kbd>$1</kbd>')}</span>`).join('')}</div>`;
  }
  // the controls panel (the author, 2026-11-25, group 4: "do all", from work/mockup/group4/): on screen for the first minute of play, or until the first talk; then a chip
  let helpTimer = null;
  const helpOff = () => document.body.classList.add('help-off');
  const helpArm = () => { if (!helpTimer) helpTimer = setTimeout(helpOff, 60000); };
  // ONE WAY INTO PLAY (XR startup repair, 2026-11-30; note_by: claude). The start card's click, the Enter VR button and a headset
  // session (one the browser granted on a navigation, or one entered while the scene was still loading) all come here, and play
  // begins exactly once. Asked while loading, the wish is kept (wantPlay) and play begins as soon as loading is done (the
  // LS.ready block below): in a headset nobody can click the page's card, and before this the session went on with play never
  // begun, every button ignored and the old woman's call (from the walk area's edge) left on its first line
  let wantPlay = null, playBegun = null;
  const beginPlay = (why) => {
    if (started) return false;
    if (!LS.done) { wantPlay = wantPlay || why; return false; }   // still loading: begins when it is done
    started = true; playBegun = { why, t: Math.round(performance.now()), xr: !!XR?.presenting }; helpArm(); BOOT.played();
    if (pendingWalkPlans) { const ids = pendingWalkPlans; pendingWalkPlans = null; try { planAheadWalks(ids); } catch (e) { console.warn('planAheadWalks', e); } }
    console.info('play begins:', JSON.stringify(playBegun));
    // the name holds after the click (the author, 2026-11-17: "fades too fast"): the dark and the button go at once and play
    // begins; the name stays hold_s (default 5 s), then fades
    if (SC) { startEl.classList.add('leaving'); const hold = (SC.hold_s ?? 5) * 1000;
      setTimeout(() => startEl.classList.add('out'), hold); setTimeout(() => { startEl.hidden = true; }, hold + 1300); } else startEl.hidden = true;
    if (JUMP && keymap) { playJump(); return true; }
    startMusic(); setTimeout(startMusic, 300);
    if (!SC && (params.has('arrive') || cardFor(era)?.on_start)) setTimeout(arrival, cardFor(era) ? 900 : 0);
    if (nbGranted) setTimeout(() => toast(XR?.presenting ? 'Your notebook: press Y, or Menu on the small map' : 'Your notebook: press N'), 6500);   // (notebook_on_entry: said once, after the name card)
    return true; };
  startEl.onclick = () => beginPlay('click');   // arrived from the 1982 page's jump (?present=baked): the present's title card
  renderer.domElement.addEventListener('pointerdown', startMusic);

  // ---------- test panel ----------
  const esc = (s) => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const sliders = () => {
    const groups = ['master', ...Object.keys(style.sound?.volumes || {})];
    return groups.map(g => {
      const v = g === 'master' ? sound.master : sound.volumes[g];
      return `<label>${g}<input type="range" min="0" max="1" step="0.05" value="${v}" data-vol="${g}"><span>${(+v).toFixed(2)}</span></label>`;
    }).join('');
  };
  let soundsOpen = false;
  function renderDev() {
    const flags = [...store.flags].sort();
    const errs = problems.errors, warns = problems.warnings;
    banner.hidden = !errs.length;
    banner.textContent = errs.length ? `Script check: ${errs.length} error(s) -- see the test panel. First: ${errs[0]}` : '';
    devbody.innerHTML = `
      <div>Era: <b>${era}</b> · style
        <select id="dv-var">${Object.keys(style.variants).map(v => `<option ${v === variant ? 'selected' : ''}>${v}</option>`).join('')}</select>
        ${variant === style.active_variant ? '' : '<span class="warn">(not the active one)</span>'}</div>
      <div>Talking: ${convo ? convo.owner : 'no'} · lens: ${lens ? 'on' : 'off'} · background: ${musicOn ? music.mode : 'off'} (M)</div>
      <h4>Script check</h4>
      ${errs.length ? `<ul class="err">${errs.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : '<div class="ok">no errors</div>'}
      ${warns.length ? `<ul class="warn">${warns.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : '<div class="ok">no warnings</div>'}
      <h4>Flags (${flags.length})</h4>
      ${flags.length ? `<ul>${flags.map(f => `<li>${esc(f)}</li>`).join('')}</ul>` : '<div>none yet</div>'}
      <h4>Door</h4>
      <div>${door.open ? 'open' : test(door.cfg?.opens_if, S.id, store) ? 'conditions met: try it' : 'locked'}</div>
      <h4>Notebook (${store.pages.length} pages)</h4>
      <div>${store.has('game.has_notebook') ? store.pages.map(p => esc(p.title)).join(' · ') || 'empty' : 'not given yet'}</div>
      <h4>Last sounds</h4><div id="dv-snd">${sound.log.join(', ') || '-'}</div>
      <h4><a href="#" id="dv-vols" style="color:inherit">Volumes ${soundsOpen ? '▾' : '▸'}</a></h4>
      ${soundsOpen ? `<div>${sliders()}<div class="warn">Not saved: copy numbers you like into ui_style.yaml.</div></div>` : ''}
      <h4>Time-jump sound</h4>
      <div><select id="dv-ts">${TIME_SHIFT_STYLES.map(t => `<option ${t === sound.timeShiftStyle ? 'selected' : ''}>${t}</option>`).join('')}</select><button id="dv-ts-play">play</button>
        ${sound.timeShiftStyle === (style.sound?.time_shift_style || 'swell_field') ? '' : '<span class="warn">(not saved)</span>'}</div>
      <h4>Notebook chime</h4>
      <div><select id="dv-nb">${['chime', 'motif'].map(t => `<option ${t === (style.sound.notebook_add_style || 'chime') ? 'selected' : ''}>${t}</option>`).join('')}</select><button id="dv-nb-play">play</button></div>
      <div>Footsteps here: <span id="dv-surf">${surfaceAt(player.pos)}</span></div>
      <div style="margin-top:10px"><button id="dv-reset">Reset test</button><button id="dv-lens">Lens ${lens ? 'off' : 'on'}</button></div>`;
    devbody.querySelector('#dv-var').onchange = (e) => { variant = e.target.value; setEra(era); };
    // as the notebook's new game (2026-11-16, the author: it dropped ?scene= and landed on the default sc-test): progress
    // forgotten, the same scene kept (from the baked present: back to the 1982 page it was jumped from), other switches kept
    devbody.querySelector('#dv-reset').onclick = () => newGame('dev panel');
    devbody.querySelector('#dv-lens').onclick = () => setLensOn(!lens);
    devbody.querySelector('#dv-ts').onchange = (e) => { sound.timeShiftStyle = e.target.value; sound.unlock(); sound.play('time_shift'); renderDev(); };
    devbody.querySelector('#dv-ts-play').onclick = () => { sound.unlock(); sound.play('time_shift'); };
    devbody.querySelector('#dv-nb').onchange = (e) => { style.sound.notebook_add_style = e.target.value; sound.unlock(); sound.play('notebook_add'); };
    devbody.querySelector('#dv-nb-play').onclick = () => { sound.unlock(); sound.play('notebook_add'); };
    devbody.querySelector('#dv-vols').onclick = (e) => { e.preventDefault(); soundsOpen = !soundsOpen; renderDev(); };
    devbody.querySelectorAll('[data-vol]').forEach(inp => inp.oninput = () => {
      const g = inp.dataset.vol, v = +inp.value;
      if (g === 'master') sound.setMaster(v); else if (g === 'music' || g === 'birds') music.setVolume(g, v); else sound.setVolume(g, v);
      inp.nextElementSibling.textContent = v.toFixed(2);
      if (g !== 'master' && g !== 'blip' && PLACEHOLDER_SLOTS.includes(g)) sound.play(g);
      if (g === 'blip') sound.blip({ pitch: 'mid', timbre: 'wood' });
      if (g === 'footsteps') sound.footstep(surfaceAt(player.pos));
    });
  }
  store.onChange(renderDev);
  setInterval(() => {
    const el = document.getElementById('dv-snd'); if (el) el.textContent = sound.log.join(', ') || '-';
    const sf = document.getElementById('dv-surf'); if (sf) sf.textContent = surfaceAt(player.pos);
  }, 300);

  // ---------- loop ----------
  ldSub('Setting up the game loop');   // (r27 boundary)
  const resize = () => {
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    camera.aspect = stage.clientWidth / stage.clientHeight; camera.updateProjectionMatrix();
    atmo?.setSize(stage.clientWidth, stage.clientHeight);
  };
  addEventListener('resize', resize); resize();
  // ?xr: the headset's text panels, its comfort sphere and the Enter VR button (game/src/xr.js). The button first starts the
  // game if the start card is still up, and turns the post-processing off (a headset draws one plain pass); leaving VR
  // puts both back
  const xrUI = XR ? { panel: new XRPanel(scene), label: new XRLabel(scene), comfort: new XRComfort(scene), look: new XRLook(scene), hands: new XRHands(renderer, scene),
    cull: new XRCull(), stats: null, hud: params.get('xrstats') !== '0' && PROF ? new XRProfHUD(scene, BUILD) : null,   // the readout: xrprof.js (was XRStats: fps, draws, the last button)
    objective: new XRObjective(scene), wrist: params.get('xrwrist') === '1' ? new XRWrist(renderer, scene) : null, tele: new XRTeleport(scene),   // (the wrist map: ?xrwrist=1 only, 2026-11-30; the dock replaces it)
    film: new XRFilm(scene),   // the page's films on a screen in the world (2026-11-30)
    dock: params.get('xrdock') === '0' ? null : new XRDock(scene, (() => { const v = (params.get('xrdock') || '').split(',').map(Number); return Object.fromEntries([['dist_m', v[0]], ['yaw_deg', v[1]], ['drop_m', v[2]], ['width_m', v[3]]].filter(([, x]) => Number.isFinite(x) && x !== 0)); })()),
    // the text box's picture, the overheard lines (and a guide's standing line), the scene's name card (VR presentation pass, 2026-11-29)
    picture: new XRPicture(scene), caption: new XRCaption(scene), guideCap: new XRCaption(scene), card: new XRCard(scene),
    book: new XRNotebook(scene, { nb: notebook, keymap, help: XR_HELP }) } : null;   // the notebook, worked with the controllers
  // THE 360 FILM PROTOTYPE (Quest r5 checkpoint 5, 2026-12-01; note_by: claude; game/src/film360.js): only with ?film360=1 (the
  // homepage's prototype link), in 1982, when the manifest has both its still and its film: a menu row opens it; it never touches
  // the story (no flag, no film seen), and closing puts the game back as it was
  const F360 = { still: manifest.entries.find((x) => x.id === 'still-lhtwc-entrance-360' && x.local), film: manifest.entries.find((x) => x.id === 'cs-lhtwc-entrance-360' && x.local) };
  // (v2, 2026-12-01: the author's recording of r7 showed the map, the ray and the crowd's captions, no 360 card: the preview
  // had not opened. It now opens as soon as the headset has placed the player, before and over anything else: the controls
  // card, the start, a talk; the game's own sound hushed meanwhile (the film carries its score), all of it put back on close)
  // (the homepage's preview link, ?film360=1; the 360 film also plays at the door in every headset session since 2026-12-02)
  // (2026-12-04, the author: "can we also include the vr STL 360 busy scene as an option to jump to, just like the other vr 360
  // scene?") the preview links name their film: ?film360=1 the entrance (1982), ?film360=stl the busy Shek Tsai Leng (the
  // present, on the Shek Tsai Leng page). Either opens once placed, with Replay / Close and a menu row; neither touches the story
  // (no flag; her farewell still plays it as before). P360: this page's preview, or null
  const P360 = (() => {
    const k = params.get('film360'), m = (sid) => manifest.entries.find((x) => x.id === sid && x.local);
    if (k === '1') return { key: 'entrance', still: F360.still, film: F360.film, era: '1982-12', title: 'The entrance, December 1982 · 360°', row: 'The entrance in 360° (preview)' };
    if (k === 'stl') { const film = m('cs-stl-busy-360'); return { key: 'stl', still: film && m(film.still), film, era: 'present',
      title: `Shek Tsai Leng, ${film?.shows_date || 'before 2024'} · 360°`, row: 'The busy village in 360° (memory)' }; }
    return null;
  })();
  const P360ok = () => !!(P360 && P360.still && P360.film && era === P360.era);
  // (2026-12-02: made in every headset page, not only when the entrance's media are there: the present's 360 memory, the busy
  // Shek Tsai Leng (cs-stl-busy-360, playMemory360), uses it too; the entrance's uses still test F360 themselves)
  const xr360 = xrUI && params.get('film360') !== '0' ? new XRFilm360(scene, renderer, { layer: FILM_LAYER, hush: (on) => {
    const g = sound.out?.gain, c = sound.ctx;
    if (g && c) { const t = c.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(on ? 0 : sound.master, t + (on ? 0.2 : 0.6)); }
    if (on) { XR.help360 = XR.help; XR.help = false; }   // (the controls card waits under the film; back on close if it was up)
    else if (XR.help360) { XR.help = true; XR.helpUntil = performance.now() + 8000; XR.help360 = false; }
  },
  // (r24, 2026-12-08; note_by: claude; the author's Quest r23: the resident's memory stayed on its title and Skip did not respond; the
  // entrance film's controls failed too) the film's record (its states, the video's readiness, play()'s result, its first decoded
  // frame, its watchdogs, how it closed) in the headset's log, kept on the headset (xrsession.js XRLog); ?film360muted=1 /
  // ?film360vdom=1: the viewer's A/B switches (the video muted; the video element in the page)
  onLog: (k, d) => { XR.log.add(k, d); XR.log.flag('film'); }, muted: params.get('film360muted') === '1', vdom: params.get('film360vdom') === '1',
  shown: () => [xrUI.hud?.mesh, xrUI.hands.beam, xrUI.hands.dot, ...xrUI.hands.slots.map((sl) => sl.grip)] }) : null;   // (r35: what filmLayers puts on the film's layer, compiled ahead at open)
  // (r24) THE FILM'S BUTTON PATH (film360.js padPress; view360.js has the same): a controller's trigger, A / X or B / Y read from the
  // input trace's own XR frame callback while a 360 film is open. The trigger acts on the lit button only when no select event of
  // that controller came within 350 ms (the session's events go first; this path only if they did not arrive); A / X: Play /
  // Replay / Retry; B / Y: Skip / Close (B also reaches it as the game's Escape: closing twice does nothing more). Not verified on the headset
  if (xr360 && XR?.owner?.trace) XR.owner.trace.onEdge(({ src, i, down, hand, vis }) => {
    if (!down || !xr360.active || ![0, 4, 5].includes(i)) return;
    const name = i === 0 ? 'trigger' : i === 4 ? 'A/X' : 'B/Y';
    XR.log.add('press', `${hand} ${name} down (button path) · ${vis} · card ${xr360.btns.map((b) => b[0]).join(',') || '-'} · lit ${xr360.hover || '-'} · stage ${xr360.stage}`);
    if (i === 5) { xr360.padPress('back', 'B/Y button'); return; }
    // (r29, 2026-12-08; note_by: claude) A / X confirms the card's lit button, as the viewer's (view360.js): the game has one
    // pointing ray (xrUI.hands.ray), so only when this button's controller is the hand that ray comes from; otherwise, or with
    // nothing lit, the Play / Replay / Retry shortcut as before. (Skip and Close act through the film's own close here)
    if (i === 4) {
      const lit0 = xr360.hover, rayHand = xrUI?.hands?.ray?.hand || null;
      const r = lit0 && rayHand === hand && xr360.btns.some((b) => b[0] === lit0)
        ? xr360.padPress('trigger', `A/X on the lit ${lit0}`)
        : xr360.padPress('primary', 'A/X button');
      XR.log.add('press', `A/X (${hand}; ray ${rayHand || '-'}) -> ${r ?? 'nothing'}`);
      return;
    }
    const t0 = performance.now();
    setTimeout(() => {
      const E = XR.owner.trace.lastEvent(src), P = XR.padTrigAt?.[hand === 'left' ? 'l' : 'r'];
      if (P && P >= t0 - 350) { XR.log.raw('press-dedup', `${hand} trigger: the game's own trigger reading took it (${Math.round(P - t0)} ms): the button path does nothing`); return; }   // (r33: xr.js _trigPad)
      if (E && E.t >= t0 - 350) { XR.log.raw('press-dedup', `${hand} trigger: the ${E.type} event came (${Math.round(E.t - t0)} ms): the button path does nothing`); return; }
      XR.log.add('press', `${hand} trigger: NO select event within 350 ms -> ${xr360.padPress('trigger', 'trigger button (no select event)') ?? 'nothing'}`);
    }, 350);
  });
  const open360 = (why = 'menu') => {
    if (!xr360 || xr360.active || !P360ok()) return false;
    if (xrUI.book.open) { if (xrUI.book.menuOnly) xrUI.book.hide(); else notebook.close(); }
    xr360.open({ still: new URL(P360.still.local, ROOT).href, video: new URL(P360.film.local, ROOT).href, camera, session: renderer.xr.getSession?.() || null,
      refSpace: renderer.xr.getReferenceSpace?.() || null, title: P360.title, kind: 'preview', autoplay: true,
      // (2026-12-07) the playing card names the film it plays: the STL preview said "The entrance, 360°" (film360's default for
      // the entrance preview, which keeps it)
      labels: P360.key === 'stl' ? { playing: P360.title } : null });
    XRD.note?.(`360 opened (${P360.key}, ${why})`); console.info('xr 360: opened', P360.key, why); return true;
  };
  // the press itself (xr.js onPress, inside the session's selectstart): the 360 card's Play / Replay / Retry act at once, so
  // the headset lets the film's sound start (the queued confirm a frame later is then not acted on again: film360 press())
  if (xr360 && XR) XR.onPress = () => { if (xr360.active) xr360.gesture(); };
  // (r33, 2026-12-09; note_by: claude; the author asked for it) EXIT VR FROM THE NOTEBOOK AND THE MENU: the book shut, then the session
  // ended through its owner (XR.endOwned), as the page's Exit VR button does; the session's end then runs as always (XR.on('end'):
  // the summary with the frame report, the record's snapshot). Nothing is reloaded or reset: the progress stays as it is
  const xrExitVR = () => {
    const where = xrUI.book.menuOnly ? 'menu' : 'notebook';
    if (xrUI.book.menuOnly) xrUI.book.hide(); else notebook.close();
    XR.log.add('exit-vr', `the ${where}'s Exit VR button`); BOOT.event('xr-end-asked', `the ${where}'s Exit VR button`);
    XR.endOwned(`the ${where}'s Exit VR button`);
    return where;
  };
  if (xrUI && XR) xrUI.book.exitVR = true;
  // (r38) the headset's own New game: the Controls page and the Menu before the notebook (xrnotebook.js _newGameBlocks: one confirm)
  if (xrUI) xrUI.book.onNewGame = () => newGame(xrUI.book.menuOnly ? 'headset menu' : 'headset notebook');
  // (r33) a trigger press that only the controller's button reported (no select event): the ray comes from that controller, as
  // three's selectstart would have made it (XRHands), before this frame's ray is found
  if (xrUI && XR) XR.onTrigHand = (h) => { xrUI.hands.hand = h === 'l' ? 'left' : 'right'; };
  if (xrUI) xrUI.book.extraRows = () => { const EFm = sceneFile.entrance_film;   // (replayEntrance; unseen too since Quest r5)
    const hand = Object.values(XR?.kinds || {}).includes('hand'), rows = [];
    if (EFm && era === (EFm.epoch || era) && manifest.entries.some((x) => x.id === EFm.video && x.local)) {
      const seen = store.has(EFm.flag || 'game.seen_entrance_film');
      rows.push({ t: seen ? 'Watch the entrance film again' : 'Watch the entrance film', n: hand ? 'pinch' : 'trigger', fn: replayEntrance });
    }
    if (xr360 && P360ok()) rows.push({ t: P360.row, n: hand ? 'pinch' : 'trigger', fn: () => open360('menu') });
    return rows; };
  const helpCard = () => (Object.values(XR?.kinds || {}).includes('hand') ? XR_HELP_HANDS : XR_HELP);   // (the controls for hands when hands are tracked: Quest r5)
  // THE NOTEBOOK'S OPENING, TIMED (2026-12-04; note_by: claude): the author's Quest summary had one input section of 4,037 ms;
  // in the emulator only a first opening of the notebook did heavy work there (a hypothesis for the Quest, not confirmed).
  // The page notebook's open (its DOM) and the headset's book.show (its canvases) are each timed as their own sections
  // (nb.page, nb.xr: nested in input or xrui, never to be added to them). The frames of the 1.5 s from an opening are labelled
  // in the slowest-frames list, "notebook opening (first in this page)" / "notebook reopening (n)" (the menu, before the
  // notebook is earned, counted apart: "menu opening ..."), with "+k" for the k-th frame after it (the long frame can be a
  // later one: its canvases' upload); other frames while it is open keep "notebook <tab>". Measurement only: nothing is
  // moved or prepared earlier
  if (XR && PROF) {
    const opens = { notebook: 0, menu: 0 };
    const timed = (o, k, sec) => { const f = o[k].bind(o); o[k] = (...a) => {
      const was = notebook.isOpen || xrUI.book.open, t0 = performance.now(); const r = f(...a); PROF.add(sec, performance.now() - t0);
      if (!was && (notebook.isOpen || xrUI.book.open)) {
        const kind = notebook.isOpen ? 'notebook' : 'menu', n = ++opens[kind];
        XR.nbMark = { note: n === 1 ? `${kind} opening (first in this page)` : `${kind} reopening (${n})`, t: performance.now(), k: 0 };
      }
      return r; }; };
    timed(notebook, 'open', 'nb.page'); timed(xrUI.book, 'show', 'nb.xr');
  }
  const menuToggle = () => {   // (Quest r5) the small map's Menu / Y before the notebook is earned: the controls and the films alone
    if (xrUI.book.open) { if (xrUI.book.menuOnly) xrUI.book.hide(); else notebook.close(); return 'closed'; }
    if (store.has('game.has_notebook')) { notebook.toggle(); return 'notebook'; }
    xrUI.book.show(camera, { menu: true, help: helpCard() }); return 'menu';
  };
  if (XR) {   // walk or point and jump (xr.js XRTeleport, 2026-11-29): ?xrmove=jump|walk, else the last choice, else walk
    let mv = params.get('xrmove'); if (!mv) try { mv = localStorage.getItem('gp.xrmove'); } catch (e) { /* none */ }
    XR.moveMode = mv === 'jump' || mv === 'teleport' ? 'jump' : 'walk';
  }   // where to go (2026-11-29): the step's panel, the key map on the left wrist
  // (the readout's errors: PROF counts uncaught errors, rejections and the tick's own failures, and keeps the first)
  if (XR) {   // the headset's vibration on the game's own moments, through the sounds they already make (the author, 2026-11-26: "start on 1 and 4")
    const HAPT = { earth: ['aim', 0.45, 50], discovery: ['both', 0.7, 160], notebook_add: ['both', 0.5, 100], choice_confirm: ['aim', 0.3, 30] };
    const play0 = sound.play.bind(sound);
    sound.play = (slot, opts) => { const h = XR.presenting && HAPT[slot]; if (h) xrUI.hands.pulse(...h); return play0(slot, opts); };
  }
  // the readout's framebuffer line (XR startup repair, 2026-11-30): the size the headset actually draws, the scale asked for
  // (?xrscale, else 0.85) and the scale got, measured against the size another session drew at its own scale on this headset
  // (kept in localStorage, gp.xrfb: so the default session and the ?xrscale=0.6 comparison can be told apart by their pixels)
  // while a film is up (xr.js XRFilm): the headset's eyes draw only FILM_LAYER (the screen, its lines, the readout, the hands);
  // three's eye cameras keep their own layers (not the game camera's), so theirs are switched, and put back after
  let filmLayersOn = false;
  const filmLayers = (on) => {
    if (!XR || on === filmLayersOn) return; filmLayersOn = on;
    const xc = renderer.xr.getCamera();
    for (const c of [xc, ...(xc.cameras || [])]) { if (on) { c.layers.disable(0); c.layers.enable(FILM_LAYER); } else { c.layers.enable(0); c.layers.disable(FILM_LAYER); } }
    if (on && xrUI) {
      for (const o of [xrUI.hud?.mesh, xrUI.hands.beam, xrUI.hands.dot]) o?.layers.enable(FILM_LAYER);
      for (const sl of xrUI.hands.slots) sl.grip.traverse((o) => o.layers.enable(FILM_LAYER));
    }
    console.info('xr film:', on ? 'on the screen' : 'off');
  };
  let fbMemo = null;
  const xrFbLine = () => {
    if (!XR?.presenting) return '';
    if (fbMemo?.n === XR.sessions) return fbMemo.line;
    const L = renderer.xr.getBaseLayer?.();
    if (!L) return 'framebuffer: no layer yet';
    const proj = L.framebufferWidth == null, w = proj ? L.textureWidth : L.framebufferWidth, h = proj ? L.textureHeight : L.framebufferHeight;
    const asked = XR.opts.scale ?? 1, kind = proj ? 'projection layer' : 'webgl layer';
    let native = null; try { native = proj ? null : XRWebGLLayer.getNativeFramebufferScaleFactor(renderer.xr.getSession()); } catch (e) { /* none */ }
    let mem = {}; try { mem = JSON.parse(localStorage.getItem('gp.xrfb') || '{}') || {}; } catch (e) { mem = {}; }
    const other = Object.entries(mem).filter(([k, v]) => v.kind === kind && +k !== asked && v.w).sort((a, b) => Math.abs(+b[0] - 0.85) - Math.abs(+a[0] - 0.85)).pop();
    const got = other ? (w / other[1].w) * +other[0] : null;
    mem[String(asked)] = { w, h, kind }; try { localStorage.setItem('gp.xrfb', JSON.stringify(mem)); } catch (e) { /* none */ }
    const line = `framebuffer ${w}×${h} (${kind}) · asked ×${asked.toFixed(2)} · got ${got ? '×' + got.toFixed(2) + ` (vs the ×${(+other[0]).toFixed(2)} session's ${other[1].w} wide)` : '(not yet compared: open the other VR link once)'}${native ? ` · native ×${native.toFixed(2)}` : ''}`;
    fbMemo = { n: XR.sessions, line, w, h, asked, got, kind };
    return line;
  };
  // the test's identity on the readout's first line and the summary (Quest r3, 2026-11-30): the scene and its era, Normal (no
  // ?xrscale: ×0.85) or the 0.6 test, the scale asked and the framebuffer the headset gave, its refresh rate
  const xrIdent = () => {
    if (!XR) return '';
    const asked = XR.opts.scale ?? 1, mode = !params.has('xrscale') ? 'Normal' : Math.abs(asked - 0.6) < 1e-3 ? '0.6 test' : 'scale test';
    if (XR.presenting) xrFbLine();
    // (2026-12-04) the merge as applied and the village's state (Shek Tsai Leng: populated / emptied), for a matched comparison
    const st = sceneFile.states ? (stateNow === 'b' ? 'emptied (state b)' : 'populated (state a)') : '';
    return `${SCENE} · ${era === 'present' ? 'present' : '1982'} · ${mode}, asked ×${asked.toFixed(2)} · framebuffer ${fbMemo ? `${fbMemo.w}×${fbMemo.h}` : '-'} · ${XR.rate ? Math.round(XR.rate) + ' Hz' : 'rate -'}`
      + ` · merge ${XR.mergeStatus || (XR.lite ? 'not tried' : 'unavailable (full view, ?xrfull)')}${st ? ' · ' + st : ''}`;
  };
  // the readout's status lines: how play began, the placing, the call back, the talk and the confirm button, the darkness
  const xrStatus = () => {
    if (!XR) return [];
    const r2 = (v) => (v == null ? '-' : (+v).toFixed(2)), D = XRD.dark, cf = XRD.cf, E = XRD.edge;
    const begun = started ? `play begun (${playBegun?.why || 'arrival'})` : LS.done ? '! play NOT begun' : `loading${wantPlay ? ' (begins when ready)' : ''}`;
    const pl = !XR.presenting ? `session ended (was placed: ${XRD.place?.why || '-'})` : XR.placed ? `placed: ${XRD.place?.why || ''}` : !started ? 'not placed (loading)' : XR.needPlace ? `! placing (pose ${XR.poseOK ? 'ok' : 'none'}, calibrated ${XR.calibrated ? 'yes' : 'no'})` : 'settling';
    const sep = Math.hypot(XR.head.x - player.pos.x, XR.head.z - player.pos.z), hy = XR.head.y - (player.pos.y - PL.eye_m);
    return [
      `${begun}${XRD.enteredLoading ? ' · entered VR while loading' : ''} · pose ${XR.poseOK ? 'ok' : 'none'} · ${pl} · facing off ${XRD.facing ? XRD.facing.off_deg + '°' : '-'}`,
      `call back ${E.armed ? 'armed' : 'not armed'} · ${E.calls} call(s) · ${E.why || '-'} · talk ${convo ? `${convo.owner}/${convo.boxName || ''} ${textbox.state || ''}` : 'none'}`,
      `${cf.last.startsWith('ignored') ? '! ' : ''}confirm in ${cf.in} · queued ${cf.queued} · sent ${cf.sent} · used ${cf.used} · ignored ${cf.ignored} · dropped ${cf.dropped} · last: ${cf.last || '-'}`,
      `${LD.stalled ? '! ' : ''}load: ${LD.env ? (LD.env.headset_copy ? (LD.env.xrtex === 'lo' ? `headset model, SMALL textures (xrtex=lo, ${XRLO_USED.length} people) · ` : 'headset model · ') : LD.env.fallback ? '! FULL model (no headset copy) · ' : '') : ''}${LS.done ? 'done' : `${LD.stage}${LD.item ? ' · ' + LD.item : ''}`} · longest block ${LD.gap.ms} ms (${LD.gap.stage || '-'}) · ${LS.done ? '' : `${((performance.now() - LD.lastT) / 1000).toFixed(0)} s since progress · `}prep frames ${FRAMEQ.stats.frames} (timer ${FRAMEQ.stats.viaTimer}) · steps ${FRAMEQ.stats.tasksRun}, max ${FRAMEQ.stats.maxStepMs.toFixed(0)} ms${LD.error ? ' · ' + LD.error : ''}`,
      `${D.opacity > 0.9 ? '! ' : ''}dark ${r2(D.opacity)}${D.cause ? ' ' + D.cause : ''} (max ${r2(D.max)}) · blocked ${r2(XR.blocked)} · blink ${XR.blinkQ ? `phase ${XR.blinkQ.phase}, ${Math.round(performance.now() - XR.blinkQ.t0)} ms` : '-'} · head-player ${sep.toFixed(2)} m · head ${hy.toFixed(2)} m over floor · recentred ${D.recentred} · head steps ${XRD.head.calls} (${XRD.head.calls ? (XRD.head.tests / XRD.head.calls).toFixed(0) : 0} tests each, max ${XRD.head.max})${XR.crouchY != null ? ' · crouched' : ''}`,
      // (Quest r4) the collision's own work so far this page: the walker's moves by kind, the collider's queries and how many
      // candidates each gathered and tested exactly (after the triangles' bounds)
      (() => { const W = walker?.stats, C = walker?.col?.stats; if (!W || !C) return 'collision: -'; const q = (C.rays + C.boxes) || 1;
        return `collision: ${W.moves} moves (${W.stuck} stuck, ${W.slide} slid, ${W.openSide} side looks, ${W.recovery} recoveries) · ${C.rays} rays, ${C.boxes} boxes · per query ${(C.cand / q).toFixed(0)} candidates, ${(C.tested / q).toFixed(1)} exact${walker.col.fast === false ? ' (bounds off)' : ''}`; })(),
      // (2026-12-07) this load and how the last one ended (bootlog.js), and the dogs' load: what was made, its ms
      `${BOOT.verdict.kind === 'first' || BOOT.verdict.kind === 'navigated' ? '' : '! '}${BOOT.lines(0)[0]}`,
      // (r21) the loading record's timings: the vat-ring cut, the dogs, the first frame's steps over 100 ms; after a load that did
      // not end plainly, the one before's too (as far as it got)
      BOOT.timesLine() || 'load: timings not recorded yet',
      ...(['first', 'navigated'].includes(BOOT.verdict.kind) ? [] : [BOOT.timesLine(true)].filter(Boolean)),
      (() => { const D = dogs?.loadLog; if (!D) return `dogs: ${dogCfg ? (params.get('dog') === '0' ? 'off (dog=0)' : 'not loaded') : 'none in this scene'}`;
        return `dogs: ${D.dogs.join(' + ') || 'none'} (${D.parses} parse, ${D.coats} coat, ${D.mixers} mixer${D.b?.skipped ? ', dog B ' + D.b.skipped : ''}) · fetch ${D.fetch_ms} ms, parse ${D.parse_ms.join('/')} ms, her ${D.her?.init_ms ?? '-'} ms (lead ${D.her?.lead_ms ?? '-'})${D.b?.init_ms != null ? `, dog B ${D.b.parse_ms}+${D.b.coat_ms}+${D.b.init_ms} ms` : ''} · total ${D.total_ms} ms`; })(),
      // (2026-12-01) the 360 preview: on this link or not, and where it is (state, drawing path, media time, frames, sound, error)
      xr360 ? (xr360.line() || (!P360 ? `360: ready (the entrance film plays in 360 at the front door${era !== '1982-12' ? '; not in this era' : ''})` : `360: ${P360.key} preview waiting to open (placed ${XR.placed ? 'yes' : 'no'}, loaded ${LS.done ? 'yes' : 'no'}${memory ? ', a film up' : ''}${!P360.still || !P360.film ? ', ! media missing' : era !== P360.era ? ', ! not in this era' : ''})`))
        : `360: off (${params.get('film360') === '0' ? 'film360=0: the flat entrance film' : !F360.film || !F360.still ? '! its media missing' : 'no headset'})`,
    ];
  };
  if (XR) {
    XR.opts.eye_m = PL.eye_m;
    XR.makeButton(document.body, async () => {
      beginPlay('enter-vr');   // (while loading: play begins once it is done)
      if (atmo?.quality) { atmo.toggleQuality(); XR.atmoWas = 1; }
    });
    // (r21, 2026-12-07; note_by: claude) the session's start and end in the boot record's event sequence, and a compact summary of
    // the session (numbers, never pixels: bootlog.js snap) taken at its end BEFORE the cleanup below, and every 10 s while in VR,
    // so a page that reloads after Exit VR still has the session's numbers on the next load, labelled as recovered
    const compactSnap = () => {
      const ssn = XR.sessions || 0, A = PROF?.summary(0, { session: ssn }), L = PROF?.summary(10000);
      const pick = (S) => S && { frames: S.frames, s: S.seconds, fps: S.fps, iv: S.interval_ms, work: S.work_ms && { p50: S.work_ms.p50, p95: S.work_ms.p95 }, draws: S.draws, tris: S.tris,
        top: Object.entries(S.sections).sort((a, b) => b[1].mean - a[1].mean).slice(0, 5).map(([n, v]) => `${n} ${v.mean}`).join(' · '), errors: S.counters?.errors ?? null,
        slow: (S.slow_frames || []).slice(0, 3).map((f) => `${f.interval} ms (work ${f.work}, ${f.upload_kb} KB up)${f.state ? ' ' + String(f.state).slice(0, 60) : ''}`) };   // (r24: the slowest 3, with their tags)
      return { session: ssn, ident: xrIdent(), state: XR.profState || '', rate: XR.rate ? Math.round(XR.rate) : null, pos: [player.pos.x, player.pos.y, player.pos.z].map((v) => +v.toFixed(1)),
        whole: pick(A), last10s: pick(L), first_error: PROF?.first ? `${PROF.first.kind}: ${String(PROF.first.text).slice(0, 160)}` : null };
    };
    XR.snap = compactSnap;
    XR.on('start', () => {
      BOOT.event('xr-start', `session ${XR.sessions || 0}`); XR.afterExit = false;   // (r37: the page's light state after an exit ends here)
      if (atmo) atmo.slowOpen = true; XR.needPlace = true; keys.clear(); XR.help = true; XR.helpUntil = performance.now() + 8000; sound.unlock(); sound.spatial = true;
      if (atmo?.quality && !XR.atmoWas) { atmo.toggleQuality(); XR.atmoWas = 1; }   // (a granted session never ran the button's before())
      XRD.reset(); XRD.enteredLoading = !LS.done;
      for (const f of Object.values(figures)) { f.group.userData.xrOcc = false; f.group.userData.xrOccN = 0; f.group.userData.xrOccC = null; } XR.occEpoch = (XR.occEpoch || 0) + 1;   // (a new session tests everyone again, nothing reused)
      beginPlay('xr-session');   // a session the browser granted (no button pressed), or one entered while loading
      // (Quest r4, 2026-11-30; note_by: claude) the session's frames apart in the profiler; THE REFRESH RATE: 72 Hz asked once a
      // session where the headset offers it (a Quest 2 build: 72 is its 13.9 ms budget, 90 Hz only 11.1). Never waits on it: a
      // refusal or no support is recorded, startup goes on. Asked and actual are recorded apart, each change of the actual too
      PROF?.setSession(XR.sessions || 0); XR.rateAsk = { asked: null, result: 'not asked' };
      try {
        const ss = renderer.xr.getSession(), sup = ss?.supportedFrameRates ? [...ss.supportedFrameRates] : null;
        XR.rateAsk.supported = sup;
        ss?.addEventListener?.('frameratechange', () => { PROF?.rate(Math.round(ss.frameRate || 0), 'frameratechange'); });
        if (sup && sup.some((r) => Math.round(r) === 72) && ss.updateTargetFrameRate && params.get('xrhz') !== 'off') {
          XR.rateAsk.asked = 72; XR.rateAsk.result = 'asked';
          ss.updateTargetFrameRate(72).then(() => { XR.rateAsk.result = 'granted'; PROF?.rate(Math.round(ss.frameRate || 72), 'after the request'); },
            (e) => { XR.rateAsk.result = 'refused: ' + (e?.message || e); });
        } else XR.rateAsk.result = sup ? 'not offered' : 'no rate control';
      } catch (e) { XR.rateAsk.result = 'error: ' + (e?.message || e); }
    });   // spatial: voices and birds placed in 3D (sound.js _route)
    XR.on('end', () => {
      BOOT.event('xr-end', `session ${XR.sessions || 0}`); try { BOOT.snap('exit', compactSnap()); } catch (e) { BOOT.event('snap-failed', String(e.message || e).slice(0, 80)); }
      if (atmo) atmo.slowOpen = false;
      xrUI.panel.set(null); xrUI.label.set(null); xrUI.comfort.update(camera, false, 0, 0, false); xrUI.hands.update(false); sound.spatial = false;
      xrUI.film.hide(); xr360?.closeNow('session ended'); filmLayers(false); xrUI.objective.hide(); xrUI.wrist?.hide(); xrUI.dock?.hide(); xrUI.tele.clear(); XR.teleAim = null; XR.handTele = null; XR.stickHold = false; XR.nbStick = null;
      xrUI.picture.set(null); xrUI.caption.hide(); xrUI.guideCap.hide(); xrUI.card.hide(); xrUI.book.hide();
      xrUI.hud?.hide(); xrUI.cull.restore(Object.values(figures).map((f) => f.group));
      XR.swallow?.clear();   // (r33: a release swallowed for a press the interface took, e.g. Exit VR, is not carried into the next session)
      // the session's summary on the page after leaving VR (no developer tools on the Quest): xrprof.js showSummary
      if (PROF) { try { const ssn = XR.sessions || 0;
        showSummary(stage, BUILD, PROF.summary(0), { ident: xrIdent(), rate: XR.rate || null, rates: PROF.rates.filter((r) => r.session === ssn), rateAsk: XR.rateAsk,
          phases: Object.fromEntries(['play', 'film', 'loading'].map((ph) => [ph, PROF.summary(0, { session: ssn, phase: ph })])), flags: PROF_FLAGS, fb: fbMemo?.line || '', status: xrStatus });
        BOOT.event('summary-shown', `session ${ssn}`); } catch (e) { console.warn('prof summary:', e); BOOT.event('summary-failed', String(e.message || e).slice(0, 80)); } }
      camera.fov = 60; camera.zoom = 1;
      // (r37, 2026-12-10; note_by: claude) AFTER EXIT VR THE PAGE STAYS LIGHT: the Quest's log had xr-end, summary-shown, then a
      // new loading run. Right after summary-shown the page put the desktop picture back: the post-processing on, the pixel
      // ratio 1 -> min(devicePixelRatio, 1.5), its render targets re-made at that size, every frame drawn through them. The
      // cause of the reload is not known (no memory figure from the headset); this removes that step on a headset page: the
      // plain one-pass picture at pixel ratio 1, drawn every 4th frame behind the report (the game itself runs every frame:
      // progress, people, the save). Entering VR again starts from that. ?xrexitlite=0: the desktop picture back, as before
      if (params.get('xrexitlite') !== '0') { XR.afterExit = true; XR.exitFrames = 0; BOOT.event('exit-lite', `session ${XR.sessions || 0}: desktop picture not restored (one pass, pixel ratio 1, every 4th frame)`); }
      else if (XR.atmoWas) { atmo.toggleQuality(); XR.atmoWas = 0; }
      resize();
    });
  }
  setEra(era);
  // ?at=x,y,z,yaw,pitch (from the 1982 page's jump, ?present=baked): stand where the jump began, on this model's floor
  if (params.get('at')) {
    const [x, y, z, yw, pt] = params.get('at').split(',').map(Number);
    if ([x, y, z, yw, pt].every(Number.isFinite)) {
      const f = walker?.floorAt(x, y - PL.eye_m + 0.6, z);
      player.pos.set(x, (f ? f.y : y - PL.eye_m) + PL.eye_m, z); player.yaw = yw; player.pitch = pt;
    }
  }
  // ?pose=x,y,z,yaw,pitch,fov: an exact view (three axes, radians, vertical fov), to compare a frame with a Blender
  // render; &fx=0 starts with the atmosphere off
  if (params.get('pose')) {
    const [x, y, z, yw, pt, fv] = params.get('pose').split(',').map(Number);
    player.pos.set(x, y, z); player.yaw = yw; player.pitch = pt;
    if (fv) { camera.fov = fv; camera.updateProjectionMatrix(); }
  }
  if (atmo && params.get('fx') === '0') { atmo.toggleQuality(); resize(); }
  // ?rays=0 (off) or ?rays=0.12: the screen-space sun-rays pass at another strength, to compare with the canopy shafts
  // (overnight 2026-11-13: the scene file's own 0.45 is the author's setting and stays until they choose)
  if (atmo && params.get('rays') !== null) {
    const v = Math.max(0, +params.get('rays') || 0);
    for (const c of [atmo.cfg, atmo.cfg0]) if (c?.rays) c.rays.strength = v;
    if (atmo.rays) { atmo.rays.enabled = v > 0; atmo.rays.uniforms.uStrength.value = v; }
  }
  if (atmo && params.get('grade') === '0') atmo.setNeutral(true);   // like the un-graded Blender render
  if (atmo && params.get('adapt') === '0') atmo.cfg.adapt_s = 1e-3;   // test captures: exposure settles at once

  // the walk area (scene file bounds:, one per era; outdoors only, inside the walls do it). An area is either a centre
  // with a reach per direction (radii_m north/south/east/west: a quarter ellipse each way) or a polygon (EPSG:2326).
  // From outside it (the start), the player may only walk inwards. Reaching it, someone calls them back.
  const xz = (E, N) => new THREE.Vector2(E - 828000, 841430 - N);
  const AREAS = {};
  if (ENV) for (const [ep, b] of Object.entries(sceneFile.bounds || {})) {
    AREAS[ep] = { ...b, next: 0, cooldown: b.cooldown_s ?? 8, c: b.centre ? xz(b.centre.E, b.centre.N) : null,
      poly: b.polygon ? b.polygon.map(([E, N]) => xz(E, N)) : null };
    if (!AREAS[ep].c && !AREAS[ep].poly) problems.warn(`bounds ${ep}: needs a centre and radii_m, or a polygon`);
  }
  const area = () => AREAS[era];
  // the small key map shows the walk area (2026-11-17): each era's polygon in the map's metres
  if (keymap) keymap.setBounds(Object.fromEntries(Object.entries(sceneFile.bounds || {}).filter(([, b]) => b.polygon)
    .map(([ep, b]) => [ep, b.polygon.map(([E, N]) => [E - keymap.data.extent.E0, keymap.data.extent.N1 - N])])));
  // how far out a point is: <= 1 inside; above 1 outside (and growing as it gets further)
  const reach = (a, x, z) => {
    if (a.poly) {
      let inside = false, best = Infinity;
      for (let i = 0, j = a.poly.length - 1; i < a.poly.length; j = i++) {
        const A = a.poly[j], Bp = a.poly[i];
        if ((Bp.y > z) !== (A.y > z) && x < (A.x - Bp.x) * (z - Bp.y) / (A.y - Bp.y) + Bp.x) inside = !inside;
        const ab = Bp.clone().sub(A), t = THREE.MathUtils.clamp(new THREE.Vector2(x, z).sub(A).dot(ab) / ab.lengthSq(), 0, 1);
        best = Math.min(best, A.clone().addScaledVector(ab, t).distanceTo(new THREE.Vector2(x, z)));
      }
      return inside ? 0 : 1 + best;
    }
    const r = a.radii_m || {}, dx = x - a.c.x, dz = z - a.c.y;
    const rx = dx >= 0 ? r.east ?? 15 : r.west ?? 15, rz = dz >= 0 ? r.south ?? 15 : r.north ?? 15;   // +z is south
    return Math.hypot(dx / rx, dz / rz);
  };
  const callBack = () => {
    const a = area(), now = performance.now() / 1000;
    if (!a || convo || busy || memory || now < a.next) return;
    a.next = now + a.cooldown;
    if (a.leave && test(a.leave.if, S.id, store)) {   // the way out (bounds leave): the map jump to the next scene goes here
      // leave.at { E, N, radius_m, toast }: the way out is one place, not any edge (the gardens' gate; the author, 2026-11-25:
      // "6. yes", and the jump "before we step out": the walk area's edge runs just inside the gate). Elsewhere a hint
      const at = a.leave.at;
      if (at && Math.hypot(player.pos.x - (at.E - 828000), player.pos.z - (841430 - at.N)) > (at.radius_m ?? 4)) { toast(at.toast || 'The way out is the gate'); return; }
      if (a.leave.page || a.leave.card) { leaveTo(a.leave); return; }   // the map jump's page (2026-11-17); a stand-in card (2026-11-25)
      toast(a.leave.toast || `Leaving for ${a.leave.to}`);
      return;
    }
    const c = a.call?.character;
    if (c && figures[c] && here(figures[c]) && usable(c)) talk(c, a.call.box);
    else if (a.quiet) return;   // an invisible edge, nothing said (Shek Tsai Leng, 2026-11-18)
    else toast(a.toast || 'Head back towards the welfare centre');
  };
  // THE CALL BACK ONLY FOR A REAL WALK OUT (XR startup repair, 2026-11-30; note_by: claude). On the Quest the old woman's call
  // came at the very start: the session began outside the walk area and the head's own sway, refused at its edge, called her.
  // Now a step refused at the edge calls back only once play has begun; in a headset also only once the session is placed
  // (not while it is placed, moved by a blink or a jump, or settling), the call armed (inside the area since the placement or
  // since the last call, 0.75 m in from its edge) and the refused steps adding up to a real push out (0.35 m within 1.5 s: the
  // stick walking out, or the player stepping out in the room), not the head's sway. The scene's cooldown_s stays as it was
  const EDGE_PUSH_M = 0.35, EDGE_REARM_M = 0.75;
  const edgePush = (want, got) => {
    const E = XRD.edge;
    if (!started) { E.why = 'play not begun'; return; }
    if (XR?.presenting) {
      if (!XR.placed) { E.why = 'placing'; return; }
      if (XR.blinkQ || XR.settle > 0) { E.why = 'moving (blink, jump)'; return; }
      if (!E.armed) { E.why = 'not armed (come inside first)'; return; }
      const now = performance.now();
      if (now - E.lastT > 1500) E.push = 0;
      E.lastT = now; E.push += Math.hypot(want.x - got.x, want.z - got.z);
      if (E.push < EDGE_PUSH_M) { E.why = `push ${E.push.toFixed(2)} m`; return; }
      E.push = 0;
    }
    const before = convo;
    callBack();
    if (convo && convo !== before) { E.calls++; E.why = 'called'; if (XR?.presenting) E.armed = false; }
  };
  // how far inside the walk area a point is (m; 0 on or outside it): the call back re-arms this far in
  const insideBy = (a, x, z) => {
    if (reach(a, x, z) > 1) return 0;
    if (a.poly) {
      let best = Infinity;
      for (let i = 0, j = a.poly.length - 1; i < a.poly.length; j = i++) {
        const A = a.poly[j], Bp = a.poly[i], ex = Bp.x - A.x, ez = Bp.y - A.y, l2 = ex * ex + ez * ez;
        const t = l2 ? THREE.MathUtils.clamp(((x - A.x) * ex + (z - A.y) * ez) / l2, 0, 1) : 0;
        best = Math.min(best, Math.hypot(A.x + ex * t - x, A.y + ez * t - z));
      }
      return best;
    }
    const r = a.radii_m || {};
    return (1 - reach(a, x, z)) * Math.min(r.north ?? 15, r.south ?? 15, r.east ?? 15, r.west ?? 15);
  };
  // a point inside the walk area near p (the session's start repaired when it would be outside): from the nearest edge point
  // in towards the area's middle, the first of 1, 1.5, 2, 3, 5 m in that is inside and has a floor
  const insidePoint = (a, p) => {
    let q, c;
    if (a.poly) {
      c = a.poly.reduce((m, v) => m.add(v), new THREE.Vector2()).multiplyScalar(1 / a.poly.length);
      let best = Infinity;
      for (let i = 0, j = a.poly.length - 1; i < a.poly.length; j = i++) {
        const A = a.poly[j], Bp = a.poly[i], ab = Bp.clone().sub(A), t = THREE.MathUtils.clamp(new THREE.Vector2(p.x, p.z).sub(A).dot(ab) / (ab.lengthSq() || 1), 0, 1);
        const e = A.clone().addScaledVector(ab, t), d = e.distanceTo(new THREE.Vector2(p.x, p.z));
        if (d < best) { best = d; q = e; }
      }
    } else { c = a.c.clone(); const k = reach(a, p.x, p.z); q = new THREE.Vector2(a.c.x + (p.x - a.c.x) / k, a.c.y + (p.z - a.c.y) / k); }
    const d = c.clone().sub(q); const L = d.length(); if (L < 1e-6) return c; d.multiplyScalar(1 / L);
    for (const m of [1, 1.5, 2, 3, 5]) {
      const t = q.clone().addScaledVector(d, Math.min(m, L));
      if (reach(a, t.x, t.y) <= 1 && (!walker || walker.floorAt(t.x, p.y - PL.eye_m + 1.2, t.y))) return t;
    }
    return c;
  };
  // WHERE A HEADSET SESSION BEGINS (XR startup repair, 2026-11-30; note_by: claude): at the session's first placement. A fresh
  // start at the scene's own start marker (no ?at, ?pose, ?arrive or map jump, not moved since the page loaded) goes to the
  // scene file's xr_start for this era (1982: inside the lawn's walk area, facing the entrance; the start marker is 6 m outside
  // it, which a keyboard walks in from, but a head's sway there called the old woman back at once). Any other start (a story's
  // arrival, a resumed position, a re-entry) is kept, unless it is outside the walk area: then the nearest point inside. Saves
  // and flags are not touched. The facing is set once, at that placement; the head is never turned after it
  const startAt = player.pos.clone();
  const xrStartPose = () => {
    const first = !XR.everPlaced; XR.everPlaced = true;
    const kind = params.get('pose') ? 'pose' : params.get('at') ? 'at' : params.has('arrive') ? 'arrive' : JUMP ? 'jump' : 'default';
    const a = area(), cfg = sceneFile.xr_start?.[era];
    const fresh = first && kind === 'default' && Math.hypot(player.pos.x - startAt.x, player.pos.z - startAt.z) < 0.5;
    const r0 = a ? reach(a, player.pos.x, player.pos.z) : 0;
    let to = null, why = 'kept';
    if (fresh && cfg) { to = xz(cfg.E, cfg.N); why = 'xr_start'; }
    else if (a && r0 > 1) { to = insidePoint(a, player.pos); why = 'outside the walk area: moved inside'; }
    if (to) {
      const f = walker?.floorAt(to.x, player.pos.y - PL.eye_m + 1.2, to.y);
      player.pos.set(to.x, (f ? f.y : player.pos.y - PL.eye_m) + PL.eye_m, to.y);
      const m = cfg?.face_to && why === 'xr_start' ? sceneFile.markers[cfg.face_to] : null;
      if (m) player.yaw = Math.atan2(-(m.x - to.x), -(m.z - to.y));
      camY = player.pos.y;
    }
    XRD.place = { kind, first, fresh, why, reach_before: +r0.toFixed(2), E: +(player.pos.x + 828000).toFixed(1), N: +(841430 - player.pos.z).toFixed(1),
      floor: +(player.pos.y - PL.eye_m).toFixed(2), yaw_deg: +(player.yaw * 180 / Math.PI).toFixed(1), face_to: cfg?.face_to || null };
    console.info('xr placed:', JSON.stringify(XRD.place));
  };

  const R = 0.3;
  // a walk that is only tried (the route's check, its start point, the checks' searches: collideSim) moves on the same collision
  // with no part in the game: no call back at the walk area's edge, no toast at the bolted door, no push-past clock on a
  // walker (Quest performance pass, 2026-11-30: the route check's steps could start the old woman's call_back)
  let simulating = false;
  const collideSim = (p, prev) => { const was = simulating; simulating = true; try { collide(p, prev); } finally { simulating = was; } };
  const collide = (p, prev) => {
    if (walker) {   // a real scene: its own walls, furniture and floors
      walker.move(p, prev);
      if (!door.open && door.cfg?.line !== false && Math.abs(p.clone().sub(doorAt).dot(doorL)) < 1.4) {   // the shut exit door, from either side (doors.door_exit.line: false = a way out, not a doorway)
        if (sideOfDoor(prev) <= 0 && sideOfDoor(p) > -walker.r) p.addScaledVector(doorF, -(sideOfDoor(p) + walker.r));
        else if (sideOfDoor(prev) > 0 && sideOfDoor(p) < walker.r) p.addScaledVector(doorF, walker.r - sideOfDoor(p));   // outside: the closed building (present)
      }
      // the villagers are solid, but only towards them: moving away or round them is always free (never stuck on one)
      for (const f of Object.values(figures)) {
        if (!here(f) || Math.abs(f.group.position.y - (p.y - walker.eye)) > 1.5) continue;
        const fx = f.group.position.x, fz = f.group.position.z;
        const dNew = Math.hypot(p.x - fx, p.z - fz), dPrev = Math.hypot(prev.x - fx, prev.z - fz);
        if (dNew >= 0.55 || dNew >= dPrev) continue;
        // (2026-11-25, the walk agent; the author: "it is unclear where to go", the movers in the lane): a body walking a route
        // that the player keeps pushing into for 0.6 s is brushed past (in a lane too narrow for both, in life one of them
        // would turn side-on); the standing people (her, the stool pair) stay solid
        const now = performance.now();
        if (f.routeBody && !simulating) {
          if (!f.pushT || now - f.pushLast > 250) f.pushT = now;
          f.pushLast = now;
          if (now - f.pushT > 600) continue;
        }
        const n = new THREE.Vector3(prev.x - fx, 0, prev.z - fz).normalize(), m = p.clone().sub(prev).setY(0), L = m.length();
        m.addScaledVector(n, -Math.min(0, m.dot(n)));   // keep only the part of the move that goes round them
        // met nearly head-on (2026-11-25): the step turned round them at its full length, to the side the player leans to
        // (else their left), as at a wall, rather than a dead stop
        if (m.length() < L * 0.5) {
          const tg = new THREE.Vector3(-n.z, 0, n.x), sd = m.dot(tg) >= 0 ? 1 : -1;
          m.copy(tg.multiplyScalar(sd * L)).addScaledVector(n, L * 0.15);
        }
        const q = prev.clone().add(m);
        walker.move(q, prev.clone());
        if (Math.hypot(q.x - fx, q.z - fz) < Math.min(dPrev, 0.55) - 1e-4) p.copy(prev); else p.copy(q);
      }
      // the west verandah's door, locked until the entrance film has played (scene file deferred_cast.lock, 2026-11-26): the
      // film plays only on the step in through the front door, and it is what hides the people's loading. An invisible box across
      // the doorway (the door is baked open, so nothing is drawn); a player coming from any side stops at its edge and slides
      const DL = sceneFile.deferred_cast?.lock;
      if (DL && deferOn && !store.has(sceneFile.entrance_film?.flag || 'game.seen_entrance_film')) {
        const x0 = DL.box.E[0] - 828000, x1 = DL.box.E[1] - 828000, z0 = 841430 - DL.box.N[1], z1 = 841430 - DL.box.N[0];
        const inB = (q) => q.x > x0 && q.x < x1 && q.z > z0 && q.z < z1;
        if (inB(p) && !inB(prev)) {
          if (prev.x <= x0) p.x = x0; else if (prev.z <= z0) p.z = z0; else if (prev.z >= z1) p.z = z1; else p.copy(prev);
          const now = performance.now();
          if (!simulating && !(collide._lockT > now - 7000)) { collide._lockT = now; toast(`${DL.toast || 'This door is bolted. The way in is the front door.'}${DL.toast_zh ? `<br><span lang="zh-Hant">${DL.toast_zh}</span>` : ''}`); }
        }
      }
      dogs?.solidFor(p, prev, walker.eye);   // the dogs too, as the people: only towards them
      // the walk area (outdoors)
      const a = area();
      if (a && (a.under_roof || !underRoof(p))) {   // under_roof: also under overhangs and canopies (a lane of eaves)
        const rPrev = reach(a, prev.x, prev.z), rNew = reach(a, p.x, p.z);
        if (rNew > 1 && rNew > rPrev + 1e-6) {
          const want = p.clone();   // (the step as tried: how far out it was refused, edgePush)
          if (rPrev <= 1 && a.c) {   // slide along the edge
            const q = new THREE.Vector3(a.c.x + (p.x - a.c.x) / rNew, p.y, a.c.y + (p.z - a.c.y) / rNew);
            walker.move(q, prev.clone());
            if (reach(a, q.x, q.z) <= 1.001) p.copy(q); else p.copy(prev);
          } else if (rPrev <= 1 && a.poly) {   // a polygon: slide along its nearest edge (2026-11-25: was only the step's x or z half,
            // which stuck on a slanted edge), else keep whichever half of the step (along x or z) stays inside
            let best = Infinity, tx = 0, tz = 0;
            for (let i = 0, j = a.poly.length - 1; i < a.poly.length; j = i++) {
              const A = a.poly[j], Bp = a.poly[i], ex = Bp.x - A.x, ez = Bp.y - A.y, l2 = ex * ex + ez * ez;
              if (l2 < 1e-8) continue;
              const t = THREE.MathUtils.clamp(((p.x - A.x) * ex + (p.z - A.y) * ez) / l2, 0, 1), dx = A.x + ex * t - p.x, dz = A.y + ez * t - p.z;
              if (dx * dx + dz * dz < best) { best = dx * dx + dz * dz; const l = Math.sqrt(l2); tx = ex / l; tz = ez / l; }
            }
            const mv = (p.x - prev.x) * tx + (p.z - prev.z) * tz;
            const slid = [new THREE.Vector3(prev.x + tx * mv, p.y, prev.z + tz * mv), new THREE.Vector3(p.x, p.y, prev.z), new THREE.Vector3(prev.x, p.y, p.z)]
              .filter((q) => reach(a, q.x, q.z) <= 1).sort((u, v) => v.distanceTo(prev) - u.distanceTo(prev))[0];
            if (slid) { walker.move(slid, prev.clone()); p.copy(reach(a, slid.x, slid.z) <= 1 ? slid : prev); } else p.copy(prev);
          } else p.copy(prev);
          if (!simulating) edgePush(want, p);
        }
      }
      return;
    }
    p.x = THREE.MathUtils.clamp(p.x, -8.7, 8.7);
    p.z = THREE.MathUtils.clamp(p.z, -14, 8.7);
    const gap = DOOR_W / 2 - R;
    // "crossed" catches running (16.8 m/s) straight through the wall between two frames
    if (Math.abs(p.z - WALL_Z) < 0.125 + R || (prev.z - WALL_Z) * (p.z - WALL_Z) < 0) {
      if (door.open && Math.abs(prev.x) <= gap) p.x = THREE.MathUtils.clamp(p.x, -gap, gap);
      else p.z = prev.z > WALL_Z ? WALL_Z + 0.125 + R : WALL_Z - 0.125 - R;
    }
    for (const f of Object.values(figures)) {
      if (!here(f)) continue;
      const d = new THREE.Vector2(p.x - f.group.position.x, p.z - f.group.position.z);
      if (d.length() < 0.65) { d.setLength(0.65); p.x = f.group.position.x + d.x; p.z = f.group.position.z + d.y; }
    }
    const dl = new THREE.Vector2(p.x - lampT.x, p.z - lampT.z);
    if (dl.length() < 0.35) { dl.setLength(0.35); p.x = lampT.x + dl.x; p.z = lampT.z + dl.y; }
  };

  // ---------- overheard lines (scene file: overheard, crowd) ----------
  ldSub('Setting up the overheard lines, walks and cues');   // (r27 boundary)
  let ohPlaying = null;
  const rnd = ([a, b]) => a + Math.random() * (b - a);
  const anchorPos = (near) => targetPos(near);
  const flat = (a) => Math.hypot(a.x - player.pos.x, a.z - player.pos.z);
  // who says a line (overheard captions over the speaker, 2026-11-12): a crowd box is said by the crowd bodies that
  // list it, in the character file's order, taking turns line by line (crowd_1: C asks, B answers); any other line by
  // its own speaker, else the entry's character
  const crowdSpeakers = (charId, boxName) => Object.values(figures).filter(f => f.crowd?.of === charId && f.crowd.boxes.includes(boxName));
  const speakerFigure = (o, boxName, line, i) => {
    const crowd = crowdSpeakers(o.character, boxName);
    if (crowd.length) return crowd[i % crowd.length];
    return figures[line.speaker || o.character] || null;
  };
  const captionAt = (f) => f && (() => (here(f) ? f.headPos.add(new THREE.Vector3(0, 0.22, 0)) : null));
  let ohSpeaker = null;   // the figure whose line is floating over them now (their Talk label waits for it)
  const startOverheard = (o, boxName, flag) => {
    const def = cast[o.character], box = def?.boxes?.[boxName];
    if (!box) return;
    const lines = box.lines.filter(l => test(l.if, def.id, store));
    const seq = lines.map((line, i) => {
      const f = o.near ? speakerFigure(o, boxName, line, i) : null;   // a call heard anywhere stays in the strip
      return { line, speaker: hooks.speakerOf(line.speaker), at: captionAt(f), figure: f, tier: (cast[line.speaker] || def).character.tier };
    });
    let wasHeard = false;
    const heard = () => {   // its flags and notebook pages, once: at its end, or when the player talks to one of its people
      if (wasHeard) return; wasHeard = true;
      box.set.forEach(fl => store.set(qualify(fl, def.id)));
      for (const nb of [].concat(box.notebook || [])) if (def.notebook?.[nb]) hooks.notebookAdd({ id: nb, from: def.id, ...def.notebook[nb], tier: def.notebook[nb].tier || def.character.tier });   // an overheard box's pages too (the bench)
      if (flag) store.set(flag);
    };
    ohPlaying = { o, figs: new Set(seq.map(s => s.figure).filter(Boolean)), heard };
    if (o.sound) { try { sound.play(o.sound); } catch (e) { /* a sound never stops the game */ } }   // an overheard's own sound as it begins (the bench's creak, 2026-11-28)
    overheard.play(seq, { onLine: (it) => {   // a murmur: the speaker's voice, a few soft blips, only when close
      const f = it.figure;
      ohSpeaker = f || null;
      if (!f || flat(f.group.position) > 5) return;
      const bl = (cast[it.line.speaker] || def).character.blip || {};
      for (let k = 0; k < 3; k++) setTimeout(() => sound.blip(bl), k * 120 + Math.random() * 40);
    } }).then((r) => {
      if (r === 'done') heard();
      if (ohPlaying?.o === o) ohPlaying = null;
    });
  };
  // on screen and in view (overheard lines start only when the player is looking their way)
  const onScreen = (p) => { const v = p.clone().project(camera); return v.z < 1 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9; };
  const crowdRest = {};   // crowd body id -> time it may speak again
  let bellLast = performance.now() / 1000;   // the music bell's last time (a reload counts as just now)
  const overheardTick = () => {
    const lensQuiet = lens && !LENS_LIVE;   // (r29: the headset's live lens keeps overheard talk going)
    overheard.setPaused(notebook.isOpen || lensQuiet);   // the notebook holds the line on screen (review A5); so does the lens
    if (convo || busy || memory || notebook.isOpen || lensQuiet) return;
    // the scene's music cue on a first look (Shek Tsai Leng, plan beat 5: the bell theme at the Y1 vats): music.bell_at
    // { marker, radius_m, look }, once per game (flag <scene>.music_bell)
    // repeat_s (plan beat 5): afterwards at most once every that many seconds, at the same place and look
    const BA = sceneFile.music?.bell_at;
    const bellNow = performance.now() / 1000;
    if (BA && music.running && (!store.has(`${S.id}.music_bell`) || (BA.repeat_s && bellNow - bellLast > BA.repeat_s))) {
      const a = anchorPos(BA.marker);
      if (a && flat(a) < (BA.radius_m ?? 5) && (BA.look === false || (canSee(a) && onScreen(a))) && music.bell()) { store.set(`${S.id}.music_bell`); bellLast = bellNow; }
    }
    const now = performance.now() / 1000;
    if (ohPlaying) {   // walked away: it stops (and plays again next time, if it never finished)
      const a = anchorPos(ohPlaying.o.near);
      if (a && flat(a) > (ohPlaying.o.radius_m || 4) * 1.6) { overheard.stop(); ohPlaying = null; }
      return;
    }
    const nobody = stateDef()?.people === 'off';   // a state with its people gone: no talk heard near them (keep: ones are talked to)
    for (const o of sceneFile.overheard || []) {
      if (cast[o.character]?.character.epoch !== era) continue;
      if (nobody && o.near) continue;
      if (figures[o.character]?.pending) continue;   // a deferred person not there yet
      const flag = `${S.id}.oh_${o.id}`;
      if (o.once !== false && store.has(flag)) continue;
      if (o.if !== undefined && !test(o.if, S.id, store)) continue;   // if: a flag condition, as a door's opens_if
      if (!o.near) { startOverheard(o, o.box, flag); return; }       // no near: heard anywhere in the scene (a call)
      const a = anchorPos(o.near);
      // with: { figure, within_m } (2026-11-25): only once that person stands within within_m of the place (the mover at the
      // tailgate for her crate: he walks there along his route while the player carries it)
      if (o.with && !(figures[o.with.figure]?.group.visible && a && Math.hypot(figures[o.with.figure].group.position.x - a.x, figures[o.with.figure].group.position.z - a.z) < (o.with.within_m ?? 3))) continue;
      if (a && flat(a) < (o.radius_m || 4) && (o.look === false || (canSee(a) && onScreen(a)))) { startOverheard(o, o.box, flag); return; }   // look: false = on coming near, wherever the player looks
    }
    // the crowd (2026-11-12): no timer; each body speaks its own box when the player is near it and looking at it,
    // then rests (scene file crowd: radius_m, every_s = the rest). A box no body lists keeps the old anchor (C.near).
    const C = sceneFile.crowd;
    if (C && cast[C.character]?.character.epoch === era && !nobody && !Object.values(figures).some((f) => f.pending && f.crowd?.of === C.character)) {
      for (const b of C.boxes) {
        if (b === C._last) continue;
        const who = crowdSpeakers(C.character, b);
        const f = who[0];
        const a = f ? f.headPos : anchorPos(C.near);
        const key = f ? f.def.id : `${C.character}:${b}`;
        if (!a || now < (crowdRest[key] || 0) || flat(a) > (C.radius_m || 3.5) || !canSee(a) || !onScreen(a)) continue;
        for (const w of who) crowdRest[w.def.id] = now + rnd(C.every_s || [30, 50]);
        crowdRest[key] = now + rnd(C.every_s || [30, 50]);
        C._last = b;
        startOverheard({ ...C, near: f ? f.crowd.spot : C.near }, b, null);
        return;
      }
    }
  };

  // ---------- walks (scene file walks:; the ecologist's garden walk, the author 2026-11-15): a figure leads the player along
  // its route (path_<who>_<nnn> markers), waits at each stop until the player is near, then says the stop's box (marker
  // extras box) or, until her lines are written, shows the stop's topic (test only); falls back to waiting when the player
  // lags behind; stands still while talked to. skip_stops: stop numbers (1, 2, ...) to leave out; stop_clips: { stop: clip } a clip
  // she holds at that stop while waiting and talking (the ecologist crouched at the pond, the author, 2026-11-17)
  const walkers = [];
  for (const [id, W] of Object.entries(sceneFile.walks || {})) {
    const f = figures[id]; let pts = sceneFile.paths?.[W.path];
    if (!f || !pts?.length) { if (ENV) problems.warn(`walks: ${id} has no figure or no path_${W.path}_* markers in the scene`); continue; }
    // old_export { points, skip_stops, append: [{ E, N, stop, box, look: [E, N] }] }: while the exported scene still holds an
    // older route (it has exactly `points` path markers), the route is extended from the scene file and old_export's
    // skip_stops is used; the next export carries the whole route in its markers and this is passed over (2026-11-25:
    // the ecologist's stops at the agar tree and the farm, the author: "yes do this")
    const OLD = W.old_export && pts.length === W.old_export.points ? W.old_export : null;
    if (OLD) {
      pts = pts.slice();
      for (const a of OLD.append || []) {
        const x = a.E - 828000, z = 841430 - a.N, prevY = pts[pts.length - 1].y;
        const fl = walker?.floorAt(x, prevY + 0.6, z);
        const face = a.look ? (THREE.MathUtils.radToDeg(Math.atan2(a.look[0] - a.E, a.look[1] - a.N)) + 360) % 360 : 0;
        pts.push({ name: `path_${W.path}_typed_${pts.length}`, n: pts.length, x, y: fl ? fl.y : prevY, z, face, extras: { stop: !!a.stop, box: a.box, speed: a.speed } });
      }
    }
    const skip = OLD?.skip_stops || W.skip_stops || [];
    let k = 0; for (const p of pts) if (p.extras?.stop) p.stopNo = ++k;
    const route = pts.filter(p => !(p.extras?.stop && skip.includes(p.stopNo)));
    walkers.push({ id, f, W, route, i: 0, state: 'idle', until: 0, said: null });
  }
  const walkTick = () => {
    const now = performance.now() / 1000;
    for (const w of walkers) {
      const { f, W } = w, g = f.group;
      const dP = Math.hypot(g.position.x - player.pos.x, g.position.z - player.pos.z);
      const talking = convo && convo.owner === w.id;
      if (w.state === 'idle') { if (!convo && test(W.start_if, S.id, store)) w.state = 'go'; else continue; }
      if (w.state === 'done') continue;
      if (talking) { f.walk = null; continue; }
      const p = w.route[w.i];
      if (w.state === 'go') {
        f.hold = null;   // up from a stop's clip (stop_clips) once she walks on
        if (dP > (W.lead_m || 9)) { f.walk = null; f.faceTo(player.pos); continue; }   // the player lags: she waits
        if (!f.walk) f.walk = { to: new THREE.Vector3(p.x, p.y, p.z), face: p.extras?.stop ? p.face : null, speed: p.extras?.speed || W.speed || 0.9, ground: true };
        const dx = g.position.x - p.x, dz = g.position.z - p.z;
        if (Math.hypot(dx, dz) < 0.1) {
          f.walk = null;
          if (p.extras?.stop) { w.state = 'wait'; f.wantYaw = faceYaw(p.face); f.hold = W.stop_clips?.[p.stopNo] || null; }
          else w.i++;
        }
      } else if (w.state === 'wait') {
        if (dP > (W.wait_m || 3.0) || busy || convo) continue;
        const box = p.extras?.box || W.stop_boxes?.[p.stopNo], last = w.i >= w.route.length - 1;
        if (box) {   // saying goodbye at a stop (walk_done; the halfway box, 2026-11-16) ends the walk where she stands
          w.state = last ? 'done' : 'talked';
          talk(w.id, box).then(() => { if (test('walk_done', w.id, store)) w.state = 'done'; else if (!last) { w.i++; w.state = 'go'; } });
          continue;
        }
        if (!overheard.playing) {   // test: no lines yet for this stop, its topic over her head
          overheard.play([{ line: { en: `(test: she talks here about ${p.extras?.talk || 'this'})`, zh: '' }, speaker: hooks.speakerOf(w.id), at: captionAt(f), figure: f }]);
          w.state = 'shown'; w.until = now + (W.stop_s || 4);
        }
      } else if (w.state === 'shown' && now > w.until) {
        if (w.i >= w.route.length - 1) w.state = 'done'; else { w.i++; w.state = 'go'; }
      }
    }
  };

  const clock = new THREE.Clock();
  let indoorClock = 0;
  // "where next" on the Map tab (the author, 2026-11-17: option A, after a minute without progress): the scene file's
  // goals { stuck_s, list: [{ epoch?, done, en, sub, at: [a cast id or marker, or { at, unless }] }] }: the first goal of
  // this era not done is shown once nothing has changed in the store for stuck_s; any change clears it and starts again
  const GOALS = sceneFile.goals;
  let progressAt = performance.now(), goalClock = 0;
  store.onChange(() => { progressAt = performance.now(); if (keymap?.goal) keymap.setGoal(null); });
  // TASKS DONE, SAID (2026-11-25, the play agent; the author after playing: "i delivered the box but there should be a sound
  // indication i did the correct thing. i still cant finish the game because i dont know what to do"): the scene file's
  // tasks: { list: [{ flag, en }], sound }: a task newly done plays the task sound (the game's own discovery jingle) and a toast
  // "<en> · n of N"; and goals.now_on: { <flag>: delay_s } shows "where next" that many seconds after the flag is set (once the
  // scene is free: after the emptying's fade and card), with a toast naming it, instead of waiting for stuck_s. Existing pieces
  // only (the toast, the jingle, the key map's goal); the wording of en is Claude's (note_by: claude)
  const TASKS = sceneFile.tasks, seenFlags = new Set(store.flags);
  let goalNowAt = null, goalSay = false;
  const escT = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  store.onChange(() => {
    const fresh = [...store.flags].filter((f) => !seenFlags.has(f)); fresh.forEach((f) => seenFlags.add(f));
    if (!fresh.length) return;
    for (const t of (missions ? [] : TASKS?.list || [])) if (fresh.includes(t.flag)) {   // (GUIDE, 2026-11-27: with the mission list, nxTick below says every step done, in every scene; this stays as the fallback)
      const done = TASKS.list.filter((x) => store.has(x.flag)).length;
      sound.play(TASKS.sound || 'discovery');
      toast(`<b>${escT(t.en)}</b> · ${done} of ${TASKS.list.length}`);
    }
    const now_on = GOALS?.now_on || {};
    for (const f of fresh) if (now_on[f] !== undefined) { goalNowAt = performance.now() + now_on[f] * 1000; goalSay = true; }
  });
  if (GOALS?.edge_marker && keymap) keymap.edgeOn = true;   // the key map's rim pointer to the goal (an existing piece, ?edge=1)
  // via: [markers] on a goal (2026-11-25, the play agent: the pin and the rim pointer aimed straight at the van, through the
  // houses): the way there, in order. The pin stands at the via point the player is heading for: first the one nearest
  // them (or the one after it, if they're already nearer that one than it is), then each in turn as they come within 2.5 m,
  // then the goal itself; so the pointer follows the way round, not the crow's line
  const viaPts = (g, pts) => {
    if (!g.via || !pts.length) return pts;
    const V = [].concat(g.via).map((m) => targetPos(m)).filter(Boolean), px = player.pos.x, pz = player.pos.z;
    if (!V.length) return pts;
    const dd = (a, x, z) => Math.hypot(a.x - x, a.z - z);
    if (g._via === undefined) {
      let k = 0; for (let i = 1; i < V.length; i++) if (dd(V[i], px, pz) < dd(V[k], px, pz)) k = i;
      if (k + 1 < V.length && dd(V[k + 1], px, pz) < dd(V[k], V[k + 1].x, V[k + 1].z)) k++;
      const [gx, gz] = pts[0];
      if (Math.hypot(gx - px, gz - pz) < Math.hypot(gx - V[k].x, gz - V[k].z) && dd(V[k], px, pz) > 6) k = V.length;   // past them all
      g._via = k;
    }
    while (g._via < V.length && dd(V[g._via], px, pz) < 2.5) g._via++;   // (4 m first: it turned off the passage too soon)
    return g._via < V.length ? [[V[g._via].x, V[g._via].z]] : pts;
  };
  let goalDef = null;
  const goalTick = (dt) => {
    if (goalNowAt !== null && performance.now() >= goalNowAt && !busy && !convo) { progressAt = -1e9; goalClock = 0; goalNowAt = null; if (keymap?.goal) keymap.setGoal(null); }
    // (GUIDE, 2026-11-27: with the guidance on, any shown goal is looked at again each second, not only one with via points:
    // the ecologist leads her walk, and the pin stood where she had been; moved only when its place has changed by half a metre)
    if (keymap?.goal && (goalDef?.via || (goalDef && nxOn())) && (goalClock -= dt) <= 0) {   // a shown goal with via points: its pin moves on as the player does
      goalClock = 1;
      const pts = viaPts(goalDef, [].concat(goalDef.at || []).filter(a => typeof a === 'string' || !test(a.unless, S.id, store))
        .map(a => targetPos(typeof a === 'string' ? a : a.at)).filter(Boolean).map(p => [p.x, p.z]));
      if (pts.length && Math.hypot(pts[0][0] - keymap.goal.pts[0][0], pts[0][1] - keymap.goal.pts[0][1]) > (goalDef.via ? 0 : 0.5)) keymap.setGoal({ en: goalDef.en, sub: goalDef.sub, pts });
      return;
    }
    if (!GOALS || !keymap || keymap.goal || (goalClock -= dt) > 0) return;
    goalClock = 1;
    // (GUIDE, 2026-11-27: with the guidance on, the goal is shown at once, notebook or not; off (T), it waits for stuck_s as before)
    if (!nxOn() && ((GOALS.notebook !== false && !store.has('game.has_notebook')) || performance.now() - progressAt < (GOALS.stuck_s ?? 60) * 1000)) return;
    const ptsOf = (g) => [].concat(g.at || []).filter(a => typeof a === 'string' || !test(a.unless, S.id, store))
      .map(a => targetPos(typeof a === 'string' ? a : a.at)).filter(Boolean).map(p => [p.x, p.z]);
    const open = (GOALS.list || []).filter(x => (!x.epoch || x.epoch === era) && !test(x.done, S.id, store) && test(x.if, S.id, store));
    let g = open[0];
    if (GOALS.pick === 'nearest' && open.length > 1) {   // the nearest open one (goals.pick: nearest, 2026-11-25): any order is fine
      const d = (x) => Math.min(...ptsOf(x).map(([px, pz]) => Math.hypot(px - player.pos.x, pz - player.pos.z)), Infinity);
      g = open.slice().sort((a, b) => d(a) - d(b))[0];
    }
    if (!g) return;
    delete g._via;
    const pts = viaPts(g, ptsOf(g));
    if (pts.length) {
      if (goalDef !== g && goalDef) delete goalDef._via;
      goalDef = g;
      keymap.setGoal({ en: g.en, sub: g.sub, pts });
      if (goalSay) { goalSay = false; if (!nxOn()) toast(`Next: <b>${escT(g.en)}</b>, ${escT(g.sub || '')}`); }   // (GUIDE: the line on screen says it)
    }
  };
  // ---- GUIDE (missions, 2026-11-27) ----
  // ALWAYS-ON "WHAT NEXT" (the author, after presenting on 2026-11-27: "it was difficult to find out what to do ... a mission
  // list to show what missions or things can be done?"; note_by: claude). story/missions.yaml through game/src/missions.js:
  // - a goal of the scene file names its mission (mission: <id>) and keeps only its place (at, via): its words and its
  //   done rule are the mission's (applyToGoals), so the key map and the list say one thing
  // - the line "Next: ..." (GuideHud, top left) shows the step of the goal the key map points to, at once (goalTick above no
  //   longer waits for stuck_s while the guidance is on), before the notebook is given too; T hides the line and the pin
  //   (then the game is as it was before: the pin after stuck_s), remembered in the tab
  // - a step done, in any scene: the tick's toast "n of N" and the discovery jingle once the talk or the act is over (not
  //   twice: where the scene has just played the jingle itself, only the toast); a new step: sound objective_new
  // - the script check: a mission whose flag nothing sets, a goal with no marker (missions.check)
  // (names nx*: "next"; guide / guideTick are the egg guide's, above)
  const nxQ = [];
  let nxShown = !!missions && (() => { try { return SAVE.getItem('gpnt.guide') !== '0'; } catch (e) { return true; } })();
  let nxClock = 0, nxFirst = true;
  const nxOn = () => nxShown;
  const nxHud = missions ? new GuideHud(stage, { label: missions.text('next'), how_s: missions.guide.how_s, tip: missions.text('hide_tip') }) : null;
  sound.objectiveNote = params.get('cuesound') !== 'plain';   // one soft bell note with a new step's pencil line (the author, 2026-11-28, after hearing it: "objective new good. add."); ?cuesound=plain: the pencil alone
  if (nxHud) nxHud.zh = missions.guide.zh !== false;   // (the hints on screen in English only: story/missions.yaml guide.zh)
  if (missions) {
    missions.applyToGoals(GOALS, S.id);
    missions.check({ settable: settableFlags({ S, sceneFile, cast, readDefs, allSetFlags }), goals: GOALS, problems, sceneFile: `${SCENE}.yaml`,
      resolve: (n) => !!(figures[n] || sceneFile.targets?.[n] || sceneFile.markers?.[n] || (cast[n] && sceneFile.markers?.[cast[n].character.spot])) });
    nxHud.show(nxShown);
    store.onChange(() => { goalClock = 0; for (const c of missions.fresh()) nxQ.push({ ...c, at: performance.now(), snd: sound.ctx?.currentTime ?? 0 }); });
  }
  const nxToggle = () => {
    if (!missions) return;
    nxShown = !nxShown;
    try { SAVE.setItem('gpnt.guide', nxShown ? '1' : '0'); } catch (e) { /* no storage: until the page closes */ }
    nxHud.show(nxShown);
    if (nxShown) goalClock = 0; else { progressAt = performance.now(); if (keymap?.goal) keymap.setGoal(null); }
    toast(escG(missions.text(nxShown ? 'on' : 'off').en));
  };
  const nxTick = (dt) => {
    if (!missions || !started) return;
    nxHud.el.classList.toggle('gd-away', busy || !!memory);   // not over a film, a fade or a card
    if (nxQ.length && !convo && !busy && !memory && !acting() && performance.now() - nxQ[0].at > 500) {
      const c = nxQ.shift();
      if (c.jingle === 'tick') sound.play('step_tick');   // (a step that is not one of the scene's tasks: the pencil only; missions.yaml jingle: tick, 2026-11-28)
      else if (c.jingle && !((sound.at?.discovery ?? -99) >= c.snd - 0.2)) sound.play('discovery');   // (the scene's own jingle for this step has not just played)
      toast(`<span class="gd-tick">✓</span><b>${escG(c.done_en)}</b> · ${c.kind === 'way' ? '' : `${escG(missions.text('also').en.toLowerCase())}, `}${c.n} of ${c.of}`);
    }
    if ((nxClock -= dt) > 0) return;
    nxClock = 0.25;
    const line = missions.lineFor(keymap?.goal && goalDef ? goalDef : null);
    if (nxHud.set(line) && line && !line.quiet && nxShown && !nxFirst) { try { sound.play('objective_new'); } catch (e) { /* a sound never stops the game */ } }
    if (line) nxFirst = false;
  };
  // the end card's count of what was found, place by place (the ENDING block leaves .end-missions empty for it)
  addEventListener('gpnt:scene', (e) => {
    const el = e.detail?.kind === 'ending' && e.detail.phase === 'card' && missions ? document.querySelector('.end-card .end-missions') : null;
    if (el) el.innerHTML = missions.summaryHTML();
  });
  // ---- /GUIDE ----
  // ---- CUES (in-world guidance, 2026-11-28) ----
  // WHERE TO GO, SAID IN THE WORLD (the author, 2026-11-28: "i retract the earlier decision and would allow cues in game to
  // make it obvious where players should go. experiment with this using grand theft auto 6 as reference ... even simple text
  // that say "Talk to the nurse" or "go through the west side door" can appear briefly as a hint"). AN EXPERIMENT, note_by:
  // claude; the study and the record: docs/guide_cues.md; the pieces: game/src/guidecue.js; settings: ui_style.yaml cues.
  // The mechanics are a driving game's, the look is this game's own; one colour (keymap.route.goal_colour) ties the word in
  // the line, the mark in the world and the band on the key map.
  // - the line: the step of the small line "Next: ..." (story/missions.yaml, the one wording), said large for show_s when
  //   the step changes, at the start, after remind_s without getting nearer or doing anything (three times at most, each
  //   wait longer), after straying stray_m, and on the key F; then it folds away to the small line. It waits until a talk,
  //   a toast, a film, a card, the notebook or people's talk among themselves is over
  // - the mark: at the goal's own place, read as the key map's route reads it (the goal's at:, the scene's markers and
  //   people: never typed coordinates); the way mark where the way there passes out of sight (a doorway, a corner). Both
  //   are interface (drawn over the finished frame in the goal's colour; behind a wall, not drawn), fade within a few metres, and are gone during
  //   talk, films, fades, cards, the notebook, the reads, and with the hints (T, ?guide=0)
  // - the strip (set c) or the turn box (set d): which way, and how many metres
  // ?cue=0: none of this (the branch as it was) · a: the line · b: + the marks · c: + the strip · d: + the turn box
  // (instead of the strip) · ?cuewalls=1: the marks show faintly through walls. Nothing here plays or changes a sound
  const CUE = style.cues || {}, CUEL = CUE.line || {};
  // the headset pages (?xr, 2026-11-29: "use the new directions and keymap and guide ... in our vr 1982 scene"): the line and
  // the marks (set b, cues.xr_set). The marks are drawn into the headset's frame (guidecue.js CueWorld.render); the line is
  // said on the headset's own panel (xr.js XRObjective, cueXR below); the strip and the turn box are page elements, so not
  const cueSet = !missions ? '0' : (CUE_SETS[params.get('cue')] ? params.get('cue') : params.has('xr') ? String(CUE.xr_set ?? 'b') : String(CUE.set ?? 'c'));
  const cueHas = (k) => (CUE_SETS[cueSet] || []).includes(k);
  // the goal's colour: the one value the key map's band reads (and its trial switch, ?routecolour=), else your arrow's
  const cueColourCss = () => {
    const RC = style.keymap?.route || {}, pick = (v) => (v && typeof v === 'object' ? v[era] ?? v['1982-12'] : v), q = params.get('routecolour');
    let v = pick(RC.goal_colour);
    if (q) v = /^[0-9a-f]{6}$/.test(q) ? `#${q}` : RC.colours?.[q] ?? v;
    return !v || v === 'arrow' ? keymap?.pal?.().arrow || '#d93025' : v;
  };
  const cueCol = cueColours(cueColourCss());
  let cueColKey = null;
  const cueColour = () => {   // (again when the era changes: the 1982 page's own jump)
    const css = cueColourCss(); if (css === cueColKey) return;
    cueColKey = css; Object.assign(cueCol, cueColours(css));
    stage.style.setProperty('--cue-ink', cueCol.ink); stage.style.setProperty('--cue-colour', cueCol.css);
    cueWorld?.setColour(cueCol); if (cueStrip) cueStrip.key = -1;
  };
  const cueLine = cueHas('line') ? new CueLine(stage, { place: CUEL.place || 'bottom' }) : null;
  const cueWorld = cueHas('marker') ? new CueWorld({ ...(CUE.marker || {}), ...(params.get('cuewalls') === '1' ? { through: CUE.marker?.through_trial ?? 0.3 } : {}) }, cueCol) : null;
  const cueStrip = cueHas('strip') ? new CueStrip(stage, CUE.strip, cueCol) : null;
  if (cueStrip) cueStrip.mark = (['target', 'dot', 'halo'].includes(params.get('routegoal')) && params.get('routegoal')) || style.keymap?.route?.goal_mark || 'target';   // (the key map's mark)
  const cueTurn = cueHas('turn') ? new CueTurn(stage, Object.fromEntries(['left', 'right', 'ahead', 'back', 'here'].map((k) => [k, missions.text(`cue_${k}`)]))) : null;
  if (cueTurn) { const M = style.keymap?.minimap || {}; stage.style.setProperty('--cue-turn-right', `${M.right_px ?? 34}px`); stage.style.setProperty('--cue-turn-bottom', `${(M.bottom_px ?? 70) + 2 * (M.radius_px ?? 105) + 14}px`); stage.style.setProperty('--cue-turn-width', `${2 * (M.radius_px ?? 105)}px`); }
  cueColour();
  const cueKey = cueSet === '0' ? null : String(CUEL.key || 'f').toLowerCase();
  const cueReminds = [].concat(CUEL.remind_s ?? [75, 150, 300]);
  const CQ = { step: null, shown: null, pending: null, freeFor: 0, ohFor: 0, idleAt: performance.now(), reminds: 0, strays: 0, best: Infinity, clock: 0, navClock: 0, free: null, toast: null,
    P: new Float32Array(800), n: 0, left: null, crow: null, bend: { kind: 'here', dist: 0, x: 0, z: 0, total: 0 }, aimX: 0, aimZ: 0, aim: false, off: null, endX: null, endZ: null,
    destF: null, headDy: 0, dest: false, markOk: false, sight: true, o: new THREE.Vector3(), d: new THREE.Vector3() };
  const cueFree = () => started && startEl.hidden && arrivalEl.hidden && !convo && !busy && !memory && !notebook.isOpen && !textbox.isOpen && !acting() && !fx.active && !(XR?.presenting && XR.help);   // (a headset: not under the controls card)
  store.onChange(() => { CQ.idleAt = performance.now(); });
  // the line, said: its words are the step's (missions.yaml en / zh); the words that take the goal's colour are the
  // step's mark:, else its label where the line holds it, else the label said after the line (guidecue.js markWords)
  const cueSay = (why) => {
    const line = nxHud?.line; if (!line || !cueLine) return;
    const st = missions.stateOf(line.id), mk = st?.mark, mEn = typeof mk === 'string' ? mk : mk?.en, mZh = mk && typeof mk === 'object' ? mk.zh : null;
    cueLine.show({ en: markWords(line.en, mEn, st?.label), zh: CUEL.zh === true ? markWords(line.zh, mZh, null) : '' }, line.en, CUEL.show_s ?? 7, why);
  };
  const cueAsk = () => { if (cueSet === '0' || !nxOn() || !CQ.step) return false; CQ.pending = 'key'; CQ.freeFor = 99; CQ.clock = 0; return true; };   // the key F
  // can the eye see this point? (through what is drawn: collider.js sight)
  const cueSees = (x, y, z) => {
    if (!walker) return true;
    CQ.o.copy(player.pos); CQ.d.set(x - player.pos.x, y - player.pos.y, z - player.pos.z);
    const L = CQ.d.length(); if (L < 0.6) return true;
    CQ.d.divideScalar(L);
    return !walker.col.sight(CQ.o, CQ.d, L - 0.45);
  };
  const cueFloor = (x, from, z, or) => walker?.floorAt(x, from, z)?.y ?? or;
  // a few times a second: where the goal is, the way left, the next turn, where the way passes out of sight
  const cueNav = () => {
    const G = keymap?.goal, W = cueWorld, px = player.pos.x, pz = player.pos.z, feet = player.pos.y - PL.eye_m;
    CQ.dest = false; CQ.destF = null; CQ.left = null; CQ.crow = null; CQ.aim = false; CQ.endX = CQ.endZ = null;
    if (W) W.way.want = false;
    if (!G || !goalDef || CQ.shown !== CQ.step) { CQ.n = 0; return; }
    const off = CQ.off || (CQ.off = keymap.toMap([0, 0])), R = keymap.route && keymap.route.pts.length > 1 ? keymap.route : null;   // (map metres = the game's x, z + off)
    if (R) { CQ.endX = R.to[0] - off[0]; CQ.endZ = R.to[1] - off[1]; }
    // the goal's own place: its at: entries as the route reads them (the block ROUTE's routeDest); of several, the one the
    // route runs to (else the nearest)
    let name = null, bd = Infinity, bx = 0, bz = 0;
    for (const a of [].concat(goalDef.at || [])) {
      if (typeof a !== 'string' && test(a.unless, S.id, store)) continue;
      const nm = typeof a === 'string' ? a : a.at, p = targetPos(nm); if (!p) continue;
      const d = R ? Math.hypot(p.x - CQ.endX, p.z - CQ.endZ) : Math.hypot(p.x - px, p.z - pz);
      if (d < bd) { bd = d; name = nm; bx = p.x; bz = p.z; }
    }
    if (name === null) { CQ.n = 0; return; }
    const f = figures[name] && here(figures[name]) ? figures[name] : null, MC = W?.cfg;
    let gx = bx, gz = bz, gy = feet, top = feet + 2;
    if (f) {   // a person: the ring at their feet, the pointer over their head
      gx = f.group.position.x; gz = f.group.position.z; gy = f.group.position.y; CQ.headDy = f.headPos.y - gy + (MC?.over_head_m ?? 0.42); top = gy + CQ.headDy; CQ.destF = f;
    } else {   // a thing: where the way to it ends (the ground to stand on before it), the pointer above
      const t = sceneFile.targets?.[name], m = sceneFile.markers?.[name] || (cast[name] && sceneFile.markers?.[cast[name].character.spot]);
      const base = t ? (t.y ?? 1.5) : (m?.y ?? feet);
      if (R && bd < 2.5) { gx = CQ.endX; gz = CQ.endZ; }
      // ON THE GROUND YOU STAND ON (2026-12-03, the author: the notice's mark "sits at wall height ... it reads as pink text. it should
      // be level"): the floor was looked for from the marker's own height (a notice at 9.75 mPD), so the ring lay on the meter box
      // 1.9 m up the wall, seen edge-on as a pink line. Now from the player's level first (a floor within 1.2 m of their feet), and
      // half a metre off the wall towards where the way comes in, so the whole ring lies on open ground. note_by: claude
      if (R && R.pts.length > 1) { const q = R.pts[R.pts.length - 2], ex = q[0] - off[0] - gx, ez = q[1] - off[1] - gz, el = Math.hypot(ex, ez);
        if (el > 0.01) { gx += ex / el * Math.min(0.55, el); gz += ez / el * Math.min(0.55, el); } }
      const low = walker?.floorAt(gx, Math.min(base + 0.3, feet + 0.9), gz)?.y;
      gy = low !== undefined && Math.abs(low - feet) < 1.2 ? low : cueFloor(gx, base + 0.3, gz, cueFloor(bx, base + 0.3, bz, t ? base - 1.5 : base));
      top = gy + Math.min(Math.max(base - gy + 0.55, MC?.over_thing_m ?? 2.05), (MC?.over_thing_m ?? 2.05) + 0.6);   // (a marker set high, a view's target: not higher than a door's head)
    }
    CQ.dest = true; CQ.crow = Math.hypot(gx - px, gz - pz);
    // an optional step is marked in the world only once the scene offers it as a goal (its if: holds: the player was asked);
    // cues.marker.optional: none leaves every optional step unmarked
    const kind = goalDef.mission ? missions.get(goalDef.mission)?.kind : 'way';
    CQ.markOk = kind !== 'also' || (CUE.marker?.optional ?? 'asked') !== 'none';
    if (W) W.place(W.goal, gx, gy, gz, top, !!f, name);
    // the way left, from where you stand: [you, the line's nearest point, the rest of it]
    const P = CQ.P; let n = 0;
    P[0] = px; P[1] = pz; n = 1;
    if (R) {
      const N = keymap._routeNear(), Q = R.pts, a = Q[N.i - 1], b = Q[N.i];
      P[2] = a[0] + (b[0] - a[0]) * N.t - off[0]; P[3] = a[1] + (b[1] - a[1]) * N.t - off[1]; n = 2;
      for (let i = N.i; i < Q.length && n < 400; i++) { P[2 * n] = Q[i][0] - off[0]; P[2 * n + 1] = Q[i][1] - off[1]; n++; }
      CQ.left = Math.max(0, R.len - N.s) + N.d;
    } else { P[2] = gx; P[3] = gz; n = 2; }
    CQ.n = n;
    nextBend(P, n, -Math.sin(player.yaw), -Math.cos(player.yaw), CQ.bend, CUE.turn);
    // which way to walk now: the point of the way aim_m ahead (the strip's blip); and how far the way can be seen
    const aimAt = CUE.strip?.aim_m ?? 8, sightMax = MC?.way_reach_m ?? 45;
    let s = 0, seen = 0, sx = 0, sy = feet, sz = 0, blocked = false, nextS = 1, yy = feet;   // (yy: the ground under the way, followed from your feet)
    CQ.sight = !R || cueSees(gx, top - 0.35, gz);
    if (W) { W.goal.seeP = cueSees(gx, top - 0.35, gz) || cueSees(gx, top + 0.15, gz) ? 1 : 0; W.goal.seeR = cueSees(gx, gy + 0.15, gz) ? 1 : 0; }   // behind a wall a mark is not drawn (the pointer: seen with the head under it, or by itself)
    for (let i = 1; i < n; i++) {
      const x0 = P[2 * i - 2], z0 = P[2 * i - 1], dx = P[2 * i] - x0, dz = P[2 * i + 1] - z0, L = Math.hypot(dx, dz);
      if (!CQ.aim && s + L >= aimAt) { const t = (aimAt - s) / (L || 1); CQ.aimX = x0 + dx * t; CQ.aimZ = z0 + dz * t; CQ.aim = true; }
      while (W && !CQ.sight && !blocked && nextS <= s + L && nextS <= sightMax) {
        const t = (nextS - s) / (L || 1), x = x0 + dx * t, z = z0 + dz * t;
        yy = cueFloor(x, yy + 0.7, z, yy);
        if (cueSees(x, yy + 1.05, z)) { seen = nextS; sx = x; sy = yy; sz = z; } else blocked = true;
        nextS += nextS < 12 ? 1 : 2;   // every metre near you, every two further on
      }
      s += L;
    }
    if (!CQ.aim) { CQ.aimX = P[2 * n - 2]; CQ.aimZ = P[2 * n - 1]; CQ.aim = true; }
    // the way mark: where the way passes out of sight, while the goal itself cannot be seen. It stays put while it is
    // still in sight, ahead, and near the new place (so it does not creep as you walk)
    if (W && MC?.way_mark !== false && !CQ.sight && blocked && seen >= 2) {   // (way_mark: false, 2026-12-03, the author: "the directional circle should only appear over the task object or person, not jump to different spots ... the keymap is guide enough")
      const w = W.way, keep = w.k > 0.3 && Math.hypot(w.x - sx, w.z - sz) < 4.5 && Math.hypot(w.x - px, w.z - pz) > 1.6 && cueSees(w.x, w.y + 1.05, w.z);
      if (!keep) W.place(w, sx, sy, sz, null, false, 'way');
      w.seeP = 1; w.seeR = cueSees(w.x, w.y + 0.15, w.z) ? 1 : 0;
      w.want = true;
    }
  };
  let cueTookT = null;
  const cueTick = (dt) => {
    if (cueSet === '0') return;
    const now = performance.now(), free = cueFree(), line = nxOn() ? nxHud?.line : null;
    if (free !== CQ.free) { CQ.free = free; document.body.classList.toggle('cue-away', !free); if (!free) cueLine?.hide(null, true); }
    if ((CQ.clock -= dt) <= 0) {
      CQ.clock = 0.2;
      cueColour();
      if (cueStrip) { const t = toastBusy || !!stage.querySelector('.toast'); if (t !== CQ.toast) { CQ.toast = t; document.body.classList.toggle('cue-toast', t); } }   // a toast has the top centre
      const step = line && !line.quiet ? `${line.id}|${line.en}` : null;
      if (step !== CQ.step) {   // another step (or another leg of it): its line is said once the scene is free
        CQ.step = step; CQ.pending = step ? 'new' : null; CQ.reminds = CQ.strays = 0; CQ.best = Infinity; CQ.idleAt = now; CQ.freeFor = 0; CQ.navClock = 0;
        cueLine?.hide(null, !step);
        if (!cueLine) CQ.shown = step;
      }
      // quiet: nothing else is being said. People talking among themselves (ohPlaying: the bench, the nurse's call) are waited
      // for too, but only oh_wait_s: in the waiting hall someone is nearly always talking; the key F never waits for them
      const calm = free && !toastBusy && !toastQ.length && !nxQ.length;
      CQ.ohFor = calm && ohPlaying && CQ.pending ? CQ.ohFor + 0.2 : 0;
      const quiet = calm && (!ohPlaying || CQ.pending === 'key' || CQ.ohFor >= (CUEL.oh_wait_s ?? 6));
      CQ.freeFor = quiet ? CQ.freeFor + 0.2 : 0;
      if (CQ.pending && quiet && CQ.freeFor >= (CUEL.wait_s ?? 0.6)) { cueSay(CQ.pending); CQ.shown = CQ.step; CQ.pending = null; CQ.idleAt = now; CQ.navClock = 0; }
      if (cueLine?.up && now > cueLine.until) {   // folded away to the small line, which takes it with a short pulse
        cueLine.hide(nxHud?.el);
        const g = nxHud?.el; if (g) { g.classList.remove('gd-took'); clearTimeout(cueTookT); cueTookT = setTimeout(() => { void g.offsetWidth; g.classList.add('gd-took'); }, 330); }
      }
      // said again: no nearer and nothing done for remind_s (each wait in its list once, then no more), or stray_m further
      // off than you have been (twice at most). Never while you stand at the goal
      const left = CQ.left ?? CQ.crow;
      if (left !== null && left < CQ.best - 3) { CQ.best = left; CQ.idleAt = now; }
      if (cueLine && !CQ.pending && !cueLine.up && CQ.step && CQ.shown === CQ.step && calm && !ohPlaying) {
        if (CQ.reminds < cueReminds.length && now - CQ.idleAt > cueReminds[CQ.reminds] * 1000 && (left === null || left > (CUEL.remind_beyond_m ?? 5))) { CQ.pending = 'remind'; CQ.reminds++; }
        else if (left !== null && CQ.strays < 2 && left - CQ.best > (CUEL.stray_m ?? 25)) { CQ.pending = 'stray'; CQ.strays++; CQ.best = left; }
      }
    }
    if ((CQ.navClock -= dt) <= 0) {
      CQ.navClock = 0.3;
      if (line && (cueWorld || cueStrip || cueTurn)) cueNav(); else { CQ.dest = false; CQ.aim = false; if (cueWorld) cueWorld.way.want = false; }
      cueTurn?.set(CQ.dest && CQ.shown === CQ.step, CQ.bend.kind, CQ.bend.dist);
    }
    const on = free && CQ.dest && CQ.shown === CQ.step && !!line;
    if (cueWorld) {
      const g = cueWorld.goal, f = CQ.destF;
      if (f && CQ.dest) { g.x = f.group.position.x; g.z = f.group.position.z; g.y = f.group.position.y; g.top = g.y + CQ.headDy; }   // a person who walks (the ecologist leads)
      g.want = on && CQ.markOk;
      if (!on || !CQ.markOk) cueWorld.way.want = false;
    }
    cueStrip?.draw(on && CQ.aim, -player.yaw, CQ.aim ? Math.atan2(CQ.aimX - player.pos.x, -(CQ.aimZ - player.pos.z)) : null, CQ.left ?? CQ.crow);
  };
  // the marks, drawn over the finished frame (after the post chain: the interface's own colour, untouched by the grade)
  const cueRender = (dt) => {
    if (!cueWorld) return;
    // (a headset: a Quest 2 eye's pixels a metre covers at one metre, ~1 830 px high over ~96 deg: the marks' sizes in pixels hold there too)
    cueWorld.update(dt, camera.position, XR?.presenting ? 840 : (renderer.domElement.clientHeight / 2) / Math.tan(rad(camera.fov / 2)));
    if (!fx.active) cueWorld.render(renderer, camera);
  };
  // for the checks: what is shown (the line's text, the marks' places, the metres), and the key
  const cueState = () => {
    const W = cueWorld, g = W ? W.stateOf(W.goal) : null;
    return { set: cueSet, on: cueSet !== '0' && nxOn(), free: cueFree(), step: CQ.step, said: CQ.shown === CQ.step && !!CQ.step, pending: CQ.pending, colour: cueCol.css, ink: cueCol.ink,
      line: cueLine ? { up: cueLine.up, text: cueLine.text, why: cueLine.why, times: cueLine.n, html: cueLine.el.querySelector('.cue-en').innerHTML, zh: cueLine.el.querySelector('.cue-zh').textContent } : null,
      marker: g, way: W ? W.stateOf(W.way) : null, mark_ok: CQ.markOk, in_sight: CQ.sight,
      route_end: CQ.endX === null ? null : [+CQ.endX.toFixed(2), +CQ.endZ.toFixed(2)],
      gap_m: g && CQ.endX !== null && CQ.dest ? +Math.hypot(g.pos[0] - CQ.endX, g.pos[2] - CQ.endZ).toFixed(2) : null,
      left_m: CQ.left === null ? null : +CQ.left.toFixed(1), crow_m: CQ.crow === null ? null : +CQ.crow.toFixed(1),
      bend: { kind: CQ.bend.kind, dist_m: +CQ.bend.dist.toFixed(1) },
      strip: cueStrip ? { on: cueStrip.on, rel_deg: cueStrip.rel === null ? null : Math.round(cueStrip.rel * 180 / Math.PI), metres: cueStrip.metres === null ? null : Math.round(cueStrip.metres) } : null,
      turn: cueTurn ? { on: cueTurn.on, kind: cueTurn.kind, metres: cueTurn.metres, text: cueTurn.el.querySelector('b').textContent } : null };
  };
  // the headset's line (xr.js XRObjective): what the desktop's large line says while it is up, and under it which way to
  // turn and the metres left when the goal is not ahead (the strip's job, in its own words: missions.yaml guide.text cue_*)
  const cueXR = () => {
    if (cueSet === '0' || !cueLine?.up || !CQ.free) return null;
    let sub = null;
    if (CQ.aim && CQ.dest) {
      const b = Math.atan2(CQ.aimX - player.pos.x, -(CQ.aimZ - player.pos.z)), rel = Math.atan2(Math.sin(b + player.yaw), Math.cos(b + player.yaw));   // > 0: to your right
      const m = CQ.left ?? CQ.crow, ms = m != null && m > 2 ? ` · ${Math.round(m)} m` : '', w = (k) => missions.text(`cue_${k}`).en;
      sub = Math.abs(rel) > 2.1 ? `${w('back')}${ms}` : rel > 0.6 ? `${w('right')} ▸${ms}` : rel < -0.6 ? `◂ ${w('left')}${ms}` : ms ? `${w('ahead')}${ms}` : null;
    }
    return { en: cueLine.text, sub, ink: cueCol.ink };
  };
  // ---- /CUES ----
  let lastPrompt = null;
  let heroShadowLog = null;
  let pplStats = null;   // the people's shadows on the baked ground, last frame (atmosphere.peopleShadows; __test.peopleShadows)
  const selectHeroShadows = () => {
    const sunAt = (S0) => { const a0 = rad(S0.azimuth_deg), e0 = rad(S0.elevation_deg); return new THREE.Vector3(Math.sin(a0) * Math.cos(e0), Math.sin(e0), -Math.cos(a0) * Math.cos(e0)); };
    const suns = [sunDir0.clone(), atmo.sunToward()];
    for (const E of Object.values(sceneFile.atmosphere?.eras || {})) if (E?.sun?.azimuth_deg !== undefined) suns.push(sunAt(E.sun));
    const lit = (m) => [].concat(m).some((x) => x && x.lights !== false && !x.isMeshBasicMaterial && !(x.isShaderMaterial && !x.lights));
    const pts = [], boxes = [], heroes = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      if (/^pf_herotree_/.test(o.name)) { heroes.push(o); return; }
      if (o.receiveShadow && lit(o.material)) boxes.push(new THREE.Box3().setFromObject(o));
    });
    for (const f of Object.values(figures)) boxes.push(new THREE.Box3().setFromObject(f.group).expandByScalar(0.3));   // the people (model or placeholder), arms and props
    const body = (x, y, z) => boxes.push(new THREE.Box3(new THREE.Vector3(x - 0.45, y, z - 0.45), new THREE.Vector3(x + 0.45, y + 1.9, z + 0.45)));
    for (const B of routes?.bodies || []) for (let i = 0; i < B.R.pts.length; i++) {   // the routes' people (2026-11-25)
      const a0 = B.R.pts[i], b0 = B.R.pts[(i + 1) % B.R.pts.length], n = Math.max(1, Math.ceil(Math.hypot(b0.x - a0.x, b0.z - a0.z) / 0.5));
      for (let k = 0; k <= n; k++) { const t = k / n; body(a0.x + (b0.x - a0.x) * t, Math.min(a0.y, b0.y) - 0.1, a0.z + (b0.z - a0.z) * t); }
    }
    for (const w of walkers) for (let i = 0; i < w.route.length; i++) {
      const a0 = w.route[i], b0 = w.route[Math.min(i + 1, w.route.length - 1)], n = Math.max(1, Math.ceil(Math.hypot(b0.x - a0.x, b0.z - a0.z) / 0.5));
      for (let k = 0; k <= n; k++) { const t = k / n; body(a0.x + (b0.x - a0.x) * t, Math.min(a0.y, b0.y) - 0.1, a0.z + (b0.z - a0.z) * t); }
    }
    for (const bx of boxes) { if (bx.isEmpty()) continue; for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) for (let k = 0; k <= 2; k++)
      pts.push(new THREE.Vector3(bx.min.x + (bx.max.x - bx.min.x) * i / 2, bx.min.y + (bx.max.y - bx.min.y) * j / 2, bx.min.z + (bx.max.z - bx.min.z) * k / 2)); }
    const ray = new THREE.Ray(); let kept = 0;
    for (const h of heroes) {
      const hb = new THREE.Box3().setFromObject(h).expandByScalar(1.0);
      const hit = pts.some((p) => suns.some((d) => { ray.set(p, d); return ray.intersectsBox(hb); }));
      h.castShadow = hit; if (hit) kept++;
    }
    const log = { heroes: heroes.length, casting: kept, receivers: boxes.length, samples: pts.length, suns: suns.length };
    console.info('hero shadows:', JSON.stringify(log));
    return log;
  };
  // the people indoors take their room's own light (graphics pass 2026-11-20, agent C): inside a probed room's box a
  // character's materials get that room's probe as envMap (the baked window light, its direction and warmth) at
  // atmosphere.characters.room_probe; outdoors (or with no probe) the scene's environment as before. Every 0.5 s, so a
  // walker changing room follows.
  let roomLightT = 0;
  const roomK = sceneFile.atmosphere?.characters?.room_probe ?? 0;
  const roomLight = () => {
    if (!roomK) return;
    for (const f of Object.values(figures)) {
      if (!f.model) continue;
      const r = atmo.probeRoomAt(f.group.position), tex = r ? r.tex : null;
      if (f._roomTex === tex) continue;
      f._roomTex = tex;
      f.model.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) {
        if (!m?.isMeshStandardMaterial) continue; m.envMap = tex; m.envMapIntensity = tex ? roomK : 1; m.needsUpdate = true; } });
    }
  };
  let camY = null;   // the eye's eased height (below)
  let duckNow = 1;   // the background's level as last set (below)
  // the lens's record (option C, the record's reach) (the author, 2026-11-25: "wait, no i like C best. no magnifying glass"; option C of work/mockup/lens_item/): its fade 0-1, and its reach in metres
  // (the scene's ghosts' near and far, else 10 and 24)
  const RECORD = { k: 0, near: sceneFile.ghosts?.near_m ?? 10, far: sceneFile.ghosts?.far_m ?? 24 };
  let kmEl = null;   // the key map's disc (the captions keep off it)
  let gameT = 0;     // seconds of game time (the sum of the frames' capped dt)
  let promptEye = 0;  // the Talk prompt's eye this frame: 0 none, 1 a record not found yet, 2 the same with the lens on
  const inT = (name, fn) => { if (!PROF) return fn(); const t0 = performance.now(); try { return fn(); } finally { PROF.add(name, performance.now() - t0); } };   // a nested part's time (in.*: inside input)
  const tick = () => {
    if (leavingPage) return;   // the page is going (goTo / pagehide): no more frames on a released context
    const dt = Math.min(0.05, clock.getDelta());
    gameT += dt;   // the game's own time (the checks' speeds per game second: a busy machine slows the frames, not the game's rules)
    // ?xr, in a headset session: this frame's head and buttons (xr.js). The head sets the view; the walker's position follows
    // the head's own steps where it can go (into a wall: the view darkens, it is never pushed); the buttons are keys
    PROF?.b('input');   // the controllers, the head, its own steps' collision, the buttons' keys (prof: xrprof.js)
    // (2026-12-04; note_by: claude: the Quest's 3,997 ms input frame carried no label) its parts timed as in.* (nested in input:
    // never added to it), and each action said to the profiler (PROF.act) BEFORE it runs, so a long frame keeps what started it
    const kinds0 = XR?.kinds ? `${XR.kinds.l || '-'}/${XR.kinds.r || '-'}` : '';
    const xrIn = XR ? inT('in.begin', () => XR.begin(camera)) || null : null;
    if (XR?.kinds && `${XR.kinds.l || '-'}/${XR.kinds.r || '-'}` !== kinds0) PROF?.act(`inputs now ${XR.kinds.l || '-'}/${XR.kinds.r || '-'}`);
    if (xrIn) { XR.ray = inT('in.hands', () => xrUI.hands.update(true)); sound.setListener(camera.position, camera.quaternion); }   // the pointing hand's ray; the ears where the head is
    // the session's start, in order (XR startup repair, 2026-11-30): play begun (beginPlay), a valid head pose, the rig placed
    // once where play begins (xrStartPose), two frames to settle; only then do the head's steps move the player, the walk
    // area's edge answer, and the buttons act. Until then the buttons are dropped (counted) and the stick does nothing
    if (xrIn && !(started && XR.placed)) {
      // loading has stopped making progress (LD_WATCH): the trigger / A retries (a reload), as the card's Retry
      if (!started && LD.stalled && xrIn.events.some(([t, k]) => t === 'keydown' && k.code === XR_CONFIRM)) { console.warn('loading: retry from the headset'); BOOT.end('app-reload', 'Retry by hand in the headset: no progress'); location.reload(); }
      for (const [t, k] of xrIn.events) if (t === 'keydown') { XRD.cf.dropped++; if (k.code === XR_CONFIRM) XRD.cf.in++; }
      if (xrIn.events.length) XRD.cf.last = started ? 'ignored: placing the session' : 'ignored: loading';
      xrIn.events = []; xrIn.pressed = []; xrIn.choose = 0; xrIn.turn = 0; XR.confirmQ = null;
      XR.move.x = XR.move.y = XR.stick.x = XR.stick.y = 0;
    }
    if (xrIn) {
      if (!started) { /* loading (or the page's card): the loading panel below; nothing placed yet */ }
      else if (XR.needPlace) {
        if (XR.calibrated && XR.poseOK) {
          PROF?.act('session: placing the player');
          inT('in.place', () => { xrStartPose(); XR.place(player.pos, (camY ?? player.pos.y) - PL.eye_m, player.yaw); }); XR.needPlace = false; XR.settle = 2; XR.placing = true;
        }
      }
      else if (!XR.poseOK) { XRD.poseLost++; acting()?.press(false); }   // (tracking lost: a hold lets go, Quest r3)   // tracking lost this frame: hold (three keeps the last view); the head is not followed
      else if (XR.lastPos && XR.lastPos.distanceToSquared(player.pos) > 0.25) { PROF?.act('rig follows a move'); camY = player.pos.y; XR.place(player.pos, camY - PL.eye_m, player.yaw); XR.settle = 2; XRD.edge.push = 0; }   // moved by the game between frames (a teleport, an arrival at a pose): the rig follows at once
      else if (XR.settle > 0) XR.settle--;
      else {
        if (XR.placing) {   // placed and settled: play is live. The facing as the headset actually has it (said once; never turned again)
          PROF?.act('session: live'); XR.placing = false; XR.placed = true;
          const want = XRD.place?.yaw_deg ?? 0, got = XR.headYaw * 180 / Math.PI;
          XRD.facing = { want_deg: want, got_deg: +got.toFixed(1), off_deg: +(((got - want + 540) % 360) - 180).toFixed(1) };
          const a = area(); XRD.edge.armed = !a || reach(a, player.pos.x, player.pos.z) <= 1; XRD.edge.push = 0;
          console.info('xr live:', JSON.stringify({ facing: XRD.facing, armed: XRD.edge.armed }));
        }
        player.yaw = XR.headYaw; player.pitch = XR.headPitch;
        // no forced camera turns in a headset (comfort). A turn that also moves the player (a crouch to the planting or the
        // crate, standing up again) is a blink: dark, moved there facing the thing, open again. A plain turn (to a speaker,
        // or a line's look-away "there, under the name board") ends at once and leaves a glowing mark at what it looked at
        if (turn) {
          const t = turn; turn = null;
          if (t.pos1 && (Math.abs(t.pos1.y - player.pos.y) > 0.3 || Math.hypot(t.pos1.x - player.pos.x, t.pos1.z - player.pos.z) > 0.6)) {   // a talk's small step back is left out
            XR.blink(() => {
              // THE BODY STAYS STANDING (Quest r3, 2026-11-30; note_by: claude): a crouch is a view, not a body. The walker's
              // feet are its eye less walker.eye (1.6 m): met at the crouched eye (0.8 m over the floor) they were 0.8 m under
              // it, and every small head movement was a stuck body's search (the planting at ~4 fps, ~230 ms of input a frame).
              // Down is judged against the floor under the new view (the tie's close view, ~0.9 m up, is still down: judged
              // against the crouched eye before, it was taken for standing). The body's eye: that floor + the walker's eye;
              // the head's own steps are met there (below), the view kept down by the same drop
              const fl = walker?.floorAt(t.pos1.x, t.pos1.y - (walker.step + 0.07), t.pos1.z);   // (searched down from just under the eye)
              const bodyY = fl ? fl.y + walker.eye : null;
              XR.crouchY = t.pos1.y < (bodyY ?? player.pos.y) - 0.3 ? t.pos1.y : null;   // kept while down (the head's own steps would stand it)
              XR.crouchBodyY = XR.crouchY == null ? null : bodyY ?? t.pos1.y - (PACT?.eye_m ?? 0.8) + PL.eye_m;
              player.pos.copy(t.pos1); camY = t.pos1.y;
              XR.place(player.pos, camY - PL.eye_m, t.y0 + t.dy); XR.settle = 2;
            }).then(() => t.resolve());
          } else {
            if (t.look) xrUI.look.show(t.look);
            t.resolve();
          }
        }
        const prev = player.pos.clone(); player.pos.x = XR.head.x; player.pos.z = XR.head.z;
        // one collision a frame (Quest performance pass, 2026-11-30): while the stick walks, the head's own step and the
        // walk's are met together in the walk below, from where this frame began (XR.headPrev); standing, the head's alone here
        const stickWalk = !!(XR.move.x || XR.move.y) && XR.moveMode !== 'jump' && !convo && !busy && !memory && !notebook.isOpen;
        if (XR.crouchY != null && !busy) { XR.crouchY = null; XR.crouchBodyY = null; }   // (up again)
        if (prev.distanceToSquared(player.pos) > 1e-6) {
          PROF?.b('in.head'); const n0 = walker?.col.pass || 0;
          if (stickWalk) XR.headPrev = prev;
          else if (XR.crouchY != null && XR.crouchBodyY != null) {   // crouched by the game: the standing body is moved, the view kept down
            const dy = XR.crouchY - XR.crouchBodyY;
            prev.y = player.pos.y = XR.crouchBodyY;
            collide(player.pos, prev);
            XR.crouchBodyY = player.pos.y; XR.crouchY = player.pos.y + dy;   // (a floor stepped up or down: the view goes with it)
          } else collide(player.pos, prev);
          PROF?.e('in.head');
          const n = (walker?.col.pass || 0) - n0; XRD.head.calls++; XRD.head.tests += n; XRD.head.max = Math.max(XRD.head.max, n);
        }
        if (XR.crouchY != null) player.pos.y = XR.crouchY;   // down at the planting / crate
      }
      XR.sync(player.pos);
      // THE NOTEBOOK ON EITHER STICK (2026-11-30, the author: "either controller's stick to navigate the notebook"; note_by:
      // claude). While it is open, one stick at a time owns it (the first pushed past 0.35, until it comes back under 0.2):
      // left / right turns a page (once at the push, then every 0.3 s after 0.45 s held), up / down scrolls. Walking, turning
      // and choosing are taken from both sticks meanwhile; once it shuts, the sticks must come back to the middle before the
      // walk or a turn starts again (a page flick never turns into a step)
      {
        const L = XR.lstick || { x: 0, y: 0 }, Rs = XR.rstick, mL = Math.hypot(L.x, L.y), mR = Math.hypot(Rs.x, Rs.y);
        if (notebook.isOpen || xrUI.book.open) {
          if (!XR.nbStick) { if (Math.max(mL, mR) > 0.35) XR.nbStick = mL >= mR ? 'l' : 'r'; }
          else if ((XR.nbStick === 'l' ? mL : mR) < 0.2) XR.nbStick = null;
          const S = XR.nbStick === 'l' ? L : XR.nbStick === 'r' ? Rs : null, now = performance.now();
          let step = 0;
          if (S && Math.abs(S.x) > 0.7 && Math.abs(S.x) >= Math.abs(S.y)) {
            if (!XR.nbRep) { step = Math.sign(S.x); XR.nbRep = now + 450; } else if (now >= XR.nbRep) { step = Math.sign(S.x); XR.nbRep = now + 300; }
          } else XR.nbRep = 0;
          XR.bookTab = step; XR.bookScroll = S && Math.abs(S.y) > Math.abs(S.x) ? S.y : 0;
          XR.move.x = XR.move.y = XR.stick.x = XR.stick.y = 0; xrIn.turn = 0; xrIn.choose = 0; XR.stickHold = true;
        } else if (textbox.state === 'choosing') {
          // DIALOGUE CHOICES ON EITHER STICK (Quest r3, 2026-11-30; note_by: claude; the author: either-stick choices, and a ray
          // resting on option 1 took the choice back after the stick moved to option 2). One stick owns the choosing (the first
          // pushed past 0.35, until it is back under 0.2); up / down moves once at the push (round the ends), then every 0.3 s
          // after 0.45 s held (stopping at the ends). A move by the stick makes the stick the owner: the ray takes the choice
          // back only once it is moved on purpose (XR.choiceRay, below). Walking and turning are taken from both sticks meanwhile,
          // and once the choice is made they must come back to the middle first (stickHold)
          XR.bookTab = 0; XR.bookScroll = 0; XR.nbStick = null; XR.nbRep = 0;
          if (!XR.chStick) { if (Math.max(mL, mR) > 0.35) XR.chStick = mL >= mR ? 'l' : 'r'; }
          else if ((XR.chStick === 'l' ? mL : mR) < 0.2) XR.chStick = null;
          const S = XR.chStick === 'l' ? L : XR.chStick === 'r' ? Rs : null, now = performance.now(), n = textbox.choiceEls?.length || 0;
          let step = 0, wrap = false;
          if (S && Math.abs(S.y) > 0.6 && Math.abs(S.y) >= Math.abs(S.x)) {
            if (!XR.chRep) { step = Math.sign(S.y); wrap = true; XR.chRep = now + 450; } else if (now >= XR.chRep) { step = Math.sign(S.y); XR.chRep = now + 300; }
          } else XR.chRep = 0;
          if (step && n) {
            const i = textbox.sel + step, j = wrap ? (i + n) % n : THREE.MathUtils.clamp(i, 0, n - 1);
            if (j !== textbox.sel) { textbox._highlight(j); xrUI.hands.pulse('aim', 0.1, 10); }
            const ray = xrUI.hands.ray; XR.choiceBy = 'stick'; XR.choiceRay = ray ? { d: ray.d.clone(), hand: ray.hand } : null; XRD.choice.stick++;
          }
          XR.move.x = XR.move.y = XR.stick.x = XR.stick.y = 0; xrIn.turn = 0; xrIn.choose = 0; XR.stickHold = true;
        } else {
          XR.bookTab = 0; XR.bookScroll = 0; XR.nbStick = null; XR.nbRep = 0; XR.chStick = null; XR.chRep = 0; XR.choiceBy = null; XR.choiceRay = null;
          if (XR.stickHold) { if (mL < 0.2 && mR < 0.2) XR.stickHold = false; else { XR.move.x = XR.move.y = XR.stick.x = XR.stick.y = 0; xrIn.turn = 0; xrIn.choose = 0; } }
        }
      }
      // the buttons' keys (xr.js keyEvents: a shared key goes up with its last button). The confirm key (trigger, A) waits
      // until this frame has found what the ray points at and the choice under it (below, after the prompts): sent now it
      // acted on last frame's target (XR repair, 2026-11-29). One left over from a frame that threw goes first
      for (const [t, k, b] of XR.confirmQ || []) { if (t === 'keyup' && XR.swallow?.has(b)) { XR.swallow.delete(b); continue; } if (t === 'keydown') { XRD.cf.sent++; PROF?.act(`key ${k.code} (left over)`); } inT('in.keys', () => sendKey(t, k)); }
      XR.confirmQ = xrIn.events.filter(([, k]) => k.code === XR_CONFIRM);
      for (const [t] of XR.confirmQ) if (t === 'keydown') { XRD.cf.in++; XRD.cf.queued++; }
      for (const [t, k] of xrIn.events) if (k.code !== XR_CONFIRM) { if (t === 'keydown') PROF?.act(`key ${k.code}`); inT('in.keys', () => sendKey(t, k)); }
      // Y: the controls card away if it is up; else the notebook open or shut (the desktop's N: only when free to walk, as there)
      // (VR presentation pass, 2026-11-29: Y showed and hid the card; the notebook's Controls page keeps it)
      if (xrIn.pressed.includes('l5')) {
        PROF?.act(`Y (${XR.help ? 'controls card' : notebook.isOpen || xrUI.book.open ? 'close' : store.has('game.has_notebook') ? 'notebook' : 'menu'})`);
        inT('in.menu', () => {
          if (XR.help) XR.help = false;
          else if (notebook.isOpen || xrUI.book.open) menuToggle();
          else if (!convo && !busy && !memory) menuToggle();   // (the notebook, or before it is earned the menu: Quest r5)
        });
      }
      // the notebook in the headset follows the page's notebook (opened by Y, shut by Y or B as Esc); while it is open the
      // right stick turns its pages and scrolls (no snap turns: XR.end below)
      if (notebook.isOpen && !xrUI.book.open) xrUI.book.show(camera, { help: helpCard() }); else if (!notebook.isOpen && xrUI.book.open && !xrUI.book.menuOnly) xrUI.book.hide();
      if (xrIn.pressed.includes('r3')) {   // the right stick pressed: walk <-> point and jump
        PROF?.act('right stick press (move mode)');
        XR.moveMode = XR.moveMode === 'jump' ? 'walk' : 'jump'; xrUI.tele.clear(); XR.teleAim = null;
        try { localStorage.setItem('gp.xrmove', XR.moveMode); } catch (e) { /* none */ }
        toast(XR.moveMode === 'jump' ? 'Moving: point and jump. Push the left stick, let go to jump' : 'Moving: walk with the left stick');
      }
      if (XR.help && XR.helpUntil && performance.now() > XR.helpUntil && (XR.move.x || XR.move.y)) { XR.help = false; XR.helpUntil = 0; }   // the first card goes once walking, after 8 s
      // (the right stick's old choice keys: the choosing above, on either stick)
    }
    PROF?.e('input');
    const free = !convo && !busy && !memory && !notebook.isOpen && !xrUI?.book.open && !xr360?.active;   // (the headset's menu is modal too: Quest r5; the 360 prototype too)
    // point and jump (a headset, XR.moveMode 'jump'): the left stick pushed forward aims (a ring where the walk would get to),
    // let go and a blink takes you there. The stick then doesn't walk
    PROF?.b('jump');
    // where the walk itself gets to along d (its collision: walls, the shut door, the walk area, people), only tried: no call
    // back, no toast, no push-past clock while aiming (collideSim, 2026-11-30)
    const teleReach = (from, d, dist) => {
      const p = from.clone(); let got = 0;
      for (let i = 0; i < 40 && got < dist - 1e-3; i++) {
        const prev = p.clone(), step = Math.min(0.2, dist - got);
        p.addScaledVector(d, step); collideSim(p, prev);
        const mv = Math.hypot(p.x - prev.x, p.z - prev.z);
        if (mv < step * 0.6) break;   // blocked: stop where it was
        got += mv;
      }
      return got > 0.5 ? p : null;
    };
    const teleGo = (t) => { XR.blink(() => { player.pos.copy(t); camY = t.y; XR.place(player.pos, camY - PL.eye_m, XR.headYaw); XR.settle = 2; sound.footstep?.(surfaceAt(player.pos), 1, 0); }, 0.12, 0.2); };
    if (xrIn && XR.handTele) {
      // A HAND'S JUMP (hands-only play, 2026-11-30; note_by: claude): a pinch begun with nothing pointed at (no person, no
      // panel, no button: uiConfirm) shows the ring where the hand's ray would land; the pinch COMPLETED ('select') and then
      // let go jumps there in a blink. Let go without completing (tracking lost, the hand gone), the ray lost, a talk or
      // anything else taking over: called off, nothing moves
      const T = XR.handTele, mine = XR.ray && XR.ray.hand?.[0] === T.b[0];
      if ((xrIn.selected || []).includes(T.b)) T.sel = true;
      const rel = xrIn.released.includes(T.b);
      if (!free || XR.blinkQ || !mine || (!XR.held.has(T.b) && !rel)) { XR.handTele = null; XR.teleAim = null; xrUI.tele.clear(); XRD.hand.cancelled++; }
      else {
        XR.teleAim = xrUI.tele.aim(player.pos, XR.ray, XR.headYaw, teleReach);
        if (rel) {
          if (T.sel && XR.teleAim) { teleGo(XR.teleAim.clone()); XRD.hand.jumps++; } else XRD.hand.cancelled++;
          XR.handTele = null; XR.teleAim = null; xrUI.tele.clear();
        }
      }
      xrUI.tele.update(dt, (XR.teleAim?.y ?? player.pos.y) - PL.eye_m);
    } else if (xrIn && XR.moveMode === 'jump') {
      const aiming = free && !XR.blinkQ && XR.stick.y > 0.55;   // (the stick as read: its thresholds as before the rescale)
      if (aiming) XR.teleAim = xrUI.tele.aim(player.pos, XR.ray, XR.headYaw, teleReach);
      else if (XR.teleAim && XR.stick.y < 0.3) { const t = XR.teleAim.clone(); XR.teleAim = null; xrUI.tele.clear(); teleGo(t); }
      else if (!aiming && XR.stick.y < 0.3) { XR.teleAim = null; xrUI.tele.clear(); }
      xrUI.tele.update(dt, (XR.teleAim?.y ?? player.pos.y) - PL.eye_m);
      XR.move.x = 0; XR.move.y = 0;   // the stick aims, it doesn't walk
    }
    if (turn) {
      turn.t += dt;
      const k = Math.min(1, turn.t / turn.dur), s = k * k * (3 - 2 * k);
      player.yaw = turn.y0 + turn.dy * s; player.pitch = turn.p0 + turn.dp * s;
      if (turn.pos0) player.pos.lerpVectors(turn.pos0, turn.pos1, s);
      if (k >= 1) { turn.resolve(); turn = null; }
    }
    if (!free) { vel.set(0, 0, 0); moving = false; }   // a talk or a camera turn stops the walk outright
    PROF?.e('jump');
    keyWatchdog();
    PROF?.b('wildlife');
    wildlife?.update(dt, clock.elapsedTime, scare ? scare.group.position : player.pos, scare ? 1.0 : vel.length(), player.yaw);   // yaw: the chirps' stereo side
    for (const E of escorts.values()) escortStep(E, clock.elapsedTime);   // __test.wildlifeEscort (film captures only)
    PROF?.e('wildlife'); PROF?.b('walk');   // the stick's walk on the collision
    if (free) {
      const running = keys.has('Shift') || !!(xrIn && XR.holding('run'));   // a headset: either grip held (xr.js held actions)
      let fwd = (keys.has('w') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('s') || keys.has('ArrowDown') ? 1 : 0);
      let side = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      if (xrIn && (XR.move.x || XR.move.y)) { fwd = XR.move.y; side = XR.move.x; }   // the left stick, towards where the head faces
      player.yaw += ((keys.has('ArrowLeft') ? 1 : 0) - (keys.has('ArrowRight') ? 1 : 0)) * 1.8 * dt;
      const want = new THREE.Vector3();
      // the speed: the stick's strength (0-1 past its dead zone), a diagonal clamped to 1, not every push made full speed
      // (XR repair, 2026-11-29). Keys are 1 (or 1.41 on a diagonal, clamped): the desktop's speeds as before
      if (fwd || side) want.set(-Math.sin(player.yaw) * fwd + Math.cos(player.yaw) * side, 0, -Math.cos(player.yaw) * fwd - Math.sin(player.yaw) * side)
        .normalize().multiplyScalar(PL.walk_m_s * (running ? PL.run_multiplier : 1) * Math.min(1, Math.hypot(fwd, side)));
      // ease towards it: exponential, ~95 % in accel_s speeding up, decel_s slowing or stopping
      const tau = xrIn ? 0 : (want.lengthSq() >= vel.lengthSq() ? PL.accel_s : PL.decel_s) / 3;   // a headset: constant speed, no ease (comfort)
      vel.lerp(want, tau > 0 ? 1 - Math.exp(-dt / tau) : 1);
      if (!(fwd || side) && vel.lengthSq() < 0.0025) vel.set(0, 0, 0);
      if (vel.lengthSq() > 0) {
        const prev = player.pos.clone();
        player.pos.addScaledVector(vel, dt);
        inT('walk.col', () => collide(player.pos, XR?.headPrev || prev)); if (XR) XR.headPrev = null;   // (a headset: the head's step met here too; walk.col, walk.step: parts of walk)
        // what the collision left: a wall takes the speed into it (a slide along it keeps its own direction), so there's
        // no push building up against it. Never faster than before, and nothing kept from a move backwards: the
        // collider's own push-outs (a radius off walls, the walk area's edge) are not speed, or the player drifts on
        // with no key held (2026-11-20, the author: "walking lags and runs automatically")
        const dx = player.pos.x - prev.x, dz = player.pos.z - prev.z, moved = Math.hypot(dx, dz);
        if (dt > 0) {
          const sp = vel.length();
          if (dx * vel.x + dz * vel.z <= 0 || moved < 1e-6) vel.set(0, 0, 0);
          else vel.set(dx, 0, dz).multiplyScalar(Math.min(1 / dt, sp / moved));
        }
        // footsteps by distance: the first one soon after setting off, then one a stride (ui_style.yaml footsteps)
        if (!moving) { stepDist = 0.7 * PL.stride_m; moving = true; brushed = true; }   // (no brush before the first footstep: a standing start is silent)
        stepDist += moved;
        const stride = running ? PL.run_stride_m : PL.stride_m;
        if (stepDist >= stride) { stepDist -= stride; stepSide ^= 1; stepCount++; brushed = false; inT('walk.step', () => sound.footstep(surfaceAt(player.pos), 1, stepSide)); if (CARRY.length) carryStep(running); }
        // brushing through tall ground cover (brushAt, above; sound.js brush_*): one soft sound a stride, 0.55 of the way to
        // the next footfall (the leg's swing), only where the cover under the player is tall; it rides the stride, so
        // never when standing still. Running: the recipe's 1.15 x (opts.run)
        else if (!brushed && brushAt && stepDist >= 0.55 * stride) {
          brushed = true;
          const slot = gcover?.mesh.visible ? brushAt(player.pos.x, player.pos.z) : null;
          if (slot) { brushCount++; sound.play(slot, { run: running }); }
        }
      } else moving = false;
      // walked through the open door: the door's event (the time jump)
      // doors: opens_by_itself (scene file) opens it the moment its rule holds, and says where it is
      if (!door.open && era !== 'present' && door.cfg?.opens_by_itself && test(door.cfg.opens_if, S.id, store)) openDoor();
      // only a walk OUT through the doorway counts (2026-11-16, the author: walking past the banyan outside, in line with
      // the door, set it off: the old test was a half-plane, any distance out). The player must cross the door's plane
      // from inside to outside within the doorway (|lateral| < 1.2 m); coming back in through it disarms it again
      if (ENV && door.open) {
        const s = sideOfDoor(player.pos), lat = Math.abs(player.pos.clone().sub(doorAt).dot(doorL));
        if (door.lastSide !== undefined && lat < 1.2) {
          if (door.lastSide <= 0 && s > 0) door.outThrough = true;
          else if (door.lastSide > 0 && s <= 0) door.outThrough = false;
        }
        door.lastSide = s;
      }
      if (door.open && !door.passed && (ENV ? door.outThrough && sideOfDoor(player.pos) > 0.8 && Math.abs(player.pos.clone().sub(doorAt).dot(doorL)) < 2.5 : player.pos.z < WALL_Z - 0.8)) {
        door.passed = true;
        const ev = door.cfg?.event;
        if (ev?.time_shift && !store.has('game.present')) timeShift(ev.time_shift);
      }
    }
    if (xrIn) {   // the head's step not met by a walk this frame (no speed in the end), met now; then the dark for a head in a wall
      if (XR.headPrev) { collide(player.pos, XR.headPrev); XR.headPrev = null; }
      // (only once placed, with a pose, not while the rig settles after a placing; otherwise nothing held dark: XR startup repair)
      if (XR.placed && XR.poseOK && !(XR.settle > 0)) XR.blocked = THREE.MathUtils.clamp((Math.hypot(XR.head.x - player.pos.x, XR.head.z - player.pos.z) - 0.1) / 0.2, 0, 1);
      else if (!XR.placed) XR.blocked = 0;
      // the call back re-armed once well inside again (edgePush)
      if (XR.placed && !XRD.edge.armed && !convo) { const a = area(); if (!a || insideBy(a, player.pos.x, player.pos.z) >= EDGE_REARM_M) XRD.edge.armed = true; }
      // NEVER LEFT IN THE DARK (XR startup repair, 2026-11-30): a head held in a wall (or out past the walk area's edge) darkens
      // the view and it clears when the head comes back; held fully dark for 3 s (the player not knowing which way back), a
      // blink brings the view back to where the player stands, facing where they look. Counted on the readout
      const D = XRD.dark, nowD = performance.now();
      if (XR.placed && XR.blocked >= 0.95 && !XR.blinkQ) {
        if (!D.since) D.since = nowD;
        else if (nowD - D.since > 3000) {
          D.since = 0; D.recentred++;
          XR.blink(() => { XR.place(player.pos, (camY ?? player.pos.y) - PL.eye_m, XR.headYaw); XR.settle = 2; XR.blocked = 0; XRD.edge.push = 0; }, 0.05, 0.3);
          toast('Back where you stand');
        }
      } else D.since = 0;
    }
    PROF?.e('walk');
    if (door.open && door.angle < 1.75) { door.angle = Math.min(1.75, door.angle + dt * 1.6); doorPivot.rotation.y = door.angle; setLeaves(door.angle / 1.75); setExitGlow(door.angle / 1.75); }
    if (d8Glow) d8Glow.visible = era === '1982-12';
    indoorClock -= dt;
    goalTick(dt);
    nxTick(dt);   // ---- GUIDE (missions, 2026-11-27) ---- the line "Next: ...", the steps done
    cueTick(dt);   // ---- CUES (in-world guidance, 2026-11-28) ---- the large line, where the marks stand, the strip
    if (indoorClock <= 0) { indoorClock = 0.25; music.setIndoor(ENV && era === '1982-12' ? underRoof(player.pos) : false); music.roomGain = roomGainAt(player.pos); }   // no music inside (decision 10), in 1982 only: the present's music plays on under its roofs and beside the buildings (the author, 2026-12-10: "have the music play even when close to the building in present gardens ... only dim the volume inside 1982"; note_by: claude)
    const EF = sceneFile.entrance_film;
    // EF.at (2026-11-24): only the step in through that door (outside the rooms the frame before, inside now, within radius_m
    // of the marker), not walking in by another door, nor a load or a jump that starts inside; kept every frame, so a talk or
    // a card in between never leaves it stale. Without EF.at, anywhere in the rooms (the 2026-11-21 rule)
    const filmIn = !!EF && roomGainAt(player.pos) === 1, filmStep = filmIn && filmWasIn === false; filmWasIn = filmIn;
    const filmFrom = filmLastPos; filmLastPos = player.pos.clone();
    const filmAt = EF?.at && sceneFile.markers?.[EF.at];
    // (Quest r5, 2026-12-01; note_by: claude; the author: a jump through the front entrance landing further in did not start it)
    // the step in counts by the whole move this frame (from where the player was to where they are), passing within radius_m of
    // the marker: a walk is a short step as before, a jump through the door counts as walking through it
    const segNear = (a, b, m) => { const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz; const t = L2 ? Math.max(0, Math.min(1, ((m.x - a.x) * dx + (m.z - a.z) * dz) / L2)) : 0; return Math.hypot(a.x + dx * t - m.x, a.z + dz * t - m.z); };
    const filmHere = EF && (EF.at ? !!filmAt && filmStep && segNear(filmFrom || player.pos, player.pos, filmAt) < (EF.radius_m ?? 1.5) : filmIn);
    // the film waits until the start card's name and any arrival card are gone (2026-11-21: they sat over its first seconds)
    if (EF && !filmSeen && started && startEl.hidden && arrivalEl.hidden && !busy && !convo && !memory && !xr360?.active && era === (EF.epoch || era) && params.get('film') !== 'off'
        && !store.has(EF.flag || 'game.seen_entrance_film') && (params.get('film') === 'now' || filmHere)) {
      filmSeen = true; busy = true;
      music.duck((EF.duck_s ?? 11), { to: 0.04, back: 1.5 });
      // card_after_s (the author, 2026-11-24): the scene's name card goes up as the film fades out, for that many seconds
      (use360() ? play360Story(EF) : playFilm(EF)).then((ok) => { busy = false; if (ok) { store.set(EF.flag || 'game.seen_entrance_film'); if (EF.card_after_s && cardFor(era)) arrival(EF.card_after_s, { plain: EF.card_plain !== false }); } });
    }
    if (ENV) { sun.target.position.copy(player.pos); sun.position.copy(player.pos).addScaledVector(sunDir, 120); }
    PROF?.b('people');   // the characters: clips, routes, the acts, states, zones, overheard lines
    if (!window.__peopleFrozen) {   // (checks: __test.freezePeople, a same-pose picture A/B)
    PROF?.b('p.figs'); for (const f of Object.values(figures)) f.update(dt); PROF?.e('p.figs');   // (p.*: parts of 'people', 2026-12-07)
    PROF?.b('p.routes'); routes?.update(dt, figures); PROF?.e('p.routes');
    }   // after the clips: the routes move the bodies and lay their carrying poses over the clip
    plantPool?.(clock.elapsedTime);
    plantActor?.update(dt);
    handHoe?.(dt);
    crateActor?.update(dt);
    if (heldItems.length) heldTick(dt);
    walkTick();
    stateTick();
    if (walkJobs.length) walkPlanTick(XR?.presenting ? 2 : 4);   // (r35) the walk searches with no shipped plan, a slice a frame
    zoneTick();
    overheardTick();
    sceneSound?.update();
    PROF?.e('people');
    const captionProject = (p) => {   // the caption over a speaker: on screen, in view, fading out beyond ~3 m
      const v = p.clone().project(camera);
      const on = v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && canSee(p);
      const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
      let x = Math.min(w - 160, Math.max(160, (v.x + 1) / 2 * w)); const y = Math.max(90, (1 - v.y) / 2 * h);   // kept on screen
      // a caption that would sit on the key map moves to the map's left, at its own height (the author, 2026-11-25, group 4: "do all", from work/mockup/group4/)
      const km = kmEl || (kmEl = document.querySelector('.km-mini'));
      if (km && km.offsetParent) { const b = km.getBoundingClientRect(), c = renderer.domElement.getBoundingClientRect(), L = b.left - c.left;
        if (x + 160 > L - 12 && y > b.top - c.top - 40) x = Math.max(160, Math.min(x, L - 12 - 160)); }
      return { on, x, y, fade: Math.max(0.3, Math.min(0.92, (6 - flat(p)) / 3)) };
    };
    overheard.update(captionProject);
    // the eye eases over a step or kerb (~0.08 s) instead of jumping it in one frame; a change over 1 m (stairs between
    // floors, a jump, a load) snaps (2026-11-24 desktop review, the author: "go ahead with groups 1 and 2")
    if (camY === null || Math.abs(player.pos.y - camY) > 1) camY = player.pos.y;
    else camY += (player.pos.y - camY) * (1 - Math.exp(-dt / 0.08));
    if (!xrIn) { camera.position.set(player.pos.x, camY, player.pos.z); camera.rotation.set(player.pitch, player.yaw, 0); }   // a headset: the head is the camera
    PROF?.b('keymap');
    keymap?.update(player.pos, player.yaw, notebook.isOpen || !!memory, xrIn ? Math.max(xrUI.dock?.cfg.redraw_hz || 0, xrUI.wrist ? 5 : 0) || 5 : Infinity);   // VR map paint follows its visible 5 Hz consumer; pose/routes remain live
    PROF?.e('keymap');

    // what can be talked to / opened from here
    PROF?.b('target');   // what can be talked to, read or opened from here (the sight lines, the ray)
    current = null; promptEye = 0;
    if (free) {
      const look = new THREE.Vector2(-Math.sin(player.yaw), -Math.cos(player.yaw));
      let best = 9;
      // what you aim at, not what is nearest: the one nearest the screen's centre, distance breaking ties (review A3:
      // the farmer and the pond worker sit 1.2 m apart)
      // body (a person): { a: chest, b: the top of the head }. In a headset the ray takes them when it passes within 0.3 m of
      // that upper-body line (Quest performance pass, 2026-11-30: aimed at a point 0.38 m over the head, a ray on the chest or
      // the shoulders missed); the label stays at `at`
      const consider = (kind, id, at, range, label, body = null) => {
        const d = new THREE.Vector2(at.x - player.pos.x, at.z - player.pos.z);
        const dist = d.length();
        if (dist > range || dist < 0.01) return;
        if (xrIn && XR.ray) {   // a headset with a hand tracked: what the ray points at (within ~14 deg), not the view's centre
          let ang = at.clone().sub(XR.ray.o).angleTo(XR.ray.d);
          if (body) { const h = raySeg(XR.ray.o, XR.ray.d, body.a, body.b); if (h && h.dist <= 0.3) ang = Math.min(ang, Math.atan2(h.dist, Math.max(0.05, h.along)) * 0.5); }
          // or, close by (2026-11-27, the author: "tough to talk to people by pointing at their heads especially if in too close.
          // should just be able to click to talk when we are in proximity"): within 2.2 m and roughly ahead of the face, no aim
          const near = dist < 2.2 && d.clone().normalize().dot(look) > 0.35;
          if (ang > 0.25 && !near) return;
          const aim = ang <= 0.25 ? ang + dist * 0.02 : 0.2 + dist * 0.05;
          if (aim < best) { best = aim; current = { kind, id, at, label, aimed: ang <= 0.25 }; }   // (aimed: the ray on it, not only near)
          return;
        }
        if (d.normalize().dot(look) < 0.5) return;
        const p = at.clone().project(camera);
        if (p.z > 1 || Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) return;   // off screen: not a target (2026-11-24 desktop review, the author: "go ahead with groups 1 and 2")
        const aim = Math.hypot(p.x * camera.aspect, p.y) + dist * 0.05;
        if (aim < best) { best = aim; current = { kind, id, at, label, aimed: Math.hypot(p.x * camera.aspect, p.y) < 0.15 }; }   // (aimed: near the view's centre)
      };
      for (const [id, f] of Object.entries(figures)) {
        if (f.crowd || f.walk || !here(f) || flat(f.group.position) > PL.talk_range_m || !canSee(f.headPos)) continue;   // the crowd: never Talk
        // someone whose own line floats over their head can still be talked to: the label sits on their chest, under the
        // line (2026-11-24; was skipped until the line ended, so aiming at the pond worker during the bench exchange gave
        // "Talk · farmer", for ~9 s of its ~17)
        const speaking = f === ohSpeaker && overheard.playing && overheard.el.classList.contains('anchored');
        const hp = f.headPos;
        consider('talk', id, hp.clone().add(new THREE.Vector3(0, speaking ? -0.4 : 0.38, 0)), PL.talk_range_m, `Talk · ${cast[id]?.name?.en || id}`,
          xrIn ? { a: hp.clone().add(new THREE.Vector3(0, -0.55, 0)), b: hp.clone().add(new THREE.Vector3(0, 0.12, 0)) } : null);
      }
      for (const [key, r] of Object.entries(readDefs).sort((a, b) => b[1].lens - a[1].lens)) {   // lens reads first: on a shared marker they win
        if (r.epoch !== era || (r.lens && !lens) || (r.show && !test(r.show, S.id, store))) continue;
        const mk = r.mk, fol = r.follow && figures[r.follow];
        if (r.follow && (!fol || !fol.group.visible)) continue;
        const t = fol ? readFollowAt(fol) : sceneFile.targets?.[mk] || sceneFile.markers?.[mk];
        if (!t) continue;
        const at = new THREE.Vector3(t.x, t.y ?? 1.5, t.z), rng = r.range ?? (mk.startsWith('plaque_name') ? 6 : 2.6);
        // the distance first, then the sight line (Quest performance pass, 2026-11-30: every read in the scene was ray-tested
        // before consider() turned the far ones away; the answer is the same, the far ones cost nothing now)
        if (flat(at) <= rng && canSee(at)) consider('read', key, at, rng, r.labels.find(x => test(x.if, S.id, store))?.text || (r.lens ? 'Look closer' : 'Read'));
      }
      if (era === 'present' && !knocking) for (const c of eggClusters) {   // each egg cluster on the paddy's rice (scene knock:)
        if (store.has(c.flag) || store.has(KN.flag) || flat(c.at) > (KN.range_m || 2.2) || !canSee(c.at)) continue;   // (the distance first, as the reads)
        consider('knock', c.n, c.at, KN.range_m || 2.2, KN.label || 'Knock off');
      }
      if (!door.open && door.cfg && era !== 'present') consider('door', 'door_exit', ENV ? doorAt.clone().add(new THREE.Vector3(0, 2.1, 0)) : new THREE.Vector3(0, 2.35, WALL_Z), ENV ? 2.8 : 2.3, 'Open');
    }
    // AN EXIT OVER AN UNAIMED 1982 READ (r31, 2026-12-08, the author: "when a usable exit and a proximity-based 'Look closer · 1982'
    // read compete, the exit wins if I have not deliberately aimed at the read"; note_by: claude): with the headset's lens on by
    // default (r29) a vat or outline within reach of door_exit took the prompt from "Go on to Ho Sheung Heung" by nearness alone.
    // A way out offered here (a zone with a prompt and leave:, its own if: kept) now wins unless the ray (headset) or the view's
    // centre (desktop) is on the read. An aimed read, every other target, and each story condition are as before
    if (free && current?.kind === 'read' && current.id === 'ghost_1982' && !current.aimed && zonePromptHere()?.cfg?.leave) current = null;
    if (free && !current) {   // inside a zone with a prompt (the taxi, the way out): nothing nearer to aim at, so the zone's own words
      const z = zonePromptHere();   // ... shown a little ahead of the eye, wherever the player faces
      if (z) current = { kind: 'zone', id: z.name, at: camera.position.clone().add(new THREE.Vector3(-Math.sin(player.yaw), -0.35, -Math.cos(player.yaw)).multiplyScalar(2)), label: z.cfg.prompt };
    }
    if (current && performance.now() < quietUntil) current = null;   // just after a talk: no prompt yet (the lockout above)
    if (current) {
      const p = current.at.clone().project(camera);
      prompt.style.left = `${(p.x + 1) / 2 * stage.clientWidth}px`;
      prompt.style.top = `${(1 - p.y) / 2 * stage.clientHeight}px`;
      prompt.querySelector('span').textContent = current.label;
      const eye = current.kind === 'talk' && cast[current.id] && lensRecords(cast[current.id]).some(ids => !ids.some(i => store.has(recFlag(i))));
      promptEye = eye ? (lens ? 2 : 1) : 0;   // (the headset's label draws it: xr.js XRLabel)
      prompt.querySelector('.prompt-eye').hidden = !eye;
      prompt.classList.toggle('lens-ready', !!eye && lens);   // the eye opens while the lens is on
      prompt.hidden = false;
      const key = current.kind + current.id;
      if (key !== lastPrompt) sound.play('talk_prompt');
      lastPrompt = key;
    } else { prompt.hidden = true; if (performance.now() >= quietUntil) lastPrompt = null; }
    PROF?.e('target'); PROF?.b('xrui');   // the headset's panels, the notebook, the confirm key (a talk's start among it)
    if (xrIn) {   // the headset's text: the text box's mirror (else the latest toast), the prompt at its target, the comfort sphere
      const tb = readTextBox(textbox) || readActPrompt(stage);
      const ts = !tb && [...stage.querySelectorAll('.toast:not(.hide)')].pop();
      const way = xrUI.look.update(camera, dt);
      const bookOn = xrUI.book.open;   // the notebook open: its sheet alone in front (the panel and the step's line wait)
      // while loading (a session entered early, or granted on a navigation): the loading state on the panel; play begins by itself
      const ldg = !started && LD.stalled && !LS.failed ? { name: 'Loading has stopped', en: `Waiting at: ${LD.stalled.at}${LD.stalled.item ? ' (' + LD.stalled.item + ')' : ''}`, note: 'Pull the trigger to retry (your progress is kept)' }
        : !started ? { name: LS.failed ? 'Could not load' : 'Loading', en: LS.failed ? (startEl.querySelector('.ld-fail')?.textContent || 'The scene could not load.')
        : `${startEl.querySelector('.ld-phase')?.textContent || 'Loading'}${startEl.querySelector('.ld-detail')?.textContent ? ' · ' + startEl.querySelector('.ld-detail').textContent : ''}`,
        note: LS.failed ? 'Take the headset off to retry' : LS.done ? 'Starting…' : 'The game starts by itself when it is ready' } : null;
      // the ending's card (its two buttons are the page's): on the panel, its choices pointed at and taken by the trigger (uiConfirm)
      const endXR = endingAt === 'card' && !endingEl.hidden ? { name: endingEl.querySelector('.end-title')?.textContent || 'The end',
        en: endingEl.querySelector('.end-sub span')?.textContent || '', choices: [...endingEl.querySelectorAll('.end-actions button')].map((b) => b.querySelector('span')?.textContent || b.textContent), sel: XR.endSel ?? -1 } : null;
      xrUI.panel.set(ldg || endXR || standInXR() || (bookOn ? null : tb ? (way ? { ...tb, note: way } : tb) : XR.help ? { ...helpCard(), buttonOn: !!XR.helpBtnOn } : ts ? { en: ts.textContent.trim() } : way ? { en: way } : null));
      xrUI.panel.update(camera, dt);
      xrUI.label.set(current && !convo ? current.label : null, current?.at, camera, promptEye);
      // the box's picture over the panel; the overheard lines over their speakers (or low in front, the speaker out of view);
      // the scene's name card (VR presentation pass, 2026-11-29)
      xrUI.picture.set(tb?.image || null); xrUI.picture.update(camera, dt);
      for (const [ov, cap] of [[overheard, xrUI.caption], [guide, xrUI.guideCap]]) {
        const oh = readOverheard(ov), at = oh && ov.at ? ov.at() : null, pr = at ? captionProject(at) : null, over = !!pr?.on;
        cap.set(oh ? (over ? { ...oh.item, name: '' } : oh.item) : null, oh?.out);
        cap.update(camera, dt, over ? at : null, over ? Math.max(ov.minFade || 0, pr.fade) : 1);
      }
      xrUI.card.set(readArrival(arrivalEl)); xrUI.card.update(camera, dt);
      // where to go (2026-11-29): the step said on its panel while the desktop's line would be up; the key map on the left
      // wrist, with the step and this place's count under it (raise the hand and look at it)
      xrUI.objective.set(tb || XR.help || XR.wristOn || bookOn ? null : cueXR()); xrUI.objective.update(camera, dt);   // (the wrist up: it says the step, and the panel stood behind it)
      if (xrUI.wrist) {
        const v = missions?.view(), ln = nxOn() && !memory ? nxHud?.line : null;
        XR.wristOn = xrUI.wrist.update(camera, dt, xrUI.hands, memory ? null : { map: keymap?.cv, place: keymap?.place || v?.title?.en || '',
          line: ln && !ln.quiet ? ln.en : ln?.en || '', count: v?.total ? `Done here: ${v.done} of ${v.total}` : '', ink: cueCol.ink });
      }
      // A FILM ON THE PAGE: on the screen in the world, and only it (with the readout and the hands) drawn meanwhile
      {
        // (2026-12-01, the author's headset test: the prototype link played the flat entrance film at the door and the 360 hall,
        // only in the menu, went unseen) with ?film360=1 the 360 hall opens by itself once per page, as soon as the player is
        // placed and the controls card has gone, nothing else up; the menu row stays for going back to it
        // (v2, 2026-12-01) the preview link's whole point: it opens once the headset has placed the player (a valid head pose,
        // the scene loaded), whatever else is up (it was held back by the controls card, the start and the story's own films,
        // and in the author's r7 recording never opened). Once per session; the menu row opens it again
        if (xr360 && P360ok() && XR.auto360 !== XR.sessions && XR.placed && XR.presenting && LS.done && !memory) { XR.auto360 = XR.sessions; open360('link'); }
        const fv = params.get('xrfilm') === '0' ? null : XRFilm.find(stage);
        const box = fv?.closest('.mem, .film, .ending') || fv;
        // the page's INTENT, not its CSS transition's progress (Quest r4, 2026-11-30; note_by: claude): a headset's page is not
        // drawn, and an opacity transition there may never advance (the entrance film's screen stayed at 0: the author's grey-blue
        // view). The inline opacity the film code sets, the memory picture's on / off, the ending's on / card; xr.js XRFilm eases
        // its own fade toward it in real time
        const fade = fv ? filmTarget(fv, box) : 0;
        const lines = fv ? [...stage.querySelectorAll('.mem-line.on')].map((d) => ({ zh: d.querySelector('.mem-line-zh')?.textContent || '', en: d.querySelector('.mem-line-en')?.textContent || '' })) : [];
        filmLayers(!!(xrUI.film.update(camera, fv, xr360?.active ? 0 : fade, lines) | !!xr360?.update(camera, dt)));   // (| : both updated every frame)
      }
      // the film's card (loading, failed, refused): its buttons under the ray (xr.js XRFilm.hit; its blank parts take nothing)
      const h360 = xr360?.active ? xr360.hit(xrUI.hands.ray) : null;   // (the 360 prototype's card)
      if (xr360?.active) { if (h360?.id && h360.id !== xr360.hover) xrUI.hands.pulse('aim', 0.1, 10); xr360.setHover(h360?.id); }
      const fh = xrUI.film.card.mesh.visible ? xrUI.film.hit(xrUI.hands.ray) : null;
      if (fh?.id && fh.id !== xrUI.film.hover) xrUI.hands.pulse('aim', 0.1, 10);
      xrUI.film.setHover(fh?.id);
      const fadeNow = XR.stepFade(dt), darkNow = Math.max(XR.blocked || 0, fadeNow);
      xrUI.comfort.update(camera, vel.lengthSq() > 0.01, darkNow, dt, true);
      // what darkens the view now (the readout): the head held in a wall / out of the area, a blink, the moving vignette
      const op = Math.max(darkNow, xrUI.comfort.v * 0.5);   // (the vignette darkens only the edges: counted at half)
      XRD.dark.opacity = +op.toFixed(2); XRD.dark.max = Math.max(XRD.dark.max, op);
      XRD.dark.cause = op < 0.05 ? '' : XR.blocked >= fadeNow && XR.blocked > 0.05 ? 'head held (wall / edge)' : fadeNow > 0.05 ? `blink ${XR.blinkQ ? 'phase ' + XR.blinkQ.phase : 'opening'}` : 'vignette';
      // the ray: on the panel it picks a choice (the trigger then says it); else it ends at what it points at
      xrUI.book.update(camera, dt, { tabStep: XR.bookTab || 0, scroll: XR.bookScroll || 0, dt }, xrUI.hands.ray);
      XR.profState = bookOn ? `notebook ${xrUI.book.tabs[xrUI.book.tab]?.id || ''}` : tb ? (tb.act ? 'hand step' : `talk ${textbox.state}`) : vel.lengthSq() > 0.01 ? 'walking' : '';   // (the readout says what was up)
      const bh = bookOn && xrUI.book.hit(xrUI.hands.ray);
      if (bookOn) { const hk = bh ? (bh.tab != null ? 't' + bh.tab : bh.b ? 'b' + bh.b.t : '') : ''; if (hk && hk !== XR.bookHover) xrUI.hands.pulse('aim', 0.1, 10); XR.bookHover = hk; }
      const ph = !bookOn && xrUI.hands.ray && xrUI.panel.hit(xrUI.hands.ray);
      // the ray picks the choice under it, unless the stick moved the choice since and the ray has not been moved on purpose
      // (turned 4 deg from where it was then, or another hand's ray): a ray resting on option 1 never takes back option 2
      // (moved on purpose: turned more than 4 deg from where it was when the stick took over, at any moment since, onto a row
      // or not; then it picks whatever row it is on, the one it started on included)
      if (textbox.state === 'choosing' && XR.choiceBy === 'stick' && !XR.chRep) {
        const r = xrUI.hands.ray, C = XR.choiceRay;
        if (r && (!C || r.hand !== C.hand || r.d.angleTo(C.d) > rad(4))) { XR.choiceBy = 'ray'; XRD.choice.rayBack++; }
      }
      if (ph && ph.row >= 0 && textbox.state === 'choosing' && XR.choiceBy !== 'stick' && ph.row !== textbox.sel) { textbox._highlight(ph.row); xrUI.hands.pulse('aim', 0.1, 10); }
      // the small map and the hand's buttons (XRDock, 2026-11-30): full while exploring; only Lens and Back while someone talks,
      // a text is up or a hand step runs; away while the controls card, the notebook, a film or a blink is up
      const dockMode = !xrUI.dock || !XR.placed || XR.help || bookOn || memory || XR.blinkQ || xr360?.active ? null : convo || textbox.isOpen || acting() ? 'talk' : busy ? null : 'full';
      // (Quest r3: placed and drawn first, then tested where it is now; a button takes the trigger only when focused: XRDock.focus)
      let dh = null;
      if (xrUI.dock) {
        const v = missions?.view(), ln = nxOn() && !memory ? nxHud?.line : null, was = xrUI.dock.hover;
        xrUI.dock.update(camera, dt, dockMode, { map: keymap?.cv, mapVersion: keymap?.drawn || null, place: keymap?.place || v?.title?.en || '',
          line: ln?.en || '', count: v?.total ? `Done here: ${v.done} of ${v.total}` : '', ink: cueCol.ink, lens: !!lens, placeN: XR.placeN || 0, hasBook: store.has('game.has_notebook') });
        dh = dockMode && !ph ? xrUI.dock.focus(xrUI.hands.ray) : (xrUI.dock.focus(null), null);
        if (dh?.id && dh.id !== was) xrUI.hands.pulse('aim', 0.1, 10);
      }
      if (endingAt === 'card' || standInAt) XR.endSel = ph && ph.row >= 0 ? ph.row : -1;
      if (XR.help) { const on = !!ph?.button; if (on !== !!XR.helpBtnOn) { XR.helpBtnOn = on; if (on) xrUI.hands.pulse('aim', 0.1, 10); } }
      // (a hand's ray ends on the person only when it points at them: a pinch then talks; else it is free for a jump, Quest r4)
      const hRay = xrUI.hands.ray, handAway = !!(current && hRay && XR.kinds?.[hRay.hand?.[0]] === 'hand' && hRay.d.angleTo(current.at.clone().sub(hRay.o)) > rad(Math.max(10, Math.atan2(0.45, current.at.distanceTo(hRay.o)) * 180 / Math.PI)));
      xrUI.hands.draw(h360 ? h360.point : fh ? fh.point : bh ? bh.point : ph ? ph.point : dh ? dh.point : current && !convo && !handAway ? current.at : null);
      // THE INTERFACE TAKES THE CONFIRM FIRST (2026-11-30; note_by: claude): the controls card's Continue, the notebook (a tab, a
      // place, its buttons: it owns the confirm while open), the small map and its buttons, and a hand's pinch with nothing
      // pointed at (a jump). What one of them takes is not also sent on as the confirm key (no line moved on, nothing behind
      // it acted on); its release is swallowed too. Otherwise the key goes on as before (talk, read, the choice under the ray)
      const uiConfirm = (b) => {
        const ray = xrUI.hands.ray;
        if (xr360?.active) return '360: ' + (xr360.press(h360?.id) ?? 'nothing pointed at');   // (it owns the confirm while open; a press already acted on at its selectstart is not acted on again, whatever the card shows now)
        if (fh) {   // the film's card: Retry, Play, Skip / Continue (filmTrouble; else the film's own skip, else B's Escape)
          const v = xrUI.film.video, X = v?.xrStatus;
          if (fh.id === 'retry') X?.retry?.();
          else if (fh.id === 'play') (X?.play || (() => v?.play()?.catch(() => {})))();
          else if (X?.skip) X.skip();
          else if (memory?.skip) memory.skip();
          else { sendKey('keydown', { code: 'Escape', key: 'Escape' }); sendKey('keyup', { code: 'Escape', key: 'Escape' }); }
          return 'film: ' + fh.id;
        }
        if (XR.help && ph?.button) { XR.help = false; XR.helpUntil = 0; return 'card: Continue'; }
        if (endingAt === 'card' && ph && ph.row >= 0) { const B = endingEl.querySelectorAll('.end-actions button')[ph.row]; B?.click(); return 'ending: ' + (B?.className.replace('end-', '') || ph.row); }
        if (standInAt && ph && ph.row >= 0) { standInBack(); return 'stand-in: back'; }   // (its one row; B and a press elsewhere go back too: the key handler)
        if (xrUI.book.open) {
          const r = xrUI.book.click(ray);
          if (r === 'exitvr') return 'notebook: Exit VR (' + xrExitVR() + ')';   // (r33)
          if (r === 'close') { if (xrUI.book.menuOnly) xrUI.book.hide(); else notebook.close(); return 'notebook: Close'; }
          return r ? 'notebook: ' + (xrUI.book.state().hover || 'acted') : 'notebook: nothing pointed at';
        }
        if (dh?.id) {
          if (dh.id === 'map') { const i = notebook.tabs.findIndex((t) => t.id === 'map'); if (!notebook.open(i >= 0 ? i : 0)) toast('No notebook yet.'); }
          else if (dh.id === 'book') menuToggle();   // (the notebook, or the menu before it: Quest r5)
          else if (dh.id === 'lens') setLensOn(!lens);
          else if (dh.id === 'back') { sendKey('keydown', { code: 'Escape', key: 'Escape' }); sendKey('keyup', { code: 'Escape', key: 'Escape' }); }
          return 'dock: ' + dh.id;
        }
        // a HAND talks only to the one its ray is on (Quest r4, 2026-11-30; the author: hands only, beside the grandmother every
        // pinch to jump away became a talk with her). Near someone the controller's trigger still talks by nearness; a hand
        // pointed elsewhere aims a jump
        const handOff = current && ray && (() => { const to = current.at.clone().sub(ray.o); return ray.d.angleTo(to) > rad(Math.max(10, Math.atan2(0.45, to.length()) * 180 / Math.PI)); })();
        if (XR.kinds?.[b[0]] === 'hand' && ray && ray.hand?.[0] === b[0] && free && (!current || handOff) && !textbox.isOpen && !acting() && !XR.blinkQ) { XR.handTele = { b, sel: false }; return current ? 'hand: aiming a jump (not pointed at ' + (current.label || 'them') + ')' : 'hand: aiming a jump'; }
        return null;
      };
      for (const [t, k, b] of XR.confirmQ || []) {   // the confirm key now: on this frame's target and choice
        if (t === 'keydown') {
          PROF?.act(`confirm ${b}`);
          const ui = uiConfirm(b);
          if (ui) { (XR.swallow ||= new Set()).add(b); XRD.note(ui); XRD.hand.ui++; XRD.hand.last = ui; xrUI.hands.pulse('aim', 0.3, 30); continue; }
          XRD.cf.sent++;
        } else if (XR.swallow?.has(b)) { XR.swallow.delete(b); continue; }
        sendKey(t, k);
      }
      XR.confirmQ = null;
      // vibration: a light tick when the ray finds something new; while a hand step is held, a rumble as its bar fills,
      // and a firm pulse when a step is done
      const aimId = current && !convo ? `${current.kind}:${current.id}` : null;
      if (aimId && aimId !== XR.aimId) xrUI.hands.pulse('aim', 0.12, 12);
      XR.aimId = aimId;
      if (tb?.act) {
        const done = (tb.dots || []).filter(Boolean).length, now = performance.now();
        if (XR.actDone != null && done > XR.actDone) xrUI.hands.pulse('aim', 0.8, 90);
        else if (tb.bar != null && tb.bar > (XR.actBar ?? 0) + 1e-3 && now - (XR.actPulse || 0) > 90) { xrUI.hands.pulse('aim', 0.15 + 0.35 * tb.bar, 30); XR.actPulse = now; }
        XR.actDone = done; XR.actBar = tb.bar ?? 0;
      } else { XR.actDone = null; XR.actBar = 0; }
      if (!params.has('xrfull') && params.get('xranimals') !== '0') xrUI.cull.updateAnimals(camera, wildlife?.group, +(params.get('xranimalfar') || 14));   // the small animals: near and ahead only
      // in a talk the owner and the one speaking stay drawn wherever they are; the others by the usual rule (in view, near).
      // Was every person within 8 m in a talk: in the waiting hall ~230 more draws for as long as the talk lasted (2026-11-30)
      // PEOPLE BEHIND WALLS (Quest rendering pass, 2026-11-30; note_by: claude): from the verandahs the people in the hall,
      // behind its walls, were 328 of ~820 draws (1.19 M triangles) in the emulated headset. Tested only among those the cull
      // below would draw (in view, within 24 m, not within 2.5 m): one ray a test, from the eye along the collision to one of
      // five points of the person in turn (head, chest, legs, 0.45 m either side of the chest, across the line of sight), at
      // most two tests a frame, those hidden first. Hidden only when all five points in a row were blocked; shown the moment
      // one is clear (the side points show them a little before they come out from behind a wall's edge). A ray passes
      // through what can be seen through (glass, a window, a see-through or cut-out material), so nobody vanishes behind a
      // window or an open door. (The first version's three long rays a person, everyone, cost 1.3-3 ms a frame on the Mac,
      // more than it saved.) OFF unless ?xrocc=1: measured in the emulated headset (2026-11-30, the fixed views) this version
      // still cost 0.7-1.7 ms a frame on the verandahs to save ~90 draws (~0.5 ms of the Mac's submission); on the Quest the
      // draws cost more (~32 us each in the author's summary) but so do the rays, so it is for a headset A/B, not on by default
      // (Quest r5, 2026-12-01; note_by: claude) ON BY DEFAULT now (?xrocc=0: off, to compare): on r4's collider (triangle bounds,
      // a fine grid) its rays cost 0.10-0.14 ms a frame at the approach's slow poses (was 0.7-1.7) and it saves 78-94 draws there
      // (render 3.95 -> 2.85 ms at the entrance, the frame's work never worse at the six poses measured, the emulated headset).
      // Four tests a frame (was two): people hidden sooner at a low frame rate
      PROF?.b('occl');
      if (XR.occOn === undefined) XR.occOn = params.get('xrocc') !== '0'; if (XR.occCache === undefined) XR.occCache = params.get('xrocccache') !== '0';
      if (!params.has('xrfull') && XR.occOn && walker?.col) {
        const O = XR.occ ||= { i: 0, rays: 0, hidden: 0, tested: 0 }, eye = camera.position;
        const seeThrough = (m) => { const mt = [].concat(m?.material)[0]; return (!!mt && (mt.transparent || mt.opacity < 1 || mt.alphaTest > 0)) || /glass|window|pane|grille|louv|lattice|screen/i.test(m?.name || ''); };
        const clear = (to) => {
          const d = to.clone().sub(eye); let L = d.length(); if (L < 0.5) return true; d.divideScalar(L); const o = eye.clone();
          for (let k = 0; k < 3; k++) { const h = walker.col.raycast(o, d, L - 0.25); O.rays++; if (!h) return true; if (h.late) O.lateHit = true; if (!seeThrough(h.mesh)) return false; o.addScaledVector(d, h.t + 0.05); L -= h.t + 0.05; if (L < 0.3) return true; }
          return false;
        };
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0; fwd.normalize();
        const cos72 = Math.cos(THREE.MathUtils.degToRad(72)), v = new THREE.Vector3();
        const cand = [];
        for (const f of Object.values(figures)) {
          const g = f.group; if (!g.visible) continue;
          v.setFromMatrixPosition(g.matrixWorld).sub(eye); v.y = 0; const d = v.length();
          if (d < 2.5 || d > 24 || v.dot(fwd) <= cos72 * d) { g.userData.xrOcc = false; g.userData.xrOccN = 0; continue; }   // drawn anyway, or culled anyway
          cand.push(g);
        }
        const hid = cand.filter((g) => g.userData.xrOcc), rest = cand.filter((g) => !g.userData.xrOcc);
        const order = [...hid.map((g, k, A) => A[(k + O.i) % A.length]), ...rest.map((g, k, A) => A[(k + O.i) % A.length])];
        let done = 0;
        for (const g of order.slice(0, +(params.get('xrocctests') || 4))) {
          const p = new THREE.Vector3().setFromMatrixPosition(g.matrixWorld), n = g.userData.xrOccN || 0, side = new THREE.Vector3(p.z - eye.z, 0, eye.x - p.x).normalize();
          const pts = [[0, 1.6], [0, 1.1], [0, 0.4], [0.45, 1.1], [-0.45, 1.1]], [sx, h] = pts[n % 5];
          const to = p.clone().addScaledVector(side, sx).setY(p.y + h);
          // (r37, 2026-12-10; note_by: claude) THE TEST'S ANSWER REUSED while nothing it depends on has changed: the same point
          // of the same person, the eye and the person each within 2 cm of where the rays were cast, the same collision (the
          // collider's own edit count), the same scene state or layer and the same session (XR.occEpoch). A blocked answer is
          // reused for at most 0.5 s and never when a late solid blocked it (those switch with the scene), so whatever these
          // keys miss can hide a person no longer than that; a clear answer only ever shows. ?xrocccache=0: every test cast
          const C = g.userData.xrOccC ||= [], c = C[n % 5], now = performance.now(), ep = `${XR.occEpoch || 0}|${walker.col.ver || 0}`;
          let ok;
          if (XR.occCache !== false && c && c.ep === ep && (c.ok || now - c.t < 500) && c.eye.distanceToSquared(eye) < 4e-4 && c.p.distanceToSquared(p) < 4e-4) { ok = c.ok; O.reused = (O.reused || 0) + 1; }
          else { O.lateHit = false; ok = clear(to); C[n % 5] = O.lateHit && !ok ? null : { ok, ep, t: now, eye: eye.clone(), p: p.clone() }; }
          if (ok) { g.userData.xrOcc = false; g.userData.xrOccN = 0; }
          else { g.userData.xrOccN = n + 1; if (g.userData.xrOccN >= 5) g.userData.xrOcc = true; }
          done++;
        }
        O.i++; O.hidden = cand.filter((g) => g.userData.xrOcc).length; O.tested = done; O.cand = cand.length;
      }
      PROF?.e('occl');
      if (!params.has('xrfull')) xrUI.cull.update(camera, Object.values(figures).map((f) => f.group), (g) => !!convo && (g === figures[convo.owner]?.group || g === talkSpeaker),
        undefined, undefined, (g) => !!g.userData.xrOcc);
      visualAnimation.reconcile(Object.values(figures), {
        epoch: era,
        xr: !!XR?.presenting,
        talkingId: convo?.owner || null,
        dt,
      });
      if (!params.has('xrfull') && params.get('xrprops') !== '0') { if (!xrUI.cull.small && ENV) console.info('xr: small pieces culled by distance', xrUI.cull.props(ENV.scene, +(params.get('xrpropr') || 0.75))); xrUI.cull.updateProps(camera, +(params.get('xrpropfar') || 18)); }
    }
    PROF?.e('xrui'); PROF?.b('guide');
    guideTick(free, captionProject);
    for (const w of wps) {
      const m = sceneFile.markers?.[w.marker];
      const show = m && free && (!w.epoch || w.epoch === era) && !(w.until && store.has(w.until)) && !underRoof(player.pos);
      w.el.hidden = !show;
      if (!show) continue;
      const at = new THREE.Vector3(m.x, (m.y ?? 0) + (w.height_m ?? 3.4), m.z);
      const v = at.clone().applyMatrix4(camera.matrixWorldInverse);
      let x, y;
      if (v.z < 0) { const p = at.clone().project(camera); x = p.x; y = p.y; } else { x = v.x >= 0 ? 1 : -1; y = -0.6; }   // behind: to the side
      const edge = Math.abs(x) > 0.9 || Math.abs(y) > 0.85;
      x = THREE.MathUtils.clamp(x, -0.9, 0.9); y = THREE.MathUtils.clamp(y, -0.85, 0.85);
      w.el.classList.toggle('edge', edge);
      w.el.style.left = `${(x + 1) / 2 * stage.clientWidth}px`;
      w.el.style.top = `${(1 - y) / 2 * stage.clientHeight}px`;
      w.el.querySelector('small').textContent = `${Math.round(flat(at))} m`;
    }
    PROF?.e('guide'); PROF?.b('atmo');   // ground cover, the atmosphere, the people's light and shadows, the mist
    PROF?.b('a.cover'); if (gcover) gcover.update(camera, dt); PROF?.e('a.cover');   // (a.*: parts of 'atmo', counted in it too)
    PROF?.b('a.update'); if (atmo) atmo.update(dt, camera.position); PROF?.e('a.update');
    ghosts?.update(dt, camera.position); ghostTick(dt);
    // the background's level: the lens hushes it to 30 %, a text box on screen lowers it by 30 % (the author, 2026-11-24: "lets do groups 3")
    const duckWant = lens && !LENS_LIVE ? 0.3 : textbox.isOpen ? 0.7 : 1;   // (r29: no hush under the headset's live lens)
    if (duckWant !== duckNow) { duckNow = duckWant; if (duckWant < 1) music.duck(1e6, { to: duckWant }); else music.duck(0, { to: 1, back: 0.9 }); }
    // each person's sun and sky by where they stand, not where the camera is (atmosphere.js lightPerson, 2026-11-24)
    PROF?.b('a.people');
    if (atmo && xrIn) {   // a headset: only the people drawn, a quarter of them each frame (their light eases anyway)
      XR.plN = (XR.plN || 0) + 1; let i = 0;
      for (const f of Object.values(figures)) if (f.group.visible && f.group.userData.xrLayer !== 7 && (i++ + XR.plN) % 4 === 0) atmo.lightPerson(f.group, dt);   // (dt: their roof read ~1 a second, not 5)
    } else if (atmo) for (const f of Object.values(figures)) if (f.group.visible) atmo.lightPerson(f.group, dt);
    if (dogs && !dogs.inViewSet) {   // a dog that starts a crossing does it out of sight (dog.js, 2026-11-26)
      dogs.inViewSet = true; const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), v3 = new THREE.Vector3();
      dogs.inView = (p) => { camera.updateMatrixWorld(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); fr.setFromProjectionMatrix(pm); v3.set(p.x, p.y + 0.4, p.z); return v3.distanceTo(camera.position) < 45 && fr.containsPoint(v3); };
    }
    if (dogs) {   // the dogs: their agents on the player's feet, then lit where they stand (as the people)
      PROF?.b('a.dogs');   // (2026-12-07: the dogs' own update and light, counted inside a.people and atmo)
      dogs.update(dt, clock.elapsedTime, new THREE.Vector3(player.pos.x, player.pos.y - PL.eye_m, player.pos.z));
      PROF?.b('d.light');
      if (atmo) for (const g of dogs.groups) if (g.visible) atmo.lightPerson(g, dt);
      PROF?.e('d.light');
      PROF?.e('a.dogs');
    }
    // their shadows and contact on the baked ground, which is unlit (atmosphere.js peopleShadows, 2026-11-24); not with the
    // headset's lighter drawing, whose ground doesn't read them
    PROF?.b('a.shadows');
    if (atmo && !(xrIn && XR.lite)) pplStats = atmo.peopleShadows([...Object.values(figures).map((f) => f.group), ...(dogs?.groups || []), ...(edgeStops && !edgeStops.off ? edgeStops.groups : [])], camera.position, walker?.col);
    PROF?.e('a.shadows'); PROF?.e('a.people');
    PROF?.b('a.room'); if (atmo && (roomLightT -= dt) < 0) { roomLightT = 0.5; roomLight(); } PROF?.e('a.room');
    mist?.update(dt, { indoor: atmo?.indoor ?? 0, fogOn: !!scene.fog });
    PROF?.e('atmo'); PROF?.updated(dt);
    {   // the record fades in with the lens (~0.4 s) and out without it; a film lowers it
      RECORD.k += ((lens && !memory && !LENS_LIVE ? 1 : 0) - RECORD.k) * (1 - Math.exp(-dt / 0.15));   // (r29: the colour as it is under the headset's live lens)
      if (atmo) atmo.setLens(RECORD.k, RECORD.near, RECORD.far);
    }
    if (xrIn) {   // the rig follows the walker (and a snap turn), then one plain pass: no composer in a headset
      XR.end(player.pos, camY - PL.eye_m, xrUI.book.open || xr360?.active ? 0 : xrIn.turn);   // (no snap turn under the 360 preview: it would turn the panorama)
      PROF?.b('render');   // the CPU's submission of the frame (not the GPU's drawing)
      renderer.render(scene, camera);
      PROF?.e('render'); PROF?.rendered(renderer.info.render);
      XR.lastCalls = renderer.info.render.calls; XR.lastTris = renderer.info.render.triangles;   // (the last full frame's: read by the tests)

    } else if (XR?.afterExit && (XR.exitFrames++ % 4)) { /* (r37) after Exit VR on a headset page: the picture every 4th frame */ }
    else { PROF?.b('render'); if (atmo && !fx.active) atmo.render(); else fx.render(scene, camera, dt); PROF?.e('render'); PROF?.rendered(renderer.info.render); }
    if (ghosts?.overlay && !xrIn) {   // the ghosts in colour over the record's grey, behind walls hidden (the scene pass's depth)
      const W = renderer.domElement.width, H = renderer.domElement.height, post = atmo?.quality && !fx.active;
      ghosts.renderOverlay(renderer, camera, post ? atmo.sceneDepth : null, W, H, 0, 0, -1);
    }
    PROF?.b('cues');
    cueRender(dt);   // ---- CUES (in-world guidance, 2026-11-28) ---- the marks, over the finished frame
    PROF?.e('cues');
    if (!XR) requestAnimationFrame(safeTick);   // ?xr: the renderer's loop calls it (a headset session has its own frames)
  };
  const safeTick = () => { if (leavingPage) return; if (!XR && PROF) { PROF.enter(); renderer.info.reset(); }
    try { FRAMEQ.frame(); } catch (e) { console.error('prep:', e); }   // loading steps waiting for a frame: met by this loop, whichever it is
    try { tick(); } catch (e) {
    PROF?.error(e, 'tick');
    console.error('tick failed:', e.stack || e);
    if (!XR) requestAnimationFrame(safeTick);
    else if (XR.presenting) {   // a headset: the frame still drawn (a stale one flickers), and never left dark by a tick that failed
      try { XR.finishBlink(); XR.fade = 0; XR.blocked = 0; xrUI.comfort.mat.uniforms.uB.value = 0; } catch (e2) { /* */ }   // (XR startup repair, 2026-11-30)
      try { renderer.render(scene, camera); } catch (e2) { /* */ } }
  } if (!XR) PROF?.done(); };
  // the frame is timed from here, before XR.flush: the page's queued callbacks (the route search's slices among them) run there
  // before the tick (xrprof.js). The readout is updated here too, so it keeps showing when the tick fails
  if (XR) renderer.setAnimationLoop((t) => {
    if (PROF) { PROF.enter(); renderer.info.reset(); PROF.b('flush'); PROF.setPhase(!LS.done || !started ? 'loading' : filmLayersOn ? 'film' : 'play'); }
    XR.flush(t);
    if (PROF) PROF.e('flush');
    safeTick();
    if (PROF) {
      const nbm = XR.nbMark && performance.now() - XR.nbMark.t < 1500 ? XR.nbMark : (XR.nbMark = null);
      // (r37, 2026-12-10; note_by: claude) the readout's own update is part of the frame's work now (section "hud"): it ran after
      // PROF.done, so its time was in no section and not in the work figure. It shows the frames already closed, as before
      if (XR.presenting && xrUI.hud) { PROF.b('hud'); try { const s = renderer.xr.getSession(); XR.rate = s?.frameRate || null; if (XR.rate) PROF?.rate(Math.round(XR.rate), 'read');
        xrUI.hud.update(camera, PROF, { ident: xrIdent(), rate: XR.rate ? Math.round(XR.rate) : null, flags: PROF_FLAGS, state: XR.profState || '', fb: xrFbLine(), status: xrStatus }); } catch (e) { PROF.error(e, 'hud'); } finally { PROF.e('hud'); } }
      PROF.done(); PROF.tag(!started ? `loading: ${LD.stage}` : nbm ? `${nbm.note}${nbm.k ? ' +' + nbm.k : ''} · ${XR.profState || ''}` : XR.profState || ''); if (nbm) nbm.k++;   // (an opening's frames say so)
    }
  }); else { ldSub('The first tick of the game loop (desktop)'); safeTick(); }   // (r27 boundary: the first desktop tick draws a frame)
  // the loading screen stays until a frame of the finished scene has been drawn (shaders compiled, the first render done)
  LS.phase('Preparing the first frame');
  // (2026-12-07; note_by: claude) THE FIRST FRAME'S PREPARATION, STEP BY STEP: each step's time (LD.firstFrame, and the boot
  // record's times['first frame']), and the record's stage and item name the step while it runs, so a load that stops here
  // says in which step. A measurement only: nothing in the preparation changes
  const FF = LD.firstFrame = { steps: [], total_ms: 0 }, ffAll = performance.now(); let ffK = null, ffT0 = ffAll;
  const ff = (phase, item) => { const t = performance.now(); if (ffK) FF.steps.push([ffK, Math.round(t - ffT0)]); ffK = item; ffT0 = t;
    if (item) { BOOT.stage(phase || BOOT.cur.stage, item); console.info('stage:', `${phase || BOOT.cur.stage} / ${item}`, Math.round(t)); } };
  ff('Preparing the first frame', 'people: models and room light');
  // the people first (2026-11-24, group 3): their models finish loading, and the room-light pass gives the indoor ones their
  // room's probe, before anything is compiled. Both used to happen in the first second of play: a model's first draw and
  // the probe's envMap (needsUpdate) each recompiled the character's shaders, the two 200-330 ms frames 0.5 s apart
  // deferred people (scene file deferred_cast): kept back only when the entrance film is going to hide their loading, i.e. this
  // page is in the film's era, the film has not been seen, it is not switched off, and the player does not start inside the
  // rooms. Otherwise (a returning player, ?film=off, ?at= inside, a jump) they load here, under the loading screen, as before
  const EFd = sceneFile.entrance_film;
  deferOn = !XR && Object.values(figures).some((f) => f.pending) && !!EFd && era === (EFd.epoch || era) && params.get('film') !== 'off'   // (a headset page: the people load under the loading screen, as before the films came to it)
    && !store.has(EFd.flag || 'game.seen_entrance_film') && roomGainAt(player.pos) !== 1;
  if (!deferOn && Object.values(figures).some((f) => f.pending)) { LS.phase('Meeting the people'); await startDeferred(); }
  await Promise.race([Promise.all(Object.values(figures).map((f) => f.loading).filter(Boolean)).catch(() => {}), new Promise((r) => setTimeout(r, 20000))]);
  // the textures the scene's materials use now (the pre-upload's set; the headset's comparison before and after xrLite)
  const sceneTextures = (withUserData = false) => { const texs = new Set();
    const add = (v) => { if (v?.isTexture) texs.add(v); else if (Array.isArray(v)) v.forEach(add); };
    scene.traverse((o) => { for (const m of [].concat(o.material || [])) { if (!m) continue;
      for (const v of Object.values(m)) add(v);
      if (m.uniforms) for (const u of Object.values(m.uniforms)) add(u?.value);
      if (withUserData && m.userData) for (const v of Object.values(m.userData)) add(v); } });
    if (scene.environment) add(scene.environment);
    if (withUserData && scene.background?.isTexture) add(scene.background);
    return texs; };
  // (r26, 2026-12-08; note_by: claude; the author's Quest r24: Shek Tsai Leng's headset page stopped in this preparation at the
  // texture upload 735/762, cause NOT known. Measured on the emulator (tools/xr_tex_census.py, allocations the page asks for, not
  // the Quest's own memory): at that point ~2735 MB of GPU textures (estimated) AND ~2428 MB of decoded image copies were held at
  // once, the peak of both; 1982, which loads on the Quest, peaks at ~1505 + 991 MB. 772 MB of those GPU textures (the sun
  // lightmaps, the desktop surfaces' detail maps) were uploaded only to be replaced a step later by xrLite's headset materials,
  // and their decoded copies were never let go, as texlife releases only what has been uploaded, and only after the first frame)
  // THE HEADSET'S MATERIALS FIRST, ON HEADSET PAGES: xrLite and the building merge now run here, BEFORE the uploads, so only what
  // the headset draws is uploaded, compiled and warmed up; the decoded copies of what only the replaced materials used are
  // released at once (texlife releaseUnused: an image any other texture still uses is kept); and during the uploads each decoded
  // copy is released as soon as it is on the GPU (texlife releaseUploaded after every slice), not after the first frame. The
  // headset view, its geometry, bake and lighting are the same materials as before (xrLite is unchanged and was already
  // permanent on these pages: its restore() is never called). ?xrorder=old: the r25 order (desktop materials uploaded, warmed
  // up, then replaced), for comparison; ?xrfull: the desktop drawing, as before
  const xrEarly = !!XR && !params.has('xrfull') && params.get('xrorder') !== 'old';
  // (r30, 2026-12-08; the outside performance candidate, extended; note_by: claude) the headset's owner-local batches, after the
  // building merge: sceneFile.xr_merge.owned_meshes (the taxi and the van; the bake groups a state shows or hides; the baked edge
  // stops es_*), each joined only within its owner and added under it, so the owner's own motion, show / hide and state still
  // take it. Runtime only; the originals stay for collision, interaction and state code. ?xrvehiclemerge=0: none of these
  const mergeXRScene = () => {
    const config0 = sceneFile.xr_merge;
    // (r35) ?xrcell=<m>: another cell size for the static surfaces, to compare (the scene file's cell_m otherwise)
    const config = params.get('xrcell') ? { ...config0, cell_m: +params.get('xrcell') } : config0;
    const base0 = xrMerge(ENV.scene, config);
    // (r35, 2026-12-09; note_by: claude; the author's Quest r34 by the lane: ~1,070 draws there, ~150 of them the hero plants'
    // bark and leaves, one draw per material per plant per eye) xr_merge.plants: the hero plants (and the impostor cards) joined across plants by material
    // and cell (xrMerge pattern_key). Their wind sway is per vertex (its sway attribute and world position), so the joined plants
    // move as before; the headset draws no shadow maps (xrLite). A plant any line of the scene file names (a state's hide: the ten
    // potted plants of the emptied lane), any mesh a state's cut box reaches (b_potplants' cards) and anything transparent is never joined. ?xrheromerge=0: as r34
    let base = base0;
    if (config.plants?.meshes?.length && params.get('xrheromerge') !== '0') {
      const named = new Set(); const walk = (v) => { if (typeof v === 'string') { if (!/\s/.test(v)) named.add(v); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
      walk(sceneFile);
      // (r35 release, with the play-fix line) and every node a state hides or shows as the game computed it (STATES[*].hideAll /
      // showAll: the scene file's, the bake's light states', and the glb's own state_only marks), and any node marked state_only
      for (const D of Object.values(STATES)) for (const n of [...(D.hideAll || []), ...(D.showAll || [])]) named.add(n);
      ENV.scene.traverse((o) => { if (o.userData?.state_only) named.add(o); });
      // and every mesh a state's cut box would reach (cutBox's own tests: node, material, box), so its cut still shows
      ENV.scene.updateMatrixWorld(true);
      for (const C of [].concat(sceneFile.cut_boxes || []).filter((c) => c?.state)) {
        const bb = cutBoxBounds(C); if (!bb) continue;
        ENV.scene.traverse((o) => { if (!o.isMesh || !o.geometry?.attributes?.position) return;
          if (C.material && ![].concat(o.material).some((m) => m?.name?.includes(C.material))) return;
          if (C.node) { let a = o; while (a && a.name !== C.node) a = a.parent; if (!a) return; }
          const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
          if (g.boundingBox.clone().applyMatrix4(o.matrixWorld).intersectsBox(bb)) named.add(o); });
      }
      let H = null;
      try { H = xrMerge(ENV.scene, { meshes: config.plants.meshes, cell_m: +(params.get('xrherocell') || config.plants.cell_m || 24), pattern_key: true, exclude: named }); }
      catch (e) { base0.restore(); throw e; }
      base = { before: base0.before + H.before, after: base0.after + H.after, joined: base0.joined + H.joined, made: base0.made + H.made,
        groups: base0.groups + H.groups, skipped: { ...base0.skipped, plants: H.skipped }, sizes_m: [...base0.sizes_m, ...H.sizes_m],
        plants: { before: H.before, after: H.after, joined: H.joined }, restore() { H.restore(); base0.restore(); } };
    }
    if (!config?.owned_meshes?.length || params.get('xrvehiclemerge') === '0') return base;
    let owned;
    // (r30) ?xrstatemerge=0: only the vehicles (the first r30 step), to compare the state groups' and edge stops' batches
    const ownedList = params.get('xrstatemerge') === '0' ? config.owned_meshes.filter((n) => /^veh_/.test(n)) : config.owned_meshes;
    try { owned = xrMerge(ENV.scene, { meshes: ownedList, cell_m: config.cell_m ?? 12, owner_local: true }); }
    catch (e) { base.restore(); throw e; }
    return { before: base.before + owned.before, after: base.after + owned.after,
      joined: base.joined + owned.joined, made: base.made + owned.made, groups: base.groups + owned.groups,
      skipped: { buildings: base.skipped, owners: owned.skipped }, sizes_m: [...base.sizes_m, ...owned.sizes_m],
      owners: { before: owned.before, after: owned.after, joined: owned.joined }, plants: base.plants,
      restore() { owned.restore(); base.restore(); } };
  };
  const xrPrepare = () => {
    LS.phase('Preparing the headset view');
    ff('Preparing the headset view', 'headset materials (xrLite)');
    XR.lite = xrLite(scene, renderer); console.info('xr lite:', JSON.stringify(XR.lite.counts));
    // the scene file's static building surfaces joined where their headset materials draw alike (xr.js xrMerge; 2026-11-30)
    // what the merge DID, for the readout and the summary (2026-12-04; note_by: claude): applied (meshes before -> after), disabled
    // (?xrmerge=0), none (no xr_merge in this scene), or failed (an exception, or nothing joined), not only what the link asked
    XR.mergeStatus = !sceneFile.xr_merge ? 'none in this scene' : params.get('xrmerge') === '0' ? 'disabled (xrmerge=0)' : !ENV ? 'failed: no scene model' : null;
    ff(null, 'building merge (xrMerge)');
    if (ENV && sceneFile.xr_merge && params.get('xrmerge') !== '0') {
      try { XR.merge = mergeXRScene(); console.info('xr merge:', JSON.stringify({ ...XR.merge, restore: undefined }));
        XR.mergeStatus = XR.merge.joined ? `applied (${XR.merge.before} -> ${XR.merge.after} meshes)` : 'failed: nothing joined';
        // (r32 candidate) the joined originals' vertex buffers off the GPU (never drawn again); ?xrmergegeo=0 keeps them
        if (XR.merge.joined && params.get('xrmergegeo') !== '0') { XR.merge.geometry = freeMergedGeometry(ENV.scene); console.info('xr merge geometry:', JSON.stringify(XR.merge.geometry)); } }
      catch (e) { console.warn('xr merge:', e); XR.mergeStatus = `failed: ${String(e.message || e).slice(0, 60)}`; }
    }
  };
  XR && (XR.prep = { order: xrEarly ? 'headset materials first (r27)' : params.has('xrfull') ? 'desktop drawing (xrfull)' : 'r25 order (xrorder=old)' });
  if (xrEarly) {
    const before = sceneTextures();
    xrPrepare();
    // what only the replaced desktop materials held (their maps and their userData's, e.g. the sun lightmap userData.sunMap, which
    // the tree-shading pass "Sending the scene to the graphics card" had already drawn, i.e. uploaded), and no material in the
    // scene now holds (its maps, uniforms or userData): its GPU copy deleted (texture.dispose) and its decoded copy released
    const after = sceneTextures(true), old = new Set();
    const addOld = (v) => { if (v?.isTexture) old.add(v); else if (Array.isArray(v)) v.forEach(addOld); };
    for (const m of XR.lite.replaced?.() || []) { for (const v of Object.values(m)) addOld(v); if (m.userData) for (const v of Object.values(m.userData)) addOld(v); }
    const unused = new Set([...old, ...before].filter((t) => !after.has(t) && !t.isRenderTargetTexture && !t.userData?.keepSource));
    let gpuFreed = 0; for (const t of unused) { if (renderer.properties.get(t).__webglTexture !== undefined) gpuFreed++; t.dispose(); }
    const R = TEXLIFE ? releaseUnused(unused) : { released: 0, MiB: 0 };
    const R2 = TEXLIFE ? releaseUploaded(renderer) : { released: 0, MiB: 0 };   // and what the earlier passes uploaded: its decoded copy goes now
    Object.assign(XR.prep, { textures_before: before.size, textures_after: after.size, not_drawn: unused.size, gpu_deleted: gpuFreed, decoded_released: R.released, decoded_released_MiB: R.MiB, decoded_released_uploaded: R2.released, decoded_released_uploaded_MiB: R2.MiB });
    console.info('xr prep:', JSON.stringify(XR.prep)); BOOT.set('xrprep', XR.prep);
    LS.phase('Preparing the first frame');
  }
  // every texture of the scene onto the GPU now, under the loading screen, not the first time each comes into view: those
  // uploads were the stalls in the first seconds of play, turning round (the desktop review, 2026-11-24: 47-126 ms frames,
  // one of 319 ms). The decoded copies are then released by texlife as before. ?preupload=0 to compare
  ff(null, 'textures to the GPU');
  if (params.get('preupload') !== '0' && renderer.initTexture) {
    const t0 = performance.now(), texs = sceneTextures();
    const relEach = xrEarly && TEXLIFE;   // (r26: on headset pages each decoded copy goes as soon as it is uploaded)
    let relN = 0, relMiB = 0; const rel = () => { if (!relEach) return; try { const r = releaseUploaded(renderer); relN += r.released; relMiB += r.MiB; } catch (e) { console.warn('texlife:', e); } };
    // (r23 candidate, 2026-12-07; note_by: claude; the emulator at the Quest's CPU: this loop was one block of the page, 1.5 s on this Mac,
    // the longest of the load; on the author's Quest r22 the page stopped answering for > 200 s at about this point, cause NOT known)
    // THE SAME UPLOADS, IN SLICES: the page answers every ~8 ms, the record counts them (item "textures to the GPU k/n", console
    // 'stage:'), and any single upload over 250 ms is named with its size (LD.slowTex, console 'slow texture'). Nothing else
    // changes: the same textures, the same order, the same calls. ?preupload=block: one block, as r22
    let n = 0, k = 0, ts = performance.now(); const slow = LD.slowTex = [], sliced = params.get('preupload') !== 'block';
    for (const t of texs) {
      k++;
      if (sliced && performance.now() - ts > 8) { rel(); ff(null, `textures to the GPU ${k}/${texs.size}`); await ldYield(); ts = performance.now(); }
      const u0 = performance.now();
      try { if (t.image || t.isRenderTargetTexture) { renderer.initTexture(t); n++; } } catch (e) { /* an image still loading: uploaded when drawn */ }
      const um = performance.now() - u0;
      if (um > 250) { const im = t.image; slow.push([t.name || t.uuid.slice(0, 8), im?.width || 0, im?.height || 0, Math.round(um)]); console.warn('slow texture:', JSON.stringify(slow[slow.length - 1])); }
    }
    rel(); if (relEach) { Object.assign(XR.prep, { uploaded: n, decoded_released_during: relN, decoded_released_during_MiB: +relMiB.toFixed(1) }); BOOT.set('xrprep', XR.prep); }
    if (sliced) ff(null, 'textures to the GPU: done');
    console.info(`preupload: ${n} of ${texs.size} textures to the GPU in ${(performance.now() - t0).toFixed(0)} ms${slow.length ? `, ${slow.length} over 250 ms` : ''}${relEach ? `, ${relN} decoded copies released meanwhile (${relMiB.toFixed(0)} MiB)` : ''}`);
  }
  // (r32 candidate, 2026-12-09; note_by: claude) the headset's texture-array merge (xrarray.js): the scene file's xr_array.meshes
  // (the plant and tree cards, the plain baked buildings) whose materials differ only by their picture joined into a few meshes,
  // each picture a layer of a GPU texture array copied from the picture just uploaded. After the uploads (every picture is on
  // the GPU), before the shaders compile. ?xrarray=0 leaves it out
  // (r34, 2026-12-09; note_by: claude; the author's Quest r32: "black textures in both populated and emptied Shek Tsai Leng", right on
  // the desktop and in the Mac emulator) OFF BY DEFAULT: the headset draws the ordinary textures again (r31's path; the owner-local
  // batches, the freed geometry, the dogs, the glass and the people's atlas stay). ?xrarray=1 asks for it, with its copy checked on
  // the device before anything is replaced (xrarray.js verify; ?xrarrayverify=0 without): a chunk that fails keeps its textures
  if (xrEarly && ENV && sceneFile.xr_array && ['1', 'keep'].includes(params.get('xrarray'))) {
    ff(null, 'texture arrays');
    if (params.get('xrarraydebug') === '1') {   // (a check only) any draw whose material holds a picture whose source the merge deleted
        const del = (xrArrayMerge.deleted ||= new Set()), rbd = renderer.renderBufferDirect;
        renderer.renderBufferDirect = function (cam, sc, geo, mat, obj) {
          if (mat) for (const [k, v] of Object.entries(mat)) if (v?.isTexture && del.has(v.source?.uuid ?? v.uuid)) { const L = (window.__arrDbg ||= []); if (L.length < 60) L.push([obj.name, obj.parent?.name, mat.name, mat.type, k, obj.layers.mask, cam.layers.mask, String(BOOT.cur?.stage || '') + '|' + String(BOOT.cur?.item || '')]); }
          return rbd.apply(this, arguments); };
      }
    try { const XA = sceneFile.xr_array, opt = { users: scene, max_mb: XA.max_mb ?? 64, keep: params.get('xrarray') === 'keep', yieldFn: async (what) => { ff(null, what); await ldYield(); } };
      // the root batches (xr_array.meshes) and the owner-local ones (xr_array.owned_meshes: joined under each owner, a state's bake
      // group, a vehicle, an edge stop, as r30's batches) planned together: a picture both use is copied once. ?xrarraygeo=0 keeps
      // the joined originals' vertex buffers on the GPU
      const passes = [{ meshes: XA.meshes || [] }];
      if (XA.owned_meshes?.length && params.get('xrarrayowned') !== '0') passes.push({ meshes: XA.owned_meshes, owner_local: true });
      XR.array = await xrArrayMerge(ENV.scene, renderer, { ...opt, passes, free_geometry: params.get('xrarraygeo') !== '0', verify: params.get('xrarrayverify') !== '0' });
      if (XR.array.verify) { const V = XR.array.verify, F = V.first_fail;
        XR.log.add('xr-array', `${XR.array.arrays_n} arrays made, ${V.checked} checked, ${V.failed} failed${F ? ` (first: ${F.array} ${F.fmt} errors ${JSON.stringify(F.err)} fb ${JSON.stringify(F.fb)} px ${JSON.stringify(F.px[0])})` : ''}`); }
      console.info('xr array:', JSON.stringify({ ...XR.array, restore: undefined })); BOOT.set('xrarray', { ...XR.array, restore: undefined, arrays: undefined }); }
    catch (e) { console.warn('xr array:', e); XR.array = { error: String(e.message || e) }; }
  }
  // (r32 candidate, 2026-12-09; note_by: claude) THE HEADSET'S GLASS IN ONE PASS: three draws a transparent double-sided material
  // twice (its back faces, then its front), so every pane cost two draws an eye (19 meshes at Shek Tsai Leng: the vehicles'
  // windows, the facades' and edge stops' panes, ~38 draws a frame). A glass material (its name: glass, pane, frosted) is one
  // colour at one opacity, not writing depth: its layers blend alike in either order, so one pass draws the same picture.
  // Characters, nets and cards keep two passes. ?xrglass2=1: as before
  if (xrEarly && params.get('xrglass2') !== '1') {
    let n = 0; const seen = new Set();
    scene.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) {
      if (!m || seen.has(m) || !m.transparent || m.side !== THREE.DoubleSide || m.forceSinglePass || m.depthWrite) continue;
      if (!/glass|pane|frosted/i.test(`${m.name} ${o.name}`) || /^ch-/.test(o.name)) continue;
      seen.add(m); m.forceSinglePass = true; n++; } });
    if (XR) XR.glassOnePass = n;
  }
  // (r35, 2026-12-09; note_by: claude) the headset page, a scene whose later state brings fog (the emptied Shek Tsai Leng's
  // states.b.light.fog): the fog held far away from the start (atmosphere.holdFog), before any shader is compiled, so the state's
  // fog changes no shader (the r34 Quest run: a 1.3 s render after the emptying's swap, 19-30 programs linked in that frame,
  // emulated). The same picture. ?xrfoghold=0: as r34 (fog null until the state)
  if (XR && atmo && !scene.fog && Object.values(sceneFile.states || {}).some((D) => D.light?.fog) && params.get('xrfoghold') !== '0') {
    if (atmo.holdFog()) XR.fogHeld = true;
  }
  ff(null, 'shaders compiled (compileAsync)');
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compileAsync:', e); }
  // and the whole frame drawn once in six directions round the start, still under the loading screen: the passes and
  // views compileAsync doesn't reach (shadow maps, the post chain, what is behind the first view) compile here, not in the
  // first turn of play (2026-11-24: 196-313 ms frames in the first second, on a cold shader cache). ?warm=0 to compare
  const warmUp = (tag) => {
    const t0 = performance.now();
    for (let k = 0; k < 6; k++) {
      camera.position.copy(player.pos); camera.rotation.set(-0.05, player.yaw + k * Math.PI / 3, 0); camera.updateMatrixWorld();
      try { if (atmo && !fx.active) atmo.render(); else renderer.render(scene, camera); } catch (e) { console.warn('warm-up:', e); break; }
    }
    camera.rotation.set(player.pitch, player.yaw, 0);
    console.info(`warm-up (${tag}): six directions drawn in ${(performance.now() - t0).toFixed(0)} ms`);
  };
  if (params.get('warm') !== '0') {
    ff(null, 'warm-up: six directions');
    warmUp('scene');
    ff(null, 'room probes, room light, shaders again');
    // then the room probes (atmosphere.captureProbes ran ~20 frames into play) and the people's room light from them,
    // with the shaders that light needs compiled and drawn once more: their recompiles were the two 200-330 ms frames
    // 0.5 s apart in the first second. After the first full draw: captured before it, the probes came out dark
    if (atmo && !atmo.probesDone) try { atmo.captureProbes(player.pos.clone()); } catch (e) { console.warn('probes:', e); }
    if (atmo) try { roomLight(); } catch (e) { console.warn('roomLight:', e); }
    try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compileAsync:', e); }
    ff(null, 'warm-up: room light');
    warmUp('room light');
  }
  // ?xr: the headset's lighter drawing (xr.js xrLite: plain baked surfaces, no sun shadow map) from the start, under the
  // loading screen, and every shader of it compiled here, not the first time each comes into view in the headset (the
  // author, 2026-11-27: 3 fps walking into the building, where the rooms' surfaces first appear; a Quest compiles slowly).
  // Not at the Enter VR button: a session must be asked for soon after the click. ?xrfull keeps the desktop's drawing
  if (XR && !params.has('xrfull')) {
    if (!xrEarly) xrPrepare();   // (?xrorder=old: here, after the desktop's uploads and warm-up, as r25)
    else { LS.phase('Preparing the headset view'); ff('Preparing the headset view', 'headset shaders compiled and drawn'); }
    if (!xrEarly) ff(null, 'headset shaders compiled and drawn');
    const t0 = performance.now();
    try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { console.warn('xr compile:', e); }
    try { renderer.render(scene, camera); } catch (e) { /* */ }
    console.info('xr compile:', Math.round(performance.now() - t0), 'ms');
    // (r35; note_by: claude) and the 360 film's four shaders, under the loading, not on the frame it opens (film360.js warm): after the
    // fog hold, against this scene, as three keys a program on the scene's fog too (a fog-less stand-in scene made other keys)
    if (xr360 && params.get('film360warm') !== '0') xr360.warm(camera).then((ms) => { XR.film360Warm = { ms, error: xr360._warm?.error || null }; console.info('xr 360: shaders compiled ahead', ms, 'ms'); });
  }
  // a frame of the finished scene drawn: two of the loop's frames (FRAMEQ: whichever loop draws; was the window's
  // requestAnimationFrame twice, which a headset session entered meanwhile could strand: Quest loading repair, 2026-11-30)
  LS.phase('Drawing the first frame');
  ff('Drawing the first frame', 'two frames of the loop');
  await FRAMEQ.nextFrame('first frame'); await FRAMEQ.nextFrame('first frame drawn');
  ff(null, null); FF.total_ms = Math.round(performance.now() - ffAll);
  BOOT.time('first frame', FF.total_ms, { steps: FF.steps });
  console.info('first frame prepared:', JSON.stringify(FF));
  // decoded image copies released once their textures are on the GPU (game/src/texlife.js); a context loss reloads here
  if (TEXLIFE) startReleasing(renderer);
  // hero trees cast runtime shadows only where a runtime receiver can be in them (graphics pass 2026-11-21; scene file
  // atmosphere.hero_shadows: select). Baked surfaces never receive the runtime shadow map (their shade is in the bake), so
  // a hero tree's shadow pass only matters for lit meshes: the people, their props, live-lit plants. Conservative:
  // receivers = every lit receiveShadow mesh's world box (3x3x3 samples) + every walker's whole route (0.5 m steps, a
  // 0.9 m x 1.9 m body box); suns = the scene's, the bake's and every era's; a tree box grown 1 m for sway. A tree keeps
  // casting if any sample's ray toward any sun meets it. Positions, geometry and baked light untouched.
  if (atmo?.surfaceOn && sceneFile.atmosphere?.hero_shadows === 'select') heroShadowLog = selectHeroShadows();
  // foliage inside the buildings (atmosphere.setFoliageClip; 2026-11-25): the key map's plan of the welfare centre (the Main
  // Block's rooms, the Bungalow, the latrine, the long block; not the open walkway), each under its ceiling (the rooms' probe
  // heights: Main Block 19.2, Bungalow 18.7; the latrine and long block 18.5, inferred). Key map metres -> three: x - 50, y - 70
  let fclipLog = null;
  if (atmo && /^sc-lhtwc/.test(S.id || '')) {
    try {
      const R = await (await fetch(new URL('../assets/keymap/rooms_1982.json', import.meta.url))).json();
      const T = (poly) => poly.map(([x, y]) => [x - 50, y - 70]);
      const TOP = { Bungalow: 18.7, Latrine: 18.5 };
      // each site building as its convex hull (2026-11-29, the author: the tree "still shows through the wall in the soy
      // sauce crate room", desktop and VR): the key map's Bungalow outline had its court mirrored onto the east wing
      // (x 270.6-274.3, z 1088-1094, three), where the model has the garage (the crate room), roofed; inside that notch the
      // eye counted as outdoors (uFCam 0), so the turning cards kept the centre depth and drew over the room's walls. The
      // outline is corrected (tools/keymap/rooms_from_spec.py: the court on the west, as HIA Fig 15 and sheet FP2619); the
      // hull stays so that an outline's notch can never again open a hole in a roofed room. The setFoliageClip roof test (a
      // ray up from the floor) keeps the unroofed court out, so the hull only adds roofed cells. ?fhull=0: the outlines as drawn
      const hull = (P) => {   // monotone chain, [x, z] pairs
        if (params.get('fhull') === '0' || P.length < 4) return P;
        const s = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const lo = [], up = [];
        for (const p of s) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
        for (const p of s.reverse()) { while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
        return lo.slice(0, -1).concat(up.slice(0, -1));
      };
      const fps = [...R.rooms.map((r) => ({ poly: T(r.poly), top: 19.2 })),
        ...R.buildings.filter((b) => b.kind === 'site' && b.label !== 'Walkway').map((b) => ({ poly: hull(T(b.poly)), top: TOP[b.label] ?? 18.5 }))];
      fclipLog = atmo.setFoliageClip(fps); console.info('foliage clip:', JSON.stringify(fclipLog));
    } catch (e) { problems.warn(`foliage clip: ${e.message || e}`); }
  } else if (atmo && /^sc-stl/.test(S.id || '') && sceneFile.atmosphere?.foliage_clip) {
    // Shek Tsai Leng (2026-11-29, the author: leaves "still shouldnt go inside walls"; note_by: claude): the key map's building
    // outlines (stl_plan.json buildings: the scene's own roofs, key-map metres -> three: x - 50, y - 70), shrunk by `shrink` m
    // (they include the eaves), each cell's ceiling read from the collider. Scene file atmosphere.foliage_clip; ?fclip=0 off
    try {
      const FC = sceneFile.atmosphere.foliage_clip;
      const P = await (await fetch(new URL('../assets/keymap/stl_plan.json', import.meta.url))).json();
      const fps = (P.buildings || []).map((rings) => ({ poly: rings[0].map(([x, y]) => [x - 50, y - 70]) }));
      ldMark(LD.stage, 'foliage clip (ceilings from the collision)'); const fc0 = performance.now();   // (r23: marked and timed)
      fclipLog = atmo.setFoliageClip(fps, FC.px ?? 0.1, 0, -(FC.shrink ?? 0.5), { base: FC.base ?? 5, range: FC.range ?? 15, ceiling: 'collider' });
      BOOT.time('foliage clip', Math.round(performance.now() - fc0));
      console.info('foliage clip:', JSON.stringify(fclipLog));
    } catch (e) { problems.warn(`foliage clip: ${e.message || e}`); }
  }
  // (2026-12-07) the automatic reload after a context loss, limited (bootlog.js autoReloadAllowed: not a third within 10 minutes,
  // not again from a load that came from one and has not reached play); refused, the page says so and offers a reload by hand.
  // Progress (flags.js's per-tab store) is kept either way
  // (r21, 2026-12-07; the author's Quest: after Exit VR the page went back to the loading screen, the session's summary lost) A
  // CONTEXT LOSS IN VR OR JUST AFTER LEAVING IT DOES NOT RELOAD BY ITSELF: the session's summary stays readable (it is page text,
  // not drawn by the lost context) and a small banner under it offers the reload by hand. Whether the Quest loses its context at
  // Exit VR is NOT known: the record's event sequence (xr-end, ctx-lost, summary-shown, a reload asked for) will say
  const XR_EXIT_HOLD_MS = 30000;
  let softBlock = false;
  const reloadAllowed = () => {
    softBlock = false;
    if (XR?.presenting) { softBlock = true; return { ok: false, why: 'the context was lost in VR: the session ends; its summary is kept' }; }
    if (XR && XR.owner.state !== 'idle') { softBlock = true; return { ok: false, why: XR.owner.state === 'starting' ? 'the context was lost while a VR session was starting: it is called off; the log is kept' : 'the context was lost in VR: the session is ended; its summary is kept' }; }
    const xe = BOOT.cur.ev.filter((e) => e[0] === 'xr-end').pop();
    if (xe && Date.now() - BOOT.cur.t0 - xe[1] < XR_EXIT_HOLD_MS) { softBlock = true; return { ok: false, why: `the context was lost ${((Date.now() - BOOT.cur.t0 - xe[1]) / 1000).toFixed(1)} s after leaving VR: the summary is kept` }; }
    return BOOT.autoReloadAllowed();
  };
  const reloadBlocked = (why) => {
    BOOT.set('blocked', why); BOOT.event('reload-held', why.slice(0, 90));
    if (softBlock) {   // a banner, the summary left readable above it
      const el = document.createElement('div'); el.id = 'gp-ctx-banner';
      Object.assign(el.style, { position: 'fixed', left: '12px', right: '12px', bottom: '12px', zIndex: 90, background: 'rgba(40,24,16,0.92)', color: '#ffe6d2', font: '14px/1.45 system-ui, sans-serif', padding: '10px 14px', borderRadius: '8px' });
      el.innerHTML = `<b>The game's graphics context was lost</b> (${why.replace(/</g, '&lt;')}). The page was not reloaded, so the summary stays readable. Your progress is kept. <button type="button" style="margin-left:10px;font-size:14px;padding:5px 14px">Reload the scene</button>`;
      el.querySelector('button').onclick = () => { BOOT.end('app-reload', 'Reload by hand after a context loss at or after VR'); location.reload(); };
      document.body.appendChild(el); return;
    }
    const el = document.createElement('div');
    Object.assign(el.style, { position: 'fixed', inset: '0', zIndex: 90, display: 'grid', placeItems: 'center', background: 'rgba(10,12,10,0.88)', color: '#eef2ea', font: '16px/1.5 system-ui, sans-serif', textAlign: 'center', padding: '24px' });
    el.innerHTML = `<div><div style="font-size:20px;margin-bottom:8px">The game's graphics context was lost again.</div><div style="opacity:.8;max-width:560px">Not reloading automatically (${why}): this guards against repeated interrupted loads. Your progress is kept. Close other tabs or apps, then reload.</div><div style="opacity:.6;font-size:13px;margin-top:8px">${BOOT.lines(2).join('<br>').replace(/</g, '&lt;').replace(/&lt;br>/g, '<br>')}</div><button type="button" style="margin-top:16px;font-size:16px;padding:8px 18px">Reload</button></div>`;
    el.querySelector('button').onclick = () => { BOOT.end('app-reload', 'Reload by hand after a refused automatic reload'); location.reload(); };
    document.body.appendChild(el);
  };
  installContextReload(renderer.domElement, () => [player.pos.x, player.pos.y, player.pos.z, player.yaw, player.pitch], () => leavingPage,
    { allow: reloadAllowed, blocked: reloadBlocked, reloading: () => { BOOT.event('reload-requested', 'graphics context lost'); BOOT.end('app-reload', 'graphics context lost', true); } });
  // the heartbeat (every 5 s): frames drawn so far and whether a VR session is presenting, so a load that dies says how far it got
  let beatN = 0;
  setInterval(() => { if (leavingPage) return; BOOT.beat(renderer.info.render.frame, !!XR?.presenting);
    if (XR?.presenting && XR.snap && ++beatN % 2 === 0) { try { BOOT.snap('recent', XR.snap()); } catch (e) { /* diagnostics only */ } } }, 5000);   // (r21: the last 10 s of VR, numbers only)
  const lsReady = LS.ready();
  if (BOOT.cur.assets) BOOT.set('assets', { ...BOOT.cur.assets, people_lo: XRTEX_LO ? `${XRLO_USED.length} people from the smaller copies at ready` : null });   // (r24)
  if (lsReady && XR) XR.setPrepared('the scene is loaded and drawn');   // (r23: Enter VR waits for this; xr.js)
  if (lsReady && XR) { try { lensDemoDefault(); } catch (e) { console.warn('lens demo default', e); } }   // (r29: the VR demo's lens, once, through setLensOn)
  if (lsReady) {
    if (deferOn) { const dd = +params.get('deferdelay') || 0; if (dd) setTimeout(startDeferred, dd); else startDeferred(); }   // the card's idle seconds: the people the entrance film will hide (?deferdelay=ms: a slow line, for the film's wait)
    if (params.has('nostart')) { startEl.hidden = true; BOOT.played(); }
    else if (params.has('arrive')) {   // from the time jump (the author, 2026-11-25, group 4: "do all", from work/mockup/group4/): no "Click to continue"
      startEl.innerHTML = ''; started = true; helpArm(); BOOT.played();
      if (pendingWalkPlans) { const ids = pendingWalkPlans; pendingWalkPlans = null; try { planAheadWalks(ids); } catch (e) { console.warn('planAheadWalks', e); } }
      startMusic(); setTimeout(startMusic, 300);
      if (params.get('arrive') === 'fx' && style.time_skip?.picture !== false) {
        // the step-printed jump's second half (2026-11-26): from the flash, the present comes up through the smear and the
        // colour push, its grade settling; the loading picture goes at once (the flash is as white)
        startEl.hidden = true; startEl.classList.remove('from-jump', 'jump-frozen');
        busy = true;
        const yawStart = player.yaw, pitchStart = player.pitch, drift = rad(style.time_skip?.drift_deg ?? 12);
        console.info('time jump: the step-print from the flash (arrive=fx)');
        fx.run({ startAt: (style.time_skip?.peak_s ?? 2.3) - 0.02,
          onFrame: (a, t) => {
            player.yaw = yawStart + drift * a * Math.sin(t * 0.7) * 0.5 + 0.004 * a * Math.sin(t * 13.1);
            player.pitch = pitchStart + 0.04 * a * Math.sin(t * 0.5) + 0.003 * a * Math.sin(t * 17.3);
          } }).then(() => { player.yaw = yawStart; player.pitch = pitchStart; busy = false; });
      } else {
        requestAnimationFrame(() => startEl.classList.add('opening'));
        setTimeout(() => { startEl.hidden = true; startEl.classList.remove('opening', 'from-jump'); }, 1500);
      }
      if (cardFor(era)) setTimeout(arrival, 900);
      // a browser that holds sound until the player clicks on this page: a small chip, not the full card
      setTimeout(() => {
        if (!sound.ctx || sound.ctx.state !== 'suspended') return;
        const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'sound-chip'; chip.textContent = 'Click for sound';
        const go = () => { startMusic(); chip.remove(); removeEventListener('pointerdown', go, true); };
        chip.onclick = go; addEventListener('pointerdown', go, true); stage.appendChild(chip);
      }, 700);
    } else startEl.innerHTML = startHTML;
    // a headset session entered while loading (or the Enter VR button pressed then): play begins now, once (beginPlay)
    if (!started && (wantPlay || XR?.presenting)) beginPlay(wantPlay || 'xr-session');
  }
  if (door.open) prefetchPresent();   // a reload with the exit door already open (group 4, 2026-11-25)

  // for automated checks (headless Chrome); not used by the game
  let meter = null;   // __test.sound's AnalyserNode
  window.__test = {
    freezePeople: (on) => { window.__peopleFrozen = !!on; return 1; },   // (r31 checks) people and routes held still
    xrAtlasShow: (on) => xrAtlasShow(on), xrAtlasVerify: (step) => xrAtlasVerify(step),   // (r31 checks, ?xratlas=keep) the joined meshes or the original parts
    store, problems, cast, sound, music, fx, overheard, guideLine: guide, figures, walker, THREE, textbox, scene, camera,   // scene, camera: headless checks (2026-11-15)
    dbg: () => ({ convo: !!convo, busy, memory: !!memory, nb: notebook.isOpen, frame: renderer.info.render.frame, oh: !!ohPlaying }),
    state: () => ({ era, variant, talking: convo?.owner || null, prompt: current?.label || null, door: door.open, flags: [...store.flags].sort(), pages: store.pages.map(p => p.id), tb: { open: textbox.isOpen, state: textbox.state, en: textbox.el.querySelector('.tb-en').textContent, name: textbox.el.querySelector('.tb-name-en').textContent, choices: [...textbox.el.querySelectorAll('.tb-choice-text')].map(c => c.textContent) }, memory: !!memory, notebook: notebook.isOpen, pos: player.pos.toArray().map(v => +v.toFixed(2)), sounds: sound.log.slice(), villagers: Object.fromEntries(Object.entries(figures).map(([id, f]) => [id, [+f.group.position.x.toFixed(2), +f.group.position.z.toFixed(2)]])) }),
    talk: (id, entry) => talk(id, entry),
    // (r35, checks only) what each of the body-width rays (wideClear) meets from p to q: side offset, height, distance, mesh
    wideHits: (p, q, slope = false) => { const P = new THREE.Vector3(...p), Q = new THREE.Vector3(...q), d = new THREE.Vector3(Q.x - P.x, slope ? Q.y - P.y : 0, Q.z - P.z), L = d.length(); d.divideScalar(L); const hz = Math.hypot(d.x, d.z) || 1;
      return WAY_WIDE.map(([s, h]) => { const r = walker.col.raycast(new THREE.Vector3(P.x - d.z / hz * s, P.y + h, P.z + d.x / hz * s), d, L); return { s, h, t: r ? +r.t.toFixed(2) : null, mesh: r?.mesh?.name || null, at: r ? r.point.toArray().map((x) => +x.toFixed(2)) : null, ny: r ? +r.normal.y.toFixed(2) : null }; }); },
    walkPlanCheck: () => Object.entries(WALKPLANS?.plans || {}).map(([k, P]) => { const list = k.split('|')[1].split(','); return { k: k.slice(0, 40), held: !!shippedWalk(k, list, true), print: P.print || null, page: walkPrint(list) }; }),
    walkPlanLog: () => ({ log: WALKPLAN_LOG, pending: Object.entries(figures).filter(([, f]) => f.walkPending).map(([id, f]) => ({ id, k: f.walkPending.k, ms: Math.round(performance.now() - f.walkPending.t0) })), jobs: walkJobs.map((j) => ({ k: j.k, frames: j.frames, ms: Math.round(j.ms) })), shipped: WALKPLANS ? Object.keys(WALKPLANS.plans || {}).length : null }),
    // (r35) tools/make_walk_plans.py: every walk_to list of these people's lines from where they stand, searched to the end (the
    // plan ahead's 20000-node cap, no clock), with each step's clear sight at the time, for the scene file's walk_plans file
    walkPlanMake: (ids) => { const out = {};
      if (!walkNav) return { error: 'walkNav not made yet (the key map block): plans would be the lattice search alone' };
      walkNav.touch();   // (a fresh grid on the state as it stands)
      const clear = (p, q) => wideClear(p, q, true);
      for (const id of ids) { const f = figures[id], def = cast[id]; if (!f || !def) continue;
        for (const b of Object.values(def.boxes || {})) for (const l of [].concat(b?.lines || [])) for (const c of [].concat(l?.cue || [])) { const w = c?.event?.walk_to;
          if (!w || !String(w).includes(',')) continue;
          const list = String(w).split(',').map((x) => x.trim()).filter(Boolean), from = f.group.position.clone(), k = walkKey(from, list), t0 = performance.now();
          const it = walkJob(from, list); let r; do { r = it.next(); } while (!r.done);
          let at = from; const cl = r.value.map((v) => { const ok = clear(at, v); at = v; return ok; });
          out[k] = { who: id, line: l.id, print: walkPrint(list), why_last: wayWhy, from: from.toArray().map((x) => +x.toFixed(3)), legs: r.value.map((v) => v.toArray().map((x) => +x.toFixed(3))), clear: cl, ms: Math.round(performance.now() - t0) }; } }
      return out; },
    wayAround: (a, b, max, ms) => { const r = wayAround(new THREE.Vector3(...a), new THREE.Vector3(...b), max, ms); return r && r.map((v) => v.toArray().map((x) => +x.toFixed(2))); }, walkPlans: () => [...walkPlans.keys()],   // (2026-12-03) people's ways round, for checks
    record: () => ({ ...RECORD, lens }),   // the lens's record (2026-11-25)
    // (r29, checks only) the lens's state and what it quiets; the in-game 360 film itself (its card's point() for aiming)
    lensState: () => ({ lens, live: LENS_LIVE, lite: ghosts?.liteStats?.() || null, ghostAt: ghostAt ? { kind: ghostAt.kind, id: ghostAt.src.id || null } : null, demoDone: lensDemoDone, wildPaused: !!wildlife?.paused, ghostsStarted: !!ghosts?.mesh, ghosts: !!ghosts, ohPaused: !!overheard.paused, duck: duckNow, recordK: +RECORD.k.toFixed(3), pref: (() => { try { return sessionStorage.getItem(LENS_PREF); } catch (e) { return null; } })() }),
    xr360o: () => xr360,
    missionState: (id) => missions?.stateOf(id) || null,   // (r29, checks only) a mission as it stands; a flag set as a read would
    setFlag: (f) => { store.set(f); return store.has(f); },
    ghostTarget: () => { const t = sceneFile.targets?.ghost_1982_at; return t ? [t.x, t.y - 0.25, t.z] : null; },   // (r29, checks only) the 1982 read's place
    ghosts: () => ghosts,
    roomGainAt: (x, y, z) => roomGainAt({ x, y, z }),
    goal: () => keymap?.goal || null, stuckNow: () => { progressAt = -1e9; goalClock = 0; },   // the Map tab's "where next" (2026-11-17)   // the clinic murmur's level at a point (2026-11-17)
    bellCheck: () => { const BA = sceneFile.music?.bell_at, a = BA && anchorPos(BA.marker); return a && { d: +flat(a).toFixed(2), see: canSee(a), screen: onScreen(a), dbg: { convo: !!convo, busy, memory: !!memory }, running: music.running, at: a.toArray() }; },   // the music bell's test (2026-11-18)
    reads: () => Object.fromEntries(Object.entries(readDefs).map(([k, d]) => [k, d.epoch])),
    read: (key) => readSign(key),
    walkRoutesPts: () => walkers.map((w) => [w.id, w.route.map((q) => [q.x, q.y, q.z])]),   // the walkers' whole routes (checks)
    peopleShadows: () => pplStats,
    heroShadows: () => heroShadowLog, heroShadowsSelect: () => (heroShadowLog = selectHeroShadows()),
    // the foliage clip (atmosphere.setFoliageClip): its log, bounds and the mask every k-th texel (0 = drawn, else the ceiling's code)
    fclip: (k = 4) => { const U = atmo?.cloudU; if (!U || !fclipLog) return null; const t = U.uFClip.value.image, out = [];
      for (let j = 0; j < t.height; j += k) { let r = ''; for (let i = 0; i < t.width; i += k) r += t.data[j * t.width + i] ? '#' : '.'; out.push(r); }
      return { log: fclipLog, bounds: U.uFClipB.value.toArray(), rows: out }; },
    texlife: () => texlifeStats(), texlifePending: () => texlifePending(renderer), texlifeInventory: () => texlifeInventory(), loseContext: () => renderer.forceContextLoss(),   // graphics pass 2026-11-20: released sources; the context-loss reload
    photos: () => PHOTOS, started: () => started, loaded: () => LS.done,
    // one rendered frame's draw calls and triangles by kind (Quest rendering pass, 2026-11-30): every renderBufferDirect of the
    // next frame (both eyes in a session), sorted into building, ground, vegetation, characters, props, interface; top objects
    drawBreakdown: (topN = 25) => new Promise((res) => {
      // (counted per frame: each call is put in its frame's bucket, the profiler's frame number; one whole frame is reported,
      // with three's own count of that frame's calls beside it to check against)
      const figG = new Set(Object.values(figures).map((f) => f.group)), buckets = new Map(), orig = renderer.renderBufferDirect;
      const fidOf = () => (PROF ? PROF.c.callbacks : renderer.info.render.frame);
      const kind = (o) => {
        if (o.renderOrder >= 1e6 - 10) return 'interface';
        for (let p = o; p; p = p.parent) {
          if (figG.has(p)) return 'characters';
          const n = p.name || '';
          if (/^(pf_herotree|pf_impostors|tree_|shrub_)/.test(n) || p === gcover?.mesh || /card|impostor|foliage|leaf|grass/i.test(n)) return 'vegetation';
          if (/^(terrain|bk_lawn|bk_forecourt|ground)/.test(n)) return 'ground';
          if (/^(bk_|Door_|pf_garage)/.test(n)) return 'building';
        }
        return 'props';
      };
      renderer.renderBufferDirect = function (cam, sc, geo, mat, obj, group) {
        const k = kind(obj), ic = obj.isInstancedMesh ? obj.count : 1;
        const n = group ? group.count : geo.index ? geo.index.count : geo.attributes.position?.count || 0;
        const tris = Math.max(0, Math.min(n, geo.drawRange.count)) / 3 * ic;
        const fid = fidOf(); if (!buckets.has(fid)) buckets.set(fid, { out: {}, objs: new Map() });
        const B = buckets.get(fid), e = B.out[k] ||= { draws: 0, tris: 0 }; e.draws++; e.tris += tris;
        let root = obj; while (root.parent && root.parent !== scene && root.parent.parent) root = root.parent;
        const on = B.objs.get(obj) || { name: obj.name || obj.parent?.name || obj.type, kind: k, draws: 0, tris: 0, mat: (mat?.name || mat?.type || '').slice(0, 60), root: root.name || '', transparent: !!mat?.transparent }; on.draws++; on.tris += tris; B.objs.set(obj, on);
        return orig.apply(this, arguments);
      };
      FRAMEQ.nextFrame('breakdown').then(() => FRAMEQ.nextFrame('breakdown end')).then(() => FRAMEQ.nextFrame('breakdown end 2')).then(() => {
        renderer.renderBufferDirect = orig;
        const ids = [...buckets.keys()].sort((a, b) => a - b), fid = ids.length > 1 ? ids[ids.length - 2] : ids[0];   // a whole frame (not the last, which may be cut)
        const { out, objs } = buckets.get(fid) || { out: {}, objs: new Map() };
        const total = Object.values(out).reduce((a, e) => ({ draws: a.draws + e.draws, tris: a.tris + e.tris }), { draws: 0, tris: 0 });
        for (const e of Object.values(out)) e.tris = Math.round(e.tris);
        res(JSON.parse(JSON.stringify({ total: { draws: total.draws, tris: Math.round(total.tris) }, kinds: out, frames: ids.map((i) => [...buckets.get(i).objs.values()].reduce((a, x) => a + x.draws, 0)),
          infoCalls: XR?.lastCalls ?? renderer.info.render.calls, eyes: XR?.presenting ? renderer.xr.getCamera().cameras.length : 1,
          top: [...objs.values()].sort((a, b) => b.draws - a.draws).slice(0, topN).map((x) => ({ ...x, tris: Math.round(x.tris) })), merge: XR?.merge ? { ...XR.merge, restore: undefined } : null })));
      });
    }),
    // the world point of a headset interface target, for the checks to aim a controller or a hand at (2026-11-30):
    // 'card' (the controls card's Continue), 'dock:<map|book|lens|back>', 'book:<prev|up|down|next|close>'
    // (Quest r3) the film's screen drawn offscreen from in front of it (its layer only): its picture's level, spread and a signature
    filmShot: () => {
      const F = xrUI?.film; if (!F?.mesh.visible) return null;
      const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 10); cam.layers.set(FILM_LAYER);
      F.mesh.updateMatrixWorld(true); const nrm = new THREE.Vector3(0, 0, 1).applyQuaternion(F.mesh.quaternion);
      cam.position.copy(F.mesh.position).addScaledVector(nrm, 3.4); cam.lookAt(F.mesh.position); cam.updateMatrixWorld(true);
      const rt = (window.__filmRT ||= new THREE.WebGLRenderTarget(96, 54)), was = renderer.getRenderTarget(), xrOn = renderer.xr.enabled;
      renderer.xr.enabled = false; renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(was); renderer.xr.enabled = xrOn;
      const px = new Uint8Array(96 * 54 * 4); renderer.readRenderTargetPixels(rt, 0, 0, 96, 54, px);
      let s0 = 0, s2 = 0, lit = 0, sig = 0; const n = 96 * 54;
      for (let i = 0; i < n; i++) { const y = (px[i * 4] + px[i * 4 + 1] + px[i * 4 + 2]) / 3; s0 += y; s2 += y * y; if (y > 8) lit++; if (i % 41 === 0) sig = (sig * 31 + px[i * 4] + 7 * px[i * 4 + 1]) % 1000003; }
      const mean = s0 / n; return { mean: +mean.toFixed(1), sd: +Math.sqrt(Math.max(0, s2 / n - mean * mean)).toFixed(1), lit: +(lit / n).toFixed(2), sig, t: F.video ? +F.video.currentTime.toFixed(2) : null };
    },
    xrBookRows: () => (xrUI?.book.extraRows?.() || []).map((r) => r.t),
    xr360: () => xr360 ? { ...xr360.diag(), gameGain: sound.out ? +sound.out.gain.value.toFixed(3) : null, master: sound.master, help: !!XR?.help, filmLayers: filmLayersOn, sessions: XR?.sessions || 0 } : null,   // (Quest r5 checkpoint 5)
    // (Quest r5, 2026-12-01; note_by: claude) a DIAGNOSTIC: the left eye's view at this moment drawn offscreen (one eye, its own
    // projection, at the session's framebuffer per eye x scale), timed on the GPU (EXT_disjoint_timer_query_webgl2, where the
    // browser has it; else null) and the CPU's submission, with one category of objects left out at a time (its meshes moved
    // to layer 7, which the camera does not draw: everything else of theirs runs on). The draw categories as drawBreakdown's
    gpuProbe: async ({ n = 12, scales = [0.85, 0.6], cats = ['characters', 'vegetation', 'ground', 'building', 'props'] } = {}) => {
      const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const xc = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras[0] : camera;
      const cam = xc.clone(); cam.layers.set(0); cam.matrixWorld.copy(xc.matrixWorld); cam.matrixWorldInverse.copy(xc.matrixWorldInverse); cam.projectionMatrix.copy(xc.projectionMatrix); cam.projectionMatrixInverse.copy(xc.projectionMatrixInverse); cam.matrixAutoUpdate = false;
      const figG = new Set(Object.values(figures).map((f) => f.group));
      const kindOf = (o) => { for (let p = o; p; p = p.parent) { if (figG.has(p)) return 'characters'; const nm = p.name || '';
        if (/^(pf_herotree|pf_impostors|tree_|shrub_)/.test(nm) || p === gcover?.mesh || /card|impostor|foliage|leaf|grass/i.test(nm)) return 'vegetation';
        if (/^(terrain|bk_lawn|bk_forecourt|ground)/.test(nm)) return 'ground'; if (/^(bk_|Door_|pf_garage)/.test(nm)) return 'building'; } return 'props'; };
      const byKind = {}; scene.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && o.layers.isEnabled(0) && o.renderOrder < 1e6 - 10) (byKind[kindOf(o)] ||= []).push(o); });
      const fbw = 1440, fbh = 1584;   // one eye of the author's Quest 2 at x1 (its framebuffer 2448 x 1346 at x0.85 is two of 1224 x 1346)
      const xrOn = renderer.xr.enabled, was = renderer.getRenderTarget(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const one = async (scale, hide) => {
        const rt = new THREE.WebGLRenderTarget(Math.round(fbw * scale), Math.round(fbh * scale), { samples: 4 });
        const off = hide ? byKind[hide] || [] : []; const keep = off.map((o) => o.layers.mask); off.forEach((o) => o.layers.set(7));
        const gpu = [], cpu = [], draws = [];
        renderer.xr.enabled = false;
        try {
          for (let i = 0; i < n + 2; i++) {
            const q = ext ? gl.createQuery() : null; renderer.setRenderTarget(rt); renderer.info.reset();
            if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
            const t0 = performance.now(); renderer.render(scene, cam); const t1 = performance.now();
            if (q) gl.endQuery(ext.TIME_ELAPSED_EXT);
            draws.push(renderer.info.render.calls); renderer.setRenderTarget(was);
            if (q) { let k = 0; while (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && k++ < 100) await sleep(5);
              if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && k < 100 && i >= 2) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); }
            if (i >= 2) cpu.push(t1 - t0);
          }
        } finally { renderer.xr.enabled = xrOn; renderer.setRenderTarget(was); off.forEach((o, i) => { o.layers.mask = keep[i]; }); rt.dispose(); }
        const med = (a) => (a.length ? +a.slice().sort((x, y) => x - y)[a.length >> 1].toFixed(2) : null);
        return { gpu_ms: med(gpu), cpu_submit_ms: med(cpu), draws: draws[draws.length - 1], size: [Math.round(fbw * scale), Math.round(fbh * scale)] };
      };
      const out = { timer: !!ext, counts: Object.fromEntries(Object.entries(byKind).map(([k, v]) => [k, v.length])) };
      for (const sc of scales) out['all x' + sc] = await one(sc, null);
      for (const c of cats) out['without ' + c] = await one(scales[0], c);
      return out;
    },
    // (Quest r4) a DIAGNOSTIC: the people drawn or not (layer 0 / 7: the eyes draw 0), everything else of theirs running on
    peopleDraw: (on) => { let n = 0; for (const f of Object.values(figures)) f.model?.traverse((o) => { if (o.isMesh) { o.layers.set(on ? 0 : 7); n++; } }); return n; },
    colStats: () => ({ walker: { ...walker.stats }, col: { ...walker.col.stats }, fast: walker.col.fast !== false }),
    xrBookRowDo: (t) => { const r = (xrUI?.book.extraRows?.() || []).find((x) => x.t === t); return r ? r.fn() : null; },
    xrPoint: (what) => {
      if (!xrUI) return null;
      const P = (mesh, lx, ly) => { mesh.updateMatrixWorld(true); return mesh.localToWorld(new THREE.Vector3(lx, ly, 0)).toArray(); };
      if (what === 'card') { const Pn = xrUI.panel, B = Pn.btn; if (!B || !Pn.mesh.visible) return null; const Hg = Pn.width_m * Pn.H / Pn.W;
        return P(Pn.mesh, ((B[0] + B[2]) / 2 / Pn.W - 0.5) * Pn.width_m, (0.5 - (B[1] + B[3]) / 2 / Pn.used) * Hg); }
      const [k, id] = what.split(':');
      if (k === 'dock') { const D = xrUI.dock, b = D?.btns.find((x) => x[0] === id); if (!b || !D.mesh.visible) return null;
        return P(D.mesh, ((b[1] + b[3]) / 2 / D.W - 0.5) * D.cfg.width_m, (0.5 - (b[2] + b[4]) / 2 / D.H) * D.cfg.width_m * D.H / D.W); }
      // (Quest r3) a choice row on the panel; a blank part of the small map; the dock's middle; a button on the film's card
      if (k === 'row') { const Pn = xrUI.panel, r = Pn.rows?.[+id]; if (!r || !Pn.mesh.visible) return null; const Hg = Pn.width_m * Pn.H / Pn.W;
        return P(Pn.mesh, -0.2 * Pn.width_m, (0.5 - (r[0] + r[1]) / 2 / Pn.used) * Hg); }
      if (k === 'dockblank' || k === 'dockmid') { const D = xrUI.dock; if (!D?.mesh.visible) return null; const y = k === 'dockmid' ? D.H / 2 : D.mode === 'talk' ? 200 : 530;
        return P(D.mesh, 0, (0.5 - y / D.H) * D.cfg.width_m * D.H / D.W); }
      if (k === 'film') { const F = xrUI.film, b = F.btns.find((x) => x[0] === id), C = F.card; if (!b || !C.mesh.visible) return null;
        return P(C.mesh, ((b[1] + b[3]) / 2 / C.W - 0.5) * C.width_m, (0.5 - (b[2] + b[4]) / 2 / C.H) * C.width_m * C.H / C.W); }
      if (k === 'bookrow') return xrUI.book.rowPoint(what.slice(8));   // (Quest r5)
      if (k === '360') return xr360?.point(id)?.toArray() || null;   // (the 360 prototype's card)
      if (k === 'book') { const B = xrUI.book, b = (B.btnRects || []).find((x) => x[0] === id); if (!b || !B.open) return null;
        B.group.updateMatrixWorld(true); return B.group.localToWorld(new THREE.Vector3(((b[1] + b[3]) / 2 - 800) * 1.12 / 1600, (550 - (b[2] + b[4]) / 2) * 1.12 / 1600, 0)).toArray(); }
      return null;
    },
    // the merge's layers, for the checks (2026-11-30): the atmosphere's indoor ray's mask, how many originals are hidden on
    // layer 7, the merged meshes, whether any merged mesh reached the collider, the eye cameras' masks
    rayMasks: () => {
      let hidden = 0, merged = 0, culledAlso = 0; ENV?.scene.traverse((o) => { if (o.isMesh && o.userData.xrMergedInto) { hidden++; if (o.layers.mask !== 1 << 7) culledAlso++; } if (/~xr\d+$/.test(o.name)) merged++; });
      const xc = XR ? renderer.xr.getCamera() : null;
      return { atmoRay: atmo?.ray?.layers.mask ?? null, hidden, originalsShownAgain: culledAlso, culledProps: xrUI?.cull?.small?.length ?? null, merged, colliderMeshes: walker82?.col.meshes?.length ?? null,
        colliderHasMerged: !!walker82?.col.meshes?.some((m) => /~xr\d+$/.test(m.name)), eyes: xc ? [xc, ...xc.cameras].map((c) => c.layers.mask) : null, camera: camera.layers.mask };
    },
    // the merge and the people's occlusion switched at run time (the checks' same-moment comparisons; 2026-11-30)
    xrArrayShow: (on) => XR?.array?.show ? XR.array.show(on) : null,
    xrMergeSet: (on) => { if (!XR) return null; if (!on && XR.merge) { XR.merge.restore(); XR.merge = null; } else if (on && !XR.merge && ENV && sceneFile.xr_merge) XR.merge = mergeXRScene(); return !!XR.merge; },
    xrOccSet: (on) => { if (!XR) return null; XR.occOn = !!on; if (!on) for (const f of Object.values(figures)) { f.group.userData.xrOcc = false; f.group.userData.xrOccN = 0; } return XR.occOn; },
    xrVisualAnimation: () => visualAnimation.diagnostic(),
    bootLog: () => BOOT.data(), dogLoad: () => (dogs ? JSON.parse(JSON.stringify(dogs.loadLog)) : null), dogCfg: () => (dogCfg ? JSON.parse(JSON.stringify(dogCfg)) : null),   // (2026-12-07)
    prep: FRAMEQ, loadDiag: () => JSON.parse(JSON.stringify({ ...LD, since_progress_s: +((performance.now() - LD.lastT) / 1000).toFixed(1), prep: FRAMEQ.stats, log: LD.log.slice(-12) })),   // (Quest loading repair, 2026-11-30)
    figures,
    // the headset's start, input and darkness record (XR startup repair, 2026-11-30): the readout's status as data
    xrDiag: () => XR ? JSON.parse(JSON.stringify({ ...XRD, started, loaded: LS.done, playBegun, wantPlay, presenting: XR.presenting, sessions: XR.sessions || 0,
      placed: !!XR.placed, needPlace: !!XR.needPlace, placing: !!XR.placing, poseOK: !!XR.poseOK, calibrated: !!XR.calibrated, settle: XR.settle || 0,
      blocked: XR.blocked || 0, fade: XR.fade || 0, blink: XR.blinkQ ? { phase: XR.blinkQ.phase, age_ms: Math.round(performance.now() - XR.blinkQ.t0) } : null,
      head: XR.head.toArray(), headYaw_deg: XR.headYaw * 180 / Math.PI, player: player.pos.toArray(), yaw_deg: player.yaw * 180 / Math.PI,
      convo: convo ? { owner: convo.owner, box: convo.boxName || null } : null, textbox: textbox.isOpen ? textbox.state : null,
      reach: area() ? reach(area(), player.pos.x, player.pos.z) : null, inside_m: area() ? insideBy(area(), player.pos.x, player.pos.z) : null,
      fb: xrFbLine(), fbInfo: fbMemo, status: xrStatus(), first_error: PROF?.first || null })) : null,   // the plaques' pictures and the loading screen (2026-11-20)
    plant: () => ({ tree: plantPivot ? { visible: plantPivot.visible, scale: +plantPivot.scale.x.toFixed(2) } : null, stake: plantStake ? plantStake.visible : null, label: readDefs.hs_tree_courtyard?.labels.find(x => test(x.if, S.id, store))?.text || 'Read' }),
    flashItem: (k) => { flashItem(k); return !!flashing; },
    setFlag: (f, on = true) => { if (on) store.set(f); else store.unset(f); return store.has(f); },   // (r24: the vat profile's control, a flag with no read)   // the given thing lifted up on screen (2026-11-27 check of the solid draw)
    film: (id, under) => { playMemory(id, { under: under || [] }); const v = memEl.querySelector('video'), b = memEl.querySelector('.mem-win'); return { cls: memEl.className, video: !!v, win: b ? [b.offsetWidth, b.offsetHeight] : null }; },   // a manifest film played now (2026-11-27 check of the window)
    filmState: () => { const v = memEl.querySelector('video'), p = memEl.querySelector('.mem-pic'); return { on: !memEl.hidden, t: v ? +v.currentTime.toFixed(2) : null, dur: v ? +v.duration.toFixed(2) : null, muted: v?.muted, paused: v?.paused, pic: p ? +getComputedStyle(p).opacity : null, dark: +getComputedStyle(memEl).opacity, w: v?.videoWidth }; },   // (its state: time, the picture's and the dark's opacity)
    crateAct: () => (crateActor ? crateActor.state() : null), actPress: (down) => acting()?.press(down), actEsc: () => acting()?.escape(),   // the crate (?draft=1)
    plantTie: () => plantTie, crouch: () => (XR ? { view: XR.crouchY, body: XR.crouchBodyY, pos: player.pos.toArray(), head: { ...XRD.head } } : null),   // (Quest r3)
    plantAct: () => (plantActor ? plantActor.state() : null), plantActPress: (down) => plantActor?.press(down), plantActEsc: () => plantActor?.escape(),   // the draft planting (?draft=1)
    fxActive: () => fx.active,   // the step-printed jump playing (2026-11-26)
    toEra: (e) => { if (e === 'present') { store.set('game.present'); stripPresentTree(ENVP?.scene); } else store.unset('game.present'); setEra(e); return era; },
    // can the player walk from (x0, z0) to within 1 m of (x1, z1)? a breadth-first search on 0.3 m steps, as the game moves
    reachable: (x0, z0, x1, z1, max = 40000, wantPath = false, y0 = null) => {   // wantPath: the found route, every ~1 m; y0: a start off the player's level (2026-11-18)
      const key = (p) => `${Math.round(p.x / 0.3)},${Math.round(p.z / 0.3)}`;
      const f = walker.floorAt(x0, y0 ?? (player.pos.y - PL.eye_m + 0.6), z0);
      const q = [new THREE.Vector3(x0, f.y + PL.eye_m, z0)], seen = new Set([key(q[0])]), from = new Map();
      for (let n = 0; q.length && n < max; n++) {
        const p = q.shift();
        if (Math.hypot(p.x - x1, p.z - z1) < 1) {
          if (!wantPath) return { ok: true, steps: n };
          const path = []; for (let c = p, i = 0; c; c = from.get(c), i++) if (i % 3 === 0) path.push([+c.x.toFixed(1), +c.z.toFixed(1)]);
          return { ok: true, steps: n, path: path.reverse() };
        }
        for (let k = 0; k < 8; k++) {
          const t = p.clone(); t.x += Math.sin(k * 0.785) * 0.3; t.z += Math.cos(k * 0.785) * 0.3;
          collideSim(t, p.clone());
          if (t.distanceTo(p) < 0.1 || seen.has(key(t))) continue;
          seen.add(key(t)); q.push(t); if (wantPath) from.set(t, p);
        }
      }
      return { ok: false, visited: seen.size };
    },
    bounds: () => area() && { era, reachHere: +reach(area(), player.pos.x, player.pos.z).toFixed(3) },
    // walk there on the real collision (the route reachable() finds, stepped through collide as the game moves; at once):
    // the player's floor follows the ground, so scripted playthroughs arrive as a walker would (2026-11-25)
    walkTo: (x1, z1, faceDeg) => {
      const r = window.__test.reachable(player.pos.x, player.pos.z, x1, z1, 60000, true);
      if (!r.ok) return r;
      const p = player.pos.clone();
      for (const [x, z] of [...r.path.slice(1), [x1, z1]]) {
        const d = new THREE.Vector3(x - p.x, 0, z - p.z), n = Math.max(1, Math.ceil(d.length() / 0.1)); d.divideScalar(n);
        for (let i = 0; i < n; i++) { const prev = p.clone(); p.add(d); collideSim(p, prev); }
      }
      turn = null; player.pos.copy(p);
      if (faceDeg !== undefined) { player.yaw = -rad(faceDeg); player.pitch = -0.05; }
      return { ok: true, at: p.toArray().map(v => +v.toFixed(2)) };
    },
    // a random walk on the real collision (as the game moves the player): count spots where no direction moves
    stress: (n = 3000, seed = 1) => {
      let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
      const p = player.pos.clone(); let stuck = 0, inside = 0, a = rnd() * 6.28; const where = [];
      for (let i = 0; i < n; i++) {
        if (rnd() < 0.08) a = rnd() * 6.28;
        const prev = p.clone(); p.x += Math.sin(a) * 0.09; p.z += Math.cos(a) * 0.09; collideSim(p, prev);
        if (i % 50 === 0) {
          let moved = false;
          for (let k = 0; k < 8 && !moved; k++) { const q = p.clone(); q.x += Math.sin(k * 0.785) * 0.09; q.z += Math.cos(k * 0.785) * 0.09; collideSim(q, p.clone()); moved = q.distanceTo(p) > 0.02; }
          if (!moved) { stuck++; where.push(p.toArray().map(v => +v.toFixed(2))); }
          if (walker.clearance(p.x, p.y - walker.eye, p.z) < 0.03) inside++;
        }
      }
      return { stuck, inside, where: where.slice(0, 5), end: p.toArray().map(v => +v.toFixed(2)) };
    },
    marker: (name) => sceneFile.markers[name] || sceneFile.targets[name],
    sceneFile,
    collideStep: (a, b) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b); collideSim(q, p); return q.toArray(); },   // one move as the game makes it (checks)
    zones: () => Object.fromEntries(Object.values(zones).map(z => [z.name, { inside: !!z.inside, r: z.r, offered: zoneOffered(z), prompt: z.cfg?.prompt || null }])),
    runZone: (name) => runZone(name),
    standIn: () => standInAt,
    travel: () => ({ at: travelAt, log: travelLog.map((r) => ({ ...r })) }),   // the departure film (2026-12-04)
    sceneState: () => ({ now: stateNow, pending: statePending && { ...statePending } }),
    routes: () => routes && routes.state(),   // (2026-11-25)
    figureRef: (id) => figures[id] || null, walkerRef: () => walker,
    wayAround: (a, b, max = 20000, ms = 600) => { const r = wayAround(new THREE.Vector3(...a), new THREE.Vector3(...b), max, ms); return { way: r && r.map((v) => v.toArray().map((x) => +x.toFixed(2))), why: wayWhy }; },   // a person itself (2026-12-09 checks: her walk out, the mover's stride and box)
    planWalkNow: (id, list) => { const f = figures[id]; if (!f) return null; const L = String(list).split(',').map((x) => x.trim()).filter(Boolean);   // (checks: the job run to its end here)
      const it = walkJob(f.group.position.clone(), L); let r; do { r = it.next(); } while (!r.done); return r.value.map((v) => v.toArray().map((x) => +x.toFixed(2))); },
    routesObj: () => routes,   // (2026-12-04, the body's room checks: overlapN, fits on a body)
    dogs: () => dogs && { on: !dogs.off, problems: dogs.problems, dogs: dogs.state() },   // (2026-11-25)
    dogsRef: () => dogs,   // the Dogs object itself (profiling, checks)
    edgestops: () => edgeStops && edgeStops.stats(),   // the edge stops (2026-11-25)
    edgestopsPlaced: () => edgeStops && edgeStops.placements(),   // where each edge stop stands (tools/edgestops_placements.js, the Blender build)
    clearSpots: () => clearLog,   // the clear spots (the Y1 aisle, 2026-11-25)
    sidecar: () => ({ log: sidecarLog, models: stateProps?.stats() || null }),   // (2026-11-25)
    routesRun: (sec, dt = 0.05) => { if (!routes) return null; const t0 = performance.now(); const log = []; for (let t = 0; t < sec; t += dt) { for (const f of Object.values(figures)) f.update(dt); routes.update(dt, figures); if (Math.round(t / dt) % 20 === 0) log.push(routes.bodies.map((B) => B.state[0])); } return { ms_per_step: +((performance.now() - t0) / (sec / dt)).toFixed(3), ...routes.state() }; },   // fast-forward (checks)
    strides: () => Object.fromEntries(Object.entries(figures).filter(([, f]) => f.strideV !== undefined).map(([id, f]) => [id, f.strideV && +f.strideV.toFixed(3)])),
    propSolids: () => propSolidsLog,   // (2026-11-25, the walk agent)
    softprops: () => softprops && { ...softprops.stats(), parts: softprops.parts.map((q) => ({ name: q.mesh.name, kind: q.kind, state: q.state, visible: q.mesh.visible, at: new THREE.Box3().setFromObject(q.mesh).getCenter(new THREE.Vector3()).toArray().map((v) => +v.toFixed(1)) })) },   // (2026-11-25)
    runState: (name) => runState(name),
    shadowMasks: () => atmo?.shadowMasks && Object.fromEntries(Object.entries(atmo.shadowMasks).map(([k, m]) => [k, atmo.smU[`uSMOn${m.slot}`].value])),
    nodeVisible: (name) => { const n = ENV?.scene.getObjectByName(name); if (!n) return null; for (let o = n; o; o = o.parent) if (!o.visible) return false; return true; },
    // what the sight lines from the eye to a character's head and chest meet (talkSpot's test): the collision alone, and
    // everything drawn (pass-through door leaves and furniture included); null where nothing is in between
    rayAt: (a, b) => { const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), L = d.length(); d.divideScalar(L); const h = walker?.col.sight(p, d, L - 0.05); return h ? `${h.mesh.name} @${h.t.toFixed(2)}` : null; },   // headless check: what stands between two points (2026-11-30: a column hid the ecologist at her pictures stop)
    sightTo: (id) => { const f = figures[id]; if (!f || !walker?.col.sight) return null; const h = f.headPos;
      return [h, h.clone().setY(h.y - 0.45)].map((q) => { const d = q.clone().sub(player.pos), L = d.length(); d.divideScalar(L);
        const a = walker.col.raycast(player.pos, d, L - 0.15), b = walker.col.sight(player.pos, d, L - 0.15);
        return { L: +L.toFixed(2), col: a ? `${a.mesh.name} @${a.t.toFixed(2)}` : null, sight: b ? `${b.mesh.name} @${b.t.toFixed(2)}` : null }; }); },
    head: (id) => figures[id] && { head: figures[id].headPos.toArray().map(v => +v.toFixed(3)), bone: !!figures[id].headBone,
      origin: figures[id].group.position.toArray().map(v => +v.toFixed(3)) },
    // an exact view (three axes, radians, vertical fov in degrees): to compare a frame with a Blender render
    pose: (x, y, z, yaw, pitch, fovDeg) => { turn = null; player.pos.set(x, y, z); player.yaw = yaw; player.pitch = pitch;
      if (fovDeg) { camera.fov = fovDeg; camera.updateProjectionMatrix(); } },
    groundcover: () => gcover && { set: gcover.meta.set, ...gcover.stats(), density: gcover.cfg.density, visible: gcover.mesh.visible },
    coverOn: (on) => { if (gcover) gcover.mesh.visible = !!on; return !!gcover; },
    // the canopy floor tried at runtime (2026-12-07, before/after shots for the author): coverCanopy({ match, floor, pad_m, min_h_m })
    // builds the crown map from the scene and sets shade_floor_canopy; coverCanopy(null) takes it away. Test hook only
    coverCanopy: (o) => { if (!gcover || !gcMask) return null; if (!o) { gcover.setCanopy(null); return null; }
      const m = canopyMapFromScene(ENV.scene, { bounds: gcMask.b, res_m: o.res_m ?? 0.1, match: new RegExp(o.match), pad_m: o.pad_m ?? 0.3, min_h_m: o.min_h_m ?? 0.6 });
      gcover.setCanopy(m); if (o.floor != null) gcover.set('shade_floor_canopy', o.floor); return m.stats; },
    // the ground cover's settings for a film capture (2026-12-06, note_by: claude; the author on trailer draft 9: "because this
    // is a render we can overload the data so theres no loading of grasses"): e.g. coverSet({ radius_m: 60, near_m: 30,
    // far_keep: 1 }) widens the disc round the camera so its moving edge is never seen; frame-stepped captures can afford it.
    // Test hook only (play never calls it); returns the settings now in force
    coverSet: (o) => { if (!gcover) return null; for (const [k, v] of Object.entries(o || {})) gcover.set(k, v);
      const c = gcover.cfg; return { radius_m: c.radius_m, near_m: c.near_m, far_keep: c.far_keep, density: c.density }; },
    // a butterfly kept in the camera's frame for a film capture (2026-12-07, note_by: claude; the author on trailer draft 15: "is it
    // possible to get the butterfly in the nature plaque shot to keep flying and fluttering in camera frame for movement there to
    // show the nature?"): wildlifeEscort({ x, y, d, ax, ay }) takes the page's first butterfly and flies it on a slow, wandering
    // course round a point of the frame (x, y: -1..1 across and up; d: metres from the camera), flapping all the while (no
    // glide); wildlifeEscort(null) lets it go. Test hook only (play never calls it); returns the butterfly's name
    // (2026-12-07, the author on draft 17: "make the butterfly come in dropping from above the frame and continuing its trajectory
    // and animation from 0:38 when it looks most normal ... the white butterfly that just leaves the scene at the beginning of the
    // nature plate clip. if that flitters in briefly"): o.index picks the page's nth butterfly (default 0), so two can be flown;
    // o.delay, o.tOff, o.drop and o.keys as escortAt above; wildlifeEscort(null) lets them all go, wildlifeEscort({ index, off: true }) one
    wildlifeEscort: (o) => {
      const release = (E) => { E.it.obj.visible = true; };
      if (!o) { for (const E of escorts.values()) release(E); escorts.clear(); return null; }
      const bs = (wildlife?.items || []).filter((i) => i.G.kind === 'butterfly'), n = o.index || 0, it = bs[n]; if (!it) return null;
      if (o.off) { if (escorts.has(n)) release(escorts.get(n)); escorts.delete(n); return null; }
      escorts.set(n, { it, x: 0.5, y: 0.2, d: 1.2, ax: 0.22, ay: 0.12, ...o, t0: clock.elapsedTime, last: null }); return it.obj.name || 'butterfly'; },
    // a film capture's birds and their fright (2026-12-07, note_by: claude; the author on trailer draft 15: "can we have the sparrows
    // fly up ... and the ecologist walking on the driveway?"): wildlifePlace(species, [[x, z, yaw], ...]) sets that species'
    // birds down there, on the floor, feeding (a flock keeps its flock); wildlifeScare(id) lets a figure (walking) flush them as
    // the player would, at a walk's speed; wildlifeScare(null) gives the fright back to the player. Test hooks only (play never
    // calls them); wildlifePlace returns the floor heights it used
    wildlifePlace: (species, pts) => { if (!wildlife) return null;
      const its = wildlife.items.filter((i) => i.G.species === species), out = [];
      its.forEach((it, k) => { const p = pts[k % pts.length], o = it.obj, ud = o.userData;
        const y = wildlife._groundY(p[0], p[1], it.pos.y + 2) ?? it.pos.y;
        it.pos.set(p[0], y, p[1]); it.y0 = y; it.state = 'idle'; it.t = 0; it.timer = 0.2 + k * 0.17;
        o.visible = true; o.position.copy(it.pos); o.rotation.set(0, p[2] ?? o.rotation.y, 0);
        if (ud.ground) ud.ground.visible = true; if (ud.flight) ud.flight.visible = false;
        out.push(+y.toFixed(2)); });
      wildlife.flushed = {}; return out; },
    wildlifeScare: (id) => { scare = id ? figures[id] || null : null; return !!scare; },
    mood: () => atmo?.mood ? { k: +atmo.mood.k.toFixed(3), eased: +(atmo.moodK ?? 0).toFixed(3), sunK: atmo.moodSunK, m: atmo.mood.m } : null,   // states.<name>.light (2026-11-29)
    atmoRef: () => atmo,   // the Atmosphere itself (headless lighting checks: synchronous renders, the cloud clock)
    xrMode: XR, xrUI,
    xr: () => XR && { presenting: XR.presenting, supported: XR.supported, rig: XR.rig, hero: XR.heroLog, env: S.environment, panel: xrUI.panel.mesh.visible, info: renderer.info.render, mem: renderer.info.memory,
      film: { shown: xrUI.film.mesh.visible, opacity: +xrUI.film.mat.opacity.toFixed(2), uploads: xrUI.film.uploads, shown_n: xrUI.film.shown, layers: filmLayersOn, diag: xrUI.film.diag(), log: xrUI.film.log, eyes: (renderer.xr.getCamera().cameras || []).map((c) => c.layers.mask), card: xrUI.film.card.mesh.visible ? { state: xrUI.film.state, btns: xrUI.film.btns.map((b) => b[0]) } : null, src: xrUI.film.video?.currentSrc?.split('/').pop() || null, t: xrUI.film.video ? +xrUI.film.video.currentTime.toFixed(2) : null, lines: xrUI.film.capSig },
      dock: xrUI.dock ? { shown: xrUI.dock.mesh.visible, mode: xrUI.dock.mode, hover: xrUI.dock.hover, focus: xrUI.dock.state || null, draws: xrUI.dock.draws, pos: xrUI.dock.mesh.position.toArray(), btns: xrUI.dock.btns, W: xrUI.dock.W, H: xrUI.dock.H } : null,
      hand: { tele: XR.handTele ? { b: XR.handTele.b, sel: XR.handTele.sel } : null, kinds: XR.kinds || {}, ray: xrUI.hands.hand, ...XRD.hand },
      trig: { ...(XR.trigStats || {}), on: XR.trigPad, held: [...XR.held], cf: { ...XRD.cf } },
      occ: XR.occ ? { on: !!XR.occOn, hidden: XR.occ.hidden, tested: XR.occ.tested, rays: XR.occ.rays } : null,
      objective: { shown: xrUI.objective.mesh.visible, k: +xrUI.objective.k.toFixed(2), sig: xrUI.objective.sig }, wrist: xrUI.wrist ? { shown: xrUI.wrist.mesh.visible, looking: xrUI.wrist.looking } : null, cueSet,
      calls: XR.lastCalls, tris: XR.lastTris, animalsHidden: xrUI.cull.animalsHidden ?? null, join: XR.joinLog || null, atlas: XR.atlasLog || null, atlasStats: xrAtlasStats(), array: XR.array ? { ...XR.array, restore: undefined } : null, move: XR.moveMode, tele: XR.teleAim ? XR.teleAim.toArray().map((x) => +x.toFixed(2)) : null, ringShown: xrUI.tele.g.visible, pos: player.pos.toArray().map((x) => +x.toFixed(2)) },
    cardLight: () => atmo?.cardLight ? (({ by, ...r }) => ({ ...r, species: by.size }))(atmo.cardLight) : null,   // card_light (2026-11-29)
    atmo: () => atmo && { counts: atmo.counts, impostors: atmo.impostorLog, shafts: atmo.shafts.length, indoor: +atmo.indoor.toFixed(2), exposure: +renderer.toneMappingExposure.toFixed(3), quality: atmo.quality },
    models: () => Object.entries(figures).filter(([, f]) => f.model).map(([id, f]) => ({ id, base: f.baseName, once: f.once?.getClip().name || null,
      weight: +(f.baseAction?.getEffectiveWeight() ?? 0).toFixed(2), clips: Object.keys(f.clips) })),
    setEra: (e) => { setEra(e); return atmo && { era: atmo.era, fog: !!scene.fog, dust: atmo.dust?.visible ?? null, rays: atmo.rays?.enabled ?? null, sun: sunDir.toArray().map(v => +v.toFixed(3)) }; },   // the era without the jump's effects (captures)
    teleport: (x, z, faceDeg) => { turn = null;   // onto the floor at about the current level (inside stays inside), else the highest
      const f = walker && (walker.floorAt(x, player.pos.y - PL.eye_m + 0.6, z) || walker.col.raycast(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0), 400)?.point);
      player.pos.set(x, (f ? f.y : 0) + PL.eye_m, z); if (faceDeg !== undefined) { player.yaw = -rad(faceDeg); player.pitch = -0.05; } },
    openDoor: () => openDoor(),
    prefetch: () => ({ fetched: presentFetched, done: presentFetchDone, url: presentPrefetchUrl }),   // the next page's model, prefetched (XR repair 2026-11-29)
    // the headset's text (VR presentation pass, 2026-11-29): what each panel holds, and a panel's canvas as a PNG (the checks' pictures)
    xrText: () => xrUI && { panel: { shown: xrUI.panel.mesh.visible, k: xrUI.panel.content, layout: xrUI.panel.layout, used: xrUI.panel.used, h_m: +xrUI.panel.height_m.toFixed(3), draws: xrUI.panel.draws, rows: xrUI.panel.rows },
      picture: { shown: xrUI.picture.mesh.visible, img: xrUI.picture.shown || null, src: xrUI.picture.src, h_m: +xrUI.picture.height_m.toFixed(3) },
      caption: { shown: xrUI.caption.mesh.visible, mode: xrUI.caption.mode, text: xrUI.caption.text || '', k: +xrUI.caption.k.toFixed(2), pos: xrUI.caption.mesh.position.toArray().map((v) => +v.toFixed(2)) },
      guide: { shown: xrUI.guideCap.mesh.visible, mode: xrUI.guideCap.mode, text: xrUI.guideCap.text || '' },
      card: { shown: xrUI.card.mesh.visible, text: xrUI.card.text || '' }, label: { shown: xrUI.label.mesh.visible, sig: xrUI.label.text }, book: xrUI.book.state() },
    xrCanvas: (name) => { if (name === 'bookPage') return xrUI?.book.pageCanvas().toDataURL('image/png'); const o = xrUI?.[name]; if (!o?.canvas) return null; const c = document.createElement('canvas'); const h = o.used || o.canvas.height;
      c.width = o.canvas.width; c.height = h; c.getContext('2d').drawImage(o.canvas, 0, 0, o.canvas.width, h, 0, 0, o.canvas.width, h); return c.toDataURL('image/png'); },
    arrival: (holdS) => arrival(holdS),
    gameT: () => gameT,
    // the frame profiler (xrprof.js): a window's summary, a labelled moment, a fresh start; the build it reports
    prof: (ms = 2000) => PROF?.summary(ms) || null, ident: () => xrIdent(), profMark: (l) => PROF?.mark(l), profReset: () => { if (PROF) PROF.reset(); }, build: () => BUILD,
    profCanvases: () => xrUI && Object.fromEntries(Object.entries({ panel: xrUI.panel, picture: xrUI.picture, caption: xrUI.caption, guideCap: xrUI.guideCap, card: xrUI.card, label: xrUI.label, objective: xrUI.objective, wrist: xrUI.wrist, hud: xrUI.hud,
      bookSheet: xrUI.book?.sheet, bookPage: xrUI.book?.page }).filter(([, o]) => o).map(([k, o]) => { const c = o.canvas || o.c; return [k, { w: c?.width, h: c?.height, draws: o.draws ?? null }]; })),
    jump: (to = 'present') => { timeShift(to); return { to, baked_page: PRESENT_PAGE }; },   // the time jump, as the door runs it
    eggs: () => eggClusters.map(c => ({ n: c.n, flag: c.flag, knocked: store.has(c.flag), visible: c.egg.visible, at: c.at.toArray().map(v => +v.toFixed(2)), stem: !!c.stem, name: c.egg.name, pos: c.home.toArray().map(v => +v.toFixed(3)) })),
    knockEgg: (n) => knockEgg(n),
    wildlife: () => wildlife && { ...wildlife.stats(), items: wildlife.positions() },
    wildlifeFreeze: (on = true) => { wildlife?.freeze(on); return !!wildlife; },
    wildlifeFlyover: () => { wildlife?.flyoverNow(); return !!wildlife; },
    // nothing solid between two points on the era's collision (the sparrows' flight test)
    lineClear: (a, b) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length(); if (L < 1e-3) return true;
      const h = walker.col.sight(A, d.divideScalar(L), L); return !h || `${h.mesh.name}|${h.mesh.parent?.name || ''}|t ${h.t.toFixed(2)} of ${L.toFixed(2)}|n ${h.normal.y.toFixed(2)}`; },
    wildlifeMats: () => { const out = []; wildlife?.group.traverse(o => { if (o.isMesh && o.material.map && out.length < 6) { const m = o.material; out.push({ n: o.name || o.parent?.name, type: m.type, color: m.color?.toArray().map(v => +v.toFixed(3)), map: !!m.map, env: !!m.envMap, envI: m.envMapIntensity, emissive: m.emissive?.toArray(), tm: m.toneMapped, fog: m.fog, lm: !!m.lightMap }); } }); return { out, exposure: renderer.toneMappingExposure, toneMapping: renderer.toneMapping, sunI: sun.intensity, hemiI: hemi.intensity, envScene: !!scene.environment }; },
    floorAt: (x, z, y) => { const f = walker?.floorAt(x, y ?? player.pos.y - 0.32, z); return f && { y: +f.y.toFixed(3), mesh: f.mesh?.name, parent: f.mesh?.parent?.name }; },   // what a creature would stand on
    nodeNames: (re) => { const out = []; ENV?.scene.traverse(o => { if (new RegExp(re, 'i').test(o.name)) out.push(o.name); }); return out.slice(0, 60); },
    // the sound now (the checks, 2026-11-25): the background's loops and buses, the spot sounds, the last slots played, and
    // the output's level (an AnalyserNode on the game's output, ~0.7 s window, dBFS RMS and peak)
    sound: () => {
      const c = sound.ctx;
      if (c && !meter) { meter = c.createAnalyser(); meter.fftSize = 32768; sound.out.connect(meter); }
      let lvl = null;
      if (meter) { const b = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(b); let s2 = 0, pk = 0; for (const v of b) { s2 += v * v; pk = Math.max(pk, Math.abs(v)); }
        lvl = { rms_dbfs: +(10 * Math.log10(s2 / b.length + 1e-20)).toFixed(1), peak_dbfs: +(20 * Math.log10(pk + 1e-10)).toFixed(1) }; }
      return { t: c ? +c.currentTime.toFixed(2) : null, ctx: c?.state || null, out: lvl, music: music.snapshot?.(), spots: sceneSound?.snapshot() || null, played: sound.log.slice(0, 8),
        loaded: Object.keys(sound.buffers).filter((k) => /^stl_|cicada|time_shift_bed/.test(k)) };
    },
    soundNodes: () => ({ ctx: sound.ctx, out: sound.out }),
    spotForce: (name, on) => sceneSound?.force(name, on),   // (the listening mix: a MediaStreamDestination on the output)
    musicNow: () => { startMusic(); return { running: music.running, era: music.era, cicadas: !!music.cicadaSrc, cicadaFile: !!sound.buffers?.cicada_bed, floor: !!sound.buffers?.stl_floor_a, chirps: sound.buffers?.sparrow_chirp?.length || 0, flushTakes: sound.buffers?.sparrow_flush?.length || 0, doveTakes: sound.buffers?.dove_wings?.length || 0 }; },   // starts the background as a click would (headless checks)
    snails: () => snails.map(m => ({ name: m.name, pos: m.position.toArray().map(v => +v.toFixed(3)) })),   // as the Knock prompt does (2026-11-17)
    walks: () => walkers.map(w => ({ id: w.id, state: w.state, i: w.i, of: w.route.length, at: w.route[w.i]?.name, stop: w.route[w.i]?.stopNo, pos: w.f.group.position.toArray().map(v => +v.toFixed(2)) })),
    keymap: () => keymap?.state() ?? null,
    keymapCost: (n = 60) => { if (!keymap) return null; const t0 = performance.now(); for (let i = 0; i < n; i++) keymap.drawMini(); return +((performance.now() - t0) / n).toFixed(3); },   // ms per small-map redraw
    view: () => ({ yaw: +player.yaw.toFixed(3), pitch: +player.pitch.toFixed(3), walk_m_s: PL.walk_m_s, run: PL.run_multiplier, steps: stepCount, brushes: brushCount, clinks: carryCount, pos: player.pos.toArray().map(v => +v.toFixed(3)) }),
    brushAt: (x, z) => (brushAt ? brushAt(x ?? player.pos.x, z ?? player.pos.z) : undefined),   // the tall cover's sound at a point (undefined: the scene has none; null: none there)
  };
  // ---- GUIDE (missions, 2026-11-27) ---- the mission list for the checks and for the ending's card (missions.summary());
  // guide: the line on screen as it stands, the toggle, the notebook's pages
  window.__test.missions = missions;
  window.__test.guide = { on: () => nxOn(), toggle: () => nxToggle(), line: () => nxHud?.line || null, shown: () => !!nxHud && !nxHud.el.hidden,
    queue: () => nxQ.length, notebook: (tab = 0) => { notebook.open(tab); return notebook.tabs.map((t) => t.id); } };
  // ---- /GUIDE ----
  // ---- CUES (in-world guidance, 2026-11-28) ---- for the checks: __test.cues() what is shown (the line's text, the marks' places and
  // whether they show, the metres, the strip or the turn box); __test.cueSay() as the key F
  window.__test.cues = cueState; window.__test.cueSay = cueAsk; window.__test.cueWorld = cueWorld;
  // ---- /CUES ----
  // ---- PUZZLE (2026-11-27) ---- for the checks: __test.puzzle.open(), .state(), .tryPair(holder, paper), .handleKey(key); null in 1982
  window.__test.puzzle = puzzle;
  // ---- /PUZZLE ----

  // ---- ROUTE (key map, 2026-11-27) ----
  // the way to the goal on the key map (the author, after presenting: "maybe a more obvious path where to go like gta on the
  // keymap? for non gamers?"; note_by: claude, the site-plan designer). game/src/navroute.js finds it on this scene's own
  // collision (the era's walker, the walk area, the shut exit door's line and the bolted verandah door, as collide above has
  // them); game/src/keymap.js asks for it while a goal is shown and draws it. Nothing is drawn in the world.
  // ?route=0: off (the pin and the rim pointer as before) · ?route=1: also the walkable grid on the Map tab (a check) ·
  // ?routestyle=a|b|c: the line's style (ui_style.yaml keymap.route.styles)
  if (keymap && ENV && walker && params.get('route') !== '0') {
    const { NavRoute } = await import('../src/navroute.js?v=20261130w');
    const simA = new THREE.Vector3(), simB = new THREE.Vector3();
    walkNav = new NavRoute({   // (people's walks, wayAround: the same grid rules and walked check, no walk area, no blocked people)
      walker: () => walker, feet: () => player.pos.y - PL.eye_m, area: () => null,
      // (r35, 2026-12-09; note_by: claude) a person's body, not the player's 0.2 m: her line up the road kept 0.2 m off the parked
      // taxi and passed its corner 0.23 m from her middle (her side rays met veh_taxi_1). ?navbody=0.2: as the play-fix
      body_m: +(params.get('navbody') || 0.3),
      ...(params.get('routecheck') === '0' ? {} : {
        simFrom: (x, z, feet) => { const f = walker.floorAt(x, feet, z); return f ? [x, f.y + PL.eye_m, z] : null; },
        simStep: (p, tx, tz, len) => { const dx = tx - p[0], dz = tz - p[2], d = Math.hypot(dx, dz) || 1, k = Math.min(len, d) / d;
          simA.set(p[0], p[1], p[2]); simB.set(p[0] + dx * k, p[1], p[2] + dz * k); collideSim(simB, simA); p[0] = simB.x; p[1] = simB.y; p[2] = simB.z; },
      }),
    });
    const nav = new NavRoute({
      walker: () => walker, feet: () => player.pos.y - PL.eye_m,
      area: () => { const a = area(); return a ? { poly: a.poly, underRoof: !!a.under_roof, reach: a.poly ? null : (x, z) => reach(a, x, z) } : null; },
      // the found line is walked before it is drawn, on the collision the player is moved by (collide above): navroute.js _check
      // (2026-11-28, the author: "fix route"; about 1 line in 25 crossed something the walker stops at). ?routecheck=0: as before
      ...(params.get('routecheck') === '0' ? {} : {
        simFrom: (x, z, feet) => { const f = walker.floorAt(x, feet, z); return f ? [x, f.y + PL.eye_m, z] : null; },
        simStep: (p, tx, tz, len) => { const dx = tx - p[0], dz = tz - p[2], d = Math.hypot(dx, dz) || 1, k = Math.min(len, d) / d;
          simA.set(p[0], p[1], p[2]); simB.set(p[0] + dx * k, p[1], p[2] + dz * k); collideSim(simB, simA); p[0] = simB.x; p[1] = simB.y; p[2] = simB.z; },   // (no side effects: collideSim)
      }),
      blocked: (ax, az, bx, bz) => {
        // the shut exit door's line; in 1982 also the open one (2026-11-30, the author: "we can only go through the corridor"):
        // walking out through it is the time jump, so it is never a way in, nor a way on to anywhere else
        if ((!door.open || era !== 'present') && door.cfg?.line !== false && Math.abs((bx - doorAt.x) * doorL.x + (bz - doorAt.z) * doorL.z) < 1.4) {
          const sa = (ax - doorAt.x) * doorF.x + (az - doorAt.z) * doorF.z, sb = (bx - doorAt.x) * doorF.x + (bz - doorAt.z) * doorF.z;
          if (sa <= 0 ? sb > -walker.r : sb < walker.r) return true;
        }
        const DL = sceneFile.deferred_cast?.lock;   // the bolted verandah door, until the entrance film has played
        if (DL && deferOn && !store.has(sceneFile.entrance_film?.flag || 'game.seen_entrance_film')) {
          if (bx > DL.box.E[0] - 828000 && bx < DL.box.E[1] - 828000 && bz > 841430 - DL.box.N[1] && bz < 841430 - DL.box.N[0]) return true;
        }
        // the standing people are solid to the player (collide: 0.55 m, only towards them), so the line goes round them too
        // (2026-11-28, the coordinator's follow-the-guidance test: from beside the old villager the line to the east door ran
        // straight through him). Not the walkers (they are brushed past), and not whoever stands at the line's own end
        // (not for the first metre from where the player stands, 2026-11-28: a player 0.55 to 0.7 m from someone, against a
        // wall, had no step the line could take; the walked check of the line keeps that metre honest)
        if (Math.hypot(ax - navFrom[0], az - navFrom[1]) < 1.0) return false;
        for (const f of Object.values(figures)) {
          if (f.routeBody || !here(f)) continue;
          const fx = f.group.position.x, fz = f.group.position.z, d = Math.hypot(bx - fx, bz - fz);
          if (d >= 0.7 || d >= Math.hypot(ax - fx, az - fz)) continue;
          if (navTo.some(([tx, tz]) => Math.hypot(tx - fx, tz - fz) < 1.3)) continue;
          return true;
        }
        return false;
      },
    });
    let navTo = [], navFrom = [1e9, 1e9];   // where the search in hand is going (the people there are not in its way), and where from
    if (PROF) {   // the route search's time (prof 'nav'; its start, the nearest walkable points walked to, also 'navstart'): wherever it
      // runs, a slice in XR.flush (its requestAnimationFrame) or a question from the key map's update
      const run0 = nav._run.bind(nav), begin0 = nav._begin.bind(nav);
      nav._run = (...a) => { const t = performance.now(); try { return run0(...a); } finally { PROF.add('nav', performance.now() - t); } };
      nav._begin = (...a) => { const t = performance.now(); try { return begin0(...a); } finally { PROF.add('navstart', performance.now() - t); } };
    }
    store.onChange(() => { nav.touch(); walkNav?.touch(); });   // a door opened, a state swapped: the next search asks the collision afresh
    // a goal with dest: walkable ground inside: an exact search (navroute.js opts.exact), no "nearest ground in sight" ending
    keymap.routeFor = (from, to) => { navTo = to || []; navFrom = from; return nav.route(from, to, { exact: !!(goalDef?.dest && keymap.goal?.en === goalDef.en) }); };
    // where the goal really is while its pin stands at a via point (goalTick's viaPts): the goal's own at:, read as goalTick reads it
    // dest: [markers] on a goal (2026-11-30): the way runs there instead of to at: (the pin stays at at:): the east door's
    // inside, door_exit_in
    keymap.routeDest = (G) => (goalDef && goalDef.en === G.en ? [].concat(goalDef.dest || goalDef.at || []).filter((a) => typeof a === 'string' || !test(a.unless, S.id, store))
      .map((a) => targetPos(typeof a === 'string' ? a : a.at)).filter(Boolean).map((p) => [p.x, p.z]) : null);
    if (['a', 'b', 'c', 'd'].includes(params.get('routestyle'))) keymap.routeStyle = params.get('routestyle');
    if (/^[a-z]+$|^[0-9a-f]{6}$/.test(params.get('routecolour') || '')) keymap.routeColour = /^[0-9a-f]{6}$/.test(params.get('routecolour')) ? `#${params.get('routecolour')}` : params.get('routecolour');   // on trial (2026-11-28): red | blue | violet | magenta, or six hex digits
    if (params.get('routefade') === '0') keymap.routeFade = false;
    if (['white', 'none', 'same'].includes(params.get('routeoutline'))) keymap.routeOutline = params.get('routeoutline');
    if (['arrow', 'blip', 'none'].includes(params.get('routerim'))) keymap.routeRim = params.get('routerim');
    if (['bottom', 'all', 'none'].includes(params.get('routerimout'))) keymap.routeRimOut = params.get('routerimout');   // the band across the rim (2026-11-30)
    if (['target', 'dot', 'halo'].includes(params.get('routegoal'))) keymap.routeGoalMark = params.get('routegoal');
    if (params.get('route') === '1') keymap.routeDebug = () => nav.debug();
    Object.assign(window.__test, {
      nav,
      // checks: a goal at (x, z) by hand; the player put at (x, z); a search at once with its cost; the found line walked on
      // the real collision (collide, 0.1 m steps, as the game moves; the player is not moved): does it arrive?
      // (routeGoal holds its goal against goalTick's own, keymap.goalHold, until routeGoal(null); routeAt: a cast id's or marker's x, z)
      routeLook: (o) => { Object.assign(keymap, o); if (o.routeGoalMark && cueStrip) { cueStrip.mark = o.routeGoalMark; cueStrip.key = -1; } keymap.drawMini(); return keymap.state().route; },   // checks: { routeColour, routeFade, routeStyle } (2026-11-28)
      routeGoal: (x, z, en = 'the test goal', sub = '') => { keymap.goalHold = false; keymap.setGoal(x === null ? null : { en, sub, pts: [[x, z]] }); keymap.goalHold = x !== null; },
      routeAt: (name) => { const p = targetPos(name); return p ? [+p.x.toFixed(2), +p.z.toFixed(2)] : null; },
      // (routePlace's height: given, else the ground the finder already knows there (a slope: Shek Tsai Leng), else from 1.2 m above the feet)
      routePlace: (x, z, faceDeg, y) => { const f = walker.floorAt(x, y ?? nav.yNear(x, z) ?? player.pos.y - PL.eye_m + 1.2, z); if (!f) return null; turn = null; player.pos.set(x, f.y + PL.eye_m, z);
        if (faceDeg !== undefined) { player.yaw = -rad(faceDeg); player.pitch = -0.05; } return player.pos.toArray().map((v) => +v.toFixed(2)); },
      routeTo: (x, z) => { navTo = [[x, z]]; navFrom = [player.pos.x, player.pos.z]; return nav.route([player.pos.x, player.pos.z], [[x, z]], {}); },   // in slices, as the key map asks (Quest r4 checks)
      routeNow: (x, z, fromX = player.pos.x, fromZ = player.pos.z, feet, exact = false) => { navTo = [[x, z]]; navFrom = [fromX, fromZ]; return nav.routeNow([fromX, fromZ], [[x, z]], { ...(feet === undefined ? {} : { feet }), exact }); },
      routeWalk: (pts, feet = player.pos.y - PL.eye_m) => {
        const f = walker.floorAt(pts[0][0], feet, pts[0][1]); if (!f) return { ok: false, why: 'no floor at the start' };
        const p = new THREE.Vector3(pts[0][0], f.y + PL.eye_m, pts[0][1]); let off = 0;
        for (const [x, z] of pts.slice(1)) {
          const d = new THREE.Vector3(x - p.x, 0, z - p.z), n = Math.max(1, Math.ceil(d.length() / 0.1)); d.divideScalar(n);
          for (let i = 0; i < n; i++) { const prev = p.clone(); p.add(d); collideSim(p, prev); }
          const o = Math.hypot(p.x - x, p.z - z); if (o > off) off = o;
          if (o > 1.5) return { ok: false, stuck_at: [+p.x.toFixed(2), +p.z.toFixed(2)], wanted: [x, z] };
        }
        const e = pts[pts.length - 1];
        return { ok: true, end_gap_m: +Math.hypot(p.x - e[0], p.z - e[1]).toFixed(2), max_off_m: +off.toFixed(2) };
      },
    });
  }
  // ---- /ROUTE ----
}

main().catch((e) => {
  console.error(e);
  LS.fail(e);   // the cause and Retry on the loading screen (2026-11-20)
  banner.hidden = false;
  banner.textContent = `Could not start: ${e.message}`;
});
