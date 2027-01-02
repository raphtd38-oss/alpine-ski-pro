# Skieur : un personnage refait de zéro

> **Depuis le 27 décembre 2026**, la physique, elle, a changé, et les temps avec elle. Tombé à grande vitesse, le skieur glisse sur la neige au lieu de
> planer au-dessus : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

24 décembre 2026. Le propriétaire : « tu ferais mieux de refaire tout le personnage de A à Z en repartant à 0 ». Corps,
visage, combinaison, casque, chaussures, fixations, gants, bâtons, skis, gestes et chutes sont nouveaux. Le même skieur
sert aux quatre disciplines, au départ, à l'arrivée, au ralenti, au fantôme et aux chutes.

La physique de la descente n'a pas changé : mêmes temps, mêmes records.

> Les postures en virage, la recherche de vitesse et les mesures qui en dépendent ont changé le 25 décembre 2026 :
> [GESTES.md](GESTES.md).

![Le même instant avec l'ancien skieur et avec le nouveau](captures/skieur/avant-apres.jpg)

## Ce qui n'allait pas

- **Le bassin ne basculait jamais.** Le dos se pliait seul, jusqu'à 79°, et le skieur avait l'air cassé à la taille.
- **Le bassin sautait.** Sa hauteur était comptée depuis la neige juste sous le skieur. À chaque cassure du terrain, que
  les skis franchissent sans la suivre, il montait ou descendait d'un coup.
- **Le corps était lisse.** Combinaison sans plis ni coutures, visage et matériel sommaires de près.
- **Les chutes suivaient des poses.** Le corps passait d'une posture calculée à une autre.

## Comment il est dessiné

La physique calcule les forces sous chaque ski. Les forces donnent la posture, et la posture donne les os. Aucun geste
n'est enregistré à l'avance : ni virage, ni freinage, ni saut, ni chute. Le fichier 3D ne contient aucune animation.

| Étape | Fichier | Rôle |
|---|---|---|
| Posture | `src/game/athlete/posture.ts` | Bassin, tronc et appuis, calculés 120 fois par seconde à partir des forces |
| Squelette | `src/render/racer/figure.ts` | Longueurs et articulations, dos réparti sur cinq segments, cou, poignets |
| Jambes | `src/render/racer/legs.ts` | Hanches, genoux et tibias entre le bassin et les chaussures |
| Bras et bâtons | `src/render/racer/arms.ts` | Où sont portées les mains, poussée au départ, tout ce qu'un bras contourne |
| Distances | `src/render/racer/clear.ts` | Épaisseur des membres, distance au corps, aux skis, aux bâtons et à la neige |
| Une image | `src/render/racer/body.ts` | Assemble le tout et choisit où regarde le skieur |
| Chute | `src/render/racer/fall.ts`, `solid.ts`, `tape.ts` | Simulation du corps, gardée pour le ralenti |
| Fixations | `src/render/racer/binding.ts` | Ce qui les ouvre pendant une chute, frein et talonnière du ski parti |
| Contrôle | `src/render/racer/audit.ts` | Mesure les angles et les distances d'une posture dessinée |
| Modèle | `src/render/racer/racer.ts`, `wardrobe.ts` | Place les 47 os et habille le skieur |

Ces fichiers ne dépendent pas du moteur 3D, sauf les deux derniers. Une course entière se dessine et se mesure donc dans
un test, sans navigateur.

## Les gestes

![Les quatre disciplines](captures/skieur/disciplines.jpg)

- **Bassin et jambes.** Ils viennent des forces et des angles de coureurs mesurés ([GESTES.md](GESTES.md), [DOS.md](DOS.md)). Les os gardent
  leur longueur et le tibia reste dans le collier de la chaussure. Quand les forces demandent une position impossible, le
  bassin fait le plus petit écart qui la rend possible.
- **Bras.** Chaque discipline a sa façon de porter les mains. Dans un virage, la main extérieure descend vers l'avant et
  la main intérieure reste haute. En slalom et en géant, la main extérieure croise pour écarter le piquet qui passe devant la
  poitrine, l'autre prend ceux qui passent plus loin ([PIQUETS.md](PIQUETS.md)). Un bras qui rencontre le corps, un ski ou la neige fait le plus petit détour possible.
- **Recherche de vitesse.** Poings devant le menton, avant-bras devant les genoux, bâtons autour des hanches, dos à plat le long
  de la neige ([POSITION_DE_VITESSE.md](POSITION_DE_VITESSE.md)).
- **Skis.** Ils plient et se tordent sous les forces. À grande vitesse, leurs deux bouts battent sur les petites bosses.
- **Départ.** Les bâtons sont plantés, les mains les tiennent jusqu'au bout de la poussée, puis suivent leur élan.
- **Tête.** Elle regarde la piste que le skieur atteindra dans une seconde environ.

## Règles tenues à chaque image

Chaque posture dessinée doit rester possible. `audit.ts` mesure les angles comme en clinique, et la distance de chaque
membre au corps, à l'autre jambe, aux skis, aux bâtons et à la neige. Une distance négative est une traversée.

| Articulation | Amplitude permise (°) | Mesuré dans les quatre descentes (°) |
|---|---|---|
| Genou, flexion | 0 à 135 | 8 à 134 |
| Hanche, flexion | −20 à 130 | 11 à 128 |
| Hanche, écart vers le dehors | −20 à 40 | −18 à 36 |
| Hanche, rotation | −42 à 42 | −41 à 38 |
| Dos, flexion | −25 à 80 | 14 à 78 |
| Dos, inclinaison de côté | −35 à 35 | −15 à 15 |
| Dos, rotation | −30 à 30 | −18 à 16 |
| Cou, flexion | −70 à 45 | −68 à 5 |
| Cou, inclinaison de côté | −45 à 45 | −44 à 29 |
| Cou, rotation | −70 à 70 | −36 à 49 |
| Coude, flexion | 0 à 150 | 12 à 143 |
| Avant-bras, rotation | −90 à 90 | −42 à 88 |
| Poignet, vers le pouce ou le petit doigt | −35 à 20 | −32 à 18 |
| Poignet, flexion | −70 à 80 | −45 à 56 |

Les distances comptent l'épaisseur du corps habillé, moins un centimètre que la chair cède.

Quand une articulation du bras arrive au bout de sa course, le calcul la laisse là et demande le reste du geste aux autres. Avant, il
continuait à la pousser et la pointe du bâton pouvait passer 3 mm sous la neige.

Un ski reste toujours visible sur la neige : s'il passait dessous entre ses appuis, il remonte d'autant et la jambe plie
([détails](NEIGE_PROJETEE.md)).

## Mesures

Une descente complète par discipline, pilotée par le joueur simulé des tests, dessinée à 60 images par seconde.
[Fichier de mesures](captures/skieur/mesures.json)

| | Slalom | Géant | Super-G | Descente |
|---|---:|---:|---:|---:|
| Temps de la course | 53,67 s | 79,74 s | 98,21 s | 79,84 s |
| Images dessinées | 3 251 | 4 816 | 5 925 | 4 822 |
| Postures impossibles | 0 | 0 | 0 | 0 |
| Écart le plus faible au corps ou à l'autre jambe | 0,2 cm | 0,1 cm | 0,1 cm | 2,6 cm |
| Écart le plus faible à un ski | 9,1 cm | 0,1 cm | 0,1 cm | 13,8 cm |
| Écart le plus faible à un bâton | 0,3 cm | 0,4 cm | 0,3 cm | 0,7 cm |
| Écart le plus faible à la neige | 10,9 cm | 7,1 cm | 8,5 cm | 12,4 cm |
| Tibia hors de l'axe de la chaussure, médiane | 8,0 mm | 5,3 mm | 4,2 mm | 1,6 mm |
| Le même, ski très incliné | 26,5 mm | 10,3 mm | 18,5 mm | 7,5 mm |
| Vitesse maximale d'un membre autour du bassin | 7,5 m/s | 7,0 m/s | 7,5 m/s | 6,1 m/s |

**Le bassin, ancien skieur → nouveau.** Accélération dépassée une image sur cent, en m/s² :

| | Slalom | Géant | Super-G | Descente |
|---|---:|---:|---:|---:|
| Vue du sol | 17 → 17 | 43 → 20 | 62 → 25 | 126 → 48 |
| Vue des skis | 19 → 13 | 36 → 12 | 54 → 18 | 115 → 18 |

**Essais qui cherchent la panne.** Aucune posture impossible et aucun membre qui traverse dans :

- 56 descentes de joueurs qui appuient au hasard, soit 93 092 images, chutes comprises ;
- la même descente dessinée à 120, 60, 40, 30, 20 et 15 images par seconde, soit 89 370 images ;
- 308 chutes de cinq secondes, soit 92 400 images. Le ralenti de 80 chutes retombe sur les mêmes images, au
  dixième de millimètre.

Calculer une posture prend 1,6 à 2,1 ms en moyenne dans le conteneur de développement, et 2,7 à 3,0 ms pendant une chute.

## Chutes

![Quatre chutes](captures/skieur/chutes.jpg)

Quand les skis ne le tiennent plus, le skieur devient dix-sept solides reliés par ses articulations : bassin, thorax, tête,
cuisses, tibias, chaussures, bras, avant-bras, bâtons et skis. La gravité, la neige et ses propres muscles les font bouger, à
partir de la dernière posture dessinée et à sa vitesse. Il garde sa posture un instant, puis se met en boule, les bras devant.
Aucun solide ne sort des amplitudes ni ne traverse un autre.

Des fixations tiennent les chaussures sur les skis. Dans une chute violente, l'une d'elles peut s'ouvrir : le ski part seul, frein
ouvert ([FIXATIONS.md](FIXATIONS.md)).

Deux règles tiennent la simulation (27 décembre 2026) :

- une jambe presque droite ne montre pas comment sa cuisse est tournée. Quand la chute commence, la cuisse part donc de ce
  que la hanche peut tourner. Sans cela, elle apparaissait tournée de 97° dès que le genou pliait ;
- personne ne reste accroupi sur ses skis. Une demi-seconde après la chute, ses jambes lâchent du côté où il penche, et
  d'autant plus qu'il reste perché longtemps.

Sur 880 chutes lancées n'importe comment (en travers, de face, dans le filet, de 8 à 40 m/s), 6 tournaient trop une hanche
et 10 finissaient accroupies. Il n'en reste aucune (`tests/falls-any-way.test.ts` en garde 26).

Ce que la chute coûte, sa glissade et le filet touché restent ceux de la physique (`src/game/crash-slide.ts`). La
simulation ne va que vers l'avant : ses images sont gardées, et le ralenti rejoue exactement la même chute.

## Le fichier 3D

![Détails](captures/skieur/details.jpg)

`public/assets/racer/racer.glb` : 6,5 Mo, 86 400 triangles, 47 os, 8 matériaux, 12 images. Le fichier de l'ancien skieur
avait 51 444 triangles et pesait 3,6 Mo.

| Pièce | Triangles | Contenu |
|---|---:|---|
| Matériel | 48 962 | Casque, lunettes, visage, gants, chaussures à collier articulé, plaques, fixations et freins |
| Combinaison | 16 666 | Peau tendue sur le corps, plis, coutures et panneaux |
| Matériel de slalom | 8 996 | Protège-mains, protège-tibias, mentonnière |
| Dossard | 4 928 | Tissu plus lâche, plis propres |
| Écran des lunettes | 3 456 | Verre à part |
| Bâtons | 2 × 1 696 | Courbés en vitesse, droits en slalom. Un seul type est affiché |

Les skis sont calculés dans `src/render/race-ski.ts`, avec la même ligne de cotes et la même flexion que la physique.

- **Taille** : 1,85 m. Cuisse 44,7 cm et jambe 45,5 cm, les longueurs avec lesquelles la physique calcule. Bras 29,0 cm,
  avant-bras 27,0 cm.
- **Plis** : la combinaison est coupée pour un homme debout, puis posée par une simulation de tissu sur un homme accroupi.
- **Deux tenues** : rouge et bleue pour le joueur, blanche et turquoise pour [le coureur qui attend](ECHAUFFEMENT.md). Les panneaux
  extensibles de la seconde sont gris clair depuis le 25 décembre 2026 ; noirs, on les prenait pour des taches.
- **Doigts** : modélisés fermés sur la poignée.

## Refaire le fichier 3D

Les scripts sont dans `scripts/racer/`, un par pièce. Chacun commence par une phrase qui dit ce qu'il fabrique. Ils ne
tournent pas dans la CI.

1. Créer un dossier de travail avec Python 3.13 et ces paquets : `bpy` 5.3.1, `numpy`, `scipy`, `numba`, `open3d`,
   `scikit-image`, `trimesh`, `xatlas`, `pillow`. Il faut aussi `mhr` 1.2.2 et `torch`, au besoin dans un second Python.
2. Y placer `mhr/assets/rig.npz` et `mhr/assets/lod1.npz` : commande `mhr-download-assets --lod 1` du paquet `mhr`.
3. Lancer `scripts/racer/build.sh <dossier> <python> <python avec mhr>`. Il produit `racer.glb` et `skeleton.json` en
   une dizaine de minutes.
4. Copier `racer.glb` dans `public/assets/racer/` et `skeleton.json` dans `src/render/racer/`, puis lancer `npm test`.

Le corps ajusté est gardé dans `scripts/racer/body.npz`, parce que cette recherche ne retombe jamais deux fois sur les
mêmes chiffres. `FIT=1` en lance une nouvelle ; il faut alors aussi `src/human_male.oxb`, le corps masculin des Human Base
Meshes ([adresse](#sources-et-licences)).

Essai du 24 décembre 2026 dans un dossier vide : combinaison, dossard et verre identiques, bâtons à 0,3 mm près. Le
matériel est à moins de 0,5 mm pour 99 points sur 100, et à 7 mm au pire. L'écart vient du poing, refermé lui aussi par une
recherche.

## Tests

| Test | Ce qu'il vérifie |
|---|---|
| `racer-sl`, `racer-gs`, `racer-sg`, `racer-dh` | Une descente complète, des images irrégulières, six joueurs qui appuient au hasard, trois sortes de chutes et leur ralenti |
| `falls-any-way` | 26 chutes lancées n'importe comment : aucune articulation hors de ses amplitudes, le skieur finit couché |
| `racer-pole` | Les deux bâtons, leur longueur, de quel côté du corps ils passent |
| `racer-model` | Le fichier 3D et le squelette des gestes sont les mêmes, le bas de la combinaison tient à la chaussure, les lettres des skis se lisent à l'endroit |
| `scripts/check_skier.mjs` | Le fichier 3D : os, poids, textures, casque fermé sous 288 angles |
| `athlete-anatomy`, `athlete-biomechanics`, `boot-fit-motion`, `depart-portillon`, `collision-v4` (navigateur) | Le skieur affiché dans le jeu |

## Sources et licences

**Corps.** Deux bases gratuites, ajustées l'une à l'autre. La carrure et les longueurs sont celles d'un coureur inventé.

- [MHR](https://github.com/facebookresearch/MHR) (Momentum Human Rig, Meta), licence Apache 2.0. [Texte](licenses/MHR-Apache-2.0.txt)
- Corps masculin réaliste des [Human Base Meshes](https://www.blender.org/download/demo-files/#assets) v1.4.0 (Blender Studio), CC0 1.0. L'archive
  d'origine n'était pas accessible d'ici. Le fichier vient de la copie du projet
  [OxyBrush](https://raw.githubusercontent.com/crisprintsstuff/OxyBrush/main/crates/oxy-app/assets/base_meshes/human_male.oxb), qui indique cette origine et cette licence. SHA-256 `eb14e9b7cded61ddb6e310354f46235906f77b3199753423cd4267227e14020a`.

**Matériel, textile, skis, peinture.** Créations du projet, sans marque. Lettres : Barlow Condensed, SIL OFL.
[Licence](licenses/BarlowCondensed-OFL.txt)

**Simulation des chutes.** M. Müller et al., [Detailed Rigid Body Simulation with Extended Position Based Dynamics](https://raw.githubusercontent.com/matthias-research/pages/master/publications/PBDBodies.pdf),
SCA 2020. M. Macklin et al., [Small Steps in Physics Simulation](https://diglib.eg.org/handle/10.1145/3309486-3340247), SCA 2019 (résumé seulement).
Masses et centres des segments : [table de Dempster adaptée par Winter](https://raw.githubusercontent.com/BMClab/BMC/master/data/BSP_DempsterWinter.txt).

**Amplitudes des articulations.** Genou, hanche, dos et cou : [tableau du jalon 4](JALON4_BIOMECANIQUE.md#amplitudes-retenues). La flexion de hanche se mesure
maintenant sur le bassin, qui bascule. Sa limite est de 130°, la moyenne des hommes de 20 à 44 ans de l'étude du CDC
(Soucie et al., 2011). D'autres mesures donnent moins : 121 ± 6° (Boone et Azen, 1979) et 120 ± 8° (Roaas et Andersson,
1982). Dos 90/30/30/30° et cou 45/45/45/80° : 38 CFR 4.71a, note 2. Ces quatre sources n'étaient pas accessibles d'ici. Elles ont été lues
dans un [relevé tiers](https://github.com/IronAdamant/Specula/blob/main/docs/research/library/A5-joint-rom.md) qui cite chaque original.

**Références de course consultées en résumé.** [Vent et position des bras](https://link.springer.com/article/10.1007/s12283-022-00385-2) ·
[Genou intérieur en géant](https://ojs.ub.uni-konstanz.de/cpa/article/view/6526/5890).

## Retiré du dépôt

L'ancien skieur et ce qui ne servait qu'à lui. Tout reste dans l'historique Git.

- `public/assets/racer/competitor.glb`, `src/render/athlete.ts`, `src/render/athlete-audit.ts`, `src/render/held-pole.ts`.
- `scripts/athlete/` et `artwork/athlete/` : générateur, sources MakeHuman et atlas BodyParts3D.
- `scripts/capture-biomechanics.mjs`, `capture-competitor.mjs`, `capture-jalon4.mjs`, `profile-competitor.mjs`.
- `tests/held-pole.test.ts`, remplacé par `tests/racer-pole.test.ts`.

## Limites

- Les doigts ne bougent pas séparément.
- Les cheveux et les oreilles sont cachés par le casque, donc absents.
- Le skieur qui attend son tour au départ a peu de gestes.
- Images prises avec un rendu logiciel. La fluidité sur une vraie carte graphique reste à mesurer par le propriétaire.
