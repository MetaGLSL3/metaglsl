// @ts-check
'use strict';
const fs = require('fs');
const path = require('path');

/**
 * URL-safe slug ("Liquid Chrome!" → "liquid-chrome").
 * @param {unknown} s
 * @returns {string}
 */
function slugify(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'shader';
}

/**
 * Atomic JSON write: temporary file + fsync + rename. A power cut leaves
 * either the old file or the new one, never a truncated one.
 * @param {string} file
 * @param {unknown} data
 * @param {number} [indent]
 */
function writeJSONAtomic(file, data, indent = 2) {
  writeFileAtomic(file, JSON.stringify(data, null, indent));
}

/**
 * @param {string} file
 * @param {string | Buffer} content
 */
function writeFileAtomic(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, typeof content === 'string' ? Buffer.from(content, 'utf8') : content);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  try { fs.renameSync(tmp, file); }
  catch (e) {
    // Windows: rename can fail if the destination is briefly locked (antivirus) → retry once
    try { fs.copyFileSync(tmp, file); fs.unlinkSync(tmp); } catch { try { fs.unlinkSync(tmp); } catch { } throw e; }
  }
}

/**
 * @template T
 * @param {string} file
 * @param {T} fallback
 * @returns {T}
 */
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

/**
 * Splits the full admin data into the public part (published shaders only)
 * and the private drafts, which keep their position in the list.
 * @param {{settings:object, shaders:any[], [k:string]:any}} data
 */
function splitDrafts(data) {
  const pub = [], drafts = [];
  (data.shaders || []).forEach((s, i) => {
    if (s && s.published === false) drafts.push({ ...s, _pos: i });
    else pub.push(s);
  });
  return { site: { ...data, shaders: pub }, drafts: { shaders: drafts } };
}

/**
 * Inverse of splitDrafts: re-inserts drafts at their saved position.
 * @param {{shaders:any[], [k:string]:any}} site
 * @param {{shaders:any[]}} drafts
 */
function mergeDrafts(site, drafts) {
  const list = [...(site.shaders || [])];
  const d = [...((drafts && drafts.shaders) || [])].sort((a, b) => (a._pos ?? 1e9) - (b._pos ?? 1e9));
  for (const s of d) {
    const { _pos, ...rest } = s;
    const at = Math.min(typeof _pos === 'number' ? _pos : list.length, list.length);
    list.splice(at, 0, rest);
  }
  return { ...site, shaders: list };
}

/**
 * Line diff (LCS) used by the shader history.
 * @param {string} a
 * @param {string} b
 * @returns {{t:' '|'+'|'-', s:string}[]}
 */
function diffLines(a, b) {
  const A = String(a).split('\n'), B = String(b).split('\n');
  const n = A.length, m = B.length;
  if (n * m > 4e6) return [...A.map(s => ({ t: /** @type {'-'} */('-'), s })), ...B.map(s => ({ t: /** @type {'+'} */('+'), s }))];
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  /** @type {{t:' '|'+'|'-', s:string}[]} */
  const out = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ t: ' ', s: A[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: '-', s: A[i++] });
    else out.push({ t: '+', s: B[j++] });
  }
  while (i < n) out.push({ t: '-', s: A[i++] });
  while (j < m) out.push({ t: '+', s: B[j++] });
  return out;
}

module.exports = { slugify, writeJSONAtomic, writeFileAtomic, readJSON, splitDrafts, mergeDrafts, diffLines };
