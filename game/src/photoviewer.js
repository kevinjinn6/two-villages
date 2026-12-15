// The plaque photograph viewer (2026-11-20, the author: the present's gallery plaques open their photographs full
// screen). Over the whole game view: the picture whole (contained, never cropped or stretched), zoom (wheel, + / -,
// double-click) and pan (drag) with Fit to go back; the plaque's title, its existing text and its credit beside it;
// Close and Escape. While open it takes every key and pointer event, so nothing moves or acts behind it. Several
// pictures (a card and its Chinese twin): arrows. Pictures load when opened, never with the scene.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class PhotoViewer {
  constructor(parent) {
    const el = this.el = document.createElement('div');
    el.className = 'pv'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="pv-stage"><img class="pv-img" alt="" draggable="false"><div class="pv-status"></div>
        <button class="pv-nav pv-prev" type="button" aria-label="Previous picture">‹</button>
        <button class="pv-nav pv-next" type="button" aria-label="Next picture">›</button></div>
      <div class="pv-bar"><div class="pv-title"><span class="pv-en"></span><span class="pv-zh" lang="zh-Hant"></span><span class="pv-count"></span></div>
        <div class="pv-tools"><button type="button" data-z="-1" aria-label="Zoom out">−</button><button type="button" data-z="1" aria-label="Zoom in">+</button>
        <button type="button" data-fit aria-label="Fit to screen">Fit</button><button type="button" class="pv-close" aria-label="Close">Close ✕</button></div></div>
      <div class="pv-cap"></div>`;
    parent.appendChild(el);
    this.$ = (s) => el.querySelector(s);
    this.img = this.$('.pv-img'); this.stageEl = this.$('.pv-stage');
    this.z = 1; this.x = 0; this.y = 0; this.items = []; this.i = 0; this.drag = null; this._resolve = null;
    // every event stays in the viewer (nothing behind it acts on the opening or closing click)
    for (const t of ['pointerdown', 'pointerup', 'click', 'dblclick', 'wheel', 'contextmenu']) el.addEventListener(t, (e) => e.stopPropagation());
    this.$('.pv-close').addEventListener('click', () => this.close());
    this.$('[data-fit]').addEventListener('click', () => this.fit());
    for (const b of el.querySelectorAll('[data-z]')) b.addEventListener('click', () => this.zoomBy(+b.dataset.z > 0 ? 1.4 : 1 / 1.4));
    this.$('.pv-prev').addEventListener('click', () => this.show(this.i - 1));
    this.$('.pv-next').addEventListener('click', () => this.show(this.i + 1));
    this.stageEl.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    this.stageEl.addEventListener('dblclick', (e) => { if (this.z > 1.01) this.fit(); else this.zoomBy(2.5, e.clientX, e.clientY); });
    this.stageEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      this.drag = { x: e.clientX, y: e.clientY }; this.stageEl.setPointerCapture(e.pointerId); this.stageEl.classList.add('dragging');
    });
    this.stageEl.addEventListener('pointermove', (e) => {
      if (!this.drag) return;
      this.x += e.clientX - this.drag.x; this.y += e.clientY - this.drag.y; this.drag = { x: e.clientX, y: e.clientY }; this._apply();
    });
    const end = () => { this.drag = null; this.stageEl.classList.remove('dragging'); };
    this.stageEl.addEventListener('pointerup', end); this.stageEl.addEventListener('pointercancel', end);
    this._key = (e) => {   // capture phase: the game never sees a key while the viewer is open
      if (this.el.hidden) return;
      e.stopImmediatePropagation(); e.preventDefault();
      if (e.repeat && e.key === 'Escape') return;
      if (e.key === 'Escape') this.close();
      else if (e.key === '+' || e.key === '=') this.zoomBy(1.4);
      else if (e.key === '-' || e.key === '_') this.zoomBy(1 / 1.4);
      else if (e.key === '0' || e.key === 'f' || e.key === 'F') this.fit();
      else if (e.key === 'ArrowLeft') this.show(this.i - 1);
      else if (e.key === 'ArrowRight') this.show(this.i + 1);
    };
    addEventListener('keydown', this._key, true);
    addEventListener('keyup', (e) => { if (!this.el.hidden) e.stopImmediatePropagation(); }, true);
    addEventListener('resize', () => { if (!this.el.hidden) this._apply(); });
  }
  get isOpen() { return !this.el.hidden; }
  // { title: {en, zh}, items: [{ src, credit }], lines: [{en, zh}] } -> resolves when closed
  open({ title = {}, items = [], lines = [] }) {
    this.items = items; this.$('.pv-en').textContent = title.en || ''; this.$('.pv-zh').textContent = title.zh || '';
    this.lines = lines;
    this.el.hidden = false;
    this.show(0);
    return new Promise((res) => { this._resolve = res; });
  }
  show(i) {
    if (!this.items.length) { this._status('No picture for this plaque.'); return; }
    this.i = (i + this.items.length) % this.items.length;
    const it = this.items[this.i];
    this.$('.pv-count').textContent = this.items.length > 1 ? `${this.i + 1} / ${this.items.length}` : '';
    for (const b of this.el.querySelectorAll('.pv-nav')) b.hidden = this.items.length < 2;
    this.$('.pv-cap').innerHTML = this.lines.map((l) => `<p>${l.zh ? `<span lang="zh-Hant">${esc(l.zh)}</span>` : ''}${l.en ? `<span>${esc(l.en)}</span>` : ''}</p>`).join('')
      + (it.credit ? `<p class="pv-credit">${esc(it.credit)}</p>` : '');
    this.img.classList.remove('ok'); this._status('Loading the picture…');
    const want = it.src;
    this.img.onload = () => { if (this.img.dataset.want !== want) return; this._status(''); this.img.classList.add('ok'); this.fit(); };
    this.img.onerror = () => { if (this.img.dataset.want !== want) return;
      console.warn('plaque viewer: picture failed to load', want); this._status('This picture could not be loaded.'); };
    this.img.dataset.want = want; this.img.alt = it.alt || this.$('.pv-en').textContent;
    this.img.src = want;
  }
  _status(t) { const s = this.$('.pv-status'); s.textContent = t; s.hidden = !t; }
  fit() { this.z = 1; this.x = 0; this.y = 0; this._apply(); }
  zoomBy(f, cx, cy) {   // about the pointer (or the centre): the point under it stays put
    const r = this.stageEl.getBoundingClientRect();
    const px = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2), py = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    const z = Math.min(8, Math.max(1, this.z * f)), k = z / this.z;
    this.x = px - (px - this.x) * k; this.y = py - (py - this.y) * k; this.z = z;
    if (z === 1) { this.x = 0; this.y = 0; }
    this._apply();
  }
  _apply() { this.img.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.z})`; }
  close() {
    if (this.el.hidden) return;
    this.el.hidden = true; this.img.removeAttribute('src'); delete this.img.dataset.want; this.drag = null;
    const r = this._resolve; this._resolve = null; r?.();
  }
}
