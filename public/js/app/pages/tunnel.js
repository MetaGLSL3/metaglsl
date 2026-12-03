// The Tunnel (11.4): the home page becomes a descent into a tunnel, an echo of the
// artworks' own tunnels. The works line the walls, one per station, in catalogue
// order, each a live texture behind cut glass (11.7). Scrolling drives the depth
// (with a dwell at every station); the camera rolls in the bends and turns towards
// the work in front of it, whose palette lights the walls and the interface (11.8).
// The torch of the cursor lights the dust (11.9); the title of the work is drawn in
// the scene, in signed distance field, and burns from one work to the next (11.10).
// Clicking a work dives into it, and the page opens with the infinite zoom (11.6).
//
// Accessibility (11.18): the collection is a real list of links (the index on the
// right), Tab follows it and moves the tunnel, ← → step from work to work, the work
// in front is announced; the scene is aria-hidden.
import { $, $$, esc, href, url, pad, clamp, lerp, splitText, cartouche, shortTitle, T, isTouch } from '../util.js';
import { state, stage, scroller, fx, spec, onAfter, announce } from '../core.js';
import { navigate, rerender } from '../router.js';
import { getLayer, threeAllowed, glassMaterial, wallMaterial, dust, titleOverlay, sdfTexture, displayCanvasFont, dispose, path, PROFILES } from '../gl3.js';
import { light, torchPoint } from '../light.js';
import { paletteOf, brand } from '../brand.js';
import { dur } from '../transition.js';

const D = 9; // distance between two stations
export const tunnelOn = () => threeAllowed() && state.shaders.length > 0;

export function tunnelHtml() {
  const S = state.settings, list = state.shaders, n = list.length;
  return `
  <section class="tunnel" aria-labelledby="hero-title" style="--vh-stations:${n * 80 + 120}">
    <div class="tunnel__pin">
      <div class="tunnel__torch" aria-hidden="true"></div>
      <div class="tunnel__hud">
        <div class="tunnel__head">
          <p class="hero__eyebrow mono"><span class="dot"></span>${esc(S.tagline || '')}</p>
          <h1 class="tunnel__site split" id="hero-title" data-hero tabindex="-1">${splitText(S.heroTitle || S.siteName)}</h1>
        </div>
        <div class="tunnel__now" aria-hidden="true">
          <span class="tunnel__cat"></span>
          <span class="tunnel__count mono"><b class="tunnel__i">00</b> / ${pad(n)}</span>
        </div>
        <nav class="tunnel__index" aria-label="${T.tunnelIndex}">
          <ol>${list.map((s, i) => `<li><a href="${href('/work/' + s.slug)}" data-i="${i}">${cartouche(s, i)}<span class="tunnel__name">${esc(shortTitle(s))}</span></a></li>`).join('')}</ol>
        </nav>
        <p class="tunnel__hint mono" data-hero>${T.tunnelHint}</p>
        <div class="tunnel__progress" aria-hidden="true"><span></span></div>
      </div>
    </div>
  </section>`;
}

/** @param {HTMLElement} root @returns {() => void} */
export function mountTunnel(root) {
  const list = state.shaders, N = list.length;
  const sec = $('.tunnel', root), pin = $('.tunnel__pin', root);
  if (!sec) return () => { };
  let alive = true, layer = null, sceneObj = null, hudObj = null, offAfter = () => { };
  const cleanups = [];
  const html = document.documentElement;
  const native = scroller.native;

  // ---- pinning and progress (CSS sticky with the native scroll, a transform with the smooth one)
  const geo = { top: 0, h: 1 };
  const measure = () => { geo.top = scroller.offsetOf(sec); geo.h = sec.offsetHeight; };
  measure();
  const ro = new ResizeObserver(measure); ro.observe(sec);
  cleanups.push(() => ro.disconnect());
  let p = 0;
  fx.hooks.push(() => {
    const span = Math.max(1, geo.h - innerHeight), y = scroller.current - geo.top;
    p = clamp(y / span);
    if (!native) pin.style.transform = `translate3d(0,${clamp(y, 0, span).toFixed(1)}px,0)`;
    sec.style.setProperty('--p', p.toFixed(4));
  });

  // ---- camera along the stations: dwell at each one (smootherstep between stations)
  const stationOf = pp => {
    const s = pp * N - 0.5, k = Math.floor(s), f = s - k, e = f * f * f * (f * (f * 6 - 15) + 10);
    return clamp(k + e, -0.65, N - 1);
  };
  const scrollFor = i => geo.top + (i + 0.5) / N * Math.max(1, geo.h - innerHeight);
  const goTo = i => scroller.to(scrollFor(clamp(i, 0, N - 1)));

  // ---- the works as offscreen views (live textures)
  const views = list.map(s => stage.add({ ...spec(s), key: s.id, offscreen: { w: 512, h: 288 }, interactive: false, enabled: false }));
  cleanups.push(() => views.forEach(v => stage.remove(v)));
  const pal = list.map(paletteOf);

  // ---- keyboard and the index (11.18)
  const links = $$('.tunnel__index a', root);
  let focus = -1, annT = 0;
  links.forEach(a => a.addEventListener('focus', () => { if (html.classList.contains('kbd')) goTo(+a.dataset.i); }));
  const keys = e => {
    if (!alive || e.target.closest('input, textarea, select')) return;
    const r = sec.getBoundingClientRect();
    if (r.bottom < innerHeight * 0.5 || r.top > innerHeight * 0.5) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' && e.altKey) { e.preventDefault(); goTo(Math.round(stationOf(p)) + 1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' && e.altKey) { e.preventDefault(); goTo(Math.round(stationOf(p)) - 1); }
    if (e.key === 'Enter' && (document.activeElement === document.body || document.activeElement === root || document.activeElement?.id === 'hero-title') && focus >= 0) { e.preventDefault(); open(focus); }
  };
  addEventListener('keydown', keys);
  cleanups.push(() => { removeEventListener('keydown', keys); clearTimeout(annT); });

  // ---- the scene (Three.js, loaded on demand)
  const fallback = () => { if (!alive) return; state.noThree = true; rerender(); };
  let dive = null; // { i, t0, from, to }
  const open = i => {
    if (dive || i < 0) return;
    dive = { i, t0: performance.now() };
    setTimeout(() => navigate(url('/work/' + list[i].slug), true, { mode: 'droste' }), dur('--dur-3', 600));
  };

  getLayer().then(L => {
    if (!alive) return;
    if (!L) return fallback();
    layer = L;
    const TH = L.T, b = brand();
    const scene = new TH.Scene();
    const cam = new TH.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 80);
    scene.add(cam);
    const len = (N + 1) * D + 12;
    const wallGeo = new TH.CylinderGeometry(3.4, 3.4, len, 56, Math.ceil(len * 1.6), true);
    wallGeo.rotateX(-Math.PI / 2);
    wallGeo.translate(0, 0, 6 - len / 2);
    const wall = new TH.Mesh(wallGeo, wallMaterial(TH, 8));
    wall.material.uniforms.uInk.value.set(...b.ink);
    wall.material.uniforms.uEmber.value.set(...b.ember);
    wall.material.uniforms.uNacre.value.set(...b.nacre);
    wall.material.uniforms.uD.value = D;
    wall.frustumCulled = false;
    scene.add(wall);

    // works on the walls, around the tunnel on the golden angle
    const plane = new TH.PlaneGeometry(2.6, 2.6 * 9 / 16);
    const items = list.map((s, i) => {
      const z = -(i + 1) * D, th = i * 2.39996 + 0.7, pc = path(z);
      const m = new TH.Mesh(plane, glassMaterial(TH, {}, i));
      m.position.set(pc[0] + Math.cos(th) * 1.95, pc[1] + Math.sin(th) * 1.95, z);
      const q = path(z + 3.2);
      m.lookAt(q[0], q[1], z + 3.2);
      m.material.uniforms.uC0.value.set(...pal[i][0]);
      m.material.uniforms.uC1.value.set(...pal[i][1]);
      m.userData.i = i;
      scene.add(m);
      return { m, z, focus: 0 };
    });
    // light at the end of the tunnel: the collection goes on below
    const endZ = -(N + 1) * D - 3, pe = path(endZ);
    const end = new TH.Mesh(new TH.PlaneGeometry(9, 9), new TH.ShaderMaterial({
      transparent: true, depthWrite: false, blending: TH.AdditiveBlending,
      uniforms: { uC: { value: new TH.Vector3(...b.amber) }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uC; uniform float uTime; varying vec2 vUv;
        void main(){ vec2 q = vUv - 0.5; float r = length(q), a = atan(q.y, q.x);
          float rings = 0.5 + 0.5 * sin(log(r + 1e-3) * 18.0 - uTime * 1.2 + a * 3.0);   // a log-polar spiral
          float g = exp(-r * 7.0) * (0.7 + 0.3 * rings);
          gl_FragColor = vec4(uC * g * 1.4, 1.0); }`
    }));
    end.position.set(pe[0], pe[1], endZ);
    scene.add(end);
    const motes = dust(TH, isTouch ? 600 : 1300, [5.4, 5.4, -(N + 1) * D - 6, 5]);
    motes.material.uniforms.uTint.value.set(...b.pearl);
    motes.frustumCulled = false;
    scene.add(motes);

    // title of the work in front, in SDF, drawn after the post-process (11.10)
    const hud = titleOverlay(TH), title = hud.mesh;
    const tState = { shown: -1, want: -1, dis: 1, phase: 'in' };
    const setTitle = i => {
      if (i < 0) return;
      const sd = sdfTexture(TH, shortTitle(list[i]), displayCanvasFont());
      const u = title.material.uniforms;
      u.tSdf.value = sd.tex; u.uUsed.value = sd.used;
      u.uC0.value.set(...pal[i][0]); u.uC1.value.set(...pal[i][1]); u.uC2.value.set(...pal[i][2]);
      title.userData.aspect = sd.aspect;
      tState.shown = i;
    };
    sceneObj = scene; hudObj = hud.scene;

    // pointer: hover a work, torch direction
    const ray = new TH.Raycaster(), ndc = new TH.Vector2(), tmp = new TH.Vector3();
    let hover = -1;
    const cursorEl = $('.cursor'), labelEl = $('.cursor__label');
    const pick = (x, y) => {
      const r = pin.getBoundingClientRect();
      ndc.set((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height * 2 - 1));
      ray.setFromCamera(ndc, cam);
      const hit = ray.intersectObjects(items.map(o => o.m), false)[0];
      return hit ? hit.object.userData.i : -1;
    };
    const move = e => {
      if (e.target.closest('.tunnel__hud a, .tunnel__hud button')) { hover = -1; return; }
      const h = pin.contains(e.target) ? pick(e.clientX, e.clientY) : -1;
      if (h !== hover) {
        hover = h;
        cursorEl?.classList.toggle('is-view', h >= 0);
        if (h >= 0 && labelEl) labelEl.textContent = T.open;
      }
    };
    const click = e => {
      if (e.button !== 0 || e.target.closest('.tunnel__hud a, .tunnel__hud button')) return;
      const h = pick(e.clientX, e.clientY);
      if (h >= 0) open(h);
    };
    addEventListener('pointermove', move, { passive: true });
    pin.addEventListener('click', click);
    cleanups.push(() => { removeEventListener('pointermove', move); cursorEl?.classList.remove('is-view'); });

    // the light of the interface is the palette of the work in front (11.8)
    let lightC = null;
    light.source = () => lightC;
    cleanups.push(() => { light.source = null; });

    const idxEl = $('.tunnel__i', root), catEl = $('.tunnel__cat', root), barEl = $('.tunnel__progress span', root);
    // programs compiled in the background first (no frozen frame), then the scene is drawn
    const warmed = L.warm({ scene, camera: cam }, hud);
    const cur = { cs: -0.65, tx: 0, ty: 0, look: new TH.Vector3(), roll: 0 };
    let last = performance.now(), visible = true;

    warmed.then(() => { if (alive) sec.classList.add('is-ready'); });
    let isWarm = false;
    warmed.then(() => { isWarm = true; });
    offAfter = onAfter(gl => {
      if (!alive || !isWarm) return;
      const rect = pin.getBoundingClientRect();
      visible = rect.bottom > 1 && rect.top < innerHeight - 1;
      document.body.classList.toggle('has-torch', visible);
      if (!visible) { views.forEach(v => v.enabled = false); lightC = null; return; }
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
      const freeze = stage.opts.freezeTime;
      const time = freeze != null ? freeze : now / 1000;
      // camera
      cur.cs = freeze != null ? stationOf(p) : lerp(cur.cs, stationOf(p), 1 - Math.pow(0.0009, dt));
      const cs = cur.cs, k = clamp(Math.floor(cs), 0, N - 1), k2 = clamp(k + 1, 0, N - 1), f = clamp(cs - Math.floor(cs));
      const zc = -(cs + 1) * D + 6.2;
      const pc = path(zc);
      const [mx, my] = torchPoint();
      const ks = freeze != null ? 1 : 0.05; // frozen time (visual tests): no smoothing at all
      cur.tx = lerp(cur.tx, (mx / innerWidth - 0.5) * 0.35, ks); cur.ty = lerp(cur.ty, (my / innerHeight - 0.5) * -0.22, ks);
      cam.position.set(pc[0] + cur.tx, pc[1] + cur.ty, zc);
      if (dive) {
        const e = clamp((now - dive.t0) / dur('--dur-3', 600)), it = items[dive.i].m;
        tmp.copy(it.position).addScaledVector(new TH.Vector3(0, 0, 1).applyQuaternion(it.quaternion), 1.25);
        cam.position.lerp(tmp, e * e * (3 - 2 * e));
      }
      const ahead = path(zc - 7), w = cs < 0 ? clamp(1 + cs * 1.6) : 1;
      const pa = items[k].m.position, pb = items[k2].m.position;
      tmp.set(lerp(pa.x, pb.x, f), lerp(pa.y, pb.y, f), lerp(pa.z, pb.z, f));
      const look = new TH.Vector3(ahead[0], ahead[1], zc - 7).lerp(tmp, 0.72 * w);
      cur.look.lerp(look, freeze != null ? 1 : 0.12);
      cam.lookAt(cur.look);
      const slope = 1.4 * 0.11 * Math.cos(zc * 0.11);
      cur.roll = lerp(cur.roll, -slope * 0.5, ks);
      cam.rotateZ(cur.roll);
      cam.aspect = rect.width / rect.height; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      // torch direction from the cursor (or the focused element)
      ndc.set((mx - rect.left) / rect.width * 2 - 1, -((my - rect.top) / rect.height * 2 - 1));
      const dir = new TH.Vector3(ndc.x, ndc.y, 0.5).unproject(cam).sub(cam.position).normalize();
      // works: live only near the camera; the one in front aligns its facets
      const near = Math.round(clamp(cs, 0, N - 1)), stationW = 1 - Math.abs(cs - Math.round(cs)) * 2;
      const lights = [];
      items.forEach((o, i) => {
        const v = views[i], d = Math.abs(o.z - zc);
        v.enabled = d < 28;
        const u = o.m.material.uniforms;
        u.tMap.value = layer.live(v); u.uHas.value = v.cache ? 1 : 0;
        const tf = (i === hover || (i === near && cs > -0.3 && stationW > 0.45) || (dive && dive.i === i)) ? 1 : 0;
        o.focus = lerp(o.focus, tf, freeze != null ? 1 : 0.08);
        u.uFocus.value = o.focus; u.uTime.value = time; u.uTorch.value.copy(dir);
        lights.push({ i, d, pos: o.m.position, c: pal[i][0], k: (0.55 + o.focus * 1.4) * (v.cache ? 1 : 0.5) });
      });
      lights.sort((a, b2) => a.d - b2.d);
      const W = wall.material.uniforms;
      for (let j = 0; j < 8; j++) {
        const l = lights[j];
        if (l) { W.uLP.value[j].set(l.pos.x, l.pos.y, l.pos.z, l.k); W.uLC.value[j].set(l.c[0], l.c[1], l.c[2]); }
        else W.uLP.value[j].set(0, 0, 0, 0);
      }
      W.uCam.value.copy(cam.position); W.uTorchDir.value.copy(dir); W.uTime.value = time;
      W.uAudio.value = light.audio.bass * 0.8;
      const M = motes.material.uniforms;
      M.uCam.value.copy(cam.position); M.uDir.value.copy(dir); M.uTime.value = time; M.uPx.value = stage.canvas.width / innerWidth; M.uAudio.value = light.audio.level;
      end.material.uniforms.uTime.value = time;
      // HUD and announcement of the work in front
      if (near !== focus && stationW > 0.6 && cs > -0.3) {
        focus = near;
        idxEl.textContent = pad(near + 1);
        catEl.innerHTML = cartouche(list[near], near);
        links.forEach((a, j) => a.classList.toggle('is-on', j === near));
        clearTimeout(annT);
        annT = setTimeout(() => announce(`${list[near].title} — ${near + 1} / ${N}`), 450);
      }
      if (cs < -0.3 && focus !== -1) { focus = -1; links.forEach(a => a.classList.remove('is-on')); idxEl.textContent = '00'; catEl.innerHTML = ''; }
      if (barEl) barEl.style.transform = `scaleY(${p.toFixed(4)})`;
      sec.classList.toggle('is-deep', cs > -0.3);
      lightC = focus >= 0 ? pal[focus][0].map(x => x * (0.55 + 0.45 * stationW)) : null;
      // the title burns from one work to the next
      const want = cs > -0.35 ? near : -1;
      const tu = title.material.uniforms;
      if (want !== tState.shown) { tu.uDis.value = Math.min(1, tu.uDis.value + dt * 3.2); if (tu.uDis.value >= 1) { if (want >= 0) setTitle(want); else tState.shown = -1; } }
      else if (tState.shown >= 0) tu.uDis.value = Math.max(0, tu.uDis.value - dt * 1.6 * (0.4 + stationW));
      title.visible = tState.shown >= 0;
      if (title.visible) {
        hud.place(cam.aspect, innerWidth < 700 ? 0.1 : 0.15, 0.12);
        tu.uTime.value = time;
        tu.tMap.value = layer.live(views[tState.shown]); tu.uHasMap.value = views[tState.shown].cache ? 1 : 0;
        tu.uRes.value.set(Math.round(rect.width * stage.canvas.width / innerWidth), Math.round(rect.height * stage.canvas.width / innerWidth));
      }
      const tint = focus >= 0 ? pal[focus][1] : b.amber;
      const slow = layer.render(gl, rect, scene, cam, { focus: 6.2, profile: PROFILES.home, tint, time, overlay: hud });
      if (slow) setTimeout(fallback, 0);
    }, 0);
  });

  return () => {
    alive = false;
    offAfter();
    cleanups.forEach(f => { try { f(); } catch { } });
    document.body.classList.remove('has-torch');
    if (sceneObj) dispose(sceneObj);
    if (hudObj) dispose(hudObj);
  };
}
