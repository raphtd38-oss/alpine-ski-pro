# Atelier matériel (Équipement)

19 décembre 2026. La page Équipement du lobby devient un atelier de réglage, sur le modèle des écrans de réglage des jeux de course automobile : une fiche technique et un banc d'essai à gauche, une fiche de réglages à droite. Ce sont des références d'ergonomie seulement, sans marque ni visuel repris.

## Réglages et effet physique

Chaque réglage modifie un paramètre réellement lu par la physique du skieur (`src/game/athlete/dynamics.ts`). Aucun réglage n'est décoratif.

| Réglage | Plage | Paramètre physique | Effet |
|---|---|---|---|
| Longueur | SL 165–171 cm, GS 193–200, SG 210–218, DH 218–225 | `Equipment.length`, `stability` (+0,6 par mètre, bornée 0,6–1) | Points de contact le long du ski, stabilité de l'inclinaison |
| Rayon de cote | SL 12–14 m, GS 30–35, SG 45–50, DH 50–55 | `Equipment.radius` | Arc carvé R·cos(carre), limite du pivot |
| Rigidité en flexion | 85–115 % | `Equipment.stiffness` | Raideur de flexion du ski (`bendK`) |
| Angle de carre | 86–88° (biseau latéral 4° à 2°) | `Equipment.grip` (±2,5 % par degré autour de 87°) | Capacité d'accroche de la carre |

Bornes minimales : règlement FIS des équipements de compétition, hommes. Longueur minimale SL 165 cm, GS 193 cm, SG 210 cm, DH 218 cm. Rayon minimal GS 30 m, SG 45 m, DH 50 m. Pas de rayon minimal en slalom.

## Banc d'essai

`src/game/setup-bench.ts` mesure l'effet du réglage sur la physique du jeu, sans estimation. Il fait tenir un virage à fond (braquage 0,97) sur neige plane, à vitesse constante, pendant 5 s, avec le même protocole que `tests/steer-response.test.ts`. On lit l'accélération latérale moyenne de la dernière seconde et le rayon correspondant.

Trois vitesses par discipline :

| Discipline | Vitesses (km/h) |
|---|---|
| SL | 30, 40, 50 |
| GS | 45, 60, 75 |
| SG | 65, 85, 105 |
| DH | 75, 100, 120 |

La colonne « Série » sert de référence. La colonne « Réglage » passe en vert ou en rouge selon l'écart.

Mesures en GS (test `tests/ski-setup.test.ts`) :

| Réglage | 45 km/h | 60 km/h | 75 km/h |
|---|---|---|---|
| Série (R 30 m, carre 87°) | 1,22 g · R 13,1 m | 1,80 g · R 15,7 m | 1,80 g · R 24,5 m |
| R 35 m | 1,11 g · R 14,3 m | 1,80 g | 1,84 g |
| Carre 86° | 1,22 g | 1,84 g · R 15,4 m | 1,85 g · R 23,9 m |
| Carre 88° | 1,22 g | 1,76 g · R 16,1 m | 1,75 g · R 25,2 m |

Le banc est chargé à la demande (import dynamique), pour que le lobby ne charge pas la physique ni les terrains.

## Stockage et application

- Les réglages sont enregistrés par discipline dans les préférences (`Settings.setups`).
- `readSettings` les valide : un réglage mal formé reprend la valeur de série, une valeur hors plage est ramenée dans la plage, et un réglage identique à la série n'est pas conservé.
- En course, `main.ts` applique le réglage de la discipline : `equipmentWithSetup(EQUIPMENT[d], setup)`. Le rendu et la physique reçoivent le même équipement.
- Les tests, le pilote d'essai et l'assistance au pilotage gardent l'équipement de série. La table de réponse en virage de l'assistance est mesurée sur le ski de série : avec un réglage très éloigné, l'assistance peut être un peu moins juste.

## Limites

- Les chaussures, la plaque et la fixation ne sont pas modélisées dans la physique. Elles ne sont donc pas réglables, pour ne pas afficher de réglage sans effet.
- Les skis de série et les skis personnalisés partagent le même classement. Le jeu enregistre avec chaque nouveau chrono classé la longueur, le rayon, le flex et l’angle de carre utilisés au départ, ainsi que la météo et le rythme. Les données antérieures restent intactes.
- Depuis **Records**, **Ouvrir dans l’atelier** copie uniquement le ski. Vous pouvez annuler la copie ou tester le réglage avant de l’enregistrer. Si le navigateur refuse l’enregistrement, le réglage actif reste inchangé.

Captures : `docs/references/atelier/avant-equipement.jpg`, `docs/references/atelier/apres-atelier-gs.jpg`.
