# Changer d’appui en ski alpin

## À essayer en entraînement

Activer « Télémétrie des carres », choisir « Directe » ou « Manuelle sans anticipation » dans Commandes, puis Entraînement. En vue poursuite, amorcer un virage à gauche. Le ski droit devient normalement le ski extérieur. Appuyer à droite avant de relâcher la touche gauche. La dernière direction pressée l’emporte, y compris avec des touches reconfigurées. Relâcher cette dernière redonne la main à celle qui reste enfoncée. Un passage au stick ou à la souris annule la consigne mémorisée du clavier. Deux pressions opposées sur l’écran tactile ou la croix directionnelle conservent le neutre.

Sous le chrono, la barre orange indique le pied chargé à plus de 55 %. Le nombre central donne la force normale totale moyenne en newtons. Les pourcentages utilisent les forces intégrées sur huit pas, soit 67 ms, du point de vue du skieur. À cap nul, sa gauche correspond à +X, donc à `normalForceRight` dans le repère du solveur. Un faible appui total (≤ 15 N) vide l’historique. « EN VOL » nécessite aussi plus de 10 cm de hauteur. Sinon « SANS APPUI » évite de déduire une répartition fictive. Les mesures brutes restent disponibles à chaque pas.

Le panneau est masqué en course chronométrée, replay, chute, décompte et sur les petits écrans (largeur ≤ 760 ou hauteur < 520 pixels CSS). Les libellés sont traduits en anglais. Le reste du HUD reste partiellement en français.

[Avant](commercial/appuis-avant.png) · [Après](commercial/appuis-apres.png) · Chromium, WebGL2 en rendu logiciel, 1 280 × 720, réglage faible. À Cortina, 47 pas à partir de z = 176 m, vitesse initiale 21 m/s, commande fixe +0,79. Cette scène de contrôle fige le jeu et entre la consigne directement dans le solveur pour comparer uniquement l’affichage. La jauge donne 35 % à gauche, 65 % à droite et 895 N. Les deux erreurs de cible des chevilles affichées sont inférieures à 0,001 mm sur cette pose. Ce point de contrôle ne valide pas toute l’animation. Le compteur FPS à l’arrêt ne mesure pas la performance.

## Modifications du contrôleur

- `src/game/input.ts` conserve l’ordre réel des pressions. Les événements de répétition ne changent pas cet ordre.
- `src/game/player-steer.ts` accélère la libération de l’ancienne consigne en contre-braquage explicite. La montée sur la nouvelle carre conserve sa rampe. Le plafond de relâchement du SL reste à 40 unités par seconde. Sans ce plafond, le pire transfert manuel de la première série passait de 56 à 89 pas en SL.
- `src/game/athlete/dynamics.ts` calcule l’effort que demandent les deux genoux. Près de la verticale, lorsque la rotation du corps et la consigne vont dans le même sens, le skieur anticipe le retard musculaire. Il peut redistribuer jusqu’à 6 % de l’effort demandé. La somme des parts vaut un. Le calcul du contact conserve le dernier mot.
- En SL uniquement, le skieur peut fléchir pendant que les skis passent sous le bassin. Entre 1 et 2,5 rad/s de roulis, il réduit graduellement la poussée vers le minimum existant. Cette réduction s’annule à la verticale. La même stratégie appliquée à toutes les disciplines retardait certains transferts de 24 pas en SG. Ces paramètres sont des réglages de simulation.
- Freinage, impulsion, phase de poussée avec les bâtons et vol désactivent cette anticipation des appuis. Aucun changement de position forcé, de coefficient d’adhérence, de chronométrage ou de règle de porte. Le mode de carre dosée et le pilote automatique gardent leur réglage. La conduite assistée partielle peut utiliser l’intention du joueur quand les directions concordent.
- `src/game/ski-loads.ts` reçoit les données à 120 Hz. `src/main.ts` transmet la lecture à `src/ui/ui.ts` au rythme du HUD. Aucune valeur lissée ne retourne dans la physique ni dans les sauvegardes.

## Mesures comparées du 29 décembre 2026

[Les 320 paires en CSV](transfert-appui-120hz.csv) comparent la branche après la reprise des ombres de main (`dc83df3`) au contrôleur `426e6a9`. Simulations déterministes sur les terrains mesurés du jeu, avec les skis de la discipline. Les répétitions entre ciel clair et couvert peuvent reproduire la même neige. Les résultats décrivent ces scénarios, sans portée statistique sur les joueurs réels.

Première série de 192 essais à z = 125 m. Chaque épreuve combine deux vitesses de départ en m/s (SL 8 et 13, GS 13 et 19, SG 17 et 25, DH 21 et 30), deux sens, deux modes, trois météos et deux possibilités de freinage pendant les 65 premiers pas. La commande est inversée sans frein pendant les 96 pas suivants. La vitesse et le cap évoluent librement. Sept essais commençaient déjà avec l’appui du nouveau côté et ne mesurent donc pas un changement d’appui. Les 185 comparaisons restantes donnent les moyennes suivantes, avant → après.

| Épreuve | Cas | Consigne (ms) | Carre (ms) | Transfert (ms) | Courbure (ms) | Vitesse à +0,6 s (m/s) |
|---|---:|---:|---:|---:|---:|---:|
| SL | 44 | 33 → 33 | 157 → 157 | 313 → 275 | 166 → 165 | 11,41 → 11,85 |
| GS | 45 | 58 → 33 | 215 → 198 | 233 → 215 | 204 → 186 | 17,49 → 17,44 |
| SG | 48 | 58 → 33 | 241 → 228 | 364 → 333 | 244 → 235 | 22,72 → 22,74 |
| DH | 48 | 58 → 33 | 233 → 221 | 365 → 335 | 254 → 246 | 24,72 → 24,74 |
| Ensemble | 185 | 52 → 33 | 213 → 202 | 320 → 291 | 218 → 210 | 19,28 → 19,38 |

Le transfert arrive plus tôt dans 153 cas, au même pas dans 27 et plus tard dans 5. Les 5 retards concernent le SL. La moyenne des pics de glissement reste à 5,03 m/s. Le pic de force maximale en SL passe de 4,91 à 3,31 fois le poids. En GS, il monte de 4,46 à 4,69 fois le poids. Examiner ces pics avec les postures et le dévers avant de retoucher les forces.

### Vérification sur quatre autres portions de Planai

128 essais à z = 55, 200, 350 et 460 m, par temps clair et neigeux. Huit départs sans ancien appui et une inversion initialement absente sur la fenêtre de 800 ms sont exclus des moyennes appariées. Dans les 119 autres, le transfert moyen passe de 350 à 300 ms, avec 70 plus rapides, 16 identiques et 33 plus lents. La courbure s’inverse en moyenne en 165 ms contre 163 ms auparavant. L’amélioration des charges ne garantit donc pas une trajectoire plus réactive sur chaque pente.

Sur les 320 essais, la charge **totale** tombe sous 2 % du poids dans 24 scénarios avant, aucun après. Un seul ski peut toujours se délester. Aucun accident détecté sur ces fenêtres courtes. Pour les 304 inversions comparables, le délai moyen passe de 332 à 294 ms. 223 sont plus rapides, 43 identiques et 38 plus lentes. Le plus grand retard est de 14 pas (117 ms) en SL manuel à 8 m/s avec frein avant inversion, à z = 55 m, par temps clair. Sur les 22 inversions comparables à 8 m/s dans ce mode avec frein préalable, 16 ralentissent. C’est la prochaine limite à traiter.

### Reproduire et lire les données

```sh
npx vitest run tests/transfert.test.ts tests/ski-loads.test.ts
MEASURE_TRANSFERS=1 npx vitest run tests/transfert.test.ts
CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e -- tests/browser/transfert.spec.ts
```

La première commande sélectionne 32 scénarios de changement d’appui. La deuxième écrit les 320 résultats dans `test-results/transferts-*.json`. Conserver les JSON avant la prochaine exécution de Playwright, qui nettoie son répertoire de résultats. Pour recalculer la référence, lancer le même banc sur une copie de `dc83df3`, en séparant la collecte des assertions de non-régression de la nouvelle version. Les fichiers contiennent des grandeurs du jeu.

- Les clés `d, z, mode, speed, sign, weather, brake` identifient le scénario. +1 indique un premier virage à gauche. `old` est l’excès de charge en N sur l’ancien extérieur juste avant inversion, arrondi à l’unité.
- `cmd, edge, transfer, curve` comptent les pas à 120 Hz jusqu’au premier de quatre pas consécutifs du nouveau côté. Les deux premiers suivent le signe de la commande et de l’angle. Le transfert requiert un écart de force supérieur à 10 N. La courbure demande une accélération horizontale normale à la vitesse supérieure à 0,35 m/s². Une case vide indique qu’aucun événement durable n’a été observé.
- `exitSpeed` donne la vitesse horizontale à +0,6 s. `peak` et `slip` retiennent les maxima sur 96 pas, respectivement en multiples du poids et en m/s. `loss` compte les pas sous 2 % du poids. Le seuil de mesure est indépendant de l’affichage.
