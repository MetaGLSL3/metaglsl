// Demo mode (6.4): every shader full screen, one after another, optional music.
import { $, esc, asset, url, pad, T, ICON } from '../util.js';
import { state, stage, spec } from '../core.js';
import { navigate } from '../router.js';
import { cover, reveal } from '../transition.js';

export default function demo() {
  const S = state.settings, list = state.shaders;
  const secs = Math.max(5, parseFloat(S.demoSeconds) || 14);
  return {
    title: T.demo + ' — ' + S.siteName,
    noFooter: true,
    html: `
    <section class="demo" aria-labelledby="demo-title">
      <div class="demo__shader" data-priority="high"></div>
      <div class="demo__ui">
        <div class="demo__top mono">
          <a class="back" href="${esc(url('/'))}">${ICON.back} ${T.home}</a>
          <span class="demo__i"></span>
          <div class="demo__btns">
            ${S.demoMusic ? `<button type="button" class="ctrl" data-act="music" aria-pressed="false" aria-label="${T.music}" title="${T.music}">${ICON.mute}</button>` : ''}
            <button type="button" class="ctrl" data-act="pause" aria-pressed="false" aria-label="${T.pause}">${ICON.pause}</button>
            <button type="button" class="ctrl is-accent" data-act="full" aria-label="${T.full}">${ICON.full}</button>
          </div>
        </div>
        <div class="demo__bottom">
          <h1 class="demo__title" id="demo-title" tabindex="-1" aria-live="polite"></h1>
          <p class="mono demo__hint">${T.demoHint}</p>
          <div class="demo__bar"><span></span></div>
        </div>
      </div>
    </section>`,
    mount(root) {
      if (!list.length) return;
      document.body.classList.add('is-demo');
      const el = $('.demo__shader', root);
      const view = stage.supported ? stage.add({ el, ...spec(list[0]), priority: 'high' }) : null;
      let i = 0, t = 0, paused = false, last = performance.now(), busy = false, alive = true;
      const music = S.demoMusic ? new Audio(asset(S.demoMusic)) : null;
      if (music) music.loop = true;
      const show = k => {
        i = (k + list.length) % list.length;
        const s = list[i];
        if (view) { Object.assign(view, spec(s)); view.time = 0; view.frame = 0; }
        else el.style.background = s.color || '#222';
        $('.demo__title', root).textContent = s.title;
        $('.demo__i', root).textContent = `${pad(i + 1)} / ${pad(list.length)}`;
        t = 0;
      };
      const go = async d => {
        if (busy) return; busy = true;
        await cover(esc(list[(i + d + list.length) % list.length].title));
        show(i + d);
        await reveal();
        busy = false;
      };
      show(0);
      const tick = now => {
        if (!alive) return;
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (!paused && !busy) { t += dt; if (t >= secs) go(1); }
        $('.demo__bar span', root).style.transform = `scaleX(${Math.min(1, t / secs)})`;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const pause = () => {
        paused = !paused; if (view) view.paused = paused;
        const b = $('[data-act="pause"]', root); b.innerHTML = paused ? ICON.play : ICON.pause; b.setAttribute('aria-pressed', String(paused));
      };
      const click = e => {
        const a = e.target.closest('[data-act]')?.dataset.act;
        if (a === 'pause') pause();
        if (a === 'full') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => { });
        if (a === 'music' && music) {
          const b = e.target.closest('[data-act]');
          if (music.paused) { music.play().catch(() => { }); b.innerHTML = ICON.sound; b.setAttribute('aria-pressed', 'true'); }
          else { music.pause(); b.innerHTML = ICON.mute; b.setAttribute('aria-pressed', 'false'); }
        }
      };
      root.addEventListener('click', click);
      const keys = e => {
        if (e.code === 'Space') { e.preventDefault(); pause(); }
        if (e.key === 'ArrowRight') go(1);
        if (e.key === 'ArrowLeft') go(-1);
        if (e.key === 'Escape' && !document.fullscreenElement) navigate(url('/'));
      };
      addEventListener('keydown', keys);
      return () => {
        alive = false;
        if (view) stage.remove(view);
        if (music) music.pause();
        document.body.classList.remove('is-demo');
        removeEventListener('keydown', keys);
        if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
      };
    },
    intro(root) { root.querySelector('.demo')?.classList.add('is-in'); }
  };
}
