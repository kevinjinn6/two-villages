# Shek Tsai Leng ground detail tiles (2026-11-25, note_by: claude)

Runtime detail for the baked lane, apron and square ground (game/src/atmosphere.js `ground_detail`; scene file
game/test/sc-stl-present-lit.yaml `atmosphere.ground_detail`), made by tools/make_stl_ground_detail.py. `*_detail.webp`: the
colour's linear luminance high-passed (divided by a 48 px wrap-around blur), stored as ratio / 2 (0.5 = no change), so only
the fine structure is added and the bake's own colour and blotches stay; `*_nor_gl.webp`: the OpenGL normal map. 1024 px.

| files | source | licence |
|---|---|---|
| concrete_detail.webp, concrete_nor_gl.webp | Poly Haven `concrete_floor_02` (the texture the lane's baked concrete was graded from), 2k diff / nor_gl, downloaded 2026-11-12 | CC0 |
| dirt_detail.webp, dirt_nor_gl.webp | Poly Haven `dirt`, 2k diff / nor_gl, downloaded 2026-11-12 | CC0 |

Tier: analogue (a library surface; never evidence for the ground at Shek Tsai Leng).

# Shek Tsai Leng drawn door paint (2026-12-04, note_by: claude)

Runtime copies of the scene file's drawn door materials until the next bake (scene file `door_repaint`, game/test/test_scene.js
door_repaint; runtime patches stl-door-paint, stl-door-steel-blue). Rows top-first, door-space UVs (u across the leaf, v up it).

| file | drawn by | licence |
|---|---|---|
| door_enamel_green.jpg | tools/blender/stl_fix_door_paint_2026_12_04.py (srp_door_paint_green: aged green gloss enamel, two panels) | own work |
| door_enamel_blue.jpg | tools/blender/stl_fix_final_pass_2026_12_04.py --png-only (gs_door_steel: the lane-head house's flat steel door, aged blue enamel) | own work |

Tier: analogue (drawn surfaces of the type).

# Shek Tsai Leng drawn wall concrete (2026-12-04, note_by: claude)

Runtime copy of the scene file's drawn wall material until the next bake (scene file `wall_repaint`, game/test/test_scene.js
wall_repaint; runtime patch stl-y1-wall-concrete). Rows top-first: depth below the wall's top over 3.0 m (the coping's top in the
band from 2.73 m), u along the wall over 7.32 m.

| file | drawn by | licence |
|---|---|---|
| wall_y1_concrete.jpg | tools/blender/stl_fix_wall_handtrucks_2026_12_04.py (whc_wall_concrete: board-marked cast concrete, form-tie holes, coping and drip, soiling, cracks, damp foot; 4096 x 1680) | own work; CC0 detail (ambientCG Concrete034, Poly Haven rust_coarse_01) |

Tier: analogue (a drawn surface of the type).
