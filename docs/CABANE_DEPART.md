# Les objets de la cabane de départ

Mise à jour : 25 décembre 2026. Ce document couvre ce qui entoure le coureur au départ : portillon, table de chronométrage,
skis, bâtons, casque, sacs, vestes, banc, extincteur et caméra de toit. La règle du départ, la physique, les temps et les
records ne changent pas ([le départ](DEPART.md)). Les personnes ont [leur propre document](PERSONNES.md), le coureur qui attend
[le sien](ECHAUFFEMENT.md), et les matelas de la rampe [aussi](MATELAS.md).

![Avant et après, mêmes points de vue](captures/cabane/avant-apres.jpg)

## Ce qui n'allait pas

| Défaut de la version publiée | Cause |
| --- | --- |
| Les skis du râtelier étaient des bandes de couleur, avec des boîtes noires pour fixations. | Des boîtes et des plaques construites au chargement. |
| Les vestes accrochées et les sacs étaient des capsules lisses. | Aucun tissu : une forme gonflée par objet. |
| Le portillon était un gros tube gris-bleu, avec un boîtier sans détail. | Trois cylindres et une forme arrondie. |
| Rien ne pesait sur la neige du sol. | Pas d'ombre de contact sous les meubles. |
| Des morceaux du décor portaient l'image d'un autre objet, comme l'extincteur habillé de bâche bleue. | Une seule image partagée, au mauvais endroit. |

## Les objets

![Le portillon, la table de chronométrage, les skis et le banc](captures/cabane/details.jpg)

**Le portillon.** Un seul bras de 70 cm, à 43 cm de la neige, sur un poteau d'aluminium fixé à une plaque. Le bras est noir,
son bout est gainé d'orange et de blanc. Le boîtier porte ses prises, ses vis, un voyant et deux câbles. Ces mesures sont celles
que le jeu utilise déjà pour lancer le chronomètre ; elles suivent le livret de chronométrage de la FIS cité plus bas.

**Les skis.** Ce sont ceux de la discipline, avec leur vraie longueur : 1,65 m en slalom, 1,93 m en géant, 2,12 m en super-G,
2,18 m en descente. Ils ont la même forme et la même fixation que ceux du coureur, dans les couleurs de trois équipes. Chaque
paire est posée semelle contre semelle, talons sur un caoutchouc, appuyée sur les deux barres du râtelier. Deux bâtons sont plantés
à côté : courbés pour la vitesse, droits en slalom.

**Les tissus.** Les quatre vestes, les quatre sacs et la housse de la table sont coupés puis simulés, avec la méthode déjà utilisée
pour [les vêtements des personnes](PERSONNES.md). Deux vestes pendent à un cintre et deux à un crochet : leurs plis viennent de
leur poids. Les fermetures, les coutures et les numéros sont dessinés sur la coupe du tissu.

**La table.** Deux écrans et un ordinateur portable montrent la liste de départ. S'y ajoutent une petite imprimante, une feuille de
résultats, une radio, des gobelets, une bouteille isotherme et leurs câbles.

**Les matières.** Rayures, poussière, bois veiné, peinture usée, neige tombée sur les pièces basses. L'ombre que chaque
objet fait à ses voisins, aux murs et au sol est calculée d'avance avec 160 rayons par point.

## Dans le jeu

- `public/assets/start/hut.glb` (2,1 Mo) contient tout : 43 800 triangles et une seule feuille peinte de 2 048 points de côté,
  soit environ 3 points par centimètre.
- `src/render/start-objects.ts` lit ce fichier, pose les objets et fabrique les skis à partir des mesures de la discipline.
- `src/render/start-house.ts` garde les murs, le toit, les bâches, les écrans et la lumière. Tous les anciens meubles faits de boîtes et
  de capsules sont retirés.
- `src/render/worldcup-start-compound.ts` pose le portillon. Le bras tourne autour de la même charnière et au même moment qu'avant.
- Les meubles ne sont plus dessinés quand la caméra est à plus de 70 m : ils ne coûtent rien pendant la course.

## Coût d'une image

Même instant, avant et après, en 1 280 × 720 et qualité haute. Cinq moments du film de départ par discipline. Ici c'est le
processeur qui dessine, sans carte graphique : les secondes servent seulement à comparer les deux versions.

| Film de départ | Appels de dessin | Temps d'une image |
| --- | --- | --- |
| Slalom | 218 → 217 | 1,27 → 1,33 s |
| Géant | 194 → 193 | 1,61 → 1,66 s |
| Super-G | 210 → 208 | 1,06 → 1,11 s |
| Descente | 220 → 217 | 1,44 → 1,52 s |

Les images du départ coûtent environ 4 % de plus. En course il y a un peu moins d'appels qu'avant : 422 → 416 à 3 s de
super-G et 435 → 428 à 10 s.

## Refaire les objets

```bash
PYTHON=python3 scripts/start/build.sh /tmp/cabane /tmp/coureur
```

Le second dossier est celui de l'atelier du coureur. Il faut environ six minutes sur quatre cœurs, matelas compris. Les étapes sont dans
[scripts/start/README.md](../scripts/start/README.md).

## Contrôles

`tests/start-house.test.ts` vérifie, sur le vrai fichier du jeu :

- son poids, ses triangles, et que chaque face a sa place sur la feuille peinte. Ce contrôle garde un défaut corrigé pendant le
  travail : les poignets des vestes montraient des éclats couleur bois ;
- le bras du portillon : même longueur que celui de la physique, dans les limites de la FIS, poteau du côté opposé au coureur ;
- les meubles : aucun dans un mur, sous le sol, dans le passage du coureur, ni à moins de 25 cm d'une personne, même pendant la
  marche du physiothérapeute ;
- les skis des quatre disciplines : talons sur le caoutchouc, semelles l'une contre l'autre, aucune paire dans une barre ou dans
  sa voisine. Ce contrôle a montré que les skis flottaient à 2 cm des barres et que la fixation de descente en frôlait une ;
  les barres ont été déplacées.

## Limites

- Les tissus ne bougent pas : leurs plis sont figés à la fabrication.
- De très près, à moins de 50 cm, on voit les points de la peinture sur les fermetures.
- Les skis du râtelier n'ont pas de farts ni de housses, et les objets sont les mêmes sur les quatre pistes, sauf les skis et les
  bâtons.

## Sources

- FIS, *Timing Booklet* v2.65, 31 octobre 2025, sections 15.2 et 15.2.1 : bras unique de 50 à 80 cm, à 35 à 50 cm de la neige,
  impulsion entre 10° et 30°, bras qui reste ouvert.
  [Livret](https://assets.fis-ski.com/f/252177/x/09a7c495f1/alpine-timing-booklet-v2_65_e.pdf). Le portillon du jeu n'est pas un matériel homologué.
- Microsoft, *Rocketbox Avatar Library*, licence MIT : le corps autour duquel les vestes sont coupées.
  [Dépôt](https://github.com/microsoft/Microsoft-Rocketbox), [licence](licenses/Rocketbox-MIT.txt)
- Longueurs des skis : [le skieur](SKIEUR.md).
