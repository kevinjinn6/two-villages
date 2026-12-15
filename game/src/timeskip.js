// The time jump, picture side, after Christopher Doyle's step-printing (Chungking Express, Fallen Angels):
// the image updates only a few times a second and each new frame smears into the last, light trailing;
// colour pushes to green shadows and amber highlights; grain and vignette rise; an overexposed flash at
// the peak, where the era changes; then it settles. Settings: ui_style.yaml "time_skip".
// Outside a jump this draws the scene exactly as a plain render does.
import * as THREE from 'three';

const QUAD_VS = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const ACC_FS = `
uniform sampler2D tNew, tPrev; uniform float uSmear, uChroma; varying vec2 vUv;
void main() {
  vec2 d = (vUv - 0.5) * uChroma;
  vec3 c = vec3(texture2D(tNew, vUv + d).r, texture2D(tNew, vUv).g, texture2D(tNew, vUv - d).b);
  vec3 p = texture2D(tPrev, vUv).rgb;
  vec3 o = mix(c, p, uSmear) + max(p - c, 0.0) * uSmear * 0.35;   // bright things leave trails
  gl_FragColor = vec4(o, 1.0);
}`;

const OUT_FS = `
uniform sampler2D tAcc; uniform float uGrade, uSat, uFlash, uGrain, uVig, uTime; uniform vec3 uShadow, uHigh;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 c = texture2D(tAcc, vUv).rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 tint = mix(uShadow, uHigh, smoothstep(0.02, 0.6, l));
  tint /= max(dot(tint, vec3(0.2126, 0.7152, 0.0722)), 1e-3);           // colour only, brightness kept
  vec3 split = c * tint * mix(0.85, 1.15, smoothstep(0.1, 0.7, l));       // split-tone, a little more contrast
  vec3 g = mix(vec3(l), split, uSat);
  c = mix(c, g, uGrade);
  c *= 1.0 + uFlash * 5.0;                                                   // overexposure
  c += uFlash * vec3(0.35, 0.3, 0.22);
  c *= 1.0 - uVig * dot(vUv - 0.5, vUv - 0.5) * 2.2;
  c += (hash(vUv * vec2(1920.0, 1080.0) + uTime) - 0.5) * uGrain * (0.4 + l);
  gl_FragColor = vec4(max(c, 0.0), 1.0);
  #ifndef DISPLAY
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #endif
}`;

const ease = (x) => x * x * (3 - 2 * x);
const clamp01 = (x) => Math.min(1, Math.max(0, x));

export class TimeSkipFX {
  constructor(renderer, cfg = {}) {
    this.r = renderer;
    this.cfg = { duration_s: 4.6, peak_s: 2.3, hold_fps: 8, smear: 0.82, grade: 0.7, saturation: 1.25, flash: 0.9, grain: 0.08,
      grade_from: { shadow: '#1d4a3a', high: '#ffb347' }, grade_to: { shadow: '#163f4a', high: '#ffe2b8' }, ...cfg };
    const rt = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.rtScene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.rtA = rt(); this.rtB = rt();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quadScene = new THREE.Scene(); this.quadScene.add(this.quad);
    this.acc = new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: ACC_FS, toneMapped: false, depthTest: false,
      uniforms: { tNew: { value: null }, tPrev: { value: null }, uSmear: { value: 0 }, uChroma: { value: 0 } } });
    this.out = new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: OUT_FS, depthTest: false,
      uniforms: { tAcc: { value: null }, uGrade: { value: 0 }, uSat: { value: 1 }, uFlash: { value: 0 }, uGrain: { value: 0 }, uVig: { value: 0 }, uTime: { value: 0 },
        uShadow: { value: new THREE.Color(1, 1, 1) }, uHigh: { value: new THREE.Color(1, 1, 1) } } });
    // the same on a picture already finished for the screen (a job's source: the scene's own look, its haze, grade and grain,
    // drawn by the caller to the canvas and copied from it; 2026-12-04, the Shek Tsai Leng emptying, in place on one page):
    // no tone mapping or colour space on it a second time
    this.outD = this.out.clone(); this.outD.defines = { DISPLAY: '' }; this.outD.toneMapped = false;
    this.outD.uniforms = this.out.uniforms;
    this.fbTex = null; this.origin = new THREE.Vector2();
    this.job = null;
    this.size = new THREE.Vector2();
  }

  get active() { return !!this.job; }

  _resize() {
    this.r.getDrawingBufferSize(this.size);
    const { x, y } = this.size;
    if (this.rtScene.width !== x || this.rtScene.height !== y) for (const t of [this.rtScene, this.rtA, this.rtB]) t.setSize(x, y);
  }

  _quad(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.quadScene, this.cam);
  }

  // per frame, instead of renderer.render(scene, camera)
  render(scene, camera, dt) {
    const j = this.job;
    if (!j) { this.r.setRenderTarget(null); this.r.render(scene, camera); return; }
    this._resize();
    j.t += dt;
    const C = j.cfg || this.cfg, t = j.t, P = C.peak_s, D = C.duration_s;
    // envelope: in over 0.6 s, held to just past the peak, out by the end
    const a = t < 0.6 ? ease(t / 0.6) : t < P + 0.5 ? 1 : 1 - ease(clamp01((t - P - 0.5) / Math.max(0.1, D - P - 0.5)));
    const fps = 60 + (C.hold_fps - 60) * a;
    j.since += dt;
    const first = !j.started;
    if (first || j.since >= 1 / fps) {
      j.since = 0; j.started = true;
      if (j.source) {   // the caller's finished picture, from the canvas
        const { x, y } = this.size;
        if (!this.fbTex || this.fbTex.image.width !== x || this.fbTex.image.height !== y) { this.fbTex?.dispose(); this.fbTex = new THREE.FramebufferTexture(x, y); }
        this.r.setRenderTarget(null); j.source(); this.r.setRenderTarget(null);
        this.r.copyFramebufferToTexture(this.origin, this.fbTex);
        this.acc.uniforms.tNew.value = this.fbTex;
      } else {
        this.r.setRenderTarget(this.rtScene); this.r.render(scene, camera);
        this.acc.uniforms.tNew.value = this.rtScene.texture;
      }
      this.acc.uniforms.tPrev.value = this.rtA.texture;
      this.acc.uniforms.uSmear.value = first ? 0 : C.smear * a;
      this.acc.uniforms.uChroma.value = 0.006 * a;
      this._quad(this.acc, this.rtB);
      [this.rtA, this.rtB] = [this.rtB, this.rtA];
    }
    const side = clamp01((t - (P - 0.3)) / 0.6);          // grade crosses from the old era's to the new one's
    const u = this.out.uniforms;
    u.uShadow.value.set(C.grade_from.shadow).lerp(j.toShadow.set(C.grade_to.shadow), side);
    u.uHigh.value.set(C.grade_from.high).lerp(j.toHigh.set(C.grade_to.high), side);
    u.uGrade.value = C.grade * a; u.uSat.value = 1 + (C.saturation - 1) * a;
    u.uFlash.value = C.flash * Math.exp(-Math.pow((t - P) / 0.32, 2));
    u.uGrain.value = C.grain * a; u.uVig.value = 0.7 * a; u.uTime.value = t * 37.0 % 100;
    u.tAcc.value = this.rtA.texture;
    this._quad(j.source ? this.outD : this.out, null);
    j.onFrame?.(a, t);
    if (!j.peaked && t >= P) { j.peaked = true; j.onPeak?.(); }
    if (t >= (j.endAt ?? D)) {
      // holdUntil (2026-11-26): at endAt, keep step-printing the live scene (time held there) until it says go, at most
      // holdMax_s: the leaving page fills the next page's download with the effect itself
      if (j.holdUntil && !j.holdUntil() && (j.held = (j.held || 0) + dt) < (j.holdMax_s ?? 8)) { j.t = j.endAt; return; }
      j.onEnd?.();                                    // the last frame is still in the drawing buffer here (a capture)
      const done = j.resolve; this.job = null; done();
    }
  }

  // play the jump; onPeak runs at the flash (switch the era there); onFrame(amount 0-1, seconds). startAt / endAt (s): play
  // only part of it (2026-11-26, the jump between two pages: the leaving page plays up to the flash, the arriving page
  // from the flash on, so the step-print spans the page change)
  // cfg: this job's own settings over the page's (a shorter, milder jump); source: draws the finished picture to the canvas
  run({ onPeak, onFrame, onEnd, startAt = 0, endAt = null, holdUntil = null, holdMax_s = 8, cfg = null, source = null } = {}) {
    return new Promise((resolve) => {
      const C = cfg ? { ...this.cfg, ...cfg } : null;
      this.job = { t: startAt, since: 0, started: false, peaked: startAt > (C || this.cfg).peak_s, onPeak, onFrame, onEnd, holdUntil, holdMax_s, resolve, endAt, cfg: C, source,
        toShadow: new THREE.Color(), toHigh: new THREE.Color() };
    });
  }
}
