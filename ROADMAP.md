# ROADMAP — MetaGLSL

Plan d'amélioration du portfolio de shaders, du plus urgent au plus ambitieux.
Mis à jour le 3 décembre 2026 (phases 8 à 10 : UI/UX, design et FX, multipasse ; phase 11 : direction artistique et scène Three.js).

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

## Phase 8 — UI/UX du site et de l'admin 🟠

Objectif : un site qu'on comprend sans réfléchir et un admin où l'on reste dans le flux de création.

**Site public**
- [x] **8.1** 🔴 `M` — **Système de design** : échelles d'espacement, de typographie, de rayons, de durées et de courbes d'animation en variables CSS, partagées par le site et l'admin. Remplacer les valeurs codées en dur dans `style.css` et `admin.css`.
- [x] **8.2** 🔴 `M` — **États de chargement honnêtes** : un chargeur qui suit la vraie progression de compilation (`KHR_parallel_shader_compile`), des cartes squelettes, aucun flash de canvas noir. Si un shader échoue sur l'appareil du visiteur, sa vignette reste affichée avec un badge discret.
- [x] **8.3** 🟠 `S` — **Shader précédent / suivant** sur la page détail, avec le programme suivant compilé à l'avance pour un passage instantané.
- [x] **8.4** 🟠 `M` — **Mobile soigné** :
  - glisser à gauche ou à droite pour changer de shader ;
  - panneaux Tweak et Laboratoire en feuille glissante depuis le bas ;
  - respect des encoches (`safe-area-inset`) ;
  - plein écran en paysage (verrouillage de l'orientation, sinon plein écran simulé).

  Testé dans l'émulation Pixel 7 de Playwright.
  - [ ] Essai sur un vrai téléphone (encoche, rotation en plein écran) — *demande votre appareil.*
- [x] **8.5** 🟠 `S` — **Accessibilité, suite** :
  - annonce du changement de page aux lecteurs d'écran (`aria-live`) ;
  - focus replacé après chaque transition ;
  - fondu simple à la place des transitions shader quand `prefers-reduced-motion` est actif.
- [x] **8.6** 🟢 `S` — **Couleur d'accent par shader** : la teinte dominante de la vignette colore l'interface de sa page détail. Elle est calculée dans l'admin à chaque capture de vignette (modifiable à la main) ; le build vérifie le contraste AA et éclaircit la teinte si besoin.

**Admin**
- [x] **8.7** 🔴 `M` — **Éditeur en écran partagé** : code et aperçu côte à côte, séparation redimensionnable. L'aperçu peut s'ouvrir dans une seconde fenêtre (deuxième écran) et suit les modifications en direct.
- [x] **8.8** 🟠 `S` — **Contrôles de l'aperçu** :
  - pause, curseur de temps, image par image, remise à zéro de `iFrame` ;
  - formats 16:9, 1:1 et 9:16 (réseaux sociaux) ;
  - compteur d'images/s.
- [x] **8.9** 🟠 `S` — **Palette de commandes** (`Ctrl+K`) : ouvrir un shader, changer d'onglet, publier, basculer la langue.
- [x] **8.10** 🟢 `S` — **États vides et premier lancement** : écran d'accueil guidé quand il n'y a encore aucun shader (importer, créer, régler le site), messages d'erreur avec une action proposée.

**Fin de phase** : un nouveau visiteur trouve play, plein écran et shader suivant sans aide ; on édite un shader sans jamais quitter l'aperçu des yeux.

---

## Phase 9 — Qualité du design et des FX 🟠

Objectif : une image irréprochable (pas de bandes de couleur, pas d'escalier) et des effets qui servent les shaders au lieu de les couvrir.

- [x] **9.1** 🔴 `S` — **Anti-banding** : tramage par bruit bleu dans la passe finale. Il supprime les bandes visibles dans les dégradés sombres, fréquents sur ce fond noir.
- [x] **9.2** 🔴 `M` — **Chaîne de couleur maîtrisée** : passages linéaire / sRGB corrects dans le post-process, tone mapping (ACES ou AgX) en option pour les buffers flottants.
- [x] **9.3** 🟠 `M` — **Bloom de qualité** (Kawase double filtre : réduction puis agrandissement), réglable dans le post-process global.
- [x] **9.4** 🟠 `M` — **Post-process par shader** : grain, aberration, bloom, vignette et étalonnage réglables shader par shader dans l'admin, en plus du réglage global. Option « aucun effet » pour les pièces qui doivent rester pures.
- [x] **9.5** 🟠 `M` — **Étalonnage par LUT 3D** : import d'un fichier `.cube` pour donner une couleur cohérente à tout le portfolio.
- [x] **9.6** 🟠 `M` — **Bibliothèque de transitions** : 3 ou 4 transitions shader au choix :
  - dissolution actuelle ;
  - déplacement guidé par la luminance de la page qui part ;
  - ondulation ;
  - tri de pixels.

  Choix aléatoire ou fixé par paire de pages, calé sur le sound design.
- [x] **9.7** 🟠 `S` — **Micro-interactions** :
  - les vignettes réagissent à la souris au survol (`iMouse` avec inertie) ;
  - boutons magnétiques ;
  - audit des durées et courbes d'animation pour qu'elles parlent toutes la même langue (8.1).
- [x] **9.8** 🟢 `M` — **Typographie vivante** : polices variables, échelle fluide, titres révélés au défilement. Tenir le budget de 60 i/s.
  - [ ] Mesure des 60 i/s sur votre machine — *le navigateur de test sans écran est plafonné à 30 i/s.*
- [x] **9.9** 🟢 `M` — **Exports haute qualité** :
  - PNG 4K et plus, par rendu en tuiles au-delà de la taille du canvas ;
  - vidéo rendue image par image à cadence fixe, plutôt qu'enregistrée en temps réel : aucune image sautée ;
  - flou de mouvement par accumulation en option.
- [x] **9.10** 🟢 `S` — **Tests de régression visuelle** : captures Playwright des pages et de chaque shader à un instant fixe, comparées à des références avec tolérance. Lancés dans GitHub Actions.
  - Références par système (`e2e/__screenshots__/win32` et `linux`) ; une police changée est bien détectée.

**Fin de phase** : aucune bande visible dans les dégradés sombres ; chaque shader a le traitement qu'il mérite ; un export 4K est imprimable.

---

## Phase 10 — Multipasse complet 🔴

Objectif : tenir l'indicateur « ≥ 95 % des shaders Shadertoy » et rendre les shaders multipasses aussi faciles à déboguer qu'à afficher.

Déjà en place avant cette phase : Common, Buffers A à D, Image, Sound, clavier, cubemaps et textures 3D intégrées, webcam, micro, repli WebGL1.

**Fidélité Shadertoy**
- [x] **10.1** 🔴 `L` — **Passe Cube A** : rendu des 6 faces avec `mainCubemap(out vec4, in vec2, in vec3 rayOri, in vec3 rayDir)`, utilisable comme `iChannel` (`samplerCube`) dans les autres passes, avec double buffering. C'est la dernière passe Shadertoy non gérée.
- [x] **10.2** 🔴 `M` — **Entrées vidéo et musique** :
  - vidéo de la médiathèque comme texture ;
  - fichier audio avec spectre et forme d'onde en texture 512×2, comme le micro.

  À l'import, une vidéo ou une musique Shadertoy (non copiable) est remplacée par un média de votre choix, avec un avertissement.
- [x] **10.3** 🔴 `M` — **Comportement exact des buffers** :
  - contenu conservé (copié) au redimensionnement de la fenêtre, au lieu d'être effacé ;
  - `iChannelTime` et `iChannelResolution` justes pour tous les types d'entrée ;
  - mipmaps des buffers régénérées à chaque image quand le filtre l'exige ;
  - cas limite d'un buffer qui se lit lui-même et lit un autre buffer.
- [x] **10.4** 🟠 `M` — **Banc de fidélité** : une liste d'environ 50 shaders Shadertoy publics, multipasses compris, importés par l'API, rendus à un instant fixe et comparés à des captures de référence. Il mesure automatiquement l'indicateur des 95 % et signale les régressions.
  - Outil `npm run bench` en place et testé avec une API simulée ; liste de départ de 17 shaders connus (voir DEVELOPMENT.md).
  - [ ] Compléter la liste à 50 (`node bench/run.js --pick 50`), enregistrer les références (`--update`) puis lancer le banc — *demande votre clé API Shadertoy.*

**Déboguer et comprendre**
- [x] **10.5** 🟠 `M` — **Graphe des passes dans l'admin** : schéma des passes et de leurs liaisons (A → B → Image). Il détecte un buffer jamais lu ou une entrée vide, et affiche le temps GPU de chaque passe (`EXT_disjoint_timer_query_webgl2` quand disponible).
- [x] **10.6** 🟠 `S` — **Vue de débogage** dans l'aperçu :
  - afficher n'importe quel buffer au lieu de l'Image ;
  - isoler un canal R, G, B ou A ;
  - remettre à l'échelle les valeurs hors de 0 à 1 (buffers flottants).
- [x] **10.7** 🟠 `S` — **Remise à zéro et pas à pas** : vider les buffers (`iFrame = 0`), avancer d'une image, dans l'admin et dans le Laboratoire.

**Performance multipasse**
- [x] **10.8** 🟠 `M` — **Résolution par buffer** : un buffer peut tourner à demi-résolution. Un buffer statique (calculé une seule fois, par exemple une table de bruit) n'est plus recalculé. La qualité adaptative tient compte du coût de toutes les passes.
- [x] **10.9** 🟠 `S` — **Garde-fous mobile** : détection des appareils sans buffers flottants rendables, repli en demi-précision avec avertissement dans l'admin, image fixe automatique si le rendu est faux.

**Visiteurs et échanges**
- [x] **10.10** 🟢 `M` — **Laboratoire multipasse** : sur la page détail, le Laboratoire passe à CodeMirror avec un onglet par passe ; aujourd'hui il n'édite que l'Image.
- [x] **10.11** 🟢 `S` — **Export vers Shadertoy** : copier un shader multipasse dans un format prêt à recoller sur Shadertoy (passes, entrées, réglages de canaux).
- [x] **10.12** 🟢 `L` — **Au-delà de Shadertoy** : plus de 4 buffers, sorties multiples par passe (MRT), passes à résolution fixe (simulations).

**Fin de phase** : tout ce que Shadertoy propose s'affiche ; un bug dans un buffer se trouve en quelques secondes grâce au graphe et à la vue de débogage.

---

## Phase 11 — Direction artistique et scène Three.js 🟠

Objectif : un site qui ressemble à vos shaders. Aujourd'hui l'interface est une belle vitrine neutre autour des œuvres ; demain, elle sera taillée dans la même matière qu'elles.

Votre signature, telle qu'elle ressort de vos 89 shaders, sert de cahier des charges :
- **les zooms infinis log-polaires** et log-sphériques (1124 A, 1125 A, la série 1130) ;
- **les tunnels**, du marbre vert au bunker de béton ;
- **les fractales géométriques** : Sierpinski, KIFS, Apollonius, arbre de Pythagore, fougère de Barnsley ;
- **la matière organique** : UFO, cerveau, litchi, artères ;
- **les palettes braise, infrarouge et nacre** sur un noir profond, le tone mapping ACES, le grain ;
- **la profondeur de champ à l'angle d'or** (2,39996) de vos passes de flou ;
- **le code golfé**, dense comme une gravure, et la numérotation par date (« 1130 A ») qui fait de l'ensemble un catalogue.

Trois règles pour toute la phase :
- l'œuvre reste la vedette : l'interface en est l'écho, jamais le décor ;
- chaque effet a un repli sobre (pas de WebGL2, appareil faible, `prefers-reduced-motion`) ;
- le DOM reste la vérité : liens, titres et textes restent du vrai HTML, la scène 3D se pose dessus.

**Fondations**
- [x] **11.1** 🔴 `M` — **Direction artistique écrite** : une page `DESIGN.md` avec un moodboard tiré de vos propres vignettes, et des tokens de couleur en OKLCH :
  - noir de scène ;
  - braise, ambre, infrarouge, nacre ;
  - vert de marbre et bleu glacier en contrepoint.

  Tokens de matière : grain, halo, verre. Ils remplacent les couleurs libres de `tokens.css`, partagés par le site, l'admin et les shaders d'interface (uniforms communs).
  - Fait : `DESIGN.md` (moodboard tiré des 89 shaders de votre export, palette, matière, typographie, mouvement, règles) ; couleurs de marque en hex et OKLCH ; `--bg` et `--fg` en découlent ; `brand.js` les donne aux scènes 3D.
- ~~**11.2** 🔴 `L` — **Intégration de Three.js** : chargée seulement sur les pages qui en ont besoin (accueil, exploration), allégée par esbuild (seuls les modules utilisés), vendue avec le site (pas de CDN).~~ **Retiré à votre demande** (3 décembre 2026) : Explore est refait en visionneuse rapide, sans 3D ; Three.js n'est plus chargé.
  - Pont avec `ShaderStage` : vos shaders Shadertoy deviennent des **textures vivantes** dans la scène Three (même contexte WebGL2, rendu dans une cible partagée), multipasses compris.
  - Un seul `requestAnimationFrame` et une seule qualité adaptative pour les deux moteurs.
  - Fait : Three.js r187 réduit aux classes utilisées (132 Ko compressés), `THREE.ExternalTexture` sur les vues offscreen du moteur, programmes compilés en arrière-plan avant la première image.
- [x] **11.3** 🟠 `S` — **Palette automatique par œuvre** : à la capture de la vignette, l'admin extrait 3 à 5 teintes (plus seulement l'accent de 8.6). Elles pilotent la lumière, le halo et la typographie de la page de l'œuvre.

**La scène d'accueil**
- ~~**11.4** 🔴 `L` — **Le Tunnel** : l'accueil devient une descente dans un tunnel, en écho à vos tunnels.~~ **Retiré à votre demande** (3 décembre 2026) : l'accueil garde son grand shader en fond. La disposition « tunnel » reste dans Explore.
  - Les œuvres tapissent les parois, chacune sur un anneau, dans l'ordre du catalogue.
  - Le défilement pilote la profondeur, avec inertie ; la caméra roule légèrement dans les courbes, comme dans 1130 H.
  - La lumière de l'anneau le plus proche éclaire les parois et l'interface.
  - Clic sur une œuvre : la caméra plonge dedans et la page détail s'ouvre sans coupure (11.6).
- ~~**11.5** 🟠 `M` — **Trois agencements du catalogue**, avec un morphing entre eux :~~ **Retiré à votre demande** (3 décembre 2026) : Explore est refait en visionneuse rapide, sans 3D ; Three.js n'est plus chargé.
  - **grille** : lecture rapide ;
  - **spirale à l'angle d'or** (phyllotaxie, votre 2,39996) ;
  - **tunnel**.

  Les œuvres glissent d'une forme à l'autre en gardant leur rendu vivant.
- [x] **11.6** 🟠 `L` — **Transition signature « zoom infini »** : passer d'une page à l'autre par un zoom log-polaire (effet Droste) où la page d'arrivée apparaît au cœur de la page de départ. Elle rejoint la bibliothèque de transitions (9.6) comme transition par défaut.

**Matière et lumière**
- ~~**11.7** 🟠 `M` — **Cartes en verre taillé** : les vignettes sont posées derrière un verre facetté (réfraction, dispersion chromatique, reflets), dans l'esprit des gemmes de 1202 A. Au survol, la facette s'aligne et l'œuvre apparaît nette.~~ **Retiré à votre demande** (3 décembre 2026) : Explore est refait en visionneuse rapide, sans 3D ; Three.js n'est plus chargé.
- [x] **11.8** 🟠 `M` — **L'œuvre éclaire l'interface** : la couleur et la luminosité moyennes de l'image en cours, lues chaque image sur une réduction 1×1, deviennent une vraie lumière. Elle colore les bords des panneaux, le texte et l'ombre portée des titres, et pulse avec l'œuvre.
- ~~**11.9** 🟢 `M` — **Curseur lampe torche** : sur l'accueil et l'exploration, la page est dans la pénombre et le curseur l'éclaire. On voit la poussière dans le faisceau, comme dans 1129 A2. Au clavier et sur mobile, la lumière suit l'élément actif.~~ **Retiré à votre demande** (3 décembre 2026) : Explore est refait en visionneuse rapide, sans 3D ; Three.js n'est plus chargé.

**Typographie et code**
- ~~**11.10** 🟠 `M` — **Titres en matière** : les grands titres (Instrument Serif) sont aussi dessinés dans la scène, en texte SDF. Selon l'œuvre en cours, ils se dissolvent, se réfractent ou prennent la palette de l'œuvre. Le titre HTML reste en dessous pour les lecteurs d'écran et le référencement.~~ **Retiré à votre demande** (3 décembre 2026) : Explore est refait en visionneuse rapide, sans 3D ; Three.js n'est plus chargé.
- [x] **11.11** 🟠 `S` — **Le code comme ornement** : sur la page détail, le code golfé de l'œuvre s'écrit caractère par caractère, en JetBrains Mono, au rythme de la vraie compilation (8.2). Les mots-clés s'allument, puis le code s'efface quand l'image apparaît. Le code fait partie de l'œuvre.
- [x] **11.12** 🟢 `M` — **Police d'affichage variable** : une police libre (OFL) à axes (graisse, largeur, contraste optique) pour les grands titres, hébergée avec le site et réduite aux caractères utiles. Les axes respirent avec le défilement et, si la musique est activée, avec le son.
  - Fait : Fraunces (par défaut), Bricolage Grotesque et Bodoni Moda hébergées avec le site, au choix dans l'admin (Contenu du site → Expérience), ou les titres d'avant.
  - [ ] Choix de la police — *à faire avec vous : comparez les 3 sur vos propres œuvres dans l'admin.*
- [x] **11.13** 🟢 `S` — **Numéros de catalogue** : les codes « 1130 A » deviennent un élément de mise en page (cartouche, chiffres tabulaires, ligne de temps des séries), comme dans un catalogue raisonné.

**FX d'interface**
- ~~**11.14** 🟠 `M` — **Post-process signature de l'interface**, dans la même chaîne de couleur que les œuvres (9.2) :~~ **Retiré à votre demande** (3 décembre 2026) : Explore est refait en visionneuse rapide, sans 3D ; Three.js n'est plus chargé.
  - flou de profondeur à l'angle d'or sur les plans éloignés ;
  - halation chaude autour des zones claires ;
  - grain de film, légère aberration sur les bords.

  Un profil par page : discret sur la page détail, plus présent sur l'accueil.
- [x] **11.15** 🟢 `S` — **Réactivité au son** : quand la musique (6.4) ou le sound design (6.5) est activé, son spectre pilote la lumière de 11.8, le grain et la respiration de la typographie. Coupé par défaut, comme aujourd'hui.
- [x] **11.16** 🟢 `S` — **Curseur lentille** : au survol d'une œuvre, le curseur devient une petite lentille qui grossit et réfracte l'image en dessous.

**Garde-fous**
- ~~**11.17** 🔴 `M` — **Budget et replis** :~~ **Retiré à votre demande** (3 décembre 2026) : Explore est refait en visionneuse rapide, sans 3D ; Three.js n'est plus chargé.
  - Three.js chargé à la demande, poids ajouté ≤ 150 Ko compressés ;
  - repli automatique sur l'interface actuelle sans WebGL2, sur GPU faible (qualité adaptative), en économie d'énergie ou avec `prefers-reduced-motion` ;
  - un seul contexte WebGL par page ;
  - performance contrôlée par la régression visuelle (9.10) et par une mesure d'images par seconde dans les tests.
- [x] **11.18** 🔴 `S` — **Accessibilité** : Explore (la visionneuse) se parcourt au clavier (flèches, Tab sur les vrais liens) ; l'œuvre active est annoncée (`aria-live`) ; tout le contenu existe en HTML sous la scène ; contrastes vérifiés même sous la lumière dynamique de 11.8.

Testé par `test/phase11.test.js` (budget, jetons, catalogue, palette au build, lumière qui ne colore jamais le texte) et `e2e/site-v4.spec.js` (tunnel au clavier et annoncé, Explore, replis, zoom infini, palette et lumière, code, catalogue, lentille, police, son) ; captures de référence du tunnel et d'Explore (`e2e/visual.spec.js`).

**Fin de phase** : on reconnaît votre style avant même de voir une œuvre ; Explore montre chaque œuvre en grand, instantanément ; rien n'est perdu sur un vieux téléphone ni pour un lecteur d'écran.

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
- [x] **Sprint 7 (fondations v3)** : 8.1, 9.1, 10.3, 9.10 (système de design, anti-banding, buffers exacts, garde-fou visuel)
- [x] **Sprint 8 (multipasse complet)** : 10.1, 10.2, 10.4, 10.6
- [x] **Sprint 9 (confort)** : 8.2, 8.3, 8.7, 8.8, 10.5, 10.7
- [x] **Sprint 10 (finition visuelle)** : 9.2, 9.3, 9.4, 9.6, 8.4, 8.5
- [x] **Sprint 11 (bonus)** : tout le reste des phases 8 à 10
- [x] **Sprint 12 (identité)** : 11.1, 11.3, 11.18 (direction artistique ; Three.js 11.2 et 11.17 retirés)
- [x] **Sprint 13 (la descente)** : 11.6, 11.8, 11.11 (zoom infini, lumière de l'œuvre, code vivant ; le tunnel d'accueil 11.4 a été retiré)
- [x] **Sprint 14 (matière)** : retiré avec la 3D (11.5, 11.7, 11.10, 11.14)
- [x] **Sprint 15 (bonus)** : 11.12, 11.13, 11.15, 11.16 (11.9 retiré)

## Indicateurs de réussite

- [x] Publication en un clic depuis l'admin, en ligne en moins de 3 minutes.
- [ ] ≥ 95 % des shaders Shadertoy importés s'affichent correctement — *à mesurer avec le banc de fidélité (10.4) et votre clé API ; tout ce que Shadertoy propose est désormais géré, Cube A et entrées vidéo / musique compris (vidéo et musique remplacées par vos médias).*
- [ ] 60 i/s sur un desktop milieu de gamme ; ≥ 30 i/s sur un smartphone récent — *non mesurable ici : le navigateur de test sans écran est plafonné à 30 i/s ; la qualité adaptative baisse la résolution si besoin.*
- [ ] Lighthouse : Performance ≥ 85, Accessibilité ≥ 95, SEO ≥ 95 — *à lancer dans Chrome (F12 → Lighthouse) sur le site en ligne.*
- [ ] Un lien partagé sur X affiche la vignette et le titre du shader — *balises Open Graph / Twitter et vignettes en place ; à confirmer en partageant un lien.*
- [x] Ajout d'un shader en moins de 2 minutes depuis l'admin (import Shadertoy : quelques secondes).
- [x] Aucune perte de données : sauvegardes automatiques, écriture atomique, brouillons restaurables.

**Phases 8 à 10**
- [ ] Banc de fidélité (10.4) : ≥ 95 % des 50 shaders de référence conformes, multipasses compris — *à lancer avec votre clé API (`npm run bench`).*
- [x] Aucune bande visible dans un dégradé sombre en 8 bits — *test automatique du moteur : le tramage supprime les paliers du dégradé ; rendu protégé par la régression visuelle 9.10.*
  - [ ] Contrôle à l'œil sur votre écran.
- [x] Shader suivant affiché en moins de 300 ms après le clic (programme compilé à l'avance) — *mesuré par un test : 130 à 220 ms, même en rendu logiciel (SwiftShader).*
- [ ] Un shader à 4 buffers tient 60 i/s sur un desktop milieu de gamme et 30 i/s sur mobile, grâce à la résolution par buffer — *résolution par buffer et qualité adaptative en place ; à mesurer sur vos appareils.*
- [ ] Lighthouse Accessibilité ≥ 95 maintenu après les nouvelles interactions — *à lancer dans Chrome (F12 → Lighthouse) ; annonces, focus et contrastes testés automatiquement.*

**Phase 11**
- [x] ~~Accueil Three.js à 60 i/s~~ sans objet (plus de scène 3D) ; Explore n'a qu'une œuvre en direct à la fois — *repli en place (sous 22 i/s pendant 4 s) ; 22 i/s mesurés en rendu logiciel (SwiftShader) dans les tests ; à mesurer sur vos appareils.*
- [x] Aucune bibliothèque 3D sur le site (Three.js retiré, vérifié par un test).
- [ ] Lighthouse Performance ≥ 85 et Accessibilité ≥ 95 maintenus — *à lancer dans Chrome (F12 → Lighthouse).*
- [x] Toutes les pages restent utilisables au clavier, au lecteur d'écran et avec `prefers-reduced-motion` — *Explore aux flèches et annoncé, repli avec mouvement réduit : testés.*
- [ ] Test à l'aveugle : montrée sans œuvre, l'interface est reconnue comme « la vôtre » par quelqu'un qui connaît vos shaders — *demande une personne.*
