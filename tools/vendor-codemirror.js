// Bundles CodeMirror 6 into public/admin/vendor/codemirror.js (global window.CM).
// Run after `npm install`:  npm run vendor
'use strict';
const path = require('path');
require('esbuild').build({
  entryPoints: [path.join(__dirname, 'cm-entry.js')],
  bundle: true, minify: true, format: 'iife', globalName: 'CM', target: 'es2020', legalComments: 'none',
  outfile: path.join(__dirname, '..', 'public', 'admin', 'vendor', 'codemirror.js'),
  banner: { js: '/* CodeMirror 6 — MIT License — https://codemirror.net */' }
}).then(() => console.log('  ✓ public/admin/vendor/codemirror.js')).catch(e => { console.error(e); process.exit(1); });
