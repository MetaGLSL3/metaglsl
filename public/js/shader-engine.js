// @ts-check
/* ==========================================================================
   ShaderStage — Shadertoy-compatible engine (WebGL2, WebGL1 fallback)

   One WebGL context draws any number of "views" (DOM elements) through
   viewport + scissor. Supported:
   - passes: Common, Buffer A-H (float ping-pong, feedback, several outputs,
     own resolution, static), Cube A (mainCubemap), Image, Sound
   - uniforms: iResolution, iTime, iTimeDelta, iFrame, iFrameRate, iMouse,
     iDate, iSampleRate, iChannel0-3, iChannelResolution, iChannelTime
   - channels: built-in procedural textures (2D, cube, 3D), images, videos,
     music (FFT), buffers, Cube A, keyboard, webcam, microphone (FFT) —
     with filter / wrap / vflip
   - custom uniforms declared with   // @slider min max default
                                      // @color #rrggbb
   - pause / reset / frame stepping, debug view of any pass, GPU timing,
     pass graph, capabilities and safety checks for weak devices
   - colour pipeline: float scene + blue-noise dither, per-view effects
     (exposure, bloom, tone mapping, 3D LUT, grain, aberration, vignette)
   - parallel compilation (KHR_parallel_shader_compile), program cache (LRU),
     render budget, adaptive resolution, tiled captures, offline recorder.
   ========================================================================== */
(function (global) {
  'use strict';

  /** @typedef {{src:string, filter:'nearest'|'linear'|'mipmap', wrap:'clamp'|'repeat', vflip:boolean}} Channel */
  /** @typedef {{type:string, line:number, pass:string, message:string}} CompileError */
  /** @typedef {{name:string, type:string, kind:'slider'|'color', min:number, max:number, step:number, def:number|number[]}} Param */

  const BUFFER_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const BUF_RE = /^buf([A-H])(?:\.([1-3]))?$/;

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
    { id: 'tex:bluenoise', label: 'Blue noise 64', group: 'Textures' },
    { id: 'cube:sky', label: 'Sky (cubemap)', group: 'Cubemaps' },
    { id: 'cube:studio', label: 'Studio (cubemap)', group: 'Cubemaps' },
    { id: 'vol:gray32', label: 'Gray noise 3D', group: 'Volumes' },
    { id: 'vol:rgba32', label: 'RGBA noise 3D', group: 'Volumes' },
    ...BUFFER_NAMES.map(n => ({ id: 'buf' + n, label: 'Buffer ' + n, group: 'Buffers' })),
    { id: 'cubeA', label: 'Cube A', group: 'Buffers' },
    { id: 'keyboard', label: 'Keyboard', group: 'Inputs' },
    { id: 'webcam', label: 'Webcam', group: 'Inputs' },
    { id: 'mic', label: 'Microphone (FFT)', group: 'Inputs' }
  ];

  // 64×64 blue noise (void-and-cluster ranks), used for dithering and grain
  const BLUE_NOISE_B64 = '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';
  let blueNoiseBytes = null;
  function blueNoise() {
    if (blueNoiseBytes) return blueNoiseBytes;
    const bin = typeof atob === 'function' ? atob(BLUE_NOISE_B64) : Buffer.from(BLUE_NOISE_B64, 'base64').toString('binary');
    blueNoiseBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) blueNoiseBytes[i] = bin.charCodeAt(i);
    return blueNoiseBytes;
  }

  /** @param {string} src */
  const isStream = src => src.startsWith('video:') || src.startsWith('music:');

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
    const isBuf = BUF_RE.test(src) || src === 'cubeA', isKb = src === 'keyboard';
    const isMedia = src === 'webcam' || src === 'mic' || isStream(src);
    const filter = o.filter || (isKb || src === 'tex:bayer' || src === 'tex:bluenoise' ? 'nearest' : isBuf || isMedia ? 'linear' : 'mipmap');
    const wrap = o.wrap || (isBuf || isKb || isMedia ? 'clamp' : 'repeat');
    const vflip = typeof o.vflip === 'boolean' ? o.vflip : true;
    return { src, filter, wrap, vflip };
  }
  /** @param {string} src @returns {'2D'|'Cube'|'3D'} */
  const samplerKind = src => src.startsWith('cube:') || src === 'cubeA' ? 'Cube' : src.startsWith('vol:') ? '3D' : '2D';

  /**
   * Number of colour outputs of a buffer: `mainImage(out vec4 a, out vec4 b, in vec2 p)` → 2.
   * @param {string} code
   */
  function outputsOf(code) {
    const m = String(code || '').match(/void\s+mainImage\s*\(([^)]*)\)/);
    if (!m) return 1;
    return Math.max(1, Math.min(4, (m[1].match(/\bout\s+vec4\b/g) || []).length));
  }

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

  /**
   * Pass graph of a shader: nodes, links (who reads whom) and warnings
   * (buffer never read, empty input, missing buffer).
   * @param {any} s
   */
  function passGraph(s) {
    const nodes = [], edges = [], warnings = [];
    const common = String(s.common || '');
    const passes = [];
    for (const n of BUFFER_NAMES) {
      const b = (s.buffers || []).find(x => x && x.name === n && x.code && x.code.trim());
      if (b) passes.push({ id: 'buf' + n, label: 'Buffer ' + n, kind: 'buffer', code: b.code, channels: b.channels || [], outputs: outputsOf(b.code), scale: b.scale || 1, size: b.size || null, static: !!b.static });
    }
    if (s.cubeA && s.cubeA.code && s.cubeA.code.trim()) passes.push({ id: 'cubeA', label: 'Cube A', kind: 'cube', code: s.cubeA.code, channels: s.cubeA.channels || [] });
    passes.push({ id: 'image', label: 'Image', kind: 'image', code: s.code || '', channels: s.channels || [] });
    const ids = new Set(passes.map(p => p.id));
    const inputs = new Map();
    for (const p of passes) {
      nodes.push({ id: p.id, label: p.label, kind: p.kind, outputs: p.outputs || 1, scale: p.scale, size: p.size, static: p.static });
      const text = common + '\n' + p.code;
      for (let i = 0; i < 4; i++) {
        const ch = normChannel(p.channels[i]);
        const used = new RegExp('\\biChannel' + i + '\\b').test(text);
        if (ch.src === 'none') { if (used) warnings.push({ type: 'empty', pass: p.id, channel: i, message: `${p.label}: iChannel${i} is used but empty` }); continue; }
        const bm = ch.src.match(BUF_RE);
        const from = bm ? 'buf' + bm[1] : ch.src;
        if ((bm || ch.src === 'cubeA') && !ids.has(from)) warnings.push({ type: 'missing', pass: p.id, channel: i, message: `${p.label}: iChannel${i} reads ${from}, which has no code` });
        if (!bm && ch.src !== 'cubeA' && !inputs.has(from)) inputs.set(from, { id: from, label: (SOURCES.find(x => x.id === from) || { label: from.replace(/^(video|music):.*\//, '$1: ') }).label, kind: 'input' });
        edges.push({ from, to: p.id, channel: i, output: bm && bm[2] ? +bm[2] : 0, unused: !used });
      }
    }
    for (const p of passes) {
      if (p.kind === 'image') continue;
      if (!edges.some(e => e.from === p.id && e.to !== p.id)) warnings.push({ type: 'unused', pass: p.id, message: `${p.label} is never read by another pass` });
    }
    if (s.sound && String(s.sound).trim()) nodes.push({ id: 'sound', label: 'Sound', kind: 'sound' });
    return { nodes: [...inputs.values(), ...nodes], edges, warnings };
  }

  /**
   * Parses an Adobe/Resolve `.cube` 3D LUT.
   * @param {string} text
   * @returns {{size:number, data:Float32Array}|null}
   */
  function parseCube(text) {
    let size = 0, min = [0, 0, 0], max = [1, 1, 1];
    const vals = [];
    for (const raw of String(text || '').split(/\r?\n/)) {
      const l = raw.trim();
      if (!l || l[0] === '#') continue;
      const m = l.match(/^LUT_3D_SIZE\s+(\d+)/i);
      if (m) { size = +m[1]; continue; }
      if (/^DOMAIN_MIN/i.test(l)) { min = l.split(/\s+/).slice(1).map(Number); continue; }
      if (/^DOMAIN_MAX/i.test(l)) { max = l.split(/\s+/).slice(1).map(Number); continue; }
      if (/^[A-Z_]/i.test(l)) continue; // TITLE, LUT_1D_SIZE…
      const n = l.split(/\s+/).map(Number);
      if (n.length >= 3 && n.every(Number.isFinite)) vals.push(n[0], n[1], n[2]);
    }
    if (size < 2 || size > 128 || vals.length !== size * size * size * 3) return null;
    const data = new Float32Array(size * size * size * 4);
    for (let i = 0, j = 0; i < vals.length; i += 3, j += 4) {
      for (let k = 0; k < 3; k++) data[j + k] = (vals[i + k] - min[k]) / ((max[k] - min[k]) || 1);
      data[j + 3] = 1;
    }
    return { size, data };
  }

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
layout(location = 0) out vec4 _stFragColor;
#define texture2D texture
#define textureCube texture
#define HW_PERFORMANCE 1
`;
  }
  /** @param {'image'|'buffer'|'sound'|'cube'} kind @param {boolean} gl1 @param {string} code @param {number} [outputs] */
  function footer(kind, gl1, code, outputs = 1) {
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
    if (kind === 'cube') {
      return `
uniform int _stFace;
void main(){
  vec4 _c = vec4(0.0, 0.0, 0.0, 1.0);
  vec2 _p = gl_FragCoord.xy, _u = _p / iResolution.xy * 2.0 - 1.0;
  vec3 _d;
  if (_stFace == 0) _d = vec3(1.0, -_u.y, -_u.x);
  else if (_stFace == 1) _d = vec3(-1.0, -_u.y, _u.x);
  else if (_stFace == 2) _d = vec3(_u.x, 1.0, _u.y);
  else if (_stFace == 3) _d = vec3(_u.x, -1.0, -_u.y);
  else if (_stFace == 4) _d = vec3(_u.x, -_u.y, 1.0);
  else _d = vec3(-_u.x, -_u.y, -1.0);
  mainCubemap(_c, _p, vec3(0.0), normalize(_d));
  ${out} = _c;
}`;
    }
    if (kind === 'buffer' && outputs > 1 && !gl1) {
      const k = [...Array(outputs).keys()];
      return `
${k.slice(1).map(i => `layout(location = ${i}) out vec4 _stFragColor${i};`).join('\n')}
void main(){
  ${k.map(i => `vec4 _c${i} = vec4(0.0, 0.0, 0.0, 1.0);`).join(' ')}
  mainImage(${k.map(i => '_c' + i).join(', ')}, gl_FragCoord.xy - _stOffset);
  _stFragColor = _c0; ${k.slice(1).map(i => `_stFragColor${i} = _c${i};`).join(' ')}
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

  // Shared GLSL helpers of the colour pipeline
  const COLOR_GLSL = `
vec3 toLinear(vec3 c){ c = max(c, 0.0); return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c){ c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
vec3 agx(vec3 c){
  const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                      0.0784335999999992, 0.878468636469772, 0.0784336,
                      0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 mi = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                       -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                       -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  c = m * c;
  c = clamp(log2(max(c, 1e-10)), -12.47393, 4.026069);
  c = (c + 12.47393) / 16.49999;
  vec3 c2 = c * c, c4 = c2 * c2;
  c = 15.5 * c4 * c2 - 40.14 * c4 * c + 31.96 * c4 - 6.868 * c2 * c + 0.4298 * c2 + 0.1191 * c - 0.00232;
  return clamp(toLinear(mi * c), 0.0, 1.0);
}
uniform sampler2D uBN; uniform vec2 uBNOff;
float bn(vec2 p){ return texture(uBN, (floor(p) + uBNOff) / 64.0).r; }
vec3 dither(vec3 c, vec2 p){ float a = bn(p), b = bn(p + vec2(17.0, 29.0)); return c + (a + b - 1.0) / 255.0; }
`;

  // Global post-process (whole page): scroll distortion, motion aberration, dither
  const POST_FS = `#version 300 es
precision highp float;
uniform sampler2D uScene; uniform vec2 uRes; uniform float uTime, uVel, uAmount, uDither;
out vec4 o;
${COLOR_GLSL}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float v = clamp(uVel, -60.0, 60.0) / 60.0 * uAmount;
  uv.y += v * 0.035 * smoothstep(0.0, 1.0, abs(uv.x - 0.5) * 2.0) * sign(uv.y - 0.5) * (1.0 - uv.y) * uv.y * 4.0;
  uv.x += sin(uv.y * 9.0 + uTime * 1.7) * v * 0.006;
  vec2 d = uv - 0.5;
  float ca = abs(v) * 0.012;
  vec3 c = ca > 0.0 ? vec3(texture(uScene, uv + d * ca).r, texture(uScene, uv).g, texture(uScene, uv - d * ca).b) : texture(uScene, uv).rgb;
  c = clamp(c, 0.0, 1.0);
  if (uDither > 0.0) c = dither(c, gl_FragCoord.xy);
  o = vec4(c, 1.0);
}`;

  // Per-view effects: decode → exposure → bloom → tone map → encode → LUT → grade → grain → vignette → dither
  const FX_FS = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D uImg, uBloom; uniform sampler3D uLut;
uniform vec2 uRes, uOff, uMargin, uTile, uFull;
uniform float uExposure, uBloomAmt, uGrain, uCA, uVignette, uLutAmt, uLutSize, uSat, uContrast, uDither;
uniform int uTonemap, uHasBloom, uHasLut;
out vec4 o;
${COLOR_GLSL}
void main(){
  vec2 px = gl_FragCoord.xy - uOff;
  vec2 src = uRes + 2.0 * uMargin;
  vec2 uv = (px + uMargin) / src;
  vec2 g = (px + uTile) / uFull, d = g - 0.5;
  vec3 c;
  if (uCA > 0.0) { vec2 off = d * uCA * uFull / src; c = vec3(texture(uImg, uv + off).r, texture(uImg, uv).g, texture(uImg, uv - off).b); }
  else c = texture(uImg, uv).rgb;
  vec3 lin = toLinear(c) * exp2(uExposure);
  if (uHasBloom == 1) lin += texture(uBloom, g).rgb * uBloomAmt;
  if (uTonemap == 1) lin = aces(lin); else if (uTonemap == 2) lin = agx(lin);
  vec3 s = toSrgb(clamp(lin, 0.0, 1.0));
  if (uHasLut == 1) s = mix(s, texture(uLut, s * (uLutSize - 1.0) / uLutSize + 0.5 / uLutSize).rgb, uLutAmt);
  float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
  s = mix(vec3(l), s, uSat);
  s = (s - 0.5) * uContrast + 0.5;
  s += (bn(gl_FragCoord.xy + uTile + vec2(31.0, 7.0)) - 0.5) * uGrain * (1.0 - l * 0.6);
  s *= 1.0 - dot(d, d) * uVignette;
  s = clamp(s, 0.0, 1.0);
  if (uDither > 0.0) s = dither(s, gl_FragCoord.xy + uTile);
  o = vec4(s, 1.0);
}`;
  // Dual-filter (Kawase) bloom
  const BLOOM_DOWN_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uThreshold; uniform int uPrefilter;
in vec2 vUv; out vec4 o;
${COLOR_GLSL.replace(/uniform sampler2D uBN[^\n]*\n[^\n]*\n[^\n]*\n/, '')}
vec3 pre(vec3 c){ if (uPrefilter == 0) return c; c = toLinear(c); float b = max(c.r, max(c.g, c.b)); float k = max(b - uThreshold, 0.0); k = k * k / (k + 0.25 + 1e-4); return c * k / max(b, 1e-4); }
void main(){
  vec2 h = uTexel * 0.5;
  vec3 s = pre(texture(uSrc, vUv).rgb) * 4.0;
  s += pre(texture(uSrc, vUv - h).rgb) + pre(texture(uSrc, vUv + h).rgb);
  s += pre(texture(uSrc, vUv + vec2(h.x, -h.y)).rgb) + pre(texture(uSrc, vUv - vec2(h.x, -h.y)).rgb);
  o = vec4(s / 8.0, 1.0);
}`;
  const BLOOM_UP_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uTexel;
in vec2 vUv; out vec4 o;
void main(){
  vec2 h = uTexel * 0.5;
  vec3 s = texture(uSrc, vUv + vec2(-h.x * 2.0, 0.0)).rgb + texture(uSrc, vUv + vec2(h.x * 2.0, 0.0)).rgb;
  s += texture(uSrc, vUv + vec2(0.0, -h.y * 2.0)).rgb + texture(uSrc, vUv + vec2(0.0, h.y * 2.0)).rgb;
  s += (texture(uSrc, vUv + vec2(-h.x, h.y)).rgb + texture(uSrc, vUv + h).rgb + texture(uSrc, vUv - h).rgb + texture(uSrc, vUv + vec2(h.x, -h.y)).rgb) * 2.0;
  o = vec4(s / 12.0, 1.0);
}`;
  const UV_VS = '#version 300 es\nin vec2 p; out vec2 vUv;\nvoid main(){ vUv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }';
  // Debug view of a pass: channel isolation and value remapping
  const DEBUG_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform highp samplerCube uCube; uniform int uMode, uChan; uniform vec2 uRange, uRes, uOff;
out vec4 o;
void main(){
  vec2 uv = (gl_FragCoord.xy - uOff) / uRes;
  vec4 v;
  if (uMode == 1) { float ph = (uv.x - 0.5) * 6.2831853, th = (uv.y - 0.5) * 3.1415926; v = texture(uCube, vec3(cos(th) * sin(ph), sin(th), cos(th) * cos(ph))); }
  else v = texture(uTex, uv);
  bool bad = any(isnan(v)) || any(isinf(v));
  v = (v - uRange.x) / max(uRange.y - uRange.x, 1e-6);
  vec3 c = uChan == 0 ? v.rgb : vec3(uChan == 1 ? v.r : uChan == 2 ? v.g : uChan == 3 ? v.b : v.a);
  if (bad) c = vec3(1.0, 0.0, 1.0);
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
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

  /** Default effect settings (no visible change: only the dither is on). */
  const FX_DEFAULTS = { exposure: 0, bloom: 0, bloomThreshold: 0.8, bloomRadius: 0.6, tonemap: 'none', grain: 0, ca: 0, vignette: 0, lut: '', lutAmount: 1, saturation: 1, contrast: 1, dither: true };
  /**
   * Merges global effects with a shader's own (shader.fx.none → no effect at all).
   * @param {any} globalFx @param {any} shaderFx
   */
  function mergeFx(globalFx, shaderFx) {
    if (shaderFx && shaderFx.none) return null;
    const o = Object.assign({}, FX_DEFAULTS, globalFx || {}, shaderFx || {});
    for (const k of Object.keys(FX_DEFAULTS)) if (typeof FX_DEFAULTS[k] === 'number') { const v = Number(o[k]); o[k] = Number.isFinite(v) ? v : FX_DEFAULTS[k]; }
    return o;
  }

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
      case 'tex:bluenoise': return { w: 64, h: 64, gray: true, data: blueNoise().slice() };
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
     *          adaptive?:boolean, budget?:number, fpsCap?:number, post?:boolean|number, dither?:boolean,
     *          webgl1?:boolean, pixelBudget?:number, cubeSize?:number, freezeTime?:number|null}} [opts]
     */
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.opts = Object.assign({ scale: 1, maxDpr: 1.5, clearColor: [0.04, 0.04, 0.045, 1], fixed: false, adaptive: false, budget: 0, fpsCap: 0, post: false, dither: true, pixelBudget: 0, cubeSize: 1024, freezeTime: null }, opts);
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
      this.streams = {};
      this.music = false;
      this.frameRate = 60; this.tier = 0; this.velocity = 0; this.paused = false;
      this.caps = { webgl2: false, floatBuffers: false, float32: false, mrt: 1, cubeA: false, timer: false, maxTexture: 0 };
      /** @type {Function[]} */
      this._onFrame = [];
      // without WebGL every method stays callable and does nothing: pages show still images instead
      if (!gl) { this.supported = false; return; }
      this.supported = true;
      this.gl = gl;
      this.maxPrograms = 96;
      this.start = performance.now();
      this.last = this.start;
      this.frameNo = 0;
      this._lowSince = 0; this._highSince = 0; this._holdUntil = 0; this._minTier = 0;
      /** @type {null | ((gl:any, api:ShaderStage) => void)} */
      this.after = null;
      this._setup();
      bindKeyboard();
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => {
        this.lost = false; this.programs.clear();
        for (const v of this.views) { v._bufs = null; v._cube = null; v.cache = null; v._hdr = null; v._bloom = null; v._dbg = null; }
        for (const m of Object.values(this.streams)) m.tex = null;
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
      this.hfmt = null;
      if (!this.webgl1) {
        const cbf = gl.getExtension('EXT_color_buffer_float');
        const lin = gl.getExtension('OES_texture_float_linear');
        const half = cbf || gl.getExtension('EXT_color_buffer_half_float');
        if (cbf && lin) this.fmt = { internal: gl.RGBA32F, format: gl.RGBA, type: gl.FLOAT, float: true };
        else if (half) this.fmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, float: true };
        if (half) this.hfmt = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, float: true };
        this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      } else {
        const hf = gl.getExtension('OES_texture_half_float');
        gl.getExtension('OES_texture_half_float_linear');
        if (hf && gl.getExtension('EXT_color_buffer_half_float')) this.fmt = { internal: gl.RGBA, format: gl.RGBA, type: hf.HALF_FLOAT_OES, float: true };
        this.timer = null;
      }
      this.caps = {
        webgl2: !this.webgl1, floatBuffers: this.fmt.float, float32: this.fmt.internal === gl.RGBA32F,
        mrt: this.webgl1 ? 1 : Math.min(4, gl.getParameter(gl.MAX_DRAW_BUFFERS) || 1), cubeA: !this.webgl1,
        timer: !!this.timer, maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE)
      };
      this._queries = [];
      this.vs = this._shader(gl.VERTEX_SHADER, this.webgl1 ? VERT1 : VERT2).shader;
      this.tri = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.tri);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      this._bindTri();
      this.textures = {};
      this.samplers = {};
      this.luts = {};
      this.black = {
        '2D': this._tex2D(1, 1, new Uint8Array([0, 0, 0, 255])),
        Cube: this.webgl1 ? null : this._texCube(1, [0, 1, 2, 3, 4, 5].map(() => new Uint8Array([0, 0, 0, 255]))),
        '3D': this.webgl1 ? null : this._tex3D(1, new Uint8Array([0, 0, 0, 255]), false)
      };
      this.kbTex = this._tex2D(256, 3, KB);
      this.bnTex = this._tex2D(64, 64, blueNoise(), true);
      gl.bindTexture(gl.TEXTURE_2D, this.bnTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      this._post = null; this._quad = null; this._scene = null; this._fx = null; this._dbgProg = null; this._bloomP = null;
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
    /** Links an internal program and caches its uniform locations. */
    _internal(fs, names, vs = VERT2) {
      const gl = this.gl, p = this._link(vs, fs, ['p']), u = { p };
      for (const n of names) u[n] = gl.getUniformLocation(p, n);
      return u;
    }

    /**
     * Builds the GLSL source of one pass.
     * @param {'image'|'buffer'|'sound'|'cube'} kind
     * @param {string} code
     * @param {string} common
     * @param {unknown[]} channels
     * @param {number} [outputs]
     */
    _source(kind, code, common, channels, outputs = 1) {
      const kinds = [0, 1, 2, 3].map(i => samplerKind(normChannel(channels && channels[i]).src));
      const head = header(kinds, this.webgl1);
      const com = common && common.trim() ? cleanCode(common) + '\n' : '';
      const body = cleanCode(code);
      let unsupported = '';
      if (this.webgl1 && kind === 'cube') unsupported = 'Cube A needs WebGL2';
      else if (this.webgl1 && outputs > 1) unsupported = 'Several outputs (MRT) need WebGL2';
      else if (outputs > this.caps.mrt) unsupported = `This device supports ${this.caps.mrt} output(s) per pass`;
      return { src: head + com + body + footer(kind, this.webgl1, body, outputs), headerLines: countLines(head), commonLines: countLines(com), unsupported };
    }

    /** Starts compiling a program (non-blocking with KHR_parallel_shader_compile). */
    _start(key, built, pass) {
      const gl = this.gl, old = this.programs.get(key);
      if (old) this._free(old);
      const meta = { headerLines: built.headerLines, commonLines: built.commonLines, pass };
      if (built.unsupported) {
        const entry = { key, source: built.src, meta, fs: null, program: null, pending: false, ok: false, errors: [{ type: 'ERROR', line: 0, pass, message: built.unsupported }], used: this.frameNo };
        this.programs.set(key, entry);
        return entry;
      }
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, built.src);
      gl.compileShader(fs);
      const program = gl.createProgram();
      gl.attachShader(program, this.vs);
      gl.attachShader(program, fs);
      gl.bindAttribLocation(program, 0, 'p');
      gl.linkProgram(program);
      const entry = { key, source: built.src, meta, fs, program, pending: true, ok: false, errors: [], used: this.frameNo };
      this.programs.set(key, entry);
      this._evict();
      return entry;
    }
    /** Completes a program (blocks if the driver has not finished). */
    _finish(e) {
      const gl = this.gl;
      if (!e.pending) return e;
      e.pending = false;
      if (!gl.getShaderParameter(e.fs, gl.COMPILE_STATUS)) {
        e.errors = parseErrors(gl.getShaderInfoLog(e.fs), e.meta);
        if (!e.errors.length) e.errors = [{ type: 'ERROR', line: 0, pass: e.meta.pass, message: 'Compilation failed' }];
        gl.deleteProgram(e.program); e.program = null;
      } else if (!gl.getProgramParameter(e.program, gl.LINK_STATUS)) {
        e.errors = parseErrors(gl.getProgramInfoLog(e.program), e.meta);
        if (!e.errors.length) e.errors = [{ type: 'ERROR', line: 0, pass: e.meta.pass, message: 'Link failed' }];
        gl.deleteProgram(e.program); e.program = null;
      } else {
        const p = e.program, u = n => gl.getUniformLocation(p, n);
        e.ok = true;
        e.u = {
          res: u('iResolution'), time: u('iTime'), dt: u('iTimeDelta'), fr: u('iFrameRate'), frame: u('iFrame'),
          mouse: u('iMouse'), date: u('iDate'), sr: u('iSampleRate'), off: u('_stOffset'), snd: u('_stSoundOffset'), face: u('_stFace'),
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
    _free(e) { const gl = this.gl; if (e.program) gl.deleteProgram(e.program); if (e.fs) gl.deleteShader(e.fs); e.program = null; e.fs = null; }
    /** LRU: keeps at most maxPrograms programs, never one used in the last frames. */
    _evict() {
      if (this.programs.size <= this.maxPrograms) return;
      const list = [...this.programs.values()].filter(e => this.frameNo - e.used > 2).sort((a, b) => a.used - b.used);
      while (this.programs.size > this.maxPrograms && list.length) { const e = list.shift(); this._free(e); this.programs.delete(e.key); }
    }

    /** Pass list of a spec (view or shader object): buffers in order, Cube A, then image. */
    _passes(v) {
      const c = v._passCache;
      if (c && c.code === v.code && c.common === v.common && c.buffers === v.buffers && c.channels === v.channels && c.cubeA === v.cubeA && c.key === v.key) return c.list;
      const list = [];
      const bufs = Array.isArray(v.buffers) ? v.buffers : [];
      for (const n of BUFFER_NAMES) {
        const b = bufs.find(x => x && x.name === n && x.code && x.code.trim());
        if (!b) continue;
        const outputs = outputsOf(b.code);
        const size = Array.isArray(b.size) && b.size[0] > 0 && b.size[1] > 0 ? [Math.min(4096, b.size[0] | 0), Math.min(4096, b.size[1] | 0)] : null;
        list.push({
          name: 'buf' + n, kind: 'buffer', key: `${v.key}|buf${n}`, channels: b.channels || [], outputs,
          scale: Math.min(1, Math.max(0.125, +b.scale || 1)), size, static: !!b.static,
          built: this._source('buffer', b.code, v.common || '', b.channels || [], outputs)
        });
      }
      if (v.cubeA && v.cubeA.code && v.cubeA.code.trim()) {
        list.push({ name: 'cubeA', kind: 'cube', key: `${v.key}|cubeA`, channels: v.cubeA.channels || [], size: Math.min(2048, Math.max(16, +v.cubeA.size || this.opts.cubeSize || 1024)), built: this._source('cube', v.cubeA.code, v.common || '', v.cubeA.channels || []) });
      }
      list.push({ name: 'image', kind: 'image', key: `${v.key}|image`, channels: v.channels || [], built: this._source('image', v.code, v.common || '', v.channels || []) });
      v._passCache = { code: v.code, common: v.common, buffers: v.buffers, channels: v.channels, cubeA: v.cubeA, key: v.key, list };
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
      if (v._reported !== sig) {
        v._reported = sig;
        v.failed = errors.length > 0;
        v.onCompile && v.onCompile({ ok: !errors.length, errors });
        if (!errors.length && passes.some(p => p.kind === 'buffer') && !this.fmt.float) this._degrade(v, 'no-float');
      }
      return errors.length ? null : passes;
    }
    _degrade(v, reason) {
      if (v.degraded) return;
      v.degraded = reason;
      v.onDegraded && v.onDegraded(reason);
    }

    /**
     * Synchronous compilation of every pass of a shader (admin editor).
     * @param {string} key
     * @param {{code:string, common?:string, buffers?:any[], channels?:unknown[], cubeA?:any}} spec
     * @returns {{ok:boolean, errors:CompileError[]}}
     */
    compileSpec(key, spec) {
      if (!this.supported) return { ok: false, errors: [{ type: 'ERROR', line: 0, pass: 'image', message: 'WebGL not supported' }] };
      const v = { ...spec, key };
      const errors = [];
      for (const p of this._passes(v)) {
        let e = this.programs.get(p.key);
        if (!e || e.source !== p.built.src) e = this._start(p.key, p.built, p.name);
        this._finish(e);
        errors.push(...e.errors);
      }
      return { ok: !errors.length, errors };
    }
    /** Back-compat: compiles an Image-only shader. */
    compile(key, code) { return this.compileSpec(key, { code }); }
    /**
     * Starts compiling a shader in the background (next / previous shader),
     * so that showing it later is instant.
     * @param {any} spec  view options with a key
     */
    prepare(spec) {
      if (!this.supported || !spec || !spec.code) return;
      const v = { ...spec };
      for (const p of this._passes(v)) {
        const e = this.programs.get(p.key);
        if (!e || e.source !== p.built.src) this._start(p.key, p.built, p.name);
        else e.used = this.frameNo;
      }
    }
    /** @param {any} spec @returns {boolean} true when every pass is compiled */
    isReady(spec) {
      if (!this.supported) return false;
      return this._passes({ ...spec }).every(p => { const e = this.programs.get(p.key); return e && e.source === p.built.src && !this._poll(e).pending; });
    }
    dispose(prefix) {
      for (const [k, e] of this.programs) if (k === prefix || k.startsWith(prefix + '|')) { this._free(e); this.programs.delete(k); }
    }

    /**
     * Progressive precompilation. Returns progress 0..1, measured in passes
     * (programs) compiled by the driver; details in `compileStats`.
     */
    warmup() {
      if (!this.supported) return 1;
      let done = 0, total = 0, failed = 0;
      const budget = { n: this.compileBudget };
      for (const v of this.views) {
        if (!v.code || !v.enabled) continue;
        this._resolve(v, budget);
        for (const p of this._passes(v)) {
          total++;
          const e = this.programs.get(p.key);
          if (e && e.source === p.built.src && !e.pending) { done++; if (!e.ok) failed++; }
        }
      }
      this.compileStats = { done, total, failed };
      return total ? done / total : 1;
    }

    // -------------------------------------------------------------- textures
    _tex2D(w, h, data, gray = false, float = false) {
      const gl = this.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      if (gray && !this.webgl1) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
      else if (gray) gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, w, h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
      else if (float) { const f = float === true ? this.fmt : float; gl.texImage2D(gl.TEXTURE_2D, 0, f.internal, w, h, 0, f.format, f.type, null); }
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
     * Video or music channel (`video:/uploads/x.mp4`, `music:/uploads/x.mp3`).
     * Videos play muted and loop; music is analysed (512×2 FFT + waveform, like
     * Shadertoy) and is only heard once `setMusic(true)` is called.
     * @param {string} src @param {boolean} vflip
     */
    _stream(src, vflip) {
      const id = src + (vflip ? '' : '|noflip');
      let m = this.streams[id];
      if (m && m.tex) return m;
      const url = src.slice(src.indexOf(':') + 1);
      if (!m) {
        if (src.startsWith('video:')) {
          const el = document.createElement('video');
          el.muted = true; el.loop = true; el.playsInline = true; el.crossOrigin = 'anonymous'; el.preload = 'auto';
          el.setAttribute('playsinline', '');
          el.src = url;
          m = { kind: 'video', el, vflip, w: 1, h: 1, ready: false, lastT: -1, used: 0 };
          el.addEventListener('loadeddata', () => { m.ready = true; m.w = el.videoWidth || 1; m.h = el.videoHeight || 1; });
          el.play().catch(() => { });
        } else {
          const el = new Audio();
          el.loop = true; el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.src = url;
          m = { kind: 'music', el, w: 512, h: 2, ready: true, used: 0, ac: null, an: null, fft: new Uint8Array(512), wave: new Uint8Array(512).fill(128), px: new Uint8Array(512 * 2 * 4) };
          for (let i = 0; i < 512; i++) m.px.fill(128, (512 + i) * 4, (512 + i) * 4 + 4);
          if (this.music) this._playMusic(m).catch(() => { });
        }
        this.streams[id] = m;
      }
      m.tex = m.kind === 'video' ? this._tex2D(1, 1, new Uint8Array([0, 0, 0, 255])) : this._tex2D(512, 2, m.px);
      return m;
    }
    async _playMusic(m) {
      if (!m.ac) {
        const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
        m.ac = new AC();
        m.an = m.ac.createAnalyser(); m.an.fftSize = 1024;
        m.ac.createMediaElementSource(m.el).connect(m.an);
        m.an.connect(m.ac.destination);
      }
      if (m.ac.state === 'suspended') await m.ac.resume();
      await m.el.play();
    }
    /**
     * Plays or pauses the music channels of the current shaders (needs a user gesture).
     * @param {boolean} on
     */
    async setMusic(on) {
      this.music = !!on;
      const all = Object.values(this.streams).filter(m => m.kind === 'music');
      for (const m of all) { if (on) await this._playMusic(m); else m.el.pause(); }
      return all.length;
    }
    /** Back to the start of the videos and music (with the shader's time). */
    rewindStreams() { for (const m of Object.values(this.streams)) { try { m.el.currentTime = 0; } catch { } } }

    /**
     * Binds a channel to a texture unit, with the sampler state requested.
     * @returns {number[]} channel resolution and time [w, h, d, t]
     */
    _bindChannel(unit, raw, v, F) {
      const gl = this.gl, ch = normChannel(raw);
      let kind = samplerKind(ch.src), tex, w = 1, h = 1, d = 1, mip = true, pot = true, dynamic = null;
      let time = v.time + (v.timeOffset || 0);
      const bm = ch.src.match(BUF_RE);
      if (bm) {
        const b = v._bufs && v._bufs[bm[1]];
        const k = bm[2] ? +bm[2] : 0;
        if (b && b.t[b.idx].texs[k]) { tex = b.t[b.idx].texs[k]; w = b.w; h = b.h; mip = !!b.mip; pot = !(w & (w - 1)) && !(h & (h - 1)); dynamic = b; }
      } else if (ch.src === 'cubeA') {
        const c = v._cube;
        if (c) { tex = c.t[c.idx].tex; w = h = c.size; mip = !!c.mip; dynamic = c; }
      } else if (ch.src === 'keyboard') {
        tex = this.kbTex; w = 256; h = 3; mip = false; F.keyboard = true;
      } else if (ch.src === 'webcam' || ch.src === 'mic') {
        const m = this.media[ch.src];
        if (m && m.ready) { tex = m.tex; w = m.w; h = m.h; mip = false; pot = false; m.used = true; }
      } else if (isStream(ch.src)) {
        const m = this._stream(ch.src, ch.vflip);
        m.used = this.frameNo;
        if (m.ready) { tex = m.tex; w = m.w; h = m.h; mip = false; pot = false; time = m.el.currentTime || 0; }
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
        gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, !pot && filter === 'mipmap' ? gl.LINEAR : minF);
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
      // the reader wants mipmaps: from now on they are regenerated after each write
      if (dynamic && ch.filter === 'mipmap') dynamic.wantMip = true;
      return [w, h, d, time];
    }

    // -------------------------------------------------------------- render targets
    /**
     * Framebuffer with `n` colour attachments.
     * @param {number} w @param {number} h @param {any} fmt  null → RGBA8, true → buffer format, or a format object
     * @param {number} [n]
     */
    _target(w, h, fmt, n = 1) {
      const gl = this.gl, texs = [];
      const f = fmt === true ? this.fmt : fmt;
      for (let k = 0; k < n; k++) {
        const tex = this._tex2D(w, h, null, false, f || false);
        if (!f) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        texs.push(tex);
      }
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      texs.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0));
      if (n > 1) gl.drawBuffers(texs.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      return { tex: texs[0], texs, fbo, w, h, float: !!f };
    }
    _freeTarget(t) {
      if (!t) return;
      const gl = this.gl;
      (t.texs || [t.tex]).forEach(x => gl.deleteTexture(x));
      (t.fbos || [t.fbo]).forEach(x => x && gl.deleteFramebuffer(x));
    }
    /** Cube map render target (6 framebuffers, one per face). */
    _cubeTarget(size) {
      const gl = this.gl, tex = gl.createTexture(), f = this.fmt;
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tex);
      for (let i = 0; i < 6; i++) gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, f.internal, size, size, 0, f.format, f.type, null);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const fbos = [];
      for (let i = 0; i < 6; i++) {
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, tex, 0);
        gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        fbos.push(fbo);
      }
      return { tex, texs: [tex], fbos, fbo: null, w: size, h: size };
    }
    /**
     * Ping-pong buffers of a view, (re)allocated when the size changes. On a
     * resize the content is copied into the new buffers (like Shadertoy).
     */
    _buffer(v, name, w, h, n = 1) {
      v._bufs = v._bufs || {};
      let b = v._bufs[name];
      if (b && b.w === w && b.h === h && b.n === n) return b;
      const gl = this.gl;
      const t = [this._target(w, h, this.fmt.float ? true : null, n), this._target(w, h, this.fmt.float ? true : null, n)];
      if (b && !this.webgl1) {
        // keep the current content (bottom-left aligned, as Shadertoy does)
        const src = b.t[b.idx], cw = Math.min(w, b.w), chh = Math.min(h, b.h);
        gl.disable(gl.SCISSOR_TEST);
        for (let k = 0; k < Math.min(n, b.n); k++) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fbo);
          gl.readBuffer(gl.COLOR_ATTACHMENT0 + k);
          for (const dst of t) {
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst.fbo);
            gl.drawBuffers([...Array(n).keys()].map(i => i === k ? gl.COLOR_ATTACHMENT0 + k : gl.NONE));
            gl.blitFramebuffer(0, 0, cw, chh, 0, 0, cw, chh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            gl.drawBuffers([...Array(n).keys()].map(i => gl.COLOR_ATTACHMENT0 + i));
          }
        }
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      if (b) b.t.forEach(x => this._freeTarget(x));
      const keep = b ? { wantMip: b.wantMip, done: b.done && !this.webgl1 } : { wantMip: false, done: false };
      b = v._bufs[name] = { t, idx: 0, w, h, n, mip: false, ...keep };
      return b;
    }
    _cube(v, size) {
      let c = v._cube;
      if (c && c.size === size) return c;
      if (c) c.t.forEach(x => this._freeTarget(x));
      c = v._cube = { t: [this._cubeTarget(size), this._cubeTarget(size)], idx: 0, size, mip: false, wantMip: false };
      return c;
    }
    /** Reuses a target of the right size and format, or allocates a new one. */
    _ensure(t, w, h, fmt) {
      if (t && t.w === w && t.h === h && t.float === !!fmt) return t;
      this._freeTarget(t);
      return this._target(w, h, fmt);
    }
    _freeView(v) {
      if (v._bufs) Object.values(v._bufs).forEach(b => b.t.forEach(t => this._freeTarget(t)));
      if (v._cube) v._cube.t.forEach(t => this._freeTarget(t));
      (v._bloom || []).forEach(t => this._freeTarget(t));
      [v.cache, v._hdr, v._dbg, v._stats].forEach(t => this._freeTarget(t));
      v._bufs = null; v._cube = null; v._bloom = null; v.cache = null; v._hdr = null; v._dbg = null; v._stats = null;
    }

    // -------------------------------------------------------------- views
    /**
     * Adds a view: { el, key, code, common, buffers, cubeA, channels, params, interactive,
     * timeScale, clip, enabled, paused, priority:'high'|'low', offscreen:{w,h}, fx, debug,
     * profile, guard, mouseLerp, onCompile, onFirstFrame, onDegraded }
     */
    add(view) {
      const v = Object.assign({ channels: [], interactive: true, timeScale: 1, frame: 0, time: 0, mouse: [0, 0, 0, 0], hover: false, down: false, enabled: true, params: null, priority: 'low', fx: null, debug: null, timings: {} }, view);
      if (v.interactive && v.el) this._bindMouse(v);
      this.views.add(v);
      return v;
    }
    remove(v) { if (!v) return; this.views.delete(v); if (v._unbind) v._unbind(); if (this.gl) this._freeView(v); }
    clear() { [...this.views].forEach(v => this.remove(v)); }
    /** Restarts a view: time and iFrame back to 0, buffers cleared. */
    reset(v) { if (!v) return; v.time = 0; v.frame = 0; v._drawn = false; this.rewindStreams(); }
    /** Advances a paused view by `n` frames of 1/60 s. */
    step(v, n = 1) { if (!v) return; v.paused = true; v._step = (v._step || 0) + n; }

    _bindMouse(v) {
      const pos = e => { const r = v.el.getBoundingClientRect(), s = this._pxScale(); return [(e.clientX - r.left) * s, (r.bottom - e.clientY) * s]; };
      const inside = e => { const r = v.el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
      const move = e => {
        if (!inside(e)) { v.hover = false; return; }
        const [x, y] = pos(e); v.hover = true;
        if (v.mouseLerp) v._mt = [x, y];
        else { v.mouse[0] = x; v.mouse[1] = y; }
      };
      const down = e => { if (!inside(e)) return; const [x, y] = pos(e); v.down = true; v.mouse = [x, y, x, y]; v._mt = null; };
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

    /**
     * Adaptive resolution: drops a tier below 45 fps, climbs back above 57 fps.
     * The cost of every pass also counts: when the pixels to compute per frame
     * (all buffers, Cube A faces and images) exceed the budget, the tier never
     * climbs back below what the budget allows.
     */
    _adapt(now) {
      if (!this.opts.adaptive || document.hidden) { this._lowSince = this._highSince = 0; return; }
      if (this.tier < this._minTier) { this.tier = this._minTier; this._holdUntil = now + 1200; }
      if (now < this._holdUntil) { this._lowSince = this._highSince = 0; return; }
      const fps = this.frameRate;
      if (fps < 45 && this.tier < 2) {
        this._highSince = 0;
        if (!this._lowSince) this._lowSince = now;
        else if (now - this._lowSince > 1500) { this.tier++; this._lowSince = 0; this._holdUntil = now + 1200; }
      } else if (fps > 57 && this.tier > this._minTier) {
        this._lowSince = 0;
        if (!this._highSince) this._highSince = now;
        else if (now - this._highSince > 5000) { this.tier--; this._highSince = 0; this._holdUntil = now + 1200; }
      } else { this._lowSince = 0; this._highSince = 0; }
    }
    /** Pixels a view computes per frame at full resolution (all its passes). */
    _cost(passes, w, h, scale) {
      const k = 1 / (scale * scale);
      let px = 0;
      for (const p of passes) {
        if (p.kind === 'buffer') px += p.size ? p.size[0] * p.size[1] : w * h * p.scale * p.scale * k;
        else if (p.kind === 'cube') px += 6 * p.size * p.size;
        else px += w * h * k;
      }
      return px;
    }

    /** Draws one pass (program + uniforms + channels) into the bound framebuffer. */
    _draw(e, v, F, w, h, offX, offY, channels) {
      const gl = this.gl, U = e.u;
      const t = v.time + (v.timeOffset || 0);
      gl.useProgram(e.program);
      gl.uniform3f(U.res, w, h, 1);
      gl.uniform1f(U.time, t);
      gl.uniform1f(U.dt, F.dt);
      gl.uniform1f(U.fr, this.frameRate);
      gl.uniform1i(U.frame, v.frame);
      gl.uniform4f(U.mouse, v.mouse[0], v.mouse[1], v.mouse[2], v.mouse[3]);
      gl.uniform4f(U.date, F.date[0], F.date[1], F.date[2], F.date[3]);
      gl.uniform1f(U.sr, 44100);
      gl.uniform2f(U.off, offX, offY);
      if (U.face) gl.uniform1i(U.face, F.face | 0);
      const chRes = [], chTime = [];
      for (let i = 0; i < 4; i++) { const r = this._bindChannel(i, channels[i], v, F); chRes.push(r[0], r[1], r[2]); chTime.push(r[3]); gl.uniform1i(U.ch[i], i); }
      gl.uniform3fv(U.chRes, chRes);
      gl.uniform1fv(U.chTime, chTime);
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
    /** GPU time of a pass (EXT_disjoint_timer_query_webgl2), for views with `profile`. */
    _timed(v, name, fn) {
      const gl = this.gl, ext = this.timer;
      if (!ext || !v.profile || this._qBusy) return fn();
      const q = gl.createQuery();
      this._qBusy = true;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      try { fn(); } finally { gl.endQuery(ext.TIME_ELAPSED_EXT); this._qBusy = false; }
      this._queries.push({ q, v, name });
    }
    _pollQueries() {
      const gl = this.gl, ext = this.timer;
      if (!ext || !this._queries.length) return;
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      this._queries = this._queries.filter(({ q, v, name }) => {
        if (!disjoint && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return true;
        if (!disjoint) {
          const ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6, old = v.timings[name];
          v.timings[name] = old == null ? ms : old * 0.85 + ms * 0.15;
        }
        gl.deleteQuery(q);
        return false;
      });
    }

    /** Runs the buffer and Cube A passes of a view (one simulation step). */
    _runBuffers(v, F, passes, w, h) {
      const gl = this.gl;
      if (v.frame === 0) {
        gl.disable(gl.SCISSOR_TEST);
        if (v._bufs) Object.values(v._bufs).forEach(b => { b.done = false; b.t.forEach(t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }); });
        if (v._cube) v._cube.t.forEach(t => t.fbos.forEach(f => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }));
      }
      for (const p of passes) {
        if (p.kind === 'buffer') {
          const bw = p.size ? p.size[0] : Math.max(1, Math.round(w * p.scale)), bh = p.size ? p.size[1] : Math.max(1, Math.round(h * p.scale));
          const b = this._buffer(v, p.name.slice(3), bw, bh, p.outputs);
          if (p.static && b.done) continue;
          gl.disable(gl.SCISSOR_TEST);
          gl.bindFramebuffer(gl.FRAMEBUFFER, b.t[1 - b.idx].fbo);
          gl.viewport(0, 0, bw, bh);
          this._timed(v, p.name, () => this._draw(p.prog, v, F, bw, bh, 0, 0, p.channels));
          b.idx = 1 - b.idx; b.done = true;
          if (b.wantMip) { b.t[b.idx].texs.forEach(t => { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }); b.mip = true; }
        } else if (p.kind === 'cube') {
          const c = this._cube(v, p.size), dst = c.t[1 - c.idx];
          gl.disable(gl.SCISSOR_TEST);
          gl.viewport(0, 0, p.size, p.size);
          this._timed(v, 'cubeA', () => {
            for (let f = 0; f < 6; f++) { F.face = f; gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbos[f]); this._draw(p.prog, v, F, p.size, p.size, 0, 0, p.channels); }
          });
          F.face = 0;
          c.idx = 1 - c.idx;
          if (c.wantMip) { gl.bindTexture(gl.TEXTURE_CUBE_MAP, c.t[c.idx].tex); gl.generateMipmap(gl.TEXTURE_CUBE_MAP); c.mip = true; }
        }
      }
    }

    /**
     * Renders a view into `dest` (framebuffer or null): buffers, Cube A, then
     * the image — directly, through the effects, or as a debug view.
     */
    _renderPasses(v, F, passes, w, h, dest, x, y, scissor) {
      const gl = this.gl;
      // paused, or frozen time once the buffers have run 60 frames (still image for visual tests)
      const frozen = (v.paused && !v._step && v.frame > 0 && v._drawn) || (this.opts.freezeTime != null && v.frame >= 60 && v._drawn);
      if (!frozen) this._runBuffers(v, F, passes, w, h);
      const img = passes[passes.length - 1];
      const fx = v.fx && !this.webgl1 && this.hfmt ? v.fx : null;
      const dbg = v.debug && v.debug.pass && !this.webgl1 ? v.debug : null;
      const bindDest = () => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dest);
        gl.viewport(x, y, w, h);
        if (scissor) { gl.enable(gl.SCISSOR_TEST); gl.scissor(scissor[0], scissor[1], scissor[2], scissor[3]); }
        else gl.disable(gl.SCISSOR_TEST);
      };
      if (dbg && dbg.pass !== 'image') {
        bindDest();
        this._debugDraw(v, dbg, x, y, w, h);
      } else if (fx || dbg) {
        v._hdr = this._ensure(v._hdr, w, h, this.hfmt);
        gl.disable(gl.SCISSOR_TEST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, v._hdr.fbo);
        gl.viewport(0, 0, w, h);
        this._timed(v, 'image', () => this._draw(img.prog, v, F, w, h, 0, 0, img.channels));
        if (dbg) { bindDest(); this._debugDraw(v, dbg, x, y, w, h, v._hdr); }
        else {
          const bloom = fx.bloom > 0 ? this._bloom(v, v._hdr, fx) : null;
          bindDest();
          this._composite(v._hdr.tex, bloom, fx, { x, y, w, h, margin: 0, tile: [0, 0], full: [w, h], dither: !this._postOn });
        }
      } else {
        bindDest();
        this._timed(v, 'image', () => this._draw(img.prog, v, F, w, h, x, y, img.channels));
      }
      if (v.guard && v.frame === 45 && !v.degraded) this._check(v, dest, scissor || [x, y, w, h]);
      if (!frozen) { v.frame++; if (v._step) v._step--; }
      if (v.down) v.mouse[3] = -Math.abs(v.mouse[3]);
      if (!v._drawn) { v._drawn = true; v.onFirstFrame && v.onFirstFrame(); }
    }
    _sceneFloat(dest) { return !!(dest && this._scene && dest === this._scene.fbo && this._scene.float); }

    /** Safety check (10.9): an image that is uniform or has invalid values is treated as a failed render. */
    _check(v, dest, r) {
      const gl = this.gl, n = 8;
      const cx = Math.round(r[0] + r[2] / 2 - n / 2), cy = Math.round(r[1] + r[3] / 2 - n / 2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dest);
      const isF = this._sceneFloat(dest) || (dest && v.cache && dest === v.cache.fbo && v.cache.float);
      const px = isF ? new Float32Array(n * n * 4) : new Uint8Array(n * n * 4);
      try { gl.readPixels(cx, cy, n, n, gl.RGBA, isF ? gl.FLOAT : gl.UNSIGNED_BYTE, px); } catch { return; }
      if (gl.getError() !== gl.NO_ERROR) return;
      let bad = false, same = true;
      for (let i = 0; i < px.length; i++) { if (!Number.isFinite(px[i])) bad = true; if (i % 4 !== 3 && px[i] !== px[i % 4]) same = false; }
      const black = same && px[0] === 0 && px[1] === 0 && px[2] === 0;
      if (bad || black) this._degrade(v, bad ? 'invalid' : 'blank');
    }

    // -------------------------------------------------------------- effects (9.1 – 9.5)
    /** Loads a .cube LUT as a 3D texture (cached by URL). */
    _lut(url) {
      if (!url || this.webgl1) return null;
      let L = this.luts[url];
      if (L) return L.ready ? L : null;
      L = this.luts[url] = { ready: false, tex: null, size: 0 };
      fetch(url).then(r => r.ok ? r.text() : '').then(txt => {
        const c = parseCube(txt);
        if (!c || this.lost) return;
        const gl = this.gl, t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_3D, t);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, c.size, c.size, c.size, 0, gl.RGBA, gl.FLOAT, c.data);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R].forEach(k => gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE));
        Object.assign(L, { ready: true, tex: t, size: c.size });
      }).catch(() => { });
      return null;
    }
    /** Dual-filter bloom of an HDR target; returns the bloom texture (half resolution). */
    _bloom(v, src, fx) {
      const gl = this.gl;
      if (!this._bloomP) {
        this._bloomP = {
          down: this._internal(BLOOM_DOWN_FS, ['uSrc', 'uTexel', 'uThreshold', 'uPrefilter'], UV_VS),
          up: this._internal(BLOOM_UP_FS, ['uSrc', 'uTexel'], UV_VS)
        };
      }
      const levels = Math.round(3 + Math.min(1, Math.max(0, fx.bloomRadius)) * 3);
      const chain = v._bloom = v._bloom || [];
      let w = src.w, h = src.h;
      for (let i = 0; i < levels; i++) {
        w = Math.max(1, w >> 1); h = Math.max(1, h >> 1);
        chain[i] = this._ensure(chain[i], w, h, this.hfmt);
      }
      while (chain.length > levels) this._freeTarget(chain.pop());
      const B = this._bloomP;
      gl.disable(gl.SCISSOR_TEST);
      gl.activeTexture(gl.TEXTURE0); gl.bindSampler(0, null);
      gl.useProgram(B.down.p);
      gl.uniform1i(B.down.uSrc, 0);
      gl.uniform1f(B.down.uThreshold, fx.bloomThreshold);
      let prev = src;
      for (let i = 0; i < levels; i++) {
        const t = chain[i];
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h);
        gl.bindTexture(gl.TEXTURE_2D, prev.tex);
        gl.uniform2f(B.down.uTexel, 1 / prev.w, 1 / prev.h);
        gl.uniform1i(B.down.uPrefilter, i === 0 ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        prev = t;
      }
      gl.useProgram(B.up.p);
      gl.uniform1i(B.up.uSrc, 0);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = levels - 1; i > 0; i--) {
        const s = chain[i], t = chain[i - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo); gl.viewport(0, 0, t.w, t.h);
        gl.bindTexture(gl.TEXTURE_2D, s.tex);
        gl.uniform2f(B.up.uTexel, 1 / s.w, 1 / s.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.disable(gl.BLEND);
      return chain[0].tex;
    }
    _bindBN(P, unit) {
      const gl = this.gl;
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.bnTex); gl.bindSampler(unit, null);
      gl.uniform1i(P.uBN, unit);
      // golden-ratio offsets: the pattern changes every frame (temporal dither)
      const k = this.opts.freezeTime != null ? 0 : this.frameNo % 64; // frozen time: a still image (9.10)
      gl.uniform2f(P.uBNOff, Math.floor((k * 0.61803398875 % 1) * 64), Math.floor((k * 0.7548776662 % 1) * 64));
    }
    /**
     * Final effect pass of a view into the bound framebuffer.
     * @param {any} tex HDR image @param {any} bloom @param {any} fx
     * @param {{x:number,y:number,w:number,h:number,margin:number,tile:number[],full:number[],dither:boolean}} o
     */
    _composite(tex, bloom, fx, o) {
      const gl = this.gl;
      if (!this._fx) this._fx = this._internal(FX_FS, ['uImg', 'uBloom', 'uLut', 'uBN', 'uBNOff', 'uRes', 'uOff', 'uMargin', 'uTile', 'uFull', 'uExposure', 'uBloomAmt', 'uGrain', 'uCA', 'uVignette', 'uLutAmt', 'uLutSize', 'uSat', 'uContrast', 'uDither', 'uTonemap', 'uHasBloom', 'uHasLut']);
      const P = this._fx, lut = this._lut(fx.lut);
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindSampler(0, null); gl.uniform1i(P.uImg, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, bloom || this.black['2D']); gl.bindSampler(1, null); gl.uniform1i(P.uBloom, 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_3D, lut ? lut.tex : this.black['3D']); gl.bindSampler(2, null); gl.uniform1i(P.uLut, 2);
      this._bindBN(P, 3);
      gl.uniform2f(P.uRes, o.w, o.h); gl.uniform2f(P.uOff, o.x, o.y); gl.uniform2f(P.uMargin, o.margin, o.margin);
      gl.uniform2f(P.uTile, o.tile[0], o.tile[1]); gl.uniform2f(P.uFull, o.full[0], o.full[1]);
      gl.uniform1f(P.uExposure, fx.exposure); gl.uniform1f(P.uBloomAmt, bloom ? fx.bloom : 0);
      gl.uniform1f(P.uGrain, fx.grain); gl.uniform1f(P.uCA, fx.ca * 0.01); gl.uniform1f(P.uVignette, fx.vignette);
      gl.uniform1f(P.uLutAmt, fx.lutAmount); gl.uniform1f(P.uLutSize, lut ? lut.size : 2);
      gl.uniform1f(P.uSat, fx.saturation); gl.uniform1f(P.uContrast, fx.contrast);
      gl.uniform1f(P.uDither, o.dither && fx.dither !== false ? 1 : 0);
      gl.uniform1i(P.uTonemap, fx.tonemap === 'aces' ? 1 : fx.tonemap === 'agx' ? 2 : 0);
      gl.uniform1i(P.uHasBloom, bloom ? 1 : 0); gl.uniform1i(P.uHasLut, lut ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // -------------------------------------------------------------- debug view (10.6)
    /** Texture shown by the debug view: { tex, cube, fbo, k }. */
    _debugSource(v, pass, hdr) {
      if (pass === 'image') return hdr ? { tex: hdr.tex, fbo: hdr.fbo, k: 0, w: hdr.w, h: hdr.h } : null;
      if (pass === 'cubeA') { const c = v._cube; return c ? { cube: c.t[c.idx].tex, fbo: c.t[c.idx].fbos[4], k: 0, w: c.size, h: c.size } : null; }
      const m = String(pass).match(BUF_RE);
      const b = m && v._bufs && v._bufs[m[1]];
      if (!b) return null;
      const k = m[2] ? +m[2] : 0, t = b.t[b.idx];
      return t.texs[k] ? { tex: t.texs[k], fbo: t.fbo, k, w: b.w, h: b.h } : null;
    }
    _debugDraw(v, dbg, x, y, w, h, hdr) {
      const gl = this.gl;
      if (!this._dbgProg) this._dbgProg = this._internal(DEBUG_FS, ['uTex', 'uCube', 'uMode', 'uChan', 'uRange', 'uRes', 'uOff']);
      const src = this._debugSource(v, dbg.pass, hdr);
      const P = this._dbgProg;
      let range = Array.isArray(dbg.range) ? dbg.range : [0, 1];
      if (dbg.range === 'auto' && src) {
        if (!v._statsAt || this.frameNo - v._statsAt > 15 || v._statsPass !== dbg.pass) this._stats(v, src, dbg);
        if (v.debugStats) range = v.debugStats.range;
      }
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src && src.tex ? src.tex : this.black['2D']); gl.bindSampler(0, null); gl.uniform1i(P.uTex, 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_CUBE_MAP, src && src.cube ? src.cube : this.black.Cube); gl.bindSampler(1, null); gl.uniform1i(P.uCube, 1);
      gl.uniform1i(P.uMode, src && src.cube ? 1 : 0);
      gl.uniform1i(P.uChan, { rgba: 0, r: 1, g: 2, b: 3, a: 4 }[dbg.channel || 'rgba'] || 0);
      gl.uniform2f(P.uRange, range[0], range[1]);
      gl.uniform2f(P.uRes, w, h); gl.uniform2f(P.uOff, x, y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    /** Min / max of a pass (64×64 sample) for the automatic range of the debug view. */
    _stats(v, src, dbg) {
      const gl = this.gl, n = 64;
      v._statsAt = this.frameNo; v._statsPass = dbg.pass;
      if (!this.fmt.float || !src.fbo) { v.debugStats = { min: [0, 0, 0, 0], max: [1, 1, 1, 1], range: [0, 1], bad: false }; return; }
      v._stats = this._ensure(v._stats, n, n, true);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src.fbo);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + src.k);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, v._stats.fbo);
      gl.blitFramebuffer(0, 0, src.w, src.h, 0, 0, n, n, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, v._stats.fbo);
      const px = new Float32Array(n * n * 4);
      gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, px);
      if (gl.getError() !== gl.NO_ERROR) { v.debugStats = { min: [0, 0, 0, 0], max: [1, 1, 1, 1], range: [0, 1], bad: false }; return; }
      const min = [Infinity, Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity, -Infinity];
      let bad = false;
      for (let i = 0; i < px.length; i++) {
        const c = i & 3, val = px[i];
        if (!Number.isFinite(val)) { bad = true; continue; }
        if (val < min[c]) min[c] = val;
        if (val > max[c]) max[c] = val;
      }
      const sel = { r: [0], g: [1], b: [2], a: [3] }[dbg.channel] || [0, 1, 2];
      let lo = Math.min(...sel.map(c => min[c])), hi = Math.max(...sel.map(c => max[c]));
      if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
      if (hi - lo < 1e-6) hi = lo + 1;
      v.debugStats = { min, max, range: [lo, hi], bad };
    }

    _sceneTarget(w, h) {
      const fmt = this.hfmt && (this.opts.post || this.opts.dither) ? this.hfmt : null;
      this._scene = this._ensure(this._scene, w, h, fmt);
      return this._scene;
    }

    /**
     * Calls `fn(canvas)` right after the next frame is drawn, while the canvas
     * still holds it (snapshots for page transitions).
     * @param {(c:HTMLCanvasElement)=>void} fn
     */
    nextFrame(fn) { this._onFrame.push(fn); }

    render(now = performance.now()) {
      if (!this.supported || this.lost) return;
      if (this.opts.fpsCap && now - this.last < 1000 / this.opts.fpsCap - 2) return;
      const gl = this.gl;
      const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      if (this.paused) return;
      if (dt > 0) this.frameRate = this.frameRate * 0.95 + (1 / dt) * 0.05;
      this.frameNo++;
      this._pollQueries();
      this._adapt(now);
      const s = this.resize();
      const cw = this.canvas.width, ch = this.canvas.height;
      const cr = this.opts.fixed ? { left: 0, top: 0, bottom: window.innerHeight, right: window.innerWidth } : this.canvas.getBoundingClientRect();
      const d = new Date();
      const F = {
        dt, keyboard: false, face: 0,
        date: [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000]
      };
      // float scene: the shaders are not rounded to 8 bits before the final dither
      const post = !this.webgl1 && !!this.hfmt && (!!this.opts.post || !!this.opts.dither);
      this._postOn = post;
      const screen = post ? this._sceneTarget(cw, ch).fbo : null;
      gl.bindFramebuffer(gl.FRAMEBUFFER, screen);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(...this.opts.clearColor);
      gl.clear(gl.COLOR_BUFFER_BIT);
      this._updateMedia();

      const budget = { n: this.compileBudget };
      const throttle = !!this.opts.budget && (this._visible || 0) > this.opts.budget && !this.webgl1;
      const cacheFmt = post ? this.hfmt : null;
      let visible = 0, cost = 0;
      const freeze = this.opts.freezeTime;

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
        if (!v.offscreen) cost += this._cost(passes, w, h, s);
        if (freeze != null) v.time = freeze;
        else if (!v.paused) v.time += dt * v.timeScale;
        else if (v._step) v.time += 1 / 60;
        if (v.mouseLerp && v._mt && !v.down) { v.mouse[0] += (v._mt[0] - v.mouse[0]) * v.mouseLerp; v.mouse[1] += (v._mt[1] - v.mouse[1]) * v.mouseLerp; }

        const cached = !!v.offscreen || (throttle && v.priority !== 'high' && !v.fx);
        if (!cached) {
          if (v.cache) { this._freeTarget(v.cache); v.cache = null; }
          this._renderPasses(v, F, passes, w, h, screen, x, y, sc);
          continue;
        }
        const fresh = !v.cache || v.cache.w !== w || v.cache.h !== h || v.cache.float !== !!cacheFmt;
        if (fresh) { this._freeTarget(v.cache); v.cache = this._target(w, h, cacheFmt); }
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
      this.cost = cost;
      if (this.opts.pixelBudget > 0) {
        const r = cost / this.opts.pixelBudget;
        this._minTier = r > 1 / 0.5625 ? 2 : r > 1 ? 1 : 0;
      }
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
      if (this._onFrame.length) { const list = this._onFrame; this._onFrame = []; list.forEach(f => { try { f(this.canvas); } catch (e) { console.error(e); } }); }
    }

    _postPass(cw, ch, now) {
      const gl = this.gl;
      if (!this._post) this._post = this._internal(POST_FS, ['uScene', 'uRes', 'uTime', 'uVel', 'uAmount', 'uDither', 'uBN', 'uBNOff']);
      const P = this._post;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, cw, ch);
      gl.disable(gl.SCISSOR_TEST);
      gl.useProgram(P.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this._scene.tex);
      gl.bindSampler(0, null);
      gl.uniform1i(P.uScene, 0);
      this._bindBN(P, 1);
      gl.uniform2f(P.uRes, cw, ch);
      gl.uniform1f(P.uTime, (now - this.start) / 1000);
      gl.uniform1f(P.uVel, this.velocity);
      gl.uniform1f(P.uAmount, this.opts.post ? (typeof this.opts.post === 'number' ? this.opts.post : 1) : 0);
      gl.uniform1f(P.uDither, this.opts.dither && this._scene.float ? 1 : 0);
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

    // -------------------------------------------------------------- captures (9.9)
    /** Offscreen render session shared by `capture` and `recorder`. */
    _session(spec, o) {
      const gl = this.gl;
      const max = this.caps.maxTexture;
      const W = Math.max(1, Math.round(o.width || 1200)), H = Math.max(1, Math.round(o.height || 630));
      const key = '__capture|' + (spec.id || spec.key || 'x') + '|' + (++this._sessions || (this._sessions = 1));
      const r = this.compileSpec(key, spec);
      if (!r.ok) { this.dispose(key); return null; }
      const v = { ...spec, key, frame: 0, time: Math.max(0, o.time ?? 0), mouse: [0, 0, 0, 0], params: spec.params || null, timeScale: 1, timeOffset: 0, timings: {} };
      const passes = this._passes(v);
      passes.forEach(p => { p.prog = this.programs.get(p.key); });
      // buffers keep the image resolution (scaled down only beyond the GPU limit)
      const bs = Math.min(1, max / Math.max(W, H));
      const BW = Math.max(1, Math.round(W * bs)), BH = Math.max(1, Math.round(H * bs));
      const fx = this.webgl1 || !this.hfmt ? null : Object.assign({}, FX_DEFAULTS, o.fx || {});
      const whole = !o.tileSize && W <= max && H <= max && W * H <= 4096 * 4096;
      const d = new Date();
      const F = { dt: 1 / 60, keyboard: false, face: 0, date: [d.getFullYear(), d.getMonth(), d.getDate(), 0] };
      const img = passes[passes.length - 1];
      const out = { W, H, v, passes, F, key };
      /** advances the simulation by dt */
      out.advance = dt => { F.dt = dt; this._runBuffers(v, F, passes, BW, BH); v.frame++; v.time += dt; };
      /**
       * Draws the current image; calls put(rgba, x, y, w, h) per tile (top-left origin, rows top-down).
       * Up to the GPU limit the image is rendered whole (effects incl. bloom);
       * beyond, in 2048 px tiles with a margin (no bloom).
       */
      out.draw = put => {
        const tile = whole ? Math.max(W, H) : Math.min(o.tileSize || 2048, max - 128);
        const M = whole || !fx ? 0 : 64;
        let hdr = null, bloom = null;
        if (whole && fx) {
          hdr = this._target(W, H, this.hfmt);
          gl.disable(gl.SCISSOR_TEST);
          gl.bindFramebuffer(gl.FRAMEBUFFER, hdr.fbo); gl.viewport(0, 0, W, H);
          this._draw(img.prog, v, F, W, H, 0, 0, img.channels);
          if (fx.bloom > 0) bloom = this._bloom(v, hdr, fx);
        }
        for (let ty = 0; ty < H; ty += tile) for (let tx = 0; tx < W; tx += tile) {
          const tw = Math.min(tile, W - tx), th = Math.min(tile, H - ty);
          const outT = this._target(tw, th, null);
          gl.disable(gl.SCISSOR_TEST);
          if (fx) {
            let src = hdr, margin = 0;
            if (!whole) {
              src = this._target(tw + 2 * M, th + 2 * M, this.hfmt);
              gl.bindFramebuffer(gl.FRAMEBUFFER, src.fbo); gl.viewport(0, 0, src.w, src.h);
              this._draw(img.prog, v, F, W, H, -(tx - M), -(ty - M), img.channels);
              margin = M;
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, outT.fbo); gl.viewport(0, 0, tw, th);
            this._composite(src.tex, bloom, fx, { x: 0, y: 0, w: tw, h: th, margin, tile: [tx, ty], full: [W, H], dither: true });
            if (!whole) this._freeTarget(src);
          } else {
            gl.bindFramebuffer(gl.FRAMEBUFFER, outT.fbo); gl.viewport(0, 0, tw, th);
            this._draw(img.prog, v, F, W, H, -tx, -ty, img.channels);
          }
          const px = new Uint8Array(tw * th * 4);
          gl.bindFramebuffer(gl.FRAMEBUFFER, outT.fbo);
          gl.readPixels(0, 0, tw, th, gl.RGBA, gl.UNSIGNED_BYTE, px);
          this._freeTarget(outT);
          // flip rows; opaque alpha
          const rows = new Uint8ClampedArray(tw * th * 4);
          for (let y = 0; y < th; y++) rows.set(px.subarray((th - 1 - y) * tw * 4, (th - y) * tw * 4), y * tw * 4);
          for (let i = 3; i < rows.length; i += 4) rows[i] = 255;
          put(rows, tx, H - ty - th, tw, th);
        }
        this._freeTarget(hdr);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      };
      out.dispose = () => { this._freeView(v); this.dispose(key); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };
      return out;
    }

    /**
     * Renders a shader offscreen and returns a 2D canvas (thumbnail, PNG export).
     * Buffers are simulated over `warm` frames so feedback effects settle.
     * Sizes beyond the GPU limit are rendered in tiles.
     * @param {any} spec  shader object (code, common, buffers, cubeA, channels, params)
     * @param {{width?:number, height?:number, time?:number, warm?:number, fx?:any, tileSize?:number}} [o]
     */
    capture(spec, o = {}) {
      if (!this.supported) return null;
      const warm = Math.max(1, o.warm ?? ((spec.buffers && spec.buffers.length) || spec.cubeA ? 90 : 1));
      const S = this._session(spec, { ...o, time: Math.max(0, (o.time ?? 2) - (warm - 1) / 60) });
      if (!S) return null;
      for (let i = 0; i < warm - 1; i++) S.advance(1 / 60);
      this._runBuffers(S.v, S.F, S.passes, Math.round(S.W * Math.min(1, this.caps.maxTexture / Math.max(S.W, S.H))), Math.round(S.H * Math.min(1, this.caps.maxTexture / Math.max(S.W, S.H))));
      const c = document.createElement('canvas'); c.width = S.W; c.height = S.H;
      const ctx = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d'));
      S.draw((rows, x, y, w, h) => ctx.putImageData(new ImageData(rows, w, h), x, y));
      S.dispose();
      return c;
    }

    /**
     * Frame-by-frame renderer for video export: every frame is computed at an
     * exact time, whatever the speed of the GPU. Optional motion blur averages
     * `blur` sub-frames.
     * @param {any} spec
     * @param {{width:number, height:number, time?:number, fps?:number, blur?:number, fx?:any}} o
     */
    recorder(spec, o) {
      if (!this.supported) return null;
      const S = this._session(spec, o);
      if (!S) return null;
      const fps = o.fps || 60, sub = Math.max(1, Math.min(32, o.blur | 0 || 1));
      const W = S.W, H = S.H, acc = sub > 1 ? new Float32Array(W * H * 4) : null;
      const frame = new Uint8ClampedArray(W * H * 4);
      return {
        width: W, height: H, fps,
        /** @returns {Uint8ClampedArray} RGBA rows, top-down */
        next: () => {
          if (acc) acc.fill(0);
          for (let k = 0; k < sub; k++) {
            this._runBuffers(S.v, S.F, S.passes, W, H);
            S.draw((rows, x, y, w, h) => {
              for (let j = 0; j < h; j++) {
                const src = rows.subarray(j * w * 4, (j + 1) * w * 4), at = ((y + j) * W + x) * 4;
                if (acc) for (let i = 0; i < src.length; i++) acc[at + i] += src[i];
                else frame.set(src, at);
              }
            });
            S.v.frame++; S.v.time += 1 / fps / sub; S.F.dt = 1 / fps / sub;
          }
          if (acc) for (let i = 0; i < acc.length; i++) frame[i] = acc[i] / sub;
          return frame;
        },
        dispose: () => S.dispose()
      };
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
      const t = this._target(N, N, null), px = new Uint8Array(N * N * 4);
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

    // -------------------------------------------------------------- webcam / microphone / video / music
    /**
     * Asks permission and starts an input ('webcam' or 'mic').
     * @param {'webcam'|'mic'} kind
     */
    async requestMedia(kind) {
      if (this.media[kind]) return true;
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
      for (const m of Object.values(this.streams)) {
        try { m.el.pause(); m.el.removeAttribute('src'); m.el.load(); } catch { }
        if (m.ac) m.ac.close().catch(() => { });
        if (m.tex && this.gl) this.gl.deleteTexture(m.tex);
      }
      this.streams = {};
      this.music = false;
    }
    _updateMedia() {
      const gl = this.gl, cam = this.media.webcam, mic = this.media.mic;
      const fill = (m, fft, wave) => {
        for (let i = 0; i < 512; i++) { m.px.fill(fft[i], i * 4, i * 4 + 4); m.px.fill(wave[i], (512 + i) * 4, (512 + i) * 4 + 4); }
        gl.bindTexture(gl.TEXTURE_2D, m.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 2, gl.RGBA, gl.UNSIGNED_BYTE, m.px);
      };
      if (cam && cam.used !== false && cam.video.readyState >= 2) {
        gl.bindTexture(gl.TEXTURE_2D, cam.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cam.video);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        cam.w = cam.video.videoWidth; cam.h = cam.video.videoHeight;
      }
      if (mic) { mic.an.getByteFrequencyData(mic.fft); mic.an.getByteTimeDomainData(mic.wave); fill(mic, mic.fft, mic.wave); }
      for (const m of Object.values(this.streams)) {
        if (!m.tex) continue;
        const recent = this.frameNo - m.used < 3;
        if (m.kind === 'video') {
          // unused videos pause (the page moved on), used ones resume
          if (!recent) { if (!m.el.paused && this.frameNo - m.used > 120) m.el.pause(); continue; }
          if (m.el.paused) m.el.play().catch(() => { });
          if (m.el.readyState >= 2 && m.el.currentTime !== m.lastT) {
            m.lastT = m.el.currentTime;
            gl.bindTexture(gl.TEXTURE_2D, m.tex);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, m.vflip);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m.el);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            m.w = m.el.videoWidth || 1; m.h = m.el.videoHeight || 1; m.ready = true;
          }
        } else if (m.an && !m.el.paused) {
          m.an.getByteFrequencyData(m.fft); m.an.getByteTimeDomainData(m.wave); fill(m, m.fft, m.wave);
        }
      }
    }
  }

  /** Inputs a shader needs (to ask permission only when necessary). */
  function inputsOf(s) {
    const lists = [...(s.channels || []), ...((s.buffers || []).flatMap(b => b.channels || [])), ...((s.cubeA && s.cubeA.channels) || [])];
    const all = lists.map(c => normChannel(c).src);
    return {
      webcam: all.includes('webcam'), mic: all.includes('mic'), keyboard: all.includes('keyboard'), sound: !!(s.sound && s.sound.trim()),
      video: all.some(x => x.startsWith('video:')), music: all.some(x => x.startsWith('music:'))
    };
  }

  Object.assign(ShaderStage, { parseParams, parseErrors, normChannel, samplerKind, inputsOf, outputsOf, passGraph, parseCube, mergeFx, FX_DEFAULTS, SOURCES, BUFFER_NAMES, procTexture, blueNoise });
  if (typeof module !== 'undefined' && module.exports) module.exports = ShaderStage;
  else global.ShaderStage = ShaderStage;
})(typeof window !== 'undefined' ? window : globalThis);
