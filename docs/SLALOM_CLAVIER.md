# Slalom au clavier : pouvoir ralentir en tournant

> **Depuis le 27 décembre 2026**, le skieur ne pivote plus pour ralentir. Il met ses skis un peu en travers au début du virage, comme les coureurs, et
> le frein laisse la carre que donne la flèche (`tests/freiner-en-virage.test.ts`) : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

22 décembre 2026.

## Correction d'une explication fausse

[DEPART_DESCENTE.md](DEPART_DESCENTE.md) attribuait les portes manquées au temps de réaction du joueur simulé. C'est faux :
avec un temps de réaction nul (30 ms de retard au minimum), il en manque aussi (0 manche sans faute sur 16 au clavier).

## Cause

- **La vitesse, pas la trajectoire.** Entre les portes 10 et 15, un joueur en retard de 30 ms reste à moins de 0,6 m de la
  ligne, mais arrive à 45 km/h là où le pilote de référence passe à 29.
- **Au clavier, on ne pouvait pas ralentir dans un virage.** Une flèche vaut le braquage complet, et freiner à braquage
  complet met les skis en travers à environ 100°/s. Or un slalom n'est presque que des virages.
- **Le joueur simulé cachait le problème.** Il copiait les freinages du pilote de référence, qui ne freine jamais à plein
  braquage. Aucun essai ne mesurait donc un joueur qui freine en tournant.

## Ce qui change

En slalom, au clavier et avec les boutons tactiles, l'ordre des touches choisit le geste :

| Geste | Effet |
|---|---|
| Frein déjà tenu, puis flèche | Virage freiné : le skieur ralentit et tourne, sans pivoter |
| Flèche, puis frein (ou les deux ensemble) | Pivot immédiat, comme avant |
| Frein puis flèche tenus plus de 0,4 s | Le pivot vient ensuite, comme en géant |

Les valeurs (0,4 s, braquage de 0,78) sont celles du géant. La page « Commandes » du menu indique les deux gestes. La
souris, la manette analogique, le géant, le super-G, la descente et la physique ne changent pas.

`tests/simulated-player.ts` a une option `brakesInTurns` : le joueur freine dès qu'il va trop vite, même en virage. Elle
est désactivée par défaut, donc les tests existants mesurent la même chose qu'avant.

## Mesures

40 joueurs simulés par ligne (réactions de 0,14 et 0,2 s, deux allures), qui n'ont pas servi aux réglages.

| Aide | Façon de freiner | Portes manquées par manche | Manches sans faute |
|---|---|---|---|
| Aucune (réglage par défaut) | Dès que trop vite | 6,8 → 3,0 | 0 → 2 |
| Aucune (réglage par défaut) | Comme le pilote de référence | 13,5 → 11,7 | 0 → 0 |
| Intermédiaire | Dès que trop vite | 1,0 → 0,2 | 22 → 34 |
| Intermédiaire | Comme le pilote de référence | 0,6 → 0,9 | 24 → 22 |
| Débutant | Dès que trop vite | 0,9 → 0,2 | 22 → 36 |
| Débutant | Comme le pilote de référence | 0,1 → 1,0 | 35 → 23 |

**Un cas recule** : l'aide « Débutant » avec un joueur qui freine comme le pilote de référence. Ce joueur relâche le frein à
chaque plein braquage et ne le presse que pour pivoter, ce qui suppose une grande maîtrise. La règle est gardée parce qu'elle
améliore les deux façons de freiner au réglage par défaut.

## Essais écartés

| Essai | Résultat |
|---|---|
| Même règle qu'en géant, sans distinguer le coup de frein | « Débutant », freinage du pilote : 30 → 11 manches sans faute sur 40 |
| Frein pressé en même temps que la flèche compté comme frein tenu | 30 → 23 sur 40 dans ce même cas |
| Pivot après 0,25 s ou 0,6 s, ou jamais | Plus de portes manquées qu'à 0,4 s |
| Braquage freiné de 0,6 ou 0,7 | Plus de portes manquées, ou autant |

## Limites

- Le critère « slalom sans porte manquée au clavier, sans aide » n'est **pas atteint** : il reste environ 3 portes manquées par
  manche. La plus fréquente est la porte 46, après trois portes verticales.
- Les joueurs simulés ne remplacent pas un essai par une personne.

## Tests

`tests/slalom-clavier.test.ts` : les deux gestes, le pivot après 0,4 s, le super-G et la descente inchangés, et moins de 4
portes manquées par manche sans aide. Deux de ces cinq tests échouent sur la version précédente (6,3 portes manquées).
