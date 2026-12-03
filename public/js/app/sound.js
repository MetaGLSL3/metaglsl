// Subtle sound design (6.5) — synthesised with WebAudio, off by default.
import { $, ICON, T, isTouch } from './util.js';

const KEY = 'metaglsl-sfx';
let ctx = null, master = null, analyser = null, lastHover = 0;
export const sfx = { on: localStorage.getItem(KEY) === '1' };

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.18; master.connect(ctx.destination);
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; master.connect(analyser);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function blip(freq, dur, type = 'sine', vol = 0.5, slide = 0) {
  const c = ac(), t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
// each transition has its own flavour (9.6): filter sweep and colour of the noise
const FLAVOUR = {
  dissolve: { type: 'bandpass', f0: 300, f1: 3200, f2: 500, q: 2.5 },
  displace: { type: 'lowpass', f0: 1800, f1: 260, f2: 120, q: 6 },
  ripple: { type: 'bandpass', f0: 900, f1: 2400, f2: 700, q: 9, ring: true },
  pixelsort: { type: 'highpass', f0: 600, f1: 5200, f2: 2400, q: 1.2, crackle: true },
  // the infinite zoom falls into itself: a deep sweep, then a ring when the new page opens
  droste: { type: 'lowpass', f0: 2600, f1: 180, f2: 900, q: 8, ring: true }
};
/**
 * @param {'hover'|'click'|'whoosh'} kind
 * @param {{ mode?: string, ms?: number, swift?: boolean }} [o] whoosh: transition mode and
 *   total duration (cover + reveal), so that the sound peaks when the screen is covered
 */
export function play(kind, o = {}) {
  if (!sfx.on) return;
  try {
    if (kind === 'hover') { const n = performance.now(); if (n - lastHover < 70) return; lastHover = n; blip(2400, 0.035, 'sine', 0.12); }
    else if (kind === 'click') { blip(880, 0.06, 'triangle', 0.35, 1.5); setTimeout(() => blip(1320, 0.08, 'sine', 0.2), 40); }
    else if (kind === 'whoosh') {
      const fl = FLAVOUR[o.mode] || FLAVOUR.dissolve;
      const c = ac(), t = c.currentTime, len = Math.min(3, Math.max(0.3, (o.ms || 900) / 1000));
      const peak = o.swift ? 0.15 : 0.5; // the screen is covered half way through
      const buf = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (fl.crackle && Math.random() < 0.02 ? 3 : 1);
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = buf; f.type = fl.type; f.Q.value = fl.q;
      f.frequency.setValueAtTime(fl.f0, t); f.frequency.exponentialRampToValueAtTime(fl.f1, t + len * peak); f.frequency.exponentialRampToValueAtTime(fl.f2, t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + len * peak * 0.8); g.gain.linearRampToValueAtTime(0, t + len);
      src.connect(f); f.connect(g); g.connect(master); src.start(t);
      if (fl.ring) blip(o.swift ? 660 : 440, len * 0.6, 'sine', 0.12, 1.5);
    }
  } catch { }
}
export function initSound() {
  const btn = $('.nav__sound');
  if (!btn) return;
  const sync = () => {
    btn.innerHTML = sfx.on ? ICON.sound : ICON.mute;
    btn.setAttribute('aria-pressed', String(sfx.on));
    btn.setAttribute('aria-label', sfx.on ? T.sfxOn : T.sfxOff);
    btn.title = sfx.on ? T.sfxOn : T.sfxOff;
  };
  sync();
  btn.addEventListener('click', () => { sfx.on = !sfx.on; localStorage.setItem(KEY, sfx.on ? '1' : '0'); sync(); if (sfx.on) play('click'); });
  if (!isTouch) document.addEventListener('pointerover', e => {
    const a = e.target.closest('a, button');
    if (a && !a.contains(e.relatedTarget)) play('hover');
  });
  document.addEventListener('click', e => { if (e.target.closest('a, button') && !e.target.closest('.nav__sound')) play('click'); });
}

// ---------------------------------------------------------------- reactivity (11.15)
const bins = new Uint8Array(512);
let level = 0, bass = 0;
/** Mean energy of an analyser, 0..1 (all bins) and of its low bins (bass). */
function energy(an) {
  const n = Math.min(bins.length, an.frequencyBinCount);
  an.getByteFrequencyData(bins);
  let all = 0, low = 0;
  const lowN = Math.max(2, Math.floor(n / 12));
  for (let i = 0; i < n; i++) { all += bins[i]; if (i < lowN) low += bins[i]; }
  return [all / n / 255, low / lowN / 255];
}
/**
 * Sound level of the page, 0..1, smoothed: interface sounds (when on) and the music
 * of the artworks or of the demo mode (when playing). 0 when everything is silent,
 * so nothing reacts unless the visitor turned the sound on.
 * @param {any} [stage] the shader stage (music channels)
 * @returns {{ level:number, bass:number, on:boolean }}
 */
export function audioLevel(stage) {
  let l = 0, b = 0, on = false;
  if (sfx.on && analyser) { const [x, y] = energy(analyser); l = Math.max(l, x * 3); b = Math.max(b, y * 2); on = true; }
  for (const m of Object.values((stage && stage.streams) || {})) {
    if (m.kind !== 'music' || !m.an || !m.el || m.el.paused) continue;
    const [x, y] = energy(m.an); l = Math.max(l, x * 1.6); b = Math.max(b, y * 1.3); on = true;
  }
  level += (Math.min(1, l) - level) * (l > level ? 0.5 : 0.08);
  bass += (Math.min(1, b) - bass) * (b > bass ? 0.6 : 0.1);
  return { level, bass, on };
}
