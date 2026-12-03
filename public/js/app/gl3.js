// Three.js layer (11.2): loaded on demand (home tunnel and Explore only), it shares
// the WebGL2 context of the shader stage. The scene renders into its own targets,
// goes through the interface post-process (11.14) and is laid over the stage from
// the stage's `after` hook — one requestAnimationFrame, one adaptive quality.
// The artworks are live textures: offscreen views of the stage wrapped as
// THREE.ExternalTexture, multipass shaders included.
//
// Materials of the phase 11 scenes: cut glass (11.7), tunnel walls, dust in the
// torch beam (11.9), titles in signed distance field (11.10).
import { asset, reduced, isTouch, clamp } from './util.js';
import { stage, state } from './core.js';

let mod = null, loading = null, layer = null;

/**
 * May this visitor get the 3D scenes? WebGL2, no reduced motion, no economy mode,
 * a decent device, and the site setting. `?lite` forces the plain interface,
 * `?three` forces the scenes (tests).
 */
const forced = () => new URLSearchParams(location.search).has('three');
export function threeAllowed() {
  const q = new URLSearchParams(location.search);
  if (q.has('lite') || !stage.supported || stage.webgl1) return false;
  if (q.has('three')) return true;
  if (state.settings && state.settings.tunnel === false) return false;
  // automated browsers (tests, crawlers): the plain interface unless the scenes are forced
  if (navigator.webdriver) return false;
  return !reduced && !state.economy && !state.noThree
    && (navigator.hardwareConcurrency || 4) >= 4
    && !(isTouch && ((/** @type {any} */ (navigator).deviceMemory || 4) < 4));
}

/** Loads /vendor/three.js (once). Resolves to null if it cannot be loaded. */
export function loadThree() {
  if (mod) return Promise.resolve(mod);
  return loading || (loading = import(/* webpackIgnore: true */ asset('/vendor/three.js'))
    .then(m => (mod = m))
    .catch(e => { console.warn('three.js not loaded:', e); loading = null; return null; }));
}
export const threeLoaded = () => !!mod;

// ---------------------------------------------------------------- GLSL shared by the materials
export const GLSL = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ return vec2(h21(p), h21(p + 17.7)); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
`;
/** Path of the tunnel (same function in GLSL and JavaScript). */
export const PATH_GLSL = `vec2 path(float z){ return vec2(sin(z * 0.11) * 1.4, (cos(z * 0.08) - 1.0) * 0.8) * uBend; }`;
export const path = (z, bend = 1) => [Math.sin(z * 0.11) * 1.4 * bend, (Math.cos(z * 0.08) - 1) * 0.8 * bend];

// ---------------------------------------------------------------- interface post-process (11.14)
const POST_FS = `
uniform sampler2D tScene, tDepth; uniform vec2 uRes; uniform float uNear, uFar, uFocus, uAperture, uHal, uGrain, uAb, uTime;
uniform vec3 uHalTint; varying vec2 vUv;
${GLSL}
float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float coc(vec2 uv){ float z = lin(texture2D(tDepth, uv).x); return clamp(abs(z - uFocus) / max(z, 0.1) * uAperture, 0.0, 1.0); }
void main(){
  vec2 px = 1.0 / uRes;
  float c0 = coc(vUv), R = c0 * uRes.y * 0.014;
  vec3 col = texture2D(tScene, vUv).rgb, hal = vec3(0.0); float W = 1.0;
  float a0 = h21(gl_FragCoord.xy + fract(uTime) * 61.0) * 6.2832;
  // depth of field: bokeh on the golden angle (2.39996), as in the artworks' own blur passes
  for (int i = 1; i < 24; i++) {
    float k = sqrt(float(i) / 24.0), an = a0 + float(i) * 2.39996;
    vec2 o = vec2(cos(an), sin(an)) * k;
    vec2 uv = vUv + o * max(R, 0.5) * px;
    vec3 s = texture2D(tScene, uv).rgb;
    float w = clamp(coc(uv) * uRes.y * 0.014 - k * R + 1.5, 0.03, 1.0);
    col += s * w; W += w;
    // halation: the bright parts bleed a warm light, wider than the bokeh
    hal += max(texture2D(tScene, vUv + o * uRes.y * 0.03 * px).rgb - 0.55, 0.0);
  }
  col /= W;
  col += hal / 23.0 * uHalTint * uHal * 2.2;
  // aberration towards the edges
  vec2 d = vUv - 0.5; float e = dot(d, d) * uAb;
  col.r = mix(col.r, texture2D(tScene, vUv - d * e * 0.06).r, clamp(e * 4.0, 0.0, 1.0));
  col.b = mix(col.b, texture2D(tScene, vUv + d * e * 0.06).b, clamp(e * 4.0, 0.0, 1.0));
  // film grain (luminance weighted) and a soft vignette
  float g = h21(gl_FragCoord.xy * 1.37 + fract(uTime * 7.3) * 113.0) - 0.5;
  col += g * uGrain * (0.35 + 0.65 * (1.0 - dot(col, vec3(0.333))));
  col *= 1.0 - 0.55 * dot(d, d);
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;
const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
/** Post-process profiles per page (11.14): present on the home, discreet elsewhere. */
export const PROFILES = {
  home: { aperture: 0.55, hal: 0.9, grain: 0.07, ab: 1.4 },
  explore: { aperture: 0.4, hal: 0.7, grain: 0.06, ab: 1.0 },
  calm: { aperture: 0.15, hal: 0.35, grain: 0.035, ab: 0.4 }
};

class Layer {
  constructor(T) {
    this.T = T;
    T.ColorManagement.enabled = false; // the artworks are display-referred, like Shadertoy
    this.r = new T.WebGLRenderer({ canvas: stage.canvas, context: stage.gl, antialias: false, alpha: true, depth: true, stencil: false });
    this.r.autoClear = false;
    this.r.debug.checkShaderErrors = !!new URLSearchParams(location.search).has('debug');
    const half = stage.caps && stage.caps.floatBuffers;
    this.colorType = half ? T.HalfFloatType : T.UnsignedByteType;
    this.size = [0, 0];
    this.sceneRT = null; this.outRT = null;
    this.post = new T.ShaderMaterial({
      vertexShader: QUAD_VS, fragmentShader: POST_FS, depthTest: false, depthWrite: false,
      uniforms: {
        tScene: { value: null }, tDepth: { value: null }, uRes: { value: new T.Vector2(1, 1) }, uNear: { value: 0.1 }, uFar: { value: 100 },
        uFocus: { value: 6 }, uAperture: { value: 0.5 }, uHal: { value: 0.8 }, uGrain: { value: 0.06 }, uAb: { value: 1 }, uTime: { value: 0 },
        uHalTint: { value: new T.Vector3(1, 0.6, 0.3) }
      }
    });
    this.postScene = new T.Scene();
    this.postScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), this.post));
    this.postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.slow = 0;
  }
  /**
   * Compiles the programs of the scenes before their first frame (KHR_parallel_shader_compile
   * when the driver has it): the stage keeps running meanwhile, no frame freezes.
   * @param {...{scene:any, camera:any}} parts
   */
  async warm(...parts) {
    const all = [...parts, { scene: this.postScene, camera: this.postCam }];
    for (const { scene, camera } of all) {
      try { await this.r.compileAsync(scene, camera); } catch (e) { console.warn(e); }
      this.r.resetState(); stage._bindTri();
      await new Promise(r => setTimeout(r, 0));
    }
  }
  /** An external texture for a stage view (offscreen), refreshed every frame. */
  live(view) {
    const T = this.T;
    if (!view._ext) view._ext = new T.ExternalTexture(null);
    view._ext.sourceTexture = view.cache ? view.cache.tex : null;
    return view._ext;
  }
  _targets(w, h) {
    if (this.size[0] === w && this.size[1] === h && this.sceneRT) return;
    const T = this.T;
    this.sceneRT?.dispose(); this.outRT?.dispose();
    const depth = new T.DepthTexture(w, h);
    this.sceneRT = new T.WebGLRenderTarget(w, h, { type: this.colorType, depthBuffer: true, depthTexture: depth, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.outRT = new T.WebGLRenderTarget(w, h, { type: T.UnsignedByteType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.size = [w, h];
  }
  /**
   * Renders a scene over `rect` (CSS pixels) of the stage. Called from the stage's
   * `after` hook: the GL state is handed over to Three, then given back.
   * @param {DOMRect} rect @param {any} scene @param {any} camera
   * @param {{ focus?:number, profile?:any, tint?:number[], time?:number, clear?:number[], overlay?:{scene:any, camera:any} }} [o]
   *   overlay: drawn after the post-process (sharp titles)
   */
  render(gl, rect, scene, camera, o = {}) {
    const s = stage.canvas.width / innerWidth;
    const w = Math.max(2, Math.round(rect.width * s)), h = Math.max(2, Math.round(rect.height * s));
    this._targets(w, h);
    const prev = gl.getParameter(gl.FRAMEBUFFER_BINDING);
    for (let i = 0; i < 16; i++) gl.bindSampler(i, null); // the engine's samplers must not filter Three's textures
    const r = this.r, T = this.T, P = this.post.uniforms, pr = o.profile || PROFILES.calm;
    r.resetState();
    r.setRenderTarget(this.sceneRT);
    const c = o.clear || [0.043, 0.043, 0.047];
    r.setClearColor(new T.Color(c[0], c[1], c[2]), 1);
    r.clear(true, true, false);
    r.render(scene, camera);
    P.tScene.value = this.sceneRT.texture; P.tDepth.value = this.sceneRT.depthTexture;
    P.uRes.value.set(w, h); P.uNear.value = camera.near; P.uFar.value = camera.far;
    P.uFocus.value = o.focus || 6; P.uAperture.value = pr.aperture; P.uHal.value = pr.hal;
    P.uGrain.value = pr.grain; P.uAb.value = pr.ab; P.uTime.value = o.time || 0;
    if (o.tint) P.uHalTint.value.set(o.tint[0], o.tint[1], o.tint[2]);
    r.setRenderTarget(this.outRT);
    r.render(this.postScene, this.postCam);
    if (o.overlay) r.render(o.overlay.scene, o.overlay.camera);
    const tex = r.properties.get(this.outRT.texture).__webglTexture;
    r.resetState();
    // back to the engine: its framebuffer, its vertex state, the quad over the rect
    gl.bindFramebuffer(gl.FRAMEBUFFER, prev);
    gl.viewport(0, 0, stage.canvas.width, stage.canvas.height);
    stage._bindTri();
    const x0 = rect.left / innerWidth * 2 - 1, x1 = rect.right / innerWidth * 2 - 1;
    const y0 = 1 - rect.bottom / innerHeight * 2, y1 = 1 - rect.top / innerHeight * 2;
    stage.drawQuad(tex, [[x0, y0, 0, 1], [x1, y0, 0, 1], [x0, y1, 0, 1], [x1, y1, 0, 1]], 1);
    // weak device (11.17): under 22 images/s for 4 s → the plain interface
    if (stage.frameRate < 22 && stage.opts.freezeTime == null && !forced()) { if (!this.slow) this.slow = performance.now(); }
    else this.slow = 0;
    return !!this.slow && performance.now() - this.slow > 4000;
  }
}

/** The layer (one renderer for the whole visit). null when Three cannot run. */
export async function getLayer() {
  if (layer) return layer;
  const T = await loadThree();
  if (!T) return null;
  try { layer = new Layer(T); } catch (e) { console.warn(e); return null; }
  return layer;
}

// ---------------------------------------------------------------- cut glass (11.7)
/**
 * Artwork seen through faceted glass: refraction by the facets, dispersion (R, G, B
 * bent differently), glints on the edges lit by the palette. uFocus = 1 aligns the
 * facets: the artwork appears sharp.
 */
/** Seeded random numbers (mulberry32): the scenes are the same at every visit and in the tests. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function glassMaterial(T, extra = {}, seed = 0) {
  return new T.ShaderMaterial({
    uniforms: {
      tMap: { value: null }, uHas: { value: 0 }, uFocus: { value: 0 }, uTime: { value: 0 }, uSeed: { value: seed * 7.31 + 3.7 },
      uC0: { value: new T.Vector3(1, 0.42, 0.12) }, uC1: { value: new T.Vector3(1, 0.7, 0.28) }, uFade: { value: 1 }, uTorch: { value: new T.Vector3(0, 0, -1) },
      ...extra
    },
    vertexShader: `varying vec2 vUv; varying vec3 vN, vV;
      void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `
      uniform sampler2D tMap; uniform float uHas, uFocus, uTime, uSeed, uFade; uniform vec3 uC0, uC1, uTorch;
      varying vec2 vUv; varying vec3 vN, vV;
      ${GLSL}
      vec3 facets(vec2 uv){
        vec2 g = uv * vec2(9.0, 5.1) + uSeed, i = floor(g), f = fract(g); float d1 = 8.0, d2 = 8.0; vec2 id = vec2(0.0);
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 b = vec2(x, y), r = b + h22(i + b) * 0.85 + 0.075 - f; float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; id = i + b; } else if (d < d2) d2 = d;
        }
        return vec3(h22(id * 1.73) - 0.5, sqrt(d2) - sqrt(d1));
      }
      void main(){
        vec3 F = facets(vUv); float amt = 1.0 - uFocus;
        vec2 off = F.xy * 0.032 * amt;
        vec3 art = uHas > 0.5
          ? vec3(texture2D(tMap, vUv + off).r, texture2D(tMap, vUv + off * 1.18).g, texture2D(tMap, vUv + off * 1.36).b)
          : mix(uC0, uC1, vUv.x) * (0.25 + 0.2 * vnoise(vUv * 6.0 + uTime * 0.2));
        float edge = smoothstep(0.035, 0.0, F.z) * amt;
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5);
        float glint = pow(max(dot(reflect(-normalize(vV), normalize(vN + vec3(F.xy * 0.6, 0.0))), -uTorch), 0.0), 40.0) * amt;
        vec3 c = art * (0.78 + 0.22 * uFocus) + mix(uC0, uC1, F.x + 0.5) * edge * 0.3 + vec3(0.95, 0.92, 0.86) * (fres * 0.1 * amt + glint * 0.45);
        // a thin frame of light around the work
        vec2 b = min(vUv, 1.0 - vUv); float fr = smoothstep(0.012, 0.0, min(b.x, b.y * 1.78));
        c += uC1 * fr * (0.35 + 0.65 * uFocus);
        gl_FragColor = vec4(c * uFade, 1.0);
      }`
  });
}

// ---------------------------------------------------------------- tunnel walls
export function wallMaterial(T, n = 8) {
  return new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: {
      uBend: { value: 1 }, uTime: { value: 0 }, uCam: { value: new T.Vector3() }, uTorchDir: { value: new T.Vector3(0, 0, -1) }, uTorch: { value: 1 },
      uInk: { value: new T.Vector3(0.043, 0.043, 0.047) }, uEmber: { value: new T.Vector3(1, 0.42, 0.12) }, uNacre: { value: new T.Vector3(0.95, 0.94, 0.92) },
      uLP: { value: Array.from({ length: n }, () => new T.Vector4(0, 0, 0, 0)) }, uLC: { value: Array.from({ length: n }, () => new T.Vector3(0, 0, 0)) },
      uD: { value: 9 }, uAudio: { value: 0 }, uFog: { value: 0.035 }
    },
    vertexShader: `uniform float uBend; varying vec3 vP; varying float vA;
      ${PATH_GLSL}
      void main(){ vec3 p = position; vA = atan(p.y, p.x); p.xy += path(p.z); vP = p; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `
      uniform float uBend, uTime, uTorch, uD, uAudio, uFog; uniform vec3 uCam, uTorchDir, uInk, uEmber, uNacre;
      uniform vec4 uLP[${n}]; uniform vec3 uLC[${n}];
      varying vec3 vP; varying float vA;
      ${GLSL}
      ${PATH_GLSL}
      // carved panels: Voronoi cells around the tunnel (14 around, periodic), long along the axis
      vec2 cells(vec2 q){
        vec2 i = floor(q), f = fract(q); float d1 = 8.0, d2 = 8.0, id = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 b = vec2(x, y), c = i + b; c.x = mod(c.x, 14.0);
          vec2 r = b + h22(c) * 0.8 + 0.1 - f; float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; id = h21(c + 3.1); } else if (d < d2) d2 = d;
        }
        return vec2(sqrt(d2) - sqrt(d1), id);
      }
      void main(){
        vec2 q = vec2((vA / 6.2831853 + 0.5) * 14.0, vP.z * 0.55);
        vec2 v = cells(q);
        vec3 n = normalize(vec3(path(vP.z) - vP.xy, 0.0));
        vec3 lit = vec3(0.0);
        for (int i = 0; i < ${n}; i++) {
          vec3 L = uLP[i].xyz - vP; float d = length(L);
          lit += uLC[i] * uLP[i].w * (0.3 + 0.7 * max(dot(n, L / d), 0.0)) / (1.0 + d * d * 0.09);
        }
        vec3 tc = vP - uCam; float td = length(tc);
        float cone = smoothstep(0.88, 0.985, dot(tc / td, uTorchDir));
        lit += uNacre * cone * uTorch * 2.4 / (1.0 + td * td * 0.025);
        float seam = smoothstep(0.07, 0.0, v.x);
        float ring = exp(-abs(fract(vP.z / uD + 0.5) - 0.5) * uD * 9.0);   // a ring of embers at every station
        float pulse = 0.6 + 0.4 * sin(uTime * 1.3 + vP.z * 0.35) + uAudio;
        vec3 col = uInk * (1.4 + v.y * 1.2) * (0.25 + lit * 1.6);
        col += uEmber * seam * (0.04 + 0.55 * length(lit)) + uEmber * ring * 0.16 * pulse;
        col += vec3(0.02, 0.025, 0.03) * vnoise(q * vec2(3.0, 8.0));
        col = mix(col, uInk, 1.0 - exp(-td * uFog));
        gl_FragColor = vec4(col, 1.0);
      }`
  });
}

// ---------------------------------------------------------------- dust in the torch beam (11.9)
export function dust(T, count, box) {
  const g = new T.BufferGeometry(), pos = new Float32Array(count * 3), seed = new Float32Array(count), R = rng(11);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (R() - 0.5) * box[0]; pos[i * 3 + 1] = (R() - 0.5) * box[1];
    pos[i * 3 + 2] = box[2] + R() * (box[3] - box[2]);
    seed[i] = R();
  }
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
  const m = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uCam: { value: new T.Vector3() }, uDir: { value: new T.Vector3(0, 0, -1) }, uPx: { value: 1 }, uBend: { value: 1 }, uTint: { value: new T.Vector3(1, 0.8, 0.6) }, uAudio: { value: 0 } },
    vertexShader: `attribute float aSeed; uniform float uTime, uPx, uBend; uniform vec3 uCam, uDir; varying float vB;
      ${PATH_GLSL}
      void main(){
        vec3 p = position;
        p.xy += path(p.z) + vec2(sin(uTime * 0.17 + aSeed * 40.0), cos(uTime * 0.13 + aSeed * 31.0)) * 0.25;
        p.y += sin(uTime * 0.3 + aSeed * 9.0) * 0.12;
        vec3 w = p - uCam; float t = dot(w, uDir), dist = length(w - uDir * t);
        float beam = t > 0.0 ? exp(-dist * dist * 2.2) * smoothstep(0.0, 1.5, t) / (1.0 + t * 0.06) : 0.0;
        vB = 0.05 + beam * 1.6;
        vB *= 0.6 + 0.4 * sin(uTime * (1.0 + aSeed * 3.0) + aSeed * 50.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uPx * (1.4 + aSeed * 2.4) * (1.0 + beam) * 6.0 / max(-mv.z, 0.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform vec3 uTint; uniform float uAudio; varying float vB;
      void main(){ vec2 d = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(d)); gl_FragColor = vec4(uTint * vB * a * (1.0 + uAudio), 1.0); }`
  });
  return new T.Points(g, m);
}

// ---------------------------------------------------------------- titles in SDF (11.10)
// Euclidean distance transform (Felzenszwalb & Huttenlocher), as in Mapbox's tiny-sdf.
const INF = 1e20;
function edt1d(grid, off, stride, n, f, v, z) {
  for (let q = 0; q < n; q++) f[q] = grid[off + q * stride];
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1, k = 0, s = 0; q < n; q++) {
    do { const r = v[k]; s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  for (let q = 0, k = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = v[k], qr = q - r; grid[off + q * stride] = f[r] + qr * qr; }
}
function edt(grid, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), v = new Uint16Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) edt1d(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) edt1d(grid, y * w, 1, w, f, v, z);
}
/**
 * Signed distance field of a text line (11.10): 0.5 on the outline, more inside.
 * Exported for the tests. @returns {{ data:Uint8Array, w:number, h:number, aspect:number }}
 */
export function sdfText(text, font, { w = 1024, h = 192, size = 116, spread = 14 } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true }));
  let fs = size;
  x.font = `500 ${fs}px ${font}`;
  while (fs > 24 && x.measureText(text).width > w - spread * 3) { fs -= 4; x.font = `500 ${fs}px ${font}`; }
  x.textBaseline = 'middle'; x.fillStyle = '#fff';
  x.fillText(text, spread * 1.5, h / 2 + fs * 0.04);
  const used = Math.min(w, x.measureText(text).width + spread * 3);
  const a = x.getImageData(0, 0, w, h).data;
  const outer = new Float64Array(w * h), inner = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const al = a[i * 4 + 3] / 255;
    outer[i] = al >= 1 ? 0 : al <= 0 ? INF : Math.pow(Math.max(0, 0.5 - al), 2);
    inner[i] = al >= 1 ? INF : al <= 0 ? 0 : Math.pow(Math.max(0, al - 0.5), 2);
  }
  edt(outer, w, h); edt(inner, w, h);
  const data = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const d = Math.sqrt(outer[i]) - Math.sqrt(inner[i]);
    data[i] = Math.round(255 * clamp(0.5 - d / (2 * spread)));
  }
  return { data, w, h, aspect: w / h, used: used / w };
}
export function sdfMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    uniforms: {
      tSdf: { value: null }, tMap: { value: null }, uHasMap: { value: 0 }, uDis: { value: 1 }, uTime: { value: 0 }, uAlpha: { value: 1 }, uRes: { value: new T.Vector2(1, 1) },
      uC0: { value: new T.Vector3(1, 0.42, 0.12) }, uC1: { value: new T.Vector3(1, 0.7, 0.28) }, uC2: { value: new T.Vector3(1, 0.18, 0.33) }, uUsed: { value: 1 }
    },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tSdf, tMap; uniform float uHasMap, uDis, uTime, uAlpha, uUsed; uniform vec2 uRes; uniform vec3 uC0, uC1, uC2;
      varying vec2 vUv;
      ${GLSL}
      void main(){
        float d = texture2D(tSdf, vec2(vUv.x, 1.0 - vUv.y)).r;   // canvas rows go downwards
        float w = fwidth(d) * 0.8 + 1e-4;
        float nz = vnoise(vUv * vec2(26.0, 5.0) + uTime * 0.4) * 0.6 + vnoise(vUv * vec2(70.0, 13.0)) * 0.4;
        float th = 0.5 + uDis * (nz * 0.95 - 0.02);      // dissolve: the outline burns away unevenly
        float a = smoothstep(th - w, th + w, d);
        float edge = exp(-abs(d - th) * 70.0) * uDis;
        float x = vUv.x / max(uUsed, 0.1);
        vec3 grad = mix(mix(uC0, uC1, smoothstep(0.0, 0.55, x)), uC2, smoothstep(0.5, 1.0, x));
        vec3 col = mix(vec3(0.97, 0.96, 0.93), grad, 0.28);
        if (uHasMap > 0.5) {                               // the artwork refracted through the letters
          vec2 g = vec2(dFdx(d), dFdy(d)) * 40.0;
          vec3 art = texture2D(tMap, gl_FragCoord.xy / uRes + g).rgb;
          col = mix(col, art * 1.5 + grad * 0.2, 0.32 * smoothstep(0.5, 0.75, d));
        }
        float halo = smoothstep(0.18, 0.5, d) * (1.0 - a) * 0.3;
        gl_FragColor = vec4(col * a + grad * halo + grad * edge * 1.6, clamp(a + halo + edge, 0.0, 1.0) * uAlpha);
      }`
  });
}
/** SDF texture of a title (cached per text and font). */
const sdfCache = new Map();
export function sdfTexture(T, text, font) {
  const key = font + '|' + text;
  if (sdfCache.has(key)) return sdfCache.get(key);
  // the display font may still be loading: draw now, but keep it out of the cache until it is ready
  let ready = true;
  try { ready = document.fonts.check(`500 40px ${font}`, text); if (!ready) document.fonts.load(`500 40px ${font}`, text); } catch { }
  const s = sdfText(text, font);
  const t = new T.DataTexture(s.data, s.w, s.h, T.RedFormat, T.UnsignedByteType);
  t.minFilter = T.LinearFilter; t.magFilter = T.LinearFilter; t.flipY = false; t.needsUpdate = true;
  const out = { tex: t, aspect: s.aspect, used: s.used };
  if (!ready) return out;
  sdfCache.set(key, out);
  if (sdfCache.size > 40) { const k = sdfCache.keys().next().value; sdfCache.get(k).tex.dispose(); sdfCache.delete(k); }
  return out;
}
/** Font family of the canvas titles: the display font chosen in the admin (11.12). */
export const displayCanvasFont = () => getComputedStyle(document.documentElement).getPropertyValue('--display-font').trim() || 'Georgia, serif';

/**
 * Overlay for the titles (11.10): a scene of its own with a camera at the origin,
 * drawn after the post-process so the letters stay sharp. Returns the parts and a
 * function that places the title at the bottom left of the view.
 */
export function titleOverlay(T) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1, 0.1, 10);
  const mesh = new T.Mesh(new T.PlaneGeometry(1, 1), sdfMaterial(T));
  scene.add(mesh);
  /** @param {number} aspect @param {number} height share of the view height @param {number} lift share above the bottom */
  const place = (aspect, height, lift) => {
    camera.aspect = aspect; camera.updateProjectionMatrix();
    const d = 3, vh = 2 * d * Math.tan(camera.fov * Math.PI / 360), vw = vh * aspect, ta = mesh.userData.aspect || 5;
    let th = vh * height, tw = th * ta;
    if (tw > vw * 0.84) { tw = vw * 0.84; th = tw / ta; }
    mesh.scale.set(tw, th, 1);
    mesh.position.set(-vw / 2 + tw / 2 + vw * 0.03, -vh / 2 + th / 2 + vh * lift, -d);
  };
  return { scene, camera, mesh, place };
}

/** Frees a scene (geometries, materials, textures that belong to it). */
export function dispose(obj) {
  obj.traverse(o => {
    o.geometry?.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    ms.forEach(m => m.dispose()); // the SDF textures stay in their cache
  });
}
