// Shader page transition (6.1): a noise-driven dissolve with a glowing,
// distorted edge covers the old page and reveals the new one.
// Falls back to the CSS curtain without WebGL or with reduced motion.
import { $, wait, reduced } from './util.js';

const FS = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uP, uTime, uDir; uniform vec3 uBg, uAccent;
out vec4 o;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main(){
  vec2 uv = gl_FragCoord.xy / uRes, q = uv * vec2(uRes.x / uRes.y, 1.0) * 2.6;
  q += vec2(fbm(q + uTime * 0.3), fbm(q - uTime * 0.25)) * 0.9;
  float f = fbm(q) * 0.75 + (uDir > 0.0 ? 1.0 - uv.y : uv.y) * 0.45;
  float edge = uP * 1.35 - 0.2;
  float m = smoothstep(edge + 0.012, edge - 0.012, f);
  float glow = exp(-abs(f - edge) * 38.0) * step(0.001, uP) * step(uP, 0.999);
  vec3 c = uBg + uAccent * glow * 1.6 + uAccent * 0.05 * fbm(q * 3.0 + uTime);
  o = vec4(c, clamp(m + glow * 0.9, 0.0, 1.0));
}`;
const VS = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

let gl = null, prog = null, U = {}, cvs = null, raf = 0;
const hex = c => { const m = String(c || '#d4ff3a').replace('#', ''); const v = m.length === 3 ? m.split('').map(x => x + x).join('') : m; return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255); };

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
    ['uRes', 'uP', 'uTime', 'uDir', 'uBg', 'uAccent'].forEach(k => U[k] = gl.getUniformLocation(prog, k));
    document.documentElement.classList.add('gl-curtain');
  } catch (e) { console.warn(e); gl = false; }
  return !!gl;
}

function draw(p, dir) {
  const dpr = Math.min(devicePixelRatio || 1, 1.25), w = Math.round(innerWidth * dpr * 0.6), h = Math.round(innerHeight * dpr * 0.6);
  if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
  gl.viewport(0, 0, w, h);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.useProgram(prog);
  gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uP, p); gl.uniform1f(U.uTime, performance.now() / 1000); gl.uniform1f(U.uDir, dir);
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

/** Covers the screen; resolves when fully covered. */
export async function cover(label) {
  const curtain = $('#curtain');
  $('.curtain__label').innerHTML = `<span class="split-line">${label}</span>`;
  if (init()) {
    curtain.classList.add('is-gl', 'is-in');
    await animate(0, 1, 800, 1);
    return;
  }
  curtain.classList.remove('is-out');
  void curtain.offsetWidth;
  curtain.classList.add('is-in');
  await wait(reduced ? 50 : 850);
}
/** Reveals the new page. */
export async function reveal() {
  const curtain = $('#curtain');
  if (gl) {
    curtain.classList.add('is-leaving');
    await animate(1, 0, 850, -1);
    curtain.classList.remove('is-in', 'is-leaving');
    return;
  }
  curtain.classList.add('is-out');
  curtain.classList.remove('is-in');
  await wait(reduced ? 50 : 900);
  curtain.classList.remove('is-out');
}
