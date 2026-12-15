// "Whose land?" 邊個嘅地？ A small matching page in the notebook (the author, 2026-11-27, after the presentation: "can a
// small puzzle be included for interactivity?"). Four papers, four holders: the player pastes each paper beside the one
// who holds it. Its words, sources and tiers: story/puzzles/pz-tenure.yaml (nothing about the content is decided here).
// Its look: game/src/puzzle.css (slips of paper pasted into the exercise book, ui_style.yaml notebook).
//
// How it plays: one holder and one paper are always chosen (up / down, left / right; or the mouse: pick a paper up, put
// it on a holder, either by two clicks or by dragging). Enter pastes. A wrong try costs nothing and says so in pencil;
// after hint_after misses the chosen holder's hint shows. A right one is pasted in, with one sentence and its source
// under it. All four pasted: the puzzle's flag is set, what the new town did with each holding is written in, and the
// notebook gets a page. With the evidence lens on (L) every card shows its rows, their dates, its tier and its check.
//
// The page is a tab of the notebook (Notebook opts.tabs), so the game is held while it is open as for any notebook
// page. Present era only: the page names 1905 to 2024 together (CLAUDE.md s. 3, the 1982 scenes are strict).
// Sounds, by name, harmless if the game has none of them yet: puzzle_pick, puzzle_place, puzzle_right, puzzle_wrong,
// puzzle_solved. Wording of this file's comments and of the yaml: Claude's (note_by: claude).
import { loadYaml } from './style.js';
import { test } from './flags.js';

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);
const TIERS = ['sourced', 'rule-based', 'inferred', 'analogue', 'dramatised', 'counterfactual'];

export class Puzzle {
  // opts: { store, sound, owner (the scene id, for short flag names), lens: () => bool, toast: (html) => void }
  static async load(url, opts) {
    const data = await loadYaml(url);
    return new Puzzle(data, opts);
  }

  constructor(data, opts) {
    Object.assign(this, opts);
    this.data = data;
    this.P = data.puzzle;
    this.people = data.people || [];
    this.slips = data.holdings || [];
    this.T = this.P.text || {};
    this.problems = Puzzle.check(data);
    this.selP = 0; this.selS = 0;     // the chosen holder and paper (indices into the ones still open)
    this.armed = null;                // 'slip' | 'person': the mouse's first click of a pair
    this.misses = 0; this.missBy = {};
    this.last = null;                 // { kind: 'right' | 'wrong', person, slip }: what the last try did, for its little motion
    this.el = null; this.nb = null;
    this._scroll = 0;
  }

  // the yaml's own check (the game's script check reads this through problems.warn / error)
  static check(d) {
    const out = [];
    const P = d.puzzle || {};
    if (!/^game\.[a-z][a-z0-9_]*$/.test(P.flag || '')) out.push('puzzle.flag must be a game.* flag');
    const ids = new Set((d.holdings || []).map((h) => h.id));
    const cites = d.cites || {};
    const sl = (where, list) => {
      if (!Array.isArray(list)) { out.push(`${where}: needs "sl" ([] if it states no fact)`); return; }
      for (const x of list) {
        if (!/^SL-[A-Z]+-\d{3}$/.test(x)) out.push(`${where}: "${x}" is not an SL-id`);
        else if (!cites[x]) out.push(`${where}: ${x} has no entry under cites:`);
      }
    };
    const tier = (where, t) => { if (!TIERS.includes(t)) out.push(`${where}: tier "${t}"`); };
    const held = new Set();
    for (const p of d.people || []) {
      const w = `people ${p.id}`;
      if (!ids.has(p.holds)) out.push(`${w}: holds "${p.holds}" is not a holding`);
      if (held.has(p.holds)) out.push(`${w}: "${p.holds}" is held twice`);
      held.add(p.holds);
      tier(w, p.tier); sl(w, p.sl);
      for (const k of ['hint', 'answer', 'outcome']) {
        if (!p[k]?.en || !p[k]?.zh) out.push(`${w} ${k}: needs en and zh`);
        sl(`${w} ${k}`, p[k]?.sl);
        if (k !== 'hint') tier(`${w} ${k}`, p[k]?.tier);
      }
      for (const c of p.clues || []) if (!/^dlg-[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/.test(c.line || '')) out.push(`${w}: a clue quotes a dialogue line by its id (line: dlg-...)`);
    }
    for (const h of d.holdings || []) { tier(`holdings ${h.id}`, h.tier); sl(`holdings ${h.id}`, h.sl); }
    if (d.footnote) { tier('footnote', d.footnote.tier); sl('footnote', d.footnote.sl); }
    const nb = d.notebook;
    if (nb && (!/^nb-[a-z0-9-]+$/.test(nb.id || '') || !nb.title || !nb.summary)) out.push('notebook: needs id (nb-...), title and summary');
    if (nb) sl('notebook', nb.sl);
    return out;
  }

  // ---- the notebook: this page as one of its tabs, and the ways in ----
  tab() { return { id: 'land', label: this.P.tab || this.P.title?.en || 'Puzzle', render: (el) => this.mount(el) }; }

  // after the notebook is made. ready: () => bool (the start card is gone); add: (page) => void (the game's own way of
  // adding a notebook page, with its sound and toast)
  attach(notebook, { ready, add } = {}) {
    this.nb = notebook; this.ready = ready || (() => true); this.addPage = add || ((pg) => notebook.add(pg));
    this.store.onChange(() => this.offer());
    // the flags may already hold when the page loads (a reload at Shek Tsai Leng): say so once the scene has started
    const t = setInterval(() => { if (this.offered || this.done) clearInterval(t); else if (this.isReady()) this.offer(); }, 3000);
    if (new URLSearchParams(location.search).get('puzzle') === 'open') {   // ?puzzle=open: the page up as soon as the scene starts (reviews)
      const o = setInterval(() => { if (this.isReady()) { clearInterval(o); this.open(); } }, 500);
    }
  }
  // the page hands these in as closures over variables it declares further down: asked too early they throw, which here
  // only means "not yet"
  isReady() { try { return !!this.ready?.(); } catch (e) { return false; } }
  lensOn() { try { return !!this.lens?.(); } catch (e) { return false; } }
  get tabIndex() { return this.nb ? this.nb.tabs.findIndex((t) => t.id === 'land') : -1; }
  get showing() { return !!this.nb && !this.nb.el.hidden && this.nb.tab === this.tabIndex; }
  get done() { return this.store.has(this.P.flag); }
  get offered() { return !!this.P.offered_flag && this.store.has(this.P.offered_flag); }
  // N goes straight to this page: the first time after the toast that says "Press N" (the notebook opens on its first
  // page otherwise, three page turns away), and always for a player with no notebook item (a scene opened directly)
  get wantsN() { return this.offered && (this.nudged || !this.nb?.has); }

  // opens the notebook at this page. Without the notebook item (a scene opened directly) the sheet opens all the same,
  // as a loose sheet: the notebook's own open() would refuse
  open() {
    const i = this.tabIndex;
    if (i < 0) return false;
    if (!this.nb.open(i)) { this.nb.render(); this.nb.el.hidden = false; this.nb.showTab(i); }
    return true;
  }
  // one toast that the page is there, once the player has met the present's side of the question (puzzle.offer_when)
  offer() {
    if (!this.P.offered_flag || this.offered || this.done || !this.isReady()) return;
    if (!test(this.P.offer_when, this.owner, this.store)) return;
    this.store.set(this.P.offered_flag);
    this.nudged = true;
    this.toast?.(`A loose sheet in your notebook: <b>${esc(this.P.title.en)}</b> Press N.`);
  }

  // ---- state ----
  mFlag(p) { return `${this.P.flag.replace(/_done$/, '')}_m_${p.id}`; }
  isMatched(p) { return this.store.has(this.mFlag(p)) || this.done; }
  openPeople() { return this.people.filter((p) => !this.isMatched(p)); }
  openSlips() { const gone = new Set(this.people.filter((p) => this.isMatched(p)).map((p) => p.holds)); return this.slips.filter((s) => !gone.has(s.id)); }
  play(name) { try { this.sound?.play?.(name); } catch (e) { /* a missing sound is harmless */ } }
  later(name, ms = 160) { setTimeout(() => this.play(name), ms); }   // the answer's sound a beat after the paper is put down (puzzle_place)
  state() {
    return { showing: this.showing, done: this.done, offered: this.offered, misses: this.misses,
      matched: this.people.filter((p) => this.isMatched(p)).map((p) => p.id),
      person: this.openPeople()[this.selP]?.id || null, paper: this.openSlips()[this.selS]?.id || null,
      hint: !!this.el?.querySelector('.pz-hint'), lens: this.lensOn(), problems: this.problems };
  }

  // one try: this paper on this holder
  tryPair(personId, slipId) {
    const p = this.people.find((x) => x.id === personId), s = this.slips.find((x) => x.id === slipId);
    if (!p || !s || this.isMatched(p) || !this.openSlips().includes(s)) return null;
    this.armed = null;
    this.play('puzzle_place');
    if (p.holds === s.id) {
      this.store.set(this.mFlag(p));
      this.last = { kind: 'right', person: p.id, slip: s.id };
      this.selP = Math.min(this.selP, Math.max(0, this.openPeople().length - 1));
      this.selS = Math.min(this.selS, Math.max(0, this.openSlips().length - 1));
      const all = this.people.every((x) => this.store.has(this.mFlag(x)));
      if (all) this.finish(); else this.later('puzzle_right');
    } else {
      this.misses++; this.missBy[p.id] = (this.missBy[p.id] || 0) + 1;
      this.last = { kind: 'wrong', person: p.id, slip: s.id };
      this.later('puzzle_wrong');
    }
    this.refresh();
    return this.last.kind;
  }
  finish() {
    this.store.set(this.P.flag);
    this.last = { ...this.last, solved: true };
    this.later('puzzle_solved');
    const n = this.data.notebook;
    if (n) this.addPage({ id: n.id, title: n.title, summary: n.summary, summary_zh: n.summary_zh, sl: n.sl || [], tier: n.tier, src_note: n.src_note, note_by: n.note_by });
  }

  // keys while the page is up: true if used. Q / E (the notebook's page turn), N and Esc are left to the notebook; once
  // all four are pasted the arrows are the notebook's again
  handleKey(k, e) {
    if (!this.showing) return false;
    if (this.done) {   // all pasted: up / down read down the page; left / right are the notebook's again
      const sc = this.el?.querySelector('.pz-scroll'), d = { ArrowUp: -90, ArrowDown: 90, PageUp: -400, PageDown: 400, ' ': 400 }[k];
      if (sc && d) { sc.scrollTop += d; return true; }
      return false;
    }
    const P = this.openPeople(), S = this.openSlips();
    if (!P.length || !S.length) return false;
    if (k === 'ArrowUp' || k === 'ArrowDown') { this.selP = (this.selP + (k === 'ArrowUp' ? P.length - 1 : 1)) % P.length; this.armed = null; this.last = null; this.refresh(true); return true; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { this.selS = (this.selS + (k === 'ArrowLeft' ? S.length - 1 : 1)) % S.length; this.armed = null; this.last = null; this.play('puzzle_pick'); this.refresh(); return true; }
    if (/^[1-9]$/.test(k) && +k <= S.length) { this.selS = +k - 1; this.armed = null; this.last = null; this.play('puzzle_pick'); this.refresh(); return true; }
    if (k === 'Enter' || k === ' ') { e?.preventDefault?.(); if (!e?.repeat) this.tryPair(P[this.selP].id, S[this.selS].id); return true; }   // (preventDefault: Enter must not also click a focused paper)
    return false;
  }

  // ---- drawing ----
  refresh(follow) { if (this.el) this.mount(this.el, follow); }

  mount(el, follow) {
    const first = this.el !== el || !el.firstChild;
    const sc0 = el.querySelector('.pz-scroll');
    if (sc0) this._scroll = sc0.scrollTop;
    this.el = el; this.nudged = false;
    const lens = this.lensOn();
    const P = this.openPeople(), S = this.openSlips();
    this.selP = Math.min(this.selP, Math.max(0, P.length - 1));
    this.selS = Math.min(this.selS, Math.max(0, S.length - 1));
    const nDone = this.people.length - P.length;
    const T = this.T, L = this.last, fresh = !!L && !L.kept;   // fresh: the last try's motion plays once; its words stay until the next move
    const two = (o, cls = '') => `<span class="pz-two ${cls}"><span lang="zh-Hant">${esc(o?.zh)}</span><span>${esc(o?.en)}</span></span>`;

    const person = (p) => {
      const done = this.isMatched(p), on = !done && P[this.selP] === p;
      const met = p.met === undefined ? null : test(p.met, this.owner, this.store);
      const clue = (p.clues || []).find((c) => test(c.if, this.owner, this.store));
      const slip = done ? this.slips.find((s) => s.id === p.holds) : null;
      const miss = L?.kind === 'wrong' && L.person === p.id;
      const hint = on && this.misses >= (this.P.hint_after ?? 2);
      const cls = ['pz-person', done && 'is-done', on && 'is-on', miss && 'is-miss', fresh && L.kind === 'right' && L.person === p.id && 'is-new', on && this.armed === 'person' && 'is-armed'].filter(Boolean).join(' ');
      return `<li class="${cls}" data-person="${esc(p.id)}"${done ? '' : ' tabindex="-1"'}>
        <div class="pz-who">
          <b>${esc(p.name.en)}</b><span class="pz-name-zh" lang="zh-Hant">${esc(p.name.zh)}</span>
          <small>${esc(p.where?.en)}${met === false ? ` <i>(${esc(T.not_met?.en || 'Not met yet')})</i>` : ''}</small>
          ${clue && !done ? `<q class="pz-clue"><span lang="zh-Hant">${esc(clue.zh)}</span><span>${esc(clue.en)}</span><cite>${esc(T.heard?.en || 'You heard')}: ${esc(clue.from?.en)}${lens ? `. ${esc(clue.line)}${clue.part ? ', in part' : ''}.` : ''}</cite></q>` : ''}
          ${lens && !done ? this.lensOf({ tier: p.tier, sl: p.sl, what: p.tier === 'dramatised' ? 'A composite person; the match is about the kind of holding.' : '' }) : ''}
        </div>
        <div class="pz-slot">${slip ? this.slipHtml(slip, { pasted: true }) : `<span class="pz-empty">${esc(T.empty_slot?.en || 'Which paper?')}</span>`}</div>
        ${miss ? `<p class="pz-miss"><span lang="zh-Hant">${esc(T.wrong?.zh)}</span> ${esc(T.wrong?.en || 'Not this one.')}</p>` : ''}
        ${hint ? `<p class="pz-hint"><em>${esc(T.hint?.en || 'Hint')}</em> <span lang="zh-Hant">${esc(p.hint.zh)}</span> ${esc(p.hint.en)}${lens ? this.lensOf({ tier: 'sourced', sl: p.hint.sl }) : ''}</p>` : ''}
        ${done ? `<div class="pz-ans">${two(p.answer)}${lens ? this.lensOf({ ...p.answer, person: p }) : `<span class="pz-src">${p.answer.tier === 'inferred' ? 'Inferred. ' : ''}Source: ${esc((p.answer.sl || []).join(', '))}.</span>`}</div>` : ''}
      </li>`;
    };

    const outcome = () => `<section class="pz-row pz-out${fresh && L.solved ? ' is-new' : ''}">
        <h3>${esc(T.outcome?.en || 'When the new town came')}<span lang="zh-Hant">${esc(T.outcome?.zh)}</span></h3>
        <div class="pz-out-body"><ol class="pz-outs">${this.people.map((p, i) => `<li style="--i:${i}"><b>${esc(p.name.en)}</b>${two(p.outcome)}${lens ? this.lensOf(p.outcome) : `<span class="pz-src">${p.outcome.tier === 'inferred' ? 'Inferred. ' : ''}Source: ${esc((p.outcome.sl || []).join(', '))}.</span>`}</li>`).join('')}</ol>
        ${this.data.footnote ? `<p class="pz-foot-note" style="--i:${this.people.length}">${two(this.data.footnote)}${lens ? this.lensOf(this.data.footnote) : `<span class="pz-src">Source: ${esc((this.data.footnote.sl || []).join(', '))}.</span>`}</p>` : ''}
        <p class="pz-kept" style="--i:${this.people.length + 1}">${esc(T.done?.en)} ${esc(T.kept?.en)} <span lang="zh-Hant">${esc(T.done?.zh)}${esc(T.kept?.zh)}</span></p></div>
      </section>`;

    el.innerHTML = `<div class="pz${lens ? ' pz-lens-on' : ''}${this.done ? ' pz-done' : ''}">
      <div class="pz-head"><h2>${esc(this.P.title.en)}</h2><span class="pz-zh" lang="zh-Hant">${esc(this.P.title.zh)}</span>
        <p class="pz-count">${nDone} of ${this.people.length} pasted in</p></div>
      <div class="pz-scroll"><div class="pz-lines">
        <section class="pz-row"><h3></h3><p class="pz-intro"><span lang="zh-Hant">${esc(this.P.intro.zh)}</span> ${esc(this.P.intro.en)}</p></section>
        <section class="pz-row"><h3>${esc(T.people?.en || 'Holders')}<span lang="zh-Hant">${esc(T.people?.zh)}</span></h3><ol class="pz-people">${this.people.map(person).join('')}</ol></section>
        ${this.done ? outcome() : ''}
        ${lens ? `<section class="pz-row"><h3></h3><p class="pz-lensline"><span lang="zh-Hant">${esc(T.lens_on?.zh)}</span> ${esc(T.lens_on?.en)} The papers' looks are drawn, not evidence. Set in the present; wording and Cantonese: Claude's, ${esc(this.P.verification || 'unchecked')}.</p></section>` : ''}
      </div></div>
      ${this.done ? '' : `<div class="pz-tray"><h3>${esc(T.papers?.en || 'Papers')}<span lang="zh-Hant">${esc(T.papers?.zh)}</span></h3>
        <div class="pz-slips">${S.map((s, i) => this.slipHtml(s, { on: i === this.selS, n: i + 1, held: i === this.selS && this.armed === 'slip', shake: fresh && L.kind === 'wrong' && L.slip === s.id })).join('')}</div>
        ${S[this.selS] ? `<h3></h3><p class="pz-read pz-read-${esc(S[this.selS].look || 'plain')}"><span lang="zh-Hant">${esc(S[this.selS].says.zh)}</span><span>${esc(S[this.selS].says.en)}</span>${lens ? this.lensOf(S[this.selS]) : ''}</p>` : ''}</div>
      <p class="pz-keys"><span lang="zh-Hant">${esc(T.keys?.zh)}</span> ${esc(T.keys?.en)} ${esc(T.mouse?.en)} <kbd>L</kbd> evidence lens.</p>`}
    </div>`;

    // the mouse: a paper, then a holder (or the other way round), or a paper dragged onto a holder
    el.querySelectorAll('.pz-tray .pz-slip').forEach((b) => {
      const id = b.dataset.slip;
      b.onclick = () => {
        const S2 = this.openSlips(), P2 = this.openPeople();
        this.selS = S2.findIndex((s) => s.id === id); this.last = null;
        if (this.armed === 'person') { this.tryPair(P2[this.selP].id, id); return; }
        this.armed = 'slip'; this.play('puzzle_pick'); this.refresh();
      };
      b.onmouseenter = () => { const i = this.openSlips().findIndex((s) => s.id === id); if (i >= 0 && i !== this.selS && !this.armed) { this.selS = i; this.last = null; this.refresh(); } };   // read a paper by pointing at it
      b.ondragstart = (ev) => { ev.dataTransfer.setData('text/plain', id); ev.dataTransfer.effectAllowed = 'move'; this.play('puzzle_pick'); };
    });
    el.querySelectorAll('.pz-person:not(.is-done)').forEach((li) => {
      const id = li.dataset.person;
      li.onclick = () => {
        const P2 = this.openPeople(), S2 = this.openSlips();
        this.selP = P2.findIndex((p) => p.id === id); this.last = null;
        if (this.armed === 'slip') { this.tryPair(id, S2[this.selS].id); return; }
        this.armed = 'person'; this.refresh();
      };
      li.ondragover = (ev) => { ev.preventDefault(); li.classList.add('is-over'); };
      li.ondragleave = () => li.classList.remove('is-over');
      li.ondrop = (ev) => { ev.preventDefault(); const s = ev.dataTransfer.getData('text/plain'); this.selP = this.openPeople().findIndex((p) => p.id === id); this.tryPair(id, s); };
    });

    // keep the place on the page; go to what changed (the newly pasted holder, the outcome, or the holder now chosen)
    const sc = el.querySelector('.pz-scroll');
    if (sc) {
      sc.scrollTop = first ? 0 : this._scroll;
      // (the last one pasted goes to the top of the page, so its sentence is read first and the outcome shows under it)
      const to = fresh && L.kind === 'right' ? el.querySelector('.pz-person.is-new') : follow ? el.querySelector('.pz-person.is-on') : null;
      if (to) { const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches; to.scrollIntoView({ block: fresh && L.solved ? 'start' : 'nearest', behavior: smooth && !first ? 'smooth' : 'auto' }); }
    }
    if (fresh) this.last = { ...L, kept: true };
  }

  slipHtml(s, { on, n, pasted, held, shake } = {}) {
    const cls = ['pz-slip', `pz-look-${s.look || 'plain'}`, on && 'is-on', held && 'is-held', pasted && 'is-pasted', shake && 'is-shake'].filter(Boolean).join(' ');
    const body = `<span class="pz-year">${esc(s.year)}</span><b>${esc(s.title.en)}</b><span class="pz-title-zh" lang="zh-Hant">${esc(s.title.zh)}</span>`;
    return pasted ? `<div class="${cls}" data-slip="${esc(s.id)}">${body}</div>`
      : `<button type="button" class="${cls}" data-slip="${esc(s.id)}" draggable="true" aria-pressed="${on ? 'true' : 'false'}">${n ? `<kbd>${n}</kbd>` : ''}${body}</button>`;
  }

  // what the evidence lens shows for one card: its tier and check, then each row with its source and the date it
  // refers to, in sentences (as the notebook's source lines, 2026-11-17: no "A · B" strings)
  lensOf(o) {
    const cites = this.data.cites || {};
    const rows = (o.sl || []).map((id) => { const c = cites[id] || {}; return `<span class="pz-lens-row"><b>${esc(id)}</b> ${esc(c.src || 'source not listed')}. Refers to ${esc(String(c.date || 'no date').replace(/\.$/, ''))}. Confidence ${esc(c.confidence || 'not given')}.</span>`; }).join('');
    return `<span class="pz-lens"><span class="pz-lens-tier">${esc(cap(o.tier || 'tier not set'))}. Check: ${esc(this.P.verification || 'unchecked')}.${(o.sl || []).length ? '' : ' No source row: no factual claim.'}${o.what ? ` ${esc(o.what)}` : ''}</span>${rows}${o.lens_note ? `<span class="pz-lens-note">${esc(o.lens_note)}</span>` : ''}</span>`;
  }
}
