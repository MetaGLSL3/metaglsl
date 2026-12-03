'use strict';
// Phase 11 — art direction and Three.js scenes: budget, tokens, catalogue numbers,
// palette at build, light that never colours the text, data validation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('11.17 budget: three.js bundle ≤ 150 KB gzip, loaded on demand only', () => {
  const b = fs.readFileSync(path.join(ROOT, 'public/vendor/three.js'));
  const gz = zlib.gzipSync(b, { level: 9 }).length;
  assert.ok(gz <= 150 * 1024, `three.js is ${(gz / 1024).toFixed(0)} KB gzip`);
  // never in the page itself, never imported statically by the app
  assert.ok(!read('public/index.html').includes('three'), 'not in index.html');
  for (const f of fs.readdirSync(path.join(ROOT, 'public/js/app'), { recursive: true })) {
    if (!String(f).endsWith('.js')) continue;
    assert.ok(!/from\s+['"][^'"]*three/.test(read('public/js/app/' + f)), f + ' imports three statically');
  }
  assert.match(read('public/js/app/gl3.js'), /import\(.*\/vendor\/three\.js/);
});

test('11.1 tokens: brand colours in hex and OKLCH, the base colours come from them', () => {
  const t = read('public/css/tokens.css');
  for (const n of ['ink', 'nacre', 'ember', 'amber', 'infrared', 'pearl', 'marble', 'glacier']) {
    assert.match(t, new RegExp(`--${n}: #[0-9a-f]{6};`), n + ' hex');
    assert.match(t, new RegExp(`--${n}: oklch\\(`), n + ' oklch');
  }
  assert.match(t, /--bg: var\(--ink\)/);
  assert.match(t, /--fg: var\(--nacre\)/);
  const d = read('DESIGN.md');
  for (const h of ['Palette', 'Matière', 'Typographie', 'Mouvement', 'Règles']) assert.match(d, new RegExp('## .*' + h), h);
});

test('11.8 / 11.18 the live light never colours the text', () => {
  const css = read('public/css/style.css');
  const colorDecls = [...css.matchAll(/(?<![\w-])color\s*:\s*([^;}]+)/g)].map(m => m[1]);
  for (const v of colorDecls) assert.ok(!/--live\b/.test(v), 'color: ' + v);
  // the palette of the title is lightened to AA at build (checked below)
});

test('11.13 catalogue numbers', async () => {
  global.window = {}; global.matchMedia = () => ({ matches: false, addEventListener() { } });
  const u = await import('../public/js/app/util.js');
  assert.deepEqual(u.catalog({ title: '1130 A', year: 2026 }), { code: '1130 A', month: 11, day: 30, letter: 'A', label: 'Nov 30', rest: '', year: 2026 });
  assert.equal(u.catalog({ title: '1127 A (UFO) Optimized' }).rest, 'UFO Optimized');
  assert.equal(u.catalog({ title: '1130 G1  (Barnsley fern)' }).letter, 'G1');
  assert.equal(u.catalog({ title: 'Porous Infinity' }), null);
  assert.equal(u.catalog({ title: '2411 C' }), null, 'month 24 does not exist');
  assert.equal(u.shortTitle({ title: '1201 A (Blobs Tunnel)' }), 'Blobs Tunnel');
  assert.equal(u.shortTitle({ title: '1130 A' }), '1130 A');
  assert.match(u.cartouche({ title: '1130 A', year: 2026 }, 0), /<b>11<i>·<\/i>30<\/b><em>A<\/em>/);
  assert.match(u.cartouche({ title: 'Liquid', year: 2026 }, 4), /N°05/);
});

test('11.3 palette: validated, and lightened to AA at build', async () => {
  const { validateSite, TRANSITIONS } = require('../lib/validate.js');
  const fixture = require('./fixture.js');
  const ok = fixture();
  ok.shaders[0].palette = ['#ff6a1f', '#3fae8c'];
  ok.settings.displayFont = 'bodoni'; ok.settings.transition = 'droste'; ok.settings.tunnel = false;
  assert.deepEqual(validateSite(ok), []);
  assert.ok(TRANSITIONS.includes('droste'));
  const bad = fixture();
  bad.shaders[0].palette = ['red'];
  bad.settings.displayFont = 'comic';
  const errs = JSON.stringify(validateSite(bad));
  assert.match(errs, /palette/);
  assert.match(errs, /displayFont/);

  const { build } = require('../build.js');
  const { contrast } = require('../public/js/color.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-p11-'));
  const site = fixture();
  site.shaders[0].palette = ['#2a0f05', '#3fae8c'];
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  await build({ dataFile: path.join(dir, 'site.json'), out: path.join(dir, 'out'), quiet: true });
  const pub = JSON.parse(fs.readFileSync(path.join(dir, 'out/data/site.json'), 'utf8'));
  for (const c of pub.shaders[0].palette) assert.ok(contrast(c, '#0b0b0c') >= 4.5, c);
  assert.ok(fs.existsSync(path.join(dir, 'out/vendor/three.js')), 'three.js is published');
  assert.ok(fs.existsSync(path.join(dir, 'out/fonts/fraunces-var.woff2')), 'display fonts are published');
  fs.rmSync(dir, { recursive: true, force: true });
});
