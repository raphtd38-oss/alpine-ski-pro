# Postures de course et protections de slalom — 19 décembre 2026

> Le dessin du skieur a été refait le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md). `src/game/athlete/posture.ts` sert toujours. `src/render/athlete.ts`, `athlete-audit.ts` et `race_hardware.py` ont été retirés.

Références visuelles : photos de courses fournies par le propriétaire (GS en appui, DH en
recherche de vitesse et en saut, SL avec protège-tibias et protège-mains). Elles servent
seulement de référence de technique. Le skieur reste un personnage inventé, sans marque.

## Problème

Sur les captures de GS et de SL, le skieur semblait assis sur une chaise. Il y avait deux causes
dans `src/game/athlete/posture.ts` et `src/render/athlete.ts` :

1. Le bassin restait à 16,5 cm derrière les chaussures, dans un repère vertical. La pente et
   la flexion des genoux n'y changeaient rien. Avec les genoux très fléchis, les tibias
   s'inclinaient alors vers l'arrière, contre la languette de la chaussure.
2. La flexion du tronc venait uniquement de la consigne aérodynamique de la mécanique
   (`dynamics.ts`). Cette consigne réduit la flexion dans les virages. Le buste se redressait
   donc au moment où il devait passer au-dessus des genoux.

## Modèle (rendu seulement, aucun effet sur la physique)

- **Forces sagittales** : `dynamics.ts` additionne maintenant, pour chaque contact, la force de
  la neige dans l'axe du skieur (`snowForward`) et sa composante verticale (`snowUp`). Il les
  transmet à `updatePose` avec l'angle des tiges de chaussure. C'est de la simple comptabilité :
  les temps et le nombre de portes des parcours mesurés sont identiques à `main`.
- **Bascule du bassin autour des chevilles** (`pose.swing`) : le bassin pivote d'un bloc autour
  de la droite qui passe par les deux chevilles. Les longueurs de jambe ne changent pas, donc les
  flexions de genou calculées par la mécanique non plus. Il pivote jusqu'à ce que le tibia
  d'appui repose sur la languette, c'est-à-dire à l'inclinaison avant de la tige plus la flexion
  de la tige mesurée. Les deux jambes sont pondérées par la part de charge à la puissance 4.
  L'inclinaison avant de la tige vaut 15°. C'est une hypothèse de travail, dans l'ordre de
  grandeur des chaussures de course, qui reste à vérifier. La bascule est bornée à ±40°.
- **Équilibre du tronc** (`pose.flex`) : la flexion du tronc est choisie pour placer le centre
  de masse sur la ligne d'action de la réaction de la neige. Cette ligne passe par le centre de
  pression, entre les deux chaussures, pondéré par la charge. Masses et centres de masse des
  segments selon Winter, *Biomechanics and Motor Control of Human Movement*, 4e éd., tableau
  4.1 :
  - cuisse 0,100 de la masse du corps ;
  - jambe 0,0465 ;
  - pied 0,0145 ;
  - centre de masse à 0,433 depuis l'extrémité proximale ;
  - tête-bras-tronc 0,678, à 0,33 m au-dessus des hanches.

  La solution est fermée : φ = atan(t) + asin(k / √(1 + t²)).
- **Plancher** : le tronc dessiné ne descend jamais sous la consigne aérodynamique de la
  mécanique, qui donne le SCx. Si l'équilibre exige moins de flexion, par exemple au freinage
  quand la réaction bascule vers l'arrière, le bassin recule au plus de 8° (jeu du tibia dans la
  chaussure). Le centre de masse reste ainsi sur la ligne de réaction.
- **Limites** : la flexion est bornée à [0°, 79°], sous l'amplitude anatomique de 80° de
  `athlete-audit.ts`. Bascule et flexion suivent leur cible au même second ordre que le bassin.
- **Rendu** : la racine du squelette est placée sur l'origine du bassin après bascule et tournée
  de `swing` autour de l'axe des chevilles. Les cinq vertèbres se partagent `flex − swing`, de
  sorte que le buste garde la flexion voulue par rapport à la verticale.

## Valeurs relevées

Captures à l'apex, mêmes réglages avant et après (`docs/references/postures/`).

| Apex | Vitesse | Accélération | Carre | Genoux | Bascule avant → après | Tronc avant → après | Réaction sagittale |
|---|---|---|---|---|---|---|---|
| GS, porte 2 | 50,5 km/h | 3,8 g | 64° | 74° / 75° | 0° → +12,1° | 16,6° → 16,8° | −19,1° |
| SL, porte 12 | 27,4 km/h | 1,7 g | 52° | 74° / 75° | 0° → −8,4° | 18,9° → 19,9° | −7,6° |

Flexion du tronc dessinée dans les virages les plus serrés d'une manche :

| SG | GS | SL | DH (position de recherche de vitesse) |
|---|---|---|---|
| 51° | 44,5° | 37° | 53° (79° au maximum) |

Le GS passe d'un bassin en arrière à un bassin au-dessus des chaussures, tibias en appui sur la
languette. À la porte 12 du SL, le pilote de test freine pour plafonner la vitesse à 27 km/h. La
réaction bascule alors vers l'arrière (−7,6°) et le bassin recule. Cette image ressemble donc à
un dérapage freiné, pas à un virage de course coupé.

## Protections de slalom

Elles sont générées dans `scripts/athlete/race_hardware.py` :

- **Protège-tibias** `Slalom shin guard L/R` : une coque sur le devant du tibia, de 17 à 42 cm
  au-dessus de la cheville, ±1,25 rad autour de l'axe. Elle est placée à 7 mm de la combinaison,
  avec des sangles derrière le mollet. Elle est liée à l'os `lowerleg01` et suit donc la jambe.
- **Protège-mains** `Slalom pole guard minus/plus` : une coque verte bombée devant la poignée,
  avec un collier de fixation sur le bâton.
- Le rendu ne les affiche qu'en SL (`src/render/athlete.ts`).
- `scripts/check_skier.mjs` vérifie qu'ils ne traversent pas la combinaison. L'écart minimal
  mesuré est de 2,1 mm de chaque côté. Les écarts du casque (2,5 mm, coque 9,4 mm) et des
  lunettes (9,5 mm) restent ceux de la version précédente.
- Le GLB fait 3 642 540 octets. La limite de l'audit est de 4 000 000.

## Tests

- `npm test` : 369 réussis, 5 échecs déjà présents sur `main` et inchangés (parcours mesurés
  SL ×2 et GS ×2, saut de Wengen). Les temps et le nombre de portes sont identiques à la valeur
  de référence.
- Playwright : 23 réussis, dont `athlete-anatomy`, `athlete-biomechanics` (amplitudes
  anatomiques et non-pénétration sur un Super-G complet), `force-contact`, `game`, `lobby`,
  `race-framing`, `superg`, `measured-sites`, `touch-controls` et les deux `worldcup-start`.
- Un seul échec : `ultimate-realism`. Il attend la texture de roche CC0, qui n'est pas
  téléchargée en local (`npm run assets:alpine`). Le code concerné n'a pas été modifié.

## Limites et suites

- La réaction sagittale reflète la conduite du pilote de test. Un joueur qui coupe ses virages
  sans freiner obtiendra un bassin plus en avant.
- La main intérieure ne va pas encore vers la neige en GS, et les bâtons de SL ne sont pas
  tenus droits pour le croisement.
- L'inclinaison de la tige (15°) est la même pour toutes les disciplines.
