# DESIGN — direction artistique de MetaGLSL

Le site doit ressembler aux shaders qu'il montre. L'interface n'est pas une vitrine neutre posée autour des œuvres : elle est taillée dans la même matière qu'elles.

Ce document décrit cette matière. Les valeurs vivent dans `public/css/tokens.css`. Elles sont partagées par le site, l'admin et les scènes 3D, qui les lisent via `public/js/app/brand.js`.

---

## Moodboard — ce que disent les shaders

Ces motifs reviennent d'un shader à l'autre dans le catalogue (export Shadertoy du profil, 89 pièces). L'interface les reprend.

| Motif | Dans les œuvres | Dans l'interface |
|---|---|---|
| **Zoom infini log-polaire** | 1124 A, 1125 A, série 1130 (coordonnées `log(R)`, `atan`) | Transition « zoom infini » entre les pages (droste) ; spirale du fond d'Explore |
| **Tunnels** | 1110 A, 1112 A, 1115 A, Green Marble, Concrete Bunker, Waterfall Tunnel | Accueil : descente dans un tunnel, une œuvre par station |
| **Fractales géométriques** | Sierpinski (1130 G), KIFS, Apollonius (1130 F), arbre de Pythagore (1202 C), fougère de Barnsley | Facettes du verre taillé (Voronoï), parois du tunnel |
| **Matière organique** | UFO (1127 A), cerveau, litchi, artères (Coronary Arteries) | Grain, halo chaud, poussière en suspension |
| **Braise, infrarouge, nacre** | 1128 A (Infrared), 1129 A, Tornado, Bunker IV | Palette de marque ; lumière vivante de l'œuvre |
| **Profondeur de champ à l'angle d'or** | passes de flou de UFO, Litchi (`2.39996`) | Post-process de l'interface ; disposition en spirale d'Explore |
| **Lampe torche et poussière** | 1129 A2 (faisceau, poussière dans la lumière) | Curseur lampe torche sur l'accueil et Explore |
| **Gemmes** | 1202 A (gemmes, dispersion) | Cartes en verre taillé, lentille du curseur |
| **Code golfé** | one-liners denses, `#define` à une lettre | Le code s'écrit pendant la compilation, comme une gravure |
| **Numérotation par date** | « 1130 A », « 1201 B » | Cartouches de catalogue, ligne de temps |

---

## Palette

Un noir de scène, des lumières chaudes, deux contrepoints froids. Valeurs en hexadécimal, reprises en OKLCH (même couleur, espace perceptif) quand le navigateur le permet.

| Jeton | Hex | OKLCH | Rôle |
|---|---|---|---|
| `--ink` | `#0b0b0c` | `oklch(15% .0021 286.1)` | noir de scène, fond (`--bg`) |
| `--nacre` | `#f2f0eb` | `oklch(95.53% .007 88.6)` | texte (`--fg`), lumière blanche |
| `--ember` | `#ff6a1f` | `oklch(70.18% .1979 42.5)` | braise : joints des parois, anneaux |
| `--amber` | `#ffb347` | `oklch(82.08% .1486 72.1)` | ambre : halo, lumière au bout du tunnel |
| `--infrared` | `#ff2d55` | `oklch(64.97% .2383 17.9)` | infrarouge : accents rares |
| `--pearl` | `#efe6d4` | `oklch(92.72% .0259 84.6)` | nacre chaude : poussière |
| `--marble` | `#3fae8c` | `oklch(67.85% .1129 169.2)` | vert de marbre : contrepoint |
| `--glacier` | `#7fc8ff` | `oklch(80.58% .1071 242.3)` | bleu glacier : contrepoint |

**Palette de chaque œuvre** (`--p0` à `--p4`) : 3 à 5 teintes extraites de la vignette à chaque capture dans l'admin. Le build les éclaircit si besoin pour le contraste AA, car elles colorent aussi le titre. Sans palette, ce sont les couleurs de marque.

**Lumière vivante** (`--live`, `--live-l`) : la couleur et la luminosité de l'œuvre à l'écran, lues plusieurs fois par seconde. Elle ne colore que de la lumière (bordures, halos, ombres), jamais le texte.

---

## Matière

- **Grain** (`--grain-amount`) : un grain de film léger, plus marqué dans les ombres.
- **Halo** (`--halo-radius`, `--halo-strength`) : les zones claires débordent en lumière chaude (halation), jamais en blanc pur.
- **Verre** (`--glass-edge`, `--glass-sheen`) : facettes de Voronoï, réfraction, dispersion R/V/B. Une œuvre au repos est vue à travers le verre ; survolée ou devant la caméra, les facettes s'alignent et elle devient nette.
- **Parois** : cellules gravées, joints de braise allumés par l'œuvre la plus proche.
- **Poussière** : visible seulement dans le faisceau de la lampe ou près d'une lumière.

---

## Typographie

- **Titres** : une police variable libre (OFL), au choix dans l'admin (Réglages → Expérience) :
  - **Fraunces** (par défaut) : sérif souple, axes graisse, taille optique, douceur ;
  - **Bricolage Grotesque** : grotesque, axes graisse, largeur, taille optique ;
  - **Bodoni Moda** : didone, gravure à fort contraste ;
  - ou les titres d'avant (Inter Tight + Instrument Serif).
- Les axes **respirent** (`--breath`) avec la vitesse du défilement et, si le son est activé, avec le son.
- **Texte courant** : Inter Tight. **Code et chiffres** : JetBrains Mono, chiffres tabulaires.
- **Titres dans les scènes 3D** : dessinés en champ de distance signée (SDF) avec la même police. Ils se dissolvent d'une œuvre à l'autre et laissent voir l'œuvre par réfraction. Le titre HTML reste dessous pour les lecteurs d'écran.
- **Cartouche de catalogue** : `11·30 A 2026` (mois·jour, lettre du jour, année), ou `N°05` pour un titre sans code.

---

## Mouvement

- Une seule famille de durées et de courbes (`--dur-1` à `--dur-5`, `--ease-out`, `--ease-in-out`), pour le CSS comme pour le JavaScript.
- **Défilement** : il pilote la profondeur du tunnel, avec un temps d'arrêt à chaque station.
- **Transition par défaut** : le zoom infini (droste). La page s'enfonce en elle-même, en copies de plus en plus petites sur une spirale, et la nouvelle page s'ouvre en son cœur. Entre deux œuvres, l'ondulation reste plus rapide.
- **Plongée** : cliquer une œuvre dans une scène 3D approche la caméra jusqu'à elle, puis le zoom infini prend le relais.
- `prefers-reduced-motion` : aucune scène 3D, un simple fondu, la typographie ne respire pas.

---

## Règles

1. **L'œuvre reste la vedette** : l'interface en est l'écho, jamais le décor. Aucun effet ne couvre une œuvre au premier plan.
2. **Toujours un repli** : sans WebGL2, sur un appareil faible (moins de 22 images/s pendant 4 s), en mode économie ou avec mouvement réduit, on revient à l'interface d'avant, sans rien perdre. `?lite` force le repli, `?three` force les scènes.
3. **Le DOM reste la vérité** : liens, titres et textes sont du vrai HTML ; la scène 3D se pose dessus (`aria-hidden`). Le tunnel se parcourt au clavier (Tab sur l'index, ← →), l'œuvre devant la caméra est annoncée.
4. **La lumière n'écrit pas** : `--live` et la palette ne colorent jamais le corps du texte ; le contraste du texte ne dépend pas de l'image (vérifié par un test).
5. **Budget** : Three.js est chargé à la demande, seulement sur l'accueil et Explore (≤ 150 Ko compressés, vérifié par un test), dans le même contexte WebGL que les shaders : une seule boucle d'animation, une seule qualité adaptative.
