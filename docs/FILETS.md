# Filets de sécurité : une ligne sans marche

28 décembre 2026. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique, le skieur, toutes les
disciplines ». Vu en contrôlant les chutes image par image.

![Les mêmes filets, avant et maintenant](captures/filets/avant-apres.jpg)

## En bref

- Les filets avaient des marches, là où la piste tourne serré : 9 m d'un coup en géant.
- Un coureur tombé qui glissait contre eux pouvait être déplacé de plusieurs mètres d'une image à l'autre.
- Maintenant la ligne est continue. Elle est dessinée là où elle retient le coureur, au centimètre.

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Plus grande marche du filet : avant | 1,3 m | 9,2 m | 2,0 m | 5,5 m |
| Maintenant | aucune | aucune | aucune | aucune |
| Coureurs tombés contre le filet, sur 400, déplacés d'un coup : avant | 1 | 0 | 19 | 8 |
| Maintenant | 0 | 0 | 0 | 0 |
| Déplacement le plus grand en 1/120 s : avant | 0,33 m | 0,02 m | 5,83 m | 4,61 m |
| Maintenant | 0,02 m | 0,02 m | 0,02 m | 0,02 m |

## Pourquoi

La piste est décrite par une ligne au milieu et une demi-largeur de chaque côté, mesurée tous les quelques mètres. Le jeu cherchait
le point de cette ligne le plus proche du coureur, puis lisait la demi-largeur à cet endroit.

Dans un virage plus serré que la piste n'est large, ce point le plus proche saute d'un bras du virage à l'autre. La demi-largeur lue
saute avec lui, donc le filet aussi. La physique remettait alors le coureur du bon côté du nouveau filet, tout de suite.

## Ce qui a changé

- **La piste est maintenant l'union de disques.** Un point est sur la piste s'il est plus près d'un point du milieu que la
  demi-largeur mesurée là. Le bord d'une union de disques n'a pas de marche, et la distance à ce bord ne change jamais plus vite que
  l'on se déplace. Le calcul est exact entre deux mesures, où la largeur change régulièrement
  (`pisteNet`, `src/game/corridor-geometry.ts`).
- **La direction du choc suit.** Le filet repousse droit vers le point de la piste qui le tient à cet endroit.
- **Le filet dessiné suit le filet qui retient.** Il est tracé le long de lui-même, un point tous les 50 cm. Avant, il était tracé
  ligne par ligne vers l'aval : les brins s'écartaient quand la piste partait en travers. Depuis, il est redessiné en entier :
  [filets souples](FILETS_SOUPLES.md).
- **Les arbres, les spectateurs et la neige damée** suivent la même ligne, sans autre changement.

La piste n'est nulle part plus étroite qu'avant : la nouvelle contient l'ancienne. Sur plus de la moitié des filets rien ne bouge de
plus de 10 cm. Là où il y avait une marche, elle est plus large de quelques mètres, 10 au plus.

Les portes, les trajectoires, les temps et les adversaires ne changent pas : le tracé du parcours garde les largeurs qui ont servi à
le poser.

## Ce que cela coûte

Un point coûte de 1 à 3 millionièmes de seconde à mesurer, comme avant.

## Limites

- Entre deux mesures du relevé, la largeur réelle de la piste n'est pas connue : le jeu la suppose régulière.
- Le filet était encore rigide. Il cède maintenant sur plusieurs mètres : [filets souples](FILETS_SOUPLES.md).
- À l'entrée de l'aire d'arrivée, le filet laisse la place à la barrière matelassée. Leurs deux directions diffèrent un peu : un
  coureur qui glisse là peut être déplacé de 23 cm en géant.

## Vérifier

- `tests/filets.test.ts` : la distance ne change pas plus vite que l'on se déplace, la piste ne rétrécit nulle part, le filet dessiné
  est celui qui retient, 60 coureurs par discipline glissent contre lui sans être déplacés d'un coup. Les douze essais échouent sur
  l'ancien calcul, sauf celui de la largeur.
- `tests/solveur-robuste.test.ts` : un choc à plus de 5 m/s fait tomber, un frôlement non.
