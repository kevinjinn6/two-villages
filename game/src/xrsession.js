// ONE OWNER FOR THE PAGE'S IMMERSIVE SESSION, AND A SMALL EVENT LOG KEPT ACROSS RELOADS (2026-12-07; note_by: claude).
//
// The author's Quest 2, release r21: the Shek Tsai Leng page could no longer enter VR while the browser said an immersive
// experience was running in the background, and the 360 viewer's Replay and Back did not act. A source defect, confirmed: the
// 360 viewer (view360.js enterVR) and the game (xr.js XRMode.makeButton) both asked for a session, then awaited three's
// renderer.xr.setSession(s); when that setup rejected, neither ended the session it had just been granted. That session stayed
// alive with nothing drawing it, and the next requestSession was refused. Whether that is what happened on the headset is NOT
// known: the log below is there to say.
//
// XRSessionOwner: every entry attempt keeps its own session reference. Requesting, setup, ending and re-entry run one at a time:
//   enter(init, via)  one attempt; a second (a click, a 'sessiongranted', a retry) while one is pending gets the pending one,
//                     never a second requestSession. If the last session is still ending, the attempt waits for its 'end' (and
//                     for three's own end handler after it) before asking again. If setup fails after the grant, that session
//                     is ended, the renderer's size put back, and the ORIGINAL error returned (never one from the cleanup)
//   end(why)          ends the current session; while an attempt is pending, that attempt ends its session as soon as it has one
//   onEnd             told (after three's handler) when a session ends; current: false for a session that was never the page's
//                     current one (a failed setup): it must not clear a newer session, and it does not
// three r160's onSessionEnd tears down whatever session is current when it runs, not the one it was added to; so a new
// setSession must never start before an old session's end has been handled. The owner keeps to that.
//
// (r23 candidate, 2026-12-07; note_by: claude; the author's Quest r22: Shek Tsai Leng stalled, or failed after Enter VR with a black view
// and "an immersive experience is already running") THREE GAPS IN THE OWNER, CONFIRMED IN THE SOURCE (emulator tests, not the headset):
//   1. the granted session was kept only once three's setSession() had resolved: an end asked while setup was still pending only
//      flagged a cancel and then waited for that setup, so a setup that never finished kept a session alive with nothing able
//      to end it. Now the session is held (this.granted) from the moment it is granted; end() ends it at once, pending or not
//   2. an end that timed out (no 'end' event in 4 s) was taken as ended: the owner went back to idle and a new requestSession
//      could start beside a session that may still run. Now that is 'unconfirmed' (shutdown unconfirmed): enter() refuses, the
//      page says so and offers a reload; a late 'end' still clears it
//   3. a setup that completes after it was called off (or after its session ended) is caught by its attempt's own token and
//      shut down there (its session ended, three told), never taken as the page's session; a setup that does not complete in
//      SETUP_MS is given up the same way (logged 'xr-setup-timeout')
// XRLog (r24, 2026-12-08; note_by: claude; the author's Quest r23: the controls failed in every 360 film, casting dropped, and the
// recovered report was hard to read before the next load began): the page's event log, KEPT IN localStorage (r23 used the tab's
// sessionStorage: a replaced tab lost it) with the runs before it, each run [ms since its page, kind, detail]:
//   ev    the events (the session, the presses, the films' states), the last `keep`
//   raw   the raw input trace (XRInputTrace: events as they arrive, pad changes, frames): a ROLLING record of the last `rawKeep`
//         (r23 kept only the first 50 of each session, and a thumb resting on a stick used those up in seconds)
//   flags what the run had (vr, film, error...): a run with any is kept before one with none when old runs are dropped
// WRITES ARE BATCHED AND BOUNDED: an ordinary event marks the record dirty and it is written within 1 s; a critical one (a film's
// state, a session's start or end, an error, the page going) at once; the whole store stays under ~240 KB (the oldest runs' raw
// lines go first). The page's runs: the current one and up to `runs - 1` before it. XRLog.text(rec) is a run as plain text
const msg = (e) => `${e?.name && e.name !== 'Error' ? e.name + ': ' : ''}${e?.message || e}`;
const LS = () => { try { return window.localStorage; } catch (e) { return null; } };
// (r27) what this site's address keeps in localStorage: { keys, chars, gpnt: { key: chars } } (the report's storage line; other sites'
// keys on the same address are counted, never named)
export const storeChars = () => { try { const L = LS(); let chars = 0; const gpnt = {}; for (let i = 0; i < L.length; i++) { const k = L.key(i), n = (L.getItem(k) || '').length + k.length; chars += n; if (/^gp/.test(k)) gpnt[k] = n; } return { keys: L.length, chars, gpnt }; } catch (e) { return { err: String(e?.name || e) }; } };
const CRIT = /^(xr-(granted|ready|failed|ended|end|end-unconfirmed|setup-timeout|late-setup|visibility|inputs|repair)|film|ctx|raw:(error|rejection|summary|trace-off)|pagehide|home|enter|press|report)/;
const STORE_MAX = 240000;

export class XRLog {
  constructor(key, { keep = 160, rawKeep = 200, runs = 6 } = {}) {
    this.key = key; this.keep = keep; this.rawKeep = rawKeep; this.runs = runs; this.listeners = []; this.dirty = false; this.tm = 0; this.lastW = 0; this.writes = 0;
    let hist = []; try { const v = JSON.parse(LS()?.getItem(key) || '[]'); if (Array.isArray(v)) hist = v.filter((r) => r && Array.isArray(r.ev)); } catch (e) { /* nothing kept */ }
    this.prev = hist;
    const t0 = Date.now();
    this.cur = { id: t0.toString(36), t0, page: (location.pathname.split('/').pop() || '') + location.search.slice(0, 120), ev: [], raw: [], flags: {}, ua: (navigator.userAgent.match(/OculusBrowser\/[\d.]+|Chrome\/[\d.]+/g) || []).join(' ') };
    this._trim(); this.flush();
    addEventListener('pagehide', () => { this.add('pagehide', ''); this.flush(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
  }
  _trim() {   // the runs before: at most runs - 1, those with flags kept before those without, oldest dropped first
    while (this.prev.length > this.runs - 1) {
      const i = this.prev.findIndex((r) => !r.flags || !Object.keys(r.flags).length);
      this.prev.splice(i >= 0 ? i : 0, 1);
    }
  }
  save() { this.dirty = true; this._later(1000); }
  _later(ms) { if (this.tm) return; this.tm = setTimeout(() => { this.tm = 0; if (this.dirty) this.flush(); }, ms); }
  flush() {
    if (this.tm) { clearTimeout(this.tm); this.tm = 0; }
    this.dirty = false; this.lastW = performance.now(); this.writes++;
    let all = [...this.prev, this.cur], js = JSON.stringify(all);
    for (let i = 0; js.length > STORE_MAX && i < all.length; i++) { const r = all[i]; if (r !== this.cur && r.raw?.length) { r.raw = r.raw.slice(-40); r.trimmed = true; js = JSON.stringify(all); } }
    while (js.length > STORE_MAX && this.prev.length) { this.prev.shift(); all = [...this.prev, this.cur]; js = JSON.stringify(all); }
    // (r27, 2026-12-08; note_by: claude; the author's Quest r24 report kept NO run of the 360 viewer, though it was used, cause NOT
    // known: a refused write here used to keep nothing and say nothing) A REFUSED WRITE IS RETRIED SMALLER (this run alone; then its
    // events alone, the last 60) and RECORDED: this.fail (count, the error, when), on the viewer's panel and in the report, and a
    // small marker gpnt.storefail.v1 when even that can be written
    const L = LS();
    if (!L) { this._failed('no localStorage'); return; }
    const tries = [() => js, () => JSON.stringify([this.cur]), () => JSON.stringify([{ ...this.cur, raw: [], ev: this.cur.ev.slice(-60), cut: true }])];
    for (let k = 0; k < tries.length; k++) {
      try { L.setItem(this.key, tries[k]()); if (k) { this.prev = []; this._failed(`kept only ${k === 1 ? 'this run' : 'its last 60 events'}`, this.lastErr); } else this.ok = (this.ok || 0) + 1; return; }
      catch (e) { this.lastErr = `${e?.name || 'Error'}: ${e?.message || e}`.slice(0, 120); }
    }
    this._failed('nothing kept', this.lastErr);
  }
  _failed(what, err = '') {
    this.fail = { n: (this.fail?.n || 0) + 1, what, err, t: Date.now() };
    try { console.warn('xrlog: write', what, err); } catch (e) { /* */ }
    try { const L = LS(); const m = JSON.parse(L?.getItem('gpnt.storefail.v1') || '{}'); m[this.key] = { ...this.fail, used: storeChars() }; L?.setItem('gpnt.storefail.v1', JSON.stringify(m)); } catch (e) { /* even that refused */ }
  }
  add(kind, detail = '', critical = null) {
    const e = [Date.now() - this.cur.t0, kind, String(detail ?? '').slice(0, 400)];
    this.cur.ev.push(e); if (this.cur.ev.length > this.keep) this.cur.ev.splice(0, this.cur.ev.length - this.keep);
    console.info('xrlog:', kind, e[2]);
    if (critical ?? CRIT.test(kind)) { this.dirty = true; if (performance.now() - this.lastW > 150) this.flush(); else this._later(160); } else this.save();
    for (const f of this.listeners) { try { f(e); } catch (err) { /* a display only */ } }
    return e;
  }
  // a raw trace line: the rolling record (never the first n), written with the next batch
  raw(kind, detail = '') {
    const e = [Date.now() - this.cur.t0, kind, String(detail ?? '').slice(0, 300)];
    this.cur.raw.push(e); if (this.cur.raw.length > this.rawKeep) this.cur.raw.splice(0, this.cur.raw.length - this.rawKeep);
    this.save(); return e;
  }
  flag(k, v = true) { if (this.cur.flags[k] !== v) { this.cur.flags[k] = v; this.save(); } }
  on(f) { this.listeners.push(f); }
  static line([t, k, d]) { return `${(t / 1000).toFixed(1).padStart(6)} s  ${k}${d ? '  ' + d : ''}`; }
  // the last n lines of a run, its events and its raw lines in time order (raw: false, the events only)
  lines(n = 12, rec = this.cur, { raw = true, ev = true } = {}) {
    const a = [...(ev ? rec?.ev || [] : []), ...(raw ? rec?.raw || [] : [])].sort((x, y) => x[0] - y[0]);
    return a.slice(-n).map(XRLog.line);
  }
  // the page before this one (a reload, a replaced tab, the page left and come back to), if it logged anything
  last() { for (let i = this.prev.length - 1; i >= 0; i--) if (this.prev[i].ev.length) return this.prev[i]; return null; }
  static text(rec, title = '') {
    if (!rec) return '';
    const a = [...(rec.ev || []), ...(rec.raw || [])].sort((x, y) => x[0] - y[0]);
    return [`${title}${title ? ' · ' : ''}run ${rec.id} · ${new Date(rec.t0).toISOString().replace('T', ' ').slice(0, 19)} UTC · ${rec.page || '-'} · ${rec.ua || '-'}${rec.flags && Object.keys(rec.flags).length ? ' · had ' + Object.keys(rec.flags).join(',') : ''}${rec.trimmed ? ' · (older raw lines trimmed)' : ''}`,
      ...a.map(XRLog.line)].join('\n');
  }
}

// an input source, short: "right controller", "left hand"
export const srcName = (src) => (src ? `${src.handedness || 'none'} ${src.hand ? 'hand' : src.targetRayMode === 'tracked-pointer' ? 'controller' : src.targetRayMode || 'input'}` : 'no source');

const SETUP_MS = 20000, END_MS = 4000;

export class XRSessionOwner {
  constructor(renderer, { log = null, trace = true } = {}) {
    this.r = renderer; this.log = log;
    this.trace = trace ? new XRInputTrace(log) : null;   // (r23) the raw input and the XR frames, from the grant on (below)
    this.session = null;      // the page's current session (set only once its setup has finished)
    this.granted = null;      // (r23) the session of the attempt in progress, held from the moment it is granted
    this.pending = null;      // the attempt in progress (a promise of its result)
    this.ending = null;       // the end in progress (a promise, settled after the session's 'end' has been handled)
    this.unconfirmed = null;  // (r23) { s, id, why, t }: an end asked, no 'end' event within END_MS: shutdown unconfirmed
    this.seq = 0; this.cancelWhy = null; this.lastError = null;
    this.ended = new WeakSet(); this.ids = new WeakMap(); this.tokens = new WeakMap();
    this.onEnd = null;        // ({ session, id, current }) after a session's end (three's handler has run)
    this.onState = null;      // (state) whenever state changes (idle / starting / active / ending / unconfirmed): a button's label
    this._st = 'idle'; this.failingEnd = 0;
    // three r160's onSessionEnd stops its XR animation loop with no check: for a page's FIRST session whose setup failed before
    // three gave that loop a context, it throws "Cannot read properties of null (reading 'cancelAnimationFrame')" after its
    // cleanup that matters (listeners off, controllers disconnected, its session let go) and before the size it would put back,
    // which _attempt puts back itself. That one error, only while a failed setup's session ends, is logged here as known and
    // not reported as the page's own (a capturing listener on window runs before the page's)
    addEventListener('error', (e) => {
      if (this.failingEnd > 0 && /cancelAnimationFrame/.test(String(e.message || e.error?.message || ''))) {
        e.preventDefault(); e.stopImmediatePropagation(); this._log('three-end-error', 'known (three r160: its end handler with no animation context); the size put back here');
      }
    }, true);
    this.testHook = null;     // checks only: async (session) => {} between the grant and the setup (throws = a setup failure)
    this.setupMs = SETUP_MS; this.endMs = END_MS;   // (checks may shorten them)
  }
  _log(k, d) { try { this.log?.add(k, d); } catch (e) { /* diagnostics only */ } }
  get state() { return this.unconfirmed ? 'unconfirmed' : this.ending ? 'ending' : this.pending ? 'starting' : this.session ? 'active' : 'idle'; }
  _changed() { const s = this.state; if (s !== this._st) { this._st = s; try { this.onState?.(s); } catch (e) { /* a display only */ } } }

  enter(init, via = 'button') {
    if (this.unconfirmed) {   // (r23) the last session was asked to end and never said it had: no second session beside it
      const U = this.unconfirmed, err = new Error(`the last VR session (#${U.id}) did not confirm its end: reload the page to try again`);
      this._log('enter-refused', `${via}: shutdown unconfirmed (#${U.id}, ${U.why})`); this.lastError = err;
      return Promise.resolve({ ok: false, error: err, unconfirmed: true });
    }
    if (this.pending) { this._log('enter-ignored', `${via}: an attempt is pending`); return this.pending; }
    if (this.session && !this.ended.has(this.session)) { this._log('enter-ignored', `${via}: a session is running (#${this.ids.get(this.session)})`); return Promise.resolve({ ok: true, session: this.session, already: true }); }
    const id = ++this.seq;
    this.pending = this._attempt(id, init, via).finally(() => { this.pending = null; this.granted = null; this._changed(); });
    this._changed();
    return this.pending;
  }

  async _attempt(id, init, via) {
    if (this.ending) { this._log('enter-waits', `#${id}: the last session is still ending`); await this.ending; }
    if (this.unconfirmed) { const U = this.unconfirmed; this._log('enter-refused', `#${id}: shutdown unconfirmed (#${U.id})`); return { ok: false, error: new Error(`the last VR session (#${U.id}) did not confirm its end: reload the page to try again`), id, unconfirmed: true }; }
    this.cancelWhy = null;
    const size = { pr: this.r.getPixelRatio(), w: 0, h: 0 };
    { const v = this.r.getSize({ set(x, y) { size.w = x; size.h = y; return this; } }); void v; }
    let s = null; const tok = { id, off: null };   // (r23) this attempt's token: off = why it was called off
    try {
      if (!navigator.xr) throw new Error('no WebXR in this browser');
      this._log('xr-request', `#${id} ${via}`);
      s = await navigator.xr.requestSession('immersive-vr', init);
      this._own(s, id); this.tokens.set(s, tok);
      this.granted = s;   // (r23) held now: end() reaches it from here on, setup pending or not
      try { this.log?.flag?.('vr'); } catch (e) { /* diagnostics only */ }
      this._log('xr-granted', `#${id} features ${(s.enabledFeatures || []).join(',') || '-'} · ${s.visibilityState || '-'}${s.renderState?.layers ? ' · renderState.layers' : ''}`);   // (r23: a session that starts blurred gets no input and never fires visibilitychange)
      if (this.cancelWhy) { tok.off = this.cancelWhy; throw new Error(`called off before setup: ${this.cancelWhy}`); }
      if (this.testHook) await this.testHook(s);
      // the setup, raced against its session's end and a time limit; a setup that completes after losing the race is caught by
      // the token (see the .then below) and shut down, never taken as the page's session
      const setup = this.r.xr.setSession(s);
      const ended = new Promise((res) => { if (this.ended.has(s)) res('ended'); else s.addEventListener('end', () => res('ended'), { once: true }); });
      let tm; const limit = new Promise((res) => { tm = setTimeout(() => res('timeout'), this.setupMs); });
      const won = await Promise.race([setup.then(() => 'set', (e) => ({ fail: e })), ended, limit]).finally(() => clearTimeout(tm));
      if (won?.fail) throw won.fail;   // (the setup's own failure: handled below, as before)
      if (won !== 'set') {
        tok.off ||= won === 'timeout' ? `no setup within ${Math.round(this.setupMs / 1000)} s` : 'the session ended during its setup';
        if (won === 'timeout') this._log('xr-setup-timeout', `#${id}: three's setSession did not complete in ${Math.round(this.setupMs / 1000)} s`);
        setup.then(() => this._lateSetup(s, id, tok), () => { /* a late failure: nothing was set up */ });
        if (won === 'ended') this._repairEndedDuringSetup(s, id);
        throw new Error(tok.off);
      }
      if (this.ended.has(s)) { tok.off = 'the session ended during its setup'; this._repairEndedDuringSetup(s, id); throw new Error(tok.off); }
      if (this.cancelWhy || tok.off) { tok.off ||= this.cancelWhy; throw new Error(`called off during setup: ${tok.off}`); }
      this.session = s; this.lastError = null;
      this._log('xr-ready', `#${id}`); this._changed();
      return { ok: true, session: s, id };
    } catch (err) {
      tok.off ||= msg(err);
      this.lastError = err;
      this._log('xr-failed', `#${id} ${s ? 'after the grant' : 'at the request'}: ${msg(err)}`);
      if (s) {
        this.failingEnd++;
        try { await this._end(s, "its setup failed"); } catch (e2) { this._log('xr-end-error', `#${id}: ${msg(e2)}`); } finally { this.failingEnd--; }
        // three's end handler puts back the pixel ratio it saved during setup; a setup that failed before saving it leaves it unset
        try { this.r.setPixelRatio(size.pr); if (size.w && size.h) this.r.setSize(size.w, size.h, false); } catch (e3) { /* nothing to put back */ }
      }
      return { ok: false, error: err, id };
    }
  }

  // (r23) three's setSession completed for an attempt already given up (called off, timed out, its session ended): three now
  // believes it presents that session. It is ended (if it still runs) and three is told it is over; the page's session is not
  // touched (a newer one may be current)
  _lateSetup(s, id, tok) {
    this._log('xr-late-setup', `#${id}: setup completed after it was given up (${tok.off})`);
    if (this.session === s) return;   // (cannot happen: never taken as current; kept for safety)
    if (!this.ended.has(s)) { this._end(s, `late setup of a given-up attempt (${tok.off})`); return; }
    if (this.r.xr.getSession?.() === s) this._repairEndedDuringSetup(s, id);
  }

  _own(s, id) {
    this.ids.set(s, id);
    this.trace?.session(s, id);   // (r23) FIRST: its listeners run before three's and the page's
    s.addEventListener('end', () => {
      this.ended.add(s);
      const current = this.session === s;
      if (current) this.session = null;
      if (this.granted === s) this.granted = null;
      if (this.unconfirmed?.s === s) { this._log('xr-end-confirmed-late', `#${id}: its 'end' came ${((performance.now() - this.unconfirmed.t) / 1000).toFixed(1)} s after it was asked`); this.unconfirmed = null; }
      this._log('xr-ended', `#${id}${current ? '' : ' (not the current session)'}`); this._changed();
      // after every other 'end' listener (three's onSessionEnd among them) and their microtasks
      setTimeout(() => { try { this.onEnd?.({ session: s, id, current }); } catch (e) { this._log('onend-error', msg(e)); } }, 0);
    });
    s.addEventListener('visibilitychange', () => this._log('xr-visibility', `#${id} ${s.visibilityState}`));
    s.addEventListener('inputsourceschange', (e) => {
      const a = [...(e.added || [])].map(srcProfile), r = [...(e.removed || [])].map(srcName);
      this._log('xr-inputs', `#${id}${a.length ? ' + ' + a.join(', ') : ''}${r.length ? ' - ' + r.join(', ') : ''}`);
    });
  }

  // three dispatched its session start for a session that had already ended (the system menu during setup): nothing would ever
  // end it again, so three is told it is over here
  _repairEndedDuringSetup(s, id) {
    if (!this.r.xr.isPresenting) return;
    this._log('xr-repair', `#${id}: three still presenting an ended session; its end dispatched`);
    try { this.r.xr.isPresenting = false; this.r.xr.dispatchEvent({ type: 'sessionend' }); } catch (e) { this._log('xr-repair-error', msg(e)); }
  }

  // end one session; settles after its 'end' has been handled, or after END_MS with the end UNCONFIRMED (r23: the owner then
  // refuses new sessions until a late 'end' or a reload). Never rejects
  _end(s, why) {
    if (this.ended.has(s)) return Promise.resolve();
    const id = this.ids.get(s) ?? '?';
    this._log('xr-end', `#${id}: ${why}`);
    const done = new Promise((res) => {
      const tm = setTimeout(() => {
        if (!this.ended.has(s)) { this.unconfirmed = { s, id, why, t: performance.now() }; this._log('xr-end-unconfirmed', `#${id}: no 'end' within ${this.endMs / 1000} s: shutdown unconfirmed; no new session until it ends or the page reloads`); }
        res();
      }, this.endMs);
      s.addEventListener('end', () => { clearTimeout(tm); setTimeout(res, 0); }, { once: true });
    });
    try { s.end().catch((e) => { if (!this.ended.has(s)) this._log('xr-end-error', `#${id}: ${msg(e)}`); }); } catch (e) { this._log('xr-end-error', `#${id}: ${msg(e)}`); }
    const p = done.then(() => { if (this.ending === p) this.ending = null; this._changed(); });
    this.ending = p; this._changed();
    return p;
  }

  end(why = 'asked') {
    if (this.pending && !this.session) {
      this.cancelWhy = why; this._log('xr-cancel', `the pending attempt: ${why}`);
      // (r23) the granted session is ended now, not when its setup returns (it may never)
      if (this.granted && !this.ended.has(this.granted)) { const tok = this.tokens.get(this.granted); if (tok) tok.off ||= why; return this._end(this.granted, `called off during setup: ${why}`); }
      return this.pending.then(() => {});
    }
    const s = this.session || this.r.xr.getSession?.();
    if (!s) return Promise.resolve();
    return this._end(s, why);
  }

  diag() { return { state: this.state, current: this.session ? this.ids.get(this.session) : null, granted: this.granted ? this.ids.get(this.granted) : null, attempts: this.seq,
    unconfirmed: this.unconfirmed ? { id: this.unconfirmed.id, why: this.unconfirmed.why } : null, lastError: this.lastError ? msg(this.lastError) : null, presenting: !!this.r.xr.isPresenting }; }
}

// (r23) an input source with its profiles, for the log: "right controller [oculus-touch-v3, oculus-touch, generic-trigger...]"
export const srcProfile = (src) => `${srcName(src)}${src?.profiles?.length ? ' [' + src.profiles.slice(0, 3).join(', ') + ']' : ''}${src?.gamepad ? ` pad ${src.gamepad.mapping || '-'} b${src.gamepad.buttons.length} a${src.gamepad.axes.length}` : ' no pad'}`;

// (r23 candidate, 2026-12-07; note_by: claude; the author's Quest r22: in the 360 viewer no selectstart, select, selectend or B/Y was
// ever recorded while the trigger and the other buttons were pressed; the film played and the end card was drawn) THE INPUT, RAW.
// A RECORD, it acts on nothing itself. From the moment a session is granted (the owner's _own, before three's setSession and before
// the page's own listeners):
//  - each select / squeeze event, logged by a listener of its own registered first (so it runs before any handler of the page),
//    with its source, the source's profiles, the session's visibility and whether the event carried a frame; the page's handlers
//    call handler(e) as their first instruction, so the log also says the page's handler was reached
//  - each controller's buttons and sticks: polled in an XR frame callback of this trace's OWN (session.requestAnimationFrame,
//    apart from three's loop: if the page's loop stops, this one goes on, and the other way round), logged whenever a button's
//    pressed state or a stick's direction changes, and a source with no gamepad said once
//  - the XR frames: every 5 s (frames, the longest gap, the visibility, the sources, how many pad updates and touches came), and any
//    gap over 1 s
//  - the page's uncaught errors and rejected promises
// (r24, 2026-12-08; note_by: claude; the author's Quest r23: the films' controls still failed, and r23 kept only the first 50 raw
// lines of a session) ALL OF IT GOES TO THE LOG'S ROLLING RAW RECORD (XRLog.raw: the latest lines, never the first n); a finger
// resting on a button or a stick (touched) is counted, not logged line by line. onEdge(f): f({ src, hand, i, down, t, vis }) for
// each button pressed or let go, from this trace's own frame callback (the films' deduplicated button path: film360.js, view360.js)
export class XRInputTrace {
  constructor(log) {
    this.log = log; this.s = null; this.edges = [];
    addEventListener('error', (e) => this._err('error', `${e.message || e.error} ${e.filename ? e.filename.split('/').pop() + ':' + e.lineno : ''}`));
    addEventListener('unhandledrejection', (e) => this._err('rejection', e.reason?.message || e.reason));
  }
  onEdge(f) { this.edges.push(f); }
  _err(k, m) { const d = String(m).slice(0, 300); console.warn(`raw:${k}`, d); try { this.log?.add(`raw:${k}`, d); this.log?.flag?.('error'); } catch (e) { /* diagnostics only */ } }
  _add(k, d) { console.info(`raw:${k}`, d); try { this.log?.raw ? this.log.raw(`raw:${k}`, d) : this.log?.add(`raw:${k}`, d); } catch (e) { /* diagnostics only */ } }
  _force(k, d) { console.info(`raw:${k}`, d); try { this.log?.add(`raw:${k}`, d); } catch (e) { /* diagnostics only */ } }
  session(s, id) {
    const C = this.c = { id, ev: {}, pads: 0, touches: 0, updates: 0, handlers: {}, frames: 0, last: 0, gapMax: 0, t5: 0, n5: 0, g5: 0, u5: 0, tc5: 0, was: new Map(), btn: new Map(), tw: new Map(), nopad: new Set(), t0: performance.now(), lastEv: new Map() };
    this.s = s;
    for (const k of ['selectstart', 'select', 'selectend', 'squeezestart', 'squeeze', 'squeezeend']) s.addEventListener(k, (e) => this.event(e, C));
    s.addEventListener('end', () => this._force('summary', `#${id} ${((performance.now() - C.t0) / 1000).toFixed(1)} s · frames ${C.frames} (longest gap ${Math.round(C.gapMax)} ms) · events ${JSON.stringify(C.ev)} · page handlers ${JSON.stringify(C.handlers)} · button changes ${C.pads} · touches ${C.touches}`), { once: true });
    const loop = (t, frame) => { try { this.frame(t, frame, s, C); } catch (e) { console.warn('raw:trace', e); } if (this.s === s) { try { s.requestAnimationFrame(loop); } catch (e) { /* ended */ } } };
    try { s.requestAnimationFrame(loop); } catch (e) { this._force('trace-off', String(e?.message || e)); }
  }
  event(e, C = this.c) {
    const src = e.inputSource;
    C.ev[e.type] = (C.ev[e.type] || 0) + 1;
    // (r28, 2026-12-08; note_by: claude; the live r27 review) lastEv holds SELECT events only: lastEvent() is read as "this trigger's
    // select event came", and a grip's squeeze events in it made the films' trigger fallback (view360.js, test_scene.js) skip a press
    // that no select event had answered. Squeeze events are still counted and logged
    if (src && e.type.startsWith('select')) C.lastEv.set(src, { type: e.type, t: performance.now() });
    this._add(`ev:${e.type}`, `#${C.id} ${src ? `${src.handedness || '-'} ${src.targetRayMode || '-'} [${(src.profiles || []).slice(0, 2).join(',')}]` : 'no source'} · ${e.target?.visibilityState || '-'} · frame ${e.frame ? 'yes' : 'no'}`);
  }
  // the last select event of a source (the films' deduplication: a button press already handled by its event is not acted on twice)
  lastEvent(src) { return this.c?.lastEv.get(src) || null; }
  // the page's handler reached: its first instruction calls this (view360.js onSelectEvent, xr.js _started's listeners)
  handler(e, who = 'page') { const C = this.c; if (!C) return; const k = `${who}:${e.type}`; C.handlers[k] = (C.handlers[k] || 0) + 1; this._add('handler', `${k} ${e.inputSource?.handedness || '-'}`); }
  frame(t, frame, s, C) {
    C.frames++; C.n5++;
    if (C.last) { const g = t - C.last; if (g > C.gapMax) C.gapMax = g; if (g > C.g5) C.g5 = g; if (g > 1000) this._force('frame-gap', `#${C.id} ${Math.round(g)} ms without an XR frame (frame ${C.frames})`); }
    C.last = t;
    if (!C.t5) C.t5 = t; if (!C.t30) C.t30 = t;
    if (t - C.t5 >= 5000) {
      this._add('frames', `#${C.id} ${C.n5} frames in ${((t - C.t5) / 1000).toFixed(1)} s, longest gap ${Math.round(C.g5)} ms · ${s.visibilityState} · sources ${s.inputSources.length} · pad updates ${C.u5} · touch changes ${C.tc5}`);
      C.t5 = t; C.n5 = 0; C.g5 = 0; C.u5 = 0; C.tc5 = 0;
    }
    for (const src of s.inputSources) {
      const h = `${src.handedness || '-'}${src.hand ? ' hand' : ''}`, gp = src.gamepad;
      if (!gp) { if (!C.nopad.has(h)) { C.nopad.add(h); this._add('pad', `${h}: no gamepad [${(src.profiles || []).slice(0, 2).join(',')}]`); } continue; }
      if (gp.timestamp !== C.tw.get(h + ':ts')) { C.tw.set(h + ':ts', gp.timestamp); C.updates++; C.u5++; }
      const tsig = gp.buttons.map((b) => (b.touched ? 1 : 0)).join('');
      if (C.tw.get(h) !== tsig) { C.tw.set(h, tsig); C.touches++; C.tc5++; }
      const prev = C.btn.get(h) || [], now = gp.buttons.map((b) => !!b.pressed);
      const sig = now.map((p, i) => (p ? `${i}P` : '')).filter(Boolean).join(' ') + ' | ' + gp.axes.map((a) => (Math.abs(a) < 0.3 ? 0 : Math.sign(a))).join(',');
      if (C.was.get(h) !== sig) { C.was.set(h, sig); C.pads++; this._add('pad', `${h}: ${sig.trim() || '(nothing)'} · ${s.visibilityState}`); }
      for (let i = 0; i < now.length; i++) if (now[i] !== !!prev[i]) for (const f of this.edges) { try { f({ src, hand: src.handedness || '-', i, down: now[i], t, vis: s.visibilityState }); } catch (e) { console.warn('raw:edge', e); } }
      C.btn.set(h, now);
    }
  }
}
