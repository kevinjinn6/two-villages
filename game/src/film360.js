// The entrance film in 360 degrees for the headset: an OPTIONAL PREVIEW (2026-12-01; note_by: claude). Kept apart from the
// flat entrance film (xr.js XRFilm, test_scene entrance_film), which it does not replace and whose story effects it never
// touches: it opens from its own homepage link (?film360=1) or the menu, and closes back to the game exactly where it was.
//
// WHAT IT SHOWS (v2, the author 2026-12-01: "keep the original entrance -> clock/notice board -> entrance journey, adapted for
// VR. Do not add an automatic 360 spin"): a mono equirectangular film (tools/blender/render_cs_entrance_360.py --route
// entrance) whose eye travels the flat film's route: the doorway, in toward the clock and the notice board, a pause, back to
// the doorway; with the flat film's own score in the file. The panorama's orientation never changes: it is turned once, at
// opening, so its centre (the way in) is where the player faces, and it is centred on the head every frame (a mono panorama
// has no parallax to give). The player's head does all the looking. The still is the film's own first frame.
//
// HOW IT IS DRAWN: a WebXR Media Layer (XRMediaBinding.createEquirectLayer) when the session has the 'layers' feature and the
// browser offers it: the compositor draws the video at the display's own rate, with the game's drawing (this card, the hands,
// the readout) on top, the rest of the game's layer cleared to transparent. Otherwise (the emulator; no layers; a failure)
// an inside-out sphere with the video as a texture, the game drawing only FILM_LAYER meanwhile. The still is always the sphere,
// and stays up until the video's time has moved (no black gap). diag().mode says which path ran.
//
// TWO USES (2026-12-02, the author after the Quest test: "The 360 plays with sound, full 360 camera. can we put it in the main
// vr game session? ... just have it auto play when we enter with sound"): kind 'story' is the entrance film itself in a
// headset (the page plays it on the step in through the front door in place of the flat film; Skip only; back to the game
// by itself at its end, after beforeReturn (the rooms' people still loading)); kind 'preview' is the homepage's optional link
// (Replay, Close). Both autoplay with sound (the page has the player's Enter VR press behind it: the browser's sticky
// activation lets a film with sound start without a new press; if it is refused anyway: Failed with Retry, a press).
// yawWorld: the panorama's centre along a world yaw (the story's: the building's axis, so the film's hall lies on the real
// one) instead of the head's facing. onDone({ pictured, ended, why }) once, when it has closed.
// STATES: still -> loading -> playing -> ended (or failed). The card names the state. Buttons: still: Play with sound, Close;
// loading: Close; playing: Replay, Close; ended: Replay, Close (and back to the game by itself after END_HOLD_S); failed:
// Retry, Close. Trigger or pinch on a button; B closes. Nothing else in the game takes input while it is open (the page).
// SOUND: the video element is NOT muted. A browser lets sound start only inside the player's own action, so the page calls
// gesture() from the XR session's selectstart event itself (xr.js onPress): the hovered button is acted on right there, and
// the confirm that reaches the page a frame later is not acted on again. If play() is still refused, the state is failed
// ("the headset held back the sound") with Retry: it never carries on silently. The game's own sound is hushed while it is
// open (hush callback) and brought back on close; closing stops and unloads the video (its sound with it).
import * as THREE from 'three';

const FONT = '"Noto Sans TC", "PingFang TC", sans-serif';
const END_HOLD_S = 6;            // after the film's natural end, back to the game by itself (Replay or Close before that)
const FADE_OUT_S = 0.25, FADE_IN_S = 0.35;
const LAYER_WAIT_MS = 10000;     // (r23) how long the media layer waits for the video's size before the sphere is kept
// (r24, 2026-12-08; note_by: claude; the author's Quest r23: the resident's memory stayed on its title, never visibly started, and
// Skip did not respond; the viewer's Replay and Back did not respond either) WATCHDOGS AND A WAY BACK: a film still loading after
// LOAD_MS fails; a playing film whose time stops for STALL_MS fails; a STORY film that failed goes back to the game by itself after
// FAIL_RETURN_S (Retry and Skip stay on its card meanwhile), never counted as seen unless its picture was shown (pictured); and a
// story film open longer than its length + CAP_EXTRA_S closes by itself whatever happened ('watchdog'). Every state change, the
// video's own events, play()'s result and the first decoded frame go to the film's record (onLog: the page's XRLog)
const LOAD_MS = 20000, STALL_MS = 8000, FAIL_RETURN_S = 6, CAP_EXTRA_S = 45;
const now = () => performance.now();

export class XRFilm360 {
  constructor(scene, renderer, { layer = 6, radius = 30, hush = null, mediaLayer = true, onLog = null, muted = false, vdom = false, shown = null } = {}) {
    this.scene = scene; this.renderer = renderer; this.layer = layer; this.hush = hush;
    this.shown = shown;   // (r35) () => the page's objects the film's layer will show too (its readout, the hands' ray, the controllers), to compile ahead
    this.onLog = onLog;   // (r24) (kind, detail): the film's record, to the page's log
    this.forceMuted = !!muted; this.vdom = !!vdom;   // (r24 headset A/B switches: the video muted; the video element in the page)
    this.flog = [];
    this.mediaLayer = mediaLayer;   // (r23) false: never a media layer, the sphere only (the viewer's ?layers=0, an A/B on the headset)
    const g = new THREE.SphereGeometry(radius, 96, 48); g.scale(-1, 1, 1);   // seen from inside
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.sphere = new THREE.Mesh(g, this.mat); this.sphere.renderOrder = 1e6; this.sphere.frustumCulled = false; this.sphere.visible = false;
    this.sphere.layers.set(layer); scene.add(this.sphere);
    // the fade: black, just round the head, over everything but the card (and on every layer: it runs on into the game's view)
    const fg = new THREE.SphereGeometry(0.6, 24, 12); fg.scale(-1, 1, 1);
    this.fmat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.fader = new THREE.Mesh(fg, this.fmat); this.fader.renderOrder = 1e6 + 2; this.fader.frustumCulled = false; this.fader.visible = false;
    this.fader.layers.enableAll(); scene.add(this.fader);
    this.fade = { v: 0, to: 0, rate: 1, then: null };
    this.W = 1200; this.H = 460;
    this.canvas = document.createElement('canvas'); this.canvas.width = this.W; this.canvas.height = this.H; this.ctx = this.canvas.getContext('2d');
    this.ctex = new THREE.CanvasTexture(this.canvas); this.ctex.colorSpace = THREE.SRGBColorSpace;
    this.cmat = new THREE.MeshBasicMaterial({ map: this.ctex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.card = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1 * this.H / this.W), this.cmat);
    this.card.renderOrder = 1e6 + 5; this.card.visible = false; this.card.frustumCulled = false; this.card.layers.enable(layer); scene.add(this.card);   // (layer 0 too: the hands' ray tests it)
    this.active = false; this.stage = null; this.btns = []; this.hover = null; this.sig = '';
    this.log = { opened: 0, played: 0, replayed: 0, gestures: 0, gestureActed: 0, pressSkipped: 0, layerTried: 0, layerUsed: 0, layerError: null,
      ended: 0, autoClosed: 0, closed: 0, refused: 0, errors: [] };
  }

  // (r35, 2026-12-09; note_by: claude; the author's Quest r34: a 1.16 s frame, all of it render, in a run whose film record says
  // the resident's 360 memory opened once) THE FILM'S SHADERS AHEAD: its sphere (with the still, with the video), its fade and its
  // card were first drawn on the frame the film opened, so their four programs were linked there (emulated on this Mac: 4 new
  // programs, 31 ms of render in that one frame; the Quest links far slower). warm() compiles them at load (compileAsync: the
  // driver's parallel compile where it has one), on stand-in materials alike in everything three keys a program on (map or not,
  // a video map, transparent); three keeps a program while any material uses it, so the stand-ins are kept (this._warm), never
  // disposed, and the film's own materials find their programs made. Nothing is drawn. ?film360warm=0 (the page): as r34
  warm(camera) {
    if (this._warm) return this._warm.done;
    const px = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); px.colorSpace = THREE.SRGBColorSpace; px.needsUpdate = true;
    const vt = new THREE.VideoTexture(document.createElement('video')); vt.colorSpace = THREE.SRGBColorSpace;
    const still = this.mat.clone(); still.map = px; still.name = 'film360 warm: still';
    const film = this.mat.clone(); film.map = vt; film.name = 'film360 warm: video';
    const S = new THREE.Scene(), add = (g, m) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; S.add(o); };
    add(this.sphere.geometry, still); add(this.sphere.geometry, film); add(this.fader.geometry, this.fmat); add(this.card.geometry, this.cmat);
    // seen as the film is seen: the headset's eyes draw only the film's layer then, so the scene's lights (layer 0) are not counted,
    // and three keys even an unlit material's program on the light counts
    const fc = camera.clone(); fc.layers.set(this.layer); this._filmCam = fc;
    const t0 = now();
    this._warm = { mats: [still, film], tex: [px, vt], scene: S, ms: null };
    // against the game's own scene (its fog and lights: three keys a program on the scene's fog, even for a material without fog)
    const go = this.renderer.compileAsync ? this.renderer.compileAsync(S, fc, this.scene) : Promise.resolve(this.renderer.compile(S, fc, this.scene));
    this._warm.done = go.then(() => { this._warm.ms = Math.round(now() - t0); return this._warm.ms; }, (e) => { this._warm.error = String(e?.message || e); return null; });
    return this._warm.done;
  }

  // (r24) one line of the film's record: [ms since it opened, kind, detail], the last 60, and to the page's log
  _log(kind, detail = '') {
    const e = [Math.round(now() - (this.t0 || now())), kind, String(detail)];
    this.flog.push(e); if (this.flog.length > 60) this.flog.shift();
    try { this.onLog?.(`film:${kind}`, `${this.title ? this.title + ' · ' : ''}${(e[0] / 1000).toFixed(1)} s · ${detail}`); } catch (err) { /* diagnostics only */ }
  }
  _vstate(v = this.video) { if (!v) return 'no video'; const b = v.buffered?.length ? v.buffered.end(v.buffered.length - 1) : 0; return `ready ${v.readyState} net ${v.networkState} t ${v.currentTime.toFixed(2)} buf ${b.toFixed(1)} ${v.videoWidth}x${v.videoHeight}${v.paused ? ' paused' : ''}${v.muted ? ' muted' : ''}`; }
  _stageTo(st, why = '') { if (this.stage === st) return; const was = this.stage; this.stage = st; this.sig = ''; this._log('stage', `${was || '-'} -> ${st}${why ? ' (' + why + ')' : ''} · ${this._vstate()}`); }

  // open({ still, video, camera, session, refSpace, title }): still / video are URLs (the manifest's local paths, resolved)
  // labels (2026-12-07, the standalone viewer game/test/view360.html; the game passes none: its cards as before): { close: the
  // close button's word, still: the still's note, playing: the playing card's title, ended: the ended card's note, closing }
  async open({ still, video, camera, session = null, refSpace = null, title = '', kind = 'preview', autoplay = false, yawWorld = null, endHoldS = END_HOLD_S, beforeReturn = null, onDone = null, labels = null }) {
    if (this.active) return;
    this.labels = labels || {};
    this.active = true; this.stage = 'still'; this.src = { still, video }; this.title = title; this.session = session; this.refSpace = refSpace;
    this.kind = kind; this.endHoldS = endHoldS; this.beforeReturn = beforeReturn; this.onDone = onDone; this.pictured = false; this.returning = false; this.waitNote = '';
    this.log.opened++; this.t0 = now(); this.err = null; this.endAt = 0; this.gestureAt = null; this.mode = null; this.closeWhy = null;
    this.failAt = 0; this.firstFrameMs = null; this.lastMoveT = 0; this.lastMoveV = -1; this.flog = [];
    this._log('open', `${kind}${autoplay ? ' autoplay' : ''} · ${String(video).split('/').pop()} · layers ${this.mediaLayer ? 'allowed' : 'off'}${this.forceMuted ? ' · MUTED (A/B)' : ''}${this.vdom ? ' · video in page (A/B)' : ''} · session ${session ? session.visibilityState : 'none'}`);
    this.hush?.(true);
    this.fade.v = 1; this.fade.to = 1; this.fade.then = null;    // black until the still is up, then faded in
    // the picture's centre where the player faces now (level: the head's yaw only). Set once; it never turns by itself
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
    this.headYaw = Math.atan2(-fwd.x, -fwd.z);
    this.yaw = yawWorld ?? this.headYaw;
    this.sphere.rotation.set(0, this.yaw - Math.PI / 2, 0);   // the sphere's u = 0.5 looks along its -X: turned onto the facing
    // the card: 1.4 m ahead, a little below the eye, facing the player (world-locked: it does not follow the head)
    this.card.position.copy(camera.position).addScaledVector(fwd, 1.4); this.card.position.y -= 0.5;
    this.card.lookAt(camera.position.x, this.card.position.y + 0.3, camera.position.z);
    this._makeVideo();                                         // loading starts now: Play then waits less
    if (autoplay) { this.log.autoplay = (this.log.autoplay || 0) + 1; this.play(); }   // (with sound, no press: see the head)
    this.stillTex = null;
    try {
      this.stillTex = await new THREE.TextureLoader().loadAsync(still);
      this.stillTex.colorSpace = THREE.SRGBColorSpace; this.stillTex.minFilter = THREE.LinearFilter; this.stillTex.generateMipmaps = false;
      // (r35; note_by: claude) the still decoded off the main thread (an <img> is otherwise decoded inside texImage2D, on the
      // frame that first draws it) and sent to the GPU here, while the view is still black (fade 1), not on the first frame
      // that shows it (emulated: 10 MB uploaded in the frame the film opened)
      const t1 = now(); try { await this.stillTex.image?.decode?.(); } catch (e) { /* drawn as before if it cannot decode ahead */ }
      if (this.active && this.fade.v >= 1) { this.renderer.initTexture(this.stillTex); }
      this._log('still', `${this.stillTex.image?.width}x${this.stillTex.image?.height} · decoded and sent ${Math.round(now() - t1)} ms`);
    } catch (e) { this.err = 'the still did not load'; this.log.errors.push(`still: ${e?.message || e}`); this._log('still-failed', e?.message || e); }
    if (!this.active) { this.stillTex?.dispose(); this.stillTex = null; return; }   // closed while it loaded
    // (r35; note_by: claude) and what else the film's layer shows (the controllers' models, loaded when they connect, so not at the
    // page's load), compiled as the film sees it while the view is black, waited for up to 1.5 s before the fade in
    if (this._filmCam && this.renderer.compileAsync) {
      const own = new Set([this.sphere, this.fader, this.card]), rest = [];
      const take = (o) => { if (o.isMesh && !own.has(o) && o.material && !rest.includes(o)) rest.push(o); };
      this.scene.traverse((o) => { if (o.layers.isEnabled(this.layer)) take(o); });
      try { for (const r of [].concat(this.shown?.() || [])) r?.traverse?.(take); } catch (e) { /* only a warm-up */ }
      if (rest.length) { const t2 = now();
        await Promise.race([Promise.all(rest.map((o) => this.renderer.compileAsync(o, this._filmCam, this.scene).catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]);
        this._log('compiled', `${rest.length} meshes of the film's layer · ${Math.round(now() - t2)} ms`); }
      if (!this.active) { this.stillTex?.dispose(); this.stillTex = null; return; }
    }
    if (!this.pictured && (this.stage === 'still' || this.stage === 'loading' || this.stage === 'failed')) { this.mat.map = this.stillTex; this.mat.needsUpdate = true; this.sphere.visible = !!this.stillTex; }
    this._fadeTo(0, FADE_IN_S);
    this.sig = '';
  }

  _fadeTo(to, secs, then = null) { this.fade.to = to; this.fade.rate = 1 / Math.max(0.01, secs); this.fade.then = then; }

  _makeVideo() {
    if (this.video) return this.video;
    const v = this.video = document.createElement('video');
    v.crossOrigin = 'anonymous'; v.playsInline = true; v.muted = this.forceMuted; v.defaultMuted = this.forceMuted; v.volume = 1; v.preload = 'auto'; v.src = this.src.video;
    if (this.vdom) { Object.assign(v.style, { position: 'fixed', left: '0', bottom: '0', width: '2px', height: '1px', opacity: '0.01', pointerEvents: 'none' }); document.body.appendChild(v); }
    v.addEventListener('ended', () => { if (this.video === v && this.active) { this.log.ended++; this.endAt = now(); this._stageTo('ended', 'the video ended'); } });
    v.addEventListener('error', () => { if (this.video === v && this.active) this._fail('the film could not load', `video: error ${v.error?.code} ${v.error?.message || ''}`); });
    // (r24) the video's own readiness, in its record: what it got to, and when
    for (const k of ['loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'playing', 'waiting', 'stalled', 'pause', 'seeked', 'emptied', 'abort'])
      v.addEventListener(k, () => { if (this.video === v && this.active) this._log(`video:${k}`, this._vstate(v)); });
    // a frame actually handed to the page (where the browser can say so): counted, and the texture told
    const onFrame = (t, meta) => {
      if (this.video !== v) return;
      this.vframes = (this.vframes || 0) + 1; this.lastMedia = meta?.mediaTime ?? v.currentTime; if (this.vtex) this.vtex.needsUpdate = true;
      if (this.firstFrameMs == null && this.active) { this.firstFrameMs = Math.round(now() - (this.tLoad || this.t0)); this._log('first-frame', `${this.firstFrameMs} ms after play() · media ${(+this.lastMedia || 0).toFixed(2)} s · ${meta?.width || v.videoWidth}x${meta?.height || v.videoHeight} · decode via requestVideoFrameCallback`); }
      v.requestVideoFrameCallback(onFrame);
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(onFrame);
    v.load();
    return v;
  }

  _fail(msg, logLine) { this.err = msg; this.log.errors.push(logLine); if (this.log.errors.length > 8) this.log.errors.shift(); this.failAt = now(); this._log('failed', `${msg} · ${logLine}`); this._stageTo('failed', logLine); try { this.video?.pause(); } catch (e) { /* */ } }

  // the player's own press, from the XR session's selectstart (xr.js onPress): act on the button under the ray NOW, inside
  // the user's action, so the browser lets the sound start. The page's confirm a frame later then does nothing more
  gesture() {
    if (!this.active) return false;
    this.log.gestures++;
    const id = this.hover;
    if (id === 'play' || id === 'replay' || id === 'retry') { this.gestureAt = { id, t: now() }; this.log.gestureActed++; const r = this._act(id); this._log('press', `via the press event · ${id} -> ${r}`); return true; }
    this._log('press', `via the press event · ${id ? id + ' (acted on at the confirm)' : 'nothing under the ray'} · stage ${this.stage}`);
    return false;
  }
  // (r24) A BUTTON PATH APART FROM THE PRESS EVENTS (the author's Quest r23: no film's controls responded, in the viewer, the entrance
  // film and the resident's memory, while the game's own controls worked). The page calls it from the input trace's own XR frame
  // callback on a controller button's edge (xrsession.js onEdge), and only when no select event of that source has just been
  // seen (deduplicated there): 'trigger' acts on the button under the ray, 'primary' (A / X) on Play / Replay / Retry, 'back'
  // (B / Y) on Close / Skip. Logged with the path it took. Whether events or buttons reach the page on the headset is not known
  padPress(kind, via = 'pad') {
    if (!this.active) return null;
    const on = (id) => this.btns.some((b) => b[0] === id);
    const id = kind === 'back' ? (on('close') ? 'close' : null) : kind === 'primary' ? ['play', 'replay', 'retry'].find(on) || null : this.hover;
    if (!id) { this._log('press', `via ${via} (${kind}) · nothing to act on (card ${this.btns.map((b) => b[0]).join(',') || 'empty'}, hover ${this.hover || '-'})`); return null; }
    const r = this._act(id); this._log('press', `via ${via} (${kind}) · ${id} -> ${r}`); return r;
  }

  // Play (from the start, with sound): the one video element; no second copy ever plays
  play() {
    if (!this.active) return;
    if (this.stage === 'failed') this._dropVideo();               // a failed element is not reused: a fresh load
    const v = this._makeVideo();
    this.err = null; this.endAt = 0;
    v.muted = false; v.volume = 1;
    try { v.currentTime = 0; } catch (e) { /* not seekable yet: it starts at 0 anyway */ }
    this.tLoad = now(); this.frames = 0; this.lastT = -1; this.firstFrameMs = null; this.lastMoveT = now(); this.lastMoveV = -1; this.failAt = 0;
    this._stageTo('loading', 'play()');
    this.log.played++;
    const p = v.play(), tp = now();
    this._log('play', `asked · ${this._vstate(v)} · user activation ${navigator.userActivation ? (navigator.userActivation.isActive ? 'active' : navigator.userActivation.hasBeenActive ? 'sticky' : 'none') : 'unknown'}`);
    if (p?.then) p.then(() => { if (this.video === v) this._log('play-ok', `${Math.round(now() - tp)} ms · ${this._vstate(v)}`); }, (e) => {
      if (this.video !== v || !this.active) return;
      this.log.refused++;
      this._log('play-refused', `${e?.name || ''} ${e?.message || e}`);
      this._fail(e?.name === 'NotAllowedError' ? 'the headset held back the sound: press Retry' : 'the film did not start: press Retry', `play: ${e?.name || e}`);
    });
    this._display(v);
  }

  // where the film is drawn (once per element): a media layer, else the sphere (the still stays on it until the time moves).
  // (r23 candidate, 2026-12-07; note_by: claude; the author's Quest r22: createEquirectLayer refused with "One or more of the video
  // dimensions are zero", video readyState 0, 0x0: it was asked at once, before the video had loaded its metadata) THE LAYER WAITS
  // FOR THE VIDEO'S SIZE: with no size yet the film is set up on the sphere (mode 'layer-wait', the fallback ready) and update()
  // asks for the layer once the video has a size (readyState >= 1, width and height > 0); refused then, or no size within
  // LAYER_WAIT_MS, the sphere stays (the supported fallback). The sound is untouched: play() still runs inside the player's action
  _display(v) {
    if (this.mode) return;
    if (this._layerPossible()) {
      if (v.readyState >= 1 && v.videoWidth > 0 && v.videoHeight > 0) { if (this._tryLayer(v)) { this.mode = 'media-layer'; return; } }
      else { this.mode = 'layer-wait'; this.layerWaitT = now(); this.log.layerWaited = (this.log.layerWaited || 0) + 1; this._sphereTex(v); return; }
    }
    this.mode = 'sphere'; this._sphereTex(v);
  }
  _sphereTex(v) { if (this.vtex) return; this.vtex = new THREE.VideoTexture(v); this.vtex.colorSpace = THREE.SRGBColorSpace; this.vtex.minFilter = THREE.LinearFilter; this.vtex.generateMipmaps = false; }
  // (r23) the waiting layer, each frame: asked once the video has its size; else the sphere after LAYER_WAIT_MS
  _layerWait(v) {
    if (this.mode !== 'layer-wait') return;
    if (v.readyState >= 1 && v.videoWidth > 0 && v.videoHeight > 0) {
      this.log.layerWaitMs = Math.round(now() - this.layerWaitT);
      if (this._tryLayer(v)) {
        this.mode = 'media-layer';
        if (this.vtex) { if (this.mat.map === this.vtex) { this.mat.map = this.stillTex || null; this.mat.needsUpdate = true; } this.vtex.dispose(); this.vtex = null; }
        if (this.stage === 'playing') this.sphere.visible = false;
      } else this.mode = 'sphere';
    } else if (now() - this.layerWaitT > LAYER_WAIT_MS) { this.mode = 'sphere'; this.log.layerWaitMs = Math.round(now() - this.layerWaitT); this.log.errors.push(`layer: no video size in ${LAYER_WAIT_MS / 1000} s: the sphere`); }
  }
  _layerPossible() {
    const S = this.session, base = this.renderer.xr.getBaseLayer?.();
    return !!(this.mediaLayer && S && this.refSpace && typeof XRMediaBinding !== 'undefined' && base && S.renderState?.layers && (S.enabledFeatures || []).includes('layers'));
  }

  // a WebXR equirect media layer under the game's own layer (feature-detected; any failure falls back to the sphere)
  _tryLayer(v) {
    const S = this.session, base = this.renderer.xr.getBaseLayer?.();
    if (!this._layerPossible()) return false;
    this.log.layerTried++;
    try {
      // the yaw in the reference space's own frame (the viewer's pose there), not three's world. radius 0: at infinity
      const b = new XRMediaBinding(S), pose = this.renderer.xr.getFrame?.()?.getViewerPose(this.refSpace);
      let yaw = this.yaw;   // (the head's yaw in the reference space, turned on by the world centre's offset from the head's world yaw)
      if (pose) { const o = pose.transform.orientation, f = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w)); if (f.x * f.x + f.z * f.z > 1e-6) yaw = Math.atan2(-f.x, -f.z) + (this.yaw - this.headYaw); }
      this.layerYaw = yaw;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), pos = { x: 0, y: 0, z: 0 };
      this.mlayer = b.createEquirectLayer(v, { space: this.refSpace, layout: 'mono', radius: 0,
        centralHorizontalAngle: Math.PI * 2, upperVerticalAngle: Math.PI / 2, lowerVerticalAngle: -Math.PI / 2,
        transform: new XRRigidTransform(pos, { x: q.x, y: q.y, z: q.z, w: q.w }) });
      S.updateRenderState({ layers: [this.mlayer, base] });
      this.saved = { bg: this.scene.background, clear: this.renderer.getClearColor(new THREE.Color()), alpha: this.renderer.getClearAlpha() };
      this.scene.background = null; this.renderer.setClearColor(0x000000, 0);
      this.log.layerUsed++;
      return true;
    } catch (e) {
      // (2026-12-07, the author's Quest r21: the panel showed only the start of this error) the short form for the readout's line,
      // the WHOLE error (name, message, the stack's first lines) and what the layer was asked with, for the diagnostics
      this.log.layerError = String(e?.message || e).slice(0, 160);
      this.log.layerErrorFull = { name: e?.name || null, message: String(e?.message ?? e), stack: String(e?.stack || '').split('\n').slice(0, 6).join(' | ').slice(0, 900),
        features: [...(S.enabledFeatures || [])], baseLayer: base?.constructor?.name || null, refSpace: this.refSpace?.constructor?.name || null,
        video: { ready: v.readyState, size: [v.videoWidth, v.videoHeight] }, layers: (S.renderState?.layers || []).map((l) => l?.constructor?.name || '?') };
      this.mlayer = null; return false;
    }
  }

  _dropLayer() {
    if (!this.mlayer) return;
    try { const base = this.renderer.xr.getBaseLayer?.(); if (this.session && base) this.session.updateRenderState({ layers: [base] }); } catch (e) { this.log.errors.push(`layer off: ${e?.message || e}`); }
    try { this.mlayer.destroy?.(); } catch (e) { /* gone with the session */ }
    this.mlayer = null;
    if (this.saved) { this.scene.background = this.saved.bg; this.renderer.setClearColor(this.saved.clear, this.saved.alpha); this.saved = null; }
  }

  // the video and whatever shows it, gone (paused, unloaded: its sound stops with it)
  _dropVideo() {
    this._dropLayer();
    if (this.vtex) { if (this.mat.map === this.vtex) this.mat.map = null; this.vtex.dispose(); this.vtex = null; }
    if (this.video) { const v = this.video; this.video = null; try { v.pause(); } catch (e) { /* */ } v.removeAttribute('src'); try { v.load(); } catch (e) { /* */ } v.remove?.(); }
    this.mode = null; this.vframes = 0;
  }

  // close: a short fade to black, everything put back (the game's layer alone, its clear colour, background and sound,
  // nothing left drawn or playing), then a fade from black into the game as it was. The player is not moved or turned
  close(why = 'close') {
    if (!this.active || this.stage === 'closing') return;
    this.closeWhy = why; this._stageTo('closing', why);
    try { this.video?.pause(); } catch (e) { /* */ }
    this._fadeTo(1, FADE_OUT_S, () => this._teardown());
  }
  // at once (the session ended, the page leaving): no fade
  closeNow(why = 'session') {
    if (this.active) { this.closeWhy = why; this._log('close-now', why); this._teardown(); }
    this.fade.v = 0; this.fade.to = 0; this.fade.then = null; this.fmat.opacity = 0; this.fader.visible = false;
  }

  _teardown() {
    this._dropVideo();
    this.mat.map = null; this.stillTex?.dispose(); this.stillTex = null;
    this.sphere.visible = false; this.card.visible = false; this.active = false; this.stage = null; this.btns = []; this.hover = null;
    this.log.closed++; if (this.closeWhy === 'auto') this.log.autoClosed++;
    const done = this.onDone; this.onDone = null; this.beforeReturn = null;
    const res = { pictured: !!this.pictured, ended: this.closeWhy === 'auto', why: this.closeWhy, failed: !!this.failAt, firstFrameMs: this.firstFrameMs };
    this._log('closed', `${this.closeWhy} · pictured ${res.pictured} (counted as seen only if pictured) · failed ${res.failed} · first frame ${this.firstFrameMs ?? '-'} ms · ${this.vframes || this.frames || 0} frames`);
    try { done?.(res); } catch (e) { this.log.errors.push(`onDone: ${e?.message || e}`); this._log('ondone-error', e?.message || e); }
    this.hush?.(false);
    this._fadeTo(0, FADE_IN_S);
  }

  // each frame (open or not: the fade back into the game runs after it closed): the sphere and the fade on the head; the
  // video's progress; the card for the stage. Returns whether the film's drawing is on (the page's FILM_LAYER mode)
  update(camera, dt = 1 / 72) {
    const F = this.fade;
    if (F.v !== F.to) F.v = F.to > F.v ? Math.min(F.to, F.v + F.rate * dt) : Math.max(F.to, F.v - F.rate * dt);
    if (F.v === F.to && F.then) { const f = F.then; F.then = null; f(); }
    camera.getWorldPosition(this.fader.position);
    this.fmat.opacity = F.v; this.fader.visible = F.v > 0.001;
    if (!this.active) return false;
    camera.getWorldPosition(this.sphere.position);
    const v = this.video;
    if (v && this.mode === 'layer-wait') this._layerWait(v);   // (r23)
    if (v && (this.stage === 'loading' || this.stage === 'playing')) {
      const t = v.currentTime;
      if (v.readyState >= 2 && t !== this.lastT) { this.lastT = t; this.frames++; if (this.vtex && !v.requestVideoFrameCallback) this.vtex.needsUpdate = true; }
      // playing once its time has moved: then (and not before) the film's picture replaces the still
      if (t !== this.lastMoveV) { this.lastMoveV = t; this.lastMoveT = now(); }
      if (this.stage === 'loading' && !v.paused && t > 0.04 && v.readyState >= 2) {
        this._stageTo('playing', `time moved to ${t.toFixed(2)} s`); this.pictured = true;
        if (this.firstFrameMs == null) { this.firstFrameMs = Math.round(now() - this.tLoad); this._log('first-frame', `${this.firstFrameMs} ms after play() · by the time moving (no frame callback)`); }
        if (this.mode === 'sphere' || this.mode === 'layer-wait') { this.mat.map = this.vtex; this.mat.needsUpdate = true; this.sphere.visible = true; }
        else if (this.mode === 'media-layer') this.sphere.visible = false;
      }
      if (this.stage === 'loading' && now() - this.tLoad > LOAD_MS) this._fail('the film took too long to load', `load: ${LOAD_MS / 1000} s · ${this._vstate(v)}`);
      else if (this.stage === 'playing' && !v.ended && now() - this.lastMoveT > STALL_MS) this._fail('the film stopped', `stall: no media time for ${STALL_MS / 1000} s · ${this._vstate(v)}`);
    }
    // (r24) a story film that failed goes back to the game by itself (not counted as seen unless its picture was shown)
    if (this.stage === 'failed' && this.kind === 'story' && this.failAt && now() - this.failAt > FAIL_RETURN_S * 1000) this.close('failed');
    if (this.kind === 'story' && this.stage !== 'closing' && now() - this.t0 > ((v?.duration > 0 ? v.duration : 30) + CAP_EXTRA_S) * 1000) { this._log('watchdog', `open ${Math.round((now() - this.t0) / 1000)} s: closed · ${this._vstate(v)}`); this.close('watchdog'); }
    if (this.stage === 'ended' && this.endAt && !this.returning && now() - this.endAt > this.endHoldS * 1000) {
      // (the story: the rooms' people still loading hold the last frame, as the flat film does, at most 90 s)
      this.returning = true; const w = this.beforeReturn?.();
      if (w?.then) { this.waitNote = 'The rooms are still loading…'; this.sig = ''; Promise.race([w, new Promise((r) => setTimeout(r, 90000))]).then(() => { this.waitNote = ''; this.close('auto'); }); }
      else this.close('auto');
    }
    const secs = v ? v.currentTime : 0, dur = v?.duration || 0;
    const Lb = this.labels || {}, CL = Lb.close || 'Close';
    const left = this.stage === 'ended' ? Math.max(0, Math.ceil(this.endHoldS - (now() - this.endAt) / 1000)) : 0, story = this.kind === 'story';
    const k = story && this.stage !== 'failed' && this.stage !== 'closing' ? { chip: '', title: this.waitNote || this.title || 'December 1982', note: this.stage === 'loading' ? 'Loading…' : '', btns: this.stage === 'ended' ? [] : [['close', 'Skip']], small: true }
      : this.stage === 'still' ? { chip: 'STILL', title: this.title || 'The entrance, 360°', note: this.stillTex ? (Lb.still || 'Look round. The film moves you in and back; you do the looking.') : (this.err || 'Loading the picture…'), btns: [['play', 'Play with sound'], ['close', CL]] }
      : this.stage === 'loading' ? { chip: 'LOADING', title: 'Loading the 360° film…', note: `${Math.round((now() - this.tLoad) / 1000)} s`, btns: [['close', CL]] }
      : this.stage === 'playing' ? { chip: 'PLAYING', title: Lb.playing || 'The entrance, 360°', note: `${secs.toFixed(1)} / ${dur ? dur.toFixed(1) : '?'} s`, btns: [['replay', 'Replay'], ['close', CL]], small: true }
      : this.stage === 'ended' ? { chip: 'ENDED', title: 'The end of the film', note: Lb.ended || `Back to the game in ${left} s`, btns: [['replay', 'Replay'], ['close', CL]] }
      : this.stage === 'failed' ? { chip: 'FAILED', title: 'The 360° film could not play', note: story ? `${this.err || ''} · back to the game in ${Math.max(0, Math.ceil(FAIL_RETURN_S - (now() - this.failAt) / 1000))} s` : this.err || '', btns: [['retry', 'Retry'], ['close', story ? 'Skip' : CL]] }
      : this.stage === 'closing' ? { chip: '', title: Lb.closing || 'Back to the game…', note: '', btns: [] }
      : { chip: '', title: 'One moment…', note: this.err || '', btns: [['close', 'Close']] };
    const sig = JSON.stringify([k.chip, k.title, k.note, k.btns, this.hover]);
    if (sig !== this.sig) { this.sig = sig; this._draw(k); }
    this.card.visible = true; this.card.scale.setScalar(k.small ? 0.6 : 1);
    return true;
  }

  _draw(k) {
    const c = this.ctx, W = this.W, H = this.H; c.clearRect(0, 0, W, H);
    c.fillStyle = 'rgba(16,17,16,0.86)'; c.beginPath(); c.roundRect(4, 4, W - 8, H - 8, 30); c.fill();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (k.chip) {   // the state, named
      const col = { STILL: '#9fc3d9', LOADING: '#e9d9a6', PLAYING: '#a8dba0', ENDED: '#c9c2e8', FAILED: '#ff9a8a' }[k.chip] || '#ddd';
      c.font = `700 34px ${FONT}`; const w = c.measureText(k.chip).width + 44;
      c.fillStyle = col; c.beginPath(); c.roundRect(W / 2 - w / 2, 26, w, 50, 25); c.fill();
      c.fillStyle = '#16140f'; c.fillText(k.chip, W / 2, 52);
    }
    c.font = `500 56px ${FONT}`; c.fillStyle = '#f4f1e8'; c.fillText(k.title, W / 2, 128, W - 80);
    if (k.note) { c.font = `400 34px ${FONT}`; c.fillStyle = 'rgba(232,228,216,0.82)'; c.fillText(k.note, W / 2, 196, W - 80); }
    this.btns = [];
    const n = k.btns.length, bw = n > 2 ? 300 : 380, gap = 40, x0 = (W - (n * bw + (n - 1) * gap)) / 2, by = 284;
    k.btns.forEach(([id, lab], i) => {
      const x = x0 + i * (bw + gap), on = this.hover === id;
      c.fillStyle = on ? '#f3dc8e' : 'rgba(233, 217, 166, 0.9)'; c.beginPath(); c.roundRect(x, by, bw, 130, 24); c.fill();
      if (on) { c.strokeStyle = '#fff6d0'; c.lineWidth = 6; c.stroke(); }
      c.fillStyle = '#1d1a12'; c.font = `600 46px ${FONT}`; c.fillText(lab, x + bw / 2, by + 65, bw - 24);
      this.btns.push([id, x, by, x + bw, by + 130]);
    });
    this.ctex.needsUpdate = true;
  }

  // where a ray ({ o, d }) meets the card's buttons: { point, id } or null
  hit(ray) {
    if (!ray || !this.card.visible || !this.btns.length) return null;
    this.card.updateMatrixWorld(true);
    const rc = new THREE.Raycaster(ray.o, ray.d, 0, 6); rc.layers.enableAll();
    const h = rc.intersectObject(this.card, false)[0];
    if (!h?.uv) return null;
    const x = h.uv.x * this.W, y = (1 - h.uv.y) * this.H, b = this.btns.find(([, a, bb, cc, dd]) => x >= a && x <= cc && y >= bb && y <= dd);
    return b ? { point: h.point, id: b[0] } : null;
  }
  setHover(id) { this.hover = id || null; }

  // a button by its id (the page's confirm, a frame after the press): what it did. A press already acted on at the
  // selectstart (gesture) is not acted on twice
  press(id) {
    if (this.gestureAt && now() - this.gestureAt.t < 800) { const g = this.gestureAt; this.gestureAt = null; this.log.pressSkipped++; return `${g.id} (at the press)`; }
    return this._act(id);
  }
  _act(id) {
    if (!this.active) return null;
    if (id === 'play' || id === 'retry') { if (this.stage === 'loading' || this.stage === 'playing') return id + ' (already)'; this.play(); return id; }
    if (id === 'replay') { if (this.stage === 'loading') return 'replay (loading)'; this.log.replayed++; this.play(); return 'replay'; }
    if (id === 'close') { this.close(this.kind === 'story' ? 'skip' : 'close'); return this.kind === 'story' ? 'skip' : 'close'; }
    return null;
  }
  // a button's world point (checks press it through the ray, as a hand would)
  point(id) {
    const b = this.btns.find((x) => x[0] === id); if (!b || !this.card.visible) return null;
    const u = (b[1] + b[3]) / 2 / this.W, v = 1 - (b[2] + b[4]) / 2 / this.H, P = this.card.geometry.parameters;
    this.card.updateMatrixWorld(true);
    return new THREE.Vector3((u - 0.5) * P.width, (v - 0.5) * P.height, 0).applyMatrix4(this.card.matrixWorld);
  }
  // the readout's line (the headset): the state, the path, the media time, the frames, the sound, the last error
  line() {
    if (!this.active) return this.log.opened ? `360: closed (${this.closeWhy || '-'}) · opened ${this.log.opened} · played ${this.log.played} · ended ${this.log.ended}${this.log.errors.length ? ' · last err ' + this.log.errors[this.log.errors.length - 1] : ''}` : null;
    const v = this.video, e = this.log.errors[this.log.errors.length - 1];
    return `${this.stage === 'failed' ? '! ' : ''}360${this.kind === 'story' ? ` (${this.title || 'story'})` : ''}: ${this.stage} · first frame ${this.firstFrameMs ?? '-'} ms · ${this.mode || (this.stage === 'still' ? 'still on sphere' : '-')}${this.log.layerError ? ' (layer failed: ' + this.log.layerError.slice(0, 40) + ')' : ''} · t ${v ? v.currentTime.toFixed(1) : '-'}/${v?.duration ? v.duration.toFixed(1) : '-'} s · frames ${this.vframes || this.frames || 0} · ${v ? (v.muted ? 'MUTED' : 'sound on') : 'no video'}${e ? ' · err ' + e : ''}`;
  }
  diag() {
    const v = this.video;
    return { active: this.active, kind: this.kind || null, pictured: !!this.pictured, stage: this.stage, mode: this.mode || (this.stage === 'still' ? 'sphere (still)' : null), frames: this.frames || 0, vframes: this.vframes || 0,
      fade: +this.fade.v.toFixed(2), sphereMap: this.vtex && this.mat.map === this.vtex ? 'video' : this.stillTex && this.mat.map === this.stillTex ? 'still' : this.mat.map ? 'other' : null,
      video: v ? { ready: v.readyState, t: +v.currentTime.toFixed(2), dur: v.duration || null, size: [v.videoWidth, v.videoHeight], err: v.error?.code || null, paused: v.paused, muted: v.muted, volume: v.volume } : null,
      still: this.stillTex?.image ? [this.stillTex.image.width, this.stillTex.image.height] : null, yaw: +(this.yaw || 0).toFixed(3), btns: this.btns.map((b) => b[0]),
      hover: this.hover, line: this.line(), log: this.log, title: this.title || '', src: this.src || null, firstFrameMs: this.firstFrameMs, failed: !!this.failAt, flog: this.flog.slice(-30) };   // (title, src: which film, 2026-12-04)
  }
}
