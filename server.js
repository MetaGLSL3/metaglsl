// Serveur sans dépendance : node server.js  →  http://localhost:3000  (admin : /admin)
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA_FILE = path.join(ROOT, 'data', 'site.json');
const CONFIG_FILE = path.join(ROOT, 'data', 'config.json');
const BACKUP_DIR = path.join(ROOT, 'data', 'backups');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.glsl': 'text/plain; charset=utf-8'
};

// ---------- Mot de passe ----------
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) {
    const cfg = { ...hashPassword('admin'), defaultPassword: true };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
    console.log('⚠  Mot de passe admin par défaut : "admin" (à changer dans /admin → Sécurité)');
    return cfg;
  }
  return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
}
let config = loadConfig();
function checkPassword(pw) {
  const { hash } = hashPassword(String(pw || ''), config.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(config.hash, 'hex'));
}

// ---------- Sessions ----------
const sessions = new Map(); // token -> expiry
const SESSION_MS = 1000 * 60 * 60 * 12;
function createSession() {
  const t = crypto.randomBytes(32).toString('hex');
  sessions.set(t, Date.now() + SESSION_MS);
  return t;
}
function getToken(req) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)sid=([a-f0-9]+)/);
  return m ? m[1] : null;
}
function isAuthed(req) {
  const t = getToken(req);
  if (!t || !sessions.has(t)) return false;
  if (sessions.get(t) < Date.now()) { sessions.delete(t); return false; }
  return true;
}

// Limitation basique des tentatives de connexion
const attempts = new Map();
function tooMany(ip) {
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 15 * 60 * 1000) { a.n = 0; a.t = Date.now(); }
  attempts.set(ip, a);
  return a.n >= 10;
}

// ---------- Utilitaires ----------
function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...extra });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function backup() {
  if (!fs.existsSync(DATA_FILE)) return;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.copyFileSync(DATA_FILE, path.join(BACKUP_DIR, `site-${stamp}.json`));
  const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.json')).sort();
  while (files.length > 30) fs.unlinkSync(path.join(BACKUP_DIR, files.shift()));
}

// ---------- API ----------
async function api(req, res, url) {
  const p = url.pathname;
  const ip = req.socket.remoteAddress;

  if (p === '/api/site' && req.method === 'GET') {
    return send(res, 200, fs.readFileSync(DATA_FILE, 'utf8'));
  }
  if (p === '/api/login' && req.method === 'POST') {
    if (tooMany(ip)) return send(res, 429, { error: 'Trop de tentatives, réessayez plus tard.' });
    const { password } = JSON.parse(await readBody(req) || '{}');
    if (!checkPassword(password)) {
      attempts.get(ip).n++;
      return send(res, 401, { error: 'Mot de passe incorrect' });
    }
    attempts.delete(ip);
    const t = createSession();
    return send(res, 200, { ok: true, defaultPassword: !!config.defaultPassword }, undefined, {
      'Set-Cookie': `sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}`
    });
  }
  if (p === '/api/logout' && req.method === 'POST') {
    sessions.delete(getToken(req));
    return send(res, 200, { ok: true }, undefined, { 'Set-Cookie': 'sid=; Path=/; Max-Age=0' });
  }
  if (p === '/api/me') {
    return send(res, 200, { authed: isAuthed(req), defaultPassword: !!config.defaultPassword });
  }

  // --- routes protégées ---
  if (!isAuthed(req)) return send(res, 401, { error: 'Non autorisé' });

  if (p === '/api/site' && req.method === 'PUT') {
    let data;
    try { data = JSON.parse(await readBody(req)); } catch { return send(res, 400, { error: 'JSON invalide' }); }
    if (!data || typeof data !== 'object' || !Array.isArray(data.shaders) || !data.settings)
      return send(res, 400, { error: 'Structure invalide' });
    backup();
    data.updatedAt = new Date().toISOString();
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
    return send(res, 200, { ok: true, updatedAt: data.updatedAt });
  }
  if (p === '/api/password' && req.method === 'POST') {
    const { current, next } = JSON.parse(await readBody(req) || '{}');
    if (!checkPassword(current)) return send(res, 401, { error: 'Mot de passe actuel incorrect' });
    if (!next || String(next).length < 6) return send(res, 400, { error: '6 caractères minimum' });
    config = { ...hashPassword(String(next)), defaultPassword: false };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
    return send(res, 200, { ok: true });
  }
  if (p === '/api/shadertoy' && req.method === 'GET') {
    // Import via l'API officielle Shadertoy (clé personnelle : shadertoy.com/howto)
    const id = String(url.searchParams.get('id') || '').replace(/[^A-Za-z0-9]/g, '');
    const key = String(url.searchParams.get('key') || '').replace(/[^A-Za-z0-9]/g, '');
    if (!id || !key) return send(res, 400, { error: 'ID et clé API requis' });
    try {
      const r = await fetch(`https://www.shadertoy.com/api/v1/shaders/${id}?key=${key}`, { headers: { 'User-Agent': 'shader-portfolio' } });
      const j = await r.json();
      if (j.Error) return send(res, 400, { error: 'Shadertoy : ' + j.Error });
      return send(res, 200, j);
    } catch (e) {
      return send(res, 502, { error: 'Impossible de joindre Shadertoy' });
    }
  }
  if (p === '/api/backups' && req.method === 'GET') {
    const list = fs.existsSync(BACKUP_DIR) ? fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.json')).sort().reverse() : [];
    return send(res, 200, list);
  }
  if (p === '/api/restore' && req.method === 'POST') {
    const { file } = JSON.parse(await readBody(req) || '{}');
    const safe = path.basename(String(file || ''));
    const src = path.join(BACKUP_DIR, safe);
    if (!fs.existsSync(src)) return send(res, 404, { error: 'Sauvegarde introuvable' });
    backup();
    fs.copyFileSync(src, DATA_FILE);
    return send(res, 200, { ok: true });
  }
  return send(res, 404, { error: 'Not found' });
}

// ---------- Fichiers statiques ----------
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/admin') { res.writeHead(301, { Location: '/admin/' }); return res.end(); }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      // Routes du site (ex : /work/mon-shader) → SPA
      if (!path.extname(p)) {
        res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
        return fs.createReadStream(path.join(PUBLIC, 'index.html')).pipe(res);
      }
      return send(res, 404, 'Not found', 'text/plain');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    send(res, 500, { error: 'Erreur serveur' });
  }
}).on('error', e => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n  ✗ Le port ${PORT} est déjà utilisé : le site tourne sans doute déjà dans une autre fenêtre.`);
    console.error(`    → Ouvrez simplement http://localhost:${PORT}`);
    console.error(`    → Ou fermez l'autre fenêtre (Ctrl+C), ou lancez sur un autre port :  $env:PORT=3001; node server.js\n`);
    process.exit(1);
  }
  throw e;
}).listen(PORT, () => {
  console.log(`\n  ✦ Site     → http://localhost:${PORT}`);
  console.log(`  ✦ Admin    → http://localhost:${PORT}/admin\n`);
});
