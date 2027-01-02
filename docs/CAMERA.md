# Une caméra qui suit la course, un vent qui grandit avec la vitesse

> **Depuis le 27 décembre 2026**, la caméra suit le milieu du tracé, pas chaque virage de la ligne du coureur, et passe au-dessus du dévers. En descente, elle
> place le skieur un rien plus haut, skis entiers dans l'image : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

25 décembre 2026. Troisième partie de la demande du propriétaire, retravailler les mouvements et la vitesse « pour que ça
paraisse encore plus réaliste et jouable en même temps ». Les deux premières sont dans
[VITESSE_REELLE.md](VITESSE_REELLE.md) et [GESTES.md](GESTES.md).

![Les quatre disciplines, avant et après](captures/camera/avant-apres.jpg)

## En bref

La caméra tournait avec les skis. À chaque virage, c'est la montagne qui pivotait et le skieur restait figé au milieu de
l'écran. Elle suit maintenant la piste : on voit les skis passer sous le corps, le skieur aller à gauche et à droite, et les
deux portes suivantes restent en vue.

![La rotation de l'image pendant dix secondes de slalom](captures/camera/rotation.png)

Course entière d'un joueur simulé au clavier, « avant → maintenant ».

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Rotation de l'image, médiane (°/s) | 25 → 5 | 20 → 6 | 17 → 8 | 6 → 3 |
| Rotation la plus vive, 1 % du temps (°/s) | 65 → 18 | 41 → 20 | 37 → 27 | 27 → 16 |
| À-coups de l'image, 1 % du temps (°/s²) | 412 → 33 | 180 → 29 | 199 → 33 | 124 → 22 |
| Prochaine porte lisible (% du temps) | 90 → 99 | 96 → 100 | 96 → 98 | 88 → 89 |
| Porte d'après lisible (% du temps) | 70 → 100 | 87 → 94 | 79 → 83 | 61 → 63 |
| Taille du skieur (% de la hauteur) | 26 → 24 | 21 → 23 | 19 → 22 | 16 → 20 |

« Lisible » veut dire que plus de la moitié du piquet de virage est dans l'image, ni derrière le skieur, ni derrière une
bosse. En descente, ce sont les bosses qui cachent les portes, comme pour un vrai coureur.

Depuis les vrais virages et les piquets frappés, le coureur de slalom passe devant la porte qu'il va frapper : la prochaine est lisible
76 % du temps, celle d'après toujours. Le 2 janvier 2027, son buste s'est redressé ([DOS.md](DOS.md)) et en cachait un peu plus : 67 %. La
caméra de slalom est donc 30 cm plus près et 30 cm plus haut, et l'on revient à 76 %, sans à-coup de plus.

Avec le vrai rythme du slalom ([SLALOM_REEL.md](SLALOM_REEL.md)), les portes sont plus décalées et il penche plus. La caméra monte de 65 cm et recule
de 20 cm de plus : la prochaine porte reste lisible 76 % du temps, celle d'après toujours.

## Comment elle suit

`src/game/chase-camera.ts` calcule la place de la caméra. Ce fichier ne connaît pas le moteur 3D : un test peut donc mesurer
l'image d'une course entière.

1. **Elle regarde où va la piste** pendant les deux prochaines secondes, plus une part du virage du skieur (20 % en slalom,
   35 % en super-G et en descente). S'il sort de la direction de la piste de plus de 35°, elle tourne avec lui.
2. **Elle suit ses hanches, pas ses skis.** Elle a un petit retard de côté : le skieur bouge dans l'image quand le joueur
   appuie, de 1,5 m au plus.
3. **Elle vole au-dessus de la pente, pas de chaque bosse.** Le terrain qui défile dessous montre les bosses.
4. **Elle s'approche et descend** quand il se met en boule, et l'objectif s'ouvre avec la vitesse.
5. **Elle penche un peu avec lui**, de 6° au plus en super-G.
6. **Elle hoche une fois** quand il retombe d'un saut, et vibre à peine quand les carres accrochent sur la glace.

Au départ, elle prend la suite du plan de lancement par un seul mouvement, sans coupure.

L'arrière des skis reste toujours dans l'image. Il en sortait 0,3 s de suite dans une descente et quatre images en super-G : le
skieur est placé 1 à 1,5 % plus haut dans ces deux disciplines depuis le 26 décembre 2026.

Depuis le 28 décembre 2026, le skieur en boule est vraiment bas ([Position de vitesse](POSITION_DE_VITESSE.md)) : il était
donc plus petit dans l'image. En super-G, la caméra s'approche alors de 1 m au lieu de 0,7 m et descend de 0,6 m au lieu de
0,5 m. En descente elle reste où elle était, sinon l'arrière des skis sortirait de l'image. Le skieur prend maintenant 19 % de
la hauteur en super-G et 18 % en descente (médiane d'une course au clavier).

En rythme « Calme » ou « Détente », l'objectif s'ouvre deux fois moins, et l'image ne penche pas et ne vibre pas.

## La vue du casque

![La troisième vue, avant et après](captures/camera/casque.jpg)

La troisième vue (touche C) montrait la piste sans skieur, à hauteur fixe. L'œil est maintenant dans le casque du skieur
dessiné. On voit ses gants, ses bâtons et le bout de ses skis, et l'image prend un quart de son inclinaison.

La deuxième vue, rapprochée, suit les mêmes règles que la première.

## L'affichage

Le panneau des portes couvrait les skis. Sur ordinateur, il est maintenant à côté du compteur de vitesse. Rien ne change sur
téléphone.

## Le son

Au-dessus de 85 km/h, le vent ne montait plus : 90 et 130 km/h faisaient le même bruit.

| Niveau du son | 40 km/h | 65 km/h | 90 km/h | 105 km/h, en boule | 130 km/h, en boule | 130 km/h, debout |
|---|---|---|---|---|---|---|
| Avant (dB) | −22,3 | −17,5 | −15,3 | −15,3 | −15,3 | −15,0 |
| Maintenant (dB) | −20,7 | −17,1 | −14,4 | −13,8 | −12,7 | −12,0 |

- **Le vent grandit jusqu'à 130 km/h**, avec un souffle aigu aux grandes vitesses et des rafales. En boule, il gronde moins
  et siffle plus.
- **Chaque porte fait un souffle** du côté où elle passe, plus fort, plus court et plus aigu quand elle est proche et que l'on
  va vite. Il remplace le bip de jeu d'arcade. Une porte manquée garde son signal grave.
- **Un saut se termine par un choc sourd** et un bruit de neige tassée.
- Un limiteur empêche le son de saturer quand un piquet frappe à pleine vitesse.

Tout est calculé, sans fichier son nouveau. La pression d'un écoulement turbulent grandit avec le carré de la vitesse ; le jeu
prend un peu moins, sinon le slalom n'aurait plus de vent. Ces niveaux sont un choix de mixage, pas une mesure sur un coureur.

## Vérifications

- `tests/camera-poursuite.test.ts` : la course entière d'un joueur au clavier dans chaque discipline. Skieur entier dans le bas
  de l'image, portes lisibles, image calme, caméra au-dessus de la neige. Même image à 30, 60 et 144 images par seconde.
- `tests/son-vitesse.test.ts` : le vent grandit jusqu'à la vitesse de la descente, et chaque porte d'une course s'entend.
- `tests/browser/camera.spec.ts` : dans le vrai jeu, le skieur et la porte suivante sont dans l'image, le panneau des portes
  ne touche pas les skis, la vue du casque montre une main.

## Ce qui reste

- Le propriétaire doit écouter le mixage : ici, il n'est que mesuré.
- Les caméras de chute et d'arrivée n'ont pas changé. La vue de télévision a été refaite depuis : [TELEVISION.md](TELEVISION.md).
- Sur le tracé simplifié du super-G, montré quand le terrain mesuré ne se charge pas, la caméra garde son ancien cadrage
  serré.
