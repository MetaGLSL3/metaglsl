// 3D gallery (6.3): every shader on a plane of a ring around the camera.
// Drag, wheel or arrow keys to turn; click / Enter to open.
import { $, esc, href, url, pad, T, lerp, reduced, isTouch } from '../util.js';
import { state, stage, spec } from '../core.js';
import { navigate } from '../router.js';

export default function explore() {
  const list = state.shaders;
  return {
    title: T.explore + ' — ' + state.settings.siteName,
    noFooter: true,
    html: `
    <section class="explore" aria-labelledby="explore-title">
      <h1 class="sr-only" id="explore-title" tabindex="-1">${T.explore}</h1>
      <div class="explore__stage" tabindex="0" aria-label="3D gallery. ${T.exploreHint}" data-cursor="${esc(T.open)}"></div>
      <div class="explore__ui">
        <p class="explore__count mono" aria-hidden="true"><span class="explore__i">01</span> / ${pad(list.length)}</p>
        <a class="explore__title" href="#"></a>
        <p class="explore__hint mono">${T.exploreHint}</p>
      </div>
      <ol class="sr-only">${list.map(s => `<li><a href="${href('/work/' + s.slug)}">${esc(s.title)}</a></li>`).join('')}</ol>
    </section>`,
    mount(root) {
      if (!stage.supported || !list.length) return;
      document.body.classList.add('is-explore');
      const N = list.length, R = 6, H = 2.6;
      const W = Math.min(4.6, 2 * R * Math.sin(Math.PI / Math.max(N, 3)) * 0.82);
      const views = list.map(s => stage.add({ ...spec(s), key: s.id, offscreen: { w: 448, h: 252 }, interactive: false, enabled: false }));
      const cam = { rot: 0, target: 0, vel: 0, drag: false, lastX: 0, moved: 0, hover: -1 };
      const el = $('.explore__stage', root), titleEl = $('.explore__title', root), idxEl = $('.explore__i', root);
      const step = Math.PI * 2 / N;
      const fov = 62 * Math.PI / 180;
      let quads = [];

      const project = (x, y, z) => {
        const f = 1 / Math.tan(fov / 2), aspect = innerWidth / innerHeight;
        const near = 0.1, far = 100;
        return [x * f / aspect, y * f, (z * (far + near) / (near - far)) + (2 * far * near / (near - far)), -z];
      };
      stage.after = (gl, api) => {
        const t = performance.now() / 1000;
        if (!cam.drag) { cam.rot = lerp(cam.rot, cam.target, 0.08); }
        quads = [];
        list.forEach((s, i) => {
          let a = i * step - cam.rot;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          const v = views[i];
          const visible = Math.abs(a) < fov * 0.5 * (innerWidth / innerHeight) + 0.9;
          v.enabled = visible;
          if (!visible || !v.cache) return;
          const bob = reduced ? 0 : Math.sin(t * 0.6 + i * 1.7) * 0.12;
          const cx = R * Math.sin(a), cz = -R * Math.cos(a), cy = (i % 2 ? 0.25 : -0.25) + bob;
          const rx = Math.cos(a), rz = Math.sin(a); // right vector (faces the centre)
          const hw = W / 2, hh = W * 9 / 16 / 2;
          const pts = [[-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh]].map(([u, w]) => project(cx + rx * u, cy + w, cz + rz * u));
          const focus = 1 - Math.min(1, Math.abs(a) / (step * 1.2));
          quads.push({ i, a, pts, alpha: 0.35 + 0.65 * Math.max(0, Math.cos(a)), tint: 0.55 + 0.45 * focus });
        });
        quads.sort((p, q) => Math.abs(q.a) - Math.abs(p.a));
        for (const q of quads) api.drawQuad(views[q.i].cache.tex, q.pts, q.alpha, [q.tint, q.tint, q.tint]);
        const cur = ((Math.round(cam.rot / step) % N) + N) % N;
        if (cur !== cam.cur) {
          cam.cur = cur;
          titleEl.textContent = list[cur].title; titleEl.href = url('/work/' + list[cur].slug);
          idxEl.textContent = pad(cur + 1);
        }
      };
      void H;

      // hit-test: point inside the projected quad (screen space)
      const hit = (x, y) => {
        for (let k = quads.length - 1; k >= 0; k--) {
          const q = quads[k];
          const s = q.pts.map(([px, py, , pw]) => [(px / pw * 0.5 + 0.5) * innerWidth, (1 - (py / pw * 0.5 + 0.5)) * innerHeight]);
          const poly = [s[0], s[1], s[3], s[2]];
          let inside = false;
          for (let a = 0, b = 3; a < 4; b = a++) {
            if ((poly[a][1] > y) !== (poly[b][1] > y) && x < (poly[b][0] - poly[a][0]) * (y - poly[a][1]) / (poly[b][1] - poly[a][1]) + poly[a][0]) inside = !inside;
          }
          if (inside) return q.i;
        }
        return -1;
      };
      const snap = () => { cam.target = Math.round(cam.target / step) * step; };
      const down = e => { cam.drag = true; cam.lastX = e.clientX; cam.moved = 0; el.setPointerCapture?.(e.pointerId); };
      const move = e => {
        if (!cam.drag) { const h = hit(e.clientX, e.clientY); el.classList.toggle('is-over', h >= 0); return; }
        const dx = e.clientX - cam.lastX; cam.lastX = e.clientX; cam.moved += Math.abs(dx);
        cam.rot -= dx * 0.004 * (isTouch ? 1.6 : 1); cam.target = cam.rot;
      };
      const up = e => {
        if (!cam.drag) return;
        cam.drag = false; snap();
        if (cam.moved < 6) { const h = hit(e.clientX, e.clientY); if (h >= 0) { if (h === cam.cur) navigate(url('/work/' + list[h].slug)); else { cam.target = cam.rot + Math.atan2(Math.sin(h * step - cam.rot), Math.cos(h * step - cam.rot)); } } }
      };
      let wheelT;
      const wheel = e => { e.preventDefault(); cam.target += (e.deltaY + e.deltaX) * 0.0025; clearTimeout(wheelT); wheelT = setTimeout(snap, 160); };
      const keys = e => {
        if (e.key === 'ArrowRight') { cam.target = Math.round(cam.target / step) * step + step; e.preventDefault(); }
        if (e.key === 'ArrowLeft') { cam.target = Math.round(cam.target / step) * step - step; e.preventDefault(); }
        if (e.key === 'Enter' && document.activeElement === el) navigate(url('/work/' + list[cam.cur].slug));
      };
      el.addEventListener('pointerdown', down);
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      el.addEventListener('wheel', wheel, { passive: false });
      addEventListener('keydown', keys);
      return () => {
        stage.after = null;
        views.forEach(v => stage.remove(v));
        document.body.classList.remove('is-explore');
        removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('keydown', keys);
      };
    },
    intro(root) { root.querySelector('.explore')?.classList.add('is-in'); }
  };
}
