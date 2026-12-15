// Villager files (story/dialogue/<ch-id>.yaml; the test villager in game/test/): load, check, run.
// The format is described in game/README.md ("Adding a villager").
import { loadYaml } from './style.js';
import { test, qualify, checkCondition } from './flags.js';

export const TIERS = ['sourced', 'rule-based', 'inferred', 'analogue', 'dramatised', 'counterfactual'];   // counterfactual: what the player's choices made differ from the record (the author, 2026-11-15); lens_note says what is real
const EPOCH_RE = /^(1982-12|present|\d{4}(-\d{2}(-\d{2})?)?)$/;   // a memory video may carry its own date
const LINE_ID_RE = /^dlg-[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/;
const SL_RE = /^SL-[A-Z]+-\d{3}$/;
const CH_RE = /^ch-[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ANIMS = ['idle_sway', 'wave', 'nod', 'point', 'look_up', 'shake_head', 'block'];
export const EVENTS = ['give_notebook', 'play_video', 'walk_to', 'open_door', 'time_shift', 'give_item', 'plant', 'set_flag'];   // give_item: <scene items key>; plant: tree | stake (scene file plant:); set_flag: game.<flag> (plays discovery)

// Lens dialogue (the author, 2026-11-28: "a and b, A in higher tier where both can work"): a line with `lens: true` is
// said only while the evidence lens is on, right after the line it `answers`. Two kinds:
//  A. the character says more, in their own voice (speaker: the character), only what a source says: where the record
//     backs the line up ("adds story");
//  B. the record answers (speaker: record): a plain sentence, never "I", never invented; `kind` says how it stands to the
//     line: backs | elsewhere (true of another place or date) | gap (no source we hold) | diverged (play differs: a
//     counterfactual). B is the voice for invented, borrowed or unsourced lines.
// `src`: the source in words for the box ("Hase 2024, p. 654"); the SL-ids stay in `sl`. A line with a `lens_note` and
// no B beat of its own gets one made from that note while the lens is on (lensBeats).
export const LENS_KINDS = ['backs', 'elsewhere', 'gap', 'diverged'];
export const RECORD = { id: 'record', name: { en: 'The record', zh: '紀錄' }, blip: { silent: true }, record: true };

// the lines to say, lens on: each lens_note without a B beat becomes one ('Invented: ... (SL-STL-020).' -> text + sl)
export function lensBeats(lines, all = lines) {
  const out = [];
  for (const l of lines) {
    out.push(l);
    if (l.lens || !l.lens_note) continue;
    if (all.some(x => x.lens && x.speaker === 'record' && x.answers === l.id)) continue;
    const sl = [...new Set(l.lens_note.match(/SL-[A-Z]+-\d{3}/g) || [])];
    const en = l.lens_note.replace(/\s*\((?:[^()]*?SL-[A-Z]+-\d{3}[^()]*?)\)/g, '').replace(/\s+([.,;:])/g, '$1').trim();
    out.push({ id: `${l.id}~lens`, lens: true, answers: l.id, speaker: 'record', made: true, en, zh: '', sl: sl.length ? sl : l.sl || [],
      kind: l.tier === 'counterfactual' ? 'diverged' : undefined, tier: 'sourced', epoch: l.epoch, note_by: l.note_by, cue: [] });
  }
  return out;
}

// Records found (2026-11-28, the author: "add the built lens mark and records found count in notebook"): every lens line
// said sets game.rec.<id>; a character's records are their lens lines and the beats made from lens_notes, one record per
// distinct text (the crate's two lines, -014 and -015, share one note: one record, either line finds it).
export const recFlag = (id) => `game.rec.${id}`;
const RECS = new WeakMap();   // per character file, worked out once (the Talk prompt asks every frame)
export function lensRecords(def) {
  if (def && RECS.has(def)) return RECS.get(def);
  const byText = new Map();
  for (const b of Object.values(def?.boxes || {})) {
    const lines = asList(b?.lines);
    for (const l of lensBeats(lines)) {   // its lens lines, A and B, and the beats its lens_notes make
      if (!l.lens) continue;
      const k = l.en || l.id;
      if (!byText.has(k)) byText.set(k, []);
      byText.get(k).push(l.id);
    }
  }
  const out = [...byText.values()];   // [[ids that find this record], ...]
  if (def) RECS.set(def, out);
  return out;
}
// The boxes reached from a box (itself, then on through its go and choices): a conversation's path, as far as it can go
export function boxesFrom(def, start) {
  const seen = new Set(), todo = [start];
  while (todo.length) {
    const n = todo.pop(), b = def?.boxes?.[n];
    if (!b || seen.has(n)) continue;
    seen.add(n);
    todo.push(...(b.choices ? asList(b.choices).map((c) => c?.go) : [b.go]));
  }
  return seen;
}
// A first visit's boxes: those reached from the opening box (the start rule with no `if:`). Once someone has been met,
// this is the talk the player has had (or left early) and can't have again: repeat visits start elsewhere
export const firstVisitBoxes = (def) => boxesFrom(def, def?.start?.find((r) => r?.if === undefined)?.go);

// Missed records (XR repair, 2026-11-29; note_by: claude): a first visit with the lens off said its lines without their lens
// beats, and every later visit starts on another box, so those records could never be found, while the Talk prompt's eye
// still offered them. On a later visit with the lens on (Conversation.run), each record of the first visit not yet found
// is said once after the talk: the line it answers again, then its beats (A and B). Nothing else of those boxes runs: no
// cues (the notebook, an item, a film, the planting, a camera turn), no set / unset, no pages. A record is eligible if its
// line's `if:` holds now and its box can't be reached any more: not on this conversation's own path (`skip`: said there in
// the usual way), nor from any other start rule whose `if:` holds now (a topic menu a repeat visit opens: the topic can be
// chosen again with the lens on, topics are re-hearable). A line shown under a film (under_video) is not repeated.
// Returns [{ line, beats }] in the boxes' order.
export function missedRecords(def, store, skip = new Set()) {
  const owner = def.id, recs = lensRecords(def), out = [];
  const found = (beat) => (recs.find((ids) => ids.includes(beat.id)) || [beat.id]).some((id) => store.has(recFlag(id)));
  const open = new Set(skip);
  for (const r of def.start || []) if (r?.if !== undefined && test(r.if, owner, store)) for (const n of boxesFrom(def, r.go)) open.add(n);
  for (const name of firstVisitBoxes(def)) {
    // and only a box marked `review: true`: its lines read well out of their moment (the nurse's hand-over, the old woman's
    // greeting). Not every first visit does (the vat-yard worker's errand, asked again after the yard is cleared)
    if (open.has(name) || def.boxes[name]?.review !== true) continue;
    const lines = asList(def.boxes[name]?.lines);
    for (const l of lines) {
      if (l.lens || l.under_video || !test(l.if, owner, store)) continue;
      const own = lines.filter((x) => x.lens && x.answers === l.id && test(x.if, owner, store));
      const beats = lensBeats([l, ...own], lines).filter((x) => x.lens && !found(x));
      if (beats.length) out.push({ line: { ...l, cue: [] }, beats: beats.map((x) => ({ ...x, cue: [] })) });
    }
  }
  return out;
}
export const recordsFound = (def, store) => {
  const recs = lensRecords(def);
  return { found: recs.filter(ids => ids.some(id => store.has(recFlag(id)))).length, total: recs.length };
};

const KEYS = {
  file: ['character', 'start', 'boxes', 'notebook'],
  character: ['id', 'name', 'name_tab', 'epoch', 'tier', 'basis', 'scene', 'spot', 'idle', 'blip', 'note_by', 'zh_by', 'language', 'look', 'figure', 'model', 'figures'],   // name_tab: false = no name tab (the crowd)
  box: ['lines', 'choices', 'go', 'end', 'set', 'unset', 'notebook', 'no_escape', 'review'],   // no_escape: true (or a flag condition, e.g. not met_before) = Esc does nothing while this box is being said; review: true = its lens records missed on a first visit are said on a later visit with the lens on (missedRecords)
  line: ['id', 'en', 'zh', 'sl', 'speaker', 'epoch', 'tier', 'note_by', 'zh_by', 'cue', 'if', 'lens_note', 'image', 'under_video', 'lens', 'answers', 'kind', 'src'],   // image: a media/manifest.json still over the box (textbox.js _setImage)
  // under_video: { id, from_s, until_s } (2026-11-27): the line is shown under a film's picture while a play_video cue of
  // the same box plays that film, not said in the text box; skipped before it had been up, it is said in the box after all
  choice: ['text', 'zh', 'go', 'if', 'excl'],
  cue: ['sound', 'anim', 'camera', 'event', 'at'],
  page: ['title', 'title_present', 'summary', 'summary_present', 'summary_zh', 'src_note', 'sl', 'tier', 'voice', 'note_by'],   // voice: author = the author's own words, not the character's; title_present / summary_present: once game.present is set
};

export class Problems {
  constructor() { this.errors = []; this.warnings = []; }
  error(m) { this.errors.push(m); }
  warn(m) { this.warnings.push(m); }
  get ok() { return this.errors.length === 0; }
}

function unknownKeys(obj, allowed, where, p) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) p.warn(`${where}: unknown field "${k}" (a typo? allowed: ${allowed.join(', ')})`);
}

const asList = (x) => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);

export async function loadCharacter(url) {
  const raw = await loadYaml(url);
  return { def: normalise(raw, url), raw };
}

// Fill defaults: lines take the character's epoch, tier and note_by unless they set their own.
export function normalise(raw, url) {
  const c = raw?.character || {};
  const def = {
    url: String(url),
    id: c.id,
    character: c,
    name: typeof c.name === 'string' ? { en: c.name } : (c.name || { en: c.id }),
    start: asList(raw?.start),
    boxes: raw?.boxes || {},
    notebook: raw?.notebook || {},
  };
  for (const box of Object.values(def.boxes)) {
    if (!box || typeof box !== 'object') continue;
    box.lines = asList(box.lines).map(l => ({
      epoch: c.epoch, tier: c.tier, note_by: c.note_by, zh_by: c.zh_by, speaker: c.id, ...l,
      cue: asList(l?.cue),
    }));
    box.set = asList(box.set);
    box.unset = asList(box.unset);
    if (box.choices) box.choices = asList(box.choices);
  }
  return def;
}

// ctx: { style, scene: {targets, markers, entries: {boxName: true}}, manifestIds: Set, lineIds: Map(id -> file) }
export function validate(def, raw, ctx = {}) {
  const p = new Problems();
  const f = def.url.split('/').pop();
  const c = def.character;
  const warnChars = ctx.style?.text?.warn_over_chars ?? 160;
  unknownKeys(raw, KEYS.file, f, p);
  unknownKeys(c, KEYS.character, `${f} character`, p);
  if (!CH_RE.test(c.id || '')) p.error(`${f}: character.id "${c.id}" must look like ch-name (lowercase, hyphens)`);
  else if (!f.startsWith(c.id + '.')) p.warn(`${f}: file name should be ${c.id}.yaml`);
  if (!def.name.en) p.error(`${f}: character.name needs an "en" name`);
  if (!EPOCH_RE.test(c.epoch || '')) p.error(`${f}: character.epoch must be 1982-12 or present`);
  if (!TIERS.includes(c.tier)) p.error(`${f}: character.tier must be one of ${TIERS.join(', ')}`);
  if (!c.spot) p.warn(`${f}: character.spot (the marker they stand on) is missing`);
  else if (ctx.scene?.markers && !ctx.scene.markers[c.spot]) p.warn(`${f}: spot "${c.spot}" is not a marker in the scene`);

  const owner = c.id;
  const boxes = def.boxes;
  const names = Object.keys(boxes);
  if (!names.length) p.error(`${f}: no boxes`);
  const setFlags = new Set(), usedFlags = [];
  const goes = (where, target) => {
    if (typeof target !== 'string' || !boxes[target]) p.error(`${where}: goes to "${target}", which is not a box in this file`);
  };

  if (!def.start.length) p.error(`${f}: "start" is empty: say which box the conversation opens on`);
  def.start.forEach((r, i) => {
    const w = `${f} start rule ${i + 1}`;
    goes(w, r?.go);
    if (r?.if !== undefined) usedFlags.push(...checkCondition(r.if, owner, w, p));
  });
  if (def.start.length && def.start[def.start.length - 1]?.if !== undefined) p.warn(`${f}: the last start rule has an "if"; if no rule holds, the conversation won't open`);

  for (const [name, b] of Object.entries(boxes)) {
    const w = `${f} box "${name}"`;
    if (!b || typeof b !== 'object') { p.error(`${w}: empty box`); continue; }
    unknownKeys(b, KEYS.box, w, p);
    const endings = ['go', 'choices', 'end'].filter(k => b[k] !== undefined && b[k] !== false);
    if (endings.length !== 1) p.error(`${w}: must end in exactly one way: go, choices or end (has ${endings.join(', ') || 'none'})`);
    if (b.go !== undefined) goes(w, b.go);
    if (!b.lines.length && !b.choices) p.error(`${w}: has no lines`);
    b.set.forEach(x => setFlags.add(qualify(x, owner)));
    for (const nb of asList(b.notebook)) if (!def.notebook[nb]) p.error(`${w}: notebook page "${nb}" is not in this file's notebook section`);

    b.lines.forEach((l, i) => {
      const lw = `${w} line ${i + 1}${l.id ? ` (${l.id})` : ''}`;
      unknownKeys(l, KEYS.line, lw, p);
      if (!LINE_ID_RE.test(l.id || '')) p.error(`${lw}: id must look like dlg-<scene>-001`);
      else if (ctx.lineIds) {
        const prev = ctx.lineIds.get(l.id);
        if (prev) p.error(`${lw}: id ${l.id} is used twice (also in ${prev})`);
        else ctx.lineIds.set(l.id, `${f} box "${name}"`);
      }
      if (!l.en) p.error(`${lw}: no English text ("en")`);
      if (!Array.isArray(l.sl)) p.error(`${lw}: needs "sl" -- the SL-ids its facts rest on, or [] if it states no fact`);
      else l.sl.forEach(s => { if (!SL_RE.test(s)) p.error(`${lw}: "${s}" is not an SL-id (SL-TOPIC-001)`); });
      if (!TIERS.includes(l.tier)) p.error(`${lw}: tier "${l.tier}" must be one of ${TIERS.join(', ')}`);
      if (!EPOCH_RE.test(l.epoch || '')) p.error(`${lw}: epoch "${l.epoch}" must be 1982-12, present, or a date for a memory`);
      if (l.speaker === 'record') {
        if (!l.lens) p.error(`${lw}: speaker record (the lens's voice) needs lens: true`);
        if (!LENS_KINDS.includes(l.kind)) p.error(`${lw}: a record line needs kind: ${LENS_KINDS.join(' | ')}`);
      } else if (l.speaker !== owner && !CH_RE.test(l.speaker || '')) p.error(`${lw}: speaker "${l.speaker}" must be a ch- id (or record)`);
      if (l.lens) {
        const at = b.lines.findIndex(x => x.id === l.answers);
        if (!l.answers || at < 0 || at > i || b.lines[at].lens) p.error(`${lw}: a lens line needs answers: <the id of a line said before it in this box>`);
        if (l.speaker !== 'record' && l.tier === 'dramatised' && !l.sl?.length) p.warn(`${lw}: a character's lens line says only what a source says: give its SL-ids`);
      }
      if (l.speaker !== owner && l.speaker !== 'record' && ctx.cast && !ctx.cast[l.speaker]) p.warn(`${lw}: speaker ${l.speaker} is not in this scene's cast; the name tab will show the id`);
      if (l.en) {
        const sentences = (l.en.match(/[.!?](?=\s|$)/g) || []).length;
        if (l.en.length > warnChars || sentences > 3) p.warn(`${lw}: long for one text box (${l.en.length} letters, ${sentences} sentences); about ${warnChars} letters fit`);
      }
      if (l.if !== undefined) usedFlags.push(...checkCondition(l.if, owner, lw, p));
      if (l.under_video !== undefined) {
        const u = l.under_video, plays = (x) => x.cue.some(c => c.event && typeof c.event === 'object' && c.event.play_video === u?.id);
        if (!u || typeof u !== 'object' || !u.id) p.error(`${lw}: under_video needs { id, from_s, until_s }`);
        else {
          if (ctx.manifestIds && !ctx.manifestIds.has(u.id)) p.warn(`${lw}: under_video "${u.id}" has no entry in media/manifest.json`);
          if (!(u.until_s > u.from_s && u.from_s >= 0)) p.error(`${lw}: under_video from_s / until_s are seconds of the film, until_s after from_s`);
          if (!b.lines.slice(0, i).some(plays)) p.error(`${lw}: under_video ${u.id}, but no line before it in this box plays that film (cue: { event: { play_video } })`);
          if (i === b.lines.length - 1) p.error(`${lw}: an under_video line cannot be the box's last line (it may not be said in the box)`);
        }
      }
      l.cue.forEach((cue, j) => checkCue(cue, `${lw} cue ${j + 1}`, ctx, p));
    });

    if (b.choices) {
      const w2 = `${w} choices`;
      // excl: choices sharing an excl group never show together (their "if"s are exclusive), so the group counts as one place in the menu
      const slots = new Set(b.choices.map((ch, i) => ch?.excl ?? `#${i}`)).size;
      if (slots < 2 || slots > 4) p.error(`${w2}: ${slots} choices shown at most; a menu has 2-4`);
      b.choices.forEach((ch, i) => {
        const cw = `${w2} ${i + 1}`;
        unknownKeys(ch, KEYS.choice, cw, p);
        if (!ch?.text) p.error(`${cw}: no "text"`);
        else if (ch.text.split(/\s+/).length > 6) p.warn(`${cw}: "${ch.text}" is over 6 words; choices read best short`);
        goes(cw, ch?.go);
        if (ch?.if !== undefined) usedFlags.push(...checkCondition(ch.if, owner, cw, p));
      });
      if (b.choices.every(ch => ch?.if !== undefined)) p.warn(`${w2}: every choice has an "if"; if none holds, the menu is empty and the talk ends`);
    }
  }

  for (const [id, pg] of Object.entries(def.notebook)) {
    const w = `${f} notebook ${id}`;
    unknownKeys(pg, KEYS.page, w, p);
    if (!/^nb-[a-z0-9-]+$/.test(id)) p.error(`${w}: id must look like nb-topic`);
    if (!pg?.title || !pg?.summary) p.error(`${w}: needs a title and a summary`);
    if (!Array.isArray(pg?.sl)) p.error(`${w}: needs "sl" ([] if none)`);
  }

  // every path must reach an end: a box "can end" if it ends, or leads to a box that can
  const canEnd = new Set();
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, b] of Object.entries(boxes)) {
      if (canEnd.has(name) || !b) continue;
      const nexts = b.choices ? b.choices.map(x => x?.go) : [b.go];
      if (b.end || nexts.some(n => canEnd.has(n))) { canEnd.add(name); grew = true; }
    }
  }
  const reach = new Set();
  const visit = (n) => {
    if (!boxes[n] || reach.has(n)) return;
    reach.add(n);
    const b = boxes[n];
    (b.choices ? b.choices.map(x => x?.go) : [b.go]).forEach(visit);
  };
  def.start.forEach(r => visit(r?.go));
  Object.keys(ctx.scene?.entries?.[owner] || {}).forEach(visit);
  for (const n of names) {
    if (!reach.has(n)) p.warn(`${f} box "${n}": nothing leads here (not from start, a choice, a go, or the scene's door)`);
    else if (!canEnd.has(n)) p.error(`${f} box "${n}": dead end -- no path from here reaches an "end"`);
  }

  // flags read but never set by anyone
  if (ctx.allSetFlags) {
    for (const fl of new Set(usedFlags)) if (!ctx.allSetFlags.has(fl) && !fl.startsWith('game.')) p.warn(`${f}: flag ${fl} is checked but no box in the scene sets it`);
  }
  def.setFlags = setFlags;
  return p;
}

function checkCue(cue, w, ctx, p) {
  if (!cue || typeof cue !== 'object') { p.error(`${w}: empty cue`); return; }
  unknownKeys(cue, KEYS.cue, w, p);
  if (cue.at !== undefined && !['start', 'end'].includes(cue.at)) p.error(`${w}: "at" is start or end`);
  if (cue.sound !== undefined && ctx.manifestIds && !ctx.manifestIds.has(cue.sound)) p.warn(`${w}: sound "${cue.sound}" has no entry in media/manifest.json`);
  if (cue.anim !== undefined && !ANIMS.includes(cue.anim)) p.warn(`${w}: animation "${cue.anim}" doesn't exist yet (have ${ANIMS.join(', ')})`);
  if (cue.camera !== undefined && ctx.scene?.targets && !ctx.scene.targets[cue.camera] && !ctx.scene.markers?.[cue.camera] && !ctx.cast?.[cue.camera]) p.warn(`${w}: camera target "${cue.camera}" is not in the scene`);
  if (cue.event !== undefined) {
    const [name, arg] = typeof cue.event === 'string' ? [cue.event, undefined] : Object.entries(cue.event)[0] || [];
    if (!EVENTS.includes(name)) p.error(`${w}: unknown event "${name}" (have ${EVENTS.join(', ')})`);
    if (name === 'play_video' && ctx.manifestIds && !ctx.manifestIds.has(arg)) p.warn(`${w}: video "${arg}" has no entry in media/manifest.json`);
    if (name === 'walk_to' && ctx.scene?.markers) for (const m of String(arg).split(',').map((x) => x.trim()).filter((x) => x && !x.startsWith('!'))) if (!ctx.scene.markers[m]) p.warn(`${w}: walk_to "${m}" is not a marker in the scene`);   // a list walks them in turn (2026-11-25); !hide: gone at the last
    if (name === 'time_shift' && !['present', '1982-12'].includes(arg)) p.error(`${w}: time_shift goes to present or 1982-12`);
    if (name === 'give_item' && ctx.scene && !ctx.scene.items?.[arg]) p.warn(`${w}: give_item "${arg}" is not in the scene's items`);
    if (name === 'plant' && !['tree', 'stake'].includes(arg)) p.error(`${w}: plant is tree or stake`);
    if (name === 'set_flag' && !/^game\.[a-z][a-z0-9_]*$/.test(arg || '')) p.error(`${w}: set_flag takes a game.<flag>`);
  }
}

export const CLOSED = Symbol('closed');

// One conversation. ui: TextBox. hooks: { cue(cue, line) -> maybe Promise, notebookAdd(page), speakerOf(id) }
export class Conversation {
  constructor(def, { store, ui, hooks, entry }) {
    Object.assign(this, { def, store, ui, hooks, entry });
    this.owner = def.id;
    this.closed = false;
  }

  pickStart() {
    if (this.entry) return this.entry;
    const r = this.def.start.find(r => test(r.if, this.owner, this.store));
    return r?.go;
  }

  async runCues(line, at) {
    for (const cue of line.cue) {
      if ((cue.at || 'start') !== at) continue;
      await this.hooks.cue(cue, line, this);
      if (this.closed) return;
    }
  }

  // A box's notebook pages are added once its lines have been said (before its menu, if it has one), not when it
  // opens: the nurse's first page came before she handed over the notebook (review A2, 2026-11-12).
  flushPages() {
    for (const nb of this.pending || []) this.hooks.notebookAdd({ id: nb, from: this.owner, ...this.def.notebook[nb], tier: this.def.notebook[nb].tier || this.def.character.tier });
    this.pending = [];
  }

  async run() {
    let name = this.pickStart();
    // a later visit (met before this talk, begun by the player, not a scene's call): its path, for the missed records after it
    const later = !this.entry && this.store.has(qualify('met_before', this.owner)), path = later ? boxesFrom(this.def, name) : null;
    this.ui.open();
    this.said = 0;
    while (name && !this.closed) {
      const b = this.def.boxes[name];
      b.set.forEach(fl => this.store.set(qualify(fl, this.owner)));
      b.unset.forEach(fl => this.store.unset(qualify(fl, this.owner)));
      this.box = b; this.boxName = name;           // the box being said (escape() asks it; its name: the headset readout)
      const lensOn = !!this.ui.lens;   // lens lines only while the evidence lens is on (read as the box opens)
      let lines = b.lines.filter(l => test(l.if, this.owner, this.store) && (!l.lens || lensOn));
      if (lensOn) lines = lensBeats(lines, b.lines);
      // a box whose lines are all held back by their `if:` says nothing, so it records nothing either (2026-11-24: the
      // old woman's first call-back filed "The old woman's young tree" without giving it)
      this.pending = (b.lines.length && !lines.length) ? [] : asList(b.notebook);
      const choices = b.choices?.filter(ch => test(ch.if, this.owner, this.store));
      let picked = null;
      for (let i = 0; i < lines.length && !this.closed; i++) {
        const line = lines[i];
        if (line.under_video && this.underShown?.has(line.id)) continue;   // it was up under the film's picture
        this.hooks.lineStart?.(line, this);   // (test_scene: the view back to the speaker after a cue looked away)
        await this.runCues(line, 'start');
        if (this.closed) break;
        const speaker = line.speaker === 'record' ? RECORD : this.hooks.speakerOf(line.speaker);
        const last = i === lines.length - 1;
        this.said++;
        if (line.lens) this.store.set(recFlag(line.id));   // a record found (the notebook counts them)
        if (last && choices?.length) {
          this.flushPages();
          picked = await this.ui.ask(line, speaker, choices);
        } else {
          const r = await this.ui.say(line, speaker);
          if (r === CLOSED) break;
        }
        if (this.closed) break;
        await this.runCues(line, 'end');
      }
      if (this.closed) break;
      this.flushPages();
      if (b.choices) {
        if (!lines.length && choices?.length) picked = await this.ui.ask(null, null, choices);
        if (picked === CLOSED || picked === null || picked === undefined) break;   // closed, or no choice held
        name = choices[picked].go;
      } else name = b.end ? null : b.go;
    }
    // the first visit's records missed with the lens off, said now if the lens is on (missedRecords: lines and beats only)
    if (later && !this.closed && this.ui.lens) await this.review(missedRecords(this.def, this.store, path));
    this.ui.close();
    this.closed = true;
  }

  async review(missed) {
    this.box = null;   // (no box's no_escape: Esc leaves the review; what was said is kept)
    for (const { line, beats } of missed) {
      for (const l of [line, ...beats]) {
        if (this.closed) return;
        this.hooks.lineStart?.(l, this);
        const speaker = l.speaker === 'record' ? RECORD : this.hooks.speakerOf(l.speaker);
        this.said++;
        if (l.lens) this.store.set(recFlag(l.id));
        if (await this.ui.say(l, speaker) === CLOSED) return;
      }
    }
  }

  // Esc. It counts as having met them (met_before) and keeps the pages of the box being said, as the goodbye would
  // (the author, 2026-11-12: "hitting escape also triggers the heard; it helps when I'm testing").
  // Esc from the player. A box marked `no_escape: true` cannot be left this way: its lines must be heard out (the
  // ecologist's first lines and her call from the paddy, the author, 2026-11-16: Esc there counted as having met her
  // and started her walk without them). Returns false when Esc was refused.
  escape() {
    // no_escape: true, or a flag condition as a line's `if:` (e.g. `not met_before`: only until they have been met)
    const ne = this.box?.no_escape;
    if (!this.closed && ne && (ne === true || test(ne, this.owner, this.store))) return false;
    this.close();
    return true;
  }

  close() {
    if (!this.closed && this.said > 0) {
      this.store.set(qualify('met_before', this.owner));
      this.flushPages();
    }
    this.closed = true;
    this.ui.cancel();
  }
}
