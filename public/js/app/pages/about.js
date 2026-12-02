import { esc, pad, splitText, rich, T } from '../util.js';
import { state, byId } from '../core.js';
import { footer, heroIntro } from './common.js';

export default function about() {
  const S = state.settings;
  const hero = byId(S.heroShaderId) || state.shaders[0];
  const band = state.shaders.find(s => s.featured && s !== hero) || hero;
  const paras = String(S.aboutText || '').split(/\n\s*\n/).map(p => `<p>${rich(p.trim())}</p>`).join('');
  return {
    title: T.about + ' — ' + S.siteName,
    html: `
    <section class="about-hero">
      <span class="section-index reveal" data-hero>(${T.about})</span>
      <h1 class="split" data-hero tabindex="-1">${splitText(S.aboutTitle || T.about)}</h1>
    </section>
    ${band ? `<div class="about-band reveal" data-reveal data-clip><div class="about-band__shader" data-shader="${esc(band.id)}" data-parallax="0.15"></div></div>` : '<div style="height:6rem"></div>'}
    <section class="about-grid">
      <div><h2 class="section-index">${T.approach}</h2></div>
      <div class="about-text reveal" data-reveal>${paras}</div>
    </section>
    ${(S.aboutSkills || []).length ? `
    <section class="about-grid">
      <div><h2 class="section-index">${T.skills}</h2></div>
      <ul class="skills reveal" data-reveal>${S.aboutSkills.map((k, i) => `<li><span>${esc(k)}</span><span aria-hidden="true">${pad(i + 1)}</span></li>`).join('')}</ul>
    </section>` : ''}
    ${footer()}`,
    intro: heroIntro
  };
}
