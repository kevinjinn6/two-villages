// Loading work that waits for a frame (Quest loading repair, 2026-11-30; note_by: claude).
//
// The people's textures went onto the GPU one per frame, each step waiting on window.requestAnimationFrame. A headset session
// entered while that ran (Enter VR during loading, or a session the browser granted) left the wait already queued with the
// window, whose frames stop while the headset draws: the XR frame shim (xr.js) only catches callbacks asked for after it is
// installed. The load then waited for ever ("Meeting the people", the author's xrscale=0.6 run, 2026-11-30).
//
// Here the waits and the budgeted steps are this queue's own, serviced by whichever loop is drawing: the game calls frame()
// once per rendered frame from its loop (the page's, or the headset's: the same setAnimationLoop callback), and a timer
// services it too when no frame has come for fallbackMs (a loop between a desktop and a headset frame source, a hidden page),
// so nothing can be stranded by a session starting or ending. Each step runs exactly once; steps run within a time budget per
// frame (at least one a frame), so the loading panel keeps drawing. cancel() drops what has not run (its promises settle
// with { cancelled: true }), for a retry that must not leave an older attempt running.
export class PrepQueue {
  constructor({ budgetMs = 6, fallbackMs = 250 } = {}) {
    this.budgetMs = budgetMs; this.fallbackMs = fallbackMs;
    this.tasks = []; this.waiters = []; this.gen = 0; this.timer = null;
    this.stats = { frames: 0, viaTimer: 0, tasksRun: 0, waitsResolved: 0, cancelled: 0, lastFrameT: 0, lastRunT: 0, current: '', maxStepMs: 0 };
  }
  // once per rendered frame, from the active loop (desktop or headset)
  frame() {
    this.stats.frames++; this.stats.lastFrameT = performance.now();
    this._service('loop');
  }
  // resolves at the next serviced frame (or by the timer if no loop services it in time)
  nextFrame(label = '') {
    return new Promise((res) => { this.waiters.push({ res, label, gen: this.gen }); this._arm(); });
  }
  // a step to run once, inside a frame's budget; resolves with its result (or { cancelled: true })
  run(label, fn) {
    return new Promise((res, rej) => { this.tasks.push({ label, fn, res, rej, gen: this.gen }); this._arm(); });
  }
  get pending() { return this.tasks.length + this.waiters.length; }
  cancel(reason = 'cancelled') {
    const t = this.tasks, w = this.waiters; this.tasks = []; this.waiters = []; this.gen++;
    for (const x of t) x.res({ cancelled: true, reason }); for (const x of w) x.res({ cancelled: true, reason });
    this.stats.cancelled += t.length + w.length;
  }
  _arm() {
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = null; if (performance.now() - this.stats.lastFrameT >= this.fallbackMs * 0.9) { this.stats.viaTimer++; this._service('timer'); } if (this.pending) this._arm(); }, this.fallbackMs);
  }
  _service(via) {
    const w = this.waiters; this.waiters = [];
    for (const x of w) { this.stats.waitsResolved++; x.res({ via }); }
    const t0 = performance.now();
    while (this.tasks.length) {
      const x = this.tasks.shift(), s0 = performance.now();
      this.stats.current = x.label;
      try { x.res(x.fn()); } catch (e) { x.rej(e); }
      const ms = performance.now() - s0;
      this.stats.tasksRun++; this.stats.lastRunT = performance.now(); this.stats.maxStepMs = Math.max(this.stats.maxStepMs, ms);
      if (performance.now() - t0 >= this.budgetMs) break;   // the rest next frame
    }
    this.stats.current = this.tasks[0]?.label || '';
    if (this.pending) this._arm();
  }
}
