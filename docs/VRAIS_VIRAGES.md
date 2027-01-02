# Vrais virages : des portes décalées, des skis qui passent sous le corps

27 décembre 2026. Le propriétaire demandait d'améliorer surtout « le réalisme, la physique, le skieur, toutes les
disciplines ». Ce document compare le jeu à des coureurs mesurés, dit ce qui clochait et ce qui a changé.

![Avant et maintenant](captures/vrais-virages/avant-apres.jpg)

## En bref

- Dans un virage de géant, la neige pousse un coureur de Coupe du monde avec **deux fois son poids**. Dans le jeu :
  1,4 fois. Maintenant : 1,95 fois.
- La cause principale n'était pas dans la physique, mais dans les parcours : les portes étaient presque en ligne. Elles
  sont maintenant décalées comme sur de vraies courses en géant, super-G et descente, et moitié plus qu'avant en slalom.
- Le corps et les skis suivent maintenant deux chemins : les skis font le grand tour, le corps passe à l'intérieur et
  bascule d'un virage à l'autre par-dessus les skis.
- Les genoux travaillent à quelques degrés près comme ceux de coureurs mesurés, slalom compris.
- Tout se passe toujours sans freiner, flèche tenue, dans les quatre disciplines.

## La force de la neige pendant un virage

![Force pendant un virage](captures/vrais-virages/force.jpg)

Gilgien et ses collègues ont mesuré des coureurs sur des parcours de Coupe du monde, avec un GPS et un modèle du corps.
Leur article donne la force par dixième de virage, du changement de carres au suivant. Le même calcul est fait sur le
coureur de référence du jeu (`tests/turn-cycles.ts`) :

| | | Avant | Maintenant | Mesuré |
|---|---|---|---|---|
| Géant | Force médiane (× le poids) | 1,25 | 1,33 | 1,46 |
| | Un virage dure | 1,47 s | 1,52 s | 1,47 ± 0,41 s |
| | Temps passé à tourner | 78 % | 81 % | 93 % |
| | Écart moyen avec les dix points mesurés | 0,41 | 0,14 | |
| Super-G | Force médiane | 1,30 | 1,42 | 1,42 |
| | Un virage dure | 2,06 s | 2,08 s | 2,28 ± 0,73 s |
| | Temps passé à tourner | 68 % | 70 % | 79 % |
| | Écart moyen avec les dix points mesurés | 0,22 | 0,09 | |
| Descente | Force médiane | 1,06 | 1,13 | 1,21 |
| | Temps passé à tourner | 18 % | 42 % | 55 % |
| Slalom | Force médiane | 1,14 | 1,32 | non mesurée là |
| | Force moyenne du dixième le plus chargé | 1,37 | 2,29 | 1,9 à 2,1 en moyenne de la porte à la fin du virage |

La mesure du slalom vient d'une autre étude (Spörri 2016, sur le dos), avec des portes décalées de 3 et 4,5 m.

### Pourquoi cette forme

Un calcul tout simple redonne la courbe mesurée à un vingtième du poids près : une masse posée au bout d'une jambe, au-dessus de
skis qui font des arcs presque réguliers, relâchés vite et chargés plus lentement. Le corps se comporte comme un
**pendule à l'envers**. La force monte tard, après le début du virage, parce que le corps continue de basculer pendant
que les skis tournent déjà. Il a donc fallu séparer les deux chemins, au lieu de pencher un bloc.

## Les parcours

![Les lignes vues du ciel](captures/vrais-virages/traces.jpg)

« Décalage » : distance entre un piquet de virage et la ligne droite qui joint ses deux voisins.

| | Avant | Maintenant | Mesuré en Coupe du monde |
|---|---|---|---|
| Slalom, décalage | 0,9 m | 1,4 m (jusqu'à 2,9 m) ; 1,8 m depuis le 28 décembre, [piquets plus près](PIQUETS.md) ; 2,35 m depuis le 2 janvier, [vrai rythme](SLALOM_REEL.md) | 3 et 4,5 m dans les essais de Spörri |
| Géant, décalage | 2,2 m | 5,2 m | 7,5 ± 2,9 m |
| Super-G, décalage | 6,3 m | 8,4 m | 12,4 ± 10,1 m |
| Descente, décalage | 7,3 m | 11,3 m | 29,0 ± 26,9 m |
| Slalom, d'une porte à l'autre | 8,6 m | 8,4 m | 6 à 13 m (règle FIS) |
| Géant | 25,6 ± 5,7 m | 26,0 ± 2,2 m | 26,2 ± 2,3 m |
| Super-G | 46,5 ± 11,6 m | 47,0 ± 5,3 m | 49,5 ± 5,7 m |
| Descente | 87 ± 29 m | 86 ± 20 m | 79 ± 37 m |

Deux écarts restent, et il faut les connaître :

- **Le slalom tourne encore moins qu'un vrai** (corrigé en partie le 2 janvier 2027, [SLALOM_REEL.md](SLALOM_REEL.md)). Plus décalé, il faisait manquer des portes aux joueurs qui réagissent en
  0,28 s. La jouabilité a été gardée.
- **En géant, les portes sont plus décalées sur le plat (5,8 m) que dans le raide (4,5 m).** Sur les vraies courses c'est le
  contraire. Dans le raide, un tracé plus tournant obligeait à freiner, ce que le propriétaire ne veut pas.

Le traceur (`src/game/course-setter.ts`) fait trois choses de plus : il écarte les portes dans le raide du slalom, il
parcourt sa ligne et adoucit les virages plus serrés que ce que les skis savent tailler, puis il tourne chaque porte face
au coureur. Pour adoucir, il compte aussi la pente qui tire le coureur hors du virage : aux portes 6 à 8 du géant, elle
prenait jusqu'à un sixième de ce que tiennent les skis, et des joueurs un peu en retard y tombaient. Voir [TRACAGE_COUPE_DU_MONDE.md](TRACAGE_COUPE_DU_MONDE.md).

## Ce qui a changé dans la physique

Chaque ligne : le défaut constaté, puis sa cause.

### Le virage

- **Le skieur penchait en bloc.** Le corps a maintenant son propre mouvement par-dessus les skis
  (`src/game/athlete/body-path.ts`, `dynamics.ts`). Pencher pousse les skis de l'autre côté, autant que leurs carres
  tiennent, pas plus.
- **« Il te met une feinte ».** La réaction de cet appui jetait les skis vers l'extérieur au début du virage. Elle est
  limitée à ce que tiennent les carres, et la neige ne donne plus jamais de vitesse au skieur, même après un choc.
- **Les skis étaient trois à cinq fois trop raides.** Ils se cintrent maintenant en virage ; la neige damée s'écrase pour de bon
  au-delà de 8 mm au lieu de renvoyer le ski.
- **Les carres se mesuraient par rapport à l'horizontale**, pas à la neige : en dévers, elles butaient trop tôt.
- **Le skieur perdait sa vitesse en pivotant.** Il la règle maintenant comme un coureur : skis un peu en travers au début du
  virage (15 à 20°), puis taillés.
- **En dévers, le ski léger vibrait.** Son frottement était calculé avec un temps de retard. En géant, 1,4 % du temps de virage avant,
  0,01 % maintenant.
- **À petite vitesse, les skis ne tournaient presque plus** : 10 m de rayon à 14 km/h en slalom, 62 m en super-G. Les jambes
  les font maintenant tourner, en dérapant : 5 m.

### Le corps

- **Les jambes du slalom** se pliaient après le virage au lieu de pendant. Le corps monte et descend plus vite en slalom.
- **Les jambes dessinées penchaient comme les chaussures.** Le corps est maintenant dessiné là où la physique le met.
- **Le bâton extérieur sautait** dans les virages très penchés. Le « côté » de la jambe était pris à l'horizontale ; or la
  jambe extérieure d'un coureur penché de 65° est presque couchée sur la neige, et son côté regarde le ciel.

| Angle du genou (180° : jambe tendue) | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Changement de carres, jeu / mesuré | 97 / 93 | 95 / 102 | 95 / 98 | 97 / 95 |
| Jambe extérieure | 124 / 129 | 135 / 132 | 128 / 127 | 133 / 128 |
| Jambe intérieure | 65 / 67 | 66 / 64 | 66 / 60 | 69 / 58 |

### Le reste

- **La touche Espace (« impulsion ») ne faisait presque rien** : 0 cm. Il se détend maintenant : 9 à 20 cm sur le plat, et
  1 s de vol sur la bosse de Wengen à 740 m du départ (137 cm de haut, 39 m de long).
- **Le départ passait sur un pli de neige** jusqu'à 7,6° : la piste lisse commence maintenant 45 m plus haut.
- **Derrière la ligne**, des filets invisibles faisaient tomber le coureur. Il met maintenant ses skis en travers, s'arrête et se
  redresse. Sur 300 arrêts simulés : 0 chute, tous arrêtés en moins de 6 s. L'aire d'arrivée est damée : au plus
  2,2 m de neige déplacée au plus en descente, 1,6 m en super-G, 1 m ailleurs.
- **Tombé à 130 km/h, le skieur planait** 4 m au-dessus de la neige. Il glisse maintenant dessus.
- **Une chute pouvait tourner une hanche de 97°**, ou laisser le skieur accroupi sur ses skis. Causes et remède :
  [Chutes](SKIEUR.md#chutes).
- **Un skieur dessiné en pleine course** (essais, ralenti ouvert en son milieu) partait les hanches immobiles. Elles restaient
  jusqu'à 16 cm au-dessus de leur place, sur des jambes presque droites. Elles partent maintenant à la vitesse des skis.
- **La caméra** suit le milieu du tracé, pas chaque virage de la ligne.

## Vitesses et temps

Le coureur de référence, qui connaît la piste par cœur :

| | Maintenant | Vraie course |
|---|---|---|
| Slalom | 61,1 s · 35 km/h | environ 57 s (Planai 2026, 1 min 53 s 80 en deux manches) |
| Géant | 75,9 s · 66 km/h | environ 75,6 s (Adelboden 2026, 2 min 31 s 23 en deux manches) |
| Super-G | 83,1 s · 91 km/h | 83,41 s (Cortina 2026) |
| Descente (départ réduit) | 69,7 s · 105 km/h | pas de temps publié pour ce tronçon |

Le géant et le super-G vont donc à l'allure des vrais vainqueurs, à une demi-seconde près. Le slalom restait 7 % plus lent ; il est aussi
à l'allure du vainqueur depuis le 2 janvier 2027 ([SLALOM_REEL.md](SLALOM_REEL.md)). La cause d'alors : le
coureur garde une réserve dans chaque virage et ralentit pour la garder. En super-G, l'air le freinait un quart de plus que mesuré : la surface passe de 0,34 à 0,27 m²
debout et de 0,20 à 0,17 m² en position de recherche de vitesse.

## Jouer

Rien ne change dans les commandes : la flèche donne le côté et le moment, le skieur dose sa carre.

- Avant, une flèche tenue dans un virage doux finissait en virage à fond. Dans un virage que le tracé demande vraiment, elle garde maintenant
  la bonne carre. 40 joueurs prudents simulés en descente : 4 chutes avant, 0 maintenant.
- Le skieur voit venir le virage que prépare la touche : le corps part avant les skis.
- **Une flèche lâchée un dixième trop tôt mettait les skis à plat d'un coup**, en plein virage de slalom. Le skieur finit maintenant son
  virage : il relâche sa carre en 0,2 s, et seulement tant que le tracé tourne encore de ce côté. En slalom, les joueurs au
  clavier qui réagissent en 0,28 s, ou qui skient prudemment, manquent deux fois moins de portes. En géant, les joueurs prudents ne tombent plus.
- Sur 236 joueurs simulés (59 par discipline, clavier et souris, réactions de 0 à 0,28 s, sans freiner pour la plupart), 229
  passent toutes les portes. Cinq en manquent une au slalom. Deux tombent dans le dernier mur du géant : ils y arrivent 3 m/s plus vite
  que le coureur de référence, réagissent en 0,28 s et ne freinent jamais.
- **L'option « Directe » est faite pour les experts.** Un joueur parfait passe tout. Un joueur qui réagit en 0,2 s
  tombe ou manque des portes plus souvent qu'avant.

## Quand il neige

La neige fraîche tient moins. Le skieur ne le savait pas : il prenait ses virages comme sur une piste de course, et tombait en
super-G. Il compte maintenant sur ce que la neige du jour tient (`snowHold`, `src/game/surface.ts`) pour sa vitesse, sa carre et
l'inclinaison du corps.

Elle tenait aussi trop peu : 77 % d'une neige de course. Sous quelques centimètres de neige fraîche, les carres
retrouvent la piste damée : elle tient maintenant 86 %. Cette part est une estimation, faute de mesure trouvée.

Le coureur de référence met 4 à 9 % de temps en plus quand il neige, sans manquer une porte.

## Vérifier

| Test | Ce qu'il garde |
|---|---|
| `tests/vrais-virages.test.ts` | Portes, force par dixième (écart moyen sous 0,2), durée et part des virages, virages lents |
| `tests/sans-freiner.test.ts` | 24 joueurs par discipline passent sans freiner |
| `tests/freiner-en-virage.test.ts` | Le frein laisse la carre que donne la flèche |
| `tests/carre-dosee.test.ts` | La flèche tenue, tenue trop longtemps, lâchée un peu trop tôt |
| `tests/neige-fraiche.test.ts` | Le coureur et huit joueurs par discipline quand il neige |
| `tests/steer-response.test.ts` | Ce que les skis tiennent, sur neige de course et sur neige fraîche |
| `tests/racer-*.test.ts` | Postures possibles, genoux, bâtons |
| `tests/falls-any-way.test.ts` | Des chutes lancées n'importe comment gardent un corps entier et finissent couchées |
| `tests/solveur-robuste.test.ts` | Aucun choc ne lance le skieur ni ne lui donne de vitesse |
| `tests/reglage-des-portes.test.ts` | Outil : rejoue le réglage des portes d'une discipline |

`tests/athlete-course.test.ts` lance maintenant onze départs par rythme de boutons au lieu de sept, avec les mêmes parts
exigées : avec sept, un rythme qui passe quinze fois sur vingt et une pouvait n'en réussir que deux.

## Ce qui est estimé, pas mesuré

Le pendule plan et ses durées, la raideur des skis, la largeur des arcs par rapport au rayon de cote, l'angle des skis au
début du virage par discipline, les vitesses de mouvement du corps, la réserve du coureur, la distance de 1 à 1,9 m entre
la ligne et le piquet, le rayon minimal d'une ligne, l'arrêt derrière la ligne, la poussée de la touche Espace, les
virages lents menés par les jambes, la fin du virage après la touche, la tenue de la neige fraîche et la surface à l'air du super-G (déduite de la traînée mesurée, 0,09 fois le poids).

## Sources

- Gilgien et al. 2018, *Application of dGNSS in Alpine Ski Racing: Basis for Evaluating Physical Demands and Safety* (force
  par dixième de virage, durées, traînées) : <https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5845727/>
- Gilgien et al. 2015, *Characterization of Course and Terrain and Their Effect on Skier Speed in World Cup Alpine Ski
  Racing* (décalages, distances, pentes, vitesses) : <https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4356573/>
- Spörri et al. 2012, *Course setting and selected biomechanical variables related to injury risk in alpine ski racing*
  (inclinaison en géant) : <https://pmc.ncbi.nlm.nih.gov/articles/PMC3505866>
- Spörri et al. 2016, *Sidecut radius and the mechanics of turning* (rayon, carres et dérapage en géant) :
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC4717421/>
- Spörri et al. 2016, *Course Setting as a Prevention Measure for Overuse Injuries of the Back in Alpine Ski Racing* (force en
  slalom, 10 m entre les portes, 3 et 4,5 m de décalage) : <https://pmc.ncbi.nlm.nih.gov/articles/PMC4772347/>
- Reid et al. 2020, *Alpine Ski Motion Characteristics in Slalom* (carres, rayons, angle des skis) :
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC7739813/>
- Alhammoud et al. 2020, *On-Field Ski Kinematic According to Leg and Discipline in Elite Alpine Skiers* (genoux) :
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC7739787/>
- Supej et Holmberg 2019, *Recent Kinematic and Kinetic Advances in Olympic Alpine Skiing* (vitesses moyennes) :
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC6391578/>
