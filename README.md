# Nutri

Application web de suivi de nutrition, pensée pour un usage personnel sur iPhone
(raccourci sur l'écran d'accueil). Aucun serveur, aucun compte : tout est stocké
dans le navigateur du téléphone.

## Fonctions

- **Semaine** — planning Petit-déjeuner / Déjeuner / Dîner sur 7 jours, navigation
  d'une semaine à l'autre avec historique, duplication d'une semaine, total de
  macros par jour.
- **Recettes** — ingrédients avec quantités (g/ml ou unités pratiques : pièce,
  c. à s., tranche…), préparation en étapes numérotées, macros calculées
  automatiquement par portion et au total. Par défaut une recette vaut 2 portions.
- **Courses** — liste générée depuis les repas de la semaine, ingrédients
  identiques additionnés, regroupés par rayon, cases à cocher persistantes,
  ajout d'articles libres, copie de la liste en texte.
- **Réglages** — gestion des ingrédients (base pré-remplie d'environ 150 aliments),
  export / import d'une sauvegarde JSON, remise à zéro.

## Mise en ligne sur GitHub Pages

1. Crée un dépôt GitHub (public ou privé — Pages fonctionne aussi en privé sur les
   comptes Pro), par exemple `nutri`.
2. Envoie le contenu de ce dossier à la racine du dépôt :

```bash
git init && git add . && git commit -m "Nutri" && git branch -M main && git remote add origin https://github.com/<ton-compte>/nutri.git && git push -u origin main
```

3. Dans le dépôt : **Settings → Pages → Source : Deploy from a branch**,
   branche `main`, dossier `/ (root)`. Enregistre.
4. Après une minute, l'app est disponible sur
   `https://<ton-compte>.github.io/nutri/`.

## Installation sur l'iPhone

1. Ouvre l'URL dans **Safari** (pas Chrome : seul Safari installe correctement
   les raccourcis d'écran d'accueil).
2. Bouton **Partager** → **Sur l'écran d'accueil** → *Ajouter*.
3. L'app s'ouvre en plein écran, sans barre d'adresse, et fonctionne hors connexion.

## Sauvegarde

Les données vivent dans le `localStorage` de Safari, sous la clé `nutri.data.v1`.
Elles survivent aux redémarrages et aux mises à jour de l'app, mais **pas** à un
effacement des données de site dans les réglages de Safari.

→ Depuis **Réglages → Exporter un fichier de sauvegarde**, enregistre
régulièrement un `.json` dans l'app Fichiers ou iCloud Drive. La restauration se
fait par fichier ou par copier-coller.

## Mise à jour de l'app

Après avoir modifié un fichier, incrémente la constante `CACHE` dans
[`sw.js`](sw.js) (`nutri-v1` → `nutri-v2`) puis pousse sur GitHub : le service
worker remplacera alors sa version en cache.

## Structure

```
index.html      coquille de l'app (barre du haut, vue, barre d'onglets)
styles.css      thème clair/sombre, composants
js/seed.js      base d'ingrédients pré-remplie (modifiable à la main)
js/store.js     état, persistance, calculs de macros et de courses
js/app.js       routeur, pages, feuilles modales, interactions
sw.js           cache hors-ligne
```
