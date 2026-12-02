// Shader page: live render, controls, sharing, tweak panel (5.6), lab (6.6),
// inputs (2.6 / 2.8), sound pass (2.9), series (6.8), process (6.9)
import { $, $$, esc, href, url, pad, splitText, rich, highlight, T, ICON, toast, isTouch } from '../util.js';
import { state, stage, scroller, tagsHtml, spec, paramsOf } from '../core.js';
import { footer, heroIntro } from './common.js';
import { shareLink, savePNG, recordVideo, recordGIF } from '../share.js';
import { navigate } from '../router.js';
import { statsApi } from '../stats.js';

const passTabs = s => {
  const list = [];
  if (s.common && s.common.trim()) list.push(['Common', s.common]);
  (s.buffers || []).forEach(b => b.code && b.code.trim() && list.push(['Buffer ' + b.name, b.code]));
  list.push(['Image', s.code || '']);
  if (s.sound && s.sound.trim()) list.push(['Sound', s.sound]);
  return list;
};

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
  const ctrl = (act, icon, label, extra = '') => `<button class="ctrl" type="button" data-act="${act}" aria-label="${esc(label)}" title="${esc(label)}" ${extra}>${icon}</button>`;
  return {
    title: s.title + ' — ' + S.siteName,
    html: `
    <section class="detail-hero">
      <div class="detail-hero__shader" data-shader="${esc(s.id)}" data-priority="high" id="mainShader"></div>
      <div class="detail-hero__ui">
        <div class="detail-top mono">
          <a class="back" href="${href('/work')}" data-magnetic>${ICON.back} ${T.work}</a>
          <span>${pad(i + 1)} / ${pad(n)}</span>
        </div>
        <div>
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
              <div class="ctrl-menu">
                ${ctrl('share-menu', ICON.share, T.share, 'aria-expanded="false" aria-haspopup="true"')}
                <div class="ctrl-menu__list" role="menu" hidden>
                  <button type="button" role="menuitem" data-act="share">${ICON.share}<span>Copy link at this moment</span></button>
                  <button type="button" role="menuitem" data-act="png">${ICON.image}<span>Hi-res PNG</span></button>
                  <button type="button" role="menuitem" data-act="video">${ICON.rec}<span>Video · 6 s</span></button>
                  <button type="button" role="menuitem" data-act="gif">${ICON.rec}<span>GIF · 3 s</span></button>
                </div>
              </div>
              <button class="ctrl is-accent" type="button" data-act="full" title="${T.full}" aria-label="${T.full}">${ICON.full}<span>${T.immerse}</span></button>
            </div>
          </div>
        </div>
        <div class="detail-hint-wrap"><span class="detail-hint">${inputs.keyboard ? T.keyboardShader : T.hint}</span></div>
      </div>
      ${params.length ? `<div class="tweak" id="tweakPanel" hidden>
        <div class="tweak__head mono"><span>${T.tweak}</span><button type="button" class="link-reset" data-act="tweak-reset">${T.reset}</button></div>
        ${params.map(p => p.kind === 'color'
          ? `<label class="tweak__row"><span>${esc(p.name)}</span><input type="color" data-param="${esc(p.name)}"></label>`
          : `<label class="tweak__row"><span>${esc(p.name)} <output class="mono"></output></span><input type="range" data-param="${esc(p.name)}" min="${p.min}" max="${p.max}" step="${p.step}"></label>`).join('')}
      </div>` : ''}
      <aside class="lab" id="labPanel" hidden aria-label="${T.labTitle}">
        <div class="lab__head"><strong>${T.labTitle}</strong><span class="lab__status mono" role="status"></span>
          <button type="button" class="link-reset" data-act="lab-revert">${T.labRevert}</button>
          <button type="button" class="ctrl" data-act="lab" aria-label="Close">✕</button></div>
        <p class="lab__hint mono">${T.labHint}</p>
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
        scroller.to(0, true);
        try { await document.documentElement.requestFullscreen(); } catch { }
        document.body.classList.add('is-immersive');
      };
      const onFs = () => { if (!document.fullscreenElement) document.body.classList.remove('is-immersive'); };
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

      // ---- lab (6.6)
      const lab = $('#labPanel', root), labCode = $('#labCode', root);
      let labT, labVer = 0;
      const labCompile = () => {
        if (!view) return;
        const key = `lab:${s.id}:${++labVer}`;
        const r = stage.compileSpec(key, { ...spec(s), code: labCode.value });
        $('.lab__status', root).textContent = r.ok ? T.labOk + ' ✓' : `${r.errors.length} error(s)`;
        $('.lab__status', root).classList.toggle('is-err', !r.ok);
        $('.lab__errors', root).innerHTML = r.errors.slice(0, 6).map(e => `<div><b>${e.line ? 'L' + e.line : '!'}</b> ${esc(e.message)}</div>`).join('');
        if (r.ok) { const old = view.key; view.key = key; view.code = labCode.value; if (old.startsWith('lab:')) stage.dispose(old); }
        else stage.dispose(key);
      };
      labCode.addEventListener('input', () => { clearTimeout(labT); labT = setTimeout(labCompile, 400); });
      labCode.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Tab') { e.preventDefault(); labCode.setRangeText('    ', labCode.selectionStart, labCode.selectionEnd, 'end'); labCode.dispatchEvent(new Event('input')); }
        if (e.key === 'Escape') toggle(lab, '[data-act="lab"]');
      });
      cleanups.push(() => { if (view && view.key.startsWith('lab:')) stage.dispose(view.key); });
      const toggle = (panel, sel) => {
        const open = panel.hidden;
        panel.hidden = !open;
        $$(sel, root).forEach(b => b.getAttribute('aria-expanded') !== null && b.setAttribute('aria-expanded', String(open)));
        document.body.classList.toggle('lab-open', panel === lab && open);
        if (open) (panel === lab ? labCode : panel.querySelector('input'))?.focus();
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
        if (a === 'lab-revert') { labCode.value = s.code; labCompile(); }
        if (a === 'share-menu') { menu.hidden = !menu.hidden; b.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('button').focus(); }
        if (a === 'share') shareLink(s, time);
        if (a === 'png') savePNG(s, time, prm);
        if (a === 'video') recordVideo(s, time, prm);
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
        if (e.target.closest('input, textarea, select, [role="menu"]')) return;
        if (e.key === 'Escape') { document.body.classList.remove('lab-open'); if (lab && !lab.hidden) toggle(lab, '[data-act="lab"]'); return; }
        if (inputs.keyboard) return; // the shader reads the keyboard
        if (e.code === 'Space') { e.preventDefault(); togglePause(); }
        else if (e.key === 'f' || e.key === 'F') full();
        else if (e.key === 'r' || e.key === 'R') restart();
        else if (e.key === 'ArrowRight') navigate(url('/work/' + next.slug));
        else if (e.key === 'ArrowLeft') navigate(url('/work/' + prev.slug));
      };
      addEventListener('keydown', keys);
      return () => {
        cleanups.forEach(f => { try { f(); } catch { } });
        removeEventListener('keydown', keys);
        removeEventListener('pointermove', idle);
        document.removeEventListener('fullscreenchange', onFs);
        document.body.classList.remove('is-immersive', 'idle', 'lab-open');
        if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
      };
    },
    intro: heroIntro
  };
}
