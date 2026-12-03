// @ts-check
// Generates the static version of the site for GitHub Pages.
//
//   node build.js --base metaglsl          → https://user.github.io/metaglsl/
//   node build.js                           → site at the root (user.github.io or a custom domain)
//   node build.js --domain www.example.com  → also writes CNAME
//
// Output: docs/ (no admin, no password, no drafts).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ensureContrast } = require('./public/js/color.js');

const ROOT = __dirname;

/** @param {unknown} s */
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);
/** @param {unknown} s */
const plain = s => String(s ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim();
/** @param {unknown} s @param {number} n */
const clip = (s, n) => { const t = plain(s); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };
/** @param {string|Buffer} c */
const hash = c => crypto.createHash('sha1').update(c).digest('hex').slice(0, 10);

/** @returns {any} */
function loadEsbuild() { try { return require('esbuild'); } catch { return null; } }

/**
 * @param {{base?:string, domain?:string, out?:string, src?:string, dataFile?:string, siteUrl?:string, thumbsDir?:string, uploadsDir?:string, quiet?:boolean, minify?:boolean}} [opts]
 */
async function build(opts = {}) {
  const SRC = opts.src || path.join(ROOT, 'public');
  const OUT = opts.out || path.join(ROOT, 'docs');
  let base = opts.base || '';
  if (/^[A-Za-z]:|\\/.test(base)) throw new Error(`Invalid base "${base}". Give only the repository name, without a slash: node build.js --base metaglsl`);
  base = base ? '/' + base.replace(/^\/+|\/+$/g, '') : '';
  const domain = (opts.domain || '').trim();
  const log = opts.quiet ? () => { } : console.log;

  // 1. Public data only
  const data = JSON.parse(fs.readFileSync(opts.dataFile || path.join(ROOT, 'data', 'site.json'), 'utf8'));
  data.shaders = (data.shaders || []).filter(s => s.published !== false);
  const S = data.settings || {};
  // per-shader accents (8.6): readable on the dark background (WCAG AA, 4.5:1), same hue
  for (const s of data.shaders) {
    if (s.accent) s.accent = ensureContrast(s.accent, '#0b0b0c', 4.5);
    // palette (11.3): also used for the title of the page, so readable too
    if (Array.isArray(s.palette)) s.palette = s.palette.slice(0, 5).map(c => ensureContrast(c, '#0b0b0c', 4.5));
  }
  if (S.accent) S.accent = ensureContrast(S.accent, '#0b0b0c', 4.5);
  const name = S.siteName || 'MetaGLSL';
  const siteUrl = (domain ? `https://${domain}` : (S.siteUrl || opts.siteUrl || '')).replace(/\/+$/, '');
  // GitHub Pages serves /work/x/ (and redirects /work/x there): canonical URLs end with a slash
  const abs = p => siteUrl ? siteUrl + (p === '/' || /\.[a-z0-9]+$/i.test(p) || p.endsWith('/') ? p : p + '/') : '';
  const pubIds = new Set(data.shaders.map(s => s.id));

  // 2. Clean output; copy public/ (without admin, without draft thumbnails)
  fs.rmSync(OUT, { recursive: true, force: true });
  const esbuild = opts.minify === false ? null : loadEsbuild();
  const skipTop = new Set(['admin', ...(esbuild ? ['js', 'css'] : [])]);
  const copyDir = (from, to, top) => {
    fs.mkdirSync(to, { recursive: true });
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (top && skipTop.has(e.name)) continue;
      if (path.basename(from) === 'thumbs' && !pubIds.has(e.name.replace(/\.[a-z]+$/, ''))) continue;
      const a = path.join(from, e.name), b = path.join(to, e.name);
      e.isDirectory() ? copyDir(a, b, false) : fs.copyFileSync(a, b);
    }
  };
  copyDir(SRC, OUT, true);
  // thumbnails and uploads kept outside public/ (THUMBS_DIR / UPLOADS_DIR)
  if (opts.thumbsDir && fs.existsSync(opts.thumbsDir)) { fs.rmSync(path.join(OUT, 'thumbs'), { recursive: true, force: true }); copyDir(opts.thumbsDir, path.join(OUT, 'thumbs'), false); }
  if (opts.uploadsDir && fs.existsSync(opts.uploadsDir)) { fs.rmSync(path.join(OUT, 'uploads'), { recursive: true, force: true }); copyDir(opts.uploadsDir, path.join(OUT, 'uploads'), false); }
  fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
  fs.writeFileSync(path.join(OUT, 'data', 'site.json'), JSON.stringify(data));

  // 3. Assets: minified + fingerprinted (esbuild) or copied with ?v=hash
  let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
  /** @type {Record<string,string>} */
  const assets = {};
  if (esbuild) {
    fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
    const emit = (code, ext, label) => {
      const file = `assets/${label}.${hash(code)}.${ext}`;
      fs.writeFileSync(path.join(OUT, file), code);
      return '/' + file;
    };
    const engine = await esbuild.transform(fs.readFileSync(path.join(SRC, 'js', 'shader-engine.js'), 'utf8'), { minify: true, target: 'es2020' });
    assets['/js/shader-engine.js'] = emit(engine.code, 'js', 'engine');
    const st = await esbuild.transform(fs.readFileSync(path.join(SRC, 'js', 'shadertoy.js'), 'utf8'), { minify: true, target: 'es2020' });
    assets['/js/shadertoy.js'] = emit(st.code, 'js', 'shadertoy');
    const app = await esbuild.build({ entryPoints: [path.join(SRC, 'js', 'app', 'main.js')], bundle: true, format: 'esm', minify: true, target: 'es2020', write: false, legalComments: 'none' });
    assets['/js/app/main.js'] = emit(app.outputFiles[0].text, 'js', 'app');
    const part = f => fs.existsSync(path.join(SRC, 'css', f)) ? fs.readFileSync(path.join(SRC, 'css', f), 'utf8') + '\n' : '';
    const cssSrc = part('fonts.css') + part('tokens.css') + part('style.css');
    const css = await esbuild.transform(cssSrc, { loader: 'css', minify: true });
    assets['/css/style.css'] = emit(css.code, 'css', 'style');
    html = html.replace(/\s*<link rel="stylesheet" href="\/css\/(fonts|tokens)\.css">/g, '');
  } else {
    for (const p of ['/js/shader-engine.js', '/js/shadertoy.js', '/js/app/main.js', '/css/style.css', '/css/fonts.css', '/css/tokens.css'])
      assets[p] = p + '?v=' + hash(fs.readFileSync(path.join(SRC, p)));
  }
  for (const [from, to] of Object.entries(assets)) html = html.split(`"${from}"`).join(`"${to}"`);
  html = html.replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`);
  html = html.replace('<link rel="stylesheet"',
    `<script>window.METAGLSL = ${JSON.stringify({ base, static: true })};</script>\n  <link rel="stylesheet"`);
  if (S.goatcounter) {
    const code = String(S.goatcounter).replace(/[^a-z0-9-]/gi, '');
    html = html.replace('</head>', `  <script data-goatcounter="https://${code}.goatcounter.com/count" data-goatcounter-settings='{"no_onload":true}' async src="https://gc.zgo.at/count.js"></script>\n</head>`);
  }

  // 4. One page per address (direct links answer 200), with meta + prerendered content
  const thumb = s => s && fs.existsSync(path.join(opts.thumbsDir || path.join(SRC, 'thumbs'), s.id + '.jpg')) ? `/thumbs/${s.id}.jpg` : '';
  const hero = data.shaders.find(s => s.id === S.heroShaderId) || data.shaders[0];
  const link = p => esc(base + p);
  const tags = t => (t || []).map(x => `<li>${esc(x)}</li>`).join('');
  const series = [...new Set(data.shaders.map(s => s.series).filter(Boolean))];
  const hasProcess = data.shaders.some(s => Array.isArray(s.process) && s.process.length);
  const nav = `<nav aria-label="Main"><a href="${link('/')}">${esc(name)}</a> · <a href="${link('/work')}">Work</a> · <a href="${link('/about')}">About</a> · <a href="${link('/explore')}">Explore</a>${hasProcess ? ` · <a href="${link('/process')}">Process</a>` : ''}</nav>`;
  const list = items => `<ol>${items.map(s => `<li><a href="${link('/work/' + s.slug)}">${esc(s.title)}</a>${s.subtitle ? ` — ${esc(plain(s.subtitle))}` : ''}</li>`).join('')}</ol>`;
  const foot = `<footer><p><a href="mailto:${esc(S.contactEmail || '')}">${esc(S.contactEmail || '')}</a></p><p>${esc(S.footerText || '')}</p></footer>`;
  const person = { '@type': 'Person', name: (S.footerText || '').replace(/^©\s*\d{4}\s*/, '').split(/[—-]/)[0].trim() || name };

  /** @type {{route:string, title:string, desc:string, image:string, body:string, ld:any, type:string}[]} */
  const pages = [];
  pages.push({
    route: '/', title: name, type: 'website', image: thumb(hero),
    desc: clip(S.heroSubtitle || S.tagline || S.introText, 200),
    body: `${nav}<h1>${esc(plain(S.heroTitle || name))}</h1><p>${esc(plain(S.heroSubtitle))}</p><p>${esc(plain(S.introText))}</p><h2>Shaders</h2>${list(data.shaders)}${foot}`,
    ld: [{ '@context': 'https://schema.org', '@type': 'WebSite', name, url: abs('/') || undefined, description: plain(S.tagline) },
      { '@context': 'https://schema.org', '@type': 'CollectionPage', name, hasPart: data.shaders.map(s => ({ '@type': 'CreativeWork', name: s.title, url: abs('/work/' + s.slug) || undefined })) }]
  });
  pages.push({
    route: '/work', title: `Work — ${name}`, type: 'website', image: thumb(hero),
    desc: `${data.shaders.length} real-time GLSL shaders by ${person.name}.`,
    body: `${nav}<h1>Work</h1>${series.length ? `<p>Series: ${series.map(esc).join(', ')}</p>` : ''}${list(data.shaders)}${foot}`,
    ld: { '@context': 'https://schema.org', '@type': 'CollectionPage', name: `Work — ${name}` }
  });
  pages.push({
    route: '/about', title: `About — ${name}`, type: 'profile', image: thumb(hero),
    desc: clip(S.aboutText, 200),
    body: `${nav}<h1>${esc(plain(S.aboutTitle || 'About'))}</h1>${String(S.aboutText || '').split(/\n\s*\n/).map(p => `<p>${esc(plain(p))}</p>`).join('')}<ul>${tags(S.aboutSkills)}</ul>${foot}`,
    ld: { '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: person }
  });
  pages.push({
    route: '/explore', title: `Explore — ${name}`, type: 'website', image: thumb(hero),
    desc: 'Every shader floating in a 3D space. Drag to explore.', body: `${nav}<h1>Explore</h1>${list(data.shaders)}${foot}`,
    ld: { '@context': 'https://schema.org', '@type': 'WebPage', name: `Explore — ${name}` }
  });
  pages.push({
    route: '/demo', title: `Demo — ${name}`, type: 'website', image: thumb(hero),
    desc: 'All shaders, full screen, one after another.', body: `${nav}<h1>Demo mode</h1>${list(data.shaders)}${foot}`,
    ld: { '@context': 'https://schema.org', '@type': 'WebPage', name: `Demo — ${name}` }
  });
  if (hasProcess) {
    const withP = data.shaders.filter(s => s.process && s.process.length);
    pages.push({
      route: '/process', title: `Process — ${name}`, type: 'website', image: thumb(withP[0]),
      desc: 'Making-of: how the shaders were built, step by step.',
      body: `${nav}<h1>Process</h1>${withP.map(s => `<h2><a href="${link('/work/' + s.slug)}">${esc(s.title)}</a></h2><ol>${s.process.map(p => `<li><strong>${esc(p.title)}</strong> ${esc(plain(p.text))}</li>`).join('')}</ol>`).join('')}${foot}`,
      ld: { '@context': 'https://schema.org', '@type': 'WebPage', name: `Process — ${name}` }
    });
  }
  data.shaders.forEach((s, i) => {
    const next = data.shaders[(i + 1) % data.shaders.length];
    pages.push({
      route: '/work/' + s.slug, title: `${s.title} — ${name}`, type: 'article', image: thumb(s),
      desc: clip(s.subtitle || s.description || s.title, 200),
      body: `${nav}<article><h1>${esc(s.title)}</h1>${s.subtitle ? `<p>${esc(plain(s.subtitle))}</p>` : ''}${String(s.description || '').split(/\n\s*\n/).map(p => `<p>${esc(plain(p))}</p>`).join('')}
<dl><dt>Year</dt><dd>${esc(s.year || '—')}</dd><dt>Techniques</dt><dd><ul>${tags(s.tags)}</ul></dd>${s.author ? `<dt>Author</dt><dd>${esc(s.author)}</dd>` : ''}${s.series ? `<dt>Series</dt><dd>${esc(s.series)}</dd>` : ''}</dl>
${thumb(s) ? `<img src="${link(thumb(s))}" alt="Still frame of the ${esc(s.title)} shader" width="1200" height="630">` : ''}
<h2>Source</h2><pre><code>${esc(s.code)}</code></pre>${s.shadertoyUrl ? `<p><a href="${esc(s.shadertoyUrl)}">View on Shadertoy</a></p>` : ''}
<p>Next: <a href="${link('/work/' + next.slug)}">${esc(next.title)}</a></p></article>${foot}`,
      ld: {
        '@context': 'https://schema.org', '@type': 'CreativeWork', name: s.title, description: plain(s.subtitle || s.description),
        author: s.author ? { '@type': 'Person', name: s.author } : person, dateCreated: s.year ? String(s.year) : undefined,
        keywords: (s.tags || []).join(', '), genre: 'Real-time GLSL shader', image: thumb(s) ? abs(thumb(s)) || undefined : undefined,
        url: abs('/work/' + s.slug) || undefined, isPartOf: s.series ? { '@type': 'CreativeWorkSeries', name: s.series } : undefined
      }
    });
  });

  const page = p => {
    const img = p.image && siteUrl ? abs(p.image) : '';
    const url = abs(p.route === '/' ? '/' : p.route);
    const meta = [
      `<meta name="description" content="${esc(p.desc)}">`,
      url && `<link rel="canonical" href="${esc(url)}">`,
      `<meta property="og:site_name" content="${esc(name)}">`,
      `<meta property="og:type" content="${p.type}">`,
      `<meta property="og:title" content="${esc(p.title)}">`,
      `<meta property="og:description" content="${esc(p.desc)}">`,
      url && `<meta property="og:url" content="${esc(url)}">`,
      img && `<meta property="og:image" content="${esc(img)}">`,
      img && `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
      img && `<meta property="og:image:alt" content="${esc(p.title)}">`,
      `<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">`,
      `<meta name="twitter:title" content="${esc(p.title)}">`,
      `<meta name="twitter:description" content="${esc(p.desc)}">`,
      img && `<meta name="twitter:image" content="${esc(img)}">`,
      `<script type="application/ld+json">${JSON.stringify(p.ld).replace(/</g, '\\u003c')}</script>`
    ].filter(Boolean).join('\n  ');
    return html
      .replace(/<title>.*?<\/title>/, `<title>${esc(p.title)}</title>`)
      .replace(/<meta name="description"[^>]*>/, '')
      .replace('</head>', `  ${meta}\n</head>`)
      .replace(/<main id="page"[^>]*>[\s\S]*?<\/main>/, `<main id="page" class="prerender">${p.body}</main>`);
  };
  for (const p of pages) {
    const dir = path.join(OUT, ...p.route.split('/').filter(Boolean));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), page(p));
  }
  // Unknown addresses: GitHub Pages serves 404.html, the app shows its own 404
  fs.writeFileSync(path.join(OUT, '404.html'), html.replace('</head>', '  <meta name="robots" content="noindex">\n</head>'));
  fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
  if (domain) fs.writeFileSync(path.join(OUT, 'CNAME'), domain + '\n');

  // 5. SEO files
  const today = new Date().toISOString().slice(0, 10);
  if (siteUrl) {
    fs.writeFileSync(path.join(OUT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${pages.map(p => `  <url><loc>${esc(abs(p.route === '/' ? '/' : p.route + '/'))}</loc><lastmod>${(data.updatedAt || today).slice(0, 10)}</lastmod>${p.image ? `<image:image><image:loc>${esc(abs(p.image))}</image:loc></image:image>` : ''}</url>`).join('\n')}
</urlset>
`);
  }
  fs.writeFileSync(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n${siteUrl ? `Sitemap: ${siteUrl}/sitemap.xml\n` : ''}`);

  const summary = { shaders: data.shaders.length, pages: pages.length, base: base || '/', domain, minified: !!esbuild, siteUrl };
  log(`\n  ✦ Static site generated in ${path.relative(ROOT, OUT) || OUT}/  (${summary.shaders} shaders, ${summary.pages} pages${esbuild ? ', minified' : ''})`);
  log(`  ✦ Base: ${summary.base}${domain ? '  ·  domain: ' + domain : ''}\n`);
  return summary;
}

module.exports = { build };

if (require.main === module) {
  const arg = n => { const i = process.argv.indexOf(n); return i > -1 ? process.argv[i + 1] : undefined; };
  let cfgUrl = '';
  try { cfgUrl = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'config.json'), 'utf8')).publish.siteUrl || ''; } catch { }
  build({ base: arg('--base') || '', domain: arg('--domain') || '', siteUrl: arg('--site-url') || cfgUrl, out: arg('--out') ? path.resolve(arg('--out')) : undefined, minify: !process.argv.includes('--no-minify') })
    .catch(e => { console.error('\n  ✗ ' + e.message + '\n'); process.exit(1); });
}
