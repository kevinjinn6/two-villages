// The game in a Quest 2 headset (WebXR immersive-vr, standalone in the Quest Browser): the author, 2026-11-26, "start preparing
// the vr 1982 scene for quest 2 vr now"; the plan is the Quest 2 review of 2026-11-25 (phase 1: sc-lhtwc-1982 on the headset
// itself). Loaded only with ?xr in the page's address (game/test/?scene=sc-lhtwc-1982-lit&xr). note_by: claude.
//
// What it does, and why this way:
// - The rig: no camera parent. The player's place and facing move the XR reference space (an offset of local-floor), so
//   camera.position is the head's WORLD position everywhere the game reads it (atmosphere, ground cover, the prompts).
//   The game's player.pos stays the walker's (collision) position; the head follows it, never the other way round.
// - Comfort: smooth walk at constant speed (no ease), 30 deg snap turns, a vignette while moving, and the view darkens
//   (never pushed) when the real head goes where the walker can't (a wall).
// - Frames: inside a session the window's requestAnimationFrame stops. The page's own callbacks (the text box's typing,
//   tweens, the loading steps) are queued and run from the XR loop while a session is on.
// - Buttons become the keys the game already reads (synthetic keydown / keyup), so talking, reading, choosing, the lens
//   and the planting's hold work through the same code as on the desktop.
// - Text: the page's DOM text box can't be seen in a headset (DOM overlay is AR only). XRPanel mirrors it onto a canvas
//   on a plane in the world, below the eye and lazily following the view; XRLabel shows the prompt ("Talk · nurse").
import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { XRSessionOwner, XRLog, srcName } from './xrsession.js?v=20261208r28';

const SNAP = THREE.MathUtils.degToRad(30);
const DEAD = 0.2;
// the walking stick's strength (XR repair, 2026-11-29): a radial dead zone, then rescaled so a push just past it starts from
// 0 and a full push is 1. Was: any push past the dead zone walked at full speed (the walk normalised the direction)
export const stickScale = (m) => (m > DEAD ? Math.min(1, (m - DEAD) / (1 - DEAD)) : 0);

// ---------- frames inside a session ----------
// Each callback is queued for the XR loop AND handed to the window's own timer; whichever fires first runs it, once.
// On a headset the window's timer is paused, so the XR loop runs them. An emulator (iwer, the Immersive Web Emulator)
// drives its XR frames FROM the window's timer: queueing only would deadlock it (frames stopped at 0 fps, 2026-11-26).
const rafQ = new Map(); let rafN = 0, rafReal = null, cafReal = null;
function rafRun(id, t) {
  const e = rafQ.get(id); if (!e) return;
  rafQ.delete(id); if (e.nat != null && cafReal) cafReal(e.nat);
  try { e.cb(t); } catch (err) { console.error('xr raf:', err); }
}
function shimRaf(on) {
  if (on && !rafReal) {
    rafReal = window.requestAnimationFrame.bind(window); cafReal = window.cancelAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => {
      const id = ++rafN, e = { cb, nat: null }; rafQ.set(id, e);
      e.nat = rafReal((t) => { e.nat = null; rafRun(id, t); });
      return -id;
    };
    window.cancelAnimationFrame = (id) => {
      if (id < 0) { const e = rafQ.get(-id); if (e && e.nat != null) cafReal(e.nat); rafQ.delete(-id); } else cafReal(id);
    };
  } else if (!on && rafReal) {
    // what still waits keeps its native call, which runs it once the window's timer resumes
    const caf = cafReal;
    window.requestAnimationFrame = rafReal;
    window.cancelAnimationFrame = (id) => { if (id < 0) { const e = rafQ.get(-id); if (e && e.nat != null) caf(e.nat); rafQ.delete(-id); } else caf(id); };
    rafReal = null;
  }
}
function flushRaf(t) {
  if (!rafQ.size) return;
  for (const id of [...rafQ.keys()]) rafRun(id, t);   // a snapshot: callbacks queued while running wait for the next
}

// ---------- the mode ----------
export class XRMode {
  // opts: { seated: bool (eye at eye_m whatever the real height), scale: framebuffer scale, foveation: 0-1 }
  constructor(renderer, opts = {}) {
    this.renderer = renderer; this.opts = opts;
    this.presenting = false; this.supported = null;
    this.rig = { x: 0, y: 0, z: 0, yaw: 0 }; this.dirty = true;
    this.head = new THREE.Vector3(); this.headYaw = 0; this.headPitch = 0; this.headLocalY = 1.6;
    this.move = { x: 0, y: 0 };             // the left stick (x right, y forward), radial dead zone applied, 0-1 (stickScale)
    this.stick = { x: 0, y: 0 };            // the same stick as read (past the dead zone): point and jump's thresholds
    this.rstick = { x: 0, y: 0 };           // the right stick as read (past the dead zone): the notebook's scroll (2026-11-29)
    this.blocked = 0;                       // 0-1, the head inside what the walker can't enter
    this.seatOffset = 0;
    this.pads = {}; this.stickArmed = { turn: true, choose: true };
    this.held = new Set();                  // the buttons down now ('l1', 'r0', ...): holding() reads actions from it
    this.listeners = { start: [], end: [] };
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType('local-floor');
    renderer.xr.setFramebufferScaleFactor(opts.scale ?? 1.0);
    renderer.xr.addEventListener('sessionstart', () => this._started());
    renderer.xr.addEventListener('sessionend', () => this._ended());
    // a page loaded from inside a session (the time jump's door, a map jump): the Quest Browser grants it a session of its
    // own (WebXR navigation, 'sessiongranted'); the game then enters VR by itself once it is ready (makeButton)
    this.granted = false;
    // (r22 candidate, 2026-12-07; note_by: claude; the author's Quest r21: "an immersive experience is running in the background"
    // and VR could not be entered again) THE SESSION HAS ONE OWNER (xrsession.js): one attempt at a time (a click and a
    // 'sessiongranted' cannot both ask), a session whose setup fails after the grant is ended with the original error kept,
    // re-entry waits for the last end, endOwned() ends it from elsewhere (a lost graphics context). The session's and the
    // input's events go into a small log kept in the tab (this.log, sessionStorage 'gpnt.xrlog.v1'), shown on the page
    this.log = new XRLog('gpnt.xrlog.v1');
    this.owner = new XRSessionOwner(renderer, { log: this.log });
    this.owner.onEnd = () => this.button?.update(); this.owner.onState = () => this.button?.update();
    // (r23 candidate, 2026-12-07; note_by: claude; the author's Quest r22: Shek Tsai Leng could fail after Enter VR, a black view and
    // "an immersive experience is already running") ENTER VR WAITS FOR THE SCENE: the button was made part-way through loading
    // (after the dogs), so a press, or a session the browser granted, started VR while the page was still uploading textures and
    // compiling shaders on its main thread. Now the button stays 'Enter VR (after loading…)' until the page calls setPrepared()
    // (its scene drawn once and ready); a granted session that arrives earlier is kept and entered then. ?xrearly=1: as before
    this.prepared = new URLSearchParams(location.search).get('xrearly') === '1';
    try { navigator.xr?.addEventListener('sessiongranted', () => { this.granted = true; this.log.add('sessiongranted', `state ${this.owner.state}${this.button ? '' : ' (the game not ready: entered when it is)'}${this.prepared ? '' : ' (the scene still loading: entered when it is ready)'}`); this.button?.start('sessiongranted'); }); } catch (e) { /* none */ }
    this.checkSupport();
  }
  on(ev, f) { this.listeners[ev].push(f); }
  async checkSupport() {
    try { this.supported = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-vr')); } catch (e) { this.supported = false; }
    this.button?.update(); return this.supported;
  }
  // (r23) the scene is ready (drawn once): Enter VR is offered from now; a session granted while loading is entered now
  setPrepared(why = 'ready') {
    if (this.prepared) return;
    this.prepared = true; this.log.add('xr-prepared', why);
    this.button?.update();
    if (this.deferred) { const v = this.deferred; this.deferred = null; this.button?.start(`${v} (deferred until the scene was ready)`); }
  }
  // the Enter VR button (bottom centre); before() runs first (the start card's click)
  makeButton(parent, before) {
    const b = document.createElement('button'); b.className = 'xr-button'; b.type = 'button';
    Object.assign(b.style, { position: 'absolute', left: '50%', bottom: '22px', transform: 'translateX(-50%)', zIndex: 60,
      font: '500 15px "Noto Sans TC", sans-serif', padding: '10px 22px', borderRadius: '8px', border: '1px solid rgba(255,255,255,.5)',
      background: 'rgba(20,22,20,.72)', color: '#f2efe6', cursor: 'pointer', letterSpacing: '.03em' });
    const update = () => {
      const st = this.owner.state;
      b.disabled = !this.supported || st === 'ending' || (st === 'starting' && !this.presenting) || (!this.prepared && !this.presenting && st !== 'unconfirmed');
      b.textContent = this.presenting ? 'Exit VR' : st === 'unconfirmed' ? 'VR did not shut down: reload the page' : st === 'starting' || this.starting ? 'Starting VR…' : st === 'ending' ? 'Leaving VR…'
        : !this.prepared && this.supported ? 'Enter VR (after loading…)'
        : this.failText && this.supported ? `VR failed: ${this.failText} (Enter VR to try again)` : this.supported ? 'Enter VR' : this.supported === false ? 'VR not available in this browser' : 'Checking for VR…';
    };
    const start = async (via = 'button') => {
      if (this.presenting || this.starting) { this.log.add('enter-ignored', `${via}: ${this.presenting ? 'presenting' : 'an attempt is pending'}`); return; }
      if (!this.prepared) { this.deferred = via; this.log.add('enter-deferred', `${via}: the scene is still loading; entered when it is ready`); update(); return; }
      this.starting = true; update();
      try { await before?.(); } catch (err) { console.warn('xr before:', err); }
      // hand tracking asked for, never required (hands-only play, 2026-11-30): controllers work as before without it
      // 'layers' asked for only with the 360 film prototype (?film360=1, Quest r5; game/src/film360.js): it turns three's drawing
      // onto a projection layer, so the normal links leave it out and draw exactly as before
      const opt = ['local-floor', 'bounded-floor', 'hand-tracking'];
      if (['1', 'stl'].includes(new URLSearchParams(location.search).get('film360'))) opt.push('layers');   // (stl: the busy village's preview, 2026-12-04)
      const r = await this.owner.enter({ optionalFeatures: opt }, via);
      if (!r.ok) { console.error('xr session:', r.error); this.failText = String(r.error?.message || r.error).slice(0, 120); }
      else this.failText = '';
      this.starting = false; update();
    };
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (this.presenting) { this.endOwned('the Exit VR button'); return; }
      if (this.owner.state === 'unconfirmed') { this.log.add('reload', 'by hand: the last session did not confirm its end'); location.reload(); return; }
      await start('button');
    });
    parent.appendChild(b);
    this.button = { el: b, update, start }; update();
    if (this.granted) start('sessiongranted (before the game was ready)');   // granted before the game was ready
    return b;
  }
  _started() {
    this.presenting = true; shimRaf(true);
    this.base = this.renderer.xr.getReferenceSpace();
    // the trigger and the grip as the session's own events (2026-11-27, the first headset run: "none of the buttons work"):
    // a press read only from the gamepad's state each frame is lost when it falls between two frames (a slow frame rate);
    // the events are queued and handed out at the next frame, a release always a frame after its press
    this.evq = []; this.lastBtn = ''; this.kinds = {};
    const s = this.renderer.xr.getSession(), hk = (e) => (e.inputSource?.handedness === 'left' ? 'l' : 'r');
    // 'select' (kind 's'): the press COMPLETED (a pinch or a trigger let go normally). A 'selectend' without it is a press
    // called off (tracking lost, the hand gone): a hand's point-and-jump commits only on 's' (hands-only play, 2026-11-30)
    // (r33, 2026-12-09; note_by: claude; the author: "make the front index-finger trigger reliably perform Interact / Confirm") A
    // CONTROLLER'S TRIGGER IS READ TWO WAYS AND ACTS ONCE: its select events (here) and its gamepad button (_pads, _trigPad) share one
    // record per controller (this.trig): whichever sees the press first makes it, the other is not acted on again; whichever sees the
    // release first lets it go. Before, _pads skipped the trigger whenever these listeners were attached, so a press whose select
    // events never came (the author's Quest r22 viewer: none recorded while the trigger was pulled) did nothing outside the 360
    // films. Hands (a pinch) and the grip keep their events alone. ?xrtrigpad=0: the events alone, as before
    this.trig = {}; this.trigLate = {}; this.padTrigAt = {};
    this.trigStats = { ev: 0, pad: 0, dedup: 0, late: 0, padUp: 0, renew: 0 };
    if (s) for (const [ev, i, kind] of [['selectstart', 0, 'p'], ['select', 0, 's'], ['selectend', 0, 'r'], ['squeezestart', 1, 'p'], ['squeezeend', 1, 'r']])
      s.addEventListener(ev, (e) => {
        this.owner.trace?.handler(e, 'game');   // (r23) FIRST: the game's handler was reached (xrsession.js XRInputTrace)
        const h = hk(e); this.kinds[h] = e.inputSource?.hand ? 'hand' : 'controller';
        if (i === 0) this.log.add(`in:${ev}`, `${srcName(e.inputSource)} · ${s.visibilityState}`);   // (r22 candidate: the press's record)
        if (i === 0 && this.trigPad && !e.inputSource?.hand && !this._trigEvent(h, kind)) return;   // (r33: already taken by the pad's reading)
        this.evq.push([kind, h + i]); if (kind === 'p') this.lastBtn = h + i;
        // (2026-12-01, the 360 preview's sound) the press handed over AT ONCE too, inside the session's own event: a video
        // with sound may start only within the player's action, not a frame later from the queue
        if (kind === 'p' && i === 0 && this.onPress) { try { this.onPress(h + i, e); } catch (err) { console.warn('xr onPress', err); } }
      });
    this.evHooked = !!s;
    // stale buttons let go (XR repair, 2026-11-29): a controller gone (its releases never come), the session hidden or
    // blurred (the Quest's system menu: no select / squeeze ends while it is up)
    if (s) {
      s.addEventListener('inputsourceschange', (e) => { for (const src of e.removed || []) { const h = src.handedness === 'left' ? 'l' : 'r'; this.releaseAll(h); delete this.pads[h]; } });
      s.addEventListener('visibilitychange', () => { if (s.visibilityState !== 'visible') this.releaseAll(); });
    }
    if (!this.focusHooked) {   // the page's own focus (once per page): a window blur or a hidden tab while presenting
      this.focusHooked = true;
      addEventListener('blur', () => { if (this.presenting) this.releaseAll(); });
      document.addEventListener('visibilitychange', () => { if (this.presenting && document.hidden) this.releaseAll(); });
    }
    try { this.renderer.xr.setFoveation(this.opts.foveation ?? 1); } catch (e) { /* not on this device */ }
    this.dirty = true; this.calibrated = false;
    // a fresh session starts clean (XR startup repair, 2026-11-30; note_by: claude): nothing from a session before (a re-entry)
    // carries over: not placed until the game has a valid head pose and has put the rig where play begins; no darkness held
    // (the head-in-a-wall sphere, a blink cut short when the last session ended), no head step, crouch, aim or confirm waiting
    this.finishBlink(); this.fade = 0; this.blocked = 0;
    this.placed = false; this.placing = false; this.needPlace = true; this.settle = 0; this.poseOK = false; this.lastPos = null;
    this.headPrev = null; this.crouchY = null; this.crouchBodyY = null; this.teleAim = null; this.confirmQ = null;
    this.sessions = (this.sessions || 0) + 1; this.sessionT0 = performance.now();
    this.button?.update();
    for (const f of this.listeners.start) f();
  }
  // the page's session ended from elsewhere (r22 candidate: a lost graphics context, where presentation cannot go on)
  endOwned(why) { return this.owner.end(why).then(() => this.button?.update()); }
  _ended() {
    // three's end of a session whose setup never finished (no 'sessionstart', so no _started): nothing of play to put back,
    // and the game's end listeners (the summary, the record's xr-end) were never told it started
    if (!this.presenting) { this.log.add('xr-end-unstarted', 'a session ended before its setup finished: the game was never in it'); this.button?.update(); return; }
    this.releaseAll(); this.pads = {}; this.confirmQ = null; this.move.x = this.move.y = this.stick.x = this.stick.y = 0;   // nothing held into the desktop
    this.finishBlink(); this.fade = 0; this.blocked = 0; this.placed = false; this.placing = false; this.headPrev = null;   // (a blink cut short: its move made, its promise kept)
    this.presenting = false; shimRaf(false); this.lastPos = null;
    this.renderer.xr.setReferenceSpace(null); this.base = null;
    this.button?.update();
    for (const f of this.listeners.end) f();
  }
  // the XR loop's time: the page's queued frame callbacks first (the text box's typing...)
  flush(t) { if (this.presenting) flushRaf(t); }

  // at the top of the game's frame: this frame's head (from the poses three already fetched) and the controllers
  begin(camera) {
    if (!this.presenting) return null;
    this.renderer.xr.updateCamera(camera);   // camera.position / quaternion: this frame's head, in the world
    this.head.copy(camera.position);
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.headYaw = e.y; this.headPitch = e.x;
    // the head's height above the rig (the real floor): for the seated offset
    const ly = this.head.y - this.rig.y - this.seatOffset;
    if (ly > 0.3 && ly < 2.4) this.headLocalY = ly;
    // a valid viewer pose this frame (XR startup repair, 2026-11-30): none while the headset is still finding itself (or has
    // lost tracking); the game then neither places the rig nor follows the head (three keeps the last camera)
    let pose = null;
    try { const fr = this.renderer.xr.getFrame?.(), ref = this.renderer.xr.getReferenceSpace(); pose = fr && ref ? fr.getViewerPose(ref) : null; } catch (e) { pose = null; }
    this.poseOK = !!pose && [this.head.x, this.head.y, this.head.z].every(Number.isFinite);
    if (!this.calibrated && this.poseOK && ly > 0.3) {
      this.calibrated = true;
      if (this.opts.seated) this.seatOffset = (this.opts.eye_m ?? 1.6) - ly;
    }
    return this._pads();
  }
  // gamepads: the left stick walks; the right stick snaps the view (or moves a choice); buttons as keys (edges)
  _pads() {
    const s = this.renderer.xr.getSession(); const out = { pressed: [], released: [], turn: 0, choose: 0, events: [] };
    this.move.x = this.move.y = this.stick.x = this.stick.y = this.rstick.x = this.rstick.y = 0;
    this.lstick = this.lstick || { x: 0, y: 0 }; this.lstick.x = this.lstick.y = 0;   // the left stick as read (y down +), for the notebook
    out.selected = [];
    if (!s) return out;
    // the queued trigger / grip events: presses now; a release whose press is in this same batch waits for the next frame
    if (this.evq?.length) {
      const q = this.evq; this.evq = []; const pressedNow = new Set();
      for (const [kind, b] of q) {
        if (kind === 'p') { out.pressed.push(b); pressedNow.add(b); }
        else if (pressedNow.has(b)) this.evq.push([kind, b]);   // (its press in this batch: the completion and the release next frame, in order)
        else if (kind === 's') out.selected.push(b); else out.released.push(b);
      }
    }
    for (const src of s.inputSources) {
      const hand = src.handedness === 'left' ? 'l' : 'r';
      this.kinds[hand] = src.hand ? 'hand' : 'controller';   // (a tracked hand may expose a gamepad too: its kind is still 'hand')
      const gp = src.gamepad; if (!gp) continue;
      const ax = gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] || 0, gp.axes[1] || 0];
      if (hand === 'l') {
        const m = Math.hypot(ax[0], ax[1]);
        if (m > DEAD) { const k = stickScale(m) / m; this.move.x = ax[0] * k; this.move.y = -ax[1] * k; this.stick.x = ax[0]; this.stick.y = -ax[1]; this.lstick.x = ax[0]; this.lstick.y = ax[1]; }
      } else {
        if (Math.hypot(ax[0], ax[1]) > DEAD) { this.rstick.x = ax[0]; this.rstick.y = ax[1]; }
        if (Math.abs(ax[0]) > 0.7 && this.stickArmed.turn) { out.turn = Math.sign(ax[0]); this.stickArmed.turn = false; }
        else if (Math.abs(ax[0]) < 0.3) this.stickArmed.turn = true;
        if (Math.abs(ax[1]) > 0.7 && this.stickArmed.choose) { out.choose = Math.sign(ax[1]); this.stickArmed.choose = false; }
        else if (Math.abs(ax[1]) < 0.3) this.stickArmed.choose = true;
      }
      const prev = this.pads[hand] || [];
      const now = gp.buttons.map((b) => b.pressed);
      now.forEach((p, i) => {
        if (i === 0 && this.evHooked && this.trigPad && !src.hand) { this._trigPad(hand, p, !!prev[0], out); return; }   // (r33) the trigger: both ways, once
        if (this.evHooked && i <= 1) return;   // the trigger and the grip come from the events (above)
        if (p && !prev[i]) { out.pressed.push(hand + i); this.lastBtn = hand + i; } else if (!p && prev[i]) out.released.push(hand + i);
      });
      if (Math.hypot(ax[0], ax[1]) > DEAD) this.lastBtn = hand + 'stick';
      this.pads[hand] = now;
    }
    out.events = this.keyEvents(out);
    return out;
  }
  // (r33) a controller trigger's select event h ('l' | 'r'), kind 'p' | 's' | 'r': true when it goes on to the queue as before, false
  // when the pad's reading already took this press (its press made, or already let go)
  _trigEvent(h, kind) {
    const T = this.trig[h], t = performance.now();
    if (kind === 'p') {
      if (T?.by === 'pad') { T.ev = true; this.trigStats.dedup++; this.log.add('in:trigger-dedup', `${h} selectstart ${Math.round(t - T.t)} ms after the pad's press: not acted on again`); return false; }
      if (this.trigLate[h] && t - this.trigLate[h] < 450) {   // the late events of a press the pad made and has let go already
        this.trigLate[h] = 0; this.trig[h] = { by: 'late', t }; this.trigStats.late++;
        this.log.add('in:trigger-dedup', `${h} selectstart after the pad's press and release: not acted on again`); return false;
      }
      if (T?.by === 'event') { this.evq.push(['r', h + '0']); this.trigStats.renew++; }   // (its end never came: let go before the new press)
      this.trig[h] = { by: 'event', t, padSaw: false, upT: 0 }; this.trigLate[h] = 0; this.trigStats.ev++;
      return true;
    }
    if (!T) return false;                                  // (its press already let go by the pad: nothing more)
    if (T.by === 'late') { if (kind === 'r') this.trig[h] = null; return false; }
    if (kind === 'r') this.trig[h] = null;
    return true;
  }
  // (r33) a controller trigger's button this frame: a press no select event made is made here (the ray then comes from that
  // controller: onTrigHand); a press the pad made is let go here; one an event made is let go here only when its end never came
  // (the pad saw it down, then up for 300 ms)
  _trigPad(h, p, was, out) {
    let T = this.trig[h]; const t = performance.now();
    if (T?.by === 'late' && (!p || !was)) { this.trig[h] = T = null; }   // (a late event's press is over once the pad is up; a new press is new)
    if (p) {
      if (T) { T.padSaw = true; T.upT = 0; return; }
      if (was) return;   // (held on after its release was taken: a new press needs the trigger let go first)
      this.trig[h] = { by: 'pad', t, padSaw: true, upT: 0, ev: false };
      out.pressed.push(h + '0'); this.lastBtn = h + '0'; this.padTrigAt[h] = t; this.trigStats.pad++;
      try { this.onTrigHand?.(h); } catch (e) { /* none */ }
      this.log.add('in:trigger-pad', `${h} trigger down, no select event yet: the pad's reading acts`);
      return;
    }
    if (!T) return;
    if (T.by === 'pad') { this.trig[h] = null; out.released.push(h + '0'); this.trigLate[h] = T.ev ? 0 : t; return; }
    if (T.by === 'event' && T.padSaw) {
      T.upT ||= t;
      if (t - T.upT > 300) { this.trig[h] = null; out.released.push(h + '0'); this.trigStats.padUp++; this.log.add('in:trigger-pad', `${h} trigger up 300 ms, no selectend: let go by the pad's reading`); }
    }
  }
  get trigPad() { if (this._trigPadOn == null) this._trigPadOn = new URLSearchParams(location.search).get('xrtrigpad') !== '0'; return this._trigPadOn; }
  // ---- held actions (XR repair, 2026-11-29; note_by: claude) ----
  // The buttons were synthetic key presses only, and the game read running from Shift, kept in step with every event's
  // shiftKey (syncShift): a synthetic event's shiftKey is always false, so any other button pressed or let go while a grip
  // was held, or one grip let go while the other was still held, stopped the run. Now the buttons down are kept here and
  // the game asks holding('run'); the grips send no key. A key that several buttons share (Space: both triggers and A) goes
  // up only when the last of them is let go, so a hold (the planting, the crate) lasts while any of them is down.
  holding(action) { return (XR_HOLD[action] || []).some((b) => this.held.has(b)); }
  // this frame's edges -> [type, key, button] to send, in order; the held set kept up to date
  keyEvents(out, keys = XR_KEYS) {
    const ev = [];
    for (const b of out.pressed) { this.held.add(b); const k = keys[b]; if (k?.code) ev.push(['keydown', k, b]); }
    for (const b of out.released) {
      if (!this.held.delete(b)) continue;   // (already let go: releaseAll)
      const k = keys[b];
      if (k?.code && ![...this.held].some((o) => keys[o]?.code === k.code)) ev.push(['keyup', k, b]);
    }
    return ev;
  }
  // let go of everything held (hand 'l' | 'r', or both): the keys still down go up now (the game may not be ticking: a
  // session ended); a press queued but not handed out is dropped. A button still physically down needs pressing again
  releaseAll(hand = null) {
    for (const h of hand ? [hand] : ['l', 'r']) { if (this.trig) this.trig[h] = null; if (this.trigLate) this.trigLate[h] = 0; }   // (r33: the trigger's record too)
    const gone = [...this.held].filter((b) => !hand || b[0] === hand);
    if (this.evq) this.evq = this.evq.filter(([, b]) => hand && b[0] !== hand);
    if (this.confirmQ) this.confirmQ = this.confirmQ.filter(([, , b]) => hand && b[0] !== hand);   // (a confirm still waiting for its frame)
    if (!gone.length) return [];
    for (const b of gone) this.held.delete(b);
    const up = new Map();
    for (const b of gone) { const k = XR_KEYS[b]; if (k?.code && ![...this.held].some((o) => XR_KEYS[o]?.code === k.code)) up.set(k.code, k); }
    for (const k of up.values()) sendKey('keyup', k);
    return gone;
  }
  // the rig follows the player: at the end of the game's frame, where the walker left player.pos (moved by dx, dz since
  // sync()), the floor at floorY, and any snap turn about the head
  sync(playerPos) { this.syncAt = playerPos.clone(); }
  end(playerPos, floorY, turn) {
    if (!this.presenting) return;
    this.lastPos = playerPos.clone();   // where the walker ended this frame: a jump before the next is the game's own move
    if (this.syncAt) {
      const dx = playerPos.x - this.syncAt.x, dz = playerPos.z - this.syncAt.z;
      if (dx || dz) { this.rig.x += dx; this.rig.z += dz; this.dirty = true; }
    }
    const y = floorY + this.seatOffset;
    if (Math.abs(y - this.rig.y) > 1e-4) { this.rig.y = y; this.dirty = true; }
    if (turn) {   // turn the rig about the head, so the player turns in place
      const a = -turn * SNAP, c = Math.cos(a), s = Math.sin(a);
      const hx = playerPos.x, hz = playerPos.z, rx = this.rig.x - hx, rz = this.rig.z - hz;
      this.rig.x = hx + rx * c + rz * s; this.rig.z = hz - rx * s + rz * c;
      this.rig.yaw += a; this.dirty = true;
    }
    if (this.dirty && this.base) {
      // world = T(rig) R(yaw) local  ->  the offset space's origin is its inverse: R(-yaw) T(-rig)
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -this.rig.yaw);
      const p = new THREE.Vector3(-this.rig.x, -this.rig.y, -this.rig.z).applyQuaternion(q);
      this.renderer.xr.setReferenceSpace(this.base.getOffsetReferenceSpace(new XRRigidTransform({ x: p.x, y: p.y, z: p.z, w: 1 }, { x: q.x, y: q.y, z: q.z, w: q.w })));
      this.dirty = false;
    }
  }
  // a blink: the view goes dark (out_s), fn runs in the dark (a crouch, a step to a new spot), then it opens again (in_s).
  // In a headset the game never moves or turns the view while it can be seen (comfort): its crouches and moves are blinks
  blink(fn, out_s = 0.15, in_s = 0.25) {
    return new Promise((res) => {
      if (this.blinkQ) { try { fn(); } catch (e) { console.error('xr blink:', e); } res(); return; }   // one at a time
      this.blinkQ = { fn, res, out_s, in_s, phase: 0, t0: performance.now() };
    });
  }
  // a blink ended at once (a session ending or starting, a blink stuck past its time): its move made if not yet, its promise kept
  finishBlink() {
    const b = this.blinkQ; if (!b) return;
    this.blinkQ = null;
    if (b.phase === 0) { try { b.fn(); } catch (e) { console.error('xr blink:', e); } }
    b.res();
  }
  // the blink's darkness this frame (0..1), from the game's frame
  stepFade(dt) {
    // never dark for longer than a blink takes (XR startup repair, 2026-11-30): one that has run 3 s (frames missed, a tick that
    // failed between its halves) is finished and the view opened
    if (this.blinkQ && performance.now() - this.blinkQ.t0 > 3000) { this.finishBlink(); this.blinkStuck = (this.blinkStuck || 0) + 1; }
    const b = this.blinkQ;
    if (!b) { this.fade = Math.max(0, (this.fade || 0) - dt / 0.25); return this.fade; }
    if (b.phase === 0) {
      this.fade = Math.min(1, (this.fade || 0) + dt / b.out_s);
      if (this.fade >= 1) { b.phase = 1; try { b.fn(); } catch (e) { console.error('xr blink:', e); } }
    } else {
      this.fade = Math.max(0, this.fade - dt / b.in_s);
      if (this.fade <= 0) { this.blinkQ = null; b.res(); }
    }
    return this.fade;
  }
  // place the rig so the head stands at the player's position facing yaw (session start, a teleport)
  place(playerPos, floorY, yaw) {
    const hx = this.head.x - this.rig.x, hz = this.head.z - this.rig.z;   // the head's offset in the rig (world-rotated)
    const a = yaw - this.headYaw;   // turn the rig so the head faces yaw
    const c = Math.cos(a), s = Math.sin(a);
    const ox = hx * c + hz * s, oz = -hx * s + hz * c;
    this.rig.yaw += a; this.rig.x = playerPos.x - ox; this.rig.z = playerPos.z - oz; this.rig.y = floorY + this.seatOffset;
    this.syncAt = playerPos.clone();   // placed: the walker's move this frame is already in (else end() would add it again)
    this.dirty = true; this.placeN = (this.placeN || 0) + 1;   // (each placing counted: the small map starts again where the view is, XRDock)
  }
}

// ---------- comfort: the vignette and the dark when the head is in a wall ----------
export class XRComfort {
  constructor(scene) {
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uV: { value: 0 }, uB: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.BackSide,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP; uniform float uV, uB;
        void main(){ float c = dot(normalize(vP), vec3(0.0, 0.0, -1.0));
          float v = uV * smoothstep(0.92, 0.55, c);
          gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(max(v, uB), 0.0, 1.0)); }` });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 24, 16), this.mat);
    this.mesh.renderOrder = 1e6; this.mesh.frustumCulled = false; this.mesh.visible = false;
    scene.add(this.mesh); this.v = 0;
  }
  update(camera, moving, blocked, dt, on) {
    this.mesh.visible = on;
    if (!on) return;
    this.mesh.position.copy(camera.position); this.mesh.quaternion.copy(camera.quaternion);
    this.v += ((moving ? 0.85 : 0) - this.v) * (1 - Math.exp(-dt / 0.12));
    this.mat.uniforms.uV.value = this.v; this.mat.uniforms.uB.value = blocked;
  }
}

// ---------- text in the world ----------
const FONT = '"Noto Sans TC", "PingFang TC", sans-serif';
// closing punctuation never starts a line in Chinese type (kinsoku): it stays at the end of the line before, a little over
const CLOSE = new Set(Array.from('，。、：；！？」』）》〉…,.;:!?)'));
function wrap(ctx, text, maxW, cjk) {
  const out = []; let line = '';
  const tokens = cjk ? Array.from(text) : text.split(/(\s+)/);
  for (const t of tokens) {
    const tryL = line + t;
    if (ctx.measureText(tryL).width > maxW && line.trim() && !(cjk && CLOSE.has(t))) { out.push(line.trimEnd()); line = t.trimStart(); }
    else line = tryL;
  }
  if (line.trim()) out.push(line.trimEnd());
  return out;
}

// as wrap(), but each line with where it starts in the text: a line typed so far shows text.slice(start, shown)
function wrapAt(ctx, text, maxW, cjk) {
  const out = []; let line = '', start = 0, i = 0;
  const tokens = cjk ? Array.from(text) : text.split(/(\s+)/);
  for (const t of tokens) {
    const tryL = line + t;
    if (ctx.measureText(tryL).width > maxW && line.trim() && !(cjk && CLOSE.has(t))) {
      out.push({ text: line.trimEnd(), start });
      const lead = t.length - t.trimStart().length; line = t.trimStart(); start = i + lead;
    } else { if (!line) start = i + (t.length - t.trimStart().length); line = line ? tryL : t.trimStart(); }
    i += t.length;
  }
  if (line.trim()) out.push({ text: line.trimEnd(), start });
  return out;
}
// canvases by height (Quest performance pass, 2026-11-30; note_by: claude): a panel drawn on a canvas as tall as its tallest
// content uploaded the whole canvas every redraw (the text panel: 1280 x 1100, 5.6 MB, ~8 times a second while a line typed).
// Here a canvas and its texture per height step (128 px), made once and kept: a redraw uploads its own step, about the height
// it uses. The texture's window and the plane's scale crop it as before
class Buckets {
  constructor(W, maxH, step = 128) { this.W = W; this.maxH = maxH; this.step = step; this.m = new Map(); }
  get(h) {
    const Hb = Math.min(this.maxH, Math.max(this.step * 2, Math.ceil(h / this.step) * this.step));
    let b = this.m.get(Hb);
    if (!b) {
      const canvas = document.createElement('canvas'); canvas.width = this.W; canvas.height = Hb;
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      b = { H: Hb, canvas, ctx: canvas.getContext('2d'), tex }; this.m.set(Hb, b);
    }
    return b;
  }
  dispose() { for (const b of this.m.values()) b.tex.dispose(); this.m.clear(); }
}
// the lens's footing chips (textbox.js _srcHtml): how a record stands (k-*), then its sources in words
const CHIP = { backs: '#8cc59b', elsewhere: '#93b8de', gap: '#c2bcae', diverged: '#e6ad6c' };

// the text box's mirror (2026-11-26; whole lines, the record's card, the chips and the panel's height: VR presentation pass,
// 2026-11-29, note_by: claude): speaker, the line (Cantonese first, then English, as the box), the evidence lens's footing
// under it, the choices with the cursor. The whole line is laid out first (what is typed so far and what is still to come),
// so its type size is set once and holds while it types; the size steps down only for a line too long for the panel at
// full size (never cut short below 70 %). The panel is as tall as what it holds: a fixed canvas, the plane and its texture
// window cropped to the height used. Lens lines: A (the character says more) with a gold edge and the eye by the name,
// B (the record answers) on a paper card, as the desktop box. Typing redraws at most every 66 ms (each redraw is a texture
// upload); a change of anything else draws at once
export class XRPanel {
  constructor(scene, { width_m = 1.0, px = 1280, maxH = 1100 } = {}) {
    this.W = px; this.H = maxH; this.used = Math.round(px * 0.62);   // type sized for a Quest 2 at 1.3 m: zh ~1.8 deg, en ~1.5 deg
    this.mctx = document.createElement('canvas').getContext('2d');   // measuring only (the layout, before its height is known)
    this.buckets = new Buckets(this.W, this.H);
    const b0 = this.buckets.get(this.used); this.canvas = b0.canvas; this.ctx = b0.ctx; this.tex = b0.tex;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width_m, width_m * this.H / this.W), mat);
    this.mesh.renderOrder = 1e6 - 2; this.mesh.visible = false; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.width_m = width_m; this.sig = ''; this.target = new THREE.Vector3(); this.placed = false;
    this.drawn = 0; this.pending = null; this.layout = null; this.draws = 0;
  }
  get height_m() { return this.width_m * this.used / this.W; }
  // content: { name, zh, en, zhAll, enAll, lens: 'a'|'b'|null, chips: [{ text, kind }], choices: [text], sel, note, act, bar,
  // dots, image } or null to hide
  set(content) {
    const sig = content ? JSON.stringify(content) : '';
    if (sig === this.sig) return;
    this.sig = sig;
    if (!content) { this.mesh.visible = false; this.placed = false; this.rows = []; this.pending = null; this.content = null; return; }
    const shape = JSON.stringify({ ...content, zh: undefined, en: undefined });   // all but how far it has typed
    const now = performance.now();
    if (shape !== this.shape || now - this.drawn >= 100) { this.shape = shape; this._draw(content); }   // (typing: 10 redraws a second at most)
    else this.pending = content;
  }
  _lay(c, k, s) {
    const W = this.W, pad = 44, inner = W - 2 * pad, ops = [];
    const f = (w, px) => `${w} ${Math.round(px * s)}px ${FONT}`;
    let y = pad;
    if (k.name) { ops.push({ t: 'name', y }); y += 60 * s; }
    for (const [key, px, lh, cjk, gap] of [['zh', 52, 66, true, 8], ['en', 42, 54, false, 0]]) {
      const full = k[key + 'All'] || k[key]; if (!full) continue;
      c.font = f(400, px); const lines = wrapAt(c, full, inner, cjk);
      ops.push({ t: key, y, lines, lh: lh * s, font: f(400, px) }); y += lines.length * lh * s + gap * s;
    }
    if (k.chips?.length) {
      y += 14 * s; c.font = f(500, 30); let x = pad, row = 0; const items = [];
      for (const ch of k.chips) {
        const w = Math.min(inner, c.measureText(ch.text).width + 36 * s);
        if (x > pad && x + w > W - pad) { x = pad; row++; }
        items.push({ ...ch, x, row, w }); x += w + 12 * s;
      }
      ops.push({ t: 'chips', y, items, rh: 50 * s, font: f(500, 30) }); y += (row + 1) * 50 * s + 4 * s;
    }
    if (k.choices?.length) {
      y += 10 * s; const rows = [];
      for (const t of k.choices) { rows.push([y - 6 * s, y + 50 * s, t]); y += 58 * s; }
      ops.push({ t: 'choices', rows, font: f(400, 42) });
    }
    if (k.bar != null) { y += 14 * s; ops.push({ t: 'bar', y }); y += 54 * s; }
    // a real button (the controls card's Continue, 2026-11-30): pointed at with a controller's ray or a hand's, and the trigger
    // or a pinch takes it (hit() says button: true); the game, not the text box, acts on it
    if (k.button) { y += 18 * s; ops.push({ t: 'button', y, h: 92 * s, w: Math.min(W - 2 * pad, 460 * s), font: f(600, 42) }); y += 92 * s + 16 * s; }
    if (k.note) { ops.push({ t: 'note', font: f(400, 32) }); y += 50 * s; }
    return { ops, h: Math.ceil(y + pad), s };
  }
  _draw(k) {
    this.pending = null; this.drawn = performance.now(); this.draws++; this.content = k;
    this.drop = k.act ? 0.02 : k.image ? 0.5 : 0.32;   // a step done by hand: at eye level; under a picture: lower, the picture above it
    const W = this.W, pad = 44, B = k.lens === 'b';
    let L = null;
    for (const s of [1, 0.94, 0.88, 0.82, 0.76, 0.7]) { L = this._lay(this.mctx, k, s); if (L.h <= this.H) break; }
    // a long choice list that still does not fit (Quest r3, 2026-11-30): the choices are what must show; the chips go first,
    // then the English, then the line itself (it has been read while it typed), never a choice cut off the bottom
    if (L.h > this.H && k.choices?.length) {
      for (const drop of [{ chips: [] }, { chips: [], en: '', enAll: '' }, { chips: [], en: '', enAll: '', zh: '', zhAll: '' }]) {
        const k2 = { ...k, ...drop }; L = this._lay(this.mctx, k2, 0.7); if (L.h <= this.H) { k = k2; break; }
      }
    }
    const h = Math.min(this.H, L.h); this.used = h; this.layout = { scale: L.s, h: L.h, clipped: L.h > this.H };
    const bk = this.buckets.get(h), c = bk.ctx;   // the canvas of this height's step (Buckets)
    this.canvas = bk.canvas; this.ctx = c; this.tex = bk.tex; if (this.mesh.material.map !== bk.tex) this.mesh.material.map = bk.tex;
    c.clearRect(0, 0, W, bk.H);
    c.fillStyle = B ? 'rgba(236, 227, 204, 0.97)' : 'rgba(18, 20, 18, 0.86)';
    c.strokeStyle = B ? 'rgba(150, 132, 94, 0.9)' : k.lens === 'a' ? 'rgba(233, 201, 122, 0.95)' : 'rgba(240, 236, 224, 0.35)';
    c.lineWidth = k.lens ? 6 : 3;
    c.beginPath(); c.roundRect(4, 4, W - 8, h - 8, 26); c.fill(); c.stroke();
    c.textBaseline = 'top'; c.textAlign = 'left';
    const ink = { name: B ? '#6b5a33' : '#e9d9a6', zh: B ? '#2a251d' : '#f4f1e8', en: B ? '#3d362b' : '#d8d4c8' };
    this.rows = []; this.btn = null;
    for (const op of L.ops) {
      if (op.t === 'name') {
        c.font = `500 ${Math.round(40 * L.s)}px ${FONT}`; c.fillStyle = ink.name; c.fillText(k.name, pad, op.y);
        if (k.lens === 'a') { const x = pad + c.measureText(k.name).width + 30 * L.s, yy = op.y + 22 * L.s; eye(c, x, yy, 16 * L.s, ink.name); }
      } else if (op.t === 'zh' || op.t === 'en') {
        // the line typed so far: `.tb-shown` is a prefix of the whole line (UTF-16), and each laid-out line knows where it starts
        const full = k[op.t + 'All'] || k[op.t] || '', shown = (k[op.t] || '').length;
        c.font = op.font; c.fillStyle = ink[op.t];
        op.lines.forEach((ln, i) => { const end = Math.min(ln.start + ln.text.length, shown); if (end > ln.start) c.fillText(full.slice(ln.start, end), pad, op.y + i * op.lh); });
      } else if (op.t === 'chips') {
        c.font = op.font; c.textBaseline = 'middle';
        for (const it of op.items) {
          const y = op.y + it.row * op.rh, col = CHIP[it.kind];
          c.beginPath(); c.roundRect(it.x, y, it.w, op.rh - 10 * L.s, 20 * L.s);
          if (col) { c.fillStyle = col; c.globalAlpha = B ? 0.55 : 0.32; c.fill(); c.globalAlpha = 1; }
          else { c.strokeStyle = B ? 'rgba(90,78,52,0.6)' : 'rgba(240,236,224,0.45)'; c.lineWidth = 2; c.stroke(); }
          c.fillStyle = B ? '#2f2a20' : '#eee9dc'; c.fillText(it.text, it.x + 18 * L.s, y + (op.rh - 10 * L.s) / 2, it.w - 30 * L.s);
        }
        c.textBaseline = 'top';
      } else if (op.t === 'choices') {
        c.font = op.font;
        op.rows.forEach(([y0, y1, t], i) => {
          const on = i === k.sel; this.rows.push([y0, y1]);
          if (on) { c.fillStyle = B ? 'rgba(120, 96, 40, 0.18)' : 'rgba(233, 217, 166, 0.18)'; c.fillRect(pad - 14, y0, W - 2 * pad + 28, y1 - y0); }
          c.fillStyle = on ? (B ? '#4a3a12' : '#f7e7b0') : (B ? '#4d4535' : '#c9c5b9'); c.fillText(`${on ? '▸ ' : '   '}${t}`, pad, y0 + 6 * L.s, W - 2 * pad);
        });
      } else if (op.t === 'bar') {   // a step done by hand: the hold's bar and a dot per step (the act prompt's)
        const bw = W - 2 * pad, y = op.y;
        c.fillStyle = 'rgba(240,236,224,0.18)'; c.fillRect(pad, y, bw, 14);
        c.fillStyle = '#e9d9a6'; c.fillRect(pad, y, bw * Math.max(0, Math.min(1, k.bar)), 14);
        (k.dots || []).forEach((d, i) => { c.beginPath(); c.arc(pad + 12 + i * 34, y + 44, 9, 0, 7); c.fillStyle = d ? '#e9d9a6' : 'rgba(240,236,224,0.3)'; c.fill(); });
      } else if (op.t === 'button') {
        const x0 = (W - op.w) / 2, on = !!k.buttonOn; this.btn = [x0, op.y, x0 + op.w, op.y + op.h];
        c.fillStyle = on ? '#f3dc8e' : '#e9d9a6'; c.beginPath(); c.roundRect(x0, op.y, op.w, op.h, 22); c.fill();
        if (on) { c.strokeStyle = '#fff6d8'; c.lineWidth = 5; c.stroke(); }
        c.fillStyle = '#1d1a12'; c.font = op.font; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(k.button, W / 2, op.y + op.h / 2, op.w - 30); c.textAlign = 'left'; c.textBaseline = 'top';
      } else if (op.t === 'note') {
        c.font = op.font; c.fillStyle = B ? 'rgba(60,52,36,0.7)' : 'rgba(230,226,214,0.6)'; c.textAlign = 'right'; c.textBaseline = 'bottom';
        c.fillText(k.note, W - pad, h - pad + 8); c.textAlign = 'left'; c.textBaseline = 'top';
      }
    }
    const rb = h / bk.H;   // the texture's window: the used top of its step's canvas; the plane: the used part of the panel's full height
    this.tex.repeat.set(1, rb); this.tex.offset.set(0, 1 - rb); this.tex.needsUpdate = true;
    this.mesh.scale.set(1, h / this.H, 1); this.mesh.visible = true;
  }
  // where a ray meets the panel: { point, row } (row: the choice under it, or -1), or null
  hit(ray) {
    if (!ray || !this.mesh.visible) return null;
    const rc = new THREE.Raycaster(ray.o, ray.d, 0, 5); const h = rc.intersectObject(this.mesh, false)[0];
    if (!h?.uv) return null;
    const y = (1 - h.uv.y) * this.used, x = h.uv.x * this.W; const row = (this.rows || []).findIndex(([a, b]) => y >= a && y <= b);
    const B = this.btn, button = !!B && x >= B[0] - 10 && x <= B[2] + 10 && y >= B[1] - 10 && y <= B[3] + 10;   // (a little slack round it)
    return { point: h.point, row, button };
  }
  // lazily in front of the view: 1.3 m out, 0.3 m below the eye; it moves only when the view has turned well away (35 deg)
  // or the head has moved 0.6 m, then glides there. Never head-locked
  update(camera, dt, at = null) {
    if (this.pending && performance.now() - this.drawn >= 100) this._draw(this.pending);   // the typing, at ~10 redraws a second
    if (!this.mesh.visible) return;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
    const want = at ? at.clone() : camera.position.clone().addScaledVector(fwd, 1.3).add(new THREE.Vector3(0, -(this.drop ?? 0.32), 0));
    if (!this.placed) { this.target.copy(want); this.mesh.position.copy(want); this.placed = true; }
    const toP = this.target.clone().sub(camera.position); toP.y = 0;
    const off = toP.lengthSq() > 1e-4 ? fwd.angleTo(toP.normalize()) : 0;
    if (at || off > THREE.MathUtils.degToRad(35) || this.target.distanceTo(want) > 0.6) this.target.copy(want);
    this.mesh.position.lerp(this.target, 1 - Math.exp(-dt / 0.25));
    this.mesh.lookAt(camera.position.x, this.mesh.position.y, camera.position.z);   // upright, facing the player
  }
}
// the lens's eye (the desktop's tab mark): an almond with its pupil
function eye(c, x, y, r, col) {
  c.save(); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = Math.max(2, r * 0.18);
  c.beginPath(); c.moveTo(x - r, y); c.quadraticCurveTo(x, y - r * 0.95, x + r, y); c.quadraticCurveTo(x, y + r * 0.95, x - r, y); c.stroke();
  c.beginPath(); c.arc(x, y, r * 0.36, 0, 7); c.fill(); c.restore();
}

// a small label at a point (the prompt: "Talk · nurse"), facing the eye, its size held with distance. eye (2026-11-29): 1 =
// this person has a record not found yet (the desktop prompt's eye), 2 = the same with the lens on (the eye open, gold)
export class XRLabel {
  constructor(scene) {
    this.canvas = document.createElement('canvas'); this.canvas.width = 640; this.canvas.height = 96;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.06), mat);
    this.mesh.renderOrder = 1e6 - 1; this.mesh.visible = false; this.mesh.frustumCulled = false;
    scene.add(this.mesh); this.text = null;
  }
  set(text, at, camera, eyeMark = 0) {
    if (!text || !at) { this.mesh.visible = false; return; }
    const sig = text + '|' + eyeMark;
    if (sig !== this.text) {
      this.text = sig; const c = this.ctx; c.clearRect(0, 0, 640, 96);
      c.font = `500 40px ${FONT}`; const tw = c.measureText(text).width, ew = eyeMark ? 52 : 0, w = Math.min(620, tw + 56 + ew);
      c.fillStyle = 'rgba(18,20,18,0.8)'; c.beginPath(); c.roundRect((640 - w) / 2, 10, w, 76, 38); c.fill();
      c.fillStyle = '#f4f1e8'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 320 - ew / 2, 50, 620 - 56 - ew);
      if (eyeMark) eye(c, 320 + Math.min(tw, 620 - 56 - ew) / 2 + 30, 50, 15, eyeMark === 2 ? '#f2cf6a' : 'rgba(240,236,224,0.75)');
      this.tex.needsUpdate = true;
    }
    this.mesh.visible = true; this.mesh.position.copy(at);
    const d = camera.position.distanceTo(at); this.mesh.scale.setScalar(THREE.MathUtils.clamp(d / 1.6, 0.6, 2.2));
    this.mesh.quaternion.copy(camera.quaternion);
  }
}

// the text box's DOM, read for the panel: what is typed so far and the whole line (zhAll / enAll, for the layout), the name
// only while its tab shows (a line with no tab kept the last speaker's name: the crowd), the lens's kind and footing
// chips (textbox.js _srcHtml), the picture over the box (textbox.js _setImage), the choices
export function readTextBox(tb) {
  if (!tb?.isOpen) return null;
  const $ = (s) => tb.el.querySelector(s);
  const t = (s) => ($(s)?.textContent || '').trim();
  const all = (s) => ($(s + ' .tb-shown')?.textContent || '') + ($(s + ' .tb-rest')?.textContent || '');
  const choices = [...tb.el.querySelectorAll('.tb-choice-text')].map((d) => d.textContent.trim());
  const tab = $('.tb-name');
  const name = tab && !tab.hidden ? [t('.tb-name-en'), t('.tb-name-zh')].filter(Boolean).join('  ') : '';
  const lens = tb.el.classList.contains('is-lens-b') ? 'b' : tb.el.classList.contains('is-lens-a') ? 'a' : null;
  const chips = lens ? [...tb.el.querySelectorAll('.tb-src .tb-chip')].map((c) => ({ text: c.textContent.trim(), kind: ([...c.classList].find((x) => x.startsWith('k-')) || '').slice(2) })).filter((c) => c.text) : [];
  const fig = $('.tb-image'), img = fig && !fig.hidden ? fig.querySelector('img') : null;
  const image = img?.getAttribute('src') ? { src: img.src, caption: (fig.querySelector('figcaption')?.textContent || '').trim(), large: fig.classList.contains('large') } : null;
  const zhOn = !$('.tb-zh')?.hidden, enOn = !$('.tb-en')?.hidden;
  return { name, zh: zhOn ? $('.tb-zh .tb-shown')?.textContent || '' : '', en: enOn ? $('.tb-en .tb-shown')?.textContent || '' : '',
    zhAll: zhOn ? all('.tb-zh') : '', enAll: enOn ? all('.tb-en') : '', lens, chips, image, choices, sel: choices.length ? tb.sel : -1,
    note: choices.length ? 'point or either stick: choose · trigger: say it' : tb.state === 'done' ? 'trigger ▸' : '' };
}

// the step prompt of something done by hand (plantact.js ActPrompt: the planting, the crate), for the panel; null if none.
// Its "E" becomes the trigger (the trigger sends Space, which the acts take as E)
export function readActPrompt(root) {
  const el = root.querySelector('.act'); if (!el || el.hidden) return null;
  const t = (s) => (el.querySelector(s)?.textContent || '').trim();
  const hold = el.classList.contains('hold');
  const bar = parseFloat(el.querySelector('.act-bar i')?.style.width || '0') / 100 || 0;
  const dots = [...el.querySelectorAll('.act-dots i')].map((d) => d.classList.contains('done'));
  return { act: true, name: t('.act-tier'), en: t('.act-label'), bar: hold ? bar : null, dots, note: hold ? 'hold the trigger' : 'trigger' };
}

// ---------- pictures, overheard lines and the name card, in the headset (VR presentation pass, 2026-11-29; note_by: claude) ----------
// Each is a canvas on a plane (as XRPanel), drawn when what it shows changes, with the height it uses cropped as the panel's.
// What they show is read from the page's own elements (the text box's picture, the overheard captions, the arrival card),
// so the words and the pictures are the desktop's, never a second copy.
function lazyPlace(o, camera, dt, dist, up, turnDeg = 35, moveM = 0.6) {   // XRPanel's placement: in front, never head-locked
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0;
  if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
  const want = camera.position.clone().addScaledVector(fwd, dist).add(new THREE.Vector3(0, up, 0));
  if (!o.placed) { o.target.copy(want); o.mesh.position.copy(want); o.placed = true; }
  const toP = o.target.clone().sub(camera.position); toP.y = 0;
  const off = toP.lengthSq() > 1e-4 ? fwd.angleTo(toP.normalize()) : 0;
  if (off > THREE.MathUtils.degToRad(turnDeg) || o.target.distanceTo(want) > moveM) o.target.copy(want);
  o.mesh.position.lerp(o.target, 1 - Math.exp(-dt / 0.25));
  o.mesh.lookAt(camera.position.x, o.mesh.position.y, camera.position.z);
}
class CanvasPlane {
  constructor(scene, W, H, width_m, order) {
    this.W = W; this.H = H; this.width_m = width_m; this.used = H;
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d');
    this.bk = { H, canvas: this.canvas, ctx: this.ctx };   // the canvas drawn on now (a subclass may use Buckets: XRPicture)
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width_m, width_m * H / W), this.mat);
    this.mesh.renderOrder = order; this.mesh.visible = false; this.mesh.frustumCulled = false;
    scene.add(this.mesh); this.target = new THREE.Vector3(); this.placed = false; this.sig = ''; this.draws = 0;
  }
  crop(h, k = 1) {   // the canvas's top h pixels on the plane; k: the plane's size (1 = width_m wide)
    this.used = h; const r = h / this.H, rb = h / this.bk.H;
    this.tex.repeat.set(1, rb); this.tex.offset.set(0, 1 - rb); this.tex.needsUpdate = true; this.draws++;
    this.mesh.scale.set(k, r * k, 1);
  }
  get height_m() { return this.mesh.scale.y * this.width_m * this.H / this.W; }
}

// the text box's picture (a manifest still under a read's line, a gallery plaque's photograph "large"): over the panel, as
// the desktop shows it over the box (75 % of the view there; here about 1 m wide at 1.6 m, ~34 deg), with its caption. The
// picture is the page's own file (the same URL the box's <img> loaded); shown once it is decoded
export class XRPicture extends CanvasPlane {
  constructor(scene) { super(scene, 1600, 1400, 1.0, 1e6 - 3); this.src = null; }
  set(pic) {
    const sig = pic ? `${pic.src}|${pic.caption}|${pic.large}` : '';
    if (sig === this.sig) return; this.sig = sig;
    if (!pic) { this.src = null; this.mesh.visible = false; this.placed = false; return; }
    this.src = pic.src; this.mesh.visible = false;
    const im = new Image(); im.decoding = 'async'; im.src = pic.src;
    im.decode().then(() => { if (this.src === pic.src) this._draw(im, pic); }).catch(() => { /* not loaded: nothing shown, as the box */ });
  }
  _draw(im, pic) {
    const W = this.W, pad = 28, capPx = 40;
    let c = this.ctx; c.font = `400 ${capPx}px ${FONT}`;   // (measuring on any canvas; the drawing on the step that fits, below)
    const cap = pic.caption ? wrap(c, pic.caption, W - 2 * pad, /[㐀-鿿]/.test(pic.caption) && !/[a-z]{3}/i.test(pic.caption)).slice(0, 3) : [];
    const capH = cap.length ? cap.length * (capPx + 10) + 16 : 0;
    const maxW = W - 2 * pad, maxH = 1100 - capH;   // a tall picture: no taller than ~0.69 m
    const k = Math.min(maxW / im.naturalWidth, maxH / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
    const total = Math.ceil(h + capH + 2 * pad);
    this.buckets ||= new Buckets(W, this.H);
    const bk = this.buckets.get(total); this.bk = bk; this.canvas = bk.canvas; this.ctx = c = bk.ctx;
    if (this.tex !== bk.tex) { this.tex = bk.tex; this.mat.map = bk.tex; }
    c.clearRect(0, 0, W, bk.H); c.font = `400 ${capPx}px ${FONT}`;
    c.fillStyle = 'rgba(14, 15, 14, 0.92)'; c.beginPath(); c.roundRect(4, 4, W - 8, total - 8, 22); c.fill();
    c.drawImage(im, (W - w) / 2, pad, w, h);
    c.fillStyle = 'rgba(235, 230, 218, 0.85)'; c.textBaseline = 'top'; c.textAlign = 'center';
    cap.forEach((l, i) => c.fillText(l, W / 2, pad + h + 14 + i * (capPx + 10)));
    c.textAlign = 'left';
    this.crop(total, pic.large ? 1.05 : 0.85); this.mesh.visible = true;
    this.shown = { w: im.naturalWidth, h: im.naturalHeight, caption: cap.join(' ') };
  }
  update(camera, dt) { if (this.mesh.visible) lazyPlace(this, camera, dt, 1.6, 0.14); }
}

// an overheard line (overheard.js: the bench, the crowd, a guide's standing line): a caption over the speaker's head while
// they are in view (as the desktop's anchored caption, fading with distance), else low in front of the view with the
// speaker's name (the desktop's strip). With the evidence lens on, its tier and SL-ids under it (the desktop's .oh-tier)
export class XRCaption extends CanvasPlane {
  constructor(scene) { super(scene, 760, 560, 0.53, 1e6 - 3); this.k = 0; this.mode = null; }   // (narrow: short lines, larger type)
  // item: { name, zh, en, tier } or null; out: fading out (the line's end)
  set(item, out = false) {
    this.want = !!item && !out;
    if (!item) return;
    const sig = JSON.stringify(item); if (sig === this.sig) return; this.sig = sig;
    const c = this.ctx, W = this.W, pad = 30; let y = pad;
    c.clearRect(0, 0, W, this.H); c.textBaseline = 'top';
    const lines = [];
    if (item.name) { c.font = `500 32px ${FONT}`; lines.push(['name', item.name, `500 32px ${FONT}`, '#e9d9a6', 44]); }
    if (item.zh) { c.font = `400 44px ${FONT}`; for (const l of wrap(c, item.zh, W - 2 * pad, true)) lines.push(['zh', l, `400 44px ${FONT}`, '#f6f2e8', 56]); }
    if (item.en) { c.font = `400 36px ${FONT}`; for (const l of wrap(c, item.en, W - 2 * pad, false)) lines.push(['en', l, `400 36px ${FONT}`, '#ddd8cb', 46]); }
    if (item.tier) { c.font = `400 26px ${FONT}`; for (const l of wrap(c, item.tier, W - 2 * pad, false)) lines.push(['tier', l, `400 26px ${FONT}`, '#e7c977', 36]); }
    const total = Math.min(this.H, Math.ceil(pad * 2 + lines.reduce((a, l) => a + l[4], 0)));
    c.fillStyle = 'rgba(16, 18, 16, 0.78)'; c.beginPath(); c.roundRect(4, 4, W - 8, total - 8, 24); c.fill();
    for (const [, t, f, col, lh] of lines) { if (y + lh > this.H - pad) break; c.font = f; c.fillStyle = col; c.fillText(t, pad, y); y += lh; }
    this.crop(total); this.text = lines.map((l) => l[1]).join(' ');
  }
  // at: the speaker's head (world) when shown over it, else null (the strip); fade: the desktop's distance fade (0.3-0.92)
  update(camera, dt, at = null, fade = 1) {
    this.k += ((this.want ? 1 : 0) - this.k) * (1 - Math.exp(-dt / 0.12));
    this.mesh.visible = this.k > 0.02;
    if (!this.mesh.visible) { this.placed = false; this.mode = null; return; }
    const mode = at ? 'over' : 'strip';
    if (mode !== this.mode) { this.placed = false; this.mode = mode; }
    if (at) {
      // over the Talk label (head + ~0.42 m); held at about 1.3 deg a Chinese character, as the panel's ~1.8 at 1.3 m
      const p = at.clone().add(new THREE.Vector3(0, 0.5, 0)), d = camera.position.distanceTo(p);
      const s = THREE.MathUtils.clamp(d * 0.75, 0.8, 5), r = this.used / this.H;
      this.mesh.position.copy(p).add(new THREE.Vector3(0, s * r * this.width_m * this.H / this.W / 2, 0));   // its foot just over the head
      this.mesh.scale.set(s, s * r, 1); this.mesh.quaternion.copy(camera.quaternion);
      this.mat.opacity = this.k * fade;
    } else {
      this.mesh.scale.set(1.2, 1.2 * this.used / this.H, 1); this.mat.opacity = this.k;
      lazyPlace(this, camera, dt, 1.4, -0.58);
    }
  }
  hide() { this.want = false; this.k = 0; this.mesh.visible = false; this.placed = false; this.sig = ''; }
}
// an Overheard's line as it stands on the page (overheard.js): its words, the speaker's name, the lens's tier line; null when
// none is up or it is held (paused: the notebook or the lens); out: fading at its end
export function readOverheard(ov) {
  const el = ov?.el; if (!el || el.hidden || el.classList.contains('paused')) return null;
  const t = (s) => (el.querySelector(s)?.textContent || '').trim();
  const name = t('.oh-name') || ov.stripName || '';
  return { item: { name, zh: el.querySelector('.oh-zh')?.hidden ? '' : t('.oh-zh'), en: el.querySelector('.oh-en')?.hidden ? '' : t('.oh-en'), tier: ov.lens ? t('.oh-tier') : '' },
    out: el.classList.contains('out') };
}

// the scene's name card (test_scene arrival: the place, its Chinese, the date in both languages; the present's card):
// large, at eye level 2 m out, fading as the page's
export class XRCard extends CanvasPlane {
  constructor(scene) { super(scene, 1400, 520, 1.6, 1e6 - 3); this.k = 0; }
  set(card) {
    this.want = !!card && !card.out;
    if (!card) return;
    const sig = JSON.stringify({ ...card, out: 0 }); if (sig === this.sig) return; this.sig = sig;
    const c = this.ctx, W = this.W; let y = 40;
    c.clearRect(0, 0, W, this.H); c.textAlign = 'center'; c.textBaseline = 'top';
    const rows = [];
    if (card.title) rows.push([card.title, `500 76px ${FONT}`, '#f6f2e8', 96]);
    if (card.zh) rows.push([card.zh, `400 54px ${FONT}`, '#ece6d6', 72]);
    if (card.sub) rows.push(['—', `300 30px ${FONT}`, 'rgba(240,236,224,0.5)', 44], [card.sub, `400 38px ${FONT}`, '#e1dccf', 54]);
    if (card.note) rows.push([card.note, `400 30px ${FONT}`, 'rgba(230,226,214,0.7)', 44]);
    const total = Math.min(this.H, 80 + rows.reduce((a, r) => a + r[3], 0));
    const g = c.createRadialGradient(W / 2, total / 2, 40, W / 2, total / 2, W / 2);
    g.addColorStop(0, 'rgba(10,11,10,0.72)'); g.addColorStop(1, 'rgba(10,11,10,0)'); c.fillStyle = g; c.fillRect(0, 0, W, total);
    for (const [t, f, col, lh] of rows) { c.font = f; c.fillStyle = col; c.fillText(t, W / 2, y, W - 80); y += lh; }
    c.textAlign = 'left'; this.crop(total); this.text = rows.map((r) => r[0]).join(' ');
  }
  update(camera, dt) {
    this.k += ((this.want ? 1 : 0) - this.k) * (1 - Math.exp(-dt / 0.3));
    this.mat.opacity = this.k; this.mesh.visible = this.k > 0.02;
    if (!this.mesh.visible) { this.placed = false; return; }
    lazyPlace(this, camera, dt, 2.0, 0.05, 40, 0.8);
  }
  hide() { this.want = false; this.k = 0; this.mesh.visible = false; this.placed = false; this.sig = ''; }
}
export function readArrival(el) {
  if (!el || el.hidden) return null;
  const t = (s) => (el.querySelector(s)?.textContent || '').trim();
  const sub = [...el.querySelectorAll('.arrival-sub, .arrival-sub span')].length
    ? ([...el.querySelectorAll('.arrival-sub span')].map((x) => x.textContent.trim()).filter(Boolean).join('  ') || t('.arrival-sub')) : '';
  return { title: t('.arrival-title'), zh: t('.arrival-zh'), sub, note: t('.arrival-note'), out: el.classList.contains('out') };
}

// where a line points (the game's look-away turns: "there, under the name board") without turning the view: a soft
// glowing mark at the point for a few seconds, and the panel's note says which way if it is out of view
export class XRLook {
  constructor(scene) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    r.addColorStop(0, 'rgba(255,244,210,0.95)'); r.addColorStop(0.35, 'rgba(255,236,180,0.45)'); r.addColorStop(1, 'rgba(255,236,180,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    this.sprite.renderOrder = 1e6 - 3; this.sprite.visible = false; this.sprite.frustumCulled = false;
    scene.add(this.sprite); this.t = 0;
  }
  show(p, dur = 3.5) { this.sprite.position.copy(p); this.t = dur; this.sprite.visible = true; }
  // the way to turn, or '' if in view / none: for the panel's note
  update(camera, dt) {
    if (this.t <= 0) { this.sprite.visible = false; return ''; }
    this.t -= dt;
    const d = camera.position.distanceTo(this.sprite.position);
    const s = Math.max(0.12, d * 0.05) * (1 + 0.12 * Math.sin(this.t * 5)); this.sprite.scale.set(s, s, 1);
    this.sprite.material.opacity = Math.min(1, this.t / 0.6);
    const v = this.sprite.position.clone().sub(camera.position).applyQuaternion(camera.quaternion.clone().invert());
    if (v.z < 0 && Math.abs(v.x) < -v.z * 0.8) return '';
    return v.x < 0 ? '◂ look left' : 'look right ▸';
  }
}

// ---------- the hands: the Quest's own controller models, a pointing ray, vibration ----------
// The controllers are drawn where they are (three's XRControllerModelFactory: the WebXR input profile's model, fetched from
// its public CDN the first time; nothing of it is in the site). The ray comes from the hand whose trigger was pulled last
// (right to begin with): what it points at gets the prompt, and in a talk it picks a choice on the panel.
export class XRHands {
  constructor(renderer, scene) {
    this.renderer = renderer; this.hand = 'right'; this.slots = [];
    const factory = new XRControllerModelFactory();
    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i), ctl = renderer.xr.getController(i);
      try { grip.add(factory.createControllerModel(grip)); } catch (e) { console.warn('xr controller model:', e); }
      scene.add(grip); scene.add(ctl);
      const slot = { i, grip, ctl, handedness: null, source: null };
      ctl.addEventListener('connected', (e) => { slot.handedness = e.data?.handedness || null; slot.source = e.data || null; });
      ctl.addEventListener('disconnected', () => { slot.handedness = null; slot.source = null; });
      ctl.addEventListener('selectstart', () => { if (slot.handedness) this.hand = slot.handedness; });
      this.slots.push(slot);
    }
    // the ray: a thin beam fading out along its length, and a dot where it meets something
    const c = document.createElement('canvas'); c.width = 4; c.height = 64;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, 'rgba(255,244,214,0)'); gr.addColorStop(1, 'rgba(255,244,214,0.85)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
    const geo = new THREE.CylinderGeometry(0.0016, 0.0035, 1, 6, 1, true).translate(0, 0.5, 0).rotateX(-Math.PI / 2);   // along -Z, length 1
    this.beam = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.beam.renderOrder = 1e6 - 4; this.beam.frustumCulled = false; this.beam.visible = false;
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, opacity: 0.9, depthTest: false, fog: false, toneMapped: false }));
    this.dot.renderOrder = 1e6 - 4; this.dot.visible = false;
    scene.add(this.beam); scene.add(this.dot);
    this.ray = null; this.lastPulse = 0;
  }
  _slot(hand) { return this.slots.find((s) => s.handedness === hand) || null; }
  // this frame's ray from the pointing hand (world): { o, d } or null when that hand is not tracked
  update(on) {
    const s = this._slot(this.hand) || this._slot(this.hand === 'right' ? 'left' : 'right');
    if (!on || !s || !s.source) { this.ray = null; this.beam.visible = this.dot.visible = false; return null; }
    s.ctl.updateMatrixWorld(true);
    const o = new THREE.Vector3().setFromMatrixPosition(s.ctl.matrixWorld);
    const d = new THREE.Vector3(0, 0, -1).transformDirection(s.ctl.matrixWorld);
    this.ray = { o, d, hand: s.handedness };
    return this.ray;
  }
  // draw the beam to `end` (a world point it meets) or 2 m out, with the dot at the end when it meets something
  draw(end) {
    if (!this.ray) return;
    const { o, d } = this.ray, len = end ? Math.max(0.05, o.distanceTo(end)) : 2.0;
    this.beam.position.copy(o); this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), d); this.beam.scale.set(1, 1, len);
    this.beam.visible = true;
    this.dot.visible = !!end; if (end) this.dot.position.copy(end);
  }
  // a short vibration: hand 'right' | 'left' | 'both' | 'aim' (the pointing hand); intensity 0-1; ms
  pulse(hand, intensity, ms) {
    const hands = hand === 'both' ? ['left', 'right'] : [hand === 'aim' ? this.hand : hand];
    for (const h of hands) {
      const gp = this._slot(h)?.source?.gamepad; if (!gp) continue;
      try {
        const a = gp.hapticActuators?.[0];
        if (a?.pulse) a.pulse(intensity, ms);
        else gp.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
      } catch (e) { /* no haptics here */ }
    }
  }
}

// buttons -> the keys the game reads. Quest Touch (xr-standard): 0 trigger, 1 grip, 3 stick press, 4 A/X, 5 B/Y
export const XR_KEYS = {
  r0: { code: 'Space', key: ' ' },       // right trigger: talk, read, open, next line, say the choice; held: the planting's hold
  r4: { code: 'Space', key: ' ' },       // A: the same
  r5: { code: 'Escape', key: 'Escape' }, // B: leave a talk, skip a film
  l0: { code: 'Space', key: ' ' },       // left trigger: the same as the right (left-handed play); the ray then comes from the left
  l4: { code: 'KeyL', key: 'l' },        // X: the evidence lens
  l1: { action: 'run' },                 // a grip held: run (2026-11-27, the author: "not clear what the controls are to run"). No key:
  r1: { action: 'run' },                 // the game reads XRMode.holding('run') (XR repair 2026-11-29; was a synthetic Shift)
  l3: { code: 'KeyF', key: 'f' },        // the left stick pressed: where to go (the desktop's F: the step said again, its marks shown; 2026-11-29)
};
// the buttons behind each held action: run while either grip is down; the act key (the planting's hold) while any confirm is
export const XR_HOLD = { run: ['l1', 'r1'], confirm: ['l0', 'r0', 'r4'] };
export const XR_CONFIRM = 'Space';   // the confirm key: sent after the frame has found what the ray points at (test_scene tick)
// the controls card: up when a session starts; Continue (pointed at, then the trigger or a pinch) or Y puts it away, and the
// notebook's Controls page keeps it (2026-11-30: a real button, for hands; the small map by the view, not the wrist)
export const XR_HELP = { name: 'Controls', sel: -1, button: 'Continue', note: 'Or press Y. The notebook keeps this card.', choices: [
  'Left stick: walk  ·  hold a grip: run',
  'Right stick: turn left or right',
  'Trigger or A: talk, read, next line',
  'Near someone: just press. Further: point at them',
  'Choices: point at one, or either stick up/down',
  'B: leave a talk  ·  X: the evidence lens',
  'Y: the notebook: what to do, your notes, the map',
  'The small map, low on the left: point at it, pull the trigger: the full map',
  'Press the left stick: where to go',
  'Press the right stick: walk, or point and jump',
  'Hands: a pinch is the trigger. Pinch with nothing pointed at: jump there',
  'Hands: the buttons by the small map: notebook, lens, back',
] };
// (Quest r5, 2026-12-01; note_by: claude; the author: a hands-only player could not follow the Y-based instructions) the
// controls for hands: every one by a pinch, the small map's Menu for the controls and the films before the notebook is earned
export const XR_HELP_HANDS = { name: 'Controls (hands)', sel: -1, button: 'Continue', note: 'Pinch Continue. The small map\'s Menu keeps this card.', choices: [
  'Pinch (thumb and finger): talk, read, next line, choose',
  'Point at someone and pinch to talk to them',
  'Pinch the ground, hold, let go: jump there',
  'The small map, low on the left: look at it, point, pinch',
  '  Menu (or Notebook): these controls, the films, your notes',
  '  Lens: the evidence lens  ·  Back: leave a talk',
  'A film: pinch Skip under it',
] };
// (e.xr marks a controller's key, so the page doesn't read its shiftKey, which is always false, as Shift let go)
export function sendKey(type, k) { const e = new KeyboardEvent(type, { code: k.code, key: k.key, bubbles: true }); e.xr = true; dispatchEvent(e); }

// leaves thinned for the headset: each leaf card (a connected piece of the index) kept 1 in n, the kept ones grown about
// their centre so the crown keeps its cover (grow^2 / keep = 1); bark keeps its larger triangles (the boughs), losing the finest
// twigs, and only from barkFrom_m above the tree's foot up (lower down, holes in the trunk showed the ground through it). The crowns' alpha blending becomes alpha to coverage (MSAA), which a mobile GPU draws far faster than sorted blending
export function thinHeroTree(mesh, { leafKeep = 4, leafGrow = Math.sqrt(leafKeep), barkKeep = 0.35, barkFrom_m = 2.5 } = {}) {   // (grow: the kept cards cover what the n did)
  const g = mesh.geometry, idx = g.index, pos = g.attributes.position;
  if (!idx || !pos) return null;
  const mat = [].concat(mesh.material)[0];
  const leaf = /Leaf/i.test(mat?.name || '') || mat?.transparent;
  const n = idx.count / 3, I = idx.array;
  const before = n;
  if (leaf) {
    // union-find over the vertices of each triangle
    const parent = new Int32Array(pos.count); for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    for (let t = 0; t < n; t++) { const a = find(I[3 * t]), b = find(I[3 * t + 1]), c = find(I[3 * t + 2]); parent[b] = a; parent[c] = a; }
    const compOf = new Map(); let k = 0;
    const keepT = [];
    for (let t = 0; t < n; t++) {
      const r = find(I[3 * t]); let c = compOf.get(r); if (c === undefined) { c = k++; compOf.set(r, c); }
      if (c % leafKeep === 0) keepT.push(t);
    }
    // grow each kept component about its centre (its vertices only, once each)
    const sum = new Map(), seen = new Uint8Array(pos.count);
    for (const t of keepT) for (let j = 0; j < 3; j++) { const v = I[3 * t + j]; if (seen[v]) continue; seen[v] = 1;
      const r = find(v); const s = sum.get(r) || [0, 0, 0, 0]; s[0] += pos.getX(v); s[1] += pos.getY(v); s[2] += pos.getZ(v); s[3]++; sum.set(r, s); }
    seen.fill(0);
    for (const t of keepT) for (let j = 0; j < 3; j++) { const v = I[3 * t + j]; if (seen[v]) continue; seen[v] = 1;
      const s = sum.get(find(v)), cx = s[0] / s[3], cy = s[1] / s[3], cz = s[2] / s[3];
      pos.setXYZ(v, cx + (pos.getX(v) - cx) * leafGrow, cy + (pos.getY(v) - cy) * leafGrow, cz + (pos.getZ(v) - cz) * leafGrow); }
    pos.needsUpdate = true;
    const out = new (I.constructor)(keepT.length * 3);
    keepT.forEach((t, i) => { out[3 * i] = I[3 * t]; out[3 * i + 1] = I[3 * t + 1]; out[3 * i + 2] = I[3 * t + 2]; });
    g.setIndex(new THREE.BufferAttribute(out, 1));
    for (const m of [].concat(mesh.material)) { m.transparent = false; m.depthWrite = true; m.alphaTest = Math.max(m.alphaTest || 0, 0.4); m.alphaToCoverage = true; m.needsUpdate = true; }
  } else {
    const area = new Float32Array(n), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let t = 0; t < n; t++) {
      A.fromBufferAttribute(pos, I[3 * t]); B.fromBufferAttribute(pos, I[3 * t + 1]); C.fromBufferAttribute(pos, I[3 * t + 2]);
      area[t] = B.sub(A).cross(C.sub(A)).length();
    }
    const sorted = Float32Array.from(area).sort(); const cut = sorted[Math.floor((1 - barkKeep) * (n - 1))];
    g.computeBoundingBox(); const low = g.boundingBox.min.y + barkFrom_m;   // the mesh's own frame: y is up (glTF)
    const keep = [];
    for (let t = 0; t < n; t++) {
      if (area[t] >= cut) { keep.push(t); continue; }
      const cy = (pos.getY(I[3 * t]) + pos.getY(I[3 * t + 1]) + pos.getY(I[3 * t + 2])) / 3;
      if (cy < low) keep.push(t);
    }
    const out = new (I.constructor)(keep.length * 3);
    keep.forEach((t, i) => { out[3 * i] = I[3 * t]; out[3 * i + 1] = I[3 * t + 1]; out[3 * i + 2] = I[3 * t + 2]; });
    g.setIndex(new THREE.BufferAttribute(out, 1));
  }
  return { name: mesh.name, leaf, before, after: g.index.count / 3 };
}

// ---------- the headset's own, lighter drawing (2026-11-27, the first headset run: "choppy, screen flickers as if it is too
// heavy ... unplayable") ----------
// An emulated session drew ~1,000 draw calls and 3.4 M triangles a frame, every baked surface through the desktop's full
// per-pixel shader (passing clouds, the GGX reflections, puddles, the gravel's parallax, the people's shadows), and the people
// (219 meshes, all physical materials, never culled) twice, once more for the sun's shadow map. A Quest 2 draws a fraction of
// that. In a session: each baked surface keeps only its texture and its baked light (the lightmap's log decode); the
// terrain its texture; the sun's shadow map is off; people out of sight or far away are not drawn (XRCull). Leaving VR
// puts every material back.
export function xrLite(root, renderer) {
  const swaps = [], counts = { lightmap: 0, terrain: 0, kept: 0 };
  const lite = (m) => {
    if (!m?.isMeshBasicMaterial || !m.onBeforeCompile) return null;
    const key = typeof m.customProgramCacheKey === 'function' ? String(m.customProgramCacheKey()) : '';
    const lm = m.lightMap && key.match(/^lmlog(-?[\d.e+-]+),(-?[\d.e+-]+),/);
    const d = m.defines || {};
    if (lm) {
      const A = (+lm[1]).toFixed(4), B = (+lm[2]).toFixed(4);
      const nm = new THREE.MeshBasicMaterial({ name: m.name + ' (xr)', map: m.map, lightMap: m.lightMap, color: m.color.clone(),   // (the scene's surface_lift, 2026-12-10)
        alphaTest: m.alphaTest, side: m.side, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite });
      nm.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('reflectedLight.indirectDiffuse += lightMapTexel.rgb * lightMapIntensity * RECIPROCAL_PI;',
          `reflectedLight.indirectDiffuse += exp2(lightMapTexel.rgb * ${A} + ${B});`);
      };
      nm.customProgramCacheKey = () => `xrlm${A},${B}`;
      counts.lightmap++; return nm;
    }
    if (!m.lightMap && ('GRAIN' in d || 'LIFT' in d || 'GLITTER' in d)) {
      counts.terrain++;
      return new THREE.MeshBasicMaterial({ name: m.name + ' (xr)', map: m.map, color: m.color.clone(), side: m.side });
    }
    return null;
  };
  const cache = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    const was = o.material, arr = [].concat(was);
    let any = false;
    const out = arr.map((m) => {
      if (!cache.has(m)) cache.set(m, lite(m));
      const n = cache.get(m); if (n) any = true; return n || m;
    });
    if (any) { swaps.push([o, was]); o.material = Array.isArray(was) ? out : out[0]; } else counts.kept++;
  });
  const shadowWas = renderer.shadowMap.enabled;
  renderer.shadowMap.enabled = false;
  const recompile = () => root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (m) m.needsUpdate = true; });
  recompile();
  return {
    counts,
    replaced: () => [...cache.entries()].filter(([, n]) => n).map(([m]) => m),   // (r27) the desktop materials it replaced, for the page's release of what only they used
    restore() {
      for (const [o, was] of swaps) o.material = was;
      for (const n of cache.values()) n?.dispose();
      renderer.shadowMap.enabled = shadowWas; recompile();
    },
  };
}

// ---------- the headset's static surfaces drawn in fewer calls (Quest rendering pass, 2026-11-30; note_by: claude) ----------
// After xrLite every baked surface is a plain MeshBasicMaterial: its texture, its lightmap and the lightmap's decode. A glTF
// mesh's primitives are each their own three.js Mesh, one draw call per eye each, and the shell's 48 primitives carried 21
// looks (they differed in roughness and metalness, which the headset's drawing does not use). Here, for the scene file's
// listed meshes only (xr_merge.meshes: static building surfaces; never doors, people, items or anything the game shows, hides
// or changes on its own), primitives whose headset materials draw identically, compared on everything that reaches the
// pixel (the images, their UV channels and transforms, wrapping and filtering, the lightmap and its decode, colour, opacity,
// alpha test, sides, depth, blending, the shader's own key), and that lie in the same cell of a cell_m grid (so culling still
// has room-sized pieces), are joined into one mesh: the same triangles, UVs (both channels) and normals in the root's frame.
// The originals stay in the scene, their names, visibility and places unchanged, on a layer no camera draws (layer 7, as
// XRCull's), so whatever reads them still finds them; ?xrmerge=0 leaves it out.
const texKey = (t) => (t ? [t.source?.uuid ?? t.uuid, t.channel, t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.rotation, t.center.x, t.center.y,
  t.wrapS, t.wrapT, t.flipY, t.colorSpace, t.magFilter, t.minFilter, t.anisotropy].join(',') : '-');
export function xrMaterialKey(m) {
  if (!m?.isMeshBasicMaterial || !m.visible) return null;
  return [m.type, texKey(m.map), texKey(m.lightMap), m.lightMapIntensity, texKey(m.alphaMap), texKey(m.aoMap), m.color.getHexString(), m.opacity, m.transparent,
    m.alphaTest, m.side, m.depthWrite, m.depthTest, m.blending, m.vertexColors, m.fog, m.toneMapped, m.wireframe,
    typeof m.customProgramCacheKey === 'function' ? String(m.customProgramCacheKey()) : '', m.onBeforeCompile ? String(m.onBeforeCompile).length : 0].join('|');
}
const SAFE_ATTRS = new Set(['position', 'normal', 'tangent', 'uv', 'uv1', 'uv2', 'uv3', 'color', 'sway']);   // (r35) carried by a merge as they are (sway: per vertex)
export function xrMerge(root, { meshes = [], cell_m = 12, owner_local = false, pattern_key = false, exclude = null } = {}) {
  const listed = (n) => meshes.some((p) => (p.endsWith('*') ? n.startsWith(p.slice(0, -1)) : n === p));
  // (r35, 2026-12-09; note_by: claude) pattern_key: pieces of DIFFERENT owners that one pattern names (pf_herotree_*: one node per
  // hero plant) join by material and cell across owners, not only within each owner. exclude: names the game shows or hides by
  // state, or the meshes themselves (a state's cut box reaches them); a piece under any of them is never joined (its own
  // visibility or cut must keep working)
  const keyOf = (n) => (pattern_key ? meshes.find((p) => (p.endsWith('*') ? n.startsWith(p.slice(0, -1)) : n === p)) || n : n);
  const excluded = (o) => { if (!exclude) return false; for (let p = o; p && p !== root; p = p.parent) if (exclude.has(p) || exclude.has(p.name)) return true; return false; };
  // (r30) owner-local: the owner is the mesh's nearest listed ANCESTOR, never the mesh itself (a pattern such as es_* also
  // names each bake group's own primitives, es_<cluster>_<n>)
  const ownerOf = (o) => { for (let p = owner_local ? o.parent : o; p && p !== root; p = p.parent) if (listed(p.name || '')) return p; return null; };
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), groups = new Map(), skipped = {};
  const skip = (why) => { skipped[why] = (skipped[why] || 0) + 1; };
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh) return;
    const own = ownerOf(o); if (!own) return;
    // Explicit owner-local batches follow one movable/state-controlled parent. Never batch nested dynamic parts or glass.
    if (owner_local && (o.parent !== own || o.userData.xrMergedInto || o.layers.mask !== 1)) return skip('owner-local boundary');
    if (owner_local && (o.material?.transparent || o.material?.opacity !== 1)) return skip('transparent or faded');
    if (!o.visible) return skip('hidden');
    if (excluded(o)) return skip('state-controlled');
    if (pattern_key && (o.material?.transparent || o.material?.opacity !== 1)) return skip('transparent or faded');   // (their draw order would change)
    if (pattern_key) for (let p = o.parent; p && p !== root; p = p.parent) if (!p.visible) return skip('hidden');   // (a joined piece is added under the root, outside its owner's visibility)
    if (Array.isArray(o.material)) return skip('material array');
    const g = o.geometry, mk = xrMaterialKey(o.material);
    if (!mk) return skip('not a plain headset material');
    if (g.groups?.length > 1 || Object.keys(g.morphAttributes || {}).length) return skip('groups or morphs');
    if (o.renderOrder || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return skip('own draw order or hook');
    // (r35) attributes in the mesh's own frame that a merge does not carry over (the impostor cards' impC centre, impQ size, impL*
    // card light; their shader reads them through modelMatrix): such a mesh joins only when its frame IS the batch's frame
    if (Object.keys(g.attributes).some((k) => !SAFE_ATTRS.has(k))) {
      const F = owner_local ? own.matrixWorld : root.matrixWorld, a = o.matrixWorld.elements, b = F.elements;
      for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 1e-6) return skip('own-frame attributes, own frame');
    }
    const attrs = Object.keys(g.attributes).sort().map((k) => `${k}:${g.attributes[k].itemSize}:${g.attributes[k].normalized ? 1 : 0}`).join(',');
    g.computeBoundingBox(); const c = g.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld);
    const cell = [Math.floor(c.x / cell_m), Math.floor(c.z / cell_m)].join(',');
    const key = [keyOf(own.name), mk, attrs, g.index ? 'i' : 'n', cell, o.castShadow, o.receiveShadow].join('#');
    if (!groups.has(key)) groups.set(key, { own, list: [] });
    groups.get(key).list.push(o);
  });
  let before = 0, after = 0, joined = 0; const made = [], originals = [];
  for (const { own, list } of groups.values()) {
    before += list.length;
    if (list.length < 2) { after += 1; continue; }
    const batchInv = owner_local ? own.matrixWorld.clone().invert() : inv;
    const geos = list.map((o) => { const gg = o.geometry.clone(); gg.applyMatrix4(new THREE.Matrix4().multiplyMatrices(batchInv, o.matrixWorld)); return gg; });
    let mg = null; try { mg = mergeGeometries(geos, false); } catch (e) { mg = null; }
    geos.forEach((gg) => gg.dispose());
    if (!mg) { after += list.length; skip('merge refused'); continue; }
    const m = new THREE.Mesh(mg, list[0].material);
    m.name = `${own.name}~xr${made.length}`; m.userData.xrMerged = list.map((o) => o.name);
    m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.matrixAutoUpdate = false;
    // (r30) the largest joined piece's bounding radius: XRCull.props keeps culling a batch of small pieces by distance
    m.userData.xrPieceR = Math.max(...list.map((o) => { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); return o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis(); }));
    (owner_local ? own : root).add(m); m.updateMatrixWorld(true); made.push(m);
    for (const o of list) { originals.push([o, o.layers.mask]); o.layers.set(7); o.userData.xrMergedInto = m.name; }
    after += 1; joined += list.length;
  }
  const size = (m) => { m.geometry.computeBoundingBox(); const v = m.geometry.boundingBox.getSize(new THREE.Vector3()); return +Math.max(v.x, v.y, v.z).toFixed(1); };
  return { before, after, joined, made: made.length, groups: groups.size, skipped, sizes_m: made.map(size),
    restore() { for (const m of made) { m.removeFromParent(); m.geometry.dispose(); } for (const [o, mask] of originals) { o.layers.mask = mask; delete o.userData.xrMergedInto; } } };
}

// the people the headset doesn't draw: behind the head (outside a wide cone) or far away. Layer 7 is one no camera sees;
// the group's own .visible (the game's "is this person here") is never touched. keep(f) = always drawn (the speaker)
export class XRCull {
  constructor() { this.v = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.hidden = 0; }
  // occluded(g): true for a person the game found behind walls (test_scene's collision rays); never one that is kept
  update(camera, groups, keep, far_m = 24, cos = Math.cos(THREE.MathUtils.degToRad(72)), occluded = null) {
    this.fwd.set(0, 0, -1).applyQuaternion(camera.quaternion); this.fwd.y = 0; this.fwd.normalize();
    let hidden = 0;
    for (const g of groups) {
      this.v.setFromMatrixPosition(g.matrixWorld).sub(camera.position); this.v.y = 0;
      const d = this.v.length();
      const show = keep(g) || d < 2.5 || (d < far_m && this.v.dot(this.fwd) > cos * d && !occluded?.(g));
      const want = show ? 0 : 7;
      if (g.userData.xrLayer !== want) { g.userData.xrLayer = want; g.traverse((o) => o.layers.set(want)); }
      if (!show) hidden++;
    }
    this.hidden = hidden;
  }
  restore(groups) { for (const g of groups) { if (g.userData.xrLayer) g.traverse((o) => o.layers.set(0)); g.userData.xrLayer = 0; }
    for (const p of this.small || []) if (p.o.layers.mask !== 1) p.o.layers.set(0);
    for (const o of this.animals || []) if (o.layers.mask !== 1) { o.layers.set(0); o.userData.xrLayer = 0; } }
  // the small animals (wildlife.js: the insects, the butterfly, the snails and eggs; 2026-11-29, the present in the headset:
  // ~125 of its ~440 meshes, each drawn twice, once an eye, wherever they were): a piece more than far_m away (flat
  // distance), or behind the head beyond 3 m, is not drawn. They move, so where each one is is read again at each check
  // (every 4th frame). The birds are kept (few, and seen overhead and far). Only the layer changes; the wildlife's own
  // .visible and its sounds are untouched
  updateAnimals(camera, group, far_m = 14) {
    if (!group || (this.an = (this.an || 0) + 1) & 3) return;
    if (!this.animals || this.animalsN !== group.children.length) {   // (re)listed when the group's population changes
      this.animals = []; this.animalsN = group.children.length;
      group.traverse((o) => { if ((o.isMesh || o.isPoints) && !/bird/i.test(o.name + ' ' + (o.parent?.name || ''))) this.animals.push(o); });
    }
    this.fwd.set(0, 0, -1).applyQuaternion(camera.quaternion); this.fwd.y = 0; this.fwd.normalize();
    let hid = 0;
    for (const o of this.animals) {
      this.v.setFromMatrixPosition(o.matrixWorld).sub(camera.position); this.v.y = 0;
      const d = this.v.length(), show = d < 3 || (d < far_m && this.v.dot(this.fwd) > -0.3 * d);
      const want = show ? 0 : 7;
      if (o.userData.xrLayer !== want) { o.userData.xrLayer = want; o.layers.set(want); }
      if (!show) hid++;
    }
    this.animalsHidden = hid;
  }
  // the scene's small pieces (2026-11-27, the present in the headset: ~1,000 draws, most of them props, uprights and
  // paving pieces a metre or so across): a mesh whose bounding sphere is under max_r is drawn only within far_m, and
  // not behind the head (beyond 3 m). Only the layer changes (what is drawn); the collision is the game's own and stays
  props(root, max_r = 0.75) {
    this.small = []; const s = new THREE.Sphere();
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry) return;
      if (o.userData.xrMergedInto) return;   // an original the merge drew another way (xrMerge): never shown again by distance
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      s.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
      // (r30) a merge batch whose every piece was small is culled as its pieces were, by its sphere's near side (r: never
      // hidden while any piece of it could have been shown). As for the pieces themselves, the centre is read once, here
      if (o.userData.xrPieceR != null) { if (o.userData.xrPieceR < max_r) this.small.push({ o, c: s.center.clone(), r: s.radius }); return; }
      if (s.radius < max_r) this.small.push({ o, c: s.center.clone(), r: 0 });
    });
    this.pn = 0; return this.small.length;
  }
  updateProps(camera, far_m = 18) {
    if (!this.small?.length || (this.pn++ & 3)) return;   // every 4th frame: they are still, and pop-in is at 18 m
    this.fwd.set(0, 0, -1).applyQuaternion(camera.quaternion); this.fwd.y = 0; this.fwd.normalize();
    let hid = 0;
    for (const p of this.small) {
      this.v.copy(p.c).sub(camera.position); this.v.y = 0;
      const d = this.v.length(), r = p.r, show = d < 3 + r || (d - r < far_m && this.v.dot(this.fwd) > -0.3 * d - r);
      const want = show ? 0 : 7;
      if (p.o.userData.xrLayer !== want) { p.o.userData.xrLayer = want; p.o.layers.set(want); }
      if (!show) hid++;
    }
    this.propsHidden = hid;
  }
}

// a small readout under the view (frames a second, draw calls, the last button seen, the last error): for the first
// headset runs, so a run can be reported in numbers. ?xrstats=0 hides it
export class XRStats {
  constructor(scene) {
    this.c = document.createElement('canvas'); this.c.width = 512; this.c.height = 96;
    this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.30, 0.056), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 1e6; this.mesh.visible = false; this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.n = 0; this.t = 0; this.fps = 0; this.err = '';
  }
  frame(camera, dt, info, extra) {   // (its own clock: the game's dt is capped at 50 ms, which would hide a slow frame rate)
    const now = performance.now(); this.t0 ??= now; this.n++; this.t = (now - this.t0) / 1000;
    if (this.t >= 0.5) {
      this.fps = this.n / this.t; this.n = 0; this.t0 = now;
      const g = this.c.getContext('2d'); g.clearRect(0, 0, 512, 96);
      g.fillStyle = 'rgba(10,12,10,0.6)'; g.fillRect(0, 0, 512, 96);
      g.font = '500 34px system-ui, sans-serif'; g.fillStyle = this.fps < 45 ? '#ffb38a' : '#d8f0c8';
      g.fillText(`${Math.round(this.fps)} fps · ${info.calls} draws · ${extra}`, 14, 40);
      g.font = '400 26px system-ui, sans-serif'; g.fillStyle = this.err ? '#ff9a8a' : '#cfd6cf';
      g.fillText(this.err ? 'error: ' + this.err.slice(0, 44) : 'no errors', 14, 80);
      this.tex.needsUpdate = true;
    }
    const f = new THREE.Vector3(-0.30, -0.44, -0.85).applyQuaternion(camera.quaternion);   // low left, clear of the text panel
    this.mesh.position.copy(camera.position).add(f); this.mesh.quaternion.copy(camera.quaternion); this.mesh.visible = true;
  }
  hide() { this.mesh.visible = false; }
}

// ---------- where to go, in the headset (2026-11-29, the author: "use the new directions and keymap and guide and see how
// to best integrate into our vr 1982 scene"; note_by: claude) ----------
// On a screen the guide pass says the step large at the bottom (guidecue.js CueLine), keeps "Next: ..." at the top left
// (missions.js GuideHud), turns a heading strip at the top and draws the key map at the bottom right: all page elements,
// none of them seen in a headset. Here instead:
// - XRObjective: the step said large on a small panel a little below the eye line, lazily in front of the view (never
//   head-locked), for as long as the desktop's line stays (cues.line.show_s); under it, when the goal is out of view,
//   which way to turn and the metres left (the strip's job, in words). The marks in the world are the desktop's own
//   (guidecue.js CueWorld: real quads, drawn into the headset's frame)
// - XRWrist: the key map on the left hand. Raise the hand and look at it (as at a watch): the small map, heading up as
//   on the screen, with the way to the goal in its colour, and under it the step and this place's count. Away from the
//   eye it is not drawn (nothing to read, nothing to pay for)
export class XRObjective {
  constructor(scene, { width_m = 0.78, px = 1024 } = {}) {
    this.W = px; this.H = Math.round(px * 0.27);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.W; this.canvas.height = this.H;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width_m, width_m * this.H / this.W), this.mat);
    this.mesh.renderOrder = 1e6 - 2; this.mesh.visible = false; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.sig = ''; this.k = 0; this.want = false; this.target = new THREE.Vector3(); this.placed = false;
  }
  // content: { en, sub, ink } or null (fades out)
  set(content) {
    this.want = !!content;
    if (!content) return;
    const sig = JSON.stringify(content); if (sig === this.sig) return; this.sig = sig;
    const c = this.ctx, W = this.W, H = this.H, pad = 34;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(18, 20, 18, 0.82)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 30); c.fill();
    c.fillStyle = content.ink || '#f2a3c8'; c.fillRect(pad - 12, 26, 8, H - 52);   // the goal's colour, as the word on the desktop line
    c.textBaseline = 'middle'; c.fillStyle = '#f4f1e8';
    let size = 52; c.font = `500 ${size}px ${FONT}`;
    while (c.measureText(content.en).width > W - 2 * pad - 10 && size > 34) { size -= 2; c.font = `500 ${size}px ${FONT}`; }
    const lines = wrap(c, content.en, W - 2 * pad - 10, false).slice(0, 2), y0 = content.sub ? (lines.length > 1 ? 72 : 96) : (lines.length > 1 ? 104 : H / 2);
    lines.forEach((l, i) => c.fillText(l, pad + 10, y0 + i * (size + 10)));
    if (content.sub) { c.font = `400 38px ${FONT}`; c.fillStyle = content.ink || '#f2a3c8'; c.fillText(content.sub, pad + 10, H - 56); }
    this.tex.needsUpdate = true;
  }
  update(camera, dt) {
    this.k += ((this.want ? 1 : 0) - this.k) * (1 - Math.exp(-dt / 0.18));
    this.mat.opacity = this.k; this.mesh.visible = this.k > 0.02;
    if (!this.mesh.visible) { if (!this.want) this.placed = false; return; }
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
    const want = camera.position.clone().addScaledVector(fwd, 1.5).add(new THREE.Vector3(0, -0.2, 0));   // a little below the eye line, clear of a far goal's pointer on the horizon (the talk panel's place: the two never show together)
    if (!this.placed) { this.target.copy(want); this.mesh.position.copy(want); this.placed = true; }
    const toP = this.target.clone().sub(camera.position); toP.y = 0;
    const off = toP.lengthSq() > 1e-4 ? fwd.angleTo(toP.normalize()) : 0;
    if (off > THREE.MathUtils.degToRad(30) || this.target.distanceTo(want) > 0.5) this.target.copy(want);
    this.mesh.position.lerp(this.target, 1 - Math.exp(-dt / 0.3));
    this.mesh.lookAt(camera.position.x, this.mesh.position.y, camera.position.z);
  }
  hide() { this.want = false; this.k = 0; this.mesh.visible = false; this.placed = false; }
}

export class XRWrist {
  constructor(renderer, scene, { size_m = 0.17, px = 512 } = {}) {
    this.renderer = renderer; this.W = px; this.H = Math.round(px * 1.45);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.W; this.canvas.height = this.H;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(size_m, size_m * this.H / this.W), this.mat);
    this.mesh.renderOrder = 1e6 - 1; this.mesh.visible = false; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.k = 0; this.next = 0; this.hand = new THREE.Vector3(); this.looking = false;
  }
  // the left hand's grip (xr.js XRHands slots), or null when it is not tracked
  _grip(hands) { const s = hands?.slots?.find((x) => x.handedness === 'left'); return s && s.source ? s.grip : null; }
  // each frame: shown while the left hand is up in front of the face and looked at. info: { map: the key map's small
  // canvas (keymap.js cv), place, line, count: 'n of N', ink }
  update(camera, dt, hands, info) {
    const g = this._grip(hands);
    let look = false;
    if (g) {
      g.updateMatrixWorld(true); this.hand.setFromMatrixPosition(g.matrixWorld);
      const to = this.hand.clone().sub(camera.position), d = to.length();
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      // within reach in front of the face, not hanging at the side, and looked at (within ~40 deg of the view's centre to
      // appear, ~50 to stay: a glance at a watch is low in the view)
      look = d > 0.12 && d < 0.7 && this.hand.y > camera.position.y - 0.62 && fwd.angleTo(to) < (this.looking ? 0.87 : 0.7);
    }
    this.looking = look;
    this.k += ((look ? 1 : 0) - this.k) * (1 - Math.exp(-dt / 0.12));
    this.mat.opacity = this.k; this.mesh.visible = this.k > 0.02 && !!g;
    if (!this.mesh.visible) return false;
    // above the back of the hand, turned to the eye
    this.mesh.position.copy(this.hand).add(new THREE.Vector3(0, 0.075, 0));
    this.mesh.lookAt(camera.position);
    const now = performance.now();
    if (now >= this.next) { this.next = now + 200; this._draw(info || {}); }   // five times a second is enough for a map at the wrist
    return true;
  }
  _draw(info) {
    const c = this.ctx, W = this.W, H = this.H;
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(18, 20, 18, 0.95)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 34); c.fill();
    const m = info.map;
    if (m && m.width) {   // the key map's own small canvas, scaled to the panel: its disc, heading up, the way in the goal's colour
      const s = W - 24, r = Math.min(m.width, m.height);
      try { c.drawImage(m, (m.width - r) / 2, (m.height - r) / 2, r, r, (W - s) / 2, 12, s, s); } catch (e) { /* not ready */ }
    } else { c.font = `400 30px ${FONT}`; c.fillStyle = 'rgba(240,236,224,0.6)'; c.textAlign = 'center'; c.fillText('no map here', W / 2, 200); c.textAlign = 'left'; }
    let y = W - 4; c.textBaseline = 'top';
    if (info.place) { c.font = `500 30px ${FONT}`; c.fillStyle = '#e9d9a6'; c.fillText(info.place, 30, y); y += 42; }
    if (info.line) {
      c.font = `500 32px ${FONT}`; c.fillStyle = info.ink || '#f2a3c8';
      for (const l of wrap(c, info.line, W - 60, false).slice(0, 2)) { c.fillText(l, 30, y); y += 40; }
    }
    if (info.count) { c.font = `400 28px ${FONT}`; c.fillStyle = 'rgba(240,236,224,0.75)'; c.fillText(info.count, 30, Math.min(y + 4, H - 44)); }
    this.tex.needsUpdate = true;
  }
  hide() { this.k = 0; this.mesh.visible = false; this.looking = false; }
}

// ---------- the small map by the view, and the hand's buttons (2026-11-30, the author: "persistent floating keymap";
// replaces the map on the left wrist, which covered the controller and its Y button; note_by: claude) ----------
// A small panel low on one side of the view: the key map's disc (the small map's own canvas), the step's line under it, and a
// row of buttons that a controller's ray or a hand's ray takes with the trigger or a pinch: the map itself (the notebook's
// full Map page), Notebook, Lens, Back. It goes with the player (its anchor follows the head's position past move_m) and turns
// with them only past turn_deg held for turn_hold_s, so turning to read it (it sits yaw_deg off the facing) never moves it,
// and small head movements never drag it. The numbers are XR_DOCK's, and ?xrdock=dist,yaw,drop,width to try others.
// Its canvas is drawn only when the small map has redrawn or the words changed, at most redraw_hz times a second.
// FOCUS (Quest r3, 2026-11-30; note_by: claude; the author: "the map still opens when I intend to talk to a person"): its
// buttons take a trigger or a pinch only when meant: the ray on a BUTTON (never its blank parts, the map's frame, the line)
// for focus_s, with the head turned to it (the panel within focus_deg of where the head looks: reading it is a look down to
// the left; facing a person it is ~40 deg off). Only a focused button is lit and ends the ray; otherwise the trigger goes to
// the world (a person, a jump). Hit-tested where it is drawn this frame (update first) and against the buttons drawn for its
// current mode (a change of mode is drawn at once, not at the next redraw)
export const XR_DOCK = { dist_m: 0.62, yaw_deg: -30, drop_m: 0.34, width_m: 0.21, turn_deg: 45, turn_hold_s: 0.5, move_m: 0.12, ease_s: 0.35, near_m: 0.5, far_m: 0.8, redraw_hz: 5, focus_s: 0.15, focus_deg: 25 };
export class XRDock {
  constructor(scene, cfg = {}) {
    this.cfg = { ...XR_DOCK, ...cfg };
    this.W = 512; this.H = 700;
    this.canvas = document.createElement('canvas'); this.canvas.width = this.W; this.canvas.height = this.H;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.cfg.width_m, this.cfg.width_m * this.H / this.W),
      new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
    this.mesh.renderOrder = 1e6 - 3; this.mesh.visible = false; this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.anchor = null; this.yaw = 0; this.offT = 0; this.sig = ''; this.next = 0; this.draws = 0; this.mode = 'full'; this.hover = null; this.btns = [];
  }
  // mode: 'full' (the map and every button), 'talk' (only Lens and Back: the map is put away while someone talks), or null (hidden)
  update(camera, dt, mode, info = {}) {
    this.mode = mode;
    if (!mode) { this.mesh.visible = false; this.anchor = null; return; }
    // placed again (a jump, a blink, a game move: info.placeN changed): it starts again where the view is now, rather than
    // being left where the player was facing before (where it could stand in the way of what they point at next)
    if (info.placeN !== undefined && info.placeN !== this.placeN) { this.placeN = info.placeN; this.anchor = null; }
    const C = this.cfg, fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    this.eye = camera.position.clone(); this.fwd = fwd.clone();
    const headYaw = Math.atan2(-fwd.x, -fwd.z);
    if (!this.anchor) { this.anchor = camera.position.clone(); this.yaw = headYaw; this.offT = 0; }
    // the turn: only once the view has stayed turned well away for a moment (reading it is a turn of yaw_deg: inside turn_deg)
    // once it has started to come round it goes all the way (to within 4 deg), not only back inside turn_deg (2026-11-30: it
    // stopped up to 45 deg short, ~75 deg off the view, out of sight)
    const dy = Math.atan2(Math.sin(headYaw - this.yaw), Math.cos(headYaw - this.yaw));
    if (this.turning) { this.yaw += dy * (1 - Math.exp(-dt / C.ease_s)); if (Math.abs(dy) < THREE.MathUtils.degToRad(4)) this.turning = false; }
    else if (Math.abs(dy) > THREE.MathUtils.degToRad(C.turn_deg)) { this.offT += dt; if (this.offT > C.turn_hold_s) { this.turning = true; this.offT = 0; } }
    else this.offT = 0;
    // the place: with the player past move_m (walking, a jump), eased; the head's small movements leave it
    const head = camera.position, d = Math.hypot(head.x - this.anchor.x, head.z - this.anchor.z);
    if (d > C.move_m || Math.abs(head.y - this.anchor.y) > 0.25) this.anchor.lerp(head, 1 - Math.exp(-dt / C.ease_s));
    const a = this.yaw + THREE.MathUtils.degToRad(C.yaw_deg);
    this.mesh.position.set(this.anchor.x - Math.sin(a) * C.dist_m, this.anchor.y - C.drop_m, this.anchor.z - Math.cos(a) * C.dist_m);
    // never in among the hands nor left far behind (2026-11-30: a lagging anchor put it 0.36 m from the head, where the right
    // controller was, and it took a trigger meant for the nurse): kept near_m-far_m out (flat), drawn in quickly if not
    const fd = Math.hypot(this.mesh.position.x - head.x, this.mesh.position.z - head.z);
    if (fd < C.near_m || fd > C.far_m) {
      this.anchor.lerp(head, 1 - Math.exp(-dt / 0.08));
      this.mesh.position.set(this.anchor.x - Math.sin(a) * C.dist_m, this.anchor.y - C.drop_m, this.anchor.z - Math.cos(a) * C.dist_m);
    }
    this.mesh.lookAt(head);
    this.mesh.visible = true;
    const now = performance.now(), mapV = info.mapVersion ?? null;
    const sig = JSON.stringify([mode, info.place || '', info.line || '', info.count || '', info.lens ? 1 : 0, info.hasBook === false ? 0 : 1, this.hover]);
    if ((sig !== this.sig || mapV !== this.mapV) && (now >= this.next || mode !== this.drawnMode || this.hover !== this.drawnHover)) { this.sig = sig; this.mapV = mapV; this.next = now + 1000 / C.redraw_hz; this._draw(info); }
  }
  _draw(info) {
    const c = this.ctx, W = this.W, H = this.H, talk = this.mode === 'talk';
    this.draws++; this.drawnMode = this.mode; this.drawnHover = this.hover;   // (the buttons below are this mode's: hit() tests against them)
    c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(18, 20, 18, 0.9)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 30); c.fill();
    this.btns = [];
    const by = H - 132;
    if (!talk) {
      const m = info.map, s = W - 40;
      if (m && m.width) { const r = Math.min(m.width, m.height); try { c.drawImage(m, (m.width - r) / 2, (m.height - r) / 2, r, r, 20, 18, s, s); } catch (e) { /* not ready */ } }
      else { c.font = `400 30px ${FONT}`; c.fillStyle = 'rgba(240,236,224,0.6)'; c.textAlign = 'center'; c.fillText('no map here', W / 2, 220); c.textAlign = 'left'; }
      this.btns.push(['map', 20, 18, 20 + s, 18 + s]);
      if (this.hover === 'map') { c.strokeStyle = '#f3dc8e'; c.lineWidth = 6; c.beginPath(); c.roundRect(20, 18, s, s, 24); c.stroke(); }
      c.textBaseline = 'top'; let y = s + 26;
      const ln = info.line || info.place || '';
      if (ln) { c.font = `500 28px ${FONT}`; c.fillStyle = info.line ? (info.ink || '#f2a3c8') : '#e9d9a6'; c.fillText(ln, 26, y, W - 52); y += 36; }
      if (info.count) { c.font = `400 24px ${FONT}`; c.fillStyle = 'rgba(240,236,224,0.7)'; c.fillText(info.count, 26, Math.min(y, by - 30), W - 52); }
    }
    const row = talk ? [['lens', info.lens ? 'Lens on' : 'Lens'], ['back', 'Back']] : [['book', info.hasBook === false ? 'Menu' : 'Notebook'], ['lens', info.lens ? 'Lens on' : 'Lens'], ['back', 'Back']];   // (Menu before the notebook is earned: Quest r5)
    const gap = 12, bw = (W - 40 - gap * (row.length - 1)) / row.length;
    row.forEach(([id, lab], i) => {
      const x0 = 20 + i * (bw + gap), on = this.hover === id;
      c.fillStyle = on ? '#f3dc8e' : 'rgba(233, 217, 166, 0.88)'; c.beginPath(); c.roundRect(x0, by, bw, 104, 20); c.fill();
      c.fillStyle = '#1d1a12'; c.font = `600 ${lab.length > 7 ? 30 : 34}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(lab, x0 + bw / 2, by + 52, bw - 16); c.textAlign = 'left';
      this.btns.push([id, x0, by, x0 + bw, by + 104]);
    });
    this.tex.needsUpdate = true;
  }
  // where a ray meets it: { point, id: 'map' | 'book' | 'lens' | 'back' | null }, or null
  hit(ray) {
    if (!ray || !this.mesh.visible) return null;
    // only while it is in sight (within 65 deg of where the head looks): left behind while it comes round after a turn, it
    // never takes a trigger meant for what the player points at
    if (this.fwd && this.fwd.angleTo(this.mesh.position.clone().sub(this.eye)) > THREE.MathUtils.degToRad(65)) return null;
    this.mesh.updateMatrixWorld(true);
    const h = new THREE.Raycaster(ray.o, ray.d, 0, 3).intersectObject(this.mesh, false)[0];
    if (!h?.uv) return null;
    const x = h.uv.x * this.W, y = (1 - h.uv.y) * this.H, b = this.drawnMode === this.mode && this.btns.find(([, a, bb, cc, dd]) => x >= a && x <= cc && y >= bb && y <= dd);
    return { point: h.point, id: b ? b[0] : null };
  }
  // the button the next trigger / pinch takes, or null (FOCUS above): call after update(), every frame. The same button under the
  // ray for focus_s with the panel looked at; the ray's hand changing, the ray leaving it or the head turning away resets it
  focus(ray) {
    const C = this.cfg, h = this.mode ? this.hit(ray) : null;
    const looked = !!h && !!this.fwd && this.fwd.angleTo(this.mesh.position.clone().sub(this.eye)) <= THREE.MathUtils.degToRad(C.focus_deg);
    const key = h?.id && looked ? `${h.id}:${ray.hand || ''}` : null;
    const now = performance.now();   // (real time: the game's dt is capped, and focus must not take longer at a low frame rate)
    if (key !== this.fKey) { this.fKey = key; this.fT0 = now; }
    this.fT = key ? (now - this.fT0) / 1000 : 0;
    const on = key && this.fT >= C.focus_s ? { point: h.point, id: h.id } : null;
    this.state = { hit: h?.id ?? (h ? 'blank' : null), looked, held_s: +(this.fT || 0).toFixed(2), focused: on?.id || null };
    this.setHover(on?.id);
    return on;
  }
  setHover(id) { this.hover = id || null; }
  hide() { this.mesh.visible = false; this.anchor = null; }
}

// ---------- the films in the headset (2026-11-30, the author: "the next build needs to include the video cutscenes"; note_by:
// claude) ----------
// The game's films are page video (the memories, the entrance film, the map jump, the ending), which a headset does not show.
// Here whichever of the page's videos is playing is drawn on a screen in the world: placed once, 2.6 m ahead at eye height
// where the player faces as it starts (world-locked: it does not follow the head), 2.4 m wide at the film's own shape; the
// lines the page shows under it (a memory's, Cantonese over English) on a strip below. While a film is up the game draws only
// FILM_LAYER (this screen, its lines, the readout, the hands): the place is dark round the screen like a cinema, and the GPU is
// left to the film. The picture is sent to the GPU only when the video has moved on to a new frame (its own frame rate, not
// the headset's). The page's own film code is unchanged: B or the trigger skip it as Esc or Space do, its sound is its own.
export const FILM_LAYER = 6;
// THE PICTURE (Quest r3, 2026-11-30; note_by: claude; the author's entrance recording: a grey-blue empty view for the film's
// length, then the hall again). The screen's map was a plain THREE.Texture of the <video>: on WebGL2, r160 allocates a plain
// texture with texStorage2D(image.width, image.height), and a <video> the game makes has no width / height attributes (0 x 0:
// its videoWidth / videoHeight are another thing), so nothing was ever uploaded. A THREE.VideoTexture takes three's video path
// (texImage2D from the element, its own size; sRGB decoded in the shader). Its picture is renewed on a new decoded frame:
// requestVideoFrameCallback where the browser runs it (it may not while an immersive session holds the window's frames), and
// here whenever the film's time has moved on.
// THE SCREEN IS NEVER AN EMPTY CINEMA: while the film is loading, held, refused or failed, a card on the screen says so,
// with buttons a controller's ray or a hand's takes (hit / press): Skip always; Retry when it failed; Play when the browser
// would not start it. The page's film code decides what each does (status()).
// diag(): the media state, its own size, the texture's uploads, the screen's opacity, what the cameras draw: kept, not polled
export class XRFilm {
  constructor(scene, { width_m = 2.4, dist_m = 2.6 } = {}) {
    this.width_m = width_m; this.dist_m = dist_m;
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.mat);
    this.mesh.renderOrder = 1e6 + 2; this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.layers.enable(FILM_LAYER);
    scene.add(this.mesh);
    this.cap = new CanvasPlane(scene, 1400, 220, width_m, 1e6 + 3); this.cap.mesh.layers.enable(FILM_LAYER); this.capSig = '';
    this.card = new CanvasPlane(scene, 1200, 420, width_m * 0.62, 1e6 + 4); this.card.mesh.layers.enable(FILM_LAYER); this.cardSig = ''; this.btns = []; this.hover = null;
    this.video = null; this.tex = null; this.lastT = -1; this.uploads = 0; this.shown = 0; this.frames = 0; this.t0 = 0;
    this.log = { films: 0, pictured: 0, last: null };
  }
  // the page's film: a video that is playing or about to, or one held by the page with a status (failed, refused, held)
  static find(root) {
    let best = null;
    for (const v of root.querySelectorAll('video')) {
      if (!v.isConnected || v.ended) continue;
      if (!v.xrStatus && (v.error || (v.paused && !v.autoplay))) continue;
      if (!best || (v.videoWidth * v.videoHeight) > (best.videoWidth * best.videoHeight)) best = v;
    }
    return best;
  }
  // what the screen shows besides the picture: 'loading' | 'held' (the page waits: its words) | 'blocked' | 'failed' | null
  status(v) {
    const X = v.xrStatus;   // set by the page: { kind: 'failed' | 'blocked' | 'held', text?, retry?, play?, skip? }
    if (X?.kind) return X.kind;
    if (v.error) return 'failed';
    if (this.stalled) return 'stalled';
    if ((v.readyState < 2 || !this.frames) && performance.now() - this.t0 > 400) return 'loading';   // (not for a blink of a fast start)
    return null;
  }
  // each frame: video (or null), the page's intended opacity for it (0-1: the inline opacity its code sets, not a CSS
  // transition's progress, which a headset's undrawn page may never advance; Quest r4), the lines under it ([{ zh, en }]).
  // The screen's own fade eases toward that in real time (in 0.5 s, out 0.8 s). A film playing (new frames) while the page
  // keeps it invisible for over 1.5 s is not a fade: it is shown anyway (recovered, counted). Its frames stopping for 2.5 s
  // while it should play: the card (stalled) with Skip
  update(camera, video, want = 1, lines = []) {
    if (video !== this.video) {
      this.video = video; this.tex?.dispose(); this.tex = null; this.lastT = -1; this.frames = 0; this.hover = null; this.fade = 0; this.hidT = 0; this.recovered = false; this.newT = performance.now(); this.stallT = 0;
      if (video) {
        this.tex = new THREE.VideoTexture(video); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false;
        this.mat.map = this.tex; this.mat.needsUpdate = true; this.shown++; this.t0 = performance.now(); this.log.films++; video.xrSession = true;
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0; if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
        this.mesh.position.copy(camera.position).addScaledVector(fwd, this.dist_m); this.mesh.lookAt(camera.position.x, this.mesh.position.y, camera.position.z);
      }
    }
    if (!video) { this.mesh.visible = false; this.cap.mesh.visible = false; this.card.mesh.visible = false; this.mat.map = null; this.btns = []; return false; }
    const w = video.videoWidth || 16, h = video.videoHeight || 9;
    this.mesh.scale.set(this.width_m, this.width_m * h / w, 1);
    const now = performance.now(), dts = Math.min(0.25, Math.max(0, (now - (this.tU || now)) / 1000)); this.tU = now;
    if (video.readyState >= 2 && video.currentTime !== this.lastT) { this.lastT = video.currentTime; this.tex.needsUpdate = true; this.uploads++; this.frames++; this.newT = now; }   // a new decoded frame
    // a persistent invisible screen (not a fade): the page wants 0 while the film plays on, for over 1.5 s
    let target = Math.max(0, Math.min(1, want));
    if (target < 0.05 && this.frames > 2 && !video.paused && now - this.newT < 300) { this.hidT ||= now; if (now - this.hidT > 1500 && !this.recovered) { this.recovered = true; this.log.recovered = (this.log.recovered || 0) + 1; } }
    else if (target >= 0.05) this.hidT = 0;
    if (this.recovered && !video.paused) target = 1;
    this.fade = target > this.fade ? Math.min(target, this.fade + dts / 0.5) : Math.max(target, this.fade - dts / 0.8);
    this.stalled = !video.paused && !video.ended && this.frames > 0 && video.readyState < 3 && now - this.newT > 2500;
    const st = this.status(video);
    this.mat.opacity = this.fade * (video.readyState >= 2 && st !== 'failed' ? 1 : 0);
    if (this.frames && this.mat.opacity > 0.5) video.xrPictured = true;   // (the page's seen result reads it: test_scene filmUnseen)
    if (video !== this.lastVideo) { this.lastVideo = video; this.pictured = false; }
    if (this.frames && this.mat.opacity > 0.5 && !this.pictured) { this.pictured = true; this.log.pictured++; }
    this.mesh.visible = true;
    const sig = JSON.stringify(lines);
    if (sig !== this.capSig) { this.capSig = sig; this._lines(lines); }
    this.cap.mesh.visible = lines.length > 0 && this.mat.opacity > 0.05;
    if (this.cap.mesh.visible) {
      this.cap.mesh.position.copy(this.mesh.position).add(new THREE.Vector3(0, -(this.mesh.scale.y / 2 + 0.2), 0));
      this.cap.mesh.quaternion.copy(this.mesh.quaternion); this.cap.mat.opacity = this.mat.opacity;
    }
    // the card: over the screen's middle while there is no picture; under the screen once there is (a held last frame)
    this.state = st;
    const X = video.xrStatus || {}, secs = Math.floor((performance.now() - this.t0) / 1000);
    // (Quest r5) while a film plays with its picture shown: a small Skip under it, for hands (no B button) and controllers alike
    const playing = !st && this.frames > 0 && !video.paused && this.mat.opacity > 0.5 && X.skip !== false;
    const card = playing ? { st: 'playing', title: 'Pinch or pull the trigger on Skip to leave the film', note: '', btns: [['skip', 'Skip']] } : st && { st, title: st === 'loading' ? 'Loading the film…' : st === 'stalled' ? 'The film has stopped' : st === 'failed' ? 'The film could not play' : st === 'blocked' ? 'The film is ready' : X.text || 'One moment…',
      note: st === 'loading' ? `${secs} s · ${video.readyState < 1 ? 'waiting for the file' : 'waiting for its first picture'}` : st === 'stalled' ? 'Waiting for more of it. Skip to go on.' : st === 'failed' ? (X.note || 'Your place in the story is kept.') : st === 'blocked' ? 'The headset did not start it by itself.' : X.note || '',
      btns: [...(st === 'blocked' ? [['play', 'Play']] : []), ...(st === 'failed' && X.retry ? [['retry', 'Retry']] : []), ...(X.skip !== false ? [['skip', st === 'failed' ? 'Continue' : 'Skip']] : [])] };
    const csig = card ? JSON.stringify([card.title, card.note, card.btns, this.hover]) : '';
    if (csig !== this.cardSig) { this.cardSig = csig; if (card) this._card(card); }
    this.card.mesh.visible = !!card;
    if (card) {
      const below = this.mat.opacity > 0.5, small = card.st === 'playing';
      this.card.mesh.scale.setScalar(small ? 0.5 : 1);
      this.card.mesh.position.copy(this.mesh.position).add(new THREE.Vector3(0, below ? -(this.mesh.scale.y / 2 + (small ? 0.6 : 0.32)) : 0, 0));
      this.card.mesh.quaternion.copy(this.mesh.quaternion); this.card.mat.opacity = 1;
    } else this.btns = [];
    const nowD = performance.now(); if (!(nowD - (this.diagT || 0) < 1000)) { this.diagT = nowD; this.log.last = this.diag(); }   // (a compact record, once a second)
    return true;
  }
  _card(k) {
    const c = this.card.ctx, W = this.card.W, H = this.card.H; c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(16,17,16,0.9)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 30); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `500 64px ${FONT}`; c.fillStyle = '#f4f1e8'; c.fillText(k.title, W / 2, 90, W - 80);
    if (k.note) { c.font = `400 40px ${FONT}`; c.fillStyle = 'rgba(232,228,216,0.8)'; c.fillText(k.note, W / 2, 170, W - 80); }
    this.btns = [];
    const n = k.btns.length, bw = 300, gap = 40, x0 = (W - (n * bw + (n - 1) * gap)) / 2, by = 250;
    k.btns.forEach(([id, lab], i) => {
      const x = x0 + i * (bw + gap), on = this.hover === id;
      c.fillStyle = on ? '#f3dc8e' : 'rgba(233, 217, 166, 0.9)'; c.beginPath(); c.roundRect(x, by, bw, 120, 24); c.fill();
      c.fillStyle = '#1d1a12'; c.font = `600 48px ${FONT}`; c.fillText(lab, x + bw / 2, by + 60, bw - 20);
      this.btns.push([id, x, by, x + bw, by + 120]);
    });
    c.textAlign = 'left'; this.card.tex.needsUpdate = true;
  }
  // where a ray meets the card's buttons: { point, id } or null (its blank parts take nothing)
  hit(ray) {
    if (!ray || !this.card.mesh.visible || !this.btns.length) return null;
    this.card.mesh.updateMatrixWorld(true);
    const h = new THREE.Raycaster(ray.o, ray.d, 0, 6).intersectObject(this.card.mesh, false)[0];
    if (!h?.uv) return null;
    const x = h.uv.x * this.card.W, y = (1 - h.uv.y) * this.card.H, b = this.btns.find(([, a, bb, cc, dd]) => x >= a && x <= cc && y >= bb && y <= dd);
    return b ? { point: h.point, id: b[0] } : null;
  }
  setHover(id) { this.hover = id || null; }
  diag() {
    const v = this.video;
    return v ? { src: (v.currentSrc || v.src || '').split('/').pop(), state: this.state || 'playing', ready: v.readyState, net: v.networkState, err: v.error?.code || null, paused: v.paused,
      t: +v.currentTime.toFixed(2), size: [v.videoWidth, v.videoHeight], attr: [v.width, v.height], tex: this.tex?.isVideoTexture ? 'video' : 'plain', frames: this.frames, fade: +(this.fade || 0).toFixed(2), recovered: !!this.recovered, pictured: !!v.xrPictured,
      opacity: +this.mat.opacity.toFixed(2), card: this.card.mesh.visible } : null;
  }
  _lines(lines) {
    const c = this.cap.ctx, W = this.cap.W, H = this.cap.H; c.clearRect(0, 0, W, H);
    if (!lines.length) { this.cap.tex.needsUpdate = true; return; }
    c.fillStyle = 'rgba(10,10,10,0.72)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 22); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle'; let y = H / 2 - (lines.length > 1 || (lines[0].zh && lines[0].en) ? 40 : 0);
    for (const l of lines.slice(0, 1)) {
      if (l.zh) { c.font = `400 60px ${FONT}`; c.fillStyle = '#f4f1e8'; c.fillText(l.zh, W / 2, y, W - 60); y += 80; }
      if (l.en) { c.font = `400 46px ${FONT}`; c.fillStyle = '#d8d4c8'; c.fillText(l.en, W / 2, y, W - 60); }
    }
    this.cap.tex.needsUpdate = true;
  }
  hide() { this.update(null, null); }
}

// ---------- point and jump: a second way to move (2026-11-29, the author: "do those three"; note_by: claude) ----------
// A smooth walk makes many first-time players queasy; the usual VR answer is a teleport. Here: push the left stick forward
// and a ring shows where you would land (along the pointing hand's ray, nearer as it points down; the walk's own collision
// decides how far you can get, so it never lands through a wall, a shut door or outside the walk area); let the stick go
// and a blink takes you there. Pressing the right stick switches walk <-> jump (kept for the next visit); ?xrmove=jump|walk.
export class XRTeleport {
  constructor(scene) {
    const ink = 0x9fe3c6;
    this.g = new THREE.Group(); this.g.visible = false; this.g.renderOrder = 1e6 - 5;
    const mk = (geo, op) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ink, transparent: true, opacity: op, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide })); m.frustumCulled = false; return m; };
    const ring = mk(new THREE.RingGeometry(0.26, 0.32, 40), 0.95); ring.rotation.x = -Math.PI / 2;
    const disc = mk(new THREE.CircleGeometry(0.26, 40), 0.22); disc.rotation.x = -Math.PI / 2;
    const post = mk(new THREE.CylinderGeometry(0.012, 0.012, 1.1, 8, 1, true), 0.5); post.position.y = 0.55;
    this.g.add(ring, disc, post); scene.add(this.g);
    this.target = null; this.t = 0;
  }
  // dir: the pointing ray ({ o, d }) or null (the head's facing, yawHead); reach(p, dir, dist) -> where the walk gets to
  aim(from, ray, yawHead, reach) {
    let d, dist = 4;
    if (ray) {
      d = new THREE.Vector3(ray.d.x, 0, ray.d.z);
      const down = Math.asin(THREE.MathUtils.clamp(-ray.d.y, -1, 1));   // pointing down: nearer, as a thrown arc would land
      dist = down > 0.06 ? THREE.MathUtils.clamp(1.2 / Math.tan(down), 0.8, 6) : 6;
    } else d = new THREE.Vector3(-Math.sin(yawHead), 0, -Math.cos(yawHead));
    if (d.lengthSq() < 1e-6) return null;
    d.normalize();
    this.target = reach(from, d, dist);
    return this.target;
  }
  update(dt, floorY) {
    this.t += dt;
    this.g.visible = !!this.target;
    if (!this.target) return;
    this.g.position.set(this.target.x, floorY + 0.03, this.target.z);
    const s = 1 + 0.06 * Math.sin(this.t * 6); this.g.scale.set(s, 1, s);
  }
  clear() { this.target = null; this.g.visible = false; }
}

// ---------- a person's small parts joined, for the headset (2026-11-29; note_by: claude) ----------
// A dressed character is ~20-50 meshes (the grandmother 52: eight black cords and frogs, nine stitch lines, four pink
// cords, two earrings, each its own mesh), each drawn once an eye. Parts that share one material, one skeleton (the same
// bind) and one place in the model are joined into one mesh: the same triangles, weights and material, so nothing looks or
// moves differently. Parts with morph targets, or alone with their material, are left as they are. In the 1982 scene:
// 269 people meshes -> 223. ?xrjoin=0 leaves it out
export function xrJoinParts(root) {
  const groups = new Map();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || !o.geometry?.attributes?.position) return;
    if (o.geometry.morphAttributes && Object.keys(o.geometry.morphAttributes).length) return;
    if (o.morphTargetInfluences?.length) return;
    const g = o.geometry, attrs = Object.keys(g.attributes).sort().join(',');
    const key = [o.parent?.uuid, o.material.uuid, o.isSkinnedMesh ? o.skeleton?.uuid + ':' + o.bindMatrix.elements.map((x) => x.toFixed(5)).join(',') : 'static',
      o.matrix.elements.map((x) => x.toFixed(5)).join(','), attrs, g.index ? 'i' : 'n', o.visible, o.castShadow, o.receiveShadow].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let before = 0, after = 0;
  for (const list of groups.values()) {
    before += list.length;
    if (list.length < 2) { after += list.length; continue; }
    let geo = null;
    try { geo = mergeGeometries(list.map((o) => o.geometry), false); } catch (e) { geo = null; }
    if (!geo) { after += list.length; continue; }
    const a = list[0];
    const m = a.isSkinnedMesh ? new THREE.SkinnedMesh(geo, a.material) : new THREE.Mesh(geo, a.material);
    m.name = a.name + ' (+' + (list.length - 1) + ')';
    m.position.copy(a.position); m.quaternion.copy(a.quaternion); m.scale.copy(a.scale);
    m.castShadow = a.castShadow; m.receiveShadow = a.receiveShadow; m.frustumCulled = a.frustumCulled; m.renderOrder = a.renderOrder;
    m.layers.mask = a.layers.mask; m.userData = { ...a.userData, xrJoined: list.length };
    if (a.isSkinnedMesh) { m.bindMode = a.bindMode; m.bind(a.skeleton, a.bindMatrix); }
    a.parent.add(m);
    for (const o of list) { o.removeFromParent(); o.geometry.dispose(); }
    after += 1;
  }
  return { before, after };
}
