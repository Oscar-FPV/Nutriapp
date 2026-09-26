# Nutri

Application web de suivi de nutrition, pensée pour un usage personnel sur iPhone
(raccourci sur l'écran d'accueil). Aucun serveur, aucun compte : tout est stocké
dans le navigateur du téléphone.

## Fonctions

- **Planning** — deux vues, permutables depuis la barre du haut :
  - *Jour* (écran d'accueil) : la journée en cours, ses trois repas et le total de
    macros. Un appui sur un plat ouvre directement sa recette ; le `⋯` sert à
    changer les portions ou à le retirer. Flèches ‹ › pour changer de jour.
  - *Semaine* : les 7 jours d'un coup pour organiser les repas, navigation d'une
    semaine à l'autre avec historique et duplication.
- **Recettes** — ingrédients avec quantités (g/ml ou unités pratiques : pièce,
  c. à s., tranche…), préparation en étapes numérotées, macros calculées
  automatiquement par portion et au total. Par défaut une recette vaut 2 portions.
- **Courses** — liste générée depuis les repas de la semaine, ingrédients
  identiques additionnés, regroupés par rayon, cases à cocher persistantes,
  ajout d'articles libres rangés eux aussi par rayon (choisi par l'IA si elle
  est activée), copie de la liste en texte.
- **Assistant IA** (optionnel) — avec une clé API Anthropic collée dans
  Réglages, Claude range chaque article ajouté à la main dans son rayon et
  remplit une nouvelle recette (ingrédients, quantités, étapes) à partir de son
  nom, en créant au besoin les ingrédients manquants avec leurs macros. La clé
  reste sur l'appareil et n'est pas synchronisée ; les appels sont facturés sur
  le compte Anthropic.
- **Réglages** — gestion des ingrédients (base pré-remplie d'environ 150 aliments),
  synchronisation entre appareils, export / import d'une sauvegarde JSON, remise à zéro.

## Synchronisation entre deux téléphones

Optionnelle et désactivée par défaut. Elle utilise un **gist secret** du compte
GitHub comme point de rendez-vous : aucun serveur à maintenir, aucun compte
supplémentaire.

**Mise en route**, à faire sur chaque téléphone :

1. Créer un jeton d'accès personnel sur
   [github.com/settings/tokens/new](https://github.com/settings/tokens/new?scopes=gist&description=Nutri%20sync)
   avec la **seule** permission `gist`.
2. Dans l'app : **Réglages → Synchroniser avec un autre téléphone**, coller le jeton.

Le premier appareil crée le gist, le second le retrouve automatiquement et
fusionne les deux jeux de données.

**Ce qui se passe ensuite** : synchronisation à l'ouverture de l'app, au retour au
premier plan, et quelques secondes après chaque modification. Un bouton
« Synchroniser maintenant » reste disponible.

**Règles de fusion** — chaque élément porte la date de sa dernière modification,
et le plus récent gagne :

| Élément | Granularité |
|---|---|
| Recette, ingrédient | par élément (une suppression reste une suppression) |
| Planning | par créneau (jour × repas) — deux téléphones peuvent remplir des jours différents de la même semaine sans se marcher dessus |
| Liste de courses | par semaine |

**Sécurité** — le jeton est rangé à part (clé `nutri.sync.v1`) : il n'apparaît ni
dans le gist, ni dans les sauvegardes exportées. Il ne donne accès qu'aux gists
du compte, rien d'autre. En cas de perte d'un téléphone, révoquer le jeton depuis
github.com/settings/tokens suffit. « Déconnecter cet appareil » efface le jeton
local sans toucher aux données.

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
js/ai.js        assistant IA : appels à l'API Claude (rayons, recettes)
js/store.js     état, persistance, calculs de macros et de courses, fusion
js/sync.js      synchronisation via gist GitHub
js/app.js       routeur, pages, feuilles modales, interactions
sw.js           cache hors-ligne
```

## Développement local

```bash
python .claude/devserver.py
```

Sert le dossier sur http://localhost:8777 sans cache HTTP, pour que chaque
rechargement prenne bien la dernière version des fichiers.
