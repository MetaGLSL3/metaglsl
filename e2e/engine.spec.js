// Engine tests on a real WebGL context (SwiftShader in CI): multipass, Cube A,
// MRT, buffer resolution, pause / step, debug view, colour pipeline, captures.
const { test, expect } = require('@playwright/test');

test.skip(({ isMobile }) => isMobile, 'engine tests run once, on desktop');

/** Loads the engine on a blank page of the test server and creates a 256×256 stage. */
async function boot(page, opts = {}) {
  await page.goto('/robots.txt');
  await page.evaluate(() => { document.body.innerHTML = '<canvas id="c" style="width:256px;height:256px;display:block"></canvas>'; });
  await page.addScriptTag({ url: '/js/shader-engine.js' });
  await page.evaluate(o => {
    const stage = new ShaderStage(document.getElementById('c'), Object.assign({ preserve: true, maxDpr: 1, dither: false }, o));
    /** renders n frames (16 ms apart) */
    const frames = n => { for (let i = 0; i < n; i++) { window.__now += 16; stage.render(window.__now); } };
    /** pixel of the canvas (0..255), y from the bottom */
    const px = (x, y) => { const gl = stage.gl, p = new Uint8Array(4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [...p]; };
    window.__now = performance.now();
    stage.last = window.__now;
    Object.assign(window, { stage, frames, px, view: o2 => stage.add({ el: document.getElementById('c'), interactive: false, ...o2 }) });
  }, opts);
}
const IMG = body => `void mainImage(out vec4 c, in vec2 p){ vec2 uv = p / iResolution.xy; ${body} }`;

test('Buffer A accumulates in float (feedback), image reads it', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(code => {
    const v = view({ key: 'acc', code: code.img, buffers: [{ name: 'A', code: code.buf, channels: ['bufA'] }], channels: ['bufA'] });
    frames(40);
    return { px: px(128, 128), frame: v.frame, float: stage.caps.floatBuffers };
  }, { buf: IMG('c = texture(iChannel0, uv) + vec4(1.0);'), img: IMG('c = vec4(texture(iChannel0, uv).r / 100.0);') });
  expect(r.float).toBe(true);
  // buffer = number of frames drawn (the first frames are spent compiling)
  expect(r.frame).toBeGreaterThan(30);
  expect(Math.abs(r.px[0] - r.frame / 100 * 255)).toBeLessThanOrEqual(1.5);
});

test('Buffers E-H and several outputs (MRT)', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    const buf = 'void mainImage(out vec4 a, out vec4 b, in vec2 p){ a = vec4(0.25); b = vec4(0.75); }';
    view({ key: 'mrt', code: 'void mainImage(out vec4 c, in vec2 p){ vec2 uv = p / iResolution.xy; c = vec4(texture(iChannel0, uv).r, texture(iChannel1, uv).r, texture(iChannel2, uv).r, 1.0); }',
      buffers: [{ name: 'E', code: buf }, { name: 'H', code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, p / iResolution.xy) * 0.5; }', channels: ['bufE.1'] }],
      channels: ['bufE', 'bufE.1', 'bufH'] });
    frames(3);
    return px(10, 10);
  });
  expect(Math.abs(r[0] - 64)).toBeLessThanOrEqual(2);   // output 0 = 0.25
  expect(Math.abs(r[1] - 191)).toBeLessThanOrEqual(2);  // output 1 = 0.75
  expect(Math.abs(r[2] - 96)).toBeLessThanOrEqual(2);   // H = 0.75 × 0.5
});

test('Cube A: mainCubemap faces match the cubemap directions', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    view({ key: 'cube', cubeA: { code: 'void mainCubemap(out vec4 c, in vec2 p, in vec3 o, in vec3 d){ c = vec4(d * 0.5 + 0.5, 1.0); }', size: 64 },
      code: 'void mainImage(out vec4 c, in vec2 p){ vec3 d = p.x < 128.0 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, -1.0); c = texture(iChannel0, d); }', channels: ['cubeA'] });
    frames(3);
    return [px(64, 128), px(192, 128)];
  });
  expect(r[0].slice(0, 3).map(x => Math.round(x / 255 * 4) / 4)).toEqual([1, 0.5, 0.5]);
  expect(r[1].slice(0, 3).map(x => Math.round(x / 255 * 4) / 4)).toEqual([0.5, 0.5, 0]);
});

test('Buffer resolution, fixed size and static buffers', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    const img = 'void mainImage(out vec4 c, in vec2 p){ vec2 uv = p / iResolution.xy; c = vec4(texture(iChannel0, uv).r, texture(iChannel1, uv).r, texture(iChannel2, uv).r, 1.0); }';
    view({ key: 'res', code: img, channels: ['bufA', 'bufB', 'bufC'], buffers: [
      { name: 'A', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(iResolution.x / 256.0); }', scale: 0.5 },
      { name: 'B', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(iResolution.y / 256.0); }', size: [32, 64] },
      { name: 'C', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(float(iFrame) / 255.0); }', static: true }
    ] });
    frames(20);
    return px(100, 100);
  });
  expect(Math.abs(r[0] - 128)).toBeLessThanOrEqual(1); // 128 / 256
  expect(Math.abs(r[1] - 64)).toBeLessThanOrEqual(1);  // 64 / 256
  expect(r[2]).toBe(0);                                  // static: computed once at iFrame 0
});

test('Resize keeps the buffer content; pause freezes it; step advances one frame', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    const v = view({ key: 'keep', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(texture(iChannel0, vec2(0.1)).r / 100.0); }',
      channels: ['bufA'], buffers: [{ name: 'A', code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, p / iResolution.xy) + vec4(1.0); }', channels: ['bufA'] }] });
    frames(12);
    const a = px(10, 10)[0], fa = v.frame;
    document.getElementById('c').style.width = '200px';
    frames(10);
    const b = px(10, 10)[0], fb = v.frame;
    v.paused = true; frames(10);
    const c = px(10, 10)[0], f1 = v.frame;
    stage.step(v); frames(3);
    return { a, fa, b, fb, c, f1, f2: v.frame, d: px(10, 10)[0] };
  });
  const val = f => f / 100 * 255;
  expect(Math.abs(r.a - val(r.fa))).toBeLessThanOrEqual(1.5);
  expect(r.fb).toBe(r.fa + 10);
  expect(Math.abs(r.b - val(r.fb))).toBeLessThanOrEqual(1.5); // content survived the resize
  expect(r.c).toBe(r.b);                                      // paused: no change
  expect(r.f2).toBe(r.f1 + 1);                                // exactly one more frame
  expect(Math.abs(r.d - val(r.f2))).toBeLessThanOrEqual(1.5);
});

test('Debug view: one buffer, one channel, fixed and automatic range', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    const v = view({ key: 'dbg', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0, 0.0, 0.0, 1.0); }', channels: ['bufA'],
      buffers: [{ name: 'A', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(0.2, 3.0, -1.0, 1.0); }' }] });
    v.debug = { pass: 'bufA', channel: 'g', range: [0, 4] };
    frames(3);
    const fixed = px(50, 50);
    v.debug = { pass: 'bufA', channel: 'rgba', range: 'auto' };
    frames(3);
    return { fixed, auto: px(50, 50), stats: v.debugStats };
  });
  expect(r.fixed.slice(0, 3).every(x => Math.abs(x - 191) <= 1)).toBe(true); // 3 / 4
  expect(r.stats.range).toEqual([-1, 3]);
  expect(r.auto.slice(0, 3).map(x => Math.round(x / 255 * 20) / 20)).toEqual([0.3, 1, 0]);
});

test('Dither removes banding in a dark gradient', async ({ page }) => {
  const measure = async dither => {
    await boot(page, { dither, fixed: false });
    return page.evaluate(() => {
      view({ key: 'grad', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(vec3(p.x / iResolution.x * 6.0 / 255.0), 1.0); }' });
      frames(2);
      const gl = stage.gl, w = 256, h = 64, d = new Uint8Array(w * h * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
      // mean of each 8-column block vs the exact value: banding shows as a large error
      let err = 0;
      for (let b = 0; b < w / 8; b++) {
        let s = 0;
        for (let y = 0; y < h; y++) for (let x = b * 8; x < b * 8 + 8; x++) s += d[(y * w + x) * 4];
        err = Math.max(err, Math.abs(s / (8 * h) - ((b * 8 + 4) / w) * 6));
      }
      return { err, float: !!stage.hfmt };
    });
  };
  const banded = await measure(false), smooth = await measure(true);
  expect(smooth.float).toBe(true);
  expect(banded.err).toBeGreaterThan(0.35);
  expect(smooth.err).toBeLessThan(0.2);
});

test('Effects: tone mapping, bloom, LUT, none', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(async () => {
    const dot = 'void mainImage(out vec4 c, in vec2 p){ c = vec4(vec3(length(p - iResolution.xy * 0.5) < 4.0 ? 8.0 : 0.0), 1.0); }';
    const v = view({ key: 'fx', code: dot });
    v.fx = ShaderStage.mergeFx({}, {});
    frames(2);
    const plain = { centre: px(128, 128), near: px(128, 150) };
    v.fx = ShaderStage.mergeFx({}, { bloom: 1, bloomThreshold: 0.5, tonemap: 'aces' });
    frames(2);
    const bloom = { centre: px(128, 128), near: px(128, 150) };
    v.code = 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0); }'; v.key = 'fx2';
    v.fx = ShaderStage.mergeFx({}, { tonemap: 'aces' });
    frames(3);
    const aces = px(10, 10);
    // LUT that inverts the colours
    const lines = ['LUT_3D_SIZE 2'];
    for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let rr = 0; rr < 2; rr++) lines.push(`${1 - rr} ${1 - g} ${1 - b}`);
    const url = URL.createObjectURL(new Blob([lines.join('\n')]));
    v.fx = ShaderStage.mergeFx({}, { lut: url });
    frames(1); await new Promise(r => setTimeout(r, 300)); frames(2);
    const lut = px(10, 10);
    return { plain, bloom, aces, lut };
  });
  expect(r.plain.near[0]).toBeLessThanOrEqual(1); // no bloom: black next to the dot (±1 dither)
  expect(r.bloom.near[0]).toBeGreaterThan(3); // bloom: light spreads
  expect(r.bloom.centre[0]).toBeGreaterThan(250);
  expect(Math.abs(r.aces[0] - 232)).toBeLessThanOrEqual(2); // ACES(1.0) = 0.804 linear → 232
  expect(r.lut[0]).toBeGreaterThan(250);      // black → white through the LUT
});

test('Tiled capture equals the whole capture; recorder steps exact times', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    const spec = { id: 't', code: 'void mainImage(out vec4 c, in vec2 p){ vec2 uv = p / iResolution.xy; c = vec4(uv, fract(iTime), 1.0); }' };
    const a = stage.capture(spec, { width: 300, height: 200, time: 0.5 }), b = stage.capture(spec, { width: 300, height: 200, time: 0.5, tileSize: 128 });
    const da = a.getContext('2d').getImageData(0, 0, 300, 200).data, db = b.getContext('2d').getImageData(0, 0, 300, 200).data;
    let diff = 0;
    for (let i = 0; i < da.length; i++) diff = Math.max(diff, Math.abs(da[i] - db[i]));
    const rec = stage.recorder(spec, { width: 64, height: 64, fps: 10, time: 0 });
    const blues = [0, 1, 2].map(() => rec.next()[2]);
    rec.dispose();
    const blur = stage.recorder(spec, { width: 64, height: 64, fps: 1, time: 0, blur: 4 });
    const avg = blur.next()[2];
    blur.dispose();
    return { diff, topLeftGreen: da[1], blues, avg };
  });
  expect(r.diff).toBeLessThanOrEqual(2);       // only the dither differs
  expect(r.topLeftGreen).toBeGreaterThan(250); // rows are top-down
  expect(r.blues.map(b => Math.round(b / 25.5))).toEqual([0, 1, 2]);
  expect(Math.abs(r.avg - 95)).toBeLessThanOrEqual(4); // mean of 0, .25, .5, .75
});

test('Graph-level checks: guard, first frame, prepare, compile progress', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(() => {
    let first = 0, degraded = '';
    const v = view({ key: 'g', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(0.0, 0.0, 0.0, 1.0); }', guard: true, onFirstFrame: () => first++, onDegraded: x => degraded = x,
      buffers: [{ name: 'A', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(0.0); }' }] });
    frames(50);
    const spec = { key: 'next', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0); }' };
    stage.prepare(spec);
    let ready = false;
    for (let i = 0; i < 50 && !ready; i++) ready = stage.isReady(spec);
    const p = stage.warmup();
    return { first, degraded, ready, p, stats: stage.compileStats, frame: v.frame };
  });
  expect(r.first).toBe(1);
  expect(r.degraded).toBe('blank');
  expect(r.ready).toBe(true);
  expect(r.p).toBe(1);
  expect(r.stats.total).toBe(2);
});

test('Video channel plays a video from the media library', async ({ page }) => {
  await boot(page);
  const r = await page.evaluate(async () => {
    // a short red video, encoded in the page with the site's exporter (WebCodecs + WebM muxer)
    const { encodeWebM } = await import('/js/app/webm.js');
    const red = new Uint8ClampedArray(64 * 64 * 4).map((_, i) => i % 4 === 0 || i % 4 === 3 ? 255 : 0);
    const blob = await encodeWebM({ width: 64, height: 64, fps: 30, count: 30, frame: () => red });
    const url = URL.createObjectURL(blob);
    view({ key: 'vid', code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, p / iResolution.xy); }', channels: ['video:' + url] });
    for (let i = 0; i < 60; i++) { frames(1); await new Promise(res => setTimeout(res, 30)); if (px(128, 128)[0] > 200) break; }
    return px(128, 128);
  });
  expect(r[0]).toBeGreaterThan(200);
  expect(r[1]).toBeLessThan(60);
});

test('WebGL1 fallback: multipass works, Cube A and MRT report a clear error', async ({ page }) => {
  await boot(page, { webgl1: true });
  const r = await page.evaluate(() => {
    const cube = stage.compileSpec('c1', { code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0); }', cubeA: { code: 'void mainCubemap(out vec4 c, in vec2 p, in vec3 o, in vec3 d){ c = vec4(1.0); }' } });
    const mrt = stage.compileSpec('c2', { code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0); }', buffers: [{ name: 'A', code: 'void mainImage(out vec4 a, out vec4 b, in vec2 p){ a = b = vec4(1.0); }' }] });
    return { gl1: stage.webgl1, cube: cube.errors.map(e => e.message), mrt: mrt.errors.map(e => e.message) };
  });
  expect(r.gl1).toBe(true);
  expect(r.cube).toEqual(['Cube A needs WebGL2']);
  expect(r.mrt).toEqual(['Several outputs (MRT) need WebGL2']);
});
