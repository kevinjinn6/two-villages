# game/vendor -- third-party files, saved here so the game runs offline from this disk

Downloaded 2026-11-11 with curl from cdn.jsdelivr.net (npm packages), unmodified except as noted.

| File | Package | Licence |
|---|---|---|
| `three.module.js` | three@0.160.0 `build/three.module.js` (r160, the version the archive's 1982 viewer uses) | MIT, `LICENSE-three.txt` |
| `js-yaml.mjs` | js-yaml@4.1.0 `dist/js-yaml.mjs` (reads the villager and settings files) | MIT, `LICENSE-js-yaml.txt` |
| `addons/loaders/GLTFLoader.js`, `addons/utils/BufferGeometryUtils.js` | three@0.160.0 `examples/jsm/...` (loads the characters' glb files, WebP textures included), imported as `three/addons/...` | MIT, `LICENSE-three.txt` |
| `addons/postprocessing/` (EffectComposer, RenderPass, ShaderPass, UnrealBloomPass, OutputPass, MaskPass, Pass), `addons/shaders/` (Copy, LuminosityHighPass, Output), `addons/loaders/DRACOLoader.js`, `addons/libs/draco/gltf/` (decoder js + wasm) | three@0.160.0 `examples/jsm/...`, downloaded 2026-11-12 (the scene atmosphere: bloom, colour grade; Draco-compressed scene glb) | MIT, `LICENSE-three.txt` (Draco decoder: Apache-2.0, Google) |
| `fonts/noto-sans-tc/` | @fontsource/noto-sans-tc@5.2.9, weights 400 and 500, woff2 only | SIL Open Font License 1.1, `fonts/noto-sans-tc/LICENSE` |
| `fonts/noto-serif-tc/` | @fontsource/noto-serif-tc@5.2.9, weight 400, woff2 only (variant B) | SIL Open Font License 1.1, `fonts/noto-serif-tc/LICENSE` |

The font CSS files had their `.woff` fallback lines removed (every current browser reads woff2). Each
font is split into ~100 small files by character range; a page downloads only the slices for the
characters it shows.

- `addons/webxr/XRControllerModelFactory.js`, `addons/libs/motion-controllers.module.js`: three.js r160 (MIT), from cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/ (2026-11-26, the Quest 2 page: game/src/xr.js XRHands). The controller models themselves are fetched at run time from the WebXR input profiles CDN, not shipped.
