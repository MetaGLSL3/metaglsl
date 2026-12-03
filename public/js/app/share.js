// Sharing (4.6, 9.9): link at a given time, PNG up to 8K (tiled rendering),
// video rendered frame by frame at a fixed rate (WebCodecs, optional motion
// blur; MediaRecorder as a fallback), GIF, copy for Shadertoy (10.11).
import { download, toast, T, url } from './util.js';
import { stage, spec, fxOf } from './core.js';
import { encodeWebM } from './webm.js';

export async function shareLink(s, time) {
  const u = new URL(location.origin + url('/work/' + s.slug));
  if (time > 0.05) u.searchParams.set('t', time.toFixed(1));
  const link = u.toString();
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: s.title, url: link });
    else { await navigator.clipboard.writeText(link); toast(T.linkCopied); }
  } catch { }
  return link;
}

/**
 * PNG export. Beyond the GPU texture limit the image is rendered in tiles,
 * so 4K and 8K work everywhere (9.9).
 * @param {number} [width] default: screen size (≤ 3840); 3840 = 4K, 7680 = 8K
 */
export function savePNG(s, time, params, width) {
  const w = width || Math.min(3840, Math.round(screen.width * Math.min(devicePixelRatio || 1, 2))), h = Math.round(w * 9 / 16);
  toast(T.rendering);
  return new Promise(res => setTimeout(() => {
    const c = stage.capture({ ...spec(s), id: s.id, params }, { width: w, height: h, time, fx: fxOf(s) || undefined });
    if (!c) return res(null);
    c.toBlob(b => { if (b) download(b, `${s.slug}-${w}x${h}-${time.toFixed(1)}s.png`); res(b); }, 'image/png');
  }, 30));
}

/** Separate small stage on an off-screen canvas, driven with a fixed time step. */
function offStage(s, w, h, params) {
  const c = document.createElement('canvas');
  c.style.cssText = `position:fixed;left:-${w + 100}px;top:0;width:${w}px;height:${h}px;pointer-events:none`;
  document.body.appendChild(c);
  const st = new ShaderStage(c, { maxDpr: 1, scale: 1, preserve: true });
  const v = st.add({ el: c, ...spec(s), params, interactive: false });
  return { c, st, v, dispose() { st.clear(); const ext = st.gl && st.gl.getExtension('WEBGL_lose_context'); ext && ext.loseContext(); c.remove(); } };
}

/**
 * Video export (9.9): every frame is computed at an exact time (no dropped
 * frame, whatever the GPU speed) and encoded with WebCodecs. Motion blur
 * averages sub-frames; it is skipped for multipass shaders, whose simulation
 * must advance exactly one step per frame.
 */
export async function renderVideo(s, time, params, { seconds = 6, fps = 60, width = 1920, height = 1080, blur = 0 } = {}) {
  const multipass = !!(s.buffers && s.buffers.length) || !!s.cubeA;
  const r = stage.recorder({ ...spec(s), id: s.id, params }, { width, height, time, fps, blur: multipass ? 0 : blur, fx: fxOf(s) || undefined });
  if (!r) return null;
  try {
    let last = 0;
    return await encodeWebM({
      width: r.width, height: r.height, fps, count: Math.round(seconds * fps),
      frame: () => r.next(),
      onProgress: k => { if (k - last >= 0.25) { last = k; toast(`${T.rendering} ${Math.round(k * 100)} %`); } }
    });
  } finally { r.dispose(); }
}

export async function recordVideo(s, time, params, seconds = 6, blur = 0) {
  toast(T.rendering);
  try {
    const b = await renderVideo(s, time, params, { seconds, blur });
    if (b) return download(b, `${s.slug}${blur ? '-blur' : ''}.webm`);
  } catch (e) { console.warn('WebCodecs export failed, falling back to MediaRecorder', e); }
  return recordRealtime(s, time, params, seconds);
}

/** Fallback without WebCodecs: real-time recording of an off-screen canvas. */
async function recordRealtime(s, time, params, seconds) {
  if (!window.MediaRecorder) return toast('Video recording is not supported by this browser');
  const o = offStage(s, 1280, 720, params);
  o.v.time = time;
  const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || 'video/webm';
  const rec = new MediaRecorder(o.c.captureStream(60), { mimeType: type, videoBitsPerSecond: 12e6 });
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const done = new Promise(r => rec.onstop = r);
  toast(`${T.rendering} ${seconds}s`);
  let raf, t0 = performance.now();
  const loop = now => { o.st.render(now); raf = requestAnimationFrame(loop); };
  o.st.render(t0); rec.start(); raf = requestAnimationFrame(loop);
  setTimeout(() => rec.stop(), seconds * 1000);
  await done;
  cancelAnimationFrame(raf); o.dispose();
  download(new Blob(chunks, { type }), `${s.slug}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
}

export async function recordGIF(s, time, params, seconds = 3, fps = 15) {
  const W = 480, H = 270, n = seconds * fps;
  const o = offStage(s, W, H, params);
  o.v.time = time;
  toast(T.rendering);
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  ctx.canvas.width = W; ctx.canvas.height = H;
  const frames = [];
  let now = performance.now();
  o.st.last = now;
  for (let i = 0; i < n; i++) {
    now += 1000 / fps;
    o.st.render(now);
    ctx.drawImage(o.c, 0, 0, W, H);
    frames.push(ctx.getImageData(0, 0, W, H).data);
    if (i % 5 === 4) await new Promise(r => setTimeout(r, 0));
  }
  o.dispose();
  download(new Blob([encodeGIF(frames, W, H, Math.round(100 / fps))], { type: 'image/gif' }), `${s.slug}.gif`);
}

/**
 * Minimal GIF89a encoder: global palette from the most frequent 15-bit colours
 * of all frames, nearest-colour mapping, LZW compression, infinite loop.
 */
export function encodeGIF(frames, w, h, delayCs) {
  const hist = new Uint32Array(32768);
  for (const f of frames) for (let i = 0; i < f.length; i += 16) hist[((f[i] >> 3) << 10) | ((f[i + 1] >> 3) << 5) | (f[i + 2] >> 3)]++;
  const top = [...hist.keys()].filter(k => hist[k]).sort((a, b) => hist[b] - hist[a]).slice(0, 256);
  while (top.length < 256) top.push(0);
  const pal = top.map(k => [((k >> 10) & 31) << 3 | 4, ((k >> 5) & 31) << 3 | 4, (k & 31) << 3 | 4]);
  const map = new Int16Array(32768).fill(-1);
  const nearest = k => {
    if (map[k] >= 0) return map[k];
    const r = ((k >> 10) & 31) << 3, g = ((k >> 5) & 31) << 3, b = (k & 31) << 3;
    let best = 0, bd = 1e9;
    for (let i = 0; i < 256; i++) { const p = pal[i], d = (p[0] - r) ** 2 * 3 + (p[1] - g) ** 2 * 4 + (p[2] - b) ** 2 * 2; if (d < bd) { bd = d; best = i; } }
    return (map[k] = best);
  };
  const out = [];
  const b = (...x) => out.push(...x), w16 = v => b(v & 255, v >> 8);
  b(...[...'GIF89a'].map(c => c.charCodeAt(0))); w16(w); w16(h); b(0xF7, 0, 0);
  pal.forEach(p => b(...p));
  b(0x21, 0xFF, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  const idx = new Uint8Array(w * h);
  for (const f of frames) {
    for (let i = 0, j = 0; i < idx.length; i++, j += 4) idx[i] = nearest(((f[j] >> 3) << 10) | ((f[j + 1] >> 3) << 5) | (f[j + 2] >> 3));
    b(0x21, 0xF9, 4, 0, delayCs & 255, delayCs >> 8, 0, 0);
    b(0x2C); w16(0); w16(0); w16(w); w16(h); b(0);
    b(8); lzw(idx, 8).forEach(blk => { b(blk.length); for (const x of blk) out.push(x); }); b(0);
  }
  b(0x3B);
  return new Uint8Array(out);
}
function lzw(pixels, minCode) {
  const clear = 1 << minCode, eoi = clear + 1, bytes = [];
  let size = minCode + 1, next = eoi + 1, dict = new Map(), cur = 0, bits = 0;
  const emit = code => { cur |= code << bits; bits += size; while (bits >= 8) { bytes.push(cur & 255); cur >>= 8; bits -= 8; } };
  emit(clear);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i], key = prefix * 4096 + k, hit = dict.get(key);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next < 4096) { dict.set(key, next++); if (next > (1 << size) && size < 12) size++; }
    else { emit(clear); dict = new Map(); size = minCode + 1; next = eoi + 1; }
    prefix = k;
  }
  emit(prefix); emit(eoi);
  if (bits > 0) bytes.push(cur & 255);
  const blocks = [];
  for (let i = 0; i < bytes.length; i += 255) blocks.push(bytes.slice(i, i + 255));
  return blocks;
}

/** Copies the shader in a form ready to paste into Shadertoy, pass by pass (10.11). */
export async function copyForShadertoy(s) {
  const text = ShadertoyConvert.toShadertoyText(s);
  try { await navigator.clipboard.writeText(text); toast(T.copiedShadertoy); }
  catch { download(new Blob([text], { type: 'text/plain' }), `${s.slug}-shadertoy.txt`); }
  return text;
}
