# Les personnes autour de la piste

Mise à jour : 25 décembre 2026. Ce document couvre le public, les juges de porte, les ouvriers de piste, les photographes,
l'équipe du coureur et le jury : leur corps, leurs vêtements, leurs gestes, leur place et leur dessin dans le jeu. La
physique, les temps et les records ne changent pas.

![Avant et après, mêmes points de vue](captures/personnes/avant-apres.jpg)

![Les dix-huit personnes, au repos et dans leurs gestes, vues dans l'atelier](captures/personnes/public.jpg)

## Ce qui n'allait pas

| Défaut de la version publiée | Cause |
| --- | --- |
| Tout le monde avait le même visage. | Un seul modèle pour le personnel et pour le public. |
| Les spectateurs étaient plats. | Chacun était une carte peinte, une seule image tournée vers la caméra. |
| Le personnel portait un costume de ville sous des couches d'hiver qui se traversaient. | Le modèle d'origine était habillé en costume, l'hiver était ajouté par-dessus à l'exécution. |
| Le public ne bougeait presque pas. | Une carte n'a pas de gestes : elle sautait d'une image à l'autre. |

## Les personnes

Dix-huit personnes différentes, chacune avec son visage, sa silhouette, ses vêtements et ses gestes :

- dix pour le public : huit adultes et deux enfants ;
- quatre pour la course : juge de porte, ouvrier de piste, photographe, cadreur ;
- quatre pour le départ : entraîneur, assistante, starter du jury, physiothérapeute.

**Le visage, le corps et les gestes** viennent de la bibliothèque libre Microsoft Rocketbox : des visages photographiés et
des mouvements enregistrés sur de vraies personnes. Le sourire et les yeux plissés utilisent les expressions du modèle.

**Les vêtements** sont faits pour ce jeu. Chaque veste et chaque pantalon est coupé autour du corps, puis enfilé par
simulation : le tissu garde ses longueurs, résiste aux plis, tombe sous son poids et s'appuie sur le corps et sur lui-même.
Les plis viennent donc du geste de la personne. Les fermetures, les coutures, le matelassage et la maille des bonnets sont
dessinés sur la coupe du tissu avant qu'il soit porté, comme sur un vrai vêtement. Gants, bottes, lunettes, sac, talkie-walkie, cloche, drapeau, râteau,
planchette, téléphone et appareils photo sont modelés un par un.

**Les gestes** : 2 017 images de mouvement, à 15 par seconde. Chaque personne du public a un geste d'attente et un geste
d'encouragement : applaudir, lever les bras, agiter une cloche ou un drapeau, filmer. L'entraîneur en a cinq. Les boucles
sont coupées là où deux instants du mouvement se ressemblent le plus. Les bras du cadreur sont replacés sur chaque image pour
que ses mains tiennent l'objectif : le mouvement enregistré était celui d'un petit appareil photo.

Ces mouvements enregistrés servent au public et au personnel. Le skieur, lui, garde des postures calculées à partir des
forces ([le skieur](SKIEUR.md)).

## Dans le jeu

`src/render/people/` contient cinq fichiers.

- `cast.ts` : qui existe, les couleurs des vêtements, la part de chacun dans le public.
- `places.ts` : où se tient chacun. Public dans les tribunes et derrière les coussins de l'arrivée, juges et ouvriers par
  paires derrière les filets, photographes, spectateurs dans la dernière pente, équipe et public au départ. Personne sur la
  piste, sur un talus trop raide, derrière un poteau, ni dans son voisin. La forêt laisse de la place autour d'eux.
- `motion.ts` : lit le fichier des gestes.
- `people.ts` : dessine. Un seul appel de dessin par personne et par distance ; les gestes sont calculés par la carte
  graphique.
- `shader.ts` : les morceaux de shader, pour WebGL2 et pour WebGPU.

Chaque veste, pantalon et bonnet prend une couleur tirée au sort pour le public ; un drapeau prend celles de la veste et du
bonnet de son porteur. Le public suit le coureur des yeux et
l'encourage quand il approche : à 170 m à l'arrivée, à 75 m au bord de la piste, à 60 m au départ. Chacun commence à un moment
différent.

| Distance de la caméra (qualité haute) | Triangles par personne |
| --- | --- |
| Moins de 13 m | 6 100 à 6 800 (15 000 à 17 600 pour l'équipe, filmée de près) |
| De 13 à 46 m | 1 440 à 1 740 (2 100 à 2 700) |
| De 46 à 120 m | 430 à 610 (450 à 620) |
| De 120 à 340 m | 170 à 270 |

| Qualité | Basse | Moyenne | Haute | Ultra |
| --- | --- | --- | --- | --- |
| Personnes dessinées jusqu'à | 170 m | 260 m | 340 m | 420 m |

Au départ, l'équipe porte le rouge et le marine du coureur, le starter porte un dossard blanc « JURY ». L'entraîneur
encourage pendant le compte à rebours, le physiothérapeute traverse la cabane avec son sac à dos.

## Coût d'une image

Mesuré pendant la course du coureur de référence, au même instant de la course dans la version publiée et dans celle-ci :
trois ou quatre vues par discipline, du départ à l'arrivée, en 1280 × 720 et en qualité haute. Cette machine n'a pas de carte
graphique : le processeur dessine, d'où des temps en secondes. Seule la comparaison compte.

| Discipline | Appels de dessin, avant → après | Temps d'une image, avant → après |
| --- | --- | --- |
| Slalom | 353 → 423 | 1,88 → 1,98 s |
| Géant | 496 → 527 | 2,17 → 2,06 s |
| Super-G | 330 → 360 | 2,16 → 2,18 s |
| Descente | 331 → 368 | 2,86 → 2,81 s |
| Moyenne des treize vues | 374 → 415 | 2,26 → 2,25 s |

Les appels en plus viennent des dix-huit modèles et de leurs ombres : au départ du slalom, les personnes en prennent 100, dont
60 pour les ombres. Le téléchargement baisse de 3,2 Mo : 9,9 Mo pour toutes les personnes et leurs gestes, à la place des
13,1 Mo de l'ancien modèle unique.

## Refaire les personnes

```bash
PYTHON=python3 scripts/people/build.sh /tmp/personnes
```

Le script télécharge les vingt modèles et les mouvements nommés dans `cast.py` (révision fixée), les convertit, habille les
dix-huit personnes, prépare leurs gestes et écrit `public/assets/people/`. Il faut 6 Go de disque, 12 Go de mémoire et environ
une demi-heure sur quatre cœurs. Les paquets Python sont dans [scripts/people/README.md](../scripts/people/README.md).

## Contrôles

`tests/people.test.ts` vérifie, sur les vrais fichiers du jeu :

- le poids, les triangles et le sens des faces, à chaque distance ;
- la taille des personnes, leurs bottes posées sur la neige, leurs membres qui restent attachés ;
- les mains : aucune n'entre dans le corps ni dans l'objet tenu, sur une image sur trois de chaque geste. Ce contrôle a trouvé
  la main du cadreur dans sa caméra ;
- les boucles, sans saut entre la fin et le début, et le passage d'un geste à l'autre ;
- la place de chacun sur les quatre pistes : personne sur la piste, dans un filet, dans l'arrivée, dans un arbre, sur une
  falaise ou dans son voisin ;
- le dessin : chacun une seule fois, au niveau de détail de sa distance, avec ses propres couleurs.

Le jeu entier a aussi été dessiné en WebGPU, le mode par défaut sur une vraie carte graphique : les 338 morceaux de shader se
compilent sans un seul message et l'image est la même qu'en WebGL2.

## Limites

- Les doigts ne bougent pas séparément : chaque main garde la prise de son objet.
- Les vêtements suivent les os. Leurs plis sont ceux de la pose où ils ont été enfilés, ils ne sont pas recalculés pendant le
  geste.
- Une même personne du public revient environ cent fois par piste, avec d'autres couleurs, une autre taille et un autre moment
  du geste. Deux voisins ne sont jamais la même personne.
- Les images par seconde sur une vraie carte graphique restent à mesurer.

## Sources

- Microsoft, *Rocketbox Avatar Library*, licence MIT : [dépôt](https://github.com/microsoft/Microsoft-Rocketbox), révision
  `0943055db6ec570bcef9f2c8b41c9e5467c808f9`. [Licence](licenses/Rocketbox-MIT.txt)
- Macklin et coll., 2019, *Small Steps in Physics Simulation*, SCA 2019,
  [notice](https://diglib.eg.org/handle/10.1145/3309486-3340247) : le tissu avance par petits pas, comme dans cet article (lu en
  résumé).
