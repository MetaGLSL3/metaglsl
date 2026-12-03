import { $, $$, clamp, lerp, esc, href, pad, splitText, words, cartouche, asset, T, ICON, isTouch } from '../util.js';
import { state, stage, byId, scroller, fx, tagsHtml, spec } from '../core.js';
import { card, footer, featured, heroIntro } from './common.js';

export default function home() {
  const S = state.settings;
  const hero = byId(S.heroShaderId) || state.shaders[0];
  const feat = featured();
  const mq = esc(S.marqueeText || '').replace(/·/g, '<span class="serif">✦</span>');
  // the index (catalogue raisonné): colour of each work, passes, span of years, series
  const colorOf = s => (Array.isArray(s.palette) && s.palette[0]) || s.accent || '';
  const passesOf = s => {
    const n = 1 + (s.buffers || []).filter(b => b.code && b.code.trim()).length + (s.cubeA && s.cubeA.code ? 1 : 0);
    return (n === 1 ? T.singlePass : T.passes_(n)) + (s.sound && s.sound.trim() ? ' · ♪' : '');
  };
  const years = state.shaders.map(s => +s.year).filter(Boolean);
  const span = years.length ? (Math.min(...years) === Math.max(...years) ? String(years[0]) : `${Math.min(...years)}–${Math.max(...years)}`) : '';
  const nSeries = new Set(state.shaders.map(s => s.series).filter(Boolean)).size;
  return {
    title: S.siteName,
    html: `
    <section class="hero" aria-labelledby="hero-title">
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
    </section>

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
        <div><span class="section-index">${T.index} <span class="index__count">— ${pad(state.shaders.length)} ${T.works}</span></span><h2 class="split" id="idx-title" data-reveal>${splitText(T.collectionTitle)}</h2></div>
        <a class="link-arrow" href="${href('/explore')}" data-magnetic>${T.explore} 3D ${ICON.arrow}</a>
      </div>
      <div class="index__legend mono" aria-hidden="true"><span>N°</span><span>${T.work}</span><span>${T.techniques}</span><span>${T.passesCol}</span><span>${T.year}</span></div>
      <ol class="index__rows">
        ${state.shaders.map((s, i) => `
          <li class="index__item" data-reveal style="--i:${i}${colorOf(s) ? `;--row-c:${esc(colorOf(s))}` : ''}">
            <a class="row" href="${href('/work/' + s.slug)}" data-preview="${esc(s.id)}">
              <span class="row__num">${cartouche(s, i)}</span>
              <span class="row__thumb" aria-hidden="true"${s.thumb ? ` style="background-image:url('${esc(asset(s.thumb))}')"` : ''}></span>
              <span class="row__main"><span class="row__title">${esc(s.title)}</span>${s.subtitle ? `<span class="row__sub">${esc(s.subtitle)}</span>` : ''}</span>
              <span class="row__tags">${tagsHtml(s.tags)}${s.series ? `<span class="pill pill--series">${esc(s.series)}</span>` : ''}</span>
              <span class="row__passes mono">${passesOf(s)}</span>
              <span class="row__year mono">${esc(s.year || '')}</span>
              <span class="row__go" aria-hidden="true">${ICON.arrow}</span>
            </a>
          </li>`).join('')}
      </ol>
      <div class="index__foot">
        <span class="mono">${T.pieces(state.shaders.length)}${nSeries ? ` · ${nSeries} ${T.series.toLowerCase()}` : ''}${span ? ` · ${span}` : ''}</span>
        <a class="link-arrow" href="${href('/work')}" data-magnetic>${T.allShaders} ${ICON.arrow}</a>
      </div>
      <div class="float-preview" aria-hidden="true"></div>
      <div class="float-frame" aria-hidden="true"><span class="float-frame__cap"></span></div>
    </section>
    ${footer()}`,
    mount(root) {
      const shade = $('.hero__shade', root), content = $('.hero__content', root), heroEl = $('.hero', root);
      fx.hooks.push(() => {
        const h = heroEl.offsetHeight, p = clamp(scroller.current / h);
        shade.style.opacity = (p * 0.85).toFixed(3);
        content.style.transform = `translate3d(0,${(scroller.current * 0.35).toFixed(1)}px,0)`;
        content.style.opacity = (1 - p * 1.3).toFixed(3);
      });
      // Floating preview of the index
      const fp = $('.float-preview', root), frame = $('.float-frame', root), cap = $('.float-frame__cap', root);
      if (fp && stage.supported && !isTouch) {
        // fixed to the window: out of the smooth-scroll container, whose transform would carry them away
        document.body.append(fp, frame);
        const view = stage.add({ el: fp, key: '', code: '', enabled: false, interactive: false });
        const st = { x: 0, y: 0, s: 0, ts: 0, cur: null };
        $$('.row', root).forEach((row, i) => {
          row.addEventListener('pointerenter', () => {
            const s = byId(row.dataset.preview);
            if (!s) return;
            if (st.cur !== s.id) {
              Object.assign(view, spec(s)); view.time = 0; st.cur = s.id;
              cap.innerHTML = `${cartouche(s, i)}<strong>${esc(s.title)}</strong><span class="float-frame__open">${T.open} ${ICON.arrow}</span>`;
              const c = row.parentElement.style.getPropertyValue('--row-c');
              if (c) frame.style.setProperty('--row-c', c); else frame.style.removeProperty('--row-c');
            }
            view.enabled = true; st.ts = 1;
          });
          row.addEventListener('pointerleave', () => { st.ts = 0; });
        });
        // the preview takes the place of the Techniques and Passes columns (they fade meanwhile),
        // and follows the cursor vertically: never under the title, nothing written over it
        const section = $('.index', root), tagCol = $('.index__legend span:nth-child(3)', root);
        fx.hooks.push(() => {
          const w = fp.offsetWidth, h = fp.offsetHeight;
          const col = tagCol ? tagCol.getBoundingClientRect().left : innerWidth * 0.55;
          const tx = clamp(col, 16, innerWidth - w - 16), ty = clamp(state.mouse.y - h / 2, 80, innerHeight - h - 64);
          section.classList.toggle('is-previewing', st.ts > 0);
          st.x = lerp(st.x || tx, tx, 0.14); st.y = lerp(st.y || ty, ty, 0.14);
          st.s = lerp(st.s, st.ts, 0.14);
          if (st.s < 0.01 && !st.ts) { view.enabled = false; fp.style.transform = frame.style.transform = 'scale(0)'; frame.classList.remove('is-on'); return; }
          const t = `translate3d(${st.x.toFixed(1)}px,${st.y.toFixed(1)}px,0) scale(${(0.86 + 0.14 * st.s).toFixed(3)})`;
          fp.style.transform = t; frame.style.transform = t;
          fp.style.opacity = frame.style.opacity = st.s.toFixed(3);
          frame.classList.toggle('is-on', st.ts > 0);
        });
        return () => { stage.remove(view); fp.remove(); frame.remove(); };
      }
    },
    intro: heroIntro
  };
}
