// Test server for the end-to-end tests: fixture data in a temporary folder, publishing in dry-run mode.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-e2e-'));
fs.mkdirSync(path.join(dir, 'data'));
const site = require('../test/fixture.js')();
site.shaders.push({ id: 'k3', slug: 'tweak', title: 'Tweakable', code: 'uniform float uSpeed; // @slider 0 5 1\nuniform vec3 uTint; // @color #ff8800\nvoid mainImage(out vec4 o, in vec2 f){ o = vec4(uTint * (0.5 + 0.5 * sin(iTime * uSpeed)), 1.0); }', tags: ['2D'], year: 2026 });
fs.writeFileSync(path.join(dir, 'data', 'site.json'), JSON.stringify(site));
Object.assign(process.env, { DATA_DIR: path.join(dir, 'data'), THUMBS_DIR: path.join(dir, 'thumbs'), UPLOADS_DIR: path.join(dir, 'uploads'), ADMIN_PASSWORD: 'e2e-password', PUBLISH_DRY: '1', PORT: process.env.PORT || '3333', HOST: '127.0.0.1' });
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
require('../server.js');
