# Le dos et les hanches des coureurs mesurés

2 janvier 2027. Suite de la demande du propriétaire : améliorer « surtout le réalisme, la physique, le skieur, toutes les
disciplines ».

![Le même instant dans les quatre disciplines, avant et maintenant](captures/dos/avant-apres.jpg)

## En bref

- Le dos s'arrondit quand la neige pousse et se redresse entre deux virages. Avant, il gardait presque le même pli tout le temps.
- Le bassin bascule moins et tourne avec le buste. Les hanches s'ouvrent donc plus, comme chez les coureurs mesurés.
- En slalom, le buste est plus droit.
- En slalom et en géant, les mains vont chercher le piquet : voir [PIQUETS.md](PIQUETS.md#le-bras).

![Les quatre postures vues de profil, dans Blender : avant en haut, maintenant en bas. Le nombre est le pli du dos](captures/dos/dos-blender.jpg)

## Le dos

Pli du dos vers l'avant, entre le bassin et la poitrine, en degrés. Moyenne de tous les virages du coureur de référence.

| | Slalom : avant → maintenant (mesuré) | Géant : avant → maintenant (mesuré) |
|---|---|---|
| Au plus plié | 28 → **15** (12,7 ± 9,0) | 30 → **41** (39,7 ± 15,3) |
| De 51 à 84 % du virage, le plus chargé | 24 → **13** (10,6 ± 8,4) | 25 → **37** (35,0 ± 13,6) |
| Sur tout le virage | 24 → **10** | 25 → **31** (26,9 ± 11,1) |
| De côté, au plus plié | 14 → **7** (8,7 ± 2,0) | 11 → **12** (15,0 ± 5,5) |

Les mesures viennent de Spörri et al. : 2016 pour le slalom, 2018 pour le géant, avec un capteur sur la poitrine et un sur le
bassin. Une autre étude des mêmes auteurs donne 27 ± 8° pour le géant dans la partie chargée : les coureurs et les tracés changent
beaucoup le résultat.

En super-G et en descente, je n'ai trouvé aucune mesure du dos. Il se plie de 48° en moyenne et de 57 à 59° au plus. Ces valeurs
viennent des hanches mesurées et de la hauteur du casque.

## Les hanches

Angle entre la cuisse et le bassin, 180° pour une hanche ouverte. Même filtre que l'étude d'Alhammoud et al. (2020).

| Avant → maintenant (mesuré) | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Au changement de carres | 99 → **104** (107) | 93 → **104** (112) | 66 → **76** (89) | 63 → **70** (80) |
| Hanche extérieure, au plus ouvert | 121 → **116** (126 ± 15) | 121 → **128** (128 ± 18) | 102 → **114** (106 ± 9) | 95 → **106** (89 ± 6) |
| Hanche intérieure, au plus plié | 83 → **90** (93 ± 21) | 68 → **77** (90 ± 18) | 54 → **61** (70 ± 6) | 51 → **55** (66 ± 3) |
| Écart quadratique des trois | 8 → **6** | 17 → **9** | 16 → **10** | 14 → **13** |

Les genoux, réglés avant, ne bougent presque pas : 91 à 99° au changement, 117 à 127° dehors, 67 à 74° dedans.

## Pourquoi c'était faux

1. **Le bassin portait presque toute l'inclinaison du buste.** Le dos se pliait selon l'inclinaison, jamais selon la charge. Un
   coureur chargé de deux fois son poids avait le même dos qu'un coureur au repos.
2. **Le bassin restait droit devant.** Le buste tournait seul, jusqu'à 27°. Mesuré en géant, le dos ne se tord que de 5 à 8° : le
   bassin tourne avec lui.
3. **En slalom, le buste penchait trop.** Un dos plié de 24° au lieu de 11.

## Ce qui a changé

- **Le dos suit la poussée de la neige** (`src/game/athlete/posture.ts`). Il a un pli de repos et un pli de plus par fois son poids :
  6 + 4,5° en slalom, 18,5 + 18,5° en géant, 38 + 14° en super-G et en descente.
- **Entre deux virages, le buste se redresse** : de 14° en slalom et de 32° en géant. En super-G et en descente, l'air l'en punirait :
  le bassin se relève, le dos se roule de 20° de plus et le casque reste bas.
- **Le bassin tourne avec le buste** au-delà de 7° de torsion (`src/render/racer/body.ts`). Quand une cuisse arrive en butée, les
  hanches cèdent un peu dans l'autre sens (`legs.ts`).
- **Le buste peut s'angler un peu plus** : 12° au lieu de 9, et 22° au lieu de 18 quand il rattrape son équilibre.

La position de vitesse garde sa hauteur et sa durée ([POSITION_DE_VITESSE.md](POSITION_DE_VITESSE.md)) : 16 % du temps en super-G (mesuré
16 %), 41 % en descente (37 %), casque à 1,06 et 1,08 m de la neige.

## Ce que cela change en course

- La physique se sert de cette posture. Temps du coureur de référence : 61,5 s en slalom (61,4 avant), 76,9 en géant (76,3), 83,2 en
  super-G (83,3), 69,6 en descente (69,6). En géant, l'écart vient des panneaux qu'il pousse maintenant de la main.
- Les 26 adversaires ont refait leurs 208 courses, sur les quatre pistes ([ADVERSAIRES.md](ADVERSAIRES.md)).
- 192 joueurs simulés, au clavier ou à la souris, qui réagissent en 0,20 ou 0,28 s, par temps clair et sous la neige : 191 passent
  toutes les portes. Un joueur de slalom à la souris en manque une.
- En slalom, le coureur plus droit cachait davantage la porte suivante. La caméra est 30 cm plus près et 30 cm plus haut : on voit la
  porte suivante autant qu'avant ([CAMERA.md](CAMERA.md)).

## Limites

- **Super-G et descente : l'écart entre les deux hanches est trop grand.** La moyenne est juste, pas les extrêmes. Avec les genoux
  mesurés et un tibia tenu par la chaussure, je n'ai pas trouvé de posture qui donne les deux.
- **Géant : le dos se plie de côté moitié moins que mesuré** dans la partie chargée (6° contre 12 ± 4). Et il ne se tord que de 1°
  contre 6.
- L'étude des hanches utilise un appareil posé sur la hanche droite et ne dit pas où s'appuie son bloc du haut : bassin ou buste.
- Pour comparer : des cyclistes penchés sur un guidon bas plient le dos d'environ 44° de plus que debout, et d'environ 70° au
  maximum (calcul fait sur Muyor et al. 2011). Nos 57 à 59° en vitesse sont dans cet intervalle. C'est un repère, pas une mesure sur
  des skieurs.

## Vérifier

- `tests/dos-rond.test.ts` : dos et hanches contre les mesures, dans les quatre disciplines. Il échoue sur l'ancienne posture.
- `tests/measured-racers.ts` : les valeurs mesurées et leur source, pour tous les tests.
- `tests/position-de-vitesse.test.ts` ne regarde plus la hanche extérieure seule. Elle y était juste parce que le bassin penchait trop
  partout. `dos-rond` vérifie les trois angles ensemble, dans quatre disciplines au lieu de deux.
- `SAY=1 VENETO_LIDAR=1 npx vitest run tests/dos-rond.test.ts --disable-console-intercept` affiche les angles.

## Sources

- Spörri, Kröll, Fasel, Aminian, Müller (2018), *Standing Height as a Prevention Measure for Overuse Injuries of the Back in Alpine Ski
  Racing*, [PMC5761919](https://pmc.ncbi.nlm.nih.gov/articles/PMC5761919) : géant, 7 coureurs, 224 virages.
- Spörri, Kröll, Fasel, Aminian, Müller (2016), *Course Setting as a Prevention Measure for Overuse Injuries of the Back in Alpine Ski
  Racing*, [PMC4772347](https://pmc.ncbi.nlm.nih.gov/articles/PMC4772347) : géant et slalom.
- Alhammoud, Hansen, Meyer, Hautier, Morel (2020), *On-Field Ski Kinematic According to Leg and Discipline in Elite Alpine Skiers*,
  [PMC7739787](https://pmc.ncbi.nlm.nih.gov/articles/PMC7739787/) : hanches et genoux. L'angle au changement de carres en est déduit.
- Gilgien et al. (2018), [PMC5845727](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5845727/) : part du temps en position de vitesse.
- Muyor, Alacid, López-Miñarro (2011), [PMC3588616](https://pmc.ncbi.nlm.nih.gov/articles/PMC3588616) : dos de 96 cyclistes.
