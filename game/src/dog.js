// Her dog in Shek Tsai Leng, and dog B crossing the square (the author, 2026-11-25: "go with the labrador").
//
// The model: game/assets/wildlife/stl_dog.glb, "Labrador Dog" by kenchoo (Sketchfab, CC BY 4.0), after "Dog" by all of
// life (CC BY 4.0); recoloured black and tan after the Hang Tau dog (brief 17.5, A2), reshaped toward a village mongrel,
// reduced and animated for this project (tools/blender/prep_stl_dog.py, anim_stl_dog.py). Dog B is the same model with
// the all-black coat (stl_dog_black.webp), after the Ho Sheung Heung gate dog (B1-B3). Tier: analogue (the model and the
// motion); her dog as a character: dramatised (docs/stl_life_review_2026-11-15.md row 2). Epoch: present.
//
// Her dog (docs/stl_life_review_2026-11-15.md row 2; brief 17.5's Hang Tau rhythm):
//   lie at spot_stl_dog, breathing, an ear flick  -> the player within alert_m (8): head up, watches (lie_alert, lie_up)
//   -> the player comes within greet_m (3.2), or stops within stop_m (5) for stop_s (1.5): gets up (stand_up), trots or walks to near_m
//   (1.5), sniffs and wags (sniff + the wag layer)  -> follows follow_m (2.5) behind on the player's own trail, never
//   beyond leash_m (20) from its spot; stands (idle) when the player stops, sits after sit_after_s
//   -> the player beyond the leash or far away for home_after_s: walks back, lies down (lie_down), lies.
//   Passers-by who don't stop get no reaction past the head lift (17.5 "ignore"); it never barks (17.5 "silent").
//   cfg.follow: false keeps it to the Hang Tau behaviour (greets, then wanders back and sits) - an author decision.
//   talk(on, pos): while the player talks to the resident it goes to her side and sits.
//   lead() (the wayfinding, the author approved 2026-11-25: "build the dog wayfinding"): after the player's talk with her, it
//   trots ahead along a route of the scene file (cfg.lead.path: path_<who>_* markers, the movers' way from her door to the
//   square, planned round obstacles at load as dog B's crossing), stops at each of cfg.lead.stops and whenever it is more
//   than ahead_m in front, looks back and waits (wagging) for the player to come within come_m, trots on; at cfg.lead.to (the
//   square) it goes back to its normal behaviour, its leash now measured from there. A player who stays far away
//   (give_up_m for give_up_s) is given up on: it goes home. Tier dramatised (a staged behaviour).
//   It barks once, at its first stop (the author, 2026-11-25; onBark(pos), the page's sound hook; the brief's 17.5 "silent" otherwise).
//   ITS NOSE, NOT ITS MOUTH (2026-11-28): the model's mouth does not open (no jaw bone; the source's jaw shape key was dropped in
//   the reduction, tools/blender/prep_stl_dog.py), so it does not pant. The author asked for panting ("dog footsteps or
//   panting?"), chose a pant on the audition page ("dog mouth a"), and then, having read there that the mouth cannot open,
//   chose this instead: "ok you can do sniffs for the dog as you recommend". Two hooks for the page's sound (game/src/sound.js
//   dog_sniff, dog_huff; placed by scenesound.js playRecipe; ?dogsniff=0 leaves them out):
//     onSniff(pos, b)  either dog, while its sniff clip plays (her dog greeting the player; dog B at the end of its
//                      crossing): once on each bob of the clip's head, seven a second in bursts (tick()); b: the burst's strength
//     onHuff(pos)      her dog, 0.4 s after it stops to wait while leading (not at the stop where it barks; at most once
//                      in cfg.lead.huff.cooldown_s, 8 s)
//   heel: when its owner (the page sets dog.owner = her figure's group) walks away from where it stays, it walks at her side,
//   a little behind; when she is gone from sight, so is it (her goodbye: she walks out, 2026-11-25).
//   stay(at, from): the emptied state (the author, 2026-11-25: her dog stays beside her): at her side, sitting, watching.
// Dog B (brief D12, s. 10): hidden until the player enters zone_square_mouth (the marker's disc, as the page's zones), then
//   walks path_dog_000..002 once at its speed (extras speed_mps, else cfg), and at the end sniffs and lies down (at_end: lie)
//   or goes out of sight (at_end: hide).
//
// Movement is on the real collision: each dog has its own Walker (game/src/collider.js, the player's own sliding move)
// with a dog's body (r 0.2 m, 0.62 m tall), so it never passes through walls; its paws stay planted because the clip's
// speed is matched to the distance actually moved (the clips' extras speed_mps: walk 0.9, trot 1.7). Light: as the people
// (atmosphere.js lightPerson, peopleShadows) - the hook lines are in the page; see installDogs() for the test page.
// Units: metres, three.js space (X = E - 828000, Z = 841430 - N). note_by: claude.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Walker } from './collider.js?v=20261210r37';

// (Quest r4, 2026-11-30; note_by: claude; the author's Quest: Shek Tsai Leng never left its loading page) THE DOGS' LOAD IN
// SLICES: her dog's search for open ground near her marker, her lead's way and dog B's crossing ran as one synchronous stretch
// (13-78 s at a Quest-like 6x slower CPU, the page frozen, its stall watch too). The same searches, as generators: at load
// driven a few milliseconds at a time with the page answering between (runSliced); the same work, the same results; the dogs
// are ready when all of it is done. plan() at play (a replan) is the same search run through at once (runSync), as before
const SLICE_MS = 8;
// (r32 candidate, 2026-12-09; note_by: claude) the page's frame profiler (xrprof.js), for the dogs' own sections: d.agents (each dog's
// update), inside it d.move (a step on the walker), d.clear (the straight-line test), d.mixer (the clips), d.look (the head toward
// the player); d.sep (people solid to the dogs). Measurement only
let PROF = null;
export function dogProf(p) { PROF = p; }
// (r32 candidate) the head's look without the hierarchy rebuilt twice a frame: the old lookAt updated the dog's whole tree
// (every bone and mesh) and then each neck bone's subtree, every frame its look was on, though the renderer updates every
// world matrix before it draws. Now only what the turn reads: the dog's own matrix and each neck bone's chain (as
// getWorldQuaternion does), with scratch vectors instead of new ones each frame. The same rotations. ?dogfast=0: as before
const DOG_FAST = typeof location === 'undefined' || new URLSearchParams(location.search).get('dogfast') !== '0';
// (r32 candidate, 2026-12-09; note_by: claude; the author's Quest r31: a.dogs 4.67 ms a frame on average, the longest frame
// 454 ms) THE SEARCHES AT PLAY IN SLICES: a way searched during play (home after the lead, the lead's first leg, a replan
// when stuck) ran in one frame: measured, emulated at CPU x4, 406-1145 ms for the way home after a lead given up. Now each
// runs at most PLAN_MS a frame (the same search, the same way), the dog standing (idle) until it has its way. And after a
// lead given up, the way home is the lead's own way backwards when the dog is still on it (within 3 m), as after a lead
// finished: the search only joins the dog to it and its start to the dog's spot. ?dogplan=sync: in one frame, as before
const DOG_PLAN_SYNC = typeof location !== 'undefined' && new URLSearchParams(location.search).get('dogplan') === 'sync';
// (2026-12-09) dog B rests in sight at its start, then gets up: ?dogrest=0, the old way (hidden until the player is within 3 m of
// its start, then put there, out of the frustum but often right behind the player: "the black dog also still jumps out of nowhere")
const DOG_REST = typeof location === 'undefined' || new URLSearchParams(location.search).get('dogrest') !== '0';
const DOG_CATCH = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('dogcatch') : null;   // (2026-12-09) 'old': the heel's catch-up in view too
// (r32, 2026-12-09) A PERSON IN THE WAY: a dog the separation pushed back off a person (Dogs.separate) stands and waits while that
// person is still ahead of it, instead of walking into them every frame and being pushed back (two collision moves a frame, ~1.5
// ms emulated at CPU x4, for as long as the person stands there: up to the 40 s give-up on the way home). ?dogwait=0: as before
const DOG_WAIT = typeof location === 'undefined' || new URLSearchParams(location.search).get('dogwait') !== '0';
const PLAN_MS = 3;
const _lk = { v: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), ax: new THREE.Vector3(), rt: new THREE.Vector3(), q: new THREE.Quaternion(), wq: new THREE.Quaternion(), inv: new THREE.Quaternion() };
export async function runSliced(gen, tr = null) {
  let r, t = performance.now();
  for (;;) {
    const u0 = performance.now(); r = gen.next(); const um = performance.now() - u0;
    // (r23 trace, 2026-12-07; note_by: claude) units run between yields and the longest one, with the phase it fell in: a unit
    // that runs long freezes the page however the slices are cut (the r22 Quest stall's "her dog" line, still unexplained)
    if (tr) { tr.units++; if (um > tr.longest_ms) { tr.longest_ms = +um.toFixed(1); tr.longest_phase = tr.phase; } }
    if (r.done) break;
    if (performance.now() - t > SLICE_MS) { if (tr) tr.slices++; await new Promise((res) => setTimeout(res, 0)); t = performance.now(); }
  }
  return r.value;
}
// (r23 trace) per-phase wall time and the collision queries it made (rays, box queries, candidates gathered, exact tests), so a
// phase that is slow because of the collision shows which queries; told to the page's loading record as it starts (onPhase)
function trPhase(dog, name) {
  const tr = dog.tr; if (!tr) return;
  const C = dog.walker?.col?.stats, now = performance.now(), snap = C ? { ...C } : null;
  const cur = tr.phases[tr.phases.length - 1];
  if (cur && !cur.ms) { cur.ms = +(now - cur.t0).toFixed(1); if (snap && cur.s0) for (const k of Object.keys(snap)) cur[k] = snap[k] - (cur.s0[k] || 0); delete cur.t0; delete cur.s0; }
  if (name) { tr.phase = name; tr.phases.push({ name, t0: now, s0: snap }); try { dog.onPhase?.(name); } catch (e) { /* diagnostics only */ } }
}
function runSync(gen) { let r; while (!(r = gen.next()).done); return r.value; }

export const DOG_TIER = 'analogue: "Labrador Dog" by kenchoo after "Dog" by all of life (CC BY 4.0), recoloured, reduced and animated; behaviour after the Hang Tau dog (MVI_4850, 19 Jul 2026); her dog dramatised';
const DEF = {
  model: 'game/assets/wildlife/stl_dog.glb',
  her_dog: { spot: 'spot_stl_dog', reach_from: 'spot_stl_resident', alert_m: 8, greet_m: 3.2, stop_m: 5, stop_s: 1.5, near_m: 1.5, sniff_s: 2.6, follow: true, follow_m: 2.5,
    leash_m: 20, home_after_s: 6, sit_after_s: 9, calm_s: 10,
    lead: null },   // { path, from?, to, stops: [marker], ahead_m: 6, come_m: 3.5, speed_mps: 1.7, pause_s: 1.2, give_up_m: 25, give_up_s: 20 }
  dog_b: { path: 'dog', texture: 'game/assets/wildlife/stl_dog_black.webp', trigger: 'zone_square_mouth', trigger_r: null, speed_mps: 1.2, at_end: 'lie' },
};
const WALK_MAX = 1.3;   // above this the dog trots
const TAU = Math.PI * 2;
const angTo = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const yawOf = (dx, dz) => Math.atan2(dx, dz);   // the model faces +Z

// one dog: model, mixer, walker, a small state machine
class Dog {
  constructor(gltf, meta, { name, col, scene, coat = null }) {
    this.name = name;
    this.meta = meta;
    this.group = new THREE.Group();
    this.group.name = `dog:${name}`;
    this.model = gltf.scene;
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      o.material = o.material.clone();
      o.material.metalness = 0;
      if (coat) { o.material.map = coat; o.material.needsUpdate = true; }
    });
    this.group.add(this.model);
    scene.add(this.group);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
    // the wag: tail tracks only, additive over whatever plays
    const wag = this.clips.wag;
    if (wag) {
      // (cloned: the loader shares one array between identical accessors, e.g. every constant scale track of every clip, and
      // makeClipAdditive rewrites values in place: without the copy, every bone's scale went to 0 - a black blot, 2026-11-25)
      const tailOnly = new THREE.AnimationClip('wag_add', wag.duration, wag.tracks.filter((t) => /^Tail\d\.quaternion$/.test(t.name)).map((t) => t.clone()));
      THREE.AnimationUtils.makeClipAdditive(tailOnly);
      this.wagAct = this.mixer.clipAction(tailOnly);
      this.wagAct.blendMode = THREE.AdditiveAnimationBlendMode;
      this.wagAct.setEffectiveWeight(0); this.wagAct.play();
    }
    this.wagW = 0; this.wagWant = 0;
    this.cur = null; this.curName = null;
    this.walker = col ? new Walker(col, { r: 0.2, eye: 0.5, step: 0.22, head: 0.62 }) : null;
    this.pos = new THREE.Vector3();   // feet
    this.yaw = 0;
    this.speed = 0;
    this.state = 'off';
    this.t = 0;   // time in state
    this.neck = ['Neck2', 'Neck3', 'Head'].map((n) => this.model.getObjectByName(n)).filter(Boolean);
    this.look = { yaw: 0, pitch: 0, on: 0 };
    this.trail = [];
    this.log = [];
  }

  play(name, { fade = 0.3, once = false, timeScale = 1 } = {}) {
    const clip = this.clips[name];
    if (!clip) return null;
    if (this.curName === name && this.cur) { this.cur.timeScale = timeScale; return this.cur; }
    const a = this.mixer.clipAction(clip);
    a.reset(); a.timeScale = timeScale; a.enabled = true;
    a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    a.clampWhenFinished = once;
    a.setEffectiveWeight(1);
    if (this.cur) a.crossFadeFrom(this.cur, fade, false); else a.play();
    a.play();
    this.cur = a; this.curName = name;
    return a;
  }

  done() { return !this.cur || !this.cur.isRunning() || (this.cur.loop === THREE.LoopOnce && this.cur.time >= this.cur.getClip().duration - 1e-3); }

  place(x, y, z, yaw) {
    this.pos.set(x, y, z); this.yaw = yaw;
    if (this.walker) { const f = this.walker.floorAt(x, y + 0.3, z); if (f) this.pos.y = f.y; }
    this.sync();
  }

  sync() { this.group.position.copy(this.pos); this.group.rotation.y = this.yaw; }

  setState(s) { if (this.state !== s) this.job = null; if (this.state !== s && s === 'heel') this.heelTrail = null; if (this.state !== s) { this.log.push(`${this.state}->${s}`); if (this.log.length > 40) this.log.shift(); } this.state = s; this.t = 0; }

  // a way from a to b for this dog's body: A* on a 0.35 m grid, each step tested as the walker steps (no wall crossed, a
  // floor within a step, the body clear); then shortened where a straight line is clear. When b can't be reached, the way
  // to the nearest point found. Points as Vector3 (feet)
  plan(a, b, maxExp = 3000) {   // (r32 candidate: each search at play timed, d.plan and planTimes; a measurement only)
    PROF?.b('d.plan'); const t0 = performance.now();
    try { return runSync(this.planGen(a, b, maxExp)); }
    finally { PROF?.e('d.plan'); (this.planTimes ||= []).push(+(performance.now() - t0).toFixed(1)); if (this.planTimes.length > 40) this.planTimes.shift(); } }
  // a search run a slice at a time (key: 'job', or 'leadJob'): undefined while it runs, then its way
  planStep(key = 'job') {
    const g = this[key]; if (!g) return undefined;
    PROF?.b('d.plan'); const t0 = performance.now(); let r;
    try { while (!(r = g.next()).done) if (!DOG_PLAN_SYNC && performance.now() - t0 > PLAN_MS) { this[key + 'Ms'] = (this[key + 'Ms'] || 0) + performance.now() - t0; this[key + 'N'] = (this[key + 'N'] || 0) + 1; return undefined; } }
    finally { PROF?.e('d.plan'); }
    const ms = (this[key + 'Ms'] || 0) + performance.now() - t0, n = (this[key + 'N'] || 0) + 1;
    this[key] = null; this[key + 'Ms'] = 0; this[key + 'N'] = 0;
    (this.planTimes ||= []).push(`${ms.toFixed(1)} ms/${n} fr`); if (this.planTimes.length > 40) this.planTimes.shift();
    return r.value;
  }
  *planGen(a, b, maxExp = 3000) {
    const W = this.walker;
    if (!W) return [b.clone()];
    const S = 0.35, key = (x, z) => `${Math.round(x / S)},${Math.round(z / S)}`;
    const open = [{ p: a.clone(), g: 0, f: a.distanceTo(b), k: key(a.x, a.z), from: null }], seen = new Map([[open[0].k, open[0]]]);
    let best = open[0], bestD = Infinity;
    const dir = new THREE.Vector3();
    for (let n = 0; open.length && n < maxExp; n++) {
      yield null;
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const c = open.splice(bi, 1)[0];
      const dB = Math.hypot(c.p.x - b.x, c.p.z - b.z);
      if (dB < bestD) { bestD = dB; best = c; }
      if (dB < S * 0.75) break;
      for (let k = 0; k < 8; k++) {
        const ang = k * Math.PI / 4, L = k & 1 ? S * Math.SQRT2 : S;
        dir.set(Math.sin(ang), 0, Math.cos(ang));
        const x = c.p.x + dir.x * L, z = c.p.z + dir.z * L, kk = key(x, z);
        const g = c.g + L;
        const old = seen.get(kk);
        if (old && old.g <= g) continue;
        if (W.wallHit(c.p, c.p.y, dir, L)) continue;
        const feet = W.stand(x, c.p.y, z);
        if (feet === null) continue;
        const node = { p: new THREE.Vector3(x, feet, z), g, f: g + Math.hypot(x - b.x, z - b.z), k: kk, from: c };
        seen.set(kk, node); open.push(node);
      }
    }
    const pts = [];
    for (let c = best; c; c = c.from) pts.unshift(c.p);
    if (bestD < S && pts.length) pts[pts.length - 1] = new THREE.Vector3(b.x, pts[pts.length - 1].y, b.z);
    // string-pulling: skip points while the straight line (at a dog's chest height, both edges) stays clear
    const out = [pts[0]], CS = W.col?.stats, r0 = CS ? CS.rays : 0;
    let i = 0, pairs = 0, pw = 0, ts = performance.now();   // (pw: the pull's own work, the slices' gaps left out)
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !this.clearWide(pts[i], pts[j])) { j--; pairs++; pw += performance.now() - ts; yield null; ts = performance.now(); }
      pairs++; out.push(pts[j]); i = j;
    }
    // (r23 trace) the string-pull runs as ONE unit (no yields inside): its time and its rays, with the A* points it pulled
    pw += performance.now() - ts;
    this.planLog = { exp: seen.size, miss: +bestD.toFixed(2), pts: out.length, astar_pts: pts.length, pull_ms: +pw.toFixed(1),
      pull_pairs: pairs, pull_rays: CS ? CS.rays - r0 : null };
    return out.slice(1);
  }

  clearWide(a, b) {
    const col = this.walker?.col; if (!col) return true;
    const d = new THREE.Vector3(b.x - a.x, 0, b.z - a.z), L = d.length(); if (L < 0.05) return true;
    d.divideScalar(L);
    const side = new THREE.Vector3(-d.z, 0, d.x).multiplyScalar(0.18);
    for (const k of [0, 1, -1]) for (const h of [0.12, 0.35]) {
      const o = new THREE.Vector3(a.x + side.x * k, Math.max(a.y, b.y) + h, a.z + side.z * k);
      if (col.raycast(o, d, L)) return false;
    }
    return true;
  }

  // follow a planned way at a speed; true when the last point is reached. Replans (once a second at most) when stuck
  follow(route, speed, dt, goal) {
    if (this.job && this.jobFor === route) {   // a replan running: stand until it is done
      const r = this.planStep(); if (r === undefined) { this.gait(0, dt); return false; }
      route.length = 0; route.push(...r); this.replans = (this.replans || 0) + 1; this.jobFor = null;
    }
    if (!route.length) { this.gait(0, dt); return true; }
    const q = route[0];
    const before = this.pos.clone();
    const last = route.length === 1;
    const reached = this.moveToward(q.x, q.z, speed, dt, { stopAt: last ? 0.12 : 0.3, turn: 3.5 });
    if (reached || Math.hypot(q.x - this.pos.x, q.z - this.pos.z) < (last ? 0.15 : 0.35)) route.shift();
    const moved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    this.stuckT = this.blockedBy ? 0 : moved < speed * dt * 0.15 ? (this.stuckT || 0) + dt : 0;   // (waiting for a person: not stuck)
    // (r32, 2026-12-09; note_by: claude) STUCK AGAIN AFTER A REPLAN: each replan is a full search (3,000 expansions, 16 collision
    // queries each, when the goal can't be reached: ~0.3-1 s of the Quest's CPU, sliced or not). A dog the new way didn't free
    // waits longer before the next: 1.2, 2.4, 4.8, then 9.6 s; once it has made 0.6 m of headway since, back to 1.2 s.
    // (Quest r31: a.dogs 4.67 ms a frame on average but only 3.9 at p95, max 173 ms: rare, long frames.) ?dogplan=sync: as before
    if (this.replanAt && Math.hypot(this.pos.x - this.replanAt.x, this.pos.z - this.replanAt.z) > 0.6) { this.stuckN = 0; this.replanAt = null; }
    const wait = DOG_PLAN_SYNC ? 1.2 : 1.2 * 2 ** Math.min(this.stuckN || 0, 3);
    if (this.stuckT > wait && goal) { this.stuckT = 0; this.stuckN = (this.stuckN || 0) + 1; this.replanAt = this.pos.clone();
      this.job = this.planGen(this.pos.clone(), goal.clone()); this.jobFor = route; }
    return route.length === 0;
  }

  // move toward (tx, tz) at up to `speed`, turning at most turn rad/s; on the walker; the gait matches the distance moved
  moveToward(tx, tz, speed, dt, opt) { PROF?.b('d.move'); try { return this.moveToward0(tx, tz, speed, dt, opt); } finally { PROF?.e('d.move'); } }
  moveToward0(tx, tz, speed, dt, { turn = 5, stopAt = 0.05 } = {}) {
    const dx = tx - this.pos.x, dz = tz - this.pos.z, d = Math.hypot(dx, dz);
    if (d < stopAt) { this.gait(0, dt); return true; }
    const B = this.blockedBy;
    if (B) {   // pushed off a person (Dogs.separate): wait while they are still close ahead, towards where it is going
      const bx = B.x - this.pos.x, bz = B.z - this.pos.z, bd = Math.hypot(bx, bz);
      if (bd > 0.8 || Math.abs(B.y - this.pos.y) > 1.2) this.blockedBy = null;
      else if ((bx * dx + bz * dz) / Math.max(bd * d, 1e-6) > 0.3) { this.speed = 0; this.gait(0, dt); this.waitT = (this.waitT || 0) + dt; return false; }
    }
    const want = yawOf(dx, dz);
    const dy = angTo(this.yaw, want);
    this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), turn * dt);
    // slow down when facing away (a dog turns before it goes) and on arrival
    const face = Math.max(0, Math.cos(dy));
    const v = Math.min(speed, d / Math.max(dt, 1e-3), Math.max(0.35, d * 1.6)) * (0.25 + 0.75 * face);
    // ease the speed (no jumps between walk and trot)
    this.speed += (v - this.speed) * (1 - Math.exp(-dt / 0.25));
    const step = this.speed * dt;
    const prev = new THREE.Vector3(this.pos.x, this.pos.y + 0.5, this.pos.z);
    const dirv = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    // ITS NOSE (2026-12-03, the author: "the dog runs into the dolly"): the walker is a 0.2 m circle at the dog's middle, its head
    // ~0.45 m ahead of that; a ray at chest height along its heading stops it with the nose short of whatever is in front (a sack
    // truck, a drum), and following a way it then plans round (follow's replan when stuck). note_by: claude
    let fwdStep = step;
    if (this.walker && step > 0) {
      const NOSE = 0.42, hit = this.walker.col.raycast(new THREE.Vector3(prev.x, this.pos.y + 0.32, prev.z), dirv, NOSE + step);
      if (hit && hit.t < NOSE + step) fwdStep = Math.max(0, hit.t - NOSE);
    }
    const p = prev.clone().addScaledVector(dirv, fwdStep);
    if (this.walker) this.walker.move(p, prev);
    const moved = Math.hypot(p.x - prev.x, p.z - prev.z);
    this.pos.set(p.x, p.y - 0.5, p.z);
    this.gait(moved / Math.max(dt, 1e-4), dt);
    return d - moved < stopAt;
  }

  // the clip for a ground speed: idle under 0.08 m/s, walk, trot; timeScale = speed / the clip's own speed (no sliding)
  gait(v, dt) {
    const C = this.meta.clips || {};
    this.vNow = (this.vNow ?? v) + (v - (this.vNow ?? v)) * (1 - Math.exp(-dt / 0.15));
    const s = this.vNow;
    // paw sounds (the author, 2026-11-30: "can the dogs get small trot sounds?"): one light tap every stepM walked, a trot's
    // quicker and clearer than a walk's; the page's hook (onStep(pos, trotting)) plays it at the dog. note_by: claude
    if (s >= 0.3) {
      const trot = s >= WALK_MAX;
      this.stepD = (this.stepD || 0) + s * dt;
      if (this.stepD >= (trot ? 0.34 : 0.3)) { this.stepD = 0; try { this.onStep?.(this.pos.clone(), trot); } catch (e) { /* no sound */ } }
    } else this.stepD = 0;
    if (s < 0.08) { if (this.curName === 'walk' || this.curName === 'trot') this.play(this.idleClip || 'idle', { fade: 0.35 }); return; }
    if (s < WALK_MAX) this.play('walk', { fade: 0.3, timeScale: Math.max(0.45, s / (C.walk?.speed_mps || 0.9)) });
    else this.play('trot', { fade: 0.25, timeScale: Math.max(0.6, s / (C.trot?.speed_mps || 1.7)) });
  }

  turnToward(yaw, dt, rate = 3) { const d = angTo(this.yaw, yaw); this.yaw += Math.sign(d) * Math.min(Math.abs(d), rate * dt); return Math.abs(d) < 0.08; }

  // after the mixer: the head turns toward a point (eyes on the player), shared over Neck2, Neck3, Head
  lookAt(target, dt, on) { PROF?.b('d.look'); try { this.lookAt0(target, dt, on); } finally { PROF?.e('d.look'); } }
  lookAt0(target, dt, on) {
    const L = this.look;
    L.on += ((on ? 1 : 0) - L.on) * (1 - Math.exp(-dt / 0.35));
    if (L.on < 0.01 || !this.neck.length) return;
    if (DOG_FAST) {
      this.group.updateWorldMatrix(true, false);
      const local = this.group.worldToLocal(_lk.v.copy(target));
      const wy = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -1.1, 1.1);
      const wp = THREE.MathUtils.clamp(Math.atan2(local.y - 0.5, Math.hypot(local.x, local.z)), -0.3, 0.55);
      L.yaw += (wy - L.yaw) * (1 - Math.exp(-dt / 0.25));
      L.pitch += (wp - L.pitch) * (1 - Math.exp(-dt / 0.25));
      const share = [0.4, 0.35, 0.25];
      for (let i = 0; i < this.neck.length; i++) {
        const b = this.neck[i];
        b.getWorldQuaternion(_lk.wq);   // (updates the bone's own chain, with this frame's clip and the bones above already turned)
        _lk.inv.copy(_lk.wq).invert();
        _lk.ax.copy(_lk.up).applyQuaternion(_lk.inv).normalize();
        _lk.rt.set(1, 0, 0).applyQuaternion(this.group.quaternion).applyQuaternion(_lk.inv).normalize();
        b.quaternion.multiply(_lk.q.setFromAxisAngle(_lk.ax, L.yaw * share[i] * L.on));
        b.quaternion.multiply(_lk.q.setFromAxisAngle(_lk.rt, -L.pitch * share[i] * L.on));
      }
      return;
    }
    this.group.updateMatrixWorld(true);
    const local = this.group.worldToLocal(target.clone());
    const head = 0.5;
    const wy = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -1.1, 1.1);
    const wp = THREE.MathUtils.clamp(Math.atan2(local.y - head, Math.hypot(local.x, local.z)), -0.3, 0.55);
    L.yaw += (wy - L.yaw) * (1 - Math.exp(-dt / 0.25));
    L.pitch += (wp - L.pitch) * (1 - Math.exp(-dt / 0.25));
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), wq = new THREE.Quaternion();
    const share = [0.4, 0.35, 0.25];
    this.neck.forEach((b, i) => {
      b.getWorldQuaternion(wq);
      const inv = wq.clone().invert();
      const axY = up.clone().applyQuaternion(inv).normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.group.quaternion).applyQuaternion(inv).normalize();
      q.setFromAxisAngle(axY, L.yaw * share[i] * L.on); b.quaternion.multiply(q);
      q.setFromAxisAngle(right, -L.pitch * share[i] * L.on); b.quaternion.multiply(q);
      b.updateMatrixWorld(true);
    });
  }

  tick(dt) { PROF?.b('d.mixer'); try { this.tick0(dt); } finally { PROF?.e('d.mixer'); } }
  tick0(dt) {
    this.wagW += (this.wagWant - this.wagW) * (1 - Math.exp(-dt / 0.3));
    if (this.wagAct) this.wagAct.setEffectiveWeight(this.wagW);
    this.mixer.update(dt);
    this.sync();
    // the sniff clip's own beats, for the page's sound (onSniff; the header): the clip bobs the head sin(2 pi 7 t), in
    // bursts 0.5 + 0.5 sin(2 pi t / 1.2) (tools/blender/anim_stl_dog.py clip_sniff): one sniff as each bob peaks, at
    // (k + 0.25) / 7 s of the clip's own time, while the burst is over 0.45; its strength goes with it
    if (this.curName === 'sniff' && this.cur && this.onSniff && this.group.visible) {
      const t = this.cur.time, k = Math.floor(t * 7 - 0.25);
      if (k !== this.sniffK) {
        this.sniffK = k;
        const b = 0.5 + 0.5 * Math.sin(2 * Math.PI * t / 1.2);
        if (k >= 0 && b > 0.45) { try { this.onSniff(this.pos, b); } catch (e) { /* no sound */ } }
      }
    } else this.sniffK = null;
  }
}

// ---------------- her dog ----------------
class HerDog extends Dog {
  init(cfg, markers, paths = null) {
    this.tr = { phase: 'start', units: 0, slices: 0, longest_ms: 0, longest_phase: null, phases: [] };
    return runSliced(this._init(cfg, markers, paths), this.tr).then(() => { trPhase(this, null); return this; });
  }
  *_init(cfg, markers, paths = null) {
    this.cfg = cfg;
    trPhase(this, 'search for open ground');
    const m = markers[cfg.spot];
    if (!m) throw new Error(`dog: no marker ${cfg.spot}`);
    this.home = new THREE.Vector3(m.x, m.y, m.z);
    this.homeYaw = yawOf(Math.sin(THREE.MathUtils.degToRad(m.face)), -Math.cos(THREE.MathUtils.degToRad(m.face)));
    // the marker is a proposal (+-3 m, brief s. 10) and may fall inside a house: her dog lies at the nearest point a dog
    // can walk to from the lane (a search on its own walker from reach_from, her spot on the lane, 0.3 m steps, as the
    // page's reachable()), within 6 m of the marker. The shift is reported, so the marker can be moved in the scene file
    // (Quest r5, 2026-12-01; note_by: claude) closest first: the search takes next the point nearest the marker (it was breadth
    // first from her spot, every point within 6 m of the marker, up to 2,500, each with 8 walker steps: 0.9 s of the dogs'
    // 1.2 s on this Mac, ~5 s on a headset-like CPU), and stops once every point left is more than 0.6 m (two steps) farther
    // from the marker than the best clear point found. The same lattice of walker steps; where it lies: within 1 cm of the
    // breadth-first answer for Shek Tsai Leng (checked 2026-12-01). this.searchLog: points taken
    let hx = m.x, hz = m.z;
    const A = markers[cfg.reach_from], W = this.walker;
    if (A && W) {
      const key = (x, z) => `${Math.round(x / 0.3)},${Math.round(z / 0.3)}`;
      const heap = [], dOf = (p) => Math.hypot(p.x - m.x, p.z - m.z);
      const push = (p) => { p.d = dOf(p); heap.push(p); let i = heap.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (heap[j].d <= heap[i].d) break; [heap[i], heap[j]] = [heap[j], heap[i]]; i = j; } };
      const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let k = i; if (l < heap.length && heap[l].d < heap[k].d) k = l; if (r < heap.length && heap[r].d < heap[k].d) k = r; if (k === i) break; [heap[i], heap[k]] = [heap[k], heap[i]]; i = k; } } return top; };
      push(new THREE.Vector3(A.x, A.y + 0.5, A.z)); const seen = new Set([key(A.x, A.z)]);
      let best = null, bd = Infinity, n = 0;
      for (; heap.length && n < 2500; n++) {
        yield null;
        const p = pop(), d = p.d;
        if (d > bd + 0.6) break;
        if (d < bd && W.clearance(p.x, p.y - 0.5, p.z) >= 0.18) { bd = d; best = p; }
        for (let k = 0; k < 8; k++) {
          const t = p.clone(); t.x += Math.sin(k * 0.785) * 0.3; t.z += Math.cos(k * 0.785) * 0.3;
          W.move(t, p.clone());
          if (t.distanceTo(p) < 0.1 || seen.has(key(t.x, t.z)) || Math.hypot(t.x - m.x, t.z - m.z) > 6) continue;
          seen.add(key(t.x, t.z)); push(t);
        }
      }
      this.searchLog = { points: n, best_m: +bd.toFixed(3) };
      if (best) { hx = best.x; hz = best.z; this.moved = bd > 0.05 ? bd : 0; } else this.moved = null;
    }
    this.place(hx, m.y, hz, this.homeYaw);
    this.home.copy(this.pos);
    trPhase(this, 'heading');
    // lying, the body reaches ~0.45 m ahead (the chin, the forelegs) and ~0.6 m behind (the rump, the tail): the heading
    // nearest the marker's in which both are clear (and a hand to each side), in 15-degree steps
    const col = this.walker?.col;
    if (col) {
      const o = new THREE.Vector3(), d = new THREE.Vector3();
      const fits = (yaw) => [[0, 0.5], [Math.PI, 0.65], [Math.PI / 2, 0.22], [-Math.PI / 2, 0.22], [Math.PI * 0.8, 0.45], [-Math.PI * 0.8, 0.45]].every(([a, L]) => {
        o.set(this.pos.x, this.pos.y + 0.18, this.pos.z); d.set(Math.sin(yaw + a), 0, Math.cos(yaw + a));
        return !col.raycast(o, d, L);
      });
      for (let j = 0; j < 24; j++) {
        const y = this.homeYaw + ((j & 1) ? 1 : -1) * Math.ceil(j / 2) * Math.PI / 12;
        if (fits(y)) { this.yawTurned = THREE.MathUtils.radToDeg(angTo(this.homeYaw, y)); this.homeYaw = y; break; }
      }
      this.yaw = this.homeYaw; this.sync();
    }
    this.setState('lie'); this.play('lie', { fade: 0 });
    this.calmUntil = 0; this.stopT = 0; this.awayT = 0; this.stillT = 0;
    this.talkAt = null;
    this.leadWay = null; this.leading = false; this.ledDone = false; this.leashAt = null; this.stayAt = null;
    if (cfg.lead) {
      trPhase(this, 'her lead');
      try { yield* this.planLead(cfg.lead, markers, paths); } catch (e) { this.leadProblem = `dog lead: ${e.message}`; }
    }
    return this;
  }

  // the wayfinding's way, planned once at load (no hitch when it starts): the route's markers from `from` (default its
  // first) to `to` (default its last), each leg planned round what stands in the straight line, as dog B's crossing; the
  // legs ending at a marker in `stops` end in a stop (the point carries .stop)
  *planLead(L, markers, paths) {
    const P = (paths && paths[L.path]) || Object.entries(markers).filter(([k]) => new RegExp(`^path_${L.path}_\\d+$`).test(k)).sort().map(([name, m]) => ({ name, ...m }));
    if (!P || P.length < 2) throw new Error(`no path_${L.path}_* markers`);
    const names = P.map((m) => m.name);
    const i0 = L.from ? names.indexOf(L.from) : 0, i1 = L.to ? names.indexOf(L.to) : P.length - 1;
    if (i0 < 0 || i1 < 0 || i1 <= i0) throw new Error(`from ${L.from} / to ${L.to} not on path_${L.path}_*`);
    const stops = new Set([].concat(L.stops || []));
    const t0 = performance.now();
    let from = new THREE.Vector3(P[i0].x, P[i0].y, P[i0].z);
    if (this.walker) { const f = this.walker.floorAt(from.x, from.y + 0.3, from.z); if (f) from.y = f.y; }
    const way = [from];
    const legs = this.leadLegs = [], nL = i1 - i0;
    for (const m of P.slice(i0 + 1, i1 + 1)) {
      trPhase(this, `her lead: leg ${legs.length + 1}/${nL} to ${m.name}`);
      const seg = yield* this.planGen(from, new THREE.Vector3(m.x, m.y, m.z));
      legs.push({ to: m.name, ...this.planLog });
      if (!seg.length) continue;
      if (stops.has(m.name)) seg[seg.length - 1].stop = m.name;
      way.push(...seg); from = seg[seg.length - 1];
    }
    way[way.length - 1].stop = names[i1];
    this.leadWay = way; this.leadEnd = way[way.length - 1];
    this.leadMs = +(performance.now() - t0).toFixed(1);   // (the load's record: her lead's planning, wall time, slices included)
    let len = 0; for (let i = 1; i < way.length; i++) len += Math.hypot(way[i].x - way[i - 1].x, way[i].z - way[i - 1].z);
    this.leadLog = { points: way.length, length_m: +len.toFixed(1), stops: way.filter((p) => p.stop).map((p) => p.stop), plan_ms: +(performance.now() - t0).toFixed(1),
      end_miss_m: +Math.hypot(this.leadEnd.x - P[i1].x, this.leadEnd.z - P[i1].z).toFixed(2) };
  }

  // start the wayfinding (once): from the way's point nearest the dog, the rest of the way
  lead() {
    if (!this.leadWay || this.ledDone || this.stayAt) return false;
    const W = this.leadWay;
    let k = 0, bd = Infinity;
    for (let i = 0; i < W.length; i++) { const d = Math.hypot(W[i].x - this.pos.x, W[i].z - this.pos.z); if (d < bd) { bd = d; k = i; } }
    this.leadJob = bd > 0.4 ? this.planGen(this.pos.clone(), W[k].clone()) : null;   // (its first leg, searched in slices in lead_go)
    this.lrt = W.slice(k + 1);
    this.leading = true; this.ledDone = true; this.farT = 0; this.leadStops = [];
    this.route = null;
    if (['lie', 'alert'].includes(this.state)) { this.setState('rise'); this.play('stand_up', { once: true, fade: 0.3 }); }
    else if (!['to_talk', 'talk_sit', 'rise'].includes(this.state)) this.setState('lead_go');
    return true;
  }

  endLead(next) {
    this.leading = false; this.lrt = null; this.leadJob = null;
    if (next === 'follow') this.leashAt = this.leadEnd.clone();
    this.setState(next);
  }

  // the way home after the lead: the lead's way backwards from its point nearest the dog, then on to its spot
  wayBack() { return runSync(this.wayBackGen()); }
  *wayBackGen() {
    const W = this.leadWay, pos = this.pos.clone();
    let k = 0, bd = Infinity;
    if (W) for (let i = 0; i < W.length; i++) { const d = Math.hypot(W[i].x - pos.x, W[i].z - pos.z); if (d < bd) { bd = d; k = i; } }
    if (!W || (!this.leashAt && (DOG_PLAN_SYNC || bd > 3))) return yield* this.planGen(pos, this.home);
    const head = bd > 0.4 ? yield* this.planGen(pos, W[k]) : [];
    const back = W.slice(0, k).reverse();
    const last = back.length ? back[back.length - 1] : W[k];
    return [...head, ...back, ...(yield* this.planGen(last, this.home))];
  }

  // the player's trail: the dog follows where the player walked (walkable by definition), 0.4 m apart, 60 points
  record(pp) {
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(pp.x - last.x, pp.z - last.z) > 0.4) { this.trail.push(new THREE.Vector3(pp.x, pp.y, pp.z)); if (this.trail.length > 80) this.trail.shift(); }
  }

  // the point follow_m behind the player along the trail
  trailPoint(pp, back) {
    let acc = 0, prev = pp;
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const q = this.trail[i], d = Math.hypot(q.x - prev.x, q.z - prev.z);
      if (acc + d >= back) { const k = (back - acc) / d; return new THREE.Vector3(prev.x + (q.x - prev.x) * k, q.y, prev.z + (q.z - prev.z) * k); }
      acc += d; prev = q;
    }
    return prev.clone();
  }

  // a clear line at a dog's height between two points (so it can go straight)
  clear(a, b) { PROF?.b('d.clear'); try { return this.clear0(a, b); } finally { PROF?.e('d.clear'); } }
  clear0(a, b) {
    const col = this.walker?.col; if (!col) return true;
    const o = new THREE.Vector3(a.x, a.y + 0.35, a.z), d = new THREE.Vector3(b.x - a.x, 0, b.z - a.z), L = d.length();
    if (L < 0.05) return true;
    return !col.raycast(o, d.divideScalar(L), L);
  }

  update(dt, now, player) {
    const C = this.cfg, pp = player.feet, pv = player.speed;
    this.record(pp);
    const dP = Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z);
    const pHome = Math.hypot(pp.x - this.home.x, pp.z - this.home.z);
    this.t += dt;
    let look = false;
    switch (this.state) {
      case 'lie':
        if (dP < C.alert_m && now > this.calmUntil) { this.setState('alert'); this.play('lie_alert', { once: true, fade: 0.25 }); }
        break;
      case 'alert':
        look = true;
        if (this.curName === 'lie_alert' && this.done()) this.play('lie_up', { fade: 0.5 });
        this.stopT = (pv < 0.2 && dP < C.stop_m) ? this.stopT + dt : 0;
        if (this.talkAt || dP < C.greet_m || this.stopT > C.stop_s) { this.setState('rise'); this.play('stand_up', { once: true, fade: 0.3 }); }
        else if (dP > C.alert_m + 2) { this.awayT += dt; if (this.awayT > 3) { this.awayT = 0; this.setState('lie'); this.play('lie', { fade: 0.9 }); } }
        else this.awayT = 0;
        break;
      case 'rise':
        look = this.t < 0.6;
        if (this.done()) { this.idleClip = 'idle'; this.setState(this.talkAt ? 'to_talk' : this.leading ? 'lead_go' : 'approach'); this.play('idle', { fade: 0.2 }); }
        break;
      case 'approach': {
        const tgt = this.clear(this.pos, pp) ? pp : this.trailPoint(pp, C.near_m);
        const fast = dP > 4 ? 1.9 : 1.1;
        this.moveToward(tgt.x, tgt.z, fast, dt, { stopAt: 0.1 });
        look = dP < 4;
        if (dP <= C.near_m + 0.05) { this.setState('greet'); this.play('sniff', { fade: 0.35 }); this.wagWant = 1; }
        else if (pHome > C.leash_m + 2) this.setState('return');
        break;
      }
      case 'greet':
        this.turnToward(yawOf(pp.x - this.pos.x, pp.z - this.pos.z), dt, 2.5);
        if (this.t > C.sniff_s) {
          this.wagWant = 0.5;
          if (C.follow) { this.setState('follow'); this.play('idle', { fade: 0.4 }); }
          else { this.setState('return'); }
        }
        break;
      case 'follow': {
        look = dP < 5;
        const back = C.follow_m;
        const tgt = this.trailPoint(pp, back);
        const L0 = this.leashAt || this.home, tHome = Math.hypot(tgt.x - L0.x, tgt.z - L0.z);   // (after the lead: from the square)
        const atLeash = tHome > C.leash_m;
        if (!atLeash && dP > back + 0.3) {
          const sp = THREE.MathUtils.clamp(Math.max(pv, (dP - back) * 1.2), 0.6, 3.0);
          this.moveToward(tgt.x, tgt.z, sp, dt, { stopAt: 0.15 });
          this.stillT = 0; this.wagWant = 0.25;
          if (this.curName === 'sit' || this.curName === 'sit_idle') this.play('stand_from_sit', { once: true, fade: 0.2 });
        } else {
          this.gait(0, dt);
          this.turnToward(yawOf(pp.x - this.pos.x, pp.z - this.pos.z), dt, 2.0);
          this.stillT += dt;
          this.wagWant = dP < 3 ? 0.6 : 0.1;
          if (this.stillT > C.sit_after_s && this.curName === 'idle') this.play('sit', { once: true, fade: 0.25 });
          if (this.curName === 'sit' && this.done()) this.play('sit_idle', { fade: 0.4 });
        }
        this.awayT = (atLeash || dP > 15) ? this.awayT + dt : 0;
        if (this.awayT > C.home_after_s) { this.awayT = 0; this.setState('return'); }
        break;
      }
      case 'return': {
        this.wagWant = 0;
        if (this.curName === 'sit' || this.curName === 'sit_idle') { this.play('stand_from_sit', { once: true, fade: 0.2 }); break; }
        if (this.curName === 'stand_from_sit' && !this.done()) break;
        if (!this.route) {   // its way home, searched in slices (it stands meanwhile)
          if (!this.job) { this.job = this.wayBackGen(); this.jobFor = 'home'; }
          const r = this.planStep(); if (r === undefined) { this.gait(0, dt); break; }
          this.route = r; this.jobFor = null;
        }
        const arrived = this.follow(this.route, 0.9, dt, this.home);
        if (arrived || Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z) < 0.15) {
          this.route = null; this.leashAt = null;
          this.setState('settle');
        } else if (this.t > (this.leashAt ? 90 : 40)) {   // can't get home (blocked): lie where it is
          this.route = null; this.leashAt = null; this.setState('settle');
        }
        break;
      }
      case 'settle':
        this.gait(0, dt);
        if (this.turnToward(this.homeYaw, dt, 2.0) || this.t > 2) { this.setState('lying_down'); this.play('lie_down', { once: true, fade: 0.25 }); }
        break;
      case 'lying_down':
        if (this.done()) { this.setState('lie'); this.play('lie', { fade: 0.4 }); this.calmUntil = now + C.calm_s; }
        break;
      case 'to_talk': {   // to the resident's side, then sit
        const T = this.talkAt;
        if (!T) { this.setState(this.stayAt ? 'stay' : this.leading ? 'lead_go' : 'follow'); break; }
        const arrived = this.moveToward(T.x, T.z, 1.2, dt, { stopAt: 0.2 });
        // (the gait's eased speed is cut: else the next frames' gait(0) played walk, then idle, over the sit; 2026-11-25)
        if (arrived) { this.setState('talk_sit'); this.vNow = 0; this.speed = 0; this.play('sit', { once: true, fade: 0.25 }); }
        break;
      }
      case 'talk_sit':
        look = true; if (this.curName === 'walk' || this.curName === 'trot') this.gait(0, dt);
        this.turnToward(yawOf(pp.x - this.pos.x, pp.z - this.pos.z), dt, 1.5);
        if (this.curName === 'sit' && this.done()) this.play('sit_idle', { fade: 0.4 });
        this.wagWant = 0.3;
        if (!this.talkAt) {
          if (this.stayAt) { this.setState('stay'); break; }   // the emptied state: stays sitting at her side
          this.setState(this.leading ? 'lead_go' : C.follow ? 'follow' : 'return'); this.play('stand_from_sit', { once: true, fade: 0.2 });
        }
        break;
      case 'lead_go': {   // the wayfinding: trot on along the way
        const L = C.lead;
        if (this.curName === 'sit' || this.curName === 'sit_idle') { this.play('stand_from_sit', { once: true, fade: 0.2 }); break; }
        if (this.curName === 'stand_from_sit' && !this.done()) break;
        if (this.leadJob) { const r = this.planStep('leadJob'); if (r === undefined) { this.gait(0, dt); break; } this.lrt.unshift(...r); }
        const q0 = this.lrt[0];
        const done = this.follow(this.lrt, L.speed_mps ?? 1.7, dt, this.leadEnd);
        this.wagWant = 0.3;
        look = dP < 3;
        if (done) { this.leadStops.push('end'); this.endLead(C.follow ? 'follow' : 'return'); this.play('idle', { fade: 0.3 }); break; }
        const passed = this.lrt[0] !== q0 && q0?.stop;
        // the player already in the square (nearer its end than the dog is): it has done its job
        if (Math.hypot(pp.x - this.leadEnd.x, pp.z - this.leadEnd.z) < 4) { this.leadStops.push('player_there'); this.endLead(C.follow ? 'follow' : 'return'); break; }
        if (passed || dP > (L.ahead_m ?? 6)) {
          this.leadStops.push(passed ? q0.stop : `ahead ${dP.toFixed(1)} m`); if (this.leadStops.length > 20) this.leadStops.shift();
          this.setState('lead_wait'); this.vNow = 0; this.speed = 0; this.play('idle', { fade: 0.3 });
          // one bark, at the first stop only (the author, 2026-11-25: "yes, have her dog bark once when leading"): the page's
          // hook plays the sound slot at the dog (missing slot: nothing); the head lifts toward the player as it barks
          if (!this.barked) { this.barked = true; this.barkAt = performance.now(); try { this.onBark?.(this.pos.clone()); } catch (e) { /* no sound */ } }
          // at its other stops, one huff as it looks back (the author, 2026-11-28; onHuff, the header): not at the bark's
          // stop, and not again within huff.cooldown_s (8 s), so a run of short waits is not a run of huffs
          else if (now - (this.huffAt ?? -99) > (L.huff?.cooldown_s ?? 8)) { this.huffAt = now; this.huffWant = true; }
        }
        break;
      }
      case 'lead_wait': {   // stopped, looking back, waiting for the player to come near
        const L = C.lead;
        look = true;
        if (this.huffWant && this.t > 0.4) { this.huffWant = false; try { this.onHuff?.(this.pos.clone()); } catch (e) { /* no sound */ } }
        this.gait(0, dt);
        this.turnToward(yawOf(pp.x - this.pos.x, pp.z - this.pos.z), dt, 2.2);
        this.wagWant = dP < 6 ? 0.7 : 0.2;
        if (this.t > 8 && this.curName === 'idle') this.play('sit', { once: true, fade: 0.25 });
        if (this.curName === 'sit' && this.done()) this.play('sit_idle', { fade: 0.4 });
        this.farT = dP > (L.give_up_m ?? 25) ? this.farT + dt : 0;
        if (this.farT > (L.give_up_s ?? 20)) { this.leadStops.push('gave up'); this.endLead('return'); break; }
        if (this.t > (L.pause_s ?? 1.2) && dP < (L.come_m ?? 3.5)) this.setState('lead_go');
        break;
      }
      case 'heel': {   // she walks out (her goodbye, 2026-11-25): at her side, a little behind, at her pace
        const O = this.owner;
        if (!O || !O.visible) { this.group.visible = false; this.setState('gone'); break; }
        // on HER TRAIL, ~1.1 m behind her (2026-12-03, the author: "the dog runs into the dolly"; it aimed at a point 0.7 m to her
        // side, which lay inside whatever she passed close by): her positions every 0.25 m, the dog's aim the point of that trail
        // 1.1 m back from her; her way is planned round the walls and props (the page's wayAround), so the dog's is too. note_by: claude
        const tr = (this.heelTrail ||= [O.position.clone()]);
        if (Math.hypot(O.position.x - tr[tr.length - 1].x, O.position.z - tr[tr.length - 1].z) > 0.25) { tr.push(O.position.clone()); if (tr.length > 80) tr.shift(); }
        let tx = tr[0].x, tz = tr[0].z;
        for (let i = tr.length - 1, acc = Math.hypot(O.position.x - tr[i].x, O.position.z - tr[i].z); i > 0; i--) {
          if (acc >= 1.1) { tx = tr[i].x; tz = tr[i].z; break; }
          acc += Math.hypot(tr[i].x - tr[i - 1].x, tr[i].z - tr[i - 1].z);
        }
        const y = O.rotation.y;
        const d = Math.hypot(tx - this.pos.x, tz - this.pos.z);
        if (this.curName === 'sit' || this.curName === 'sit_idle') { this.play('stand_from_sit', { once: true, fade: 0.2 }); break; }
        if (this.curName === 'stand_from_sit' && !this.done()) break;
        // left behind round a corner: it catches up by being put on her trail, but only where the player sees neither the dog nor that
        // point (2026-12-09, the author: the dog "jumps to meet the resident past the house"; note_by: claude); in view it trots
        // after her, faster the further back it is (up to 3.2 m/s). ?dogcatch=old: put there whenever over 8 m back (as before)
        const seenNow = this.inView && DOG_CATCH !== 'old' && (this.inView(this.pos) || this.inView(new THREE.Vector3(tx, O.position.y, tz)));
        if (d > 8 && !seenNow) { this.place(tx, O.position.y, tz, y); break; }
        this.moveToward(tx, tz, THREE.MathUtils.clamp(d * 1.6, 0.5, d > 3 ? 3.2 : 2.0), dt, { stopAt: 0.2 });
        this.wagWant = 0.3;
        break;
      }
      case 'gone': break;
      case 'stay':   // the emptied state: sitting at her side, watching the player near
        if (this.owner && this.stayAt && Math.hypot(this.owner.position.x - this.stayAt.x, this.owner.position.z - this.stayAt.z) > 1.4) { this.stayAt = null; this.setState('heel'); break; }
        look = dP < 6;
        if (this.curName !== 'sit' && this.curName !== 'sit_idle') this.play('sit_idle', { fade: 0.4 });
        if (this.curName === 'sit' && this.done()) this.play('sit_idle', { fade: 0.4 });
        if (dP < 6) this.turnToward(yawOf(pp.x - this.pos.x, pp.z - this.pos.z), dt, 1.2);
        this.wagWant = dP < 4 ? 0.4 : 0;
        break;
    }
    if ((this.curName === 'stand_from_sit') && this.done() && !['to_talk', 'talk_sit'].includes(this.state)) this.play('idle', { fade: 0.3 });
    this.tick(dt);
    this.lookAt(new THREE.Vector3(pp.x, pp.y + 1.5, pp.z), dt, look);
  }

  // the conversation with the resident: on with her position (the dog goes to her side and sits), off to resume
  // from (the player's feet, 2026-11-25): her side is 0.8 m off the line between her and the player (the side nearer the
  // dog that a dog can stand on), not her own feet (it sat inside her)
  talk(on, at, from = null) {
    if (on && at) {
      let side = new THREE.Vector3(at.x, at.y, at.z);
      if (from) {
        const dx = from.x - at.x, dz = from.z - at.z, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
        const cands = [1, -1].map((k) => new THREE.Vector3(at.x - uz * 0.8 * k + ux * 0.3, at.y, at.z + ux * 0.8 * k + uz * 0.3))
          .concat([0.6, 1.1].map((r) => new THREE.Vector3(at.x + (this.pos.x - at.x) / (Math.hypot(this.pos.x - at.x, this.pos.z - at.z) || 1) * r, at.y, at.z + (this.pos.z - at.z) / (Math.hypot(this.pos.x - at.x, this.pos.z - at.z) || 1) * r)));
        const W = this.walker;
        const ok = cands.filter((c) => { if (!W) return true; const f = W.stand(c.x, at.y + 0.3, c.z); if (f === null) return false; c.y = f; return W.clearance(c.x, f, c.z) >= 0.18 && this.clear(this.pos, c); });
        const pick = (ok.length ? ok : cands).slice(0, ok.length ? 4 : 1);
        pick.sort((a, b) => a.distanceTo(this.pos) - b.distanceTo(this.pos));
        side = pick[0];
      }
      this.talkAt = side;
      if (['follow', 'greet', 'approach', 'return', 'settle', 'stay', 'lead_go', 'lead_wait'].includes(this.state)) { this.route = null; this.setState('to_talk'); }
    } else this.talkAt = null;
  }

  // the emptied state (the author, 2026-11-25: her dog stays beside her): placed at her side (under the fade: no walk),
  // facing as she does, sitting; it watches the player come near. stay(null) ends it (back at its own spot, lying)
  stay(at, faceYaw = null) {
    if (!at) {
      if (!this.stayAt) return;
      this.stayAt = null; this.place(this.home.x, this.home.y, this.home.z, this.homeYaw); this.setState('lie'); this.play('lie', { fade: 0 });
      return;
    }
    if (this.stayAt && Math.hypot(this.stayAt.x - at.x, this.stayAt.z - at.z) < 1.5) return;   // already there
    if (this.state === 'heel' || this.state === 'gone') return;   // walking out with her, or gone
    const fy = faceYaw ?? this.yaw, W = this.walker;
    // her side: 0.8 m to her left or right (across the way she faces), else 0.6-1.1 m behind; the first a dog can sit on
    const cands = [[Math.PI / 2, 0.8], [-Math.PI / 2, 0.8], [Math.PI * 0.75, 0.9], [-Math.PI * 0.75, 0.9], [Math.PI, 0.7], [Math.PI / 2, 1.1], [-Math.PI / 2, 1.1]]
      .map(([a, r]) => new THREE.Vector3(at.x + Math.sin(fy + a) * r, at.y, at.z + Math.cos(fy + a) * r));
    let side = null;
    for (const c of cands) {
      if (!W) { side = c; break; }
      const f = W.stand(c.x, at.y + 0.3, c.z);
      if (f === null || W.clearance(c.x, f, c.z) < 0.18) continue;
      c.y = f; side = c; break;
    }
    side ||= cands[0];
    this.leading = false; this.lrt = null; this.leadJob = null; this.route = null; this.talkAt = null; this.ledDone = true;
    this.stayAt = side;
    this.place(side.x, side.y, side.z, fy);
    this.vNow = 0; this.speed = 0;
    this.setState('stay'); this.play('sit_idle', { fade: 0 });
  }
}

// ---------------- dog B ----------------
class CrossDog extends Dog {
  init(cfg, markers, paths) { return runSliced(this._init(cfg, markers, paths)).then(() => this); }
  *_init(cfg, markers, paths) {
    this.cfg = cfg;
    const P = (paths && paths[cfg.path]) || Object.entries(markers).filter(([k]) => k.startsWith(`path_${cfg.path}_`)).sort().map(([, m]) => m);
    if (!P || P.length < 2) throw new Error(`dog B: no path_${cfg.path}_* markers`);
    this.route = P.map((m) => new THREE.Vector3(m.x, m.y, m.z));
    const ex = P[0].extras || {};
    this.speedMps = ex.speed_mps ?? cfg.speed_mps;
    const tz = markers[cfg.trigger];
    this.zone = tz ? { x: tz.x, z: tz.z, y: tz.y, r: cfg.trigger_r ?? tz.extras?.radius_m ?? 2 } : null;
    if (!this.zone) this.log.push(`no trigger marker ${cfg.trigger}: triggered by distance to the path's start (8 m)`);
    this.group.visible = false;
    this.setState('wait');
    // the crossing planned now (not when it starts: no hitch): from the first marker (or the nearest open ground to it)
    // through each marker in turn, round whatever stands in the straight line (the markers are a proposal, +-3 m)
    const t0 = performance.now();
    let at = this.route[0].clone();
    if (this.walker && this.walker.stand(at.x, at.y + 0.2, at.z) === null) {
      for (let r = 0.2; r <= 3; r += 0.2) { let ok = false; for (let k = 0; k < 16 && !ok; k++) { const a = k / 16 * TAU, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r, f = this.walker.stand(x, at.y + 0.2, z); if (f !== null) { at = new THREE.Vector3(x, f, z); ok = true; } } if (ok) break; }
    } else if (this.walker) { at.y = this.walker.floorAt(at.x, at.y + 0.2, at.z)?.y ?? at.y; }
    // (DOG_REST) where it lies: the open ground within 3 m of its start marker farthest from every person's route (the path_<who>_nnn
    // markers but its own, as segments in order): the start itself is on the movers' line, and a lying dog in their way is walked
    // into and shoved (headless 100 s: people pass 0.07 m from the marker, 2.9 m from the spot this picks). Its run is planned from there
    if (DOG_REST && this.walker) {
      const seq = new Map();
      for (const [k, m] of Object.entries(markers)) { const g = /^path_(.+)_(\d+)$/.exec(k); if (!g || g[1] === cfg.path) continue; if (!seq.has(g[1])) seq.set(g[1], []); seq.get(g[1]).push([+g[2], m]); }
      const segs = [];
      for (const L of seq.values()) { L.sort((p, q) => p[0] - q[0]); for (let i = 1; i < L.length; i++) segs.push([L[i - 1][1], L[i][1]]); }
      const segD = (x, z) => { let m = 1e9; for (const [p, q] of segs) { const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - p.x) * dx + (z - p.z) * dz) / L2)); m = Math.min(m, Math.hypot(x - p.x - dx * t, z - p.z - dz * t)); } return m; };
      let best = { p: at, s: segD(at.x, at.z) };
      for (const r of [1, 1.5, 2, 2.5, 3]) for (let k = 0; k < 16; k++) {
        const a = k / 16 * TAU, x = at.x + Math.sin(a) * r, z = at.z + Math.cos(a) * r, f = this.walker.stand(x, at.y + 0.3, z);
        if (f === null || this.walker.clearance(x, f, z) < 0.18) continue;
        const sc = segD(x, z) - r * 0.05;   // (a little toward its start)
        if (sc > best.s + 0.3) best = { p: new THREE.Vector3(x, f, z), s: sc };
      }
      this.restLog = `rest ${best.p.distanceTo(at).toFixed(1)} m off its start, ${best.s.toFixed(1)} m off the routes`;
      at = best.p;
    }
    this.start0 = at;
    this.way = [];
    let from = at;
    for (const q of this.route.slice(1)) { const seg = yield* this.planGen(from, q); this.way.push(...seg); if (seg.length) from = seg[seg.length - 1]; }
    this.planMs = +(performance.now() - t0).toFixed(1);
    this.end = from;
    // RESTING WHERE IT STARTS (2026-12-09, the author: "the black dog also still jumps out of nowhere"; note_by: claude): its trigger
    // zone is 3 m round its own start, so it was put in the world beside the player (out of the frustum only: often just behind
    // them) and ran past. Now it lies at its start from the load, head up as the player comes, gets up (stand_up) when they come
    // into the zone, and only then runs into the square. Nothing appears: it is always there. ?dogrest=0: the old way
    if (DOG_REST) {
      const b = this.way[0] || this.route[1];
      this.resting = true; this.place(at.x, at.y, at.z, yawOf(b.x - at.x, b.z - at.z));
      this.group.visible = true; this.play('lie', { fade: 0 });
    }
    return this;
  }

  start() {
    if (this.state !== 'wait' && this.state !== 'rise') return;
    this.resting = false;
    const a = this.start0, b = this.way[0] || this.route[1];
    this.place(a.x, a.y, a.z, yawOf(b.x - a.x, b.z - a.z));
    this.group.visible = true;
    this.play('walk', { fade: 0, timeScale: this.speedMps / (this.meta.clips?.walk?.speed_mps || 0.9) });
    this.vNow = this.speed = this.speedMps;
    this.setState('cross');
    this.bark('start');
  }

  // dog B's barks (the author, 2026-11-30: "can the second black dog get barks"; scene file dog.dog_b.bark { slot, gain, ref_m,
  // max_m, rate, when: [start, end] }): one as it runs out into the square, one as it arrives and sniffs. The page's hook plays
  // the sound at the dog (no hook or no file: silent)
  bark(when) {
    const B = this.cfg.bark;
    if (!B || !(B.when || ['start', 'end']).includes(when)) return;
    try { this.onBark?.(this.pos.clone()); } catch (e) { /* no sound */ }
  }

  update(dt, now, player) {
    const pp = player.feet;
    this.t += dt;
    if (this.state === 'wait') {
      const Z = this.zone, r0 = this.route[0];
      const inside = Z ? Math.hypot(pp.x - Z.x, pp.z - Z.z) < Z.r && Math.abs(pp.y - (Z.y ?? pp.y)) < 3 : Math.hypot(pp.x - r0.x, pp.z - r0.z) < 8;
      // it appears out of the player's sight, never in front of them (2026-11-26, the author: "the dog teleports in screen"): it waits
      // while its start is on screen and near (the page sets inView)
      if (this.resting) {   // (lying in sight: head up within 8 m, up on its feet in the zone; DOG_REST)
        const dP = Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z);
        if (inside) { this.setState('rise'); this.play('stand_up', { once: true, fade: 0.3 }); }
        else this.play(dP < 8 ? 'lie_alert' : 'lie', { fade: 0.5 });
        if (this.group.visible) { this.tick(dt); this.lookAt(new THREE.Vector3(pp.x, pp.y + 1.5, pp.z), dt, dP < 8); }
        return;
      }
      if (inside && !(this.inView && this.inView(this.start0))) this.start();
      return;
    }
    if (this.state === 'rise') {   // (DOG_REST: on its feet, then the run, bark and all)
      if (this.group.visible) this.tick(dt);
      if (this.done() || this.t > 2.5) this.start();
      return;
    }
    if (this.state === 'cross') {
      const done = this.follow(this.way, this.speedMps, dt, this.end);
      if (done) {
        if (this.cfg.at_end === 'hide') { this.group.visible = false; this.setState('gone'); }
        else { this.setState('sniff'); this.play('sniff', { fade: 0.4 }); this.bark('end'); }
      } else if (this.t > 120) { this.group.visible = false; this.setState('gone'); }
    } else if (this.state === 'sniff') {
      this.gait(0, dt);
      if (this.t > 3.0) { this.setState('lying_down'); this.play('lie_down', { once: true, fade: 0.3 }); }
    } else if (this.state === 'lying_down') {
      if (this.done()) { this.setState('lie'); this.play('lie', { fade: 0.4 }); }
    }
    if (this.group.visible) { this.tick(dt); this.lookAt(new THREE.Vector3(pp.x, pp.y + 1.5, pp.z), dt, this.state === 'lie' && Math.hypot(pp.x - this.pos.x, pp.z - this.pos.z) < 6); }
  }
}

// ---------------- the pair ----------------
export class Dogs {
  // opts: { scene, col (the era's walk collider), markers, paths, cfg (the page's dog: block), root (the site's root URL),
  //   stage(item) (optional: told as each step of the load begins, for the page's loading record) }
  // cfg.dog_b === false: her dog alone (the headset's Shek Tsai Leng, 2026-12-07): dog B's second parse, its black coat, its
  // crossing's planning and its animation mixer are never made. The caller passes its own copy; DEF and cfg are not changed
  constructor({ scene, col, markers, paths, cfg = {}, root, stage = null }) {
    this.scene = scene; this.col = col; this.markers = markers || {}; this.paths = paths || {};
    this.cfg = { ...DEF, ...cfg, her_dog: { ...DEF.her_dog, ...(cfg.her_dog || {}) }, dog_b: cfg.dog_b === false ? false : { ...DEF.dog_b, ...(cfg.dog_b || {}) } };
    this.root = root;
    this.dogs = [];
    this.problems = [];
    this.player = { feet: new THREE.Vector3(), speed: 0 };
    this._last = null;
    this.stage = stage;
    // (2026-12-07; note_by: claude) THE LOAD, TIMED AND COUNTED (the Quest's 29 s on "Bringing in the dogs"): ms of each step, and
    // what was made (parses, coats loaded, mixers, the dogs by name), so a check can say what did and did not initialise
    this.loadLog = { fetch_ms: 0, bytes: 0, parses: 0, parse_ms: [], coats: 0, mixers: 0, dogs: [], her: null, b: null, total_ms: 0 };
  }

  async load() {
    const L = this.loadLog, T0 = performance.now(), ms = (t) => +(performance.now() - t).toFixed(1);
    const step = (item) => { try { this.stage?.(item); } catch (e) { /* diagnostics only */ } };
    const url = new URL(this.cfg.model, this.root).href;
    step('fetch'); let t = performance.now();
    const buf = await (await fetch(url)).arrayBuffer();
    L.fetch_ms = ms(t); L.bytes = buf.byteLength;
    const ld = new GLTFLoader();
    const parse = async () => { const t1 = performance.now(); const g = await new Promise((res, rej) => ld.parse(buf.slice(0), url.replace(/[^/]*$/, ''), res, rej)); L.parses++; L.parse_ms.push(ms(t1)); return g; };
    step('parse');
    const g1 = await parse();
    const rig = g1.scene.getObjectByName('stl_dog_rig');
    let meta = {};
    try { meta = JSON.parse(rig?.userData?.stl_dog || '{}'); } catch (e) { this.problems.push(`dog: extras unreadable (${e.message})`); }
    this.meta = meta;
    if (meta.epoch && meta.epoch !== 'present') this.problems.push(`dog: the model is for ${meta.epoch}, not present`);
    if (this.cfg.her_dog) {
      try {
        step('her dog: placing and her lead');
        t = performance.now();
        const her = new HerDog(g1, meta, { name: 'her_dog', col: this.col, scene: this.scene });
        her.onPhase = (p) => step(`her dog: ${p}`);
        this.her = await her.init(this.cfg.her_dog, this.markers, this.paths);
        this.dogs.push(this.her);
        L.her = { init_ms: ms(t), lead_ms: this.her.leadMs ?? null, place_ms: this.her.leadMs != null ? +(ms(t) - this.her.leadMs).toFixed(1) : null, search: this.her.searchLog || null,
          trace: this.her.tr ? { units: this.her.tr.units, slices: this.her.tr.slices, longest_ms: this.her.tr.longest_ms, longest_phase: this.her.tr.longest_phase, phases: this.her.tr.phases } : null,
          legs: this.her.leadLegs || null, lead: this.her.leadLog || null };
        if (this.her.leadProblem) this.problems.push(this.her.leadProblem);
        else if (this.her.leadLog?.end_miss_m > 1) this.problems.push(`dog lead: its way ends ${this.her.leadLog.end_miss_m} m short of ${this.cfg.her_dog.lead.to}`);
        if (this.her.moved === null) this.problems.push(`dog: ${this.cfg.her_dog.spot} is not open ground and nothing open within 3 m`);
        else if (this.her.moved) this.problems.push(`dog: ${this.cfg.her_dog.spot} falls in something solid; her dog lies ${this.her.moved.toFixed(2)} m off it (move the marker in the scene file)`);
      }
      catch (e) { this.problems.push(e.message); }
    }
    if (this.cfg.dog_b) {
      try {
        step('dog B: parse'); const B = L.b = {};
        let t2 = performance.now();
        const g2 = await parse(); B.parse_ms = ms(t2);
        step('dog B: coat'); t2 = performance.now();
        const coat = await new THREE.TextureLoader().loadAsync(new URL(this.cfg.dog_b.texture, this.root).href);
        L.coats++; B.coat_ms = ms(t2);
        coat.flipY = false; coat.colorSpace = THREE.SRGBColorSpace;
        const src = g1.scene.getObjectByName('stl_dog')?.material?.map;
        if (src) { coat.wrapS = src.wrapS; coat.wrapT = src.wrapT; coat.anisotropy = src.anisotropy; }
        step('dog B: its crossing'); t2 = performance.now();
        this.b = await new CrossDog(g2, meta, { name: 'dog_b', col: this.col, scene: this.scene, coat }).init(this.cfg.dog_b, this.markers, this.paths);
        this.dogs.push(this.b);
        B.init_ms = ms(t2); B.plan_ms = this.b.planMs ?? null;
      } catch (e) { this.problems.push(e.message); }
    } else L.b = { skipped: this.cfg.dog_b === false ? 'dog_b: false' : 'no dog_b' };
    L.mixers = this.dogs.filter((d) => d.mixer).length; L.dogs = this.dogs.map((d) => d.name); L.total_ms = ms(T0);
    return this;
  }

  get groups() { return this.dogs.map((d) => d.group); }

  // each frame: the player's feet (eye minus eye height) and dt; now in seconds
  update(dt, now, playerFeet) {
    if (this.off) return;
    dt = Math.min(dt, 0.1);
    if (this._last) this.player.speed += (Math.hypot(playerFeet.x - this._last.x, playerFeet.z - this._last.z) / Math.max(dt, 1e-3) - this.player.speed) * (1 - Math.exp(-dt / 0.2));
    this._last = (this._last || new THREE.Vector3()).copy(playerFeet);
    this.player.feet.copy(playerFeet);
    PROF?.b('d.agents');
    for (const d of this.dogs) if (!(this.only === 'her' && d !== this.her)) d.update(dt, now, this.player);
    PROF?.e('d.agents'); PROF?.b('d.sep');
    this.separate();
    PROF?.e('d.sep');
  }

  // PEOPLE ARE SOLID TO THE DOGS (2026-12-08, the author: "the dog also can walk into people"; note_by: claude): after the dogs'
  // own move, a dog within R of a person (the page's people(): [{x, y, z}] feet, every villager and route body shown) is pushed
  // straight out to R, then moved on its own walker so a wall still stops it. A dog lying or sitting too: a walker coming
  // through slides it aside rather than passing through it. The player is already solid to the dogs: solidFor.
  separate(R = 0.5) {
    const ppl = this.people?.(); if (!ppl?.length) return;
    for (const d of this.dogs) {
      if (!d.group.visible || (d.state === 'wait' && !d.resting) || d.state === 'gone') continue;
      for (const q of ppl) {
        if (Math.abs(q.y - d.pos.y) > 1.2) continue;
        const dx = d.pos.x - q.x, dz = d.pos.z - q.z, dd = Math.hypot(dx, dz);
        if (dd >= R) continue;
        const prev = new THREE.Vector3(d.pos.x, d.pos.y + 0.5, d.pos.z);
        const to = dd < 1e-3 ? new THREE.Vector3(q.x + R, prev.y, q.z) : new THREE.Vector3(q.x + dx / dd * R, prev.y, q.z + dz / dd * R);
        if (d.walker) d.walker.move(to, prev);
        d.pos.set(to.x, to.y - 0.5, to.z); d.sync();
        if (DOG_WAIT) d.blockedBy = q;
      }
    }
  }

  set inView(fn) { for (const d of this.dogs) d.inView = fn; }

  // the player can't walk through a dog (as the villagers: only towards it; moving away or round is always free)
  solidFor(p, prev, eye = 1.6) {
    for (const d of this.dogs) {
      if (!d.group.visible || Math.abs(d.pos.y - (p.y - eye)) > 1.2) continue;
      const r = 0.5, dN = Math.hypot(p.x - d.pos.x, p.z - d.pos.z), dP = Math.hypot(prev.x - d.pos.x, prev.z - d.pos.z);
      if (dN >= r || dN >= dP) continue;
      const k = r / Math.max(dN, 1e-3);
      p.x = d.pos.x + (p.x - d.pos.x) * k; p.z = d.pos.z + (p.z - d.pos.z) * k;
    }
  }

  talk(on, at, from = null) { this.her?.talk(on, at, from); }
  lead() { return this.her?.lead() || false; }
  set onBarkB(fn) { if (this.b) this.b.onBark = fn; }   // (pos) => dog B's bark, as onBark
  set onStep(fn) { for (const d of this.dogs) d.onStep = fn; }   // (pos, trotting) => a paw tap there (the page's sound)
  set onBark(fn) { if (this.her) this.her.onBark = fn; }   // (pos) => play the bark there (the page's sound)   // after her talk: her dog leads the way to the square (cfg.her_dog.lead)
  set onSniff(fn) { for (const d of this.dogs) d.onSniff = fn; }   // (pos, b) => one sniff there (either dog, on its sniff clip's beats)
  set onHuff(fn) { if (this.her) this.her.onHuff = fn; }           // (pos) => her dog's huff as it stops to wait while leading
  stayBy(at, faceYaw) { this.her?.stay(at, faceYaw); }   // the emptied state: her dog at her side (null: back to its spot)
  setVisible(on) { for (const d of this.dogs) if ((d.state !== 'wait' || d.resting) && d.state !== 'gone') d.group.visible = on; }
  // on/off as a whole (the page: its own era, and a scene state they are in; off in Shek Tsai Leng's emptied state): off, they
  // are hidden and not updated, so dog B can't start its crossing either
  // only: 'her' keeps her dog alone (dog B hidden and still): the emptied state, where her dog stays beside her (2026-11-25)
  setOn(on, only = null) {
    this.off = !on; this.only = on ? only : null; this.setVisible(on);
    if (on && only === 'her' && this.b) this.b.group.visible = false;
  }
  state() { return this.dogs.map((d) => ({ name: d.name, state: d.state, clip: d.curName, plan: d.planLog || null, planMs: d.planMs, planTimes: (d.planTimes || []).slice(), replans: d.replans || 0, coat: (() => { let m = null; d.model.traverse((o) => { if (o.isMesh && !m) m = o.material.map; }); return m ? (m.image?.currentSrc || m.image?.src || m.name || 'embedded').slice(-28) : null; })(), pos: d.pos.toArray().map((v) => +v.toFixed(2)), yaw: +d.yaw.toFixed(2), visible: d.group.visible, wag: +d.wagW.toFixed(2), log: d.log.slice(-8),
    ...(d === this.her ? { lead: { way: d.leadLog || null, leading: d.leading, done: d.ledDone, barked: !!d.barked, stops: (d.leadStops || []).slice(), left: d.lrt?.length ?? null, leash_at: d.leashAt ? d.leashAt.toArray().map((v) => +v.toFixed(1)) : null }, stay: d.stayAt ? d.stayAt.toArray().map((v) => +v.toFixed(2)) : null } : {}) })); }
}

// the test page (game/test/?scene=zz-stl-dog) injects this; the real page gets the hook lines (see the report)
export async function installDogs(T, cfg, { shadows = true, light = true } = {}) {
  const atmo = T.atmoRef?.();
  const root = new URL('../../', import.meta.url).href;
  const dogs = await new Dogs({ scene: T.scene, col: T.walker?.col, markers: T.sceneFile.markers, paths: T.sceneFile.paths, cfg: cfg || T.sceneFile.dog || {}, root }).load();
  if (atmo && shadows && !atmo._dogPatched) {   // the people's sun shadows and contact take the dogs too (as the hook would)
    const orig = atmo.peopleShadows.bind(atmo);
    atmo.peopleShadows = (groups, ...rest) => orig([...groups, ...dogs.groups], ...rest);
    atmo._dogPatched = true;
  }
  let last = performance.now();
  const eye = T.walker?.eye ?? 1.6;
  const loop = () => {
    const now = performance.now(), dt = (now - last) / 1000; last = now;
    const pos = T.view().pos;
    if (!dogs.paused) {
      dogs.update(dt, now / 1000, new THREE.Vector3(pos[0], pos[1] - eye, pos[2]));
      if (atmo && light) for (const g of dogs.groups) if (g.visible) atmo.lightPerson(g, dt);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  return dogs;
}
