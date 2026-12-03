import { esc, href, pad, splitText, cartouche, T, ICON } from '../util.js';
import { state, tagsHtml } from '../core.js';

export const featured = () => { const f = state.shaders.filter(s => s.featured); return f.length ? f : state.shaders.slice(0, 4); };
export const heroIntro = root => root.querySelectorAll('[data-hero]').forEach(el => el.classList.add('is-in'));

export function card(s, i) {
  return `
  <a class="fcard" href="${href('/work/' + s.slug)}" data-cursor="${esc(T.view)}" data-reveal data-id="${esc(s.id)}">
    <div class="fcard__media" data-clip>
      <div class="fcard__shader" data-shader="${esc(s.id)}" data-parallax="0.12"></div>
      <div class="fcard__cover"></div>
      <div class="fcard__frame"></div>
    </div>
    <div class="fcard__meta">
      <span class="fcard__num">${cartouche(s, i)}</span>
      <h3 class="fcard__title">${esc(s.title)}</h3>
      <span class="fcard__year">${esc(s.year || '')}</span>
      ${s.subtitle ? `<p class="fcard__sub">${esc(s.subtitle)}</p>` : ''}
      <div class="fcard__tags">${tagsHtml(s.tags)}${s.series ? `<span class="pill pill--series">${esc(s.series)}</span>` : ''}</div>
    </div>
  </a>`;
}

export function footer() {
  const S = state.settings;
  const socials = (S.socials || []).filter(x => x.label).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}<span class="sr-only"> (opens in a new tab)</span></a>`).join('');
  const hasProcess = state.shaders.some(s => s.process && s.process.length);
  return `
  <section class="section contact" id="contact" aria-labelledby="contact-title">
    <span class="section-index reveal" data-reveal>(${T.contact})</span>
    <h2 class="contact__title split" id="contact-title" data-reveal>${splitText(S.contactTitle || T.contact)}</h2>
    ${S.contactEmail ? `<a class="contact__mail reveal" data-reveal href="mailto:${esc(S.contactEmail)}" data-magnetic>${esc(S.contactEmail)} <span class="arrow">${ICON.ext}</span></a>` : ''}
    <footer class="footer">
      <nav aria-label="Footer"><h4>${T.navigation}</h4><a href="${href('/')}">${T.home}</a><a href="${href('/work')}">${T.work}</a><a href="${href('/explore')}">${T.explore}</a>${hasProcess ? `<a href="${href('/process')}">${T.process}</a>` : ''}<a href="${href('/about')}">${T.about}</a><a href="${href('/demo')}">${T.demo}</a></nav>
      <div><h4>${T.social}</h4>${socials || '<span class="mono">—</span>'}</div>
      <div><h4>Shaders</h4><span>${T.pieces(state.shaders.length)}</span><br><button class="totop link-reset" type="button">${T.top}</button></div>
    </footer>
    <div class="footer__giant" aria-hidden="true"><span class="split" data-reveal>${splitText(S.logoText || S.siteName || '')}</span></div>
    <div class="footer__bottom mono"><span>${esc(S.footerText || '')}</span><span>WebGL2 · GLSL ES 3.0</span></div>
  </section>`;
}
