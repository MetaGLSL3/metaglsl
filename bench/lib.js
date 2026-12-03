// Fidelity bench (10.4): helpers without a browser (Shadertoy API with cache, list,
// scoring, report). The rendering is in run.js.
'use strict';
const fs = require('fs');
const path = require('path');

const API = 'https://www.shadertoy.com/api/v1';
const UA = { 'User-Agent': 'shader-portfolio-bench' };

/** GET a JSON document of the Shadertoy API. */
async function getJSON(url, fetchImpl = fetch) {
  const r = await fetchImpl(url, { headers: UA });
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  return r.json();
}

/**
 * One shader of the API, kept in the cache folder so that later runs need neither
 * the network nor the key.
 * @param {string} id
 * @param {{api?:string, key?:string, cache?:string, fetchImpl?:any}} [o]
 * @returns {Promise<{json?:any, error?:string}>}
 */
async function loadShader(id, { api = API, key = '', cache = '', fetchImpl = fetch } = {}) {
  const file = cache && path.join(cache, id + '.json');
  if (file && fs.existsSync(file)) return { json: JSON.parse(fs.readFileSync(file, 'utf8')) };
  if (!key) return { error: 'pas de clé API (SHADERTOY_KEY) et pas en cache' };
  try {
    const j = await getJSON(`${api}/shaders/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`, fetchImpl);
    if (!j || !j.Shader) return { error: (j && j.Error) || 'réponse sans shader (non public via l\'API ?)' };
    if (file) { fs.mkdirSync(cache, { recursive: true }); fs.writeFileSync(file, JSON.stringify(j)); }
    return { json: j };
  } catch (e) { return { error: String(e.message || e) }; }
}

/**
 * Builds a list from the API: the most popular shaders, plus the most popular
 * multipass ones, without duplicates.
 * @returns {Promise<string[]>}
 */
async function pickList({ api = API, key, n = 50, multipass = 15, fetchImpl = fetch }) {
  if (!key) throw new Error('SHADERTOY_KEY est nécessaire pour choisir la liste');
  const q = async (extra, num) => (await getJSON(`${api}/shaders/query/?sort=popular&num=${num}${extra}&key=${encodeURIComponent(key)}`, fetchImpl)).Results || [];
  const multi = await q('&filter=multipass', multipass);
  const pop = await q('', n * 2);
  return [...new Set([...multi, ...pop])].slice(0, n);
}

/** Difference between two RGBA images of the same size: mean error (0-255) and share of pixels off by more than 24. */
function diff(a, b) {
  if (a.length !== b.length) return { mae: 255, off: 1 };
  let sum = 0, off = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    sum += (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    if (d > 24) off++;
  }
  const n = a.length / 4;
  return { mae: sum / n, off: off / n };
}

/** Thresholds of a match with the reference. */
const TOL = { mae: 6, off: 0.03 };

/**
 * Status of one shader from its render:
 * ok, regression (differs from its reference), compile, blank, error, missing (not available).
 */
function classify(r) {
  if (r.missing) return 'missing';
  if (r.error) return 'error';
  if (r.compileErrors && r.compileErrors.length) return 'compile';
  if (r.uniform && !(r.ref && r.ref.uniform)) return 'blank';
  if (r.cmp && (r.cmp.mae > TOL.mae || r.cmp.off > TOL.off)) return 'regression';
  return 'ok';
}

/** Score: shaders that display correctly among those that could be fetched. */
function summarize(results) {
  const by = {};
  for (const r of results) (by[r.status] = by[r.status] || []).push(r.id);
  const considered = results.filter(r => r.status !== 'missing').length;
  const ok = (by.ok || []).length;
  return {
    total: results.length, considered, ok,
    score: considered ? ok / considered : 0,
    multipass: (() => { const m = results.filter(r => r.multipass && r.status !== 'missing'); return { considered: m.length, ok: m.filter(r => r.status === 'ok').length }; })(),
    by
  };
}

const LABEL = { ok: 'conforme', regression: 'différent de la référence', compile: 'erreur de compilation', blank: 'image vide', error: 'échec du rendu', missing: 'indisponible' };

/** Report in Markdown. */
function markdown(sum, results, { target = 0.95 } = {}) {
  const pct = x => (x * 100).toFixed(1) + ' %';
  const lines = [
    '# Banc de fidélité Shadertoy',
    '',
    `**${pct(sum.score)}** des shaders s'affichent correctement (${sum.ok} / ${sum.considered}) — objectif ${pct(target)} : ${sum.score >= target ? '✅ atteint' : '❌ non atteint'}.`,
    `Multipasses : ${sum.multipass.ok} / ${sum.multipass.considered}.`,
    sum.total > sum.considered ? `${sum.total - sum.considered} shader(s) indisponible(s) via l'API, non comptés.` : '',
    '',
    '| Shader | Passes | Statut | Écart | Détail |',
    '|---|---|---|---|---|'
  ];
  for (const r of results) {
    const det = r.missing || r.error || (r.compileErrors || []).slice(0, 2).map(e => `${e.pass || ''} l.${e.line} ${e.message}`).join(' ; ') || (r.warnings || []).join(' ; ');
    lines.push(`| [${(r.title || r.id).replace(/\|/g, '/')}](https://www.shadertoy.com/view/${r.id}) | ${r.passes || ''} | ${r.status === 'ok' ? '✅' : '❌'} ${LABEL[r.status]} | ${r.cmp ? r.cmp.mae.toFixed(1) + ' / ' + (r.cmp.off * 100).toFixed(1) + ' %' : r.ref === null ? 'sans référence' : ''} | ${String(det || '').replace(/\|/g, '/').replace(/\n/g, ' ').slice(0, 160)} |`);
  }
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n') + '\n';
}

module.exports = { API, loadShader, pickList, diff, classify, summarize, markdown, TOL };
