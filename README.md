# MetaGLSL — portfolio de shaders Shadertoy

Site immersif pour exposer vos shaders GLSL en temps réel, avec une page d'administration.

- Site en ligne : https://metaglsl3.github.io/metaglsl/
- Documentation développeur : [DEVELOPMENT.md](DEVELOPMENT.md)
- Mettre l'admin sur un serveur (facultatif) : [DEPLOY.md](DEPLOY.md)
- Suite des travaux : [ROADMAP.md](ROADMAP.md)

## Lancer le site et l'admin

Il faut [Node.js](https://nodejs.org) 18 ou plus récent. Le serveur n'a besoin d'aucun paquet.

```bash
node server.js
```

- Site : http://localhost:3000
- Admin : http://localhost:3000/admin
  - utilisateur **admin**, mot de passe initial **admin** ;
  - changez-le tout de suite dans *Sécurité & sauvegardes*.

Pour un autre port : `PORT=8080 node server.js` (ou `$env:PORT=8080; node server.js` sous PowerShell).

Pour les outils de développement (minification à la publication, tests), lancez une fois `npm install`. Ensuite :

| Commande | Rôle |
|---|---|
| `npm start` | lance le site et l'admin |
| `npm run build` | génère `docs/` à la main (normalement, le bouton *Publier* le fait) |
| `npm test` | tests unitaires et API |
| `npm run test:e2e` | tests dans un vrai navigateur (Chrome) |
| `npm run typecheck` | vérification des types |

## Ajouter un shader Shadertoy

### Import automatique (recommandé)

1. Admin → **Importer depuis Shadertoy**.
2. Deux possibilités :
   - **Fichier JSON exporté** (le plus simple, sans clé, shaders privés compris) : sur Shadertoy, votre profil → *Export* (un shader ou tous), puis choisissez le fichier `.json` dans la fenêtre d'import. Cochez les shaders à garder (filtre, *Tout cocher* / *Tout décocher*) ; ceux déjà présents sont décochés et barrés. Un seul shader s'ouvre dans l'éditeur ; plusieurs arrivent en brouillon.
   - **API** : collez le lien du shader et votre clé API personnelle. Elle est gratuite sur https://www.shadertoy.com/howto ; le shader doit être publié en « Public + API ».
3. Tout est reconstruit automatiquement :
   - les passes (Common, Buffers A à D, Cube A, Image, Sound) ;
   - les entrées de chaque canal et leurs réglages (filtre, wrap, vflip).

   Cochez *Copier les textures* pour les enregistrer dans votre médiathèque.
   Les vidéos et musiques de Shadertoy ne sont pas copiables : choisissez dans la fenêtre d'import une vidéo ou un son de votre médiathèque pour les remplacer.
4. **Valider**, puis **Enregistrer** (`Ctrl+S`).

**Import en lot** : plusieurs liens d'un coup, ou tous les shaders d'un utilisateur. Ils arrivent en brouillon.

### À la main

1. **+ Nouveau shader**, puis collez le code de l'onglet **Image**.
2. Ajoutez d'autres passes avec **+ Passe…**, au-dessus de l'éditeur.
3. Choisissez ce que reçoit chaque `iChannel` : textures, buffers (et chacune de leurs sorties), Cube A, clavier, webcam, micro, cubemap, volume, image, vidéo ou musique de la médiathèque.
4. Réglez chaque buffer si besoin : résolution réduite (50 %, 25 %), taille fixe, ou rendu unique (buffer statique).

L'éditeur :

- compile pendant que vous tapez et souligne les erreurs dans le code ;
- complète les noms (`Ctrl+Espace`), cherche et remplace (`Ctrl+F`) et replie les blocs ;
- garde un brouillon automatique en cas de fermeture ou de plantage ;
- copie le shader au format Shadertoy (une passe par bloc), pour le republier là-bas.

L'aperçu de l'éditeur :

- **pause, image par image, vider les buffers** (`iFrame = 0`), curseur de temps et format (16:9, carré, 9:16…) ;
- **vue de débogage** : afficher n'importe quel buffer, isoler un canal R, G, B ou A, remettre à l'échelle les valeurs hors de 0 à 1 (avec min / max affichés) ;
- **graphe des passes** : qui lit quoi, temps GPU de chaque passe, alertes (buffer jamais lu, entrée vide) ;
- **séparateur réglable** entre le code et l'aperçu, et **aperçu dans une fenêtre séparée** pour un second écran (il suit chaque modification).

### Ce qui est pris en charge

- **Passes** : Image, Common, Buffers A à H (rendu flottant, image précédente disponible, jusqu'à 4 sorties par buffer), Cube A (`mainCubemap`) et Sound (bouton ♪).
- **Uniforms** : `iResolution`, `iTime`, `iTimeDelta`, `iFrame`, `iFrameRate`, `iMouse`, `iDate`, `iSampleRate`, `iChannel0-3`, `iChannelResolution`, `iChannelTime`.
- **Entrées** :
  - textures standard recréées (bruits, Organic, Abstract, Rock…), cubemaps, textures 3D ;
  - clavier, webcam et micro (sur la page du shader, après autorisation) ;
  - images, vidéos (mp4, webm) et musiques (mp3, ogg, wav, m4a) de la médiathèque ; une musique joue après un clic sur ♫ et alimente le spectre comme sur Shadertoy.
- **Réglages pour les visiteurs** : déclarez `uniform float uVitesse; // @slider 0 5 1` ou `uniform vec3 uTeinte; // @color #ff8800`. Le réglage apparaît dans l'admin et dans le panneau *Tweak* du site.
- **Vieux appareils** : repli automatique en WebGL1. Un shader qui échoue sur un appareil garde son image fixe avec la mention « Still image ».
- **Image** : rendu en flottant avec tramage (pas de bandes dans les dégradés sombres), exposition, bloom, tone mapping ACES ou AgX, grain, aberration, vignette et étalonnage par LUT 3D (`.cube`), réglables pour tout le site ou par shader.

## L'expérience du site (phase 11)

La direction artistique est décrite dans [DESIGN.md](DESIGN.md) : le site reprend la matière de vos shaders.

- **Le Tunnel** : l'accueil est une descente dans un tunnel. Vos œuvres en tapissent les parois, une par station ; le défilement règle la profondeur, la caméra se tourne vers l'œuvre devant elle. Un clic plonge dedans.
- **Explore** : trois dispositions du catalogue (grille, spirale à l'angle d'or, tunnel), touches `1` `2` `3`, avec un fondu de l'une à l'autre.
- **Verre taillé** : les œuvres des scènes 3D sont vues à travers un verre facetté qui s'aligne quand on s'y arrête.
- **Zoom infini** : transition par défaut entre les pages (la page s'enfonce en elle-même et la suivante s'ouvre en son cœur).
- **L'œuvre éclaire l'interface** : sa couleur colore les bordures et les halos de la page ; sa palette (extraite de la vignette) colore son titre.
- **Le code comme ornement** : en ouvrant une œuvre, son code s'écrit pendant la compilation, puis s'efface quand l'image apparaît.
- **Titres** : une police variable dont les axes respirent avec le défilement et le son (Fraunces, Bricolage Grotesque ou Bodoni Moda, au choix dans l'admin) ; dans les scènes 3D, le titre de l'œuvre est dessiné en SDF et se consume d'une œuvre à l'autre.
- **Catalogue** : les titres comme « 1130 A » deviennent des cartouches (mois·jour, lettre) et une ligne de temps sur la page Work.
- **Curseur** : lampe torche dans les scènes 3D, lentille au-dessus des vignettes.
- **Replis** : sans WebGL2, sur un appareil lent, en mode économie ou avec « mouvement réduit », le site revient à l'interface d'avant. `?lite` force ce repli, `?three` force les scènes. Réglage dans l'admin : *Contenu du site → Expérience → Scènes 3D*.

## Ce que l'admin permet de faire

- **Shaders** :
  - créer, éditer, dupliquer, supprimer, réordonner par glisser-déposer ;
  - mettre en avant (★), passer en brouillon, choisir le fond de l'accueil ;
  - grouper en **séries** ;
  - décrire les étapes de création (**page Process**, avec curseur avant / après) ;
  - marquer un shader **lourd** (image fixe sur mobile).
- **Historique** de chaque shader : versions du code, comparaison, restauration.
- **Aperçu comme sur le site** : carte, page détail et mobile côte à côte, sans rien publier.
- **Médias** : images (réduites à 2048 px), vidéos, sons et LUT 3D `.cube`, pour les canaux, les effets ou la musique du mode démo.
- **Contenu du site** :
  - textes, couleurs, réseaux ;
  - post-process global, mode démo ;
  - adresse publique, statistiques ;
  - qualité de rendu.
- **Publication** en un clic (voir plus bas).
- **Sécurité & sauvegardes** :
  - mot de passe, double authentification (2FA) ;
  - comptes administrateur / éditeur ;
  - export / import JSON, 30 dernières sauvegardes automatiques.
- **Couleur d'accent** de chaque shader, tirée de sa vignette (ou choisie), et reprise par sa page sur le site ; **palette** de 3 à 5 teintes extraite à chaque capture de vignette.
- **Direction artistique** : police des grands titres, scènes 3D activées ou non, transition (zoom infini par défaut).
- **Palette de commandes** (`Ctrl+K`) : ouvrir un shader, une passe, un onglet, lancer une action.
- **Premier lancement guidé**, et messages d'erreur qui proposent la correction (ouvrir le shader fautif, choisir un autre fichier…).
- **Annuler / rétablir** (`Ctrl+Z` / `Ctrl+Y`).
- **Interface en français ou en anglais.**

Les brouillons restent dans `data/drafts.json`, jamais envoyé sur GitHub.

## Publier sur GitHub Pages

L'admin reste sur votre PC. GitHub Pages sert seulement la version publique, générée dans `docs/`.

### Chaque fois : un clic

Admin → **Publication** → **Publier maintenant**. L'admin :

1. enregistre vos modifications ;
2. vérifie que chaque shader publié compile (sinon il refuse) ;
3. génère `docs/` : pages pré-rendues, aperçus pour X, sitemap, fichiers minifiés ;
4. fait le commit, en vérifiant qu'aucun fichier privé (mots de passe, brouillons, sauvegardes) n'en fait partie ;
5. pousse sur GitHub ;
6. affiche **En ligne ✓** dès que le site est à jour (une à deux minutes).

Le commit ne contient que `docs/` et `data/site.json`. Il porte votre nom Git, sans co-auteur.

### La première fois seulement

1. Le dossier doit être un dépôt git relié à GitHub (c'est déjà le cas pour `MetaGLSL3/metaglsl`).
2. Sur GitHub : **Settings → Pages → Build and deployment**.
   - Source : *Deploy from a branch* ;
   - Branch : `main`, dossier **`/docs`**.
3. Dans l'admin, onglet **Publication → Réglages** :
   - le nom du dépôt (`metaglsl`), ou rien si le site est à la racine d'un domaine ;
   - la branche ;
   - l'adresse publique.

## Nom de domaine personnel (facultatif)

1. Achetez un domaine, par exemple `metaglsl.com`, chez un registraire (OVH, Gandi, Cloudflare, Namecheap…).
2. Chez le registraire, créez ces enregistrements DNS :
   - pour `metaglsl.com` : 4 enregistrements **A** vers `185.199.108.153`, `185.199.109.153`, `185.199.110.153` et `185.199.111.153` ;
   - pour `www.metaglsl.com` : un **CNAME** vers `metaglsl3.github.io`.
3. Admin → **Publication → Réglages** :
   - *Nom de domaine* : `metaglsl.com` ;
   - *Nom du dépôt* : vide ;
   - **Publier**. Le fichier `CNAME` est créé automatiquement.
4. Sur GitHub, **Settings → Pages → Custom domain** : `metaglsl.com`. Cochez **Enforce HTTPS** quand GitHub le propose (parfois après quelques heures).

## Statistiques de visite sans cookies (facultatif)

1. Créez un compte gratuit sur https://www.goatcounter.com, par exemple avec le code `metaglsl`.
2. Admin → **Contenu du site → Référencement & statistiques → Code GoatCounter** : `metaglsl`.
3. **Enregistrer**, puis **Publier**. Les visites apparaissent sur `https://metaglsl.goatcounter.com`, sans cookie ni bandeau de consentement.

Les « j'aime » et compteurs de vues sur le site public demandent que l'admin soit en ligne : voir [DEPLOY.md](DEPLOY.md).

## Structure

```
server.js            serveur HTTP + API + publication (aucune dépendance)
build.js             génération de docs/ pour GitHub Pages
lib/                 écriture atomique, validation, 2FA
data/site.json       contenu publié (shaders + textes)
data/drafts.json     brouillons — privé, ignoré par git
data/config.json     comptes et réglages de publication — privé, ignoré par git
public/              site public (index.html, js/app/, js/shader-engine.js, css/, fonts/, vendor/)
public/admin/        interface d'administration
test/, e2e/          tests automatiques
bench/               banc de fidélité Shadertoy (voir DEVELOPMENT.md)
```
