// Test server for the end-to-end tests: fixture data in a temporary folder, publishing in dry-run mode.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-e2e-'));
fs.mkdirSync(path.join(dir, 'data'));
const site = require('../test/fixture.js')();
site.shaders.push({ id: 'k3', slug: 'tweak', title: 'Tweakable', code: 'uniform float uSpeed; // @slider 0 5 1\nuniform vec3 uTint; // @color #ff8800\nvoid mainImage(out vec4 o, in vec2 f){ o = vec4(uTint * (0.5 + 0.5 * sin(iTime * uSpeed)), 1.0); }', tags: ['2D'], year: 2026 });
// multipass shader with an accent colour (8.6, 10.10, 10.11)
site.shaders.push({
  id: 'm4', slug: 'feedback', title: 'Feedback', accent: '#3dd6ff', tags: ['2D'], year: 2026,
  buffers: [{ name: 'A', code: 'void mainImage(out vec4 o, in vec2 f){ vec4 p = texelFetch(iChannel0, ivec2(f), 0); o = vec4(fract(p.r + 0.01), 0.3, 0.6, 1.0); }', channels: ['bufA'] }],
  code: 'void mainImage(out vec4 o, in vec2 f){ o = texture(iChannel0, f / iResolution.xy); }', channels: ['bufA']
});
// music channel (10.2): one second of a 440 Hz tone in the media library
const rate = 22050, n = rate, wav = Buffer.alloc(44 + n * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(Math.sin(i / rate * 2 * Math.PI * 440) * 20000), 44 + i * 2);
fs.mkdirSync(path.join(dir, 'uploads'));
fs.writeFileSync(path.join(dir, 'uploads', 'tone.wav'), wav);
site.shaders.push({
  id: 'mu', slug: 'music', title: 'Music', tags: ['audio'], year: 2026, channels: ['music:/uploads/tone.wav'],
  code: 'void mainImage(out vec4 o, in vec2 f){ float s = texture(iChannel0, vec2(0.04, 0.25)).r; o = vec4(s, s, s, 1.0); }'
});
// dates for the catalogue timeline (11.13), a palette for the detail page (11.3)
site.shaders.forEach((s, i) => { s.createdAt = new Date(Date.UTC(2026, 10, 3 + i * 6)).toISOString(); });
site.shaders.find(s => s.id === 'm4').palette = ['#3dd6ff', '#ff6a1f', '#b48cff'];
fs.writeFileSync(path.join(dir, 'data', 'site.json'), JSON.stringify(site));
Object.assign(process.env, { DATA_DIR: path.join(dir, 'data'), THUMBS_DIR: path.join(dir, 'thumbs'), UPLOADS_DIR: path.join(dir, 'uploads'), ADMIN_PASSWORD: 'e2e-password', PUBLISH_DRY: '1', PORT: process.env.PORT || '3333', HOST: '127.0.0.1' });
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
require('../server.js');
