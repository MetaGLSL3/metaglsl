// Router: resolution, rendering, page transitions
import { $, esc, wait, reduced, stripBase, splitText, href, T } from './util.js';
import { state, stage, scroller, attachShaders, collectFx, bindMagnets, pruneMagnets, observeReveals, announce } from './core.js';
import { cover, reveal, swift, pick, prepare, timing } from './transition.js';
import { play } from './sound.js';
import { countPage } from './stats.js';
import home from './pages/home.js';
import work from './pages/work.js';
import detail from './pages/detail.js';
import about from './pages/about.js';
import explore from './pages/explore.js';
import demo from './pages/demo.js';
import process from './pages/process.js';

function notfound() {
  return {
    title: '404 — ' + state.settings.siteName,
    html: `<section class="empty"><h1 class="split" data-hero tabindex="-1">${splitText('4*0*4')}</h1><p class="mono">${T.notFound}</p><div><a class="link-arrow" href="${href('/')}">${T.backHome}</a></div></section>`,
    intro: root => root.querySelectorAll('[data-hero]').forEach(el => el.classList.add('is-in'))
  };
}

export function resolve(path) {
  path = path.replace(/\/+$/, '') || '/';
  if (path === '/') return home();
  if (path === '/work') return work();
  if (path === '/about') return about();
  if (path === '/explore') return explore();
  if (path === '/demo') return demo();
  if (path === '/process' && state.shaders.some(s => s.process && s.process.length)) return process();
  const m = path.match(/^\/work\/([^/]+)$/);
  if (m) return detail(decodeURIComponent(m[1])) || notfound();
  return notfound();
}
function label(path) {
  path = path.replace(/\/+$/, '') || '/';
  const names = { '/': state.settings.siteName || T.home, '/work': T.work, '/about': T.about, '/explore': T.explore, '/demo': T.demo, '/process': T.process };
  if (names[path]) return names[path];
  const m = path.match(/^\/work\/([^/]+)$/);
  const s = m && state.shaders.find(x => x.slug === decodeURIComponent(m[1]));
  return s ? s.title : '404';
}

export function renderPage(path) {
  state.route = path;
  if (state.cleanup) { try { state.cleanup(); } catch (e) { console.error(e); } state.cleanup = null; }
  stage.clear();
  pruneMagnets();
  const page = resolve(path);
  state.page = page;
  document.title = String(page.title || state.settings.siteName || '').replace(/\*/g, '');
  scroller.page.classList.remove('prerender');
  scroller.page.innerHTML = page.html;
  attachShaders(scroller.page);
  collectFx(scroller.page);
  bindMagnets(scroller.page);
  const c = page.mount?.(scroller.page);
  scroller.page.querySelector('.totop')?.addEventListener('click', () => scroller.to(0));
  state.cleanup = c || null;
  scroller.to(0, true);
  return page;
}
export function startPage(page, focus = true) {
  page.intro?.(scroller.page);
  observeReveals(scroller.page);
  if (focus) {
    // accessibility: move focus to the page title and announce the new page
    const h = scroller.page.querySelector('h1[tabindex]');
    h?.focus({ preventScroll: true });
    announce(document.title);
  }
  countPage();
}

/** Waits until the visible shaders are compiled (a few frames at most). */
async function warm(maxMs = 900) {
  const t0 = performance.now();
  while (performance.now() - t0 < maxMs) {
    if (stage.warmup() >= 1) break;
    await Promise.race([new Promise(r => requestAnimationFrame(r)), wait(50)]);
  }
}

// last pointer position (0..1, y up): origin of the ripple transition
let origin = null;
addEventListener('pointerdown', e => { origin = [e.clientX / innerWidth, 1 - e.clientY / innerHeight]; }, { capture: true, passive: true });

/**
 * @param {string} to
 * @param {boolean} [push]
 * @param {{ swift?: boolean, mode?: string }} [opt] swift: fast swap between two shaders (previous / next, 8.3);
 *   mode: transition forced by the page (the tunnel dives into an artwork, then zooms: 'droste')
 */
export async function navigate(to, push = true, opt = {}) {
  const u = new URL(to, location.origin);
  const samePath = u.pathname.replace(/\/+$/, '') === location.pathname.replace(/\/+$/, '') && u.search === location.search;
  document.body.classList.remove('menu-open');
  $('.nav__burger')?.setAttribute('aria-expanded', 'false');
  if (samePath && u.hash) {
    if (push) history.pushState({}, '', u.pathname + u.search + u.hash);
    const t = $(u.hash, scroller.page);
    if (t) scroller.to(scroller.offsetOf(t));
    return;
  }
  if (samePath && push) { scroller.to(0); return; }
  if (state.busy) return;
  state.busy = true;
  if (push) history.pushState({}, '', u.pathname + u.search + u.hash);
  const route = stripBase(u.pathname);
  if (opt.swift) {
    play('whoosh', { mode: 'ripple', ms: timing().swift, swift: true });
    let page;
    // the shader was compiled in advance (detail page): no warm-up wait
    await swift(async () => { page = renderPage(route); });
    startPage(page);
    state.busy = false;
    origin = null;
    return;
  }
  const mode = opt.mode || pick(state.settings.transition || 'auto', state.route, route);
  prepare(mode, origin);
  origin = null;
  const t = timing();
  play('whoosh', { mode, ms: t.cover + t.reveal });
  await cover(esc(label(route)));
  const page = renderPage(route);
  await warm();
  if (u.hash) { const t = $(u.hash, scroller.page); if (t) scroller.to(scroller.offsetOf(t), true); }
  const rev = reveal();
  await wait(reduced ? 30 : 250);
  startPage(page);
  await rev;
  state.busy = false;
}

export function bindLinks() {
  document.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank' || a.hasAttribute('download') || !a.href) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || /^\/(admin|api)(\/|$)/.test(stripBase(u.pathname)) || /\.[a-z0-9]{2,5}$/i.test(u.pathname)) return;
    if (u.protocol === 'mailto:') return;
    e.preventDefault();
    // in-page anchor (skip link…): move the focus, the scroller follows it
    if (u.hash && u.pathname === location.pathname && u.search === location.search) {
      const t = document.getElementById(decodeURIComponent(u.hash.slice(1)));
      if (t) { if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1'); t.focus(); }
      return;
    }
    navigate(u.pathname + u.search + u.hash);
  });
  addEventListener('popstate', () => navigate(location.pathname + location.search + location.hash, false));
}

/**
 * Renders the current page again without a transition (the 3D scenes fall back to
 * the plain interface on a weak device, 11.17). The scroll position is kept.
 */
export function rerender() {
  const y = scroller.current;
  const page = renderPage(state.route);
  scroller.to(y, true);
  startPage(page, false);
}
