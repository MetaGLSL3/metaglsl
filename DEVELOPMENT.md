# MetaGLSL — documentation développeur

## Démarrer

```bash
npm install          # outils de développement uniquement (le serveur n'a aucune dépendance)
npm start            # site + admin sur http://localhost:3000
npm test             # tests unitaires et API (node --test)
npm run test:e2e     # tests de bout en bout (Playwright, Chrome installé), régression visuelle comprise
npm run typecheck    # vérification des types JSDoc (server.js, build.js, lib/, bench/, moteur)
npm run bench        # banc de fidélité Shadertoy (clé API nécessaire, voir plus bas)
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
  js/shadertoy.js      conversion depuis / vers le format de l'API Shadertoy (import, « Copier pour Shadertoy »)
  js/color.js          couleurs : contraste WCAG, couleur dominante d'une vignette
  js/app/              site public, en modules ES
    main.js            démarrage, chrome (nav, menu), mode économie, boucle
    core.js            état, scène WebGL partagée, vignettes, scroll, curseur
    router.js          routes, rendu des pages, transitions
    transition.js      transitions en shader entre les pages (zoom infini / droste par défaut)
    gl3.js             couche Three.js (11.2) : chargement à la demande, contexte WebGL partagé, post-process,
                       verre taillé, parois, poussière, titres SDF
    light.js           lumière vivante de l'œuvre (--live), lentille du curseur, lampe torche, respiration des titres
    brand.js           jetons de marque et palettes en JavaScript (pour les scènes et les shaders d'interface)
    pages/tunnel.js    le Tunnel de l'accueil (11.4)
    share.js           lien ?t=, PNG (4K / 8K en tuiles), vidéo image par image, GIF
    webm.js            encodeur WebM (vidéo à cadence exacte)
    sound.js           sound design
    stats.js           likes, vues, GoatCounter
    pages/*.js         une page par fichier (home, work, detail, about, explore, demo, process)
  css/                 styles (tokens.css = système de design), polices auto-hébergées
  vendor/codemirror.js éditeur de code, partagé par l'admin et le Lab du site
  vendor/three.js      parties de Three.js utilisées (npm run vendor:three), chargé seulement par l'accueil et Explore
  admin/               admin (index.html, admin.js, admin.css) ; preview.html = aperçu second écran
data/
  site.json            contenu publié (versionné)
  drafts.json          brouillons (ignoré par git)
  config.json          comptes et réglages de publication (ignoré par git)
test/                  tests node --test
e2e/                   tests Playwright ; __screenshots__/ = références visuelles par système
bench/                 banc de fidélité Shadertoy
tools/                 génération des bundles CodeMirror et Three.js, et des polices
DESIGN.md              direction artistique : palette, matière, typographie, mouvement, règles
```

### Le moteur (`ShaderStage`)

Un seul contexte WebGL dessine toutes les vues de la page, chacune dans son rectangle (scissor).
Une vue = `{ el, key, code, common, buffers, channels, params }`.

- `buffers` : `[{ name: 'A', code, channels, scale?, size?, static? }]`, rendus dans l'ordre A → H, en ping-pong flottant. Un `mainImage` à plusieurs `out vec4` écrit plusieurs sorties (lues par `'bufA.1'`…).
- `cubeA` : `{ code, channels, size? }`, passe `mainCubemap` rendue dans une cubemap (lue par `'cubeA'`).
- `channels` : chaîne (`'tex:rgba256'`, `'bufA'`, `'keyboard'`, `'video:/uploads/x.mp4'`, `'music:/uploads/x.mp3'`, une URL…) ou objet `{ src, filter, wrap, vflip }`.
- Options de vue : `fx` (effets d'image), `debug` (`{ pass, channel, range }`), `profile` (temps GPU dans `timings`), `guard` (image vide ou invalide → `onDegraded`), `onFirstFrame`, `onCompile`.
- `prepare(spec)` compile à l'avance (shader suivant) ; `reset(view)` / `step(view, n)` pour le débogage ; `ShaderStage.passGraph(spec)` décrit les liaisons entre passes.
- Les programmes sont mis en cache par `key` ; une vue n'est recompilée que si l'**identité** de `code`, `common`, `buffers` ou `channels` change : assignez un nouveau tableau ou objet après modification.
- `compileSpec(key, spec)` compile sans afficher (admin, vérification avant publication).
- `capture(spec, { width, height, time, fx })` rend une image fixe (vignettes, PNG), en tuiles au-delà de la taille maximale du GPU ; `recorder(spec, o)` rend une vidéo image par image.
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

## Scènes Three.js (phase 11)

Three.js ne crée pas son propre contexte : `gl3.js` construit un `WebGLRenderer` sur le contexte WebGL2 du moteur. Chaque image :

1. le moteur dessine les shaders (vues à l'écran et vues `offscreen` des œuvres) ;
2. depuis le crochet `after` (`onAfter` dans `core.js`, par ordre), la scène Three se dessine dans ses propres cibles, avec les œuvres en `THREE.ExternalTexture` (la texture de la vue offscreen, multipasse compris) ;
3. le post-process d'interface (flou de profondeur à l'angle d'or, halation, grain, aberration) produit l'image finale, posée sur le stage par `stage.drawQuad` ;
4. les titres SDF sont dessinés après le post-process (nets) ;
5. le moteur reprend la main (`resetState` de Three, échantillonneurs détachés, `_bindTri`).

Les programmes sont compilés en arrière-plan (`compileAsync`) avant la première image de la scène.

- `threeAllowed()` décide (WebGL2, pas de mouvement réduit, pas de mode économie, appareil correct, réglage `tunnel`). `?lite` / `?three` forcent. Un navigateur automatisé (`navigator.webdriver` : tests, robots) garde l'interface classique sauf avec `?three`.
- Sous 22 images/s pendant 4 s, la page repasse à l'interface classique (`rerender` du routeur).
- Le bundle `public/vendor/three.js` ne contient que les classes de `tools/three-entry.js` ; `test/phase11.test.js` vérifie qu'il reste sous 150 Ko compressés et qu'aucun module ne l'importe statiquement.
- Temps figé (`?freeze=2`) : caméras sans lissage et hasard à graine fixe, pour la régression visuelle.

## Régression visuelle (9.10)

`e2e/visual.spec.js` (projet Playwright `visual`) capture les pages principales avec le temps des shaders figé (`?freeze=2`) et chaque shader de test rendu à t = 2 s, puis les compare aux références de `e2e/__screenshots__/<système>/`.
Les polices ne sont pas dessinées de la même façon sous Windows et sous Linux : chaque système a ses références.

- Une référence absente est créée au premier passage.
- Après un changement voulu : `npx playwright test --project=visual --update-snapshots`, puis vérifier et versionner les images.
- Références Linux (CI) : l'artefact `visual-references` du workflow *Tests*.

## Banc de fidélité Shadertoy (10.4)

`bench/run.js` importe une liste de shaders publics par l'API Shadertoy, les convertit comme l'admin, les rend à un instant fixe (SwiftShader, 320 × 180, t = 3 s) et compare chaque image à sa référence.
Il calcule la part de shaders affichés correctement (objectif 95 %) et signale les régressions.

```bash
export SHADERTOY_KEY=xxxx            # clé gratuite : https://www.shadertoy.com/howto
node bench/run.js --pick 50          # complète bench/shaders.json avec les plus populaires (dont 15 multipasses)
node bench/run.js --update           # premier passage : enregistre les références dans bench/ref/ (à vérifier à l'œil)
node bench/run.js                    # rapport dans bench/out/report.md ; code de sortie 1 si < 95 % ou régression
```

- Les réponses de l'API et les textures sont gardées dans `bench/cache/` : les passages suivants n'ont plus besoin du réseau ni de la clé.
- Options : `--only id1,id2`, `--time 3`, `--size 320x180`, `--gpu` (vrai GPU au lieu de SwiftShader).
- Statuts : conforme, erreur de compilation, image vide, différent de la référence, indisponible (non public via l'API, non compté).
- Les tests (`test/bench.test.js`, `e2e/bench.spec.js`) utilisent une API simulée.

## Variables d'environnement

| Variable | Rôle |
|---|---|
| `PORT`, `HOST` | écoute (défaut 3000, toutes interfaces) |
| `DATA_DIR` | dossier des données (défaut `data/`) |
| `UPLOADS_DIR`, `THUMBS_DIR` | médias et vignettes (défaut `public/uploads`, `public/thumbs`) |
| `ADMIN_PASSWORD` | mot de passe du premier compte `admin` |
| `HTTPS=1` ou `TRUST_PROXY=1` | cookie `Secure` + HSTS ; `TRUST_PROXY` lit `X-Forwarded-For` |
| `PUBLISH_DRY=1` | publication à blanc |
| `SHADERTOY_KEY` | clé API Shadertoy du banc de fidélité |
