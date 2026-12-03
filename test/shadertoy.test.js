'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ST = require('../public/js/shadertoy.js');

// a Shadertoy API answer (format of https://www.shadertoy.com/api/v1/shaders/ID)
const api = () => ({
  Shader: {
    ver: '0.1',
    info: { id: 'Abc123', name: 'Test multipass', username: 'someone', description: 'A <b>test</b> [url=x]link[/url]', tags: ['fluid'], date: '1700000000' },
    renderpass: [
      { type: 'common', name: 'Common', code: 'float k = 1.0;', inputs: [], outputs: [] },
      { type: 'buffer', name: 'Buffer B', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(k); }',
        inputs: [{ id: '4dXGR8', channel: 0, ctype: 'buffer', src: '/media/previz/buffer00.png', sampler: { filter: 'nearest', wrap: 'clamp', vflip: 'true' } }], outputs: [{ id: 'XsXGR8', channel: 0 }] },
      { type: 'buffer', name: 'Buffer A', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(0.5); }',
        inputs: [{ id: 'xx', channel: 1, ctype: 'texture', src: '/media/a/abc.png', sampler: { filter: 'mipmap', wrap: 'repeat', vflip: 'true' } }], outputs: [{ id: '4dXGR8', channel: 0 }] },
      { type: 'cubemap', name: 'Cube A', code: 'void mainCubemap(out vec4 c, in vec2 p, in vec3 o, in vec3 d){ c = vec4(d, 1.0); }', inputs: [], outputs: [{ id: '4dX3Rr', channel: 0 }] },
      { type: 'image', name: 'Image', code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, vec3(1)); }',
        inputs: [
          { id: '4dX3Rr', channel: 0, ctype: 'cubemap', src: '/media/previz/cubemap00.png', sampler: { filter: 'linear', wrap: 'clamp', vflip: 'true' } },
          { id: 'v1', channel: 1, ctype: 'video', src: '/media/a/video.webm', sampler: {} },
          { id: 'm1', channel: 2, ctype: 'music', src: '/media/a/song.mp3', sampler: {} },
          { id: 'c1', channel: 3, ctype: 'cubemap', src: '/media/a/forest.jpg', sampler: {} }
        ], outputs: [] },
      { type: 'sound', name: 'Sound', code: 'vec2 mainSound(int s, float t){ return vec2(0); }', inputs: [], outputs: [] }
    ]
  }
});

test('fromShadertoy: passes, Cube A, buffer links, textures through the media callback', async () => {
  const seen = [];
  const { shader: s, warnings } = await ST.fromShadertoy(api(), { media: (kind, src) => { seen.push(src); return '/uploads/abc.png'; } });
  assert.equal(s.title, 'Test multipass');
  assert.equal(s.description, 'A test link');
  assert.equal(s.common, 'float k = 1.0;');
  assert.deepEqual(s.buffers.map(b => b.name), ['A', 'B']);
  assert.deepEqual(s.buffers[1].channels[0], { src: 'bufA', filter: 'nearest', wrap: 'clamp', vflip: true });
  assert.equal(s.buffers[0].channels[1], '/uploads/abc.png');
  assert.deepEqual(seen, ['/media/a/abc.png']);
  assert.ok(s.cubeA.code.includes('mainCubemap'));
  assert.equal(s.channels[0], 'cubeA');
  assert.equal(s.channels[3], 'cube:sky');
  assert.ok(s.sound.includes('mainSound'));
  assert.equal(s.shadertoyUrl, 'https://www.shadertoy.com/view/Abc123');
  // video and music cannot be copied: empty channel and a warning
  assert.equal(s.channels[1], 'none');
  assert.equal(s.channels[2], 'none');
  assert.equal(warnings.filter(w => /vidéo|musique/.test(w)).length, 2);
});

test('fromShadertoy: video and music replaced by media of the library', async () => {
  const { shader: s, warnings } = await ST.fromShadertoy(api(), { video: '/uploads/clip.mp4', music: '/uploads/song.mp3' });
  assert.equal(ST.fromShadertoy.length, 1);
  assert.equal(typeof s.channels[1] === 'string' ? s.channels[1] : s.channels[1].src, 'video:/uploads/clip.mp4');
  assert.equal(typeof s.channels[2] === 'string' ? s.channels[2] : s.channels[2].src, 'music:/uploads/song.mp3');
  assert.ok(warnings.some(w => w.includes('clip.mp4')));
});

test('toShadertoy → fromShadertoy keeps every pass, channel and setting', async () => {
  const src = {
    id: 'x1', slug: 'round-trip', title: 'Round trip', author: 'Me', description: 'd', tags: ['a'], createdAt: '2026-01-02T00:00:00Z',
    common: 'float g = 2.0;',
    code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0); }',
    channels: ['bufA', { src: 'tex:rock', filter: 'nearest', wrap: 'clamp', vflip: false }, 'cubeA', 'bufE.1'],
    buffers: [
      { name: 'A', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(0.0); }', channels: ['bufA', 'keyboard'], scale: 0.5 },
      { name: 'E', code: 'void mainImage(out vec4 a, out vec4 b, in vec2 p){ a = b = vec4(1.0); }', channels: ['video:/uploads/v.mp4'], size: [64, 32], static: true }
    ],
    cubeA: { code: 'void mainCubemap(out vec4 c, in vec2 p, in vec3 o, in vec3 d){ c = vec4(1.0); }', channels: ['music:/uploads/m.mp3'] },
    sound: 'vec2 mainSound(int s, float t){ return vec2(0); }'
  };
  const j = ST.toShadertoy(src);
  assert.deepEqual(j.Shader.renderpass.map(p => p.type), ['common', 'buffer', 'buffer', 'cubemap', 'image', 'sound']);
  const { shader: back, warnings } = await ST.fromShadertoy(JSON.parse(JSON.stringify(j)));
  assert.deepEqual(warnings, []);
  for (const k of ['common', 'code', 'sound']) assert.equal(back[k], src[k]);
  const pad = ch => [...ch, 'none', 'none', 'none', 'none'].slice(0, 4);
  assert.deepEqual(back.channels, pad(src.channels));
  assert.deepEqual(back.buffers, src.buffers.map(b => ({ ...b, channels: pad(b.channels) })));
  assert.deepEqual(back.cubeA, { ...src.cubeA, channels: pad(src.cubeA.channels) });
  assert.equal(back.title, src.title);
  assert.equal(back.shadertoyUrl, '');
});

test('toShadertoyText: one block per tab, channel settings and what Shadertoy lacks', () => {
  const txt = ST.toShadertoyText({
    title: 'T', code: 'void mainImage(out vec4 c, in vec2 p){}', channels: ['bufA', 'tex:rgba256'],
    buffers: [{ name: 'A', code: 'void mainImage(out vec4 c, in vec2 p){}', channels: [] }, { name: 'F', code: 'void mainImage(out vec4 a, out vec4 b, in vec2 p){}', scale: 0.5 }]
  });
  assert.match(txt, /===== Buffer A =====/);
  assert.match(txt, /Image =+\n\/\/   iChannel0: Buffer A · filter linear · wrap clamp · vflip true/);
  assert.match(txt, /iChannel1: RGBA noise 256 \(nearest Shadertoy texture\)/);
  assert.match(txt, /! Buffer F: Shadertoy only has Buffers A–D/);
  assert.match(txt, /! Buffer F: several outputs/);
  assert.match(txt, /! Buffer F: its own resolution/);
});

// the JSON export of a Shadertoy profile (one shader or all): buffers labelled "texture"
const exported = () => ({
  userName: 'me', numShaders: 2,
  shaders: [
    { ver: '0.1', info: { id: 'Exp001', name: 'Exported multipass', published: 'Private', tags: [] },
      renderpass: [
        { type: 'image', name: 'Image', code: 'void mainImage(out vec4 c, in vec2 p){ c = texture(iChannel0, p); }',
          inputs: [{ id: 'XsXGR8', filepath: '/media/previz/buffer01.png', type: 'texture', channel: 0, sampler: { filter: 'linear', wrap: 'clamp', vflip: 'true' } }], outputs: [] },
        { type: 'buffer', name: 'Buffer B', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1); }',
          inputs: [{ id: '4dXGRr', filepath: '/media/previz/keyboard.png', type: 'keyboard', channel: 1, sampler: {} }], outputs: [{ id: 'XsXGR8', channel: 0 }] }
      ] },
    { ver: '0.1', info: { id: 'Exp002', name: 'Simple', tags: ['x'] },
      renderpass: [{ type: 'image', name: 'Image', code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1); }', inputs: [], outputs: [] }] }
  ]
});

test('listShaders: profile export (all or one), list, API answer', () => {
  const all = ST.listShaders(JSON.stringify(exported()));
  assert.equal(all.length, 2);
  assert.equal(all[0].Shader.info.username, 'me');
  assert.equal(ST.listShaders(exported().shaders[1]).length, 1);
  assert.equal(ST.listShaders(exported().shaders).length, 2);
  assert.equal(ST.listShaders(api()).length, 1);
  assert.equal(ST.listShaders(api())[0].Shader.info.username, 'someone');
  assert.deepEqual(ST.listShaders({ nothing: true }), []);
});

test('fromShadertoy on an export: buffers given as previz textures become buffer links', async () => {
  let textures = 0;
  const { shader, warnings } = await ST.fromShadertoy(ST.listShaders(exported())[0], { media: () => { textures++; return 'x'; } });
  assert.equal(textures, 0);
  assert.equal(shader.channels[0], 'bufB');
  assert.equal(shader.buffers[0].name, 'B');
  assert.equal(shader.buffers[0].channels[1].src || shader.buffers[0].channels[1], 'keyboard');
  assert.equal(shader.author, 'me');
  assert.deepEqual(warnings, []);
});
