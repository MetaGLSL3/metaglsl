// Shared state, WebGL stage, smooth scroll, cursor, magnetic links, scroll effects
import { $, $$, clamp, lerp, isTouch, reduced, asset, esc, T } from './util.js';

export const state = {
  data: null, settings: {}, shaders: [],
  route: null, cleanup: null, busy: false, page: null,
  mouse: { x: innerWidth / 2, y: innerHeight / 2 },
  economy: false, stats: null
};
export const byId = id => state.shaders.find(s => s.id === id) || (state.data && state.data.shaders.find(s => s.id === id));

// ---------------------------------------------------------------- stage
export const canvas = $('#stage');
export const stage = new ShaderStage(canvas, {
  fixed: true, maxDpr: isTouch ? 1 : 1.5, adaptive: true, budget: isTouch ? 2 : 4,
  clearColor: [11 / 255, 11 / 255, 12 / 255, 1]
});
if (!stage.supported) document.documentElement.classList.add('no-webgl');

/**
 * Drawing after the shaders, in order (low first): page scenes (Three.js, 0),
 * live light sampling (50), cursor lens (90). Returns a remover.
 * @param {(gl:WebGL2RenderingContext, api:any)=>void} fn @param {number} [order]
 */
const afterHooks = [];
export function onAfter(fn, order = 0) {
  const h = { fn, order };
  afterHooks.push(h); afterHooks.sort((a, b) => a.order - b.order);
  return () => { const k = afterHooks.indexOf(h); if (k >= 0) afterHooks.splice(k, 1); };
}
stage.after = (gl, api) => { for (const h of afterHooks.slice()) { try { h.fn(gl, api); } catch (e) { console.error(e); } } };

/** Shader → view options (code + passes + params) */
export const spec = s => ({
  key: s.id, code: s.code, common: s.common || '', buffers: s.buffers || [], channels: s.channels || [], cubeA: s.cubeA || null,
  params: paramsOf(s)
});
export function paramsOf(s) {
  const list = ShaderStage.parseParams((s.common || '') + '\n' + (s.code || ''));
  if (!list.length) return null;
  const o = {};
  list.forEach(p => { o[p.name] = s.params && s.params[p.name] != null ? s.params[p.name] : p.def; });
  return o;
}

/** Still image fallback (no WebGL, heavy shaders on mobile) */
export function still(el, s) {
  el.classList.add('is-still');
  el.style.background = s.thumb
    ? `center / cover no-repeat url("${asset(s.thumb)}")`
    : `radial-gradient(120% 90% at 30% 20%, ${s.color || '#555'}, transparent 60%), radial-gradient(90% 90% at 80% 90%, ${s.color || '#333'}55, #0b0b0c)`;
}

/** Global post-process settings of the site, merged with the shader's own (9.4). */
export const fxOf = s => ShaderStage.mergeFx(state.settings.fx || null, s.fx || null);

/** Marks a shader that cannot run on this device: thumbnail + discreet badge (8.2, 10.9). */
export function fail(el, s, why) {
  if (el._view) el._view.enabled = false;
  still(el, s);
  el.classList.remove('is-pending', 'is-skeleton');
  el.classList.add('is-failed');
  if (!el.querySelector('.shader-badge')) {
    const b = document.createElement('span');
    b.className = 'shader-badge mono';
    b.textContent = T.stillImage;
    b.title = why === 'compile' ? T.failCompile : T.failDevice;
    el.appendChild(b);
  }
}

/**
 * Attaches a live shader to every [data-shader] element.
 * Until its first frame the element shows the thumbnail (or a skeleton), never
 * a black canvas; if it fails on this device the thumbnail stays with a badge (8.2).
 * Heavy shaders: still image on touch devices; on desktop the live render
 * starts on hover only (3.3 / 3.4).
 */
export function attachShaders(root) {
  $$('[data-shader]', root).forEach(el => {
    const s = byId(el.dataset.shader);
    if (!s) return;
    el.setAttribute('role', 'img');
    if (!el.hasAttribute('aria-label')) el.setAttribute('aria-label', `Live shader: ${s.title}${s.subtitle ? ' — ' + s.subtitle : ''}`);
    if (!stage.supported) return still(el, s);
    const main = el.dataset.priority === 'high';
    if (s.heavy && !main && isTouch && s.thumb) return still(el, s);
    const lazy = s.heavy && !main && s.thumb;
    if (s.thumb) still(el, s); else el.classList.add('is-skeleton');
    el.classList.add('is-pending');
    const multipass = !!(s.buffers && s.buffers.length) || !!s.cubeA;
    el._view = stage.add({
      el, ...spec(s), clip: el.closest('[data-clip]'), priority: main ? 'high' : 'low', timeScale: reduced ? 0.3 : 1,
      fx: main ? fxOf(s) : null,
      mouseLerp: main ? 0 : 0.12,            // thumbnails follow the mouse with inertia (9.7)
      guard: multipass,                      // wrong render (black, NaN) → still image (10.9)
      onFirstFrame: () => {
        el.classList.remove('is-pending', 'is-skeleton');
        if (!lazy) { el.classList.remove('is-still'); el.style.background = ''; }
      },
      onCompile: r => { if (!r.ok) fail(el, s, 'compile'); },
      onDegraded: why => { if (why !== 'no-float') fail(el, s, why); }
    });
    if (lazy) {
      el._view.enabled = false;
      const host = el.closest('a, [data-hover-host]') || el;
      host.addEventListener('pointerenter', () => { if (el.classList.contains('is-failed')) return; el._view.enabled = true; el.classList.add('is-live'); });
      host.addEventListener('pointerleave', () => { el._view.enabled = false; el.classList.remove('is-live'); });
    }
  });
}

// ---------------------------------------------------------------- smooth scroll
export const scroller = {
  native: isTouch || reduced,
  el: $('#scroll'), page: $('#page'),
  current: 0, target: 0, velocity: 0, lastDir: 0,
  init() {
    if (this.native) document.documentElement.classList.add('native-scroll');
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    new ResizeObserver(() => this.measure()).observe(this.page);
    addEventListener('resize', () => this.measure());
    // keyboard focus: bring the focused element into view (smooth scroll uses a transform)
    document.addEventListener('focusin', e => {
      if (this.native || !(e.target instanceof HTMLElement) || !this.page.contains(e.target)) return;
      // keyboard only: a mouse click must not move the page between mousedown and mouseup
      if (!document.documentElement.classList.contains('kbd')) return;
      const r = e.target.getBoundingClientRect();
      if (r.top < 80 || r.bottom > innerHeight - 40) this.to(Math.max(0, this.offsetOf(e.target) - innerHeight / 3), true);
    });
  },
  measure() { if (!this.native) document.body.style.height = this.page.scrollHeight + 'px'; },
  update() {
    this.target = scrollY;
    const prev = this.current;
    if (this.native) this.current = this.target;
    else {
      this.current = lerp(this.current, this.target, 0.085);
      if (Math.abs(this.target - this.current) < 0.05) this.current = this.target;
      this.el.style.transform = `translate3d(0,${-this.current.toFixed(2)}px,0)`;
    }
    this.velocity = this.current - prev;
    if (Math.abs(this.velocity) > 0.5) this.lastDir = Math.sign(this.velocity);
  },
  to(y, immediate) {
    if (immediate) { this.measure(); scrollTo(0, y); this.current = this.target = y; this.update(); }
    else scrollTo({ top: y, behavior: this.native ? 'smooth' : 'instant' });
  },
  offsetOf(el) { return el.getBoundingClientRect().top + this.current; }
};

// ---------------------------------------------------------------- cursor
export const cursor = {
  el: $('.cursor'), ring: $('.cursor__ring'), dot: $('.cursor__dot'), label: $('.cursor__label'),
  x: innerWidth / 2, y: innerHeight / 2, rx: innerWidth / 2, ry: innerHeight / 2,
  init() {
    if (isTouch) return;
    document.documentElement.classList.add('has-cursor');
    addEventListener('pointermove', e => { this.x = e.clientX; this.y = e.clientY; this.el.classList.remove('is-hidden'); document.documentElement.classList.remove('kbd'); });
    addEventListener('keydown', e => { if (e.key === 'Tab') document.documentElement.classList.add('kbd'); });
    addEventListener('pointerdown', () => this.el.classList.add('is-down'));
    addEventListener('pointerup', () => this.el.classList.remove('is-down'));
    document.addEventListener('pointerleave', () => this.el.classList.add('is-hidden'));
    document.addEventListener('pointerover', e => {
      const v = e.target.closest('[data-cursor]');
      const l = e.target.closest('a, button, [data-hover], input, select, label');
      this.el.classList.toggle('is-view', !!v);
      this.el.classList.toggle('is-link', !v && !!l);
      if (v) this.label.textContent = v.dataset.cursor;
    });
  },
  update() {
    if (isTouch) return;
    this.rx = lerp(this.rx, this.x, 0.18); this.ry = lerp(this.ry, this.y, 0.18);
    this.dot.style.transform = `translate3d(${this.x}px,${this.y}px,0)`;
    this.ring.style.transform = `translate3d(${this.rx}px,${this.ry}px,0)`;
  }
};

// ---------------------------------------------------------------- magnetic elements
const magnets = new Set();
export function bindMagnets(root = document) {
  if (isTouch || reduced) return;
  // buttons and arrow links are magnetic too (9.7)
  $$('[data-magnetic], .ctrl, .link-arrow, .pn__btn', root).forEach(el => {
    if (el._mag) return;
    el._mag = { x: 0, y: 0, tx: 0, ty: 0 };
    el.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      el._mag.tx = (e.clientX - (r.left + r.width / 2)) * 0.3;
      el._mag.ty = (e.clientY - (r.top + r.height / 2)) * 0.4;
    });
    el.addEventListener('pointerleave', () => { el._mag.tx = 0; el._mag.ty = 0; });
    magnets.add(el);
  });
}
export function pruneMagnets() { magnets.forEach(m => { if (!m.closest('.nav')) magnets.delete(m); }); }
export function updateMagnets() {
  for (const el of magnets) {
    if (!el.isConnected) { magnets.delete(el); continue; }
    const m = el._mag;
    m.x = lerp(m.x, m.tx, 0.15); m.y = lerp(m.y, m.ty, 0.15);
    if (Math.abs(m.x) < .01 && Math.abs(m.y) < .01 && !m.tx && !m.ty) { if (el.style.transform) el.style.transform = ''; continue; }
    el.style.transform = `translate3d(${m.x.toFixed(2)}px,${m.y.toFixed(2)}px,0)`;
  }
}

// ---------------------------------------------------------------- reveals
let revealObserver;
export function observeReveals(root) {
  revealObserver?.disconnect();
  if (reduced) { $$('[data-reveal]', root).forEach(el => el.classList.add('is-in')); return; }
  revealObserver = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('is-in'); revealObserver.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
  $$('[data-reveal]', root).forEach(el => revealObserver.observe(el));
}

// ---------------------------------------------------------------- per-frame effects
export const fx = { parallax: [], words: [], marquees: [], hooks: [] };
export function collectFx(root) {
  fx.parallax = reduced ? [] : $$('[data-parallax]', root).map(el => ({ el, k: parseFloat(el.dataset.parallax) || 0.1, s: 1, ts: 1 }));
  fx.parallax.forEach(p => {
    const card = p.el.closest('.fcard, .next');
    if (card && !isTouch) { card.addEventListener('pointerenter', () => p.ts = 1.07); card.addEventListener('pointerleave', () => p.ts = 1); }
  });
  fx.words = $$('[data-words]', root).map(el => ({ el, w: $$('.w', el) }));
  if (reduced) fx.words.forEach(w => w.w.forEach(s => s.classList.add('on')));
  fx.marquees = reduced ? [] : $$('.marquee__track', root).map(el => ({ el, x: 0 }));
  fx.hooks = [];
}
export function updateFx() {
  const vh = innerHeight;
  for (const p of fx.parallax) {
    const r = p.el.parentElement.getBoundingClientRect();
    if (r.bottom < -200 || r.top > vh + 200) continue;
    const c = (r.top + r.height / 2 - vh / 2) / vh;
    p.s = lerp(p.s, p.ts, 0.08);
    p.el.style.transform = `translate3d(0,${(c * p.k * 100).toFixed(2)}%,0) scale(${p.s.toFixed(4)})`;
  }
  if (!reduced) for (const w of fx.words) {
    const r = w.el.getBoundingClientRect();
    const prog = clamp((vh * 0.85 - r.top) / (r.height + vh * 0.25));
    const n = Math.round(prog * w.w.length);
    w.w.forEach((s, i) => s.classList.toggle('on', i < n));
  }
  for (const m of fx.marquees) {
    const half = m.el.scrollWidth / 2;
    m.x -= 0.6 + Math.abs(scroller.velocity) * 0.25;
    if (half && -m.x >= half) m.x += half;
    m.el.style.transform = `translate3d(${m.x.toFixed(2)}px,0,0)`;
  }
  fx.hooks.forEach(h => h());
}

// ---------------------------------------------------------------- templates shared by pages
export const tagsHtml = tags => (tags || []).map(t => `<span class="pill">${esc(t)}</span>`).join('');
export const announce = msg => { const a = $('#announcer'); if (a) { a.textContent = ''; setTimeout(() => a.textContent = msg, 30); } };
export { T };
