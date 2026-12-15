// The text box at the bottom of the screen: speaker's name on a tab, Cantonese line on top and
// English below, typed letter by letter with the speaker's blip; a bouncing arrow when the line is
// done; a choice menu with a cursor. Look comes from ui_style.yaml through ui.css.
import { CLOSED } from './dialogue.js';

// SL-id -> the source in words (story/sl_sources.json, written by tools/build_source_log.py from the source log, 2026-11-28),
// for the lens chips of a line with no src: of its own; a missing file leaves the ids
let SL_LABELS = {};
fetch(new URL('../../story/sl_sources.json', import.meta.url)).then(r => (r.ok ? r.json() : {})).then(d => { SL_LABELS = d || {}; }).catch(() => {});
export const slLabel = (id) => SL_LABELS[id] || id;
const h = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));   // chips are HTML

const PUNCT = new Set([...'.,?!;:…。，？！；：、']);
const esc = (s) => String(s ?? '');
const html = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Coloured words, as in Ocarina of Time: every place and name listed in story/glossary.yaml is coloured
// wherever it appears (places blue, names orange; the colours are in ui_style.yaml). Longest entry wins.
export class Glossary {
  constructor(g = {}) {
    const build = (lang) => {
      const items = [];
      for (const [kind, list] of [['place', g.places], ['name', g.names]]) {
        for (const e of list || []) if (e?.[lang]) items.push({ word: String(e[lang]), kind });
      }
      items.sort((a, b) => b.word.length - a.word.length);
      if (!items.length) return null;
      const alt = items.map(i => reEsc(i.word)).join('|');
      return { re: new RegExp(lang === 'en' ? `(?<![\\w])(${alt})(?![\\w])` : `(${alt})`, 'g'), kind: new Map(items.map(i => [i.word, i.kind])) };
    };
    this.en = build('en');
    this.zh = build('zh');
  }
  // one class per character (code point): 'place', 'name' or ''
  marks(text, lang) {
    const chars = Array.from(text), out = new Array(chars.length).fill('');
    const m = this[lang];
    if (!m) return out;
    const unit = [];                         // UTF-16 offset -> code point index
    let off = 0;
    chars.forEach((c, i) => { for (let k = 0; k < c.length; k++) unit[off + k] = i; off += c.length; });
    for (const hit of text.matchAll(m.re)) {
      const kind = m.kind.get(hit[1]);
      for (let u = hit.index; u < hit.index + hit[1].length; u++) out[unit[u]] = kind;
    }
    return out;
  }
  // HTML for chars[a, b), each coloured run in its own span
  static html(chars, marks, a = 0, b = chars.length) {
    let o = '', run = '', cur = null;
    const flush = () => { if (run) o += cur ? `<span class="tb-hl-${cur}">${html(run)}</span>` : html(run); run = ''; };
    for (let i = a; i < b; i++) { if (marks[i] !== cur) { flush(); cur = marks[i]; } run += chars[i]; }
    flush();
    return o;
  }
}

export class TextBox {
  // opts: { style (ui_style.yaml), sound (Sound), lens: bool }
  constructor(parent, opts) {
    this.style = opts.style;
    this.sound = opts.sound;
    this.lens = !!opts.lens;
    this.glossary = opts.glossary instanceof Glossary ? opts.glossary : new Glossary(opts.glossary);
    const el = document.createElement('div');
    el.className = 'tb';
    el.hidden = true;
    el.innerHTML = `
      <div class="tb-name"><span class="tb-eye" aria-hidden="true"></span><span class="tb-name-en"></span><span class="tb-name-zh"></span></div>
      <div class="tb-panel">
        <div class="tb-zh"><span class="tb-shown"></span><span class="tb-rest"></span></div>
        <div class="tb-en"><span class="tb-shown"></span><span class="tb-rest"></span></div>
        <div class="tb-src"></div>
        <div class="tb-choices" role="listbox"></div>
        <div class="tb-arrow" aria-hidden="true"></div>
      </div>
      <div class="tb-lens"></div>
      <figure class="tb-image" hidden><img alt=""><figcaption></figcaption></figure>`;
    parent.appendChild(el);
    this.el = el;
    // the old strip of ids, epoch, tier and SL-ids (12px) is for the author and crits only now: ?lensids (2026-11-28)
    try { if (new URLSearchParams(location.search).has('lensids')) el.classList.add('show-ids'); } catch { /* no location */ }
    this.$ = (s) => el.querySelector(s);
    this.pending = null;   // { kind: 'say'|'ask', resolve }
    this.state = 'idle';   // typing | done | choosing | idle
    this._raf = null;
    el.addEventListener('click', (e) => { e.stopPropagation(); this.handleClick(e); });
    // the picture enlarged (the author, 2026-11-18: "make the nature plate image larger when you click it ... the same
    // for my other plate images"): a click on it opens it over the whole screen; any click or key closes it, and the
    // line waits underneath (the click does not advance it)
    const zoom = document.createElement('div');
    zoom.className = 'tb-zoom'; zoom.hidden = true;
    zoom.innerHTML = '<figure><img alt=""><figcaption></figcaption></figure><div class="tb-zoom-hint">click or any key to close</div>';
    parent.appendChild(zoom);
    this.zoomEl = zoom;
    zoom.addEventListener('click', (e) => { e.stopPropagation(); this.unzoom(); });
    // every picture now opens at its full size at once, about 75 % of the screen (the author, 2026-11-25: "i dont like the
    // feature where you click to enlarge, that is an extra unnesecarry click ... enlarge to fill about 75% of screen"): no
    // click to enlarge; sized to fit 75 % of the view's width and height, above the text box
    const img0 = this.$('.tb-image img');
    img0.addEventListener('load', () => this._fitImage());
    addEventListener('resize', () => this._fitImage());
  }

  _fitImage() {
    const fig = this.$('.tb-image'), img = fig.querySelector('img');
    if (fig.hidden || this.el.hidden || !img.naturalWidth) return;
    const host = (this.el.parentElement || document.body).getBoundingClientRect(), box = this.el.getBoundingClientRect();
    const capH = fig.querySelector('figcaption').textContent ? 26 : 0;
    const maxW = Math.min(host.width * 0.75, host.width - 48);
    const maxH = Math.min(host.height * 0.75, box.top - host.top - 34 - 16 - 10 - capH);   // above the box: gap (clear of the name tab), padding, a top margin
    const k = Math.max(0.05, Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight));
    img.style.width = `${Math.round(img.naturalWidth * k)}px`;
    img.style.height = `${Math.round(img.naturalHeight * k)}px`;
  }

  get zoomed() { return !this.zoomEl.hidden; }
  zoomImage() {
    const img = this.$('.tb-image img');
    if (!img.getAttribute('src')) return;
    this.zoomEl.querySelector('img').src = img.src;
    this.zoomEl.querySelector('figcaption').textContent = this.$('.tb-image figcaption').textContent;
    this.zoomEl.hidden = false;
  }
  unzoom() { this.zoomEl.hidden = true; }

  get isOpen() { return !this.el.hidden; }
  open() { this.el.hidden = false; this._fitImage(); }
  close() {
    this._stopTyping();
    this._setImage(null);
    this.el.hidden = true;
    this.state = 'idle';
  }
  cancel() {   // Esc: end whatever is waiting (a line still typing, an advance, a choice)
    const p = this.pending, typing = this._resolveType;
    this.pending = null;
    this._resolveType = null;
    this.close();
    if (typing) typing();
    if (p) p.resolve(CLOSED);
  }
  setLens(on) { this.lens = on; this.el.classList.toggle('lens-on', on); }

  _setSpeaker(speaker) {
    const nameEl = this.$('.tb-name');
    if (!speaker || speaker.noTab) { nameEl.hidden = true; return; }   // noTab: character name_tab: false (the crowd)
    nameEl.hidden = false;
    this.$('.tb-name-en').textContent = esc(speaker.name?.en || speaker.id);
    this.$('.tb-name-zh').textContent = esc(speaker.name?.zh || '');
  }

  _lensText(line) {
    if (!line) return '';
    const sl = line.sl?.length ? line.sl.join(', ') : 'no factual claim';
    return `${line.id} · ${line.epoch} · ${line.tier} · ${sl}${line.note_by ? ` · wording: ${line.note_by}` : ''}${line.zh && line.zh_by ? ` · Cantonese: ${line.zh_by}` : ''}${line.lens_note ? ` · ${line.lens_note}` : ''}`;   // lens_note: a counterfactual's truth
  }

  // a lens line's footing, in words a player reads: how it stands (B) or that a source says it (A), and the source
  _srcHtml(line) {
    if (!line?.lens) return '';
    const KIND = { backs: 'a source says this', elsewhere: 'true of another place or time', gap: 'no source we hold', diverged: 'your game differs here' };
    const chips = [];
    if (line.speaker === 'record') { if (KIND[line.kind]) chips.push([`k-${line.kind}`, KIND[line.kind]]); }
    else chips.push(['k-backs', 'a source says this']);
    if (line.src) chips.push(['', line.src]);
    else if (line.sl?.length) {   // the sources in words, two at most (the rest counted), the ids on hover
      const names = [...new Set(line.sl.map(slLabel))];
      names.slice(0, 2).forEach(n => chips.push([SL_LABELS[n] === undefined && /^SL-/.test(n) ? 'ids' : '', n]));
      if (names.length > 2) chips.push(['ids', `+${names.length - 2} more`]);
    }
    const ids = h((line.sl || []).join(', '));
    return chips.map(([c, t]) => `<span class="tb-chip ${c}"${ids && c !== 'k-backs' && !c.startsWith('k-') ? ` title="${ids}"` : ''}>${h(t)}</span>`).join('');
  }

  // type one line; resolves when typing ends (finished or skipped)
  // a picture over the box (a read's line may carry image: <manifest id>, e.g. the present-day nature plate). Only
  // stills listed in media/manifest.json, never a path; one without a local file yet shows nothing.
  // Or { src, caption, large }: a gallery plaque's picture (scene file photos:, 2026-11-20, the author: "keep the plaque
  // image pop up like this nature reference, but not full screen ... just larger"), shown large over the same box, no zoom.
  _setImage(id) {
    const fig = this.$('.tb-image'), direct = id && typeof id === 'object' ? id : null;
    const e = direct ? null : id && this.sound?.entries?.[id];
    this.unzoom();
    const src = direct ? direct.src : e?.local && new URL(e.local, this.sound.base).href;
    if (!src) { fig.hidden = true; fig.classList.remove('large'); fig.querySelector('img').removeAttribute('src'); return; }
    const img = fig.querySelector('img');
    if (img.src !== src) img.src = src;
    fig.querySelector('figcaption').textContent = direct ? direct.caption || '' : e.caption || e.credits || '';
    fig.classList.toggle('large', !!direct?.large);
    fig.hidden = false;
    this._fitImage();   // (a picture already loaded; a new one fits on its load)
  }

  _type(line, speaker) {
    this._stopTyping();
    this._setSpeaker(speaker);
    if (line && 'image' in line) this._setImage(line.image); else if (line) this._setImage(null);
    this.$('.tb-choices').innerHTML = '';
    this.el.classList.remove('is-done', 'is-choosing');
    this.$('.tb-lens').textContent = this._lensText(line);
    const rec = !!line?.lens && line.speaker === 'record';
    this.el.classList.toggle('is-lens-a', !!line?.lens && !rec);   // A: the character says more (a glow, an eye on the tab)
    this.el.classList.toggle('is-lens-b', rec);                    // B: the record answers (a paper card)
    this.$('.tb-src').innerHTML = this._srcHtml(line);
    const t = this.style.text || {};
    const segs = [];
    for (const [cls, text, cps] of [['.tb-zh', line?.zh, t.chars_per_second_zh || 16], ['.tb-en', line?.en, t.chars_per_second_en || 45]]) {
      const box = this.$(cls);
      box.hidden = !text;
      const chars = Array.from(text || ''), marks = this.glossary.marks(text || '', cls === '.tb-zh' ? 'zh' : 'en');
      box.querySelector('.tb-shown').innerHTML = '';
      box.querySelector('.tb-rest').innerHTML = Glossary.html(chars, marks);
      if (text) segs.push({ box, chars, marks, cps, n: 0 });
    }
    this.state = 'typing';
    return new Promise((resolve) => {
      this._resolveType = resolve;
      let seg = 0, owed = 0, wait = 0, letters = 0, last = performance.now();
      const every = Math.max(1, t.blip_every || 2);
      const pause = (t.pause_after_punctuation_ms ?? 110) / 1000;
      const draw = (s) => {
        s.box.querySelector('.tb-shown').innerHTML = Glossary.html(s.chars, s.marks, 0, s.n);
        s.box.querySelector('.tb-rest').innerHTML = Glossary.html(s.chars, s.marks, s.n);
      };
      this._finish = () => {
        for (const s of segs) { s.n = s.chars.length; draw(s); }
        this._stopTyping();
        this.state = 'done';
        this._resolveType = null;
        resolve();
      };
      // both languages type together (2026-11-30, the author: "get the dialogue text to do the chinese and english at the same
      // time"; note_by: claude): each line at the pace that ends it when the slower one ends at its own speed (the Cantonese,
      // usually), so the two finish together; the first line (Cantonese) leads: its letters blip and its punctuation pauses
      // both. text.reveal: in_turn (style) or ?reveal=in_turn keeps the old way, Cantonese typed out first, then the English.
      // The VR panel reads the box's typed text (xr.js readTextBox), so it follows this as it is
      const inTurn = (t.reveal || (typeof location !== 'undefined' && new URLSearchParams(location.search).get('reveal')) || 'together') === 'in_turn';
      if (!inTurn && segs.length > 1) {
        const D = Math.max(...segs.map((s) => s.chars.length / s.cps));
        for (const s of segs) { s.rate = s.chars.length / Math.max(D, 1e-3); s.acc = 0; }
        const lead = segs[0];
        const tickT = (now) => {
          const dt = Math.min(0.1, (now - last) / 1000);
          last = now;
          if (wait > 0) wait -= dt;
          else {
            for (const s of segs) {
              s.acc += dt * s.rate;
              let moved = false;
              while (s.acc >= 1 && s.n < s.chars.length && !(s === lead && wait > 0)) {
                s.acc -= 1; moved = true;
                const ch = s.chars[s.n++];
                if (s === lead) {
                  if (ch.trim() && !PUNCT.has(ch) && (letters++ % every === 0)) this.sound?.blip(speaker?.blip, speaker && `blip_${speaker.id}`);
                  if (PUNCT.has(ch)) wait = pause;
                }
              }
              if (moved) draw(s);
            }
            if (wait > 0) for (const s of segs) s.acc = Math.min(s.acc, 1);   // a pause holds both lines
          }
          if (segs.every((s) => s.n >= s.chars.length)) { this._finish(); return; }
          this._raf = requestAnimationFrame(tickT);
        };
        this._raf = requestAnimationFrame(tickT);
        return;
      }
      const tick = (now) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (wait > 0) wait -= dt;
        else owed += dt;
        while (seg < segs.length && wait <= 0) {
          const s = segs[seg];
          const step = 1 / s.cps;
          if (owed < step) break;
          owed -= step;
          const ch = s.chars[s.n++];
          if (ch.trim() && !PUNCT.has(ch) && (letters++ % every === 0)) this.sound?.blip(speaker?.blip, speaker && `blip_${speaker.id}`);
          if (PUNCT.has(ch)) { wait = pause; owed = 0; }
          draw(s);
          if (s.n >= s.chars.length) { seg++; wait = Math.max(wait, pause); owed = 0; }
        }
        if (seg >= segs.length) { this._finish(); return; }
        this._raf = requestAnimationFrame(tick);
      };
      if (!segs.length) { this.state = 'done'; resolve(); return; }
      this._raf = requestAnimationFrame(tick);
    });
  }

  _stopTyping() {
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  // show a line; resolves on advance (or CLOSED)
  async say(line, speaker) {
    this.open();
    await this._type(line, speaker);
    if (!this.isOpen) return CLOSED;
    this.el.classList.add('is-done');
    return new Promise((resolve) => { this.pending = { kind: 'say', resolve }; });
  }

  // show a line (optional) with its choices; resolves with the chosen index (or CLOSED)
  async ask(line, speaker, choices) {
    this.open();
    if (line) await this._type(line, speaker);
    else this._setSpeaker(speaker);
    if (!this.isOpen) return CLOSED;
    this.state = 'choosing';
    this.el.classList.remove('is-done');
    this.el.classList.add('is-choosing');
    const list = this.$('.tb-choices');
    list.innerHTML = '';
    this.choiceEls = choices.map((c, i) => {
      const d = document.createElement('div');
      d.className = 'tb-choice';
      d.setAttribute('role', 'option');
      d.innerHTML = '<span class="tb-cursor">▸</span><span class="tb-choice-text"></span>';
      const label = c.zh ? `${c.text}  ${c.zh}` : c.text;
      d.querySelector('.tb-choice-text').innerHTML = Glossary.html(Array.from(label), this.glossary.marks(label, /[\u3400-\u9fff]/.test(label) && !c.zh ? 'zh' : 'en'));
      d.addEventListener('mousemove', () => this._highlight(i));
      d.addEventListener('click', (e) => { e.stopPropagation(); this._highlight(i, true); this._confirm(); });
      list.appendChild(d);
      return d;
    });
    this.sel = -1;
    this._highlight(0, true);
    this.choiceShownAt = performance.now();
    return new Promise((resolve) => { this.pending = { kind: 'ask', resolve }; });
  }

  _highlight(i, quiet) {
    if (i === this.sel) return;
    this.sel = i;
    this.choiceEls.forEach((d, j) => d.classList.toggle('is-on', j === i));
    if (!quiet) this.sound?.play('choice_move');
  }

  _confirm() {
    const guard = this.style.text?.choice_guard_ms ?? 250;
    if (performance.now() - this.choiceShownAt < guard) return;
    const p = this.pending;
    this.pending = null;
    this.state = 'idle';
    this.sound?.play('choice_confirm');
    this.$('.tb-choices').innerHTML = '';
    this.el.classList.remove('is-choosing');
    p?.resolve(this.sel);
  }

  _advance() {
    if (this.state === 'typing') { this._finish?.(); this.el.classList.add('is-done'); return; }
    if (this.state === 'done' && this.pending?.kind === 'say') {
      const p = this.pending;
      this.pending = null;
      this.state = 'idle';
      this.el.classList.remove('is-done');
      this.sound?.play('text_next');
      p.resolve('next');
    }
  }

  handleClick() {
    if (!this.isOpen) return;
    if (this.state === 'choosing') return;   // choices take their own clicks
    this._advance();
  }

  // returns true when the key was used
  handleKey(e) {
    if (!this.isOpen) return false;
    const k = e.key;
    if (this.state === 'choosing') {
      const n = this.choiceEls.length;
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { this._highlight((this.sel - 1 + n) % n); return true; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { this._highlight((this.sel + 1) % n); return true; }
      if (/^[1-4]$/.test(k) && +k <= n) { this._highlight(+k - 1); this._confirm(); return true; }
      if (k === 'Enter' || k === ' ' || k === 'e' || k === 'E') { if (!e.repeat) this._confirm(); return true; }
      return true;
    }
    if (k === ' ' || k === 'Enter' || k === 'e' || k === 'E') { if (!e.repeat) this._advance(); return true; }
    return true;   // the box has focus while open: nothing else moves
  }
}
