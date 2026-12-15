// Impostor cards corrected at load, until the next bake carries the fix (gp-nt-code, 2026-12-03; note_by: claude).
// Both act on the cards as atmosphere.js built them (impostorAttrs: impC the card's centre, impQ.z its size; cardLightAttrs:
// impL0..2 the card's own measured light at 0.25 / 0.55 / 0.85 of its plant, impLY its foot and height). Each card is four
// vertices; the card shader turns it about impC to face the eye, so moving a card means moving impC (positions follow, for
// the bounds and the CPU's raycasts).
//
// fixCards(root, rules, THREE): scene file cards_fix: a list of
//   { mesh: <regex on the card mesh's name>, at: [E, N] (EPSG:2326), r_m: 0.5, drop: true | move_m: [dE, dN] | scale: s, why }
//   without `at` a rule takes every card of the meshes it names. drop: the card's size goes to 0 (the shader draws nothing)
//   and its triangles collapse. move_m: in metres east / north. scale: about the card's foot.
//   2026-12-03 (the author, Shek Tsai Leng: the sign at the entrance "a plant leaf blocks it and covers it, going through the
//   wall again"): botaniq's vines B and C are wall segments, a leaf or a three-leaf sprig; as a whole-plant card 2-2.7 m
//   tall they drew ONE giant leaf, turning to the eye through the wall it was set 0.15 m from.
//
// cardLightFloor(root, cfg, THREE): scene file atmosphere.card_floor { radius_m, pct, k, cap, min_h, skip }: a card whose
//   measured light (card_light, the mean of its three heights) is under k x the pct-th percentile of its neighbours' (the cards
//   within radius_m, not trees, not itself; floor capped at cap) is raised to it, by the same amount at each height. So a plant reads as the plants round it in the same shade,
//   never as a black cut-out among green ones; plants already as bright as their neighbours keep their light.
//   2026-12-03 (the author: "plant textures black ... plants looking black"): the shrubs under the walkway's six hero trees
//   (srp_edge_0563 Ficus B 0.012, the ivy srp_edge_ivy_051 on hero 3103's trunk 0.03-0.06) and the rubber plant by the
//   drums at the bend (kit_plant_210_bq 0.012-0.055) measured 0-0.05 of open light while the plants beside them measured
//   0.10-0.20: card_place_light.py's rays start inside or under something opaque there (at t 0 a crossed leaf counts as
//   opaque too), and the bake's own ground beside them is lit. Analogue (a drawing choice). ?cardfloor=0 to compare.

const v = { x: 0, y: 0, z: 0 };

function cardsOf(o) {   // [first vertex of each card] (four vertices a card, in order, as atmosphere.js impostorAttrs groups them)
  const C = o.geometry?.attributes?.impC;
  if (!C) return [];
  const out = [];
  for (let i = 0; i + 3 < C.count; i += 4) out.push(i);
  return out;
}

function worldOf(o, C, i, THREE) {
  const p = new THREE.Vector3(C.getX(i), C.getY(i), C.getZ(i));
  return p.applyMatrix4(o.matrixWorld);
}

export function fixCards(root, rules, THREE) {
  const log = [];
  for (const R of [].concat(rules || [])) {
    const re = new RegExp(R.mesh || '^pf_impostors_'), at = R.at ? [R.at[0] - 828000, 841430 - R.at[1]] : null, r = R.r_m ?? 0.5;
    const entry = { mesh: R.mesh, at: R.at || null, cards: 0, did: R.drop ? 'drop' : R.move_m ? 'move' : R.scale ? 'scale' : 'none' };
    root.traverse((o) => {
      if (!o.isMesh || !re.test(o.name) || !o.geometry.attributes.impC) return;
      o.updateMatrixWorld(true);
      const g = o.geometry, C = g.attributes.impC, Q = g.attributes.impQ, P = g.attributes.position, idx = g.index;
      const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
      let hit = 0;
      for (const i of cardsOf(o)) {
        const c = worldOf(o, C, i, THREE);
        if (at && Math.hypot(c.x - at[0], c.z - at[1]) > r) continue;
        const S = Q.getZ(i);
        if (S <= 0) continue;
        hit++;
        if (R.drop) {
          for (let k = 0; k < 4; k++) Q.setZ(i + k, 0);
          if (idx) { const a = idx.array; for (let t = 0; t + 2 < a.length; t += 3) if (a[t] >= i && a[t] < i + 4) { a[t + 1] = a[t + 2] = a[t]; } }
          continue;
        }
        const d = new THREE.Vector3(R.move_m ? R.move_m[0] : 0, 0, R.move_m ? -R.move_m[1] : 0), s = R.scale ?? 1;
        const foot = c.y - S / 2, nc = c.clone().add(d); nc.y = foot + s * S / 2;
        for (let k = 0; k < 4; k++) {
          const w = worldOf(o, C, i + k, THREE).copy(nc).applyMatrix4(inv); C.setXYZ(i + k, w.x, w.y, w.z);
          Q.setZ(i + k, S * s);
          const pv = new THREE.Vector3(P.getX(i + k), P.getY(i + k), P.getZ(i + k)).applyMatrix4(o.matrixWorld);
          pv.sub(c).multiplyScalar(s).add(nc).applyMatrix4(inv); P.setXYZ(i + k, pv.x, pv.y, pv.z);
        }
      }
      if (hit) {
        C.needsUpdate = Q.needsUpdate = P.needsUpdate = true; if (idx && R.drop) idx.needsUpdate = true;
        g.computeBoundingBox(); g.computeBoundingSphere();
        entry.cards += hit; (entry.in ||= []).push(o.name);
      }
    });
    log.push(entry);
  }
  return log;
}

export function cardLightFloor(root, cfg, THREE) {
  const R = cfg.radius_m ?? 6, pct = cfg.pct ?? 0.7, K = cfg.k ?? 0.5, cap = cfg.cap ?? 0.15, minH = cfg.min_h ?? 0.7;
  const skip = new RegExp(cfg.skip || '^pf_impostors_(bq_Tree|srp_limb|stl_tree)');
  const cards = [];   // { o, i, x, z, m: mean light, h }
  root.traverse((o) => {
    if (!o.isMesh || !/^pf_impostors_/.test(o.name) || skip.test(o.name)) return;
    const g = o.geometry, at = g.attributes;
    if (!at.impC || !at.impL0) return;
    o.updateMatrixWorld(true);
    for (const i of cardsOf(o)) {
      const S = at.impQ.getZ(i); if (S <= 0) continue;
      const c = worldOf(o, at.impC, i, THREE), h = at.impLY.getY(i);
      let m = 0; for (const L of [at.impL0, at.impL1, at.impL2]) m += (L.getX(i) + L.getY(i) + L.getZ(i)) / 9;
      cards.push({ o, i, x: c.x, z: c.z, m, h });
    }
  });
  const cell = R, grid = new Map(), key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  for (const c of cards) { const k = key(c.x, c.z); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(c); }
  const log = { cards: cards.length, raised: 0, examples: [] }, dirty = new Set();
  for (const c of cards) {
    if (c.h < minH) continue;   // (small plants: card_light.small has its own floor)
    const gx = Math.floor(c.x / cell), gz = Math.floor(c.z / cell), nb = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const q of grid.get(`${gx + dx},${gz + dz}`) || [])
      if (q !== c && q.h >= minH && Math.hypot(q.x - c.x, q.z - c.z) <= R) nb.push(q.m);   // (not the small plants: card_light.small's floor is a drawing choice)
    if (nb.length < 3) continue;
    nb.sort((a, b) => a - b);
    const f = Math.min(cap, K * nb[Math.min(nb.length - 1, Math.floor(pct * (nb.length - 1)))]);
    if (c.m >= f) continue;   // (judged on the whole card: a plant with a dark foot and a lit top is not a black cut-out)
    const at = c.o.geometry.attributes, add = f - c.m;   // raised by the same amount at each height: its own top-to-foot shading stays
    for (const L of [at.impL0, at.impL1, at.impL2]) {
      for (let k = 0; k < 4; k++) L.setXYZ(c.i + k, L.getX(c.i + k) + add, L.getY(c.i + k) + add, L.getZ(c.i + k) + add);
      dirty.add(L);
    }
    {
      log.raised++;
      if (log.examples.length < 40) log.examples.push([c.o.name.replace('pf_impostors_', '').slice(0, 34), +(c.x + 828000).toFixed(1), +(841430 - c.z).toFixed(1), +c.m.toFixed(3), +f.toFixed(3)]);
    }
  }
  for (const L of dirty) L.needsUpdate = true;
  return log;
}
