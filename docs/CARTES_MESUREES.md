# Cartes mesurées : Schladming (SL), Adelboden (GS), Wengen (DH)

Les trois disciplines hors Super-G tournent maintenant dans le jeu principal, sur le
même moteur que Cortina. Chaque piste utilise un relief mesuré à 5 m et l'axe
OpenStreetMap de la piste de Coupe du monde. Les portes sont placées par le même
traceur que le Super-G, avec des paramètres FIS par discipline.

Lancement : `?discipline=SL`, `?discipline=GS` ou `?discipline=DH`. Le menu propose
aussi les quatre liens. Sans paramètre, le jeu démarre sur le Super-G de Cortina.

## Ce qui a changé

| Avant (bêta) | Après |
|---|---|
| `src/slalom-preview.ts` et `src/speed-preview.ts` : deux scènes séparées, terrain analytique inventé, sapins en cônes, tribunes en boîtes | Jeu principal : même rendu, même physique à 120 Hz, même départ chronométré que le Super-G |
| Pistes inventées (`planaiHeight`, `speedHeight`) | Relief mesuré : DGM Österreich (Planai) et swissALTI3D (Adelboden, Wengen) |
| Portes posées sur une ligne droite | Portes posées par le traceur sur la ligne de glisse de la vraie piste, entre les filets mesurés (lisières de forêt ESA WorldCover et parois rocheuses) |
| 13 tests en échec (SL : 49 à 51 portes manquées sur 64 ; GS : temps non valides) | Toutes les portes passées par une descente pilotée, sur les trois pistes |

**Code supprimé (signalé dans la PR) :** `src/slalom-preview.ts`, `src/speed-preview.ts`,
`src/game/speed/*`, `src/game/slalom/planai.ts`, `src/game/slalom/session.ts`, ainsi que
leurs tests (`tests/gs-dh.test.ts`, `tests/slalom-clean-runs.test.ts`,
`tests/slalom-session.test.ts`, `tests/browser/gs-dh.spec.ts`,
`tests/browser/slalom-preview.spec.ts`). Ils sont remplacés par
`tests/measured-courses.test.ts` et `tests/browser/measured-sites.spec.ts`, qui font
les mêmes vérifications sur les nouvelles pistes : terrain propre, skis propres, tracé
FIS et toutes les portes passées. Le juge de portes de slalom (enfourchement) et la
compétition en deux manches sont conservés (`src/game/slalom/gates.ts`,
`competition.ts`, types dans `slalom/types.ts`).

## Données

| Site | Relief | Grille | Départ → arrivée | Dénivelé | Corde | Axe OSM |
|---|---|---|---|---|---|---|
| Planai (SL) | DGM Österreich 10 m via Terrain Tiles z15, EPSG:32633 | 824 × 836 | 963,9 → 749,9 m | 214 m | 466 m | 522 m |
| Adelboden (GS) | swissALTI3D 2 m (moyenne en 5 m), EPSG:2056 | 551 × 606 | 1 729,1 → 1 309,1 m | 420 m | 1 225 m | 1 294 m (officiel : 1 290 m) |
| Wengen (DH) | swissALTI3D 2 m (moyenne en 5 m), EPSG:2056 | 778 × 789 | 1 870 → 1 287 m | 583 m | 2 080 m | 2 282 m |

- Axes de piste : OSM, lus dans Overture Maps 2026-11-18.0 (S3, accès anonyme), parce
  qu'Overpass coupait la connexion. Les chemins retenus sont figés dans
  `data/terrain/<site>/osm-runs.geojson`.
- Environs : relief régional de 36 × 36 km à 50 m (Terrain Tiles). Les nœuds de la
  zone 5 m reprennent les altitudes mesurées. Couverture du sol : ESA WorldCover 2021.
- Reconstruction :
  `python3 tools/terrain/fetch-overture-runs.py <site>` puis
  `python3 tools/terrain/export-site.py <site>`. Les empreintes sont dans
  `data/terrain/<site>/SHA256SUMS` et `OUTPUTS.SHA256`.
- Licences : `public/terrain/NOTICE.txt` et le pied du menu Réglages.

### Wengen : pourquoi le départ est au pied du Hundschopf

Le moteur suppose que la piste avance toujours en z (`center(z)` est une fonction ;
environ 150 usages). Le Lauberhorn complet change de cap de plus de 180° entre le
départ et l'arrivée, ce qui est impossible dans ce repère. Le 17 janvier 2026, la
descente est partie du Hundschopf à cause du vent : Odermatt a gagné en 1:33.14
([FIS](https://www.fis-ski.com/alpine-skiing/news/2025-26/odermatt-wins-record-fourth-wengen-downhill),
[SRF](https://www.srf.ch/sport/ski-alpin/weltcup-maenner/verkuerzter-klassiker-in-wengen-immer-wieder-odermatt-4-streich-am-lauberhorn)).
Le jeu part à 1 870 m, au pied du Hundschopf, là où le repère reste valide (angle maximal
de 57° avec la corde). Le saut du Hundschopf lui-même (environ 1 973 → 1 899 m) n'est
donc pas inclus. La piste complète demandera un repère curviligne dans le moteur.

## Tracés (FIS ICR, nov. 2026)

Source des règles : [FIS ICR](https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf),
articles 801.2.2 à 801.2.4 et sections par discipline. Paramètres dans
`src/game/measured-gate-sets.ts`. Le traceur générique `buildGateSet` (dans
`src/game/cortina-superg-set.ts`) est celui du Super-G, avec deux ajouts :

- Dans une traversée, un décalage perpendiculaire déplace aussi la porte en z. L'amplitude
  y est limitée pour que les portes restent dans l'ordre de la descente.
- Quand une porte est repoussée pour respecter l'écart FIS, les suivantes gardent au moins
  la moitié de cet écart.

Ces deux ajouts ne changent rien au Super-G de Cortina : un test de non-régression a
comparé les 43 portes avant et après, et elles sont identiques.

| | SL Planai | GS Adelboden | DH Wengen |
|---|---|---|---|
| Course de référence | 28 janv. 2026, codex 0012 : 64 portes, 62 changements | 10 janv. 2026 : 53 portes, 51 changements | 17 janv. 2026, départ réduit |
| Portes / changements de direction | 64 / 62 | 53 / 51 | 27 / 23 (estimé) |
| Part du dénivelé (FIS) | 29 % (30 à 35 % ± 3) | 12,1 % (11 à 15 %) | — |
| Largeur (FIS) | 4,6 à 5,4 m (4 à 6) | 5,4 à 6,6 m (4 à 8) | 9 à 11 m (≥ 8) |
| Distance entre piquets de virage (FIS) | 6,4 à 9,4 m, moyenne 8,0 (6 à 13) | 17,2 à 26,8 m, moyenne 23,6 (≥ 10) | 63,6 à 108,5 m |
| Portes | piquets nus et souples, sans panneau | panneaux | panneaux, toutes rouges |

Le pilote de test du slalom vise un point à 0,9 m à l'intérieur du piquet de virage
(`SLALOM_POLE_CLEARANCE_M`), pas le milieu de la porte, comme un vrai slalomeur. Le
Super-G n'est pas concerné : il garde sa marge vis-à-vis des panneaux.

## Mesures (descentes pilotées, physique inchangée)

Les valeurs viennent de `tests/measured-courses.test.ts`. Le pilote est celui de
l'inspecteur (`raceLineControls`, quatre commandes de joueur). La vitesse est éventuellement
plafonnée par freinage.

| Course | Plafond | Portes | Temps | Vitesse max | Référence réelle |
|---|---|---|---|---|---|
| SL | 7 m/s | 64/64 | 76,9 s | 25 km/h | environ 57 s par manche (Kristoffersen, 1:53.80 sur deux manches) |
| SL | 8 m/s | 64/64 | 68,0 s | 29 km/h | |
| SL | 10 m/s | 62/64 | 55,9 s | 36 km/h | (non validé : 2 portes manquées) |
| GS | aucun | 53/53 | 85,9 s | 75,5 km/h | environ 75,6 s par manche (Odermatt, 2:31.23 sur deux manches) |
| GS | 18 m/s | 53/53 | 87,1 s | 64,9 km/h | |
| DH | 20 m/s | 27/27 | 126,1 s | 72,7 km/h | section réduite, environ 80 s estimés |
| DH | 22 m/s | 27/27 | 118,5 s | 80,7 km/h | |
| DH | aucun | 26/27 | 105,1 s | 125 km/h | (non validé : voir limite 2) |

## Limites connues (pour le jalon 3)

1. **Slalom.** Un vrai virage de slalom atteint 2,5 à 3 g. Avec le pilote, la physique
   actuelle tient environ 1,3 g de façon fiable. Le tracé est donc plus fermé qu'en Coupe
   du monde : les centres de porte s'écartent de 1,9 à 3,2 m de la ligne. Les piquets de
   virage alternent à peine de part et d'autre, et le temps propre est de 68 s au lieu de
   57 s.
2. **Réceptions de saut en descente.** Au-dessus d'environ 85 km/h, le skieur décolle
   sur une bosse réelle à Wengen (z ≈ 366 m). À la réception, il prend un coup de lacet
   de 20 à 30°, puis tourne encore en l'air sur un second petit saut. Il manque alors la
   porte 7.
   - Pour reproduire : `D=DH CAPS=none` dans le banc de réglage, trace entre z 355 et
     425 m.
   - Ce problème relève de la physique de contact et de réception (jalons 3 et 5). Le
     tracé n'est pas en cause.
3. **GS.** Les amplitudes sont modestes (1,8 à 4,5 m) pour rester à environ 14 % du temps
   réel.
4. **Lauberhorn complet** : voir la section Wengen ci-dessus.
5. Le placement des portes est estimé : ce n'est pas le tracé réel de 2026. Les filets
   suivent les lisières mesurées, pas les installations réelles.

## Fichiers

- Moteur : `src/game/veneto-terrain.ts` (`MEASURED_SITES`, `loadVenetoTerrain(base, site)`),
  `src/game/cortina-surroundings.ts` (`loadCortinaSurroundings(base, site)`),
  `src/game/course.ts` (`configureMeasuredCourse`, `measuredTerrain`, `courseSite`).
- Départ : `src/game/start-gate.ts` (`registerStartHouse`, `hasStartHouse`). Seuls les
  parcours avec une vraie cabane ont un portillon chronométré.
- Records : `src/game/storage.ts` (`useMeasuredProgressNamespace`). Chaque course a ses
  temps et son fantôme ; la carrière suit le skieur.
- Rendu : `src/render/realistic-gates.ts` (piquets nus de slalom), `src/render/world.ts`
  (cabane de départ sur tous les parcours mesurés, portes de descente rouges),
  `src/render/engine.ts` (caméras de départ et de poursuite).
- Captures avant/après : `docs/cartes-mesurees/`.
