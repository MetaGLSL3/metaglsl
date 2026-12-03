'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const fixture = require('./fixture.js');

const PORT = 3900 + Math.floor(Math.random() * 90);
const B = `http://127.0.0.1:${PORT}`;
const H = { 'Content-Type': 'application/json', Origin: B };
let srv, dir;

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-srv-'));
  fs.mkdirSync(path.join(dir, 'data'));
  fs.writeFileSync(path.join(dir, 'data', 'site.json'), JSON.stringify(fixture()));
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', DATA_DIR: path.join(dir, 'data'), THUMBS_DIR: path.join(dir, 'thumbs'), UPLOADS_DIR: path.join(dir, 'uploads'), ADMIN_PASSWORD: 'test-password', PUBLISH_DRY: '1' },
    stdio: 'ignore'
  });
  for (let i = 0; i < 50; i++) { try { await fetch(B + '/api/site'); return; } catch { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error('server did not start');
});
test.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

async function login(password = 'test-password') {
  const r = await fetch(B + '/api/login', { method: 'POST', headers: H, body: JSON.stringify({ username: 'admin', password }) });
  const j = await r.json();
  return { status: r.status, j, h: { ...H, Cookie: (r.headers.get('set-cookie') || '').split(';')[0], 'X-CSRF-Token': j.csrf } };
}

test('public API hides drafts; drafts moved out of site.json', async () => {
  const j = await (await fetch(B + '/api/site')).json();
  assert.deepEqual(j.shaders.map(s => s.id), ['a1']);
  assert.ok(!fs.readFileSync(path.join(dir, 'data', 'site.json'), 'utf8').includes('Secret draft'));
  assert.ok(fs.readFileSync(path.join(dir, 'data', 'drafts.json'), 'utf8').includes('Secret draft'));
});

test('security headers and compression', async () => {
  const r = await fetch(B + '/', { headers: { 'Accept-Encoding': 'gzip, br' } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy') || '', /default-src/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const admin = await fetch(B + '/admin/');
  assert.match(admin.headers.get('x-frame-options') || admin.headers.get('content-security-policy') || '', /DENY|SAMEORIGIN|frame-ancestors/i);
});

test('login: wrong password refused, right one gives a session', async () => {
  assert.equal((await login('nope')).status, 401);
  const ok = await login();
  assert.equal(ok.status, 200);
  assert.equal(ok.j.user.role, 'admin');
  const me = await (await fetch(B + '/api/me', { headers: { Cookie: ok.h.Cookie } })).json();
  assert.equal(me.authed, true);
});

test('protected routes need a session and the CSRF token', async () => {
  assert.equal((await fetch(B + '/api/admin/site')).status, 401);
  const { h } = await login();
  const noToken = { ...h }; delete noToken['X-CSRF-Token'];
  assert.equal((await fetch(B + '/api/site', { method: 'PUT', headers: noToken, body: '{}' })).status, 403);
  const badOrigin = { ...h, Origin: 'https://evil.example' };
  assert.equal((await fetch(B + '/api/site', { method: 'PUT', headers: badOrigin, body: '{}' })).status, 403);
});

test('save: validation, drafts, backup and history', async () => {
  const { h } = await login();
  const data = await (await fetch(B + '/api/admin/site', { headers: h })).json();
  assert.deepEqual(data.shaders.map(s => s.id), ['a1', 'b2'], 'admin sees drafts in place');
  const bad = await fetch(B + '/api/site', { method: 'PUT', headers: h, body: JSON.stringify({ ...data, shaders: [{ ...data.shaders[0], slug: 'NOT A SLUG' }] }) });
  assert.equal(bad.status, 400);
  assert.ok((await bad.json()).errors.length);
  data.shaders[0].code += '\n// edited';
  const r = await fetch(B + '/api/site', { method: 'PUT', headers: h, body: JSON.stringify(data) });
  assert.equal(r.status, 200);
  const hist = await (await fetch(B + '/api/history/a1', { headers: h })).json();
  assert.ok(hist.length >= 1 && hist[hist.length - 1].code.includes('// edited'));
  const backups = await (await fetch(B + '/api/backups', { headers: h })).json();
  assert.ok(backups.length >= 1);
});

test('likes: one per visitor per day', async () => {
  const a = await (await fetch(B + '/api/like/a1', { method: 'POST', headers: H })).json();
  const b = await (await fetch(B + '/api/like/a1', { method: 'POST', headers: H })).json();
  assert.equal(a.likes, b.likes);
  assert.equal((await fetch(B + '/api/like/unknown', { method: 'POST', headers: H })).status, 404);
});

test('uploads: type whitelist and path safety', async () => {
  const { h } = await login();
  const png = 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201e2a1cf2a0000000049454e44ae426082', 'hex').toString('base64');
  const up = await fetch(B + '/api/uploads', { method: 'POST', headers: h, body: JSON.stringify({ name: '../../evil.png', data: png }) });
  assert.equal(up.status, 200);
  const j = await up.json();
  assert.match(j.name, /^[a-z0-9-]+\.png$/);
  assert.equal((await fetch(B + j.url)).status, 200);
  const html = await fetch(B + '/api/uploads', { method: 'POST', headers: h, body: JSON.stringify({ name: 'x.html', data: 'data:text/html;base64,PGgxPg==' }) });
  assert.equal(html.status, 400);
  // video / music channels (10.2) and 3D LUTs (9.5)
  const post = (name, data) => fetch(B + '/api/uploads', { method: 'POST', headers: h, body: JSON.stringify({ name, data }) });
  const b64 = s => Buffer.from(s).toString('base64');
  const mp4 = await post('clip.mp4', 'data:video/mp4;base64,' + b64('....ftypisom'));
  assert.equal(mp4.status, 200); assert.match((await mp4.json()).name, /\.mp4$/);
  const wav = await post('tone.wav', 'data:audio/wav;base64,' + b64('RIFF....WAVE'));
  assert.equal(wav.status, 200);
  const cube = await post('grade.cube', 'data:application/octet-stream;base64,' + b64('TITLE "x"\nLUT_3D_SIZE 2\n0 0 0\n1 0 0\n0 1 0\n1 1 0\n0 0 1\n1 0 1\n0 1 1\n1 1 1\n'));
  assert.equal(cube.status, 200);
  const cj = await cube.json();
  assert.match(cj.name, /\.cube$/);
  assert.match(await (await fetch(B + cj.url)).text(), /LUT_3D_SIZE 2/);
  assert.equal((await post('fake.cube', 'data:text/plain;base64,' + b64('hello'))).status, 400);
  assert.equal((await post('x.bin', 'data:application/octet-stream;base64,' + b64('xx'))).status, 400);
});

test('publish (dry run) is refused without a compile check', async () => {
  const { h } = await login();
  assert.equal((await fetch(B + '/api/publish', { method: 'POST', headers: h, body: JSON.stringify({}) })).status, 400);
  const ok = await fetch(B + '/api/publish', { method: 'POST', headers: h, body: JSON.stringify({ check: { ok: true, failures: [] } }) });
  assert.equal(ok.status, 200);
  let job;
  for (let i = 0; i < 100; i++) { job = await (await fetch(B + '/api/publish', { headers: h })).json(); if (job.state !== 'running') break; await new Promise(r => setTimeout(r, 200)); }
  assert.equal(job.state, 'live', job.log.join('\n'));
  assert.ok(job.log.some(l => /Dry run/.test(l)));
});
