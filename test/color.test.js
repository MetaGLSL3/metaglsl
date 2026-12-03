'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../public/js/color.js');

test('contrast ratio (WCAG)', () => {
  assert.equal(Math.round(C.contrast('#000000', '#ffffff')), 21);
  assert.equal(C.contrast('#777777', '#777777'), 1);
});

test('ensureContrast lightens a dark accent to AA on the site background, keeping the hue', () => {
  const dark = '#3a1060';
  assert.ok(C.contrast(dark, '#0b0b0c') < 4.5);
  const out = C.ensureContrast(dark);
  assert.ok(C.contrast(out, '#0b0b0c') >= 4.5, out);
  const [r, , b] = C.rgb(out);
  assert.ok(b > r, 'still violet: ' + out);
  assert.equal(C.ensureContrast('#d4ff3a'), '#d4ff3a'); // already fine
});

test('dominant: the main vivid hue of an image, null for grey images', () => {
  const px = (n, c) => Array.from({ length: n }, () => [...c, 255]).flat();
  const img = Uint8Array.from([...px(700, [20, 120, 230]), ...px(200, [230, 60, 40]), ...px(500, [128, 128, 128])]);
  const d = C.rgb(C.dominant(img, 1));
  assert.ok(d[2] > d[0] && d[2] > d[1], 'blue wins');
  assert.equal(C.dominant(Uint8Array.from(px(100, [90, 90, 90])), 1), null);
});

test('palette (11.3): distinct hues, the strongest first; a grey image gives its tint', () => {
  const px = (n, c) => Array.from({ length: n }, () => [...c, 255]).flat();
  const img = Uint8Array.from([...px(700, [240, 110, 20]), ...px(300, [30, 200, 150]), ...px(120, [40, 80, 230]), ...px(400, [5, 5, 5])]);
  const p = C.palette(img, 5, 1).map(C.rgb);
  assert.equal(p.length, 3);
  assert.ok(p[0][0] > p[0][2], 'ember first');
  assert.ok(p[1][1] > p[1][0], 'then green');
  assert.ok(p[2][2] > p[2][0], 'then blue');
  const g = C.palette(Uint8Array.from(px(50, [140, 140, 150])), 5, 1);
  assert.equal(g.length, 1);
  assert.deepEqual(C.palette(Uint8Array.from(px(50, [0, 0, 0])), 5, 1), []);
});
