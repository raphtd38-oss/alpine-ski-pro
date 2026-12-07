# V4 — Cortina / Super-G (branche isolée)
Référence FIS : https://medias4.fis-ski.com/pdf/2026/AL/5183/2026AL5183.pdf
43 portes, 39 directionnelles, 2195–1560 m, 2105 m officiels. Les positions restent reconstituées sur l'axe OSM et le MNT Veneto 5 m ; pas un relevé officiel. La station du jeu est projetée, non la longueur FIS.
- Préparation de la neige par filtrage local pondéré sur la grille native ; maximum 1,5 m de correction, fondu vers les versants intacts.
- 43 ouvertures de 6,5 à 7,5 m, plan orienté selon la courbe, écart de station >= 33 m, contrôle de l'écart de piquets.
- Deux lignes bleues pulvérisées uniquement (le guide facultatif d'entraînement reste indépendant et visuel). Aucun changement de contrôle joueur. Filets existants conservés, matelas visuels ajoutés aux supports de secteurs rapides.
- Test navigateur V4 : CSV de 43 portes, plan et profil SVG, sept captures, trois tentatives instrumentées, sorties dans test-results/v4-course/. Les données ne sont valides qu'après exécution réelle sur le MNT. Le plan est une projection, pas une orthophoto.
- Les emplacements des matelas et les sauts de neige spécifiques à la course ne sont pas relevés. Les tests de descente et la comparaison visuelle restent des conditions de validation.
- Profil historique hors mode Veneto conservé pour comparaison et régression ; aucune fusion sur main.

## Reprise après le premier CI
Run 47888837817 : génération MNT, tests unitaires et build réussis ; 19 tests navigateur réussis et 2 en échec. La descente de référence manque 7 portes (indices 6, 10, 11, 18, 19, 20, 21, numérotation depuis zéro). Correction : filtrage des angles de l'axe OSM et relaxation locale bornée des centres de portes, compensation du dévers dans le conducteur de test uniquement. Aucun élargissement des portes ni changement du seuil de passage. La réussite du prochain CI reste requise.
