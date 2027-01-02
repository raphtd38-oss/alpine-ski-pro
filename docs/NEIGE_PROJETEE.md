# La neige en mouvement et sa lumière

Mise à jour : 24 décembre 2026. Ce document couvre la neige que lancent les skis, les traces qu'ils laissent, la lumière du
jour sur la piste et le mauvais temps. La physique de la descente ne change pas : mêmes temps, mêmes records.

![Avant et après, quatre disciplines](captures/neige/avant-apres.jpg)

![La neige lancée, vue d'autres caméras](captures/neige/vues.jpg)

## Ce qui n'allait pas

| Défaut de la version publiée | Mesure | Cause |
| --- | --- | --- |
| La piste de slalom était une page blanche, sans relief ni ombre. | Lumière de la neige de 1,20 à 1,41 en slalom, où 1 est déjà blanc, contre 0,52 à 0,92 en géant. | En plein jour, trois projecteurs éclairaient la piste, chacun quatre fois plus fort que le soleil. |
| La neige des skis restait au ras du sol. | 90 % des flocons sous 16 cm. | Des taches floues, sans lien avec ce que fait chaque ski. |
| Elle partait en arrière, comme soufflée par le skieur. | | La règle donnait aux flocons une vitesse vers l'amont. Dans la réalité, le skieur les laisse derrière lui. |
| Le ski intérieur poussait sa neige vers l'intérieur du virage. | | Erreur de signe. Les deux skis glissent vers l'extérieur et y poussent leur neige. |
| Les traces étaient des rubans plats, plus sombres que la piste. | | Aucune profondeur, donc aucune ombre. |
| « Couvert » et « Neige / brume » gardaient un ciel bleu et des taches de lumière. | | Le ciel ne connaissait pas le temps choisi. Aucun flocon ne tombait. |
| Un ski disparaissait parfois dans la neige. | 2,7 % des images de la descente, jusqu'à 16 mm. | Les skis suivent la neige en trois points. Entre eux, une bosse peut passer au-dessus. |

## Ce que fait la neige maintenant

### La neige lancée

`src/game/snow-throw.ts` calcule ce que chaque ski lance, `src/game/snow-cloud.ts` fait voler les flocons et
`src/render/snow-spray.ts` les dessine.

- **Quantité.** Un ski laboure la neige sur laquelle il glisse de côté. Le débit est la masse volumique de la neige, fois la
  longueur de carre, fois l'enfoncement, fois la vitesse du dérapage. Un virage coupé net ne lance que les éclats de sa
  rainure.
- **Enfoncement.** 1 mm pour 100 N, comme dans le solveur de la descente. La glace en laisse 40 %, un bord mou en donne plus.
- **Vitesse.** Une carre qui glisse sous une charge travaille d'à peu près cette charge fois le glissement. Un dixième de ce
  travail, donné à la neige déplacée, la fait partir à 5 m/s. La vitesse du dérapage s'y ajoute.
- **Direction.** Vers l'extérieur du virage, d'autant plus haut que le ski est sur la carre.
- **Trois sortes de neige.** Des miettes qui volent comme des cailloux, des grains que l'air freine, une poudre qui flotte et
  suit un peu le skieur.
- **Réceptions et chutes.** Un atterrissage chasse la neige des deux côtés. Dans une chute, chaque partie du corps qui
  touche la neige lance la sienne. Un ski qui s'est détaché lance la sienne là où il glisse et laisse sa propre trace, deux fois
  plus fine que celle du corps.
- **Ralenti.** Tout vient de la télémétrie enregistrée : le ralenti montre la même neige que la course. Une pause fige les
  flocons. Un saut dans le ralenti repart d'une piste propre.
- **Cadence.** Le vol est calculé exactement, sans dépendre du nombre d'images par seconde.

### Les traces

`src/game/ski-track.ts` calcule la forme, `src/render/ski-tracks.ts` la pose sur la piste.

- Un virage coupé laisse une rainure de quelques centimètres. Un dérapage laisse une bande raclée, aussi large que l'écart
  entre la spatule et le talon.
- La neige poussée forme un bourrelet du côté extérieur, avec des miettes autour.
- L'ombre de la rainure et du bourrelet vient de leur relief et de la direction du soleil.
- Un skieur qui tombe laisse une traînée de sa largeur. En l'air, il ne laisse rien.
- Au réglage élevé, les 200 derniers mètres restent visibles.

### La lumière du jour

- Les projecteurs sont éteints de jour. Ils servent encore au coucher de soleil et de nuit.
- Chaque piste a une exposition fixe, réglée sur l'orientation de sa pente, comme un cadreur règle sa caméra avant la
  course : 0,95 en slalom et en super-G, 1,10 en géant, 0,97 en descente.
- La lumière de la neige reste sous le blanc. Le relief, le damage et les ombres se voient sur les quatre pistes.

### Le mauvais temps

![Neige et temps couvert, avant et après](captures/neige/temps.jpg)

- **Couvert.** Plafond gris, lumière douce, presque pas d'ombres, montagnes pâlies par la distance.
- **Neige / brume.** Même ciel, visibilité de 260 m, et de la neige qui tombe (`src/render/snow-fall.ts`).
- Les flocons remplissent une boîte d'air de 12 × 7 × 12 m qui avance avec la caméra. Chacun garde sa place dans le monde :
  à 100 km/h, le skieur les traverse. Il n'en tombe pas sous le toit du portillon.
- Ils tombent à 1,2 m/s, à 25 % près. Une étude de terrain mesure 1,37 ± 0,22 m/s pour les flocons agrégés et
  1,14 ± 0,24 m/s pour les étoiles (Li, Guala et Hong, 2024).

### Les skis

Le ski dessiné est relevé juste assez pour que son dessus reste visible, et la jambe plie d'autant. Il en reste un point sur
41 sous la neige dans moins de 0,1 % des images, en super-G et en descente. En slalom et en géant : aucun.

## Mesures

Neige lancée par les deux skis, pilote automatique, descentes complètes (kg/s) :

| Discipline | Médiane | 90 % du temps, moins de | 99 % du temps, moins de | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Slalom | 1,7 | 3,9 | 7,5 | 11,2 |
| Géant | 1,9 | 3,6 | 6,4 | 10,6 |
| Super-G | 1,7 | 3,6 | 5,2 | 8,9 |
| Descente | 1,0 | 3,4 | 6,3 | 11,4 |

Lumière de la neige avant la correction de l'écran, exposition 0,84, autour des portes :

| | Avec les projecteurs | Sans |
| --- | ---: | ---: |
| Slalom | 1,20 à 1,41 | 0,49 à 0,72 |
| Descente | 0,83 à 1,25 | 0,49 à 0,72 |
| Super-G | 0,67 à 1,01 | 0,49 à 0,72 |
| Géant | 0,52 à 0,92 | 0,49 à 0,72 |

Sans projecteurs, cette lumière suit la pente : 0,158 + 0,676 × l'orientation au soleil, avec une erreur de 0,043. Avec eux,
l'erreur était de 0,266.

Calcul des flocons par image, au réglage élevé, dans le conteneur de test (processeur seul) : 0,1 à 0,4 ms par temps clair,
0,6 à 0,8 ms quand il neige.

L'image entière ne coûte pas plus cher : les projecteurs éteints rapportent plus que la neige ne prend. En rendu logiciel,
1280 × 720, au plus fort d'une gerbe, elle passe en moyenne de 2,28 à 1,84 s sur les quatre disciplines
([mesures](COUT_IMAGE.md)).

## Tests

| Fichier | Ce qu'il vérifie |
| --- | --- |
| `tests/snow.test.ts`, `tests/snow-contact.test.ts` | Rien en l'air, plus de neige en dérapage et sur la carre, côtés et tailles justes, nombre borné. |
| `tests/neige-projetee.test.ts` | Quatre descentes : même neige en course et au ralenti, à toute cadence, figée par la pause, traces posées sous les skis dessinés. |
| `tests/traces-ski.test.ts` | Forme des traces, ombre propre, changement de côté, sauts, nombre borné. |
| `tests/lumiere-neige.test.ts` | Exposition des quatre pistes, ciel couvert, brume. |
| `tests/neige-qui-tombe.test.ts` | Chute à la bonne vitesse, densité constante autour de la caméra, abri du portillon, pause. |
| `tests/racer-*.test.ts` | Skis jamais cachés par la neige pendant les quatre descentes. |
| `tests/browser/neige.spec.ts` | Dans le jeu : neige en virage, pause, nouvelle course, piste de slalom non surexposée, flocons. |

Deux règles des anciens tests étaient fausses et ont été corrigées : le côté du bourrelet du ski intérieur et la neige qui
partait en arrière. Les autres règles sont reprises telles quelles sur le nouveau code. Les modules `src/game/snow.ts` et
`src/game/snow-contact.ts` ont disparu.

## Limites

- La masse volumique de la neige damée (450 kg/m³), la part du travail donnée à la neige (un dixième) et le nombre de flocons
  par kilogramme sont des choix, jugés sur image. Aucune mesure de neige projetée par un ski n'a été trouvée.
- La neige du jeu est plutôt tendre. Avec la dureté d'une piste de course donnée par Komissarov, une carre à 45° sous
  1 000 N descendrait de 2,4 mm au lieu de 10. La quantité lancée est donc plutôt forte.
- Les flocons qui tombent sont dessinés plus gros que la moyenne mesurée (1 mm) : à cette taille, l'écran ne les montrerait
  pas.
- L'exposition ne change pas pendant la course, même quand le skieur passe à l'ombre.
- La fluidité sur une vraie carte graphique reste à mesurer.

## Sources

- S. Komissarov, *Modelling of carving turns in alpine skiing*, 2018 : sur une piste de course bien préparée, la carre tient
  tant qu'elle s'enfonce de moins de 5 mm environ, et les panaches de neige signalent un écart au virage coupé. Dureté
  0,21 N/mm³. [arXiv:1812.02539](https://arxiv.org/abs/1812.02539)
- N. Gao et coll., *Biodynamic analysis of alpine skiing with a skier-ski-snow interaction model*, 2024 : la neige résiste de
  côté avec 0,55 fois (dérapage) à 0,9 fois la charge du ski. [arXiv:2411.08056](https://arxiv.org/abs/2411.08056)
- J. Li, M. Guala, J. Hong, *Field investigation of 3D snow settling dynamics under weak atmospheric turbulence*, 2024 :
  vitesse de chute, taille et balancement des flocons. [arXiv:2406.08737](https://arxiv.org/abs/2406.08737)
