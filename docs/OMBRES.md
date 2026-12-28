# Ombres : le coureur touche la neige

28 décembre 2026. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique, le skieur, toutes les
disciplines », et se servir beaucoup de Blender.

![Le même virage, avant et maintenant](captures/ombres/avant-apres.jpg)

## En bref

- Les skis, les bâtons et le corps ont une ombre nette, qui touche la neige. Avant, le coureur semblait flotter.
- Il a aussi une ombre sur lui-même : son bras assombrit son buste.
- Par ciel couvert, la neige s'assombrit doucement sous lui. J'ai réglé cette ombre sur des images calculées par Blender.
- Les piquets proches ont tous une ombre fine et droite.
- C'est vrai aux quatre qualités, y compris la plus basse, qui n'avait aucune ombre.

| | Avant | Maintenant |
|---|---|---|
| Neige sans ombre au contact des skis, le long de la lumière | 22 à 30 cm | quelques millimètres |
| Un point de la carte d'ombre, sous le coureur, en qualité haute | 7,6 cm | 2 à 3 mm |
| Ombre du coureur en qualité basse | aucune | oui, avec des points de 4 à 5 mm |
| Ombre du ciel sous le coureur | aucune | à 3 % près de celle de Blender |
| Ombre d'un piquet de 3 cm à 30 m | perdue ou hachée | exacte |

## Pourquoi il flottait

1. **L'ombre commençait trop loin.** Le moteur recule toute ombre d'un dix-millième de la profondeur de sa carte, pour qu'une
   surface ne se fasse pas d'ombre à elle-même. La forêt tient dans des blocs d'un kilomètre : la carte était profonde de 2 200 à
   3 000 m, donc l'ombre reculait de 22 à 30 cm. Une chaussure entière.
2. **La carte était trop grossière.** Une carte de 2 048 points, partagée en trois, couvrait 180 m de piste. Un point y mesurait
   7,6 cm au mieux. Un ski en fait 6,5.
3. **Le ciel n'était caché par personne.** Le bleu du ciel et les nuages éclairent aussi la neige. Sous un corps, il en manque. Le jeu
   n'en tenait pas compte : par ciel couvert, il ne restait presque rien.

## Une carte pour lui seul

- Le coureur ne va plus dans les cartes du soleil. Il a la sienne, carrée, qui le suit et le serre au plus près.
- Elle compte 1 024 points de côté (512 en qualité basse, 2 048 en ultra) pour 2,1 à 2,7 m en course, et jusqu'à 3,9 m dans une chute.
- Son bord est flou comme en vrai. Le soleil est large d'un demi-degré : l'ombre de la chaussure est nette, celle du casque bave de
  2 à 3 cm.
- Derrière les nuages, la lumière vient d'une grande part du ciel : l'ombre de cette carte devient très molle.
- Un ski perdu dans une chute reste dans la carte tant qu'il est proche. Parti plus loin, il retourne dans celles du soleil.
- Dans la vue casque, le jeu cache la tête du coureur pour ne pas la filmer de l'intérieur. Son ombre la garde.

![La vue casque : son ombre, tête comprise](captures/ombres/casque.jpg)

Les arbres, les gens et les panneaux restent dans les cartes du soleil. Elles sont quatre au lieu de trois : un point y mesure
3,4 cm sur les quatorze premiers mètres. Le recul d'une ombre y vaut un point, au lieu d'un dix-millième de la carte.

## La lumière du ciel, réglée avec Blender

![Ciel couvert, avant et maintenant](captures/ombres/couvert.jpg)

1. J'exporte le coureur du jeu tel qu'il est posé, avec la neige autour (`scripts/racer/skyposed.cjs`).
2. Cycles, dans Blender, calcule la part de ciel que voit chaque point de cette neige (`scripts/racer/skytruth.py`).
3. Dans le jeu, le coureur est réduit à neuf membres ronds et deux skis courbes. Pour ceux-là, une formule donne la part de ciel cachée.
4. L'épaisseur des membres est celle qui colle le mieux aux images de Blender (`scripts/racer/skyfit.py`).

![Blender, la formule du jeu et leur écart](captures/ombres/blender.jpg)

| Quatre postures, un carré de neige de 3,6 m | |
|---|---|
| Neige qui voit moins de 90 % du ciel | 14 à 18 % du carré |
| Neige qui en voit moins de la moitié | 2,5 à 3 % |
| Écart entre la formule et Blender | 3,1 % en moyenne quadratique, 0,3 % en moyenne |

Sur l'image, deux postures qui n'ont pas servi au réglage. L'écart y vaut 2,4 et 2,9 %. Sans cette ombre, il serait de 10 et 11 %.

## Les piquets

Un piquet fait 3 cm. Une carte le perd ou le hache. Son ombre est donc calculée au trait près, à chaque point de la neige, pour les
seize piquets les plus utiles : 130 m devant, 45 m derrière. Un piquet qui sort de la liste s'efface doucement. S'il plie, son ombre plie.

![Les ombres des piquets](captures/ombres/piquets.jpg)

## Seize images, pas une de plus

Une carte graphique lit seize images à la fois. La neige du jeu en lisait déjà seize. Avec l'ombre du coureur, dix-sept : la neige
n'aurait plus été dessinée du tout. Ici, rien ne se voyait, car le rendu logiciel en accepte trente-deux. D'après un relevé public, 4 %
des PC sous Windows seulement vont jusque-là.

Le relief de la neige tient maintenant en une image à deux couches au lieu de deux images. Le résultat est le même au pixel près. Un test
compte les images lues par chaque surface.

## Coût

Rendu logiciel, sans carte graphique, 640 × 360. Temps médian d'une image en millisecondes, et nombre d'appels de dessin :

| | Avant | Maintenant |
|---|---|---|
| Super-G à 275 m, qualité haute | 860 ms · 392 | 840 ms · 348 |
| Géant à 70 m, qualité haute | 1 110 ms · 497 | 1 220 à 1 410 ms · 444 |
| Super-G à 275 m, qualité basse | 204 ms · 223 | 229 ms · 228 |

Les piquets ne passent plus dans les cartes du soleil : une dizaine d'appels de dessin en moins sur cent. En qualité basse, l'image
coûte un dixième de plus, car elle a maintenant des ombres.

## Vérifier

- `tests/ombres.test.ts` : la carte contient tout le coureur, ses points ne changent pas de taille à chaque image, le flou part
  de lui, les piquets apparaissent et s'effacent sans saut, le ski qui cache le ciel plie comme celui qu'on voit, et les deux langages
  des cartes graphiques disent la même chose. Si une mise à jour du moteur change sa fonction d'ombre, le test échoue.
- `tests/browser/ombres.spec.ts` : dans l'image, la neige est plus sombre sous le coureur, au soleil en qualité basse et sous les
  nuages en qualité haute. Aucune surface ne lit plus de seize images.
- `tests/browser/terrain-shader.spec.ts` donnait au matériau d'essai l'image du bruit, qui n'est plus une image simple. Il lui donne
  celle de la roche. Ce qu'il vérifie n'a pas changé.

## Limites

- Les gens et les objets n'ont pas d'ombre du ciel calculée ainsi. Seul le coureur l'a.
- Les filets n'ont pas d'ombre fine.
- Le flou sous les nuages est **mon réglage** : aucune mesure trouvée.
- Je n'ai pas pu mesurer la cadence sur une vraie carte graphique.

## Sources

- [NASA, Sun Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html) : le soleil vu de la Terre mesure 1 919 secondes d'arc,
  soit 0,53°.
- [Web3DSurvey, MAX_TEXTURE_IMAGE_UNITS](https://web3dsurvey.com/webgl2/parameters/MAX_TEXTURE_IMAGE_UNITS) : seize images pour 99,9 % des PC
  sous Windows, trente-deux pour 4 %. Lu en extrait.
- [MDN, GPUSupportedLimits](https://developer.mozilla.org/en-US/docs/Web/API/GPUSupportedLimits) : seize aussi en WebGPU. Lu en extrait.
- La formule des membres ronds et des skis est ma dérivation. Les images de Cycles la vérifient.
