# ROADMAP — MetaGLSL

Plan d'amélioration du portfolio de shaders, du plus urgent au plus ambitieux.
Mis à jour le 2 décembre 2026.

**Légende**
- Cochez `[x]` une tâche quand elle est terminée.
- Priorité : 🔴 indispensable · 🟠 important · 🟢 bonus
- Effort : **S** = quelques heures · **M** = 1 à 2 jours · **L** = 3 jours ou plus

---

## État actuel (v2.0)

**Organisation choisie**
- **Site public** : statique, en anglais seul, publié gratuitement sur GitHub Pages.
  Adresse : https://metaglsl3.github.io/metaglsl/ (dépôt `MetaGLSL3/metaglsl`).
- **Admin** : reste sur votre PC (`node server.js`). Rien n'est exposé sur Internet ; il est prêt à l'être (voir `DEPLOY.md`).
- **Publication** : bouton **Publier** dans l'admin (build, vérifications, commit, push, suivi jusqu'à la mise en ligne).

**Vérifications automatiques** : 21 tests unitaires et API (`npm test`), 16 tests de bout en bout desktop + mobile (`npm run test:e2e`), vérification des types (`npm run typecheck`), le tout relancé par GitHub Actions à chaque push.

**Ce qui reste à faire de votre côté**
1. Tester sur Firefox, Safari (Mac, iPhone) et un téléphone Android (1.7).
2. Si vous le souhaitez : acheter un nom de domaine (1.8) et créer un compte GoatCounter (4.8) — guides dans le README.
3. Lancer Lighthouse dans Chrome (F12 → Lighthouse) pour mesurer les scores (indicateurs ci-dessous).

---

## Phase 1 — Fiabilité et publication 🔴

Objectif : ne jamais perdre de travail, et publier en un clic.

- [x] **1.1** 🔴 `S` — **Écriture atomique** de `site.json` (fichier temporaire puis `rename`) pour éviter un fichier corrompu en cas de coupure.
- [x] **1.2** 🔴 `S` — **Brouillon auto** dans `localStorage` pendant l'édition d'un shader, restauré après une fermeture ou un crash.
- [x] **1.3** 🔴 `M` — **Bouton « Publier » dans l'admin** : génère `docs/`, commit et push vers GitHub, avec retour d'état (en cours / en ligne / erreur). Sans co-auteur ni mention d'IA dans les commits.
- [x] **1.4** 🟠 `S` — **Brouillons vraiment privés** : stocker les brouillons dans un fichier ignoré par git (`data/drafts.json`) pour qu'ils ne soient plus visibles dans le dépôt public.
- [x] **1.5** 🟠 `S` — **Validation du schéma** à l'enregistrement : types, longueurs maximales, slugs uniques, `id` présents.
- [x] **1.6** 🟠 `S` — **Vérification avant publication** : refuser de publier si un shader publié ne compile pas, ou si un fichier sensible apparaîtrait dans le commit.
- [ ] **1.7** 🔴 `M` — **Tests réels sur carte graphique** : Chrome, Firefox, Safari (macOS/iOS), Android. Corriger les écarts de précision GLSL (`highp` sur mobile).
  - [x] Chrome sur Windows avec une vraie carte graphique (NVIDIA GeForce GT 1030, Direct3D 11) : site, multipass, admin.
  - [x] `precision highp` forcé dans toutes les passes ; repli WebGL1 vérifié (multipass compris).
  - [x] Tests automatiques en profil mobile (Pixel 7) avec Playwright.
  - [ ] Firefox, Safari (macOS et iOS) et un vrai téléphone Android : **à faire par vous**, ces appareils ne sont pas disponibles ici.
- [ ] **1.8** 🟢 `S` — **Nom de domaine personnel** (ex. `metaglsl.com`) : fichier `CNAME` via `--domain`, configuration DNS, HTTPS automatique de GitHub.
  - [x] Champ « Nom de domaine » dans l'admin (Publication → Réglages) ; `CNAME`, adresses canoniques et sitemap suivent le domaine.
  - [x] Guide pas à pas dans le README (enregistrements DNS, HTTPS).
  - [ ] Acheter le domaine et créer les enregistrements DNS : **à faire par vous** (achat à votre nom).

**Fin de phase** : on modifie dans l'admin, on clique sur « Publier », le site est à jour en deux minutes, sans risque.

---

## Phase 2 — Moteur de shaders complet 🔴

Objectif : afficher n'importe quel shader Shadertoy fidèlement.

- [x] **2.1** 🔴 `L` — **Buffers A-D (multipass)** : framebuffers flottants (`EXT_color_buffer_float`), double buffering ping-pong, `iChannel` reliés à un buffer, ordre d'exécution A→B→C→D→Image.
- [x] **2.2** 🔴 `S` — **Onglet Common** géré séparément, plutôt que concaténé au code Image.
- [x] **2.3** 🔴 `M` — **Import Shadertoy complet** : passes, entrées et réglages de canaux reconstruits automatiquement.
- [x] **2.4** 🟠 `M` — **Réglages par canal** : filtre (`nearest`/`linear`/`mipmap`), wrap (`clamp`/`repeat`), `vflip`.
- [x] **2.5** 🟠 `M` — **Textures Shadertoy standard intégrées** (bruits gris/RGBA 64 et 256, Organic, Abstract…), recréées procéduralement pour éviter les problèmes de droits.
- [x] **2.6** 🟢 `S` — **Entrée clavier** (`iChannel` keyboard, texture 256×3).
- [x] **2.7** 🟢 `M` — **Cubemaps** (`samplerCube`) et **textures 3D** (bruit volumétrique).
- [x] **2.8** 🟢 `M` — **Webcam et micro** (FFT audio en texture), sur la page détail uniquement, avec demande d'autorisation.
  - Testé sans vraie caméra ni vrai micro (navigateur sans périphérique) : à essayer une fois avec les vôtres.
- [x] **2.9** 🟢 `L` — **Passe Sound** (`mainSound`) rendue dans un `AudioBuffer`, avec un bouton son sur la page détail.
- [x] **2.10** 🟢 `M` — **Repli WebGL1** (GLSL ES 1.0) pour les vieux appareils.

**Fin de phase** : 95 % des shaders publics de Shadertoy s'affichent comme sur le site d'origine.

---

## Phase 3 — Performance 🟠

Objectif : 60 images/s sur un portable moyen, rien de cassé sur mobile.

- [x] **3.1** 🔴 `S` — **Mode économie** : pause quand l'onglet est caché (`visibilitychange`), respect de `prefers-reduced-motion` et de l'économiseur de batterie.
- [x] **3.2** 🔴 `M` — **Qualité adaptative** : mesure des FPS ; en dessous de 45 i/s, baisse automatique de la résolution (paliers 1 → 0.75 → 0.5), puis remontée progressive.
- [x] **3.3** 🔴 `M` — **Mobile** : désactiver les vues hors écran, réduire le DPR maximal, image fixe pour les shaders marqués « lourds » dans l'admin.
- [x] **3.4** 🟠 `M` — **Vignettes statiques** (image capturée) pour les shaders lourds ; le rendu live ne démarre qu'au survol.
- [x] **3.5** 🟠 `M` — **Compilation parallèle** avec `KHR_parallel_shader_compile` (test de `COMPLETION_STATUS`) pour supprimer les saccades.
- [x] **3.6** 🟠 `M` — **Budget de rendu** : au-delà de N vues visibles, alterner leur rafraîchissement (30 i/s pour les vignettes, 60 i/s pour le hero).
- [x] **3.7** 🟠 `S` — **Cache des programmes** entre les pages, sans les détruire à chaque navigation.
- [x] **3.8** 🟠 `S` — **Minification** des fichiers JS/CSS dans `build.js`, avec empreinte dans les noms pour le cache navigateur.
- [x] **3.9** 🟢 `S` — **Polices auto-hébergées** en `woff2`, avec preload et sous-ensembles de caractères.

**Fin de phase** : Lighthouse Performance ≥ 85 sur desktop ; pas de surchauffe sur mobile.

---

## Phase 4 — Visibilité et partage 🟠

Objectif : un bel aperçu quand on partage un lien, et un bon référencement.

- [x] **4.1** 🔴 `M` — **Vignettes générées automatiquement** (capture du canvas à t = N s), enregistrées en image dans `docs/`.
- [x] **4.2** 🔴 `S` — **Balises Open Graph / Twitter (X)** par page, avec la vignette du shader, dans `build.js`.
- [x] **4.3** 🔴 `M` — **Pré-rendu du contenu** dans chaque page générée (titre, texte, liste des shaders) : lisible par Google même sans JavaScript.
- [x] **4.4** 🔴 `S` — **`sitemap.xml`, `robots.txt`** et données structurées `CreativeWork`, générés par `build.js`.
- [x] **4.5** 🔴 `M` — **Accessibilité** : navigation clavier complète, focus visible, `aria-label` sur les contrôles, alternative texte aux shaders, contrastes. Objectif WCAG AA.
- [x] **4.6** 🟠 `M` — **Partage** : lien vers un instant précis (`?t=12.5`), capture PNG haute résolution, export vidéo/GIF (`MediaRecorder`).
- [x] **4.7** 🟠 `S` — **Repli élégant sans WebGL** : vignette ou dégradé à la place du shader, avec un message.
- [ ] **4.8** 🟢 `S` — **Statistiques de visite sans cookies** (GoatCounter ou Plausible, compatibles avec un site statique).
  - [x] Intégration GoatCounter : comptage à chaque changement de page, activé par un simple code dans l'admin.
  - [ ] Créer le compte gratuit sur goatcounter.com et saisir le code : **à faire par vous** (voir README).

---

## Phase 5 — Admin et éditeur de niveau pro 🟠

- [x] **5.1** 🔴 `M` — **CodeMirror 6** : coloration GLSL, autocomplétion des uniforms, erreurs soulignées dans le code, recherche/remplacement, repli de blocs.
- [x] **5.2** 🔴 `M` — **Upload d'images** (textures, couvertures) vers `public/uploads/`, avec redimensionnement et médiathèque ; copiées dans `docs/` à la publication.
- [x] **5.3** 🟠 `M` — **Historique par shader** : versions du code, comparaison (diff) et restauration.
- [x] **5.4** 🟠 `S` — **Interface de l'admin en anglais** (option), pour être cohérente avec le site.
- [x] **5.5** 🟢 `M` — **Aperçu « comme sur le site »** : vue carte, vue détail et vue mobile côte à côte.
- [x] **5.6** 🟢 `L` — **Uniforms personnalisés** (sliders et couleurs définis par commentaires `// @slider`), réglables dans l'admin et sur la page détail.
- [x] **5.7** 🟢 `M` — **Import en lot** de plusieurs IDs Shadertoy ou d'un utilisateur entier.
  - La conversion est testée avec une réponse Shadertoy simulée ; un essai réel demande votre clé API.
- [x] **5.8** 🟢 `M` — **Annuler/rétablir** global (Ctrl+Z) dans l'admin.

---

## Phase 6 — Expérience visiteur « merveille » 🟠

- [x] **6.1** 🟠 `L` — **Transitions de page en shader** (dissolution, distorsion) plutôt que le rideau CSS, en mélangeant les deux scènes.
- [x] **6.2** 🟠 `M` — **Post-process global** : grain, aberration chromatique et distorsion liée à la vitesse de défilement, dans une passe finale.
- [x] **6.3** 🟢 `L` — **Galerie 3D / mode exploration** : les shaders sur des plans dans l'espace, navigation au drag.
- [x] **6.4** 🟢 `M` — **Mode « démo »** : enchaînement automatique plein écran (type économiseur d'écran), musique optionnelle.
- [x] **6.5** 🟢 `M` — **Sound design** discret (survol, clic, transition), coupé par défaut, avec un bouton.
- [x] **6.6** 🟢 `M` — **Mode « Laboratoire »** sur la page détail : modifier le code en direct dans le navigateur du visiteur, à la manière de Shadertoy.
- [x] **6.7** 🟢 `S` — **Recherche** et tri (date, technique).
- [x] **6.8** 🟢 `M` — **Séries / collections** pour regrouper des shaders.
- [x] **6.9** 🟢 `M` — **Page « Process »** : making-of, étapes intermédiaires d'un shader avec curseur avant/après.

---

## Phase 7 — Qualité du code et outillage 🟢

- [x] **7.1** 🟠 `S` — **Tests unitaires** : parseur d'erreurs GLSL, slugify, validation de schéma, `build.js` (`node --test`).
- [x] **7.2** 🟠 `M` — **Tests de bout en bout** avec Playwright : navigation, connexion, création d'un shader, enregistrement, publication, compilation de tous les shaders.
- [x] **7.3** 🟢 `M` — **GitHub Actions** : tests à chaque push ; option de génération de `docs/` côté GitHub plutôt que sur le PC.
- [x] **7.4** 🟢 `M` — **Découpage en modules ES** (`router`, `scroller`, `cursor`, `pages/*`) et build léger (esbuild) en option.
- [x] **7.5** 🟢 `S` — **Typage JSDoc + `// @ts-check`** sur le moteur et l'API.
- [x] **7.6** 🟢 `S` — **Documentation développeur** : architecture, ajout d'une page, ajout d'un uniform.

---

## Plus tard — seulement si l'admin passe en ligne

Inutile tant que l'admin reste sur votre PC. À faire avant de l'exposer sur Internet.

- [x] **L.1** 🔴 `S` — Cookie `Secure` derrière HTTPS et en-têtes de sécurité (`Content-Security-Policy`, `X-Frame-Options`…).
- [x] **L.2** 🔴 `S` — Protection CSRF sur les routes `PUT`/`POST`.
- [x] **L.3** 🔴 `S` — Mot de passe initial via variable d'environnement (`ADMIN_PASSWORD`).
- [x] **L.4** 🟠 `S` — Sessions persistantes après un redémarrage du serveur.
- [x] **L.5** 🟠 `M` — Dockerfile + guide de déploiement (VPS, Oracle Cloud Free) : `Dockerfile` et `DEPLOY.md`.
  - Non construit sur ce PC (Docker n'y est pas installé) ; le serveur lui-même est testé avec les mêmes variables d'environnement.
- [x] **L.6** 🟢 `S` — Compression gzip/brotli côté serveur, journalisation des connexions.
- [x] **L.7** 🟢 `L` — Comptes multiples (rôles admin/éditeur), 2FA ; likes et compteur de vues.

---

## Ordre de réalisation conseillé

- [x] **Sprint 1 (sérénité)** : 1.1, 1.2, 1.3, 1.4, 3.1
- [ ] **Sprint 2 (fidélité Shadertoy)** : 2.1, 2.2, 2.3 faits ; reste la partie appareils de 1.7
- [x] **Sprint 3 (fluidité)** : 3.2, 3.3, 3.4, 3.5
- [x] **Sprint 4 (visibilité)** : 4.1, 4.2, 4.3, 4.4, 4.5
- [x] **Sprint 5 (confort d'édition)** : 5.1, 5.2, 5.3
- [x] **Sprint 6 (effet waouh)** : 6.1, 6.2, puis tous les bonus

## Indicateurs de réussite

- [x] Publication en un clic depuis l'admin, en ligne en moins de 3 minutes.
- [ ] ≥ 95 % des shaders Shadertoy importés s'affichent correctement — *à mesurer avec votre clé API sur un échantillon de shaders ; tout ce que Shadertoy propose est géré sauf la passe « Cube A » et les entrées vidéo/musique.*
- [ ] 60 i/s sur un desktop milieu de gamme ; ≥ 30 i/s sur un smartphone récent — *non mesurable ici : le navigateur de test sans écran est plafonné à 30 i/s ; la qualité adaptative baisse la résolution si besoin.*
- [ ] Lighthouse : Performance ≥ 85, Accessibilité ≥ 95, SEO ≥ 95 — *à lancer dans Chrome (F12 → Lighthouse) sur le site en ligne.*
- [ ] Un lien partagé sur X affiche la vignette et le titre du shader — *balises Open Graph / Twitter et vignettes en place ; à confirmer en partageant un lien.*
- [x] Ajout d'un shader en moins de 2 minutes depuis l'admin (import Shadertoy : quelques secondes).
- [x] Aucune perte de données : sauvegardes automatiques, écriture atomique, brouillons restaurables.
