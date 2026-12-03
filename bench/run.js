#!/usr/bin/env node
// Fidelity bench (10.4): imports a list of public Shadertoy shaders through the
// official API, converts them as the admin does, renders each one at a fixed
// time and compares the image with its reference capture.
//
//   SHADERTOY_KEY=xxxx node bench/run.js            run the bench (bench/out/report.md)
//   SHADERTOY_KEY=xxxx node bench/run.js --pick 50  build bench/shaders.json from the API
//   node bench/run.js --update                      record the references (bench/ref/)
//   options: --only id1,id2  --time 3  --size 320x180  --gpu (real GPU instead of SwiftShader)
//            --api URL --list file --out dir --ref dir --cache dir
//
// Exit code 1 when fewer than 95 % of the shaders display correctly or a shader
// differs from its reference.
'use strict';
const fs = require('fs');
const path = require('path');
const lib = require('./lib');

const ROOT = path.join(__dirname, '..');
const HOST = 'http://bench.local';

/** @returns {any} */
function args(argv) {
  /** @type {any} */
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const k = a.slice(2), next = argv[i + 1];
    if (['update', 'gpu', 'quiet'].includes(k)) o[k] = true;
    else { o[k] = next; i++; }
  }
  return o;
}

/**
 * @param {{api?:string, key?:string, list?:string, out?:string, ref?:string, cache?:string,
 *          only?:string, time?:number|string, size?:string, update?:boolean, gpu?:boolean,
 *          quiet?:boolean, target?:number}} o
 */
async function run(o = {}) {
  const { chromium } = require('@playwright/test');
  const api = o.api || lib.API, key = o.key ?? process.env.SHADERTOY_KEY ?? '';
  const listFile = o.list || path.join(__dirname, 'shaders.json');
  const out = o.out || path.join(__dirname, 'out'), refDir = o.ref || path.join(__dirname, 'ref');
  const cache = o.cache || path.join(__dirname, 'cache');
  const time = +(o.time ?? 3);
  const [W, H] = String(o.size || '320x180').split('x').map(Number);
  const log = o.quiet ? () => { } : (/** @type {any[]} */ ...m) => console.log(...m);
  /** @type {{id:string, note?:string}[]} */
  let list = JSON.parse(fs.readFileSync(listFile, 'utf8')).shaders;
  if (o.only) { const keep = new Set(String(o.only).split(',')); list = list.filter(s => keep.has(s.id)); }
  fs.mkdirSync(path.join(out, 'img'), { recursive: true });
  if (o.update) fs.mkdirSync(refDir, { recursive: true });

  // SwiftShader by default: the same image on every machine, like the references
  const gl = o.gpu ? [] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
  const browser = await (process.env.CI ? chromium.launch({ args: gl }) : chromium.launch({ channel: 'chrome', args: gl }).catch(() => chromium.launch({ args: gl })));
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // the page and the engine are served from the repository, the Shadertoy
  // textures from the cache (fetched once, with the referer Shadertoy expects)
  await page.route(HOST + '/**', route => {
    const u = new URL(route.request().url());
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html><canvas id="c" width="16" height="16"></canvas>' });
    const f = path.join(ROOT, 'public', path.normalize(u.pathname).replace(/^([/\\])+/, ''));
    if (!f.startsWith(path.join(ROOT, 'public')) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ path: f, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.route('https://www.shadertoy.com/media/**', async route => {
    const u = new URL(route.request().url());
    const f = path.join(cache, 'media', u.pathname.replace(/[^A-Za-z0-9._-]/g, '_'));
    if (!fs.existsSync(f)) {
      try {
        const r = await fetch(u.href, { headers: { 'User-Agent': 'shader-portfolio-bench', Referer: 'https://www.shadertoy.com/' } });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        fs.mkdirSync(path.dirname(f), { recursive: true });
        fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
      } catch { return route.fulfill({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' }); }
    }
    return route.fulfill({ path: f, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': /\.jpe?g$/i.test(f) ? 'image/jpeg' : 'image/png' } });
  });
  await page.goto(HOST + '/');
  await page.addScriptTag({ url: HOST + '/js/shader-engine.js' });
  await page.addScriptTag({ url: HOST + '/js/shadertoy.js' });
  await page.evaluate(() => {
    const w = /** @type {any} */ (window);
    w.stage = new w.ShaderStage(document.getElementById('c'), { preserve: true, maxDpr: 1, dither: false });
  });

  const results = [];
  for (const item of list) {
    const id = item.id;
    const got = await lib.loadShader(id, { api, key, cache });
    if (!got.json) { results.push({ id, status: 'missing', missing: got.error }); log(`- ${id}: indisponible (${got.error})`); continue; }
    const refFile = path.join(refDir, id + '.png');
    const ref = !o.update && fs.existsSync(refFile) ? 'data:image/png;base64,' + fs.readFileSync(refFile).toString('base64') : null;
    errors.length = 0;
    /** @type {any} */
    let r;
    try {
      r = await page.evaluate(async ({ json, W, H, time, ref }) => {
        const w = /** @type {any} */ (window), stage = w.stage, Stage = w.ShaderStage;
        const { shader, warnings } = await w.ShadertoyConvert.fromShadertoy(json);
        const passes = 1 + (shader.buffers || []).length + (shader.cubeA ? 1 : 0) + (shader.common ? 1 : 0);
        const key = 'b' + Math.random().toString(36).slice(2);
        const c = stage.compileSpec(key, shader);
        stage.dispose(key);
        if (!c.ok) return { title: shader.title, passes, warnings, compileErrors: c.errors.slice(0, 5).map((/** @type {any} */ e) => ({ pass: e.pass, line: e.line, message: e.message })) };
        // image textures: start loading and wait (10 s at most)
        const chans = [shader.channels, ...(shader.buffers || []).map((/** @type {any} */ b) => b.channels), shader.cubeA && shader.cubeA.channels].flat().filter(Boolean).map(x => Stage.normChannel(x));
        const tex = chans.filter(ch => /^(https?:)?\//.test(ch.src)).map(ch => stage._texture(ch.src, ch.vflip));
        const until = performance.now() + 10000;
        while (tex.some(t => !t.ready) && performance.now() < until) await new Promise(res => setTimeout(res, 50));
        const cv = stage.capture(shader, { width: W, height: H, time });
        if (!cv) return { title: shader.title, passes, warnings, error: 'capture impossible' };
        const px = cv.getContext('2d').getImageData(0, 0, W, H).data;
        let uniform = true;
        for (let i = 4; i < px.length && uniform; i += 4) if (Math.abs(px[i] - px[0]) > 2 || Math.abs(px[i + 1] - px[1]) > 2 || Math.abs(px[i + 2] - px[2]) > 2) uniform = false;
        const b64 = (/** @type {Uint8ClampedArray} */ a) => { let s = ''; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, /** @type {any} */ (a.subarray(i, i + 0x8000))); return btoa(s); };
        let refPx = null;
        if (ref) {
          const img = new Image(); img.src = ref; await img.decode();
          const rc = document.createElement('canvas'); rc.width = W; rc.height = H;
          const g = /** @type {CanvasRenderingContext2D} */ (rc.getContext('2d'));
          g.drawImage(img, 0, 0, W, H);
          refPx = b64(g.getImageData(0, 0, W, H).data);
        }
        return { title: shader.title, passes, warnings, png: cv.toDataURL('image/png'), px: b64(px), uniform, refPx };
      }, { json: got.json, W, H, time, ref });
    } catch (e) { r = { error: String(/** @type {any} */ (e).message || e).split('\n')[0] }; }
    if (errors.length && !r.error) r.error = errors[0];
    const res = {
      id, title: r.title, passes: r.passes, multipass: (r.passes || 1) > 1 || /multipass/i.test(item.note || ''),
      warnings: r.warnings, compileErrors: r.compileErrors, error: r.error, uniform: r.uniform,
      ref: o.update ? undefined : r.refPx ? { uniform: false } : null, cmp: undefined, status: ''
    };
    if (r.refPx && r.px) {
      const a = Buffer.from(r.px, 'base64'), b = Buffer.from(r.refPx, 'base64');
      res.cmp = lib.diff(a, b);
      let u = true; for (let i = 4; i < b.length && u; i += 4) if (Math.abs(b[i] - b[0]) > 2 || Math.abs(b[i + 1] - b[1]) > 2 || Math.abs(b[i + 2] - b[2]) > 2) u = false;
      res.ref = { uniform: u };
    }
    res.status = lib.classify(res);
    if (r.png) {
      const png = Buffer.from(r.png.split(',')[1], 'base64');
      fs.writeFileSync(path.join(out, 'img', id + '.png'), png);
      if (o.update && res.status === 'ok') fs.writeFileSync(refFile, png);
    }
    log(`- ${id} ${res.title ? '« ' + res.title + ' »' : ''}: ${res.status}${res.cmp ? ` (écart ${res.cmp.mae.toFixed(1)})` : ''}`);
    results.push(res);
  }
  await browser.close();
  const sum = lib.summarize(results);
  const md = lib.markdown(sum, results, { target: o.target ?? 0.95 });
  fs.writeFileSync(path.join(out, 'report.md'), md);
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify({ date: new Date().toISOString(), time, size: [W, H], summary: sum, results }, null, 2));
  log(`\n${(sum.score * 100).toFixed(1)} % conformes (${sum.ok}/${sum.considered}) — rapport : ${path.relative(process.cwd(), path.join(out, 'report.md'))}`);
  return { summary: sum, results };
}

async function main() {
  const o = args(process.argv.slice(2));
  if (o.pick) {
    const key = process.env.SHADERTOY_KEY || '';
    const ids = await lib.pickList({ api: o.api || lib.API, key, n: +o.pick });
    const file = o.list || path.join(__dirname, 'shaders.json');
    const cur = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { shaders: [] };
    const have = new Set(cur.shaders.map((/** @type {any} */ s) => s.id));
    for (const id of ids) if (cur.shaders.length < +o.pick && !have.has(id)) cur.shaders.push({ id, note: 'choisi par --pick (populaire)' });
    fs.writeFileSync(file, JSON.stringify(cur, null, 2) + '\n');
    console.log(`${cur.shaders.length} shaders dans ${path.relative(process.cwd(), file)}`);
    return;
  }
  const { summary, results } = await run(o);
  const regress = results.some(r => r.status === 'regression');
  process.exitCode = summary.score >= 0.95 && !regress ? 0 : 1;
}

if (require.main === module) main().catch(e => { console.error(e.message || e); process.exit(2); });
module.exports = { run };
