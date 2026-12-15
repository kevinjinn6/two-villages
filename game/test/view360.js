// THE 360 FILMS ON THEIR OWN PAGE (2026-12-07; note_by: claude; the author's Quest 2: the homepage's "VR: the busy Shek Tsai Leng
// in 360° (memory)" stalled, because ?film360=stl opened the whole Shek Tsai Leng game and the film waited for its loading,
// its people, its dogs and its first frame).
//
// This page loads only: three.js, the film player (game/src/film360.js XRFilm360, as the game uses it), the media manifest
// (to find the approved still and film by id), the build's stamp, the still and the video. No scene model or sidecar, no
// collision, no dogs, no people, no routes, no sound engine (the video carries its own score). Nothing of the game's progress
// is read or written.
//   ?film=stl        the busy Shek Tsai Leng, before 2024 (cs-stl-busy-360 + its still): the homepage's link
//   ?film=entrance   the welfare centre's entrance, December 1982 (cs-lhtwc-entrance-360 + still-lhtwc-entrance-360)
// The page: the film's name, its status (the manifest, the still, the video's headers: found / size / error), the build, Enter
// VR, Retry (the checks again, no reload) and Back to homepage. In the headset: the film around the player with sound, its
// card (Play with sound / Replay / Retry / Back to homepage), and a small status panel under it (the build and the player's
// line). The film's end holds on Replay / Back. B (or Y) also goes back. Leaving the headset any other way returns to this page.
// window.__view360: the startup log and diag() for the checks (tools/view360_check.py).
//
// (r22 candidate, 2026-12-07; note_by: claude; the author's Quest r21: Replay and Back highlighted under the ray but did not act;
// once, the browser said an immersive experience was still running and VR could not be entered again)
// - THE SESSION has one owner (game/src/xrsession.js): one attempt at a time ('sessiongranted' and a click cannot both ask), a
//   session whose setup fails after the grant is ended (the original error kept), re-entry waits for the last end, a graphics
//   context lost while the page owns a session ends that session (presentation cannot go on) and the page says so.
// - THE PRESS has one path: the XR session's own selectstart / select / selectend (as the game's xr.js has read them since
//   2026-11-27), no longer three's controller events. At selectstart the button is chosen once and latched: the one the ray
//   lit on the last frame (what the player saw), else the ray's pose in the event's own frame; it acts there and then, inside
//   the player's action (the film's sound may start), for every button alike (r21 acted on Replay at selectstart but on Back
//   at select, with whatever the ray lit in the latest frame). select and selectend only log, and a select with no selectstart
//   seen acts once itself. B / Y still goes back.
// - THE LOG: the session's and the input's events (the input source and hand, the session's visibility, the event, the button
//   at the event, what it did) in the tab's sessionStorage (XRLog), shown on this page after leaving the headset and after a
//   reload, the last lines on the headset's status panel. The film's media-layer error is kept whole (film360.js).
import * as THREE from 'three';
import { XRFilm360 } from '../src/film360.js?v=20261209r35';
import { XRSessionOwner, XRLog, srcName } from '../src/xrsession.js?v=20261208r28';
// (r23 candidate, 2026-12-07; note_by: claude; the author's Quest r22: Replay / Back and every other button did nothing; the page's log
// had no selectstart, select, selectend or B/Y at all) TWO SWITCHES FOR ONE CONTROLLED HEADSET TEST, and the raw input recorded:
//   ?layers=1    (r23: the default is now off) the 'layers' feature asked for and the film made a media layer once the video has
//                its size. The game's own sessions, where the buttons work, never ask for 'layers'; r22 and before always did
//   ?autoplay=0  the film opens on its still with "Play with sound": the first press comes before any video plays
// The raw input (xrsession.js XRInputTrace): every select / squeeze event from the grant on, the page's handler reached, each
// controller's button and stick changes, the XR frames' heartbeat, uncaught errors; on the status panel and in the log

const T0 = performance.now();
const params = new URLSearchParams(location.search);
const ROOT = new URL('../../', import.meta.url);
const HOME = new URL('index.html', ROOT).href;
const BUILD = { id: new URL(import.meta.url).searchParams.get('v') || 'dev', src: null };
const FILMS = {
  stl: { film: 'cs-stl-busy-360', title: (f) => `Shek Tsai Leng, ${f?.shows_date || 'before 2024'} · 360°`, sub: 'The busy village, a memory. A pre-rendered film (dramatised); around you, with sound.',
    still: 'The busy village, before it emptied. Look round; the film plays with sound.' },
  entrance: { film: 'cs-lhtwc-entrance-360', stillId: 'still-lhtwc-entrance-360', title: () => 'The entrance, December 1982 · 360°', sub: 'The welfare centre’s entrance hall. A pre-rendered film; around you, with sound.',
    still: 'Look round. The film moves you in and back; you do the looking.' },
};
const KEY = FILMS[params.get('film')] ? params.get('film') : 'stl', F = FILMS[KEY];
// (r23, 2026-12-07; note_by: claude) NO 'layers' FEATURE BY DEFAULT: on the author's Quest r22 the viewer was the only page that
// asked for 'layers', and the only one whose input never arrived (no select, no B/Y); the game's sessions ask for none and their
// input works. The native media layer had failed there anyway (the film played on the sphere). So the viewer now asks for what the
// game asks for, and plays on the sphere, as the game's own 360 films do. NOT a confirmed cause: ?layers=1 asks for it again (the
// USB capture's A/B, docs/quest_capture_r23.md). ?autoplay=0: the film waits on its still for Play
const LAYERS = params.get('layers') === '1', AUTOPLAY = params.get('autoplay') !== '0';   // (r23: the headset A/B switches)
// (r24, 2026-12-08; note_by: claude; the author's Quest r23: with no media layer (the default) Replay and Back still did not respond)
// TWO MORE A/B SWITCHES, each isolating one difference between a film playing and the game's play, where the controls work:
//   ?muted=1   the video plays muted (does sound playing take the headset's input?)
//   ?vdom=1    the video element is put in the page (some browsers treat a detached playing video differently)
// and ?autoplay=0 (r23): the first press comes before any video plays. THE BUTTONS' OWN PATH (film360.js padPress): the trigger, A / X
// and B / Y read from the input trace's own XR frame callback, acted on only when no select event of that controller came within
// DEDUP_MS (the event path acts first; this path only when the events do not arrive). Not verified on the headset
const MUTED = params.get('muted') === '1', VDOM = params.get('vdom') === '1', DEDUP_MS = 350;

const LOG = [];
const log = (what, detail = '') => { const e = [Math.round(performance.now() - T0), what, detail]; LOG.push(e); if (LOG.length > 200) LOG.shift(); console.info('view360:', what, detail); paint(); };
const $ = (id) => document.getElementById(id);
const M = { manifest: null, film: null, still: null, stillOk: null, videoOk: null, videoBytes: null, err: '' };
let session = null, film = null, errors = [], ctxLost = false, owner = null;
const OW = () => owner || { state: 'idle', seq: 0, lastError: null };   // (paint() may run before the owner exists)
const errMsg = (e) => `${e?.name && e.name !== 'Error' ? e.name + ': ' : ''}${e?.message || e}`;
addEventListener('error', (e) => { errors.push(String(e.message || e.error).slice(0, 160)); log('error', errors[errors.length - 1]); });
addEventListener('unhandledrejection', (e) => { errors.push(String(e.reason?.message || e.reason).slice(0, 160)); log('rejection', errors[errors.length - 1]); });
// the session's and the input's events, kept in this tab across reloads and the trip to the homepage and back
const xlog = new XRLog('gpnt.view360.xrlog.v1');
xlog.add('page', `${KEY} build ${BUILD.id}${LAYERS ? ' · layers=1' : ''}${AUTOPLAY ? '' : ' · autoplay=0'}${MUTED ? ' · muted=1' : ''}${VDOM ? ' · vdom=1' : ''} · ${navigator.userAgent.match(/OculusBrowser\/[\d.]+|Chrome\/[\d.]+/g)?.join(' ') || '-'}`, true);

// ---------- the page (before and after the headset)
function statusLines() {
  const mb = (b) => (b ? `${(b / 1e6).toFixed(1)} MB` : '');
  const L = film?.log?.layerErrorFull;
  return [
    ['manifest', M.manifest ? 'ok' : M.err && !M.manifest ? 'bad' : '', M.manifest ? `${M.film ? M.film.id : '! no ' + F.film}` : (M.err || 'loading…')],
    ['still', M.stillOk === true ? 'ok' : M.stillOk === false ? 'bad' : '', M.still ? `${M.still.local.split('/').pop()}${M.stillOk === false ? ' did not load' : M.stillOk ? ' loaded' : ' loading…'}` : (M.manifest ? '! no still in the manifest' : '-')],
    ['video', M.videoOk === true ? 'ok' : M.videoOk === false ? 'bad' : '', M.film ? `${M.film.local.split('/').pop()}${M.videoOk === false ? ' not found' : M.videoOk ? ' found ' + mb(M.videoBytes) : ' checking…'}` : '-'],
    ['headset', navigator.xr ? '' : 'bad', !navigator.xr ? 'no WebXR in this browser' : xrOk === null ? 'checking…' : xrOk ? 'immersive VR available' : 'immersive VR not available here'],
    ['session', OW().lastError ? 'bad' : '', `${OW().state}${OW().seq ? ` · attempts ${OW().seq}` : ''}${OW().lastError ? ` · last failure: ${errMsg(OW().lastError)}` : ''}`],
    ['film', film?.active ? 'ok' : '', film ? (film.line() || 'closed') : 'not opened'],
    ['log', xlog.fail ? 'bad' : '', xlog.fail ? `NOT fully kept on this browser: ${xlog.fail.what}${xlog.fail.err ? ' (' + xlog.fail.err + ')' : ''}` : `kept on this browser (${xlog.ok || 0} writes)`],
    ...(L ? [['layer', 'bad', `media layer refused (the sphere was used): ${L.name || ''} ${L.message}${L.stack ? ' · ' + L.stack : ''} · asked with features [${L.features.join(',')}], base ${L.baseLayer}, layers [${L.layers.join(',')}], video ready ${L.video.ready} ${L.video.size.join('x')}`]] : []),
    ...(ctxLost ? [['graphics', 'bad', 'the graphics context was lost: the headset session was ended. Reload the page to try again.']] : []),
    ...(errors.length ? [['error', 'bad', errors[errors.length - 1]]] : []),
  ];
}
// (r24) the page's text redrawn at most every 300 ms (r23 redrew it on every log line: the raw trace's many lines in VR)
let paintTm = 0;
function paint() { if (!paintTm) paintTm = setTimeout(() => { paintTm = 0; paintNow(); }, 300); }
function paintNow() {
  const st = $('status'); if (!st) return;
  st.innerHTML = statusLines().map(([k, c, t]) => `<span class="${c}">${k.padEnd(8)}</span> ${String(t).replace(/</g, '&lt;')}`).join('\n');
  $('build').textContent = `build ${BUILD.id} · src ${BUILD.src || '-'} · view360`;
  const ready = !!(M.film && M.still && M.videoOk !== false && xrOk), S0 = OW().state;
  const b = $('enter'); b.disabled = ctxLost || S0 === 'unconfirmed' ? false : !ready || S0 !== 'idle';
  b.textContent = ctxLost ? 'Reload the page' : S0 === 'unconfirmed' ? 'VR did not shut down: reload the page' : S0 === 'starting' ? 'Starting VR…' : S0 === 'active' ? 'In the headset…' : S0 === 'ending' ? 'Leaving VR…'
    : !navigator.xr || xrOk === false ? 'VR not available' : !ready ? (M.err || M.videoOk === false || M.stillOk === false ? 'Media not ready' : 'Checking…') : 'Enter VR and play with sound';
  $('retry').hidden = !(M.err || M.videoOk === false || M.stillOk === false || xrOk === false);
  const xl = $('xrlog');
  if (xl) {
    const last = xlog.last();
    xl.textContent = [`this page (${new Date(xlog.cur.t0).toISOString().slice(11, 19)} UTC):`, ...xlog.lines(60),
      ...(last ? ['', `the page before (${new Date(last.t0).toISOString().slice(11, 19)} UTC, ${last.page}):`, ...xlog.lines(60, last)] : []),
      '', 'All kept runs, to copy or save: Open the report (above).'].join('\n');
  }
}

let xrOk = null;
async function checks() {
  Object.assign(M, { manifest: null, film: null, still: null, stillOk: null, videoOk: null, videoBytes: null, err: '' }); paint();
  try {
    const r = await fetch(new URL('game/build.json', ROOT), { cache: 'no-cache' });
    if (r.ok) { const j = await r.json(); BUILD.src = j.src || null; } else BUILD.src = 'local';
  } catch (e) { BUILD.src = 'local'; }
  log('build', `${BUILD.id} src ${BUILD.src}`);
  try {
    const r = await fetch(new URL('media/manifest.json', ROOT), { cache: 'no-cache' });
    if (!r.ok) throw new Error(`media/manifest.json: HTTP ${r.status}`);
    M.manifest = await r.json();
    const find = (id) => M.manifest.entries.find((x) => x.id === id && x.local);
    M.film = find(F.film); M.still = M.film && (find(F.stillId) || find(M.film.still));
    if (!M.film) throw new Error(`${F.film} is not in this build's media`);
    if (!M.still) throw new Error(`the still of ${F.film} is not in this build's media`);
    $('title').textContent = F.title(M.film); $('sub').textContent = F.sub; document.title = `${F.title(M.film)} (Kwu Tung North)`;
    log('manifest', `${M.film.id} + ${M.still.id}`);
  } catch (e) { M.err = String(e.message || e); log('manifest failed', M.err); return; }
  // the still, fetched once here (the player's own loader then gets it from the cache); the video: its headers only
  const still = new URL(M.still.local, ROOT).href, video = new URL(M.film.local, ROOT).href;
  await Promise.all([
    new Promise((res) => { const im = new Image(); im.onload = () => { M.stillOk = true; log('still', `${im.naturalWidth}x${im.naturalHeight}`); res(); }; im.onerror = () => { M.stillOk = false; log('still failed', still); res(); }; im.src = still; }),
    fetch(video, { method: 'HEAD', cache: 'no-cache' }).then((r) => { M.videoOk = r.ok; M.videoBytes = +r.headers.get('content-length') || null; log(r.ok ? 'video found' : 'video missing', `HTTP ${r.status} ${M.videoBytes || ''}`); })
      .catch((e) => { M.videoOk = false; log('video failed', String(e.message || e)); }),
  ]);
  paint();
}

// ---------- the headset
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
document.body.appendChild(renderer.domElement);
owner = new XRSessionOwner(renderer, { log: xlog });
owner.onState = () => paint();
xlog.on(() => paint());
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 200);
camera.position.set(0, 1.6, 0); scene.add(camera);
const FILM_LAYER = 6;
film = new XRFilm360(scene, renderer, { layer: FILM_LAYER, mediaLayer: LAYERS, muted: MUTED, vdom: VDOM, onLog: (k, d) => xlog.add(k, d) });
camera.layers.enable(FILM_LAYER);

// the status panel under the card: the build, the player's line, the media layer's error, the last input events (once a second)
const SP = { W: 1024, H: 330 }; SP.canvas = Object.assign(document.createElement('canvas'), { width: SP.W, height: SP.H }); SP.ctx = SP.canvas.getContext('2d');
SP.tex = new THREE.CanvasTexture(SP.canvas); SP.tex.colorSpace = THREE.SRGBColorSpace;
SP.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9 * SP.H / SP.W), new THREE.MeshBasicMaterial({ map: SP.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
SP.mesh.renderOrder = 1e6 + 6; SP.mesh.visible = false; SP.mesh.frustumCulled = false; SP.mesh.layers.enableAll(); scene.add(SP.mesh);
SP.last = 0;
function wrapText(c, text, maxW, maxLines) {
  const out = []; let line = '';
  for (const w of String(text).split(/\s+/)) {
    const t = line ? line + ' ' + w : w;
    if (c.measureText(t).width > maxW && line) { out.push(line); line = w; if (out.length >= maxLines) return out; } else line = t;
  }
  if (line && out.length < maxLines) out.push(line);
  return out;
}
function drawStatus() {
  const c = SP.ctx, X0 = 22, W = SP.W - 44; c.clearRect(0, 0, SP.W, SP.H);
  c.fillStyle = 'rgba(16,17,16,0.78)'; c.beginPath(); c.roundRect(2, 2, SP.W - 4, SP.H - 4, 18); c.fill();
  c.textBaseline = 'top'; let y = 14;
  c.fillStyle = '#e8e4d8'; c.font = '500 26px ui-monospace, Menlo, monospace';
  c.fillText(`build ${BUILD.id} · src ${BUILD.src || '-'} · view360`, X0, y, W); y += 36;
  c.font = '400 21px ui-monospace, Menlo, monospace'; c.fillStyle = 'rgba(232,228,216,0.85)';
  for (const l of wrapText(c, film.line() || 'film: closed', W, 2)) { c.fillText(l, X0, y, W); y += 27; }
  const L = film.log.layerErrorFull;
  if (L) { c.fillStyle = '#ffc99a'; for (const l of wrapText(c, `layer: ${L.name || ''} ${L.message}`, W, 2)) { c.fillText(l, X0, y, W); y += 27; } }
  if (errors.length) { c.fillStyle = '#ff9a8a'; c.fillText(`error: ${errors[errors.length - 1]}`.slice(0, 84), X0, y, W); y += 27; }
  // (r27) whether this run's log is being kept on the headset (the report's "the 360 viewer" section)
  c.fillStyle = xlog.fail ? '#ff9a8a' : 'rgba(200,220,200,0.9)'; c.fillText((xlog.fail ? `log NOT fully kept: ${xlog.fail.what} ${xlog.fail.err || ''}` : `log kept on the headset (${xlog.ok || 0} writes)`).slice(0, 84), X0, y, W); y += 27;
  c.fillStyle = 'rgba(200,220,200,0.9)';
  const n = Math.max(1, Math.floor((SP.H - 12 - y) / 25));
  const recent = [...xlog.cur.ev, ...xlog.cur.raw].filter((e) => /^in:|^raw:(ev|pad|handler|frames|frame-gap)|^xr-(visibility|inputs)|^film:(press|stage|failed|first-frame|play)/.test(e[1])).sort((a, b) => a[0] - b[0]);
  for (const [t, k, d] of recent.slice(-n)) { c.fillText(`${(t / 1000).toFixed(1)} ${k} ${d}`.slice(0, 88), X0, y, W); y += 25; }
  SP.tex.needsUpdate = true;
}

// the controllers' rays (hands too: their target ray is the same): drawn, and the button each one lights, every frame
const hoverBySrc = new Map();
const rays = [0, 1].map((i) => {
  const g = renderer.xr.getController(i);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xe9d9a6, transparent: true, opacity: 0.7, depthTest: false }));
  line.scale.z = 2; line.renderOrder = 1e6 + 7; line.layers.enableAll(); g.add(line); scene.add(g);
  const R = { g, line, hover: null, src: null };
  g.addEventListener('connected', (e) => { R.src = e.data; log('input', srcName(e.data)); });
  g.addEventListener('disconnected', () => { if (R.src) hoverBySrc.delete(R.src); R.src = null; });
  return R;
});
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion();
function pointRays() {
  let hov = null;
  for (const R of rays) {
    R.g.updateMatrixWorld(true); R.g.getWorldPosition(_o); R.g.getWorldQuaternion(_q); _d.set(0, 0, -1).applyQuaternion(_q);
    const h = R.src ? film.hit({ o: _o.clone(), d: _d.clone() }) : null;
    R.hover = h?.id || null; R.line.visible = !!R.src;
    if (R.src) hoverBySrc.set(R.src, R.hover);
    R.line.scale.z = h ? Math.max(0.05, h.point.distanceTo(_o)) : 2; R.line.material.color.set(h ? 0xffffff : 0xe9d9a6);
    hov = hov || R.hover;
  }
  film.setHover(hov);
}

// THE PRESS: the session's own events (see the header). The button is chosen once, at the press, and acted on there
let pressN = 0;
const presses = new Map();   // input source -> { n, id, acted }
function targetAt(e) {
  const src = e.inputSource, lit = hoverBySrc.get(src) || null;
  let rayId = null, how;
  try {
    const ref = renderer.xr.getReferenceSpace(), p = ref && e.frame?.getPose?.(src.targetRaySpace, ref);
    if (p) {
      const o = p.transform.position, q = p.transform.orientation;
      const h = film.hit({ o: new THREE.Vector3(o.x, o.y, o.z), d: new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)) });
      rayId = h?.id || null; how = `event ray ${rayId || '-'}`;
    } else how = 'event ray: no pose';
  } catch (err) { how = `event ray: ${err?.name || err?.message || err}`; }
  return { id: lit || rayId, how: `lit ${lit || '-'} · ${how}` };
}
function act(id) {
  if (!id) return 'nothing: no button under the ray';
  if (leaving) return 'nothing: already leaving';
  if (!film.active) return 'nothing: the film is closed';
  if (!film.btns.some((b) => b[0] === id)) return `nothing: ${id} is not on the card now (${film.stage})`;
  film.setHover(id);
  // (r27, 2026-12-08; note_by: claude; the author's Quest r24: Replay works, Back does not) BACK GOES HOME AT ONCE: no longer through the
  // film's 0.25 s fade (advanced only by this page's XR frames) and its onDone; goHome closes the film itself (closeNow)
  if (id === 'close') { goHome('Back on the card'); return 'close -> home'; }
  try { return `${id} -> ${film.press(id)}`; } catch (err) { errors.push(`press ${id}: ${errMsg(err)}`); return `${id} failed: ${errMsg(err)}`; }
}
function onSelectEvent(e) {
  owner.trace?.handler(e, 'view360');   // (r23) FIRST: this handler was reached (the trace logged the event itself before it)
  const src = e.inputSource, vis = e.target?.visibilityState || '-', who = srcName(src);
  if (e.type === 'selectstart') {
    const T = targetAt(e), P = { n: ++pressN, id: T.id, acted: null };
    presses.set(src, P); P.acted = act(T.id);
    xlog.add('in:selectstart', `#${P.n} ${who} · ${vis} · ${T.how} · ${P.acted}`);
  } else if (e.type === 'select') {
    const P = presses.get(src);
    if (P) xlog.add('in:select', `#${P.n} ${who} · ${vis} · latched ${P.id || '-'} · no second action`);
    else {   // a press whose start this page did not see: acted on once, here
      const T = targetAt(e), Q = { n: ++pressN, id: T.id, acted: null }; presses.set(src, Q); Q.acted = act(T.id);
      xlog.add('in:select', `#${Q.n} ${who} · ${vis} · no selectstart seen · ${T.how} · ${Q.acted}`);
    }
  } else if (e.type === 'selectend') {
    const P = presses.get(src); presses.delete(src);
    xlog.add('in:selectend', `${P ? '#' + P.n + ' ' : ''}${who} · ${vis}`);
  }
}
function hookInput(s) {
  for (const k of ['selectstart', 'select', 'selectend']) s.addEventListener(k, onSelectEvent);
  presses.clear(); btnWas.clear();
}

// B or Y (buttons[5] on the Quest's controllers): back to the homepage
const btnWas = new Map();
function buttons() {
  for (const src of session?.inputSources || []) {
    const b = src.gamepad?.buttons?.[5]?.pressed || false, k = src.handedness;
    if (b && !btnWas.get(k)) { xlog.add('in:B/Y', `${srcName(src)} · ${session?.visibilityState || '-'} · back`); log('button', `${k} B/Y: back`); goHome('B/Y'); }
    btnWas.set(k, b);
  }
}

// (r24) THE BUTTONS' OWN PATH (header): edges from the input trace's own XR frame callback. The trigger acts on the lit button only
// when no select event of its controller came within DEDUP_MS (it waits that long for one); A / X: Play / Replay / Retry; B / Y: back
function onEdge({ src, i, down, hand, vis }) {
  if (!down || !film.active || leaving || ![0, 4, 5].includes(i)) return;
  const name = i === 0 ? 'trigger' : i === 4 ? 'A/X' : 'B/Y';
  xlog.add('press', `${hand} ${name} down (button path) · ${vis} · card ${film.btns.map((b) => b[0]).join(',') || '-'} · lit ${hoverBySrc.get(src) || '-'} · stage ${film.stage}`);
  if (i === 5) { goHome('B/Y (button path)'); return; }
  // (r29, 2026-12-08; note_by: claude; the author's Quest r28 viewer log: "right A/X down ... lit close", then "A/X -> replay")
  // A / X CONFIRMS THE BUTTON UNDER ITS OWN CONTROLLER'S RAY: Back lit means home (act: goHome), not the primary shortcut. With
  // nothing valid lit, A / X is still the shortcut to Play / Replay / Retry
  if (i === 4) {
    const lit0 = hoverBySrc.get(src) || null;
    const r = lit0 && film.btns.some((b) => b[0] === lit0)
      ? act(lit0)
      : film.padPress('primary', 'A/X button');
    xlog.add('press', `A/X -> ${r ?? 'nothing'}`);
    return;
  }
  // (r27, 2026-12-08; note_by: claude) THE BUTTON LIT AT THE PRESS is the one acted on: it was read DEDUP_MS later, so a ray that had
  // moved off Back (or onto nothing) by then acted on whatever it lay on then, or on nothing
  const t0 = performance.now(), lit0 = hoverBySrc.get(src) || null;
  setTimeout(() => {
    const E = owner.trace?.lastEvent(src);
    if (E && E.t >= t0 - DEDUP_MS) { xlog.raw('press-dedup', `${hand} trigger: the ${E.type} event came (${Math.round(E.t - t0)} ms): the button path does nothing`); return; }
    if (leaving) return;
    const litNow = hoverBySrc.get(src) || null, lit = lit0 || litNow;
    let r;
    if (lit === 'close') { goHome('trigger on Back (button path)'); r = 'back'; }
    else if (lit && film.btns.some((b) => b[0] === lit)) { film.setHover(lit); r = film.padPress('trigger', 'trigger button (no select event)'); }
    else r = null;
    xlog.add('press', `${hand} trigger: NO select event within ${DEDUP_MS} ms · lit at the press ${lit0 || '-'}, now ${litNow || '-'} -> ${r ?? 'nothing'}`);
  }, DEDUP_MS);
}
owner.trace?.onEdge(onEdge);

let leaving = false;
// (r27, 2026-12-08; note_by: claude) THE WAY HOME, EACH STEP IN THE KEPT LOG (written at once): asked (why) -> film closed -> session end
// asked -> its end (or 1.5 s without it) -> navigate -> (still here 3 s later: navigate again, by another call, said as stuck). The
// navigation no longer waits for the session's end alone (r24 waited up to 4 s, then only for its promise's settling): a timer
// started at the press leaves after 2 s whatever the session does
function goHome(why) {
  if (leaving) { xlog.add('home-again', `${why} (already leaving: ${leaving})`); return; }
  leaving = why; const t0 = performance.now(), ms = () => `${Math.round(performance.now() - t0)} ms`;
  log('back to homepage', why); xlog.add('home', `${why} · session ${owner.state} · ${session?.visibilityState || '-'}`);
  try { film.closeNow('home'); xlog.add('home-step', `film closed (${ms()})`); } catch (e) { xlog.add('home-step', `film close failed: ${errMsg(e)}`); }
  let went = false;
  const go = (how) => {
    if (went) return; went = true;
    xlog.add('home-nav', `${how} · ${ms()} · to ${HOME.split('/').slice(-2).join('/')}`); xlog.flush();
    try { location.assign(HOME); } catch (e) { xlog.add('home-nav', `assign failed: ${errMsg(e)}`); }
    setTimeout(() => { xlog.add('home-stuck', `still on this page 3 s after navigating (${ms()}): trying again`); xlog.flush(); try { location.href = HOME; } catch (e) { /* */ } }, 3000);
  };
  const ended = owner.end(`back to the homepage (${why})`).then(() => xlog.add('home-step', `session ended (${ms()}) · ${owner.state}`));
  Promise.race([ended, new Promise((r) => setTimeout(() => { xlog.add('home-step', `no session end within 1.5 s (${owner.state})`); r(); }, 1500))]).then(() => go('after the end'));
  setTimeout(() => go('2 s timer'), 2000);
}

let opened = false, frames = 0, lastT = 0;
renderer.setAnimationLoop((t) => {
  const dt = lastT ? Math.min(0.1, (t - lastT) / 1000) : 1 / 72; lastT = t;
  if (!renderer.xr.isPresenting || !session) { lastT = 0; return; }
  frames++;
  // open once the head has a pose (a couple of frames in): the card and the picture's centre where the player faces
  if (!opened && frames > 3) {
    opened = true;
    film.open({ still: new URL(M.still.local, ROOT).href, video: new URL(M.film.local, ROOT).href, camera, session, refSpace: renderer.xr.getReferenceSpace(),
      title: F.title(M.film), kind: 'preview', autoplay: AUTOPLAY, endHoldS: 1e9,
      labels: { close: 'Back to homepage', still: F.still, playing: F.title(M.film), ended: 'Replay, or back to the homepage', closing: 'Back to the homepage…' },
      onDone: ({ why }) => { log('film closed', why); xlog.add('film-closed', why); if (why === 'close' || why === 'auto') goHome('the card'); } });
    log('film opened', `${KEY}${AUTOPLAY ? ' autoplay' : ' on its still'}`); xlog.add('film-opened', `${KEY}${AUTOPLAY ? '' : ' (still: press Play)'}${LAYERS ? '' : ' (no media layer)'}${MUTED ? ' (muted)' : ''}${VDOM ? ' (video in page)' : ''}`); xlog.flag('film');
  }
  pointRays(); buttons();
  film.update(camera, dt);
  if (film.card.visible) {   // the status panel just under the card, facing as it does
    SP.mesh.visible = true; SP.mesh.position.copy(film.card.position); SP.mesh.quaternion.copy(film.card.quaternion);
    SP.mesh.position.y -= (0.36 + 0.9 * (SP.H / SP.W - 150 / 1024) / 2) * film.card.scale.y + 0.02; SP.mesh.scale.setScalar(film.card.scale.x);
  } else SP.mesh.visible = false;
  if (t - SP.last > 1000) { SP.last = t; drawStatus(); }
  // (r21, 2026-12-07) the headset's eye cameras keep their own layers in this three.js (not the camera's): the film's layer
  // is switched on in them, as the game's filmLayers does. Without it the eyes drew the card but not the film (black)
  if (renderer.xr.isPresenting) { const xc = renderer.xr.getCamera(); for (const c of [xc, ...(xc.cameras || [])]) if (!c.layers.isEnabled(FILM_LAYER)) c.layers.enable(FILM_LAYER); }
  renderer.render(scene, camera);
});

// a session's end (Back, B/Y, the system menu, a lost context, a failed setup): only the page's current session resets the page
owner.onEnd = ({ current, id }) => {
  if (!current) { log('session ended', `#${id} (not the current one)`); paint(); return; }
  log('session ended', `#${id}`); try { film.closeNow('session'); } catch (e) { /* */ }
  session = null; opened = false; frames = 0; presses.clear(); hoverBySrc.clear();
  renderer.domElement.style.display = 'none'; paint();
};

async function enterVR(via = 'button') {
  if (ctxLost || owner.state === 'unconfirmed') { xlog.add('reload', ctxLost ? 'graphics context lost' : 'the last session did not confirm its end'); location.reload(); return; }
  if (!M.film) return;
  log('enter VR', via);
  // hands asked for, never required; 'layers' only with ?layers=1 (r23), so the film can be a media layer drawn by the headset itself
  const r = await owner.enter({ optionalFeatures: ['local-floor', 'hand-tracking', ...(LAYERS ? ['layers'] : [])] }, via);
  if (r.ok && !r.already && r.session !== session) {
    session = r.session; opened = false; frames = 0; leaving = false; hookInput(session);
    renderer.domElement.style.display = 'block';
    log('session', `#${r.id} features ${(session.enabledFeatures || []).join(',') || '-'}`);
  } else if (!r.ok) { errors.push(`VR: ${errMsg(r.error)}`); log('enter VR failed', errMsg(r.error)); }
  paint();
}

$('enter').addEventListener('click', () => enterVR('button'));
$('retry').addEventListener('click', async () => { log('retry', ''); await recheck(); await checks(); });
$('home').addEventListener('click', (e) => { e.preventDefault(); goHome('the page'); });
// a session the browser grants by itself (WebXR navigation): entered once the media are found (the owner lets only one
// attempt run, whoever asks: a click at the same moment joins it)
navigator.xr?.addEventListener?.('sessiongranted', () => {
  xlog.add('sessiongranted', `state ${owner.state}`); log('sessiongranted', '');
  let n = 0; const go = () => (ctxLost || ++n > 100 ? xlog.add('sessiongranted-dropped', ctxLost ? 'graphics context lost' : 'the media were not found in 30 s') : M.film && M.still ? enterVR('sessiongranted') : setTimeout(go, 300)); go();
});
// a lost graphics context: nothing can be drawn into the headset any more. The session the page owns (or is starting) is ended,
// the log kept; the page says so and offers a reload
renderer.domElement.addEventListener('webglcontextlost', () => {
  if (leaving) return;
  ctxLost = true; xlog.add('ctx-lost', `session ${owner.state}`); log('graphics context lost', owner.state);
  owner.end('graphics context lost').then(() => paint());
  paint();
});
renderer.domElement.addEventListener('webglcontextrestored', () => { xlog.add('ctx-restored', ''); paint(); });
// (r23) a session still running when this page goes (the Meta button's homepage, a link, the tab closed) is ended here: this page
// never hands its session on (Back ends it first), and one left running keeps the next page from entering VR ("an immersive
// experience is already running", the author's Quest r22). The game keeps its own across its scene jumps (sessiongranted): not there
addEventListener('pagehide', () => { const st = owner.state; xlog.add('pagehide', `session ${st}`); if (st === 'active' || st === 'starting') { try { owner.end('the page is going (pagehide)'); } catch (e) { /* the page is going */ } } });

window.__view360 = { log: LOG, xlog, owner, M, BUILD, key: KEY, film, renderer, camera, scene, rays, enterVR, goHome, onEdge,
  diag: () => ({ key: KEY, build: { ...BUILD }, media: { film: M.film?.id || null, still: M.still?.id || null, stillOk: M.stillOk, videoOk: M.videoOk, err: M.err },
    xr: { ok: xrOk, presenting: renderer.xr.isPresenting, frames, ...owner.diag(), ctxLost }, film: film.diag(), errors: errors.slice(), log: LOG.slice(-30), xlog: xlog.cur.ev.slice(-30) }) };

// whether the browser offers immersive VR (asked again by Retry: a headset browser can be slow to say)
async function recheck() { try { xrOk = navigator.xr ? await navigator.xr.isSessionSupported('immersive-vr') : false; } catch (e) { xrOk = false; } log('xr support', String(xrOk)); return xrOk; }
window.__view360.recheck = recheck;
log('start', `${KEY} build ${BUILD.id}`);
(async () => { await recheck(); await checks(); })();
