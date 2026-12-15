// Portable, bounded-memory copy of already-uploaded 2D textures into an array.
// Every original mip is retained. No array framebuffer blits or array mip generation.
import * as THREE from 'three';

export function arrayLevels(t) {
  return t.mipmaps?.length || (t.generateMipmaps ? Math.floor(Math.log2(Math.max(t.image.width, t.image.height))) + 1 : 1);
}

const PIXEL_STORE = ['PACK_ALIGNMENT', 'PACK_ROW_LENGTH', 'PACK_SKIP_PIXELS', 'PACK_SKIP_ROWS',
  'UNPACK_ALIGNMENT', 'UNPACK_ROW_LENGTH', 'UNPACK_IMAGE_HEIGHT', 'UNPACK_SKIP_PIXELS', 'UNPACK_SKIP_ROWS',
  'UNPACK_SKIP_IMAGES', 'UNPACK_FLIP_Y_WEBGL', 'UNPACK_PREMULTIPLY_ALPHA_WEBGL', 'UNPACK_COLORSPACE_CONVERSION_WEBGL'];

// Reused across all chunks: at most one source layer in CPU memory, plus a tiny sample target.
export function makeArrayCopier(renderer, maxLayerBytes, yieldFn = null) {
  const gl = renderer.getContext(), rfb = gl.createFramebuffer();
  let staging = new Uint8Array(maxLayerBytes), transferred = 0, samples = 0;
  const probe = new THREE.WebGLRenderTarget(4, 2, { depthBuffer: false, stencilBuffer: false });
  probe.texture.generateMipmaps = false;
  probe.texture.colorSpace = THREE.NoColorSpace;
  const uniforms = { original: { value: null }, joined: { value: null }, layer: { value: 0 }, lastLevel: { value: 0 } };
  const material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position, 1.0); }',
    fragmentShader: `precision highp float;
      precision highp sampler2D; precision highp sampler2DArray;
      uniform sampler2D original; uniform sampler2DArray joined;
      uniform float layer; uniform float lastLevel; out vec4 result;
      void main() {
        float lod = min(floor(gl_FragCoord.y) * 0.5, lastLevel);
        vec2 uv = vec2((floor(gl_FragCoord.x) + 0.5) * 0.25, fract(gl_FragCoord.y * 0.61803398875 + 0.173));
        vec4 difference = abs(textureLod(original, uv, lod) - textureLod(joined, vec3(uv, layer), lod));
        result = vec4(max(difference.rgb, vec3(difference.a)), 73.0 / 255.0);
      }` });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(geometry, material), camera = new THREE.Camera();
  mesh.frustumCulled = false; scene.add(mesh);

  const checked = (where) => {
    const e = gl.getError();
    if (e !== gl.NO_ERROR || gl.isContextLost()) throw new Error(`${where}: GL 0x${e.toString(16)}`);
  };
  const resetTransferState = () => {
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    for (const name of PIXEL_STORE) gl.pixelStorei(gl[name], name === 'PACK_ALIGNMENT' || name === 'UNPACK_ALIGNMENT' ? 1 : name === 'UNPACK_COLORSPACE_CONVERSION_WEBGL' ? gl.NONE : 0);
  };
  const save = () => ({ target: renderer.getRenderTarget(), face: renderer.getActiveCubeFace(), mip: renderer.getActiveMipmapLevel(),
    viewport: renderer.getViewport(new THREE.Vector4()), scissor: renderer.getScissor(new THREE.Vector4()),
    scissorTest: renderer.getScissorTest(), xr: renderer.xr.enabled, autoClear: renderer.autoClear,
    clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(),
    stores: PIXEL_STORE.map((name) => [gl[name], gl.getParameter(gl[name])]),
    pack: gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING), unpack: gl.getParameter(gl.PIXEL_UNPACK_BUFFER_BINDING) });
  const restore = (s) => {
    renderer.resetState(); renderer.xr.enabled = s.xr; renderer.autoClear = s.autoClear;
    renderer.setClearColor(s.clear, s.alpha); renderer.setRenderTarget(s.target, s.face, s.mip);
    renderer.setViewport(s.viewport); renderer.setScissor(s.scissor); renderer.setScissorTest(s.scissorTest);
    for (const [key, value] of s.stores) gl.pixelStorei(key, value);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, s.pack); gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, s.unpack);
  };
  const checkSample = (original, joined, layer, levels) => {
    resetTransferState();
    uniforms.original.value = original; uniforms.joined.value = joined;
    uniforms.layer.value = layer; uniforms.lastLevel.value = levels - 1;
    if (probe.height !== levels * 2) probe.setSize(4, levels * 2);
    renderer.xr.enabled = false; renderer.autoClear = true;
    renderer.setClearColor(0, 0); renderer.setRenderTarget(probe); renderer.setScissorTest(false);
    renderer.render(scene, camera); checked('array sampler draw');
    const pixels = new Uint8Array(4 * probe.width * probe.height);
    renderer.readRenderTargetPixels(probe, 0, 0, probe.width, probe.height, pixels); checked('array sampler read');
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] !== 73 || pixels[i] > 1 || pixels[i + 1] > 1 || pixels[i + 2] > 1) {
        throw new Error(`array sampler mismatch at layer ${layer}, sample ${i / 4}`);
      }
    }
    samples += probe.width * probe.height;
  };

  return {
    async copy(textures) {
      const t = textures[0], w = t.image.width, h = t.image.height, n = textures.length, levels = arrayLevels(t);
      if (w > gl.getParameter(gl.MAX_TEXTURE_SIZE) || h > gl.getParameter(gl.MAX_TEXTURE_SIZE) || n > gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)) {
        throw new Error('array exceeds device limits');
      }
      // Three owns allocation, binding and disposal. Declaring the mip levels makes r160 allocate
      // every level with texImage3D(null), without a full-array CPU buffer or generateMipmap.
      const target = new THREE.WebGLArrayRenderTarget(w, h, n, { depthBuffer: false, stencilBuffer: false });
      const at = target.texture;
      at.name = `xrarr ${w}x${h}x${n}`; at.colorSpace = t.colorSpace; at.format = t.format; at.type = t.type;
      at.internalFormat = t.internalFormat; at.wrapS = t.wrapS; at.wrapT = t.wrapT;
      at.magFilter = t.magFilter; at.minFilter = t.minFilter; at.anisotropy = t.anisotropy;
      at.generateMipmaps = false; at.mipmaps = Array.from({ length: levels }, () => ({}));
      let state = save();
      try {
        // An error from earlier drawing must not be mistaken for a successful copy.
        checked('before array allocation');
        resetTransferState();
        renderer.setRenderTarget(target); checked('array allocation');
        const arr = renderer.properties.get(at).__webglTexture;
        restore(state);
        for (let i = 0; i < n; i++) {
          state = save();
          try {
            resetTransferState();
            gl.disable(gl.SCISSOR_TEST);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rfb); gl.readBuffer(gl.COLOR_ATTACHMENT0);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, arr);
            const source = renderer.properties.get(textures[i]).__webglTexture;
            if (!source) throw new Error(`source texture ${i} is no longer uploaded`);
            for (let level = 0; level < levels; level++) {
              const mw = Math.max(1, w >> level), mh = Math.max(1, h >> level), bytes = mw * mh * 4;
              gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, source, level);
              if (gl.checkFramebufferStatus(gl.READ_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`source mip ${i}/${level} is incomplete`);
              const pixels = staging.subarray(0, bytes);
              gl.readPixels(0, 0, mw, mh, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
              gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, i, mw, mh, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
              checked(`array mip copy ${i}/${level}`); transferred += bytes;
            }
          } finally {
            gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
            restore(state);
          }
          state = save();
          try { checkSample(textures[i], at, i, levels); } finally { restore(state); }
          // Restore all render state before returning control to the loading/XR loop.
          if (yieldFn) await yieldFn(`texture array ${i + 1}/${n}`);
        }
        return { target, tex: at, levels };
      } catch (e) {
        target.dispose(); restore(state); throw e;
      }
    },
    stats: () => ({ staging_bytes: maxLayerBytes, copied_bytes: transferred, checked_samples: samples }),
    dispose() { staging = null; gl.deleteFramebuffer(rfb); probe.dispose(); material.dispose(); geometry.dispose(); }
  };
}
