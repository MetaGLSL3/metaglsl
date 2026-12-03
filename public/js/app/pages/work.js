// Work: tag / series filters, search and sort (6.7, 6.8)
import { $, $$, esc, pad, href, splitText, catalog, T } from '../util.js';
import { state, scroller, announce } from '../core.js';
import { card, footer, heroIntro } from './common.js';

export default function work() {
  const S = state.settings;
  const tags = {};
  state.shaders.forEach(s => (s.tags || []).forEach(t => tags[t] = (tags[t] || 0) + 1));
  const tagList = Object.entries(tags).sort((a, b) => b[1] - a[1]);
  const series = {};
  state.shaders.forEach(s => { if (s.series) series[s.series] = (series[s.series] || 0) + 1; });
  const seriesList = Object.entries(series);
  const q0 = new URLSearchParams(location.search);
  // timeline of the catalogue (11.13): works placed by date (code "1130 A" or creation date)
  const dated = state.shaders.map(s => {
    const c = catalog(s), d = s.createdAt ? new Date(s.createdAt) : null;
    const md = c ? [c.month, c.day] : d && !isNaN(+d) ? [d.getMonth() + 1, d.getDate()] : null;
    return md ? { s, c, x: (md[0] - 1) * 31 + md[1], label: c ? c.code : `${pad(md[1])}.${pad(md[0])}` } : null;
  }).filter(Boolean).sort((a, b) => a.x - b.x);
  const span = dated.length ? [dated[0].x, dated[dated.length - 1].x] : [0, 1];
  const timeline = dated.length >= 2 ? `
    <nav class="timeline" aria-label="${T.timeline}">
      <ol>${dated.map(d => `<li style="--at:${((d.x - span[0]) / Math.max(1, span[1] - span[0])).toFixed(4)}"><a href="${href('/work/' + d.s.slug)}" title="${esc(d.s.title)}"><span class="mono">${esc(d.label)}</span></a></li>`).join('')}</ol>
    </nav>` : '';
  return {
    title: T.work + ' — ' + S.siteName,
    html: `
    <section class="page-head">
      <h1 class="split" data-hero tabindex="-1">${splitText(T.work)}<sup>(${pad(state.shaders.length)})</sup></h1>
      <p class="reveal" data-hero style="--d:400ms">${T.workIntro}</p>
    </section>
    <div class="work-tools reveal" data-hero style="--d:550ms">
      <div class="filters" role="group" aria-label="Filter by technique">
        <button class="filter is-active" data-filter="*" aria-pressed="true">${T.all}<sup>${state.shaders.length}</sup></button>
        ${tagList.map(([t, n]) => `<button class="filter" data-filter="${esc(t)}" aria-pressed="false">${esc(t)}<sup>${n}</sup></button>`).join('')}
      </div>
      ${seriesList.length ? `<div class="filters filters--series" role="group" aria-label="${T.series}">
        <span class="mono filters__label">${T.series}</span>
        ${seriesList.map(([t, n]) => `<button class="filter" data-series="${esc(t)}" aria-pressed="false">${esc(t)}<sup>${n}</sup></button>`).join('')}
      </div>` : ''}
      <div class="work-search">
        <label class="sr-only" for="workSearch">${T.search}</label>
        <input id="workSearch" class="search-input" type="search" placeholder="${T.search}" autocomplete="off" value="${esc(q0.get('q') || '')}">
        <label class="sr-only" for="workSort">${T.sort}</label>
        <select id="workSort" class="sort-select">
          <option value="curated">${T.sortCurated}</option><option value="new">${T.sortNew}</option><option value="old">${T.sortOld}</option>
          <option value="az">${T.sortAZ}</option><option value="tech">${T.sortTech}</option>
        </select>
      </div>
    </div>
    ${timeline}
    <p class="grid-empty mono" hidden role="status">${T.noResult}</p>
    <div class="grid">${state.shaders.map(card).join('')}</div>
    ${footer()}`,
    mount(root) {
      const grid = $('.grid', root), cards = $$('.grid .fcard', root);
      const info = new Map(cards.map((c, i) => [c, state.shaders[i]]));
      const f = { tag: '*', series: q0.get('series') || '', q: q0.get('q') || '', sort: 'curated' };
      const apply = () => {
        const q = f.q.trim().toLowerCase();
        const order = [...cards];
        const key = s => s.createdAt || String(s.year || '');
        if (f.sort === 'new') order.sort((a, b) => key(info.get(b)).localeCompare(key(info.get(a))));
        if (f.sort === 'old') order.sort((a, b) => key(info.get(a)).localeCompare(key(info.get(b))));
        if (f.sort === 'az') order.sort((a, b) => info.get(a).title.localeCompare(info.get(b).title));
        if (f.sort === 'tech') order.sort((a, b) => ((info.get(a).tags || [])[0] || '~').localeCompare((info.get(b).tags || [])[0] || '~'));
        order.forEach(c => grid.appendChild(c));
        let k = 0;
        order.forEach(c => {
          const s = info.get(c);
          const hay = [s.title, s.subtitle, s.description, s.series, ...(s.tags || [])].join(' ').toLowerCase();
          const hide = (f.tag !== '*' && !(s.tags || []).includes(f.tag)) || (f.series && s.series !== f.series) || (q && !hay.includes(q));
          c.classList.toggle('is-filtered', hide);
          c.hidden = hide;
          if (!hide) c.classList.toggle('is-shift', k++ % 2 === 1);
        });
        $('.grid-empty', root).hidden = k > 0;
        scroller.measure();
        // screen readers hear how many shaders the filters leave (8.5)
        if (first) first = false; else { clearTimeout(said); said = setTimeout(() => announce(k ? T.results(k) : T.noResult), 350); }
      };
      let first = true, said = 0;
      $$('[data-filter]', root).forEach(b => b.addEventListener('click', () => {
        $$('[data-filter]', root).forEach(x => { x.classList.toggle('is-active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
        f.tag = b.dataset.filter; apply();
      }));
      $$('[data-series]', root).forEach(b => {
        if (b.dataset.series === f.series) { b.classList.add('is-active'); b.setAttribute('aria-pressed', 'true'); }
        b.addEventListener('click', () => {
          f.series = f.series === b.dataset.series ? '' : b.dataset.series;
          $$('[data-series]', root).forEach(x => { const on = x.dataset.series === f.series; x.classList.toggle('is-active', on); x.setAttribute('aria-pressed', String(on)); });
          apply();
        });
      });
      $('#workSearch', root).addEventListener('input', e => { f.q = e.target.value; apply(); });
      $('#workSort', root).addEventListener('change', e => { f.sort = e.target.value; apply(); });
      apply();
    },
    intro: heroIntro
  };
}
