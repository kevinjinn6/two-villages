// The map jump between two stops (the author, 2026-11-17: "can we build the jump to shek tsai leng?"), drawn live over
// the key map's present-day base (game/assets/keymap/, the same map as the notebook's Map tab), timed to its score.
// gp-nt-code, note_by: claude. DRAFT: CLAUDE.md section 1 has cut scenes as pre-rendered Blender video; this one is
// drawn in the page from the key map instead (crisp at any size, no video to ship), to be recorded to video if the
// author prefers the rule. Analogue tier: the route is a drawing, not a path anyone took.
//
// The score (media manifest cs_map_jump_gardens_stl = stl_jump_handover_v2, docs/stl_sound_plan.md section 7): the
// Cantopop's call (A, F#) at 7.5 s, the tape sagging from 15 s, the stuck voice at 18.75 s, where the map hands over to
// the scene and the arrival card goes up. The picture follows the audio's clock, so the two stay together.
//
//   0 - 1.2 s   the gardens, close (fade in from black)
//   1.2 - 7 s   up and out until both stops are in view
//   7.5 - 14.5  the route drawn from the gardens to the lane head, the arrow travelling along it
//   15 - 18.4   down into the lane head as the tape sags: the map sinks under a grey-green wash
//   18.75 s     the handover: the map fades to the scene (1.2 s)
// Esc, Space or a click skips to the handover (the score jumps there too).
//
// FILM mode (2026-11-25, the author approved the rendered film cs-map-jump-gardens-stl, questions 15-16: "all yes"): with
// `film: { src, duration }` the pre-rendered Blender film plays in place of the drawn map (CLAUDE.md section 1: cut
// scenes are pre-rendered video). The score starts (hand - duration) s in, so its handover lands on the film's last
// frame (the film's end pose is the scene's start view); the video follows the score's clock. If the video can't start
// within 5 s, the drawn map plays instead.

const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (u * 6 - 15) + 10));
const lerp = (a, b, u) => a + (b - a) * u;

export async function runMapJump({ keymap, sound, stage, slot, from, to, toStop, hand = 18.75, out = 1.2, onHandover, film = null }) {
  const D = keymap.data, era = 'present', stops = D.stops[era];
  const A = from || stops[0].at, B = to;   // map metres (x east, y south of the extent's corner)
  let video = null, lead = 0;
  if (film?.src && film.duration > 0 && film.duration <= hand) {
    const v = document.createElement('video');
    v.src = film.src; v.muted = true; v.playsInline = true; v.preload = 'auto';
    Object.assign(v.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', objectFit: 'cover', zIndex: 90, background: '#000', cursor: 'pointer' });
    stage.appendChild(v);
    const ok = await Promise.race([new Promise((r) => { v.addEventListener('canplaythrough', () => r(true), { once: true }); v.addEventListener('error', () => r(false), { once: true }); v.load(); }),
      new Promise((r) => setTimeout(() => r(false), 5000))]);
    if (ok) { video = v; lead = hand - film.duration; }
    else { console.warn(`map jump: film ${film.src} would not load; the drawn map instead`); v.remove(); }
  }
  const cv = video || document.createElement('canvas'); cv.className = 'mapjump';
  if (!video) {
    Object.assign(cv.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: 90, background: keymap.pal(era).base.bg, cursor: 'pointer' });
    stage.appendChild(cv);
  }
  const ctx = video ? null : cv.getContext('2d');

  // the score: through the game's own audio graph (one AudioContext carries it into the scene)
  let src = null, gain = null, t0 = performance.now() / 1000, audio = false;
  try {
    sound.unlock();
    let buf = sound.buffers?.[slot]?.[0];
    if (!buf && sound.entries?.[slot]?.local) {
      const p = sound.entries[slot].local;
      buf = await Promise.race([sound._decode(p).catch(() => sound._decode(p.replace(/\.m4a$/, '.wav'))), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 4000))]);
    }
    if (buf && sound.ctx) {
      const c = sound.ctx;
      const start = (offset) => {
        const s = c.createBufferSource(), g = c.createGain(); s.buffer = buf; g.gain.value = sound.volumeOf?.(slot) ?? 0.8;
        s.connect(g).connect(sound.out); s.start(c.currentTime, offset); return [s, g];
      };
      if (c.state !== 'running') await Promise.race([c.resume().catch(() => null), new Promise(r => setTimeout(r, 400))]);
      if (c.state === 'running') { [src, gain] = start(lead); t0 = c.currentTime - lead; audio = { c, start }; }
      else console.warn('map jump: audio not allowed yet (no gesture); timed by the clock, silent');
    }
  } catch (e) { console.warn(`map jump: no score (${e.message || e}); timed by the clock`); }
  if (!audio) t0 = performance.now() / 1000 - lead;
  if (video) video.play().catch(() => null);
  const clock = () => (audio ? audio.c.currentTime : performance.now() / 1000) - t0;

  // the camera: (centre, px per metre) keys, eased; the route's fit from the window's size
  const W = () => cv.clientWidth, H = () => cv.clientHeight;
  const dAB = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const fit = () => Math.min(W(), H()) * 0.6 / dAB;
  const mid = [lerp(A[0], B[0], 0.5), lerp(A[1], B[1], 0.5)], near = [lerp(A[0], B[0], 0.8), lerp(A[1], B[1], 0.8)];
  const keys = () => [[0, A, 3.2], [1.2, A, 3.2], [7.0, mid, fit()], [14.5, near, fit() * 1.7], [18.4, B, 7.5]];
  const camera = (t) => {
    const K = keys();
    if (t >= K[K.length - 1][0]) { const k = K[K.length - 1]; return [k[1][0], k[1][1], k[2]]; }
    let i = 0; while (t > K[i + 1][0]) i++;
    const [ta, ca, sa] = K[i], [tb, cb, sb] = K[i + 1], u = smooth((t - ta) / (tb - ta));
    return [lerp(ca[0], cb[0], u), lerp(ca[1], cb[1], u), Math.exp(lerp(Math.log(sa), Math.log(sb), u))];
  };
  const travel = (t) => smooth((t - 7.5) / 7.0);   // 0 at the gardens, 1 at the lane head
  const heading = Math.atan2(B[0] - A[0], -(B[1] - A[1]));
  const S = keymap.cfg.shared, C = keymap.pal(era), gold = '#d9a520';

  let skipped = false, handed = false, done = false;
  const skip = () => {
    if (skipped || clock() >= hand) return;
    skipped = true;
    if (audio && src) {   // the score jumps to the handover: the Cantopop out, the stuck voice in from there
      const c = audio.c, oldG = gain, oldS = src;
      oldG.gain.setTargetAtTime(0.0001, c.currentTime, 0.12); setTimeout(() => { try { oldS.stop(); } catch (e) { /* stopped */ } }, 800);
      [src, gain] = audio.start(hand - 0.3);
      const v = gain.gain.value; gain.gain.setValueAtTime(0.0001, c.currentTime); gain.gain.setTargetAtTime(v, c.currentTime, 0.15);
      t0 = c.currentTime - (hand - 0.3);
    } else t0 = performance.now() / 1000 - hand;
    if (video) { video.pause(); video.currentTime = Math.max(0, video.duration - 0.05); }   // the last frame: the scene's start view
  };
  const onKey = (e) => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); skip(); } };
  addEventListener('keydown', onKey, true);
  cv.addEventListener('pointerdown', skip);

  return new Promise((resolve) => {
    const frame = () => {
      if (done) return;
      const t = clock();
      if (video) {   // the film follows the score's clock: re-synced if it drifts by more than 0.3 s, never while a seek is
        // still under way and at most once a second (re-seeking every frame on a busy machine kept it at 0 s, 2026-11-25)
        const want = t - lead, now = performance.now();
        if (!skipped && !video.seeking && want > 0.5 && want < video.duration - 0.3 && Math.abs(video.currentTime - want) > 0.3
            && now - (video._lastSync || 0) > 1000) { video._lastSync = now; video.currentTime = want; }
        if (t < hand) cv.style.opacity = String(Math.min(1, Math.max(0, (t - lead) / 0.4)));   // in from black, then held at 1
        return handoff(t);
      }
      const w = W(), h = H(), dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      const [cx, cy, s] = camera(t);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
      ctx.save(); ctx.translate(w / 2, h / 2); ctx.scale(s, s); ctx.translate(-cx, -cy); ctx.imageSmoothingQuality = 'high';
      keymap.drawBase(ctx, cx - w / 2 / s - 2, cy - h / 2 / s - 2, cx + w / 2 / s + 2, cy + h / 2 / s + 2);
      ctx.restore();
      const proj = ([x, y]) => [w / 2 + (x - cx) * s, h / 2 + (y - cy) * s];
      const u = travel(t), P = [lerp(A[0], B[0], u), lerp(A[1], B[1], u)];
      keymap.drawStops(ctx, stops.map(o => ({ ...o, here: u >= 1 ? o.n === toStop : o.n === 1 })), proj, s, era);
      for (const p of D.pois) { const [x, y] = proj(p.at); keymap.drawPoi(ctx, x, y, 0.9); }
      if (u > 0) {   // the route so far, gold over the dotted journey
        const [ax, ay] = proj(A), [px, py] = proj(P);
        ctx.save(); ctx.setLineDash([9, 7]); ctx.lineCap = 'round'; ctx.lineWidth = 3.5; ctx.strokeStyle = gold;
        ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 3; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(px, py); ctx.stroke(); ctx.restore();
      }
      const names = new Set(stops.map(o => o.name));   // a stop's name on its stop only, as the Map tab
      const items = D.labels[era].filter(l => l.kind !== 'road' && l.kind !== 'water' && !(l.kind === 'village' && names.has(l.text))).map(l => ({ ...l }));
      for (const o of stops) items.push({ text: o.name, zh: o.zh ?? null, at: [o.at[0], o.at[1] + o.r + 26 / s], kind: 'stop', pr: 12, angle: 0 });
      const k = Math.max(0.9, Math.min(1.25, s / 1.6));
      keymap.drawLabels(ctx, items, proj, k, 0, (x, y) => x > 8 && y > 8 && x < w - 8 && y < h - 8, era, 'both');
      const [mx, my] = proj(P); keymap.drawArrow(ctx, mx, my, u > 0 ? heading : 0, 1.25, era);
      // sinking under water with the tape (15 s on): a grey-green wash, the colour drained, a little blur
      const sink = smooth((t - 15) / 3.75);
      if (sink > 0) { ctx.fillStyle = `rgba(44, 66, 62, ${0.32 * sink})`; ctx.fillRect(0, 0, w, h); }
      cv.style.filter = sink > 0 ? `saturate(${1 - 0.45 * sink}) blur(${(1.4 * sink).toFixed(2)}px)` : '';
      if (t < 0.9) { ctx.fillStyle = `rgba(0,0,0,${1 - t / 0.9})`; ctx.fillRect(0, 0, w, h); }   // in from black
      return handoff(t);
    };
    const handoff = (t) => {
      if (t >= hand && !handed) { handed = true; cv.style.pointerEvents = 'none'; onHandover?.(); }
      if (t >= hand) cv.style.opacity = String(Math.max(0, 1 - (t - hand) / out));
      if (t >= hand + out) {
        done = true; cv.remove(); removeEventListener('keydown', onKey, true);
        resolve({ audio: !!audio, skipped });
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}
