// Admin features of phases 8 to 10: split editor and second window, preview controls,
// command palette, first run, pass graph, debug view, buffers E-H / Cube A / options,
// effects, accent, video / music / LUT media, Shadertoy import and export.
const { test, expect } = require('@playwright/test');
test.skip(({ isMobile }) => isMobile, 'the admin is a desktop tool');

async function login(page, { empty = false } = {}) {
  page.on('pageerror', e => { throw e; });
  page.on('dialog', d => d.accept());
  await page.goto('/admin/');
  await page.fill('#login [name=username]', 'admin');
  await page.fill('#login [name=password]', 'e2e-password');
  await page.click('#login button[type=submit]');
  await expect(page.locator('#app')).toBeVisible({ timeout: 15000 });
  if (!empty) await expect(page.locator('.card[data-i]').first()).toBeVisible();
}
const open = async (page, title) => {
  await page.locator('.card[data-i] .card__name', { hasText: title }).click();
  await expect(page.locator('#edStatus')).toHaveText(/Compil/, { timeout: 15000 });
};

test('8.9 Ctrl+K palette opens a shader', async ({ page }) => {
  await login(page);
  await page.keyboard.press('Control+k');
  await expect(page.locator('#palette')).toBeVisible();
  await page.keyboard.type('feedb');
  await expect(page.locator('#palList [aria-selected="true"]')).toContainText('Feedback');
  await page.keyboard.press('Enter');
  await expect(page.locator('#editor')).toBeVisible();
  await expect(page.locator('#edName')).toHaveText('Feedback');
  // in the editor, the palette lists the passes
  await page.keyboard.press('Control+k');
  await page.keyboard.type('passe buffer');
  await page.keyboard.press('Enter');
  await expect(page.locator('.pass-tab.is-on')).toContainText('Buffer A');
});

test('8.10 first run: a guided start when there is no shader', async ({ page }) => {
  await page.route('**/api/admin/site', async route => {
    const res = await route.fetch(), j = await res.json();
    j.shaders = [];
    await route.fulfill({ response: res, json: j });
  });
  await login(page, { empty: true });
  await expect(page.locator('.first-run')).toBeVisible();
  await page.locator('[data-fr="new"]').click();
  await expect(page.locator('#editor')).toBeVisible();
});

test('8.7 / 8.8 split editor, transport and second window', async ({ page, context }) => {
  await login(page);
  await open(page, 'Feedback');
  // resizable divider
  const split = page.locator('#edSplit');
  const box = await split.boundingBox();
  await page.mouse.move(box.x + 3, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 3 + 200, box.y + 200, { steps: 4 });
  await page.mouse.up();
  const left = await page.evaluate(() => parseFloat(document.querySelector('.ed__body').style.getPropertyValue('--ed-left')));
  expect(left).toBeGreaterThan(44);
  await split.focus();
  await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => parseFloat(document.querySelector('.ed__body').style.getPropertyValue('--ed-left')))).toBeCloseTo(left - 2, 0);
  // pause, frame by frame, empty buffers
  await page.click('#edPause');
  await expect(page.locator('#edPause')).toHaveAttribute('aria-pressed', 'true');
  const frame = async () => +(await page.locator('#edFrame').textContent()).slice(1);
  const f0 = await frame();
  await page.waitForTimeout(400);
  expect(await frame()).toBe(f0);
  await page.click('#edStep');
  await expect.poll(frame).toBe(f0 + 1);
  await page.click('#edReset');
  await expect.poll(frame).toBeLessThanOrEqual(1);
  await page.selectOption('#edRatio', '9/16');
  expect(await page.locator('#edPreviewWrap').evaluate(el => el.style.aspectRatio)).toBe('9 / 16');
  // second window follows the editor
  const [pop] = await Promise.all([context.waitForEvent('page'), page.click('#edPop')]);
  pop.on('pageerror', e => { throw e; });
  await pop.waitForLoadState();
  await expect(pop.locator('#wait')).toBeHidden({ timeout: 10000 });
  await expect(pop.locator('#title')).toHaveText('Feedback');
  await expect(pop.locator('#c')).toHaveCSS('aspect-ratio', '9 / 16');
});

test('10.5 / 10.6 / 10.8 / 10.12 graph, debug view, buffer options, Buffer E, Cube A', async ({ page }) => {
  await login(page);
  await open(page, 'Feedback');
  const graph = page.locator('#edGraph svg');
  await expect(graph.locator('.g-buffer')).toContainText('Buffer A');
  await expect(graph.locator('.g-image')).toContainText('Image');
  await expect(page.locator('.g-self')).toHaveCount(1); // A reads itself
  // debug view
  await page.selectOption('#edDbgPass', 'bufA');
  await expect(page.locator('#edDbgChan')).toBeEnabled();
  await page.selectOption('#edDbgChan', 'r');
  await page.selectOption('#edDbgRange', 'auto');
  await expect(page.locator('#edDbgStats')).toContainText('min', { timeout: 10000 });
  await page.selectOption('#edDbgPass', '');
  // buffer options: half resolution, static
  await page.locator('.pass-tab button', { hasText: 'Buffer A' }).click();
  await page.selectOption('[data-po=scale]', '0.5');
  await expect(graph.locator('.g-buffer .g-sub')).toHaveText('50 %');
  await page.locator('[data-po=static]').check();
  await expect(graph.locator('.g-buffer .g-sub')).toContainText('statique');
  // Buffer E (beyond Shadertoy) is never read: warning
  await page.selectOption('#passAdd', 'bufE');
  await expect(page.locator('.pass-tab.is-on')).toContainText('Buffer E');
  await expect(page.locator('#edStatus')).toHaveText(/Compil/, { timeout: 10000 });
  await expect(page.locator('#edWarn')).toContainText('Buffer E');
  // Cube A pass, read by the image through the channel selector
  await page.selectOption('#passAdd', 'cubeA');
  await expect(page.locator('#passInfo')).toHaveText(/mainCubemap/);
  await expect(page.locator('#edStatus')).toHaveText(/Compil/, { timeout: 10000 });
  await expect(page.locator('[data-po=cubeSize]')).toHaveValue('512');
  await page.locator('.pass-tab button', { hasText: 'Image' }).click();
  await page.selectOption('[data-ch="1"] [data-f=src]', 'cubeA');
  await expect(page.locator('#edGraph .g-cube')).toContainText('Cube A');
  // MRT: a buffer with two outputs offers "Buffer A · output 1"
  const opts = await page.locator('[data-ch="0"] [data-f=src] option').allTextContents();
  expect(opts.some(o => /Buffer A · (sortie|output) 1/.test(o))).toBe(false);
});

test('9.4 / 8.6 effects of a shader, accent from the thumbnail; 10.11 export', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await login(page);
  await open(page, 'Feedback');
  await page.locator('[name=fxMode][value=custom]').check();
  await page.locator('#fxShader [data-fx=exposure]').evaluate(el => { el.value = '1.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.selectOption('#fxShader [data-fx=tonemap]', 'aces');
  await page.click('#edShadertoy');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/Buffer A[\s\S]*Image/);
  await page.click('#edApply');
  // the saved data is read from the request, and not written: the site tests use this shader
  let sent = null;
  await page.route('**/api/site', route => {
    if (route.request().method() !== 'PUT') return route.fallback();
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { ok: true } });
  });
  await page.click('#save');
  await expect.poll(() => sent).not.toBeNull();
  const s = sent.shaders.find(x => x.id === 'm4');
  expect(s.fx).toEqual({ exposure: 1.5, tonemap: 'aces' });
  expect(s.accent).toMatch(/^#[0-9a-f]{6}$/);
});

test('10.2 / 9.5 media: video, music and LUT uploads, channels and import replacement', async ({ page }) => {
  await login(page);
  await page.click('[data-tab=media]');
  await page.setInputFiles('#mediaFile', [
    { name: 'grade.cube', mimeType: '', buffer: Buffer.from('LUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n') },
    { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('....ftypisom') }
  ]);
  await expect(page.locator('.media__item', { hasText: 'grade' })).toContainText('LUT 3D');
  await expect(page.locator('.media__item video')).toHaveCount(1);
  // the LUT is offered in the site effects
  await page.click('[data-tab=settings]');
  await expect(page.locator('[data-fx=lut][data-scope=site] option', { hasText: 'grade' })).toHaveCount(1);
  // Shadertoy import (mocked API): Cube A pass, video replaced by the uploaded clip
  await page.route('**/api/shadertoy?*', route => route.fulfill({
    json: {
      Shader: {
        info: { id: 'abc123', name: 'Mock', username: 'someone', description: '', tags: [] },
        renderpass: [
          { type: 'cubemap', name: 'Cube A', code: 'void mainCubemap(out vec4 o, in vec2 f, in vec3 ro, in vec3 rd){ o = vec4(rd * 0.5 + 0.5, 1.0); }', inputs: [], outputs: [{ id: '4dX3Rr' }] },
          { type: 'image', name: 'Image', code: 'void mainImage(out vec4 o, in vec2 f){ o = texture(iChannel0, vec3(f / iResolution.xy * 2.0 - 1.0, 1.0)) + texture(iChannel1, f / iResolution.xy); }', inputs: [{ channel: 0, ctype: 'cubemap', id: '4dX3Rr', src: '/media/previz/cubemap00.png' }, { channel: 1, ctype: 'video', id: '4sXGzn', src: '/media/a/x.webm' }], outputs: [] }
        ]
      }
    }
  }));
  await page.click('[data-tab=shaders]');
  await page.click('#importBtn');
  await page.fill('#importDlg [name=id]', 'abc123');
  await page.fill('#importDlg [name=key]', 'mock-key');
  await page.locator('#importDlg [name=video]').selectOption(await page.locator('#importDlg [name=video] option', { hasText: 'clip' }).getAttribute('value'));
  await page.click('#importGo');
  await expect(page.locator('#editor')).toBeVisible();
  await expect(page.locator('.pass-tab')).toContainText(['Cube A', 'Image']);
  await expect(page.locator('[data-ch="1"] .ch__url')).toBeVisible();
  await expect(page.locator('[data-ch="1"] [data-f=url]')).toHaveValue(/\/uploads\/clip-.*\.mp4/);
  await expect(page.locator('#toast')).toContainText(/remplacée|replaced/);
});

test('Shadertoy export JSON: pick the shaders to keep, imported as drafts', async ({ page }) => {
  await login(page);
  const shader = (id, name) => ({ ver: '0.1', info: { id, name, published: 'Private', tags: [] },
    renderpass: [{ type: 'image', name: 'Image', code: 'void mainImage(out vec4 o, in vec2 f){ o = vec4(1); }', inputs: [], outputs: [] }] });
  const file = { userName: 'me', shaders: [shader('ExA001', 'Export one'), shader('ExB002', 'Export two'), shader('ExC003', 'Export three')] };
  const before = await page.locator('.card[data-i]').count();
  await page.click('#importBtn');
  await page.setInputFiles('#importFile', { name: 'shaders_all.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.locator('#importList li')).toHaveCount(3);
  await expect(page.locator('#importCount')).toContainText('3 / 3');
  // filter, then uncheck what is shown: only "Export two" goes
  await page.fill('#importFilter', 'two');
  await expect(page.locator('#importList li:not([hidden])')).toHaveCount(1);
  await page.click('#importNone');
  await page.fill('#importFilter', '');
  await page.click('#importNone');
  await page.locator('#importList li', { hasText: 'Export one' }).locator('input').check();
  await page.locator('#importList li', { hasText: 'Export three' }).locator('input').check();
  await expect(page.locator('#importCount')).toContainText('2 / 3');
  await page.click('#importGo');
  await expect(page.locator('#importDlg')).not.toBeVisible();
  await expect(page.locator('.card[data-i]')).toHaveCount(before + 2);
  await expect(page.locator('.card[data-i] .card__name', { hasText: 'Export three' })).toBeVisible();
  await expect(page.locator('.card[data-i] .card__name', { hasText: 'Export two' })).toHaveCount(0);
  // the same file again: the imported ones are marked as already there and unchecked
  await page.click('#importBtn');
  await page.setInputFiles('#importFile', { name: 'shaders_all.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await expect(page.locator('#importList li.dup')).toHaveCount(2);
  await expect(page.locator('#importCount')).toContainText('1 / 3');
});
