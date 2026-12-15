# One Line, Two Villages 一線兩村

A game in the browser: one place, December 1982 and today, and a line the new town draws through it.

Kevin Jinn · Arch 540 · December 2026

- **Project page** (trailer, films, stills, music, how it was made): https://kevinjinn6.github.io/two-villages/
- **Play the game:** https://kevinjinn6.github.io/two-villages/game/test/index.html?scene=sc-lhtwc-1982-lit&present=baked
- **Play in VR (Quest):** https://kevinjinn6.github.io/two-villages/vr/

The browser game works best in Chrome on a laptop with a keyboard. VR can also be played with a Quest 2.

## What it is

The game is set on the northern edge of Hong Kong, where two villages lie 60 metres apart. Ho Sheung Heung is an
indigenous village of the Hau clan. Kwu Tung grew from about 1957, and most of its houses were never lawfully registered.
The line of the works for the Kwu Tung North and Fanling North new development area runs between them.

You walk both sides of that line in two times: the Lady Ho Tung Welfare Centre in December 1982, then the present, and
Shek Tsai Leng on 1 August 2024 as its households move out. The places are rebuilt from government aerial photographs,
survey sheets and fieldwork. The people are dramatised composites. An evidence lens in the game shows, for a thing you
click, where it comes from and how certain it is.

## What is in this repository

This is the game as it is served: static files, with no build step and nothing on a server. The Blender scene files, the
bake scripts and the research archive behind it are not here.

| Path | Holds |
|---|---|
| `index.html`, `presentation/` | the project page with its films, pictures, music and PDFs |
| `game/src/` | the game's own code: 58 JavaScript modules on three.js (walking and collision, dialogue, the notebook, the evidence lens, the key map, sound and music, VR) |
| `game/test/` | the page that runs a scene (`test_scene.js`) and one settings file per scene (`sc-*.yaml`) |
| `game/assets/` | the scenes as glTF with baked lighting, the characters, textures |
| `game/vendor/` | three.js and js-yaml, each with its licence (MIT) |
| `story/` | the script: dialogue, missions and the notebook puzzle; lines that state facts carry the ids of their sources |
| `media/` | cut scenes, sound and stills, listed in `media/manifest.json` |
| `vr/` | the entry pages for a Quest headset |
| `work/audio_audition/` | sound beds the game plays, from the author's field recordings |

## Run it on your own computer

Any static file server will do. For example, in this folder:

```
python3 -m http.server 8000
```

Then open `http://localhost:8000/` in Chrome.

## Controls

- `W` `A` `S` `D` or the arrow keys: walk (`Shift` to go faster); drag the mouse to look
- `E`, `Space` or a click: talk, next line, choose
- `N`: notebook · `L`: evidence lens · `M`: background music · `Esc`: close

## Credits and rights

The full credits are on the project page under "Credits", and in `presentation/doc/one-line-two-villages_sources.pdf`.

- Game, models, photographs and field recordings: Kevin Jinn.
- Map, terrain and survey data: Lands Department, HKSAR Government, via the CSDI Portal. The exact credit is on the page.
- Vegetation and materials: botaniq and materialiq by polygoniq, used under licence. They are not free to reuse.
- Characters: built with MPFB 2 (MakeHuman assets, CC0); animations from Mixamo (Adobe).
- The code was written with Claude Code (Anthropic). One film in the game was made with Google Gemini from the author's
  own Blender film, and is labelled as AI-generated.

Shared for review and testing. Please don't redistribute the files.
