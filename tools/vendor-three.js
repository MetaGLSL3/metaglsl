// Bundles the parts of Three.js used by the site into public/vendor/three.js (ES module,
// loaded on demand by the home tunnel and Explore only).  Run after `npm install`:  npm run vendor:three
'use strict';
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const out = path.join(__dirname, '..', 'public', 'vendor', 'three.js');
require('esbuild').build({
  entryPoints: [path.join(__dirname, 'three-entry.js')],
  bundle: true, minify: true, format: 'esm', target: 'es2020', legalComments: 'none', outfile: out,
  banner: { js: '/* three.js — MIT License — https://threejs.org */' }
}).then(() => {
  const b = fs.readFileSync(out);
  console.log(`  ✓ public/vendor/three.js  ${(b.length / 1024).toFixed(0)} KB, ${(zlib.gzipSync(b, { level: 9 }).length / 1024).toFixed(0)} KB gzip`);
}).catch(e => { console.error(e); process.exit(1); });
