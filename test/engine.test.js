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
  assert.deepEqual(i, { webcam: true, mic: true, keyboard: true, sound: true });
  assert.deepEqual(ShaderStage.inputsOf({ channels: [] }), { webcam: false, mic: false, keyboard: false, sound: false });
});
