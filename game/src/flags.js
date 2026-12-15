// What the player has heard and done (flags) and the notebook pages they have collected.
//
// Flag names: a short name in a villager's file (met_before) belongs to that villager and is stored
// as "ch-farmer.met_before"; other villagers' flags are written in full; game-wide flags start
// with "game." (game.has_notebook, game.present). In a scene file, a short name belongs to the scene.
//
// Kept in the browser TAB (sessionStorage) so a reload and the jump between pages keep progress, but a fresh opening
// of the link (a new tab, the QR code again, a reopened browser) starts a new game (2026-11-20, the author: "a browser
// reopening of the link ... keeps text thread save states"; was localStorage, which outlived the visit). Storage can
// be missing (private window, blocked site data): then progress lasts until the page closes, and nothing breaks.
export const SAVE = (() => { try { return window.sessionStorage; } catch (e) { return null; } })();
// the saves of before 2026-11-20 (localStorage) are forgotten, so an old visit's threads never come back
try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('gpnt.test.')) localStorage.removeItem(k); } } catch (e) { /* no storage */ }

// (r38, 2026-12-10; note_by: claude; the author asked for it) A NEW GAME, one behaviour for the notebook, the headset's Menu and
// notebook, the end card and the homepage's presentation button. FORGOTTEN (this tab's run): every scene's save gpnt.test.*
// (flags: conversations, films watched, tasks, the notebook and its pages; pages: the saved places), the jump's frame
// (gpnt.jumpframe), the "Next" line's T toggle (gpnt.guide), the headset's X lens choice (gp.xrLensChoice) and the headset's
// move mode (gp.xrmove): back to the defaults the reviewers start with. KEPT: the diagnostics (gpnt.boot.*, gpnt.xrlog.*,
// gpnt.view360.xrlog.*, gpnt.storefail.*, the framebuffer memo gp.xrfb) and everything else in the browser
export const NEWGAME_SCENE = 'sc-lhtwc-1982-lit';
export function clearPlaythrough() {
  const gone = [];
  try {
    // the keys listed first, then removed (removing while walking the indices can skip one: the order may change on a removal)
    const keys = []; for (let i = 0; i < SAVE.length; i++) keys.push(SAVE.key(i));
    for (const k of keys) if (k && (k.startsWith('gpnt.test.') || k === 'gpnt.jumpframe' || k === 'gpnt.guide' || k === 'gp.xrLensChoice')) { SAVE.removeItem(k); gone.push(k); }
  } catch (e) { /* no storage */ }
  try { if (localStorage.getItem('gp.xrmove') != null) { localStorage.removeItem('gp.xrmove'); gone.push('gp.xrmove'); } } catch (e) { /* none */ }
  return gone;
}
// where a new game starts, always: 1982 with the present baked, the ordinary settings (none of a test link's switches: xrarray,
// xrscale, xrtex, from, ...); `xr` kept on the headset page; newgame=1 has the page forget the run again before it reads its save
export function newGameQuery(xr) {
  const q = new URLSearchParams(); q.set('scene', NEWGAME_SCENE); q.set('present', 'baked');
  if (xr) q.set('xr', ''); q.set('newgame', '1'); return q;
}

export class Store {
  constructor(key) {
    this.key = key;
    this.flags = new Set();
    this.pages = [];
    this.listeners = [];
    try {
      const s = JSON.parse(SAVE.getItem(key) || 'null');
      if (s) { this.flags = new Set(s.flags || []); this.pages = s.pages || []; }
    } catch (e) { /* no storage: start fresh */ }
    // another tab of the game changed or cleared this progress (a Reset test there): take it, so this tab's next change
    // doesn't write its old flags back over the reset (the author, 2026-11-17: after a reset the old woman still gave the tree)
    try {
      addEventListener('storage', (e) => {
        if (e.storageArea !== SAVE || (e.key !== null && e.key !== this.key)) return;   // (another tab's own storage: never)
        let s = null; try { s = JSON.parse(SAVE.getItem(this.key) || 'null'); } catch (err) { /* ignore */ }
        this.flags = new Set(s?.flags || []); this.pages = s?.pages || [];
        for (const f of this.listeners) f();
      });
    } catch (e) { /* no window */ }
  }
  _changed() {
    try { SAVE.setItem(this.key, JSON.stringify({ flags: [...this.flags], pages: this.pages })); } catch (e) { /* ignore */ }
    for (const f of this.listeners) f();
  }
  onChange(f) { this.listeners.push(f); }
  has(flag) { return this.flags.has(flag); }
  set(flag) { if (!this.flags.has(flag)) { this.flags.add(flag); this._changed(); } }
  unset(flag) { if (this.flags.delete(flag)) this._changed(); }
  addPage(page) {
    if (this.pages.some(p => p.id === page.id)) return false;
    this.pages.push(page);
    this._changed();
    return true;
  }
  reset() { this.flags.clear(); this.pages = []; this._changed(); }
}

export function qualify(name, owner) {
  name = String(name).trim();
  return name.includes('.') ? name : `${owner}.${name}`;
}

// Conditions: "flag", "not flag", [a, b] (= all), {all: [...]}, {any: [...]}, {at_least: n, of: [...]},
// {not: <any condition>}
export function test(cond, owner, store) {
  if (cond === undefined || cond === null) return true;
  if (typeof cond === 'string') {
    const m = cond.trim().match(/^not\s+(.+)$/);
    return m ? !store.has(qualify(m[1], owner)) : store.has(qualify(cond, owner));
  }
  if (Array.isArray(cond)) return cond.every(c => test(c, owner, store));
  if (cond.not !== undefined) return !test(cond.not, owner, store);
  if (cond.all) return cond.all.every(c => test(c, owner, store));
  if (cond.any) return cond.any.some(c => test(c, owner, store));
  if (cond.at_least !== undefined) return cond.of.filter(c => test(c, owner, store)).length >= cond.at_least;
  return false;
}

const FLAG_RE = /^(?:(?:ch|sc)-[a-z0-9]+(?:-[a-z0-9]+)*\.|game\.)?[a-z][a-z0-9_]*$/;

// Checks a condition's shape; returns the flag names it mentions (qualified).
export function checkCondition(cond, owner, where, problems) {
  const used = [];
  const walk = (c) => {
    if (typeof c === 'string') {
      const name = c.trim().replace(/^not\s+/, '');
      if (!FLAG_RE.test(name)) problems.error(`${where}: "${c}" is not a flag name (letters, digits and _; e.g. met_before, ch-farmer.heard_crops, game.present)`);
      else used.push(qualify(name, owner));
    } else if (Array.isArray(c)) c.forEach(walk);
    else if (c && typeof c === 'object') {
      const keys = Object.keys(c);
      if (c.not !== undefined && keys.length === 1) walk(c.not);
      else if (c.all && keys.length === 1 && Array.isArray(c.all)) c.all.forEach(walk);
      else if (c.any && keys.length === 1 && Array.isArray(c.any)) c.any.forEach(walk);
      else if (Number.isInteger(c.at_least) && Array.isArray(c.of) && keys.length === 2) {
        if (c.at_least > c.of.length) problems.error(`${where}: at_least ${c.at_least} of only ${c.of.length}`);
        c.of.forEach(walk);
      } else problems.error(`${where}: a condition must be "flag", "not flag", {all: [...]}, {any: [...]}, {at_least: n, of: [...]} or {not: ...}`);
    } else problems.error(`${where}: empty condition`);
  };
  walk(cond);
  return used;
}
