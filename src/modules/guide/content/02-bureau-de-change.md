---
title: Bureau de change
summary: Convertir un montant d'une devise à une autre selon les taux du serveur
category: Finance
order: 2
roles: admin, gestionnaire, pharmacien, comptable, caissier
---
# Bureau de change

Le **Bureau de change** convertit un montant d'une devise à une autre, par exemple des dollars en francs congolais. Il utilise **uniquement les taux définis dans les Paramètres** : il n'invente aucun taux.

> **Rien n'est enregistré.** Le montant saisi et le résultat restent à l'écran. C'est un outil de calcul, pas une opération de caisse.

![Écran Bureau de change : 10 USD convertis en CDF](images/bureau-de-change.png)

## Convertir un montant

1. Ouvrez **Finance → Bureau de change** dans le menu.
2. Saisissez le **montant** (1) et choisissez sa **devise de départ** (2).
3. Choisissez la devise d'arrivée dans **Convertir en** (4). Le résultat s'affiche immédiatement.
4. Le bouton **Inverser** (3) échange les deux devises. Le résultat devient le nouveau montant.
5. **Effacer** (5) remet le montant à zéro.

Avec un taux de 1 USD = 2 320 FC : 10 USD donnent 23 200 FC, et 90 000 FC donnent environ 38,79 USD.

## Si la page indique « Aucun taux de change n'est défini »

Le taux par défaut est **0** : le serveur n'impose aucun taux. Un administrateur doit le saisir une fois dans **Paramètres → Devises** (voir le guide *Définir les taux de change*). Une devise dont le taux est 0 n'apparaît pas dans la conversion.
