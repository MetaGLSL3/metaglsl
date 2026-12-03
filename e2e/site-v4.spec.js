// Phase 11 — art direction and Three.js scenes: the tunnel, Explore layouts, the
// fallbacks, the infinite zoom, the palette and live light, the code ornament,
// the catalogue, the lens, the display font, and the frame rate of the 3D scene.
const { test, expect } = require('@playwright/test');

const ready = page => expect(page.locator('body')).not.toHaveClass(/is-loading/, { timeout: 30000 });
const notBusy = page => expect.poll(() => page.evaluate(() => window.__metaglsl.state.busy), { timeout: 20000 }).toBe(false);
const threeRequested = page => page.evaluate(() => performance.getEntriesByType('resource').some(r => /vendor\/three\.js/.test(r.name)));

test.beforeEach(async ({ page }) => {
  page.on('pageerror', e => { throw e; });
});

test('11.4 / 11.18 the tunnel: real links, keyboard, announcements, the scene runs', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop: the index is hidden on small screens');
  test.setTimeout(90000);
  await page.goto('/?three');
  await ready(page);
  await expect(page.locator('.tunnel')).toBeVisible();
  await expect(page.locator('.hero')).toHaveCount(0);
  // the collection is a list of real links, with their catalogue cartouche
  const links = page.locator('.tunnel__index a');
  await expect(links).toHaveCount(4);
  await expect(links.first().locator('.cat')).toBeVisible();
  await expect.poll(() => threeRequested(page)).toBe(true);
  await expect(page.locator('.tunnel')).toHaveClass(/is-ready/, { timeout: 30000 });
  // 11.17: the scene draws frames (frame rate measured, logged for the record)
  // (SwiftShader compiles each artwork on the CPU the first time it is drawn: frames resume after)
  const flow = () => page.evaluate(() => new Promise(res => { const s = window.__metaglsl.stage, n = s.frameNo; setTimeout(() => res(s.frameNo - n), 1000); }));
  await expect.poll(flow, { timeout: 40000, intervals: [0] }).toBeGreaterThan(3);
  console.log(`tunnel: ${(await page.evaluate(() => window.__metaglsl.stage.frameRate)).toFixed(1)} images/s (SwiftShader, CPU)`);
  // Tab reaches the index; focusing a link moves the tunnel to that work and announces it
  await page.locator('#hero-title').focus();
  await page.keyboard.press('Tab');
  let guard = 0;
  while (!(await page.evaluate(() => document.activeElement?.matches('.tunnel__index a'))) && guard++ < 15) await page.keyboard.press('Tab');
  await page.keyboard.press('Tab'); // second work
  await expect(page.locator('.tunnel__index a.is-on')).toHaveAttribute('data-i', '1', { timeout: 20000 });
  await expect(page.locator('#announcer')).toContainText('Tweakable', { timeout: 10000 });
  // → steps to the next work
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.tunnel__index a.is-on')).toHaveAttribute('data-i', '2', { timeout: 20000 });
  await expect(page.locator('.tunnel__i')).toHaveText('03');
  // the scene is hidden from screen readers
  await expect(page.locator('#stage')).toHaveAttribute('aria-hidden', 'true');
});

test('11.17 fallbacks: ?lite, reduced motion, and no three.js outside the home and Explore', async ({ page, browser, isMobile }) => {
  test.skip(isMobile, 'desktop');
  test.setTimeout(120000); // two browser contexts, on a busy CPU
  await page.goto('/?lite');
  await ready(page);
  await expect(page.locator('.hero')).toBeVisible();
  await expect(page.locator('.tunnel')).toHaveCount(0);
  expect(await threeRequested(page)).toBe(false);
  await page.goto('/work/feedback');
  await ready(page);
  await page.waitForTimeout(500);
  expect(await threeRequested(page)).toBe(false);
  // reduced motion: the plain interface (the ring of 6.3 in Explore)
  const ctx = await browser.newContext({ reducedMotion: 'reduce', baseURL: 'http://127.0.0.1:3333' });
  const p2 = await ctx.newPage();
  await p2.goto('/');
  await ready(p2);
  await expect(p2.locator('.hero')).toBeVisible();
  await p2.goto('/explore');
  await ready(p2);
  await expect(p2.locator('.explore')).not.toHaveClass(/is-3d/);
  expect(await threeRequested(p2)).toBe(false);
  await ctx.close();
});

test('11.5 Explore: three layouts, keys 1 2 3, the choice is kept, ← → announce', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/explore?three');
  await ready(page);
  await expect(page.locator('.explore')).toHaveClass(/is-3d/);
  const btn = l => page.locator(`[data-layout="${l}"]`);
  await expect(btn('spiral')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('1');
  await expect(btn('grid')).toHaveAttribute('aria-pressed', 'true');
  await btn('tunnel').click();
  await expect(btn('tunnel')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => sessionStorage.getItem('metaglsl-layout'))).toBe('tunnel');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.explore__title')).toHaveText('Tweakable');
  await expect(page.locator('#announcer')).toContainText('Tweakable');
  await expect(page.locator('.explore__i')).toHaveText('02');
});

test('11.6 the infinite zoom is the default transition, and opening a work from the tunnel works', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/?three');
  await ready(page);
  await page.locator('.tunnel__index a').nth(2).click();
  await expect(page).toHaveURL(/\/work\/feedback/);
  await notBusy(page);
  await expect(page.locator('.detail-title')).toContainText('Feedback');
  expect(await page.evaluate(async () => (await import('/js/app/transition.js')).pick('auto', '/', '/work/x'))).toBe('droste');
});

test('11.3 / 11.8 palette of the artwork and its live light; 11.11 the code is written while it compiles', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/work');
  await ready(page);
  // a client-side navigation: the code ornament appears, then fades away
  await page.evaluate(() => { window.__sawCode = false; new MutationObserver(() => { const c = document.querySelector('.codeplay'); if (c && !c.hidden && c.textContent.length > 20) window.__sawCode = true; }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
  await page.locator('.fcard[href$="/work/feedback"]').dispatchEvent('click');
  await notBusy(page);
  await expect.poll(() => page.evaluate(() => window.__sawCode), { timeout: 10000 }).toBe(true);
  await expect(page.locator('.codeplay')).toHaveCount(0, { timeout: 15000 });
  // palette on the page, live light read from the image
  await expect(page.locator('.detail-hero')).toHaveClass(/has-palette/);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--p0'))).toBe('#3dd6ff');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--live').trim()), { timeout: 10000 }).not.toBe('242 240 235');
  // leaving the page gives the brand palette back
  await page.locator('.back').dispatchEvent('click');
  await notBusy(page);
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--p0'))).toBe('');
});

test('11.13 catalogue: cartouches and the timeline; 11.12 display font; 11.16 lens over a thumbnail', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/work');
  await ready(page);
  await expect(page.locator('.fcard .cat').first()).toContainText('N°');
  const tl = page.locator('.timeline a');
  await expect(tl).toHaveCount(4);
  await expect(tl.first()).toHaveAttribute('href', /\/work\//);
  expect(await page.evaluate(() => document.documentElement.dataset.display)).toBe('fraunces');
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.page-head h1')).fontFamily)).toMatch(/Fraunces/);
  // bring the first card into view (smooth scroll: the window scrolls, the page follows)
  await page.evaluate(() => { const r = document.querySelector('.fcard__media').getBoundingClientRect(); window.scrollTo(0, scrollY + r.top - 120); });
  await page.waitForTimeout(1500);
  const box = await page.locator('.fcard__media').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
  await expect(page.locator('.cursor')).toHaveClass(/is-lens/);
});

test('11.15 the sound reacts only when it is on', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/work');
  await ready(page);
  const lvl = await page.evaluate(async () => (await import('/js/app/sound.js')).audioLevel(window.__metaglsl.stage));
  expect(lvl.on).toBe(false);
  expect(lvl.level).toBe(0);
});
