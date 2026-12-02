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

test('build: rejects a Windows path as base', async () => {
  await assert.rejects(build({ base: 'C:/Program Files/Git/metaglsl', quiet: true, out: path.join(os.tmpdir(), 'mg-never') }), /Invalid base/);
});
