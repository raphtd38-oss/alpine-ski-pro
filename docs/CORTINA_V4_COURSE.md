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

## Espacement FIS / V4
Références : [ICR alpin novembre 2026, 1001.2, 1001.3.3–4, 1003.1](https://assets.fis-ski.com/f/252177/x/aaa441df78/icr-17-11-2026.pdf), [résultats olympiques](https://www.fis-ski.com/DB/general/results.html?raceid=127538&sectorcode=AL). La règle impose 25 m entre piquets de virage successifs (hors exception) ; 45–60 m est une cible de conception, non une norme FIS. Les 43 portes sont placées globalement à partir de la distance 3D du MNT, avec des intervalles légèrement variés et une pénalité sur les centres trop rapprochés. Le CSV distingue désormais la distance directe 3D entre centres de la distance projetée entre piquets. Les nouvelles captures démarrent la course avant inspection. Aucune coordonnée de porte officielle revendiquée ; validation CI nécessaire.

## Refonte après inspection des captures (3d2b9e5)
Le CSV réel montre que 35 portes sur 43 restent à moins de 5 m environ de l’axe (voir artefact 16093393649). Le lissage local précédent efface le tracé sportif, notamment le bas. Suppression de cette relaxation ; déports sectoriels explicites jusqu’à 13 m, placement conservant les espacements 3D et ajustements locaux de 2 m seulement. Deux lignes pulvérisées suivent désormais le couloir des portes (11–13 m de part et d’autre), non les filets éloignés ; aucune ligne centrale, aucune aide physique. Nouveaux tests de non-régression sur les déports alternés et les changements de direction, sans retirer le critère 43/43. Coordonnées non officielles ; résultats navigateur à vérifier.
