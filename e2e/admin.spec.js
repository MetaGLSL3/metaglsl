const { test, expect } = require('@playwright/test');
test.skip(({ isMobile }) => isMobile, 'the admin is a desktop tool');

async function login(page) {
  await page.goto('/admin/');
  await page.fill('#login [name=username]', 'admin');
  await page.fill('#login [name=password]', 'e2e-password');
  await page.click('#login button[type=submit]');
  await expect(page.locator('#app')).toBeVisible({ timeout: 15000 });
}

test('wrong password is refused', async ({ page }) => {
  await page.goto('/admin/');
  await page.fill('#login [name=username]', 'admin');
  await page.fill('#login [name=password]', 'nope');
  await page.click('#login button[type=submit]');
  await expect(page.locator('.login__err')).not.toBeEmpty();
});

test('edit a shader: compile error, fix, apply, save, undo', async ({ page }) => {
  page.on('dialog', d => d.accept());
  await login(page);
  await expect(page.locator('.card[data-i]')).toHaveCount(5);
  await page.locator('.card[data-i] .card__name', { hasText: 'Liquid' }).click();
  await expect(page.locator('#edStatus')).toHaveText(/Compil/);
  const editor = page.locator('.cm-content');
  await editor.click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('oops ');
  await expect(page.locator('#edStatus')).toHaveText(/erreur|error/i, { timeout: 5000 });
  await expect(page.locator('.err-line').first()).toBeVisible();
  for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
  await expect(page.locator('#edStatus')).toHaveText(/Compil/, { timeout: 5000 });
  await page.fill('#edForm [name=title]', 'Liquid renamed');
  await page.click('#edApply');
  await expect(page.locator('#dirty')).toHaveClass(/is-on/);
  await page.click('#save');
  await expect(page.locator('#toast')).toContainText(/Enregistré|Saved/);
  const data = await (await page.request.get('/api/site')).json();
  expect(data.shaders.find(s => s.id === 'a1').title).toBe('Liquid renamed');
  await page.click('#undoBtn');
  await expect(page.locator('.card[data-i] .card__name', { hasText: /^Liquid$/ })).toBeVisible();
});

test('language switch', async ({ page }) => {
  await login(page);
  await page.locator('[data-lang-toggle]').last().click();
  await expect(page.locator('[data-tab=settings]')).toContainText('Site content');
  await page.locator('[data-lang-toggle]').last().click();
  await expect(page.locator('[data-tab=settings]')).toContainText('Contenu du site');
});

test('publish in dry-run mode', async ({ page }) => {
  await login(page);
  await page.click('[data-tab=publish]');
  await page.click('#pubGo');
  await expect(page.locator('#pubState')).toHaveClass(/is-live/, { timeout: 90000 });
  await expect(page.locator('#pubLog')).toContainText('Dry run');
});
