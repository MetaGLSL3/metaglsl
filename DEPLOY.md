# Mettre l'admin en ligne (facultatif)

Le **site public** est déjà en ligne gratuitement sur GitHub Pages et n'a besoin de rien d'autre.
Ce guide ne sert que si vous voulez aussi accéder à l'**admin** depuis n'importe où, au lieu de votre PC.

## Ce que l'admin fait déjà pour être exposé sur Internet

- **Connexion** :
  - mot de passe haché (scrypt) ;
  - limitation des tentatives ;
  - double authentification (2FA) en option ;
  - comptes multiples avec rôles admin / éditeur.
- **Sessions** :
  - persistantes après un redémarrage ;
  - cookie `HttpOnly` + `SameSite=Strict`, et `Secure` derrière HTTPS.
- **Protection des requêtes** : contrôle de l'origine et jeton CSRF sur chaque requête qui modifie quelque chose.
- **En-têtes de sécurité** : `Content-Security-Policy`, `X-Frame-Options`, `HSTS` en HTTPS.
- **Serveur** :
  - compression brotli / gzip ;
  - journal des connexions dans `data/logs/auth.log`.

## Option A — un VPS avec Docker (recommandé)

Un petit serveur Linux suffit, par exemple Oracle Cloud « Always Free » (gratuit), Hetzner ou OVH (quelques euros par mois).

```bash
# sur le serveur
git clone https://github.com/MetaGLSL3/metaglsl.git && cd metaglsl
docker build -t metaglsl .
docker run -d --name metaglsl --restart unless-stopped \
  -p 127.0.0.1:3000:3000 \
  -v metaglsl-data:/data \
  -e ADMIN_PASSWORD='un-mot-de-passe-long-et-unique' \
  metaglsl
```

Le volume `metaglsl-data` garde les comptes, brouillons, sauvegardes, médias et vignettes.
Au premier démarrage, le contenu de `data/site.json` du dépôt y est copié.

### HTTPS avec Caddy

Caddy obtient et renouvelle le certificat HTTPS tout seul. Fichier `/etc/caddy/Caddyfile` :

```
admin.votre-domaine.com {
    reverse_proxy 127.0.0.1:3000
}
```

Puis `sudo systemctl reload caddy`. Faites pointer `admin.votre-domaine.com` (enregistrement DNS `A`) vers l'adresse IP du serveur.

### Publier depuis le serveur

Le bouton « Publier » fait un `git push`. Le conteneur a donc besoin d'un accès en écriture au dépôt :

1. Sur GitHub, créez une **clé de déploiement** : *Settings → Deploy keys → Add deploy key*, en cochant *Allow write access*.
2. Montez la clé privée dans le conteneur et utilisez l'adresse SSH du dépôt :

   ```bash
   docker run ... -v ~/.ssh/metaglsl_deploy:/home/node/.ssh/id_ed25519:ro ...
   docker exec metaglsl git remote set-url origin git@github.com:MetaGLSL3/metaglsl.git
   ```

3. Configurez l'auteur des commits (sans mention d'outil ni de co-auteur) :

   ```bash
   docker exec metaglsl git config user.name "MetaGLSL"
   docker exec metaglsl git config user.email "metaglsl@proton.me"
   ```

### Après l'installation

1. Ouvrez `https://admin.votre-domaine.com/admin`, connectez-vous avec `admin` et le mot de passe choisi.
2. **Sécurité & sauvegardes** : activez la double authentification.
3. **Contenu du site → Référencement & statistiques** : renseignez *Serveur de « j'aime » et vues* avec `https://admin.votre-domaine.com/api`. Les cœurs et compteurs de vues apparaissent alors sur le site public.

## Option B — sans Docker

```bash
git clone https://github.com/MetaGLSL3/metaglsl.git && cd metaglsl
npm ci
ADMIN_PASSWORD='…' HTTPS=1 TRUST_PROXY=1 DATA_DIR=/var/lib/metaglsl node server.js
```

Gardez-le actif avec `systemd` ou `pm2`, derrière Caddy comme ci-dessus.

## Sauvegardes

Tout l'état privé est dans le volume (`/data`). Sauvegardez-le régulièrement :

```bash
docker run --rm -v metaglsl-data:/data -v "$PWD":/out alpine tar czf /out/metaglsl-data.tgz /data
```

L'admin propose aussi **Exporter le JSON** (shaders + textes).
