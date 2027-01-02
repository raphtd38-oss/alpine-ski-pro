# Jalon 5 : collisions et chutes

> Le corps au sol (partie 4) est simulé autrement depuis le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md). Les causes de chute et la glissade n'ont pas changé.
>
> Les contacts avec les portes (parties 1 et 2) sont refaits depuis le 28 décembre 2026 : [PIQUETS.md](PIQUETS.md). Les deux règles
> restent : un piquet entre les pieds fait tomber dans une porte à panneaux, un frôlement ne fait jamais tomber. Ce qui change : le
> panneau s'ouvre au lieu d'arrêter le coureur, le piquet extérieur compte comme le panneau, et chaque piquet prend 0,6 à 1 % de la
> vitesse. Les filets n'ont plus de marches : [FILETS.md](FILETS.md).

Branche `claude/jalon5-collisions`, empilée sur `claude/jalon4-biomecanique` (PR 100).
Ce document décrit ce qui a changé dans les contacts avec les portes, les chutes et le corps au
sol, pourquoi, et comment le vérifier, pour qu'une autre session reprenne sans contexte.
Les valeurs détaillées sont dans [`jalon5/mesures.json`](jalon5/mesures.json).

## Résumé

L'état des lieux (banc `tests/diag-collisions.test.ts`) a montré trois écarts avec le critère
« piquets qui fléchissent, effleurement ≠ chute, chutes physiques ».

1. **Une chute dépendait de la vitesse, pas de la géométrie.** Un piquet passé entre les deux
   pieds ne coûtait que 0,1 à 6 % de vitesse jusqu'à 18 m/s, et la porte était jugée passée.
   À partir de 24 m/s, un frôlement à 5 cm du centre faisait tomber, même avec les deux pieds du
   bon côté.
2. **La glissade d'un corps à terre n'était pas physique.** Une rampe de temps coupait la
   gravité après 4,5 s, un frein linéaire de 0,70/s s'ajoutait (1,4 g à 20 m/s) et un arrêt
   forcé tombait à 8 s. Toutes les chutes s'arrêtaient en 3,5 à 5,6 s après 20 à 35 m, quelle
   que soit la pente.
3. **Le corps au sol traversait la neige.** Bras jusqu'à 52 cm sous la surface, skis enfouis,
   avant-bras dans le tronc (5 à 6 cm), genou à 135° (limite 134,5°).

| Mesure | Avant (jalon 4) | Après |
|---|---|---|
| Piquet entre les pieds, porte de SG, 12 à 30 m/s | contact léger, 0,1 à 6 % de vitesse perdue, porte passée | chute « piquet », porte manquée |
| Piquet entre les pieds, porte de SL | rien de particulier | piquet couché, 2 % de vitesse perdue, porte manquée, pas de chute |
| Frôlement, pieds du bon côté, 2 cm à 60 cm, 8 à 36 m/s | chute à partir de 24 m/s si le centre passe à moins de 5 cm | jamais de chute, moins de 2 % de vitesse perdue |
| Glissade après chute, SG de Cortina, 5 points du tracé | arrêt en 3,5 à 5,6 s, après 20 à 35 m | arrêt en 10 à 22 s, après 96 à 208 m |
| Corps au sol, 5 causes de chute, 30 s d'audit | 400 violations ou plus par cause (plafond d'enregistrement) | 0 |
| Pire pénétration dans la neige | −0,52 m (bras) | 0 |
| Pire distance entre segments du corps | −0,06 m (avant-bras dans le tronc) | +0,01 m |
| Tests unitaires | 342 réussis, 5 échecs connus | 351 réussis, mêmes 5 échecs (valeurs changées, voir plus bas) |

![Chute sur piquet, avant et après : les skis restent sur la neige](jalon5/pole-03-fall.jpg)

## 1. Enfourchement : le piquet passe entre les pieds

### Règle

Le règlement FIS (ICR, franchissement d'une porte) juge une porte passée quand les deux pointes
de ski et les deux pieds ont franchi la ligne de porte. Un piquet passé entre les deux pieds est
donc une porte manquée. La formulation a été vérifiée dans des extraits de recherche. Le numéro
d'article n'a pas pu être relu : les pages de la FIS ne sont pas accessibles depuis
l'environnement de travail.

### Détection (`src/game/poles.ts`, `straddledPole`)

À chaque pas de 1/120 s, le piquet intérieur est placé dans le repère du skieur : `u` en travers
des pieds, `w` le long du cap. Il y a enfourchement quand le piquet passe de devant les pieds
(`w > 0`) à derrière (`w ≤ 0`) avec `|u|` inférieur au demi-écartement des fixations
(`STANCE_HALF` = 0,192 m), et que le skieur est à moins de 1,6 m au-dessus de la neige (au-delà,
les pieds passent par-dessus le piquet).

### Conséquence

- **Échange de quantité de mouvement.** Le skieur cède au piquet, frappé à hauteur de jambe
  (0,5 m), la part `m_eff / (m + m_eff)` de sa vitesse. La masse effective du piquet est
  `I / h²` : 1,7 kg pour un piquet de slalom, 3,9 kg pour un piquet de porte de vitesse avec son
  panneau (inerties existantes de `PoleSimulation`, panneau de 0,3 kg estimé). La perte est donc
  de 2 % en SL et de 4,5 % en GS et SG. Le piquet reçoit la vitesse angulaire correspondante et
  se couche (modèle ressort-amortisseur existant).
- **Porte de vitesse (GS, SG, DH) : chute.** Le panneau est tendu entre deux piquets. La jambe du
  mauvais côté entre dans le tissu, qui ne peut pas glisser sur une jambe comme il glisse sous une
  épaule. La chute démarre avec la cause « piquet » et le côté où le piquet est passé.
- **Porte de slalom : pas de chute.** Le piquet articulé se couche entre les jambes. La porte est
  manquée, le skieur continue.
- **Classement.** `Race.registerStraddle` marque la porte manquée une seule fois, même si le
  centre du skieur l'avait déjà franchie. Le jeu affiche « Enfourchement · porte manquée » quand
  le skieur reste debout.

## 2. Effleurement ≠ chute

L'ancienne règle faisait tomber dès qu'un contact était classé « violent » (vitesse et
proximité du centre). Elle est supprimée. Un contact de l'épaule, du bras ou du tibia du bon
côté du piquet ne fait que le plier : vitesse angulaire, tissu, son et effet visuel existants.
Il ne coûte que l'échange de quantité de mouvement du piquet, moins de 2 % de la vitesse sur
tout le balayage (8 à 36 m/s, de 2 cm à 60 cm des fixations).

La règle de la banderole est conservée telle que demandée : si le centre du skieur pénètre de
plus de 30 % dans le panneau, c'est une chute. Un passage avec les deux pieds à l'extérieur du
piquet reste un contact léger tant que ce seuil n'est pas atteint, mais la porte est manquée
puisque le centre est passé dehors.

Balayage (`mesures.json`, `sweep`) : passage droit à côté du piquet intérieur d'une porte de SG
isolée. La colonne est la distance du centre des fixations au piquet, positive vers l'intérieur
de la porte.

| Distance (m) | −0,4 | −0,25 | −0,15 | −0,05 | 0 | +0,05 | +0,15 | +0,25 | +0,4 |
|---|---|---|---|---|---|---|---|---|---|
| Avant, 12 m/s | chute (banderole) | léger 6 % | léger 6 % | léger | léger | léger | léger | léger | léger |
| Avant, 24 m/s | chute (banderole) | léger 6 % | léger 6 % | léger 6 % | chute | chute | léger | léger | léger |
| Après, 12 à 30 m/s | chute (banderole) | léger 6 % (chute à 30 m/s) | enfourchement, chute | enfourchement | enfourchement | enfourchement | enfourchement | léger 0,1 % | léger 0,1 % |

## 3. Chutes physiques : la glissade

### Modèle (`src/game/crash-slide.ts`, `slideVelocity`)

Le corps à terre est un point qui glisse sur le terrain mesuré. Le long de la surface :

    a = g (sin θ − μ cos θ) − ½ ρ S v² / m

L'état du jeu porte la vitesse horizontale `(vx, vz)` : chaque terme est projeté sur le plan
horizontal. La gravité donne `−g ∇h / (1 + |∇h|²)`. Le frottement et la traînée sont pris sur la
vitesse de surface, puis multipliés par la part horizontale du mouvement. Le frottement ne peut
pas inverser le mouvement. Un corps arrêté reste arrêté tant que `tan θ ≤ μ` (20,8° pour
μ = 0,38) et repart au-delà.

- **μ = 0,38** : frottement cinétique d'une combinaison de descente sur neige, mesure de
  Nachbauer citée par Nachbauer, Mössner, Rohm, Schindelwig et Hasler, « Kinetic Friction of
  Sport Fabrics on Snow », *Lubricants* 2016, 4(1):7, doi:10.3390/lubricants4010007. L'article
  conclut qu'un skieur tombé ralentit, garde sa vitesse ou accélère selon la pente, et que des
  combinaisons trop glissantes augmentent le risque de blessure. Seuls des extraits ont pu être
  lus : le texte intégral n'est pas accessible depuis l'environnement de travail.
- **Neige** : la valeur est modulée par la surface du jeu, −35 % sur glace et +55 % en neige
  profonde (estimation, pas une mesure).
- **Traînée** : surface frontale de 0,40 m² pour un corps allongé, environ la moitié de celle du
  coureur debout (0,79 m²). Estimation. ρ = 1,05 kg/m³, m = 88 kg.

Supprimés : la rampe de temps qui coupait la gravité, le frein linéaire de 0,70/s et l'arrêt
forcé à 8 s (`CRASH_MAX_SECONDS`, `physics.ts`). Les filets sont inchangés : ils retiennent la
composante normale et 72 % de la composante tangentielle à chaque contact.

### Mesures sur le SG de Cortina

Chutes déclenchées sur la descente pilotée à 15, 35, 55, 75 et 90 % du tracé. La fin est
l'instant où la course s'arrête (abandon : vitesse inférieure à 0,6 m/s après 3,15 s).

| Départ de la chute (z, pente) | Vitesse | Avant : fin, distance | Après : fin, distance |
|---|---|---|---|
| 149 m, 17° | 21,1 m/s | 3,5 s, 25 m | 10,1 s, 96 m |
| 479 m, 26° | 18,2 m/s | 5,6 s, 31 m | 22,3 s, 146 m (contre le filet) |
| 814 m, 24° | 22,8 m/s | 5,4 s, 35 m | 12,7 s, 208 m (arrêté par le filet) |
| 1 243 m, 10° | 18,0 m/s | 3,7 s, 20 m | 16,3 s, 136 m |
| 1 551 m, 16° | 23,1 m/s | 3,8 s, 28 m | 11,2 s, 142 m |

**Effet sur le jeu.** Avec ce modèle, l'écran d'abandon arrivait 10 à 22 s après la chute au lieu
de 4 à 6 s, et après plus de 25 s sur le mur du slalom. Depuis le 23 décembre 2026, il s'affiche
4 s après la chute (`RETIREMENT_SECONDS`, `crash.ts`), ou dès l'arrêt du corps s'il vient avant.
Cette durée est un choix de jeu. La physique ne change pas : le corps continue de glisser derrière
le résultat. Le replay s'arrête à l'instant où le joueur le lance. La touche R permet toujours de
recommencer à tout moment.

## 4. Le corps au sol (`src/render/athlete.ts`)

Le corps à terre reste un dessin cinématique posé sur le point qui glisse (pas de corps rigides
articulés). Les corrections ne s'appliquent que pendant une chute (`fallShift` défini) :

- **Bassin soulevé** jusqu'à ce que la tête, les épaules, les hanches et cinq points du tronc
  reposent sur la neige, rayons des segments de l'audit inclus.
- **Skis posés sur la neige**, plus jamais dessous.
- **Les pieds restent dans les chaussures** (cheville à moins de 3 mm de sa cible,
  `force-contact.spec.ts`), sans changer la longueur des os :
  - bassin plus proche d'une chaussure que ne le permet le genou plié à fond : il s'en éloigne ;
  - chaussure hors de portée de la jambe : le ski est soulevé vers la hanche (il peut quitter la
    neige, jamais passer dessous) ;
  - jambe tendue qui sortirait de son amplitude d'adduction : le bassin se rapproche de ce ski
    par pas de 2 cm.
- **Genou** : on fait tourner le plan de flexion autour de l'axe hanche-cheville par pas de 7,5°,
  puis on affine la recherche en divisant le pas par deux, et on garde la position la plus proche
  de la flexion naturelle qui laisse cuisse et jambe au-dessus de la neige et la hanche dans ses
  amplitudes (flexion, abduction, rotation, marge de 2°), sans toucher l'autre jambe ni un ski.
  Si aucune position ne convient, le bassin se déplace ou une chaussure se soulève, par pas de
  1 cm, du côté qui aide le plus, et les deux jambes sont recalculées.
- **Bras** : ils pendent par rapport au buste, pas par rapport à la verticale. Chaque segment
  tourne le moins possible pour se poser sur la neige sans toucher le tronc, la tête ni les
  cuisses. La main garde 7 cm autour du poignet pour tenir son bâton.
- **Genou plafonné à 134,5°** (amplitude de l'audit 0 à 135°). `solveLeg` vise maintenant le
  point atteignable : il visait la cible réelle, et le plafond ne tenait pas.

Ces règles ne changent pas la posture en ski (tests navigateur du jalon 4 inchangés et réussis).

### Chutes dans les quatre disciplines (23 décembre 2026)

Seules les chutes en super-G étaient testées. En slalom, en géant et en descente, l'audit trouvait
des membres dans le corps, dans les skis ou dans la neige.

- **Erreur de mesure corrigée** (`athlete-audit.ts`) : quand le bassin passait à l'envers, l'audit
  retournait son repère. Il annonçait alors 145° de flexion de hanche et 157° de flexion du tronc
  qui n'existaient pas. Les autres défauts étaient réels.
- **La chute part de la dernière posture dessinée.** Avant, le skieur passait d'une image à l'autre
  de sa posture de course à celle de la chute : la tête sautait de 36 à 47 cm. Le tronc quitte
  maintenant sa posture en 0,5 s (`FALL_EASE`). Genoux et bras repartent de leur place précédente,
  et le bassin revient peu à peu (`FALL_BACK`).
- Ces deux durées sont réglées à l'œil et à la mesure, sans source publiée.

| 24 chutes, 60 images/s | Avant | Après |
|---|---|---|
| Chutes avec au moins un défaut (audit corrigé) | 11 | 0 |
| Plus grand bond d'une articulation, vu du bassin (chute après 2 s de ski) : SL / GS / SG / DH | 28 / 47 / 36 / 47 cm | 8 / 10 / 9 / 9 cm |
| Calcul du skieur par image pendant une chute, médiane | 0,2 à 0,8 ms | 0,4 à 1,0 ms |

Les six chutes de chaque discipline : panneau, piquet, faute de carre, réception, filet, et faute de
carre après 2 s de ski. Le montage d'essai du filet plaçait le skieur plusieurs mètres hors piste en
géant et en descente. Il le place maintenant contre le filet.

![Chute en géant, avant et après](jalon5/chute-geant-suite.jpg)
![Chute en slalom, avant et après](jalon5/chute-slalom-suite.jpg)

![Chute à la réception, avant et après](jalon5/landing-03-fall.jpg)

## Tests

### Nouveaux

- `tests/collisions-jalon5.test.ts` (9 tests) :
  - détection de l'enfourchement (entre les pieds, à côté, piquet encore devant, en saut) ;
  - porte de vitesse : chute à 10, 18, 26 et 34 m/s sur toute la largeur des fixations ;
  - porte de slalom : pas de chute, porte manquée ;
  - classement : une seule porte manquée, même après le passage du centre ;
  - frôlement à 2 cm à 60 cm, 8 à 36 m/s : jamais de chute, moins de 2 % de vitesse perdue ;
  - glissade : μg + traînée sur le plat, glace et neige profonde ;
  - g (sin θ − μ cos θ) − traînée sur 10 à 35°, à O(dt) près ;
  - repos dans le cône de frottement, reprise au-delà jusqu'à la vitesse limite théorique ;
  - pas d'inversion par le frottement.
- `tests/browser/collision-v4.spec.ts`, nouveau test : audit anatomique du corps pendant
  30 s pour les 5 causes de chute (banderole, piquet, carre, réception, limite de piste) ;
  aucune articulation hors amplitude, aucun segment dans la neige, les skis ou le corps.

### Défaut trouvé par un test existant

`tests/browser/force-contact.spec.ts`, « the released body and both retained boots stay connected
through a side fall », non modifié, a échoué en CI sur le premier commit de ce jalon : la cheville
gauche était à 8,7 cm de sa cible pour une limite de 3 mm. Le bassin était dessiné à 0,25 m de la
chaussure, plus près que ne le permet le genou plafonné à 134,5° (0,35 m). Le rendu a été corrigé
(voir les deux premiers points de « Les pieds restent dans les chaussures ») : l'écart est
maintenant nul sur les 250 pas de la chute.

### Modifiés, et pourquoi

Aucune assertion n'est retirée.

- `collision-v4.test.ts`, « upgrades an earlier light touch to a critical intrusion » : le premier
  passage, censé être un contact léger, se faisait à x = 3,65 m. Le pied droit était alors à
  3,842 m, au-delà du piquet (3,80 m) : le piquet passait entre les pieds. C'est un enfourchement
  selon la règle FIS, donc une chute. Le passage est déplacé à 3,55 m, pied droit à 6 cm du piquet.
  La suite du test (intrusion critique dans la banderole) est inchangée.
- `collision-v4.test.ts`, « slides, ignores controls… » et « cannot cross the curved safety
  boundary… » : ils attendaient l'arrêt avant 9 s et 8 s, ce qu'imposait l'arrêt forcé supprimé.
  Ils simulent maintenant jusqu'à l'arrêt, au plus 30 s. Toutes les assertions (abandon, temps,
  replay, filet jamais franchi, impact secondaire) sont conservées.
- `tests/browser/collision-v4.spec.ts` : même changement (au plus 30 s au lieu de 8 s fixes).

### Échecs connus (identiques à la base, valeurs changées)

Les 5 tests qui échouent sur la base échouent toujours. Ce sont les descentes du pilote d'essai
sur les tracés mesurés (SL, GS) et le saut de Wengen, déjà expliqués dans les PR 99 et 100.

| Test | Base | Après | Raison |
|---|---|---|---|
| SL plafonné à 7 m/s | 57/64 | 55/64 | le pilote enfourche 11 piquets ; trajectoire modifiée |
| SL plafonné à 8 m/s | 45/64 | 51/64 | 6 enfourchements ; trajectoire modifiée |
| GS course | 42/53 | 4/53 | le pilote passe la porte 5 (id 4) à 16,3 m/s avec un pied de chaque côté du piquet : chute |
| GS plafonné à 18 m/s | 47/53 | 4/53 | même enfourchement |
| Saut de Wengen | 25/27 | 25/27 | inchangé |

Le pilote d'essai (`race-line-driver.ts`) passait déjà trop près des piquets intérieurs. Avant ce
jalon, son enfourchement en GS était compté comme une porte passée. Le corriger relève du
pilote, pas de la règle.

## Vérifier

- Tests : `npm test` et `npx playwright test tests/browser/collision-v4.spec.ts`. En local sans
  ffmpeg, la vidéo de ce fichier ne peut pas être enregistrée : lancer une copie avec
  `video: "off"`.
- Banc : `DIAG=1 FALL_SECONDS=60 OUT=bench.json npx vitest run tests/diag-collisions.test.ts`.
  Il écrit les passages de portes de la descente pilotée, le balayage à côté d'un piquet, les
  chutes et, pour les chutes de type carre, la trace seconde par seconde (`slides`).
- Audit d'une chute dans le navigateur (développement) : `__ski.auditCrash(cause, ticks, stride)`.

## Limites

- Le corps qui glisse est un point avec une posture dessinée, pas un ensemble de segments
  rigides. Les rebonds, les rotations du corps et les chocs d'un membre ne sont pas simulés.
- μ vient d'extraits de l'article de Nachbauer et al. ; la modulation glace/neige profonde et
  la surface de traînée du corps allongé sont des estimations.
- Une fois au sol, le corps glisse presque sans bouger : il ne roule pas et ne se débat pas.
- Les cinq montages d'essai lancent la chute en moins de 0,1 s (sauf deux en slalom). L'enchaînement
  avec la posture de course n'est donc testé que par la chute après 2 s de ski.
- Les filets ne se déforment pas. Ils retiennent le corps par une perte fixe de vitesse
  tangentielle à chaque contact. *Corrigé le 28 décembre 2026 : [filets souples](FILETS_SOUPLES.md).*
- La masse du panneau (0,3 kg) est estimée.

## Fichiers

- `src/game/poles.ts` : `straddledPole`, enfourchement dans `PoleSimulation.update`,
  suppression de la chute par proximité.
- `src/game/race.ts` : `registerStraddle`.
- `src/game/crash-slide.ts` : glissade physique (`slideVelocity`, `suitFriction`,
  `SUIT_SNOW_FRICTION`, `LYING_BODY_DRAG_M2`).
- `src/game/physics.ts`, `src/game/crash.ts` : suppression de l'arrêt forcé à 8 s.
- `src/render/athlete.ts` : corps au sol, genou plafonné, `solveLeg` ; `dump` (diagnostic).
- `src/render/athlete-audit.ts` : `hipAngles` exporté, nom du segment dans la neige.
- `src/main.ts` : enfourchement dans la boucle de jeu, `__ski.auditCrash` et `__ski.dumpRig`
  (développement seulement).
- `tests/collisions-jalon5.test.ts`, `tests/diag-collisions.test.ts` (nouveaux) ;
  `tests/collision-v4.test.ts`, `tests/browser/collision-v4.spec.ts` (modifiés).
- `docs/jalon5/` : captures avant/après et mesures.
