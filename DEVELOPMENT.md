# MetaGLSL — documentation développeur

## Démarrer

```bash
npm install          # outils de développement uniquement (le serveur n'a aucune dépendance)
npm start            # site + admin sur http://localhost:3000
npm test             # tests unitaires et API (node --test)
npm run test:e2e     # tests de bout en bout (Playwright, Chrome installé)
npm run typecheck    # vérification des types JSDoc (server.js, build.js, lib/)
npm run build        # génère docs/ pour GitHub Pages
```

## Architecture

```
server.js              serveur Node sans dépendance : fichiers statiques, API, admin, publication
build.js               export statique vers docs/ (pages pré-rendues, SEO, minification esbuild)
lib/
  util.js              écriture atomique, brouillons (split/merge), diff de lignes, slugify
  validate.js          validation du schéma de data/site.json
  totp.js              double authentification (RFC 6238)
public/
  index.html           coquille unique du site (SPA)
  js/shader-engine.js  moteur WebGL compatible Shadertoy (ShaderStage), utilisé par le site ET l'admin
  js/app/              site public, en modules ES
    main.js            démarrage, chrome (nav, menu), mode économie, boucle
    core.js            état, scène WebGL partagée, vignettes, scroll, curseur
    router.js          routes, rendu des pages, transitions
    transition.js      dissolution en shader entre les pages
    share.js           lien ?t=, PNG, vidéo, GIF
    sound.js           sound design
    stats.js           likes, vues, GoatCounter
    pages/*.js         une page par fichier (home, work, detail, about, explore, demo, process)
  css/                 styles et polices auto-hébergées
  admin/               admin (index.html, admin.js, admin.css, vendor/codemirror.js)
data/
  site.json            contenu publié (versionné)
  drafts.json          brouillons (ignoré par git)
  config.json          comptes et réglages de publication (ignoré par git)
test/                  tests node --test
e2e/                   tests Playwright
tools/                 génération du bundle CodeMirror et des polices
```

### Le moteur (`ShaderStage`)

Un seul contexte WebGL dessine toutes les vues de la page, chacune dans son rectangle (scissor).
Une vue = `{ el, key, code, common, buffers, channels, params }`.

- `buffers` : `[{ name: 'A', code, channels }]`, rendus dans l'ordre A → D, en ping-pong flottant.
- `channels` : chaîne (`'tex:rgba256'`, `'bufA'`, `'keyboard'`, une URL…) ou objet `{ src, filter, wrap, vflip }`.
- Les programmes sont mis en cache par `key` ; une vue n'est recompilée que si l'**identité** de `code`, `common`, `buffers` ou `channels` change : assignez un nouveau tableau ou objet après modification.
- `compileSpec(key, spec)` compile sans afficher (admin, vérification avant publication).
- `capture(spec, { width, height, time })` rend une image fixe (vignettes, PNG).
- `renderSound(spec, seconds)` rend la passe Sound en échantillons stéréo.

## Ajouter une page au site

1. Créer `public/js/app/pages/ma-page.js` dont l'export par défaut retourne `{ title, html, mount?, intro? }`.
   - `html` : les éléments `data-shader="<id>"` deviennent automatiquement des vues WebGL.
   - `mount(el)` : attache les écouteurs et retourne une fonction de nettoyage.
   - `intro(el)` : lance l'animation d'entrée.

   S'inspirer de `pages/about.js`.
2. Déclarer la route dans `resolve()` de `router.js`.
3. Ajouter le lien dans `renderChrome()` (`main.js`) et dans `footer()` (`pages/common.js`).
4. Ajouter la route dans `build.js` (tableau `pages`) pour générer `docs/ma-page/index.html` pré-rendu et l'entrée du sitemap.
5. Ajouter un test dans `e2e/site.spec.js`.

## Ajouter un uniform réglable à un shader

Dans le code Image (ou Common) d'un shader :

```glsl
uniform float uSpeed;   // @slider 0 5 1        (min max défaut [pas])
uniform int   uSteps;   // @slider 1 64 16
uniform vec3  uTint;    // @color #ff8800
```

L'admin affiche les réglages sous l'aperçu ; la valeur choisie est enregistrée dans `shader.params`
et utilisée par défaut sur le site. Le visiteur peut les modifier avec le panneau « Tweak » de la page du shader.

## Ajouter un uniform global (pour tous les shaders)

1. Le déclarer dans `header()` de `shader-engine.js` (versions WebGL2 et WebGL1).
2. Récupérer son emplacement dans `_finish()` (objet `u`) et le renseigner dans `_draw()`.
3. L'ajouter à l'autocomplétion de l'admin (`GLSL_WORDS.uniform` dans `admin.js`).
4. Ajouter un test dans `test/engine.test.js` si une logique JS est concernée.

## Publication

`POST /api/publish` (admin) :

1. Valide les données.
2. Lance `build()` vers `docs/`.
3. Fait `git add` / `git commit` limités à `docs/` et `data/site.json`, en refusant tout fichier sensible.
4. Fait `git push`.
5. Interroge le site en ligne jusqu'à ce que `data/site.json` porte le nouvel `updatedAt`.

L'admin compile d'abord chaque shader publié et refuse de publier en cas d'erreur.
`PUBLISH_DRY=1` construit dans un dossier temporaire sans toucher à git (tests).

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `PORT`, `HOST` | écoute (défaut 3000, toutes interfaces) |
| `DATA_DIR` | dossier des données (défaut `data/`) |
| `UPLOADS_DIR`, `THUMBS_DIR` | médias et vignettes (défaut `public/uploads`, `public/thumbs`) |
| `ADMIN_PASSWORD` | mot de passe du premier compte `admin` |
| `HTTPS=1` ou `TRUST_PROXY=1` | cookie `Secure` + HSTS ; `TRUST_PROXY` lit `X-Forwarded-For` |
| `PUBLISH_DRY=1` | publication à blanc |
