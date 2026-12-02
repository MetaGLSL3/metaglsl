// @ts-check
'use strict';

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BUFFERS = ['A', 'B', 'C', 'D'];
const MAX_CODE = 200_000;

/**
 * @param {unknown} v
 * @returns {v is Record<string, any>}
 */
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Validates one channel description: a string ('noise', 'bufA', URL…) or
 * an object { src, filter, wrap, vflip }.
 * @param {unknown} c
 * @param {string} where
 * @param {string[]} errors
 */
function checkChannel(c, where, errors) {
  if (typeof c === 'string') { if (c.length > 2000) errors.push(`${where}: source too long`); return; }
  if (!isObj(c)) { errors.push(`${where}: invalid channel`); return; }
  if (typeof c.src !== 'string' || c.src.length > 2000) errors.push(`${where}: "src" must be a string`);
  if (c.filter != null && !['nearest', 'linear', 'mipmap'].includes(c.filter)) errors.push(`${where}: unknown filter "${c.filter}"`);
  if (c.wrap != null && !['clamp', 'repeat'].includes(c.wrap)) errors.push(`${where}: unknown wrap "${c.wrap}"`);
  if (c.vflip != null && typeof c.vflip !== 'boolean') errors.push(`${where}: "vflip" must be true/false`);
}

/**
 * @param {unknown} list
 * @param {string} where
 * @param {string[]} errors
 */
function checkChannels(list, where, errors) {
  if (list == null) return;
  if (!Array.isArray(list) || list.length > 4) { errors.push(`${where}: channels must be a list of 4 at most`); return; }
  list.forEach((c, k) => checkChannel(c, `${where} iChannel${k}`, errors));
}

/**
 * @param {unknown} v
 * @param {number} max
 */
const str = (v, max) => v == null || (typeof v === 'string' && v.length <= max);

/**
 * Validates the whole site document. Returns a list of human-readable errors
 * (empty = valid).
 * @param {unknown} data
 * @returns {string[]}
 */
function validateSite(data) {
  /** @type {string[]} */
  const errors = [];
  if (!isObj(data)) return ['The document must be a JSON object'];
  if (!isObj(data.settings)) errors.push('"settings" is missing');
  if (!Array.isArray(data.shaders)) { errors.push('"shaders" must be a list'); return errors; }
  if (data.shaders.length > 500) errors.push('Too many shaders (500 max)');

  if (isObj(data.settings)) {
    for (const [k, v] of Object.entries(data.settings)) {
      if (typeof v === 'string' && v.length > 10_000) errors.push(`Setting "${k}" is too long`);
    }
    const S = data.settings;
    if (S.socials != null && (!Array.isArray(S.socials) || S.socials.some(x => !isObj(x) || !str(x.label, 60) || !str(x.url, 500))))
      errors.push('"socials" must be a list of { label, url }');
    if (S.aboutSkills != null && (!Array.isArray(S.aboutSkills) || S.aboutSkills.some(x => typeof x !== 'string')))
      errors.push('"aboutSkills" must be a list of texts');
    if (S.accent != null && !/^#[0-9a-fA-F]{3,8}$/.test(S.accent)) errors.push('"accent" must be a hex colour (#d4ff3a)');
    if (S.quality != null && !(typeof S.quality === 'number' && S.quality >= 0.25 && S.quality <= 1)) errors.push('"quality" must be between 0.25 and 1');
  }

  const ids = new Set(), slugs = new Set();
  data.shaders.forEach((s, i) => {
    const w = `Shader #${i + 1}${isObj(s) && s.title ? ` (${s.title})` : ''}`;
    if (!isObj(s)) { errors.push(`${w}: invalid entry`); return; }
    if (typeof s.id !== 'string' || !ID_RE.test(s.id)) errors.push(`${w}: missing or invalid "id"`);
    else if (ids.has(s.id)) errors.push(`${w}: duplicate id "${s.id}"`);
    else ids.add(s.id);
    if (typeof s.slug !== 'string' || !SLUG_RE.test(s.slug) || s.slug.length > 80) errors.push(`${w}: invalid slug "${s.slug}"`);
    else if (slugs.has(s.slug)) errors.push(`${w}: slug "${s.slug}" is already used`);
    else slugs.add(s.slug);
    if (typeof s.title !== 'string' || !s.title.trim() || s.title.length > 120) errors.push(`${w}: title required (120 characters max)`);
    if (!str(s.subtitle, 300)) errors.push(`${w}: subtitle too long (300 max)`);
    if (!str(s.description, 8000)) errors.push(`${w}: description too long (8000 max)`);
    if (!str(s.author, 120)) errors.push(`${w}: author too long`);
    if (!str(s.shadertoyUrl, 500)) errors.push(`${w}: Shadertoy link too long`);
    if (!str(s.series, 120)) errors.push(`${w}: series name too long`);
    if (s.tags != null && (!Array.isArray(s.tags) || s.tags.length > 16 || s.tags.some(t => typeof t !== 'string' || t.length > 40)))
      errors.push(`${w}: tags must be a list of short texts (16 max)`);
    if (s.year != null && s.year !== '' && !(Number.isInteger(s.year) && s.year > 1900 && s.year < 3000)) errors.push(`${w}: invalid year`);
    if (typeof s.code !== 'string' || !s.code.trim()) errors.push(`${w}: the Image code is empty`);
    else if (s.code.length > MAX_CODE) errors.push(`${w}: Image code too long`);
    if (!str(s.common, MAX_CODE)) errors.push(`${w}: Common code too long`);
    if (!str(s.sound, MAX_CODE)) errors.push(`${w}: Sound code too long`);
    checkChannels(s.channels, w + ' Image', errors);
    if (s.buffers != null) {
      if (!Array.isArray(s.buffers) || s.buffers.length > 4) errors.push(`${w}: "buffers" must contain 4 buffers at most`);
      else {
        const names = new Set();
        s.buffers.forEach(b => {
          if (!isObj(b) || !BUFFERS.includes(b.name)) { errors.push(`${w}: buffer name must be A, B, C or D`); return; }
          if (names.has(b.name)) errors.push(`${w}: buffer ${b.name} appears twice`);
          names.add(b.name);
          if (typeof b.code !== 'string' || b.code.length > MAX_CODE) errors.push(`${w}: Buffer ${b.name} code invalid`);
          checkChannels(b.channels, `${w} Buffer ${b.name}`, errors);
        });
      }
    }
    if (s.params != null && (!isObj(s.params) || Object.values(s.params).some(v => !(typeof v === 'number' || (Array.isArray(v) && v.every(x => typeof x === 'number'))))))
      errors.push(`${w}: "params" must map names to numbers`);
    if (s.process != null && (!Array.isArray(s.process) || s.process.length > 30 || s.process.some(p => !isObj(p) || !str(p.title, 200) || !str(p.text, 4000) || !str(p.code, MAX_CODE))))
      errors.push(`${w}: invalid process steps`);
  });
  return errors;
}

module.exports = { validateSite, ID_RE, SLUG_RE };
