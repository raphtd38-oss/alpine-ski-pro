# Les montagnes autour des quatre pistes

Autour de la piste mesurée, le jeu montrait un relief à 50 m entre deux points, peint par des règles simples : des pentes lisses,
des bandes grises en guise de rochers, aucune forêt au loin. Il est remplacé par les vraies montagnes de chaque site, reconstruites
à partir des relevés officiels et peintes par Blender. ![Avant et après](captures/montagnes/avant-apres.jpg)

## Ce que le jeu affiche

| | Cortina | Adelboden | Planai | Wengen |
|---|---|---|---|---|
| Triangles du relief (élevé / léger) | 357 680 / 109 012 | 358 312 / 109 769 | 354 510 / 108 388 | 357 224 / 108 104 |
| Écart de forme vu de la piste (mrad) | 1,0 / 3,1 | 1,1 / 2,8 | 0,6 / 1,5 | 1,4 / 4,0 |
| Arbres du jeu posés sur le terrain peint | 88 696 | 79 280 | 77 377 | 69 594 |
| Maisons du jeu | 155 | 1 295 | 1 549 | 309 |

Un pixel d'une image de 1080 lignes vaut environ 1 mrad au centre de l'écran. Une image de 8 192 points de tour par temps clair et une
autre par temps couvert vont avec chaque site ; seule celle du temps choisi est téléchargée, en tout moins de 3,2 Mo par course.

## Comment elles sont faites

1. **Relief** (`scripts/mountains/heights.py`, `close.py`) : 51,2 km de côté, un point tous les 6,25 m, lu dans les relevés publics
   réunis par [Mapterhorn](https://github.com/mapterhorn/mapterhorn). Le terrain mesuré de la piste y est fondu, pour que la course
   et le décor aient le même sol. À moins de 6,4 km des pistes suisses et autrichienne, la peinture utilise un point tous les 1,6 m.
2. **Ce qui se voit** (`seen.py`, `mesh.py`) : seul le terrain visible depuis la piste est gardé. Il est découpé en triangles rectangles,
   recoupés là où l'œil verrait la différence (Evans, Kirkpatrick et Townsend 2001, DOI 10.1007/s00453-001-0006-x).
3. **Neige, forêts et rochers** (`picture.py`, `prepare.py`) : la couverture vient des images d'hiver de Sentinel-2 et de la carte
   ESA WorldCover ; les maisons et les routes, d'Overture Maps. La neige tient sous 48° de pente ; au-dessus, la roche a les couleurs
   lues par le satellite sur chaque site.
4. **Peinture** (`paint.py`) : Blender (Cycles) peint tout ce qui entoure la piste depuis un point placé 500 m au-dessus du départ : une
   image pour la lumière du soleil, une pour celle du ciel. Les arbres sont ceux du jeu. Compter une heure de calcul par site.
5. **Assemblage** (`pack.py`) : les deux lumières sont dosées comme celles du jeu, puis le relief est écrit en coupes successives.

## Arbres et maisons debout

La peinture est vue de haut. De la piste, un arbre ou un toit peint tout près paraîtrait couché sur la neige. Ceux dont l'image se
décale de plus de 4 mrad (`standing.py`, `leaning()`) sont donc plantés ou bâtis dans le jeu, et retirés de l'image.

Les maisons sont à leur vraie place, avec la longueur, la largeur, l'orientation et la hauteur données par la carte. Leur aspect est
inventé : huit modèles (grange, chalets, ferme, pension, hôtel, garage, halle) construits dans Blender par `scripts/village/build.py`,
pièce par pièce — planches, volets, balcons, chevrons, neige sur les toits — puis photographiés par Cycles sous un ciel uniforme.
Le jeu habille une forme simple avec ces images : 190 triangles au plus par maison. Aucune maison n'est posée sur la piste, dans les
filets ni dans l'aire d'arrivée ; aucun arbre n'en traverse une. Elles portent leur ombre sur la neige de la course.

![Schladming derrière l'arrivée](captures/montagnes/schladming.jpg)

## Ombre des montagnes

Le soleil est à sa place pour chaque épreuve. L'ombre des rochers est calculée au chargement et tombe maintenant sur tout : neige,
coureur, portes, public et arbres (`src/render/mountain-shade.ts`). À Cortina, les cent premiers mètres sont à l'ombre des Tofane.

## Vérifications

- `tests/mountains.test.ts` : le relief est d'un seul tenant, sans fente, et rejoint le sol de la course ; il porte Cristallo, Antelao,
  Albristhorn, Dachstein, Schilthorn et Eiger à leur altitude publiée. Wildstrubel et Hochgolling ne sont visibles d'aucun point de la piste : le test
  vérifie qu'un relief plus proche les cache.
- `tests/village.test.ts` : place, taille, ombre et images des maisons.
- `tests/piste-lisse.test.ts` : le sol n'a plus de trous. De minuscules fentes entre les morceaux de neige laissaient voir le ciel, y
  compris dans la version publiée.
- `tests/mountain-shade.test.ts`, `tests/forest.test.ts`, `tests/browser/terrain-shader.spec.ts` (WebGL 2 et WebGPU).

## Coût

Mesuré avant et après aux mêmes instants de course, en rendu logiciel (1280 × 720), médiane de sept images.

| | Appels de dessin | Temps par image (s) |
|---|---|---|
| Slalom, 20 s / 48 s | 344 → 388 / 313 → 299 | 1,65 → 1,56 / 1,69 → 1,55 |
| Géant, 10 s / 40 s | 541 → 504 / 519 → 479 | 2,32 → 2,26 / 1,56 → 1,36 |
| Super-G, 20 s / 60 s | 468 → 419 / 379 → 331 | 1,85 → 1,70 / 2,22 → 1,66 |
| Descente, 10 s / 40 s | 317 → 288 / 315 → 283 | 2,32 → 1,78 / 2,83 → 2,79 |

Ces temps ne servent qu'à comparer : une carte graphique est bien plus rapide. Les images par seconde n'ont pas été mesurées sur une vraie carte.

## Limites

- Autour de Cortina, le relevé public n'a qu'un point tous les 10 m : les falaises y sont moins fines que sur les autres sites.
- La peinture n'a qu'un point de vue. À plusieurs kilomètres, l'écart avec la vue de la piste reste sous 4 mrad pour les arbres ;
  il est plus grand sur une falaise proche vue de côté.
- Par forte neige, les montagnes et les maisons ne sont pas affichées : la vue s'arrête à 260 m.
- Façades, volets et balcons ne sont pas ceux des vraies maisons.

## Refaire les fichiers

`PYTHON=… scripts/mountains/make.sh <site>` refait un site ; `$PYTHON scripts/village/build.py <images> public/assets/village/houses.webp
src/render/village-houses.json` refait les maisons (deux minutes). Il faut Python avec bpy (Blender 5.3).
