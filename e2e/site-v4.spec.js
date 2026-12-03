// Phase 11 — art direction: the home hero, the Explore viewer (fast: one live work),
// the infinite zoom, the palette and live light, the code ornament, the catalogue,
// the lens, the display font. No three.js anywhere.
const { test, expect } = require('@playwright/test');

const ready = page => expect(page.locator('body')).not.toHaveClass(/is-loading/, { timeout: 30000 });
const notBusy = page => expect.poll(() => page.evaluate(() => window.__metaglsl.state.busy), { timeout: 20000 }).toBe(false);
const threeRequested = page => page.evaluate(() => performance.getEntriesByType('resource').some(r => /three/.test(r.name)));

test.beforeEach(async ({ page }) => {
  page.on('pageerror', e => { throw e; });
});

test('the home keeps its hero; the Explore viewer: one live work, keys, rail, address, no 3D library', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  test.setTimeout(90000);
  await page.goto('/');
  await ready(page);
  await expect(page.locator('.hero')).toBeVisible();
  await page.goto('/explore');
  await ready(page);
  // (the admin tests may have renamed it "Liquid renamed" on the shared test server)
  await expect(page.locator('.viewer__title')).toHaveText(/^Liquid/, { timeout: 15000 });
  await expect(page.locator('.rail__item')).toHaveCount(4);
  // fast by design: a single live shader on the page
  expect(await page.evaluate(() => [...window.__metaglsl.stage.views].filter(v => v.enabled && v.code).length)).toBe(1);
  expect(await threeRequested(page)).toBe(false);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.viewer__count b')).toHaveText('02', { timeout: 15000 });
  await expect(page.locator('.viewer__title')).toHaveText('Tweakable', { timeout: 15000 });
  await expect(page.locator('#announcer')).toContainText('Tweakable', { timeout: 15000 });
  await expect(page).toHaveURL(/\/explore\?w=tweak/);
  await expect(page.locator('.rail__item[aria-current="true"]')).toHaveAttribute('data-i', '1');
  await page.locator('.rail__item').nth(2).click();
  await expect(page.locator('.viewer__title')).toHaveText('Feedback', { timeout: 15000 });
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--p0'))).toBe('#3dd6ff');
  // a shared address opens on that work
  await page.goto('/explore?w=music');
  await ready(page);
  await expect(page.locator('.viewer__title')).toHaveText('Music', { timeout: 15000 });
  await expect(page.locator('.viewer__count b')).toHaveText('04', { timeout: 15000 });
});

test('11.6 the infinite zoom is the default transition, and the viewer opens a work', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop');
  await page.goto('/explore');
  await ready(page);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/work\/liquid/, { timeout: 20000 });
  await notBusy(page);
  await expect(page.locator('.detail-title')).toContainText('Liquid');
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
