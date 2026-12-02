const { test, expect } = require('@playwright/test');

// The site uses its own smooth scroller (a transformed container): Playwright's automatic
// "scroll into view" cannot move it, so clicks are dispatched directly on the elements.
const ready = page => expect(page.locator('body')).not.toHaveClass(/is-loading/, { timeout: 30000 });
const tap = (page, sel) => page.locator(sel).first().dispatchEvent('click');

test.beforeEach(async ({ page }) => {
  page.on('pageerror', e => { throw e; });
});

test('home loads, preloader leaves, shaders render', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expect(page.locator('h1').first()).toBeVisible();
  expect(await page.evaluate(() => !!window.__metaglsl && window.__metaglsl.stage.supported)).toBe(true);
});

test('navigation to a shader page and back', async ({ page }) => {
  await page.goto('/work');
  await ready(page);
  await tap(page, 'a[href$="/work/liquid"]');
  await expect(page).toHaveURL(/\/work\/liquid$/);
  await expect(page.locator('h1')).toContainText('Liquid');
  await expect(page.locator('h1')).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/work$/);
});

test('drafts are never public', async ({ page }) => {
  const res = await page.goto('/work/secret-draft');
  await ready(page);
  await expect(page.locator('main')).not.toContainText('Secret draft');
  const api = await (await page.request.get('/api/site')).json();
  expect(api.shaders.map(s => s.id)).not.toContain('b2');
  expect(res.status()).toBeLessThan(500);
});

test('tweak panel changes a uniform', async ({ page }) => {
  await page.goto('/work/tweak');
  await ready(page);
  await tap(page, '[data-act="tweak"]');
  await expect(page.locator('#tweakPanel')).toBeVisible();
  await page.locator('#tweakPanel input[type=range]').first().evaluate(el => { el.value = '4'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  const v = await page.evaluate(() => [...window.__metaglsl.stage.views].map(x => x.params && x.params.uSpeed).find(x => x != null));
  expect(v).toBe(4);
});

test('keyboard: skip link, then focus moves into the page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboard');
  await page.goto('/');
  await ready(page);
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#page')).toBeFocused();
});

test('mobile menu opens and closes', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the burger is only shown on small screens');
  await page.goto('/');
  await ready(page);
  await tap(page, '.nav__burger');
  await expect(page.locator('.nav__burger')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#menu a').first()).toBeVisible();
  await tap(page, '.nav__burger');
  await expect(page.locator('.nav__burger')).toHaveAttribute('aria-expanded', 'false');
});

test('without WebGL: still images and a message, no crash', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...a) { return /webgl/i.test(type) ? null : get.call(this, type, ...a); };
  });
  await page.goto('/work');
  await ready(page);
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('body')).toContainText(/WebGL/i);
});
