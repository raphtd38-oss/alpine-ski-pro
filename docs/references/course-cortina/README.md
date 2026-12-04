# Le dossard 27 en course à Cortina

[Regarder le passage des portes 6 et 7 (MP4, 5 s)](cortina-en-course.mp4)

Le film suit le dossard 27 de 19,55 à 24,50 s de course, entre 71 et 80 km/h, avec le pilote d’essai. Les 120 images proviennent du canevas de PlayCanvas en qualité Faible et sont encodées à 24 images par seconde. L’interface HTML reste en dehors du canevas. L’extrait est muet.

Sur les deux captures, le skieur descend sans intervention de direction, passe au même endroit à 93,2 km/h et manque la même porte. Le message de disqualification permet de vérifier si le jeu masque le corps. La définition est de 844 × 390 pixels CSS, la qualité graphique est réglée sur Faible et la physique avance à 120 Hz.

| À 14,39 s de course | Version publique du 3 décembre | Candidat avec le dossard 27 |
| --- | --- | --- |
| Caméra de poursuite | ![Le chrono et le message masquent la course](course-avant.jpg) | ![Le dossard, les chaussures et la porte sont visibles](course-apres.jpg) |
| Distance verticale tête–chevilles, projetée dans l’image | 54 px | 112 px |
| Hauteur relative à l’écran | 14 % | 29 % |

Sur écran tactile, le bouton caméra près de Pause fait défiler les vues Poursuite, Rapprochée, Subjective et Télévision, en course comme en replay.

Le test `tests/browser/race-framing.spec.ts` relance le jeu, fait rouler le même skieur à deux cadences de présentation, puis projette les articulations du maillage et la porte suivante avec la caméra active. Il vérifie aussi le retour en début de replay, le compteur de portes et les commandes tactiles. Les cadences imposées pour cet essai mesurent le cadrage et ne constituent pas un benchmark de téléphone.

Le pilote d’essai du jeu a parcouru les **42 portes** avec zéro faute en **2 min 59,86 s**. Le portillon a déclenché le chronométrage et la cellule d’arrivée a enregistré le passage. Le replay de 5 396 poses a été ouvert à demi-vitesse. Les vues de poursuite, rapprochée, subjective et télévision, ainsi que les trois angles d’inspection, ont été rendus dans PlayCanvas.

[Modèle, mouvements et sources de l’athlète](../../ATHLETE_SUPERG.md)
