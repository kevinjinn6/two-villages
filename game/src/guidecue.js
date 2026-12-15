// Cues in the world: where to go, said as a driving game says it (the author, 2026-11-28: "i retract the earlier decision
// and would allow cues in game to make it obvious where players should go. experiment with this using grand theft auto 6
// as reference ... even simple text that say "Talk to the nurse" or "go through the west side door" can appear briefly as
// a hint"). AN EXPERIMENT, note_by: claude; the study and the record: docs/guide_cues.md. The earlier decision was of
// 2026-11-12: no waypoint icons in the 3D world.
//
// The MECHANICS are borrowed, never the look: one colour ties the word in the line, the mark in the world and the band on
// the key map (ui_style.yaml keymap.route.goal_colour, the one value all three read); the forms are this game's own (the
// key map's ring where the line ends, a plan's survey stake, the controls panel's dark glass).
//
//   CueLine    the step, said large for a few seconds, then folded away to the small line "Next: ..." (missions.js GuideHud)
//   CueWorld   the mark at the goal (a ring on the ground, a pointer above, a thin line above that from far off) and the
//              way mark (a ring, a stake and a small hollow pointer where the way there passes out of sight: a doorway, a corner). Drawn after the
//              frame's post chain, straight onto the canvas in the interface's own colour (as ghosts.js draws its
//              overlay): the scene's grade, exposure, fog and bloom never touch them. Behind a wall a mark fades out
//              whole: the game says whether the eye can see it (a sight line on the collision, a few times a second),
//              not the frame's depth, which the post chain does not keep in every scene (1982's sun rays pass: the
//              output pass's quad lands in the scene's target). Never part of the place: gone with the hints (T)
//   CueStrip   a short heading strip, top centre: the goal's blip at the bearing to walk, the metres left under it
//   CueTurn    a box over the key map: the next turn of the way and the metres to it
//   nextBend   the next turn of a line, for both
// Words come from story/missions.yaml only (the steps' en / zh, guide.text cue_*): none are written here.
// Tier: a game aid (rule-based on the scene's own collision and markers), not evidence. Nothing here plays a sound.
import * as THREE from 'three';
import { drawGoalMark } from './goalmark.js?v=20261128a';   // the goal's mark, as on the key map

// ?cue=0|a|b|c|d (ui_style.yaml cues.set is the default)
export const CUE_SETS = { 0: [], a: ['line'], b: ['line', 'marker'], c: ['line', 'marker', 'strip'], d: ['line', 'marker', 'turn'] };

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a || 1e-9), 0, 1); return t * t * (3 - 2 * t); };
const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

// A line with the words that take the goal's colour: `mark` if the line holds it, else `label` if the line holds it; else
// the label is said after the line, coloured. Plain text in, HTML out
export function markWords(text, mark, label) {
  const t = String(text || ''), low = t.toLowerCase();
  for (const m of [mark, label]) {
    const i = m ? low.indexOf(String(m).toLowerCase()) : -1;
    if (i >= 0) return `${esc(t.slice(0, i))}<b class="cue-w">${esc(t.slice(i, i + String(m).length))}</b>${esc(t.slice(i + String(m).length))}`;
  }
  return esc(t) + (label ? ` <span class="cue-sep">·</span> <b class="cue-w">${esc(label)}</b>` : '');
}

// The goal's colour as the cues use it: css (as given), rgb (sRGB 0-1, for the canvas the marks are drawn on), ink (the
// same hue lightened until it reads on the dark glass: the coloured word)
export function cueColours(css, fallback = '#d93025') {
  const c = new THREE.Color();
  const ok = (s) => { try { return typeof s === 'string' && typeof CSS !== 'undefined' && CSS.supports('color', s); } catch (e) { return false; } };
  const use = ok(css) ? css : fallback;
  c.setStyle(use);
  const s = c.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  let t = 0, r = s.r, g = s.g, b = s.b;
  while (lum(r, g, b) < 0.42 && t < 1) { t += 0.04; r = s.r + (1 - s.r) * t; g = s.g + (1 - s.g) * t; b = s.b + (1 - s.b) * t; }
  const h = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
  return { css: use, rgb: [s.r, s.g, s.b], ink: `#${h(r)}${h(g)}${h(b)}` };
}

// ---------------------------------------------------------------- the step, said large for a few seconds
export class CueLine {
  constructor(parent, { place = 'bottom' } = {}) {
    const el = document.createElement('div');
    el.className = `cue-line cue-${place}`; el.hidden = true;
    el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="cue-en"></div><div class="cue-zh" lang="zh-Hant"></div>';
    parent.appendChild(el);
    this.el = el; this.up = false; this.until = 0; this.text = ''; this.why = null; this.n = 0; this._t = null;
  }
  // html: { en, zh } (markWords' output); text: the plain English (for the checks); foldTo: an element it folds towards
  show({ en, zh }, text, seconds, why) {
    clearTimeout(this._t);
    this.el.querySelector('.cue-en').innerHTML = en;
    const z = this.el.querySelector('.cue-zh'); z.innerHTML = zh || ''; z.hidden = !zh;   // (English only unless cues.line.zh, the author, 2026-11-28)
    this.el.hidden = false; this.el.classList.remove('cue-in', 'cue-out'); this.el.style.removeProperty('--cue-fx'); this.el.style.removeProperty('--cue-fy');
    void this.el.offsetWidth;
    this.el.classList.add('cue-in');
    this.up = true; this.text = text; this.why = why; this.n++; this.until = performance.now() + seconds * 1000;
  }
  // away: folded towards the small line (foldTo) when it is on screen, else faded; at once when now is true
  hide(foldTo, now = false) {
    if (!this.up) return;
    this.up = false; clearTimeout(this._t);
    if (now) { this.el.hidden = true; this.el.classList.remove('cue-in', 'cue-out'); return; }
    const a = this.el.getBoundingClientRect(), b = foldTo && !foldTo.hidden && foldTo.offsetParent ? foldTo.getBoundingClientRect() : null;
    if (b && b.width) { this.el.style.setProperty('--cue-fx', `${Math.round(b.left + b.width / 2 - (a.left + a.width / 2))}px`); this.el.style.setProperty('--cue-fy', `${Math.round(b.top + b.height / 2 - (a.top + a.height / 2))}px`); }
    this.el.classList.remove('cue-in'); this.el.classList.add('cue-out');
    this._t = setTimeout(() => { if (!this.up) { this.el.hidden = true; this.el.classList.remove('cue-out'); } }, 520);
  }
}

// ---------------------------------------------------------------- the marks in the world
const HEAD = `
  uniform float uK; uniform vec3 uCol, uCas;
  varying vec2 vP;
  void put(vec3 c, float a) { a *= uK; if (a < 0.004) discard; gl_FragColor = vec4(c, a); }`;
const VERT_HEAD = 'precision highp float; varying vec2 vP; uniform vec3 uBase; uniform float uW, uH;';
const VERT = {
  // flat on the ground: the mesh's own matrix places it
  ring: `${VERT_HEAD} void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  // upright, turned to the eye about the vertical: uBase its foot, uW across, uH high
  post: `${VERT_HEAD} void main() { vP = vec2(position.x, position.z * 0.5 + 0.5); vec3 e = cameraPosition - uBase; vec2 r = normalize(vec2(e.z, -e.x) + 1e-6);
    vec3 wp = uBase + vec3(r.x, 0.0, r.y) * position.x * uW * 0.5 + vec3(0.0, vP.y * uH, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
  // facing the eye: uBase its centre, uW its half size
  face: `${VERT_HEAD} void main() { vP = position.xz; vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 wp = uBase + (cr * position.x - cu * position.z) * uW; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
};
const FRAG = {
  // the ring where the line ends (the key map's goal ring, laid on the ground): a see-through fill, a solid outline, a
  // pale halo, and a ring that widens and fades (uPing). The ring stands at r = 0.5 of the quad
  ring: `precision highp float; ${HEAD} uniform float uTime, uFill, uBand, uPing; uniform vec3 uCut;
    void main() {
      float r = length(vP), aa = fwidth(r) * 1.1 + 1e-4, dr = abs(r - 0.5);
      float band = 1.0 - smoothstep(uBand - aa, uBand + aa, dr), halo = 1.0 - smoothstep(uBand * 1.8 - aa, uBand * 1.8 + aa, dr);
      float ph = fract(uTime / 2.6), ping = (1.0 - smoothstep(uBand * 0.7 - aa, uBand * 0.7 + aa, abs(r - 0.5 - 0.46 * ph))) * (1.0 - ph) * (1.0 - ph) * 0.8 * uPing;
      float a = max((1.0 - smoothstep(0.5 - aa, 0.5 + aa, r)) * uFill, ping);
      vec3 c = mix(uCol, uCas, halo); a = max(a, halo * 0.8);
      c = mix(c, uCol, band); a = max(a, band);
      // round a person: the part of the ring behind their legs, seen from the eye, is left out (uCut: the way from the eye
      // to them on the ground, and half a body's width in the quad's units; 0: no one stands there)
      float along = dot(vP, uCut.xy), across = abs(vP.x * uCut.y - vP.y * uCut.x);
      if (uCut.z > 0.0) a *= 1.0 - smoothstep(-0.04, 0.1, along) * (1.0 - smoothstep(uCut.z, uCut.z * 1.7, across));
      put(c, a);
    }`,
  // a thin upright line: a pale core in the goal's colour, fading out upwards (uFade 1) or solid to a soft top (uFade 0)
  post: `precision highp float; ${HEAD} uniform float uFade;
    void main() {
      float x = abs(vP.x), aa = fwidth(x) + 1e-4;
      float a = (1.0 - smoothstep(1.0 - aa * 1.5, 1.0, x)) * smoothstep(0.0, 0.05, vP.y) * (1.0 - smoothstep(mix(0.86, 0.25, uFade), 1.0, vP.y));
      put(mix(uCol, uCas, (1.0 - smoothstep(0.34, 0.34 + aa, x)) * 0.9), a * 0.92);
    }`,
  // the pointer over the goal: a small triangle, point down, in the goal's colour with a pale edge
  face: `precision highp float; ${HEAD} uniform float uHollow;
    float tri(vec2 p) { p.x = abs(p.x); return max(p.y - 0.5, dot(p - vec2(0.0, -0.7), vec2(0.8638, -0.5039))) - 0.06; }
    void main() {
      float d = tri(vec2(vP.x, -vP.y)), aa = fwidth(d) + 1e-4;
      float body = 1.0 - smoothstep(-aa, aa, d + 0.15), core = (1.0 - smoothstep(-aa, aa, d + 0.36)) * uHollow;   // (hollow: the way mark's, an outline)
      put(mix(mix(uCas, uCol, body), uCas, core), (1.0 - smoothstep(-aa, aa, d)) * (1.0 - core * 0.45));
    }`,
};

export class CueWorld {
  // cfg: ui_style.yaml cues.marker; colour: cueColours()
  constructor(cfg = {}, colour) {
    this.cfg = { near_m: [3, 4.6], way_near_m: [1.2, 2.4], body_m: 0.2, ring_far_m: [26, 38], ring_m: { person: 0.5, thing: 0.65, way: 0.42 }, band_m: 0.07, fill: 0.16, lift_m: 0.04,
      pointer_m: 0.3, pointer_px: [15, 40], over_head_m: 0.42, over_thing_m: 2.05, line_from_m: 9, line_m_per_m: 0.22, line_max_m: 6.5, line_px: 3,
      stake_m: 1.9, through: 0, ...cfg };
    this.scene = new THREE.Scene();
    this.sh = { uCol: { value: new THREE.Vector3(1, 1, 1) }, uCas: { value: new THREE.Vector3(1, 0.985, 0.95) }, uTime: { value: 0 } };
    this.setColour(colour);
    const quad = new THREE.BufferGeometry();   // a unit square on the ground plane, x and z from -1 to 1
    quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
    quad.setIndex([0, 2, 1, 0, 3, 2]);
    this.quad = quad; this.mats = [];
    this.still = reduced();
    this.goal = this._mark(false); this.way = this._mark(true);
    this.marks = [this.goal, this.way];
    this.t = 0;
  }
  setColour(colour) { if (colour?.rgb) this.sh.uCol.value.set(...colour.rgb); }
  _mat(kind) {
    const S = this.sh, m = new THREE.ShaderMaterial({
      uniforms: { uCol: S.uCol, uCas: S.uCas, uTime: S.uTime, uK: { value: 0 }, uBase: { value: new THREE.Vector3() }, uW: { value: 1 }, uH: { value: 1 },
        uFill: { value: 0 }, uBand: { value: 0.05 }, uPing: { value: 1 }, uFade: { value: 1 }, uCut: { value: new THREE.Vector3() }, uHollow: { value: 0 } },
      vertexShader: VERT[kind], fragmentShader: FRAG[kind], transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide,
      // straight onto the canvas: the colour blends as usual, the canvas's own alpha is left alone (as ghosts.js, 2026-11-25)
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mats.push(m);
    return m;
  }
  _mesh(kind) { const m = new THREE.Mesh(this.quad, this._mat(kind)); m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = kind === 'ring'; this.scene.add(m); return m; }
  _mark(way) {
    // seeP, seeR: can the eye see the pointer (the stake), the ring? (0 | 1, set by the game; eased here as vP, vR)
    return { way, want: false, k: 0, x: 0, y: 0, z: 0, top: 0, person: false, name: null, dist: 0, shown: 0, seeP: 1, seeR: 1, vP: 1, vR: 1,
      ring: this._mesh('ring'), post: this._mesh('post'), face: this._mesh('face') };
  }
  // where a mark stands: its foot on the ground (x, y, z), the height its pointer hangs at (top; the way mark has none)
  place(m, x, y, z, top, person, name) { m.x = x; m.y = y; m.z = z; m.top = top ?? y; m.person = !!person; m.name = name || null; }

  // each frame: eased in and out, sized by the distance (fpx: pixels a metre covers at one metre: (height / 2) / tan(fov / 2))
  update(dt, cam, fpx) {
    const C = this.cfg; this.t += dt;
    this.sh.uTime.value = this.still ? 0 : this.t;
    for (let i = 0; i < 2; i++) {
      const m = this.marks[i];
      m.k += ((m.want ? 1 : 0) - m.k) * (1 - Math.exp(-dt / 0.14));
      const d = Math.hypot(m.x - cam.x, m.z - cam.z); m.dist = d;
      const e = 1 - Math.exp(-dt / 0.16), T = C.through;
      m.vP += (m.seeP - m.vP) * e; m.vR += (m.seeR - m.vR) * e;
      const NM = m.way ? C.way_near_m : C.near_m, v0 = m.k * smooth(NM[0], NM[1], d), v = v0 * (T + (1 - T) * m.vP), vr = v0 * (T + (1 - T) * m.vR);   // (behind a wall: `through` of it, 0 by default)
      m.shown = Math.max(v, vr);
      const on = m.shown > 0.01;
      m.ring.visible = on; m.post.visible = on; m.face.visible = on;
      if (!on) continue;
      const R = m.way ? C.ring_m.way : m.person ? C.ring_m.person : C.ring_m.thing;
      m.ring.position.set(m.x, m.y + C.lift_m, m.z); m.ring.scale.setScalar(2 * R);
      let u = m.ring.material.uniforms;
      u.uK.value = vr * (1 - smooth(C.ring_far_m[0], C.ring_far_m[1], d)) * (m.way ? 0.9 : 1);
      u.uBand.value = Math.max(C.band_m / 2, 1.1 * d / fpx) / (2 * R); u.uFill.value = m.way ? 0 : C.fill; u.uPing.value = this.still ? 0 : 1;
      if (m.person && d > 0.01) u.uCut.value.set((m.x - cam.x) / d, (m.z - cam.z) / d, C.body_m / (2 * R)); else u.uCut.value.z = 0;
      if (u.uK.value < 0.01 || (m.person && !m.way && C.person_ring === false)) m.ring.visible = false;   // (no ring round a person's feet: the author, 2026-11-28)
      const wpx = Math.max(0.045, C.line_px * d / fpx);
      if (m.way) {   // the stake: from the ground up to a small hollow pointer (a way through, not the goal)
        const sw = clamp(C.pointer_m * 0.75, C.pointer_px[0] * 0.75 * d / fpx, C.pointer_px[1] * 0.75 * d / fpx);
        u = m.post.material.uniforms; u.uBase.value.set(m.x, m.y + C.lift_m, m.z); u.uW.value = wpx; u.uH.value = C.stake_m; u.uFade.value = 0; u.uK.value = v;
        u = m.face.material.uniforms; u.uBase.value.set(m.x, m.y + C.stake_m + sw * 0.5, m.z); u.uW.value = sw / 1.4; u.uK.value = v; u.uHollow.value = 1;
        continue;
      }
      const s = clamp(C.pointer_m, C.pointer_px[0] * d / fpx, C.pointer_px[1] * d / fpx);   // the pointer's width in metres
      const bob = this.still ? 0 : Math.sin(this.t * 2.4) * 0.16 * s;
      u = m.face.material.uniforms; u.uBase.value.set(m.x, m.top + s * 0.5 + bob, m.z); u.uW.value = s / 1.4; u.uK.value = v; u.uHollow.value = 0;
      // from far off, a thin line above the pointer (never through the person, the door or the notice)
      const h = clamp((d - C.line_from_m) * C.line_m_per_m, 0, C.line_max_m);
      u = m.post.material.uniforms; u.uBase.value.set(m.x, m.top + s * 1.15, m.z); u.uW.value = wpx; u.uH.value = h; u.uFade.value = 1; u.uK.value = v;
      m.post.visible = C.line !== false && h > 0.1;   // (no line above the pointer: the author, 2026-11-28)
    }
  }
  get any() { return this.goal.shown > 0.01 || this.way.shown > 0.01; }

  // drawn after the frame's post chain, onto the canvas
  render(renderer, camera) {
    if (!this.any) return;
    const ac = renderer.autoClear; renderer.autoClear = false;
    // (a headset: the XR frame's own target is bound for this frame; null would draw onto the page's canvas instead)
    if (!renderer.xr?.isPresenting) renderer.setRenderTarget(null);
    renderer.render(this.scene, camera);
    renderer.autoClear = ac;
  }
  stateOf(m) { return { want: m.want, shown: +m.shown.toFixed(2), sees: [m.seeP, m.seeR], pos: [+m.x.toFixed(2), +m.y.toFixed(2), +m.z.toFixed(2)], top: +m.top.toFixed(2), person: m.person, at: m.name, dist_m: +m.dist.toFixed(1) }; }
}

// ---------------------------------------------------------------- the next turn of a line
// P: the way left, flat [x0, z0, x1, z1, ...] (n points, the first where you stand; z grows southwards as in the game);
// (fx, fz): the way you face. out: { kind: 'here' | 'back' | 'left' | 'right' | 'ahead', dist (m to the turn; 0: now),
// x, z (the turn's place, or the line's end), total (m) }
export function nextBend(P, n, fx, fz, out, o = {}) {
  const lead = o.lead_m ?? 1.5, turn = Math.cos((o.turn_deg ?? 32) * Math.PI / 180), drift = Math.cos((o.drift_deg ?? 9) * Math.PI / 180);
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(P[2 * i] - P[2 * i - 2], P[2 * i + 1] - P[2 * i - 1]);
  out.total = total; out.dist = 0; out.x = P[2 * n - 2]; out.z = P[2 * n - 1];
  if (n < 2 || total < (o.here_m ?? 1.6)) { out.kind = 'here'; return out; }
  // the way the line sets off: towards its point `lead` metres on
  let s = 0, i0 = 1, hx = 0, hz = 0;
  for (; i0 < n; i0++) { s += Math.hypot(P[2 * i0] - P[2 * i0 - 2], P[2 * i0 + 1] - P[2 * i0 - 1]); if (s >= lead) break; }
  i0 = Math.min(i0, n - 1);
  hx = P[2 * i0] - P[0]; hz = P[2 * i0 + 1] - P[1];
  let L = Math.hypot(hx, hz) || 1; hx /= L; hz /= L;
  const fl = Math.hypot(fx, fz) || 1, dot0 = (fx * hx + fz * hz) / fl, cross0 = (fx * hz - fz * hx) / fl;   // cross > 0: to your right
  if (dot0 < Math.cos((o.back_deg ?? 120) * Math.PI / 180)) { out.kind = 'back'; out.x = P[2 * i0]; out.z = P[2 * i0 + 1]; return out; }
  if (dot0 < Math.cos((o.now_deg ?? 50) * Math.PI / 180)) { out.kind = cross0 > 0 ? 'right' : 'left'; out.x = P[2 * i0]; out.z = P[2 * i0 + 1]; return out; }
  // then along it: a run's heading follows a slow drift; a change past turn_deg from the run's heading is a turn
  let rx = hx, rz = hz, at = s;
  for (let i = i0 + 1; i < n; i++) {
    let dx = P[2 * i] - P[2 * i - 2], dz = P[2 * i + 1] - P[2 * i - 1]; L = Math.hypot(dx, dz);
    if (L < 0.05) continue;
    dx /= L; dz /= L;
    const dot = rx * dx + rz * dz;
    if (dot < turn) { out.kind = rx * dz - rz * dx > 0 ? 'right' : 'left'; out.dist = at; out.x = P[2 * i - 2]; out.z = P[2 * i - 1]; return out; }
    if (dot > drift) { rx = dx; rz = dz; }
    at += L;
  }
  out.kind = 'ahead'; out.dist = total;
  return out;
}

// ---------------------------------------------------------------- the heading strip (top centre)
// A thin line with the compass letters sliding on it as you turn, a caret at its middle (the way you face), and the goal's
// blip (the key map's goal ring) at the bearing to walk, the metres left under it. Past the strip's ends the blip waits at
// the end with a small arrowhead: turn that way. A small canvas, redrawn only when something on it has moved a pixel
export class CueStrip {
  constructor(parent, cfg = {}, colour, font = "'Noto Sans TC', 'PingFang HK', sans-serif") {
    this.cfg = { width_px: 340, span_deg: 70, ...cfg };
    this.W = this.cfg.width_px; this.H = 50; this.font = font; this.colour = colour;
    const cv = document.createElement('canvas'); cv.className = 'cue-strip'; cv.hidden = true;
    this.dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    cv.width = Math.round(this.W * this.dpr); cv.height = Math.round(this.H * this.dpr); cv.style.width = `${this.W}px`; cv.style.height = `${this.H}px`;
    parent.appendChild(cv);
    this.el = cv; this.ctx = cv.getContext('2d'); this.key = -1; this.on = false; this.rel = null; this.metres = null;
  }
  // heading, bearing: radians clockwise from north (bearing null: no goal); metres: the way left (null: none said)
  draw(on, heading, bearing, metres) {
    if (on !== this.on) { this.on = on; this.el.hidden = !on; this.key = -1; }
    if (!on) return;
    const span = this.cfg.span_deg * Math.PI / 180, half = this.W / 2 - 22, cx = this.W / 2, y = 15;
    let rel = bearing === null ? null : Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading));
    this.rel = rel; this.metres = metres;
    const bx = rel === null ? -999 : Math.round(cx + clamp(rel / span, -1, 1) * half), hp = Math.round(heading / span * half);
    const key = bx * 100003 + hp * 131 + (metres === null ? -1 : Math.round(metres)) * 7 + (rel !== null && Math.abs(rel) > Math.PI * 0.75 ? 3 : 0);
    if (key === this.key) return;
    this.key = key;
    const c = this.ctx; c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); c.clearRect(0, 0, this.W, this.H);
    c.fillStyle = 'rgba(0, 0, 0, 0.36)'; c.beginPath(); c.roundRect(4, 1, this.W - 8, 28, 8); c.fill();
    c.strokeStyle = 'rgba(242, 237, 228, 0.9)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(cx - half, y); c.lineTo(cx + half, y); c.stroke();
    // the compass: a tick every 22.5 degrees, a letter at the four points
    c.font = `600 10.5px ${this.font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, r = Math.atan2(Math.sin(a - heading), Math.cos(a - heading));
      if (Math.abs(r) > span) continue;
      const x = cx + r / span * half;
      if (i % 4 === 0) { c.fillStyle = 'rgba(0, 0, 0, 0.55)'; c.fillRect(x - 7, y - 6, 14, 12); c.fillStyle = '#f2ede4'; c.fillText('NESW'[i / 4], x, y + 0.5); }
      else { c.fillStyle = 'rgba(242, 237, 228, 0.8)'; c.fillRect(x - 0.6, y - (i % 2 ? 2.5 : 4), 1.2, i % 2 ? 5 : 8); }
    }
    c.fillStyle = '#f2ede4'; c.beginPath(); c.moveTo(cx, y + 5); c.lineTo(cx - 4.5, y + 12); c.lineTo(cx + 4.5, y + 12); c.closePath(); c.fill();   // the way you face
    if (rel === null) return;
    const off = Math.abs(rel) > span, G = this.colour.css;
    if (this.mark && this.mark !== 'target') drawGoalMark(c, bx, y, 7, G, this.mark);   // (the key map's mark: keymap.route.goal_mark)
    else {
      c.beginPath(); c.arc(bx, y, 6.5, 0, 7); c.fillStyle = 'rgba(255, 255, 255, 0.95)'; c.fill();
      c.lineWidth = 4.4; c.strokeStyle = 'rgba(255, 255, 255, 0.85)'; c.stroke(); c.lineWidth = 2.6; c.strokeStyle = G; c.stroke();
    }
    if (off) { const s = rel > 0 ? 1 : -1; c.fillStyle = G; c.strokeStyle = 'rgba(255, 255, 255, 0.9)'; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(bx + s * 18, y); c.lineTo(bx + s * 10.5, y - 5.5); c.lineTo(bx + s * 10.5, y + 5.5); c.closePath(); c.fill(); c.stroke(); }
    if (metres !== null) {
      const t = `${Math.round(metres)} m`, tx = clamp(bx, 30, this.W - 30);
      c.font = `600 13px ${this.font}`; c.lineWidth = 3.2; c.strokeStyle = 'rgba(0, 0, 0, 0.7)'; c.lineJoin = 'round'; c.strokeText(t, tx, 40); c.fillStyle = '#f2ede4'; c.fillText(t, tx, 40);
    }
  }
}

// ---------------------------------------------------------------- the turn box (over the key map)
const ARROWS = {   // drawn pointing up; own shapes
  ahead: '<path d="M12 21V5M5.5 11.5 12 5l6.5 6.5"/>',
  left: '<path d="M17 21v-7a4 4 0 0 0-4-4H5M10.5 4.5 5 10l5.5 5.5"/>',
  right: '<path d="M7 21v-7a4 4 0 0 1 4-4h8M13.5 4.5 19 10l-5.5 5.5"/>',
  back: '<path d="M8 21V9a4.5 4.5 0 0 1 9 0v8M12.5 12.5 17 17l4.5-4.5"/>',
  here: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
};
export class CueTurn {
  // words: { left, right, ahead, back, here }, each { en, zh } (story/missions.yaml guide.text cue_*)
  constructor(parent, words = {}) {
    const el = document.createElement('div'); el.className = 'cue-turn'; el.hidden = true;
    el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"></svg><div><b></b><span></span></div>';
    parent.appendChild(el);
    this.el = el; this.words = words; this.key = null; this.on = false; this.kind = null; this.metres = null;
  }
  set(on, kind, metres) {
    if (on !== this.on) { this.on = on; this.el.hidden = !on; }
    if (!on) return;
    const m = kind === 'here' || kind === 'back' || !(metres > 0.5) ? null : Math.round(metres), key = `${kind}|${m}`;
    this.kind = kind; this.metres = m;
    if (key === this.key) return;
    this.key = key;
    this.el.querySelector('svg').innerHTML = ARROWS[kind] || ARROWS.ahead;
    this.el.querySelector('b').textContent = this.words[kind]?.en || '';
    this.el.querySelector('span').textContent = m === null ? '' : `${m} m`;
  }
}
