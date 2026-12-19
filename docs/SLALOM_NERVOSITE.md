# Slalom : vitesse, nervosité et fluidité — 19 décembre 2026

Objectif : un slalom rapide et nerveux, contrôlable sans assistance (0 %), sans
accélérer le temps de simulation ni tirer le skieur vers les portes. La physique
reste à pas fixe de 120 Hz. Tous les réglages physiques sont propres au slalom :
GS, SG et DH gardent des valeurs neutres. Un test le vérifie.

## Diagnostic (cause du « temps mort »)

Le bout de vidéo de la partie (Planai, 64 portes) montrait 18 à 29 km/h et un changement de carre
qui traînait. Le banc `tests/slalom-nervosite.test.ts` mesure un changement de
carre complet sur neige plate, à vitesse tenue, braquage à fond. Sur `main`, il
montrait trois causes :

1. **La bascule du corps était plafonnée à environ 2 rad/s.** Le moteur articulaire
   `JOINT.bank` (195 N·m, amortissement 94 N·m·s) a une vitesse terminale
   `couple max / amortissement`. Une bascule de ±0,78 rad prenait au moins 0,4 s.
2. **La consigne d'inclinaison attendait la force de la neige.** Elle suivait
   l'accélération latérale mesurée. Or la neige ne pousse qu'une fois la carre
   posée, et la carre attend le corps. Le nouveau ski extérieur n'était chargé
   qu'après 450 ms environ.
3. **La carre était lente à s'inverser.** Le moteur de carre plafonnait à
   5,3 rad/s, soit au moins 0,43 s pour passer de −65° à +65°.

Accélérer naïvement la bascule tendait la jambe extérieure jusqu'à la butée
(3° de flexion). La pression tombait alors à 0,13 poids du corps à l'entrée du
virage. Le ski partait en dérapage.

Au départ, sur le replat de Planai (0° pendant 2,5 s), les deux poussées de
bâtons ne donnaient que 4,3 km/h au bout d'une seconde.

## Changements physiques (slalom seulement)

Les nouveaux champs de `DisciplinePhysics` sont dans `src/game/discipline-physics.ts` :

| Champ | SL | Autres | Effet |
|---|---|---|---|
| `edgeRate` | 3 | 1 | Plafond de couple du moteur de carre : vitesse de roulis des skis plus élevée, même raideur. |
| `edgeBrake` | 16 N·m·s | 0 | Freinage actif proportionnel à la vitesse du roulis (`drive(..., anticipation)`), pour que la carre ne cogne pas la butée de 72°. |
| `bankRate` | 2,6 | 1 | Plafond de couple de la bascule : croisement en ~0,35 s. |
| `bankLead` | 1 | 0 | Le corps s'incline vers l'arc que la carre posée va tailler, `atan(carveLateral(v, carre)/g)`, au lieu d'attendre la force de la neige. |
| `kneeFloor` | 0,45 rad | 0 | Flexion minimale du genou extérieur. |
| `retraction` | 0,5 rad | 0 | Flexion supplémentaire au croisement (« cross-under »), qui disparaît avec \|bascule\|/0,78. Les jambes passent sous un buste stable. |
| `startPush` | 1,7 | 1 | Réaction maximale des bâtons au départ : 289 N au lieu de 170 N. Les mesures de poussée simultanée en ski de fond donnent 200 à 400 N par bâton. |

`carveLateral(v, carre, R)` (dans `dynamics.ts`) donne `min(v²/(R·cos carre), 0,89·g·tan(carre + atan μ))`.
C'est le même plafond que celui de la plateforme de carre.

Aucune force n'est ajoutée au centre de masse. Seules la vitesse et l'anticipation
des articulations changent. Les virages établis sont presque inchangés. La table
`steer-response-table.ts` a été régénérée (`GENERATE=1`) et seules les lignes SL
bougent : à 11 m/s braquage à fond, 16,82 → 16,33 m/s². La limite d'environ 1,8 g
est conservée.

## Mesures avant / après

Banc `tests/slalom-nervosite.test.ts` (neige plate, vitesse tenue, braquage à
fond, cap de −25° à +25°). La même version du banc a tourné sur `main`.

| Vitesse | Réaction (ticks) | Libération de l'ancienne carre | Cap 50° | Pression mini (0–0,4 s) |
|---|---|---|---|---|
| 8 m/s (29 km/h) | 3 → 2 | 208 → **125 ms** | 1475 → **1208 ms** | 0,93 → 0,63 |
| 11 m/s (40 km/h) | 1 → 2 | 233 → **133 ms** | 1267 → **942 ms** | 0,77 → 0,67 |
| 14 m/s (50 km/h) | 1 → 2 | 233 → **142 ms** | 1367 → **1025 ms** | 1,08 → 0,64 |
| 17 m/s (61 km/h) | 2 → 2 | 233 → **158 ms** | 1383 → **1158 ms** | 1,02 → 0,64 |

- **Réaction physique** : 1 à 3 ticks de 8,3 ms. L'objectif de 1 à 2 ticks est atteint.
- **Libération de l'ancienne carre** : 125 à 158 ms, contre 208 à 233 ms avant.
  L'objectif de 60 à 100 ms n'est pas atteint. En dessous, la carre heurtait sa
  butée et le skieur décrochait.
- **Changement complet de carre** : pendant la mise au point, le nouveau ski
  extérieur atteignait 85 % de sa carre (environ 56°) en 175 à 200 ms, contre
  670 à 740 ms avant. L'objectif de 150 à 250 ms est atteint. La charge passe
  sur le nouveau ski en 280 ms environ, contre 450 ms avant.
- **Pression au croisement** : environ 0,65 poids du corps. C'est l'allègement
  normal d'un croisement par flexion. Il n'y a plus de chute à 0,13.

Départ de Planai (capture Playwright, ligne droite, mêmes commandes) :

| Instant | Avant | Après |
|---|---|---|
| Fin des poussées (2,5 s après le décompte) | 4,3 km/h | 13,9 km/h |
| +2,0 s | 16,5 km/h | 46,1 km/h |
| +1,5 s | 42,4 km/h | 63,5 km/h |

Pendant la mise au point, la vitesse mesurée 1, 2, 3 et 4 s après l'ouverture
du portillon est passée de 4,3 / 6,4 / 7,8 / 19,6 km/h à 8,0 / 9,1 / 18,0 / 34,2 km/h.

Descente robotisée (`tests/measured-courses.test.ts`, pilote de ligne de course,
limité en vitesse). Ce test échouait déjà sur `main` et échoue toujours :

| Vitesse limite | Portes passées avant | après |
|---|---|---|
| SL 7 m/s | 55 / 64 | 52 / 64 |
| SL 8 m/s | 51 / 64 | 49 / 64 |
| SL 10 m/s (hors suite) | 48 / 64 | 54 / 64 |
| SL 12 m/s (hors suite) | 46 / 64 | 47 / 64 |
| GS, GS 18, DH 20, DH 22 | 4, 4, 27, 27 | identiques |

Ce pilote suit la ligne en fonction de la réponse de l'ancien ski. Ses résultats
sont chaotiques : un écart de quelques centimètres sur une porte change toute la
suite. Il ne mesure donc pas la jouabilité. Les deux tests SL n'ont pas été
modifiés.

## Commandes : sensibilité selon la vitesse

`src/game/steer-shaping.ts` agit à l'entrée du joueur. Il ne lit que les touches
et la vitesse du skieur : il ignore les portes, la ligne et le terrain, et ne
braque jamais seul. Ce n'est pas une assistance.

- **Clavier** : à l'appui, la commande vaut 72 % du braquage à 8 m/s, et 48 % à 20 m/s ou plus.
  Elle atteint 100 % après 100 ms de touche tenue. Une touche effleurée donne
  donc une petite correction, une touche tenue la carre entière. Un changement
  de côté repart immédiatement de cette fraction. Gauche-droite-gauche n'accumule
  aucun retard.
- **Appuis simultanés en SL**. Le dernier appui directionnel encore maintenu
  l'emporte au clavier et sur l'écran tactile. Si le joueur maintient gauche,
  puis enfonce droite, il tourne à droite dès la prochaine lecture de l'entrée.
  S'il relâche droite en maintenant gauche, la gauche redevient active. Un
  événement de répétition automatique ne change pas cet ordre.
- **Manette** : la courbe `|x|^(1+0,7·haute vitesse)` adoucit le centre du stick
  à grande vitesse. Le stick poussé à fond donne toujours le braquage complet.

## Sensation de vitesse

- **Caméra de poursuite SL** (`engine.ts`) : distance 3,55 m + 0,03 m par m/s (25 m/s
  au plus), au lieu de 4,65 m + 0,028 m par m/s, et hauteur 2,15 m au lieu de 2,6 m.
  À 65 km/h, le skieur paraît environ 20 % plus grand. Les deux portes suivantes
  restent visibles au-dessus de lui.
- **Champ de vision** : `SLALOM_FOV` (base 50°, jusqu'à +13°, échelle de 14 m/s).
  La plus grande partie de l'élargissement arrive avant 40 km/h, car en slalom
  les piquets défilent tout près de la caméra.
- **Vibrations** : `cameraShake(..., heave)` ajoute quelques millimètres selon la
  vitesse verticale de la suspension. Les bosses du terrain se ressentent donc,
  davantage à grande vitesse.
- **Flou périphérique** (`src/render/speed-blur.ts`, `#speed-blur`) : un flou de 3 px
  sur la bordure seulement, grâce à un masque radial. Le centre de l'écran, avec
  le skieur et les portes, reste toujours net. Le flou commence à 36 km/h et
  atteint au plus 0,55 d'opacité à 86 km/h. Il se désactive dans le lobby
  (Graphismes › Flou de vitesse) ou en course (Réglages › Flou de vitesse en
  bordure). Il est coupé en qualité « basse », en pause, au replay et après une chute.
- **Son des carres** : `audio-mix.ts` reçoit la pression de la neige. Le son de
  carving monte (×0,55 à ×1,5) et s'éclaircit (+260 Hz par poids du corps) quand
  la pression monte. Sans mesure de pression, le mixage reste celui d'avant. Le
  vent suivait déjà la vitesse.
- Les gerbes de neige projetées vers l'arrière et le défilement des textures
  existaient déjà (`effects.ts`, pas modifiés).

## Fluidité et latence

- La physique reste à 120 Hz fixes (`FixedClock`). L'affichage n'est pas bridé :
  il suit `requestAnimationFrame`, donc 60, 120 ou 144 Hz selon l'écran.
- Les périphériques sont lus à chaque image. En SL, la progression du braquage
  est recalculée à chaque pas de 1/120 s avec la vitesse du moment. Une image
  sans pas de physique ne fait pas progresser le braquage.
- En SL, un appui gauche ou droite au clavier ou au tactile peut commencer
  et finir entre deux pas de physique. Le jeu garde le dernier de ces appuis
  et arrondit sa durée au nombre de pas le plus proche, entre 1 et 4 pas
  (8 à 33 ms). Un appui déjà pris en compte par la physique ne se répète pas.
  Une autre direction, l'annulation du geste, la pause ou le redémarrage
  l'effacent. Un appui relâché depuis plus de 100 ms expire pour éviter un
  virage tardif après un blocage de l'affichage.
- **Interpolation du rendu** : jusqu'ici, seules les positions x et z étaient
  interpolées entre les deux derniers pas de 120 Hz. Désormais, le cap, la carre,
  la télémétrie des skis et la pose de l'athlète le sont aussi
  (`interpolateSkiTelemetry`, déjà utilisé par le replay). Sur un écran à 144 Hz,
  le skieur ne saute plus d'un pas de physique à l'autre.
- Les performances n'ont pas été mesurées sur un vrai GPU. Le conteneur rend
  avec SwiftShader, à environ 5 images/s, ce qui ne dit rien des performances réelles.

## Objectifs de vitesse : ce que la physique permet

- Les skis de SL tiennent environ 1,8 g en virage coupé établi. Le virage le plus
  serré de la ligne d'entraînement de Planai a un rayon de 5,9 m. Coupé
  parfaitement, il se prend donc à environ 37 km/h, ce qui correspond à
  l'objectif des sections techniques (30 à 40 km/h).
- En ligne droite sur la pente de Planai, le skieur atteint 63,5 km/h environ
  4 s après le départ.
- Les 40 à 55 km/h des sections normales sont plausibles d'après ces deux
  mesures, mais aucun joueur humain ne l'a encore vérifié.

## Tests

- `tests/browser/slalom-input.spec.ts` vérifie la priorité au dernier appui
  et rejoue trois virages gauche-droite-gauche sur la Planai sans assistance.
  Chaque touche est maintenue un tiers de seconde. Les appuis coïncident avec
  des limites d'image communes aux cinq cadences simulées. À 24, 30, 60, 120
  et 144 Hz, les positions, les vitesses et les angles de carre sont identiques
  à la fin de chaque appui. Sur `7a0d9b4`, l'écart maximal de position sur
  l'axe X en fin de séquence était de 42,5 cm.
- Le même test compare un appui de 17 ms entre deux images à 30 Hz avec
  deux pas de direction à 120 Hz. Après 200 ms, la position, la vitesse
  et la carre doivent coïncider. Une nouvelle manche doit rester au neutre.
  `tests/slalom-directions.test.ts` vérifie les durées, les changements
  de commande, l'expiration et l'annulation des contacts tactiles.
- `tests/slalom-nervosite.test.ts` (nouveau) couvre :
  - les délais de réaction, de libération et de changement de cap ;
  - la pression au croisement ;
  - les profils neutres de GS, SG et DH ;
  - la mise en forme des commandes ;
  - le flou, le champ de vision et le son.
- `tests/steer-response.test.ts` : la table régénérée passe.
- Suite unitaire : 5 échecs connus seulement, déjà présents sur `main` (SL
  7 et 8 m/s, GS, GS 18, Wengen 25/27).
- Playwright : 23 tests réussis (anatomie, biomécanique, contact des forces,
  jeu, lobby, cadrage, Super-G, sites mesurés, tactile, départs TV et mobile).

## Limites et suites

- La libération de l'ancienne carre (125 à 158 ms) reste au-dessus de l'objectif
  de 60 à 100 ms.
- La tenue latérale (environ 1,8 g) reste en dessous des 2,8 g prévus par le
  traceur pour la conception du parcours. Les virages les plus serrés imposent
  donc encore de ralentir.
- Les positions des portes de Planai sont estimées (`course-setter.ts`).
- Il faut un essai par un vrai joueur, au clavier et à la manette, pour ajuster
  `TAP_START`, `BUILD_SECONDS`, la caméra et le flou.
- Il faut recaler le pilote robotisé sur la nouvelle réponse du ski de SL.
- Il faut mesurer les images/s sur un vrai GPU en 1080p.

Captures (rendu logiciel, qualité basse, textures CC0 absentes du conteneur) :
- `references/slalom-nervosite/sl-lance-avant-apres.jpg` : même instant après le départ.
- `references/slalom-nervosite/sl-camera-65kmh-avant-apres.jpg` : même position, à 65 km/h.
