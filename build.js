// Génère la version statique du site pour GitHub Pages.
//
//   node build.js --base nom-du-depot      → site publié sur https://pseudo.github.io/nom-du-depot/
//   node build.js                           → site à la racine (pseudo.github.io ou nom de domaine perso)
//
// Résultat : dossier docs/ (sans l'admin, sans mot de passe, sans les brouillons).
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SRC = path.join(ROOT, 'public');
const OUT = path.join(ROOT, 'docs');

const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : undefined; };
let base = arg('--base') || '';
if (/^[A-Za-z]:|\\/.test(base)) {
  console.error(`\n  ✗ Base invalide : "${base}". Donnez juste le nom du dépôt, sans barre :  node build.js --base metaglsl\n`);
  process.exit(1);
}
base = base ? '/' + base.replace(/^\/+|\/+$/g, '') : '';
const domain = arg('--domain'); // nom de domaine perso (crée le fichier CNAME)

// 1. Données publiques uniquement
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'site.json'), 'utf8'));
data.shaders = (data.shaders || []).filter(s => s.published !== false);

// 2. Dossier de sortie propre
fs.rmSync(OUT, { recursive: true, force: true });
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const e of fs.readdirSync(from, { withFileTypes: true })) {
    if (e.name === 'admin' && from === SRC) continue; // l'admin reste sur votre PC
    const a = path.join(from, e.name), b = path.join(to, e.name);
    e.isDirectory() ? copyDir(a, b) : fs.copyFileSync(a, b);
  }
}
copyDir(SRC, OUT);
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'data', 'site.json'), JSON.stringify(data));

// 3. index.html : chemins absolus préfixés par la base + configuration statique
let html = fs.readFileSync(path.join(SRC, 'index.html'), 'utf8');
html = html.replace(/(href|src)="\/(?!\/)/g, `$1="${base}/`);
html = html.replace('<link rel="stylesheet"',
  `<script>window.METAGLSL = ${JSON.stringify({ base, static: true })};</script>\n  <link rel="stylesheet"`);
const S = data.settings || {};
const name = S.siteName || 'MetaGLSL';

// 4. Une page par adresse pour que les liens directs répondent en 200
const routes = ['/', '/work', '/about', ...data.shaders.map(s => '/work/' + s.slug)];
const write = (route, title) => {
  const dir = path.join(OUT, ...route.split('/').filter(Boolean));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`));
};
for (const r of routes) {
  const shader = data.shaders.find(s => '/work/' + s.slug === r);
  const title = shader ? `${shader.title} — ${name}` : name;
  write(r, title);
}
// Adresses inconnues : GitHub Pages sert 404.html, le site affiche sa propre page 404
fs.writeFileSync(path.join(OUT, '404.html'), html);
// Désactive Jekyll (sinon certains fichiers peuvent être ignorés)
fs.writeFileSync(path.join(OUT, '.nojekyll'), '');
if (domain) fs.writeFileSync(path.join(OUT, 'CNAME'), domain.trim() + '\n');

console.log(`\n  ✦ Site statique généré dans docs/  (${data.shaders.length} shaders, ${routes.length} pages)`);
console.log(`  ✦ Base : ${base || '/ (racine)'}${domain ? '  ·  domaine : ' + domain : ''}\n`);
