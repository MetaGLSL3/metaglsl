// Explore. With Three.js (11.5): three layouts of the catalogue, and a morph between
// them — the works slide from one shape to the other, still live:
//   grid    quick reading
//   spiral  phyllotaxis on the golden angle (2.39996, the angle of the artworks' bokeh)
//   tunnel  the works around an axis, travelled with the wheel
// Cut glass (11.7), SDF title (11.10), dust and torch (11.9), interface post-process (11.14).
// Without Three.js (weak device, reduced motion): the 3D ring of 6.3, drawn by the stage.
import { $, $$, esc, href, url, pad, T, lerp, clamp, reduced, isTouch, shortTitle } from '../util.js';
import { state, stage, spec, onAfter, announce } from '../core.js';
import { navigate, rerender } from '../router.js';
import { threeAllowed, getLayer, glassMaterial, dust, titleOverlay, sdfTexture, displayCanvasFont, dispose, PROFILES } from '../gl3.js';
import { light, torchPoint } from '../light.js';
import { paletteOf, brand } from '../brand.js';
import { dur } from '../transition.js';

const LAYOUTS = ['grid', 'spiral', 'tunnel'];

export default function explore() {
  const list = state.shaders;
  const three = threeAllowed() && list.length > 0;
  const saved = sessionStorage.getItem('metaglsl-layout');
  return {
    title: T.explore + ' — ' + state.settings.siteName,
    noFooter: true,
    html: `
    <section class="explore${three ? ' is-3d' : ''}" aria-labelledby="explore-title">
      <h1 class="sr-only" id="explore-title" tabindex="-1">${T.explore}</h1>
      <div class="explore__stage" tabindex="0" aria-label="3D gallery. ${T.exploreHint}" data-cursor="${esc(T.open)}"></div>
      ${three ? '<div class="explore__torch" aria-hidden="true"></div>' : ''}
      <div class="explore__ui">
        <p class="explore__count mono" aria-hidden="true"><span class="explore__i">01</span> / ${pad(list.length)}</p>
        <a class="explore__title" href="#"></a>
        ${three ? `<div class="explore__layouts" role="group" aria-label="${T.layout}">${LAYOUTS.map((l, k) => `<button type="button" class="filter" data-layout="${l}" aria-pressed="false"><span class="mono">${k + 1}</span> ${T['layout' + l[0].toUpperCase() + l.slice(1)]}</button>`).join('')}</div>` : ''}
        <p class="explore__hint mono">${T.exploreHint}${three ? ' · 1 2 3' : ''}</p>
      </div>
      <ol class="sr-only">${list.map(s => `<li><a href="${href('/work/' + s.slug)}">${esc(s.title)}</a></li>`).join('')}</ol>
    </section>`,
    mount(root) {
      if (!stage.supported || !list.length) return;
      document.body.classList.add('is-explore');
      const off = three ? mount3d(root, list, LAYOUTS.includes(saved) ? saved : 'spiral') : mountRing(root, list);
      return () => { off(); document.body.classList.remove('is-explore', 'has-torch'); };
    },
    intro(root) { root.querySelector('.explore')?.classList.add('is-in'); }
  };
}

// ---------------------------------------------------------------- Three.js layouts (11.5)
function mount3d(root, list, layout0) {
  const N = list.length, el = $('.explore__stage', root), titleEl = $('.explore__title', root), idxEl = $('.explore__i', root);
  let alive = true, offAfter = () => { }, sceneObj = null, hudObj = null;
  const cleanups = [];
  const views = list.map(s => stage.add({ ...spec(s), key: s.id, offscreen: { w: 384, h: 216 }, interactive: false, enabled: false }));
  cleanups.push(() => views.forEach(v => stage.remove(v)));
  const pal = list.map(paletteOf);
  const st = { layout: layout0, cur: 0, pan: [0, 0], zoom: 1, travel: 0, drag: null, hover: -1, t0: 0, dive: null };
  const W = 1.6, H = 0.9;

  // target transform of item i in a layout: position, scale, facing
  const place = (lay, i, aspect) => {
    if (lay === 'grid') {
      const cols = Math.max(1, Math.round(Math.sqrt(N * 1.7 * aspect / 1.6))), rows = Math.ceil(N / cols);
      const c = i % cols, r = Math.floor(i / cols);
      return { p: [(c - (cols - 1) / 2) * (W + 0.28), -(r - (rows - 1) / 2) * (H + 0.32), 0], s: 1, face: 'cam', span: Math.max(rows * (H + 0.32), cols * (W + 0.28) / aspect) };
    }
    if (lay === 'spiral') {
      const r = 0.78 * Math.sqrt(i + 0.6), a = i * 2.39996;
      return { p: [Math.cos(a) * r * 1.35, Math.sin(a) * r, -i * 0.06], s: clamp(1.05 - i * 0.012, 0.6, 1.05), face: 'cam', span: 2.4 * Math.sqrt(N + 1) * 0.78 };
    }
    const a = i * 2.39996 + 0.6;
    return { p: [Math.cos(a) * 1.55, Math.sin(a) * 1.0, -i * 2.4], s: 0.9, face: 'axis', span: 3 };
  };
  const goTo = (i, say = true) => {
    st.cur = ((i % N) + N) % N;
    titleEl.textContent = list[st.cur].title; titleEl.href = url('/work/' + list[st.cur].slug);
    idxEl.textContent = pad(st.cur + 1);
    if (st.layout === 'tunnel') st.travel = st.cur * 2.4;
    if (say) announce(`${list[st.cur].title} — ${st.cur + 1} / ${N}`);
  };
  const setLayout = lay => {
    if (!LAYOUTS.includes(lay)) return;
    st.layout = lay; st.t0 = performance.now(); st.pan = [0, 0]; st.zoom = 1;
    sessionStorage.setItem('metaglsl-layout', lay);
    $$('[data-layout]', root).forEach(b => { const on = b.dataset.layout === lay; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', String(on)); });
    if (lay === 'tunnel') st.travel = st.cur * 2.4;
  };
  $$('[data-layout]', root).forEach(b => b.addEventListener('click', () => setLayout(b.dataset.layout)));
  setLayout(layout0);
  goTo(0, false);
  const open = i => {
    if (st.dive) return;
    st.dive = { i, t0: performance.now() };
    setTimeout(() => navigate(url('/work/' + list[i].slug), true, { mode: 'droste' }), dur('--dur-3', 600));
  };

  getLayer().then(L => {
    if (!alive) return;
    if (!L) { state.noThree = true; rerender(); return; }
    const TH = L.T, b = brand();
    const scene = new TH.Scene(), cam = new TH.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 90);
    scene.add(cam);
    // backdrop: a faint log-polar spiral in ember, far behind (the signature of the artworks)
    const back = new TH.Mesh(new TH.PlaneGeometry(2, 2), new TH.ShaderMaterial({
      depthWrite: false, depthTest: false,
      uniforms: { uC: { value: new TH.Vector3(...b.ember) }, uK: { value: new TH.Vector3(...b.marble) }, uTime: { value: 0 }, uAsp: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
      fragmentShader: `uniform vec3 uC, uK; uniform float uTime, uAsp; varying vec2 vUv;
        void main(){ vec2 q = (vUv - 0.5) * vec2(uAsp, 1.0); float r = length(q), a = atan(q.y, q.x);
          float l = log(r + 1e-3);
          float sp = smoothstep(0.92, 1.0, 0.5 + 0.5 * sin(l * 9.0 - uTime * 0.25 + a * 4.0));
          float sp2 = smoothstep(0.96, 1.0, 0.5 + 0.5 * sin(l * 5.0 + uTime * 0.12 - a * 3.0));
          vec3 c = uC * sp * 0.05 * smoothstep(1.2, 0.1, r) + uK * sp2 * 0.025 * smoothstep(1.3, 0.3, r);
          gl_FragColor = vec4(vec3(0.043, 0.043, 0.047) + c, 1.0); }`
    }));
    back.frustumCulled = false; back.renderOrder = -1;
    scene.add(back);
    const geo = new TH.PlaneGeometry(W, H);
    const items = list.map((s, i) => {
      const m = new TH.Mesh(geo, glassMaterial(TH, {}, i));
      m.material.uniforms.uC0.value.set(...pal[i][0]); m.material.uniforms.uC1.value.set(...pal[i][1]);
      m.userData.i = i;
      scene.add(m);
      return { m, from: null, focus: 0, pos: new TH.Vector3(), q: new TH.Quaternion(), sc: 1 };
    });
    const motes = dust(TH, isTouch ? 400 : 900, [14, 9, -40, 4]);
    motes.material.uniforms.uBend.value = 0;
    motes.material.uniforms.uTint.value.set(...b.pearl);
    motes.frustumCulled = false;
    scene.add(motes);
    const hud = titleOverlay(TH), title = hud.mesh;
    const tState = { shown: -1 };
    sceneObj = scene; hudObj = hud.scene;

    const ray = new TH.Raycaster(), ndc = new TH.Vector2(), tq = new TH.Quaternion(), mtx = new TH.Matrix4(), up = new TH.Vector3(0, 1, 0), tmp = new TH.Vector3();
    const pick = (x, y) => {
      ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight * 2 - 1));
      ray.setFromCamera(ndc, cam);
      const hit = ray.intersectObjects(items.map(o => o.m), false)[0];
      return hit ? hit.object.userData.i : -1;
    };
    const cursorEl = $('.cursor');
    const down = e => { st.drag = { x: e.clientX, y: e.clientY, moved: 0 }; el.setPointerCapture?.(e.pointerId); };
    const move = e => {
      if (st.drag) {
        const dx = e.clientX - st.drag.x, dy = e.clientY - st.drag.y; st.drag.x = e.clientX; st.drag.y = e.clientY; st.drag.moved += Math.abs(dx) + Math.abs(dy);
        if (st.layout === 'tunnel') st.travel = clamp(st.travel - dy * 0.01 - dx * 0.006, 0, (N - 1) * 2.4);
        else { st.pan[0] -= dx * 0.004 * st.zoom; st.pan[1] += dy * 0.004 * st.zoom; }
        return;
      }
      const h = pick(e.clientX, e.clientY);
      if (h !== st.hover) { st.hover = h; el.classList.toggle('is-over', h >= 0); cursorEl?.classList.toggle('is-view', h >= 0); }
    };
    const upH = e => {
      if (!st.drag) return;
      const moved = st.drag.moved; st.drag = null;
      if (moved < 6) { const h = pick(e.clientX, e.clientY); if (h >= 0) { if (h === st.cur) open(h); else goTo(h); } }
    };
    const wheel = e => {
      e.preventDefault();
      if (st.layout === 'tunnel') st.travel = clamp(st.travel + (e.deltaY + e.deltaX) * 0.004, 0, (N - 1) * 2.4);
      else st.zoom = clamp(st.zoom * (1 + e.deltaY * 0.001), 0.45, 1.8);
    };
    const keys = e => {
      if (e.target.closest('input, textarea, select')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { goTo(st.cur + 1); e.preventDefault(); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { goTo(st.cur - 1); e.preventDefault(); }
      if (e.key === 'Enter' && document.activeElement === el) open(st.cur);
      if (['1', '2', '3'].includes(e.key) && !e.target.closest('a')) setLayout(LAYOUTS[+e.key - 1]);
    };
    el.addEventListener('pointerdown', down);
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerup', upH);
    el.addEventListener('wheel', wheel, { passive: false });
    addEventListener('keydown', keys);
    cleanups.push(() => { removeEventListener('pointermove', move); removeEventListener('pointerup', upH); removeEventListener('keydown', keys); cursorEl?.classList.remove('is-view'); });

    let lightC = null;
    light.source = () => lightC;
    cleanups.push(() => { light.source = null; });
    let last = performance.now(), isWarm = false;
    // programs compiled in the background first (no frozen frame)
    L.warm({ scene, camera: cam }, hud).then(() => { isWarm = true; if (alive) $('.explore', root)?.classList.add('is-ready'); });
    const camPos = new TH.Vector3(0, 0, 8), camLook = new TH.Vector3();
    offAfter = onAfter(gl => {
      if (!alive || !isWarm) return;
      document.body.classList.add('has-torch');
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      const freeze = stage.opts.freezeTime, time = freeze != null ? freeze : now / 1000;
      const rect = new DOMRect(0, 0, innerWidth, innerHeight), aspect = rect.width / rect.height;
      // morph: each work leaves its old place with a small delay (stagger), eased
      const k0 = (now - st.t0) / dur('--dur-4', 900);
      let span = 3;
      items.forEach((o, i) => {
        const P = place(st.layout, i, aspect);
        span = P.span;
        const e = freeze != null ? 1 : clamp(k0 - i * 0.025);
        const ee = e < 0.5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2;
        tmp.set(P.p[0], P.p[1], P.p[2]);
        o.pos.lerp(tmp, freeze != null ? 1 : 0.08 + ee * 0.25);
        o.m.position.copy(o.pos);
        // facing (+z of the plane towards): the camera (grid, spiral) or the axis of the tunnel
        if (P.face === 'axis') mtx.lookAt(tmp.set(0, 0, o.pos.z + 2.2), o.pos, up);
        else mtx.lookAt(tmp.set(o.pos.x, o.pos.y, o.pos.z + 10), o.pos, up);
        tq.setFromRotationMatrix(mtx);
        o.q.slerp(tq, freeze != null ? 1 : 0.1);
        o.m.quaternion.copy(o.q);
        o.sc = lerp(o.sc, P.s * (1 + o.focus * 0.06), freeze != null ? 1 : 0.12);
        o.m.scale.setScalar(o.sc);
      });
      // camera
      const fovK = Math.tan(cam.fov * Math.PI / 360);
      const cp = items[st.cur].pos;
      if (st.layout === 'tunnel') {
        tmp.set(Math.sin(st.travel * 0.4) * 0.25, Math.cos(st.travel * 0.3) * 0.15, -st.travel + 3.6);
        camLook.lerp(tmp.clone().setZ(tmp.z - 4), freeze != null ? 1 : 0.1);
      } else {
        const dist = (span * 0.62 / fovK + 1.2) * st.zoom;
        tmp.set(st.pan[0] + cp.x * 0.35, st.pan[1] + cp.y * 0.35, dist);
        camLook.lerp(new TH.Vector3(st.pan[0] + cp.x * 0.35, st.pan[1] + cp.y * 0.35, 0), freeze != null ? 1 : 0.1);
      }
      if (st.dive) {
        const e = clamp((now - st.dive.t0) / dur('--dur-3', 600)), it = items[st.dive.i].m;
        const tgt = it.position.clone().addScaledVector(new TH.Vector3(0, 0, 1).applyQuaternion(it.quaternion), 1.0);
        tmp.lerp(tgt, e * e * (3 - 2 * e));
        camLook.lerp(it.position, e);
      }
      camPos.lerp(tmp, freeze != null ? 1 : 0.08);
      const [mx, my] = torchPoint();
      cam.position.set(camPos.x + (mx / innerWidth - 0.5) * 0.25, camPos.y - (my / innerHeight - 0.5) * 0.15, camPos.z);
      cam.lookAt(camLook);
      cam.aspect = aspect; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      ndc.set(mx / innerWidth * 2 - 1, -(my / innerHeight * 2 - 1));
      const dir = new TH.Vector3(ndc.x, ndc.y, 0.5).unproject(cam).sub(cam.position).normalize();
      // live views for the works near the camera only
      const order = items.map((o, i) => [i, o.pos.distanceTo(cam.position)]).sort((a, c) => a[1] - c[1]);
      const liveSet = new Set(order.slice(0, 12).map(x => x[0]));
      items.forEach((o, i) => {
        const v = views[i]; v.enabled = liveSet.has(i);
        const u = o.m.material.uniforms;
        u.tMap.value = L.live(v); u.uHas.value = v.cache ? 1 : 0;
        o.focus = lerp(o.focus, i === st.hover || i === st.cur ? 1 : 0, freeze != null ? 1 : 0.1);
        u.uFocus.value = o.focus; u.uTime.value = time; u.uTorch.value.copy(dir);
      });
      back.material.uniforms.uTime.value = time; back.material.uniforms.uAsp.value = aspect;
      const M = motes.material.uniforms;
      M.uCam.value.copy(cam.position); M.uDir.value.copy(dir); M.uTime.value = time; M.uPx.value = stage.canvas.width / innerWidth; M.uAudio.value = light.audio.level;
      lightC = pal[st.cur][0];
      // title of the current work (SDF), burning from one to the next
      const tu = title.material.uniforms;
      if (tState.shown !== st.cur) {
        tu.uDis.value = Math.min(1, tu.uDis.value + dt * 3.2);
        if (tu.uDis.value >= 1 || tState.shown < 0) {
          const sd = sdfTexture(TH, shortTitle(list[st.cur]), displayCanvasFont());
          tu.tSdf.value = sd.tex; tu.uUsed.value = sd.used; title.userData.aspect = sd.aspect;
          tu.uC0.value.set(...pal[st.cur][0]); tu.uC1.value.set(...pal[st.cur][1]); tu.uC2.value.set(...pal[st.cur][2]);
          tState.shown = st.cur;
        }
      } else tu.uDis.value = Math.max(0, tu.uDis.value - dt * 1.4);
      if (freeze != null && tState.shown === st.cur) tu.uDis.value = 0; // frozen time: the title fully drawn
      hud.place(aspect, innerWidth < 700 ? 0.085 : 0.12, 0.16);
      tu.uTime.value = time;
      tu.tMap.value = L.live(views[st.cur]); tu.uHasMap.value = views[st.cur].cache ? 1 : 0;
      tu.uRes.value.set(stage.canvas.width, stage.canvas.height);
      const slow = L.render(gl, rect, scene, cam, { focus: cam.position.distanceTo(items[st.cur].pos), profile: PROFILES.explore, tint: pal[st.cur][1], time, overlay: hud });
      if (slow) setTimeout(() => { state.noThree = true; rerender(); }, 0);
    }, 0);
  });
  return () => { alive = false; offAfter(); cleanups.forEach(f => { try { f(); } catch { } }); if (sceneObj) dispose(sceneObj); if (hudObj) dispose(hudObj); };
}

// ---------------------------------------------------------------- fallback: the 3D ring of 6.3
function mountRing(root, list) {
  const N = list.length, R = 6;
  const W = Math.min(4.6, 2 * R * Math.sin(Math.PI / Math.max(N, 3)) * 0.82);
  const views = list.map(s => stage.add({ ...spec(s), key: s.id, offscreen: { w: 448, h: 252 }, interactive: false, enabled: false }));
  const cam = { rot: 0, target: 0, vel: 0, drag: false, lastX: 0, moved: 0, hover: -1, cur: -1 };
  const el = $('.explore__stage', root), titleEl = $('.explore__title', root), idxEl = $('.explore__i', root);
  const step = Math.PI * 2 / N;
  const fov = 62 * Math.PI / 180;
  let quads = [];
  const project = (x, y, z) => {
    const f = 1 / Math.tan(fov / 2), aspect = innerWidth / innerHeight;
    const near = 0.1, far = 100;
    return [x * f / aspect, y * f, (z * (far + near) / (near - far)) + (2 * far * near / (near - far)), -z];
  };
  const offAfter = onAfter((gl, api) => {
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
      const rx = Math.cos(a), rz = Math.sin(a);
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
  }, 0);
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
    offAfter();
    views.forEach(v => stage.remove(v));
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('keydown', keys);
  };
}
