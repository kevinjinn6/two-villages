// The missions: what there is to do, place by place (story/missions.yaml; guide pass, 2026-11-27, note_by: claude).
// The author, after the presentation of 2026-11-27: "it was difficult to find out what to do. the notebook should be more
// helpful for what to do ... a mission list to show what missions or things can be done?"
//
// This module only reads the flags (game/src/flags.js Store) and says what is done, what is next and how much is found.
// It never sets a flag and never decides the story. Used by
//   - the line "Next: ..." on screen (GuideHud, below),
//   - the notebook's "To do" page (game/src/notebook.js),
//   - the scene runner (game/test/test_scene.js, its blocks marked GUIDE): the key map's goal, the tick and the toast.
//
//   const missions = await Missions.load(url, { store, sceneId, era: () => era });
//   missions.current()      the step the way on needs next, here (or null)
//   missions.view(placeId)  one place's checklist: { way: [...], also: [...], done, total, optionalDone, optionalTotal }
//   missions.summary()      { places: [{ id, title, zh, when, done, total, optionalDone, optionalTotal }], done, total, ... }
//   missions.fresh()        the missions done since the last call (for the tick and the toast)
import { test, qualify, checkCondition } from './flags.js';
import { loadYaml } from './style.js';

const list = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
export const escG = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const FIELDS = ['id', 'done', 'collect', 'en', 'zh', 'done_en', 'how', 'label', 'where', 'mark', 'stages', 'passed_if', 'needs', 'closed_if', 'hint', 'known_if', 'awaits', 'set_by', 'jingle', 'how_xr'];   // how_xr (r29): the headset's own how, where the desktop's would promise what a headset does not show

export class Missions {
  static async load(url, opts) { return new Missions(await loadYaml(url), opts); }

  // opts: { store, sceneId (the page's scene.id), era: () => '1982-12' | 'present', xr: the headset page }
  constructor(data, { store, sceneId, era, xr = false }) {
    this.xr = !!xr;
    this.data = data || {};
    this.places = list(this.data.places);
    this.guide = this.data.guide || {};
    this.store = store; this.sceneId = sceneId; this.era = era || (() => null);
    this.index = new Map();
    for (const p of this.places) for (const kind of ['way_on', 'also']) for (const m of list(p[kind])) if (m?.id) this.index.set(m.id, { m, p, kind: kind === 'way_on' ? 'way' : 'also' });
    this.seen = new Set(this._doneIds());   // what was done before this page opened is not said again
  }

  text(key) { return this.guide.text?.[key] || { en: key }; }
  owner(p) { return list(p.scenes)[0] || this.sceneId; }
  _t(cond, p) { return test(cond, this.owner(p), this.store); }

  // the place this page is: its scene id and its era (the 1982 page can stand in the present after its own live jump)
  place() {
    const e = this.era();
    return this.places.find((p) => list(p.scenes).includes(this.sceneId) && p.epoch === e)
      || this.places.find((p) => list(p.scenes).includes(this.sceneId)) || null;
  }

  // one mission as it stands now
  state(m, p, kind) {
    const c = collectOf(m);
    const flags = c ? c.of : [];
    const n = flags.filter((f) => this.store.has(qualify(f, this.owner(p)))).length;
    const need = c ? c.need : 0;
    const done = m.done !== undefined ? this._t(m.done, p) : c ? n >= need : false;
    const passed = !done && m.passed_if !== undefined && this._t(m.passed_if, p);
    const closed = !done && m.closed_if !== undefined && this._t(m.closed_if, p);
    const waiting = !done && m.needs !== undefined && !this._t(m.needs, p);
    const known = done || (m.hint ? (m.known_if !== undefined ? this._t(m.known_if, p) : false) : true);
    const st = list(m.stages).find((s) => this._t(s.if, p)) || {};
    return {
      id: m.id, kind, place: p.id, done, passed, closed, waiting, known,
      open: !done && !passed && !closed && !waiting,
      en: st.en || m.en, zh: st.zh || m.zh, how: (this.xr && (st.how_xr || m.how_xr)) || st.how || m.how || null, hint: m.hint || null,
      done_en: m.done_en || m.en, label: m.label || null, where: m.where || null,
      mark: st.mark || m.mark || null,   // the words that take the goal's colour when the step is said large (guidecue.js, the cues experiment, 2026-11-28)
      count: c ? { n: Math.min(n, need), of: need } : null,   // "n of N" on the list (need: how many are enough)
      jingle: m.jingle === 'tick' ? 'tick' : m.jingle !== false, awaits: m.awaits || null,
    };
  }
  get(id) { return this.index.get(id) || null; }
  stateOf(id) { const x = this.index.get(id); return x ? this.state(x.m, x.p, x.kind) : null; }

  // one place's lists and counts (default: this page's place)
  view(placeId) {
    const p = placeId ? this.places.find((x) => x.id === placeId) : this.place();
    if (!p) return null;
    const way = list(p.way_on).map((m) => this.state(m, p, 'way')), also = list(p.also).map((m) => this.state(m, p, 'also'));
    const here = this.place();
    return {
      id: p.id, title: p.title || { en: p.id }, when: p.when || {}, here: here === p,
      before: here ? this.places.indexOf(p) < this.places.indexOf(here) : false,
      way, also, done: way.filter((s) => s.done).length, total: way.length,
      optionalDone: also.filter((s) => s.done).length, optionalTotal: also.length,
    };
  }
  views() { return this.places.map((p) => this.view(p.id)); }

  // the step the way on needs next, here: the first that is open (not done, not gone past, not waiting)
  current() {
    const v = this.view();
    return v ? v.way.find((s) => s.open) || null : null;
  }

  // for the ending's card: every place, how much of the way and of the rest was done
  summary() {
    const places = this.views().map((v) => ({ id: v.id, title: v.title.en, zh: v.title.zh || '', when: v.when.en || '',
      done: v.done, total: v.total, optionalDone: v.optionalDone, optionalTotal: v.optionalTotal }));
    const sum = (k) => places.reduce((a, x) => a + x[k], 0);
    return { places, done: sum('done'), total: sum('total'), optionalDone: sum('optionalDone'), optionalTotal: sum('optionalTotal') };
  }

  // the same, as the end card's lines (the ending's .end-missions; its look: ui.css .em-*): one row a place, the way on
  // and the rest counted, and a last line saying where the list is. Places with no page of their own (the ending) are left out
  summaryHTML() {
    const S = this.summary(), T = (k) => this.text(k);
    const rows = S.places.filter((p) => list(this.places.find((x) => x.id === p.id)?.scenes).length).map((p) => {
      const pct = p.total ? Math.round(100 * p.done / p.total) : 0, opct = p.optionalTotal ? Math.round(100 * p.optionalDone / p.optionalTotal) : 0;
      return `<div class="em-row"><div class="em-place"><span>${escG(p.title)}</span>${p.zh ? `<span lang="zh-Hant">${escG(p.zh)}</span>` : ''}${p.when ? `<small>${escG(p.when)}</small>` : ''}</div>`
        + `<div class="em-n"><span>${escG(T('way_on').en)} <b>${p.done} of ${p.total}</b></span><i style="--p:${pct}%"></i></div>`
        + `<div class="em-n"><span>${escG(T('also').en.toLowerCase())} <b>${p.optionalDone} of ${p.optionalTotal}</b></span><i style="--p:${opct}%"></i></div></div>`;
    }).join('');
    const t = T('end_found'), m = T('end_more');
    return `<div class="em-head"><span>${escG(t.en)}</span>${t.zh ? `<span lang="zh-Hant">${escG(t.zh)}</span>` : ''}</div>${rows}`
      + (S.optionalDone < S.optionalTotal || S.done < S.total ? `<div class="em-more">${escG(m.en)}</div>` : '');
  }

  _doneIds() {
    const out = [];
    for (const { m, p, kind } of this.index.values()) if (this.state(m, p, kind).done) out.push(m.id);
    return out;
  }
  // the missions done since the last call: [{ ...state, n, of }] (n of N within its list, in its place)
  fresh() {
    const out = [];
    for (const id of this._doneIds()) {
      if (this.seen.has(id)) continue;
      this.seen.add(id);
      const { p, kind } = this.index.get(id), v = this.view(p.id);
      out.push({ ...this.stateOf(id), n: kind === 'way' ? v.done : v.optionalDone, of: kind === 'way' ? v.total : v.optionalTotal });
    }
    for (const id of [...this.seen]) if (!this.stateOf(id)?.done) this.seen.delete(id);   // a flag taken back (the 1982 page reopened): it can be said again
    return out;
  }

  // The line on screen for a goal the scene has picked (a scene file goals: entry) or, with none, for the next step here:
  // { id, en, zh, how: { en, zh } } or null. A goal that names a mission speaks the mission's words; a goal with words of
  // its own and no mission speaks those
  lineFor(goal) {
    const s = goal?.mission ? this.stateOf(goal.mission) : null;
    if (s && !s.done) return { id: s.id, en: s.en, zh: s.zh || '', how: s.how || (s.where ? { en: s.where } : null) };
    if (goal && !goal.mission && goal.en) return { id: `goal:${goal.en}`, en: goal.en[0].toUpperCase() + goal.en.slice(1), zh: goal.zh || '', how: goal.sub ? { en: goal.sub[0].toUpperCase() + goal.sub.slice(1) } : null };
    const c = this.current();
    if (c) return { id: c.id, en: c.en, zh: c.zh || '', how: c.how || (c.where ? { en: c.where } : null) };
    const v = this.view();
    if (v && v.way.length && v.way.every((x) => x.done || x.passed)) { const t = this.text('nothing_next'); return { id: 'none', en: t.en, zh: t.zh || '', how: null, quiet: true }; }   // (not while a step only waits: the emptying is about to come)
    return null;
  }

  // A scene file's goals: list takes its words and rules from the missions it names (mission: <id>): the goal keeps the
  // PLACE (at, via); en (the key map's label), sub (where), done and if come from the mission unless the goal has its own
  applyToGoals(goals, sceneId) {
    for (const g of list(goals?.list)) {
      const x = g.mission && this.index.get(g.mission);
      if (!x) continue;
      const { m, p } = x, own = this.owner(p);
      const q = (c) => fullCondition(c, own);   // the mission's short flag names belong to its place's scene, not to this page's
      if (g.en === undefined) g.en = m.label || m.en;
      if (g.sub === undefined) g.sub = m.where || m.how?.en || '';
      const c = collectOf(m);
      if (g.done === undefined) g.done = m.done !== undefined ? q(m.done) : c ? { at_least: c.need, of: q(c.of) } : undefined;
      if (g.if === undefined) {
        const all = [];
        if (m.needs !== undefined) all.push(q(m.needs));
        if (m.passed_if !== undefined) all.push({ not: q(m.passed_if) });
        if (m.closed_if !== undefined) all.push({ not: q(m.closed_if) });
        if (all.length) g.if = all.length === 1 ? all[0] : { all };
      }
    }
  }

  // The script check (the runner's problems.error / problems.warn), for this page's place:
  //   - a mission's shape, its conditions, ids used twice
  //   - a mission whose done flag nothing in this scene sets (settable: every flag the page can set)
  //   - a goal that names no known mission, or has no marker in the scene (resolve(name) -> true if it is a place)
  //   - a step of the way on with no goal: the key map cannot point to it
  check({ settable, goals, resolve, problems, file = 'story/missions.yaml', sceneFile = 'the scene file' }) {
    const ids = new Set();
    for (const p of this.places) {
      if (!p.id || !p.title?.en) problems.error(`${file}: a place needs id and title.en`);
      for (const kind of ['way_on', 'also']) for (const m of list(p[kind])) {
        const w = `${file} ${p.id} ${m?.id || '(no id)'}`;
        if (!/^ms-[a-z0-9]+(?:-[a-z0-9]+)+$/.test(m?.id || '')) { problems.error(`${w}: a mission id must look like ms-<place>-<name>`); continue; }
        if (ids.has(m.id)) problems.error(`${w}: this id is used twice`);
        ids.add(m.id);
        for (const k of Object.keys(m)) if (!FIELDS.includes(k)) problems.warn(`${w}: unknown field "${k}" (a typo? allowed: ${FIELDS.join(', ')})`);
        if (!m.en) problems.error(`${w}: no English text (en)`);
        if (m.done === undefined && !m.collect) problems.error(`${w}: needs done: or collect:`);
        if (kind === 'also' && m.passed_if !== undefined) problems.warn(`${w}: passed_if is for the way on only`);
        const own = this.owner(p), used = [];
        for (const k of ['done', 'passed_if', 'needs', 'closed_if', 'known_if']) if (m[k] !== undefined) { const u = checkCondition(m[k], own, `${w} ${k}`, problems); if (k === 'done') used.push(...u); }
        for (const s of list(m.stages)) if (s.if !== undefined) checkCondition(s.if, own, `${w} stages if`, problems); else problems.warn(`${w}: a stage with no if`);
        const c = collectOf(m);
        if (c) {
          used.push(...checkCondition(c.of, own, `${w} collect`, problems));
          if (!c.of.length || !Number.isInteger(c.need) || c.need < 1 || c.need > c.of.length) problems.error(`${w}: collect need ${c.need} of ${c.of.length}`);
        }
        // only this page's place can be checked against what the page sets (the other places' flags are set on their pages)
        if (p !== this.place() || !settable) continue;
        const unset = [...new Set(used)].filter((f) => !settable.has(f));
        if (!unset.length) continue;
        if (m.set_by) continue;   // set by a game module (named), not by a scene or dialogue file: taken on trust
        if (m.awaits) problems.warn(`${w}: nothing sets ${unset.join(', ')} yet (awaits: ${m.awaits})`);
        else if (kind === 'way_on') problems.error(`${w}: nothing in this scene sets ${unset.join(', ')}: the way on could never tick it`);
        else problems.warn(`${w}: nothing in this scene sets ${unset.join(', ')}: it could never be ticked`);
      }
    }
    const here = this.place();
    if (!here) { problems.warn(`${file}: no place lists this page's scene (${this.sceneId}, ${this.era()}): no "Next" line here`); return; }
    const named = new Set();
    for (const g of list(goals?.list)) {
      const w = `${sceneFile} goals "${g.mission || g.en || '?'}"`;
      if (g.mission) {
        const x = this.index.get(g.mission);
        if (!x) { problems.error(`${w}: no mission ${g.mission} in ${file}`); continue; }
        if (x.p !== here && list(x.p.scenes).includes(this.sceneId) === false) problems.warn(`${w}: mission ${g.mission} belongs to another place (${x.p.id})`);
        named.add(g.mission);
      } else if (!g.en) problems.warn(`${w}: a goal needs mission: or en:`);
      if (!resolve) continue;
      const at = list(g.at).map((a) => (typeof a === 'string' ? a : a?.at)), miss = at.filter((a) => !resolve(a));
      if (!at.length || miss.length === at.length) problems.warn(`${w}: no marker in the scene (${at.join(', ') || 'no at:'}): the key map cannot point to it`);
      else if (miss.length) problems.warn(`${w}: at ${miss.join(', ')}: not a marker or a person in the scene`);
      const vmiss = list(g.via).filter((a) => !resolve(a));
      if (vmiss.length) problems.warn(`${w}: via ${vmiss.join(', ')}: not a marker in the scene`);
      const dmiss = list(g.dest).filter((a) => !resolve(a));
      if (dmiss.length) problems.warn(`${w}: dest ${dmiss.join(', ')}: not a marker or target in the scene`);
    }
    if (goals) for (const m of list(here.way_on)) if (!named.has(m.id)) problems.warn(`${file} ${here.id} ${m.id}: no goal in ${sceneFile} names it: the key map cannot point to this step`);
  }
}

// collect: [flags] or { of: [flags], need: n } -> { of, need } (need: how many are enough; default all)
function collectOf(m) {
  if (!m.collect) return null;
  const of = list(Array.isArray(m.collect) ? m.collect : m.collect.of);
  return { of, need: (Array.isArray(m.collect) ? undefined : m.collect.need) ?? of.length };
}

// a condition with every flag name written in full (short names belong to owner), so it can be tested on another page
export function fullCondition(c, owner) {
  if (typeof c === 'string') { const m = c.trim().match(/^not\s+(.+)$/); return m ? `not ${qualify(m[1], owner)}` : qualify(c, owner); }
  if (Array.isArray(c)) return c.map((x) => fullCondition(x, owner));
  if (c && typeof c === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(c)) o[k] = (k === 'at_least') ? v : fullCondition(v, owner);
    return o;
  }
  return c;
}

// Every flag this page can set, for the check: the talk boxes' set lists (allSetFlags, from the runner), cue events
// set_flag, met_before, the items, the planting, the eggs, the states, the zones, the reads (read_<key> and their set
// lists), the overheard talk (oh_<id>), the films, the ways out, the game's own
export function settableFlags({ S, sceneFile, cast, readDefs, allSetFlags }) {
  const out = new Set([...(allSetFlags || []), 'game.has_notebook', 'game.present', `${S.id}.door_exit_open`]);
  const add = (f, owner = S.id) => { if (typeof f === 'string' && f) out.add(qualify(f, owner)); };
  const walk = (o, owner) => {   // cue: { event: { set_flag: <flag> } } anywhere in a character's or a read's lines
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach((x) => walk(x, owner)); return; }
    for (const [k, v] of Object.entries(o)) { if (k === 'set_flag') add(v, owner); else if (k === 'set') list(v).forEach((f) => add(f, owner)); else walk(v, owner); }
  };
  for (const [id, d] of Object.entries(cast || {})) { add('met_before', id); walk(d.boxes, id); }
  for (const it of Object.values(sceneFile.items || {})) add(it?.flag);
  const P = sceneFile.plant; if (P) { add(P.flag); add(P.after?.set); }
  const K = sceneFile.knock; if (K) { add(K.flag); add(K.any); for (let i = 1; i <= (K.clusters || 8); i++) add(`${K.each || 'game.egg_'}${i}`); }
  for (const D of Object.values(sceneFile.states || {})) add(D?.flag);
  for (const [n, Z] of Object.entries(sceneFile.zones || {})) { add(`used_${n}`); list(Z?.set).forEach((f) => add(f)); }
  for (const d of Object.values(readDefs || {})) { add(d.flag); list(d.boxes?.r?.set).forEach((f) => add(f)); walk(d.boxes?.r?.lines, S.id); }
  for (const o of list(sceneFile.overheard)) add(`oh_${o.id}`);
  add(sceneFile.entrance_film?.flag);
  for (const b of Object.values(sceneFile.bounds || {})) list(b?.leave?.set).forEach((f) => add(f));
  return out;
}

// ---- the line on screen: "Next: ..." (quiet, top left; the gold pin is the key map's goal pin) ----
const PIN = '<svg class="gd-pin" viewBox="0 0 20 26" aria-hidden="true"><path d="M10 25C3.5 16 1.5 12.5 1.5 9a8.5 8.5 0 0 1 17 0c0 3.5-2 7-8.5 16z"/><circle cx="10" cy="9" r="3"/></svg>';
export class GuideHud {
  // opts: { label: { en, zh } ("Next"), how_s, tip: { en } }
  constructor(parent, opts = {}) {
    this.opts = opts;
    const el = document.createElement('div');
    el.className = 'gd'; el.hidden = true;
    el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = `<div class="gd-main">${PIN}<span class="gd-k">${escG(opts.label?.en || 'Next')}</span><span class="gd-en"></span></div>`
      + '<div class="gd-sub"><span class="gd-zh" lang="zh-Hant"></span><span class="gd-how"></span><span class="gd-tip"></span></div>';
    parent.appendChild(el);
    this.el = el; this.id = null; this.on = true; this.timer = null;
  }
  // line: { id, en, zh, how: { en }, quiet } or null. Returns true when the step shown has changed
  set(line) {
    const id = line?.id || null, key = line ? `${id}|${line.en}|${line.how?.en || ''}` : null;
    if (key === this.key) return false;
    const changed = id !== this.id;
    this.key = key; this.id = id; this.line = line;
    this.el.hidden = !line || !this.on;
    if (!line) return changed;
    this.el.classList.toggle('gd-quiet', !!line.quiet);
    this.el.querySelector('.gd-k').hidden = !!line.quiet;
    this.el.querySelector('.gd-pin').style.display = line.quiet ? 'none' : '';
    this.el.querySelector('.gd-en').textContent = line.en;
    { const z = this.el.querySelector('.gd-zh'); z.textContent = this.zh === false ? '' : line.zh || ''; z.hidden = !z.textContent; }   // (guide.zh: false: English only, the author, 2026-11-28)
    this.el.querySelector('.gd-how').textContent = line.how?.en || '';
    this.el.querySelector('.gd-tip').textContent = this.opts.tip?.en || '';
    // the smaller lines (the Chinese, how to do it) stay how_s, then fold away; a new step opens them again
    this.el.classList.remove('gd-folded', 'gd-new');
    void this.el.offsetWidth;   // (restart the highlight)
    this.el.classList.add('gd-new');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.el.classList.add('gd-folded'), (this.opts.how_s ?? 14) * 1000);
    return changed;
  }
  show(on) { this.on = !!on; this.el.hidden = !this.line || !this.on; if (on && this.line) { const l = this.line; this.key = null; this.set(l); } }
}
