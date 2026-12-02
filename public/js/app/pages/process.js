// Process page (6.9): making-of of the shaders that have intermediate steps.
import { esc, href, pad, splitText, rich, T, ICON } from '../util.js';
import { state } from '../core.js';
import { footer, heroIntro } from './common.js';

export default function process() {
  const S = state.settings;
  const list = state.shaders.filter(s => Array.isArray(s.process) && s.process.length);
  return {
    title: T.process + ' — ' + S.siteName,
    html: `
    <section class="page-head">
      <h1 class="split" data-hero tabindex="-1">${splitText('*Process*')}</h1>
      <p class="reveal" data-hero style="--d:400ms">How the pieces are built: intermediate versions, side by side with the final shader.</p>
    </section>
    <section class="process-list">
      ${list.map((s, i) => `
      <article class="process-item reveal" data-reveal>
        <a class="process-item__media" href="${href('/work/' + s.slug + '#process')}" data-clip data-cursor="${esc(T.open)}">
          <div class="process-item__shader" data-shader="${esc(s.id)}" data-parallax="0.08"></div>
        </a>
        <div class="process-item__body">
          <span class="section-index">${pad(i + 1)} — ${s.process.length + 1} steps</span>
          <h2><a href="${href('/work/' + s.slug + '#process')}">${esc(s.title)}</a></h2>
          <ol>${s.process.map(p => `<li><strong>${esc(p.title || '')}</strong> ${rich(p.text || '')}</li>`).join('')}</ol>
          <a class="link-arrow" href="${href('/work/' + s.slug + '#process')}">Compare the steps ${ICON.arrow}</a>
        </div>
      </article>`).join('') || '<p class="mono">No making-of yet.</p>'}
    </section>
    ${footer()}`,
    intro: heroIntro
  };
}
