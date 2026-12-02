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
export function play(kind) {
  if (!sfx.on) return;
  try {
    if (kind === 'hover') { const n = performance.now(); if (n - lastHover < 70) return; lastHover = n; blip(2400, 0.035, 'sine', 0.12); }
    else if (kind === 'click') { blip(880, 0.06, 'triangle', 0.35, 1.5); setTimeout(() => blip(1320, 0.08, 'sine', 0.2), 40); }
    else if (kind === 'whoosh') {
      const c = ac(), t = c.currentTime, len = 0.9;
      const buf = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.Q.value = 2.5;
      f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3200, t + len * 0.55); f.frequency.exponentialRampToValueAtTime(500, t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + len * 0.4); g.gain.linearRampToValueAtTime(0, t + len);
      src.connect(f); f.connect(g); g.connect(master); src.start(t);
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
