// Shek Tsai Leng's key map as a site plan (note_by: claude, 2026-11-25, the play agent; the site-plan designer's option A of
// work/mockup/stl_keymap_2026-11-25/, approved by the author 2026-11-25: "use A important to be able to see where to go for
// this epoch"). Data: game/assets/keymap/stl_plan.json (tools/keymap/stl_plan_prep.py: the scene's own roofs, ground, impostor
// trees, vats and edge stops, and the walk area of game/test/sc-stl-present-lit.yaml), in key-map metres (x = E - 827950,
// y = 841500 - N). Style: game/ui_style.yaml keymap.stlplan.
//
// What it draws (option A, "the walk ground as the figure"), into the caller's transform (key-map metres, any scale):
//   the ground out of reach one tone down, lightly stippled; the walk ground the lightest (paving stippled, earth warm
//   off-white) with a hairline at its edge; the vats as low pale masses; one merged canopy, see-through, kept off the way
//   (only a faint veil over the walk ground) with dots for the big trunks; buildings poured dark grey with a crisp edge (the
//   scene's own roofs); the square's open canopy as a dashed roof outline; the edge stops as small dark masses.
// This partly reverses the 2026-11-17 rule "the walk area is not drawn" (keymap.js setBounds): for the present's Shek Tsai
// Leng the walk ground is drawn as the lightest fill; the welfare-centre scenes are unchanged.
// Tiers: buildings sourced (LandsD 3D models as placed in the scene); ground positions sourced, materials inferred; the walk
// area rule-based; trees analogue (species) on LandsD crowns; vats inferred / dramatised as in the scene. A drawing, not evidence.

const P2 = (rings) => { const p = new Path2D(); for (const r of rings) { r.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); p.closePath(); } return p; };
const bb = (rings) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, y] of rings[0]) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class StlPlan {
  // data: stl_plan.json; style: ui_style.yaml keymap.stlplan
  constructor(data, style = {}) {
    this.d = data; this.st = style;
    const S = (k) => (data[k] || []).map((r) => ({ p: P2(r), b: bb(r) }));
    this.P = { bldg: S('buildings'), hard: S('hard'), walk: P2((data.walk || []).flat()), canopy: S('canopy'), vm: S('vat_masses'), edges: S('edges') };
    this.canopyRoof = (data.canopy_roof || []).map((r) => P2([r]));
    // the centre of the walk ground: the plan is drawn within coverage_m of it
    const xs = (data.walk?.[0]?.[0] || []).map((p) => p[0]), ys = (data.walk?.[0]?.[0] || []).map((p) => p[1]);
    this.centre = xs.length ? [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2] : [0, 0];
    this.pats = new Map();
  }

  covers([x, y]) { return Math.hypot(x - this.centre[0], y - this.centre[1]) < (this.st.coverage_m ?? 110); }

  _pat(ctx, key, ppm, make, T) {
    const k = `${key}@${ppm.toFixed(2)}`; let p = this.pats.get(k);
    if (!p) {
      const n = Math.max(4, Math.round(T * ppm)), c = document.createElement('canvas'); c.width = c.height = n;
      const g = c.getContext('2d'); g.scale(n / T, n / T); make(g, T);
      p = ctx.createPattern(c, 'repeat'); p.setTransform(new DOMMatrix().scale(T / n)); this.pats.set(k, p);
      if (this.pats.size > 40) this.pats.delete(this.pats.keys().next().value);   // (a zoom per inset: keep a few)
    }
    return p;
  }
  stipple(ctx, ppm, colour, perM2, rPx, seed) {
    return this._pat(ctx, `s${colour}${perM2}${rPx}${seed}`, ppm, (g, T) => { const R = rng(seed); g.fillStyle = colour; const n = Math.round(perM2 * T * T);
      for (let i = 0; i < n; i++) { g.beginPath(); g.arc(R() * T, R() * T, rPx / 10.5 * (0.7 + 0.6 * R()), 0, 7); g.fill(); } }, 3);
  }

  // paint the plan into ctx, whose transform is key-map metres -> pixels at s px a metre (dpr: the canvas's pixel ratio);
  // [x0, y0, x1, y1]: the metres in view
  paint(ctx, x0, y0, x1, y1, s, dpr = 1) {
    const C = this.st, d = this.d, ppm = s * dpr, px = 1 / s, P = this.P;
    const vis = (b) => !(b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1);
    const all = (list, fill, edge, ew) => { for (const q of list) if (vis(q.b)) { if (fill) { ctx.fillStyle = fill; ctx.fill(q.p, 'evenodd'); } if (edge) { ctx.lineWidth = ew * px; ctx.strokeStyle = edge; ctx.stroke(q.p); } } };
    const W = x1 - x0, H = y1 - y0;
    // the ground out of reach
    ctx.fillStyle = C.out; ctx.fillRect(x0, y0, W, H);
    if (C.out_dot) { ctx.fillStyle = this.stipple(ctx, ppm, C.out_dot, 1.6, 0.6, 3); ctx.fillRect(x0, y0, W, H); }
    // the walk ground: the lightest; its paving stippled, its earth warm
    ctx.save(); ctx.clip(P.walk, 'evenodd');
    ctx.fillStyle = C.walk_earth; ctx.fillRect(x0, y0, W, H);
    for (const q of P.hard) if (vis(q.b)) { ctx.fillStyle = C.walk; ctx.fill(q.p, 'evenodd'); ctx.fillStyle = this.stipple(ctx, ppm, C.walk_dot, 7, 0.38, 11); ctx.fill(q.p, 'evenodd'); }
    ctx.restore();
    ctx.lineWidth = (C.edge_px ?? 1) * px; ctx.strokeStyle = C.edge; ctx.stroke(P.walk);
    // the vats: low things on the ground
    const vp = new Path2D();
    for (const [x, y, r] of d.vats || []) if (x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1) { vp.moveTo(x + r, y); vp.arc(x, y, r, 0, 7); }
    ctx.fillStyle = C.vat; ctx.fill(vp); all(P.vm, C.vat);
    ctx.lineWidth = 0.7 * px; ctx.strokeStyle = C.vat_edge; ctx.stroke(vp); for (const q of P.vm) if (vis(q.b)) ctx.stroke(q.p);
    // the trees: one merged canopy, see-through, its edge where it meets open ground; over the walk ground only a veil
    const cvis = P.canopy.filter((q) => vis(q.b));
    if (cvis.length) {
      const cp = new Path2D(); for (const q of cvis) cp.addPath(q.p);
      const outside = new Path2D(); outside.rect(x0 - 1, y0 - 1, W + 2, H + 2); outside.addPath(P.walk);
      const paint = () => { ctx.fillStyle = C.canopy; ctx.fill(cp, 'evenodd'); ctx.lineWidth = 1.2 * px; ctx.strokeStyle = C.canopy_edge; ctx.stroke(cp); };
      ctx.save(); ctx.clip(outside, 'evenodd'); paint(); ctx.restore();
      ctx.save(); ctx.clip(P.walk, 'evenodd'); ctx.globalAlpha = C.over_way ?? 0.15; paint(); ctx.restore();
      ctx.fillStyle = C.trunk;
      for (const [x, y, r] of d.trees || []) if (r >= 2.2 && x > x0 && x < x1 && y > y0 && y < y1) { ctx.beginPath(); ctx.arc(x, y, 1.2 * px, 0, 7); ctx.fill(); }
    }
    // the buildings: poured, one crisp edge, over the planting
    all(P.bldg, C.bldg, C.bldg_edge, C.bldg_px ?? 1.1);
    // the square's open canopy: a roof overhead, dashed
    ctx.save(); ctx.lineWidth = 1.0 * px; ctx.strokeStyle = C.bldg_edge; ctx.setLineDash([3 * px, 2 * px]);
    for (const p of this.canopyRoof) ctx.stroke(p);
    ctx.restore();
    // the edge stops (barriers, hoarding, the yards' stock, fences, what the leavers left): small dark masses
    all(P.edges, C.edge_fill);
  }
}
