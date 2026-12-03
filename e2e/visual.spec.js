// Visual regression (9.10): pages at a frozen shader time (?freeze=) and every
// fixture shader rendered at a fixed time, compared with reference images
// (e2e/__screenshots__/<platform>/). The site data is pinned, so the other tests
// that edit it do not change these images.
// Update the references: npx playwright test --project=visual --update-snapshots
const { test, expect } = require('@playwright/test');

const site = require('../test/fixture.js')();
site.shaders.push({
  id: 'm4', slug: 'feedback', title: 'Feedback', accent: '#3dd6ff', tags: ['2D'], year: 2026,
  buffers: [{ name: 'A', code: 'void mainImage(out vec4 o, in vec2 f){ vec4 p = texelFetch(iChannel0, ivec2(f), 0); o = vec4(fract(p.r + 0.01), 0.3, 0.6, 1.0); }', channels: ['bufA'] }],
  code: 'void mainImage(out vec4 o, in vec2 f){ o = texture(iChannel0, f / iResolution.xy); }', channels: ['bufA']
});
const published = site.shaders.filter(s => s.published !== false);

/** @param {import('@playwright/test').Page} page */
async function pin(page) {
  await page.route('**/api/site', route => route.fulfill({ json: { ...site, shaders: published } }));
  await page.emulateMedia({ reducedMotion: 'reduce' });
}
/** waits for the fonts, the end of the preloader and the first frame of the shaders on screen */
async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#preloader')).toHaveCount(0, { timeout: 15000 });
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.is-pending')].filter(el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight * 0.85; }).length), { timeout: 20000 }).toBe(0);
  // with ?freeze=, a shader stops after 60 frames: wait for all drawn views to be still
  await expect.poll(() => page.evaluate(() => [...window.__metaglsl.stage.views].filter(v => v._drawn && v.enabled).every(v => v.frame >= 60)), { timeout: 30000 }).toBe(true);
  await page.waitForTimeout(300);
}
const shot = { animations: /** @type {'disabled'} */ ('disabled'), caret: /** @type {'hide'} */ ('hide'), threshold: 0.1, maxDiffPixelRatio: 0.002 };

for (const [name, url] of [['home', '/'], ['work', '/work'], ['about', '/about'], ['detail-liquid', '/work/liquid'], ['detail-feedback', '/work/feedback']]) {
  test(`page ${name}`, async ({ page }) => {
    await pin(page);
    await page.goto(url + '?freeze=2');
    await settle(page);
    await expect(page).toHaveScreenshot(name + '.png', shot);
  });
}

// the 3D scenes of phase 11 (?three forces them despite the reduced motion of the tests;
// frozen time: cameras without smoothing, seeded randomness)
for (const [name, url, sel] of [['home-tunnel', '/', '.tunnel'], ['explore-3d', '/explore', '.explore']]) {
  test(`scene ${name}`, async ({ page }) => {
    test.setTimeout(90000);
    await pin(page);
    await page.goto(url + '?three&freeze=2');
    await settle(page);
    await expect(page.locator(sel)).toHaveClass(/is-ready/, { timeout: 40000 });
    await page.waitForTimeout(1500);
    // two identical screenshots in a row are needed: slow on the CPU of the CI
    await expect(page).toHaveScreenshot(name + '.png', { ...shot, maxDiffPixelRatio: 0.01, timeout: 30000 });
  });
}

test('shaders at t = 2 s', async ({ page }) => {
  await page.goto('/robots.txt');
  await page.evaluate(() => { document.body.innerHTML = '<canvas id="c" width="16" height="16"></canvas>'; });
  await page.addScriptTag({ url: '/js/shader-engine.js' });
  for (const s of published) {
    const png = await page.evaluate(spec => {
      const w = /** @type {any} */ (window);
      w.stage = w.stage || new w.ShaderStage(document.getElementById('c'), { preserve: true, maxDpr: 1, dither: false });
      const c = w.stage.capture(spec, { width: 320, height: 180, time: 2 });
      return c.toDataURL('image/png');
    }, s);
    expect(Buffer.from(png.split(',')[1], 'base64')).toMatchSnapshot(`shader-${s.slug}.png`, { maxDiffPixelRatio: 0.005 });
  }
});
