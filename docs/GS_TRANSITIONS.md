# Géant : changements de carre et tracés techniques — 19 décembre 2026

Objectif du jalon 1 : que les portes du géant (Adelboden, 53 portes) soient
franchissables à vitesse de course, sans assistance et sans tirer le skieur vers
les portes. La physique reste à pas fixe de 120 Hz. Le super-G et la descente ne
changent pas : leur profil et leurs tracés sont identiques à `main`.

## Diagnostic

L'analyse de la PR n° 106 (`claude/jalon1-diagnostic-gs`, section 8) trouvait
trois causes à l'échec du GS mesuré :

1. **Changement de carre trop lent.** Le profil GS utilisait les réglages neutres
   du super-G. Le banc `tests/gs-transition.test.ts` mesure un changement de
   carre complet sur neige plate. Sur `main`, l'ancienne carre se libérait en
   217 à 233 ms, la nouvelle était posée à 85 % en 417 à 425 ms et un cap de
   40° demandait 1,33 à 1,45 s. En course, un changement de carre de géant prend
   0,3 à 0,4 s.
2. **Le traceur supposait des skis plus accrocheurs que ceux du jeu.**
   `course-setter.ts` bornait le décalage latéral des portes par une charge de
   virage de 2,5 g (GS) et 2,8 g (SL), des valeurs de Coupe du monde. Les skis
   simulés tiennent environ 1,8 g braqués à fond en régime établi
   (`steer-response-table.ts` : 1,78 g à 20 m/s, 1,80 g à 28 m/s). Certaines
   portes demandaient donc un virage que le skieur ne peut pas tenir.
3. **La pente latérale était ignorée.** Près de l'arrivée d'Adelboden (portes
   47-48), le terrain a 40 % de dévers. Un virage vers l'amont doit aussi
   retenir la composante de la pente qui tire vers l'aval. Braqué à fond, le
   skieur ne remontait pas et manquait la porte 48.

Le départ était lui aussi trop mou : 4,3 km/h à la fin des poussées de bâtons.

## Changements physiques (GS seulement)

Les champs sont ceux introduits pour le slalom dans
`src/game/discipline-physics.ts` (voir [SLALOM_NERVOSITE.md](SLALOM_NERVOSITE.md)).
Le géant prend des valeurs intermédiaires entre le super-G (neutre) et le slalom.

| Champ | GS avant | GS après | SL | Effet |
|---|---|---|---|---|
| `edgeRate` | 1 | 2 | 3 | Vitesse de roulis des skis |
| `edgeBrake` | 0 | 10 N·m·s | 16 | Fin du changement de carre sur l'angle voulu, pas sur la butée |
| `bankRate` | 1 | 2 | 2,6 | Vitesse de bascule du corps |
| `bankLead` | 0 | 1 | 1 | La bascule suit la consigne, pas l'accélération mesurée |
| `kneeFloor` | 0 | 0,35 | 0,45 | Flexion minimale de la jambe extérieure pendant la bascule |
| `retraction` | 0 | 0,35 | 0,5 | Retrait de la jambe libérée |
| `startPush` | 1 | 1,7 | 1,7 | Force des poussées de départ |

La réponse en régime établi ne change pas : braqué à fond, le ski de GS tient
toujours environ 1,8 g. La table `steer-response-table.ts` a été régénérée
(`GENERATE=1 npx vitest run tests/steer-response.test.ts -t "is measured"`). Les
lignes GS bougent de 1 à 3 % ; les lignes SL bougent de 0,01 à 0,02 m/s², ce
qui correspond au bruit de génération.

### Banc de changement de carre (neige plate, braquage à fond)

Braquage à fond d'un côté jusqu'à 20° de cap, puis de l'autre côté jusqu'à 20°
au-delà du cap de départ. Temps en millisecondes.

| Vitesse | Libération avant → après | Carre à 85 % avant → après | Cap de 40° avant → après |
|---|---|---|---|
| 12 m/s | 225 → 158 | 425 → 342 | 1450 → 1242 |
| 16 m/s | 217 → 150 | 417 → 342 | 1375 → 1108 |
| 20 m/s | 225 → 158 | 417 → 350 | 1333 → 1183 |
| 24 m/s | 233 → 167 | 417 → 375 | 1425 → 1308 |

La pression sur le nouveau ski extérieur ne descend pas sous 0,55 poids du corps
(seuil du test : 0,45).

### Départ

Mesures dans le navigateur (`window.__ski`), poussées de bâtons puis position de
recherche de vitesse, sans braquer.

| Mesure | Avant | Après |
|---|---|---|
| Vitesse à la fin des poussées | 4,3 km/h | 13,8 km/h |
| Temps pour arriver à 6 m de la porte 1 | 5,04 s | 3,78 s |
| Vitesse à 6 m de la porte 1 | 23 km/h | 23 km/h |

![Départ du GS avant/après](references/gs-transitions/gs-depart-avant-apres.jpg)

## Tracés techniques (SL et GS)

`course-setter.ts` calcule maintenant le rayon minimal d'une porte avec
`turnRadius()` : vitesse attendue au carré divisée par la charge de virage
permise, moins la pente latérale :

```
rayon = max(minRadiusM, v² / ((aMaxG − deversLoad · |dévers| / √(1 + dévers²)) · g))
```

Le terme de dévers est activé seulement pour le SL et le GS (`deversLoad: 1`).
Le super-G et la descente gardent `deversLoad` à 0 et leurs charges de Coupe
du monde, si bien que leurs tracés sont identiques à `main` (vérifié : DH 27/27
inchangé, tests de géométrie du super-G inchangés).

Pour le SL et le GS, `aMaxG` passe à 1,6 g, soit environ 90 % de ce que les skis
simulés tiennent braqués à fond. Le tracé reste conforme aux règles FIS
vérifiées par `tests/trace-fis.test.ts` (rayon SL > 3,5 m, accélération
latérale < 3 g à 85 % de la vitesse moyenne, nombre de changements de
direction). [TRACAGE_COUPE_DU_MONDE.md](TRACAGE_COUPE_DU_MONDE.md) est à jour.

![Tracé du GS avant/après](references/gs-transitions/trace-gs-avant-apres.jpg)

Rayon minimal de la ligne de course du GS : 14,3 m → 19,2 m. Longueur de la
ligne : 1389 m → 1296 m.

### Valeurs essayées

Le pilote de ligne de course (`race-line-driver.ts`) donne des résultats très
sensibles au tracé : un petit changement déplace des portes et le pilote peut
échouer plus tôt. Ce tableau donne le nombre de portes franchies par le pilote
(course libre / vitesse plafonnée à 18 m/s) sur 53, avec le profil GS final.

| `aMaxG` | Sans dévers | Avec dévers |
|---|---|---|
| 2,5 | 8 / 17 | 21 / 21 |
| 2,2 | — | 42 / 42 |
| 2,0 | 24 / 24 | 48 / 18 |
| 1,9 | — | 47 / 47 |
| 1,8 | 51 / 51 | 47 / 51 |
| 1,7 | 15 / 15 | 45 / 47 |
| **1,6** | 50 / 48 | **15 / 53 (valide)** |
| 1,5 | 52 / 52 | 29 / 51 |
| 1,4 | 52 / 52 | — |

1,6 g avec dévers est la seule combinaison qui donne une manche valide. Pour le
SL, la même règle donne 59 / 55 portes (plafond 7 / 8 m/s) contre 52 / 49 sur
`main`. Elle a été gardée pour que SL et GS suivent la même règle.

## Résultats

| Manche du robot (`tests/measured-courses.test.ts`) | `main` | Cette branche |
|---|---|---|
| SL plafonné à 7 m/s | 52 / 64 | 59 / 64 |
| SL plafonné à 8 m/s | 49 / 64 | 55 / 64 |
| GS course libre | 4 / 53 | 15 / 53 (chute sur piquet, porte 15) |
| **GS plafonné à 18 m/s** | 4 / 53 | **53 / 53, manche valide en 85,28 s, 65 km/h max** |
| DH plafonnée à 20 m/s | 27 / 27 | 27 / 27 (129,55 s) |
| DH plafonnée à 22 m/s | 27 / 27 | 27 / 27 (121,72 s) |

Tests unitaires : 4 échecs, 387 réussis, 9 ignorés (400). Sur `main` : 5 échecs,
380 réussis, 9 ignorés. Les 6 tests de `gs-transition.test.ts` sont nouveaux et
passent. Les tests navigateur (23 cas Playwright) passent.

## Test modifié

`tests/slalom-nervosite.test.ts` vérifiait que le profil du slalom restait
confiné au slalom : GS, SG et DH devaient garder des valeurs neutres. Ce jalon
donne volontairement un profil propre au géant. Le test vérifie maintenant que
le **super-G et la descente** restent neutres. Le comportement du GS est fixé par
`tests/gs-transition.test.ts` (temps de changement de carre, pression minimale,
réponse en régime établi d'au moins 1,7 g et poussée de départ plus forte que
celle du super-G). Ce n'est pas un test assoupli pour passer : sa règle a
changé.

## Limites

- La manche GS en course libre chute sur le piquet de la porte 15 : le pilote
  arrive à 20 m/s dans un mur de 29°. Le pilote est un outil de test ; il ne
  freine pas avant les passages raides.
- À basse vitesse, le ski de GS tourne peu (1,6 m/s² à 6 m/s braqué à fond). Le
  pilote passe en pivot seulement sous 6 m/s.
- SL : il manque encore 5 à 9 portes, groupées dans les combinaisons
  (portes 26-28 et 42-44).
- Le saut de Wengen (25 portes sur 27) n'est pas traité ici.
- Les résultats du pilote changent beaucoup avec le tracé ; seul un essai par
  un joueur dira si le GS est agréable à skier.
