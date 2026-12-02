/* ==========================================================================
   ShaderStage — moteur compatible Shadertoy (image pass, WebGL2)
   Un seul contexte WebGL dessine autant de « vues » (éléments DOM) que voulu
   via viewport + scissor. Uniforms : iResolution, iTime, iTimeDelta, iFrame,
   iFrameRate, iMouse, iDate, iSampleRate, iChannel0..3, iChannelResolution,
   iChannelTime.
   ========================================================================== */
(function (global) {
  'use strict';

  const HEADER = `#version 300 es
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
precision highp int;
#else
precision mediump float;
precision mediump int;
#endif
precision mediump sampler3D;
uniform vec3  iResolution;
uniform float iTime;
uniform float iTimeDelta;
uniform float iFrameRate;
uniform int   iFrame;
uniform vec4  iMouse;
uniform vec4  iDate;
uniform float iSampleRate;
uniform vec3  iChannelResolution[4];
uniform float iChannelTime[4];
uniform sampler2D iChannel0;
uniform sampler2D iChannel1;
uniform sampler2D iChannel2;
uniform sampler2D iChannel3;
uniform vec2 _stOffset;
out vec4 _stFragColor;
#define texture2D texture
#define textureCube texture
#define HW_PERFORMANCE 1
`;
  const HEADER_LINES = HEADER.split('\n').length - 1;
  const FOOTER = `
void main(){
  vec4 _c = vec4(0.0, 0.0, 0.0, 1.0);
  mainImage(_c, gl_FragCoord.xy - _stOffset);
  _stFragColor = vec4(_c.rgb, 1.0);
}`;
  const VERT = `#version 300 es
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  function cleanCode(code) {
    // Retire un éventuel #version / précision en double venant d'un copier-coller
    return String(code || '').replace(/^\s*#version.*$/m, '');
  }

  function parseErrors(log) {
    const out = [];
    String(log || '').split('\n').forEach(l => {
      const m = l.match(/^\s*(ERROR|WARNING):\s*\d+:(\d+):\s*(.*)$/);
      if (m) out.push({ type: m[1], line: Math.max(1, parseInt(m[2], 10) - HEADER_LINES), message: m[3].trim() });
      else if (l.trim()) out.push({ type: 'ERROR', line: 0, message: l.trim() });
    });
    return out;
  }

  class ShaderStage {
    constructor(canvas, opts = {}) {
      this.canvas = canvas;
      this.opts = Object.assign({ scale: 1, maxDpr: 1.5, clearColor: [0.04, 0.04, 0.045, 1], fixed: false }, opts);
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
      if (!gl) { this.supported = false; return; }
      this.supported = true;
      this.gl = gl;
      gl.getExtension('KHR_parallel_shader_compile');
      this.vs = this._compile(gl.VERTEX_SHADER, VERT).shader;
      this.vao = gl.createVertexArray();
      this.programs = new Map(); // key -> {program, uniforms, error}
      this.views = new Set();
      this.textures = {};
      this._makeNoise();
      this.start = performance.now();
      this.last = this.start;
      this.frameRate = 60;
      this.compileBudget = 1; // compilations max par frame pour éviter les saccades
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.programs.clear(); this.textures = {}; this.vs = this._compile(gl.VERTEX_SHADER, VERT).shader; this.vao = gl.createVertexArray(); this._makeNoise(); });
    }

    _compile(type, src) {
      const gl = this.gl, s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        return { error: log };
      }
      return { shader: s };
    }

    /** Compile un code Shadertoy. Retourne { ok, errors[] }. Mis en cache par clé. */
    compile(key, code, force) {
      if (!this.supported) return { ok: false, errors: [{ line: 0, message: 'WebGL2 non supporté' }] };
      if (!force && this.programs.has(key) && this.programs.get(key).code === code) return this.programs.get(key);
      const gl = this.gl;
      const old = this.programs.get(key);
      const fs = this._compile(gl.FRAGMENT_SHADER, HEADER + cleanCode(code) + FOOTER);
      if (fs.error) {
        const r = { ok: false, code, errors: parseErrors(fs.error) };
        this.programs.set(key, r);
        if (old && old.program) gl.deleteProgram(old.program);
        return r;
      }
      const p = gl.createProgram();
      gl.attachShader(p, this.vs);
      gl.attachShader(p, fs.shader);
      gl.linkProgram(p);
      gl.deleteShader(fs.shader);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        const r = { ok: false, code, errors: parseErrors(gl.getProgramInfoLog(p)) };
        gl.deleteProgram(p);
        this.programs.set(key, r);
        return r;
      }
      if (old && old.program) gl.deleteProgram(old.program);
      const u = n => gl.getUniformLocation(p, n);
      const r = {
        ok: true, code, errors: [], program: p,
        u: {
          res: u('iResolution'), time: u('iTime'), dt: u('iTimeDelta'), fr: u('iFrameRate'), frame: u('iFrame'),
          mouse: u('iMouse'), date: u('iDate'), sr: u('iSampleRate'), off: u('_stOffset'),
          chRes: u('iChannelResolution'), chTime: u('iChannelTime'),
          ch: [u('iChannel0'), u('iChannel1'), u('iChannel2'), u('iChannel3')]
        }
      };
      this.programs.set(key, r);
      return r;
    }

    dispose(key) {
      const p = this.programs.get(key);
      if (p && p.program) this.gl.deleteProgram(p.program);
      this.programs.delete(key);
    }

    _makeNoise() {
      const gl = this.gl, size = 256, data = new Uint8Array(size * size * 4);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 256) | 0;
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.textures.noise = { tex: t, w: size, h: size };
      const black = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, black);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      this.textures.black = { tex: black, w: 1, h: 1 };
    }

    /** Texture d'un canal : 'noise', '' (noir) ou une URL d'image. */
    texture(src) {
      if (!src || src === 'none') return this.textures.black;
      if (src === 'noise') return this.textures.noise;
      if (this.textures[src]) return this.textures[src].ready ? this.textures[src] : this.textures.black;
      const gl = this.gl, entry = { tex: gl.createTexture(), w: 1, h: 1, ready: false };
      this.textures[src] = entry;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, entry.tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        entry.w = img.naturalWidth; entry.h = img.naturalHeight; entry.ready = true;
      };
      img.onerror = () => { this.textures[src] = this.textures.noise; };
      img.src = src;
      return this.textures.black;
    }

    /**
     * Ajoute une vue : { el, key, code, channels:[], interactive:true, timeScale:1, visible:true }
     * Retourne l'objet vue (modifiable).
     */
    add(view) {
      const v = Object.assign({ channels: ['noise', 'noise', 'noise', 'noise'], interactive: true, timeScale: 1, frame: 0, time: 0, mouse: [0, 0, 0, 0], hover: false, down: false, enabled: true }, view);
      if (v.interactive && v.el) this._bindMouse(v);
      this.views.add(v);
      return v;
    }
    remove(v) { if (!v) return; this.views.delete(v); if (v._unbind) v._unbind(); }
    clear() { [...this.views].forEach(v => this.remove(v)); }

    _bindMouse(v) {
      const pos = e => {
        const r = v.el.getBoundingClientRect(), s = this._pxScale();
        return [(e.clientX - r.left) * s, (r.bottom - e.clientY) * s];
      };
      const move = e => { const [x, y] = pos(e); v.hover = true; v.mouse[0] = x; v.mouse[1] = y; if (!v.down) { v.mouse[2] = -Math.abs(v.mouse[2]); } };
      const down = e => { const [x, y] = pos(e); v.down = true; v.mouse = [x, y, x, y]; };
      const up = () => { v.down = false; v.mouse[2] = -Math.abs(v.mouse[2]); v.mouse[3] = -Math.abs(v.mouse[3]); };
      const leave = () => { v.hover = false; };
      // écoute sur window : la vue peut être sous du contenu (canvas en fond)
      const wmove = e => { const r = v.el.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) move(e); else if (v.hover) leave(); };
      const wdown = e => { const r = v.el.getBoundingClientRect(); if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) down(e); };
      window.addEventListener('pointermove', wmove, { passive: true });
      window.addEventListener('pointerdown', wdown, { passive: true });
      window.addEventListener('pointerup', up, { passive: true });
      v._unbind = () => {
        window.removeEventListener('pointermove', wmove);
        window.removeEventListener('pointerdown', wdown);
        window.removeEventListener('pointerup', up);
      };
    }

    _pxScale() { return Math.min(window.devicePixelRatio || 1, this.opts.maxDpr) * this.opts.scale; }

    resize() {
      const s = this._pxScale();
      const w = this.opts.fixed ? window.innerWidth : this.canvas.clientWidth;
      const h = this.opts.fixed ? window.innerHeight : this.canvas.clientHeight;
      const W = Math.max(1, Math.round(w * s)), H = Math.max(1, Math.round(h * s));
      if (this.canvas.width !== W || this.canvas.height !== H) {
        this.canvas.width = W; this.canvas.height = H;
        if (this.opts.fixed) { this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px'; }
      }
      return s;
    }

    /** Pré-compile progressivement ; renvoie la progression 0..1 */
    warmup() {
      let done = 0, total = 0;
      for (const v of this.views) {
        if (!v.code) continue;
        total++;
        const p = this.programs.get(v.key);
        if (p && p.code === v.code) done++;
        else if (this.compileBudget > 0) { this.compile(v.key, v.code); done++; return total ? done / total : 1; }
      }
      return total ? done / total : 1;
    }

    render(now = performance.now()) {
      if (!this.supported || this.lost) return;
      const gl = this.gl;
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (dt > 0) this.frameRate = this.frameRate * 0.95 + (1 / dt) * 0.05;
      const s = this.resize();
      const cw = this.canvas.width, ch = this.canvas.height;
      const cr = this.opts.fixed ? { left: 0, top: 0, bottom: window.innerHeight, right: window.innerWidth } : this.canvas.getBoundingClientRect();

      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, cw, ch);
      gl.clearColor(...this.opts.clearColor);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.SCISSOR_TEST);
      gl.bindVertexArray(this.vao);

      const d = new Date();
      const date = [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000];
      let budget = this.compileBudget;

      for (const v of this.views) {
        if (!v.enabled || !v.code || !v.el) continue;
        const r = v.el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (r.bottom < cr.top || r.top > cr.bottom || r.right < cr.left || r.left > cr.right) { v.onscreen = false; continue; }
        v.onscreen = true;

        let prog = this.programs.get(v.key);
        if (!prog || prog.code !== v.code) {
          if (budget <= 0) continue;
          budget--;
          prog = this.compile(v.key, v.code);
          if (v.onCompile) v.onCompile(prog);
        }
        if (!prog.ok) continue;

        const x = Math.round((r.left - cr.left) * s);
        const y = Math.round((cr.bottom - r.bottom) * s);
        const w = Math.round(r.width * s), h = Math.round(r.height * s);
        // zone visible (scissor) bornée au canvas
        let sx = Math.max(0, x), sy = Math.max(0, y);
        let sw = Math.min(cw, x + w) - sx, sh = Math.min(ch, y + h) - sy;
        if (v.clip) { // découpe par un élément parent (overflow hidden / parallax)
          const c = v.clip.getBoundingClientRect();
          const cx = Math.round((c.left - cr.left) * s), cy = Math.round((cr.bottom - c.bottom) * s);
          const cx2 = Math.min(sx + sw, cx + Math.round(c.width * s)), cy2 = Math.min(sy + sh, cy + Math.round(c.height * s));
          sx = Math.max(sx, cx); sy = Math.max(sy, cy); sw = cx2 - sx; sh = cy2 - sy;
        }
        if (sw <= 0 || sh <= 0) continue;

        gl.viewport(x, y, w, h);
        gl.scissor(sx, sy, sw, sh);
        gl.useProgram(prog.program);

        if (!v.paused) v.time += dt * v.timeScale;
        const U = prog.u;
        gl.uniform3f(U.res, w, h, 1);
        gl.uniform1f(U.time, v.time + (v.timeOffset || 0));
        gl.uniform1f(U.dt, dt);
        gl.uniform1f(U.fr, this.frameRate);
        gl.uniform1i(U.frame, v.frame++);
        // iMouse : si non cliqué, suit le survol (plus vivant sur un portfolio)
        gl.uniform4f(U.mouse, v.mouse[0], v.mouse[1], v.mouse[2], v.mouse[3]);
        gl.uniform4f(U.date, date[0], date[1], date[2], date[3]);
        gl.uniform1f(U.sr, 44100);
        gl.uniform2f(U.off, x, y);
        const chRes = [];
        for (let i = 0; i < 4; i++) {
          const t = this.texture(v.channels[i]);
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, t.tex);
          gl.uniform1i(U.ch[i], i);
          chRes.push(t.w, t.h, 1);
        }
        gl.uniform3fv(U.chRes, chRes);
        gl.uniform1fv(U.chTime, [v.time, v.time, v.time, v.time]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }

    /** Capture d'une vue en dataURL (vignette) */
    snapshot(type = 'image/jpeg', q = 0.85) { return this.canvas.toDataURL(type, q); }
  }

  ShaderStage.HEADER_LINES = HEADER_LINES;
  global.ShaderStage = ShaderStage;
})(window);
