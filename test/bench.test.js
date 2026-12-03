// Fidelity bench (10.4): API with cache, list, scoring and report, with a mock API.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const lib = require('../bench/lib');

const mockFetch = (routes, calls = []) => async (url) => {
  calls.push(url);
  const hit = Object.keys(routes).find(k => url.includes(k));
  if (!hit) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => routes[hit] };
};

test('loadShader: fetches with the key, then reads the cache without network', async () => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
  const calls = [];
  const f = mockFetch({ '/shaders/abc': { Shader: { info: { id: 'abc' }, renderpass: [] } }, '/shaders/priv': { Error: 'Shader not found' } }, calls);
  const a = await lib.loadShader('abc', { api: 'http://mock', key: 'k1', cache, fetchImpl: f });
  assert.equal(a.json.Shader.info.id, 'abc');
  assert.match(calls[0], /\/shaders\/abc\?key=k1$/);
  const b = await lib.loadShader('abc', { api: 'http://mock', key: '', cache, fetchImpl: f });
  assert.equal(b.json.Shader.info.id, 'abc');
  assert.equal(calls.length, 1);
  assert.match((await lib.loadShader('priv', { key: 'k1', cache, fetchImpl: f })).error, /not found/);
  assert.match((await lib.loadShader('nope', { key: '', cache, fetchImpl: f })).error, /SHADERTOY_KEY/);
  assert.match((await lib.loadShader('nope', { key: 'k', cache, fetchImpl: f })).error, /404/);
});

test('pickList: popular multipass first, no duplicates, needs the key', async () => {
  const f = async url => ({ ok: true, json: async () => ({ Results: /filter=multipass/.test(url) ? ['m1', 'm2'] : ['p1', 'm1', 'p2', 'p3'] }) });
  assert.deepEqual(await lib.pickList({ key: 'k', n: 4, multipass: 2, fetchImpl: f }), ['m1', 'm2', 'p1', 'p2']);
  await assert.rejects(lib.pickList({ key: '', fetchImpl: f }), /SHADERTOY_KEY/);
});

test('diff, classify, summarize and report', () => {
  const a = new Uint8Array([0, 0, 0, 255, 100, 100, 100, 255]);
  assert.deepEqual(lib.diff(a, a), { mae: 0, off: 0 });
  const d = lib.diff(a, new Uint8Array([0, 0, 0, 255, 200, 100, 100, 255]));
  assert.ok(Math.abs(d.mae - 100 / 6) < 1e-9 && d.off === 0.5);
  const st = r => lib.classify(r);
  assert.equal(st({ missing: 'x' }), 'missing');
  assert.equal(st({ compileErrors: [{}] }), 'compile');
  assert.equal(st({ uniform: true }), 'blank');
  assert.equal(st({ uniform: true, ref: { uniform: true } }), 'ok');
  assert.equal(st({ cmp: { mae: 30, off: 0.5 } }), 'regression');
  assert.equal(st({ cmp: { mae: 1, off: 0.001 } }), 'ok');
  const results = [
    { id: 'a', status: 'ok', multipass: true }, { id: 'b', status: 'ok' }, { id: 'c', status: 'compile', compileErrors: [{ pass: 'image', line: 3, message: 'bad | thing' }] },
    { id: 'd', status: 'missing', missing: 'HTTP 404' }
  ];
  const sum = lib.summarize(results);
  assert.equal(sum.considered, 3);
  assert.equal(sum.ok, 2);
  assert.deepEqual(sum.multipass, { considered: 1, ok: 1 });
  const md = lib.markdown(sum, results);
  assert.match(md, /66\.7 %.*❌ non atteint/);
  assert.match(md, /1 shader\(s\) indisponible/);
  assert.match(md, /image l\.3 bad \/ thing/);
  assert.match(lib.markdown(lib.summarize(results.slice(0, 2)), results.slice(0, 2)), /✅ atteint/);
});
