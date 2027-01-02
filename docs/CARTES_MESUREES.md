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
| Wengen (DH) | swissALTI3D 2 m (moyenne en 5 m), EPSG:2056 | 778 × 789 | 1 814 → 1 287 m | 527 m | 1 777 m | 1 942 m |

- Axes de piste : OSM, lus dans Overture Maps 2026-11-18.0 (S3, accès anonyme), parce
  qu'Overpass coupait la connexion. Les chemins retenus sont figés dans
  `data/terrain/<site>/osm-runs.geojson`.
- Environs : relief régional de 36 × 36 km à 50 m (Terrain Tiles). Depuis le 27 décembre 2026, il ne sert plus qu’aux forêts et aux
  zones sans montagnes peintes ; ce qui se voit autour des pistes est décrit dans [MONTAGNES.md](MONTAGNES.md). Les nœuds de la
  zone 5 m reprennent les altitudes mesurées. Couverture du sol : ESA WorldCover 2021.
- Reconstruction :
  `python3 tools/terrain/fetch-overture-runs.py <site>` puis
  `python3 tools/terrain/export-site.py <site>`. Les empreintes sont dans
  `data/terrain/<site>/SHA256SUMS` et `OUTPUTS.SHA256`.
- Licences : `public/terrain/NOTICE.txt` et le pied du menu Réglages.

### Le repère du jeu

L'origine est au départ. L'axe Z va droit vers l'arrivée et l'axe X part vers la **gauche** de celui qui descend, parce que le
moteur 3D a un repère droitier. `VenetoTerrain.project` et `unproject` passent de la carte au jeu et retour. Jusqu'au 26 décembre
2026, X était pris vers la droite et les quatre sites étaient en miroir : [ENDROIT.md](ENDROIT.md).

### Wengen : le tunnel sous la piste

À 770 m de course, le relevé creuse un fossé de 2,5 m là où un chemin passe sous la piste. Depuis le 23 décembre 2026, le
jeu le recouvre de neige, sur le terrain dessiné comme sur le terrain skié : [RECEPTIONS.md](RECEPTIONS.md).

### Wengen : pourquoi le départ est sous le Hundschopf

> Depuis le 22 décembre 2026, le jeu part à 1 814 m et non plus à 1 870 m :
> [DEPART_DESCENTE.md](DEPART_DESCENTE.md).

Le moteur suppose que la piste avance toujours en z (`center(z)` est une fonction ;
environ 150 usages). Le Lauberhorn complet change de cap de plus de 180° entre le
départ et l'arrivée, ce qui est impossible dans ce repère. Le 17 janvier 2026, la
descente est partie du Hundschopf à cause du vent : Odermatt a gagné en 1:33.14
([FIS](https://www.fis-ski.com/alpine-skiing/news/2025-26/odermatt-wins-record-fourth-wengen-downhill),
[SRF](https://www.srf.ch/sport/ski-alpin/weltcup-maenner/verkuerzter-klassiker-in-wengen-immer-wieder-odermatt-4-streich-am-lauberhorn)).
Le jeu partait à 1 870 m, au pied du Hundschopf, là où le repère reste valide (angle maximal
de 57° avec la corde). Le saut du Hundschopf lui-même (environ 1 973 → 1 899 m) n'est
donc pas inclus. La piste complète demandera un repère curviligne dans le moteur.

## Tracés (FIS ICR, nov. 2026)

Les tracés ont été refaits après la revue de la PR 97. Le traceur est de type Coupe du
monde (`src/game/course-setter.ts`), avec le marquage bleu depuis les piquets et une
géométrie de filets unique.

- Description complète, sources, résultats par discipline et tests :
  [TRACAGE_COUPE_DU_MONDE.md](TRACAGE_COUPE_DU_MONDE.md).
- Valeurs par porte : `docs/traces/`.

| | SL Planai | GS Adelboden | DH Wengen |
|---|---|---|---|
| Course de référence | 28 janv. 2026, codex 0012 : 64 portes, 62 changements | 10 janv. 2026 : 53 portes, 51 changements | 17 janv. 2026, départ réduit |
| Portes du jeu ([tracé du 23 décembre 2026](VIRAGES_SANS_FREIN.md)) | 61, dont 1 retard, sans épingle ni verticale | 49, dont 1 retard | 22, dont 3 de glisse |
| Largeur (FIS) | 4,8 à 5,2 m (4 à 6) | 5,8 à 6,7 m (4 à 8) | 9,4 à 10,6 m (≥ 8) |
| Distance entre piquets de virage (FIS) | 6,8 à 12 m ; retard 16,2 m | 19,5 à 35,3 m (≥ 10) | 47,1 à 138 m (≥ 30 m ici) |
| Portes | piquets nus et souples, sans panneau | panneaux | panneaux, toutes rouges |

Le pilote de test du slalom vise un point à 0,9 m à l'intérieur du piquet de virage
(`SLALOM_POLE_CLEARANCE_M`), comme un vrai slalomeur. En vitesse, il vise 2 m.

## Mesures (descentes pilotées, physique inchangée)

Les tracés réalistes demandent des virages à 2 à 3 g ; la physique actuelle en donne 0,4 à
1,2 g. Les descentes pilotées de SL, GS et DH n'aboutissent donc plus. Les mesures et les
points de rupture sont dans [TRACAGE_COUPE_DU_MONDE.md](TRACAGE_COUPE_DU_MONDE.md), section
« Limites de la physique ».

Le tracé n'a pas été adouci pour masquer cette limite : c'est l'objet du jalon 3.

> **Depuis le 25 décembre 2026**, la neige damée est une surface courbe sans cassures sur ces mêmes altitudes : voir
> [VITESSE_REELLE.md](VITESSE_REELLE.md).

## Limites connues (pour le jalon 3)

1. **Capacité de virage.**
   - SL : environ 0,4 g à 7 m/s, pour 3 g en réel.
   - GS : environ 1,1 g à 66 km/h, pour 2,3 g demandés.
   Voir le document de traçage.
2. **Réceptions de saut en descente.** Au-dessus d'environ 85 km/h, le skieur décolle sur une
   bosse réelle de Wengen (z ≈ 366 m) et prend un coup de lacet à la réception. Ce problème
   relève des jalons 3 et 5.
3. **Lauberhorn complet** : voir la section Wengen ci-dessus.
4. **Placement estimé.** Les portes ne reproduisent pas le tracé réel de 2026, qui n'est pas
   public. Les filets suivent les lisières mesurées, pas les installations réelles.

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
