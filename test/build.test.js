'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { build } = require('../build.js');
const fixture = require('./fixture.js');

test('build: pages, SEO files, no drafts, no admin', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-build-'));
  const dataFile = path.join(dir, 'site.json');
  fs.writeFileSync(dataFile, JSON.stringify(fixture()));
  const out = path.join(dir, 'out');
  const r = await build({ base: 'metaglsl', dataFile, out, quiet: true });
  assert.equal(r.shaders, 1);
  const has = p => fs.existsSync(path.join(out, p));
  for (const p of ['index.html', 'work/index.html', 'about/index.html', 'explore/index.html', 'demo/index.html', 'process/index.html', 'work/liquid/index.html', '404.html', '.nojekyll', 'sitemap.xml', 'robots.txt', 'data/site.json']) assert.ok(has(p), p);
  assert.ok(!has('admin'), 'admin is never published');
  assert.ok(!has('work/secret-draft'), 'draft page not generated');
  const data = fs.readFileSync(path.join(out, 'data/site.json'), 'utf8');
  assert.ok(!data.includes('Secret draft'), 'draft not in public data');
  const detail = fs.readFileSync(path.join(out, 'work/liquid/index.html'), 'utf8');
  assert.match(detail, /<title>Liquid/);
  assert.match(detail, /og:title/);
  assert.match(detail, /application\/ld\+json/);
  assert.match(detail, /rel="canonical" href="https:\/\/example\.test\/site\/work\/liquid\/"/);
  assert.match(detail, /href="\/metaglsl\//, 'links use the base path');
  assert.match(fs.readFileSync(path.join(out, 'sitemap.xml'), 'utf8'), /work\/liquid/);
  assert.match(fs.readFileSync(path.join(out, '404.html'), 'utf8'), /noindex/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('build: accent contrast (AA), Shadertoy converter and the Lab editor are published', async () => {
  const { contrast } = require('../public/js/color.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-build-'));
  const dataFile = path.join(dir, 'site.json');
  const site = fixture();
  site.shaders[0].accent = '#3a1060'; // too dark on #0b0b0c
  fs.writeFileSync(dataFile, JSON.stringify(site));
  const out = path.join(dir, 'out');
  await build({ base: 'metaglsl', dataFile, out, quiet: true });
  const pub = JSON.parse(fs.readFileSync(path.join(out, 'data/site.json'), 'utf8'));
  assert.ok(contrast(pub.shaders[0].accent, '#0b0b0c') >= 4.5, pub.shaders[0].accent);
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  const st = html.match(/src="\/metaglsl\/(assets\/shadertoy\.[0-9a-f]+\.js|js\/shadertoy\.js\?v=\w+)"/);
  assert.ok(st, 'shadertoy.js linked');
  assert.ok(fs.existsSync(path.join(out, st[1].split('?')[0])), 'shadertoy.js emitted');
  assert.ok(fs.existsSync(path.join(out, 'vendor/codemirror.js')), 'CodeMirror for the Lab');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('build: rejects a Windows path as base', async () => {
  await assert.rejects(build({ base: 'C:/Program Files/Git/metaglsl', quiet: true, out: path.join(os.tmpdir(), 'mg-never') }), /Invalid base/);
});
