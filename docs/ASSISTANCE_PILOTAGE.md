# Assistance au pilotage V5 — curseur continu
Réglage entier 0 à 100 %, au pas de 1, dans le menu principal et les paramètres de course. Les anciens niveaux simulation/expert/intermédiaire/débutant sont migrés vers 0/25/60/90 %.
- 0 % : commandes manuelles inchangées ; aucun calcul du pilote.
- 1 à 99 % : la correction de direction est multipliée par le pourcentage. Une commande manuelle franche opposée ou plus forte que la recommandation conserve la priorité. Sans commande, 5 % produit au maximum 0,05 de braquage, 50 % au maximum 0,5. Pas de correction d'urgence qui dépasse le poids choisi.
- Le frein automatique est binaire dans le solveur : sa durée est modulée par densité d'impulsions au pas physique (5 % des ticks admissibles à 5 %). Un frein manuel conserve son braquage. Un pivot dilué ne déclenche pas de chasse-neige. Schuss, saut et poussée restent manuels.
- 100 % : le pilote de trajectoire existant reçoit le contrôle complet sur neige, sans mélange avec le joueur. Pas de téléportation ni immunité aux chutes. Commandes neutralisées en vol ou après chute.
Le réglage est figé au début de la manche, et tous les chronos assistés sont exclus des records simulation. Le pilote partiel recalcule à 20 Hz et lisse à 120 Hz ; le pilote complet calcule au pas physique. Les pourcentages sont des poids de contrôle, pas une mesure de la réussite en course.
## Qualification
La première correction a réussi ses 14 tests dédiés et les six groupes navigateur ; cinq échecs historiques de la suite globale restent présents (SL, GS et DH). Le nouveau curseur et le contrôle proportionnel nécessitent une nouvelle CI et des essais de descente. Le pilote automatique ne garantit pas encore toutes les portes. Aucun réseau neuronal n'est inclus dans cette modification.
