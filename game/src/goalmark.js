// The goal's mark: one drawing for the key map (where the band ends) and the heading strip (game/src/keymap.js,
// game/src/guidecue.js). note_by: claude, 2026-11-28, after the author on the first one (a white disc, a ring, a dot):
// "maybe the circle could be better designed". A game aid, not evidence.
//   target  the first: a white disc, a ring and a centre dot in the goal's colour
//   dot     a solid disc in the goal's colour, a white rim, a white centre: a destination's dot, the band running into it
//   halo    a smaller solid disc with a white rim inside a see-through ring of the same colour
export function drawGoalMark(ctx, x, y, r, colour, kind = 'dot') {
  ctx.save();
  const disc = (rad, fill) => { ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fillStyle = fill; ctx.fill(); };
  const ring = (rad, w, stroke, alpha = 1) => { ctx.globalAlpha = alpha; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.lineWidth = w; ctx.strokeStyle = stroke; ctx.stroke(); ctx.globalAlpha = 1; };
  if (kind === 'target') {
    disc(r, 'rgba(255,255,255,.92)'); ring(r, r * 0.74, 'rgba(255,255,255,.8)'); ring(r, r * 0.38, colour); disc(Math.max(1.2, r * 0.3), colour);
  } else if (kind === 'halo') {
    disc(r * 1.12, 'rgba(255,255,255,.35)'); ring(r * 1.02, r * 0.26, colour, 0.6);
    disc(r * 0.6, '#ffffff'); disc(r * 0.6 - Math.max(1, r * 0.17), colour);
  } else {
    ring(r + 0.6, 1.4, 'rgba(0,0,0,.22)');                       // a hair of shade, so the white rim holds on pale ground
    disc(r, '#ffffff'); disc(r - Math.max(1.2, r * 0.24), colour); disc(Math.max(1, r * 0.26), '#ffffff');
  }
  ctx.restore();
}
