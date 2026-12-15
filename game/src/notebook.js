// The notebook (like Ocarina of Time's Quest Status screen): one page per topic heard, each with
// its source (SL-ids) and tier; who is left to meet; what the way on needs.
// Pages and flags live in the Store (flags.js). The player gets it with the give_notebook event.
// Since the guide pass (2026-11-27, the author: "the notebook should be more helpful for what to do ... a mission list"):
// it opens on "To do" (the next step large and plain, this place's checklist, the other places with their counts), from
// story/missions.yaml through game/src/missions.js; Learned and People are the second page, "Notes".
import { escG } from './missions.js?v=20261128a';

// a page's source line, in sentences (2026-11-17: no "A · B" strings): "Dramatised. No source row: no factual claim."
import { slLabel } from './textbox.js?v=20261130u';

const cap = (t) => t ? t[0].toUpperCase() + t.slice(1) : t;
// the sources in words (story/sl_sources.json, 2026-11-28, the author: "find sources for the raw sl ids"): distinct names,
// three at most, the ids kept on the line's hover (render)
const NAMES = (sl) => {
  const n = [...new Set(sl.map(slLabel))];
  return `Source${n.length > 1 ? 's' : ''}: ${n.slice(0, 3).join('; ')}${n.length > 3 ? `; and ${n.length - 3} more` : ''}`;
};
const SRC = (pg) => {
  // src_note: where the page's text comes from, for a page that is no one's words (a caption card's own text, 2026-11-25)
  if (pg.src_note) return `${cap(pg.tier || 'inferred')}. ${pg.sl?.length ? NAMES(pg.sl) : 'No source row'}. ${pg.src_note}`;
  if (pg.voice === 'author') return `The author's reflection, not ${pg.fromName ? `the ${pg.fromName.toLowerCase()}'s` : 'a character\'s'} words. ${cap(pg.tier || 'inferred')}.`;
  const sl = pg.sl?.length ? NAMES(pg.sl) : 'No source row: no factual claim';
  return `${cap(pg.tier || 'tier not set')}. ${sl}.${pg.fromName ? ` Told by the ${pg.fromName.toLowerCase()}.` : ''}`;
};

export class Notebook {
  // opts: { store, sound, cast: [{id, name, metFlag}], hint: () => string, title, onNewGame: () => void, records: () => {found, total},
  //         tabs: [{ id, label, wide, render(el) }], missions (game/src/missions.js; none: no "To do" page),
  //         next: () => the line on screen ({ id: a mission's }), so the page names the same step }
  // tabs (2026-11-16, the key map): more pages after the notebook's own, behind a tab bar (Q / E or the arrow keys, or
  // a click); "wide" grows the sheet for that page. With no tabs the notebook is as it was.
  constructor(parent, opts) {
    Object.assign(this, opts);
    this.tabs = [...(opts.missions ? [{ id: 'todo', label: opts.missions.text('todo').en || 'To do' }] : []),
      { id: 'notes', label: opts.missions ? 'Notes' : 'Notebook' }, ...(opts.tabs || [])];
    this.tab = 0;
    const el = document.createElement('div');
    el.className = 'nb';
    el.hidden = true;
    const bar = this.tabs.length > 1
      ? `<div class="nb-tabs"><span class="nb-sw" data-go="-1"><kbd>Q</kbd><kbd>←</kbd></span>${this.tabs.map((t, i) => `<span class="nb-tab" data-tab="${i}">${t.label}</span>`).join('')}<span class="nb-sw" data-go="1"><kbd>→</kbd><kbd>E</kbd></span></div>`
      : '';
    el.innerHTML = `<div class="nb-sheet" role="dialog" aria-label="Notebook">${bar}`
      + this.tabs.map((t, i) => `<div class="nb-pane nb-pane-${t.id}" data-tab="${i}"${i ? ' hidden' : ''}></div>`).join('')
      + `<div class="nb-keys">${bar ? '<kbd>Q</kbd> <kbd>E</kbd> turn the page. ' : ''}<kbd>N</kbd> or <kbd>Esc</kbd> closes.</div></div>`;
    // the exercise book's colours and fonts (ui_style.yaml notebook, 2026-11-17) as --nb-* on the notebook
    for (const [k, v] of Object.entries(opts.paper || {})) {
      if (k === 'fonts') continue;
      el.style.setProperty('--nb-' + k.replace(/_/g, '-'), k.startsWith('font_') ? (opts.paper.fonts?.[v] || v) : v);
    }
    el.addEventListener('click', (e) => { if (e.target === el) this.close(); });
    el.querySelectorAll('.nb-tab').forEach(t => { t.onclick = () => this.showTab(+t.dataset.tab); });
    el.querySelectorAll('.nb-sw').forEach(t => { t.onclick = () => this.showTab(this.tab + +t.dataset.go); });
    parent.appendChild(el);
    this.el = el;
    this.store?.onChange?.(() => { if (this.isOpen && this.missions) this.renderTodo(); });   // a step done while the book is open
  }

  get has() { return this.store.has('game.has_notebook'); }
  get isOpen() { return !this.el.hidden; }

  open(tab = 0) {
    if (!this.has) return false;
    this.render();
    this.el.hidden = false;
    this.showTab(tab);
    this.sound?.play('notebook_open');
    return true;
  }
  close() { this.el.hidden = true; }
  toggle() { return this.isOpen ? (this.close(), true) : this.open(); }

  showTab(i) {
    const n = this.tabs.length;
    this.tab = ((i % n) + n) % n;
    const t = this.tabs[this.tab];
    this.el.querySelector('.nb-sheet').classList.toggle('nb-wide', !!t.wide);
    this.el.querySelectorAll('.nb-tab').forEach(b => b.classList.toggle('on', +b.dataset.tab === this.tab));
    this.el.querySelectorAll('.nb-pane').forEach(p => { p.hidden = +p.dataset.tab !== this.tab; });
    if (t.render) t.render(this.el.querySelector(`.nb-pane[data-tab="${this.tab}"]`));
    this.more();
  }
  // "more below" at the foot of a page longer than the sheet (guide pass, 2026-11-27: the To do list runs on past it), and
  // the page moved by the keys (up / down, Page Up / Page Down) as well as by the wheel
  pane() { const t = this.tabs[this.tab]; return t.id === 'todo' || t.id === 'notes' ? this.el.querySelector(`.nb-pane-${t.id}`) : null; }
  more() {
    const p = this.pane();
    this.el.querySelector('.nb-sheet').classList.toggle('nb-more', !!p && p.scrollHeight - p.scrollTop - p.clientHeight > 12);
    if (p && !p._more) { p._more = true; p.addEventListener('scroll', () => this.more(), { passive: true }); }
  }
  // keys while open: true if used (Q / E / arrow keys switch the tabs)
  handleKey(k) {
    const p = this.pane(), step = { ArrowDown: 90, ArrowUp: -90, PageDown: 360, PageUp: -360 }[k];
    if (p && step) { p.scrollTop += step; return true; }
    if (this.tabs.length < 2) return false;
    if (k === 'q' || k === 'Q' || k === 'ArrowLeft') { this.showTab(this.tab - 1); return true; }
    if (k === 'e' || k === 'E' || k === 'ArrowRight') { this.showTab(this.tab + 1); return true; }
    return false;
  }

  // ---- "To do" (guide pass, 2026-11-27): the next step, this place's lists, the other places folded with their counts.
  // Every word comes from story/missions.yaml (a game aid, note_by: claude); an optional thing not found yet shows its
  // hint, not the task
  renderTodo() {
    const s = this.el.querySelector('.nb-pane-todo'), M = this.missions;
    if (!s || !M) return;
    const T = (k) => M.text(k), here = M.view(), open = new Set([...s.querySelectorAll('details[open]')].map((d) => d.dataset.place));
    // the step named large: the one the line on screen and the map's pin show (opts.next: where the steps may be done in
    // any order the scene points to the nearest), else the first open step of the way on
    const shown = M.stateOf(this.next?.()?.id), now = shown && shown.open && shown.place === here?.id ? shown : M.current();
    const n = (c) => `<span class="nb-n">${c.n} of ${c.of}</span>`;
    const item = (x, full) => {
      // what the line says: the task once it is known (or done); else its hint; a thing that waits or was missed, in pencil
      const hintOnly = !x.done && x.hint && (!x.known || x.waiting);
      const cls = x.done ? 'done' : x.passed || x.closed ? 'gone' : x.waiting ? (hintOnly ? 'later hint' : 'later') : now && x.id === now.id ? 'now' : hintOnly ? 'hint' : '';
      const what = hintOnly ? escG(x.hint.en) : escG(x.en);
      const zh = hintOnly ? x.hint.zh : x.zh;
      const tail = x.closed ? ` <span class="nb-late">(${escG(T('closed').en)})</span>` : '';
      const how = full && !x.done && !hintOnly && !x.closed && x.how?.en ? `<span class="nb-howl">${escG(x.how.en)}</span>` : '';
      return `<li class="${cls}"><span class="nb-what">${what}${tail}${x.count && !hintOnly && !x.closed ? ' ' + n(x.count) : ''}</span>`
        + (full && zh ? `<span class="nb-whatzh" lang="zh-Hant">${escG(zh)}</span>` : '') + how
        + `<span class="nb-vh">${x.done ? ' (done)' : ' (not done yet)'}</span></li>`;
    };
    const lists = (v, full) => `<ul class="nb-todo">${v.way.map((x) => item(x, false)).join('')}</ul>`
      + (v.also.length ? `<p class="nb-also">${escG(T('also').en)} <span class="nb-n">${v.optionalDone} of ${v.optionalTotal}</span></p><ul class="nb-todo nb-opt">${v.also.map((x) => item(x, full)).join('')}</ul>` : '');
    const tally = (v) => `${v.done} of ${v.total}` + (v.optionalTotal ? ` · ${escG(T('also').en.toLowerCase())} ${v.optionalDone} of ${v.optionalTotal}` : '');
    let html = `<div class="nb-head"><h2>${escG(T('todo').en)}</h2><span class="nb-zh" lang="zh-Hant">${escG(T('todo').zh || '')}</span><p class="nb-sub"></p></div><div class="nb-lines">`;
    if (here) {
      const done = T('nothing_next');
      html += `<section class="nb-row nb-next"><h3>${escG(T('next').en)}</h3><div>`
        + (now ? `<p class="nb-now">${escG(now.en)}</p>${now.zh ? `<p class="nb-nowzh" lang="zh-Hant">${escG(now.zh)}</p>` : ''}${now.how?.en ? `<p class="nb-how">${escG(now.how.en)}</p>` : ''}`
          : `<p class="nb-now nb-rest">${escG(done.en)}</p>${done.zh ? `<p class="nb-nowzh" lang="zh-Hant">${escG(done.zh)}</p>` : ''}`)
        + '</div></section>'
        + `<section class="nb-row"><h3>${escG(T('way_on').en)}<small>${here.done} of ${here.total}</small></h3><ul class="nb-todo">${here.way.map((x) => item(x, false)).join('')}</ul></section>`
        + (here.also.length ? `<section class="nb-row"><h3>${escG(T('also').en)}<small>${here.optionalDone} of ${here.optionalTotal}</small></h3><ul class="nb-todo nb-opt">${here.also.map((x) => item(x, true)).join('')}</ul></section>` : '');
    }
    const others = M.views().filter((v) => !v.here);
    if (others.length) {
      html += `<section class="nb-row"><h3>${escG(T(here ? 'elsewhere' : 'todo').en)}</h3><div class="nb-places">`
        + others.map((v) => `<details data-place="${escG(v.id)}"${open.has(v.id) ? ' open' : ''}><summary><span class="nb-pl">${escG(v.title.en)}${v.when.en ? `, ${escG(v.when.en)}` : ''}</span>`
          + `<span class="nb-n">${tally(v)}${!v.before && !v.done && !v.optionalDone ? ` · ${escG(T('not_here_yet').en)}` : ''}</span></summary>${lists(v, false)}</details>`).join('')
        + '</div></section>';
    }
    const tip = M.guide.key ? `<section class="nb-row"><h3></h3><p class="nb-tipline">While you play, the line "${escG(T('next').en)}" and the gold pin on the map show the same step. <kbd>${escG(String(M.guide.key).toUpperCase())}</kbd> hides them, or shows them again.</p></section>` : '';
    s.innerHTML = html + tip + '</div>';
    s.querySelector('.nb-sub').textContent = here ? `${here.title.en}${here.when.en ? `, ${here.when.en}` : ''}` : (this.title || '');
    if (this.isOpen) this.more();
    s.querySelectorAll('details').forEach((d) => d.addEventListener('toggle', () => this.more()));
  }

  render() {
    this.renderTodo();
    const s = this.el.querySelector('.nb-pane-notes');
    const pages = this.store.pages;
    const nameOf = (id) => this.cast.find(c => c.id === id)?.name?.en || id;
    // an exercise book (2026-11-17): the section names in the margin, every line on a rule
    s.innerHTML = `
      <div class="nb-head"><h2>Notebook</h2><span class="nb-zh" lang="zh-Hant">筆記簿</span><p class="nb-sub"></p></div>
      <div class="nb-lines">
        <section class="nb-row"><h3>Learned</h3><div class="nb-pages"></div></section>
        <section class="nb-row"><h3>People</h3><ul class="nb-meet"></ul></section>
        <section class="nb-row nb-rec-row" hidden><h3>Records</h3><p class="nb-rec"></p></section>
        ${this.missions ? '' : '<section class="nb-row"><h3>Next</h3><p class="nb-hint"></p></section>'}
        <section class="nb-row"><h3></h3><div class="nb-game"><button type="button" class="nb-btn nb-new">Start a new game</button></div></section>
      </div>`;
    s.querySelector('.nb-sub').textContent = this.title || '';
    const list = s.querySelector('.nb-pages');
    if (!pages.length) list.innerHTML = '<p class="nb-empty">Nothing yet. Talk to people.</p>';
    for (const pg of pages) {
      const d = document.createElement('div');
      d.className = 'nb-page';
      d.innerHTML = '<b></b><p class="nb-zhp" lang="zh-Hant" hidden></p><p></p><span class="nb-src"></span>';
      if (pg.summary_zh) { const z = d.querySelector('.nb-zhp'); z.textContent = pg.summary_zh; z.hidden = false; }   // Cantonese first (2026-11-25)
      d.querySelector('b').textContent = (pg.title_present && this.store.has('game.present')) ? pg.title_present : pg.title;   // re-titled after the jump
      d.querySelector('p:not(.nb-zhp)').textContent = (pg.summary_present && this.store.has('game.present')) ? pg.summary_present : pg.summary;
      d.querySelector('.nb-src').textContent = SRC({ ...pg, fromName: nameOf(pg.from) });
      if (pg.sl?.length) d.querySelector('.nb-src').title = pg.sl.join(', ');   // the ids, for the author and crits
      list.appendChild(d);
    }
    const meet = s.querySelector('.nb-meet');
    for (const c of this.cast) {
      const li = document.createElement('li');
      const met = this.store.has(c.metFlag);
      li.className = met ? 'met' : '';
      li.textContent = c.name?.en || c.id;
      if (!met) { const v = document.createElement('span'); v.className = 'nb-vh'; v.textContent = ' (not met yet)'; li.appendChild(v); }   // said to screen readers; the empty box shows it
      meet.appendChild(li);
    }
    const hint = s.querySelector('.nb-hint'); if (hint) hint.textContent = this.hint?.() || '';   // (with missions: the "To do" page says it)
    // records found with the evidence lens (2026-11-28): opts.records() -> { found, total } for this place's people
    const rc = this.records?.();
    if (rc?.total) {
      s.querySelector('.nb-rec-row').hidden = false;
      s.querySelector('.nb-rec').innerHTML = `<b class="nb-rec-n">${rc.found} / ${rc.total}</b> found with the lens. `
        + (rc.found < rc.total ? 'Press <kbd>L</kbd>, then talk to people: where you see the eye, someone has more to tell.' : 'You have found them all here.');
    }
    // a new game (the author, 2026-11-15: a reload keeps progress, so a test run began with an old run's flags). Asks
    // once before anything is forgotten. (r38, 2026-12-10; note_by: claude) the same words as the headset's (xrnotebook.js
    // _newGameBlocks); Cancel puts the question away and changes nothing (the notebook stays open)
    const g = s.querySelector('.nb-game');
    g.querySelector('.nb-new').onclick = () => {
      g.innerHTML = '<p class="nb-ask">Start a new game from December 1982? Everything heard, found and done in this run will be forgotten.</p>'
        + '<button type="button" class="nb-btn nb-yes">Yes, start a new game</button> <button type="button" class="nb-btn nb-no">Cancel</button>';
      g.querySelector('.nb-yes').onclick = () => this.onNewGame?.();
      g.querySelector('.nb-no').onclick = () => this.render();
    };
  }

  add(page) {
    const added = this.store.addPage(page);
    if (this.isOpen) this.render();
    return added;
  }
}
