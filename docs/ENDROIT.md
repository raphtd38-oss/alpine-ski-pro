# Les quatre montagnes à l'endroit

26 décembre 2026.

Les quatre pistes mesurées étaient affichées comme dans un miroir : tout ce qui est à droite en vrai était à gauche dans le jeu.
Elles sont maintenant dans le bon sens. Les virages, la forêt et les sommets ont changé de côté ; les temps et les records
restent.

![Les sommets de Cortina avant et après](captures/endroit/sommets.jpg)

## Ce qui n'allait pas

Le moteur 3D a un repère où, quand on regarde vers l'avant, l'axe X part vers la **gauche**. La carte était posée avec X vers la
droite. Les altitudes étaient justes, mais le relief, l'axe de la piste, les bois et les sommets étaient tous inversés ensemble.
Rien ne paraissait donc cassé en jouant.

Le défaut est apparu en préparant le vrai ciel. Reporté sur la carte, le soleil du jeu brillait au nord-est de Cortina, à 33° de
hauteur. Cela n'arrive jamais.

## Vérifié avec huit sommets

Chaque sommet est cherché dans le relief du jeu à partir de sa position publiée. Il doit se trouver du bon côté de la piste, à
la bonne altitude. Avant la correction, le test échouait sur les quatre pistes.

| Épreuve | Sommet | Altitude publiée | Dans le relief du jeu | Quand on descend |
|---|---|---|---|---|
| Super-G, Cortina | [Antelao](https://www.geonames.org/3183040) | 3 264 m | 3 189 m | devant, à droite |
| Super-G, Cortina | [Cristallo](https://aroundus.com/p/8129088-monte-cristallo) | 3 221 m | 3 102 m | devant, à gauche |
| Géant, Adelboden | [Wildstrubel](https://www.geonames.org/2657986) | 3 244 m | 3 207 m | derrière, à droite |
| Géant, Adelboden | [Albristhorn](https://www.wikipedia.org/wiki/Albristhorn) | 2 762 m | 2 709 m | à gauche |
| Slalom, Schladming | [Hoher Dachstein](https://www.geonames.org/2775701) | 2 995 m | 2 973 m | devant, à gauche |
| Slalom, Schladming | [Hochgolling](https://en.wikipedia.org/wiki/Hochgolling) | 2 862 m | 2 848 m | derrière, à gauche |
| Descente, Wengen | [Eiger](https://www.wikipedia.org/wiki/Eiger) | 3 967 m | 3 914 m | derrière, à droite |
| Descente, Wengen | [Schilthorn](https://en.wikipedia.org/wiki/Schilthorn) | 2 970 m | 2 934 m | à gauche |

Le relief lointain a un point tous les 50 m : la pointe d'un sommet tombe entre deux points, d'où des altitudes un peu plus
basses. Les positions publiées ont été lues dans des résumés de recherche, pas sur les pages elles-mêmes.

## Ce qui change pour le joueur

- **Gauche et droite sont échangées** sur les quatre pistes. Un tracé appris par cœur se skie maintenant dans l'autre sens.
- **Les temps et les records sont gardés.** Le pilote de référence met le même temps à cinq centièmes près.

  | | Avant | Après |
  |---|---|---|
  | Slalom | 53,76 s | 53,70 s |
  | Géant | 73,74 s | 73,74 s |
  | Super-G | 83,39 s | 83,38 s |
  | Descente | 69,82 s | 69,82 s |

- **Les fantômes enregistrés avant sont retournés** au chargement. Ils passent les portes du bon côté.
- **Les adversaires ont recouru** les quatre pistes. Leurs temps bougent de 0,2 à 0,4 s en moyenne, en plus ou en moins : leurs
  petites erreurs de main ne tombent plus aux mêmes endroits ([ADVERSAIRES.md](ADVERSAIRES.md)).

## Ce qui a été retourné

| Élément | Fichier |
|---|---|
| Passage de la carte au jeu, et retour | `src/game/veneto-terrain.ts` |
| Relief lointain et sa lumière | `src/render/cortina-relief.ts` |
| Axe des pistes | `public/terrain/*.json`, `tools/terrain/export-*.py` |
| Portes | `src/game/race-sets/*.json`, `src/game/course-setter.ts` |
| Plaques dures et vagues de la neige | `src/game/surface.ts` |
| Caméras de télévision, qui gardent leur place sur le terrain | `src/render/superg-broadcast-shot.ts` |
| Fantômes | `src/game/mirror.ts`, `src/game/storage.ts` |
| Fiches des tracés | `docs/traces/` |

Le nouveau monde est l'image exacte de l'ancien. Sur une course entière, les trajectoires du pilote de référence s'écartent de
18 cm au plus une fois l'une retournée : c'est l'arrondi des calculs qui grandit. La physique n'a donc pas de côté préféré.

## Corrigé au passage

En géant, la pointe d'un bâton passait 3 mm sous la neige dans une image. Deux articulations du bras étaient déjà au bout de leur
course et le calcul continuait à les pousser. Il les laisse maintenant où elles sont et lève la main
(`src/render/racer/arms.ts`).

En super-G et en descente, l'arrière des skis sortait un instant du bas de l'image. La caméra garde maintenant une marge
([CAMERA.md](CAMERA.md)).

## Vérifications

- `tests/mountains-the-right-way-round.test.ts`, nouveau : les huit sommets, et tourner à droite va dans le sens des aiguilles
  d'une montre sur la carte.
- `tests/mirror.test.ts`, nouveau : un fantôme retourné deux fois redevient le même, et chaque partie du corps change de côté.
- `tests/storage.test.ts` : un ancien fantôme n'est retourné qu'une fois.
- Trois tests décrivaient l'ancien sens. Leur côté est inversé, leurs seuils ne changent pas : `cortina-measured-course`,
  `veneto-terrain` et `jouabilite-v1`.
- Les quatre départs, les quatre arrivées et quarante vues des caméras de télévision ont été regardés dans le jeu.

## Limites

- Le soleil reste placé par rapport à la piste. Il est bien orienté à Cortina, pas encore sur les trois autres sites. Ce sera
  corrigé avec le nouveau ciel.
- Des caméras de télévision filment à travers les arbres et de trop loin. C'était déjà le cas avant ; ce sera corrigé à part.
- Les captures plus anciennes de ce dossier montrent encore les pistes à l'envers.
