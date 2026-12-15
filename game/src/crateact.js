// The crate of empties, picked up by hand, 2026-11-24 (the author: "putting the fallen soy sauce bottle back into
// the crate with an action then picking it up to give to the soy sauce worker ... build the gating and two step action").
// Approved the same day ("switch it on for everyone and push"). note_by: claude. On wherever the scene file has an
// items.crate.act block (draft: true there would need ?draft=1); ?crateact=0 leaves the crate to the garage's read.
//
// What it is: the baked crate (pf_garage_crate) already has ten bottles standing in it and one lying on the floor
// beside it. Once the soy sauce worker has spoken of the crate, "Pick up" at the garage crouches the camera to it (the
// scene does that) and the taking becomes two things the player does, with the planting's prompt (plantact.js ActPrompt):
//   put the bottle back (press)  ->  lift the crate (hold)
// The lying bottle is cut out of the bottles' mesh as its own piece, stood up and set down in a free place in the crate;
// the crate then rises with the hold. Esc calls it off (the bottle is on the floor again).
//
// Tier: dramatised, as the crate and its bottles are (nothing records what stood in the garage in 1982: the scene
// file's read hs_garage_crate). The prompt says so with the evidence lens on.
//
// This module moves only the crate's own node and its prompt. The camera, the flags and the lines are the scene's
// (game/test/test_scene.js crateAct).

const ease = (k) => k * k * (3 - 2 * k);

const STEPS = [   // the scene file's items.crate.act.steps can re-word or re-time them (by id); the order is fixed
  { id: 'bottle', en: 'Put the bottle back' },
  { id: 'lift', en: 'Lift the crate', hold_s: 1.0 },
];

import { holdPress, holdFill } from './plantact.js?v=20261130v';   // a hold in real seconds (Quest r3, 2026-11-30)

export class CrateAct {
  /**
   * THREE; node: the crate's node in the baked scene (a timber mesh and a bottles mesh); cfg: items.crate.act;
   * prompt: an ActPrompt; sound: the game's Sound; tier: what the lens shows. this.ok is false when the model has no
   * lying bottle or no free place for it (an older bake): the scene then leaves the crate to its read.
   */
  constructor({ THREE, node, cfg = {}, prompt, sound, tier = 'dramatised' }) {
    Object.assign(this, { THREE, node, cfg, prompt, sound, tier });
    const over = Object.fromEntries([].concat(cfg.steps || []).map(s => [s.id, s]));
    this.steps = STEPS.map(s => ({ ...s, ...(over[s.id] || {}) }));
    this.i = -1; this.p = 0; this.held = false; this.anim = null; this.resolve = null; this.ok = false;
    node.updateMatrixWorld(true);
    let bottles = null, timber = null;
    node.traverse((o) => { if (!o.isMesh) return; if (/bottle/i.test(o.material?.name || '')) bottles = o; else if (!timber) timber = o; });
    if (!bottles || !timber) return;
    this.bottles = bottles;
    const g = bottles.geometry, pa = g.attributes.position, n = pa.count, ix = g.index, tn = ix ? ix.count : n;
    const vi = (t) => (ix ? ix.getX(t) : t);
    // the bottles, one by one: the mesh's connected pieces (vertices welded by place)
    const key = new Map(), id = new Int32Array(n);
    for (let i = 0; i < n; i++) { const k = `${Math.round(pa.getX(i) * 2000)},${Math.round(pa.getY(i) * 2000)},${Math.round(pa.getZ(i) * 2000)}`; let j = key.get(k); if (j === undefined) { j = key.size; key.set(k, j); } id[i] = j; }
    const par = Array.from({ length: key.size }, (_, i) => i), find = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let t = 0; t < tn; t += 3) { const a = find(id[vi(t)]), b = find(id[vi(t + 1)]), c = find(id[vi(t + 2)]); par[a] = b; par[find(c)] = find(b); }
    const M = bottles.matrixWorld, v = new THREE.Vector3(), pieces = new Map();
    for (let i = 0; i < n; i++) { const p = find(id[i]); const e = pieces.get(p) || pieces.set(p, { verts: [], box: new THREE.Box3() }).get(p); e.verts.push(i); e.box.expandByPoint(v.fromBufferAttribute(pa, i).applyMatrix4(M)); }
    const list = [...pieces.entries()].map(([p, e]) => ({ p, ...e, size: e.box.getSize(new THREE.Vector3()), c: e.box.getCenter(new THREE.Vector3()) }));
    const lying = list.filter(e => e.size.y < 0.6 * Math.max(e.size.x, e.size.z)).sort((a, b) => b.verts.length - a.verts.length)[0];
    const standing = list.filter(e => e !== lying && e.size.y > 1.5 * Math.max(e.size.x, e.size.z));
    if (!lying || standing.length < 2) return;

    // a free place in the crate: inside its floor's outline (the timber's lowest vertices), a bottle's width from the
    // sides and from every standing bottle; the roomiest such spot
    const tb = new THREE.Box3().setFromObject(timber), pts = [], tp = timber.geometry.attributes.position;
    for (let i = 0; i < tp.count; i++) { v.fromBufferAttribute(tp, i).applyMatrix4(timber.matrixWorld); if (v.y < tb.min.y + 0.06) pts.push([v.x, v.z]); }
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lower = [], upper = [];
    for (const p of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop(); lower.push(p); }
    for (const p of pts.slice().reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop(); upper.push(p); }
    const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    const inset = (x, z) => { let d = 1e9; for (let i = 0; i < hull.length; i++) { const a = hull[i], b = hull[(i + 1) % hull.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; d = Math.min(d, ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / L); } return d; };
    const R = standing[0].size.x / 2;
    let slot = null;
    for (let x = tb.min.x; x <= tb.max.x; x += 0.008) for (let z = tb.min.z; z <= tb.max.z; z += 0.008) {
      const wall = inset(x, z); if (wall < R + 0.012) continue;
      const near = Math.min(...standing.map(e => Math.hypot(e.c.x - x, e.c.z - z)));
      const room = Math.min(near - 2 * R, wall - R);
      if (near > 2 * R + 0.004 && (!slot || room > slot.room)) slot = { x, z, room };
    }
    if (!slot) return;

    // three states of the bottles' mesh: without the lying one (it is its own piece then), and with it standing in its place
    const names = Object.keys(g.attributes), Mi = M.clone().invert();
    const take = (verts, move) => {   // attributes of some vertices, optionally moved (world) -> arrays, and old -> new index
      const map = new Map(), arr = Object.fromEntries(names.map(k => [k, []]));
      verts.forEach((i, j) => { map.set(i, j);
        for (const k of names) { const a = g.attributes[k];
          if (k === 'position' && move) { v.fromBufferAttribute(a, i).applyMatrix4(M); move(v); v.applyMatrix4(Mi); arr[k].push(v.x, v.y, v.z); }
          else for (let c = 0; c < a.itemSize; c++) arr[k].push(a.getComponent(i, c)); } });
      return { map, arr };
    };
    const build = (parts) => {   // parts: [{ arr, index }] -> one geometry
      const geo = new THREE.BufferGeometry(), index = []; let base = 0;
      for (const k of names) geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(parts.flatMap(p => p.arr[k])), g.attributes[k].itemSize));
      for (const p of parts) { for (const i of p.index) index.push(base + i); base += p.arr.position.length / 3; }
      geo.setIndex(index); return geo;
    };
    const trisOf = (set, map) => { const out = []; for (let t = 0; t < tn; t += 3) if (set.has(find(id[vi(t)]))) out.push(map.get(vi(t)), map.get(vi(t + 1)), map.get(vi(t + 2))); return out; };
    const restVerts = list.filter(e => e !== lying).flatMap(e => e.verts), restSet = new Set(list.filter(e => e !== lying).map(e => e.p));
    const rest = take(restVerts), restPart = { arr: rest.arr, index: trisOf(restSet, rest.map) };
    const twin = standing.slice().sort((a, b) => Math.hypot(a.c.x - slot.x, a.c.z - slot.z) - Math.hypot(b.c.x - slot.x, b.c.z - slot.z))[0];   // the nearest standing bottle, copied into the free place
    const tw = take(twin.verts, (w) => { w.x += slot.x - twin.c.x; w.z += slot.z - twin.c.z; }), twPart = { arr: tw.arr, index: trisOf(new Set([twin.p]), tw.map) };
    this.geoRest = build([restPart]); this.geoIn = build([restPart, twPart]); this.geo0 = g;
    // the lying bottle as its own piece, about its own middle (so it can be turned upright)
    const ly = take(lying.verts, (w) => { w.sub(lying.c); });
    const lg = build([{ arr: ly.arr, index: trisOf(new Set([lying.p]), ly.map) }]);
    this.loose = new THREE.Mesh(lg, bottles.material);
    this.loose.name = 'crate_loose_bottle'; this.loose.userData.noCollide = true; this.loose.raycast = () => {};
    (bottles.parent || node).add(this.loose);
    this.loose.updateMatrixWorld(true);
    this.toLocal = (w) => this.loose.parent.worldToLocal(w.clone());
    // its long axis, and which end is the neck (the thinner end): to stand it neck up
    const lp = lg.attributes.position; let ax = new THREE.Vector3(lying.size.x, 0, lying.size.z).normalize();
    { let sxx = 0, szz = 0, sxz = 0; for (let i = 0; i < lp.count; i++) { sxx += lp.getX(i) ** 2; szz += lp.getZ(i) ** 2; sxz += lp.getX(i) * lp.getZ(i); }
      const th = 0.5 * Math.atan2(2 * sxz, sxx - szz); ax.set(Math.cos(th), 0, Math.sin(th)); }
    let rLo = 0, nLo = 0, rHi = 0, nHi = 0; const half = Math.max(lying.size.x, lying.size.z) / 2;
    for (let i = 0; i < lp.count; i++) { v.fromBufferAttribute(lp, i); const t = v.dot(ax), r = v.clone().addScaledVector(ax, -t).length(); if (t > half * 0.55) { rHi += r; nHi++; } else if (t < -half * 0.55) { rLo += r; nLo++; } }
    if (nHi && nLo && rHi / nHi > rLo / nLo) ax.negate();   // ax points to the neck
    this.q0 = new THREE.Quaternion(); this.q1 = new THREE.Quaternion().setFromUnitVectors(ax, new THREE.Vector3(0, 1, 0));
    this.p0 = lying.c.clone(); this.p1 = new THREE.Vector3(slot.x, twin.c.y, slot.z);
    this.top = new THREE.Vector3((tb.min.x + tb.max.x) / 2, tb.max.y, (tb.min.z + tb.max.z) / 2);
    this.node0 = node.position.clone();
    this.ok = true;
    this.rest();
  }

  get active() { return this.i >= 0; }

  /** The crate's middle at its rim (world): what the camera looks at. */
  centre() { return this.top.clone(); }

  state() { return { ok: this.ok, active: this.active, step: this.active ? this.steps[this.i]?.id : null, p: +this.p.toFixed(2), anim: !!this.anim, bottleIn: this.bottles?.geometry === this.geoIn, lift: +(this.node.position.y - (this.node0?.y || 0)).toFixed(2) }; }

  /** As it lies before anyone touches it: the crate on the floor, one bottle beside it. */
  rest() {
    if (!this.ok) return;
    this.bottles.geometry = this.geoRest;
    this.loose.visible = true; this.loose.position.copy(this.toLocal(this.p0)); this.loose.quaternion.copy(this.q0);
    this.node.position.copy(this.node0);
  }

  /** The bottle in its place in the crate (also what a copy of the crate set down elsewhere shows: geoIn). */
  setIn() {
    if (!this.ok) return;
    this.bottles.geometry = this.geoIn; this.loose.visible = false;
  }

  /** Begin. Resolves 'done' (the crate is in the player's hands) or 'cancelled' (called off: as it lay). */
  run() {
    this.rest();
    this._step(0);
    return new Promise((res) => { this.resolve = res; });
  }

  _step(i) {
    this.i = i; this.p = 0; this.held = false; this.cross = 0;
    const s = this.steps[i];
    this.prompt.show({ label: s.en, hold: !!s.hold_s, step: i, of: this.steps.length, tier: this.tier });
  }

  press(down) {
    if (!this.active || this.anim) { this.held = false; return; }
    const s = this.steps[this.i];
    if (s.hold_s) holdPress(this, !!down, this.cfg.tap ?? 0.25);   // real seconds (plantact.js holdPress / holdFill)
    else if (down) this._do(s.id);
  }

  escape() { if (!this.active) return null; this._end('cancelled'); return 'cancelled'; }

  _end(how) {
    if (how === 'cancelled') this.rest();
    else { this.node.position.copy(this.node0); this.setIn(); }   // (the scene hides the node: it is carried)
    this.prompt.hide();
    this.i = -1; this.anim = null; this.held = false;
    const r = this.resolve; this.resolve = null; r?.(how);
  }

  _do(id) {
    const { THREE, sound } = this;
    if (id === 'bottle') {
      this.prompt.hide();
      const a = this.p0, b = this.p1, up = Math.max(a.y, b.y) + (this.cfg.carry_m ?? 0.2), w = new THREE.Vector3();
      this.anim = { t: 0, dur: 1.0, f: (k) => {   // up off the floor and upright, across to its place, then down into it
        const rise = ease(Math.min(1, k / 0.45)), over = ease(Math.min(1, Math.max(0, (k - 0.15) / 0.5))), down = ease(Math.max(0, (k - 0.7) / 0.3));
        w.set(a.x + (b.x - a.x) * over, a.y + (up - a.y) * rise - (up - b.y) * down, a.z + (b.z - a.z) * over);
        this.loose.position.copy(this.toLocal(w));
        this.loose.quaternion.slerpQuaternions(this.q0, this.q1, rise);
      }, then: () => { this.setIn(); sound.play('bottle_clink'); this._step(this.i + 1); } };
    } else if (id === 'lift') {
      this.prompt.hide();
      this.anim = { t: 0, dur: 0.25, f: () => {}, then: () => this._end('done') };
    }
  }

  update(dt) {
    if (!this.active) return;
    this.prompt.tick();
    if (this.anim) {
      const a = this.anim; a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.f(k);
      if (k >= 1) { this.anim = null; a.then(); }
      return;
    }
    const s = this.steps[this.i];
    if (!s.hold_s) return;
    holdFill(this, s.hold_s);
    this.prompt.progress(this.p);
    const beat = Math.floor(this.p * 3), hit = beat > this.cross; this.cross = Math.max(this.cross, beat);
    if (s.id === 'lift') {   // it comes up off the floor with the hold, the bottles knocking together
      const e = ease(this.p);
      this.node.position.y = this.node0.y + (this.cfg.lift_m ?? 0.3) * e;   // (straight up: the node's vertices are in world space, it has no middle to turn about)
      if (hit) { this.sound.play('bottle_clink', { gain: 0.7 }); if (beat === 1) this.sound.footstep('wood', 0.7, 0); }
    }
    if (this.p >= 1) this._do(s.id);
  }
}
