// Fidelity bench (10.4) end to end, against a mock Shadertoy API: import,
// conversion, render at a fixed time, references, regression detection, report.
const { test, expect } = require('@playwright/test');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { run } = require('../bench/run');

test.skip(({ isMobile }) => isMobile, 'the bench runs once, on desktop');
test.setTimeout(120000);

const img = body => ({ type: 'image', name: 'Image', code: `void mainImage(out vec4 c, in vec2 p){ vec2 uv = p / iResolution.xy; ${body} }`, inputs: [], outputs: [] });
const shader = (id, passes) => ({ Shader: { info: { id, name: 'Mock ' + id, username: 'x', description: '', tags: [] }, renderpass: passes } });

test('bench: references, then a match, then a regression', async () => {
  const db = {
    grad: shader('grad', [img('c = vec4(uv, 0.5 + 0.5 * sin(iTime), 1.0);')]),
    feed: shader('feed', [
      { type: 'buffer', name: 'Buffer A', code: 'void mainImage(out vec4 c, in vec2 p){ vec2 uv = p / iResolution.xy; c = mix(texture(iChannel0, uv), vec4(uv.x, 0.3, uv.y, 1.0), 0.05); }', inputs: [{ channel: 0, ctype: 'buffer', id: '4dXGR8', src: '/media/previz/buffer00.png' }], outputs: [{ id: '4dXGR8' }] },
      { ...img('c = texture(iChannel0, uv);'), inputs: [{ channel: 0, ctype: 'buffer', id: '4dXGR8', src: '/media/previz/buffer00.png' }] }
    ]),
    bad: shader('bad', [img('c = vec4(undefinedThing);')])
  };
  let key = '';
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    key = u.searchParams.get('key');
    const m = u.pathname.match(/\/shaders\/(\w+)$/);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(m && db[m[1]] ? db[m[1]] : { Error: 'Shader not found' }));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const api = `http://127.0.0.1:${server.address().port}/api/v1`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-e2e-'));
  const list = path.join(dir, 'list.json');
  fs.writeFileSync(list, JSON.stringify({ shaders: ['grad', 'feed', 'bad', 'gone'].map(id => ({ id })) }));
  const o = { api, key: 'mock-key', list, out: path.join(dir, 'out'), ref: path.join(dir, 'ref'), cache: path.join(dir, 'cache'), quiet: true, size: '96x54' };
  try {
    // 1. references
    const a = await run({ ...o, update: true });
    expect(key).toBe('mock-key');
    expect(a.results.map(r => r.status)).toEqual(['ok', 'ok', 'compile', 'missing']);
    expect(a.results[1]).toMatchObject({ passes: 2, multipass: true });
    expect(fs.existsSync(path.join(dir, 'ref', 'grad.png'))).toBe(true);
    expect(fs.existsSync(path.join(dir, 'ref', 'bad.png'))).toBe(false);
    expect(a.summary).toMatchObject({ considered: 3, ok: 2 });
    // 2. same render: compared with the references, from the cache (no key)
    const b = await run({ ...o, key: '' });
    expect(b.results.slice(0, 2).map(r => r.status)).toEqual(['ok', 'ok']);
    expect(b.results[0].cmp.mae).toBeLessThan(1);
    // 3. a different render is a regression
    fs.writeFileSync(path.join(dir, 'cache', 'grad.json'), JSON.stringify(shader('grad', [img('c = vec4(1.0 - uv.x, uv.y, 0.0, 1.0);')])));
    const c = await run({ ...o, key: '', only: 'grad' });
    expect(c.results[0].status).toBe('regression');
    const md = fs.readFileSync(path.join(dir, 'out', 'report.md'), 'utf8');
    expect(md).toMatch(/différent de la référence/);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'out', 'report.json'), 'utf8')).size).toEqual([96, 54]);
  } finally {
    server.close();
  }
});
