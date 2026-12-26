# Jalon 2 — Piste de Cortina (Super-G sur le relief mesuré)

> **23 décembre 2026 :** les portes et la perte de vitesse en virage ont été refaites. Les nombres de portes et les
> temps ci-dessous décrivent l'ancien tracé. Voir [VIRAGES_SANS_FREIN.md](VIRAGES_SANS_FREIN.md).

Branche `claude/jalon2-cortina`, empilée sur le jalon 1 (PR 95). Ce document
permet à une autre session de reprendre sans contexte.

## Demande

« Refaire les cartes : vraiment réalistes et belles, avec du rapport entre le
tracé, le départ et le terrain. » Critères de CLAUDE.md pour ce jalon :
terrain issu du LiDAR Veneto 5 m, terrain physique = terrain graphique, tracé
de Super-G conforme FIS, lignes bleues réalistes, portes franchissables à
vitesse de course (vérifié par test). Priorité : Super-G de Cortina ; SL, GS
et DH suivront sur la même méthode.

## Sources et licences

| Donnée | Source | Licence |
|---|---|---|
| Relief de la piste, 5 m | DTM LiDAR Regione del Veneto, dalles 144-146 et 174-176 (idt2.regione.veneto.it) | IODL 2.0 |
| Axe de piste | OpenStreetMap, chemins 99343082 et 243086802 | ODbL 1.0 |
| Relief régional, 36 × 36 km à 50 m | AWS Terrain Tiles (Terrarium, z12) : EU-DEM, SRTM | CC BY (attribution Copernicus EU-DEM) |
| Forêt, prairie, roche, bâti, 10 m | ESA WorldCover 2021 v200, tuile N45E012 | CC BY 4.0 |
| Course de référence | Super-G féminin olympique, Cortina, 12 février 2026, codex FIS 5183 : 43 portes dont 39 changements de direction, 2105 m, 2195 → 1560 m, vainqueure 1:23.41 (https://medias1.fis-ski.com/pdf/2026/AL/5183/2026AL5183SLR0.pdf) | — |
| Règles de traçage | FIS ICR, Super-G : portes ouvertes de 6 à 8 m, au moins 25 m entre les piquets de virage de deux portes successives. Le PDF de l'ICR (assets.fis-ski.com) n'est pas accessible depuis l'environnement de travail : règles reprises de sources secondaires (article Wikipédia « Super-G ») | — |
| Portillon de départ | FIS Timing Booklet v2.65, §15.2 (déjà cité dans `src/game/start-gate.ts`) | — |

Les attributions sont dans `public/terrain/NOTICE.txt`. Les empreintes des
sources et des sorties sont dans `data/terrain/cortina-context/`.

## Ce qui a changé et pourquoi

### 1. Relief des Dolomites mesuré autour de la piste

- `tools/terrain/export-cortina-context.py` assemble une grille de 720 × 720
  nœuds à 50 m (36 km). Elle est alignée sur un nœud LiDAR sur dix : les nœuds
  du rectangle LiDAR rendu valent exactement l'altitude LiDAR, et une bande de
  600 m autour est fondue vers le bord LiDAR. Résultat : 685,8 à 3242,3 m.
  Sorties : `public/terrain/cortina-context.{bin,json}` et
  `cortina-landcover.u8` (WorldCover rééchantillonné).
- `src/render/cortina-relief.ts` maille ce relief par blocs à niveau de
  détail : pas de 50 m près du LiDAR, puis 100, 200 et 400 m. Les cellules
  couvertes par le LiDAR sont sautées et des jupes ferment les bords.
  Couleurs : `reliefAlbedo`, partagée avec le terrain LiDAR hors piste, donne
  de la roche sur les parois raides au-dessus de 2050-2400 m, de l'épicéa là
  où WorldCover indique de la forêt, et de la neige ailleurs. La lumière vient
  d'une recherche d'horizon sur le relief mesuré.
- `src/render/far-relief.ts` : une seconde caméra (couche « Cortina far
  relief », plans 150 à 50 000 m) dessine le relief lointain et le ciel avant
  la caméra principale. Cela évite le z-fighting sur 36 km sans toucher la
  précision de la piste. C'est valable parce que, depuis toute caméra située
  dans le rectangle LiDAR, le terrain LiDAR est toujours plus proche que le
  relief régional. Une vue aérienne hors du rectangle montre des défauts.
- Brouillard exponentiel (densité 2,6e-5) par temps clair mesuré.

### 2. Forêt

`src/render/conifer-cards.ts` : des conifères en cartes croisées (3 plans à
60°), peints procéduralement dans un atlas (épicéa, épicéa enneigé, pin,
mélèze), avec test alpha et alpha-to-coverage. Ils sont placés là où
WorldCover indique des arbres, jamais sur la piste, sur les pentes > 0,95 ni
dans les aires de départ et d'arrivée, et regroupés par tuiles de 150 m.

### 3. Couloir de course : forêt **et parois rocheuses**

`measuredCorridor` (`src/game/cortina-surroundings.ts`) place les filets à
5 m en deçà de la lisière mesurée, entre 16 et 36 m de l'axe. Nouveau : au pied
d'une paroi (relief qui monte à plus de 45° en s'éloignant de la piste), le
filet s'arrête 2 m avant la paroi, jusqu'à 6 m de l'axe au minimum. Avant ce
changement, le long du Schuss, la ligne bleue et les filets montaient sur la
falaise (pente latérale mesurée de 350 à 600 %) et la paroi était peinte comme
de la piste damée. La ligne de glisse reste à 12 m des filets ; sur une piste
de moins de 24 m de large, elle passe au milieu.

**Rendu de la paroi** (`src/render/world.ts`, branche Veneto). La roche texturée
commence dès 2 m derrière les filets sur les vraies parois (pente > 51°), qui
ne sont jamais damées. Le matériau roche n'est posé que sur les triangles nus
à leurs trois sommets. Avec deux sommets sur trois, le matériau restait beige
même au sommet enneigé, ce qui dessinait des dents de scie le long du pied de
falaise ; diagnostic fait en coloriant chaque matériau. Les triangles
partiellement nus gardent le matériau neige, avec des sommets teintés couleur
pierre (`stoneShade`). Le passage de la roche à la neige est donc un dégradé.
Une stratification horizontale (bancs de 2 à 4 m) module la teinte sur le
LiDAR natif.

### 4. Tracé de 43 portes (`src/game/cortina-superg-set.ts`)

La méthode du traceur est décrite en tête du fichier. Les portes sont espacées
à **temps égal** (environ 2 s comme en 2026), et le temps est désormais
compté sur la vitesse **en plan**. Avec la vitesse 3D, deux piquets de
virage se retrouvaient à 23,9 m en plan dans une pente raide, sous le minimum
FIS de 25 m. Ils sont maintenant à 26,5 m au plus près. Amplitude limitée par
une accélération au sommet de 1,1 g ; Schuss presque droit ; 4 portes sans
changement de direction, soit 39 changements de direction.

**Écart entre piquets.** La règle FIS porte sur les piquets de virage. Une
porte tournée pour suivre une courbe de la piste peut cependant rapprocher le
piquet extérieur de la porte précédente : portes 8 et 9, 24,85 m, alors que
leurs piquets de virage étaient à 26,51 m. Le traceur garde désormais 25 m
entre **toutes** les paires de piquets de deux portes successives ; il descend
la porte fautive le long de la ligne de glisse (ici de 0,6 m).

### 5. Départ orienté vers la piste (`src/game/start-gate.ts`)

**Cause du problème « le départ n'a pas de rapport avec le tracé ».** Le
repère du jeu a son axe z sur la corde départ-arrivée. La piste mesurée (OSM,
premier segment droit de 22 m) quitte le départ à **−41,6°** de cette corde
(+41,6° depuis le 26 décembre 2026 : [les pistes sont à l'endroit](ENDROIT.md)).
L'ancienne cabane regardait droit vers +z, c'est-à-dire vers la paroi du
Schuss, à 30 m. Le skieur devait virer de 42° à basse vitesse, et après le
creusement du palier il manquait la porte 2 dans les trois styles de test.

Correctif : un **repère de départ**. `setStartHeading("SG", cap)` est appelé
par `configureVenetoCourse` avec `VenetoTerrain.startHeading`, le cap de l'axe
sur ses 20 premiers mètres. Dans ce repère sont définis :

- la cabane, son portillon et le personnel (`WorldCupStartCompound`, racine
  tournée, hauteurs échantillonnées dans le repère) ;
- la position d'attente du coureur (`startPose`), dans `main.ts` et dans les
  tests ;
- la détection du portillon (`startGateAngle`, `startGateImpulseFraction`),
  dont l'API reste inchangée et qui convertit les coordonnées ;
- les plans TV du départ et la caméra dans la cabane (`engine.ts`).

Les autres parcours gardent un cap de 0 : comportement identique.

**Palier de départ** (`START_PLATFORM`, `startDeck`) : il est taillé dans le
terrain unique (physique = rendu), dans le repère du départ, au niveau de la
neige mesurée juste après le portillon. Depuis le 23 décembre 2026, il a sa
propre grille, un point tous les 50 cm, et s'arrête 25 cm après la tige : le
coureur plonge aussitôt dans la pente. Avant, sur la grille de 5 m, il
continuait à plat 3 m plus loin. Voir [DEPART.md](DEPART.md).

### 6. Arrêt dans l'aire d'arrivée mesurée

L'aire d'arrivée du LiDAR n'est pas nivelée : 6 m à droite de l'axe (à gauche
depuis que les pistes sont [à l'endroit](ENDROIT.md)), elle tombe
de 3,5 m sur 8 m (pente latérale de 50 %). Le pilote de test passait la ligne
en piquant vers la droite et le contrôleur le ramenait vers l'axe. À basse
vitesse, il se retrouvait skis tournés vers l'amont sur ce talus et reculait de
quelques centimètres par seconde. La règle de maintien (pente ≤ 0,48) refusait
donc l'arrêt pendant 12 s ; diagnostic dans `diag/finish-stop.test.ts`, local.

- `canHoldFinishSlope` accepte en option le cap des skis. La pente dans l'axe
  des skis garde le seuil de 0,48. La pente en travers est tenue par les carres
  amont jusqu'à 0,84 (un skieur arrêté en travers d'une piste de 40°). Sans cap,
  la règle est inchangée.
- `finishRunoutControls`, sur terrain mesuré seulement : sous 4 m/s et sur une
  pente de plus de 20 %, le skieur met ses skis en travers de la ligne de
  pente, comme en fin de dérapage.

Résultat : arrêt 4,6 s après la ligne, 49 m plus loin, skis à 45° de la ligne
de pente. Depuis le 25 décembre 2026, le skieur arrive plus vite et se redresse
derrière la ligne : 87 m depuis 130 km/h ([VITESSE_REELLE.md](VITESSE_REELLE.md)).

### 7. Suppressions (signalées)

- Générateur de portes V4 (`course-v4.ts`) : remplacé par le tracé de 43
  portes. `gateSpacing` est conservé.
- Forêt procédurale et arbres en cônes empilés sur le terrain Veneto :
  remplacés par la forêt WorldCover en cartes.
- Anneaux olympiques sur les banderoles : emblème protégé, remplacé par la
  marque du jeu.

## Mesures

| Grandeur | Valeur |
|---|---|
| Descentes du pilote de test (`raceLineControls`, accélération latérale plafonnée à 0,6 g) | référence 103,82 s, prudent 105,90 s, rapide 103,48 s ; **43/43 portes** dans les trois styles |
| Vitesse maximale | 94 km/h |
| Course réelle 2026 | 1:23.41 (83,4 s). Le pilote de test reste à moins de 25 % : il ne coupe pas les trajectoires comme une coureuse |
| Piquets de virage, distance minimale en plan | 26,5 m (FIS : ≥ 25 m) ; toutes paires de piquets ≥ 25 m |
| Filets au pied d'une paroi | 11 échantillons tous les 10 m (Schuss) |
| Filets bornés par une lisière ou une paroi | 68 % des échantillons entre les limites ; 100 % dans le dégagé |
| Raccord LiDAR / relief régional | écart ≤ 0,051 m sur le bord ; marche médiane < 25 m par maille de 50 m |
| Palier de départ | couloir ≤ 2 cm, cabane ≤ 15 cm, creusement 1,44 m |
| Arrêt après l'arrivée (pilote de référence) | 4,6 s, 49 m après la ligne, sur une pente latérale de 50 % |

## Tests

- `tests/cortina-measured-course.test.ts` (5 tests, écrits dans ce jalon) :
  filets bornés par la forêt et les parois, tracé de 43 portes conforme,
  raccord des reliefs, **départ orienté et palier plan**, descentes propres
  dans les trois styles.
  Deux modifications ont été faites pendant le jalon, pour suivre la
  géométrie et non pour faire passer le test : les descentes partent de
  `startPose` (la position du jeu) au lieu de x = 0 avec un cap de 0 ; le test
  du couloir admet des filets plus proches que 16 m seulement au pied d'une
  paroi mesurée.
- `tests/veneto-terrain.test.ts` : trois tests visaient le générateur V4,
  supprimé avec ce jalon (`buildV4Gates` : 26 à 34 portes, une porte au moins
  tous les 43 m, décalages ≥ 7 m ; `steepApexRelief`). Ils sont remplacés par
  les mêmes vérifications sur le nouveau traceur, sur les mêmes couloirs
  schématiques : 43 portes, 39 changements de direction, première et dernière
  porte droites, largeur de 6 à 8 m, piquets de virage à 25 m au moins,
  alternance autour de la ligne de glisse, espacement régulier (aucun
  intervalle hors de la moitié ou du double de la moyenne), portes à
  l'intérieur des filets. Le test « parcours trop court » est conservé.
- `tests/browser/environment-v4.spec.ts` (`VENETO_LIDAR=1`) : l'attente « 32
  portes » décrivait le tracé V4 supprimé, comme l'indique son commentaire.
  Elle passe à 43 portes. Les dix captures de secteurs, les mesures de rendu
  et l'absence d'erreur ne changent pas.
- `tests/browser/veneto-lidar.spec.ts` (`VENETO_LIDAR=1`) : les attentes du
  tracé V4 (26 à 34 portes, une porte tous les 43 m, décalages de V4, largeur
  76 m) sont remplacées par celles du tracé de 43 portes. Elles reprennent le
  compte réel de 2026 : 39 changements de direction, piquets de virage à
  25 m au moins, couloir de 72 m au plus. Les trois descentes doivent être
  propres.
- `tests/cortina-measured-course.test.ts` vérifie aussi les 25 m entre
  toutes les paires de piquets (plus strict que la règle FIS).
- Suite unitaire : 290/303. Les 13 échecs (SL × 10, GS × 3) sont déjà
  présents sur `main` ; voir `docs/STABILISATION_JALON1.md`.
- Playwright par défaut : 22 réussis, 1 échec, 7 ignorés (tests LiDAR). L'échec
  est `ultimate-realism`, qui exige les textures CC0, inaccessibles ici ; il
  était déjà présent au jalon 1.
- Playwright `VENETO_LIDAR=1` : `veneto-lidar` **3/3** et `environment-v4`
  **4/4** (les 4 niveaux de qualité). Les deux tests du parcours mesuré
  échouaient depuis avant le jalon 1. Désormais : 43 portes conformes, trois
  descentes propres, vol, réception, chronométrage et arrêt dans l'aire
  d'arrivée.

## Captures

`docs/captures/jalon2/avant` (code du jalon 1) et `docs/captures/jalon2/apres` :
mêmes scènes et même pilote de test (`values.json` : position, vitesse,
portes manquées). Avant, la porte 1 est manquée et le parcours disqualifié dès
le départ. Après : aucune porte manquée. `apres/` contient aussi les plans TV
du départ, la falaise du Schuss, quatre paysages, et les preuves du test
LiDAR (`map.svg`, `profile.svg`, `gates.csv`, `descents.json`).

## Limites connues

- Les sommets régionaux sont lisses (EU-DEM d'environ 25 m rééchantillonné à
  50 m) : bonne silhouette, pas de détail de falaise.
- La cabane de départ reste la boîte bleu marine du jalon 1. Une cabane
  réaliste ouverte vers la piste relève du jalon 7 (ambiance course).
- Les conifères vus de très près restent un peu « peints ».
- Les textures photo CC0 (`npm run assets:alpine`) ne se téléchargent pas
  depuis l'environnement de travail (hôte bloqué). La CI les récupère.
- Images par seconde : non mesurées sur la machine de référence.

## Reprendre

```sh
npm ci && npm run assets:alpine
npx vitest run tests/cortina-measured-course.test.ts tests/veneto-terrain.test.ts
npm run dev   # puis /?terrain=veneto
VENETO_LIDAR=1 npx playwright test tests/browser/veneto-lidar.spec.ts
```

Régénérer les environs : `python3 tools/terrain/export-cortina-context.py`
(Terrain Tiles et WorldCover téléchargés dans `.cache/`).
