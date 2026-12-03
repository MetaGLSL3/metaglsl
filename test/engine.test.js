'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ShaderStage = require('../public/js/shader-engine.js');

test('parseParams: sliders and colours', () => {
  const p = ShaderStage.parseParams(`
uniform float uSpeed; // @slider 0 5 1
uniform int uSteps; // @slider 1 64 16
uniform vec3 uTint; // @color #ff8000
uniform float notAParam;`);
  assert.equal(p.length, 3);
  assert.deepEqual(p[0], { name: 'uSpeed', type: 'float', kind: 'slider', min: 0, max: 5, def: 1, step: 0.025 });
  assert.equal(p[1].step, 1);
  assert.deepEqual(p[2].def, [1, 128 / 255, 0]);
});

test('parseErrors maps lines to the pass and to Common', () => {
  const log = 'ERROR: 0:12: \'foo\' : undeclared identifier\nERROR: 0:25: syntax error\n';
  const e = ShaderStage.parseErrors(log, { headerLines: 10, commonLines: 5, pass: 'bufA' });
  assert.deepEqual(e[0], { type: 'ERROR', line: 2, pass: 'common', message: '\'foo\' : undeclared identifier' });
  assert.deepEqual(e[1], { type: 'ERROR', line: 10, pass: 'bufA', message: 'syntax error' });
});

test('normChannel defaults and legacy values', () => {
  assert.equal(ShaderStage.normChannel('noise').src, 'tex:rgba256');
  const b = ShaderStage.normChannel('bufA');
  assert.equal(b.src, 'bufA');
  assert.ok(['linear', 'nearest', 'mipmap'].includes(b.filter));
  assert.deepEqual(ShaderStage.normChannel({ src: 'tex:rock', filter: 'nearest', wrap: 'clamp', vflip: false }).filter, 'nearest');
});

test('inputsOf detects webcam, mic, keyboard and sound', () => {
  const i = ShaderStage.inputsOf({ channels: ['webcam', 'keyboard'], buffers: [{ name: 'A', channels: ['mic'] }], sound: 'vec2 mainSound(int s, float t){return vec2(0);}' });
  assert.deepEqual(i, { webcam: true, mic: true, keyboard: true, sound: true, video: false, music: false });
  assert.deepEqual(ShaderStage.inputsOf({ channels: [] }), { webcam: false, mic: false, keyboard: false, sound: false, video: false, music: false });
  const m = ShaderStage.inputsOf({ channels: ['video:/uploads/a.mp4'], cubeA: { code: 'x', channels: [{ src: 'music:/uploads/b.mp3' }] } });
  assert.equal(m.video, true); assert.equal(m.music, true);
});

test('outputsOf counts the colour outputs of mainImage (MRT)', () => {
  assert.equal(ShaderStage.outputsOf('void mainImage(out vec4 c, in vec2 p){}'), 1);
  assert.equal(ShaderStage.outputsOf('void mainImage( out vec4 a, out vec4 b, out vec4 c, in vec2 p ){}'), 3);
  assert.equal(ShaderStage.outputsOf(''), 1);
});

test('normChannel: new sources (buffers E-H, outputs, Cube A, video, music)', () => {
  assert.equal(ShaderStage.normChannel('bufH').filter, 'linear');
  assert.equal(ShaderStage.normChannel('bufA.2').wrap, 'clamp');
  assert.equal(ShaderStage.samplerKind('cubeA'), 'Cube');
  assert.equal(ShaderStage.normChannel('video:/uploads/v.mp4').wrap, 'clamp');
  assert.equal(ShaderStage.normChannel('music:/uploads/m.mp3').filter, 'linear');
});

test('passGraph: links, unused buffer, empty and missing inputs', () => {
  const g = ShaderStage.passGraph({
    code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, p) + texture(iChannel1, p); }',
    channels: ['bufA', 'none', 'bufC'],
    buffers: [
      { name: 'A', code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, p); }', channels: ['bufA'] },
      { name: 'B', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1); }', channels: [] }
    ]
  });
  assert.deepEqual(g.nodes.map(n => n.id), ['bufA', 'bufB', 'image']);
  assert.ok(g.edges.some(e => e.from === 'bufA' && e.to === 'image' && e.channel === 0));
  assert.ok(g.edges.some(e => e.from === 'bufA' && e.to === 'bufA'));
  const types = g.warnings.map(w => w.type + ':' + w.pass).sort();
  assert.deepEqual(types, ['empty:image', 'missing:image', 'unused:bufB']);
});

test('passGraph: Cube A, MRT outputs and inputs', () => {
  const g = ShaderStage.passGraph({
    code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, vec3(1)) + texture(iChannel1, p); }',
    channels: ['cubeA', 'bufA.1'],
    cubeA: { code: 'void mainCubemap(out vec4 c, in vec2 p, in vec3 o, in vec3 d){ c = texture(iChannel0, p); }', channels: ['tex:rock'] },
    buffers: [{ name: 'A', code: 'void mainImage(out vec4 a, out vec4 b, in vec2 p){}', channels: [] }]
  });
  assert.equal(g.nodes.find(n => n.id === 'bufA').outputs, 2);
  assert.ok(g.nodes.some(n => n.id === 'tex:rock' && n.kind === 'input'));
  assert.ok(g.edges.some(e => e.from === 'bufA' && e.output === 1));
  assert.equal(g.warnings.length, 0);
});

test('parseCube reads a 3D LUT (.cube)', () => {
  const lines = ['TITLE "id"', 'LUT_3D_SIZE 2'];
  for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) lines.push(`${r} ${g} ${b}`);
  const c = ShaderStage.parseCube(lines.join(String.fromCharCode(10)));
  assert.equal(c.size, 2);
  assert.equal(c.data.length, 32);
  assert.deepEqual([...c.data.slice(4, 8)], [1, 0, 0, 1]);
  assert.equal(ShaderStage.parseCube(['LUT_3D_SIZE 2', '0 0 0'].join(String.fromCharCode(10))), null);
});

test('mergeFx: global defaults, shader override, none', () => {
  const fx = ShaderStage.mergeFx({ grain: 0.05, bloom: 0.3 }, { bloom: 0.8, tonemap: 'aces' });
  assert.equal(fx.grain, 0.05); assert.equal(fx.bloom, 0.8); assert.equal(fx.tonemap, 'aces'); assert.equal(fx.dither, true);
  assert.equal(ShaderStage.mergeFx({ grain: 1 }, { none: true }), null);
  assert.equal(ShaderStage.mergeFx({ grain: 'x' }, null).grain, 0);
});

test('blue noise: 64x64, flat histogram, little low-frequency energy', () => {
  const b = ShaderStage.blueNoise();
  assert.equal(b.length, 4096);
  const h = new Array(256).fill(0); b.forEach(x => h[x]++);
  assert.ok(h.every(n => n === 16));
  const N = 64, lp = a => { let s = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let m = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) m += a[((y + j + N) % N) * N + (x + i + N) % N]; s += (m / 9 - 127.5) ** 2; } return s / N / N; };
  assert.ok(lp(b) < 250, 'low-pass variance ' + lp(b)); // white noise gives about 600
});
