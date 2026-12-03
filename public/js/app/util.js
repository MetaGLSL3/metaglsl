// Shared helpers of the public site
export const $ = (s, c = document) => c.querySelector(s);
export const $$ = (s, c = document) => [...c.querySelectorAll(s)];
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const pad = n => String(n).padStart(2, '0');
export const isTouch = matchMedia('(hover: none), (pointer: coarse)').matches;
export const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = reducedQuery.matches;

// Publication sub-folder (GitHub Pages: /repo-name), injected by build.js
export const SITE = window.METAGLSL || {};
export const BASE = (SITE.base || '').replace(/\/+$/, '');
export const asset = p => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//')) ? BASE + p : p;
export const stripBase = p => (BASE && (p === BASE || p.startsWith(BASE + '/'))) ? (p.slice(BASE.length) || '/') : p;
export const url = p => BASE + p;
export const href = p => { const [path, hash] = p.split('#'); return esc(url(path || '/') + (hash ? '#' + hash : '')); };
export const tr = v => (v && typeof v === 'object' && !Array.isArray(v)) ? (v.en || '') : v;

export const T = {
  locale: 'en-GB', home: 'Home', work: 'Work', about: 'About', contact: 'Contact', explore: 'Explore', process: 'Process', demo: 'Demo',
  preloader: 'Compiling shaders', serverDown: 'Server not found — run “node server.js”',
  view: 'View', open: 'Open', next: 'Next', scroll: 'Scroll', liveShaders: 'Live shaders',
  manifesto: '(01) — Manifesto', selection: '(02) — Selection', selectedTitle: 'Selected *work*',
  allShaders: 'All shaders', index: '(03) — Index', collectionTitle: 'The whole *collection*',
  navigation: 'Navigation', social: 'Social',
  pieces: n => `${n} real-time pieces`, top: 'Back to top ↑',
  workIntro: 'Every thumbnail is the shader itself, computed live. Hover them, open them, play with the mouse.',
  all: 'All', pause: 'Pause (Space)', play: 'Play (Space)', restart: 'Restart (R)', full: 'Fullscreen (F)', immerse: 'Immerse',
  hint: 'Esc to exit · Space to pause · ← → to navigate',
  year: 'Year', techniques: 'Techniques', author: 'Author', source: 'Source', lines: n => `${n} lines of GLSL`,
  original: 'View original ↗', interaction: 'Interaction', interactionText: 'Mouse: move / click on the image',
  copy: 'Copy code', copied: 'Copied ✓', showAll: 'Show all code', nextProject: 'Next project',
  approach: '(Approach)', skills: '(Expertise)', notFound: 'This shader doesn’t exist (yet).', backHome: 'Back to home',
  search: 'Search shaders…', sort: 'Sort', sortCurated: 'Curated', sortNew: 'Newest', sortOld: 'Oldest', sortAZ: 'A–Z', sortTech: 'Technique',
  series: 'Series', noResult: 'No shader matches.', share: 'Share', png: 'PNG', record: 'Video', gif: 'GIF', lab: 'Lab',
  linkCopied: 'Link copied ✓', rendering: 'Rendering…', tweak: 'Tweak', reset: 'Reset', sound: 'Sound', camera: 'Camera', mic: 'Microphone',
  labTitle: 'Laboratory', labHint: 'Edit the code — changes stay in your browser.', labOk: 'Compiled', labRevert: 'Revert',
  noWebgl: 'Your browser cannot run WebGL — still images are shown instead.', skip: 'Skip to content',
  sfxOn: 'Sound effects: on', sfxOff: 'Sound effects: off', exploreHint: 'Drag · scroll · ← → · Enter to open',
  demoHint: 'Space pause · ← → · Esc exit', music: 'Music', keyboardShader: 'This shader reads the keyboard — page shortcuts are off.',
  likes: 'Like', views: 'views',
  stillImage: 'Still image', failCompile: 'This shader does not compile on this device — still image shown.', failDevice: 'This device cannot render this shader correctly — still image shown.',
  prev: 'Previous', nextShader: 'Next shader', prevShader: 'Previous shader', swipeHint: 'Swipe to change shader',
  copyShadertoy: 'Copy for Shadertoy', copiedShadertoy: 'Copied — paste into Shadertoy ✓', png4k: 'PNG 4K', videoHq: 'Video (HQ)', motionBlur: 'Motion blur',
  results: n => n === 1 ? '1 shader shown' : n + ' shaders shown', close: 'Close', passes: 'Passes',
  tunnelIndex: 'The collection, in the tunnel', tunnelHint: 'Scroll to descend · ← → · Enter to open',
  layout: 'Layout', layoutGrid: 'Grid', layoutSpiral: 'Spiral', layoutTunnel: 'Tunnel', catalogue: 'Catalogue', timeline: 'Timeline'
};

export const ICON = {
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20 12H4M10 6l-6 6 6 6"/></svg>',
  full: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>',
  restart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v5h5"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.9 7.6-4.6M8.2 13.1l7.6 4.6"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="7" width="13" height="10" rx="2"/><path d="m16 11 5-3v8l-5-3"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 16-5-5-9 9"/></svg>',
  rec: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="6"/></svg>',
  code: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m8 7-5 5 5 5M16 7l5 5-5 5M14 4l-4 16"/></svg>',
  sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 20s-7-4.5-9-9a4.8 4.8 0 0 1 9-3 4.8 4.8 0 0 1 9 3c-2 4.5-9 9-9 9z"/></svg>'
};

// ---------------------------------------------------------------- text helpers
export function splitText(str) {
  let i = 0;
  return String(str || '').split('\n').map(line => {
    const parts = line.split(/(\*[^*]+\*)/g).filter(Boolean);
    const inner = parts.map(part => {
      const serif = part.length > 2 && part.startsWith('*') && part.endsWith('*');
      const txt = serif ? part.slice(1, -1) : part;
      const w = txt.split(/(\s+)/).map(w => {
        if (!w) return '';
        if (/^\s+$/.test(w)) return ' ';
        return '<span class="split-word" style="display:inline-block;white-space:nowrap">' +
          [...w].map(c => `<span class="split-char" style="--i:${i++}" aria-hidden="true">${esc(c)}</span>`).join('') + '</span>';
      }).join('');
      return serif ? `<span class="serif">${w}</span>` : w;
    }).join('');
    return `<span class="split-line">${inner || '&nbsp;'}</span>`;
  }).join('') + `<span class="sr-only">${esc(String(str || '').replace(/\*/g, '').replace(/\n/g, ' '))}</span>`;
}
export const plain = s => esc(String(s || '').replace(/\*/g, ''));
export const rich = s => esc(s).replace(/\*([^*]+)\*/g, '<span class="serif">$1</span>').replace(/\n/g, '<br>');
export const words = s => String(s || '').split(/\s+/).filter(Boolean).map(w => `<span class="w">${esc(w)}</span>`).join(' ');

// GLSL highlighting
const GLSL_K = /^(void|in|out|inout|uniform|const|return|for|while|do|if|else|break|continue|discard|struct|true|false|precision|highp|mediump|lowp|switch|case|default)$/;
const GLSL_T = /^(float|int|uint|bool|[biu]?vec[234]|mat[234](x[234])?|sampler[23]D|samplerCube)$/;
const GLSL_F = /^(sin|cos|tan|asin|acos|atan|pow|exp|exp2|log|log2|sqrt|inversesqrt|abs|sign|floor|ceil|fract|mod|min|max|clamp|mix|step|smoothstep|length|distance|dot|cross|normalize|reflect|refract|texture|texture2D|textureLod|texelFetch|dFdx|dFdy|fwidth|round|trunc|transpose|inverse|mainImage|mainSound)$/;
const GLSL_U = /^(iTime|iResolution|iMouse|iFrame|iTimeDelta|iFrameRate|iDate|iChannel[0-3]|iChannelResolution|iChannelTime|iSampleRate|fragCoord|fragColor)$/;
export function highlight(code) {
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|(#\w+)|(\b\d+\.?\d*(?:[eE][+-]?\d+)?\b|\.\d+\b)|\b([A-Za-z_]\w*)\b/g;
  let out = '', last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    const t = m[0];
    let cls = '';
    if (m[1]) cls = 'c'; else if (m[2]) cls = 'p'; else if (m[3]) cls = 'n';
    else if (GLSL_U.test(t)) cls = 'u'; else if (GLSL_T.test(t)) cls = 't'; else if (GLSL_K.test(t)) cls = 'k'; else if (GLSL_F.test(t)) cls = 'f';
    out += cls ? (cls === 'c' ? t.split('\n').map(x => `<span class="tk-c">${esc(x)}</span>`).join('\n') : `<span class="tk-${cls}">${esc(t)}</span>`) : esc(t);
    last = re.lastIndex;
  }
  out += esc(code.slice(last));
  return out.split('\n').map(l => `<span class="ln">${l || ' '}</span>`).join('');
}

export function download(blobOrUrl, name) {
  const a = document.createElement('a');
  a.href = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  if (typeof blobOrUrl !== 'string') setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

let toastT;
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast mono'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 2400);
}

// ---------------------------------------------------------------- catalogue (11.13)
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/**
 * Catalogue number of a work, read from titles such as "1130 A" or "1127 A (UFO)":
 * month, day and the letter of the day. null when the title has no such code.
 * @param {{title?:string, year?:number|string}} s
 */
export function catalog(s) {
  const m = String((s && s.title) || '').match(/^(\d{2})(\d{2})\s*([A-Z])(\d?)\b/);
  if (!m) return null;
  const month = +m[1], day = +m[2];
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const rest = String(s.title).slice(m[0].length).replace(/[()]/g, ' ').replace(/^[\s—–-]+/, '').replace(/\s+/g, ' ').trim();
  return { code: `${m[1]}${m[2]} ${m[3]}${m[4]}`, month, day, letter: m[3] + m[4], label: `${MONTHS[month - 1]} ${day}`, rest, year: s.year || '' };
}
/** Cartouche of a work: its catalogue code (month·day + letter), or its number in the collection. */
export function cartouche(s, i) {
  const c = catalog(s);
  if (c) return `<span class="cat" aria-label="Catalogue ${esc(c.code)}, ${esc(c.label)}${c.year ? ' ' + esc(c.year) : ''}"><b>${pad(c.month)}<i>·</i>${pad(c.day)}</b><em>${esc(c.letter)}</em>${c.year ? `<small>${esc(c.year)}</small>` : ''}</span>`;
  return `<span class="cat cat--num" aria-label="Number ${i + 1}"><b>N°${pad(i + 1)}</b>${s.year ? `<small>${esc(s.year)}</small>` : ''}</span>`;
}
/** Title without its catalogue code when it has a name too: "1127 A (UFO)" → "UFO". */
export const shortTitle = s => { const c = catalog(s); return c && c.rest ? c.rest : String((s && s.title) || ''); };
