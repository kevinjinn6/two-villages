// The device check (2026-11-26, the author: "move graphics initialization before large downloads; unsupported devices receive
// immediate, useful feedback, especially if they can't be played"). It runs first in main(), before the scene yaml and the
// 58 MB model are fetched, so a device that cannot play finds out in under a second and downloads nothing.
//   phoneCheck()        before any graphics: a phone is told so (the game does not load there; the author, 2026-11-26)
//   graphicsCheck(r)    on the real renderer, created first: the limits the baked scene needs, and a software renderer
// Each returns null (fine) or { en, zh, why } for a block, or a list of { en, zh } for notes that play on.
// The Chinese wording is Claude's, marked note_by: claude until the author approves it.

export function phoneCheck() {
  const ua = navigator.userAgent || '';
  const uaPhone = /iPhone|iPod|Android.*Mobile|Mobile.*Android|Windows Phone|Opera Mini/i.test(ua) || navigator.userAgentData?.mobile === true && !/iPad|Tablet/i.test(ua);
  let coarse = false; try { coarse = matchMedia('(pointer: coarse)').matches && !matchMedia('(hover: hover)').matches; } catch (e) { /* old browser */ }
  const small = Math.min(screen.width || 9999, screen.height || 9999) < 600;
  if (uaPhone || (coarse && small)) {
    return { en: "This game can't run on a phone", zh: '這個遊戲未能在手機上運行',
      why: 'Please open this page on a laptop or desktop computer, with a keyboard and mouse, in a recent Chrome, Edge, Safari or Firefox.',
      why_zh: '請用手提電腦或桌面電腦，配合鍵盤和滑鼠，以較新的 Chrome、Edge、Safari 或 Firefox 開啟。' };
  }
  return null;
}

// what the baked scene needs of the graphics: WebGL 2, textures to 4096 (lightmaps, the 4096 shadow map), float render targets
// (the atmosphere's probes), 16 texture units. Measured on the real renderer, not guessed from the browser's name.
export function graphicsCheck(renderer) {
  const gl = renderer.getContext(), cap = renderer.capabilities;
  const hint = { why_zh: '請確認瀏覽器已開啟「硬件加速」，或改用較新的 Chrome、Edge 或 Safari。' };
  const how = 'Check that hardware acceleration is on in your browser settings, or try a recent Chrome, Edge or Safari on a computer.';
  const block = (why) => ({ en: "This device can't show the game", zh: '這部裝置未能顯示遊戲', why: `${why} ${how}`, ...hint });
  if (!cap.isWebGL2) return { block: block('Its graphics do not support WebGL 2.'), notes: [] };
  if (cap.maxTextureSize < 4096) return { block: block(`Its graphics allow textures of only ${cap.maxTextureSize} px; the scene needs 4096.`), notes: [] };
  if (cap.maxTextures < 16) return { block: block(`Its graphics offer ${cap.maxTextures} texture slots; the scene needs 16.`), notes: [] };
  if (!gl.getExtension('EXT_color_buffer_float')) return { block: block('Its graphics cannot draw to floating-point images, which the lighting needs.'), notes: [] };
  const notes = [];
  let gpu = '';
  try { const x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL) || '') : ''; } catch (e) { /* hidden */ }
  if (/swiftshader|llvmpipe|software|softpipe|basic render/i.test(gpu)) {
    notes.push({ en: 'Your browser is drawing without a graphics card, so the game will be slow. Switching on hardware acceleration will help.',
      zh: '瀏覽器未有使用顯示卡繪圖，遊戲會很慢。開啟「硬件加速」可以改善。' });
  }
  const mem = navigator.deviceMemory;   // Chrome and Edge only, rounded down to 0.25-8 GB
  if (mem && mem <= 2) notes.push({ en: 'This device reports 2 GB of memory or less; the game may stall or reload.', zh: '這部裝置的記憶體只有 2 GB 或以下，遊戲可能會停頓或重新載入。' });
  return { block: null, notes, gpu };
}
