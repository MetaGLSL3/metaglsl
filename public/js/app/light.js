// The artwork lights the interface (11.8), the cursor lens (11.16), the torch of the
// dark pages (11.9) and the breathing of the display font driven by the scroll and
// the sound (11.12, 11.15).
//
// Live light: a few times per second, the region of the main artwork (the view with
// priority "high": detail page, demo, hero) is reduced to 2×2 pixels on the GPU (two
// linear blits) and read back. Its colour and luminance become CSS variables:
//   --live   "r g b" (0..255), --live-l  0..1 (pulses with the image and the sound)
// They only colour light (borders, glows, shadows), never the text itself, so the
// contrast of the text does not depend on the image (11.18, checked by a test).
import { clamp, lerp, reduced, isTouch, $ } from './util.js';
import { stage, state, onAfter, scroller } from './core.js';
import { audioLevel } from './sound.js';

const html = document.documentElement;
export const light = {
  rgb: [0.95, 0.94, 0.92], target: [0.95, 0.94, 0.92], l: 0, tl: 0,
  /** a page can give the light itself (tunnel: palette of the work in front of the camera) */
  source: /** @type {null|(() => number[])} */ (null),
  written: '', writtenL: -1, breath: 0, writtenB: -1, audio: { level: 0, bass: 0, on: false }
};

let small = null, frame = 0;
const px8 = new Uint8Array(16), pxF = new Float32Array(16);

/** Reduces the main view to 2×2 pixels and reads it back (no full-size readPixels). */
function sample(gl) {
  let v = null;
  for (const x of stage.views) if (x.enabled && x.priority === 'high' && x.onscreen && x.el) { v = x; break; }
  if (!v || stage.webgl1) return null;
  const r = v.el.getBoundingClientRect(), s = stage.canvas.width / innerWidth;
  const x0 = Math.max(0, r.left) * s, x1 = Math.min(innerWidth, r.right) * s;
  const y0 = (innerHeight - Math.min(innerHeight, r.bottom)) * s, y1 = (innerHeight - Math.max(0, r.top)) * s;
  if (x1 - x0 < 4 || y1 - y0 < 4) return null;
  const fmt = stage._postOn ? stage.hfmt : null;
  if (!small || small.float !== !!fmt) {
    if (small) { stage._freeTarget(small.a); stage._freeTarget(small.b); }
    small = { a: stage._target(16, 16, fmt), b: stage._target(2, 2, fmt), float: !!fmt };
  }
  const src = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, small.a.fbo);
  gl.blitFramebuffer(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), 0, 0, 16, 16, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, small.a.fbo);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, small.b.fbo);
  gl.blitFramebuffer(0, 0, 16, 16, 0, 0, 2, 2, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, small.b.fbo);
  let c = [0, 0, 0];
  try {
    if (small.float) { gl.readPixels(0, 0, 2, 2, gl.RGBA, gl.FLOAT, pxF); for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) c[k] += Math.min(1, pxF[i * 4 + k]) / 4; }
    else { gl.readPixels(0, 0, 2, 2, gl.RGBA, gl.UNSIGNED_BYTE, px8); for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) c[k] += px8[i * 4 + k] / 255 / 4; }
  } catch { c = null; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, src);
  return c;
}

/** Light colour from the image: the hue is kept, the light is brightened so it reads as light. */
export function toLight(c) {
  const max = Math.max(c[0], c[1], c[2], 1e-4);
  const k = clamp(0.85 / max, 1, 6);
  return c.map(v => clamp(v * k * 0.85 + 0.15 * 0.95));
}
const lumOf = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function write() {
  const a = light.audio;
  const L = clamp(light.l * (1 + a.bass * 0.8));
  const v = light.rgb.map(x => Math.round(x * 255)).join(' ');
  if (v !== light.written) { html.style.setProperty('--live', v); light.written = v; }
  if (Math.abs(L - light.writtenL) > 0.01) { html.style.setProperty('--live-l', L.toFixed(3)); light.writtenL = L; }
  if (Math.abs(light.breath - light.writtenB) > 0.01) { html.style.setProperty('--breath', light.breath.toFixed(3)); light.writtenB = light.breath; }
}

// ---------------------------------------------------------------- lens (11.16)
const LENS = { R: 74, mag: 1.7 };
const lens = { el: null, a: 0, prog: null, buf: null, tgt: null, float: false };
const LVS = `#version 300 es
in vec2 p; uniform vec4 uRect; out vec2 uv;
void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(mix(uRect.xy, uRect.zw, uv), 0.0, 1.0); }`;
const LFS = `#version 300 es
precision highp float;
uniform sampler2D uTex; uniform float uA; uniform vec3 uTint; in vec2 uv; out vec4 o;
void main(){
  vec2 q = uv * 2.0 - 1.0; float r = length(q);
  if (r > 1.0) discard;
  vec2 d = q * (0.78 + 0.22 * r * r);             // barrel: the centre is magnified more
  float ca = 0.018 * r * r;                       // dispersion towards the rim
  vec3 c = vec3(texture(uTex, (d + q * ca) * 0.5 + 0.5).r, texture(uTex, d * 0.5 + 0.5).g, texture(uTex, (d - q * ca) * 0.5 + 0.5).b);
  c = min(c, vec3(4.0)) * (1.0 - 0.18 * r * r);
  c += uTint * exp(-pow((r - 0.955) * 42.0, 2.0)) * 0.55 + vec3(1.0) * exp(-pow((r - 0.62) * 30.0, 2.0)) * 0.04 * step(0.0, q.y - q.x);
  o = vec4(c, smoothstep(1.0, 0.97, r) * uA);
}`;
function lensProgram(gl) {
  if (lens.prog) return lens.prog;
  const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, LVS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, LFS));
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { lens.prog = false; return false; }
  lens.buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, lens.buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  lens.prog = { p, rect: gl.getUniformLocation(p, 'uRect'), tex: gl.getUniformLocation(p, 'uTex'), a: gl.getUniformLocation(p, 'uA'), tint: gl.getUniformLocation(p, 'uTint') };
  return lens.prog;
}
function drawLens(gl) {
  const on = !!lens.el && lens.el.isConnected && !lens.el.classList.contains('is-failed');
  lens.a = lerp(lens.a, on ? 1 : 0, 0.18);
  if (lens.a < 0.01 || stage.webgl1) return;
  const P = lensProgram(gl);
  if (!P) return;
  const s = stage.canvas.width / innerWidth, cw = stage.canvas.width, ch = stage.canvas.height;
  const R = LENS.R * s * (0.6 + 0.4 * lens.a), cx = state.mouse.x * s, cy = (innerHeight - state.mouse.y) * s, sr = R / LENS.mag;
  const fmt = stage._postOn ? stage.hfmt : null;
  if (!lens.tgt || lens.float !== !!fmt) { if (lens.tgt) stage._freeTarget(lens.tgt); lens.tgt = stage._target(256, 256, fmt); lens.float = !!fmt; }
  const src = gl.getParameter(gl.FRAMEBUFFER_BINDING);
  gl.disable(gl.SCISSOR_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, lens.tgt.fbo);
  gl.blitFramebuffer(Math.round(cx - sr), Math.round(cy - sr), Math.round(cx + sr), Math.round(cy + sr), 0, 0, 256, 256, gl.COLOR_BUFFER_BIT, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, src);
  gl.viewport(0, 0, cw, ch);
  gl.useProgram(P.p);
  gl.bindBuffer(gl.ARRAY_BUFFER, lens.buf);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, lens.tgt.tex); gl.bindSampler(0, null);
  gl.uniform1i(P.tex, 0); gl.uniform1f(P.a, lens.a);
  gl.uniform3f(P.tint, light.rgb[0], light.rgb[1], light.rgb[2]);
  gl.uniform4f(P.rect, (cx - R) / cw * 2 - 1, (cy - R) / ch * 2 - 1, (cx + R) / cw * 2 - 1, (cy + R) / ch * 2 - 1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.disable(gl.BLEND);
  stage._bindTri(); // the engine's own vertex state
}

// ---------------------------------------------------------------- torch (11.9)
/** Position of the torch: the cursor, the focused element (keyboard) or a slow drift (touch). */
export function torchPoint() {
  const f = document.activeElement;
  if (html.classList.contains('kbd') && f && f !== document.body && f.getBoundingClientRect) {
    const r = f.getBoundingClientRect();
    if (r.width) return [r.left + r.width / 2, r.top + r.height / 2];
  }
  if (isTouch) { const t = performance.now() / 1000; return [innerWidth * (0.5 + 0.18 * Math.sin(t * 0.31)), innerHeight * (0.45 + 0.12 * Math.sin(t * 0.23 + 1))]; }
  return [state.mouse.x, state.mouse.y];
}
const torch = { x: innerWidth / 2, y: innerHeight / 2 };
function moveTorch() {
  if (!document.body.classList.contains('has-torch')) return;
  const [x, y] = torchPoint();
  torch.x = lerp(torch.x, x, 0.16); torch.y = lerp(torch.y, y, 0.16);
  html.style.setProperty('--tx', torch.x.toFixed(1) + 'px');
  html.style.setProperty('--ty', torch.y.toFixed(1) + 'px');
}

// ---------------------------------------------------------------- per frame
export function initLight() {
  if (!stage.supported) return;
  onAfter(gl => {
    frame++;
    light.audio = audioLevel(stage);
    const own = light.source && light.source();
    if (own) { light.target = toLight(own); light.tl = lumOf(own); }
    else if (frame % 8 === 0) {
      const c = sample(gl);
      if (c) { light.target = toLight(c); light.tl = clamp(lumOf(c) * 1.4); }
      else { light.target = [0.95, 0.94, 0.92]; light.tl = 0; }
    }
    light.rgb = light.rgb.map((v, k) => lerp(v, light.target[k], 0.12));
    light.l = lerp(light.l, light.tl, 0.12);
    // display font axes (11.12): scroll speed and sound; still with reduced motion
    const b = reduced ? 0 : clamp(Math.abs(scroller.velocity) / 45 * 0.7 + light.audio.level * 0.9);
    light.breath = lerp(light.breath, b, b > light.breath ? 0.2 : 0.05);
    write();
    moveTorch();
    drawLens(gl);
  }, 50);
  if (isTouch || reduced) return;
  // the lens replaces the "View" disc over the live thumbnails (not inside the 3D scenes)
  document.addEventListener('pointerover', e => {
    // the thumbnail of the card under the pointer (frames and covers sit on top of it)
    const host = e.target instanceof Element ? e.target.closest('[data-shader], .fcard, .next') : null;
    const el = host && (host.matches('[data-shader]') ? host : host.querySelector('[data-shader]'));
    lens.el = el && !el.closest('.tunnel, .explore, .detail-hero, .hero') ? el : null;
    $('.cursor')?.classList.toggle('is-lens', !!lens.el);
  });
}
