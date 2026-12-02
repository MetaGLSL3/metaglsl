/* ==========================================================================
   MetaGLSL — application publique
   Routeur SPA + transitions, smooth scroll, curseur, scène WebGL partagée.
   ========================================================================== */
(() => {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const isTouch = matchMedia('(hover: none), (pointer: coarse)').matches;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const ICON = {
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>',
    full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>',
    restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M7 17 17 7M8 7h9v9"/></svg>'
  };

  // ---------------------------------------------------------------- état
  const state = {
    data: null, settings: {}, shaders: [],
    route: null, cleanup: null, busy: false,
    mouse: { x: innerWidth / 2, y: innerHeight / 2 }
  };
  const byId = id => state.data.shaders.find(s => s.id === id);

  // ---------------------------------------------------------------- langues (EN / NO)
  const UI = {
    en: {
      locale: 'en-GB', home: 'Home', work: 'Work', about: 'About', contact: 'Contact',
      preloader: 'Compiling shaders', serverDown: 'Server not found — run “node server.js”',
      view: 'View', open: 'Open', next: 'Next', scroll: 'Scroll', liveShaders: 'Live shaders',
      manifesto: '(01) — Manifesto', selection: '(02) — Selection', selectedTitle: 'Selected *work*',
      allShaders: 'All shaders', index: '(03) — Index', collectionTitle: 'The whole *collection*',
      navigation: 'Navigation', social: 'Social',
      pieces: n => `${n} real-time pieces`, top: 'Back to top ↑',
      workIntro: 'Every thumbnail is the shader itself, computed live. Hover them, open them, play with the mouse.',
      all: 'All', pause: 'Pause (Space)', restart: 'Restart (R)', full: 'Fullscreen (F)', immerse: 'Immerse',
      hint: 'Esc to exit · Space to pause · ← → to navigate',
      year: 'Year', techniques: 'Techniques', author: 'Author', source: 'Source', lines: n => `${n} lines of GLSL`,
      original: 'View original ↗', interaction: 'Interaction', interactionText: 'Mouse: move / click on the image',
      copy: 'Copy code', copied: 'Copied ✓', showAll: 'Show all code', nextProject: 'Next project',
      approach: '(Approach)',
      skills: '(Expertise)', notFound: 'This shader doesn’t exist (yet).', backHome: 'Back to home'
    },
    no: {
      locale: 'nb-NO', home: 'Hjem', work: 'Arbeider', about: 'Om', contact: 'Kontakt',
      preloader: 'Kompilerer shadere', serverDown: 'Fant ikke serveren — kjør «node server.js»',
      view: 'Se', open: 'Åpne', next: 'Neste', scroll: 'Rull', liveShaders: 'Shadere live',
      manifesto: '(01) — Manifest', selection: '(02) — Utvalg', selectedTitle: 'Utvalgte *arbeider*',
      allShaders: 'Alle shadere', index: '(03) — Indeks', collectionTitle: 'Hele *samlingen*',
      navigation: 'Navigasjon', social: 'Sosiale medier',
      pieces: n => `${n} verk i sanntid`, top: 'Til toppen ↑',
      workIntro: 'Hvert miniatyrbilde er selve shaderen, beregnet live. Hold musepekeren over dem, åpne dem, lek med musen.',
      all: 'Alle', pause: 'Pause (Mellomrom)', restart: 'Start på nytt (R)', full: 'Fullskjerm (F)', immerse: 'Fordyp deg',
      hint: 'Esc for å avslutte · Mellomrom for pause · ← → for å navigere',
      year: 'År', techniques: 'Teknikker', author: 'Skaper', source: 'Kilde', lines: n => `${n} linjer GLSL`,
      original: 'Se originalen ↗', interaction: 'Interaksjon', interactionText: 'Mus: beveg / klikk på bildet',
      copy: 'Kopier koden', copied: 'Kopiert ✓', showAll: 'Vis all kode', nextProject: 'Neste prosjekt',
      approach: '(Tilnærming)',
      skills: '(Kompetanse)', notFound: 'Denne shaderen finnes ikke (ennå).', backHome: 'Tilbake til forsiden'
    }
  };
  const LANGS = ['en', 'no'];
  let lang = 'en', T = UI.en;
  // '/no/work' -> ['no', '/work'] ; '/work' -> ['en', '/work']
  // Sous-dossier de publication (GitHub Pages : /nom-du-depot), injecté par build.js
  const SITE = window.METAGLSL || {};
  const BASE = (SITE.base || '').replace(/\/+$/, '');
  const asset = p => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//')) ? BASE + p : p;
  const splitLang = p => {
    if (BASE && (p === BASE || p.startsWith(BASE + '/'))) p = p.slice(BASE.length) || '/';
    const m = p.match(/^\/no(\/.*)?$/);
    return m ? ['no', m[1] || '/'] : ['en', p];
  };
  const withLang = (l, p) => BASE + (l === 'no' ? '/no' + (p === '/' ? '' : p) : p);
  const href = p => { const [path, hash] = p.split('#'); return esc(withLang(lang, path || '/') + (hash ? '#' + hash : '')); };
  // valeur traduisible : chaîne simple ou { en, no }
  const tr = v => (v && typeof v === 'object' && !Array.isArray(v)) ? (v[lang] || v.en || v.no || '') : v;
  function localize() {
    const raw = state.data.settings || {};
    state.settings = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, tr(v)]));
    state.shaders = (state.data.shaders || []).filter(s => s.published !== false)
      .map(s => ({ ...s, title: tr(s.title), subtitle: tr(s.subtitle), description: tr(s.description) }));
  }
  function setLang(l) {
    lang = l; T = UI[l];
    document.documentElement.lang = l === 'no' ? 'nb' : 'en';
    try { localStorage.setItem('lang', l); } catch { }
    localize();
    applySettings();
    renderChrome();
  }
  function renderChrome() {
    $('.nav__links').innerHTML = [['/work', T.work, `<sup class="nav__count">${pad(state.shaders.length)}</sup>`], ['/about', T.about, ''], ['/#contact', T.contact, '']]
      .map(([p, l, x]) => `<a href="${href(p)}" data-magnetic><span class="roll" data-text="${esc(l)}">${esc(l)}</span>${x}</a>`).join('');
    $('.menu__links').innerHTML = [['/', T.home], ['/work', T.work], ['/about', T.about], ['/#contact', T.contact]]
      .map(([p, l], i) => `<li><a href="${href(p)}"><span class="menu__num mono">0${i + 1}</span>${esc(l)}</a></li>`).join('');
    $('.nav__logo').setAttribute('href', withLang(lang, '/'));
    bindMagnets($('.nav'));
  }
  function updateLangSwitch(route) {
    $$('[data-lang-switch]').forEach(el => {
      el.innerHTML = LANGS.map(l => `<a href="${esc(withLang(l, route))}" hreflang="${l === 'no' ? 'nb' : 'en'}" class="${l === lang ? 'is-active' : ''}">${l.toUpperCase()}</a>`).join('<span>/</span>');
    });
    LANGS.forEach(l => {
      let ln = document.head.querySelector(`link[data-alt="${l}"]`);
      if (!ln) { ln = document.createElement('link'); ln.rel = 'alternate'; ln.hreflang = l === 'no' ? 'nb' : 'en'; ln.dataset.alt = l; document.head.appendChild(ln); }
      ln.href = location.origin + withLang(l, route);
    });
  }

  // ---------------------------------------------------------------- scène
  const canvas = $('#stage');
  const stage = new ShaderStage(canvas, { fixed: true, maxDpr: 1.5, clearColor: [11 / 255, 11 / 255, 12 / 255, 1] });
  if (!stage.supported) document.documentElement.classList.add('no-webgl');

  function attachShaders(root) {
    $$('[data-shader]', root).forEach(el => {
      const s = byId(el.dataset.shader);
      if (!s) return;
      if (!stage.supported) {
        el.style.background = `radial-gradient(120% 90% at 30% 20%, ${s.color || '#555'}, transparent 60%), radial-gradient(90% 90% at 80% 90%, ${s.color || '#333'}55, #0b0b0c)`;
        return;
      }
      el._view = stage.add({ el, key: s.id, code: s.code, channels: s.channels || [], clip: el.closest('[data-clip]') });
    });
  }

  // ---------------------------------------------------------------- texte
  function splitText(str) {
    let i = 0;
    return String(str || '').split('\n').map(line => {
      const parts = line.split(/(\*[^*]+\*)/g).filter(Boolean);
      const inner = parts.map(part => {
        const serif = part.length > 2 && part.startsWith('*') && part.endsWith('*');
        const txt = serif ? part.slice(1, -1) : part;
        const words = txt.split(/(\s+)/).map(w => {
          if (!w) return '';
          if (/^\s+$/.test(w)) return ' ';
          return '<span class="split-word" style="display:inline-block;white-space:nowrap">' +
            [...w].map(c => `<span class="split-char" style="--i:${i++}">${esc(c)}</span>`).join('') + '</span>';
        }).join('');
        return serif ? `<span class="serif">${words}</span>` : words;
      }).join('');
      return `<span class="split-line">${inner || '&nbsp;'}</span>`;
    }).join('');
  }
  const plain = s => esc(String(s || '').replace(/\*/g, ''));
  const rich = s => esc(s).replace(/\*([^*]+)\*/g, '<span class="serif">$1</span>').replace(/\n/g, '<br>');
  const words = s => String(s || '').split(/\s+/).filter(Boolean).map(w => `<span class="w">${esc(w)}</span>`).join(' ');

  // Surlignage GLSL
  const GLSL_K = /\b(void|in|out|inout|uniform|const|return|for|while|do|if|else|break|continue|discard|struct|true|false|precision|highp|mediump|lowp)\b/;
  const GLSL_T = /\b(float|int|uint|bool|[biu]?vec[234]|mat[234](x[234])?|sampler[23]D|samplerCube)\b/;
  const GLSL_F = /\b(sin|cos|tan|asin|acos|atan|pow|exp|exp2|log|log2|sqrt|inversesqrt|abs|sign|floor|ceil|fract|mod|min|max|clamp|mix|step|smoothstep|length|distance|dot|cross|normalize|reflect|refract|texture|texture2D|textureLod|texelFetch|dFdx|dFdy|fwidth|round|trunc|transpose|inverse|mainImage)\b/;
  const GLSL_U = /\b(iTime|iResolution|iMouse|iFrame|iTimeDelta|iFrameRate|iDate|iChannel[0-3]|iChannelResolution|iChannelTime|iSampleRate|fragCoord|fragColor)\b/;
  function highlight(code) {
    const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(#\w+)|(\b\d+\.?\d*(?:[eE][+-]?\d+)?\b|\.\d+\b)|\b([A-Za-z_]\w*)\b/g;
    let out = '', last = 0, m;
    while ((m = re.exec(code))) {
      out += esc(code.slice(last, m.index));
      const t = m[0];
      let cls = '';
      if (m[1]) cls = 'c'; else if (m[2]) cls = 'p'; else if (m[3]) cls = 'n';
      else if (GLSL_U.test(t)) cls = 'u'; else if (GLSL_T.test(t)) cls = 't'; else if (GLSL_K.test(t)) cls = 'k'; else if (GLSL_F.test(t)) cls = 'f';
      out += cls ? `<span class="tk-${cls}">${esc(t)}</span>` : esc(t);
      last = re.lastIndex;
    }
    out += esc(code.slice(last));
    // découpe en lignes (les commentaires multi-lignes sont refermés/rouverts)
    return out.split('\n').map(l => `<span class="ln">${l || ' '}</span>`).join('');
  }

  // ---------------------------------------------------------------- smooth scroll
  const scroller = {
    native: isTouch || reduced,
    el: $('#scroll'), page: $('#page'),
    current: 0, target: 0, velocity: 0, lastDir: 0,
    init() {
      if (this.native) document.documentElement.classList.add('native-scroll');
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      new ResizeObserver(() => this.measure()).observe(this.page);
      addEventListener('resize', () => this.measure());
    },
    measure() { if (!this.native) document.body.style.height = this.page.scrollHeight + 'px'; },
    update() {
      this.target = scrollY;
      const prev = this.current;
      if (this.native) this.current = this.target;
      else {
        this.current = lerp(this.current, this.target, 0.085);
        if (Math.abs(this.target - this.current) < 0.05) this.current = this.target;
        this.el.style.transform = `translate3d(0,${-this.current.toFixed(2)}px,0)`;
      }
      this.velocity = this.current - prev;
      if (Math.abs(this.velocity) > 0.5) this.lastDir = Math.sign(this.velocity);
    },
    to(y, immediate) {
      if (immediate) { this.measure(); scrollTo(0, y); this.current = this.target = y; this.update(); }
      else scrollTo({ top: y, behavior: this.native ? 'smooth' : 'instant' });
    },
    offsetOf(el) { return el.getBoundingClientRect().top + this.current; }
  };

  // ---------------------------------------------------------------- curseur
  const cursor = {
    el: $('.cursor'), ring: $('.cursor__ring'), dot: $('.cursor__dot'), label: $('.cursor__label'),
    x: innerWidth / 2, y: innerHeight / 2, rx: innerWidth / 2, ry: innerHeight / 2,
    init() {
      if (isTouch) return;
      document.documentElement.classList.add('has-cursor');
      addEventListener('pointermove', e => { this.x = e.clientX; this.y = e.clientY; this.el.classList.remove('is-hidden'); });
      addEventListener('pointerdown', () => this.el.classList.add('is-down'));
      addEventListener('pointerup', () => this.el.classList.remove('is-down'));
      document.addEventListener('pointerleave', () => this.el.classList.add('is-hidden'));
      document.addEventListener('pointerover', e => {
        const v = e.target.closest('[data-cursor]');
        const l = e.target.closest('a, button, [data-hover]');
        this.el.classList.toggle('is-view', !!v);
        this.el.classList.toggle('is-link', !v && !!l);
        if (v) this.label.textContent = v.dataset.cursor;
      });
    },
    update() {
      if (isTouch) return;
      this.rx = lerp(this.rx, this.x, 0.18); this.ry = lerp(this.ry, this.y, 0.18);
      this.dot.style.transform = `translate3d(${this.x}px,${this.y}px,0)`;
      this.ring.style.transform = `translate3d(${this.rx}px,${this.ry}px,0)`;
    }
  };
  // ---------------------------------------------------------------- magnétisme
  const magnets = new Set();
  function bindMagnets(root = document) {
    if (isTouch) return;
    $$('[data-magnetic]', root).forEach(el => {
      if (el._mag) return;
      el._mag = { x: 0, y: 0, tx: 0, ty: 0 };
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        el._mag.tx = (e.clientX - (r.left + r.width / 2)) * 0.3;
        el._mag.ty = (e.clientY - (r.top + r.height / 2)) * 0.4;
      });
      el.addEventListener('pointerleave', () => { el._mag.tx = 0; el._mag.ty = 0; });
      magnets.add(el);
    });
  }
  function updateMagnets() {
    for (const el of magnets) {
      if (!el.isConnected) { magnets.delete(el); continue; }
      const m = el._mag;
      m.x = lerp(m.x, m.tx, 0.15); m.y = lerp(m.y, m.ty, 0.15);
      if (Math.abs(m.x) < .01 && Math.abs(m.y) < .01 && !m.tx && !m.ty) { if (el.style.transform) el.style.transform = ''; continue; }
      el.style.transform = `translate3d(${m.x.toFixed(2)}px,${m.y.toFixed(2)}px,0)`;
    }
  }

  // ---------------------------------------------------------------- révélations
  let revealObserver;
  function observeReveals(root) {
    revealObserver?.disconnect();
    revealObserver = new IntersectionObserver(entries => {
      entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('is-in'); revealObserver.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.01 });
    $$('[data-reveal]', root).forEach(el => revealObserver.observe(el));
  }

  // ---------------------------------------------------------------- effets frame
  const fx = { parallax: [], words: [], marquees: [], counters: [], hooks: [] };
  function collectFx(root) {
    fx.parallax = $$('[data-parallax]', root).map(el => ({ el, k: parseFloat(el.dataset.parallax) || 0.1, s: 1, ts: 1 }));
    fx.parallax.forEach(p => {
      const card = p.el.closest('.fcard, .next');
      if (card && !isTouch) { card.addEventListener('pointerenter', () => p.ts = 1.07); card.addEventListener('pointerleave', () => p.ts = 1); }
    });
    fx.words = $$('[data-words]', root).map(el => ({ el, w: $$('.w', el) }));
    fx.marquees = $$('.marquee__track', root).map(el => ({ el, x: 0 }));
    fx.counters = $$('[data-count]', root).map(el => ({ el, to: parseFloat(el.dataset.count), v: 0, on: false }));
    fx.hooks = [];
  }
  function updateFx() {
    const vh = innerHeight;
    for (const p of fx.parallax) {
      const r = p.el.parentElement.getBoundingClientRect();
      if (r.bottom < -200 || r.top > vh + 200) continue;
      const c = (r.top + r.height / 2 - vh / 2) / vh;
      p.s = lerp(p.s, p.ts, 0.08);
      p.el.style.transform = `translate3d(0,${(c * p.k * 100).toFixed(2)}%,0) scale(${p.s.toFixed(4)})`;
    }
    for (const w of fx.words) {
      const r = w.el.getBoundingClientRect();
      const prog = clamp((vh * 0.85 - r.top) / (r.height + vh * 0.25));
      const n = Math.round(prog * w.w.length);
      w.w.forEach((s, i) => s.classList.toggle('on', i < n));
    }
    for (const m of fx.marquees) {
      const half = m.el.scrollWidth / 2;
      m.x -= 0.6 + Math.abs(scroller.velocity) * 0.25;
      if (half && -m.x >= half) m.x += half;
      m.el.style.transform = `translate3d(${m.x.toFixed(2)}px,0,0)`;
    }
    for (const c of fx.counters) {
      if (!c.on) { const r = c.el.getBoundingClientRect(); if (r.top < vh * 0.9) c.on = true; else continue; }
      c.v = lerp(c.v, c.to, 0.05);
      c.el.textContent = Math.round(c.v >= c.to - 0.5 ? c.to : c.v).toLocaleString(T.locale);
    }
    fx.hooks.forEach(h => h());
  }

  // ---------------------------------------------------------------- nav
  const nav = $('.nav');
  function updateNav() {
    const hide = scroller.current > innerHeight * 0.8 && scroller.lastDir > 0 && !document.body.classList.contains('menu-open');
    nav.classList.toggle('is-hidden', hide);
  }

  // ---------------------------------------------------------------- gabarits
  const tagsHtml = tags => (tags || []).map(t => `<span class="pill">${esc(t)}</span>`).join('');
  const featured = () => { const f = state.shaders.filter(s => s.featured); return f.length ? f : state.shaders.slice(0, 4); };

  function card(s, i) {
    return `
    <a class="fcard" href="${href('/work/' + s.slug)}" data-cursor="${esc(T.view)}" data-reveal>
      <div class="fcard__media" data-clip>
        <div class="fcard__shader" data-shader="${esc(s.id)}" data-parallax="0.12"></div>
        <div class="fcard__cover"></div>
        <div class="fcard__frame"></div>
      </div>
      <div class="fcard__meta">
        <span class="fcard__num">${pad(i + 1)}</span>
        <h3 class="fcard__title">${esc(s.title)}</h3>
        <span class="fcard__year">${esc(s.year || '')}</span>
        ${s.subtitle ? `<p class="fcard__sub">${esc(s.subtitle)}</p>` : ''}
        <div class="fcard__tags">${tagsHtml(s.tags)}</div>
      </div>
    </a>`;
  }

  function footer() {
    const S = state.settings;
    const socials = (S.socials || []).filter(x => x.label).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join('');
    return `
    <section class="section contact" id="contact">
      <span class="section-index reveal" data-reveal>(${T.contact})</span>
      <h2 class="contact__title split" data-reveal>${splitText(S.contactTitle || T.contact)}</h2>
      ${S.contactEmail ? `<a class="contact__mail reveal" data-reveal href="mailto:${esc(S.contactEmail)}" data-magnetic>${esc(S.contactEmail)} <span class="arrow">${ICON.ext}</span></a>` : ''}
      <div class="footer">
        <div><h4>${T.navigation}</h4><a href="${href('/')}">${T.home}</a><a href="${href('/work')}">${T.work}</a><a href="${href('/about')}">${T.about}</a></div>
        <div><h4>${T.social}</h4>${socials || '<span class="mono">—</span>'}</div>
        <div><h4>Shaders</h4><span>${T.pieces(state.shaders.length)}</span><br><a class="totop" data-hover>${T.top}</a></div>
      </div>
      <div class="footer__giant" aria-hidden="true"><span class="split" data-reveal>${splitText(S.logoText || S.siteName || '')}</span></div>
      <div class="footer__bottom mono"><span>${esc(S.footerText || '')}</span><span>WebGL2 · GLSL ES 3.0</span></div>
    </section>`;
  }

  const pages = {
    home() {
      const S = state.settings;
      const hero = byId(S.heroShaderId) || state.shaders[0];
      const feat = featured();
      const mq = esc(S.marqueeText || '').replace(/·/g, '<span class="serif">✦</span>');
      return {
        title: S.siteName,
        html: `
        <section class="hero">
          ${hero ? `<div class="hero__shader" data-shader="${esc(hero.id)}"></div>` : ''}
          <div class="hero__shade"></div>
          <div class="hero__content">
            <p class="hero__eyebrow mono"><span class="dot"></span>${esc(S.tagline || '')}</p>
            <h1 class="hero__title split" data-hero>${splitText(S.heroTitle || S.siteName)}</h1>
            <div class="hero__bottom">
              <p class="hero__sub reveal" data-hero style="--d:600ms">${esc(S.heroSubtitle || '')}</p>
              <div class="hero__scroll mono reveal" data-hero style="--d:750ms"><span class="bar"></span>${T.scroll}</div>
              <div class="hero__count reveal" data-hero style="--d:900ms"><strong>${pad(state.shaders.length)}</strong><span class="mono">${T.liveShaders}</span></div>
            </div>
          </div>
        </section>

        <section class="intro">
          <div class="intro__grid">
            <span class="section-index reveal" data-reveal>${T.manifesto}</span>
            <p class="intro__text" data-words>${words(S.introText)}</p>
          </div>
        </section>

        <section class="section featured" style="padding-top:0">
          <div class="section-head">
            <div><span class="section-index">${T.selection}</span><h2 class="split" data-reveal>${splitText(T.selectedTitle)}</h2></div>
            <a class="link-arrow" href="${href('/work')}" data-magnetic>${T.allShaders} ${ICON.arrow}</a>
          </div>
          <div class="featured__list">${feat.map(card).join('')}</div>
        </section>

        ${S.marqueeText ? `<section class="marquee" aria-hidden="true"><div class="marquee__track">${('<span class="marquee__item">' + mq + '</span>').repeat(4)}</div></section>` : ''}

        <section class="section index">
          <div class="section-head">
            <div><span class="section-index">${T.index}</span><h2 class="split" data-reveal>${splitText(T.collectionTitle)}</h2></div>
          </div>
          <div class="index__rows">
            ${state.shaders.map((s, i) => `
              <a class="row" href="${href('/work/' + s.slug)}" data-preview="${esc(s.id)}" data-cursor="${esc(T.open)}">
                <span class="row__num">${pad(i + 1)}</span>
                <span class="row__title">${esc(s.title)}</span>
                <span class="row__tags">${tagsHtml(s.tags)}</span>
                <span class="row__year">${esc(s.year || '')}</span>
              </a>`).join('')}
          </div>
          <div class="float-preview"></div>
        </section>
        ${footer()}`,
        mount(root) {
          // Hero : assombrissement + parallaxe du contenu
          const shade = $('.hero__shade', root), content = $('.hero__content', root), heroEl = $('.hero', root);
          fx.hooks.push(() => {
            const h = heroEl.offsetHeight, p = clamp(scroller.current / h);
            shade.style.opacity = (p * 0.85).toFixed(3);
            content.style.transform = `translate3d(0,${(scroller.current * 0.35).toFixed(1)}px,0)`;
            content.style.opacity = (1 - p * 1.3).toFixed(3);
          });
          // Aperçu flottant de l'index
          const fp = $('.float-preview', root);
          if (fp && stage.supported && !isTouch) {
            const view = stage.add({ el: fp, key: '', code: '', enabled: false });
            const st = { x: 0, y: 0, s: 0, ts: 0 };
            $$('.row', root).forEach(row => {
              row.addEventListener('pointerenter', () => {
                const s = byId(row.dataset.preview);
                if (!s) return;
                view.key = s.id; view.code = s.code; view.channels = s.channels || []; view.enabled = true; st.ts = 1;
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
            return () => stage.remove(view);
          }
        },
        intro(root) { $$('[data-hero]', root).forEach(el => el.classList.add('is-in')); }
      };
    },

    work() {
      const S = state.settings;
      const tags = {};
      state.shaders.forEach(s => (s.tags || []).forEach(t => tags[t] = (tags[t] || 0) + 1));
      const tagList = Object.entries(tags).sort((a, b) => b[1] - a[1]);
      return {
        title: T.work + ' — ' + S.siteName,
        html: `
        <section class="page-head">
          <h1 class="split" data-hero>${splitText(T.work)}<sup>(${pad(state.shaders.length)})</sup></h1>
          <p class="reveal" data-hero style="--d:400ms">${T.workIntro}</p>
        </section>
        <div class="filters reveal" data-hero style="--d:550ms">
          <button class="filter is-active" data-filter="*">${T.all}<sup>${state.shaders.length}</sup></button>
          ${tagList.map(([t, n]) => `<button class="filter" data-filter="${esc(t)}">${esc(t)}<sup>${n}</sup></button>`).join('')}
        </div>
        <div class="grid">${state.shaders.map(card).join('')}</div>
        ${footer()}`,
        mount(root) {
          const cards = $$('.grid .fcard', root);
          const layout = () => { let k = 0; cards.forEach(c => { if (!c.classList.contains('is-filtered')) c.classList.toggle('is-shift', k++ % 2 === 1); }); };
          layout();
          $$('.filter', root).forEach(b => b.addEventListener('click', () => {
            $$('.filter', root).forEach(x => x.classList.toggle('is-active', x === b));
            const f = b.dataset.filter;
            cards.forEach((c, i) => {
              const s = state.shaders[i];
              c.classList.toggle('is-filtered', f !== '*' && !(s.tags || []).includes(f));
            });
            layout();
            scroller.measure();
          }));
        },
        intro(root) { $$('[data-hero]', root).forEach(el => el.classList.add('is-in')); }
      };
    },

    detail(slug) {
      const S = state.settings;
      const i = state.shaders.findIndex(s => s.slug === slug);
      if (i < 0) return pages.notfound();
      const s = state.shaders[i];
      const next = state.shaders[(i + 1) % state.shaders.length];
      const prev = state.shaders[(i - 1 + state.shaders.length) % state.shaders.length];
      const lines = (s.code || '').split('\n').length;
      return {
        title: s.title + ' — ' + S.siteName,
        html: `
        <section class="detail-hero">
          <div class="detail-hero__shader" data-shader="${esc(s.id)}" id="mainShader"></div>
          <div class="detail-hero__ui">
            <div class="detail-top mono">
              <a class="back" href="${href('/work')}" data-magnetic>${ICON.back} ${T.work}</a>
              <span>${pad(i + 1)} / ${pad(state.shaders.length)}</span>
            </div>
            <div>
              <h1 class="detail-title split" data-hero>${splitText(s.title)}</h1>
              <div class="detail-bar">
                <p class="detail-sub reveal" data-hero style="--d:500ms">${esc(s.subtitle || '')}</p>
                <div class="controls reveal" data-hero style="--d:650ms">
                  <button class="ctrl" data-act="pause" title="${T.pause}">${ICON.pause}</button>
                  <button class="ctrl" data-act="restart" title="${T.restart}">${ICON.restart}</button>
                  <button class="ctrl is-accent" data-act="full" title="${T.full}">${ICON.full}<span>${T.immerse}</span></button>
                </div>
              </div>
            </div>
            <div class="detail-hint-wrap"><span class="detail-hint">${T.hint}</span></div>
          </div>
        </section>

        <section class="detail-info">
          <p class="detail-desc reveal" data-reveal>${rich(s.description || '')}</p>
          <ul class="meta reveal" data-reveal style="--d:150ms">
            <li><span class="k">${T.year}</span><span>${esc(s.year || '—')}</span></li>
            <li><span class="k">${T.techniques}</span><span>${tagsHtml(s.tags) || '—'}</span></li>
            ${s.author ? `<li><span class="k">${T.author}</span><span>${esc(s.author)}</span></li>` : ''}
            <li><span class="k">${T.source}</span><span>${T.lines(lines)}</span></li>
            ${s.shadertoyUrl ? `<li><span class="k">Shadertoy</span><span><a href="${esc(s.shadertoyUrl)}" target="_blank" rel="noopener">${T.original}</a></span></li>` : ''}
            <li><span class="k">${T.interaction}</span><span>${T.interactionText}</span></li>
          </ul>
        </section>

        <section class="code">
          <div class="code__head">
            <span class="mono">(Source) — mainImage.glsl</span>
            <button class="link-arrow" data-act="copy">${ICON.copy}<span>${T.copy}</span></button>
          </div>
          <div class="code__box reveal" data-reveal>
            <pre><code>${highlight(s.code || '')}</code></pre>
            ${lines > 26 ? `<div class="code__fade"><button class="link-arrow" data-act="expand" style="background:var(--bg)">${T.showAll}</button></div>` : ''}
          </div>
        </section>

        <a class="next" href="${href('/work/' + next.slug)}" data-cursor="${esc(T.next)}" data-clip>
          <div class="next__shader" data-shader="${esc(next.id)}" data-parallax="0.1"></div>
          <div class="next__shade"></div>
          <div class="next__ui">
            <div class="next__label mono"><span>${T.nextProject}</span><span>${pad((i + 1) % state.shaders.length + 1)}</span></div>
            <h2 class="next__title">${esc(next.title)}</h2>
          </div>
        </a>
        ${footer()}`,
        mount(root) {
          const el = $('#mainShader', root);
          const view = el._view;
          const pauseBtn = $('[data-act="pause"]', root);
          const togglePause = () => {
            if (!view) return;
            view.paused = !view.paused;
            pauseBtn.innerHTML = view.paused ? ICON.play : ICON.pause;
          };
          const restart = () => { if (view) { view.time = 0; view.frame = 0; } };
          const full = async () => {
            if (document.fullscreenElement) return document.exitFullscreen();
            scroller.to(0, true);
            try { await document.documentElement.requestFullscreen(); } catch { }
            document.body.classList.add('is-immersive');
          };
          const onFs = () => { if (!document.fullscreenElement) document.body.classList.remove('is-immersive'); };
          document.addEventListener('fullscreenchange', onFs);
          let idleT;
          const idle = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 2200); };
          addEventListener('pointermove', idle);

          root.addEventListener('click', e => {
            const b = e.target.closest('[data-act]');
            if (!b) return;
            const a = b.dataset.act;
            if (a === 'pause') togglePause();
            if (a === 'restart') restart();
            if (a === 'full') full();
            if (a === 'expand') { b.closest('.code__box').classList.add('is-open'); setTimeout(() => scroller.measure(), 1000); }
            if (a === 'copy') {
              navigator.clipboard?.writeText(s.code || '').then(() => {
                const sp = $('span', b); sp.textContent = T.copied; setTimeout(() => sp.textContent = T.copy, 1800);
              });
            }
          });
          const keys = e => {
            if (e.target.closest('input, textarea')) return;
            if (e.code === 'Space') { e.preventDefault(); togglePause(); }
            else if (e.key === 'f' || e.key === 'F') full();
            else if (e.key === 'r' || e.key === 'R') restart();
            else if (e.key === 'ArrowRight') navigate(withLang(lang, '/work/' + next.slug));
            else if (e.key === 'ArrowLeft') navigate(withLang(lang, '/work/' + prev.slug));
          };
          addEventListener('keydown', keys);
          return () => {
            removeEventListener('keydown', keys);
            removeEventListener('pointermove', idle);
            document.removeEventListener('fullscreenchange', onFs);
            document.body.classList.remove('is-immersive', 'idle');
            if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
          };
        },
        intro(root) { $$('[data-hero]', root).forEach(el => el.classList.add('is-in')); }
      };
    },

    about() {
      const S = state.settings;
      const hero = byId(S.heroShaderId) || state.shaders[0];
      const band = state.shaders.find(s => s.featured && s !== hero) || hero;
      const paras = String(S.aboutText || '').split(/\n\s*\n/).map(p => `<p>${rich(p.trim())}</p>`).join('');
      return {
        title: T.about + ' — ' + S.siteName,
        html: `
        <section class="about-hero">
          <span class="section-index reveal" data-hero>(${T.about})</span>
          <h1 class="split" data-hero>${splitText(S.aboutTitle || T.about)}</h1>
        </section>
        ${band ? `<div class="about-band reveal" data-reveal data-clip><div class="about-band__shader" data-shader="${esc(band.id)}" data-parallax="0.15"></div></div>` : '<div style="height:6rem"></div>'}
        <section class="about-grid">
          <div><span class="section-index">${T.approach}</span></div>
          <div class="about-text reveal" data-reveal>${paras}</div>
        </section>
        ${(S.aboutSkills || []).length ? `
        <section class="about-grid">
          <div><span class="section-index">${T.skills}</span></div>
          <ul class="skills reveal" data-reveal>${S.aboutSkills.map((k, i) => `<li><span>${esc(k)}</span><span>${pad(i + 1)}</span></li>`).join('')}</ul>
        </section>` : ''}
        ${footer()}`,
        intro(root) { $$('[data-hero]', root).forEach(el => el.classList.add('is-in')); }
      };
    },

    notfound() {
      return {
        title: '404 — ' + state.settings.siteName,
        html: `<section class="empty"><h1 class="split" data-hero>${splitText('4*0*4')}</h1><p class="mono">${T.notFound}</p><div><a class="link-arrow" href="${href('/')}">${T.backHome} ${ICON.arrow}</a></div></section>`,
        intro(root) { $$('[data-hero]', root).forEach(el => el.classList.add('is-in')); }
      };
    }
  };

  function resolve(path) {
    path = path.replace(/\/+$/, '') || '/';
    if (path === '/') return pages.home();
    if (path === '/work') return pages.work();
    if (path === '/about') return pages.about();
    const m = path.match(/^\/work\/([^/]+)$/);
    if (m) return pages.detail(decodeURIComponent(m[1]));
    return pages.notfound();
  }

  // ---------------------------------------------------------------- rendu de page
  function renderPage(path) {
    state.route = path;
    updateLangSwitch(path);
    if (state.cleanup) { try { state.cleanup(); } catch (e) { console.error(e); } state.cleanup = null; }
    stage.clear();
    magnets.forEach(m => { if (!m.closest('.nav')) magnets.delete(m); });
    const page = resolve(path);
    state.page = page;
    document.title = String(page.title || state.settings.siteName || '').replace(/\*/g, '');
    scroller.page.innerHTML = page.html;
    attachShaders(scroller.page);
    collectFx(scroller.page);
    bindMagnets(scroller.page);
    const c = page.mount?.(scroller.page);
    const totop = $('.totop', scroller.page);
    totop?.addEventListener('click', () => scroller.to(0));
    state.cleanup = c || null;
    scroller.to(0, true);
    return page;
  }
  function startPage(page) {
    page.intro?.(scroller.page);
    observeReveals(scroller.page);
  }

  // Attend que les shaders visibles soient compilés (quelques frames max)
  async function warm(maxMs = 900) {
    const t0 = performance.now();
    while (performance.now() - t0 < maxMs) {
      if (stage.warmup() >= 1) break;
      // rAF peut être suspendu (onglet en arrière-plan) : ne jamais bloquer la navigation
      await Promise.race([new Promise(r => requestAnimationFrame(r)), wait(50)]);
    }
  }

  async function navigate(url, push = true) {
    const u = new URL(url, location.origin);
    const samePath = u.pathname.replace(/\/+$/, '') === location.pathname.replace(/\/+$/, '');
    document.body.classList.remove('menu-open');
    if (samePath && u.hash) {
      if (push) history.pushState({}, '', u.pathname + u.hash);
      const t = $(u.hash, scroller.page);
      if (t) scroller.to(scroller.offsetOf(t));
      return;
    }
    if (samePath && push) { scroller.to(0); return; }
    if (state.busy) return;
    state.busy = true;
    if (push) history.pushState({}, '', u.pathname + u.hash);

    const [l, route] = splitLang(u.pathname);
    const curtain = $('#curtain'), label = $('.curtain__label');
    const dest = resolveLabel(route, UI[l]);
    label.innerHTML = `<span class="split-line">${esc(dest)}</span>`;
    curtain.classList.remove('is-out');
    void curtain.offsetWidth;
    curtain.classList.add('is-in');
    await wait(reduced ? 50 : 850);

    if (l !== lang) setLang(l);
    const page = renderPage(route);
    await warm();
    if (u.hash) { const t = $(u.hash, scroller.page); if (t) scroller.to(scroller.offsetOf(t), true); }
    curtain.classList.add('is-out');
    curtain.classList.remove('is-in');
    await wait(reduced ? 50 : 250);
    startPage(page);
    await wait(650);
    curtain.classList.remove('is-out');
    state.busy = false;
  }
  function resolveLabel(path, D) {
    path = path.replace(/\/+$/, '') || '/';
    if (path === '/') return state.settings.siteName || D.home;
    if (path === '/work') return D.work;
    if (path === '/about') return D.about;
    const m = path.match(/^\/work\/([^/]+)$/);
    const s = m && state.shaders.find(x => x.slug === decodeURIComponent(m[1]));
    return s ? s.title : '404';
  }

  // Interception des liens internes
  document.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (a.target === '_blank' || a.hasAttribute('download') || !a.href) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || u.pathname.startsWith('/admin') || u.pathname.startsWith('/api')) return;
    if (u.protocol === 'mailto:') return;
    e.preventDefault();
    navigate(u.pathname + u.hash);
  });
  addEventListener('popstate', () => navigate(location.pathname + location.hash, false));
  $('.nav__burger').addEventListener('click', () => document.body.classList.toggle('menu-open'));
  addEventListener('keydown', e => { if (e.key === 'Escape') document.body.classList.remove('menu-open'); });
  addEventListener('pointermove', e => { state.mouse.x = e.clientX; state.mouse.y = e.clientY; }, { passive: true });

  // ---------------------------------------------------------------- boucle
  function loop(now) {
    scroller.update();
    updateFx();
    updateMagnets();
    cursor.update();
    updateNav();
    stage.render(now);
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- démarrage
  function applySettings() {
    const S = state.settings;
    document.documentElement.style.setProperty('--accent', S.accent || '#d4ff3a');
    stage.opts.scale = clamp(parseFloat(S.quality) || 0.85, 0.25, 1);
    $$('[data-logo]').forEach(el => el.textContent = S.logoText || S.siteName || '');
    const n = $('.nav__count'); if (n) n.textContent = pad(state.shaders.length);
    $('.menu__foot').innerHTML = `<span class="nav__lang" data-lang-switch></span><span>${esc(S.contactEmail || '')}</span><span>${(S.socials || []).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a>`).join(' · ')}</span>`;
  }

  async function boot() {
    scroller.init();
    cursor.init();
    bindMagnets(document.querySelector('.nav'));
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

    // Langue : préfixe d'URL, sinon (1re visite) langue du navigateur
    let [lang0, route0] = splitLang(location.pathname);
    let stored = null;
    try { stored = localStorage.getItem('lang'); } catch { }
    if (lang0 === 'en' && !stored && (navigator.languages || [navigator.language]).some(x => /^(nb|nn|no)\b/i.test(x))) {
      lang0 = 'no';
      history.replaceState({}, '', withLang('no', route0) + location.hash);
    }
    lang = lang0; T = UI[lang0];
    document.documentElement.lang = lang0 === 'no' ? 'nb' : 'en';
    $('#preloader .pre__label').textContent = T.preloader;

    try {
      // Version statique (GitHub Pages) : lit directement le JSON généré par build.js
      const res = await fetch(SITE.static ? BASE + '/data/site.json' : '/api/site', { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status);
      state.data = await res.json();
      (state.data.shaders || []).forEach(s => { s.channels = (s.channels || []).map(asset); });
    } catch (e) {
      $('#preloader .pre__label').textContent = T.serverDown;
      return;
    }
    setLang(lang0);
    target = 30;

    const page = renderPage(route0);
    const t0 = performance.now();
    while (true) {
      const p = stage.warmup();
      target = Math.max(target, 30 + p * 70);
      if (p >= 1 && performance.now() - t0 > 900) break;
      if (performance.now() - t0 > 6000) break;
      await new Promise(r => requestAnimationFrame(r));
    }
    target = 100;
    while (shown < 100) await new Promise(r => requestAnimationFrame(r));
    await wait(250);
    $('#preloader').classList.add('is-done');
    document.body.classList.remove('is-loading');
    await wait(500);
    startPage(page);
    if (location.hash) { const t = $(location.hash, scroller.page); if (t) setTimeout(() => scroller.to(scroller.offsetOf(t)), 400); }
    setTimeout(() => $('#preloader').remove(), 1400);
  }

  boot();
})();
