# Assistance au pilotage V5
Contrôle partagé local, sans serveur ni modèle génératif. Le pilote de ligne existant estime les mouvements nécessaires à partir des portes, du relief de la piste, de la vitesse et de la réponse des skis. Le contrôleur recalcule la consigne à 20 Hz et lisse le braquage au pas physique de 120 Hz. Il tient compte du risque de porte manquée, du dérapage, de l'équilibre, des filets et de l'adhérence de la neige.
- Simulation 0 % (par défaut pour préserver les anciennes sauvegardes et le contrôle manuel).
- Expert 25 % maximum, uniquement en cas de risque.
- Intermédiaire 60 % : orientation continue et freinage préventif.
- Débutant 90 % : guidage fort et schuss automatique si les conditions le permettent.
Le joueur garde la priorité lors d'une commande opposée franche ou d'un freinage. Aucun saut automatique, aucune correction de position ou de vitesse, aucune immunité aux chutes. L'assistance cesse en vol ou en cas de chute. Les chronos assistés sont indicatifs et ne remplacent pas les records ni fantômes de simulation.
Les pourcentages représentent des poids de mélange, non une garantie de performance. Le pilote de trajectoire existant ne franchit pas encore toutes les portes en SL, GS et DH à pleine vitesse. Les niveaux nécessitent donc des essais de jouabilité sur toutes les pistes avant publication.

## Correctif du 16 décembre 2026 (à qualifier)
Une commande manuelle franche opposée, ou plus forte que la consigne du pilote, reste inchangée. Le frein manuel conserve exactement la direction demandée, car le solveur distingue chasse-neige et pivot. Le risque de survitesse intervient également en Expert, même si la porte est bien alignée. L'intention de pivot du planificateur reste explicite pendant le lissage ; le frein n'est pas activé avant une direction compatible. En Intermédiaire, un pivot d'urgence peut dépasser ponctuellement le poids nominal lorsque le joueur relâche la direction. Le contrôleur se désactive aussi sur un parcours vide ou un pas physique invalide. Tests de régression ajoutés ; compilation, CI complète et essais de descente restent à valider. Aucun changement de physique, portes, collisions ou chronos.
