// The 1982 ghosts of the evidence lens (the author, 2026-11-24: "let's try ... the ghosts"; then "transparent red
// fills like the resumed land graphics"). In a present scene, with the lens on, translucent fills with a firmer edge show
// where buildings stood in December 1982 and, at Shek Tsai Leng, where vats stood in the yards. A ghost on land resumed
// for the new town is filled in the atlas's resumed red (#d6452b, the shared take palette); one on land not resumed in a
// pale neutral, so the colour never claims a resumption the record doesn't hold.
// Data: game/assets/ghosts/<scene>.json (tools/make_ghosts.py: the archive's 1982 outlines, kept only where the photo
// shows them; vats an automated reading, said so in the lens; resumption from the LandsD resumption plans).
// Each fill lies on the scene's own ground (the lowest surface the collider finds with room above it), drawn a little
// toward the eye; the lens reveals them in a ring that spreads from the player; they fade with distance. A drawing choice
// (analogue); what they show is cited in their lens read (scene: readDefs ghost_1982).
import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const RESUMED = new THREE.Color('#d6452b');   // the take palette's resumed red (atlas, sieve, viewer)
const NEUTRAL = new THREE.Color('#f1e6cf');   // a pale warm white: stood in 1982, land not resumed

export class Ghosts {
  // col: the scene's Collider; top: a height above everything (the search starts there)
  // overlay: drawn by the caller after the frame's post chain (renderOverlay), kept to the hand lens's circle and tested
  // against the scene pass's depth, so they keep their colour through the glass's grey (the author, 2026-11-25: "go with B, nurse gives it, toggle L"; work/mockup/lens_item/)
  constructor({ scene, data, col, top, near_m = 9, far_m = 24, edge_m = 0.08, fill_a = 0.3, edge_a = 0.9, overlay = false, budget_ms = 3 }) {
    Object.assign(this, { scene, data, col, top, near: near_m, far: far_m, width: edge_m, fillA: fill_a, edgeA: edge_a, budget: budget_ms });
    this.overlay = overlay ? new THREE.Scene() : null;
    this.on = false; this.k = 0; this.reveal = 0; this.t = 0; this.mesh = null;
    this.items = [];   // { kind: 'outline' | 'vat', src, pts: [Vector3] }
    this.cache = new Map();
  }

  // the ground under (x, z): of every surface a ray down meets, the lowest with at least 0.8 m clear above it. So not a
  // roof (the ground under it qualifies and is lower), not the underside of the ground slab or an older terrain under it
  // (a few cm under the slab's top: no room above). 2026-11-24: "the lowest" alone put the lines 0.2-0.4 m under the ground
  _floor(x, z) {
    const key = `${Math.round(x * 20)},${Math.round(z * 20)}`;
    if (this.cache.has(key)) return this.cache.get(key);
    let y = this.top, prev = Infinity, best = null;
    for (let i = 0; i < 12; i++) {
      const h = this.col.raycast(new THREE.Vector3(x, y, z), DOWN, 80);
      if (!h) break;
      const hy = h.point.y;
      if (prev - hy >= 0.8) best = hy;
      prev = hy; y = hy - 0.02;
    }
    this.cache.set(key, best);
    return best;
  }

  // BUILT A LITTLE AT A TIME, NEAREST FIRST (2026-12-04; note_by: claude). The author's Quest froze ~4 s on the first X (the lens):
  // the whole build (93 outlines filled to 0.6 m triangles, 3.2 km of edge, 518 vat rings: ~60,000 ground queries, each up to
  // 12 rays) ran inside the keypress (emulator: 924 ms, CPU x4: 3,583 ms). Now setOn only starts it; update() works through
  // it in slices of budget_ms a frame while the lens is on, the nearest piece to the player first (a big fill split into its
  // triangles), and leaves what is farther than far_m + 30 m until the player comes nearer. The geometry is the same as before:
  // the same fills, edges and rings on the same ground, the same material; it is re-uploaded at most every 0.25 s while it grows
  _begin() {
    this.t0 = performance.now(); this.workMs = 0; this.jobs = []; this.stack = []; this.lastFlush = 0; this.dirty = false;   // jobs: outlines and vats (nearest first); stack: the current fill's triangles
    this.nV = 0; this.upV = 0; this._alloc(1 << 15);   // the vertices so far (nV), uploaded so far (upV); typed arrays grown by doubling
    for (const o of this.data.outlines || []) {
      const r = o.ring; let cx = 0, cz = 0; for (const [x, z] of r) { cx += x; cz += z; }
      this.jobs.push({ kind: 'outline', o, x: cx / r.length, z: cz / r.length });
    }
    for (const v of this.data.vats || []) this.jobs.push({ kind: 'vat', v, x: v.p[0], z: v.p[1] });
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 }, uCam: { value: new THREE.Vector3() }, uNear: { value: this.near }, uFar: { value: this.far },
        uReveal: { value: 0 }, uTime: { value: 0 }, tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) },
        uUseDepth: { value: 0 }, uCircle: { value: new THREE.Vector3(0, 0, -1) } },
      // drawn 0.25 m toward the eye: the ground's own relief (shader-raised, not in the collision) hid fills laid 3.5 cm
      // over the collision ground; a real wall still hides them (2026-11-24)
      vertexShader: `attribute vec3 colour; attribute float alpha; varying vec3 vW; varying vec3 vC; varying float vA;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vC = colour; vA = alpha;
          vec3 toEye = cameraPosition - w.xyz; w.xyz += normalize(toEye) * min(0.25, length(toEye) * 0.5);
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uK, uNear, uFar, uReveal, uTime, uUseDepth; uniform vec3 uCam, uCircle; uniform vec2 uRes; uniform sampler2D tDepth;
        varying vec3 vW; varying vec3 vC; varying float vA;
        void main() {
          if (uUseDepth > 0.5 && gl_FragCoord.z > texture2D(tDepth, gl_FragCoord.xy / uRes).r + 0.00002) discard;   // behind a wall
          float m = uCircle.z < 0.0 ? 1.0 : 1.0 - smoothstep(uCircle.z - 2.0, uCircle.z, distance(gl_FragCoord.xy, uCircle.xy));   // the glass
          if (m < 0.01) discard;
          float d = distance(vW.xz, uCam.xz);
          float a = vA * uK * (1.0 - smoothstep(uNear, uFar, d));
          a *= 1.0 - smoothstep(uReveal - 1.5, uReveal, d);                       // the reveal spreading from the player
          a += uK * 0.5 * vA * exp(-pow((d - uReveal) / 0.8, 2.0)) * step(d, uFar); // its bright front
          a *= 0.88 + 0.12 * sin(uTime * 1.7 - d * 0.5);                           // a slow shimmer
          a *= m;
          if (a < 0.005) discard;
          gl_FragColor = vec4(vC, min(a, 0.95));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, toneMapped: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
      // the colour blends as usual; the target's alpha is left alone: drawn straight onto the canvas (the overlay), a
      // lowered alpha let the page's black through and turned the red fills into dark rings (2026-11-25)
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    if (this.overlay) this.mat.depthTest = false;
    this.mesh = new THREE.Mesh(this._geometry(), this.mat);
    this.mesh.name = 'lens_ghosts_1982'; this.mesh.renderOrder = 6; this.mesh.frustumCulled = false;
    this.mesh.userData.noCollide = true; this.mesh.raycast = () => {};
    (this.overlay || this.scene).add(this.mesh);
  }
  // one piece of work: an outline (its edge, then its fill's triangles as their own pieces), a fill triangle (split until its
  // edges are under 0.6 m, every corner on the ground), or a vat's ring
  _job(J) {
    const LIFT = 0.035, W = this.width / 2;
    const put = (p, c, a) => { if (this.nV >= this.cap) this._grow(); const i = this.nV++, P3 = this.gPos, C3 = this.gCol; P3[i * 3] = p[0]; P3[i * 3 + 1] = p[1] + LIFT; P3[i * 3 + 2] = p[2]; C3[i * 3] = c.r; C3[i * 3 + 1] = c.g; C3[i * 3 + 2] = c.b; this.gAlp[i] = a; };
    const P = (x, z) => [x, this._floor(x, z), z];
    if (J.kind === 'tri') {
      const { a, b, c, colour, depth } = J;
      const L = Math.max(Math.hypot(a[0] - b[0], a[2] - b[2]), Math.hypot(b[0] - c[0], b[2] - c[2]), Math.hypot(c[0] - a[0], c[2] - a[2]));
      if (L <= 0.6 || depth > 7) {
        const ys = [a[1], b[1], c[1]]; if (ys.some(v => v === null) || Math.max(...ys) - Math.min(...ys) > 0.6) return;
        put(a, colour, this.fillA); put(b, colour, this.fillA); put(c, colour, this.fillA); return;
      }
      const m = (p, q) => P((p[0] + q[0]) / 2, (p[2] + q[2]) / 2), ab = m(a, b), bc = m(b, c), ca = m(c, a), x = J.x, z = J.z;
      for (const [p, q, r] of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) this.stack.push({ kind: 'tri', a: p, b: q, c: r, colour, depth: depth + 1, x, z });
      return;
    }
    if (J.kind === 'outline') {
      const o = J.o, colour = o.resumed ? RESUMED : NEUTRAL, ring = o.ring, pts = [];
      const edge = (a, b) => {   // a ribbon along one edge, inside the outline's line
        if (a[1] === null || b[1] === null || Math.abs(a[1] - b[1]) > 0.6) return;
        const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz); if (L < 1e-4) return;
        const nx = -dz / L * W, nz = dx / L * W;
        const A1 = [a[0] + nx, a[1], a[2] + nz], A2 = [a[0] - nx, a[1], a[2] - nz], B1 = [b[0] + nx, b[1], b[2] + nz], B2 = [b[0] - nx, b[1], b[2] - nz];
        for (const p of [A1, A2, B1, A2, B2, B1]) put(p, colour, this.edgeA);
      };
      for (let i = 0; i < ring.length; i++) {   // the edge, every 0.4 m
        const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
        const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.4));
        for (let k = 0; k < n; k++) pts.push(P(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n));
      }
      for (let i = 0; i < pts.length; i++) edge(pts[i], pts[(i + 1) % pts.length]);
      const shape = ring.map(([x, z]) => new THREE.Vector2(x, z));   // the fill: its triangles, each its own piece
      if (THREE.ShapeUtils.isClockWise(shape)) shape.reverse();
      const corners = shape.map(v => P(v.x, v.y));
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(shape, [])) this.stack.push({ kind: 'tri', a: corners[i], b: corners[j], c: corners[k], colour, depth: 0, x: J.x, z: J.z });
      this.items.push({ kind: 'outline', src: o, pts: pts.filter(p => p[1] !== null).map(p => new THREE.Vector3(...p)) });
      return;
    }
    // a vat: a filled disc 0.46 m across the rim, and the rim, on the ground round it, not on a standing vat's lid (a lid has
    // open sky above it too): the lowest of six points 0.7 m out. Under a vat still standing the ring is hidden inside it;
    // it shows where a 1982 vat is gone (2026-11-25)
    const v = J.v, [x, z] = v.p; let y = null;
    for (let k = 0; k < 6; k++) { const f = this._floor(x + Math.cos(k * 1.047) * 0.7, z + Math.sin(k * 1.047) * 0.7); if (f !== null && (y === null || f < y)) y = f; }
    if (y === null) y = this._floor(x, z);
    if (y === null) return;
    const colour = v.resumed ? RESUMED : NEUTRAL, S = 18, r0 = 0.38, r1 = 0.46;
    const at = (r, t) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
    for (let i = 0; i < S; i++) {
      const a = i / S * Math.PI * 2, b = (i + 1) / S * Math.PI * 2;
      put([x, y, z], colour, this.fillA); put(at(r0, b), colour, this.fillA); put(at(r0, a), colour, this.fillA);
      for (const p of [at(r0, a), at(r1, b), at(r1, a), at(r0, a), at(r0, b), at(r1, b)]) put(p, colour, this.edgeA);
    }
    this.items.push({ kind: 'vat', src: v, pts: [new THREE.Vector3(x, y, z)] });
  }
  // a slice of the work: the nearest pieces to the player until budget ms are spent or nothing near enough is left
  _work(cam, budget) {
    const t0 = performance.now(), reach = this.far + 30;
    while ((this.stack.length || this.jobs.length) && performance.now() - t0 < budget) {
      if (this.stack.length) { this._job(this.stack.pop()); this.dirty = true; continue; }   // (the current fill first, depth first: no search)
      let bi = -1, bd = Infinity;
      for (let i = 0; i < this.jobs.length; i++) { const J = this.jobs[i], d = (J.x - cam.x) ** 2 + (J.z - cam.z) ** 2; if (d < bd) { bd = d; bi = i; } }
      if (bd > reach * reach) break;   // the rest waits until the player comes nearer
      const J = this.jobs[bi]; this.jobs[bi] = this.jobs[this.jobs.length - 1]; this.jobs.pop();
      this._job(J); this.dirty = true;
    }
    this.workMs += performance.now() - t0;
    const now = performance.now();
    if (this.dirty && (now - this.lastFlush > 250 || (!this.jobs.length && !this.stack.length))) this._flush(now);
  }
  // the vertices in typed arrays (2026-12-04): a refresh uploads only what was added since the last (addUpdateRange) and widens the
  // draw range; the arrays double when full (then the new buffers go up whole, a few times in all). Was: the whole growing
  // geometry rebuilt and uploaded every 0.25 s
  _alloc(cap) { this.cap = cap; this.gPos = new Float32Array(cap * 3); this.gCol = new Float32Array(cap * 3); this.gAlp = new Float32Array(cap); }
  _geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, arr, n] of [['position', this.gPos, 3], ['colour', this.gCol, 3], ['alpha', this.gAlp, 1]]) g.setAttribute(name, new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, this.nV); return g;
  }
  _grow() {
    const P = this.gPos, C = this.gCol, A = this.gAlp; this._alloc(this.cap * 2);
    this.gPos.set(P); this.gCol.set(C); this.gAlp.set(A);
    const old = this.mesh.geometry; this.mesh.geometry = this._geometry(); old.dispose(); this.upV = 0;   // (new buffers: uploaded whole at their first draw)
  }
  _flush(now) {
    const g = this.mesh.geometry;
    if (this.upV > 0 && this.nV > this.upV) for (const [name, n] of [['position', 3], ['colour', 3], ['alpha', 1]]) {
      const at = g.attributes[name]; at.clearUpdateRanges(); at.addUpdateRange(this.upV * n, (this.nV - this.upV) * n); at.needsUpdate = true;
    } else for (const name of ['position', 'colour', 'alpha']) g.attributes[name].needsUpdate = true;
    g.setDrawRange(0, this.nV); this.upV = this.nV;
    this.dirty = false; this.lastFlush = now;
    if (!this.jobs.length && !this.stack.length && !this.doneMs) {
      this.doneMs = Math.round(performance.now() - this.t0);
      const nr = (this.data.outlines || []).filter(o => o.resumed).length;
      console.info(`ghosts: ${(this.data.outlines || []).length} outlines (${nr} on resumed land), ${(this.data.vats || []).length} vats, ${this.nV / 3} triangles, built over ${this.doneMs} ms (${this.workMs.toFixed(0)} ms of work, slices of ${this.budget} ms)`);
    }
  }
  // (checks only) the whole build at once, to compare with the one-pass build it replaced
  finishAll() { if (!this.mesh) this._begin(); while (this.stack.length || this.jobs.length) this._job(this.stack.length ? this.stack.pop() : this.jobs.pop()); this.dirty = true; this._flush(performance.now()); return this.stats(); }
  stats() { return { started: !!this.mesh, left: this.jobs ? this.jobs.length + this.stack.length : null, triangles: this.nV ? this.nV / 3 : 0, workMs: +(this.workMs || 0).toFixed(1), doneMs: this.doneMs || null, items: this.items.length }; }

  setOn(on) {
    this.on = !!on;
    if (this.on) { if (!this.mesh) this._begin(); this.reveal = 0; }
  }

  update(dt, cam) {
    if (!this.mesh) return;
    if (this.on && (this.jobs.length || this.stack.length)) this._work(cam, this.budget);   // (the build, a slice a frame while the lens is on)
    this.t += dt;
    this.k += ((this.on ? 1 : 0) - this.k) * (1 - Math.exp(-dt / (this.on ? 0.25 : 0.35)));
    if (this.on) this.reveal = Math.min(this.far + 2, this.reveal + dt * 16);   // ~1.6 s to reach the far edge
    this.mesh.visible = this.k > 0.003;
    const u = this.mat.uniforms;
    u.uK.value = this.k; u.uCam.value.copy(cam); u.uReveal.value = this.on ? this.reveal : this.far + 2; u.uTime.value = this.t;
  }

  // the overlay's frame: the scene pass's depth texture (null: no test), the drawing buffer's size, and the glass (centre
  // and radius in drawing-buffer pixels, y up; radius 0 hides them)
  renderOverlay(renderer, camera, depthTex, w, h, cx, cy, r) {
    if (!this.overlay || !this.mesh?.visible) return;
    const u = this.mat.uniforms;
    u.tDepth.value = depthTex; u.uUseDepth.value = depthTex ? 1 : 0; u.uRes.value.set(w, h); u.uCircle.value.set(cx, cy, r);
    const ac = renderer.autoClear; renderer.autoClear = false;
    renderer.setRenderTarget(null); renderer.render(this.overlay, camera);
    renderer.autoClear = ac;
  }

  // (r29, 2026-12-08; note_by: claude; the author: "preserve the historical read without building ghost graphics") THE READ'S
  // PLACES WITHOUT THE PICTURE, for a headset, which never draws the overlay. The same places nearest() finds among the built
  // items, from the same data: an outline's edge sampled every 0.4 m (as _job: the whole edge, not its centre) where the ground
  // is found; a vat at its ground under the rim (the lowest of six points 0.7 m out, else its centre). Only near the player: a
  // box test per outline and per vat, then that outline's edge samples (made once, kept), then the ground asked (_floor, cached)
  // for the candidates nearest first until one has ground. No fills, ribbons, discs, material, mesh or upload; the build
  // (_begin) is never started. Items are kept per outline / vat, so the same place is the same item (the page compares them)
  _liteIndex() {
    if (this.lite) return this.lite;
    const L = this.lite = { outlines: [], vats: [], sampled: 0, vatGround: 0 };
    for (const o of this.data.outlines || []) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const [x, z] of o.ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
      L.outlines.push({ o, box: [x0, z0, x1, z1], samples: null, item: null });
    }
    for (const v of this.data.vats || []) L.vats.push({ v, y: undefined, item: null });
    return L;
  }
  _edgeSamples(ring) {   // the edge every 0.4 m: the same points as _job's pts (their ground asked later, one by one)
    const out = [];
    for (let i = 0; i < ring.length; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.4));
      for (let k = 0; k < n; k++) out.push({ x: x0 + (x1 - x0) * k / n, z: z0 + (z1 - z0) * k / n, y: undefined });
    }
    return out;
  }
  _vatGround(v) {   // as _job's vat: on the ground round it, not on a standing vat's lid
    const [x, z] = v.p; let y = null;
    for (let k = 0; k < 6; k++) { const f = this._floor(x + Math.cos(k * 1.047) * 0.7, z + Math.sin(k * 1.047) * 0.7); if (f !== null && (y === null || f < y)) y = f; }
    return y === null ? this._floor(x, z) : y;
  }
  nearestLite(p, max_m = 3.5) {
    const L = this._liteIndex(), C = [];
    for (const O of L.outlines) {
      const b = O.box;
      if (p.x < b[0] - max_m || p.x > b[2] + max_m || p.z < b[1] - max_m || p.z > b[3] + max_m) continue;
      if (!O.samples) { O.samples = this._edgeSamples(O.o.ring); L.sampled++; }
      for (const s of O.samples) { const d = Math.hypot(s.x - p.x, s.z - p.z); if (d < max_m) C.push({ d, O, s }); }
    }
    for (const V of L.vats) { const d = Math.hypot(V.v.p[0] - p.x, V.v.p[1] - p.z); if (d < max_m) C.push({ d, V }); }
    C.sort((a, b) => a.d - b.d);
    for (const c of C) {
      if (c.O) {
        if (c.s.y === undefined) c.s.y = this._floor(c.s.x, c.s.z);
        if (c.s.y === null) continue;
        c.O.item ||= { kind: 'outline', src: c.O.o, pts: [] };
        return { item: c.O.item, point: new THREE.Vector3(c.s.x, c.s.y, c.s.z), d: c.d };
      }
      if (c.V.y === undefined) { c.V.y = this._vatGround(c.V.v); L.vatGround++; }
      if (c.V.y === null) continue;
      c.V.item ||= { kind: 'vat', src: c.V.v, pts: [new THREE.Vector3(c.V.v.p[0], c.V.y, c.V.v.p[1])] };
      return { item: c.V.item, point: c.V.item.pts[0].clone(), d: c.d };
    }
    return null;
  }
  liteStats() { const L = this.lite; return L ? { outlines: L.outlines.length, sampled: L.sampled, vats: L.vats.length, vatGround: L.vatGround, groundCache: this.cache.size } : null; }

  // the nearest ghost within max_m of p: { item, point } (for its lens read); inside an outline counts as on it
  nearest(p, max_m = 3.5) {
    let best = null, bd = max_m;
    for (const it of this.items) for (const q of it.pts) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < bd) { bd = d; best = { item: it, point: q, d }; }
    }
    return best;
  }
}
