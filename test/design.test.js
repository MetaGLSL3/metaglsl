'use strict';
// Design system (8.1 / 9.7): the stylesheets of the site and the admin only use
// the shared tokens for curves, durations, radii, layers and blur, and every
// variable they read is defined.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const tokens = read('public/css/tokens.css');
const sheets = { 'public/css/style.css': read('public/css/style.css'), 'public/admin/admin.css': read('public/admin/admin.css') };
const defined = css => new Set([...css.matchAll(/(--[\w-]+)\s*:/g)].map(m => m[1]));
const decls = (css, prop) => [...css.matchAll(new RegExp(`(?<![\\w-])${prop}\\s*:\\s*([^;}]+)`, 'g'))].map(m => m[1].trim());

test('tokens.css defines the scales', () => {
  const d = defined(tokens);
  for (const n of ['--space-1', '--space-8', '--text-xs', '--display-xl', '--radius-s', '--radius-pill', '--dur-1', '--dur-5', '--ease-out', '--ease-in-out', '--z-toast', '--blur-m'])
    assert.ok(d.has(n), n);
});

for (const [file, css] of Object.entries(sheets)) {
  test(`${file}: curves and durations come from the tokens`, () => {
    assert.ok(!/cubic-bezier\(/.test(css), 'no raw cubic-bezier');
    for (const v of decls(css, 'transition')) {
      for (const item of v.split(',')) {
        if (/^\s*none\s*$/.test(item)) continue;
        assert.match(item, /var\(--dur-[1-5]\)/, `transition "${item.trim()}"`);
      }
    }
    for (const v of decls(css, 'animation')) {
      if (/infinite/.test(v)) continue; // ambient loops keep their own tempo
      assert.match(v, /var\(--dur-[1-5]\)/, `animation "${v}"`);
    }
  });
  test(`${file}: radii, layers and blur come from the tokens`, () => {
    for (const v of decls(css, 'border-radius')) assert.match(v, /^((var\(--radius-[\w-]+\)|0|50%)\s*)+(!important)?$/, `border-radius "${v}"`);
    for (const v of decls(css, 'z-index')) assert.match(v, /^var\(--z-[\w-]+\)$/, `z-index "${v}"`);
    for (const m of css.matchAll(/blur\((var\([^)]*\)|[^)]*)\)/g)) assert.match(m[1], /^var\(--blur-[sml]\)$/, `blur(${m[1]})`);
  });
  test(`${file}: every variable it reads is defined`, () => {
    const known = new Set([...defined(tokens), ...defined(css), '--d', '--i', '--pos', '--cw', '--shader-accent']);
    const used = new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]));
    for (const u of used) assert.ok(known.has(u), `${u} is not defined`);
  });
}

test('both pages load tokens.css before their own stylesheet', () => {
  const site = read('public/index.html'), admin = read('public/admin/index.html');
  assert.ok(site.indexOf('/css/tokens.css') > 0 && site.indexOf('/css/tokens.css') < site.indexOf('/css/style.css'));
  assert.ok(admin.indexOf('/css/tokens.css') > 0 && admin.indexOf('/css/tokens.css') < admin.indexOf('/admin/admin.css'));
});

test('JavaScript animations read the motion tokens', () => {
  const tr = read('public/js/app/transition.js');
  assert.match(tr, /--dur-4/);
  assert.ok(!/animate\(\s*\d/.test(tr.replace(/animate\(0, 1|animate\(1, 0/g, '')), 'no hard-coded duration');
});
