# Jalon 4 : biomécanique procédurale

> Le dessin du skieur a été refait le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md), et le calcul de la posture le
> 25 décembre : [GESTES.md](GESTES.md). Le principe (une posture tirée des forces, sans effet sur elles) et les amplitudes
> servent toujours ; le modèle, les noms de fonctions et les mesures de posture sont ceux d'avant. `capture-jalon4.mjs` a
> été retiré.

Branche `claude/jalon4-biomecanique`, empilée sur `claude/jalon3-virage-pivote` (PR 99).
Ce document décrit ce qui a changé dans la posture dessinée du skieur, pourquoi, et comment le
vérifier, pour qu'une autre session reprenne sans contexte.

## Résumé

Avant ce jalon, le skieur dessiné gardait le bassin du modèle mécanique réduit du jalon 3 :
un bassin à peine déporté (0,5·sin(inclinaison)) et une inclinaison du corps à peu près moitié
de celle qu'exige la réaction de la neige. En virage fort, le skieur restait presque droit sur
des skis à 60° de carre, une posture où il ne tiendrait pas.

La posture dessinée est maintenant calculée à partir des forces, à chaque pas de physique
(`src/game/athlete/posture.ts`). Le centre de masse est placé sur la droite de la réaction de
la neige passant par le centre de pression. La jambe d'appui garde la flexion de la mécanique.
La jambe intérieure se replie jusqu'à son ski. Le bassin, le tronc, la tête et les bras suivent.
Le noyau mécanique du jalon 3 (forces, appuis, longueur des jambes) n'est pas modifié.

| Mesure, SG de Cortina mesuré, pilote d'essai | Avant | Après |
|---|---|---|
| Écart quadratique inclinaison du corps − réaction de la neige | 15,2° | 7,3° |
| Écart moyen dans les virages où la réaction dépasse 45° | −25,4° (corps à moitié incliné) | −1,2° |
| Retard de l'inclinaison sur la réaction | — | environ 50 ms |
| Réaction 60-70° : inclinaison du centre de masse | 29,9° | 53,3° (instantané), voir plus bas |
| Accélération latérale du bassin par rapport aux pieds, 99e centile | — | 18 m/s² |
| Articulations hors amplitude, descente complète (2 075 images) | 0 | 0 |
| Avant-bras dans la cuisse, poussée de départ et entrée en recherche de vitesse | 6 images, jusqu'à 7,5 cm | 0 |
| Tests unitaires | 336 réussis, 5 échecs connus | 342 réussis, mêmes 5 échecs |

![Virage le plus fort, vu de face](jalon4/virage-face.jpg)

## Les quatre disciplines (22 décembre 2026)

L'audit anatomique ne portait que sur le Super-G. Les descentes complètes de géant, de descente et de
slalom, dessinées une image sur deux pas de physique, montraient encore des défauts : genou poussé hors du
plan de la jambe, hanche trop ouverte ou trop tournée, mollet ou genou dans l'autre ski, main dans la
poitrine. Ces trois descentes sont maintenant sans défaut, et le Super-G le reste.

| Descente complète | Images | Défauts avant | Défauts après | Temps |
|---|---|---|---|---|
| Géant d'Adelboden | 4 955 | 280 | 0 | 81,87 s |
| Descente de Wengen | 6 722 | 177 | 0 | 111,34 s |
| Slalom de Schladming | 3 619 | 60 | 0 | 59,61 s |
| Super-G de Cortina | 6 227 | 0 | 0 | 103,16 s |

Les temps sont ceux d'avant au centième : seule la posture dessinée change, pas la physique.

![Géant à z 1 150 et z 788, avant à gauche, après à droite](references/jalon4-disciplines/avant-apres.jpg)

**Cause.** Les pieds sont imposés par les skis et le bassin par les forces. Entre les deux, rien ne
vérifiait que la jambe ait une pose possible : quand le ski intérieur monte ou s'écarte, la cinématique
inverse sort des amplitudes ou traverse l'autre jambe.

**Correction** (`src/render/athlete.ts`) :
- `relieve()` cherche à chaque image le plus petit déplacement du bassin (16 cm de côté, 30 cm en hauteur,
  18 cm en long, 12° de roulis au plus) et le partage de rotation du genou qui redonnent une marge à toutes
  les articulations et à toutes les distances. Sans défaut à corriger, il vaut 0.
- La recherche part du déplacement de l'image précédente, qui s'éteint en 0,14 s. Sans cette mémoire, le
  bassin et les mains sautaient d'une image à l'autre. Mesure à 60 images/s en géant : le pire à-coup du
  genou gauche passe de 34,0 à 8,7 cm, celui des poignets (99e centile) de 3,8 à 1,3 cm.
- La rotation dessinée du tronc est bornée à 27° (limite de l'audit : 30°).
- Les bras évitent les cuisses, la tête et la poitrine avec la vraie capsule de la main, doigts compris.
  Hors de la recherche de vitesse, les mains restent devant et écartées, sans passer devant la fermeture
  éclair ([Slalom](https://medium.com/alpine-race-method-for-adults/slalom-969d345745),
  [forme du virage](https://medium.com/alpine-race-method-for-adults/turn-shape-791de526b0ba)).
- `skiGap()` (`athlete-audit.ts`) donne une distance signée au ski : elle devient négative dans le ski, ce
  qui montre à la recherche par où sortir.

**Test** : `tests/browser/athlete-disciplines.spec.ts` rejoue les trois descentes et exige zéro défaut et
aucune distance négative.

**Limites** : le déplacement du bassin est une correction de dessin, sans effet sur les forces. Les poses
restent à juger par un œil de skieur. Les bâtons sont
dans l'audit depuis le 23 décembre 2026 ([BATONS.md](BATONS.md)).

## Principe : une couche de posture, sans rétroaction sur la mécanique

Le jalon 3 calcule les forces avec un modèle réduit : bassin vertical, deux skis à écartement
fixe, longueur de jambe et genou par ski. Ce modèle donne les bonnes charges, la bonne carre et
le bon rayon (tests du jalon 3). Mais son bassin, s'il est dessiné tel quel, ne correspond pas à
l'équilibre d'un corps en virage.

J'ai d'abord essayé de coupler l'inclinaison à la mécanique : bassin déporté pour l'équilibre,
consignes de genou issues d'un solveur de posture, régulation de hauteur. Résultat : 19 échecs de
tests unitaires, dont le SL plat à 12,5 m/s retombé à 0,86 g, l'appui sur le ski extérieur, la
table de réponse au pilotage et le SG mesuré. Sur neige plate, des variantes devenaient
instables : ski extérieur soulevé par la contrainte de jambe, bassin qui rebondissait de 0,21 à
0,64 m. Ce couplage demanderait de refaire le modèle de contact du jalon 3. Il est écarté.

La posture est donc une couche cinématique. Elle lit les forces du pas de physique, calcule la
posture d'équilibre et la transmet au rendu dans `AthleteSample.pose`. Elle n'agit pas sur les
contacts. Les forces, les temps et les tests du jalon 3 restent inchangés.

## Modèle (`src/game/athlete/posture.ts`)

### Inclinaison

- La force latérale et la force normale de la neige sont filtrées séparément (constante de temps
  30 ms), puis leur direction est prise : `atan2(latérale, normale)`. Filtrer l'angle ne suffit
  pas. Les charges des skis sautent d'un pas à l'autre (0 à 0,25 PdC), et quand l'appui passe
  près de zéro l'angle bascule.
- La cible est la moitié de la direction de la réaction plus la moitié de l'angle de carre,
  pondéré par la part d'appui. En virage coupé, la plateforme se tient perpendiculaire à la
  réaction (carre 61,7° pour une réaction de 62,9° au banc), et la carre crée la force avant
  qu'elle n'apparaisse : elle la devance.
- S'y ajoute une avance de 0,10 rad à plein braquage : le skieur se laisse tomber dans le virage
  avant que les carres ne construisent la force.
- Le corps suit la cible par un second ordre amorti critique (ω = 25 rad/s) : il a une inertie, il
  ne saute pas d'un angle à l'autre. En vol, la réaction est nulle et le corps revient vers la
  verticale deux fois moins vite.

### Bassin

- **Équilibre** : le bassin est déporté latéralement pour que le centre de masse soit sur la
  droite inclinée passant par le centre de pression (principe de d'Alembert,
  tan φ = F_lat / F_n). Segments de Winter (*Biomechanics and Motor Control of Human Movement*,
  4e éd., tableau 4.1) : tête-bras-tronc 0,678 de la masse, centre de masse 0,33 m au-dessus des
  hanches ; chaque jambe 0,161, centre de masse à 0,447 de la ligne hanche-cheville.
- **Hauteur** : la jambe d'appui garde la flexion du genou calculée par la mécanique
  (absorption, flexion-extension). Les deux jambes sont pondérées par la part de charge à la
  puissance 4 : égales en ligne droite, presque tout sur la jambe extérieure en virage.
- **Longueur des jambes** : aucune jambe ne dépasse son extension (le pied quitterait son ski)
  ni ne passe sous sa flexion maximale de 135°. Le bassin descend ou monte le long de la droite
  d'équilibre pour le garantir.
- **Inertie** : le bassin suit la posture d'équilibre par un second ordre amorti critique
  (ω = 25 rad/s), puis la longueur des jambes est revérifiée. La part de charge est filtrée à
  100 ms.
- **Plan sagittal (19 décembre 2026)** : le bassin pivote autour des chevilles jusqu'à ce que
  le tibia d'appui repose sur la languette. Le tronc fléchit pour placer le centre de masse sur
  la réaction de la neige, sans descendre sous la consigne aérodynamique. Voir
  [Postures de course](POSTURES_COURSE.md).

### Angulation, tronc, tête, bras (`src/render/athlete.ts`)

- Roulis du bassin : 0,75 × l'inclinaison. Tronc supérieur : 0,5 × l'inclinaison. La colonne
  porte la différence en flexion latérale, bornée à ±32°. Le haut du corps reste plus droit que
  les jambes : c'est l'angulation de hanche.
- Le cou ramène la tête vers l'horizon : 3 × 0,10 de l'inclinaison au cou et 0,12 à la tête,
  soit 28° au plus pour 68° d'inclinaison. La flexion latérale cervicale va jusqu'à 45°.
- Les bras sont orientés dans le repère du tronc supérieur, et non plus dans celui du cap. Sinon,
  à 60° d'inclinaison, la main intérieure descendrait dans la neige.
- **Avant-bras et cuisse** : le rendu orientait toujours l'avant-bras de 23° vers l'intérieur.
  Ce réglage convient aux mains tenues devant le corps. Il fait passer la main à travers la
  cuisse dans deux cas : en fin de poussée de bâtons, quand le bras redescend le long du corps,
  et à l'entrée en recherche de vitesse. Là, le tronc se plie de 21° à 59° en 0,4 s, plus vite
  que les bras ne viennent devant, et les mains tombent sur les genoux. Deux corrections :
  - la composante vers l'intérieur dépend maintenant de l'avancée de l'avant-bras ;
  - le rendu vérifie la distance entre l'avant-bras et la main d'une part, les deux cuisses
    d'autre part (capsules, marge 1 cm). Si elle manque, l'épaule fléchit par pas de 5° :
    les mains passent devant les genoux.
  
  Les jambes sont maintenant résolues avant les bras.
- Les poses archivées (fantômes, anciens replays) et les chutes gardent l'ancien bassin.

## Ce qui n'est pas retenu : les jambes en vol

> **Depuis le 25 décembre 2026**, c'est fait, avec l'absorption des bosses et une piste sans cassures : voir [VITESSE_REELLE.md](VITESSE_REELLE.md). Le texte
> ci-dessous raconte le premier essai.

En vol, la mécanique du jalon 3 étend les jambes jusqu'à la butée (genou à 5°). La
pré-commande du poids du corps continue alors que la neige ne porte plus rien. Au contact, la
jambe est donc tendue. Sur le DH de Wengen, 6 des 14 vols touchent la neige avec au moins une
jambe tendue (genou ≤ 8°). Pour 3 d'entre eux, les deux jambes sont tendues, avec des pics de 12
à 75 PdC.

J'ai essayé deux corrections dans `legForce` :
- la pré-commande du poids décroît en 50 ms de vol ;
- en vol, la consigne de genou va vers 43°, l'extension de préparation à la réception.

Résultat : sur 15 vols (SG et DH), 12 touchent la neige genoux fléchis, entre 22° et 52°. Le pic
du saut de Wengen à z 237 passe
de 12,2 à 7,3 PdC. Le SG reste à 3,6 PdC. Mais le test des touches du Super-G régresse
(`athlete-course.test.ts`, série 30/15/80 : 2/7 au lieu de 3/7). Trois vols de Wengen
atterrissent encore jambes tendues. La cause est une autre pré-commande, l'« absorption » avant
réception, qui étend la jambe quand le sol approche vite, sur les cassures de terrain du DH déjà
signalées au jalon 3.

La modification est retirée : elle changerait le comportement du jalon 3 et ferait échouer un
test existant. Elle est à reprendre avec la descente, en même temps que ces cassures de terrain
et le modèle de réception. La posture dessinée en vol suit donc encore les jambes mécaniques.

## Vérification anatomique sur une descente complète

`src/render/athlete-audit.ts` lit les positions monde des os du rig affiché, comme le joueur les
voit. Il mesure les angles articulaires selon la convention goniométrique clinique, et la
distance des segments (capsules) à la neige, aux skis et aux autres segments du corps.

`__ski.auditDescent(pas)` (développement seulement) fait courir le SG de Cortina avec le
pilote d'essai. Il dessine le skieur toutes les 6 images (50 ms) et accumule les mesures. Avec
`forcePosture = false`, il dessine l'ancien bassin pour comparer.

### Amplitudes retenues

Quand les sources diffèrent, la valeur la plus stricte est gardée :

| Articulation | Amplitude (°) | Source |
|---|---|---|
| Genou, flexion | 0 à 135 | normes AAOS ([tableau, Sports Health 2020](https://pmc.ncbi.nlm.nih.gov/articles/PMC8167346/table/table1-1941738120953418)) |
| Hanche, flexion / extension | 120 / 20 | normes AAOS (même tableau) |
| Hanche, abduction / adduction | 40 / 20 | normes AAOS (même tableau) |
| Hanche, rotation | ±42 | normes AAOS : interne 42,1 ± 9,6, externe 43,9 ± 8,4 (même tableau) |
| Tronc, flexion latérale | ±25 | Norkin et White, *Measurement of Joint Motion* ([Physiopedia](https://www.physio-pedia.com/Range_of_Motion_Normative_Values)) |
| Tronc, flexion / extension | 80 / 25 | AAOS ; d'autres tableaux donnent 45-50 en flexion. Le bassin du rig ne bascule pas : la flexion mesurée comprend l'antéversion du bassin, qui chez l'athlète vient de la hanche. |
| Tronc, rotation | ±30 | tableaux usuels (30 à 45) |
| Cou, flexion latérale | ±45 | Norkin et White |
| Coude, flexion | 0 à 150 | Norkin et White |

Ces valeurs viennent de sources secondaires ; les tableaux originaux (AAOS 1965, Norkin et White
5e éd.) n'ont pas pu être consultés en ligne.

Rayons des capsules, pour un athlète de 1,82 m en combinaison :
- cuisse 7,5 cm ;
- mollet 5,5 cm, au-dessus de la tige de la chaussure ;
- bras 5 cm ;
- avant-bras 4 cm ;
- main 3 cm ;
- tronc 12 cm ;
- tête 10 cm.

Skis : longueur, largeur `skiWidth`, hauteur sous la chaussure 50 mm (limite FIS de hauteur de
fixation).

### Résultats (SG de Cortina, 2 075 images, 103,1 s, 42/42 portes)

| Mesure | Bassin mécanique (avant) | Posture issue des forces (après) |
|---|---|---|
| Genou | 5,1 à 134,8 | 8,7 à 134,8 |
| Hanche, flexion | 6,6 à 103,5 | 10,0 à 102,2 |
| Hanche, abduction | −8,1 à 18,7 | −15,0 à 26,1 |
| Hanche, rotation | −5,3 à 18,1 | −38,9 à 40,6 |
| Tronc, flexion latérale | −9,5 à 12,2 | −8,6 à 11,4 |
| Tronc, flexion | 17,2 à 50,6 | 17,1 à 50,6 |
| Tronc, rotation | −8,5 à 10,6 | −6,2 à 10,6 |
| Cou, flexion latérale | −5,8 à 7,1 | −13,3 à 18,2 |
| Coude | 23,6 à 99,3 | 23,6 à 99,3 |
| Distance minimale à la neige | 17,7 cm | 12,8 cm |
| Distance minimale aux skis | 11,8 cm | 2,7 cm |
| Distance minimale entre segments | 1,1 cm | 0,3 cm |

La colonne « avant » inclut déjà les corrections des bras. Avec le rendu du jalon 3, l'audit
trouvait 6 images où l'avant-bras entrait dans la cuisse (jusqu'à 7,5 cm), au départ.

La posture issue des forces utilise davantage la hanche, comme un vrai virage angulé :
- rotation de ±40° pour une limite de 42° ;
- abduction de 26° ;
- tête redressée de 18°.

La plus petite distance aux skis (2,7 cm) et entre segments (0,3 cm) est atteinte au dernier
virage avant l'arrivée (z 2 079). Ce virage atteint 1,39 g à 52 km/h, avec une réaction de 55°,
des carres à 69° et une inclinaison dessinée de 60°.

## Captures

Mêmes images d'une même descente, dessinées deux fois par le vrai rig : à gauche le bassin
mécanique du jalon 3, à droite la posture issue des forces (`scripts/capture-jalon4.mjs`).

| Moment | Face | Dos |
|---|---|---|
| Virage le plus fort (z 2 079, 52 km/h, réaction 55°, 0,96 PdC) | ![](jalon4/virage-face.jpg) | ![](jalon4/virage-dos.jpg) |
| Compression la plus forte (z 1 330, 90 km/h, 3,77 PdC) | ![](jalon4/compression-face.jpg) | ![](jalon4/compression-dos.jpg) |
| Recherche de vitesse (z 1 196, 115 km/h) | ![](jalon4/recherche-face.jpg) | ![](jalon4/recherche-dos.jpg) |

Dans le virage, le skieur du jalon 3 reste presque droit au-dessus de skis à 69° de carre. Avec
la posture issue des forces, il est incliné dans le virage : jambe extérieure longue, jambe
intérieure repliée, bassin bas et à l'intérieur, tronc plus droit que les jambes. En compression
et en ligne droite, les deux postures se ressemblent : la réaction y est presque verticale.

## Banc de mesure par tranches de réaction

`DIAG=1 RUNS="SG:" npx vitest run tests/diag-posture.test.ts`, SG de Cortina mesuré, pilote
d'essai, 101,9 s, toutes portes :

|Réaction|Images|Réaction moy.|Corps avant (CdM)|Corps après (CdM)|Carre|Part ext.|Genou ext. dessiné|Genou int. dessiné|Bassin (m)|
|---|---|---|---|---|---|---|---|---|---|
|0-10°|2211|6,4|0,6|7,9|−2,9|0,51|87|99|0,67|
|10-20°|2064|14,6|8,5|16,4|12,4|0,59|81|98|0,68|
|20-30°|1833|25,3|16,3|29,3|25,3|0,69|75|102|0,65|
|30-40°|2182|35,1|20,5|38,0|35,0|0,76|61|101|0,63|
|40-50°|1863|44,4|24,2|43,5|43,9|0,83|53|100|0,60|
|50-60°|880|54,2|27,2|48,6|53,2|0,88|46|100|0,56|
|60-70°|196|62,9|29,9|53,3|61,7|0,95|38|98|0,53|

Lecture des deux colonnes « Corps » :
- **Méthode** : elles donnent l'inclinaison instantanée du centre de masse, vue depuis le centre
  de pression calculé avec les charges de l'instant.
- **Pourquoi elles s'écartent** : la posture suit des forces filtrées (environ 50 ms de retard).
  Les tranches hautes retiennent donc les pics, où le corps n'a pas encore rattrapé la force. Les
  tranches basses retiennent les retours, où il est en avance.
- **Mesure sans ce biais** : l'écart à une référence sans retard (moyenne centrée de la réaction
  sur ±4 images). Elle donne 7,3° d'écart quadratique et −1,2° au-delà de 45°, contre 15,2° et
  −25,4° avant.

## Tests

- `tests/posture-forces.test.ts` (6 tests) :
  - posture droite et symétrique en ligne droite ;
  - centre de masse sur la droite de la réaction en virage établi (50°) ;
  - genou d'appui égal à celui de la mécanique ;
  - sur la descente du SG de Cortina :
    - course valide ;
    - inclinaison à moins de 10° d'écart quadratique de la réaction ;
    - écart moyen inférieur à 6° au-delà de 45° (l'ancienne posture donne −25°) ;
    - genoux dessinés dans 5-135° ;
    - bassin à moins de 30 m/s² au 99e centile.
- `tests/browser/athlete-biomechanics.spec.ts` est le critère du jalon. Sur une descente
  complète du SG de Cortina dessinée par le vrai rig :
  - chaque articulation reste dans son amplitude ;
  - aucune capsule n'entre dans la neige, dans un ski ou dans un autre segment ;
  - aucune image n'est en défaut.
- Suite unitaire complète : 342 réussis, 5 échecs. Ce sont les 5 échecs connus de la PR 99 :
  SL plafonné à 7 et 8 m/s, GS en course et à 18 m/s, saut de Wengen sans plafond. Aucun nouvel
  échec.

## Posture affichée entre deux pas (23 décembre 2026)

L'écran affiche une position intermédiaire entre deux pas de 120 Hz (`interpolateSkiTelemetry`), et le ralenti entre
deux images enregistrées. `interpolateAthlete` ne mélangeait que cinq éléments de la posture : inclinaison, roulis,
flexion latérale, décalage et hauteur du bassin. Ceux ajoutés ensuite étaient perdus à chaque image : avancée du bassin
(`swing`), flexion du tronc (`flex`), angle de la réaction (`lean`) et, en slalom, regroupement (`compact`) et garde des
bras (`guard`). Le dessin reprenait alors la flexion mécanique du tronc.

Les audits dessinent directement le pas de physique : ils contrôlaient la posture complète, que le joueur ne voyait pas.
Une descente de chaque discipline avec le pilote de la ligne, une image sur 12 pas, donne l'écart entre les deux :

| Discipline | Images | Tronc, écart moyen | Tronc, écart maximal | Bassin, avancée moyenne perdue | maximale |
|---|---|---|---|---|---|
| Slalom | 560 | 9,9° | 34° | 11,5° | 33° |
| Géant | 819 | 27,3° | 65° | 7,8° | 31° |
| Super-G | 1 002 | 23,9° | 64° | 10,9° | 34° |
| Descente | 815 | 17,6° | 59° | 9,6° | 40° |

Tous les éléments présents sont maintenant mélangés, sans liste à tenir à jour. `posture-interpolee.test.ts` échoue si
l'un d'eux se perd. [Avant et après](captures/posture-affichee/avant-apres.jpg), aux mêmes instants de descente.

## Limites

- **Angulation** : le partage entre bassin et tronc est fixe (0,75 et 0,5 de l'inclinaison).
  Il ne dépend pas encore de la discipline ni du moment du virage.
- **Pas de rétroaction** : la posture dessinée n'agit pas sur la mécanique. L'aérodynamique et
  l'inertie restent celles du modèle réduit du jalon 3.
- **Retard** : l'inclinaison dessinée suit la réaction avec environ 50 ms de retard.
- **Vol** : les jambes suivent la mécanique, tendues dans les longs vols (voir plus haut).
- **Disciplines** : les quatre sont auditées depuis le 22 décembre 2026 (voir plus haut).
- **Mesure de la rotation de hanche** : en flexion profonde (compression à z 190), elle est
  sensible à l'orientation du plan du genou, que l'IK impose par le ski. Elle atteint 40,6°
  pour une limite de 42°.

## Reproduire

- Banc : `DIAG=1 RUNS="SG:" OUT=posture.md npx vitest run tests/diag-posture.test.ts`. `TRACE`
  et `ZWIN=z0:z1` écrivent les valeurs image par image.
- Audit : `npx playwright test tests/browser/athlete-biomechanics.spec.ts`.
- Captures : `BASE_URL=http://127.0.0.1:5173 node scripts/capture-jalon4.mjs docs/jalon4`, avec
  un serveur de développement lancé.

## Fichiers

- `src/game/athlete/posture.ts` (nouveau) : posture issue des forces.
- `src/game/athlete/dynamics.ts` : appel de `updatePose` en fin de pas, état dans `Mechanics.pose`
  (remis à zéro dans une chute).
- `src/game/athlete/anatomy.ts` : `AthleteSample.pose` et son interpolation.
- `src/render/athlete.ts` : bassin, colonne, cou, tête et bras dessinés depuis `pose`, bras dans
  le repère du tronc, contrainte avant-bras-cuisse, méthode `audit`.
- `src/render/athlete-audit.ts` (nouveau) : mesures anatomiques et distances.
- `src/main.ts` : `__ski.auditDescent` (développement seulement).
- `tests/posture-forces.test.ts`, `tests/browser/athlete-biomechanics.spec.ts`,
  `tests/diag-posture.test.ts` (nouveaux).
- `scripts/capture-jalon4.mjs`, `docs/jalon4/` (captures et mesures).
