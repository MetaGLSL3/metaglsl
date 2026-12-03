// Shader page: live render, controls, sharing, tweak panel (5.6), lab (6.6, 10.10),
// inputs (2.6 / 2.8 / 10.2), sound pass (2.9), series (6.8), process (6.9),
// previous / next with precompilation (8.3), mobile sheets and swipe (8.4),
// per-shader accent (8.6), HQ exports (9.9), copy for Shadertoy (10.11)
import { $, $$, esc, href, url, pad, splitText, rich, highlight, cartouche, T, ICON, toast, isTouch, asset, reduced } from '../util.js';
import { state, stage, scroller, tagsHtml, spec, paramsOf } from '../core.js';
import { footer, heroIntro } from './common.js';
import { shareLink, savePNG, recordVideo, recordGIF, copyForShadertoy } from '../share.js';
import { navigate } from '../router.js';
import { statsApi } from '../stats.js';
import { applyPalette } from '../brand.js';

const passTabs = s => {
  const list = [];
  if (s.common && s.common.trim()) list.push(['Common', s.common]);
  (s.buffers || []).forEach(b => b.code && b.code.trim() && list.push(['Buffer ' + b.name, b.code]));
  if (s.cubeA && s.cubeA.code && s.cubeA.code.trim()) list.push(['Cube A', s.cubeA.code]);
  list.push(['Image', s.code || '']);
  if (s.sound && s.sound.trim()) list.push(['Sound', s.sound]);
  return list;
};
/** Passes editable in the Lab (10.10): id, label, code. */
const labPasses = s => [
  ...(s.common && s.common.trim() ? [['common', 'Common', s.common]] : []),
  ...(s.buffers || []).filter(b => b.code).map(b => ['buf' + b.name, 'Buffer ' + b.name, b.code]),
  ...(s.cubeA && s.cubeA.code ? [['cubeA', 'Cube A', s.cubeA.code]] : []),
  ['image', 'Image', s.code || '']
];
/** Shader spec with the Lab's edited passes. */
function withCode(s, codes) {
  const o = { ...spec(s) };
  if (codes.common != null) o.common = codes.common;
  if (codes.image != null) o.code = codes.image;
  o.buffers = (s.buffers || []).map(b => codes['buf' + b.name] != null ? { ...b, code: codes['buf' + b.name] } : b);
  if (s.cubeA) o.cubeA = codes.cubeA != null ? { ...s.cubeA, code: codes.cubeA } : s.cubeA;
  return o;
}

// CodeMirror for the Lab, loaded on first use (same bundle as the admin)
let cmLoading = null;
function loadCM() {
  if (window.CM) return Promise.resolve(window.CM);
  return cmLoading || (cmLoading = new Promise(res => {
    const sc = document.createElement('script');
    sc.src = asset('/vendor/codemirror.js');
    sc.onload = () => res(window.CM || null);
    sc.onerror = () => { cmLoading = null; res(null); };
    document.head.appendChild(sc);
  }));
}

export default function detail(slug) {
  const S = state.settings;
  const i = state.shaders.findIndex(s => s.slug === slug);
  if (i < 0) return null;
  const s = state.shaders[i];
  const n = state.shaders.length;
  const next = state.shaders[(i + 1) % n], prev = state.shaders[(i - 1 + n) % n];
  const tabs = passTabs(s);
  const lines = tabs.reduce((a, [, c]) => a + c.split('\n').length, 0);
  const params = ShaderStage.parseParams((s.common || '') + '\n' + (s.code || ''));
  const inputs = ShaderStage.inputsOf(s);
  const inSeries = s.series ? state.shaders.filter(x => x.series === s.series) : [];
  const steps = Array.isArray(s.process) ? s.process.filter(p => p.code && p.code.trim()) : [];
  const multipass = !!(s.buffers && s.buffers.length) || !!s.cubeA;
  const lp = labPasses(s);
  const ctrl = (act, icon, label, extra = '') => `<button class="ctrl" type="button" data-act="${act}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon}</button>`;
  return {
    title: s.title + ' — ' + S.siteName,
    html: `
    <section class="detail-hero">
      <div class="detail-hero__shader" data-shader="${esc(s.id)}" data-priority="high" id="mainShader"></div>
      <pre class="codeplay" aria-hidden="true" hidden><code></code></pre>
      <div class="detail-hero__ui">
        <div class="detail-top mono">
          <a class="back" href="${href('/work')}" data-magnetic>${ICON.back} ${T.work}</a>
          <nav class="pn" aria-label="${T.prevShader} / ${T.nextShader}">
            ${n > 1 ? `<a class="pn__btn" data-swift href="${href('/work/' + prev.slug)}" aria-label="${T.prevShader}: ${esc(prev.title)}" title="${esc(prev.title)}" data-magnetic>${ICON.back}</a>` : ''}
            <span>${pad(i + 1)} / ${pad(n)}</span>
            ${n > 1 ? `<a class="pn__btn" data-swift href="${href('/work/' + next.slug)}" aria-label="${T.nextShader}: ${esc(next.title)}" title="${esc(next.title)}" data-magnetic>${ICON.arrow}</a>` : ''}
          </nav>
        </div>
        <div>
          <div class="detail-cat reveal" data-hero style="--d:200ms">${cartouche(s, i)}</div>
          <h1 class="detail-title split" data-hero tabindex="-1">${splitText(s.title)}</h1>
          <div class="detail-bar">
            <p class="detail-sub reveal" data-hero style="--d:500ms">${esc(s.subtitle || '')}</p>
            <div class="controls reveal" data-hero style="--d:650ms" role="toolbar" aria-label="Shader controls">
              ${ctrl('pause', ICON.pause, T.pause, 'aria-pressed="false"')}
              ${ctrl('restart', ICON.restart, T.restart)}
              ${params.length ? ctrl('tweak', ICON.sliders, T.tweak, 'aria-expanded="false" aria-controls="tweakPanel"') : ''}
              ${ctrl('lab', ICON.code, T.lab, 'aria-expanded="false" aria-controls="labPanel"')}
              ${inputs.webcam ? ctrl('webcam', ICON.camera, T.camera) : ''}
              ${inputs.mic ? ctrl('mic', ICON.mic, T.mic) : ''}
              ${inputs.sound ? ctrl('sound', ICON.sound, T.sound, 'aria-pressed="false"') : ''}
              ${inputs.music ? ctrl('music', ICON.sound, T.music, 'aria-pressed="false"') : ''}
              <div class="ctrl-menu">
                ${ctrl('share-menu', ICON.share, T.share, 'aria-expanded="false" aria-haspopup="true"')}
                <div class="ctrl-menu__list" role="menu" hidden>
                  <button type="button" role="menuitem" data-act="share">${ICON.share}<span>Copy link at this moment</span></button>
                  <button type="button" role="menuitem" data-act="png">${ICON.image}<span>Hi-res PNG</span></button>
                  <button type="button" role="menuitem" data-act="png4k">${ICON.image}<span>PNG 4K · 3840×2160</span></button>
                  <button type="button" role="menuitem" data-act="png8k">${ICON.image}<span>PNG 8K · 7680×4320</span></button>
                  <button type="button" role="menuitem" data-act="video">${ICON.rec}<span>Video · 6 s · 1080p60</span></button>
                  ${multipass ? '' : `<button type="button" role="menuitem" data-act="video-blur">${ICON.rec}<span>Video · ${T.motionBlur}</span></button>`}
                  <button type="button" role="menuitem" data-act="gif">${ICON.rec}<span>GIF · 3 s</span></button>
                  <button type="button" role="menuitem" data-act="shadertoy">${ICON.code}<span>${T.copyShadertoy}</span></button>
                </div>
              </div>
              <button class="ctrl is-accent" type="button" data-act="full" title="${T.full}" aria-label="${T.full}">${ICON.full}<span>${T.immerse}</span></button>
            </div>
          </div>
        </div>
        <div class="detail-hint-wrap"><span class="detail-hint">${inputs.keyboard ? T.keyboardShader : isTouch ? T.swipeHint : T.hint}</span></div>
      </div>
      ${params.length ? `<div class="tweak sheet" id="tweakPanel" hidden role="dialog" aria-label="${T.tweak}">
        <span class="sheet__grip" aria-hidden="true"></span>
        <div class="tweak__head mono"><span>${T.tweak}</span><button type="button" class="link-reset" data-act="tweak-reset">${T.reset}</button>
          <button type="button" class="sheet__close" data-act="tweak" aria-label="${T.close}">✕</button></div>
        ${params.map(p => p.kind === 'color'
          ? `<label class="tweak__row"><span>${esc(p.name)}</span><input type="color" data-param="${esc(p.name)}"></label>`
          : `<label class="tweak__row"><span>${esc(p.name)} <output class="mono"></output></span><input type="range" data-param="${esc(p.name)}" min="${p.min}" max="${p.max}" step="${p.step}"></label>`).join('')}
      </div>` : ''}
      <aside class="lab sheet" id="labPanel" hidden aria-label="${T.labTitle}">
        <span class="sheet__grip" aria-hidden="true"></span>
        <div class="lab__head"><strong>${T.labTitle}</strong><span class="lab__status mono" role="status"></span>
          <button type="button" class="link-reset" data-act="lab-revert">${T.labRevert}</button>
          <button type="button" class="ctrl" data-act="lab" aria-label="${T.close}">✕</button></div>
        <p class="lab__hint mono">${T.labHint}</p>
        ${lp.length > 1 ? `<div class="lab__tabs" role="tablist" aria-label="${T.passes}">${lp.map(([id, label]) => `<button type="button" role="tab" class="code__tab mono ${id === 'image' ? 'is-on' : ''}" aria-selected="${id === 'image'}" data-lab-pass="${id}">${esc(label)}</button>`).join('')}</div>` : ''}
        <div class="lab__cm" hidden></div>
        <label class="sr-only" for="labCode">GLSL — Image</label>
        <textarea id="labCode" class="lab__code" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off">${esc(s.code || '')}</textarea>
        <div class="lab__errors mono" aria-live="polite"></div>
      </aside>
    </section>

    <section class="detail-info">
      <div class="detail-desc reveal" data-reveal>${String(s.description || '').split(/\n\s*\n/).map(p => `<p>${rich(p.trim())}</p>`).join('')}</div>
      <ul class="meta reveal" data-reveal style="--d:150ms">
        <li><span class="k">${T.year}</span><span>${esc(s.year || '—')}</span></li>
        <li><span class="k">${T.techniques}</span><span>${tagsHtml(s.tags) || '—'}</span></li>
        ${s.series ? `<li><span class="k">${T.series}</span><span><a href="${href('/work')}?series=${encodeURIComponent(s.series)}">${esc(s.series)}</a> · ${inSeries.indexOf(s) + 1}/${inSeries.length}</span></li>` : ''}
        ${s.author ? `<li><span class="k">${T.author}</span><span>${esc(s.author)}</span></li>` : ''}
        <li><span class="k">${T.source}</span><span>${T.lines(lines)}${tabs.length > 1 ? ` · ${tabs.length} passes` : ''}</span></li>
        ${s.shadertoyUrl ? `<li><span class="k">Shadertoy</span><span><a href="${esc(s.shadertoyUrl)}" target="_blank" rel="noopener">${T.original}</a></span></li>` : ''}
        <li><span class="k">${T.interaction}</span><span>${T.interactionText}${inputs.keyboard ? ' · keyboard' : ''}</span></li>
        <li class="stats-row" hidden><span class="k">♥</span><span><button type="button" class="like" data-act="like" aria-pressed="false">${ICON.heart}<span class="like__n">0</span></button> · <span class="views__n">0</span> ${T.views}</span></li>
      </ul>
    </section>

    ${inSeries.length > 1 ? `<nav class="series-nav" aria-label="${T.series}: ${esc(s.series)}">
      <span class="section-index">(${T.series}) — ${esc(s.series)}</span>
      <ol>${inSeries.map(x => `<li><a href="${href('/work/' + x.slug)}" ${x === s ? 'aria-current="page"' : ''}>${esc(x.title)}</a></li>`).join('')}</ol>
    </nav>` : ''}

    ${steps.length ? `<section class="process" id="process" aria-labelledby="process-title">
      <div class="section-head"><div><span class="section-index">(${T.process})</span><h2 id="process-title" class="split" data-reveal>${splitText('Making *of*')}</h2></div></div>
      <div class="compare" data-clip>
        <div class="compare__a" data-step-view="a"></div>
        <div class="compare__wrap" data-clip><div class="compare__b" data-step-view="b"></div></div>
        <div class="compare__handle" aria-hidden="true"><span></span></div>
        <label class="sr-only" for="cmpRange">Before / after</label>
        <input id="cmpRange" class="compare__range" type="range" min="0" max="100" value="50">
        <span class="compare__lbl compare__lbl--a mono"></span><span class="compare__lbl compare__lbl--b mono"></span>
      </div>
      <ol class="steps">
        ${steps.map((p, k) => `<li><button type="button" class="step" data-step="${k}"><span class="mono">${pad(k + 1)}</span><strong>${esc(p.title || 'Step ' + (k + 1))}</strong><span>${rich(p.text || '')}</span></button></li>`).join('')}
        <li><button type="button" class="step" data-step="final"><span class="mono">${pad(steps.length + 1)}</span><strong>Final</strong><span>${esc(s.title)}</span></button></li>
      </ol>
    </section>` : ''}

    <section class="code" aria-label="${T.source}">
      <div class="code__head">
        <div class="code__tabs" role="tablist">${tabs.map(([name], k) => `<button type="button" role="tab" class="code__tab mono ${name === 'Image' ? 'is-on' : ''}" aria-selected="${name === 'Image'}" data-tab="${k}">${esc(name)}</button>`).join('')}</div>
        <button class="link-arrow" type="button" data-act="copy">${ICON.copy}<span>${T.copy}</span></button>
      </div>
      <div class="code__box reveal" data-reveal>
        ${tabs.map(([name, c], k) => `<pre ${name === 'Image' ? '' : 'hidden'} data-pane="${k}" tabindex="0" aria-label="${esc(name)} source"><code>${highlight(c)}</code></pre>`).join('')}
        ${lines > 26 ? `<div class="code__fade"><button class="link-arrow" type="button" data-act="expand" style="background:var(--bg)">${T.showAll}</button></div>` : ''}
      </div>
    </section>

    <a class="next" href="${href('/work/' + next.slug)}" data-cursor="${esc(T.next)}" data-clip>
      <div class="next__shader" data-shader="${esc(next.id)}" data-parallax="0.1"></div>
      <div class="next__shade"></div>
      <div class="next__ui">
        <div class="next__label mono"><span>${T.nextProject}</span><span>${pad((i + 1) % n + 1)}</span></div>
        <h2 class="next__title">${esc(next.title)}</h2>
      </div>
    </a>
    ${footer()}`,
    mount(root) {
      const el = $('#mainShader', root);
      const view = el._view;
      const t0 = parseFloat(new URLSearchParams(location.search).get('t'));
      if (view && t0 > 0) view.time = t0;
      const cleanups = [];
      // palette of the artwork (11.3): light, halo and title gradient of the page
      cleanups.push(applyPalette(s));
      if (Array.isArray(s.palette) && s.palette.length) root.querySelector('.detail-hero')?.classList.add('has-palette');
      // the code as ornament (11.11): written while the shader compiles, then it fades as the image appears
      const cp = $('.codeplay', root);
      if (cp && view && !reduced && stage.supported && (s.code || '').trim()) {
        const src = s.code.replace(/^\s*\n/, '').slice(0, 1600), out = cp.firstElementChild;
        let k = 0, hold = 0, raf = 0;
        cp.hidden = false;
        const tick = () => {
          if (!cp.isConnected) return;
          const pending = el.classList.contains('is-pending');
          const cs = stage.compileStats, prog = cs && cs.total ? cs.done / cs.total : 0;
          // the real compile progress sets the pace; once the image is there, the rest is written at once
          const cap = pending ? src.length * (0.35 + 0.6 * prog) : src.length;
          k = Math.min(cap, k + (pending ? 7 : 90));
          out.innerHTML = highlight(src.slice(0, Math.floor(k))) + '<span class="codeplay__caret"></span>';
          if (!pending && k >= src.length) {
            if (!hold) { hold = performance.now(); cp.classList.add('is-done'); }
            if (performance.now() - hold > 260) { cp.classList.add('is-out'); setTimeout(() => cp.remove(), 1400); return; }
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        cleanups.push(() => cancelAnimationFrame(raf));
      }
      // per-shader accent (8.6): the whole interface takes the shader's colour
      if (s.accent) {
        const html = document.documentElement, before = html.style.getPropertyValue('--accent');
        html.style.setProperty('--accent', s.accent);
        html.style.setProperty('--shader-accent', s.accent);
        cleanups.push(() => { html.style.setProperty('--accent', before || state.settings.accent || '#d4ff3a'); html.style.removeProperty('--shader-accent'); });
      }
      // previous / next (8.3): compiled in the background, shown with a fast transition
      if (n > 1) {
        const warm = () => { stage.prepare(spec(next)); stage.prepare(spec(prev)); };
        const idleId = (window.requestIdleCallback || setTimeout)(warm, { timeout: 1500 });
        cleanups.push(() => (window.cancelIdleCallback || clearTimeout)(idleId));
      }
      const go = (x, dir) => navigate(url('/work/' + x.slug), true, { swift: true, dir });
      $$('[data-swift]', root).forEach((a, k) => a.addEventListener('click', e => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        go(k === 0 ? prev : next, k === 0 ? -1 : 1);
      }));
      // swipe left / right on touch screens (8.4)
      const hero = $('.detail-hero', root);
      let sw = null;
      hero.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !e.target.closest('.tweak, .lab, .controls')) sw = { x: e.clientX, y: e.clientY, t: performance.now() }; });
      hero.addEventListener('pointerup', e => {
        if (!sw || n < 2) return;
        const dx = e.clientX - sw.x, dy = e.clientY - sw.y, dt = performance.now() - sw.t;
        sw = null;
        if (Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.6 && dt < 700) go(dx < 0 ? next : prev, dx < 0 ? 1 : -1);
      });
      hero.addEventListener('pointercancel', () => sw = null);
      const pauseBtn = $('[data-act="pause"]', root);
      const togglePause = () => {
        if (!view) return;
        view.paused = !view.paused;
        pauseBtn.innerHTML = view.paused ? ICON.play : ICON.pause;
        pauseBtn.setAttribute('aria-pressed', String(view.paused));
        pauseBtn.setAttribute('aria-label', view.paused ? T.play : T.pause);
      };
      let audio = null;
      const stopAudio = () => { if (audio) { try { audio.src.stop(); } catch { } audio.ctx.close(); audio = null; } $('[data-act="sound"]', root)?.setAttribute('aria-pressed', 'false'); };
      const restart = () => { if (view) { view.time = 0; view.frame = 0; } if (audio) { stopAudio(); playSound(); } };
      const playSound = () => {
        const r = stage.renderSound(s, 60);
        if (!r || r.errors) return toast('Sound pass failed to compile');
        const ctx = new AudioContext(), buf = ctx.createBuffer(2, r.left.length, r.sampleRate);
        buf.copyToChannel(r.left, 0); buf.copyToChannel(r.right, 1);
        const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(ctx.destination);
        if (view) { view.time = 0; view.frame = 0; }
        src.start(); audio = { ctx, src };
        $('[data-act="sound"]', root)?.setAttribute('aria-pressed', 'true');
      };
      cleanups.push(stopAudio, () => stage.stopMedia());
      const full = async () => {
        if (document.fullscreenElement) return document.exitFullscreen();
        if (document.body.classList.contains('is-immersive')) { document.body.classList.remove('is-immersive', 'is-pseudo-fs'); return; }
        scroller.to(0, true);
        let real = false;
        try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); real = true; } catch { }
        // phones: landscape while immersed; iPhone (no Fullscreen API): the hero covers the screen
        if (real && isTouch) { try { await /** @type {any} */ (screen.orientation).lock('landscape'); } catch { } }
        document.body.classList.add('is-immersive');
        document.body.classList.toggle('is-pseudo-fs', !real);
      };
      const onFs = () => { if (!document.fullscreenElement) { document.body.classList.remove('is-immersive'); try { screen.orientation.unlock(); } catch { } } };
      document.addEventListener('fullscreenchange', onFs);
      let idleT;
      const idle = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => document.body.classList.add('idle'), 2200); };
      addEventListener('pointermove', idle);

      // ---- tweak panel (5.6)
      const tweak = $('#tweakPanel', root);
      const fmt = (inp, v) => (+inp.step >= 1 ? Math.round(+v) : (+v).toFixed(2)) + '';
      const setParams = vals => {
        if (!view) return;
        view.params = vals;
        $$('[data-param]', root).forEach(inp => {
          const v = vals[inp.dataset.param];
          if (inp.type === 'color') inp.value = '#' + v.slice(0, 3).map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
          else { inp.value = v; inp.previousElementSibling.querySelector('output').textContent = fmt(inp, v); }
        });
      };
      if (tweak && view) {
        setParams({ ...paramsOf(s) });
        tweak.addEventListener('input', e => {
          const inp = e.target.closest('[data-param]'); if (!inp) return;
          const p = { ...view.params };
          if (inp.type === 'color') { const h = inp.value.slice(1); p[inp.dataset.param] = [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16) / 255); }
          else { p[inp.dataset.param] = parseFloat(inp.value); inp.previousElementSibling.querySelector('output').textContent = fmt(inp, inp.value); }
          view.params = p;
        });
      }

      // ---- lab (6.6, 10.10): one tab per pass, CodeMirror when it can be loaded
      const lab = $('#labPanel', root), labCode = $('#labCode', root), cmHost = $('.lab__cm', root);
      const codes = Object.fromEntries(lp.map(([id, , c]) => [id, c]));
      let labPass = 'image', labT, labVer = 0, cm = null, cmStates = {};
      const cur = () => cm ? cm.state.doc.toString() : labCode.value;
      const labCompile = () => {
        if (!view) return;
        codes[labPass] = cur();
        const key = `lab:${s.id}:${++labVer}`;
        const sp = withCode(s, codes);
        const r = stage.compileSpec(key, sp);
        $('.lab__status', root).textContent = r.ok ? T.labOk + ' ✓' : `${r.errors.length} error(s)`;
        $('.lab__status', root).classList.toggle('is-err', !r.ok);
        $('.lab__errors', root).innerHTML = r.errors.slice(0, 6).map(e => `<div><b>${e.pass && e.pass !== 'image' ? esc(e.pass) + ' ' : ''}${e.line ? 'L' + e.line : '!'}</b> ${esc(e.message)}</div>`).join('');
        if (r.ok) {
          const old = view.key;
          Object.assign(view, { key, code: sp.code, common: sp.common, buffers: sp.buffers, cubeA: sp.cubeA });
          if (old.startsWith('lab:')) stage.dispose(old);
        } else stage.dispose(key);
      };
      const schedule = () => { clearTimeout(labT); labT = setTimeout(labCompile, 400); };
      labCode.addEventListener('input', schedule);
      labCode.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Tab') { e.preventDefault(); labCode.setRangeText('    ', labCode.selectionStart, labCode.selectionEnd, 'end'); labCode.dispatchEvent(new Event('input')); }
        if (e.key === 'Escape') toggle(lab, '[data-act="lab"]');
      });
      const cmState = (C, doc) => C.EditorState.create({
        doc,
        extensions: [
          C.lineNumbers(), C.history(), C.drawSelection(), C.indentOnInput(), C.bracketMatching(), C.closeBrackets(), C.highlightActiveLine(),
          C.indentUnit.of('    '), C.StreamLanguage.define(C.shader), C.syntaxHighlighting(C.defaultHighlightStyle || C.HighlightStyle.define([
            { tag: C.tags.keyword, color: '#c792ea' }, { tag: C.tags.typeName, color: '#82aaff' }, { tag: C.tags.comment, color: '#6b6f7a', fontStyle: 'italic' },
            { tag: C.tags.number, color: '#f78c6c' }, { tag: C.tags.meta, color: '#89ddff' }])),
          C.EditorView.theme({ '&': { height: '100%', fontSize: '12.5px' }, '.cm-content': { fontFamily: 'var(--mono)', caretColor: 'var(--accent)' }, '.cm-gutters': { background: 'transparent', border: 'none', color: 'rgba(255,255,255,.3)' }, '.cm-activeLine': { background: 'rgba(255,255,255,.04)' } }, { dark: true }),
          C.keymap.of([{ key: 'Escape', run: () => { toggle(lab, '[data-act="lab"]'); return true; } }, ...C.closeBracketsKeymap, ...C.defaultKeymap, ...C.historyKeymap, C.indentWithTab]),
          C.EditorView.updateListener.of(u => { if (u.docChanged) schedule(); })
        ]
      });
      const setLabPass = id => {
        if (cm) cmStates[labPass] = cm.state;
        codes[labPass] = cur();
        labPass = id;
        if (cm) cm.setState(cmStates[id] || cmState(window.CM, codes[id]));
        else labCode.value = codes[id];
        $('label[for="labCode"]', root).textContent = 'GLSL — ' + (lp.find(p => p[0] === id) || [, id])[1];
        $$('[data-lab-pass]', root).forEach(t => { const on = t.dataset.labPass === id; t.classList.toggle('is-on', on); t.setAttribute('aria-selected', String(on)); });
      };
      $$('[data-lab-pass]', root).forEach(t => t.addEventListener('click', () => { setLabPass(t.dataset.labPass); (cm || labCode).focus(); }));
      const upgradeLab = async () => {
        if (cm) return;
        const C = await loadCM();
        if (!C || cm || !lab.isConnected) return;
        codes[labPass] = labCode.value;
        cm = new C.EditorView({ parent: cmHost, state: cmState(C, codes[labPass]) });
        cmHost.addEventListener('keydown', e => e.stopPropagation());
        cmHost.hidden = false; labCode.hidden = true;
        if (!lab.hidden) cm.focus();
      };
      cleanups.push(() => { if (view && view.key.startsWith('lab:')) stage.dispose(view.key); cm && cm.destroy(); });
      // panels: focus goes back to the button that opened them (8.5)
      let opener = null;
      const toggle = (panel, sel) => {
        const open = panel.hidden;
        panel.hidden = !open;
        $$(sel, root).forEach(b => b.getAttribute('aria-expanded') !== null && b.setAttribute('aria-expanded', String(open)));
        document.body.classList.toggle('lab-open', panel === lab && open);
        document.body.classList.toggle('sheet-open', !!$('.sheet:not([hidden])', root));
        if (open) {
          opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          if (panel === lab) { upgradeLab(); (cm || labCode).focus(); } else panel.querySelector('input')?.focus();
        } else {
          const back = opener && opener !== document.body && opener.isConnected && !panel.contains(opener) ? opener : $(`.controls ${sel}`, root);
          back?.focus({ preventScroll: true });
          opener = null;
        }
      };

      // ---- process compare (6.9)
      const cmp = $('.compare', root);
      if (cmp && stage.supported) {
        const codeOf = k => k === 'final' ? s.code : steps[k].code;
        const titleOf = k => k === 'final' ? 'Final' : (steps[k].title || 'Step ' + (+k + 1));
        const va = stage.add({ el: $('[data-step-view="a"]', root), ...spec(s), key: `${s.id}:stepA`, clip: cmp });
        const vb = stage.add({ el: $('[data-step-view="b"]', root), ...spec(s), key: `${s.id}:stepB`, clip: $('.compare__wrap', root) });
        let sel = ['0', 'final'];
        const show = () => {
          va.key = `${s.id}:step:${sel[0]}`; va.code = codeOf(sel[0]);
          vb.key = `${s.id}:step:${sel[1]}`; vb.code = codeOf(sel[1]);
          $('.compare__lbl--a', root).textContent = titleOf(sel[0]);
          $('.compare__lbl--b', root).textContent = titleOf(sel[1]);
          $$('.step', root).forEach(b => b.classList.toggle('is-on', sel.includes(b.dataset.step)));
        };
        show();
        const range = $('.compare__range', root);
        const setPos = () => { cmp.style.setProperty('--pos', range.value + '%'); cmp.style.setProperty('--cw', cmp.clientWidth + 'px'); };
        range.addEventListener('input', setPos); setPos();
        const ro = new ResizeObserver(setPos); ro.observe(cmp); cleanups.push(() => ro.disconnect());
        $$('.step', root).forEach(b => b.addEventListener('click', () => { sel = [sel[1] === b.dataset.step ? sel[0] : sel[1], b.dataset.step]; if (sel[0] === sel[1]) sel[0] = '0'; show(); }));
      }

      // ---- stats (likes / views) when a stats server is configured (L.7)
      const api = statsApi();
      if (api) {
        fetch(`${api}/view/${s.id}`, { method: 'POST' }).then(r => r.json()).then(j => {
          $('.stats-row', root).hidden = false;
          $('.like__n', root).textContent = j.likes; $('.views__n', root).textContent = j.views;
        }).catch(() => { });
      }

      root.addEventListener('click', async e => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const a = b.dataset.act, time = view ? view.time : 0, prm = view ? view.params : null;
        const menu = $('.ctrl-menu__list', root);
        if (a !== 'share-menu' && menu) { menu.hidden = true; $('[data-act="share-menu"]', root).setAttribute('aria-expanded', 'false'); }
        if (a === 'pause') togglePause();
        if (a === 'restart') restart();
        if (a === 'full') full();
        if (a === 'tweak') toggle(tweak, '[data-act="tweak"]');
        if (a === 'tweak-reset') setParams(Object.fromEntries(params.map(p => [p.name, p.def])));
        if (a === 'lab') toggle(lab, '[data-act="lab"]');
        if (a === 'lab-revert') {
          lp.forEach(([id, , c]) => { codes[id] = c; });
          cmStates = {};
          if (cm) cm.setState(cmState(window.CM, codes[labPass])); else labCode.value = codes[labPass];
          labCompile();
        }
        if (a === 'share-menu') { menu.hidden = !menu.hidden; b.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('button').focus(); }
        if (a === 'share') shareLink(s, time);
        if (a === 'png') savePNG(s, time, prm);
        if (a === 'png4k') savePNG(s, time, prm, 3840);
        if (a === 'png8k') savePNG(s, time, prm, 7680);
        if (a === 'video') recordVideo(s, time, prm);
        if (a === 'video-blur') recordVideo(s, time, prm, 6, 8);
        if (a === 'shadertoy') copyForShadertoy(s);
        if (a === 'music') {
          const on = b.getAttribute('aria-pressed') !== 'true';
          try { await stage.setMusic(on); b.setAttribute('aria-pressed', String(on)); }
          catch { toast('Audio blocked by the browser'); }
        }
        if (a === 'gif') recordGIF(s, time, prm);
        if (a === 'webcam' || a === 'mic') {
          try { await stage.requestMedia(a); b.classList.add('is-on'); b.setAttribute('aria-pressed', 'true'); }
          catch { toast('Permission refused'); }
        }
        if (a === 'sound') { if (audio) stopAudio(); else playSound(); }
        if (a === 'like' && api) {
          fetch(`${api}/like/${s.id}`, { method: 'POST' }).then(r => r.json()).then(j => { $('.like__n', root).textContent = j.likes; b.setAttribute('aria-pressed', 'true'); }).catch(() => { });
        }
        if (a === 'expand') { b.closest('.code__box').classList.add('is-open'); b.parentElement.remove(); setTimeout(() => scroller.measure(), 1000); }
        if (a === 'copy') {
          const pane = $$('.code__box pre', root).find(p => !p.hidden);
          const code = tabs[+pane.dataset.pane][1];
          navigator.clipboard?.writeText(code).then(() => {
            const sp = $('span', b); sp.textContent = T.copied; setTimeout(() => sp.textContent = T.copy, 1800);
          });
        }
      });
      $$('.code__tab', root).forEach(t => t.addEventListener('click', () => {
        $$('.code__tab', root).forEach(x => { x.classList.toggle('is-on', x === t); x.setAttribute('aria-selected', String(x === t)); });
        $$('.code__box pre', root).forEach(p => p.hidden = p.dataset.pane !== t.dataset.tab);
        scroller.measure();
      }));
      const keys = e => {
        if (e.target.closest('input, textarea, select, [role="menu"], .cm-editor')) return;
        if (e.key === 'Escape') {
          if (lab && !lab.hidden) toggle(lab, '[data-act="lab"]');
          else if (tweak && !tweak.hidden) toggle(tweak, '[data-act="tweak"]');
          else if (document.body.classList.contains('is-pseudo-fs')) full();
          return;
        }
        if (inputs.keyboard) return; // the shader reads the keyboard
        if (e.code === 'Space') { e.preventDefault(); togglePause(); }
        else if (e.key === 'f' || e.key === 'F') full();
        else if (e.key === 'r' || e.key === 'R') restart();
        else if (e.key === 'ArrowRight' && n > 1) go(next, 1);
        else if (e.key === 'ArrowLeft' && n > 1) go(prev, -1);
      };
      addEventListener('keydown', keys);
      return () => {
        cleanups.forEach(f => { try { f(); } catch { } });
        removeEventListener('keydown', keys);
        removeEventListener('pointermove', idle);
        document.removeEventListener('fullscreenchange', onFs);
        document.body.classList.remove('is-immersive', 'is-pseudo-fs', 'idle', 'lab-open', 'sheet-open');
        if (state.settings) stage.setMusic(false).catch(() => { });
        if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
      };
    },
    intro: heroIntro
  };
}
