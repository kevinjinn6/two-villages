// Sound slots. Every sound the game plays has a slot name (text_next, choice_move, blip_ch-farmer,
// test_bell ...) with an entry in media/manifest.json. If the entry has a "local" file, that file
// plays; until then a placeholder is generated here, in code. Volumes: ui_style.yaml "sound".
// The guidance and puzzle slots (guide pass, 2026-11-27): objective_new, puzzle_pick, puzzle_place, puzzle_right
// ({ step }), puzzle_wrong, puzzle_solved. play() is harmless for a name the game does not have (silent, one warning).
//
// Browsers only allow sound after the player has clicked or pressed a key: call unlock() then.

const VOLUME_GROUP = (slot) => (slot.startsWith('blip') ? 'blip' : slot.startsWith('footstep') ? 'footsteps' : slot.startsWith('bellcue') ? 'bellcue' : slot.startsWith('brush_') ? 'brush' : null);

export class Sound {
  // manifest: media/manifest.json (parsed), base: URL the manifest's local paths are relative to
  constructor({ style, manifest, base }) {
    this.style = style;
    this.entries = Object.fromEntries((manifest?.entries || []).map(e => [e.id, e]));
    this.base = base;
    this.buffers = {};
    this.ctx = null;
    this.master = style.sound?.master ?? 0.8;
    this.volumes = { ...(style.sound?.volumes || {}) };
    this.timeShiftStyle = style.sound?.time_shift_style || 'swell_field';
    this.log = [];       // last sounds played (the test page shows them)
    this.alias = {};     // a scene's own slot in place of another (scene file sound.cues; game/src/scenesound.js)
    this.tuneCents = 0;  // the scene's tuning for the bell (music.js: Shek Tsai Leng's stuck voice is 35 cents flat)
    this.bellLp = 3200;  // the bell's mute (its low-pass, Hz); lower where the music is under water (music.js)
    this.bellGain = 1;   // and its level there (Shek Tsai Leng's own task cue is one muted bell note: the puzzle's stay under it)
    this.at = {};        // when each slot last played (audio clock): the guidance sounds listen to the jingles
    this.unknown = new Set();   // names asked for that the game does not have (warned once each, silent)
    this.puzzleStep = 0; // how far up its scale the puzzle's bell has climbed (puzzle_right)
    this.rawAlias = {};  // a scene's own cue in place of its raw jingle (play(..., { raw: true }); scenesound.js ?stlgive=bell, on trial)
    this.duckBed = null; // (secs, db) => the scene's music and floor step back for a cue (music.js sets it; the bell cues' variant c)
    // a sound's SWITCH (2026-11-28): ui_style.yaml sound.switches { <slot>: <page parameter> }; ?<parameter>=0 leaves that slot
    // out (play and hold do nothing for it, and nothing is logged). The immersion sounds of 2026-11-28: ?steps=0, ?biketick=0 ...
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    this.off = new Set(Object.entries(style.sound?.switches || {}).filter(([, p]) => q?.get(p) === '0').map(([slot]) => slot));
    if (typeof window !== 'undefined') window.__gpSound = this;   // (the checks: play a slot and read the log from outside the page's code)
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.master;
      this.out.connect(this.ctx.destination);
      this._noise = this._makeNoise();
      this._loadFiles();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setMaster(v) { this.master = v; if (this.out) this.out.gain.value = v; }
  setVolume(group, v) { this.volumes[group] = v; }

  volumeOf(slot) {
    const e = this.entries[slot];
    const g = this.volumes[slot] ?? this.volumes[VOLUME_GROUP(slot)] ?? this.volumes[e?.role === 'cue' ? 'cue' : ''] ?? 0.6;
    return g;
  }

  async _decode(path) {
    const r = await fetch(new URL(path, this.base));
    if (!r.ok) throw new Error(r.status);
    return await this.ctx.decodeAudioData(await r.arrayBuffer());
  }

  async _loadFiles() {
    for (const e of Object.values(this.entries)) {
      if (e.kind !== 'sound' || !e.local) continue;
      const takes = [];
      for (const path of [].concat(e.local)) {
        try {
          takes.push(await this._decode(path));
        } catch (err) {
          // a browser without AAC (VS Code's built-in one) cannot decode .m4a: try a .wav copy beside it (local only)
          try { if (!/\.m4a$/.test(path)) throw err; takes.push(await this._decode(path.replace(/\.m4a$/, '.wav'))); }
          catch (err2) { console.warn(`sound ${e.id}: could not load ${path} (${err.message}); using the placeholder`); }
        }
      }
      if (takes.length) this.buffers[e.id] = takes;
    }
  }

  _makeNoise() {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  // a tone with an attack/decay envelope
  _tone(type, freq, t0, dur, peak, dest, { attack = 0.004, freqEnd } = {}) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    const k = this._retune || 1;   // (a whole recipe played in a scene's tuning: the bell cues' variant d)
    o.frequency.setValueAtTime(freq * k, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd * k, t0 + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(dest);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  }

  _noiseBurst(t0, dur, peak, dest, { type = 'bandpass', freq = 2000, q = 1, attack = 0.003, freqEnd } = {}) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = this._noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t0);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f).connect(g).connect(dest);
    s.start(t0, Math.random() * 0.5);
    s.stop(t0 + dur + 0.02);
  }

  // Play a slot by name. Harmless whatever the name: a name the game does not have plays nothing and warns once
  // (guide pass, 2026-11-27; it was a low square buzz); a recipe that throws is caught, so no sound can stop the game
  play(slot, opts) {
    opts = opts || {};
    if (typeof slot !== 'string' || !slot) return;
    const asked = slot;
    if (!opts.raw) slot = this.alias[slot] || slot;   // opts.raw: the game's own sound, past the scene's cue (the item jingle)
    else slot = this.rawAlias[slot] || slot;          // (unless a cue variant on trial stands in for that too)
    if (this.off.has(slot)) return;                   // switched off on the page (sound.switches)
    this.log.unshift(slot);
    this.log.length = Math.min(this.log.length, 8);
    if (!this.ctx) return;
    const recipe = this.buffers[slot] ? null : slot === 'time_shift'
      ? TIME_SHIFT[opts.style || this.timeShiftStyle] || TIME_SHIFT.swell
      : (Object.hasOwn(PLACEHOLDERS, slot) && PLACEHOLDERS[slot]) || null;
    if (!this.buffers[slot] && !recipe) {
      // a villager's blip slot has no recipe of its own (blip() makes it); a slot whose file is still loading is only late
      if (!slot.startsWith('blip') && !this.entries[slot]?.local && !this.unknown.has(slot)) { this.unknown.add(slot); console.warn(`sound: no sound called "${slot}" (nothing played)`); }
      return;
    }
    const t0 = this.ctx.currentTime + 0.005;
    const bus = this.ctx.createGain();
    bus.gain.value = this.volumeOf(slot) * (opts.gain ?? 1);
    // opts.pan (-1 left .. 1 right): a sound placed in the world, e.g. a sparrow's chirp from where the bird is (wildlife.js);
    // opts.pos {x,y,z}: the same place in 3D, used instead in a headset (spatial: below)
    this._route(bus, opts.pos, opts.pan, 12000);
    setTimeout(() => bus.disconnect(), 12000);
    try {
      if (this.buffers[slot]) this._playTake(slot, bus, t0);
      else recipe(this, t0, bus, opts);
    } catch (e) { console.warn(`sound: "${slot}" failed (${e.message || e})`); }
    this.at[asked] = this.at[slot] = this.ctx.currentTime;
  }

  // a HELD sound (2026-11-28): a generated recipe that runs until it is stopped (HOLDS below: the waiting taxi's idle, the
  // emptied village's wind). dest: where it plays into (scenesound.js: its place's gain, low-pass and pan); its own level is
  // the slot's volume (ui_style.yaml sound.volumes) times opts.gain. Returns { slot, tick(now), stop(at) }, or null (no such
  // hold, no sound yet, or switched off). tick: called each frame, so a recipe can lay down what comes next (the wind's gusts)
  hold(slot, dest, opts = {}) {
    if (!this.ctx || this.off.has(slot) || !Object.hasOwn(HOLDS, slot)) return null;
    const c = this.ctx, t0 = c.currentTime + 0.02, bus = c.createGain();
    bus.gain.value = this.volumeOf(slot) * (opts.gain ?? 1);
    bus.connect(dest || this.out);
    let h;
    try { h = HOLDS[slot](this, t0, bus, opts) || {}; } catch (e) { console.warn(`sound: "${slot}" failed (${e.message || e})`); bus.disconnect(); return null; }
    this.log.unshift(slot); this.log.length = Math.min(this.log.length, 8);
    this.at[slot] = c.currentTime;
    return {
      slot,
      tick: (now) => { try { h.tick?.(now ?? c.currentTime); } catch (e) { /* a held sound never stops the game */ } },
      stop: (at) => {
        const when = at ?? c.currentTime;
        try { h.stop?.(when); } catch (e) { /* stopped */ }
        setTimeout(() => { try { bus.disconnect(); } catch (e) { /* gone */ } }, Math.max(0, when - c.currentTime) * 1000 + 3000);
      },
    };
  }

  // a small hard click with a ring of its own (a freewheel's pawl, a mudguard's stay; the walked bicycle, 2026-11-28)
  _ping(t, hz, peak, d, ms = 6) {
    this._tone('sine', hz, t, ms / 1000, peak, d, { attack: 0.0006, freqEnd: hz * 0.97 });
    this._tone('sine', hz * 1.52, t, ms / 2000, peak * 0.4, d, { attack: 0.0006 });
    this._noiseBurst(t, 0.003, peak * 0.5, d, { freq: 6000, q: 2, attack: 0.0005 });
  }

  // a pot or a pan knocked by another inside a wooden crate: dull metal, damped by what it sits in: three partials that are
  // not a chord and die fast, and the knock itself (her crate at Shek Tsai Leng, 2026-11-28)
  _pot(t, hz, peak, d) {
    for (const [k, a, len] of [[1, 1, 0.13], [2.71, 0.5, 0.08], [5.2, 0.22, 0.045]]) this._tone('sine', hz * k, t, len, peak * a, d, { attack: 0.002, freqEnd: hz * k * 0.985 });
    this._noiseBurst(t, 0.03, peak * 0.6, d, { type: 'lowpass', freq: 1400, attack: 0.002 });
  }

  // a lid settling on its pot: quick bounces, each sooner and softer than the last
  _lid(t, d, peak = 0.12, n = 6) {
    let tt = t, gap = 0.07;
    for (let i = 0; i < n; i++) {
      const hz = 1900 + Math.random() * 500;
      this._tone('sine', hz, tt, 0.03, peak * (1 - i / (n + 1)), d, { attack: 0.001 }); this._tone('sine', hz * 2.4, tt, 0.015, peak * 0.3 * (1 - i / (n + 1)), d, { attack: 0.001 });
      tt += gap; gap *= 0.72;
    }
  }

  _playTake(slot, dest, t0) {
    const takes = this.buffers[slot];
    const s = this.ctx.createBufferSource();
    s.buffer = takes[Math.floor(Math.random() * takes.length)];
    s.connect(dest);
    s.start(t0);
  }

  // one footstep. surface: paving | grass | wood | terrazzo; gain 0-1 (distance); side 0/1 alternates L/R
  footstep(surface = 'paving', gain = 1, side = 0) {
    if (!this.ctx || gain <= 0) return;
    const slot = `footstep_${surface}`;
    const t0 = this.ctx.currentTime + 0.002;
    const bus = this.ctx.createGain();
    bus.gain.value = this.volumeOf(slot) * gain;
    bus.connect(this.out);
    setTimeout(() => bus.disconnect(), 1000);
    if (this.buffers[slot]) { this._playTake(slot, bus, t0); return; }
    (FOOTSTEPS[surface] || FOOTSTEPS.paving)(this, t0, bus, (side ? 1.05 : 0.95) * (1 + (Math.random() - 0.5) * 0.08));
  }

  // one dog's paw tap (generated; no slot file: a quiet claw tick and a soft pad). trot: crisper and higher
  pawstep(gain = 1, trot = false) {
    if (!this.ctx || gain <= 0) return;
    const t0 = this.ctx.currentTime + 0.002, bus = this.ctx.createGain(), v = 1 + (Math.random() - 0.5) * 0.18;
    bus.gain.value = this.volumeOf('footstep_paw') * gain;
    bus.connect(this.out);
    setTimeout(() => bus.disconnect(), 600);
    this._noiseBurst(t0, 0.025, trot ? 0.34 : 0.22, bus, { freq: (trot ? 3400 : 2600) * v, q: 1.6, attack: 0.002 });
    this._noiseBurst(t0, 0.05, 0.16, bus, { type: 'lowpass', freq: 800 * v, attack: 0.004 });
  }

  // a shared room reverb (generated impulse), fed from a slot's bus
  _reverb() {
    if (this._rev) return this._rev;
    const c = this.ctx, len = Math.floor(c.sampleRate * 3.2), b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const x = b.getChannelData(ch);
      for (let i = 0; i < len; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4);
    }
    const conv = c.createConvolver();
    conv.buffer = b;
    const wet = c.createGain();
    wet.gain.value = 0.35;
    conv.connect(wet).connect(this.out);
    return (this._rev = conv);
  }


  // a soft whistle: sine with a little second harmonic, slow-onset vibrato and breath
  _whistle(freq, t, dur, peak, dest) {
    const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), g2 = c.createGain();
    const vib = c.createOscillator(), vg = c.createGain();
    o.frequency.value = freq; o2.frequency.value = freq * 2; g2.gain.value = 0.12;
    vib.frequency.value = 5.2; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(14, t + Math.min(0.35, dur * 0.6));
    vib.connect(vg); vg.connect(o.detune); vg.connect(o2.detune);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.04);
    g.gain.setValueAtTime(peak, t + Math.max(0.05, dur - 0.12));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.25);
    o.connect(g); o2.connect(g2).connect(g); g.connect(dest);
    for (const x of [o, o2, vib]) { x.start(t); x.stop(t + dur + 0.3); }
    this._noiseBurst(t, dur + 0.1, peak * 0.08, dest, { freq: freq * 2, q: 6, attack: 0.05 });
  }

  // ---------- the guidance and puzzle sounds' parts (guide pass, 2026-11-27, note_by: claude): the game's bell, a pencil,
  // paper, wood. All dry (no reverb) but the bell's own ring.
  // the game's bell: the glass bell of Shek Tsai Leng's theme (tools/audition_stl_sound.py bell_theme): a sine and two
  // inharmonic partials (2.76, 5.4) that die sooner, a soft 8 ms strike, muted under a low-pass; in the scene's tuning
  _bell(freq, t, dur, peak, dest) {
    const c = this.ctx, f = freq * Math.pow(2, (this.tuneCents || 0) / 1200), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = this.bellLp || 3200; lp.connect(dest);
    for (const [k, a, d] of [[1, 1, dur], [2.76, 0.35, dur * 0.45], [5.4, 0.12, dur * 0.25]]) this._tone('sine', f * k, t, d, peak * a * (this.bellGain ?? 1), lp, { attack: 0.008 });
  }

  // the same bell as a scene's CUE (the bell cues on trial, 2026-11-28): in the scene's tuning, at its own mute (lp, Hz) and
  // level, not the small bell's; wow: a node (a slow oscillator's gain, in cents) on every partial's pitch, the stuck tape's
  // wobble. Its upper partials ring longer here than the small bell's: they are what is heard over a bed
  _cueBell(freq, t, dur, peak, dest, { lp = 3400, wow = null } = {}) {
    const c = this.ctx, f = freq * Math.pow(2, (this.tuneCents || 0) / 1200), flt = c.createBiquadFilter();
    flt.type = 'lowpass'; flt.frequency.value = lp; flt.connect(dest);
    for (const [k, a, d] of [[1, 1, dur], [2.76, 0.4, dur * 0.6], [5.4, 0.14, dur * 0.35]]) {
      const o = c.createOscillator(), g = c.createGain();
      o.frequency.value = f * k;
      if (wow) wow.connect(o.detune);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * a), t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(flt); o.start(t); o.stop(t + d + 0.02);
    }
  }

  // the stuck tape's wobble for a cue: a slow oscillator, +-cents, until t1 (connect the returned node to a pitch)
  _wow(t, t1, cents = 9, rate = 0.45) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = rate; g.gain.value = cents; o.connect(g); o.start(t); o.stop(t1);
    return g;
  }

  // an echo that catches what is sent into it (the stuck bell's: a feedback delay getting darker); returns its input
  _echo(dest, { delay = 0.55, fb = 0.42, tone = 2200, level = 0.6 } = {}) {
    const c = this.ctx, inp = c.createGain(), dl = c.createDelay(2), f = c.createBiquadFilter(), g = c.createGain(), out = c.createGain();
    dl.delayTime.value = delay; f.type = 'lowpass'; f.frequency.value = tone; g.gain.value = fb; out.gain.value = level;
    inp.connect(dl); dl.connect(f); f.connect(g); g.connect(dl); f.connect(out); out.connect(dest);
    return inp;
  }

  // a gain stepped back for a while and brought back (a cue's duck): to db over `down` s, held secs, back over `up` s
  duckParam(param, secs, db = -6, { down = 0.12, up = 1.2 } = {}) {
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t);
    param.setTargetAtTime(Math.pow(10, db / 20), t, down / 3);
    param.setTargetAtTime(1, t + secs, up / 3);
  }

  // a pencil stroke on paper: graphite's hiss (a narrow band of noise that slides a little as the hand moves) and the
  // paper's low rub under it. up: the stroke rises (a tick's second half); else it falls
  _pencil(t, dur, peak, dest, { up = false, v = 1 } = {}) {
    const a = 3400 * v, b = 2300 * v;
    this._noiseBurst(t, dur, peak, dest, { freq: up ? b : a, freqEnd: up ? a : b, q: 1.6, attack: Math.min(0.03, dur * 0.3) });
    this._noiseBurst(t, dur, peak * 0.35, dest, { type: 'lowpass', freq: 700, attack: Math.min(0.03, dur * 0.3) });
  }

  // a paper card moved: a short broad hiss sliding up (lifted) or down (laid, slid away)
  _paper(t, dur, peak, dest, { up = false, v = 1 } = {}) {
    const lo = 1500 * v, hi = 4600 * v;
    this._noiseBurst(t, dur, peak, dest, { freq: up ? lo : hi, freqEnd: up ? hi : lo, q: 0.6, attack: Math.min(0.02, dur * 0.35) });
  }

  // a knuckle or a card's edge on a wooden table: a low mode that falls a little, a short higher one, the touch itself
  _wood(t, freq, peak, dest) {
    this._tone('sine', freq, t, 0.075, peak, dest, { attack: 0.003, freqEnd: freq * 0.74 });
    this._tone('sine', freq * 2.45, t, 0.03, peak * 0.28, dest, { attack: 0.002 });
    this._noiseBurst(t, 0.022, peak * 0.4, dest, { type: 'lowpass', freq: 1300, attack: 0.002 });
  }

  // a breath: air through a throat or a nose (the dog's sniffs and huff, 2026-11-28). Noise through two or three resonances
  // ([Hz, Q, level]) that slide a little as the airway moves (slide < 1: down, on the way out; > 1: up, on the way in), a
  // swell and a fall with no strike in it, and a little bare air on top (a band, and little of it: a high-pass of white
  // noise swamps the resonances and the breath measures as hiss)
  _breath(t, dur, peak, dest, { bands, rise = 0.35, air = 0.05, airHz = 4500, slide = 0.92 } = {}) {
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = this._noise; src.loop = true;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + dur * rise);
    g.gain.linearRampToValueAtTime(peak * 0.6, t + dur * 0.75); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const [hz, q, a] of bands) {
      const f = c.createBiquadFilter(), fg = c.createGain(); f.type = 'bandpass'; f.Q.value = q; fg.gain.value = a;
      f.frequency.setValueAtTime(hz, t); f.frequency.exponentialRampToValueAtTime(hz * slide, t + dur);
      src.connect(f).connect(fg).connect(g);
    }
    const h = c.createBiquadFilter(), hg = c.createGain(); h.type = 'bandpass'; h.Q.value = 1; h.frequency.value = airHz; hg.gain.value = air;
    src.connect(h).connect(hg).connect(g);
    g.connect(dest); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  // the game's theme (ui_style.yaml motif): the notes as {hz, t, dur}, the first `count` of them
  motifNotes(count) {
    const m = { base_hz: 440, steps: [0, 9, 7, 2], onsets_s: [0, 0.53, 1.76, 2.47], tempo: 0.8, ...(this.style.motif || {}) };
    const k = m.tempo, n = Math.min(count ?? m.steps.length, m.steps.length);
    return m.steps.slice(0, n).map((st, i) => {
      const t = m.onsets_s[i] * k, next = i + 1 < m.onsets_s.length ? m.onsets_s[i + 1] * k : t + 1.2;
      return { hz: m.base_hz * Math.pow(2, st / 12), t, dur: Math.max(0.15, (next - t) * 0.85) };
    });
  }

  playMotif(t, dest, { count, peak = 0.16, tempo = 1 } = {}) {
    for (const n of this.motifNotes(count)) this._whistle(n.hz, t + n.t * tempo, n.dur * tempo, peak, dest);
  }

  // where a sound goes: in a headset (spatial, ?xr) a sound that knows its place (pos) is placed in 3D by the browser's HRTF
  // panner, the listener being the head (setListener, every frame), so it turns and tilts with the head; its loudness by
  // distance stays the caller's (gain), so the panner adds direction only. Else the stereo pan by the view's side, as before
  _route(bus, pos, pan, life) {
    let node = null;
    if (this.spatial && pos && this.ctx.createPanner) {
      node = this.ctx.createPanner();
      Object.assign(node, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 1e4, rolloffFactor: 0 });
      if (node.positionX) { node.positionX.value = pos.x; node.positionY.value = pos.y; node.positionZ.value = pos.z; } else node.setPosition(pos.x, pos.y, pos.z);
    } else if (pan != null && this.ctx.createStereoPanner) {
      node = this.ctx.createStereoPanner(); node.pan.value = Math.max(-1, Math.min(1, pan));
    }
    if (node) { bus.connect(node).connect(this.out); setTimeout(() => node.disconnect(), life); } else bus.connect(this.out);
  }
  // the head, for the 3D sounds: position and orientation (a THREE.Vector3 and Quaternion, world)
  setListener(p, q) {
    const L = this.ctx?.listener; if (!L) return;
    const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));   // -Z
    const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);      // +Y
    const t = this.ctx.currentTime;
    if (L.positionX) {
      L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t);
      L.forwardX.setValueAtTime(fx, t); L.forwardY.setValueAtTime(fy, t); L.forwardZ.setValueAtTime(fz, t);
      L.upX.setValueAtTime(ux, t); L.upY.setValueAtTime(uy, t); L.upZ.setValueAtTime(uz, t);
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fx, fy, fz, ux, uy, uz); }
  }

  // one typing blip for a villager. blip: {pitch: low|mid|high|<Hz>, timbre: wood|soft|bright}
  blip(blip = {}, slot) {
    if (!this.ctx || blip?.silent) return;   // silent: a sign or panel being read
    if (slot && this.buffers[slot]) { this.play(slot); return; }
    const b = this.style.blips || {};
    const hz = typeof blip.pitch === 'number' ? blip.pitch : (b.pitch?.[blip.pitch] ?? 294);
    const type = b.timbre?.[blip.timbre] ?? 'triangle';
    const t0 = this.ctx.currentTime + 0.002;
    const bus = this.ctx.createGain();
    bus.gain.value = this.volumeOf('blip') * (type === 'square' ? 0.35 : 1) * (blip.gain ?? 1);
    // blip.pan / blip.gain: the speaker's side and distance (test_scene placedBlip, 2026-11-24: "talk sounds come from the speaker")
    this._route(bus, blip.pos, blip.pan || null, 1000);
    setTimeout(() => bus.disconnect(), 1000);
    const f = hz * (1 + (Math.random() - 0.5) * 0.06);   // a little variation, so it feels spoken
    this._tone(type, f, t0, 0.045, 0.5, bus, { attack: 0.003 });
    if (blip.timbre === 'wood') this._noiseBurst(t0, 0.02, 0.15, bus, { freq: f * 4, q: 3 });
  }
}

// Generated placeholders, one per slot. Replace any of them with a real file through the manifest.
const PLACEHOLDERS = {
  talk_prompt: (s, t, d) => { s._tone('sine', 660, t, 0.12, 0.35, d); s._tone('sine', 880, t + 0.07, 0.16, 0.3, d); },
  text_next: (s, t, d) => { s._noiseBurst(t, 0.035, 0.5, d, { freq: 2600, q: 1.5 }); s._tone('sine', 190, t, 0.05, 0.3, d); },
  choice_move: (s, t, d) => { s._tone('sine', 1250, t, 0.03, 0.35, d, { attack: 0.002 }); },
  choice_confirm: (s, t, d) => { s._tone('sine', 660, t, 0.45, 0.35, d); s._tone('sine', 990, t + 0.05, 0.5, 0.25, d); s._tone('sine', 1320, t + 0.1, 0.4, 0.12, d); },
  notebook_open: (s, t, d) => { s._noiseBurst(t, 0.22, 0.35, d, { type: 'lowpass', freq: 3000, freqEnd: 700, attack: 0.04 }); },
  notebook_add: (s, t, d) => {
    s._noiseBurst(t, 0.18, 0.3, d, { freq: 3500, q: 0.8, attack: 0.03 });
    if (s.style.sound?.notebook_add_style === 'motif') { d.connect(s._reverb()); s.playMotif(t + 0.1, d, { count: 2, tempo: 0.45, peak: 0.2 }); return; }
    s._tone('sine', 784, t + 0.12, 0.5, 0.25, d); s._tone('sine', 1175, t + 0.2, 0.55, 0.18, d);
  },
  motif: (s, t, d) => { d.connect(s._reverb()); s.playMotif(t, d); },
  // Quest cues (the author, 2026-11-15: "sound effects like Zelda does for cues"). Original phrases, not Nintendo's:
  // item_get = a bright rising arpeggio into a held chord (something is given); discovery = a pentatonic run up with a
  // sparkle on top (a task done: the tree planted, the eggs knocked down); earth = a soft dull thud (digging, pressing soil)
  item_get: (s, t, d) => {
    d.connect(s._reverb());
    const n = [392, 494, 587, 784];                                    // G4 B4 D5 G5, quick
    n.forEach((f, i) => { s._tone('triangle', f, t + i * 0.085, 0.22, 0.32, d); s._tone('sine', f * 2, t + i * 0.085, 0.12, 0.06, d); });
    const h = t + n.length * 0.085 + 0.04;                             // held D5 + G5 + B5, a little swell
    for (const [f, a] of [[587, 0.2], [784, 0.22], [988, 0.12]]) s._tone('triangle', f, h, 1.1, a, d, { attack: 0.03 });
    s._tone('sine', 1568, h + 0.05, 0.6, 0.05, d);
  },
  discovery: (s, t, d) => {
    d.connect(s._reverb());
    [587, 659, 784, 880, 1175].forEach((f, i) => s._tone('triangle', f, t + i * 0.11, 0.35, 0.26 - i * 0.02, d));   // D5 E5 G5 A5 D6
    const h = t + 5 * 0.11;
    s._tone('sine', 1175, h, 1.2, 0.16, d, { attack: 0.02 }); s._tone('sine', 1760, h + 0.02, 0.9, 0.06, d);
    for (let i = 0; i < 7; i++) s._tone('sine', 2349 + Math.random() * 1200, h + 0.05 + i * 0.07, 0.12, 0.035, d, { attack: 0.003 });   // sparkle
  },
  earth: (s, t, d) => { s._noiseBurst(t, 0.16, 0.5, d, { type: 'lowpass', freq: 420, attack: 0.008 }); s._tone('sine', 72, t, 0.18, 0.4, d); },
  // ---------- Guidance and the paper puzzle (guide pass, 2026-11-27, note_by: claude; nobody has listened yet). Paper,
  // pencil, wood and the game's bell: small and dry, never arcade. Levels: ui_style.yaml sound.volumes, measured against
  // the discovery jingle and the beds (docs/ending_sound_plan.md section 2; tools/measure_guide_sounds.py).
  // objective_new: a new "Next:" step: a pencil line drawn and dotted, no pitch (the bell is kept for what is done, not
  // for what is next). It must not nag: a burst of steps makes one sound; steps within 10 s of each other get the line
  // only, softer; and when a jingle has just played (the task that was done) it waits for the jingle to have spoken.
  // opts.now: at once, as written (the audition page and the measurements); opts.soft: the softer form
  objective_new: (s, t, d, o = {}) => {
    const line = (at, soft) => {
      s._pencil(at, soft ? 0.12 : 0.15, soft ? 0.25 : 0.3, d);
      if (!soft) s._wood(at + 0.2, 640, 0.16, d);                         // the dot: the pencil's point on the table
      // DECIDED (the author, 2026-11-28: "should we use a musical cue as well with the task messages that appear?", then, after
      // hearing this, "objective new good. add."): one soft
      // note of the game's small bell with the dot (B5; in the scene's tuning at Shek Tsai Leng), only on a fresh step: never
      // within 10 s of another, never after a jingle (the jingle has spoken). ?cuesound=note (sound.objectiveNote), opts.note
      if (!soft && (o.note || s.objectiveNote)) s._bell(987.77, at + 0.2, 1.0, 0.16, d);
    };
    if (o.now) { line(t, !!o.soft); return; }
    const now = s.ctx.currentTime, since = now - (s.objAt ?? -99);
    if (since < 0.8) return;                                               // steps in a burst: one sound
    s.objAt = now;
    setTimeout(() => {                                                     // (a jingle fired in the same frame is seen)
      if (!s.ctx) return;
      const n2 = s.ctx.currentTime, jingle = Math.max((s.at.step_tick ?? -99) - 1.1, ...OBJECTIVE_WAITS_FOR.map((k) => s.at[k] ?? -99));   // (after the tick: 0.6 s)
      const wait = Math.max(0, jingle + 1.7 - n2);
      line(n2 + 0.01 + wait, since < 10 || wait > 0);
    }, 120);
  },
  // step_tick: a step of the list done that is not one of a scene's tasks (missions.yaml jingle: tick; the author,
  // 2026-11-28: "yes pencil sound only makes sense"): the pencil's tick on the page (short down, longer up), no pitch
  step_tick: (s, t, d) => { s._pencil(t, 0.045, 0.22, d); s._pencil(t + 0.055, 0.11, 0.28, d, { up: true }); },
  // puzzle_pick: a card lifted off the table: the paper's edge sliding up, a fingertip's tick
  puzzle_pick: (s, t, d) => {
    const v = 1 + (Math.random() - 0.5) * 0.12;
    s._paper(t, 0.07, 0.34, d, { up: true, v });
    s._noiseBurst(t + 0.055, 0.012, 0.16, d, { freq: 5200 * v, q: 2, attack: 0.001 });
  },
  // puzzle_place: a card laid on the wooden table: a short slide, then the pat (a little different each time)
  puzzle_place: (s, t, d) => {
    const v = 1 + (Math.random() - 0.5) * 0.14;
    s._paper(t, 0.05, 0.22, d, { v });
    s._wood(t + 0.045, 205 * v, 0.34, d);
    s._noiseBurst(t + 0.045, 0.03, 0.2, d, { type: 'lowpass', freq: 1900 * v, attack: 0.002 });
  },
  // puzzle_right: a pencil tick (short down, longer up) and one muted note of the game's bell. The notes climb a
  // five-note scale from E (E F# A B C# E): the first four are the theme's own notes put in order, as the cards are, so
  // the theme itself is never played here (it is rationed: docs/stl_sound_plan.md section 7). opts.step (0, 1, 2 ...):
  // which note; without it the bell climbs by itself and starts again after puzzle_solved or a minute's pause.
  // After a puzzle_place in the same moment the card's own pat is not repeated
  puzzle_right: (s, t, d, o = {}) => {
    const now = s.ctx.currentTime, placed = now - (s.at.puzzle_place ?? -99) < 0.3, t1 = t + (placed ? 0.1 : 0);
    if (!placed) s._wood(t, 205, 0.2, d);
    if (o.step == null && now - (s.at.puzzle_right ?? -99) > 60) s.puzzleStep = 0;
    const step = o.step ?? s.puzzleStep++;
    s._pencil(t1 + 0.03, 0.045, 0.2, d);
    s._pencil(t1 + 0.085, 0.1, 0.26, d, { up: true });
    s._bell(PUZZLE_SCALE[((step % PUZZLE_SCALE.length) + PUZZLE_SCALE.length) % PUZZLE_SCALE.length], t1 + 0.16, 1.1, 0.085, d);
  },
  // puzzle_wrong: gentle (a wrong try costs nothing): the card slides back off the place and is set down again, lower
  // and softer than a right one. No buzzer, no falling note, no pitch at all
  puzzle_wrong: (s, t, d) => {
    const placed = s.ctx.currentTime - (s.at.puzzle_place ?? -99) < 0.3, t1 = t + (placed ? 0.12 : 0);
    s._paper(t1, 0.17, 0.24, d, { v: 0.8 });
    s._wood(t1 + 0.2, 150, 0.2, d);
  },
  // puzzle_solved: the cards squared on the table (two knocks), a pencil line under them, and the bell's two outer notes
  // of the climb rung together with the octave above (E, B, E: an open fifth, not a chord of arrival: the theme lands
  // home only once in the game, in the ending). Only the bell has a little of the room on it
  puzzle_solved: (s, t, d) => {
    s._wood(t, 230, 0.22, d); s._wood(t + 0.09, 215, 0.18, d);
    s._pencil(t + 0.2, 0.2, 0.26, d);
    const ring = s.ctx.createGain(), room = s.ctx.createGain();
    ring.connect(d); room.gain.value = 0.2; ring.connect(room).connect(s._reverb());
    s._bell(PUZZLE_SCALE[0], t + 0.46, 1.6, 0.095, ring);
    s._bell(PUZZLE_SCALE[3], t + 0.6, 1.6, 0.085, ring);
    s._bell(PUZZLE_SCALE[5], t + 0.74, 1.2, 0.04, ring);
    s.puzzleStep = 0;
  },
  // ---------- SHEK TSAI LENG'S CUES ON TRIAL (2026-11-28, note_by: claude). The author, after listening: the scene's item-get
  // and discovery cues (one muted bell note, stl_task_bell) "dont seem to be as obvious a cue as the no bed dry equivalents.
  // can we eitehr lengthen the bell chimes or adjust similar to the dry bed but use the bells instead? try some tests".
  // Four variants, each for a task done (_done) and for something given (_item), in the scene's tuning (sound.tuneCents),
  // first played in place of the scene's cues by ?stlcue=a|b|c|d. THE AUTHOR CHOSE C (2026-11-28: "go with C, but for
  // something given make it go lower octave rather than higher octave, like the original"): c is now the scene's cue
  // (sc-stl-present-lit.yaml sound.cues), its "given" an octave down (bellJingle 'given'); a, b and d stay for the record. Levels: ui_style.yaml sound.volumes.bellcue; measured in docs/ending_sound_plan.md section 8.
  //   a  the bells, longer: the theme's call (A, F#) for a task done, A E F# for something given; a long ring, caught in an echo
  //   b  the plain jingle's shape on the bells: discovery's run and held note (its contour a tone up is E F# A B E, the
  //      theme's own notes in order), item_get's arpeggio and held chord (on D, the scene's bright chord, never A's)
  //   c  b, with the scene's music and floor stepping back 6 dB under it for its length (sound.duckBed, music.js)
  //   d  the plain jingle itself, 35 cents flat with the scene, the bell doubling its held notes
  bellcue_a_done: (s, t, d) => {
    const wow = s._wow(t, t + 5), ech = s._echo(d, { delay: 0.6, fb: 0.45, tone: 2400, level: 0.55 }); d.connect(s._reverb());
    s._cueBell(880, t, 3.0, 0.115, d, { wow }); s._cueBell(880, t, 0.6, 0.07, ech, { wow });
    s._cueBell(1479.98, t + 0.5, 3.4, 0.1, d, { wow }); s._cueBell(1479.98, t + 0.5, 0.6, 0.1, ech, { wow });
  },
  bellcue_a_item: (s, t, d) => {
    const wow = s._wow(t, t + 5), ech = s._echo(d, { delay: 0.6, fb: 0.45, tone: 2400, level: 0.55 }); d.connect(s._reverb());
    [[880, 0, 0.11], [1318.51, 0.24, 0.095], [1479.98, 0.48, 0.11]].forEach(([f, at, pk]) => s._cueBell(f, t + at, 3.2, pk, d, { wow }));
    s._cueBell(1479.98, t + 0.48, 0.6, 0.11, ech, { wow });
  },
  bellcue_b_done: (s, t, d) => bellJingle(s, t, d, 'done'),
  bellcue_b_item: (s, t, d) => bellJingle(s, t, d, 'item'),
  bellcue_c_done: (s, t, d) => { s.duckBed?.(2.3, -6); bellJingle(s, t, d, 'done'); },
  bellcue_c_item: (s, t, d) => { s.duckBed?.(2.3, -6); bellJingle(s, t, d, 'given'); },
  bellcue_d_done: (s, t, d) => {
    s._retune = Math.pow(2, (s.tuneCents || 0) / 1200);
    try { PLACEHOLDERS.discovery(s, t, d); } finally { s._retune = 1; }
    s._cueBell(1174.66, t + 0.55, 2.2, 0.06, d); s._cueBell(1760, t + 0.57, 1.5, 0.03, d);       // the held D and its fifth, on the bell
  },
  bellcue_d_item: (s, t, d) => {
    s._retune = Math.pow(2, (s.tuneCents || 0) / 1200);
    try { PLACEHOLDERS.item_get(s, t, d); } finally { s._retune = 1; }
    for (const [f, pk] of [[587.33, 0.05], [783.99, 0.06], [987.77, 0.04]]) s._cueBell(f, t + 0.38, 2.2, pk, d);   // the held chord, on the bell
  },
  // empty bottles knocking together (the crate of empties, 2026-11-24): two or three short glassy pings a few
  // milliseconds apart, each a pair of high partials, and a tick of the knock itself. Generated, analogue
  bottle_clink: (s, t, d) => {
    for (let i = 0, n = 2 + Math.floor(Math.random() * 2); i < n; i++) {
      const at = t + i * (0.045 + Math.random() * 0.05), f = 1900 + Math.random() * 900, g = 0.28 / (1 + i * 0.7);
      s._tone('sine', f, at, 0.16, g, d, { attack: 0.002 }); s._tone('sine', f * 2.76, at, 0.07, g * 0.4, d, { attack: 0.002 });
      s._noiseBurst(at, 0.012, g * 0.5, d, { freq: 4200, q: 1.2, attack: 0.001 });
    }
  },
  // the eggs knocked off the rice (the author, 2026-11-15: "a scratchy sound like Zelda does"): a quick dry scratch of
  // stems, a few short high noise grains, then a small plop as the clusters hit the water. Generated, analogue
  rustle: (s, t, d) => {
    for (let i = 0; i < 9; i++) {
      const tt = t + i * 0.042 + Math.random() * 0.018;
      s._noiseBurst(tt, 0.035 + Math.random() * 0.03, 0.30 + Math.random() * 0.25, d, { freq: 2600 + Math.random() * 3400, q: 1.8, attack: 0.002 });
    }
    s._noiseBurst(t, 0.38, 0.12, d, { type: 'highpass', freq: 5000, freqEnd: 2500, attack: 0.01 });
    const p = t + 0.42;                                                             // the plop
    s._tone('sine', 620, p, 0.13, 0.38, d, { attack: 0.003, freqEnd: 160 });
    s._noiseBurst(p + 0.02, 0.09, 0.12, d, { type: 'lowpass', freq: 900, attack: 0.004 });
  },
  // ---------- IMMERSION, not cues (2026-11-28, note_by: claude): noise and breath that sit IN the world, quiet, with no
  // pitch, no bell and no reverb of their own. The opposite family from the cues above, which must stand over the bed.
  // BRUSHING THROUGH PLANTS (the author, 2026-11-28: "should there be rustlying when hit plants"; after hearing two rounds
  // of tries on the audition page, work/guide_pass/audition_immersion: "grass keep round 1 they are better than the new
  // options. apply"). One soft sound a stride, in the swing between two of the player's footfalls, only in tall ground
  // cover and only while moving (test_scene.js, beside the footsteps; scene file groundcover.brush names the sound for a
  // zone). opts.run: running, 1.15 x. Level: ui_style.yaml sound.volumes.brush (one number for the three; the 1.045 and
  // 1.09 below level the three with each other, as they were on the page). Generated, analogue. Measured on the page: the
  // brush alone about 3 dB under the grass footstep it follows, about 14 dB under the bed's usual level: meant to be quiet.
  // Not the eggs' `rustle` above (a cue: nine loud grains and a plop), which is 25 dB louder.
  //   brush_dry    long winter-dry grass (December 1982's rough ground, 0.25-0.4 m): a few short dry grains as brittle
  //                stems are parted by a shin, and their hiss as they spring back
  brush_dry: (s, t, d, o = {}) => {
    const v = 1 + (Math.random() - 0.5) * 0.2, k = o.run ? 1.15 : 1;
    for (let i = 0, n = 4 + Math.floor(Math.random() * 3); i < n; i++) {
      const tt = t + 0.012 + i * 0.038 + Math.random() * 0.02;
      s._noiseBurst(tt, 0.02 + Math.random() * 0.025, (0.13 + Math.random() * 0.1) * k, d, { freq: (2800 + Math.random() * 2600) * v, q: 2.2, attack: 0.005 });
    }
    s._noiseBurst(t, 0.26, 0.16 * k, d, { freq: 5000 * v, freqEnd: 3400 * v, q: 0.7, attack: 0.05 });
  },
  //   brush_leaf   broad soft leaves (the present's wedelia mat; 1 August, green and full of water): a low soft swish, the
  //                leaves' weight under it, a leaf or two slapping back
  brush_leaf: (s, t, d, o = {}) => {
    const v = 1 + (Math.random() - 0.5) * 0.2, k = (o.run ? 1.15 : 1) * 1.045;
    s._noiseBurst(t, 0.26, 0.3 * k, d, { freq: 1100 * v, freqEnd: 2000 * v, q: 0.7, attack: 0.06 });
    s._noiseBurst(t + 0.02, 0.22, 0.1 * k, d, { type: 'lowpass', freq: 700 * v, attack: 0.05 });
    for (let i = 0, n = 1 + Math.floor(Math.random() * 2); i < n; i++)
      s._noiseBurst(t + 0.06 + i * 0.06 + Math.random() * 0.03, 0.035, 0.11 * k, d, { type: 'lowpass', freq: 1700 * v, attack: 0.008 });
  },
  //   brush_blade  long green blades (the present's unmown grass): a thin "ssh" that rises as the blades slide off the
  //                leg, two or three tips ticking
  brush_blade: (s, t, d, o = {}) => {
    const v = 1 + (Math.random() - 0.5) * 0.2, k = (o.run ? 1.15 : 1) * 1.09;
    s._noiseBurst(t, 0.22, 0.24 * k, d, { freq: 2600 * v, freqEnd: 4200 * v, q: 1.0, attack: 0.045 });
    for (let i = 0, n = 2 + Math.floor(Math.random() * 2); i < n; i++)
      s._noiseBurst(t + 0.04 + i * 0.045 + Math.random() * 0.03, 0.02, 0.07 * k, d, { freq: (4500 + Math.random() * 2000) * v, q: 2, attack: 0.005 });
  },
  // THE DOG'S NOSE at Shek Tsai Leng (the author, 2026-11-28: "dog footsteps or panting?"; after two rounds of tries, first
  // "dog mouth a" (a pant), then, having read that the model's mouth cannot open: "ok you can do sniffs for the dog as you
  // recommend"). No panting: the model has no jaw bone, and a nose needs no open mouth. Placed at the dog by the page
  // (game/src/dog.js onSniff / onHuff; scenesound.js playRecipe; scene file dog.sniff, dog.her_dog.lead.huff). Generated, analogue.
  //   dog_sniff    ONE sniff: a short thin in-breath through the nose. dog.js plays one on each beat of the model's own
  //                sniff clip (the head bobs seven times a second in bursts 1.2 s apart); opts.b (0-1): the burst's strength
  dog_sniff: (s, t, d, o = {}) => {
    s._breath(t, 0.075, 0.3 * (o.b ?? 1) * (0.8 + Math.random() * 0.4), d, { bands: [[2500, 5, 1], [4100, 5, 0.6]], rise: 0.3, air: 0.1, airHz: 6000, slide: 1.12 });
  },
  //   dog_huff     one short breath out through the nose and lips, with a quick start and the chest under it: as it stops
  //                ahead of the player and looks back
  dog_huff: (s, t, d) => {
    s._breath(t, 0.26, 0.4, d, { bands: [[520, 2, 1], [1150, 2.5, 0.5], [2400, 3, 0.2]], rise: 0.12, air: 0.1, airHz: 3500, slide: 0.8 });
    s._noiseBurst(t, 0.08, 0.12, d, { type: 'lowpass', freq: 300, attack: 0.01 });
  },
  // PEOPLE, VEHICLES AND THE CRATES (2026-11-28, note_by: claude). The author, having listened to the audition page's part 3
  // and part 4 (work/guide_pass/audition_immersion): "good for the new sounds. use generated idle for taxi". Moved here from
  // the page unchanged; the levels are the page's (ui_style.yaml sound.volumes). Generated, analogue, placeholders.
  //   walker_step  SOMEONE ELSE'S footstep, heard from outside (?steps=0). The player's own step has the thud one feels; this
  //                has none: a sole's short pat, higher and thinner, and the grit under it, placed where they are (scenesound.js
  //                kind steps, on the routes' bodies; the walking villagers in test_scene.js). o.heavy: carrying a load (a
  //                mover with a box); o.bags: plastic shopping bags swinging (the neighbour); o.slap: a slipper's heel (not
  //                used); o.surface: gravel | grass; o.side: left or right foot
  walker_step: (s, t, d, o = {}) => {
    const v = (o.side ? 1.06 : 0.94) * (1 + (Math.random() - 0.5) * 0.1), w = o.heavy ? 1.15 : 1, soft = o.surface === 'grass';
    s._noiseBurst(t, 0.05 * w, 0.22 * w * (soft ? 0.7 : 1), d, { freq: (o.heavy ? 520 : soft ? 600 : 760) * v, q: 1.1, attack: soft ? 0.012 : 0.006 });
    if (!soft) s._noiseBurst(t + 0.012, 0.06, 0.1, d, { freq: 2300 * v, freqEnd: 1700 * v, q: 1.4, attack: 0.012 });
    else s._noiseBurst(t + 0.02, 0.08, 0.07, d, { freq: 2400 * v, q: 0.8, attack: 0.015 });
    if (o.heavy) s._tone('sine', 120 * v, t, 0.06, 0.05, d, { attack: 0.006, freqEnd: 90 });
    if (o.surface === 'gravel') for (let i = 0; i < 5; i++)
      s._noiseBurst(t + 0.006 + i * 0.014 + Math.random() * 0.012, 0.014 + Math.random() * 0.016, 0.09 + Math.random() * 0.09, d, { freq: (1600 + Math.random() * 2200) * v, q: 3, attack: 0.003 });
    if (o.slap) { const ts = t + 0.11 + Math.random() * 0.02; s._noiseBurst(ts, 0.025, 0.2, d, { freq: 1500 * v, q: 1.2, attack: 0.002 }); s._noiseBurst(ts, 0.012, 0.07, d, { freq: 3800, q: 2, attack: 0.001 }); }
    if (o.bags) for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++)
      s._noiseBurst(t + 0.02 + Math.random() * 0.16, 0.008 + Math.random() * 0.014, 0.04 + Math.random() * 0.04, d, { freq: 4500 + Math.random() * 3500, q: 2.5, attack: 0.002 });
  },
  //   bike_roll    a bicycle WALKED by its handlebar, a stretch of o.secs seconds from o.t0 (so stretches join) at o.mps (?biketick=0).
  //                Pushed forward with the cranks still, the back wheel overruns its freewheel, so it ticks: BIKE_CLICKS a turn
  //                of a BIKE_WHEEL_M wheel, about nine a second at a walking 1.1 m/s. Under it the tyres on grit, and now and then
  //                something loose. Played by scenesound.js kind wheel, which measures his speed: it stops when he stops
  bike_roll: (s, t, d, o = {}) => {
    const secs = o.secs ?? 0.5, t0 = o.t0 ?? 0, rate = (o.mps ?? 1.1) / BIKE_WHEEL_M * BIKE_CLICKS;
    if (o.tick !== false) for (let k = Math.ceil(t0 * rate); k / rate < t0 + secs; k++)
      s._ping(t + k / rate - t0 + (Math.random() - 0.5) * 0.006, 4300 + (k % BIKE_CLICKS === 0 ? 300 : 0) + Math.random() * 150, (k % BIKE_CLICKS === 0 ? 0.2 : 0.14) * (0.85 + Math.random() * 0.3), d, 5);
    for (let x = 0; x < secs; x += 0.12)   // the tyres: grit crushed, never an even hiss
      s._noiseBurst(t + x + Math.random() * 0.05, 0.1 + Math.random() * 0.12, 0.05 + Math.random() * 0.05, d, { freq: 900 + Math.random() * 900, q: 0.8, attack: 0.03 });
    for (let i = 0, n = Math.round(secs * 5); i < n; i++)
      s._noiseBurst(t + Math.random() * secs, 0.008, 0.04, d, { freq: 2500 + Math.random() * 2500, q: 3, attack: 0.002 });
    if (Math.random() < secs * (o.tick === false ? 1.1 : 0.6)) { const tr = t + Math.random() * secs; s._ping(tr, 2200, 0.09, d, 18); s._ping(tr + 0.03, 3100, 0.06, d, 14); }
  },
  //   crate_pots   her crate comes into the player's hands at Shek Tsai Leng: the pots and pans inside shift, two or three dull
  //                knocks at different pitches and a lid's rattle (?cratepots=0). Played 1.3 s after the "given" bell cue starts,
  //                as its chord dies and the words "Pots and pans knock inside" are up (scene file sound.on_flag)
  crate_pots: (s, t, d, o = {}) => {
    const hz = [340, 520, 430].map((f) => f * (0.92 + Math.random() * 0.16));
    if (o.small) { s._pot(t, hz[1], 0.3, d); s._lid(t + 0.16, d, 0.09, 4); return; }
    s._pot(t, hz[0], 0.32, d); s._pot(t + 0.17 + Math.random() * 0.04, hz[1], 0.26, d); s._pot(t + 0.4 + Math.random() * 0.06, hz[2], 0.2, d);
    s._lid(t + 0.5, d, 0.12, 6);
  },
  //   crate_set_glass  December 1982: the crate of empties set down for the soy sauce worker, once (a cue on the first line of
  //                his crate box, story/dialogue/ch-soy-worker.yaml; ?crateset=0): the wood on the floor, and the bottles
  //                settling against each other (the pings of bottle_clink, softer and fewer)
  // bench_creak  December 1982, the waiting hall: the wooden bench as the two men's exchange begins, once (story/scenes/
  //   sc-lhtwc-1982.yaml overheard bench, sound:). Two parts: down as his weight goes on (135 -> 78 Hz stick-slip, 0.35 s), a
  //   breath of quiet, up and softer as it eases (72 -> 112 Hz, 0.3 s), heard only through the bench's four wood resonances.
  //   The author, 2026-11-28, after the second round: "accept bench creak" (try 3, the recommended); generated, analogue
  bench_creak: (s, t, d) => {
    const b = woodBody(s, d);
    stickSlip(s, t, b, { f0: 135, f1: 78, dur: 0.35, peak: 0.5, catches: [[0.2, 0.03]] });
    stickSlip(s, t + 0.47, b, { f0: 72, f1: 112, dur: 0.3, peak: 0.3 });
  },
  crate_set_glass: (s, t, d) => {
    s._tone('sine', 150, t, 0.09, 0.3, d, { attack: 0.004, freqEnd: 105 }); s._noiseBurst(t, 0.05, 0.22, d, { type: 'lowpass', freq: 900, attack: 0.004 });
    for (let i = 0, n = 2 + Math.floor(Math.random() * 2); i < n; i++) {
      const at = t + 0.05 + i * (0.06 + Math.random() * 0.05), f = 1900 + Math.random() * 900, g = 0.16 / (1 + i * 0.6);
      s._tone('sine', f, at, 0.16, g, d, { attack: 0.002 }); s._tone('sine', f * 2.76, at, 0.07, g * 0.4, d, { attack: 0.002 });
    }
  },
  // birds taking off when the player comes near (game/src/wildlife.js; 2026-11-24). Generated, analogue: a dove's wing
  // clatter (a few hard low claps, then quickening soft beats going away) and a sparrow flock's light whirr
  wing_flush: (s, t, d) => {
    for (let i = 0; i < 4; i++) s._noiseBurst(t + i * 0.075, 0.05, 0.55 - i * 0.08, d, { type: 'bandpass', freq: 700 + i * 60, q: 0.9, attack: 0.003 });
    for (let i = 0; i < 10; i++) s._noiseBurst(t + 0.3 + i * 0.085, 0.045, 0.22 * (1 - i / 11), d, { type: 'bandpass', freq: 1100, q: 0.7, attack: 0.004 });
  },
  // (the real calls are the author's: manifest sparrow_flush / sparrow_chirp, cut from MVI_5226; this is the fallback)
  sparrow_flush: (s, t, d) => {
    for (let i = 0; i < 16; i++) s._noiseBurst(t + i * 0.03 + Math.random() * 0.02, 0.025, 0.18 + Math.random() * 0.1, d, { type: 'bandpass', freq: 2200 + Math.random() * 1500, q: 1.1, attack: 0.002 });
    for (let i = 0; i < 3; i++) s._tone('sine', 3800 + Math.random() * 900, t + 0.1 + i * 0.13, 0.06, 0.05, d, { attack: 0.004, freqEnd: 3300 });   // a chirp or two
  },
  // the small birds' wings as they go up, under the author's recorded calls (no recording of it: generated, analogue)
  wing_whirr: (s, t, d) => {
    for (let i = 0; i < 14; i++) s._noiseBurst(t + i * 0.032 + Math.random() * 0.02, 0.025, (0.2 + Math.random() * 0.08) * (1 - i / 16), d, { type: 'bandpass', freq: 1800 + Math.random() * 1400, q: 1.0, attack: 0.002 });
  },
  door_locked: (s, t, d) => { s._tone('sine', 85, t, 0.25, 0.7, d); s._noiseBurst(t, 0.12, 0.35, d, { freq: 900, q: 4 }); s._noiseBurst(t + 0.09, 0.1, 0.25, d, { freq: 1100, q: 4 }); },
  // the exit door: a latch, a slow wooden creak, the leaf settling (review decision 8, the author 2026-11-12)
  door_open: (s, t, d) => {
    s._noiseBurst(t, 0.03, 0.55, d, { freq: 3200, q: 6 }); s._noiseBurst(t + 0.07, 0.04, 0.45, d, { freq: 2300, q: 6 });
    s._tone('square', 1700, t + 0.005, 0.025, 0.06, d, { attack: 0.002 });
    for (let i = 0; i < 18; i++) {          // the creak: short sawtooth grains drifting up, uneven like a dry hinge
      const tt = t + 0.3 + i * 0.065 + Math.random() * 0.02;
      s._tone('sawtooth', 150 + i * 5 + Math.random() * 25, tt, 0.07, 0.05 * (1 - i / 24), d, { attack: 0.008 });
    }
    s._noiseBurst(t + 0.3, 1.2, 0.07, d, { freq: 700, q: 3, attack: 0.2 });
    s._tone('sine', 68, t + 1.55, 0.35, 0.45, d); s._noiseBurst(t + 1.55, 0.08, 0.2, d, { type: 'lowpass', freq: 500 });
  },
  _swell: (s, t, d, chord = [[220, 0.12], [277, 0.1], [330, 0.1], [440, 0.06]]) => {
    for (const [f, a] of chord) {
      const c = s.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.detune.setValueAtTime(-8, t); o.detune.linearRampToValueAtTime(8, t + 3);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 1.6); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
      o.connect(g).connect(d); o.start(t); o.stop(t + 3.3);
    }
    s._noiseBurst(t, 2.4, 0.08, d, { type: 'bandpass', freq: 400, freqEnd: 5000, q: 0.7, attack: 1.4 });
  },
  memory_start: (s, t, d) => { s._noiseBurst(t, 0.5, 0.2, d, { type: 'lowpass', freq: 600, freqEnd: 4000, attack: 0.25 }); },
  test_bell: (s, t, d) => { s._tone('sine', 523, t, 1.6, 0.4, d); s._tone('sine', 1046 * 1.003, t, 1.1, 0.18, d); s._tone('sine', 1569 * 1.01, t, 0.7, 0.1, d); s._tone('sine', 2612, t, 0.3, 0.05, d); },
};
// the puzzle bell's climb: E5 F#5 A5 B5 C#6 E6 (A major's five-note scale from E; the theme's notes are A, F#, E, B)
const PUZZLE_SCALE = [659.26, 739.99, 880, 987.77, 1108.73, 1318.51];
// variants b and c: the plain jingles' shapes on the bell. done = discovery's: five quick rising notes (0.11 s apart; its
// D E G A D a tone up, E F# A B E), the top note held with the fifth above it, a sparkle of small high bells.
// item = item_get's: a quick rising arpeggio (0.085 s apart) into a held chord, on D (D F# A D; A D F#)
const GIVEN_LIFT = 1.12;   // the lower octave's level against the upper one's (set by measurement, tools/measure_guide_sounds.py)
function bellJingle(s, t, d, kind) {
  const wow = s._wow(t, t + 4, 7); d.connect(s._reverb());
  if (kind === 'done') {
    [659.26, 739.99, 880, 987.77, 1318.51].forEach((f, i) => s._cueBell(f, t + i * 0.11, 0.55, 0.135 - i * 0.009, d, { wow }));
    const h = t + 5 * 0.11;
    s._cueBell(1318.51, h, 2.4, 0.108, d, { wow }); s._cueBell(1975.53, h + 0.02, 1.6, 0.04, d, { wow });
    for (let i = 0; i < 6; i++) s._cueBell([2637.02, 2959.96, 3520, 3951.07][Math.floor(Math.random() * 4)], h + 0.06 + i * 0.075, 0.22, 0.016, d, { lp: 9000 });   // sparkle
  } else {
    // given (c, the author, 2026-11-28: "for something given make it go lower octave rather than higher octave, like the
    // original"): the same arpeggio and chord an octave down (D4 F#4 A4 D5; A4 D5 F#5), near the plain item_get's own
    // register (G4 to B5), not above it. item (b): as first tried, an octave up
    const k = kind === 'given' ? 0.5 : 1, up = kind === 'given' ? GIVEN_LIFT : 1;
    [587.33, 739.99, 880, 1174.66].forEach((f, i) => s._cueBell(f * k, t + i * 0.085, 0.45, 0.14 * up, d, { wow }));
    const h = t + 4 * 0.085 + 0.04;
    for (const [f, pk] of [[880, 0.094], [1174.66, 0.113], [1479.98, 0.066]]) s._cueBell(f * k, h, 2.4, pk * up, d, { wow });
    s._cueBell(2349.32 * k, h + 0.05, 0.9, 0.024 * up, d, { lp: 9000 });
  }
}
// the jingles a new "Next:" line waits for (a task done speaks first; the scene's own cue in their place counts too)
const OBJECTIVE_WAITS_FOR = ['discovery', 'item_get', 'notebook_add', 'puzzle_solved'];
PLACEHOLDERS.time_shift = null;   // chosen from TIME_SHIFT by ui_style.yaml sound.time_shift_style
// the walked bicycle (bike_roll): the stand-in bicycle's wheel (0.66 m across: 2.07 m a turn); a single freewheel's 18 clicks a turn
const BIKE_WHEEL_M = 2.07, BIKE_CLICKS = 18;

// HELD sounds (Sound.hold; scenesound.js kind hold): generated, running until stopped. (s, t, d, o) as a placeholder's, but
// returning { tick(now), stop(at) }. Generated, analogue, placeholders
export const HOLDS = {
  // the green taxi waiting with its engine running at Shek Tsai Leng (state a; ?taxiidle=0). The author, 2026-11-28: "use
  // generated idle for taxi" (the audition page's part 3, try B). A smooth low idle, about 700 turns a minute (four cylinders:
  // 23 firings a second), a little unsteady, the fan's air over it; no clatter (its fuel is gas). What is heard of it is its
  // harmonics, 70-450 Hz, not the 23 Hz itself. As the page's, with no end (the fan's breaths are laid down by tick), and one
  // change, measured (work/guide_pass/audition_immersion/measure_built2.py): its low-pass opened from 320 to 450 Hz. At the page's
  // 320 Hz every one of its bands sat under the stuck music's bass and pads (63-315 Hz) even at the most the footsteps rule
  // allows: the harmonics it keeps now, 400-630 Hz, are where that bed is thin, so it is heard beside the cab at the same loudness
  taxi_idle: (s, t, d) => {
    const c = s.ctx, g = c.createGain(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(), wob = c.createOscillator(), wg = c.createGain(), dr = c.createOscillator(), dg = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 450; lp.Q.value = 0.7;
    hp.type = 'highpass'; hp.frequency.value = 75; hp.Q.value = 0.7;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(1, t + 0.6);
    wob.frequency.value = 0.7; wg.gain.value = 0.08; wob.connect(wg).connect(g.gain);   // the idle hunting a little
    dr.frequency.value = 0.23; dg.gain.value = 18; dr.connect(dg);                      // and drifting in pitch (cents)
    const osc = [wob, dr];
    for (const [f, type, a] of [[23.4, 'sawtooth', 0.5], [46.8, 'sawtooth', 0.2], [117, 'sine', 0.04]]) {
      const o1 = c.createOscillator(), og = c.createGain(); o1.type = type; o1.frequency.value = f; og.gain.value = a; dg.connect(o1.detune);
      o1.connect(og).connect(lp); osc.push(o1);
    }
    lp.connect(hp).connect(g); g.connect(d);
    for (const x of osc) x.start(t);
    let fanAt = t, stopped = false;
    const tick = (now) => { while (!stopped && fanAt < now + 3) { s._noiseBurst(fanAt, 1.4, 0.03, d, { freq: 420, q: 0.5, attack: 0.5 }); fanAt += 0.9; } };   // the fan
    tick(t);
    return { tick, stop: (at) => { stopped = true; for (const x of osc) { try { x.stop(at + 0.05); } catch (e) { /* stopped */ } } } };
  },
  // WIND IN THE EMPTIED VILLAGE (Shek Tsai Leng, state b only, from the emptying's swap; ?stlwind=0). The author, 2026-11-28: "i
  // think the present shek tsai leng cleared maybe should have a wind sound if you can get that". Try C of three on the audition
  // page (work/guide_pass/audition_immersion, round 3; chosen by Claude, not yet heard by anyone): GUSTS ONLY, one of 4-9 s
  // every 15-40 s (the first 12-20 s after the start), near-silence between, so the emptied place keeps its silence and the
  // wind gives it a shape. The first gust rises from the swap, under the fade, and peaks under the September card. Floor b is
  // air under 300-600 Hz already: this is high-passed (220 Hz) and lives above it, brighter as it strengthens; no narrow band
  // (no whistle). Moved from the page unchanged (immersion5.js windEnvelope, windVoice, WIND.c)
  stl_wind: (s, t, d) => windVoice(s, t, d, windEnvelope('gusts'), { lo: 300, span: 820, q: 0.5, hp: 220, top: 1000, topSpan: 1700, level: 1 }),
};
export const HOLD_SLOTS = Object.keys(HOLDS);

// the wind's parts (2026-11-28; from the audition page's immersion5.js, unchanged). A long stereo noise (a 1 s loop under a
// slow filter is heard as a pattern): 7.3 s, the two sides apart; one per audio context
const WIND_NOISE = new WeakMap();
function longNoise(c) {
  if (WIND_NOISE.has(c)) return WIND_NOISE.get(c);
  const n = Math.round(c.sampleRate * 7.3), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const x = b.getChannelData(ch); for (let i = 0; i < n; i++) x[i] = Math.random() * 2 - 1; }
  WIND_NOISE.set(c, b); return b;
}
// a wooden creak (the bench, 2026-11-28; from the audition page's immersion5.js, unchanged): friction, the joint sticking and
// slipping tens to a couple of hundred times a second and never evenly, heard only through the timber's damped resonances
const BENCH_MODES = [[230, 6, 0.35], [560, 8, 0.9], [1250, 9, 0.7], [2500, 11, 0.3]];   // the seat plank and its frame: Hz, Q, level
function woodBody(s, dest, modes = BENCH_MODES) {
  const c = s.ctx, sum = c.createGain(), lp = c.createBiquadFilter(), hp = c.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 3500; hp.type = 'highpass'; hp.frequency.value = 150; hp.connect(lp).connect(dest);
  for (const [f, q, a] of modes) { const bp = c.createBiquadFilter(), g = c.createGain(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q; g.gain.value = a; sum.connect(bp).connect(g).connect(hp); }
  return sum;
}
// the slip rate f0 -> f1 over dur, jittered; catches: [at, len] the joint holds for len seconds and lets go a little louder
function stickSlip(s, t, dest, { f0, f1, dur, peak, catches = [], jitter = 90 }) {
  const c = s.ctx, o = c.createOscillator(), g = c.createGain(), jn = c.createBufferSource(), jl = c.createBiquadFilter(), jg = c.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  jn.buffer = longNoise(c); jn.loop = true; jl.type = 'lowpass'; jl.frequency.value = 45; jg.gain.value = jitter * 60;
  jn.connect(jl).connect(jg).connect(o.detune);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.05);
  for (const [at, len] of catches) {
    g.gain.setValueAtTime(peak * 0.9, t + at); g.gain.linearRampToValueAtTime(peak * 0.05, t + at + 0.012);
    g.gain.setValueAtTime(peak * 0.05, t + at + len); g.gain.linearRampToValueAtTime(peak * 1.3, t + at + len + 0.01); g.gain.linearRampToValueAtTime(peak, t + at + len + 0.08);
  }
  g.gain.setValueAtTime(peak, t + dur - 0.09); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest);
  o.start(t); o.stop(t + dur + 0.02); jn.start(t, Math.random() * 7); jn.stop(t + dur + 0.02);
}
// a slow, uneven envelope (0..1) as a function of seconds from the start. kind swells: one swell after another, 10-30 s each,
// rising over 30-50 % of it and falling to a floor of 0.12-0.3; kind gusts: a gust of 4-9 s, then near-silence until the next
// starts 15-40 s after this one began (the first sooner: 12-20 s). Both flutter a little (slow products of sines, never a
// regular wobble). The first rise starts from nothing, at the start
function windEnvelope(kind, rnd = Math.random) {
  const R = (a, b) => a + rnd() * (b - a), sm = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, x)));
  const ph = [R(0, 6.283), R(0, 6.283), R(0, 6.283)];
  let seg = null, n = 0;
  const make = (t0, F0) => {
    n++;
    if (kind === 'gusts') { const D = R(4, 9); return { t0, D, P: R(0.6, 1), F0: 0, F1: 0, r: n === 1 ? 0.5 : R(0.3, 0.45), next: t0 + (n === 1 ? R(12, 20) : R(15, 40)) }; }
    const D = R(10, 30); return { t0, D, P: R(0.55, 1), F0, F1: R(0.12, 0.3), r: R(0.3, 0.5), next: t0 + D };
  };
  return (t) => {
    if (!seg) seg = make(0, 0);
    while (t >= seg.next) seg = make(seg.next, seg.F1);
    const u = (t - seg.t0) / seg.D;
    if (u >= 1) return 0;
    const base = u < seg.r ? seg.F0 + (seg.P - seg.F0) * sm(u / seg.r) : seg.P + (seg.F1 - seg.P) * sm((u - seg.r) / (1 - seg.r));
    const flutter = 1 + 0.2 * Math.sin(6.283 * 0.41 * t + ph[0]) * Math.sin(6.283 * 0.17 * t + ph[1]) + 0.06 * Math.sin(6.283 * 1.3 * t + ph[2]);
    return Math.max(0, base * flutter);
  };
}
// one wind voice: the long noise through a broad band-pass whose middle rises with the envelope (lo + span x v), a high-pass under
// it (off floor b's air), a low-pass over it that opens as it strengthens (top + topSpan x v); its gain level x v^1.5. Laid down
// 0.2 s at a time, 8 s ahead of now (tick)
function windVoice(s, t, d, env, { lo = 260, span = 520, q = 0.6, hp = 180, top = 900, topSpan = 1400, level = 1 } = {}) {
  const c = s.ctx, src = c.createBufferSource(), bp = c.createBiquadFilter(), h = c.createBiquadFilter(), l = c.createBiquadFilter(), g = c.createGain();
  src.buffer = longNoise(c); src.loop = true;
  bp.type = 'bandpass'; bp.Q.value = q; bp.frequency.setValueAtTime(lo, t);
  h.type = 'highpass'; h.frequency.value = hp; h.Q.value = 0.5;
  l.type = 'lowpass'; l.Q.value = 0.5; l.frequency.setValueAtTime(top, t);
  g.gain.setValueAtTime(0, t);
  src.connect(bp).connect(h).connect(l).connect(g).connect(d);
  src.start(t, Math.random() * 7);
  let at = 0, stopped = false;
  const tick = (now) => {
    while (!stopped && t + at < now + 8) {
      at += 0.2;
      const v = env(at);
      g.gain.linearRampToValueAtTime(level * Math.pow(v, 1.5), t + at);
      bp.frequency.linearRampToValueAtTime(lo + span * Math.min(1.2, v), t + at);
      l.frequency.linearRampToValueAtTime(top + topSpan * Math.min(1.2, v), t + at);
    }
  };
  tick(t);
  return { tick, stop: (when) => { stopped = true; try { src.stop(when + 0.05); } catch (e) { /* stopped */ } } };
}

// Time-jump options (only at the exit door). The author prefers the first swell (2026-11-11); the
// tape / step-print / clock / radio options were too cliched and are gone. Two quiet variations of the
// swell remain to compare. Original placeholders, not taken from any recording.
export const TIME_SHIFT = {
  // the step-printed jump: the background music and birds freeze into a stutter, the swell rises out of it,
  // and at the flash the music resumes in the new era with the theme, the real bird answering. That needs the
  // music (game/src/music.js Music.timeSkip, called by the scene); played alone it is the swell
  doyle: (s, t, d) => PLACEHOLDERS._swell(s, t + 0.7, d),
  // the first placeholder: a rising, slowly detuning chord with air rising under it
  swell: (s, t, d) => PLACEHOLDERS._swell(s, t, d),
  // the Shek Tsai Leng emptying (2026-12-04, the author: "there should be a transition, similar to 1982 to present lhtc, with
  // sound as well ... shorter"): the same swell and rising air on Esus4 (E B E A), not A major: the theme lands home on A major
  // once only, at Ho Sheung Heung (docs/hsh_sound_plan.md), and here it rings under the bell's last note, B (stl_sound_plan
  // beat 10). note_by: claude
  swell_sus: (s, t, d) => PLACEHOLDERS._swell(s, t, d, [[164.81, 0.11], [246.94, 0.1], [329.63, 0.09], [440, 0.05]]),
  // the swell, with the present arriving under it: the author's own village recording (manifest slot
  // time_shift_bed) fades in muffled and opens up, as if coming into focus. Without the file: the swell alone
  swell_field: (s, t, d) => {
    PLACEHOLDERS._swell(s, t, d);
    const takes = s.buffers.time_shift_bed;
    if (!takes) return;
    const B = { from_s: 0, to_s: 4, fade_out_s: 1.2, ...(s.style.sound?.time_shift_bed || {}) };
    const len = Math.max(0.5, B.to_s - B.from_s), t0 = t + 0.5, end = t0 + len;
    const c = s.ctx, src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = takes[0];
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t0); lp.frequency.exponentialRampToValueAtTime(12000, t0 + Math.min(2.5, len * 0.7));
    const v = s.volumes.time_shift_bed ?? 1;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + Math.min(1.6, len * 0.4));
    g.gain.setValueAtTime(v, Math.max(t0 + 0.1, end - B.fade_out_s)); g.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(lp).connect(g).connect(d);
    src.start(t0, B.from_s); src.stop(end + 0.05);
  },
  // call and answer: the swell sings the theme while the screen fades to white; when the present appears,
  // the real bird (time_shift_bed, from answer_from_s) answers
  swell_answer: (s, t, d) => {
    d.connect(s._reverb());
    PLACEHOLDERS._swell(s, t, d);
    s.playMotif(t + 0.6, d, { peak: 0.13 });
    const takes = s.buffers.time_shift_bed;
    if (!takes) return;
    const B = { answer_from_s: 0, answer_s: 4, fade_out_s: 1.2, ...(s.style.sound?.time_shift_bed || {}) };
    const t0 = t + 3.2, end = t0 + B.answer_s;
    const c = s.ctx, src = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = takes[0];
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(2000, t0); lp.frequency.exponentialRampToValueAtTime(14000, t0 + 0.6);
    const v = s.volumes.time_shift_bed ?? 1;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.4);
    g.gain.setValueAtTime(v, Math.max(t0 + 0.5, end - B.fade_out_s)); g.gain.exponentialRampToValueAtTime(0.0001, end);
    src.connect(lp).connect(g).connect(d);
    src.start(t0, B.answer_from_s); src.stop(end + 0.05);
  },
  // the same swell, an octave lower and slower, sinking slightly at the end like a slowed sample
  swell_slow: (s, t, d) => {
    d.connect(s._reverb());
    for (const [f, a] of [[110, 0.12], [138.6, 0.1], [165, 0.1], [220, 0.06]]) {
      const c = s.ctx, o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, t);
      o.detune.setValueAtTime(-6, t); o.detune.linearRampToValueAtTime(6, t + 3); o.detune.linearRampToValueAtTime(-70, t + 4.4);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a, t + 2.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
      o.connect(g).connect(d); o.start(t); o.stop(t + 4.7);
    }
    s._noiseBurst(t, 3.4, 0.06, d, { type: 'bandpass', freq: 300, freqEnd: 3200, q: 0.7, attack: 2.0 });
  },
  // the swell with a wordless, airy voice pad ("ah") drifting over it
  swell_voice: (s, t, d) => {
    const c = s.ctx;
    d.connect(s._reverb());
    PLACEHOLDERS._swell(s, t, d);
    const sum = c.createGain(), g = c.createGain();
    sum.gain.value = 0.33;
    for (const [f, q] of [[750, 8], [1150, 9], [2600, 12]]) {        // the formants of an open "ah"
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      g.connect(bp).connect(sum);
    }
    sum.connect(d);
    g.gain.setValueAtTime(0.0001, t + 0.3); g.gain.exponentialRampToValueAtTime(0.5, t + 1.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.6);
    const vib = c.createOscillator(), vg = c.createGain();
    vib.frequency.value = 5.2; vg.gain.value = 9; vib.connect(vg);
    for (const [f, det] of [[277.2, -7], [277.2, 7], [415.3, 0]]) {   // two voices in unison and one a fifth up
      const o = c.createOscillator();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      o.detune.setValueAtTime(det, t + 2.4); o.detune.linearRampToValueAtTime(det - 60, t + 3.6);
      vg.connect(o.detune);
      o.connect(g); o.start(t + 0.3); o.stop(t + 3.7);
    }
    vib.start(t + 0.3); vib.stop(t + 3.7);
    s._noiseBurst(t + 0.3, 3.2, 0.03, sum, { type: 'highpass', freq: 5000, attack: 1.2 });    // breath
  },
};
export const TIME_SHIFT_STYLES = Object.keys(TIME_SHIFT);

// Footsteps, one placeholder per surface: soft, light pats, like a child's steps in Ocarina of Time
// (the author, 2026-11-11). Muffled (low-passed), slow-ish attacks, no hard clicks or ringing.
// v: a small pitch change per foot and per step
const FOOTSTEPS = {
  paving: (s, t, d, v) => { s._noiseBurst(t, 0.07, 0.3, d, { type: 'lowpass', freq: 1100 * v, attack: 0.006 }); s._tone('sine', 190 * v, t, 0.06, 0.22, d, { attack: 0.005, freqEnd: 130 }); },
  grass: (s, t, d, v) => { s._noiseBurst(t, 0.1, 0.22, d, { type: 'lowpass', freq: 1700 * v, attack: 0.015 }); s._noiseBurst(t + 0.03, 0.06, 0.08, d, { freq: 2600 * v, q: 0.8, attack: 0.01 }); },
  wood: (s, t, d, v) => { s._tone('sine', 230 * v, t, 0.07, 0.2, d, { attack: 0.004, freqEnd: 170 }); s._noiseBurst(t, 0.05, 0.15, d, { type: 'lowpass', freq: 900 * v, attack: 0.004 }); },
  terrazzo: (s, t, d, v) => { s._noiseBurst(t, 0.05, 0.25, d, { type: 'lowpass', freq: 1900 * v, attack: 0.004 }); s._tone('sine', 260 * v, t, 0.05, 0.14, d, { attack: 0.004, freqEnd: 190 }); },
};
export const FOOTSTEP_SURFACES = Object.keys(FOOTSTEPS);

export const PLACEHOLDER_SLOTS = Object.keys(PLACEHOLDERS).filter(k => !k.startsWith('_'));
