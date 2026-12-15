// THE LOADS OF THIS TAB, KEPT ACROSS RELOADS (2026-12-07, the author's Quest 2 at Shek Tsai Leng: the page went back to its
// loading screen again and again, and a gap in the recording hid why; note_by: claude). A DIAGNOSTIC: it records, it does not
// say what caused a fault.
//
// Each page load writes one record into the tab's own store (sessionStorage, as flags.js keeps progress; a page reload and the
// browser's own reload of the tab keep it, a new tab does not) BEFORE anything expensive starts: the build, the scene, headset
// or not, how the browser says it navigated, whether the browser says it discarded the page before (document.wasDiscarded,
// where the browser has it: true / false / null = not offered), then each loading stage as it begins, whether play began,
// whether a VR session was presenting, a heartbeat while playing, the page's events in order (graphics context lost / restored,
// the page frozen / resumed by the browser where the browser reports it, page hidden), and how the page ended. The NEXT load
// reads the last record and says how that one ended, only as far as the record shows:
//   navigated      the game left on purpose (the time jump, a map jump, a new game: goTo)
//   app-reload     the game reloaded itself, and its stated reason (a context loss in play, the back/forward cache, Retry)
//   context-lost   the graphics context was lost (the sequence of losses and restores is given) and the game did not reload
//   unloaded       the page was unloaded (pagehide) with no reason of the game's: the player's own reload or close, or the browser's
//   discarded      no exit recorded, and this load's document.wasDiscarded says the browser discarded the page
//   no-exit        "previous run ended without a recorded exit; cause unknown": no end, no pagehide. A renderer crash, an
//                  out-of-memory kill, a discard by a browser that does not report it, or a pagehide that never ran all look the
//                  same from here. The stage and the last heartbeat say how far it got
// Nothing here changes play. One small JSON write per stage, per event and every 5 s while playing.
//
// THE AUTOMATIC RELOAD'S LIMIT (protection against repeated interrupted loads; the player's progress is in flags.js's store,
// never touched here): autoReloadAllowed() refuses a further automatic reload when this tab already made 2 within 10 minutes,
// or when this page itself came from an automatic reload and has not reached play. The page then says so and offers a reload
// by hand. interruptedStreak(): how many loads in a row (most recent first) of this scene ended without a recorded exit
// (no-exit, discarded) before or soon after play began: from 2 the page holds before its expensive setup and asks, so that
// repeated interrupted loads do not repeat by themselves.
// (r24, 2026-12-08; note_by: claude; the author's Quest r23: the recovered report was hard to read before the next load began, and a
// replaced tab starts with an empty sessionStorage) A COPY ON THIS BROWSER: every record is also mirrored (at most once a second)
// into localStorage under MIRROR, merged with the other tabs' records there, so the report page (game/test/xrreport.html) and a
// NEW tab still find a run that ended without a recorded exit: a tab with no records of its own takes the newest mirrored record of
// the last 30 minutes as "the load before" (said as from another tab). Records that had a VR session or a summary are kept before
// plain ones when old ones are dropped, here and in the mirror
const KEY = 'gpnt.boot.v1', MIRROR = 'gpnt.boot.mirror.v1', KEEP = 10, MIRROR_KEEP = 14, STAGES = 48, EVENTS = 24, AUTO_WINDOW_MS = 10 * 60 * 1000;
const NO_EXIT = 'previous run ended without a recorded exit; cause unknown';

const store = () => { try { return window.sessionStorage; } catch (e) { return null; } };
const lstore = () => { try { return window.localStorage; } catch (e) { return null; } };
const read = () => { try { const v = JSON.parse(store()?.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
export const readMirror = () => { try { const v = JSON.parse(lstore()?.getItem(MIRROR) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
const worth = (r) => !!(r && (r.exitSnap || r.recent || r.presenting));
// drop down to n records: the oldest plain ones first (no VR, no summary), the current one never
const trimTo = (arr, n, keep = null) => { while (arr.length > n) { let i = arr.findIndex((r) => r !== keep && !worth(r)); if (i < 0) i = arr[0] === keep ? 1 : 0; arr.splice(i, 1); } return arr; };
const secs = (ms) => `${(Math.max(0, ms || 0) / 1000).toFixed(1)} s`;
// the context events of a record, in order: "lost 41.2 s (play), restored 41.9 s, lost 63.0 s (play)"
export const ctxSeq = (r) => (r?.ev || []).filter((e) => e[0] === 'ctx-lost' || e[0] === 'ctx-restored')
  .map(([k, t, st, play]) => `${k === 'ctx-lost' ? 'lost' : 'restored'} ${secs(t)}${k === 'ctx-lost' ? ` at ${st}${play && st !== 'play' ? ' (in play)' : ''}` : ''}`).join(', ');
// the whole event sequence, short (r21: Exit VR, context loss, the summary, a reload asked for or held, page exit), last 12
export const evSeq = (r) => (r?.ev || []).filter((e) => e[0] !== 'visible').slice(-12)
  .map(([k, t, st, play]) => `${k} ${secs(t).replace(' s', '')}${k === 'ctx-lost' && st ? ` (${st})` : ''}`).join(', ');
const ctxOpen = (r) => { let open = false; for (const e of r?.ev || []) { if (e[0] === 'ctx-lost') open = true; else if (e[0] === 'ctx-restored') open = false; } return open; };

// how a record ended, as far as it shows; discarded = the NEXT load's document.wasDiscarded (null when not offered)
export function classify(r, discarded = null) {
  if (!r) return { kind: 'first', text: 'first load in this tab' };
  const at = `${r.stage}${r.item ? ' / ' + r.item : ''}`, play = r.started ? `, ${Math.round((r.beatT - r.playT) / 1000) || 0} s into play` : ', before play';
  const vr = r.presenting ? ', a VR session had run' : '', seq = ctxSeq(r), es = evSeq(r), cs = es ? `; events (s): ${es}` : '';
  if (r.end?.kind === 'navigate') return { kind: 'navigated', text: `left on purpose (${r.end.why})` };
  if (r.end?.kind === 'app-reload') return { kind: 'app-reload', text: `the game reloaded itself: ${r.end.why} (at ${at}${play}${vr}${cs})` };
  if (ctxOpen(r)) return { kind: 'context-lost', text: `graphics context lost and not restored (${seq})${vr}; no reload by the game; ${r.unload ? 'then unloaded' : 'then ' + NO_EXIT}` };
  if (r.unload) return { kind: 'unloaded', text: `unloaded with no reason of the game's (a reload or close, by the player or the browser) at ${at}${play}${cs}` };
  if (discarded === true) return { kind: 'discarded', text: `no recorded exit; the browser reports it discarded the page (document.wasDiscarded) at ${at}${play}${vr}${cs}` };
  return { kind: 'no-exit', text: `${NO_EXIT} (last at ${at}${play}${vr}${cs})` };
}

export class BootLog {
  constructor({ build, scene, xr }) {
    this.hist = read();
    this.prev = this.hist[this.hist.length - 1] || null;
    // (r24) a tab with nothing of its own (a new or replaced tab): the newest record on this browser from the last 30 minutes
    this.fromMirror = false;
    if (!this.prev && xr) { const m = readMirror().filter((r) => r && Date.now() - (r.beatT || r.t0 || 0) < 30 * 60 * 1000).sort((a, b) => (a.t0 || 0) - (b.t0 || 0)); if (m.length) { this.prev = m[m.length - 1]; this.fromMirror = true; } }
    let discarded = null; try { if ('wasDiscarded' in document) discarded = !!document.wasDiscarded; } catch (e) { /* not offered */ }
    this.verdict = classify(this.prev, this.fromMirror ? null : discarded);
    if (this.fromMirror && this.verdict.kind !== 'first') this.verdict.text += ' (found on this browser: a run in another tab)';
    let nav = 'unknown'; try { nav = performance.getEntriesByType('navigation')[0]?.type || 'unknown'; } catch (e) { /* old browser */ }
    const t = Date.now();
    this.cur = { id: `${t.toString(36)}${Math.random().toString(36).slice(2, 6)}`, t0: t, build, src: null, scene, xr: !!xr, nav,
      discarded, prev: this.verdict.kind, stage: 'start', item: '', stages: [], ev: [], started: false, playT: 0, beatT: t, frames: 0,
      presenting: false, unload: false, end: null, auto: this.prev?.end?.kind === 'app-reload' && !!this.prev.end.auto };
    // (the record of the load before keeps what this load learned about its end)
    if (this.prev && discarded !== null) { this.prev.nextDiscarded = discarded; }
    this.hist.push(this.cur); trimTo(this.hist, KEEP, this.cur);
    this.mtm = 0; this.mlast = 0;
    this.save(); this.mirror();   // (at once: the report and a hold read the browser's copy before the throttle's 1 s)
    addEventListener('pagehide', () => { this.cur.unload = true; this.event('pagehide'); this.mirror(); });
    // the browser's own freeze / resume (Page Lifecycle, where offered) and the page going out of sight, in the same sequence
    try { if ('onfreeze' in document) { document.addEventListener('freeze', () => this.event('freeze')); document.addEventListener('resume', () => this.event('resume')); } } catch (e) { /* not offered */ }
    document.addEventListener('visibilitychange', () => this.event(document.visibilityState === 'hidden' ? 'hidden' : 'visible'));
  }
  save() {
    try { store()?.setItem(KEY, JSON.stringify(this.hist)); } catch (e) { /* full or blocked: nothing kept */ }
    if (performance.now() - this.mlast > 1000) this.mirror(); else if (!this.mtm) this.mtm = setTimeout(() => { this.mtm = 0; this.mirror(); }, 1000);
  }
  // (r24) this tab's records into the browser's copy, merged with the other tabs' (by id), bounded
  mirror() {
    this.mlast = performance.now();
    try {
      const mine = new Set(this.hist.map((r) => r.id)), all = [...readMirror().filter((r) => r && !mine.has(r.id)), ...this.hist].sort((a, b) => (a.t0 || 0) - (b.t0 || 0));
      trimTo(all, MIRROR_KEEP, this.cur); lstore()?.setItem(MIRROR, JSON.stringify(all));
    } catch (e) { /* full or blocked: the tab's own record still stands */ }
  }
  // one event in the page's sequence: [kind, ms since load, stage, in play, detail]
  event(kind, detail = '') {
    if (this.cur.started) this.cur.beatT = Date.now();   // (how far into play: up to this event, not the last 5 s heartbeat)
    this.cur.ev.push([kind, Date.now() - this.cur.t0, this.cur.stage, this.cur.started, detail]);
    if (this.cur.ev.length > EVENTS) this.cur.ev.splice(1, 1);   // (the first event is kept: often the one that matters)
    this.save();
  }
  stage(name, item = '') {
    if (name === this.cur.stage && item === this.cur.item) return;
    if (name !== this.cur.stage) { this.cur.stages.push([name, Date.now() - this.cur.t0]); if (this.cur.stages.length > STAGES) this.cur.stages.shift(); }
    this.cur.stage = name; this.cur.item = item; this.save();
  }
  set(k, v) { this.cur[k] = v; this.save(); }
  // a measured time (ms) under a name, kept in the record (the cut boxes, the dogs, the first frame...)
  time(name, ms, extra = null) { (this.cur.times ||= {})[name] = extra ? { ms: Math.round(ms), ...extra } : Math.round(ms); this.save(); }
  played() { const t = Date.now(); Object.assign(this.cur, { started: true, playT: t, beatT: t, stage: 'play', item: '' }); this.save(); }
  beat(frames, presenting) { this.cur.beatT = Date.now(); this.cur.frames = frames; this.cur.presenting = this.cur.presenting || !!presenting; this.cur.inVR = !!presenting; this.save(); }
  // A COMPACT GAMEPLAY SUMMARY, KEPT ACROSS RELOADS (r21, the author's Quest: after Exit VR the page went back to loading and the
  // session's summary was lost). Numbers only (fps, frame times, draws, triangles, the top sections, the state), never pixels:
  // kind 'exit' taken at the session's end BEFORE the page's cleanup, 'recent' every 10 s while in VR. The next load can show it,
  // labelled as recovered from the run before (recovered())
  snap(kind, data) { this.cur[kind === 'exit' ? 'exitSnap' : 'recent'] = { kind, t: Date.now() - this.cur.t0, at: Date.now(), build: this.cur.build, src: this.cur.src, scene: this.cur.scene, ...data }; this.save(); }
  recovered() {
    const r = this.prev; if (!r || (!r.exitSnap && !r.recent)) return null;
    const s = r.exitSnap && (!r.recent || r.exitSnap.at >= r.recent.at) ? r.exitSnap : r.recent;
    return { ...s, from: r.id, how: this.verdict.kind, howText: this.verdict.text, assets: r.assets || null, times: r.times || null, events: (r.ev || []).map(([k, t, st]) => `${k} ${(t / 1000).toFixed(1)} s${st ? ' (' + st + ')' : ''}`) };
  }
  contextLost() { this.event('ctx-lost'); }
  contextRestored() { this.event('ctx-restored'); }
  end(kind, why, auto = false) { if (!this.cur.end) { if (this.cur.started) this.cur.beatT = Date.now(); this.cur.end = { kind, why, auto, t: Date.now() - this.cur.t0 }; this.save(); } }
  // the record's timings in one short line (the readout): this load's, or the one before's (prev = true: a load that stopped)
  timesLine(prev = false) {
    const r = prev ? this.prev : this.cur, T = r?.times; if (!T) return null;
    const f = T['first frame'], d = T.dogs, v = T['cut vat_rings'], ms = (x) => (x?.ms ?? x);
    const SH = { 'people: models and room light': 'people', 'textures to the GPU': 'textures', 'shaders compiled (compileAsync)': 'shaders',
      'warm-up: six directions': 'warm-up', 'room probes, room light, shaders again': 'room light', 'warm-up: room light': 'warm-up 2',
      'headset materials (xrLite)': 'xr lite', 'building merge (xrMerge)': 'merge', 'headset shaders compiled and drawn': 'xr shaders', 'two frames of the loop': '2 frames' };
    const st = f?.steps ? f.steps.filter(([, t]) => t >= 100).map(([k, t]) => `${SH[k] || k} ${t}`).join(', ') : '';
    // (a load that stopped inside the first frame has no 'first frame' time: its stage and item say which step)
    return `${prev ? 'last load' : 'load'} ms: vat rings ${v ? ms(v) : '-'} · dogs ${d ? ms(d) : '-'}${d?.her ? ` (lead ${Math.round(d.her.lead_ms ?? 0)})` : ''} · first frame ${f ? ms(f) : '-'}${st ? ` (${st})` : ''}`;
  }
  // the automatic reloads this tab made in the window (each record's end), this page's included once it is ended
  autoReloads(ms = AUTO_WINDOW_MS) { const t = Date.now(); return this.hist.filter((r) => r.end?.kind === 'app-reload' && r.end.auto && t - (r.t0 + (r.end.t || 0)) < ms).length; }
  autoReloadAllowed() {
    if (this.cur.auto && !this.cur.started) return { ok: false, why: 'this load came from an automatic reload and did not reach play' };
    const n = this.autoReloads();
    return n >= 2 ? { ok: false, why: `${n} automatic reloads in the last ${AUTO_WINDOW_MS / 60000} minutes` } : { ok: true, why: '' };
  }
  // loads of this scene in a row, latest first, that ended without a recorded exit within 60 s of play (or before it)
  interruptedStreak() {
    let n = 0;
    for (let i = this.hist.length - 2; i >= 0; i--) {
      const r = this.hist[i], k = classify(r, r.nextDiscarded ?? null).kind;
      if (r.scene !== this.cur.scene || (k !== 'no-exit' && k !== 'discarded') || (r.started && r.beatT - r.playT > 60000)) break;
      n++;
    }
    return n;
  }
  // short lines for the readout and the summary: this load and the ones before it
  lines(n = 3) {
    const L = [`boot ${this.cur.id} · ${this.cur.nav}${this.cur.discarded === null ? '' : ' · wasDiscarded ' + this.cur.discarded} · came after: ${this.verdict.text}`];
    for (const r of this.hist.slice(-1 - n, -1).reverse()) L.push(`  before: ${new Date(r.t0).toISOString().slice(11, 19)} ${r.build || '-'} ${r.scene} ${r.xr ? 'xr' : 'desktop'}: ${classify(r, r.nextDiscarded ?? null).text}`);
    return L;
  }
  data() { return JSON.parse(JSON.stringify({ verdict: this.verdict, cur: this.cur, hist: this.hist, allowed: this.autoReloadAllowed(), interruptedStreak: this.interruptedStreak() })); }
}
