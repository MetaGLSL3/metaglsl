/* Second-screen preview (8.7): renders the shader open in the admin editor and
   follows every edit (code, uniforms, effects, pause, time, debug view) through
   a BroadcastChannel. No data leaves the browser. */
(() => {
  'use strict';
  const $ = (/** @type {string} */ s) => /** @type {HTMLElement} */ (document.querySelector(s));
  const canvas = /** @type {HTMLCanvasElement} */ ($('#c'));
  const stage = new ShaderStage(canvas, { maxDpr: 2, clearColor: [0, 0, 0, 1] });
  const chan = new BroadcastChannel('metaglsl-preview');
  /** @type {any} */
  let view = null, ver = 0, key = '';

  chan.addEventListener('message', e => {
    const m = e.data;
    if (!m) return;
    if (m.type === 'close') { $('#wait').hidden = false; $('#wait').textContent = 'Éditeur fermé.'; stage.clear(); view = null; key = ''; return; }
    if (m.type !== 'spec' || !stage.supported) return;
    $('#wait').hidden = true;
    $('#title').textContent = m.title || '';
    document.title = (m.title || 'Aperçu') + ' — MetaGLSL';
    canvas.style.aspectRatio = m.ratio || '16/9';
    const sig = JSON.stringify([m.spec.code, m.spec.common, m.spec.buffers, m.spec.channels, m.spec.cubeA]);
    if (sig !== key) {
      const k = 'pop' + (++ver);
      const r = stage.compileSpec(k, m.spec);
      if (!r.ok) { stage.dispose(k); return; } // keep the last good version, like the editor
      if (!view) view = stage.add({ el: canvas, ...m.spec, key: k });
      else { const old = view.key; Object.assign(view, m.spec, { key: k }); stage.dispose(old); }
      key = sig;
      view.time = m.time || 0;
    }
    view.params = m.spec.params || null;
    view.fx = m.spec.fx || null;
    view.debug = m.debug || null;
    view.paused = !!m.paused;
    if (m.time != null && (m.paused || Math.abs(view.time - m.time) > 0.25)) view.time = m.time;
    if (m.reset) stage.reset(view);
    if (m.step) stage.step(view, m.step);
  });
  chan.postMessage({ type: 'hello' });
  if (!stage.supported) $('#wait').textContent = 'WebGL indisponible.';

  let idleT = 0;
  addEventListener('pointermove', () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = window.setTimeout(() => document.body.classList.add('idle'), 2000); });
  addEventListener('dblclick', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => { }); });
  const loop = (/** @type {number} */ now) => {
    stage.render(now);
    $('#fps').textContent = Math.round(stage.frameRate) + ' fps';
    if (view) $('#time').textContent = view.time.toFixed(2) + ' s';
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
})();
