/* ==========================================================================
   MetaGLSL — public site (ES modules; bundled + minified by build.js)
   ========================================================================== */
import { $, $$, esc, pad, lerp, clamp, wait, asset, stripBase, url, href, tr, T, SITE, BASE, ICON, isTouch, reduced, reducedQuery } from './util.js';
import { state, stage, scroller, cursor, bindMagnets, updateMagnets, updateFx, still, byId } from './core.js';
import { renderPage, startPage, bindLinks } from './router.js';
import { initSound } from './sound.js';
import { preload as preloadTransition } from './transition.js';
import { initLight } from './light.js';
import { displayFont } from './brand.js';

// ---------------------------------------------------------------- data
function localize() {
  const raw = state.data.settings || {};
  // fx is an object of numbers, not a translated text
  state.settings = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, k === 'fx' ? v : tr(v)]));
  if (state.settings.fx && state.settings.fx.lut) state.settings.fx = { ...state.settings.fx, lut: asset(state.settings.fx.lut) };
  state.shaders = (state.data.shaders || []).filter(s => s.published !== false)
    .map(s => ({ ...s, title: tr(s.title), subtitle: tr(s.subtitle), description: tr(s.description) }));
}
// media paths get the site base, including video / music channels ("music:/uploads/x.mp3")
const mapSrc = src => {
  const m = typeof src === 'string' && src.match(/^(video|music):(\/.*)$/);
  return m ? `${m[1]}:${asset(m[2])}` : asset(src);
};
const mapChannel = c => (c && typeof c === 'object') ? { ...c, src: mapSrc(c.src) } : mapSrc(c);

function renderChrome() {
  const hasProcess = state.shaders.some(s => s.process && s.process.length);
  $('.nav__links').innerHTML = [['/work', T.work, `<sup class="nav__count" aria-label="${state.shaders.length} shaders">${pad(state.shaders.length)}</sup>`], ['/explore', T.explore, ''], ['/about', T.about, ''], ['/#contact', T.contact, '']]
    .map(([p, l, x]) => `<a href="${href(p)}" data-magnetic><span class="roll" data-text="${esc(l)}">${esc(l)}</span>${x}</a>`).join('');
  const items = [['/', T.home], ['/work', T.work], ['/explore', T.explore], ...(hasProcess ? [['/process', T.process]] : []), ['/about', T.about], ['/demo', T.demo], ['/#contact', T.contact]];
  $('.menu__links').innerHTML = items.map(([p, l], i) => `<li><a href="${href(p)}"><span class="menu__num mono" aria-hidden="true">0${i + 1}</span>${esc(l)}</a></li>`).join('');
  $('.nav__logo').setAttribute('href', url('/'));
  bindMagnets($('.nav'));
}
function applySettings() {
  const S = state.settings;
  document.documentElement.style.setProperty('--accent', S.accent || '#d4ff3a');
  // display font of the large titles (11.12), chosen in the admin
  document.documentElement.dataset.display = displayFont();
  stage.opts.scale = clamp(parseFloat(S.quality) || 0.85, 0.25, 1);
  stage.opts.post = S.postfx !== false && !reduced && !isTouch && !state.economy ? 1 : false;
  // blue-noise dithering of the final image: no banding in dark gradients (9.1)
  stage.opts.dither = !(S.fx && S.fx.dither === false);
  // adaptive quality counts the pixels of every pass, buffers included (10.8)
  stage.opts.pixelBudget = (isTouch ? 1.2 : 4) * 1e6;
  // frozen time for visual regression tests (9.10): ?freeze=2.5
  const fz = parseFloat(new URLSearchParams(location.search).get('freeze') || '');
  if (fz >= 0) stage.opts.freezeTime = fz;
  $$('[data-logo]').forEach(el => el.textContent = S.logoText || S.siteName || '');
  $('.menu__foot').innerHTML = `<a href="mailto:${esc(S.contactEmail || '')}">${esc(S.contactEmail || '')}</a><span>${(S.socials || []).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join(' · ')}</span>`;
}

// ---------------------------------------------------------------- economy mode (3.1)
function economy(on) {
  state.economy = on;
  stage.opts.fpsCap = on ? 30 : 0;
  stage.opts.maxDpr = on ? 1 : (isTouch ? 1 : 1.5);
  if (on) stage.opts.post = false;
  document.documentElement.classList.toggle('economy', on);
}
function initEconomy() {
  document.addEventListener('visibilitychange', () => { stage.paused = document.hidden; });
  reducedQuery.addEventListener?.('change', () => location.reload());
  if (navigator.connection?.saveData) economy(true);
  navigator.getBattery?.().then(b => {
    const check = () => economy(!b.charging && b.level < 0.25 || !!navigator.connection?.saveData);
    b.addEventListener('levelchange', check); b.addEventListener('chargingchange', check); check();
  }).catch(() => { });
}

// ---------------------------------------------------------------- menu (accessible)
function initMenu() {
  const burger = $('.nav__burger'), menu = $('#menu');
  const set = open => {
    document.body.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-hidden', String(!open));
    menu.inert = !open;
    if (open) setTimeout(() => menu.querySelector('a')?.focus(), 300);
  };
  menu.inert = true;
  burger.addEventListener('click', () => set(!document.body.classList.contains('menu-open')));
  addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('menu-open')) { set(false); burger.focus(); } });
}

// ---------------------------------------------------------------- loop
const nav = $('.nav');
function loop(now) {
  scroller.update();
  updateFx();
  updateMagnets();
  cursor.update();
  nav.classList.toggle('is-hidden', scroller.current > innerHeight * 0.8 && scroller.lastDir > 0 && !document.body.classList.contains('menu-open'));
  stage.velocity = lerp(stage.velocity, scroller.velocity, 0.2);
  stage.render(now);
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- boot
async function boot() {
  scroller.init();
  cursor.init();
  initMenu();
  initSound();
  initEconomy();
  initLight();
  bindLinks();
  addEventListener('pointermove', e => { state.mouse.x = e.clientX; state.mouse.y = e.clientY; }, { passive: true });
  bindMagnets(nav);
  requestAnimationFrame(loop);

  const countEl = $('#preCount'), barEl = $('#preBar');
  let shown = 0, target = 0;
  const tick = () => {
    shown = lerp(shown, target, 0.08);
    if (target === 100 && shown > 99.4) shown = 100;
    countEl.textContent = Math.floor(shown);
    barEl.style.transform = `scaleX(${shown / 100})`;
    if (shown < 100) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  $('#preloader .pre__label').textContent = T.preloader;
  const route0 = stripBase(location.pathname);

  try {
    const res = await fetch(SITE.static ? BASE + '/data/site.json' : '/api/site', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    state.data = await res.json();
    // Admin preview (5.5): unsaved data passed by the admin through localStorage
    if (new URLSearchParams(location.search).has('preview')) {
      try { const p = JSON.parse(localStorage.getItem('metaglsl-preview') || 'null'); if (p && p.shaders) state.data = p; } catch { }
    }
    for (const s of state.data.shaders || []) {
      s.channels = (s.channels || []).map(mapChannel);
      (s.buffers || []).forEach(b => b.channels = (b.channels || []).map(mapChannel));
      if (s.cubeA) s.cubeA.channels = (s.cubeA.channels || []).map(mapChannel);
      if (s.fx && s.fx.lut) s.fx.lut = asset(s.fx.lut);
    }
  } catch (e) {
    $('#preloader .pre__label').textContent = T.serverDown;
    return;
  }
  localize();
  applySettings();
  renderChrome();
  if (!stage.supported) {
    const b = document.createElement('p');
    b.className = 'nowebgl mono'; b.setAttribute('role', 'note'); b.textContent = T.noWebgl;
    document.body.appendChild(b);
  }
  target = 30;

  const page = renderPage(route0);
  const t0 = performance.now();
  while (true) {
    // real compile progress, pass by pass (KHR_parallel_shader_compile when available) (8.2)
    const p = stage.warmup(), cs = stage.compileStats;
    target = Math.max(target, 30 + p * 70);
    if (cs && cs.total) $('#preloader .pre__label').textContent = `${T.preloader} · ${cs.done}/${cs.total}`;
    if (p >= 1 && performance.now() - t0 > 900) break;
    if (performance.now() - t0 > 6000) break;
    await Promise.race([new Promise(r => requestAnimationFrame(r)), wait(50)]);
  }
  target = 100;
  const t1 = performance.now();
  while (shown < 100 && performance.now() - t1 < 1500) await Promise.race([new Promise(r => requestAnimationFrame(r)), wait(50)]);
  await wait(250);
  $('#preloader').classList.add('is-done');
  document.body.classList.remove('is-loading');
  await wait(500);
  startPage(page, false);
  // compile the transition shader while the visitor reads the page
  (window.requestIdleCallback || setTimeout)(() => preloadTransition(), { timeout: 2000 });
  if (location.hash) { const t = $(location.hash, scroller.page); if (t) setTimeout(() => scroller.to(scroller.offsetOf(t)), 400); }
  setTimeout(() => $('#preloader')?.remove(), 1400);
}

// handle for tests and debugging in the console
window.__metaglsl = { stage, state };
boot();
