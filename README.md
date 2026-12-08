# Feldgrau : site d'unité de reconstitution (côté allemand, 1939–1945)

Site de 5 pages (index, grundlagen, kommando, archiv, taktik), modifiable en ligne.

## Comment la sauvegarde fonctionne

À chaque modification (3 secondes après la dernière frappe, ou bouton « Enregistrer »), le site sauvegarde à deux endroits :

1. **Netlify** (stockage Blobs) : le site public est à jour tout de suite, sans attendre un déploiement.
2. **GitHub** : un commit par modification, avec le nom des champs changés. C'est la sauvegarde externe.

La barre d'édition affiche le résultat : `Netlify ✓ · GitHub ✓`.
Si GitHub échoue, rien n'est perdu : tout est dans Netlify, et GitHub reçoit tout au prochain enregistrement.
Les 50 dernières versions sont gardées : bouton **Historique** pour restaurer.
Bouton **Télécharger le ZIP** : exporte le site complet dans son état actuel.

## Mise en place (10 minutes)

1. **GitHub** : créez un dépôt (ex. `feldgrau`) et envoyez-y tout le contenu de ce ZIP.
2. **Jeton GitHub** : Settings → Developer settings → Fine-grained tokens.
   Accès à ce dépôt seul, permission *Contents : Read and write*.
3. **Netlify** : *Add new site → Import from Git*, choisissez le dépôt.
   Publish directory : `.`  (pas de commande de build).
4. **Variables d'environnement** (Site configuration → Environment variables) :
   - `ADMIN_PASSWORD` = `Kodjiro`
   - `GITHUB_TOKEN`   = le jeton de l'étape 2
   - `GITHUB_REPO`    = `votre-pseudo/feldgrau`
   - `GITHUB_BRANCH`  = `main` (facultatif)
5. Relancez un déploiement.

## Utilisation

Pied de page → **Accès commandement** → mot de passe. Cliquez sur un texte pour le modifier, sur une image pour la remplacer.
Le mot de passe est vérifié côté serveur et n'apparaît dans aucun fichier du site.
