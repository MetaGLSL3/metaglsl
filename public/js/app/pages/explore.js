// Explore: a viewer. One work at a time, live and full screen; the others as still
// thumbnails in a rail. Fast by design: a single live shader, the next and previous
// ones compiled in advance (instant switch, the ripple of 8.3), images for the rail.
// ← → / wheel / drag / swipe / a thumbnail to change, Enter to open the work.
import { $, $$, esc, href, url, pad, splitText, cartouche, shortTitle, asset, T, ICON, reduced, isTouch } from '../util.js';
import { state, stage, spec, fxOf, announce, tagsHtml } from '../core.js';
import { navigate } from '../router.js';
import { swift } from '../transition.js';
import { applyPalette } from '../brand.js';

const colorOf = s => (Array.isArray(s.palette) && s.palette[0]) || s.accent || '';
const passesOf = s => {
  const n = 1 + (s.buffers || []).filter(b => b.code && b.code.trim()).length + (s.cubeA && s.cubeA.code ? 1 : 0);
  return (n === 1 ? T.singlePass : T.passes_(n)) + (s.sound && s.sound.trim() ? ' · ♪' : '');
};
const thumbStyle = s => s.thumb
  ? `background-image:url('${esc(asset(s.thumb))}')`
  : `background:radial-gradient(120% 100% at 30% 20%, ${esc(colorOf(s) || '#3a3a40')}, #0b0b0c 75%)`;

function info(s, i) {
  return `
    <div class="viewer__cat">${cartouche(s, i)}</div>
    <h2 class="viewer__title"><a href="${href('/work/' + s.slug)}">${esc(shortTitle(s))}</a></h2>
    ${s.subtitle ? `<p class="viewer__sub">${esc(s.subtitle)}</p>` : ''}
    <div class="viewer__meta"><span class="viewer__tags">${tagsHtml(s.tags)}</span><span class="mono">${passesOf(s)}${s.year ? ' · ' + esc(s.year) : ''}</span></div>
    <a class="viewer__open" href="${href('/work/' + s.slug)}" data-magnetic>${T.openWork} ${ICON.arrow}</a>`;
}

export default function explore() {
  const list = state.shaders, N = list.length;
  const q = new URLSearchParams(location.search).get('w');
  const start = Math.max(0, list.findIndex(s => s.slug === q));
  const s0 = list[start];
  return {
    title: T.explore + ' — ' + state.settings.siteName,
    noFooter: true,
    html: `
    <section class="viewer" aria-labelledby="explore-title">
      <h1 class="sr-only" id="explore-title" tabindex="-1">${T.explore}</h1>
      ${s0 ? `<div class="viewer__stage" data-shader="${esc(s0.id)}" data-priority="high" id="viewerStage"></div>` : ''}
      <div class="viewer__shade" aria-hidden="true"></div>
      ${s0 ? `
      <div class="viewer__info is-in" aria-live="polite">${info(s0, start)}</div>
      <div class="viewer__nav">
        <button type="button" class="viewer__btn" data-step="-1" aria-label="${T.prevShader}" data-magnetic>${ICON.back}</button>
        <span class="viewer__count mono" aria-hidden="true"><b>${pad(start + 1)}</b> / ${pad(N)}</span>
        <button type="button" class="viewer__btn" data-step="1" aria-label="${T.nextShader}" data-magnetic>${ICON.arrow}</button>
      </div>
      <nav class="viewer__rail" aria-label="${T.collection}">
        <ol>${list.map((s, i) => `<li><button type="button" class="rail__item" data-i="${i}" ${i === start ? 'aria-current="true"' : ''} aria-label="${esc(s.title)}" style="--c:${esc(colorOf(s) || 'var(--accent)')}">
          <span class="rail__img" style="${thumbStyle(s)}"></span>
          <span class="rail__label mono">${esc(shortTitle(s))}</span>
        </button></li>`).join('')}</ol>
      </nav>
      <div class="viewer__progress" aria-hidden="true"><span style="transform:scaleX(${((start + 1) / N).toFixed(4)})"></span></div>
      <p class="viewer__hint mono">${T.exploreHint}</p>` : `<p class="viewer__empty mono">${T.noResult}</p>`}
    </section>`,
    mount(root) {
      if (!s0) return;
      document.body.classList.add('is-explore');
      const el = $('#viewerStage', root), infoEl = $('.viewer__info', root), countEl = $('.viewer__count b', root);
      const items = $$('.rail__item', root), bar = $('.viewer__progress span', root), section = $('.viewer', root);
      let cur = start, busy = false, pending = null, restore = applyPalette(list[cur]);
      section.style.setProperty('--c', colorOf(list[cur]) || 'var(--accent)');
      const neighbours = i => { if (N > 1) { stage.prepare(spec(list[(i + 1) % N])); stage.prepare(spec(list[(i - 1 + N) % N])); } };
      const idle = (window.requestIdleCallback || setTimeout)(() => neighbours(cur), { timeout: 1200 });

      const rail = $('.viewer__rail ol', root);
      const centre = i => {
        const it = items[i]; if (!it || !rail) return;
        const r = it.getBoundingClientRect(), rr = rail.getBoundingClientRect();
        rail.scrollTo({ left: rail.scrollLeft + r.left - rr.left - rr.width / 2 + r.width / 2, behavior: reduced ? 'auto' : 'smooth' });
      };
      centre(cur);

      const show = async i => {
        i = ((i % N) + N) % N;
        if (i === cur) return;
        if (busy) { pending = i; return; }
        busy = true;
        const s = list[i];
        cur = i;
        // the interface first: rail, counter, progress, address, palette
        items.forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
        countEl.textContent = pad(i + 1);
        bar.style.transform = `scaleX(${((i + 1) / N).toFixed(4)})`;
        history.replaceState(history.state, '', url('/explore') + '?w=' + encodeURIComponent(s.slug));
        restore(); restore = applyPalette(s);
        section.style.setProperty('--c', colorOf(s) || 'var(--accent)');
        centre(i);
        const swap = () => {
          const v = el._view;
          if (v) { Object.assign(v, spec(s), { fx: fxOf(s) }); v.time = 0; v.frame = 0; }
          el.dataset.shader = s.id;
          infoEl.classList.remove('is-in');
          infoEl.innerHTML = info(s, i);
          void infoEl.offsetWidth;
          infoEl.classList.add('is-in');
        };
        try { if (reduced || !stage.supported) swap(); else await swift(swap); }
        finally { busy = false; }
        announce(`${s.title} — ${i + 1} / ${N}`);
        neighbours(i);
        if (pending != null) { const p = pending; pending = null; show(p); }
      };
      const step = d => show((pending != null ? pending : cur) + d);
      const open = () => navigate(url('/work/' + list[cur].slug));

      $$('[data-step]', root).forEach(b => b.addEventListener('click', () => step(+b.dataset.step)));
      items.forEach(b => b.addEventListener('click', () => { const i = +b.dataset.i; if (i === cur) open(); else show(i); }));
      // wheel: one work per gesture (a short lock absorbs the inertia of trackpads)
      let acc = 0, lockUntil = 0;
      const wheel = e => {
        if (e.target.closest('.viewer__rail')) return; // the rail scrolls by itself
        e.preventDefault();
        const now = performance.now();
        if (now < lockUntil) return;
        acc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (Math.abs(acc) > 40) { step(Math.sign(acc)); acc = 0; lockUntil = now + 650; }
      };
      section.addEventListener('wheel', wheel, { passive: false });
      // drag / swipe on the work
      let drag = null;
      el.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, t: performance.now() }; });
      const up = e => {
        if (!drag) return;
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = performance.now() - drag.t;
        drag = null;
        if (Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * 0.7 && dt < 800) step(dx < 0 ? 1 : -1);
      };
      addEventListener('pointerup', up);
      const keys = e => {
        if (e.target.closest('input, textarea, select')) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); step(1); }
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); step(-1); }
        else if (e.key === 'Enter' && !e.target.closest('a, button')) { e.preventDefault(); open(); }
        else if (e.key === 'Home') { e.preventDefault(); show(0); }
        else if (e.key === 'End') { e.preventDefault(); show(N - 1); }
      };
      addEventListener('keydown', keys);
      if (!isTouch) el.addEventListener('dblclick', open);
      return () => {
        (window.cancelIdleCallback || clearTimeout)(idle);
        restore();
        removeEventListener('keydown', keys);
        removeEventListener('pointerup', up);
        document.body.classList.remove('is-explore');
      };
    },
    intro(root) { root.querySelector('.viewer')?.classList.add('is-in'); }
  };
}
