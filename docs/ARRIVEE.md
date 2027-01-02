# L'aire d'arrivée

> **Depuis le 27 décembre 2026**, la neige derrière la ligne est damée (au plus 2,2 m déplacé en descente, 1,6 m en super-G, 1 m ailleurs), les filets de la physique sont
> ceux qu'on voit, et le coureur s'arrête skis en travers avant de se redresser : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

Mise à jour : 25 décembre 2026. Ce document couvre ce qui entoure la ligne d'arrivée : arche, montants des cellules, tribunes,
écran géant, tentes, cabine de chronométrage, tour des caméras et coin du meilleur temps. Le chronométrage, la physique, les
temps et les records ne changent pas. Les personnes ont [leur propre document](PERSONNES.md), les matelas [aussi](MATELAS.md).

![Avant et après, mêmes instants et mêmes points de vue](captures/arrivee/avant-apres.jpg)

## Ce qui n'allait pas

| Défaut de la version publiée | Cause |
| --- | --- |
| Les tentes étaient des boîtes grises avec des blocs bleus dedans. | Quatre murs plats et un toit pointu, sans tissu ni mobilier. |
| La cabine de chronométrage était une boîte avec une fenêtre peinte. | Une image collée sur une forme simple. |
| Le meilleur temps attendait devant un bloc rouge. | Pas de fauteuil, pas d'estrade. |
| La caméra de la tour était une boîte noire. | Une seule forme. |
| L'arche était une bande plate sur un treillis trop fin, l'écran tenait sur deux poteaux. | Aucune structure réelle derrière les images. |
| Rien n'avait d'ombre de contact et toutes les arêtes étaient coupées au couteau. | Aucune lumière calculée pour ces objets. |

## Les objets

![Le coin du meilleur temps, une tente, la cabine et les tribunes](captures/arrivee/details.jpg)

**L'arche.** Deux tours et une poutre en treillis d'aluminium, tenues par des câbles et quatre blocs de béton. La banderole
est lacée en haut et en bas. L'horloge pend dessous, à plus de 3,40 m de la neige la plus haute. Un matelas entoure le pied de
chaque tour.

**Les tribunes.** Neuf rangs de 82 cm, planchers en acier percé vus de dessus comme de dessous, bancs, allée aux marches jaunes, garde-corps. L'échafaudage est
posé tube par tube sur le terrain mesuré : chaque pied descend jusqu'à la neige, sur un vérin et une planche. Une bâche imprimée
couvre les côtés.

**Les tentes.** Toile tendue sur un mât, parois lacées, fenêtres en plastique, rideaux attachés aux poteaux. Chacune a son usage :
bureau de course, presse, équipes, boissons chaudes. Dedans : tables nappées, chauffages, caisses, écrans, râteliers de skis, et
des gens qui y travaillent.

**La cabine de chronométrage.** Un conteneur de bureau de 6,06 m, avec sa porte, ses marches, son mât et la neige restée sur le
toit. Deux personnes travaillent derrière la vitre, dans l'axe de la ligne.

**La tour des caméras.** Un échafaudage avec son échelle, un filet imprimé et une caméra de télévision à 3,60 m de la neige. Le même
échafaudage porte les cadreurs le long des quatre pistes : voir [TELEVISION.md](TELEVISION.md).

**Le coin du meilleur temps.** Une estrade moquettée, un mur aux couleurs de l'épreuve, un fauteuil en cuir, des skis et un écran
qui donne le temps. Trois photographes attendent devant. L'estrade est au bord de l'aire d'arrêt, là où la neige est la plus
plate, à plus de 8 m des coureurs qui freinent.

**La neige.** Chaque plancher est posé sur de la neige rapportée, qui s'amincit jusqu'à celle de la piste. Sur les planchers, des
morceaux de semelle et des miettes : beaucoup près de l'entrée, presque rien au fond.

## Ce que fait Blender

Toutes les pièces passent par Cycles, le moteur de rendu de Blender 5.3.1, avant d'entrer dans le jeu.

- **La lumière.** Cycles suit la lumière du ciel et du soleil entre les objets, la neige et les toiles. L'intérieur d'une tente est
  clair parce que la toile laisse passer 22 % du jour, et le dessous d'une table reçoit la lumière de la moquette. Le soleil tourne
  autour des objets pendant ce calcul : le résultat reste juste sur les quatre pistes, où il ne vient pas du même côté.
- **Les arêtes.** Chaque bord dur est arrondi de 5 mm dans la carte de relief. Il accroche la lumière sans ajouter un triangle.
- **Le contrôle.** Chaque objet a été regardé dans Blender, posé sur la neige, avant d'être regardé dans le jeu.

Les bâches, les nappes, les parois et les rideaux sont simulés par nos propres scripts : ils pendent, tirent sur leurs lacets et
gardent les marques de leur pliage.

## Dans le jeu

- `public/assets/finish/arena.glb` (1,4 Mo) contient chaque pièce une seule fois. Les objets de l'arrivée font 14 200 triangles, la caméra
  des cadreurs et son trépied 4 900. Une seule feuille peinte de 2 048 points de côté, soit environ un point par centimètre.
- `src/game/finish-compound.ts` choisit les places d'après le terrain mesuré. `src/render/finish-works.ts` y monte les objets.
- `src/render/finish-prints.ts` peint les banderoles de l'épreuve, dans l'écriture du jeu.
- Les petites pièces ne sont plus dessinées quand la caméra est loin de la ligne.
- L'épreuve est inventée et aucune marque réelle n'apparaît.

## Refaire les objets

`PYTHON=python3 scripts/finish/build.sh /tmp/arrivee` refait `arena.glb` en une dizaine de minutes sur quatre cœurs, sans carte
graphique. Aucun fichier extérieur n'entre dans cet atelier : les formes, les tissus, les images et les textes sont produits par
les scripts. Le détail est dans [scripts/finish/README.md](../scripts/finish/README.md).

## Coût d'une image

Rendu logiciel, sans carte graphique, 1280 × 720, qualité haute, mêmes points de vue avant et après. Temps médian de trois images,
en millisecondes. « Arrivée » : un coureur à 24 m de la ligne. « Ligne » : l'aire d'arrêt vue de la ligne.

| Piste | Vue | Appels avant | Appels après | Temps avant | Temps après |
| --- | --- | --- | --- | --- | --- |
| Super-G | arrivée | 141 | 163 | 1 617 | 1 608 |
| Super-G | ligne | 119 | 122 | 1 108 | 1 200 |
| Slalom | arrivée | 204 | 200 | 1 752 | 2 246 |
| Slalom | ligne | 170 | 167 | 1 770 | 1 927 |
| Géant | arrivée | 128 | 148 | 1 620 | 1 909 |
| Géant | ligne | 130 | 120 | 2 069 | 1 646 |
| Descente | arrivée | 137 | 160 | 1 819 | 2 017 |
| Descente | ligne | 132 | 135 | 1 361 | 1 393 |
| Moyenne | | 145 | 152 | 1 640 | 1 743 |

L'image de l'arrivée coûte donc environ 6 % de plus en calcul logiciel, pour des mesures qui varient de 10 à 20 % d'une fois à
l'autre. Le reste de la descente ne change pas. Le jeu pèse 1,2 Mo de plus à télécharger.

## Vérifications

- `tests/finish-arena.test.ts` contrôle le fichier (poids, tailles, une seule fois chaque pièce), puis les quatre épreuves : rien
  n'est posé sur la neige des coureurs sauf l'estrade du meilleur temps, chaque pied touche la neige, les planchers sont de
  niveau, la neige rapportée n'a pas de trou, personne ne se tient dans un objet ni ne flotte, les cellules sont sur la ligne,
  les textes se lisent à l'endroit et sans être étirés.
- `tests/finish-compound.test.ts` contrôle les places : le coin du meilleur temps reste à plus de 8 m d'un coureur qui s'arrête, et
  le talus de neige d'une tente n'entre pas dans la tente du dessous.
- Les quatre arrivées ont été regardées une par une dans le jeu, de près et depuis la caméra de course.

## Limites

- Les dimensions des tentes, des tribunes et des conteneurs sont plausibles, mais aucun produit réel n'est cité.
- La neige garde ses stries de dameuse là où les gens marchent, et un coureur qui freine après la ligne n'y laisse pas encore de
  trace large.
- Aucune mesure n'a été faite sur une vraie carte graphique.
