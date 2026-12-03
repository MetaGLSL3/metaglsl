// @ts-check
// Dependency-free server:  node server.js  →  http://localhost:3000  (admin: /admin)
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { execFile } = require('child_process');
const { writeJSONAtomic, writeFileAtomic, readJSON, splitDrafts, mergeDrafts, slugify } = require('./lib/util');
const { validateSite } = require('./lib/validate');
const totp = require('./lib/totp');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
const F = {
  site: path.join(DATA, 'site.json'),
  drafts: path.join(DATA, 'drafts.json'),
  config: path.join(DATA, 'config.json'),
  sessions: path.join(DATA, 'sessions.json'),
  stats: path.join(DATA, 'stats.json'),
  backups: path.join(DATA, 'backups'),
  history: path.join(DATA, 'history'),
  logs: path.join(DATA, 'logs')
};
const UPLOADS = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(PUBLIC, 'uploads');
const THUMBS = process.env.THUMBS_DIR ? path.resolve(process.env.THUMBS_DIR) : path.join(PUBLIC, 'thumbs');
const SECURE = process.env.HTTPS === '1' || process.env.TRUST_PROXY === '1';
const DRY_PUBLISH = process.env.PUBLISH_DRY === '1';
// First start with an empty DATA_DIR (e.g. a Docker volume): start from the content shipped in data/
fs.mkdirSync(DATA, { recursive: true });
if (!fs.existsSync(F.site) && fs.existsSync(path.join(ROOT, 'data', 'site.json')) && DATA !== path.join(ROOT, 'data')) fs.copyFileSync(path.join(ROOT, 'data', 'site.json'), F.site);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.webm': 'video/webm', '.mp4': 'video/mp4', '.m4a': 'audio/mp4',
  '.cube': 'text/plain; charset=utf-8',
  '.glsl': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
};
const UPLOAD_TYPES = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif',
  'audio/mpeg': '.mp3', 'audio/ogg': '.ogg', 'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a',
  'video/mp4': '.mp4', 'video/webm': '.webm' // video / music channels (10.2)
};
const UPLOAD_MAX = 32 * 1024 * 1024;

fs.mkdirSync(DATA, { recursive: true });

// ------------------------------------------------------------------ logging (L.6)
/** @param {string} line */
function authLog(line) {
  try { fs.mkdirSync(F.logs, { recursive: true }); fs.appendFileSync(path.join(F.logs, 'auth.log'), `${new Date().toISOString()} ${line}\n`); } catch { }
}

// ------------------------------------------------------------------ accounts (L.3, L.7)
/** @param {string} pw @param {string} [salt] */
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
/** @typedef {{name:string, role:'admin'|'editor', salt:string, hash:string, defaultPassword?:boolean, totp?:string, totpPending?:string}} User */
/** @returns {{users: User[], publish: {base:string, domain:string, remote:string, branch:string, siteUrl:string}}} */
function loadConfig() {
  /** @type {any} */
  let cfg = readJSON(F.config, null);
  if (!cfg) {
    const pw = process.env.ADMIN_PASSWORD || 'admin';
    cfg = { users: [{ name: 'admin', role: 'admin', ...hashPassword(pw), defaultPassword: !process.env.ADMIN_PASSWORD }] };
    if (!process.env.ADMIN_PASSWORD) console.log('⚠  Default admin password: "admin" (change it in /admin → Security)');
  }
  // migration of the v1 format { salt, hash, defaultPassword }
  if (!cfg.users) cfg = { users: [{ name: 'admin', role: 'admin', salt: cfg.salt, hash: cfg.hash, defaultPassword: !!cfg.defaultPassword }], publish: cfg.publish };
  cfg.publish = Object.assign({ base: 'metaglsl', domain: '', remote: 'origin', branch: 'main', siteUrl: 'https://metaglsl3.github.io/metaglsl' }, cfg.publish || {});
  writeJSONAtomic(F.config, cfg);
  return cfg;
}
let config = loadConfig();
const saveConfig = () => writeJSONAtomic(F.config, config);
/** @param {string} name */
const findUser = name => config.users.find(u => u.name === String(name || '').toLowerCase());
/** @param {User} u @param {unknown} pw */
function checkPassword(u, pw) {
  const { hash } = hashPassword(String(pw || ''), u.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(u.hash, 'hex'));
}

// ------------------------------------------------------------------ persistent sessions (L.4)
const SESSION_MS = 1000 * 60 * 60 * 12;
/** @type {Record<string, {user:string, exp:number, csrf:string}>} token sha256 → session */
let sessions = readJSON(F.sessions, {});
const tokenId = t => crypto.createHash('sha256').update(t).digest('hex');
function saveSessions() {
  const now = Date.now();
  for (const [k, s] of Object.entries(sessions)) if (s.exp < now) delete sessions[k];
  writeJSONAtomic(F.sessions, sessions, 0);
}
function getToken(req) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)sid=([a-f0-9]{64})/);
  return m ? m[1] : null;
}
/** @returns {{id:string, user:User, csrf:string}|null} */
function session(req) {
  const t = getToken(req);
  if (!t) return null;
  const id = tokenId(t), s = sessions[id];
  if (!s) return null;
  if (s.exp < Date.now()) { delete sessions[id]; saveSessions(); return null; }
  const user = findUser(s.user);
  return user ? { id, user, csrf: s.csrf } : null;
}
const cookie = (v, age) => `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${SECURE ? '; Secure' : ''}`;

// Login throttling
const attempts = new Map();
function tooMany(ip) {
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60 * 1000) { a.n = 0; a.t = Date.now(); }
  attempts.set(ip, a);
  return a.n >= 10;
}

// ------------------------------------------------------------------ utilities
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'", "script-src 'self' https://gc.zgo.at", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:", "media-src 'self' blob: data:", "font-src 'self'",
    "connect-src 'self' https://*.goatcounter.com", "frame-src 'self'", "frame-ancestors 'self'",
    "worker-src 'self' blob:", "base-uri 'self'", "form-action 'self'", "object-src 'none'"
  ].join('; '),
  ...(SECURE ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {})
};
/** Compressed answer (brotli > gzip) for text bodies (L.6). */
function send(req, res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  /** @type {Record<string,string|number>} */
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra };
  const ae = String(req.headers['accept-encoding'] || '');
  if (buf.length > 1024 && /text|json|javascript|xml|svg/.test(type)) {
    if (/\bbr\b/.test(ae)) { buf = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }); headers['Content-Encoding'] = 'br'; }
    else if (/\bgzip\b/.test(ae)) { buf = zlib.gzipSync(buf); headers['Content-Encoding'] = 'gzip'; }
    headers['Vary'] = 'Accept-Encoding';
  }
  headers['Content-Length'] = buf.length;
  res.writeHead(code, headers);
  res.end(req.method === 'HEAD' ? undefined : buf);
}
function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Request too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJSONBody(req, limit) {
  const raw = await readBody(req, limit);
  try { return raw ? JSON.parse(raw) : {}; } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

// ------------------------------------------------------------------ data
/** Full admin document = public site + private drafts (1.4) */
function loadAll() {
  const site = readJSON(F.site, { settings: {}, shaders: [] });
  return mergeDrafts(site, readJSON(F.drafts, { shaders: [] }));
}
function saveAll(data) {
  const { site, drafts } = splitDrafts(data);
  writeJSONAtomic(F.site, site);
  writeJSONAtomic(F.drafts, drafts);
}
// Migration: drafts still stored in site.json move to drafts.json
(() => {
  const site = readJSON(F.site, null);
  if (site && (site.shaders || []).some(s => s.published === false)) { saveAll(mergeDrafts(site, readJSON(F.drafts, { shaders: [] }))); console.log('  ✦ Drafts moved to data/drafts.json (private)'); }
})();
function backup() {
  if (!fs.existsSync(F.site)) return;
  fs.mkdirSync(F.backups, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  writeJSONAtomic(path.join(F.backups, `site-${stamp}.json`), loadAll());
  const files = fs.readdirSync(F.backups).filter(f => f.endsWith('.json')).sort();
  while (files.length > 30) fs.unlinkSync(path.join(F.backups, /** @type {string} */(files.shift())));
}
/** Shader history (5.3): one version per change of the code. */
function recordHistory(prev, next, user) {
  fs.mkdirSync(F.history, { recursive: true });
  const pick = s => ({ code: s.code || '', common: s.common || '', buffers: s.buffers || [], sound: s.sound || '' });
  const before = new Map((prev.shaders || []).map(s => [s.id, s]));
  for (const s of next.shaders) {
    const file = path.join(F.history, `${String(s.id).replace(/[^A-Za-z0-9_-]/g, '')}.json`);
    const now = JSON.stringify(pick(s)), old = before.get(s.id);
    /** @type {any[]} */
    const list = readJSON(file, []);
    if (list.length && JSON.stringify(pick(list[list.length - 1])) === now) continue;
    if (!list.length && old && JSON.stringify(pick(old)) !== now) list.push({ at: old.updatedAt || old.createdAt || new Date(0).toISOString(), user: '', ...pick(old) });
    if (list.length && old && JSON.stringify(pick(old)) === now) continue;
    list.push({ at: new Date().toISOString(), user, ...pick(s) });
    while (list.length > 60) list.shift();
    writeJSONAtomic(file, list, 0);
  }
}

// ------------------------------------------------------------------ publication (1.3, 1.6)
const SENSITIVE = [/^data\/config\.json$/, /^data\/drafts\.json$/, /^data\/sessions\.json$/, /^data\/stats\.json$/, /^data\/(backups|history|logs)\//, /(^|\/)\.env(\.|$)/, /\.(pem|key|p12|pfx)$/i, /(^|\/)id_(rsa|ed25519)/];
const job = { state: 'idle', log: /** @type {string[]} */([]), startedAt: '', finishedAt: '', commit: '', url: '', error: '', updatedAt: '' };
/** @param {string[]} args */
function git(args) {
  return new Promise((resolve, reject) => execFile('git', args, { cwd: ROOT, windowsHide: true, maxBuffer: 1 << 24 }, (err, stdout, stderr) => {
    if (err) reject(new Error((stderr || stdout || err.message).trim())); else resolve(stdout.trim());
  }));
}
const say = m => { job.log.push(m); console.log('  · ' + m); };
async function publish(message, user) {
  Object.assign(job, { state: 'running', log: [], startedAt: new Date().toISOString(), finishedAt: '', commit: '', error: '', url: config.publish.domain ? `https://${config.publish.domain}/` : config.publish.siteUrl + '/' });
  try {
    await git(['rev-parse', '--is-inside-work-tree']).catch(() => { throw new Error('This folder is not a git repository (see README → GitHub Pages).'); });
    const errs = validateSite(loadAll());
    if (errs.length) throw new Error('Invalid data: ' + errs.slice(0, 3).join(' · '));
    say(DRY_PUBLISH ? 'Dry run: building into a temporary folder…' : 'Building docs/…');
    const { build } = require('./build.js');
    const out = DRY_PUBLISH ? fs.mkdtempSync(path.join(require('os').tmpdir(), 'metaglsl-')) : path.join(ROOT, 'docs');
    const r = await build({ base: config.publish.base, domain: config.publish.domain, quiet: true, out, dataFile: F.site, siteUrl: config.publish.siteUrl, thumbsDir: THUMBS, uploadsDir: UPLOADS });
    say(`Built: ${r.shaders} shaders, ${r.pages} pages${r.minified ? ', minified' : ''}.`);
    const site = readJSON(path.join(out, 'data', 'site.json'), { shaders: [] });
    if (site.shaders.some(s => s.published === false)) throw new Error('A draft would be published — aborted.');
    job.updatedAt = readJSON(F.site, { updatedAt: '' }).updatedAt || '';
    if (DRY_PUBLISH) { fs.rmSync(out, { recursive: true, force: true }); say('Dry run: nothing committed, push skipped.'); job.state = 'live'; job.finishedAt = new Date().toISOString(); return; }
    // only the published site and its content: never the work in progress of the repository
    const paths = ['docs'];
    const siteRel = path.relative(ROOT, F.site).replace(/\\/g, '/');
    if (!siteRel.startsWith('..')) paths.push(siteRel);
    await git(['add', '-A', '--', ...paths]);
    const staged = (await git(['diff', '--cached', '--name-only', '--', ...paths])).split('\n').filter(Boolean);
    const bad = staged.filter(f => SENSITIVE.some(re => re.test(f.replace(/\\/g, '/'))));
    if (bad.length) { await git(['reset', '-q', '--', ...paths]); throw new Error('Sensitive files would be committed: ' + bad.join(', ') + ' — check .gitignore.'); }
    if (!staged.length) say('Nothing new to commit.');
    else {
      say(`${staged.length} file(s) changed.`);
      const msg = String(message || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120) || `Update site — ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
      await git(['commit', '-q', '-m', msg, '--', ...paths]);
      job.commit = await git(['rev-parse', '--short', 'HEAD']);
      say(`Commit ${job.commit}: ${msg}`);
    }
    say(`Pushing to ${config.publish.remote}/${config.publish.branch}…`);
    await git(['push', config.publish.remote, `HEAD:${config.publish.branch}`]);
    say('Pushed. GitHub Pages is deploying (1–2 min)…');
    job.state = 'pushed';
    authLog(`publish ${user} ${job.commit}`);
    watchDeploy();
  } catch (e) {
    job.state = 'error'; job.error = e.message; job.finishedAt = new Date().toISOString();
    say('Error: ' + e.message);
  }
}
/** Polls the public site until it serves the new data. */
function watchDeploy() {
  const url = (config.publish.domain ? `https://${config.publish.domain}` : config.publish.siteUrl).replace(/\/+$/, '') + '/data/site.json';
  const t0 = Date.now();
  const tick = async () => {
    if (job.state !== 'pushed') return;
    try {
      const r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j && j.updatedAt === job.updatedAt) { job.state = 'live'; job.finishedAt = new Date().toISOString(); say('Online ✓'); return; }
    } catch { }
    if (Date.now() - t0 > 6 * 60 * 1000) { job.state = 'live'; job.finishedAt = new Date().toISOString(); say('Pushed; the online check timed out (the site may need another minute).'); return; }
    setTimeout(tick, 8000);
  };
  setTimeout(tick, 15000);
}

// ------------------------------------------------------------------ visitor stats (L.7)
let stats = readJSON(F.stats, {});
let statsT = null;
const saveStats = () => { clearTimeout(statsT); statsT = setTimeout(() => writeJSONAtomic(F.stats, stats, 0), 2000); };
const seen = new Map();

// ------------------------------------------------------------------ API
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' };

async function api(req, res, url) {
  const p = url.pathname, M = req.method;
  const ip = String(req.headers['x-forwarded-for'] && process.env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for']).split(',')[0].trim() : req.socket.remoteAddress);
  const ok = (body, code = 200, extra) => send(req, res, code, body, undefined, extra);
  const fail = (code, error, extra = {}) => send(req, res, code, { error, ...extra });

  // ---- public
  if (p === '/api/site' && M === 'GET') return send(req, res, 200, fs.readFileSync(F.site, 'utf8'));
  if (p.startsWith('/api/stats') || p.startsWith('/api/like/') || p.startsWith('/api/view/')) {
    if (M === 'OPTIONS') return send(req, res, 204, '', 'text/plain', CORS);
    if (p === '/api/stats' && M === 'GET') return ok(stats, 200, CORS);
    const m = p.match(/^\/api\/(like|view)\/([A-Za-z0-9_-]{1,40})$/);
    if (m && M === 'POST') {
      const [, kind, id] = m;
      if (!(readJSON(F.site, { shaders: [] }).shaders || []).some(x => x.id === id)) return send(req, res, 404, { error: 'Unknown shader' }, undefined, CORS);
      const k = `${kind}:${id}:${crypto.createHash('sha256').update(ip + new Date().toDateString()).digest('hex').slice(0, 16)}`;
      const s = stats[id] = stats[id] || { views: 0, likes: 0 };
      if (!seen.has(k)) { seen.set(k, 1); s[kind === 'like' ? 'likes' : 'views']++; saveStats(); if (seen.size > 50000) seen.clear(); }
      return ok(s, 200, CORS);
    }
  }
  if (p === '/api/login' && M === 'POST') {
    if (tooMany(ip)) return fail(429, 'Too many attempts, try again later.');
    const { username, password, code } = await readJSONBody(req);
    const u = findUser(username || 'admin');
    if (!u || !checkPassword(u, password)) {
      attempts.get(ip).n++; authLog(`login-fail ${ip} ${String(username || 'admin').slice(0, 40)}`);
      return fail(401, 'Incorrect username or password');
    }
    if (u.totp) {
      if (!code) return fail(401, 'Two-factor code required', { need2fa: true });
      if (!totp.verifyTotp(u.totp, code)) { attempts.get(ip).n++; authLog(`2fa-fail ${ip} ${u.name}`); return fail(401, 'Invalid two-factor code', { need2fa: true }); }
    }
    attempts.delete(ip);
    const t = crypto.randomBytes(32).toString('hex'), csrf = crypto.randomBytes(24).toString('hex');
    sessions[tokenId(t)] = { user: u.name, exp: Date.now() + SESSION_MS, csrf };
    saveSessions();
    authLog(`login ${ip} ${u.name}`);
    return ok({ ok: true, csrf, user: { name: u.name, role: u.role, totp: !!u.totp }, defaultPassword: !!u.defaultPassword }, 200, { 'Set-Cookie': cookie(t, SESSION_MS / 1000) });
  }
  const sess = session(req);
  if (p === '/api/me') {
    return ok(sess ? { authed: true, csrf: sess.csrf, user: { name: sess.user.name, role: sess.user.role, totp: !!sess.user.totp }, defaultPassword: !!sess.user.defaultPassword } : { authed: false });
  }

  // ---- protected
  if (!sess) return fail(401, 'Not authorised');
  if (M !== 'GET' && M !== 'HEAD') {
    // CSRF (L.2): same origin + token bound to the session
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return fail(403, 'Cross-origin request refused');
    const tok = String(req.headers['x-csrf-token'] || '');
    if (tok.length !== sess.csrf.length || !crypto.timingSafeEqual(Buffer.from(tok), Buffer.from(sess.csrf))) return fail(403, 'Invalid CSRF token — reload the page');
  }
  const U = sess.user, isAdmin = U.role === 'admin';
  const adminOnly = () => fail(403, 'Administrators only');

  if (p === '/api/logout' && M === 'POST') {
    delete sessions[sess.id]; saveSessions(); authLog(`logout ${ip} ${U.name}`);
    return ok({ ok: true }, 200, { 'Set-Cookie': cookie('', 0) });
  }
  if (p === '/api/admin/site' && M === 'GET') return ok(loadAll());
  if (p === '/api/site' && M === 'PUT') {
    const data = await readJSONBody(req, 20 * 1024 * 1024);
    const errors = validateSite(data);
    if (errors.length) return fail(400, errors[0], { errors });
    const prev = loadAll();
    backup();
    data.updatedAt = new Date().toISOString();
    saveAll(data);
    try { recordHistory(prev, data, U.name); } catch (e) { console.error(e); }
    return ok({ ok: true, updatedAt: data.updatedAt });
  }
  const hm = p.match(/^\/api\/history\/([A-Za-z0-9_-]{1,40})$/);
  if (hm && M === 'GET') return ok(readJSON(path.join(F.history, hm[1] + '.json'), []));

  if (p === '/api/password' && M === 'POST') {
    const { current, next } = await readJSONBody(req);
    if (!checkPassword(U, current)) return fail(401, 'Current password is incorrect');
    if (!next || String(next).length < 8) return fail(400, '8 characters minimum');
    Object.assign(U, hashPassword(String(next)), { defaultPassword: false });
    saveConfig(); authLog(`password-change ${U.name}`);
    return ok({ ok: true });
  }
  // 2FA (TOTP)
  if (p === '/api/2fa/setup' && M === 'POST') {
    U.totpPending = totp.newSecret(); saveConfig();
    return ok({ secret: U.totpPending, url: totp.otpauthURL(U.totpPending, U.name) });
  }
  if (p === '/api/2fa/enable' && M === 'POST') {
    const { code } = await readJSONBody(req);
    if (!U.totpPending || !totp.verifyTotp(U.totpPending, code)) return fail(400, 'Invalid code — check the time on your phone');
    U.totp = U.totpPending; delete U.totpPending; saveConfig(); authLog(`2fa-on ${U.name}`);
    return ok({ ok: true });
  }
  if (p === '/api/2fa/disable' && M === 'POST') {
    const { password } = await readJSONBody(req);
    if (!checkPassword(U, password)) return fail(401, 'Incorrect password');
    delete U.totp; saveConfig(); authLog(`2fa-off ${U.name}`);
    return ok({ ok: true });
  }
  // Accounts (admin)
  if (p === '/api/users' && M === 'GET') {
    if (!isAdmin) return adminOnly();
    return ok(config.users.map(u => ({ name: u.name, role: u.role, totp: !!u.totp })));
  }
  if (p === '/api/users' && M === 'POST') {
    if (!isAdmin) return adminOnly();
    const { name, password, role } = await readJSONBody(req);
    const n = slugify(name).slice(0, 32);
    if (!name || n !== String(name).toLowerCase()) return fail(400, 'Username: lowercase letters, digits and dashes only');
    if (findUser(n)) return fail(400, 'This user already exists');
    if (!password || String(password).length < 8) return fail(400, 'Password: 8 characters minimum');
    if (!['admin', 'editor'].includes(role)) return fail(400, 'Role must be admin or editor');
    config.users.push({ name: n, role, ...hashPassword(String(password)) }); saveConfig(); authLog(`user-add ${U.name} ${n}`);
    return ok({ ok: true });
  }
  const um = p.match(/^\/api\/users\/([a-z0-9-]{1,32})$/);
  if (um && M === 'DELETE') {
    if (!isAdmin) return adminOnly();
    if (um[1] === U.name) return fail(400, 'You cannot delete your own account');
    const before = config.users.length;
    config.users = config.users.filter(u => u.name !== um[1]);
    if (config.users.length === before) return fail(404, 'Unknown user');
    for (const [k, s] of Object.entries(sessions)) if (s.user === um[1]) delete sessions[k];
    saveConfig(); saveSessions(); authLog(`user-del ${U.name} ${um[1]}`);
    return ok({ ok: true });
  }
  // Shadertoy proxy (official API, personal key: shadertoy.com/howto)
  if (p === '/api/shadertoy' && M === 'GET') {
    const id = String(url.searchParams.get('id') || '').replace(/[^A-Za-z0-9]/g, '');
    const key = String(url.searchParams.get('key') || '').replace(/[^A-Za-z0-9]/g, '');
    if (!id || !key) return fail(400, 'Shader ID and API key required');
    try {
      const r = await fetch(`https://www.shadertoy.com/api/v1/shaders/${id}?key=${key}`, { headers: { 'User-Agent': 'shader-portfolio' } });
      const j = await r.json();
      if (j.Error) return fail(400, 'Shadertoy: ' + j.Error);
      return ok(j);
    } catch { return fail(502, 'Cannot reach Shadertoy'); }
  }
  if (p === '/api/shadertoy/query' && M === 'GET') {
    const q = String(url.searchParams.get('q') || '').slice(0, 80);
    const key = String(url.searchParams.get('key') || '').replace(/[^A-Za-z0-9]/g, '');
    if (!q || !key) return fail(400, 'Search text and API key required');
    try {
      const r = await fetch(`https://www.shadertoy.com/api/v1/shaders/query/${encodeURIComponent(q)}?key=${key}&num=100`, { headers: { 'User-Agent': 'shader-portfolio' } });
      const j = await r.json();
      if (j.Error) return fail(400, 'Shadertoy: ' + j.Error);
      return ok(j);
    } catch { return fail(502, 'Cannot reach Shadertoy'); }
  }
  // Backups
  if (p === '/api/backups' && M === 'GET') {
    return ok(fs.existsSync(F.backups) ? fs.readdirSync(F.backups).filter(f => f.endsWith('.json')).sort().reverse() : []);
  }
  if (p === '/api/restore' && M === 'POST') {
    const { file } = await readJSONBody(req);
    const src = path.join(F.backups, path.basename(String(file || '')));
    if (!fs.existsSync(src)) return fail(404, 'Backup not found');
    const data = readJSON(src, null);
    if (!data || validateSite(data).length) return fail(400, 'This backup is not valid');
    backup(); saveAll(data);
    return ok({ ok: true });
  }
  // Media library (5.2)
  if (p === '/api/uploads' && M === 'GET') {
    if (!fs.existsSync(UPLOADS)) return ok([]);
    return ok(fs.readdirSync(UPLOADS).filter(f => !f.startsWith('.')).map(f => {
      const st = fs.statSync(path.join(UPLOADS, f));
      return { name: f, url: '/uploads/' + f, size: st.size, mtime: st.mtimeMs };
    }).sort((a, b) => b.mtime - a.mtime));
  }
  if (p === '/api/uploads' && M === 'POST') {
    const { name, data } = await readJSONBody(req, Math.ceil(UPLOAD_MAX * 1.37) + 4096);
    const m = String(data || '').match(/^data:([a-z0-9/+.-]*);base64,([A-Za-z0-9+/=]+)$/);
    // 3D LUTs (.cube, 9.5) are text files: browsers give them no type or a generic one
    const isCube = !!m && /\.cube$/i.test(String(name || '')) && /^(|text\/plain|application\/octet-stream)$/.test(m[1]);
    const ext = m && (isCube ? '.cube' : UPLOAD_TYPES[m[1]]);
    if (!m || !ext) return fail(400, 'Unsupported file (PNG, JPEG, WebP, GIF, MP3, OGG, WAV, M4A, MP4, WebM, .cube)');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > UPLOAD_MAX) return fail(413, 'File too large (32 MB max)');
    if (isCube && !/^\s*LUT_3D_SIZE\s+\d+/m.test(buf.toString('utf8', 0, 4096))) return fail(400, 'Not a 3D LUT: LUT_3D_SIZE is missing');
    const file = `${slugify(String(name || 'file').replace(/\.[a-z0-9]+$/i, '')).slice(0, 50)}-${crypto.randomBytes(3).toString('hex')}${ext}`;
    writeFileAtomic(path.join(UPLOADS, file), buf);
    return ok({ ok: true, name: file, url: '/uploads/' + file, size: buf.length });
  }
  // Shadertoy textures copied into the media library at import time (2.3)
  if (p === '/api/import-media' && M === 'POST') {
    const { src } = await readJSONBody(req);
    const m = String(src || '').match(/^(?:https:\/\/www\.shadertoy\.com)?(\/media\/[A-Za-z0-9/_-]+\.(png|jpg|jpeg))$/);
    if (!m) return fail(400, 'Only Shadertoy media files can be imported');
    const file = 'shadertoy-' + path.basename(m[1]).replace(/[^A-Za-z0-9._-]/g, '').slice(-60);
    const dest = path.join(UPLOADS, file);
    if (!fs.existsSync(dest)) {
      try {
        const r = await fetch('https://www.shadertoy.com' + m[1], { headers: { 'User-Agent': 'shader-portfolio', Referer: 'https://www.shadertoy.com/' } });
        if (!r.ok) return fail(502, 'Shadertoy media unavailable (' + r.status + ')');
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > 12 * 1024 * 1024) return fail(413, 'File too large');
        writeFileAtomic(dest, buf);
      } catch { return fail(502, 'Cannot reach Shadertoy'); }
    }
    return ok({ ok: true, url: '/uploads/' + file });
  }
  const dm = p.match(/^\/api\/uploads\/([A-Za-z0-9._-]{1,120})$/);
  if (dm && M === 'DELETE') {
    const f = path.join(UPLOADS, path.basename(dm[1]));
    if (!fs.existsSync(f)) return fail(404, 'File not found');
    fs.unlinkSync(f);
    return ok({ ok: true });
  }
  // Thumbnails (4.1)
  if (p === '/api/thumb' && M === 'POST') {
    const { id, data } = await readJSONBody(req, 8 * 1024 * 1024);
    const m = String(data || '').match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(id)) || !m) return fail(400, 'Invalid thumbnail');
    writeFileAtomic(path.join(THUMBS, id + '.jpg'), Buffer.from(m[1], 'base64'));
    return ok({ ok: true, url: `/thumbs/${id}.jpg` });
  }
  // Publication (1.3)
  if (p === '/api/publish' && M === 'GET') return ok({ ...job, config: config.publish });
  if (p === '/api/publish' && M === 'POST') {
    if (!isAdmin) return adminOnly();
    if (job.state === 'running') return fail(409, 'A publication is already running');
    const { message, check } = await readJSONBody(req);
    // 1.6: the admin compiles every published shader first and sends the result
    if (!check || check.ok !== true) return fail(400, 'Publication refused: some published shaders do not compile' + (check && check.failures ? ' (' + check.failures.join(', ') + ')' : ''));
    publish(message, U.name);
    return ok({ ok: true, started: true });
  }
  if (p === '/api/publish/config' && M === 'PUT') {
    if (!isAdmin) return adminOnly();
    const b = await readJSONBody(req);
    const base = String(b.base ?? '').replace(/^\/+|\/+$/g, '');
    if (base && !/^[A-Za-z0-9._-]+$/.test(base)) return fail(400, 'Base: repository name only (e.g. metaglsl)');
    const domain = String(b.domain ?? '').trim().toLowerCase();
    if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) return fail(400, 'Invalid domain name');
    const siteUrl = String(b.siteUrl ?? '').trim().replace(/\/+$/, '');
    if (siteUrl && !/^https:\/\/[^\s]+$/.test(siteUrl)) return fail(400, 'The site address must start with https://');
    config.publish = { ...config.publish, base, domain, siteUrl: siteUrl || config.publish.siteUrl, branch: String(b.branch || config.publish.branch).replace(/[^A-Za-z0-9._/-]/g, '') };
    saveConfig();
    return ok({ ok: true, config: config.publish });
  }
  return fail(404, 'Not found');
}

// ------------------------------------------------------------------ static files
const gzCache = new Map();
function serveStatic(req, res, url) {
  let p;
  try { p = decodeURIComponent(url.pathname); } catch { return send(req, res, 400, 'Bad request', 'text/plain'); }
  if (p === '/admin') { res.writeHead(301, { Location: '/admin/' }); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  let dir = PUBLIC, rel = p;
  if (p.startsWith('/uploads/')) { dir = UPLOADS; rel = p.slice(8); }
  else if (p.startsWith('/thumbs/')) { dir = THUMBS; rel = p.slice(7); }
  const file = path.normalize(path.join(dir, rel));
  if (!file.startsWith(dir)) return send(req, res, 403, 'Forbidden', 'text/plain');
  fs.stat(file, (err, st) => {
    let target = file;
    if (err || !st.isFile()) {
      if (path.extname(p)) return send(req, res, 404, 'Not found', 'text/plain');
      target = path.join(PUBLIC, 'index.html'); // site routes (e.g. /work/my-shader) → SPA
    }
    const type = MIME[path.extname(target).toLowerCase()] || 'application/octet-stream';
    const stat = fs.statSync(target);
    const etag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`;
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, ...SECURITY_HEADERS }); return res.end(); }
    const k = target + etag + (req.headers['accept-encoding'] || '');
    const extra = { ETag: etag, 'Cache-Control': 'no-cache' };
    if (/text|json|javascript|xml|svg/.test(type) && stat.size > 1024) {
      const ae = String(req.headers['accept-encoding'] || '');
      /** @type {Buffer} */
      let z = gzCache.get(k);
      if (!z) {
        const raw = fs.readFileSync(target);
        z = /\bbr\b/.test(ae) ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }) : /\bgzip\b/.test(ae) ? zlib.gzipSync(raw, { level: 9 }) : raw;
        if (gzCache.size > 300) gzCache.clear();
        gzCache.set(k, z);
      }
      const enc = /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : '';
      res.writeHead(200, { 'Content-Type': type, ...SECURITY_HEADERS, ...extra, ...(enc ? { 'Content-Encoding': enc } : {}), Vary: 'Accept-Encoding', 'Content-Length': z.length });
      return res.end(req.method === 'HEAD' ? undefined : z);
    }
    const body = fs.readFileSync(target);
    res.writeHead(200, { 'Content-Type': type, ...SECURITY_HEADERS, ...extra, 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    serveStatic(req, res, url);
  } catch (e) {
    if (!e.status) console.error(e);
    send(req, res, e.status || 500, { error: e.status ? e.message : 'Server error' });
  }
});
server.on('error', e => {
  if (/** @type {any} */(e).code === 'EADDRINUSE') {
    console.error(`\n  ✗ Port ${PORT} is already in use: the site is probably already running in another window.`);
    console.error(`    → Just open http://localhost:${PORT}`);
    console.error(`    → Or close the other window (Ctrl+C), or use another port:  $env:PORT=3001; node server.js\n`);
    process.exit(1);
  }
  throw e;
});
server.listen(PORT, process.env.HOST || undefined, () => {
  console.log(`\n  ✦ Site     → http://localhost:${PORT}`);
  console.log(`  ✦ Admin    → http://localhost:${PORT}/admin\n`);
});

module.exports = { server };
