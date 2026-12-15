// Overheard lines: conversations the player passes rather than joins (the bench, the crowd). The player keeps
// walking; no Talk prompt, no choices. The scene starts them (scene file: overheard, crowd) and stops them when the
// player walks away or starts a conversation. Place names and names are coloured as in the text box
// (story/glossary.yaml).
//
// Where a line shows (the author, 2026-11-12: "it appears where they talk, so it's not all activity right around the
// farmer and pond worker"): a line with a speaker in the world (`at`, a function returning the head's position) is a
// small caption floating over that speaker's head, fading with distance, while the speaker is on screen and in view;
// otherwise (no speaker, or off screen / behind a wall) it is the subtitle strip above the text box's place, as
// before. The scene calls update(project) every frame to place it. With the evidence lens on, the caption carries the
// line's tier and SL-ids.
import { Glossary } from './textbox.js?v=20261130u';

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export class Overheard {
  constructor(parent, { glossary } = {}) {
    this.glossary = glossary instanceof Glossary ? glossary : new Glossary(glossary);
    const el = document.createElement('div');
    el.className = 'oh';
    el.hidden = true;
    el.innerHTML = '<div class="oh-name"></div><div class="oh-zh"></div><div class="oh-en"></div><div class="oh-tier"></div>';
    parent.appendChild(el);
    this.el = el;
    this.run = 0;
    this.at = null;
    this.lens = false;
  }

  get playing() { return !this.el.hidden; }

  setLens(on) { this.lens = !!on; this.el.classList.toggle('lens', this.lens); }

  // paused (the notebook is open): the line on screen hides and its clock stops, then it carries on (review A5)
  setPaused(on) {
    if (this.paused === !!on) return;
    this.paused = !!on;
    this.el.classList.toggle('paused', this.paused);
  }

  async _wait(ms, run) {
    let left = ms, last = performance.now();
    while (left > 0 && run === this.run) {
      await sleep(Math.min(100, left));
      const now = performance.now();
      if (!this.paused) left -= now - last;
      last = now;
    }
  }

  // seq: [{ line, speaker: {name}, at?: () => THREE.Vector3 | null, tier? }]; onLine(item) when each line starts
  // (the scene's murmur). Resolves 'done', or 'stopped' if stop() came first.
  async play(seq, { onLine } = {}) {
    const run = ++this.run;
    for (const item of seq) {
      const { line, speaker } = item;
      if (run !== this.run) return 'stopped';
      this.at = item.at || null;
      this.el.querySelector('.oh-name').textContent = speaker?.noTab || this.at ? '' : (speaker?.name?.en || '');
      for (const [cls, text, lang] of [['.oh-zh', line.zh, 'zh'], ['.oh-en', line.en, 'en']]) {
        const box = this.el.querySelector(cls);
        box.hidden = !text;
        box.innerHTML = text ? Glossary.html(Array.from(text), this.glossary.marks(text, lang)) : '';
      }
      const tier = line.tier || item.tier || '';
      const sl = (line.sl || []).join(' ');
      this.el.querySelector('.oh-tier').textContent = [tier, sl].filter(Boolean).join(' · ');
      if (!this.at) this._strip();
      this.el.hidden = false;
      this.el.classList.remove('out');
      onLine?.(item);
      // long enough to read: about 16 letters a second, at least 2.4 s
      await this._wait(Math.min(8000, Math.max(2400, 900 + (line.en || '').length * 60)), run);
      if (run !== this.run) return 'stopped';
      this.el.classList.add('out');
      await sleep(350);
    }
    if (run !== this.run) return 'stopped';
    this.el.hidden = true;
    this.at = null;
    return 'done';
  }

  // a standing line, shown until hide() or the next show(): no clock (the ecologist's guide while the player knocks the
  // eggs off, the author, 2026-11-25: "she guides us with an omnipresent text bubble (like the crowd text bubbles)").
  // item: { line, at?, name? }; name shows only when the line falls back to the strip (the speaker out of view)
  show(item) {
    ++this.run;
    const { line } = item;
    this.at = item.at || null;
    this.stripName = item.name || '';
    this.el.querySelector('.oh-name').textContent = this.at ? '' : this.stripName;
    for (const [cls, text, lang] of [['.oh-zh', line.zh, 'zh'], ['.oh-en', line.en, 'en']]) {
      const box = this.el.querySelector(cls);
      box.hidden = !text;
      box.innerHTML = text ? Glossary.html(Array.from(text), this.glossary.marks(text, lang)) : '';
    }
    this.el.querySelector('.oh-tier').textContent = [line.tier || '', (line.sl || []).join(' ')].filter(Boolean).join(' · ');
    if (!this.at) this._strip();
    this.el.hidden = false;
    this.el.classList.remove('out');
  }

  hide() { if (!this.el.hidden) this.stop(); }

  _strip() {
    this.el.classList.remove('anchored');
    this.el.style.left = this.el.style.top = this.el.style.opacity = '';
    if (this.stripName) this.el.querySelector('.oh-name').textContent = this.stripName;
  }

  // every frame: project(worldPos) -> { on, x, y, fade } in the stage's pixels (on: on screen and in view)
  update(project) {
    if (this.el.hidden || !this.at) return;
    const p = this.at();
    const s = p && project(p);
    if (!s || !s.on) { this._strip(); return; }   // the speaker out of view: the line falls back to the strip
    this.el.classList.add('anchored');
    if (this.stripName) this.el.querySelector('.oh-name').textContent = '';
    this.el.style.left = `${s.x.toFixed(1)}px`;
    this.el.style.top = `${s.y.toFixed(1)}px`;
    this.el.style.opacity = this.el.classList.contains('out') ? '' : Math.max(this.minFade || 0, s.fade).toFixed(2);
  }

  stop() {
    this.run++;
    this.stripName = '';
    this.el.classList.add('out');
    setTimeout(() => { if (this.el.classList.contains('out')) { this.el.hidden = true; this.at = null; } }, 350);
  }
}
