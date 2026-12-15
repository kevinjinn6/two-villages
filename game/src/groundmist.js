// Ground mist: low drifting mist lying on the ground, round the grass and the tree trunks (the author, 2026-11-17: "if
// near keep on ground over the grass or tree trunk like the ocarina of time image where it is over rocks"), on top of the
// scene's distance fog. gp-nt-code, note_by: claude. Analogue tier (a drawing choice, as all the atmosphere).
//
// Soft mist patches on soft open ground (placed by casting down onto the collision model; roofs, buildings, paving,
// roads, yards and paths skipped), each two crossed upright cards at a fixed angle (no turning: they read as rolling
// cut-outs; a card fades edge-on), thickest at the ground and dissolving upward, their foot
// faded so where a card meets the ground never shows. They stay where they lie, swaying a metre or so over minutes, and breathe; they fade out close
// to you (so the mist never fills the screen) and far away (where the distance fog takes over), and go when you are
// under a roof. One instanced draw. Colour: the fog's own, as the atmosphere keeps it at the outdoor exposure.
// Config: the scene file's atmosphere.ground_mist; ?mist=0 turns it off, ?mist=<opacity> to compare.
import * as THREE from 'three';

function mistTexture(size = 256) {   // a soft wisp: tileable fbm noise, alpha only
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), img = g.createImageData(size, size);
  const rnd = (() => { let s = 1982; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const G = 16, grid = Array.from({ length: (G + 1) * (G + 1) }, () => rnd());
  const vn = (x, y, f) => {   // value noise on a wrapping grid of f cells
    const X = x * f, Y = y * f, x0 = Math.floor(X), y0 = Math.floor(Y), tx = X - x0, ty = Y - y0;
    const at = (i, j) => grid[((j % f + f) % f) * (G + 1) + ((i % f + f) % f)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
  };
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size;
    const n = 0.55 * vn(u, v, 4) + 0.3 * vn(u, v, 8) + 0.15 * vn(u, v, 16);
    const a = Math.max(0, Math.min(1, (n - 0.28) * 1.7));   // tileable (no falloff here: the card's own fades in the shader; a falloff wrapped into seams, 2026-11-17)
    const k = (j * size + i) * 4; img.data[k] = img.data[k + 1] = img.data[k + 2] = 255; img.data[k + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export class GroundMist {
  // opts: { scene, collider (walker.col), cfg (atmosphere.ground_mist), fogColour: () => THREE.Color, isHard(x, z): true on
  //         paving, roads, yards and paths (no mist there) }
  constructor({ scene, collider, cfg = {}, fogColour, isHard = () => false }) {
    const q = new URLSearchParams(location.search).get('mist');
    this.cfg = { count: 220, centre: [255, 1080], half: [70, 70], size_m: [5, 11], height_m: [1.2, 2.6], opacity: 0.22,
      near_fade_m: [2.5, 7], far_fade_m: [70, 130], drift_mps: 0.35, wind_deg: 225, ground: 'terrain|lawn|grass|forecourt|paving', ...cfg };
    if (q !== null) this.cfg.opacity = +q;
    this.fogColour = fogColour;
    this.enabled = this.cfg.opacity > 0 && !cfg.off;
    if (!this.enabled || !collider) return;
    const C = this.cfg, re = new RegExp(C.ground, 'i'), down = new THREE.Vector3(0, -1, 0);
    let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pts = [];
    // spread out (the author, 2026-11-17: "only 10 throughout ... the ones by the tree plant area wayy too many"): a patch
    // no nearer than min_gap_m to another, so they never bunch where the soft ground happens to be
    const gap = C.min_gap_m || 0;
    for (let tries = 0; pts.length < C.count && tries < C.count * 60; tries++) {
      const x = C.centre[0] + (rnd() * 2 - 1) * C.half[0], z = C.centre[1] + (rnd() * 2 - 1) * C.half[1];
      if (gap && pts.some(([px, , pz]) => Math.hypot(px - x, pz - z) < gap)) continue;
      const h = collider.raycast(new THREE.Vector3(x, 60, z), down, 90);
      if (!h || !re.test(h.mesh?.name || '') || isHard(x, z)) continue;   // soft open ground only: not paving, roads, roofs, rooms
      pts.push([x, h.point.y, z]);
    }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    // each patch: two crossed upright cards at a fixed yaw (2026-11-17: cards turning to face you read as flat cut-outs
    // rolling past); a card fades as you come edge-on to it, so its partner carries the patch
    const n = pts.length * 2, base = new Float32Array(n * 3), dims = new Float32Array(n * 2), seed = new Float32Array(n), yaw = new Float32Array(n);
    pts.forEach(([x, y, z], i) => {
      const w = C.size_m[0] + rnd() * (C.size_m[1] - C.size_m[0]), h = C.height_m[0] + rnd() * (C.height_m[1] - C.height_m[0]), sd = rnd(), a = rnd() * Math.PI;
      for (let k = 0; k < 2; k++) {
        const j = i * 2 + k;
        // just above the ground: the faded foot does the meeting
        base.set([x, y + 0.05, z], j * 3); dims.set([w * (k ? 0.8 : 1), h], j * 2); seed[j] = sd + k * 0.37; yaw[j] = a + k * Math.PI / 2;
      }
    });
    geo.setAttribute('aBase', new THREE.InstancedBufferAttribute(base, 3));
    geo.setAttribute('aDims', new THREE.InstancedBufferAttribute(dims, 2));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 1));
    geo.setAttribute('aYaw', new THREE.InstancedBufferAttribute(yaw, 1));
    geo.instanceCount = n;
    const wr = THREE.MathUtils.degToRad(C.wind_deg);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTex: { value: mistTexture() }, uT: { value: 0 }, uCol: { value: new THREE.Color(0.8, 0.8, 0.8) }, uLight: { value: new THREE.Color(...(C.light_rgb || [0.95, 0.93, 0.88])) }, uA: { value: C.opacity },
        uNear: { value: new THREE.Vector2(...C.near_fade_m) }, uFar: { value: new THREE.Vector2(...C.far_fade_m) },
        uWind: { value: new THREE.Vector2(Math.sin(wr), Math.cos(wr)) }, uSway: { value: C.sway_m ?? 1.0 }, uOut: { value: 1 } },
      vertexShader: `
        attribute vec3 aBase; attribute vec2 aDims; attribute float aSeed; attribute float aYaw;
        uniform float uT; uniform vec2 uWind; uniform float uSway;
        varying vec2 vUv; varying float vDist; varying float vSeed; varying vec2 vDims; varying float vFace;
        void main() {
          vUv = uv; vSeed = aSeed; vDims = aDims;
          // it stays where it lies (the author, 2026-11-17, Kokiri Forest: "slow, almost staying at the rocks with little
          // movement"): a slow sway of about uSway metres along the wind and a little across, over minutes; no drift
          // (then "less a wave and more patches side to side"): one gentle side-to-side glide per patch, eased at the ends
          vec2 wd = normalize(uWind + 1e-5);
          vec2 d = wd * sin(uT * 0.07 + aSeed * 6.283) * uSway;
          vec3 c = aBase + vec3(d.x, 0.0, d.y);
          // a fixed upright card (no turning); how square-on it is to you fades it in and out
          vec3 side = vec3(cos(aYaw), 0.0, sin(aYaw)), nrm = vec3(-sin(aYaw), 0.0, cos(aYaw));
          vec3 toCam = cameraPosition - c; toCam.y = 0.0;
          vFace = abs(dot(normalize(toCam + 1e-5), nrm));
          float breathe = 1.0;   // no swelling (it read as a wave, 2026-11-17)
          vec3 p = c + side * position.x * aDims.x * breathe + vec3(0.0, position.y * aDims.y, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vDist = length(cameraPosition - c);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uTex; uniform vec3 uCol; uniform vec3 uLight; uniform float uA; uniform vec2 uNear; uniform vec2 uFar; uniform float uT; uniform float uOut;
        varying vec2 vUv; varying float vDist; varying float vSeed; varying vec2 vDims; varying float vFace;
        void main() {
          // the wisp sampled in metres (one tile ~7 m, the same both ways: sampled per card it stretched into dashes),
          // each card its own part of it, drifting slowly through
          vec2 uv = vec2(vUv.x * vDims.x, vUv.y * vDims.y) / 7.0 + vec2(vSeed * 3.1 + uT * 0.004, vSeed * 1.7 + uT * 0.0015);   // the wisps inside stir very slowly
          float a = smoothstep(0.05, 0.85, texture2D(uTex, uv).a);   // repeat-wrapped; soft
          // a finer second sample breaks the patch into wisps (one sample filled it evenly: a white capsule, 2026-11-17)
          a *= pow(smoothstep(0.0, 0.9, texture2D(uTex, uv * 2.7 + vec2(0.37, 0.61) + uT * 0.002).a), 0.8);
          // no edge where it meets the grass (the author, 2026-11-17): the foot fades over the lower 45 %, thickest about a
          // third of the way up, dissolving upward
          a *= smoothstep(0.0, 0.5, vUv.y) * (1.0 - smoothstep(0.22, 1.0, vUv.y)) * 2.2;
          a *= smoothstep(0.0, 0.42, vUv.x) * (1.0 - smoothstep(0.58, 1.0, vUv.x));   // (edges in order: a reversed smoothstep is undefined in GLSL)
          a *= smoothstep(uNear.x, uNear.y, vDist) * (1.0 - smoothstep(uFar.x, uFar.y, vDist));
          a *= smoothstep(0.2, 0.65, vFace);   // edge-on: gone (its crossed partner shows instead)
          a *= uA * uOut;
          a = clamp(a, 0.0, 1.0);
          if (!(a >= 0.003)) discard;   // also drops a NaN
          // sunlit morning mist: lighter than what it lies over (the fog's grey darkened the lit walls into dashes, 2026-11-17)
          gl_FragColor = vec4(mix(uCol, uLight, 0.55), a);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.name = 'fx_ground_mist'; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.count = pts.length;
  }

  // every frame: time, the fog's colour (already at the outdoor exposure), out of doors only, off when the era has no fog
  update(dt, { indoor = 0, fogOn = true } = {}) {
    if (!this.mesh) return;
    this.mat.uniforms.uT.value += dt;
    const fc = this.fogColour?.();
    if (fc) {
      this.mat.uniforms.uCol.value.copy(fc);
      // the light follows the fog's exposure keep (indoors the fog colour is scaled down; the mist is hidden there anyway)
      if (!this.fc0) this.fc0 = fc.clone();
      const k = Math.max(fc.r, fc.g, fc.b) / Math.max(this.fc0.r, this.fc0.g, this.fc0.b, 1e-4);
      this.mat.uniforms.uLight.value.setRGB(...(this.cfg.light_rgb || [0.95, 0.93, 0.88])).multiplyScalar(k);
    }
    const target = fogOn ? 1 - indoor : 0, u = this.mat.uniforms.uOut;
    u.value += (target - u.value) * Math.min(1, dt * 1.5);
    this.mesh.visible = u.value > 0.01;
  }
}
