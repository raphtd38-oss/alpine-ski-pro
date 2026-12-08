# Reprise V4 — collisions et chutes

Branche: v4/collisions · PR #78 (brouillon, ne pas fusionner) · base bb2b99aece0a04ada6061936576d29871734adb8.
Dernier commit de code au moment de ce journal: 76bb4c3f3a236c23b2c583d33ac0b41eb4582cb5. Toujours relire HEAD avant toute modification (d'autres chats peuvent contribuer).

## État
- 30% de pénétration critique (paramètre gameplay, pas FIS), classification légère/moyenne/violente, réévaluation d'un contact déjà détecté, contrainte de textile pendant glissade, inertie et DNF permanent, cause de chute dans replay et pose, préparation métadonnée SL.
- Fichiers centraux: src/game/{crash,banner-contact,poles,physics,race,types}.ts, src/main.ts, src/render/{gate-crash-pose,superg-race-pose-director,engine}.ts, src/ui/ui.ts.
- Tests: tests/collision-v4.test.ts, tests/banner-collision.test.ts, tests/browser/collision-v4.spec.ts. Aucun succès global ni capture validée à ce stade. CI au moment du journal: 47889938005: in_progress/en attente.

## Prochaine itération
1. Vérifier CI du HEAD exact, lire logs des échecs et corriger la cause réelle sans affaiblir les assertions. Examiner notamment les tests historiques de piquets et trajectoires, seuil 30% aux limites, conservation de l'inertie, cas de chute au bord ou après réception et DNF avant arrivée.
2. Vérifier une descente complète propre avec le pilote race-line et les portes réelles, pas seulement 42 traversées isolées. Conserver la difficulté et vérifier les faux positifs.
3. Ajouter tests de contacts multiples, différents angles et vitesses, piquets extérieurs, impacts SL normaux, chutes dans chaque sens, replay complet. Améliorer le réalisme des poses, glissade et neige, envisager ragdoll articulé si faisable. Vérifier intégration avec v4/athlete-physics et v4/athlete-model sans toucher leurs branches.
4. Récupérer captures/vidéos réelles de GitHub Actions (browser-evidence), consigner SHA et liens de runs/artifacts. Ne jamais présenter des preuves inexistantes comme acquises.
5. À chaque itération, committer des changements cohérents sur cette branche et actualiser ce journal dans la même opération: date, fichiers, tests, résultats, défauts connus, prochaine action. Aucun secret, aucune fusion main, aucun Work/Codex/achat de crédits. Si accès ou CI bloqués, documenter précisément et laisser la branche reprenable.

## Itération 2 — collision continue et rendu
- Correction du balayage parallèle/oblique au fanion, contact extérieur non assimilé à 100 %, et escalade bras→tibia à 120 Hz même si le contact est déjà actif.
- DNF: horloge officielle figée et replay final conservé; vitesse et sévérité pilotent la neige du corps; écartement différentiel des jambes, maintien des bâtons en main et caméra fondée sur le mouvement. Toujours animation procédurale, pas ragdoll complet.
- Tests de balayage, contact progressif, arrêt, replay et neige ajoutés. Le test vidéo rend désormais les étapes intermédiaires. Les tests complets existants superg.spec.ts et veneto-lidar.spec.ts imposent déjà une descente sans porte manquée (42/43 portes suivant terrain), à conserver.
- Vérification CI du commit précédent: en cours à la génération Veneto. Pas de preuve de réussite ni de captures. Réseau du conteneur indisponible (GitHub DNS), modifications réalisées via connecteur; exécution déléguée à GitHub Actions existante.

## Itération 3 — interfaces et angles
- Branche physique au SHA 208fa78c0da6d10c753b7938ee7505bb28e80431 : conserve fallen/poleImpact/gateCrashElapsed/Side/Severity, ajoute paramètre optionnel de discipline à stepPhysics et répartit les forces. À l'intégration, garder cette signature et les nouveaux appuis, puis l'entrée anticipée de la chute irréversible, l'absence de commande pendant glissade, les conditions de chute et l'horloge de la branche collisions. Fichiers communs : physics.ts et superg-race-pose-director.ts.
- Branche modèle au SHA 56124284df0381d2a6048d525cf2327d168fd8a7 : conserve les 25 os, leurs noms, bind matrices et sockets. Garder les sélecteurs GLB V4/legacy et les changements collisions de main.ts et engine.ts. Les nouveaux canaux optionnels crashCause/crashTravelHeading sont rétrocompatibles. Une intégration réellement compilée reste nécessaire.
- Course au SHA c00b9dcb8f73eb9ad74686befc11711c0892bf90, intégration au SHA 6736de81f8305d47d036cbc00156ef894f6a8964. Pas de modification de ces branches.
- Piquets : approche radiale (indépendante de l'orientation de la porte), vitesse de glissade amortie progressivement, caméra stabilisée sur l'orientation au choc, replay utilisant les vitesses enregistrées. Assertions supplémentaires : aucun crash dans les descentes complètes existantes.
- Workflow optionnel Collision V4 fast checks : compile TypeScript + tests ciblés sans téléchargement de terrain, en parallèle de la CI complète inchangée. Aucun déploiement. La CI complète et les captures restent obligatoires.

## Validation intermédiaire, SHA bf88dea5c715d13faa5c09f8c57fb5c2ba2be1c1
- CI ciblée réussie : https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47892094069 (8 fichiers, 55 tests réussis, `tsc --noEmit` réussi). CI complète du même SHA encore en cours à la lecture : https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47892093902. Ne pas extrapoler à un SHA ultérieur sans contrôle.
- Itération 4 : descente intégrale headless sur profil 42 portes avec la vraie physique, pilote, piquets et chrono (pas de téléportation), rapport de portes et impacts. Tests WebGL pour les cinq causes, conditions initiales seulement, captures et vidéo générées par le moteur. Job visuel isolé pour obtenir les preuves plus rapidement; conserver le test Veneto complet. Résultats de cette itération encore inconnus à la rédaction.

## Validation au SHA 41bb4967df1fbfd07b62fe40adba447ecab411bd
- Compilation TypeScript et 64/64 tests ciblés réussis (10 fichiers) : https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47892644685 ; descente profil réelle 42/42, 0 manquée, 0 chute, 104.144874 s, vitesse maximale 29.634539 m/s, saut maximum .729382 m. Pas de contact léger/moyen. Le job visuel était en cours.
- CI complète : 252/254 tests réussis, deux échecs uniquement sur les assertions historiques 45 % dans tests/cortina-geology-v116.test.ts et tests/ultimate-biomechanics-lighting.test.ts (https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47892644855). Corriger précisément ces attentes vers 30 % conformément à la demande explicite ; ne supprimer aucune assertion.
- Itération 5 : correction des deux assertions, ajout de mesures de dégagement du corps et des semelles au rendu réel de la hiérarchie GLB, limite de correction visuelle 0.60 m ; cinq tests pour cinq causes et deux côtés. Ne pas confondre avec un vrai ragdoll ou une validation du maillage. Conservation des jobs visuels d'un commit précédent lors des mises à jour de la branche.

## Validation au SHA 8dc8a7998b542d90fb1cc9d215d22ededeaa13a0
- CI complète : 258/259 tests réussis, anciens tests à 30 % validés. Échec réel du nouveau contrôle de posture : réception violente, côté -1 à .65 s, dégagement du corps -0.238 m après correction maximale de .60 m. Logs : https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47893412231.
- Itération 6 : relâchement du mouvement de bascule avant après l'impact de réception, projection des articulations de tête/torse et membres par rotations (longueurs d'os inchangées) sur la neige, diagnostics du joint le plus bas. Ne pas augmenter la limite .60 m ni la tolérance de test -.02 m. Nouvelle CI obligatoire.


## Validation au SHA 13412a26bec959e2a46cf2a2c2c6e6963fa25f58
- Compilation et 82/82 tests ciblés réussis, y compris les cinq causes et deux côtés avec contrôle de pénétration des os : https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47893848797. Suite complète : https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47893848962 (en cours lors de la lecture).
- Preuve WebGL réelle au SHA 41bb4967 : 5/5 scénarios Playwright, 25 PNG, 5 WebM : https://github.com/raphtd38-oss/alpine-ski-pro/actions/runs/47892644685/artifacts/16093930289. Captures inspectées : arrêt du corps trop rapide sur banderole, texte GO hors départ, posture parfois maladroite. Ce rendu précédent n'est pas une validation finale. Les captures pas-à-pas ne prouvent pas les particules de neige en temps réel.
- Itération 7 : impulsion tangentielle dissipative vers le bord libre de la banderole ; l'obstacle continue de bloquer la traversée. Nouveau test quatre configurations symétriques (40/60%, droite/gauche), sans diminution du seuil de chute. GO masqué hors zone de départ/pendant chute/replay. Reste à contrôler la CI de ce nouveau HEAD, la glissade sur images, les particules en temps réel et l'intégration physique/modèle. Aucun merge ni déploiement.

## Itération 8 — glissade et chocs secondaires
- Au SHA bdd1614, GitHub Actions a confirmé npm test + npm run build (run 47894784615), E2E encore en cours à la lecture.
- Ajout du modèle de glissade vectorielle `crash-slide.ts`: gravité projetée sur pente, frottement cinétique et traînée dépendant de glace/neige molle, dissipation sans inversion fictive. Les filets continuent à retenir le skieur tombé; choc secondaire de banderole/piquet/sol déclenche réaction, bruit/particules et lacet sans remettre le chrono ou la cause DNF à zéro. Nouveaux canaux optionnels `crashSecondaryImpacts`, `crashSecondaryShock` transmis au replay et au rendu. Correctif de l'anticipation visuelle du premier choc en replay et du geste arrivée après DNF. Tests additionnels de conservation/dissipation et de seconde collision. Paramètres de gameplay non mesurés. Résultats de cette itération en attente; maintenir toutes les assertions et contrôler le rendu réel.

## Itération 9 — empreinte du corps et poudre
- Trace large suivant la trajectoire effective sur le terrain, indépendante des traces de carres et interrompue en vol/arrêt/restart. Réutilise les buffers de rendu bornés. Poudre dirigée par la vitesse de glissade, pas par l'orientation du torse. Tests de géométrie et direction de projection. Pas de preuve de rendu de ce nouveau HEAD à ce stade.
