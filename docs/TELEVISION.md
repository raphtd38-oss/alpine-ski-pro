# La course à la télévision

2 janvier 2027. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique, le skieur, toutes les
disciplines ».

![Le même instant dans les quatre disciplines, avant et maintenant](captures/television/avant-apres.jpg)

## En bref

- Le ralenti est filmé par de vrais postes de télévision : 53 cadreurs, chacun sur sa plateforme, au bord des quatre pistes.
- Le coureur est grand à l'image : un tiers de la hauteur. Avant, il en occupait un vingt-cinquième.
- Plus aucun arbre ne passe devant lui, sur la trajectoire du coureur de référence.
- Le ralenti va du portillon jusqu'à l'arrêt du coureur. Il ralentit tout seul sur les virages les plus appuyés, un saut, une chute et
  le passage de la ligne.
- Après la ligne, le coureur se relève vraiment. En descente, il restait plié en deux.

![Les quatre arrivées, filmées par le cadreur de la ligne](captures/television/arrivees.jpg)

## Pourquoi c'était faux

1. **La caméra volait à côté du coureur.** Elle le suivait à distance fixe, entre 10 et 20 m au-dessus de la neige. Aucune caméra de
   course ne fait cela : un cadreur reste à sa place et tourne.
2. **Elle ne savait rien des arbres.** Elle filmait à travers la forêt dès que la piste en approchait.
3. **Elle avait un grand angle.** 33 à 42° d'ouverture, à 45 m : le coureur était un point. Un vrai objectif de course va bien plus
   loin.
4. **Les panneaux des portes étaient imprimés à l'envers** vus de l'autre côté : le joueur les voyait à l'endroit, la télévision
   lisait les lettres en miroir.
5. **Le ralenti s'arrêtait sur la ligne.**
6. **Le coureur ne se relevait pas après la ligne.** Sa posture de repos restait celle de la course. En descente, il s'arrêtait les
   spatules vers le haut d'un talus et restait penché en avant de 56°.

## Les postes

![Un cadreur sur sa plateforme, derrière les filets](captures/television/cadreur.jpg)

`scripts/tv/plan.mjs` cherche les places. Le coureur du jeu fait sa descente. Tous les 12 m, des deux côtés de la piste, à trois
hauteurs, un objectif le regarde dix fois par seconde. Voit-il le coureur ? De quel côté, d'à quelle distance ? Doit-il tourner très
vite ? Le programme garde ensuite la meilleure suite de plans, du départ à l'arrivée.

Ce que le programme respecte :

- Rien ne cache le coureur : arbres, rochers, public, mâts, maisons, tentes, tribunes, arche, écran géant, bosses de neige.
- La plateforme est derrière le couloir de 8 m que demandent les filets. Elle ne touche rien.
- L'objectif regarde le coureur de face ou de côté plutôt que de dos.
- Un plan dure de 3,6 à 11 s.
- D'un plan à l'autre, l'image change vraiment de côté et le coureur ne traverse pas soudain l'écran dans l'autre sens.
- Le dernier cadreur prend le coureur avant la ligne et le garde jusqu'à l'arrêt.

Les places sont dans `src/game/tv-places.json`. Elles vont avec les portes, la forêt et les filets actuels : si l'un d'eux change, un
test le dit et il faut relancer le programme.

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Cadreurs le long de la piste, et à la ligne | 8 + 1 | 11 + 1 | 17 + 1 | 13 + 1 |
| Hauteur du coureur à l'image, valeur du milieu : avant → maintenant | 4 → **37 %** | 4 → **34 %** | 4 → **32 %** | 4 → **31 %** |
| Temps où il est caché, même en partie : avant → maintenant | 9,7 → **1,1 %** | 0,4 → **0,6 %** | 5,0 → **0 %** | 15,4 → **0 %** |
| Ouverture de l'objectif : avant → maintenant | 37–41 → **1,6–7,9°** | 34–41 → **1,5–7,6°** | 33–43 → **1,9–8,5°** | 32–42 → **1,8–7,3°** |
| Distance au coureur : valeur du milieu | 76 m | 74 m | 74 m | 77 m |

Ce qui cache encore un peu le coureur en slalom et en géant est le bord d'une bosse de neige, devant ses skis. Jamais un arbre.

## L'image

`src/game/tv-camera.ts` ne connaît pas le moteur 3D : un test mesure l'image d'une course entière.

- **Le cadreur a un corps.** Il suit la vitesse qu'il voit et met un instant à répondre quand elle change. Même image à 30, 60 et 144
  images par seconde.
- **Il ouvre large, puis serre.** Le coureur a de la place devant lui quand il passe de côté. Un saut ouvre le plan.
- **Sur la ligne, on voit l'arche.** Puis il se rapproche du coureur qui freine.
- **Sur un téléphone tenu droit**, la largeur des skis décide du cadre.
- **Les détails suivent l'objectif.** Un arbre à 300 m, vu à travers un objectif de 2°, est aussi grand qu'à 10 m. La forêt, les gens,
  les filets et les objets de l'arrivée choisissent donc leur finesse d'après l'objectif, plus seulement d'après la distance
  (`src/render/lens.ts`).

Pendant la course, on voit les cadreurs au bord de la piste. Ils suivent le coureur des yeux et de la caméra. Celui qui filme n'est
pas dessiné : on regarde par son objectif.

## La caméra et le cadreur, faits dans Blender

La plateforme, le trépied, la tête, les deux bras et la caméra sont modelés par `scripts/finish/cabins.py` et peints avec la lumière de
Cycles, le moteur de rendu de Blender. L'objectif a la taille d'un vrai objectif de terrain : 25 × 26 × 64 cm. Le geste du cadreur vient
de l'[atelier des personnes](PERSONNES.md) : les mains sur les poignées, l'œil sur le viseur.

## Le ralenti

![Le ralenti dit ce qu'il montre](captures/television/ralenti.jpg)

- Le bouton **AUTO** est le choix de départ. La course passe à sa vraie vitesse et tombe à 0,3× sur les moments forts.
- Ces moments : la chute, le plus long saut, les trois virages où le coureur est le plus appuyé, la ligne. Jamais deux à moins de 7 s,
  jamais pendant un changement de caméra. Un ralenti entier dure environ 8 s de plus que la course.
- Les boutons 0,25×, 0,5×, 1× et 2× restent là.
- Le bandeau dit « REPLAY » et nomme le moment : la chute, le saut, virage appuyé, l'arrivée.

## Après la ligne

![Après l'arrêt, avant et maintenant](captures/television/debout.jpg)

| Dos penché en avant, une fois arrêté | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Avant | 33° | 26° | 45° | 56° |
| Maintenant | 14° | 16° | 20° | 21° |

- `src/game/finish-runout.ts` : sur une pente de plus de 10 % dans le sens des skis, il les remet en travers, à petits pas.
- `src/game/athlete/posture.ts` : une fois ses skis arrêtés, il quitte la posture de course. Le dos remonte en un quart de seconde
  environ. Rien ne change pendant la course : les temps et les adversaires sont les mêmes.

## Ce qui a été retiré

- `src/render/superg-broadcast-shot.ts` et son test, `tests/superg-broadcast-video-reference.test.ts` : la caméra qui volait.
- Les quatre plans mobiles de l'arrivée, pour la vue de télévision. Les autres vues les gardent.

## Ce que cela coûte

Sans carte graphique, en qualité moyenne, une image dure autant qu'avant : 706 et 724 ms en super-G, 720 et 734 ms en descente, à la
précision de la mesure. Il y a une trentaine d'objets de plus à dessiner. Au-delà de 90 m, les petites pièces d'une plateforme
disparaissent ; au-delà de 160 m, sa caméra ; au-delà de 320 m, tout le reste. `arena.glb` pèse 145 ko de plus et `people-motion.bin`
31 ko.

## Vérifier

- `tests/tv-cameras.test.ts` filme les quatre courses entières : taille et place du coureur, rien devant lui, durée des plans,
  vitesse de l'objectif, place des plateformes, coureur debout à la fin.
- `tests/ralentis.test.ts` : quels moments, sans à-coup, jamais deux de suite.
- `tests/panneaux-lisibles.test.ts` : les lettres se lisent des deux côtés.
- `tests/tv-sight.ts` sait ce qui peut cacher le coureur : le programme et le test s'en servent.

```bash
VENETO_LIDAR=1 npx vitest run tests/tv-cameras.test.ts tests/ralentis.test.ts tests/panneaux-lisibles.test.ts
node scripts/tv/plan.mjs            # refait les places, quelques minutes
SHOW=1 node scripts/tv/plan.mjs SL  # les montre seulement
```

## Sources

Je n'ai lu que les extraits donnés par le moteur de recherche.

- Le réalisateur est invité au tracé du parcours pour choisir la place des caméras :
  [manuel de la FIS pour les diffuseurs](https://assets.fis-ski.com/f/252177/1d4272fa7d/fis-broadcaster-manual-ski-alpine.pdf).
- À Kitzbühel, les filets obligent à construire des tours très hautes :
  [SVG Europe](https://www.svgeurope.org/blog/headlines/orf-takes-skiing-close-to-the-edge-at-the-83rd-kitzbuhel-hahnenkamm-races/). À
  Jasná, certaines ont été relevées de trois mètres environ :
  [organisateurs](https://www.worldcupjasna.sk/en/press-media/news/there-is-enough-snow-in-jasna).
- Une course est filmée caméra après caméra ; on passe à la suivante quand le coureur sort de portée :
  [Directors Guild of America](https://www.dga.org/craft/dgaq/issues/0601-spring-2006/television-directing-olympics).
- Une descente féminine de Coupe du monde : 18 caméras
  ([Crans-Montana](https://www.svgeurope.org/blog/headlines/swiss-tv-gears-up-for-womens-downhill-this-weekend-in-crans-montana/?print=1)).
  La descente olympique masculine de 2026 : 53
  ([Bormio](https://www.sportsvideo.org/2026/02/06/orf-chief-director-michael-kogler-on-taking-the-lead-position-for-the-obs-alpine-mens-downhill-world-feed/)).
  À Sölden, quatre des 25 caméras filment au ralenti extrême
  ([ORF](https://www.svgeurope.org/blog/headlines/carving-powder-austrian-broadcaster-orf-on-the-challenges-of-bringing-the-alpine-ski-world-cup-on-the-rettenbach-glacier-to-viewers/)).
- Un objectif de terrain : 250,6 × 255,5 × 637,4 mm, 27 kg, 9,3 à 800 mm
  ([Canon](https://www.canon.co.uk/broadcast/tv_lenses/studio_field_lenses/uhd_digisuper_86/specifications/)). Avec un capteur de
  5,4 mm de haut, c'est une ouverture de 0,4 à 32° (mon calcul).

## Mes choix, faute de mesure

- La durée des plans, la taille du coureur à l'image, la hauteur et le nombre des plateformes.
- La place du cadreur de la ligne.
- Les moments ralentis, et de combien.
- Les lettres lisibles des deux côtés des panneaux.
- De combien un coureur debout sur ses skis se penche.

## Ce qui reste

- Il n'y a ni hélicoptère, ni drone, ni grue, ni caméra portée.
- L'image est nette partout. Un vrai téléobjectif rend flou ce qui est loin derrière le coureur.
- Le ciel de ces images est encore un bleu uni : c'est le prochain chantier.
- La fluidité sur une vraie carte graphique n'a pas été mesurée.
