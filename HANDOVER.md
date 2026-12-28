# Transmission à Claude et Codex · 28 décembre 2026

## Dernière passe · droits commerciaux 1.18.1.0

[Preuves techniques](commercial/PREUVES.md) · [Contrôles et empreintes des deux installateurs](DEVELOPMENT_STATUS.md) · [Registre](ASSET_LICENSES.md). Le dossier ne vaut pas autorisation de vente. Ne jamais remplir ou publier les pièces privées à la place du titulaire.

- scripts/open-data.mjs partage le décodeur de maisons du moteur. scripts/odbl/place.py permet de rejouer la sélection Overture avec le seul site présent. Les méthodes et données doivent rester dans le paquet.
- scripts/commercial-audit.mjs confronte les éditions à commercial/pc-files.json. Relire le diff de provenance avant de mettre à jour ce manifeste. commercial/notices.json est partagé entre la construction et le menu. Les trois WAV et les MP3 du navigateur restent hors PC.
- desktop/ffmpeg.mjs remplace la bibliothèque par défaut. desktop/ffmpeg.json verrouille les deux archives, les binaires partagés et les entrées de compilation. Pour toute évolution d’Electron, requalifier ensemble Chromium, Node, FFmpeg et leurs avis. Conserver le répertoire sources/ffmpeg.
- La démo Electron Linux, les builds web et Windows, les contrôles de contenu et les tests ciblés passent. Le démarrage et l’installation Windows restent à faire. Commencer par vérifier la CI puis rapprocher l’archive Mapterhorn utilisée de son catalogue et documenter la méthode des couches Overture des panoramas. Les confirmations du titulaire restent hors du dépôt.

Départ main 28df556. Main 08dd87d a ensuite été intégré dans la branche PC pour conserver la PR 161 et contrôler le nouveau GLB. Reprendre commercial/desktop-preparation sans fusion ou déploiement. Lire les six fichiers racine, les [droits](ASSET_LICENSES.md) et les notes de l’athlète. Le dépôt public ne doit recevoir ni installateurs ni secrets. Les builds ignorés sous release restent sur la machine de travail.

## Où intervenir

- desktop/build.mjs et install.nsi fabriquent les applications et les installateurs. main.cjs, security.cjs et preload.cjs gèrent l’origine locale, le profil, l’affichage et les quatre fonctions IPC. Le sous-projet desktop a son propre verrou. Les notices natives restent auprès de l’exécutable.
- scripts/edition.mjs, src/edition.ts et commercial/config.json fixent les listes de contenu, les exclusions du pilote de profil SG, le prix indicatif et le lien vide. Toujours utiliser les scripts npm du dépôt pour produire une édition.
- src/entry.ts et src/ui/preferences.ts gèrent le menu, src/ui/i18n.ts le dictionnaire encore partiel. src/game/settings.ts normalise les sauvegardes. Les nouveaux réglages de détail sont dans le menu principal. Le menu sur piste utilise encore les quatre niveaux principaux du moteur.
- src/game/bindings.ts et input.ts traitent les touches de course et le stick. player-steer.ts accélère la décharge en commande directe. pilot-assist.ts appelle raceLineControls au maximum. Les effets et forces restent calculés normalement, les chronos assistés restent hors records.
- src/game/gate-clearance.ts fournit une mesure en entraînement, sans incidence sur l’arbitrage. Pour SL, conserver la différence entre le plan du jeu et la ligne de piquet à piquet. Tests de référence dans tests/commercial.test.ts et tests/gate-clearance.test.ts.
- src/game/graphics.ts, src/render/engine.ts et world.ts appliquent les paliers, la végétation, la neige et la cadence de rendu. src/platform/services.ts n’a aucune dépendance Steam. scripts/license-inventory.mjs produit l’annexe des droits.

## Prochaine session

1. Lire les contrôles de la PR. Si la CI signale une régression, reproduire le test isolément avec le même jeu de données et conserver la mesure brute. Ne pas assouplir les seuils pour faire passer la CI.
2. Sur Windows, tester avec un compte standard la démo puis la complète, réseau coupé, pilotes réels, sauvegarde N→N+1, réinstallation et manettes. [Procédure](commercial/DISTRIBUTION.md). Les captures de cette session viennent de Linux.
3. En l’absence de Windows, étendre le scénario de changement de carre au transfert de charge du ski extérieur pour les quatre disciplines et les trois météos. Relever les délais aux inversions de commande, de force normale et de courbure. Comparer les manches avec et sans freinage. Tester ensuite la lecture des marges en entraînement à vitesse réelle et en SL simple.
4. Avant toute vente, traiter les points ouverts du registre et faire compléter la fiche privée par le titulaire. Ne pas réintégrer les sons, archives ni modèles facultatifs sans preuve spécifique. Les droits sur les sons exclus ne bloquent pas cette édition.

[Résultats et limites](DEVELOPMENT_STATUS.md) · [Roadmap](ROADMAP.md) · [Dossier de vente](COMMERCIALIZATION.md)

### Reproduire les essais courts

Depuis la racine, avec Node 24, installer les deux verrous. Exécuter npx vitest run tests/commercial.test.ts tests/gate-clearance.test.ts tests/pilot-assist.test.ts tests/storage.test.ts tests/game-pace.test.ts tests/performance.test.ts tests/collisions-jalon5.test.ts, puis CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e -- tests/browser/lobby.spec.ts sous Linux. Ne pas modifier le code pendant Playwright, car le serveur Vite peut recharger la page pendant une interaction. Pour la validation complète, utiliser une révision figée et laisser la CI exécuter les autres suites. Ne pas déduire une validation globale des essais ciblés.

Les commandes et l’état des licences figurent dans [COMMERCIALIZATION.md](COMMERCIALIZATION.md). Les captures datent de la mise au point du menu et du démarrage, avant le dernier ajout de la marge d’entraînement. Les captures n’autorisent aucune diffusion commerciale.

La passe globale npm test a été interrompue localement après 30 minutes sans verdict. Priorité au suivi des contrôles GitHub sur la révision figée. Les installateurs décompressés avec 7-Zip ont été comparés aux deux dossiers compilés. Vérification des exécutables, des empreintes et du contenu réussie. Validation Windows toujours ouverte.
