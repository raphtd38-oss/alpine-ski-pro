# Alpine Ski Pro — instructions pour Claude

Simulation de ski alpin de compétition sur navigateur (PC), visée réaliste, pas arcade.
Jeu public : https://raphtd38-oss.github.io/alpine-ski-pro/

## Autres instructions
`AGENTS.md` contient les consignes héritées du travail avec Codex. En cas de conflit, ce fichier-ci prime.
Les skills de `.claude/skills/` (physique, caméra, performance, game feel, shaders, publication itch.io)
sont à utiliser quand le sujet s'y prête, en adaptant leurs exemples à PlayCanvas.

## Priorité actuelle
Super-G de Cortina d'Ampezzo, jouable et crédible de bout en bout.
Les autres disciplines (SL, GS, DH) viennent après, sur la même base.

## Stack
PlayCanvas, TypeScript, Vite, WebGL2, GLB/glTF, matériaux PBR, IK, Vitest, Playwright,
GitHub Actions, GitHub Pages. Physique à 120 Hz (à conserver sauf preuve qu'elle est intenable).

## Feuille de route (dans l'ordre, un jalon = une PR)
1. **Stabiliser** : tous les tests unitaires et navigateur passent sur main ; portes,
   trajectoires, caméra et départ fonctionnels.
2. **Piste de Cortina** : terrain issu des données LiDAR Veneto (5 m), terrain physique et
   graphique identiques, tracé de Super-G conforme FIS, lignes bleues réalistes.
3. **Physique ski + neige** : forces par ski, prise de carre, flexion, carving vs dérapage,
   différences de comportement selon la discipline.
4. **Biomécanique procédurale** : posture issue des forces (angulation, inclinaison,
   dissociation, transfert d'appui, flexion-extension, absorption, sauts), pas d'animations
   prédéfinies pour les virages.
5. **Collisions et chutes** : piquets qui fléchissent, effleurement ≠ chute, chutes physiques.
6. **Graphismes** : Dolomites, neige, traces, projections, forêt, ombres, ciel.
7. **Ambiance course** : cabane et portillon de départ, arrivée, tribunes, écran géant,
   personnel, caméras, gestuelle du skieur.

Ne pas commencer un jalon tant que le précédent ne respecte pas ses critères.

## Critères mesurables (à affiner dans chaque PR)
- Performance : ≥ 60 images/s en 1080p sur la machine de référence ; physique stable à 120 Hz.
- Super-G : vitesses et temps de course cohérents avec les courses réelles de Cortina
  (documenter la source utilisée) ; rayon des skis de SG conforme au règlement FIS.
- Portes : toutes franchissables à vitesse de course sur une trajectoire réaliste ;
  test automatisé qui le vérifie.
- Biomécanique : aucune articulation hors de ses amplitudes anatomiques ; aucun membre
  qui traverse le corps, les skis ou la neige (vérifié par test).
- Chaque PR fournit : résultats des tests, captures d'écran avant/après, valeurs physiques
  relevées (vitesse, forces, angles) prouvant l'amélioration.

## Méthode
1. Lire le code concerné et trouver la cause profonde avant de corriger.
2. Chercher les références nécessaires (biomécanique, règlement FIS) et les citer dans la PR.
3. Écrire le plan dans la PR, puis implémenter.
4. Lancer `tests unitaires + Playwright`, analyser captures et mesures, corriger.
5. Vérifier l'absence de régression.
6. Documenter dans `docs/` ce qui a changé et pourquoi, pour qu'une autre session reprenne
   sans contexte.

## Règles
- Jamais de push direct sur `main` : une branche et une PR par jalon ou correction.
- Ne jamais modifier ou supprimer un test uniquement pour le faire passer. Si un test est
  faux, l'expliquer dans la PR.
- Supprimer un système obsolète est permis s'il bloque la qualité ; l'historique Git suffit
  comme sauvegarde, mais le signaler dans la PR.
- Le skieur est un personnage inventé. Les athlètes réels (ex. Odermatt, Kilde) servent
  uniquement de référence de technique, jamais d'apparence, de nom ou de marque.
- Pas d'aspect cartoon ni de formes géométriques grossières dans les éléments finis.
- Travailler en autonomie sur les choix techniques courants ; ne demander que pour les
  décisions coûteuses ou irréversibles (changement de moteur, abandon d'un jalon, etc.).
- Le tactile n'est pas une priorité.

## État connu (à revérifier dans le dépôt)
PR n° 93 fusionnée : corps HM08, biomécanique reconstruite, solveur 120 Hz, forces par ski,
moments articulaires, flexion des skis, génération du terrain Veneto.
Dernier bilan : 279/298 tests unitaires OK, plusieurs tests navigateur en échec, problèmes
de portes, trajectoires, caméra et départ.
