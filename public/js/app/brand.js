// Brand tokens for JavaScript (11.1, 11.3): the colours of tokens.css (hex or OKLCH)
// as linear-free RGB triplets for the 3D scenes and the interface shaders, and the
// palette of each artwork.
import { state } from './core.js';

const cv = document.createElement('canvas');
cv.width = cv.height = 1;
const cx = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d', { willReadFrequently: true }));

/** Any CSS colour (hex, rgb, oklch…) → [r, g, b] 0..1, through the 2D canvas. */
export function rgbOf(css) {
  cx.clearRect(0, 0, 1, 1);
  cx.fillStyle = '#000';
  cx.fillStyle = css;
  cx.fillRect(0, 0, 1, 1);
  const d = cx.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}
export const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const NAMES = ['ink', 'nacre', 'ember', 'amber', 'infrared', 'pearl', 'marble', 'glacier'];
let cache = null;
/** Brand colours, read once from the tokens. */
export function brand() {
  if (!cache) cache = Object.fromEntries(NAMES.map(n => [n, rgbOf(token('--' + n) || '#888')]));
  return cache;
}

/**
 * Palette of an artwork (11.3): the hues extracted from its thumbnail by the admin,
 * then its accent, completed with the brand colours. Always 5 entries.
 * @param {any} s @returns {number[][]}
 */
export function paletteOf(s) {
  const b = brand();
  const list = [...(Array.isArray(s && s.palette) ? s.palette : []), ...(s && s.accent ? [s.accent] : [])].map(rgbOf);
  for (const k of ['ember', 'amber', 'infrared', 'marble', 'glacier']) if (list.length < 5) list.push(b[k]);
  return list.slice(0, 5);
}
export const hexOf = c => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');

/** Sets --p0..--p4 on the page for an artwork; returns the restore function. */
export function applyPalette(s) {
  const html = document.documentElement;
  if (!s || !Array.isArray(s.palette) || !s.palette.length) return () => { };
  const pal = paletteOf(s);
  pal.forEach((c, k) => html.style.setProperty('--p' + k, hexOf(c)));
  return () => pal.forEach((_, k) => html.style.removeProperty('--p' + k));
}
/** Display font chosen in the admin (11.12). */
export const displayFont = () => (state.settings && state.settings.displayFont) || 'fraunces';
