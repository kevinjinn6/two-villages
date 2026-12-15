// Background music: a slow, warm progression built on the game's theme (ui_style.yaml motif), with the
// author's birdsong (MVI_5287, manifest slot time_shift_bed) looping softly under it. The same piece plays
// in both eras with a different voice: 1982 warmer and rounder, the present cleaner and brighter.
// At the time jump it freezes (the last chord and the birds caught in a stutter, like step-printed film)
// and resumes in the new era with the theme, the real bird answering.
// Settings: ui_style.yaml "music" and "sound.volumes" (music, birds). Generated placeholder, not a recording.
//
// The author, 2026-11-11: no music in the scenes for now -- the birds alone, as an ambience bed like the 1982
// viewer's story chapters (mode "ambience"), or the song very faintly ("faint"). The song is kept for
// flashbacks or other uses ("full").

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const hz = (name) => {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(String(name).trim());
  if (!m) throw new Error(`music: "${name}" is not a note name (e.g. A2, C#4, Bb3)`);
  const midi = 12 * (+m[3] + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * Math.pow(2, (midi - 69) / 12);
};

const DEFAULTS = {
  tempo_bpm: 64,
  bars: [
    { bass: 'A2', chord: ['E3', 'G#3', 'B3', 'C#4'] },     // A major 9
    { bass: 'F#2', chord: ['A3', 'C#4', 'E4', 'G#4'] },    // F# minor 9
    { bass: 'D2', chord: ['F#3', 'A3', 'C#4', 'E4'] },     // D major 9
    { bass: 'E2', chord: ['A3', 'B3', 'D4', 'F#4'] },      // E 9 sus 4
  ],
  theme_every_cycles: 2,
};

// how each era sounds (the arrangement is the same)
const VOICE = {
  '1982-12': { padType: 'triangle', padLp: 1100, padPeak: 0.05, keys: 'ep', keysLp: 2800, keysPeak: 0.07, bassPeak: 0.13, wow: 4 },
  present: { padType: 'sine', padLp: 2200, padPeak: 0.045, keys: 'piano', keysLp: 7000, keysPeak: 0.055, bassPeak: 0.1, wow: 0 },
};

export class Music {
  // scene: the scene file's `music:` (a voice of its own, e.g. Shek Tsai Leng's 'stuck': rendered loops in place of the
  // generated song and the birds; docs/stl_sound_plan.md items 1, 3, 4)
  constructor(sound, { mode, scene, cicadas = 0 } = {}) {
    this.sound = sound;
    this.cicadaGain = cicadas;   // the page's ambience.cicadas (0 = none): where the author's fieldwork heard them
    this.scene = scene || null;
    this.stuck = scene?.voice === 'stuck';
    // the stuck voice is 35 cents flat: the game's small bell (sound.js _bell: the puzzle's notes) plays in its tuning there,
    // so it never beats against the bed. It was also more muted there (2.4 kHz, 0.7); the author, 2026-11-28, after
    // listening: "lift": as loud and as open as elsewhere (a scene file may still set bell_lp_hz / bell_ui_gain)
    if (this.stuck) { sound.tuneCents = scene.tune_cents ?? -35; sound.bellLp = scene.bell_lp_hz ?? 3200; sound.bellGain = scene.bell_ui_gain ?? 1; }
    // a cue may ask the background to step back for its length (sound.js bell cue variant c): the music and the floor, not the spots
    sound.duckBed = (secs, db, o) => this.cueDuck(secs, db, o);
    this.style = sound.style;
    this.cfg = { ...DEFAULTS, ...(this.style.music || {}) };
    this.mode = mode || this.cfg.mode || 'ambience';     // ambience | faint | full
    this.running = false;
    // the stuck voice's scene state (Shek Tsai Leng's emptying, plan beats 10-12): bedWant a | b | null (which floor);
    // noMusic: the music has left (state b, or the early exit); stateB: the emptied state (no bell)
    this.bedWant = 'a'; this.noMusic = false; this.stateB = false; this.bedBAt = 0;
    this.era = '1982-12';
  }

  get ctx() { return this.sound.ctx; }
  get barDur() { return 4 * 60 / (this.cfg.tempo_bpm || 64); }
  vol(k) { return (this.sound.volumes[k] ?? (k === 'music' ? 0.35 : 0.4)); }
  // the music's level for the current mode (the birds keep their own)
  // No music inside the clinic (the author, 2026-11-12): under a roof the song fades out; the birds go on, muffled.
  musicLevel() {
    if (this.stuck) return this.mode === 'ambience' || this.indoor ? 0.0001 : this.vol('music') * (this.scene.gain ?? 1);   // the music IS the bed: never 'faint'
    return this.mode === 'ambience' || this.indoor ? 0.0001 : this.mode === 'faint' ? (this.cfg.faint_volume ?? 0.08) : this.vol('music');
  }
  birdLevel() { return this.vol('birds') * (this.indoor ? (this.cfg.indoor_birds ?? 0.45) : 1); }

  // the player went under a roof (true) or out (false): the song fades, the birds drop and lose their top
  setIndoor(on) {
    if (this.stuck && this.scene.indoor === 'never') on = false;   // a canopy or an overhang is not indoors (plan item 3)
    if (this.indoor === !!on) return;
    this.indoor = !!on;
    if (!this.musicBus) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.musicLevel(), t, 0.6);
    this.birdBus.gain.setTargetAtTime(this.birdLevel(), t, 0.5);
    this.birdLp.frequency.setTargetAtTime(this.indoor ? 1800 : 20000, t, 0.5);
  }

  setMode(m) {
    this.mode = m;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(this.musicLevel(), this.ctx.currentTime, 0.4);
  }

  _buses() {
    if (this.musicBus) return;
    const c = this.ctx;
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicLevel();
    this.birdBus = c.createGain(); this.birdBus.gain.value = this.birdLevel();
    this.birdLp = c.createBiquadFilter(); this.birdLp.type = 'lowpass'; this.birdLp.frequency.value = this.indoor ? 1800 : 20000;
    this.fxBus = c.createGain(); this.fxBus.gain.value = 1;
    this.talkGain = c.createGain(); this.talkGain.gain.value = 1;   // the duck under talk and reads (scene music.duck_talk_db)
    this.cueGain = c.createGain(); this.cueGain.gain.value = 1;     // the duck under a cue (cueDuck): the music and the floor or birds
    this.musicBus.connect(this.talkGain);
    this.birdBus.connect(this.birdLp);
    for (const b of [this.talkGain, this.birdLp]) b.connect(this.cueGain);
    for (const b of [this.cueGain, this.fxBus]) { b.connect(this.sound.out); b.connect(this.sound._reverb()); }
  }

  // the background steps back for a cue: db (default -6) within about 0.12 s, held secs, back over about 1.2 s. Its own gain
  // (cueGain), so it never fights the talk duck or duck()
  cueDuck(secs = 2, db = -6, o) {
    if (!this.cueGain || !this.ctx) return;
    this.sound.duckParam(this.cueGain.gain, secs, db, o);
  }

  setVolume(k, v) {
    this.sound.volumes[k] = v;
    if (!this.musicBus) return;
    if (k === 'music') this.musicBus.gain.setTargetAtTime(this.musicLevel(), this.ctx.currentTime, 0.1);
    else this.birdBus.gain.setTargetAtTime(this.birdLevel(), this.ctx.currentTime, 0.1);
  }

  start(era) {
    if (!this.ctx || this.running) return;
    this._buses();
    this.era = era;
    this.running = true;
    this.bar = 0; this.cycle = 0;
    if (this.stuck) { this.stuckLoops = {}; this.timer = setInterval(() => this._stuckTick(), 100); this._stuckTick(); return; }
    this.nextBar = this.ctx.currentTime + 0.2;
    this._birdsFrom(this.ctx.currentTime + 0.2, 4);
    this.timer = setInterval(() => this._tick(), 100);
  }

  // ---------- the 'stuck' voice (Shek Tsai Leng): the music loop on the music bus, the floor on the bird bus. Each
  // starts as soon as its file has loaded (they load one by one after the first click). Entry (plan beat 1): the floor
  // in over bed_in_s; the music from enter_delay_s, rising over enter_s. After the map jump the music enters at the
  // handover instead, in step with the score's own stuck voice (enterAtHandover)
  enterAtHandover({ fade_s = 15, offset_s = 0.4 } = {}) { this.stuckEnter = { delay: 0, fade: fade_s, offset: offset_s }; }

  _stuckTick() {
    if (!this.running) return;
    const S = this.scene, c = this.ctx, B = this.sound.buffers;
    const go = (key, slot, bus, delay, fade, offset = 0, level = 1) => {
      if (this.stuckLoops[key] || !slot || !B[slot]) return;
      const t = c.currentTime + 0.05, src = c.createBufferSource(), g = c.createGain();
      src.buffer = B[slot][0]; src.loop = true;
      g.gain.setValueAtTime(0.0001, t); g.gain.setValueAtTime(0.0001, t + delay); g.gain.linearRampToValueAtTime(level, t + delay + fade);
      src.connect(g).connect(bus); src.start(t, offset % src.buffer.duration);
      this.stuckLoops[key] = { src, g };
    };
    const E = this.stuckEnter || { delay: S.enter_delay_s ?? 2, fade: S.enter_s ?? 8, offset: 0 };
    if (!this.noMusic) go('music', S.loop, this.musicBus, E.delay, E.fade, E.offset);
    if (this.bedWant === 'a') go('floor', S.bed, this.birdBus, 0, S.bed_in_s ?? 2.5, 0, S.bed_gain ?? 1);
    else if (this.bedWant === 'b' && c.currentTime >= this.bedBAt) go('floor_b', S.bed_b, this.birdBus, 0, S.bed_b_in_s ?? 3, 0, S.bed_gain ?? 1);
    this._talkDuck();
  }

  // the music under talk and reads (plan item 2): body.talking (a conversation or a read open) lowers the music, not the
  // floor, by scene duck_talk_db (-8 dB), duck_down_s (0.8 s) down and duck_up_s (1.5 s) back
  _talkDuck() {
    const db = this.scene?.duck_talk_db;
    if (db == null || !this.talkGain) return;
    const on = typeof document !== 'undefined' && document.body.classList.contains('talking');
    if (on === !!this.ducked) return;
    this.ducked = on;
    const t = this.ctx.currentTime, S = this.scene;
    this.talkGain.gain.cancelScheduledValues(t);
    this.talkGain.gain.setTargetAtTime(on ? 10 ** (db / 20) : 1, t, (on ? (S.duck_down_s ?? 0.8) : (S.duck_up_s ?? 1.5)) / 3);
  }

  _fadeLoop(key, secs) {   // one of the stuck voice's loops out (linear, secs) and stopped
    const l = this.stuckLoops?.[key];
    if (!l) return;
    const t = this.ctx.currentTime;
    l.g.gain.cancelScheduledValues(t); l.g.gain.setValueAtTime(Math.max(0.0001, l.g.gain.value), t); l.g.gain.linearRampToValueAtTime(0.0001, t + secs);
    try { l.src.stop(t + secs + 0.1); } catch (e) { /* stopped */ }
    delete this.stuckLoops[key];
  }

  // a page opened in a later state (the emptied village on a reload): no music, its own floor from the start
  setSceneState(name) {
    if (name === 'b') { this.stateB = true; this.noMusic = true; this.bedWant = 'b'; this.bedBAt = 0; }
  }

  // the scene's events (test_scene.js sceneEvent; plan beats 7, 10-12), for the stuck voice only:
  //   state b begin    the music leaves on its last note: the loop falls away over leave_s (5 s), the bell plays the
  //                    theme's last note (bell_last) caught in its echo; floor a out over bed_out_s (3 s)
  //   state b card     near silence under the card for hush_s (4 s), then floor b (bed_b) in over bed_b_in_s (3 s)
  //   zone action      sound.music fade_unresolved: the music out over 4 s, the floor over 2 s (the early exit, before the
  //                    music can resolve); sound.bed out_2s: the floor out over 2 s (the way out after the emptying)
  //   leave / back     everything out over 2 s as the next scene's card goes up; back (the stand-in's button) returns
  onSceneEvent(d) {
    if (!this.stuck || !d) return;
    const S = this.scene, c = this.ctx;
    if (d.kind === 'state' && d.state === 'b') {
      if (d.phase === 'begin') {
        this.stateB = true; this.noMusic = true; this.bedWant = null;
        if (!this.running || !c) return;
        this._fadeLoop('music', S.leave_s ?? 5);
        this._fadeLoop('floor', S.bed_out_s ?? 3);
        const b = S.bell_last && this.sound.buffers[S.bell_last];
        if (b && this.musicBus) {
          const src = c.createBufferSource(), g = c.createGain();
          src.buffer = b[0]; g.gain.value = S.bell_last_gain ?? 1;
          src.connect(g).connect(this.musicBus); src.start(c.currentTime + (S.bell_last_at_s ?? 0.5));
          this.lastNote = { at: c.currentTime + (S.bell_last_at_s ?? 0.5), dur: b[0].duration };
        }
      } else if (d.phase === 'card' || (d.phase === 'settled' && this.bedWant !== 'b')) {
        this.bedWant = 'b'; this.bedBAt = (c?.currentTime ?? 0) + (d.phase === 'card' ? (S.hush_s ?? 4) : 0);
      }
    } else if (d.kind === 'zone' && d.phase === 'action' && d.sound) {
      this.beforeExit ||= { noMusic: this.noMusic, bedWant: this.bedWant };
      if (d.sound.music === 'fade_unresolved') { this.noMusic = true; this._fadeLoop('music', 4); }
      if (d.sound.music === 'fade_unresolved' || d.sound.bed === 'out_2s') { this.bedWant = null; this._fadeLoop('floor', 2); this._fadeLoop('floor_b', 2); }
    } else if (d.kind === 'leave') {
      this.beforeExit ||= { noMusic: this.noMusic, bedWant: this.bedWant };
      this.noMusic = true; this.bedWant = null;
      for (const k of ['music', 'floor', 'floor_b']) this._fadeLoop(k, 2);
    } else if (d.kind === 'back' && this.beforeExit) {
      Object.assign(this, this.beforeExit); this.beforeExit = null; this.bedBAt = 0;
      this.stuckEnter = { delay: 0, fade: 3, offset: Math.random() * 60 };
    }
  }

  // what the background is doing (the checks): each loop's gain, the buses, the duck
  snapshot() {
    const v = (g) => (g ? +g.gain.value.toFixed(4) : null);
    return { running: this.running, stuck: this.stuck, mode: this.mode, stateB: this.stateB, noMusic: this.noMusic, bedWant: this.bedWant,
      musicBus: v(this.musicBus), talkDuck: v(this.talkGain), cueDuck: v(this.cueGain), birdBus: v(this.birdBus),
      loops: Object.fromEntries(Object.entries(this.stuckLoops || {}).map(([k, l]) => [k, v(l.g)])), lastNote: this.lastNote || null };
  }

  // the theme once on the bell (plan beat 5: the first look at the Y1 vats); the scene decides when
  bell() {
    const b = this.scene?.bell && this.sound.buffers[this.scene.bell];
    if (!b || !this.running || !this.musicBus || this.stateB || this.noMusic) return false;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = b[0]; g.gain.value = this.scene.bell_gain ?? 1;
    src.connect(g).connect(this.musicBus); src.start(c.currentTime + 0.05);
    return true;
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
    if (this.stuckLoops) {
      const t = this.ctx.currentTime;
      for (const l of Object.values(this.stuckLoops)) { l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0.0001, t, 0.4); try { l.src.stop(t + 2.5); } catch (e) { /* stopped */ } }
      this.stuckLoops = null; this.stuckEnter = null;
    }
    if (this.roomBus) {   // the room goes quiet with the rest
      const bus = this.roomBus, voices = this.roomVoices, rec = this.roomRec;
      bus.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.3);
      setTimeout(() => { for (const v of voices) try { v.src.stop(); } catch (e) { /* stopped */ } try { rec?.stop(); } catch (e) { /* stopped */ } bus.disconnect(); }, 2000);
      this.roomBus = null; this.roomRec = null; this.roomStop = null; this.roomLevel = null;
    }
    if (!this.musicBus) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(0, t, 0.3);
    this._birdStop(t, 0.6);
    this._cicadaStop(t, 0.6);
    setTimeout(() => { if (!this.running) { this.musicBus.gain.cancelScheduledValues(0); this.musicBus.gain.value = this.musicLevel(); } }, 2500);
  }

  setEra(era) { this.era = era; }

  _tick() {
    if (!this.running) return;
    const ahead = this.ctx.currentTime + 0.4;
    while (this.nextBar < ahead) {
      this._bar(this.nextBar, this.bar);
      this.nextBar += this.barDur;
      this.bar = (this.bar + 1) % this.cfg.bars.length;
      if (this.bar === 0) this.cycle++;
    }
    if (this.birdNext && this.birdNext < ahead) this._birdsFrom(this.birdNext, 0);
    this._cicadas();
    this._room(ahead);
  }

  // ---------- the clinic's room (the author, 2026-11-12): a low murmur of the waiting crowd and now and then a cough,
  // indoors in 1982 only, lower while you are talking to someone. The manifest slots clinic_murmur (a loop) and cough
  // (takes) take the author's recordings once listened through (no radio music, no interviewee's voice, no words that
  // can be made out); until then a generated stand-in: band-passed noise in syllable-length puffs from several "voices",
  // through a low-pass, so it reads as talk across a hall without any words. Analogue tier.
  // roomGain (0-1, set by the scene: the author, 2026-11-17, the murmur was heard outside the centre): 1 in the clinic's
  // rooms, lower on its verandahs, 0 elsewhere (any roof used to count: the Bungalow, the outbuildings, village houses)
  _roomWanted() { return this.running && this.indoor && this.era === '1982-12' && (this.roomGain ?? 1) > 0; }

  _room(ahead) {
    const c = this.ctx, want = this._roomWanted();
    const talking = typeof document !== 'undefined' && document.body.classList.contains('talking');
    if (want && !this.roomBus) {
      this.roomBus = c.createGain(); this.roomBus.gain.value = 0.0001;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900;
      this.roomBus.connect(lp); lp.connect(this.sound.out); lp.connect(this.sound._reverb());
      this.roomVoices = [];
      const rec = this.sound.buffers.clinic_murmur;
      if (rec) {
        const src = c.createBufferSource(); src.buffer = rec[0]; src.loop = true; src.connect(this.roomBus); src.start();
        this.roomRec = src;
      } else {
        if (!this.noiseBuf) {
          this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
          const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        }
        for (let v = 0; v < (this.cfg.room_voices ?? 6); v++) {
          const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
          src.buffer = this.noiseBuf; src.loop = true; src.loopStart = Math.random();
          bp.type = 'bandpass'; bp.Q.value = 2.2; g.gain.value = 0.0001;
          src.connect(bp).connect(g).connect(this.roomBus); src.start(c.currentTime, Math.random() * 1.5);
          const base = v % 2 ? 420 + Math.random() * 160 : 650 + Math.random() * 300;   // lower and higher voices
          this.roomVoices.push({ src, bp, g, base, next: c.currentTime + Math.random() * 2, left: 0 });
        }
      }
      this.coughNext = c.currentTime + 4 + Math.random() * 8;
    }
    if (!this.roomBus) return;
    // the recording came in after the room started (the files load one by one): swap the generated voices for it
    // (the author, 2026-11-16: "it sounds like wind, not people talking")
    if (want && !this.roomRec && this.sound.buffers.clinic_murmur) {
      for (const v of this.roomVoices) { try { v.g.gain.setTargetAtTime(0.0001, c.currentTime, 0.3); v.src.stop(c.currentTime + 1.5); } catch (e) { /* stopped */ } }
      this.roomVoices = [];
      const src = c.createBufferSource(), fade = c.createGain();
      src.buffer = this.sound.buffers.clinic_murmur[0]; src.loop = true;
      fade.gain.setValueAtTime(0.0001, c.currentTime); fade.gain.exponentialRampToValueAtTime(1, c.currentTime + 1.5);
      src.connect(fade).connect(this.roomBus); src.start(c.currentTime, Math.random() * src.buffer.duration);
      this.roomRec = src;
    }
    const level = want ? (this.vol('room') ?? 0.5) * (talking ? 0.35 : 1) * (this.roomGain ?? 1) : 0.0001;
    if (this.roomLevel !== level) { this.roomBus.gain.setTargetAtTime(Math.max(0.0001, level), c.currentTime, want ? 0.8 : 0.5); this.roomLevel = level; }
    if (!want) {   // walked out (or the jump): let it fade, then stop it
      if (!this.roomStop) this.roomStop = c.currentTime + 2.5;
      if (c.currentTime > this.roomStop) {
        for (const v of this.roomVoices) try { v.src.stop(); } catch (e) { /* stopped */ }
        try { this.roomRec?.stop(); } catch (e) { /* stopped */ }
        this.roomBus.disconnect(); this.roomBus = null; this.roomRec = null; this.roomStop = null; this.roomLevel = null;
      }
      return;
    }
    this.roomStop = null;
    for (const v of this.roomVoices) {   // syllables in phrases, phrases with pauses
      while (v.next < ahead) {
        const t = v.next;
        if (v.left <= 0) { v.left = 4 + Math.floor(Math.random() * 10); v.next = t + 0.8 + Math.random() * 2.6; continue; }
        const dur = 0.09 + Math.random() * 0.16, peak = 0.05 + Math.random() * 0.07;
        v.bp.frequency.setTargetAtTime(v.base * (0.8 + Math.random() * 0.5), t, 0.03);   // the vowel shifts: a tone language
        v.g.gain.setTargetAtTime(peak, t, 0.025); v.g.gain.setTargetAtTime(0.0001, t + dur, 0.05);
        v.left--; v.next = t + dur + 0.05 + Math.random() * 0.12;
      }
    }
    if (this.coughNext < ahead) {   // a cough somewhere in the hall
      const t = this.coughNext, takes = this.sound.buffers.cough;
      if (takes) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = takes[Math.floor(Math.random() * takes.length)]; g.gain.value = 0.6; s.connect(g).connect(this.roomBus); s.start(t); }
      else for (let k = 0, n = 1 + Math.floor(Math.random() * 3); k < n; k++)
        this.sound._noiseBurst(t + k * (0.22 + Math.random() * 0.08), 0.13, 0.5, this.roomBus, { freq: 500 + Math.random() * 300, q: 1.4, attack: 0.008 });
      this.coughNext = t + 7 + Math.random() * 14;
    }
  }

  _bar(t, i) {
    if (this.mode === 'ambience') { this.lastChord = this.cfg.bars[i].chord.map(hz); return; }   // birds only: no notes
    const b = this.cfg.bars[i], V = VOICE[this.era] || VOICE['1982-12'], beat = this.barDur / 4;
    const chord = b.chord.map(hz);
    this.lastChord = chord;
    // pad: the chord held across the bar
    for (const f of chord) this._pad(f, t, this.barDur + 0.6, V);
    // bass on the downbeat
    this._bass(hz(b.bass), t, this.barDur * 0.9, V);
    // keys: a few chord tones, sparse
    const pattern = [[0, 3], [1.5, 1], [2.5, 2], [3.25, 0]];
    for (const [bt, k] of pattern) this._key(chord[k] * 2, t + bt * beat, beat * 1.6, V);
    // the theme, every few cycles, on the first bar
    const every = Math.max(1, this.cfg.theme_every_cycles || 2);
    if (i === 0 && this.cycle % every === every - 1) this.sound.playMotif(t + beat * 0.5, this.musicBus, { peak: 0.12 });
  }

  _wow(osc, t, dur, cents) {
    if (!cents) return;
    const l = this.ctx.createOscillator(), g = this.ctx.createGain();
    l.frequency.value = 0.5; g.gain.value = cents;
    l.connect(g).connect(osc.detune); l.start(t); l.stop(t + dur);
  }

  _pad(f, t, dur, V) {
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = V.padLp;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(V.padPeak, t + 0.9);
    g.gain.setValueAtTime(V.padPeak, t + dur - 0.9);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    lp.connect(g).connect(this.musicBus);
    for (const det of [-6, 6]) {
      const o = c.createOscillator();
      o.type = V.padType; o.frequency.value = f; o.detune.value = det;
      this._wow(o, t, dur, V.wow);
      o.connect(lp); o.start(t); o.stop(t + dur + 0.05);
    }
  }

  _bass(f, t, dur, V) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(V.bassPeak, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
  }

  _key(f, t, dur, V, dest = this.musicBus, peak = V.keysPeak) {
    const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = V.keysLp;
    const car = c.createOscillator();
    car.frequency.value = f;
    if (V.keys === 'ep') {   // a soft electric piano: two-operator FM, the bell fading fast
      const mod = c.createOscillator(), mg = c.createGain();
      mod.frequency.value = f; mg.gain.setValueAtTime(f * 1.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.08, t + 0.5);
      mod.connect(mg).connect(car.frequency); mod.start(t); mod.stop(t + dur + 0.6);
      this._wow(car, t, dur + 0.6, V.wow);
    } else car.type = 'triangle';
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(peak * 0.3, t + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
    car.connect(lp).connect(g).connect(dest); car.start(t); car.stop(t + dur + 0.6);
  }

  // which bird bed: in 1982 the Fanling Wai sparrows (manifest bed_1982, MVI_5226) when loaded; the present keeps the
  // motif's bird (time_shift_bed, MVI_5287), heard first after the jump (the author, 2026-11-12)
  _bedTakes() { return (this.era === '1982-12' && this.sound.buffers.bed_1982) || this.sound.buffers.time_shift_bed; }

  // the bird recording, looping with overlapping fades. Equal-power curves (sin in, cos out): the two takes sum to a
  // steady level across the overlap (two exponential ramps met at about -37 dB: a 0.75 s hole every loop; review A4)
  _birdsFrom(t, fadeIn) {
    const takes = this._bedTakes();
    if (!takes || !this.running) { this.birdNext = this.running ? t + 1 : null; return; }
    const c = this.ctx, buf = takes[0], src = c.createBufferSource(), g = c.createGain();
    const D = buf.duration, xf = 1.5, fin = Math.max(0.05, fadeIn || xf);
    const curve = (up) => Float32Array.from({ length: 64 }, (_, i) => { const x = (i / 63) * Math.PI / 2; return Math.max(0.0001, up ? Math.sin(x) : Math.cos(x)); });
    src.buffer = buf;
    g.gain.value = 0.0001;
    g.gain.setValueCurveAtTime(curve(true), t, fin);
    g.gain.setValueCurveAtTime(curve(false), t + D - xf, xf);
    src.connect(g).connect(this.birdBus);
    src.start(t); src.stop(t + D + 0.05);
    this.birdSrc = { src, g, t0: t };
    this.birdNext = t + D - xf;
  }

  // ---------- the present's cicadas (manifest cicada_bed, MVI_8981; the author, 2026-11-24). OPT-IN per page (ambience.cicadas,
  // a gain): the author's own garden clips of 1 Aug 15:32-15:47 (MVI_5503, 5509-5515) hold no chorus (0.3-1.3 % of their
  // energy at 4-9 kHz; IMG_9077 by Ho Sheung Heung's hall, 18:22: 93 %): cicadas are patchy, in mature trees, not everywhere.
  // December 1982 has none. A 60 s loop made to wrap, on the bird bus (so it drops and muffles indoors with the
  // birds), at its own level (sound.volumes.cicadas). In once its file has loaded or the era turns to the present; out at 1982
  _cicadas() {
    const want = this.running && !this.stuck && this.era === 'present' && this.cicadaGain > 0, B = this.sound.buffers.cicada_bed;
    if (want && !this.cicadaSrc && B) {
      const c = this.ctx, t = c.currentTime + 0.05, src = c.createBufferSource(), g = c.createGain();
      src.buffer = B[0]; src.loop = true;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime((this.vol('cicadas') ?? 1) * this.cicadaGain, t + 4);
      src.connect(g).connect(this.birdBus); src.start(t, Math.random() * B[0].duration);
      this.cicadaSrc = { src, g };
    } else if (!want && this.cicadaSrc) this._cicadaStop(this.ctx.currentTime, 1.5);
  }

  _cicadaStop(t, fade) {
    const b = this.cicadaSrc;
    if (!b) return;
    b.g.gain.cancelScheduledValues(t);
    b.g.gain.setValueAtTime(b.g.gain.value || 0.5, t);
    b.g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    try { b.src.stop(t + fade + 0.05); } catch (e) { /* already stopped */ }
    this.cicadaSrc = null;
  }

  _birdStop(t, fade) {
    const b = this.birdSrc;
    if (!b) return;
    b.g.gain.cancelScheduledValues(t);
    b.g.gain.setValueAtTime(b.g.gain.value || 0.5, t);
    b.g.gain.exponentialRampToValueAtTime(0.0001, t + fade);
    try { b.src.stop(t + fade + 0.05); } catch (e) { /* already stopped */ }
    this.birdSrc = null;
  }

  // lower the background (song and birds) while another sound has the stage, then bring it back
  duck(holdS, { to = 0.15, back = 1.2 } = {}) {
    if (!this.musicBus) return;
    const t = this.ctx.currentTime;
    for (const [bus, level] of [[this.musicBus, this.musicLevel()], [this.birdBus, this.birdLevel()]]) {
      bus.gain.cancelScheduledValues(t);
      bus.gain.setTargetAtTime(Math.max(0.0001, level * to), t, 0.12);
      bus.gain.setTargetAtTime(level, t + holdS, back / 3);
    }
  }

  // The time jump, sound side. freeze_s: how long the stutter lasts before the swell carries it;
  // peak_s: when the new era begins (the picture's flash). Returns the time the music resumes.
  // hush_s: the near silence after the flash, under the arrival card, before the bird (review B, 2026-11-12)
  timeSkip(to, { peak_s = 2.3, hush_s = 1.5 } = {}) {
    if (!this.ctx) return;
    this._buses();
    const c = this.ctx, t = c.currentTime + 0.02;
    const wasRunning = this.running;
    this.running = false; clearInterval(this.timer);
    // 1. the music ducks away and its last chord freezes into a stutter, getting darker
    this.musicBus.gain.cancelScheduledValues(t);
    this.musicBus.gain.setTargetAtTime(0.0001, t, 0.12);
    const chord = this.lastChord || this.cfg.bars[0].chord.map(hz);
    const V = VOICE[this.era] || VOICE['1982-12'];
    const stut = c.createBiquadFilter(); stut.type = 'lowpass';
    stut.frequency.setValueAtTime(3000, t); stut.frequency.exponentialRampToValueAtTime(500, t + peak_s);
    stut.connect(this.fxBus);
    const rate = 8, n = Math.floor(peak_s * rate);
    if (this.mode !== 'ambience') {
      const level = this.mode === 'faint' ? 0.012 : 0.035;
      for (let i = 0; i < n; i++) {
        const k = 1 - i / n, tt = t + i / rate;
        for (const f of chord) this._key(f * 2, tt, 0.09, V, stut, level * k);
      }
    }
    // 2. the birds caught in tiny repeats of the moment they were at (still the era being left)
    const takes = this._bedTakes();
    if (takes) {
      const b = this.birdSrc, buf = takes[0];
      const at = b ? ((t - b.t0) % buf.duration) : 1.0;
      this._birdStop(t, 0.15);
      const g0 = this.vol('birds'), grains = Math.floor(peak_s * 14);
      for (let i = 0; i < grains; i++) {
        const tt = t + i / 14, k = 1 - i / grains, src = c.createBufferSource(), g = c.createGain();
        src.buffer = buf; src.playbackRate.value = i % 3 === 2 ? 0.5 : 1;
        g.gain.setValueAtTime(0.0001, tt); g.gain.linearRampToValueAtTime(g0 * 1.3 * k, tt + 0.05); g.gain.linearRampToValueAtTime(0.0001, tt + 0.14);
        src.connect(g).connect(this.fxBus);
        src.start(tt, Math.max(0, at + (Math.random() - 0.5) * 0.04), 0.16);
      }
    }
    // 3. the swell (the author's pick) rises out of it, peaking at the flash
    setTimeout(() => this.sound.play('time_shift', { style: 'swell', gain: this.cfg.swell_gain ?? 1.5 }), Math.max(0, (peak_s - 1.6) * 1000));
    // 4. after the flash: near silence (hush_s), then the real bird, then the new era's voice and the theme
    const back = t + peak_s + 0.2 + hush_s;
    this.era = to;
    this.bar = 0; this.cycle = Math.max(0, (this.cfg.theme_every_cycles || 2) - 1);
    this.nextBar = back + 1.0;
    this.musicBus.gain.setTargetAtTime(this.musicLevel(), back + 0.95, 0.25);
    this.running = true;
    this.birdNext = null;
    this.timer = setInterval(() => this._tick(), 100);
    setTimeout(() => { if (this.running) this._birdsFrom(Math.max(c.currentTime + 0.05, back), 0.6); }, Math.max(0, (back - 0.3 - c.currentTime) * 1000));
    return back;
  }
}
