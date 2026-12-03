// Page transitions (6.1, 9.6): a library of shader transitions drawn over the
// page, guided by a snapshot of the shaders on screen:
//   dissolve  — noise-driven dissolve with a glowing edge
//   displace  — the brightest parts of the image melt first, the image flows
//   ripple    — a ring spreads from the click and refracts the image
//   pixelsort — columns of pixels drip, sorted by brightness
//   droste    — infinite log-polar zoom (11.6): the page sinks into itself, copies of it
//               nested ever smaller, and the new page opens at its heart (default)
// Durations come from the motion tokens (--dur-*). With reduced motion: a plain fade (8.5).
import { $, wait, reduced } from './util.js';
import { stage } from './core.js';

export const MODES = ['dissolve', 'displace', 'ripple', 'pixelsort', 'droste'];

const FS = `#version 300 es
precision highp float;
uniform vec2 uRes, uOrigin; uniform float uP, uTime, uDir, uHasSnap, uFill; uniform int uMode; uniform vec3 uBg, uAccent;
uniform sampler2D uSnap, uOld; uniform float uHasOld;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
vec3 snap(vec2 uv){ return uHasSnap > 0.5 ? texture(uSnap, clamp(uv, 0.001, 0.999)).rgb : uBg; }
float lum(vec2 uv){ return dot(snap(uv), vec3(0.299, 0.587, 0.114)); }
// Droste: the image nested in itself, ever smaller, on a log-polar spiral.
// zoom = 0 → the image as it is; each unit of zoom goes one copy deeper.
vec3 droste(sampler2D tex, vec2 uv, float zoom, vec2 asp){
  const float LS = 1.16315;                      // log of the scale between two copies (3.2)
  vec2 p = (uv - 0.5) * asp;
  float r = max(length(p), 1e-5), a = atan(p.y, p.x);
  float l = log(r) - zoom * LS;
  float rout = 0.5 * asp.x;                      // the outer copy fills the screen width
  float k = ceil((l - log(rout)) / LS);
  float lr = l - k * LS;
  a += 0.18 * (k + zoom);                        // the copies turn as they shrink (spiral)
  vec2 q = exp(lr) * vec2(cos(a), sin(a));
  vec2 st = q / asp + 0.5;
  float shade = 1.0 - 0.05 * clamp(-k, 0.0, 6.0);  // the deeper copies are a little darker
  return texture(tex, clamp(st, 0.001, 0.999)).rgb * shade;
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes, asp = vec2(uRes.x / uRes.y, 1.0), q = uv * asp * 2.6;
  if (uMode == 4) {
    // cover (uDir > 0): the old page zooms into itself. Reveal (uDir < 0): the new page,
    // a small picture at the heart of the old one, grows until it fills the screen.
    float e = uDir > 0.0 ? uP : 1.0 + (1.0 - uP);
    vec3 old = uDir > 0.0 ? droste(uSnap, uv, e * 1.15, asp) : (uHasOld > 0.5 ? droste(uOld, uv, e * 1.15, asp) : uBg);
    vec3 c = old;
    if (uDir < 0.0) {
      float sc = max(1.0 - uP, 1e-3);               // size of the new page
      vec2 p = (uv - 0.5) * asp, rot = vec2(cos(uP * 0.6), sin(uP * 0.6));
      p = vec2(p.x * rot.x - p.y * rot.y, p.x * rot.y + p.y * rot.x);
      vec2 nu = p / asp / sc + 0.5;
      vec2 inside = step(vec2(0.0), nu) * step(nu, vec2(1.0));
      float m = inside.x * inside.y;
      vec2 b = min(nu, 1.0 - nu) * asp * sc;
      float rim = exp(-min(b.x, b.y) * 160.0) * m * step(0.001, uP);
      c = mix(old, uHasSnap > 0.5 ? texture(uSnap, clamp(nu, 0.001, 0.999)).rgb : uBg, m) + uAccent * rim * 1.4;
    }
    o = vec4(c, uHasSnap > 0.5 || uHasOld > 0.5 ? 1.0 : smoothstep(0.0, 0.2, uP));
    return;
  }
  float t = uTime, P = uP, glowK = 38.0, f, edge = P * 1.35 - 0.2;
  vec3 extra = vec3(0.0); float extraA = 0.0;
  if (uMode == 1) {            // displace: luminance-guided melt
    float L = lum(uv);
    f = mix(fbm(q + t * 0.2), 1.0 - L, 0.6) * 0.8 + (uDir > 0.0 ? 1.0 - uv.y : uv.y) * 0.3;
    float band = smoothstep(edge + 0.18, edge, f) * (1.0 - smoothstep(edge, edge - 0.01, f));
    vec2 g = vec2(lum(uv + vec2(0.004, 0.0)) - lum(uv - vec2(0.004, 0.0)), lum(uv + vec2(0.0, 0.004)) - lum(uv - vec2(0.0, 0.004)));
    extra = snap(uv - g * 3.0 * band - vec2(0.0, 0.08) * band * uDir); extraA = band;
  } else if (uMode == 2) {     // ripple from the click
    float r = length((uv - uOrigin) * asp), R = length(max(uOrigin, 1.0 - uOrigin) * asp) + 0.15;
    edge = P * R * 1.12 - 0.04;
    f = r + sin(r * 46.0 - t * 9.0) * 0.006 + fbm(q * 0.8) * 0.03;
    glowK = 70.0;
    float band = exp(-abs(r - edge) * 26.0) * step(0.001, P) * step(P, 0.999);
    extra = snap(uv + normalize(uv - uOrigin + 1e-5) * band * 0.04); extraA = band * 0.85;
  } else if (uMode == 3) {     // pixel sort: brightness-sorted drips per column
    float col = floor(uv.x * uRes.x / 3.0);
    float L = lum(vec2((col + 0.5) * 3.0 / uRes.x, 0.5 + 0.4 * sin(col * 0.37)));
    float y = uDir > 0.0 ? 1.0 - uv.y : uv.y;
    f = y * 0.75 + h(vec2(col, 3.0)) * 0.22 + (1.0 - L) * 0.28;
    glowK = 90.0;
    float band = smoothstep(edge + 0.25, edge, f) * step(edge, f);
    extra = snap(vec2(uv.x, mix(uv.y, 1.0 - edge * 0.8, band * 0.85 * uDir))); extraA = band * 0.9;
  } else {                     // dissolve
    q += vec2(fbm(q + t * 0.3), fbm(q - t * 0.25)) * 0.9;
    f = fbm(q) * 0.75 + (uDir > 0.0 ? 1.0 - uv.y : uv.y) * 0.45;
  }
  float m = smoothstep(edge + 0.012, edge - 0.012, f);
  float glow = exp(-abs(f - edge) * glowK) * step(0.001, P) * step(P, 0.999);
  vec3 base = mix(uBg, snap(uv), uFill);
  vec3 c = base + uAccent * glow * 1.6 + uAccent * 0.05 * fbm(q * 3.0 + t) * (1.0 - uFill);
  c = mix(extra, c, max(m, 1.0 - extraA));
  o = vec4(c, clamp(max(m + glow * 0.9, extraA), 0.0, 1.0));
}`;
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

let gl = null, prog = null, U = {}, cvs = null, raf = 0, snapTex = null, oldTex = null, hasSnap = 0, hasOld = 0;
const state = { mode: 'dissolve', origin: [0.5, 0.5], fill: 0 };
const hex = c => { const m = String(c || '#d4ff3a').replace('#', ''); const v = m.length === 3 ? m.split('').map(x => x + x).join('') : m; return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255); };
/** Motion token in milliseconds (--dur-4 → 900). */
export function dur(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const ms = v.endsWith('ms') ? parseFloat(v) : parseFloat(v) * 1000;
  return Number.isFinite(ms) && ms > 0 ? ms : fallback;
}

function init() {
  if (gl !== null) return !!gl;
  cvs = $('.curtain__gl');
  gl = (!reduced && cvs && cvs.getContext('webgl2', { premultipliedAlpha: false, alpha: true })) || false;
  if (!gl) return false;
  try {
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(prog, 0, 'p'); gl.linkProgram(prog);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uP', 'uTime', 'uDir', 'uBg', 'uAccent', 'uMode', 'uOrigin', 'uHasSnap', 'uSnap', 'uFill', 'uOld', 'uHasOld'].forEach(k => U[k] = gl.getUniformLocation(prog, k));
    const mk = () => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([11, 11, 12, 255]));
      return t;
    };
    snapTex = mk(); oldTex = mk();
    document.documentElement.classList.add('gl-curtain');
  } catch (e) { console.warn(e); gl = false; }
  return !!gl;
}

/**
 * Compiles the transition shader ahead of time (idle time after boot), so that
 * the first transition does not pay for it (8.3: next shader in < 300 ms).
 */
export function preload() {
  if (!init()) return;
  const curtain = $('#curtain');
  try { draw(0, 1); gl.finish(); } catch { }
  if (curtain && !curtain.classList.contains('is-in')) gl.clear(gl.COLOR_BUFFER_BIT);
}

/** Copies the shaders currently on screen into the transition (next frame of the stage). */
function snapshot() {
  if (!gl || !stage.supported) { hasSnap = 0; return Promise.resolve(); }
  return Promise.race([
    new Promise(res => stage.nextFrame(c => {
      try {
        gl.bindTexture(gl.TEXTURE_2D, snapTex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
        hasSnap = 1;
      } catch { hasSnap = 0; }
      res();
    })),
    wait(120).then(() => { })
  ]);
}

function draw(p, dir) {
  const dpr = Math.min(devicePixelRatio || 1, 1.25), w = Math.round(innerWidth * dpr * 0.6), h = Math.round(innerHeight * dpr * 0.6);
  if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(prog);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, snapTex); gl.uniform1i(U.uSnap, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, oldTex); gl.uniform1i(U.uOld, 1); gl.uniform1f(U.uHasOld, hasOld);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uP, p); gl.uniform1f(U.uTime, performance.now() / 1000); gl.uniform1f(U.uDir, dir);
  gl.uniform1i(U.uMode, MODES.indexOf(state.mode));
  gl.uniform2f(U.uOrigin, state.origin[0], state.origin[1]);
  gl.uniform1f(U.uHasSnap, hasSnap);
  gl.uniform1f(U.uFill, state.fill * hasSnap);
  gl.uniform3f(U.uBg, 0.043, 0.043, 0.047);
  gl.uniform3fv(U.uAccent, hex(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function animate(from, to, ms, dir) {
  return new Promise(res => {
    cancelAnimationFrame(raf);
    const t0 = performance.now();
    let done = false;
    const end = () => { if (!done) { done = true; draw(to, dir); res(); } };
    const step = now => {
      if (done) return;
      const k = Math.min(1, (now - t0) / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      draw(from + (to - from) * e, dir);
      if (k < 1) raf = requestAnimationFrame(step); else end();
    };
    raf = requestAnimationFrame(step);
    setTimeout(end, ms + 120); // never block navigation if rAF is throttled
  });
}

/**
 * Chooses the transition between two routes.
 * @param {string} setting 'auto' | 'random' | a mode
 * @param {string} from @param {string} to  routes (/work/x…)
 */
export function pick(setting, from, to) {
  if (MODES.includes(setting)) return setting;
  if (setting === 'random') return MODES[Math.floor(Math.random() * MODES.length)];
  const isDetail = r => /^\/work\/[^/]+/.test(r || '');
  if (isDetail(from) && isDetail(to)) return 'ripple';
  if (/^\/demo/.test(to || '')) return 'pixelsort';
  return 'droste';                      // the signature transition (11.6)
}
/** Transition of the next navigation: mode and click point (0..1, y up). */
export function prepare(mode, origin) {
  state.mode = MODES.includes(mode) ? mode : 'dissolve';
  state.origin = origin || [0.5, 0.5];
}
/** Duration of the cover / reveal phases, in ms (for the sound design). */
export const timing = () => ({ cover: dur('--dur-4', 900), reveal: dur('--dur-4', 900), swift: dur('--dur-3', 600) });

/** Covers the screen; resolves when fully covered. */
export async function cover(label) {
  const curtain = $('#curtain');
  $('.curtain__label').innerHTML = `<span class="split-line">${label}</span>`;
  if (reduced) { // plain fade
    curtain.classList.add('is-fade', 'is-in');
    await wait(dur('--dur-2', 350));
    return;
  }
  if (init()) {
    await snapshot();
    curtain.classList.add('is-gl', 'is-in');
    await animate(0, 1, timing().cover, 1);
    return;
  }
  curtain.classList.remove('is-out');
  void curtain.offsetWidth;
  curtain.classList.add('is-in');
  await wait(timing().cover);
}
/** Reveals the new page. */
export async function reveal() {
  const curtain = $('#curtain');
  if (reduced) {
    curtain.classList.remove('is-in');
    await wait(dur('--dur-2', 350));
    curtain.classList.remove('is-fade');
    return;
  }
  if (gl) {
    curtain.classList.add('is-leaving');
    // droste: the old page stays (it keeps zooming) while the new one grows at its heart
    if (state.mode === 'droste') { [snapTex, oldTex] = [oldTex, snapTex]; hasOld = hasSnap; }
    await snapshot(); // the new page guides the reveal
    await animate(1, 0, timing().reveal, -1);
    hasOld = 0;
    curtain.classList.remove('is-in', 'is-leaving', 'is-gl');
    return;
  }
  curtain.classList.add('is-out');
  curtain.classList.remove('is-in');
  await wait(timing().reveal);
  curtain.classList.remove('is-out');
}

/**
 * Fast transition between two shaders (previous / next, 8.3): the current
 * image freezes under the curtain, the new shader appears at once and a
 * ripple from the click reveals it.
 * @param {() => Promise<void>|void} swap renders the new page
 */
export async function swift(swap) {
  if (reduced || !init()) { await swap(); return; }
  const curtain = $('#curtain');
  $('.curtain__label').innerHTML = '';
  await snapshot();
  state.mode = 'ripple'; state.fill = 1;
  // the old image stays frozen on the curtain while the new page renders underneath
  curtain.classList.add('is-gl', 'is-in', 'is-swift');
  draw(1, -1);
  try {
    await swap();
    await animate(1, 0, timing().swift, -1);
  } finally {
    state.fill = 0;
    curtain.classList.remove('is-in', 'is-gl', 'is-swift');
  }
}
