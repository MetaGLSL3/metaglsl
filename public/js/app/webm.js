// Frame-by-frame video export (9.9): WebCodecs (VP9 / VP8) + a minimal WebM muxer.
// Every frame is rendered at an exact time, so no frame is ever skipped.

/** EBML variable-size integer (element size). */
function vint(n) {
  for (let len = 1; len <= 8; len++) {
    if (n < 2 ** (7 * len) - 1) {
      const out = new Uint8Array(len);
      let v = n;
      for (let i = len - 1; i >= 0; i--) { out[i] = v & 255; v = Math.floor(v / 256); }
      out[0] |= 1 << (8 - len);
      return out;
    }
  }
  throw new Error('EBML size too large');
}
const idBytes = id => { const b = []; while (id > 0) { b.unshift(id & 255); id = Math.floor(id / 256); } return Uint8Array.from(b); };
const uint = v => { const b = []; do { b.unshift(v & 255); v = Math.floor(v / 256); } while (v > 0); return Uint8Array.from(b); };
const f64 = v => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return b; };
const str = s => new TextEncoder().encode(s);
function concat(parts) {
  const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
/** Element: id + size + payload (payload = bytes or list of child elements). */
function el(id, payload) {
  const body = Array.isArray(payload) ? concat(payload) : payload;
  return concat([idBytes(id), vint(body.length), body]);
}

/**
 * Builds a WebM file from encoded video chunks.
 * @param {{codec:string, width:number, height:number, fps:number, frames:{data:Uint8Array, ts:number, key:boolean}[]}} o  ts in ms
 * @returns {Uint8Array}
 */
export function muxWebM(o) {
  const header = el(0x1A45DFA3, [el(0x4286, uint(1)), el(0x42F7, uint(1)), el(0x42F2, uint(4)), el(0x42F3, uint(8)), el(0x4282, str('webm')), el(0x4287, uint(2)), el(0x4285, uint(2))]);
  const duration = o.frames.length ? o.frames[o.frames.length - 1].ts + 1000 / o.fps : 0;
  const info = el(0x1549A966, [el(0x2AD7B1, uint(1000000)), el(0x4D80, str('MetaGLSL')), el(0x5741, str('MetaGLSL')), el(0x4489, f64(duration))]);
  const tracks = el(0x1654AE6B, [el(0xAE, [
    el(0xD7, uint(1)), el(0x73C5, uint(1)), el(0x83, uint(1)), el(0x86, str(o.codec)),
    el(0x23E383, uint(Math.round(1e9 / o.fps))),
    el(0xE0, [el(0xB0, uint(o.width)), el(0xBA, uint(o.height))])
  ])]);
  // clusters: a new one at each key frame (and at most every 30 s)
  const clusters = [], cues = [];
  let cur = null;
  const flush = () => { if (cur) clusters.push({ time: cur.time, bytes: el(0x1F43B675, [el(0xE7, uint(cur.time)), ...cur.blocks]) }); };
  for (const f of o.frames) {
    const t = Math.round(f.ts);
    if (!cur || f.key || t - cur.time > 30000) { flush(); cur = { time: t, blocks: [] }; }
    const rel = t - cur.time, hdr = new Uint8Array(4);
    hdr[0] = 0x81; hdr[1] = (rel >> 8) & 255; hdr[2] = rel & 255; hdr[3] = f.key ? 0x80 : 0;
    cur.blocks.push(el(0xA3, concat([hdr, f.data])));
  }
  flush();
  // cues: positions relative to the start of the segment payload
  let pos = info.length + tracks.length;
  for (const c of clusters) { cues.push(el(0xBB, [el(0xB3, uint(c.time)), el(0xB7, [el(0xF7, uint(1)), el(0xF1, uint(pos))])])); pos += c.bytes.length; }
  const segment = el(0x18538067, [info, tracks, ...clusters.map(c => c.bytes), el(0x1C53BB6B, cues)]);
  return concat([header, segment]);
}

/** First codec the browser can encode at this size, or null. */
export async function pickCodec(width, height, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const [codec, webm] of [['vp09.00.40.08', 'V_VP9'], ['vp09.00.10.08', 'V_VP9'], ['vp8', 'V_VP8']]) {
    const config = { codec, width, height, framerate: fps, bitrate: Math.round(width * height * fps * 0.25), latencyMode: 'quality' };
    try { const s = await VideoEncoder.isConfigSupported(config); if (s.supported) return { config, webm }; } catch { }
  }
  return null;
}

/**
 * Encodes RGBA frames into a WebM video.
 * @param {{width:number, height:number, fps:number, count:number, frame:(i:number)=>Uint8ClampedArray|Promise<Uint8ClampedArray>, onProgress?:(k:number)=>void}} o
 * @returns {Promise<Blob|null>} null when WebCodecs is not available
 */
export async function encodeWebM(o) {
  const pick = await pickCodec(o.width, o.height, o.fps);
  if (!pick) return null;
  const frames = [];
  let error = null;
  const enc = new VideoEncoder({
    output: (chunk) => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); frames.push({ data, ts: chunk.timestamp / 1000, key: chunk.type === 'key' }); },
    error: e => { error = e; }
  });
  enc.configure(pick.config);
  const keyEvery = Math.max(1, Math.round(o.fps * 2));
  for (let i = 0; i < o.count; i++) {
    const rgba = await o.frame(i);
    const vf = new VideoFrame(rgba, { format: 'RGBA', codedWidth: o.width, codedHeight: o.height, timestamp: Math.round(i * 1e6 / o.fps), duration: Math.round(1e6 / o.fps) });
    enc.encode(vf, { keyFrame: i % keyEvery === 0 });
    vf.close();
    // keep the encoder queue short (memory) and let the page breathe
    while (enc.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 0));
    if (o.onProgress) o.onProgress((i + 1) / o.count);
    if (error) throw error;
  }
  await enc.flush();
  enc.close();
  if (error) throw error;
  frames.sort((a, b) => a.ts - b.ts);
  return new Blob([muxWebM({ codec: pick.webm, width: o.width, height: o.height, fps: o.fps, frames })], { type: 'video/webm' });
}
