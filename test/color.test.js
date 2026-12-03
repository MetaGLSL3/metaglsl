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
