// The headset's frame profiler and its readout (Quest performance pass, 2026-11-30; note_by: claude). The author's Quest 2 ran the
// 1982 scene at ~24 fps, toward 1 fps while walking, and talks did not open reliably; there is no USB debugging, so what the
// build does is shown in the headset and on the page after leaving VR.
//
// - The frame is timed from the animation loop's entry (before XR.flush: the page's queued callbacks, the route search's
//   slices among them, run there before the game's tick). Intervals are wall-clock and uncapped (the game's own dt is capped
//   at 50 ms and would hide a slow frame); the game's simulated dt is kept apart.
// - Counted separately: XR callbacks entered, game updates completed, render submissions completed, caught exceptions and
//   unhandled rejections (the first one kept and shown).
// - Named sections (b / e, or add for time measured elsewhere) are summed per frame; nested ones (the route search inside
//   the flush) are reported on their own and also counted in their parent. "render" is the CPU's time to submit the frame
//   (three's render call), not the GPU's time to draw it.
// - Draw calls and triangles over the whole frame (every render call, offscreen passes too); texture uploads counted at the
//   WebGL calls themselves (count and bytes).
// - A bounded ring of frames; the readout refreshes once a second; summary() for the page after leaving VR and the checks.
import * as THREE from 'three';

const now = () => performance.now();

export class FrameProf {
  // (Quest r4, 2026-11-30; note_by: claude) EACH FRAME'S OWN INTERVAL: a frame's interval is from its own start to the next
  // frame's start, attached when the next frame begins, so a long interval is read with the work that made it (was: the new
  // frame took the interval that ended at its start, the previous frame's). Frames carry the session (n) and the phase
  // ('loading' | 'play' | 'film'), so a summary can be one session's play alone. clock: an injected time source (the checks)
  // (2026-12-04; note_by: claude) ONE RING PER PHASE: the author's Quest summary kept 824 play frames of 7,200, the ending film's
  // 6,376 having pushed the rest out; play keeps `frames`, a film and the loading 1,800 each, so a film never evicts play.
  // `ring` is all of them in time order (read only by the summaries)
  constructor({ frames = 1200, clock = null, other = 1800 } = {}) {
    this.now = clock || now; this.session = 0; this.phase = 'play'; this.rates = [];
    this.cap = frames; this.capOther = Math.min(other, frames); this.rings = {}; this.cur = null; this.open = new Map();
    this.c = { callbacks: 0, updates: 0, renders: 0, errors: 0, rejections: 0 };
    this.first = null; this.lastErr = null; this.gl = { up: 0, bytes: 0, progs: 0, vbo: 0 };
    this.marks = [];   // labelled moments (a state change in a check: "notebook open")
  }
  // ---- the loop
  get ring() { const R = Object.values(this.rings); return R.length === 1 ? R[0] : R.flat().sort((a, b) => a.t - b.t); }
  reset() { this.rings = {}; this.cur = null; this.lastT = 0; }
  enter() {   // the animation loop's entry, before XR.flush
    const t = this.now(); this.c.callbacks++;
    if (this.cur) { this.cur.dt = t - this.cur.t; this._close(t); }   // (the frame just ended: its own start-to-next-start)
    this.cur = { t, dt: 0, sec: Object.create(null), up: 0, bytes: 0, sim: 0, calls: 0, tris: 0, done: 0, session: this.session, phase: this.phase, acts: null };
    this.lastT = t;
    this.glUp0 = this.gl.up; this.glB0 = this.gl.bytes; this.glP0 = this.gl.progs; this.glV0 = this.gl.vbo;
  }
  b(name) { this.open.set(name, this.now()); }
  e(name) { const t0 = this.open.get(name); if (t0 === undefined) return; this.open.delete(name); this.add(name, this.now() - t0); }
  add(name, ms) { if (this.cur) this.cur.sec[name] = (this.cur.sec[name] || 0) + ms; }
  updated(simDt) { this.c.updates++; if (this.cur) this.cur.sim = simDt; }
  rendered(info) { this.c.renders++; if (this.cur && info) { this.cur.calls = info.calls; this.cur.tris = info.triangles; } }
  done() { if (this.cur) this.cur.done = this.now() - this.cur.t; }
  setSession(n) { this.session = n; }
  setPhase(p) { if (this.cur) this.cur.phase = p; this.phase = p; }
  rate(r, why = '') { const last = this.rates[this.rates.length - 1]; if (!last || last.rate !== r || last.session !== this.session) this.rates.push({ at: new Date().toISOString().slice(11, 19), session: this.session, rate: r, why }); }   // the frame's work, entry to the end of its submission
  tag(state) { if (this.cur) this.cur.state = state; }
  // what this frame was asked to do, said BEFORE it is done (2026-12-04): a button's key, the menu, the session's placing...
  // so a long frame keeps what started it even when the work throws or never returns to label it
  act(label) { if (this.cur) (this.cur.acts ||= []).push(label); }   // what was up this frame (walking, a talk, the notebook...): kept with its own frame
  _close() {
    const f = this.cur; f.up = this.gl.up - this.glUp0; f.bytes = this.gl.bytes - this.glB0; f.progs = this.gl.progs - (this.glP0 || 0); f.vbo = this.gl.vbo - (this.glV0 || 0);
    const R = (this.rings[f.phase] ||= []); R.push(f); if (R.length > (f.phase === 'play' ? this.cap : this.capOther)) R.shift();
  }
  error(e, kind = 'error') {
    if (kind === 'rejection') this.c.rejections++; else this.c.errors++;
    const s = String(e?.stack || e?.message || e).split('\n').slice(0, 2).join(' | ').replace(/\s+/g, ' ').slice(0, 180);
    this.lastErr = s; if (!this.first) this.first = { at: new Date().toISOString().slice(11, 19), kind, text: s, full: String(e?.stack || e?.message || e) };   // (full: the whole stack, kept for __test.xrDiag and the summary)
  }
  mark(label) { this.marks.push({ label, frame: this.c.callbacks, t: now() }); }
  // texture uploads, at the WebGL calls (three's own counters do not have them)
  watchGL(gl) {
    if (!gl || gl.__profWrapped) return; gl.__profWrapped = true;
    const G = this.gl;
    const size = (a) => {   // (target, level, ifmt, w, h, border, fmt, type, pixels) | (target, level, ifmt, fmt, type, source) | sub variants
      for (const x of a) if (x && typeof x === 'object' && 'width' in x && 'height' in x && !(x instanceof ArrayBuffer) && !ArrayBuffer.isView(x)) return (x.videoWidth || x.width) * (x.videoHeight || x.height) * 4;
      const nums = a.filter((x) => typeof x === 'number'); const v = a.find((x) => ArrayBuffer.isView(x));
      return v ? v.byteLength : (nums.length >= 5 ? nums[3] * nums[4] * 4 : 0);
    };
    for (const fn of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'compressedTexImage2D', 'compressedTexSubImage2D']) {
      const f0 = gl[fn]; if (!f0) continue;
      gl[fn] = function (...a) { G.up++; G.bytes += size(a); return f0.apply(this, a); };
    }
    // (r35, 2026-12-09) shader programs linked and vertex/index bytes sent, per frame: the r34 Quest report's play stalls (a 1.3 s
    // and a 1.1 s render, 1-2 texture uploads each) could not say whether a frame compiled shaders or uploaded geometry
    const lp = gl.linkProgram; gl.linkProgram = function (...a) { G.progs++; return lp.apply(this, a); };
    const bd = gl.bufferData; gl.bufferData = function (...a) { const v = a[1]; G.vbo += typeof v === 'number' ? v : (v?.byteLength || 0); return bd.apply(this, a); };
  }
  // ---- what it says
  // over the last `ms` of frames (or all): rate, intervals, work, sections, draws, uploads, counters
  summary(ms = 2000, { session = null, phase = null } = {}) {
    const R0 = this.ring.filter((f) => (session == null || f.session === session) && (phase == null || f.phase === phase)); if (!R0.length) return null;
    const R = R0, tEnd = R[R.length - 1].t, F = ms ? R.filter((f) => f.t >= tEnd - ms) : R.slice();
    if (F.length < 2) return null;
    const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))]; };
    const iv = F.map((f) => f.dt).filter((x) => x > 0), work = F.map((f) => f.done).filter((x) => x > 0);
    // (2026-11-30, after release u; note_by: claude) the duration is the selected frames' own completed intervals, not the time
    // from the first selected frame to the last: a phase's frames need not be contiguous (play, a film, play again), and the
    // film between was counted in play's seconds (its fps and uploads a second too low). Counted over the same frames
    const C = F.filter((f) => f.dt > 0);
    const span = C.reduce((a, f) => a + f.dt, 0) / 1000 || 1e-3;
    const names = [...new Set(F.flatMap((f) => Object.keys(f.sec)))];
    const sec = {};
    for (const n of names) { const v = F.map((f) => f.sec[n] || 0); sec[n] = { mean: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), p95: +q(v, 0.95).toFixed(1), max: +Math.max(...v).toFixed(1) }; }
    const r1 = (x) => +x.toFixed(1);
    return {
      frames: C.length, seconds: +span.toFixed(2), fps: r1(C.length / span),
      interval_ms: iv.length ? { p50: r1(q(iv, 0.5)), p95: r1(q(iv, 0.95)), max: r1(Math.max(...iv)) } : { p50: 0, p95: 0, max: 0 },
      work_ms: work.length ? { p50: r1(q(work, 0.5)), p95: r1(q(work, 0.95)), max: r1(Math.max(...work)) } : null,
      sim_dt_ms: r1(1000 * F.reduce((a, f) => a + f.sim, 0) / F.length),
      sections: sec, draws: Math.round(F.reduce((a, f) => a + f.calls, 0) / F.length), tris: Math.round(F.reduce((a, f) => a + f.tris, 0) / F.length),
      uploads_per_s: r1(C.reduce((a, f) => a + f.up, 0) / span), upload_mb_per_s: +(C.reduce((a, f) => a + f.bytes, 0) / span / 1e6).toFixed(2),
      counters: { ...this.c }, first_error: this.first, last_error: this.lastErr,
      slow_frames: this.slowest(F, 6),
    };
  }
  // THE SLOWEST FRAMES, EACH WITH ITS OWN WORK (Quest rendering pass, 2026-11-30): a long frame's interval, its CPU work, its
  // own sections (largest first), uploads, draws and state, all from that one frame, so a cause is read from the frame it
  // happened in (never by adding up maxima of different frames). `gap` = interval minus this frame's own measured work: time
  // NOT ACCOUNTED for by the page (the GPU, the compositor, the browser, waiting for the display: not measured GPU time)
  slowest(F, n = 6) {
    const r1 = (x) => +x.toFixed(1);
    return F.filter((f) => f.dt > 0).sort((a, b) => b.dt - a.dt).slice(0, n).map((f) => ({
      interval: r1(f.dt), work: r1(f.done || 0), gap: r1(Math.max(0, f.dt - (f.done || 0))), phase: f.phase, session: f.session,
      sec: Object.entries(f.sec).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${k} ${r1(v)}`).join(', '),
      uploads: f.up, upload_kb: Math.round(f.bytes / 1024), progs: f.progs || 0, vbo_kb: Math.round((f.vbo || 0) / 1024), draws: f.calls, state: f.state || '', acts: f.acts ? f.acts.slice(0, 6).join(' > ') : '' }));
  }
}

// the readout in the headset: low left, clear of the text panel, refreshed once a second. It is updated from the animation
// loop (not the game's tick), so it keeps showing when the tick fails
export class XRProfHUD {
  constructor(scene, build) {
    this.W = 760; this.H = 940; this.build = build;   // (r21, 2026-12-07: 522 -> 940, its top edge where it was, and long lines wrap: the status had grown past the bottom (the boot record, its timings, the dogs) and long lines were squeezed unreadably narrow)   // (+1 line, 2026-12-04: the merge as applied and the village's state)   // (+1 line, 2026-12-01: the 360 preview's state)   // (+1 line, Quest r3: the test's identity; +1, r4: the collision)   // (+2 lines, 2026-11-30: the framebuffer, the start / input / darkness status)   // (its own cost kept small: ~0.85 MB a redraw, once a second)
    this.c = document.createElement('canvas'); this.c.width = this.W; this.c.height = this.H;
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.40, 0.40 * this.H / this.W), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 1e6; this.mesh.visible = false; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.next = 0; this.v = new THREE.Vector3();
  }
  update(camera, prof, extra = {}) {
    const t = now();
    if (t >= this.next) { this.next = t + 1000; this._draw(prof.summary(2000), prof, extra); }
    this.v.set(-0.32, -0.40 + 0.20 * 522 / 760 - 0.20 * this.H / this.W, -0.85).applyQuaternion(camera.quaternion);   // (the top edge where the 522-high readout's was: it grows downward)
    this.mesh.position.copy(camera.position).add(this.v); this.mesh.quaternion.copy(camera.quaternion); this.mesh.visible = true;
  }
  _draw(S, prof, extra) {
    const g = this.c.getContext('2d'), W = this.W, H = this.H;
    g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(8,10,8,0.72)'; g.fillRect(0, 0, W, H);
    let y = 30; const line = (txt, col = '#d8e2d4', px = 23, w = 500) => { g.font = `${w} ${px}px system-ui, sans-serif`; g.fillStyle = col;
      // a line too wide wraps at a space (up to 3 rows; a 4th part is squeezed as before) instead of being squeezed
      const rows = []; let cur = '';
      for (const word of String(txt).split(' ')) { const t = cur ? cur + ' ' + word : word; if (cur && g.measureText(t).width > W - 28 && rows.length < 2) { rows.push(cur); cur = word; } else cur = t; }
      rows.push(cur);
      rows.forEach((r, i) => { g.fillText(r, 14 + (i ? 18 : 0), y, W - 28 - (i ? 18 : 0)); y += px + (i === rows.length - 1 ? 10 : 4); }); };
    // which test this is (Quest r3, 2026-11-30: the author's recordings' names were not a reliable record): the scene, Normal or
    // the 0.6 test, the scale asked and the framebuffer got, the headset's refresh rate (extra.ident), then the build
    if (extra.ident) { const [id, rest] = extra.ident.split(' · merge '); line(id, '#ffffff', 22, 600); if (rest) line(`merge ${rest}`, '#ffffff', 20, 600); }
    line(`build ${this.build.id}${this.build.src ? ' · src ' + this.build.src : ''}${extra.flags ? ' · ' + extra.flags : ''}`, '#e9d9a6', 22);
    if (S) {
      const slow = S.fps < 45;
      line(`${S.fps} fps measured${extra.rate ? ` (headset ${extra.rate} Hz)` : ''} · frame p50 ${S.interval_ms.p50} p95 ${S.interval_ms.p95} max ${S.interval_ms.max} ms`, slow ? '#ffb38a' : '#d8f0c8', 23, 600);
      const top = Object.entries(S.sections).sort((a, b) => b[1].mean - a[1].mean).slice(0, 5).map(([n, v]) => `${n} ${v.mean}`).join(' · ');
      line(`work p50 ${S.work_ms?.p50 ?? '-'} p95 ${S.work_ms?.p95 ?? '-'} ms CPU · ${top}`, '#cfd6cf', 21);
      line(`${S.draws} draws · ${(S.tris / 1e6).toFixed(2)} M tris · ${S.uploads_per_s} uploads/s ${S.upload_mb_per_s} MB/s${extra.state ? ' · ' + extra.state : ''}`, '#cfd6cf', 21);
      line(`xr cb ${S.counters.callbacks} · updates ${S.counters.updates} · renders ${S.counters.renders} · errors ${S.counters.errors} · rejections ${S.counters.rejections}`, '#b8c2b4', 19);
      const sf = S.slow_frames?.[0];
      if (sf) line(`slowest frame ${sf.interval} ms: work ${sf.work} (${sf.sec || '-'}), unaccounted ${sf.gap}, uploads ${sf.uploads} ${sf.upload_kb} KB, shaders ${sf.progs || 0}, vbo ${sf.vbo_kb || 0} KB, draws ${sf.draws}${sf.state ? ' · ' + sf.state : ''}${sf.acts ? ' · did: ' + sf.acts : ''}`, sf.interval > 50 ? '#ffb38a' : '#b8c2b4', 18);
    } else line('measuring…');
    // the framebuffer the headset draws (the effective scale) and the game's start, input and darkness state (XR startup
    // repair, 2026-11-30): extra.fb a line, extra.status a function returning lines (read only at the redraw)
    if (extra.fb) line(extra.fb, '#e9d9a6', 19);
    if (extra.status) { let st = []; try { st = extra.status() || []; } catch (e) { st = [`status: ${e.message || e}`]; } for (const l of st) line(l, l.startsWith('!') ? '#ffb38a' : '#cfe0f0', 18); }
    const fe = prof.first;
    line(fe ? `first error (${fe.kind}, ${fe.at}): ${fe.text}` : 'no errors', fe ? '#ff9a8a' : '#9fb59a', 19, 400);
    this.tex.needsUpdate = true;
  }
  hide() { this.mesh.visible = false; }
}

// the build this page is: the entry's own version tag (test_scene.js?v=...) and, in a published build, game/build.json
// (written at release: the source commit). 'local' when there is none
export async function readBuild(entryUrl, base) {
  const b = { id: new URL(entryUrl).searchParams.get('v') || 'dev', src: null, made: null };
  try { const r = await fetch(new URL('../build.json', base), { cache: 'no-cache' }); if (r.ok) { const j = await r.json(); b.src = j.src || null; b.made = j.made || null; } } catch (e) { /* none: a local build */ }
  if (!b.src) b.src = 'local';
  return b;
}

// after leaving VR: the session's summary on the page (no developer tools needed on the Quest), and in the console
export function showSummary(parent, build, S, extra = {}) {
  let el = document.getElementById('xr-prof-summary');
  if (!el) {
    el = document.createElement('div'); el.id = 'xr-prof-summary';
    Object.assign(el.style, { position: 'absolute', left: '12px', top: '12px', zIndex: 70, maxWidth: 'min(720px, 92vw)', maxHeight: '80vh', overflow: 'auto',
      background: 'rgba(12,14,12,0.9)', color: '#e6efe2', font: '13px/1.45 ui-monospace, Menlo, monospace', padding: '12px 14px', borderRadius: '8px', whiteSpace: 'pre-wrap' });
    parent.appendChild(el);
  }
  const sec = S ? Object.entries(S.sections).sort((a, b) => b[1].mean - a[1].mean).map(([n, v]) => `  ${n.padEnd(10)} mean ${String(v.mean).padStart(6)}  p95 ${String(v.p95).padStart(6)}  max ${String(v.max).padStart(7)} ms`).join('\n') : '';
  el.textContent = `VR session summary · build ${build.id} · src ${build.src}\n` + (extra.ident ? `test: ${extra.ident}\n` : '')
    + (S ? `${S.frames} frames in ${S.seconds} s: ${S.fps} fps measured${extra.rate ? ` (headset ${extra.rate} Hz)` : ''}\n`
      + `frame interval p50 ${S.interval_ms.p50} p95 ${S.interval_ms.p95} max ${S.interval_ms.max} ms · CPU work p50 ${S.work_ms?.p50} p95 ${S.work_ms?.p95} ms\n`
      + `game dt ${S.sim_dt_ms} ms (capped at 50) · ${S.draws} draws · ${(S.tris / 1e6).toFixed(2)} M tris · ${S.uploads_per_s} uploads/s, ${S.upload_mb_per_s} MB/s\n`
      + `sections (CPU ms per frame; "render" = CPU submission, not GPU time):\n${sec}\n`
      + `counters: ${JSON.stringify(S.counters)}\n`
      + `slowest frames (each with its own work; unaccounted = interval less its measured work: not GPU time measured; in.* are parts of input, nb.* of input or xrui; did: what the frame was asked to do):\n${(S.slow_frames || []).map((f) => `  ${String(f.interval).padStart(6)} ms  work ${f.work}  unaccounted ${f.gap}  ${f.phase || ''}  [${f.sec}]  uploads ${f.uploads} (${f.upload_kb} KB)  shaders ${f.progs || 0}  vbo ${f.vbo_kb || 0} KB  draws ${f.draws}  ${f.state}${f.acts ? '  did: ' + f.acts : ''}`).join('\n')}\n` : 'no frames recorded\n')
    + (S?.first_error ? `first error (${S.first_error.kind}, ${S.first_error.at}):\n${S.first_error.full || S.first_error.text}\n` : 'no errors\n')
    + (extra.phases ? Object.entries(extra.phases).filter(([, P]) => P).map(([ph, P]) => `this session, ${ph}: ${P.frames} frames, ${P.fps} fps, interval p50 ${P.interval_ms.p50} p95 ${P.interval_ms.p95} max ${P.interval_ms.max} ms, work p50 ${P.work_ms?.p50} p95 ${P.work_ms?.p95} ms, ${P.draws} draws; ${Object.entries(P.sections).sort((a, b) => b[1].mean - a[1].mean).slice(0, 5).map(([n, v]) => `${n} ${v.mean}`).join(', ')}`).join('\n') + '\n' : '')
    + (extra.rateAsk ? `refresh rate: asked ${extra.rateAsk.asked ?? '-'} (${extra.rateAsk.result}; offered ${(extra.rateAsk.supported || []).map((r) => Math.round(r)).join('/') || '-'}); actual: ${(extra.rates || []).map((r) => `${r.rate} Hz at ${r.at} (${r.why})`).join(', ') || '-'}\n` : '')
    + (extra.flags ? `switches: ${extra.flags}\n` : '') + (extra.fb ? `${extra.fb}\n` : '')
    + (extra.status ? (() => { try { return extra.status().join('\n') + '\n'; } catch (e) { return ''; } })() : '') + '(tap to close)';
  el.onclick = () => el.remove();
  console.info('xr prof summary:', JSON.stringify({ build, ...S }));
  return el;
}
