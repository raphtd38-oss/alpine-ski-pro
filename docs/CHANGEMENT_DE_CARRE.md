# Changement de carre et aide au pilotage

22 décembre 2026. Ce document explique deux défauts de conduite, leur correction et comment les revérifier.
Le propriétaire les avait décrits ainsi : « des fois il te met une feinte, il tourne pas trop à gauche, il
bloque des fois à tourner ».

## Résumé

| Mesure | Avant | Après |
|---|---|---|
| Slalom : délai du virage opposé, pire cas | 1,36 s | 0,84 s |
| Géant : délai du virage opposé, pire cas | 1,18 s | 0,97 s |
| Slalom : délai moyen | 0,33 s | 0,26 s |
| Géant : délai moyen | 0,45 s | 0,33 s |
| Slalom de Schladming en course libre, pilote de référence | 61/64 portes, 59,6 s | 64/64 portes, 57,2 s |
| Géant d'Adelboden en course libre, pilote de référence | 53/53 portes, 83,2 s | 53/53 portes, 75,8 s |
| Joueurs simulés avec aide : manches sans faute en géant | 0 sur 16 | 16 sur 16 |
| Joueurs simulés avec aide : manches sans faute en super-G | 6 sur 16 | 16 sur 16 |
| Joueurs simulés avec aide : manches sans faute en slalom | 0 sur 16 | 12 sur 16 |

Temps réels : slalom de Schladming, environ 57 s par manche ; géant d'Adelboden, environ 75,6 s
([CARTES_MESUREES.md](CARTES_MESUREES.md)).

Le délai du virage opposé est le temps entre la commande et la moitié de l'accélération latérale établie, sur
neige plate, après un virage à fond de l'autre côté : quatre vitesses, avec et sans freinage, 0,4 ou 0,8 s de
virage, avec ou sans pause.

## Le ski restait à plat, en travers

**Cause.** Un virage freiné fait pivoter les skis en travers. Quand le joueur braquait ensuite de l'autre côté, en
slalom et en géant, trois effets s'additionnaient :
- la nouvelle carre restait à 0° tant que le ski dérapait à plus de 0,3 m/s vers elle ;
- le tronc, encore tourné, retenait les skis en travers ;
- les deux skis s'écartaient l'un de l'autre, et le ski le moins chargé freinait le retour.

Les skis glissaient à plat, jusqu'à 28° en travers, pendant 0,6 à 1,4 s : la commande ne faisait rien.

**Correction** (`src/game/athlete/dynamics.ts`) :
- Comme en super-G et en descente depuis le 19 décembre, la garde contre la prise de carre lit l'angle du
  dérapage et non sa vitesse, pour le ski extérieur.
- `leftover` mesure un dérapage resté du côté de l'ancien virage alors que le joueur braque de l'autre. Tant
  qu'il dure, les jambes tournent les skis à plat, le tronc relâche sa rotation et les hanches gardent les deux
  skis parallèles.

`leftover` ne sert qu'en slalom et en géant. Appliqué au super-G et à la descente, il faisait échouer trois
tests existants (arrivée d'un saut à Wengen, manches de Cortina sans aide) : leur physique ne change donc pas.
La réponse en virage établi ne change pas non plus.

## Le pilote de référence freinait trop tard

Il comptait sur 3 m/s² de freinage partout. Les mesures donnent environ 5 m/s² moins la pente : il ne reste
que 1 m/s² sur le mur à 27° de Schladming. En slalom et en géant, la vitesse prévue compte maintenant la
pente sous chaque mètre de la ligne (`slopeBrake`), et le pilote utilise une plus grande part de la prise :
66 % au lieu de 50 % en slalom, 72 % au lieu de 60 % en géant.

Essais en slalom (36 réglages, freinage 4,8 à 5,2 m/s², part 62 à 68 %, constante de cap 0,45 à 0,55 s) :
64/64 dans 32 cas, 63/64 dans les 4 autres. La descente garde l'ancien calcul : avec le nouveau, certaines
valeurs finissaient dans une banderole.

## L'aide au pilotage roulait trop vite

**Constat.** En super-G, sur 12 joueurs simulés à 0,18 s de retard, 11 finissaient sans aide et 2 seulement avec
l'aide « Débutant ». L'aide visait l'allure du pilote de référence, qui répond sans retard. Un joueur répond
0,2 à 0,3 s plus tard et arrivait trop vite aux portes.

**Correction** (`src/game/pilot-assist.ts`) : aux niveaux « Débutant » et « Intermédiaire », l'aide prévoit une
part de cette allure (`ASSIST_CALM`).

| | Part | Temps avec aide | Valeurs essayées (manches finies ou propres) |
|---|---|---|---|
| Slalom | 0,5 | 85 s | 0,45 : 48/64 · 0,52 : 41/64 · 0,56 : 37/64 · 0,65 : 40/64 |
| Géant | 0,65 | 122 s | 0,57 : 15/16 · 0,65 : 14/16 · 0,74 : 11/16 · 1 : 2/16 |
| Super-G | 0,65 | 110 s | 0,5 : 16/16 · 0,65 : 13/16 · 0,75 : 13/16 · 1 : 6/16 |
| Descente | 1 | 120 s | 0,6 : 15/16 · 0,7 : 13/16 · 1 : 12/16. Avec le joueur de `simulated-player.ts` : 0,6 : 39/48 · 1 : 85/96 |

Les niveaux « Simulation » et « Expert » ne changent pas.

## Proposer l'aide après une manche perdue

Le niveau par défaut reste « Simulation », car seuls ses temps comptent pour les records. Quand une manche sans
aide est perdue, l'écran de fin propose « Relancer avec l'aide ». Entrée relance toujours une manche normale.

![Écran de fin](references/changement-de-carre/proposition-aide.jpg)

## Tests

- `tests/changement-de-carre.test.ts` : délai du virage opposé dans les quatre disciplines.
- `tests/course-libre.test.ts` : slalom et géant complets sans plafond de vitesse, à un temps réaliste.
- `tests/aide-au-pilotage.test.ts` : 48 manches de joueurs simulés avec aide.
- `tests/browser/assist-offer.spec.ts` : proposition de l'aide à l'écran de fin.

Lancés sur le code d'avant, 9 des 12 tests unitaires échouent. Les trois autres (super-G et descente pour le
changement de carre, géant libre) gardent ce qui marchait déjà.

## Limites

- Le pire cas reste de 0,84 s en slalom et 0,97 s en géant, après un long virage freiné. Le délai moyen est
  proche de celui d'un virage coupé.
- Sans aide, au clavier, le géant reste très difficile : aucun des joueurs simulés à 0,18 s de retard ne finit.
- Les joueurs simulés ne remplacent pas un essai par une personne.
