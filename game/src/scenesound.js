// A scene's spot sounds, placed in the world (docs/stl_sound_plan.md beats 2-11 and section 4 items 5, 7, 8, 10; Shek Tsai
// Leng, 2026-11-25, note_by: claude). The scene file's sound: block says what plays where and on what:
//
//   sound:
//     cues:     { discovery: bellcue_c_done, ... }   a slot played in place of another, in this scene (the author's choice, 2026-11-28)
//     volumes:  { <slot>: 0.1, ... }                 slot volumes for this scene (as ui_style.yaml sound.volumes)
//     gain:     every emitter's gain times this (the scene's spots kept in step with its music's gain)
//     emitters: <name>: { kind, slot | alternate: [slots], at, state, if, gain, ref_m, max_m, lp_hz, pan_max, ... }
//       kind loop     a loop at a place, always running in its state; gain by distance (the trickle by her door)
//            spells   a loop in spells: on for on_s [min, max], then off for off_s [min, max] (the truck idling)
//            every    one-shots (or a loop slot played for dur_s) every every_s [min, max] while the player is within near_m,
//                     the first first_s after coming near; alternate: never the same slot twice running (the Y1 gate)
//            arrive   a one-shot when a route's body (route: <who>) comes within within_m of the marker at; cooldown_s
//                     [min, max]; chance (never every loop: the movers at the van)
//            steps    (2026-11-28) a GENERATED slot (sound.js) at each visible body of the routes named in routes: { <who>:
//                     { heavy: true | loaded, bags, surface } }, one every step_m that body walks (other people's footsteps;
//                     heavy: loaded = only while it carries its box); within max_m only
//            wheel    (2026-11-28) a generated slot for a body that rolls a wheel (routes: { <who>: {} }): a stretch of chunk_s
//                     seconds at a time, at the speed the body was measured to move (o.secs, o.t0, o.mps: the walked
//                     bicycle's freewheel), nothing below min_mps (he stops, it stops)
//            hold     (2026-11-28) a generated HELD slot (sound.js HOLDS: the taxi's idle, the wind) running while it belongs, at
//                     its place (or, with no at, everywhere: a bed); its level the slot's volume times gain (not times sound.gain);
//                     in_s its fade in. from: swap (state b only): it starts under the emptying's fade, at the swap, not at settled;
//                     duck_talk_db (a bed only): stepped back that much while a conversation or a read is open
//       at        a marker, a cast id (its body), path_<who>_end (a route's last point) or a node of the scene model (its
//                 box's centre): where the sound is;
//                 or bearing_deg + dist_m: far off that way from wherever the listener is (the works)
//       state     a | b | any (default a): the scene state it belongs to (a = the scene as built)
//       rate      (kind every) a playback rate, or [min, max] at random each time; default the manifest entry's playback_rate
//       quiet_talking  true: no new one-shot while a conversation or a read is open (her tape: she is talking)
//       keep_timer     true (every): the wait after a play holds even if the player leaves near_m and comes back (the gate dog: once, then 90 s)
//     on_flag:  [{ flag, play | [slot, {slot, after_s}], at, gain, ref_m, max_m }]   a one-shot as a flag is set (the crate).
//               A generated slot (no file; sound.js) plays too, at its own volume times the item's gain (default 1), placed by
//               playRecipe (at: player = in the middle). switch: <page parameter> with was: [...]: ?<parameter>=0 plays was
//               instead (the sounds as they were, to compare)
//     rev:      { slot, at, rate, gain, in_s, hold_s, idle, idle_out_s }   the engine revving as the early exit is taken (zone
//               sound engine: rev); idle: the emitter of the engine's idle, faded out over idle_out_s as the rev comes in
//     item_cue: true   (or the page's ?stlgive=bell) a thing given plays cues.item_get, not the raw item_jingle (on trial, 2026-11-28)
//     item_duck: [secs, dB]   the music and floor step back under the raw item jingle (test_scene.js giveItem)
//
// The distance model (plan item 5): gain = gain x min(1, ref_m / d), faded to nothing over the last quarter of max_m; air
// absorption as a low-pass (16 kHz - 450 Hz per metre, never under 1.8 kHz) under the emitter's own lp_hz (a wall); a stereo
// pan from the listener's facing. Every source runs through a BiquadFilter and a StereoPannerNode into the game's output.
// Scene events (test_scene.js sceneEvent): state b's begin stops every emitter (loops out over 2 s) and starts nothing new;
// its settled phase starts state b's; a leave stops everything; back (the stand-in's way back) resumes.

const rand = (r) => (Array.isArray(r) ? r[0] + Math.random() * (r[1] - r[0]) : (r ?? 0));

export class SceneSound {
  // where(name) -> {x, y, z} | null; listener() -> { pos, yaw }; test(cond) -> bool; talking() -> bool;
  // bodies(route) -> [{x, y, z}]: the positions of a route's visible bodies; people(route) -> [{ key, pos, loaded }]: the same
  // bodies with a key each and whether they carry their load now (kind steps, wheel)
  constructor({ sound, cfg, where, listener, test, talking, bodies, people, state = 'a', warn = console.warn }) {
    this.sound = sound; this.cfg = cfg || {}; this.where = where; this.listener = listener; this.test = test || (() => true);
    this.talking = talking || (() => false); this.bodies = bodies || (() => []); this.people = people || (() => []); this.warn = warn;
    this.q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    this.swapped = false;         // the emptying's swap has happened (an emitter with from: swap may start)
    this.state = state;           // a | leaving | b
    this.paused = false;          // after a leave (the stand-in card), until back
    this.em = Object.entries(this.cfg.emitters || {}).map(([name, c]) => ({ name, c, live: null, next: null, last: null, inside: new Set(), on: false }));
    this.flagsSeen = new Set();
    this.log = [];                // what played, for the checks: [{ t, name, slot, d, gain }]
    if (this.cfg.cues) sound.alias = { ...(sound.alias || {}), ...this.cfg.cues };
    if (this.cfg.volumes) Object.assign(sound.volumes, this.cfg.volumes);
    // ON TRIAL (the author, 2026-11-28, on a thing handed over or picked up: "so far the plain jingle better, unless you can
    // improve the something given above"): the scene's raw item jingle stays the plain one; ?stlgive=bell (or the scene
    // file's sound.item_cue: true) plays the scene's own "given" cue (cues.item_get) there instead, to compare
    // DECIDED (the author, 2026-11-28, after hearing the rising and the falling test: "go with C as recommended for sound with
    // the notes an octave lower"): item_cue: true in the scene file; ?stlgive=plain plays the plain jingle there, to compare
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('stlgive') : null;
    if ((this.cfg.item_cue ? q !== 'plain' : q === 'bell') && this.cfg.item_jingle && this.cfg.cues?.item_get) sound.rawAlias = { ...(sound.rawAlias || {}), [this.cfg.item_jingle]: this.cfg.cues.item_get };
  }

  get ctx() { return this.sound.ctx; }

  _pos(name) { const p = this.where(name); if (!p) this.warn(`sound: no place called ${name}`); return p; }

  _far(c) {
    const L = this.listener(), r = (c.bearing_deg * Math.PI) / 180, D = c.dist_m ?? 400;
    return { x: L.pos.x + Math.sin(r) * D, y: L.pos.y, z: L.pos.z - Math.cos(r) * D };
  }

  _dist(p) { const L = this.listener(); return Math.hypot(p.x - L.pos.x, p.z - L.pos.z); }

  // the gain, low-pass and pan of a source at p, for the emitter settings c
  _place(p, c) {
    const L = this.listener(), d = Math.max(0.1, Math.hypot(p.x - L.pos.x, p.z - L.pos.z));
    const ref = c.ref_m ?? 3, max = c.max_m ?? 25;
    const edge = Math.max(0, Math.min(1, (max - d) / (max * 0.25)));
    const g = (c.gain ?? 0.05) * (this.cfg.gain ?? 1) * Math.min(1, ref / d) * edge;
    const lp = Math.min(c.lp_hz ?? 20000, Math.max(1800, 16000 - 450 * d));
    const rx = Math.cos(L.yaw), rz = -Math.sin(L.yaw);   // the listener's right (it looks along -sin yaw, -cos yaw)
    const pan = (c.pan_max ?? 0.75) * ((p.x - L.pos.x) * rx + (p.z - L.pos.z) * rz) / d;
    return { d, g, lp, pan };
  }

  _take(slot, avoid) {
    const takes = this.sound.buffers[slot];
    if (!takes?.length) return null;
    let i = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && takes[i] === avoid) i = (i + 1) % takes.length;
    return takes[i];
  }

  // a source at p: buffer -> gain -> low-pass -> pan -> out. loop: keep it going (stop() fades it). Returns the voice
  _voice(slot, p, c, { loop = false, at = 0, fadeIn = 0.02, rate = 1, avoid = null } = {}) {
    const c0 = this.ctx; if (!c0) return null;
    const buf = this._take(slot, avoid);
    if (!buf) return null;
    const t = c0.currentTime + 0.02 + at, src = c0.createBufferSource(), g = c0.createGain(), lp = c0.createBiquadFilter(), pn = c0.createStereoPanner();
    src.buffer = buf; src.loop = loop; src.playbackRate.value = rate;
    lp.type = 'lowpass';
    const P = p ? this._place(p, c) : { g: (c.gain ?? 0.05) * (this.cfg.gain ?? 1), lp: c.lp_hz ?? 20000, pan: c.pan ?? 0, d: 0 };
    lp.frequency.value = P.lp; pn.pan.value = Math.max(-1, Math.min(1, P.pan));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(Math.max(0.0001, P.g), t + fadeIn);
    src.connect(g).connect(lp).connect(pn).connect(this.sound.out);
    src.start(t, loop ? Math.random() * buf.duration : 0);
    const v = { slot, src, g, lp, pn, p, c, buf, loop, ends: loop ? Infinity : t + buf.duration / rate + 0.1, level: P.g, fadeUntil: t + fadeIn };
    src.onended = () => { try { pn.disconnect(); } catch (e) { /* gone */ } };
    this.log.unshift({ t: +c0.currentTime.toFixed(2), slot, d: +P.d.toFixed(1), gain: +P.g.toFixed(4) });
    this.log.length = Math.min(this.log.length, 40);
    return v;
  }

  _follow(v) {   // the listener moved: keep a playing source's gain, low-pass and pan in step
    const t = this.ctx.currentTime;
    if (!v.p || t < v.fadeUntil) return;   // its fade-in runs first
    const P = this._place(v.p, v.c);
    v.level = P.g;
    v.g.gain.setTargetAtTime(Math.max(0.0001, v.level), t, 0.12);
    v.lp.frequency.setTargetAtTime(P.lp, t, 0.12);
    v.pn.pan.setTargetAtTime(Math.max(-1, Math.min(1, P.pan)), t, 0.12);
  }

  _stop(v, fade = 2) {
    if (!v) return;
    const t = this.ctx.currentTime;
    v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(Math.max(0.0001, v.g.gain.value), t);
    v.g.gain.linearRampToValueAtTime(0.0001, t + fade);
    try { v.src.stop(t + fade + 0.05); } catch (e) { /* stopped */ }
    v.stopping = true;
  }

  // a one-shot now (or after_s) at a place: a slot or an { slot, after_s, gain } item
  playAt(item, at, c = {}) {
    const it = typeof item === 'string' ? { slot: item } : item;
    if (!this.sound.buffers[it.slot] && !this.sound.entries?.[it.slot]?.local) {
      // a GENERATED slot (sound.js, no file; her crate's pots, 2026-11-28): its own volume times the item's gain, after after_s;
      // at the player: in the middle; elsewhere placed (playRecipe)
      const go = () => {
        if (!this.ctx || this.paused) return;
        if (at === 'player' || !at) {
          this.sound.play(it.slot, { gain: it.gain ?? 1 });
          this.log.unshift({ t: +this.ctx.currentTime.toFixed(2), slot: it.slot, d: 0, gain: it.gain ?? 1 }); this.log.length = Math.min(this.log.length, 40);
        } else { const p = this._pos(at); if (p) this.playRecipe(it.slot, p, { ref_m: c.ref_m, max_m: c.max_m, gain: it.gain ?? 1 }); }
      };
      if (it.after_s) setTimeout(go, it.after_s * 1000); else go();
      return true;
    }
    const p = at === 'player' || !at ? null : this._pos(at);
    const cc = { ...c, ...it };
    if (!p && at === 'player') { cc.pan = 0; }
    return this._voice(it.slot, p, cc, { at: it.after_s ?? 0 });
  }

  // a GENERATED slot (a sound.js recipe, no file) at a place, now: the same law of distance and side as a file source
  // (min(1, ref_m / d), faded out over the last quarter of max_m; the pan from the listener's facing), played through
  // Sound.play with its gain and pan. Its level is the slot's own volume (ui_style.yaml sound.volumes) times c.gain
  // (default 1); the scene's sound.gain is for the file spots and is not applied. No low-pass: for small sounds heard
  // within a few metres (the dog's sniffs and huff, 2026-11-28). opts: passed on to the recipe. Nothing while the page is
  // left, or (c.quiet_talking) while a conversation or a read is open
  playRecipe(slot, p, c = {}, opts = {}) {
    if (!this.ctx || this.ctx.state !== 'running' || this.paused || !p || (c.quiet_talking && this.talking())) return false;
    const P = this._place(p, { ...c, gain: (c.gain ?? 1) / (this.cfg.gain ?? 1) });
    if (!(P.g > 0.0005)) return false;
    this.sound.play(slot, { ...opts, gain: P.g, pan: P.pan });
    this.log.unshift({ t: +this.ctx.currentTime.toFixed(2), slot, d: +P.d.toFixed(1), gain: +P.g.toFixed(4) });
    this.log.length = Math.min(this.log.length, 40);
    return true;
  }

  // a generated HELD slot (sound.js HOLDS) at p (or everywhere, with no p): the voice update/_follow/_stop work on
  _held(slot, p, c) {
    const c0 = this.ctx; if (!c0) return null;
    const cc = { ...c, gain: (c.gain ?? 1) / (this.cfg.gain ?? 1) };   // its level: the slot's volume x gain, as playRecipe's
    const g = c0.createGain(), lp = c0.createBiquadFilter(), pn = c0.createStereoPanner();
    lp.type = 'lowpass';
    const P = p ? this._place(p, cc) : { g: c.gain ?? 1, lp: c.lp_hz ?? 20000, pan: 0, d: 0 };
    const t = c0.currentTime + 0.02, fadeIn = c.in_s ?? 2;
    lp.frequency.value = P.lp; pn.pan.value = Math.max(-1, Math.min(1, P.pan));
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(Math.max(0.0001, P.g), t + fadeIn);
    g.connect(lp).connect(pn).connect(this.sound.out);
    const h = this.sound.hold(slot, g);
    if (!h) { try { pn.disconnect(); } catch (e) { /* gone */ } return null; }
    this.log.unshift({ t: +c0.currentTime.toFixed(2), slot, d: +P.d.toFixed(1), gain: +P.g.toFixed(4) }); this.log.length = Math.min(this.log.length, 40);
    const src = { stop: (at) => { h.stop(at); setTimeout(() => { try { pn.disconnect(); } catch (e) { /* gone */ } }, Math.max(0, at - c0.currentTime) * 1000 + 3000); } };
    return { slot, h, src, g, lp, pn, p, c: cc, loop: true, ends: Infinity, level: P.g, fadeUntil: t + fadeIn };
  }

  // other people moving (kind steps: one sound every step_m a body walks; kind wheel: a stretch of a wheel's sound every chunk_s
  // while a body moves, at the speed measured): each visible body of each route in c.routes, at its place. The distance is the
  // body's own, frame to frame (a jump over 2 m: a route starting again out of sight, no step)
  _movers(E, c, now) {
    const seen = E.track ||= new Map(), step = c.step_m ?? 0.75;
    for (const [route, o] of Object.entries(c.routes || {})) for (const b of this.people(route) || []) {
      const p = b.pos, T = seen.get(b.key);
      if (!T) { seen.set(b.key, { x: p.x, z: p.z, d: 0, side: 0, t: now, w: 0 }); continue; }
      const dd = Math.hypot(p.x - T.x, p.z - T.z); T.x = p.x; T.z = p.z;
      if (dd > 2) { T.d = 0; T.t = now; continue; }
      T.d += dd;
      if (c.kind === 'steps') {
        if (T.d < step) continue;
        T.d -= step; T.side ^= 1;
        if (this._dist(p) < (c.max_m ?? 9)) this.playRecipe(c.slot, p, c, { side: T.side, heavy: o?.heavy === 'loaded' ? !!b.loaded : !!o?.heavy, bags: !!o?.bags, surface: o?.surface });
      } else {
        const dt = now - T.t;
        if (dt < (c.chunk_s ?? 0.25)) continue;
        const mps = T.d / dt; T.t = now; T.d = 0;
        if (mps > (c.min_mps ?? 0.2) && this._dist(p) < (c.max_m ?? 10)) this.playRecipe(c.slot, p, c, { secs: dt, t0: T.w / mps, mps });
        T.w += mps * dt;   // the wheel's distance: the next stretch's ticks follow on from this one's
      }
    }
  }

  _belongs(c) {
    const s = c.state || 'a';
    const inState = s === 'any' || s === this.state || (s === 'b' && c.from === 'swap' && this.state === 'leaving' && this.swapped);
    return !this.paused && inState && this.test(c.if);
  }

  update() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    for (const E of this.em) {
      const c = E.c, ok = !E.off && this._belongs(c);   // E.off: stopped by an event until 'back' (the taxi's idle under the rev)
      if (E.live && !E.live.stopping && now > E.live.ends) E.live = null;
      if (!ok) { if (E.live && !E.live.stopping) { this._stop(E.live, 2); E.live = null; } E.next = null; E.on = false; continue; }
      // bearing_deg (a far source with no marker of its own: the works, WNW): a point dist_m away that way from the listener
      // (x east, z south; the bearing clockwise from north)
      const P = c.bearing_deg != null ? this._far(c) : (E.p || (E.p = c.at ? this._pos(c.at) : null));
      if (c.kind === 'loop') {
        if (!E.live) E.live = this._voice(c.slot, P, c, { loop: true, fadeIn: c.in_s ?? 2 });
        else this._follow(E.live);
      } else if (c.kind === 'hold') {
        if (this.sound.off?.has(c.slot)) continue;   // switched off on the page (sound.switches): not asked for again each frame
        if (!E.live) E.live = this._held(c.slot, P, c);
        else {
          if (E.live.p) this._follow(E.live);
          else if (c.duck_talk_db != null && now > E.live.fadeUntil) {   // a bed (no at): under a conversation it steps back (the wind)
            const k = this.talking() ? Math.pow(10, c.duck_talk_db / 20) : 1;
            if (k !== E.live.k) { E.live.k = k; E.live.g.gain.setTargetAtTime(Math.max(0.0001, E.live.level * k), now, 0.3); }
          }
          E.live.h.tick(now);
        }
      } else if (c.kind === 'steps' || c.kind === 'wheel') {
        this._movers(E, c, now);
      } else if (c.kind === 'spells') {
        if (E.next === null) { E.on = Math.random() < (c.start_on ?? 0.6); E.next = now + rand(E.on ? c.on_s : c.off_s) * (E.on ? 1 : 0.4); }
        if (now > E.next) {
          E.on = !E.on; E.next = now + rand(E.on ? c.on_s : c.off_s);
          if (!E.on && E.live) { this._stop(E.live, c.out_s ?? 1.5); E.live = null; }
        }
        if (E.on && !E.live) E.live = this._voice(c.slot, P, c, { loop: true, fadeIn: c.in_s ?? 1.5 });
        else if (E.live) this._follow(E.live);
      } else if (c.kind === 'every') {
        const near = P && this._dist(P) < (c.near_m ?? 15);
        if (!near) { E.next = null; if (E.live && c.dur_s && !E.live.stopping) { this._stop(E.live, 1); E.live = null; } continue; }
        if (E.next === null) E.next = Math.max(now + rand(c.first_s ?? c.every_s), c.keep_timer ? (E.cool ?? 0) : 0);   // keep_timer: leaving and coming back never cuts the wait short
        if (E.live) {
          if (E.live.loop && !E.live.stopping && now > E.live.until) { this._stop(E.live, c.out_s ?? 1.2); E.live = null; }
          else this._follow(E.live);
        }
        if (now > E.next && !E.live && !(c.quiet_talking && this.talking())) {
          const slots = c.alternate || [c.slot];
          let slot = slots[Math.floor(Math.random() * slots.length)];
          if (slots.length > 1 && slot === E.last) slot = slots[(slots.indexOf(slot) + 1) % slots.length];   // never twice running
          const dur = c.dur_s?.[slot];
          // rate (2026-11-25, the dogs): the emitter's own (a number, or [min, max] at random), else the manifest entry's playback_rate
          const rate = Array.isArray(c.rate) ? rand(c.rate) : (c.rate ?? this.sound.entries?.[slot]?.playback_rate ?? 1);
          const v = this._voice(slot, P, c, dur ? { loop: true, fadeIn: c.in_s ?? 0.8, rate } : { rate });
          if (v && dur) v.until = now + rand(dur);
          E.live = v; E.last = slot;
          E.next = E.cool = now + rand(c.every_s);
        }
      } else if (c.kind === 'arrive') {
        const M = P; if (!M || this._dist(M) > (c.max_m ?? 25)) { E.inside.clear(); continue; }   // out of earshot: no cooldown spent
        const ps = this.bodies(c.route) || [];
        ps.forEach((q, i) => {
          const inside = Math.hypot(q.x - M.x, q.z - M.z) < (c.within_m ?? 1.5);
          if (inside && !E.inside.has(i)) {
            E.inside.add(i);
            if ((E.next === null || now > E.next) && Math.random() < (c.chance ?? 0.6)) {
              const slots = c.alternate || [c.slot];
              let slot = slots[Math.floor(Math.random() * slots.length)];
              if (slots.length > 1 && slot === E.last) slot = slots[(slots.indexOf(slot) + 1) % slots.length];
              this._voice(slot, M, c, { at: c.delay_s ?? 0.6 });
              E.last = slot; E.next = now + rand(c.cooldown_s ?? [25, 40]);
            }
          } else if (!inside) E.inside.delete(i);
        });
      }
    }
    // a one-shot as a flag is set (seen set at load: no sound for what happened before the page opened)
    for (const F of this.cfg.on_flag || []) {
      const has = this.test(F.flag);
      if (has && !this.flagsSeen.has(F.flag)) {
        this.flagsSeen.add(F.flag);
        const list = F.switch && this.q?.get(F.switch) === '0' ? (F.was ?? []) : F.play;   // ?<switch>=0: as it was
        if (this._armed) for (const it of [].concat(list)) this.playAt(it, F.at, F);
      } else if (!has) this.flagsSeen.delete(F.flag);
    }
    this._armed = true;
  }

  stopAll(fade = 2) {
    for (const E of this.em) { if (E.live) this._stop(E.live, fade); E.live = null; E.next = null; E.on = false; }
    if (this.revVoice) { this._stop(this.revVoice, fade); this.revVoice = null; }
  }

  setState(s) { this.state = s; }

  // (the checks and the listening mix) an emitter's next event now: spells on, or the next one-shot due
  force(name, on = true) {
    const E = this.em.find((x) => x.name === name);
    if (!E || !this.ctx) return false;
    const now = this.ctx.currentTime;
    if (E.c.kind === 'spells') { E.on = !on; E.next = now; } else E.next = now;
    return true;
  }

  // the scene's events (test_scene.js sceneEvent)
  onSceneEvent(d) {
    if (d.kind === 'state' && d.state === 'b') {
      if (d.phase === 'begin') { this.state = 'leaving'; this.swapped = false; this.stopAll(2); }
      else if (d.phase === 'swap') this.swapped = true;   // (an emitter with from: swap starts now, under the fade)
      else if (d.phase === 'settled') { this.state = 'b'; for (const E of this.em) E.next = null; }
    } else if (d.kind === 'zone' && d.phase === 'action' && d.sound?.engine === 'rev' && this.cfg.rev) {
      const R = this.cfg.rev, c0 = this.ctx; if (!c0) return;
      // the engine's idle hands over to the rev (2026-11-28: the rev must not jump out of the idle): faded out over idle_out_s as
      // the rev fades in over in_s, and kept off (until 'back')
      const I = R.idle && this.em.find((x) => x.name === R.idle);
      if (I) { I.off = true; if (I.live) { this._stop(I.live, R.idle_out_s ?? 1.2); I.live = null; } }
      const v = this._voice(R.slot, R.at ? this._pos(R.at) : null, R, { loop: true, fadeIn: R.in_s ?? 0.6 });
      if (v) {
        const t = c0.currentTime;
        v.src.playbackRate.setValueAtTime(1, t); v.src.playbackRate.linearRampToValueAtTime(R.rate ?? 1.15, t + 1.2);
        v.g.gain.linearRampToValueAtTime(Math.max(0.0001, v.level * 10 ** ((R.up_db ?? 4) / 20)), t + 1.2);
        v.g.gain.setValueAtTime(Math.max(0.0001, v.level * 10 ** ((R.up_db ?? 4) / 20)), t + (R.hold_s ?? 3));
        v.g.gain.linearRampToValueAtTime(0.0001, t + (R.hold_s ?? 3) + 2);
        try { v.src.stop(t + (R.hold_s ?? 3) + 2.1); } catch (e) { /* stopped */ }
        this.revVoice = null;
      }
    } else if (d.kind === 'leave') { this.paused = true; this.stopAll(2); }
    else if (d.kind === 'back') { this.paused = false; for (const E of this.em) { E.next = null; E.off = false; } }
  }

  // what is playing now, for the checks: per emitter its slot and its current gain
  snapshot() {
    return {
      state: this.state, paused: this.paused,
      emitters: Object.fromEntries(this.em.map((E) => [E.name, E.live && !E.live.stopping
        ? { slot: E.live.slot, gain: +E.live.g.gain.value.toFixed(4), lp: Math.round(E.live.lp.frequency.value), pan: +E.live.pn.pan.value.toFixed(2), d: E.p ? +this._dist(E.p).toFixed(1) : null }
        : { off: true, next_in_s: E.next ? +(E.next - (this.ctx?.currentTime || 0)).toFixed(1) : null, d: E.p ? +this._dist(E.p).toFixed(1) : null }])),
      recent: this.log.slice(0, 12),
    };
  }
}
