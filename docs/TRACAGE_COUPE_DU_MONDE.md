# Traçage Coupe du monde et marquage bleu (revue de la PR 97)

> **Depuis le 27 décembre 2026**, les quatre parcours sont retracés avec des portes plus décalées, comme sur les courses mesurées. Le traceur écarte les
> portes dans le raide du slalom, évite les cassures en descente, adoucit les virages plus serrés que ce que les skis tiennent (la
> pente qui tire hors du virage est comptée) et tourne chaque porte face au coureur. Les portes sont des données
> (`src/game/race-sets/`). Relancé sur le relief d'aujourd'hui, le traceur redonne à l'identique le slalom, le géant et le super-G ; pour
> la descente, sa recherche prend un autre chemin et échoue : la table installée fait foi. Voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

Ce document décrit la reprise de la PR 97 (`claude/cartes-mesurees`) demandée en revue par
Raphaël. Il doit suffire à une autre session pour reprendre sans contexte.

## Demande

1. **Marquage bleu.**
   - SG et DH : le reconstruire depuis les piquets définitifs et le couloir, pas depuis une
     spline indépendante. Les lignes vont au pied des piquets de virage, à plat sur la neige,
     et délimitent le passage sans dessiner une fausse trajectoire.
   - Ajouter des lignes transversales aux cassures de pente et aux sauts.
   - SL et GS : suivre les courses de référence, sans recopier les deux lignes de vitesse.
   - Ni flottement ni scintillement (z-fighting).
   - Une seule source de géométrie pour le rendu, les collisions, le juge et la teinture.
2. **Tracer comme un traceur de Coupe du monde.**
   - Appliquer le règlement ICR FIS de novembre 2026.
   - Partir de la pente, du dévers et de la vitesse.
   - Ne pas orienter toutes les portes vers l'arrivée, ne pas espacer les portes de façon
     uniforme.
   - Ne pas déformer le tracé pour cacher les limites de la physique : les identifier à
     part.
3. **Preuves.**
   - Export CSV/JSON par porte.
   - Tests indépendants du générateur, sur les coordonnées réellement dessinées et jugées.
   - Captures avant/après, tests réellement lancés, limites restantes.

## Sources

- **FIS ICR, édition du 17 novembre 2026** :
  [icr-17-11-2026.pdf](https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf).
  Articles utilisés :

  | Article | Règle |
  |---|---|
  | 614.1.2.2 | les emplacements des piquets « peuvent être marqués » |
  | 614.1.2.4 | DH/SG : teinture à l'intérieur et à l'extérieur de la ligne de course, avant et après les portes, de porte à porte, et à l'horizontale à l'approche des changements de terrain et des sauts |
  | 701.3.3 | DH : portes d'au moins 8 m |
  | 703.1 | DH : choix du tracé selon le terrain |
  | 801.2.3 | SL : portes de 4 à 6 m ; 6 à 13 m entre piquets de virage ; combinaisons à 0,75–1 m ; porte retardée à 13–18 m |
  | 801.2.4 | SL : changements de direction égaux à 30–35 % du dénivelé, ± 3 |
  | 803.2 | SL : au moins 3 épingles (2 portes), 1 à 3 verticales (3 à 4 portes), 1 à 3 retards |
  | 804.2, 804.3 | SL à piquet unique : pas de piquet extérieur, sauf aux première et dernière portes, aux portes retardées et aux combinaisons (épingle, verticale) ; le coureur passe le piquet de virage du bon côté, pieds et spatules |
  | 904.1 | GS à porte unique : permis seulement en courses de niveau FIS, donc pas en Coupe du monde |
  | 901.2.3, 901.2.4 | GS : portes de 4 à 8 m, au moins 10 m entre piquets de virage ; changements de direction égaux à 11–15 % du dénivelé |
  | 903 | GS : virages longs, moyens et courts |
  | 1001.3.3, 1001.3.4 | SG : portes ouvertes de 6 à 8 m, verticales de 8 à 12 m ; au moins 25 m entre piquets de virage ; au moins 6 % de changements de direction (JO) |
  | 1003.1.1 | SG : porte retardée à au moins 15 m |
  | 1003.1.2 | SG : virages variés |

- **Rayons mesurés en slalom de Coupe du monde.** Reid et al. 2020 (résumé seulement) :
  rayon minimal 3,96 ± 0,23 m pour 10 m d'écart entre portes, 4,94 m pour 13 m.
- **Charges en virage.** Environ 3 g en slalom : Komissarov 2019, d'après LeMaster.
  Modèle de virage coupé : Howe, *The New Skiing Mechanics* ; Jentschura et Fahrbach.
- **Courses de référence.**
  - SL Schladming, 28 janvier 2026 : 1:53.80 sur deux manches.
  - GS Adelboden, 10 janvier 2026 : 2:31.23 sur deux manches.
  - SG Cortina, 12 février 2026 (FIS codex 5183) : 2105 m en 1:23.41.
  - DH Wengen, 17 janvier 2026 : section du jeu estimée à 80 s.
- **Positions exactes des portes en 2026 : inconnues.** Elles ne sont pas publiques. Les
  portes sont placées par la méthode ci-dessous, sur le terrain mesuré réel, qui est conservé.

## Ce qui a changé et pourquoi

### 1. Traceur de Coupe du monde (`src/game/course-setter.ts`)

Il remplace `buildGateSet`, qui répartissait les portes à temps égal autour d'une ligne
lissée. Les paramètres par discipline sont dans `src/game/measured-gate-sets.ts`.

1. **Ligne de glisse.** Elle suit la piste mesurée et reste à l'intérieur des filets.
2. **Lecture du terrain.** Le traceur relève la pente, les cassures (bosses, sauts,
   compressions), le dévers, les courbes de la piste et la vitesse attendue.
3. **Rythme par sections.** Chaque section est en virages courts, moyens ou longs, jamais
   deux fois la même classe d'affilée (ICR 803.4.1).
   - Plus serré dans les pentes raides et avant une bosse, pour contrôler la vitesse.
   - Plus ouvert sur le plat et après une réception.
4. **Combinaisons.**
   - SL : 3 épingles, 2 verticales (de 4 et 3 portes) et 1 porte retardée.
   - GS et SG : 1 porte retardée chacun.
   - SG et DH : portes de glisse sans changement de direction.
5. **Placement.** Le traceur pose d'abord le piquet de virage, en alternance autour d'une
   ligne qui traverse lentement la piste et remonte sur un dévers. Le piquet extérieur vient
   ensuite, une largeur de porte plus loin.
   - Une porte retardée ou de glisse ne change pas le côté du virage.
   - **SL à piquet unique (ICR 804), demandé à la revue de PR 97.** Une fois les portes
     placées, `markSinglePole` (`course-setter.ts`) retire le piquet extérieur de toutes les
     portes, sauf la première, la dernière, la porte retardée et les portes des épingles et
     des verticales (ICR 804.2). La porte garde sa place et sa largeur (la distance où se
     tiendrait le piquet extérieur) : la ligne de course et les distances entre piquets de
     virage ne changent pas. Sur le tracé de Schladming : 48 portes à piquet unique,
     16 portes complètes (1, 64, la porte retardée 33 et les 13 portes de combinaison).
   - GS : portes complètes partout. Le GS à porte unique (ICR 904) n'est permis qu'en
     courses de niveau FIS (904.1), pas en Coupe du monde.
6. **Orientation locale.**
   - SL : les portes ouvertes sont horizontales (en travers de la ligne de pente locale) et
     les verticales suivent la ligne de pente.
   - Vitesse : la porte fait face au coureur, entre son approche et la ligne de pente. Les
     portes ne sont pas orientées vers l'arrivée : l'écart avec la ligne de pente va
     jusqu'à 41° en SG.
7. **Passes de réparation.** Elles restent dans les distances FIS.
   - Tous les piquets restent dans les filets.
   - Un rayon de ligne trop serré pour la vitesse de course (charge `aMaxG`) rapproche la
     porte de ses voisines. Depuis le 21 décembre 2026, cette charge
     vaut 1,2 à 1,4 g, soit 70 à 80 % de ce que tiennent les skis simulés, moins la pente
     latérale (`deversLoad`) et la raideur (`pitchLoad`). Voir [JALON1_PORTES.md](JALON1_PORTES.md).
   - En SG et DH, aucun piquet d'une porte n'est à moins de 25 m (30 m en DH) d'un piquet
     de la suivante, retard compris. L'ICR 1003.1.1 permet 15 m pour un retard ; le projet
     garde 25 m.
   - En SG et DH, chaque porte avance d'au moins 8 m sur l'axe de la piste, même sur une
     traversée.
   - La ligne de course reste à au moins 2,5 m des filets (nouveau, voir le point 3).

Les écarts latéraux sont bornés par les charges réelles de Coupe du monde, pas par ce que
tient le skieur simulé.

### 2. Ligne de course en bi-arcs (`racing-line.ts`, `race-spline.ts`)

- La ligne passe à 2 m des piquets de virage en vitesse et à 0,9 m en slalom.
- Elle est construite en bi-arcs, avec des tangentes données par la corde, ou imposées aux
  verticales.
- Dans une verticale, la ligne coupe chaque porte avec un écart de 0,6 m. Une sortie est
  ajoutée 0,45 m sous le dernier piquet.
- La porte retardée est placée sur l'écart qui minimise la courbure locale.
- Le pilote de test (`race-line-driver.ts`) suit cette ligne. Il dispose des quatre
  commandes d'un joueur, sans téléportation ni assistance.

#### Robustesse du pilote

La CI navigateur a montré que le 43/43 du SG en test unitaire était un cas isolé. Dans le
jeu, avec les mêmes règles mais des arrondis différents, le pilote de référence manquait la
porte 28 de 14 m.

- **Mesure** (`node scripts/sg-robustness.mjs`, environ 70 s). Le départ est décalé
  latéralement (20 valeurs, de 0 à ±20 cm), et le SG est couru avec les trois styles du test
  navigateur, dans la même boucle à 120 Hz que le jeu.
  - Ancien tracé (`2f247ed`) et ancien pilote : 43/43 à chaque fois.
  - Nouveau tracé, pilote de `ed13914` : **5 descentes propres sur 30** (10 décalages). Un
    décalage de 10⁻⁹ m suffisait à faire manquer une porte.
- **Cause.** Le pilote basculait de plein braquage à gauche à plein braquage à droite tous
  les 5 m environ. Les carres mettent quelques dixièmes de seconde à changer de côté, et le
  pilote corrigeait l'écart du moment au lieu de l'écart à venir. Il s'écartait jusqu'à
  2,7 m de la ligne, alors que la ligne passe à 2 m du piquet de virage : au moindre écart,
  il touchait la banderole de la porte 3 à 92 km/h.
- **Correction (pilote seulement ; physique et tracé inchangés).**
  - Le pilote corrige l'écart qu'il aura dans 0,35 s à son cap actuel
    (`LATERAL_PREVIEW_S`).
  - La constante de temps de la correction de cap passe de 0,45 à 0,75 s par m/s
    (`HEADING_TIME`).
  - Le garde-fou de porte de l'ancien pilote (`guardGateSteer`) est rétabli. Il ne fait que
    ramener le braquage quand la trajectoire sortirait de l'ouverture de la porte.
- **Résultat : 56 descentes propres sur 60** (20 décalages × 3 styles) ; référence en
  102,2–102,9 s.
  - Restent : 1 porte manquée en 29 ou 30 (référence, prudent), et 2 fautes au départ
    (portes 4–5) pour le style rapide.
  - Planifier plus lentement (`TURN_MARGIN` 0,64 ou 0,68) donne 50/60 : plus de chutes à la
    réception de la compression des portes 27–28. Cette chute dépend du critère de chute à
    la réception, pas de la vitesse seule (limite de la physique, jalons 3 et 5).
- **Autres disciplines, même pilote :** SL 39 → 43/64 portes à 7 m/s, 35 → 41/64 à 8 m/s ;
  DH 5 → 26/27 ; GS inchangé (3/53).

**Mesure à jour (`e4caa5e`, `scripts/sg-robustness.mjs`) : 57 descentes propres sur 60.**

| Style | Propres | Temps | Faute |
|---|---|---|---|
| référence | 19/20 | 101,5–102,9 s | décalage 7 cm : porte 28 manquée |
| prudent | 19/20 | 102,4–103,8 s | décalage 3 mm : chute à la réception, z 963 (après la porte 27) |
| rapide | 19/20 | 101,2–102,3 s | décalage −1 cm : porte 4 manquée |

En CI, le style de référence a manqué les portes 28 et 30 (79 et 71 km/h), alors qu'il les
passe en local. Le test navigateur avance la physique pas à pas dans la page (`api.step`) :
l'écart ne vient pas de la cadence d'images, mais d'arrondis différents entre les deux
Chromium. Une course aussi chaotique les amplifie.

**Cause de la porte 28 (trace d'une descente ratée).** Comparaison, après la porte 27,
d'une descente propre et d'une descente ratée (décalage 7 cm) :

- Dans les deux cas, le pilote braque à fond vers la porte 28.
- Dans la descente propre, le dérapage reste vers 0,4–0,6 et le skieur se déplace de 4 m
  vers la porte en 12 m.
- Dans la descente ratée, les skis dérapent à 0,93–0,99 (glissement latéral de 3 m/s,
  `s.skid = slip/3`). Les skis ne tiennent plus et la trajectoire ne tourne pas : le
  skieur dérive même de 1,3 m dans l'autre sens pendant 20 m, à 80–85 km/h. Il croise la
  porte 28 à 5,3 m à l’intérieur du piquet de virage (5,8 m en CI).

**Correction essayée puis abandonnée : relâcher la carre quand les skis dérapent.** Un
coureur le ferait. Le pilote réduit le braquage d'un facteur `1/(1 + gain × (slip − seuil))`.

| Seuil (m/s) | Gain | Minimum | Propres /60 |
|---|---|---|---|
| (aucun) | – | – | **57** |
| 1,5 | 1 | 0,3 | 49 |
| 2 | 0,7 | 0,35 | 49 |
| 1 | 0,5 | 0,4 | 42 |
| 3 | 1 | 0,3 | 46 |
| 2,5 | 0,5 | 0,5 | 50 |
| 3,5 | 2 | 0,3 | 45 |

Le skieur garde plus de vitesse et chute à la réception : rampe de départ (z 65), bosses de
z 846 et z 950, fin de piste (z 1655). Les fautes changent de place sans disparaître.

Deux limites de la physique actuelle en sont la cause :

- Des skis qui dérapent à saturation ne donnent presque plus de force latérale.
- Le critère de chute à la réception (`physics.ts`, `skid > 0,70`) compte un dérapage que
  le freinage gonfle de 0,46 (`dynamics.ts`).

Les deux relèvent du jalon 3 (PR 98). Le pilote reste celui de `e4caa5e`, et le test
navigateur n'est pas assoupli : s'il échoue en CI, il signale cette limite.

### 3. Une seule géométrie de filets (`src/game/corridor-geometry.ts`, nouveau)

Deux défauts trouvés pendant l'audit :

- **Les filets dessinés ne suivaient pas le couloir mesuré.** Sur les pistes mesurées,
  `world.ts` les posait à ±36 m en x de l'axe. La physique et le traceur, eux, les mettaient
  à la demi-largeur mesurée (16 à 36 m selon la forêt et les parois), perpendiculairement à
  l'axe.
- **La distance perpendiculaire était fausse aux angles vifs de l'axe OSM.** Elle était
  calculée par `|x − centre(z)| / hypot(1, dx/dz)`. À Cortina, l'axe fait un coude de 91° à
  la station 312 : le filet de droite rentrait de 15 m dans la piste sur un mètre. Cette
  encoche invisible passait à 1 m de la ligne de course.

Correction : la distance au filet est désormais la vraie distance au polyligne de l'axe,
moins la demi-largeur lue à la station du point le plus proche.

> Depuis le 28 décembre 2026, seul le traceur garde ce calcul : il sautait là où la piste tourne plus
> serré qu'elle n'est large. Les autres usages lisent la distance au bord d'une union de disques,
> `pisteNet`, sans marche. Les filets sont dessinés le long d'eux-mêmes par `src/render/nets/view.ts`.
> [FILETS.md](FILETS.md)

Elle était utilisée par :

| Usage | Fichier |
|---|---|
| Traceur | `course-setter.ts` |
| Impacts contre le filet | `physics.ts` (normale = gradient de la distance) |
| Filets dessinés | `world.ts`, via `courseNetX` |
| Teinture bleue, couleur du terrain, arbres, neige des bords | via `courseEdgeDistance` |

- Les parcours non mesurés (Super-G schématique) gardent leurs filets à `width / 2` en x,
  comme avant.
- La recherche est élaguée par blocs : 0,4 à 0,6 µs par appel.
- Effet sur le SG : la ligne coupait le virage de la piste entre les portes 21 et 22, à
  0,25 m du filet. Le traceur a maintenant une passe qui écarte les deux portes du filet ;
  la ligne reste à au moins 2,5 m (8,7 m sur le tracé final).
- La descente DH pilotée s'arrête contre le filet à z ≈ 272 m après avoir manqué le virage
  de la porte 6 à 44 km/h. Le filet y est droit (demi-largeur 16 m, normale régulière) :
  c'est la sortie de virage qui est en cause, pas la géométrie.

### 4. Marquage bleu (`src/render/fis-blue-dye.ts`)

| Discipline | Ce qui est peint |
|---|---|
| Toutes | Le trou de chaque piquet intérieur debout (ICR 614.1.2.2) : deux par porte, un seul (le piquet de virage) sur une porte de SL à piquet unique |
| Toutes | La ligne d'arrivée, d'une cellule de chronométrage à l'autre (ICR 615.2 : « The finish line between the timing cells must be clearly marked horizontally with colouring substance »), avec le même maillage et le même pigment que les autres lignes (`finishDye`) |
| SL, GS | Rien d'autre : pas de lignes de vitesse |
| SG, DH | Ligne intérieure, liaison, transversales (ICR 614.1.2.4, détail ci-dessous) |

- **Ligne intérieure.** Pour chaque porte de virage, une ligne parallèle à la ligne de course
  passe exactement au pied du piquet de virage, à moins de 5 mm.
  - Elle commence avant la porte : 30 % de l'écart précédent, entre 8 et 20 m.
  - Elle se prolonge après : 20 % de l'écart suivant, entre 4 et 12 m.
  - Elle ne traverse jamais la ligne de course.
- **Liaison de porte à porte.** Elle relie deux piquets de virage autour d'une porte de
  glisse, quand ils sont du même côté de la ligne.
- **Transversales.**
  - Elles sont posées aux cassures de pente : angle de descente sur les 12 m suivants
    comparé aux 12 m précédents.
  - Une bosse ou un saut (≥ 0,10 rad plus raide après) reçoit deux lignes, à −2 et −14 m.
  - Une compression (≥ 0,15 rad plus plate) en reçoit une, à −4 m.
  - Les lignes vont d'un filet à l'autre, à 1,5 m des filets.
- **Maillage.**
  - Chaque triangle est découpé le long des arêtes du terrain physique : les mêmes
    diagonales que les morceaux de rendu et la physique, via `VenetoTerrain.creaseFields`.
  - La peinture est donc exactement 8 mm au-dessus de la neige : ni flottement ni trou.
  - Un biais de profondeur évite le scintillement.

Nombre de traits : SG 86 marques de piquet, 39 lignes intérieures, 3 liaisons, 11
transversales ; DH 54, 23, 3 et 14 ; GS 106 marques ; SL 80 (48 portes à piquet unique,
16 portes complètes ; 128 avant le passage en piquet unique).

### 5. Audit et export par porte

- **Audit : `src/game/course-audit.ts`.** `auditCourse(course)` relève pour chaque porte :
  - les piquets dessinés, la largeur, le côté du virage ;
  - la distance entre piquets de virage, en 3D et en plan, et le piquet le plus proche ;
  - la pente, le dévers, l'orientation par rapport à la ligne de pente ;
  - la marge au filet ;
  - le rayon de la ligne, la distance ligne–piquet, la vitesse tenable à 3 g ;
  - la teinture.
- **Export : `scripts/export-gate-tables.mjs`.** Il écrit les fichiers `docs/traces/*.csv`
  et `*.json`, en colonnes françaises, avec la règle FIS appliquée et les écarts. Dernier
  export : 0 écart sur les quatre tracés.

## Résultats (dernier export)

| | SL Schladming | GS Adelboden | SG Cortina | DH Wengen |
|---|---|---|---|---|
| Portes | 64 (13 dans des combinaisons, 1 retardée) | 53 (1 retardée) | 43 (3 glisse ou retard) | 27 (3 glisse) |
| Largeurs | 4,2–5,2 m (16 portes complètes ; 48 à piquet unique) | 5,8–6,7 m | 6,7–7,3 m | 9,5–10,6 m |
| Écart entre piquets de virage | 6–15,5 m (combinaisons 0,75–1 m) | 16,6–33 m | 27,6–74 m (retard 27,6 m) | 36,6–131 m |
| Irrégularité des écarts (cv) | 0,24 | 0,19 | 0,25 | 0,32 |
| Rayon de ligne minimal / médian | 4,3 / 5,8 m | 14,3 / 15,5 m | 26,9 / 48 m | 32 / 182 m |
| Orientation par rapport à la ligne de pente | −102° à +95° (verticales comprises) | −59° à +26° | −41° à +41° | −75° à +77° |
| Marge minimale au filet (piquets) | 12,1 m (7,5 m avec les anciens piquets extérieurs) | 4,0 m | 5,0 m | 6,0 m |
| Distance ligne–filet minimale | 11,6 m | 6,9 m | 8,7 m | 4,0 m |

- **SL.** Les combinaisons sont 3 épingles, 2 verticales (4 et 3 portes) et 1 retard.
  Tracé en piquet unique (ICR 804) : la colonne `piquet_unique` de l'export le dit porte par
  porte ; pour ces portes, la largeur et le piquet extérieur sont vides.
- **SG.** La porte retardée 22 est sur la traversée de la station 700, à 27,6 m de la
  précédente ; le rayon de la ligne y est de 33 m.

## Tests

### Lancés pour cette reprise

- **Unitaires** (`npx vitest run --exclude 'tests/browser/**' --exclude 'diag/**'`) :
  **331/337** avec la ligne d'arrivée en teinture (4 tests ajoutés) ; 327/333 après le
  passage du SL en piquet unique (321/327 avant l'ajout de ses 6 tests ;
  320/327 en CI sur `ed13914`, avant la correction du pilote). Les 6 échecs sont les descentes pilotées SL, GS et DH de la section
  suivante ; le SG passe avec ses trois styles.
- **`tests/trace-fis.test.ts`** (nouveau, 37/37). C'est un audit ICR indépendant du
  traceur : les limites sont saisies depuis l'ICR et non lues dans les paramètres. Il porte
  sur les piquets dessinés (`gate-geometry.ts`), le juge (`gate-frame.ts`), la simulation des
  piquets et la ligne de course. Il vérifie :
  - les largeurs et les distances avec leurs exceptions ;
  - les changements de direction comptés sur la géométrie ;
  - les piquets dans les filets ;
  - la ligne à plus de 2 m des filets ;
  - les filets dessinés sur la frontière physique ;
  - juge, collisions et dessin aux mêmes points ;
  - l'absence de tracé droit et de rythme régulier ;
  - la cinématique (< 3 g à 85 % de la vitesse moyenne de référence) ;
  - les combinaisons de slalom.
- **`tests/single-pole-slalom.test.ts`** (nouveau, 6 tests). Il déduit de l'ICR 804.2,
  porte par porte, quelles portes gardent un piquet extérieur, puis vérifie sur ce que le
  jeu dessine (`gatePoles`), simule (`PoleSimulation`), juge (`gateCrossing`) et peint
  (`courseDye`) :
  - un seul piquet, celui de virage, sur les autres portes ;
  - rien de simulé ni de peint là où se tiendrait le piquet extérieur ;
  - juge : passer du côté intérieur du piquet de virage est une faute ; passer très au large
    est valable sans piquet extérieur et une faute avec (ICR 804.3) ;
  - GS, SG et DH gardent des portes complètes (ICR 904.1).
- **`tests/fis-blue-dye.test.ts`** (réécrit) :
  - la ligne passe par le piquet de virage, à moins de 5 mm ;
  - aucune teinture à moins de 1,2 m de la ligne de course ;
  - les transversales vont d'un filet à l'autre ;
  - SL et GS n'ont que des marques de piquet ;
  - le maillage est à 8 mm ± 0,5 mm sur les quatre tracés ;
  - une bosse analytique est détectée ;
  - le résultat est déterministe.
- **Playwright** : résultats dans la description de la PR.

### Tests modifiés, et pourquoi

| Test | Ancienne exigence | Nouvelle exigence | Raison |
|---|---|---|---|
| `tests/fis-blue-dye.test.ts` | deux voies longitudinales à 5 m de l'axe | pied des piquets, transversales, maillage | la revue demande de remplacer ce dessin |
| `tests/fis-blue-dye.test.ts`, marquage SL/GS | deux trous par porte | deux trous par porte, un seul sur une porte de SL à piquet unique (ICR 804.2) | le propriétaire a demandé le SL à piquet unique ; le nombre attendu est recalculé depuis la règle 804.2, pas depuis le traceur |
| `tests/measured-courses.test.ts`, géométrie SL | 6–13 m pour toutes les paires | 6–13 m hors combinaisons et retard | ICR 801.2.3 ; les combinaisons (0,75–1 m) sont vérifiées dans `trace-fis` |
| `tests/measured-courses.test.ts`, retard SL | — | 13–18 m | ajouté, ICR 801.2.3 |
| `tests/veneto-terrain.test.ts`, SG schématique | parité, ligne de glisse, portes à temps égal | première porte sans virage, largeurs, ordre, ≥ 25 m (15 m en retard), alternance des piquets de virage, irrégularité, écart max | l'ancien test décrivait l'ancien générateur ; les nouveaux contrôles sont ceux de l'ICR |

Aucun test n'a été désactivé ni marqué « échec attendu ».

## Limites de la physique (à corriger au jalon 3, sans toucher au tracé)

Les 6 tests unitaires en échec sont des descentes pilotées (SL, GS, DH). Le pilote tourne au maximum de
ce que la physique donne ; c'est la capacité de virage du skieur simulé qui manque.

Accélération latérale à fond de braquage, mesurée à vitesse constante (table
`FULL_STEER_ACCEL` du pilote) :

| Vitesse | 6 m/s | 8 m/s | 11 m/s | 20 m/s | 26 m/s |
|---|---|---|---|---|---|
| Accélération | 3,3 m/s² | 4,5 m/s² | 10 m/s² | 12 m/s² | 9 m/s² |

En Coupe du monde, ces virages se font à 2 à 3 g.

| Test | Où il échoue | Demandé par le tracé | Ce que donne la physique |
|---|---|---|---|
| SL plafonné à 7 m/s | 43/64 ; les épingles et les portes serrées sont manquées de 0,1 à 0,5 m côté piquet | R 4,3–5,8 m (Reid 2020 : 4–5 m) | R min ≈ 12 m à 7 m/s (≈ 0,4 g) |
| SL plafonné à 8 m/s | 41/64 | idem | idem |
| GS libre et plafonné à 18 m/s | 3/53 ; porte 4 manquée à 66 km/h, puis chute sur banderole | R 14,4 m à 66 km/h, soit 2,3 g | ≈ 1,1–1,2 g, R min ≈ 30 m |
| DH plafonné à 20 et 22 m/s | 26/27 ; le virage de la porte 5 n'est pas tenu, le skieur s'arrête contre le filet, repart et manque la porte 6 | R 32 m à la porte 5 | ≈ 1 g |
| SG, trois styles | **passe** : référence 43/43 en 102,5 s, prudent et rapide 43/43 | — | sur 60 départs décalés, 3 fautes : porte 28, réception après la porte 27, porte 4 du style rapide (voir « Robustesse du pilote ») |

La compression des portes 27–28 du SG reste le point faible : une réception en dérapage
y déclenche le critère de chute (limite déjà notée en DH, jalons 3 et 5).

Le temps de référence SG (102,5 s contre 83,4 s en réel) vient de la limite de virage : le
pilote ralentit avant chaque virage que la physique ne tiendrait pas plus vite.

Le test navigateur `veneto-lidar.spec.ts` fait courir les mêmes trois styles dans le jeu :
résultat dans la description de la PR.

## Suppressions (signalées)

- **`buildGateSet` et `GateSetSpec`** (ancien générateur à temps égal, dans
  `cortina-superg-set.ts`) : remplacés par `setCourse` (`course-setter.ts`).
  - `glideLine`, `glideSpeed` et `halfWidthAt` passent sans changement dans `setter-line.ts`.
  - `turningPole` passe dans `gate-geometry.ts`.
- **`speedCourseDye`** (ancien marquage : voies latérales issues d'une spline) : remplacé par
  `courseDye`.
- **Formule de distance aux filets** dans `course.ts` : remplacée par `corridor-geometry.ts`
  pour les parcours mesurés.
- **Damier d'arrivée** (« Finish checker », `world.ts`) : 20 boîtes plates, sombres une sur
  deux, posées à la hauteur de la neige en leur centre. Sur le dévers de l'arrivée, elles
  s'enfonçaient d'un côté et flottaient de l'autre : des trapèzes sombres en dents de scie,
  visibles dans la vidéo du SG. L'ICR 615.2 demande une ligne de teinture, pas un damier.
  Supprimé. La ligne d'arrivée vient maintenant de `finishDye`, dans le maillage du
  marquage bleu (8 mm au-dessus des triangles du terrain physique). L'ancienne bande
  plate posée à 4,5 cm reste seulement pour un parcours sans ce maillage (parcours
  schématiques GS, SL ou DH, hors terrain mesuré).
  - Avant / après : `docs/tracage/arrivee/`.
  - Test : `tests/fis-blue-dye.test.ts`, « the finish line is dye on the snow from one
    timing cell to the other », dans les quatre disciplines.

## Reprendre

- **Commandes.**
  - Régénérer l'export : `node scripts/export-gate-tables.mjs`.
  - Audit : `npx vitest run tests/trace-fis.test.ts tests/fis-blue-dye.test.ts`.
  - Descentes pilotées : `npx vitest run tests/measured-courses.test.ts tests/cortina-measured-course.test.ts`.
- **Jalon 3.** Augmenter la capacité de virage : forces par ski, prise de carre, ski coupé
  à 2–3 g. Les descentes pilotées serviront alors de test d'acceptation, sans changer le
  tracé.
