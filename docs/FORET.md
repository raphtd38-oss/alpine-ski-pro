# La forêt

Mise à jour : 24 décembre 2026. Ce document couvre les arbres au bord des quatre pistes mesurées : leur forme, leur dessin
dans le jeu, l'atelier qui les fabrique. La physique, les temps et les records ne changent pas.

![Avant et après, vus par le joueur](captures/foret/avant-apres.jpg)

![Les arbres de près](captures/foret/arbres.jpg)

## Ce qui n'allait pas

| Défaut de la version publiée | Cause |
| --- | --- |
| Les mélèzes étaient des cônes orange aux branches régulières. | Un seul dessin par espèce, peint à la main. |
| Les épicéas proches portaient de grosses boules de neige. | La neige était dessinée par ronds, sans rapport avec les branches. |
| Un arbre avait la même tête sous tous les angles. | Trois images croisées, sans volume ni ombre à l'intérieur. |
| Le bois était clairsemé. | Chaque arbre coûtait douze sommets et de grandes surfaces transparentes. |

## Les arbres

Dix arbres : trois épicéas, trois épicéas chargés de neige, deux mélèzes, deux pins cembro.

- **Les branches.** Chaque branche est modelée rameau par rameau et aiguille par aiguille. Les rameaux de l'épicéa sont à
  plat et les plus vieux pendent. Le mélèze a perdu ses aiguilles : il reste des rameaux couleur paille. Les longues
  aiguilles du pin sont en touffes.
- **La neige.** Elle tient là où les rameaux sont serrés, laisse les pointes libres et tombe des pentes trop raides.
- **L'arbre.** Un tronc et 190 à 245 branches. Elles descendent en bas de l'arbre, montent en haut, plient et se
  redressent au bout. Des rameaux pendants cachent le tronc des épicéas.
- **La lumière.** Blender (Cycles) la calcule depuis le 27 décembre 2026 (`light.py`). Pour les branches proches : le jour qui arrive à
  chaque point, à travers la couronne et renvoyé par la neige. Pour la photo d'un arbre lointain : huit soleils tout autour, à 33° de
  hauteur, puis le ciel seul. Le jeu retrouve ainsi le bon côté éclairé, quelle que soit la direction du soleil.
- **Les tailles.** Les couronnes ont été comparées à des arbres mesurés dans les Alpes, tirés de la base Tallo :

| Arbre du jeu | Hauteur | Rayon le plus long | Arbres mesurés de cette taille : rayon médian, et du 10e au 90e centile |
| --- | --- | --- | --- |
| Épicéas | 17 à 20 m | 2,3 à 2,7 m | 1,75 m, de 1,10 à 3,05 m (355 arbres) |
| Épicéas | 21 à 23 m | 2,5 à 3,0 m | 2,10 m, de 1,35 à 3,35 m (485 arbres) |
| Mélèze | 18 m | 3,2 m | 2,75 m, de 1,15 à 3,75 m (19 arbres) |
| Mélèze | 20 m | 2,9 m | 3,00 m, de 1,90 à 4,45 m (41 arbres) |
| Pins cembro | 10 à 12 m | 2,6 m | 2,23 m, de 1,50 à 3,50 m (8 arbres, de 12 à 16 m) |

La base donne un rayon moyen. Celui du jeu est le plus long de l'arbre, donc un peu plus grand.

## Dans le jeu

`src/render/forest/` contient cinq fichiers.

- `shade.ts` calcule au chargement l'ombre des arbres et des maisons sur la neige, pour ce qui est au-delà des cartes d'ombre.
- `plan.ts` place les arbres. L'emplacement du bois vient toujours de la couverture mesurée (ESA WorldCover) et l'espèce de
  l'altitude. La forêt est presque deux fois plus dense en qualité haute : un arbre tous les 5,6 m au lieu de 7,5 m. Un
  arbre sur six est jeune.
- `looks.ts` lit les mesures des dix arbres et la place de leurs images.
- `forest.ts` dessine. Près de la caméra (44 m en qualité haute), un arbre a toutes ses branches. Plus loin, c'est une photo
  de ce même arbre, tournée vers la caméra. Chaque arbre est dessiné une seule fois.
- `shader.ts` contient les morceaux de shader, pour WebGL2 et pour WebGPU.

| Qualité | Espace entre deux arbres | Arbres dessinés branche par branche |
| --- | --- | --- |
| Basse | 9 m | aucun |
| Moyenne | 7 m | à moins de 32 m |
| Haute | 5,6 m | à moins de 44 m |
| Ultra | 5 m | à moins de 70 m |

Trois détails qui comptent :

- **Le côté photographié est celui que voit un coureur qui arrive.** Au passage de la photo à l'arbre, la silhouette ne
  tourne pas.
- **L'ombre d'un arbre proche** vient de sa photo tournée vers le soleil et reculée le long de la lumière : l'ombre reste à sa place
  sur la neige, et l'arbre ne se met pas à l'ombre de lui-même. Au-delà des cartes d'ombre (180 m en qualité haute), elle vient d'une
  carte vue de haut : la forêt lointaine n'avait pas d'ombre.
- **Des rameaux plus fins qu'un pixel** disparaîtraient avec la distance. Leur couverture est renforcée à mesure que l'image
  rétrécit.

## Coût d'une image

Rendu logiciel, sans carte graphique, 1280 × 720, qualité haute. Temps médian de sept images en millisecondes et nombre
d'appels de dessin, à trois instants de chaque descente (15, 35 et 50 s) :

| Piste | Avant | Après | Appels avant | Appels après |
| --- | --- | --- | --- | --- |
| Slalom | 2 056, 1 883, 1 702 | 1 754, 1 918, 1 972 | 405, 411, 291 | 336, 386, 287 |
| Géant | 1 474, 1 303, 1 395 | 1 400, 1 364, 1 497 | 633, 539, 547 | 577, 520, 533 |
| Super-G | 1 468, 1 929, 1 945 | 1 383, 2 030, 1 885 | 580, 585, 485 | 441, 475, 404 |
| Descente | 1 775, 1 992, 1 920 | 2 002, 1 849, 2 130 | 479, 398, 336 | 372, 287, 240 |
| Moyenne | 1 737 | 1 765 | 474 | 405 |

L'écart de temps (2 %) est plus petit que celui qui sépare deux mesures de la même version. La forêt compte pourtant presque
deux fois plus d'arbres. Le fichier des arbres pèse 4,9 Mo, chargés une fois.

## Refaire les arbres

```bash
PYTHON=python3 scripts/forest/build.sh /tmp/foret
```

Il faut Python 3 avec numpy, scipy, pillow et bpy (Blender 5.3), 4 Go de mémoire et environ une demi-heure. Regarder ensuite
`branches.jpg` et `atlas.jpg` dans le dossier donné. Le tirage au sort est fixe : le même code redonne les mêmes arbres.

## Contrôles

`tests/forest.test.ts` vérifie le fichier (poids, triangles, mesures, sens des faces, lumière), la plantation (aucun arbre
sur la piste, dans le départ ni dans l'arrivée) et le dessin (chaque arbre une fois, sur les quatre pistes, six points de vue
chacune).

Le jeu entier a aussi été dessiné en WebGPU, le mode par défaut sur une vraie carte graphique : les 292 morceaux de shader
se compilent sans un seul message et l'image est la même qu'en WebGL2.

Le test du sens des faces garde une faute trouvée pendant ce travail : les branches étaient retournées, la neige se voyait
par en dessous.

## Limites

- Les formes sont modelées à l'œil, puis comparées aux mesures de taille. Aucun arbre réel n'a été numérisé.
- Les arbres ne bougent pas au vent.
- Les images par seconde sur une vraie carte graphique restent à mesurer.

## Sources

- Jucker et coll., 2022, *Tallo – a global tree allometry and crown architecture database*, Global Change Biology,
  [doi:10.1111/gcb.16302](https://doi.org/10.1111/gcb.16302). Données : [dépôt TALLO](https://github.com/selva-lab-repo/TALLO).
  Rayons lus pour *Picea abies*, *Larix decidua* et *Pinus cembra*, entre 45 et 48° N et 6 et 15° E.
- Couverture des sols : ESA WorldCover, déjà utilisée par le jeu ([registre](ASSETS.md)).
