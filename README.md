# MetaGLSL — portfolio de shaders Shadertoy

Site immersif pour exposer vos shaders GLSL en temps réel, avec une page d'administration.

## Lancer le site

Il faut [Node.js](https://nodejs.org) 18 ou plus récent. Aucune installation de paquet n'est nécessaire.

```bash
node server.js
```

- Site : http://localhost:3000
- Admin : http://localhost:3000/admin (mot de passe initial : **admin**, à changer tout de suite dans *Sécurité*)

Pour un autre port : `PORT=8080 node server.js` (ou `$env:PORT=8080; node server.js` sous PowerShell).

## Ajouter un shader Shadertoy

1. Admin → **+ Nouveau shader**.
2. Collez le code de l'onglet **Image** de Shadertoy (la fonction `mainImage`).
3. L'aperçu se compile pendant que vous tapez. Les erreurs s'affichent avec leur numéro de ligne (cliquez dessus pour y aller).
4. Remplissez le titre, la description et les tags, puis cliquez sur **Valider**, puis sur **Enregistrer** (ou `Ctrl+S`).

Autre méthode : **Importer depuis Shadertoy** avec le lien du shader et votre clé API personnelle
(gratuite, sur https://www.shadertoy.com/howto). Le shader doit être publié en « Public + API ».

### Ce qui est pris en charge

- Uniforms : `iResolution`, `iTime`, `iTimeDelta`, `iFrame`, `iFrameRate`, `iMouse`, `iDate`, `iSampleRate`, `iChannel0-3`, `iChannelResolution`, `iChannelTime`.
- `iChannel0-3` : texture de bruit RGBA 256×256 (par défaut), noir, ou une image (URL). Pour une image locale, déposez-la dans `public/images/` et indiquez `/images/mon-image.jpg`.
- L'onglet **Common** est ajouté automatiquement lors de l'import.
- Les **buffers A-D**, cubemaps, son, vidéo et clavier ne sont pas pris en charge : seule la passe Image est rendue.
- Sur le site, `iMouse.xy` suit aussi le survol, pas seulement le clic, pour rendre les vignettes vivantes.

## Langues (anglais / norvégien)

Le site public existe en **anglais** (`/`, `/work`, `/about`…) et en **norvégien bokmål** (`/no`, `/no/work`, `/no/about`…).

- Le sélecteur **EN / NO** se trouve en haut à droite (et dans le menu sur mobile).
- À la première visite, un navigateur réglé en norvégien (`nb`, `nn`, `no`) est redirigé vers `/no`. Le choix est ensuite mémorisé.
- Dans l'admin, chaque texte traduisible a deux champs, **EN — English** et **NO — Norsk**. Si un champ NO est vide, le texte anglais s'affiche à la place.
- Le titre d'un shader, ses tags et son code sont communs aux deux langues ; le sous-titre et la description se traduisent.
- Les libellés fixes de l'interface (menus, boutons…) sont dans `public/js/app.js`, objet `UI`.

## Ce que l'admin permet de modifier

- **Shaders** : créer, éditer, dupliquer, supprimer, réordonner par glisser-déposer, mettre en avant (★) sur l'accueil, passer en brouillon, choisir le fond de l'accueil.
- **Contenu du site** : nom, logo, couleur d'accent, grand titre (`*mot*` = italique), manifeste, bandeau défilant, page À propos, contact, réseaux, qualité de rendu.
- **Sécurité** : mot de passe, export/import JSON, restauration des 30 dernières sauvegardes automatiques.

## Structure

```
server.js                 serveur HTTP + API (aucune dépendance)
data/site.json            tout le contenu (shaders + textes)
data/config.json          hash du mot de passe (créé au premier lancement)
data/backups/             sauvegarde automatique à chaque enregistrement
public/index.html         site public (SPA)
public/js/shader-engine.js  moteur WebGL2 compatible Shadertoy
public/js/app.js          transitions, smooth scroll, curseur, pages
public/css/style.css
public/admin/             interface d'administration
```

## Mise en ligne gratuite sur GitHub Pages

L'admin reste sur votre PC. GitHub Pages ne sert que la version publique du site, générée dans le dossier `docs/`.

### Première fois

1. Créez un compte sur https://github.com et un **nouveau dépôt public**, par exemple `metaglsl`.
2. Générez le site avec le **nom du dépôt** (sans barre) :
   ```bash
   node build.js --base metaglsl
   ```
   Si le dépôt s'appelle `votre-pseudo.github.io`, ou si vous utilisez votre propre nom de domaine, lancez simplement `node build.js`. Avec un nom de domaine, ajoutez `--domain www.exemple.com`.
3. Envoyez le dossier du projet sur GitHub. Le plus simple est [GitHub Desktop](https://desktop.github.com) : *Add local repository*, puis *Publish repository*.
   Le fichier `.gitignore` empêche d'envoyer le mot de passe (`data/config.json`) et les sauvegardes.
4. Sur GitHub, dans le dépôt : **Settings → Pages → Build and deployment**
   - Source : *Deploy from a branch*
   - Branch : `main`, dossier **`/docs`** → *Save*
5. Après une ou deux minutes, le site est en ligne sur `https://votre-pseudo.github.io/metaglsl/`.

### À chaque mise à jour

1. `node server.js`, puis modifiez dans l'admin → **Enregistrer**
2. `node build.js --base metaglsl`
3. Dans GitHub Desktop : *Commit*, puis *Push*. Le site se met à jour en une ou deux minutes.

Ce que contient `docs/` :
- le site en anglais et en norvégien, avec une vraie page pour chaque adresse ;
- uniquement les shaders publiés : les brouillons ne sont jamais envoyés ;
- ni l'admin, ni le mot de passe.

## Mise en ligne avec l'admin (serveur Node)

Pour avoir aussi l'admin en ligne, il faut un hébergeur qui accepte Node et dont le dossier `data/` est persistant (VPS, Oracle Cloud Free…). Placez-le derrière HTTPS : sinon, le cookie de session de l'admin passe en clair.
