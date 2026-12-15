// The loading screen (2026-11-20, the author: "a proper loading screen"). It is the start card itself (#start), shown from
// the first paint (game/test/index.html holds its skeleton), so there is never a second title screen: while the scene
// loads it shows the scene's name and era, the phase it is in and a bar; the bar measures only what can be measured (the
// scene model's download, by bytes); every other phase shows a moving bar without a number. ready() is called after the
// first frame has been drawn; the caller then puts the card's own "Click to begin" in. fail() shows the cause and Retry.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class LoadScreen {
  constructor(el) {
    this.el = el; this.t0 = performance.now(); this.done = false; this.failed = false; this.log = [];
    el.hidden = false;
    el.classList.add('named', 'loading');
    if (!el.querySelector('.ld-box')) {
      el.innerHTML = `<div class="sc-name"><div class="sc-en ld-en">Loading</div><div class="sc-zh ld-zh" lang="zh-Hant"></div>
        <div class="sc-rule"></div><div class="sc-when ld-when"></div></div>
        <div class="ld-box"><div class="ld-phase">Starting</div><div class="ld-bar"><div></div></div><div class="ld-detail"></div></div>`;
    }
    this.$ = (s) => el.querySelector(s);
  }
  title({ en, zh, sub_en, sub_zh } = {}) {
    if (this.done) return;
    if (en) this.$('.ld-en').textContent = en;
    this.$('.ld-zh').textContent = zh || '';
    this.$('.ld-when').innerHTML = `<span>${esc(sub_en)}</span>${sub_zh ? `<span lang="zh-Hant">${esc(sub_zh)}</span>` : ''}`;
  }
  phase(text) {   // a phase without a measurable amount: the bar moves, no number
    if (this.done || this.failed) return;
    this._mark(text);
    this.$('.ld-phase').textContent = text;
    this.$('.ld-detail').textContent = '';
    this.$('.ld-bar').classList.add('ind'); this.$('.ld-bar div').style.width = '';
  }
  bytes(text, loaded, total) {   // a download: by bytes when the size is known
    if (this.done || this.failed) return;
    if (this.$('.ld-phase').textContent !== text) this._mark(text);
    this.$('.ld-phase').textContent = text;
    const mb = (b) => (b / 1048576).toFixed(b < 10485760 ? 1 : 0);
    const bar = this.$('.ld-bar');
    if (total > 0) {
      bar.classList.remove('ind'); bar.querySelector('div').style.width = `${Math.min(100, (loaded / total) * 100).toFixed(1)}%`;
      this.$('.ld-detail').textContent = `${mb(loaded)} of ${mb(total)} MB`;
    } else { bar.classList.add('ind'); this.$('.ld-detail').textContent = `${mb(loaded)} MB`; }
  }
  block({ en, zh, why, why_zh }) {   // a device that cannot play (game/src/devicecheck.js): said at once, nothing is downloaded, no Retry
    if (this.done) return;
    this.failed = true; this.blocked = true;
    this.el.hidden = false; this.el.classList.remove('from-jump');
    this.$('.ld-en').textContent = en; this.$('.ld-zh').textContent = zh || '';
    this.$('.ld-when').innerHTML = '';
    this.$('.ld-box').innerHTML = `<div class="ld-fail">${esc(why)}</div>${why_zh ? `<div class="ld-fail ld-fail-zh" lang="zh-Hant">${esc(why_zh)}</div>` : ''}`;
    console.error('device cannot play:', en, '-', why);
  }
  note({ en, zh }) {   // a warning that play goes on past; it stays on the "Click to begin" card
    let n = this.$('.ld-note');
    if (!n) { n = document.createElement('div'); n.className = 'ld-note'; this.el.appendChild(n); }
    n.innerHTML += `<div>${esc(en)}</div>${zh ? `<div lang="zh-Hant">${esc(zh)}</div>` : ''}`;
  }
  _mark(text) { this.log.push([text, Math.round(performance.now() - this.t0)]); }
  // NO PROGRESS (Quest loading repair, 2026-11-30; note_by: claude): loading goes on (nothing is marked ready), but the card says
  // what it is waiting for and offers Retry (a reload: the old attempt goes with the page). unstall() when progress comes again
  // (r25, 2026-12-08; note_by: claude) never while held: the hold is an intended wait, not a stalled load (the page's watchdog is
  // suspended then too); the stall card is its own element and never touches the hold's
  stall({ en, detail }) {
    if (this.done || this.failed || this.held) return;
    this.stalled = true;
    let el = this.$('.ld-stall');
    if (!el) { el = document.createElement('div'); el.className = 'ld-stall'; this.$('.ld-box').appendChild(el); }
    el.innerHTML = `<div class="ld-fail">${esc(en)}</div><div class="ld-detail ld-why">${esc(detail || '')}</div><button class="ld-retry" type="button">Retry</button>`;
    el.querySelector('.ld-retry').onclick = (e) => { e.stopPropagation(); this.onRetry?.('Retry by hand: no progress'); location.reload(); };
  }
  // (2026-12-07; note_by: claude) A HOLD BEFORE LOADING GOES ON: said on the card with one button; resolves when it is pressed
  // (no reload: the same page goes on). The page asks for it after repeated interrupted loads (test_scene.js, bootlog.js)
  // (r24, 2026-12-08) extra: [[label, fn]] more buttons beside it (the report: open, copy, save), which do not end the hold
  // (r25, 2026-12-08; note_by: claude; the author's Quest r24 recording and a DOM test of the deployed methods: the hold was made with
  // the class ld-stall, so the no-progress watchdog's stall() found it and replaced it with Retry, deleting "Load the scene" (the
  // only thing that ended the wait) and the report buttons; unstall() could remove it the same way) THE HOLD IS ITS OWN STATE:
  // its own element (.ld-hold, never .ld-stall), the phase line "Waiting for you to load the scene" and a still bar; this.held is
  // true while it waits (the page's watchdog skips then, and stall() and unstall() leave it alone); the report buttons stay as
  // long as it waits; "Load the scene" ends it once (a second press does nothing) and calls onResume (the page starts its
  // progress deadline again from there)
  hold({ en, detail, button = 'Continue', extra = [] }) {
    if (this.done || this.failed) return Promise.resolve();
    this.el.hidden = false;
    this.held = true;
    this.$('.ld-phase').textContent = 'Waiting for you to load the scene';   // (not phase(): the page wraps it as progress)
    this.$('.ld-detail').textContent = '';
    const bar = this.$('.ld-bar'); bar.classList.remove('ind'); bar.querySelector('div').style.width = '0%';
    const el = document.createElement('div'); el.className = 'ld-hold';
    el.innerHTML = `<div class="ld-fail">${esc(en)}</div><div class="ld-detail ld-why">${esc(detail || '')}</div><button class="ld-retry ld-go" type="button">${esc(button)}</button>`
      + extra.map(([lab], i) => ` <button class="ld-retry ld-extra" data-i="${i}" type="button" style="opacity:.85">${esc(lab)}</button>`).join('');
    this.$('.ld-box').appendChild(el);
    el.querySelectorAll('.ld-extra').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); try { const r = extra[+b.dataset.i][1](); if (typeof r === 'string') b.textContent = r; } catch (err) { b.textContent = String(err.message || err).slice(0, 60); } }; });
    return new Promise((res) => {
      const go = el.querySelector('.ld-go');
      go.onclick = (e) => {
        e.stopPropagation();
        if (!this.held) return;   // once
        this.held = false; go.disabled = true; el.remove();
        try { this.onResume?.(); } catch (err) { console.error('hold: onResume', err); }
        res();
      };
    });
  }
  unstall() { if (!this.stalled) return; this.stalled = false; this.$('.ld-stall')?.remove(); }   // (only the stall card: never the hold)
  fail(err) {   // the cause on screen (short) and in the console (all of it); Retry reloads the page
    if (this.done || this.blocked) return;
    this.failed = true;
    console.error('loading failed:', err);
    const msg = (err && (err.message || String(err))) || 'unknown error';
    if (/webgl|graphics context|context lost|creating.*context/i.test(msg)) {   // the graphics, not the network: a clearer cause, no useless Retry
      return this.block({ en: "The game's graphics could not start", zh: '遊戲的圖像未能啟動',
        why: 'Your browser would not give the game a graphics context. Check that hardware acceleration is on, close other heavy tabs, or try a recent Chrome, Edge or Safari on a computer.',
        why_zh: '瀏覽器未能提供圖像功能。請確認已開啟「硬件加速」、關閉其他佔用資源的分頁，或改用較新的 Chrome、Edge 或 Safari。' });
    }
    this.el.hidden = false;
    this.$('.ld-box').innerHTML = `<div class="ld-fail">The scene could not load.</div><div class="ld-detail ld-why">${esc(msg)}</div>
      <button class="ld-retry" type="button">Retry</button>`;
    this.$('.ld-retry').onclick = (e) => { e.stopPropagation(); this.onRetry?.('Retry by hand: loading failed'); location.reload(); };
  }
  ready() {   // after the first frame: the loading parts go; the caller fills the card ("Click to begin")
    if (this.failed) return false;
    this._mark('ready'); this.done = true;
    this.el.classList.remove('loading');
    console.info('loading phases (ms from page start):', JSON.stringify(this.log));
    return true;
  }
}
