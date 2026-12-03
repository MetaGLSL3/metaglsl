// Site features of phases 8 to 10: previous / next, loading states, mobile, accessibility,
// accent, Lab multipass, exports, music channel, Shadertoy copy.
const { test, expect } = require('@playwright/test');

const ready = page => expect(page.locator('body')).not.toHaveClass(/is-loading/, { timeout: 30000 });
const tap = (page, sel) => page.locator(sel).first().dispatchEvent('click');
const notBusy = page => expect.poll(() => page.evaluate(() => window.__metaglsl.state.busy), { timeout: 15000 }).toBe(false);

test.beforeEach(async ({ page }) => {
  page.on('pageerror', e => { throw e; });
});

test('8.2 loading: skeleton until the first frame, then the live shader', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  // shaders on screen lose their placeholder after their first frame; the others keep it
  const onScreen = () => page.evaluate(() => [...document.querySelectorAll('[data-shader]')].filter(el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 2; }).map(el => el.className));
  await expect.poll(async () => (await onScreen()).filter(c => /is-pending|is-skeleton/.test(c)).length, { timeout: 15000 }).toBe(0);
  expect((await onScreen()).length).toBeGreaterThan(0);
  expect(await page.locator('[data-shader]').count()).toBeGreaterThan(2);
});

test('8.2 a shader that fails on this device keeps a still image and a badge', async ({ page }) => {
  await page.route('**/api/site', async route => {
    const res = await route.fetch(), j = await res.json();
    j.shaders.unshift({ id: 'zz', slug: 'broken', title: 'Broken', tags: ['2D'], code: 'void mainImage(out vec4 o, in vec2 f){ o = vec4(nope); }' });
    await route.fulfill({ response: res, json: j });
  });
  await page.goto('/work');
  await ready(page);
  const card = page.locator('[data-shader="zz"]');
  await expect(card).toHaveClass(/is-failed/, { timeout: 15000 });
  await expect(card.locator('.shader-badge')).toHaveText('Still image');
});

test('8.3 previous / next: precompiled, next shader drawn in under 300 ms', async ({ page }) => {
  // best of three tries: SwiftShader draws on the CPU, shared with the other test workers
  let best = Infinity;
  for (let i = 0; i < 3 && best >= 300; i++) {
    await page.goto('/work/liquid');
    await ready(page);
    await expect(page.locator('.pn [data-swift]')).toHaveCount(2);
    await page.waitForTimeout(2500); // idle precompilation of the neighbours
    const ms = await page.evaluate(() => new Promise(res => {
      const st = window.__metaglsl.stage;
      const t0 = performance.now();
      document.querySelectorAll('.pn [data-swift]')[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      const check = () => {
        const v = [...st.views].find(x => x.key === 'k3' && x.priority === 'high');
        if (v && v._drawn) res(performance.now() - t0); else requestAnimationFrame(check);
      };
      check();
    }));
    console.log(`next shader drawn after ${ms.toFixed(0)} ms`);
    best = Math.min(best, ms);
    await expect(page).toHaveURL(/\/work\/tweak$/);
    await expect(page.locator('h1')).toContainText('Tweakable');
    await notBusy(page);
    await expect(page.locator('#curtain')).not.toHaveClass(/is-in/);
  }
  expect(best).toBeLessThan(300);
});

test('8.4 mobile: swipe changes shader, panels open as bottom sheets', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch');
  await page.goto('/work/tweak');
  await ready(page);
  await tap(page, '[data-act="tweak"]');
  const sheet = page.locator('#tweakPanel');
  await expect(sheet).toBeVisible();
  await sheet.evaluate(el => Promise.all(el.getAnimations().map(x => x.finished))); // slide-in
  const box = await sheet.evaluate(el => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return { pos: cs.position, bottom: Math.round(innerHeight - r.bottom), w: Math.round(r.width), vw: innerWidth }; });
  expect(box.pos).toBe('fixed');
  expect(box.bottom).toBe(0);
  expect(box.w).toBe(box.vw);
  await page.locator('#tweakPanel .sheet__close').dispatchEvent('click');
  await expect(sheet).toBeHidden();
  await expect(page.locator('.controls [data-act="tweak"]')).toBeFocused(); // 8.5 focus back
  await page.evaluate(() => {
    const hero = document.querySelector('.detail-hero');
    const ev = (type, x) => hero.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', clientX: x, clientY: 300 }));
    ev('pointerdown', 320); ev('pointerup', 80);
  });
  await expect(page).toHaveURL(/\/work\/feedback$/);
});

test('8.5 filters are announced; reduced motion uses a plain fade', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/work');
  await ready(page);
  await tap(page, '[data-filter="3D"]');
  await expect(page.locator('#announcer')).toHaveText('1 shader shown');
  await page.evaluate(() => {
    window.__classes = [];
    new MutationObserver(() => window.__classes.push(document.getElementById('curtain').className)).observe(document.getElementById('curtain'), { attributes: true });
  });
  await tap(page, 'a[href$="/work/liquid"]');
  await expect(page).toHaveURL(/\/work\/liquid$/);
  await notBusy(page);
  const classes = await page.evaluate(() => window.__classes);
  expect(classes.some(c => /is-fade/.test(c))).toBe(true);
  expect(classes.some(c => /is-gl/.test(c))).toBe(false);
  await expect(page.locator('h1')).toBeFocused();
  await expect(page.locator('#announcer')).toContainText('Liquid');
});

test('8.6 the shader page takes the shader accent, and gives it back', async ({ page }) => {
  await page.goto('/work/feedback');
  await ready(page);
  const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  expect(await accent()).toBe('#3dd6ff');
  await tap(page, '.back');
  await expect(page).toHaveURL(/\/work$/);
  await notBusy(page);
  expect(await accent()).toBe('#d4ff3a');
});

test('9.6 transitions: the mode follows the pair of pages', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/work');
  await ready(page);
  const mode = await page.evaluate(async () => {
    const t = await import('/js/app/transition.js');
    return [t.pick('auto', '/work', '/work/x'), t.pick('auto', '/work/a', '/work/b'), t.pick('auto', '/', '/explore'), t.pick('auto', '/work', '/about'), t.pick('pixelsort', '/', '/about'), t.MODES.includes(t.pick('random', '/', '/'))];
  });
  // the infinite zoom is the default (11.6); detail ↔ detail keeps the ripple
  expect(mode).toEqual(['droste', 'ripple', 'droste', 'droste', 'pixelsort', true]);
});

test('10.10 Lab: one CodeMirror tab per pass, a buffer edit reaches the live view', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/work/feedback');
  await ready(page);
  await tap(page, '[data-act="lab"]');
  await expect(page.locator('.lab__cm .cm-editor')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('[data-lab-pass]')).toHaveText(['Buffer A', 'Image']);
  await tap(page, '[data-lab-pass="bufA"]');
  await page.evaluate(() => {
    const view = window.CM.EditorView.findFromDOM(document.querySelector('.lab__cm .cm-editor'));
    const doc = view.state.doc.toString(), at = doc.indexOf('0.3');
    view.dispatch({ changes: { from: at, to: at + 3, insert: '0.9' } });
  });
  await expect.poll(() => page.evaluate(() => {
    const v = [...window.__metaglsl.stage.views].find(x => x.priority === 'high');
    return v.key.startsWith('lab:') && v.buffers[0].code.includes('0.9');
  }), { timeout: 10000 }).toBe(true);
  await expect(page.locator('.lab__status')).toHaveText(/Compiled/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#labPanel')).toBeHidden();
  await expect(page.locator('.controls [data-act="lab"]')).toBeFocused();
});

test('10.11 copy for Shadertoy; 9.9 PNG 4K export', async ({ page, context, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/work/feedback');
  await ready(page);
  await tap(page, '[data-act="share-menu"]');
  await tap(page, '[data-act="shadertoy"]');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/Buffer A[\s\S]*mainImage[\s\S]*Image[\s\S]*mainImage/);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), tap(page, '[data-act="png4k"]')]);
  const buf = require('fs').readFileSync(await dl.path());
  expect(buf.readUInt32BE(16)).toBe(3840);
  expect(buf.readUInt32BE(20)).toBe(2160);
});

test('10.2 music channel: plays after a click and feeds the spectrum texture', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/work/music');
  await ready(page);
  const btn = page.locator('.controls [data-act="music"]');
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => {
    const m = Object.values(window.__metaglsl.stage.streams).find(x => x.kind === 'music');
    return m ? Math.max(...m.fft) : -1;
  }), { timeout: 10000 }).toBeGreaterThan(50);
  await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
});
