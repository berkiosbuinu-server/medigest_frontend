# Ajouter un guide

Chaque guide est un fichier `.md` dans ce dossier. Il apparaît automatiquement dans l'onglet
« Guide d'utilisation » (écran d'accueil et menu), sans toucher au code.

## Modèle

```
---
title: Titre affiché dans la liste
summary: Une phrase de résumé (utilisée par la recherche)
category: Finance
order: 10
roles: admin, comptable
---
# Titre

Explication, étapes numérotées, astuces avec « > ».

![Légende de la capture](images/mon-ecran.png)
```

- `order` : position dans la liste (petit = en haut).
- `roles` : rôles autorisés, séparés par des virgules. **Vide = tous les rôles.**
  Valeurs : admin, gestionnaire, pharmacien, caissier, vendeur, comptable, stockiste, preparateur.
- Images : à placer dans `images/` (png, jpg, webp, gif ou svg), puis `![légende](images/nom.png)`.
  Si l'image est absente, le guide affiche « Image à ajouter ».
- Markdown géré : titres `#`, listes, `**gras**`, `*italique*`, `` `code` ``, liens, citations `>`, blocs de code.
- Les images actuelles sont des **illustrations** de l'écran. Remplacez-les par de vraies
  captures en gardant le même nom de fichier.
