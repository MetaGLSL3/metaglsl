import { $, $$, clamp, lerp, esc, href, pad, splitText, words, cartouche, T, ICON, isTouch } from '../util.js';
import { state, stage, byId, scroller, fx, tagsHtml, spec } from '../core.js';
import { card, footer, featured, heroIntro } from './common.js';
import { tunnelOn, tunnelHtml, mountTunnel } from './tunnel.js';

export default function home() {
  const S = state.settings;
  const hero = byId(S.heroShaderId) || state.shaders[0];
  const feat = featured();
  const mq = esc(S.marqueeText || '').replace(/·/g, '<span class="serif">✦</span>');
  // the tunnel replaces the hero when the device can run the 3D scene (11.4, 11.17)
  const tunnel = tunnelOn();
  return {
    title: S.siteName,
    html: `
    ${tunnel ? tunnelHtml() : `<section class="hero" aria-labelledby="hero-title">
      ${hero ? `<div class="hero__shader" data-shader="${esc(hero.id)}" data-priority="high"></div>` : ''}
      <div class="hero__shade"></div>
      <div class="hero__content">
        <p class="hero__eyebrow mono"><span class="dot"></span>${esc(S.tagline || '')}</p>
        <h1 class="hero__title split" id="hero-title" data-hero tabindex="-1">${splitText(S.heroTitle || S.siteName)}</h1>
        <div class="hero__bottom">
          <p class="hero__sub reveal" data-hero style="--d:600ms">${esc(S.heroSubtitle || '')}</p>
          <div class="hero__scroll mono reveal" data-hero style="--d:750ms" aria-hidden="true"><span class="bar"></span>${T.scroll}</div>
          <div class="hero__count reveal" data-hero style="--d:900ms"><strong>${pad(state.shaders.length)}</strong><span class="mono">${T.liveShaders}</span></div>
        </div>
      </div>
    </section>`}

    <section class="intro" aria-label="Manifesto">
      <div class="intro__grid">
        <span class="section-index reveal" data-reveal>${T.manifesto}</span>
        <p class="intro__text" data-words>${words(S.introText)}</p>
      </div>
    </section>

    <section class="section featured" style="padding-top:0" aria-labelledby="sel-title">
      <div class="section-head">
        <div><span class="section-index">${T.selection}</span><h2 class="split" id="sel-title" data-reveal>${splitText(T.selectedTitle)}</h2></div>
        <a class="link-arrow" href="${href('/work')}" data-magnetic>${T.allShaders} ${ICON.arrow}</a>
      </div>
      <div class="featured__list">${feat.map(card).join('')}</div>
    </section>

    ${S.marqueeText ? `<section class="marquee" aria-hidden="true"><div class="marquee__track">${('<span class="marquee__item">' + mq + '</span>').repeat(4)}</div></section>` : ''}

    <section class="section index" aria-labelledby="idx-title">
      <div class="section-head">
        <div><span class="section-index">${T.index}</span><h2 class="split" id="idx-title" data-reveal>${splitText(T.collectionTitle)}</h2></div>
        <a class="link-arrow" href="${href('/explore')}" data-magnetic>${T.explore} 3D ${ICON.arrow}</a>
      </div>
      <div class="index__rows">
        ${state.shaders.map((s, i) => `
          <a class="row" href="${href('/work/' + s.slug)}" data-preview="${esc(s.id)}" data-cursor="${esc(T.open)}">
            <span class="row__num">${cartouche(s, i)}</span>
            <span class="row__title">${esc(s.title)}</span>
            <span class="row__tags">${tagsHtml(s.tags)}</span>
            <span class="row__year">${esc(s.year || '')}</span>
          </a>`).join('')}
      </div>
      <div class="float-preview" aria-hidden="true"></div>
    </section>
    ${footer()}`,
    mount(root) {
      const offTunnel = tunnel ? mountTunnel(root) : () => { };
      const shade = $('.hero__shade', root), content = $('.hero__content', root), heroEl = $('.hero', root);
      if (heroEl) fx.hooks.push(() => {
        const h = heroEl.offsetHeight, p = clamp(scroller.current / h);
        shade.style.opacity = (p * 0.85).toFixed(3);
        content.style.transform = `translate3d(0,${(scroller.current * 0.35).toFixed(1)}px,0)`;
        content.style.opacity = (1 - p * 1.3).toFixed(3);
      });
      // Floating preview of the index
      const fp = $('.float-preview', root);
      if (fp && stage.supported && !isTouch) {
        const view = stage.add({ el: fp, key: '', code: '', enabled: false, interactive: false });
        const st = { x: 0, y: 0, s: 0, ts: 0 };
        $$('.row', root).forEach(row => {
          row.addEventListener('pointerenter', () => {
            const s = byId(row.dataset.preview);
            if (!s) return;
            Object.assign(view, spec(s)); view.enabled = true; st.ts = 1;
          });
          row.addEventListener('pointerleave', () => { st.ts = 0; });
        });
        fx.hooks.push(() => {
          st.x = lerp(st.x, state.mouse.x, 0.12); st.y = lerp(st.y, state.mouse.y, 0.12);
          st.s = lerp(st.s, st.ts, 0.14);
          if (st.s < 0.01 && !st.ts) { view.enabled = false; fp.style.transform = 'scale(0)'; return; }
          const w = fp.offsetWidth, h = fp.offsetHeight;
          fp.style.transform = `translate3d(${(st.x - w / 2).toFixed(1)}px,${(st.y - h / 2).toFixed(1)}px,0) scale(${st.s.toFixed(3)})`;
        });
        return () => { stage.remove(view); offTunnel(); };
      }
      return offTunnel;
    },
    intro: heroIntro
  };
}
