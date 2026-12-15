// The key map (the author, 2026-11-16: "key map small is in the game, and opening notebook there's a tab for big
// version. I will edit the look of it later but add it to game from the mockup we have"). gp-nt-code, note_by: claude.
//
// - The SMALL map: a disc bottom right while playing, your position and heading live, in the era's look (1982: the warm
//   hand-drawn map; the present: the survey map with what changed). Rotates with you (heading up), as the mockup's v3.
// - The BIG map: the notebook's Map tab (renderFull): the journey, the key, English + 中文 where a name is known.
//
// Ported from the mockup work/mockup/keymap/index_v3.html (v3, 2026-11-15): drawLabels, drawArrow, drawStops,
// renderHud (the small map), renderMapPage + legend (the big map), lifted and tidied, the look unchanged.
// The map's base (everything under the labels, stops and arrow) is pre-rendered by tools/keymap/bake.py into
// game/assets/keymap/ (images + keymap.json); only the labels, stops, journey and the arrow are drawn here.
// Every colour, font and size: game/ui_style.yaml, keymap: (the base's colours there are baked: re-run the bake).
//
// The way to the goal (the author, 2026-11-27, after presenting: "it was difficult to find out what to do ... maybe a more
// obvious path where to go like gta on the keymap? for non gamers?"): while a goal is shown (setGoal), the map asks
// keymap.routeFor(from, to) for the way there along where the player can walk (game/src/navroute.js, handed in by the game)
// and draws it as a plan mark from your arrow to the goal, on the small map and in the Map tab's inset; the part walked
// is gone; past the disc's rim it ends in the rim pointer with the walking distance left. No route: the pin and the
// pointer as before. Style: ui_style.yaml keymap.route (three line styles to choose from, ?routestyle=a|b|c).
//
// Cost: the small map redraws at most keymap.minimap.redraw_hz times a second and only when the player moved or
// turned: one image blit (a sharp tile around the stop, else the whole map's image) plus a few labels.
import { loadJson } from './style.js';
import { drawGoalMark } from './goalmark.js?v=20261128a';   // the goal's mark, shared with the heading strip (2026-11-28)
import { SitePlan, PAD as SP_PAD } from './siteplan.js?v=20261128o';
import { StlPlan } from './stlplan.js?v=20261125a';   // Shek Tsai Leng's key map as a site plan, option A (the author, 2026-11-25)   // the small map as a site plan near the welfare centre (2026-11-17)

const ERA_LINE = { '1982-12': 'December 1982', present: 'The present · c. 2024' };
const PAD = 30;   // room round the disc for its rim, shadow and north badge
const LAYOUT = { w: 1528, h: 792, mx: 30, my: 4 };   // the big map's page, as the mockup's (shrunk to fit)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class KeyMap {
  // opts: { style (ui_style.yaml), base: URL of game/assets/keymap/ }
  static async create(stage, opts) {
    const km = new KeyMap(stage, opts);
    try { await km.init(); return km; } catch (e) {
      console.warn(`key map off: ${e.message}`);   // e.g. the map's files are not in this build
      km.destroy();
      return null;
    }
  }

  constructor(stage, { style, base }) {
    this.stage = stage;
    this.cfg = style.keymap;
    if (!this.cfg) throw new Error('ui_style.yaml has no keymap section');
    this.base = base;
    this.era = '1982-12';
    this.imgs = {};          // file -> HTMLImageElement (decoded), or a Promise while loading
    this.on = true;          // the show / hide key
    this.paused = false;     // the notebook or a memory is open
    this.pos = [0, 0]; this.hdg = 0;
    this.dirty = true; this.last = 0;
    this.drawn = null;       // what was last drawn: [x, y, hdg, era]
    this.place = null;
    // the way to the goal (2026-11-27). routeFor(from [x, z], to [[x, z], ...]) -> [[x, z], ...] | { pts, len_m, to } | null,
    // or a Promise of one (three.js metres); routeDest(goal) -> [[x, z], ...]: where the goal really is when its pts are a
    // way point (optional; goal.dest does the same); routeDebug() -> navroute's debug() for the Map tab (?route=1)
    this.routeFor = null; this.routeDest = null; this.routeDebug = null;
    this.route = null;       // { pts: [[x, y] map metres], cum: [m], len, to, hint }
    this.pos3 = [0, 0];
    this._rt = { key: null, name: null, asked: 0, tick: 0, n: 0, pending: false, fails: 0 };
  }

  async init() {
    this.data = await loadJson(new URL('keymap.json', this.base));
    // the Main Block's room plan, 1982 (tools/keymap/rooms_from_spec.py; 2026-11-17): drawn on the small map; optional
    this.rooms = await loadJson(new URL('rooms_1982.json', this.base)).catch(() => null);
    // the ground near the site as crisp shapes (tools/keymap/ground_near_site.py; 2026-11-17): the base image is too coarse at 20 m
    this.ground = await loadJson(new URL('ground.json', this.base)).catch(() => null);
    // the site plan (the author, 2026-11-17: option A of work/mockup/keymap_siteplan/, north up): drawn instead of the plain
    // small map within keymap.siteplan.coverage_m of the site; the plain map elsewhere (Shek Tsai Leng, ...)
    const spd = this.cfg.siteplan ? await loadJson(new URL('siteplan.json', this.base)).catch(() => null) : null;
    if (spd) {
      const er = (era) => { const C = this.pal(era); return { arrow: C.arrow, green: C.green, rimbg: C.base.bg }; };
      this.siteplan = new SitePlan(spd, { style: this.cfg.siteplan, fonts: { serif: this.cfg.font_serif, sans: this.cfg.font_sans },
        marks: { shared: this.cfg.shared, eras: { '1982-12': er('1982-12'), present: er('present') } } });
      this.siteCentre = spd.near || [305, 1150];
    }
    // Shek Tsai Leng as a site plan (the author, 2026-11-25: "use A important to be able to see where to go for this epoch"):
    // the walk ground the lightest fill, drawn instead of the plain base within keymap.stlplan.coverage_m (present only)
    const stl = this.cfg.stlplan ? await loadJson(new URL('stl_plan.json', this.base)).catch(() => null) : null;
    if (stl) this.stlplan = new StlPlan(stl, this.cfg.stlplan);
    const M = this.cfg.minimap, R = M.radius_px;
    this.size = 2 * (R + PAD);
    const cv = this.cv = document.createElement('canvas');
    cv.className = 'km-mini';
    Object.assign(cv.style, { width: `${this.size}px`, height: `${this.size}px`, right: `${M.right_px - PAD}px`, bottom: `${M.bottom_px - PAD}px` });
    this.cap = document.createElement('div'); this.cap.className = 'km-cap';
    Object.assign(this.cap.style, { right: `${M.right_px + R - 170}px`, top: `calc(100% - ${M.bottom_px - 14}px)` });
    this.cap.innerHTML = '<small></small><span></span>';
    this.credit = document.createElement('div'); this.credit.className = 'km-credit';
    for (const [k, v] of Object.entries({ 'cap-size': `${M.caption_size_px}px`, 'cap-colour': M.caption_colour, 'cap-shadow': M.caption_shadow,
      'credit-size': `${M.credit_size_px}px`, 'credit-width': `${M.credit_width_px}px`, 'credit-colour': M.credit_colour, 'credit-shadow': M.credit_shadow,
      serif: this.cfg.font_serif, sans: this.cfg.font_sans })) this.stage.style.setProperty(`--km-${k}`, v);
    this.stage.append(cv, this.cap, this.credit);
    // the canvas text needs its fonts loaded before the first draw (else a fallback face is measured and kept)
    const f = this.cfg, sample = 'Ho Sheung Heung 河上鄉何東夫人醫局石仔嶺雙魚河青山公路 0123456789';
    await Promise.race([
      Promise.all([`16px ${f.font_serif}`, `italic 12px ${f.font_serif}`, `12px ${f.font_sans}`, `500 12px ${f.font_sans}`].map(x => document.fonts.load(x, sample).catch(() => null))),   // a font that fails: the fallback face, not no map
      new Promise(r => setTimeout(r, 3000)),
    ]);
    this._show();   // the images load at the game's first setEra (only that era's)
  }

  destroy() { for (const el of [this.cv, this.cap, this.credit]) el?.remove(); document.body.classList.remove('km-on'); }

  // ---------------------------------------------------------------- state
  pal(era = this.era) { return this.cfg[era] || this.cfg['1982-12']; }
  get visible() { return this.on && !this.paused; }

  setEra(era) {
    this.eraSet = true;
    this.era = this.data.bases[era] ? era : '1982-12';
    const B = this.data.bases[this.era];
    for (const b of [B.full, ...B.tiles]) this._img(b.file);
    const C = this.data.credits;
    // the author, 2026-11-17: one line in small-map mode pointing to the full credit (on the Map tab and the credits page)
    const ptr = this.cfg.minimap.credit_pointer;
    this.credit.textContent = ptr ? ptr[this.era === 'present' ? 'present' : '1982'] || ptr['1982'] : C.csdi_short + (this.era === 'present' ? ' ' + C.osm : '');
    this.cap.querySelector('small').textContent = ERA_LINE[this.era] || '';
    this.place = undefined;
    this.dirty = true;
    if (this.route) this.route = null;   // the other era's ground: asked again
    this._rt.key = null;
    this._show();
  }

  _img(file) {
    if (this.imgs[file]) return this.imgs[file] instanceof Promise ? null : this.imgs[file];
    const im = new Image();
    im.src = new URL(file, this.base).href;
    this.imgs[file] = im.decode().then(() => { this.imgs[file] = im; this.dirty = true; if (this.onFullReady) this.onFullReady(); })
      .catch(() => { console.warn(`key map: cannot load ${file}`); this.imgs[file] = null; });
    return null;
  }

  toggle() { this.on = !this.on; this.dirty = true; this._show(); return this.on; }
  // the scene's walk area per era, in map metres (the author, 2026-11-17: the walk area is what the small map is for, so
  // frame it: "the main buildings are there in bigger scope to see closer"; the area itself is not drawn; for the present's
  // Shek Tsai Leng the walk ground is drawn as the lightest fill (the author, 2026-11-25: 'use A important to be able to see
  // where to go for this epoch'); was: not drawn: stlplan.js, keymap.stlplan). With a walk
  // area the disc shows that area, north up, at the scale that fits it, and your arrow moves inside; without one (Shek
  // Tsai Leng so far) the disc follows you as before
  setBounds(b) {
    const M = this.cfg.minimap;
    this.frameBy = {};
    for (const [ep, P] of Object.entries(b || {})) {
      if (!P || P.length < 3) continue;
      const xs = P.map(p => p[0]), ys = P.map(p => p[1]), span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
      // the walk area framed: its box's centre, its longer side plus a margin, north up; you move inside it
      (this.frameBy ||= {})[ep] = { c: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], across: span * (M.frame_margin ?? 1.12) };
    }
    this.dirty = true;
  }
  setPaused(p) { if (p !== this.paused) { this.paused = p; this.dirty = true; this._show(); } }
  _show() {
    const v = this.visible;
    for (const el of [this.cv, this.cap, this.credit]) el.style.display = v ? '' : 'none';   // inline: a page's own "#stage canvas" rule outranks [hidden]
    document.body.classList.toggle('km-on', v);
  }

  // three.js player position (x east, z south of the shared origin, CLAUDE.md 5) and yaw (bearing = -yaw) -> map metres
  _pose(pos, yaw) {
    const D = this.data, o = D.origin, e = D.extent;
    this.pos = [pos.x + o.E - e.E0, e.N1 - o.N + pos.z];
    this.pos3 = [pos.x, pos.z];
    let h = -yaw % (2 * Math.PI); if (h < 0) h += 2 * Math.PI;
    this.hdg = h;
  }

  // every frame from the game loop; draws only when something changed, at most redraw_hz times a second
  update(pos, yaw, paused = false, maxRedrawHz = Infinity) {
    if (!this.eraSet) this.setEra(this.era);
    this.setPaused(paused);
    this._pose(pos, yaw);
    const now = performance.now();
    this._routeTick(now);   // the way to the goal: asked for here (also while the notebook's Map tab is open)
    if (!this.visible) return;
    // The VR dock samples this canvas at 5 Hz; paint no faster than the visible consumer.
    // Pose and route calculations above still run every frame; desktop callers keep their configured rate.
    const redrawHz = Math.min(this.cfg.minimap.redraw_hz || 15, maxRedrawHz > 0 ? maxRedrawHz : Infinity);
    if (now - this.last < 1000 / redrawHz) return;
    const d = this.drawn, [x, y] = this.pos;
    const moved = !d || d[3] !== this.era || Math.hypot(x - d[0], y - d[1]) > 0.08 || Math.abs(Math.atan2(Math.sin(this.hdg - d[2]), Math.cos(this.hdg - d[2]))) > 0.004;
    if (!moved && !this.dirty) return;
    this.last = now; this.dirty = false;
    this.drawn = [x, y, this.hdg, this.era];
    this.drawMini();
  }

  // the stop you are at: inside its circle plus place_reach_m, the nearest
  stopHere(era = this.era) {
    const [x, y] = this.pos, reach = this.cfg.minimap.place_reach_m ?? 60;
    let best = null;
    for (const o of this.data.stops[era] || []) {
      const d = Math.hypot(o.at[0] - x, o.at[1] - y);
      if (d <= o.r + reach && (!best || d < best.d)) best = { ...o, d };
    }
    return best;
  }

  state() {   // headless checks
    const D = this.data, [x, y] = this.pos;
    return { era: this.era, visible: this.visible, map_xy: [+x.toFixed(2), +y.toFixed(2)], E: +(x + D.extent.E0).toFixed(2), N: +(D.extent.N1 - y).toFixed(2),
      bearing_deg: +(this.hdg * 180 / Math.PI).toFixed(1), here: this.stopHere()?.name || null,
      route: this.route ? { points: this.route.pts.length, len_m: +this.route.len.toFixed(1), left_m: +(this._routeTrim()?.left ?? 0).toFixed(1), off_m: +this._routeNear().d.toFixed(2), style: this._routeStyle()?.id } : (this._rt.pending ? 'searching' : null),
      images: Object.fromEntries(Object.entries(this.imgs).map(([k, v]) => [k, v instanceof Promise ? 'loading' : v ? `${v.naturalWidth}x${v.naturalHeight}` : 'failed'])) };
  }

  // ---------------------------------------------------------------- drawing helpers (lifted from the mockup)
  _font(kind, k, era) {
    const C = this.pal(era), t = C.labels[kind] || C.labels.area, fam = C.font === 'sans' ? this.cfg.font_sans : this.cfg.font_serif;
    const colour = { village: C.label, stop: C.stop_label, road: C.label2, water: C.water_label, poi: C.poi_label, change: C.change_label, view: C.view_label }[kind] || C.area;
    return [`${t.style ? t.style + ' ' : ''}${Math.round(t.size * k)}px ${fam}`, colour, t.track || 0];
  }
  _text(l, lang) {
    if (lang === 'en' || !l.zh) return [l.text];
    if (lang === 'zh') return [l.zh];
    return l.kind === 'road' || l.kind === 'water' ? [`${l.text}  ${l.zh}`] : [l.text, l.zh];
  }
  drawLabels(ctx, items, proj, k, rot, clipFn, era, lang, placed = []) {
    const C = this.pal(era);
    items.sort((a, b) => b.pr - a.pr);
    for (const l of items) {
      const [sx, sy] = proj(l.at);
      if (clipFn && !clipFn(sx, sy)) continue;
      const [font, colour, track] = this._font(l.kind, k, era);
      ctx.font = font; ctx.letterSpacing = `${track}em`;
      const lines = this._text(l, lang), lh = parseFloat(font.match(/([\d.]+)px/)[1]) * 1.25;
      const w = Math.max(...lines.map(t => ctx.measureText(t).width)), h = lh * lines.length;
      let ang = (l.angle || 0) * Math.PI / 180 + (l.kind === 'road' || l.kind === 'water' ? rot : 0);
      while (ang > Math.PI / 2) ang -= Math.PI; while (ang < -Math.PI / 2) ang += Math.PI;
      const cw = Math.abs(w * Math.cos(ang)) + Math.abs(h * Math.sin(ang)), ch = Math.abs(w * Math.sin(ang)) + Math.abs(h * Math.cos(ang));
      const ox = l.align === 'left' ? cw / 2 : 0;
      const box = [sx + ox - cw / 2 - 3, sy - ch / 2 - 2, sx + ox + cw / 2 + 3, sy + ch / 2 + 2];
      if (placed.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
      if (clipFn && !(clipFn(box[0], box[1]) && clipFn(box[2], box[3]) && clipFn(box[0], box[3]) && clipFn(box[2], box[1]))) continue;
      placed.push(box);
      ctx.save(); ctx.translate(sx + ox, sy); ctx.rotate(ang); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      lines.forEach((t, i) => { const y = (i - (lines.length - 1) / 2) * lh; ctx.lineWidth = 3.2; ctx.strokeStyle = C.halo; ctx.lineJoin = 'round'; ctx.strokeText(t, 0, y); ctx.fillStyle = colour; ctx.fillText(t, 0, y); });
      ctx.restore();
    }
    ctx.letterSpacing = '0px';
    return placed;
  }
  drawPoi(ctx, x, y, k = 1) {
    const S = this.cfg.shared;
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, 7); ctx.fillStyle = S.poi_disc; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = S.poi_mark; ctx.stroke();
    ctx.fillStyle = S.poi_mark; ctx.beginPath(); ctx.moveTo(-4.2, -0.5); ctx.lineTo(0, -4); ctx.lineTo(4.2, -0.5); ctx.closePath(); ctx.fill(); ctx.fillRect(-2.8, -0.5, 5.6, 3.8);
    ctx.restore();
  }
  drawTree(ctx, x, y, k = 1) {   // the tall tree (LandsD crown top, docs/hsh_scene_brief.md)
    const S = this.cfg.shared;
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    ctx.beginPath(); ctx.arc(0, 0, 8, 0, 7); ctx.fillStyle = S.tree_disc; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = S.poi_mark; ctx.stroke();
    ctx.fillStyle = S.poi_mark; ctx.beginPath(); ctx.arc(0, -1.6, 3.6, 0, 7); ctx.fill(); ctx.fillRect(-0.9, 1, 1.8, 4);
    ctx.restore();
  }
  drawArrow(ctx, x, y, ang, k, era) {   // you are here, with a soft view cone
    const S = this.cfg.shared, C = this.pal(era);
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 58 * k); g.addColorStop(0, S.arrow_cone); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 58 * k, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.scale(k, k); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(8.5, 10); ctx.lineTo(0, 4.5); ctx.lineTo(-8.5, 10); ctx.closePath();
    ctx.fillStyle = C.arrow; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = S.arrow_edge; ctx.stroke();
    ctx.restore();
  }
  drawStops(ctx, list, proj, s, era) {
    const C = this.pal(era), S = this.cfg.shared, survey = C.font === 'sans';
    // the map jumps, dotted, between the circles' edges so they don't run through what is inside a stop
    ctx.save(); ctx.setLineDash([2, 6]); ctx.lineCap = 'round'; ctx.lineWidth = C.journey_width; ctx.strokeStyle = C.journey;
    for (let i = 1; i < list.length; i++) {
      const [ax, ay] = proj(list[i - 1].at), [bx, by] = proj(list[i].at);
      const d = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / d, uy = (by - ay) / d, ra = list[i - 1].r * s + 6, rb = list[i].r * s + 6;
      ctx.beginPath(); ctx.moveTo(ax + ux * ra, ay + uy * ra); ctx.lineTo(bx - ux * rb, by - uy * rb); ctx.stroke();
    }
    ctx.restore();
    for (const o of list) {
      const [x, y] = proj(o.at);
      ctx.beginPath(); ctx.arc(x, y, o.r * s, 0, 7);
      if (survey) { ctx.lineWidth = 5.5; ctx.strokeStyle = S.stop_casing; ctx.stroke(); ctx.lineWidth = 2.6; ctx.strokeStyle = C.green; ctx.stroke(); }
      else { ctx.lineWidth = 1.7; ctx.strokeStyle = C.green; ctx.stroke(); if (C.stop_ring_glow) { ctx.lineWidth = 6; ctx.strokeStyle = C.stop_ring_glow; ctx.stroke(); } }
      const bx = x - o.r * s * 0.707, by = y - o.r * s * 0.707;
      ctx.beginPath(); ctx.arc(bx, by, survey ? 12.5 : 11, 0, 7); ctx.fillStyle = o.here ? C.arrow : C.green; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = S.badge_text; ctx.stroke();
      ctx.fillStyle = S.badge_text; ctx.font = `600 12px ${this.cfg.font_sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(o.n), bx, by + 0.5);
    }
  }
  nearestOnLines(lines, px, py) {
    let best = null;
    for (const l of lines) for (let i = 1; i < l.length; i++) {
      const [x0, y0] = l[i - 1], [x1, y1] = l[i], dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L2)), x = x0 + t * dx, y = y0 + t * dy, d = Math.hypot(x - px, y - py);
      if (!best || d < best.d) { let a = Math.atan2(dy, dx) * 180 / Math.PI; if (a > 90) a -= 180; if (a < -90) a += 180; best = { d, at: [x, y], angle: a }; }
    }
    return best;
  }

  // the era's base images, drawn in map metres (the context already transformed): within (x0, y0)-(x1, y1) only
  drawBase(ctx, x0, y0, x1, y1) {
    const B = this.data.bases[this.era];
    ctx.fillStyle = this.pal().base.bg; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    const part = (b) => {
      const im = this._img(b.file); if (!im) return;
      const ax = Math.max(x0, b.x0), ay = Math.max(y0, b.y0), bx = Math.min(x1, b.x0 + b.w_m), by = Math.min(y1, b.y0 + b.h_m);
      if (ax >= bx || ay >= by) return;
      const k = im.naturalWidth / b.w_m;
      ctx.drawImage(im, (ax - b.x0) * k, (ay - b.y0) * k, (bx - ax) * k, (by - ay) * k, ax, ay, bx - ax, by - ay);
    };
    const covers = (b) => this.imgs[b.file] && !(this.imgs[b.file] instanceof Promise) && b.x0 <= x0 && b.y0 <= y0 && b.x0 + b.w_m >= x1 && b.y0 + b.h_m >= y1;
    const tile = B.tiles.find(covers);
    if (tile) { part(tile); return; }
    part(B.full);
    for (const t of B.tiles) part(t);
  }

  // the ground near the site (the author, 2026-11-17: "it's reading as empty. the artistic style of green we have are
  // hardly shown"): the layers under the baked base, drawn crisp at the small map's zoom in the era's own palette.
  // 1982: woods, fields, yards, the traced ground surfaces, water, single trees, roads, tracks, paths, streams.
  // Present: the LandsD trees' crowns, the paddy ring and the eco pond (named), the gravel paths
  drawGround(ctx, proj, s, era) {
    const G = this.ground[era], C = this.pal(era), B = C.base || {}, St = this.cfg.minimap.ground || {};
    const path = (poly) => { ctx.beginPath(); for (const ring of (Array.isArray(poly[0][0]) ? poly : [poly])) { ring.forEach((p, i) => { const [x, y] = proj(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); } };
    const fillAll = (list, fill, edge, ew = 1) => { if (!list?.length) return; ctx.beginPath();
      for (const poly of list) for (const ring of (Array.isArray(poly[0][0]) ? poly : [poly])) { ring.forEach((p, i) => { const [x, y] = proj(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); }
      ctx.fillStyle = fill; ctx.fill('evenodd'); if (edge) { ctx.lineWidth = ew; ctx.strokeStyle = edge; ctx.stroke(); } };
    const lines = (list, colour, wFn, cap = 'round') => { ctx.save(); ctx.lineCap = cap; ctx.lineJoin = 'round'; ctx.strokeStyle = colour;
      for (const l of list || []) { ctx.lineWidth = wFn(l); for (const c of l.c) { ctx.beginPath(); c.forEach((p, i) => { const [x, y] = proj(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.stroke(); } }
      ctx.restore(); };
    const crowns = (list, fill, edge) => { ctx.beginPath(); for (const [x0, y0, r] of list || []) { const [x, y] = proj([x0, y0]); ctx.moveTo(x + r * s, y); ctx.arc(x, y, r * s, 0, 7); }
      ctx.fillStyle = fill; ctx.fill('nonzero'); if (edge) { ctx.lineWidth = 1; ctx.strokeStyle = edge; ctx.stroke(); } };
    ctx.save();
    if (era === '1982-12') {
      fillAll(G.fields, B.fields || '#e7ebd1', B.fields_edge);
      fillAll(G.scrub, B.scrub || '#cfe0b9');
      fillAll(G.yards, B.yards || '#ede8de');
      const sf = (k) => (G.surfaces || []).filter(x => k(x)).map(x => x.poly);
      fillAll(sf(x => /concrete|paving|asphalt|tar/i.test(x.surface || '') || x.kind === 'road'), St.hard_82 || '#e2ddd2', St.hard_edge_82 || '#cbc3b4');
      fillAll(sf(x => /yard/i.test(x.kind || '')), B.yards || '#ede8de', St.hard_edge_82 || '#cbc3b4');
      fillAll(sf(x => /footpath/i.test(x.kind || '')), St.path_82 || '#e8dfcd', St.hard_edge_82 || '#cbc3b4');
      fillAll(G.water, B.water || '#aed0e3', B.water_edge);
      lines(G.streams, B.water_edge || '#93bdd6', () => Math.max(1.5, 1.2 * s));
      lines(G.roads, B.road_casing || '#cdc7bc', (l) => (l.w || 4) * s + 2); lines(G.roads, B.road || '#fff', (l) => (l.w || 4) * s);
      lines(G.tracks, B.road_casing || '#cdc7bc', (l) => Math.max(1.5, (l.w || 2.5) * s));
      lines(G.paths, B.path || '#b6ab96', (l) => Math.max(1.2, (l.w || 1.5) * s * 0.6));
      fillAll(G.wood, B.wood || '#b9d3a3', B.wood_edge, 1.2);
      crowns(G.trees, B.wood || '#b9d3a3', B.wood_edge);
    } else {
      crowns(G.trees, (C.legend || {}).woodland || '#b2dbba', null);   // one merged canopy under the rest (overlapping rings read as clutter)
      lines(G.paths, St.gravel_edge || '#cfc8b8', (l) => (l.w || 1.4) * s + 2); lines(G.paths, St.gravel || '#ebe5d8', (l) => (l.w || 1.4) * s);
      fillAll((G.water || []).map(w => w.poly), B.water || '#aadaff', St.water_edge_p || '#7fb8e0', 1.4);
    }
    ctx.restore();
    // the gardens' named water (present): its name beside it, where it fits in the disc
    if (era === 'present') {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `500 10px ${this.cfg.font_sans}`;
      for (const w of G.water || []) {
        if (!w.label) continue;
        const xs = w.poly.map(p => p[0]), ys = w.poly.map(p => p[1]);
        const [x, y] = proj([(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]);
        const t = w.zh ? `${w.label} ${w.zh}` : w.label;
        ctx.lineWidth = 3; ctx.strokeStyle = C.halo; ctx.strokeText(t, x, y); ctx.fillStyle = C.water_label || '#3b7cc4'; ctx.fillText(t, x, y);
      }
      ctx.restore();
    }
  }

  // the Main Block's rooms (the author, 2026-11-17: "see the individual rooms in the main building"): each room filled
  // and outlined, the interior walls at their thickness, the doorways left open, a short name where it fits.
  // Names and sizes: HIA Fig 15 through the archive model (rooms_1982.json). Style: ui_style.yaml keymap.minimap.rooms
  drawRooms(ctx, proj, s, inDisc = () => true) {
    const R = this.rooms, St = this.cfg.minimap.rooms || {};
    const path = (P) => { ctx.beginPath(); P.forEach((p, i) => { const [x, y] = proj(p); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }); ctx.closePath(); };
    // the other buildings first (2026-11-17: "are the other buildings ever shown"): the site's (bungalow, latrine, walkway,
    // long block) and the neighbours' footprints, filled grey with a plain outline: seen, not entered
    ctx.save(); ctx.lineJoin = 'miter';
    for (const b of R.buildings || []) {
      path(b.poly); ctx.fillStyle = b.kind === 'site' ? (St.other_fill || '#d9d1c2') : (St.village_fill || '#e3ddd1'); ctx.fill();
      ctx.lineWidth = St.other_px ?? 1.2; ctx.strokeStyle = St.other_wall || '#9b8e79'; ctx.stroke();
    }
    ctx.restore();
    ctx.save(); ctx.lineJoin = 'miter';
    for (const r of R.rooms) { path(r.poly); ctx.fillStyle = St.fill || 'rgba(252, 249, 241, 0.96)'; ctx.fill(); }
    ctx.strokeStyle = St.wall || '#7b6b55';
    for (const r of R.rooms) { path(r.poly); ctx.lineWidth = St.outline_px ?? 1.6; ctx.stroke(); }
    for (const w of R.walls) {
      const [x0, y0] = proj(w.line[0]), [x1, y1] = proj(w.line[1]);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineWidth = Math.max(1.2, w.t * s); ctx.stroke();
    }
    // doorways: the wall cut away (the room's fill drawn over it), interior and outer
    ctx.strokeStyle = St.fill || 'rgba(252, 249, 241, 0.96)'; ctx.lineCap = 'butt';
    const cut = (d, wpx) => { const [x0, y0] = proj(d.from), [x1, y1] = proj(d.to); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineWidth = wpx; ctx.stroke(); };
    for (const w of R.walls) for (const d of w.doors) cut(d, Math.max(1.2, w.t * s) + 2);
    for (const d of R.doors) cut(d, (St.outline_px ?? 1.6) + 2.5);
    ctx.restore();
    // names, upright, where the room is wide enough on screen
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${St.label_weight || 500} ${St.label_px || 10.5}px ${this.cfg.font_sans}`;
    const lh = (St.label_px || 10.5) * 1.15, placed = [];
    // the rooms the player goes into first, so they keep their names when space is short
    const rank = (r) => { const i = (St.first || []).indexOf(r.label); return i < 0 ? 99 : i; };
    // the rooms named for 1982 (a room without one is drawn, not named), then the other buildings' names
    const named = [...R.rooms.filter(r => r.label), ...(R.buildings || []).filter(b => b.label).map(b => {
      const xs = b.poly.map(p => p[0]), ys = b.poly.map(p => p[1]);
      return { label: b.label, centre: [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], w_m: Math.max(...xs) - Math.min(...xs), h_m: Math.max(...ys) - Math.min(...ys), other: true };
    })];
    const order = named.sort((p, q) => rank(p) - rank(q));
    for (const r of order) {
      // the room's inner box on screen (the map turns: the shorter side is what a line must fit across, either way)
      const across = Math.min(r.w_m, r.h_m) * s, along = Math.max(r.w_m, r.h_m) * s;
      let lines = [r.label];
      if (ctx.measureText(r.label).width > along - 4 && r.label.includes(' ')) lines = r.label.split(' ');   // two lines
      const tw = Math.max(...lines.map(t => ctx.measureText(t).width));
      // a name may run a little past its walls (the halo keeps it legible), never over another name
      if (tw > along * (St.label_overflow ?? 1.7) || lines.length * lh > across * 1.5 + 4) continue;   // too small (the toilets)
      const [x, y] = proj(r.centre), box = [x - tw / 2 - 2, y - lines.length * lh / 2, x + tw / 2 + 2, y + lines.length * lh / 2];
      if (placed.some(q => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) continue;
      if (![[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].every(([px, py]) => inDisc(px, py))) continue;   // whole, or not at all
      placed.push(box);
      lines.forEach((t, i) => {
        const yy = y + (i - (lines.length - 1) / 2) * lh;
        ctx.lineWidth = 3; ctx.strokeStyle = St.fill || 'rgba(252, 249, 241, 0.96)'; ctx.strokeText(t, x, yy);
        ctx.fillStyle = r.other ? (St.other_label || '#6f6352') : (St.label || '#5b4d3c'); ctx.fillText(t, x, yy);
      });
    }
    ctx.restore();
  }

  // Shek Tsai Leng's plan applies here (present, within keymap.stlplan.coverage_m of its walk ground)
  stlInView(at) { return !!(this.stlplan && this.era === 'present' && this.stlplan.covers(at)); }

  // ---------------------------------------------------------------- the small map (the mockup's renderHud)
  drawMini() {
    const M = this.cfg.minimap, S = this.cfg.shared, C = this.pal(), era = this.era, D = this.data;
    if (this.siteplan && Math.hypot(this.pos[0] - this.siteCentre[0], this.pos[1] - this.siteCentre[1]) < (this.cfg.siteplan.coverage_m ?? 70)) {
      let ri = null;   // the way to the goal: over the plan and under its names; its rim pointer over the rim, under your arrow
      // heading up, you stand below the disc's middle, so more of what is ahead shows (minimap.ahead, a part of the radius; the
      // author, 2026-11-28, of a driving game's minimap: "the arrow is maybe 25 % south of the centre ... so more can be seen")
      const offS = this.cfg.siteplan.north_up === false ? (M.ahead ?? 0) * M.radius_px : 0, kS = offS * M.across_m / (2 * M.radius_px);
      this.siteplan.draw(this.cv, { era, at: offS ? [this.pos[0] + Math.sin(this.hdg) * kS, this.pos[1] - Math.cos(this.hdg) * kS] : this.pos, you: [0, offS],
        bearing: this.hdg * 180 / Math.PI, northUp: this.cfg.siteplan.north_up !== false,
        R: M.radius_px, across: M.across_m, dpr: window.devicePixelRatio || 1, arrowScale: M.arrow_scale,
        over: (ctx, proj, g) => { ri = this._routeMini(ctx, proj, g, M.arrow_scale); },
        scaleTop: () => !!ri?.barTop,
        top: (ctx, proj, g) => { if (ri?.over) this._routeOverhang(ctx, ri); if (ri?.exit) this._routeRim(ctx, g, ri); else if (!ri) this._edgeMarker(ctx, proj, g); } });
      const here = this.stopHere();
      const name = here ? (M.lang === 'zh' && here.zh ? here.zh : M.lang === 'both' && here.zh ? `${here.name} ${here.zh}` : here.name) : '';
      if (name !== this.place) { this.place = name; this.cap.querySelector('span').textContent = name; }
      return;
    }
    const dpr = window.devicePixelRatio || 1, cv = this.cv;
    if (cv.width !== Math.round(this.size * dpr)) { cv.width = cv.height = Math.round(this.size * dpr); }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, this.size, this.size);
    const FR = M.frame_bounds !== false ? this.frameBy?.[era] : null;   // the walk area framed (2026-11-17)
    const R = M.radius_px, CX = PAD + R, CY = PAD + R, ACROSS = FR ? FR.across : M.across_m, s = 2 * R / ACROSS;
    const SPL = this.stlInView(this.pos);   // Shek Tsai Leng's plan (stlplan.js), north up unless keymap.stlplan.north_up: false
    const headUp = M.rotate && !FR && !(SPL && this.cfg.stlplan.north_up !== false);
    const h = this.hdg, rot = headUp ? -h : 0, off = headUp ? (M.ahead ?? 0) * R : 0;   // (off: you, below the disc's middle when it turns with you; minimap.ahead)
    const [px, py] = FR ? FR.c : off ? [this.pos[0] + Math.sin(h) * off / s, this.pos[1] - Math.cos(h) * off / s] : this.pos;
    ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, R + 7, 0, 7); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 18; ctx.fillStyle = C.base.bg; ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, R, 0, 7); ctx.clip();
    const r = R / s + 2;
    ctx.save(); ctx.translate(CX, CY); ctx.rotate(rot); ctx.scale(s, s); ctx.translate(-px, -py);
    ctx.imageSmoothingQuality = 'high';
    if (SPL) this.stlplan.paint(ctx, px - r, py - r, px + r, py + r, s, dpr); else this.drawBase(ctx, px - r, py - r, px + r, py + r);
    ctx.restore();
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const proj = ([x, y]) => { const dx = (x - px) * s, dy = (y - py) * s; return [CX + dx * cr - dy * sr, CY + dx * sr + dy * cr]; };
    const geo = { CX, CY, R, s }; let ri = null;   // the way to the goal (2026-11-27): what _routeMini drew
    if (!SPL) {   // (the plan says it all at Shek Tsai Leng: no stop rings, ground, places or labels over it)
    ctx.save(); ctx.lineWidth = M.stop_ring_px; ctx.strokeStyle = C.green;
    for (const o of D.stops[era]) { const [x, y] = proj(o.at); ctx.beginPath(); ctx.arc(x, y, o.r * s, 0, 7); ctx.stroke(); }
    ctx.restore();
    if (this.ground?.[era]) this.drawGround(ctx, proj, s, era);   // the ground near the site, over the coarse base
    if (era === '1982-12' && this.rooms) this.drawRooms(ctx, proj, s, (x, y) => (x - CX) ** 2 + (y - CY) ** 2 < (R - 2) ** 2);   // the rooms, over the base and under the labels
    for (const p of D.pois) { const [x, y] = proj(p.at); this.drawPoi(ctx, x, y); }
    ri = this._routeMini(ctx, proj, geo, FR ? M.arrow_scale * 0.85 : M.arrow_scale);   // the way to the goal, under the names
    const inDisc = (x, y) => (x - CX) ** 2 + (y - CY) ** 2 < (R - 6) ** 2;
    const items = D.labels[era].filter(l => l.kind !== 'road' && l.kind !== 'water').map(l => ({ ...l }));
    for (const nl of D.lines[era]) { const b = this.nearestOnLines(nl.c, px, py); if (b && b.d < ACROSS * 0.36) items.push({ text: nl.text, zh: nl.zh, at: b.at, kind: nl.kind, pr: 8, angle: b.angle }); }
    this.drawLabels(ctx, items, proj, M.label_scale, rot, inDisc, era, M.lang);
    } else ri = this._routeMini(ctx, proj, geo, M.arrow_scale);   // Shek Tsai Leng: over the plan
    ctx.restore();
    ctx.beginPath(); ctx.arc(CX, CY, R + 3.5, 0, 7); ctx.lineWidth = 7; ctx.strokeStyle = C.base.bg; ctx.stroke();
    ctx.beginPath(); ctx.arc(CX, CY, R + 7.5, 0, 7); ctx.lineWidth = 1; ctx.strokeStyle = S.rim; ctx.stroke();
    const na = rot - Math.PI / 2, nx = CX + Math.cos(na) * (R + 4), ny = CY + Math.sin(na) * (R + 4);
    ctx.beginPath(); ctx.arc(nx, ny, 12, 0, 7); ctx.fillStyle = C.green; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = C.base.bg; ctx.stroke();
    ctx.fillStyle = S.badge_text; ctx.font = `600 12px ${this.cfg.font_sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5);
    const sbm = [5, 10, 20, 50].reduce((a, c) => Math.abs(c - ACROSS * 0.22) < Math.abs(a - ACROSS * 0.22) ? c : a);   // a round length for the zoom
    const sb = sbm * s, sx0 = FR ? CX - R * 0.5 - sb / 2 : CX - sb / 2, sy0 = FR ? CY + R * 0.62 : ri?.barTop ? CY - R + 34 : CY + R - (off ? 20 : 26);   // framed: lower left, clear of you; at the top while the way to the goal leaves by the bottom
    ctx.fillStyle = S.scale_back; ctx.fillRect(sx0 - 6, sy0 - 13, sb + 12, 20);
    ctx.strokeStyle = S.scale_line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx0, sy0 - 3); ctx.lineTo(sx0, sy0 + 2); ctx.lineTo(sx0 + sb, sy0 + 2); ctx.lineTo(sx0 + sb, sy0 - 3); ctx.stroke();
    ctx.fillStyle = S.scale_text; ctx.font = `10px ${this.cfg.font_sans}`; ctx.fillText(`${sbm} m`, sx0 + sb / 2, sy0 - 5);
    // the way to the goal past the rim: the line's own pointer with the walking distance left; no route: the edge marker
    if (ri?.over) this._routeOverhang(ctx, ri);
    if (ri?.exit) this._routeRim(ctx, geo, ri); else if (!ri) this._edgeMarker(ctx, proj, geo);
    if (FR) {   // you, inside the framed area (kept on the disc's rim when outside it)
      let [ax, ay] = proj(this.pos); const dx = ax - CX, dy = ay - CY, d = Math.hypot(dx, dy), lim = R - 12;
      if (d > lim) { ax = CX + dx / d * lim; ay = CY + dy / d * lim; }
      this.drawArrow(ctx, ax, ay, h, M.arrow_scale * 0.85, era);
    } else this.drawArrow(ctx, CX, CY + off, headUp ? 0 : h, M.arrow_scale, era);
    // the caption: the stop you are at (the mockup's #cap)
    const here = this.stopHere();
    const name = here ? (M.lang === 'zh' && here.zh ? here.zh : M.lang === 'both' && here.zh ? `${here.name} ${here.zh}` : here.name) : '';
    if (name !== this.place) { this.place = name; this.cap.querySelector('span').textContent = name; }
  }

  // the edge marker (2026-11-17, an option for the author to judge: minimap.edge_marker, or ?edge=1): when the place to
  // head for is beyond the disc, a small pointer on the rim towards it with its name and distance. The place: the
  // "where next" goal when one is shown, else the Main Block's entrance (1982), else nothing. (2026-11-27: a method, so the
  // site plan's disc has it too; with a route drawn, the route's own pointer stands in for it: _routeRim)
  _edgeMarker(ctx, proj, { CX, CY, R, s }) {
    const M = this.cfg.minimap, S = this.cfg.shared, C = this.pal(), D = this.data, era = this.era;
    if (!(M.edge_marker || this.edgeOn)) return;
    let tgt = null, name = '';
    if (this.goal?.pts?.length) { tgt = this.toMap(this.goal.pts[0]); name = this.goal.en; }
    else if (era === '1982-12' && this.rooms) {
      const d0 = this.rooms.doors.find(d => d.what === 'entrance');
      if (d0) { tgt = [(d0.from[0] + d0.to[0]) / 2, (d0.from[1] + d0.to[1]) / 2]; name = 'Entrance'; }
    }
    const dist = tgt ? Math.hypot(tgt[0] - this.pos[0], tgt[1] - this.pos[1]) : 0;
    if (!tgt || dist * s <= R - 14) return;
    const [tx, ty] = proj(tgt), ang = Math.atan2(ty - CY, tx - CX);
    this._rimPointer(ctx, { CX, CY, R }, ang, `${name} ${Math.round(dist)} m`, C.arrow, S.arrow_edge);
  }
  // a pointer just inside the rim at angle ang, and its label beside it (kept inside the disc, clear of the scale bar)
  _rimPointer(ctx, { CX, CY, R }, ang, label, fill, edge, dir = null, at = null, mark = 'arrow') {
    const C = this.pal(), rr = R - 10, mx = CX + Math.cos(ang) * rr, my = CY + Math.sin(ang) * rr;
    // mark: arrow (the pointer), blip (the route's goal ring, pinned to the rim) or none (the label alone)
    if (mark === 'blip') this._goalMark(ctx, mx, my, this._routeStyle(), 0.8);
    else if (mark !== 'none') {
    ctx.save(); ctx.translate(mx, my); ctx.rotate(dir ?? ang);
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -6.5); ctx.lineTo(-2.5, 0); ctx.lineTo(-5, 6.5); ctx.closePath();
    ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.strokeStyle = edge; ctx.stroke(); ctx.restore();
    }
    const [lx, ly] = at || this._rimLabelAt(ctx, { CX, CY, R }, ang, label, dir);
    ctx.save(); ctx.font = `500 10px ${this.cfg.font_sans}`; ctx.textBaseline = 'middle';
    ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = C.halo; ctx.strokeText(label, lx, ly);
    ctx.fillStyle = C.label; ctx.fillText(label, lx, ly); ctx.restore();
  }
  // where the rim pointer's label goes: [x, y, width]. On the pointer's radius, inside the disc; with a line running to the
  // pointer (dir), beside the line on its side nearer the disc's middle; clear of the scale bar unless that has moved (barTop)
  _rimLabelAt(ctx, { CX, CY, R }, ang, label, dir = null, barTop = false) {
    ctx.save(); ctx.font = `500 10px ${this.cfg.font_sans}`; const tw = ctx.measureText(label).width; ctx.restore();
    const rr = R - 10;
    let lx0 = CX + Math.cos(ang) * (rr - 16), ly0 = CY + Math.sin(ang) * (rr - 16);
    if (dir !== null) {
      const px = -Math.sin(dir), py = Math.cos(dir), off = Math.abs(px) * (tw / 2 + 8) + Math.abs(py) * 10;
      const sd = Math.hypot(lx0 + px * off - CX, ly0 + py * off - CY) <= Math.hypot(lx0 - px * off - CX, ly0 - py * off - CY) ? 1 : -1;
      lx0 += sd * px * off; ly0 += sd * py * off;
    }
    const half = (y) => Math.max(0, Math.sqrt(Math.max(0, (R - 6) ** 2 - (y - CY) ** 2)) - tw / 2 - 2);   // the room for the label's middle on that row
    let ly = Math.min(CY + R - (barTop ? 22 : 30), Math.max(CY - R + (barTop ? 50 : 16), ly0));
    if (half(ly) < 4) ly = ly > CY ? CY + R - 34 : CY - R + 34;   // too near the rim for its width
    let lx = Math.min(CX + half(ly), Math.max(CX - half(ly), lx0));
    if (!barTop && ly > CY + R - 48 && Math.abs(lx - CX) < tw / 2 + 42) { ly = CY + R - 48; lx = Math.min(CX + half(ly), Math.max(CX - half(ly), lx)); }   // above the scale bar, not on it
    return [lx, ly, tw];
  }

  // ---------------------------------------------------------------- the big map (the notebook's Map tab)
  renderFull(el) {
    const F = this.cfg.full_map, era = this.era;
    el.innerHTML = `<div class="km-page"><canvas class="km-full"></canvas><div class="km-legend"></div></div>`;
    const page = el.firstChild;
    const f = Math.min(1, el.clientWidth / LAYOUT.w, el.clientHeight / LAYOUT.h) || 1;
    page.style.transform = `translateX(-50%) scale(${f})`;
    const draw = () => this._drawFull(page.querySelector('canvas'), f);
    this.onFullReady = () => { if (el.isConnected && page.isConnected) draw(); };   // an image that arrives later redraws it
    draw();
    this._legend(page.querySelector('.km-legend'), era);
  }

  _drawFull(cv, f) {
    const F = this.cfg.full_map, S = this.cfg.shared, era = this.era, C = this.pal(era), D = this.data;
    const dpr = (window.devicePixelRatio || 1) * f;
    cv.width = Math.round(LAYOUT.w * dpr); cv.height = Math.round(LAYOUT.h * dpr);
    cv.style.width = `${LAYOUT.w}px`; cv.style.height = `${LAYOUT.h}px`;
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const MX = LAYOUT.mx, MY = LAYOUT.my, MW = F.width_px, MH = F.height_px, s = F.scale_px_per_m, [cx, cy] = F.centre_m;
    ctx.save(); ctx.beginPath(); ctx.roundRect(MX, MY, MW, MH, 10); ctx.clip();
    ctx.save(); ctx.translate(MX + MW / 2, MY + MH / 2); ctx.scale(s, s); ctx.translate(-cx, -cy);
    ctx.imageSmoothingQuality = 'high';
    const B = D.bases[era].full, im = this._img(B.file);
    ctx.fillStyle = C.base.bg; ctx.fillRect(cx - MW / 2 / s, cy - MH / 2 / s, MW / s, MH / s);
    if (im) ctx.drawImage(im, B.x0, B.y0, B.w_m, B.h_m);
    ctx.restore();
    const proj = ([x, y]) => [MX + MW / 2 + (x - cx) * s, MY + MH / 2 + (y - cy) * s];
    const here = this.stopHere(era);
    const st = D.stops[era].map(o => ({ ...o, here: here?.n === o.n }));
    const inMap = (x, y) => x > MX + 8 && x < MX + MW - 8 && y > MY + 8 && y < MY + MH - 8;
    const items = D.labels[era].map(l => ({ ...l }));
    if (era === 'present') {
      // the closing-view arrow (tall tree -> Lot 279 at sunset) is gone: the journey no longer ends there (the author, 2026-11-17)
      { const [tx, ty] = proj(D.tall_tree); this.drawTree(ctx, tx, ty, 1); }
      items.push({ text: 'the tall tree', zh: null, at: [D.tall_tree[0] + 14, D.tall_tree[1] + 22], kind: 'poi', pr: 9, angle: 0 });
      items.push({ text: 'Lot 279 towers (inferred)', zh: null, at: [D.lot279_at[0] - 4, D.lot279_at[1] + 95], kind: 'poi', pr: 9, angle: 0 });
      const E0 = D.extent.E0, N1 = D.extent.N1;
      items.push({ text: 'Remaining Phase: cleared from 2024', zh: null, at: [828890 - E0, N1 - 840520], kind: 'change', pr: 8, angle: 0 });
    }
    this.drawStops(ctx, st, proj, s, era);
    for (const p of D.pois) { const [x, y] = proj(p.at); this.drawPoi(ctx, x, y, 0.9); }
    for (const o of st) {
      const off = o.n === 1 ? [o.r + 8, 0, 'left'] : [0, o.r + 18, 'center'];
      items.push({ text: o.name, zh: o.zh ?? null, at: [o.at[0] + off[0], o.at[1] + off[1]], align: off[2], kind: 'stop', pr: 12, angle: 0 });
    }
    const names = new Set(st.map(o => o.name));
    this.drawLabels(ctx, items.filter(l => !(l.kind === 'village' && names.has(l.text))), proj, 1, 0, inMap, era, F.lang);
    if (era === '1982-12') {   // along the left band (west of E 828 000), read bottom to top
      const [x0] = proj([D.rect_1982[0], D.rect_1982[1]]);
      const t = 'Not traced: outside the 1982 reconstruction';
      ctx.save(); ctx.translate((MX + x0) / 2, MY + MH - 20); ctx.rotate(-Math.PI / 2);
      ctx.font = `italic 11px ${this.cfg.font_serif}`; ctx.fillStyle = C.not_traced_label; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 3; ctx.strokeStyle = C.halo; ctx.strokeText(t, 0, 0); ctx.fillText(t, 0, 0); ctx.restore();
    }
    const [ax, ay] = proj(this.pos); this.drawArrow(ctx, ax, ay, this.hdg, F.arrow_scale?.[era] ?? 1.2, era);
    if (this.routeDebug && this._drawRouteDebug(ctx)) { /* ?route=1: the walkable ground instead of the "where next" inset */ }
    else if (this.goal) this._drawGoal(ctx, proj, st, s);
    const nx = MX + 40, ny = MY + 40;   // the north badge top left: the villages' names sit top right
    ctx.beginPath(); ctx.arc(nx, ny, 19, 0, 7); ctx.fillStyle = S.north_back; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = S.rim; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(nx, ny - 13); ctx.lineTo(nx + 6, ny + 5); ctx.lineTo(nx, ny + 1); ctx.lineTo(nx - 6, ny + 5); ctx.closePath(); ctx.fillStyle = C.green; ctx.fill();
    ctx.fillStyle = C.green; ctx.font = `600 11px ${this.cfg.font_sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText('N', nx, ny + 13);
    const sbm = F.scale_bar_m, sb = sbm * s, sx0 = MX + MW - sb - 60, sy0 = MY + MH - 22;
    ctx.fillStyle = S.scale_back; ctx.fillRect(sx0 - 8, sy0 - 18, sb + 50, 28);
    ctx.strokeStyle = S.scale_line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx0, sy0 - 4); ctx.lineTo(sx0, sy0 + 2); ctx.lineTo(sx0 + sb, sy0 + 2); ctx.lineTo(sx0 + sb, sy0 - 4); ctx.moveTo(sx0 + sb / 2, sy0 - 2); ctx.lineTo(sx0 + sb / 2, sy0 + 2); ctx.stroke();
    ctx.fillStyle = S.scale_text; ctx.font = `10.5px ${this.cfg.font_sans}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('0', sx0, sy0 - 6); ctx.fillText(String(sbm / 2), sx0 + sb / 2, sy0 - 6); ctx.fillText(`${sbm} m`, sx0 + sb + 14, sy0 - 6);
    ctx.restore();
  }

  // ---------------------------------------------------------------- the way to the goal (the author, 2026-11-27)
  // A plan mark, not a sat-nav: one line from your arrow to the goal along where you can walk, in the line-weight
  // hierarchy between the building outlines and the cut walls (keymap.route.styles), cased so it reads on lawn, paving
  // and roofs alike; drawn over the plan and under its names and your arrow. Tier: a game aid (rule-based on the scene's
  // own collision), not evidence.
  toMap([x, z]) { const o = this.data.origin, e = this.data.extent; return [x + o.E - e.E0, e.N1 - o.N + z]; }
  _dest() {   // where the way runs to (three.js [x, z] each): the goal's own place when its pin stands at a way point
    const G = this.goal; if (!G) return null;
    let d = G.dest;
    if (!d && this.routeDest) { try { d = this.routeDest(G); } catch (e) { d = null; } }
    d = d && d.length ? d : G.pts;
    return d && d.length ? d : null;
  }
  _routeStyle() {
    const RC = this.cfg.route; if (!RC || RC.on === false) return null;
    const id = this.routeStyle || RC.style || 'a', St = RC.styles?.[id] || Object.values(RC.styles || {})[0];
    if (!St) return null;
    const era = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v[this.era] ?? v['1982-12'] : v);
    // the colour: 'goal' = the goal's own colour (route.goal_colour: the band, the ring and the rim pointer, and the world's
    // cues, in one colour that is not your arrow's; 2026-11-28), 'arrow' = the era's "you are here" colour. this.routeColour
    // (?routecolour=) stands in for either, for comparisons
    const named = (v) => (v === 'arrow' ? this.pal().arrow : v === 'goal' ? era(RC.goal_colour) || this.pal().arrow : RC.colours?.[v] ? named(RC.colours[v]) : v);
    const colour = named(this.routeColour || era(St.colour));
    // the band's outline (style d): same = the band's own colour (as first built), white, or none (the author, 2026-11-28, from
    // the minimap's screenshots: "no outline stroke, or try white for the outline stroke rather than dark"); this.routeOutline
    // (?routeoutline=) for comparisons. Without a coloured outline the fill carries the band alone, so it is less see-through
    const band = St.outline_px !== undefined, ol = band ? this.routeOutline || St.outline || 'same' : null;
    return { ...St, id, colour, casing: era(St.casing), goal_fill: era(St.goal_fill), fade_px: this.routeFade === false ? 0 : St.fade_px, band, outline: ol,
      outline_px: ol === 'none' ? 0 : St.outline_px, outline_colour: ol === 'white' ? St.outline_white || '#ffffff' : colour,
      fill_alpha: ol && ol !== 'same' ? St.fill_alpha_open ?? St.fill_alpha : St.fill_alpha };
  }
  // asked a few times a second at most: a new goal, a goal that moved, no way found yet (again after retry_s), or you are
  // off_m off the line. The answer may come some frames later (navroute searches in slices); the line shown stays until then
  _routeTick(now) {
    const RC = this.cfg.route, T = this._rt;
    if (!RC || RC.on === false || !this.routeFor) return;
    if (now - T.tick < 200) return;
    T.tick = now;
    const dest = this._dest();
    if (!dest) { if (this.route) { this.route = null; this.dirty = true; } if (T.pending) { T.pending = false; T.n++; } T.key = T.name = null; return; }   // (an answer still on its way is not waited for)
    const key = `${this.era}|${dest.map(p => `${Math.round(p[0])},${Math.round(p[1])}`).join(';')}`;
    if (T.name !== this.goal.en) { T.name = this.goal.en; T.key = null; if (this.route) { this.route = null; this.dirty = true; } }   // another goal: the old line goes at once
    if (T.pending && key === T.key && now - T.asked < 20000) return;   // (another goal's question replaces the one in hand)
    let ask;
    if (key !== T.key) { ask = true; T.fails = 0; }
    else if (!this.route) ask = now - T.asked > (RC.retry_s ?? 6) * 1000 * Math.min(8, 2 ** Math.max(0, (T.fails || 1) - 1));   // no way found: again after retry_s, then twice as long each time (to 8 x)
    else { const N = this._routeNear(); ask = now - T.asked > 600 && (N.d > (RC.off_m ?? 2.5) || (N.s ?? 0) > (RC.recheck_m ?? 15)); }   // (recheck_m, 2026-11-28: the line is walked on the real collision for its first 25 m only, navroute.js _check; asked again as you go)
    if (!ask) return;
    T.key = key; T.asked = now; T.pending = true;
    const n = ++T.n;
    let r = null;
    try { r = this.routeFor(this.pos3.slice(), dest.map(p => [p[0], p[1]])); } catch (e) { console.warn(`key map route: ${e.message}`); }
    Promise.resolve(r).then((res) => {
      if (n !== T.n) return;
      T.pending = false;
      const pts = Array.isArray(res) ? res : res?.pts;
      const keep = !(pts && pts.length > 1) && this.route && T.key === key;   // (Quest r4: a failed re-check of the same goal keeps the line in hand)
      this.route = pts && pts.length > 1 ? this._routeMake(pts, res) : keep ? this.route : null;
      T.fails = pts && pts.length > 1 ? 0 : (T.fails || 0) + 1;
      this.dirty = true;
      if (this.onFullReady) this.onFullReady();
    }, () => { if (n === T.n) T.pending = false; });
  }
  _routeMake(pts3, res) {
    const pts = pts3.map(p => this.toMap(p)), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, cum, len: cum[cum.length - 1], hint: 0, to: res?.to ? this.toMap(res.to) : pts[pts.length - 1] };
  }
  // the point of the line nearest you: { d (m off it), i (segment), s (m along it) }. Looked for near where you last were on
  // it first, so a line that doubles back (a passage and the lane beside it) is followed in order
  _routeNear() {
    const R = this.route, [px, py] = this.pos, P = R.pts;
    const scan = (i0, i1) => { let best = null;
      for (let i = Math.max(1, i0); i <= Math.min(P.length - 1, i1); i++) {
        const [x0, y0] = P[i - 1], [x1, y1] = P[i], dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1e-9;
        const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / L2)), d = Math.hypot(x0 + t * dx - px, y0 + t * dy - py);
        if (!best || d < best.d - 1e-6) best = { d, i, t, s: R.cum[i - 1] + t * (R.cum[i] - R.cum[i - 1]) };
      }
      return best; };
    let b = scan(R.hint - 2, R.hint + 14);
    if (!b || b.d > 1.2) { const g = scan(1, P.length - 1); if (!b || g.d < b.d - 0.6) b = g; }
    R.hint = b.i;
    return b;
  }
  // what is left of the line, from you: { pts (map metres, the first is you), left (m) }; the part walked is gone
  _routeTrim() {
    const R = this.route; if (!R) return null;
    const N = this._routeNear(), P = R.pts;
    const s0 = Math.min(R.len, N.s + Math.min(1.5, N.d));   // off the line: joined a little ahead, not square on
    let i = N.i; while (i < P.length - 1 && R.cum[i] <= s0) i++;
    const a = P[i - 1], b = P[i], L = R.cum[i] - R.cum[i - 1] || 1, t = Math.max(0, Math.min(1, (s0 - R.cum[i - 1]) / L));
    const pts = [this.pos.slice(), [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], ...P.slice(i)];
    return { pts, left: Math.max(0, R.len - N.s) };
  }
  // a screen polyline without its first `gap` pixels (the line starts clear of your arrow)
  _cutStart(sp, gap) {
    let left = gap;
    for (let i = 1; i < sp.length; i++) {
      const L = Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]);
      if (L > left) { const t = left / L; return [[sp[i - 1][0] + (sp[i][0] - sp[i - 1][0]) * t, sp[i - 1][1] + (sp[i][1] - sp[i - 1][1]) * t], ...sp.slice(i)]; }
      left -= L;
    }
    return null;
  }
  // the line itself: a casing, then the line (solid, dashed, or dots), in screen pixels; k scales the weights
  _routeStroke(ctx, sp, St, k = 1) {
    if (!sp || sp.length < 2) return;
    const path = (c = ctx) => { if (c === ctx) ctx.beginPath(); sp.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); };
    if (St.band) { let len = 0; for (let i = 1; i < sp.length; i++) len += Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]); this._routeBand(ctx, path, St, k, sp[0], len); return; }
    ctx.save(); ctx.lineJoin = 'round';
    const w = St.width_px * k, cw = w + 2 * (St.casing_px ?? 1.4) * k;
    const dash = St.dots ? [0.01, (St.dots_gap_px ?? 7) * k] : St.dash ? St.dash.map(v => v * k) : [];
    ctx.lineCap = St.dots ? 'round' : (St.dash ? 'butt' : 'round');
    ctx.setLineDash(dash);
    if (St.casing) {
      // a dashed line's casing runs unbroken under it (a pale ribbon the dashes sit on); dots are cased one by one
      if (St.dash && !St.dots) { ctx.save(); ctx.setLineDash([]); ctx.lineCap = 'round'; path(); ctx.lineWidth = cw; ctx.strokeStyle = St.casing; ctx.stroke(); ctx.restore(); }
      else { path(); ctx.lineWidth = cw; ctx.strokeStyle = St.casing; ctx.stroke(); }
    }
    if (St.alpha) ctx.globalAlpha *= St.alpha;   // style d, the band (2026-11-28): the plan shows faintly through it
    path(); ctx.lineWidth = w; ctx.strokeStyle = St.colour; ctx.stroke();
    ctx.restore();
  }
  // style d, "the band" (the author, 2026-11-28, with a driving game's minimap: "the fill has some transparency, and an outline
  // stroke"): a see-through fill inside a solid outline of the same colour, a thin pale halo outside it. Drawn on a layer
  // of its own and laid over the map, so the fill's inside shows the plan, not the outline under it (the layer is the
  // canvas's size, cleared each redraw: the small map redraws a few times a second at most)
  _routeBand(ctx, path, St, k, from, len = Infinity) {
    const cv = ctx.canvas, L = this._bandLayer || (this._bandLayer = document.createElement('canvas'));
    if (L.width !== cv.width || L.height !== cv.height) { L.width = cv.width; L.height = cv.height; }
    const g = L.getContext('2d'), w = St.width_px * k, o = St.outline_px * k, h = (St.casing_px ?? 0) * k;
    const draw = (lw, style, op = 'source-over', al = 1) => { g.globalCompositeOperation = op; g.globalAlpha = al; g.beginPath(); path.call(null, g); g.lineWidth = lw; g.strokeStyle = style; g.stroke(); };
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, L.width, L.height); g.setTransform(ctx.getTransform());
    g.lineJoin = 'round'; g.lineCap = 'round';
    if (o > 0) {
      if (h && St.casing && St.outline === 'same') draw(w + 2 * h, St.casing);   // the halo, outside a coloured outline
      draw(w, St.outline_colour || St.colour);                     // the outline's outer edge
      draw(Math.max(0.5, w - 2 * o), '#000', 'destination-out');   // the inside cut clear ...
      draw(Math.max(0.5, w - 2 * o), St.colour, 'source-over', St.fill_alpha ?? 0.45);   // ... and filled see-through
    } else draw(w, St.colour, 'source-over', St.fill_alpha ?? 0.45);   // no outline: the see-through band alone
    // its beginning fades in (the author, 2026-11-28, with a second screenshot of that minimap: "the beginning is faded in
    // opacity"): nothing at your arrow, whole fade_px further on, so the band never covers the arrow it starts from
    const fd = Math.min((St.fade_px ?? 0) * k, len * 0.4);   // (a short way, the goal close by, keeps most of its band)
    if (fd > 0 && from) {
      const gr = g.createRadialGradient(from[0], from[1], 0, from[0], from[1], fd);
      gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.25, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1; g.fillStyle = gr;
      g.fillRect(from[0] - fd, from[1] - fd, 2 * fd, 2 * fd);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L, 0, 0); ctx.restore();
  }
  // the goal on the small map: a ring where the line ends (a node on a plan, not a pin)
  _goalMark(ctx, x, y, St, k = 1) {
    const r = (St.goal_px ?? 5) * k, kind = this.routeGoalMark || this.cfg.route.goal_mark || 'target';
    if (kind !== 'target') { drawGoalMark(ctx, x, y, r, St.colour, kind); return; }
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = St.goal_fill || 'rgba(255,255,255,.9)'; ctx.fill();
    if (St.casing) { ctx.lineWidth = (St.goal_line_px ?? 2) * k + 2 * (St.casing_px ?? 1.4) * k; ctx.strokeStyle = St.casing; ctx.stroke(); }
    ctx.lineWidth = (St.goal_line_px ?? 2) * k; ctx.strokeStyle = St.colour; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, Math.max(1.2, r * 0.3), 0, 7); ctx.fillStyle = St.colour; ctx.fill();
    ctx.restore();
  }
  // on the small map's disc (inside its clip): from your arrow to the goal, or to where the line leaves the disc.
  // -> null (nothing drawn) | { exit: { ang, dir } | null, left (m) }
  _routeMini(ctx, proj, { CX, CY, R, keep }, arrowK = 1.1) {
    const St = this._routeStyle(), tr = St && this._routeTrim();
    if (!tr) return null;
    const RC = this.cfg.route, lim = R - (RC.rim_in_px ?? 16);
    let sp = this._cutStart(tr.pts.map(proj), (RC.gap_px ?? 10) * arrowK);
    const end = proj(tr.pts[tr.pts.length - 1]), inside = ([x, y]) => (x - CX) ** 2 + (y - CY) ** 2 <= lim * lim;
    const ring = () => { this._goalMark(ctx, end[0], end[1], St); const r = (St.goal_px ?? 5) + 4; keep?.([end[0] - r, end[1] - r, end[0] + r, end[1] + r]); };
    if (!sp) { if (inside(end)) ring(); return { exit: null, left: tr.left }; }   // at the goal
    if (!inside(sp[0])) return null;
    const out = [sp[0]]; let exit = null;
    for (let i = 1; i < sp.length && !exit; i++) {
      if (inside(sp[i])) { out.push(sp[i]); continue; }
      // where this leg crosses the circle of radius lim (the leg starts inside it)
      const [x0, y0] = sp[i - 1], dx = sp[i][0] - x0, dy = sp[i][1] - y0, fx = x0 - CX, fy = y0 - CY;
      const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - lim * lim, t = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a || 1);
      const ex = x0 + dx * t, ey = y0 + dy * t;
      out.push([ex, ey]); exit = { ang: Math.atan2(ey - CY, ex - CX), dir: Math.atan2(dy, dx) };
    }
    this._routeStroke(ctx, out, St);
    if (!exit) { ring(); return { exit, left: tr.left }; }
    // past the rim: the pointer's label, placed now so the plan's names keep off it; the scale bar gives way (to the top of
    // the disc) while the line leaves by the bottom, where the bar is
    const da = Math.atan2(Math.sin(exit.ang - Math.PI / 2), Math.cos(exit.ang - Math.PI / 2)), barTop = Math.abs(da) < 0.66;
    // its label: the walking distance left; the goal's name too only if keymap.route.rim_label is "name" (at 210 px a name
    // beside a line that runs up or down the disc has no room but across the line; the goal is named on screen and on the Map tab)
    const label = `${RC.rim_label === 'name' ? this.goal?.en || '' : ''} ${Math.round(tr.left)} m`.trim();
    const at = this._rimLabelAt(ctx, { CX, CY, R }, exit.ang, label, exit.dir, barTop);
    keep?.([at[0] - at[2] / 2 - 3, at[1] - 7, at[0] + at[2] / 2 + 3, at[1] + 7]);
    // across the rim (2026-11-30, the author: the line "cuts off before the edge ... and is confusing that way": "at least to the
    // edge of the circle, and even past it on the bottom edge"; on seeing both: "keep edge only everywhere"): the band runs to the
    // disc's edge (route.rim_in_px 0). Optional, off: on across the rim's ring by rim_out_px (route.rim_out: none | bottom | all,
    // ?routerimout=), drawn over the ring (_routeOverhang)
    let over = null; const ro = RC.rim_out_px ?? 0, where = this.routeRimOut || RC.rim_out || 'none';
    if (ro > 0 && where !== 'none' && (where === 'all' || Math.abs(da) < (RC.rim_out_deg ?? 70) * Math.PI / 180)) {
      const [ex, ey] = out[out.length - 1], ux = Math.cos(exit.ang), uy = Math.sin(exit.ang);
      const dl = Math.hypot(Math.cos(exit.dir), Math.sin(exit.dir)), lx = Math.cos(exit.dir) / dl, ly = Math.sin(exit.dir) / dl;
      const rad = lx * ux + ly * uy, vx = rad > 0.5 ? lx : ux, vy = rad > 0.5 ? ly : uy;   // along the leg, unless it grazes the rim
      const fx = ex - CX, fy = ey - CY, bb = fx * vx + fy * vy, cc = fx * fx + fy * fy - (R + ro) ** 2, t = -bb + Math.sqrt(Math.max(0, bb * bb - cc));
      over = [[ex, ey], [ex + vx * t, ey + vy * t]];
    }
    return { exit, left: tr.left, barTop, label, at, over };
  }
  // the band's last piece across the rim's ring (drawn after the ring, outside the disc's clip; no fade-in)
  _routeOverhang(ctx, ri) {
    const St = this._routeStyle(); if (!St || !ri?.over) return;
    this._routeStroke(ctx, ri.over, { ...St, fade_px: 0 });
  }
  // where the line leaves the disc: its pointer on the rim (as the edge marker's), turned the way the line runs, and the
  // goal's name with the walking distance left
  _routeRim(ctx, geo, ri) {
    const St = this._routeStyle(); if (!St) return;
    // (the author, 2026-11-28: "try no direction arrow": route.rim_mark none; ?routerim=arrow|blip|none for comparisons)
    this._rimPointer(ctx, geo, ri.exit.ang, ri.label, St.colour, St.casing || this.cfg.shared.arrow_edge, ri.exit.dir, ri.at, this.routeRim || this.cfg.route.rim_mark || 'arrow');
  }
  // the plan under an inset on the Map tab, centred on (cx, cy) map metres at Z px a metre, in the box (X, Y, W, H): the
  // site plan near the welfare centre (its rooms and doors, so the way through them reads), Shek Tsai Leng's plan, else the base
  _paintPlan(ctx, X, Y, W, H, cx, cy, Z) {
    ctx.save(); ctx.beginPath(); ctx.rect(X, Y, W, H); ctx.clip();
    if (this.siteplan && Math.hypot(cx - this.siteCentre[0], cy - this.siteCentre[1]) < (this.cfg.siteplan.coverage_m ?? 70)) {
      const R = Math.ceil(Math.hypot(W, H) / 2) + 2, dpr = ctx.getTransform().a;
      const off = this._planCv || (this._planCv = document.createElement('canvas'));
      this.siteplan.draw(off, { era: this.era, at: [cx, cy], northUp: true, R, across: 2 * R / Z, dpr, bare: true });
      const c = (SP_PAD + R) * dpr;
      ctx.drawImage(off, c - W / 2 * dpr, c - H / 2 * dpr, W * dpr, H * dpr, X, Y, W, H);
    } else {
      ctx.translate(X + W / 2, Y + H / 2); ctx.scale(Z, Z); ctx.translate(-cx, -cy);
      ctx.imageSmoothingQuality = 'high';
      const hw = W / 2 / Z + 2, hh = H / 2 / Z + 2;
      if (this.stlInView([cx, cy])) this.stlplan.paint(ctx, cx - hw, cy - hh, cx + hw, cy + hh, Z, window.devicePixelRatio || 1);   // Shek Tsai Leng: the plan (2026-11-25)
      else this.drawBase(ctx, cx - hw, cy - hh, cx + hw, cy + hh);
    }
    ctx.restore();
  }
  // ?route=1 (keymap.routeDebug, handed in by the game): what the route finder knows of the ground, over the plan, on the
  // Map tab: a dot per grid point that can be stood on (darker = more room round it; orange = outside the walk area, inwards
  // only), a red dot per point the collision refused, the line found. To check the walkable space against the plans
  _drawRouteDebug(ctx) {
    const G = this.routeDebug?.(); if (!G || !G.nodes.length) return false;
    const DC = { room: ['rgba(20,80,200,.30)', 'rgba(20,80,200,.38)', 'rgba(20,80,200,.6)', 'rgba(20,80,200,.85)'], out: 'rgba(230,120,0,.85)', refused: 'rgba(210,0,40,.8)', frame: '#1450c8', ...(this.cfg.route?.debug || {}) };
    const F = this.cfg.full_map, MX = LAYOUT.mx, MY = LAYOUT.my, W = Math.min(F.width_px, F.height_px) - 24, X = MX + (F.width_px - W) / 2, Y = MY + 12;
    const N = G.nodes.map(([x, z, c, o]) => [...this.toMap([x, z]), c, o]);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of N) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, Z = Math.min(26, (W - 30) / Math.max(4, x1 - x0, y1 - y0));
    ctx.save();
    ctx.fillStyle = this.pal().base.bg; ctx.fillRect(X, Y, W, W);
    this._paintPlan(ctx, X, Y, W, W, cx, cy, Z);
    ctx.beginPath(); ctx.rect(X, Y, W, W); ctx.clip();
    const pI = ([mx, my]) => [X + W / 2 + (mx - cx) * Z, Y + W / 2 + (my - cy) * Z];
    const r = Math.max(0.8, G.cell * Z * 0.22);
    for (const [x, y, c, o] of N) {
      const [sx, sy] = pI([x, y]);
      ctx.fillStyle = o > 0 ? DC.out : DC.room[c] || DC.room[0];
      ctx.fillRect(sx - r, sy - r, 2 * r, 2 * r);
    }
    ctx.fillStyle = DC.refused;
    for (const [ax, az] of G.walls) { const [sx, sy] = pI(this.toMap([ax, az])); ctx.fillRect(sx - r * 0.7, sy - r * 0.7, 1.4 * r, 1.4 * r); }
    const St = this._routeStyle();
    if (this.route && St) { this._routeStroke(ctx, this.route.pts.map(pI), St, 1); const e = pI(this.route.to); this._goalMark(ctx, e[0], e[1], St); }
    const [ax, ay] = pI(this.pos); this.drawArrow(ctx, ax, ay, this.hdg, 0.8, this.era);
    ctx.restore();
    ctx.save(); ctx.lineWidth = 1.5; ctx.strokeStyle = DC.frame; ctx.strokeRect(X, Y, W, W);
    ctx.font = `500 11px ${this.cfg.font_sans}`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    const t = `route debug · ${N.length} grid points at ${G.cell} m · blue: can be stood on (darker = more room) · orange: outside the walk area · red: refused`;
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(t, X + 8, Y + 6); ctx.fillStyle = DC.frame; ctx.fillText(t, X + 8, Y + 6);
    const bm = [2, 5, 10, 20].find((m) => m * Z >= 60) || 20, bx = X + 12, by = Y + W - 14;   // its own scale bar (the big map's is not this panel's)
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(bx - 6, by - 16, bm * Z + 12, 24);
    ctx.strokeStyle = DC.frame; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 2); ctx.lineTo(bx + bm * Z, by + 2); ctx.lineTo(bx + bm * Z, by - 4); ctx.stroke();
    ctx.fillStyle = DC.frame; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(`${bm} m`, bx + bm * Z / 2, by - 3);
    ctx.restore();
    return true;
  }

  // ---------------------------------------------------------------- "where next" (the author, 2026-11-17: option A of
  // work/mockup/keymap_stuck/, shown after a minute without progress): the stop ringed in gold, a zoomed inset of the
  // stop with you and the goal's pins, and a note. goal: { en, sub, pts: [[x, z] three.js] } or null
  // (2026-11-27: goal.dest, optional: [[x, z]] where the goal really is when pts is a way point on the way there; the route
  // runs to dest, the pins stand there)
  setGoal(goal) {
    if (this.goalHold) return;   // checks only (__test.routeGoal): a goal set by hand stays until it is let go
    this.goal = goal || null; this.dirty = true; this._rt.tick = 0; if (this.onFullReady) this.onFullReady();
  }
  _drawGoal(ctx, proj, st, s) {
    const G = this.goal, F = this.cfg.full_map, gold = '#d9a520', ink = '#3a2f22';
    const D = this.data, o = D.origin, e = D.extent, toMap = ([x, z]) => [x + o.E - e.E0, e.N1 - o.N + z];
    const tr = this._routeStyle() ? this._routeTrim() : null;   // the way there, when one was found (2026-11-27)
    const pts = (tr ? this._dest() || G.pts : G.pts).map(toMap), here = st.find(x => x.here) || st[0];
    if (!here || !pts.length) return;
    const [sx, sy] = proj(here.at), rr = here.r * s + 10;
    ctx.save(); ctx.setLineDash([5, 4]); ctx.lineWidth = 2.5; ctx.strokeStyle = gold; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, 7); ctx.stroke(); ctx.restore();
    const MX = LAYOUT.mx, MY = LAYOUT.my, IW = 300, IH = 240, IX = MX + F.width_px - IW - 18, IY = MY + 300;
    const all = [...pts, this.pos, ...(tr ? tr.pts : [])], xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const Z = Math.max(3, Math.min(9, (IW - 70) / Math.max(1, Math.max(...xs) - Math.min(...xs)), (IH - 70) / Math.max(1, Math.max(...ys) - Math.min(...ys))));
    ctx.save(); ctx.strokeStyle = gold; ctx.lineWidth = 1.5; ctx.beginPath();
    const lx = IX, ly = IY + IH / 2, d = Math.hypot(lx - sx, ly - sy);
    ctx.moveTo(sx + (lx - sx) / d * rr, sy + (ly - sy) / d * rr); ctx.lineTo(lx, ly); ctx.stroke(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.roundRect(IX, IY, IW, IH, 10); ctx.fillStyle = this.pal().base.bg; ctx.fill(); ctx.clip();
    this._paintPlan(ctx, IX, IY, IW, IH, cx, cy, Z);
    const pI = ([mx, my]) => [IX + IW / 2 + (mx - cx) * Z, IY + IH / 2 + (my - cy) * Z];
    if (tr) this._routeStroke(ctx, this._cutStart(tr.pts.map(pI), 9), this._routeStyle(), this.cfg.route.inset_scale ?? 1.1);
    const [ax, ay] = pI(this.pos); this.drawArrow(ctx, ax, ay, this.hdg, 0.9, this.era);
    for (const p of pts) {
      const [gx, gy] = pI(p);
      ctx.save(); ctx.translate(gx, gy);
      ctx.beginPath(); ctx.arc(0, 0, 11, 0, 7); ctx.fillStyle = 'rgba(217,165,32,.22)'; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-9, -12, -9, -24, 0, -24); ctx.bezierCurveTo(9, -24, 9, -12, 0, 0);
      ctx.fillStyle = gold; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = ink; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -16, 3.2, 0, 7); ctx.fillStyle = '#fff8e6'; ctx.fill(); ctx.restore();
    }
    ctx.restore();
    ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = gold; ctx.beginPath(); ctx.roundRect(IX, IY, IW, IH, 10); ctx.stroke();
    ctx.font = `italic 12.5px ${this.cfg.font_serif}`;
    const sub = [];   // the sub line wrapped to the note's width
    for (const w of String(G.sub || '').split(' ').filter(Boolean)) {
      const t = sub.length ? `${sub[sub.length - 1]} ${w}` : w;
      if (sub.length && ctx.measureText(t).width <= IW - 24) sub[sub.length - 1] = t; else sub.push(w);
    }
    const ny = IY + IH + 8, nh = 32 + sub.length * 16;
    ctx.fillStyle = 'rgba(255,250,238,.96)'; ctx.beginPath(); ctx.roundRect(IX, ny, IW, nh, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = ink; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; ctx.font = `600 15px ${this.cfg.font_serif}`;
    ctx.fillText(`Where next: ${G.en}`, IX + 12, ny + 8, IW - 24);
    ctx.font = `italic 12.5px ${this.cfg.font_serif}`; ctx.fillStyle = '#6b5a44';
    sub.forEach((t, i) => ctx.fillText(t, IX + 12, ny + 29 + i * 16));
    ctx.restore();
  }

  // the key (the mockup's legend(); its wording is Claude's draft, note_by: claude, for the author to accept or change)
  _legend(lg, era) {
    const F = this.cfg.full_map, D = this.data, C82 = this.cfg['1982-12'], CP = this.cfg.present, CH = this.cfg.change;
    const B82 = C82.base, BP = CP.base, lang = F.lang;
    const sw = (bg, extra = '') => `<i style="background:${bg};${extra}"></i>`;
    const name = (o) => lang === 'zh' && o.zh ? esc(o.zh) : lang === 'both' && o.zh ? `${esc(o.name)} <span class="km-zh">${esc(o.zh)}</span>` : esc(o.name);
    const here = this.stopHere(era);
    const stopsHtml = D.stops[era].map(o => { const h = here?.n === o.n;
      return `<div class="km-stop ${h ? 'here' : ''}"><span class="n" style="background:${h ? this.cfg.shared.legend_here : this.cfg.shared.legend_stop}">${o.n}</span><div>${name(o)}${h ? ' <span class="km-here">· you are here</span>' : ''}<small>${esc(o.note)}</small></div></div>`; }).join('');
    const cr = D.credits;
    if (era === '1982-12') {
      const keys = [[sw(B82.building, 'border:1px solid ' + B82.building_edge), 'Buildings, huts'], [sw(B82.wood), 'Trees, woods'], [sw(B82.scrub), 'Scrub'],
        [sw(B82.fields), 'Fields'], [sw(B82.water), 'Ponds, river'], [sw('#fff', 'height:5px;border:1.5px solid ' + B82.road_casing), 'Roads, tracks'],
        [sw('repeating-linear-gradient(90deg,' + B82.path + ' 0 5px,transparent 5px 9px)', 'height:2px'), 'Footpaths'],
        [sw('repeating-linear-gradient(135deg,rgba(150,143,128,.6) 0 1px,' + B82.not_traced + ' 1px 6px)'), 'Not traced'],
        [sw('transparent', 'border-top:1px solid #9aa68c;height:0'), 'Hill contours']];
      lg.innerHTML = `<h1 style="font-family:${esc(this.cfg.font_serif)}">December 1982</h1><div class="sub">Kwu Tung and Ho Sheung Heung, the month the aerial photograph was flown</div>
        <h2>This time</h2>${stopsHtml}<div class="src">The time jump at the exit door leads to the present.</div>
        <h2>Key</h2><div class="bks">${keys.map(([i, t]) => `<div class="bk">${i}${t}</div>`).join('')}</div>
        <div class="src">Drawn only from the project's 1982 tracings: the December 1982 aerial photograph (DOP1000-1982) and the 1:1000 survey sheets, editions nearest 1982. Names as written on those sheets. Relief on the hills only (20 m and up), from the LandsD 5 m DTM of 2017/2019: its lowland shows later earthworks, so it is left flat here.</div>
        <div class="credit">${esc(cr.csdi_short)}</div>`;
      return;
    }
    // the present (v3): what changed, each row with its source and rights class; no counts
    const ROWS = [
      [sw('transparent', 'border:1.3px dashed ' + CH.ghost + ';height:9px;width:24px'), 'Huts and buildings gone since December 1982', 'the 1982 tracings (own-work) where no LandsD 2026-09 building stands (csdi-open-data)'],
      [sw('transparent', 'border:1.3px dashed ' + CH.ghost + ';border-radius:7px;height:9px;width:24px'), 'Ponds gone since December 1982', 'the 1982 tracings against PlanD Land Utilization 2024 water (csdi-open-data)'],
      [sw('rgba(166,58,34,.06)', 'border:2.2px solid ' + CH.remain + ';height:8px;width:23px'), 'Remaining Phase: land cleared from 2024', 'NDA works outline, CEDD 7828CL layout plans, traced (own-work; the plans reference-only)'],
      [sw(BP.building_due, 'border:1px solid ' + BP.building_due_edge), 'Buildings inside it, due for clearance', 'LandsD Building 2026-09 in the Remaining Phase (csdi-open-data)'],
      [sw('repeating-linear-gradient(135deg,rgba(95,99,104,.45) 0 1.2px,transparent 1.2px 6px)', 'border:1px solid #dadce0'), 'Vacant land, construction', 'PlanD Land Utilization 2024, class 53 (csdi-open-data)'],
      [sw(CH.tower, 'outline:1.3px dashed ' + CH.lot + ';outline-offset:2px;width:20px;height:9px;margin-left:4px'), 'Lot 279 (FSSTL 279) and its towers', 'LandsD Lot (csdi-open-data); the towers drawn, inferred ±25 %'],
    ];
    const keys = [[sw(BP.building, 'border:1px solid ' + BP.building_edge), 'Buildings'], [sw(CP.legend.woodland), 'Woodland'], [sw(CP.legend.grass), 'Grass, open space'],
      [sw(CP.legend.farmland), 'Farmland'], [sw(BP.water), 'Water'], [sw(BP.highway, 'height:6px;border:1.5px solid ' + BP.highway_casing), 'Highway'],
      [sw('#fff', 'height:5px;border:1.5px solid ' + BP.road_casing), 'Roads']];
    lg.innerHTML = `<h1 style="font-family:${esc(this.cfg.font_sans)};font-weight:500">The present</h1><div class="sub">c. 2024 · one afternoon, 1 August · what changed since December 1982</div>
      <h2>The journey</h2>${stopsHtml}
      <h2>What changed</h2>
      ${ROWS.map(([i, t, src]) => `<div class="chg">${i}<span>${t}</span><small>${src}</small></div>`).join('')}
      <h2>Key</h2><div class="bks">${keys.map(([i, t]) => `<div class="bk">${i}${t}</div>`).join('')}</div>
      <div class="src">Relief: a faint hillshade on the hills only (LandsD 5 m DTM). Not drawn: the First Phase works, resumed private land and cleared government land (they don't change what the player sees; see README).</div>
      <div class="credit">${esc(cr.csdi_short)} ${esc(cr.osm)} ${esc(cr.pland)}</div>`;
  }
}
