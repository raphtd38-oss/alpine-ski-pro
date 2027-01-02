# Filets : ils se creusent et freinent le coureur

28 décembre 2026. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique, le skieur, toutes les
disciplines », et se servir beaucoup de Blender.

![Le même choc, avant et maintenant](captures/filets-souples/avant-apres.jpg)

## En bref

- Un coureur qui part dans le filet s'y enfonce de quelques mètres. Le filet se creuse, les piquets se couchent puis s'arrachent, et il
  s'arrête en une seconde environ. Avant, le filet était un mur : toute la vitesse vers lui partait en un instant.
- Le filet a sa vraie taille : 2 m de haut, un piquet tous les 1,90 m, des mailles de 5 cm. Avant : 1,10 m de haut, un piquet tous les
  24 m.
- Il y a une, deux ou trois rangées, selon la vitesse à laquelle on arriverait à cet endroit.
- Les arbres, les juges, le public et les pylônes sont derrière un couloir vide de 8 m. Avant, certains étaient à 50 cm du filet.
- Qui frôle le filet sans tomber y laisse de la vitesse et repart. Qui s'y enfonce de plus de 1,50 m tombe.
- Derrière le filet, le coureur tombé suit le vrai terrain : un talus le ralentit, une bosse le lance en l'air.

| Coureurs tombés pris au hasard, qui touchent le filet | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Vitesse en arrivant : la moitié à plus de, un sur dix à plus de | 36, 52 km/h | 42, 60 km/h | 63, 82 km/h | 56, 91 km/h |
| S'enfonce dans le filet : avant | 0 m | 0 m | 0 m | 0 m |
| Maintenant : la moitié de plus de, un sur dix de plus de | **1,8**, 1,9 m | **3,8**, 6,5 m | **3,3**, 8,0 m | **2,4**, 4,6 m |
| Freinage habituel : avant, sur 1/120 s | 41 g | 78 g | 92 g | 68 g |
| Maintenant, sur 1/20 s | **2,1 g** | **1,8 g** | **3,0 g** | **2,7 g** |
| Temps habituel pour s'arrêter | 1,2 s | 1,2 s | 1,2 s | 1,3 s |
| Piquets arrachés : habituellement, un sur dix plus de | 2, 20 | 4, 17 | 12, 32 | 17, 47 |

56, 180, 172 et 128 coureurs dans l'ordre des disciplines. Lancés tout droit sur leurs skis, jusqu'à 147 km/h, 435 autres coureurs ne
dépassent jamais 8,0 m.

![Les filets des quatre pistes, avant et maintenant](captures/filets-souples/quatre-disciplines.jpg)

## Pourquoi

Le filet était une ligne. À chaque pas de calcul, le jeu remettait le coureur du bon côté et lui ôtait sa vitesse vers le filet. Un
coureur de super-G perdait ainsi 27 km/h en un cent-vingtième de seconde, l'équivalent de 90 fois son poids. Un filet de course sert à
l'inverse : il cède, et il ralentit sur plusieurs mètres.

## La physique

Vu de dessus, chaque rangée est une corde de petites masses, une tous les 47,5 cm. Un piquet la tient toutes les quatre masses
(`src/game/soft-net.ts`).

- **Le filet pèse.** 250 g par mètre, plus 900 g par piquet. Le coureur doit les entraîner avec lui.
- **Le filet a du mou**, 6 %, puis se tend.
- **Les piquets** plient, se couchent quand on les pousse de 55 cm, puis sortent de la neige quand leur pied a été tiré de 1,50 m.
- **Le frottement** du filet sur le coureur et sur la neige le ralentit aussi le long du filet.
- **Le corps et le filet sont calculés ensemble**, 120 fois par seconde. Un calcul l'un après l'autre éclate : une corde très légère
  avec un homme de 88 kg dedans.
- **Seuls 60 m de filet de chaque côté** du coureur sont calculés, et la fenêtre s'allonge quand il avance ou quand le filet qu'il
  tire en approche le bout.
- **Au bout du couloir de 8 m**, une dernière retenue arrête ceux qui vont trop vite : 15 g au plus vers le filet, et le frottement du
  filet en plus. En géant une chute sur quinze va
  jusque-là, en super-G une sur neuf ; en slalom et en descente, aucune.

### Derrière le filet, le vrai terrain

Le coureur passe maintenant la ligne du filet. Il arrive donc sur de la neige que personne n'a damée : talus, fossés, rochers. L'essai
automatique des chutes a montré ce qui n'allait pas : derrière le filet du départ de Wengen, le bras du coureur sautait de 28 cm en
une image. Un corps qui glissait suivait le sol comme un rail. Il gardait toute sa vitesse en montant un talus, et passait d'une pente
à l'autre en un instant (`src/game/crash-slide.ts`).

- **Un talus tourne sa vitesse** : il paie la montée. Contre un mur, il s'arrête.
- **Une bosse le lance** : si le sol descend plus vite que lui, il quitte la neige, vole et retombe plus loin. En super-G, une chute sur
  cinquante monte à plus de 4 m au-dessus du sol, après la bosse de 775 m.
- **Le filet qui l'a pris le suit en l'air** et le retient. Qui passe au-dessus d'un filet qu'il n'a pas touché n'est pas retenu.
- **Le corps que l'on voit vole avec la physique** (`src/render/racer/fall.ts`). Avant, il était retenu près du sol. Sur 72 chutes, un
  membre va au plus à 19 cm par image du bassin, comme dans le jeu en ligne.
- **Près d'un rocher ou d'un fossé, le filet cède moins**, 2 m au moins. Cela concerne 11 % des filets du super-G, surtout le départ de
  Cortina entre deux parois de 20 à 30 m, et 4 % de ceux de la descente. En slalom et en géant, aucun.

### Une, deux ou trois rangées

Le jeu lance un coureur tombé tout droit depuis chaque point de la trajectoire de course, et un peu de travers. Il regarde à quelle
vitesse ce coureur arrive dans le filet. Il y a deux rangées à partir de 7 m/s vers le filet, trois à partir de 12 m/s, sur 40 m avant
l'endroit du choc et 20 m après. Les rangées sont à 2 m l'une de l'autre.

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Filet avec une rangée | tout | 30 % | 15 à 22 % | 36 à 40 % |
| Deux rangées | aucun | 65 % | 22 à 38 % | 21 à 23 % |
| Trois rangées | aucun | 5 % | 48 à 56 % | 38 à 44 % |

Les deux valeurs sont celles des deux côtés de la piste.

## Le dessin

- **Le filet suit la physique.** Autour du coureur, il est coupé et remplacé par une nappe souple de cinq cordes, tirée par la corde de
  la physique, posée sur la neige, et repoussée par le corps que l'on voit : tête, bras, jambes, skis
  (`src/render/nets/cloth.ts`). Aucun fil ne reste dans le corps, et les piquets gardent leur longueur.
- **Le reste ne coûte presque rien** : des bandes de 114 m qui ne bougent pas (`src/render/nets/view.ts`).
- **Les mailles** sont calculées dans la couleur du filet. De près on voit chaque fil de 3 mm. De loin, le filet cache la bonne part de
  ce qui est derrière, plus quand on le regarde en long.
- **Le piquet** est modelé dans Blender (`scripts/nets/pole.py`) : tube de 35 mm, bouchon, deux attaches à crochet.
- **L'ombre** du filet et des piquets est dessinée sur la neige, là où le soleil arrive vraiment.
- **Au ralenti**, le coureur est ramené dans le filet là où il l'avait poussé, dans un sens comme dans l'autre.

### Réglé sur Blender

`scripts/nets/twine.py` fait calculer par Cycles dix mètres de filet, fil par fil, sous dix angles et cinq soleils. Le jeu, avec sa
formule, s'en écarte de 0,8 % pour la part de paysage cachée. Pour la lumière, l'écart est de 0,025 pour une moyenne de 0,27.

## Un couloir vide derrière

Un filet qui cède de 8 m ne sert à rien s'il y a un sapin derrière. Tout a reculé de 8 m, sauf près de l'arrivée, où le filet rejoint la
barrière matelassée.

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Personne la plus proche du filet : avant | 0,7 m | 0,5 m | 0,6 m | 0,8 m |
| Distance habituelle maintenant | 9,9 m | 9,9 m | 9,8 m | 9,9 m |
| Arbre le plus proche : avant | 3,0 à 3,6 m | 3,0 à 3,6 m | 3,0 à 3,6 m | 3,0 à 3,6 m |
| Maintenant | 8,8 m | 8,8 m | 8,8 m | 8,8 m |

Entre 50 et 290 arbres par piste ont été retirés le long des filets, sur 17 000 à 68 000. Quatre pylônes d'éclairage ont reculé.

## Ce que cela coûte

- **Physique** : 0,1 à 0,3 ms par pas quand le coureur est dans le filet, rien le reste du temps.
- **Image** : la nappe demande environ 2 ms par image, seulement quand le filet bouge.
- **Course** : en super-G, qualité haute, 353 appels de dessin contre 356 avant, et une image pas plus lente.
- **Chargement** : placer les filets et mesurer le terrain derrière eux prend 0,04 à 0,11 s, une fois par piste.

## Limites

- **Je n'ai trouvé aucune mesure publiée** de l'enfoncement d'un coureur dans un filet, ni de sa décélération. Raideur, mou, frottement,
  force des piquets et retenue au bout du couloir sont mes hypothèses. Le résultat est du même ordre que les notices : trois rangées à
  2 m l'une de l'autre arrêtent un coureur tombé, et il faut environ 60 m de filet, dont 40 m avant le point de choc.
- Le fil de 3 mm, la forme des attaches et les couleurs sont aussi mes choix.
- Ce sont des filets de type B, posés sur des piquets. Les grands filets de type A, suspendus à des mâts dans les virages les plus
  rapides, n'existent pas encore dans le jeu.
- Un ski peut glisser sous le filet, mais une maille n'accroche pas une fixation.
- À plus de 100 km/h, un fil ou un piquet peut couper dans le bras du coureur pendant une image ou deux.
- Le filet couché ne se relève pas : il est raccroché pour le départ suivant.

## Vérifier

- `tests/filets-souples.test.ts` : dans chaque discipline, les rangées, leur distance aux portes, le couloir vide, un coureur tombé
  freiné sur quelques mètres, un frôlement qui rend le coureur, un filet qui pend sans traverser le corps ni la neige, des piquets qui
  gardent leur longueur, un filet neuf pour la course suivante.
- `tests/chute-relief.test.ts` : une glissade sur un talus, contre un mur et par-dessus une bosse, la place derrière chaque filet, et le
  corps dessiné qui vole avec la physique sans qu'un membre saute.
- `tests/filets.test.ts` : le filet dessiné est celui qui retient, et 60 coureurs tombés par discipline ne passent jamais le couloir.
- `tests/browser/collision-v4.spec.ts` : une chute dans le filet en haut du super-G, dessinée jusqu'à l'arrêt du corps. Retenu par le
  filet, le coureur glisse ensuite dans le mur de départ et s'arrête 25 s après le choc, contre 12 s avant. Le contrôle a donc cinq
  minutes au lieu de trois : les machines de GitHub dessinent sans carte graphique, et vont du simple au double.
- `__ski.runIntoNet(z, côté, vitesse, angle, tombé)` en développement lance un coureur dans le filet où l'on veut.

## Sources

Lues seulement par les extraits que donne le moteur de recherche ; les notices elles-mêmes ne s'ouvrent pas depuis cette session.

- Barry, notice des filets B, révision 5 : rangées à 2 m au moins l'une de l'autre, première rangée à 6 m au moins de la porte.
  [skidor.com](https://www.skidor.com/download/18.15d792881952ef1f37187c8d/1740637611168/Guide%20till%20att%20s%C3%A4tta%20s%C3%A4kerhetsn%C3%A4t.pdf).
  Révision 2 : 1,80 à 1,95 m entre deux piquets.
  [atwolff5303.wordpress.com](https://atwolff5303.wordpress.com/wp-content/uploads/2012/01/barry-b-net-installation-guidelines.pdf)
- World Cup Supply, guide 2015 : piquets tous les 1,5 à 2,2 m, 60 m de filet pour ralentir un coureur tombé, dont 40 m au-dessus du
  point de choc probable. [worldcupsupply.com](http://worldcupsupply.com/wp-content/uploads/2015/02/WCS-B-NET-GUIDELINES-FINAL-2015.pdf)
- Mailles de 50 mm, piquets en polycarbonate de 35 mm sur 2,5 m. [fallline.com](https://store.fallline.com/b-net/)
- Trois rangées à 2 m l'une de l'autre arrêtent le coureur tombé. [frandl-sports.com](https://frandl-sports.com/en/portfolio-item/safety-nets-type-c/)
- Les filets absorbent l'énergie en tirant les piquets hors de la neige. [WPI](https://www.wpi.edu/listen/wpi-podcast/e28-engineering-safer-skiing-christopher-brown-mechanical-and-materials-engineering)
- Bere et al. 2013, 69 accidents en Coupe du monde : près de la moitié touchent un filet ou du matériel, six blessés seulement le sont en
  étant arrêtés par lui. [klokeavskade.no](https://www.klokeavskade.no/globalassets/publications/bere_2013_sjmss_a-systematic-video-analysis-of-69-injury-cases-in-wc-alpine-skiing.pdf)
