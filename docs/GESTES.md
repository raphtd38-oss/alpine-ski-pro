# Des gestes de coureur : jambes longues, buste calme

> **Depuis le 27 décembre 2026**, le corps est dessiné là où la physique le met, à côté des skis dans le virage, et les jambes du slalom se plient pendant
> le virage et non après. Les angles des genoux de cette page sont remplacés : voir [VRAIS_VIRAGES.md](VRAIS_VIRAGES.md).

25 décembre 2026. Deuxième partie de la demande du propriétaire, retravailler les mouvements et la vitesse « pour que ça
paraisse encore plus réaliste et jouable en même temps ». La première est dans [VITESSE_REELLE.md](VITESSE_REELLE.md).

![Le même virage, avant et après](captures/gestes/avant-apres.jpg)

## En bref

Le skieur avait l'air assis dans ses virages. Il se tient maintenant comme les coureurs mesurés sur la neige : jambes pliées
quand les skis passent sous lui, jambe extérieure longue pendant le virage, hanches vers l'intérieur, épaules presque droites.

![Les deux genoux pendant un virage](captures/gestes/genoux.png)

Médianes sur une course du pilote de référence, « avant → maintenant (mesuré) », en degrés. 180° est une jambe tendue.

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Genou extérieur, au plus long | 87 → 127 (129) | 117 → 134 (132) | 140 → 133 (127) | 130 → 126 (128) |
| Genoux, au changement de carres | 69 → 98 (93) | 82 → 105 (102) | 89 → 103 (98) | 99 → 97 (95) |
| Genou intérieur, au plus plié | 47 → 83 (67) | 54 → 82 (64) | 62 → 76 (60) | 55 → 78 (58) |
| Hanche extérieure, au plus ouvert | 93 → 120 (126) | 101 → 126 (128) | 130 → 120 (106) | 136 → 102 (89) |
| Hanche intérieure, au plus plié | 58 → 78 (93) | 52 → 75 (90) | 52 → 67 (70) | 52 → 56 (66) |

Depuis, le buste a été réglé à son tour sur des mesures : les hanches d'aujourd'hui sont dans [DOS.md](DOS.md).

La course ne change pas : la posture est calculée à côté de la physique et n'agit pas sur elle. Les quatre descentes du
pilote de référence passent exactement aux mêmes endroits aux mêmes instants.

## Pourquoi il avait l'air assis

La longueur dessinée des jambes venait du modèle qui calcule les forces : une masse portée par deux jambes qui cèdent sous
la charge. Plus la neige pousse, plus il se tasse. Il encaisse bien, mais il ne sait pas qu'un coureur se laisse tomber
dans le virage et garde sa jambe extérieure longue. En slalom, le genou extérieur ne dépassait pas 87° au lieu de 129°.

Le bassin était donc trop bas et trop en arrière. Pour rester en équilibre, le buste se pliait : 55° en géant. Il
compensait à chaque instant, par à-coups : près de 8 g sur la tête en géant.

## Comment il se tient maintenant

`src/game/athlete/posture.ts` a été réécrit. À chaque pas de physique :

1. **Les jambes suivent les chaussures.** Un tibia est bloqué sur le côté dans une chaussure de ski. Les hanches sont donc
   dans le plan des skis, du côté que disent les carres. Au-delà de 38°, une partie de l'angle vient des genoux et des
   hanches, comme chez les vrais coureurs.
2. **Leur longueur est celle des coureurs mesurés.** Elles plient quand les skis passent sous le corps, vite en slalom,
   puis la jambe extérieure s'allonge avec l'inclinaison. La jambe intérieure plie de ce que l'inclinaison lui laisse.
3. **Le corps est en équilibre.** Son centre de masse est sur la ligne de la poussée de la neige, en travers des skis comme
   en long. Les épaules gardent la moitié de l'inclinaison environ. Ce qui manque est partagé entre le jeu des tibias dans
   les chaussures et le buste.
4. **Le corps est lourd.** Les jambes peuvent le pousser, pas le téléporter : son accélération est bornée. Sur une bosse, il
   garde une trajectoire plus lisse que les skis, et les jambes prennent la différence.
5. **Le ski intérieur avance.** Une jambe pliée a son pied devant la hanche. Le ski intérieur glisse donc devant l'autre,
   de 18 cm au plus, et le tibia reste contre la languette.
6. **La recherche de vitesse s'ouvre avec les carres.** Tôt en slalom et en géant (6 à 22°), plus tard en super-G et en
   descente (28 à 45° depuis le 28 décembre 2026, 18 à 40° avant : [POSITION_DE_VITESSE.md](POSITION_DE_VITESSE.md)).

Chaque discipline a sa posture, dans la table `STANCES`.

Pendant la poussée du départ, le corps suit toujours la mécanique : c'est elle qui plie le coureur sur ses bâtons.

## Des gestes au rythme de la course

Le corps était animé avec l'horloge de l'écran. Au ralenti, les bras allaient donc trop vite pour les skis. Ils suivent
maintenant le temps de la course (`src/render/engine.ts`). En pause, le skieur ne bouge plus.

Une image dessinée deux fois au même instant divisait par zéro et effaçait les bras. Le jeu ne le faisait pas, l'outil de
film oui. `Body.pose` s'en protège maintenant.

## Mesures

Une course entière par discipline, 60 images par seconde, au 99e centile. Avant → maintenant.

| | Slalom | Géant | Super-G | Descente |
|---|---|---|---|---|
| Accélération de la tête (m/s²) | 60 → 39 | 77 → 31 | 66 → 36 | 55 → 24 |
| Accélération du buste (m/s²) | 54 → 39 | 57 → 30 | 52 → 35 | 40 → 24 |
| Accélération du bassin, de côté (m/s²) | 34 → 36 | 21 → 26 | 26 → 29 | 18 → 19 |
| Tibia de côté dans la chaussure extérieure (°) | 7,5 → 4,4 | 6,5 → 3,7 | 10,7 → 6,2 | 6,9 → 1,4 |
| Dos penché sur les skis, au milieu du virage (°) | 28 → 37 | 55 → 32 | 54 → 36 | 50 → 51 |

- Le bassin se déplace plus : en géant, il monte à 81 cm au changement et descend à 63 cm (68 et 49 avant).
- L'écart entre le centre de masse et la poussée de la neige reste entre −8 et +8° dans les virages appuyés.
- Aucune articulation ne sort de ses amplitudes, aucun membre ne traverse le corps, les skis ou la neige. Recherche de
  pannes : 94 descentes de joueurs qui appuient au hasard (236 254 images) et 192 chutes (51 840 images).
- Hanche au changement de carres : 87, 89, 84 et 69° contre 107, 112, 89 et 80° mesurés. Voir les limites.

## Tests

- `tests/racer-checks.ts` : « works his legs like a measured racer ». Sur chaque course, les genoux au changement de carres
  et le genou extérieur au plus long restent à moins de 9° des coureurs mesurés (écart type des mesures : 8 à 17°).
- « holds still while the game is paused, and goes on as if it had not been ».
- `tests/posture-interpolee.test.ts` : les ralentis enregistrés avec les anciennes postures se dessinent toujours.
- `tests/measured-racers.ts` : les valeurs mesurées et leur source, au même endroit pour tous.

Trois attentes de `tests/posture-forces.test.ts` ont changé avec la spécification :

| Avant | Maintenant | Pourquoi |
|---|---|---|
| Un canal `guard` disait au dessin de sortir de la recherche de vitesse, en slalom seulement | Retiré | Le dessin ne le lisait plus |
| Seul le slalom ouvrait la recherche de vitesse sur la carre | Toutes les disciplines, plus tard en super-G et en descente | Un coureur de géant ne reste pas en boule à 45° de carre |
| « Les jambes plient au changement » vérifié sur des skis restés à plat | Vérifié sur des virages enchaînés, contre les mesures | Des skis à plat ne sont pas un changement de carres |

`tests/diag-posture.test.ts` perd sa colonne « corps avant », qui rejouait le modèle d'avant le jalon 4.

## Limites

- Le genou intérieur plie moins que chez les coureurs mesurés : 76 à 83° contre 58 à 67°. Nos virages penchent moins :
  46° en géant et 48° en super-G. Les forces mesurées au milieu du virage, 2,0 et 1,7 fois le poids (Gilgien 2018),
  répondent à 62 et 56° environ. Cela dépend de la physique et des tracés, pas du dessin.
- Au changement de carres, les hanches étaient plus pliées que mesuré en slalom et en géant. Corrigé en partie le 2 janvier 2027
  ([DOS.md](DOS.md)).
- En descente, le tracé est surtout droit. Treize virages seulement servent à la comparaison.
- Les mesures viennent d'entraînements de l'équipe de France, femmes et hommes ensemble.

## Reproduire

```bash
VENETO_LIDAR=1 npx vitest run tests/posture-forces.test.ts tests/racer-sl.test.ts tests/racer-gs.test.ts tests/racer-sg.test.ts tests/racer-dh.test.ts
```

```bash
DIAG=1 OUT=diag.md VENETO_LIDAR=1 npx vitest run tests/diag-posture.test.ts
```

## Sources

- Alhammoud, Hansen, Meyer, Hautier et Morel (2020), *On-Field Ski Kinematic According to Leg and Discipline in Elite Alpine
  Skiers*, Frontiers in Sports and Active Living, [PMC7739787](https://pmc.ncbi.nlm.nih.gov/articles/PMC7739787/). Vingt
  coureurs, 253 descentes, électrogoniomètres au genou et à la hanche. Le tableau 2 donne les extrêmes, les vitesses et les
  durées ; la valeur au changement de carres en est déduite.
- Gilgien, Kröll, Spörri, Crivelli et Müller (2018), *Application of dGNSS in Alpine Ski Racing*, Frontiers in Physiology,
  [PMC5845727](https://pmc.ncbi.nlm.nih.gov/articles/PMC5845727/) : force de la neige par dixième de virage, part du temps
  en recherche de vitesse.
- Winter, *Biomechanics and Motor Control of Human Movement*, tableau 4.1 : masses et centres des segments, lus dans la
  [table de Dempster et Winter](https://raw.githubusercontent.com/BMClab/BMC/master/data/BSP_DempsterWinter.txt).

## Fichiers

- `src/game/athlete/posture.ts` : la posture. `src/render/racer/body.ts` : son dessin.
- `tests/measured-racers.ts`, `tests/posture-forces.test.ts`, `tests/racer-checks.ts`.
