// @ts-check
/* ==========================================================================
   Colour helpers (8.6), shared by the admin (accent of a shader, computed
   from its thumbnail), build.js (contrast check) and the site.
   ========================================================================== */
(function (global) {
  'use strict';
  /** @param {string} hex @returns {number[]} rgb 0..1 */
  function rgb(hex) {
    let h = String(hex || '').replace('#', '');
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (!/^[0-9a-f]{6}/i.test(h)) return [0, 0, 0];
    return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  }
  /** @param {number[]} c */
  const toHex = c => '#' + c.map(v => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
  /** WCAG relative luminance */
  const lum = c => { const l = c.map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  /** WCAG contrast ratio of two hex colours */
  function contrast(a, b) { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  /** @param {number[]} c @returns {number[]} */
  function toHsl([r, g, b]) {
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  }
  /** @param {number[]} c @returns {number[]} */
  function fromHsl([h, s, l]) {
    if (!s) return [l, l, l];
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
  }
  /**
   * Lightens a colour (same hue) until it reaches the contrast ratio on the background.
   * @param {string} hex @param {string} [bg] @param {number} [min] WCAG AA = 4.5
   */
  function ensureContrast(hex, bg = '#0b0b0c', min = 4.5) {
    let [h, s, l] = toHsl(rgb(hex));
    let out = toHex(fromHsl([h, s, l]));
    for (let i = 0; i < 60 && contrast(out, bg) < min; i++) { l = Math.min(1, l + 0.02); out = toHex(fromHsl([h, s, l])); }
    return out;
  }
  /**
   * Dominant vivid colour of an image (RGBA bytes): the most present hue,
   * weighted by saturation and brightness. null when the image is grey.
   * @param {Uint8ClampedArray|Uint8Array} data @param {number} [step] pixel stride
   */
  function dominant(data, step = 4) {
    const bins = new Float64Array(36), acc = Array.from({ length: 36 }, () => [0, 0, 0]);
    for (let i = 0; i < data.length; i += 4 * step) {
      const c = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      const max = Math.max(...c), min = Math.min(...c), sat = max ? (max - min) / max : 0;
      if (sat < 0.25 || max < 0.2) continue;
      const [h] = toHsl(c), k = Math.min(35, Math.floor(h * 36)), w = sat * max * max;
      bins[k] += w; acc[k][0] += c[0] * w; acc[k][1] += c[1] * w; acc[k][2] += c[2] * w;
    }
    let best = -1, bw = 0;
    for (let k = 0; k < 36; k++) { const w = bins[k] + 0.5 * (bins[(k + 35) % 36] + bins[(k + 1) % 36]); if (w > bw) { bw = w; best = k; } }
    if (best < 0 || bins[best] === 0) return null;
    const c = acc[best].map(v => v / bins[best]);
    // keep the hue, make it a usable accent: saturated, bright
    const [h, s] = toHsl(c);
    return toHex(fromHsl([h, Math.max(0.65, s), 0.6]));
  }
  /**
   * Palette of a thumbnail (11.3): up to `n` distinct hues, the strongest first.
   * Hue histogram (36 bins) of the saturated, visible pixels; peaks at least 40°
   * apart; each colour keeps its own mean lightness (clamped to stay visible on
   * the dark background). A grey picture gives its mean tint.
   * @param {Uint8ClampedArray|number[]} data RGBA pixels
   * @param {number} [n] @param {number} [step]
   * @returns {string[]} hex colours
   */
  function palette(data, n = 5, step = 4) {
    const bins = new Float64Array(36), acc = Array.from({ length: 36 }, () => [0, 0, 0]);
    let grey = [0, 0, 0], gw = 0;
    for (let i = 0; i < data.length; i += 4 * step) {
      const c = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
      const max = Math.max(...c), min = Math.min(...c), sat = max ? (max - min) / max : 0;
      if (max < 0.12) continue;
      if (sat < 0.18) { grey = grey.map((g, k) => g + c[k] * max); gw += max; continue; }
      const [h] = toHsl(c), k = Math.min(35, Math.floor(h * 36)), w = sat * max * max;
      bins[k] += w; acc[k][0] += c[0] * w; acc[k][1] += c[1] * w; acc[k][2] += c[2] * w;
    }
    const smooth = k => bins[k] + 0.5 * (bins[(k + 35) % 36] + bins[(k + 1) % 36]);
    const order = [...Array(36).keys()].filter(k => bins[k] > 0).sort((a, b) => smooth(b) - smooth(a));
    const picked = [];
    for (const k of order) {
      if (picked.length >= n) break;
      if (picked.some(p => Math.min(Math.abs(p - k), 36 - Math.abs(p - k)) < 4)) continue;
      picked.push(k);
    }
    const out = picked.map(k => {
      const [h, s, l] = toHsl(acc[k].map(v => v / bins[k]));
      return toHex(fromHsl([h, Math.max(0.45, s), Math.min(0.78, Math.max(0.42, l))]));
    });
    if (!out.length && gw) { const [h, s, l] = toHsl(grey.map(v => v / gw)); out.push(toHex(fromHsl([h, s, Math.min(0.85, Math.max(0.55, l))]))); }
    return out;
  }
  const api = { rgb, toHex, contrast, ensureContrast, dominant, palette };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else /** @type {any} */ (global).MetaColor = api;
})(typeof window !== 'undefined' ? window : globalThis);
