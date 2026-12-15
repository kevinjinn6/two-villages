// The small key map drawn as a landscape-architecture site plan (the author, 2026-11-17: option A of the mockup
// work/mockup/keymap_siteplan/, north up, "so we can have the arrow turn on the map"). gp-nt-code, note_by: claude
// (site-plan-designer; ported from the mockup's siteplan.js, option A only). Data: game/assets/keymap/siteplan.json
// (tools/keymap/siteplan_prep.py). Colours and fonts: game/ui_style.yaml keymap.siteplan; the arrow, rim, north badge and
// scale bar: keymap.shared and the era palettes, as the rest of the key map.
//
// The grammar shared by all three: figure-ground (the building you can enter cut in plan, walls poche, doorways open;
// the rest roofs, quieter); the ground never blank (lawn, paving, gravel, beds, water each a fill); line weights from
// heaviest to lightest: cut walls > building outlines > paving and water edges > planting edges; north and a scale bar.

export const PAD = 30;


// ------------------------------------------------------------------ helpers
const P2 = (pts, close = true) => { const p = new Path2D(); pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); if (close) p.closePath(); return p; };
const overlaps = (b, x0, y0, x1, y1) => !(b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1);
const bboxOf = (pts) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };
// a seeded random, so the stipple is the same on every redraw (it must not shimmer while you walk)
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const ROOM_FIRST = ['Waiting hall', 'Side room', 'Corridor', 'Treatment room', 'Dispensary'];
const OPT = { canopy: 'mass', shadow: true, textures: true, swings: true, windows: true, eave: true, others: 'roof' };   // option A

export class SitePlan {
  // style: ui_style.yaml keymap.siteplan; marks: { shared: keymap.shared, eras: { era: { arrow, green, rimbg } } }; fonts
  constructor(data, { style, marks, fonts, soft = false } = {}) {
    this.d = data; this.marks = marks;
    const fam = (f) => String(f || '').replace(/\b(serif|sans)$/, (m) => (m === 'serif' ? fonts.serif : fonts.sans));
    this.pal = {};
    for (const era of ['1982-12', 'present']) {
      this.pal[era] = { ...(style?.[era] || {}) };
      for (const k of Object.keys(this.pal[era])) if (/_font$/.test(k)) this.pal[era][k] = fam(this.pal[era][k]);
    }
    this.FONT_SANS = fonts.sans;
    this.pats = new Map();
    this.off = document.createElement('canvas');
    if (soft) this.off.getContext('2d', { willReadFrequently: true });   // the draw-cost check's software canvas
    this._paths();
  }

  // Path2D objects built once (the redraw only fills them)
  _paths() {
    const d = this.d, M = d.main;
    const poly = (pts) => ({ p: P2(pts), b: bboxOf(pts) });
    this.P = {
      lawn82: poly(d['1982-12'].lawn.poly), fore82: poly(d['1982-12'].forecourt.poly),
      surf82: d['1982-12'].surfaces.map(s => ({ ...poly(s.poly), cls: s.cls })),
      fields82: d['1982-12'].fields.map(f => poly(Array.isArray(f[0][0]) ? f[0] : f)),
      wood82: d['1982-12'].wood.map(w => {
        const p = new Path2D(), e = new Path2D();
        for (const ring of w.rings) ring.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
        p.closePath();
        for (const sc of w.scallop) { e.moveTo(sc[0], sc[1]); for (let i = 2; i < sc.length; i += 4) e.quadraticCurveTo(sc[i], sc[i + 1], sc[i + 2], sc[i + 3]); e.closePath(); }
        return { p, e, b: w.bbox };
      }),
      others82: d['1982-12'].others.map(o => ({ ...poly(o.poly), label: o.label })),
      village82: d['1982-12'].village.map(o => poly(o.poly)),
      lawnP: poly(d.present.lawn.poly), memorial: poly(d.present.memorial.poly), fsw: poly(d.present.fsw.poly),
      brick: d.present.brick.polys.map(poly), gravelP: d.present.gravel_polys.polys.map(poly), beds: d.present.beds.polys.map(poly),
      wkfloor: poly(d.present.walkway_floor.poly), plant: poly(d.present.plant_bld.poly),
      water: d.present.water.map(w => ({ ...poly(w.poly), w })),
      othersP: d.present.others.map(o => ({ ...poly(o.poly), label: o.label })),
      rooms: M.rooms.map(r => poly(r.poly)),
      verandah: poly(M.verandah), eave: poly(M.eave), shell: poly(M.shell),
      walkroof: poly(d.walkway.roof),
    };
    const multi = (list) => { const p = new Path2D(); for (const pts of list) p.addPath(P2(pts)); return p; };
    this.P.poche = multi(M.poche.map(x => x.poly).concat(M.breasts));
    this.P.columns = multi(M.columns.concat(d.walkway.columns));
    this.P.chimneys = multi(M.chimneys);
    this.P.hips = (() => { const p = new Path2D(); for (const [a, b] of M.hips.concat([M.ridge])) { p.moveTo(...a); p.lineTo(...b); } return p; })();
  }

  // a fill pattern fixed to the ground (metres), drawn at the device's resolution; cached per resolution
  _pat(ctx, key, ppm, make, tileM) {
    const k = `${key}@${ppm.toFixed(2)}`;
    let p = this.pats.get(k);
    if (!p) {
      const n = Math.max(4, Math.round(tileM * ppm)), c = document.createElement('canvas');
      c.width = c.height = n;
      const g = c.getContext('2d'); g.scale(n / tileM, n / tileM);
      make(g, tileM, n / tileM);
      p = ctx.createPattern(c, 'repeat');
      p.setTransform(new DOMMatrix().scale(tileM / n));
      this.pats.set(k, p);
    }
    return p;
  }
  stipple(ctx, ppm, colour, perM2, rPx, seed = 7) {
    return this._pat(ctx, `st${colour}${perM2}${rPx}${seed}`, ppm, (g, T, sc) => {
      const R = rng(seed); g.fillStyle = colour;
      const n = Math.round(perM2 * T * T), r = rPx / 10.5;
      for (let i = 0; i < n; i++) { const x = R() * T, y = R() * T; g.beginPath(); g.arc(x, y, r * (0.7 + 0.6 * R()), 0, 7); g.fill(); }
    }, 3);
  }
  hatch(ctx, ppm, colour, spacingM, px) {
    return this._pat(ctx, `ha${colour}${spacingM}${px}`, ppm, (g, T) => {
      g.strokeStyle = colour; g.lineWidth = px / 10.5; g.lineCap = 'square';
      for (let i = -T; i <= 2 * T; i += spacingM) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i - T, T); g.stroke(); }
    }, spacingM * 4);
  }
  herring(ctx, ppm, colour, unit) {   // a herringbone hint at a readable size (the real bricks are 0.2 x 0.1 m: too fine at 20 m across)
    return this._pat(ctx, `hb${colour}${unit}`, ppm, (g, T) => {
      g.strokeStyle = colour; g.lineWidth = 0.6 / 10.5; g.lineJoin = 'miter';
      for (let y = 0; y < T + unit; y += unit) {
        g.beginPath();
        for (let x = 0, i = 0; x <= T + unit; x += unit, i++) { const yy = y + (i % 2 ? unit / 2 : 0); i ? g.lineTo(x, yy) : g.moveTo(x, yy); }
        g.stroke();
      }
    }, unit * 4);
  }

  // ---------------------------------------------------------------- the small map
  // o: { era, at: [x, y] map metres, bearing (deg clockwise from north), northUp (default true), k (enlargement), dpr,
  //      R (disc radius px), across (m), arrowScale,
  //      over(ctx, proj, { CX, CY, R, s, keep(box) }): drawn over the plan and under its names, inside the disc (the way to
  //      the goal, 2026-11-27; keep: a screen box the names stay off); top(ctx, proj, { CX, CY, R, s }): over the rim, under
  //      your arrow; scaleTop(): true puts the scale bar at the top of the disc;
  //      bare: the plan and its names only (no disc shadow, rim, north, scale bar or arrow): for an inset cut from it }
  draw(cv, o) {
    const C = this.pal[o.era], E = this.marks.eras[o.era], SHARED = this.marks.shared, d = this.d;
    const k = o.k || 1, dpr = o.dpr || 1, R = o.R || 105, across = o.across || 20, base = k * dpr;
    const size = 2 * (R + PAD);
    if (cv.width !== Math.round(size * base)) { cv.width = cv.height = Math.round(size * base); cv.style.width = cv.style.height = `${size * k}px`; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.setTransform(base, 0, 0, base, 0, 0);
    const CX = PAD + R, CY = PAD + R, s = 2 * R / across, ppm = s * base, px = 1 / s;   // px: one screen pixel in metres
    const northUp = o.northUp ?? true;
    const h = (o.bearing || 0) * Math.PI / 180, rot = northUp ? 0 : -h;
    const [X, Y] = o.at, rv = R / s + 1.5;
    const vx0 = X - rv, vy0 = Y - rv, vx1 = X + rv, vy1 = Y + rv;
    const vis = (b) => overlaps(b, vx0, vy0, vx1, vy1);
    // the disc
    if (!o.bare) { ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, R + 7, 0, 7); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 18; ctx.fillStyle = E.rimbg; ctx.fill(); ctx.restore(); }
    ctx.save(); ctx.beginPath(); ctx.arc(CX, CY, R, 0, 7); ctx.clip();
    const mapT = () => { ctx.translate(CX, CY); ctx.rotate(rot); ctx.scale(s, s); ctx.translate(-X, -Y); };
    ctx.save(); mapT();
    const fill = (P, colour, edge, ew = 1, dash) => {
      if (colour) { ctx.fillStyle = colour; ctx.fill(P.p || P); }
      if (edge) { ctx.lineWidth = ew * px; ctx.strokeStyle = edge; if (dash) ctx.setLineDash(dash.map(v => v * px)); ctx.stroke(P.p || P); if (dash) ctx.setLineDash([]); }
    };
    const lineSet = (lines, colour, wM, minPx = 1, cap = 'round') => {
      ctx.save(); ctx.strokeStyle = colour; ctx.lineCap = cap; ctx.lineJoin = 'round';
      for (const l of lines) { const pts = l.c || l; const w = l.w ?? wM; if (!vis(bboxOf(pts))) continue; ctx.lineWidth = Math.max(minPx * px, w); ctx.stroke(P2(pts, false)); }
      ctx.restore();
    };
    // the ground plane --------------------------------------------------------------------------------------
    ctx.fillStyle = C.paper; ctx.fillRect(vx0, vy0, 2 * rv, 2 * rv);
    const trees = [];   // [x, y, r, trunk?]
    const woods = [];
    if (o.era === '1982-12') {
      const D = d['1982-12'], P = this.P;
      // rough grass everywhere outside the lawn (inferred): a tint and a sparse stipple
      ctx.fillStyle = C.rough; ctx.fillRect(vx0, vy0, 2 * rv, 2 * rv);
      if (OPT.textures && C.rough_dot) { ctx.fillStyle = this.stipple(ctx, ppm, C.rough_dot, 1.2, 0.55, 3); ctx.fillRect(vx0, vy0, 2 * rv, 2 * rv); }
      for (const f of P.fields82) if (vis(f.b)) fill(f, C.fields);
      for (const sf of P.surf82) if (vis(sf.b) && sf.cls === 'road') fill(sf, C.road, C.road_edge, 1);
      const hardFill = OPT.textures && C.hard_dot ? null : C.hard;
      for (const sf of P.surf82) if (vis(sf.b) && sf.cls === 'yard') { fill(sf, C.hard); if (!hardFill) { ctx.fillStyle = this.stipple(ctx, ppm, C.hard_dot, 9, 0.38, 11); ctx.fill(sf.p); } }
      for (const sf of P.surf82) if (vis(sf.b) && sf.cls === 'path') fill(sf, C.path, C.hard_edge, 0.8);
      if (vis(P.fore82.b)) { fill(P.fore82, C.hard); if (!hardFill) { ctx.fillStyle = this.stipple(ctx, ppm, C.hard_dot, 9, 0.38, 11); ctx.fill(P.fore82.p); } fill(P.fore82, null, C.hard_edge, 1); }
      if (vis(P.lawn82.b)) fill(P.lawn82, C.lawn, C.lawn_edge, 0.9);
      // shrubs: opaque masses on the ground (they are below eye level)
      for (const t of D.trees) {
        const [x, y] = t.at;
        if (t.kind === 'shrub') { if (x + t.r < vx0 || x - t.r > vx1 || y + t.r < vy0 || y - t.r > vy1) continue;
          const p = new Path2D(); p.arc(x, y, t.r, 0, 7); fill(p, C.shrub, C.shrub_edge, 0.8); }
        else trees.push([x, y, t.r, true]);
      }
      for (const w of P.wood82) if (vis(w.b)) woods.push(w);
    } else {
      const D = d.present, P = this.P;
      if (vis(P.lawnP.b)) fill(P.lawnP, C.lawn, C.lawn_edge, 0.8);
      if (C.mown !== C.lawn) lineSet(D.grass_paths.lines, C.mown, null, 1);
      for (const b of P.beds) if (vis(b.b)) {
        fill(b, C.bed);
        if (OPT.textures && C.bed_dot) { ctx.fillStyle = this.stipple(ctx, ppm, C.bed_dot, 3.5, 0.9, 5); ctx.fill(b.p); }
        if (C.bed_edge) fill(b, null, C.bed_edge, 0.8);
      }
      // the wedelia drifts (positions inferred +-2 m) are left off: blobs under the canopy that said nothing (removed on review)
      if (C.drift && o.drifts) { const p = new Path2D(); for (const [x, y, r] of D.drifts.circles) { p.moveTo(x + r, y); p.arc(x, y, r, 0, 7); } ctx.fillStyle = C.drift; ctx.fill(p); }
      // gravel: polygons and the paths' centrelines at their widths; a stipple
      const gv = OPT.textures ? this.stipple(ctx, ppm, C.gravel_dot, 22, 0.42, 9) : null;
      for (const g of P.gravelP) if (vis(g.b)) { fill(g, C.gravel); if (gv) { ctx.fillStyle = gv; ctx.fill(g.p); } if (C.gravel_edge) fill(g, null, C.gravel_edge, 0.7); }
      if (C.gravel_edge) lineSet(D.gravel_lines.lines.map(l => ({ c: l.c, w: l.w + 1.4 * px })), C.gravel_edge, null, 1);
      lineSet(D.gravel_lines.lines, C.gravel, null, 1);
      if (gv) lineSet(D.gravel_lines.lines, gv, null, 1);
      // herringbone brick
      const hb = OPT.textures ? this.herring(ctx, ppm, C.brick_line, 0.55) : null;
      for (const b of P.brick) if (vis(b.b)) { fill(b, C.brick); if (hb) { ctx.fillStyle = hb; ctx.fill(b.p); } }
      if (C.brick_edge) for (const b of P.brick) if (vis(b.b)) fill(b, null, C.brick_edge, 0.8);
      if (vis(P.wkfloor.b)) fill(P.wkfloor, C.brick, C.brick_edge, 0.8);
      lineSet(D.hedges.lines, C.hedge, D.hedges.w, 2, 'round');
      for (const t of D.trees) trees.push([t[0], t[1], t[2], t[3] ?? 1]);   // [x, y, r, k]: k 1 a tree, k 0 canopy fill (no trunk)
    }
    // planting: canopy ----------------------------------------------------------------------------------------
    const vt = trees.filter(([x, y, r]) => x + r > vx0 && x - r < vx1 && y + r > vy0 && y - r < vy1);
    // the present's trees as lit crowns (the author, 2026-11-18: option D of work/mockup/keymap_trees/, "yes D"): every disc
    // makes the canopy mass; the real trees (k 1) sit on it as crowns lit by the scene's sun, small over big, each with its
    // trunk; LandsD's canopy-fill discs (k 0) are canopy only. 1982 unchanged (its palette has no crown)
    const lit = o.era === 'present' && !!C.crown;
    const canopyPath = (grow = 0, dx = 0, dy = 0) => {
      const p = new Path2D();
      for (const [x, y, r] of vt) { p.moveTo(x + dx + r + grow, y + dy); p.arc(x + dx, y + dy, r + grow, 0, 7); }
      return p;
    };
    const crowns = lit ? vt.filter(t => t[3]).sort((a, b) => b[2] - a[2] || a[1] - b[1]) : [];   // big first, the small on top
    if (OPT.canopy === 'mass' && (vt.length || woods.length)) {
      if (OPT.shadow) {   // the scene's own sun (scene_light.json): 1982 21 Dec 09:30 (az 135, el 28: shadows fall north-west,
        // long); present 1 Aug 16:00 (az 275: east). The mockup had the 12:41 photo sun for 1982 (corrected 2026-11-17)
        const sv = o.era === '1982-12' ? [-0.85, -0.85] : [1.1, 0.09];
        ctx.save(); ctx.fillStyle = C.shadow_rgba; ctx.fill(canopyPath(0, ...sv));
        ctx.translate(...sv); for (const w of woods) ctx.fill(w.e); ctx.restore();
      }
      // one merged mass: the edge drawn under the fill on a layer, so only the union's outside edge shows; then the
      // layer over the ground at the era's alpha (the paths under the trees still read)
      const g = this._layer(cv);
      g.setTransform(base, 0, 0, base, 0, 0); g.translate(CX, CY); g.rotate(rot); g.scale(s, s); g.translate(-X, -Y);
      g.fillStyle = C.canopy_edge; g.fill(canopyPath((C.canopy_edge_px ?? 1.3) * px));
      g.lineWidth = 2.6 * px; g.strokeStyle = C.canopy_edge; g.lineJoin = 'round'; for (const w of woods) g.stroke(w.e);
      g.fillStyle = C.canopy; g.fill(canopyPath()); for (const w of woods) g.fill(w.e);
      if (lit) {
        const sv = [1.1, 0.09], sl = Math.hypot(...sv), ux = -sv[0] / sl, uy = -sv[1] / sl;   // towards the 16:00 sun
        for (const [x, y, r, k2] of crowns) {
          if (!k2) continue;
          g.fillStyle = C.crown_edge; g.beginPath(); g.arc(x, y, r + C.crown_edge_px * px, 0, 7); g.fill();
          g.fillStyle = C.crown; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
          const gr = g.createRadialGradient(x + ux * 0.38 * r, y + uy * 0.38 * r, 0, x, y, r);   // light on the sun's side
          gr.addColorStop(0, C.crown_hi); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, C.crown_lo);
          g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        }
      }
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = C.canopy_alpha; ctx.drawImage(this.off, 0, 0); ctx.restore();
    } else if (vt.length || woods.length) {
      // dripline (B: with a light wash) or outline only (C): the union's edge, the inside erased on a layer
      if (C.canopy) { ctx.fillStyle = C.canopy; ctx.fill(canopyPath()); for (const w of woods) ctx.fill(w.e); }
      const g = this._layer(cv);
      g.setTransform(base, 0, 0, base, 0, 0); g.translate(CX, CY); g.rotate(rot); g.scale(s, s); g.translate(-X, -Y);
      const ew = OPT.canopy === 'dripline' ? 1.0 : 1.4;
      g.fillStyle = C.canopy_edge; g.fill(canopyPath(ew * px)); g.lineWidth = 2 * ew * px; g.strokeStyle = C.canopy_edge; g.lineJoin = 'round';
      for (const w of woods) g.stroke(OPT.canopy === 'dripline' ? w.e : w.p);
      g.globalCompositeOperation = 'destination-out'; g.fill(canopyPath()); for (const w of woods) g.fill(OPT.canopy === 'dripline' ? w.e : w.p);
      g.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.off, 0, 0); ctx.restore();
    }
    // water over the canopy (a named place the player looks for; the canopy would turn it green): a lighter fill, an
    // edge line; the paddy's concrete ring as a kerb
    if (o.era === 'present') for (const w of this.P.water) if (vis(w.b)) {
      if (w.w.kerb && C.kerb) { ctx.save(); ctx.lineWidth = Math.max(2 * px, w.w.kerb * 2); ctx.strokeStyle = C.kerb; ctx.stroke(w.p); ctx.restore(); }
      fill(w, C.water, C.water_edge, 1.1);
    }
    // trunks: a point at each tree's centre (not for the woods: their stems are not mapped)
    ctx.save(); ctx.fillStyle = C.trunk; ctx.strokeStyle = C.trunk;
    if (lit) {   // a trunk only for a tree, and only where its own crown is on top (no smaller crown drawn over it)
      for (const [x, y, r, k2] of crowns) {
        if (!k2 || crowns.some(([x2, y2, r2]) => (r2 < r || (r2 === r && y2 > y)) && Math.hypot(x2 - x, y2 - y) < r2 - 0.3)) continue;
        const tr = C.trunk_px * px;
        if (C.trunk_ring) { ctx.fillStyle = C.trunk_ring; ctx.beginPath(); ctx.arc(x, y, tr + C.trunk_ring_px * px, 0, 7); ctx.fill(); }
        ctx.fillStyle = C.trunk; ctx.beginPath(); ctx.arc(x, y, tr, 0, 7); ctx.fill();
      }
    } else for (const [x, y, r] of vt) {
      if (r < 1.2) continue;
      const tr = (OPT.canopy === 'dripline' ? 1.7 : 1.35) * px;
      ctx.beginPath(); ctx.arc(x, y, tr, 0, 7);
      if (OPT.canopy === 'dripline') { ctx.lineWidth = 0.8 * px; ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - tr * 1.9, y); ctx.lineTo(x + tr * 1.9, y); ctx.moveTo(x, y - tr * 1.9); ctx.lineTo(x, y + tr * 1.9); ctx.stroke(); }
      else ctx.fill();
    }
    ctx.restore();
    // buildings ----------------------------------------------------------------------------------------------
    const roofStyle = (P, label, light = false) => {
      if (OPT.others === 'hatch') {
        fill(P, C.other); ctx.fillStyle = this.hatch(ctx, ppm, C.hatch, light ? 0.9 : 0.6, 0.7); ctx.fill(P.p);
        fill(P, null, light ? C.village_edge : C.other_edge, light ? 0.9 : 1.3);
      } else fill(P, light ? C.village : C.other, light ? C.village_edge : C.other_edge, light ? 0.8 : 1.2);
    };
    const M = d.main, P = this.P;
    if (o.era === '1982-12') {
      for (const v of P.village82) if (vis(v.b)) roofStyle(v, null, true);
      for (const b of P.others82) if (vis(b.b)) roofStyle(b);
      this._walkway(ctx, C, OPT, px, vis, fill, true);
      if (vis(P.shell.b)) this._planCut(ctx, C, OPT, px, fill);
    } else {
      for (const b of P.othersP) if (vis(b.b)) roofStyle(b);
      if (vis(P.plant.b)) roofStyle(P.plant);
      this._walkway(ctx, C, OPT, px, vis, fill, false);
      if (vis(P.eave.b)) {   // the Main Block, shut: its roof plan (hipped, the 2010 LiDAR ridge, the chimneys)
        roofStyle(P.eave);
        if (C.roof_line) { ctx.save(); ctx.lineWidth = 0.8 * px; ctx.strokeStyle = C.roof_line; ctx.stroke(P.hips); ctx.restore(); }
        fill(P.chimneys, C.other_edge);
      }
    }
    ctx.restore();   // out of map space
    // labels ------------------------------------------------------------------------------------------------
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const proj = ([x, y]) => { const dx = (x - X) * s, dy = (y - Y) * s; return [CX + dx * cr - dy * sr, CY + dx * sr + dy * cr]; };
    const inDisc = (x, y) => (x - CX) ** 2 + (y - CY) ** 2 < (R - 4) ** 2;
    const placed = o.bare ? [] : [[CX - 16, CY - 20, CX + 16, CY + 16]];   // the player's arrow
    // the way to the goal: over the plan, under the names; keep(box) holds a place the names then stay off (its rim label, its goal ring)
    if (o.over) { ctx.save(); o.over(ctx, proj, { CX, CY, R, s, keep: (box) => placed.push(box) }); ctx.restore(); }
    const put = (lines, at, font, colour, halo, need = null) => {
      ctx.font = font; const lh = parseFloat(font.match(/([\d.]+)px/)[1]) * 1.2;
      const tw = Math.max(...lines.map(t => ctx.measureText(t).width));
      if (need && (tw > need.along || lines.length * lh > need.across)) return false;
      const [x, y] = proj(at), box = [x - tw / 2 - 2, y - lines.length * lh / 2, x + tw / 2 + 2, y + lines.length * lh / 2];
      if (placed.some(q => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) return false;
      if (![[box[0], box[1]], [box[2], box[1]], [box[0], box[3]], [box[2], box[3]]].every(([a, b]) => inDisc(a, b))) return false;
      placed.push(box);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      lines.forEach((t, i) => { const yy = y + (i - (lines.length - 1) / 2) * lh; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = halo; ctx.strokeText(t, x, yy); ctx.fillStyle = colour; ctx.fillText(t, x, yy); });
      return true;
    };
    ctx.save();
    if (o.era === '1982-12') {
      const rank = (r) => { const i = ROOM_FIRST.indexOf(r.label); return i < 0 ? 99 : i; };
      for (const r of M.rooms.filter(r => r.label).sort((a, b) => rank(a) - rank(b))) {
        ctx.font = C.room_font;
        const along = Math.max(r.w_m, r.h_m) * s, across2 = Math.min(r.w_m, r.h_m) * s;
        let lines = [r.label];
        if (ctx.measureText(r.label).width > along - 4 && r.label.includes(' ')) lines = r.label.split(' ');
        // the room's centre, else along its long side (the room you stand in keeps its name beside your arrow)
        const [p0, p1, p2] = r.poly, ax = (r.w_m >= r.h_m ? [p1[0] - p0[0], p1[1] - p0[1]] : [p2[0] - p1[0], p2[1] - p1[1]]);
        const bx = (r.w_m >= r.h_m ? [p2[0] - p1[0], p2[1] - p1[1]] : [p1[0] - p0[0], p1[1] - p0[1]]);
        for (const [f, g] of [[0, 0], [0.28, 0], [-0.28, 0], [0, 0.3], [0, -0.3], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) if (put(lines, [r.centre[0] + ax[0] * f + bx[0] * g, r.centre[1] + ax[1] * f + bx[1] * g], C.room_font, C.label, C.halo, { along: along * 2.1, across: across2 * 1.5 + 4 })) break;
      }
      const oc = OPT.others === 'solid' ? C.label2 : C.label2;
      for (const b of this.P.others82) if (b.label && vis(b.b)) {
        const c = [(b.b[0] + b.b[2]) / 2, (b.b[1] + b.b[3]) / 2];
        put([b.label], c, C.room_font, OPT.others === 'solid' ? '#ffffff' : oc, OPT.others === 'solid' ? 'rgba(60,52,42,0.85)' : C.halo);
      }
      { const wr = d.walkway.roof, c = [(wr[0][0] + wr[2][0]) / 2, (wr[0][1] + wr[2][1]) / 2]; if (vis(bboxOf(wr))) put(['Walkway'], c, C.room_font, C.label, C.halo); }
    } else {
      const D = d.present;
      for (const w of D.water) {
        const b = bboxOf(w.poly); if (!vis(b)) continue;
        const c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        // the name on the water, else just beside it (above, below)
        for (const dy of [0, -(b[3] - b[1]) / 2 - 1.2, (b[3] - b[1]) / 2 + 1.2]) if (put([`${w.label} ${w.zh}`], [c[0], c[1] + dy], C.area_font, C.water_label, C.halo)) break;
      }
      for (const l of D.labels) for (const [dx, dy] of [[0, 0], [0, -2.5], [0, 2.5], [3, 0], [-3, 0], [0, -4.5], [0, 4.5]]) if (put([`${l.text} ${l.zh}`], [l.at[0] + dx, l.at[1] + dy], C.area_font, C.area, C.halo)) break;
      const mb = M.shell, c = [(mb[0][0] + mb[2][0]) / 2, (mb[0][1] + mb[2][1]) / 2];
      const lbc = OPT.others === 'solid' ? '#ffffff' : C.label2, lbh = OPT.others === 'solid' ? 'rgba(70,75,80,0.85)' : C.halo;
      put(['Main Block'], c, C.room_font, lbc, lbh);
      for (const b of this.P.othersP) if (vis(b.b)) put([b.label], [(b.b[0] + b.b[2]) / 2, (b.b[1] + b.b[3]) / 2], C.room_font, lbc, lbh);
    }
    ctx.restore();
    ctx.restore();   // out of the disc's clip
    if (o.bare) return;
    // the rim, north, scale bar, you (as the game) -----------------------------------------------------------
    ctx.beginPath(); ctx.arc(CX, CY, R + 3.5, 0, 7); ctx.lineWidth = 7; ctx.strokeStyle = E.rimbg; ctx.stroke();
    ctx.beginPath(); ctx.arc(CX, CY, R + 7.5, 0, 7); ctx.lineWidth = 1; ctx.strokeStyle = SHARED.rim; ctx.stroke();
    const na = rot - Math.PI / 2, nx = CX + Math.cos(na) * (R + 4), ny = CY + Math.sin(na) * (R + 4);
    ctx.beginPath(); ctx.arc(nx, ny, 12, 0, 7); ctx.fillStyle = E.green; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = E.rimbg; ctx.stroke();
    ctx.fillStyle = SHARED.badge_text; ctx.font = `600 12px ${this.FONT_SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5);
    const sbm = 5, sb = sbm * s, sx0 = CX - sb / 2, sy0 = o.scaleTop?.() ? CY - R + 34 : CY + R - (o.you?.[1] ? 18 : 22);   // (scaleTop: the way to the goal leaves by the bottom of the disc)
    ctx.fillStyle = SHARED.scale_back; ctx.fillRect(sx0 - 6, sy0 - 13, sb + 12, 20);
    ctx.strokeStyle = SHARED.scale_line; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(sx0, sy0 - 3); ctx.lineTo(sx0, sy0 + 2); ctx.lineTo(sx0 + sb, sy0 + 2); ctx.lineTo(sx0 + sb, sy0 - 3); ctx.stroke();
    ctx.fillStyle = SHARED.scale_text; ctx.font = `10px ${this.FONT_SANS}`; ctx.fillText(`${sbm} m`, sx0 + sb / 2, sy0 - 5);
    if (o.top) { ctx.save(); o.top(ctx, proj, { CX, CY, R, s }); ctx.restore(); }
    this._arrow(ctx, CX + (o.you?.[0] || 0), CY + (o.you?.[1] || 0), northUp ? h : 0, o.arrowScale || 1.1, E, SHARED);   // (o.you: where you stand on the disc, px from its middle: below it when the plan turns with you)
  }

  _layer(cv) {
    const off = this.off;
    if (off.width !== cv.width || off.height !== cv.height) { off.width = cv.width; off.height = cv.height; }
    const g = off.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, off.width, off.height); g.globalCompositeOperation = 'source-over';
    return g;
  }

  _walkway(ctx, C, OPT, px, vis, fill, era82) {
    const W = this.P.walkroof;
    if (!vis(W.b)) return;
    if (era82) fill(W, C.verandah);
    // the roof overhead: a dashed outline; its four brick columns cut
    ctx.save(); ctx.lineWidth = 0.9 * px; ctx.strokeStyle = C.other_edge || C.plinth; ctx.setLineDash([3 * px, 2 * px]); ctx.stroke(W.p); ctx.restore();
    // its columns: poche in 1982 (cut in plan); in the present a lighter grey (the author, 2026-11-18: the dark squares
    // "read too much as trunks")
    ctx.fillStyle = C.column || C.poche; ctx.fill(this.P.columns);
  }

  // the Main Block cut in plan (1982: the one building you go into)
  _planCut(ctx, C, OPT, px, fill) {
    const M = this.d.main, P = this.P;
    fill(P.verandah, C.verandah);
    for (const r of P.rooms) fill(r, C.floor);
    // the plinth's edge (the verandah stands 0.85 m up): a building-outline weight
    ctx.save(); ctx.lineWidth = 1.1 * px; ctx.strokeStyle = C.plinth; ctx.stroke(P.verandah.p); ctx.restore();
    // the walls cut: poche at their thickness (outer 0.3 m, spine 0.275, partitions down to 0.08 m, never under 1 px)
    ctx.fillStyle = C.poche; ctx.fill(P.poche);
    ctx.save(); ctx.strokeStyle = C.poche; ctx.lineCap = 'butt';
    const minW = (OPT.others === 'solid' ? 1.6 : 1.1) * px;
    for (const w of M.inner) { ctx.lineWidth = Math.max(minW, w.t); ctx.beginPath(); ctx.moveTo(...w.line[0]); ctx.lineTo(...w.line[1]); ctx.stroke(); }
    ctx.restore();
    ctx.fillStyle = C.poche; ctx.fill(P.columns);
    if (OPT.windows) {   // a window: the wall's gap with the glass as a thin line
      ctx.save(); ctx.strokeStyle = C.glass; ctx.lineWidth = 0.75 * px; ctx.lineCap = 'butt';
      for (const w of M.windows) { ctx.beginPath(); ctx.moveTo(...w.line[0]); ctx.lineTo(...w.line[1]); ctx.stroke(); }
      ctx.restore();
    } else {   // C: the windows read as wall
      ctx.save(); ctx.strokeStyle = C.poche; ctx.lineCap = 'butt'; ctx.lineWidth = 0.3;
      for (const w of M.windows) { ctx.beginPath(); ctx.moveTo(...w.line[0]); ctx.lineTo(...w.line[1]); ctx.stroke(); }
      ctx.restore();
    }
    // doors: an open leaf at 90 deg with its swing (inferred: hinge side and direction are not in any source); a shut
    // door as its leaf across the opening (the game's state)
    ctx.save(); ctx.lineCap = 'round';
    for (const dr of M.doors) for (const lf of dr.leaves) {
      const [hx, hy] = lf.hinge, [cx, cy] = lf.closed, [ox, oy] = lf.open, r = Math.hypot(cx - hx, cy - hy);
      const shut = !/^open/.test(dr.state);
      if (shut) { ctx.strokeStyle = C.poche; ctx.lineWidth = 1.3 * px; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(cx, cy); ctx.stroke(); continue; }
      if (!OPT.swings) continue;
      ctx.strokeStyle = C.poche; ctx.lineWidth = 0.9 * px; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ox, oy); ctx.stroke();
      const a0 = Math.atan2(oy - hy, ox - hx), a1 = Math.atan2(cy - hy, cx - hx);
      let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      ctx.strokeStyle = C.swing; ctx.lineWidth = 0.6 * px; ctx.beginPath(); ctx.arc(hx, hy, r, a0, a1, da < 0); ctx.stroke();
    }
    ctx.restore();
    if (OPT.eave && C.eave) {   // the roof's edge overhead (0.7 m out): dashed, the lightest line
      ctx.save(); ctx.lineWidth = 0.7 * px; ctx.strokeStyle = C.eave; ctx.setLineDash([2.5 * px, 2 * px]); ctx.stroke(P.eave.p); ctx.restore();
    }
  }

  _arrow(ctx, x, y, ang, k, E, SHARED) {   // as the game's drawArrow
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 58 * k); g.addColorStop(0, SHARED.arrow_cone); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 58 * k, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.scale(k, k); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1;
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(8.5, 10); ctx.lineTo(0, 4.5); ctx.lineTo(-8.5, 10); ctx.closePath();
    ctx.fillStyle = E.arrow; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = SHARED.arrow_edge; ctx.stroke();
    ctx.restore();
  }
}
