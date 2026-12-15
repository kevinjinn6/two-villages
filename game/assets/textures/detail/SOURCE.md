# Detail-normal layers (2026-12-04, note_by: claude)

Runtime fine surface detail per material family on the baked surfaces (game/src/detailnormals.js; scene file
`atmosphere.detail_normals`), made by tools/make_detail_normals.py. One image, `detail_layers.webp`: seven 1024 px layers
stacked top to bottom in family-id order (tools/blender/detail_families.json). Per layer: R, G = the source normal map's x, y
(OpenGL), B = the colour's linear luminance as a ratio / 2 (0.5 = no change); both HIGH-PASSED (a wrap-round Gaussian of
sigma 1.2 cm taken off, at the layer's real size), so only relief finer than the bake's 1.85 cm texel is added and nothing
the baked atlas already draws is drawn twice. `detail_layers.json`: each layer's source, real size and statistics.

| id | family | source (real size) | licence / rights |
|---|---|---|---|
| 1 | sheet | Poly Haven `rusty_metal_05` (1.25 m), by Amal Kumar, 1k nor_gl / diff, downloaded 2026-11-25 | CC0 |
| 2 | render | Poly Haven `painted_concrete` (2 m), by Dimitrios Savva and Dario Barresi, 2k nor_gl / diff, downloaded 2026-11-18 | CC0 |
| 3 | steel | Poly Haven `green_metal_rust` (1 m), by Rob Tuytel, 1k nor_gl / diff, downloaded 2026-11-25 | CC0 |
| 4 | timber | Poly Haven `rough_wood` (0.5 m), by Rob Tuytel, 1k nor_gl / diff, downloaded 2026-11-25 | CC0 |
| 5 | concrete | Poly Haven `concrete_floor_02` (2 m), by Rob Tuytel, 2k nor_gl / diff, downloaded 2026-11-12 | CC0 |
| 6 | tile | ambientCG `Porcelain003` (taken as 1 m), 1k NormalGL (no colour detail), downloaded 2026-11-25 | CC0 |
| 7 | rust | the author's own photograph IMG_4806 (a rust-streaked galvanised hoarding), the walls1982 layer sheet/WS03 (1.412 x 1.91 m; colour 1024 px, normal 512 px), the layer the scene file's rusted sheet walls wear | own-work |

The originals are in work/blender/textures (polyhaven_painted_concrete, polyhaven_2k, edgestops_cc0), each with its own
SOURCE.txt; the walls1982 layers (the author's photographs) in work/blender/textures/walls1982 (walls.json). Real sizes from Poly Haven's own asset data (api.polyhaven.com/info, read 2026-12-04).

Tier: analogue (library surfaces and the author's photographs of other places; never evidence for any building at Shek Tsai Leng or the welfare centre).
