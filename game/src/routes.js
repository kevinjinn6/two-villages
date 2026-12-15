// The route follower: background people who walk their own way through a scene (CLAUDE.md s. 7 path_<who>_<nnn>
// markers), on the scene's real collision, with lane manners and passing chats. note_by: claude, 2026-11-25 (unattended
// session), a draft for the author. The design: docs/stl_cast_plan_draft.md (the route follower), docs/stl_scene_brief.md
// s. 17.5 (the Hang Tau rhythm), docs/stl_life_review_2026-11-15.md (the figures); timings from the author's clips
// (work/stl_ref/people/README.md "Motion": the Hang Tau walker 1.1-1.3 m/s, passing chats 5-10 s, seated pairs 30 s+).
//
// A route is every path_<who>_<nnn> marker of the export, in order; its first marker's extras say how it is walked
// (a string holding JSON, as the exporter writes lists and objects, is parsed). The scene file's routes: <who> may add to
// or override them, and names the bodies:
//   mode        loop (to the end, then straight back to the first marker), pingpong (there and back), once (there, stop)
//   speed_mps   the walking pace; the walk clip is played at the rate its own stride gives for that pace (no foot sliding)
//   pause_s     a stop at each end (the movers' set-down and pick-up; the neighbour at her door)
//   phase       one number per body ([0, 0.5]: two walkers half a cycle apart); also sets how many bodies walk it
//   trigger     a zone_* the player enters before the route starts (its bodies stand hidden until then)
//   cycle_s, offset_s   the road's master cycle: a run starts at offset_s in every cycle_s; between runs the body waits,
//               hidden, at the first marker (the road's spawn, out of view below the bend)
//   beat_once   { trigger, at, dismount_s }: once, after the trigger, the body stops at marker `at` for dismount_s seconds,
//               looking at the player (the Hang Tau beat, brief s. 17.5)
//   yield_to_truck   (read, not acted on: no truck moves yet)
//   chat        the chance (0..1) that two bodies of any routes meeting head-on stop and talk; default 1
//   collide     false: on rails (the markers' line exactly, the floor followed, people still kept clear of): for a route
//               whose line runs through the dressing with no way round (the movers, 17 Nov export)
//   hold_if     { if, at, hurry }: while the condition holds, the body walks to marker `at` and waits there facing the player;
//               a marker on its own route is reached along the route (turning back if need be), hurry x the pace (1.5)
//               (the mover at the tailgate while the player carries her crate)
//               snap_m: while on the way and farther than this from the player, out of the player's sight (seen(), the page's),
//               the body is put at the marker at once (2026-12-03, the author: "the crate man was not there when i played. i
//               handed the crate to nobody": he walked the whole lane at 1.5x and the player got there first)
//               set: a flag set (setFlag(), the page's) once it is holding there, cleared when the hold ends (the hand-over
//               read waits on it)
//   figures     [{ id, rig, carry, bags, bike, shade }]: existing cast bodies by id, or new stand-ins (test_scene.js)
//
// Lane manners (brief s. 17.5; the life review's lane etiquette): a body meeting the player within 1.5 m ahead stops,
// steps to the side away from them and turns side-on, then waits; if the player stands in the way for long it passes
// round them where there is room, or (pingpong) turns back. Two bodies meeting head-on: a chat (5-10 s, 1 m apart, facing
// each other, taking turns), or one steps aside and both keep right. A body never comes within 0.65 m of the player or
// 0.55 m of another person, so it never pushes or walks through anyone.
// THE BODY'S ROOM (2026-12-04, the author, playing r11: "the lady walking by in the first scene will get out of your way if
// you get close, but she will walk into walls"; note_by: claude): the grid below tests a 0.32 m column at a 0.2 m cell's
// centre, so a body could stand up to ~0.25 m into a wall, her bags further (measured: 146 frames of 400 with her body box in
// the long house's wall while yielding, bags in a wall on most passes; work/checks/2026-12-04/play_bugs/). Every step now
// also tests the body's own shape at its exact place and heading on the walk collision (walker.col, the player's, with the
// prop and trunk solids): the body (0.19 m either side, 0.26 m with bags, knee to head), the walked bike, a carried box (shape()), turns on the
// spot included; her bags are drawn in towards her, hands and all, wherever they would cut something (dress()).
// The sidestep picks a side that fits all the way and inside the walk area (away from the player first, else the other side,
// else it stands where it is and waits); it walks back onto its line by an offset that eases out, not straight at the marker;
// and a body counted stuck no longer walks through things where the player can see it.
// In a scene state where the people are off (states: people: off), the bodies are hidden by the page and the routes stop.
// Tier: dramatised (staged movement), analogue bodies (stand-ins).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);
const BOX_FIT = typeof location === 'undefined' || new URLSearchParams(location.search).get('boxfit') !== '0';   // (2026-12-09) the carried box fitted between the hands
const flatD = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const yawOf = (dx, dz) => Math.atan2(dx, dz);   // the figures' convention: front = local +z
const parseX = (v) => { if (typeof v !== 'string') return v; const t = v.trim(); if (!/^[[{]/.test(t)) return v; try { return JSON.parse(t); } catch { return v; } };
const rnd = (a, b) => a + Math.random() * (b - a);
const fwd = (h) => new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
const right = (h) => new THREE.Vector3(-Math.cos(h), 0, Math.sin(h));   // (-f.z, f.x)

// the extras the route reads (anything else on a path marker is reported once, as a gap or a later job)
const KNOWN = ['mode', 'speed_mps', 'pause_s', 'phase', 'trigger', 'cycle_s', 'offset_s', 'beat_once', 'yield_to_truck', 'state', 'epoch', 'note', 'tier',
  'E', 'N', 'faces_deg', 'scene', 'source', 'name'];

export class Routes {
  // paths: { who: [marker...] } (test_scene.js sceneFile.paths); cfg: the scene file's routes:; bodyFor(spec, who, k) -> a
  // Figure (made or found by the page); walkerFor() -> a collider Walker for a body; player: { pos (eye) }; test(cond);
  // shown(f): may the page show this body now (era, state)
  // areaReach(x, z): how far out of the player's walk area a point is (<= 1 inside; the page's reach()); a sidestep never
  // leaves it (2026-12-04, the body's room below)
  constructor({ paths, markers, cfg = {}, bodyFor, walkerFor, player, test, shown, warn = console.warn, seen = null, setFlag = null, areaReach = null }) {
    Object.assign(this, { markers, player, test, shown, warn, seen, setFlag, areaReach });
    this.bodies = [];
    this.fired = new Set();   // zones entered
    this.clock = 0;
    this.gaps = [];
    this.stats = { bodies: 0, ms: 0, stuck: 0, chats: 0, yields: 0, passes: 0 };
    for (const [who, C] of Object.entries(cfg)) {
      if (C === false || C?.skip) continue;
      const all = paths?.[who];
      if (!all?.length) { warn(`routes ${who}: no path_${who}_* markers in the scene`); continue; }
      const ex = { ...(all[0].extras || {}) };   // (the route's settings stay on its first marker, whichever points are walked)
      // points: [i, ...] walks only those markers, in that order (2026-11-25, the play agent: path_y1_worker_1_000 lies inside
      // the store at the yard's south-west corner, so its worker walked out of a wall)
      const pts = C.points ? C.points.map((i) => all[i]).filter(Boolean) : all;
      for (const k of Object.keys(ex)) ex[k] = parseX(ex[k]);
      const unknown = Object.keys(ex).filter((k) => !KNOWN.includes(k));
      if (unknown.length) this.gaps.push(`path_${who}_000 extras not read: ${unknown.join(', ')}`);
      const R = { who, ...ex, ...C, pts };
      R.mode = R.mode || 'pingpong';
      R.speed = R.speed_mps ?? 1.0;
      const phases = [].concat(R.phase ?? 0);
      const figs = R.figures || [];
      if (!figs.length) { warn(`routes ${who}: no figures: (the bodies to walk it)`); continue; }
      if (phases.length > 1 && figs.length !== phases.length) this.gaps.push(`routes ${who}: ${phases.length} phases, ${figs.length} figures`);
      if (R.yield_to_truck) this.gaps.push(`routes ${who}: yield_to_truck read but not acted on (the truck does not move yet)`);
      // the visiting order: pingpong 0..n-1..1, loop and once 0..n-1
      const n = pts.length;
      R.seq = R.mode === 'pingpong' && n > 1 ? [...Array(n).keys(), ...[...Array(Math.max(0, n - 2)).keys()].map((i) => n - 2 - i)] : [...Array(n).keys()];
      R.ends = new Set([0, n - 1]);
      figs.forEach((spec, k) => {
        const f = bodyFor(spec, who, k);
        if (!f) return;
        const B = { R, spec, f, k, walker: walkerFor(), state: R.trigger ? 'wait_trigger' : 'walk', until: 0, v: 0, h: 0, c: 1, pos: new THREE.Vector3(),
          stuckT: 0, cool: new Map(), beatDone: false, offset: 0, offsetWant: 0, passLeft: 0, side: 1, noWay: 0, talkSwap: 0, hidden: false };
        this.place(B, phases.length >= figs.length ? +phases[k] : k / figs.length);
        if (R.cycle_s) { B.state = 'wait_cycle'; B.hidden = true; }
        if (R.trigger) B.hidden = R.mode === 'once';
        this.bodies.push(B);
        f.route = B;
      });
    }
    this.stats.bodies = this.bodies.length;
    this.lookers = [];
    this.cells = new Map();   // the standing grid (cell())
    this.free = {};   // marker name -> can a body stand on it
    addEventListener('gpnt:scene', this._onScene = (e) => this.onZone(e.detail));   // the page's zone events (test_scene.js zoneTick)
  }

  // seated or standing people who stay put but look about: at their partner mostly, at the player or a passer-by now and
  // then (brief s. 17.5: the stool neighbours "turn to each other, glance at passers-by")
  addLooker(f, partner) { this.lookers.push({ f, partner, yaw: 0, want: 0, next: 0, target: null }); }

  look(L, dt, all) {
    const f = L.f, m = f.model;
    if (!m || !f.group.visible) return;
    L.neck ||= m.getObjectByName('mixamorigNeck'); L.head ||= m.getObjectByName('mixamorigHead');
    if ((L.next -= dt) <= 0) {
      L.next = rnd(3, 8);
      const pl = this.player.pos, r = Math.random(), near = (p, k) => flatD(p, f.group.position) < k;
      const passer = all.find((o) => o.route && o.group.visible && near(o.group.position, 6));
      L.target = r < 0.25 && near(pl, 7) ? pl : r < 0.4 && passer ? passer.group.position : r < 0.85 && L.partner ? L.partner.group.position : null;
    }
    if (L.target) {
      const d = new THREE.Vector3(L.target.x - f.group.position.x, 0, L.target.z - f.group.position.z);
      L.want = THREE.MathUtils.clamp(angDiff(yawOf(d.x, d.z), f.yaw), -1.1, 1.1);
    } else L.want = 0;
    L.yaw += (L.want - L.yaw) * Math.min(1, dt * 2.2);
    f.group.updateMatrixWorld(true);
    // a clip with no head or neck track leaves last frame's turn on the bone: start from the pose before it, or the turn
    // piles up and the head spins (2026-11-26, the author: "the head spins over and over like a spinning top")
    L.mem ||= new Map();
    for (const b of [L.neck, L.head]) { const m = b && L.mem.get(b); if (m && b.quaternion.equals(m.after)) b.quaternion.copy(m.before); }
    const before = new Map([L.neck, L.head].filter(Boolean).map((b) => [b, b.quaternion.clone()]));
    turnHead(L.neck, L.head, L.yaw);
    for (const [b, q] of before) L.mem.set(b, { before: q, after: b.quaternion.clone() });
  }

  // what a body carries, laid over its clip: a box in both arms (carry: out = on the way up its route, to the van), a
  // shopping bag in each hand (bags), a bicycle walked by the handlebar on its right (bike). Stand-in props: plain shapes
  dress(B) {
    const { f, spec, R } = B, m = f.model;
    if (!m) return;
    const bn = B.bones ||= Object.fromEntries(Object.entries({ la: 'LeftArm', lf: 'LeftForeArm', lh: 'LeftHand', ra: 'RightArm', rf: 'RightForeArm', rh: 'RightHand', hips: 'Hips' })
      .map(([k, n]) => [k, m.getObjectByName('mixamorig' + n)]));
    if (!bn.la || !bn.ra) return;
    const g = f.group, hipY = g.worldToLocal(bn.hips.getWorldPosition(new THREE.Vector3())).y;
    if (spec.carry) {
      const S = R.seq, prev = S[(B.c - 1 + S.length) % S.length], up = S[B.c] > prev;
      const on = up && B.state !== 'hold' && B.state !== 'done';
      if (!B.box) { B.box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.28, 0.3), new THREE.MeshStandardMaterial({ color: 0x8a7a62, roughness: 0.9 })); B.box.castShadow = true; B.box.name = 'standin_box'; g.add(B.box); }
      B.box.visible = on;
      if (on && f.clips?.carry_walk) {   // its own two-handed clips: the box at the midpoint of the palms, level (the mover's v6 notes)
        const lp = bn.lh.getWorldPosition(new THREE.Vector3()), rp = bn.rh.getWorldPosition(new THREE.Vector3());
        // the box's width fitted between his hands (2026-12-09, the author: "his fingers go into the box"; note_by: claude): it was
        // 0.40 m whatever the clip's grip; the hand bones sit at the wrists, the palms and fingers ~5 cm inside them, so the box's
        // sides are put 5 cm in from each wrist (eased, as the grip breathes with the walk), within 0.22-0.46 m. ?boxfit=0: as before
        if (BOX_FIT) {
          const w = THREE.MathUtils.clamp(Math.abs(g.worldToLocal(lp.clone()).x - g.worldToLocal(rp.clone()).x) - 0.1, 0.22, 0.46);
          B.boxW = B.boxW == null ? w : B.boxW + (w - B.boxW) * Math.min(1, (this.dt || 0.016) * 8);
          B.box.scale.set(B.boxW / 0.4, 1, 1);
        }
        B.box.position.copy(g.worldToLocal(lp.add(rp).multiplyScalar(0.5)));
        B.box.rotation.set(0, 0, 0);
      } else if (on) {
        B.box.position.set(0, hipY + 0.1, 0.3);
        reach(bn.la, bn.lf, bn.lh, g.localToWorld(new THREE.Vector3(0.2, hipY + 0.08, 0.3)), 0.32);
        reach(bn.ra, bn.rf, bn.rh, g.localToWorld(new THREE.Vector3(-0.2, hipY + 0.08, 0.3)), 0.32);
      }
    }
    if (spec.bags) {
      if (!B.bags) {
        const mat = new THREE.MeshStandardMaterial({ color: 0x5a5a5a, roughness: 0.6 });
        // the bag's thin side out, its wide face along the walk, as a bag is carried (2026-12-04, the body's room: it was 0.24 m wide
        // across, its outer edge 0.58 m from her middle, in the lane's walls on most passes)
        B.bags = [0, 1].map(() => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.24), mat); b.castShadow = true; b.name = 'standin_bag'; g.add(b); return b; });
      }
      // a bag that would cut the walk collision (a wall, a prop, a trunk) is drawn in towards her, up to 0.2 m from her middle,
      // and her hand with it (2026-12-04, the body's room: as anyone with shopping in a narrow lane; the body itself keeps clear
      // by the steps' own test, shape())
      const col = B.walker.col, bb = new THREE.Box3(), c = new THREE.Vector3();
      const cuts = (x, y, z) => {
        bb.makeEmpty();
        for (const dx of [-0.05, 0.05]) for (const dz of [-0.12, 0.12]) for (const dy of [-0.14, 0.14]) bb.expandByPoint(g.localToWorld(c.set(x + dx, y + dy, z + dz)));
        return col.boxCount(bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z, 1) > 0;
      };
      B.bagX ||= [null, null];
      // THE ARMS ARE POSED EVERY FRAME (2026-12-08, the author: "weird janky movement in arm when walking with the bags"; note_by:
      // claude): the arm was laid over the clip only on the frames a bag cut a wall, so it popped between the walk clip's swing and
      // the reach. Now each arm always hangs to a point at her side (hand 0.23 m out, at the hip, a small fore-aft sway, the left and
      // right opposed, as a carried bag swings little), the bag drawn there; a wall pulls the point in as before (in at once, out
      // eased). The clip's own arm swing is gone while she carries: a bag in each hand does not swing wide.
      B.bagX ||= [null, null]; B.bagZ ||= [null, null];
      const swayT = this.clock * 5.2 * Math.min(1, (B.v || 0) / 0.8);
      // the hand's point is hung from the SHOULDER (2026-12-08, "her forearms jump more than her arms": a point fixed in the body's
      // frame swung against the shoulder as the walk clip bobbed and twisted the torso, and the forearm, aimed from the elbow, magnified
      // it): 0.96 of the arm's length straight below it (and out to x, fore or aft by the sway), so the arm hangs near straight and the
      // elbow has little to jump about
      const L = B.armLen ||= bn.la.getWorldPosition(new THREE.Vector3()).distanceTo(bn.lf.getWorldPosition(new THREE.Vector3())) + bn.lf.getWorldPosition(new THREE.Vector3()).distanceTo(bn.lh.getWorldPosition(new THREE.Vector3()));
      [bn.lh, bn.rh].forEach((h, i) => {
        const arm = i ? bn.ra : bn.la, sg = i ? -1 : 1, sh = g.worldToLocal(arm.getWorldPosition(new THREE.Vector3()));
        let x = 0.25, z = 0.035 * Math.sin(swayT + i * Math.PI);
        const at = (xx) => { const dx = xx - Math.abs(sh.x), dz = z, dy = Math.sqrt(Math.max(0.01, (0.96 * L) ** 2 - dx * dx - dz * dz)); return sh.y - dy; };
        if (cuts(sg * x, at(x) - 0.19, z)) { x = 0.2; for (let k = 0.21; k > 0.2; k -= 0.04) if (!cuts(sg * k, at(k) - 0.19, z)) { x = k; break; } }
        const was = B.bagX[i] ?? 0.25;
        x = x < was ? x : was + (x - was) * 0.25;   // in at once, out eased
        B.bagX[i] = x;
        B.bagZ[i] = B.bagZ[i] == null ? z : B.bagZ[i] + (z - B.bagZ[i]) * 0.35;
        const hy = at(x);
        B.bags[i].position.set(sg * x * 1.1, hy - 0.19, sh.z + B.bagZ[i]);
        reach(arm, i ? bn.rf : bn.lf, h, g.localToWorld(new THREE.Vector3(sg * x, hy, sh.z + B.bagZ[i])), 0.05);
        // eased frame to frame (the clip's own arm roll still swings the pose a few degrees each step: a low-pass on the two
        // bones' rotations, ~0.1 s, so what is seen is the carry, not the clip's swing under it)
        const kq = 1 - Math.exp(-(this.dt || 0.016) / 0.1), AQ = B.armQ ||= {};
        for (const b of [arm, i ? bn.rf : bn.lf]) {
          const q = AQ[b.uuid]; if (q) b.quaternion.copy(q).slerp(b.quaternion, kq);
          AQ[b.uuid] = b.quaternion.clone(); b.updateMatrixWorld(true);
        }
      });
    }
    if (spec.bike) {
      if (!B.bike) { B.bike = bikeMesh(); g.add(B.bike); }
      B.bike.position.set(-0.5, 0, 0.12);
      reach(bn.ra, bn.rf, bn.rh, g.localToWorld(new THREE.Vector3(-0.3, hipY + 0.12, 0.58)), 0.1);
    }
  }

  // a body put at phase (0..1) of its route's cycle (arc length, pauses not counted)
  place(B, phase) {
    const { R } = B, P = R.pts, S = R.seq, closed = R.mode !== 'once';
    const legs = [];
    for (let c = 0; c < S.length - (closed ? 0 : 1); c++) { const a = P[S[c]], b = P[S[(c + 1) % S.length]]; legs.push([c, a, b, flatD(a, b)]); }
    const L = legs.reduce((s, l) => s + l[3], 0);
    let s = ((phase % 1) + 1) % 1 * L;
    for (const [c, a, b, d] of legs) {
      if (s <= d || c === legs[legs.length - 1][0]) {
        const t = d > 0 ? Math.min(1, s / d) : 0;
        B.pos.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
        B.c = (c + 1) % S.length;
        B.h = yawOf(b.x - a.x, b.z - a.z);
        break;
      }
      s -= d;
    }
    const fl = B.walker.floorAt(B.pos.x, B.pos.y + 0.5, B.pos.z);
    if (fl) B.pos.y = fl.y;
    this.sync(B);
  }

  onZone(d) { if (d?.kind === 'zone' && d.phase === 'enter') this.fired.add(d.zone); }

  sync(B) {
    const f = B.f;
    f.group.position.copy(B.pos);
    f.walk = null;
  }

  // the people a body must keep clear of: the player and every other person shown
  others(B, all) {
    const out = [{ p: this.player.pos, player: true }];
    for (const f of all) if (f !== B.f && f.group.visible) out.push({ p: f.group.position, f, B: f.route || null });
    return out;
  }

  update(dt, allFigures) {
    const t0 = performance.now();
    this.clock += dt; this.dt = dt;
    const all = Object.values(allFigures);
    for (const B of this.bodies) {
      const f = B.f, may = this.shown(f);
      if (!may) { if (B.state === 'chat') this.endChat(B); f.group.visible = false; continue; }
      // hidden phases (waiting for the cycle or a trigger)
      if (B.state === 'wait_cycle') {
        const { cycle_s: cy, offset_s: off = 0 } = B.R;
        B.nextRun ??= off;
        if (this.clock >= B.nextRun) {
          while (B.nextRun <= this.clock) B.nextRun += cy;
          B.state = 'walk'; B.hidden = false; B.c = 1; B.v = 0;
          const p0 = B.R.pts[0], p1 = B.R.pts[1] || p0; B.pos.set(p0.x, p0.y, p0.z); B.h = yawOf(p1.x - p0.x, p1.z - p0.z);
        }
      } else if (B.state === 'wait_trigger') {
        if (this.fired.has(B.R.trigger)) { B.state = 'walk'; B.hidden = false; }
      }
      f.routeHidden = B.hidden;
      f.group.visible = !B.hidden;
      if (B.hidden) continue;
      const tb = performance.now();
      this.step(B, dt, all);
      B.ms = 0.95 * (B.ms || 0) + 0.05 * (performance.now() - tb);
      this.sync(B);
      f.group.updateMatrixWorld(true);
      this.dress(B);
    }
    for (const L of this.lookers) this.look(L, dt, all);
    this.stats.ms = +(0.9 * this.stats.ms + 0.1 * (performance.now() - t0)).toFixed(3);
  }

  // the body's clip, and the walk's playback rate from its stride
  clip(B, name) {
    const f = B.f;
    // a body with its own carry clips (the mover, 2026-11-30: carry_walk, carry_idle, both hands on a box) uses them while it
    // carries; the stand-in box then rides the midpoint of its palms (dress) instead of the arms being reached onto it
    if (B.spec.carry && B.box?.visible && f.clips) { const c = name === 'walk' ? 'carry_walk' : name === 'idle' ? 'carry_idle' : null; if (c && f.clips[c]) name = c; }
    f.hold = name === 'idle' ? null : name;
    if (name === 'carry_walk' && f.mixer) {
      const a = f.action('carry_walk'), st = f.strideC || f.strideV || 1.1;   // (its own clip's stride: the page measures each, 2026-12-09)
      if (a) a.timeScale = THREE.MathUtils.clamp(B.v / st, 0.35, 1.7);
    }
    if (name === 'walk' && f.mixer) {
      const a = f.action('walk'), st = f.strideV || 1.1;
      if (a) a.timeScale = THREE.MathUtils.clamp(B.v / st, 0.35, 1.7);
    }
  }

  step(B, dt, all) {
    const { R, f } = B, P = R.pts, now = this.clock;
    const pl = this.player.pos;
    // hold_if: walk to its marker and wait there (the mover takes her crate)
    const H = R.hold_if || B.spec.hold_if;
    if (H && this.test(H.if)) {
      const m = this.markers[H.at], k = P.findIndex((q) => q.name === H.at);
      if (k >= 0) {   // a marker on its own route (the movers' tailgate, path_movers_016 since the re-plan, 2026-11-25): walk the
        // route to it, turning back if it was walking away from it (straight there went through the houses of the lane), then hold
        if (B.holdK !== k && B.state !== 'hold') {
          B.holdK = k;
          const n = P.length, t = R.seq[B.c], up = R.mode !== 'pingpong' || B.c < n;
          if (R.mode === 'pingpong' && n > 1) {
            if (!up && k > t) B.c = Math.min(t + 1, n - 1);                       // heading down, the marker above: back up
            else if (up && k < t) B.c = t - 1 <= 0 ? 0 : 2 * n - 1 - t;          // heading up, the marker below: back down
          }
          if (B.state === 'pause' || B.state === 'chat') B.state = 'walk';
        }
        // snap_m (2026-12-03): far from the player and out of their sight, he is simply there, waiting
        if (H.snap_m && B.state !== 'hold' && flatD(B.pos, pl) > H.snap_m && !(this.seen && this.seen(new THREE.Vector3(B.pos.x, B.pos.y + 1.5, B.pos.z)))) {
          const q = P[k]; B.pos.set(q.x, q.y, q.z);
          const fl = B.walker.floorAt(q.x, q.y + 0.5, q.z); if (fl) B.pos.y = fl.y;
          B.state = 'hold'; B.holdAt = q; B.v = 0; B.detour = null; B.prog = null; this.sync(B);
        }
      } else if (m && B.state !== 'hold') { B.state = 'hold'; B.holdAt = m; }
      if (H.set && this.setFlag) this.setFlag(H.set, B.state === 'hold');
    } else { if (B.state === 'hold') B.state = 'walk'; B.holdK = null; if (H?.set && this.setFlag) this.setFlag(H.set, false); }

    if (B.state === 'pause' || B.state === 'beat' || B.state === 'done') {
      B.v = 0; this.clip(B, 'idle');
      if (B.state === 'beat') f.faceTo(pl);
      if (B.state !== 'done' && now > B.until) B.state = 'walk';
      return;
    }
    if (B.state === 'chat') return this.chatStep(B, dt);

    const target = B.state === 'hold' ? B.holdAt : P[R.seq[B.c]];
    const idx = R.seq[B.c];
    const stop = B.state === 'hold' || (R.ends.has(idx) && (R.pause_s || R.mode === 'once')) || (R.beat_once && !B.beatDone && this.fired.has(R.beat_once.trigger) && target.name === R.beat_once.at);
    const to = new THREE.Vector3(target.x - B.pos.x, 0, target.z - B.pos.z);
    const dist = to.length();

    // arrived (a marker on a spot no one can stand, as path_movers_001 among the square's clutter: reached from nearer by)
    const free = target.name ? (this.free[target.name] ??= this.standAt(B.walker, target.x, target.y, target.z) !== null) : true;
    // the player standing on the marker (within 1 m of it) counts it reached from nearer than 1.6 m (1.2 m at a stop): a body may
    // not come within 0.65 m of the player, so it circled them, yielding, passing and turning back to the marker (2026-12-04,
    // overnight; note_by: claude: the player at the movers' 004 and the neighbour's 003, work/checks/2026-12-04/overnight/routes/)
    const onIt = flatD(pl, target) < 1.0;
    if (dist < (onIt ? (stop ? 1.2 : 1.6) : stop ? (free ? 0.15 : 0.8) : (free ? 0.7 : 1.3))) {
      if (B.state === 'hold') { B.v = 0; this.clip(B, 'idle'); f.faceTo(pl); return; }
      if (B.holdK === idx) { B.state = 'hold'; B.holdAt = target; B.v = 0; this.clip(B, 'idle'); f.faceTo(pl); return; }   // reached along the route
      if (R.beat_once && !B.beatDone && this.fired.has(R.beat_once.trigger) && target.name === R.beat_once.at) {
        B.beatDone = true; B.state = 'beat'; B.until = now + (R.beat_once.dismount_s ?? 6);
      } else if (R.ends.has(idx) && R.pause_s) { B.state = 'pause'; B.until = now + R.pause_s; f.wantYaw = B.h; }
      if (R.mode === 'once' && B.c === R.seq.length - 1) { B.state = 'done'; return; }
      if (R.cycle_s && idx === 0 && B.c === 0) { B.state = 'wait_cycle'; B.hidden = true; return; }
      B.c = (B.c + 1) % R.seq.length;
      return;
    }

    // the way: towards the target shifted sideways by the body's offset (keeping right to pass someone), the corner rounded
    // (blended into the next leg within 2 m)
    const prevP = B.state === 'hold' ? B.pos : P[R.seq[(B.c - 1 + R.seq.length) % R.seq.length]];
    const leg = new THREE.Vector3(target.x - prevP.x, 0, target.z - prevP.z);
    if (leg.lengthSq() < 1e-6) leg.copy(to);
    leg.normalize();
    B.offset += ((B.passLeft > 0 ? B.offsetWant : 0) - B.offset) * Math.min(1, dt * 1.5);
    const aim = new THREE.Vector3(target.x, 0, target.z).addScaledVector(right(yawOf(leg.x, leg.z)), B.offset);
    // a detour (below: no headway for 1.5 s): first to a free point a little ahead and to one side, then on
    if (B.detour) {
      if (flatD(B.pos, B.detour) < 0.3 || now - B.detour.t > 5) { B.detour = null; B.prog = null; }
      else aim.set(B.detour.x, 0, B.detour.z);
    }
    const toA = aim.sub(new THREE.Vector3(B.pos.x, 0, B.pos.z));
    let dir = toA.lengthSq() > 1e-6 ? toA.normalize() : to.clone().divideScalar(dist);
    if (!stop && dist < 2.0) {
      const nx = P[R.seq[(B.c + 1) % R.seq.length]], nd = new THREE.Vector3(nx.x - target.x, 0, nx.z - target.z);
      if (nd.lengthSq() > 1e-4) dir.lerp(nd.normalize(), (1 - dist / 2.0) * 0.5).normalize();
    }

    // lane manners: who is ahead within 1.5 m (a corridor 0.75 m either side for the player, 0.6 m for others)
    const F = fwd(B.h), Rt = right(B.h);
    let ahead = null, aheadD = Infinity;
    for (const o of this.others(B, all)) {
      const d = new THREE.Vector3(o.p.x - B.pos.x, 0, o.p.z - B.pos.z);
      if (Math.abs(o.p.y - (o.player ? 1.6 : 0) - B.pos.y) > 1.5) continue;
      const along = d.dot(F), lat = Math.abs(d.dot(Rt)), dd = d.length();
      if (dd < 1.5 && along > 0.1 && lat < (o.player ? 0.75 : 0.6) && dd < aheadD) { ahead = { ...o, d, along, dd }; aheadD = dd; }
    }
    let want = R.speed * (B.holdK != null && B.state !== 'hold' ? (H?.hurry ?? 1.5) : 1);   // on its way to a hold_if marker: brisker (hold_if.hurry)
    if (ahead) {
      const oB = ahead.B;
      const headOn = oB && (oB.state === 'walk' || oB.state === 'hold') && Math.cos(angDiff(oB.h, B.h)) < -0.5;
      if (ahead.player) {
        if (B.state !== 'yield') this.beginYield(B, ahead);
      } else if (headOn) {
        const key = [B.f.def.id, oB.f.def.id].sort().join('|');
        const chatP = Math.min(R.chat ?? 1, oB.R.chat ?? 1);
        if (!(B.cool.get(key) > now) && oB.state === 'walk' && B.holdK == null && oB.holdK == null) {   // (no chat on the way to a hold)
          B.cool.set(key, now + 45); oB.cool.set(key, now + 45);
          if (Math.random() < chatP) { this.beginChat(B, oB, key); return; }
        }
        if (!(B.passLeft > 0)) {   // keep right, both, for the next 3 m: they pass about 1.1 m apart
          this.stats.passes++;
          for (const X of [B, oB]) { X.offsetWant = 0.55 * (X.side || 1); X.passLeft = 3; }
        }
      } else if (oB && oB.state === 'walk' && Math.cos(angDiff(oB.h, B.h)) > 0.3) {
        if (ahead.dd < 1.2) want = 0;   // going the same way: follow behind
      } else if (!(B.passLeft > 0)) {   // someone standing (a stool, a door, a mover waiting): round them
        B.offsetWant = (ahead.d.dot(Rt) > 0 ? -0.75 : 0.75); B.passLeft = 2.5; this.stats.passes++;
      }
    }
    if (B.state === 'yield') { if (this.yieldStep(B, dt, dir)) return; }

    // heading, eased and rate-limited (about 130 deg/s); slower through a sharp turn and into a stop
    const dh = angDiff(yawOf(dir.x, dir.z), B.h);
    // (2026-12-04, the body's room: a turn on the spot swung her bags into the wall at the lane's bend, and there she stuck:
    // the turn is taken only where the body fits at the new heading, else half of it, else none this frame; a body already
    // pressed into something turns freely)
    {
      const turn = THREE.MathUtils.clamp(dh, -2.3 * dt, 2.3 * dt), p = B.pos;
      if (Math.abs(turn) > 1e-5 && (B.ghostT > 0 || B.R.collide === false)) B.h += turn;
      else if (Math.abs(turn) > 1e-5) {
        if (this.fits(B, p.x, p.y, p.z, B.h + turn)) B.h += turn;
        else if (this.fits(B, p.x, p.y, p.z, B.h + turn / 2)) B.h += turn / 2;
        else if (!this.fits(B, p.x, p.y, p.z, B.h)) B.h += turn;
        else this.stats.turnHeld = (this.stats.turnHeld || 0) + 1;
      }
    }
    want *= Math.max(0.3, Math.cos(dh));
    if (stop) want *= Math.min(1, 0.35 + dist / 1.2);
    B.v += (want - B.v) * Math.min(1, dt * 2.5);
    const before = B.pos.clone();
    this.move(B, fwd(B.h).multiplyScalar(B.v * dt), all);
    const moved = flatD(before, B.pos);
    if (B.passLeft > 0) B.passLeft -= Math.max(moved, dt * 0.6);
    // headway is getting nearer the target (moving to and fro between two blocked cells is none). None for 3 s: a wider
    // offset each try (0.6 / 1.4 / 2.2 m, either side: round a thing in the way, as the parked truck on the walkers' line);
    // none for 7 s with nobody in the way: 3 s along the route regardless, at ground level (counted in stats.stuck)
    if (!B.prog || B.prog.target !== target || dist < B.prog.d - 0.15) { B.prog = { target, d: dist, t: now }; B.tries = 0; }
    B.noWay = want > 0.1 && B.state === 'walk' ? now - B.prog.t : 0;
    if (B.noWay > 1.5 && !B.detour) {   // the nearest free line: 1-1.8 m on, up to 1.4 m to either side, all standable
      const Fl = fwd(yawOf(leg.x, leg.z)), Rl = right(yawOf(leg.x, leg.z)), W = B.walker;
      const clear = (p) => { const L = flatD(B.pos, p), n = Math.max(2, Math.ceil(L / 0.2)); for (let k = 1; k <= n; k++) if (this.standAt(W, B.pos.x + (p.x - B.pos.x) * k / n, B.pos.y, B.pos.z + (p.z - B.pos.z) * k / n) === null) return false; return true; };
      search: for (const o of [0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) for (const on of [1.0, 1.8]) {
        const p = B.pos.clone().addScaledVector(Fl, on).addScaledVector(Rl, o);
        if (clear(p)) { B.detour = p; B.detour.t = now; this.stats.detours = (this.stats.detours || 0) + 1; break search; }
      }
    }
    if (B.noWay > 4 + 3 * (B.tries || 0) && !(B.passLeft > 0)) { B.tries = (B.tries || 0) + 1; B.side = -(B.side || 1); B.offsetWant = B.side * Math.min(2.2, 0.6 + 0.8 * Math.floor(B.tries / 2)); B.passLeft = 3; }
    if (B.noWay > 7 && !this.blockedByPerson(B, all)) {
      B.ghostT = 3; B.prog = null; this.stats.stuck++;
      (this.stats.stuckAt ||= []).push([B.f.def.id, ...B.pos.toArray().map((v) => +v.toFixed(1))]);
      if (this.stats.stuckAt.length > 12) this.stats.stuckAt.shift();
    }
    // the feet on the ground, always (2026-11-26, the author: "man walking above grade ... i thought we fixed the characters to be
    // stapled on ground"): the grid cell's floor is a 0.2 m cell's centre and only taken within 0.22 m of the body, so on a heap
    // or a slope the body kept its old height and floated. The floor right under the body, within 0.9 m either way, eased on
    if (B.walker?.floorAt) { const fl = B.walker.floorAt(B.pos.x, B.pos.y + 0.9, B.pos.z); if (fl && fl.y - B.pos.y <= 0.9) B.pos.y += (fl.y - B.pos.y) * Math.min(1, dt * 14); }   // (down from any height: 2026-11-30)
    f.yaw = f.wantYaw = B.h;
    this.clip(B, B.v > 0.12 && moved > 0.03 * dt ? 'walk' : 'idle');
  }

  // where a body may stand, cached on a 0.2 m grid (and 0.6 m in height) as it is first asked: the floor under the cell's
  // centre (collider ray down) and the body's column clear of anything above a kerb (Walker.columnClear: a box from knee to
  // head, as the player's). Each cell is tested once, so a body costs a few lookups a frame, however dense the meshes round
  // it (the parked truck's cell cost ~1 ms a ray, 2026-11-25)
  cell(W, x, y, z) {
    const i = Math.round(x / 0.2), k = Math.round(z / 0.2), key = `${i},${k},${Math.round(y / 0.6)}`;
    let c = this.cells.get(key);
    if (!c) {
      const cx = i * 0.2, cz = k * 0.2, fl = W.floorAt(cx, y, cz);
      c = fl ? { y: fl.y, ok: W.columnClear(cx, fl.y, cz) } : { y: null, ok: false };
      this.cells.set(key, c);
      this.stats.cells = this.cells.size;
    }
    return c;
  }

  standAt(W, x, y0, z) { const c = this.cell(W, x, y0, z); return c.ok && Math.abs(c.y - y0) <= 0.22 ? c.y : null; }

  // one step on the grid above: straight on if the body can stand there, else the step turned 30 / 60 / 90 deg to either
  // side (the right first, as people keep right; the one going furthest on wins), else none. Never closer to the player
  // than 0.65 m or to another person than 0.55 m: such a step slides round them on the body's right instead
  move(B, m, all) {
    const len = m.length();
    if (len < 1e-7) return;
    const W = B.walker, h0 = yawOf(m.x, m.z);
    // a stuck body walks through things only out of the player's sight (2026-12-04, the body's room): seen, it keeps to the
    // collision and waits (its 3 s are spent all the same)
    const ghostSeen = B.ghostT > 0 && B.R.collide !== false && this.seen && this.seen(new THREE.Vector3(B.pos.x, B.pos.y + 1.2, B.pos.z));
    if (ghostSeen) { B.ghostT -= len / Math.max(B.v, 0.05); this.stats.ghostHeld = (this.stats.ghostHeld || 0) + 1; }
    else if (B.ghostT > 0 || B.R.collide === false) {   // (see step: no headway for 7 s; or a route on rails, collide: false) along the route regardless, at ground level, never climbing
      if (B.ghostT > 0) B.ghostT -= len / Math.max(B.v, 0.05);
      const q = B.pos.clone().add(m), c = this.cell(W, q.x, B.pos.y, q.z);
      q.y = c.y !== null && c.y - B.pos.y <= 0.22 ? c.y : B.pos.y;   // down any drop, up a kerb at most (2026-11-30, the author: the movers "still walk in the air": stl-mover-2 kept 9.85 m over 8.4-8.8 m ground for 20 m after a house front)
      B.pos.copy(q); return;
    }
    // the grid cell, then the body's own shape at the exact place (fits; a body already pressed into something may make any
    // move that leaves it less so, so it can always get out)
    let n0 = null;
    const roomy = (q) => { const n = this.overlapN(B, q.x, q.y, q.z, B.h); if (n === 0) return true; n0 ??= this.overlapN(B, B.pos.x, B.pos.y, B.pos.z, B.h); return n < n0; };
    const tryStep = (s) => { const y = this.standAt(W, B.pos.x + s.x, B.pos.y, B.pos.z + s.z); if (y === null) return null; const q = new THREE.Vector3(B.pos.x + s.x, y, B.pos.z + s.z); return roomy(q) ? q : null; };
    const turned = (deg) => fwd(h0 - THREE.MathUtils.degToRad(deg)).multiplyScalar(len * Math.max(0.5, Math.cos(THREE.MathUtils.degToRad(deg))));
    let q = tryStep(m);
    if (!q) for (const deg of [30, -30, 60, -60, 90, -90]) { q = tryStep(turned(deg)); if (q) break; }
    if (!q) q = B.pos.clone();
    const people = this.others(B, all), tooClose = (x) => people.find((o) => { const dn = flatD(x, o.p); return dn < (o.player ? 0.65 : 0.55) && dn < flatD(B.pos, o.p) - 1e-4; });
    const o = tooClose(q);
    if (o) {
      const n = new THREE.Vector3(B.pos.x - o.p.x, 0, B.pos.z - o.p.z).normalize();
      let s2 = m.clone(); const into = s2.dot(n); if (into < 0) s2.addScaledVector(n, -into);
      if (s2.length() < len * 0.5) { const t = new THREE.Vector3(-n.z, 0, n.x); if (t.dot(right(B.h)) < 0) t.negate(); s2 = t.multiplyScalar(len * 0.7); }
      const q2 = tryStep(s2);
      q = q2 && !tooClose(q2) ? q2 : B.pos.clone();
    }
    q.y = B.pos.y + (q.y - B.pos.y) * 0.5;   // the floor's cell steps eased
    B.pos.copy(q);
  }

  blockedByPerson(B, all) { return this.others(B, all).some((o) => flatD(B.pos, o.p) < (o.player ? 0.8 : 0.7)); }

  // ---- the body's room (2026-12-04; see the header) ----
  // the body's shape: boxes [right, forward, half-width, from, to] in the body's frame (metres; right = right(h), heights
  // above the feet). The body 0.19 m either side from the knee (the step, 0.3 m) to 1.45 m (the route walkers' head, the
  // lane's low eaves); the walked bike on the right (0.5 m out, its wheels and bars); the carried box in front while carried.
  // The bags are not in it (a strict 1.1 m wide shape stuck her at the lane's bend, 2026-12-04): dress() draws them in instead
  shape(B) {
    if (!B.shape) {
      B.shape = [[0, 0, B.spec.bags ? 0.26 : 0.19, 0.3, 1.45]];   // (with bags: room for them drawn in at her sides, dress())
      if (B.spec.bike) B.shape.push([0.5, -0.45, 0.08, 0.3, 1.0], [0.5, 0.1, 0.08, 0.3, 1.0], [0.5, 0.55, 0.1, 0.3, 1.0]);
      B.boxShape = [0, 0.28, 0.17, 0.85, 1.2];
    }
    return B.spec.carry && B.box?.visible ? [...B.shape, B.boxShape] : B.shape;
  }

  // triangles of the walk collision (the player's walker.col, with the prop and trunk solids) cutting the body's shape at
  // (x, y, z) facing yaw h; limit: stop counting there
  overlapN(B, x, y, z, h, limit = 8) {
    const col = B.walker.col, F = fwd(h), Rt = right(h);
    let n = 0;
    for (const [r, f, k, y0, y1] of this.shape(B)) {
      const cx = x + Rt.x * r + F.x * f, cz = z + Rt.z * r + F.z * f;
      n += col.boxCount(cx - k, y + y0, cz - k, cx + k, y + y1, cz + k, limit - n);
      if (n >= limit) break;
    }
    return n;
  }

  fits(B, x, y, z, h) { return this.overlapN(B, x, y, z, h, 1) === 0; }

  // the sidestep's end: s metres to side sg (+1 right, -1 left) of the body, reached in a straight line that fits all the way
  // (every 0.05 m, facing on), on floor within a kerb of its own, standing side-on there (facing faceH), inside the walk area
  // (or, outside it, no further out), and no nearer the player than 0.65 m; null if not
  sideSpot(B, sg, s, faceH) {
    const W = B.walker, Rt = right(B.h), p0 = B.pos;
    const n = Math.max(2, Math.ceil(s / 0.05));
    let y = p0.y;
    for (let k = 1; k <= n; k++) {
      const x = p0.x + Rt.x * sg * s * k / n, z = p0.z + Rt.z * sg * s * k / n;
      const fl = W.floorAt(x, y + 0.3, z);
      if (!fl || Math.abs(fl.y - y) > 0.22) return null;
      y = fl.y;
      if (!this.fits(B, x, y, z, B.h)) return null;
    }
    const p = new THREE.Vector3(p0.x + Rt.x * sg * s, y, p0.z + Rt.z * sg * s);
    if (!this.fits(B, p.x, p.y, p.z, faceH) || !this.fits(B, p.x, p.y, p.z, (B.h + faceH) / 2)) return null;   // (side-on there, and half-way round)
    if (this.areaReach) { const r1 = this.areaReach(p.x, p.z); if (r1 > 1 && r1 > this.areaReach(p0.x, p0.z) + 1e-6) return null; }
    if (flatD(p, this.player.pos) < 0.65) return null;
    return p;
  }

  // ---- lane manners with the player ----
  beginYield(B, ahead) {
    const lat = ahead.d.dot(right(B.h)), away = lat > 0 ? -1 : 1;   // step away from the player's side first
    B.state = 'yield'; B.yieldT = 0; B.v = 0; this.stats.yields++;
    B.playerAt0 = this.player.pos.clone();
    // the side and the step (2026-12-04, the body's room): away from the player, else the other side, the widest of 0.45 /
    // 0.35 / 0.25 / 0.15 m that fits all the way and side-on at its end; neither side: no step, it stands and waits
    B.sideTo = null; B.sideSign = away;
    pick: for (const sg of [away, -away]) for (const s of [0.45, 0.35, 0.25, 0.15]) {
      const p = this.sideSpot(B, sg, s, B.h + sg * Math.PI / 2);
      if (p) { B.sideSign = sg; B.sideTo = p; break pick; }
    }
    if (!B.sideTo) this.stats.yieldNoRoom = (this.stats.yieldNoRoom || 0) + 1;
    // side-on, facing across the lane towards the passing player, back to the wall; with no step, side-on only if it fits
    // where it stands (else it keeps facing on)
    const fh = B.h + B.sideSign * Math.PI / 2;
    B.faceH = B.sideTo || this.fits(B, B.pos.x, B.pos.y, B.pos.z, fh) ? fh : B.h;
  }

  // back onto its line after a yield (2026-12-04, the body's room): the sideways distance from the leg it is on becomes the
  // walk's offset, which eases out over the next 2-3 m (step()), so it drifts back as it walks on instead of turning
  // straight at the marker (which cut the corner at a bend)
  rejoin(B) {
    const P = B.R.pts, S = B.R.seq, a = P[S[(B.c - 1 + S.length) % S.length]], b = P[S[B.c]];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (L > 1e-3) { const Rt = right(yawOf(b.x - a.x, b.z - a.z)); B.offset = THREE.MathUtils.clamp((B.pos.x - a.x) * Rt.x + (B.pos.z - a.z) * Rt.z, -1, 1); }
    B.offsetWant = 0; B.passLeft = 0; B.state = 'walk';
  }

  // returns true while the body stays yielding (the frame handled)
  yieldStep(B, dt, dir) {
    const f = B.f, pl = this.player.pos;
    B.yieldT += dt;
    B.prog = null;   // headway is measured afresh once it walks on: the time spent yielding is not "no headway" (else it walked on
                     // only to be counted stuck at once and walked 3 s through anything; 2026-12-04, note_by: claude)
    const d = new THREE.Vector3(pl.x - B.pos.x, 0, pl.z - B.pos.z), F = fwd(B.h);
    const behind = d.dot(F) < -0.3, far = d.length() > 2.2;
    if ((behind || far) && B.yieldT > 0.8) { this.rejoin(B); return false; }
    // step aside along the line beginYield checked (it fits all the way), then stand side-on
    if (B.sideTo) {
      const to = new THREE.Vector3(B.sideTo.x - B.pos.x, 0, B.sideTo.z - B.pos.z), L = to.length(), s = Math.min(L, 0.7 * dt);
      if (L < 1e-3) B.sideTo = null;
      else {
        const q = B.pos.clone().addScaledVector(to, s / L);
        q.y = B.pos.y + (B.sideTo.y - B.pos.y) * (s / L);
        if (this.fits(B, q.x, q.y, q.z, B.h) && flatD(q, pl) >= 0.65) B.pos.copy(q); else B.sideTo = null;   // (someone came in the way: it stops there)
      }
    }
    f.wantYaw = B.faceH;
    this.clip(B, 'idle');
    // the player stays in the way: after 6 s pass round them (where there is room); after 15 s turn back (pingpong)
    const still = pl.distanceTo(B.playerAt0) < 0.6;
    if (!still) { B.playerAt0.copy(pl); B.yieldT = Math.min(B.yieldT, 1); }
    if (B.yieldT > 6 && still) {
      const before = B.pos.clone();
      const pass = fwd(B.h).add(right(B.h).multiplyScalar(B.sideSign * 0.6)).normalize();
      B.v = 0.6;
      this.move(B, pass.multiplyScalar(0.6 * dt), []);
      const ok = flatD(before, B.pos) > 0.6 * dt * 0.4;
      if (ok) { f.wantYaw = f.yaw = B.h; this.clip(B, 'walk'); if (B.yieldT > 9) { this.rejoin(B); this.stats.passes++; } return true; }
      if (B.yieldT > 15 && B.R.mode === 'pingpong') {   // no room: turn back
        const S = B.R.seq; B.c = (S.length - B.c) % S.length; B.h += Math.PI; B.state = 'walk';
      }
    }
    return true;
  }

  // ---- chats: two bodies meeting head-on stop about 1 m apart, face each other and take turns, 5-10 s ----
  beginChat(A, B, key) {
    const dur = rnd(5, 10), now = this.clock;
    for (const [X, Y] of [[A, B], [B, A]]) {
      X.state = 'chat'; X.partner = Y; X.until = now + dur; X.v = 0; X.cool.set(key, now + 90); X.talkSwap = 0;
    }
    A.talker = true; B.talker = false;
    this.stats.chats++;
  }

  chatStep(B, dt) {
    const Y = B.partner, f = B.f;
    B.prog = null;   // (as in yieldStep: a chat's 5-10 s are not "no headway"; 2026-12-04, note_by: claude)
    if (!Y || Y.state !== 'chat' || this.clock > B.until) return this.endChat(B);
    const d = new THREE.Vector3(Y.pos.x - B.pos.x, 0, Y.pos.z - B.pos.z), dd = d.length();
    if (dd > 1.1) { const s = Math.min(dd - 1.0, 0.4 * dt); B.v = 0.4; this.move(B, d.clone().normalize().multiplyScalar(s), [Y.f]); this.clip(B, 'walk'); }
    else { B.v = 0; }
    f.wantYaw = yawOf(d.x, d.z);
    if ((B.talkSwap -= dt) <= 0 && B.talker) {   // turns: the talker passes the turn every 2-3.5 s
      B.talkSwap = rnd(2, 3.5); B.talker = false; Y.talker = true; Y.talkSwap = rnd(2, 3.5);
      if (Math.random() < 0.3) f.playOnce?.('nod');
    }
    if (B.v === 0) this.clip(B, B.talker ? 'talk' : 'idle');
  }

  endChat(B) {
    const Y = B.partner;
    for (const X of [B, Y]) if (X && (X === B || X.state === 'chat')) { X.state = 'walk'; X.partner = null; X.offsetWant = 0.55; X.passLeft = 3; }
  }

  // a test's view of the bodies
  state() {
    return {
      ...this.stats, gaps: this.gaps, blocked_markers: Object.keys(this.free).filter((k) => !this.free[k]),
      bodies: this.bodies.map((B) => ({ id: B.f.def.id, route: B.R.who, state: B.state, hidden: B.hidden, shown: B.f.group.visible,
        pos: B.pos.toArray().map((v) => +v.toFixed(2)), v: +B.v.toFixed(2), ms: +(B.ms || 0).toFixed(3), dbg: [B.noWay, B.tries, B.passLeft, B.offset, B.offsetWant].map((v) => +(+v || 0).toFixed(2)), target: B.R.pts[B.R.seq[B.c]]?.name, clip: B.f.baseName || null })),
    };
  }
}

// a stand-in bicycle (plain shapes, one mesh): wheels 0.66 m, wheelbase 1.05 m, along local +z, the bars at +z
function bikeMesh() {
  const parts = [], mat = new THREE.MeshStandardMaterial({ color: 0x3c3c3c, roughness: 0.6, metalness: 0.2 });
  const tube = (a, b, r) => { const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), d = Bv.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize())); g.translate((A.x + Bv.x) / 2, (A.y + Bv.y) / 2, (A.z + Bv.z) / 2); parts.push(g); };
  for (const z of [-0.52, 0.52]) { const w = new THREE.TorusGeometry(0.33, 0.022, 6, 24); w.rotateY(Math.PI / 2); w.translate(0, 0.33, z); parts.push(w); }
  tube([0, 0.33, -0.52], [0, 0.62, -0.1], 0.016); tube([0, 0.62, -0.1], [0, 0.85, -0.16], 0.016);   // seat stay, seat post
  tube([0, 0.33, -0.1], [0, 0.62, -0.1], 0.018); tube([0, 0.33, -0.1], [0, 0.7, 0.4], 0.02); tube([0, 0.62, -0.1], [0, 0.72, 0.4], 0.018);
  tube([0, 0.33, 0.52], [0, 0.95, 0.42], 0.016); tube([0, 0.33, -0.1], [0, 0.33, -0.52], 0.014);   // fork and stem, chain stay
  tube([-0.24, 0.98, 0.44], [0.24, 0.98, 0.44], 0.014);   // the bars
  const s = new THREE.BoxGeometry(0.12, 0.05, 0.24); s.translate(0, 0.87, -0.17); parts.push(s);
  for (const g of parts) for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => g.index ? g.toNonIndexed() : g)), mat);
  mesh.castShadow = true; mesh.name = 'standin_bike';
  return mesh;
}

// ---- poses laid over a clip, after the mixer (carrying, a bike's handlebar, a head turned) ----
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _bq = new THREE.Quaternion();

// turn a bone (in world space) so its child points along dir
export function aimBone(bone, child, dir) {
  bone.getWorldPosition(_a); child.getWorldPosition(_b);
  const cur = _b.sub(_a).normalize();
  _q.setFromUnitVectors(cur, dir.clone().normalize());
  bone.parent.getWorldQuaternion(_pq); bone.getWorldQuaternion(_bq);
  bone.quaternion.copy(_pq.invert().multiply(_q.multiply(_bq)));
  bone.updateMatrixWorld(true);
}

// an arm reaching for a point (world): the upper arm aimed a little below it, then the forearm at it
export function reach(arm, fore, hand, target, droop = 0.18) {
  arm.getWorldPosition(_a);
  aimBone(arm, fore, target.clone().sub(_a).add(new THREE.Vector3(0, -droop, 0)));
  fore.getWorldPosition(_a);
  aimBone(fore, hand, target.clone().sub(_a));
}

// a head turned by yaw (radians, about world up): 40 % in the neck, 60 % in the head
export function turnHead(neck, head, yaw) {
  for (const [b, k] of [[neck, 0.4], [head, 0.6]]) {
    if (!b) continue;
    _q.setFromAxisAngle(UP, yaw * k);
    b.parent.getWorldQuaternion(_pq); b.getWorldQuaternion(_bq);
    b.quaternion.copy(_pq.invert().multiply(_q.multiply(_bq)));
    b.updateMatrixWorld(true);
  }
}
