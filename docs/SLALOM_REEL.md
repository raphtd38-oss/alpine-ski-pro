# Le vrai rythme du slalom

Mesuré et refait le 2 janvier 2027. Suite de [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md) et de [PIQUETS.md](PIQUETS.md).

## En bref

- Sur le tracé d'essai d'une étude, de vrais coureurs mettent 0,90 s par virage. Le coureur du jeu en mettait 1,27. Il en met
  maintenant 0,92.
- À la Planai, les portes sont décalées de 2,35 m en moyenne, au lieu de 1,83. Le coureur descend en 55,3 s au lieu de 61,5,
  soit 0,91 s par porte. Le vainqueur de 2026 : 0,89 s.
- La physique n'a pas changé. C'est le coureur de référence qui skiait mal, et sa ligne qui était trop ronde.
- Ce coureur dose aussi la carre du joueur au clavier : lui aussi va plus vite, et manque moins de portes.

![La même seconde de course, avant et maintenant](captures/slalom-reel/avant-apres.jpg)

## Comment il a été jugé

Deux études donnent le tracé, la pente et ce que font les coureurs. Un test remet ces portes sur un plan de la même pente et
chronomètre le coureur du jeu (`tests/regular-course.ts`).

| Tracé (distance, décalage, pente) | Avant | Maintenant | Mesuré |
|---|---|---|---|
| 10 m, 3 m, 26° : durée d'un virage | 1,27 s | 0,92 s | 0,90 ± 0,04 s (Spörri 2016) |
| idem : force moyenne de tout le virage | 1,36 fois le poids | 1,72 | 1,74 ± 0,10 (étude de cas de Constance) |
| idem : force de la porte à la fin du virage | 1,8 | 2,8 | 2,13 ± 0,37 (Spörri 2016) |
| 12 m, 4 m, 16° : force pendant la conduite | 1,8 | 1,8 (2,0 de 29 à 79 % du virage) | 2,8 ± 0,2, de 29 à 79 % (Ogrin 2021) |
| 10 m, 3 m, 19° : plus grande prise de carre | 72° | 72° | 66 ± 2° (Reid 2020) |
| 13 m, 3 m, 19° : idem | 65° | 66° | 71 ± 2° (Reid 2020) |
| 10 m, 3 m, 26° : vitesse du corps | 31 km/h | 42 km/h | 40 à 60 km/h en course (Supej 2019) |

La force du jeu est donc au-dessus de la première étude et au-dessous de la seconde. Les piquets sont frappés pendant ces essais, comme en vrai.

## La cause

Un modèle du virage à part, sans le jeu, donnait 0,65 s pour le virage le plus rapide que permettent la neige et le corps sur ce tracé. Le
coureur du jeu pouvait donc aller plus vite. Quatre recherches automatiques, parties de points différents, ont trouvé les mêmes réglages. Chacun
a ensuite été remis seul à son ancienne valeur, pour voir ce qu'il coûte.

- **Il croyait que chaque écart durerait.** Quand il corrigeait sa ligne, il préparait son corps à 0,4 s de ce virage-là. Le corps partait trop
  loin et il fallait le ramener. Remis seul, ce réglage fait manquer 59 à 65 portes.
- **Il gardait trop de réserve.** Il roulait à l'allure d'un long virage régulier. Un virage de slalom est fini avant : la charge du début n'est pas
  encore partie, et les mêmes skis tiennent moitié plus.
- **Sa ligne était trop ronde.** La courbe couvrait tout le virage. Chez les coureurs, elle se serre près du piquet et le passage d'une carre à
  l'autre est presque droit.
- **Il passait à 1 m du piquet.** Il en passe maintenant à 0,59 m, et jamais à moins de 0,5 m. Une étude conseille 0,40 m ou plus (Goodwin).

| Réglage (`src/game/race-line-driver.ts`) | Avant | Maintenant |
|---|---|---|
| Allure, par rapport au virage régulier le plus fort | 0,9 | 1,5 |
| Regard devant lui | 0,24 s | 0,35 s |
| Correction du cap | 0,45 s, 3 m au moins | 0,2 s, 2 m au moins |
| Il se juge en retard à partir de | 0,9 fois ce que tiennent les skis | 1,5 fois |
| Accélération à laquelle son corps se prépare | sans limite | 13,5 m/s² au plus |
| Durée attendue d'un écart | 0,4 s | 0,05 s |
| Part du virage où la courbe naît et s'éteint (`race-spline.ts`) | 30 et 12 % | 44 et 34 % |

Le géant, le super-G et la descente gardent leurs réglages.

## Les portes

| | 1ᵉʳ janvier | Maintenant | Une vraie course |
|---|---|---|---|
| Décalage moyen | 1,83 m | 2,35 m | 3 à 4,5 m dans les essais des études |
| D'un piquet de virage au suivant, sur la neige | 9,4 m | 9,4 m | 6 à 13 m (règle FIS) |
| Temps du coureur de référence | 61,5 s | 55,3 s | 56,9 s (Schladming 2026, moitié des deux manches) |
| Temps par porte | 1,01 s | 0,91 s | 0,89 s |
| Vitesse sur la neige | 35 km/h | 40 km/h | 40 à 60 km/h |

Le traceur trace des virages de 6,2 m de rayon au lieu de 5 à 8 m selon la pente. Un programme a ensuite déplacé les portes que des joueurs
simulés manquaient (`tests/reglage-des-portes.test.ts`). Il dit maintenant quelle règle est cassée au départ : une seule porte de travers
l'empêchait de bouger les autres.

## Jouer

La flèche donne toujours le côté et le moment. Trois choses changent, en slalom seulement :

- L'autre flèche pressée avant la fin du virage finit ce virage en 0,2 s, puis prend la nouvelle carre. Avant, elle le coupait net et l'on passait
  à l'intérieur de la porte.
- Une flèche lâchée là où le tracé tourne déjà de l'autre côté : le skieur commence à rouler ses skis, un peu et 0,15 s au plus.
- L'allure du joueur est réglée à 80 % de celle du coureur de référence.

| Portes manquées, sur 27 descentes de 61 portes (1 647) | 1ᵉʳ janvier | Maintenant |
|---|---|---|
| Clavier, réaction de 0,20 ou 0,28 s (8 descentes) | 1 | 0 |
| Clavier, 0,35 s, geste imprécis (4) | 6 | 4 |
| Clavier, toujours 0,1 s en retard (4) | 6 | 0 |
| Clavier, toujours 0,2 s en avance (4) | 8 | 1 |
| Souris (3) | 1 | 0 |
| Carre « Directe », clavier et souris (4) | 61 | 13 |

Un joueur au clavier qui réagit en 0,2 s et ne freine jamais descend en 57,7 s.

## Le corps et la caméra

- Le dos se pliait sur le côté jusqu'à sa limite et s'y arrêtait net : la tête prenait 20 g pendant une image. Il y arrive maintenant en douceur.
  Cela vaut pour les quatre disciplines.
- La caméra de slalom monte de 65 cm et recule de 20 cm. La prochaine porte est lisible 76 % du temps.
- Son tibia frappe presque chaque piquet, 0,06 s après sa main. La course le compte maintenant : 2,7 kg, soit 3 % de sa vitesse
  ([PIQUETS.md](PIQUETS.md#ce-que-cela-lui-coûte)).
- Il tourne avant la fin d'une poussée. L'arrière de son ski arrivait sur le bâton encore planté : il le lève maintenant avant
  (`src/game/athlete/start-push.ts`).
- Très penché, sa jambe intérieure devait se plier plus qu'un genou ne peut. Ses hanches restent maintenant là où ses deux jambes les
  portent (`src/game/athlete/posture.ts`).

## Limites

- À 26° et plus, ses skis sont à leur plus grande prise de carre, 75°, à chaque virage. Avec plus de 3 m de décalage dans un mur à 29°, il perd
  le rythme et manque des portes. Le tracé reste donc sous cette limite.
- Les vrais tracés sont plus décalés que celui du jeu dans les essais des études, pas forcément en course : aucune mesure de course n'a été
  trouvée.
- L'étude de Constance et la distance au piquet de Goodwin n'ont été lues que dans des extraits de recherche.
- Au clavier, le circuit International n'est plus gagnable en slalom pour un joueur simulé : il finit 24e, à 2,5 s du premier. À revoir.
- La place des portes, les aides au joueur et la hauteur de la caméra sont des choix.

## Vérifier

```bash
npx vitest run tests/slalom-reel.test.ts tests/vrais-virages.test.ts tests/carre-dosee.test.ts tests/aide-au-pilotage.test.ts
```

## Sources

- Spörri et al. 2016, tracés de 10/3 m et 10/4,5 m à 26°, durée des virages et forces : <https://pmc.ncbi.nlm.nih.gov/articles/PMC4772347/>
- Ogrin et al. 2021, tracé de 12/4 m à 16°, force pendant la conduite : <https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8042208/>
- Reid et al. 2020, tracés de 10 et 13 m à 19°, prises de carre : <https://pmc.ncbi.nlm.nih.gov/articles/PMC7739813/>
- Supej et Holmberg 2019, vitesses par discipline : <https://pmc.ncbi.nlm.nih.gov/articles/PMC6391578/>
- Étude de cas de l'université de Constance (extrait) : <https://ojs.ub.uni-konstanz.de/cpa/article/view/6526/5890>
- Goodwin, distance des skis au piquet (extrait) : <https://ojs.ub.uni-konstanz.de/cpa/article/view/1750/1649>
- Schladming 2026, 64 portes, 1 min 53 s 80 en deux manches : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md#sources)
