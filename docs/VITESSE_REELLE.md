# Vraie vitesse, flèches qu'on peut tenir et piste lisse

> **Depuis le 27 décembre 2026**, les skis et le corps suivent deux chemins, les portes sont plus décalées et l'air freine moins en super-G (0,27 m²
> debout, 0,17 m² en boule). La piste lisse commence 45 m avant le départ. `absorb` n'existe plus : la physique du corps fait ce travail.
> Les temps de cette page datent d'avant : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

25 décembre 2026. Le propriétaire demandait de retravailler les mouvements et la vitesse « pour que ça paraisse encore
plus réaliste et jouable en même temps ». Ce document décrit la première partie : la vitesse, les commandes, la neige sous
les skis et les tracés. Les gestes du skieur sont dans [GESTES.md](GESTES.md). La caméra suit dans un changement séparé.

![Le même endroit, avant et après](captures/vitesse-reelle/avant-apres.jpg)

## En bref

Un joueur simulé au clavier, qui ne freine jamais :

| | Avant | Après | Vraie course |
|---|---|---|---|
| Slalom | 81,7 s · 24 km/h | 54,9 s · 36 km/h | environ 57 s |
| Géant | 83,8 s · 57 km/h | 73,0 s · 65 km/h | environ 75,6 s · 65 à 70 km/h |
| Super-G | 102,0 s · 72 km/h | 80,8 s · 91 km/h | 83,4 s · 80 à 86 km/h |
| Descente (départ réduit) | 89,1 s · 80 km/h | 68,2 s · 104 km/h | — · 86 à 94 km/h |

La dernière colonne donne le temps des vainqueurs ([sources](JALON1_PORTES.md)) et la vitesse moyenne mesurée sur des
coureurs de Coupe du monde, toutes pistes confondues.

## Le skieur dose sa carre

**Cause.** Une flèche demandait la carre maximale. Le virage se fermait trop, les skis dérapaient et la moitié de la
vitesse partait dans la neige. Le seul moyen de finir était de tapoter la touche. Sur 24 descentes simulées où le joueur
tenait simplement la flèche pendant le virage, aucune ne passait toutes les portes, frein compris.

**Maintenant** (`src/game/edge-dosage.ts`), la flèche donne le côté et le moment, le skieur règle l'angle. Il met la carre
que demande le virage vers la prochaine porte, à la vitesse où il va, et jamais plus que ce que donne le joueur.

- Une flèche appuyée fait toujours tourner, tout de suite, du côté demandé : au moins un quart de la carre.
- Tenue là où le tracé ne demande rien, elle finit par tout donner (après 0,6 s, en 0,6 s).
- Trop tôt, le virage coupe à l'intérieur. Trop tard, il part au large. Rien ne tourne sans le joueur.
- C'est pareil frein tenu : la carre à fond jetait alors le joueur prudent à l'intérieur des portes. Il tombait plus
  souvent que celui qui ne freine jamais (93 descentes propres sur 128, 127 maintenant).

Le même dosage sert au clavier, à la souris, à la manette et au tactile. L'option « Prise de carre : directe » des réglages
rend l'ancienne commande.

## La vitesse des vraies courses

**L'air freinait deux fois trop.** La surface de traînée venait d'un réglage, pas d'une mesure. Elle est maintenant celle
qui redonne la force de l'air mesurée sur les coureurs par Gilgien et al. (2018).

| Surface de traînée, debout / en boule (m²) | Avant | Après |
|---|---|---|
| Slalom | 0,81 / 0,57 | 0,45 / 0,30 |
| Géant | 0,79 / 0,48 | 0,39 / 0,25 |
| Super-G | 0,79 / 0,40 | 0,34 / 0,20 (0,27 / 0,17 depuis le 27 décembre) |
| Descente | 0,76 / 0,36 | 0,35 / 0,17 |

Le frottement des virages est recalé avec elle (`src/game/turn-loss.ts`). Le bilan se compare alors à celui des coureurs :

| Force qui ralentit, en poids du corps | Neige : avant → après [mesuré] | Air : avant → après [mesuré] |
|---|---|---|
| Géant | 0,16 → 0,22 [0,20] | 0,14 → 0,08 [0,07] |
| Super-G | 0,06 → 0,16 [0,15] | 0,23 → 0,13 [0,09] |
| Descente | −0,08 → 0,05 [0,10] | 0,32 → 0,20 [0,13] |

L'air restait un peu fort en super-G et l'est encore en descente parce que le skieur du jeu y va plus vite que la moyenne des courses
mesurées. En descente, la piste du jeu a aussi moins de virages.

**Le temps réel est le réglage par défaut.** Le rythme « Calme » ralentissait la course à 80 %. Il reste au choix, comme
« Détente ». Un réglage déjà choisi par le joueur est gardé ; « Calme » écrit par défaut ne l'est pas.

**Derrière la ligne**, le skieur se redresse bras écartés et l'air le freine : 87 m pour s'arrêter depuis 130 km/h.

## Des jambes qui absorbent

**Cause.** À la vraie vitesse, chaque cassure du terrain lançait le skieur en l'air : 6 % du temps en super-G et en
descente, sans rien pour tourner. Il retombait jambes tendues, à 8 poids du corps.

Le skieur regarde maintenant la neige une demi-seconde devant ses skis (`absorb` dans `src/game/athlete/dynamics.ts`). Il
plie les jambes sur une bosse, les allonge derrière, et garde les skis au sol tant que ses jambes suffisent. Il tient compte
du retard de ses muscles. En l'air, il prépare la réception, genoux à 43°.

| | Avant l'absorption | Après |
|---|---|---|
| Temps en l'air, super-G | 6,1 % | 0 % |
| Temps en l'air, descente | 5,9 % | 1,5 % (le saut du tunnel de Wengen) |
| Genoux à la réception | 5° | 43° |
| Charge maximale, super-G | 7,8 poids du corps | 3,0 [2,8 mesuré] |
| Charge maximale, descente | 8,7 | 4,3, au saut |

Une bosse de 1 m prise à 94 km/h, qui ferait décoller un skieur raide : genoux à 86°, 133° dessus, 5° derrière, et les skis
ne quittent pas la neige.

Le genou est plus fort : 330 N·m au lieu de 245. C'est ce que demandent, sur un genou extérieur plié à 45°, les 3,2 poids du
corps mesurés en géant. Avec 245, le bas du dernier mur de Cortina écrasait le skieur à 5,4 poids du corps.

**Le corps suit mieux ses chaussures.** Au changement de carre, le corps dessiné arrivait 0,16 s après les skis, et le
tibia sortait de travers de sa chaussure. Il arrive 0,10 s après. L'angle entre les deux, dépassé 1 % du temps, passe de 17°
à 8° en slalom et de 23° à 18° en géant. Il reste trop grand en géant et en super-G : c'est l'objet du changement sur les
gestes.

## Une piste sans cassures

**Cause.** Le terrain mesuré a un point tous les 5 m, reliés par des triangles plats. À 100 km/h, le skieur passait une
arête toutes les 0,2 s, comme sur de la tôle ondulée.

La neige damée est maintenant une surface courbe continue, une spline cubique sur les mêmes points, découpée tous les
1,25 m (`smoothPiste` dans `src/game/course-v4.ts`). L'image et la physique lisent les mêmes triangles.

| Vers la ligne du coureur | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Plus forte cassure de pente, avant → après | 0,047 → 0,015 | 0,111 → 0,069 | 0,089 → 0,072 | 0,267 → 0,065 |
| Secousse à la vitesse de course (g, 99e centile sur 1 m) | 0,33 → 0,27 | 1,86 → 0,67 | 2,89 → 0,99 | 4,73 → 1,52 |

- La surface reste à moins de 46 cm du terrain mesuré en super-G, 24 cm en slalom, 17 cm en géant et 83 cm en descente, sur
  un vrai talus.
- Les parois de rocher au bord de la piste gardent leur forme mesurée (pente au-delà de 50°).
- Aucune marche entre la partie lisse et le reste : moins de 0,25 mm partout.

![La ligne bleue ne se casse plus sur les triangles](captures/vitesse-reelle/piste-lisse.jpg)

## Des portes qui tournent toutes

À la vraie vitesse, les anciens tracés alternaient des portes presque droites et des portes impossibles. Le slalom, le géant
et le super-G sont retracés, avec le même nombre de portes et les mêmes règles FIS. Chaque porte fait tourner, et la vitesse
reste régulière d'une porte à l'autre.

Le pilote de référence a une vitesse prévue dans chaque virage serré (`bendSpeed`). Il passait avant presque au pas dans
certains. Il sert de base aux adversaires, aux tests et au dosage de la carre.

Seize joueurs simulés de chaque sorte, sans aide :

| Descentes propres sur 16 (temps moyen) | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Bon | 16 (56,2 s) | 16 (73,1 s) | 16 (80,9 s) | 16 (68,6 s) |
| Habituel | 16 (58,7 s) | 16 (74,0 s) | 16 (81,9 s) | 16 (69,1 s) |
| Lent | 7 (63,3 s) | 11 (75,4 s) | 10 (83,0 s) | 16 (70,6 s) |
| Bon, à la souris | 16 (54,5 s) | 16 (72,5 s) | 15 (81,1 s) | 16 (68,0 s) |
| Habituel, qui freine | 14 (62,5 s) | 16 (76,4 s) | 16 (86,0 s) | 16 (73,3 s) |
| Prudent | 16 (77,8 s) | 16 (96,8 s) | 16 (101,3 s) | 16 (82,1 s) |

« Bon », « habituel » et « lent » réagissent en 0,20, 0,28 et 0,35 s, au clavier, et ne freinent jamais. « Prudent » réagit
en 0,28 s, freine tôt et roule à 60 % de la vitesse possible.

## Un choc ne casse plus la physique

- La force de la neige sous un ski a un maximum. Un appui violent pouvait dépasser 130 poids du corps et lancer le skieur à
  4,7 m de haut, ou arrêter la course avec « État physique invalide ».
- Le filet pousse le long de la pente, et non à l'horizontale. Au-delà de 5 m/s vers lui, le skieur tombe.

## Records et adversaires

Les temps des quatre disciplines repartent de zéro, le niveau et les circuits ouverts restent. Les 208 descentes des
adversaires sont simulées de nouveau ([temps](ADVERSAIRES.md)).

## Tests

Nouveaux : `carre-dosee`, `absorption`, `piste-lisse`, `solveur-robuste`, et dans `game-pace` les réglages et les records.

Tests modifiés parce que la règle a changé :

| Test | Ce qui change, et pourquoi |
|---|---|
| `game-pace` | Le temps réel est le défaut. Le lissage des touches par rythme n'existe plus, ses tests non plus |
| `simulated-player` (outil) | Le joueur simulé au clavier tient la flèche pendant le virage, comme le jeu le permet |
| `reglage-des-portes` (outil) | Juge les tracés avec des joueurs qui tiennent la flèche ; une porte doit faire face à la ligne |
| `sans-freiner` | Vérifie en plus que la ligne passe du côté du bon piquet : un tracé trouvé par la recherche trichait |
| `adversaires` | Moins d'écart d'allure en slalom, où les vingt premiers finissaient en une demi-seconde |
| `depart-portillon` | Lit la version des records au lieu de l'écrire |
| `game.spec` | Lit la carre pendant que la touche est tenue. Relâchée, elle revient à plat en 0,3 s |
| `touch-controls.spec` | Compare la boule sur 1,5 s au lieu de 0,7 s : l'air réel la rend utile plus tard |
| `veneto-lidar.spec` | Le super-G reste au sol ; le vol et la réception se vérifient au tunnel de Wengen |
| `athlete-disciplines.spec` | 1 300 images au moins en descente au lieu de 1 500 : elle dure 70 s et non 80 |
| `collision-v4.spec` | Même test, départ dans l'axe de la piste : à Wengen, tout droit, le skieur atteignait le filet |

## Limites

- Un joueur qui réagit en 0,35 s et ne freine jamais manque encore des portes, surtout en slalom.
- En descente, la piste du jeu ne tourne que 16 % du temps, contre 55 % mesuré : le départ est réduit et Wengen manque de
  ses longues courbes.
- La charge la plus forte d'un virage (1,2 à 1,5 poids du corps) reste sous les 2,8 à 3,2 mesurés en géant et en super-G.
  Les tracés sont choisis pour qu'on puisse passer sans freiner : leurs virages sont plus ouverts que les vrais.
- La piste lisse ajoute environ 110 000 sommets. Dans le navigateur de test, qui calcule l'image sans carte graphique, une
  image prend 16 à 25 % de temps en plus. L'effet sur une vraie carte reste à mesurer par le propriétaire.

## Sources

- Gilgien, Kröll, Spörri, Crivelli, Müller, « Application of dGNSS in Alpine Ski Racing: Basis for Evaluating Physical
  Demands and Safety », 2018 : <https://pmc.ncbi.nlm.nih.gov/articles/PMC5845727/>. Forces, air, neige et durée des virages.
- Supej, Holmberg, « Recent Kinematic and Kinetic Advances in Olympic Alpine Skiing », 2019 :
  <https://pmc.ncbi.nlm.nih.gov/articles/PMC6391578/>. Vitesses par discipline.
- Vitesses et durées des quatre disciplines, 2018 : <https://pmc.ncbi.nlm.nih.gov/articles/PMC6308179/>.
- Komissarov, coût d'un virage coupé, 2022, DOI 10.1007/s12283-022-00367-4.
