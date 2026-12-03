'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { slugify, writeJSONAtomic, readJSON, splitDrafts, mergeDrafts, diffLines } = require('../lib/util.js');
const { validateSite } = require('../lib/validate.js');
const totp = require('../lib/totp.js');

const shader = (o = {}) => ({ id: 'a1', slug: 'liquid', title: 'Liquid', code: 'void mainImage(out vec4 o, in vec2 f){o=vec4(1);}', ...o });
const site = (shaders = [shader()], settings = {}) => ({ settings: { siteName: 'MetaGLSL', ...settings }, shaders });

test('slugify removes accents and symbols', () => {
  assert.equal(slugify('Écran Néon — 2026!'), 'ecran-neon-2026');
  assert.equal(slugify('   '), 'shader');
});

test('writeJSONAtomic + readJSON', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const f = path.join(dir, 'x.json');
  writeJSONAtomic(f, { a: 1 });
  assert.deepEqual(readJSON(f, null), { a: 1 });
  assert.deepEqual(readJSON(path.join(dir, 'missing.json'), { d: 1 }), { d: 1 });
  assert.equal(fs.readdirSync(dir).length, 1, 'no temporary file left behind');
  fs.rmSync(dir, { recursive: true });
});

test('splitDrafts / mergeDrafts keep order and never publish drafts', () => {
  const d = site([shader({ id: 'p1', slug: 'p1' }), shader({ id: 'd1', slug: 'd1', published: false }), shader({ id: 'p2', slug: 'p2' })]);
  const { site: pub, drafts } = splitDrafts(d);
  assert.deepEqual(pub.shaders.map(s => s.id), ['p1', 'p2']);
  assert.deepEqual(drafts.shaders.map(s => s.id), ['d1']);
  assert.deepEqual(mergeDrafts(pub, drafts).shaders.map(s => s.id), ['p1', 'd1', 'p2']);
  assert.ok(!('_pos' in mergeDrafts(pub, drafts).shaders[1]));
});

test('diffLines', () => {
  const d = diffLines('a\nb\nc', 'a\nx\nc');
  assert.deepEqual(d.map(x => x.t + x.s), [' a', '-b', '+x', ' c']);
});

test('validateSite accepts a valid site', () => {
  assert.deepEqual(validateSite(site()), []);
});

test('validateSite rejects bad data', () => {
  const errs = validateSite(site([shader(), shader({ slug: 'Bad Slug', title: '' }), shader({ id: 'b2', slug: 'ok', code: '', channels: [{ src: 'x', filter: 'blur' }] })], { accent: 'red', quality: 4 }));
  const all = errs.join('\n');
  for (const k of ['id', 'slug', 'title', 'code', 'filter', 'accent', 'quality']) assert.match(all, new RegExp(k, 'i'), 'mentions ' + k);
  assert.ok(validateSite(null).length);
});

test('validateSite: buffers A-H, resolution, Cube A, effects, accent, transition', () => {
  const ok = shader({
    buffers: [{ name: 'H', code: 'x', channels: ['bufH.1'], scale: 0.5 }, { name: 'E', code: 'x', size: [64, 64], static: true }],
    cubeA: { code: 'x', channels: ['cube:sky'], size: 512 },
    fx: { bloom: 0.5, tonemap: 'agx', lut: '/uploads/a.cube', none: false }, accent: '#ff8800'
  });
  assert.deepEqual(validateSite(site([ok], { fx: { grain: 0.05 }, transition: 'auto' })), []);
  const bad = shader({
    buffers: [{ name: 'Z', code: 'x' }, { name: 'A', code: 'x', scale: 2, size: [0, 5], static: 'yes' }],
    cubeA: { code: 'x', size: 5000 }, fx: { bloom: 9, tonemap: 'filmic' }, accent: 'blue'
  });
  const all = validateSite(site([bad], { transition: 'spin', fx: { grain: 1 } })).join(' | ');
  for (const k of ['A to H', 'scale', 'size', 'static', 'Cube A size', 'bloom', 'tone mapping', 'accent', 'transition', 'grain']) assert.ok(all.includes(k), 'mentions ' + k + ': ' + all);
});

test('TOTP: RFC 6238 vector and verification window', () => {
  // RFC 6238, SHA-1, secret "12345678901234567890", T = 59 s → 94287082 (8 digits) → last 6 = 287082
  const secret = totp.base32Encode(Buffer.from('12345678901234567890'));
  assert.equal(totp.totp(secret, 59 * 1000), '287082');
  assert.ok(totp.verifyTotp(secret, '287082', 59 * 1000));
  assert.ok(totp.verifyTotp(secret, totp.totp(secret, 59000), 59000 + 30000), 'accepts the previous step');
  assert.ok(!totp.verifyTotp(secret, '000000', 59000));
  assert.match(totp.otpauthURL(secret, 'admin'), /^otpauth:\/\/totp\/MetaGLSL:admin\?secret=/);
  assert.deepEqual(totp.base32Decode(secret), Buffer.from('12345678901234567890'));
});
