# Raccord tibia / chaussure en slalom

> Le dessin du skieur a été refait le 24 décembre 2026 : [SKIEUR.md](SKIEUR.md), et le calcul de la posture le
> 25 décembre : [GESTES.md](GESTES.md). Le test `boot-fit-motion` et ses limites n'ont pas changé.

Défaut : en slalom, quand le skieur prend beaucoup d'angle, le bas de la jambe semble sortir du collier de la chaussure (case en bas à droite de `references/postures/sl-avant-apres.jpg`).

## Mesures de diagnostic

Le crochet de développement `__ski.traceBootFit(ticks, commandes)` (`src/main.ts`) fait avancer la physique pas à pas à 120 Hz et redessine le squelette à chaque pas. Il renvoie :

- l'écart entre l'os du pied et la cible de cheville (`left/rightAnkleTargetErrorM`) ;
- la position de la cheville et du tibia dans le repère du collier (`shinInCuff`), mesurée dans `getCompetitionDiagnostics` :
  - `pivotM` : distance de la cheville au pivot du collier ;
  - `acrossM` / `alongM` : décalage du tibia au centre de la bouche du collier, en travers et en long de la chaussure.

Le centre de la bouche est le point (0 ; 0,15 ; 0,025) du repère de la fixation. Il vient du haut de la coque du collier dans `scripts/athlete/race_hardware.py`.

Constats :

- L'os du pied reste sur sa cible (écart ≤ 0,015 mm à chaque image) et la cheville reste sur le pivot du collier. La fixation ne bouge pas.
- Le jour vient de la direction du tibia. Le genou de l'IK sort du plan de la chaussure : le tibia penche de 30 à 47° en travers. En virage établi (carre > 0,8 rad), le décalage au collier atteint 4,4 cm de médiane et 7,3 cm au maximum.
- Cause en amont : la réaction et les carres sont des angles comptés depuis la normale de la neige, alors que `solvePose` dessine le corps depuis la verticale. Sur un dévers, le bassin est donc dessiné trop à l'intérieur des plans des chaussures, de l'inclinaison de la neige (≈ 0,2 rad sur le premier virage du SL).

## Correction

- **Bassin** (`posture.ts`, `updatePose`). Le corps est dessiné avec l'inclinaison de la neige sous les chaussures ajoutée à `incline` : roulis de la chaussure moins sa carre, pondéré par la charge, filtré comme la réaction et gelé en l'air. `pose.incline` garde la valeur mesurée depuis la neige. Ni la physique, ni les commandes, ni l'assistance, ni la vitesse ne changent.
- **Genou** (`athlete.ts`, `solveLeg` + `solveLegs`). Hors chute, le genou pivote autour de l'axe hanche–cheville pour mettre le tibia dans le plan de la chaussure. Ce pivot s'arrête avant qu'une contrainte ne casse :
  - amplitudes de la hanche (flexion, abduction, rotation : `ANATOMICAL_RANGES`) ;
  - 3 mm de dégagement entre les deux jambes ;
  - dégagement entre la cuisse et les mains telles qu'elles étaient dessinées.

  Si la pose de départ viole déjà une limite, la marge finale n'est jamais pire que celle de départ. La semelle reste solidaire de la fixation : la cible de cheville et la rotation du pied ne changent pas.

Un genou forcé dans le plan sans bornes avait donné 257 violations anatomiques sur l'audit du Super-G. Cette version a été rejetée.

## Résultats (premier virage du SL, 12 m/s)

Mesures faites sur le code qui inclut la posture de slalomeur (#111). « Avant » désigne la même version sans ce correctif.

| | Avant | Après |
|---|---|---|
| Virages enchaînés : décalage du tibia au collier (médiane / 90e centile / max) | 4,6 / 6,4 / 7,2 cm | 1,6 / 4,4 / 6,7 cm |
| Virage à droite seul (médiane / 90e centile / max) | 4,2 / 6,3 / 6,6 cm | 0,8 / 3,8 / 4,8 cm |
| Réception : maximum | 1,9 cm | < 0,1 cm |
| Os du pied sur sa cible, cheville sur le pivot | oui | oui |
| Audit du Super-G complet (`athlete-biomechanics`) | 0 violation | 0 violation |

Le résidu (90e centile autour de 4 à 5 cm) apparaît sur la jambe extérieure aux plus grands angles. Il est borné par l'adduction de la hanche extérieure et par le dégagement entre la cuisse intérieure et le tibia extérieur. À 60° de carre sur un dévers, les plans des deux chaussures ne sont plus qu'à une douzaine de centimètres l'un de l'autre. Le réduire encore demande de revoir la position du bassin dans `solvePose` (décalage et roulis), au-delà de ce correctif.

Gros plans avant / après sous le même angle : `references/postures/raccord-sl-avant-apres.jpg`.

## Test

`tests/browser/boot-fit-motion.spec.ts` rejoue le scénario en mouvement : virages enchaînés gauche-droite-gauche, un virage à droite et une réception depuis 0,7 m. À chaque image, il vérifie :

- l'os du pied sur sa cible (< 3 mm) ;
- la cheville sur le pivot du collier (< 3 mm) ;
- la longueur des segments.

Il vérifie aussi que le décalage médian au collier reste sous 2 cm quand les skis sont sur la carre, et sous 1,5 cm à la réception. Sans la correction, il échoue (médiane de 4,4 cm mesurée avant #111).

## Réception : le genou suit sa chaussure

Mesuré le 28 décembre 2026 sur le coureur dessiné (`src/render/racer/legs.ts`).

- **Défaut.** À la réception, la jambe se plie d'un coup et le plan de la chaussure tourne. Le genou le rejoignait avec un retard, à
  vitesse limitée : pendant quelques images, le tibia penchait de côté dans la chaussure, jusqu'à 1,5 cm au collier. L'essai
  passait à un dixième de millimètre près. Une porte déplacée de 8 cm a suffi à le faire échouer.
- **Correction.** Le retard du genou ne dépasse plus 5° (`STRAY`), ou celui qu'il avait déjà.
- **Mesure.** 30 réceptions à dix endroits de la piste. Celle de l'essai : 1,53 cm avant, 1,39 maintenant. Toutes les autres : pareil ou
  mieux. En l'air, il reste jusqu'à 2,1 cm quand le coureur rassemble ses skis.
