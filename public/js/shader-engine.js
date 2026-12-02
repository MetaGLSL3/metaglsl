// @ts-check
/* ==========================================================================
   ShaderStage — Shadertoy-compatible engine (WebGL2, WebGL1 fallback)

   One WebGL context draws any number of "views" (DOM elements) through
   viewport + scissor. Supported:
   - passes: Common, Buffer A-D (float ping-pong, feedback), Image, Sound
   - uniforms: iResolution, iTime, iTimeDelta, iFrame, iFrameRate, iMouse,
     iDate, iSampleRate, iChannel0-3, iChannelResolution, iChannelTime
   - channels: built-in procedural textures (2D, cube, 3D), images, buffers,
     keyboard, webcam, microphone (FFT) — with filter / wrap / vflip
   - custom uniforms declared with   // @slider min max default
                                      // @color #rrggbb
   - parallel compilation (KHR_parallel_shader_compile), program cache (LRU),
     render budget (cached views refreshed every other frame), adaptive
     resolution, optional global post-process, offscreen views, captures.
   ========================================================================== */
(function (global) {
  'use strict';

  /** @typedef {{src:string, filter:'nearest'|'linear'|'mipmap', wrap:'clamp'|'repeat', vflip:boolean}} Channel */
  /** @typedef {{type:string, line:number, pass:string, message:string}} CompileError */
  /** @typedef {{name:string, type:string, kind:'slider'|'color', min:number, max:number, step:number, def:number|number[]}} Param */

  const BUFFER_NAMES = ['A', 'B', 'C', 'D'];

  /** Channel sources offered by the admin (built-in textures are generated procedurally). */
  const SOURCES = [
    { id: 'none', label: 'Black', group: 'Basic' },
    { id: 'tex:rgba256', label: 'RGBA noise 256', group: 'Textures' },
    { id: 'tex:rgba64', label: 'RGBA noise 64', group: 'Textures' },
    { id: 'tex:gray256', label: 'Gray noise 256', group: 'Textures' },
    { id: 'tex:gray64', label: 'Gray noise 64', group: 'Textures' },
    { id: 'tex:organic', label: 'Organic', group: 'Textures' },
    { id: 'tex:abstract', label: 'Abstract', group: 'Textures' },
    { id: 'tex:rock', label: 'Rock', group: 'Textures' },
    { id: 'tex:bayer', label: 'Bayer 8×8', group: 'Textures' },
    { id: 'cube:sky', label: 'Sky (cubemap)', group: 'Cubemaps' },
    { id: 'cube:studio', label: 'Studio (cubemap)', group: 'Cubemaps' },
    { id: 'vol:gray32', label: 'Gray noise 3D', group: 'Volumes' },
    { id: 'vol:rgba32', label: 'RGBA noise 3D', group: 'Volumes' },
    { id: 'bufA', label: 'Buffer A', group: 'Buffers' },
    { id: 'bufB', label: 'Buffer B', group: 'Buffers' },
    { id: 'bufC', label: 'Buffer C', group: 'Buffers' },
    { id: 'bufD', label: 'Buffer D', group: 'Buffers' },
    { id: 'keyboard', label: 'Keyboard', group: 'Inputs' },
    { id: 'webcam', label: 'Webcam', group: 'Inputs' },
    { id: 'mic', label: 'Microphone (FFT)', group: 'Inputs' }
  ];

  /**
   * Normalises a channel: string → { src, filter, wrap, vflip } with
   * Shadertoy's defaults for the source type.
   * @param {unknown} c
   * @returns {Channel}
   */
  function normChannel(c) {
    /** @type {any} */
    const o = c && typeof c === 'object' ? c : { src: c };
    let src = typeof o.src === 'string' && o.src ? o.src : 'none';
    if (src === 'noise') src = 'tex:rgba256';
    const isBuf = /^buf[A-D]$/.test(src), isKb = src === 'keyboard', isMedia = src === 'webcam' || src === 'mic';
    const filter = o.filter || (isKb || src === 'tex:bayer' ? 'nearest' : isBuf || isMedia ? 'linear' : 'mipmap');
    const wrap = o.wrap || (isBuf || isKb || isMedia ? 'clamp' : 'repeat');
    const vflip = typeof o.vflip === 'boolean' ? o.vflip : true;
    return { src, filter, wrap, vflip };
  }
  /** @param {string} src @returns {'2D'|'Cube'|'3D'} */
  const samplerKind = src => src.startsWith('cube:') ? 'Cube' : src.startsWith('vol:') ? '3D' : '2D';

  /**
   * Parses custom uniforms declared with comment annotations:
   *   uniform float uSpeed; // @slider 0 5 1
   *   uniform vec3  uTint;  // @color #ff8800
   * @param {string} code
   * @returns {Param[]}
   */
  function parseParams(code) {
    /** @type {Param[]} */
    const out = [];
    const re = /^[ \t]*uniform\s+(float|int|vec3|vec4)\s+(\w+)\s*;[ \t]*\/\/[ \t]*@(slider|color)\b([^\n]*)/gm;
    let m;
    while ((m = re.exec(String(code || '')))) {
      const [, type, name, kind, rest] = m;
      if (kind === 'slider' && (type === 'float' || type === 'int')) {
        const n = (rest.match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number);
        const min = n[0] ?? 0, max = n[1] ?? 1;
        const def = Math.min(max, Math.max(min, n[2] ?? (min + max) / 2));
        out.push({ name, type, kind, min, max, def, step: n[3] ?? (type === 'int' ? 1 : (max - min) / 200) });
      } else if (kind === 'color' && (type === 'vec3' || type === 'vec4')) {
        const hex = (rest.match(/#([0-9a-f]{6})/i) || [, 'ffffff'])[1];
        const rgb = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
        out.push({ name, type, kind, min: 0, max: 1, step: 0, def: type === 'vec4' ? [...rgb, 1] : rgb });
      }
    }
    return out;
  }

  /**
   * Maps a driver log to errors in the user's code (line numbers relative to
   * the pass, or to Common).
   * @param {string} log
   * @param {{headerLines:number, commonLines:number, pass:string}} meta
   * @returns {CompileError[]}
   */
  function parseErrors(log, meta = { headerLines: 0, commonLines: 0, pass: 'image' }) {
    /** @type {CompileError[]} */
    const out = [];
    String(log || '').split('\n').forEach(l => {
      const m = l.match(/^\s*(ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/);
      if (m) {
        let line = parseInt(m[2], 10) - meta.headerLines, pass = meta.pass;
        if (line <= 0) line = 0;
        else if (line <= meta.commonLines) pass = 'common';
        else line -= meta.commonLines;
        out.push({ type: m[1], line, pass, message: m[3].trim() });
      } else if (l.trim() && !/^\s*\^/.test(l)) out.push({ type: 'ERROR', line: 0, pass: meta.pass, message: l.trim() });
    });
    return out;
  }
  const countLines = (/** @type {string} */ s) => (s.match(/\n/g) || []).length;
  const cleanCode = (/** @type {unknown} */ code) => String(code || '').replace(/^\s*#version.*$/m, '');

  // ------------------------------------------------------------------ GLSL
  /** @param {('2D'|'Cube'|'3D')[]} kinds @param {boolean} gl1 */
  function header(kinds, gl1) {
    if (gl1) {
      const t = kinds.map(k => k === 'Cube' ? 'samplerCube' : 'sampler2D');
      return `#extension GL_OES_standard_derivatives : enable
#extension GL_EXT_shader_texture_lod : enable
precision highp float;
precision highp int;
uniform vec3  iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform float iFrameRate;
uniform int   iFrame;
uniform vec4  iMouse;
uniform vec4  iDate;
uniform float iSampleRate;
uniform vec3  iChannelResolution[4];
uniform float iChannelTime[4];
uniform ${t[0]} iChannel0;
uniform ${t[1]} iChannel1;
uniform ${t[2]} iChannel2;
uniform ${t[3]} iChannel3;
uniform vec2 _stOffset;
vec4 texture(sampler2D s, vec2 c) { return texture2D(s, c); }
vec4 texture(sampler2D s, vec2 c, float b) { return texture2D(s, c, b); }
vec4 texture(samplerCube s, vec3 c) { return textureCube(s, c); }
#ifdef GL_EXT_shader_texture_lod
vec4 textureLod(sampler2D s, vec2 c, float l) { return texture2DLodEXT(s, c, l); }
#else
vec4 textureLod(sampler2D s, vec2 c, float l) { return texture2D(s, c); }
#endif
#define HW_PERFORMANCE 0
`;
    }
    const t = kinds.map(k => 'sampler' + k);
    return `#version 300 es
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
precision highp int;
#else
precision mediump float;
precision mediump int;
#endif
precision highp sampler3D;
precision highp samplerCube;
uniform vec3  iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform float iFrameRate;
uniform int   iFrame;
uniform vec4  iMouse;
uniform vec4  iDate;
uniform float iSampleRate;
uniform vec3  iChannelResolution[4];
uniform float iChannelTime[4];
uniform ${t[0]} iChannel0;
uniform ${t[1]} iChannel1;
uniform ${t[2]} iChannel2;
uniform ${t[3]} iChannel3;
uniform vec2 _stOffset;
out vec4 _stFragColor;
#define texture2D texture
#define textureCube texture
#define HW_PERFORMANCE 1
`;
  }
  /** @param {'image'|'buffer'|'sound'} kind @param {boolean} gl1 @param {string} code */
  function footer(kind, gl1, code) {
    const out = gl1 ? 'gl_FragColor' : '_stFragColor';
    if (kind === 'sound') {
      const withSample = /mainSound\s*\(\s*(in\s+)?int\b/.test(code);
      return `
uniform float _stSoundOffset;
void main(){
  float samp = _stSoundOffset + floor(gl_FragCoord.y) * 512.0 + floor(gl_FragCoord.x);
  vec2 y = mainSound(${withSample ? 'int(samp), ' : ''}samp / iSampleRate);
  vec2 v = floor((clamp(y, -1.0, 1.0) * 0.5 + 0.5) * 65535.0 + 0.5);
  ${out} = vec4(mod(v.x, 256.0), floor(v.x / 256.0), mod(v.y, 256.0), floor(v.y / 256.0)) / 255.0;
}`;
    }
    return `
void main(){
  vec4 _c = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(_c, gl_FragCoord.xy - _stOffset);
  ${out} = ${kind === 'buffer' ? '_c' : 'vec4(_c.rgb, 1.0)'};
}`;
  }
  const VERT2 = '#version 300 es\nin vec2 p;\nvoid main(){ gl_Position = vec4(p, 0.0, 1.0); }';
  const VERT1 = 'attribute vec2 p;\nvoid main(){ gl_Position = vec4(p, 0.0, 1.0); }';

  // Global post-process: chromatic aberration, grain, scroll distortion
  const POST_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene; uniform vec2 uRes; uniform float uTime, uVel, uAmount;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float v = clamp(uVel, -60.0, 60.0) / 60.0;
  uv.y += v * 0.035 * smoothstep(0.0, 1.0, abs(uv.x - 0.5) * 2.0) * sign(uv.y - 0.5) * (1.0 - uv.y) * uv.y * 4.0;
  uv.x += sin(uv.y * 9.0 + uTime * 1.7) * v * 0.006;
  vec2 d = uv - 0.5;
  float ca = (0.0018 + abs(v) * 0.012) * uAmount;
  vec3 c = vec3(texture(uScene, uv + d * ca).r, texture(uScene, uv).g, texture(uScene, uv - d * ca).b);
  c += (h(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5) * 0.045 * uAmount;
  c *= 1.0 - dot(d, d) * 0.35 * uAmount;
  o = vec4(c, 1.0);
}`;
  // Textured quad (3D gallery)
  const QUAD_VS = '#version 300 es\nin vec4 aPos; in vec2 aUv; out vec2 vUv;\nvoid main(){ vUv = aUv; gl_Position = aPos; }';
  const QUAD_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform float uAlpha; uniform vec3 uTint; in vec2 vUv; out vec4 o;
void main(){
  vec2 e = smoothstep(vec2(0.0), vec2(0.012), vUv) * smoothstep(vec2(0.0), vec2(0.012), 1.0 - vUv);
  o = vec4(texture(uTex, vUv).rgb * uTint, uAlpha * e.x * e.y);
}`;

  // ------------------------------------------------------------------ procedural textures
  /** @param {number} seed */
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /** Periodic value-noise fbm (tileable) */
  function fbmField(N, cells, oct, seed) {
    const r = rng(seed), out = new Float32Array(N * N);
    let amp = 1, total = 0;
    for (let o = 0; o < oct; o++) {
      const C = cells << o, g = new Float32Array(C * C);
      for (let i = 0; i < g.length; i++) g[i] = r();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x / N * C, fy = y / N * C, ix = Math.floor(fx), iy = Math.floor(fy);
        let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        const a = g[iy % C * C + ix % C], b = g[iy % C * C + (ix + 1) % C], c = g[(iy + 1) % C * C + ix % C], d = g[(iy + 1) % C * C + (ix + 1) % C];
        out[y * N + x] += amp * (a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty);
      }
      total += amp; amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= total;
    return out;
  }
  /** @param {string} name @returns {{w:number,h:number,d?:number,gray:boolean,data:Uint8Array,faces?:Uint8Array[]}|null} */
  function procTexture(name) {
    const r = rng(name.length * 7919 + name.charCodeAt(name.length - 1));
    const sq = (N, gray, fn) => {
      const data = new Uint8Array(N * N * (gray ? 1 : 4));
      for (let i = 0; i < N * N; i++) {
        if (gray) data[i] = fn(i);
        else { const c = fn(i); data.set(c, i * 4); }
      }
      return { w: N, h: N, gray, data };
    };
    switch (name) {
      case 'tex:rgba256': case 'tex:rgba64': {
        const N = name.endsWith('256') ? 256 : 64, data = new Uint8Array(N * N * 4);
        for (let i = 0; i < data.length; i++) data[i] = (r() * 256) | 0;
        return { w: N, h: N, gray: false, data };
      }
      case 'tex:gray256': case 'tex:gray64': {
        const N = name.endsWith('256') ? 256 : 64;
        return sq(N, true, () => (r() * 256) | 0);
      }
      case 'tex:organic': {
        const N = 256, f = fbmField(N, 4, 6, 11), g = fbmField(N, 16, 4, 12);
        return sq(N, false, i => { const v = f[i], w = g[i]; return [60 + v * 140 + w * 30, 50 + v * 110 + w * 20, 30 + v * 60, 255].map(x => Math.min(255, x | 0)); });
      }
      case 'tex:abstract': {
        const N = 256, f = fbmField(N, 3, 5, 21);
        return sq(N, false, i => { const t = f[i] * 12; return [128 + 127 * Math.sin(t), 128 + 127 * Math.sin(t + 2.1), 128 + 127 * Math.sin(t + 4.2), 255].map(x => x | 0); });
      }
      case 'tex:rock': {
        const N = 256, f = fbmField(N, 8, 6, 31);
        return sq(N, false, i => { const v = 1 - Math.abs(f[i] * 2 - 1); const c = (40 + v * v * 200) | 0; return [c, c * 0.96 | 0, c * 0.9 | 0, 255]; });
      }
      case 'tex:bayer': {
        const B = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
        return sq(8, true, i => B[i] * 4);
      }
      case 'vol:gray32': case 'vol:rgba32': {
        const N = 32, gray = name === 'vol:gray32', data = new Uint8Array(N * N * N * (gray ? 1 : 4));
        for (let i = 0; i < data.length; i++) data[i] = (r() * 256) | 0;
        return { w: N, h: N, d: N, gray, data };
      }
      case 'cube:sky': case 'cube:studio': {
        const N = 128, studio = name === 'cube:studio', faces = [];
        const dirs = [(a, b) => [1, -b, -a], (a, b) => [-1, -b, a], (a, b) => [a, 1, b], (a, b) => [a, -1, -b], (a, b) => [a, -b, 1], (a, b) => [-a, -b, -1]];
        for (let f = 0; f < 6; f++) {
          const data = new Uint8Array(N * N * 4);
          for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            let [x, y, z] = dirs[f](2 * (i + 0.5) / N - 1, 2 * (j + 0.5) / N - 1);
            const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
            let c;
            if (studio) {
              const key = Math.pow(Math.max(0, x * 0.6 + y * 0.7 + z * 0.3), 24) * 3, fill = Math.pow(Math.max(0, -x * 0.8 + y * 0.2), 10) * 1.2;
              const top = Math.pow(Math.max(0, y), 40) * 2.5, base = 0.06 + 0.06 * (y * 0.5 + 0.5);
              c = [base + key + fill * 0.7 + top, base + key + fill * 0.8 + top, base + key + fill + top];
            } else {
              const sun = Math.pow(Math.max(0, x * 0.5 + y * 0.45 + z * 0.74), 300) * 8 + Math.pow(Math.max(0, x * 0.5 + y * 0.45 + z * 0.74), 8) * 0.25;
              const sky = y > 0 ? [0.32 + 0.3 * (1 - y), 0.52 + 0.25 * (1 - y), 0.9] : [0.25, 0.22, 0.2].map(v => v * (1 + y * 0.6));
              c = sky.map((v, k) => v + sun * [1, 0.85, 0.6][k]);
            }
            data.set([...c.map(v => Math.min(255, Math.pow(v / (1 + v * 0.15), 1 / 1.1) * 255 | 0)), 255], (j * N + i) * 4);
          }
          faces.push(data);
        }
        return { w: N, h: N, gray: false, data: faces[0], faces };
      }
    }
    return null;
  }

  // ------------------------------------------------------------------ keyboard (shared)
  const KB = new Uint8Array(256 * 3 * 4);
  let kbBound = false;
  function bindKeyboard() {
    if (kbBound || typeof window === 'undefined') return;
    kbBound = true;
    const set = (row, k, v) => { if (k < 256) KB.fill(v, (row * 256 + k) * 4, (row * 256 + k) * 4 + 4); };
    window.addEventListener('keydown', e => {
      const t = /** @type {HTMLElement} */ (e.target);
      if (t && t.closest && t.closest('input, textarea, [contenteditable], .cm-editor')) return;
      const k = e.keyCode;
      if (KB[k * 4] === 0) { set(1, k, 255); set(2, k, KB[(512 + k) * 4] ? 0 : 255); }
      set(0, k, 255);
    });
    window.addEventListener('keyup', e => set(0, e.keyCode, 0));
    window.addEventListener('blur', () => KB.fill(0, 0, 256 * 4));
  }

  // ==================================================================
  class ShaderStage {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {{scale?:number, maxDpr?:number, clearColor?:number[], fixed?:boolean, preserve?:boolean,
     *          adaptive?:boolean, budget?:number, fpsCap?:number, post?:boolean, webgl1?:boolean}} [opts]
     */
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.opts = Object.assign({ scale: 1, maxDpr: 1.5, clearColor: [0.04, 0.04, 0.045, 1], fixed: false, adaptive: false, budget: 0, fpsCap: 0, post: false }, opts);
      const attrs = { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve };
      /** @type {any} */
      let gl = opts.webgl1 ? null : canvas.getContext('webgl2', attrs);
      this.webgl1 = false;
      if (!gl) { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); this.webgl1 = !!gl; }
      /** @type {Map<string, any>} */
      this.programs = new Map();
      /** @type {Set<any>} */
      this.views = new Set();
      this.media = {};
      this.frameRate = 60; this.tier = 0; this.velocity = 0; this.paused = false;
      // without WebGL every method stays callable and does nothing: pages show still images instead
      if (!gl) { this.supported = false; return; }
      this.supported = true;
      this.gl = gl;
      this.maxPrograms = 96;
      this.start = performance.now();
      this.last = this.start;
      this.frameRate = 60;
      this.frameNo = 0;
      this.tier = 0;            // adaptive quality tier: 0 → 1, 1 → .75, 2 → .5
      this._lowSince = 0; this._highSince = 0; this._holdUntil = 0;
      this.velocity = 0;        // scroll velocity, fed by the page (post-process)
      this.paused = false;
      /** @type {null | ((gl:any, api:ShaderStage) => void)} */
      this.after = null;
      this.media = {};
      this._setup();
      bindKeyboard();
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => {
        this.lost = false; this.programs.clear();
        for (const v of this.views) { v._bufs = null; v.cache = null; }
        this._setup();
      });
    }

    /** (Re)creates every GL resource that does not belong to a view. */
    _setup() {
      const gl = this.gl;
      this.parallel = gl.getExtension('KHR_parallel_shader_compile');
      this.compileBudget = this.parallel ? 6 : 1;
      if (this.webgl1) { gl.getExtension('OES_standard_derivatives'); gl.getExtension('EXT_shader_texture_lod'); }
      // float buffers: RGBA32F (filterable) > RGBA16F > RGBA8
      this.fmt = { internal: gl.RGBA, format: gl.RGBA, type: gl.UNSIGNED_BYTE, float: false };
      if (!this.webgl1) {
        const cbf = gl.getExtension('EXT_color_buffer_float');
        const lin = gl.getExtension('OES_texture_float_linear');
        if (cbf && lin) this.fmt = { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, float: true };
        else if (cbf || gl.getExtension('EXT_color_buffer_half_float')) this.fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, float: true };
      } else {
        const hf = gl.getExtension('OES_texture_half_float');
        gl.getExtension('OES_texture_half_float_linear');
        if (hf && gl.getExtension('EXT_color_buffer_half_float')) this.fmt = { internal: gl.RGBA, format: gl.RGBA, type: hf.HALF_FLOAT_OES, float: true };
      }
      this.vs = this._shader(gl.VERTEX_SHADER, this.webgl1 ? VERT1 : VERT2).shader;
      this.tri = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      this._bindTri();
      this.textures = {};
      this.samplers = {};
      this.black = {
        '2D': this._tex2D(1, 1, new Uint8Array([0, 0, 0, 255])),
        Cube: this.webgl1 ? null : this._texCube(1, [0, 1, 2, 3, 4, 5].map(() => new Uint8Array([0, 0, 0, 255]))),
        '3D': this.webgl1 ? null : this._tex3D(1, new Uint8Array([0, 0, 0, 255]), false)
      };
      this.kbTex = this._tex2D(256, 3, KB);
      this._post = null; this._quad = null; this._scene = null;
    }
    _bindTri() {
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    }

    // -------------------------------------------------------------- compilation
    _shader(type, src) {
      const gl = this.gl, s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const error = gl.getShaderInfoLog(s); gl.deleteShader(s); return { error }; }
      return { shader: s };
    }
    _link(vsSrc, fsSrc, attribs) {
      const gl = this.gl, v = this._shader(gl.VERTEX_SHADER, vsSrc), f = this._shader(gl.FRAGMENT_SHADER, fsSrc);
      if (v.error || f.error) throw new Error(v.error || f.error);
      const p = gl.createProgram();
      gl.attachShader(p, v.shader); gl.attachShader(p, f.shader);
      (attribs || []).forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      return p;
    }

    /**
     * Builds the GLSL source of one pass.
     * @param {'image'|'buffer'|'sound'} kind
     * @param {string} code
     * @param {string} common
     * @param {unknown[]} channels
     */
    _source(kind, code, common, channels) {
      const kinds = [0, 1, 2, 3].map(i => samplerKind(normChannel(channels && channels[i]).src));
      const head = header(kinds, this.webgl1);
      const com = common && common.trim() ? cleanCode(common) + '\n' : '';
      const body = cleanCode(code);
      return { src: head + com + body + footer(kind, this.webgl1, body), headerLines: countLines(head), commonLines: countLines(com) };
    }

    /** Starts compiling a program (non-blocking with KHR_parallel_shader_compile). */
    _start(key, built, pass) {
      const gl = this.gl, old = this.programs.get(key);
      if (old) this._free(old);
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, built.src);
      gl.compileShader(fs);
      const program = gl.createProgram();
      gl.attachShader(program, this.vs);
      gl.attachShader(program, fs);
      gl.bindAttribLocation(program, 0, 'p');
      gl.linkProgram(program);
      const entry = { key, source: built.src, meta: { headerLines: built.headerLines, commonLines: built.commonLines, pass }, fs, program, pending: true, ok: false, errors: [], used: this.frameNo };
      this.programs.set(key, entry);
      this._evict();
      return entry;
    }
    /** Completes a program (blocks if the driver has not finished). */
    _finish(e) {
      const gl = this.gl;
      e.pending = false;
      if (!gl.getShaderParameter(e.fs, gl.COMPILE_STATUS)) {
        e.errors = parseErrors(gl.getShaderInfoLog(e.fs), e.meta);
        if (!e.errors.length) e.errors = [{ type: 'ERROR', line: 0, pass: e.meta.pass, message: 'Compilation failed' }];
        gl.deleteProgram(e.program); e.program = null;
      } else if (!gl.getProgramParameter(e.program, gl.LINK_STATUS)) {
        e.errors = parseErrors(gl.getProgramInfoLog(e.program), e.meta);
        gl.deleteProgram(e.program); e.program = null;
      } else {
        const p = e.program, u = n => gl.getUniformLocation(p, n);
        e.ok = true;
        e.u = {
          res: u('iResolution'), time: u('iTime'), dt: u('iTimeDelta'), fr: u('iFrameRate'), frame: u('iFrame'),
          mouse: u('iMouse'), date: u('iDate'), sr: u('iSampleRate'), off: u('_stOffset'), snd: u('_stSoundOffset'),
          chRes: u('iChannelResolution'), chTime: u('iChannelTime'),
          ch: [u('iChannel0'), u('iChannel1'), u('iChannel2'), u('iChannel3')]
        };
        e.params = {};
      }
      gl.deleteShader(e.fs); e.fs = null;
      return e;
    }
    _poll(e) {
      if (!e.pending) return e;
      if (!this.parallel || this.gl.getProgramParameter(e.program, this.parallel.COMPLETION_STATUS_KHR)) this._finish(e);
      return e;
    }
    _free(e) { const gl = this.gl; if (e.program) gl.deleteProgram(e.program); if (e.fs) gl.deleteShader(e.fs); e.program = null; }
    /** LRU: keeps at most maxPrograms programs, never one used in the last frames. */
    _evict() {
      if (this.programs.size <= this.maxPrograms) return;
      const list = [...this.programs.values()].filter(e => this.frameNo - e.used > 2).sort((a, b) => a.used - b.used);
      while (this.programs.size > this.maxPrograms && list.length) { const e = list.shift(); this._free(e); this.programs.delete(e.key); }
    }

    /** Pass list of a spec (view or shader object): buffers in order, then image. */
    _passes(v) {
      const c = v._passCache;
      if (c && c.code === v.code && c.common === v.common && c.buffers === v.buffers && c.channels === v.channels && c.key === v.key) return c.list;
      const list = [];
      const bufs = Array.isArray(v.buffers) ? v.buffers : [];
      for (const n of BUFFER_NAMES) {
        const b = bufs.find(x => x && x.name === n && x.code && x.code.trim());
        if (b) list.push({ name: 'buf' + n, kind: 'buffer', key: `${v.key}|buf${n}`, channels: b.channels || [], built: this._source('buffer', b.code, v.common || '', b.channels || []) });
      }
      list.push({ name: 'image', kind: 'image', key: `${v.key}|image`, channels: v.channels || [], built: this._source('image', v.code, v.common || '', v.channels || []) });
      v._passCache = { code: v.code, common: v.common, buffers: v.buffers, channels: v.channels, key: v.key, list };
      return list;
    }

    /**
     * Resolves the programs of a view. Returns the pass list when everything
     * is compiled, otherwise null (still compiling or failed).
     * @param {any} v
     * @param {{n:number}} budget
     */
    _resolve(v, budget) {
      const passes = this._passes(v);
      let pending = false;
      for (const p of passes) {
        let e = this.programs.get(p.key);
        if (!e || e.source !== p.built.src) {
          if (budget.n <= 0) return null;
          budget.n--;
          e = this._start(p.key, p.built, p.name);
          this._holdUntil = performance.now() + 1500; // no adaptive downgrade during compilation
        }
        this._poll(e);
        e.used = this.frameNo;
        p.prog = e;
        if (e.pending) pending = true;
      }
      if (pending) return null;
      const errors = passes.flatMap(p => p.prog.errors);
      const sig = passes.map(p => p.prog.source.length + ':' + p.key).join();
      if (v._reported !== sig) { v._reported = sig; v.onCompile && v.onCompile({ ok: !errors.length, errors }); }
      return errors.length ? null : passes;
    }

    /**
     * Synchronous compilation of every pass of a shader (admin editor).
     * @param {string} key
     * @param {{code:string, common?:string, buffers?:any[], channels?:unknown[]}} spec
     * @returns {{ok:boolean, errors:CompileError[]}}
     */
    compileSpec(key, spec) {
      if (!this.supported) return { ok: false, errors: [{ type: 'ERROR', line: 0, pass: 'image', message: 'WebGL not supported' }] };
      const v = { ...spec, key };
      const errors = [];
      for (const p of this._passes(v)) {
        let e = this.programs.get(p.key);
        if (!e || e.source !== p.built.src) e = this._start(p.key, p.built, p.name);
        if (e.pending) this._finish(e);
        errors.push(...e.errors);
      }
      return { ok: !errors.length, errors };
    }
    /** Back-compat: compiles an Image-only shader. */
    compile(key, code) { return this.compileSpec(key, { code }); }
    dispose(prefix) {
      for (const [k, e] of this.programs) if (k === prefix || k.startsWith(prefix + '|')) { this._free(e); this.programs.delete(k); }
    }

    /** Progressive precompilation; returns progress 0..1 */
    warmup() {
      if (!this.supported) return 1;
      let done = 0, total = 0;
      const budget = { n: this.compileBudget };
      for (const v of this.views) {
        if (!v.code || !v.enabled) continue;
        total++;
        if (this._resolve(v, budget) || v._reported) done++;
      }
      return total ? done / total : 1;
    }

    // -------------------------------------------------------------- textures
    _tex2D(w, h, data, gray = false, float = false) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (gray && !this.webgl1) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
      else if (gray) gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
      else if (float) gl.texImage2D(gl.TEXTURE_2D, 0, this.fmt.internal, w, h, 0, this.fmt.format, this.fmt.type, null);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    _texCube(N, faces) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
      faces.forEach((d, i) => gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, gl.RGBA, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, d));
      gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
      return t;
    }
    _tex3D(N, data, gray) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (gray) gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, N, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, data);
      else gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_3D);
      return t;
    }
    /**
     * Texture of a source (built-in, cube, volume or image URL). Loaded lazily.
     * @param {string} src
     * @param {boolean} vflip
     */
    _texture(src, vflip) {
      const id = src + (vflip ? '' : '|noflip');
      if (this.textures[id]) return this.textures[id];
      const gl = this.gl, kind = samplerKind(src);
      if (src.startsWith('tex:') || src.startsWith('cube:') || src.startsWith('vol:')) {
        const p = procTexture(src);
        if (!p || (kind !== '2D' && this.webgl1)) return (this.textures[id] = { tex: this.black['2D'], w: 1, h: 1, d: 1, kind: '2D', ready: true });
        let tex;
        if (kind === 'Cube') tex = this._texCube(p.w, p.faces);
        else if (kind === '3D') tex = this._tex3D(p.w, p.data, p.gray);
        else {
          tex = this._tex2D(p.w, p.h, p.data, p.gray);
          gl.generateMipmap(gl.TEXTURE_2D);
        }
        return (this.textures[id] = { tex, w: p.w, h: p.h, d: p.d || 1, kind, ready: true, mip: true, pot: true });
      }
      if (kind !== '2D') return { tex: this.black[kind], w: 1, h: 1, d: 1, kind, ready: false };
      // image URL
      const entry = { tex: this.black['2D'], w: 1, h: 1, d: 1, kind: '2D', ready: false, mip: false, pot: false };
      this.textures[id] = entry;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => {
        if (this.lost) return;
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, vflip);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        const w = img.naturalWidth, h = img.naturalHeight;
        entry.pot = !(w & (w - 1)) && !(h & (h - 1));
        if (!this.webgl1 || entry.pot) { gl.generateMipmap(gl.TEXTURE_2D); entry.mip = true; }
        Object.assign(entry, { tex: t, w, h, ready: true });
      };
      img.onerror = () => { Object.assign(entry, this._texture('tex:rgba256', true), { ready: true }); };
      img.src = src;
      return entry;
    }
    /**
     * Binds a channel to a texture unit, with the sampler state requested.
     * @returns {number[]} channel resolution [w, h, d]
     */
    _bindChannel(unit, raw, v, F) {
      const gl = this.gl, ch = normChannel(raw);
      let kind = samplerKind(ch.src), tex, w = 1, h = 1, d = 1, mip = true, pot = true, dynamic = false;
      const bm = ch.src.match(/^buf([A-D])$/);
      if (bm) {
        const b = v._bufs && v._bufs[bm[1]];
        if (b) { tex = b.tex[b.idx]; w = b.w; h = b.h; mip = !!b.mip; pot = !(w & (w - 1)) && !(h & (h - 1)); dynamic = true; }
      } else if (ch.src === 'keyboard') {
        tex = this.kbTex; w = 256; h = 3; mip = false; F.keyboard = true;
      } else if (ch.src === 'webcam' || ch.src === 'mic') {
        const m = this.media[ch.src];
        if (m && m.ready) { tex = m.tex; w = m.w; h = m.h; mip = false; pot = false; m.used = true; }
      } else if (ch.src !== 'none') {
        const t = this._texture(ch.src, ch.vflip);
        if (t.ready) { tex = t.tex; w = t.w; h = t.h; d = t.d; mip = !!t.mip; pot = t.pot !== false; kind = t.kind; }
      }
      if (!tex) { tex = this.black[kind] || this.black['2D']; mip = false; }
      const target = kind === 'Cube' ? gl.TEXTURE_CUBE_MAP : kind === '3D' ? gl.TEXTURE_3D : gl.TEXTURE_2D;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(target, tex);
      const filter = ch.filter === 'mipmap' && !mip ? 'linear' : ch.filter;
      const wrap = this.webgl1 && !pot ? 'clamp' : ch.wrap;
      const minF = filter === 'nearest' ? gl.NEAREST : filter === 'linear' ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR;
      const magF = filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
      const wr = wrap === 'clamp' ? gl.CLAMP_TO_EDGE : gl.REPEAT;
      if (this.webgl1) {
        gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, this.webgl1 && !pot && filter === 'mipmap' ? gl.LINEAR : minF);
        gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, magF);
        gl.texParameteri(target, gl.TEXTURE_WRAP_S, wr);
        gl.texParameteri(target, gl.TEXTURE_WRAP_T, wr);
      } else {
        const sk = filter + wrap;
        let s = this.samplers[sk];
        if (!s) {
          s = this.samplers[sk] = gl.createSampler();
          gl.samplerParameteri(s, gl.TEXTURE_MIN_FILTER, minF);
          gl.samplerParameteri(s, gl.TEXTURE_MAG_FILTER, magF);
          gl.samplerParameteri(s, gl.TEXTURE_WRAP_S, wr);
          gl.samplerParameteri(s, gl.TEXTURE_WRAP_T, wr);
          gl.samplerParameteri(s, gl.TEXTURE_WRAP_R, wr);
        }
        gl.bindSampler(unit, s);
      }
      if (dynamic && filter === 'mipmap' && bm) { const b = v._bufs[bm[1]]; if (!b.mip) b.wantMip = true; }
      return [w, h, d];
    }

    // -------------------------------------------------------------- render targets
    _target(w, h, float) {
      const gl = this.gl, tex = this._tex2D(w, h, null, false, float);
      if (!float) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex, fbo, w, h };
    }
    _freeTarget(t) { if (!t) return; this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fbo); }
    /** Ping-pong buffers of a view, (re)allocated when the size changes. */
    _buffer(v, name, w, h) {
      v._bufs = v._bufs || {};
      let b = v._bufs[name];
      if (b && b.w === w && b.h === h) return b;
      if (b) b.t.forEach(t => this._freeTarget(t));
      const t = [this._target(w, h, this.fmt.float), this._target(w, h, this.fmt.float)];
      b = v._bufs[name] = { t, tex: t.map(x => x.tex), idx: 0, w, h, mip: false, wantMip: false };
      return b;
    }
    _freeView(v) {
      if (v._bufs) Object.values(v._bufs).forEach(b => b.t.forEach(t => this._freeTarget(t)));
      v._bufs = null;
      this._freeTarget(v.cache); v.cache = null;
    }

    // -------------------------------------------------------------- views
    /**
     * Adds a view: { el, key, code, common, buffers, channels, params, interactive,
     * timeScale, clip, enabled, paused, priority:'high'|'low', offscreen:{w,h}, onCompile }
     */
    add(view) {
      const v = Object.assign({ channels: [], interactive: true, timeScale: 1, frame: 0, time: 0, mouse: [0, 0, 0, 0], hover: false, down: false, enabled: true, params: null, priority: 'low' }, view);
      if (v.interactive && v.el) this._bindMouse(v);
      this.views.add(v);
      return v;
    }
    remove(v) { if (!v) return; this.views.delete(v); if (v._unbind) v._unbind(); if (this.gl) this._freeView(v); }
    clear() { [...this.views].forEach(v => this.remove(v)); }

    _bindMouse(v) {
      const pos = e => { const r = v.el.getBoundingClientRect(), s = this._pxScale(); return [(e.clientX - r.left) * s, (r.bottom - e.clientY) * s]; };
      const inside = e => { const r = v.el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
      const move = e => {
        if (!inside(e)) { v.hover = false; return; }
        const [x, y] = pos(e); v.hover = true; v.mouse[0] = x; v.mouse[1] = y;
      };
      const down = e => { if (!inside(e)) return; const [x, y] = pos(e); v.down = true; v.mouse = [x, y, x, y]; };
      const up = () => { v.down = false; v.mouse[2] = -Math.abs(v.mouse[2]); v.mouse[3] = -Math.abs(v.mouse[3]); };
      window.addEventListener('pointermove', move, { passive: true });
      window.addEventListener('pointerdown', down, { passive: true });
      window.addEventListener('pointerup', up, { passive: true });
      v._unbind = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerdown', down);
        window.removeEventListener('pointerup', up);
      };
    }

    _pxScale() { return Math.min(window.devicePixelRatio || 1, this.opts.maxDpr) * this.opts.scale * [1, 0.75, 0.5][this.tier]; }

    resize() {
      const s = this._pxScale();
      const w = this.opts.fixed ? window.innerWidth : this.canvas.clientWidth;
      const h = this.opts.fixed ? window.innerHeight : this.canvas.clientHeight;
      const W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s));
      if (this.canvas.width !== W || this.canvas.height !== H) {
        this.canvas.width = W; this.canvas.height = H;
        if (this.opts.fixed) { this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px'; }
      }
      return s;
    }

    /** Adaptive resolution: drops a tier below 45 fps, climbs back above 57 fps. */
    _adapt(now) {
      if (!this.opts.adaptive || now < this._holdUntil || document.hidden) { this._lowSince = this._highSince = 0; return; }
      const fps = this.frameRate;
      if (fps < 45 && this.tier < 2) {
        this._highSince = 0;
        if (!this._lowSince) this._lowSince = now;
        else if (now - this._lowSince > 1500) { this.tier++; this._lowSince = 0; this._holdUntil = now + 1200; }
      } else if (fps > 57 && this.tier > 0) {
        this._lowSince = 0;
        if (!this._highSince) this._highSince = now;
        else if (now - this._highSince > 5000) { this.tier--; this._highSince = 0; this._holdUntil = now + 1200; }
      } else { this._lowSince = 0; this._highSince = 0; }
    }

    /** Draws one pass (program + uniforms + channels) into the bound framebuffer. */
    _draw(e, v, F, w, h, offX, offY, channels) {
      const gl = this.gl, U = e.u;
      gl.useProgram(e.program);
      gl.uniform3f(U.res, w, h, 1);
      gl.uniform1f(U.time, v.time + (v.timeOffset || 0));
      gl.uniform1f(U.dt, F.dt);
      gl.uniform1f(U.fr, this.frameRate);
      gl.uniform1i(U.frame, v.frame);
      gl.uniform4f(U.mouse, v.mouse[0], v.mouse[1], v.mouse[2], v.mouse[3]);
      gl.uniform4f(U.date, F.date[0], F.date[1], F.date[2], F.date[3]);
      gl.uniform1f(U.sr, 44100);
      gl.uniform2f(U.off, offX, offY);
      const chRes = [];
      for (let i = 0; i < 4; i++) { chRes.push(...this._bindChannel(i, channels[i], v, F)); gl.uniform1i(U.ch[i], i); }
      gl.uniform3fv(U.chRes, chRes);
      const t = v.time + (v.timeOffset || 0);
      gl.uniform1fv(U.chTime, [t, t, t, t]);
      if (v.params) {
        if (!e.ptype) {
          e.ptype = {};
          const n = gl.getProgramParameter(e.program, gl.ACTIVE_UNIFORMS);
          for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(e.program, i); if (a) e.ptype[a.name] = a.type; }
        }
        for (const [name, val] of Object.entries(v.params)) {
          let loc = e.params[name];
          if (loc === undefined) loc = e.params[name] = gl.getUniformLocation(e.program, name);
          if (!loc) continue;
          const ty = e.ptype[name], a = Array.isArray(val) ? val : [val, val, val, 1];
          if (ty === gl.INT) gl.uniform1i(loc, Math.round(a[0]));
          else if (ty === gl.FLOAT) gl.uniform1f(loc, a[0]);
          else if (ty === gl.FLOAT_VEC3) gl.uniform3f(loc, a[0], a[1], a[2]);
          else if (ty === gl.FLOAT_VEC4) gl.uniform4f(loc, a[0], a[1], a[2], a[3] ?? 1);
        }
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /** Renders the buffers then the image of a view into `dest` (framebuffer or null). */
    _renderPasses(v, F, passes, w, h, dest, x, y, scissor) {
      const gl = this.gl;
      if (v.frame === 0 && v._bufs) Object.values(v._bufs).forEach(b => b.t.forEach(t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }));
      for (const p of passes) {
        if (p.kind !== 'buffer') continue;
        const b = this._buffer(v, p.name.slice(3), w, h);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, b.t[1 - b.idx].fbo);
        gl.viewport(0, 0, w, h);
        this._draw(p.prog, v, F, w, h, 0, 0, p.channels);
        b.idx = 1 - b.idx;
        if (b.wantMip) { gl.bindTexture(gl.TEXTURE_2D, b.tex[b.idx]); gl.generateMipmap(gl.TEXTURE_2D); b.mip = true; }
      }
      const img = passes[passes.length - 1];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dest);
      gl.viewport(x, y, w, h);
      if (scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(scissor[0], scissor[1], scissor[2], scissor[3]); }
      else gl.disable(gl.SCISSOR_TEST);
      this._draw(img.prog, v, F, w, h, x, y, img.channels);
      v.frame++;
      if (v.down) v.mouse[3] = -Math.abs(v.mouse[3]);
    }

    _sceneTarget(w, h) {
      if (!this._scene || this._scene.w !== w || this._scene.h !== h) { this._freeTarget(this._scene); this._scene = this._target(w, h, false); }
      return this._scene;
    }

    render(now = performance.now()) {
      if (!this.supported || this.lost) return;
      if (this.opts.fpsCap && now - this.last < 1000 / this.opts.fpsCap - 2) return;
      const gl = this.gl;
      const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      if (this.paused) return;
      if (dt > 0) this.frameRate = this.frameRate * 0.95 + (1 / dt) * 0.05;
      this.frameNo++;
      this._adapt(now);
      const s = this.resize();
      const cw = this.canvas.width, ch = this.canvas.height;
      const cr = this.opts.fixed ? { left: 0, top: 0, bottom: window.innerHeight, right: window.innerWidth } : this.canvas.getBoundingClientRect();
      const d = new Date();
      const F = {
        dt, keyboard: false,
        date: [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000]
      };
      const post = this.opts.post && !this.webgl1;
      const screen = post ? this._sceneTarget(cw, ch).fbo : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, screen);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(...this.opts.clearColor);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this._updateMedia();

      const budget = { n: this.compileBudget };
      const throttle = !!this.opts.budget && (this._visible || 0) > this.opts.budget && !this.webgl1;
      let visible = 0;

      for (const v of this.views) {
        if (!v.enabled || !v.code) continue;
        let x = 0, y = 0, w, h, sc = null;
        if (v.offscreen) { w = v.offscreen.w; h = v.offscreen.h; }
        else {
          if (!v.el) continue;
          const r = v.el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) { v.onscreen = false; continue; }
          if (r.bottom < cr.top || r.top > cr.bottom || r.right < cr.left || r.left > cr.right) { v.onscreen = false; continue; }
          x = Math.round((r.left - cr.left) * s); y = Math.round((cr.bottom - r.bottom) * s);
          w = Math.round(r.width * s); h = Math.round(r.height * s);
          let sx = Math.max(0, x), sy = Math.max(0, y);
          let sw = Math.min(cw, x + w) - sx, sh = Math.min(ch, y + h) - sy;
          if (v.clip) {
            const c = v.clip.getBoundingClientRect();
            const cx = Math.round((c.left - cr.left) * s), cy = Math.round((cr.bottom - c.bottom) * s);
            const cx2 = Math.min(sx + sw, cx + Math.round(c.width * s)), cy2 = Math.min(sy + sh, cy + Math.round(c.height * s));
            sx = Math.max(sx, cx); sy = Math.max(sy, cy); sw = cx2 - sx; sh = cy2 - sy;
          }
          if (sw <= 0 || sh <= 0) { v.onscreen = false; continue; }
          v.onscreen = true; visible++;
          sc = [sx, sy, sw, sh];
        }
        const passes = this._resolve(v, budget);
        if (!passes) continue;
        if (!v.paused) v.time += dt * v.timeScale;

        const cached = !!v.offscreen || (throttle && v.priority !== 'high');
        if (!cached) {
          if (v.cache) { this._freeTarget(v.cache); v.cache = null; }
          this._renderPasses(v, F, passes, w, h, screen, x, y, sc);
          continue;
        }
        const fresh = !v.cache || v.cache.w !== w || v.cache.h !== h;
        if (fresh) { this._freeTarget(v.cache); v.cache = this._target(w, h, false); }
        if (fresh || v.offscreen || (this.frameNo + (v._phase ??= visible)) % 2 === 0) this._renderPasses(v, F, passes, w, h, v.cache.fbo, 0, 0, null);
        if (!v.offscreen && sc) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, v.cache.fbo);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, screen);
          gl.enable(gl.SCISSOR_TEST); gl.scissor(sc[0], sc[1], sc[2], sc[3]);
          gl.blitFramebuffer(0, 0, w, h, x, y, x + w, y + h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          gl.bindFramebuffer(gl.FRAMEBUFFER, screen);
        }
      }
      this._visible = visible;
      gl.bindFramebuffer(gl.FRAMEBUFFER, screen);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, cw, ch);
      if (this.after) this.after(gl, this);
      if (post) this._postPass(cw, ch, now);
      if (F.keyboard) {
        gl.bindTexture(gl.TEXTURE_2D, this.kbTex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 256, 3, gl.RGBA, gl.UNSIGNED_BYTE, KB);
        KB.fill(0, 256 * 4, 512 * 4); // "pressed" row lasts one frame
      }
    }

    _postPass(cw, ch, now) {
      const gl = this.gl;
      if (!this._post) {
        const p = this._link(VERT2, POST_FS, ['p']);
        this._post = { p, scene: gl.getUniformLocation(p, 'uScene'), res: gl.getUniformLocation(p, 'uRes'), time: gl.getUniformLocation(p, 'uTime'), vel: gl.getUniformLocation(p, 'uVel'), amt: gl.getUniformLocation(p, 'uAmount') };
      }
      const P = this._post;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this._scene.tex);
      gl.bindSampler(0, null);
      gl.uniform1i(P.scene, 0);
      gl.uniform2f(P.res, cw, ch);
      gl.uniform1f(P.time, (now - this.start) / 1000);
      gl.uniform1f(P.vel, this.velocity);
      gl.uniform1f(P.amt, typeof this.opts.post === 'number' ? this.opts.post : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    /**
     * Draws a textured quad (used by the 3D gallery from the `after` hook).
     * @param {WebGLTexture} tex
     * @param {number[][]} pts 4 clip-space corners [x,y,z,w] (bl, br, tl, tr)
     * @param {number} alpha
     * @param {number[]} [tint]
     */
    drawQuad(tex, pts, alpha = 1, tint = [1, 1, 1]) {
      const gl = this.gl;
      if (!gl || this.webgl1) return;
      if (!this._quad) {
        const p = this._link(QUAD_VS, QUAD_FS, ['aPos', 'aUv']);
        this._quad = { p, buf: gl.createBuffer(), tex: gl.getUniformLocation(p, 'uTex'), alpha: gl.getUniformLocation(p, 'uAlpha'), tint: gl.getUniformLocation(p, 'uTint') };
      }
      const Q = this._quad, uv = [[0, 0], [1, 0], [0, 1], [1, 1]];
      const data = new Float32Array(24);
      pts.forEach((p, i) => data.set([...p, ...uv[i]], i * 6));
      gl.useProgram(Q.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, Q.buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindSampler(0, null);
      gl.uniform1i(Q.tex, 0); gl.uniform1f(Q.alpha, alpha); gl.uniform3f(Q.tint, tint[0], tint[1], tint[2]);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND);
      gl.disableVertexAttribArray(1);
      this._bindTri();
    }

    // -------------------------------------------------------------- captures
    /**
     * Renders a shader offscreen and returns a 2D canvas (thumbnail, PNG export).
     * Buffers are simulated over `warm` frames so feedback effects settle.
     * @param {any} spec  shader object (code, common, buffers, channels, params)
     * @param {{width?:number, height?:number, time?:number, warm?:number}} [o]
     */
    capture(spec, o = {}) {
      if (!this.supported) return null;
      const gl = this.gl;
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      const w = Math.min(max, o.width || 1200), h = Math.min(max, o.height || 630);
      const warm = Math.max(0, o.warm ?? (spec.buffers && spec.buffers.length ? 90 : 1));
      const key = '__capture|' + (spec.id || spec.key || 'x');
      const r = this.compileSpec(key, spec);
      if (!r.ok) return null;
      const v = { ...spec, key, frame: 0, time: Math.max(0, (o.time ?? 2) - (warm - 1) / 60), mouse: [0, 0, 0, 0], params: spec.params || null, timeScale: 1 };
      const passes = this._passes(v);
      passes.forEach(p => { p.prog = this.programs.get(p.key); });
      const target = this._target(w, h, false);
      const d = new Date();
      const F = { dt: 1 / 60, keyboard: false, date: [d.getFullYear(), d.getMonth(), d.getDate(), 0] };
      for (let i = 0; i < warm; i++) { this._renderPasses(v, F, passes, w, h, target.fbo, 0, 0, null); v.time += 1 / 60; }
      const px = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this._freeView(v); this._freeTarget(target); this.dispose(key);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d'), img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      ctx.putImageData(img, 0, 0);
      return c;
    }
    /** Back-compat: whole canvas as a data URL. */
    snapshot(type = 'image/jpeg', q = 0.85) { return this.canvas.toDataURL(type, q); }

    /**
     * Renders the Sound pass (mainSound) into PCM samples.
     * @param {{sound:string, common?:string}} spec
     * @param {number} [seconds]
     * @returns {{left:Float32Array, right:Float32Array, sampleRate:number, errors?:CompileError[]}|null}
     */
    renderSound(spec, seconds = 20) {
      if (!this.supported || !spec.sound || !spec.sound.trim()) return null;
      const gl = this.gl, rate = 44100, N = 512;
      const built = this._source('sound', spec.sound, spec.common || '', []);
      const e = this._finish(this._start('__sound', built, 'sound'));
      if (!e.ok) { this.dispose('__sound'); return { left: new Float32Array(0), right: new Float32Array(0), sampleRate: rate, errors: e.errors }; }
      const total = Math.floor(seconds * rate), left = new Float32Array(total), right = new Float32Array(total);
      const t = this._target(N, N, false), px = new Uint8Array(N * N * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, N, N);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(e.program);
      gl.uniform1f(e.u.sr, rate);
      gl.uniform3f(e.u.res, N, N, 1);
      for (let off = 0; off < total; off += N * N) {
        gl.uniform1f(e.u.snd, off);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const n = Math.min(N * N, total - off);
        for (let i = 0; i < n; i++) {
          left[off + i] = (px[i * 4] + px[i * 4 + 1] * 256) / 65535 * 2 - 1;
          right[off + i] = (px[i * 4 + 2] + px[i * 4 + 3] * 256) / 65535 * 2 - 1;
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this._freeTarget(t); this.dispose('__sound');
      return { left, right, sampleRate: rate };
    }

    // -------------------------------------------------------------- webcam / microphone
    /**
     * Asks permission and starts an input ('webcam' or 'mic').
     * @param {'webcam'|'mic'} kind
     */
    async requestMedia(kind) {
      if (this.media[kind]) return true;
      const gl = this.gl;
      if (kind === 'webcam') {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
        const video = document.createElement('video');
        video.muted = true; video.playsInline = true; video.srcObject = stream;
        await video.play();
        this.media.webcam = { stream, video, tex: this._tex2D(1, 1, new Uint8Array(4)), w: 640, h: 480, ready: true };
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const ac = new AudioContext(), an = ac.createAnalyser();
        an.fftSize = 1024;
        ac.createMediaStreamSource(stream).connect(an);
        this.media.mic = { stream, ac, an, fft: new Uint8Array(512), wave: new Uint8Array(512), px: new Uint8Array(512 * 2 * 4), tex: this._tex2D(512, 2, new Uint8Array(512 * 2 * 4)), w: 512, h: 2, ready: true };
      }
      return true;
    }
    stopMedia() {
      for (const m of Object.values(this.media)) { m.stream.getTracks().forEach(t => t.stop()); if (m.ac) m.ac.close(); if (m.tex && this.gl) this.gl.deleteTexture(m.tex); }
      this.media = {};
    }
    _updateMedia() {
      const gl = this.gl, cam = this.media.webcam, mic = this.media.mic;
      if (cam && cam.used !== false && cam.video.readyState >= 2) {
        gl.bindTexture(gl.TEXTURE_2D, cam.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cam.video);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        cam.w = cam.video.videoWidth; cam.h = cam.video.videoHeight;
      }
      if (mic) {
        mic.an.getByteFrequencyData(mic.fft); mic.an.getByteTimeDomainData(mic.wave);
        for (let i = 0; i < 512; i++) { mic.px.fill(mic.fft[i], i * 4, i * 4 + 4); mic.px.fill(mic.wave[i], (512 + i) * 4, (512 + i) * 4 + 4); }
        gl.bindTexture(gl.TEXTURE_2D, mic.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 2, gl.RGBA, gl.UNSIGNED_BYTE, mic.px);
      }
    }
  }

  /** Inputs a shader needs (to ask permission only when necessary). */
  function inputsOf(s) {
    const all = [...(s.channels || []), ...((s.buffers || []).flatMap(b => b.channels || []))].map(c => normChannel(c).src);
    return { webcam: all.includes('webcam'), mic: all.includes('mic'), keyboard: all.includes('keyboard'), sound: !!(s.sound && s.sound.trim()) };
  }

  Object.assign(ShaderStage, { parseParams, parseErrors, normChannel, samplerKind, inputsOf, SOURCES, BUFFER_NAMES, procTexture });
  if (typeof module !== 'undefined' && module.exports) module.exports = ShaderStage;
  else global.ShaderStage = ShaderStage;
})(typeof window !== 'undefined' ? window : globalThis);
