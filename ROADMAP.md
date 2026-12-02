# ROADMAP — MetaGLSL

Plan d'amélioration complet du portfolio de shaders, du plus urgent au plus ambitieux.

**Légende**
- Cochez `[x]` une tâche quand elle est terminée.
- Priorité : 🔴 indispensable · 🟠 important · 🟢 bonus
- Effort : **S** = quelques heures · **M** = 1 à 2 jours · **L** = 3 jours ou plus

---

## État actuel (v1)

Ce qui existe déjà :
- **Site public (SPA)** :
  - préchargement, transitions en rideau, smooth scroll, curseur personnalisé ;
  - accueil, pages Travaux, détail et À propos ;
  - moteur WebGL2 compatible Shadertoy, limité à la passe *Image* : un seul contexte WebGL dessine toutes les vues.
- **Admin** :
  - connexion, CRUD des shaders, éditeur avec compilation en direct, import via l'API Shadertoy ;
  - réglages du contenu, sauvegardes automatiques, export et import JSON.
- **Serveur** : Node sans dépendance, stockage dans `data/site.json`.

Limites connues :
- pas de buffers multipass ;
- pas d'upload d'images ;
- SEO faible (tout le rendu se fait côté client) ;
- testé seulement en rendu logiciel, sans GPU.

---

## Phase 1 — Fiabilité et mise en ligne 🔴

Objectif : pouvoir publier le site sans risque.

- [ ] **1.1** 🔴 `S` — **Cookie `Secure`** dès que le site est derrière HTTPS (variable `COOKIE_SECURE=1`) ; ajouter les en-têtes de sécurité : `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Content-Security-Policy`.
- [ ] **1.2** 🔴 `S` — **Protection CSRF** sur les routes `PUT`/`POST` : vérifier l'en-tête `Origin`, ou utiliser un jeton double-submit.
- [ ] **1.3** 🔴 `S` — **Écriture atomique** de `site.json` (fichier temporaire puis `rename`) pour éviter un fichier corrompu en cas de coupure.
- [ ] **1.4** 🔴 `S` — **Validation du schéma** côté serveur : types, longueurs maximales, slugs uniques, `id` présents.
- [ ] **1.5** 🟠 `S` — **Sessions persistantes** (fichier signé ou HMAC) pour rester connecté après un redémarrage du serveur.
- [ ] **1.6** 🔴 `M` — **Dockerfile** + `docker-compose.yml` avec un volume pour `data/` ; guides de déploiement pour Render, Railway et un VPS (Caddy/Nginx).
- [ ] **1.7** 🔴 `S` — **Mot de passe initial via variable d'environnement** (`ADMIN_PASSWORD`) plutôt que `admin` par défaut.
- [ ] **1.8** 🟢 `S` — **Journalisation** des connexions et des enregistrements (`data/logs/`), avec rotation.
- [ ] **1.9** 🔴 `M` — **Tests réels sur GPU** : Chrome, Firefox, Safari (macOS/iOS), Android. Corriger les écarts de précision GLSL (`highp` sur mobile).

**Fin de phase** : site déployé en HTTPS, admin sécurisée, aucune perte de données possible.

---

## Phase 2 — Moteur de shaders complet 🔴

Objectif : afficher n'importe quel shader Shadertoy fidèlement.

- [ ] **2.1** 🔴 `L` — **Buffers A-D (multipass)** : framebuffers flottants (`EXT_color_buffer_float`), double buffering ping-pong, `iChannel` reliés à un buffer, ordre d'exécution A→B→C→D→Image.
- [ ] **2.2** 🟠 `S` — **Onglet Common** géré séparément, plutôt que concaténé au code Image.
- [ ] **2.3** 🟠 `M` — **Réglages par canal** : filtre (`nearest`/`linear`/`mipmap`), wrap (`clamp`/`repeat`), `vflip`.
- [ ] **2.4** 🟠 `M` — **Textures Shadertoy standard intégrées** (bruits gris/RGBA 64 et 256, Organic, Abstract…), recréées procéduralement pour éviter les problèmes de droits.
- [ ] **2.5** 🟢 `S` — **Entrée clavier** (`iChannel` keyboard, texture 256×3).
- [ ] **2.6** 🟢 `M` — **Cubemaps** (`samplerCube`) et **textures 3D** (bruit volumétrique).
- [ ] **2.7** 🟢 `M` — **Webcam et micro** (FFT audio en texture), sur la page détail uniquement, avec demande d'autorisation.
- [ ] **2.8** 🟢 `L` — **Passe Sound** (`mainSound`) rendue dans un `AudioBuffer`, avec un bouton son sur la page détail.
- [ ] **2.9** 🔴 `M` — **Import Shadertoy complet** : passes, entrées et réglages de canaux reconstruits automatiquement.
- [ ] **2.10** 🟢 `M` — **Repli WebGL1** (GLSL ES 1.0) pour les vieux appareils.

**Fin de phase** : 95 % des shaders publics de Shadertoy s'affichent comme sur le site d'origine.

---

## Phase 3 — Performance 🟠

Objectif : 60 images/s sur un portable moyen, rien de cassé sur mobile.

- [ ] **3.1** 🔴 `M` — **Qualité adaptative** : mesure des FPS ; en dessous de 45 i/s, baisse automatique de la résolution (paliers 1 → 0.75 → 0.5), puis remontée progressive.
- [ ] **3.2** 🟠 `M` — **Budget de rendu** : au-delà de N vues visibles, alterner leur rafraîchissement (30 i/s pour les vignettes, 60 i/s pour le hero).
- [ ] **3.3** 🟠 `M` — **Compilation parallèle** avec `KHR_parallel_shader_compile` (test de `COMPLETION_STATUS`) pour supprimer les saccades.
- [ ] **3.4** 🟠 `S` — **Cache des programmes** entre les pages, sans les détruire à chaque navigation.
- [ ] **3.5** 🟠 `M` — **Vignettes statiques** (image capturée) pour les shaders lourds ; le rendu live ne démarre qu'au survol.
- [ ] **3.6** 🔴 `S` — **Mode économie** : pause quand l'onglet est caché (`visibilitychange`), respect de `prefers-reduced-motion` et de l'économiseur de batterie.
- [ ] **3.7** 🔴 `M` — **Mobile** : désactiver les vues hors écran, réduire le DPR maximal, image fixe pour les shaders marqués « lourds » dans l'admin.
- [ ] **3.8** 🟢 `S` — **Polices auto-hébergées** en `woff2`, avec preload et sous-ensembles de caractères.
- [ ] **3.9** 🟠 `S` — **Minification et compression** (gzip/brotli) côté serveur, `Cache-Control` long avec empreinte des fichiers.

**Fin de phase** : Lighthouse Performance ≥ 85 sur desktop ; pas de surchauffe mobile.

---

## Phase 4 — Admin et éditeur de niveau pro 🟠

- [ ] **4.1** 🔴 `M` — **CodeMirror 6** : coloration GLSL, autocomplétion des uniforms, erreurs soulignées dans le code, recherche/remplacement, repli de blocs.
- [ ] **4.2** 🔴 `M` — **Upload d'images** (textures, couvertures) vers `public/uploads/`, avec redimensionnement et choix dans une médiathèque.
- [ ] **4.3** 🟠 `M` — **Génération automatique de vignettes** (capture du canvas à t = N s) et d'images Open Graph.
- [ ] **4.4** 🟠 `M` — **Historique par shader** : versions du code, comparaison (diff) et restauration.
- [ ] **4.5** 🔴 `S` — **Brouillon auto** dans `localStorage` pendant l'édition, restauré après un crash.
- [ ] **4.6** 🟢 `M` — **Aperçu « comme sur le site »** : vue carte, vue détail et vue mobile côte à côte.
- [ ] **4.7** 🟢 `L` — **Uniforms personnalisés** (sliders et couleurs définis par commentaires `// @slider`), réglables dans l'admin et sur la page détail.
- [ ] **4.8** 🟢 `M` — **Import en lot** de plusieurs IDs Shadertoy ou d'un utilisateur entier.
- [ ] **4.9** 🟢 `M` — **Annuler/rétablir** global (Ctrl+Z) dans l'admin.
- [ ] **4.10** 🟢 `L` — **Comptes multiples** (rôles admin/éditeur), 2FA TOTP en option.
- [ ] **4.11** 🟢 `M` — **Aperçu avant publication** : lien privé vers le site avec les modifications non enregistrées.

---

## Phase 5 — Expérience visiteur « merveille » 🟠

- [ ] **5.1** 🟠 `L` — **Transitions de page en shader** (dissolution, distorsion) plutôt que le rideau CSS, en mélangeant les deux scènes.
- [ ] **5.2** 🟠 `M` — **Post-process global** : grain, aberration chromatique et distorsion liée à la vitesse de défilement, dans une passe finale.
- [ ] **5.3** 🟢 `L` — **Galerie 3D / mode exploration** : les shaders sur des plans dans l'espace, navigation au drag.
- [ ] **5.4** 🟢 `M` — **Mode « démo »** : enchaînement automatique plein écran (type économiseur d'écran), musique optionnelle.
- [ ] **5.5** 🟢 `M` — **Sound design** discret (survol, clic, transition), coupé par défaut, avec un bouton.
- [ ] **5.6** 🟠 `M` — **Partage** : lien vers un instant précis (`?t=12.5`), capture PNG haute résolution, export vidéo/GIF (`MediaRecorder`).
- [ ] **5.7** 🟢 `M` — **Mode « Laboratoire »** sur la page détail : éditer le code en direct (lecture seule côté serveur), à la manière de Shadertoy.
- [ ] **5.8** 🟢 `S` — **Recherche** et tri (date, popularité, technique).
- [ ] **5.9** 🟢 `M` — **Likes et compteur de vues**, stockés côté serveur et anonymes.
- [ ] **5.10** 🟢 `M` — **Séries / collections** pour regrouper des shaders.
- [ ] **5.11** 🟢 `M` — **Page « Process »** : making-of, étapes intermédiaires d'un shader avec curseur avant/après.

---

## Phase 6 — SEO, accessibilité, international 🟠

- [ ] **6.1** 🔴 `M` — **Pré-rendu HTML côté serveur** de chaque route (titre, description, contenu) ; l'application JS prend ensuite le relais.
- [ ] **6.2** 🔴 `S` — **Balises Open Graph / Twitter** par shader (avec la vignette générée en 4.3), `sitemap.xml`, `robots.txt`, données structurées `CreativeWork`.
- [ ] **6.3** 🔴 `M` — **Accessibilité** : navigation clavier complète, focus visible, `aria-label` sur les contrôles, alternative texte aux shaders, contrastes. Objectif WCAG AA.
- [x] **6.4** 🟢 `L` — **Bilingue EN/NO** : textes du site et des shaders traduisibles dans l'admin, anglais à `/`, norvégien à `/no/…`, sélecteur EN / NO, `hreflang`, détection de la langue du navigateur.
- [ ] **6.5** 🟠 `S` — **Page 404 et erreurs WebGL** soignées, avec un repli élégant (gradient ou vidéo pré-enregistrée).
- [ ] **6.6** 🟢 `S` — **Analytics sans cookies** (Plausible, Umami, ou compteur maison).

---

## Phase 7 — Qualité du code et outillage 🟢

- [ ] **7.1** 🟠 `S` — **Tests unitaires** : parseur d'erreurs GLSL, slugify, validation de schéma (`node --test`).
- [ ] **7.2** 🟠 `M` — **Tests de bout en bout** avec Playwright : navigation, connexion, création d'un shader, enregistrement, compilation de tous les shaders.
- [ ] **7.3** 🟢 `M` — **CI GitHub Actions** : lint, tests, captures de non-régression visuelle.
- [ ] **7.4** 🟢 `M` — **Découpage en modules ES** (`router`, `scroller`, `cursor`, `pages/*`) et build léger (esbuild) en option.
- [ ] **7.5** 🟢 `S` — **Typage JSDoc + `// @ts-check`** sur le moteur et l'API.
- [ ] **7.6** 🟢 `M` — **Stockage SQLite** (`node:sqlite`) en option, au-delà de quelques centaines de shaders.
- [ ] **7.7** 🟢 `S` — **Documentation développeur** : architecture, ajout d'une page, ajout d'un uniform.

---

## Ordre de réalisation conseillé

- [ ] **Sprint 1 (mise en ligne)** : 1.1 → 1.4, 1.6, 1.7, 3.6, 4.5
- [ ] **Sprint 2 (fidélité Shadertoy)** : 2.1, 2.2, 2.9, 1.9
- [ ] **Sprint 3 (fluidité)** : 3.1, 3.3, 3.5, 3.7
- [ ] **Sprint 4 (confort d'édition)** : 4.1, 4.2, 4.3
- [ ] **Sprint 5 (visibilité)** : 6.1, 6.2, 6.3, 5.6
- [ ] **Sprint 6 (effet waouh)** : 5.1, 5.2, puis les bonus selon les envies

## Indicateurs de réussite

- [ ] ≥ 95 % des shaders Shadertoy importés s'affichent correctement.
- [ ] 60 i/s sur desktop milieu de gamme ; ≥ 30 i/s sur un smartphone récent.
- [ ] Lighthouse : Performance ≥ 85, Accessibilité ≥ 95, SEO ≥ 95.
- [ ] Ajout d'un shader en moins de 2 minutes depuis l'admin.
- [ ] Aucune perte de données : sauvegardes automatiques, écriture atomique, brouillons restaurables.
