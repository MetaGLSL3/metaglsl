// Subtle sound design (6.5) — synthesised with WebAudio, off by default.
import { $, ICON, T, isTouch } from './util.js';

const KEY = 'metaglsl-sfx';
let ctx = null, master = null, lastHover = 0;
export const sfx = { on: localStorage.getItem(KEY) === '1' };

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.18; master.connect(ctx.destination);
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
  pixelsort: { type: 'highpass', f0: 600, f1: 5200, f2: 2400, q: 1.2, crackle: true }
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
