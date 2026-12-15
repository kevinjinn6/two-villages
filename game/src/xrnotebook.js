// The notebook in the headset (VR presentation pass, 2026-11-29; note_by: claude): its "To do", "Notes" and "Map" pages, and the
// headset's controls, on a sheet in front of the player, worked with the controllers.
//
// The pages are the desktop notebook's own (game/src/notebook.js): it renders them into its DOM as on the screen, and this
// reads that DOM into styled blocks drawn on a canvas, so the steps, pages, people, records and their order and wording are
// the same, never a second copy. Only the keys named in its hints become the controllers' buttons (L -> X, N -> Y ...).
// The Map page is the key map's own full map (keymap.js _drawFull) and its legend (keymap.js _legend, read as text), with the
// map's credit line right under it. The "Whose land?" puzzle page is not here (a follow-up); nor "Start a new game".
//
// Two planes: the sheet (its tabs, the scroll bar, the controls' line), redrawn when a tab, the scroll bar or the pointer's
// target changes; and the page, drawn once into a tall canvas whose window the scroll moves (a texture offset: scrolling
// uploads nothing). A page taller than the canvas is drawn again in a chunk round the window when the window leaves it.
//
// Worked by: Y opens and closes it (test_scene), B closes it (Esc), the right stick left / right turns the page and up / down
// scrolls it (no snap turns while it is open), the pointing hand's ray and the trigger choose a tab or open / fold a place.
import * as THREE from 'three';

const FONT = '"Noto Sans TC", "PingFang TC", sans-serif';
const SERIF = '"Noto Serif TC", "Songti TC", serif';
const W = 1600, H = 1100, HEAD = 112, FOOT = 74, PAD = 56;           // the sheet (px); its plane is SHEET_M wide
const CW = W - 2 * PAD, VIEW = H - HEAD - FOOT, CH = 2048;             // the page's canvas: as wide as the content, CH tall
const SHEET_M = 1.12;
const PX = SHEET_M / W;                                                // metres a pixel
const KEYS = { L: 'X', N: 'Y', T: '-', F: 'left stick', E: 'trigger', Q: 'right stick', ESC: 'B', Esc: 'B', Tab: 'Y' };
const INK = { paper: '#f3eddc', paper2: '#e9e0c8', rule: 'rgba(120,108,84,0.22)', ink: '#2c2720', soft: '#5d5444', faint: '#8a7f69',
  red: '#9b3a2a', gold: '#a8781e', now: '#7a4f0e', tab: '#2c2720', tabOn: '#f8f3e4', tabOff: 'rgba(60,52,38,0.12)', hover: 'rgba(168,120,30,0.16)' };

function wrapText(c, text, maxW, cjk) {
  const out = []; let line = '';
  const toks = cjk ? Array.from(text) : text.split(/(\s+)/);
  for (const t of toks) {
    const tryL = line + t;
    if (c.measureText(tryL).width > maxW && line.trim() && !(cjk && /[，。、：；！？」』）,.;:!?)]/.test(t))) { out.push(line.trimEnd()); line = t.trimStart(); }
    else line = tryL;
  }
  if (line.trim()) out.push(line.trimEnd());
  return out.length ? out : [''];
}
const isZh = (t) => /[㐀-鿿]/.test(t) && !/[A-Za-z]{4}/.test(t);
// an element's words as a player reads them in the headset: no screen-reader text, keys as the controllers' buttons
function words(el) {
  if (!el) return '';
  const c = el.cloneNode(true);
  c.querySelectorAll('.nb-vh').forEach((x) => x.remove());
  c.querySelectorAll('kbd').forEach((k) => { k.textContent = KEYS[k.textContent.trim()] ?? k.textContent; });
  return buttons(c.textContent.replace(/\s+/g, ' ').trim());
}
// a key named in plain words (the To do page's "Walk up, press E"): the controller's button, in the headset's copy only
const PRESS = { E: 'pull the trigger', L: 'press X', N: 'press Y', F: 'press the left stick', Esc: 'press B', T: '' };
function buttons(t) {
  return t.replace(/\b([Pp])ress (E|L|N|F|Esc)\b/g, (m, p, k) => { const r = PRESS[k]; return p === 'P' ? r[0].toUpperCase() + r.slice(1) : r; });
}

export class XRNotebook {
  // nb: the desktop Notebook; keymap: the KeyMap (or null); help: the controls card's lines (xr.js XR_HELP)
  constructor(scene, { nb, keymap = null, help = null }) {
    this.nb = nb; this.keymap = keymap; this.help = help;
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    const mk = (w, h, cw, ch, order) => {
      const canvas = document.createElement('canvas'); canvas.width = cw; canvas.height = ch;
      const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      mesh.renderOrder = order; mesh.frustumCulled = false; this.group.add(mesh);
      return { canvas, ctx: canvas.getContext('2d'), tex, mesh };
    };
    this.sheet = mk(SHEET_M, SHEET_M * H / W, W, H, 1e6 + 1);
    this.page = mk(CW * PX, VIEW * PX, CW, CH, 1e6 + 2);
    this.page.mesh.position.set(0, (H / 2 - HEAD - VIEW / 2) * PX, 0.002);   // over the sheet's content area
    this.page.tex.repeat.set(1, VIEW / CH);
    // the scroll bar's thumb and the pointer's shade on a place: small planes moved, not drawn (scrolling or pointing uploads nothing)
    const quad = (col, op, order) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      m.renderOrder = order; m.frustumCulled = false; m.visible = false; this.group.add(m); return m; };
    this.thumb = quad(0x50442c, 0.55, 1e6 + 3); this.shade = quad(0xa8781e, 0.16, 1e6 + 3);
    this.canvas = this.sheet.canvas; this.used = H;   // (the checks' PNG of the sheet: __test.xrCanvas('book'))
    this.open = false; this.tabs = []; this.tab = 0; this.scroll = 0; this.scrolls = {}; this.blocks = []; this.contentH = 0;
    this.chunkTop = -1; this.hover = null; this.sheetSig = ''; this.mapAge = 0; this.mapNext = 1.5; this.readT = 0; this.draws = { sheet: 0, page: 0 };
  }

  // ---- the tabs: the notebook's own To do, Notes and Map (not its puzzle), then the headset's controls ----
  _tabs() {
    // (Quest r5) the MENU before the notebook is earned: the controls (and the films) alone, none of the notebook's own pages
    if (this.menuOnly) return [{ id: 'controls', label: 'Menu', i: -1 }];
    const own = this.nb.tabs.map((t, i) => ({ id: t.id, label: t.label, i })).filter((t) => ['todo', 'notes', 'map'].includes(t.id));
    return this.help ? own.concat([{ id: 'controls', label: 'Controls', i: -1 }]) : own;
  }
  // opened (Y): in front of the eye, a little low, facing it; it stays where it was put while open
  show(camera, { menu = false, help = null } = {}) {
    this.menuOnly = menu; if (help) this.help = help;
    this.open = true; this.tabs = this._tabs();
    const nt = this.tabs.findIndex((t) => t.i === this.nb.tab); this.tab = nt >= 0 ? nt : 0;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); fwd.y = 0;
    if (fwd.lengthSq() < 1e-4) fwd.set(0, 0, -1); fwd.normalize();
    this.group.position.copy(camera.position).addScaledVector(fwd, 1.05).add(new THREE.Vector3(0, -0.14, 0));
    this.group.lookAt(camera.position.x, this.group.position.y, camera.position.z);
    this.group.visible = true; this._goTab(this.tab, true);
  }
  hide() { this.open = false; this.group.visible = false; this.hover = null; this.menuOnly = false; this.ngAsk = false; }
  _goTab(i, first = false) {
    const n = this.tabs.length; if (!n) return;
    this.scrolls[this.tabs[this.tab]?.id] = this.scroll; this.ngAsk = false;   // (r38: another page puts the new game's question away)
    this.tab = ((i % n) + n) % n; const t = this.tabs[this.tab];
    if (t.i >= 0 && (first || this.nb.tab !== t.i)) this.nb.showTab(t.i);   // the desktop notebook renders that page's DOM
    this.scroll = this.scrolls[t.id] || 0; this.mapAge = 0; this.mapNext = 1.5; this.pageDirty = true; this._read(true);
  }

  // ---- the page read from the notebook's DOM ----
  _pane() { const t = this.tabs[this.tab]; return t && t.i >= 0 ? this.nb.el.querySelector(`.nb-pane[data-tab="${t.i}"]`) : null; }
  _read(force = false) {
    const t = this.tabs[this.tab]; if (!t) return;
    const pane = this._pane(), sig = t.id + '|' + (pane ? pane.textContent.length + ':' + pane.querySelectorAll('details[open]').length + ':' + pane.textContent.slice(0, 400) : 'controls');
    if (!force && sig === this.readSig) return;
    this.readSig = sig;
    this.blocks = t.id === 'map' ? this._mapBlocks(pane) : t.id === 'controls' ? this._helpBlocks() : this._domBlocks(pane);
    this._layout(); this.chunkTop = -1; this._drawPage();
  }
  // blocks: { k: kind, t: text, s: state, act } -- the kinds drawn by _layout / _drawPage
  _domBlocks(pane) {
    const out = [];
    if (!pane) return out;
    const head = pane.querySelector('.nb-head');
    if (head) {
      out.push({ k: 'title', t: words(head.querySelector('h2')), zh: words(head.querySelector('.nb-zh')) });
      const sub = words(head.querySelector('.nb-sub')); if (sub) out.push({ k: 'sub', t: sub });
    }
    for (const row of pane.querySelectorAll('.nb-lines > .nb-row')) {
      if (row.hidden || row.querySelector('.nb-game') || row.querySelector('.nb-tipline')) continue;   // (the new game and the desktop's key tip: not in the headset)
      const h3 = row.querySelector(':scope > h3');
      if (h3 && words(h3)) out.push({ k: 'h3', t: words(h3).replace(/(\d+ of \d+)$/, ' · $1').replace(/\s+·\s+·/, ' ·') });
      this._rowBlocks(row, out);
    }
    return out;
  }
  _rowBlocks(row, out) {
    for (const el of row.children) {
      if (el.tagName === 'H3') continue;
      if (el.tagName === 'DIV' && (el.classList.contains('nb-places') || el.classList.contains('nb-pages') || !el.className)) { this._rowBlocks(el, out); continue; }
      if (el.tagName === 'UL') { this._list(el, out); continue; }
      if (el.tagName === 'DETAILS') {
        const sm = el.querySelector('summary');
        out.push({ k: 'toggle', t: words(sm.querySelector('.nb-pl')) || words(sm), n: words(sm.querySelector('.nb-n')), s: el.open ? 'open' : 'shut', act: { details: el } });
        if (el.open) for (const c of el.children) { if (c.tagName === 'UL') this._list(c, out, 1); else if (c.tagName === 'P') out.push({ k: 'p', t: words(c), s: 'also', ind: 1 }); }
        continue;
      }
      if (el.classList.contains('nb-page')) {   // a page heard (Notes: Learned)
        out.push({ k: 'pagehead', t: words(el.querySelector('b')) });
        const zh = el.querySelector('.nb-zhp'); if (zh && !zh.hidden && words(zh)) out.push({ k: 'zh', t: words(zh), ind: 1 });
        out.push({ k: 'p', t: words(el.querySelector('p:not(.nb-zhp)')), ind: 1 });
        out.push({ k: 'src', t: words(el.querySelector('.nb-src')), ind: 1 });
        continue;
      }
      if (el.tagName === 'P' || el.tagName === 'DIV') {
        const t = words(el); if (!t) continue;
        const cl = el.classList;
        out.push({ k: cl.contains('nb-now') ? 'now' : cl.contains('nb-nowzh') ? 'nowzh' : isZh(t) ? 'zh' : 'p', t, s: cl.contains('nb-how') ? 'how' : cl.contains('nb-also') ? 'also' : cl.contains('nb-empty') ? 'empty' : '' });
      }
    }
  }
  _list(ul, out, ind = 0) {
    const meet = ul.classList.contains('nb-meet');
    for (const li of ul.children) {
      const cl = li.classList;
      const s = meet ? (cl.contains('met') ? 'met' : 'open') : cl.contains('done') ? 'done' : cl.contains('gone') ? 'gone' : cl.contains('now') ? 'now' : (cl.contains('hint') || cl.contains('later')) ? 'hint' : 'open';
      const what = li.querySelector('.nb-what');
      out.push({ k: 'li', t: words(what || li), s, ind });
      const zh = li.querySelector('.nb-whatzh'); if (zh) out.push({ k: 'zh', t: words(zh), ind: ind + 1 });
      const how = li.querySelector('.nb-howl'); if (how) out.push({ k: 'p', t: words(how), s: 'how', ind: ind + 1 });
    }
  }
  _helpBlocks() {
    const H = this.help;
    // rows the game adds (extraRows: [{ t, n?, fn }]), each taken by the ray and the trigger: the films to watch again (Quest r3,
    // 2026-11-30: a film that played while the headset showed no picture was still recorded as seen)
    const extra = (this.extraRows?.() || []).map((r) => ({ k: 'toggle', t: r.t, n: r.n || '', s: 'shut', act: { fn: r.fn } }));
    return [{ k: 'title', t: H.name || 'Controls', zh: '操作' }, { k: 'sub', t: /hands/.test(H.name || '') ? 'Your hands: pinch to press' : 'The headset and its two controllers' }, ...H.choices.map((t) => ({ k: 'li', t, s: 'open' })),
      ...(extra.length ? [{ k: 'h3', t: 'Films' }, ...extra] : []), ...this._newGameBlocks(/hands/.test(H.name || '') ? 'pinch' : 'trigger')];
  }
  // (r38, 2026-12-10; note_by: claude; the author asked for it) A NEW GAME FROM THE HEADSET: the desktop notebook's "Start a new game"
  // (the .nb-game row, still skipped by _domBlocks: its confirm is DOM buttons) offered here on the Controls page and on the Menu
  // before the notebook is earned. One confirm: Yes calls onNewGame (the game ends the session, forgets this run, opens 1982);
  // Cancel, closing the book or another page put the question away and nothing is changed
  _newGameBlocks(n) {
    if (!this.onNewGame) return [];
    const redraw = () => { this.pageDirty = true; this._read(true); };
    if (!this.ngAsk) return [{ k: 'h3', t: 'This game' }, { k: 'toggle', t: 'Start a new game', n, s: 'shut', act: { fn: () => { this.ngAsk = true; redraw(); } } }];
    return [{ k: 'h3', t: 'This game' }, { k: 'p', t: 'Start a new game from December 1982? Everything heard, found and done in this run will be forgotten.' },
      { k: 'toggle', t: 'Yes, start a new game', n, s: 'shut', act: { fn: () => { this.ngAsk = false; this.onNewGame(); } } },
      { k: 'toggle', t: 'Cancel', n, s: 'shut', act: { fn: () => { this.ngAsk = false; redraw(); } } }];
  }
  // the Map page: the key map's full map (its own canvas), its credit right under it, then its legend as text
  _mapBlocks() {
    const out = [], km = this.keymap;
    if (!km) return [{ k: 'p', t: 'No map here.', s: 'empty' }];
    if (!this.mapCv) this.mapCv = document.createElement('canvas');
    try {
      // the map itself: its page (1528 x 792, the legend's room on the right) cropped to the map's own rectangle (keymap.js
      // LAYOUT: mx 30, my 4; ui_style.yaml full_map width_px x height_px), sized to fit the page's window with its credit under it
      km._drawFull(this.mapCv, 1 / (window.devicePixelRatio || 1));
      const F = km.cfg.full_map, mw = Math.min(F.width_px, this.mapCv.width - 30), mh = Math.min(F.height_px, this.mapCv.height - 4);
      if (!this.mapCrop) this.mapCrop = document.createElement('canvas');
      this.mapCrop.width = mw; this.mapCrop.height = mh;
      this.mapCrop.getContext('2d').drawImage(this.mapCv, 30, 4, mw, mh, 0, 0, mw, mh);
      out.push({ k: 'img', img: this.mapCrop });
    } catch (e) { out.push({ k: 'p', t: 'The map is still loading.', s: 'empty' }); }
    const lg = document.createElement('div');
    try { km._legend(lg, km.era); } catch (e) { return out; }
    const credit = words(lg.querySelector('.credit'));
    if (credit) out.push({ k: 'src', t: credit });
    for (const el of lg.children) {
      if (el.classList.contains('credit')) continue;
      if (el.tagName === 'H1') out.push({ k: 'title', t: words(el) });
      else if (el.tagName === 'H2') out.push({ k: 'h3', t: words(el) });
      else if (el.classList.contains('km-stop')) {
        const n = words(el.querySelector('.n')), body = el.querySelector(':scope > div'), note = words(body?.querySelector('small'));
        const nb = body?.cloneNode(true); nb?.querySelector('small')?.remove(); const name = words(nb);
        out.push({ k: 'li', t: `${n}. ${name}`, s: el.classList.contains('here') ? 'now' : 'open' });
        if (note) out.push({ k: 'p', t: note, s: 'how', ind: 1 });
      } else if (el.classList.contains('bks') || el.classList.contains('rows')) {
        for (const b of el.querySelectorAll('.bk, .row, :scope > div')) {
          const sw = b.querySelector('i'); const col = sw ? (sw.style.background || sw.style.borderColor || '') : '';
          const t = words(b); if (t) out.push({ k: 'key', t, col });
        }
      } else { const t = words(el); if (t) out.push({ k: el.classList.contains('src') ? 'src' : 'p', t }); }
    }
    return out;
  }

  // ---- layout and drawing ----
  _style(b) {
    const zh = b.k === 'zh' || b.k === 'nowzh';
    switch (b.k) {
      case 'title': return { f: `600 54px ${SERIF}`, lh: 66, col: INK.ink, gap: 4 };
      case 'sub': return { f: `400 30px ${FONT}`, lh: 40, col: INK.soft, gap: 18 };
      case 'h3': return { f: `600 30px ${FONT}`, lh: 40, col: INK.red, gap: 4, before: 22 };
      case 'now': return { f: `600 44px ${FONT}`, lh: 56, col: INK.now, gap: 2 };
      case 'nowzh': return { f: `400 38px ${FONT}`, lh: 50, col: INK.now, gap: 4 };
      case 'pagehead': return { f: `600 36px ${FONT}`, lh: 46, col: INK.ink, gap: 2, before: 10 };
      case 'src': return { f: `400 25px ${FONT}`, lh: 34, col: INK.faint, gap: 8 };
      case 'toggle': return { f: `500 34px ${FONT}`, lh: 50, col: INK.ink, gap: 4 };
      case 'key': return { f: `400 30px ${FONT}`, lh: 40, col: INK.soft, gap: 2 };
      default: return { f: `400 ${zh ? 34 : 33}px ${FONT}`, lh: zh ? 46 : 44, col: b.s === 'how' || b.s === 'also' || b.s === 'empty' ? INK.soft : INK.ink, gap: 4 };
    }
  }
  _layout() {
    const c = this.page.ctx; let y = 12;
    for (const b of this.blocks) {
      const st = this._style(b); b.st = st; y += st.before || 0;
      if (b.k === 'img') {   // as wide as the page, but no taller than its window less the credit's lines under it
        const k = Math.min(CW / Math.max(1, b.img.width), (VIEW - 130) / Math.max(1, b.img.height));
        b.w = Math.round(b.img.width * k); b.h = Math.round(b.img.height * k); b.x = Math.round((CW - b.w) / 2); b.y = y; y += b.h + 10; continue;
      }
      const x = 8 + (b.ind || 0) * 44 + (b.k === 'li' || b.k === 'toggle' ? 52 : b.k === 'key' ? 58 : 0);
      c.font = st.f;
      const tail = b.k === 'title' && b.zh ? `  ${b.zh}` : '';
      b.lines = wrapText(c, b.t + tail, CW - x - 16 - (b.n ? 260 : 0), b.k === 'zh' || b.k === 'nowzh' || isZh(b.t));
      b.x = x; b.y = y; b.h = b.lines.length * st.lh; y += b.h + st.gap;
    }
    this.contentH = Math.max(VIEW, Math.ceil(y + 24));
    this.scroll = Math.max(0, Math.min(this.scroll, this.contentH - VIEW));
  }
  _drawPage() {
    // the chunk of the page round the window (all of it when it fits), drawn once; the scroll moves the texture's window
    const top = this.contentH <= CH ? 0 : Math.max(0, Math.min(this.contentH - CH, Math.round(this.scroll - (CH - VIEW) / 2)));
    if (top === this.chunkTop && !this.pageDirty) return this._window();
    this.chunkTop = top; this.pageDirty = false; this.draws.page++;
    const c = this.page.ctx; c.clearRect(0, 0, CW, CH); c.textBaseline = 'top';
    for (const b of this.blocks) {
      if (b.y + b.h < top || b.y > top + CH) continue;
      const y0 = b.y - top;
      if (b.k === 'img') { c.drawImage(b.img, b.x, y0, b.w, b.h); c.strokeStyle = INK.rule; c.lineWidth = 2; c.strokeRect(b.x + 1, y0 + 1, b.w - 2, b.h - 2); continue; }
      c.font = b.st.f;
      const col = b.s === 'done' ? INK.faint : b.s === 'gone' ? INK.faint : b.s === 'hint' ? INK.soft : b.s === 'now' ? INK.now : b.st.col;
      if (b.k === 'li') {   // the box: ticked (done), the gold mark (now), a pencil ring (a hint), an empty box
        const bx = b.x - 40, by = y0 + b.st.lh / 2 - 12;
        c.lineWidth = 3; c.strokeStyle = b.s === 'now' ? INK.gold : INK.soft;
        if (b.s === 'hint') { c.setLineDash([5, 5]); c.beginPath(); c.arc(bx + 12, by + 12, 12, 0, 7); c.stroke(); c.setLineDash([]); }
        else { c.strokeRect(bx, by, 24, 24); }
        if (b.s === 'done' || b.s === 'met') { c.strokeStyle = INK.red; c.beginPath(); c.moveTo(bx + 4, by + 12); c.lineTo(bx + 10, by + 20); c.lineTo(bx + 24, by - 2); c.stroke(); }
        if (b.s === 'now') { c.fillStyle = INK.gold; c.fillRect(bx + 5, by + 5, 14, 14); }
        if (b.s === 'gone') { c.strokeStyle = INK.faint; c.beginPath(); c.moveTo(bx, by + 24); c.lineTo(bx + 24, by); c.stroke(); }
      }
      if (b.k === 'toggle') {   // a place folded (▸) or open (▾), its count at the right (the pointer's shade: this.shade)
        c.fillStyle = INK.red; c.font = `500 30px ${FONT}`; c.fillText(b.s === 'open' ? '▾' : '▸', b.x - 40, y0 + 8); c.font = b.st.f;
        if (b.n) { c.fillStyle = INK.soft; c.textAlign = 'right'; c.fillText(b.n, CW - 16, y0 + 6); c.textAlign = 'left'; }
      }
      if (b.k === 'key' && b.col) { c.fillStyle = b.col; c.fillRect(b.x - 50, y0 + 8, 34, 22); c.strokeStyle = INK.rule; c.strokeRect(b.x - 50, y0 + 8, 34, 22); }
      if (b.k === 'h3') { c.strokeStyle = INK.rule; c.lineWidth = 2; c.beginPath(); c.moveTo(0, y0 - 10); c.lineTo(CW, y0 - 10); c.stroke(); }
      c.fillStyle = col;
      b.lines.forEach((l, i) => c.fillText(l, b.x, y0 + i * b.st.lh));
      if (b.s === 'done' && b.k === 'li') { c.strokeStyle = 'rgba(93,84,68,0.5)'; c.lineWidth = 2; const w = Math.min(CW - b.x, c.measureText(b.lines[0]).width); c.beginPath(); c.moveTo(b.x, y0 + b.st.lh / 2 + 2); c.lineTo(b.x + w, y0 + b.st.lh / 2 + 2); c.stroke(); }
    }
    this.page.tex.needsUpdate = true;
    this._window();
  }
  _window() { this.page.tex.offset.set(0, 1 - (this.scroll - this.chunkTop + VIEW) / CH); }
  _drawSheet() {
    const more = this.contentH > VIEW + 1 && this.scroll < this.contentH - VIEW - 4;
    const sig = JSON.stringify([this.tab, this.tabs.map((t) => t.label), this.contentH > VIEW + 1, more, this.hover?.tab ?? null, this.hover?.btn ?? null]);
    if (sig === this.sheetSig) return; this.sheetSig = sig; this.draws.sheet++;
    const c = this.sheet.ctx; c.clearRect(0, 0, W, H);
    c.fillStyle = INK.paper; c.strokeStyle = 'rgba(80,68,44,0.55)'; c.lineWidth = 4; c.beginPath(); c.roundRect(3, 3, W - 6, H - 6, 28); c.fill(); c.stroke();
    // the tabs along the top
    const n = this.tabs.length, tw = Math.min(300, (W - 2 * PAD) / Math.max(1, n));
    this.tabRects = [];
    this.tabs.forEach((t, i) => {
      const x = PAD + i * (tw + 8), y = 22, on = i === this.tab, hv = this.hover?.tab === i;
      c.fillStyle = on ? INK.tab : hv ? INK.hover : INK.tabOff; c.beginPath(); c.roundRect(x, y, tw, 66, 16); c.fill();
      c.fillStyle = on ? INK.tabOn : INK.ink; c.font = `${on ? 600 : 500} 32px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(t.label, x + tw / 2, y + 34, tw - 20); c.textAlign = 'left';
      this.tabRects.push([x, y, x + tw, y + 66]);
    });
    // the scroll bar, and "more below"
    if (this.contentH > VIEW + 1) {
      c.fillStyle = 'rgba(80,68,44,0.15)'; c.fillRect(W - 26, HEAD, 10, VIEW);   // its track (the thumb: _bars)
      if (more) { c.fillStyle = INK.soft; c.font = `500 26px ${FONT}`; c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText('more below ▾', W - 48, H - FOOT - 18); c.textAlign = 'left'; }
    }
    // the controls' line, and its buttons on the right (2026-11-30: for hands, and for a controller's ray: ◂ ▸ the pages,
    // ▴ ▾ a screen up or down, Close; pointed at, then the trigger or a pinch)
    c.fillStyle = 'rgba(80,68,44,0.1)'; c.fillRect(20, H - FOOT, W - 40, 2);
    // (r33, 2026-12-09; note_by: claude; the author asked for it) Exit VR, on the notebook and on the Menu before it, when the game
    // offers it (exitVR: the headset page): the session ends as the page's own Exit VR button ends it, nothing reloaded or reset
    const BT = [...(this.exitVR ? [['exit', 'Exit VR']] : []), ['prev', '◂'], ['up', '▴'], ['down', '▾'], ['next', '▸'], ['close', 'Close']];
    let bx = W - PAD; this.btnRects = [];
    for (const [id, lab] of [...BT].reverse()) {
      const wide = id === 'close' || id === 'exit', bw = id === 'exit' ? 180 : id === 'close' ? 150 : 84, x0 = bx - bw - (id === 'exit' ? 14 : 0), y0 = H - FOOT + 10, hv = this.hover?.btn === id;
      c.fillStyle = hv ? INK.hover : INK.tabOff; c.beginPath(); c.roundRect(x0, y0, bw, FOOT - 18, 14); c.fill();
      if (id === 'exit') { c.strokeStyle = INK.ink; c.lineWidth = 2; c.stroke(); }
      c.fillStyle = INK.ink; c.font = `600 ${wide ? 30 : 36}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(lab, x0 + bw / 2, y0 + (FOOT - 18) / 2); c.textAlign = 'left';
      this.btnRects.push([id, x0, y0, x0 + bw, y0 + FOOT - 18]); bx = x0 - 10;
    }
    c.fillStyle = INK.soft; c.font = `400 26px ${FONT}`; c.textBaseline = 'middle';
    c.fillText(this.exitVR ? 'Sticks ◂ ▸ pages, ▴ ▾ scroll  ·  point and press  ·  B or Y: close' : 'Either stick ◂ ▸ the pages, ▴ ▾ scroll  ·  point: a tab, a place, a button  ·  B or Y: close', PAD, H - FOOT / 2, bx - PAD - 16);
    this.sheet.tex.needsUpdate = true;
  }

  // ---- each frame while open: the stick, the pointer; and the page read again when the notebook's DOM changed ----
  // input: { tabStep: -1 | 0 | 1 (the right stick's flick), scroll: -1..1 (the right stick held up / down), dt }
  update(camera, dt, { tabStep = 0, scroll = 0 } = {}, ray = null) {
    if (!this.open) return;
    if (tabStep) this._goTab(this.tab + tabStep);
    if (Math.abs(scroll) > 0.2) { this.scroll = Math.max(0, Math.min(this.contentH - VIEW, this.scroll + scroll * 900 * dt)); this._drawPage(); }
    this.readT += dt; if (this.readT > 0.5) { this.readT = 0; this._read(); }
    if (this.tabs[this.tab]?.id === 'map' && this.mapAge < 6 && (this.mapAge += dt) >= this.mapNext) { this.mapNext += 1.5; this.pageDirty = true; this._read(true); }   // the map's images may arrive after it opens: drawn again for its first seconds
    this.hover = this._hit(ray);
    this._drawSheet(); this._bars();
  }
  // the thumb on its track, and the shade over the place pointed at (sheet pixels -> the group's metres)
  _bars() {
    const at = (x, y) => [(x - W / 2) * PX, (H / 2 - y) * PX];
    const long = this.contentH > VIEW + 1; this.thumb.visible = long;
    if (long) {
      const th = Math.max(60, VIEW * VIEW / this.contentH), ty = HEAD + (VIEW - th) * this.scroll / (this.contentH - VIEW), [x, y] = at(W - 21, ty + th / 2);
      this.thumb.position.set(x, y, 0.003); this.thumb.scale.set(10 * PX, th * PX, 1);
    }
    const b = this.hover?.b, top = b ? HEAD + b.y - this.scroll : 0, on = !!b && top + b.h > HEAD && top < H - FOOT;
    this.shade.visible = on;
    if (on) { const y0 = Math.max(HEAD, top - 4), y1 = Math.min(H - FOOT, top + b.h + 4), [x, y] = at(W / 2, (y0 + y1) / 2); this.shade.position.set(x, y, 0.003); this.shade.scale.set(CW * PX, (y1 - y0) * PX, 1); }
  }
  // where the ray meets the sheet: { point, tab } or { point, b: a block to act on } or { point } (on the sheet), or null
  _hit(ray) {
    if (!ray || !this.open) return null;
    this.group.updateMatrixWorld(true);
    const h = new THREE.Raycaster(ray.o, ray.d, 0, 4).intersectObject(this.sheet.mesh, false)[0];
    if (!h?.uv) return null;
    const x = h.uv.x * W, y = (1 - h.uv.y) * H;
    const ti = (this.tabRects || []).findIndex(([a, b, c, d]) => x >= a && x <= c && y >= b && y <= d);
    if (ti >= 0) return { point: h.point, tab: ti };
    const bt = (this.btnRects || []).find(([, a, b, c, d]) => x >= a - 4 && x <= c + 4 && y >= b - 6 && y <= d + 6);
    if (bt) return { point: h.point, btn: bt[0] };
    if (y >= HEAD && y <= H - FOOT && x >= PAD && x <= W - PAD) {
      const cy = this.scroll + (y - HEAD), b = this.blocks.find((q) => q.act && cy >= q.y - 4 && cy <= q.y + q.h + 4);
      if (b) return { point: h.point, b };
    }
    return { point: h.point };
  }
  hit(ray) { return this.open ? this._hit(ray) : null; }
  // (Quest r5, the checks) the world point of the row whose text is t (scrolled into view first), for a real ray to aim at
  rowPoint(t) {
    if (!this.open) return null;
    const b = this.blocks.find((q) => q.act && q.t === t); if (!b) return null;
    const cy = b.y + b.h / 2;
    if (cy < this.scroll + 20 || cy > this.scroll + VIEW - 20) { this.scroll = Math.max(0, Math.min(Math.max(0, this.contentH - VIEW), cy - VIEW / 2)); this._drawPage(); this._bars?.(); }
    const x = PAD + (b.x || 0) + 60, y = HEAD + (cy - this.scroll);   // sheet pixels
    this.group.updateMatrixWorld(true);
    return this.sheet.mesh.localToWorld(new THREE.Vector3((x / W - 0.5) * SHEET_M, (0.5 - y / H) * SHEET_M * H / W, 0)).toArray();
  }
  // the trigger: the tab or the place under the ray
  // returns true when it acted, 'close' when its Close button was taken (the game shuts the notebook)
  click(ray) {
    const h = this._hit(ray); if (!h) return false;
    if (h.tab != null) { if (h.tab !== this.tab) this._goTab(h.tab); return true; }
    if (h.btn) {
      if (h.btn === 'close') return 'close';
      if (h.btn === 'exit') return 'exitvr';   // (r33) the game ends the session (test_scene uiConfirm)
      if (h.btn === 'prev' || h.btn === 'next') { this._goTab(this.tab + (h.btn === 'next' ? 1 : -1)); return true; }
      this.scroll = Math.max(0, Math.min(Math.max(0, this.contentH - VIEW), this.scroll + (h.btn === 'down' ? 1 : -1) * VIEW * 0.8)); this._drawPage(); this._bars(); return true;
    }
    if (h.b?.act?.details) { const d = h.b.act.details; d.open = !d.open; this.pageDirty = true; this._read(true); return true; }
    if (h.b?.act?.fn) { h.b.act.fn(); return 'film'; }
    return false;
  }
  // what it shows, for the checks
  state() {
    const t = this.tabs[this.tab];
    return { open: this.open, tab: t?.id || null, tabs: this.tabs.map((x) => x.id), scroll: Math.round(this.scroll), contentH: this.contentH, view: VIEW,
      blocks: this.blocks.length, text: this.blocks.filter((b) => b.t).map((b) => b.t).slice(0, 80), img: this.blocks.some((b) => b.k === 'img'),
      toggles: this.blocks.filter((b) => b.k === 'toggle').map((b) => [b.t, b.s]), draws: { ...this.draws }, hover: this.hover ? (this.hover.tab != null ? 'tab:' + this.hover.tab : this.hover.btn ? 'btn:' + this.hover.btn : this.hover.b ? 'place:' + this.hover.b.t : 'sheet') : null,
      buttons: (this.btnRects || []).map(([id, a, b, c, d]) => [id, a, b, c, d]) };
  }
  // the page's canvas as it stands (the checks' PNG): the window shown
  pageCanvas() {
    const c = document.createElement('canvas'); c.width = CW; c.height = VIEW;
    c.getContext('2d').drawImage(this.page.canvas, 0, this.scroll - this.chunkTop, CW, VIEW, 0, 0, CW, VIEW); return c;
  }
}
