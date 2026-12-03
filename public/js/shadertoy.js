// @ts-check
/* ==========================================================================
   Shadertoy ⇄ MetaGLSL conversion, shared by the admin (import), the site
   (export) and the fidelity bench (node).
   - fromShadertoy(json, options) → { shader, warnings }
   - toShadertoy(shader)          → JSON in the Shadertoy API format
   - toShadertoyText(shader)      → one text block per tab, ready to paste
   ========================================================================== */
(function (global) {
  'use strict';
  /** @type {any} */
  const Stage = global.ShaderStage || (typeof require === 'function' ? require('./shader-engine.js') : null);

  // Shadertoy's fixed ids for the buffer and Cube A outputs
  const BUF_IDS = { '4dXGR8': 'A', 'XsXGR8': 'B', '4sXGR8': 'C', 'XdfGR8': 'D', '257': 'A', '258': 'B', '259': 'C', '260': 'D' };
  const OUT_IDS = { A: '4dXGR8', B: 'XsXGR8', C: '4sXGR8', D: 'XdfGR8' };
  const CUBE_ID = '4dX3Rr';
  const CUBE_IDS = [CUBE_ID, '41'];
  const MARK = 'metaglsl:';

  /**
   * Converts a shader of the Shadertoy API ({ Shader: { info, renderpass } }).
   * @param {any} j
   * @param {{media?:(kind:'texture'|'cubemap', src:string, warnings:string[])=>Promise<string>|string,
   *          video?:string, music?:string, t?:(s:string)=>string, id?:()=>string}} [o]
   *   video / music: replacement from the media library (URL), else the channel stays empty.
   * @returns {Promise<{shader:any, warnings:string[]}>}
   */
  async function fromShadertoy(j, o = {}) {
    const t = o.t || (s => s);
    const sh = j && j.Shader;
    if (!sh || !Array.isArray(sh.renderpass)) throw new Error(t('Réponse Shadertoy invalide'));
    const passes = sh.renderpass, warnings = [];
    const media = o.media || ((kind, src) => 'https://www.shadertoy.com' + src);
    const cubePass = passes.find(p => p.type === 'cubemap');
    const cubeOut = cubePass && cubePass.outputs && cubePass.outputs[0] ? String(cubePass.outputs[0].id) : CUBE_ID;
    const chFrom = async (inputs) => {
      const ch = ['none', 'none', 'none', 'none'];
      for (const inp of inputs || []) {
        const k = inp.channel; if (k == null || k > 3) continue;
        const type = inp.ctype || inp.type, src = String(inp.src || inp.filepath || '');
        let s;
        if (src.startsWith(MARK)) s = src.slice(MARK.length);
        // the JSON export of Shadertoy labels buffers "texture" with a previz path
        else if (type === 'buffer' || /\/media\/previz\/buffer\d/.test(src)) { const m = src.match(/buffer0?(\d)/); s = 'buf' + (m ? 'ABCD'[+m[1]] : (BUF_IDS[inp.id] || 'A')); }
        else if (cubePass && /\/media\/previz\/cubemap/.test(src)) s = 'cubeA';
        else if (type === 'keyboard') s = 'keyboard';
        else if (type === 'webcam') s = 'webcam';
        else if (type === 'mic') s = 'mic';
        else if (type === 'cubemap') {
          if (cubePass && (CUBE_IDS.includes(String(inp.id)) || String(inp.id) === cubeOut || /previz\/cubemap/.test(src))) s = 'cubeA';
          else { s = 'cube:sky'; warnings.push(t('Cubemap remplacée par « Sky »')); }
        }
        else if (type === 'volume') s = /27012b4e/.test(src) ? 'vol:gray32' : 'vol:rgba32';
        else if (type === 'texture') s = await media('texture', src, warnings);
        else if (type === 'video') {
          if (o.video) { s = 'video:' + o.video; warnings.push(`iChannel${k} : ${t('vidéo Shadertoy remplacée par')} ${o.video.split('/').pop()}`); }
          else { s = 'none'; warnings.push(`iChannel${k} : ${t('vidéo Shadertoy non copiable — choisissez une vidéo de remplacement')}`); }
        } else if (type === 'music' || type === 'musicstream') {
          if (o.music) { s = 'music:' + o.music; warnings.push(`iChannel${k} : ${t('musique Shadertoy remplacée par')} ${o.music.split('/').pop()}`); }
          else { s = 'none'; warnings.push(`iChannel${k} : ${t('musique Shadertoy non copiable — choisissez un son de remplacement')}`); }
        }
        else { s = 'tex:rgba256'; warnings.push(`iChannel${k} : ${type} ${t('non pris en charge, remplacé par du bruit')}`); }
        const smp = inp.sampler || {}, d = Stage.normChannel(s);
        const ch1 = {
          src: s,
          filter: ['nearest', 'linear', 'mipmap'].includes(smp.filter) ? smp.filter : d.filter,
          wrap: smp.wrap === 'clamp' ? 'clamp' : smp.wrap === 'repeat' ? 'repeat' : d.wrap,
          vflip: String(smp.vflip) !== 'false'
        };
        ch[k] = (d.filter === ch1.filter && d.wrap === ch1.wrap && d.vflip === ch1.vflip) ? s : ch1;
      }
      return ch;
    };
    const img = passes.find(p => p.type === 'image');
    if (!img) throw new Error(t('Pas de passe Image'));
    const common = passes.find(p => p.type === 'common');
    const sound = passes.find(p => p.type === 'sound');
    const buffers = [];
    for (const p of passes.filter(p => p.type === 'buffer')) {
      const name = ((p.name || '').match(/Buf(?:fer)?\s*([A-H])/i) || [])[1] || BUF_IDS[String((p.outputs || [])[0]?.id)] || 'ABCDEFGH'[buffers.length];
      const b = { name: name.toUpperCase(), code: p.code, channels: await chFrom(p.inputs) };
      if (p.metaglsl) Object.assign(b, p.metaglsl);
      buffers.push(b);
    }
    const info = sh.info || {};
    const desc = String(info.description || '').replace(/<[^>]+>/g, '').replace(/\[\/?[a-z]+[^\]]*\]/gi, '').trim();
    const shader = {
      id: o.id ? o.id() : Math.random().toString(36).slice(2, 9), slug: '', title: info.name || 'Untitled', subtitle: '', description: desc,
      tags: (info.tags || []).slice(0, 6), author: info.username || '',
      shadertoyUrl: info.id && !String(info.id).startsWith(MARK) ? 'https://www.shadertoy.com/view/' + info.id : '',
      code: img.code, channels: await chFrom(img.inputs),
      year: info.date ? new Date(+info.date * 1000).getFullYear() : new Date().getFullYear(),
      featured: false, published: true, color: '#8a7dff', createdAt: new Date().toISOString()
    };
    if (common) shader.common = common.code;
    if (sound) shader.sound = sound.code;
    if (buffers.length) shader.buffers = buffers.sort((a, b) => a.name.localeCompare(b.name));
    if (cubePass) shader.cubeA = { code: cubePass.code, channels: await chFrom(cubePass.inputs) };
    return { shader, warnings };
  }

  /**
   * Shaders of a Shadertoy JSON, in the API format ({ Shader }) that fromShadertoy reads:
   * the profile export (one shader or all: { userName, shaders: [...] }), a list,
   * one shader ({ info, renderpass }) or an API answer ({ Shader }).
   * The export has no author per shader: the userName of the file is used.
   * @param {any} j
   * @returns {any[]}
   */
  function listShaders(j) {
    if (typeof j === 'string') j = JSON.parse(j);
    const user = (j && !Array.isArray(j) && (j.userName || j.username)) || '';
    const raw = Array.isArray(j) ? j
      : Array.isArray(j && j.shaders) ? j.shaders
        : Array.isArray(j && j.Shaders) ? j.Shaders
          : [j];
    return raw.map(x => (x && x.Shader) ? x.Shader : x)
      .filter(x => x && x.info && Array.isArray(x.renderpass))
      .map(x => ({ Shader: { ...x, info: { ...x.info, username: x.info.username || user } } }));
  }

  /** Inputs of a pass in the Shadertoy format (our own sources are kept behind a "metaglsl:" mark). */
  function inputsOf(channels) {
    const out = [];
    (channels || []).forEach((c, k) => {
      const ch = Stage.normChannel(c);
      if (ch.src === 'none') return;
      const bm = ch.src.match(/^buf([A-H])(?:\.(\d))?$/);
      let ctype = 'texture', id = '', src = MARK + ch.src;
      if (bm && OUT_IDS[bm[1]] && !bm[2]) { ctype = 'buffer'; id = OUT_IDS[bm[1]]; src = `/media/previz/buffer0${'ABCD'.indexOf(bm[1])}.png`; }
      else if (ch.src === 'cubeA') { ctype = 'cubemap'; id = CUBE_ID; src = '/media/previz/cubemap00.png'; }
      else if (['keyboard', 'webcam', 'mic'].includes(ch.src)) ctype = ch.src;
      else if (ch.src.startsWith('cube:')) ctype = 'cubemap';
      else if (ch.src.startsWith('vol:')) ctype = 'volume';
      else if (ch.src.startsWith('video:')) ctype = 'video';
      else if (ch.src.startsWith('music:')) ctype = 'music';
      out.push({ id, channel: k, ctype, src, sampler: { filter: ch.filter, wrap: ch.wrap, vflip: String(ch.vflip), srgb: 'false', internal: 'byte' }, published: 1 });
    });
    return out;
  }

  /**
   * Shader → Shadertoy API JSON (renderpass list). Re-importable here without loss.
   * @param {any} s
   */
  function toShadertoy(s) {
    const renderpass = [];
    if (s.common && s.common.trim()) renderpass.push({ name: 'Common', type: 'common', code: s.common, inputs: [], outputs: [], description: '' });
    for (const b of s.buffers || []) {
      if (!b.code || !b.code.trim()) continue;
      const extra = {};
      ['scale', 'size', 'static'].forEach(k => { if (b[k] != null && b[k] !== false && b[k] !== 1) extra[k] = b[k]; });
      renderpass.push({ name: 'Buffer ' + b.name, type: 'buffer', code: b.code, inputs: inputsOf(b.channels), outputs: [{ id: OUT_IDS[b.name] || 'buf' + b.name, channel: 0 }], description: '', ...(Object.keys(extra).length ? { metaglsl: extra } : {}) });
    }
    if (s.cubeA && s.cubeA.code && s.cubeA.code.trim()) renderpass.push({ name: 'Cube A', type: 'cubemap', code: s.cubeA.code, inputs: inputsOf(s.cubeA.channels), outputs: [{ id: CUBE_ID, channel: 0 }], description: '' });
    renderpass.push({ name: 'Image', type: 'image', code: s.code || '', inputs: inputsOf(s.channels), outputs: [{ id: '4dfGRr', channel: 0 }], description: '' });
    if (s.sound && s.sound.trim()) renderpass.push({ name: 'Sound', type: 'sound', code: s.sound, inputs: [], outputs: [{ id: '4sXGRn', channel: 0 }], description: '' });
    return {
      Shader: {
        ver: '0.1',
        info: { id: MARK + (s.slug || s.id || ''), name: s.title || '', username: s.author || '', description: s.description || '', tags: s.tags || [], date: String(Math.floor(Date.parse(s.createdAt || '') / 1000) || '') },
        renderpass
      }
    };
  }

  /**
   * One block per Shadertoy tab, with the channel settings to reproduce, and
   * what has no equivalent in Shadertoy.
   * @param {any} s
   */
  function toShadertoyText(s) {
    const notes = [];
    const describe = channels => (channels || []).map((c, k) => {
      const ch = Stage.normChannel(c);
      if (ch.src === 'none') return null;
      const label = ch.src.startsWith('tex:') || ch.src.startsWith('cube:') || ch.src.startsWith('vol:')
        ? (Stage.SOURCES.find(x => x.id === ch.src) || { label: ch.src }).label + ' (nearest Shadertoy texture)'
        : ch.src.replace(/^buf/, 'Buffer ').replace(/^cubeA$/, 'Cube A');
      return `//   iChannel${k}: ${label} · filter ${ch.filter} · wrap ${ch.wrap} · vflip ${ch.vflip}`;
    }).filter(Boolean).join('\n');
    const block = (title, code, channels) => `// ===================== ${title} =====================\n${describe(channels) ? describe(channels) + '\n' : ''}${String(code || '').replace(/\s+$/, '')}\n`;
    const parts = [];
    if (s.common && s.common.trim()) parts.push(block('Common', s.common, []));
    for (const b of s.buffers || []) {
      if (!b.code || !b.code.trim()) continue;
      if (!OUT_IDS[b.name]) notes.push(`Buffer ${b.name}: Shadertoy only has Buffers A–D.`);
      if (Stage.outputsOf(b.code) > 1) notes.push(`Buffer ${b.name}: several outputs (MRT) do not exist in Shadertoy.`);
      if (b.size || (b.scale && b.scale !== 1)) notes.push(`Buffer ${b.name}: its own resolution does not exist in Shadertoy (full size there).`);
      if (b.static) notes.push(`Buffer ${b.name}: static buffers are recomputed every frame in Shadertoy.`);
      parts.push(block('Buffer ' + b.name, b.code, b.channels));
    }
    if (s.cubeA && s.cubeA.code && s.cubeA.code.trim()) parts.push(block('Cube A', s.cubeA.code, s.cubeA.channels));
    parts.push(block('Image', s.code, s.channels));
    if (s.sound && s.sound.trim()) parts.push(block('Sound', s.sound, []));
    const head = [`// ${s.title || 'Shader'}${s.author ? ' — ' + s.author : ''}`,
      '// Shadertoy export: create the tabs below (+ next to "Image"), paste each block in its tab,',
      '// then set every iChannel as listed (click the channel box under the editor).',
      ...notes.map(n => '// ! ' + n)].join('\n');
    return head + '\n\n' + parts.join('\n');
  }

  const api = { fromShadertoy, listShaders, toShadertoy, toShadertoyText, BUF_IDS, OUT_IDS, CUBE_ID };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.ShadertoyConvert = api;
})(typeof window !== 'undefined' ? window : globalThis);
